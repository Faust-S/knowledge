import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
const root=process.cwd(),req=createRequire(resolve(root,"package.json"));
const puppeteer=req("puppeteer");
const {siteRoutes}=await import(pathToFileURL(resolve(root,"src/site-routes.ts")).href);
const {productBrowserTarget}=await import(pathToFileURL(resolve(root,"scripts/tests/d10-product-browser-target.mjs")).href);
const targets=[...new Set([...siteRoutes,"/workspace/#sales","/404.html"])];
assert.equal(targets.length,426);
const route=targets[31];
assert.equal(route,"/materials/glossary/qualified-lead/");
console.log("D10_OVERFLOW_INDEX=32");
const target=productBrowserTarget(4330),server=target.createServer();
let browser;
try{
 await new Promise<void>((done,reject)=>{server.once("error",reject);server.listen(target.port,"127.0.0.1",done)});
 browser=await puppeteer.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage",...target.browserArgs]});
 let found=false;
 for(const width of [320,390]){
  const page=await browser.newPage();
  try{
   await page.setViewport({width,height:width===320?640:844});
   const local=new Set();
   page.on("request",r=>{if(r.url().startsWith(target.origin))local.add(r)});
   for(const event of ["requestfinished","requestfailed"])page.on(event,r=>local.delete(r));
   const response=await page.goto(target.origin+route,{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(response?.status(),200);
   await page.waitForFunction(()=>document.readyState==="complete"&&[...document.querySelectorAll("*")].some(el=>Object.keys(el).some(k=>k.startsWith("__reactFiber")||k.startsWith("__reactContainer"))));
   const deadline=Date.now()+20000;
   while(local.size){if(Date.now()>deadline)throw Error("ASSETS_PENDING");await new Promise(done=>setTimeout(done,100))}
   await page.waitForFunction(()=>[...document.images].filter(img=>img.src.startsWith(location.origin)).every(img=>img.complete&&img.naturalWidth>0));
   await new Promise(done=>setTimeout(done,300));
   const state=await page.evaluate(()=>{
    const root=document.documentElement,rows=[];
    for(const el of document.querySelectorAll("body *")){
     const r=el.getBoundingClientRect(),s=getComputedStyle(el);
     if(s.visibility==="hidden"||s.display==="none"||r.width<=1||r.height<=1||el.closest('[class*="sr-only"]'))continue;
     let clipped=false;for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)){clipped=true;break}
     if(clipped||r.right<=innerWidth+2&&r.left>=-2)continue;
     const parent=el.parentElement,pr=parent?.getBoundingClientRect(),ps=parent&&getComputedStyle(parent);
     const tag=x=>/^[A-Z][A-Z0-9-]{0,30}$/.test(x?.tagName??"")?x.tagName:"OTHER";
     const metric=n=>Math.round(n*10)/10;
     rows.push({tag:tag(el),parent:tag(parent),cls:typeof el.className==="string"?el.className:"",left:metric(r.left),right:metric(r.right),width:metric(r.width),parentWidth:metric(pr?.width??0),scroll:el.scrollWidth??0,client:el.clientWidth??0,flex:ps?.display.includes("flex")?1:0,grid:ps?.display.includes("grid")?1:0,nowrap:s.whiteSpace==="nowrap"?1:0,minAuto:s.minWidth==="auto"?1:0,wordNormal:s.overflowWrap==="normal"?1:0});
     if(rows.length===16)break;
    }
    return {width:root.clientWidth,scrollWidth:root.scrollWidth,rows};
   });
   console.log("D10_OVERFLOW_ROOT="+[width,state.width,state.scrollWidth,state.rows.length].join(":"));
   for(const e of state.rows){
    const hash=createHash("sha256").update(e.cls).digest("hex").toUpperCase();
    console.log("D10_OVERFLOW_ELEMENT="+[width,e.tag,e.parent,hash,e.left,e.right,e.width,e.parentWidth,e.scroll,e.client,e.flex,e.grid,e.nowrap,e.minAuto,e.wordNormal].join(":"));
   }
   if(width===320&&state.scrollWidth>state.width+2)found=true;
  }finally{await page.close()}
 }
 console.log("D10_OVERFLOW_REPRODUCTION="+(found?"CONFIRMED":"NOT_REPRODUCED"));
 console.log("D10_OVERFLOW_DIAGNOSTIC_ONLY=1");
 console.log("D10_OVERFLOW_RESULT=COMPLETE");
}finally{await browser?.close();server.closeAllConnections();await new Promise(done=>server.close(done))}
