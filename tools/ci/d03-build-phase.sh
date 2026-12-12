#!/usr/bin/env bash
# Only bounded public evidence; full private logs are removed by the existing cleanup.
set -euo pipefail
umask 077
stage="$RUNNER_TEMP/d03-journey"
phase() {
  local label="$1" deadline="$2"; shift 2
  echo "D03_PHASE_BEGIN=$label"
  local start=$SECONDS
  if timeout --signal=TERM --kill-after=30s "${deadline}m" "$@" 2>&1 | tee "$stage/$label.log" | awk '/^PRERENDER_PROGRESS completed=[0-9]+ total=[0-9]+ ok=[0-9]+ fail=[0-9]+ workers=[0-9]+$/ || /^PUBLIC_SHELL_STYLES_PREFLIGHT=PASS$/ || /^ARTBAZY_KERNEL_PREFLIGHT=PASS$/ || /^ARTBAZY_KERNEL_(PREFLIGHT|FINAL)_STAGE=[A-Z0-9_]+$/ {print;fflush()}'; then
    echo "$label=PASS"
    echo "D03_PHASE_SECONDS=$label:$((SECONDS-start))"
  else
    local code=$?
    echo "D03_PHASE_EXIT=$label:$code"
    echo "$label=FAIL"
    echo "D03_PHASE_SECONDS=$label:$((SECONDS-start))"
    node --input-type=module - "$stage/$label.log" <<'JS'
import {readFileSync} from 'node:fs';
const s=readFileSync(process.argv[2],'utf8');
for(const c of [...new Set(s.match(/\b(?:ARTBAZY_[A-Z0-9_]{3,100}|T3_[A-Z0-9_]{3,100}|T2_[A-Z0-9_]{3,100}|TS[0-9]{4}|ERR_[A-Z0-9_]{3,80}|PASSPORT_INVALID|UNKNOWN_SERVICE|ORIGIN_MISMATCH|MISSING_LEVEL|ConnectError|SyntaxError|AssertionError|TypeError|ReferenceError)\b/g)||[])].slice(0,50))console.log('ERROR_CODE='+c);
const categories=[['INSTALL',/npm ERR!|npm error|bun install/i],['VITE',/RollupError|Build failed|Could not resolve/i],['PRE_RENDER',/\[prerender:fail\]|TimeoutError|Waiting failed/i],['OOM',/heap out of memory|SIGKILL|Killed/i],['BROWSER_RENDERER',/Failed to launch|Could not find Chrome|browser is not installed/i]];
for(const [name,re] of categories)if(re.test(s))console.log('BUILD_CATEGORY='+name);
for(const m of s.matchAll(/^PRERENDER_PROGRESS completed=(\d+) total=(\d+) ok=(\d+) fail=(\d+) workers=(\d+)$/gm))console.log('PRERENDER_PROGRESS='+m.slice(1).join('/'));
JS
    return 1
  fi
}

phase "$@"
