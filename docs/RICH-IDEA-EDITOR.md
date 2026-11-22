# IDEA 시각적 상세 편집기

## 데이터와 편집 흐름

- 기존 필수 구조 6개(제목·분야·한 줄 소개·문제·해결 방법·대상 사용자)를 유지한다. 자유 상세만 Tiptap 3.35.0으로 작성한다.
- 제목/소제목/본문, 굵게/기울임, 목록/인용/링크/표, 실행 취소/다시 실행을 지원한다. 이미지에는 독립 ID와 Storage 경로, alt, caption, 25~100% width, left/center/right alignment를 저장한다.
- 이미지 삽입 자리에 업로드 미리보기와 진행 상태를 표시한다. 실패 파일은 같은 위치에서 재시도한다. 선택한 이미지만 교체/삭제/이동하며 cover는 별도 상태다. cover에 같은 본문 이미지를 선택할 수 있고 cover를 바꿔도 본문은 변하지 않는다.
- 대표·본문을 합쳐 고유 파일 24개, 파일당 4MiB(JPEG/PNG/WebP), 합계 최대 96MiB를 지원한다. Vercel 서버리스 요청 크기를 고려해 단일 파일 상한을 유지한다. 본문 텍스트 80,000자·JSON 256KiB·재귀 깊이 12·노드 5,000개로 제한한다.
- `ideas.content`는 구조화 JSON, `cover_path`는 nullable Storage 경로다. `media_paths`는 현 본문/대표 참조를 포함하며 공개 파일 접근 RLS의 기준으로 유지한다. signed URL은 조회/미리보기용 메모리에만 사용하고 DB/브라우저 임시 저장에는 넣지 않는다.
- 과거 `details`·미디어는 삭제하거나 일괄 변환하지 않는다. 읽을 때 기존 표시를 유지하고 편집 진입 시 문단과 이미지 노드로 변환한다. 첫 legacy 파일은 cover, 나머지는 기존 순서의 본문 이미지다. 저장 시 `details`에도 8,000자 이내의 텍스트 호환 표현을 남긴다.
- 공개 상세와 작성 미리보기는 같은 React AST 렌더러/문서 스타일을 사용한다. raw HTML, script/iframe, 외부 이미지 src, 이벤트 속성, data/javascript 링크를 허용하지 않는다. 사용자 텍스트는 React로 이스케이프한다.

## 자동 임시 저장과 버전

`idea_editor_drafts`에 계정+작성 키별 원본 JSON과 6개 필드를 자동 저장한다. 초안은 미완성 필드도 저장 가능하며 공개 IDEA 행이나 `idea_versions`를 바꾸지 않는다. RLS/FORCE RLS와 API 인증으로 본인만 읽고 쓴다. 네트워크 실패 시 계정별 `proof-editor-v1:*` 브라우저 저장으로 대체하며 `proof-v1`을 덮어쓰지 않는다. 저장본을 복원할 때는 명시적으로 불러오며 다른 revision이면 경고한다.

IDEA 저장은 기존 `write_idea_v2`의 인증·작성자 잠금·expected_revision·idempotency·변경 사유를 유지한다. minor는 기존 current_version·평가·Helpful를 유지하고, major/fundamental은 기존처럼 심사 대기 스냅샷을 남긴다. 본문/대표 이미지도 before/after JSON에 포함된다. 이 작업은 운영자 버전 심사 기능 자체를 완성하지 않는다.

## 업로드 및 삭제 경계

업로드는 서버에서 인증·이메일 확인·same-origin·MIME/magic bytes·용량을 검사하고 UUID 신규 경로로 저장한다. 기존 객체를 덮어쓰거나 파일을 자동 삭제하지 않는다. 교체/삭제는 현재 문서 참조에서만 제거한다.

향후 정리는 **유예 후 후보 보고 → 모든 참조 재검사 → 별도 승인된 삭제** 순서다. 검사 범위는 현재 ideas의 media_paths/content/cover_path, idea_versions의 before/after(심사 대기 포함), 소프트 삭제 행과 7일 복구 기간, idea_editor_drafts, 향후 다른 콘텐츠의 참조다. 어떤 참조라도 남으면 삭제하지 않는다. 중단된 업로드 역시 즉시 삭제하지 않는다. 현재는 손실 방지를 우선해 자동 GC를 켜지 않는다.

