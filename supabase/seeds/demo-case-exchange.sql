-- Proof 사업 시연용 사례 3 (DEMO): MP 교환소 상품, 평가자 전용 MP 리워드,
-- Marketplace 판매·제안, Investor Connect 소개·관심. demo-case.sql·demo-case-ended.sql 이후에 실행한다.
-- 실행 전 set_config('proof.demo_operator_email', '<운영자 이메일>', true)로 상품을 등록할 운영자를 지정한다.
do $exchange$
declare
  op uuid;
  maker uuid := md5('proof:demo:v1:maker')::uuid;
  maker2 uuid := md5('proof:demo:v1:maker2')::uuid;
  pot uuid;
  clip uuid;
  listing uuid;
  project uuid;
  reward uuid;
  reviewer uuid;
  n integer;
begin
  select id into pot from public.ideas where author_id = maker and title = '물 줄 때를 알려주는 화분 받침';
  select id into clip from public.ideas where author_id = maker2 and title = '책상 끝에 끼우는 케이블 정리 클립';
  if pot is null or clip is null then raise exception 'run demo-case.sql and demo-case-ended.sql first'; end if;
  if exists (select 1 from public.market_listings where idea_id = clip) then
    raise notice 'exchange demo case already present; nothing changed';
    return;
  end if;
  select u.id into op from auth.users u
  where lower(u.email) = lower(current_setting('proof.demo_operator_email', true)) and u.email_confirmed_at is not null;
  if op is null or not exists (select 1 from proof_private.operators o where o.user_id = op) then
    raise exception 'demo operator missing';
  end if;

  -- MP 교환소 상품 (운영자 등록, 모의)
  perform set_config('request.jwt.claim.sub', op::text, true);
  perform public.mp_shop_save(null, '{"title":"[시연] 동네 카페 아메리카노 쿠폰","description":"제휴 카페에서 쓰는 모의 쿠폰입니다. 실제로 사용할 수 없습니다.","kind":"coupon","mp_price":30,"stock":"100"}');
  perform public.mp_shop_save(null, '{"title":"[시연] Proof 스티커 팩","description":"평가자 활동을 기념하는 스티커 세트(모의, 배송 없음).","kind":"goods","mp_price":15,"stock":"50"}');
  perform public.mp_shop_save(null, '{"title":"[시연] 펀딩 5,000원 할인 상품권","description":"Proof 펀딩에서 쓰는 모의 상품권입니다.","kind":"gift_card","mp_price":50}');
  perform public.mp_shop_save(null, '{"title":"[시연] 신규 펀딩 얼리 액세스","description":"새 펀딩을 공개 하루 전에 먼저 보는 Skilled 등급 전용 혜택(모의).","kind":"goods","mp_price":40,"min_tier":"Skilled"}');

  -- 평가자 전용 MP 리워드: 화분 받침 '평가자 얼리버드' 5개를 20 MP에 교환
  perform set_config('request.jwt.claim.sub', maker::text, true);
  select r.id into reward from public.funding_rewards r join public.funding_campaigns c on c.id = r.campaign_id
  where c.idea_id = pot and c.status = 'published' and r.position = 1;
  perform public.funding_reward_set_mp(reward, 20, 5);
  reviewer := md5('proof:demo:v1:reviewer:3')::uuid;
  perform set_config('request.jwt.claim.sub', reviewer::text, true);
  perform public.mp_exchange_reward(reward, md5('proof:demo:v1:mp-reward:3')::uuid);

  -- Marketplace: 펀딩을 마친 케이블 정리 클립의 실행 자산 판매
  perform set_config('request.jwt.claim.sub', maker2::text, true);
  listing := public.market_create_listing(jsonb_build_object(
    'idea_id', clip, 'sale_type', 'best_offer', 'asking_price', 12000000, 'stage', 'MVP·베타 테스트',
    'business_model', '[시연용 사례] 온라인 직판과 사무용품 편집숍 입점. 사이즈 2종과 색상 3종으로 구성합니다.',
    'progress', '펀딩 113% 달성, 베타 사용자 30명 고정력 확인, 금형 2종 제작 완료.',
    'included_assets', jsonb_build_array('사업계획서', '금형 도면', '베타 테스트 결과', '브랜드 자산', '판매 채널 목록'),
    'excluded_assets', jsonb_build_array('기존 법인', '창작자 개인 계정')));
  for n in 1..3 loop
    reviewer := md5('proof:demo:v1:reviewer:' || (n + 1))::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    perform public.market_submit_offer(listing, jsonb_build_object(
      'price', (array[9500000, 11000000, 12500000])[n],
      'organization', (array['[시연] 데스크랩', '[시연] 오피스메이트', '[시연] 리빙컴퍼니'])[n],
      'purpose', (array['직접 사업화', '기존 제품군 확장', '해외 판매'])[n],
      'intended_use', '기존 판매 채널에 바로 올려 6개월 안에 재생산을 시작하려고 합니다.',
      'requested_assets', jsonb_build_array('사업계획서', '금형 도면', '베타 테스트 결과'),
      'conditions', '금형 이전과 1개월 인수인계 지원',
      'message', '[시연용 사례] 펀딩 결과와 베타 테스트 자료를 보고 연락드립니다. 금형 상태를 확인하고 싶습니다.'),
      md5('proof:demo:v1:market-offer:' || n)::uuid);
  end loop;
  perform public.market_request_access(listing);

  -- Investor Connect: 화분 받침 프로젝트 소개와 투자 관심
  perform set_config('request.jwt.claim.sub', maker::text, true);
  project := public.investor_save_project(null, jsonb_build_object(
    'idea_id', pot, 'investment_stage', 'Pre-Seed', 'desired_amount', 150000000, 'team_size', 3,
    'market', '[시연용 사례] 식물을 처음 키우는 1인 가구와 사무실 화분 관리. 평가 30건에서 구매 의향 61%를 확인했습니다.',
    'business_model', '받침 단품 판매와 3개 묶음, 사무실 대량 구매',
    'progress', '피드백을 반영해 받침형 v2로 전환, 첫 생산 펀딩 진행 중',
    'team', '제품 기획, 산업 디자인, 임베디드 개발 3명',
    'use_of_funds', '금형 3종 40%, 초도 생산 40%, 센서 내구성 시험 20%'));
  for n in 1..2 loop
    reviewer := md5('proof:demo:v1:reviewer:' || (n + 18))::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    perform public.investor_send_interest(project, jsonb_build_object(
      'organization', (array['[시연] 그린시드 파트너스', '[시연] 리빙벤처스'])[n],
      'amount', (array[50000000, 30000000])[n],
      'message', '[시연용 사례] 커뮤니티 검증 결과와 v2 전환 과정을 인상 깊게 봤습니다. 시제품 데모를 요청드립니다.'));
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'exchange demo case created: listing %, investor project %', listing, project;
end $exchange$;
