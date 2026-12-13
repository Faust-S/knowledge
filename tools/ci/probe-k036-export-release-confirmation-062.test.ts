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
import { readLastExport } from "../src/workspace-api/lifecycle";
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
const obs:any={schema:"IWXA_K036_EXPORT_RELEASE_CONFIRMATION/1",cases:[],fixtureIssuerOnly:true,originalSourceModified:false,originalAuthorityBypassed:false,fakeIndexedDB:true,nativeBrowser:false,installedProduct:false,strictEgressImplemented:false};
function publish(){writeFileSync(join(process.env.RUNNER_TEMP!,"k036-export-release-confirmation-observation.json"),JSON.stringify({...obs,endpointRequests}));}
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

type Experiment="beforePrepareAbort"|"lostReturn"|"lateRecheck"|"savedConfirmed"|"savedRevoked";
for(const kind of ["beforePrepareAbort","lostReturn","lateRecheck","savedConfirmed","savedRevoked"] as Experiment[]){
 it("observe original preparation, result release and confirmation: "+kind,async()=>{
  let f:Awaited<ReturnType<typeof setup>>|undefined,observer:LocalStore|undefined,undo:(()=>void)|undefined;
  let stage=0;const m:Mark[]=[];
  const result:any={kind,stage,baselineActive:false,artifactBuilt:false,originalExportReturned:false,callerReceived:false,
   simulatedAbort:false,simulatedLostReturn:false,lateCheckDenied:false,lateCheckFetchedRevocation:false,savedExactBytes:false,
   confirmAttempted:false,confirmDenied:false,repeatConfirmed:false,confirmDeniedCode:-1,preparedDelta:0,confirmedDelta:0,
   initialBackupMissing:false,finalBackupStatus:-1,preparedLinked:false,confirmedLinked:false,
   businessUnchanged:false,priorOutboxPreserved:false,originalRecordsRetained:false,fixtureError:null};
  let savedPath:string|undefined;
  try{
   f=await setup();stage=1;
   await prepare(f);result.baselineActive=true;stage=2;
   observer=await LocalStore.connect();
   const [prior]=await snapshot(observer,[STORES.outbox]);
   const businessBefore=await snapshot(observer,business);
   const state=(businessBefore[0] as any[]).find(x=>x.workspace_id===ws);
   expect(state).toBeDefined();
   const view=()=>readLastExport(observer!,ws,sid,state.updated_at);
   result.initialBackupMissing=(await view()).backup_status==="missing";
   expect(result.initialBackupMissing).toBe(true);
   const build0=PackageBuilder.prototype.buildPackage;
   PackageBuilder.prototype.buildPackage=async function(...args:Parameters<typeof build0>){
    const a=await build0.apply(this,args);
    result.artifactBuilt=true;
    if(kind==="beforePrepareAbort"){
     result.simulatedAbort=true;throw new Error("TEST_ABORT_AFTER_ORIGINAL_BUILDER");
    }
    return a;
   };
   const undoTrace=instrument(event=>{
    if(kind==="lateRecheck"&&event==="carrierEnd")f!.revoke();
   });
   undo=()=>{undoTrace();PackageBuilder.prototype.buildPackage=build0;};
   let original:any,received:any;
   trace=m;
   try{original=await f.guard.t2.exportPackage(opts);result.originalExportReturned=true;}
   catch(e){if(kind!=="beforePrepareAbort"||!result.simulatedAbort)throw e;}
   trace=null;
   if(original){
    expect(original.validation.ok).toBe(true);
    expect(original.manifest.format_version).toBe("1.1");
    if(kind==="lostReturn"){
     // Test-only transport loss AFTER original preparation. The caller never
     // gets the artifact or digest and cannot confirm or retry it.
     result.simulatedLostReturn=true;
    }else if(kind==="lateRecheck"){
     const old=f.revokedResponses();
     // Candidate release filter only. It is not atomic with revocation and
     // not an installed original interface. Keep original artifact private.
     const current=await f.freshGuard().authorization.forWorkspace(ws);
     result.lateCheckDenied=current.decision!=="ACTIVE";
     result.lateCheckFetchedRevocation=f.revokedResponses()>old;
     if(!result.lateCheckDenied)received=original;
    }else received=original;
   }
   result.callerReceived=!!received;stage=3;
   if(received){
    expect(["savedConfirmed","savedRevoked"].includes(kind)).toBe(true);
    savedPath=join(process.env.RUNNER_TEMP!,"synthetic-export-062-"+kind+".iwxa");
    writeFileSync(savedPath,received.bytes);
    result.savedExactBytes=digest(readFileSync(savedPath))===digest(received.bytes);
    expect(result.savedExactBytes).toBe(true);
    if(kind==="savedRevoked")f.revoke();
    result.confirmAttempted=true;
    try{
     const c=await f.freshGuard().t2.confirmExport({package_digest:received.package_digest,workspace_ids:[ws]});
     expect(c.confirmations).toBe(1);
     const [afterFirst]=await snapshot(observer,[STORES.outbox]);
     const repeat=await f.freshGuard().t2.confirmExport({package_digest:received.package_digest,workspace_ids:[ws]});
     const [afterSecond]=await snapshot(observer,[STORES.outbox]);
     result.repeatConfirmed=repeat.confirmations===1&&JSON.stringify(afterFirst)===JSON.stringify(afterSecond);
    }catch(e){result.confirmDenied=true;result.confirmDeniedCode=observeError(e).codeIndex;}
   }
   const [after]=await snapshot(observer,[STORES.outbox]);
   const a=(after as any[]).filter(x=>x.kind==="package.export.prepared"&&x.service_id===sid);
   const c=(after as any[]).filter(x=>x.kind==="package.export.confirmed"&&x.service_id===sid);
   const ap=(prior as any[]).filter(x=>x.kind==="package.export.prepared"&&x.service_id===sid);
   const cp=(prior as any[]).filter(x=>x.kind==="package.export.confirmed"&&x.service_id===sid);
   result.preparedDelta=a.length-ap.length;
   result.confirmedDelta=c.length-cp.length;
   result.priorOutboxPreserved=prior.every(x=>after.some(y=>JSON.stringify(x)===JSON.stringify(y)));
   result.originalRecordsRetained=after.length-prior.length===result.preparedDelta+result.confirmedDelta;
   result.preparedLinked=!!original&&a.some(x=>x.package_digest===original.package_digest&&x.workspace_state_updated_at===original.manifest.workspace_states[0].updated_at);
   result.confirmedLinked=c.some(x=>a.some(y=>x.confirms_outbox_id===y.outbox_id&&x.package_digest===y.package_digest));
   result.businessUnchanged=JSON.stringify(businessBefore)===JSON.stringify(await snapshot(observer,business));
   result.finalBackupStatus=["missing","current","stale"].indexOf((await view()).backup_status);stage=4;
   expect(result.artifactBuilt&&result.businessUnchanged&&result.priorOutboxPreserved&&result.originalRecordsRetained).toBe(true);
   if(kind==="beforePrepareAbort"){
    expect(result.simulatedAbort&&!result.originalExportReturned&&!result.callerReceived).toBe(true);
    expect(result.preparedDelta).toBe(0);
   }else{
    expect(result.originalExportReturned&&result.preparedLinked).toBe(true);
    expect(result.preparedDelta).toBe(1);
   }
   if(kind==="lostReturn")expect(result.simulatedLostReturn&&!result.callerReceived&&!result.confirmAttempted).toBe(true);
   if(kind==="lateRecheck")expect(result.lateCheckDenied&&result.lateCheckFetchedRevocation&&!result.callerReceived&&!result.confirmAttempted).toBe(true);
   if(kind==="savedConfirmed"){
    expect(result.callerReceived&&result.savedExactBytes&&result.repeatConfirmed&&!result.confirmDenied&&result.confirmedLinked).toBe(true);
    expect(result.confirmedDelta).toBe(1);
    expect(result.finalBackupStatus).toBe(1);
   }else{
    expect(result.confirmedDelta).toBe(0);
    expect(result.finalBackupStatus).toBe(0);
   }
   if(kind==="savedRevoked")expect(result.savedExactBytes&&result.confirmDenied&&result.confirmDeniedCode===0&&!result.repeatConfirmed).toBe(true);
   stage=5;
  }catch(e){result.fixtureError=observeError(e);throw e;}
  finally{
   trace=null;undo?.();observer?.close();if(savedPath)unlinkSync(savedPath);if(f)await f.close();
   result.stage=stage;obs.cases.push(result);publish();
  }
 },30000);
}
