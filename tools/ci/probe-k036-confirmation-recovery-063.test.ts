// Synthetic, disposable original-source integration. The issuer below is
// newly generated for this test's loopback control plane only. Nothing is
// installed in any real domain. Original handlers, verification, importer,
// authorization router, scoped facade, builder and persistence are retained.
import "fake-indexeddb/auto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import { it,expect } from "vitest";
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
const obs:any={schema:"IWXA_K036_CONFIRMATION_RECOVERY/1",cases:[],fixtureIssuerOnly:true,originalSourceModified:false,originalAuthorityBypassed:false,fakeIndexedDB:true,nativeBrowser:false,installedProduct:false,publicExactReceiptReadImplemented:false};
function publish(){writeFileSync(join(process.env.RUNNER_TEMP!,"k036-confirmation-recovery-observation.json"),JSON.stringify({...obs,endpointRequests}));}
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
async function prepare(f:Awaited<ReturnType<typeof setup>>){
 const source=await LocalStore.connect({factory:new FDBFactory() as unknown as IDBFactory});
 try{
  const api=ScopedWorkspaceApi.forService(source,f.pw,f.origin,f.registry);
  await api.createWorkspace({workspace_id:ws,profile:"test"});
  await api.putObject({workspace_id:ws,object_id:"one",schema_id:schema,schema_version:version,data:{value:1},event:{event_type:"qualification.handler.seed",payload:{value:1}}});
  const builder=new PackageBuilder({store:source,schemas:f.registry,capabilityCarrierProvider:async()=>({instance:f.instance,grant:f.grant})} as any);
  const bootstrap=await builder.buildPackage({...opts,scope:{mode:"workspace"}});
  expect(bootstrap.manifest.format_version).toBe("1.1");
  expect(bootstrap.validation.ok).toBe(true);
  await f.writer.t1.createWorkspace({workspace_id:ws,profile:"test"});
  const p=await f.guard.t2.importPreview(bootstrap.bytes);
  const receipt=await f.guard.t2.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,
    plan:{mode:"merge",target_workspace:ws,include_workspaces:[ws],include_history:true,include_assets:true,include_relations:true,conflict:"fail"}});
  expect(!!receipt.import_id).toBe(true);
  const view=await f.guard.authorization.forWorkspace(ws);
  expect(view.decision).toBe("ACTIVE");
  expect(view.instance_id).toBe(instanceId);expect(view.lineage_id).toBe(lineageId);expect(view.grant_id).toBe(grantId);
  expect(await f.guard.authorization.hasCapability(ws,cap)).toBe(true);
  return bootstrap;
 }finally{source.close();}
}


