"""Verify an exact public checkpoint; download only with explicit authorization."""
import argparse
import hashlib
import json
import os
import pathlib
import shutil
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent
MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
REV = "c89bee90d9f811437d9735454613c35b4a3c4dc8"
WEIGHT = "fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe"
FILES = ("LICENSE", "README.md", "config.json", "generation_config.json", "merges.txt", "model.safetensors", "tokenizer.json", "tokenizer_config.json", "vocab.json")


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def verify_payload(snapshot, files):
    require(snapshot.is_dir() and not snapshot.is_symlink(), "snapshot directory missing or symlink")
    for name, expected in files.items():
        require(pathlib.Path(name).name == name and name not in (".", ".."), "unsafe file name")
        p = snapshot / name
        require(p.is_file() and not p.is_symlink(), "missing or symlink: " + name)
        require(p.stat().st_size == expected["bytes"], "size mismatch: " + name)
        require(digest(p) == expected["sha256"], "SHA-256 mismatch: " + name)


def load_manifest():
    m = json.loads((ROOT / "checkpoint-manifest.json").read_text(encoding="utf-8"))
    require(m["model"] == MODEL and m["revision"] == REV and m["license"] == "apache-2.0", "checkpoint identity")
    require(set(m["files"]) == set(FILES), "file set")
    require(m["files"]["model.safetensors"] == {"bytes": 988097824, "sha256": WEIGHT}, "weight identity")
    return m


def verify_snapshot(out, manifest):
    verify_payload(out / "snapshot", manifest["files"])
    require("Apache License" in (out / "snapshot" / "LICENSE").read_text(encoding="utf-8"), "license")
    temp = out / "manifest.json.tmp"
    temp.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    temp.replace(out / "manifest.json")
    print("CHECKPOINT_PAYLOAD_VERIFIED", len(FILES), flush=True)


def acquire(out):
    manifest = load_manifest()
    # Reuse only a complete verified local copy; no requests are sent in this case.
    if (out / "snapshot").exists():
        verify_snapshot(out, manifest)
        return
    token = os.environ.get("HF_TOKEN", "").strip()
    require(bool(token), "HF_TOKEN is not configured; no remote request made")
    from huggingface_hub import snapshot_download
    out.mkdir(parents=True, exist_ok=True)
    # Staging is not accepted as a verified snapshot after a failed download.
    stage = pathlib.Path(tempfile.mkdtemp(prefix="hf-stage-", dir=out))
    try:
        try:
            snapshot_download(MODEL, revision=REV, local_dir=stage, allow_patterns=list(FILES), token=token, max_workers=1)
        except Exception as exc:
            response = getattr(exc, "response", None)
            status = getattr(response, "status_code", None)
            # Do not print exception text, URLs, headers or credentials. No retry loop.
            raise RuntimeError(f"Official authenticated acquisition failed ({type(exc).__name__}, HTTP {status}); stopped") from None
        verify_payload(stage, manifest["files"])
        require("Apache License" in (stage / "LICENSE").read_text(encoding="utf-8"), "license")
        stage.rename(out / "snapshot")
        verify_snapshot(out, manifest)
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def self_test():
    with tempfile.TemporaryDirectory() as tmp:
        p = pathlib.Path(tmp) / "snapshot"
        p.mkdir()
        f = p / "fixture.bin"
        data = b"public neutral verification fixture"
        expected = {f.name: {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}}
        f.write_bytes(data)
        verify_payload(p, expected)
        tests = 1
        for change in (b"x" * len(data), b"short", None):
            if change is None:
                f.unlink()
            else:
                f.write_bytes(change)
            try:
                verify_payload(p, expected)
            except RuntimeError:
                tests += 1
            else:
                raise RuntimeError("accepted corrupted fixture")
        target = p / "target.bin"
        target.write_bytes(data)
        f.symlink_to(target)
        try:
            verify_payload(p, expected)
        except RuntimeError:
            tests += 1
        else:
            raise RuntimeError("accepted symlink")
        try:
            verify_payload(p, {"../escape": expected[f.name]})
        except RuntimeError:
            tests += 1
        else:
            raise RuntimeError("accepted traversal")
    load_manifest()
    print("VERIFIER_SELF_TEST", tests, flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["check", "offline", "authorized"])
    ap.add_argument("out", nargs="?", type=pathlib.Path)
    a = ap.parse_args()
    if a.mode == "check":
        self_test()
    else:
        require(a.out is not None, "output directory")
        if a.mode == "offline":
            verify_snapshot(a.out, load_manifest())
        else:
            acquire(a.out)
