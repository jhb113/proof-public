\set ON_ERROR_STOP on
\if :{?run_proof_rewards_concurrency}
\else
  \set run_proof_rewards_concurrency false
\endif
\if :run_proof_rewards_concurrency
\else
  do $$begin raise exception 'Explicit opt-in required for this disposable PostgreSQL clone test'; end$$;
\endif

do $$
begin
  if inet_server_addr() is not null or current_database() !~ '^proof_rewards_[a-z0-9_]+$'
    or current_setting('unix_socket_directories') !~ '^/[a-zA-Z0-9_/-]+$'
    or session_user !~ '^[a-zA-Z0-9_]+$' then
    raise exception 'Expected a disposable proof_rewards_* database using one local Unix socket';
  end if;
end
$$;

create extension if not exists dblink with schema extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create function pg_temp.concurrent_user(n integer) returns uuid language sql immutable as $$
  select ('85000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.concurrent_idea(n integer) returns uuid language sql immutable as $$
  select ('85400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.concurrent_review_sql(n integer) returns text language sql as $$
  select format($query$
    with added as (
      insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
      values (%L,'필요함','가격에 따라 고려',0,'사용 조건과 문제를 구체적으로 설명했습니다.',
        '가능한 사용 환경과 실행 제약을 조금 더 제시해 주세요.',false)
      on conflict do nothing returning id
    )
    select count(*)::integer from added
  $query$,pg_temp.concurrent_idea(n))
$$;

begin;
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.concurrent_user(n),'authenticated','authenticated',
  'rewards-race-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Race fixture '||n),now(),now()
from generate_series(1,9) n;
select set_config('request.jwt.claim.sub',pg_temp.concurrent_user(1)::text,true);
insert into public.ideas(id,title,problem,solution,category)
select pg_temp.concurrent_idea(n),'동시 요청 검증 아이디어 '||n,'일반 사용자가 겪는 구체적인 문제를 검증합니다.',
  '사용자 피드백을 바탕으로 검증 과정을 정리합니다.','생산성'
from generate_series(1,11) n;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.concurrent_user(2)::text,true);
do $$begin
  for n in 1..7 loop
    execute pg_temp.concurrent_review_sql(n);
  end loop;
end$$;
select set_config('request.jwt.claim.sub',pg_temp.concurrent_user(3)::text,true);
do $$begin execute pg_temp.concurrent_review_sql(11); end$$;
do $$
declare target uuid;
begin
  select id into strict target from public.idea_reviews where idea_id=pg_temp.concurrent_idea(11);
  for voter in 4..7 loop
    perform set_config('request.jwt.claim.sub',pg_temp.concurrent_user(voter)::text,true);
    insert into public.idea_review_helpful(review_id) values(target);
  end loop;
end
$$;
commit;

select dblink_connect(side,
  format('dbname=%s user=%s host=%s port=%s application_name=proof_rewards_%s connect_timeout=5 options=-csearch_path=',
    current_database(),session_user,current_setting('unix_socket_directories'),current_setting('port'),side))
from (values ('left'),('right')) sessions(side);

create function pg_temp.begin_reward_writer(side text, actor integer) returns void language plpgsql as $$
begin
  perform dblink_exec(side,'begin');
  perform dblink_exec(side,'set local statement_timeout = 15000');
  perform dblink_exec(side,'set local role authenticated');
  perform dblink_exec(side,format('set local request.jwt.claim.sub = %L',pg_temp.concurrent_user(actor)));
end
$$;
create function pg_temp.wait_for_reward_writer() returns boolean language plpgsql as $$
begin
  for attempt in 1..100 loop
    perform pg_stat_clear_snapshot();
    if exists (select 1 from pg_stat_activity where datname=current_database()
      and application_name='proof_rewards_right' and wait_event_type='Lock') then
      return true;
    end if;
    perform pg_sleep(0.02);
  end loop;
  return false;
end
$$;
create function pg_temp.collect_reward_writer(side text) returns integer language plpgsql as $$
declare affected integer;
begin
  select n into strict affected from dblink_get_result(side) as result(n integer);
  perform n from dblink_get_result(side) as drained(n integer);
  return affected;
end
$$;

select plan(13);
select pg_temp.begin_reward_writer('left',2);
select pg_temp.begin_reward_writer('right',2);
select * from dblink('left',pg_temp.concurrent_review_sql(8)) as first_review(n integer);
select dblink_send_query('right',pg_temp.concurrent_review_sql(9));
select ok(pg_temp.wait_for_reward_writer(),'second valid review waits while first locks the reward balance');
select dblink_exec('left','commit');
select is(pg_temp.collect_reward_writer('right'),1,'waiting review still saves after competing award');
select dblink_exec('right','commit');
select is((select coalesce(sum(rep_delta),0)::integer from public.reward_events where recipient_id=pg_temp.concurrent_user(2)),
  40,'concurrent valid requests cannot exceed daily REP cap');
select is((select coalesce(sum(pending_mp_delta),0)::integer from public.reward_events where recipient_id=pg_temp.concurrent_user(2)),
  40,'over-cap review cannot add pending MP');
select is((select state::text from public.reward_events where idea_id=pg_temp.concurrent_idea(9)),'cap_pending',
  'the losing review is saved with its cap decision pending');

select pg_temp.begin_reward_writer('left',2);
select pg_temp.begin_reward_writer('right',2);
select * from dblink('left',pg_temp.concurrent_review_sql(10)) as first_review(n integer);
select dblink_send_query('right',pg_temp.concurrent_review_sql(10));
select ok(pg_temp.wait_for_reward_writer(),'overlapping retries wait for the unique review');
select dblink_exec('left','commit');
select is(pg_temp.collect_reward_writer('right'),0,'duplicate review insert creates no second row');
select dblink_exec('right','commit');
select is((select count(*) from public.reward_events where idea_id=pg_temp.concurrent_idea(10)),1::bigint,
  'overlapping retries create exactly one award event');

select pg_temp.begin_reward_writer('left',8);
select pg_temp.begin_reward_writer('right',9);
select * from dblink('left',format($query$
  with added as (insert into public.idea_review_helpful(review_id) values (%L) returning review_id)
  select count(*)::integer from added
  $query$,(select id from public.idea_reviews where idea_id=pg_temp.concurrent_idea(11)))) as first_helpful(n integer);
select dblink_send_query('right',format($query$
  with added as (insert into public.idea_review_helpful(review_id) values (%L) returning review_id)
  select count(*)::integer from added
  $query$,(select id from public.idea_reviews where idea_id=pg_temp.concurrent_idea(11))));
select ok(pg_temp.wait_for_reward_writer(),'the competing Helpful waits for the last reward slot');
select dblink_exec('left','commit');
select is(pg_temp.collect_reward_writer('right'),1,'competing Helpful still saves');
select dblink_exec('right','commit');
select is((select count(*) from public.reward_events where idea_id=pg_temp.concurrent_idea(11) and kind='helpful'),5::bigint,
  'competing Helpful votes cannot create a sixth award event');
select is((select count(*) from public.idea_review_helpful h join public.idea_reviews r on r.id=h.review_id
  where r.idea_id=pg_temp.concurrent_idea(11)),6::bigint,'all six Helpful votes persist');
select is((select coalesce(sum(rep_delta),0)::integer from public.reward_events where idea_id=pg_temp.concurrent_idea(11)),
  15,'five awards and the first review both contribute to REP');

select dblink_disconnect(side) from (values ('left'),('right')) sessions(side);
select * from finish();
