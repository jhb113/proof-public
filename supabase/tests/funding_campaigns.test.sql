begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(61);

create function pg_temp.fund_user(n integer) returns uuid language sql immutable as $$
  select ('85000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.fund_idea(n integer) returns uuid language sql immutable as $$
  select ('85400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.fund_input(idea uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'idea_id', idea,
    'title', '모의 펀딩 검증 프로젝트',
    'summary', '운영자 심사를 거쳐 공개되는 모의 펀딩입니다.',
    'plan', repeat('제작 계획과 단계별 실행 방법을 구체적으로 설명합니다. ', 4),
    'schedule', '1개월 설계, 2개월 시제품, 3개월 제작',
    'material_urls', jsonb_build_array('https://example.com/mockup.png'),
    'has_working_prototype', false,
    'goal_amount', 1000000,
    'duration_days', 30,
    'reward_delivery_date', to_char(current_date + 120, 'YYYY-MM-DD'),
    'rewards', jsonb_build_array(
      jsonb_build_object('title','얼리버드','description','첫 제작분을 받아보는 리워드입니다.','price',30000,'quantity_limit',1),
      jsonb_build_object('title','기본 리워드','description','기본 구성의 제품을 받아보는 리워드입니다.','price',45000)
    )
  )
$$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.fund_user(n)::text, true);
$$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.fund_user(n),'authenticated','authenticated',
  'funding-'||n||'@proof.test','',case when n = 5 then null else now() end,
  jsonb_build_object('display_name','Funding fixture '||n),now(),now()
from generate_series(1,6) n;
-- 1 creator, 2 backer, 3 operator, 4 other creator, 5 unverified, 6 backer
insert into proof_private.operators(user_id, note) values (pg_temp.fund_user(3), 'pgTAP operator fixture');

select pg_temp.as_user(1);
insert into public.ideas(id,title,problem,solution,category) values
  (pg_temp.fund_idea(1),'펀딩 신청 아이디어 하나','창작자가 펀딩 신청 흐름을 검증해야 합니다.','운영자 심사와 모의 후원을 확인합니다.','생산성');
insert into public.ideas(id,title,problem,solution,category,visibility) values
  (pg_temp.fund_idea(2),'초안 상태 아이디어 하나','공개 전 아이디어는 펀딩을 신청할 수 없습니다.','공개 후 다시 신청하도록 안내합니다.','생산성','draft');
select pg_temp.as_user(4);
insert into public.ideas(id,title,problem,solution,category) values
  (pg_temp.fund_idea(4),'다른 창작자의 아이디어','다른 창작자의 아이디어로는 신청할 수 없습니다.','소유자만 신청할 수 있도록 합니다.','생산성');

-- Applying: no badge, review count or quality score is required.
set local role authenticated;
select pg_temp.as_user(1);
select is((select count(*) from public.idea_reviews where idea_id = pg_temp.fund_idea(1)), 0::bigint,
  'the IDEA has no reviews and no validation badge');
select set_config('fund.c1', public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(1)))::text, true);
select is((select status from public.funding_campaigns where id = current_setting('fund.c1')::uuid), 'submitted',
  'an IDEA owner can apply without the community validation badge');
select is((select count(*) from public.funding_rewards where campaign_id = current_setting('fund.c1')::uuid), 2::bigint,
  'rewards are stored with the application');
select is((select action from public.funding_campaign_events where campaign_id = current_setting('fund.c1')::uuid), 'submitted',
  'submission is recorded in the history');
select throws_ok($$select public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(1)))$$, '23505', null,
  'one open application per IDEA');
select throws_ok($$select public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(2)))$$, '42501', null,
  'a draft IDEA cannot apply');
select throws_ok($$select public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(4)))$$, '42501', null,
  'another member''s IDEA cannot apply');
select throws_ok($$select public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(1)) - 'material_urls')$$, '22023', null,
  'materials are required');
select throws_ok($$select public.funding_submit(null, null, jsonb_set(pg_temp.fund_input(pg_temp.fund_idea(1)), '{material_urls}', '["http://example.com/a.png"]'))$$, '22023', null,
  'materials must use HTTPS');
select throws_ok($$select public.funding_submit(null, null, jsonb_set(pg_temp.fund_input(pg_temp.fund_idea(1)), '{has_working_prototype}', 'true'))$$, '22023', null,
  'a claimed working prototype needs evidence');
select throws_ok($$select public.funding_submit(null, null, jsonb_set(pg_temp.fund_input(pg_temp.fund_idea(1)), '{reward_delivery_date}', to_jsonb(to_char(current_date + 20, 'YYYY-MM-DD'))))$$, '22023', null,
  'the promised delivery date must follow the campaign end');
select throws_ok($$select public.funding_submit(null, null, jsonb_set(pg_temp.fund_input(pg_temp.fund_idea(1)), '{rewards}', '[]'))$$, '22023', null,
  'at least one reward is required');
