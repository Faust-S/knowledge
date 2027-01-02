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
let cursor=0;const rows=[];
const browser=await puppeteer.launch({headless:true,executablePath:process.env.D03_CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
async function inspect(page,slug,width,height){const route='/tools/'+slug+'/';const errors=[];const listener=e=>errors.push(String(e?.message??e));page.on('pageerror',listener);let row={route,width,height};try{
await page.setViewport({width,height,deviceScaleFactor:1});
const response=await page.goto(origin+route,{waitUntil:'domcontentloaded',timeout:30000});await page.waitForSelector('h1',{visible:true,timeout:15000});
const d=await page.evaluate(()=>{const h=document.querySelector('h1'),main=document.querySelector('main');return{h1:h?.textContent?.trim()??'',main:!!main,overflow:Math.max(0,document.documentElement.scrollWidth-window.innerWidth),bodyWidth:document.body.scrollWidth,mainWidth:main?Math.ceil(main.getBoundingClientRect().width):null,fields:document.querySelectorAll('input,textarea,select').length};});
row={...row,http:response?.status()??0,url:page.url(),...d,errors};
if(shots.has(slug)||width===390){await page.evaluate(()=>document.fonts?.ready);await page.screenshot({path:join(output,'screens',slug+'-'+width+'-header.png')});
await page.evaluate(()=>{const el=document.querySelector('main form, #calc, #builder, main input, main select, main textarea');if(el)el.scrollIntoView({block:'start'});});
await page.screenshot({path:join(output,'screens',slug+'-'+width+'-work.png')});}
}catch(e){row.error=String(e?.message??e);row.errors=errors}finally{page.off('pageerror',listener)}rows.push(row);}
try{
await Promise.all(Array.from({length:4},async()=>{const page=await browser.newPage();while(cursor<slugs.length){const slug=slugs[cursor++];await inspect(page,slug,1440,900);}await page.close();}));
const page=await browser.newPage();for(const slug of mobile)await inspect(page,slug,390,844);await page.close();
}finally{await browser.close();writeFileSync(join(output,'browser-receipt.json'),JSON.stringify({scope:'public-preview-only-not-hosting',source:process.env.SITE_PIN,desktop:slugs.length,mobile:mobile.length,screenshotRoutes:shots.size,rows},null,2));}
const failed=rows.filter(r=>r.error||r.http!==200||!r.h1||!r.main||r.overflow>2||r.errors?.length);
console.log(JSON.stringify({total:rows.length,failed:failed.length}));if(rows.length!==slugs.length+mobile.length||failed.length)process.exitCode=1;
