begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('88000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.i(n integer) returns uuid language sql immutable as $$
  select ('88400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true);
$$;
create function pg_temp.review(idea integer) returns void language sql as $$
  insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
  values (pg_temp.i(idea),'필요함','구매/사용할 생각 있음',10000,'문제 정의가 분명하고 이해하기 쉽습니다.','가격 정보를 조금 더 알려주세요.',false);
$$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.u(n),'authenticated','authenticated',
  'demo-flow-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Demo flow '||n),now(),now()
from generate_series(1,4) n;
-- 1 creator, 2 reviewer/backer, 3 operator, 4 other member
insert into proof_private.operators(user_id, note) values (pg_temp.u(3), 'pgTAP operator fixture');

select pg_temp.as_user(1);
insert into public.ideas(id,title,problem,solution,category) values
  (pg_temp.i(1),'시연 흐름 검증 아이디어','검증 흐름 전체를 확인해야 하는 문제가 있습니다.','평가와 펀딩과 버전 적용을 함께 확인합니다.','생산성'),
  (pg_temp.i(2),'두 번째 검증 아이디어','두 번째 평가로 MP를 더 적립해야 합니다.','다른 IDEA에 평가를 남겨 MP를 모읍니다.','생산성');
select pg_temp.as_user(3);
insert into public.ideas(id,title,problem,solution,category) values
  (pg_temp.i(3),'운영자 본인의 아이디어','운영자가 자기 IDEA를 심사하면 안 됩니다.','다른 운영자가 판단하도록 막습니다.','생산성');

select plan(22);

-- MP discount
set local role authenticated;
select pg_temp.as_user(2);
select pg_temp.review(1);
select pg_temp.review(2);
select is(public.my_usable_mp(), 10, 'two first reviews give 10 usable MP for mock discounts');

select pg_temp.as_user(1);
select set_config('t.c', public.funding_submit(null, null, jsonb_build_object(
  'idea_id', pg_temp.i(1), 'title', '시연 흐름 펀딩', 'summary', '시연 흐름을 확인하는 모의 펀딩입니다.',
  'plan', repeat('제작 계획과 단계별 실행 방법을 구체적으로 설명합니다. ', 4), 'schedule', '1개월 설계, 2개월 시제품, 3개월 제작',
  'material_urls', jsonb_build_array('https://example.com/mockup.png'), 'has_working_prototype', false,
  'goal_amount', 100000, 'duration_days', 30, 'reward_delivery_date', to_char(current_date + 120, 'YYYY-MM-DD'),
  'rewards', jsonb_build_array(jsonb_build_object('title','기본 리워드','description','기본 구성 리워드입니다.','price',19000))))::text, true);
select pg_temp.as_user(3);
select public.funding_review(current_setting('t.c')::uuid, 1, 'approve', null);
select pg_temp.as_user(1);
select public.funding_publish(current_setting('t.c')::uuid, (select revision from public.funding_campaigns where id = current_setting('t.c')::uuid));
select set_config('t.r', (select id::text from public.funding_rewards where campaign_id = current_setting('t.c')::uuid), true);

select pg_temp.as_user(2);
select throws_ok($$select public.funding_pledge(current_setting('t.c')::uuid, null, 1000, 'mock_card', gen_random_uuid(), 6)$$,
  '22023', null, 'MP cannot discount more than half of the pledge');
select throws_ok($$select public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 19000, 'mock_card', gen_random_uuid(), 11)$$,
  '22023', null, 'a member cannot spend more MP than earned');
select throws_ok($$select public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 19000, 'mock_card', gen_random_uuid(), -1)$$,
  '22023', null, 'negative MP is rejected');
select set_config('t.p', public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 19000, 'mock_wallet',
  '88800000-0000-4000-8000-000000000001', 6)::text, true);
select is((select mp_used from public.funding_pledges where id = current_setting('t.p')::uuid), 6, 'the pledge records the MP it used');
select is(public.my_usable_mp(), 4, 'MP held by a reserved pledge is no longer usable');
select is(public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 19000, 'mock_wallet',
  '88800000-0000-4000-8000-000000000001', 6)::text, current_setting('t.p'), 'a retried request returns the same pledge without spending twice');
