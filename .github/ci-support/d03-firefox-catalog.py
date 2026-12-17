#!/usr/bin/env python3
"""One end-to-end guide scenario against the assembled site on isolated loopback."""
import hashlib
import http.server
from html.parser import HTMLParser
import json
import re
import runpy
import secrets
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from collections import Counter
from urllib.parse import urlsplit
from selenium.webdriver.firefox.options import Options

root=Path(sys.argv[1]).resolve(strict=True)
source=Path(sys.argv[2]).resolve(strict=True)
phase="static_catalogue"
count=0

class Images(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.paths=[]
    def handle_starttag(self, tag, attrs):
        d=dict(attrs)
        path=d.get("src","")
        if tag=="img" and re.fullmatch(r"/assets/\d\d-[a-z0-9-]+-[A-Za-z0-9_-]+\.png",path):
            self.paths.append(path)

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def static_catalogue():
    drafts=sorted((source/"docs/user-guides/drafts").glob("[0-9][0-9]-*.md"))
    assert len(drafts)==52
    assert [int(x.name[:2]) for x in drafts]==list(range(1,53))
    guide=root/"instrukcii"
    assert (guide/"index.html").is_file()
    assert {x.name for x in guide.iterdir() if x.is_dir()}=={x.stem for x in drafts}
    manifest=json.loads((root/"t3-offline-manifest.json").read_bytes())
    assert manifest["complete_static_tree"] is True
    rows={x["path"]:x for x in manifest["files"]}
    assert "/instrukcii/" in rows
    proofs={}
    for f in drafts:
        page="/instrukcii/"+f.stem+"/"
        assert page in rows
        h=guide/f.stem/"index.html"
        assert rows[page]["sha256"]==sha(h)
        parser=Images();parser.feed(h.read_text(encoding="utf-8"))
        wanted=re.findall(r"!\[[^\]\n]+\]\(\.\./images/(\d\d/[a-z0-9-]+\.png)\)",f.read_text(encoding="utf-8"))
        assert wanted
        expected=Counter(sha(source/"docs/user-guides/images"/x) for x in wanted)
        observed=Counter()
        for p in parser.paths:
            a=root/p.lstrip("/")
            assert p in rows and rows[p]["sha256"]==sha(a)
            assert a.stat().st_size==rows[p]["bytes"]
            observed[rows[p]["sha256"]]+=1
        assert expected==observed
        proofs[f.stem]=parser.paths
    assert sum(map(len,proofs.values()))==148
    return proofs

class ClosedOptions(Options):
    def set_preference(self,name,value):
        if name=="network.proxy.type":
            for k,v in {"type":1,"http":"127.0.0.1","http_port":1,"ssl":"127.0.0.1","ssl_port":1,
                        "no_proxies_on":"artbazy.ru,localhost,127.0.0.1"}.items():
                super().set_preference("network.proxy."+k,v)
        else:
            super().set_preference(name,value)

def firefox_scenario(figures):
    global phase
    phase="loopback"
    assert set(socket.gethostbyname_ex("artbazy.ru")[2])=={"127.0.0.1"}
    original=runpy.run_path(str(source/"scripts/accept-artbazy-cabinet-firefox.py"))
    Browser=original["Browser"]
    Browser.__init__.__globals__["Options"]=ClosedOptions
    nonce=secrets.token_hex(24)
    with tempfile.TemporaryDirectory(prefix="artbazy-guide-") as t:
        t=Path(t); cert=t/"cert"; key=t/"key"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1",
                        "-subj","/CN=artbazy.ru","-addext","subjectAltName=DNS:artbazy.ru",
                        "-keyout",str(key),"-out",str(cert)],check=True,
                        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self,*a,**kw): super().__init__(*a,directory=str(root),**kw)
            def log_message(self,*_): pass
            def guess_type(self,path):
                return {"mjs":"text/javascript","wasm":"application/wasm"}.get(path.rsplit(".",1)[-1]) or super().guess_type(path)
            def do_GET(self):
                if self.headers.get("Host")!="artbazy.ru":
                    self.send_error(403);return
                if self.path=="/__artbazy_acceptance_probe":
                    self.send_response(200); self.send_header("Content-Type","text/plain"); self.end_headers()
                    self.wfile.write(nonce.encode());return
                super().do_GET()
        with http.server.ThreadingHTTPServer(("127.0.0.1",443),Handler) as server:
            tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
            server.socket=tls.wrap_socket(server.socket,server_side=True)
            th=threading.Thread(target=server.serve_forever,daemon=True);th.start()
            b=None
            try:
                downloads=t/"downloads";downloads.mkdir()
                b=Browser(downloads,nonce)
                b.viewport(390,850)
                phase="public_entry"
                b.go("/")
                b.visible('footer nav[aria-label="Самостоятельная работа"] a[href="/instrukcii/"]').click()
                b.wait(lambda _: urlsplit(b.driver.current_url).path=="/instrukcii/")
                assert b.visible("main h1").text=="Инструкции по работе с ArtBazy OS"
                target="/instrukcii/35-dengi-i-obyazatelstva/"
                phase="guide_and_original_image"
                b.visible('main a[href="'+target+'"]').click()
                b.wait(lambda _: urlsplit(b.driver.current_url).path==target)
                assert b.visible("main article h1").text.startswith("35.")
                img=figures["35-dengi-i-obyazatelstva"][0]
                link=b.visible('main article figure a[href="'+img+'"]')
                assert link.find_element("tag name","img").get_attribute("alt")
                link.send_keys("\ue007")
                b.wait(lambda _: urlsplit(b.driver.current_url).path==img)
                b.wait(lambda _: b.js("return document.querySelector('img')?.naturalWidth>0"))
                b.driver.back()
                b.wait(lambda _: urlsplit(b.driver.current_url).path==target)
                b.visible('main article p a[href="/instrukcii/"]').click()
                b.wait(lambda _: urlsplit(b.driver.current_url).path=="/instrukcii/")
                phase="workspace_entry"
                b.go("/workspace/#/domain")
                b.visible('nav[aria-label="Разделы рабочего кабинета"] button')
                assert b.js("return document.querySelectorAll('nav[aria-label=\"Разделы рабочего кабинета\"] button').length")==11
                b.visible('.artbazy-cabinet-site-link[href="/instrukcii/"]').click()
                b.wait(lambda _: urlsplit(b.driver.current_url).path=="/instrukcii/")
                assert b.visible("main h1").text=="Инструкции по работе с ArtBazy OS"
            finally:
                if b:b.close()
                server.shutdown()
                th.join(timeout=5)

try:
    cases=static_catalogue()
    print("GUIDE_STATIC_CATALOGUE=PASS",flush=True)
    print("GUIDE_STATIC_COUNTS=52:148",flush=True)
    firefox_scenario(cases)
    print("GUIDE_FIREFOX_SCENARIO=PASS",flush=True)
except Exception:
    print("GUIDE_QUALIFICATION_FAILED="+phase,flush=True)
    raise SystemExit(1)
