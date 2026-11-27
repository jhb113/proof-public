begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(42);

create function pg_temp.reward_user(n integer) returns uuid language sql immutable as $$
  select ('83000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.reward_idea(n integer) returns uuid language sql immutable as $$
  select ('83400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.reward_test_review(n integer) returns uuid language sql as $$
  insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
  values (pg_temp.reward_idea(n),'필요함','가격에 따라 고려',0,
    '실제 사용 조건과 문제를 구체적으로 설명했습니다.',
    '가능한 사용 환경과 실행 제약을 조금 더 제시해 주세요.',false)
  returning id;
$$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.reward_user(n),'authenticated','authenticated',
  'rewards-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Reward fixture '||n),now(),now()
from generate_series(1,10) n;

select set_config('request.jwt.claim.sub',pg_temp.reward_user(1)::text,true);
insert into public.ideas(id,title,problem,solution,category)
select pg_temp.reward_idea(n),'보상 검증 아이디어 '||n,'일반 사용자가 겪는 구체적인 문제를 검증합니다.',
  '사용자 피드백을 바탕으로 검증 과정을 정리합니다.','생산성'
from generate_series(1,14) n;
insert into public.idea_samples(idea_id,slug,summary,target_audience,development_stage,allow_reviews)
values(pg_temp.reward_idea(2),'rewards-practice-fixture','보상 제외 확인용 샘플 아이디어','평가를 체험하는 가상 사용자','아이디어 구상',true);

set local role authenticated;
select throws_ok($$select pg_temp.reward_test_review(1)$$,'42501',null,'IDEA authors cannot review their own IDEA');
select set_config('request.jwt.claim.sub',pg_temp.reward_user(2)::text,true);
select set_config('rewards.review',pg_temp.reward_test_review(1)::text,true);
select is((select rep_delta::integer from public.reward_events where kind='first_review'),5,'first review earns five REP');
select is((select state::text from public.reward_events where kind='first_review'),'recorded','first review is recorded');
select is((public.my_reward_summary()->>'pending_mp')::integer,5,'first review adds five pending MP');
select is((public.my_reward_summary()->>'available_mp')::integer,0,'pending MP never becomes spendable automatically');
select throws_ok($$select pg_temp.reward_test_review(1)$$,'23505',null,'duplicate review is still rejected');
select throws_ok($$insert into public.idea_review_helpful(review_id) values(current_setting('rewards.review')::uuid)$$,
  '42501',null,'reviewer cannot mark own review Helpful');

select set_config('rewards.sample_review',pg_temp.reward_test_review(2)::text,true);
select is((select count(*) from public.reward_events where idea_id=pg_temp.reward_idea(2)),0::bigint,'official sample review earns no reward');
select set_config('request.jwt.claim.sub',pg_temp.reward_user(1)::text,true);
insert into public.idea_review_helpful(review_id) values(current_setting('rewards.sample_review')::uuid);
select is((select helpful_count from public.idea_review_summary(pg_temp.reward_idea(2))),1,'sample Helpful remains functional');

do $$
begin
  for voter in 5..10 loop
    perform set_config('request.jwt.claim.sub',pg_temp.reward_user(voter)::text,true);
    insert into public.idea_review_helpful(review_id) values(current_setting('rewards.review')::uuid);
  end loop;
end
$$;
select is((select helpful_count from public.idea_review_summary(pg_temp.reward_idea(1))),6,'all six valid Helpful reactions remain visible');
select is((select count(*) from public.reward_events where recipient_id=pg_temp.reward_user(2)),0::bigint,'other members cannot read award history');
select ok(not has_column_privilege('authenticated','public.reward_events','actor_id','SELECT'),'award ledger does not disclose Helpful voters');
select ok(not has_table_privilege('authenticated','public.reward_events','INSERT'),'members cannot create rewards');
select ok(not has_table_privilege('authenticated','public.reward_events','UPDATE') and
  not has_table_privilege('authenticated','public.reward_events','DELETE'),'members cannot mutate existing award history');

select set_config('request.jwt.claim.sub',pg_temp.reward_user(5)::text,true);
delete from public.idea_review_helpful where review_id=current_setting('rewards.review')::uuid;
insert into public.idea_review_helpful(review_id) values(current_setting('rewards.review')::uuid);
select set_config('request.jwt.claim.sub',pg_temp.reward_user(2)::text,true);
select is((select count(*) from public.reward_events where kind='helpful'),5::bigint,'Helpful cap and toggle idempotency');
select is((public.my_reward_summary()->>'rep')::integer,15,'profile summary matches review and five Helpful awards');
select is((public.my_reward_summary()->>'pending_mp')::integer,20,'Helpful awards earn three pending MP apiece');
select is((select count(*) from public.reward_events where idea_id=pg_temp.reward_idea(2)),0::bigint,'official sample Helpful earns no reward');
select is((select count(*) from public.reward_events where kind='ai_quality'),0::bigint,'unscored reviews create no AI award');

update public.idea_reviews set good='관찰 결과와 사용 흐름을 수정했습니다.' where id=current_setting('rewards.review')::uuid;
update public.idea_reviews set deleted_at=now() where id=current_setting('rewards.review')::uuid;
select is((public.my_reward_summary()->>'rep')::integer,15,'edit and soft deletion preserve legitimate earned REP');
select throws_ok($$select pg_temp.reward_test_review(1)$$,'23505',null,'same-version recreation after deletion remains blocked');
reset role;
update public.ideas set current_version=2 where id=pg_temp.reward_idea(1);
set local role authenticated;
select isnt(pg_temp.reward_test_review(1)::text,current_setting('rewards.review'),'new IDEA version allows legitimate new review');
select is((select count(*) from public.reward_events where kind='first_review' and idea_id=pg_temp.reward_idea(1)),1::bigint,
  'new IDEA version cannot earn the original first-review award again');

select pg_temp.reward_test_review(n) from generate_series(3,8) n;
select is((public.my_reward_summary()->>'rep')::integer,40,'daily REP cap permits exactly forty');
select is((public.my_reward_summary()->>'pending_mp')::integer,45,'event over REP cap credits neither counter');
select is((select state::text from public.reward_events where idea_id=pg_temp.reward_idea(8)),'cap_pending',
  'over-cap event is preserved for policy review without credit');
select is((select rep_delta::integer+pending_mp_delta::integer+available_mp_delta::integer
  from public.reward_events where idea_id=pg_temp.reward_idea(8)),0,'over-cap event does not move any balance');

reset role;
-- Model reviews already present at rollout. The rewarding trigger is suspended only
-- while creating these synthetic rows, inside this test transaction.
alter table public.idea_reviews disable trigger reward_first_review;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.reward_user(3)::text,true);
select pg_temp.reward_test_review(n) from generate_series(9,13) n;
reset role;
alter table public.idea_reviews enable trigger reward_first_review;
set local role authenticated;
do $$
declare target uuid;
begin
  for n in 9..13 loop
    select id into strict target from public.idea_reviews where idea_id=pg_temp.reward_idea(n);
    for voter in 5..(case when n=13 then 5 else 9 end) loop
      perform set_config('request.jwt.claim.sub',pg_temp.reward_user(voter)::text,true);
      insert into public.idea_review_helpful(review_id) values(target);
    end loop;
  end loop;
