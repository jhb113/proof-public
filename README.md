# Proof

Proof는 Supabase 계정과 공개 IDEA·평가 데이터를 사용하는 프로젝트 탐색 서비스입니다. 연결에는 Supabase 설정과 SQL 적용이 필요합니다.

GitHub 및 Vercel 공개 절차는 [DEPLOYMENT.md](./DEPLOYMENT.md)를 참고하세요. Node.js 24.x를 사용하며, 회원·IDEA DB 연결 환경변수와 절차는 [Supabase 설정 안내](docs/SUPABASE-SETUP.ko.md)를 참고하세요.

## 실행

```sh
npm install
npm run dev
```

http://localhost:3000 에서 확인합니다.

## 검증

```sh
npm run build
npm run lint
npm run typecheck
npm run test:e2e
```

E2E 테스트는 실행 중인 개발 서버(127.0.0.1:3000)와 로컬 Google Chrome을 사용합니다.

## 화면과 흐름

- `/`: 대표 프로젝트, 아이디어 탐색, 펀딩, 평가자 안내
- `/ideas`: 검색, 카테고리, 정렬, 좋아요
- `/ideas/new`: 아이디어 등록 후 상세 화면으로 이동
- `/ideas/[id]`: 평가 작성, Funding Score, Helpful, 펀딩 전환 신청
- `/funding`: 프로젝트 목록, 시제품 보유자의 직접 펀딩 신청
- `/funding/[id]`: 프로젝트/창작자 소개, 검증 근거, 리워드 선택과 체험 참여
- `/profile/[id]`: Reputation, 등급, 평가 수, Helpful, 주요 분야
- `/profile/me`: 현재 사용자의 평가 활동과 등급
- `/dashboard`: 등록한 아이디어, 평가, 참여한 펀딩, 신청 상태

## 구조

- `src/app`: Next.js App Router, 공통 스타일, 메타데이터
- `src/components/proof-app.tsx`: 화면 구성, 공통 카드, 로컬 Mock 상태와 상호작용
- `src/components/ui`: shadcn/ui Button, Dialog, Tabs, Progress
- `src/lib/mock.ts`: 아이디어 10개, 펀딩 4개, 평가자 3명
- `src/components/idea-detail.tsx`: IDEA 소개, 관심도, 평가 의견, 펀딩 자격 현황
- `src/lib/idea-validation.ts`: 네 가지 펀딩 자격 조건과 심층 평가 집계
- `public/images`: 로컬에 저장한 Unsplash 컨셉 이미지 (실제 시제품 사진이 아님)
- `tests/proof.spec.ts`: 실제 브라우저에서의 핵심 사용자 흐름과 모바일 가로 넘침 검사

## Mock 규칙

Funding Score = min(평가 수 / 100, 1) × 30 + 구매 의향 비율 × 0.4 + 필요성 긍정 비율 × 0.3.
비율과 점수는 소수점 둘째 자리까지 표시합니다. 구매 의향에는 ‘구매/사용할 생각 있음’만, 긍정 평가에는 ‘필요함’만 집계하며, 조건부·부정 응답은 분모에만 반영합니다.
Funding Score는 참고 점수입니다. 평가자 100명, 긍정 평가율 70%, 구매 의향 20%, 심층 평가 15건을 모두 충족하면 Community Validated 상태가 됩니다.
심층 평가 옵션을 선택하고 좋은 점과 개선할 점을 각각 50자 이상 작성하면 심층 평가 수에도 반영됩니다.
평가 제출 시 집계와 점수가 갱신됩니다. 사용자당 아이디어별 평가는 한 번만 가능합니다.

평가 작성은 체험용 Reputation 10점을 더하고, Helpful은 해당 평가자에게 5점을 더합니다.
등급 기준은 New 0–99, Bronze 100–499, Silver 500–1499, Gold 1500–2999, Expert 3000점 이상입니다.
프로필에는 등급 구간별 진행률과 다음 등급까지 필요한 REP를 표시합니다. Helpful은 평가마다 한 번 선택할 수 있고, 다시 누르면 취소됩니다. 수신자의 Helpful 횟수와 REP(+5/-5)가 IDEA 상세와 프로필에 함께 반영됩니다. 내 평가에는 Helpful을 누를 수 없습니다.
이는 실제 신뢰도 모델이 아닌 Mock 규칙입니다. 높은 등급의 보상은 준비 중 상태로 표시합니다.

