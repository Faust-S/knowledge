#!/usr/bin/env node
// Public component witness: real age key recovery and rotation of synthetic keys for an exact original .iwxa export.
// No private T3 source, real user keys, native DPAPI, product or new runtime.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {HYBRID_D7_PROFILE as H,requireHybridCarrier} from "../src/t3/d7-protection-binding.mjs";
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
const report={schema:"IWXA_CRYPTO_AGE_KEY_LIFECYCLE_COMPONENT/1",status:"RUNNING",artifactId,archiveSha256,runtimeSha256,actualAge:false,actualPrivateOwner:false,actualDPAPI:false,actualHumanReview:false,productionActivation:false,storage:"FAKE_INDEXEDDB_FOR_ORIGINAL_EXPORT_ONLY",checks:[],observations:{}};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log("PASS",name);};
const same=(name,a,b)=>{assert.deepEqual(a,b,name);check(name,true);};
const exportOptions={workspaces:[ws],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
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
  temp=mkdtempSync(join(tmpdir(),"iwxa-crypto-key-lifecycle-"));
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


  const age=process.env.IWXA_D7_AGE,keygen=process.env.IWXA_D7_KEYGEN;
  const agePin="6626cb0c408c915ed7a0142e07a372407b7026acc851ae9850bdfed17f5707af",keygenPin="bcc001aa922dd062ebc8a83385abac101737e3cab7e7efc316097c374fabb7e3";
  const env={PATH:"/usr/bin:/bin",HOME:temp,LANG:"C",AGE_PQC_REQUIRED:"YES"};
  for(const [exe,pin] of [[age,agePin],[keygen,keygenPin]])check("pinned native binary "+pin.slice(0,8),typeof exe==="string"&&isAbsolute(exe)&&hash(readFileSync(exe))===pin);
  function run(exe,args,input){
    const r=spawnSync(exe,args,{env,input,stdio:["pipe","pipe","pipe"],maxBuffer:2*1024*1024,timeout:20000});
    r.stderr?.fill(0);
    if(r.error||r.signal||r.status!==0||!Buffer.isBuffer(r.stdout)){r.stdout?.fill(0);throw Error("NATIVE_AGE_FAILED");}
    return r.stdout;
  }
  for(const exe of [age,keygen])same("native age release version",run(exe,["--version"]).toString().trim(),"v1.4.0");
  function key(name){
    const path=join(temp,name+".key");run(keygen,["-pq=true","-o",path]);
    const pub=run(keygen,["-y",path]).toString().trim();check("hybrid key "+name,pub.length===1959&&pub.startsWith("age1pq1"));return {path,pub};
  }
  const exchange=key("exchange-original"),peer=key("other-exchange"),recoveryA=key("recovery-a"),recoveryB=key("recovery-b"),foreign=key("foreign");
  const next=key("exchange-next");
  check("distinct exchange recovery foreign and new keys",new Set([exchange,peer,recoveryA,recoveryB,foreign,next].map(k=>k.pub)).size===6);
  const seal=(plain,targets)=>{const out=run(age,["-e",...targets.flatMap(k=>["-r",k.pub])],plain);requireHybridCarrier(out,targets.length);return out;};
  const open=(cipher,k)=>run(age,["-d","-i",k.path],cipher);
  const samePlain=(name,cipher,k,expected)=>{let out;try{out=open(cipher,k);check(name,out.length===expected.length&&hash(out)===hash(expected));}finally{out?.fill(0);}};
  const denied=(name,cipher,k)=>{let out;try{out=open(cipher,k);}catch(e){check(name,e.message==="NATIVE_AGE_FAILED");return;}finally{out?.fill(0);}throw Error(name+" unexpectedly decrypted");};
  const mutate=b=>{const c=Buffer.from(b);c[c.length-1]^=1;return c;};
  const original=Buffer.from(artifact.bytes),sealed=seal(original,[exchange,peer]);
  same("original package protected for two exchange recipients",requireHybridCarrier(sealed,2),2);
  samePlain("original exchange key reads exact original package",sealed,exchange,original);
  samePlain("independent exchange recipient reads same package",sealed,peer,original);
  for(const k of [recoveryA,recoveryB,foreign,next])denied("package denies non-recipient "+k.path.split("/").at(-1),sealed,k);
  const identity=readFileSync(exchange.path);
  const identityDigest=hash(identity),identityBytes=identity.length;
  let backupOne,backupTwo;
  try{backupOne=seal(identity,[recoveryA]);backupTwo=seal(identity,[recoveryA,recoveryB]);}
  finally{identity.fill(0);}
  same("single recovery backup uses one hybrid recipient",requireHybridCarrier(backupOne,1),1);
  same("two recovery backup uses two hybrid recipients",requireHybridCarrier(backupTwo,2),2);
  denied("second recovery key cannot open single-recipient backup",backupOne,recoveryB);
  for(const k of [peer,foreign,next])denied("backup denies non-recovery key "+k.path.split("/").at(-1),backupTwo,k);
  denied("altered recovery ciphertext rejected",mutate(backupTwo),recoveryA);
  denied("truncated recovery ciphertext rejected",backupTwo.subarray(0,-1),recoveryB);
  // Deliberately lose the synthetic original identity; this is a test of
  // recoverability, not secure erasure or a real device migration.
  rmSync(exchange.path);
  denied("removed source identity cannot open original package",sealed,exchange);
  function restore(name,cipher,k){
    let plain;const path=join(temp,name+".key");
    try{
      plain=open(cipher,k);
      check(name+" recovers exact original identity bytes",plain.length===identityBytes&&hash(plain)===identityDigest);
      writeFileSync(path,plain,{mode:0o600,flag:"wx"});
    }finally{plain?.fill(0);}
    const pub=run(keygen,["-y",path]).toString().trim();
    same(name+" derives original public key",pub,exchange.pub);
    return {path,pub};
  }
  const r1=restore("restored-single",backupOne,recoveryA),r2=restore("restored-a",backupTwo,recoveryA),r3=restore("restored-b",backupTwo,recoveryB);
  for(const [i,k] of [r1,r2,r3].entries())samePlain("restored identity "+i+" reads original .iwxa",sealed,k,original);
  // Any one of the designated backup keys is sufficient; this is OR, not
  // threshold security. Rotation is separate from recovering an old key.
  const rotated=seal(original,[next,peer]);
  samePlain("new exchange key reads newly protected package",rotated,next,original);
  samePlain("unchanged authorized peer reads newly protected package",rotated,peer,original);
  for(const [i,k] of [r1,r2,r3].entries())denied("old recovered key "+i+" excluded from newly protected package",rotated,k);
  denied("new exchange key cannot open old ciphertext",sealed,next);
  samePlain("old recovered key still reads historical ciphertext",sealed,r1,original);
  // Re-encryption is necessary to change recipient membership of existing
  // content. It never revokes copies already delivered to an old recipient.
  const reopened=open(sealed,r2);let rewrapped;
  try{check("historical plaintext matches original export",hash(reopened)===archiveDigest);rewrapped=seal(reopened,[next,peer]);}
  finally{reopened.fill(0);}
  samePlain("new key reads re-encrypted historical package",rewrapped,next,original);
  denied("old key denied by re-encrypted historical package",rewrapped,r1);
  samePlain("old distributed ciphertext remains readable by old key",sealed,r3,original);
  report.actualAge=true;
  report.observations.lifecycle={profile:H,nativeRelease:"v1.4.0",keysGenerated:6,originalArchiveBytes:original.length,
    originalCiphertextBytes:sealed.length,singleRecoveryCiphertextBytes:backupOne.length,twoRecoveryCiphertextBytes:backupTwo.length,
    rotatedCiphertextBytes:rotated.length,recoveredIdentityCopiesTested:3,backupPolicy:"ANY_ONE_OR",sourceKeyFileRemoved:true,
    realPrivateCustody:false,realDeviceTransfer:false,realAuthority:false,revocationOfExistingCopies:false,
    recoveryFormat:"SYNTHETIC_RAW_AGE_IDENTITY_FILE_NOT_IWXA_PRIVATE_RECOVERY_FORMAT"};
  report.status="PASS_SCOPED_NATIVE_AGE_LIFECYCLE";
}catch(e){
  report.status="FAIL";report.error={code:e.code??null,message:e.message,stack:e.stack};console.error(e);
}finally{
  if(temp)rmSync(temp,{recursive:true,force:true});
  console.log("IWXA_AGE_LIFECYCLE_OBSERVATION "+JSON.stringify(report));
  await new Promise((resolve,reject)=>process.stdout.write("",err=>err?reject(err):resolve()));
  await new Promise((resolve,reject)=>process.stderr.write("",err=>err?reject(err):resolve()));
  process.exit(report.status==="PASS_SCOPED_NATIVE_AGE_LIFECYCLE"?0:1);
}
