#!/usr/bin/env bash
set -euo pipefail
cd "$GITHUB_WORKSPACE"
umask 077
export IWXA_T2_SOURCE_DIR="$GITHUB_WORKSPACE/t2"
export IWXA_D08_ORIGINAL_ASSISTANT="$GITHUB_WORKSPACE/assistant"
export IWXA_T3_CORE_SOURCE_DIR="$GITHUB_WORKSPACE/t3/packages/t3-core"
export PUPPETEER_SKIP_DOWNLOAD=1 CI=true PYTHONDONTWRITEBYTECODE=1 NODE_OPTIONS="--max-old-space-size=6144"
unset D08_EXACT_HOST_ENDPOINT_DIAGNOSTIC
archive="$RUNNER_TEMP/d08-platform/platform-inputs.zip"
gate(){
 local name="$1";shift
 local code=0
 "$@" >"$RUNNER_TEMP/d08-$name.log" 2>&1 || code=$?
 printf 'D08_COMPLEMENT_%s=%s\n' "$name" "$code"
 return "$code"
}
case "$1" in
 prepare)
 test "$(git -C site rev-parse HEAD)" = '2b1af24a6c7db2bf3ea3b03286c5a4dd467c3f17'
 test "$(git -C site rev-parse 'HEAD^{tree}')" = '4e46f13c3c93883f70727eeb1c551cabe7ea8eea'
 test "$(git -C site diff --name-only 5469187d6c0af0075cadf9115a53b889cfaa9f7e HEAD)" = "$(printf '%s\n' '.gitignore' 'runtime/t3-platform/0.4.4/QUALIFICATION_RU.md' 'scripts/diagnose-d08-host-endpoints.mjs' 'scripts/prepare-d08-t3-host.mjs' 'tests/d08-t3-no-agent-cold.browser.mjs')"
 git -C site diff --exit-code 5469187d6c0af0075cadf9115a53b889cfaa9f7e HEAD -- src public t2-site-module package.json package-lock.json scripts/local-endpoint-scan.mjs
 test "$(git -C t3 rev-parse HEAD)" = '100dcb40bfb95fbdd495a6b91c92dbc379e6e035'
 test "$(git -C assistant rev-parse HEAD)" = 'c9d83058f0b84f150379038819f3db7c680ce537'
 test "$(git -C t2 rev-parse HEAD)" = '49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7'
 test "$(git -C site diff --name-only 53c36002e40c96fd76b4fdbc4a3ee7b230b317a4 HEAD)" = "$(printf '%s\n' 'runtime/t3-platform/0.4.4/QUALIFICATION_RU.md' 'tests/d08-t3-no-agent-cold.browser.mjs')"
 echo D08_COMPLEMENT_PRIOR_PRODUCT_SOURCE_UNCHANGED=PASS
 cd site
 gate ARCHIVE node scripts/t3-platform-inputs.mjs verify "$archive"
 gate INSTALL npm ci --no-audit --no-fund
 gate ORIGINAL_AGENT_UNIT node --test "$IWXA_T3_CORE_SOURCE_DIR/tests/t3-agent-local-model.test.mjs"
 gate SCANNER_UNIT node --test tests/local-endpoint-scan.test.mjs
 gate WITNESS_SYNTAX node --check tests/d08-t3-no-agent-cold.browser.mjs
 gate ORIGINAL_T3_ENDPOINTS node scripts/verify-original-t3-endpoints.mjs "$IWXA_T3_CORE_SOURCE_DIR"
 gate HOSTING_UNIT python -m unittest discover -s tests -p test_package_hosting.py
 gate HOST npm run prepare:t3:host -- "$IWXA_T3_CORE_SOURCE_DIR" "$RUNNER_TEMP/d08-host" "$archive" "$IWXA_D08_ORIGINAL_ASSISTANT"
 gate HOST_VERIFY npm run check:t3:host -- "$RUNNER_TEMP/d08-host"
 gate KERNEL npm run prepare:t3:kernel -- "$IWXA_T2_SOURCE_DIR" "$RUNNER_TEMP/d08-kernel" "$archive"
 grep -qx D08_T3_KERNEL_SECURITY_SUCCESSOR_STAGED=PASS "$RUNNER_TEMP/d08-KERNEL.log"
 echo D08_T3_KERNEL_SECURITY_SUCCESSOR_STAGED=PASS
 gate RETAIN_INPUTS npm run retain:t3:inputs -- "$RUNNER_TEMP/d08-host" "$RUNNER_TEMP/d08-kernel" "$archive"
 gate RETAIN_READBACK npm run check:t3:retained
 # Prerender launches Chromium during npm run build, not just in the
 # subsequent browser lane. Set exactly the same system browser here.
 chrome="$(command -v google-chrome || command -v chromium || true)"
 test -x "$chrome"
 export PUPPETEER_EXECUTABLE_PATH="$chrome"
 echo D08_COMPLEMENT_PRERENDER_BROWSER=PASS
 dist_status=0
 gate DIST npm run build || dist_status=$?
 python "$GITHUB_WORKSPACE/tools/ci/d08-marketops-failure-summary.py" "$RUNNER_TEMP/d08-DIST.log" DIST "$dist_status"
 if test "$dist_status" -ne 0; then
  python - "$RUNNER_TEMP/d08-DIST.log" <<'PY'
