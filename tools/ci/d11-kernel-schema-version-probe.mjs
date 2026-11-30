import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import "fake-indexeddb/auto";

const sha=b=>createHash("sha256").update(b).digest("hex");
const runtimePath=resolve(process.argv[2]),currentPath=resolve(process.argv[3]),domainPath=resolve(process.argv[4]);
assert.equal(sha(readFileSync(runtimePath)),"e1737245aba309e900203b458087ca07cb08d9ccc89901754e1122cbc9a01e78");
assert.equal(sha(readFileSync(currentPath)),"862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13");
const held=new Set();
const locks={async request(name,opts,cb){if(typeof opts==="function")cb=opts;while(held.has(name))await new Promise(r=>setTimeout(r,0));held.add(name);try{return await cb({name})}finally{held.delete(name)}}};
if(!globalThis.navigator)Object.defineProperty(globalThis,"navigator",{value:{},configurable:true});
Object.defineProperty(globalThis.navigator,"locks",{value:locks,configurable:true});
let stage="INITIAL";
const mark=x=>{stage=x;console.log("D11_KERNEL_STAGE="+x)};
const guard=setTimeout(()=>{console.log("D11_KERNEL_PROBE_TIMEOUT="+stage);process.exit(2)},150000);
async function bounded(name,fn,ms=20000){
 mark(name);
 let timer;
 try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>{const e=Error("D11_KERNEL_STEP_TIMEOUT");e.code="STEP_TIMEOUT";reject(e)},ms)})])}
 finally{clearTimeout(timer)}
}
mark("IMPORT_RUNTIME");
const runtime=await bounded("LOAD_RUNTIME",()=>import(pathToFileURL(runtimePath).href));
assert.equal(runtime.RUNTIME_VERSION,"0.3.6");assert.equal(typeof runtime.__resetKernelStoreForTests,"function");
const current=JSON.parse(readFileSync(currentPath,"utf8"));
assert.equal(current.contract_version,"1.3.0");
const subject=await import(pathToFileURL(resolve(domainPath,"model/logistics/order-stock-observation.mjs")).href);
const archive=await import(pathToFileURL(resolve(domainPath,"model/logistics/internal/observation-opening-carryover-study.mjs")).href);
const schemaId=subject.ORDER_STOCK_OBSERVATION_SCHEMA_ID,legacy=subject.ORDER_STOCK_OBSERVATION_DECLARATION,v2=archive.ARCHIVE_OBSERVATION_DECLARATION;
assert.equal(legacy.schema_version,"1.0.0");assert.equal(v2.schema_version,"2.0.0");
const ws="d11-version-witness",id=n=>"d11:obs:00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const start="2026-11-01T06:00:00.000Z",end="2026-11-30T18:00:00.000Z";
const input={subjectId:"schema-version-witness",systemId:"distribution",revision:"r1",openingAt:start,asOfAt:end,asOfDay:"2026-11-30",
 basis:{revision:"r1",openingAt:start,throughAt:end,openingRef:"opening register",ordersRef:"order register",movementsRef:"movement register",ordersComplete:true,movementsComplete:true},
 nodes:[{id:"warehouse",kind:"warehouse"}],products:[{id:"A",unit:"box"}],parties:[],
 openingStock:[{nodeId:"warehouse",skuId:"A",unit:"box",at:start,onHandUnits:14,otherCommittedUnits:0,sourceRef:"opening register"}],
 orders:[],movements:[{id:"receipt",sequence:1,at:"2026-11-30T08:00:00.000Z",kind:"receipt",nodeId:"warehouse",skuId:"A",unit:"box",units:6,sourceRef:"receipt document"}],physicalCounts:[]};
