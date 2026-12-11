// Real browser qualification of the exact packaged loopback Host; synthetic
// profile only. Run after the acceptance server is started, never on a domain.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {chromium,firefox} from "playwright";

const origin=process.env.T3_ACCEPTANCE_ORIGIN;
assert.ok(["http://localhost:18446","http://localhost:18447"].includes(origin),"exact isolated 0.4.3/0.4.4 qualification origin required");
const mode="iwxa-t3-domain-mode-v1";
const active="/_iwxa/t3-domain-mode-enabled";
const prefix="iwxa-t3-domain-snapshot:";
const path="/_iwxa/brand/logo.svg";
const marker="t3-043-synthetic-sentinel";
const msg=(page,type)=>page.evaluate(type=>new Promise((resolve,reject)=>{
  const worker=navigator.serviceWorker.controller;
  if(!worker){reject(Error("No controller"));return;}
  const c=new MessageChannel();
  const timer=setTimeout(()=>{c.port1.close();reject(Error("Worker timeout"));},60000);
  c.port1.onmessage=e=>{clearTimeout(timer);c.port1.close();resolve(e.data);};
  worker.postMessage({type},[c.port2]);
}),type);
async function pageReady(page){
  await page.waitForFunction(()=>document.documentElement.hasAttribute("data-iwxa-t3-autonomous")&&!!navigator.serviceWorker.controller,{},{timeout:90000});
}
async function sentinel(page,write){
  return page.evaluate(({marker,write})=>new Promise((ok,bad)=>{
    const req=indexedDB.open("t3-043-synthetic-only",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("records");
    req.onerror=()=>bad(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction("records",write?"readwrite":"readonly"),store=tx.objectStore("records");
      const request=write?store.put("preserved",marker):store.get(marker);
      request.onerror=()=>bad(request.error);tx.onabort=()=>bad(tx.error);
      tx.oncomplete=()=>{db.close();ok(write?"preserved":request.result);};
    };
  }),{marker,write});
}
for(const [name,engine] of [["Firefox",firefox],["Chromium",chromium]])test(name+" installed recovery, cold restart and synthetic data preservation",{timeout:240000},async()=>{
  const profile=mkdtempSync(join(tmpdir(),"iwxa-t3-043-"+name+"-"));
  let context;
  try {
    const open=()=>engine.launchPersistentContext(profile,{headless:true});
    context=await open();
    let page=context.pages()[0]||await context.newPage();
    let consent=0;
    page.on("dialog",d=>{consent++;void d.accept();});
    await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
    await page.locator("#iwxa-t3-install-launcher").click();
    const install=page.locator("#iwxa-t3-install-offline");
    await install.waitFor({state:"visible"});await install.click({timeout:60000});
    await pageReady(page);
    assert.ok(consent>=1,"explicit install confirmation");
    const initial=await msg(page,"T3_STATUS");
    assert.equal(initial.active,true);assert.equal(initial.complete,true);
    const version=initial.version;
    assert.equal(await sentinel(page,true),"preserved");
    // Keep the real resource length, but change its bytes.
    await page.evaluate(async({prefix,version,path})=>{
      const cache=await caches.open(prefix+version),entry=await cache.match(path);
      const n=(await entry.arrayBuffer()).byteLength;
      await cache.put(path,new Response(new Uint8Array(n).fill(65)));
    },{prefix,version,path});
    let state=await msg(page,"T3_STATUS");
    assert.equal(state.active,true);assert.equal(state.complete,false);
    assert.equal(await page.evaluate(path=>fetch(path).then(r=>r.status),path),503);
    // Remove the whole static snapshot, but never the mode marker or user DB.
    assert.equal(await page.evaluate(name=>caches.delete(name),prefix+version),true);
    assert.equal(await page.evaluate(async({mode,active})=>!!(await(await caches.open(mode)).match(active)),{mode,active}),true);
    await context.close();context=null;
    context=await open();page=context.pages()[0]||await context.newPage();
    let approveRecovery=false, recoveryPrompts=0;
    page.on("dialog",d=>{recoveryPrompts++;void (approveRecovery?d.accept():d.dismiss());});
    const recovered=await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
    assert.equal(recovered.status(),503,"cold navigation must not silently use network");
    assert.match(recovered.headers()["content-security-policy"],/default-src 'none'/);
    await page.locator("#repair").waitFor({state:"visible"});
    state=await msg(page,"T3_STATUS");
    assert.equal(state.active,true);assert.equal(state.complete,false);assert.equal(state.version,version);
    // A fetch from the emergency page is blocked by its strict CSP before
    // reaching the Worker. Preserve that defense; do not expect an HTTP 503.
    const blocked=await page.evaluate(async path=>{
      const violation=new Promise(resolve=>{
        const timer=setTimeout(()=>resolve(null),5000);
        addEventListener("securitypolicyviolation",event=>{
          if(event.effectiveDirective!=="connect-src")return;
          clearTimeout(timer);resolve(event.effectiveDirective);
        });
      });
      const response=await fetch(path).then(()=>true,()=>false);
      return {response,directive:await violation};
    },path);
    assert.equal(blocked.response,false,"emergency page cannot fetch resources");
    assert.equal(blocked.directive,"connect-src","blocked by CSP");
    // Declining recovery must not install anything or switch to online mode.
    const repair=page.locator("#repair");
    await repair.click();
    await page.waitForFunction(()=>!document.getElementById("repair")?.disabled);
    assert.equal(recoveryPrompts,1,"separate recovery confirmation was displayed");
    state=await msg(page,"T3_STATUS");
    assert.equal(state.active,true);assert.equal(state.complete,false);
    assert.equal(await page.evaluate(name=>caches.has(name),prefix+version),false);
    // Actual recovery button: check, confirm, install, reload.
    approveRecovery=true;
    await repair.click();
    await pageReady(page);
    assert.equal(recoveryPrompts,2,"recovery was separately confirmed");
    state=await msg(page,"T3_STATUS");
    assert.equal(state.active,true);assert.equal(state.complete,true);
    assert.equal(state.version,version);
    assert.equal(await sentinel(page,false),"preserved");
    await context.setOffline(true);
    await page.reload({waitUntil:"domcontentloaded"});await pageReady(page);
    assert.equal((await msg(page,"T3_STATUS")).complete,true);
    assert.equal(await sentinel(page,false),"preserved");
    console.log("T3_043_BROWSER_RECOVERY_PASS",name,version);
  }finally{
    if(context)await context.close();
    rmSync(profile,{recursive:true,force:true});
  }
});
