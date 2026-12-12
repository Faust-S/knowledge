#!/usr/bin/env node
// Qualification witness, not a new Kernel, Store, receipt owner or public API.
// Exact accepted K036 security bundle. Original signed D1/subject facade.
// Two independent fixture IndexedDB factories; reconnect same recipient DB.
// No physical disk/Windows/age/native Human Review is simulated as actual.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {isD7CommitMode,isD7PreviewModeList} from "../src/t3/d7-protection-binding.mjs";
import {createSubjectKernelBinding} from "../src/t3/subject-access-binding.mjs";
import {createTemporaryOriginalPersonalAuthority} from "../tests/support/t3-original-personal-authority.mjs";
const root=resolve(import.meta.dirname,"..");
const artifactId="iwxa-kernel-k036-security-20261204-qualified.1";
const archive=join(root,"qualified-runtime",artifactId+".zip");
const archiveSha256="3c7dbbb0fe4d2ee4ac24d4f90b9eccf3fd069ee2b8e708791bb92c94181f07cd";
const runtimeSha256="6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75";
const hash=b=>createHash("sha256").update(b).digest("hex");
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const ws="qualification-d7-recovery",objectId="qualification-recovery-object",schema="qualification.d7.note";
const serviceId="qualification.d7.writer",readerId="qualification.d7.reader";
const origin="https://qualification.iwxa.test",version="1.0.0";
const declaration={schema_version:version,preserve_unknown:true,json_schema:{type:"object"},embedded:{}};
const passport=(id,path,writer)=>({
  service_id:id,service_version:version,base_path:path,supported_levels:["T0","T1","T2"],
  input_object_types:[schema],output_object_types:writer?[schema]:[],
  schemas:writer?{[schema]:declaration}:{},
  permissions:{
    ...(writer?{operations:["t1.commitObjectGraph"]}:{}),
    workspace:{list:true,read:true,create:writer,soft_delete:false,restore:false,purge:false},
    objects:{read:[schema],write:writer?[schema]:[],delete:[]},
    events:{read_scope:"workspace"},
    packages:{export:writer,import:writer,export_scope:"readable_objects",import_scope:"writable_objects"}
  }
});
// An explicitly configured synthetic universal Workspace passport, using
// the original validator's trusted-workspace requirements. It is used only
// in this fixture domain, never derived from a received package.
const workspaceServiceId="qualification.d7.workspace";
const workspacePassport=passport(workspaceServiceId,"/workspace/",true);
workspacePassport.permissions={...workspacePassport.permissions,
  workspace:{...workspacePassport.permissions.workspace,restore:true,purge:true},
  objects:{read:["*"],write:["*"],delete:["*"]},
  packages:{export:true,import:true,export_scope:"workspace",import_scope:"workspace"}};
const passports=[passport(serviceId,"/writer/",true),passport(readerId,"/reader/",false),workspacePassport];
const domain={config_schema_version:"1.0.0",config_version:"1.1.0",status:"active",domain_id:"qualification.iwxa.test",
  origin,local_store_name:"iwxa-local",workspace_profile:"personal",brand:{name:"Qualification"},
  runtime:{engine:"iwxa-kernel"},modules:passports.map(p=>({service_id:p.service_id,base_path:p.base_path})),
  enabled_profiles:["production"],enabled_capabilities:["T0","T1","T2"],
  handoff:{enabled:false,receive_path:"/iwxa/handoff/receive",allowed_origins:[],require_preview:true,default_expiry_seconds:3600},
  service_worker:{mode:"disabled",future_path:"/iwxa-sw.js",future_scope:"/"},
  diagnostics:{enabled:true},security:{},release:{}};
const plane={schema_version:"0.3.1",snapshot_id:"qualification-d7-recovery",resolver_id:"iwxa.test.control-plane",
  trusted_issuers:[],issuance_policies:[],services:passports.map(p=>({schema_version:"0.3.1",service_id:p.service_id,
    capability_control:"NONE",capability_ceiling:[],activation_any_of:[],operation_guards:[]}))};
const report={schema:"IWXA_D7_K036_IMPORT_RECOVERY_WITNESS/1",status:"RUNNING",
  artifactId,archiveSha256,runtimeSha256,substrate:"EXACT_RELEASED_KERNEL_NODE_FAKE_INDEXEDDB",
  physicalBrowser:false,physicalDiskRestart:false,actualAge:false,actualPrivateOwner:false,
  actualHumanReview:false,productionActivation:false,checks:[],observations:{}};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log("PASS",name);};
