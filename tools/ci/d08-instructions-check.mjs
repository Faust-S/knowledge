import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:5173';
const browser=await puppeteer.launch({headless:true,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 const open=async(path,width,height=900)=>{
  const p=await browser.newPage();await p.setViewport({width,height,deviceScaleFactor:1});await p.setCacheEnabled(false);
  await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());
  const response=await p.goto(origin+path,{waitUntil:'networkidle0',timeout:90000});assert.ok(response&&response.status()===200,'D08_GUIDE_HTTP');
  await p.waitForSelector('h1',{visible:true});return p;
 };
 const fit=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'D08_GUIDE_OVERFLOW');
 const dest='/instructions/getting-started/';
 for(const width of [1440,1280,1024,390]){
  const p=await open('/instructions/',width);await fit(p);
  assert.equal(await p.$eval('h1',x=>x.textContent),'Инструкции по работе с MarketOps');
  assert.equal(await p.$$eval('main a[href="'+dest+'"]',nodes=>nodes.length),1);
  if(width>=1280){
   const summary=await p.evaluateHandle(()=>[...document.querySelectorAll('header summary')].find(x=>x.textContent.trim()==='Материалы'));
   await summary.asElement().click();await p.waitForSelector('header nav[aria-label="Материалы"] a[href="/instructions/"]',{visible:true});
  }else{
   await p.click('header summary[aria-label="Открыть меню навигации"]');
   await p.waitForSelector('header nav[aria-label="Мобильная навигация"] a[href="/instructions/"]',{visible:true});
  }
  console.log('D08_GUIDE_INDEX_'+width+'=PASS');await p.close();
 }
 for(const width of [1440,390]){
  const p=await open(dest,width);await fit(p);
  assert.equal(await p.$eval('h1',x=>x.textContent),'С чего начать работу в MarketOps');
  assert.equal(await p.$$eval('main section[id^="step-"]',nodes=>nodes.length),6);
  const images=await p.$$eval('main figure img',nodes=>nodes.map(x=>({src:x.getAttribute('src'),alt:x.alt})));assert.equal(images.length,3);
  for(const item of images){const r=await p.evaluate(async src=>{const response=await fetch(src);const blob=await response.blob();const b=await createImageBitmap(blob);return {status:response.status,width:b.width,height:b.height};},item.src);assert.equal(r.status,200);assert.ok(r.width>0&&r.height>0&&item.alt);}
  await p.click('[data-marketops-theme]');await p.waitForFunction(()=>document.documentElement.classList.contains('dark'));await fit(p);
  console.log('D08_GUIDE_ARTICLE_'+width+'=PASS');await p.close();
 }
 const p=await open('/',390,844);
 const first=await p.$('a[href="#business-directions"]');const parent=await first.evaluateHandle(x=>x.parentElement);
 const handle=parent.asElement();await handle.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
 const box=await handle.boundingBox();assert.ok(box&&box.width<400&&box.height<350);
 const bytes=Buffer.from(await handle.screenshot({type:'webp',quality:88}));const data=bytes.toString('base64');
 console.log('D08_GUIDE_IMAGE start-actions-mobile '+Math.round(box.width)+' '+Math.round(box.height)+' '+bytes.length+' '+createHash('sha256').update(bytes).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA start-actions-mobile '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 await p.close();console.log('D08_GUIDE_UI=PASS');
}finally{await browser.close();}