활동은 브라우저 localStorage의 `proof-v1` 키에 저장됩니다. 다른 기기와 공유되지 않습니다.
이메일 Auth와 IDEA 서버 API·SQL/RLS를 추가했습니다. 실제 프로젝트 연결 전에는 사용할 수 없습니다. 결제·배송·심사·평가자 보상은 여전히 Mock입니다.
펀딩 참여는 실제 청구 없이 참여 내역과 집계 수치만 변경합니다.
프로젝트 신청은 대시보드의 검토 대기 상태로 표시됩니다.
새로 등록한 아이디어의 대표 이미지는 자동 지정됩니다.

## 이미지 출처

컨셉 이미지: Unsplash. 파일명은 원본 사진 ID입니다.
원본 주소 형식: `https://images.unsplash.com/<사진 ID>`.
프로젝트의 실제 제품을 촬영한 이미지가 아니라 사용 환경을 보여주는 예시 사진입니다.


## Investor Connect 확장

`/investors`와 `/investors/[id]`에서 검증된 프로젝트의 사업 정보와 커뮤니티 평가를 확인합니다. 검증된 IDEA에서는 리워드 펀딩 신청과 투자자 찾기를 각각 선택할 수 있습니다.
투자 관심 폼은 이름, 소속, 관심 규모, 메시지를 브라우저에만 저장합니다. `/dashboard`의 Investor Interest 탭에서 확인할 수 있으며 실제 전송·투자금 결제·지분 거래·계약 체결은 없습니다.
기존 `proof-v1` 기록에 투자 프로젝트 및 관심 메시지 배열을 추가하며 기존 평가, Helpful, Reputation 기록은 유지합니다. Reputation 규칙과 검증 기준도 기존 Mock 규칙을 유지합니다.
Funding은 지분이나 투자 수익을 제공하지 않는 리워드형 후원이며, 리워드 없는 순수 응원 후원도 가능합니다.

## Marketplace / SELL

Validated 프로젝트는 직접 제작(BUILD), 리워드 펀딩(FUNDING), Project Package 독점 양도(SELL) 경로를 선택할 수 있습니다. 기존 INVESTORS도 유지됩니다.

- `/marketplace`: 판매 목록. Best Offer / Buy Now / Timed Competitive Sale 샘플
- `/marketplace/new/[projectId]`: 판매 방식, 가격, 포함·제외 자산 설정
- `/marketplace/[id]`: 공개 사업 개요, 커뮤니티 검증, Transfer Package, 등록·버전 기록
- `/marketplace/[id]/offers`: 판매자 Offer 검토·수락·거절, Data Room 요청 승인
- `/marketplace/[id]/data-room`: 기본 잠금 및 승인된 구매자용 Mock 자료
- `/marketplace/[id]/transfer`: 거래 단계와 구매자 이전 체크리스트
- `/dashboard` → My Sales: 판매 현황, 접근 요청, Offer 및 거래 화면 연결

상단 Demo view의 Buyer / Seller로 역할을 바꿉니다. 모든 샘플 판매는 동일한 데모 판매자에게 속합니다. 수락한 샘플 Offer의 구매자로 전환하려면 거래 화면의 ‘구매자 확인 체험’을 사용합니다. 이 기능은 신원 인증이나 실제 접근 제어를 대신하지 않습니다. 실제 비공개 파일이나 개인정보를 넣지 마세요.

처음부터 판매 설정을 체험하려면 `/ideas/local-guide-kit`에서 ‘프로젝트 판매하기’를 선택합니다. 기존 세 판매 샘플과 함께 추가한 검증 IDEA이며 기존 IDEA 평가/Helpful/Reputation 규칙을 그대로 사용합니다. `/ideas/orbit-desk`와 `/ideas/fold-bottle`은 펀딩 진행 중이므로 일반 SELL이 차단됩니다. URL로 직접 판매 설정에 들어가도 상태 모델이 검증 조건과 펀딩 충돌을 재검사합니다.

Best Offer는 최고가 자동 낙찰이 아닙니다. 판매자가 조건과 실행 계획을 보고 하나를 선택하며 다른 대기 Offer는 거절됩니다. Timed 판매는 ‘Close Offer Period’로 Mock 기간을 종료한 뒤 수락할 수 있습니다. Buy Now는 고정가 구매 의사를 Offer(kind=BUY_NOW)로 저장해 판매자의 거래 준비 요청으로 표시하며 실제 결제 없이 검토를 기다립니다. 실제 Transaction은 판매자의 수락 시 생성됩니다.

