# Proof 공개 준비 및 배포 절차

## 검증 범위

UI와 기능 코드는 변경하지 않았습니다. Next.js App Router를 사용하는 표준 npm 프로젝트이며, Vercel이 Next.js 프리셋으로 자동 감지할 수 있습니다. 별도의 `vercel.json`, static export, Output Directory 변경은 필요하지 않습니다.

Node.js는 로컬 검증 환경과 맞춘 24.x를 `package.json`의 `engines`에 명시했습니다. Vercel에서도 Node.js 24.x를 사용합니다. `package-lock.json`을 커밋하여 의존성을 재현합니다.

실제 GitHub push 및 Vercel 배포는 수행하지 않았습니다. 로컬 검증이 성공해도 최종 배포 성공은 Vercel 빌드 로그와 공개 URL에서 확인해야 합니다.

## 비밀정보와 Git

- 현재 앱에 필수 환경변수, API 키, 실제 DB 또는 결제 연결은 없습니다.
- `.env*`, `.npmrc`, 개인키 파일, `.vercel/`, `.omx/`, 로그, `node_modules/`, `.next/`, 테스트 결과 및 로컬 임시 폴더는 Git에서 제외합니다.
- 배포 준비 시점에 기존 커밋·추적 파일·원격 연결이 없음을 확인했고, 추가 대상 텍스트 파일의 대표적인 키·토큰·개인키 패턴 검사에서 일치 항목은 발견되지 않았습니다. 패턴 검사는 모든 종류의 비밀정보 부재를 보장하지 않으므로 커밋 전 staged diff를 확인하세요.
- `.gitignore`는 이미 추적 중인 파일을 자동으로 제거하지 않습니다. 앞으로 비밀정보가 커밋되면 파일 삭제만으로 해결되지 않으며 키 폐기·재발급이 필요합니다.
- 향후 서버용 비밀정보가 필요하면 Vercel의 Environment Variables에 입력합니다. 브라우저에 노출되는 `NEXT_PUBLIC_` 변수에는 비밀키를 넣지 마세요.

## 1. GitHub에 빈 저장소 생성

GitHub에서 `proof` 저장소를 만듭니다. README, .gitignore, License 자동 생성 옵션은 선택하지 않습니다. 저장소는 Private으로 만들어도 Vercel의 웹사이트를 공개할 수 있습니다.

현재 프로젝트 폴더의 PowerShell에서 다음 순서로 실행합니다. `YOUR_GITHUB_USERNAME`은 본인의 GitHub 사용자명으로 바꿉니다.

```powershell
npm run build
npm run lint
npm run typecheck
git add .
git diff --cached --stat
git diff --cached
git commit -m "Prepare Proof prototype for deployment"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/proof.git
git push -u origin main
```

커밋 작성자 설정 오류가 나오면 이 저장소에만 `git config user.name "본인 이름"`과 `git config user.email "본인 GitHub 이메일"`을 설정한 뒤 커밋부터 다시 실행합니다. GitHub 인증 요청이 나오면 로그인합니다.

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
| Environment Variables | 현재는 추가할 값 없음 |
| Production Branch | `main` |

3. **Deploy**를 눌러 빌드를 시작합니다. `Ready` 상태가 되면 Production 도메인을 엽니다.
4. Deployment Protection 설정을 확인합니다. 외부 공유할 Production 도메인을 비로그인 시크릿 창에서 열어 접근 가능한지 확인합니다. Preview URL 보호는 그대로 둘 수 있습니다.

## 3. 공개 후 확인

- 홈, IDEA 목록/상세, 평가자 프로필, FUNDING 상세를 열고 상세 주소에서 새로고침합니다.
- 아이디어 평가와 체험 펀딩을 제출한 뒤 대시보드 집계를 확인합니다.
- 모바일에서 평가 Dialog와 Helpful 버튼을 확인합니다.
- 기존 로컬 브라우저의 활동 데이터는 새 Vercel 도메인으로 이전되지 않습니다. 활동은 각 방문자의 브라우저 localStorage에만 저장되므로 다른 사람과 공유되지 않습니다. 실제 결제나 회원 인증도 없습니다.

## 공식 참고 자료

- [Vercel Node.js 버전](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- [Vercel 빌드 설정](https://vercel.com/docs/builds/configure-a-build)
- [Vercel GitHub 연동](https://vercel.com/docs/git/vercel-for-github)
- [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
- [GitHub 로컬 코드 업로드](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
