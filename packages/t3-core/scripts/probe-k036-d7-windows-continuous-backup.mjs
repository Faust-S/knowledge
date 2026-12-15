#!/usr/bin/env node
// Research witness: actual public D7, signed D1 and released K036 runtime with pinned native age.
// Real Windows DPAPI in the public recovery-stage fixture; synthetic owner/review/authority and fake-indexeddb. Not installed product.
// No T2 source or runtime modification, no new grants, no persistent receipt owner.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {HYBRID_D7_PROFILE as H,approvalDigest,sameBinding,requireHybridCarrier} from "../src/t3/d7-protection-binding.mjs";
import {createTrustedAgeExchange} from "../src/t3/age-protected-exchange.mjs";
import {createOriginalHybridD7SignedHost} from "../src/t3/d7-signed-native-host.mjs";
import {createOriginalControlHttpHandler} from "../src/t3/original-control-http-handler.mjs";
import {createControlLoopbackOwner,createControlHybridAgeOwner} from "../src/t3/control-loopback-owner.mjs";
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
const report={schema:"IWXA_D7_K036_HYBRID_EXCHANGE_WITNESS/1",status:"RUNNING",
  artifactId,archiveSha256,runtimeSha256,substrate:"EXACT_RELEASED_KERNEL_NODE_FAKE_INDEXEDDB",
  actualAge:false,actualPrivateOwner:false,actualHumanReview:false,actualDPAPI:false,
  physicalBrowser:false,physicalDiskRestart:false,productionActivation:false,checks:[],observations:{}};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log("PASS",name);};
