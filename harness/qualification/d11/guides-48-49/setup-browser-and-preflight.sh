set -euo pipefail
umask 077
stage=PLATFORM
trap 'rc=$?; if [ "$rc" -ne 0 ]; then printf "D11_MAC_SETUP=FAIL %s\n" "$stage"; fi' EXIT
test "$(uname -s)/$(uname -m)" = Darwin/arm64
runtime="$(mktemp -d "$RUNNER_TEMP/d11-mac-gpu-runtime.XXXXXXXX")"
runtime="$(cd -P "$runtime" && pwd -P)"
cache="$runtime/chrome"
mkdir -m 700 "$cache"
stage=SITE_IDENTITY
test "$(git rev-parse HEAD)" = "$D11_EXPECTED_SOURCE"
test "$(git rev-parse HEAD^{tree})" = "$D11_EXPECTED_TREE"
test -z "$(git status --porcelain)"
stage=SITE_LOCK_HASH
printf '%s  %s\n' a07dfc537ce7064170a72594a4a9243fb60f47cfd3fc2b673ac686b4e4912b04 package-lock.json | shasum -a 256 --check --status
echo D11_MAC_SETUP=PASS SITE_LOCK_HASH
stage=NPM_CI
npm ci --ignore-scripts --no-audit --no-fund > "$runtime/deps.log" 2>&1
echo D11_MAC_SETUP=PASS NPM_CI
stage=DRIVER_PIN
node -e 'const p=require("puppeteer-core/package.json"); if(p.version!=="25.13.0")process.exit(1); const b=require("@puppeteer/browsers"); if(b.detectBrowserPlatform()!==b.BrowserPlatform.MAC_ARM)process.exit(1);'
echo D11_MAC_SETUP=PASS DRIVER_PIN
stage=TEST_BROWSER_INSTALL
test -x node_modules/.bin/browsers
./node_modules/.bin/browsers install chrome@155.0.8059.39 --platform mac_arm --path "$cache" > "$runtime/browser-install.log" 2>&1
stage=TEST_BROWSER_PIN
chrome="$(node -e 'const b=require("@puppeteer/browsers"), fs=require("node:fs"); console.log(fs.realpathSync(b.computeExecutablePath({cacheDir:process.argv[1],platform:b.BrowserPlatform.MAC_ARM,browser:b.Browser.CHROME,buildId:"155.0.8059.39"})))' "$cache")"
case "$chrome" in "$cache"/*/Google\ Chrome\ for\ Testing.app/Contents/MacOS/Google\ Chrome\ for\ Testing) ;; *) exit 1;; esac
test -x "$chrome"
installed="$( "$chrome" --version 2>"$runtime/browser-version.log" )"
[[ "$installed" =~ ^Google\ Chrome(\ for\ Testing)?\ 155\.0\.8059\.39$ ]]
binary_sha="$(shasum -a 256 "$chrome" | cut -d' ' -f1)"
[[ "$binary_sha" =~ ^[a-f0-9]{64}$ ]]
echo D11_MAC_SETUP=PASS TEST_BROWSER_PIN_155_0_8059_39
stage=NEUTRAL_PROBE
ln -s "$PWD/node_modules" "$runtime/node_modules"
cp "$GITHUB_WORKSPACE/harness/qualification/d11/guides-48-49/preflight.mjs" "$runtime/preflight.mjs"
D11_CHROMIUM="$chrome" node "$runtime/preflight.mjs" > "$runtime/preflight.log" 2>&1 || {
  grep -E '^D11_GPU_PREFLIGHT=FAIL [A-Z0-9_]+$|^D11_GPU_PREFLIGHT_CLEANUP=FAIL$' "$runtime/preflight.log" || true
  exit 1
}
grep -x 'D11_GPU_PREFLIGHT=PASS nonfallback-reported shader-f16 compute-readback' "$runtime/preflight.log"
stage=EXPORT_CHECKED_BROWSER
printf 'D11_CHROMIUM=%s\nD11_CHROMIUM_SHA256=%s\n' "$chrome" "$binary_sha" >> "$GITHUB_ENV"
