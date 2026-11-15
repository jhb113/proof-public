# Proof 1단계: Supabase 계정과 IDEA DB 연결

실제 이메일 인증·DB 저장·RLS 동작은 Supabase를 연결한 뒤 확인합니다. 연결 전에는 기존 Mock 프로젝트를 계속 조회하고 평가·펀딩·판매 체험을 사용할 수 있습니다. 새 IDEA 작성·수정은 연결과 로그인이 필요합니다.

## 1. Supabase 프로젝트 만들기

1. https://supabase.com/dashboard 에서 본인 계정으로 로그인합니다.
2. New project에서 조직을 선택하고 프로젝트 이름을 `proof`로 정합니다.
3. Database Password는 본인이 별도로 보관합니다. 채팅, 코드, Git에 넣지 않습니다.
4. 서비스 이용자와 가까운 지역을 선택하고 프로젝트 생성이 완료될 때까지 기다립니다.
5. 프로젝트의 Connect 또는 Settings → API에서 Project URL과 Publishable key를 확인합니다. `sb_publishable_...` 키를 사용합니다. 기존 프로젝트의 legacy anon JWT 키도 허용하지만 service_role/secret key는 사용하지 않습니다.

Supabase 프로젝트는 Auth와 PostgreSQL이 실행되는 백엔드 공간입니다. 본 작업은 계정·비용·지역 선택이나 클라우드 리소스 생성을 대신 수행하지 않습니다.

## 2. SQL 적용

새 프로젝트의 SQL Editor → New query에서 다음 파일의 **전체 내용**을 붙여 넣고 Run을 실행합니다.

`supabase/migrations/20261028000100_create_profiles_and_ideas.sql`

Table Editor에서 `profiles`, `ideas`가 생성됐는지, 두 테이블의 RLS가 켜져 있는지 확인합니다. 처음 적용하는 신규 프로젝트 기준입니다. 기존 `profiles`/`ideas`가 있는 다른 서비스 DB에 그대로 실행하거나 이미 적용한 SQL을 반복 실행하지 않습니다. 실패하면 트랜잭션이 롤백되므로 오류를 확인한 뒤 진행합니다.

여기에는 테이블·컬럼 권한, 작성자 강제/불변성, 가입 시 프로필 생성, 공개/본인 초안 조회, 본인 수정·삭제 정책이 포함됩니다. 이메일·비밀번호는 public 테이블에 저장하지 않습니다.

CLI로 관리할 경우 `npx supabase init`으로 로컬 config를 생성한 뒤 `npx supabase login`, `npx supabase link --project-ref <프로젝트 ref>`, `npx supabase db push`를 사용합니다. DB 비밀번호는 CLI의 안전한 입력 요청에만 입력합니다. config/.temp 등 CLI가 만드는 로컬 연결 자료는 .gitignore를 확인합니다. SQL Editor로 먼저 적용한 DB는 추후 CLI migration 이력을 별도로 맞춰야 하므로 같은 SQL을 다시 push하지 않습니다.

## 3. 로컬 환경변수 설정

PowerShell에서 프로젝트 폴더로 이동해 최초 한 번 실행합니다. 기존 `.env.local`이 있으면 덮어쓰지 말고 필요한 이름만 추가합니다.

```powershell
cd "C:\Users\HyunBin\Documents\ChatGPT\아이디어 웹"
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

`.env.local`에서 아래 세 이름에 **본인 프로젝트의 값**을 직접 입력합니다. `.env.example`에는 이름과 빈 값만 유지합니다.

- `NEXT_PUBLIC_SUPABASE_URL`: Project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: Publishable key (legacy anon JWT도 가능)
- `NEXT_PUBLIC_SITE_URL`: 로컬은 `http://127.0.0.1:3000`, 운영은 실제 HTTPS 도메인

브라우저가 Supabase 토큰을 localStorage에 저장하는 구조가 아닙니다. 요청별 서버 SSR 클라이언트, HttpOnly 쿠키, Proxy refresh를 사용하고, IDEA 변경 API는 `getUser()`로 사용자 신원을 별도 확인합니다. 앱과 API에는 service-role 키가 필요하지 않습니다.

환경변수를 입력하거나 변경했다면 개발 서버를 다시 시작합니다.

```powershell
npm run dev
```

127.0.0.1과 localhost는 쿠키/localStorage 저장 공간이 다릅니다. 테스트와 이메일 확인 과정에서 한 호스트를 일관되게 사용합니다. 3001 등 다른 포트를 쓰면 Site URL과 허용 Redirect URL도 같은 포트로 맞춥니다.

## 4. 이메일 Auth 설정

