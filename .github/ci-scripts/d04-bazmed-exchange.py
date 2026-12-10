import importlib.util, os, pathlib, re, shutil, socket, subprocess, sys, time
from contextlib import contextmanager

ROOT="https://bazmed.ru"
BASE=pathlib.Path(os.environ["RUNNER_TEMP"])/"d04-verify"
spec=importlib.util.spec_from_file_location("capture",pathlib.Path("qualification/capture-bazmed-instruction-fragments.py"))
capture=importlib.util.module_from_spec(spec)
sys.path.insert(0,str(pathlib.Path("qualification").resolve()))
spec.loader.exec_module(capture)
call, wait=capture.call,capture.wait
ELEMENT="element-6066-11e4-a52e-4f735466cecf"

@contextmanager
def browser(label,downloads):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0)); port=sock.getsockname()[1]
    endpoint=f"http://127.0.0.1:{port}"
    with (BASE/(label+"-driver.log")).open("wb") as log:
        proc=subprocess.Popen([shutil.which("geckodriver"),"--host","127.0.0.1","--port",str(port)],stdout=log,stderr=log)
        session=None
        try:
            wait(lambda:call(endpoint,"GET","/status").get("ready"),"FIREFOX_DRIVER",45)
            prefs={"network.trr.mode":5,"network.proxy.no_proxies_on":"","network.http.http3.enable":False,
                   "browser.download.folderList":2,"browser.download.dir":str(downloads),
                   "browser.download.useDownloadDir":True,"browser.download.alwaysOpenPanel":False,
                   "browser.helperApps.neverAsk.saveToDisk":"application/octet-stream,application/zip,application/x-iwxa"}
            caps={"browserName":"firefox","acceptInsecureCerts":True,
                  "moz:firefoxOptions":{"binary":shutil.which("firefox"),"args":["-headless"],"prefs":prefs},
                  "proxy":{"proxyType":"manual","httpProxy":"127.0.0.1:18123","sslProxy":"127.0.0.1:18123","noProxy":[]}}
            session=call(endpoint,"POST","/session",{"capabilities":{"alwaysMatch":caps}})["sessionId"]
            def req(method,path,data=None): return call(endpoint,method,"/session/"+session+path,data)
            yield req
        finally:
            if session:
                try: call(endpoint,"DELETE","/session/"+session)
                except Exception: pass
            proc.terminate()
            try: proc.wait(timeout=10)
            except subprocess.TimeoutExpired: proc.kill(); proc.wait()

def js(req,cmd,*args):
    return req("POST","/execute/sync",{"script":cmd,"args":list(args)})
def css(name):
    return '[data-testid="'+name+'"]'
def assert_visible(req,selector,code):
    return wait(lambda:js(req,"return [...document.querySelectorAll(arguments[0])].some(e=>e.getClientRects().length>0);",selector),code)
def element(req,selector):
    return req("POST","/element",{"using":"css selector","value":selector})[ELEMENT]
def click(req,selector,code):
    wait(lambda:js(req,"const e=document.querySelector(arguments[0]);return !!e&&!e.disabled&&e.getClientRects().length>0;",selector),code)
    req("POST","/element/"+element(req,selector)+"/click",{})
def open_route(req,path):
    req("POST","/url",{"url":ROOT+path})
    wait(lambda:js(req,"return location.origin===arguments[0]&&document.readyState==='complete';",ROOT),"ORIGIN")
def visible_text_button(req,pattern,code,selectors="button"):
    # Identify a public UI control by its visible caption. Click via WebDriver.
    pattern=re.compile(pattern,re.I)
    def find():
        rows=req("POST","/elements",{"using":"css selector","value":selectors})
        for row in rows:
            ref=row[ELEMENT]
            if not req("GET","/element/"+ref+"/enabled"): continue
            if not req("GET","/element/"+ref+"/displayed"): continue
            caption=req("GET","/element/"+ref+"/text")
            if pattern.search(caption): return ref
        return None
    ref=wait(find,code)
    req("POST","/element/"+ref+"/click",{})

