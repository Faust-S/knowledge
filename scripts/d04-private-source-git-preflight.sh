#!/usr/bin/env bash
# Check the already authorized Git read path, not the separate REST quota.
# No credential changes, source publication, or fallback to another token.
set +x
set -euo pipefail
marker=D04_DOMEN_ACCESS
if [ -z "${GH_TOKEN:-}" ]; then
  printf '%s=UNAVAILABLE\n' "$marker"
  exit 1
fi
if [ "$#" -ne 3 ]; then
  printf '%s=BAD_SCOPE\n' "$marker"
  exit 1
fi
case "$1:$2:$3" in
  Faust-S/bazmed.ru:Faust-S/bazmed:Faust-S/T3) ;;
  *) printf '%s=BAD_SCOPE\n' "$marker"; exit 1 ;;
esac
scratch="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}"/d04-git-access.XXXXXX)"
trap 'rm -rf -- "$scratch"' EXIT
chmod 700 "$scratch"
auth="$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\r\n')"
for repo in "$@"; do
  ok=0
  for attempt in 1 2 3; do
    if GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0 \
      GIT_CONFIG_COUNT=3 \
      GIT_CONFIG_KEY_0=http.https://github.com/.extraheader \
      GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $auth" \
      GIT_CONFIG_KEY_1=credential.helper GIT_CONFIG_VALUE_1='' \
      GIT_CONFIG_KEY_2=http.followRedirects GIT_CONFIG_VALUE_2=false \
      git -C "$scratch" ls-remote --exit-code "https://github.com/$repo.git" HEAD >"$scratch/head" 2>"$scratch/error" \
      && grep -Eq '^[0-9a-f]{40}[[:space:]]+HEAD$' "$scratch/head"; then
      ok=1
      break
    fi
    printf '%s_CHECK_FAILED repo=%s attempt=%s transport=GIT\n' "$marker" "$repo" "$attempt"
    if [ "$attempt" -lt 3 ]; then sleep "$((attempt * 3))"; fi
  done
  if [ "$ok" -ne 1 ]; then
    printf '%s=DENIED repo=%s\n' "$marker" "$repo"
    exit 1
  fi
done
printf '%s=PASS transport=GIT\n' "$marker"