1. Authentication → Sign In / Providers에서 Email 가입·로그인을 켜고, 비밀번호 최소 길이를 앱과 같은 8자 이상으로 맞춥니다.
2. 이메일 확인(Confirm email)을 켭니다. Supabase 기본 메일 발송 제한이 있으므로 실제 운영 전에는 본인 SMTP 설정과 발송 정책을 확인합니다.
3. Authentication → URL Configuration에서 Site URL을 로컬 앱 주소로 설정합니다.
4. Redirect URLs에 로컬 `/auth/confirm`과 `/auth/callback` 주소 및 이후 실제 운영 도메인의 해당 주소를 허용합니다. 코드가 보내는 `/auth/callback?next=...`도 허용되도록 해당 경로의 query 변형을 포함한 패턴을 설정합니다. 개발 URL을 운영의 유일한 Site URL로 남겨 두지 않습니다.
5. Authentication → Email Templates → Confirm signup에서 아래 링크를 사용합니다.

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">이메일 확인하기</a>
```

`/auth/confirm`은 `verifyOtp` 방식이고, 기본 PKCE 템플릿을 유지할 경우 `/auth/callback`도 지원합니다. PKCE callback은 가입을 시작한 브라우저의 verifier 쿠키가 필요합니다. 확인 완료 후 주소에서 토큰을 제거하고 대시보드로 이동합니다. 만료·재사용·오류 링크는 로그인 화면으로 돌아갑니다.

로그아웃은 현재 브라우저 세션만 종료하며 `proof-v1`은 지우지 않습니다. 이미 발급된 Supabase JWT가 만료 전까지 Data API에서 유효할 수 있다는 Supabase 세션 특성은 별도이며, 이 구현이 모든 JWT의 즉시 폐기를 보장하지는 않습니다.

## 5. 실제 연결 확인

1. `/auth/signup`에서 계정 A를 만들고 이메일을 확인합니다.
2. `/auth/login`에서 로그인한 뒤 `/ideas/new`에서 공개 IDEA를 등록합니다.
3. 새 IDEA의 `DB · 공개` 표시와 작성자 이름을 확인합니다.
4. 다른 브라우저/시크릿 창에서 같은 IDEA 주소를 열어 공개 조회를 확인합니다.
5. 계정 B를 만들어 다른 브라우저에서 로그인합니다. A의 IDEA는 조회 가능하지만 수정·삭제는 거부되어야 합니다.
6. A로 돌아가 수정하고 B 화면에서 새로고침해 변경을 확인합니다.
7. `초안` IDEA는 A에게만 보이고 B/비로그인 사용자에게는 보이지 않아야 합니다.
8. A의 삭제는 반영되고, 로그아웃 후에는 새 IDEA를 등록할 수 없어야 합니다.

브라우저 목록/상세에는 기존 Mock/로컬 보관 IDEA와 DB IDEA가 함께 표시됩니다. DB ID는 `db-<uuid>`로 구분합니다. 공개 목록은 최신 200개를 읽고 더 오래된 상세 주소는 별도 조회합니다. Phase 1에는 목록 페이지네이션 UI가 없습니다.

## 6. 자동 테스트

연결 없이 실행 가능한 코드/UI 검사:

```powershell
npm run build
npm run typecheck
npm run lint
# 별도 터미널에서 개발 서버 실행 후
npm run test:e2e
```

기존 등록→평가 테스트의 등록 부분은 인증/DB 서버 응답 fixture를 사용합니다. 이는 UI 계약 검증이며 실제 Supabase 연결이나 RLS 통과를 의미하지 않습니다. 미연결 환경의 서버 쓰기 차단과 CSRF 검사는 실제 Next API 응답을 확인합니다.

### PostgreSQL RLS 테스트

로컬 검증에는 Docker 호환 런타임과 Supabase CLI가 필요합니다.

```powershell
npx supabase init # config가 없는 첫 실행만
npx supabase start
npx supabase db reset # 로컬 DB만 재생성하므로 기존 로컬 데이터 주의
npm run test:rls
```

`supabase/tests/ideas_rls.test.sql`은 32개 pgTAP assertion으로 A/B/익명 권한, 소유권 변경 금지, 중복 이전 방지를 검사합니다. 트랜잭션 종료 시 fixture를 롤백합니다. 운영 DB에서 임의로 `db reset`을 실행하지 않습니다.

### 연결된 Supabase 실제 통합 테스트

이메일 확인을 끝낸 **서로 다른 전용 테스트 계정 A/B**를 준비합니다. `.env.local`의 아래 빈 이름에만 값을 넣습니다. 실제 비밀번호는 Git이나 채팅에 넣지 않습니다.

- `PROOF_RUN_CONNECTED_TESTS`: 실행 시 `1`
- `PROOF_TEST_USER_A_EMAIL`, `PROOF_TEST_USER_A_PASSWORD`
- `PROOF_TEST_USER_B_EMAIL`, `PROOF_TEST_USER_B_PASSWORD`

같은 프로젝트 환경변수로 개발 서버를 실행한 뒤:

```powershell
npm run test:connected
```

실제 Supabase REST RLS 검사와 서버 Auth/두 브라우저 CRUD 검사 2개가 실행됩니다. 설정이 없으면 **skip**하며 통과로 세지 않습니다. 테스트가 만든 IDEA만 정리합니다. 기본 주소는 `http://127.0.0.1:3000`이고 다른 포트라면 PowerShell에서 `$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:3001'`을 설정합니다.

