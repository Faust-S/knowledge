"""Capture real browser regions from a checked-out public-facing site.
No source, user data, full-window capture or unencrypted image is retained.
Only encrypted PNG bytes and non-sensitive dimensions are printed."""
import base64, hashlib, io, json, os, secrets, shutil, subprocess, time
from urllib.request import Request, urlopen
from PIL import Image

PORT = 18723
DRIVER = 18441
BASE = f"http://127.0.0.1:{PORT}"
WD = f"http://127.0.0.1:{DRIVER}"
N = int(os.environ["GUIDE_PUBLIC_MODULUS"], 16)
E = 65537
K = (N.bit_length() + 7) // 8
HL = 32
def mask(seed, size):
    return b"".join(hashlib.sha256(seed+i.to_bytes(4,"big")).digest() for i in range((size+31)//32))[:size]
def xor(a,b):
    return bytes(x^y for x,y in zip(a,b))
def encrypt(data):
    out = bytearray()
    for i in range(0,len(data),K-2*HL-2):
        m = data[i:i+K-2*HL-2]
        db = hashlib.sha256(b"").digest()+bytes(K-len(m)-2*HL-2)+b"\x01"+m
        seed = secrets.token_bytes(HL)
        md = xor(db,mask(seed,K-HL-1))
        ms = xor(seed,mask(md,HL))
        em = b"\x00"+ms+md
        out += pow(int.from_bytes(em,"big"),E,N).to_bytes(K,"big")
    return bytes(out)

def req(path, data=None, method=None):
    payload = None if data is None else json.dumps(data).encode()
    with urlopen(Request(WD+path,data=payload,headers={"Content-Type":"application/json"},method=method),timeout=30) as f:
        return json.load(f)["value"]
def wait(fn, timeout=18):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:
            v=fn()
            if v: return v
        except Exception:
            pass
        time.sleep(.25)
    raise RuntimeError("GUIDE_WAIT_TIMEOUT")

def capture():
    assert shutil.which("firefox") and shutil.which("geckodriver"), "FIREFOX_DRIVER_MISSING"
    server=subprocess.Popen(["python3","-m","http.server",str(PORT),"--bind","127.0.0.1","--directory","site"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    driver=subprocess.Popen(["geckodriver","--host","127.0.0.1","--port",str(DRIVER)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    sid=None
    try:
        wait(lambda:req("/status").get("ready"))
        caps={"browserName":"firefox","moz:firefoxOptions":{"args":["-headless"],"prefs":{"layout.css.devPixelsPerPx":"1.0","ui.systemUsesDarkTheme":0,"browser.startup.homepage":"about:blank","datareporting.healthreport.uploadEnabled":False}}}
        sid=req("/session",{"capabilities":{"alwaysMatch":caps}})["sessionId"]
        def call(p,d=None,method=None):return req("/session/"+sid+p,d,method)
        def js(code,args=None):return call("/execute/sync",{"script":code,"args":args or []})
        def click(selector):
            el=call("/element",{"using":"css selector","value":selector})["element-6066-11e4-a52e-4f735466cecf"]
            call("/element/"+el+"/click",{})
        def load(path):
            call("/url",{"url":BASE+path})
            wait(lambda:js("return document.readyState==='complete' && !!document.querySelector('.club-theme-setting select')"))
        key="iwxa.t3.ui.club.theme.v1"
        field=".club-theme-setting select"
        def choose(value):
            click(field+' option[value="'+value+'"]')
            wait(lambda:js("return document.querySelector(arguments[0]).value===arguments[1] && localStorage.getItem(arguments[2])===arguments[1]",[field,value,key]))
            assert js("return document.documentElement.getAttribute('data-club-theme')===arguments[0]",[None if value=="system" else value]),"GUIDE_THEME_NOT_APPLIED"
        images=[]
        def crop(name,selectors):
            time.sleep(.3)
            box=js("""const nodes=arguments[0].map(s=>document.querySelector(s));
              if(nodes.some(x=>!x||!x.getClientRects().length))return null;
              const r=nodes.map(n=>n.getBoundingClientRect());
              return {left:Math.min(...r.map(x=>x.left)),top:Math.min(...r.map(x=>x.top)),right:Math.max(...r.map(x=>x.right)),bottom:Math.max(...r.map(x=>x.bottom)),w:innerWidth,h:innerHeight};""",[selectors])
            assert box and box["top"]>=-1 and box["bottom"]<=box["h"]+1 and box["left"]>=-1 and box["right"]<=box["w"]+1,"GUIDE_REGION_NOT_VISIBLE:"+name+":"+str(box)
            raw=base64.b64decode(call("/screenshot"))
            im=Image.open(io.BytesIO(raw)).convert("RGB")
            sx,sy=im.width/box["w"],im.height/box["h"]
            coords=(max(0,int((box["left"]-10)*sx)),max(0,int((box["top"]-10)*sy)),min(im.width,int((box["right"]+10)*sx+.99)),min(im.height,int((box["bottom"]+10)*sy+.99)))
            fragment=im.crop(coords)
            assert 130<=fragment.width<=900 and 35<=fragment.height<=720 and fragment.width*fragment.height<im.width*im.height*.68,"GUIDE_REGION_NOT_FRAGMENT:"+name
            fragment=fragment.quantize(colors=128)
            dest=io.BytesIO();fragment.save(dest,format="PNG",optimize=True);data=dest.getvalue()
            assert len(data)<180000,"GUIDE_IMAGE_TOO_LARGE"
            images.append((name,fragment.width,fragment.height,data))
        call("/window/rect",{"width":1440,"height":1000})
        load("/start/first-step/")
        assert js("return document.querySelector(arguments[0]).value==='system' && !document.documentElement.hasAttribute('data-club-theme') && Array.from(document.querySelector(arguments[0]).options).map(o=>o.text).join('|')==='Системная|Светлая|Тёмная'",[field]),"GUIDE_THEME_CHOICES"
        crop("desktop-theme",['.site-header .nav a[href="/publications/"]','.club-theme-setting','.site-header .nav a[href="/workspace/"]'])
        before=js("return sessionStorage.getItem('ru.iwxa.club.session.v1')")
        choose("dark")
        assert js("return sessionStorage.getItem('ru.iwxa.club.session.v1')===arguments[0]",[before]),"GUIDE_THEME_CHANGED_RECORDS"
        color_dark=js("return getComputedStyle(document.body).backgroundColor")
        call("/refresh",{})
        wait(lambda:js("return document.querySelector(arguments[0])?.value==='dark' && document.documentElement.getAttribute('data-club-theme')==='dark'",[field]))
        load("/start/personal-overview/")
        assert js("return document.querySelector(arguments[0]).value==='dark' && document.documentElement.getAttribute('data-club-theme')==='dark'",[field]),"GUIDE_THEME_NAV_PERSISTENCE"
        call("/window/rect",{"width":390,"height":900})
        wait(lambda:js("return innerWidth<=550&&getComputedStyle(document.querySelector('[data-nav-toggle]')).display!=='none'"))
        assert js("return document.querySelector('[data-nav-toggle]').getAttribute('aria-expanded')==='false'")
        click("[data-nav-toggle]")
        wait(lambda:js("return document.querySelector('[data-nav-toggle]').getAttribute('aria-expanded')==='true' && document.querySelector('.nav').classList.contains('open')"))
        crop("mobile-dark",["[data-nav-toggle]",".site-header .nav"])
        before=js("return sessionStorage.getItem('ru.iwxa.club.session.v1')")
        choose("light")
        assert js("return getComputedStyle(document.body).backgroundColor")!=color_dark,"GUIDE_COLOR_UNCHANGED"
        assert js("return sessionStorage.getItem('ru.iwxa.club.session.v1')===arguments[0]",[before]),"GUIDE_THEME_CHANGED_RECORDS"
        crop("mobile-light",["[data-nav-toggle]",".site-header .nav"])
        choose("system")
        call("/refresh",{})
        wait(lambda:js("return document.querySelector(arguments[0])?.value==='system' && !document.documentElement.hasAttribute('data-club-theme')",[field]))
        for name,w,h,data in images:
            enc=base64.b64encode(encrypt(data)).decode()
            print(f"GUIDE_META {name} {w} {h} {len(data)} {hashlib.sha256(data).hexdigest()} {len(enc)}",flush=True)
            for pos in range(0,len(enc),1600):
                print(f"GUIDE_ENC {name} {pos//1600:05d} {enc[pos:pos+1600]}",flush=True)
        print("GUIDE_THEME_CHANGE_RELOAD_NAV_MOBILE_NO_RECORD_WRITE=PASS",flush=True)
        print("GUIDE_CAPTURE_REAL_FIREFOX=PASS",flush=True)
    finally:
        if sid:
            try:req("/session/"+sid,method="DELETE")
            except Exception:pass
        driver.terminate();server.terminate()
if __name__=="__main__":
    capture()
