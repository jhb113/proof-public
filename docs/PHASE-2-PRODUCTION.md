# Phase 2 운영 적용 계획

> 이 문서는 적용 전 검토 기록이다. 2026-11-21의 실제 백업·복원·운영 적용·검증 결과는 [PHASE-2-RELEASE-RESULTS.md](./PHASE-2-RELEASE-RESULTS.md)에 기록한다.

2026-11-21 점검. 운영 변경 승인 전 검토본이다. 별도 원격 Staging 프로젝트를 만들지 않고 기존 Proof 프로젝트를 사용한다. 로컬 검증에는 인메모리 PostgreSQL을 사용한다.

## 현재 운영 상태

| 항목 | 읽기 전용 확인 결과 |
|---|---|
| Production 앱 | `58a19a072f8b11575a84eaaa15c0e48fcbe56990`, PR #1 병합본 |
| Production URL | `https://proof-ruddy.vercel.app` |
| 복구 후보 앱 | `https://proof-ajh2va764-jhb113.vercel.app`, 현재 Production 빌드 |
| Auth / profiles | 각 2개, Auth 이메일 인증 2개. 이메일·비밀번호는 조회하지 않음 |
| IDEA / 샘플 / 평가 / Helpful | 11 / 10 / 1 / 1 |
| 기존 공개 테이블 | 5개 모두 RLS 및 FORCE RLS 활성화 |
| Storage | 버킷 0개, 객체 0개 |
| Phase 2 | 신규 테이블과 `ideas.current_version` 없음. 3개 마이그레이션 미적용 |
| 마이그레이션 이력 | 샘플 이력 `20261116151722`만 기록. 기본·평가 스키마는 실제 존재 |
| Supabase 플랜 | Free. 복구 가능한 사용자 백업은 아직 확보·검증하지 못함 |
| Vercel 환경변수 | Production과 Preview에 Supabase URL, publishable key, 사이트 URL 이름 존재. 값 복호화 없이 메타데이터 확인 |

기존 기본·평가 마이그레이션을 다시 실행하면 이미 존재하는 객체와 충돌한다. 운영에 `supabase db push`로 전체 폴더를 적용하지 않는다. 이번 승인 범위에 포함된 Phase 2 변경만 실행한다.

## 승인할 DB 변경

| 파일 | 변경 내용 |
|---|---|
| `20261117000100_accounts.sql` | profiles 공개 필드, 소유자 전용 profile_private와 account_deletion_requests, 닉네임 제한·탈퇴 요청 RPC, 비공개 proof-avatars 버킷과 소유자 정책 |
| `20261117000200_idea_lifecycle.sql` | IDEA 공통 필드와 버전·삭제·재시도 식별자, idea_versions, 확인된 작성자 RPC, 기존 직접 쓰기 권한 회수, 비공개 idea-media 버킷 |
| `20261117000300_reviews.sql` | 기존 평가 버전 1 유지, 수정·삭제·이력, 버전별 유일 제약, 이메일 인증 및 Helpful RLS, 집계·활동 RPC 교체, 신규 조회 컬럼의 최소 권한 |

기존 IDEA ID, 작성자, 제목, 문제, 해결 방법, 분야, 대표 경로, 공개 상태, 등록 시각, 샘플 식별자와 allow_reviews, 기존 평가 본문 및 Helpful은 보존한다. 샘플 10개는 원본 메타데이터를 IDEA 공통 필드에 복사하며 기존 updated_at 트리거가 샘플 수정 시각을 갱신한다. 일반 회원 IDEA의 신규 필드는 NULL을 허용해 이전 콘텐츠를 계속 조회한다. 일반 회원의 기존 수정 시각도 보존한다.

평가 유일 제약과 RPC를 교체하는 DDL이 있다. 테이블·사용자 데이터 삭제, Auth 계정 삭제, Seed 재실행은 포함하지 않는다. 프로필 비공개 설정 후에는 공개 작성자 이름이 마스킹될 수 있다.

