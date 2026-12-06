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
        session=req("/session",{"capabilities":{"alwaysMatch":caps}})
        sid=session["sessionId"]
        def call(p,d=None,method=None): return req("/session/"+sid+p,d,method)
        def js(code,args=None): return call("/execute/sync",{"script":code,"args":args or []})
        call("/window/rect",{"width":1440,"height":1080})
        call("/url",{"url":BASE+"/projects/#club-goal-map"})
        wait(lambda:js("return document.readyState==='complete' && !!document.querySelector('[data-club-goal-list]') && document.querySelector('[data-club-goal-list]').textContent.includes('Целей пока нет')"))
        # Only fictitious inputs. Use the actual, untouched form and original save button.
        values={
            "title":"Найти подработку без воскресений",
            "outcome":"Сравнить два предложения с учётом дороги и расходов.",
            "problem":"Сохранить выходной для семьи.",
            "nextStep":"Найти два предложения и записать условия.",
            "successCriteria":"Сопоставлены чистый доход, время и график.",
            "deadline":"2026-12-11",
            "constraints":"Не менять основной график работы."
        }
        ok=js("""const f=document.querySelector('[data-club-goal-form]');
            for(const [name,value] of Object.entries(arguments[0])){
              const field=f.elements.namedItem(name); if(!field) return false;
              field.value=value; field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
            }
            return f.checkValidity();""",[values])
        assert ok,"GUIDE_FORM_INVALID"
        images=[]
        def crop(name,selectors):
            # Scroll the centre of the requested original DOM elements into view.
            scroll="""const nodes=arguments[0].map(s=>document.querySelector(s));
              if(nodes.some(n=>!n)) return null;
              const rs=nodes.map(n=>n.getBoundingClientRect());
              const top=Math.min(...rs.map(r=>r.top)),bottom=Math.max(...rs.map(r=>r.bottom));
              window.scrollBy({top:(top+bottom)/2-innerHeight/2,behavior:'instant'});
              return true;"""
            assert js(scroll,[selectors]),"GUIDE_CAPTURE_TARGET_MISSING"
            time.sleep(.35)
            box=js("""const nodes=arguments[0].map(s=>document.querySelector(s));
              const r=nodes.map(n=>n.getBoundingClientRect());
              return {left:Math.min(...r.map(x=>x.left)),top:Math.min(...r.map(x=>x.top)),right:Math.max(...r.map(x=>x.right)),bottom:Math.max(...r.map(x=>x.bottom)),w:innerWidth,h:innerHeight};""",[selectors])
            assert box and box["top"]>=0 and box["bottom"]<=box["h"] and box["left"]>=0 and box["right"]<=box["w"],"GUIDE_REGION_NOT_VISIBLE:"+name+":"+str(box)
            raw=base64.b64decode(call("/screenshot"))
            im=Image.open(io.BytesIO(raw)).convert("RGB")
            sx,sy=im.width/box["w"],im.height/box["h"]
            coords=(max(0,int((box["left"]-10)*sx)),max(0,int((box["top"]-10)*sy)),min(im.width,int((box["right"]+10)*sx+.99)),min(im.height,int((box["bottom"]+10)*sy+.99)))
            fragment=im.crop(coords)
            assert 250<=fragment.width<=900 and 90<=fragment.height<=900 and fragment.width<im.width and fragment.height<im.height,"GUIDE_REGION_NOT_FRAGMENT"
            # Palette compression only; no overlay, redraw or fabricated UI.
            fragment=fragment.quantize(colors=128)
            dest=io.BytesIO()
            fragment.save(dest,format="PNG",optimize=True)
            data=dest.getvalue()
            assert len(data)<180000,"GUIDE_IMAGE_TOO_LARGE"
            images.append((name,fragment.width,fragment.height,data))
        labels=lambda k:'[data-club-goal-form] label:has([name="'+k+'"])'
        crop("goal-fields",[ "[data-club-goal-form] h3", labels("title"), labels("outcome"), labels("problem"), labels("nextStep") ])
        crop("goal-criteria",[labels("successCriteria"),labels("deadline"),labels("constraints"),"[data-club-goal-form] > .form-actions","[data-club-goal-status]"])
        # Native click and actual local Result readback, no artificial card insertion.
        element=call("/element",{"using":"css selector","value":"[data-club-goal-save]"})
        eid=element["element-6066-11e4-a52e-4f735466cecf"]
        call("/element/"+eid+"/click",{})
        wait(lambda:js("return Array.from(document.querySelectorAll('[data-club-goal-list] article.club-goal-card')).some(x=>x.textContent.includes(arguments[0]))",[values["title"]]))
        assert js("""const s=JSON.parse(sessionStorage.getItem('ru.iwxa.club.session.v1')||'null'); const g=s?.objects?.filter(x=>x.objectId.startsWith('goal-')); return g?.length===1&&g[0].data.title===arguments[0]&&g[0].data.nextStep===arguments[1]&&!g[0].kernelSource;""",[values["title"],values["nextStep"]]),"GUIDE_REAL_SAVE_NOT_CONFIRMED"
        # A new goal may produce a long card. Capture its heading and relevant
        # summary paragraphs, not all surrounding controls.
        crop("goal-record",["[data-club-goal-list] article.club-goal-card h4","[data-club-goal-list] article.club-goal-card > p:nth-of-type(1)","[data-club-goal-list] article.club-goal-card > p:nth-of-type(2)","[data-club-goal-list] article.club-goal-card > p:nth-of-type(3)","[data-club-goal-list] article.club-goal-card > p:nth-of-type(4)"])
        for name,w,h,data in images:
            enc=base64.b64encode(encrypt(data)).decode()
            print(f"GUIDE_META {name} {w} {h} {len(data)} {hashlib.sha256(data).hexdigest()} {len(enc)}",flush=True)
            for pos in range(0,len(enc),1600):
                print(f"GUIDE_ENC {name} {pos//1600:05d} {enc[pos:pos+1600]}",flush=True)
        print("GUIDE_CAPTURE_REAL_FIREFOX=PASS",flush=True)
    finally:
        if sid:
            try:req("/session/"+sid,method="DELETE")
            except Exception:pass
        driver.terminate();server.terminate()
if __name__=="__main__":
    capture()
