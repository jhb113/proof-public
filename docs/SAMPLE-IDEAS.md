# 샘플 IDEA 등록 및 검증

공개 앱은 Supabase에 저장된 행만 표시한다. 샘플 본문은 `ideas`에, 한 줄 소개·대상 사용자·개발 단계와 식별자는 `idea_samples`에 저장한다. Phase 2에서 공통 필드가 생기면 별도 마이그레이션으로 해당 열을 옮기고 샘플 식별자와 평가 정책은 유지할 수 있다.

## 등록 순서

1. Vercel의 Production과 대상 Preview 브랜치에서 적용되는 `NEXT_PUBLIC_SUPABASE_URL`의 프로젝트 참조를 Dashboard에서 비교한다. Production과 별도인 Staging Supabase 프로젝트를 준비하고 Preview 브랜치 변수에 Staging URL과 publishable key를 설정한다. Production 변수는 유지한다.
2. Staging SQL Editor에서 적용 이력을 확인한다. 새 설치라면 `20261028000100_create_profiles_and_ideas.sql` → `20261114000100_idea_reviews.sql` → `20261116000200_idea_samples.sql` 순서로 적용한다. 기본 테이블과 평가가 이미 있다면 새 샘플 마이그레이션만 실행한다.
3. Staging에서 전용 회원으로 가입하고 이메일을 인증한다. `profiles`의 이름은 `Proof 샘플 편집팀`을 사용한다. Seed가 기존 Auth 사용자·프로필·확정 이메일을 확인하며, 일반 IDEA를 소유한 계정으로는 실행하지 않는다.
4. Git에서 제외되는 `.env.sample-staging.local`에 아래 이름으로 값을 설정한다. DB URL은 Staging Dashboard의 Direct connection에서 가져온다. `psql`이 필요하며 신뢰할 수 있는 루트 인증서를 사용한다. 연결 문자열의 비밀번호는 URL 인코딩한다. URL 쿼리 옵션을 제거한다. 스크립트가 TLS 호스트 검증을 강제한다.

```dotenv
PROOF_PRODUCTION_SUPABASE_URL=
PROOF_STAGING_SUPABASE_URL=
PROOF_STAGING_DATABASE_URL=
PROOF_SAMPLE_AUTHOR_ID=
PROOF_SAMPLE_AUTHOR_EMAIL=
```

```powershell
node --env-file=.env.sample-staging.local scripts/seed-staging-ideas.mjs
node --env-file=.env.sample-staging.local scripts/seed-staging-ideas.mjs
```

기대 결과는 신규 Staging에서 `Sample rows inserted: 10`, 재실행에서 `Sample rows inserted: 0`이다. ID는 고정 접두사와 슬러그에서 생성하고 슬러그도 DB에서 고유하게 관리한다. 충돌 시 트랜잭션이 실패하며, 재실행에서 본문이나 기존 회원 데이터를 갱신하지 않는다. Seed는 두 프로젝트 참조가 다르고 Direct DB 호스트가 Staging과 정확히 일치할 때만 연결한다. 위 파일을 Production SQL Editor에 수동 실행하지 않는다.

## Staging 확인

```sql
select count(*) as samples,
       count(*) filter (where i.visibility = 'published') as published,
       count(distinct i.author_id) as authors
from public.idea_samples s join public.ideas i on i.id = s.idea_id;

select count(*) as reviews
from public.idea_reviews r join public.idea_samples s on s.idea_id = r.idea_id;
```

순서대로 샘플 10개, 공개 10개, 작성자 1명, 평가 0건을 확인한다. 비로그인으로 홈과 상세를 새로고침해 확인하고, 전용 작성자와 다른 일반 계정의 수정 가능 여부를 비교한다. 샘플 평가 허용은 `allow_reviews`에 분리했다. 기본값은 보류이며, 공개 UI와 RLS 모두에서 신규 평가를 막는다. 실제 평가 정책을 승인한 후에만 관리자 권한으로 변경한다.

## 콘텐츠와 이미지

사진은 저장소에 있던 Unsplash 일반 이미지 파일을 사용한다. 각각 기획의 참고 이미지이며 제품 개발 상태를 증명하는 사진으로 표시하지 않는다. [Unsplash 라이선스](https://unsplash.com/license)

| 제목 | 카테고리 | 원본 사진 |
| --- | --- | --- |
| 책상 끝에 끼우는 모듈형 데스크 독 | 테크·가전 | [Unsplash](https://images.unsplash.com/photo-1593062096033-9a26b09da705) |
| 돌려서 시작하는 집중 타이머 | 생산성 | [Unsplash](https://images.unsplash.com/photo-1497215728101-856f4ea42174) |
| 옆자리도 편안한 저소음 키보드 | 테크·가전 | [Unsplash](https://images.unsplash.com/photo-1587829741301-dc798b83add3) |
| 한 병씩 녹여 쓰는 고체 세정제 리필 | 친환경 | [Unsplash](https://images.unsplash.com/photo-1600857544200-b2f666a9a2ec) |
| 다 마시면 납작해지는 휴대용 보틀 | 라이프스타일 | [Unsplash](https://images.unsplash.com/photo-1602143407151-7111542de6e8) |
| 한 끼 분량을 고르는 저녁 식사 키트 | 푸드 | [Unsplash](https://images.unsplash.com/photo-1547592180-85f173990554) |
| 가족이 함께 쓰는 반려동물 생활 기록 | 라이프스타일 | [Unsplash](https://images.unsplash.com/photo-1558788353-f76d92427f16) |
| 한 번만 참여해도 좋은 동네 소모임 | 라이프스타일 | [Unsplash](https://images.unsplash.com/photo-1518005020951-eccb494ad742) |
| 동네 카페가 함께 쓰는 반납 컵 | 친환경 | [Unsplash](https://images.unsplash.com/photo-1495474472287-4d71bcdd2085) |
| 비어 있는 시간부터 보는 주간 일정표 | 생산성 | [Unsplash](https://images.unsplash.com/photo-1507473885765-e6ed057f782c) |