운영의 평가 테이블은 초기 SQL과 달리 컬럼별 SELECT 권한을 사용하고 있었다. 수정 전 Phase 2 SQL은 신규 버전·삭제 컬럼을 읽는 invoker 집계에서 42501을 발생시켰다. 신규 컬럼 4개의 SELECT를 부여하도록 보완했고 동일한 권한 구성의 로컬 DB에서 재현·해결했다.

## 원자적 실행 SQL

```powershell
node scripts/prepare-phase2-release.mjs
node scripts/verify-phase2-sql.mjs
```

첫 명령은 `coverage/phase2-release/release.sql`을 생성한다. DB에 접속하지 않는다. 이 파일을 승인 후 기존 Proof 프로젝트의 SQL Editor에서 전체 실행한다. 생성된 SQL은 세 소스 마이그레이션의 바깥 BEGIN/COMMIT을 통합하고, 이력 3개도 같은 트랜잭션에 기록한다. 단독 SQL 3개를 별도로 실행한 뒤 묶음을 실행하면 안 된다.

이번 검토본의 SQL SHA256은 `1f5d3165d0cec5966c3a6374859c24ede3e333f7aa8e8f040daad051ca1a5b22`이다. 소스 변경 후에는 다시 생성·검증하고 새 해시를 승인 대상으로 삼는다.

묶음은 기존 5개 테이블을 잠그고 Phase 2 미적용·RLS 상태를 검사한다. 기존 필드의 전후 해시, 샘플 메타데이터 복사, 익명 평가 집계와 요약 실행 권한을 확인한 뒤 커밋한다. 잠금 대기는 5초, 개별 문장은 60초 제한이다. 실패 시 SQL Editor의 오류와 트랜잭션 상태를 확인하고 ROLLBACK한다. 이미 적용된 경우 재실행을 거부한다. 이 해시 검사는 별도 백업을 대체하지 않는다.

로컬에서는 실제와 같은 회원 2명·IDEA 11개·샘플 10개·평가 1개·Helpful 1개 fixture, 컬럼별 권한을 사용한다. 마지막 단계에 강제로 오류를 넣어 신규 스키마와 이력이 모두 롤백되는 것도 검증했다.

적용 직후 `supabase/checks/phase2-postflight.sql`을 실행한다. 승인 직전 다시 측정한 건수·기존 ID/필드와 비교하고, 이력 3개, 신규 RLS, 익명 집계, 직접 IDEA 쓰기 차단, 인증 RPC 허용을 확인한다. 적용 전에 이 사후 SQL을 운영에서 실행하면 미생성 객체 오류가 나므로 아직 실행하지 않았다.

## 백업과 복구 준비

Free 프로젝트에서 사용자 복구가 가능한 백업이 존재한다고 가정하지 않는다. 현재 로컬 PATH에 pg_dump·pg_restore·psql·Docker·Supabase CLI가 없고 직접 DB 연결 자격증명도 설정되어 있지 않다. 따라서 전체 백업 생성과 복원 리허설은 미완료다.

승인 후에도 DB 쓰기 전 아래 준비를 먼저 완료한다.

1. PostgreSQL 17용 클라이언트 또는 동등한 검증된 백업 수단을 준비한다. Supabase Connect에서 직접 연결 또는 session pooler 주소를 확인한다. PGHOST, PGPORT, PGDATABASE, PGUSER, PGSSLMODE와 PGPASSFILE을 로컬 환경에 설정한다. 비밀번호는 접근을 제한한 pgpass 파일에 저장한다. 키·비밀번호를 채팅, 명령 인자, Git 파일에 넣지 않는다.
2. 쓰기 유지보수를 확인한 뒤 전체 DB custom-format 덤프를 만든다. Auth·public·Storage 메타데이터·함수·RLS·권한·마이그레이션 이력을 포함하는지 확인한다. 별도로 역할 정의와 Auth 제공자·허용 URL 설정을 안전하게 기록한다. pg_dump는 역할 및 외부 서비스 설정의 전체 백업이 아니다.
3. 아래는 PG 환경과 도구가 준비된 뒤의 명령 예시다. 프로젝트가 일치하는지 확인한 뒤 실행하며 백업 디렉터리는 Git 제외 경로에 둔다.

