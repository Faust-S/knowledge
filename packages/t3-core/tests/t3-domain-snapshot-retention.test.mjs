import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash,webcrypto} from "node:crypto";
import vm from "node:vm";

const origin="https://retention.example";
const prefix="iwxa-t3-domain-snapshot:";
const mode="iwxa-t3-domain-mode-v1";
const active="/_iwxa/t3-domain-mode-enabled";
const receipt="/_iwxa/t3-domain-snapshot-retention";
const marker="/_iwxa/t3-domain-snapshot";
const manifestPath="/t3-offline-manifest.json";
const source=readFileSync(new URL("../src/t3/domain-mode/t3-sw.js",import.meta.url),"utf8")
 .replace("/* IWXA_RELEASE_ORIGIN */ null",JSON.stringify(origin));
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const url=key=>new URL(typeof key==="string"?key:key.url,origin).href;
const physical=["/index.html","/workspace/index.html","/_iwxa/domain.json","/t3-domain-mode.mjs","/t3-sw.js","/assets/site.js"];
function release(label){
 const data=new Map(physical.map(path=>[path,Buffer.from(label+":"+path)]));
 const files=physical.map(path=>({path,bytes:data.get(path).length,sha256:sha(data.get(path))}));
 for(const [path,source] of [["/","/index.html"],["/workspace/","/workspace/index.html"]])
  files.push({...files.find(row=>row.path===source),path,source});
 return {data,manifest:{schema:"iwxa.t3.domain-offline/1",version:sha(label),domain_origin:origin,complete_static_tree:true,files}};
}
function browser(){
 const store=new Map(),faults={};let current=release("one"),reads=[],deleted=[],scans=0;
 const cacheAPI={async open(name){
  if(!store.has(name))store.set(name,new Map());const rows=store.get(name);
  return {async put(key,response){
   if(faults.put?.(name,url(key)))throw Error("SIMULATED_PUT_FAILURE");
   rows.set(url(key),response.clone());
  },async match(key){return rows.get(url(key))?.clone()},
  async delete(key){return rows.delete(url(key))},async keys(){scans++;return [...rows.keys()].map(url=>({url}))}};
 },async keys(){return [...store.keys()]},async delete(name){
  if(faults.delete?.(name))throw Error("SIMULATED_DELETE_FAILURE");
  deleted.push(name);return store.delete(name);
 }};
 async function fetch(key){
  const path=new URL(url(key)).pathname;reads.push(path);
  if(faults.fetch)await faults.fetch(path);
  if(path===manifestPath)return new Response(JSON.stringify(current.manifest));
  const data=current.data.get(path);return data?new Response(faults.corrupt?.(path)?Buffer.from("corrupt bytes"):data):new Response("missing",{status:404});
 }
 function worker(){
  const handlers=new Map(),self={location:{origin},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(kind,fn)=>handlers.set(kind,fn)};
  vm.runInNewContext(source,{self,caches:cacheAPI,fetch,Response,Request,URL,crypto:webcrypto,structuredClone,console});
  return {async message(type,extra={},notify=null){
   const waits=[],messages=[];
   handlers.get("message")({data:{type,...extra},ports:[{postMessage:m=>{messages.push(m);notify?.(m)}}],waitUntil:p=>waits.push(p)});
   await Promise.all(waits);return messages.at(-1);
  },async get(path){let response;handlers.get("fetch")({request:new Request(origin+path),respondWith:r=>response=r});return response}};
 }
 return {store,faults,worker,cacheAPI,deleted,
  publish(label){current=release(label);return current.manifest.version},
  get version(){return current.manifest.version},get reads(){return reads},get scans(){return scans},
  names(){return [...store.keys()].filter(name=>name.startsWith(prefix)).sort()},
  async setMode(path,value){(await cacheAPI.open(mode)).put(path,new Response(value))},
  async readMode(path){const entry=await (await cacheAPI.open(mode)).match(path);return entry?entry.text():null},
 };
}
const install=(b,w,notify)=>w.message("T3_INSTALL",{expectedVersion:b.version},notify);
const ready=async(b,w,notify)=>{const result=await install(b,w,notify);assert.equal(result.type,"READY");assert.equal(result.version,b.version);return result};
const names=(...versions)=>versions.map(v=>prefix+v).sort();
async function assertActive(b,w,version,label){
 const status=await w.message("T3_STATUS");assert.equal(status.active,true);assert.equal(status.complete,true);assert.equal(status.version,version);
 assert.equal(await (await w.get("/workspace/")).text(),label+":/workspace/index.html");
 assert.equal(await b.readMode(active),version);
}

test("successive updates keep the active and exact preceding snapshot after cold restarts",async()=>{
 const b=browser();let w=b.worker(),previous=null;
 for(const label of ["one","two","three","four","five"]){
  const version=b.publish(label),start=b.reads.length;await ready(b,w);
  assert.deepEqual(b.names(),previous?names(previous,version):names(version));
  assert.deepEqual(JSON.parse(await b.readMode(receipt)),{active:version,previous});
  assert.equal(b.reads.length-start,physical.length+1,"aliases are not fetched again");
  w=b.worker();await assertActive(b,w,version,label);previous=version;
 }
 const before=b.names(),reads=b.reads.length;await ready(b,w);
 assert.deepEqual(b.names(),before);assert.equal(b.reads.length-reads,1,"identical snapshot is not downloaded again");
});