def count_of(req,scope,label):
    return js(req,"const s=document.querySelector(arguments[0]);const r=[...(s?.querySelectorAll('dt')??[])].find(e=>e.textContent.trim()===arguments[1]);return r?Number(r.nextElementSibling?.textContent.trim()):null;",scope,label)

def create_care_area(req):
    setup=css("life-care-scope-setup")
    confirm=setup+" input[type=checkbox]"
    assert_visible(req,confirm,"CARE_SETUP_CONSENT_VISIBLE")
    if js(req,"return document.querySelector(arguments[0]).checked;",confirm):
        raise RuntimeError("D04_CARE_CONSENT_PRECHECKED")
    click(req,confirm,"CARE_SETUP_CONSENT")
    wait(lambda:js(req,"return document.querySelector(arguments[0]).checked;",confirm),"CARE_SETUP_CONSENT_CHECKED")
    visible_text_button(req,r"^Создать отдельную область$","CARE_CREATE_ENABLED",setup+" button")
    print("D04_EXCHANGE_CARE_CONSENT=PASS",flush=True)

def open_care_area(req):
    scope=css("life-care-scope-native")
    # A new session may land on the area list rather than automatically focus
    # the one care area. Check the actual screen before clicking.
    def step():
        return js(req,"const m=document.querySelector(arguments[0]);if(m?.getClientRects().length)return 'scope';const a=[...document.querySelectorAll('button')].filter(x=>!x.disabled&&x.getClientRects().length&&x.innerText.trim()==='Открыть мои планы');return a.length===1&&document.body.innerText.includes('Области организации ухода')?'open':null;",scope)
    if wait(step,"CARE_LIST_OR_SCOPE",120)=="open":
        visible_text_button(req,r"^Открыть мои планы$","OPEN_SINGLE_CARE_AREA",css("life-care-scope-setup")+" button")
    wait(lambda:js(req,"return location.pathname==='/workspace/'&&location.search===''&&location.hash==='#/domain';"),"CARE_NATIVE_ROUTE")
    assert_visible(req,scope,"CARE_SCOPE_VISIBLE")
    assert_visible(req,css("life-care-work-overview"),"CARE_OVERVIEW_VISIBLE")

