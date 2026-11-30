#!/usr/bin/env bash
set -euo pipefail
cd "$GITHUB_WORKSPACE"
test "$(git -C site rev-parse HEAD)" = '2cbc4382aa6d41c7622d7a949644a2fb131d3d8a'
test "$(git -C site rev-parse HEAD^{tree})" = 'a6d0463a2d8a282d71964a54a5f91cb02784e850'
export CI=true
export PUPPETEER_SKIP_DOWNLOAD=1
export NODE_OPTIONS="--max-old-space-size=6144"
gate() {
  local name="$1"
  shift
  local log="$RUNNER_TEMP/d08-public-$name.log"
  local status=0
  (cd site && "$@") >"$log" 2>&1 || status=$?
  python "$GITHUB_WORKSPACE/tools/ci/d08-marketops-failure-summary.py" "$log" "$name" "$status" || return 1
  return "$status"
}
gate PUBLIC_INSTALL npm ci --no-audit --no-fund
gate PUBLIC_LOCK npm run check:npm-lock
gate PUBLIC_UI npm run check:public-ui
gate PUBLIC_TYPES npm run check:types
gate PUBLIC_LINT npm run lint
gate PUBLIC_ADAPTERS npm run test:d08:adapters
gate PUBLIC_RETENTION npm run test:d08:t3:retention
gate PUBLIC_PRERENDER_UNIT npm run test:d08:prerender
chrome="$(command -v google-chrome || command -v chromium || true)"
if test -z "$chrome"; then
  gate PUBLIC_CHROME_INSTALL node node_modules/puppeteer/lib/cjs/puppeteer/node/cli.js browsers install chrome
  chrome="$(find "$HOME/.cache/puppeteer" -type f -name chrome -print -quit)"
fi
test -x "$chrome"
export PUPPETEER_EXECUTABLE_PATH="$chrome"
# Exercise the interactive frontend for T3, without a substitute Host or Kernel.
gate PUBLIC_STATIC env VITE_D08_T3=1 npm run build:static
gate PUBLIC_CLEANLINESS node scripts/audit-public-release.mjs dist
python "$GITHUB_WORKSPACE/tools/ci/d08-marketops-public-metrics.py" "$RUNNER_TEMP/d08-public-PUBLIC_STATIC.log"
echo D08_FRONTEND_ONLY=PASS
echo D08_PRODUCT_ACCEPTED=false
