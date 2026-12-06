"""Verify real browser operations and bounded regions. Public CI retains no screenshot or package bytes."""
import base64, hashlib, io, json, os, secrets, shutil, subprocess, time, re, datetime
from pathlib import Path
from urllib.request import Request, urlopen
from PIL import Image

PORT = 18723
DRIVER = 18441
BASE = f"http://localhost:{PORT}"
WD = f"http://127.0.0.1:{DRIVER}"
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
    downloads=Path(os.environ.get("RUNNER_TEMP","/tmp"))/"club-guide-downloads"
    downloads.mkdir(parents=True,exist_ok=True)
    server=subprocess.Popen(["node","site/scripts/serve-current-static.mjs","site/dist","--t3-loopback"],env={**os.environ,"HOST":"127.0.0.1","PORT":str(PORT)},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    driver=subprocess.Popen(["geckodriver","--host","127.0.0.1","--port",str(DRIVER)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    sid=None
    seen=set()
    issues=[]
    stage="boot"
    def report(code):print("GUIDE_STAGE "+code,flush=True)
    try:
        def fixture_ready():
            if server.poll() is not None:raise RuntimeError("LOCAL_PREVIEW_EXIT")
            with urlopen(BASE+"/_iwxa/domain.json",timeout=3) as response:
                domain=json.load(response)
                assert domain.get("origin")==BASE,"LOOPBACK_DOMAIN"
                assert response.headers.get("x-club-local-preview")=="not-for-deployment","LOOPBACK_MARKER"
            with urlopen(BASE+"/_iwxa/domain-shell.json",timeout=3) as response:
                assert json.load(response).get("origin")==BASE,"LOOPBACK_SHELL"
            with urlopen(BASE+"/t3-offline-manifest.json",timeout=3) as response:
                assert json.load(response).get("domain_origin")=="https://club.iwxa.ru","CANONICAL_MANIFEST_ORIGIN"
            return True
        wait(fixture_ready,20)
        report("ORIGINAL_LOCAL_PREVIEW_ORIGIN=PASS")
        wait(lambda:req("/status").get("ready"))
        prefs={"layout.css.devPixelsPerPx":"1.0","ui.systemUsesDarkTheme":0,"browser.startup.homepage":"about:blank","datareporting.healthreport.uploadEnabled":False,"browser.download.folderList":2,"browser.download.dir":str(downloads),"browser.download.useDownloadDir":True,"browser.helperApps.neverAsk.saveToDisk":"application/octet-stream,application/zip,application/x-iwxa,application/vnd.iwxa.package","browser.download.alwaysOpenPanel":False}
        caps={"browserName":"firefox","unhandledPromptBehavior":"ignore","moz:firefoxOptions":{"args":["-headless"],"prefs":prefs}}
        sid=req("/session",{"capabilities":{"alwaysMatch":caps}})["sessionId"]
        def call(p,d=None,method=None):return req("/session/"+sid+p,d,method)
        def js(code,args=None):return call("/execute/sync",{"script":code,"args":args or []})
        def query(sel):
            return call("/element",{"using":"css selector","value":sel})["element-6066-11e4-a52e-4f735466cecf"]
        def visible(sel):
            return js("const x=document.querySelector(arguments[0]);return !!x&&!!x.getClientRects().length&&!x.closest('[hidden]')",[sel])
        def enabled(sel):
            return js("const x=document.querySelector(arguments[0]);return !!x&&!!x.getClientRects().length&&!x.disabled&&!x.closest('[hidden]')",[sel])
        def load(path,sel=None):
            call("/url",{"url":BASE+path})
            wait(lambda:js("return document.readyState==='complete'"),40)
            if sel:wait(lambda:visible(sel),40)
        def click(sel):
            wait(lambda:enabled(sel),35)
            call("/element/"+query(sel)+"/click",{})
        def reveal(sel):
            js("""let x=document.querySelector(arguments[0]);if(!x)return;let parents=[];for(let n=x.parentElement;n;n=n.parentElement){if(n.tagName==='DETAILS'&&!n.open)parents.unshift(n)}for(const d of parents)d.querySelector(':scope > summary').click()""",[sel])
            wait(lambda:visible(sel),30)
        def details(sel):
            wait(lambda:visible(sel),30)
            if not js("return document.querySelector(arguments[0]).open",[sel]):click(sel+" > summary")
        def choose(sel,value):
            wait(lambda:enabled(sel))
            js("""let e=document.querySelector(arguments[0]);let o=Array.from(e.options).find(x=>x.value===arguments[1]);if(!o||o.disabled)throw Error('UNAVAILABLE_OPTION');e.value=o.value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))""",[sel,value])
            wait(lambda:js("return document.querySelector(arguments[0]).value===arguments[1]",[sel,value]))
        def fill(form,fields):
            reveal(form)
            for name,value in fields.items():
                sel=form+' [name="'+name+'"]'
                wait(lambda:enabled(sel))
                kind=js("const e=document.querySelector(arguments[0]);return e.tagName==='SELECT'?'select':e.type",[sel])
                if kind=="select":choose(sel,value)
                elif kind in ("date","time"):
                    js("""let e=document.querySelector(arguments[0]);e.value=arguments[1];e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))""",[sel,value])
                else:
                    el=query(sel)
                    call("/element/"+el+"/clear",{})
                    call("/element/"+el+"/value",{"text":value})
                assert js("return document.querySelector(arguments[0]).value===arguments[1]",[sel,value]),"FIELD_VALUE"
        def checked(sel,want=True):
            wait(lambda:enabled(sel),30)
            if js("return document.querySelector(arguments[0]).checked",[sel])!=want:click(sel)
            assert js("return document.querySelector(arguments[0]).checked===arguments[1]",[sel,want])
        def records():
            return js("return JSON.parse(sessionStorage.getItem('ru.iwxa.club.session.v1')||'{\"objects\":[]}').objects")
        def row(oid):
            return next((r for r in records() if r.get("objectId")==oid),None)
        def alert_accept():
            try:
                call("/alert/text",method="GET")
                call("/alert/accept",{})
                return True
            except Exception:return False
        def expected_prompt(prefix,timeout=35):
            # Only the actual WebDriver prompt is inspected; never override window.confirm.
            text=wait(lambda:call("/alert/text",method="GET"),timeout)
            if not text.startswith(prefix):
                call("/alert/dismiss",{})
                raise RuntimeError("UNEXPECTED_BROWSER_PROMPT")
            call("/alert/accept",{})
            return True
        def click_alert(sel):
            try:click(sel)
            except Exception:
                if not alert_accept():raise
            alert_accept()
        def crop(name,selectors):
            try:
                wait(lambda:all(visible(x) for x in selectors),12)
                for width in (1000,900,820):
                    call("/window/rect",{"width":width,"height":1150})
                    js("""const ns=arguments[0].map(s=>document.querySelector(s));ns[0].scrollIntoView({block:'center',inline:'nearest'});const a=ns.map(n=>n.getBoundingClientRect());const top=Math.min(...a.map(r=>r.top)),bottom=Math.max(...a.map(r=>r.bottom));window.scrollBy(0,Math.round((top+bottom-innerHeight)/2));""",[selectors])
                    time.sleep(.35)
                    box=js("""const ns=arguments[0].map(s=>document.querySelector(s));if(ns.some(x=>!x||!x.getClientRects().length))return null;const r=ns.map(n=>n.getBoundingClientRect());return {left:Math.min(...r.map(x=>x.left)),top:Math.min(...r.map(x=>x.top)),right:Math.max(...r.map(x=>x.right)),bottom:Math.max(...r.map(x=>x.bottom)),w:innerWidth,h:innerHeight};""",[selectors])
                    if not box:continue
                    if box["left"]< -1 or box["right"]>box["w"]+1 or box["top"]< -1 or box["bottom"]>box["h"]+1:continue
                    if box["right"]-box["left"]>880 or box["bottom"]-box["top"]>700:continue
                    raw=base64.b64decode(call("/screenshot"))
                    im=Image.open(io.BytesIO(raw)).convert("RGB")
                    sx,sy=im.width/box["w"],im.height/box["h"]
                    coord=(max(0,int((box["left"]-10)*sx)),max(0,int((box["top"]-10)*sy)),min(im.width,int((box["right"]+10)*sx+.99)),min(im.height,int((box["bottom"]+10)*sy+.99)))
                    fragment=im.crop(coord)
                    if not (130<=fragment.width<=900 and 35<=fragment.height<=720 and fragment.width*fragment.height<im.width*im.height*.68):continue
                    dest=io.BytesIO();fragment.quantize(colors=128).save(dest,format="PNG",optimize=True);data=dest.getvalue()
                    assert len(data)<180000
                    print(f"GUIDE_REGION {name} {fragment.width} {fragment.height} {len(data)} {hashlib.sha256(data).hexdigest()}",flush=True)
                    seen.add(name)
                    return
                raise RuntimeError("REGION_TOO_LARGE")
            except Exception as exc:
                issues.append(name)
                print("GUIDE_FRAGMENT_FAILED "+name+" "+type(exc).__name__,flush=True)
            finally:call("/window/rect",{"width":1000,"height":1150})
        def tid(name):return '[data-testid="'+name+'"]'
        nav=tid("club-cabinet-navigation")
        def view(name):
            click('[data-club-cabinet-destination="'+name+'"]')
        def cabinet():
            load("/workspace/#/domain",nav)
        def open_area():
            if visible(tid("club-workspace-resume-choice")):
                if visible(tid("club-workspace-resume-one")):click(tid("club-workspace-resume-one"))
                else:
                    s=tid("club-workspace-resume-choice")+" select"
                    value=js("return Array.from(document.querySelector(arguments[0]).options).find(o=>o.value&&!o.disabled)?.value",[s])
                    choose(s,value)
            wait(lambda:visible(tid("club-native-today")) or visible(tid("club-workspace-data-actions")),40)
        def data_panel():
            view("data");details(tid("club-workspace-data-actions"))
        def save_pending(prefix,expected):
            data_panel()
            click(tid("club-open-temporary-results"))
            dialog="[data-club-session-dialog]"
            wait(lambda:js("return document.querySelector(arguments[0]).open",[dialog]))
            # Original list defaults are preserved. Select the real pending records only.
            choices=js("""return Array.from(document.querySelectorAll('[data-workspace-list] input[type=checkbox]')).map(x=>({checked:x.checked,disabled:x.disabled}));""")
            if choices:
                js("""for(const x of document.querySelectorAll('[data-workspace-list] input[type=checkbox]'))if(!x.checked&&!x.disabled)x.click()""")
            if prefix=="05":
                crop("05-tab-results",[dialog+" .club-session-primary-actions",dialog+" [data-workspace-list]"])
            click("[data-workspace-t2-send]")
            preview=tid("club-t0-import-preview")
            wait(lambda:visible(preview),40)
            opt=tid("club-t0-import-workspace-choice")
            if visible(opt) and not js("return !!document.querySelector(arguments[0]+'[aria-pressed=true]')",[opt]):click(opt)
            wait(lambda:js("return document.querySelector(arguments[0])?.getAttribute('data-club-save-readiness')==='READY'",[preview]),40)
            assert js("return document.querySelectorAll(arguments[0]+' input[data-testid=club-t0-import-object-checkbox]:checked').length",[preview])==expected,"SAVE_COUNT"
            checked(tid("club-t0-import-consent"))
            if prefix=="05":crop("05-save-selection",[tid("club-t0-import-workspace-choices"),preview])
            click(tid("club-t0-import-confirm"))
            report_sel=tid("club-t0-import-report")
            wait(lambda:visible(report_sel) and js("return document.querySelector(arguments[0]).innerText.includes(arguments[1])",[report_sel,f"{expected} из {expected}"]),45)
            if prefix=="05":crop("05-save-confirmed",[report_sel])
            return True
        def new_tab():
            old=call("/window")
            info=call("/window/new",{"type":"tab"})
            call("/window",{"handle":info["handle"]})
            # Fresh same-origin tab: no sessionStorage manipulation or seeded records.
            cabinet()
            return old
        def family(key):
            view("data")
            details(tid("club-workspace-all-families"))
            a=tid("club-family-"+key)
            wait(lambda:js("const b=document.querySelector(arguments[0]);return !!b&&b.innerText.includes('1 сохранено')",[a]),40)
            click(a+" button")
            wait(lambda:visible(tid("club-workspace-selected-detail")),30)
            return a
        call("/window/rect",{"width":1000,"height":1150})
        stage="04-open-host";cabinet()
        assert js("return window.isSecureContext===true && location.origin===arguments[0]",[BASE]),"SECURE_LOCAL_ORIGIN"
        report("NATIVE_CABINET_MOUNT=PASS")
        stage="04-select-today";view("today")
        stage="04-first-steps"
        wait(lambda:visible(tid("club-cabinet-start")),35)
        assert js("return document.querySelectorAll(arguments[0]+' button[data-club-cabinet-destination]').length===9",[nav])
        if not js("return document.querySelector(arguments[0]).open",[tid("club-cabinet-start")]):click(tid("club-cabinet-start")+" > summary")
        crop("04-cabinet-navigation",[nav])
        crop("04-first-steps",[tid("club-cabinet-start")])
        view("data");wait(lambda:visible(tid("club-workspace-first-save")),30)
        crop("05-enable-saving",[tid("club-workspace-first-save")]);report("FIRST_VISIT_WITHOUT_PROFILE=PASS")
        stage="05-prepare-records"
        today=js("const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)")
        date=datetime.date.fromisoformat(today)
        end=(date+datetime.timedelta(days=14)).isoformat()
        tomorrow=(date+datetime.timedelta(days=1)).isoformat()
        load("/tools/action-route/#club-week-plan","[data-club-week-form]")
        fill("[data-club-week-form]",{"title":"Проверить реестр заказов","date":today,"start":"10:00","durationMinutes":"60","kind":"personal","note":"Сверить 20 строк"})
        click("[data-club-week-save]")
        wait(lambda:row("club-week-plan"),25)
        load("/tools/personal-economy/","[data-pe-form]")
        fill("[data-pe-form]",{"regularIncome":"65000","stableIrregularIncome":"0","variableAdditionalIncome":"0","otherPredictableIncome":"0","mandatoryExpenses":"32000","variableExpenses":"12000","debtPayments":"0","otherRegularPayments":"0","reserve":"18000","expectedLargeExpenses90Days":"0"})
        click("[data-pe-form] button[type=submit]")
        wait(lambda:row("personal-economy"),25)
        fill("[data-cash-calendar-setup]",{"startDate":today,"endDate":end,"openingAvailableRUB":"18000","minimumBufferRUB":"5000"})
        click("[data-cash-calendar-setup] button[type=submit]")
        fill("[data-cash-calendar-entry]",{"date":tomorrow,"amountRUB":"-3000","category":"utilities","status":"planned","note":"Оплата коммунальных услуг"})
        before=row("personal-economy")["updatedAt"]
        click("[data-cash-calendar-save]")
        wait(lambda:row("personal-economy") and row("personal-economy")["updatedAt"]!=before)
        assert {r["objectId"] for r in records()}=={"club-week-plan","personal-economy"},"TWO_SOURCE_RECORDS"
        report("TWO_TEMPORARY_RECORDS=PASS")
        stage="05-native-save"
        cabinet();view("data")
        click(tid("club-create-personal-space"))
        wait(lambda:not visible(tid("club-workspace-first-save")),40)
        save_pending("05",2)
        saved={r["objectId"]:r for r in records()}
        assert all(saved[x].get("kernelSource",{}).get("syncedUpdatedAt")==saved[x]["updatedAt"] for x in ("club-week-plan","personal-economy")),"SAVE_RECEIPTS"
        report("NATIVE_TWO_RECORD_SAVE=PASS")
        stage="06-fresh-readback"
        new_tab()
        assert not records(),"FRESH_TAB_NOT_EMPTY"
        if visible(tid("club-workspace-resume-choice")):crop("06-open-area",[tid("club-workspace-resume-choice")])
        open_area();view("today")
        wait(lambda:visible(tid("club-native-today")+" .club-cabinet-digest"),45)
        crop("04-today-digest",[tid("club-native-today")+" .club-cabinet-digest"])
        crop("04-next-obligation",[tid("club-today-continuity")+" article:first-of-type"])
        stage="06-exact-restore"
        a=family("personal-economy-map")
        crop("06-records-by-topic",[a])
        d=tid("club-workspace-selected-detail")
        click(d+" > section:first-child li button")
        detail=d+" [data-testid=club-result-detail]"
        wait(lambda:visible(detail),30)
        crop("06-selected-result",[d+" > section:nth-child(2) > div:first-of-type",detail+" > header",detail+" > dl > div:first-child"])
        click(tid("club-restore-to-tool"))
        rc=tid("club-t2-restore-card")
        wait(lambda:visible(rc),35)
        target=rc+' input[data-club-restore-object-id="personal-economy"]'
        wait(lambda:enabled(target),30)
        checked(target)
        # Only the requested record is selected.
        assert js("return Array.from(document.querySelectorAll(arguments[0]+' input[data-club-restore-object-id]:checked')).map(x=>x.getAttribute('data-club-restore-object-id')).join(',')==='personal-economy'",[rc]),"RESTORE_SCOPE"
        crop("06-restore-selection",[rc])
        confirm=rc+" > button:last-of-type"
        assert js("return document.querySelector(arguments[0]).textContent.trim()==='Открыть выбранные записи'",[confirm]),"RESTORE_CONFIRM_CONTROL"
        stage="06-wait-native-confirmation"
        try:click(confirm)
        except Exception:
            # A prompt may already be present when the click command returns.
            pass
        expected_prompt("Загрузить 1 новых, связать 0 и обновить 0 результатов?")
        report("RESTORE_NATIVE_PROMPT_CONFIRMED=PASS")
        stage="06-restored-receipt"
        complete=tid("club-t2-restore-completed")
        wait(lambda:visible(complete),40)
        assert {r["objectId"] for r in records()}=={"personal-economy"},"RESTORE_EXACT_SET"
        restored=row("personal-economy")
        assert restored["data"]==saved["personal-economy"]["data"],"RESTORE_EXACT_DATA"
        assert restored["kernelSource"]["revision"]==saved["personal-economy"]["kernelSource"]["revision"],"RESTORE_EXACT_REVISION"
        click(complete+" a")
        wait(lambda:visible("[data-pe-form]"),40)
        assert js("return document.querySelector('[data-pe-form] [name=regularIncome]').value==='65000'"),"RESTORED_INCOME"
        assert js("return document.querySelector('[data-pe-form] [name=reserve]').value==='18000'"),"RESTORED_RESERVE"
        crop("06-resumed-editor",["[data-pe-form] label:has([name=regularIncome])","[data-pe-form] label:has([name=stableIrregularIncome])","[data-pe-form] label:has([name=variableAdditionalIncome])","[data-pe-form] label:has([name=otherPredictableIncome])"])
        report("NATIVE_FRESH_TAB_EXACT_READBACK=PASS")
        stage="06-update"
        fill("[data-pe-form]",{"regularIncome":"67000"})
        click("[data-pe-form] button[type=submit]")
        wait(lambda:row("personal-economy") and row("personal-economy")["data"]["input"]["regularIncome"] in ("67000",67000),25)
        # Reuse original save-result link for the already restored record.
        click("[data-pe-status] a.club-save-link")
        preview=tid("club-t0-import-preview")
        wait(lambda:visible(preview),40)
        wait(lambda:js("return document.querySelector(arguments[0])?.getAttribute('data-club-save-readiness')==='READY'",[preview]),40)
        checked(tid("club-t0-import-consent"));click(tid("club-t0-import-confirm"))
        wait(lambda:visible(tid("club-t0-import-report")) and js("return document.querySelector(arguments[0]).innerText.includes('1 из 1')",[tid("club-t0-import-report")]),40)
        updated=row("personal-economy")
        assert updated and updated["kernelSource"]["revision"]>restored["kernelSource"]["revision"],"UPDATE_REVISION"
        new_tab();open_area();family("project-draft")
        assert js("return document.querySelector(arguments[0]).innerText.includes('1 сохранено')",[tid("club-family-project-draft")]),"OTHER_RECORD_PRESERVED"
        family("personal-economy-map")
        detail=tid("club-workspace-selected-detail")
        click(detail+" > section:first-child li button")
        wait(lambda:visible(detail+" [data-testid=club-result-detail]"))
        report("NATIVE_UPDATE_AND_OTHER_RESULT_READBACK=PASS")
        stage="07-export"
        data_panel();exchange=tid("club-exchange-copy")
        crop("07-exchange-entry",[tid("club-workspace-data-actions")+" .club-data-block:has("+exchange+")"])
        click(exchange)
        wait(lambda:visible(tid("packages-tab-export")) or visible(tid("export-view")),45)
        if visible(tid("packages-tab-export")):click(tid("packages-tab-export"))
        wait(lambda:visible(tid("export-view")))
        ev=tid("export-view")
        # Select a single existing Workspace using the original rendered checkbox.
        js("""const root=document.querySelector(arguments[0]);const fields=Array.from(root.querySelectorAll('fieldset'));const f=fields.find(x=>/рабоч.*област/i.test(x.querySelector('legend')?.textContent||''));if(f){const c=Array.from(f.querySelectorAll('input[type=checkbox]:not(:disabled)'));if(c.length===1&&!c[0].checked)c[0].click()}""",[ev])
        if visible(tid("export-ack-sensitive")):checked(tid("export-ack-sensitive"))
        click(tid("export-preview"))
        wait(lambda:visible(tid("export-preview-result")),40)
        crop("07-export-selection",[tid("export-preview-result")])
        click(tid("export-package"))
        wait(lambda:visible(tid("export-artifact")),45)
        click(tid("export-download"))
        file=wait(lambda:next((p for p in downloads.glob("*.iwxa") if p.is_file() and p.stat().st_size>0 and not list(downloads.glob("*.part"))),None),45)
        assert file.stat().st_size>100,"EMPTY_EXPORT"
        if visible(tid("export-confirm-saved-file")):checked(tid("export-confirm-saved-file"))
        if enabled(tid("export-confirm")):click(tid("export-confirm"))
        report("PHYSICAL_IWXA_DOWNLOAD=PASS")
        stage="07-check-file"
        second=downloads/("copy-"+file.name)
        shutil.copyfile(file,second)
        digest=hashlib.sha256(file.read_bytes()).hexdigest()
        assert hashlib.sha256(second.read_bytes()).hexdigest()==digest,"COPY_DIGEST"
        load("/projects/#club-backup-file-check")
        reveal("[data-club-backup-file]")
        call("/element/"+query("[data-club-backup-file]")+"/value",{"text":str(second)})
        ref="[data-club-backup-reference]"
        call("/element/"+query(ref)+"/value",{"text":digest})
        click("[data-club-backup-verify]")
        wait(lambda:js("return document.querySelector('[data-club-backup-detail]').innerText.includes(arguments[0])",[digest]),25)
        crop("07-check-file",["[data-club-backup-file]","[data-club-backup-verify]","[data-club-backup-detail]"])
        report("PHYSICAL_COPY_HASH=PASS")
        stage="07-import"
        load("/workspace/exchange/")
        wait(lambda:visible(tid("packages-tab-import")),45)
        click(tid("packages-tab-import"))
        wait(lambda:enabled(tid("import-file")),25)
        call("/element/"+query(tid("import-file"))+"/value",{"text":str(second)})
        wait(lambda:visible(tid("import-preview")),45)
        choose(tid("import-mode"),"new-workspace")
        crop("07-import-selection",[tid("import-mode")+"",tid("import-conflict"),tid("import-preview")+" fieldset:has(legend):nth-of-type(3)"])
        click(tid("import-commit"))
        wait(lambda:visible(tid("import-receipt")) and js("return document.querySelector(arguments[0]).getAttribute('data-import-state')==='committed'",[tid("import-view")]),50)
        report("PHYSICAL_IWXA_IMPORT=PASS")
        stage="07-import-readback"
        new_tab();view("data");details(tid("club-workspace-data-actions"))
        sel=tid("club-workspace-data-actions")+" select"
        wait(lambda:js("return Array.from(document.querySelector(arguments[0]).options).filter(x=>x.value&&!x.disabled).length>=2",[sel]),40)
        value=js("const e=document.querySelector(arguments[0]);return Array.from(e.options).filter(o=>o.value&&!o.disabled).at(-1).value",[sel])
        choose(sel,value)
        family("personal-economy-map")
        detail=tid("club-workspace-selected-detail")
        click(detail+" > section:first-child li button")
        wait(lambda:visible(detail+" [data-testid=club-result-detail]"))
        crop("07-restored-result",[detail+" [data-testid=club-result-detail] > header",detail+" [data-testid=club-result-detail] > dl > div:first-child"])
        report("IMPORTED_WORKSPACE_READBACK=PASS")
    except Exception as exc:
        issues.append(stage)
        import traceback
        frames=traceback.extract_tb(exc.__traceback__)
        print("GUIDE_SCENARIO_FAILED "+stage+" "+type(exc).__name__+" lines="+",".join(str(f.lineno) for f in frames if f.filename.endswith("club_native_guide_capture.py")),flush=True)
        if sid:
            try:
                diagnostic=js("""return {secure:window.isSecureContext,loopback:location.hostname==='localhost',ready:document.readyState==='complete',cabinet:!!document.querySelector('[data-testid=club-cabinet-navigation]'),root:!!document.querySelector('[data-club-workspace-root]'),first:!!document.querySelector('[data-testid=club-cabinet-start]'),save:!!document.querySelector('[data-testid=club-workspace-first-save]'),nativeToday:!!document.querySelector('[data-testid=club-native-today]'),error:!!document.querySelector('[role=alert]'),sessionObjects:JSON.parse(sessionStorage.getItem('ru.iwxa.club.session.v1')||'{\"objects\":[]}').objects.length}""")
                print("GUIDE_HOST_DIAGNOSTIC "+json.dumps(diagnostic),flush=True)
            except Exception:print("GUIDE_HOST_DIAGNOSTIC_UNAVAILABLE",flush=True)
    finally:
        if sid:
            try:req("/session/"+sid,method="DELETE")
            except Exception:pass
        driver.terminate();server.terminate()
        shutil.rmtree(downloads,ignore_errors=True)
    print("GUIDE_NATIVE_CAPTURE_COUNT="+str(len(seen)),flush=True)
    print("GUIDE_NATIVE_CAPTURE_ISSUES="+str(len(issues)),flush=True)
    if issues:raise SystemExit(1)
    print("GUIDE_NATIVE_SCENARIO_AND_REGION_CHECKS=PASS",flush=True)
    print("GUIDE_IMAGE_RETENTION=NOT_RUN",flush=True)
if __name__=="__main__":
    capture()