const same=(name,a,b)=>{assert.deepEqual(a,b,name);check(name,true);};
const reqResult=req=>new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});
const transactionDone=tx=>new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=()=>rej(tx.error??Error("IDB_ABORTED"));tx.onerror=()=>rej(tx.error);});
function exactJson(x){return JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)&&
  !(v instanceof Uint8Array)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);}
function hasExactString(value,needle){
  if(typeof value==="string")return value===needle||value.includes(needle);
  if(value instanceof ArrayBuffer||ArrayBuffer.isView(value))return false;
  if(Array.isArray(value))return value.some(v=>hasExactString(v,needle));
  return !!value&&typeof value==="object"&&Object.entries(value).some(([k,v])=>k===needle||hasExactString(v,needle));
}
// Read-only inspection of the ORIGINAL synthetic database, not an authorized
// product route. No new DB/schema/index, no mutation or inspection of user data.
async function inspectFixtureStore(needles){
  const req=indexedDB.open("iwxa-local");req.onupgradeneeded=()=>req.transaction.abort();
  const db=await reqResult(req);
  try{
    const names=Array.from(db.objectStoreNames).sort(),rows=[];
    for(const name of names){
      const tx=db.transaction(name,"readonly"),done=transactionDone(tx),store=tx.objectStore(name);
      const [keys,values]=await Promise.all([reqResult(store.getAllKeys()),reqResult(store.getAll())]);await done;
      assert.ok(keys.length<=1000&&values.length<=1000,"bounded synthetic DB");
      const exactMatches=Object.fromEntries(Object.entries(needles).map(([k,v])=>[k,
        typeof v==="string"&&v.length>0&&(hasExactString(keys,v)||hasExactString(values,v))]));
      rows.push({store:name,count:values.length,indexes:Array.from(store.indexNames).sort(),exactMatches});
    }
    return {dbVersion:db.version,stores:rows};
  }finally{db.close();}
}
function publicFacade(client){
  const operation=(name,args)=>{const [level,method]=name.split(".");return client[level][method](...args);};
  return Object.freeze({
    sessionInfo:{contract_version:client.contract_version,runtime_version:client.runtime_version,service_id:client.service_id},
    hasOperation:op=>client.granted_operations.includes(op),
    getWorkspace:(...a)=>operation("t1.getWorkspace",a),
    getObject:(...a)=>operation("t1.getObject",a),
    listObjects:(...a)=>operation("t1.listObjects",a),
    listEventsSince:(w,s)=>operation("t1.listEventsSince",[w,s??""]),
    importPreview:(...a)=>operation("t2.importPreview",a),
    importCommit:(...a)=>operation("t2.importCommit",a),
    importCancel:(...a)=>operation("t2.importCancel",a),
  });
}
const exportOptions={workspaces:[ws],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
const plan={mode:"merge",target_workspace:ws,include_workspaces:[ws],include_history:true,
  include_relations:true,include_assets:true,conflict:"fail"};
let temp;
try{
  check("exact accepted kernel ZIP",hash(readFileSync(archive))===archiveSha256);
  const members=execFileSync("unzip",["-Z1",archive],{encoding:"utf8"}).trim().split(/\r?\n/);
  const candidates=members.filter(p=>/(^|\/)_iwxa\/runtime\/0\.3\.6\/runtime\.js$/.test(p));
  same("one original runtime member",candidates.length,1);
  const bytes=execFileSync("unzip",["-p",archive,candidates[0]],{maxBuffer:16*1024*1024});
  check("exact accepted original runtime bytes",hash(bytes)===runtimeSha256);
  const current=JSON.parse(execFileSync("unzip",["-p",archive,candidates[0].replace(/runtime\/0\.3\.6\/runtime\.js$/,"current.json")],{encoding:"utf8"}));
  same("original active pointer",[current.runtime_version,current.contract_version],["0.3.6","1.3.0"]);
  temp=mkdtempSync(join(tmpdir(),"iwxa-d7-recovery-"));
  const runtimePath=join(temp,"runtime.mjs");writeFileSync(runtimePath,bytes);
  const require=createRequire(join(root,"package.json"));require("fake-indexeddb/auto");
  const {IDBFactory}=require("fake-indexeddb");
  const held=new Set();
  Object.defineProperty(globalThis.navigator,"locks",{configurable:true,value:{async request(name,opts,cb){
    if(typeof opts==="function")cb=opts;
    while(held.has(name))await new Promise(r=>setTimeout(r,0));
    held.add(name);try{return await cb({name});}finally{held.delete(name);}
  }}});
  globalThis.fetch=async u=>{
    const path=String(u);
    if(path.endsWith("/_iwxa/security/capability-control-plane.json"))return Response.json(plane);
    const p=passports.find(p=>path.endsWith("/_iwxa/services/"+p.service_id+".json"));
    return p?Response.json(p):new Response(null,{status:404});
  };
  const connect=(runtime,id=serviceId)=>runtime.connect({service_id:id,required_levels:["T1","T2"]},{domain,current,origin});
  const originalRuntimeUrl=pathToFileURL(runtimePath).href;
  globalThis.indexedDB=new IDBFactory();
  const sourceRuntime=await import(originalRuntimeUrl+"?source");
  const writer=await connect(sourceRuntime);
  same("original source runtime session",[writer.runtime_version,writer.contract_version,writer.mode],["0.3.6","1.3.0","full"]);
  await writer.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  await writer.t1.commitObjectGraph({workspace_id:ws,idempotency_key:"qualification-recovery-write",
    object:{object_id:objectId,schema_id:schema,schema_version:version,base_revision:0,data:{value:17}},
    event:{event_type:"qualification.d7.source-created",payload:{value:17}}});
  const artifact=await writer.t2.exportPackage(exportOptions);
  const archiveDigest=hash(artifact.bytes);
  check("actual original export ZIP",artifact.bytes instanceof Uint8Array&&artifact.bytes[0]===80&&artifact.bytes[1]===75&&
    hex(artifact.package_digest)&&hex(artifact.semantic_digest)&&artifact.manifest.workspaces.length===1&&artifact.manifest.workspaces[0]===ws);
  report.observations.originalExport={archiveBytes:artifact.bytes.length,archiveDigest,
    packageDigest:artifact.package_digest,semanticDigest:artifact.semantic_digest};
  // Independent recipient store; the same ID is explicitly the recipient's
  // selected workspace. No source database or source client reused.
  globalThis.indexedDB=new IDBFactory();
  const targetRuntime=await import(originalRuntimeUrl+"?recipient");
  const target=await connect(targetRuntime);
  await target.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const clock=Date.now;
  const authority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,now:clock(),clock,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  let approved=null,gateCalls=0,successfulGateCalls=0;
  const access=authority.access;
  const signed=createSubjectKernelBinding({kernel:publicFacade(target),access,clock,
    importEffectPrecondition:q=>{
      gateCalls++;
      const a=approved;approved=null;
      const ok=!!a&&q.method==="importCommit"&&q.context.workspace_id===ws&&q.context.actor_id==="person:local"&&
        q.context.grant_id==="grant:personal"&&hex(q.operationDigest)&&
        q.preview.archiveSha256===archiveDigest&&q.preview.semantic_digest===artifact.semantic_digest&&
        q.preview.preview_token===a.preview_token&&q.command.preview_token===a.preview_token&&
        q.command.package_digest===artifact.package_digest&&exactJson(q.command.plan)===exactJson(a.plan);
      if(ok)successfulGateCalls++;
      return ok;
    }});
  const readAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,now:clock(),clock,
    operations:["t1.getWorkspace","t1.getObject","t1.listObjects","t1.listEventsSince"]});
  const reader=await connect(targetRuntime,readerId);
  const snapshot=async client=>{
    const facade=createSubjectKernelBinding({kernel:publicFacade(client),access:readAuthority.access,clock});
    const objects=await facade.listObjects({workspace_id:ws,include_deleted:true});
    const events=await facade.listEventsSince(ws);
    const obj=await facade.getObject(ws,objectId);
    return {objects,events,object:obj};
  };
  check("independent original read-only recipient passport",!reader.granted_operations.includes("t2.importCommit"));
  const before=await snapshot(reader);same("independent recipient initially empty",before.objects.length,0);
  // First obtain a real signed preview, but deliberately provide no approval.
  const refused=await signed.importPreview(artifact.bytes);
  await assert.rejects(signed.importCommit({preview_token:refused.preview_token,package_digest:refused.package_digest,plan}),
    {code:"T3_D7_ORIGINAL_IMPORT_PRECONDITION_DENIED"});
  check("original signed final gate denied without review",gateCalls===1&&successfulGateCalls===0);
  same("denied write changed no original objects/events",await snapshot(reader),before);
  async function attempt(){
    const p=await signed.importPreview(artifact.bytes);
    same("actual preview digest matches original export",p.package_digest,artifact.package_digest);
    same("actual preview semantic digest matches original export",p.semantic_digest,artifact.semantic_digest);
    check("original runtime offers explicit merge",p.allowed_modes.includes("merge"));
    check("exact original preview mode list now accepted by D7",isD7PreviewModeList(p.allowed_modes));
    check("original advertised cancel is not a D7 commit mode",p.allowed_modes.includes("cancel")&&!isD7CommitMode("cancel"));
    approved={preview_token:p.preview_token,plan:structuredClone(plan)};
    const r=await signed.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,plan:structuredClone(plan)});
    check("actual original Kernel receipt",r.format==="iwxa.import.receipt"&&r.format_version==="1.0"&&
      typeof r.import_id==="string"&&r.import_id.length>0&&r.package_digest===artifact.package_digest&&
      r.semantic_digest===artifact.semantic_digest&&r.mode==="merge"&&r.conflict_policy==="fail"&&
      r.workspace_id_map?.[ws]===ws&&r.skipped_conflicts.length===0);
    return {preview:p,receipt:r};
  }
  const first=await attempt(),afterFirst=await snapshot(reader);
  same("first import actual object value",afterFirst.object.object.data,{value:17});
  same("first import actual object count",afterFirst.objects.length,1);
  const firstStore=await inspectFixtureStore({firstImportId:first.receipt.import_id,firstPreviewToken:first.preview.preview_token});
  const second=await attempt(),afterSecond=await snapshot(reader);
  const stateEqual=exactJson(afterSecond)===exactJson(afterFirst);
  same("repeat retains same actual object data",afterSecond.object.object.data,afterFirst.object.object.data);
  same("repeat retains actual object count",afterSecond.objects.length,afterFirst.objects.length);
  // Whether the original Event and complete object snapshot are identical is
  // an observation, not a condition selected to force our hypothesis.
  console.log("OBSERVED_IDENTICAL_OBJECT_EVENT_STATE",stateEqual);
  check("two original preview tokens distinct",first.preview.preview_token!==second.preview.preview_token);
  check("two original import IDs distinct",first.receipt.import_id!==second.receipt.import_id);
  same("repeat inserts no new original objects",second.receipt.applied.objects_inserted,0);
  same("repeat updates no original objects",second.receipt.applied.objects_updated,0);
  // Observe actual event accounting, which can differ in future successors.
  console.log("OBSERVED_REPEAT_APPLIED_EVENTS",second.receipt.applied.events);
  check("both writes passed original final precondition",successfulGateCalls===2&&gateCalls===3);
  // Fresh module instance and fresh original client on SAME fixture DB.
  // No copying/recreating DB contents. Not a physical process restart.
  const reopenedRuntime=await import(originalRuntimeUrl+"?reopened");
  const reopened=await connect(reopenedRuntime),reopenedReader=await connect(reopenedRuntime,readerId);
  same("fresh original runtime session reads same saved fixture data",await snapshot(reopenedReader),afterSecond);
  let staleTokenRejected=false,staleTokenCode=null;
  try{await reopened.t2.importCommit({preview_token:second.preview.preview_token,package_digest:second.preview.package_digest,plan});}
  catch(e){staleTokenRejected=true;staleTokenCode=e.code??e.name??"UNKNOWN";}
  check("old preview cannot replay after fresh original runtime session",staleTokenRejected);
  same("stale token did not alter saved fixture data",await snapshot(reopenedReader),afterSecond);
  const secondStore=await inspectFixtureStore({firstImportId:first.receipt.import_id,secondImportId:second.receipt.import_id,
    firstPreviewToken:first.preview.preview_token,secondPreviewToken:second.preview.preview_token});
  same("only original recipient database exists",(await indexedDB.databases()).map(d=>d.name),["iwxa-local"]);
  const operationNames=reopened.granted_operations.filter(x=>/import|receipt/i.test(x)).sort();
  const t2Methods=Object.getOwnPropertyNames(reopened.t2).sort();
  const receiptReadbackMethods=t2Methods.filter(k=>/receipt|readback/i.test(k));
  const receiptReadbackOperations=operationNames.filter(k=>/receipt|readback/i.test(k));
  const receiptIdsInStore=secondStore.stores.filter(s=>s.exactMatches.firstImportId||s.exactMatches.secondImportId).map(s=>s.store);
  const tokensInStore=secondStore.stores.filter(s=>s.exactMatches.firstPreviewToken||s.exactMatches.secondPreviewToken).map(s=>s.store);
  // Observe the actual signed event readback, not raw IDB as product API.
  // The IDs were generated by the fixture original Kernel. A match is not a
  // full receipt or evidence of atomicity; capture field paths without guessing.
  function eventShape(value,needle,path="$",matches=[]){
    if(typeof value==="string"){if(value.includes(needle))matches.push(path);return matches;}
    if(value&&typeof value==="object")
      for(const [key,v] of Object.entries(value))eventShape(v,needle,path+"."+key,matches);
    return matches;
  }
  const history=(await snapshot(reopenedReader)).events;
  const eventObservation=Object.fromEntries([["first",first],["second",second]].map(([name,entry])=>{
    const id=entry.receipt.import_id;
    const rows=Array.isArray(history)?history:history?.events??history?.items??[];
    const candidates=rows.filter(e=>eventShape(e,id).length);
    return [name,{matchingRows:candidates.length,events:candidates.map(e=>({
      keys:Object.keys(e).sort(),event_type:e.event_type??e.event?.event_type??null,
      payloadKeys:Object.keys(e.payload??e.event?.payload??{}).sort(),
      importIdPaths:eventShape(e,id),previewTokenPaths:eventShape(e,entry.preview.preview_token),
      packageDigestPaths:eventShape(e,entry.receipt.package_digest),
      semanticDigestPaths:eventShape(e,entry.receipt.semantic_digest),
      exactReceiptEmbedded:exactJson(e).includes(exactJson(entry.receipt))
    }))}];
  }));
  report.observations={...report.observations,signedEventReadback:eventObservation,first:{receipt:first.receipt,allowedModes:first.preview.allowed_modes,
      originalStore:firstStore},second:{receipt:second.receipt,allowedModes:second.preview.allowed_modes,originalStore:secondStore},
    originalObjectEventStateEqual:stateEqual,previewTokensDistinct:true,importIdsDistinct:true,staleTokenRejected,staleTokenCode,
    d7OriginalPreviewModesCompatible:[first.preview,second.preview].every(p=>isD7PreviewModeList(p.allowed_modes)),
    operationNames,t2Methods,receiptReadbackMethods,receiptReadbackOperations,receiptIdsInStore,tokensInStore,
    signedWriterProofs:authority.proofCount,signedReaderProofs:readAuthority.proofCount,gateCalls,successfulGateCalls,
    originalReceiptRecoveryStatus:receiptReadbackMethods.length||receiptReadbackOperations.length?
      "EXISTING_API_REQUIRES_QUALIFICATION":"EXACT_IMPORT_RECEIPT_READBACK_NOT_EXPOSED",
    fixtureRawIdbInspectionOnly:true,originalPersistedReceiptCorrelationEstablished:false};
  check("readback exercised genuine signed original D1 proofs",authority.proofCount>=6&&readAuthority.proofCount>0);
  // Transfer ordinary history through the exact original exporter/importer.
  // An earlier import event is a genuine historical statement, but is NOT
  // evidence that that import happened in the next independent recipient DB.
  // No raw Store write, forged passport, private code, or user data.
  const originalReceiptEvents=[first,second].map(({receipt})=>
    history.find(e=>e.event_type==="iwxa.import.applied"&&e.payload?.import_id===receipt.import_id));
  check("two original applied event records available before transfer",
    originalReceiptEvents.every(Boolean)&&originalReceiptEvents[0].event_id!==originalReceiptEvents[1].event_id);
  const trustedExporter=await connect(reopenedRuntime,workspaceServiceId);
  same("trusted synthetic Workspace passport negotiated original full session",trustedExporter.mode,"full");
  const transitSources=[];
  for(const [profile,client] of [["ordinary",reopened],["trusted-workspace",trustedExporter]]){
    const transit=await client.t2.exportPackage(exportOptions);
    const transitDigest=hash(transit.bytes);
    check("original history export generated a distinct valid archive, "+profile,
      transit.bytes instanceof Uint8Array&&hex(transit.package_digest)&&hex(transit.semantic_digest)&&
      transit.package_digest!==artifact.package_digest);
    transitSources.push({profile,transit,transitDigest});
  }
  const transfers=[];
  for(const {profile,transit,transitDigest} of transitSources)
  for(const includeHistory of [true,false]){
    // Completely separate recipient database; no direct state copy.
    globalThis.indexedDB=new IDBFactory();
    const rt=await import(originalRuntimeUrl+"?history-"+profile+"-"+includeHistory);
    const dst=await connect(rt,profile==="trusted-workspace"?workspaceServiceId:serviceId),dstReader=await connect(rt,readerId);
    await dst.t1.createWorkspace({workspace_id:ws,profile:"personal"});
    const empty=await snapshot(dstReader);
    check("new independent recipient before history="+includeHistory,
      empty.objects.length===0&&empty.events.every(e=>!originalReceiptEvents.some(x=>x.event_id===e.event_id)));
    const recipientAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,now:clock(),clock,
      operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
    let allowed=null,writes=0;
    const localPlan={...plan,include_history:includeHistory};
    const bound=createSubjectKernelBinding({kernel:publicFacade(dst),access:recipientAuthority.access,clock,
      importEffectPrecondition:q=>{
        const a=allowed;allowed=null;
        const ok=!!a&&q.method==="importCommit"&&q.context.workspace_id===ws&&hex(q.operationDigest)&&
          q.preview.archiveSha256===transitDigest&&q.preview.preview_token===a&&q.command.preview_token===a&&
          q.command.package_digest===transit.package_digest&&exactJson(q.command.plan)===exactJson(localPlan);
        if(ok)writes++;return ok;
      }});
    const p=await bound.importPreview(transit.bytes);allowed=p.preview_token;
    const r=await bound.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,plan:localPlan});
    check("independent recipient executed exactly one new original import, history="+includeHistory,
      writes===1&&r.mode==="merge"&&r.package_digest===transit.package_digest&&
      ![first.receipt.import_id,second.receipt.import_id].includes(r.import_id));
    const snap=await snapshot(dstReader);
    const own=snap.events.filter(e=>e.event_type==="iwxa.import.applied"&&e.payload?.import_id===r.import_id);
    check("new local import event exists, history="+includeHistory,own.length===1);
    const copied=originalReceiptEvents.map(e=>{
      const matches=snap.events.filter(x=>x.event_id===e.event_id);
      return {matches:matches.length,exact:matches.length===1&&exactJson(matches[0])===exactJson(e),
        sameService:matches.length===1&&matches[0].service_id===e.service_id,
        sameOccurredAt:matches.length===1&&matches[0].occurred_at===e.occurred_at,
        samePayload:matches.length===1&&exactJson(matches[0].payload)===exactJson(e.payload)};
    });
    // Record both possible outcomes; distinguish measured transfer behavior
    // from the expectation obtained from the original same-store source.
    transfers.push({profile,includeHistory,writes,proofs:recipientAuthority.proofCount,
      ownEvents:own.length,objectCount:snap.objects.length,copied,
      totalAppliedEvents:snap.events.filter(e=>e.event_type==="iwxa.import.applied").length});
    check("recipient object imported, history="+includeHistory,snap.objects.length===1&&snap.object.object.data.value===17);
    if(!includeHistory)check("history-disabled import did not admit earlier receipt events",copied.every(x=>x.matches===0));
  }
  report.observations.historyTransfer={sourceEvents:originalReceiptEvents.length,
    transitArchives:transitSources.map(({profile,transitDigest})=>({profile,sha256:transitDigest})),transfers,
    eventOnlyRecoveryPermitted:false,actualLocalApprovalCorrelation:false};
  report.status="PASS_SCOPED_ORIGINAL_KERNEL_RECOVERY_BOUNDARY";
}catch(e){
  report.status="FAIL";report.error={code:e.code??null,message:e.message,stack:e.stack};console.error(e);
}finally{
  if(temp)rmSync(temp,{recursive:true,force:true});
  console.log("D7_K036_RECOVERY_OBSERVATION "+JSON.stringify(report));
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+"\n");
  // A runtime module may keep browser-style handles alive in this Node fixture.
  // Flush the final machine report after cleanup, then exit this standalone
  // witness explicitly with its actual assertion status.
  await new Promise((resolve,reject)=>process.stdout.write("",err=>err?reject(err):resolve()));
  await new Promise((resolve,reject)=>process.stderr.write("",err=>err?reject(err):resolve()));
  process.exit(report.status==="PASS_SCOPED_ORIGINAL_KERNEL_RECOVERY_BOUNDARY"?0:1);
}
