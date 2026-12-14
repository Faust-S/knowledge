#!/usr/bin/env bash
# Diagnostic-only execution of the existing D10 build, with private logs retained
# exclusively in RUNNER_TEMP until the enclosing workflow's always-run cleanup.
set -euo pipefail
script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
if [[ "$#" == 1 && "$1" == --self-test ]]; then
  scratch="$(mktemp -d)"
  trap 'rm -rf "$scratch"' EXIT
  mkdir -p "$scratch/bin" "$scratch/site" "$scratch/logs"
  cat > "$scratch/bin/npm" <<'MOCK'
#!/usr/bin/env bash
echo "D10_INSTRUCTION_STATIC_PAGES=97"
echo "private-sentinel"
exit "$D10_MOCK_EXIT"
MOCK
  chmod +x "$scratch/bin/npm"
  (
    cd "$scratch/site"
    export PATH="$scratch/bin:$PATH" RUNNER_TEMP="$scratch/logs" D10_MOCK_EXIT=7
    set +e
    bash "$script_dir/run_d10_guide_build.sh" > "$scratch/failure.out" 2>&1
    result=$?
    set -e
    test "$result" = 7
    grep -Fxq '::error::D10_T3_ONE_REPO_DIST=FAIL' "$scratch/failure.out"
    grep -Fxq 'D10_GUIDE_DIAG_INSTRUCTION_STATIC_PASS=1' "$scratch/failure.out"
    grep -Fxq 'D10_GUIDE_TRACE_EVENTS=0' "$scratch/failure.out"
    ! grep -Fq private-sentinel "$scratch/failure.out"
    export D10_MOCK_EXIT=0
    bash "$script_dir/run_d10_guide_build.sh" > "$scratch/success.out" 2>&1
    grep -Fxq 'D10_T3_LOOPBACK_DIST=PASS' "$scratch/success.out"
    ! grep -Fq private-sentinel "$scratch/success.out"
  )
  echo D10_GUIDE_BUILD_DRIVER_SELF_TEST=PASS
  exit 0
fi
test "$#" = 0
: "${RUNNER_TEMP:?RUNNER_TEMP required}"
umask 077
export D10_BUILD_TRACE_FILE="$RUNNER_TEMP/d10-t3-build-trace.log"
: > "$D10_BUILD_TRACE_FILE"
status=0
ARTBAZI_LOCAL_HTTPS_ORIGIN=https://127.0.0.1:4342 \
  NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require=$script_dir/trace_d10_build.cjs" \
  npm run build > "$RUNNER_TEMP/d10-t3-build.log" 2>&1 || status=$?
if [[ "$status" == 0 ]]; then
  echo D10_T3_LOOPBACK_DIST=PASS
else
  echo "::error::D10_T3_ONE_REPO_DIST=FAIL"
  python3 "$script_dir/diagnose_d10_guide_build.py" "$RUNNER_TEMP/d10-t3-build.log" ||
    echo D10_GUIDE_LOG_DIAG=FAIL
  python3 "$script_dir/report_d10_build_trace.py" "$D10_BUILD_TRACE_FILE" ||
    echo D10_GUIDE_TRACE_REPORT=FAIL
  python3 "$script_dir/report_d10_link_failures.py" "$RUNNER_TEMP/d10-t3-build.log" ||
    echo D10_LINK_DIAG=FAIL
  if test -f dist/index.html; then
    echo D10_GUIDE_DIAG_AFTER_FAILURE_DIST_INDEX=1
  else
    echo D10_GUIDE_DIAG_AFTER_FAILURE_DIST_INDEX=0
  fi
  if test -f dist/t3-offline-manifest.json; then
    echo D10_GUIDE_DIAG_AFTER_FAILURE_DIST_OFFLINE_MANIFEST=1
  else
    echo D10_GUIDE_DIAG_AFTER_FAILURE_DIST_OFFLINE_MANIFEST=0
  fi
fi
exit "$status"
