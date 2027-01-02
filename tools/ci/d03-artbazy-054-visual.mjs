import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import puppeteer from 'puppeteer';
const output=process.env.D03_VISUAL_OUTPUT,base='http://127.0.0.1:4173',path='/tools/stoimost-api-neyrosetey/',rows=[];
mkdirSync(join(output,'screens'),{recursive:true});
const browser=await puppeteer.launch({headless:true,executablePath:process.env.D03_CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
async function inspect(width){const context=await browser.createBrowserContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e.message)));const row={width,errors};try{
 await page.setCacheEnabled(false);await page.setBypassServiceWorker(true);await page.setViewport({width,height:900});
 const resp=await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});row.http=resp?.status();await page.waitForSelector('[data-ai-api-total]',{visible:true,timeout:45000});
 const total=()=>page.$eval('[data-ai-api-total]',el=>el.textContent.trim());
 const enter=async(sel,v)=>{await page.focus(sel);await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type(String(v));if(await page.$eval(sel,x=>x.value)!==String(v))throw Error('INPUT_REPLACEMENT');};
 row.default=await total();if(!/22\s*775/.test(row.default))throw Error('DEFAULT_COST');
 await page.waitForFunction(()=>document.querySelector('link[rel="canonical"]')?.href==='https://artbazy.ru/tools/stoimost-api-neyrosetey/'&&document.querySelector('meta[name="description"]')?.content.includes('Расходы')||document.querySelector('link[rel="canonical"]')?.href==='https://artbazy.ru/tools/stoimost-api-neyrosetey/'&&document.querySelector('meta[name="description"]')?.content.includes('Рассчитайте расходы'),{timeout:15000});
 row.seo=await page.evaluate(()=>({h1:document.querySelector('h1')?.textContent,canonical:document.querySelector('link[rel="canonical"]')?.href,description:document.querySelector('meta[name="description"]')?.content,robots:[...document.querySelectorAll('meta[name="robots"]')].map(n=>n.content),jsonLd:[...document.querySelectorAll('script[type="application/ld+json"]')].map(n=>{try{return JSON.parse(n.textContent)}catch{return null}}).filter(Boolean).length,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),article:document.querySelector('article')?.innerText.length??0}));
 if(!row.seo.h1||row.seo.canonical!=='https://artbazy.ru'+path||row.seo.robots.some(x=>x.includes('noindex'))||row.seo.overflow>2||row.seo.article<1500||!row.seo.description||!row.seo.jsonLd)throw Error('SEO_OR_LAYOUT');
 await page.screenshot({path:join(output,'screens','api-'+width+'-header.png')});
 await enter('#ai-api-dailyRequests','0');await page.waitForFunction(()=>/500\s*₽/.test(document.querySelector('[data-ai-api-total]')?.textContent??''));row.zero=await total();
 await enter('#ai-api-days','32');await page.waitForFunction(()=>document.querySelector('#ai-api-days')?.getAttribute('aria-invalid')==='true'&&!document.querySelector('[data-ai-api-total]'));row.invalid=true;
 await enter('#ai-api-days','30');await page.waitForSelector('[data-ai-api-total]',{visible:true});
 await page.select('select[aria-label="Валюта тарифа"]','USD');await page.waitForFunction(()=>document.querySelector('#ai-api-fx')?.value===''&&!document.querySelector('[data-ai-api-total]'));row.fxRequired=true;
 await enter('#ai-api-fx','90');await page.waitForSelector('[data-ai-api-total]',{visible:true});
 await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Сбросить пример'))?.click());
 await page.waitForFunction(()=>/22\s*775/.test(document.querySelector('[data-ai-api-total]')?.textContent??''));row.reset=true;
 await page.evaluate(()=>document.querySelector('#calc')?.scrollIntoView({block:'start'}));await page.screenshot({path:join(output,'screens','api-'+width+'-calculation.png')});
 await page.goto(base+'/tools/artificial-intelligence/',{waitUntil:'domcontentloaded'});await page.waitForSelector('a[href="'+path+'"]',{visible:true,timeout:45000});row.hub=true;await page.screenshot({path:join(output,'screens','ai-hub-'+width+'.png')});
 }catch(e){row.error=String(e.message);row.diagnostic=await page.evaluate(()=>({url:location.href,body:document.body?.innerText.slice(0,3500)})).catch(()=>null);await page.screenshot({path:join(output,'screens','error-'+width+'.png')}).catch(()=>{})} finally{rows.push(row);await context.close()}}
try{for(const w of [1440,390])await inspect(w);}finally{await browser.close();writeFileSync(join(output,'browser-receipt.json'),JSON.stringify({source:process.env.SITE_PIN,rows},null,2));}
if(rows.some(r=>r.error||r.errors.length))process.exitCode=1;