// Original D03 producer, original security-qualified Kernel, original D08
// receiver. A synthetic D03 decision from its original factory is persisted
// by its ORIGINAL owner service. No synthetic .iwxa, no direct storage, no
// changed grant, no importCommit. This proves (or fails to prove) the
// ordinary T2 preview/cancel boundary, NOT a positive interdomain transfer
// or the complete professional D03 research workflow.
import assert from "node:assert/strict";
import {createHash,X509Certificate} from "node:crypto";
import {connect} from "node:tls";
import {execFileSync} from "node:child_process";
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import {resolve,join,dirname} from "node:path";
import {pathToFileURL} from "node:url";

const [siteArg,d03Arg,domainArg,coreArg]=process.argv.slice(2);
const need=(ok,code)=>{if(!ok)throw Error("D08_D03_EXCHANGE_"+code)};
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const json=p=>JSON.parse(readFileSync(p,"utf8"));
const load=(root,p)=>import(pathToFileURL(join(root,p)).href);
const git=(root,ref)=>execFileSync("git",["rev-parse",ref],{cwd:root,encoding:"utf8"}).trim();
const D03="ru.iwxa.artbazy.workspace",D08="ru.iwxa.marketops.workspace";
const SCHEMA="ru.iwxa.artbazy.management-decision";
const ARTIFACT="iwxa-kernel-k036-security-20261204-qualified.1";
const CORE="100dcb40bfb95fbdd495a6b91c92dbc379e6e035";
const SOURCE="4e094cfe40a9cc04ec24cab3b1af5af17efc8f09";
const MODEL="7677824cc2e9b333a2b07cffe26cd8e2c45da25a";
const RUNTIME_SHA="6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75";
const log=code=>console.log("D08_D03_EXCHANGE_"+code+"=PASS");
const save=(p,value)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,JSON.stringify(value,null,2)+"\n",{flag:"wx"});};
const copy=(from,to)=>{mkdirSync(dirname(to),{recursive:true});cpSync(from,to,{recursive:true,errorOnExist:true,force:false});};
const ordered=rows=>[...rows].sort((a,b)=>a.workspace_id.localeCompare(b.workspace_id));
const temp=mkdtempSync(join(tmpdir(),"d08-d03-exchange-"));
const browsers=[],servers=[];
let stage="INPUT";
try{
 need(process.argv.length===6&&siteArg&&d03Arg&&domainArg&&coreArg,"USAGE");
 const site=resolve(siteArg),d03=resolve(d03Arg),domain=resolve(domainArg),core=resolve(coreArg),dist=join(site,"dist");
 need(git(core,"HEAD")===CORE&&git(d03,"HEAD")===SOURCE&&git(domain,"HEAD")===MODEL,"PIN");
 const active=json(join(site,"runtime/t3-platform/candidate.json"));
 const pin=json(join(site,"runtime/t3-platform/0.4.4/release.json"));
 const sourceActive=json(join(d03,"runtime/t3-platform/active.json"));
 const sourcePin=json(join(d03,"runtime/t3-platform",sourceActive.version,"release.json"));
 need(active.version==="0.4.4"&&pin.sourceCommit===CORE&&pin.kernelArtifact===ARTIFACT&&sourcePin.kernelArtifact===ARTIFACT&&pin.originalRuntimeSha256===RUNTIME_SHA&&sourcePin.originalRuntimeSha256===RUNTIME_SHA,"RELEASE");
 const current=json(join(dist,"_iwxa/current.json"));
 need(current.runtime_version==="0.3.6"&&current.contract_version==="1.3.0"&&current.runtime_url==="/_iwxa/runtime/0.3.6/runtime.js"&&sha(readFileSync(join(dist,current.runtime_url.slice(1))))===RUNTIME_SHA,"RUNTIME");
 const sourceConfig=join(d03,"runtime/t3-config"),sourceDomain=json(join(sourceConfig,"domain.json")),targetDomain=json(join(dist,"_iwxa/domain.json"));
 const sourcePassport=json(join(sourceConfig,"calculation-passport.json")),targetPassport=json(join(dist,"_iwxa/services",D08+".json"));
 need(sourceDomain.origin==="https://artbazy.ru"&&sourceDomain.workspace_profile==="organization"&&targetDomain.origin==="https://market-ops.ru"&&targetDomain.workspace_profile==="personal"&&targetDomain.runtime.artifactId===ARTIFACT,"DOMAIN");
 need(sourcePassport.service_id===D03&&sourcePassport.permissions.workspace.create===true&&sourcePassport.permissions.objects.write.includes(SCHEMA)&&sourcePassport.permissions.packages.export===true,"SOURCE_AUTHORITY");
 need(targetPassport.service_id===D08&&targetPassport.input_object_types.includes(SCHEMA)&&targetPassport.permissions.objects.read.includes(SCHEMA)&&!targetPassport.output_object_types.includes(SCHEMA)&&!targetPassport.permissions.objects.write.includes(SCHEMA)&&!targetPassport.permissions.objects.delete.includes(SCHEMA)&&targetPassport.permissions.packages.import_scope==="writable_objects","RECEIVER_AUTHORITY");
 assert.deepEqual(sourcePassport.schemas[SCHEMA],targetPassport.schemas[SCHEMA]);
 log("ORIGINAL_DECLARATIONS");

 stage="FACTORY";
 const {dynamicDecisionRecordFixture,auditDynamicDecisionRecord}=await load(d03,"runtime/artbazy-module/w5-dynamic-decision-record-audit.mjs");
 const {prepareDynamicManagementDecisionRecord,normalizeDynamicManagementDecisionRecord}=await load(d03,"runtime/artbazy-module/w5-dynamic-decision-record.mjs");
 need(auditDynamicDecisionRecord().status==="PASS","ORIGINAL_FACTORY_AUDIT");
 const data=prepareDynamicManagementDecisionRecord(dynamicDecisionRecordFixture());
 assert.deepEqual(normalizeDynamicManagementDecisionRecord(structuredClone(data)),data);
 const workspace=data.workspace_id,object=data.record_id;
 need(data.status==="MANAGEMENT_DECISION_DRAFT"&&data.action_authorized===false&&data.client_result_accepted===false,"DRAFT_ONLY");
 const sourceRoot=join(temp,"d03");
 // Only original shared runtime files, exact D03 declarations, and original
 // service-catalog layout. No D08 service or application in the producer.
 // The original loader dynamically imports /_iwxa/validator.js before it
 // loads the runtime. Run 49373021975 omitted this required original file.
 // Keep all original shared support files, never substitute a validator.
 for(const p of ["_iwxa/loader.js","_iwxa/validator.js","_iwxa/current.json","_iwxa/runtime"])copy(join(dist,p),join(sourceRoot,p));
 for(const p of ["_iwxa/loader.js","_iwxa/validator.js","_iwxa/current.json",current.runtime_url.slice(1)])need(readFileSync(join(sourceRoot,p)).equals(readFileSync(join(dist,p))),"SOURCE_SUPPORT_BYTES");
 log("ORIGINAL_SOURCE_SUPPORT_COMPLETE");
 for(const [from,to] of [["domain.json","_iwxa/domain.json"],["domain-shell.json","_iwxa/domain-shell.json"],["workspace.config.json","workspace/workspace.config.json"],["security/capability-control-plane.json","_iwxa/security/capability-control-plane.json"],["calculation-passport.json","_iwxa/services/"+D03+".json"]])copy(join(sourceConfig,from),join(sourceRoot,to));
 const passportPath="_iwxa/services/"+D03+".json";
 const catalog=json(join(dist,"_iwxa/service-catalog.json"));
 save(join(sourceRoot,"_iwxa/service-catalog.json"),{...catalog,count:1,entries:[{service_id:D03,service_version:sourcePassport.service_version,base_path:sourcePassport.base_path,supported_levels:sourcePassport.supported_levels,file:passportPath,sha256:sha(readFileSync(join(sourceRoot,passportPath)))}]});
 const {serveRealKernelHost}=await load(core,"scripts/real-kernel-e2e.mjs");
 const puppeteer=createRequire(join(site,"package.json"))("puppeteer");
 const errorCatalog=new Set(json(join(core,"src/kernel-client/contracts/runtime-1.3.0/error-catalogue.json")).errors.map(e=>e.code));
 async function open(root,origin,profile,side){
  stage=side+"_SERVER";
  const live=await serveRealKernelHost(root,{independentWitness:true,previewOrigin:false});
  servers.push(live.server);
  const local=new URL(live.origin),port=Number(local.port);
  need(local.protocol==="https:"&&local.hostname==="127.0.0.1"&&port>0,"LOOPBACK");
  const spki=await new Promise((ok,bad)=>{
   const s=connect({host:"127.0.0.1",port,rejectUnauthorized:false},()=>{
    try{ok(createHash("sha256").update(new X509Certificate(s.getPeerCertificate().raw).publicKey.export({type:"spki",format:"der"})).digest("base64"))}catch(e){bad(e)}finally{s.end()}
   });
   s.on("error",bad);s.setTimeout(10000,()=>s.destroy(Error("TLS_TIMEOUT")));
  });
  const hostname=new URL(origin).hostname;
  stage=side+"_BROWSER";
  const browser=await puppeteer.launch({headless:true,userDataDir:join(temp,profile),executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage","--no-proxy-server","--host-resolver-rules=MAP "+hostname+" 127.0.0.1:"+port+", MAP * ~NOTFOUND","--ignore-certificate-errors-spki-list="+spki,"--disable-background-networking","--no-first-run"]});
  browsers.push(browser);
  const page=await browser.newPage();page.setDefaultTimeout(90000);
  stage=side+"_WITNESS_DOCUMENT";
  const response=await page.goto(origin+"/__t2_independent_readback__",{waitUntil:"domcontentloaded"});
  need(response?.status()===200,"WITNESS_ROUTE");
  need(await page.evaluate(expected=>location.origin===expected&&isSecureContext,origin),"ORIGIN");
  stage=side+"_LOADER";
  await page.waitForFunction(()=>typeof globalThis.IWXA?.connect==="function");
  // Ask only the original loader for its runtime description. Explicitly
  // report original typed failures without emitting private values.
  const description=await page.evaluate(async()=>{
   try{return {ok:true,value:await globalThis.IWXA._describe()};}
   catch(e){return {ok:false,code:typeof e?.code==="string"?e.code:null,name:e?.name??null};}
  });
  if(!description.ok){
   const code=errorCatalog.has(description.code)?description.code:"LOADER_OTHER";
   console.error("D08_D03_EXCHANGE_KERNEL_CODE="+code);
   throw Error("D08_D03_EXCHANGE_LOADER");
  }
  need(description.value.origin===origin&&description.value.runtime_version==="0.3.6"&&description.value.contract_version==="1.3.0","LOADER_IDENTITY");
  log(side+"_ORIGINAL_LOADER");
  return page;
 }
 async function checked(page,step,service,operation,args){
  stage=step;
  // The operation remains the original client method; return only the
  // canonical result or a fixed typed failure. Never persist a test client.
  const response=await page.evaluate(async({service,operation,args})=>{
   try{
    const c=await globalThis.IWXA.connect({service_id:service,required_levels:["T0","T1","T2"]});
    if(c.mode!=="full"||c.contract_version!=="1.3.0"||!Array.isArray(c.granted_operations))return {ok:false,code:"CONNECT_SHAPE"};
    if(operation==="grants")return {ok:true,value:c.granted_operations};
    if(!c.granted_operations.includes(operation))return {ok:false,code:"OPERATION_NOT_GRANTED"};
    const [tier,method]=operation.split(".");
    const value=await c[tier][method](...args);
    return {ok:true,value:operation==="t2.exportPackage"?{bytes:Array.from(value.bytes),digest:value.package_digest,semantic:value.semantic_digest,size:value.size}:value};
   }catch(e){return {ok:false,code:typeof e?.code==="string"?e.code:null,name:e?.name??null};}
  },{service,operation,args});
  if(!response.ok){
   const code=errorCatalog.has(response.code)||["CONNECT_SHAPE","OPERATION_NOT_GRANTED"].includes(response.code)?response.code:"KERNEL_OTHER";
   console.error("D08_D03_EXCHANGE_KERNEL_CODE="+code);
   throw Error("D08_D03_EXCHANGE_OPERATION");
  }
  return response.value;
 }
 stage="SOURCE_OWNER_SAVE";
 const source=await open(sourceRoot,sourceDomain.origin,"source-profile","SOURCE");
 const required=["t1.createWorkspace","t1.putObject","t1.getObject","t1.getWorkspace","t2.exportPreview","t2.exportPackage","t2.confirmExport"];
 const grants=await checked(source,"SOURCE_CONNECT",D03,"grants",[]);
 need(required.every(o=>grants.includes(o)),"SOURCE_GRANTS");
 const w=await checked(source,"SOURCE_CREATE_WORKSPACE",D03,"t1.createWorkspace",[{workspace_id:workspace,profile:"organization",capabilities:[]}]);
 need(w.profile==="organization"&&w.workspace_id===workspace,"SOURCE_WORKSPACE");
 await checked(source,"SOURCE_PUT_OBJECT",D03,"t1.putObject",[{workspace_id:workspace,object_id:object,schema_id:SCHEMA,schema_version:"1.0.0",base_revision:0,data,extensions:{},event:{event_type:"artbazy.management-decision.draft-saved",payload:{qualification_fixture:true,acceptance_implied:false,action_authorized:false}}}]);
 const before=(await checked(source,"SOURCE_OBJECT_READBACK",D03,"t1.getObject",[workspace,object]))?.object;
 need(before&&before.created_by_service===D03&&before.updated_by_service===D03&&before.revision===1,"SOURCE_READBACK");
 const options={workspaces:[workspace],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
 const preview=await checked(source,"SOURCE_EXPORT_PREVIEW",D03,"t2.exportPreview",[options]);
 need(preview.counts.objects===1&&preview.summary.included.objects===1&&preview.summary.excluded_by_permission.objects===0,"SOURCE_EXPORT_SCOPE");
 const artifact=await checked(source,"SOURCE_EXPORT_PACKAGE",D03,"t2.exportPackage",[options]);
 const made={before,workspace:w,...artifact};
 /* Remove the formerly monolithic source evaluation: each original operation
    is now checked separately, with the exact same grants and payload. */

 assert.deepEqual(made.before.data,data);
 need(made.before.revision===1&&made.before.object_id===object&&made.before.workspace_id===workspace&&made.before.schema_id===SCHEMA,"SOURCE_IDENTITY");
 stage="SOURCE_CANONICAL_PROJECTION";
 const reader=await load(domain,"model/artbazy-native-decision-source.mjs");
 const projected=await reader.readArtBazyNativeDecision({
  getWorkspace:w=>source.evaluate(async({service,w})=>(await globalThis.IWXA.connect({service_id:service})).t1.getWorkspace(w),{service:D03,w}),
  getObject:(w,o)=>source.evaluate(async({service,w,o})=>(await globalThis.IWXA.connect({service_id:service})).t1.getObject(w,o),{service:D03,w,o})
 },{workspaceId:workspace,objectId:object,expectedRevision:1});
 need(projected.sourceWorkspaceProfile==="organization"&&projected.reference.objectId===object&&!projected.sourceResearchVerified&&!projected.professionalResultAccepted,"SOURCE_READER");
 log("ORIGINAL_OWNER_PHYSICAL_READBACK");
 stage="SOURCE_EXPORT";
 const archive=join(temp,"decision.iwxa"),bytes=Buffer.from(made.bytes);
 need(bytes.length>0&&bytes.length===made.size&&typeof made.digest==="string"&&typeof made.semantic==="string","ARTIFACT");
 writeFileSync(archive,bytes,{flag:"wx",mode:0o600});
 assert.deepEqual(readFileSync(archive),bytes);
 const confirmed=await source.evaluate(async({service,workspace,digest})=>{
  const c=await globalThis.IWXA.connect({service_id:service,required_levels:["T1","T2"]});
  return c.t2.confirmExport({package_digest:digest,workspace_ids:[workspace]});
 },{service:D03,workspace,digest:made.digest});
 need(confirmed.package_digest===made.digest,"EXPORT_RECEIPT");
 log("ORIGINAL_IWXA_EXPORT");
 stage="RECEIVER_PREVIEW";
 const target=await open(dist,targetDomain.origin,"receiver-profile","RECEIVER");
 stage="RECEIVER_PREVIEW";
 const result=await target.evaluate(async({service,schema,workspace,object,bytes,digest,semantic})=>{
  const c=await globalThis.IWXA.connect({service_id:service,required_levels:["T1","T2"]});
  if(c.mode!=="full"||c.contract_version!=="1.3.0"||!["t2.importPreview","t2.importCancel","t1.listWorkspaces","t1.getObject"].every(o=>c.granted_operations.includes(o)))throw Error("D08_D03_EXCHANGE_RECEIVER_GRANTS");
  const before=await c.t1.listWorkspaces({include_deleted:true});
  const h=await c.t2.importPreview(Uint8Array.from(bytes));
  const p=h.preview;
  let cancelled=false;
  try{
   const row=p.objects.find(r=>r.workspace_id===workspace&&r.object_id===object);
   // Metadata may be offered for preview, not a permission to persist it.
   // The entire one-object payload must be excluded by the original scope.
   const ok=h.package_digest===digest&&h.semantic_digest===semantic&&p.scope_mode==="writable_objects"&&p.totals.objects===1&&p.included.objects===0&&p.excluded_by_permission.objects===1&&(!row||row.schema_id===schema);
   if(!ok)throw Error("D08_D03_EXCHANGE_RECEIVER_SCOPE_NOT_EXCLUDED");
  }finally{cancelled=await c.t2.importCancel(h.preview_token);}
  if(cancelled!==true)throw Error("D08_D03_EXCHANGE_RECEIVER_CANCEL");
  const after=await c.t1.listWorkspaces({include_deleted:true});
  return {before,after,excluded:p.excluded_by_permission.objects,cancelled,scope:p.scope_mode};
 },{service:D08,schema:SCHEMA,workspace,object,bytes:Array.from(readFileSync(archive)),digest:made.digest,semantic:made.semantic});
 assert.deepEqual(ordered(result.before),ordered(result.after));
 need(result.excluded===1&&result.cancelled&&result.scope==="writable_objects"&&!result.after.some(w=>w.workspace_id===workspace),"RECEIVER_NO_IMPORT");
 log("FOREIGN_WRITE_EXCLUDED");
 log("PREVIEW_CANCEL_NO_WORKSPACE_MUTATION");
 stage="SOURCE_AFTER";
 const after=await source.evaluate(async({service,workspace,object})=>(await (await globalThis.IWXA.connect({service_id:service})).t1.getObject(workspace,object)).object,{service:D03,workspace,object});
 assert.deepEqual(after,made.before);
 log("SOURCE_UNCHANGED");
 console.log("D08_D03_EXCHANGE_POSITIVE_TRANSFER=NOT_ESTABLISHED");
 console.log("D08_D03_EXCHANGE_OWNER_WORKFLOW_AND_APPLY_BROWSER=NOT_RUN");
}catch(e){
 console.error("D08_D03_EXCHANGE_FAILURE_STAGE="+stage);
 // Do not publish object values, URLs, paths, package bytes or tokens.
 const code=String(e?.message??"").match(/^(?:Error: )?(D08_D03_EXCHANGE_[A-Z0-9_]+)(?=$|\n)/)?.[1];
 console.error("D08_D03_EXCHANGE_FAILURE="+(code??"CONTRACT_OR_BROWSER"));
 console.error("D08_D03_EXCHANGE_FAILURE_TYPE="+(["Error","TypeError","ReferenceError","ProtocolError","TimeoutError","AssertionError"].includes(e?.name)?e.name:"OTHER"));
 process.exitCode=1;
}finally{
 for(const browser of browsers.reverse())await browser.close().catch(()=>{});
 for(const server of servers.reverse())await new Promise(done=>{server.close(()=>done());server.closeAllConnections?.()});
 rmSync(temp,{recursive:true,force:true});
 console.log("D08_D03_EXCHANGE_DISPOSABLE_INPUTS_REMOVED=PASS");
}
