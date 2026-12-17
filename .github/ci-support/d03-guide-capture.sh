#!/usr/bin/env bash
set -euo pipefail
umask 077
stage="$RUNNER_TEMP/d03-host-types"
root="$(realpath "$GITHUB_WORKSPACE/private-site")"
external="$RUNNER_TEMP/d03-guide-encrypted"
test "$#" -eq 2
test "$(realpath "$1")" = "$root/scripts/accept-artbazy-cabinet-firefox.py"
candidate="$(realpath "$2")"
token="$(node -p 'const v=require(process.argv[1]).token;if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v))process.exit(1);v' "$root/audit-runtime/release-lock/owner.json")"
test "$candidate" = "$root/audit-runtime/release-$token/candidate"
test "$(git -C "$root" rev-parse HEAD)" = "$SITE_PIN"
test -s "$candidate/index.html"
test -s "$candidate/workspace/index.html"
test -s "$candidate/t3-offline-manifest.json"
test -s "$candidate/_iwxa/current.json"
test -z "$(find "$candidate" ! -type f ! -type d -print -quit)"
verify="$(openssl x509 -in "$stage/guide-delivery.pem" -noout -fingerprint -sha256 |cut -d= -f2|tr -d :|tr A-F a-f)"
test "$verify" = '78030c439e46c9d5a912934ab72f8cbe01ea63ee6181fbcf6fc69674429a2f06'
openssl x509 -in "$stage/guide-delivery.pem" -noout -checkend 0 >/dev/null
mkdir -m 0700 "$external"
plain="$(mktemp "$stage/guides.XXXXXXXX.tar.gz")"
trap 'rm -f -- "$plain" "$external/artbazy-guide-preview.cms.tmp"' EXIT
tar -C "$candidate" -czf "$plain" .
test -s "$plain"
openssl cms -encrypt -binary -aes-256-gcm -in "$plain" -outform DER -out "$external/artbazy-guide-preview.cms.tmp" -recip "$stage/guide-delivery.pem" -keyopt rsa_padding_mode:oaep -keyopt rsa_oaep_md:sha256 -keyopt rsa_mgf1_md:sha256
test -s "$external/artbazy-guide-preview.cms.tmp"
mv -- "$external/artbazy-guide-preview.cms.tmp" "$external/artbazy-guide-preview.cms"
node --input-type=module - "$plain" "$external" "$verify" <<'NODE'
import {createHash} from 'node:crypto';
import {createReadStream,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [archive,dir,certificateSha256]=process.argv.slice(2);
async function identity(p){
 const hash=createHash('sha256');for await(const chunk of createReadStream(p))hash.update(chunk);
 return {bytes:statSync(p).size,sha256:hash.digest('hex')};
}
const env=process.env;
const receipt={schema:'IWXA_D03_GUIDE_TEST_SNAPSHOT/1',status:'PREVIEW_ONLY_NOT_RELEASED',site:env.SITE_PIN,siteTree:env.SITE_TREE,core:env.CORE_PIN,assistant:env.ASSISTANT_PIN,t2:env.T2_PIN,control:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,runAttempt:env.GITHUB_RUN_ATTEMPT,certificateSha256,archive:await identity(archive),encrypted:await identity(join(dir,'artbazy-guide-preview.cms'))};
writeFileSync(join(dir,'receipt.json'),JSON.stringify(receipt)+'\n',{flag:'wx'});
NODE
rm -f -- "$plain"
echo GUIDE_SNAPSHOT_ENCRYPTED=YES
"$stage/venv/bin/python" "$stage/firefox-catalog.py" "$candidate" "$root"
printf '%s\n' 'ENCRYPTED_COPY_AND_FIREFOX_COMPLETE' > "$stage/guide-preview-stop"
exit 86

