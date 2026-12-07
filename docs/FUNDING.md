# FUNDING 신청 · 운영자 심사 · 발행 · 모의 후원

> **상태:** 2026-12-07 운영 적용·배포 검증 완료(PR #14, #15). 오래된 revision 충돌은 `PT409`(HTTP 409)로 응답한다.
> **정책 기준:** [`PROOF-POLICIES.md`](./PROOF-POLICIES.md) §1, §2.1, §8.1–8.3, §10, §14-4
> **모든 금액은 대학 과제용 Mock이다.** 카드번호·계좌 등 결제정보를 받지 않고, 결제 승인·송금·배송·정산을 하지 않는다.

## 범위

| 단계 | 구현 | 다음 단계로 남긴 것 |
|---|---|---|
| 신청 | 본인이 **공개 중인 IDEA**(샘플 제외)로 신청. 실행·제작 계획(100자+), 제작·리워드 제공 일정, 결과물 이해 자료 HTTPS 링크 1~5개, 작동 프로토타입 주장 시 증빙 링크, 모의 목표 금액, 모집 기간 7~60일, 최초 약속 리워드 제공일(모집 종료 7일 이후), 리워드 1~5개 | Storage 업로드형 자료 첨부 |
| 진입 조건 | **커뮤니티 검증 우수 배지·최소 평가 인원·AI 품질 점수를 요구하지 않는다.** 운영자 기본 심사만 필수 | — |
| 운영자 심사 | 승인 / 보완 요청 / 반려. 보완 요청·반려는 5자 이상 사유 필수. 본인 신청은 심사 불가. 모든 전이는 이력으로 보존 | 운영자 알림 센터, 처리 기한 알림 |
| 보완·재신청 | 심사 대기·보완 요청·승인(발행 전) 상태에서 수정 가능. 승인 후 수정하면 다시 심사 대기 | 발행 후 중요 변경의 재심사 |
| 철회 | 발행 전 신청자가 철회. 같은 IDEA로 새 신청 가능 | 모집 중 취소(운영자 취소 + 모의 환불) |
| 발행 | 승인된 신청을 창작자(또는 운영자)가 발행. 발행 시점부터 모집 기간 시작, 이후 계획·리워드 수정 불가 | — |
| 모의 후원 | 리워드 선택 또는 순수 응원 → 가상 결제수단(가상 카드/계좌이체/간편결제) → 확인 체크 → **예약**. 수량 한정 리워드는 행 잠금으로 초과 예약 차단. 자기 펀딩 후원 불가. 요청 식별자로 중복 제출 방지 | — |
| 후원 취소 | 모집 중 자유 취소 | 종료 후 All-or-Nothing 정산(성공/실패), 성공 후 7일 조건부 모의 환불, 30일 지연 환불 신청, 창작자 72시간 응답·운영자 판정·이의신청 |

종료 시각이 지난 펀딩은 `모집 종료 · 목표 달성/미달 (정산 준비 중)`으로만 표시한다. 성공·실패 확정, 예약 취소, MP 복구 등 정산은 **구현하지 않았고** Phase 4에서 다룬다. MP는 후원 결제수단으로 쓰지 않는다.

## 데이터 모델 (`20261207120000_funding_campaigns.sql`, additive)

- `proof_private.operators` — 운영자 권한. **어떤 클라이언트 역할도 읽기·쓰기 불가.** 가입·프로필 수정으로 얻을 수 없다.
- `public.is_proof_operator()` — 이메일 인증된 운영자 여부(security definer).
- `public.funding_campaigns` — 신청/캠페인. 상태: `submitted`, `changes_requested`, `rejected`, `approved`, `published`, `withdrawn`. IDEA당 열린 신청 1개(부분 unique index).
- `public.funding_rewards`, `public.funding_campaign_events`(이력, 운영자 ID 비노출·`actor_role`만 공개), `public.funding_pledges`(모의 예약).
- 모든 테이블: RLS enable + force, 클라이언트 쓰기 권한 없음. 쓰기는 `funding_submit`, `funding_withdraw`, `funding_review`, `funding_publish`, `funding_pledge`, `funding_cancel_pledge` 함수만 가능하며 각 함수가 인증·소유권·운영자 권한·상태·revision을 다시 검사한다.
- 읽기: 공개 캠페인은 누구나, 미발행 신청은 작성자와 운영자만. 후원 내역은 본인만. 금액 합계·후원자 수는 `funding_campaign_totals`로 집계값만 제공(후원자 명단 비공개).

서버 API(`/api/funding/**`)도 로그인·이메일 인증·운영자 여부를 먼저 검사한다. 버튼 숨김에만 의존하지 않는다.

## 운영자 권한 부여

운영 DB 소유자가 SQL Editor에서만 실행한다. 앱에는 부여 경로가 없다.

```sql
insert into proof_private.operators (user_id, note)
values ('<auth.users.id>', '펀딩 심사 운영자 지정 — 사유/요청자');
-- 회수
delete from proof_private.operators where user_id = '<auth.users.id>';
```

## 화면

| 경로 | 내용 |
|---|---|
| `/funding` | 발행된 DB 캠페인 목록. 마이그레이션 미적용 시 기존 "준비 중" 안내 유지 |
| `/funding/apply` | 신청서. IDEA 상세의 작성자 버튼 `리워드 펀딩 신청`에서 `?idea=`로 진입 |
| `/funding/[id]` | 상세·리워드·모의 주문서·내 후원·창작자 관리·운영자 심사 폼·이력 |
| `/funding/[id]/edit` | 보완·재제출 |
| `/admin/funding` | 운영자 심사 대기열(비운영자는 403 안내) |
| `/dashboard` → `펀딩 · 모의 후원` 탭 | 내 신청과 모의 후원 내역, 운영자면 심사 링크 |

개발 데모(`NEXT_PUBLIC_PROOF_DEMO=1`)의 기존 Mock 펀딩·localStorage 흐름은 변경하지 않았다.

## 검증 (2026-12-07)

| 항목 | 결과 |
|---|---|
| 격리 PostgreSQL 16.15에 기존 마이그레이션 11개 + 신규 1개 실제 적용 | 성공 (Supabase auth/storage/역할은 로컬 fixture) |
| `supabase/tests/funding_campaigns.test.sql` | **59/59 통과** — 배지 없는 신청, 소유·공개·샘플 검사, 자료·증빙·일정 검증, 직접 INSERT/UPDATE 차단, 미인증 차단, 미발행 비공개, 비운영자·본인 심사 차단, 보완 요청·재신청·승인·발행, revision 충돌, 운영자 ID 비노출, 익명 이력 차단, 철회·반려, 자기 후원 차단, 가격 불일치·실결제수단 거부, 중복 요청 멱등, 수량 마감, 타인 후원 취소 차단, 종료 후 후원·취소 차단 |
| 기존 pgTAP: community_validation 48, rewards 42, idea_rich_content 18 | 신규 마이그레이션 적용 후에도 전부 통과 |
| 기존 pgTAP: ideas_rls, idea_reviews_rls, review_quality | 신규 마이그레이션 **적용 전과 동일하게** 같은 지점에서 실패(Phase 2 이후 직접 쓰기 권한 회수로 이전 테스트가 맞지 않음). 이번 변경과 무관, 별도 정리 필요 |
| 수량 1개 리워드 동시 예약 2건 (실제 병렬 세션) | 1건 예약, 1건 `reward sold out` |
| 신청·후원 입력 검증 로직(Node 직접 실행) | 통과 |
| TypeScript | 의존성 설치 불가 환경이라 **외부 모듈을 stub 처리한 부분 검사만** 수행, 신규 파일 오류 0 |
| `npm run build`, `npm run lint`, `npm run typecheck`, Playwright | **미실행** — 클라우드 작업 환경에서 npm 레지스트리 접근이 차단됨. `tests/funding-campaigns.spec.ts`(API fixture 기반 전체 흐름)와 `public-content.spec.ts` 수정은 작성만 됨 |
| 실제 Supabase 운영/스테이징, 계정 A/B | **미수행** (승인 전 운영 DB 변경 금지) |

## 운영 적용 전 체크리스트 (승인 후)

1. 로컬에서 `npm ci && npm run typecheck && npm run lint && npm run build`, Playwright 공개·데모 회귀 + `tests/funding-campaigns.spec.ts`.
2. 최신 운영 백업을 격리 복원해 마이그레이션 적용, `supabase test db`로 `funding_campaigns.test.sql` 확인, 기존 레코드 보존 비교.
3. 승인 후 운영 DB에 마이그레이션 적용 → 운영자 1명 지정 → 전용 A/B + 운영자 계정으로 신청·보완·승인·발행·후원·취소 연결 테스트 → 테스트 데이터 정리.
4. main 병합·Production 배포는 별도 승인.