const same=(name,a,b)=>{assert.deepEqual(a,b,name);check(name,true);};
function publicFacade(client){
  const operation=(name,args)=>{const [level,method]=name.split(".");return client[level][method](...args);};
  return Object.freeze({
    sessionInfo:{contract_version:client.contract_version,runtime_version:client.runtime_version,service_id:client.service_id},
    hasOperation:op=>client.granted_operations.includes(op),
    getWorkspace:(...a)=>operation("t1.getWorkspace",a),
    getObject:(...a)=>operation("t1.getObject",a),
    listObjects:(...a)=>operation("t1.listObjects",a),
    listEventsSince:(w,s)=>operation("t1.listEventsSince",[w,s??""]),
    exportPackage:(...a)=>operation("t2.exportPackage",a),
    importPreview:(...a)=>operation("t2.importPreview",a),
    importCommit:(...a)=>operation("t2.importCommit",a),
    importCancel:(...a)=>operation("t2.importCancel",a),
  });
}
const exportOptions={workspaces:[ws],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
const plan={mode:"merge",target_workspace:ws,include_workspaces:[ws],include_history:true,
  include_relations:true,include_assets:true,conflict:"fail"};
const realFetch=globalThis.fetch.bind(globalThis);
const servers=new Set(),subscriptions=new Set();
let temp;
try{
  check("windows: actual Windows x64",process.platform==="win32"&&process.arch==="x64");
  check("exact accepted kernel ZIP",hash(readFileSync(archive))===archiveSha256);
  const members=execFileSync("python",["-c",'import zipfile,sys;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))',archive],{encoding:"utf8"}).trim().split(/\r?\n/);
  const candidates=members.filter(p=>/(^|\/)_iwxa\/runtime\/0\.3\.6\/runtime\.js$/.test(p));
  same("one original runtime member",candidates.length,1);
  const bytes=execFileSync("python",["-c","import zipfile,sys;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",archive,candidates[0]],{maxBuffer:16*1024*1024});
  check("exact accepted original runtime bytes",hash(bytes)===runtimeSha256);
  const current=JSON.parse(execFileSync("python",["-c","import zipfile,sys;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",archive,candidates[0].replace(/runtime\/0\.3\.6\/runtime\.js$/,"current.json")],{encoding:"utf8"}));
  same("original active pointer",[current.runtime_version,current.contract_version],["0.3.6","1.3.0"]);
  temp=mkdtempSync(join(tmpdir(),"iwxa-d7-hybrid-exchange-"));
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
  const sourceDb=globalThis.indexedDB;
  const writer=await connect(sourceRuntime);
  same("original source runtime session",[writer.runtime_version,writer.contract_version,writer.mode],["0.3.6","1.3.0","full"]);
  await writer.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  await writer.t1.commitObjectGraph({workspace_id:ws,idempotency_key:"qualification-recovery-write",
    object:{object_id:objectId,schema_id:schema,schema_version:version,base_revision:0,data:{value:17}},
    event:{event_type:"qualification.d7.source-created",payload:{value:17}}});
  const exportAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace","t2.exportPackage"]});
  const artifact=await createSubjectKernelBinding({kernel:publicFacade(writer),access:exportAuthority.access}).exportPackage(exportOptions);
  const initialExportProofs=exportAuthority.proofCount;
  const archiveDigest=hash(artifact.bytes);
  check("actual original export ZIP",artifact.bytes instanceof Uint8Array&&artifact.bytes[0]===80&&artifact.bytes[1]===75&&
    hex(artifact.package_digest)&&hex(artifact.semantic_digest)&&artifact.manifest.workspaces.length===1&&artifact.manifest.workspaces[0]===ws);
  report.observations.originalExport={archiveBytes:artifact.bytes.length,archiveDigest,
    packageDigest:artifact.package_digest,semanticDigest:artifact.semantic_digest};

  // Real native encryption/decryption, using exactly the previously qualified
  // official executable pair; the key files are ephemeral synthetic fixtures.
  const age=process.env.IWXA_D7_AGE,keygen=process.env.IWXA_D7_KEYGEN;
  const agePin="9524968f96e3295ff5366c722aa60270e6833f3e4f6886660558fba34fc377a7";
  const keygenPin="79a2c0a7be8146525a883ce1e2614289f158bc33607e4d5d7f9b4cad6056ef43";
  for(const [exe,pin] of [[age,agePin],[keygen,keygenPin]])check("exact native binary "+pin.slice(0,8),
    typeof exe==="string"&&isAbsolute(exe)&&hash(readFileSync(exe))===pin);
  const osKeys=["PATH","Path","SystemRoot","WINDIR","USERPROFILE","APPDATA","LOCALAPPDATA","HOMEDRIVE","HOMEPATH","PSModulePath","ComSpec","ProgramData","PATHEXT","TEMP","TMP","HOME","USERNAME","USERDOMAIN"];
  const env={...Object.fromEntries(osKeys.filter(k=>typeof process.env[k]==="string").map(k=>[k,process.env[k]])),LANG:"C",AGE_PQC_REQUIRED:"YES"};
  function run(exe,args,input){
    const r=spawnSync(exe,args,{env,input,stdio:[input===undefined?"ignore":"pipe","pipe","pipe"],windowsHide:true,maxBuffer:16*1024*1024,timeout:30000});
    r.stderr?.fill(0);
    if(r.error||r.status!==0||!Buffer.isBuffer(r.stdout)){r.stdout?.fill(0);throw Error("NATIVE_TEST_CLI_FAILED");}
    return r.stdout;
  }
  for(const exe of [age,keygen])same("native age release version",run(exe,["--version"]).toString().trim(),"v1.4.0");
  const powershell=join(process.env.SystemRoot??"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  function dpapi(mode,data,scope){
  assert.ok(mode==="Protect"||mode==="Unprotect");
  const body="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;"+
    "$v=ConvertFrom-Json ([Console]::In.ReadToEnd());"+
    "$b=[Convert]::FromBase64String($v.data);$e=[Convert]::FromBase64String($v.entropy);"+
    "try{[Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::"+mode+
    "($b,$e,[System.Security.Cryptography.DataProtectionScope]::CurrentUser))}finally{[Array]::Clear($b,0,$b.Length);[Array]::Clear($e,0,$e.Length)}";
  const encoded=Buffer.from(body,"utf16le").toString("base64");
  const input=Buffer.from(JSON.stringify({data:data.toString("base64"),entropy:hash("IWXA_PUBLIC_WINDOWS_COMPONENT_FIXTURE/1:"+scope)}));
  let out;
  try{
    out=run(powershell,["-NoLogo","-NoProfile","-NonInteractive","-EncodedCommand",encoded],input);
    const s=out.toString("utf8").trim();
    assert.ok(/^[A-Za-z0-9+/]+={0,2}$/.test(s),"DPAPI_OUTPUT_FORMAT");
    const b=Buffer.from(s,"base64");assert.ok(b.length>0&&b.toString("base64")===s,"DPAPI_OUTPUT_ENCODING");return b;
  }finally{input.fill(0);out?.fill(0);}
}

  const protectedSlots=new Map();
  function unprotect(path){const slot=protectedSlots.get(path);assert.ok(slot);return dpapi("Unprotect",readFileSync(slot.file),slot.scope);}
  function publicOfSlot(path){const identity=unprotect(path);try{return run(keygen,["-y"],identity).toString().trim();}finally{identity.fill(0);}}
  function storeSlot(path,identity,scope){
    assert.ok(identity instanceof Uint8Array);
    // Preserve exact bounds of Buffer or Uint8Array; Uint8Array.toString is not base64.
    const view=Buffer.from(identity.buffer,identity.byteOffset,identity.byteLength);
    const blob=dpapi("Protect",view,scope),file=path+".dpapi";
    try{assert.ok(!blob.equals(identity)&&!blob.includes(identity));writeFileSync(file,blob,{flag:"wx"});protectedSlots.set(path,{file,scope});}finally{blob.fill(0);}
  }
  const keys=Array.from({length:3},(_,i)=>{
    const path=join(temp,"fixture-"+i+".key");
    run(keygen,["-pq=true","-o",path]);
    const pub=run(keygen,["-y",path]).toString().trim();
    assert.equal(pub.length,1959);
    const binding={recipientId:"recipient:"+i,bindingEpoch:"binding:1",profile:H,keyVersion:"key:1",
      keySha256:hash(pub),policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:agePin};
    return {path,pub,binding};
  });
  check("three independently generated hybrid recipients",new Set(keys.map(k=>k.pub)).size===3);
  const recipients=keys.slice(0,2).map(({binding:b})=>({recipientId:b.recipientId,keyVersion:b.keyVersion,keySha256:b.keySha256}));
  let seq=0;
  function crypt(data,args,input){
    const p=join(temp,"fixture-bytes-"+(++seq));
    writeFileSync(p,data,{mode:0o600,flag:"wx"});
    try{return new Uint8Array(run(age,[...args,p],input));}finally{rmSync(p,{force:true});}
  }
  const encrypt=data=>crypt(data,["-e",...keys.slice(0,2).flatMap(k=>["-r",k.pub])]);
  let decryptFailures=0;
  function openFixture(data,path){
    if(!protectedSlots.has(path))return crypt(data,["-d","-i",path]);
    const identity=unprotect(path);try{return crypt(data,["-d","-i","-"],identity);}finally{identity.fill(0);}
  }
  const decrypt=(data,k)=>{try{return openFixture(data,k.path);}catch(e){decryptFailures++;throw e;}};
  let sealCalls=0,commitCalls=0,reviewCalls=0,previewCalls=0;
  const makeHost=async(client,auth,key,approve,opts={})=>{
    const rawKernel=publicFacade(client),selected=key.binding;
    const createNativeOwner=({verifyHumanApproval,originalKernel,readPersistedImport})=>{
      let prepared=null;
      const previews=new Map();
      const evidence=q=>({profile:H,protectionBinding:{...selected},ciphertextSha256:q.ciphertextSha256});
      return {
        protectionProfile:H,maxArchiveBytes:32*1024*1024,
        ...(opts.nativeOptIn===true?{personalBackupSeal:true}:{}),
        async currentRecipient(){return {...(opts.currentBinding??selected)};},
        async prepareSeal(q){
          assert.equal(q.profile,H);assert.equal(q.workspaceId,ws);
          assert.equal(q.archiveSha256,archiveDigest);assert.equal(q.archiveSize,artifact.bytes.length);
          const single=q.purpose==="BACKUP"||opts.forceSingle===true;
          const chosen=single?[opts.planRecipient??{recipientId:selected.recipientId,keyVersion:selected.keyVersion,keySha256:selected.keySha256}]:recipients;
          prepared={...q,status:"READY",format:"age-encryption.org/v1",planRef:"plan:fixture:"+(++seq),
            sourceExportRef:"export:fixture",sourceRevisionRef:"revision:fixture",
            policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:agePin,expiresAt:Date.now()+120000,
            ...(q.purpose==="BACKUP"?{backupBindingEpoch:opts.planEpoch??selected.bindingEpoch}:{}),
            recipients:structuredClone(chosen),recipientIds:chosen.map(r=>r.recipientId)};
          return structuredClone(prepared);
        },
        async revalidateSeal(){assert.ok(prepared);return structuredClone(prepared);},
        async seal(q){
          const intent={operation:"SEAL",plan:q.protectionPlan};
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),false);
          assert.deepEqual(new Uint8Array(q.archiveBytes),artifact.bytes);
          const ciphertext=q.purpose==="BACKUP"?crypt(q.archiveBytes,["-e","-r",key.pub]):encrypt(q.archiveBytes);sealCalls++;
          if(q.purpose==="BACKUP"){opts.lastCiphertext=ciphertext;opts.afterProvider?.();}
          return {format:"age-encryption.org/v1",profile:H,planRef:q.protectionPlan.planRef,
            approvalDigest:q.approvalDigest,archiveSha256:archiveDigest,recipientIds:q.recipientIds,
            ciphertext,ciphertextSha256:hash(ciphertext)};
        },
        async previewInOriginalKernel(q){
          assert.ok(sameBinding(q.protectionBinding,selected));
          assert.equal(hash(q.ciphertext),q.ciphertextSha256);
          const plain=decrypt(q.ciphertext,key);
          try{
            assert.deepEqual(plain,artifact.bytes);
            const handle=await originalKernel.importPreview(plain);
            previews.set(handle.preview_token,structuredClone(handle));previewCalls++;
            return {...evidence(q),status:"KERNEL_PREVIEW_READY",verified:true,recipientId:selected.recipientId,
              archiveSha256:hash(plain),handle};
          }finally{plain.fill(0);}
        },
        async commitInOriginalKernel(q){
          const h=previews.get(q.preview_token);assert.ok(h);
          const intent={operation:"COMMIT",preview_token:h.preview_token,package_digest:h.package_digest,
            semantic_digest:h.semantic_digest,plan:q.plan,protectionBinding:q.protectionBinding,ciphertextSha256:q.ciphertextSha256};
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),false);
          const receipt=await originalKernel.importCommit({preview_token:q.preview_token,package_digest:q.package_digest,plan:q.plan});
          commitCalls++;previews.delete(q.preview_token);
          return {...evidence(q),approvalDigest:q.approvalDigest,receipt};
        },
        async cancelInOriginalKernel(q){
          const h=previews.get(q.preview_token);assert.ok(h);
          const intent={operation:"CANCEL",preview_token:h.preview_token,package_digest:h.package_digest,
            semantic_digest:h.semantic_digest,protectionBinding:q.protectionBinding,ciphertextSha256:q.ciphertextSha256};
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
          const cancelled=await originalKernel.importCancel(q.preview_token);previews.delete(q.preview_token);
          return {...evidence(q),approvalDigest:q.approvalDigest,cancelled};
        },
        async readbackInOriginalKernel(q){return readPersistedImport(q);}
      };
    };
    const access=opts.access??auth.access;
    const owner=await createOriginalHybridD7SignedHost({kernel:rawKernel,access,createNativeOwner,personalBackupSeal:opts.hostOptIn===true,
      resolveExportPlan:async()=>{throw Error("FIXTURE_RESOLVER_NOT_USED");},
      resolveLocalRecipient:async()=>{
        if(!opts.hostOptIn)throw Error("FIXTURE_CUSTODY_NOT_USED");
        return {binding:{subjectId:opts.subjectId??"person:local",scopeId:opts.scopeId??ws,purpose:opts.keyPurpose??"EXCHANGE"},protectionBinding:{...(opts.currentBinding??selected)},deviceId:hash("synthetic-device")};
      },
      confirmNativeHuman:async q=>{
        reviewCalls++;assert.equal(q.context.workspace_id,ws);opts.reviewed=structuredClone(q.intent);
        assert.equal(await approvalDigest(q.intent),q.approvalDigest);
        return {status:approve?"CONFIRMED":"DENIED",approvalDigest:q.approvalDigest,contextEpoch:q.contextEpoch};
      },
      currentEpoch:()=>1,isHostActive:()=>true,clock:Date.now});
    // Reuse the actual original public Control handler and client, not a new
    // transport or a simulated grant. Runtime fetch fixtures stay isolated.
    let handler;
    const server=createServer((req,res)=>void handler(req,res));
    servers.add(server);await new Promise(r=>server.listen(0,"127.0.0.1",r));
    const port=server.address().port,localOrigin="http://127.0.0.1:"+port,token=randomBytes(32).toString("base64url");
    const listeners=new Set();
    handler=createOriginalControlHttpHandler({origin:localOrigin,token,
      uiOrigin:"http://127.0.0.1:"+(port===65535?port-1:port+1),
      serviceId:"iwxa.workspace.integration",currentEpoch:()=>1,
      subscribeInvalidation:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},
      ownerFor:()=>null,nativeD7PortFor:async()=>owner});
    const control=createControlLoopbackOwner({origin:localOrigin,token,
      fetchImpl:(url,q={})=>realFetch(url,{...q,headers:{...q.headers,Origin:localOrigin}})});
    const stop=control.subscribeSignedAccessInvalidation(()=>{});subscriptions.add(stop);
    const request=(verb,payload)=>control.nativeD7Request(verb,payload);
    const ageOwner=createControlHybridAgeOwner({request,availability:await request("available",{})});
    const newD7=()=>createTrustedAgeExchange({kernel:rawKernel,accessForRead:async()=>access,
      ageOwner,protectionProfile:H,confirmRecipients:async q=>({status:"CONFIRMED",approvalDigest:q.approvalDigest}),
      confirmImport:async q=>({status:"CONFIRMED",approvalDigest:q.approvalDigest}),isHostActive:()=>true});
    return {d7:newD7(),newD7,request,owner,ageOwner};
  };
  const sender=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace"]});
  const sourceHost=await makeHost(writer,sender,keys[0],true);
  const sealed=await sourceHost.d7.seal({workspace_id:ws,archiveBytes:artifact.bytes});
  check("original public D7 sealed actual original Kernel export",sealed.profile===H&&
    sealed.archiveSha256===archiveDigest&&sealed.ciphertextSha256===hash(sealed.ciphertext)&&sealCalls===1);
  same("actual carrier has exactly two hybrid recipients",requireHybridCarrier(sealed.ciphertext,2),2);
  for(const k of keys.slice(0,2)){const plain=decrypt(sealed.ciphertext,k);try{
    same("authorized key "+k.binding.recipientId+" recovers exact original ZIP",plain,artifact.bytes);
  }finally{plain.fill(0);}}
  assert.throws(()=>decrypt(sealed.ciphertext,keys[2]),/NATIVE_TEST_CLI_FAILED/);
  check("unlisted native hybrid key cannot decrypt",true);
  report.actualAge=true;
  // Fresh independent fixture IndexedDB, never another product Store.
  globalThis.indexedDB=new IDBFactory();
  const targetRuntime=await import(originalRuntimeUrl+"?hybrid-recipient");
  const target=await connect(targetRuntime),reader=await connect(targetRuntime,readerId);
  await target.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const receiveAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  const readAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,
    operations:["t1.getWorkspace","t1.getObject","t1.listObjects","t1.listEventsSince"]});
  const snapshot=async c=>{
    const signed=createSubjectKernelBinding({kernel:publicFacade(c),access:readAuthority.access,clock:Date.now});
    return {objects:await signed.listObjects({workspace_id:ws,include_deleted:true}),events:await signed.listEventsSince(ws),
      object:await signed.getObject(ws,objectId)};
  };
  const before=await snapshot(reader);
  same("independent recipient initially empty",before.objects.length,0);
  check("independent reader lacks import permission",!reader.granted_operations.includes("t2.importCommit"));
  const deniedHost=await makeHost(target,receiveAuthority,keys[1],false);
  const corrupt=sealed.ciphertext.slice();corrupt[corrupt.length-1]^=1;
  const failuresBeforeTamper=decryptFailures;
  await assert.rejects(deniedHost.d7.previewInOriginalKernel({ciphertext:corrupt}));
  check("modified ciphertext denied by real native age before original preview",previewCalls===0&&decryptFailures===failuresBeforeTamper+1);
  const denied=await deniedHost.d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  await assert.rejects(deniedHost.d7.commitInOriginalKernel({preview_token:denied.handle.preview_token,
    package_digest:denied.handle.package_digest,plan}));
  same("denied independent native review has no original store effect",await snapshot(reader),before);
  check("no original import call after denied review",commitCalls===0);
  // Deliberately start a new human-reviewed preview, not an automatic retry
  // of an uncertain prior commit. The previous native callback denied it.
  const targetHost=await makeHost(target,receiveAuthority,keys[1],true);
  const p=await targetHost.d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  check("new exact preview issued by original Kernel",p.handle.preview_token!==denied.handle.preview_token&&
    p.handle.package_digest===artifact.package_digest&&p.handle.semantic_digest===artifact.semantic_digest&&
    p.handle.allowed_modes.includes("merge")&&p.handle.allowed_modes.includes("cancel"));
  const receipt=await targetHost.d7.commitInOriginalKernel({preview_token:p.handle.preview_token,
    package_digest:p.handle.package_digest,plan});
  check("original D7 returned actual original Kernel import receipt",receipt.format==="iwxa.import.receipt"&&
    receipt.package_digest===artifact.package_digest&&receipt.semantic_digest===artifact.semantic_digest&&
    receipt.mode==="merge"&&typeof receipt.import_id==="string"&&commitCalls===1);
  const after=await snapshot(reader);
  same("independent signed reader sees actual object",after.object.object.data,{value:17});
  same("one original imported object",after.objects.length,1);
  const reopenedRuntime=await import(originalRuntimeUrl+"?hybrid-reopened");
  const reopenedReader=await connect(reopenedRuntime,readerId);
  same("fresh runtime reads same original fixture database",await snapshot(reopenedReader),after);
  same("exact recovery unavailable remains UNKNOWN",await targetHost.newD7().readbackInOriginalKernel({
    preview_token:p.handle.preview_token,package_digest:p.handle.package_digest,semantic_digest:p.handle.semantic_digest,
    mode:"merge",ciphertextSha256:sealed.ciphertextSha256}),{status:"OUTCOME_UNKNOWN"});
  same("readback causes no new original effect",await snapshot(reopenedReader),after);
  check("one original recipient database and one successful import",commitCalls===1&&
    (await indexedDB.databases()).map(d=>d.name).join(",")==="iwxa-local");
  check("genuine signed original D1 proofs exercised",sender.proofCount>0&&receiveAuthority.proofCount>0&&readAuthority.proofCount>0);
  report.observations.exchange={profile:H,ciphertextBytes:sealed.ciphertext.length,
    ciphertextSha256:sealed.ciphertextSha256,recipientCount:2,sealCalls,previewCalls,commitCalls,reviewCalls,
    signedSenderProofs:sender.proofCount,signedRecipientProofs:receiveAuthority.proofCount,signedReaderProofs:readAuthority.proofCount,
    exactReceipt:receipt,actualPrivateOwner:false,actualHumanReview:false,actualDPAPI:false,
    sourceExportResolver:"FIXTURE",lostAckRecovery:"OUTCOME_UNKNOWN"};


  // New scoped source-side witness. Exact original signed export, actual
  // public candidate D7, official native age, synthetic resolver and review.
  globalThis.indexedDB=sourceDb;
  const beginSeal=sealCalls,beginProofs=exportAuthority.proofCount;
  const enabled=()=>({hostOptIn:true,nativeOptIn:true});
  const requestBackup={workspace_id:ws,archiveBytes:artifact.bytes,purpose:"BACKUP"};
  const good=enabled(),goodHost=await makeHost(writer,exportAuthority,keys[0],true,good);
  check("backup-seal: original signed export was used",initialExportProofs>0);
  const own=await goodHost.d7.seal(requestBackup);
  check("backup-seal: exact source and one recipient",own.purpose==="BACKUP"&&own.recipientIds.length===1&&own.recipientIds[0]===keys[0].binding.recipientId&&own.archiveSha256===archiveDigest&&requireHybridCarrier(own.ciphertext,1)===1&&sealCalls===beginSeal+1);
  const openedOwn=crypt(own.ciphertext,["-d","-i",keys[0].path]);
  try{same("backup-seal: actual age opens exact original archive",openedOwn,artifact.bytes);}finally{openedOwn.fill(0);}
  check("backup-seal: native confirmation binds purpose and key epoch",good.reviewed?.operation==="SEAL"&&good.reviewed.plan.purpose==="BACKUP"&&good.reviewed.plan.backupBindingEpoch===keys[0].binding.bindingEpoch&&good.reviewed.plan.recipients[0].keySha256===hash(keys[0].pub));
  check("backup-seal: original signed release proofs exercised",exportAuthority.proofCount>beginProofs);
  const negatives=[];
  async function denySeal(label,authority,opts={},approve=true,input=requestBackup){
    const before=sealCalls,host=await makeHost(writer,authority,keys[0],approve,opts);
    await assert.rejects(host.d7.seal(input));
    check("backup-seal: "+label,sealCalls===before);
    negatives.push(label);
  }
  await denySeal("default host and native deny BACKUP",exportAuthority);
  await denySeal("native opt-in absent",exportAuthority,{hostOptIn:true});
  await denySeal("Host opt-in absent",exportAuthority,{nativeOptIn:true});
  await denySeal("other principal key refused",exportAuthority,{...enabled(),subjectId:"person:other"});
  await denySeal("other Workspace key refused",exportAuthority,{...enabled(),scopeId:"workspace:other"});
  await denySeal("RECOVERY key is not an exchange key",exportAuthority,{...enabled(),keyPurpose:"RECOVERY"});
  await denySeal("unbound recipient fingerprint refused",exportAuthority,{...enabled(),planRecipient:{recipientId:keys[0].binding.recipientId,keyVersion:"key:1",keySha256:hash(keys[1].pub)}});
  await denySeal("wrong binding epoch refused",exportAuthority,{...enabled(),planEpoch:"binding:wrong"});
  await denySeal("read-only grant cannot export",sender,enabled());
  await denySeal("changed original bytes refused",exportAuthority,enabled(),true,{...requestBackup,archiveBytes:Uint8Array.from(artifact.bytes,(v,i)=>i===artifact.bytes.length-1?v^1:v)});
  await denySeal("native review denies save",exportAuthority,enabled(),false);
  await denySeal("unknown purpose refused",exportAuthority,enabled(),true,{...requestBackup,purpose:"OTHER"});
  await denySeal("one recipient without BACKUP refused",exportAuthority,{...enabled(),forceSingle:true},true,{workspace_id:ws,archiveBytes:artifact.bytes});
  const corpCtx={...(await exportAuthority.access.currentContext()),kind:"CORP",principal_id:"org:fixture",organization_id:"org:fixture"};
  await denySeal("corporate context cannot opt in personal BACKUP",exportAuthority,{...enabled(),access:{...exportAuthority.access,currentContext:()=>corpCtx}});
  const late=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace","t2.exportPackage"]});
  const lateOpts={...enabled(),afterProvider:()=>late.revoke()};
  const lateHost=await makeHost(writer,late,keys[0],true,lateOpts);
  const beforeLate=sealCalls;await assert.rejects(lateHost.d7.seal(requestBackup));
  check("backup-seal: revocation during actual age prevents ciphertext release",sealCalls===beforeLate+1&&lateOpts.lastCiphertext?.every(v=>v===0));
  negatives.push("revocation during age");
  const drift=enabled();drift.afterProvider=()=>{drift.currentBinding={...keys[0].binding,bindingEpoch:"binding:changed"};};
  const driftHost=await makeHost(writer,exportAuthority,keys[0],true,drift);
  const beforeDrift=sealCalls;await assert.rejects(driftHost.d7.seal(requestBackup));
  check("backup-seal: key change during actual age prevents ciphertext release",sealCalls===beforeDrift+1&&drift.lastCiphertext?.every(v=>v===0));
  negatives.push("binding drift during age");
  check("backup-seal: no transfer policy change",sealed.recipientIds.length===2&&requireHybridCarrier(sealed.ciphertext,2)===2);
  report.observations.personalBackupSeal={actualAge:true,actualPublicD7:true,actualOriginalSignedExport:true,actualOriginalSignedReleaseAuthority:true,recipientCount:1,exactOriginalBytesRecovered:true,nativeReviewBindsPurpose:true,negativeControls:negatives,additionalChecks:22,signedProofs:exportAuthority.proofCount-beginProofs,actualPrivateOwner:false,actualTrustedResolver:false,actualDPAPI:false,actualHumanReview:false,physicalDevices:false,productAdopted:false};
  // Continue with EXACTLY the successful D7 output, not a replacement CLI seal.
  const ownPath=keys[0].path,recoveryPath=join(temp,"backup-fixture-recovery.key"),restoredPath=join(temp,"backup-fixture-restored.key");
  run(keygen,["-pq=true","-o",recoveryPath]).fill(0);
  const ownPublic=run(keygen,["-y",ownPath]).toString().trim(),recoveryPublic=run(keygen,["-y",recoveryPath]).toString().trim();
  check("backup: distinct original exchange and independent recovery public keys",ownPublic===keys[0].pub&&[ownPublic,recoveryPublic].every(k=>k.startsWith("age1pq1")&&k.length===1959)&&new Set([recoveryPublic,...keys.map(k=>k.pub)]).size===4);
  const backup=own.ciphertext;
  const backupDigest=hash(backup),chainSealCount=sealCalls;
  check("continuous: original D7 ciphertext digest and recipient unchanged",backupDigest===own.ciphertextSha256&&own.recipientIds.length===1&&own.recipientIds[0]===keys[0].binding.recipientId);
  // Explicit disk roundtrip is for the same encrypted bytes only, not a new envelope.
  const savedFile=join(temp,"saved-original.iwxa.age");
  writeFileSync(savedFile,backup,{mode:0o600,flag:"wx"});
  const savedBytes=new Uint8Array(readFileSync(savedFile));
  check("continuous: saved file equals original D7 output",hash(savedBytes)===backupDigest&&Buffer.from(savedBytes).equals(Buffer.from(backup)));
  backup.fill(0);
  // Only synthetic fixture keys; the prior public witness generated temporary raw
  // identities. From this point onward owner/recovery/restored identities persist
  // only in DPAPI slots and pass to the pinned CLI through stdin.
  for(const [path,scope,pub] of [[ownPath,"exchange:"+ws,ownPublic],[recoveryPath,"recovery:"+ws,recoveryPublic]]){
    const identity=readFileSync(path);try{storeSlot(path,identity,scope);}finally{identity.fill(0);}
    assert.equal(publicOfSlot(path),pub);rmSync(path);
  }
  check("windows: original exchange and recovery keys stored with actual DPAPI",protectedSlots.size===2&&publicOfSlot(ownPath)===ownPublic&&publicOfSlot(recoveryPath)===recoveryPublic);
  check("windows: original raw exchange and recovery files absent",!(()=>{try{readFileSync(ownPath);return true;}catch(e){if(e.code!=="ENOENT")throw e;return false;}})()&&!(()=>{try{readFileSync(recoveryPath);return true;}catch(e){if(e.code!=="ENOENT")throw e;return false;}})());
  const protectedBlob=readFileSync(protectedSlots.get(ownPath).file);
  assert.throws(()=>dpapi("Unprotect",protectedBlob,"recovery:"+ws),/NATIVE_TEST_CLI_FAILED/);
  check("windows: DPAPI rejects wrong purpose entropy",true);
  const corruptedBlob=Buffer.from(protectedBlob);corruptedBlob[Math.floor(corruptedBlob.length/2)]^=1;
  assert.throws(()=>dpapi("Unprotect",corruptedBlob,"exchange:"+ws),/NATIVE_TEST_CLI_FAILED/);
  check("windows: DPAPI rejects altered protected key",true);
  const originalIdentity=unprotect(ownPath);let wrappedKey;
  try{wrappedKey=new Uint8Array(run(age,["-e","-r",recoveryPublic],originalIdentity));}finally{originalIdentity.fill(0);}

  same("backup: one direct package recipient",requireHybridCarrier(savedBytes,1),1);
  same("backup: one recovery envelope recipient",requireHybridCarrier(wrappedKey,1),1);
  function exactBackup(name,cipher,path){
    const plain=openFixture(cipher,path);
    try{check(name,plain.length===artifact.bytes.length&&hash(plain)===archiveDigest&&Buffer.from(plain).equals(Buffer.from(artifact.bytes)));}finally{plain.fill(0);}
  }
  function refuseBackup(name,cipher,path){
    const file=join(temp,"backup-refusal-"+(++seq));writeFileSync(file,cipher,{mode:0o600,flag:"wx"});
    let result,identity;
    try{
      if(protectedSlots.has(path))identity=unprotect(path);
      result=spawnSync(age,["-d","-i",identity?"-":path,file],{env,input:identity,stdio:[identity?"pipe":"ignore","pipe","pipe"],windowsHide:true,maxBuffer:2*1024*1024,timeout:30000});
      check(name,!result.error&&result.signal===null&&Number.isInteger(result.status)&&result.status>0&&Buffer.isBuffer(result.stdout));
    }finally{identity?.fill(0);result?.stdout?.fill(0);result?.stderr?.fill(0);rmSync(file,{force:true});}
  }
  const altered=data=>{const out=data.slice();out[out.length-1]^=1;return out;};
  try{
    exactBackup("backup: owner opens exact original archive",savedBytes,ownPath);
    refuseBackup("backup: recovery key alone cannot open package",savedBytes,recoveryPath);
    refuseBackup("backup: unrelated transfer key cannot open package",savedBytes,keys[1].path);
    refuseBackup("backup: unrelated transfer key cannot recover identity",wrappedKey,keys[1].path);
    refuseBackup("backup: corrupted recovery envelope refused",altered(wrappedKey),recoveryPath);
    rmSync(protectedSlots.get(ownPath).file);assert.throws(()=>readFileSync(ownPath),e=>e.code==="ENOENT");
    assert.throws(()=>unprotect(ownPath),e=>e.code==="ENOENT");
    check("windows: original DPAPI exchange slot removed and unavailable",true);
    check("backup: synthetic original identity file absent",true);
    const identity=openFixture(wrappedKey,recoveryPath);
    try{storeSlot(restoredPath,identity,"exchange:"+ws);}finally{identity.fill(0);}
    assert.throws(()=>readFileSync(restoredPath),e=>e.code==="ENOENT");
    check("windows: recovered key persisted only in DPAPI slot",true);
    check("windows: restored DPAPI key matches approved fingerprint",hash(publicOfSlot(restoredPath))===good.reviewed.plan.recipients[0].keySha256);
    same("backup: recovered identity has original public key",publicOfSlot(restoredPath),ownPublic);
    check("continuous: original identity absent throughout recovery",!(()=>{try{readFileSync(ownPath);return true;}catch(e){if(e.code!=="ENOENT")throw e;return false;}})());
    check("continuous: restored identity matches approved recipient fingerprint",hash(publicOfSlot(restoredPath))===good.reviewed.plan.recipients[0].keySha256);
    exactBackup("backup: recovered key opens exact original archive",savedBytes,restoredPath);
    refuseBackup("backup: corrupted package refused after recovery",altered(savedBytes),restoredPath);
    refuseBackup("backup: truncated package refused after recovery",savedBytes.slice(0,-1),restoredPath);
    report.observations.singleRecipientBackup={actualAge:true,originalArchiveSha256:archiveDigest,originalArchiveBytes:artifact.bytes.length,recipientCount:1,keyEnvelopeRecipientCount:1,backupCiphertextBytes:savedBytes.length,keyEnvelopeBytes:wrappedKey.length,originalKeyFileRemoved:true,exactPublicKeyRestored:true,exactOriginalBytesRecovered:true,actualDPAPI:false,independentPhysicalDevices:false,actualTrustedResolver:false,actualBackupKernelImport:false,syntheticKeys:true,additionalChecks:13,negativeControls:6};

    // The single-recipient carrier is the exact candidate D7 output.
    const restored={path:restoredPath,pub:ownPublic,binding:{recipientId:keys[0].binding.recipientId,bindingEpoch:"binding:restored",profile:H,keyVersion:"key:1",keySha256:hash(ownPublic),policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:agePin}};
    globalThis.indexedDB=new IDBFactory();
    const backupRuntime=await import(originalRuntimeUrl+"?single-recipient-backup-restored");
    const backupTarget=await connect(backupRuntime),backupReader=await connect(backupRuntime,readerId);
    await backupTarget.t1.createWorkspace({workspace_id:ws,profile:"personal"});
    const backupAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
    const empty=await snapshot(backupReader);
    check("restore-import: fresh original Workspace has no objects",empty.objects.length===0);
    const start={preview:previewCalls,commit:commitCalls,fail:decryptFailures,seal:sealCalls};
    const wrong=await makeHost(backupTarget,backupAuthority,keys[1],true);
    await assert.rejects(wrong.d7.previewInOriginalKernel({ciphertext:savedBytes}));
    check("restore-import: wrong key refused before Kernel preview",previewCalls===start.preview&&decryptFailures===start.fail+1);
    const deniedBackupHost=await makeHost(backupTarget,backupAuthority,restored,false);
    await assert.rejects(deniedBackupHost.d7.previewInOriginalKernel({ciphertext:altered(savedBytes)}));
    check("restore-import: tampered carrier refused before Kernel preview",previewCalls===start.preview&&decryptFailures===start.fail+2);
    const rejected=await deniedBackupHost.d7.previewInOriginalKernel({ciphertext:savedBytes});
    check("restore-import: recovered key reaches exact original Kernel preview",rejected.handle.package_digest===artifact.package_digest&&rejected.handle.semantic_digest===artifact.semantic_digest&&previewCalls===start.preview+1&&rejected.handle.allowed_modes.includes("merge"));
    await assert.rejects(deniedBackupHost.d7.commitInOriginalKernel({preview_token:rejected.handle.preview_token,package_digest:rejected.handle.package_digest,plan}));
    same("restore-import: denied review leaves original database unchanged",await snapshot(backupReader),empty);
    same("restore-import: no commit on denied review",commitCalls,start.commit);
    const restoredHost=await makeHost(backupTarget,backupAuthority,restored,true);
    const ready=await restoredHost.d7.previewInOriginalKernel({ciphertext:savedBytes});
    check("restore-import: new exact preview after denial",ready.handle.preview_token!==rejected.handle.preview_token&&ready.handle.package_digest===artifact.package_digest&&ready.handle.semantic_digest===artifact.semantic_digest&&previewCalls===start.preview+2);
    const restoredReceipt=await restoredHost.d7.commitInOriginalKernel({preview_token:ready.handle.preview_token,package_digest:ready.handle.package_digest,plan});
    check("restore-import: genuine original Kernel receipt",restoredReceipt.format==="iwxa.import.receipt"&&restoredReceipt.package_digest===artifact.package_digest&&restoredReceipt.semantic_digest===artifact.semantic_digest&&restoredReceipt.mode==="merge"&&commitCalls===start.commit+1);
    const restoredState=await snapshot(backupReader);
    same("restore-import: original signed reader sees exact source data",restoredState.object.object.data,{value:17});
    same("restore-import: exactly one imported object",restoredState.objects.length,1);
    const backupReopenedRuntime=await import(originalRuntimeUrl+"?single-recipient-backup-reopened");
    const backupReopenedReader=await connect(backupReopenedRuntime,readerId);
    same("restore-import: reopened original fixture runtime reads unchanged state",await snapshot(backupReopenedReader),restoredState);
    check("restore-import: original signed authority exercised; no new D7 seal",backupAuthority.proofCount>0&&sealCalls===start.seal&&commitCalls===start.commit+1&&(await indexedDB.databases()).map(d=>d.name).join(",")==="iwxa-local");
    report.observations.singleRecipientBackupImport={actualAge:true,actualPublicD7:true,actualOriginalKernelPreview:true,actualOriginalKernelImport:true,recipientCount:1,exactOriginalBytesRecovered:true,actualPrivateOwner:false,actualTrustedResolver:false,actualDPAPI:false,actualHumanReview:false,independentPhysicalDevices:false,originalReceipt:restoredReceipt,additionalChecks:12,wrongKeyDeniedBeforePreview:true,tamperedCarrierDeniedBeforePreview:true,deniedReviewNoEffect:true,successfulCommits:commitCalls-start.commit,signedProofs:backupAuthority.proofCount,newD7SealCalls:sealCalls-start.seal,substrate:"FAKE_INDEXEDDB",newRuntimeReadback:true};
    check("continuous: same saved ciphertext used for original preview and import",hash(savedBytes)===backupDigest&&ready.handle.package_digest===artifact.package_digest&&restoredReceipt.package_digest===artifact.package_digest);
    check("continuous: no replacement package seal after original D7 release",sealCalls===chainSealCount);
    check("continuous: original key remains absent after successful import",!(()=>{try{readFileSync(ownPath);return true;}catch(e){if(e.code!=="ENOENT")throw e;return false;}})());
    report.observations.continuousBackup={actualAge:true,actualPublicD7Seal:true,actualSignedExport:true,actualSignedReleaseAuthority:true,actualOriginalKernelImport:true,originalCiphertextSha256:own.ciphertextSha256,savedCiphertextSha256:backupDigest,importedCiphertextSha256:hash(savedBytes),archiveSha256:archiveDigest,packageDigest:artifact.package_digest,approvedRecipientFingerprint:good.reviewed.plan.recipients[0].keySha256,restoredRecipientFingerprint:hash(ownPublic),recipientCount:1,keyEnvelopeRecipientCount:1,originalKeyFileAbsent:true,exactOriginalBytesRecovered:true,replacementSeals:sealCalls-chainSealCount,successfulCommits:commitCalls-start.commit,actualPrivateOwner:false,actualTrustedResolver:false,actualDPAPI:false,actualHumanReview:false,independentPhysicalDevices:false,physicalDiskRestart:false,productAdopted:false,additionalChecks:7};
    for(const path of [ownPath,recoveryPath,restoredPath,protectedSlots.get(ownPath).file])assert.throws(()=>readFileSync(path),e=>e.code==="ENOENT");
    check("windows: original slot and all three raw key paths absent after import",true);
    report.actualDPAPI=true;
    for(const k of ["singleRecipientBackup","singleRecipientBackupImport","continuousBackup"])report.observations[k].actualDPAPI=true;
    report.observations.windowsDPAPI={actualDPAPI:true,actualAge:true,actualPrivateOwner:false,actualInstalledResolver:false,independentPhysicalDevices:false,scope:"CurrentUser",actualPublicD7:true,actualOriginalKernelImport:true,rawFixtureKeyFilesInitiallyUsed:true,originalProtectedSlotRemoved:true,restoredRawKeyFileWritten:false,sameCiphertext:true,checks:9};
  }finally{savedBytes.fill(0);backup.fill(0);wrappedKey.fill(0);}

  report.status="PASS_SCOPED_REAL_AGE_PUBLIC_D7_ORIGINAL_KERNEL";
}catch(e){
  report.status="FAIL";report.error={code:e.code??null,message:e.message,stack:e.stack};console.error(e);
}finally{
  for(const stop of subscriptions)stop();
  for(const server of servers){server.closeAllConnections();await new Promise(r=>server.close(r));}
  if(temp)rmSync(temp,{recursive:true,force:true});
  console.log("D7_K036_HYBRID_EXCHANGE_OBSERVATION "+JSON.stringify(report));
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+"\n");
  await new Promise((resolve,reject)=>process.stdout.write("",err=>err?reject(err):resolve()));
  await new Promise((resolve,reject)=>process.stderr.write("",err=>err?reject(err):resolve()));
  process.exit(report.status==="PASS_SCOPED_REAL_AGE_PUBLIC_D7_ORIGINAL_KERNEL"?0:1);
}
