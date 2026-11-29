#!/usr/bin/env bash
# Only the owner-authorized, exact private D06 production-input test branch is a destination.
# Called only in a dedicated CI step with GH_TOKEN supplied by existing DOMEN.
set -euo pipefail
set +x
unset GIT_TRACE GIT_TRACE_PACKET GIT_TRACE_CURL GIT_CURL_VERBOSE GIT_TRACE2 GIT_TRACE2_EVENT GH_DEBUG
export GIT_TERMINAL_PROMPT=0
repo=Faust-S/komplektovod.ru
url=https://github.com/Faust-S/komplektovod.ru.git
target=refs/heads/test/2026-11-29-d06-p0-production-inputs-61db1991
fail() { printf 'D06_T3_PRIVATE_TRANSPORT=%s\n' "$1" >&2; exit 1; }
classify() {
  local file="$1"
  if grep -Eiq 'GH001|large files detected|exceeds GitHub.s file size limit' "$file"; then echo FILE_SIZE
  elif grep -Eiq 'GH006|GH013|repository rule|protected branch|push declined due to repository rule' "$file"; then echo BRANCH_RULE
  elif grep -Eiq 'non-fast-forward|fetch first|stale info' "$file"; then echo HEAD_CONFLICT
  elif grep -Eiq '401|bad credentials|authentication failed|invalid username or token|could not read Username|could not read Password' "$file"; then echo AUTHENTICATION
  elif grep -Eiq '403|write access .*not granted|permission .*denied|resource not accessible|not permitted|insufficient permission' "$file"; then echo WRITE_PERMISSION
  elif grep -Eiq 'repository not found|404' "$file"; then echo REPOSITORY_ACCESS
  elif grep -Eiq 'could not resolve host|failed to connect|connection reset|timed out|TLS|SSL' "$file"; then echo NETWORK
  else echo UNCLASSIFIED
  fi
}
mode="${1:-}"
expected="${2:-}"
if [[ "$mode" == classify ]]; then
  [[ -f "$expected" ]] || fail CLASSIFY_INPUT
  classify "$expected"
  exit 0
fi
[[ "$mode" == preflight || "$mode" == publish ]] || fail MODE
[[ "$expected" =~ ^[0-9a-f]{40}$ ]] || fail EXPECTED_HEAD
[[ -n "${GH_TOKEN:-}" ]] || fail EXISTING_TOKEN_MISSING
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# Authenticate to the exact authorized private HTTPS repository with DOMEN.
# Clear inherited host AND repository-specific headers; a host-only reset
# does not necessarily discard a more specific cached authorization header.
# The derived Basic header is passed only in the child process environment.
# Never print credentials, enable tracing, follow redirects or retry denial.
git_private() {
  local auth
  auth="$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\r\n')" || return 1
  D06_GIT_AUTHORIZATION="Authorization: Basic $auth" GIT_ASKPASS=/bin/false \
    git -c credential.helper= -c credential.interactive=false -c core.askPass=/bin/false \
      -c http.extraheader= -c http.https://github.com/.extraheader= \
      -c "http.$url.extraheader=" \
      --config-env="http.$url.extraheader=D06_GIT_AUTHORIZATION" \
      -c http.followRedirects=false -c http.sslVerify=true "$@"
}
# Distinguish a metadata read error from a rejected write. Do not proceed
# to any push attempt unless the same credential passes this check.
metadata_code=0
gh api --include "repos/$repo" > "$tmp/repo-http" 2> "$tmp/api" || metadata_code=$?
script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
if ! node "$script_dir/d06-private-repo-metadata.mjs" "$tmp/repo-http" "$tmp/api" "$metadata_code" "$tmp/repo"; then
  fail API_METADATA_CHECK
fi
IFS=$'\t' read -r private push < "$tmp/repo"
[[ "$private" == true ]] || fail DESTINATION_NOT_PRIVATE
printf 'D06_T3_PRIVATE_API_PUSH=%s\n' "$([[ "$push" == true ]] && echo TRUE || { [[ "$push" == false ]] && echo FALSE || echo UNKNOWN; })"
[[ "$push" != false ]] || fail WRITE_PERMISSION
remote_head() {
  local output
  if ! output="$(git_private ls-remote --exit-code "$url" "$target" 2> "$tmp/remote")"; then
    fail "READ_$(classify "$tmp/remote")"
  fi
  [[ "$output" =~ ^([0-9a-f]{40})[[:space:]]refs/heads/test/2026-11-29-d06-p0-production-inputs-61db1991$ ]] || fail READBACK_FORMAT
  printf '%s\n' "${BASH_REMATCH[1]}"
}
observed="$(remote_head)" || exit 1
[[ "$observed" == "$expected" ]] || fail HEAD_CONFLICT
if [[ "$mode" == preflight ]]; then
  [[ "$(git rev-parse HEAD)" == "$expected" ]] || fail LOCAL_HEAD
  # No reference or file is changed by this operation.
  if ! git_private push --dry-run "$url" "HEAD:$target" > "$tmp/push" 2>&1; then
    fail "DRY_RUN_$(classify "$tmp/push")"
  fi
  printf 'D06_T3_PRIVATE_RECEIVE_PACK=PASS\n'
  exit 0
fi
candidate="${3:-}"
[[ "$candidate" =~ ^[0-9a-f]{40}$ && "$candidate" != "$expected" ]] || fail CANDIDATE
[[ "$(git rev-parse HEAD)" == "$candidate" ]] || fail LOCAL_HEAD
git merge-base --is-ancestor "$expected" "$candidate" || fail NOT_FAST_FORWARD
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || fail TRACKED_SOURCE_DIRTY
# Never force or push any additional branch/tag. If the remote changed after
# preflight Git itself must reject the non-fast-forward.
if ! git_private push "$url" "HEAD:$target" > "$tmp/push" 2>&1; then
  fail "PUSH_$(classify "$tmp/push")"
fi
observed="$(remote_head)" || exit 1
[[ "$observed" == "$candidate" ]] || fail POST_PUSH_READBACK
printf 'D06_T3_PRIVATE_RETAINED_COMMIT=%s\n' "$candidate"
printf 'D06_T3_PRIVATE_TRANSPORT=PASS\n'
