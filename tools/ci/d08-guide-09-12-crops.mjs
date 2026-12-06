import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {startD08T3Preview,closeD08T3Preview} from './scripts/preview-t3.mjs';
const preview=await startD08T3Preview();
let browser,context,page;
const visible=async sel=>page.waitForSelector(sel,{visible:true,timeout:20000});
const shadow=async sel=>{
 const h=await page.waitForFunction(sel=>{const n=document.querySelector('#iwxa-t3-assistant')?.shadowRoot?.querySelector(sel);return n&&n.getClientRects().length?n:null},{timeout:20000},sel);return h.asElement();
};
const cropHandle=async(name,h)=>{
 assert.ok(h,'D08_GUIDE_TARGET');await h.scrollIntoView();await page.evaluate(()=>document.fonts.ready);
 const b=await h.boundingBox();assert.ok(b&&b.width>=40&&b.height>=22&&b.height<=680,'D08_GUIDE_CROP');
 const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<175000,'D08_GUIDE_SIZE');
 const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 await h.dispose();
};
const crop=async(name,sel)=>cropHandle(name,await visible(sel));
const scrop=async(name,sel)=>cropHandle(name,await shadow(sel));
const clickShadow=async sel=>{const h=await shadow(sel);await h.click();await h.dispose()};
const parentShadow=async(name,sel)=>{const h=await shadow(sel);const p=await h.evaluateHandle(x=>x.parentElement);await h.dispose();await cropHandle(name,p.asElement())};
const open=async path=>{const r=await page.goto(preview.origin+path,{waitUntil:'domcontentloaded',timeout:40000});assert.equal(r?.status(),200,'D08_GUIDE_HTTP');assert.equal(await page.evaluate(()=>location.origin),preview.origin)};
const group=async(name,fn)=>{try{await fn();console.log('D08_GUIDE_'+name+'=PASS');return true;}catch(e){console.log('D08_GUIDE_'+name+'=FAIL');console.log('D08_GUIDE_FAILURE_TYPE='+e.name);console.log('D08_GUIDE_FAILURE_CATEGORY='+(String(e.message).match(/D08_GUIDE_[A-Z_]+/)?.[0]??'OTHER'));return false;}};
try{
 browser=await puppeteer.launch({headless:true,protocolTimeout:30000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage',...preview.browserArgs],defaultViewport:{width:1440,height:1000,deviceScaleFactor:1}});
 context=await browser.createBrowserContext();page=await context.newPage();
 const results=[];
 results.push(await group('OFFLINE_CONTROL',async()=>{
  await open('/');await crop('offline-launcher','#iwxa-t3-install-launcher');
  await page.click('#iwxa-t3-install-launcher');await visible('#iwxa-t3-install-panel');
  await page.waitForFunction(()=>{const x=document.querySelector('#iwxa-t3-install-offline');return x&&!x.disabled&&!x.hidden},{timeout:20000});
  await crop('offline-panel','#iwxa-t3-install-panel');
  await page.click('#iwxa-t3-install-close');
  assert.equal(await page.evaluate(async()=> (await navigator.serviceWorker.getRegistrations()).length),0);
 }));
 results.push(await group('ASSISTANT',async()=>{
  await clickShadow('#launcher');await shadow('#drawer');
  await scrop('assistant-question','#prompt');
  await parentShadow('assistant-actions','#help-request');
  await clickShadow('#open-services');await shadow('#skills');await scrop('assistant-services','#skills');
  await clickShadow('#close');
 }));
 results.push(await group('MODEL',async()=>{
  await clickShadow('#launcher');await clickShadow('#model-settings > summary');
  await scrop('agent-model','#agent-model-controls');
  await parentShadow('model-compatibility','#device-probe');
  await scrop('model-selection','#model');
  await parentShadow('model-install','#install');
  await clickShadow('#browser-model-controls details > summary');
  await parentShadow('model-storage','#storage');
  await clickShadow('#close');
 }));
 results.push(await group('FORM',async()=>{
  await open('/business/');const h=await page.waitForFunction(()=>[...document.querySelectorAll('[aria-label="Направления бизнеса"] button')].find(x=>x.textContent.includes('Бизнес в сфере услуг')),{timeout:20000});await h.asElement().click();await h.dispose();
  await clickShadow('#launcher');const prompt=await shadow('#prompt');await prompt.click();await page.keyboard.sendCharacter('Доступно 500000 рублей, резерв 120000 рублей.');await prompt.dispose();
  const btn=await shadow('#fill-request');await btn.click();await btn.dispose();
  await shadow('#form-tools');await parentShadow('assistant-form','#form-choice');await scrop('assistant-form-group','#field-group');
 }));
 console.log('D08_GUIDE_CAPTURE_GROUPS='+results.filter(Boolean).length+'/'+results.length);
 if(results.some(x=>!x))process.exitCode=1;
}finally{if(browser)await browser.close();await closeD08T3Preview(preview);}
