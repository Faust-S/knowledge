#!/usr/bin/env node
// PUBLIC test only, derived solely from previously public probes.
// Real Windows age and DPAPI CurrentUser for ephemeral synthetic identities;
// public D7, original K036, signed TEST authority, fixture owner and review.
// No private code, private repository access, actual product or user data.
// No T2 source or runtime modification, no new grants, no persistent receipt owner.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {MessageChannel} from "node:worker_threads";
import {randomBytes} from "node:crypto";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,existsSync,cpSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,isAbsolute,extname,sep} from "node:path";
import {assembleSignedControlDist} from "./assemble-signed-control-dist.mjs";
import {materializeIntegrationHost} from "./real-kernel-e2e.mjs";
import {chromium} from "playwright";
import {HYBRID_D7_PROFILE as H,approvalDigest,sameBinding,requireHybridCarrier} from "../src/t3/d7-protection-binding.mjs";
import {createTrustedAgeExchange} from "../src/t3/age-protected-exchange.mjs";
import {createOriginalHybridD7SignedHost} from "../src/t3/d7-signed-native-host.mjs";
import {createOriginalKernelNativeRelay} from "../src/t3/original-kernel-native-relay.mjs";
import {createOriginalControlHttpHandler} from "../src/t3/original-control-http-handler.mjs";
import {createControlLoopbackOwner,createControlHybridAgeBinding,hasControlHybridAge} from "../src/t3/control-loopback-owner.mjs";
import {bindSignedOriginalKernelPort,createIsolatedKernelClient} from "../src/t3/origin-isolated-kernel-transport.mjs";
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
let origin="";const version="1.0.0";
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
let domain={config_schema_version:"1.0.0",config_version:"1.1.0",status:"active",domain_id:"qualification.iwxa.test",
  origin,local_store_name:"iwxa-local",workspace_profile:"personal",brand:{name:"Qualification"},
  runtime:{engine:"iwxa-kernel"},modules:passports.map(p=>({service_id:p.service_id,base_path:p.base_path})),
  enabled_profiles:["production"],enabled_capabilities:["T0","T1","T2"],
  handoff:{enabled:false,receive_path:"/iwxa/handoff/receive",allowed_origins:[],require_preview:true,default_expiry_seconds:3600},
  service_worker:{mode:"disabled",future_path:"/iwxa-sw.js",future_scope:"/"},
  diagnostics:{enabled:true},security:{},release:{}};
let plane={schema_version:"0.3.1",snapshot_id:"qualification-d7-recovery",resolver_id:"iwxa.test.control-plane",
  trusted_issuers:[],issuance_policies:[],services:passports.map(p=>({schema_version:"0.3.1",service_id:p.service_id,
    capability_control:"NONE",capability_ceiling:[],activation_any_of:[],operation_guards:[]}))};
