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
            js("""const nodes=arguments[0].map(s=>document.querySelector(s));
               if(nodes.some(n=>!n))throw Error('MISSING_REGION');
               window.scrollBy(0,Math.min(...nodes.map(n=>n.getBoundingClientRect().top))-105);""",[selectors])
            time.sleep(.4)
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
        call("/window/rect",{"width":900,"height":1100})
        def set_fields(form, fields):
            for name, value in fields.items():
                selector=form+' [name="'+name+'"]'
                element=call("/element",{"using":"css selector","value":selector})["element-6066-11e4-a52e-4f735466cecf"]
                if js("return document.querySelector(arguments[0]).tagName==='SELECT'",[selector]):
                    click(selector+' option[value="'+value+'"]' if name=="preferred" else selector+' option:nth-child(2)')
                else:
                    call("/element/"+element+"/clear",{})
                    call("/element/"+element+"/value",{"text":value})
                assert js("return document.querySelector(arguments[0]).value===arguments[1]",[selector,value]),"GUIDE_FIELD_MISMATCH:"+name
        def labels(form,*names):
            return [form+' label:has([name="'+name+'"])' for name in names]
        def records():
            return js("return JSON.parse(sessionStorage.getItem('ru.iwxa.club.session.v1')).objects")
        load("/profile/")
        profile_form='[data-profile-form]'
        profile_fields={"alias":"Алексей","situation":"Работаю по будням, ищу небольшую подработку","goals":"Проверить дополнительный доход без работы по воскресеньям","interests":"Таблицы, учёт, организация дел","competencies":"Excel, обработка заказов, проверка данных","resourcesOffered":"Могу проверить таблицу заказов и подготовить отчёт","resourcesNeeded":"Пример небольшой задачи и обратная связь","availableTime":"4 часа в неделю","participationFormat":"Дистанционно, по предварительной договорённости","participationConditions":"Без работы по воскресеньям","publicity":"только для себя"}
        set_fields(profile_form,profile_fields)
        crop("03-profile-situation",labels(profile_form,"alias","situation","goals","interests"))
        crop("03-profile-capacity",labels(profile_form,"competencies","resourcesOffered","resourcesNeeded","availableTime"))
        click(profile_form+' button[type="submit"]')
        wait(lambda:js("return document.querySelector('[data-profile-status]').textContent.includes('Профиль записан в этой вкладке.') && !!document.querySelector('[data-profile-status] a[href=\"/workspace/?save=participation-profile\"]')"))
        crop("03-profile-conditions",labels(profile_form,"participationFormat","participationConditions","publicity")+[profile_form+" .form-actions","[data-profile-status]"])
        before=records()
        assert len(before)==1 and before[0]["objectId"]=="participation-profile","GUIDE_PROFILE_RECORD_COUNT"
        assert all(before[0]["data"][k]==v for k,v in profile_fields.items()),"GUIDE_PROFILE_DATA"
        call("/refresh",{})
        wait(lambda:js("return document.querySelector('[data-profile-form] [name=alias]').value==='Алексей'"))
        assert all(js("return document.querySelector(arguments[0]).value===arguments[1]",[profile_form+' [name="'+k+'"]',v]) for k,v in profile_fields.items()),"GUIDE_PROFILE_RELOAD"
        assert records()==before,"GUIDE_PROFILE_RELOAD_WRITE"
        print("GUIDE_PROFILE_WRITE_RELOAD=PASS",flush=True)
        load("/tools/resources-and-skills/")
        resource_form='[data-rs-form]'
        resource_fields={"skills":"Excel, обработка заказов, проверка данных","experience":"Проверял реестры заказов и исправлял ошибки","hoursPerWeek":"4","budget":"500","resources":"Ноутбук, табличный редактор, пример реестра","constraints":"Не занимать воскресенье, не менять основную работу","preferred":"learning"}
        set_fields(resource_form,resource_fields)
        crop("03-resources-input",labels(resource_form,"skills","experience","hoursPerWeek","budget"))
        click(resource_form+' button[type="submit"]')
        wait(lambda:js("return document.querySelector('[data-rs-status]').textContent.includes('Карта ресурсов записана в этой вкладке.') && !!document.querySelector('[data-rs-status] a[href=\"/workspace/?save=resources-and-skills\"]')"))
        crop("03-resources-choice",labels(resource_form,"resources","constraints","preferred")+[resource_form+' button[type="submit"]',"[data-rs-status]"])
        crop("03-resources-result",["[data-rs-result] .result"])
        after=records()
        assert len(after)==2 and next(r for r in after if r["objectId"]=="participation-profile")==before[0],"GUIDE_PROFILE_CHANGED"
        resource=next(r for r in after if r["objectId"]=="resources-and-skills")
        values=resource["data"]["calculatedValues"]
        assert values["skillsCount"]==3 and values["hoursPerWeek"]==4 and values["primaryRoute"]=="Практика с обратной связью" and values["readiness"]=="готов к практическому тесту","GUIDE_RESOURCE_RESULT"
        assert all(resource["data"]["input"][k]==v for k,v in resource_fields.items()),"GUIDE_RESOURCE_DATA"
        call("/refresh",{})
        wait(lambda:js("return !!document.querySelector('[data-rs-result] .result')"))
        assert records()==after,"GUIDE_RESOURCE_RELOAD_WRITE"
        print("GUIDE_RESOURCE_CALCULATION_RELOAD_NO_PROFILE_CHANGE=PASS",flush=True)
        for name,w,h,data in images:
            enc=base64.b64encode(encrypt(data)).decode()
            print(f"GUIDE_META {name} {w} {h} {len(data)} {hashlib.sha256(data).hexdigest()} {len(enc)}",flush=True)
            for pos in range(0,len(enc),1600):
                print(f"GUIDE_ENC {name} {pos//1600:05d} {enc[pos:pos+1600]}",flush=True)
        print("GUIDE_PROFILE_RESOURCES_SIX_REAL_FRAGMENTS=PASS",flush=True)
        print("GUIDE_CAPTURE_REAL_FIREFOX=PASS",flush=True)
    finally:
        if sid:
            try:req("/session/"+sid,method="DELETE")
            except Exception:pass
        driver.terminate();server.terminate()
if __name__=="__main__":
    capture()
