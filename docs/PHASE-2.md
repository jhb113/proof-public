# Phase 2 회원·IDEA·평가

이번 명세의 2A–2D는 이전 상태 문서에서 Phase 2로 표기한 AI·보상보다 먼저 진행한다. 기존 절은 당시 로드맵의 기록으로 남겨 둔다.

2026-11-21 사용자는 기존 운영 프로젝트를 사용하고 최종 범위 승인 후 적용하도록 요청했다. 최신 적용 절차와 백업·배포 순서는 [운영 적용 계획](./PHASE-2-PRODUCTION.md)을 따른다. 아래 개별 SQL 적용 설명은 소스 마이그레이션 순서이며, 실제 운영에는 검토한 원자적 묶음 SQL을 한 번 적용한다. 실제 계정 쓰기 검증은 미완료다.

## 적용 범위

- 2A는 이메일 인증 확인, 공개·비공개 프로필, Storage 아바타, 30일 닉네임 제한과 재인증 탈퇴 요청을 추가한다. 요청만 기록하며 Auth 사용자와 기존 활동의 최종 삭제는 별도 검토로 보류한다.
- 2B는 IDEA 필수 필드 6개, 작성 중 미리보기, 작성자 자가 신고 개발 단계, 이미지 최대 4개, HTTPS 증빙, 초안·공개·비공개, 변경 이력, 삭제 요청·7일 복구를 지원한다. 등록 재시도 키와 수정 revision을 사용한다. 공개된 문제·해결 방법·분야·기존 대상 사용자가 바뀌는 경우 심사 요청이 필요하다. 중요한·본질적인 수정을 승인하기 전에는 활성 버전으로 바꾸지 않는다.
- 2C는 현재 IDEA 버전별 유효 평가 1건, 30일·3회 수정 한도, 수정과 삭제 이력, Helpful 중복·자기 반응 제한을 적용한다. 삭제된 평가, 비공개·삭제 IDEA 및 이전 버전 평가는 공개 집계에서 제외한다. DB API에서 임시 점수·보상 계산을 중단한다.
- 7일 이후 자동 본문·미디어 제거, 운영자 판정·재평가 처리는 아직 연결하지 않았다. 문서·이력·공유 첨부와 연결 활동을 확인한 후 별도 권한으로 정리해야 한다. 삭제 대기 행에 직접 DELETE를 적용하면 기존 FK 의존성이 깨질 수 있다.
- Google OAuth와 명시적 연결·해제는 미활성화 상태다. Supabase 기본 OAuth는 동일 이메일을 기존 사용자에게 자동 연결할 수 있다. 애플리케이션의 Google 버튼이나 콜백 검사만으로 이를 차단할 수 없다. Google Console 및 Supabase 제공자·콜백 설정 전에, DB/Auth에서 강제되는 충돌 거부와 기존 계정의 재인증 후 수동 연결 경로를 먼저 확정해야 한다. [Supabase Identity Linking](https://supabase.com/docs/guides/auth/auth-identity-linking)

## 적용 전 확인

운영 DB 읽기 결과는 공개 IDEA 11개, 샘플 10개, 평가 1건이다. 마이그레이션 이력 API에는 샘플 이력만 기록돼 있고 기본 테이블은 실제로 존재한다. 이미 존재하는 기본 테이블에 초기 마이그레이션을 다시 실행하지 않는다.

1. 승인 후 DB 백업과 복구 가능 여부, 적용 대상 프로젝트, 기존 열·RLS·Storage 정책을 확인한다.
2. `20261117000100_accounts.sql`, `20261117000200_idea_lifecycle.sql`, `20261117000300_reviews.sql`을 순서대로 적용한다. 기존 IDEA와 평가 ID는 유지된다. 샘플 공통 필드는 원래 메타데이터에서 복사하고 샘플 식별자와 평가 허용값은 유지한다. 회원 글의 신규 필드가 없는 경우 조회를 허용한다. 기존 평가는 버전 1로 유지한다.
3. IDEA 쓰기를 새 검증 RPC로 이전하므로 DB 적용과 앱 배포 시점을 함께 계획한다. 구버전 앱의 IDEA 직접 쓰기는 두 번째 마이그레이션 후 거부된다. 프로필·미디어 기능에는 Supabase Auth 및 실제 Storage 권한 검증이 필요하다.
4. 계정 A/B를 이메일 인증한 뒤 테스트 환경의 `.env.local`에 전용 계정 값과 `PROOF_RUN_CONNECTED_TESTS=1`을 입력한다. `PLAYWRIGHT_BASE_URL`로 같은 Supabase 프로젝트에 연결된 Phase 2 웹 앱을 가리킨 뒤 `npm run test:connected`를 실행한다. 테스트가 만든 IDEA는 소프트 삭제 상태로 끝나며 기존 사용자 레코드를 변경하지 않는다.

## 격리 테스트

```powershell
npm install --prefix coverage/proof-sample-test --no-save --package-lock=false @electric-sql/pglite
node scripts/verify-phase2-sql.mjs
```

이 테스트는 로컬 인메모리 PostgreSQL에 Auth와 Storage 테이블을 fixture로 구성한다. 실제 JWT·메일·Storage 업로드와 분리해 데이터 보존, RLS, 샘플 복사, 동시 수정 방지, 평가·Helpful 및 복구 동작을 검증한다. 기존 `supabase/tests/ideas_rls.test.sql`과 `idea_reviews_rls.test.sql`은 Phase 1 직접 IDEA 쓰기 계약을 검사하는 이력 테스트다.
