import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {OPENING_OFFER_TEMPLATES} from './src/lib/business-opening-economics.mjs';
const origin='http://127.0.0.1:5173';
const browser=await puppeteer.launch({headless:true,protocolTimeout:45000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1280,height:1000,deviceScaleFactor:1}});
const capture=async(p,name,h)=>{assert.ok(h);await h.scrollIntoView();await p.evaluate(()=>document.fonts.ready);const b=await h.boundingBox();assert.ok(b&&b.width>=80&&b.height>=24&&b.height<=750);const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<=175000);const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));await h.dispose();};
const ready=(p,sel)=>p.waitForSelector(sel,{visible:true,timeout:20000});
const button=async(p,root,name)=>{const h=await p.waitForFunction((r,n)=>[...document.querySelectorAll(r+' button')].find(x=>x.textContent.trim()===n&&x.getClientRects().length&&!x.disabled)||null,{timeout:15000},root,name);return h.asElement();};
const fill=async(p,label,tag,value)=>{const h=await p.waitForFunction((l,t)=>[...document.querySelectorAll('#opening-first-offer label')].find(x=>x.textContent.startsWith(l))?.querySelector(t)||null,{timeout:15000},label,tag);await h.asElement().type(String(value));await h.dispose();};
const p=await browser.newPage();let stage='OPEN',prepared=false,copied=false;
try{
 await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());
 p.on('dialog',async d=>{console.log('D08_GUIDE_DIALOG '+d.type());await d.accept();});
 const t=OPENING_OFFER_TEMPLATES.find(x=>x.kind==='service'&&x.title==='Услуга');assert.ok(t);
 assert.ok((await p.goto(origin+'/?prepareOffer=service#launch-offer',{waitUntil:'domcontentloaded',timeout:40000}))?.ok());
 await ready(p,'#opening-first-offer');stage='FORMAT';const select=await ready(p,'#opening-first-offer select');await select.select(t.id);await select.dispose();
 stage='FILL';await fill(p,'Название предложения','input','Учебная услуга');await fill(p,'Что получит покупатель','textarea','Результат по согласованным условиям');const v=[70,8400,90,3500,1200,500,60000];for(let i=0;i<t.fields.length;i++)await fill(p,t.fields[i].label,'input',v[i]);
 await ready(p,'[data-marketops-assistant-first-offer-result]');stage='PREPARE';
 const apply=await button(p,'#opening-first-offer','Подготовить расчёт к переносу');await apply.scrollIntoView();await apply.click();await apply.dispose();
 try{await capture(p,'transfer-ready',await ready(p,'[data-marketops-standalone-ready]'));prepared=true;}catch(e){
  const result=await p.evaluate(()=>({visibleAlerts:[...document.querySelectorAll('#standalone-offer [role="alert"]')].map(x=>x.textContent.trim().slice(0,200)),titleFilled:!![...document.querySelectorAll('#opening-first-offer label')].find(x=>x.textContent.startsWith('Название предложения'))?.querySelector('input')?.value,descriptionFilled:!![...document.querySelectorAll('#opening-first-offer label')].find(x=>x.textContent.startsWith('Что получит покупатель'))?.querySelector('textarea')?.value,prepareDisabled:[...document.querySelectorAll('#opening-first-offer button')].find(x=>x.textContent.trim()==='Подготовить расчёт к переносу')?.disabled??null}));console.log('D08_GUIDE_PREPARE_NOT_READY '+JSON.stringify(result));
 }
 stage='OPEN_TARGET';
 // A saved standalone input may be opened directly in the matching first-offer route.
 // This does not imply the previous prepare action succeeded.
 const target=prepared?await p.$eval('[data-marketops-standalone-ready] a[href^="/business/"]',a=>a.getAttribute('href')):'/business/?activity=service-business#opening-first-offer';
 assert.ok((await p.goto(origin+target,{waitUntil:'domcontentloaded',timeout:40000}))?.ok());
 await ready(p,'#enterprise-directions');
 const existing=await p.$('#opening-first-offer');
 if(!existing){const open=await button(p,'#enterprise-directions','Открыть отраслевой расчёт');await open.click();await open.dispose();}else await existing.dispose();
 stage='COPY';const source=await ready(p,'[data-marketops-copy-standalone-offer]');await capture(p,'transfer-copy',source);
 const action=await button(p,'#opening-first-offer','Использовать отдельный расчёт');await action.click();await action.dispose();
 const restored=await p.waitForFunction(()=>[...document.querySelectorAll('#opening-first-offer label')].find(x=>x.textContent.startsWith('Название первого продукта'))?.querySelector('input')?.value==='Учебная услуга',{timeout:15000});await restored.dispose();copied=true;
 }catch(e){console.log('D08_GUIDE_TRANSFER_FAIL '+stage+' '+e.name);}finally{console.log('D08_GUIDE_TRANSFER_PREPARED='+prepared);console.log('D08_GUIDE_TRANSFER_COPIED='+copied);await browser.close();}if(!prepared||!copied)process.exitCode=1;
