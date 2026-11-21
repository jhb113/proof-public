# 비밀번호 복구

## 사용 방법

로그인 화면의 **비밀번호 찾기** 또는 `/auth/forgot-password`에서 가입 이메일로 메일을 요청한다. 요청한 브라우저에서 메일 링크를 열면 `/auth/reset-password`로 이동한다. 새 비밀번호와 확인 값을 입력한 뒤 로그인 화면에서 새 비밀번호로 로그인한다.

PKCE 검증자는 요청 브라우저의 HttpOnly 쿠키에 보관된다. 다른 브라우저·앱 내 브라우저·쿠키를 지운 상태에서는 새 메일을 요청해야 한다. 요청 후 브라우저를 바꾸지 않는다. Supabase 메일 발송 제한과 링크 만료 설정은 그대로 적용된다. 링크를 사용한 뒤 사이트에서 변경 가능한 시간은 최대 15분이며, 이후에는 새 메일이 필요하다.

## 서버 및 운영 설정

- 기존 Supabase URL/publishable key 및 `NEXT_PUBLIC_SITE_URL`을 그대로 사용한다.
- `PROOF_RECOVERY_SECRET`: 32자 이상 난수, 서버 전용. Vercel Preview/Production에 sensitive로 설정한다. 값은 Git·문서·로그에 남기지 않는다.
- Supabase Authentication → URL Configuration의 Site URL은 `https://proof-ruddy.vercel.app`이어야 한다. Redirect URLs에는 기존 가입 확인용 `/auth/callback` 경로와 쿼리를 허용해야 한다. 필요 시 `https://proof-ruddy.vercel.app/auth/callback**`를 정확한 운영 도메인에 한해 추가한다. 외부 도메인 전체 와일드카드는 사용하지 않는다.
- 메일 요청은 기존 `/auth/callback?next=/auth/reset-password`를 사용한다. Supabase SDK의 `sb_flow_id`도 콜백에서 전달한다. 일반 회원가입 콜백은 유지한다.
- 기본 Supabase Recovery 이메일 템플릿의 `{{ .ConfirmationURL }}`을 사용한다. 사용자 정의 템플릿이 토큰을 fragment로 직접 전달하면 현재 SSR PKCE 흐름과 호환되지 않는다.
- 이번 변경은 DB 마이그레이션·권한 변경·회원 데이터 이전을 하지 않는다. 비밀번호는 Supabase Auth의 `updateUser()`로만 변경한다.

## 2026-11-21 발송 제한·재요청 장애 조사

### 확인한 사실

- 실제 Auth 로그: 21:56:31, 22:15:40 KST에 recovery 요청 HTTP 200. 22:17:42, 22:18:02, 22:21:11에 `over_email_send_rate_limit` HTTP 429. Vercel 로그에도 같은 거부 시각이 확인됐다.
- 기존 구현은 429를 로그에만 남기고 성공 HTTP 200을 반환했다. 따라서 UI의 요청 접수를 메일 발송 성공으로 해석할 수 없었다.
- 설치된 auth-js 2.118은 `experimental.appendPkceFlowIdToRedirects` 기본 false다. 기존 Proof는 이를 켜지 않아 메일 redirect에 `sb_flow_id`가 없었다. SDK는 HTTP 요청 전에 legacy verifier를 교체하고, 거부 후 이전 값으로 복원하지 않는다. 같은 브라우저의 이전 링크가 실패하는 경로를 격리된 실제 SDK 테스트로 재현했다. 과거 운영 콜백 로그는 원인 분류를 남기지 않아 각각의 클릭 실패 원인까지 확정하지 않는다.

### 적용한 코드 수정

- Recovery 메일 요청에만 flow ID 첨부 옵션 활성화. 기존 가입·로그인 흐름의 옵션은 유지한다.
- 발송 거부 시 SDK pending 쿠키를 응답에 적용하지 않는다. 429/503을 구분하고 `Retry-After`와 개인정보 없는 안내를 반환한다.
- 성공 후 60초, 이메일 한도 거부 후 보수적으로 3600초의 서명된 브라우저 대기를 적용한다. 재시도·새로고침으로 같은 브라우저에서 반복 발송하지 않는다. 이 대기는 실제 Supabase 제한 해제 시각을 보장하지 않는다.
- 콜백은 verifier 부재·만료 분류를 안전하게 기록하고 안내한다. 로그에는 이메일·비밀번호·code·flow ID·인증 링크를 포함하지 않는다.
- 기존 쿠키를 잃었거나 이미 사용·만료된 과거 링크를 복구한다고 보장하지 않는다. 임의 PKCE 슬롯을 순차 시도하지 않는다.

### 운영 설정 확인 필요

현재 연결된 Supabase 도구에는 Auth 설정 조회 권한/API가 없고 Dashboard 로그인 세션도 연결되지 않아 **Production Recovery 템플릿·SMTP·allowlist의 실제 값을 확인하지 못했다**. 설정이 올바르다고 완료 처리하지 않는다. 사용자에게 비밀값 없는 설정만 요청했다.

