#!/usr/bin/env python3
"""Check the HOP assistant lock before installing dependencies on the runner."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = "browser-local-inference/domain-assistant"
FILES = {"main.mjs", "field-policy.mjs", "skill-runtime.mjs", "device-policy.mjs"}

def require(ok, reason):
    if not ok:
        raise SystemExit(f"D09_GUIDE_ASSISTANT_PREFLIGHT={reason}")

def blob(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode("ascii") + data).hexdigest()

def git(root, obj):
    return subprocess.check_output(["git", "-C", str(root), "show", obj], stderr=subprocess.DEVNULL)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("site", type=Path)
    ap.add_argument("assistant", type=Path)
    ap.add_argument("site_sha")
    ap.add_argument("assistant_sha")
    ap.add_argument("core_sha")
    args = ap.parse_args()
    require(all(re.fullmatch(r"[a-f0-9]{40}", sha) for sha in (args.site_sha, args.assistant_sha, args.core_sha)), "INVALID_COMMIT")
    site = subprocess.check_output(["git", "-C", str(args.site), "rev-parse", "HEAD"], text=True).strip()
    assistant = subprocess.check_output(["git", "-C", str(args.assistant), "rev-parse", "HEAD"], text=True).strip()
    require(site == args.site_sha and assistant == args.assistant_sha, "CHECKOUT_MISMATCH")
    lock = json.loads(git(args.site, "HEAD:runtime/t3-platform/0.4.2/release.json"))
    require(lock.get("sourceRepository") == "Faust-S/knowledge" and lock.get("sourceCommit") == args.core_sha, "CORE_LOCK_MISMATCH")
    a = lock.get("assistant", {})
    require(a.get("sourceRepository") == "Faust-S/T3" and a.get("sourceRoot") == ROOT and a.get("sourceCommit") == assistant, "SOURCE_LOCK_MISMATCH")
    entries = a.get("files", [])
    require(len(entries) == len(FILES) and {e.get("path") for e in entries} == FILES, "FILE_SET_MISMATCH")
    for e in entries:
        require(blob(git(args.assistant, "HEAD:" + ROOT + "/" + e["path"])) == e.get("blob"), "FILE_HASH_MISMATCH")
    require(blob(git(args.site, "HEAD:public/assets/hop-assistant-skills.json")) == lock.get("skills", {}).get("blob"), "SKILLS_HASH_MISMATCH")
    print("D09_GUIDE_ASSISTANT_PREFLIGHT=PASS")

if __name__ == "__main__":
    main()