`Offer Accepted → Contract Preparation → Payment Pending → Transfer In Progress → Buyer Confirmation → Completed`는 모두 Mock 상태입니다. 판매자가 Demo 상태를 진행하고, 선택된 구매자가 모든 포함 자산을 확인해야 SOLD가 됩니다. SOLD 상세는 보존되며 다시 독점 판매할 수 없습니다. 자산 이름/설명과 Data Room 미리보기는 샘플이며 실제 소스코드·도메인·권리가 이전되지는 않습니다.

### 모델과 결제 확장 위치

`src/lib/marketplace.ts`는 MarketplaceListing, TransferAsset, Offer, DataRoomRequest, Transaction, TransferChecklist와 순수 상태 전이를 정의합니다. 기존 `proof-v1` 저장 데이터에 `marketplace`를 추가하고 이전 평가·후원·투자 관심 기록은 유지합니다. `src/components/marketplace.tsx`는 입력·역할별 표시를 담당하며 저장은 기존 ProofApp을 사용합니다.

`src/lib/marketplace-payment.ts`의 MarketplacePaymentProvider는 향후 PG/안전결제·판매자 지급대행을 위한 타입 계약입니다. 아직 구현하거나 호출하지 않습니다. 실제 서비스에서는 서버의 검증된 결제 콜백으로 Payment Pending 이후 전이를 제어하고, 구매자 확인 후 provider의 지급·플랫폼 수수료 처리를 연결해야 합니다. Proof 자체 계좌나 Wallet에 구매 대금을 보관하는 모델은 없습니다. 서버 인증·권한, 실제 계약, 파일 이전 검증 역시 별도 구현 대상입니다.

Funding Score는 커뮤니티 반응의 참고 지표이며 프로젝트 가치나 투자 수익을 의미하지 않습니다. 등록 기록은 Proof 내 기록이며 세계 최초나 아이디어 독점권을 인증하지 않습니다.


## Supabase Auth / IDEA DB 1단계

- [처음 설정하는 순서와 실제 연결 테스트](docs/SUPABASE-SETUP.ko.md)
- [DB 구조·RLS·향후 로컬 데이터 이전 계획](docs/SUPABASE-DATABASE.md)
- `supabase/migrations/20261028000100_create_profiles_and_ideas.sql`: profiles/ideas와 최소 권한 정책
- `supabase/tests/ideas_rls.test.sql`: 실제 PostgreSQL에서 실행할 30개 pgTAP 검증
- `tests/connected-ideas.spec.ts`: 연결된 Supabase/서로 다른 실제 계정으로 실행할 RLS·서버 API 통합 검사 (미설정 시 skip)

`proof-v1`은 자동 이전·삭제하지 않습니다. 기존 Mock 기능은 로컬 개발 모드에서 기존 저장 방식을 유지합니다. 공개 서비스의 IDEA·평가·Helpful은 Supabase를 사용하며 검증 배지와 펀딩·판매 전환은 준비 중입니다. 비로그인·미연결 상태의 새 IDEA 작성은 허용하지 않습니다.

Next 16.3.5의 공식 Critical 보안 권고를 확인해 같은 16 버전 계열의 16.4.3으로 업데이트했으며 ESLint 설정 버전도 일치시켰습니다. 테스트의 서버 응답 fixture와 실제 Supabase 연결 검증은 구분합니다.
## 공개 콘텐츠와 로컬 데모

공개 화면은 Supabase IDEA와 평가 활동을 표시합니다. FUNDING, Marketplace, Investor Connect의 공개 목록은 DB 전환 전까지 준비 중입니다. 기존 브라우저 체험 기록은 그대로 보존됩니다.

이전 Mock 회귀 테스트는 로컬 개발 서버를 `NEXT_PUBLIC_PROOF_DEMO=1`로 시작한 뒤 테스트 프로세스에 `PROOF_TEST_DEMO=1`을 설정해 실행합니다. 이 모드의 서버에서는 Supabase 연결을 끄고, 인증·DB 응답이 필요한 테스트는 브라우저 fixture를 사용합니다. 프로덕션 빌드는 데모 플래그를 무시합니다.
