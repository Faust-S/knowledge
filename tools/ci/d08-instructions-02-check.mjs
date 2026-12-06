import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:5173',route='/instructions/navigation-and-theme/';
const browser=await puppeteer.launch({headless:true,protocolTimeout:30000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
let stage='START';
const read=async p=>p.evaluate(()=>({theme:document.documentElement.getAttribute('data-theme'),dark:document.documentElement.classList.contains('dark'),saved:localStorage.getItem('iwxa-theme')}));
const check=async(p,expected)=>{
 for(let i=0;i<30;i++){const a=await read(p);if(a.theme===expected&&a.dark===(expected==='dark')&&a.saved===expected)return;await new Promise(r=>setTimeout(r,200));}
 throw Error('D08_GUIDE_THEME_STATE');
};
const fit=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'D08_GUIDE_OVERFLOW');
const open=async(ctx,path,width)=>{
 const p=await ctx.newPage();await p.setViewport({width,height:900,deviceScaleFactor:1});
 const res=await p.goto(origin+path,{waitUntil:'domcontentloaded',timeout:60000});assert.equal(res?.status(),200,'D08_GUIDE_HTTP');
 await p.waitForSelector('main h1',{visible:true,timeout:30000});await p.waitForFunction(()=>window.__marketopsReactMounted===true,{timeout:30000});await fit(p);return p;
};
try {
 stage='MOBILE_MENU';
 const mobile=await browser.createBrowserContext();
 const p=await open(mobile,route,390);
 assert.equal(await p.$eval('main h1',x=>x.textContent),'Навигация, материалы и сохранение темы');
 assert.equal(await p.$$eval('main section[id^="step-"]',x=>x.length),7);
 const h=await p.$('header summary[aria-label="Открыть меню навигации"]');await h.click();
 const menu=await p.waitForSelector('header nav[aria-label="Мобильная навигация"]',{visible:true});await fit(p);
 await menu.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
 const b=await menu.boundingBox();assert.ok(b&&b.width<390&&b.height<800);
 const raw=Buffer.from(await menu.screenshot({type:'webp',quality:88}));const data=raw.toString('base64');
 console.log('D08_GUIDE_IMAGE mobile-menu '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA mobile-menu '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 assert.ok(await p.$eval('header nav[aria-label="Мобильная навигация"] a[href="/instructions/"]',x=>!!x.getClientRects().length));
 await h.click();await p.waitForSelector('header nav[aria-label="Мобильная навигация"]',{hidden:true});
 console.log('D08_GUIDE_MOBILE_MENU=PASS');
 stage='MOBILE_APPEARANCE';
 assert.equal((await read(p)).theme,'light');await p.click('[data-marketops-theme]');await check(p,'dark');await fit(p);
 await p.close();
 const restored=await open(mobile,route,390);await check(restored,'dark');await restored.click('[data-marketops-theme]');await check(restored,'light');
 console.log('D08_GUIDE_THEME_REOPEN=PASS');await mobile.close();
 stage='DESKTOP_ARTICLES';
 const desktop=await browser.createBrowserContext();
 const index=await open(desktop,'/instructions/',1440);
 const links=await index.$$eval('main a[href^="/instructions/"]',rows=>rows.map(r=>r.getAttribute('href')));
 assert.ok(links.includes(route)&&links.includes('/instructions/getting-started/'));await index.close();
 for(const [path,count] of [[route,7],['/instructions/getting-started/',6]]){
  const page=await open(desktop,path,1440);
  assert.equal(await page.$$eval('main section[id^="step-"]',x=>x.length),count);
  const images=await page.$$eval('main figure img',rows=>rows.map(x=>({src:x.getAttribute('src'),alt:x.alt,width:x.width,height:x.height})));
  assert.ok(images.length>=3);
  for(const i of images){const result=await page.evaluate(async s=>{const r=await fetch(s);const b=await createImageBitmap(await r.blob());return {status:r.status,width:b.width,height:b.height}},i.src);assert.equal(result.status,200);assert.ok(result.width>0&&result.height>0&&i.alt);}
  await page.close();
 }
 console.log('D08_GUIDE_ARTICLES=PASS');await desktop.close();console.log('D08_GUIDE_UI=PASS');
}catch(error){console.error('D08_GUIDE_STAGE='+stage);throw error;}finally{await browser.close();}
