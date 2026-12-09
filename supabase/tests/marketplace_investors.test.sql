begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('8b000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.i(n integer) returns uuid language sql immutable as $$
  select ('8b400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true);
$$;
create function pg_temp.listing_input(idea uuid, kind text) returns jsonb language sql stable as $$
  select jsonb_build_object('idea_id', idea, 'sale_type', kind, 'asking_price', 8000000, 'reserve_price', 5000000,
    'offer_deadline', to_char(current_date + 10, 'YYYY-MM-DD'), 'stage', '작동 시제품',
    'business_model', '제품 직접 판매와 팀용 액세서리', 'progress', '시제품 제작과 사용자 인터뷰 완료',
    'included_assets', jsonb_build_array('사업계획서', '시장 조사', '프로토타입'), 'excluded_assets', jsonb_build_array('특허'))
$$;
create function pg_temp.offer_input(amount bigint) returns jsonb language sql immutable as $$
  select jsonb_build_object('price', amount, 'organization', 'ABC Labs', 'purpose', '직접 사업화',
    'intended_use', '기존 제품팀과 통합해 출시를 준비합니다.', 'requested_assets', jsonb_build_array('사업계획서', '프로토타입', '없는 항목'),
    'conditions', '1개월 인수인계 지원', 'message', '프로토타입과 시장 조사 자료를 확인하고 싶습니다.')
$$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.u(n),'authenticated','authenticated',
  'market-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Market '||n),now(),now()
from generate_series(1,20) n;
-- 1 seller, 2 buyer, 3 second buyer, 4..19 reviewers
select pg_temp.as_user(1);
insert into public.ideas(id,title,problem,solution,category) values
  (pg_temp.i(1),'검증된 판매 아이디어','검증된 아이디어만 판매할 수 있어야 합니다.','배지를 받은 IDEA로 판매를 등록합니다.','생산성'),
  (pg_temp.i(2),'검증 전 아이디어','배지가 없는 아이디어는 판매할 수 없습니다.','검증을 먼저 받도록 안내합니다.','생산성');
-- Fifteen reviewers with positive intent give IDEA 1 the badge.
do $$ begin
  for n in 4..18 loop
    perform set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true);
    insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
    values (pg_temp.i(1),'필요함','구매/사용할 생각 있음',10000,'문제 정의가 분명하고 이해하기 쉽습니다.','가격 정보를 조금 더 알려주세요.',false);
  end loop;
end $$;

select plan(21);

set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$select public.market_create_listing(pg_temp.listing_input(pg_temp.i(2), 'best_offer'))$$, '22023', null,
  'an IDEA without the validation badge cannot be listed');
select set_config('t.l', public.market_create_listing(pg_temp.listing_input(pg_temp.i(1), 'best_offer'))::text, true);
select is((select status from public.market_listings where id = current_setting('t.l')::uuid), 'active', 'a badged IDEA can be listed');
select throws_ok($$select public.market_create_listing(pg_temp.listing_input(pg_temp.i(1), 'buy_now'))$$, '23505', null,
  'one IDEA has one open listing');
select pg_temp.as_user(2);
select throws_ok($$select public.market_create_listing(pg_temp.listing_input(pg_temp.i(1), 'best_offer'))$$, '42501', null,
  'only the IDEA author can list it');

-- Offers
select pg_temp.as_user(1);
select throws_ok($$select public.market_submit_offer(current_setting('t.l')::uuid, pg_temp.offer_input(7000000), gen_random_uuid())$$, '42501', null,
  'sellers cannot offer on their own listing');
select pg_temp.as_user(2);
select set_config('t.o2', public.market_submit_offer(current_setting('t.l')::uuid, pg_temp.offer_input(7500000), '8b800000-0000-4000-8000-000000000001')::text, true);
select is((select requested_assets from public.market_offers where id = current_setting('t.o2')::uuid), array['사업계획서','프로토타입'],
  'requested assets are limited to what the listing includes');
select is(public.market_submit_offer(current_setting('t.l')::uuid, pg_temp.offer_input(7500000), '8b800000-0000-4000-8000-000000000001')::text,
  current_setting('t.o2'), 'a retried offer returns the same offer');
