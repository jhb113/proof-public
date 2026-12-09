begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('8a000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.i(n integer) returns uuid language sql immutable as $$
  select ('8a400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true);
$$;
create function pg_temp.review(idea integer) returns void language sql as $$
  insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
  values (pg_temp.i(idea),'필요함','구매/사용할 생각 있음',10000,'문제 정의가 분명하고 이해하기 쉽습니다.','가격 정보를 조금 더 알려주세요.',false);
$$;
create function pg_temp.mp() returns integer language sql as $$ select (public.my_mp_status()->>'usable_mp')::integer $$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.u(n),'authenticated','authenticated',
  'mp-ex-'||n||'@proof.test','',now(),jsonb_build_object('display_name','MP exchange '||n),now(),now()
from generate_series(1,4) n;
-- 1 creator, 2 member, 3 operator, 4 second member
insert into proof_private.operators(user_id, note) values (pg_temp.u(3), 'pgTAP operator fixture');
select pg_temp.as_user(1);
insert into public.ideas(id,title,problem,solution,category)
select pg_temp.i(n),'MP 교환 검증 아이디어 '||n,'MP 교환을 검증하기 위한 문제입니다.','평가로 MP를 모아 교환합니다.','생산성'
from generate_series(1,4) n;

select plan(18);

set local role authenticated;
select pg_temp.as_user(2);
select pg_temp.review(n) from generate_series(1,4) n;
select is(pg_temp.mp(), 20, 'four first reviews give 20 usable MP');
select is(public.my_mp_status()->>'mp_rate', '100', 'a Newcomer gets 100 won per MP');

-- Funding campaign with an MP reward
select pg_temp.as_user(1);
select set_config('t.c', public.funding_submit(null, null, jsonb_build_object(
  'idea_id', pg_temp.i(1), 'title', 'MP 교환 펀딩', 'summary', 'MP 리워드 교환을 확인하는 모의 펀딩입니다.',
  'plan', repeat('제작 계획과 단계별 실행 방법을 구체적으로 설명합니다. ', 4), 'schedule', '1개월 설계, 2개월 시제품, 3개월 제작',
  'material_urls', jsonb_build_array('https://example.com/mockup.png'), 'has_working_prototype', false,
  'goal_amount', 100000, 'duration_days', 30, 'reward_delivery_date', to_char(current_date + 120, 'YYYY-MM-DD'),
  'rewards', jsonb_build_array(jsonb_build_object('title','한정 리워드','description','두 개만 준비한 리워드입니다.','price',20000,'quantity_limit',2))))::text, true);
select set_config('t.r', (select id::text from public.funding_rewards where campaign_id = current_setting('t.c')::uuid), true);
select public.funding_reward_set_mp(current_setting('t.r')::uuid, 6, 1);
select pg_temp.as_user(3);
select public.funding_review(current_setting('t.c')::uuid, 1, 'approve', null);
select pg_temp.as_user(1);
select public.funding_publish(current_setting('t.c')::uuid, (select revision from public.funding_campaigns where id = current_setting('t.c')::uuid));
select throws_ok($$select public.mp_exchange_reward(current_setting('t.r')::uuid, gen_random_uuid())$$, '42501', null,
  'creators cannot exchange MP for their own reward');

select pg_temp.as_user(2);
select set_config('t.x', public.mp_exchange_reward(current_setting('t.r')::uuid, '8a800000-0000-4000-8000-000000000001')::text, true);
select ok((select code like 'PROOF-RW-%' from public.mp_exchanges where id = current_setting('t.x')::uuid), 'a reward exchange issues a mock code');
select is(pg_temp.mp(), 14, 'the reward exchange spends its MP price');
select is(public.mp_exchange_reward(current_setting('t.r')::uuid, '8a800000-0000-4000-8000-000000000001')::text, current_setting('t.x'),
  'a retried exchange returns the same exchange');
select pg_temp.as_user(4);
select pg_temp.review(2);
select pg_temp.review(3);
select throws_ok($$select public.mp_exchange_reward(current_setting('t.r')::uuid, gen_random_uuid())$$, '22023', null,
  'MP units of a reward run out');
select public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 20000, 'mock_card', gen_random_uuid(), 0);
select throws_ok($$select public.funding_pledge(current_setting('t.c')::uuid, current_setting('t.r')::uuid, 20000, 'mock_card', gen_random_uuid(), 0)$$,
  '22023', null, 'pledges and MP exchanges share the reward quantity');
select is((select (reward_counts->>current_setting('t.r'))::integer from public.funding_campaign_totals(array[current_setting('t.c')::uuid])), 2,
  'reward counts include MP exchanges');
select pg_temp.as_user(1);
select throws_ok($$select public.funding_reward_set_mp(current_setting('t.r')::uuid, 9, 1)$$, '22023', null,
  'the MP price cannot change after an exchange');

-- Tier rate
reset role;
update public.reward_rep_totals set rep = 100 where recipient_id = pg_temp.u(2);
set local role authenticated;
select pg_temp.as_user(2);
select is(public.my_mp_status()->>'mp_rate', '110', 'a Contributor gets 110 won per MP');
select throws_ok($$select public.funding_pledge(current_setting('t.c')::uuid, null, 1000, 'mock_card', gen_random_uuid(), 5)$$,
  '22023', null, 'the tier rate still keeps the discount within half of the pledge');
select set_config('t.p', public.funding_pledge(current_setting('t.c')::uuid, null, 2200, 'mock_card', gen_random_uuid(), 10)::text, true);
select is((select mp_rate from public.funding_pledges where id = current_setting('t.p')::uuid), 110, 'the pledge stores the rate in force');

-- Point mall
select pg_temp.as_user(2);
select throws_ok($$select public.mp_shop_save(null, '{"title":"쿠폰","description":"모의 쿠폰입니다.","kind":"coupon","mp_price":3}')$$,
  '42501', null, 'members cannot list mall items');
select pg_temp.as_user(3);
select set_config('t.item', public.mp_shop_save(null, '{"title":"커피 쿠폰","description":"모의 커피 쿠폰입니다.","kind":"coupon","mp_price":3,"stock":1}')::text, true);
select set_config('t.vip', public.mp_shop_save(null, '{"title":"우선 체험권","description":"상위 등급 전용 모의 체험권입니다.","kind":"goods","mp_price":1,"min_tier":"Skilled"}')::text, true);
select pg_temp.as_user(2);
select set_config('t.coupon', public.mp_exchange_item(current_setting('t.item')::uuid, gen_random_uuid())::text, true);
select ok((select code like 'PROOF-%' and kind = 'shop' from public.mp_exchanges where id = current_setting('t.coupon')::uuid),
  'members exchange MP for a mock coupon code');
select throws_ok($$select public.mp_exchange_item(current_setting('t.vip')::uuid, gen_random_uuid())$$, '42501', null,
  'tier-gated items require the tier');
select pg_temp.as_user(4);
select throws_ok($$select public.mp_exchange_item(current_setting('t.item')::uuid, gen_random_uuid())$$, '22023', null,
  'limited stock runs out');

-- A failed campaign returns held MP
select pg_temp.as_user(2);
select set_config('t.before', pg_temp.mp()::text, true);
reset role;
update public.funding_campaigns set published_at = now() - interval '31 days', ends_at = now() - interval '1 day' where id = current_setting('t.c')::uuid;
set local role authenticated;
select pg_temp.as_user(2);
select is(pg_temp.mp(), current_setting('t.before')::integer + 6 + 10,
  'when a campaign fails, MP held by its exchanges and pledges returns');

select * from finish();
rollback;
