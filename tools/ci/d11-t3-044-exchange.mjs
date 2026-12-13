import { createServer } from 'node:https';
import { createHash, X509Certificate } from 'node:crypto';
import { readFileSync,mkdtempSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import sirv from 'sirv';
import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
const FIXTURE={"id":"Региональная доставка 1–2 декабря","days":["2026-12-01","2026-12-02"],"orders":[{"id":"order-0","day":"2026-12-01","customerId":"customer","zone":0,"xKm":3,"yKm":4,"weightKg":100,"volumeM3":1,"serviceMinutes":10,"windowStart":540,"windowEnd":960},{"id":"order-1","day":"2026-12-02","customerId":"customer","zone":0,"xKm":3,"yKm":4,"weightKg":100,"volumeM3":1,"serviceMinutes":10,"windowStart":540,"windowEnd":960}],"fleet":[{"id":"truck","kind":"owned","zone":0,"capacityKg":1000,"capacityM3":10,"shiftStart":480,"shiftEnd":1080,"kmRateRub":20,"hourRateRub":200,"activationRub":0}],"warehouse":{"bays":1,"loadMinutes":20,"dailyOrderCapacity":10,"pickers":2,"pickMinutesPerOrder":10,"pickingStartMinute":420,"pickingEndMinute":1080,"turnaroundMinutes":15,"maxRunsPerVehicle":2,"maxStopsPerTrip":5},"road":{"gridDetourFactor":1.1,"avgKmHour":40},"ownedDailyFixedRub":100,"fuelMultiplier":1};
const host='advice-logistics.ru', origin='https://'+host;
const profile=mkdtempSync(join(tmpdir(),'advice-source-'));
const receiving=mkdtempSync(join(tmpdir(),'advice-receiver-'));
let browserProfile=profile;
const key=join(profile,'key.pem'),cert=join(profile,'cert.pem');
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',key,'-out',cert,'-subj','/CN='+host,'-addext','subjectAltName=DNS:'+host],{stdio:'ignore'});
const spki=createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({format:'der',type:'spki'})).digest('base64');
const dist=resolve(process.env.D11_TEST_DIST || 'dist');
const manifest=JSON.parse(readFileSync(join(dist,'t3-offline-manifest.json'),'utf8'));
assert.ok(manifest.complete_static_tree);
assert.ok(manifest.files.every(f=>!/(?:params_shard|\.gguf$|\.safetensors$)/i.test(f.path)));
const siteManifest={version:manifest.version,count:manifest.files.length};
const sir=sirv(dist,{dev:false,extensions:['html'],single:false,dotfiles:true});
const blocked=new Set(), errors=[]; const http=[]; let serverStopped=false;
const server=createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
 if (!['GET','HEAD'].includes(req.method)) {blocked.add(req.method+' '+req.url); res.writeHead(405);return res.end();}
 http.push(req.url); sir(req,res,()=>{res.writeHead(404);res.end();});
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const port=server.address().port;
let browser,stage="BROWSER_START";
try {
 const launch=()=>puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,env:Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(https?|all|no)_proxy$/i.test(k))),userDataDir:browserProfile,args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP '+host+' 127.0.0.1:'+port+', MAP * ~NOTFOUND','--ignore-certificate-errors-spki-list='+spki]});
 browser=await launch();
 
 let page=await browser.newPage(); await page.setViewport({width:1440,height:900});page.setDefaultTimeout(22000);
 
 const goto=async p=>{const r=await page.goto(origin+p,{waitUntil:'domcontentloaded',timeout:22000});if(r)assert.equal(r.status(),200);};
 const sel=d=>'[data-testid="'+d+'"]';
 const wait=x=>page.waitForSelector(x,{visible:true});
 const click=async d=>{await wait(sel(d));await page.click(sel(d));}
 const watch=()=>{page.on('pageerror',()=>errors.push('PAGE_ERROR'));page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(origin)&&!r.url().endsWith('/favicon.ico'))errors.push('HTTP_FAILURE');});};
 const createWorkspace=async()=>{
   await goto('/workspace/#/workspaces');
   await click('new-workspace-toggle');await click('create-workspace-confirm');
   await page.waitForFunction(()=>location.hash.startsWith('#/workspace/'));
   return decodeURIComponent(new URL(page.url()).hash.split('/').at(-1));
 };
 stage='CREATE_TWO';
 watch();const unrelated=await createWorkspace(), source=await createWorkspace();
 assert.ok(source&&unrelated&&source!==unrelated);
 const input=join(profile,'training.json');
 writeFileSync(input,JSON.stringify(FIXTURE));
 stage='NATIVE_CALCULATION';
 await goto('/tools/delivery-network-planner/');
 await wait(sel('d11-delivery-start-own'));
 const file='main input[type="file"][accept*=".json"]';
 const picker=await page.waitForSelector(file);
 await picker.uploadFile(input);
 await page.waitForFunction(()=>!!document.querySelector('[data-testid="d11-delivery-own-editor"]')||Array.from(document.querySelectorAll('main input')).some(x=>x.value==='Региональная доставка 1–2 декабря'));
 const calculate=await page.$(sel('d11-delivery-calculate'));
 if(calculate&&!await calculate.evaluate(x=>x.disabled))await calculate.click();
 await page.waitForFunction(()=>[...document.querySelectorAll('main button')].some(n=>n.getClientRects().length&&!n.disabled&&n.textContent.trim()==='Сохранить результат'));
 console.log('DELIVERY_SYNTHETIC_CALCULATE_PASS');
 const b=(await Promise.all((await page.$$('main button')).map(async el=>({el,ready:await el.evaluate(n=>!!n.offsetWidth&&!n.disabled&&n.textContent.trim()==='Сохранить результат')})))).find(x=>x.ready);
 await b.el.click();
 await wait('[role="dialog"] textarea[aria-label="Полные данные результата D11"]');
 const packet=await page.$eval('[role="dialog"] textarea[aria-label="Полные данные результата D11"]',n=>JSON.parse(n.value));
 assert.equal(packet.domainId,'D11');
 assert.ok(JSON.stringify(packet).includes('Региональная доставка 1–2 декабря'));
 assert.equal(packet.result.data.caseId,undefined);
 await page.click('[role="dialog"] input[type="checkbox"]');
 await click('d11-same-tab-transfer');
 await wait(sel('d11-review-before-save'));
 await wait(sel('d11-workspace-choice'));
 stage='SOURCE_SAVE';
 const where=sel('d11-workspace-choice')+'[data-t2-workspace-id='+JSON.stringify(source)+']';
 const storage=await page.$(sel('d11-storage-settings')+':not([open]) > summary');if(storage)await storage.click();
 await wait(where);if(!await page.$(where+'[aria-pressed=true]'))await page.click(where);
 await page.waitForSelector(where+'[aria-pressed=true]');
 for(const el of await page.$$(sel('d11-review-before-save')+' label')){
  if(await el.evaluate(n=>n.innerText.includes('Я проверил(а) данные и разрешаю')&&!!n.querySelector('input[type="checkbox"]:not(:checked):not(:disabled)'))){await el.click();break;}
 }
 await page.waitForFunction(()=>!!document.querySelector('[data-testid=d11-save-proposal]:not(:disabled)'));
 await click('d11-save-proposal');
 const saved=await wait(sel('d11-opened-result'));
 const identity=await saved.evaluate(n=>[n.dataset.t2ObjectId,n.dataset.t2WorkspaceId,n.querySelector("p:nth-of-type(2)")?.textContent]);
 assert.ok(identity[0]);assert.equal(identity[1],source);assert.match(identity[2],/Редакция 1(?:\s|$)/);
 await page.waitForFunction(()=>!document.querySelector('[data-testid=d11-review-before-save]'));
 console.log('NATIVE_PROPOSAL_SAVE_PASS');
 stage='EXCHANGE_ENTRY';
 const nav='details[data-d11-data-menu]';
 const summary=await wait(nav+' > summary');
 if(!await summary.evaluate(e=>e.parentElement.open))await summary.click();
 const entry=await wait(nav+' [data-d11-os-section="exchange"]');await entry.click();
 await wait(sel('export-view'));
 const labels=sel('export-view')+' fieldset:first-of-type label';
 await wait(labels);
 stage='SELECT_ONE_WORKSPACE';
 const states=()=>page.$$eval(labels,els=>els.map(l=>[l.querySelector('span')?.title||l.querySelector('span')?.textContent.trim(),l.querySelector('input').checked]));
 assert.deepEqual((await states()).sort(),[[source,false],[unrelated,false]].sort());
 assert.ok(await page.$eval(sel('export-preview'),n=>n.disabled));
 for(const l of await page.$$(labels)){
   if(await l.$eval('span',(n,id)=>(n.title||n.textContent.trim())===id,source)){await l.click();break;}
 }
 assert.deepEqual((await states()).filter(([,on])=>on).map(([id])=>id),[source]);
 stage='PACKAGE_EXPORT';
 const ack=async id=>{
   const q=sel(id);await wait(q);
   const completed=await page.$eval(q,n=>n.checked);
   if(!completed){const label=await page.$eval(q,n=>!!n.closest('label'));
    if(label){const x=await page.$(q);const l=await x.evaluateHandle(n=>n.closest('label'));await l.asElement().click();}
    else{await page.focus(q);await page.keyboard.press('Space');}
   }
   assert(await page.$eval(q,n=>n.checked),id);
 };
 await click('export-preview');await wait(sel('export-preview-result'));
 const counts=await page.$$eval(sel('export-preview-result')+' dd',els=>els.map(n=>n.textContent.trim()));
 assert.equal(Number(counts[0]),1);assert.equal(Number(counts[1]),1);
 console.log('IWXA_EXPORT_PREVIEW_PASS');
 await ack('export-ack-sensitive');await click('export-package');await wait(sel('export-artifact'));
 const digest=await page.$eval(sel('export-artifact-digest'),n=>n.textContent.trim());
 assert.match(digest,/^[a-f0-9]{64}$/i);
 const archiveName=await page.$eval('#iwxa-exchange-archive-filename',n=>n.textContent.trim());
 assert.match(archiveName,/^[^/\\]+\.iwxa$/);
 const cdp=await page.createCDPSession();
 await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
 await click('export-download');
 const {statSync}=await import('node:fs');const plain=join(profile,archiveName);
 let bytes=0;
 for(let i=0;i<100;i++){try{bytes=statSync(plain).size}catch{}if(bytes>200)break;await new Promise(r=>setTimeout(r,200));}
 assert(bytes>200);
 await ack('export-confirm-saved-file');await click('export-confirm');await wait(sel('export-receipt'));
 assert(await page.$eval(sel('export-receipt'),(el,d)=>el.innerText.includes(d),digest));
 console.log('IWXA_REAL_EXPORT_PASS',bytes);
 await browser.close();browserProfile=receiving;browser=await launch();page=await browser.newPage();
 await page.setViewport({width:1440,height:900});page.setDefaultTimeout(25000);
 watch();stage='DIRECT_IMPORT';await goto('/workspace/exchange/?tab=import#/home');
 await wait(sel('import-file'));assert.equal(await page.$(sel('export-view')),null);
 await (await page.$(sel('import-file'))).uploadFile(plain);
 await wait(sel('import-preview'));
 assert(await page.$eval(sel('import-preview'),(el,d)=>el.innerText.includes(d),digest));
 await page.select(sel('import-mode'),'new-workspace');
 await wait(sel('import-ws-map'));
 const maps=await page.$$(sel('import-ws-map')+' input[type=text]');
 assert.equal(maps.length,1);
 const {randomUUID}=await import('node:crypto');
 const mapped='ws-'+randomUUID();
 await maps[0].click();await maps[0].evaluate(n=>n.select());await page.keyboard.sendCharacter(mapped);
 assert.equal(await maps[0].evaluate(n=>n.value),mapped);
 await click('import-commit');await wait(sel('import-receipt'));
 const receipt=await page.$$eval(sel('import-receipt')+' dd',els=>els.map(n=>n.textContent.trim()));
 assert.equal(await page.$(sel('import-incomplete-notice')),null);
 assert(await page.$eval(sel('import-receipt'),(el,d)=>el.innerText.includes(d),digest));
 assert.equal(Number(receipt[5]),1);
 console.log('IWXA_REAL_IMPORT_NEW_WORKSPACE_PASS',Number(receipt[5]));
 stage='NATIVE_READBACK';await goto('/workspace/#/domain');await wait(sel('d11-workspace-proposals'));
 const target=sel('d11-workspace-choice')+'[data-t2-workspace-id="'+mapped+'"]';
 const wsList=await page.$$eval(sel('d11-workspace-choice'),ns=>[...new Set(ns.map(n=>n.dataset.t2WorkspaceId).filter(Boolean))]);
 if(wsList.length>0)assert.deepEqual(wsList,[mapped]);
 const details=await page.$(sel('d11-storage-settings')+':not([open])>summary');
 if(details)await details.click();
 await wait(target);await page.click(target);
 const row=sel('d11-saved-proposal')+'[data-t2-workspace-id="'+mapped+'"]';
 const show=await page.$(sel('d11-work-show-results')+':not(:disabled)');
 if(show)await show.click();
 await wait(row);
 const label=await page.$eval(row,n=>n.querySelector('span')?.textContent);
 assert.match(label,/Региональная доставка 1–2 декабря/);
 console.log('IWXA_RECEIVER_CATALOG_READBACK_PASS');

 assert.equal(await page.evaluate(async()=>!!(await (await caches.open('iwxa-t3-domain-mode-v1')).match('/_iwxa/t3-domain-mode-enabled'))),false);
 const receiverObject=await page.$eval(row,n=>n.dataset.t2ObjectId);
 assert.ok(receiverObject);assert.equal(receiverObject,identity[0]);
 await page.waitForFunction(s=>!!document.querySelector(s+':not(:disabled)'),{},row);
 const recent=sel('d11-work-open-recent')+'[data-t2-object-id='+JSON.stringify(receiverObject)+']';
 let rBtn=await page.$(recent); if(!rBtn)rBtn=await page.$(sel('d11-work-open-recent'));
 assert.ok(rBtn); await rBtn.scrollIntoView(); await rBtn.click();
 await page.waitForFunction(id=>[...document.querySelectorAll('[data-testid=d11-opened-result]')].some(x=>x.dataset.t2ObjectId===id),{},receiverObject);
 const online=await page.$eval(sel('d11-opened-result'),n=>({rev:n.querySelector('p:nth-of-type(2)')?.textContent,text:n.innerText}));
 assert.ok(/Редакция 1(?:\s|$)/.test(online.rev)&&online.text.includes('Региональная доставка 1–2 декабря'));
 stage='FULL_SITE_OFFLINE_INSTALL';
 await goto('/start/');await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(n=>n.getAttribute('aria-label')==='Автономная версия'));
 const toggle='button[aria-label="Автономная версия"]';await page.click(toggle);
 let clicked=false;
 page.on("dialog",async d=>{if(d.type()==="confirm"&&d.message().startsWith("Установить автономную версию сайта?"))await d.accept();else await d.dismiss();});
 for(const h of await page.$$('button')){
  if(await h.evaluate(e=>e.getClientRects().length&&e.innerText.trim()==='Установить автономную версию'&&!e.disabled)){await h.click();clicked=true;break;}
 }
 assert(clicked);
 await page.waitForFunction(async m=>{
   const key=(await caches.keys()).find(x=>x.includes(m.version));if(!key)return false;
   const snapshot=await (await caches.open(key)).match('/_iwxa/t3-domain-snapshot');
   const mode=await (await caches.open('iwxa-t3-domain-mode-v1')).match('/_iwxa/t3-domain-mode-enabled');
   return !!snapshot&&!!mode&&(await mode.text())===m.version&&(await snapshot.json()).files.length===m.count&&!!navigator.serviceWorker.controller;
 },{timeout:120000},siteManifest);
 console.log('RECEIVING_PROFILE_SITE_INSTALL_PASS',siteManifest.count);

 await browser.close();
 stage='COLD_OFFLINE_READBACK';
 await new Promise(done=>server.close(done));serverStopped=true;
 const countBeforeCold=http.length;
 browser=await launch();page=await browser.newPage();await page.setViewport({width:1440,height:900});page.setDefaultTimeout(28000);
 watch();await page.setOfflineMode(true);
 const off=await page.goto(origin+'/workspace/#/domain',{waitUntil:'domcontentloaded',timeout:18000});
 assert.equal(off?.status(),200);assert.equal(off.fromServiceWorker(),true);
 await wait(sel('d11-workspace-proposals'));
 if(!await page.$(target+'[aria-pressed=true]')){
  const d=await page.$(sel('d11-storage-settings')+':not([open]) > summary');if(d)await d.click();
  await wait(target);await page.click(target);
 }
 if(!await page.$(row)){
   const s=await page.$(sel('d11-work-show-results')+':not(:disabled)');if(s)await s.click();
 }
 await wait(row);await click('d11-work-open-recent');
 await page.waitForFunction(id=>document.querySelector('[data-testid=d11-opened-result]')?.dataset.t2ObjectId===id,{},receiverObject);
 const cold=await page.$eval(sel('d11-opened-result'),n=>({rev:n.querySelector('p:nth-of-type(2)')?.textContent,text:n.innerText}));
 assert.deepEqual(cold,online);assert.equal(http.length,countBeforeCold);
 console.log('COLD_OFFLINE_IMPORTED_PROJECT_EXACT_REVISION_AND_CONTENT_PASS');

 assert.deepEqual(errors,[]);assert.equal(blocked.size,0);
 console.log('D11_NATIVE_TRANSFER_COLD=PASS');
} catch(e){console.error('D11_EXCHANGE_STAGE='+stage); process.exitCode=1;}
finally { if(browser)await browser.close();if(!serverStopped)await new Promise(r=>server.close(r));rmSync(receiving,{force:true,recursive:true});rmSync(profile,{force:true,recursive:true});}
