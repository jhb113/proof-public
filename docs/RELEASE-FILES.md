# Proof 배포 검토 파일 목록

기준 커밋은 78871de입니다.

## 기존 파일 수정

- .gitignore
- AGENTS.md
- DEPLOYMENT.md
- README.md
- package-lock.json
- package.json
- playwright.config.ts
- src/app/layout.tsx
- src/components/idea-detail.tsx
- src/components/proof-app.tsx
- src/lib/evaluation-metrics.ts
- tests/proof.spec.ts

## 새 파일

- .env.example
- docs/IMPLEMENTATION-STATUS.md
- docs/PROOF-POLICIES.md
- docs/RELEASE-FILES.md
- docs/SUPABASE-DATABASE.md
- docs/SUPABASE-SETUP.ko.md
- src/app/api/auth/activity/route.ts
- src/app/api/auth/login/route.ts
- src/app/api/auth/logout/route.ts
- src/app/api/auth/session/route.ts
- src/app/api/auth/signup/route.ts
- src/app/api/ideas/[id]/reviews/route.ts
- src/app/api/ideas/[id]/route.ts
- src/app/api/ideas/route.ts
- src/app/auth/callback/route.ts
- src/app/auth/confirm/route.ts
- src/app/auth/login/page.tsx
- src/app/auth/signup/page.tsx
- src/app/ideas/[id]/edit/page.tsx
- src/components/auth-panel.tsx
- src/components/backend.css
- src/components/database-idea-form.tsx
- src/components/idea-backend-provider.tsx
- src/lib/ideas/adapter.ts
- src/lib/ideas/reviews.ts
- src/lib/ideas/types.ts
- src/lib/server/http.ts
- src/lib/supabase/database.types.ts
- src/lib/supabase/server.ts
- src/proxy.ts
- supabase/migrations/20261028000100_create_profiles_and_ideas.sql
- supabase/migrations/20261114000100_idea_reviews.sql
- supabase/tests/idea_reviews_rls.test.sql
- supabase/tests/ideas_rls.test.sql
- tests/connected-ideas.spec.ts
- tests/database-reviews.spec.ts
- tests/helpers/backend-fixture.ts
- tests/idea-backend.spec.ts
