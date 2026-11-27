\set ON_ERROR_STOP on
\if :{?run_proof_validation_concurrency}
\else
  \set run_proof_validation_concurrency false
\endif
\if :run_proof_validation_concurrency
\else
  do $$begin raise exception 'Explicit opt-in required for this disposable PostgreSQL clone test'; end$$;
\endif

do $$
begin
  if inet_server_addr() is not null or current_database() !~ '^proof_validation_[a-z0-9_]+$'
    or current_setting('unix_socket_directories') !~ '^/[a-zA-Z0-9_/-]+$'
    or session_user !~ '^[a-zA-Z0-9_]+$' then
    raise exception 'Expected a disposable proof_validation_* database using one local Unix socket';
  end if;
end
$$;

create extension if not exists dblink with schema extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create function pg_temp.validation_race_user(n integer) returns uuid language sql immutable as $$
  select ('87000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;

create function pg_temp.validation_race_idea() returns uuid language sql immutable as $$
  select '87400000-0000-4000-8000-000000000001'::uuid
$$;

create function pg_temp.validation_race_review_sql(positive boolean) returns text language sql as $$
  select format($query$
    with added as (
      insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
      values (%L,'필요함',%L,0,'사용 조건과 문제를 구체적으로 확인했습니다.',
        '가능한 사용 환경과 실행 제약을 조금 더 제시해 주세요.',false)
      returning id
    )
    select count(*)::integer from added
  $query$,pg_temp.validation_race_idea(),case when positive then '구매/사용할 생각 있음' else '가격에 따라 고려' end)
$$;

create function pg_temp.validation_race_metric_sql(field text) returns text language sql as $$
  select format('select to_jsonb(v)->>%L from public.idea_community_validation v where v.idea_id=%L',
    field,pg_temp.validation_race_idea())
$$;

begin;
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.validation_race_user(n),'authenticated','authenticated',
  'validation-race-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Validation race '||n),now(),now()
from generate_series(1,3) n;
select set_config('request.jwt.claim.sub',pg_temp.validation_race_user(1)::text,true);
insert into public.ideas(id,title,problem,solution,category,visibility)
values(pg_temp.validation_race_idea(),'동시 검증 IDEA','평가 트랜잭션의 스냅샷 경계를 검증합니다.',
  '서로 다른 연결의 읽기와 쓰기를 비교합니다.','생산성','published');
commit;

select dblink_connect(side,
  format('dbname=%s user=%s host=%s port=%s application_name=proof_validation_%s connect_timeout=5 options=-csearch_path=',
    current_database(),session_user,current_setting('unix_socket_directories'),current_setting('port'),side))
from (values ('left'),('right')) sessions(side);

create function pg_temp.begin_validation_writer(side text, actor integer) returns void language plpgsql as $$
begin
  perform dblink_exec(side,'begin');
  perform dblink_exec(side,'set local statement_timeout = 15000');
  perform dblink_exec(side,'set local role authenticated');
  perform dblink_exec(side,format('set local request.jwt.claim.sub = %L',pg_temp.validation_race_user(actor)));
end
$$;

select plan(12);

-- Both authenticated writes finish their INSERT while the other transaction remains open.
select pg_temp.begin_validation_writer('left',2);
select pg_temp.begin_validation_writer('right',3);
select is(n,1,'first independent session writes its review') from dblink('left',pg_temp.validation_race_review_sql(true)) as writer(n integer);
select is(n,1,'second writes its review before the first commits') from dblink('right',pg_temp.validation_race_review_sql(false)) as writer(n integer);
select is((select reviewers::integer from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  0,'a reader sees neither uncommitted review');
select dblink_exec('left','commit');
select is((select reviewers::integer from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  1,'a reader sees exactly the first commit');
select dblink_exec('right','commit');
select is((select reviewers::integer from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  2,'both commits contribute with no lost aggregate update');
select is((select purchase_percent::numeric from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  50::numeric,'the committed purchase ratio includes both writers');

-- A version switch can complete while the older MVCC snapshot is still open.
select dblink_exec('left','begin isolation level repeatable read read only');
select is(metric,'1','the older snapshot begins on IDEA version one')
  from dblink('left',pg_temp.validation_race_metric_sql('idea_version')) as snapshot(metric text);
select dblink_exec('right',format('update public.ideas set current_version=2 where id=%L',pg_temp.validation_race_idea()));
select is(metric,'1','the open snapshot does not acquire a new version mid-read')
  from dblink('left',pg_temp.validation_race_metric_sql('idea_version')) as snapshot(metric text);
select is((select idea_version::integer from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  2,'a fresh independent reader sees the new IDEA version');

select pg_temp.begin_validation_writer('right',2);
select * from dblink('right',pg_temp.validation_race_review_sql(true)) as writer(n integer);
select dblink_exec('right','commit');
select dblink_exec('right',format($query$
  update public.idea_review_quality
  set status='completed',dispatch_authorized_at=now(),specificity=25,reasoning=30,usefulness=35,relevance=10,
      explanation='Old version test score',model='validation-race-fixture',completed_at=now()
  where idea_id=%L and idea_version=1
  $query$,pg_temp.validation_race_idea()));
select dblink_exec('left','commit');
select is((select reviewers::integer from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  1,'the current aggregate keeps only the new version reviewer');
select is((select scored_reviews::integer from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  0,'an older version completion never overwrites the current evidence');
select ok((select quality_percent is null and not badge_awarded from public.idea_community_validation where idea_id=pg_temp.validation_race_idea()),
  'late historical scores cannot manufacture a badge or percent');

select dblink_disconnect(side) from (values ('left'),('right')) sessions(side);
select * from finish();
