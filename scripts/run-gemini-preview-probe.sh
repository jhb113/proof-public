#!/bin/sh
set -eu
test "${VERCEL_ENV:-}" = preview
test "${VERCEL_GIT_COMMIT_REF:-}" = codex/proof-gemini-probe
test -z "${PROOF_QUALITY_SUPABASE_SECRET:-}"
PROOF_QUALITY_GEMINI_MODEL=gemini-3.1-flash-lite PROOF_RUN_GEMINI_PROBE=1 ./node_modules/.bin/playwright test tests/gemini-quality.spec.ts --workers=1
npm run build
