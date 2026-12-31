/** Directed original built-site smoke, not the full accessibility/responsive matrix. */
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const checkout=path.resolve(process.argv[2]),dist=path.join(checkout,'dist-static');
const resolver=createRequire(path.join(checkout,'package.json'));
const puppeteer=(await import(pathToFileURL(resolver.resolve('puppeteer')).href)).default;
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8','.xml':'application/xml'};
const server=createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1');const decoded=decodeURIComponent(u.pathname);
 if(decoded.includes('\\')||decoded.split('/').includes('..')){res.writeHead(400).end();return}
 let file=path.resolve(dist,'.'+decoded);
 if(file!==dist&&!file.startsWith(dist+path.sep)){res.writeHead(400).end();return}
 if((await stat(file)).isDirectory())file=path.join(file,'index.html');
 res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');
 const bytes=await readFile(file);res.end(bytes)
 } catch {res.writeHead(404).end()}});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const origin='http://127.0.0.1:'+server.address().port;
const locales=['','en','zh-hans','es','ar','fr','de','pt'];
const widths=[{width:360,height:800},{width:1440,height:900}];
let pages=0,journeys=0,externalBlocked=0,browser;
const stages=new Set(["CONTEXT","NAVIGATION","HTTP","SSR_READY","HYDRATION","VISIBLE_MAIN","FONTS","INITIAL_LAYOUT","FEATURED","SHOW_ALL","CATALOGUE","NEXT_PAGE","MODELS","MODELS_LAYOUT","RETURN_TOOLS","PAGE_ERRORS","LOCAL_ASSETS"]);
const errorsAllowed=new Set(["AssertionError","TimeoutError","ProtocolError","TargetCloseError","TypeError","Error","RangeError","ReferenceError"]);
let ordinal=0;
try{
 browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const visit=async (route,viewport,tools=false)=>{
  const row=++ordinal;let stage="CONTEXT",ctx;
  try {
   ctx=await browser.createBrowserContext();const page=await ctx.newPage();const errors=[],miss=[];
   page.on('pageerror',e=>{
     errors.push(e.name||'Error');
     const m=String(e?.message||'');const n=/Minified React error #(41[89]|42\d|43[0-8])\b/.exec(m);
     const c=n?'REACT_'+n[1]:/hydration|hydrating|server rendered HTML/i.test(m)?'HYDRATION':/ChunkLoadError|loading chunk|dynamically imported module/i.test(m)?'CHUNK_LOAD':/ResizeObserver/i.test(m)?'RESIZE_OBSERVER':/SecurityError|DOMException|NotAllowedError/i.test(m)?'DOM_OR_SECURITY':e?.name==='TypeError'?'JS_TYPE':e?.name==='ReferenceError'?'JS_REFERENCE':'OTHER';
     if(errors.length<=4)console.error("D12_JS_CATEGORY="+row+":"+c);
   });
   page.on('response',r=>{if(r.url().startsWith(origin)&&r.status()>=400&&/\.(?:js|mjs|css|woff2?|json)(?:\?|$)/i.test(r.url()))miss.push(r.status())});
   await page.setRequestInterception(true);
   page.on('request',r=>{if(r.url().startsWith(origin+'/')||/^data:|^blob:|^about:/.test(r.url()))r.continue().catch(()=>{});else{externalBlocked++;r.abort().catch(()=>{})}});
   await page.setViewport(viewport);
   stage="NAVIGATION";const result=await page.goto(origin+route,{waitUntil:'domcontentloaded',timeout:30000});stage="HTTP";assert.equal(result.status(),200);
   stage='SSR_READY';await page.waitForSelector('html[data-prerender-ready="1"]',{timeout:30000});
   stage='HYDRATION';await page.waitForFunction(path=>document.querySelector('main')?.getAttribute('data-client-ready')===path,{timeout:30000},route);
   stage='VISIBLE_MAIN';await page.waitForSelector('main h1',{visible:true,timeout:15000});
   stage='FONTS';await page.evaluate(()=>document.fonts.ready);
   const state=()=>page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,main:document.querySelectorAll('main').length,text:document.querySelector('main')?.innerText?.trim().length??0}));
   stage="INITIAL_LAYOUT";const a=await state();assert.ok(a.scroll<=a.width+1&&a.main===1&&a.text>0);
   if(tools){
    const grid='#tools-panel-tools .tool-card-grid .tool-brand-card';
    stage="FEATURED";await page.waitForFunction(s=>document.querySelectorAll(s).length===22,{timeout:15000},grid);
    // The actual page uses original filters/loader; no mock model or data.
    stage='SHOW_ALL';await page.click('#tools-panel-tools .tool-pagination button');
    stage="CATALOGUE";await page.waitForFunction(s=>document.querySelectorAll(s).length===24,{timeout:15000},grid);
    const before=await page.$$eval(grid,els=>els.map(e=>e.id));
    stage='NEXT_PAGE';await page.click('#tools-panel-tools .tool-page-actions button:last-child');
    await page.waitForFunction(([s,first])=>document.querySelector(s)?.id!==first&&new URLSearchParams(location.search).get('page')==='2',{timeout:15000},[grid,before[0]]);
    stage='MODELS';await page.click('#tools-tab-models');
    await page.waitForSelector('#tools-panel-models',{visible:true,timeout:10000});
    assert.equal(await page.$eval('#tools-tab-models',el=>el.getAttribute('aria-selected')),'true');
    stage="MODELS_LAYOUT";const b=await state();assert.ok(b.scroll<=b.width+1&&b.main===1);
    stage='RETURN_TOOLS';await page.click('#tools-tab-tools');await page.waitForSelector('#tools-panel-tools',{visible:true,timeout:10000});
    journeys++;
   }
   stage="PAGE_ERRORS";assert.deepEqual(errors,[]);stage="LOCAL_ASSETS";assert.deepEqual(miss,[]);pages++;
  }catch(e){const phase=stages.has(stage)?stage:"CONTEXT";const name=errorsAllowed.has(e?.name)?e.name:"OTHER";console.error("D12_BROWSER_FAILURE="+row+":"+viewport.width+":"+viewport.height+":"+phase+":"+name);throw e;}finally{await ctx?.close()}
 };
 for(const prefix of locales)for(const viewport of widths)
  await visit((prefix?'/'+prefix:'')+'/tools/',viewport,true);
 for(const route of ['/','/projects/','/science/','/science/akis/','/science/articles/','/tools/catalog/d03/20/','/contacts/'])for(const viewport of widths)await visit(route,viewport);
 assert.equal(pages,30);assert.equal(journeys,16);
 console.log(JSON.stringify({profile:'DIRECTED_HOSTING_SMOKE',pages,tool_journeys:journeys,external_requests_blocked:externalBlocked,full_matrix_claimed:false}));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
