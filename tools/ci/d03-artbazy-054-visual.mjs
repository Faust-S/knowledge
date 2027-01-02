import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import puppeteer from 'puppeteer';
const output=process.env.D03_VISUAL_OUTPUT,origin='http://127.0.0.1:4173';
const reg=JSON.parse(readFileSync('docs/development/ai-calculators-registry.json','utf8'));
const sm=readFileSync('public/sitemap.xml','utf8'),llms=readFileSync('public/llms-full.txt','utf8');
if(reg.entries.length!==15||reg.entries.some(x=>!sm.includes('/tools/'+x.tool_id+'/')||!llms.includes('/tools/'+x.tool_id+'/')))throw Error('AI_DISCOVERY_ROSTER');
mkdirSync(join(output,'screens'),{recursive:true});const rows=[],hub=[];const browser=await puppeteer.launch({headless:true,executablePath:process.env.D03_CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
const parseDisplayed=s=>Number(s.replace(/[^\d,.-]/g,'').replace(',','.'));
const isNear=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=Math.max(0.000001,Math.abs(b)*1e-10);
async function inspect(e,width){const path='/tools/'+e.tool_id+'/',ctx=await browser.createBrowserContext(),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(String(x.message)));const row={slug:e.tool_id,width,errors};try{
 await page.setCacheEnabled(false);await page.setBypassServiceWorker(true);await page.setViewport({width,height:900});
 const res=await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:30000});row.http=res?.status();
 const total=e.tool_id==='stoimost-api-neyrosetey'?'[data-ai-api-total]':'[data-ai-study-total]';
 await page.waitForSelector(total,{visible:true,timeout:45000});
 await page.waitForFunction(p=>document.querySelector('link[rel="canonical"]')?.href==='https://artbazy.ru'+p,{timeout:15000},path);
 row.initial=await page.$eval(total,el=>el.textContent.trim());if(!isNear(parseDisplayed(row.initial),e.sample.expected_value))throw Error('DEFAULT_RESULT:'+row.initial);
 row.seo=await page.evaluate(()=>{const ld=Array.from(document.querySelectorAll('script[type="application/ld+json"]')).flatMap(x=>{try{const j=JSON.parse(x.textContent);return j['@graph']??[j]}catch{return[]}});return {h1:document.querySelector('h1')?.textContent,canonical:document.querySelector('link[rel="canonical"]')?.href,description:document.querySelector('meta[name="description"]')?.content,robots:Array.from(document.querySelectorAll('meta[name="robots"]')).map(n=>n.content),schema:ld.map(x=>x['@type']),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),article:document.querySelector('article')?.innerText.length??0,related:document.querySelectorAll('article a[href^="/tools/"]').length}});
 if(!row.seo.h1||!row.seo.description||row.seo.canonical!=='https://artbazy.ru'+path||row.seo.robots.some(x=>x.includes('noindex'))||row.seo.overflow>2||row.seo.article<1000||row.seo.related<2||!['WebApplication','FAQPage','HowTo'].every(x=>row.seo.schema.includes(x)))throw Error('DISCOVERY_OR_LAYOUT');
 await page.screenshot({path:join(output,'screens',e.tool_id+'-'+width+'-header.png')});
 const field=await page.$('section#calc input[type="text"]:not([disabled])');if(!field)throw Error('NO_INPUT');
 const original=await field.evaluate(el=>el.value);await field.focus();await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type('-1');
 await page.waitForFunction(s=>!document.querySelector(s)&&!!document.querySelector('section#calc input[aria-invalid="true"]'),{timeout:10000},total);row.invalid=true;
 await field.focus();await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type(original);
 await page.waitForSelector(total,{visible:true,timeout:10000});row.recovered=await page.$eval(total,el=>el.textContent.trim());if(!isNear(parseDisplayed(row.recovered),e.sample.expected_value))throw Error('RECOVERY_RESULT');
 await page.evaluate(()=>document.querySelector('#calc')?.scrollIntoView({block:'start'}));await page.screenshot({path:join(output,'screens',e.tool_id+'-'+width+'-calc.png')});
 }catch(e){row.error=String(e.message);row.diagnostic=await page.evaluate(()=>({url:location.href,body:document.body?.innerText.slice(0,3000)})).catch(()=>null);await page.screenshot({path:join(output,'screens',path.split('/')[2]+'-'+width+'-error.png')}).catch(()=>{})}finally{rows.push(row);await ctx.close()}}
try{const tasks=reg.entries.flatMap(e=>[1440,390].map(w=>[e,w]));let i=0;await Promise.all(Array.from({length:2},async()=>{while(i<tasks.length){const [e,w]=tasks[i++];await inspect(e,w)}}));
 for(const width of [1440,390]){const ctx=await browser.createBrowserContext(),page=await ctx.newPage();await page.setViewport({width,height:900});await page.goto(origin+'/tools/artificial-intelligence/',{waitUntil:'domcontentloaded'});await page.waitForFunction(ids=>ids.every(id=>document.querySelector('a[href="/tools/'+id+'/"]')),{timeout:45000},reg.entries.map(e=>e.tool_id));hub.push({width,count:15});await page.screenshot({path:join(output,'screens','ai-hub-'+width+'.png')});await ctx.close();}
}finally{await browser.close();writeFileSync(join(output,'browser-receipt.json'),JSON.stringify({source:process.env.SITE_PIN,discovery:15,rows,hub},null,2));}
if(rows.length!==30||hub.length!==2||rows.some(r=>r.error||r.errors.length||r.http!==200))process.exitCode=1;