select is(public.my_usable_mp(), 4, 'the retry did not hold more MP');
select is((select raised from public.funding_campaign_totals(array[current_setting('t.c')::uuid])), 19000::bigint,
  'campaign totals count the full reward price, not the discounted amount');
select throws_ok($$select public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 19000, 'mock_card', gen_random_uuid(), 5)$$,
  '22023', null, 'held MP cannot be spent again');
select public.funding_cancel_pledge(current_setting('t.p')::uuid);
select is(public.my_usable_mp(), 10, 'cancelling the pledge releases its MP');
reset role;
select is((select sum(pending_mp_delta)::integer from public.reward_events where recipient_id = pg_temp.u(2)), 10,
  'the reward ledger itself is never changed by MP use');

-- Operator decision on material IDEA changes
set local role authenticated;
select pg_temp.as_user(1);
select public.write_idea_v2(pg_temp.i(1), (select revision from public.ideas where id = pg_temp.i(1)),
  jsonb_build_object('title', '피드백을 반영한 시연 아이디어', 'solution', '평가 의견을 반영해 해결 방법을 바꾸었습니다.'), 'major', '평가 피드백 반영');
select is((select current_version from public.ideas where id = pg_temp.i(1)), 1, 'a major edit waits as a pending version');
select is((select count(*) from public.idea_version_queue()), 0::bigint, 'non-operators see an empty version queue');
select throws_ok($$select public.idea_version_decide(pg_temp.i(1), (select revision from public.ideas where id = pg_temp.i(1)), true, null)$$,
  '42501', null, 'members cannot apply versions');
select pg_temp.as_user(3);
select is((select count(*) from public.idea_version_queue() q where q.idea_id = pg_temp.i(1)), 1::bigint, 'operators see the pending version');
select throws_ok($$select public.idea_version_decide(pg_temp.i(1), (select revision from public.ideas where id = pg_temp.i(1)), false, null)$$,
  '22023', null, 'rejecting requires a note');
select public.idea_version_decide(pg_temp.i(1), (select revision from public.ideas where id = pg_temp.i(1)), true, null);
select is((select current_version from public.ideas where id = pg_temp.i(1)), 2, 'approval moves the IDEA to version 2');
select is((select title from public.ideas where id = pg_temp.i(1)), '피드백을 반영한 시연 아이디어', 'approval applies the requested content');
select pg_temp.as_user(4);
select pg_temp.review(1);
select is((select idea_version from public.idea_reviews where idea_id = pg_temp.i(1) and author_id = pg_temp.u(4)), 2,
  'new reviews count toward the applied version');

select pg_temp.as_user(3);
select public.write_idea_v2(pg_temp.i(3), (select revision from public.ideas where id = pg_temp.i(3)),
  jsonb_build_object('solution', '운영자 본인이 해결 방법을 크게 바꾸었습니다.'), 'major', '본인 수정 요청');
select throws_ok($$select public.idea_version_decide(pg_temp.i(3), (select revision from public.ideas where id = pg_temp.i(3)), true, null)$$,
  '42501', null, 'operators cannot decide their own IDEA');

select pg_temp.as_user(1);
select public.write_idea_v2(pg_temp.i(2), (select revision from public.ideas where id = pg_temp.i(2)),
  jsonb_build_object('solution', '근거 없이 해결 방법을 전부 바꾸었습니다.'), 'fundamental', '방향 전환');
select pg_temp.as_user(3);
select public.idea_version_decide(pg_temp.i(2), (select revision from public.ideas where id = pg_temp.i(2)), false, '변경 근거를 더 적어주세요.');
reset role;
select is((select decision from public.idea_versions where idea_id = pg_temp.i(2) order by revision desc limit 1), 'rejected',
  'a rejected request is recorded with its note');

select * from finish();
rollback;
