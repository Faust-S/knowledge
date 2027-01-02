import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import puppeteer from 'puppeteer';
const output=process.env.D03_VISUAL_OUTPUT,origin='http://127.0.0.1:4173';
const manifest=JSON.parse(readFileSync('docs/development/2027-01-02-artbazy-054-source-receipt.json','utf8'));
const slugs=manifest.rows.map(x=>x.path.replace(/^src\/routes\/tools\//,'').replace(/\.tsx$/,''));
if(slugs.length!==447||new Set(slugs).size!==447)throw Error('ROSTER');
const modified=execFileSync('git',['diff','--name-only','eda219da82509c643f1b1f9aac0e8c2ee9d624e5','HEAD','--','src/routes/tools/'],{encoding:'utf8'}).split('\n').map(p=>p.replace(/^src\/routes\/tools\//,'').replace(/\.tsx$/,''));
const shots=new Set(modified.filter(s=>slugs.includes(s)));
const mobile=['kompas-person-klienta','wip-limity-kanban','unit-ekonomika','unit-ekonomika-wb-ozon','takt-time-kalkulyator','user-story-mapping','tam-sam-som','saas-vyruchka','cash-burn-rate','moscow-prioritizatsiya','donor-retention-rate','timber-haul-economics'];
mkdirSync(join(output,'screens'),{recursive:true});
const targets=['wip-to-billing','utilization-rate','sponsorship-package-roi','ship-charter-tce','safety-time-kalkulyator','quality-of-hire','port-call-economics','mrf-recovery-rate','moving-average-forecast','menu-engineering-matrix','insurance-reserve-adequacy','insurance-loss-ratio','grm-multiplier','dscr-realestate','donor-retention-rate','days-of-inventory','wip-limity-kanban','kompas-person-klienta','unit-ekonomika','takt-time-kalkulyator','unit-ekonomika-wb-ozon','tam-sam-som'];const rows=[];
const browser=await puppeteer.launch({headless:true,executablePath:process.env.D03_CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
async function inspect(page,slug,width,height){const route='/tools/'+slug+'/';const errors=[],network=[];const netListener=req=>network.push({url:req.url(),reason:req.failure()?.errorText});page.on('requestfailed',netListener);const listener=e=>errors.push(String(e?.message??e));page.on('pageerror',listener);let row={route,width,height};try{
await page.setCacheEnabled(false);await page.setBypassServiceWorker(true);await page.setViewport({width,height,deviceScaleFactor:1});
const response=await page.goto(origin+route,{waitUntil:'domcontentloaded',timeout:30000});await page.waitForSelector('h1',{visible:true,timeout:45000});
const d=await page.evaluate(()=>{const h=document.querySelector('h1'),main=document.querySelector('main');return{h1:h?.textContent?.trim()??'',main:!!main,overflow:Math.max(0,document.documentElement.scrollWidth-window.innerWidth),bodyWidth:document.body.scrollWidth,mainWidth:main?Math.ceil(main.getBoundingClientRect().width):null,fields:document.querySelectorAll('input,textarea,select').length};});
row={...row,http:response?.status()??0,url:page.url(),...d,errors};
if(targets.includes(slug)||width===390){await page.evaluate(()=>document.fonts?.ready);await page.screenshot({path:join(output,'screens',slug+'-'+width+'-header.png')});
await page.evaluate(()=>{const el=document.querySelector('main form, #calc, #builder, main input, main select, main textarea');if(el)el.scrollIntoView({block:'start'});});
await page.screenshot({path:join(output,'screens',slug+'-'+width+'-work.png')});}
if(slug==='wip-limity-kanban'){
const selector='select[aria-label="Тип"]';await page.waitForSelector(selector);await page.$eval(selector,el=>{const inputs=[...document.querySelectorAll('input,button,select,textarea,a[href]')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length);const i=inputs.indexOf(el);if(i>0)inputs[i-1].focus();});
await page.keyboard.press('Tab');row.focus=await page.$eval(selector,el=>{const s=getComputedStyle(el);return{active:document.activeElement===el,focusVisible:el.matches(':focus-visible'),shadow:s.boxShadow,outline:s.outlineStyle};});
if(!row.focus.active||!row.focus.focusVisible||row.focus.shadow==='none')throw Error('KANBAN_FOCUS');
await page.screenshot({path:join(output,'screens',slug+'-'+width+'-focus.png')});
}
}catch(e){row.error=String(e?.message??e);row.errors=errors;row.diagnostic=await page.evaluate(()=>({url:location.href,title:document.title,body:document.body?.innerText?.slice(0,3500),ready:document.readyState})).catch(()=>null);await page.screenshot({path:join(output,'screens',slug+'-'+width+'-error.png')}).catch(()=>{});}finally{page.off('pageerror',listener);page.off('requestfailed',netListener);row.network=network;}rows.push(row);}
try{
for(const [routes,width,height] of [[targets,1440,900],[mobile,390,844]])for(const slug of routes){const context=await browser.createBrowserContext();const page=await context.newPage();await inspect(page,slug,width,height);await context.close();}
}finally{await browser.close();writeFileSync(join(output,'browser-receipt.json'),JSON.stringify({scope:'public-preview-only-not-hosting',source:process.env.SITE_PIN,desktop:targets.length,mobile:mobile.length,screenshotRoutes:shots.size,rows},null,2));}
const failed=rows.filter(r=>r.error||![200,304].includes(r.http)||!r.h1||!r.main||r.overflow>2||r.errors?.length);
console.log(JSON.stringify({total:rows.length,failed:failed.length}));if(rows.length!==targets.length+mobile.length||failed.length)process.exitCode=1;