const report={schema:"IWXA_PUBLIC_WINDOWS_D7_NATIVE_RELAY_LOST_ACK/1",status:"RUNNING",
  artifactId,archiveSha256,runtimeSha256,substrate:"EXACT_RELEASED_KERNEL_CHROMIUM_PERSISTENT_INDEXEDDB",
  actualAge:false,actualPrivateOwner:false,actualHumanReview:false,actualDPAPI:false,
  physicalBrowser:false,physicalDiskRestart:false,coldBrowserRestart:false,actualChromium:false,actualBrowserIndexedDB:false,compiledAppShell:false,productionActivation:false,checks:[],observations:{}};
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
    importPreview:(...a)=>operation("t2.importPreview",a),
    importCommit:(...a)=>operation("t2.importCommit",a),
    importCancel:(...a)=>operation("t2.importCancel",a),
  });
}
const exportOptions={workspaces:[ws],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
const plan={mode:"merge",target_workspace:ws,include_workspaces:[ws],include_history:true,
  include_relations:true,include_assets:true,conflict:"fail"};
const realFetch=globalThis.fetch.bind(globalThis);
const servers=new Set(),subscriptions=new Set(),ports=new Set(),browserContexts=new Set();
function zipMember(path,member){
  return execFileSync("python",["-c","import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",path,member],{maxBuffer:16*1024*1024});
}
let temp;
try{
  check('actual Windows platform',process.platform==='win32'&&process.arch==='x64');
  check("exact accepted kernel ZIP",hash(readFileSync(archive))===archiveSha256);
  const members=execFileSync('python',['-c','import zipfile,sys;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))',archive],{encoding:'utf8',maxBuffer:1024*1024}).trim().split(/\r?\n/);
  const candidates=members.filter(p=>/(^|\/)_iwxa\/runtime\/0\.3\.6\/runtime\.js$/.test(p));
  same("one original runtime member",candidates.length,1);
  const bytes=zipMember(archive,candidates[0]);
  check("exact accepted original runtime bytes",hash(bytes)===runtimeSha256);
  const current=JSON.parse(zipMember(archive,candidates[0].replace(/runtime\/0\.3\.6\/runtime\.js$/,"current.json")).toString("utf8"));
  same("original active pointer",[current.runtime_version,current.contract_version],["0.3.6","1.3.0"]);
  temp=mkdtempSync(join(tmpdir(),"iwxa-d7-hybrid-exchange-"));
  // Test-only trusted local pages, serving exact original Kernel bytes.
  // Browser-native fetch, Web Locks, IndexedDB and crypto remain unmodified.
  // No fixture DB, fake timers, injected signer or private product code.
  let compiledOutput=null,compiledControl=null;
  const kernelServer=createServer(async(req,res)=>{
    const pathname=new URL(req.url,origin).pathname;
    const send=(status,type,body)=>{res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(body);};
    if(req.headers.host!==new URL(origin).host)return send(403,"text/plain","DENIED");
    if(compiledControl&&await compiledControl(req,res))return;
    if(req.method!=="GET")return send(403,"text/plain","DENIED");
    if(compiledOutput&&(/^(?:\/_iwxa\/|\/workspace\/assets\/)/.test(pathname)||pathname==="/workspace/favicon.ico")){
      const file=resolve(compiledOutput,"."+pathname);
      if(file.startsWith(compiledOutput+sep)&&!pathname.includes("..")&&!pathname.endsWith(".map")&&existsSync(file)&&statSync(file).isFile()){
        const types={".js":"text/javascript",".mjs":"text/javascript",".json":"application/json",".css":"text/css",".svg":"image/svg+xml",".wasm":"application/wasm",".ico":"image/x-icon",".png":"image/png",".woff2":"font/woff2"};
        return send(200,types[extname(file)]??"application/octet-stream",readFileSync(file));
      }
    }
    if(pathname==="/_iwxa/runtime/0.3.6/runtime.js")return send(200,"text/javascript",bytes);
    if(pathname==="/_iwxa/current.json")return send(200,"application/json",JSON.stringify(current));
    if(pathname==="/_iwxa/domain.json")return send(200,"application/json",JSON.stringify(domain));
    if(pathname==="/_iwxa/security/capability-control-plane.json")return send(200,"application/json",JSON.stringify(plane));
    const p=passports.find(row=>pathname==="/_iwxa/services/"+row.service_id+".json");
    if(p)return send(200,"application/json",JSON.stringify(p));
    if(passports.some(p=>pathname===p.base_path))return send(200,"text/html; charset=utf-8","<!doctype html><meta charset=utf-8><title>Public K036 browser qualification</title>");
    return send(404,"text/plain","NOT_FOUND");
  });
  servers.add(kernelServer);
  await new Promise((resolve,reject)=>{kernelServer.once("error",reject);kernelServer.listen(0,"127.0.0.1",resolve);});
  origin="http://127.0.0.1:"+kernelServer.address().port;
  domain.origin=origin;
  const launch=async (profile,acceptDownloads=false)=>{
    const context=await chromium.launchPersistentContext(join(temp,profile),{
      headless:true,serviceWorkers:"block",acceptDownloads,
    });
    browserContexts.add(context);
    const page=context.pages()[0]||await context.newPage();
    await page.goto(origin+"/writer/",{waitUntil:"domcontentloaded"});
    const native=await page.evaluate(async()=>{
      const response=await fetch("/_iwxa/runtime/0.3.6/runtime.js");
      if(!response.ok)throw Error("RUNTIME_HTTP_FAILED");
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await response.arrayBuffer())),v=>v.toString(16).padStart(2,"0")).join("");
      return {secure:isSecureContext,locks:typeof navigator.locks?.request==="function",idb:typeof indexedDB?.open==="function",digest};
    });
    assert.deepEqual(native,{secure:true,locks:true,idb:true,digest:runtimeSha256});
    return {context,page};
  };
  const closeProfile=async holder=>{await holder.context.close();browserContexts.delete(holder.context);};
  let sessionSeq=0;
  const connect=async(holder,id=serviceId)=>{
    // Each service has its original passport path. Separate pages are used
    // even within a persistent profile; no shared fake client/session map.
    const page=await holder.context.newPage();
    await page.goto(origin+passports.find(p=>p.service_id===id).base_path,{waitUntil:"domcontentloaded"});
    const name="qualification-session-"+(++sessionSeq);
    const info=await page.evaluate(async({name,id,domain,current,origin})=>{
      const runtime=await import("/_iwxa/runtime/0.3.6/runtime.js");
      const k=await runtime.connect({service_id:id,required_levels:["T1","T2"]},{domain,current,origin});
      globalThis[name]=k;
      return {runtime_version:k.runtime_version,contract_version:k.contract_version,service_id:k.service_id,
        mode:k.mode,granted_operations:k.granted_operations};
    },{name,id,domain,current,origin});
    async function invoke(level,method,args){
      const values=method==="importPreview"?[Array.from(args[0]),...args.slice(1)]:args;
      const r=await page.evaluate(async({name,level,method,values})=>{
        const k=globalThis[name];
        if(method==="importPreview")values[0]=new Uint8Array(values[0]);
        const value=await k[level][method](...values);
        return method==="exportPackage"?{...value,bytes:Array.from(value.bytes)}:value;
      },{name,level,method,values});
      return method==="exportPackage"?{...r,bytes:new Uint8Array(r.bytes)}:r;
    }
    const methods=(level,names)=>Object.fromEntries(names.map(method=>[method,(...args)=>invoke(level,method,args)]));
    return {...info,t1:methods("t1",["createWorkspace","commitObjectGraph","getWorkspace","getObject","listObjects","listEventsSince"]),
      t2:methods("t2",["exportPackage","importPreview","importCommit","importCancel"])};
  };
  const sourceRuntime=await launch("source-profile");
  report.actualChromium=true;report.actualBrowserIndexedDB=true;report.physicalBrowser=true;
  check("actual Chromium secure context uses original runtime and native Web Locks and IndexedDB",true);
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

  // Public test custody only: exact official Windows binaries, real system
  // DPAPI, no persisted clear identity. All identities generated on runner.
  const age=process.env.IWXA_D7_AGE,keygen=process.env.IWXA_D7_KEYGEN;
  const agePin="9524968f96e3295ff5366c722aa60270e6833f3e4f6886660558fba34fc377a7";
  const keygenPin="79a2c0a7be8146525a883ce1e2614289f158bc33607e4d5d7f9b4cad6056ef43";
  for(const [exe,pin] of [[age,agePin],[keygen,keygenPin]])check("exact native binary "+pin.slice(0,8),
    typeof exe==="string"&&isAbsolute(exe)&&hash(readFileSync(exe))===pin);
  const osKeys=["PATH","Path","SystemRoot","WINDIR","USERPROFILE","APPDATA","LOCALAPPDATA","HOMEDRIVE","HOMEPATH","PSModulePath","ComSpec","ProgramData","PATHEXT","TEMP","TMP","HOME"];
  const env={...Object.fromEntries(osKeys.filter(k=>typeof process.env[k]==="string").map(k=>[k,process.env[k]])),AGE_PQC_REQUIRED:"YES"};
  const powershell=join(process.env.SystemRoot??"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  function run(exe,args,input){
  const r=spawnSync(exe,args,{env,input,stdio:["pipe","pipe","pipe"],windowsHide:true,maxBuffer:16*1024*1024,timeout:30000});
  r.stderr?.fill(0);
  if(r.error||r.signal||r.status===null||!Buffer.isBuffer(r.stdout)){r.stdout?.fill(0);throw Error("OS_PROCESS_UNAVAILABLE");}
  if(r.status!==0){r.stdout.fill(0);throw Error("OS_PROCESS_REJECTED");}
  return r.stdout;
}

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

  for(const exe of [age,keygen])same("native age release version",run(exe,["--version"]).toString().trim(),"v1.4.0");
  const keys=Array.from({length:3},(_,i)=>{
    const identity=run(keygen,["-pq=true"]);
    try{
      const pub=run(keygen,["-y"],identity).toString("utf8").trim();
      assert.equal(pub.length,1959);
      const scope="public-fixture:"+i,path=join(temp,"fixture-"+i+".dpapi");
      const wrapped=dpapi("Protect",identity,scope);
      assert.ok(wrapped.length>0&&!wrapped.equals(identity)&&!wrapped.includes(identity),"DPAPI_WRAPPING_REQUIRED");
      writeFileSync(path,wrapped,{flag:"wx"});
      const binding={recipientId:"recipient:"+i,bindingEpoch:"binding:1",profile:H,keyVersion:"key:1",
        keySha256:hash(pub),policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:agePin};
      return {path,scope,pub,binding};
    }finally{identity.fill(0);}
  });
  check("three independently generated hybrid recipients",new Set(keys.map(k=>k.pub)).size===3);
  for(const k of keys){
    const identity=dpapi("Unprotect",readFileSync(k.path),k.scope);
    try{assert.equal(run(keygen,["-y"],identity).toString("utf8").trim(),k.pub);}finally{identity.fill(0);}
  }
  check("actual DPAPI protected and reopened all three synthetic identities",true);
  assert.throws(()=>dpapi("Unprotect",readFileSync(keys[0].path),keys[1].scope),/OS_PROCESS_REJECTED/);
  check("actual DPAPI rejects wrong synthetic purpose entropy",true);
  report.actualDPAPI=true;
  const recipients=keys.slice(0,2).map(({binding:b})=>({recipientId:b.recipientId,keyVersion:b.keyVersion,keySha256:b.keySha256}));
  let seq=0,dpapiDecryptions=0;
  const encrypt=data=>new Uint8Array(run(age,["-e",...keys.slice(0,2).flatMap(k=>["-r",k.pub])],data));
  let decryptFailures=0;
  const decrypt=(data,k)=>{
    let identity,p;
    try{
      identity=dpapi("Unprotect",readFileSync(k.path),k.scope);dpapiDecryptions++;
      p=join(temp,"fixture-cipher-"+(++seq));writeFileSync(p,data,{flag:"wx"});
      const out=run(age,["-d","-i","-",p],identity);
      return new Uint8Array(out.buffer,out.byteOffset,out.byteLength);
    }catch(e){decryptFailures++;if(e.message==="OS_PROCESS_REJECTED")throw Error("NATIVE_TEST_CLI_FAILED");throw e;}
    finally{identity?.fill(0);if(p)rmSync(p,{force:true});}
  };
  let sealCalls=0,commitCalls=0,reviewCalls=0,previewCalls=0,cancelCalls=0;
  const makeHost=async(client,auth,key,approve,afterSeal=null,dropCommitAck=false,dynamicExport=false,nativeOnly=null)=>{
    const rawKernel=nativeOnly?client:publicFacade(client),selected=key.binding;
    const createNativeOwner=({verifyHumanApproval,originalKernel,readPersistedImport})=>{
      let prepared=null;
      const previews=new Map();
      const evidence=q=>({profile:H,protectionBinding:{...selected},ciphertextSha256:q.ciphertextSha256});
      return {
        protectionProfile:H,maxArchiveBytes:32*1024*1024,
        async currentRecipient(){return {...selected};},
        async prepareSeal(q){
          assert.equal(q.profile,H);assert.equal(q.workspaceId,ws);
          if(dynamicExport){assert.ok(hex(q.archiveSha256)&&Number.isSafeInteger(q.archiveSize)&&q.archiveSize>0);}
          else{assert.equal(q.archiveSha256,archiveDigest);assert.equal(q.archiveSize,artifact.bytes.length);}
          prepared={...q,status:"READY",format:"age-encryption.org/v1",planRef:"plan:fixture:"+(++seq),
            sourceExportRef:"export:fixture",sourceRevisionRef:"revision:fixture",
            policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:agePin,expiresAt:Date.now()+120000,
            recipients:structuredClone(recipients),recipientIds:recipients.map(r=>r.recipientId)};
          return structuredClone(prepared);
        },
        async revalidateSeal(){assert.ok(prepared);return structuredClone(prepared);},
        async seal(q){
          const intent={operation:"SEAL",plan:q.protectionPlan};
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),false);
          if(dynamicExport){assert.equal(hash(q.archiveBytes),prepared.archiveSha256);assert.equal(q.archiveBytes.length,prepared.archiveSize);}
          else assert.deepEqual(new Uint8Array(q.archiveBytes),artifact.bytes);
          const ciphertext=encrypt(q.archiveBytes);sealCalls++;
          if(afterSeal!==null)await afterSeal(ciphertext,q);
          return {format:"age-encryption.org/v1",profile:H,planRef:q.protectionPlan.planRef,
            approvalDigest:q.approvalDigest,archiveSha256:hash(q.archiveBytes),recipientIds:q.recipientIds,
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
          const cancelled=await originalKernel.importCancel(q.preview_token);previews.delete(q.preview_token);if(cancelled)cancelCalls++;
          return {...evidence(q),approvalDigest:q.approvalDigest,cancelled};
        },
        async readbackInOriginalKernel(q){return readPersistedImport(q);}
      };
    };
    const owner=await createOriginalHybridD7SignedHost({kernel:rawKernel,access:auth.access,createNativeOwner,
      resolveExportPlan:async()=>{throw Error("FIXTURE_RESOLVER_NOT_USED");},
      resolveLocalRecipient:async()=>{throw Error("FIXTURE_CUSTODY_NOT_USED");},
      confirmNativeHuman:async q=>{
        reviewCalls++;assert.equal(q.context.workspace_id,ws);
        assert.equal(await approvalDigest(q.intent),q.approvalDigest);
        return {status:approve?"CONFIRMED":"DENIED",approvalDigest:q.approvalDigest,contextEpoch:q.contextEpoch};
      },
      currentEpoch:()=>1,isHostActive:nativeOnly?.isHostActive??(()=>true),clock:Date.now});
    if(nativeOnly)return {owner}; // no test-page Kernel bridge, Node MessageChannel or extra HTTP server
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
    const signed=createSubjectKernelBinding({kernel:rawKernel,access:auth.access,clock:Date.now});
    const ch=new MessageChannel();
    let lostCommitReceipt=null,active=true;
    const receiver=bindSignedOriginalKernelPort({port:ch.port1,isActive:()=>active,
      createSignedFacade:()=>signed,selectedWorkspaceContext:()=>auth.access.currentContext(),
      nativeD7Request:async(verb,payload)=>{
        const response=await control.nativeD7Request(verb,payload);
        if(dropCommitAck&&verb==="age.commitImport"){
          // Drop the reply only AFTER the original browser Kernel commit
          // and original Control have completed, not a synthetic receipt.
          assert.equal(response.receipt?.format,"iwxa.import.receipt");
          lostCommitReceipt=response.receipt;
          active=false;receiver.invalidate();
        }
        return response;
      }});
    const realm=createIsolatedKernelClient({port:ch.port2,isActive:()=>active});
    ports.add(()=>{realm.close();receiver.close();});
    const stop=control.subscribeSignedAccessInvalidation(()=>receiver.invalidate());subscriptions.add(stop);
    const request=(verb,payload)=>realm.invoke("nativeD7Request",verb,payload);
    const availability=await request("available",{});
    assert.equal(hasControlHybridAge(availability),true);
    const binding=createControlHybridAgeBinding({request,availability,
      trustedSelectedWorkspace:()=>realm.invoke("selectedWorkspaceContext","getWorkspace"),
      confirmRequest:async q=>{const {approvalDigest:d,...intent}=q;assert.equal(await approvalDigest(intent),d);return true;}});
    const newD7=()=>createTrustedAgeExchange({kernel:{
      hasOperation:op=>op==="t1.getWorkspace"&&rawKernel.hasOperation(op),
      getWorkspace:id=>realm.invoke("getWorkspace",id)},...binding,isHostActive:()=>active});
    return {d7:newD7(),newD7,owner,request,lostCommitReceipt:()=>lostCommitReceipt};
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
  await assert.rejects(sourceHost.request("age.open",{profile:H,ciphertext:sealed.ciphertext}),{code:"T3_D7_NATIVE_PLAINTEXT_PRIVATE"});
  check("actual isolated MessagePort refuses raw plaintext",true);
  report.actualAge=true;
  // Independent persistent Chromium profile, same exact original runtime.
  const targetRuntime=await launch("recipient-profile");
  const target=await connect(targetRuntime),reader=await connect(targetRuntime,readerId);
  await target.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const receiveAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  // The independent reader must issue proofs at the actual operation time.
  // The support helper defaults to a frozen fixture clock; a long browser
  // witness otherwise produces expired 60-second proofs.
  const readAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,clock:Date.now,
    operations:["t1.getWorkspace","t1.getObject","t1.listObjects","t1.listEventsSince"]});
  const snapshot=async (c,authority=readAuthority)=>{
    const signed=createSubjectKernelBinding({kernel:publicFacade(c),access:authority.access,clock:Date.now});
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
  // Complete Chromium shutdown; reopen exactly the same disk profile.
  await closeProfile(targetRuntime);
  check("recipient Chromium context closed before independent restart",true);
  const reopenedRuntime=await launch("recipient-profile");
  const reopenedReader=await connect(reopenedRuntime,readerId);
  report.coldBrowserRestart=true;
  same("cold Chromium profile reads same committed original IndexedDB",await snapshot(reopenedReader),after);
  const reopenedTarget=await connect(reopenedRuntime);
  const recoveredHost=await makeHost(reopenedTarget,receiveAuthority,keys[1],true);
  same("exact recovery unavailable remains UNKNOWN",await recoveredHost.newD7().readbackInOriginalKernel({
    preview_token:p.handle.preview_token,package_digest:p.handle.package_digest,semantic_digest:p.handle.semantic_digest,
    mode:"merge",ciphertextSha256:sealed.ciphertextSha256}),{status:"OUTCOME_UNKNOWN"});
  same("readback causes no new original effect",await snapshot(reopenedReader),after);
  check("one original recipient database and one successful import",commitCalls===1&&
    (await reopenedRuntime.page.evaluate(async()=> (await indexedDB.databases()).map(d=>d.name).sort())).join(",")==="iwxa-local");
  check("genuine signed original D1 proofs exercised",sender.proofCount>0&&receiveAuthority.proofCount>0&&readAuthority.proofCount>0);
  report.observations.exchange={profile:H,ciphertextBytes:sealed.ciphertext.length,
    ciphertextSha256:sealed.ciphertextSha256,recipientCount:2,sealCalls,previewCalls,commitCalls,reviewCalls,
    signedSenderProofs:sender.proofCount,signedRecipientProofs:receiveAuthority.proofCount,signedReaderProofs:readAuthority.proofCount,
    exactReceipt:receipt,actualPrivateOwner:false,actualHumanReview:false,actualDPAPI:true,
    sourceExportResolver:"FIXTURE",lostAckRecovery:"OUTCOME_UNKNOWN"};
  // A distinct recipient profile receives the same authentic carrier.
  // The original Kernel commits, but the isolated acknowledgement is lost.
  const lostRuntime=await launch("recipient-lost-ack-profile");
  const lostTarget=await connect(lostRuntime),lostReader=await connect(lostRuntime,readerId);
  await lostTarget.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  same("lost-ACK recipient profile independently starts empty",(await snapshot(lostReader)).objects.length,0);
  const lostHost=await makeHost(lostTarget,receiveAuthority,keys[1],true,null,true);
  const lostPreview=await lostHost.d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  const lostArgs={preview_token:lostPreview.handle.preview_token,package_digest:lostPreview.handle.package_digest,plan};
  const priorCommits=commitCalls;
  await assert.rejects(lostHost.d7.commitInOriginalKernel(lostArgs),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
  check("actual original browser import committed exactly once before isolated acknowledgement loss",
    commitCalls===priorCommits+1&&lostHost.lostCommitReceipt()?.package_digest===artifact.package_digest);
  await assert.rejects(lostHost.d7.commitInOriginalKernel(lostArgs));
  check("disconnected D7 cannot replay consumed original commit",commitCalls===priorCommits+1);
  const lostAfter=await snapshot(lostReader);
  same("lost-ACK original browser recipient has exactly one committed object",lostAfter.objects.length,1);
  same("lost-ACK original browser recipient sees expected object",lostAfter.object.object.data,{value:17});
  await closeProfile(lostRuntime);
  const lostReopened=await launch("recipient-lost-ack-profile");
  const lostColdReader=await connect(lostReopened,readerId);
  same("cold browser restart preserves actual lost-ACK committed effects",await snapshot(lostColdReader),lostAfter);
  const lostColdTarget=await connect(lostReopened);
  const lostColdHost=await makeHost(lostColdTarget,receiveAuthority,keys[1],true);
  same("fresh D7 cannot infer exact receipt without durable owner evidence",
    await lostColdHost.d7.readbackInOriginalKernel({preview_token:lostPreview.handle.preview_token,
      package_digest:lostPreview.handle.package_digest,semantic_digest:lostPreview.handle.semantic_digest,
      mode:"merge",ciphertextSha256:sealed.ciphertextSha256}),{status:"OUTCOME_UNKNOWN"});
  same("independent cold readback never repeats original write",await snapshot(lostColdReader),lostAfter);
  check("exactly one commit in each independent recipient browser profile",commitCalls===2);
  report.observations.browser={actualChromium:true,actualBrowserIndexedDB:true,distinctPersistentProfiles:3,
    coldBrowserRestarts:2,actualCompiledAppShell:false,actualBrowserMessagePort:false,
    originalRuntimeSha256:runtimeSha256,normalCommitCount:1,lostAckCommitCount:1,
    exactLostAckReceiptObservedByHarness:true,recipientReceiptRecovered:false,coldReadback:"OUTCOME_UNKNOWN",replayed:false};
    // Direct original signed Host, independently of the outer D7 client.
  // Real TEST signed status changes only after actual age has completed.
  // New temporary authority and deliberate approval, not an automatic retry.
  const lateAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace"]});
  let withheld=null,withheldSha256=null,withheldBytes=0,postProviderCalls=0;
  const late=await makeHost(writer,lateAuthority,keys[0],true,async ciphertext=>{
    postProviderCalls++;
    withheld=ciphertext;withheldSha256=hash(ciphertext);withheldBytes=ciphertext.length;
    assert.equal(requireHybridCarrier(ciphertext,2),2);
    const plain=decrypt(ciphertext,keys[1]);
    try{assert.deepEqual(plain,artifact.bytes);}finally{plain.fill(0);}
    lateAuthority.revoke();
  });
  const port=late.owner.ageOwner,expected={profile:H,workspaceId:ws,archiveSha256:archiveDigest,archiveSize:artifact.bytes.length};
  const approvedPlan=await port.prepareSeal(expected),intent={operation:"SEAL",plan:approvedPlan};
  const digest=await approvalDigest(intent);
  await late.owner.authorizeAgeSeal({contextEpoch:1,intent,approvalDigest:digest});
  const beforeSeal=sealCalls,beforeReview=reviewCalls,beforeProof=lateAuthority.proofCount;
  const beforeContext=await lateAuthority.access.currentContext();
  const invocation={...expected,archiveBytes:artifact.bytes,protectionPlan:approvedPlan,recipientIds:approvedPlan.recipientIds,approvalDigest:digest};
  await assert.rejects(port.seal(invocation),{code:"T3_ACCESS_NOT_PERMITTED"});
  check("real age produced valid exact original K036 ciphertext before independent signed revocation",postProviderCalls===1&&sealCalls===beforeSeal+1&&withheldBytes>0&&hex(withheldSha256));
  check("native Host withheld completed ciphertext and cleared its returned buffer",withheld instanceof Uint8Array&&withheld.every(v=>v===0));
  same("signed context unchanged during independent status revocation",await lateAuthority.access.currentContext(),beforeContext);
  check("original signed final-release evaluation made fresh proof",lateAuthority.proofCount>beforeProof);
  await assert.rejects(port.seal(invocation),{code:"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED"});
  check("late denial does not repeat age or request another human approval",sealCalls===beforeSeal+1&&reviewCalls===beforeReview);
  same("late source denial does not alter original recipient effects",await snapshot(reopenedReader),after);
  report.observations.finalRelease={status:"DENIED_AFTER_REAL_AGE_AND_SIGNED_REVOCATION",ciphertextBytes:withheldBytes,
    ciphertextSha256:withheldSha256,actualAge:true,actualOriginalKernelExport:true,actualOriginalSignedAccess:true,
    originalContextUnchanged:true,providerCalls:postProviderCalls,additionalHumanReviews:reviewCalls-beforeReview,
    returnedCiphertext:false,ownedCiphertextBufferCleared:true,actualPrivateOwner:false,actualHumanReview:false,actualDPAPI:true};
  check("real DPAPI supplied identity for each actual age decrypt attempt",dpapiDecryptions>=7);
  report.observations.windows={platform:process.platform,arch:process.arch,actualDPAPI:true,scope:"CurrentUser",syntheticIdentityCount:3,dpapiDecryptions,actualMessageChannel:true,actualOriginalControlHttp:true,privateOwner:false,installedProduct:false};
  // Additional, independent experiment with the actual compiled AppShell,
  // actual cross-origin browser MessagePort, public test owner and real K036.
  // The native owner uses the previously qualified trusted browser test
  // bridge, NOT a claim that the installed private relay supports D7.
  const assembledSource=join(temp,"compiled-original-source");
  mkdirSync(assembledSource);
  execFileSync("python",["-c",`import zipfile,sys,pathlib
root=pathlib.Path(sys.argv[2])
with zipfile.ZipFile(sys.argv[1]) as z:
 for item in z.infolist():
  parts=pathlib.PurePosixPath(item.filename).parts
  if "_iwxa" not in parts or item.is_dir(): continue
  rel=parts[parts.index("_iwxa"):]
  assert len(rel)>1 and all(x not in ("..",".") for x in rel) and "\\\\" not in item.filename
  dest=root.joinpath(*rel);dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(z.read(item))
`,archive,assembledSource],{maxBuffer:1024*1024});
  const host=materializeIntegrationHost(assembledSource,origin);
  host.domain.runtime.kernel_release="0.3.6";host.domain.runtime.runtime_version="0.3.6";
  host.workspaceConfig.host.required_runtime_version="0.3.6";
  host.workspaceConfig.host.required_contract_version="1.3.0";
  const appService=host.passport.service_id;
  // The compiled UI has NO raw T2 import grant. The independent test native
  // owner retains the original recipient writer service and signed authority.
  host.passport.permissions.packages.import=false;
  host.domain.security.allowed_object_classes.push(schema);
  for(const row of [host.passport.input_object_types,host.passport.output_object_types,
    host.passport.permissions.objects.read,host.passport.permissions.objects.write])row.push(schema);
  host.passport.schemas[schema]=declaration;
  host.domain.modules.push(...passports.slice(0,2).map(p=>({service_id:p.service_id,base_path:p.base_path})));
  host.controlPlane.services.push(...plane.services.filter(p=>[serviceId,readerId].includes(p.service_id)));
  const compiledPassports=[host.passport,...passports.slice(0,2)];
  const put=(path,content)=>{const dest=join(assembledSource,path);mkdirSync(resolve(dest,".."),{recursive:true});
    writeFileSync(dest,typeof content==="string"?content:JSON.stringify(content));};
  put("_iwxa/domain.json",host.domain);put("workspace/workspace.config.json",host.workspaceConfig);
  put("_iwxa/security/capability-control-plane.json",host.controlPlane);
  const catalog=compiledPassports.map(p=>{
    const file="_iwxa/services/"+p.service_id+".json",serialized=JSON.stringify(p);put(file,serialized);
    return {service_id:p.service_id,service_version:p.service_version,base_path:p.base_path,
      supported_levels:p.supported_levels,file,sha256:hash(serialized)};
  });
  put("_iwxa/service-catalog.json",{count:catalog.length,entries:catalog});
  put("workspace/index.html","<!doctype html><title>Original T2 source</title>");
  cpSync(join(root,"public/favicon.ico"),join(assembledSource,"workspace/favicon.ico"));
  const assembledPath=join(temp,"compiled-one-dist");
  // Existing explicit desktop Control-only profile; the actual public
  // browser build has no WebGPU Worker. Do not disable the packager's
  // verification or pretend an incomplete browser BLI module is valid.
  const assembled=assembleSignedControlDist({t2Dist:assembledSource,t3Build:join(root,"dist"),
    outputDir:assembledPath,installedOriginalAdminD3:true,desktopAdminControlOnly:true});
  check("original assembler accepts exact qualified Kernel and actual compiled T3",assembled.original_runtime_unchanged===true&&
    assembled.original_qualified_artifact===artifactId&&assembled.origin===origin);
  same("assembled original K036 runtime bytes unchanged",hash(readFileSync(join(assembledPath,"_iwxa/runtime/0.3.6/runtime.js"))),runtimeSha256);
  compiledOutput=assembledPath;
  domain=JSON.parse(readFileSync(join(compiledOutput,"_iwxa/domain.json"),"utf8"));
  plane=JSON.parse(readFileSync(join(compiledOutput,"_iwxa/security/capability-control-plane.json"),"utf8"));
  let uiOrigin="",relayQualificationService=null;
  const uiServer=createServer((req,res)=>{
    const pathname=new URL(req.url,uiOrigin).pathname;
    const send=(status,type,body)=>{res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store",
      "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; worker-src 'self' blob:; frame-src "+origin+"; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});res.end(body);};
    if(req.headers.host!==new URL(uiOrigin).host||req.method!=="GET")return send(403,"text/plain","DENIED");
    if(pathname==="/workspace/relay-qualification.html"&&relayQualificationService)return send(200,"text/html; charset=utf-8","<!doctype html><meta charset=utf-8><title>Public relay qualification</title>");
    if(pathname==="/workspace/t3-isolated-ui.json")return send(200,"application/json",JSON.stringify({
      schema:"IWXA_T3_ISOLATED_WORKSPACE_UI/1",kernel_origin:origin,service_id:relayQualificationService??appService}));
    if(pathname==="/workspace/"||pathname==="/workspace/isolated-signed-workspace.html")
      return send(200,"text/html; charset=utf-8",readFileSync(join(compiledOutput,"workspace/isolated-signed-workspace.html")));
    if(pathname==="/_iwxa/domain.json"||pathname==="/_iwxa/domain-shell.json"){
      const d=JSON.parse(readFileSync(join(compiledOutput,pathname.slice(1)),"utf8"));d.origin=uiOrigin;
      if(d.domain?.origin)d.domain.origin=uiOrigin;if(d.runtime?.origin)d.runtime.origin=uiOrigin;
      return send(200,"application/json",JSON.stringify(d));
    }
    if(pathname==="/workspace/workspace.config.json")return send(200,"application/json",readFileSync(join(compiledOutput,pathname.slice(1))));
    if(pathname.startsWith("/workspace/assets/")||pathname==="/workspace/favicon.ico"){
      const file=resolve(compiledOutput,"."+pathname);
      if(file.startsWith(compiledOutput+sep)&&!pathname.includes("..")&&!pathname.endsWith(".map")&&existsSync(file)&&statSync(file).isFile()){
        const types={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".wasm":"application/wasm",".ico":"image/x-icon",".png":"image/png",".woff2":"font/woff2"};
        return send(200,types[extname(file)]??"application/octet-stream",readFileSync(file));
      }
    }
    return send(404,"text/plain","NOT_FOUND");
  });
  servers.add(uiServer);await new Promise((ok,bad)=>{uiServer.once("error",bad);uiServer.listen(0,"127.0.0.1",ok);});
  uiOrigin="http://127.0.0.1:"+uiServer.address().port;
  const compiledRuntime=await launch("compiled-first-restore-profile");
  const nativeTarget=await connect(compiledRuntime),nativeReader=await connect(compiledRuntime,readerId);
  const authOps=["t1.getWorkspace","t1.getObject","t1.listObjects","t1.listEventsSince",
    "t2.importPreview","t2.importCommit","t2.importCancel"];
  const uiAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:authOps});
  const nativeHost=await makeHost(nativeTarget,uiAuthority,keys[1],true);
  const bearer=randomBytes(32).toString("base64url"),invalidations=new Set();
  compiledControl=createOriginalControlHttpHandler({origin,token:bearer,uiOrigin,serviceId:appService,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{invalidations.add(fn);return()=>invalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:({scope,operation})=>scope==="kernel"&&authOps.some(op=>op.slice(3)===operation)?uiAuthority.access:null,
    nativeD7PortFor:async()=>nativeHost.owner});
  const app=await compiledRuntime.context.newPage();
  const errors=[],dialogs=[];
  app.on("pageerror",e=>errors.push(String(e.message).slice(0,200)));
  app.on("dialog",async d=>{dialogs.push(d.message().slice(0,250));await d.accept();});
  const uiStep=async(name,fn)=>{
    try{const result=await fn();console.log("COMPILED_D7_STEP",name);return result;}
    catch(e){
      const diagnostic=await app.evaluate(()=>({root:document.getElementById("root")?.innerText?.slice(0,1500),
        code:document.getElementById("root")?.getAttribute("data-t3-error-code"),
        stage:document.getElementById("root")?.getAttribute("data-t3-error-stage"),
        imports:document.querySelector('[data-testid="import-view"]')?.getAttribute("data-import-state")})).catch(()=>null);
      console.log("COMPILED_D7_DIAGNOSTIC "+JSON.stringify({name,diagnostic,errors}));
      throw e;
    }
  };
  await uiStep("launch actual compiled signed entry",()=>app.goto(uiOrigin+"/workspace/isolated-signed-workspace.html#"+bearer));
  await uiStep("compiled first restore surface",()=>app.getByTestId("t3-d7-first-run-exchange").waitFor({state:"visible",timeout:45000}));
  check("actual compiled first-run AppShell selected hybrid owner",await app.getByTestId("import-age-protected").isVisible());
  check("compiled native restore available while ordinary UI raw import remains disabled",
    await app.getByTestId("import-file").isDisabled()&&await app.getByTestId("import-age-file").isEnabled());
  check("separate UI origin hides raw Kernel and erases bearer",
    await app.evaluate(()=>typeof window.IWXA)==="undefined"&&!new URL(app.url()).hash.includes(bearer)&&
    app.frames().some(frame=>frame.url()===origin+"/workspace/trusted-kernel-realm.html"));
  check("UI origin cannot fetch original runtime", (await app.request.get(uiOrigin+"/_iwxa/runtime/0.3.6/runtime.js")).status()===404);
  check("trusted original Control forbids unsigned Workspace", (await app.request.get(origin+"/workspace/")).status()===403);
  const uiBeforeCommits=commitCalls,uiBeforeCancel=cancelCalls;
  const upload=async()=>{
    await app.getByTestId("import-age-file").setInputFiles({name:"fixture.iwxa.age",mimeType:"application/octet-stream",buffer:Buffer.from(sealed.ciphertext)});
    await app.getByTestId("import-age-preview").click();
    await app.getByTestId("import-preview").waitFor({state:"visible",timeout:45000});
  };
  await uiStep("real encrypted file preview in compiled UI",upload);
  check("compiled preview displays actual package digest without commit",
    (await app.getByTestId("import-preview").innerText()).includes(artifact.package_digest)&&commitCalls===uiBeforeCommits);
  await uiStep("explicit cancellation through compiled native route",async()=>{
    await app.getByTestId("import-cancel").click();
    await app.getByTestId("import-preview").waitFor({state:"detached",timeout:45000});
  });
  check("compiled native cancellation is independently reviewed and executed once",
    cancelCalls===uiBeforeCancel+1&&commitCalls===uiBeforeCommits&&dialogs.length===1);
  await uiStep("second deliberately selected file preview",upload);
  await uiStep("exact signed target and explicit restore",async()=>{
    await app.getByTestId("import-mode").selectOption("new-workspace");
    await app.getByTestId("import-ws-map-"+ws).fill(ws);
    await app.getByTestId("import-commit").click({timeout:20000});
    await app.getByTestId("import-native-readback").waitFor({state:"visible",timeout:45000});
  });
  check("compiled native import returned actual receipt but did not assert restoration",
    commitCalls===uiBeforeCommits+1&&dialogs.length===2&&
    await app.getByTestId("import-view").getAttribute("data-import-state")==="unconfirmed"&&
    (await app.getByTestId("import-receipt").innerText()).includes(artifact.package_digest));
  const uiAfter=await snapshot(nativeReader);
  same("independent signed original browser reader sees actual restored object",uiAfter.object.object.data,{value:17});
  await uiStep("compiled read-only exact-attempt verification",async()=>{
    await app.getByTestId("import-native-readback").click();
    await app.getByTestId("import-native-readback-status").waitFor({state:"visible",timeout:45000});
  });
  check("compiled UI preserves UNKNOWN without repeating native import",
    (await app.getByTestId("import-native-readback-status").innerText()).includes("Повторная запись не выполнялась")&&
    await app.getByTestId("import-view").getAttribute("data-import-state")==="unconfirmed"&&commitCalls===uiBeforeCommits+1);
  same("compiled independent readback leaves original data unchanged",await snapshot(nativeReader),uiAfter);
  check("compiled route exercised real test Ed25519 proof and browser confirmations",uiAuthority.proofCount>0&&dialogs.length===2&&errors.length===0);
  report.compiledAppShell=true;
  report.observations.compiled={actualCompiledAppShell:true,actualBrowserMessagePort:true,actualOriginalControlHttp:true,
    realAge:true,realDPAPI:true,originalKernel:true,actualBrowserIndexedDB:true,firstRunRestore:true,
    desktopControlOnlyFixture:true,uiRawImportGranted:false,
    preliminaryConfirmations:dialogs.length,originalNativeCancelCalls:cancelCalls-uiBeforeCancel,
    originalNativeCommitCalls:commitCalls-uiBeforeCommits,independentReadback:"OUTCOME_UNKNOWN",
    actualPrivateOwner:false,actualHumanReview:false,actualInstalledProduct:false,
    ownerKernelBridge:"TRUSTED_PUBLIC_TEST_PAGE",productionActivation:false};
  // A fresh, already established generic Workspace, separate from the
  // restored personal archive, permits testing normal module navigation.
  // Nothing is inferred from or changed in the first-run receipt.
  await app.close();
  const navRuntime=await launch("compiled-established-workspace-profile");
  const navWriter=await connect(navRuntime);
  await navWriter.t1.createWorkspace({workspace_id:ws,profile:"generic"});
  const navReader=await connect(navRuntime,readerId);
  const navBefore=await snapshot(navReader);
  const navAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:authOps});
  const navHost=await makeHost(navWriter,navAuthority,keys[1],true);
  const navBearer=randomBytes(32).toString("base64url"),navInvalidations=new Set();
  compiledControl=createOriginalControlHttpHandler({origin,token:navBearer,uiOrigin,serviceId:appService,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{navInvalidations.add(fn);return()=>navInvalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:({scope,operation})=>scope==="kernel"&&authOps.some(op=>op.slice(3)===operation)?navAuthority.access:null,
    nativeD7PortFor:async()=>navHost.owner});
  const navApp=await navRuntime.context.newPage();
  const navErrors=[],navDialogs=[];
  navApp.on("pageerror",e=>navErrors.push(String(e.message).slice(0,200)));
  navApp.on("dialog",async d=>{navDialogs.push(d.message().slice(0,250));await d.accept();});
  const docs=[];
  navApp.on("framenavigated",f=>{if(f===navApp.mainFrame())docs.push(new URL(f.url()).pathname);});
  await navApp.goto(uiOrigin+"/workspace/isolated-signed-workspace.html#"+navBearer);
  const navExchange=navApp.getByTestId("module-nav-item-exchange.nav.home");
  await navExchange.waitFor({state:"visible",timeout:45000});
  await navApp.getByTestId("t3-d1-selected-workspace-gate").waitFor({state:"detached",timeout:45000});
  const docStart=await navApp.evaluate(()=>performance.timeOrigin);
  const frame=navApp.frames().find(f=>f.url()===origin+"/workspace/trusted-kernel-realm.html");
  assert.ok(frame);
  check("compiled established signed Workspace selected with bearer removed",navAuthority.proofCount>0&&
    new URL(navApp.url()).pathname==="/workspace/"&&!navApp.url().includes(navBearer));
  const sameDocument=async()=>await navApp.evaluate(()=>performance.timeOrigin)===docStart&&
    navApp.frames().includes(frame)&&!frame.isDetached()&&!navApp.url().includes(navBearer);
  const initialCommits=commitCalls,initialCancels=cancelCalls,initialPreviews=previewCalls;
  await navExchange.click();
  console.log("COMPILED_NAV_LOCATION "+JSON.stringify({pathname:new URL(navApp.url()).pathname,hash:new URL(navApp.url()).hash}));
  await navApp.getByTestId("exchange-home-route").waitFor({state:"visible",timeout:20000});
  check("compiled native Exchange navigation stays in the same authenticated document",
    new URL(navApp.url()).pathname==="/workspace/"&&new URL(navApp.url()).hash==="#/exchange/home"&&
    await sameDocument()&&await navExchange.getAttribute("aria-current")==="page");
  await navApp.getByTestId("packages-tab-import").click();
  check("established compiled Exchange keeps native import available without raw import grant",
    await navApp.getByTestId("import-file").isDisabled()&&await navApp.getByTestId("import-age-file").isEnabled());
  await navApp.getByTestId("import-age-file").setInputFiles({name:"fixture.iwxa.age",mimeType:"application/octet-stream",buffer:Buffer.from(sealed.ciphertext)});
  await navApp.getByTestId("import-age-preview").click();
  await navApp.getByTestId("import-preview").waitFor({state:"visible",timeout:45000});
  check("native protected preview remains functional after in-document navigation",
    previewCalls===initialPreviews+1&&commitCalls===initialCommits&&
    (await navApp.getByTestId("import-preview").innerText()).includes(artifact.package_digest));
  await navApp.getByTestId("import-cancel").click();
  await navApp.getByTestId("import-preview").waitFor({state:"detached",timeout:45000});
  check("native cancellation after navigation executes once without import",cancelCalls===initialCancels+1&&
    commitCalls===initialCommits&&navDialogs.length===1);
  await navApp.getByTestId("module-nav-item-base.nav.home").click();
  await navApp.waitForFunction(()=>location.hash==="#/overview");
  check("normal return to overview retains original trusted frame",await sameDocument());
  await navApp.goBack();
  await navApp.getByTestId("exchange-home-route").waitFor({state:"visible",timeout:20000});
  check("browser back returns to Exchange without bearer replay or a new document",await sameDocument()&&
    new URL(navApp.url()).hash==="#/exchange/home");
  await navApp.goForward();
  await navApp.waitForFunction(()=>location.hash==="#/overview");
  check("browser forward restores overview without reconnecting",await sameDocument()&&
    docs.every(path=>path==="/workspace/isolated-signed-workspace.html"||path==="/workspace/"));
  same("established original Workspace unchanged by navigation preview and cancel",await snapshot(navReader),navBefore);
  check("compiled navigation has no page errors or extra confirmation",navErrors.length===0&&navDialogs.length===1);
  report.observations.navigation={sameDocument:true,sameTrustedFrame:true,realBrowserHistory:true,rawUiImportGranted:false,
    establishedWorkspace:true,nativePreviewCalls:previewCalls-initialPreviews,nativeCancelCalls:cancelCalls-initialCancels,
    nativeCommitCalls:commitCalls-initialCommits,actualPrivateOwner:false,actualInstalledProduct:false};
  // Public synthetic source, real K036 UI export and actual browser download.
  // The test native owner checks submitted archive hash/size. The independent
  // original Kernel validates the decrypted archive; no installed resolver claim.
  await navApp.close();
  const exportRuntime=await launch("compiled-export-profile",true);
  const exportWriter=await connect(exportRuntime),exportReader=await connect(exportRuntime,readerId);
  await exportWriter.t1.createWorkspace({workspace_id:ws,profile:"generic"});
  await exportWriter.t1.commitObjectGraph({workspace_id:ws,idempotency_key:"compiled-export-fixture-write",
    object:{object_id:objectId,schema_id:schema,schema_version:version,base_revision:0,data:{value:29}},
    event:{event_type:"qualification.d7.export-fixture-created",payload:{value:29}}});
  const exportBefore=await snapshot(exportReader);
  const exportOps=[...authOps,"t2.exportPreview","t2.exportPackage","t2.confirmExport"];
  const exportAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:exportOps});
  let lateRevoke=false,successSeal=null,withheldSeal=null,proofAtRevocation=null;
  const exportHost=await makeHost(exportWriter,exportAuthority,keys[0],true,async (cipher,q)=>{
    const opened=decrypt(cipher,keys[1]);
    try{
      assert.deepEqual(opened,q.archiveBytes);
      assert.equal(hash(opened),q.archiveSha256);
      assert.equal(requireHybridCarrier(cipher,2),2);
    }finally{opened.fill(0);}
    const observed={cipher,archiveSha256:q.archiveSha256,archiveSize:q.archiveSize,ciphertextSha256:hash(cipher),
      cipherBytes:cipher.length,planRef:q.protectionPlan.planRef};
    if(lateRevoke){withheldSeal=observed;proofAtRevocation=exportAuthority.proofCount;exportAuthority.revoke();}
    else successSeal=observed;
  },false,true);
  const exportBearer=randomBytes(32).toString("base64url"),exportInvalidations=new Set();
  compiledControl=createOriginalControlHttpHandler({origin,token:exportBearer,uiOrigin,serviceId:appService,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{exportInvalidations.add(fn);return()=>exportInvalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:({scope,operation})=>scope==="kernel"&&exportOps.some(op=>op.slice(3)===operation)?exportAuthority.access:null,
    nativeD7PortFor:async()=>exportHost.owner});
  const exportApp=await exportRuntime.context.newPage();
  let permitPreliminary=false;
  const exportDialogs=[],downloads=[],exportErrors=[];
  exportApp.on("pageerror",e=>exportErrors.push(String(e.message).slice(0,200)));
  exportApp.on("dialog",async d=>{
    exportDialogs.push({type:d.type(),accepted:permitPreliminary});
    if(permitPreliminary)await d.accept();else await d.dismiss();
  });
  exportApp.on("download",d=>downloads.push(d));
  await exportApp.goto(uiOrigin+"/workspace/isolated-signed-workspace.html#"+exportBearer);
  await exportApp.getByTestId("module-nav-item-exchange.nav.home").click({timeout:45000});
  await exportApp.getByTestId("exchange-home-route").waitFor({state:"visible",timeout:30000});
  await exportApp.getByTestId("packages-tab-export").click();
  const exportView=exportApp.getByTestId("export-view"),protectedButton=exportApp.getByTestId("export-age-protected");
  const exportState=()=>exportView.getAttribute("data-export-state");
  const makeArchive=async()=>{
    await exportApp.getByTestId("export-preview").click({timeout:30000});
    await exportApp.getByTestId("export-preview-result").waitFor({state:"visible",timeout:30000});
    await exportApp.getByTestId("export-ack-sensitive").check();
    await exportApp.getByTestId("export-package").click({timeout:30000});
    await exportApp.getByTestId("export-artifact").waitFor({state:"visible",timeout:30000});
    await protectedButton.waitFor({state:"visible",timeout:30000});
    assert.equal(await exportState(),"package-ready");
    return await exportApp.getByTestId("export-artifact-digest").innerText();
  };
  const uiDigest=await makeArchive();
  console.log("COMPILED_EXPORT_STAGE original UI archive ready");
  check("compiled signed export builds actual original package",
    hex(uiDigest)&&await protectedButton.isEnabled()&&await exportState()==="package-ready"&&exportAuthority.proofCount>0);
  const exportStart={seal:sealCalls,review:reviewCalls,commit:commitCalls};
  await protectedButton.click();
  await exportApp.getByTestId("export-age-error").waitFor({state:"visible",timeout:30000});
  check("preliminary refusal stops native review age and browser download",
    exportDialogs.length===1&&!exportDialogs[0].accepted&&sealCalls===exportStart.seal&&reviewCalls===exportStart.review&&downloads.length===0&&
    await exportApp.getByTestId("export-age-download-not-backup").count()===0);
  check("refusal cannot certify an original backup",
    await exportState()==="package-ready"&&await exportApp.getByTestId("export-confirm").isDisabled()&&
    await exportApp.getByTestId("export-receipt").count()===0);
  permitPreliminary=true;
  const dlPromise=exportApp.waitForEvent("download",{timeout:45000});
  await protectedButton.click();
  const dl=await dlPromise;
  const outputFile=join(temp,"actual-ui-download.iwxa.age");
  await dl.saveAs(outputFile);
  await exportApp.getByTestId("export-age-download-not-backup").waitFor({state:"visible",timeout:30000});
  const downloaded=new Uint8Array(readFileSync(outputFile));
  check("actual browser saved one .iwxa.age after approved real native seal",
    downloads.length===1&&dl.suggestedFilename().endsWith(".iwxa.age")&&await dl.failure()===null&&
    sealCalls===exportStart.seal+1&&reviewCalls===exportStart.review+1&&exportDialogs.length===2&&!!successSeal);
  same("download matches actual native ciphertext digest",hash(downloaded),successSeal.ciphertextSha256);
  same("download has exactly two genuine hybrid recipients",requireHybridCarrier(downloaded,2),2);
  const openedA=decrypt(downloaded,keys[0]),openedB=decrypt(downloaded,keys[1]);
  try{
    check("both intended DPAPI identities recover exact approved archive",
      hash(openedA)===successSeal.archiveSha256&&openedA.length===successSeal.archiveSize&&
      Buffer.from(openedA).equals(Buffer.from(openedB)));
    const verifier=await connect(navRuntime);
    const originalPreview=await verifier.t2.importPreview(openedA);
    check("independent original Kernel validates actual downloaded archive and object manifest",
      originalPreview.package_digest===uiDigest&&originalPreview.preview.manifest.workspaces.length===1&&
      originalPreview.preview.manifest.workspaces[0]===ws&&originalPreview.preview.manifest.counts.objects===1&&
      originalPreview.preview.objects.some(o=>o.object_id===objectId));
    assert.equal(await verifier.t2.importCancel(originalPreview.preview_token),true);
  }finally{openedA.fill(0);openedB.fill(0);}
  assert.throws(()=>decrypt(downloaded,keys[2]),/NATIVE_TEST_CLI_FAILED/);
  check("unlisted native identity cannot decrypt downloaded carrier",true);
  check("actual protected download neither confirms backup nor commits import",
    await exportState()==="package-ready"&&await exportApp.getByTestId("export-confirm").isDisabled()&&
    await exportApp.getByTestId("export-receipt").count()===0&&
    await exportApp.getByTestId("export-confirm-saved-file").count()===0&&commitCalls===exportStart.commit);
  same("source unchanged after actual protected download",await snapshot(exportReader),exportBefore);
  const lateUiDigest=await makeArchive();
  await exportApp.getByTestId("export-age-download-not-backup").waitFor({state:"detached",timeout:30000});
  const preRevocationContext=await exportAuthority.access.currentContext(),proofBefore=exportAuthority.proofCount;
  lateRevoke=true;
  await protectedButton.click();
  await exportApp.getByTestId("export-age-error").waitFor({state:"visible",timeout:45000});
  const errorText=await exportApp.getByTestId("export-age-error").innerText();
  console.log("COMPILED_EXPORT_LATE_DENIAL "+JSON.stringify({error:errorText,actualDownloads:downloads.length}));
  check("second real age completes before independent signed revocation",
    hex(lateUiDigest)&&!!withheldSeal&&withheldSeal.cipherBytes>0&&hex(withheldSeal.ciphertextSha256)&&
    withheldSeal.planRef!==successSeal.planRef&&sealCalls===exportStart.seal+2&&reviewCalls===exportStart.review+2&&
    exportDialogs.length===3&&exportDialogs[2].accepted);
  check("native Host clears withheld ciphertext before release",
    withheldSeal.cipher instanceof Uint8Array&&withheldSeal.cipher.every(b=>b===0));
  same("selected context unchanged during signed STATUS revocation",await exportAuthority.access.currentContext(),preRevocationContext);
  check("original signed authority rechecked on late denial",Number.isSafeInteger(proofAtRevocation)&&proofAtRevocation>proofBefore&&exportAuthority.proofCount>proofAtRevocation&&/T3_[A-Z0-9_]+/.test(errorText));
  check("late denial does not download or mark a successful protected delivery",
    downloads.length===1&&await exportApp.getByTestId("export-age-download-not-backup").count()===0&&
    await exportApp.getByTestId("export-receipt").count()===0&&await exportState()==="package-ready");
  same("source unchanged after late denial",await snapshot(exportReader),exportBefore);
  check("no automatic re-encryption extra review import or page error",
    sealCalls===exportStart.seal+2&&reviewCalls===exportStart.review+2&&commitCalls===exportStart.commit&&
    exportDialogs.length===3&&exportErrors.length===0);
  report.observations.compiledExport={actualBrowserDownload:true,actualDownloadedFiles:downloads.length,
    successfulCiphertextBytes:downloaded.length,successfulCiphertextSha256:successSeal.ciphertextSha256,
    approvedArchiveSha256:successSeal.archiveSha256,originalPackageDigest:uiDigest,
    preliminaryRefusals:1,preliminaryConfirmations:2,nativeReviews:reviewCalls-exportStart.review,
    realSealCalls:sealCalls-exportStart.seal,authorizedRecipients:2,unlistedRecipientDenied:true,
    originalKernelParserVerified:true,originalBackupReceipt:false,recipientImport:false,
    lateRevocation:{actualAge:true,actualSignedStatus:true,contextUnchanged:true,bufferCleared:true,
      additionalDownloads:0,returnedCiphertext:false,providerCalls:1,freshProofsAfterRevocation:exportAuthority.proofCount-proofAtRevocation,uiError:errorText},
    actualPrivateOwner:false,actualHumanReview:false,actualInstalledExportResolver:false,actualInstalledProduct:false};
  // Independent actual compiled trusted realm with the EXISTING recognized
  // company exchange passport generated by the original packager. All
  // subjects, workspaces and keys are synthetic. No actual company owner.
  await exportApp.close();
  const companySource=join(temp,"relay-company-source");
  cpSync(assembledSource,companySource,{recursive:true});
  const productId="iwxa.admin-center.workspace",recipientId="iwxa.admin-center.exchange.workspace";
  const changeFile=(name,fn)=>{
    const file=join(companySource,name),data=JSON.parse(readFileSync(file,"utf8"));
    fn(data);writeFileSync(file,JSON.stringify(data));return data;
  };
  changeFile("_iwxa/domain.json",d=>{for(const m of d.modules)if(m.service_id===appService)m.service_id=productId;});
  changeFile("workspace/workspace.config.json",d=>{d.workspace_service_id=productId;});
  changeFile("_iwxa/security/capability-control-plane.json",d=>{for(const m of d.services)if(m.service_id===appService)m.service_id=productId;});
  const productPassport=JSON.parse(readFileSync(join(companySource,"_iwxa/services/"+appService+".json"),"utf8"));
  productPassport.service_id=productId;productPassport.permissions.packages.export=false;
  productPassport.permissions.packages.import=false;
  const productFile="_iwxa/services/"+productId+".json",productJson=JSON.stringify(productPassport);
  writeFileSync(join(companySource,productFile),productJson);
  changeFile("_iwxa/service-catalog.json",d=>{
    const e=d.entries.find(x=>x.service_id===appService);assert.ok(e);
    e.service_id=productId;e.file=productFile;e.sha256=hash(productJson);
  });
  rmSync(join(companySource,"_iwxa/services/"+appService+".json"));
  const companyDist=join(temp,"relay-company-dist");
  const companyAssembly=assembleSignedControlDist({t2Dist:companySource,t3Build:join(root,"dist"),
    outputDir:companyDist,installedOriginalAdminD3:true,desktopAdminControlOnly:true});
  check("original packager produces recognized company exchange without modifying K036",
    companyAssembly.original_runtime_unchanged===true&&
    hash(readFileSync(join(companyDist,"_iwxa/runtime/0.3.6/runtime.js")))===runtimeSha256);
  const recipientPassport=JSON.parse(readFileSync(join(companyDist,"_iwxa/services/"+recipientId+".json"),"utf8"));
  const assembledProduct=JSON.parse(readFileSync(join(companyDist,productFile),"utf8"));
  check("original separate company recipient passport retains original workspace import scope",
    recipientPassport.service_id===recipientId&&recipientPassport.permissions.packages.import_scope==="workspace"&&
    assembledProduct.permissions.packages.import_scope==="writable_objects");
  compiledOutput=companyDist;relayQualificationService=productId;
  domain=JSON.parse(readFileSync(join(compiledOutput,"_iwxa/domain.json"),"utf8"));
  plane=JSON.parse(readFileSync(join(compiledOutput,"_iwxa/security/capability-control-plane.json"),"utf8"));
  const relayRuntime=await launch("original-native-relay-recipient-profile");
  const relayWriter=await connect(relayRuntime),relayReader=await connect(relayRuntime,readerId);
  await relayWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const relayBefore=await snapshot(relayReader);
  const relayAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  // Independent UI READ authority has no import permission. The original
  // product passport still declares its pre-existing scoped T2 operations;
  // do not mistake that declaration for a signed user grant.
  const relayUiAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace"]});
  let relayOwner=null,relayLive=false,attachCount=0,relayGrantInfo=null;
  const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,
    onAttach:async kernel=>{
      relayLive=true;attachCount++;
      relayOwner=(await makeHost(kernel,relayAuthority,keys[1],true,null,false,false,{isHostActive:()=>relayLive})).owner;
      return true;
    },onDetach:()=>{relayLive=false;relayOwner=null;}});
  ports.add(()=>relay.close());
  const issued=[],acknowledged=[],archiveHashes=[],deniedUiMethods=[];
  const relayBearer=randomBytes(32).toString("base64url"),relayInvalidations=new Set();
  compiledControl=createOriginalControlHttpHandler({origin,token:relayBearer,uiOrigin,serviceId:productId,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{relayInvalidations.add(fn);return()=>relayInvalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:({scope,operation})=>{
      if(scope!=="kernel")return null;
      if(operation==="getWorkspace")return relayUiAuthority.access;
      deniedUiMethods.push(operation);return null;
    },
    originalKernelRelayFor:()=>({exchange:async(input,epoch)=>{
      if(input.verb==="attach")relayGrantInfo=structuredClone(input.payload.sessionInfo);
      const answer=await relay.exchange(input,epoch);
      if(answer?.kind==="COMMAND"){
        issued.push({id:answer.id,method:answer.method});
        if(answer.method==="importPreview")archiveHashes.push(hash(Buffer.from(answer.args[0],"base64url")));
      }
      if(input.verb==="result")acknowledged.push({id:input.payload.id,ok:input.payload.ok});
      return answer;
    }}),
    nativeD7PortFor:async()=>relay.attached?relayOwner:null});
  const relayPage=await relayRuntime.context.newPage();
  const relayPageErrors=[],recipientFetches=[];
  relayPage.on("pageerror",e=>relayPageErrors.push(String(e.message).slice(0,200)));
  relayPage.on("response",r=>{if(r.url()===origin+"/_iwxa/services/"+recipientId+".json")recipientFetches.push(r.status());});
  await relayPage.goto(uiOrigin+"/workspace/relay-qualification.html");
  // Drive the exact existing MessagePort protocol using real browser
  // primitives. This new phase tests the compiled trusted realm, not the
  // full company AppShell or a test replacement of Kernel.
  await relayPage.evaluate(async({origin,bearer})=>{
    const schema="IWXA_T3_ISOLATED_KERNEL_PORT/1",nonce=crypto.randomUUID();
    const frame=document.createElement("iframe");frame.sandbox.add("allow-scripts","allow-same-origin");
    frame.src=origin+"/workspace/trusted-kernel-realm.html";
    const loaded=new Promise((ok,bad)=>{frame.onload=ok;frame.onerror=bad;});
    document.body.appendChild(frame);await loaded;
    const ch=new MessageChannel(),pending=new Map();let seq=0;
    await new Promise((ok,bad)=>{
      const timeout=setTimeout(()=>bad(Error("RELAY_REALM_ATTACH_TIMEOUT")),30000);
      ch.port1.onmessage=e=>{
        const v=e.data;if(v?.schema!==schema)return;
        if(v.nonce===nonce&&["ready","error"].includes(v.kind)){
          clearTimeout(timeout);if(v.kind==="ready")ok();else bad(Error(v.code));
        }
        if(v.kind==="invalidated"){
          for(const q of pending.values()){clearTimeout(q.timer);q.resolve({ok:false,code:"REALM_INVALIDATED"});}
          pending.clear();return;
        }
        const q=pending.get(v.id);if(!q)return;
        pending.delete(v.id);clearTimeout(q.timer);
        q.resolve(v.kind==="result"?{ok:true,result:v.result}:{ok:false,code:v.code});
      };
      frame.contentWindow.postMessage({schema,kind:"attach",nonce,bearer},origin,[ch.port2]);
    });
    window.qualificationInvoke=(method,args)=>new Promise(resolve=>{
      const id=++seq,timer=setTimeout(()=>{pending.delete(id);resolve({ok:false,code:"TEST_CALL_TIMEOUT"});},45000);
      pending.set(id,{resolve,timer});
      ch.port1.postMessage({schema,kind:"call",method,id,args});
    });
  },{origin,bearer:relayBearer});
  const relayInvoke=async(method,...args)=>{
    const result=await relayPage.evaluate(({method,args})=>{
      if(method==="nativeD7Request"&&args[1]?.ciphertextArray){
        args[1].ciphertext=new Uint8Array(args[1].ciphertextArray);delete args[1].ciphertextArray;
      }
      return window.qualificationInvoke(method,args);
    },{method,args:args.map(a=>a?.ciphertext instanceof Uint8Array?{...a,ciphertext:undefined,ciphertextArray:Array.from(a.ciphertext)}:a)});
    if(!result.ok)throw Object.assign(Error(result.code),{code:result.code});
    return result.result;
  };
  for(let i=0;!relay.attached&&i<100;i++)await new Promise(ok=>setTimeout(ok,100));
  check("actual compiled trusted iframe attaches exactly one original D7 native relay",
    relay.attached&&attachCount===1&&relay.nativeKernel.sessionInfo.service_id===productId&&
    recipientFetches.includes(200)&&relayGrantInfo.service_id===productId&&
    relay.nativeKernel.hasOperation("t2.importPreview")&&relay.nativeKernel.hasOperation("t2.importCommit")&&
    relay.nativeKernel.hasOperation("t2.importCancel")&&!relay.nativeKernel.hasOperation("t2.exportPackage"));
  const meta=await relayInvoke("describeSession");
  check("original UI metadata remains product scoped; private recipient service is not exposed",
    meta.service.service_id===productId&&!JSON.stringify(meta).includes(recipientId)&&
    await relayPage.evaluate(()=>typeof window.IWXA==="undefined"));
  for(const method of ["importPreview","importCommit","importCancel"])
    await assert.rejects(relayInvoke(method,method==="importPreview"?[1,2,3]:"fixture"),
      {code:"T3_D1_ACCESS_OWNER_REQUIRED"});
  await assert.rejects(relayInvoke("originalKernelRelay","next",{}),{code:"T3_D1_ORIGINAL_KERNEL_METHOD_FORBIDDEN"});
  check("ordinary UI cannot import or enqueue native relay commands",
    ["importPreview","importCommit","importCancel"].every(m=>deniedUiMethods.includes(m))&&issued.length===0);
  const availability=await relayInvoke("nativeD7Request","available",{});
  let preliminary=0;
  const relayBinding=createControlHybridAgeBinding({request:(verb,q)=>relayInvoke("nativeD7Request",verb,q),
    availability,trustedSelectedWorkspace:()=>relayInvoke("selectedWorkspaceContext","getWorkspace"),
    confirmRequest:async()=>{preliminary++;return true;}});
  const relayD7=createTrustedAgeExchange({kernel:{hasOperation:op=>op==="t1.getWorkspace",
    getWorkspace:id=>relayInvoke("getWorkspace",id)},...relayBinding,isHostActive:()=>true});
  const counts={preview:previewCalls,cancel:cancelCalls,commit:commitCalls,review:reviewCalls};
  const p1=await relayD7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  check("native original relay preview returns exact actual K036 digest",
    p1.handle.package_digest===artifact.package_digest&&p1.handle.semantic_digest===artifact.semantic_digest&&
    p1.handle.allowed_modes.includes("merge")&&previewCalls===counts.preview+1);
  await relayD7.cancelInOriginalKernel({preview_token:p1.handle.preview_token});
  check("actual original relay cancellation uses one exact review and native operation",
    cancelCalls===counts.cancel+1&&reviewCalls===counts.review+1&&commitCalls===counts.commit);
  same("original independent Store unchanged after native relay preview and cancellation",await snapshot(relayReader),relayBefore);
  const p2=await relayD7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  const relayReceipt=await relayD7.commitInOriginalKernel({preview_token:p2.handle.preview_token,
    package_digest:p2.handle.package_digest,plan});
  check("real original K036 merge receipt crosses the compiled trusted realm and native relay",
    relayReceipt.format==="iwxa.import.receipt"&&relayReceipt.package_digest===artifact.package_digest&&
    relayReceipt.semantic_digest===artifact.semantic_digest&&commitCalls===counts.commit+1);
  const relayAfter=await snapshot(relayReader);
  same("independent original reader confirms restored object via actual native relay",relayAfter.object.object.data,{value:17});
  const importCommands=issued.filter(x=>x.method.startsWith("import"));
  same("exact original relay effect sequence contains no repeated dispatch",
    importCommands.map(x=>x.method),["importPreview","importCancel","importPreview","importCommit"]);
  check("exact native relay byte snapshots and acknowledgements are independently matched",
    archiveHashes.length===2&&archiveHashes.every(x=>x===archiveDigest)&&
    issued.every(c=>acknowledged.filter(a=>a.id===c.id&&a.ok).length===1)&&
    preliminary===2&&reviewCalls===counts.review+2&&relayAuthority.proofCount>=4&&relayPageErrors.length===0);
  report.observations.originalRecipientRelay={compiledTrustedRealm:true,realBrowserMessagePort:true,
    originalControlHttp:true,originalK036:true,actualPrivateOwner:false,actualCompanyAuthority:false,
    actualInstalledProduct:false,productPassportExistingScope:"writable_objects",recipientPassportExistingScope:"workspace",
    uiSignedImportDenied:true,uiRelayMethodDenied:true,attachCount,exactArchiveHashesMatched:true,
    actualPreviewCalls:2,actualCancelCalls:1,actualCommitCalls:1,nativeReviews:2,
    independentReaderVerified:true,fullCompanyAppShell:false,actualLostRelayAckTest:false};
  // Actual full compiled company-profile AppShell, with no signed UI READ,
  // and an independently authorized synthetic native recipient. The native
  // owner is genuinely absent until the original relay attaches.
  await relayPage.close();relay.close();
  const startupRuntime=await launch("compiled-native-startup-profile");
  const startupWriter=await connect(startupRuntime),startupReader=await connect(startupRuntime,readerId);
  await startupWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const startupBefore=await snapshot(startupReader);
  const startupAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  let startupOwner=null,startupLive=false,startupAttaches=0,readSelections=0;
  const startupTrace=[],startupCommands=[];
  const startupRelay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,
    onAttach:async kernel=>{
      startupTrace.push("ATTACH_STARTED");startupAttaches++;
      await new Promise(ok=>setTimeout(ok,600)); // deterministic delayed local owner fixture
      startupLive=true;
      startupOwner=(await makeHost(kernel,startupAuthority,keys[1],true,null,false,false,{isHostActive:()=>startupLive})).owner;
      startupTrace.push("OWNER_CREATED");return true;
    },onDetach:()=>{startupLive=false;startupOwner=null;}});
  ports.add(()=>startupRelay.close());
  const startupBearer=randomBytes(32).toString("base64url"),startupInvalidations=new Set();
  compiledControl=createOriginalControlHttpHandler({origin,token:startupBearer,uiOrigin,serviceId:productId,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{startupInvalidations.add(fn);return()=>startupInvalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:({scope,operation})=>{if(scope==="kernel"&&operation==="getWorkspace")readSelections++;return null;},
    originalKernelRelayFor:()=>({
      get nativeD7ImportConfigured(){startupTrace.push("DESCRIBED");return startupRelay.nativeD7ImportConfigured;},
      async exchange(input,epoch){
        const result=await startupRelay.exchange(input,epoch);
        if(input.verb==="attach")startupTrace.push("ATTACH_RETURNED");
        if(result?.kind==="COMMAND")startupCommands.push({id:result.id,method:result.method});
        return result;
      }
    }),
    nativeD7PortFor:async()=>{
      startupTrace.push(startupRelay.attached?"NATIVE_READY":"NATIVE_UNREADY");
      return startupRelay.attached?startupOwner:null;
    }});
  const startupApp=await startupRuntime.context.newPage(),startupDialogs=[],startupErrors=[];
  startupApp.on("pageerror",e=>startupErrors.push(String(e.message).slice(0,200)));
  startupApp.on("dialog",async d=>{startupDialogs.push(d.message());await d.accept();});
  await startupApp.goto(uiOrigin+"/workspace/isolated-signed-workspace.html#"+startupBearer);
  try{
    await startupApp.getByTestId("t3-d7-first-run-exchange").waitFor({state:"visible",timeout:45000});
  }catch(e){
    console.log("D7_STARTUP_DIAGNOSTIC "+JSON.stringify({trace:startupTrace,errors:startupErrors,
      root:await startupApp.evaluate(()=>({text:document.getElementById("root")?.innerText?.slice(0,1000),
        code:document.getElementById("root")?.getAttribute("data-t3-error-code")}))}));
    throw e;
  }
  check("actual full compiled company AppShell waits for native readiness before first-run restore",
    startupRelay.attached&&startupAttaches===1&&readSelections>0&&
    startupTrace.indexOf("DESCRIBED")>=0&&startupTrace.indexOf("ATTACH_STARTED")>startupTrace.indexOf("DESCRIBED")&&
    startupTrace.indexOf("ATTACH_RETURNED")>startupTrace.indexOf("OWNER_CREATED")&&
    startupTrace.indexOf("NATIVE_READY")>startupTrace.indexOf("ATTACH_RETURNED")&&!startupTrace.includes("NATIVE_UNREADY"));
  check("no-read startup opens only original restore surface, not ordinary workspace or create action",
    await startupApp.getByTestId("t3-d1-selected-workspace-gate").isVisible()&&
    (await startupApp.getByTestId("t3-d1-selected-workspace-diagnostic").innerText()).includes("T3_D1_SELECTED_CONTEXT_NOT_TRUSTED")&&
    await startupApp.getByTestId("t3-d1-create-selected-workspace").count()===0&&
    await startupApp.getByTestId("exchange-home-route").count()===0&&
    await startupApp.getByTestId("import-age-file").isEnabled());
  check("actual full AppShell keeps bearer erased and raw Kernel outside UI origin",
    await startupApp.evaluate(()=>typeof window.IWXA==="undefined")&&!startupApp.url().includes(startupBearer)&&
    startupApp.frames().some(f=>f.url()===origin+"/workspace/trusted-kernel-realm.html"));
  const startupCounts={preview:previewCalls,cancel:cancelCalls,commit:commitCalls,review:reviewCalls};
  await startupApp.getByTestId("import-age-file").setInputFiles({name:"fixture.iwxa.age",mimeType:"application/octet-stream",buffer:Buffer.from(sealed.ciphertext)});
  await startupApp.getByTestId("import-age-preview").click();
  await startupApp.getByTestId("import-preview").waitFor({state:"visible",timeout:45000});
  check("no-read full AppShell previews exact original package through newly attached relay",
    (await startupApp.getByTestId("import-preview").innerText()).includes(artifact.package_digest)&&
    previewCalls===startupCounts.preview+1&&commitCalls===startupCounts.commit&&startupDialogs.length===0);
  await startupApp.getByTestId("import-cancel").click();
  await startupApp.getByTestId("import-preview").waitFor({state:"detached",timeout:45000});
  check("no-read full AppShell independently reviews and cancels actual relay preview once",
    startupDialogs.length===1&&reviewCalls===startupCounts.review+1&&cancelCalls===startupCounts.cancel+1&&
    commitCalls===startupCounts.commit&&startupErrors.length===0);
  same("full AppShell no-read original store unchanged after preview and cancel",await snapshot(startupReader),startupBefore);
  same("full AppShell native startup relay dispatches exactly preview and cancel",
    startupCommands.map(c=>c.method),["importPreview","importCancel"]);
  await startupApp.close();startupRelay.close();
  // An explicit D7 configuration that cannot install its original owner is
  // not sufficient to admit a no-READ UI or expose a restoration surface.
  const refusedRelay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,onAttach:()=>false});
  ports.add(()=>refusedRelay.close());
  const refusedBearer=randomBytes(32).toString("base64url"),refusedInvalidations=new Set();
  let unavailableOwnerQueries=0;
  compiledControl=createOriginalControlHttpHandler({origin,token:refusedBearer,uiOrigin,serviceId:productId,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{refusedInvalidations.add(fn);return()=>refusedInvalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:()=>null,originalKernelRelayFor:()=>refusedRelay,
    nativeD7PortFor:async()=>{unavailableOwnerQueries++;return null;}});
  const refusedApp=await startupRuntime.context.newPage();
  await refusedApp.goto(uiOrigin+"/workspace/isolated-signed-workspace.html#"+refusedBearer);
  await refusedApp.waitForFunction(()=>document.getElementById("root")?.getAttribute("data-t3-error-code")===
    "T3_D7_ORIGINAL_KERNEL_RELAY_NOT_READY",{},{timeout:45000});
  check("configured but rejected native owner cannot admit no-read full AppShell",
    !refusedRelay.attached&&refusedRelay.nativeKernel===null&&unavailableOwnerQueries===0&&
    await refusedApp.getByTestId("t3-d7-first-run-exchange").count()===0);
  same("refused startup leaves independent original store unchanged",await snapshot(startupReader),startupBefore);
  report.observations.nativeStartup={fullCompiledCompanyProfileAppShell:true,noSignedUiRead:true,
    originalCompanyRecipientSession:true,delayedNativeAttach:true,configurationOnlyDescription:true,
    actualOwnerReadyBeforeUi:true,actualNativePreviewCalls:1,actualNativeCancelCalls:1,actualNativeCommitCalls:0,
    nativeReviews:1,unchangedOriginalStore:true,rejectedAttachDeniedUi:true,
    existingEmptySelectedWorkspace:true,actualPrivateOwner:false,actualCompanyAuthority:false,
    actualIndependentHumanReview:false,actualInstalledProduct:false};

  // Separate persistent recipient, original compiled trusted realm and actual
  // authenticated Control relay. Only the test harness observes the lost ACK.
  {
    const lossRuntime=await launch("original-native-relay-lost-ack-profile");
    const lossWriter=await connect(lossRuntime),lossReader=await connect(lossRuntime,readerId);
    await lossWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
    const lossBefore=await snapshot(lossReader);
    same("new native relay lost-ACK recipient starts empty",lossBefore.objects.length,0);
    async function connectLossRelay(relayRuntime,injectLoss){
  const relayAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  // Independent UI READ authority has no import permission. The original
  // product passport still declares its pre-existing scoped T2 operations;
  // do not mistake that declaration for a signed user grant.
  const relayUiAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:["t1.getWorkspace"]});
  let relayOwner=null,relayLive=false,attachCount=0,relayGrantInfo=null;
  const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,
    onAttach:async kernel=>{
      relayLive=true;attachCount++;
      relayOwner=(await makeHost(kernel,relayAuthority,keys[1],true,null,false,false,{isHostActive:()=>relayLive})).owner;
      return true;
    },onDetach:()=>{relayLive=false;relayOwner=null;}});
  ports.add(()=>relay.close());
  const issued=[],acknowledged=[],archiveHashes=[],deniedUiMethods=[];
  let lostReceipt=null,lostId=null;
  const relayBearer=randomBytes(32).toString("base64url"),relayInvalidations=new Set();
  compiledControl=createOriginalControlHttpHandler({origin,token:relayBearer,uiOrigin,serviceId:productId,
    currentEpoch:()=>1,subscribeInvalidation:fn=>{relayInvalidations.add(fn);return()=>relayInvalidations.delete(fn);},
    assetForPath:path=>["/workspace/trusted-kernel-realm.html","/workspace/signed-workspace.html"].includes(path)?
      {path:join(compiledOutput,path.slice(1)),type:"text/html; charset=utf-8"}:null,
    ownerFor:({scope,operation})=>{
      if(scope!=="kernel")return null;
      if(operation==="getWorkspace")return relayUiAuthority.access;
      deniedUiMethods.push(operation);return null;
    },
    originalKernelRelayFor:()=>({get nativeD7ImportConfigured(){return relay.nativeD7ImportConfigured;},exchange:async(input,epoch)=>{
      if(input.verb==="attach")relayGrantInfo=structuredClone(input.payload.sessionInfo);
      // Fault injection at the real browser-to-Control result boundary.
      // Do not deliver the original successful commit receipt to the native relay.
      if(injectLoss&&input.verb==="result"&&input.payload.ok===true&&
         issued.some(c=>c.id===input.payload.id&&c.method==="importCommit")){
        assert.equal(lostReceipt,null);
        lostReceipt=structuredClone(input.payload.result);lostId=input.payload.id;
        relay.invalidate();
        throw Object.assign(Error("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"),{code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
      }
      const answer=await relay.exchange(input,epoch);
      if(answer?.kind==="COMMAND"){
        issued.push({id:answer.id,method:answer.method});
        if(answer.method==="importPreview")archiveHashes.push(hash(Buffer.from(answer.args[0],"base64url")));
      }
      if(input.verb==="result")acknowledged.push({id:input.payload.id,ok:input.payload.ok});
      return answer;
    }}),
    nativeD7PortFor:async()=>relay.attached?relayOwner:null});
  const relayPage=await relayRuntime.context.newPage();
  const relayPageErrors=[],recipientFetches=[];
  relayPage.on("pageerror",e=>relayPageErrors.push(String(e.message).slice(0,200)));
  relayPage.on("response",r=>{if(r.url()===origin+"/_iwxa/services/"+recipientId+".json")recipientFetches.push(r.status());});
  await relayPage.goto(uiOrigin+"/workspace/relay-qualification.html");
  // Drive the exact existing MessagePort protocol using real browser
  // primitives. This new phase tests the compiled trusted realm, not the
  // full company AppShell or a test replacement of Kernel.
  await relayPage.evaluate(async({origin,bearer})=>{
    const schema="IWXA_T3_ISOLATED_KERNEL_PORT/1",nonce=crypto.randomUUID();
    const frame=document.createElement("iframe");frame.sandbox.add("allow-scripts","allow-same-origin");
    frame.src=origin+"/workspace/trusted-kernel-realm.html";
    const loaded=new Promise((ok,bad)=>{frame.onload=ok;frame.onerror=bad;});
    document.body.appendChild(frame);await loaded;
    const ch=new MessageChannel(),pending=new Map();let seq=0;
    await new Promise((ok,bad)=>{
      const timeout=setTimeout(()=>bad(Error("RELAY_REALM_ATTACH_TIMEOUT")),30000);
      ch.port1.onmessage=e=>{
        const v=e.data;if(v?.schema!==schema)return;
        if(v.nonce===nonce&&["ready","error"].includes(v.kind)){
          clearTimeout(timeout);if(v.kind==="ready")ok();else bad(Error(v.code));
        }
        if(v.kind==="invalidated"){
          for(const q of pending.values()){clearTimeout(q.timer);q.resolve({ok:false,code:"REALM_INVALIDATED"});}
          pending.clear();return;
        }
        const q=pending.get(v.id);if(!q)return;
        pending.delete(v.id);clearTimeout(q.timer);
        q.resolve(v.kind==="result"?{ok:true,result:v.result}:{ok:false,code:v.code});
      };
      frame.contentWindow.postMessage({schema,kind:"attach",nonce,bearer},origin,[ch.port2]);
    });
    window.qualificationInvoke=(method,args)=>new Promise(resolve=>{
      const id=++seq,timer=setTimeout(()=>{pending.delete(id);resolve({ok:false,code:"TEST_CALL_TIMEOUT"});},45000);
      pending.set(id,{resolve,timer});
      ch.port1.postMessage({schema,kind:"call",method,id,args});
    });
  },{origin,bearer:relayBearer});
  const relayInvoke=async(method,...args)=>{
    const result=await relayPage.evaluate(({method,args})=>{
      if(method==="nativeD7Request"&&args[1]?.ciphertextArray){
        args[1].ciphertext=new Uint8Array(args[1].ciphertextArray);delete args[1].ciphertextArray;
      }
      return window.qualificationInvoke(method,args);
    },{method,args:args.map(a=>a?.ciphertext instanceof Uint8Array?{...a,ciphertext:undefined,ciphertextArray:Array.from(a.ciphertext)}:a)});
    if(!result.ok)throw Object.assign(Error(result.code),{code:result.code});
    return result.result;
  };
  for(let i=0;!relay.attached&&i<100;i++)await new Promise(ok=>setTimeout(ok,100));
  check("lost-ACK witness attaches one original D7 relay: "+(injectLoss?"initial":"cold")+"",
    relay.attached&&attachCount===1&&relay.nativeKernel.sessionInfo.service_id===productId&&
    recipientFetches.includes(200)&&relayGrantInfo.service_id===productId&&
    relay.nativeKernel.hasOperation("t2.importPreview")&&relay.nativeKernel.hasOperation("t2.importCommit")&&
    relay.nativeKernel.hasOperation("t2.importCancel")&&!relay.nativeKernel.hasOperation("t2.exportPackage"));
  const availability=await relayInvoke("nativeD7Request","available",{});
  let preliminary=0;
  const relayBinding=createControlHybridAgeBinding({request:(verb,q)=>relayInvoke("nativeD7Request",verb,q),
    availability,trustedSelectedWorkspace:()=>relayInvoke("selectedWorkspaceContext","getWorkspace"),
    confirmRequest:async()=>{preliminary++;return true;}});
  const relayD7=createTrustedAgeExchange({kernel:{hasOperation:op=>op==="t1.getWorkspace",
    getWorkspace:id=>relayInvoke("getWorkspace",id)},...relayBinding,isHostActive:()=>true});

      return {relay,relayPage,relayD7,issued,acknowledged,archiveHashes,
        get lostReceipt(){return lostReceipt;},get lostId(){return lostId;},
        get preliminary(){return preliminary;}};
    }
    const first=await connectLossRelay(lossRuntime,true);
    const staleKernel=first.relay.nativeKernel;
    const start={preview:previewCalls,commit:commitCalls,review:reviewCalls,cancel:cancelCalls};
    const p=await first.relayD7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
    check("lost-ACK relay preview is bound to exact original archive and package",
      p.handle.package_digest===artifact.package_digest&&p.handle.semantic_digest===artifact.semantic_digest&&
      first.archiveHashes.length===1&&first.archiveHashes[0]===archiveDigest&&previewCalls===start.preview+1);
    const args={preview_token:p.handle.preview_token,package_digest:p.handle.package_digest,plan};
    await assert.rejects(first.relayD7.commitInOriginalKernel(args),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    check("real original K036 commit receipt observed only at lost native relay ACK boundary",
      first.lostReceipt?.format==="iwxa.import.receipt"&&typeof first.lostReceipt.import_id==="string"&&
      first.lostReceipt.package_digest===artifact.package_digest&&first.lostReceipt.semantic_digest===artifact.semantic_digest&&
      first.lostReceipt.mode==="merge"&&first.lostReceipt.applied.objects_inserted===1);
    check("lost ACK leaves old relay detached and no commit acknowledged by native owner",
      !first.relay.attached&&first.relay.nativeKernel===null&&
      first.acknowledged.every(a=>a.id!==first.lostId)&&commitCalls===start.commit&&
      reviewCalls===start.review+1&&first.preliminary===1);
    await assert.rejects(first.relayD7.commitInOriginalKernel(args));
    await assert.rejects(async()=>staleKernel.importCommit(args));
    check("old D7 preview and stale original relay cannot replay uncertain write",
      reviewCalls===start.review+1&&commitCalls===start.commit);
    same("lost-ACK relay dispatched exactly one original import effect",
      first.issued.filter(c=>c.method.startsWith("import")).map(c=>c.method),["importPreview","importCommit"]);
    const lossAfter=await snapshot(lossReader);
    check("independent signed reader sees exactly one actual restored object after lost relay ACK",
      lossAfter.objects.length===1&&lossAfter.object.object.data.value===17&&
      !lossReader.granted_operations.includes("t2.importCommit"));
    // Deliberately reproduce the expired proof failure without waiting or
    // weakening the real original Access evaluator or proof lifetime.
    const staleReadAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,now:Date.now()-61000,
      operations:["t1.getWorkspace","t1.getObject","t1.listObjects","t1.listEventsSince"]});
    await assert.rejects(snapshot(lossReader,staleReadAuthority),{code:"T3_ACCESS_STATUS_NOT_CURRENT"});
    check("expired signed reader proof is rejected by original subject binding",staleReadAuthority.proofCount>0);
    same("fresh proof restores authorized read only; stale rejection changes no Store data",await snapshot(lossReader),lossAfter);
    first.relay.close();await closeProfile(lossRuntime);
    const cold=await launch("original-native-relay-lost-ack-profile");
    const coldReader=await connect(cold,readerId);
    same("cold Chromium independently preserves original lost relay ACK object and events",await snapshot(coldReader),lossAfter);
    const second=await connectLossRelay(cold,false);
    same("fresh actual original native relay cannot fabricate exact receipt recovery",
      await second.relayD7.readbackInOriginalKernel({preview_token:p.handle.preview_token,
        package_digest:p.handle.package_digest,semantic_digest:p.handle.semantic_digest,
        mode:"merge",ciphertextSha256:sealed.ciphertextSha256}),{status:"OUTCOME_UNKNOWN"});
    await assert.rejects(second.relayD7.commitInOriginalKernel(args));
    check("fresh relay rejects old preview without new approval or import",second.preliminary===0&&reviewCalls===start.review+1);
    check("cold recovery dispatches read-only original commands and no import effects",
      second.issued.length>0&&second.issued.every(c=>c.method==="getWorkspace")&&
      second.issued.every(c=>second.acknowledged.filter(a=>a.id===c.id&&a.ok).length===1)&&
      commitCalls===start.commit&&cancelCalls===start.cancel&&previewCalls===start.preview+1);
    same("cold relay readback and denied replay leave original Store and event journal unchanged",await snapshot(coldReader),lossAfter);
    second.relay.close();await second.relayPage.close();
    report.observations.nativeRelayLostAck={actualCompiledTrustedRealm:true,actualOriginalControlHttp:true,
      actualNativeRelay:true,actualK036:true,actualChromium:true,actualDPAPI:true,actualAge:true,
      originalCommitCommands:1,acknowledgedCommitCommands:0,exactReceiptObservedOnlyByHarness:true,
      oldRelayDetached:true,independentSignedReadback:true,coldBrowserRestart:true,
      expiredReaderProofDenied:true,freshReaderProofCurrent:true,
      freshRelayRecovery:"OUTCOME_UNKNOWN",replayed:false,additionalImportCommands:0,
      additionalHumanReviews:0,actualPrivateOwner:false,actualIndependentHumanReview:false,actualInstalledProduct:false};
  }
  report.status="PASS_SCOPED_PUBLIC_WINDOWS_D7_NATIVE_RELAY_LOST_ACK";
}catch(e){
  report.status="FAIL";report.error={code:e.code??null,message:String(e.message).slice(0,600)};console.log("PUBLIC_WINDOWS_TEST_FAILED",report.error.code??"ERROR",report.error.message);
}finally{
  for(const stop of subscriptions)stop();
  for(const close of ports)close();
  for(const context of browserContexts)await context.close();
  for(const server of servers){server.closeAllConnections();await new Promise(r=>server.close(r));}
  if(temp)rmSync(temp,{recursive:true,force:true});
  console.log("PUBLIC_WINDOWS_D7_NATIVE_RELAY_LOST_ACK_OBSERVATION "+JSON.stringify(report));
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+"\n");
  await new Promise((resolve,reject)=>process.stdout.write("",err=>err?reject(err):resolve()));
  await new Promise((resolve,reject)=>process.stderr.write("",err=>err?reject(err):resolve()));
  process.exit(report.status==="PASS_SCOPED_PUBLIC_WINDOWS_D7_NATIVE_RELAY_LOST_ACK"?0:1);
}
