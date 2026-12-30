from pathlib import PurePosixPath,Path
from zipfile import ZipFile
import re,stat,sys,json
from html.parser import HTMLParser
from xml.etree import ElementTree
PUBLIC_GLOSSARY="glossary/handoff/index.html"
PUBLIC_GLOSSARY_URL="https://market-ops.ru/glossary/handoff/"
class HandoffGlossary(HTMLParser):
    def __init__(self):
        super().__init__(); self.article=False; self.canonical=False
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="article" and a.get("data-glossary-term")=="handoff": self.article=True
        if tag=="link" and a.get("rel")=="canonical" and a.get("href")==PUBLIC_GLOSSARY_URL: self.canonical=True
p=Path(sys.argv[1])
with ZipFile(p) as z:
    names=z.namelist(); files={x.filename for x in z.infolist() if not x.is_dir()}
    if len(names)!=len(set(names)) or z.testzip() is not None: raise SystemExit("D08_ZIP_INTEGRITY")
    for i in z.infolist():
        n=i.filename; parts=PurePosixPath(n).parts
        if not n or n.startswith(("/", "\\")) or "\\" in n or ".." in parts or stat.S_ISLNK(i.external_attr>>16): raise SystemExit("D08_ZIP_UNSAFE_PATH")
        if any(k in {".git",".github","node_modules","__tests__","tests","qa","handoff"} for k in parts) and not (n==PUBLIC_GLOSSARY and not i.is_dir()): raise SystemExit("D08_ZIP_DEVELOPMENT")
    required={"index.html","404.html",".htaccess","sitemap.xml","robots.txt","workspace/index.html","t3-domain-mode.mjs","t3-sw.js","t3-offline-manifest.json",PUBLIC_GLOSSARY}
    if not required<=files: raise SystemExit("D08_ZIP_REQUIRED")
    handoff=HandoffGlossary()
    handoff.feed(z.read(PUBLIC_GLOSSARY).decode("utf-8")); handoff.close()
    sitemap=ElementTree.fromstring(z.read("sitemap.xml"))
    if not handoff.article or not handoff.canonical or not any(x.text==PUBLIC_GLOSSARY_URL for x in sitemap.iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")): raise SystemExit("D08_PUBLIC_GLOSSARY_IDENTITY")
    html=[n for n in files if n.endswith(".html")]
    # Private signed and lifecycle realms are excluded from public discovery.
    public=[n for n in html if n not in {"404.html","workspace/signed-workspace.html","workspace/isolated-signed-workspace.html","workspace/trusted-kernel-realm.html","workspace/exchange/index.html","workspace/lifecycle/index.html","workspace/trash/index.html"}]
    if not public or any(re.search(rb'<meta\b(?=[^>]*\bname\s*=\s*["\']?(?:robots|googlebot|yandex))[^>]*\bnoindex\b',z.read(n),re.I) for n in public): raise SystemExit("D08_PUBLIC_NOINDEX")
    print("D08_ZIP="+json.dumps(dict(files=len(files),pages=len(html),public_pages=len(public),bytes=p.stat().st_size)))