select throws_ok($$select public.market_submit_offer(current_setting('t.l')::uuid, pg_temp.offer_input(7600000), gen_random_uuid())$$, '23505', null,
  'one pending offer per buyer and listing');
select pg_temp.as_user(3);
select set_config('t.o3', public.market_submit_offer(current_setting('t.l')::uuid, pg_temp.offer_input(8500000), gen_random_uuid())::text, true);
select is((select count(*) from public.market_offers where listing_id = current_setting('t.l')::uuid), 1::bigint,
  'a buyer sees only their own offer');
select is((select offers from public.market_listing_stats(array[current_setting('t.l')::uuid])), 2::bigint,
  'public stats show the offer count without identities');

-- Data room
select public.market_request_access(current_setting('t.l')::uuid);
select pg_temp.as_user(1);
select is((select count(*) from public.market_offers where listing_id = current_setting('t.l')::uuid), 2::bigint, 'the seller sees every offer');
select public.market_decide_access((select id from public.market_access_requests where buyer_id = pg_temp.u(3)), true);
select pg_temp.as_user(3);
select is((select status from public.market_access_requests where buyer_id = pg_temp.u(3)), 'approved', 'the seller approves data room access');

-- Accept and transfer
select pg_temp.as_user(2);
select throws_ok($$select public.market_decide_offer(current_setting('t.o3')::uuid, true)$$, '42501', null, 'buyers cannot accept offers');
select pg_temp.as_user(1);
select set_config('t.t', public.market_decide_offer(current_setting('t.o3')::uuid, true)::text, true);
select is((select status from public.market_listings where id = current_setting('t.l')::uuid), 'transfer_pending', 'accepting starts the transfer');
select is((select status from public.market_offers where id = current_setting('t.o2')::uuid), 'rejected', 'other pending offers are closed');
select public.market_advance(current_setting('t.t')::uuid) from generate_series(1,4);
select throws_ok($$select public.market_advance(current_setting('t.t')::uuid)$$, '42501', null, 'only the buyer confirms the transfer');
select pg_temp.as_user(3);
select is(public.market_advance(current_setting('t.t')::uuid), 'completed', 'the buyer confirms receipt');
select is((select status from public.market_listings where id = current_setting('t.l')::uuid), 'sold', 'the listing becomes sold');

-- Investor Connect
select pg_temp.as_user(1);
select throws_ok($$select public.investor_save_project(null, jsonb_build_object('idea_id', pg_temp.i(2), 'investment_stage', 'Pre-Seed',
  'desired_amount', 150000000, 'team_size', 3, 'market', '재택근무자와 수험생', 'business_model', '기기 판매와 구독',
  'progress', '시제품 제작 완료', 'team', '기획·디자인·개발 3명', 'use_of_funds', '금형과 초도 생산'))$$, '22023', null,
  'investor projects also require the validation badge');
select set_config('t.p', public.investor_save_project(null, jsonb_build_object('idea_id', pg_temp.i(1), 'investment_stage', 'Pre-Seed',
  'desired_amount', 150000000, 'team_size', 3, 'market', '재택근무자와 수험생', 'business_model', '기기 판매와 구독',
  'progress', '시제품 제작 완료', 'team', '기획·디자인·개발 3명', 'use_of_funds', '금형과 초도 생산'))::text, true);
select pg_temp.as_user(2);
select set_config('t.int', public.investor_send_interest(current_setting('t.p')::uuid,
  '{"organization":"Seed Partners","amount":50000000,"message":"시제품 데모와 팀 미팅을 요청드립니다."}')::text, true);
select throws_ok($$select public.investor_respond(current_setting('t.int')::uuid, true, '좋습니다')$$, '42501', null,
  'only the project owner responds');
select pg_temp.as_user(1);
select public.investor_respond(current_setting('t.int')::uuid, true, '다음 주에 미팅을 잡고 싶습니다.');
select pg_temp.as_user(2);
select is((select status from public.investor_interests where id = current_setting('t.int')::uuid), 'meeting_requested',
  'the investor sees the owner''s meeting request');

select * from finish();
rollback;
