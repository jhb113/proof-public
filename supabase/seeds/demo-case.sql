-- Proof 사업 시연용 사례 (DEMO). 실제 사용자 데이터가 아니다.
-- 모든 시연 계정의 이름은 '시연'으로 시작하고, 로그인할 수 없다(비밀번호 없음, @demo.proof.invalid).
-- 실행 전 set_config('proof.demo_operator_email', '<운영자 이메일>', true)로 심사할 운영자를 지정한다.
-- 같은 데이터가 이미 있으면 아무것도 바꾸지 않는다.
do $demo$
declare
  op uuid;
  maker uuid := md5('proof:demo:v1:maker')::uuid;
  maker2 uuid := md5('proof:demo:v1:maker2')::uuid;
  reviewer uuid;
  pot uuid; lamp uuid; tote uuid;
  camp uuid; camp2 uuid;
  rev integer;
  r record;
  names text[] := array['지우','서연','민준','하은','도윤','수아','예준','지민','시우','채원','주원','다은','건우','유나','현우','소윤','준서','하린','태윤','서아'];
  pot_good text[] := array[
    '물 주는 시기를 놓쳐 식물을 자주 죽이는데 이 문제를 정확히 짚었습니다.',
    '알림이 휴대폰이 아니라 화분 옆에서 켜지는 점이 직관적입니다.',
    '초보 식집사에게 가장 필요한 기능만 남긴 점이 좋습니다.',
    '흙 수분을 직접 재서 알려준다면 감으로 물 주는 것보다 훨씬 믿을 만합니다.',
    '선물용으로도 설명하기 쉬운 제품입니다.'];
  pot_improve_v1 text[] := array[
    '전용 화분을 새로 사야 해서 지금 키우는 식물에는 쓰기 어렵습니다.',
    '화분 일체형이라 가격이 4만 원대면 망설여집니다.',
    '화분 크기가 하나뿐이면 큰 식물에는 맞지 않을 것 같습니다.',
    '배터리 교체 주기를 알려주면 좋겠습니다.'];
  pot_improve_v2 text[] := array[
    '받침 지름을 두세 가지로 나눠 주면 더 많은 화분에 맞을 것 같습니다.',
    '여러 화분을 한 번에 보는 앱 화면이 있으면 좋겠습니다.',
    '센서를 흙에 꽂는 깊이를 그림으로 안내해 주세요.',
    '물받이에 물이 고였을 때도 알려주면 좋겠습니다.'];
  n integer;
  intent text;
