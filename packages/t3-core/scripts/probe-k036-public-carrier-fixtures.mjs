#!/usr/bin/env node
// Public, synthetic export fixtures for cross-owner format compatibility.
// Only original released K036 is executed; no private source, real keys, or user data.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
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
const report={schema:"IWXA_K036_PUBLIC_CARRIER_FIXTURES/1",status:"RUNNING",artifactId,archiveSha256,runtimeSha256,actualAge:false,actualPrivateOwner:false,actualDPAPI:false,actualHumanReview:false,productionActivation:false,storage:"FAKE_INDEXEDDB_FOR_ORIGINAL_EXPORT_ONLY",checks:[],observations:{}};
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

  // New evidence: exact package bytes, rather than only their digests, for
  // independent offline inspection by a separate implementation.
  const cases=[["full",artifact],["without-history",await writer.t2.exportPackage({...exportOptions,include_history:false})]];
  for(const [name,p] of cases){
    assert.ok(p.bytes instanceof Uint8Array&&p.bytes.length<=16384);
    assert.equal(p.manifest.workspaces.length,1);assert.equal(p.manifest.workspaces[0],ws);
    const row={name,archiveSha256:hash(p.bytes),archiveBytes:p.bytes.length,packageDigest:p.package_digest,semanticDigest:p.semantic_digest,formatVersion:p.manifest.format_version,files:p.manifest.files.map(f=>f.path),dataBase64:Buffer.from(p.bytes).toString("base64")};
    console.log("IWXA_PUBLIC_SYNTHETIC_CARRIER "+JSON.stringify(row));
  }
  report.status="PASS_PUBLIC_SYNTHETIC_EXPORT_BYTES";
  report.observations.fixtureCount=cases.length;
}catch(e){report.status="FAIL";report.error=String(e.message).slice(0,200);}
finally{
  if(temp)rmSync(temp,{recursive:true,force:true});
  console.log("IWXA_PUBLIC_CARRIER_OBSERVATION "+JSON.stringify(report));
  await new Promise(resolve=>process.stdout.write("",resolve));
  process.exit(report.status==="PASS_PUBLIC_SYNTHETIC_EXPORT_BYTES"?0:1);
}