test("integrity failure and active marker write failure keep the two committed snapshots",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);
 const two=b.publish("two");await ready(b,w);const before=b.names();
 const three=b.publish("three");b.faults.corrupt=path=>path==="/assets/site.js";
 const corrupt=await install(b,w);assert.equal(corrupt.type,"FAILED");assert.match(corrupt.message,/INTEGRITY_MISMATCH/);
 assert.deepEqual(b.names(),before);await assertActive(b,w,two,"two");
 delete b.faults.corrupt;b.faults.fetch=async path=>{if(path==="/assets/site.js")throw Error("SIMULATED_NETWORK")};
 assert.equal((await install(b,w)).type,"FAILED");assert.deepEqual(b.names(),before);await assertActive(b,w,two,"two");
 delete b.faults.fetch;b.faults.put=(name,key)=>name===mode&&key===url(active);
 assert.equal((await install(b,w)).type,"FAILED");assert.deepEqual(b.names(),before);await assertActive(b,b.worker(),two,"two");
 delete b.faults.put;await ready(b,w);assert.deepEqual(b.names(),names(two,three));assert.ok(!b.store.has(prefix+one));
});

test("lost progress and READY acknowledgements do not undo a committed update",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);
 const two=b.publish("two");await ready(b,w);
 const three=b.publish("three");await ready(b,w,()=>{throw Error("SIMULATED_PORT_CLOSED")});
 assert.deepEqual(b.names(),names(two,three));assert.ok(!b.store.has(prefix+one));await assertActive(b,b.worker(),three,"three");
});

test("failed cleanup remains nonfatal and same-version retry finishes retention",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);
 const two=b.publish("two");await ready(b,w);
 const three=b.publish("three");b.faults.delete=name=>name===prefix+one;await ready(b,w);
 assert.deepEqual(b.names(),names(one,two,three));await assertActive(b,b.worker(),three,"three");
 delete b.faults.delete;await ready(b,b.worker());assert.deepEqual(b.names(),names(two,three));
});

test("receipt write failure cannot invalidate the new active version or delete a prior snapshot",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);const two=b.publish("two");await ready(b,w);
 const three=b.publish("three");b.faults.put=(name,key)=>name===mode&&key===url(receipt);await ready(b,w);
 assert.deepEqual(b.names(),names(one,two,three));await assertActive(b,b.worker(),three,"three");
 delete b.faults.put;const four=b.publish("four");await ready(b,b.worker());assert.deepEqual(b.names(),names(three,four));
});

test("legacy marker migration waits for an actual distinct predecessor and never prunes other data",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);const two=b.publish("two");await ready(b,w);
 // Mimic the old implementation with unrecorded cached snapshots and legacy opt-in.
 const modeRows=b.store.get(mode);modeRows.delete(url(receipt));modeRows.set(url(active),new Response("on"));
 const foreign=["webllm-models","workspace-cache",prefix+"not-a-release"];
 for(const name of foreign)await (await b.cacheAPI.open(name)).put("/user-data",new Response("preserve"));
 const incomplete=sha("unfinished");await (await b.cacheAPI.open(prefix+incomplete)).put("/index.html",new Response("unfinished"));
 const cold=b.worker();await ready(b,cold);assert.ok(b.store.has(prefix+one));assert.equal(await b.readMode(active),two);
 const three=b.publish("three");await ready(b,cold);assert.ok(!b.store.has(prefix+one));assert.ok(b.store.has(prefix+two)&&b.store.has(prefix+three));
 assert.ok(b.store.has(prefix+incomplete));for(const name of foreign)assert.equal(await (await (await b.cacheAPI.open(name)).match("/user-data")).text(),"preserve");
 assert.deepEqual(b.deleted.filter(n=>!n.startsWith(prefix)),[]);
});

test("opt-out survives cold restart; explicit reinstall is the only reactivation",async()=>{
 const b=browser(),w=b.worker();await ready(b,w);const two=b.publish("two");await ready(b,w);
 const before=b.names();assert.equal((await w.message("T3_DISABLE")).type,"DISABLED");const cold=b.worker();
 assert.equal((await cold.message("T3_STATUS")).active,false);assert.equal(await b.readMode(active),null);assert.deepEqual(b.names(),before);
 await ready(b,cold);await assertActive(b,cold,two,"two");assert.deepEqual(b.names(),before);
});

test("two tabs cannot acknowledge disable or start another installation while update is running",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);const two=b.publish("two");
 let entered,unblock;const waiting=new Promise(r=>{entered=r}),barrier=new Promise(r=>{unblock=r});
 b.faults.fetch=async path=>{if(path==="/assets/site.js"){entered();await barrier;}};
 const pending=install(b,w);await waiting;
 try{
  assert.equal((await install(b,w)).message,"T3_DOMAIN_INSTALL_BUSY");
  const disable=await w.message("T3_DISABLE");assert.equal(disable.type,"FAILED");assert.equal(disable.message,"T3_DOMAIN_INSTALL_BUSY");
  await assertActive(b,w,one,"one");
 }finally{unblock()}
 assert.equal((await pending).type,"READY");await assertActive(b,w,two,"two");
 assert.equal((await w.message("T3_DISABLE")).type,"DISABLED");assert.equal((await b.worker().message("T3_STATUS")).active,false);
});


