import hashlib,json,pathlib,re,stat,sys,zipfile,xml.etree.ElementTree as ET
from urllib.parse import urlsplit
expected={"google16dce79d77367d6f.html":(53,"9693607e05b0b44cf0be99a531b55e6bada88bb16aad5a13e1586b9644fa1a19"),"yandex_7b42e4275da375b4.html":(161,"9deeec13112dec9dab79fb1202b3820798a33a5591cb910935a06731e4440cdf")}
with zipfile.ZipFile(sys.argv[1]) as z:
    names=z.namelist(); ns=set(names)
    assert len(names)==len(ns) and z.testzip() is None
    assert {"index.html",".htaccess","sitemap.xml","career/sitemap.xml","career/llms-full.txt","career/catalog/index.html","workspace/index.html","o-platforme/dannye/index.html","D01_SITE_BUILD_MANIFEST.json",*expected}<=ns
    assert all(not name.startswith(("/","dist/","dist-static/")) and ".." not in name.split("/") and "\\" not in name for name in names)
    assert all(pathlib.PurePosixPath(name).parts[0] not in {".git",".github","scripts","runtime","t2","qa","node_modules","docs"} for name in names)
    assert all(not stat.S_ISLNK(i.external_attr>>16) for i in z.infolist())
    manifest=json.loads(z.read("D01_SITE_BUILD_MANIFEST.json"))
    assert manifest["platform"]["version"]=="0.4.4" and not manifest["productionActivation"]
    career=manifest["careerPublication"]
    assert career["official"]>=10000 and career["cards"]>=10000 and career["listingPages"]>=100 and career["html"]==career["listingPages"]+career["official"]
    routes=[e.text for e in ET.fromstring(z.read("career/sitemap.xml")).iter() if e.tag.split("}")[-1]=="loc"]
    assert len(routes)==len(set(routes))
    cards=[u for u in routes if re.fullmatch(r"https://learn\.iwxa\.ru/career/catalog/profession/\d{6}/",u)]
    assert len(cards)==career["official"]
    geo=z.read("career/llms-full.txt").decode()
    assert all(u in geo and urlsplit(u).path.strip("/")+"/index.html" in ns for u in cards)
    off=json.loads(z.read("t3-offline-manifest.json"))
    assert len(off["pages"])==manifest["pages"]
    for name,(n,sha) in expected.items():
        data=z.read(name); assert len(data)==n and hashlib.sha256(data).hexdigest()==sha
        assert not any(f["path"]=="/"+name for f in off["files"])
        assert name not in z.read("sitemap.xml").decode() and name not in z.read("llms.txt").decode()
    for name in names:
        if name.endswith(".html"):
            h=z.read(name).decode("utf-8",errors="strict")
            for meta in re.findall(r"<meta\b[^>]*>",h,re.I):
                assert not ("noindex" in meta.lower() and re.search(r"name\s*=\s*['\"]?(?:robots|googlebot|bingbot|yandex)",meta,re.I))
        if name.endswith(".htaccess"):
            assert not re.search(r"(?im)^\s*Header[^\n]*X-Robots-Tag[^\n]*noindex",z.read(name).decode())
    print("D01_044_ZIP_CHECK=PASS",json.dumps({"files":len(names),"pages":manifest["pages"],"career":career,"webmaster":2}))
