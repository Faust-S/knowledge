#!/usr/bin/env python3
"""Same-runner Learn first-screen comparison, scoped to the local product origin."""
from collections import defaultdict
from pathlib import Path
import json, statistics, sys, time, urllib.request

API="http://127.0.0.1:4444"
ORIGIN="https://learn.iwxa.ru"
HTTP=urllib.request.build_opener(urllib.request.ProxyHandler({}))
ROUTES={
 "home":("/",None), "study":("/study/","обуч"),
 "practice":("/practice/","практи"), "catalog":("/practice/catalog/","упражнен"),
 "mind":("/mind/catalog/","задач"), "career":("/career/","карьер"),
 "calculators":("/calculators/","калькулятор"), "articles":("/stati/","стать"),
}
BROWSER=r"""
const [origin,path,token]=arguments;
if(location.origin!==origin||location.pathname!==path||!isSecureContext)return null;
const visible=e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.display!=='none'&&s.visibility==='visible'&&r.width>0&&r.height>0&&!e.closest('[hidden],[inert]');};
const heads=[...document.querySelectorAll('h1')].filter(visible),h=heads[0];
if(!h||!h.textContent.trim()||(token&&!h.textContent.toLowerCase().includes(token)))return null;
const n=performance.getEntriesByType('navigation')[0];if(!n)return null;
const r=performance.getEntriesByType('resource').filter(x=>{try{return new URL(x.name,origin).origin===origin;}catch{return false;}});
const sum=(key,rows)=>rows.reduce((s,e)=>s+(Number.isFinite(e[key])?e[key]:0),0);
const js=r.filter(x=>/\.[cm]?js$/i.test(new URL(x.name,origin).pathname));
const round=x=>Number.isFinite(x)?Math.round(x):null;
const paint=performance.getEntriesByName('first-contentful-paint','paint')[0];
const box=e=>e?Math.round(e.getBoundingClientRect().height):null;
const hero=document.querySelector('[data-testid="home-hero"]');
const primary=document.querySelector('#learn-practice-root article a[href^="/practice/model/"]');
const demo=document.querySelector('#learn-practice-root article a[href^="/practice/demo/"]');
const obsolete=[...document.querySelectorAll('main h1,main p')].some(e=>visible(e)&&/Начните со своего опыта, сравните направления работы/.test(e.textContent));
return {width:innerWidth,extraWidth:Math.max(0,document.documentElement.scrollWidth-innerWidth),
  h1Count:heads.length, now:round(performance.now()),complete:document.readyState==='complete', fcp:round(paint?.startTime), interactive:round(n.domInteractive),
  resources:r.length,transfer:n.transferSize+sum('transferSize',r),jsTransfer:sum('transferSize',js),jsEncoded:sum('encodedBodySize',js),
  graphRequests:r.filter(x=>/repository-qGkSi4hz/.test(new URL(x.name,origin).pathname)).length,
  heroHeight:box(hero),oldCareerCopy:obsolete, primary:primary&&getComputedStyle(primary).backgroundColor,demo:demo&&getComputedStyle(demo).backgroundColor,
  assistant:!!document.querySelector('[data-iwxa-domain-assistant]'), offline:!!navigator.serviceWorker?.controller};
"""
def wd(method,path,payload=None):
    b=None if payload is None else json.dumps(payload).encode()
    q=urllib.request.Request(API+path,data=b,method=method,headers={"Content-Type":"application/json"})
    with HTTP.open(q, timeout=35) as h: return json.load(h)["value"]

def start(width,height,js_on=True):
    prefs={"layout.css.devPixelsPerPx":"1.0","ui.systemUsesDarkTheme":0,"network.trr.mode":5,
           "network.proxy.type":1,"network.proxy.http":"127.0.0.1","network.proxy.http_port":9,
           "network.proxy.ssl":"127.0.0.1","network.proxy.ssl_port":9,
           "network.proxy.no_proxies_on":"learn.iwxa.ru,localhost,127.0.0.1",
           "browser.startup.homepage":"about:blank","network.dns.disablePrefetch":True,
           "network.prefetch-next":False,"javascript.enabled":js_on}
    s="/session/"+wd("POST","/session",{"capabilities":{"alwaysMatch":{"browserName":"firefox","acceptInsecureCerts":True,
      "pageLoadStrategy":"eager","moz:firefoxOptions":{"args":["-headless"],"prefs":prefs}}}})["sessionId"]
    wd("POST",s+"/window/rect",{"width":width,"height":height});return s

def visit(s,path,token):
    wd("POST",s+"/url",{"url":ORIGIN+path})
    until=time.monotonic()+12; seen=None; count=-1; changed_at=time.monotonic(); sample=None
    while time.monotonic()<until:
        q=wd("POST",s+"/execute/sync",{"script":BROWSER,"args":[ORIGIN,path,token]})
        if q:
            sample=q
            if seen is None: seen=q["now"]
            if q["resources"]!=count:count=q["resources"]; changed_at=time.monotonic()
            if q["complete"] and q["now"]>=1200 and time.monotonic()-changed_at>=0.35:
                q["seenBy"]=seen;q["settled"]=True;return q
        time.sleep(0.05)
    if sample:
        sample["seenBy"]=seen;sample["settled"]=False;return sample
    raise RuntimeError("FIRST_SCREEN_NOT_CONFIRMED")

def close(s):
    if s:
        try: wd("DELETE",s)
        except Exception: pass

def main():
    variant,out=sys.argv[1:3]; state=defaultdict(list);fails=[]
    for viewport,(width,height) in {"desktop":(1440,900),"narrow":(390,844)}.items():
        for label,(path,token) in ROUTES.items():
            trial=None;mode="cold"
            try:
                trial=start(width,height)
                state[(label,viewport,"cold")].append(visit(trial,path,token))
                mode="warm";wd("POST",trial+"/url",{"url":"about:blank"})
                state[(label,viewport,"warm")].append(visit(trial,path,token))
            except Exception: fails.append([label,viewport,mode])
            finally: close(trial)
        trial=None
        try:
            trial=start(width,height,False)
            state[("career",viewport,"no-js")].append(visit(trial,"/career/","карьер"))
        except Exception: fails.append(["career",viewport,"no-js"])
        finally: close(trial)
    rows=[dict(route=route,viewport=viewport,mode=mode,**samples[0]) for (route,viewport,mode),samples in state.items()]
    Path(out).write_text(json.dumps({"variant":variant,"missing":fails,"rows":rows},ensure_ascii=True),encoding="utf8")
    print("D01_DESIGN_PROBE="+variant+":"+str(len(rows))+"/34",flush=True)
    return 0
if __name__=="__main__": raise SystemExit(main())