test("unknown predecessor after opt-out defers cleanup until a distinct confirmed update",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);const two=b.publish("two");await ready(b,w);
 await w.message("T3_DISABLE");const three=b.publish("three"),cold=b.worker();await ready(b,cold);
 assert.deepEqual(b.names(),names(one,two,three));await assertActive(b,cold,three,"three");
 const four=b.publish("four");await ready(b,b.worker());assert.deepEqual(b.names(),names(three,four));
});

test("cleanup does not touch a snapshot that was unfinished when the install started",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);const two=b.publish("two");await ready(b,w);
 const other=release("other"),name=prefix+other.manifest.version,cache=await b.cacheAPI.open(name);
 await cache.put("/index.html",new Response(other.data.get("/index.html")));
 const three=b.publish("three");
 b.faults.fetch=async path=>{if(path==="/assets/site.js"){
  for(const row of other.manifest.files)await cache.put(row.path,new Response(other.data.get(row.source||row.path)));
  await cache.put(marker,new Response(JSON.stringify(other.manifest)));
 }};
 await ready(b,w);assert.deepEqual(b.names(),names(two,three,other.manifest.version));
 assert.ok(!b.store.has(prefix+one));assert.ok(b.store.has(name));
});

test("third successful version removes the oldest completed cache",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);
 const two=b.publish("two");await ready(b,w);const three=b.publish("three");await ready(b,w);
 assert.deepEqual(b.names(),names(two,three));assert.ok(!b.store.has(prefix+one));
});

test("warm status detects a lost resource and allows explicit same-version repair without reload",async()=>{
 const b=browser(),w=b.worker(),version=b.version;await ready(b,w);const before=b.reads.length;
 const warm=await w.message("T3_STATUS");assert.equal(warm.complete,true);
 const scans=b.scans;
 for(let i=0;i<12;i++)assert.equal((await w.get("/workspace/")).status,200);
 assert.equal(b.scans,scans,"ordinary fetches must not enumerate the entire cache");
 assert.ok(b.store.get(prefix+version).delete(url("/assets/site.js")));
 const broken=await w.message("T3_STATUS");assert.equal(broken.active,true);assert.equal(broken.complete,false);assert.equal(broken.version,version);
 assert.equal((await w.get("/workspace/")).status,200);assert.equal((await w.get("/assets/site.js")).status,503);
 assert.equal(b.reads.length,before,"status and cache reads never call network");
 const offer=await w.message("T3_CHECK_UPDATE");assert.equal(offer.type,"UPDATE_STATUS");assert.equal(offer.available,true);assert.equal(offer.version,version);
 b.faults.corrupt=path=>path==="/assets/site.js";assert.equal((await install(b,w)).type,"FAILED");assert.equal((await w.message("T3_STATUS")).complete,false);assert.equal(await b.readMode(active),version);
 delete b.faults.corrupt;await ready(b,w);await assertActive(b,w,version,"one");assert.equal((await w.get("/assets/site.js")).status,200);
});
test("explicit update check detects missing bytes before any status refresh",async()=>{
 const b=browser(),w=b.worker(),version=b.version;await ready(b,w);b.store.get(prefix+version).delete(url("/assets/site.js"));
 const before=b.reads.length,result=await w.message("T3_CHECK_UPDATE");assert.equal(result.type,"UPDATE_STATUS");assert.equal(result.version,version);assert.equal(result.available,true);
 assert.equal(b.reads.length,before+1,"only the explicitly requested manifest may reach network");
});
test("model installation admission checks the live snapshot before permitting a lease",async()=>{
 const b=browser(),w=b.worker(),version=b.version;await ready(b,w);b.store.get(prefix+version).delete(url("/assets/site.js"));
 const before=b.reads.length,result=await w.message("T3_MODEL_INSTALL_BEGIN");assert.equal(result.type,"FAILED");assert.equal(result.message,"T3_MODEL_INSTALL_AUTONOMY_REQUIRED");
 assert.equal(b.reads.length,before);assert.equal(await b.readMode("/_iwxa/t3-model-install-lease"),null);
});
test("retention selects the last complete predecessor if the warm active snapshot has lost a resource",async()=>{
 const b=browser(),w=b.worker(),one=b.version;await ready(b,w);const two=b.publish("two");await ready(b,w);b.store.get(prefix+two).delete(url("/assets/site.js"));
 const three=b.publish("three");await ready(b,w);assert.deepEqual(JSON.parse(await b.readMode(receipt)),{active:three,previous:one});
 assert.ok(b.store.has(prefix+one));assert.ok(b.store.has(prefix+two),"damaged snapshot remains outside complete-snapshot cleanup");await assertActive(b,w,three,"three");
});
