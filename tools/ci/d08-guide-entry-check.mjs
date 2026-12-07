// Engineering check on exact integrated release; no Kernel writes or external requests.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import puppeteer from 'puppeteer';
import {startD08T3Preview,closeD08T3Preview} from './scripts/preview-t3.mjs';
import {readBusinessEntry,admitBusinessEntryAnchor} from './src/lib/business-entry-routes.mjs';

const origin='https://market-ops.ru';
const records=JSON.parse(readFileSync('src/data/instructions.json','utf8'));
const links=[...new Set(records.flatMap(a=>[...a.links,...a.steps.flatMap(s=>s.action?[s.action]:[])].map(x=>x.href)).filter(h=>h.startsWith('/business/?')&&h.includes('#')&&!h.endsWith('#choose-model')))];
assert.equal(links.length,15,'D08_GUIDE_ENTRY_INVENTORY');
let preview,browser,passed=0,failures=0;
try{
 preview=await startD08T3Preview();
 browser=await puppeteer.launch({headless:true,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage',...preview.browserArgs]});
 for(const width of [1440,375]){
  for(const [i,link] of links.entries()){
   const ctx=await browser.createBrowserContext();
   try{
    const p=await ctx.newPage();
    await p.setViewport({width,height:width===375?812:900,deviceScaleFactor:1});
    const url=new URL(link,origin),entry=readBusinessEntry(url.search),anchor=url.hash.slice(1);
    assert.equal(admitBusinessEntryAnchor(url.search,anchor),anchor,'D08_GUIDE_ENTRY_ADMISSION');
    const errors=[];p.on('pageerror',()=>errors.push(true));
    await p.evaluateOnNewDocument(()=>{
     const original=Element.prototype.scrollIntoView;
     const called=[];
     Object.defineProperty(window,'__d08GuideScrollCalls',{value:called});
     Element.prototype.scrollIntoView=function(...args){if(this.id)called.push(this.id);return Reflect.apply(original,this,args);};
    });
    const response=await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:45000});
    assert.equal(response?.status(),200,'D08_GUIDE_ENTRY_HTTP');
    await p.waitForSelector('[data-business-activity="'+entry.activity+'"]',{visible:true,timeout:20000});
    assert.equal(await p.$eval('[data-business-activity="'+entry.activity+'"]',x=>x.getAttribute('data-business-sector')),entry.sector??null,'D08_GUIDE_ENTRY_SECTOR');
    await p.waitForFunction(anchor=>{
     const node=document.getElementById(anchor);
     if(!node||!window.__d08GuideScrollCalls.includes(anchor))return false;
     const r=node.getBoundingClientRect();
     return r.width>0&&r.height>0&&r.top>=-8&&r.top<innerHeight;
    },{timeout:20000},anchor);
    assert.equal(await p.evaluate(()=>location.origin=== 'https://market-ops.ru'&&isSecureContext),true,'D08_GUIDE_ENTRY_ORIGIN');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,'D08_GUIDE_ENTRY_OVERFLOW');
    assert.equal(errors.length,0,'D08_GUIDE_ENTRY_RUNTIME_ERROR');
    passed++;
   }catch(e){failures++;const code=String(e.message).match(/^D08_GUIDE_ENTRY_[A-Z_]+$/)?.[0]??(e.name==='TimeoutError'?'D08_GUIDE_ENTRY_TIMEOUT':'D08_GUIDE_ENTRY_OTHER');console.log('D08_GUIDE_ENTRY_CASE='+width+'/'+(i+1)+'/'+code);}
   finally{await ctx.close();}
  }
 }
}finally{
 try{if(browser)await browser.close();}finally{if(preview)await closeD08T3Preview(preview);}
}
console.log('D08_GUIDE_ENTRY_PAGES='+passed+'/30');
console.log('D08_GUIDE_ENTRY_FAILURES='+failures);
if(passed!==30||failures)process.exitCode=1;