begin
  if exists (select 1 from auth.users where id = maker) then
    raise notice 'demo case already present; nothing changed';
    return;
  end if;
  select u.id into op from auth.users u
  where lower(u.email) = lower(current_setting('proof.demo_operator_email', true)) and u.email_confirmed_at is not null;
  if op is null or not exists (select 1 from proof_private.operators o where o.user_id = op) then
    raise exception 'demo operator missing';
  end if;

  -- 시연 계정: 창작자 2명, 평가자 20명. 비밀번호가 없어 로그인할 수 없다.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', a.id, 'authenticated', 'authenticated', a.email, '', now() - interval '20 days',
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('display_name', a.display_name),
    '', '', '', '', now() - interval '20 days', now() - interval '20 days'
  from (
    select maker as id, 'demo-maker@demo.proof.invalid' as email, '시연 창작자 · 하람' as display_name
    union all select maker2, 'demo-maker2@demo.proof.invalid', '시연 창작자 · 이든'
    union all select md5('proof:demo:v1:reviewer:' || i)::uuid, 'demo-reviewer-' || lpad(i::text, 2, '0') || '@demo.proof.invalid',
      '시연 평가자 · ' || names[i]
    from generate_series(1, 20) i
  ) a;

  -- 대표 사례: v1 → 피드백 → v2 → 검증 기준 충족 → 펀딩
  perform set_config('request.jwt.claim.sub', maker::text, true);
  pot := public.write_idea_v2(null, null, jsonb_build_object(
    'title', '물 줄 때를 알려주는 스마트 화분',
    'category', '홈리빙',
    'summary', '[시연용 사례] 흙의 수분을 재서 물 줄 때만 불빛으로 알려주는 화분.',
    'problem', '식물을 처음 키우는 사람은 언제 물을 줘야 하는지 몰라 너무 자주 주거나 잊어버린다. 달력 알림은 식물 상태와 상관없이 울려서 결국 꺼 버린다.',
    'solution', '수분 센서가 들어간 전용 화분이 흙이 마르면 작은 불빛으로 알려준다. 앱 없이 화분만 보고 판단할 수 있게 한다.',
    'target_audience', '식물을 처음 키우는 1인 가구, 바빠서 물 주기를 자주 잊는 직장인',
    'development_stage', '프로토타입 제작',
    'visibility', 'published'), null, null);
  update public.ideas set image_path = '/images/photo-1558788353-f76d92427f16.jpg' where id = pot;

  -- v1 평가 12건: 구매 의향 4건(33%)
  for n in 1..12 loop
    reviewer := md5('proof:demo:v1:reviewer:' || n)::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    intent := case when n in (1, 4, 7, 10) then '구매/사용할 생각 있음' when n % 3 = 0 then '사용하지 않을 것 같음' else '가격에 따라 고려' end;
    insert into public.idea_reviews (idea_id, needed, purchase, price, good, improve, deep, created_at)
    values (pot, case when n % 5 = 0 then '잘 모르겠음' else '필요함' end, intent, 20000 + (n % 4) * 5000,
      pot_good[1 + n % 5], pot_improve_v1[1 + n % 4], false, now() - interval '14 days' + n * interval '3 hours');
  end loop;

  -- 피드백 반영: 전용 화분 → 기존 화분에 끼우는 받침형 (major 변경, 운영자 적용)
  perform set_config('request.jwt.claim.sub', maker::text, true);
  select revision into rev from public.ideas where id = pot;
  perform public.write_idea_v2(pot, rev, jsonb_build_object(
    'title', '물 줄 때를 알려주는 화분 받침',
    'summary', '[시연용 사례] 지금 쓰는 화분 아래에 두기만 하면 물 줄 때를 불빛으로 알려주는 받침.',
    'solution', '평가에서 가장 많이 나온 의견(전용 화분을 새로 사야 함, 가격)을 반영해 기존 화분 아래에 두는 받침형으로 바꿨다. 흙에 꽂는 얇은 센서와 받침의 불빛만 남겨 가격을 2만 원대로 낮춘다.'),
    'major', '평가 피드백 반영: 전용 화분을 받침형으로 바꾸고 가격을 낮춤');
  update public.idea_versions set decision = 'applied' where idea_id = pot and decision = 'pending';
  update public.ideas i set
    title = v.after_content->>'title', summary = v.after_content->>'summary', solution = v.after_content->>'solution', current_version = 2
  from public.idea_versions v where v.idea_id = pot and i.id = pot and v.version = 2;

  -- v2 평가 18건: 구매 의향 11건(61%) → 검증 기준 충족(15명 이상, 40% 이상)
  for n in 1..18 loop
    reviewer := md5('proof:demo:v1:reviewer:' || n)::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    intent := case when n <= 11 then '구매/사용할 생각 있음' when n % 2 = 0 then '가격에 따라 고려' else '사용하지 않을 것 같음' end;
    insert into public.idea_reviews (idea_id, needed, purchase, price, good, improve, deep, created_at)
    values (pot, '필요함', intent, 22000 + (n % 3) * 3000,
      pot_good[1 + (n + 2) % 5], pot_improve_v2[1 + n % 4], false, now() - interval '6 days' + n * interval '2 hours');
  end loop;

  -- Helpful: 평가자끼리 유용한 피드백에 표시
  for r in select ir.id, ir.author_id, row_number() over (order by ir.created_at) k
    from public.idea_reviews ir where ir.idea_id = pot and ir.idea_version = 2 loop
    if r.k <= 4 then
      for n in 13..16 loop
        reviewer := md5('proof:demo:v1:reviewer:' || n)::uuid;
        if reviewer <> r.author_id then
          perform set_config('request.jwt.claim.sub', reviewer::text, true);
          insert into public.idea_review_helpful (review_id, voter_id) values (r.id, reviewer) on conflict do nothing;
        end if;
      end loop;
    end if;
  end loop;

  -- 수집 중인 IDEA 2건 (검증 전)
  perform set_config('request.jwt.claim.sub', maker2::text, true);
  lamp := public.write_idea_v2(null, null, jsonb_build_object(
    'title', '알람 대신 빛으로 깨우는 무드등',
    'category', '라이프스타일',
    'summary', '[시연용 사례] 기상 30분 전부터 서서히 밝아지는 침대 옆 조명.',
    'problem', '알람 소리에 놀라 깨면 하루가 피곤하게 시작된다. 같이 사는 사람까지 깨우는 것도 부담이다.',
    'solution', '설정한 시각 30분 전부터 빛이 서서히 밝아져 자연스럽게 깨도록 돕는다. 소리는 마지막 순간에만 작게 낸다.',
    'target_audience', '아침 알람이 괴로운 직장인, 룸메이트와 방을 같이 쓰는 사람',
    'development_stage', '설계·디자인',
    'visibility', 'published'), null, null);
  update public.ideas set image_path = '/images/photo-1507473885765-e6ed057f782c.jpg' where id = lamp;
  tote := public.write_idea_v2(null, null, jsonb_build_object(
    'title', '접으면 손바닥만 해지는 장바구니',
    'category', '친환경',
    'summary', '[시연용 사례] 열쇠고리에 달고 다니다 펼치면 20L가 되는 장바구니.',
    'problem', '장바구니를 챙기는 걸 자주 잊어 결국 비닐봉지를 산다. 접는 장바구니도 가방 속에서 부피를 차지한다.',
    'solution', '얇은 방수 원단을 주머니 안에 말아 넣어 열쇠고리 크기로 만든다. 펼치면 20L, 무게는 40g이다.',
    'target_audience', '퇴근길에 장을 보는 사람, 가방을 가볍게 다니고 싶은 사람',
    'development_stage', '아이디어 구상',
    'visibility', 'published'), null, null);
  update public.ideas set image_path = '/images/photo-1600857544200-b2f666a9a2ec.jpg' where id = tote;
  for n in 1..7 loop
    reviewer := md5('proof:demo:v1:reviewer:' || (n + 12))::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    insert into public.idea_reviews (idea_id, needed, purchase, price, good, improve, deep, created_at)
    values (lamp, '필요함', case when n % 2 = 1 then '구매/사용할 생각 있음' else '가격에 따라 고려' end, 30000,
      '소리 없이 깨는 방식이라 같이 사는 사람에게 방해가 덜 될 것 같습니다.', '빛 색온도를 고를 수 있으면 좋겠습니다.', false, now() - interval '2 days' + n * interval '2 hours');
  end loop;
  for n in 1..4 loop
    reviewer := md5('proof:demo:v1:reviewer:' || (n + 2))::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    insert into public.idea_reviews (idea_id, needed, purchase, price, good, improve, deep, created_at)
    values (tote, case when n = 4 then '잘 모르겠음' else '필요함' end, case when n <= 2 then '구매/사용할 생각 있음' else '가격에 따라 고려' end, 9000,
      '항상 들고 다닐 수 있는 크기라는 점이 핵심을 잘 잡았습니다.', '무거운 짐을 넣었을 때 손잡이가 버티는지 궁금합니다.', false, now() - interval '1 day' + n * interval '2 hours');
  end loop;

  -- 대표 사례 펀딩: 신청 → 운영자 승인 → 발행
  perform set_config('request.jwt.claim.sub', maker::text, true);
  camp := public.funding_submit(null, null, jsonb_build_object(
    'idea_id', pot,
    'title', '물 줄 때를 알려주는 화분 받침 첫 생산',
    'summary', '[시연용 사례] 평가 30건을 반영해 받침형으로 바꾼 제품의 첫 생산 펀딩입니다.',
    'plan', '1단계로 받침 지름 3종(12·16·20cm) 금형을 만들고, 2단계로 센서 300개를 조립해 품질을 확인한 뒤, 3단계로 포장과 발송을 진행합니다. 평가에서 요청이 많았던 물받이 알림은 다음 버전으로 남깁니다.',
    'schedule', '1개월 금형 제작, 2개월 시제품 검수, 3개월 생산·발송',
    'material_urls', jsonb_build_array('https://proof-ruddy.vercel.app/ideas/db-' || pot),
    'has_working_prototype', false,
    'goal_amount', 3000000,
    'duration_days', 30,
    'reward_delivery_date', to_char((now() at time zone 'Asia/Seoul')::date + 120, 'YYYY-MM-DD'),
    'rewards', jsonb_build_array(
      jsonb_build_object('title', '평가자 얼리버드', 'description', '받침 1개(지름 선택). 선착순 30개 한정.', 'price', 19000, 'quantity_limit', 30),
      jsonb_build_object('title', '기본 리워드', 'description', '받침 1개(지름 선택).', 'price', 24000),
      jsonb_build_object('title', '세 개 묶음', 'description', '받침 3개(지름 자유 조합).', 'price', 65000))));
  perform set_config('request.jwt.claim.sub', op::text, true);
  perform public.funding_review(camp, 1, 'approve', '평가 피드백을 반영한 변경 내용과 생산 일정이 구체적입니다.');
  perform set_config('request.jwt.claim.sub', maker::text, true);
  select revision into rev from public.funding_campaigns where id = camp;
  perform public.funding_publish(camp, rev);

  -- 평가자가 첫 후원자: 모의 예약 (DEMO, 실제 결제 없음)
  for n in 1..20 loop
    reviewer := md5('proof:demo:v1:reviewer:' || n)::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    perform public.funding_pledge(camp,
      (select id from public.funding_rewards where campaign_id = camp and position = case when n <= 12 then 1 when n <= 18 then 2 else 3 end),
      case when n <= 12 then 19000 when n <= 18 then 24000 else 65000 end,
      (array['mock_card', 'mock_bank', 'mock_wallet'])[1 + n % 3],
      md5('proof:demo:v1:pledge:' || n)::uuid);
  end loop;

  -- 검증 전 상태로 신청한 두 번째 펀딩 (배지 없이도 신청 가능함을 보여준다)
  perform set_config('request.jwt.claim.sub', maker2::text, true);
  camp2 := public.funding_submit(null, null, jsonb_build_object(
    'idea_id', lamp,
    'title', '빛으로 깨우는 무드등 시제품',
    'summary', '[시연용 사례] 아직 평가를 모으는 중인 IDEA의 시제품 펀딩입니다.',
    'plan', '조명 모듈과 타이머 회로를 묶은 시제품 50대를 만들어 후원자에게 먼저 보내고, 사용 후기를 받아 양산 설계에 반영합니다. 빛의 밝기 변화 곡선과 마지막 알림음 크기는 평가에서 받은 의견을 바탕으로 두 가지 안을 비교합니다.',
    'schedule', '1개월 회로 설계, 2개월 시제품 제작, 3개월 발송',
    'material_urls', jsonb_build_array('https://proof-ruddy.vercel.app/ideas/db-' || lamp),
    'has_working_prototype', false,
    'goal_amount', 2000000,
    'duration_days', 30,
    'reward_delivery_date', to_char((now() at time zone 'Asia/Seoul')::date + 120, 'YYYY-MM-DD'),
    'rewards', jsonb_build_array(
      jsonb_build_object('title', '시제품 1대', 'description', '시제품 무드등 1대와 사용 후기 설문 참여.', 'price', 39000, 'quantity_limit', 50))));
  perform set_config('request.jwt.claim.sub', op::text, true);
  perform public.funding_review(camp2, 1, 'approve', '시제품 단계임을 명확히 밝히고 있어 승인합니다.');
  perform set_config('request.jwt.claim.sub', maker2::text, true);
  select revision into rev from public.funding_campaigns where id = camp2;
  perform public.funding_publish(camp2, rev);
  for n in 13..16 loop
    reviewer := md5('proof:demo:v1:reviewer:' || n)::uuid;
    perform set_config('request.jwt.claim.sub', reviewer::text, true);
    perform public.funding_pledge(camp2, (select id from public.funding_rewards where campaign_id = camp2), 39000,
      'mock_card', md5('proof:demo:v1:pledge2:' || n)::uuid);
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'demo case created: idea %, campaign %', pot, camp;
end $demo$;
