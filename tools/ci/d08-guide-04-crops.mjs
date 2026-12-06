import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:5173';
const browser=await puppeteer.launch({headless:true,protocolTimeout:25000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1080,height:900,deviceScaleFactor:1}});
const open=async(ctx,path)=>{
 const p=await ctx.newPage();p.setDefaultTimeout(15000);
 await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());
 const response=await p.goto(origin+path,{waitUntil:'domcontentloaded',timeout:30000});assert.ok(response?.ok(),'D08_GUIDE_HTTP');
 await p.waitForSelector('h1',{visible:true});await p.waitForFunction(()=>window.__marketopsReactMounted===true);
 return p;
};
const capture=async(p,name,sel)=>{
 const h=await p.waitForSelector(sel,{visible:true});await h.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
 const box=await h.boundingBox();assert.ok(box&&box.width>=80&&box.height>=25&&box.height<=700,'D08_GUIDE_CROP');
 const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<=160000,'D08_GUIDE_IMAGE_SIZE');
 const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(box.width)+' '+Math.round(box.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 await h.dispose();
};
const ready=async(p,sel)=>p.waitForFunction(sel=>{const x=document.querySelector(sel);return x&&!x.disabled&&x.getClientRects().length}, {},sel);
const fill=async(p,sel,value)=>{await p.waitForSelector(sel,{visible:true});await p.click(sel,{clickCount:3});await p.keyboard.press('Backspace');await p.keyboard.sendCharacter(value);await p.waitForFunction(({sel,value})=>document.querySelector(sel)?.value===value,{timeout:7000},{sel,value});};
const run=async(name,fn)=>{const ctx=await browser.createBrowserContext();try{await fn(ctx);console.log('D08_GUIDE_'+name+'=PASS');return true;}catch(e){console.log('D08_GUIDE_'+name+'=FAIL');console.log('D08_GUIDE_FAILURE_TYPE='+e.name);console.log('D08_GUIDE_FAILURE_CATEGORY='+(e.message?.match(/D08_GUIDE_[A-Z_]+/)?.[0]??(/detached/i.test(e.message)?'DETACHED':/navigation|context/i.test(e.message)?'NAVIGATION':/selector/i.test(e.message)?'SELECTOR':'OTHER')));return false;}finally{await ctx.close().catch(()=>{});}};
let results=[];
try {
 results.push(await run('BUSINESS',async ctx=>{
  const p=await open(ctx,'/business/');
  const direction=await p.evaluateHandle(()=>[...document.querySelectorAll('[aria-label="Направления бизнеса"] button')].find(x=>x.textContent.includes('Бизнес в сфере услуг')));
  assert.ok(direction.asElement());await direction.asElement().click();await direction.dispose();
  console.log('D08_GUIDE_BUSINESS_DIRECTION=PASS');await fill(p,'input[name=businessTitle]','Мастерская ремонта');console.log('D08_GUIDE_BUSINESS_TITLE=PASS');
  await fill(p,'input[name=businessQuestion]','Проверить открытие мастерской');console.log('D08_GUIDE_BUSINESS_FIELDS=PASS');
  const postpone='[data-marketops-postpone-business]',box='[data-marketops-business-continuation]';
  await ready(p,postpone);await capture(p,'business-postpone',box);
  p.once('dialog',async d=>{if(d.type()==='confirm'&&d.message().includes('Отложить текущую работу'))await d.accept();else await d.dismiss();});
  await p.click(postpone);await p.waitForSelector('[data-marketops-postponed-business]',{visible:true});
  await capture(p,'business-postponed',box);
  const resume='[data-marketops-resume-business-continuation]';await ready(p,resume);await p.click(resume);
  await p.waitForSelector('[data-marketops-restored-form]',{visible:true});
  assert.equal(await p.$eval('input[name=businessTitle]',x=>x.value),'Мастерская ремонта');
  assert.equal(await p.$eval('input[name=businessQuestion]',x=>x.value),'Проверить открытие мастерской');
  await capture(p,'business-restored','[data-marketops-restored-form]');
  console.log('D08_GUIDE_BUSINESS_READBACK=PASS');
 }));
 results.push(await run('TOOL',async ctx=>{
  const p=await open(ctx,'/tools/discount-impact/');
  const box='[data-marketops-tool-form-recovery="active"]',postpone='[data-marketops-postpone-tool-form]';
  await p.waitForSelector(box,{visible:true});const label=await p.evaluateHandle(()=>[...document.querySelectorAll('label')].find(x=>x.textContent.trim()==='Базовая цена, ₽'));
  const el=label.asElement();assert.ok(el);const id=await el.evaluate(x=>x.htmlFor);assert.ok(id);
  const sel='input[id="'+id+'"]';await fill(p,sel,'1500');await ready(p,postpone);await capture(p,'tool-postpone',box);
  const moved=p.waitForNavigation({waitUntil:'domcontentloaded',timeout:15000});await p.click(postpone);await moved;
  const index='[data-marketops-tool-continuations]';await p.waitForSelector(index,{visible:true});
  await capture(p,'tool-parked',index);
  await p.close();const next=await open(ctx,'/tools/discount-impact/');
  const resume='[data-marketops-resume-device-tool-form]';await ready(next,resume);
  await capture(next,'tool-resume','[data-marketops-device-tool-form]');
  const movedBack=next.waitForNavigation({waitUntil:'domcontentloaded',timeout:15000});await next.click(resume);await movedBack;
  const choose='[data-marketops-restore-tool-form]';await next.waitForSelector('[data-marketops-tool-form-recovery]',{visible:true});
  const button=await next.$(choose);if(button)await button.click();
  await next.waitForFunction(()=>[...document.querySelectorAll('label')].some(x=>x.textContent.trim()==='Базовая цена, ₽'&&document.getElementById(x.htmlFor)?.value==='1500'));
  console.log('D08_GUIDE_TOOL_READBACK=PASS');
 }));
 console.log('D08_GUIDE_CAPTURE_GROUPS='+results.filter(Boolean).length+'/'+results.length);
 if(results.some(x=>!x))process.exitCode=1;
}finally{await browser.close();}
