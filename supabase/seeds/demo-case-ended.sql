-- Proof 사업 시연용 사례 2 (DEMO): 검증을 거쳐 모집이 끝나 성공한 펀딩.
-- demo-case.sql의 시연 계정을 사용한다. 실제 사용자 데이터가 아니다.
-- 실행 전 set_config('proof.demo_operator_email', '<운영자 이메일>', true)로 심사할 운영자를 지정한다.
do $ended$
declare
  op uuid;
  maker2 uuid := md5('proof:demo:v1:maker2')::uuid;
  reviewer uuid;
  clip uuid;
  camp uuid;
  rev integer;
  n integer;
begin
  if not exists (select 1 from auth.users where id = maker2) then raise exception 'run demo-case.sql first'; end if;
  if exists (select 1 from public.ideas where author_id = maker2 and title = '책상 끝에 끼우는 케이블 정리 클립') then
    raise notice 'ended demo case already present; nothing changed';
    return;
  end if;
  select u.id into op from auth.users u
  where lower(u.email) = lower(current_setting('proof.demo_operator_email', true)) and u.email_confirmed_at is not null;
  if op is null or not exists (select 1 from proof_private.operators o where o.user_id = op) then
    raise exception 'demo operator missing';
  end if;

  perform set_config('request.jwt.claim.sub', maker2::text, true);
  clip := public.write_idea_v2(null, null, jsonb_build_object(
    'title', '책상 끝에 끼우는 케이블 정리 클립',
    'category', '생산성',
    'summary', '[시연용 사례] 책상 모서리에 끼워 충전 케이블이 바닥으로 떨어지지 않게 잡아주는 클립.',
    'problem', '충전 케이블을 뽑으면 책상 뒤로 떨어져 매번 허리를 숙여 찾아야 한다. 접착식 정리대는 떼어낼 때 자국이 남는다.',
    'solution', '책상 두께 10~30mm에 맞는 집게형 클립에 케이블 홈 세 칸을 두었다. 접착제 없이 끼우고 빼며, 홈 크기는 평가 의견을 반영해 두 가지로 나눈다.',
    'target_audience', '책상에서 노트북·휴대폰을 함께 충전하는 사람, 자취방 책상을 자주 옮기는 사람',
    'development_stage', 'MVP·베타 테스트',
    'visibility', 'published'), null, null);
  update public.ideas set image_path = '/images/photo-1593062096033-9a26b09da705.jpg' where id = clip;

  -- 평가 16건: 구매 의향 10건(62%) → 검증 기준 충족
  for n in 1..16 loop
    reviewer := md5('proof:demo:v1:reviewer:' || (n + 4))::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    insert into public.idea_reviews (idea_id, needed, purchase, price, good, improve, deep, created_at)
    values (clip, '필요함',
      case when n <= 10 then '구매/사용할 생각 있음' when n % 2 = 0 then '가격에 따라 고려' else '사용하지 않을 것 같음' end,
      8000 + (n % 3) * 2000,
      (array['접착제 없이 끼운다는 점이 자취방에서 특히 좋습니다.', '케이블이 떨어지는 사소하지만 매일 겪는 불편을 잘 짚었습니다.', '가격이 부담 없을 것 같아 여러 개 사고 싶습니다.'])[1 + n % 3],
      (array['두꺼운 책상에도 맞는지 사이즈 표를 보여주세요.', '색상을 책상 색에 맞춰 고를 수 있으면 좋겠습니다.', '굵은 노트북 충전선도 들어가는지 궁금합니다.'])[1 + n % 3],
      false, now() - interval '30 hours' + n * interval '1 hour');
  end loop;

  perform set_config('request.jwt.claim.sub', maker2::text, true);
  camp := public.funding_submit(null, null, jsonb_build_object(
    'idea_id', clip,
    'title', '케이블 정리 클립 첫 생산',
    'summary', '[시연용 사례] 평가 16건으로 검증한 케이블 정리 클립의 첫 생산 펀딩입니다. 모집이 끝나 목표를 달성했습니다.',
    'plan', '평가에서 나온 사이즈 문의를 반영해 책상 두께 10~20mm용과 20~30mm용 두 가지 금형을 만들고, 베타 사용자 30명에게 먼저 보내 고정력을 확인한 뒤 본 생산과 발송을 진행합니다.',
    'schedule', '1개월 금형 제작, 2개월 베타 검수, 3개월 생산·발송',
    'material_urls', jsonb_build_array('https://proof-ruddy.vercel.app/ideas/db-' || clip),
    'has_working_prototype', false,
    'goal_amount', 800000,
    'duration_days', 14,
    'reward_delivery_date', to_char((now() at time zone 'Asia/Seoul')::date + 90, 'YYYY-MM-DD'),
    'rewards', jsonb_build_array(
      jsonb_build_object('title', '클립 3개', 'description', '케이블 정리 클립 3개(사이즈 선택).', 'price', 49000),
      jsonb_build_object('title', '클립 6개', 'description', '케이블 정리 클립 6개(사이즈 자유 조합).', 'price', 79000))));
  perform set_config('request.jwt.claim.sub', op::text, true);
  perform public.funding_review(camp, 1, 'approve', '검증 결과와 베타 검수 계획이 구체적입니다.');
  perform set_config('request.jwt.claim.sub', maker2::text, true);
  select revision into rev from public.funding_campaigns where id = camp;
  perform public.funding_publish(camp, rev);

  for n in 1..16 loop
    reviewer := md5('proof:demo:v1:reviewer:' || (n + 4))::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    perform public.funding_pledge(camp,
      (select id from public.funding_rewards where campaign_id = camp and position = case when n <= 12 then 1 else 2 end),
      case when n <= 12 then 49000 else 79000 end, 'mock_card', md5('proof:demo:v1:ended-pledge:' || n)::uuid);
  end loop;

  -- 시연을 위해 모집 기간을 과거로 옮겨 종료된 상태로 만든다(목표 80만 원, 예약 90.4만 원 = 113%).
  update public.funding_campaigns set published_at = now() - interval '20 days', ends_at = now() - interval '6 days'
  where id = camp;

  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'ended demo case created: idea %, campaign %', clip, camp;
end $ended$;