mark("PREPARE_SUBJECT");
const before={workspace_id:ws,object_id:id(1),revision:1,schema_id:schemaId,schema_version:"1.0.0",document:subject.prepareOrderStockObservation("Original stock",input).document};
const after=archive.prepareVersionedArchiveOpening(before,id(2),before.object_id);
assert.equal(after.schema_version,"2.0.0");
const services=["ru.iwxa.d11version.legacy","ru.iwxa.d11version.archive"];
const paths=["/legacy/","/archive/"];
const origin="https://example.invalid";
const makePassport=(i,declaration)=>({service_id:services[i],service_version:"1.0.0",base_path:paths[i],supported_levels:["T0","T1","T2"],input_object_types:[schemaId],output_object_types:[schemaId],schemas:{[schemaId]:declaration},permissions:{workspace:{list:true,read:true,create:true,soft_delete:true,restore:false,purge:true},objects:{read:[schemaId],write:[schemaId],delete:[schemaId]},events:{read_scope:"workspace"},packages:{export:true,import:true,export_scope:"readable_objects",import_scope:"writable_objects"}}});
let passports=[];
const capability={schema_version:"0.3.1",snapshot_id:"d11-version-witness",resolver_id:"iwxa.test.control-plane",trusted_issuers:[],issuance_policies:[],services:services.map(service_id=>({schema_version:"0.3.1",service_id,capability_control:"NONE",capability_ceiling:[],activation_any_of:[],operation_guards:[]}))};
globalThis.fetch=async url=>{
 const u=String(url);
 const json=v=>new Response(JSON.stringify(v),{status:200,headers:{"content-type":"application/json"}});
 if(u.endsWith("/_iwxa/security/capability-control-plane.json"))return json(capability);
 const p=passports.find(p=>u.endsWith("/_iwxa/services/"+p.service_id+".json"));
 return p?json(p):new Response(null,{status:404});
};
const config=()=>({config_schema_version:"1.0.0",config_version:"1.1.0",status:"active",domain_id:"example.invalid",origin,local_store_name:"iwxa-local",workspace_profile:"personal",brand:{name:"Schema version witness"},runtime:{engine:"iwxa-kernel"},modules:passports.map(p=>({service_id:p.service_id,base_path:p.base_path})),enabled_profiles:["production"],enabled_capabilities:["T0","T1","T2"],handoff:{enabled:false,receive_path:"/iwxa/handoff/receive",allowed_origins:[],require_preview:true,default_expiry_seconds:3600},service_worker:{mode:"disabled",future_path:"/iwxa-sw.js",future_scope:"/"},diagnostics:{enabled:true},security:{},release:{}});
async function connect(label="CONNECT"){const c=await bounded(label,()=>runtime.connect({service_id:passports[0].service_id},{domain:config(),current,origin}));assert.equal(c.mode,"full");return c}
function fresh(){globalThis.indexedDB=new FDBFactory();runtime.__resetKernelStoreForTests()}
function code(e){const c=String(e?.code??"");return /^[A-Z][A-Z0-9_]{1,60}$/.test(c)?c:"ERROR"}
async function outcome(fn){try{return {status:"ACCEPTED",value:await fn()}}catch(e){return {status:"REJECTED_"+code(e)}}}
const report=(key,r)=>console.log("D11_KERNEL_"+key+"="+r.status);
async function create(c,label="CREATE"){await bounded(label,()=>c.t1.createWorkspace({workspace_id:ws,profile:"personal",capabilities:[]}))}
const put=(c,r)=>bounded(r.schema_version==="1.0.0"?"PUT_V1":"PUT_V2",()=>c.t1.putObject({workspace_id:ws,object_id:r.object_id,schema_id:r.schema_id,schema_version:r.schema_version,data:r.document,base_revision:0,event:{event_type:"d11.version.witness",payload:{object_id:r.object_id}}}));
const get=(c,r)=>bounded(r.schema_version==="1.0.0"?"GET_V1":"GET_V2",()=>c.t1.getObject(ws,r.object_id));
const read=(c,r)=>async(w,o)=>{const x=await c.t1.getObject(w,o);return x?{...x.object,document:x.object.data}:null};
function exact(x,r){assert.equal(x.object.schema_version,r.schema_version);assert.equal(x.object.revision,1);assert.deepEqual(x.object.data,r.document)}
async function exchange(c,records){
 const artifact=await bounded("EXPORT_PACKAGE",()=>c.t2.exportPackage({workspaces:[ws]}));
 assert.ok(artifact.bytes instanceof Uint8Array&&artifact.bytes.byteLength>0);
 fresh();const recipient=await connect("RECIPIENT_CONNECT");assert.deepEqual(await bounded("RECIPIENT_EMPTY",()=>recipient.t1.listWorkspaces()),[]);
 const p=await bounded("IMPORT_PREVIEW",()=>recipient.t2.importPreview(artifact.bytes));
 const receipt=await bounded("IMPORT_COMMIT",()=>recipient.t2.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,plan:{mode:"full"}}));
 assert.equal(receipt.applied.objects_inserted,records.length);
 for(const r of records)exact(await get(recipient,r),r);
 if(records.length===2){const a=await archive.verifyVersionedArchiveObservation({workspaceId:ws,headObjectId:after.object_id},read(recipient,after));assert.equal(a.archiveLinks,1);assert.equal(a.archiveReady,false)}
 return {records:records.length};
}
fresh();passports=[makePassport(0,legacy)];const a=await connect();await create(a);await put(a,before);exact(await get(a,before),before);
console.log("D11_KERNEL_LEGACY_CONTROL=PASS");
const wrong=await outcome(()=>put(a,after));report("V2_UNDECLARED",wrong);
if(wrong.status==="ACCEPTED")throw Error("D11_UNDECLARED_SCHEMA_ACCEPTED");
const legacyExport=await outcome(()=>exchange(a,[before]));report("LEGACY_EXCHANGE",legacyExport);
// Exchange failure is a recorded independent outcome, not a reason to omit
// the registry probe. A failed control cannot support compatibility claims.
// Test an upgrade in the same store. This is a disposable fixture, not a
// change of any deployed passport or migration of an owner's data.
fresh();passports=[makePassport(0,legacy)];const prior=await connect();await create(prior);await put(prior,before);
passports=[makePassport(0,v2)];
const upgraded=await outcome(()=>connect("SINGLE_UPGRADE_CONNECT"));report("SINGLE_UPGRADE_CONNECT",upgraded);
if(upgraded.status==="ACCEPTED"){
 const c=upgraded.value;
 const old=await outcome(async()=>exact(await get(c,before),before));report("SINGLE_UPGRADE_LEGACY_READ",old);
 const nw=await outcome(async()=>{await put(c,after);exact(await get(c,after),after)});report("SINGLE_UPGRADE_V2_WRITE",nw);
 if(nw.status==="ACCEPTED"&&old.status==="ACCEPTED"){
  const e=await outcome(()=>exchange(c,[before,after]));report("SINGLE_UPGRADE_MIXED_EXCHANGE",e);
 }else console.log("D11_KERNEL_SINGLE_UPGRADE_MIXED_EXCHANGE=NOT_RUN");
}
// Probe the domain-wide registry with two declarations of the same id.
// Both passports are isolated test fixtures, NOT proposed new services.
fresh();passports=[makePassport(0,legacy),makePassport(1,v2)];
const dual=await outcome(()=>connect("DUAL_DECLARATION_CONNECT"));report("DUAL_DECLARATION_CONNECT",dual);
if(dual.status==="ACCEPTED"){
 const c=dual.value;await create(c);
 const l=await outcome(async()=>{await put(c,before);exact(await get(c,before),before)});report("DUAL_LEGACY_WRITE",l);
 const n=await outcome(async()=>{await put(c,after);exact(await get(c,after),after)});report("DUAL_V2_WRITE",n);
 if(l.status==="ACCEPTED"&&n.status==="ACCEPTED"){
  const e=await outcome(()=>exchange(c,[before,after]));report("DUAL_MIXED_EXCHANGE",e);
 }else console.log("D11_KERNEL_DUAL_MIXED_EXCHANGE=NOT_RUN");
}else console.log("D11_KERNEL_DUAL_MIXED_EXCHANGE=NOT_RUN");
console.log("D11_KERNEL_SCHEMA_VERSION_PROBE=COMPLETE");
clearTimeout(guard);
process.exit(legacyExport.status==="ACCEPTED"?0:1);
