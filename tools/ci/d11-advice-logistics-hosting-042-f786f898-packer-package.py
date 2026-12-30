from pathlib import Path
import hashlib,json,sys,zipfile
root=Path(sys.argv[1]).resolve(); output=Path(sys.argv[2]).resolve()
assert root.is_dir() and not output.is_relative_to(root) and not output.exists()
files={}
for p in root.rglob("*"):
    assert not p.is_symlink()
    if p.is_dir(): continue
    assert p.is_file()
    files[p.relative_to(root).as_posix()]=p
assert files and "index.html" in files and ".htaccess" in files
with zipfile.ZipFile(output,"x",zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for n,p in sorted(files.items()):z.write(p,n)
with zipfile.ZipFile(output) as z:
    assert len(z.namelist())==len(files) and set(z.namelist())==set(files) and z.testzip() is None
    for n,p in files.items():
        with z.open(n) as f,p.open("rb") as src:
            assert hashlib.file_digest(f,"sha256").digest()==hashlib.file_digest(src,"sha256").digest()
print("D11_HOSTING_PACKAGE=PASS",len(files),output.stat().st_size)
