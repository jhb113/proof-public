# PR #10 평가 워커 운영 준비

## 점검 결과

- 코드 기준 `b7bdf02`, 운영과 main은 `47806fc`다. GitHub는 병합 충돌 없음과 검사 성공을 보고했고, PR은 초안이다. 운영 마이그레이션 목록에 `20261125135207`은 없다.
- Vercel 설정에서 Supabase Secret은 Production, Gemini 키와 모델은 Preview에만 있다. `CRON_SECRET`과 `PROOF_QUALITY_ALLOW_LIVE_TEXT`는 설정되지 않았다. 값은 조회하지 않았다.
- 로컬 Production 빌드에서 헤더 누락과 잘못된 헤더는 각각 401, 임시 유효 토큰 및 전송 비활성화는 `200 {"status":"disabled"}`였다. 세 경우 모두 `no-store`를 확인했다. 앞선 격리 SQL은 24/24 통과했다.
- 최신 보관 덤프 `20261126-003950`의 SHA-256을 확인한 뒤 수정된 로컬 `Verify-Restore.ps1`로 새 네트워크 격리 DB에 실제 복원했다. 스키마 ACL이 NULL일 때 단순한 이름의 소유자에게만 부여되는 기본 `USAGE/CREATE`를 비교 자료에 표현해 동등한 명시 ACL과 일치하도록 했다. 복원 DB 권한은 변경하지 않는다. 행 건수·지문·확장·RLS·정책·컬럼 권한·제약·함수·소유자·스키마 10개 항목을 통과했고 상태 파일이 `RestoreVerified=true`로 갱신됐다. DB 덤프는 Storage의 이미지 파일 자체를 백업하지 않는다.
- 비활성 기간의 평가 작업은 `dispatch_authorized_at` 없이 저장된다. 활성화만으로는 예약 워커·수동 재시도·운영자 재처리가 해당 수정본을 전송할 수 없다. 활성 상태에서 새로 제출하거나 수정한 정확한 수정본만 서버 전용 RPC에서 별도로 승인한다. 승인 전에 호출이 중단되면 해당 작업은 미승인으로 남는다. 격리 SQL 29/29에서 이전 작업의 선점 불가와 회원의 승인 금지를 확인했다.

## 엔드포인트 검토

