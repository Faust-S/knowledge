#!/usr/bin/env node
// Public, synthetic original Kernel history witness. No private code or owner.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,existsSync,cpSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,isAbsolute,extname,sep} from "node:path";
import {chromium} from "playwright";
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
  workspace:{...workspacePassport.permissions.workspace,soft_delete:true,restore:true,purge:true},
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
const report={schema:"IWXA_PUBLIC_K036_EXPORT_OBSERVATION/1",status:"RUNNING",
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
  return execFileSync("python3",["-c","import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",path,member],{maxBuffer:16*1024*1024});
}
let temp;
try{
  check('actual Linux qualification runner',process.platform==='linux'&&process.arch==='x64');
  check("exact accepted kernel ZIP",hash(readFileSync(archive))===archiveSha256);
  const members=execFileSync('python3',['-c','import zipfile,sys;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))',archive],{encoding:'utf8',maxBuffer:1024*1024}).trim().split(/\r?\n/);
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
    return {...info,t1:methods("t1",["createWorkspace","commitObjectGraph","getWorkspace","getObject","listObjects","listEventsSince","softDeleteWorkspace","restoreWorkspace","purgePreview","purgeCancel"]),
      t2:methods("t2",["exportPreview","exportPackage","confirmExport","importPreview","importCommit","importCancel"])};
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


  // Direct original T2 fixture operations, not a D7/installed product gate.
  // The same immutable ZIP is deliberately admitted by two NEW previews.
  const target=await launch("receipt-provenance-target"),targetWriter=await connect(target),targetReader=await connect(target,readerId);
  await targetWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const readAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,clock:Date.now,
    operations:["t1.getWorkspace","t1.getObject","t1.listObjects","t1.listEventsSince"]});
  async function read(client){
    const signed=createSubjectKernelBinding({kernel:publicFacade(client),access:readAuthority.access,clock:Date.now});
    return {objects:await signed.listObjects({workspace_id:ws,include_deleted:true}),
      events:await signed.listEventsSince(ws),object:await signed.getObject(ws,objectId)};
  }
  const initial=await read(targetReader);
  same("first recipient initially empty",initial.objects.length,0);
  check("independent reader lacks original import grant",!targetReader.granted_operations.includes("t2.importCommit"));
  async function apply(client,zip,selectedPlan){
    const preview=await client.t2.importPreview(zip.bytes);
    assert.equal(preview.package_digest,zip.package_digest);
    assert.equal(preview.semantic_digest,zip.semantic_digest);
    const receipt=await client.t2.importCommit({preview_token:preview.preview_token,
      package_digest:preview.package_digest,plan:selectedPlan});
    assert.equal(receipt.package_digest,preview.package_digest);
    assert.equal(receipt.semantic_digest,preview.semantic_digest);
    return {preview,receipt};
  }
  const p={...plan,conflict:"skip"};
  const first=await apply(targetWriter,artifact,p);
  check("first original import creates one object",first.receipt.applied.objects_inserted===1&&
    typeof first.receipt.import_id==="string"&&first.receipt.format==="iwxa.import.receipt");
  const state1=await read(targetReader);
  same("original independent reader sees first restored object",state1.object.object.data,{value:17});
  const second=await apply(targetWriter,artifact,p);
  check("two separately admitted original imports use distinct previews and import identities",
    first.preview.preview_token!==second.preview.preview_token&&first.receipt.import_id!==second.receipt.import_id);
  check("package and semantic digests do not identify an exact attempt within one Store and Workspace",
    first.receipt.package_digest===second.receipt.package_digest&&first.receipt.semantic_digest===second.receipt.semantic_digest&&
    first.receipt.mode===second.receipt.mode&&first.receipt.conflict_policy===second.receipt.conflict_policy);
  const state2=await read(targetReader);
  same("repeated identical package leaves one restored object",state2.objects.length,1);
  const eventRows=state2.events.filter(e=>e.event_type==="iwxa.import.applied");
  check("two original imports leave distinct applied-event identities",eventRows.length>=2&&
    new Set(eventRows.map(e=>e.event_id)).size===eventRows.length);
  const fullExporter=await connect(target,workspaceServiceId);
  check("existing trusted fixture Workspace passport owns full export",
    fullExporter.granted_operations.includes("t2.exportPackage"));
  const historical=await fullExporter.t2.exportPackage(exportOptions);
  check("actual full original export of recipient includes history",historical.bytes[0]===80&&historical.bytes[1]===75&&
    historical.manifest.workspaces.length===1&&historical.manifest.workspaces[0]===ws);
  const copy=await launch("receipt-provenance-copy"),copyWriter=await connect(copy),copyReader=await connect(copy,readerId);
  await copyWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const copyBefore=await read(copyReader);
  same("independent second Store begins with no historical import events",
    copyBefore.events.filter(e=>e.event_type==="iwxa.import.applied").length,0);
  const fullRecipient=await connect(copy,workspaceServiceId);
  check("existing trusted fixture recipient owns original full import",fullRecipient.granted_operations.includes("t2.importCommit"));
  const copied=await apply(fullRecipient,historical,p);
  const copyAfter=await read(copyReader);
  const copiedEvents=copyAfter.events.filter(e=>e.event_type==="iwxa.import.applied");
  for(const e of eventRows)assert.deepEqual(copiedEvents.find(x=>x.event_id===e.event_id),e);
  check("original historical import events cross Store boundary with original IDs and payload",
    eventRows.length>0&&copiedEvents.length>eventRows.length);
  check("copied historical event is not the new local original import receipt",
    copied.receipt.import_id!==first.receipt.import_id&&copied.receipt.import_id!==second.receipt.import_id&&
    copied.receipt.package_digest===historical.package_digest);
  same("independent reader sees copied object",copyAfter.object.object.data,{value:17});
  await closeProfile(copy);
  const reopened=await launch("receipt-provenance-copy"),coldReader=await connect(reopened,readerId);
  same("cold browser read preserves both imported history and new local effect",await read(coldReader),copyAfter);
  same("historical export leaves original recipient Store unchanged",await read(targetReader),state2);
  report.coldBrowserRestart=true;
  report.observations.eventProvenance={originalImportAttempts:2,distinctPreviewTokens:true,distinctImportIds:true,
    samePackageDigest:true,sameSemanticDigest:true,sameTargetWorkspace:true,
    firstApplied: first.receipt.applied,secondApplied:second.receipt.applied,originalHistoricalImportEvents:eventRows.length,
    copiedHistoricalImportEvents:eventRows.length,copyStoreAppliedEvents:copiedEvents.length,
    historicalEventsExact:true,newLocalReceiptDistinct:true,sourceUnchanged:true,independentSignedRead:true,
    actualPrivateOwner:false,actualInstalledProduct:false,exactRecoveryContract:false};

  // Synthetic closed-profile restoration, not a supported user backup
  // mechanism. Neither the original Kernel nor the signed reader is changed.
  // The harness is the only observer with a reference to the later state.
  const fresh=await launch("freshness-target");
  const freshWriter=await connect(fresh),freshReader=await connect(fresh,readerId);
  await freshWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  const accepted=await apply(freshWriter,artifact,p);
  const beforeRollback=await read(freshReader);
  check("first genuine receipt and independent read agree before closed snapshot",
    accepted.receipt.applied.objects_inserted===1&&beforeRollback.object.object.data.value===17&&
    beforeRollback.events.filter(e=>e.event_type==="iwxa.import.applied").length===1);
  await closeProfile(fresh);
  const livePath=join(temp,"freshness-target"),savedPath=join(temp,"freshness-closed-snapshot");
  assert.ok(existsSync(livePath)&&!existsSync(savedPath));
  cpSync(livePath,savedPath,{recursive:true,errorOnExist:true,force:false});
  const later=await launch("freshness-target"),laterWriter=await connect(later),laterReader=await connect(later,readerId);
  same("untouched closed snapshot state survives original restart",await read(laterReader),beforeRollback);
  // A second independently admitted import of the identical archive.
  const next=await apply(laterWriter,artifact,p);
  check("new admitted attempt has distinct original receipt",next.receipt.import_id!==accepted.receipt.import_id&&
    next.receipt.package_digest===accepted.receipt.package_digest&&next.receipt.applied.objects_skipped===1);
  const advanced=await read(laterReader);
  check("original store really advanced to two local import events",advanced.events.filter(e=>e.event_type==="iwxa.import.applied").length===2);
  await closeProfile(later);
  const forward=await launch("freshness-target"),forwardReader=await connect(forward,readerId);
  same("advanced original state survives independent cold restart",await read(forwardReader),advanced);
  await closeProfile(forward);
  // Only disposable synthetic data is replaced by the harness.
  rmSync(livePath,{recursive:true,force:false});
  cpSync(savedPath,livePath,{recursive:true,errorOnExist:true,force:false});
  const restored=await launch("freshness-target"),restoredReader=await connect(restored,readerId);
  check("restored profile uses exact original runtime and read-only original session",
    restoredReader.runtime_version==="0.3.6"&&!restoredReader.granted_operations.includes("t2.importCommit"));
  const proofCountBefore=readAuthority.proofCount;
  const observed=await read(restoredReader);
  check("fresh signed authorization still permits valid read after controlled restoration",
    readAuthority.proofCount>proofCountBefore);
  same("restored signed read equals earlier genuine observation",observed,beforeRollback);
  check("later event is missing after whole synthetic profile restoration",
    observed.events.filter(e=>e.event_type==="iwxa.import.applied").length===1&&
    advanced.events.filter(e=>e.event_type==="iwxa.import.applied").some(e=>!observed.events.some(x=>x.event_id===e.event_id)));
  same("unchanged object data alone does not distinguish earlier and later states",
    observed.object.object.data,advanced.object.object.data);
  await closeProfile(restored);
  const finalRestart=await launch("freshness-target"),finalReader=await connect(finalRestart,readerId);
  same("restored historical state persists through another cold restart",await read(finalReader),observed);
  report.observations.snapshotFreshness={
    firstReceiptObserved:true,secondReceiptObserved:true,distinctImportIds:true,
    preRestoreImportEvents:2,postRestoreImportEvents:1,freshSignedReadAccepted:true,
    restoredEqualsEarlierState:true,objectDataUnchanged:true,restoredStatePersists:true,
    externalObserverDetectsDifference:true,installedAntiRollbackClaim:false,
    syntheticClosedProfileOnly:true,originalRuntimeUnchanged:true,exactRecoveryContract:false
  };

  // Test-only deterministic interleaving of actual original operations.
  // No clock, Kernel, browser persistence or Access verification is replaced.
  const coherent=await launch("read-coherence-target"),cw=await connect(coherent),cr=await connect(coherent,readerId);
  await cw.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  await apply(cw,artifact,p);
  const before=await read(cr);
  const signedRead=createSubjectKernelBinding({kernel:publicFacade(cr),access:readAuthority.access,clock:Date.now});
  const oldObject=await signedRead.getObject(ws,objectId);
  same("independent authorized object read agrees with initial coherent state",oldObject,before.object);
  const revision=oldObject.object.revision;
  const update=await cw.t1.commitObjectGraph({workspace_id:ws,idempotency_key:"qualification-coherence-update",
    object:{object_id:objectId,schema_id:schema,schema_version:version,base_revision:revision,data:{value:23}},
    event:{event_type:"qualification.d7.coherence-updated",payload:{value:23}}});
  check("original atomic graph transaction advances object and event together",
    update.object.revision===revision+1&&update.object.data.value===23&&update.event.event_type==="qualification.d7.coherence-updated");
  const newEvents=await signedRead.listEventsSince(ws);
  const after=await read(cr);
  check("separate signed reads can combine earlier object and later journal",
    oldObject.object.data.value===17&&newEvents.some(e=>e.event_id===update.event.event_id)&&
    !before.events.some(e=>e.event_id===update.event.event_id));
  same("later independent read observes exact committed event journal",newEvents,after.events);
  check("old object plus new journal is neither sampled coherent state",
    JSON.stringify({object:oldObject,events:newEvents})!==JSON.stringify({object:before.object,events:before.events})&&
    JSON.stringify({object:oldObject,events:newEvents})!==JSON.stringify({object:after.object,events:after.events}));
  check("test-only boundary comparison observes changed original object revision",
    after.object.object.revision===revision+1&&after.object.object.data.value===23);
  // Delay only delivery of the REAL original read result to the existing
  // SubjectKernelBinding. Revocation is issued by the temporary test issuer,
  // with unchanged context and actual Ed25519 signed state.
  const authority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,clock:Date.now,operations:["t1.getObject"]});
  let resolveEntered,releaseResult;
  const entered=new Promise(resolve=>{resolveEntered=resolve;});
  const hold=new Promise(resolve=>{releaseResult=resolve;});
  const original=publicFacade(cr);
  let heldCalls=0;
  const delayed=Object.freeze({...original,getObject:async(...args)=>{
    const value=await original.getObject(...args);heldCalls++;resolveEntered();await hold;return value;
  }});
  const bound=createSubjectKernelBinding({kernel:delayed,access:authority.access,clock:Date.now});
  const pending=bound.getObject(ws,objectId);
  // Race the actual read so unexpected early refusal fails rather than hangs.
  await Promise.race([entered,pending.then(()=>{throw Error("EXPECTED_HELD_READ");})]);
  const registryBefore=authority.registryReads;
  authority.revoke();
  check("test issuer publishes signed revoked status during held original read",
    authority.snapshotSignedState().statusFloor["authority:personal"]===2&&heldCalls===1);
  releaseResult();
  const delivered=await pending;
  same("admitted subject read completes despite intervening fixture revocation",delivered,after.object);
  same("subject read postflight checks context but did not request fresh registry state",authority.registryReads,registryBefore);
  await assert.rejects(bound.getObject(ws,objectId),{code:"T3_ACCESS_NOT_PERMITTED"});
  check("next original signed read observes revocation before dispatch",heldCalls===1&&authority.registryReads>registryBefore);
  same("read and revoked read attempts do not change original committed Store",await read(cr),after);
  await closeProfile(coherent);
  const reopenedCoherent=await launch("read-coherence-target"),newReader=await connect(reopenedCoherent,readerId);
  same("independent cold restart preserves coherent post-update state",await read(newReader),after);
  report.observations.readCoherence={distinctOriginalReadCalls:true,originalAtomicGraphCommit:true,
    oldObjectNewJournalObserved:true,oldRevision:revision,newRevision:revision+1,
    mixedResultNeitherSampledState:true,deliveredAdmittedReadAfterFixtureRevocation:true,
    nextReadDeniedBeforeKernel:true,originalRegistryNotRecheckedDuringHeldRead:true,
    originalStoreUnchangedByReads:true,coldReadback:true,
    fixtureAuthorityOnly:true,installedProduct:false,atomicWholeWorkspaceRead:false,
    exactRecoveryContract:false};

  // Research-only reuse of the original full Workspace export. The native
  // export authority is separate from the independent reader. No raw Store
  // reads or writes, no new public operation, no actual purge.
  const obsRuntime=await launch("export-observation"),obsWriter=await connect(obsRuntime),obsReader=await connect(obsRuntime,readerId);
  const obsExporter=await connect(obsRuntime,workspaceServiceId);
  await obsWriter.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  await apply(obsWriter,artifact,p);
  const exportAuthority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,clock:Date.now,
    operations:["t2.exportPreview","t2.exportPackage","t2.confirmExport"]});
  const exFacade=Object.freeze({...publicFacade(obsExporter),
    exportPreview:(...a)=>obsExporter.t2.exportPreview(...a),
    exportPackage:(...a)=>obsExporter.t2.exportPackage(...a),
    confirmExport:(...a)=>obsExporter.t2.confirmExport(...a)});
  const signedExporter=createSubjectKernelBinding({kernel:exFacade,access:exportAuthority.access,clock:Date.now});
  const observationReader=createSubjectKernelBinding({kernel:publicFacade(obsReader),access:readAuthority.access,clock:Date.now});
  const captureState=async()=>({...await read(obsReader),workspace:await observationReader.getWorkspace(ws)});
  const starting=await captureState();
  check("full original export authority is distinct from independent read authority",
    obsExporter.granted_operations.includes("t2.exportPackage")&&!obsReader.granted_operations.includes("t2.exportPackage"));
  let forbiddenDispatches=0;
  const readOnlyExport=createSubjectKernelBinding({kernel:Object.freeze({...exFacade,exportPackage:async(...a)=>{
    forbiddenDispatches++;return exFacade.exportPackage(...a);
  }}),access:readAuthority.access,clock:Date.now});
  await assert.rejects(readOnlyExport.exportPackage(exportOptions));
  same("independent read-only signed authority cannot dispatch export even with export-capable original facade",forbiddenDispatches,0);
  const xp=await signedExporter.exportPreview(exportOptions);
  check("original full export preview supplies counts but no archive or exact receipt",
    xp.summary.scope_mode==="workspace"&&xp.counts.objects===1&&!Object.hasOwn(xp,"bytes")&&!Object.hasOwn(xp,"manifest"));
  same("original export preview does not change accessible object journal or workspace",await captureState(),starting);
  const exactOld=await signedExporter.exportPackage(exportOptions);
  function completeArchive(a){
    assert.equal(a.summary.scope_mode,"workspace");assert.equal(a.validation.ok,true);
    assert.deepEqual(a.manifest.workspaces,[ws]);
    assert.ok(Object.values(a.manifest.options).every(v=>v===true));
    assert.ok(Object.values(a.summary.excluded_by_permission).every(v=>v===0));
    assert.equal(a.manifest.package_digest,a.package_digest);
    assert.equal(a.manifest.semantic_digest,a.semantic_digest);
    assert.equal(a.size,a.bytes.length);
  }
  completeArchive(exactOld);
  check("authorized original full package is validated and complete in portable scope",
    hex(exactOld.package_digest)&&hex(exactOld.semantic_digest)&&exactOld.manifest.counts.objects===1);
  same("package creation leaves visible business data unchanged",await captureState(),starting);
  const savedOldHash=hash(exactOld.bytes);
  const writeRevision=async(state,value)=>obsWriter.t1.commitObjectGraph({workspace_id:ws,
    idempotency_key:"qualification-export-observation-"+value,
    object:{object_id:objectId,schema_id:schema,schema_version:version,base_revision:state.object.object.revision,data:{value}},
    event:{event_type:"qualification.d7.export-observation-write",payload:{value}}});
  await writeRevision(starting,31);
  const advancedState=await captureState(),exactNew=await signedExporter.exportPackage(exportOptions);
  completeArchive(exactNew);
  check("new original package differs after real atomic data change",
    advancedState.object.object.revision===starting.object.object.revision+1&&
    exactOld.semantic_digest!==exactNew.semantic_digest&&hash(exactOld.bytes)===savedOldHash);
  // Runtime Contract 1.3.0 event schema: undefined is not a JSON value.
  // Normalize only the five declared optional envelope fields when absent
  // in JSON. Do not normalize payloads, null, defined optional fields,
  // required fields, event identities or unknown extensions.
  const optionalEventKeys=new Set(["object_id","revision","causation_id","correlation_id","idempotency_key"]);
  const requiredEventKeys=["event_id","event_type","workspace_id","service_id","occurred_at","payload"];
  const portableEvent=e=>{
    assert.ok(e&&typeof e==="object"&&!Array.isArray(e));
    for(const k of requiredEventKeys)assert.ok(Object.hasOwn(e,k)&&e[k]!==undefined,"missing required event field "+k);
    assert.ok(Object.keys(e).every(k=>requiredEventKeys.includes(k)||optionalEventKeys.has(k)),"unknown event field");
    return Object.fromEntries(Object.entries(e).filter(([k,v])=>!(optionalEventKeys.has(k)&&v===undefined)));
  };
  const fixtureEvent=starting.events.find(e=>e.event_type==="workspace.created");
  assert.ok(fixtureEvent);
  assert.deepEqual(portableEvent({...fixtureEvent,causation_id:undefined}),portableEvent(fixtureEvent));
  assert.notDeepEqual(portableEvent({...fixtureEvent,causation_id:null}),portableEvent({...fixtureEvent,causation_id:undefined}));
  assert.notDeepEqual(portableEvent({...fixtureEvent,causation_id:"qualification:defined"}),portableEvent({...fixtureEvent,causation_id:undefined}));
  assert.notDeepEqual(portableEvent({...fixtureEvent,payload:{modified:true}}),portableEvent(fixtureEvent));
  assert.throws(()=>portableEvent({...fixtureEvent,event_id:undefined}));
  assert.throws(()=>portableEvent({...fixtureEvent,unknown_extension:undefined}));
  check("portable event comparator normalizes only absent optional envelope fields and rejects substantive loss",true);
  async function verifyRoundTrip(a,candidates,label){
    completeArchive(a);
    const witness=await launch("export-observation-copy-"+label);
    try{
      const w=await connect(witness,workspaceServiceId),r=await connect(witness,readerId);
      await w.t1.createWorkspace({workspace_id:ws,profile:"personal"});
      const imported=await apply(w,a,p),out=await read(r);
      const row=imported.preview.preview.objects.find(o=>o.object_id===objectId);
      assert.ok(row);
      const possible=candidates.filter(s=>s.object.object.revision===row.incoming_revision&&
        JSON.stringify(s.object.object.data)===JSON.stringify(out.object.object.data)&&
        s.workspace.updated_at===a.manifest.workspace_states[0].updated_at);
      assert.equal(possible.length,1,"export must match one actual endpoint "+label);
      const expected=possible[0];
      // Original imported history retains original event identity and payload.
      // The recipient adds its own workspace-created and import-applied rows.
      for(const e of expected.events)assert.deepEqual(portableEvent(out.events.find(x=>x.event_id===e.event_id)),portableEvent(e));
      const expectedIds=new Set(expected.events.map(e=>e.event_id));
      assert.equal(out.events.filter(e=>expectedIds.has(e.event_id)).length,expected.events.length);
      const actualWrites=out.events.filter(e=>e.event_type==="qualification.d7.export-observation-write");
      assert.deepEqual(actualWrites.map(portableEvent),expected.events.filter(e=>e.event_type==="qualification.d7.export-observation-write").map(portableEvent));
      return expected.object.object.revision;
    }finally{await closeProfile(witness);}
  }
  same("earlier portable package independently restores earlier exact object and history after later commit",
    await verifyRoundTrip(exactOld,[starting,advancedState],"old"),starting.object.object.revision);
  same("new portable package independently restores later exact object and history",
    await verifyRoundTrip(exactNew,[starting,advancedState],"new"),advancedState.object.object.revision);
  const races=[];
  for(let i=0;i<4;i++){
    const pre=await captureState();
    const [a,receipt]=await Promise.all([signedExporter.exportPackage(exportOptions),writeRevision(pre,40+i)]);
    const post=await captureState();
    assert.equal(receipt.object.revision,post.object.object.revision);
    const actualRevision=await verifyRoundTrip(a,[pre,post],"race-"+i);
    races.push({before:pre.object.object.revision,after:post.object.object.revision,observed:actualRevision});
  }
  check("four concurrent original export and graph commit samples match an actual complete fixture endpoint",
    races.length===4&&races.every(r=>r.observed===r.before||r.observed===r.after));
  // Use the original Lifecycle read surface to demonstrate export metadata,
  // not direct database inspection. No purge commit is ever invoked.
  const life=await launch("export-observation-lifecycle"),lifeOwner=await connect(life,workspaceServiceId);
  await lifeOwner.t1.createWorkspace({workspace_id:ws,profile:"personal"});
  await apply(lifeOwner,artifact,p);
  await lifeOwner.t1.softDeleteWorkspace(ws);
  async function inspectBackup(){
    const v=await lifeOwner.t1.purgePreview({workspace_id:ws,acknowledge_no_backup:false});
    assert.equal(await lifeOwner.t1.purgeCancel(v.purge_token),true);
    return v.last_export;
  }
  const missing=await inspectBackup();
  check("original lifecycle initially has no prepared or confirmed export",
    missing.prepared===null&&missing.confirmed===null&&missing.backup_status==="missing");
  await lifeOwner.t2.exportPreview(exportOptions);
  const previewOnly=await inspectBackup();
  check("preview alone creates no prepared export",
    previewOnly.prepared===null&&previewOnly.confirmed===null&&previewOnly.backup_status==="missing");
  const lifecycleArchive=await lifeOwner.t2.exportPackage(exportOptions);
  completeArchive(lifecycleArchive);
  const prepared=await inspectBackup();
  check("full original export creates durable prepared metadata without confirmed backup",
    prepared.prepared?.package_digest===lifecycleArchive.package_digest&&prepared.confirmed===null&&prepared.backup_status==="missing");
  const saved=join(temp,"synthetic-confirmed-export.iwxa");
  writeFileSync(saved,lifecycleArchive.bytes);
  assert.equal(hash(readFileSync(saved)),hash(lifecycleArchive.bytes));
  const confirmedReceipt=await lifeOwner.t2.confirmExport({package_digest:lifecycleArchive.package_digest,workspace_ids:[ws]});
  const confirmed=await inspectBackup();
  check("separate original confirmation recognizes saved full archive as current for lifecycle",
    confirmedReceipt.confirmations===1&&confirmed.confirmed?.package_digest===lifecycleArchive.package_digest&&confirmed.backup_status==="current");
  // Use a real subsequent lifecycle transition and a graph write; do not
  // assert timestamp monotonicity by substituting clocks.
  await lifeOwner.t1.restoreWorkspace(ws);
  const restoredObject=await lifeOwner.t1.getObject(ws,objectId);
  await lifeOwner.t1.commitObjectGraph({workspace_id:ws,idempotency_key:"qualification-export-later-lifecycle",
    object:{object_id:objectId,schema_id:schema,schema_version:version,base_revision:restoredObject.object.revision,data:{value:99}},
    event:{event_type:"qualification.d7.export-observation-later",payload:{value:99}}});
  await lifeOwner.t1.softDeleteWorkspace(ws);
  const stale=await inspectBackup();
  check("historical full backup confirmation remains but later state is classified stale",
    stale.confirmed?.package_digest===lifecycleArchive.package_digest&&stale.backup_status==="stale");
  await closeProfile(life);
  const lifeCold=await launch("export-observation-lifecycle"),coldOwner=await connect(lifeCold,workspaceServiceId);
  const coldPreview=await coldOwner.t1.purgePreview({workspace_id:ws,acknowledge_no_backup:false});
  assert.equal(await coldOwner.t1.purgeCancel(coldPreview.purge_token),true);
  check("original prepared and confirmed metadata persists across cold restart without purge",
    coldPreview.last_export.backup_status==="stale"&&coldPreview.last_export.confirmed?.package_digest===lifecycleArchive.package_digest);
  report.observations.exportObservation={actualOriginalFullExport:true,readOnlyExportDenied:true,previewMetadataAbsent:true,
    portableBeforeAfterMatch:true,portableEventComparatorNegativeControls:true,concurrentSamples:races,preparedMetadataObserved:true,confirmationSeparate:true,
    originalLifecycleCurrentThenStale:true,metadataColdPersistent:true,purgeCommits:0,
    portableScopeOnly:true,wholeStoreAtomicRead:false,independentFreshnessWitness:false,exactImportRecovery:false,
    syntheticFixtureOnly:true,actualInstalledProduct:false};
  report.status="PASS_SCOPED_PUBLIC_K036_EXPORT_OBSERVATION";
}catch(e){
  report.status="FAIL";report.error={code:e.code??null,message:String(e.message).slice(0,500)};
  console.log("PUBLIC_K036_EXPORT_OBSERVATION_FAILED",report.error.code??"ERROR",report.error.message);
}finally{
  for(const stop of subscriptions)stop();for(const close of ports)close();
  for(const context of browserContexts)await context.close();
  for(const server of servers){server.closeAllConnections();await new Promise(r=>server.close(r));}
  if(temp)rmSync(temp,{recursive:true,force:true});
  console.log("PUBLIC_K036_EXPORT_OBSERVATION_OBSERVATION "+JSON.stringify(report));
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+"\n");
  await new Promise((resolve,reject)=>process.stdout.write("",err=>err?reject(err):resolve()));
  process.exit(report.status==="PASS_SCOPED_PUBLIC_K036_EXPORT_OBSERVATION"?0:1);
}