from pathlib import Path
import sys
s=Path(sys.argv[1]).read_text(errors="replace")
groups={
 "CHROME_UNAVAILABLE":("Could not find Chrome","Browser was not found","Could not find the browser"),
 "CHROME_LAUNCH":("Failed to launch the browser process",),
 "ROUTE_OR_PRERENDER":("D08_GLOSSARY_DOCUMENT_FAILURE","prerender failed"),
 "MODULE_UNAVAILABLE":("ERR_MODULE_NOT_FOUND","Cannot find module"),
 "V8_HEAP_LIMIT":("JavaScript heap out of memory",),
 "FILESYSTEM":("EACCES","ENOENT"),
 "BUILD_TRANSFORM":("Transform failed","Build failed with"),
}
hits=[k for k,phrases in groups.items() if any(p in s for p in phrases)]
print("D08_COMPLEMENT_DIST_FAILURE="+(",".join(hits) if hits else "UNCLASSIFIED"))
PY
  exit "$dist_status"
 fi
 test -z "$(git status --porcelain)"
 echo D08_COMPLEMENT_CLEAN_EXACT_SOURCE=PASS
 ;;
 verify)
 cd site
 chrome="$(command -v google-chrome || command -v chromium || true)"
 test -x "$chrome"
 export PUPPETEER_EXECUTABLE_PATH="$chrome"
 security=0;zip=0;browser=0;headers=0
 gate HEADERS npm run check:htaccess || headers=$?
 gate LOCAL_ENDPOINTS npm run check:no-localhost || security=$?
 # Report only exact reviewed private-digest evidence, not source snippets.
 grep -E '^D08_LOCAL_ENDPOINT_FAILURE path_sha256=[a-f0-9]{64} content_sha256=[a-f0-9]{64} family=[A-Z_]+ hits=[0-9]+$|^D08_LOCAL_ENDPOINT_COUNTS files=[0-9]+ failed_files=[0-9]+ hits=[0-9]+ exact_t3=[0-9]+$' "$RUNNER_TEMP/d08-LOCAL_ENDPOINTS.log" | head -52 || true
 python - "$RUNNER_TEMP/d08-LOCAL_ENDPOINTS.log" <<'PY'
from pathlib import Path
import re,sys
expected={
("89552b2a25d2fddc985d7b7d44639baf54b0055aa53c9cd9011af521d6baa19e","900276622542eb28401b9d4b0ddc6949caf7d4d1826c5aa155fb11d612c7aac9","2"),
("70861c48c5d9065266ef818dc98783bd2f997da296d97d38aef8be6ee732ccc5","b99fb708912019024e2f949069619fea1720c040013b11cd5580a7317b39d424","1"),
("e9aedb16e37049a6520e6eb76901527defe782ec64b4f23bfb4f64dba8aa3f0b","ad858be395fd865f18b68af6d963e9ce49c528bd625f70ea0aa9e28f942d73c4","7")}
log=Path(sys.argv[1]).read_text(errors="replace")
rows=re.findall(r"^D08_LOCAL_ENDPOINT_FAILURE path_sha256=([a-f0-9]{64}) content_sha256=([a-f0-9]{64}) family=HOST_OTHER hits=(\d+)$",log,re.M)
counts=re.findall(r"^D08_LOCAL_ENDPOINT_COUNTS files=\d+ failed_files=(\d+) hits=(\d+) exact_t3=(\d+)$",log,re.M)
print("D08_COMPLEMENT_ENDPOINT_REPRODUCTION="+("EXACT" if len(rows)==3 and set(rows)==expected and counts==[("3","10","2")] else "CHANGED_OR_UNAVAILABLE"))
PY
 gate ZIP python scripts/package-hosting.py --platform t3 --expected-head 2b1af24a6c7db2bf3ea3b03286c5a4dd467c3f17 --dist "$GITHUB_WORKSPACE/site/dist" --output "$RUNNER_TEMP/d08-no-agent-first.zip" || zip=$?
 if test "$zip" -eq 0; then
  gate ZIP_REPEAT python scripts/package-hosting.py --platform t3 --expected-head 2b1af24a6c7db2bf3ea3b03286c5a4dd467c3f17 --dist "$GITHUB_WORKSPACE/site/dist" --output "$RUNNER_TEMP/d08-no-agent-second.zip" || zip=$?
 fi
 if test "$zip" -eq 0; then
  python - "$RUNNER_TEMP" <<'PY' || zip=$?
