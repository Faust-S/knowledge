#!/usr/bin/env bash
set -euo pipefail
umask 077
lane="$1"
root="$RUNNER_TEMP/d10-browser-private"
mkdir -p "$root"
export TMPDIR="$root/tmp"
mkdir -p "$TMPDIR"
export ARTBAZI_BROWSER_EVIDENCE="$root/page-sweep"
export CHROME_BIN="$(command -v google-chrome || command -v google-chrome-stable || command -v chromium)"
test -x "$CHROME_BIN"
export PUPPETEER_EXECUTABLE_PATH="$CHROME_BIN"
export D10_T3_PRODUCT_HTTPS=1
command -v openssl >/dev/null
failed=0
journey() {
  local script="$1" marker="$2" code=0 log="$root/$1.log"
  echo "D10_BROWSER_BEGIN=$script"
  timeout --signal=TERM --kill-after=30s 8m node --experimental-strip-types "scripts/tests/$script.mjs" >"$log" 2>&1 || code=$?
  grep -E '^D10_[A-Z0-9_]{1,100}=(PASS|FAIL|NOT_RUN|[0-9]+)( steps=[0-9]+)?$|^D10_[A-Z0-9_]{1,70}_(FAILED_PHASE|ERROR_CLASS|CONTROL_PHASE)=[A-Za-z0-9_-]{1,60}$|^D10_[A-Z0-9_]{1,70}_(FAILED_LINE|ERROR_LINE)=[0-9]+:[0-9]+$' "$log" | tail -80 || true
  if [ "$code" -eq 0 ] && grep -Eq "^$marker=PASS( steps=[0-9]+)?$" "$log"; then
    echo "D10_BROWSER_JOURNEY=$script:PASS"
  else
    echo "D10_BROWSER_JOURNEY=$script:FAIL:$code"
    python3 - "$log" "$script" <<'PY'
import re,sys
s=open(sys.argv[1],encoding='utf-8',errors='replace').read()
for key in ['AssertionError','TimeoutError','TypeError','ReferenceError','SyntaxError','ProtocolError','ERR_MODULE_NOT_FOUND','EADDRINUSE']:
    if re.search(r'\b'+key+r'\b',s): print('D10_BROWSER_DIAGNOSTIC_CLASS='+key)
m=re.search(re.escape(sys.argv[2])+r'\.mjs:(\d+):(\d+)',s)
if m: print('D10_BROWSER_DIAGNOSTIC_LINE='+':'.join(m.groups()))
PY
    failed=1
  fi
}
case "$lane" in
 original-exchange)
  journey d10-t3-original-browser D10_T3_BROWSER_REGRESSION
  journey d10-public-kernel-transfer-browser D10_PUBLIC_KERNEL_END_TO_END
  journey d10-multifamily-iwxa-browser D10_MULTI_FAMILY_IWXA_END_TO_END
  journey d10-case010-real-cold-host-browser D10_COLD_ORIGINAL_T3_HOST_END_TO_END
  journey d10-materials-browser D10_MATERIALS_BROWSER
  journey d10-home-widgets-browser D10_HOME_BROWSER_REGRESSION
  ;;
 commercial-native)
  journey d10-case008-promotion-kernel-browser D10_CASE008_KERNEL_PANEL
  journey d10-case009-pipeline-kernel-browser D10_CASE009_KERNEL_PANEL
  journey d10-case010-quotes-kernel-browser D10_CASE010_KERNEL_PANEL
  journey d10-commercial-review-browser-smoke D10_REVOPS_REAL_HOST_FORGED_TEMPLATE_REJECTED
  journey d10-revops-action-kernel-browser D10_REVOPS_LIVE_END_TO_END
  journey d10-inquiry-import-browser D10_INQUIRY_IMPORT_BROWSER_REGRESSION
  ;;
 public-journeys)
  journey d10-case004-browser-smoke D10_TARGETED_BROWSER_GATES
  journey d10-case005-browser-smoke D10_CASE005_BROWSER_TARGETED
  journey d10-case006-browser-smoke D10_CASE006_BROWSER_TARGETED
  journey d10-case007-browser-smoke D10_CASE007_BROWSER_TARGETED
  journey d10-case008-browser-smoke D10_CASE008_BROWSER_TARGETED
  journey d10-case009-browser-smoke D10_CASE009_BROWSER_TARGETED
  journey d10-case010-browser-smoke D10_CASE010_BROWSER_TARGETED
  journey d10-public-23-journey-browser D10_PUBLIC_JOURNEY_23_OF_23
  ;;
 page-sweep)
  unset D10_BROWSER_WIDTHS
  log="$root/page-sweep.log"
  code=0
  timeout --signal=TERM --kill-after=30s 100m npm run check:product-browser >"$log" 2>&1 || code=$?
  grep -E '^D10_PAGE_SWEEP_(EXPECTED|CHECKS|FINDINGS)=[0-9]+$|^D10_PAGE_SWEEP_FINDING=(320|390|768|1024|1440):[0-9]+:[A-Z0-9_]+:[0-9]+$' "$log" | tail -200 || true
  if [ "$code" -ne 0 ] || ! grep -qx D10_PAGE_SWEEP_FINDINGS=0 "$log"; then
    echo "D10_PAGE_SWEEP_EXIT=$code"; failed=1
  fi
  ;;
 *) exit 2 ;;
esac
if [ "$failed" -eq 0 ]; then echo "D10_BROWSER_LANE=$lane:PASS"; else echo "D10_BROWSER_LANE=$lane:FAIL"; fi
echo D10_INDEPENDENT_PRODUCT_ACCEPTANCE=NOT_RUN
exit "$failed"
