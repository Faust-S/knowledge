#!/usr/bin/env bash
# Final local packaging only. Never run in a public artifact-publishing workflow.
set -Eeuo pipefail
umask 077

SITE_SHA=d824fd618a3372c3f2689e7e0c268e370a14bc45
SITE_TREE=c4350fa9754c907de822d03d30f867d9c363f024
CORE_SHA=d055952b2fb56371dcf36559187d2afb9b70db89
ASSISTANT_SHA=c9d83058f0b84f150379038819f3db7c680ce537
KERNEL_SHA=49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7
INPUT_SHA=26b66018765d9e14a4188dc37eafbfba95c364463d9970515d2b470671a1e172
ZIP_SHA=576ae86f115c0356641cfd62deec697e426e0427487803eed6d13ba575f375ae
ZIP_BYTES=23976052
ZIP_FILES=1977

fail(){ printf 'D08_FINAL_PACKAGING=FAIL: %s\n' "$*" >&2; exit 1; }
[[ $# -eq 1 ]] || fail 'Usage: bash d08-final-package.sh NEW_OUTPUT_DIRECTORY'
for tool in git gh node npm python; do command -v "$tool" >/dev/null || fail "Missing $tool"; done
[[ $(node --version) == v22.16.0 ]] || fail 'Node 22.16.0 required'
python -c 'import sys; sys.exit(sys.version_info[:2] != (3, 12))' || fail 'Python 3.12 required'
chrome=$(command -v google-chrome || command -v chromium || true)
[[ -n $chrome ]] || fail 'Original build prerender needs installed Chrome or Chromium'
# Resolve only the parent. Do not follow an existing final symlink, including
# a dangling link: it is not a new delivery directory.
[[ ! -e $1 && ! -L $1 ]] || fail 'Output directory must not exist'
output=$(python -c 'from pathlib import Path; import sys; p=Path(sys.argv[1]); print(p.parent.resolve(strict=True) / p.name)' "$1")
[[ ! -e $output && ! -L $output ]] || fail 'Output directory must not exist'
[[ -d $(dirname "$output") ]] || fail 'Output parent directory must exist'

# Keep the local staging directory on the destination filesystem so that the
# verified delivery can be moved into place as a directory without copying.
scratch=$(mktemp -d "$(dirname "$output")/.marketops-042.XXXXXXXX")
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
checkout market-ops.ru "$SITE_SHA" "$scratch/site" 3
[[ $(git -C "$scratch/site" rev-parse 'HEAD^{tree}') == "$SITE_TREE" ]] || fail 'Wrong site tree'
checkout knowledge "$CORE_SHA" "$scratch/core" 1
checkout T3 "$ASSISTANT_SHA" "$scratch/assistant" 1
checkout T2 "$KERNEL_SHA" "$scratch/t2" 1

stage=platform-input
mkdir -- "$scratch/platform"
gh run download 47304096596 --repo Faust-S/knowledge --name iwxa-t3-041-stable-release-ready --dir "$scratch/platform"
input=$(python - "$scratch/platform" "$INPUT_SHA" <<'PY'
from pathlib import Path
import hashlib, sys
paths = [p for p in Path(sys.argv[1]).rglob('platform-inputs.zip') if p.is_file() and not p.is_symlink()]
if len(paths) != 1 or hashlib.sha256(paths[0].read_bytes()).hexdigest() != sys.argv[2]:
    raise SystemExit('D08_INPUT_ARCHIVE_IDENTITY=FAIL')
print(paths[0].resolve())
PY
)

stage=build
cd "$scratch/site"
npm ci --no-audit --no-fund
npm run check:t3:inputs -- "$input"
npm run prepare:t3:host -- "$scratch/core/packages/t3-core" "$scratch/host" "$input" "$scratch/assistant"
npm run prepare:t3:kernel -- "$scratch/t2" "$scratch/kernel" "$input"
npm run build -- "$scratch/host" "$scratch/kernel" "$input"
[[ -z $(git status --porcelain) ]] || fail 'Site changed during build'

stage=package
mkdir -- "$scratch/verified"
zip="$scratch/verified/MarketOps-hosting-${SITE_SHA:0:12}.zip"
manifest="${zip%.zip}.manifest.json"
python scripts/package-hosting.py --platform t3 --expected-head "$SITE_SHA" --output "$zip"

stage=verify
python - "$zip" "$manifest" "$SITE_SHA" "$ZIP_SHA" "$ZIP_BYTES" "$ZIP_FILES" <<'PY'
from pathlib import Path
import hashlib, json, sys, zipfile
archive, receipt = map(Path, sys.argv[1:3])
head, expected, size, count = sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6])
m = json.loads(receipt.read_text(encoding='utf-8'))
actual = hashlib.sha256(archive.read_bytes()).hexdigest()
if (actual != expected or archive.stat().st_size != size or
    m.get('site_head') != head or m.get('archive_sha256') != actual or
    m.get('archive_name') != archive.name or m.get('archive_bytes') != size or
    m.get('file_count') != count or m.get('verified_zip_readback') is not True or
    m.get('upload_performed') is not False):
    raise SystemExit('D08_FINAL_ARCHIVE_IDENTITY=FAIL')
with zipfile.ZipFile(archive) as z:
    names = z.namelist()
    if len(names) != count or len(set(names)) != count or z.testzip() is not None:
        raise SystemExit('D08_FINAL_ARCHIVE_READBACK=FAIL')
print('D08_FINAL_ARCHIVE_IDENTITY=PASS')
print('D08_FINAL_ZIP_SHA256=' + actual)
PY

stage=deliver
# Publish no artifact externally. The destination is a new local directory.
mv -T -n -- "$scratch/verified" "$output"
[[ ! -e "$scratch/verified" ]] || fail 'Output directory appeared during packaging'
printf 'D08_FINAL_PACKAGING=PASS\nSite HEAD: %s\nSite TREE: %s\nOutput: %s\n' "$SITE_SHA" "$SITE_TREE" "$output"
