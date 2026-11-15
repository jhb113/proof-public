# Proof 공개 준비 및 배포 절차

## 검증 범위

UI와 기능 코드는 변경하지 않았습니다. Next.js App Router를 사용하는 표준 npm 프로젝트이며, Vercel이 Next.js 프리셋으로 자동 감지할 수 있습니다. 별도의 `vercel.json`, static export, Output Directory 변경은 필요하지 않습니다.

Node.js는 로컬 검증 환경과 맞춘 24.x를 `package.json`의 `engines`에 명시했습니다. Vercel에서도 Node.js 24.x를 사용합니다. `package-lock.json`을 커밋하여 의존성을 재현합니다.

실제 GitHub push 및 Vercel 배포는 수행하지 않았습니다. 로컬 검증이 성공해도 최종 배포 성공은 Vercel 빌드 로그와 공개 URL에서 확인해야 합니다.

## 비밀정보와 Git

- 실제 회원과 IDEA를 제공하려면 Supabase URL과 publishable key, 이메일 확인 링크의 기준 URL을 설정합니다. [Supabase 설정 안내](docs/SUPABASE-SETUP.ko.md)를 따르세요.
- `.env*`, `.npmrc`, 개인키 파일, `.vercel/`, `.omx/`, 로그, `node_modules/`, `.next/`, 테스트 결과 및 로컬 임시 폴더는 Git에서 제외합니다.
- 배포 준비 시점에 기존 커밋·추적 파일·원격 연결이 없음을 확인했고, 추가 대상 텍스트 파일의 대표적인 키·토큰·개인키 패턴 검사에서 일치 항목은 발견되지 않았습니다. 패턴 검사는 모든 종류의 비밀정보 부재를 보장하지 않으므로 커밋 전 staged diff를 확인하세요.
- `.gitignore`는 이미 추적 중인 파일을 자동으로 제거하지 않습니다. 앞으로 비밀정보가 커밋되면 파일 삭제만으로 해결되지 않으며 키 폐기·재발급이 필요합니다.
- 향후 서버용 비밀정보가 필요하면 Vercel의 Environment Variables에 입력합니다. 브라우저에 노출되는 `NEXT_PUBLIC_` 변수에는 비밀키를 넣지 마세요.

## 1. 기존 GitHub 저장소에 검토 브랜치 준비

원격 저장소는 `jhb113/proof`입니다. 검토를 시작할 때 현재 변경이 들어 있는 작업 트리에서 아래 순서로 진행합니다. `main`에 병합하면 Vercel의 Production 자동 배포가 시작될 수 있습니다.

```powershell
git fetch origin
git status --short --branch
git log --left-right --oneline HEAD...origin/main
git switch -c codex/proof-supabase-release
git add -- .gitignore .env.example DEPLOYMENT.md README.md package.json package-lock.json playwright.config.ts src supabase tests docs
git diff --cached --check
git diff --cached --name-status
git diff --cached --stat
```

원격에 새 커밋이 있으면 먼저 변경 내용을 대조합니다. 스테이징 결과와 `git diff --cached`를 검토한 뒤 커밋하고 검토 브랜치만 push합니다. `AGENTS.md`의 생성된 헤더 변경은 별도로 검토합니다.

```powershell
git commit -m "Add Supabase auth and shared idea evaluations"
git push -u origin codex/proof-supabase-release
```

검토 브랜치에서 `main` 대상 PR을 열고 Preview 검증 결과를 확인한 뒤 병합합니다.

## 2. Vercel에서 가져오기

1. Vercel에 로그인하고 **Add New → Project → Import Git Repository**에서 GitHub의 `proof` 저장소를 선택합니다.
2. 다음 설정을 확인합니다.

| 항목 | 값 |
| --- | --- |
| Framework Preset | Next.js |
| Root Directory | 저장소 루트 `./` (`proof-app` 폴더가 아님) |
| Node.js Version | 24.x |
| Install Command | 기본 자동 감지 또는 `npm ci` |
| Build Command | `npm run build` |
| Output Directory | Next.js 기본값, Override 끔 |
| Environment Variables | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` |
| Production Branch | `main` |

3. 기존 프로젝트라면 Settings에서 연결된 Git 저장소와 Production 환경의 브랜치 추적 설정을 확인합니다. 새 프로젝트라면 최초 배포의 대상 브랜치와 환경을 확인합니다. Preview용 환경변수는 Production과 별도로 설정합니다.
4. Deployment Protection 설정을 확인합니다. 외부 공유할 Production 도메인을 비로그인 시크릿 창에서 열어 접근 가능한지 확인합니다. Preview URL 보호는 그대로 둘 수 있습니다.

## 3. Preview 및 공개 후 확인

- 홈, IDEA 목록/상세, 평가자 프로필, FUNDING 상세를 열고 상세 주소에서 새로고침합니다.
- 아이디어 평가와 체험 펀딩을 제출한 뒤 대시보드 집계를 확인합니다.
- 모바일에서 평가 Dialog와 Helpful 버튼을 확인합니다.
- Supabase에 [IDEA 마이그레이션](supabase/migrations/20261028000100_create_profiles_and_ideas.sql)과 [평가 마이그레이션](supabase/migrations/20261114000100_idea_reviews.sql)을 순서대로 적용하고, 이메일 확인 링크와 리다이렉트에 Production 도메인을 등록합니다.
- 공개 URL에서 다른 두 계정으로 로그인해 IDEA 등록·수정·평가·Helpful을 확인합니다. 기존 데모 활동과 펀딩 후원은 브라우저 저장소에 유지됩니다.
- 별도 브라우저에서 계정 A/B로 이메일 가입과 확인 링크를 검증합니다. 링크는 테스트하려는 배포 주소의 `/auth/confirm` 또는 `/auth/callback`으로 돌아와야 합니다. 환경별 사이트 URL과 Supabase의 허용 리다이렉트 주소를 일치시킵니다.
- A로 테스트 IDEA를 초안 저장합니다. B와 비로그인 브라우저에서 주소로 직접 접근해도 초안이 보이지 않아야 합니다. A가 공개하면 두 브라우저에서 조회되고, B의 수정·삭제 요청은 거부돼야 합니다.
- B로 평가를 제출합니다. 새로고침 후 유지되고 중복 제출과 자기 평가 Helpful은 거부돼야 합니다. A도 자기 IDEA에는 평가할 수 없어야 합니다.
- A로 B의 평가에 Helpful을 누릅니다. B가 새로고침했을 때 Helpful 1건과 현재 구현의 활동 집계가 반영되는지 확인합니다. 현행 REP는 확정 정책과 차이가 있으므로 별도로 기록합니다.
- 테스트가 끝나면 해당 시나리오에서 생성한 테스트 IDEA만 정리합니다. 사용자 계정과 기존 IDEA는 유지합니다. 펀딩과 결제는 Mock 화면에서 확인합니다.

## 공식 참고 자료

- [Vercel Node.js 버전](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- [Vercel 빌드 설정](https://vercel.com/docs/builds/configure-a-build)
- [Vercel GitHub 연동](https://vercel.com/docs/git/vercel-for-github)
- [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
- [GitHub 로컬 코드 업로드](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
