#!/usr/bin/env bash
set -euo pipefail
cd "$GITHUB_WORKSPACE"
export IWXA_T2_SOURCE_DIR="$GITHUB_WORKSPACE/t2"
export IWXA_D08_ORIGINAL_ASSISTANT="$GITHUB_WORKSPACE/assistant"
export IWXA_T3_CORE_SOURCE_DIR="$GITHUB_WORKSPACE/t3/packages/t3-core"
export PUPPETEER_SKIP_DOWNLOAD=1
export CI=true
export PYTHONDONTWRITEBYTECODE=1
export NODE_OPTIONS="--max-old-space-size=6144"
archive="$RUNNER_TEMP/d08-platform/platform-inputs.zip"
# Never emit private source, artifacts or full logs from this public runner.
gate() {
  local name="$1"
  shift
  local log="$RUNNER_TEMP/d08-${name}.log"
  local status=0
  "$@" >"$log" 2>&1 || status=$?
  python "$GITHUB_WORKSPACE/tools/ci/d08-marketops-failure-summary.py" "$log" "$name" "$status" || return 1
  return "$status"
}
case "${1:-}" in
 source)
  test "$(git -C 'domain' rev-parse HEAD)" = '898431c5551e48f549d9136683407e27db6d3221'
test "$(git -C 'site' rev-parse HEAD)" = '41f0345bfb858aceaa424acdabb5e265388f3183'
test "$(git -C 't3' rev-parse HEAD)" = '55bce290ae6ae46504ce3952112d9ec80792b2a3'
test "$(git -C 'assistant' rev-parse HEAD)" = 'c9d83058f0b84f150379038819f3db7c680ce537'
test "$(git -C 't2' rev-parse HEAD)" = '49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7'
  test "$(git -C site rev-parse HEAD^{tree})" = '5893479610d20d16bdfc394a5e789f0461a9ae57'
  test "$(git -C t3 rev-parse HEAD:packages/t3-core)" = 'a47dcb97a932a9cc77b8870fdbba87bedd349ab3'
  test "$(git -C t3 rev-parse HEAD:packages/t3-core/src)" = 'ea6458132b8068102d90c63e6d37b100eafd26dc'
  python - <<'PY'
import pathlib,subprocess,json
def tree(repo):
    return {p.split("\t",1)[1]:p.split("\t",1)[0].split()[2] for p in subprocess.check_output(["git","-C",repo,"ls-tree","-r","HEAD"],text=True).splitlines() if "\t" in p}
a,b=tree("domain"),tree("site")
n=0
for path,blob in a.items():
    if not path.startswith("model/") or not path.endswith((".mjs",".d.mts")): continue
    for prefix in ("src/lib/","t2-site-module/marketops/decision/"):
        p=prefix+path[len("model/"):]
        if p in b:
            assert blob==b[p],"D08_MIRROR_MISMATCH"
            n+=1
assert n==106,"D08_MIRROR_COUNT"
assert a["model/domain-assistant-skills.json"]==b["public/assets/d08-assistant-skills.json"]
print("D08_CANONICAL_MIRRORS=106/106 PASS")
PY
  # Exact subject revision is unchanged; the prior run already passed 685/685.
  echo D08_SUBJECT_REUSED_FROM=46236148461
  echo D08_SUBJECT_REUSED_TESTS=685
  cd site
  # Prior run passed source, normal build, ZIP and cold offline restoration.
  # The runner's private output is disposable; rebuild it from exact inputs.
  # The only changed files are the browser witness and provenance.
  test "$(git rev-parse HEAD^)" = '65daa6f60105645a3a07041f861e5ad686319dd8'
  python - <<'PY'
import subprocess
changed=set(subprocess.check_output(["git","diff","--name-only","HEAD^","HEAD"],text=True).splitlines())
assert changed=={"release/CABINET_OPENING_PROVENANCE_RU.md","tests/d08-t3-release-browser.mjs"},"D08_PRIOR_GATE_INPUTS_CHANGED"
print("D08_UNCHANGED_PRODUCT_INPUTS=PASS")
PY
  echo D08_SOURCE_GATES_REUSED_FROM=46243564670
  echo D08_PRIOR_NORMAL_BUILD_AND_COLD_OFFLINE_RUN=46244174942
  echo D08_ADAPTERS_REUSED_PASS=1264
  echo D08_ASSISTANT_REUSED_PASS=20
  echo D08_RETENTION_REUSED_PASS=15
  echo D08_PRERENDER_CONTRACTS_REUSED_PASS=13
  echo D08_HOST_ENTRY_REUSED_PASS=24
  echo D08_TYPES_REUSED=PASS
  echo D08_PASSPORT_REUSED=PASS
  echo D08_PACKAGER_REUSED=PASS
  gate ARCHIVE node scripts/t3-platform-inputs.mjs verify "$archive"
  gate INSTALL npm ci --no-audit --no-fund
  source_status=0
  gate LOCK npm run check:npm-lock || source_status=1
  gate LINT npm run lint || source_status=1
  gate BROWSER_SYNTAX node --check tests/d08-t3-release-browser.mjs || source_status=1
  gate PREVIEW_SYNTAX node --check scripts/preview-t3.mjs || source_status=1
  if test -n "$(git status --porcelain)"; then echo D08_SOURCE_CHECKOUT_DIRTY=FAIL; source_status=1; fi
  exit "$source_status"
  ;;
 build)
  cd site
  chrome="$(command -v google-chrome || command -v chromium || true)"
  if test -z "$chrome"; then
    gate CHROME_INSTALL node node_modules/puppeteer/lib/cjs/puppeteer/node/cli.js browsers install chrome
    chrome="$(find "$HOME/.cache/puppeteer" -type f -name chrome -print -quit)"
  fi
  test -x "$chrome"
  export PUPPETEER_EXECUTABLE_PATH="$chrome"
  gate HOST npm run prepare:t3:host -- "$GITHUB_WORKSPACE/t3/packages/t3-core" "$RUNNER_TEMP/d08-host" "$archive" "$GITHUB_WORKSPACE/assistant"
  gate HOST_VERIFY npm run check:t3:host -- "$RUNNER_TEMP/d08-host"
  gate KERNEL npm run prepare:t3:kernel -- "$GITHUB_WORKSPACE/t2" "$RUNNER_TEMP/d08-kernel"
  gate RETAIN_INPUTS npm run retain:t3:inputs -- "$RUNNER_TEMP/d08-host" "$RUNNER_TEMP/d08-kernel" "$archive"
  gate RETAIN_READBACK npm run check:t3:retained
  gate DIST npm run build
  echo D08_NORMAL_BUILD_T3=PASS
  python - "$GITHUB_WORKSPACE/site/dist" <<'PY'
