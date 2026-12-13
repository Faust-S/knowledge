// Synthetic, disposable original-source integration. The issuer below is
// newly generated for this test's loopback control plane only. Nothing is
// installed in any real domain. Original handlers, verification, importer,
// authorization router, scoped facade, builder and persistence are retained.
import "fake-indexeddb/auto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import { it,expect } from "vitest";
import { createServer } from "node:http";
import { generateKeyPairSync,createHash,sign } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { makeKernelTierHandlers,__resetKernelStoreForTests } from "../src/runtime/kernelHandlers";
import { CapabilityAuthorizationRouter } from "../src/capability/router";
import { ScopedWorkspaceApi } from "../src/workspace-api/ScopedWorkspaceApi";
import { LocalStore } from "../src/local-store/LocalStore";
import { STORES } from "../src/local-store/types";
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
 operation_guards:[{guard_id:"qualification.handler.export.guard",operation_id:"t2.exportPackage",required_capabilities_all:[cap],required_capabilities_any:[],schema_ids:[]}]};
const continuation={export_policy:"carry_forward_same_instance",copy_semantics:"same_logical_instance",new_context_policy:"deny_new_context",reset_policy:"deny_rebind",divergence_policy:"REJECT_DIVERGED_IMPORT_REQUIRES_RECONCILIATION"};
const errors=["CAPABILITY_DENIED","CAPABILITY_DIVERGENCE","PERMISSION_DENIED","CONFIG_INVALID","KERNEL_UNAVAILABLE","INVALID_RECORD","VERIFY_FAILED","INVALID_MANIFEST","INVALID_PLAN","PLAN_NOT_IN_PREVIEW","PREVIEW_TOKEN_INVALID","WORKSPACE_NOT_FOUND","WORKSPACE_MAP_INVALID","SCHEMA_CONFLICT","SCHEMA_INVALID","MISSING_LEVEL","INTEGRITY_FAILED","CONFLICT","PREVIEW_REQUIRED","UNSUPPORTED_FORMAT"];
type Mark={event:string;business?:boolean;security?:boolean;mode?:string};
let trace:Mark[]|null=null;
const business=[STORES.workspaces,STORES.objects,STORES.events,STORES.relations,STORES.assets];
const security=[STORES.capability_instances,STORES.capability_grants,STORES.capability_bindings,STORES.security_state,STORES.security_targets,STORES.authorization_decisions];
const mark=(event:string)=>trace?.push({event});
function instrument(){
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
   t?.push({event:label+"Start"});
   try{
    const value=original.apply(this,a);
    if(value&&typeof value.then==="function")value.then(()=>t?.push({event:label+"End"}),()=>t?.push({event:label+"Reject"}));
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
const obs:any={schema:"IWXA_K036_ORIGINAL_HANDLER_INTEGRATION/1",ordinary:null,guardedNoGrant:null,active:null,
 fixtureIssuerOnly:true,sourceBootstrapOnly:true,originalSourceModified:false,originalAuthorityBypassed:false,
 fakeIndexedDB:true,nativeBrowser:false,installedProduct:false,coherentCaptureProven:false};
function publish(){writeFileSync(join(process.env.RUNNER_TEMP!,"k036-handler-integration-observation.json"),JSON.stringify({...obs,endpointRequests}));}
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
 const server=createServer((req,res)=>{
  if(req.method==="GET"&&req.url==="/_iwxa/security/capability-control-plane.json"){
   endpointRequests++;res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(plane));
  }else{res.writeHead(404);res.end();}
 });
 await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const origin="http://127.0.0.1:"+(server.address() as any).port;
 const handler=(p:ServicePassport)=>makeKernelTierHandlers({passport:p,granted_levels:["T1","T2"],mode:"full",origin,schemas:registry});
 return {writer:handler(pw),guard:handler(pg),pw,pg,registry,instance,grant,origin,close:async()=>{await new Promise<void>(r=>server.close(()=>r()));__resetKernelStoreForTests();}};
}
it("observe real router and scoped export in an explicitly unguarded original handler",async()=>{
 let f:any,undo:undefined|(()=>void);let stage=0;const m:Mark[]=[];
 try{
  f=await setup();stage=1;
  await f.writer.t1.createWorkspace({workspace_id:ws,profile:"test"});
  await f.writer.t1.commitObjectGraph({workspace_id:ws,idempotency_key:"qualification-handler-seed",
    object:{object_id:"one",schema_id:schema,schema_version:version,base_revision:0,data:{value:1}},
    event:{event_type:"qualification.handler.seed",payload:{value:1}}});stage=2;
  undo=instrument();trace=m;
  const a=await f.writer.t2.exportPackage(opts);trace=null;stage=3;
  obs.ordinary={stage,success:true,format10:a.manifest.format_version==="1.0",carrier:!!a.manifest.capability,validated:a.validation.ok===true,trace:stats(m),error:null};
  expect(a.manifest.format_version).toBe("1.0");
  expect(a.validation.ok).toBe(true);
  expect(obs.ordinary.trace.authorizationBeforeScope).toBe(true);
  expect(obs.ordinary.trace.carrierAfterBusiness).toBe(true);
 }catch(e){if(!obs.ordinary)obs.ordinary={stage,success:false,format10:false,carrier:false,validated:false,trace:stats(m),error:observeError(e)};throw e;}
 finally{trace=null;undo?.();if(f)await f.close();publish();}
},30000);
it("refuse a guarded original export without an original active grant",async()=>{
 let f:any,undo:undefined|(()=>void);let stage=0;const m:Mark[]=[];
 try{
  f=await setup();stage=1;
  await f.writer.t1.createWorkspace({workspace_id:ws,profile:"test"});stage=2;
  undo=instrument();trace=m;
  let denial:null|ReturnType<typeof observeError>=null;
  try{await f.guard.t2.exportPackage(opts);}catch(e){denial=observeError(e);}
  trace=null;stage=3;
  obs.guardedNoGrant={stage,success:!!denial,trace:stats(m),error:denial};
  expect(denial).not.toBeNull();
  expect(obs.guardedNoGrant.trace.authorizationRejected).toBeGreaterThan(0);
  expect(obs.guardedNoGrant.trace.builderCalls).toBe(0);
 }catch(e){if(!obs.guardedNoGrant)obs.guardedNoGrant={stage,success:false,trace:stats(m),error:observeError(e)};throw e;}
 finally{trace=null;undo?.();if(f)await f.close();publish();}
},30000);
it("provision a legitimate synthetic carrier and use the same original authority for guarded export",async()=>{
 let f:any,source:LocalStore|undefined,undo:undefined|(()=>void);let stage=0;const m:Mark[]=[];
 const flags={bootstrapCarrier:false,previewAccepted:false,importCommitted:false,activeOriginalView:false,
  originalCapabilityPresent:false,exportCarrier:false,grantHashPreserved:false,instanceHashPreserved:false};
 try{
  f=await setup();stage=1;
  // Explicit test issuer creates the bootstrap package in a separate synthetic
  // source Store. The recipient's original importer must accept and install
  // the signed carrier; never insert capability/authorization records directly.
  source=await LocalStore.connect({factory:new FDBFactory() as unknown as IDBFactory});
  const api=ScopedWorkspaceApi.forService(source,f.pw,f.origin,f.registry);
  await api.createWorkspace({workspace_id:ws,profile:"test"});
  await api.putObject({workspace_id:ws,object_id:"one",schema_id:schema,schema_version:version,data:{value:1},event:{event_type:"qualification.handler.seed",payload:{value:1}}});stage=2;
  const builder=new PackageBuilder({store:source,schemas:f.registry,capabilityCarrierProvider:async()=>({instance:f.instance,grant:f.grant})} as any);
  const bootstrap=await builder.buildPackage({...opts,scope:{mode:"workspace"}});
  flags.bootstrapCarrier=bootstrap.manifest.format_version==="1.1"&&bootstrap.validation.ok===true;
  expect(flags.bootstrapCarrier).toBe(true);stage=3;
  await f.writer.t1.createWorkspace({workspace_id:ws,profile:"test"});
  const p=await f.guard.t2.importPreview(bootstrap.bytes);
  flags.previewAccepted=!!p.preview_token;
  expect(flags.previewAccepted).toBe(true);stage=4;
  const receipt=await f.guard.t2.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,
    plan:{mode:"merge",target_workspace:ws,include_workspaces:[ws],include_history:true,include_assets:true,include_relations:true,conflict:"fail"}});
  flags.importCommitted=!!receipt.import_id;expect(flags.importCommitted).toBe(true);stage=5;
  const view=await f.guard.authorization.forWorkspace(ws);
  flags.activeOriginalView=view.decision==="ACTIVE"&&view.workspace_id===ws&&view.audience_service_id===sid&&view.instance_id===instanceId&&view.lineage_id===lineageId&&view.grant_id===grantId;
  flags.originalCapabilityPresent=await f.guard.authorization.hasCapability(ws,cap);
  expect(flags.activeOriginalView&&flags.originalCapabilityPresent).toBe(true);stage=6;
  undo=instrument();trace=m;
  const a=await f.guard.t2.exportPackage(opts);trace=null;stage=7;
  flags.exportCarrier=a.manifest.format_version==="1.1"&&a.validation.ok===true;
  const zip=unzipSync(a.bytes),before=unzipSync(bootstrap.bytes);
  const c=(a.manifest as any).capability;
  flags.grantHashPreserved=!!c&&!!zip[c.grant_path]&&!!before[c.grant_path]&&digest(zip[c.grant_path])===digest(before[c.grant_path]);
  flags.instanceHashPreserved=!!c&&!!zip[c.instance_path]&&!!before[c.instance_path]&&digest(zip[c.instance_path])===digest(before[c.instance_path]);
  obs.active={stage,success:Object.values(flags).every(Boolean),flags,trace:stats(m),error:null};
  expect(obs.active.success).toBe(true);
  expect(obs.active.trace.authorizationBeforeScope).toBe(true);
  expect(obs.active.trace.carrierAfterBusiness).toBe(true);
 }catch(e){if(!obs.active)obs.active={stage,success:false,flags,trace:stats(m),error:observeError(e)};throw e;}
 finally{trace=null;undo?.();source?.close();if(f)await f.close();publish();}
},30000);