end
$$;
select set_config('request.jwt.claim.sub',pg_temp.reward_user(3)::text,true);
select is((public.my_reward_summary()->>'pending_mp')::integer,60,'daily MP cap permits exactly sixty');
select is((public.my_reward_summary()->>'rep')::integer,40,'twenty Helpful claims reach both daily ceilings exactly');
select is((select count(*) from public.reward_events where kind='helpful' and state='cap_pending'),1::bigint,
  'the next qualifying Helpful remains recorded for a later policy decision');

reset role;
update public.ideas set current_version=2 where id=pg_temp.reward_idea(9);
set local role authenticated;
select pg_temp.reward_test_review(9);
select is((select count(*) from public.reward_events where kind='first_review'),0::bigint,
  'an original review predating rollout cannot be rewarded through a new version');

reset role;
select set_config('rewards.original_event',(
  select id::text from public.reward_events where idea_id=pg_temp.reward_idea(1) and kind='first_review'
),true);
select set_config('rewards.correction',proof_private.correct_reward_event(current_setting('rewards.original_event')::bigint,
  '83000000-0000-4000-8000-100000000001',5::smallint,2::smallint,'Tested correction')::text,true);
select is(proof_private.correct_reward_event(current_setting('rewards.original_event')::bigint,
  '83000000-0000-4000-8000-100000000001',5::smallint,2::smallint,'Tested correction')::text,
  current_setting('rewards.correction'),'retrying a correction returns the original correction event');
select throws_ok($$select proof_private.correct_reward_event(current_setting('rewards.original_event')::bigint,
  '83000000-0000-4000-8000-100000000002',1::smallint,0::smallint,'Excess correction')$$,
  'P0001','Correction exceeds the remaining award','operator cannot correct more than originally granted');
select ok(not has_function_privilege('authenticated','proof_private.correct_reward_event(bigint,uuid,smallint,smallint,text)','EXECUTE'),
  'ordinary members cannot request arbitrary corrections');
select throws_ok($$insert into public.reward_events
  (recipient_id,kind,state,idea_id,review_id,idea_version,review_edit_count,requested_rep,requested_mp,
    rep_delta,pending_mp_delta,reward_day,created_at)
  values (pg_temp.reward_user(2),'ai_quality','recorded',pg_temp.reward_idea(1),current_setting('rewards.review')::uuid,
    1,0,10,10,10,10,current_date,now())$$,'23514',null,'deferred AI award is blocked by the database');

set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.reward_user(2)::text,true);
select pg_temp.reward_test_review(14);
select is((select state::text from public.reward_events where idea_id=pg_temp.reward_idea(14)),'cap_pending',
  'operator correction does not reopen the original daily quota');
select is((public.my_reward_summary()->>'rep')::integer,35,'ledger balance incorporates the explicit correction');
select is((select rep_delta::integer from public.reward_events where id=current_setting('rewards.original_event')::bigint),
  5,'the original award is retained as evidence for the correction');
select is((select reason from public.reward_events where id=current_setting('rewards.correction')::bigint),
  'Tested correction','owner can read the attached correction reason');
update public.profiles set is_public=false where id=pg_temp.reward_user(2);
select is((select tier::text from public.reward_rep_totals where recipient_id=pg_temp.reward_user(2)),'Newcomer',
  'profile tier projection agrees with the awarded REP');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select is((select count(*) from public.reward_rep_totals where recipient_id=pg_temp.reward_user(2)),0::bigint,
  'a private profile has no public tier');
select ok(not has_function_privilege('anon','public.my_reward_summary()','EXECUTE'),'anonymous readers cannot retrieve account balances');

select * from finish();
rollback;
