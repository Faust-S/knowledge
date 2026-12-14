import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const records=JSON.parse(readFileSync('src/data/instructions.json','utf8'));
assert.equal(records.length,68);
const origin='https://market-ops.ru',href=a=>'/instructions/'+a.slug+'/';
import {startD08T3Preview,closeD08T3Preview} from './scripts/preview-t3.mjs';
const preview=await startD08T3Preview();
let browser;
try{browser=await puppeteer.launch({headless:true,protocolTimeout:45000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage',...preview.browserArgs]});
let passed=0,total=0,indexes=0,images=0,steps=0,links=0;
const failures=[];
async function page(ctx,width,height){const p=await ctx.newPage();await p.setViewport({width,height,deviceScaleFactor:1});await p.setCacheEnabled(false);await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());return p;}
const load=async(p,path)=>{const res=await p.goto(origin+path,{waitUntil:'domcontentloaded',timeout:40000});assert.ok(res&&(res.ok()||res.status()===304),'HTTP');};
try{
 for(const [width,height] of [[1440,900],[375,812]]){
  const ctx=await browser.createBrowserContext(),p=await page(ctx,width,height);
  try{await load(p,'/instructions/');await p.waitForSelector('#main-content a[href="/instructions/'+records[0].slug+'/"]',{timeout:20000});const x=await p.evaluate(()=>({links:[...document.querySelectorAll('#main-content a[href^="/instructions/"]')].map(a=>a.getAttribute('href')),over:document.documentElement.scrollWidth>innerWidth+1}));assert.deepEqual([...new Set(x.links)].sort(),records.map(href).sort());assert.equal(x.over,false,'INDEX_OVERFLOW');indexes++;console.log('D08_GUIDE_INDEX '+width+' PASS');}catch(e){failures.push('index '+width+' '+e.message);console.log('D08_GUIDE_INDEX '+width+' FAIL '+e.message.slice(0,150));}finally{await ctx.close();}
  let next=0;
  await Promise.all(Array.from({length:4},async()=>{const ctx=await browser.createBrowserContext(),p=await page(ctx,width,height);
   try{while(next<records.length){const i=next++,a=records[i];total++;let errors=[];const onError=e=>errors.push(e.name);p.on('pageerror',onError);try{
    await load(p,href(a));await p.waitForSelector('main[data-marketops-instruction="'+a.slug+'"]',{timeout:20000});
    const result=await p.evaluate(async()=>{const m=document.querySelector('main[data-marketops-instruction]');const imgs=[...m.querySelectorAll('figure img')];for(const img of imgs){img.scrollIntoView({block:'center'});await img.decode();}await document.fonts.ready;return {title:m.querySelector('h1')?.textContent.trim(),sections:[...m.querySelectorAll('article section[id^="step-"]')].map(x=>x.id),toc:[...m.querySelectorAll('nav[aria-label="Содержание инструкции"] a')].map(x=>x.getAttribute('href')),images:imgs.map(x=>({src:x.getAttribute('src'),w:x.naturalWidth,h:x.naturalHeight,alt:x.alt,shown:x.getBoundingClientRect().width,link:x.closest('a')?.getAttribute('href')})),links:[...m.querySelectorAll('article a[href]')].map(x=>x.getAttribute('href')),nav:[...m.querySelectorAll('nav[aria-label="Другие инструкции"] a')].map(x=>x.getAttribute('href')),overflow:document.documentElement.scrollWidth>innerWidth+1||m.scrollWidth>m.clientWidth+1};});
    assert.equal(result.title,a.title,'TITLE');assert.deepEqual(result.sections,a.steps.map((_,j)=>'step-'+(j+1)),'STEPS');assert.deepEqual(result.toc,result.sections.map(x=>'#'+x),'CONTENTS');
    const expected=a.steps.flatMap(s=>s.image?[s.image]:[]);assert.equal(result.images.length,expected.length,'IMAGE_COUNT');for(let j=0;j<expected.length;j++){const img=result.images[j],e=expected[j];assert.equal(img.src,e.src,'IMAGE_SRC');assert.equal(img.w,e.width,'IMAGE_WIDTH');assert.equal(img.h,e.height,'IMAGE_HEIGHT');assert.equal(img.alt,e.alt,'ALT');assert.equal(img.link,e.src,'ZOOM_LINK');assert.ok(img.shown>0&&img.shown<=width,'IMAGE_VISIBLE');}
    assert.ok([...a.links,...a.steps.flatMap(s=>s.action?[s.action]:[])].every(l=>result.links.includes(l.href)),'ACTION_LINK');
    assert.deepEqual(result.nav,[...(i?[href(records[i-1])]:[]),'/instructions/',...(i+1<records.length?[href(records[i+1])]:[])],'PREV_NEXT');
    assert.equal(result.overflow,false,'OVERFLOW');assert.deepEqual(errors,[],'RUNTIME_ERROR');passed++;images+=expected.length;steps+=a.steps.length;links+=a.links.length+a.steps.filter(s=>s.action).length;
    console.log('D08_GUIDE_PAGE '+width+' '+a.number+' PASS '+expected.length);
   }catch(e){failures.push(width+' '+a.number+' '+String(e.message).slice(0,130));console.log('D08_GUIDE_PAGE '+width+' '+a.number+' FAIL '+String(e.message).slice(0,130));}finally{p.off('pageerror',onError);}}
   }finally{await ctx.close();}
  }));
 }
 console.log('D08_GUIDE_INDEXES='+indexes+'/2');console.log('D08_GUIDE_PAGES='+passed+'/'+total);console.log('D08_GUIDE_IMAGE_RENDERINGS='+images);console.log('D08_GUIDE_STEP_RENDERINGS='+steps);console.log('D08_GUIDE_LINK_RENDERINGS='+links);console.log('D08_GUIDE_FAILURES='+failures.length);if(failures.length||total!==136||indexes!==2)process.exitCode=1;
}finally{await browser.close();}
}finally{await closeD08T3Preview(preview);}