1. Authentication → Email/SMTP: Custom SMTP 활성화 여부, 발송 한도 확인. 기본 서비스는 프로젝트 전체 인증 메일 합산 시간당 2통이고 팀 주소에만 발송 가능하다. Custom SMTP·발신 도메인 인증이 없으면 공개 서비스의 일반 회원 메일을 보장할 수 없다.
2. Authentication → URL Configuration: Site URL `https://proof-ruddy.vercel.app`; Redirect URLs `https://proof-ruddy.vercel.app/auth/callback**` 등 쿼리를 허용하는 운영 도메인 한정 항목 확인. `sb_flow_id` 쿼리를 제거하는 템플릿·리다이렉트는 피한다.
3. Recovery 템플릿: 기본 `{{ .ConfirmationURL }}` 링크인지 확인. Site URL 자체로 링크를 만들거나 fragment 세션을 직접 전달하는 템플릿은 현재 PKCE 콜백과 호환되지 않는다. 메일 제공자의 링크 추적은 끈다. 보안 스캐너의 선사용이 확인될 때만 명시적 확인/OTP 흐름을 별도로 검토한다.
4. 새 메일 검증: 마지막 거부 시각+1시간인 **2026-11-21 23:22 KST 이후**를 보수적인 재시도 시점으로 제안한다. 추가 인증 메일이 없다는 전제이며, 설정/제공자 상태에 따라 계속 제한될 수 있다. 자동 테스트가 남은 메일 한도를 소모하지 않도록 실제 메일 재요청은 하지 않았다.
5. 공식 도메인에서 한 번 요청 → 요청한 브라우저의 같은 프로필에서 새 메일 링크 열기 → 새 비밀번호·확인 입력 → 새 비밀번호 로그인. 비밀번호와 전체 링크를 채팅·로그에 보내지 않는다. 실제 회원 비밀번호 입력·변경은 소유자가 수행한다.

공식 근거: [발송 제한](https://supabase.com/docs/guides/auth/rate-limits), [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [이메일 템플릿·prefetch](https://supabase.com/docs/guides/auth/auth-email-templates).

### 검증 상태

- `node scripts/test-password-recovery.mjs`: 실제 SDK/SSR/Next 경로의 429·503 거부, 기존 쿠키 보존, flow ID, 첫 링크 인증·변경·재로그인·재사용 거부 통과. 실제 원격 메일 테스트와 구분한다.
- 공개 계정·IDEA·평가·Helpful·복구 Playwright 16 통과, 1 건너뜀(연결 미설정 환경 전용).
- build/typecheck/lint 통과.
- 새 운영 메일의 수신·비밀번호 변경·재로그인: **미검증**. 한도 및 Auth 설정 확인과 소유자 입력이 필요하다.

## 보안 및 검증 범위

- 가입 여부와 메일 제공자 오류를 구분하지 않는 동일한 요청 응답.
- 외부 출처 POST 거부, 고정된 사이트 URL로 메일 리다이렉트, 인증 코드가 포함되지 않은 성공/실패 리다이렉트, no-store.
- 실제 PKCE 교환 결과의 recovery 표식 확인 후에만 서명된 HttpOnly 복구 증명 발급. 계정·세션 토큰·Auth 사용자 갱신 시각에 묶고 15분 후 만료.
- 일반 로그인, 복구 증명 위조·만료·다른 계정·다른 세션·변경 후 재사용 거부. 변경 성공 시 현재 세션 로그아웃 및 복구 쿠키 제거.
- `node scripts/test-password-recovery.mjs`: 격리된 가짜 Auth 전송 서버와 실제 Next API/Supabase SDK로 PKCE, updateUser, 재로그인, 재사용 거부 검사. 실제 Supabase·메일 수신함 검증을 대신하지 않는다.
- `npx playwright test tests/password-recovery.spec.ts`: UI fixture 및 서버 거부 검사.
- 실제 회원의 비밀번호를 자동으로 변경하지 않는다. 운영 메일 수신·링크 클릭·실제 새 비밀번호 로그인은 계정 소유자가 완료해야 한다. 발송 API 접수와 수신함 도착은 별도로 기록한다.

## 복구

문제 발생 시 Vercel의 이전 정상 배포로 되돌릴 수 있다. DB 스키마 변경이 없어 역마이그레이션은 없다. 이미 변경한 비밀번호를 이전 값으로 되돌리지 않는다. 서명 키를 교체하면 기존 복구 증명은 무효가 되며 새 메일을 요청해야 한다.

## 2026-11-21 검증 기록

- `npm run build`, `npm run typecheck`, `npm run lint`: 통과.
- 격리된 Auth/실제 SDK 서버 통합 검사: 4개 시나리오 통과. 로그아웃 HTTP 503 장애 모드에서도 같은 4개 시나리오 통과.
- Production 빌드의 공개 계정·IDEA·평가·Helpful·거래 상태·복구 Playwright: 18 통과, 1 건너뜀(연결 미설정 환경 전용).
- 모드를 섞은 초기 전체 검사 및 Turbopack 개발 서버 검사에는 실패가 있었다. 공개 서비스는 Production 빌드에서 위 18개 검사를 재실행했다. 기존 Mock 기능은 `NEXT_PUBLIC_PROOF_DEMO=1 next dev --webpack --port 3019` 서버와 `PROOF_TEST_DEMO=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3019 npx playwright test tests/commerce-discovery.spec.ts tests/investors.spec.ts tests/marketplace.spec.ts tests/marketplace-state.spec.ts tests/proof.spec.ts tests/reputation.spec.ts --workers=1`로 분리해 **21개 모두 통과**했다. 모바일·평가·Helpful·리워드 후원·Marketplace·투자 관심 흐름을 포함한다.
- 실제 Supabase 사전 조회: 활성 IDEA 11, 활성 평가 1, Helpful 1, 계정 4. 데이터 변경 SQL 없음.
- 기존 일반 회원의 비밀번호 변경 및 수신함 접근은 자동 검사에서 수행하지 않았다.
