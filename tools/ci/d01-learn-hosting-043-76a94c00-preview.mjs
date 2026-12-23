// HTTP delivery qualification only: no browser, external requests or publication.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {extname,join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const types={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".woff2":"font/woff2"};
const safePath=p=>typeof p==="string"&&p.startsWith("/")&&!p.startsWith("//")&&!p.includes("\\")&&!p.includes("\0")&&!p.split("/").some(x=>x===".."||x===".");
const encodedPath=p=>p.split("/").map(encodeURIComponent).join("/");
export async function verifyPreview(site){
 const dist=join(resolve(site),"dist");
 const {inspectProduct,serveProduct}=await import(pathToFileURL(join(resolve(site),"scripts","serve.mjs")).href);
 const inspected=inspectProduct(dist);
 if(inspected.platform!=="t3")throw Error("D01_PREVIEW_PLATFORM");
 const raw=readFileSync(join(dist,"t3-offline-manifest.json"));
 const manifest=JSON.parse(raw.toString("utf8"));
 const entries=manifest.files;
 if(!Array.isArray(entries)||!entries.length||!Array.isArray(manifest.pages)||new Set(entries.map(x=>x.path)).size!==entries.length||entries.some(x=>!safePath(x.path)||!safePath(x.source??x.path)||!Number.isSafeInteger(x.bytes)||x.bytes<0||!/^([a-f0-9]{64})$/.test(x.sha256)))throw Error("D01_PREVIEW_MANIFEST");
 const paths=new Set(entries.map(x=>x.path));
 if(manifest.pages.some(x=>!paths.has(x.path))||paths.has("/t3-offline-manifest.json"))throw Error("D01_PREVIEW_COVERAGE");
 const webmaster=["google16dce79d77367d6f.html","yandex_7b42e4275da375b4.html"].map(name=>{const bytes=readFileSync(join(dist,name));return {path:"/"+name,bytes:bytes.length,sha256:digest(bytes)};});
 const rows=[...entries,{path:"/t3-offline-manifest.json",bytes:raw.length,sha256:digest(raw)},...webmaster];
 const result={pages:manifest.pages.length,manifestEntries:entries.length,aliases:entries.filter(x=>x.source).length,checked:0,successful:0,statusFailures:0,byteFailures:0,mimeFailures:0,productFailures:0,transportFailures:0,missingPath404:0,totalBodyBytes:0};
 const server=await serveProduct({...inspected,transport:{https:false,port:0,host:"127.0.0.1"}});
 try{
  const base="http://127.0.0.1:"+server.address().port;
  const request=path=>fetch(base+encodedPath(path),{redirect:"manual",signal:AbortSignal.timeout(15000)});
  let cursor=0;
  await Promise.all(Array.from({length:8},async()=>{
   for(;;){
    const row=rows[cursor++];if(!row)return;
    result.checked++;let valid=true;
    try{
     const response=await request(row.path);
     const bytes=Buffer.from(await response.arrayBuffer());result.totalBodyBytes+=bytes.length;
     if(response.status!==200){result.statusFailures++;valid=false;}
     if(bytes.length!==row.bytes||digest(bytes)!==row.sha256){result.byteFailures++;valid=false;}
     const expected=types[extname(row.source??row.path).toLowerCase()];
     if(expected&&response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!==expected){result.mimeFailures++;valid=false;}
     if(response.headers.get("x-iwxa-product")!=="full-t3"){result.productFailures++;valid=false;}
    }catch{result.transportFailures++;valid=false;}
    if(valid)result.successful++;
   }
  }));
  const missing=await request("/__d01-preview-missing-qualification__/");
  await missing.arrayBuffer();result.missingPath404=Number(missing.status===404);
 }finally{server.closeAllConnections();await new Promise(done=>server.close(done));}
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const report=await verifyPreview(process.argv[2]??".");
  console.log("D01_HTTP_PREVIEW="+JSON.stringify(report));
  if(report.checked!==report.manifestEntries+3||report.successful!==report.checked||!report.missingPath404)process.exitCode=1;
 }catch{console.error("D01_HTTP_PREVIEW_FAILED");process.exitCode=1;}
}
