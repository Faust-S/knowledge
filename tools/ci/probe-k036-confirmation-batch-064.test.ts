// Synthetic, disposable original-source integration. The issuer below is
// newly generated for this test's loopback control plane only. Nothing is
// installed in any real domain. Original handlers, verification, importer,
// authorization router, scoped facade, builder and persistence are retained.
import "fake-indexeddb/auto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import { it,expect,vi } from "vitest";
import { createServer } from "node:http";
import { generateKeyPairSync,createHash,sign } from "node:crypto";
import { writeFileSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { makeKernelTierHandlers,__resetKernelStoreForTests } from "../src/runtime/kernelHandlers";
import { CapabilityAuthorizationRouter } from "../src/capability/router";
import { ScopedWorkspaceApi } from "../src/workspace-api/ScopedWorkspaceApi";
import { LocalStore } from "../src/local-store/LocalStore";
import { STORES } from "../src/local-store/types";
import { readLastExport,writeExportPreparedBatch } from "../src/workspace-api/lifecycle";
import { PackageBuilder } from "../src/package/export/PackageBuilder";
import { buildPassportRegistry } from "./helpers/build-passport-registry";
import type { ServicePassport } from "../src/public-contract";

const ws="qualification-handler-authority",sid="qualification.handler.guard",writer="qualification.handler.writer";
const schema="qualification.handler.note",cap="qualification.handler.export",issuer="qualification.handler.issuer",key="qualification.handler.key";
const policyId="qualification.handler.policy",profile="qualification.handler.profile",instanceId="qualification-handler-instance",lineageId="qualification-handler-lineage",grantId="qualification-handler-grant";
const version="1.0.0";
const opts={workspaces:[ws],include_history:true,include_assets:true,include_relations:true,include_schemas:true};
const digest=(v:Uint8Array)=>createHash("sha256").update(v).digest("hex");
function canonical(v:any):any{
 if(Array.isArray(v))return v.map(canonical);
 if(v&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 return v;
}
function passport(service_id:string,canExport:boolean):ServicePassport{
 return {service_id,service_version:version,base_path:service_id===writer?"/writer/":"/guard/",
  supported_levels:["T0","T1","T2"],input_object_types:[schema],output_object_types:[schema],
  schemas:{[schema]:{schema_version:version,preserve_unknown:true,json_schema:{type:"object"},embedded:{}}},
  permissions:{operations:["t1.commitObjectGraph"],workspace:{list:true,read:true,create:true,soft_delete:false,restore:false,purge:false},
    objects:{read:["*"],write:["*"],delete:["*"]},events:{read_scope:"workspace"},
    packages:{export:canExport,import:true,export_scope:"workspace",import_scope:"workspace"}}};
}
const noGuard={schema_version:"0.3.1",service_id:writer,capability_control:"NONE",capability_ceiling:[],activation_any_of:[],operation_guards:[]};
const guarded={schema_version:"0.3.1",service_id:sid,capability_control:"REQUIRED",capability_ceiling:[cap],activation_any_of:[cap],
 operation_guards:[{guard_id:"qualification.handler.export.guard",operation_id:"t2.exportPackage",required_capabilities_all:[cap],required_capabilities_any:[],schema_ids:[]},{guard_id:"qualification.handler.confirm.guard",operation_id:"t2.confirmExport",required_capabilities_all:[cap],required_capabilities_any:[],schema_ids:[]}]};
const continuation={export_policy:"carry_forward_same_instance",copy_semantics:"same_logical_instance",new_context_policy:"deny_new_context",reset_policy:"deny_rebind",divergence_policy:"REJECT_DIVERGED_IMPORT_REQUIRES_RECONCILIATION"};
const errors=["CAPABILITY_DENIED","CAPABILITY_DIVERGENCE","PERMISSION_DENIED","CONFIG_INVALID","KERNEL_UNAVAILABLE","INVALID_RECORD","VERIFY_FAILED","INVALID_MANIFEST","INVALID_PLAN","PLAN_NOT_IN_PREVIEW","PREVIEW_TOKEN_INVALID","WORKSPACE_NOT_FOUND","WORKSPACE_MAP_INVALID","SCHEMA_CONFLICT","SCHEMA_INVALID","MISSING_LEVEL","INTEGRITY_FAILED","CONFLICT","PREVIEW_REQUIRED","UNSUPPORTED_FORMAT"];
type Mark={event:string;business?:boolean;security?:boolean;mode?:string};
let trace:Mark[]|null=null;
const business=[STORES.workspaces,STORES.objects,STORES.events,STORES.relations,STORES.assets];
const security=[STORES.capability_instances,STORES.capability_grants,STORES.capability_bindings,STORES.security_state,STORES.security_targets,STORES.authorization_decisions];
const mark=(event:string)=>trace?.push({event});
function instrument(onBoundary:(event:string)=>void){
 const undo:Array<()=>void>=[];
 const db=IDBDatabase.prototype,tx0=db.transaction;
 db.transaction=function(...a:Parameters<typeof tx0>){
  const tx=tx0.apply(this,a),t=trace;
  if(t){
   const stores=Array.from(tx.objectStoreNames);
   const info={business:business.every(n=>stores.includes(n)),security:security.some(n=>stores.includes(n)),mode:tx.mode};
   t.push({event:"txStart",...info});
   tx.addEventListener("complete",()=>t.push({event:"txEnd",...info}),{once:true});
   tx.addEventListener("abort",()=>t.push({event:"txAbort",...info}),{once:true});
  }
  return tx;
 };
 undo.push(()=>{db.transaction=tx0;});
 for(const [p,k,label] of [[CapabilityAuthorizationRouter.prototype,"authorizeOperation","authorize"],[CapabilityAuthorizationRouter.prototype,"portableCarrierForWorkspaces","carrier"],[ScopedWorkspaceApi.prototype,"exportPackage","scope"],[PackageBuilder.prototype,"buildPackage","build"]] as const){
  const d=Object.getOwnPropertyDescriptor(p,k);
  if(!d||typeof d.value!=="function")throw Error("missing original method "+label);
  const original=d.value;
  Object.defineProperty(p,k,{...d,value:function(this:unknown,...a:unknown[]){
   const t=trace;
   t?.push({event:label+"Start"});if(t)onBoundary(label+"Start");
   try{
    const value=original.apply(this,a);
    if(value&&typeof value.then==="function")value.then(()=>{t?.push({event:label+"End"});if(t)onBoundary(label+"End");},()=>t?.push({event:label+"Reject"}));
    else t?.push({event:label+"End"});
    return value;
   }catch(e){t?.push({event:label+"Reject"});throw e;}
  }});
  undo.push(()=>Object.defineProperty(p,k,d));
 }
 return ()=>{for(const f of undo.reverse())f();};
}
function stats(m:Mark[]){
 const pos=(f:(x:Mark)=>boolean)=>m.findIndex(f);
 const a=pos(x=>x.event==="authorizeEnd"),b=pos(x=>x.event==="scopeStart"),c=pos(x=>x.event==="txStart"&&x.business===true&&x.mode==="readonly");
 const d=pos(x=>x.event==="txEnd"&&x.business===true&&x.mode==="readonly"),e=pos(x=>x.event==="carrierStart"),f=pos(x=>x.event==="carrierEnd");
 return {authorizationCalls:m.filter(x=>x.event==="authorizeStart").length,authorizationRejected:m.filter(x=>x.event==="authorizeReject").length,
  scopedCalls:m.filter(x=>x.event==="scopeStart").length,builderCalls:m.filter(x=>x.event==="buildStart").length,
  carrierCalls:m.filter(x=>x.event==="carrierStart").length,authorizationBeforeScope:a>=0&&b>a,
  businessReadCompleted:c>=0&&d>c,carrierAfterBusiness:d>=0&&e>d&&f>e,
  businessReads:m.filter(x=>x.event==="txStart"&&x.business&&x.mode==="readonly").length,
  securityReads:m.filter(x=>x.event==="txStart"&&x.security&&x.mode==="readonly").length,
  securityWrites:m.filter(x=>x.event==="txStart"&&x.security&&x.mode==="readwrite").length};
}
function observeError(e:unknown){return {codeIndex:errors.indexOf(String((e as any)?.code??"")),errorClass:e instanceof TypeError?1:e instanceof ReferenceError?2:e instanceof Error?3:0};}
let endpointRequests=0;
const obs:any={schema:"IWXA_K036_CONFIRMATION_BATCH_IDENTITY/1",cases:[],fixtureIssuerOnly:true,originalSourceModified:false,originalAuthorityBypassed:false,fakeIndexedDB:true,nativeBrowser:false,installedProduct:false,exactBatchRecoveryImplemented:false};
function publish(){writeFileSync(join(process.env.RUNNER_TEMP!,"k036-confirmation-batch-observation.json"),JSON.stringify({...obs,endpointRequests}));}
async function setup(){
 // Each test has an isolated synthetic DB and independently configured issuer.
 Object.defineProperty(globalThis,"indexedDB",{value:new FDBFactory(),writable:true,configurable:true});
 __resetKernelStoreForTests();
 const pw=passport(writer,true),pg=passport(sid,true);
 const registry=await buildPassportRegistry([pw,pg]);
 const kp=generateKeyPairSync("ed25519");
 const raw=kp.publicKey.export({format:"der",type:"spki"}).subarray(-32).toString("base64url");
 const now=new Date(Date.now()-60000).toISOString(),expiry=new Date(Date.parse(now)+86400000).toISOString();
 const binding={mode:"workspace_lineage",subject_ref:null,organization_ref:null,context_ref:null,required_anchors:[{anchor_type:"workspace_id",anchor_id:ws}]};
 const identity={instance_id:instanceId,lineage_id:lineageId,template_id:"qualification.handler.template",instance_class:"STAFF_WORKSPACE_INSTANCE"};
 const instance={schema_version:"0.3.1",...identity,audience_service_id:sid,issuance_policy_id:policyId,profile_id:profile,binding,created_by_issuer:issuer,created_at:now};
 const validity={lifetime_mode:"FIXED_DURATION",source_duration_iso8601:"P1D",not_before:now,expires_at:expiry,renewal_policy:"NO_RENEWAL",time_assurance:"OFFLINE_BEST_EFFORT",trusted_time_policy:null};
 const claims={grant_id:grantId,grant_kind:"CAPABILITY_GRANT",issuance_reason:"INITIAL",renewal_of_grant_id:null,
  issuer:{issuer_id:issuer,key_id:key,signature_profile_id:"IWXA_CAP_ED25519_V1"},audience_service_id:sid,
  policy_id:policyId,policy_version:"1",profile_id:profile,instance:identity,binding,workspace_scope:"package_workspaces",
  capabilities:[cap],issued_at:now,validity,continuation};
 const claimHash=createHash("sha256").update(Buffer.from(JSON.stringify(canonical(claims)))).digest();
 const signature=sign(null,Buffer.concat([Buffer.from("IWXA-CAPABILITY-GRANT-V1\u0000"),claimHash]),kp.privateKey);
 const grant={schema_version:"0.3.1",signed_claims:claims,signature:{canonicalization:"IWXA_CANONICAL_JSON_V1",digest_algorithm:"SHA-256",signed_claims_digest:claimHash.toString("hex"),signature_encoding:"base64url-nopad",signature_value:signature.toString("base64url")}};
 const plane={schema_version:"0.3.1",snapshot_id:"qualification-handler-plane",resolver_id:"qualification.handler.resolver",
  trusted_issuers:[{schema_version:"0.3.1",issuer_id:issuer,key_id:key,signature_profile_id:"IWXA_CAP_ED25519_V1",
   public_key_encoding:"base64url-nopad",public_key:raw,status:"ACTIVE",valid_from:null,valid_until:null,allowed_audiences:[sid],allowed_capability_prefixes:["qualification.handler."],allowed_policy_prefixes:["qualification.handler."],resolver_id:null}],
  issuance_policies:[{schema_version:"0.3.1",policy_id:policyId,policy_version:"1",profile_id:profile,audience_service_id:sid,
   instance_class:"STAFF_WORKSPACE_INSTANCE",binding_mode:"workspace_lineage",workspace_scope:"package_workspaces",capabilities:[cap],anchor_requirements:["workspace_id"],
   continuation,lifetime:{mode:"FIXED_DURATION",duration_iso8601:"P1D",absolute_expires_at:null,renewal_policy:"NO_RENEWAL",time_assurance:"OFFLINE_BEST_EFFORT",trusted_time_policy:null}}],
  services:[noGuard,guarded]};
 let revoked=false,revokedResponses=0;
 const server=createServer((req,res)=>{
  if(req.method==="GET"&&req.url==="/_iwxa/security/capability-control-plane.json"){
   endpointRequests++;if(revoked)revokedResponses++;res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(plane));
  }else{res.writeHead(404);res.end();}
 });
 await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const origin="http://127.0.0.1:"+(server.address() as any).port;
 const handler=(p:ServicePassport)=>makeKernelTierHandlers({passport:p,granted_levels:["T1","T2"],mode:"full",origin,schemas:registry});
 return {writer:handler(pw),guard:handler(pg),freshGuard:()=>handler(pg),pw,pg,registry,instance,grant,origin,
  revoke:()=>{if(revoked)throw Error("duplicate fixture revocation");revoked=true;plane.trusted_issuers[0].status="REVOKED";plane.snapshot_id="qualification-handler-plane-revoked";},
  revokedResponses:()=>revokedResponses,close:async()=>{await new Promise<void>(r=>server.close(()=>r()));__resetKernelStoreForTests();}};
}

type Boundary="control"|"beforeCall"|"authorizeEnd"|"carrierStart"|"carrierEnd";
async function snapshot(store:LocalStore,names:string[]){
 const rows=await store.transact(names as any,"readonly",async tx=>Promise.all(names.map(name=>new Promise<unknown[]>((resolve,reject)=>{
  const r=tx.objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
 }))));
 return rows;
}

type Experiment="atomicBatch"|"distinctBatches"|"equalTimestamps";
const ids=[ws,ws+"-second"];
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function rows(a:any[],kind:string){return a.filter(x=>x.kind==="package.export."+kind&&x.service_id===writer&&ids.includes(x.workspace_id));}
for(const kind of ["atomicBatch","distinctBatches","equalTimestamps"] as Experiment[]){
 it("observe original multi-workspace confirmation identity: "+kind,async()=>{
  let f:Awaited<ReturnType<typeof setup>>|undefined,observer:LocalStore|undefined,savedPath:string|undefined;
  let stage=0;
  const r:any={kind,stage,exportValid:false,savedExactBytes:false,initialBatchComplete:false,initialCommonTimestamp:false,
   partialConfirmation:false,failedBatchRejected:false,failedBatchCode:-1,failedBatchUnchanged:false,
   deduplicatedTargetCount:false,completeConfirmation:false,priorConfirmationReused:false,repeatUnchanged:false,
   fullSecondBatch:false,sameDigestAll:false,distinctPreparationIds:false,tieFixtureApplied:false,tiedTimes:false,
   firstBatchLinks:0,secondBatchLinks:0,thirdBatchLinks:0,mixedPreparationBatches:false,
   allLinksExact:false,priorRowsPreserved:false,businessUnchanged:false,internalReadbackCurrent:0,
   preparedCount:0,confirmedCount:0,fixtureError:null};
  try{
   f=await setup();stage=1;
   // Existing original unguarded writer, with its own explicit static export
   // permission. No reuse of the guarded grant across two workspaces.
   for(const id of ids){
    await f.writer.t1.createWorkspace({workspace_id:id,profile:"test"});
    await f.writer.t1.commitObjectGraph({workspace_id:id,idempotency_key:"qualification-batch-seed",
     object:{object_id:"one",schema_id:schema,schema_version:version,base_revision:0,data:{value:1}},
     event:{event_type:"qualification.batch.seed",payload:{value:1}}});
   }
   observer=await LocalStore.connect();
   const [prior]=await snapshot(observer,[STORES.outbox]);
   const before=await snapshot(observer,business);
   const artifact=await f.writer.t2.exportPackage({...opts,workspaces:ids});
   r.exportValid=artifact.validation.ok&&artifact.manifest.format_version==="1.0"&&artifact.manifest.workspace_states.length===2;
   expect(r.exportValid).toBe(true);
   savedPath=join(process.env.RUNNER_TEMP!,"synthetic-confirmation-batch-064-"+kind+".iwxa");
   writeFileSync(savedPath,artifact.bytes);
   r.savedExactBytes=digest(readFileSync(savedPath))===digest(artifact.bytes);expect(r.savedExactBytes).toBe(true);
   const readRows=async()=> (await snapshot(observer!,[STORES.outbox]))[0] as any[];
   const initial=rows(await readRows(),"prepared");
   r.initialBatchComplete=initial.length===2&&ids.every(id=>initial.some(p=>p.workspace_id===id&&p.package_digest===artifact.package_digest));
   r.initialCommonTimestamp=initial.length===2&&initial[0].created_at===initial[1].created_at;
   expect(r.initialBatchComplete&&r.initialCommonTimestamp).toBe(true);stage=2;
   const input={package_digest:artifact.package_digest,workspace_ids:ids};
   const prepInput={service_id:writer,package_digest:artifact.package_digest,semantic_digest:artifact.semantic_digest,
    filename:artifact.filename,size:artifact.size,scope_mode:artifact.summary.scope_mode,backup_complete:true,
    workspace_states:artifact.manifest.workspace_states};
   let second:any[]=[],third:any[]=[];
   if(kind!=="equalTimestamps"){
    const partial=await f.writer.t2.confirmExport({...input,workspace_ids:[ids[0]]});
    const afterPartial=await readRows(),c=rows(afterPartial,"confirmed");
    r.partialConfirmation=partial.confirmations===1&&c.length===1&&c[0].confirms_outbox_id===initial.find(p=>p.workspace_id===ids[0]).outbox_id;
    expect(r.partialConfirmation).toBe(true);
    if(kind==="atomicBatch"){
     // One selected existing workspace is still unconfirmed. The missing
     // target must fail the entire batch before ANY new confirmation.
     try{await f.writer.t2.confirmExport({...input,workspace_ids:[ids[1],ws+"-absent"]});}
     catch(e){r.failedBatchRejected=true;r.failedBatchCode=observeError(e).codeIndex;}
     r.failedBatchUnchanged=same(afterPartial,await readRows());
     expect(r.failedBatchRejected&&r.failedBatchCode===17&&r.failedBatchUnchanged).toBe(true);
     const complete=await f.writer.t2.confirmExport({...input,workspace_ids:[ids[0],ids[1],ids[0]]});
     r.deduplicatedTargetCount=complete.confirmations===2&&complete.workspace_ids.length===2;
     const afterComplete=await readRows();
     r.priorConfirmationReused=rows(afterComplete,"confirmed").some(x=>same(x,c[0]));
     r.completeConfirmation=rows(afterComplete,"confirmed").length===2;
     await f.writer.t2.confirmExport(input);
     r.repeatUnchanged=same(afterComplete,await readRows());
     expect(r.deduplicatedTargetCount&&r.priorConfirmationReused&&r.completeConfirmation&&r.repeatUnchanged).toBe(true);
    }else{
     await new Promise(resolve=>setTimeout(resolve,25));
     // Complete second preparation of the exact same existing artifact.
     second=await writeExportPreparedBatch(observer,prepInput);
     r.fullSecondBatch=second.length===2&&second.every(p=>p.created_at>initial[0].created_at);
     const complete=await f.writer.t2.confirmExport(input);
     const afterComplete=await readRows();
     r.completeConfirmation=complete.confirmations===2&&rows(afterComplete,"confirmed").length===3;
     r.priorConfirmationReused=rows(afterComplete,"confirmed").some(x=>same(x,c[0]));
     await f.writer.t2.confirmExport(input);
     r.repeatUnchanged=same(afterComplete,await readRows());
     expect(r.fullSecondBatch&&r.completeConfirmation&&r.priorConfirmationReused&&r.repeatUnchanged).toBe(true);
    }
   }else{
    // Controlled, unique synthetic identifiers and a tied millisecond,
    // solely during the original internal preparation writer. Two complete
    // batches have opposite key ordering across the two workspace rows.
    // No modification of the original comparator, raw records or authority.
    const sequence=[1,4,3,2].map(n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"));
    const now=Date.now()+1000;
    let used=0;
    const spy=vi.spyOn(globalThis.crypto,"randomUUID").mockImplementation(()=>{
     if(used>=sequence.length)throw Error("unexpected UUID request");
     return sequence[used++] as ReturnType<Crypto["randomUUID"]>;
    });
    try{
     vi.useFakeTimers({toFake:["Date"]});
     vi.setSystemTime(new Date(now));
     second=await writeExportPreparedBatch(observer,prepInput);
     third=await writeExportPreparedBatch(observer,prepInput);
    }finally{vi.useRealTimers();spy.mockRestore();}
    r.tieFixtureApplied=used===4;
    r.fullSecondBatch=second.length===2&&third.length===2;
    r.tiedTimes=[...second,...third].every(p=>p.created_at===second[0].created_at)&&second[0].created_at>initial[0].created_at;
    expect(r.tieFixtureApplied&&r.fullSecondBatch&&r.tiedTimes).toBe(true);
    const complete=await f.writer.t2.confirmExport(input);
    const afterComplete=await readRows();
    r.completeConfirmation=complete.confirmations===2&&rows(afterComplete,"confirmed").length===2;
    await f.writer.t2.confirmExport(input);
    r.repeatUnchanged=same(afterComplete,await readRows());
    expect(r.completeConfirmation&&r.repeatUnchanged).toBe(true);
   }
   const out=await readRows(),p=rows(out,"prepared"),c=rows(out,"confirmed");
   r.preparedCount=p.length;r.confirmedCount=c.length;
   r.sameDigestAll=p.every(x=>x.package_digest===artifact.package_digest&&x.semantic_digest===artifact.semantic_digest);
   r.distinctPreparationIds=new Set(p.map(x=>x.outbox_id)).size===p.length;
   const count=(group:any[])=>c.filter(x=>group.some(y=>y.outbox_id===x.confirms_outbox_id)).length;
   r.firstBatchLinks=count(initial);r.secondBatchLinks=count(second);r.thirdBatchLinks=count(third);
   r.mixedPreparationBatches=kind==="equalTimestamps"&&r.secondBatchLinks===1&&r.thirdBatchLinks===1;
   r.allLinksExact=c.every(x=>p.some(y=>x.confirms_outbox_id===y.outbox_id&&x.workspace_id===y.workspace_id&&x.package_digest===y.package_digest&&x.semantic_digest===y.semantic_digest&&x.workspace_state_updated_at===y.workspace_state_updated_at));
   for(const id of ids){
    const w=(before[0] as any[]).find(x=>x.workspace_id===id);
    const last=await readLastExport(observer,id,writer,w.updated_at);
    if(last.backup_status==="current")r.internalReadbackCurrent++;
   }
   r.priorRowsPreserved=prior.every(x=>out.some(y=>same(x,y)))&&initial.every(x=>out.some(y=>same(x,y)));
   r.businessUnchanged=same(before,await snapshot(observer,business));
   expect(r.sameDigestAll&&r.distinctPreparationIds&&r.allLinksExact&&r.priorRowsPreserved&&r.businessUnchanged&&r.internalReadbackCurrent===2).toBe(true);
   if(kind==="atomicBatch")expect([r.preparedCount,r.confirmedCount,r.firstBatchLinks]).toEqual([2,2,2]);
   if(kind==="distinctBatches")expect([r.preparedCount,r.confirmedCount,r.firstBatchLinks,r.secondBatchLinks]).toEqual([4,3,1,2]);
   if(kind==="equalTimestamps")expect([r.preparedCount,r.confirmedCount,r.firstBatchLinks,r.secondBatchLinks,r.thirdBatchLinks,r.mixedPreparationBatches]).toEqual([6,2,0,1,1,true]);
   stage=3;
  }catch(e){r.fixtureError=observeError(e);throw e;}
  finally{observer?.close();if(savedPath)unlinkSync(savedPath);if(f)await f.close();r.stage=stage;obs.cases.push(r);publish();}
 },30000);
}