from pathlib import Path
import json,sys
r=Path(sys.argv[1])
for p in ["index.html","business/index.html","workspace/index.html","workspace/exchange/index.html","workspace/lifecycle/index.html","_iwxa/runtime/0.3.6/runtime.js","t3-offline-manifest.json","t3-sw.js","t3-domain-mode.mjs","assets/d08-assistant-skills.json"]:
    assert (r/p).is_file(),"D08_DIST_MISSING_COMPONENT"
m=json.loads((r/"t3-offline-manifest.json").read_text())
assert m["domain_origin"]=="https://market-ops.ru" and m["complete_static_tree"] is True
print("D08_SINGLE_INTEGRATED_DIST=PASS")
print("D08_OFFLINE_DECLARED_FILES="+str(len(m["files"])))
print("D08_PRODUCT_ACCEPTED=false")
PY
  gate HOSTING_ZIP python scripts/package-hosting.py --expected-head 41f0345bfb858aceaa424acdabb5e265388f3183 --dist "$GITHUB_WORKSPACE/site/dist" --output "$RUNNER_TEMP/d08-hosting-qualification.zip"
  python - "$RUNNER_TEMP/d08-hosting-qualification.manifest.json" <<'PY'
import json,sys
from pathlib import Path
m=json.loads(Path(sys.argv[1]).read_text())
assert m["platform"]=="T3 0.4.0" and m["verified_zip_readback"] is True and m["upload_performed"] is False
print("D08_HOSTING_ZIP_READBACK=PASS")
print("D08_HOSTING_FILE_COUNT="+str(m["file_count"]))
PY
  browser_status=0
  gate NATIVE_BROWSER node tests/d08-t3-release-browser.mjs || browser_status=$?
  python - "$RUNNER_TEMP/d08-NATIVE_BROWSER.log" <<'PY'
from pathlib import Path
import re,sys
allowed={"EXACT_ORIGIN_AND_ASSISTANT","CREATE_BUSINESS_AND_SAVE","EXPLICIT_OFFLINE_INSTALL","COLD_RESTART_WITH_SERVER_STOPPED","OFFLINE_IWXA_EXPORT","INDEPENDENT_IWXA_IMPORT_AND_RESTART","FULL_PROJECT_OFFLINE_EXCHANGE"}
for line in Path(sys.argv[1]).read_text(errors="replace").splitlines():
    m=re.fullmatch(r"D08_T3_BROWSER_([A-Z_]+)=PASS",line)
    if m and m[1] in allowed: print(line)
    if re.fullmatch(r"D08_T3_BROWSER_FAILURE_(?:PHASE|STEP)=[A-Z_]{1,80}",line): print(line)
    if re.fullmatch(r"D08_T3_BROWSER_FAILURE_TYPE=(?:AssertionError|TimeoutError|Error|ProtocolError|OTHER)",line): print(line)
    codes={"ROUTE_HTTP","RELEASE_ORIGIN","SECURE_CONTEXT","OFFLINE_DOCUMENT_NOT_FROM_WORKER","OFFLINE_STATUS_RECEIPT","BROWSER_MANIFEST_IDENTITY","NO_AUTOMATIC_INSTALL","ORIGINAL_KERNEL_PROJECT_READBACK","IWXA_PROJECT_HISTORY_MISSING","IWXA_DOWNLOAD_MISSING","WORKER_STATUS_TIMEOUT","D08_T3_PREVIEW_EXACT_CORE_SOURCE_REQUIRED","D08_T3_PREVIEW_CORE_SOURCE_MISMATCH","D08_T3_PREVIEW_EXACT_T3_DIST_REQUIRED","D08_T3_PREVIEW_LOOPBACK_REQUIRED","D08_T3_PREVIEW_CERTIFICATE_PIN","D08_T3_PREVIEW_TLS_TIMEOUT","T2_QUALIFICATION_EPHEMERAL_TLS_GENERATION_FAILED"}
    codes.update({"EXCHANGE_CHECKBOX_DISABLED","EXCHANGE_CONFIRMATION_GATE_MISSING","IWXA_ARTIFACT_SIZE_MISSING","IWXA_EXPORT_RECEIPT_MISMATCH","IWXA_IMPORT_PREVIEW_MISMATCH","IWXA_IMPORT_RECEIPT_MISMATCH","IWXA_ORIGINAL_SCOPE_NOT_ALLOWED"})
    if line.startswith("D08_T3_BROWSER_FAILURE_CODE="):
        code=line.split("=",1)[1]
        if code in codes or re.fullmatch(r"EXCHANGE_TERMINAL_STATE_(EXPORT|IMPORT)_(ERROR|INCOMPLETE|UNCONFIRMED|EXPIRED)",code): print(line)
PY
  exit "$browser_status"
  ;;
 *) exit 2;;
esac
