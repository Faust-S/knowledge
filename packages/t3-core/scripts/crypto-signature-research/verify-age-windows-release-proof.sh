#!/usr/bin/env bash
# Public distribution provenance only. No private IWXA source, no keys
# other than the upstream PUBLIC signing keys, no product activation.
set -euo pipefail
umask 077
if [ "$#" -ne 3 ]; then
  echo 'usage: verify-age-windows-release-proof.sh ABSOLUTE_SIGSUM_VERIFY ARCHIVE PROOF' >&2
  exit 2
fi
verifier="$1"
archive="$2"
proof="$3"
[[ "$verifier" == /* && -x "$verifier" && -f "$archive" && -f "$proof" ]]
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
cat > "$work/age-sigsum-key.pub" <<'KEYS'
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIM1WpnEswJLPzvXJDiswowy48U+G+G1kmgwUE2eaRHZG
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAz2WM5CyPLqiNjk7CLl4roDXwKhQ0QExXLebukZEZFS
KEYS
python3 - "$archive" "$proof" <<'PY'
import hashlib,sys,zipfile
from pathlib import Path
a,p=map(Path,sys.argv[1:])
assert a.stat().st_size==20272849
assert p.stat().st_size==1921
assert hashlib.sha256(a.read_bytes()).hexdigest()=="127128b0b996b289f83515cf623665c720260cbfbb3546fbf5954e5f50b7b45f"
assert hashlib.sha256(p.read_bytes()).hexdigest()=="b126e9c46afc129590843203abe6774d81a4e973fc4d46bc835a1b00f6a68737"
print("EXACT_OFFICIAL_ARCHIVE_AND_PROOF=PASS")
with zipfile.ZipFile(a) as z:
    for name,pin in {"age.exe":"9524968f96e3295ff5366c722aa60270e6833f3e4f6886660558fba34fc377a7","age-keygen.exe":"79a2c0a7be8146525a883ce1e2614289f158bc33607e4d5d7f9b4cad6056ef43"}.items():
        rows=[i for i in z.infolist() if not i.is_dir() and i.filename.rsplit("/",1)[-1]==name]
        assert len(rows)==1 and rows[0].file_size<=64*1024*1024
        assert hashlib.sha256(z.read(rows[0])).hexdigest()==pin
        print("EXACT_PREVIOUSLY_TESTED_WINDOWS_EXE "+name+" "+pin)
PY
# Official upstream method, including log inclusion and witness policy.
"$verifier" -k "$work/age-sigsum-key.pub" -P 'sigsum-generic-2025-1' "$proof" < "$archive"
echo 'OFFICIAL_SIGSUM_RELEASE_PROOF=PASS'
# Verify a different byte stream under the very same authentic proof and
# trust inputs. A failure here is required; never publish a changed archive.
python3 - "$archive" "$work/changed.zip" <<'PY'
import sys
from pathlib import Path
b=bytearray(Path(sys.argv[1]).read_bytes())
b[len(b)//2]^=1
Path(sys.argv[2]).write_bytes(b)
PY
if "$verifier" -k "$work/age-sigsum-key.pub" -P 'sigsum-generic-2025-1' "$proof" < "$work/changed.zip"; then
  echo 'CHANGED_ARCHIVE_UNEXPECTEDLY_VERIFIED' >&2
  exit 1
fi
echo 'CHANGED_ARCHIVE_REJECTED=PASS'
echo 'IWXA_AGE_WINDOWS_RELEASE_PROVENANCE=PASS_SCOPED_SIGSUM_UPSTREAM_POLICY'
