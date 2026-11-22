# 샘플 IDEA 체험 평가 활성화 (2026-11-22)

## 목적 및 정책
- 공식 샘플 10개도 로그인·이메일 인증을 완료한 다른 사용자가 평가할 수 있다.
- 작성자 본인의 평가, 동일 IDEA 중복 평가, 비공개/삭제 IDEA 평가, 평가 수정·삭제 제한과 Helpful 권한은 기존대로 유지한다.
- 샘플 IDEA는 **체험용**이며 실제 창작자 검증 실적이나 REP·MP 보상을 생성하지 않는다.
- 샘플 상세에서는 평가와 Helpful을 표시하지만 `my_review_activity()`가 샘플 평가를 제외하므로 현재 계정 활동·Helpful 기반 REP 요약에 샘플 기록이 섞이지 않는다. 추후 REP·MP 원장/AI 품질 시스템을 구현할 때에도 `idea_samples` 분류를 기준으로 제외해야 한다.
- 샘플 평가수/의향 등의 화면 내 수치는 체험 통계이며 정식 검증 배지·FUNDING 승인에 사용하면 안 된다.

## 적용
- Supabase migration `20261122132620_enable_sample_practice_reviews.sql`: 샘플 10건의 `allow_reviews`를 true로 전환하고 `my_review_activity()`에서 샘플 평가를 제외한다.
- 기존 `/api/ideas/[id]/reviews`의 작성자/로그인/중복·공개 여부 검사와 DB `enforce_review_lifecycle`을 유지한다.
- `IdeaDetail`에서 샘플 체험 평가·보상 제외를 명시한다.
- UI fixture 테스트는 샘플에 평가 버튼이 활성화되고 체험 안내가 보이는지 확인한다.

## 운영 검증
- 적용 전: 샘플 10개 전부 `allow_reviews=false`, 활성 샘플 리뷰 0건.
- 적용 후 SQL migration 성공. 마이그레이션 이력 조회에서 신규 버전 확인.
- 운영 기존 회원·IDEA/리뷰·Helpful를 삭제/수정하지 않는다.
- 계정 A/B 실제 샘플 평가 작성→조회→삭제 E2E는 완료되지 않았다. 개인 평가가 남지 않는 전용 테스트 계정으로만 수행할 것.
- SQL 롤백은 평가가 누적된 이후 쉽게 수행하면 안 된다. 장애 시 UI/기능을 이전 배포로 되돌리고 샘플 데이터 보존부터 점검한다.
