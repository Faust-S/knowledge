"""Verify actual IWXA hosting ZIP without extracting untrusted paths.

Optional --dist checks every ZIP member against exact completed candidate.
No private content or file names emitted; only bounded receipt metadata.
"""
import argparse, hashlib, json, pathlib, re, stat, zipfile, xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import urlsplit

ORIGIN="https://iwxa.ru"
LOCALES={"":"ru","en":"en-GB","zh-hans":"zh-Hans-CN","es":"es-ES","ar":"ar","fr":"fr-FR","de":"de-DE","pt":"pt"}
FORBIDDEN={".git",".github",".lovable","src","scripts","qa","node_modules","dist","dist-static"}
PRIVATE_NAMES={"AGENTS.md","PROJECT_CONTEXT.md","package.json","package-lock.json","bun.lock","bunfig.toml","tsconfig.json","vite.config.ts",".env",".env.local"}
REQUIRED={".htaccess","index.html","404.html","sitemap.xml","robots.txt","llms.txt","llms-full.txt","tools/index.html","science/akis/index.html","tools/catalog/d03/20/index.html"}
def need(x,code):
    if not x: raise ValueError("D12_ZIP_"+code)
def sha256(p):
    with open(p,"rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def path_for(route):return route.strip("/")+"/index.html" if route!="/" else "index.html"
def locale_for(route):
    p=route.split("/")[1]
    return p if p in LOCALES else ""
class Head(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.canon=[];self.noindex=False;self.lang="";self.title=False;self.og=[];self.alt={}
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="html":self.lang=a.get("lang","")
        if tag=="title":self.title=True
        if tag=="meta":
            n=(a.get("name") or "").lower()
            if ("robots" in n or n in ("googlebot","bingbot","yandex")) and "noindex" in (a.get("content") or "").lower():self.noindex=True
            if a.get("property")=="og:url":self.og.append(a.get("content"))
        rel=(a.get("rel") or "").lower().split()
        if tag=="link" and "canonical" in rel:self.canon.append(a.get("href"))
        if tag=="link" and "alternate" in rel and a.get("hreflang"):
            k=a["hreflang"];need(k not in self.alt,"DUPLICATE_HREFLANG");self.alt[k]=a.get("href")
class Tools(HTMLParser):
    def __init__(self):super().__init__();self.tabs=[];self.ids=[];self.domains=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if a.get("role")=="tab":self.tabs.append(a.get("id"))
        if a.get("id"):self.ids.append(a["id"])
        if tag=="article" and a.get("data-domain"):self.domains.append(a["data-domain"])
def verify(archive,expected_routes,dist=None):
    with zipfile.ZipFile(archive) as z:
        infos=z.infolist(); names=z.namelist(); ns=set(names)
        need(len(names)==len(ns),"DUPLICATE");need(REQUIRED<=ns,"ROOT")
        need(len(names)<65536,"ZIP64")
        for i in infos:
            n=i.filename;p=pathlib.PurePosixPath(n)
            need(n and not n.startswith("/") and "\\" not in n and not any(x in (".","..","") for x in n.rstrip("/").split("/")) and not re.match(r"^[A-Za-z]:",n),"PATH")
            need(p.parts and p.parts[0] not in FORBIDDEN and p.name not in PRIVATE_NAMES,"PRIVATE")
            need(not (set(p.parts)&{".lovable","lovable-dev","__l5e"}) and not stat.S_ISLNK(i.external_attr>>16),"SYMLINK_OR_PREVIEW")
            need(not i.is_dir() and not i.flag_bits&1,"ENTRY")
        xml=ET.fromstring(z.read("sitemap.xml"))
        nodes=[e for e in xml if e.tag.split("}")[-1]=="url"]
        roster={}
        for e in nodes:
            loc=[c.text for c in e if c.tag.split("}")[-1]=="loc"];need(len(loc)==1 and loc[0] and loc[0] not in roster,"SITEMAP")
            u=urlsplit(loc[0]);need((u.scheme,u.netloc)==("https","iwxa.ru") and u.path.startswith("/") and u.path.endswith("/") and not (u.query or u.fragment),"ORIGIN")
            alt={}
            for c in e:
                if c.tag.split("}")[-1]=="link" and c.attrib.get("rel")=="alternate":
                    k=c.attrib.get("hreflang");need(k and k not in alt,"SITEMAP_HREFLANG");alt[k]=c.attrib.get("href")
            need(set(alt)==set(LOCALES.values())|{"x-default"},"SITEMAP_LANGUAGE")
            roster[loc[0]]=alt
        need(len(roster)==expected_routes,"ROUTE_COUNT")
        need(expected_routes%len(LOCALES)==0,"LOCALE_COUNT")
        from collections import Counter
        lc=Counter(locale_for(urlsplit(u).path) for u in roster)
        need(lc=={p:expected_routes//len(LOCALES) for p in LOCALES},"LOCALE_COUNT")
        for u,alt in roster.items():
            need(all(v in roster and roster[v]==alt for v in alt.values()),"RECIPROCAL_HREFLANG")
        geo=re.findall(r"^- \[[^\]]+\]\((https://iwxa\.ru/[^)]*)\)$",z.read("llms-full.txt").decode("utf-8"),re.M)
        need(len(geo)==len(set(geo))==expected_routes and set(geo)==set(roster),"GEO")
        need(not re.search(r"(?im)^\s*Header[^\n]*X-Robots-Tag[^\n]*noindex",z.read(".htaccess").decode()),"ROBOTS_HEADER")
        robots=z.read("robots.txt").decode();need("https://iwxa.ru/sitemap.xml" in robots and not re.search(r"(?m)^\s*Disallow:\s*/\s*$",robots),"ROBOTS")
        for u,alt in roster.items():
            route=urlsplit(u).path;f=path_for(route);need(f in ns,"MISSING_ROUTE")
            info=z.getinfo(f);need(info.file_size>=500,"EMPTY_ROUTE")
            html=z.read(f).decode("utf-8");split=re.split(r"</head\s*>",html,maxsplit=1,flags=re.I);need(len(split)==2 and "<body" in split[1].lower(),"HTML")
            h=Head();h.feed(split[0]);need(h.title and h.lang and not h.noindex,"HEAD")
            need(h.canon==[u] and h.og==[u],"CANONICAL")
            need(h.alt==alt,"ALTERNATES")
        published_html={path_for(urlsplit(u).path) for u in roster}
        for n in names:
            if not n.endswith(".html") or n in published_html:continue
            html=z.read(n).decode("utf-8")
            for raw in re.findall(r"<meta\b[^>]*>",html,re.I):
                if "noindex" in raw.lower():
                    h=Head();h.feed(raw);need(not h.noindex,"STANDALONE_NOINDEX")
        for pref in LOCALES:
            p=("/"+pref if pref else "")+"/tools/"
            t=Tools();t.feed(z.read(path_for(p)).decode("utf-8"))
            need(set(t.tabs)=={"tools-tab-tools","tools-tab-models"},"TOOLS_TABS")
            need("university-calculators" not in t.ids and "tools-panel-experiments" not in t.ids,"TOOLS_REMOVED")
            need(len(t.domains)==22 and Counter(t.domains)=={"D%02d"%i:2 for i in range(1,12)},"TOOLS_FEATURED_BALANCE")
        if dist is not None:
            root=pathlib.Path(dist);files={}
            for f in root.rglob("*"):
                need(not f.is_symlink(),"DIST_SYMLINK")
                if f.is_file():files[f.relative_to(root).as_posix()]=f
            need(set(files)==ns,"DIST_MEMBERS")
            for n,f in files.items():
                need(z.getinfo(n).file_size==f.stat().st_size,"DIST_SIZE")
                with z.open(n) as member:need(hashlib.file_digest(member,"sha256").hexdigest()==sha256(f),"DIST_BYTES")
        else:
            need(z.testzip() is None,"CRC")
        return {"archive_sha256":sha256(archive),"archive_size_bytes":pathlib.Path(archive).stat().st_size,"files":len(names),"routes":len(roster),"locale_counts":dict(lc),"tools_home_featured_per_locale":22,"tools_home_locales":len(LOCALES),"full_matrix_claimed":False}
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("archive");a.add_argument("--routes",type=int,default=3040);a.add_argument("--dist");x=a.parse_args()
    result=verify(x.archive,x.routes,x.dist)
    print(json.dumps(result,sort_keys=True,separators=(",",":")))
