"""Package only the verified deployment directory, never checkout source."""
from pathlib import Path
import hashlib
import stat
import sys
import zipfile

root = Path(sys.argv[1]).resolve(strict=True)
out = Path(sys.argv[2])
required = ("index.html", "workspace/index.html", "workspace/exchange/index.html",
            "workspace/lifecycle/index.html", "t3-offline-manifest.json",
            "_iwxa/runtime/0.3.6/runtime.js")
assert all((root / p).is_file() for p in required)
assert not (root / "_iwxa/diagnostics").exists()
rows = []
for p in sorted(root.rglob("*")):
    assert not p.is_symlink()
    if p.is_dir():
        continue
    assert stat.S_ISREG(p.stat().st_mode)
    name = p.relative_to(root).as_posix()
    assert not any(part in (".git", "node_modules") or part.startswith(".env") for part in Path(name).parts)
    assert not name.endswith((".map", ".log"))
    rows.append((p, name))
assert rows
with zipfile.ZipFile(out, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for p, name in rows:
        z.write(p, name)
with zipfile.ZipFile(out) as z:
    assert len(z.infolist()) == len(rows) and z.testzip() is None
    assert set(z.namelist()) == {name for p, name in rows}
    for p, name in rows:
        assert hashlib.sha256(z.read(name)).digest() == hashlib.sha256(p.read_bytes()).digest()
with out.open("rb") as f:
    print("D11_DELIVERY_ZIP_SHA256=" + hashlib.file_digest(f, "sha256").hexdigest())
print("D11_DELIVERY_FILES=" + str(len(rows)))
print("D11_DELIVERY_ZIP_BYTES=" + str(out.stat().st_size))