- `GET /api/internal/review-quality`는 32자 이상 서버 비밀값과 Bearer 헤더를 해시한 뒤 일정 시간 비교를 한다. 인증 실패 시 DB에 접근하기 전에 401을 돌려준다. 내부 오류 응답은 503과 `interrupted`로 제한된다. 응답은 no-store이며 작업 ID·본문·키·모델 원문을 반환하지 않는다. `processed`는 DB 상태 반영을 뜻하고, Gemini 점수 성공 여부는 DB 작업 상태에서 확인한다.
- Preview와 실제 텍스트 비활성 상태에서는 `disabled`를 반환한다. 서비스 역할만 실행 RPC를 호출할 수 있다. 관리자 재처리는 비공개 DB 함수에서 수행한다. 예약 호출자는 URL과 스케줄러 전용 토큰만 보유한다.
- 요청당 최대 한 작업을 가져온다. 전역 30초 간격과 트랜잭션 잠금, 유효한 임대 토큰이 중복 요청의 공급자 부하와 중복 저장을 제한한다. 이미 처리 중이거나 백오프 중이면 `idle`이 나올 수 있다. 이는 전체 작업이 0개라는 의미는 아니다. 호출자가 연결을 끊어도 실행 중인 요청이 즉시 멈춘다고 가정하지 않는다.
- cron-job.org의 응답 제한은 30초다. 현재 두 DB RPC 6.5초씩과 Gemini 20초의 합은 33초이며 함수 예산은 45초다. 실제 처리에서 예약 서비스가 시간 초과로 판단할 수 있다. 30초 미만 응답을 보장하도록 **DB 선점까지만 동기로 실행하고, 선점 성공은 202로 응답한 후 기존 임대를 `after()`에서 처리**하는 방식이 적합하다. 빈 큐는 200 idle을 유지하고, 선점 직후 함수가 종료될 경우 기존 임대 만료 복구를 사용한다. 수정 후 인위적 지연으로 확인한다.
- cron-job.org는 TLS 인증서를 검증하지 않는다고 명시한다. 이 구성은 채점 비활성화 상태에서 폐기 가능한 토큰으로 연결을 검증할 때만 권장한다. 운영 채점 워커에는 TLS 검증을 보장하는 예약 실행 서비스를 선택한다. 별도 서버 없이 Cloudflare Workers Cron의 무료 구성을 검토할 수 있다. 현재 저장소는 비공개이므로 GitHub Actions 표준 러너 사용량이 무료 할당량을 초과하지 않는다고 가정할 수 없다. [cron-job.org FAQ](https://cron-job.org/en/faq/) · [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [GitHub Actions 과금](https://docs.github.com/en/actions/concepts/billing-and-usage)

## 무료 예약 방식 선택

- **Vercel Hobby Cron을 향후 저빈도 복구로 선택한다.** 같은 프로젝트의 서버측 예약을 쓰면 별도 계정·토큰 공유가 필요 없다. 하루 1회와 시간 단위 정밀도(최대 약 59분 지연)라는 제약이 있고, 작업당 한 건을 처리하므로 짧은 복구 SLA나 대기열 폭증을 감당할 수 없다. 제출 후 `after()`가 정상 경로다. 예약 구성은 비활성 배포에 포함하지 않는다. [Vercel 예약 한도](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- GitHub Actions 30분 간격(`17,47 * * * *`)은 비공개 저장소에서 31일 기준 1,488회다. 표준 Linux 실행을 매회 1분으로 올림하면 최소 1,488분으로 Free의 월 2,000분 중 약 74%를 소모한다. 2분으로 올림되면 2,976분이며 다른 CI 사용량까지 합산된다. 정각을 피해도 실행 지연 또는 누락 가능성이 있다. 이번 출시에서는 채택하지 않는다. [GitHub 예약 이벤트](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [GitHub Actions 비용](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [Free 포함량](https://docs.github.com/en/get-started/learning-about-github/faq-about-changes-to-githubs-plans)

## 사용자 설정 절차

비활성 출시에는 예약 등록이 필요 없다. 아래는 연결 점검 또는 활성화 결정 이후에만 사용하는 절차다.

1. 채점 비활성화 빌드를 검증할 때, Vercel의 해당 환경에 비밀값 `CRON_SECRET`을 등록한다. 비밀번호 관리자에서 32바이트 이상 무작위 값을 생성해 64자리 hex 등으로 저장한다. 이 값은 다른 인증과 공유하지 않는다. Vercel 환경변수 변경은 새 배포에 적용된다.
2. 외부 예약 테스트 승인 후 cron-job.org에서 Create cronjob을 연다. URL은 `https://proof-ruddy.vercel.app/api/internal/review-quality`, 메서드는 `GET`, 본문은 비운다. 사용자 지정 헤더 이름은 `Authorization`, 값은 `Bearer <CRON_SECRET 값>`이다. 실제 토큰은 URL, Git, 채팅, 로그나 스크린샷에 올리지 않는다. Production에 이 라우트가 배포된 뒤에만 호출한다.
3. 연결 검증은 수동 Test run에서 `200 disabled`를 확인하고, 필요할 때만 5분 간격과 실패·자동 비활성화 알림을 켠다. 5분은 하루 288회, 1분은 하루 1,440회 요청이다. 낮은 빈도로 시작해 Vercel 함수 사용량과 큐 처리량을 확인한다. 응답 본문 저장 옵션이 보이면 끈다. 연결 검증 후 작업을 끄고 이 토큰을 폐기한다. [cron-job.org FAQ](https://cron-job.org/en/faq/) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)
4. 실제 회원 대상 기능을 개방하기 전에 Vercel Hobby 예약의 복구 주기와 처리량이 맞는지 확인하고 새 독립 토큰을 등록한다. Gemini 표준 유료 데이터 이용 조건을 확인해 Production의 키와 검증 모델을 등록한다. 통합 검증과 개방 승인이 끝날 때까지 전송 플래그를 끈다. [Gemini 데이터 조건](https://aistudio.google.com/docs/terms)

## 통합 확인 순서

| 범위 | 입력 및 기대 결과 |
| --- | --- |
| 운영의 전송 비활성화 빌드 | 헤더 누락·오류는 401, 유효 토큰은 200 disabled, Cache-Control은 no-store. 이 검사는 운영 DB와 Gemini에 접근하지 않는다. |
| 격리 DB와 가상 공급자 | 빈 큐는 idle. 두 요청의 동시 선점 시 한 번만 작업을 가져온다. 503/429에서 점수 없이 대기하고 (due) 이후 예약 워커가 회수한다. 401/403 및 잘못된 JSON에서 blocked를 확인한다. |
| 격리 DB의 중단 복구 | 선점 뒤 워커를 종료한다. 임대 만료 전에는 재선점하지 못하고 만료 후 새 토큰으로 처리한다. 이전 토큰 저장은 거부한다. 다섯 번째 실패 뒤 자동 호출이 멈추고 운영자만 재처리할 수 있어야 한다. |
| 유료 조건 확인 이후, 별도 승인 범위 | 지정 전용 계정과 IDEA에서 예약 실행부터 점수 영속성까지 검증한다. 일반 회원 대기열을 전송하면 안 되므로 운영 검증에는 지정 테스트 작업만 허용하는 경로를 먼저 마련한다. 빈 큐를 확인한다는 이유로 전체 전송 플래그를 켜지 않는다. |

## 중지와 롤백

1. 예약 장애나 반복 요청 시 예약 서비스를 일시 중지한다. 대기 작업은 DB에 남는다. 무단 호출이 의심되면 예약 토큰을 교체 또는 제거하고 변경값이 적용된 배포로 전환한 뒤 기존 토큰이 401인지 확인한다.
2. 예약 중지만으로는 제출 직후 `after()`까지 멈추지 않는다. 채점 전체를 멈추려면 `PROOF_QUALITY_ALLOW_LIVE_TEXT=0`을 적용한 배포나 직전 정상 앱으로 전환한다. 이미 시작된 공급자 요청을 취소했다고 간주하지 않는다. 필요하면 Gemini 키도 폐기한다. 기존 쓰기 유지보수 플래그는 이 GET 엔드포인트의 중지 수단이 아니다.
3. 승인된 배포 전에는 최신 main과 PR 검사 상태, 운영 migration 이력 확인 후 새 읽기 전용 백업을 만들고 실제 격리 복원을 통과시킨다. 승인 후 추가형 SQL을 원자 적용하고 이력·역할·기존 데이터 보존을 확인한다. 전송이 꺼진 앱을 배포한 후 401/disabled 및 기존 서비스 회귀부터 확인한다.
4. SQL 실행 중 오류이면 전체 트랜잭션 롤백을 확인한다. 커밋 후 앱 장애는 직전 배포를 복원하고 추가 테이블과 작업을 보존한다. 전체 DB 복원이나 테이블 삭제는 이후 정상 사용자 데이터에 영향을 주므로 자동 롤백으로 사용하지 않는다.