select throws_ok($$select public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(1)) || '{"status":"published"}')$$, '22023', null,
  'server-managed fields cannot be supplied');
select throws_ok($$insert into public.funding_campaigns(idea_id,creator_id,title,summary,plan,schedule,material_urls,goal_amount,duration_days,reward_delivery_date)
  values (pg_temp.fund_idea(1),pg_temp.fund_user(1),'직접 삽입 시도','직접 삽입은 허용되지 않습니다.',repeat('x',120),repeat('y',30),'{https://example.com}',1000000,30,current_date+90)$$,
  '42501', null, 'members cannot insert campaigns directly');
select throws_ok($$update public.funding_campaigns set status = 'published' where id = current_setting('fund.c1')::uuid$$, '42501', null,
  'members cannot change status directly');

select pg_temp.as_user(5);
select throws_ok($$select public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(1)))$$, '42501', null,
  'an unverified account cannot apply');

-- Visibility before publication.
select pg_temp.as_user(2);
select is((select count(*) from public.funding_campaigns where id = current_setting('fund.c1')::uuid), 0::bigint,
  'other members cannot see an application under review');
select is((select count(*) from public.funding_rewards where campaign_id = current_setting('fund.c1')::uuid), 0::bigint,
  'other members cannot see rewards under review');
select is((select count(*) from public.funding_campaign_totals(array[current_setting('fund.c1')::uuid])), 0::bigint,
  'totals are hidden before publication');
select is(public.is_proof_operator(), false, 'a member is not an operator');
select throws_ok($$select public.funding_review(current_setting('fund.c1')::uuid, 1, 'approve', null)$$, '42501', null,
  'members cannot review');

select pg_temp.as_user(1);
select throws_ok($$select public.funding_publish(current_setting('fund.c1')::uuid, 1)$$, '22023', null,
  'an application cannot publish before approval');
select throws_ok($$select public.funding_review(current_setting('fund.c1')::uuid, 1, 'approve', null)$$, '42501', null,
  'creators cannot approve their own application');

-- Operator review.
select pg_temp.as_user(3);
select is(public.is_proof_operator(), true, 'a granted operator is recognised');
select is((select count(*) from public.funding_campaigns where status = 'submitted' and id = current_setting('fund.c1')::uuid), 1::bigint,
  'operators see the review queue');
select throws_ok($$select public.funding_review(current_setting('fund.c1')::uuid, 1, 'request_changes', '짧음')$$, '22023', null,
  'a change request needs a reason');
select throws_ok($$select public.funding_review(current_setting('fund.c1')::uuid, 9, 'approve', null)$$, 'PT409', null,
  'a stale review is refused');
select lives_ok($$select public.funding_review(current_setting('fund.c1')::uuid, 1, 'request_changes', '리워드 제공 일정을 더 구체적으로 적어주세요.')$$,
  'an operator can request changes');

select pg_temp.as_user(1);
select is((select status from public.funding_campaigns where id = current_setting('fund.c1')::uuid), 'changes_requested',
  'the creator sees the change request');
select is((select note from public.funding_campaign_events where campaign_id = current_setting('fund.c1')::uuid and action = 'changes_requested'),
  '리워드 제공 일정을 더 구체적으로 적어주세요.', 'the creator can read the operator note');
select ok(not has_column_privilege('authenticated', 'public.funding_campaign_events', 'actor_id', 'SELECT'),
  'the operator identity is not readable');
select throws_ok($$select public.funding_submit(current_setting('fund.c1')::uuid, 1, pg_temp.fund_input(pg_temp.fund_idea(1)))$$, 'PT409', null,
  'a stale resubmission is refused');
select lives_ok($$select public.funding_submit(current_setting('fund.c1')::uuid, 2, jsonb_set(pg_temp.fund_input(pg_temp.fund_idea(1)), '{schedule}', '"1개월 설계, 2개월 시제품, 3개월 제작, 4개월 리워드 제공"'))$$,
  'the creator can resubmit');
select is((select status || ':' || revision from public.funding_campaigns where id = current_setting('fund.c1')::uuid), 'submitted:3',
  'resubmission returns to the review queue');

select pg_temp.as_user(3);
select lives_ok($$select public.funding_review(current_setting('fund.c1')::uuid, 3, 'approve', null)$$, 'an operator can approve');

-- Publication.
select pg_temp.as_user(2);
select throws_ok($$select public.funding_publish(current_setting('fund.c1')::uuid, 4)$$, '42501', null,
  'other members cannot publish');
select pg_temp.as_user(1);
select throws_ok($$select public.funding_publish(current_setting('fund.c1')::uuid, 3)$$, 'PT409', null,
  'a stale publish answers PT409, which PostgREST never retries');
select ok(public.funding_publish(current_setting('fund.c1')::uuid, 4) > now(), 'the creator publishes the approved campaign');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('funding_submit', 'funding_withdraw', 'funding_review', 'funding_publish', 'funding_pledge', 'write_idea_v2')
  and p.prosrc like '%40001%'), 'no write function raises the retryable SQLSTATE 40001');