import json,sys,hashlib
from pathlib import Path
root=Path(sys.argv[1])
a,b=[json.loads((root/("d08-no-agent-"+name+".manifest.json")).read_text()) for name in ("first","second")]
for r in (a,b):
 assert r["site_head"]=="2b1af24a6c7db2bf3ea3b03286c5a4dd467c3f17" and r["platform"]=="T3 0.4.4" and r["verified_zip_readback"] is True and r["upload_performed"] is False
 assert r["t2_kernel_artifact"]=="iwxa-kernel-k036-security-20261204-qualified.1"
 assert r["t2_runtime_sha256"]=="6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75"
assert a["archive_sha256"]==b["archive_sha256"]
assert a["file_inventory_sha256"]==b["file_inventory_sha256"]
assert a["archive_bytes"]==b["archive_bytes"] and a["file_count"]==b["file_count"]
print("D08_COMPLEMENT_ZIP_READBACK=PASS")
print("D08_COMPLEMENT_ZIP_REPEAT=PASS")
print("D08_COMPLEMENT_ZIP_FILES="+str(a["file_count"]))
print("D08_COMPLEMENT_ZIP_BYTES="+str(a["archive_bytes"]))
PY
 else
  python - "$RUNNER_TEMP/d08-ZIP.log" <<'PY'
from pathlib import Path
import re,sys
s=Path(sys.argv[1]).read_text(errors="replace")
m=re.search(r"MARKETOPS_HOSTING_ARCHIVE=FAIL: (D08_[A-Z0-9_]{1,100})",s)
if m: print("D08_COMPLEMENT_ZIP_FAILURE="+m[1])
else: print("D08_COMPLEMENT_ZIP_FAILURE="+("SOURCE_DIRTY" if "Source checkout is dirty" in s else "OTHER"))
PY
 fi
 gate NO_AGENT_BROWSER node tests/d08-t3-no-agent-cold.browser.mjs || browser=$?
 grep -E '^D08_NO_AGENT_(WARM_EMPTY_CODE_CONNECT_DISABLED|COLD_EMPTY_CODE_CONNECT_DISABLED|WARM_NATIVE_RESULT_WITHOUT_MODEL|COLD_NATIVE_RESULT_WITHOUT_MODEL|WARM_NO_LOCAL_OR_MODEL_NETWORK|COLD_NO_LOCAL_OR_MODEL_NETWORK|EXPLICIT_INSTALL|SERVER_STOPPED|BOUNDARY)=PASS$|^D08_NO_AGENT_(PAGE|NETLOG)_COUNTS_(WARM|COLD)=[0-9]+:[0-9]+:[0-9]+:[0-9]+$|^D08_NO_AGENT_FAILURE_(STAGE|STEP|CODE|TYPE)=[A-Za-z0-9_]{1,100}$|^D08_NO_AGENT_FAILURE_POSITION=[0-9]+:[0-9]+$' "$RUNNER_TEMP/d08-NO_AGENT_BROWSER.log" | head -30 || true
 echo D08_COMPLEMENT_PUBLICATION=NOT_RUN
 # No successful diagnostic, archive or browser observation can override
 # the unchanged strict production endpoint rejection.
 if test "$security" -ne 0; then echo D08_COMPLEMENT_SECURITY_GATE=NOT_PASSED;exit "$security";fi
 test "$headers" -eq 0 && test "$zip" -eq 0 && test "$browser" -eq 0
 ;;
 *) exit 2;;
esac