```powershell
New-Item -ItemType Directory -Force coverage/phase2-backup
pg_dump --format=custom --file=coverage/phase2-backup/proof-before-phase2.dump
pg_restore --list coverage/phase2-backup/proof-before-phase2.dump
Get-FileHash coverage/phase2-backup/proof-before-phase2.dump -Algorithm SHA256
```

덤프 목록·해시만으로 복원 성공을 주장하지 않는다. 로컬의 호환 PostgreSQL/Supabase에 복원해 원래 객체·권한·건수·원문을 대조한다. 복구 환경과 충분한 DB 권한이 준비되지 않으면 운영 마이그레이션을 보류한다. 덤프에는 개인정보와 Auth 해시가 들어갈 수 있으므로 접근을 제한하고 별도 안전한 위치에도 보관한다.

현재 Storage 객체는 없지만 실제 적용 직전 다시 확인한다. 새로 생긴 객체가 있으면 파일 자체도 별도 백업한다. DB 덤프에는 Storage 파일 본문이 들어 있지 않다. [Supabase 백업 안내](https://supabase.com/docs/guides/platform/backups)

커밋 전 오류는 트랜잭션 롤백으로 복구한다. 커밋 후 앱 오류는 유지보수 빌드로 쓰기를 막고 Phase 2 호환 앱 또는 전진 수정으로 복구한다. 구버전 앱만 되돌리면 IDEA 직접 쓰기와 삭제가 다시 동작하지 않는다. 전체 DB 복원은 백업 이후의 신규 회원·활동까지 잃을 수 있으므로 별도 영향 확인과 승인을 거쳐야 한다. `DROP COLUMN`, CASCADE 삭제, 기존 사용자 덮어쓰기를 복구 단축 절차로 사용하지 않는다.

## 하위 호환성과 배포 순서

이전 읽기용 IDEA 열은 유지한다. 이전 앱의 IDEA 등록·수정은 직접 INSERT/UPDATE이고 삭제는 물리 DELETE다. 이를 계속 허용하면 새 필수 6개 항목, 변경 이력·심사, 소프트 삭제를 우회할 수 있다. 전체 직접 쓰기를 되살리는 방식의 하위 호환은 이번 적용안에 포함하지 않는다. 짧은 쓰기 유지보수를 사용한다. 현재 그 시간이 실제로 측정된 것은 아니다.

1. 사용자에게 최종 SHA, SQL 해시, 백업·복구 검증 결과와 아래 절차의 승인을 받는다.
2. 승인 후 PR 병합의 중간 커밋이 자동 Production으로 배포되지 않도록 보류한다. 한 가지 구체적 방법은 `main`에 작은 배포 보류 설정을 먼저 반영하는 것이다. 기존 vercel.json이 있으면 다른 설정을 보존하고 `git.deploymentEnabled.main=false`만 추가한다. 이 변경도 승인 범위에 포함한다. 현재는 추가·적용하지 않았다. [Vercel Git 설정](https://vercel.com/docs/project-configuration/git-configuration)
3. PR #2를 main에 merge commit으로 병합한다. PR #3의 base를 main으로 바꾸고 병합한다. PR #4도 base를 main으로 바꾸고 병합한다. 각각 head SHA·충돌·테스트를 재확인한다. 이력 보존과 stacked PR 검토를 위해 squash/rebase 병합은 이번 절차에서 사용하지 않는다. #2 `dacfe79` → #3 `62ad294` → #4 후속 커밋 순이다.
4. Production Supabase URL, publishable key와 `NEXT_PUBLIC_SITE_URL=https://proof-ruddy.vercel.app`를 확인한다. Auth Site URL과 `/auth/confirm`, `/auth/callback` 허용 URL도 대조한다. 현재 이름만 점검했고 Auth 설정 값은 미검증이다. 운영에 service-role 키가 필요하지 않다.
5. 최신 main으로 Production 환경의 빌드를 도메인 배정 없이 준비한다. `PROOF_WRITE_MAINTENANCE=1`이 설정된 유지보수 빌드와 해당 변수가 비어 있는 정상 빌드를 각각 생성하고 ID와 환경을 기록한다. Vercel CLI는 `vercel deploy --prod --skip-domain`을 사용한다. 변수 변경에는 새 배포가 필요하며 이미 생성된 배포의 값이 바뀌지 않는다. Preview 승격은 재빌드가 가능하므로 테스트한 Production 대상 빌드를 사용한다. CLI가 없으면 같은 동작의 Vercel 배포 API/대시보드를 사용한다.
6. 유지보수 빌드를 promote하고 POST/PUT/PATCH/DELETE가 503·Retry-After를 반환하는지 확인한다. 공개 목록과 세션 GET도 검사한다. 원격 DB에는 아직 Phase 2가 없으므로 프로필 확장 화면 등은 스키마 대기일 수 있다. 기존 사용자에게 재시도 안내가 보이는지 확인한다. 대기 중 쓰기가 끝난 뒤 백업·기준 건수를 확정한다.
7. 승인받은 원자적 SQL을 실행하고 postflight 및 Supabase 보안 검사 결과를 확인한다. 전용 A/B 준비와 정상 빌드 준비가 끝난 상태에서만 이 단계로 진행한다.
8. 정상 빌드의 읽기 API가 11개 IDEA와 샘플 10개를 반환하는지 확인한다. 전용 A/B 계정으로 정상 빌드 고유 URL에서 아래 시나리오를 실행한다. 이 URL도 Production DB를 사용하므로 승인 후 테스트에 해당한다. Vercel 보호가 있으면 계정 접근 또는 보호 우회 설정을 별도로 준비한다.
9. 통과하면 정상 빌드를 promote한다. 공개 도메인에서 읽기·인증·전용 테스트를 다시 확인하고 오류 로그를 검사한다. 서비스가 정상일 때 배포 보류 설정을 복구하고 자동 배포 재개 여부를 확인한다. DB의 읽기/쓰기 권한을 임시로 넓히지 않는다.

유지보수 플래그는 서버의 `/api/` 쓰기를 차단한다. Supabase 직접 호출이나 외부 SQL 접속을 차단하는 DB 유지보수 장치가 아니다. DB 적용 구간의 잠금과 보존 검사는 별도로 작동한다. 현재 운영 웹사이트에는 이 플래그 코드가 아직 배포되지 않았다.

## 실제 계정 검증

현재 확인된 Auth 사용자 2명을 전용 테스트 계정으로 간주하지 않는다. `.env.local`의 A/B 4개 값과 실행 플래그가 비어 있다. 새 전용 계정을 정상 가입·이메일 인증으로 준비하거나 사용자가 지정한 테스트 계정을 사용한다. 테스트로 기존 프로필·샘플 본문·평가를 수정하지 않는다.

```powershell
$env:PROOF_RUN_CONNECTED_TESTS='1'
$env:PLAYWRIGHT_BASE_URL='https://proof-ruddy.vercel.app'
npm run test:connected
```

검증 환경의 `.env.local`에는 `PROOF_TEST_USER_A_EMAIL`, `PROOF_TEST_USER_A_PASSWORD`, `PROOF_TEST_USER_B_EMAIL`, `PROOF_TEST_USER_B_PASSWORD`를 설정한다. 비밀번호를 출력하지 않는다. 최초 검증은 위 8단계의 정상 Production 빌드 고유 URL을 사용하고, promote 후 공개 도메인에서도 확인한다.

테스트는 A 초안, B·익명 접근 거부, 공개 후 공유, 타인 수정·삭제 거부, 자기 IDEA 평가 거부, B 평가·수정·중복 거부, 자기 Helpful 거부, A Helpful 반복·취소, 새로고침·재로그인 영속성, B 평가 삭제와 0건 재집계, A 삭제·복구를 다룬다. 샘플 평가는 계속 차단한다. API 시나리오 외에도 가입 메일·프로필 이미지·미디어를 실제 화면에서 확인한다. 직접 PostgREST 권한 검증도 필요하며 로컬 RLS fixture 통과로 이를 대신하지 않는다.

연결 테스트가 만든 IDEA는 마지막에 소프트 삭제한다. 삭제된 평가와 감사 이력은 남는다. 자동 테스트가 운영 레코드를 물리 DELETE하지 않는다. 영구 정리는 운영자 검토 후 별도 승인한다.

## 남은 기능

| 기능 | 현재 상태와 다음 작업 |
|---|---|
| Google 로그인·연결/해제 | 미구현. 기존 이메일 자동 연결을 막을 수 있는 Auth 측 경계 확인, 재인증 및 명시적 승인, 마지막 로그인 수단 보호와 실제 충돌 테스트가 필요하다. 버튼·콜백 검사만으로 제공자 자동 연결을 막을 수 없다. Google Console 자격증명과 Supabase 제공자 설정도 필요하다. |
| 7일 경과 최종 삭제 | 미구현. `supabase/checks/phase2-retention-preview.sql`은 만료 IDEA, 미디어·평가·Helpful·감사 이력 의존성을 읽기 전용으로 집계한다. 실제 삭제·익명화 및 운영자 처리는 추가 구현 대상이다. |
| 계정 탈퇴 완료 | 요청만 구현. 같은 읽기 전용 SQL로 연결 활동을 확인한다. 보존 대상과 개인정보 제거 범위를 정한 뒤 재시도 가능한 처리와 Auth 세션·Storage 정리를 구현해야 한다. |
| 운영자 수정 판정·재평가 | 대기 상태와 이력만 구현. 실제 승인·거절 및 새 버전 전환은 미구현이다. |
| AI·REP·MP·FUNDING·Marketplace | 이번 운영 전환 범위에서 추가하지 않는다. 결제·보상은 Mock이다. |

Supabase는 동일 이메일의 자동 identity linking을 문서화하고 있다. 공급자 활성화 전에 Proof의 명시적 연결 규칙을 검증해야 한다. [Identity Linking](https://supabase.com/docs/guides/auth/auth-identity-linking)

## 보안 업데이트

npm 공식 감사에서 기존 Next.js 16.4.3에 공지 7건이 확인됐다. 캐시 데이터 누출, SVG 거부 우회, Edge 응답의 HttpOnly 쿠키 노출 등이 포함된다. 적용 조건은 기능별로 달라 Proof에서 악용되었다고 확인한 것은 아니다. 로컬 소스와 lockfile의 next와 eslint-config-next를 16.4.6으로 고정했다. 업데이트 후 Next.js 공지는 감사 목록에서 사라졌고 빌드 경고도 재현되지 않았다. [Next.js 공식 보안 공지](https://github.com/vercel/next.js/security/advisories/GHSA-f3mh-rxg3-f5g2)

개발 도구 typescript-eslint/minimatch 계열의 moderate 감사 항목 7개는 남아 있다. Next.js 패치와 무관한 개발 의존성이므로 남은 상태를 기록한다. Supabase 보안 검사에서는 의도된 읽기용 SECURITY DEFINER RPC 경고와 유출 비밀번호 차단 미설정도 보고됐다. 공개 RPC는 공개·현재 버전·미삭제 조건을 제한하며 Helpful 참여자 명단을 반환하지 않는다. 실제 변경 후 다시 검사한다.

