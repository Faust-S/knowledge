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
const originalExchange=await import(pathToFileURL(resolve(process.argv[6],"packages/t3-core/src/modules/exchange/features/state/import-machine.ts")).href);
const {INITIAL_PLAN,validateImportScope,validateRestorationReceipt,toKernelImportPlan}=originalExchange;
assert.equal(typeof validateImportScope,"function");assert.equal(typeof validateRestorationReceipt,"function");
const planFor=p=>({...INITIAL_PLAN,mode:"full",include_workspaces:p.preview.workspaces.map(w=>w.workspace_id)});
const siteRoot=resolve(process.argv[5]),site=resolve(siteRoot,"runtime/t2-config");
const operations=resolve(siteRoot,"runtime/d11-module/operations");
const canonical=resolve(domainPath,"model/logistics/internal/observation-opening-carryover-study.mjs"),mirror=resolve(operations,"internal/observation-opening-carryover-study.mjs");
assert.equal(sha(readFileSync(canonical)),sha(readFileSync(mirror)));
const port=await import(pathToFileURL(resolve(operations,"observation-port.mjs")).href);
assert.equal(typeof port.loadOrderStockObservation,"function");
assert.equal(port.D11_OBSERVATION_EVENT,"d11.order-stock.observed");
const readConfig=p=>JSON.parse(readFileSync(resolve(site,p),"utf8"));
const originalDomain=readConfig("domain.json"),workspace=readConfig("d11-workspace-passport.json"),auditor=readConfig("d11-read-only-auditor.json"),capability=readConfig("security/capability-control-plane.json");
const origin=originalDomain.origin,services=[workspace.service_id,auditor.service_id];
assert.deepEqual(originalDomain.modules.map(m=>m.service_id),services);
assert.deepEqual(workspace.schemas[schemaId],legacy);
assert.equal(Object.keys(auditor.schemas).length,0);
const original=[workspace,auditor],snapshot=JSON.stringify(original);
let passports=structuredClone(original);
function candidate(mode){
 const p=structuredClone(original);
 const readDeclaration=mode.endsWith("-input");if(readDeclaration)mode=mode.slice(0,-6);
 if(mode==="compatibility-in-auditor")p[1].schemas[schemaId]=v2;
 else if(mode==="legacy-in-auditor"){p[0].schemas[schemaId]=v2;p[1].schemas[schemaId]=legacy}
 else if(mode!=="original")throw Error("D11_UNKNOWN_PROBE_MODE");
 if(readDeclaration)p[1].input_object_types=[schemaId];
 for(let i=0;i<p.length;i++){
  assert.deepEqual(p[i].permissions,original[i].permissions);
  assert.deepEqual(p[i].input_object_types,i===1&&readDeclaration?[schemaId]:original[i].input_object_types);
  assert.deepEqual(p[i].output_object_types,original[i].output_object_types);
  assert.equal(p[i].service_id,original[i].service_id);assert.equal(p[i].base_path,original[i].base_path);
 }
 for(const [key,value] of Object.entries(workspace.schemas))if(key!==schemaId)assert.deepEqual(p[0].schemas[key],value);
 assert.equal(JSON.stringify(original),snapshot);
 return p;
}
globalThis.fetch=async url=>{
 const u=String(url),json=v=>new Response(JSON.stringify(v),{status:200,headers:{"content-type":"application/json"}});
 if(u.endsWith("/_iwxa/security/capability-control-plane.json"))return json(capability);
 const p=passports.find(p=>u.endsWith("/_iwxa/services/"+p.service_id+".json"));
 return p?json(p):new Response(null,{status:404});
};
const config=()=>structuredClone(originalDomain);
async function connect(label="CONNECT",service=services[0]){const c=await bounded(label,()=>runtime.connect({service_id:service},{domain:config(),current,origin}));assert.equal(c.mode,"full");return c}
function fresh(){globalThis.indexedDB=new FDBFactory();runtime.__resetKernelStoreForTests()}
function code(e){const c=String(e?.code??"");return /^[A-Z][A-Z0-9_]{1,60}$/.test(c)?c:"ERROR"}
function passportCause(e){
 const patterns=[["SCHEMA_TYPES",/(?:input_object_types|output_object_types|object.types|undeclared.*type|not.*declared.*(?:input|output))/i],["SCHEMA_DECLARATION",/(?:schema declaration|schemas\b|schema_id)/i],["VERSION_CONFLICT",/(?:conflict|duplicate|same schema)/i],["BASE_PATH",/base.path/i],["PERMISSIONS",/permission|not allowed/i],["VALIDATION",/invalid|validation|ajv/i]];
 const messages=[];
 for(let n=0;e&&n<4;n++,e=e.cause){if(typeof e.message==="string")messages.push(e.message)}
 return patterns.filter(([,p])=>messages.some(m=>p.test(m))).map(([k])=>k).join("_")||"OTHER";
}
async function outcome(fn){try{return {status:"ACCEPTED",value:await fn()}}catch(e){if(code(e)==="PASSPORT_INVALID")console.log("D11_KERNEL_PASSPORT_REFUSAL="+passportCause(e));return {status:"REJECTED_"+code(e)}}}
const report=(key,r)=>console.log("D11_KERNEL_"+key+"="+r.status);
async function create(c,label="CREATE"){await bounded(label,()=>c.t1.createWorkspace({workspace_id:ws,profile:"organization",capabilities:[]}))}
function payload(r){
 const d=r.document,i=d.input,link=d.archive??i.correctionContinuation??i.periodContinuation??i.returnContinuation;
 return {object_id:r.object_id,subject_id:i.subjectId,system_id:i.systemId,source_revision:i.revision,as_of_at:i.asOfAt,basis_assertion:d.basisAssertion,...(link?{previous_observation_id:link.objectId}:{}),...(d.archive?{schema_version:"2.0.0",archive_root_id:d.archive.rootObjectId,archive_segment_opening_id:d.archive.segmentOpeningObjectId}:{})};
}
const put=(c,r)=>bounded(r.schema_version==="1.0.0"?"PUT_V1":"PUT_V2",()=>c.t1.putObject({workspace_id:ws,object_id:r.object_id,schema_id:r.schema_id,schema_version:r.schema_version,data:r.document,base_revision:0,event:{event_type:port.D11_OBSERVATION_EVENT,payload:payload(r)}}));
const get=(c,r)=>bounded(r.schema_version==="1.0.0"?"GET_V1":"GET_V2",()=>c.t1.getObject(ws,r.object_id));
const read=(c,r)=>async(w,o)=>{const x=await c.t1.getObject(w,o);return x?{...x.object,document:x.object.data}:null};
function exact(x,r){assert.equal(x.object.schema_version,r.schema_version);assert.equal(x.object.revision,1);assert.deepEqual(x.object.data,r.document)}
async function exportRecords(c,n){
 const artifact=await bounded("EXPORT_PACKAGE",()=>c.t2.exportPackage({workspaces:[ws]}));
 assert.ok(artifact.bytes instanceof Uint8Array&&artifact.bytes.byteLength>0);
 return artifact;
}
async function restore(artifact,records){
 fresh();const c=await connect("RECIPIENT_CONNECT");assert.deepEqual(await bounded("RECIPIENT_EMPTY",()=>c.t1.listWorkspaces()),[]);
 const p=await bounded("IMPORT_PREVIEW",()=>c.t2.importPreview(artifact.bytes));
 const plan=planFor(p),scopeIssues=validateImportScope(p.preview,plan);
 assert.equal(scopeIssues.length,0,"D11_COMPATIBLE_EXCHANGE_SCOPE");
 const receipt=await bounded("IMPORT_COMMIT",()=>c.t2.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,plan:toKernelImportPlan(plan)}));
 assert.equal(validateRestorationReceipt(p.preview,plan,receipt).length,0,"D11_COMPATIBLE_EXCHANGE_RECEIPT");
 assert.equal(receipt.applied.objects_inserted,records.length);
 console.log("D11_KERNEL_COMPATIBLE_ORIGINAL_EXCHANGE=PASS");
 for(const r of records)exact(await get(c,r),r);
 return c;
}
async function inspectLegacyReceiver(artifact,tag){
 fresh();const c=await connect("LEGACY_RECIPIENT_CONNECT");
 assert.deepEqual(await bounded("LEGACY_RECIPIENT_EMPTY",()=>c.t1.listWorkspaces()),[]);
 const pp=await outcome(()=>bounded("LEGACY_IMPORT_PREVIEW",()=>c.t2.importPreview(artifact.bytes)));
 report(tag+"_LEGACY_PREVIEW",pp);
 if(pp.status!=="ACCEPTED")return;
 const p=pp.value,full=Array.isArray(p.allowed_modes)&&p.allowed_modes.includes("full");
 console.log("D11_KERNEL_"+tag+"_LEGACY_FULL_OFFERED="+(full?"YES":"NO"));
 console.log("D11_KERNEL_"+tag+"_LEGACY_PREVIEW_OBJECTS="+Number(p.preview?.totals?.objects??-1));
 const plan=planFor(p),scopeIssues=validateImportScope(p.preview,plan);
 console.log("D11_KERNEL_"+tag+"_LEGACY_ORIGINAL_EXCHANGE="+(scopeIssues.length?"BLOCKED":"ALLOWED"));
 console.log("D11_KERNEL_"+tag+"_LEGACY_SCOPE_ISSUES="+scopeIssues.length);
 console.log("D11_KERNEL_"+tag+"_LEGACY_UNSUPPORTED="+(p.preview.unsupported??[]).filter(x=>x.kind!=="extension_field").length);
 // Deliberately probe the lower layer on disposable data even if the
 // original Exchange UI would refuse. Never use this path for user import.
 const applied=full?await outcome(()=>bounded("LEGACY_IMPORT_COMMIT",()=>c.t2.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,plan:toKernelImportPlan(plan)}))):{status:"NOT_RUN"};
 report(tag+"_LEGACY_COMMIT",applied);
 if(applied.status==="ACCEPTED"){
  const receipt=applied.value;
  console.log("D11_KERNEL_"+tag+"_LEGACY_INSERTED="+Number(receipt.applied?.objects_inserted??-1));
  console.log("D11_KERNEL_"+tag+"_LEGACY_RECEIPT_ISSUES="+validateRestorationReceipt(p.preview,plan,receipt).length);
 }
 const inventory=await bounded("LEGACY_RECIPIENT_INVENTORY",()=>c.t1.listWorkspaces());
 const present=inventory.some(r=>r.workspace_id===ws);
 console.log("D11_KERNEL_"+tag+"_LEGACY_WORKSPACE="+(present?"PRESENT":"ABSENT"));
 if(!present)return;
 const l=await outcome(()=>get(c,before)),n=await outcome(()=>get(c,after));
 const old=l.status==="ACCEPTED"&&!!l.value,newer=n.status==="ACCEPTED"&&!!n.value;
 if(old)exact(l.value,before);if(newer)exact(n.value,after);
 console.log("D11_KERNEL_"+tag+"_LEGACY_OBJECTS="+(old?"V1_PRESENT":"V1_ABSENT")+"_"+(newer?"V2_PRESENT":"V2_ABSENT"));
 if(old&&newer){
  const chain=await outcome(()=>verifyArchive(c));report(tag+"_LEGACY_CHAIN",chain);
 }
}
async function verifyArchive(c,tag){
 const selectedWorkspace=await bounded("HOST_GET_WORKSPACE",()=>c.t1.getWorkspace(ws));
 assert.equal(selectedWorkspace.workspace_id,ws);assert.equal(selectedWorkspace.profile,"organization");
 let reads=[],eventsRead=0;
 const ctx={kernel:{
  hasOperation:op=>["t1.getWorkspace","t1.getObject","t1.listEventsSince"].includes(op),
  getObject:async(w,o)=>{assert.equal(w,ws);reads.push(o);return bounded("HOST_GET_OBJECT",()=>c.t1.getObject(w,o))},
  listEventsSince:async(w)=>{assert.equal(w,ws);eventsRead++;return bounded("HOST_GET_EVENTS",()=>c.t1.listEventsSince(w,""))}
 },currentWorkspace:{get:()=>selectedWorkspace}};
 const scope=async(_ctx,w,mode)=>{
  assert.equal(w,ws);assert.equal(mode,"read");
  const native=await bounded("HOST_SCOPE_READ",()=>c.t1.getWorkspace(w));
  assert.equal(native.workspace_id,w);assert.equal(native.profile,"organization");return w;
 };
 const request={workspace_id:ws,object_id:after.object_id,archive_view:{mode:"read"}};
 const r=await bounded("HOST_ARCHIVE_READ",()=>port.loadOrderStockObservation(ctx,request,scope));
 assert.equal(r.status,"verified-read-only");assert.equal(r.archiveReady,false);assert.equal(r.execution,"not-authorized");
 assert.equal(Object.hasOwn(r,"document"),false);assert.deepEqual(r.selected.document,after.document);
 assert.equal(r.selected.schema_version,"2.0.0");assert.equal(r.head.objectId,after.object_id);
 assert.deepEqual(r.historyTrail.map(x=>[x.objectId,x.relation,x.schemaVersion]),[[before.object_id,"archive","1.0.0"]]);
 assert.deepEqual(r.eventEvidence.map(x=>x.objectId),[after.object_id,before.object_id]);
 assert.equal(new Set(r.eventEvidence.map(x=>x.eventId)).size,2);
 assert.deepEqual(reads,[after.object_id,before.object_id]);assert.equal(eventsRead,1);
 console.log("D11_KERNEL_"+tag+"_ARCHIVE_HEAD_AND_EVENTS=PASS");
 reads=[];eventsRead=0;
 const old=await bounded("HOST_ARCHIVE_PRIOR",()=>port.loadOrderStockObservation(ctx,{...request,archive_view:{mode:"read",selected_object_id:before.object_id}},scope));
 assert.deepEqual(old.selected.document,before.document);assert.equal(old.selected.schema_version,"1.0.0");assert.equal(old.head.objectId,after.object_id);
 assert.deepEqual(reads,[after.object_id,before.object_id]);assert.equal(eventsRead,1);
 console.log("D11_KERNEL_"+tag+"_ARCHIVE_PRIOR_ORIGINAL=PASS");
 const plain=await outcome(()=>port.loadOrderStockObservation(ctx,{workspace_id:ws,object_id:after.object_id},scope));
 assert.notEqual(plain.status,"ACCEPTED","D11_ARCHIVE_PLAIN_WORKING_LOAD");
 console.log("D11_KERNEL_"+tag+"_LEGACY_WORKING_LOAD_DENIED=PASS");
}
passports=candidate("original");fresh();
const originalClient=await connect("ORIGINAL_CONNECT");await create(originalClient);await put(originalClient,before);exact(await get(originalClient,before),before);
const legacyPackage=await exportRecords(originalClient,1);
console.log("D11_KERNEL_ORIGINAL_PASSPORT_CONTROL=PASS");
const outcomes=[];
for(const mode of ["legacy-in-auditor-input"]){
 const tag=(mode.startsWith("compatibility")?"AUDITOR_V2":"AUDITOR_V1")+(mode.endsWith("-input")?"_READ_DECLARATION":"");
 passports=candidate(mode);
 const result=await outcome(async()=>{
  const c=await restore(legacyPackage,[before]);await put(c,after);exact(await get(c,after),after);
  const readonly=await connect("AUDITOR_CONNECT",services[1]);
  exact(await get(readonly,before),before);exact(await get(readonly,after),after);
  const denied=await outcome(()=>put(readonly,{...after,object_id:id(3)}));
  assert.notEqual(denied.status,"ACCEPTED","D11_AUDITOR_WRITE_ACCEPTED");
  report(tag+"_AUDITOR_WRITE",denied);
  assert.equal(await get(c,{object_id:id(3),schema_version:"2.0.0"}),null);
  await verifyArchive(c,"LIVE");
  const mixed=await exportRecords(c,2),restored=await restore(mixed,[before,after]);await verifyArchive(restored,"IMPORTED");
  console.log("D11_KERNEL_"+tag+"_MIXED_EXCHANGE=PASS");
  // Confirm what an original 1.0.0-only receiver actually does. If it
  // accepts a package with v2 embedded, the subject reader must still
  // distinguish unsupported v2 records; do not mistake that for support.
  // The incompatible receiver scope guard was separately qualified in 46453397608.
  // This run concerns the exact compatible Host read path only.
  return true;
 });
 report(tag,result);outcomes.push(result.status);
}
assert.equal(JSON.stringify(original),snapshot);
console.log("D11_KERNEL_EXISTING_PASSPORTS_PROBE=COMPLETE");
clearTimeout(guard);
process.exit(outcomes.length===1&&outcomes.every(x=>x==="ACCEPTED")?0:1);
