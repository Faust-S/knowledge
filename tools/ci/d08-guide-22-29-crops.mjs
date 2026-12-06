import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {OPENING_OFFER_TEMPLATES} from './src/lib/business-opening-economics.mjs';
const origin='http://127.0.0.1:5173';
const browser=await puppeteer.launch({headless:true,protocolTimeout:30000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1280,height:1000,deviceScaleFactor:1}});
const capture=async(p,name,h)=>{
 assert.ok(h,'TARGET');await h.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
 const b=await h.boundingBox();assert.ok(b&&b.width>=80&&b.height>=24&&b.height<=750,'CROP');
 const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<=175000,'IMAGE_SIZE');
 const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 await h.dispose();
};
const ready=async(p,s)=>p.waitForSelector(s,{visible:true,timeout:20000});
const byText=async(p,sel,txt)=>{const h=await p.waitForFunction((s,t)=>[...document.querySelectorAll(s)].find(x=>x.textContent.trim()===t&&x.getClientRects().length>0)||null,{timeout:15000},sel,txt);return h.asElement();};
const fill=async(p,sel,value)=>{const h=await ready(p,sel);await h.type(String(value));await h.dispose();};
const labelField=async(p,root,label,tag,value)=>{const h=await p.waitForFunction((r,l,t)=>[...document.querySelectorAll(r+' label')].find(x=>x.textContent.startsWith(l))?.querySelector(t)||null,{timeout:15000},root,label,tag);await h.asElement().type(String(value));await h.dispose();};
let passed=0,total=0;
async function scenario(name,path,fn){total++;const ctx=await browser.createBrowserContext();const p=await ctx.newPage();try{await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());const res=await p.goto(origin+path,{waitUntil:'domcontentloaded',timeout:40000});assert.ok(res?.ok());await fn(p);passed++;console.log('D08_GUIDE_SCENARIO '+name+' PASS');}catch(e){console.log('D08_GUIDE_SCENARIO '+name+' FAIL '+e.name);}finally{await ctx.close().catch(()=>{});}}
const business='/business/?activity=service-business';
try{
 await scenario('money-program',business+'#money-limit',async p=>{
  await capture(p,'money-fields',await ready(p,'[data-marketops-assistant-limit]'));
  await fill(p,'input[name=businessTitle]','Учебная мастерская');
  await fill(p,'input[name=businessQuestion]','Проверить оплачиваемые заказы');
  for(const [k,v] of Object.entries({cashAvailableRub:300000,protectedReserveRub:150000,committedOutflowsRub:60000,affordableLossLimitRub:50000,experimentSpendRub:20000}))await fill(p,'input[name='+k+']',v);
  await (await ready(p,'#marketops-business-money button[type=submit]')).click();
  await capture(p,'money-result',await ready(p,'[data-marketops-assistant-limit-result]'));
  const box=await ready(p,'#opening-program input[type=checkbox]');
  if(!await box.evaluate(x=>x.checked))await box.click();await box.dispose();
  const stage=await ready(p,'#opening-program h5');
  const parent=await stage.evaluateHandle(x=>x.parentElement);await stage.dispose();await capture(p,'program-stage',parent.asElement());
  const calendar=await ready(p,'[aria-label="Денежный календарь открытия"]');await capture(p,'program-calendar',calendar);
 });
 await scenario('legal',business+'#russian-opening',async p=>{
  const summary=await ready(p,'#russian-opening > details > summary');if(!await summary.evaluate(x=>x.parentElement.open))await summary.click();await summary.dispose();
  const f=await ready(p,'#russian-opening fieldset > .grid');await capture(p,'legal-profile',f);
  const h=await byText(p,'#russian-opening p','Маршрут по вашим условиям');const parent=await h.evaluateHandle(x=>x.parentElement);await h.dispose();await capture(p,'legal-route',parent.asElement());
 });
 const specs=[['trade','Продажа на маркетплейсе',[120,1800,700,600,30000]],['production','Производственная мастерская',[90,110,4500,1600,700,300,95000]],['service','Услуга',[70,8400,90,3500,1200,500,60000]],['education','Учебная программа',[3,12,8,7000,500,24000,40000]]];
 for(const [kind,title,values] of specs)await scenario(kind,'/?prepareOffer='+kind+'#launch-offer',async p=>{
  const t=OPENING_OFFER_TEMPLATES.find(x=>x.kind===kind&&x.title===title);assert.ok(t);
  await ready(p,'#opening-first-offer');
  const f=await p.$('#opening-first-offer select');if(f&&await f.evaluate(x=>[...x.options].some(y=>y.value!==''))&&await f.evaluate((x,id)=>[...x.options].some(y=>y.value===id),t.id)){if(await f.evaluate(x=>x.value)!==t.id)await f.select(t.id);}if(f)await f.dispose();
  await p.waitForFunction(labels=>labels.every(l=>[...document.querySelectorAll('#opening-first-offer label')].some(x=>x.textContent.startsWith(l))),{timeout:15000},t.fields.map(x=>x.label));
  const h=await byText(p,'#opening-first-offer h5','Объём, цена и расходы');const parent=await h.evaluateHandle(x=>x.parentElement);await h.dispose();await capture(p,kind+'-fields',parent.asElement());
  await labelField(p,'#opening-first-offer','Название предложения','input','Учебное предложение');
  await labelField(p,'#opening-first-offer','Что получит покупатель','textarea','Результат по согласованным условиям');
  for(let i=0;i<t.fields.length;i++)await labelField(p,'#opening-first-offer',t.fields[i].label,'input',values[i]);
  await capture(p,kind+'-result',await ready(p,'[data-marketops-assistant-first-offer-result]'));
  if(kind==='service'){
   const pilot=await ready(p,'[data-marketops-offer-pilot]');const part=await pilot.evaluateHandle(x=>x.querySelector('.grid'));await pilot.dispose();await capture(p,'pilot-fields',part.asElement());
   const apply=await byText(p,'#opening-first-offer button','Подготовить расчёт к переносу');await apply.click();await apply.dispose();await capture(p,'transfer-ready',await ready(p,'[data-marketops-standalone-ready]'));
   const href=await p.$eval('[data-marketops-standalone-ready] a[href^="/business/"]',a=>a.getAttribute('href'));
   const res=await p.goto(origin+href,{waitUntil:'domcontentloaded',timeout:40000});assert.ok(res?.ok());
   const existing=await p.$('#opening-first-offer');if(!existing){const open=await byText(p,'#enterprise-directions button','Открыть отраслевой расчёт');await open.click();await open.dispose();}else await existing.dispose();
   await capture(p,'transfer-copy',await ready(p,'[data-marketops-copy-standalone-offer]'));
  }
 });
 console.log('D08_GUIDE_CAPTURE_GROUPS='+passed+'/'+total);if(passed!==total)process.exitCode=1;
}finally{await browser.close();}
