#!/usr/bin/env bash
# Offline checks use a fake token, fake Git and fake retry delays.
set -euo pipefail
source_dir="$(cd "$(dirname "$0")" && pwd)"
script="$source_dir/d04-private-source-git-preflight.sh"
root="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}"/d04-git-preflight-test.XXXXXX)"
trap 'rm -rf -- "$root"' EXIT
mkdir -p "$root/bin"
cat >"$root/bin/git" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
[ "$GIT_TERMINAL_PROMPT" = 0 ] && [ "$GIT_CONFIG_COUNT" = 3 ] && [ "$GIT_CONFIG_VALUE_1" = '' ] && [ "$GIT_CONFIG_VALUE_2" = false ]
[ "$GIT_CONFIG_VALUE_0" = "AUTHORIZATION: basic $(printf 'x-access-token:test-only' | base64 | tr -d '\r\n')" ]
[ "$3" = ls-remote ] && [ "$4" = --exit-code ] && [ "$6" = HEAD ]
case "$5" in https://github.com/Faust-S/bazmed.ru.git|https://github.com/Faust-S/bazmed.git|https://github.com/Faust-S/T3.git) ;; *) exit 7 ;; esac
[ "${STUB_MODE:-ok}" != fail ] || exit 1
if [ "${STUB_MODE:-ok}" = malformed ]; then printf 'invalid HEAD\n'; else printf '%040d\tHEAD\n' 0; fi
STUB
printf '#!/bin/sh\nexit 0\n' >"$root/bin/sleep"
chmod +x "$root/bin/git" "$root/bin/sleep"
export PATH="$root/bin:$PATH" GH_TOKEN=test-only RUNNER_TEMP="$root"
args=(Faust-S/bazmed.ru Faust-S/bazmed Faust-S/T3)
bash -n "$script"
bash "$script" "${args[@]}" >"$root/result"
grep -q 'D04_DOMEN_ACCESS=PASS transport=GIT' "$root/result"
for mode in fail malformed; do
  if STUB_MODE="$mode" bash "$script" "${args[@]}" >"$root/result"; then exit 4; fi
  grep -q 'D04_DOMEN_ACCESS=DENIED' "$root/result"
done
if GH_TOKEN='' bash "$script" "${args[@]}" >"$root/result"; then exit 5; fi
grep -q 'D04_DOMEN_ACCESS=UNAVAILABLE' "$root/result"
if bash "$script" Faust-S/bazmed.ru Faust-S/bazmed other/repo >"$root/result"; then exit 6; fi
grep -q 'D04_DOMEN_ACCESS=BAD_SCOPE' "$root/result"
printf 'D04_GIT_PREFLIGHT_TESTS=5/5\n'
