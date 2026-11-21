-- Execute through scripts/seed-staging-ideas.mjs. The connection is pinned there.
begin;
select pg_advisory_xact_lock(hashtext('proof:official-samples:v1'));

do $seed$
declare
  sample record;
  sample_id uuid;
  owner_id uuid := nullif(current_setting('proof.seed_owner', true), '')::uuid;
  owner_email text := nullif(current_setting('proof.seed_email', true), '');
  added integer := 0;
begin
  if owner_id is null or owner_email is null or not exists (
    select 1 from auth.users u join public.profiles p on p.id = u.id
    where u.id = owner_id and lower(u.email) = lower(owner_email)
      and u.email_confirmed_at is not null
      and p.display_name = 'Proof 샘플 편집팀'
  ) then
    raise exception 'Existing confirmed dedicated sample owner required';
  end if;
  if exists (
    select 1 from public.ideas i where i.author_id = owner_id
      and not exists (select 1 from public.idea_samples s where s.idea_id = i.id)
  ) then
    raise exception 'Dedicated account owns non-sample ideas';
  end if;
  -- The existing ownership trigger binds INSERT to auth.uid().
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',owner_id,'role','authenticated')::text, true);

  for sample in select * from (values
    ('desk-dock', '책상 끝에 끼우는 모듈형 데스크 독', '테크·가전', '충전 단자와 케이블 정리 부품을 원하는 순서로 끼우는 책상 레일.', '노트북을 들고 나갔다 돌아올 때마다 책상 뒤로 떨어진 케이블을 찾아야 한다. 단자 위치가 고정된 독은 모니터 받침이나 책상 높이를 바꾸면 배선이 다시 꼬인다.', '책상 끝에 고정하는 얇은 레일에 충전 단자 홀더와 케이블 고리를 따로 꽂는 구조를 구상했다. 먼저 책상 두께별 고정 방식과 무거운 케이블을 꽂았을 때의 흔들림을 살펴볼 예정이다.', '집과 사무실을 오가며 같은 노트북을 쓰는 사람, 책상 위에 여러 기기를 연결하는 사람', '설계·디자인', '/images/photo-1593062096033-9a26b09da705.jpg'),
    ('dial-timer', '돌려서 시작하는 집중 타이머', '생산성', '시간을 돌려 맞추고 한 번 눌러 시작하는 독립형 타이머.', '집중 시간을 재려고 휴대폰을 켜면 알림부터 확인하게 된다. 타이머가 눈앞에서 계속 숫자를 바꾸는 것도 사람에 따라 부담스럽다.', '물리 다이얼 한 개로 5분 단위 시간을 맞추고, 남은 시간은 숫자 대신 작은 불빛으로 표시한다. 소리 없이 끝을 알리는 방식과 작게 신호음을 내는 방식 중 어느 쪽이 나은지 의견을 듣고 싶다.', '휴대폰을 멀리 두고 공부하거나 일하는 사람, 조용한 공간을 공유하는 사람', '아이디어 구상', '/images/photo-1497215728101-856f4ea42174.jpg'),
    ('quiet-keyboard', '옆자리도 편안한 저소음 키보드', '테크·가전', '스위치와 바닥 완충재를 쉽게 바꿀 수 있는 공유 공간용 키보드.', '조용한 사무실에서는 스페이스바와 엔터 키의 울림이 유독 크다. 저소음 키보드를 고르더라도 원하는 손맛인지 확인하려면 새 제품을 사 봐야 한다.', '소리가 큰 키부터 교체할 수 있도록 부품을 나눈다. 완충재 조합을 두 가지로 줄여 같은 거리에서 소리를 비교하고, 소음이 줄어드는 대신 타건 감각이 얼마나 달라지는지 검토하려 한다.', '공유 오피스 이용자, 가족이 잠든 시간에 작업하는 사람', '설계·디자인', '/images/photo-1587829741301-dc798b83add3.jpg'),
    ('cleaner-refill', '한 병씩 녹여 쓰는 고체 세정제 리필', '친환경', '기존 분무기에 물과 정량 리필을 넣어 한 병씩 준비하는 방식.', '세정제가 떨어지면 분무기까지 새로 사게 된다. 대용량 농축액은 사용량을 정확히 재기 어렵고 남은 용기를 오래 보관해야 한다.', '500mL 용량에 맞춰 한 번에 넣을 수 있는 고체 리필을 기획 중이다. 가정에서 쓰는 물의 온도에 따라 얼마나 잘 풀리는지와 분무기 소재별 호환성을 먼저 확인하고, 사용 금지 표면을 분명히 안내하려 한다.', '분무기 용기를 계속 쓰고 싶지만 액상 농축액 계량이 번거로운 가구', '아이디어 구상', '/images/photo-1600857544200-b2f666a9a2ec.jpg'),
    ('foldable-bottle', '다 마시면 납작해지는 휴대용 보틀', '라이프스타일', '비어 있을 때 접고, 세척할 때는 입구를 넓게 열 수 있는 물병.', '빈 물병도 가방에서는 꽉 찬 물병만큼 공간을 차지한다. 접히는 물병은 안쪽 모서리에 물기가 남기 쉬워 매일 쓰기 망설여진다.', '몸통은 두 방향으로 접히게 하고 바닥 모서리는 둥글게 설계한다. 마개를 분리하면 손이나 솔이 들어가는 폭을 확보하고, 접었을 때만 고정되는 얇은 밴드를 더할 계획이다.', '작은 가방으로 통근하는 사람, 여행 중 빈 물통을 자주 들고 다니는 사람', '설계·디자인', '/images/photo-1602143407151-7111542de6e8.jpg'),
    ('solo-meal', '한 끼 분량을 고르는 저녁 식사 키트', '푸드', '한 사람이 남기지 않고 조리할 수 있게 재료와 소스를 나눈 식사 키트.', '둘이 먹는 양의 밀키트를 사면 채소와 소스를 절반만 쓰고 남기기 쉽다. 매번 남은 재료에 맞춰 다음 끼니를 정하는 것도 번거롭다.', '기본 채소와 양념을 한 끼 분량으로 나누되 밥이나 면은 집에 있는 재료를 쓰도록 구성한다. 처음에는 두 가지 메뉴만 놓고, 실제로 남는 재료와 손질 시간을 비교해 볼 예정이다.', '퇴근 후 간단히 직접 요리하고 싶은 1인 가구', '아이디어 구상', '/images/photo-1547592180-85f173990554.jpg'),
    ('pet-routine', '가족이 함께 쓰는 반려동물 생활 기록', '라이프스타일', '밥, 산책, 투약 여부를 시간과 작성자와 함께 공유하는 가족 기록장.', '돌보는 사람이 여럿이면 마지막 산책 시간이 기억과 메신저에 흩어진다. 이미 밥을 줬는데 다시 주거나, 담당자가 바뀌는 날 복용 여부를 놓칠 수 있다.', '기록 유형을 밥·산책·약 세 가지부터 시작한다. 가족이 링크 초대로 함께 쓰고, 오늘 한 일과 아직 확인하지 못한 일을 한 화면에서 구분하도록 설계한다. 건강 상태를 판정하는 기능은 포함하지 않는다.', '가족이나 룸메이트와 반려동물 돌봄을 나누는 보호자', '설계·디자인', '/images/photo-1558788353-f76d92427f16.jpg'),
    ('local-meetup', '한 번만 참여해도 좋은 동네 소모임', '라이프스타일', '계속 출석해야 한다는 부담 없이 날짜와 장소를 보고 한 번씩 참여하는 모임.', '새 동네에서 사람을 만나고 싶어도 정기 출석이나 가입 인사가 부담스럽다. 참석 가능 인원과 이동 거리를 미리 알기 어려워 신청을 미루기도 한다.', '산책, 독서, 작업 모임처럼 짧게 끝나는 일정을 지도와 날짜로 찾는다. 모임마다 정원과 참가 비용, 처음 오는 사람이 알아야 할 내용을 한 장으로 보여줄 예정이다.', '동네에서 부담 없는 약속을 찾는 주민과 소규모 모임 운영자', '아이디어 구상', '/images/photo-1518005020951-eccb494ad742.jpg'),
    ('return-pack', '동네 카페가 함께 쓰는 반납 컵', '친환경', '빌린 카페와 다른 참여 매장에서도 반납할 수 있는 테이크아웃 컵.', '다회용 컵을 빌린 매장에만 돌려줄 수 있으면 출퇴근 동선이 바뀌는 날 반납이 밀린다. 매장마다 컵 모양이 다르면 세척과 회수도 따로 해야 한다.', '컵 한 규격과 반납 확인용 QR을 공유하는 방식을 제안한다. 가까운 두 매장을 기준으로 회수 빈도와 세척 책임을 검토하고, 반납 확인에 필요한 직원 작업이 얼마나 늘어나는지 먼저 확인한다.', '테이크아웃을 자주 이용하는 통근자, 서로 가까운 소규모 카페 운영자', '아이디어 구상', '/images/photo-1495474472287-4d71bcdd2085.jpg'),
    ('weekly-planner', '비어 있는 시간부터 보는 주간 일정표', '생산성', '일정 사이에 실제로 쓸 수 있는 시간을 표시하는 개인 계획 도구.', '캘린더에서는 30분이 비어 보이지만 이동과 준비 시간을 빼면 일을 시작하기 어렵다. 계획을 세울 때마다 일정 사이의 여유를 머릿속으로 다시 계산한다.', '일정에 준비와 이동 시간을 붙이고, 남는 구간에 그 안에 끝낼 수 있는 일만 표시한다. 일정을 자동 이동하기보다는 사용자가 제안을 보고 직접 선택하는 방식부터 검토하고 있다.', '외부 일정과 집중 작업을 번갈아 하는 학생, 프리랜서, 소규모 팀원', '설계·디자인', '/images/photo-1507473885765-e6ed057f782c.jpg')
  ) as catalog(slug,title,category,summary,problem,solution,target_audience,development_stage,image_path)
  loop
    sample_id := md5('proof:official-samples:v1:' || sample.slug)::uuid;
    if exists (select 1 from public.idea_samples where idea_id = sample_id and slug = sample.slug) then
      if not exists (select 1 from public.ideas i where i.id = sample_id and i.author_id = owner_id) then
        raise exception 'Sample owner mismatch';
      end if;
      continue;
    end if;
    insert into public.ideas (id, title, category, problem, solution, image_path, visibility)
    values (sample_id, sample.title, sample.category, sample.problem, sample.solution, sample.image_path, 'published');
    insert into public.idea_samples (idea_id, slug, summary, target_audience, development_stage)
    values (sample_id, sample.slug, sample.summary, sample.target_audience, sample.development_stage);
    added := added + 1;
  end loop;
  raise notice 'Sample rows inserted: %', added;
end
$seed$;
commit;
