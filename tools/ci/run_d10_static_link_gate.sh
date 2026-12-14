#!/usr/bin/env bash
# Run the native static build and native link check on its still-present dist.
# All raw logs remain private. The original release checks are not weakened.
set -euo pipefail
script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"

if [[ "$#" == 1 && "$1" == --self-test ]]; then
  scratch="$(mktemp -d)"
  trap 'rm -rf "$scratch"' EXIT
  mkdir -p "$scratch/bin" "$scratch/site" "$scratch/logs"
  cat > "$scratch/bin/npm" <<'MOCK'
#!/usr/bin/env bash
set -eu
test "$1" = run
case "$2" in
  build:static)
    mkdir -p dist/instructions/private-sentinel
    printf '%s\n' '<a href="/workspace/">a</a>' > dist/instructions/private-sentinel/index.html
    echo D10_INSTRUCTION_STATIC_PAGES=97
    echo private-sentinel
    exit "$D10_MOCK_STATIC_EXIT"
    ;;
  check:links)
    echo '[check:links] inspecting 1 HTML files...'
    if [[ "$D10_MOCK_LINK_EXIT" != 0 ]]; then
      echo '[links:fail] broken: /workspace/ (1 occurrences on 1 pages: /instructions/private-sentinel: label)' >&2
      echo '[check:links] broken internal links: 1 occurrences, 1 source/target pairs (1 unique targets)'
    fi
    exit "$D10_MOCK_LINK_EXIT"
    ;;
  *) exit 99 ;;
esac
MOCK
  chmod +x "$scratch/bin/npm"
  (
    cd "$scratch/site"
    export PATH="$scratch/bin:$PATH" RUNNER_TEMP="$scratch/logs"
    export D10_MOCK_STATIC_EXIT=7 D10_MOCK_LINK_EXIT=1
    result=0
    bash "$script_dir/run_d10_static_link_gate.sh" > "$scratch/failure.out" 2>&1 || result=$?
    test "$result" = 7
    grep -Fxq 'D10_STATIC_BUILD_EXIT=7' "$scratch/failure.out"
    grep -Fxq 'D10_DIRECT_LINK_EXIT=1' "$scratch/failure.out"
    grep -Fxq 'D10_LINK_DIAG_BROKEN_UNIQUE=1' "$scratch/failure.out"
    grep -Fxq 'D10_STATIC_LINK_HOST_DOCUMENT_MISSING_UNIQUE=1' "$scratch/failure.out"
    test -f dist/instructions/private-sentinel/index.html
    ! grep -Fq private-sentinel "$scratch/failure.out"
    export D10_MOCK_STATIC_EXIT=0 D10_MOCK_LINK_EXIT=4
    result=0
    bash "$script_dir/run_d10_static_link_gate.sh" > "$scratch/link-failure.out" 2>&1 || result=$?
    test "$result" = 4
    grep -Fxq 'D10_DIRECT_LINK_EXIT=4' "$scratch/link-failure.out"
    export D10_MOCK_LINK_EXIT=0
    bash "$script_dir/run_d10_static_link_gate.sh" > "$scratch/success.out" 2>&1
    grep -Fxq 'D10_STATIC_LINK_GATE=PASS' "$scratch/success.out"
    test ! -e dist
    ! grep -Fq private-sentinel "$scratch/success.out"
  )
  echo D10_STATIC_LINK_DRIVER_SELF_TEST=PASS
  exit 0
fi

test "$#" = 0
: "${RUNNER_TEMP:?RUNNER_TEMP required}"
umask 077
export ARTBAZI_LOCAL_HTTPS_ORIGIN=https://127.0.0.1:4342
static_log="$RUNNER_TEMP/d10-t3-static-native.log"
links_log="$RUNNER_TEMP/d10-t3-links-direct.log"
static_status=0
npm run build:static > "$static_log" 2>&1 || static_status=$?
echo "D10_STATIC_BUILD_EXIT=$static_status"
python3 "$script_dir/report_d10_link_failures.py" "$static_log" |
  sed 's/^D10_LINK_DIAG_/D10_STATIC_LOG_LINK_DIAG_/' || echo D10_STATIC_LOG_LINK_REPORT=FAIL

# The release wrapper normally rolls back dist on failure. This independent
# native static build keeps the intermediate tree long enough to inspect it.
if [[ -d dist ]]; then
  python3 "$script_dir/audit_d10_static_link_targets.py" dist || echo D10_STATIC_LINK_INVENTORY=FAIL
  links_status=0
  npm run check:links > "$links_log" 2>&1 || links_status=$?
  echo "D10_DIRECT_LINK_EXIT=$links_status"
  python3 "$script_dir/report_d10_link_failures.py" "$links_log" || echo D10_DIRECT_LINK_REPORT=FAIL
  python3 "$script_dir/diagnose_d10_guide_build.py" "$links_log" |
    sed 's/^D10_GUIDE_DIAG_/D10_DIRECT_LINK_DIAG_/' || echo D10_DIRECT_LINK_LOG_REPORT=FAIL
else
  echo D10_STATIC_LINK_ROOT_PRESENT=0
  echo D10_DIRECT_LINK=NOT_RUN
  links_status=1
fi
if [[ "$static_status" != 0 ]]; then
  echo D10_STATIC_LINK_GATE=FAIL
  exit "$static_status"
fi
if [[ "$links_status" != 0 ]]; then
  echo D10_STATIC_LINK_GATE=FAIL
  exit "$links_status"
fi
# A successful isolated probe is not a product release. Rebuild from a
# fresh dist using the unchanged original platform assembly command.
rm -rf -- dist
echo D10_STATIC_LINK_GATE=PASS
