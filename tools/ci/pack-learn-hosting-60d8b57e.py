"""Package exactly the already-audited public dist, never the source checkout."""
import hashlib
import json
import os
from pathlib import Path
import zipfile

root = Path("dist").resolve(strict=True)
out = Path("delivery")
out.mkdir(exist_ok=True)
archive = out / os.environ["ARCHIVE_NAME"]
assert not archive.exists()
assert not root.is_symlink()
files = sorted(p for p in root.rglob("*") if p.is_file())
assert all(not p.is_symlink() for p in root.rglob("*"))
names = [p.relative_to(root).as_posix() for p in files]
assert len(names) == len(set(names)) == 1176
assert sum(n.endswith(".html") for n in names) == 487
assert {"index.html", ".htaccess", "workspace/index.html",
        "D01_SITE_BUILD_MANIFEST.json", "t3-offline-manifest.json"} <= set(names)
assert not any(n.startswith(("dist/", ".git/", "node_modules/")) for n in names)
manifest = json.loads((root / "D01_SITE_BUILD_MANIFEST.json").read_text(encoding="utf-8"))
assert manifest["status"] == "BUILT_NOT_QUALIFIED"
assert manifest["platform"]["version"] == "0.4.0"
assert manifest["pages"] == 487
assert manifest["origin"] == "https://learn.iwxa.ru"
assert manifest["browserAcceptance"] == "NOT_RUN"

def digest(p):
    with p.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()

original = {n: (p.stat().st_size, digest(p)) for n, p in zip(names, files)}
with zipfile.ZipFile(archive, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for n, p in zip(names, files):
        z.write(p, n)

with zipfile.ZipFile(archive, "r") as z:
    infos = z.infolist()
    assert z.testzip() is None
    assert [i.filename for i in infos] == names
    for i in infos:
        assert not i.is_dir()
        size, sha = original[i.filename]
        assert i.file_size == size
        with z.open(i) as f:
            assert hashlib.file_digest(f, "sha256").hexdigest() == sha

assert all(original[n] == (p.stat().st_size, digest(p)) for n, p in zip(names, files))
size = archive.stat().st_size
assert 0 < size < 95 * 1024 * 1024
sha = digest(archive)
receipt = {
    "status": "VERIFIED_HOSTING_ARCHIVE_NOT_PRODUCT_ACCEPTED",
    "source_commit": os.environ["SITE_PIN"],
    "qualification_run": 46498255401,
    "packaging_run": int(os.environ["GITHUB_RUN_ID"]),
    "platform": "0.4.0",
    "kernel": "0.3.6",
    "runtime_contract": "1.3.0",
    "origin": manifest["origin"],
    "file": archive.name,
    "archive_bytes": size,
    "sha256": sha,
    "files": len(names),
    "html": 487,
    "dist_bytes": sum(x[0] for x in original.values()),
    "htaccess_files": sum(Path(n).name == ".htaccess" for n in names),
    "zip_crc": "PASS",
    "all_entry_sha256": "PASS",
    "root_layout": "webroot contents, no dist/ prefix",
    "browserAcceptance": "NOT_RUN"
}
Path(str(archive) + ".sha256").write_text(sha + "  " + archive.name + "\n", encoding="ascii")
Path(str(archive) + ".receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
print("D01_HOSTING_ARCHIVE=" + json.dumps(receipt, separators=(",", ":")))
