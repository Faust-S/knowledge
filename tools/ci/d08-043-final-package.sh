#!/usr/bin/env bash
# Final local packaging only. Never run in a public artifact-publishing workflow.
set -Eeuo pipefail
umask 077

SITE_SHA=7d42a172c714ed947066fecfb9ae89a8be1b205e
SITE_TREE=90fd275b57831e2442fbb472b47f0ab49ecbfea6
CORE_SHA=100dcb40bfb95fbdd495a6b91c92dbc379e6e035
ASSISTANT_SHA=c9d83058f0b84f150379038819f3db7c680ce537
KERNEL_SHA=49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7
INPUT_SHA=9cc30f526d0ac4dd217a22fa9d5f735c1ff2a2bfbc7a0d97b869e3e64a83b0eb
QUALIFICATION_RUN=49395145142
QUALIFICATION_REQUEST=ced6aeea0d2d42a1c01f2d18727445e9d98b4fa3

fail(){ printf 'D08_FINAL_PACKAGING=FAIL: %s\n' "$*" >&2; exit 1; }
[[ $# -eq 1 ]] || fail 'Usage: bash d08-043-final-package.sh NEW_OUTPUT_DIRECTORY'
for tool in git gh node npm python unzip sha256sum; do command -v "$tool" >/dev/null || fail "Missing $tool"; done
[[ $(node --version) == v22.16.0 ]] || fail 'Node 22.16.0 required'
python -c 'import sys; sys.exit(sys.version_info[:2] != (3, 12))' || fail 'Python 3.12 required'
chrome=$(command -v google-chrome || command -v chromium || true)
[[ -n $chrome ]] || fail 'Original build prerender needs installed Chrome or Chromium'
# This file is deliberately inert until the exact successful qualification receipt
# is separately recorded after inspecting the completed CI. No fallback to 0.4.2.
receipt_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
qualification_receipt="$receipt_dir/d08-043-qualified-archive.json"
[[ -f "$qualification_receipt" && ! -L "$qualification_receipt" ]] || fail 'Qualification receipt not yet recorded'
[[ $(gh api "repos/Faust-S/knowledge/actions/runs/$QUALIFICATION_RUN" --jq '.conclusion') == success ]] || fail 'Exact qualification has not passed'
[[ $(gh api "repos/Faust-S/knowledge/actions/runs/$QUALIFICATION_RUN" --jq '.head_sha') == "$QUALIFICATION_REQUEST" ]] || fail 'Qualification request mismatch'
read -r ZIP_SHA ZIP_BYTES ZIP_FILES OFFLINE_SHA < <(python - "$qualification_receipt" "$SITE_SHA" "$SITE_TREE" "$QUALIFICATION_RUN" "$QUALIFICATION_REQUEST" <<'PY'
import json,re,sys
from pathlib import Path
m=json.loads(Path(sys.argv[1]).read_text())
assert m["schema"]=="marketops.qualified-hosting-archive.v1"
assert m["site"]==sys.argv[2] and m["tree"]==sys.argv[3]
assert m["qualificationRun"]==int(sys.argv[4]) and m["request"]==sys.argv[5]
assert m["conclusion"]=="success" and m["publicationAuthorized"] is False
assert set(m["gates"])=={"routerRelease","endpoints","archive","guideBrowser","guideEntry","cold","existingProjectBrowser","t0","d03ForeignPreview"}
assert all(v=="success" for v in m["gates"].values())
for k in ("archiveSha256","offlineManifestSha256"):
    assert re.fullmatch(r"[a-f0-9]{64}",m[k])
for k in ("archiveBytes","fileCount"):
    assert type(m[k]) is int and m[k]>0
print(m["archiveSha256"],m["archiveBytes"],m["fileCount"],m["offlineManifestSha256"])
PY
)
[[ $ZIP_SHA =~ ^[0-9a-f]{64}$ && $OFFLINE_SHA =~ ^[0-9a-f]{64}$ ]] || fail 'Missing qualified identities'

# Resolve only the parent. Do not follow an existing final symlink, including
# a dangling link: it is not a new delivery directory.
[[ ! -e $1 && ! -L $1 ]] || fail 'Output directory must not exist'
output=$(python -c 'from pathlib import Path; import sys; p=Path(sys.argv[1]); print(p.parent.resolve(strict=True) / p.name)' "$1")
[[ ! -e $output && ! -L $output ]] || fail 'Output directory must not exist'
[[ -d $(dirname "$output") ]] || fail 'Output parent directory must exist'

# Keep the local staging directory on the destination filesystem so that the
# verified delivery can be moved into place as a directory without copying.
scratch=$(mktemp -d "$(dirname "$output")/.marketops-043.XXXXXXXX")
stage=checkout
finish(){
  local rc=$?
  if ((rc == 0)); then
    rm -rf -- "$scratch"
  else
    printf 'D08_FINAL_PACKAGING=FAIL stage=%s\nLocal diagnostic directory: %s\n' "$stage" "$scratch" >&2
  fi
}
trap finish EXIT
export CI=true PYTHONDONTWRITEBYTECODE=1 PUPPETEER_SKIP_DOWNLOAD=true PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=true
export PUPPETEER_EXECUTABLE_PATH="$chrome" GIT_TERMINAL_PROMPT=0

checkout(){
  local repo=$1 pin=$2 dest=$3 depth=$4
  mkdir -- "$dest"
  git -C "$dest" init -q
  git -C "$dest" remote add origin "https://github.com/Faust-S/${repo}.git"
  git -C "$dest" fetch --quiet --no-tags --depth="$depth" origin "$pin"
  git -C "$dest" checkout --quiet --detach FETCH_HEAD
  [[ $(git -C "$dest" rev-parse HEAD) == "$pin" ]] || fail "Wrong checkout: $repo"
  [[ -z $(git -C "$dest" status --porcelain) ]] || fail "Dirty checkout: $repo"
}
checkout market-ops.ru "$SITE_SHA" "$scratch/site" 12
[[ $(git -C "$scratch/site" rev-parse 'HEAD^{tree}') == "$SITE_TREE" ]] || fail 'Wrong site tree'
checkout knowledge "$CORE_SHA" "$scratch/core" 1
checkout T3 "$ASSISTANT_SHA" "$scratch/assistant" 1
checkout T2 "$KERNEL_SHA" "$scratch/t2" 1

stage=platform-input
mkdir -- "$scratch/platform"
# Use the original owner-approved outer archive and its exact receipt.
[[ $(gh api repos/Faust-S/knowledge/actions/runs/48812869587 --jq '.conclusion') == success ]] || fail 'Original T3 qualification'
gh api repos/Faust-S/knowledge/actions/artifacts/16537559858/zip > "$scratch/platform/owner.zip"
printf '%s  %s\n' 3d452d512611c5f2c50cfac2903cba8dd6f5a8986c4c22753fa1ce36803c5a3a "$scratch/platform/owner.zip" | sha256sum -c --status
unzip -q "$scratch/platform/owner.zip" -d "$scratch/platform"
rm -f "$scratch/platform/owner.zip"
(cd "$scratch/platform" && sha256sum --check --status SHA256SUMS.txt)
input="$scratch/platform/platform-inputs.zip"
printf '%s  %s\n' "$INPUT_SHA" "$input" | sha256sum -c --status
python - "$scratch/platform/candidate-receipt.json" <<'PY'
import json,sys
from pathlib import Path
r=json.loads(Path(sys.argv[1]).read_text())
assert r["version"]=="0.4.4" and r["sourceCommit"]=="100dcb40bfb95fbdd495a6b91c92dbc379e6e035"
assert r["qualificationRun"]==48812869587
assert r["privateDomainIncluded"] is False and r["modelWeightsIncluded"] is False and r["originalKernelReleaseAccepted"] is True
assert r["archiveSha256"]=="9cc30f526d0ac4dd217a22fa9d5f735c1ff2a2bfbc7a0d97b869e3e64a83b0eb"
assert r["manifestSha256"]=="59960c6aed47a6aebbb55c9958c7282b70a7e13213a86c1ee715ea9ae37097c6"
PY

stage=build
cd "$scratch/site"
npm ci --no-audit --no-fund
npm run check:t3:inputs -- "$input"
npm run prepare:t3:host -- "$scratch/core/packages/t3-core" "$scratch/host" "$input" "$scratch/assistant"
npm run prepare:t3:kernel -- "$scratch/t2" "$scratch/kernel" "$input"
npm run check:t3:host -- "$scratch/host"
npm run retain:t3:inputs -- "$scratch/host" "$scratch/kernel" "$input"
npm run check:t3:retained
npm run build
npm run check:no-localhost
node scripts/verify-d08-t3-044-reviewed-endpoints.mjs dist
node scripts/verify-d08-public-router-release.mjs
[[ -z $(git status --porcelain) ]] || fail 'Site changed during build'

stage=package
mkdir -- "$scratch/verified"
zip="$scratch/verified/MarketOps-hosting-${SITE_SHA:0:12}.zip"
manifest="${zip%.zip}.manifest.json"
python scripts/package-hosting.py --platform t3 --expected-head "$SITE_SHA" --output "$zip"

stage=verify
python - "$zip" "$manifest" "$SITE_SHA" "$ZIP_SHA" "$ZIP_BYTES" "$ZIP_FILES" "$OFFLINE_SHA" <<'PY'
from pathlib import Path
import hashlib, json, sys, zipfile
archive, receipt = map(Path, sys.argv[1:3])
head, expected, size, count, offline = sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), sys.argv[7]
m = json.loads(receipt.read_text(encoding='utf-8'))
actual = hashlib.sha256(archive.read_bytes()).hexdigest()
if (actual != expected or archive.stat().st_size != size or
    m.get('site_head') != head or m.get('archive_sha256') != actual or
    m.get('archive_name') != archive.name or m.get('archive_bytes') != size or
    m.get('file_count') != count or m.get('offline_manifest_sha256') != offline or m.get('verified_zip_readback') is not True or
    m.get('upload_performed') is not False):
    raise SystemExit('D08_FINAL_ARCHIVE_IDENTITY=FAIL')
with zipfile.ZipFile(archive) as z:
    names = z.namelist()
    if len(names) != count or len(set(names)) != count or z.testzip() is not None or hashlib.sha256(z.read('t3-offline-manifest.json')).hexdigest() != offline:
        raise SystemExit('D08_FINAL_ARCHIVE_READBACK=FAIL')
print('D08_FINAL_ARCHIVE_IDENTITY=PASS')
print('D08_FINAL_ZIP_SHA256=' + actual)
PY

stage=deliver
# Publish no artifact externally. The destination is a new local directory.
mv -T -n -- "$scratch/verified" "$output"
[[ ! -e "$scratch/verified" ]] || fail 'Output directory appeared during packaging'
printf 'D08_FINAL_PACKAGING=PASS\nSite HEAD: %s\nSite TREE: %s\nOutput: %s\n' "$SITE_SHA" "$SITE_TREE" "$output"
