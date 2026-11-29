#!/usr/bin/env bash
set -euo pipefail
cd "$GITHUB_WORKSPACE"
export IWXA_T2_SOURCE_DIR="$GITHUB_WORKSPACE/t2"
export IWXA_D08_ORIGINAL_ASSISTANT="$GITHUB_WORKSPACE/assistant"
export PUPPETEER_SKIP_DOWNLOAD=1
export CI=true
export NODE_OPTIONS="--max-old-space-size=6144"
archive="$RUNNER_TEMP/d08-platform/platform-inputs.zip"
# Never emit private source, artifacts or full logs from this public runner.
gate() {
  local name="$1"
  shift
  local log="$RUNNER_TEMP/d08-${name}.log"
  local status=0
  "$@" >"$log" 2>&1 || status=$?
  python - "$log" "$name" "$status" <<'PY'
import pathlib,re,sys
p,name,status=sys.argv[1:]
s=pathlib.Path(p).read_text(errors="replace")
print("D08_"+name+"="+("PASS" if status=="0" else "FAIL"))
for key in ("tests","pass","fail","cancelled","skipped"):
    values=re.findall(r"^# "+key+r" ([0-9]+)\s*$",s,re.M)
    if values: print("D08_"+name+"_"+key.upper()+"="+values[-1])
if status!="0":
    codes=sorted(set(re.findall(r"\b(?:TS[0-9]{4}|D08_T3_[A-Z0-9_]+|MARKETOPS_T2_[A-Z0-9_]+|ERR_MODULE_NOT_FOUND|ERR_REQUIRE_ESM|EAI_AGAIN|ENOTFOUND|ECONNRESET|ENOMEM|ETIMEDOUT)\b",s)))
    print("D08_"+name+"_EXIT="+status)
    if codes: print("D08_"+name+"_CODES="+",".join(codes[:30]))
    # Paths relative to the checked-out site and diagnostic numbers only.
    for path,line,column,code in re.findall(r"(?m)^((?:src|t2-site-module)/[A-Za-z0-9_./$-]+)\(([0-9]+),([0-9]+)\): error (TS[0-9]+):",s)[:30]:
        print("D08_TYPES_LOCATION="+path+":"+line+":"+column+":"+code)
PY
  return "$status"
}
case "${1:-}" in
 source)
  test "$(git -C 'domain' rev-parse HEAD)" = '898431c5551e48f549d9136683407e27db6d3221'
test "$(git -C 'site' rev-parse HEAD)" = 'b94f0ca7ec1b07acd82176ee22d0486f20faa2c3'
test "$(git -C 't3' rev-parse HEAD)" = '55bce290ae6ae46504ce3952112d9ec80792b2a3'
test "$(git -C 'assistant' rev-parse HEAD)" = 'c9d83058f0b84f150379038819f3db7c680ce537'
test "$(git -C 't2' rev-parse HEAD)" = '49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7'
  test "$(git -C site rev-parse HEAD^{tree})" = '5c5bbcad6a3ebb5450b1781a08184f51650125bc'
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
  (cd domain && gate SUBJECT node --experimental-strip-types --test tests/*.test.mjs)
  cd site
  gate ARCHIVE node scripts/t3-platform-inputs.mjs verify "$archive"
  gate INSTALL npm ci --no-audit --no-fund
  gate TYPES npm run check:types
  gate ADAPTERS npm run test:d08:adapters
  gate ASSISTANT npm run test:d08:t3:assistant
  gate RETENTION npm run test:d08:t3:retention
  gate PRERENDER_CONTRACTS npm run test:d08:prerender
  gate LOCK npm run check:npm-lock
  gate HOST_ENTRY npm run check:t2:entry
  gate LINT npm run lint
  gate PASSPORT npm run test:d08:project-passport
  gate PACKAGER python -m unittest discover -s tests -p test_package_hosting.py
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
  gate DIST npm run build:t3:candidate -- "$RUNNER_TEMP/d08-host" "$RUNNER_TEMP/d08-kernel" "$archive" "$RUNNER_TEMP/d08-dist"
  python - "$RUNNER_TEMP/d08-dist" <<'PY'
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
  ;;
 *) exit 2;;
esac
