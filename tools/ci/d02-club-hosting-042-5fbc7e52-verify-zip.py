from pathlib import PurePosixPath,Path
from zipfile import ZipFile
import re,stat,sys,json
p=Path(sys.argv[1])
with ZipFile(p) as z:
    names=z.namelist(); files={x.filename for x in z.infolist() if not x.is_dir()}
    if len(names)!=len(set(names)) or z.testzip() is not None: raise SystemExit("D02_ZIP_INTEGRITY")
    for i in z.infolist():
        n=i.filename; parts=PurePosixPath(n).parts
        if not n or n.startswith(("/", "\\")) or "\\" in n or ".." in parts or stat.S_ISLNK(i.external_attr>>16): raise SystemExit("D02_ZIP_UNSAFE_PATH")
        if any(k in {".git",".github","node_modules","__tests__","tests","qa","handoff"} for k in parts): raise SystemExit("D02_ZIP_DEVELOPMENT")
    required={"index.html","404.html",".htaccess","sitemap.xml","robots.txt","workspace/index.html","t3-domain-mode.mjs","t3-sw.js","t3-offline-manifest.json","google16dce79d77367d6f.html","yandex_7b42e4275da375b4.html"}
    if not required<=files: raise SystemExit("D02_ZIP_REQUIRED")
    html=[n for n in files if n.endswith(".html")]
    # Private signed and lifecycle realms are excluded from public discovery.
    public=[n for n in html if n not in {"404.html","workspace/signed-workspace.html","workspace/isolated-signed-workspace.html","workspace/trusted-kernel-realm.html","workspace/exchange/index.html","workspace/lifecycle/index.html","workspace/trash/index.html"}]
    if not public or any(re.search(rb'<meta\b(?=[^>]*\bname\s*=\s*["\']?(?:robots|googlebot|yandex))[^>]*\bnoindex\b',z.read(n),re.I) for n in public): raise SystemExit("D02_PUBLIC_NOINDEX")
    print("D02_ZIP="+json.dumps(dict(files=len(files),pages=len(html),public_pages=len(public),bytes=p.stat().st_size)))