## 7. `proof-v1` 보존과 향후 이전

현재 자동 importer는 없습니다. 가입·로그인·DB 생성·수정·삭제·로그아웃은 원래 localStorage 원문을 변경하지 않습니다. 기존 Mock 활동을 새로 수행하면 예전과 동일하게 해당 Mock 상태만 저장됩니다.

향후 사용자가 로그인하고 이전을 명시적으로 선택했을 때만 로컬 `ideas`를 읽고 원래 ID를 `legacy_source_id`로 보냅니다. DB의 `(author_id,legacy_source_id)` 유일 제약으로 재시도 중복을 차단합니다. conflict-ignore/기존 항목 건너뛰기를 사용하며 소유권이나 원본 ID를 덮어쓰지 않습니다. 로컬 원문은 별도의 사용자 삭제 요청 전까지 보존합니다. 이번 API는 아직 import 필드를 받지 않습니다.

평가·Helpful·Reputation·Funding Score·Funding·Investor Interest·Marketplace는 이번에 DB로 옮기지 않았습니다. 계정을 바꿔도 같은 브라우저의 Mock 활동은 공유됩니다. DB IDEA에서 하는 평가도 로컬 체험일 뿐 DB의 Validated 상태를 만들지 않으며, 실제 펀딩·판매·투자자 연결로 자동 전환되지 않습니다.

## 8. Vercel 등록

같은 세 `NEXT_PUBLIC_*` 환경변수를 Vercel Project → Settings → Environment Variables에 등록하고 재배포합니다. Site URL과 Supabase Redirect URL은 실제 운영/Preview 주소에 맞춥니다. 테스트 계정 비밀번호나 service-role 키는 웹앱 환경변수로 등록하지 않습니다. 실배포와 Supabase DB 적용은 이번 로컬 코드 검증과 별개입니다.

## 공식 참고

- https://supabase.com/docs/guides/auth/server-side/creating-a-client
- https://supabase.com/docs/guides/auth/server-side/advanced-guide
- https://supabase.com/docs/guides/auth/passwords
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/database/postgres/column-level-security
- https://supabase.com/docs/guides/auth/managing-user-data
# 공유 평가와 Helpful 검증

기본 IDEA 마이그레이션을 적용한 프로젝트에서 [평가 마이그레이션](../supabase/migrations/20261114000100_idea_reviews.sql)을 SQL Editor로 한 번 적용합니다. 기존 브라우저의 체험 데이터는 그대로 유지됩니다.

| 브라우저 | 확인할 동작과 기대 결과 |
| --- | --- |
| A (작성자) | 회원가입 후 이메일을 확인하고 로그인합니다. IDEA를 초안으로 저장한 뒤 편집에서 공개로 전환합니다. 자기 IDEA의 평가 버튼은 비활성화됩니다. |
| B (평가자) | A가 공유한 URL을 열고 모든 평가 항목을 제출합니다. 새로고침해도 내 평가가 보이고 두 번째 제출 및 자신의 평가에 대한 Helpful은 차단됩니다. |
| A | 동일 URL을 새로고침해 평가자 수·구매 의향·Funding Score를 확인합니다. B의 평가에 Helpful을 표시하고, 취소한 뒤 다시 표시할 수 있습니다. |
| B | 대시보드의 계정 평가 활동에서 REP 15와 Helpful 1회를 확인합니다. 이 테스트 값은 첫 평가 10 REP와 Helpful 5 REP를 기준으로 합니다. |
| 시크릿 창 (비로그인) | 공개 IDEA와 평가 및 Helpful 수가 표시됩니다. 평가하기나 Helpful을 누르면 로그인으로 이동합니다. A의 초안 주소는 공개되지 않습니다. |
| 별도 로컬 Supabase | `npm run test:rls`로 작성자·평가자·게스트의 권한 경계를 확인합니다. |
