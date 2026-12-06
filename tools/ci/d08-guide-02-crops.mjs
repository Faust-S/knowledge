import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:5173';
const browser=await puppeteer.launch({headless:true,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
const themeButton='[data-marketops-theme]';
const fit=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'D08_GUIDE_OVERFLOW');
const open=async(ctx,path,width)=>{
 const p=await ctx.newPage();await p.setViewport({width,height:900,deviceScaleFactor:1});await p.setCacheEnabled(false);
 await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());
 const res=await p.goto(origin+path,{waitUntil:'networkidle0',timeout:90000});assert.ok(res?.ok(),'D08_GUIDE_HTTP');
 await p.waitForSelector('h1',{visible:true});await p.waitForFunction(()=>window.__marketopsReactMounted===true,{timeout:30000});await fit(p);
 return p;
};
const current=async p=>p.evaluate(()=>document.documentElement.getAttribute('data-theme'));
const choose=async(p,v)=>{
 if(await current(p)!==v)await p.click(themeButton);
 await p.waitForFunction(v=>document.documentElement.getAttribute('data-theme')===v&&document.documentElement.classList.contains('dark')===(v==='dark')&&localStorage.getItem('iwxa-theme')===v,{timeout:10000},v);
};
const capture=async(p,name,selector)=>{
 const h=await p.waitForSelector(selector,{visible:true});await h.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
 const b=await h.boundingBox();assert.ok(b&&b.width>=35&&b.height>=30&&b.height<=650,'D08_GUIDE_CROP');
 const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<=160000,'D08_GUIDE_IMAGE_SIZE');
 const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
};
try {
 const desktop=await browser.createBrowserContext();
 const p=await open(desktop,'/instructions/',1440);
 assert.equal(await current(p),'light');
 await capture(p,'desktop-navigation','header nav[aria-label="Основная навигация"]');
 const menu=await p.evaluateHandle(()=>[...document.querySelectorAll('header summary')].find(x=>x.textContent.trim()==='Материалы'));
 await menu.asElement().click();
 await capture(p,'materials-menu','header nav[aria-label="Материалы"]');
 await p.click('header nav[aria-label="Материалы"] a[href="/instructions/"]');
 await p.waitForSelector('main h1',{visible:true});assert.ok((await p.url()).endsWith('/instructions/'));
 console.log('D08_GUIDE_DESKTOP_NAV=PASS');await desktop.close();
 const mobile=await browser.createBrowserContext();
 const m=await open(mobile,'/instructions/getting-started/',390);
 assert.equal(await current(m),'light');
 await capture(m,'mobile-light','header');
 await choose(m,'dark');await capture(m,'mobile-dark','header');await fit(m);
 await m.reload({waitUntil:'networkidle0'});await m.waitForFunction(()=>document.documentElement.getAttribute('data-theme')==='dark'&&document.documentElement.classList.contains('dark')&&localStorage.getItem('iwxa-theme')==='dark');
 const other=await open(mobile,'/instructions/',390);assert.equal(await current(other),'dark');await choose(other,'light');
 await m.waitForFunction(()=>document.documentElement.getAttribute('data-theme')==='light'&&!document.documentElement.classList.contains('dark'));
 await choose(m,'dark');await other.waitForFunction(()=>document.documentElement.getAttribute('data-theme')==='dark');
 await choose(other,'light');await m.waitForFunction(()=>document.documentElement.getAttribute('data-theme')==='light');
 console.log('D08_GUIDE_THEME_RELOAD_AND_TABS=PASS');
 await m.click('header summary[aria-label="Открыть меню навигации"]');
 await capture(m,'mobile-menu','header nav[aria-label="Мобильная навигация"]');
 await fit(m);await m.click('header nav[aria-label="Мобильная навигация"] a[href="/instructions/"]');await m.waitForSelector('main h1',{visible:true});
 assert.ok((await m.url()).endsWith('/instructions/'));
 console.log('D08_GUIDE_MOBILE_NAV=PASS');await mobile.close();
 console.log('D08_GUIDE_SCREENSHOTS=PASS');
}finally{await browser.close();}
