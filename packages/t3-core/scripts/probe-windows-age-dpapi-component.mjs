#!/usr/bin/env node
// Windows public component witness: exact released K036 export, pinned official age,
// actual Windows DPAPI CurrentUser; synthetic identities only, no private T3 code,
// no replacement custodian, no product activation.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,isAbsolute} from "node:path";
import {pathToFileURL,fileURLToPath} from "node:url";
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
const report={schema:"IWXA_WINDOWS_AGE_DPAPI_COMPONENT/1",status:"RUNNING",artifactId,archiveSha256,runtimeSha256,actualAge:false,actualPrivateOwner:false,actualDPAPI:false,actualHumanReview:false,productionActivation:false,storage:"FAKE_INDEXEDDB_FOR_ORIGINAL_EXPORT_ONLY",checks:[],observations:{}};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log("PASS",name);};
const same=(name,a,b)=>{assert.deepEqual(a,b,name);check(name,true);};
const exportOptions={workspaces:[ws],include_history:true,include_relations:true,include_assets:true,include_schemas:true};

const age=process.env.IWXA_D7_AGE,keygen=process.env.IWXA_D7_KEYGEN,ageArchive=process.env.IWXA_AGE_ARCHIVE;
const archivePin="127128b0b996b289f83515cf623665c720260cbfbb3546fbf5954e5f50b7b45f";
const self=fileURLToPath(import.meta.url);
const osKeys=["PATH","SystemRoot","WINDIR","USERPROFILE","APPDATA","LOCALAPPDATA","HOMEDRIVE","HOMEPATH","PSModulePath","ComSpec","ProgramData","PATHEXT","TEMP","TMP","HOME"];
const env={...Object.fromEntries(osKeys.filter(k=>typeof process.env[k]==="string").map(k=>[k,process.env[k]])),AGE_PQC_REQUIRED:"YES"};
const secretBuffers=[];
const keep=b=>{secretBuffers.push(b);return b;};
const wipe=()=>{for(const b of secretBuffers)b.fill(0);};
const powershell=join(process.env.SystemRoot??"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
function run(exe,args,input){
  const r=spawnSync(exe,args,{env,input,stdio:["pipe","pipe","pipe"],windowsHide:true,maxBuffer:16*1024*1024,timeout:30000});
  r.stderr?.fill(0);
  if(r.error||r.signal||r.status===null||!Buffer.isBuffer(r.stdout)){r.stdout?.fill(0);throw Error("OS_PROCESS_UNAVAILABLE");}
  if(r.status!==0){r.stdout.fill(0);throw Error("OS_PROCESS_REJECTED");}
  return r.stdout;
}
function zipMember(path,member){
  return execFileSync("python",["-c","import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",path,member],{maxBuffer:16*1024*1024});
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
function publicKey(identity){return run(keygen,["-y"],identity).toString("utf8").trim();}
function seal(plain,recipients){const cipher=run(age,["-e",...recipients.flatMap(k=>["-r",k])],plain);requireHybridCarrier(cipher,recipients.length);return cipher;}
function open(path,identity){return run(age,["-d","-i","-",path],identity);}
function failure(name,fn){
  let b;try{b=fn();}catch(e){check(name,e.message==="OS_PROCESS_REJECTED");return;}finally{b?.fill?.(0);}
  throw Error("UNEXPECTED_COMPONENT_SUCCESS");
}
function mutate(b){const c=Buffer.from(b);c[Math.floor(c.length/2)]^=1;return c;}
function coldRead(root,slot,scope,pubDigest,plainDigest){
  const identity=keep(dpapi("Unprotect",readFileSync(join(root,slot)),scope));
  assert.equal(hash(publicKey(identity)),pubDigest,"COLD_PUBLIC_IDENTITY_MISMATCH");
  const clear=keep(open(join(root,"original.age"),identity));
  assert.equal(hash(clear),plainDigest,"COLD_ARCHIVE_MISMATCH");
  wipe();
  console.log("WINDOWS_DPAPI_AGE_COLD_READ=PASS");
}
// New Node process, new DPAPI process, no private keys in arguments or output.
if(process.argv[2]==="--cold"){
  try{
    assert.equal(process.platform,"win32");
    [process.env.IWXA_D7_AGE,process.env.IWXA_D7_KEYGEN].forEach(p=>assert.ok(isAbsolute(p)));
    coldRead(...process.argv.slice(3));
    process.exit(0);
  }catch{wipe();console.log("WINDOWS_DPAPI_AGE_COLD_READ=FAIL");process.exit(1);}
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

  check("pinned official Windows age archive",isAbsolute(ageArchive)&&hash(readFileSync(ageArchive))===archivePin);
  const memberNames=execFileSync("python",["-c","import zipfile,sys;print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))",ageArchive],{encoding:"utf8"}).trim().split(/\r?\n/);
  const executableHashes={};
  for(const [name,exe] of [["age.exe",age],["age-keygen.exe",keygen]]){
    const m=memberNames.filter(x=>x.split("/").at(-1)===name);
    assert.equal(m.length,1);const pinned=zipMember(ageArchive,m[0]);const actual=readFileSync(exe);
    check("exact executable member "+name,isAbsolute(exe)&&hash(actual)===hash(pinned));executableHashes[name]=hash(actual);
    same("native Windows release "+name,run(exe,["--version"]).toString("utf8").trim(),"v1.4.0");
  }
  function key(name){
    const identity=keep(run(keygen,["-pq=true"]));
    const pub=publicKey(identity);
    check("real Windows hybrid key "+name,pub.length===1959&&pub.startsWith("age1pq1"));
    return {identity,pub};
  }
  const exchange=key("exchange"),peer=key("peer"),recovery=key("recovery"),next=key("next");
  check("four independent hybrid keys",new Set([exchange,peer,recovery,next].map(k=>k.pub)).size===4);
  const original=Buffer.from(artifact.bytes),sealed=seal(original,[exchange.pub,peer.pub]),cipherPath=join(temp,"original.age");
  writeFileSync(cipherPath,sealed,{flag:"wx"});
  check("original export protected for two Windows hybrid recipients",requireHybridCarrier(sealed,2)===2);
  const readMatches=(name,path,key)=>{const bytes=keep(open(path,key));check(name,hash(bytes)===archiveDigest);bytes.fill(0);};
  readMatches("independent peer opens exact original package",cipherPath,peer.identity);
  failure("recovery key cannot decrypt exchange package",()=>open(cipherPath,recovery.identity));
  const exchangeScope="exchange:synthetic-subject",recoveryScope="recovery:synthetic-subject";
  const wrapped=dpapi("Protect",exchange.identity,exchangeScope),recoveryWrapped=dpapi("Protect",recovery.identity,recoveryScope);
  check("real DPAPI persists encrypted identity not clear identity",wrapped.length>0&&!wrapped.equals(exchange.identity)&&!wrapped.includes(exchange.identity));
  const exchangeFile=join(temp,"exchange.dpapi"),recoveryFile=join(temp,"recovery.dpapi");
  writeFileSync(exchangeFile,wrapped,{flag:"wx"});writeFileSync(recoveryFile,recoveryWrapped,{flag:"wx"});
  failure("DPAPI refuses wrong purpose entropy",()=>dpapi("Unprotect",wrapped,recoveryScope));
  failure("DPAPI refuses modified protected blob",()=>dpapi("Unprotect",mutate(wrapped),exchangeScope));
  const backup=seal(exchange.identity,[recovery.pub]),backupPath=join(temp,"backup.age");
  writeFileSync(backupPath,backup,{flag:"wx"});
  same("recovery backup protected only for recovery key",requireHybridCarrier(backup,1),1);
  failure("exchange peer cannot open key backup",()=>open(backupPath,peer.identity));
  const expectedIdentityDigest=hash(exchange.identity),expectedPublicDigest=hash(exchange.pub);
  exchange.identity.fill(0);recovery.identity.fill(0);
  function cold(slot,label){
    const child=spawnSync(process.execPath,[self,"--cold",temp,slot,exchangeScope,expectedPublicDigest,archiveDigest],
      {env:{...env,IWXA_D7_AGE:age,IWXA_D7_KEYGEN:keygen},encoding:"utf8",windowsHide:true,timeout:60000,maxBuffer:8192});
    check(label,!child.error&&child.status===0&&child.stdout.trim()==="WINDOWS_DPAPI_AGE_COLD_READ=PASS");
  }
  cold("exchange.dpapi","fresh Windows Node and DPAPI processes read exact protected .iwxa");
  rmSync(exchangeFile);check("source synthetic DPAPI slot removed",!existsSync(exchangeFile));
  const restoredRecovery=keep(dpapi("Unprotect",readFileSync(recoveryFile),recoveryScope));
  check("stored recovery identity derives exact prior recovery recipient",publicKey(restoredRecovery)===recovery.pub);
  const corruptPath=join(temp,"corrupt-backup.age");writeFileSync(corruptPath,mutate(backup),{flag:"wx"});
  failure("native Windows age rejects damaged recovery backup",()=>open(corruptPath,restoredRecovery));
  const restored=keep(open(backupPath,restoredRecovery));
  check("actual age recovers original identity bytes",hash(restored)===expectedIdentityDigest&&publicKey(restored)===exchange.pub);
  writeFileSync(exchangeFile,dpapi("Protect",restored,exchangeScope),{flag:"wx"});
  cold("exchange.dpapi","restored DPAPI slot usable in separate fresh process");
  const rotatedPath=join(temp,"rotated.age");writeFileSync(rotatedPath,seal(original,[next.pub,peer.pub]),{flag:"wx"});
  readMatches("new Windows exchange key opens newly protected package",rotatedPath,next.identity);
  failure("old recovered exchange key excluded from new ciphertext",()=>open(rotatedPath,restored));
  readMatches("old recovered key still opens previously delivered ciphertext",cipherPath,restored);
  report.actualAge=true;report.actualDPAPI=true;
  report.observations.windows={platform:process.platform,arch:process.arch,archiveSha256:archivePin,executableHashes,nativeVersion:"v1.4.0",keysGenerated:4,coldNodeProcesses:2,actualDPAPI:true,scope:"CurrentUser",backupRecipients:1,identityTransfer:"SAME_WINDOWS_USER_AND_DEVICE_FIXTURE",ciphertextBytes:sealed.length,backupBytes:backup.length,privateOwner:false,physicalEndUserDevice:false,independentSID:false,actualHumanReview:false,actualRegistry:false,rawBackupIdentity:true,officialArchiveChecksumMatched:true,releaseProofVerified:false};
  report.status="PASS_SCOPED_WINDOWS_AGE_DPAPI_COMPONENT";
}catch(e){
  report.status="FAIL";report.error={code:e.code??null,message:String(e.message).slice(0,200)};
  console.log("WINDOWS_AGE_DPAPI_FAILED",report.error.message);
}finally{
  wipe();
  if(temp)rmSync(temp,{recursive:true,force:true,maxRetries:2});
  console.log("IWXA_WINDOWS_AGE_DPAPI_OBSERVATION "+JSON.stringify(report));
  await new Promise((resolve,reject)=>process.stdout.write("",err=>err?reject(err):resolve()));
  process.exit(report.status==="PASS_SCOPED_WINDOWS_AGE_DPAPI_COMPONENT"?0:1);
}