type Experiment="lostAckRepeat"|"lostAckRevoked"|"repeatedPreparation";
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,25));
function same(a:unknown,b:unknown){return JSON.stringify(a)===JSON.stringify(b);}
function rows(a:any[],kind:string){return a.filter(x=>x.kind==="package.export."+kind&&x.service_id===sid&&x.workspace_id===ws);}
for(const kind of ["lostAckRepeat","lostAckRevoked","repeatedPreparation"] as Experiment[]){
 it("observe original confirmation identity and recovery: "+kind,async()=>{
  let f:Awaited<ReturnType<typeof setup>>|undefined,observer:LocalStore|undefined,savedPath:string|undefined;
  let stage=0;
  const result:any={kind,stage,baselineActive:false,savedExactBytes:false,originalConfirmed:false,simulatedAckLoss:false,
   reopenedSameStore:false,originalPreparedExact:false,originalConfirmationLinked:false,originalTimestampMatchesRow:false,
   internalReadbackMatches:false,originalAuthorityActiveAfterReopen:false,explicitControlledRepeat:false,repeatReturned:false,
   repeatTimestampChanged:false,repeatTimestampMatchesOriginalRow:false,repeatReusesSameRow:false,
   repeatDenied:false,repeatDeniedCode:-1,revokedAuthorityDenied:false,rowsUnchangedAfterDenied:false,
   repeatedOriginalPreparation:false,secondPreparationSameDigest:false,secondPreparationDistinctId:false,
   secondPreparationLater:false,priorConfirmationStillSelectedBeforeRepeat:false,secondConfirmationNewLink:false,
   bothOriginalConfirmationsPreserved:false,preparedCount:0,confirmedCount:0,backupStatus:-1,
   businessUnchanged:false,priorOutboxPreserved:false,fixtureError:null};
  try{
   f=await setup();stage=1;await prepare(f);result.baselineActive=true;stage=2;
   observer=await LocalStore.connect();
   const [prior]=await snapshot(observer,[STORES.outbox]);
   const before=await snapshot(observer,business);
   const state=(before[0] as any[]).find(x=>x.workspace_id===ws);expect(state).toBeDefined();
   const original=await f.guard.t2.exportPackage(opts);
   expect(original.validation.ok&&original.manifest.format_version==="1.1").toBe(true);
   savedPath=join(process.env.RUNNER_TEMP!,"synthetic-confirmation-063-"+kind+".iwxa");
   writeFileSync(savedPath,original.bytes);result.savedExactBytes=digest(readFileSync(savedPath))===digest(original.bytes);
   expect(result.savedExactBytes).toBe(true);
   const [afterPrepare]=await snapshot(observer,[STORES.outbox]);
   const pp=rows(afterPrepare as any[],"prepared");expect(pp).toHaveLength(1);
   const p=pp[0];
   result.originalPreparedExact=p.package_digest===original.package_digest&&p.workspace_state_updated_at===original.manifest.workspace_states[0].updated_at;
   const input={package_digest:original.package_digest,workspace_ids:[ws]};
   // The observer retains the real return only for comparison; the modeled
   // caller does not receive it. No retry or receipt access is granted by loss.
   const hiddenAck=await f.guard.t2.confirmExport(input);
   result.originalConfirmed=hiddenAck.confirmations===1;
   result.simulatedAckLoss=true;
   const [afterFirst]=await snapshot(observer,[STORES.outbox]);
   const first=rows(afterFirst as any[],"confirmed");expect(first).toHaveLength(1);
   const c=first[0];
   result.originalConfirmationLinked=c.confirms_outbox_id===p.outbox_id&&c.package_digest===p.package_digest;
   result.originalTimestampMatchesRow=hiddenAck.confirmed_at===c.created_at;
   expect(result.originalPreparedExact&&result.originalConfirmed&&result.originalConfirmationLinked&&result.originalTimestampMatchesRow).toBe(true);
   // A fresh handle, NOT a new physical process. No raw metadata is returned
   // by a public endpoint; this is a trusted test observer inside Kernel.
   observer.close();observer=undefined;__resetKernelStoreForTests();
   observer=await LocalStore.connect();
   const [afterReopen]=await snapshot(observer,[STORES.outbox]);
   result.reopenedSameStore=same(afterFirst,afterReopen);
   const read=()=>readLastExport(observer!,ws,sid,state.updated_at);
   const recovered=await read();
   result.internalReadbackMatches=recovered.prepared?.outbox_id===p.outbox_id&&recovered.confirmed?.outbox_id===c.outbox_id&&recovered.confirmed?.at===c.created_at&&recovered.confirmed?.confirms_outbox_id===p.outbox_id;
   expect(result.reopenedSameStore&&result.internalReadbackMatches&&recovered.backup_status==="current").toBe(true);
   const active=await f.freshGuard().authorization.forWorkspace(ws);
   result.originalAuthorityActiveAfterReopen=active.decision==="ACTIVE"&&active.grant_id===grantId;
   expect(result.originalAuthorityActiveAfterReopen).toBe(true);stage=3;
   await pause();
   if(kind==="repeatedPreparation"){
    // Use the original internal batch writer with the SAME already built
    // artifact and exact metadata; no raw row insertion and no new export.
    // This deliberately creates a second preparation of identical bytes in
    // a synthetic owner-only diagnostic, NOT a public re-export mechanism.
    const newRows=await writeExportPreparedBatch(observer,{
     service_id:sid,package_digest:original.package_digest,semantic_digest:original.semantic_digest,
     filename:original.filename,size:original.size,scope_mode:original.summary.scope_mode,
     backup_complete:p.backup_complete,workspace_states:original.manifest.workspace_states
    });
    expect(newRows).toHaveLength(1);
    const second=newRows[0];
    result.repeatedOriginalPreparation=true;
    result.secondPreparationSameDigest=second.package_digest===p.package_digest;
    result.secondPreparationDistinctId=second.outbox_id!==p.outbox_id;
    result.secondPreparationLater=second.created_at>p.created_at;
    const interim=await read();
    result.priorConfirmationStillSelectedBeforeRepeat=interim.confirmed?.outbox_id===c.outbox_id&&interim.prepared?.outbox_id===p.outbox_id;
    expect(result.secondPreparationSameDigest&&result.secondPreparationDistinctId&&result.secondPreparationLater&&result.priorConfirmationStillSelectedBeforeRepeat).toBe(true);
    result.explicitControlledRepeat=true;
    const returned=await f.freshGuard().t2.confirmExport(input);
    result.repeatReturned=returned.confirmations===1;
    const [out]=await snapshot(observer,[STORES.outbox]);
    const cc=rows(out as any[],"confirmed");
    result.secondConfirmationNewLink=cc.some(x=>x.confirms_outbox_id===second.outbox_id&&x.outbox_id!==c.outbox_id);
    result.bothOriginalConfirmationsPreserved=cc.length===2&&cc.some(x=>same(x,c));
    const latest=await read();
    expect(result.repeatReturned&&result.secondConfirmationNewLink&&result.bothOriginalConfirmationsPreserved&&latest.confirmed?.confirms_outbox_id===second.outbox_id).toBe(true);
   }else if(kind==="lostAckRevoked"){
    f.revoke();
    const auth=await f.freshGuard().authorization.forWorkspace(ws);
    result.revokedAuthorityDenied=auth.decision!=="ACTIVE";
    result.explicitControlledRepeat=true;
    try{await f.freshGuard().t2.confirmExport(input);result.repeatReturned=true;}
    catch(e){result.repeatDenied=true;result.repeatDeniedCode=observeError(e).codeIndex;}
    const [out]=await snapshot(observer,[STORES.outbox]);
    result.rowsUnchangedAfterDenied=same(afterFirst,out);
    expect(result.revokedAuthorityDenied&&result.repeatDenied&&result.repeatDeniedCode===0&&!result.repeatReturned&&result.rowsUnchangedAfterDenied).toBe(true);
   }else{
    // Deliberate test-only repeat by still-authorized caller. Not a
    // recommended automatic retry for a lost confirmation acknowledgement.
    result.explicitControlledRepeat=true;
    const returned=await f.freshGuard().t2.confirmExport(input);
    result.repeatReturned=returned.confirmations===1;
    result.repeatTimestampChanged=returned.confirmed_at!==hiddenAck.confirmed_at;
    result.repeatTimestampMatchesOriginalRow=returned.confirmed_at===c.created_at;
    const [out]=await snapshot(observer,[STORES.outbox]);
    result.repeatReusesSameRow=same(afterFirst,out);
    expect(result.repeatReturned&&result.repeatTimestampChanged&&!result.repeatTimestampMatchesOriginalRow&&result.repeatReusesSameRow).toBe(true);
   }
   const [end]=await snapshot(observer,[STORES.outbox]);
   result.preparedCount=rows(end as any[],"prepared").length;
   result.confirmedCount=rows(end as any[],"confirmed").length;
   result.backupStatus=["missing","current","stale"].indexOf((await read()).backup_status);
   result.businessUnchanged=same(before,await snapshot(observer,business));
   result.priorOutboxPreserved=prior.every(x=>end.some(y=>same(x,y)));
   expect(result.businessUnchanged&&result.priorOutboxPreserved&&result.backupStatus===1).toBe(true);
   expect(result.preparedCount).toBe(kind==="repeatedPreparation"?2:1);
   expect(result.confirmedCount).toBe(kind==="repeatedPreparation"?2:1);stage=4;
  }catch(e){result.fixtureError=observeError(e);throw e;}
  finally{observer?.close();if(savedPath)unlinkSync(savedPath);if(f)await f.close();result.stage=stage;obs.cases.push(result);publish();}
 },30000);
}
