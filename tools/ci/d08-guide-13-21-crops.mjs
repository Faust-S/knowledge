import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {BUSINESS_ENTRY_ROUTES,businessEntryHref} from './src/lib/business-entry-routes.mjs';
import {OPENING_OFFER_TEMPLATES} from './src/lib/business-opening-economics.mjs';
const origin='http://127.0.0.1:5173';
const browser=await puppeteer.launch({headless:true,protocolTimeout:30000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1280,height:1000,deviceScaleFactor:1}});
const capture=async(p,name,h)=>{
 assert.ok(h,'D08_GUIDE_TARGET');await h.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
 const b=await h.boundingBox();assert.ok(b&&b.width>=80&&b.height>=24&&b.height<=750,'D08_GUIDE_CROP');
 const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<=175000,'D08_GUIDE_IMAGE_SIZE');
 const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 await h.dispose();
};
const ready=async(p,sel)=>p.waitForSelector(sel,{visible:true,timeout:20000});
let passed=0;
try{
 for(const route of BUSINESS_ENTRY_ROUTES){
  const ctx=await browser.createBrowserContext();const p=await ctx.newPage();let stage='OPEN';
  try{
   await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());
   const sector=route.activity==='logistics-business'?'freight':route.suggestedSector;
   const desired=OPENING_OFFER_TEMPLATES.find(t=>t.activity===route.activity&&t.sector===sector)||OPENING_OFFER_TEMPLATES.find(t=>t.activity===route.activity);
   const response=await p.goto(origin+businessEntryHref(route.activity,sector),{waitUntil:'domcontentloaded',timeout:40000});assert.ok(response?.ok(),'D08_GUIDE_HTTP');
   const selected='[data-business-activity="'+route.activity+'"]';await ready(p,selected);
   stage='JOURNEY';
   const expectedHeading=route.sectors.find(s=>s.id===sector)?.label??route.label;
   assert.equal(await p.$eval(selected+' h3',x=>x.textContent.trim()),expectedHeading,'D08_GUIDE_ROUTE_HEADING');
   const journey=await ready(p,selected+' section[aria-label^="Цепочка:"]');await capture(p,route.activity+'-journey',journey);
   stage='OFFER';
   if(route.activity==='business-transformation'){
    const panel=await ready(p,'#enterprise-directions');const h=await panel.evaluateHandle(x=>[...x.querySelectorAll('p')].find(y=>y.textContent.includes('При изменении действующего бизнеса')));await panel.dispose();await capture(p,route.activity+'-basis',h.asElement());
   }else{
    const h=await p.waitForFunction(()=>[...document.querySelectorAll('#enterprise-directions button')].find(x=>x.textContent.trim()==='Открыть отраслевой расчёт'&&!x.disabled&&x.getClientRects().length>0)||null,{timeout:20000});await h.asElement().click();await h.dispose();
    const offer=await ready(p,'#opening-first-offer');
    const format=await offer.evaluateHandle(x=>[...x.querySelectorAll('label')].find(y=>y.textContent.startsWith('Формат предложения'))?.querySelector('select')||null);
    if(format.asElement()&&await format.evaluate(x=>x.value)!==desired.id){
     const allowed=await format.evaluate(x=>[...x.options].filter(y=>!y.disabled).map(y=>y.value));
     assert.ok(allowed.includes(desired.id),'D08_GUIDE_TEMPLATE');await format.asElement().select(desired.id);
    }await format.dispose();await offer.dispose();
    await p.waitForFunction(labels=>labels.every(l=>[...document.querySelectorAll('#opening-first-offer label')].some(x=>x.textContent.includes(l))),{timeout:15000},desired.fields.map(f=>f.label));
    const fields=await p.waitForFunction(()=>[...document.querySelectorAll('#opening-first-offer h5')].find(x=>x.textContent.trim()==='Объём, цена и расходы')?.parentElement||null,{timeout:20000});
    await capture(p,route.activity+'-fields',fields.asElement());
   }
   passed++;console.log('D08_GUIDE_DIRECTION '+route.activity+' PASS');
  }catch(e){console.log('D08_GUIDE_DIRECTION '+route.activity+' FAIL '+stage+' '+e.name);}finally{await ctx.close().catch(()=>{});}
 }
 console.log('D08_GUIDE_CAPTURE_GROUPS='+passed+'/'+BUSINESS_ENTRY_ROUTES.length);if(passed!==BUSINESS_ENTRY_ROUTES.length)process.exitCode=1;
}finally{await browser.close();}
