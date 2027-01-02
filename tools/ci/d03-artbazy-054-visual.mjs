import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import puppeteer from 'puppeteer';
const out=process.env.D03_VISUAL_OUTPUT,base='http://127.0.0.1:4173',slug='podpiska-api-lokalnyy-ii',path='/tools/'+slug+'/',rows=[];
mkdirSync(join(out,'screens'),{recursive:true});const browser=await puppeteer.launch({headless:true,executablePath:process.env.D03_CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
async function inspect(width){const context=await browser.createBrowserContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e.message)));const row={width,errors};try{
 await page.setCacheEnabled(false);await page.setBypassServiceWorker(true);await page.setViewport({width,height:900});const resp=await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});row.http=resp?.status();
 await page.waitForSelector('[data-ai-study-total]',{visible:true,timeout:45000});
 await page.waitForFunction(()=>document.querySelector('link[rel="canonical"]')?.href==='https://artbazy.ru/tools/podpiska-api-lokalnyy-ii/'&&document.querySelector('meta[name="description"]')?.content.includes('Сравните стоимость'),{timeout:15000});
 row.seo=await page.evaluate(()=>({h1:document.querySelector('h1')?.textContent,canonical:document.querySelector('link[rel="canonical"]')?.href,robots:[...document.querySelectorAll('meta[name="robots"]')].map(n=>n.content),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),article:document.querySelector('article')?.innerText.length??0,prior:!!document.querySelector('a[href="/tools/stoimost-api-neyrosetey/"]')}));
 if(row.seo.overflow>2||row.seo.article<1500||!row.seo.prior||row.seo.robots.some(x=>x.includes('noindex')))throw Error('SEO_LAYOUT');
 const text=()=>page.$eval('[data-ai-study-total]',el=>el.textContent.trim());
 row.initial=await text();if(!/4\s*800/.test(row.initial))throw Error('DEFAULT');
 if(!(await page.evaluate(()=>document.body.innerText.includes('Не хватает мощности или лимита')&&document.body.innerText.includes('1920')||document.body.innerText.includes('1\u00a0920'))))throw Error('CAPACITY');
 const enter=async(key,v)=>{const sel='#'+slug+'-'+key;await page.focus(sel);await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type(String(v));if(await page.$eval(sel,e=>e.value)!==String(v))throw Error('INPUT_REPLACEMENT');};
 await page.screenshot({path:join(out,'screens','comparison-'+width+'-header.png')});
 await enter('tasks',1920);await page.waitForFunction(()=>/7\s*680/.test(document.querySelector('[data-ai-study-total]')?.textContent??''));row.tie=await text();
 await page.select('#'+slug+'-subProgram','no');await page.waitForFunction(()=>document.body.innerText.includes('Недоступен'));row.access=true;
 await enter('localMonths',0);await page.waitForFunction(()=>document.querySelector('#podpiska-api-lokalnyy-ii-localMonths')?.getAttribute('aria-invalid')==='true'&&!document.querySelector('[data-ai-study-total]'));row.invalid=true;
 await enter('localMonths',24);await page.waitForSelector('[data-ai-study-total]',{visible:true});
 await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Сбросить пример'))?.click());
 await page.waitForFunction(()=>/4\s*800/.test(document.querySelector('[data-ai-study-total]')?.textContent??''));row.reset=true;
 await page.evaluate(()=>document.querySelector('#calc')?.scrollIntoView({block:'start'}));await page.screenshot({path:join(out,'screens','comparison-'+width+'-calculation.png')});
 await page.goto(base+'/tools/artificial-intelligence/',{waitUntil:'domcontentloaded'});await page.waitForSelector('a[href="'+path+'"]',{visible:true,timeout:45000});await page.waitForSelector('a[href="/tools/stoimost-api-neyrosetey/"]',{visible:true,timeout:45000});row.hub=true;
 }catch(e){row.error=String(e.message);row.diagnostic=await page.evaluate(()=>({url:location.href,body:document.body?.innerText.slice(0,3500)})).catch(()=>null);await page.screenshot({path:join(out,'screens','error-'+width+'.png')}).catch(()=>{})}finally{rows.push(row);await context.close()}}
try{for(const w of [1440,390])await inspect(w)}finally{await browser.close();writeFileSync(join(out,'browser-receipt.json'),JSON.stringify({source:process.env.SITE_PIN,rows},null,2));}
if(rows.some(r=>r.error||r.errors.length))process.exitCode=1;