## 단계적 적용과 복구

마이그레이션: `supabase/migrations/20261121141706_rich_idea_content.sql`.

1. 현재 Production main과 실제 DB 구조/계수 확인.
2. 전체 DB 일관 백업 `coverage/proof-operations/backups/20261122-111444` 생성. 동일 PostgreSQL 17.11의 no-network 로컬 환경에서 실제 복원 후 행/권한/RLS 비교 통과. 복원 DB `proof_restore_833175686a7b`는 후속 검사 기준으로 보존했다.
3. 원본 복원 DB를 보존하고 새 클론에 SQL 적용. 직접 RPC/RLS 18개 검사 통과. 운영용 원자 SQL(신규 이력 기록+7개 원본 테이블 지문 검사, SHA-256 `A0D68827C3479B31C08BAE06B8AC0571AB9AFF0FE556F90BF9505B14D9B1EADF`)도 별도 새 클론에서 통과.
4. additive SQL을 단일 트랜잭션으로 운영 DB에 적용했다. 기존 프로필·Auth·IDEA·샘플·평가·Helpful·버전 스냅샷 지문이 달라지면 예외와 전체 롤백하는 조건으로 커밋됐으며 migration 이력과 사후 권한을 확인했다. 기존 SQL 재실행이나 테이블 초기화는 하지 않았다.
5. PR #7 Preview에서 전용 A/B 계정으로 실제 Storage 업로드 4개, 초안/공개 접근, 계정 draft, 재로그인, 평가/Helpful, 이미지 한 장·cover 교체, current version/평가 유지, 공개 페이지 새로고침을 검증했다. 연결 테스트 2/2 통과 후 활성 테스트 IDEA/평가와 draft는 0건으로 정리했다.

SQL 실패는 트랜잭션 전체 롤백이다. 커밋 후 문제가 생기면 **컬럼/테이블/파일을 DROP하지 않고** 이전 정상 앱으로 되돌린다. nullable 컬럼과 확장된 제약은 구버전 입력을 허용한다. 새 리치 문서의 전체 내용은 JSON으로 보존되지만 구버전 앱은 텍스트/갤러리로만 표시하며 리치 문서 편집에 제약이 있을 수 있다. 데이터 보존과 기능 동등 롤백을 구분한다. DB 전체 복원은 후속 정상 사용자 쓰기를 잃을 수 있으므로 자동 복원하지 않는다.

## 검증 기록과 남은 범위

- 타입 검사·lint·build 통과. 격리 DB 마이그레이션 및 pgTAP 18/18 통과.
- UI fixture는 실제 Supabase 검증과 구분한다. 순서 저장·식별자가 없던 기존 이미지의 단일 교체·독립 cover·자동 임시 저장 복원·서식·모바일 크기/재시도를 포함해 전체 24개 통과, 연결 전용 1개 건너뜀이다.
- 실제 DB/Storage A/B 검사는 Vercel Preview `https://proof-git-codex-proof-rich-editor-jhb113.vercel.app`에서 2/2 통과했다. Preview 보호에는 만료되는 Vercel 공유 URL을 사용했으며 토큰을 코드·로그·문서에 저장하지 않았다.
- PR #7 main merge `367a52b`의 Vercel Production `dpl_A27HYgAoXF5k5NYpLYykuyvGcmn1`은 `https://proof-ruddy.vercel.app`에서 Ready다. 공개 Production에서 리치 편집기·Storage·draft RLS·평가 보존 연결 시나리오 1/1이 통과했고, 사후 활성 테스트 데이터 0건과 error/fatal runtime log 0건을 확인했다.
- 지원하지 않는 기능: 임의 HTML/임베드/영상 업로드, 실시간 공동 편집, 서버 이미지 재압축, 자동 파일 GC. 네트워크로 전송되지 못한 파일 자체는 새로고침 후 다시 선택해야 한다.
- 기본 SMTP/비밀번호 복구, 모든 결제·금전 보상은 이번 편집기와 분리해 기존 설정/Mock 동작을 유지한다.