def scenario():
    downloads=BASE/"downloads"; downloads.mkdir(mode=0o700)
    recv=BASE/"receive"; recv.mkdir(mode=0o700)
    with browser("sender",downloads) as b:
        open_route(b,"/workspace/#/overview")
        click(b,css("life-os-create-personal"),"CREATE_PERSONAL")
        wait(lambda:js(b,"return document.querySelector('[data-testid=bazmed-life-overview]')?.dataset.lifeOsViewState==='ready';"),"PERSONAL_READY",120)
        print("D04_EXCHANGE_PERSONAL=PASS",flush=True)
        open_route(b,"/workspace/?action=care-coordination#/domain")
        create_care_area(b)
        open_care_area(b)
        suffix=js(b,"return document.querySelector('[data-testid=life-care-scope-native] p').textContent.trim().slice(-8)")
        open_route(b,"/workspace/exchange/#/home")
        group=css("export-view")+" fieldset:first-of-type input[type=checkbox]"
        wait(lambda:js(b,"return document.querySelectorAll(arguments[0]).length===2;",group),"TWO_AREAS",90)
        if js(b,"return [...document.querySelectorAll(arguments[0])].some(e=>e.checked);",group):
            raise RuntimeError("D04_EXCHANGE_PRESELECTED")
        print("D04_EXCHANGE_SELECTION=PASS",flush=True)
        actual=js(b,"const a=[...document.querySelectorAll(arguments[0])];const idx=a.findIndex(e=>e.closest('label').querySelector('[title]')?.title.endsWith(arguments[1]));return {index:idx,unique:a.filter(e=>e.closest('label').querySelector('[title]')?.title.endsWith(arguments[1])).length};",group,suffix)
        if actual["index"]<0 or actual["unique"]!=1: raise RuntimeError("D04_EXCHANGE_CARE_NOT_IDENTIFIED")
        rows=b("POST","/elements",{"using":"css selector","value":group})
        b("POST","/element/"+rows[actual["index"]][ELEMENT]+"/click",{})
        if js(b,"return [...document.querySelectorAll(arguments[0])].map((e,i)=>e.checked?i:-1).filter(i=>i>=0);",group)!=[actual["index"]]:
            raise RuntimeError("D04_EXCHANGE_SELECTION_MISMATCH")
        click(b,css("export-preview"),"EXPORT_PREVIEW_BUTTON")
        wait(lambda:count_of(b,css("export-preview-result"),"Рабочих областей")==1,"EXPORT_ONE")
        wait(lambda:(count_of(b,css("export-preview-result"),"Объектов") or 0)>=1,"EXPORT_CARE_MARKER")
        click(b,css("export-ack-sensitive"),"EXPORT_ACK")
        click(b,css("export-package"),"EXPORT_PACKAGE")
        click(b,css("export-download"),"EXPORT_DOWNLOAD")
        def archive_ready():
            files=list(downloads.glob("*.iwxa"))
            return files[0] if len(files)==1 and not list(downloads.glob("*.part")) and files[0].stat().st_size>0 else None
        archive=wait(archive_ready,"ARCHIVE_FILE",60)
        digest=js(b,"return document.querySelector('[data-testid=export-artifact-digest]')?.textContent.trim()")
        if not digest: raise RuntimeError("D04_EXCHANGE_DIGEST_EMPTY")
        print("D04_EXCHANGE_EXPORT=PASS",flush=True)

    with browser("receiver",recv) as b:
        open_route(b,"/?demo=1")
        click(b,css("life-os-public-restore-entry"),"PUBLIC_RESTORE")
        wait(lambda:js(b,"return location.origin===arguments[0]&&location.pathname==='/workspace/exchange/'&&new URLSearchParams(location.search).get('tab')==='import'&&!!document.querySelector('[data-testid=import-view]')&&!document.querySelector('[data-testid=export-view]');",ROOT),"DIRECT_IMPORT",120)
        assert_visible(b,css("import-file"),"IMPORT_FILE")
        print("D04_EXCHANGE_DIRECT_IMPORT=PASS",flush=True)
        b("POST","/element/"+element(b,css("import-file"))+"/value",{"text":str(archive),"value":[str(archive)]})
        wait(lambda:count_of(b,css("import-preview"),"Рабочих областей")==1,"IMPORT_ONE",90)
        if not js(b,"return document.querySelector('[data-testid=import-preview]')?.textContent.includes(arguments[0]);",digest):
            raise RuntimeError("D04_EXCHANGE_IMPORT_DIGEST_MISMATCH")
        click(b,css("import-commit"),"IMPORT_COMMIT")
        wait(lambda:js(b,"return document.querySelector('[data-testid=import-view]')?.getAttribute('data-import-state')==='committed'&&!!document.querySelector('[data-testid=import-receipt]');"),"IMPORT_COMMITTED",120)
        if js(b,"return document.querySelector('#iwxa-exchange-import-receipt-digest')?.textContent.trim();")!=digest or (count_of(b,css("import-receipt"),"Объектов создано") or 0)<1:
            raise RuntimeError("D04_EXCHANGE_RECEIPT")
        print("D04_EXCHANGE_RESTORE=PASS",flush=True)
        open_route(b,"/workspace/?action=care-coordination#/domain")
        open_care_area(b)
        open_route(b,"/workspace/exchange/#/home")
        wait(lambda:js(b,"return document.querySelectorAll(arguments[0]).length===1;",group),"ONLY_ONE_RESTORED_AREA")
        print("D04_EXCHANGE_READBACK=PASS",flush=True)

if __name__=="__main__":
    try: scenario()
    except Exception as exc:
        code=str(exc)
        if not re.fullmatch(r"D04_[A-Z0-9_]+|WEBDRIVER_[a-z_]+",code): code=type(exc).__name__
        print("D04_EXCHANGE_FAIL="+code,flush=True)
        sys.exit(1)