select is((select count(*) from public.funding_campaign_events where campaign_id = current_setting('fund.c1')::uuid), 5::bigint,
  'every transition is kept in the history');

reset role;
set local role anon;
select is((select count(*) from public.funding_campaigns where id = current_setting('fund.c1')::uuid), 1::bigint,
  'visitors see the published campaign');
select throws_ok($$select count(*) from public.funding_campaign_events$$, '42501', null, 'visitors cannot read review history');
reset role;
set local role authenticated;

-- Withdrawal and rejection keep history and free the IDEA for a new application.
select pg_temp.as_user(4);
select set_config('fund.c2', public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(4)))::text, true);
select lives_ok($$select public.funding_withdraw(current_setting('fund.c2')::uuid, 1)$$, 'a creator can withdraw before publication');
select is((select status from public.funding_campaigns where id = current_setting('fund.c2')::uuid), 'withdrawn', 'the withdrawal is kept');
select set_config('fund.c3', public.funding_submit(null, null, pg_temp.fund_input(pg_temp.fund_idea(4)))::text, true);
select isnt(current_setting('fund.c3'), current_setting('fund.c2'), 'a withdrawn application allows a new one');
select pg_temp.as_user(3);
select lives_ok($$select public.funding_review(current_setting('fund.c3')::uuid, 1, 'reject', '제작 계획을 확인할 자료가 부족합니다.')$$, 'an operator can reject with a reason');
select pg_temp.as_user(4);
select throws_ok($$select public.funding_submit(current_setting('fund.c3')::uuid, 2, pg_temp.fund_input(pg_temp.fund_idea(4)))$$, '22023', null,
  'a rejected application is closed');

-- Mock pledges.
select pg_temp.as_user(1);
select throws_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, null, 10000, 'mock_card', gen_random_uuid())$$, '42501', null,
  'creators cannot back their own campaign');
select pg_temp.as_user(2);
select set_config('fund.r1', (select id::text from public.funding_rewards where campaign_id = current_setting('fund.c1')::uuid and position = 1), true);
select throws_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, current_setting('fund.r1')::uuid, 1000, 'mock_card', gen_random_uuid())$$, '22023', null,
  'a reward pledge must match the reward price');
select throws_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, null, 10000, 'real_card', gen_random_uuid())$$, '22023', null,
  'only Mock payment methods are accepted');
select set_config('fund.p1', public.funding_pledge(current_setting('fund.c1')::uuid, current_setting('fund.r1')::uuid, 30000, 'mock_card',
  '85800000-0000-4000-8000-000000000001')::text, true);
select is(public.funding_pledge(current_setting('fund.c1')::uuid, current_setting('fund.r1')::uuid, 30000, 'mock_card',
  '85800000-0000-4000-8000-000000000001'), current_setting('fund.p1')::uuid, 'a retried request returns the same pledge');
select is((select raised::integer || '/' || backers from public.funding_campaign_totals(array[current_setting('fund.c1')::uuid])), '30000/1',
  'totals include the reservation');
select pg_temp.as_user(6);
select throws_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, current_setting('fund.r1')::uuid, 30000, 'mock_bank', gen_random_uuid())$$, '22023', null,
  'a sold-out reward refuses more reservations');
select lives_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, null, 5000, 'mock_wallet', gen_random_uuid())$$,
  'pure support without a reward is allowed');
select is((select count(*) from public.funding_pledges), 1::bigint, 'backers see only their own pledges');

select pg_temp.as_user(2);
select lives_ok($$select public.funding_cancel_pledge(current_setting('fund.p1')::uuid)$$, 'a backer can cancel while recruiting');
select is((select raised::integer || '/' || backers from public.funding_campaign_totals(array[current_setting('fund.c1')::uuid])), '5000/1',
  'cancelled reservations leave the totals');
select pg_temp.as_user(6);
select throws_ok($$select public.funding_cancel_pledge(current_setting('fund.p1')::uuid)$$, '42501', null,
  'members cannot cancel another backer''s pledge');
select lives_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, current_setting('fund.r1')::uuid, 30000, 'mock_bank', gen_random_uuid())$$,
  'a cancelled reservation frees the limited reward');

-- After the recruiting window, new pledges and free cancellation stop.
reset role;
update public.funding_campaigns set published_at = now() - interval '31 days', ends_at = now() - interval '1 day'
  where id = current_setting('fund.c1')::uuid;
set local role authenticated;
select pg_temp.as_user(2);
select throws_ok($$select public.funding_pledge(current_setting('fund.c1')::uuid, null, 5000, 'mock_card', gen_random_uuid())$$, '22023', null,
  'a closed campaign refuses new pledges');
select pg_temp.as_user(6);
select throws_ok($$select public.funding_cancel_pledge((select id from public.funding_pledges where status = 'reserved' limit 1))$$, '22023', null,
  'free cancellation ends with the campaign');
reset role;

select * from finish();
rollback;
