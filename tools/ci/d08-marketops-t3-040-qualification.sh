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
  test "$(git -C 'domain' rev-parse HEAD)" = 'a5f0901c903a5273fc6d01b0714cc42e78ab9580'
test "$(git -C 'site' rev-parse HEAD)" = 'cdb89130da8e422e341eff74daba050949f024c6'
test "$(git -C 't3' rev-parse HEAD)" = '55bce290ae6ae46504ce3952112d9ec80792b2a3'
test "$(git -C 'assistant' rev-parse HEAD)" = 'c9d83058f0b84f150379038819f3db7c680ce537'
test "$(git -C 't2' rev-parse HEAD)" = '49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7'
  test "$(git -C site rev-parse HEAD^{tree})" = '25f032aa8e1b5a62b6a850f0ca788c2ea8b6df20'
  test "$(git -C t3 rev-parse HEAD:packages/t3-core)" = 'a47dcb97a932a9cc77b8870fdbba87bedd349ab3'
  test "$(git -C t3 rev-parse HEAD:packages/t3-core/src)" = 'ea6458132b8068102d90c63e6d37b100eafd26dc'
  test "$(git -C d06-site rev-parse HEAD)" = '13aa40468b69d5da90dc793a11b9ed34b4726165'
  test "$(git -C d03-site rev-parse HEAD)" = '20786412752b27d899a307a93aef90d4ac665ab2'
  test "$(git -C d10-site rev-parse HEAD)" = 'e626f93f96e8545a0a9438faf2934687be1982c7'
  test "$(git -C d05-site rev-parse HEAD)" = 'a644e2883e5cedc91d7985fa23056377ef1e7f10'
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
assert n==184,"D08_MIRROR_COUNT"
assert a["model/domain-assistant-skills.json"]==b["public/assets/d08-assistant-skills.json"]
print("D08_CANONICAL_MIRRORS=184/184 PASS")
assert a["docs/glossary/MARKETOPS_GLOSSARY_V0_1.json"]==b["src/data/glossary-entries.json"],"D08_GLOSSARY_MIRROR_MISMATCH"
print("D08_GLOSSARY_SOURCE_MIRROR=PASS")
PY
  cd domain
  gate SUBJECT node --test tests/*.test.mjs
  cd ../site
  gate ARCHIVE node scripts/t3-platform-inputs.mjs verify "$archive"
  gate INSTALL npm ci --no-audit --no-fund
  # Advisory counts only. npm remains the dependency and advisory authority.
  for scope in all production; do
    args=()
    if [ "$scope" = production ]; then args+=(--omit=dev); fi
    npm audit --json "${args[@]}" >"$RUNNER_TEMP/d08-npm-audit-$scope.json" 2>"$RUNNER_TEMP/d08-npm-audit-$scope.log" || true
    node - "$scope" "$RUNNER_TEMP/d08-npm-audit-$scope.json" <<'JS'
const fs = require('node:fs');
const [scope, path] = process.argv.slice(2);
try {
  const v = JSON.parse(fs.readFileSync(path, 'utf8')).metadata.vulnerabilities;
  const keys = ['info','low','moderate','high','critical','total'];
  if (!keys.every(k => Number.isSafeInteger(v[k]) && v[k] >= 0)) throw Error('incomplete audit');
  console.log('D08_NPM_AUDIT_' + scope.toUpperCase() + '=' + JSON.stringify(Object.fromEntries(keys.map(k => [k,v[k]]))));
  if (scope === 'all') {
    const rows = JSON.parse(fs.readFileSync(path, 'utf8')).vulnerabilities;
    const reviewed = Object.entries(rows || {}).filter(([name, row]) =>
      /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(name) && ['high','critical'].includes(row.severity))
      .map(([name, row]) => ({name, severity: row.severity, direct: row.isDirect === true}));
    console.log('D08_NPM_HIGH_CRITICAL_PUBLIC_PACKAGES=' + JSON.stringify(reviewed));
  }
} catch {
  console.log('D08_NPM_AUDIT_' + scope.toUpperCase() + '=NOT_AVAILABLE');
}
JS
  done
  export D08_D06_SOURCE_JSON="$RUNNER_TEMP/d08-d06-source.json"
  export D08_D10_SOURCE_JSON="$RUNNER_TEMP/d08-d10-source.json"
  export D08_D05_SOURCE_JSON="$RUNNER_TEMP/d08-d05-source.json"
  export D08_D05_ROUTE_JSON="$RUNNER_TEMP/d08-d05-route.json"
  export D08_D05_LEAD_JSON="$RUNNER_TEMP/d08-d05-lead.json"
  gate ORIGINAL_D06 env TSX_TSCONFIG_PATH=../d06-site/tsconfig.json node --import tsx tests/d08-d06-original-startup-contract.mjs ../d06-site ../d03-site
  gate ORIGINAL_D10 node tests/d08-d10-original-experiment-contract.mjs ../d10-site
  gate ORIGINAL_D05 env TSX_TSCONFIG_PATH=../d05-site/tsconfig.json node --import tsx tests/d08-d05-original-cost-contract.mjs ../d05-site
  gate ORIGINAL_D05_ROUTE env TSX_TSCONFIG_PATH=../d05-site/tsconfig.json node --import tsx tests/d08-d05-original-route-contract.mjs ../d05-site
  test -s "$D08_D06_SOURCE_JSON" && test -s "$D08_D10_SOURCE_JSON" && test -s "$D08_D05_SOURCE_JSON" && test -s "$D08_D05_ROUTE_JSON" && test -s "$D08_D05_LEAD_JSON"
  echo D08_ORIGINAL_COOPERATION_FIXTURES=PASS
  gate PASSPORT npm run test:d08:project-passport
  gate ROUTE_TREE node scripts/refresh-route-tree.mjs
  gate TYPES ./node_modules/.bin/tsc --noEmit --pretty false
  gate ADAPTERS npm run test:d08:adapters
  gate RETENTION_AND_CLEANLINESS npm run test:d08:t3:retention
  gate PUBLIC_QUERY_AUDIT node scripts/audit-public-query.mjs
  gate ORIGINAL_T3_ENDPOINTS node scripts/verify-original-t3-endpoints.mjs "$GITHUB_WORKSPACE/t3/packages/t3-core"
  gate PRERENDER_UNIT npm run test:d08:prerender
  source_status=0
  gate HOSTING_UNIT python -m unittest discover -s tests -p test_package_hosting.py || source_status=1
  gate LOCK npm run check:npm-lock || source_status=1
  gate LINT npm run lint -- --format json --output-file "$RUNNER_TEMP/d08-eslint.json" || source_status=1
  if test -s "$RUNNER_TEMP/d08-eslint.json"; then
    python - "$RUNNER_TEMP/d08-eslint.json" <<'PY'
import sys,json,hashlib,re
from pathlib import Path
rows=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
for row in rows:
    f=Path(row["filePath"])
    try: rel=f.relative_to(Path.cwd()).as_posix()
    except ValueError: continue
    for m in row.get("messages",[]):
        if m.get("severity")!=2: continue
        rule=m.get("ruleId") or "parse"
        if not re.fullmatch(r"(?:@?[a-z0-9-]+/)?[a-z0-9-]{1,80}",rule): rule="unclassified"
        print("D08_LINT_ERROR path_sha256="+hashlib.sha256(rel.encode()).hexdigest()+" line="+str(int(m.get("line") or 0))+" column="+str(int(m.get("column") or 0))+" rule="+rule)
PY
  fi
  gate BROWSER_SYNTAX node --check tests/d08-t3-release-browser.mjs || source_status=1
  gate PREVIEW_SYNTAX node --check scripts/preview-t3.mjs || source_status=1
  # The original TypeScript gate invokes Vite's route-tree generator. The
  # production build explicitly omits that generated file and regenerates
  # it in an isolated candidate. Only this one known generated file may
  # differ after source qualification; never restore other source changes.
  status="$(git status --porcelain)"
  if test "$status" = ' M src/routeTree.gen.ts'; then
    test "$(git diff --name-only)" = 'src/routeTree.gen.ts'
    test "$(git diff --cached --name-only)" = ''
    git restore --source=HEAD --worktree -- src/routeTree.gen.ts
    echo D08_GENERATED_ROUTE_TREE_RESTORED=PASS
  fi
  if test -n "$(git status --porcelain)"; then
    python - <<'PY'
import subprocess,hashlib
rows=subprocess.check_output(["git","status","--porcelain","-z"]).split(b"\x00")
for r in rows:
    if r: print("D08_DIRTY_ENTRY_SHA256="+hashlib.sha256(r).hexdigest())
PY
    echo D08_SOURCE_CHECKOUT_DIRTY=FAIL
    source_status=1
  else
    echo D08_SOURCE_CHECKOUT_CLEAN=PASS
  fi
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
  export D08_D06_SOURCE_JSON="$RUNNER_TEMP/d08-d06-source.json"
  export D08_D10_SOURCE_JSON="$RUNNER_TEMP/d08-d10-source.json"
  export D08_D05_SOURCE_JSON="$RUNNER_TEMP/d08-d05-source.json"
  export D08_D05_ROUTE_JSON="$RUNNER_TEMP/d08-d05-route.json"
  export D08_D05_LEAD_JSON="$RUNNER_TEMP/d08-d05-lead.json"
  test -s "$D08_D06_SOURCE_JSON" && test -s "$D08_D10_SOURCE_JSON" && test -s "$D08_D05_SOURCE_JSON" && test -s "$D08_D05_ROUTE_JSON" && test -s "$D08_D05_LEAD_JSON"
  export D08_D05_PROJECT_ARCHIVE_OUTPUT="$RUNNER_TEMP/d08-d05-project.iwxa"
  shared_status=0
  gate ORIGINAL_D05_SHARED env TSX_TSCONFIG_PATH=../d05-site/tsconfig.json node --import tsx tests/d08-d05-native-cooperation-probe.mjs ../d05-site || shared_status=$?
  python - "$RUNNER_TEMP/d08-ORIGINAL_D05_SHARED.log" <<'PY'
from pathlib import Path
import re,sys
allowed={"SOURCE_FACTORY","ORIGINAL_SOURCE_EXPORT","ORIGINAL_SOURCE_IMPORT","ORIGINAL_SHARED_READBACK","FOREIGN_WRITE_DENIED","ACCEPTANCE_NOT_CLAIMED","PROJECT_NATIVE_SAVE","TAMPERED_BASIS_DENIED","PROJECT_COLD_RESTART","SEPARATE_WORKSPACE_LINK","PROJECT_ONLY_EXPORT","PROJECT_STANDALONE_RESTORE","SOURCE_HISTORY_WITHOUT_FOREIGN_COPY","SAVED_SOURCE_MATCHES_READONLY","SAVED_SOURCE_CHANGED_WITHOUT_PROJECT_WRITE","SAVED_SOURCE_ABSENT_HISTORY_RETAINED","PROJECT_UI_INPUT_READY"}
for line in Path(sys.argv[1]).read_text(errors="replace").splitlines():
    m=re.fullmatch(r"D08_D05_([A-Z_]+)=PASS",line)
    if m and m[1] in allowed: print(line)
    if re.fullmatch(r"D08_D05_SHARED_PROBE_FAILURE_(?:STAGE|CODE)=[A-Z0-9_]{1,80}",line): print(line)
PY
  if test "$shared_status" -eq 0 && ! test -s "$D08_D05_PROJECT_ARCHIVE_OUTPUT"; then
    echo D08_D05_PROJECT_UI_INPUT_READY=FAIL
    shared_status=1
  fi
  if test "$shared_status" -ne 0; then unset D08_D05_PROJECT_ARCHIVE_OUTPUT; fi
  gate HOST npm run prepare:t3:host -- "$GITHUB_WORKSPACE/t3/packages/t3-core" "$RUNNER_TEMP/d08-host" "$archive" "$GITHUB_WORKSPACE/assistant"
  gate HOST_VERIFY npm run check:t3:host -- "$RUNNER_TEMP/d08-host"
  gate KERNEL npm run prepare:t3:kernel -- "$GITHUB_WORKSPACE/t2" "$RUNNER_TEMP/d08-kernel"
  gate RETAIN_INPUTS npm run retain:t3:inputs -- "$RUNNER_TEMP/d08-host" "$RUNNER_TEMP/d08-kernel" "$archive"
  gate RETAIN_READBACK npm run check:t3:retained
  gate DIST npm run build
  python "$GITHUB_WORKSPACE/tools/ci/d08-marketops-public-metrics.py" "$RUNNER_TEMP/d08-DIST.log"
  gate LOCAL_LINKS npm run check:links
  gate SEO npm run check:seo
  gate READABILITY npm run check:readability
  gate ASSETS npm run check:assets
  gate EXTERNAL_ASSETS npm run check:external-assets
  static_security_status=0
  gate HOSTING_HEADERS npm run check:htaccess || static_security_status=1
  gate LOCAL_ENDPOINTS npm run check:no-localhost || static_security_status=1
  # One-time encrypted diagnostic: no private source or path in public plaintext.
  if test "$static_security_status" -ne 0; then
    node --input-type=module - "$RUNNER_TEMP/d08-LOCAL_ENDPOINTS.log" <<'JS'
import {readFileSync} from 'node:fs';
import {randomBytes,publicEncrypt,createCipheriv,constants} from 'node:crypto';
const publicKey = "-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAnD/3ily8ts+OrwBy1njM\nfBoa4Vd6rjbd7wD7iacATKqgCBcmOYjQnz5USE3SGnNXnX/NS+w7Zhtce8zrLV4X\nk/jAyVIdfUtMREK0PUiS874lRb9CQxGgIkkqtETzijGLfYRBgMP1/jiqhtGHnwNf\nNpV1cyUNBvGRUQEqRH2IhuLY/2lpDr5w5rDo8g0wRWL2DChKNGJwC9esIuDNxjnD\ncLI6rVzXYXL61yPsjnn8HyEJ28SBXJiwrr5Q+rsN4t4q9QRUjq1Y3fNM6aii3GCe\nQ34cjBmQ0YNBfIY0wTsINxbVWs0S2qkXXlxZrN1pObqR+K/gKT6zN0b2Gr8JkQKM\n/6mn37m9qSptiYGUx5KxRC9h62mtI44gSl9cwk/PQebEjG6EvOEQUEZK8Ns9IP4V\n+uAyqHTDEyNsE5Gwfxmy/FBy5AzmxNyhDfXysfbbkGgKJSvZgDX5jmCVhZs3GHtf\nAP8sjKFsP/TxTHMwSoNGw05warFts/wxZ464kLPqqqJRAgMBAAE=\n-----END PUBLIC KEY-----";
const rows = readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter(line => /^\s*-\s+[^:]+:\d+: [^ ]+ in "/.test(line)).slice(0,20);
if (rows.length) {
  const key=randomBytes(32), iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  const bytes=Buffer.concat([cipher.update(JSON.stringify(rows),'utf8'),cipher.final()]);
  const wrapped=publicEncrypt({key:publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key);
  console.log('D08_ENCRYPTED_ENDPOINT_DIAG='+JSON.stringify({key:wrapped.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:bytes.toString('base64')}));
}
JS
  fi
  # Keep the release blocked, but collect the existing independent browser and ZIP results.
  if test "$static_security_status" -ne 0; then
    echo D08_STATIC_RELEASE_GATES=FAIL
    python - "$RUNNER_TEMP/d08-LOCAL_ENDPOINTS.log" <<'PY'
import hashlib,json,re,sys
from pathlib import Path
for line in Path(sys.argv[1]).read_text(errors="replace").splitlines():
    m=re.fullmatch(r"\s*-\s+([^:]+):\d+: ([^ ]+) in (\".*\")",line)
    if not m: continue
    path,token,raw=m.groups()
    try: context=json.loads(raw)
    except ValueError: continue
    if not isinstance(context,str): continue
    kind=("DEV_PORT" if re.fullmatch(r":(?:4173|4178|5173)",token)
          else "URL" if "://" in token else "VITE" if token.lower()=="vite/client" else "HOST_LITERAL")
    patterns={"URL_PARSER":r"\bnew\s+URL\s*\(", "NETWORK":r"\b(?:fetch|WebSocket|EventSource|sendBeacon|Request)\s*\(",
              "HOSTNAME":r"\bhostname\b", "VALIDATOR":r"\b(?:refine|startsWith|endsWith|message)\b",
              "ORIGIN":r"\borigin\b", "NUMERIC":r"(?<![A-Za-z0-9_])(?:4173|4178|5173)(?![A-Za-z0-9_])"}
    hints=[name for name,pattern in patterns.items() if re.search(pattern,context)]
    print("D08_LOCAL_ENDPOINT_CONTEXT path_sha256="+hashlib.sha256(path.encode()).hexdigest()+" token="+kind+" hints="+(",".join(hints) or "OTHER"))
PY
  else
    echo D08_NORMAL_BUILD_T3=PASS
  fi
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
  hosting_status=0
  gate HOSTING_ZIP python scripts/package-hosting.py --expected-head cdb89130da8e422e341eff74daba050949f024c6 --dist "$GITHUB_WORKSPACE/site/dist" --output "$RUNNER_TEMP/d08-hosting-qualification.zip" || hosting_status=$?
  if test "$hosting_status" -eq 0; then
  python - "$RUNNER_TEMP/d08-hosting-qualification.manifest.json" <<'PY'
import json,sys
from pathlib import Path
m=json.loads(Path(sys.argv[1]).read_text())
assert m["platform"]=="T3 0.4.0" and m["verified_zip_readback"] is True and m["upload_performed"] is False
print("D08_HOSTING_ZIP_READBACK=PASS")
print("D08_HOSTING_FILE_COUNT="+str(m["file_count"]))
PY
  else
    python - "$RUNNER_TEMP/d08-HOSTING_ZIP.log" <<'PY'
from pathlib import Path
import sys,re
raw=Path(sys.argv[1]).read_text(errors="replace")
m=re.search(r"MARKETOPS_HOSTING_ARCHIVE=FAIL: (D08_[A-Z0-9_]{1,100})",raw)
if m: print("D08_HOSTING_FAILURE_CODE="+m[1])
else:
    codes={"Source checkout is dirty":"SOURCE_DIRTY","Outdated MarketOps T2 passport":"PASSPORT_SCOPE","Private/engineering file":"FORBIDDEN_FILE","Incomplete T2 product":"INCOMPLETE_TREE","Wrong MarketOps T2 service passport":"SERVICE_IDENTITY","T2 origin/domain mismatch":"ORIGIN","Unexpected production service modules":"SERVICE_MODULES","Unqualified/incorrect T2 artifact":"KERNEL_ARTIFACT","Temporary qualification services":"SERVICE_CATALOG"}
    print("D08_HOSTING_FAILURE_CODE="+next((code for key,code in codes.items() if key in raw),"UNCLASSIFIED"))
PY
  fi
  browser_status=0
  gate NATIVE_BROWSER node tests/d08-t3-release-browser.mjs || browser_status=$?
  python - "$RUNNER_TEMP/d08-NATIVE_BROWSER.log" "$browser_status" <<'PY'
from pathlib import Path
import json,re,sys
allowed={"GLOSSARY_PUBLIC_ROUTES","GLOSSARY_OFFLINE_TERM","STANDALONE_OFFER_ROUTES","STANDALONE_OFFER_COPY","FINANCIAL_FORM_RECOVERY","PUBLIC_OPENING_ROUTES","COLD_BUSINESS_ENTRY","EXACT_ORIGIN_AND_ASSISTANT","CREATE_BUSINESS_AND_SAVE","EXPLICIT_OFFLINE_INSTALL","COLD_RESTART_WITH_SERVER_STOPPED","OFFLINE_IWXA_EXPORT","INDEPENDENT_IWXA_IMPORT_AND_RESTART","FULL_PROJECT_OFFLINE_EXCHANGE","OPENING_COOPERATION_EDITORS","OPENING_COOPERATION_REVISION","OPENING_COOPERATION_OFFLINE_HISTORY","SAVED_SOURCE_INDEPENDENT_RESTORE_UI"}
for line in Path(sys.argv[1]).read_text(errors="replace").splitlines():
    m=re.fullmatch(r"D08_T3_BROWSER_([A-Z_]+)=PASS",line)
    if m and m[1] in allowed: print(line)
    if re.fullmatch(r"D08_T3_BROWSER_FAILURE_(?:PHASE|STEP)=[A-Z_]{1,80}",line): print(line)
    if re.fullmatch(r"D08_T3_BROWSER_FAILURE_TYPE=(?:AssertionError|TimeoutError|Error|ProtocolError|TypeError|ReferenceError|SyntaxError|OTHER)",line): print(line)
    codes={"ROUTE_HTTP","RELEASE_ORIGIN","SECURE_CONTEXT","OFFLINE_DOCUMENT_NOT_FROM_WORKER","OFFLINE_STATUS_RECEIPT","BROWSER_MANIFEST_IDENTITY","NO_AUTOMATIC_INSTALL","ORIGINAL_KERNEL_PROJECT_READBACK","IWXA_PROJECT_HISTORY_MISSING","IWXA_DOWNLOAD_MISSING","WORKER_STATUS_TIMEOUT","D08_T3_PREVIEW_EXACT_CORE_SOURCE_REQUIRED","D08_T3_PREVIEW_CORE_SOURCE_MISMATCH","D08_T3_PREVIEW_EXACT_T3_DIST_REQUIRED","D08_T3_PREVIEW_LOOPBACK_REQUIRED","D08_T3_PREVIEW_CERTIFICATE_PIN","D08_T3_PREVIEW_TLS_TIMEOUT","T2_QUALIFICATION_EPHEMERAL_TLS_GENERATION_FAILED"}
    codes.update({"EXCHANGE_CHECKBOX_DISABLED","EXCHANGE_CONFIRMATION_GATE_MISSING","IWXA_ARTIFACT_SIZE_MISSING","IWXA_EXPORT_RECEIPT_MISMATCH","IWXA_IMPORT_PREVIEW_MISMATCH","IWXA_IMPORT_RECEIPT_MISMATCH","IWXA_ORIGINAL_SCOPE_NOT_ALLOWED"})
    if line.startswith("D08_T3_BROWSER_FAILURE_CODE="):
        code=line.split("=",1)[1]
        if code in codes or re.fullmatch(r"UX_[A-Z0-9_]{1,76}",code) or re.fullmatch(r"COOPERATION_[A-Z0-9_]+",code) or re.fullmatch(r"EXCHANGE_TERMINAL_STATE_(EXPORT|IMPORT)_(ERROR|INCOMPLETE|UNCONFIRMED|EXPIRED)",code): print(line)
# Emit only bounded numeric observations under fixed public labels.
# Do not print arbitrary log contents or identifiers.
timing_labels={"HOME_DESKTOP_READY","HOME_NARROW_READY","BUSINESS_DESKTOP_READY","BUSINESS_NARROW_READY","GLOSSARY_DESKTOP_READY","GLOSSARY_NARROW_READY","GLOSSARY_SEARCH","TOOL_FORM_OPEN","TOOL_FORM_RELOAD","PRODUCT_CALCULATION","CONTINUATION_INDEX_READY","BUSINESS_RESUME","BUSINESS_COLD_PICKER_DESKTOP","BUSINESS_COLD_PICKER_NARROW","BUSINESS_COLD_EDITORS_DESKTOP","BUSINESS_COLD_EDITORS_NARROW"}
timing_fields=("n","minMs","medianMs","p95Ms","maxMs")
timings={}
timing_invalid=False
if sys.argv[2]=="0":
    for line in Path(sys.argv[1]).read_text(errors="replace").splitlines():
        if not line.startswith("D08_UI_TIMING="): continue
        try:
            row=json.loads(line.split("=",1)[1])
            if type(row) is not dict or set(row)!={"label",*timing_fields}: raise ValueError()
            label=row["label"]
            if type(label) is not str or label not in timing_labels or label in timings: raise ValueError()
            if any(type(row[k]) is not int for k in timing_fields): raise ValueError()
            if not (1<=row["n"]<=1000 and 0<=row["minMs"]<=row["medianMs"]<=row["p95Ms"]<=row["maxMs"]<=600000): raise ValueError()
            if label.startswith("BUSINESS_COLD_") and row["n"] != 3: raise ValueError()
            timings[label]={k:row[k] for k in timing_fields}
        except (ValueError,TypeError,KeyError):
            timing_invalid=True
if not timing_invalid and set(timings)==timing_labels:
    for label in sorted(timing_labels):
        print("D08_UI_TIMING_"+label+"="+json.dumps(timings[label],separators=(",",":")))
    print("D08_UI_TIMINGS=PASS")
else:
    print("D08_UI_TIMINGS=NOT_AVAILABLE")
    if sys.argv[2]=="0": sys.exit(1)

PY
  if test "$static_security_status" -ne 0; then exit "$static_security_status"; fi
  if test "$shared_status" -ne 0; then exit "$shared_status"; fi
  if test "$hosting_status" -ne 0; then exit "$hosting_status"; fi
  exit "$browser_status"
  ;;
 *) exit 2;;
esac
