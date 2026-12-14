// Isolated original-source contract witness; no research or browser persistence
// claim. Original D03 audit inputs are synthetic and the factory is unmodified.
// Kernel phase uses the exact assembled runtime and original D03 service
// declaration for T0 validation only, with local file transport as in D03's
// own check-artbazy-kernel-connect.mjs. No writes, imports or new permissions.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
const [mode,d03Arg,d08Arg,siteArg]=process.argv.slice(2);
const need=(ok,code)=>{if(!ok)throw Error("D08_D03_WITNESS_"+code);};
const load=(root,path)=>import(pathToFileURL(join(root,path)).href);
const read=(root,path)=>readFileSync(join(root,path));
const json=(root,path)=>JSON.parse(read(root,path));
let stage="INPUT";
try{
 need(["contract","kernel"].includes(mode)&&d03Arg&&d08Arg&&siteArg,"INPUT");
 const d03=resolve(d03Arg),d08=resolve(d08Arg),site=resolve(siteArg);
 const sourceService="ru.iwxa.artbazy.workspace",schema="ru.iwxa.artbazy.management-decision";
 const originalDomain=json(d03,"runtime/t3-config/domain.json");
 const originalConfig=json(d03,"runtime/t3-config/workspace.config.json");
 const originalPassport=json(d03,"runtime/t3-config/calculation-passport.json");
 const receiverDomain=json(site,"t2-site-module/t2-config/domain.json");
 const receiverPassport=json(site,"t2-site-module/t2-config/marketops-workspace-passport.json");
 need(originalDomain.workspace_profile==="organization"&&originalDomain.enabled_profiles.length===1&&originalDomain.enabled_profiles[0]==="organization"&&originalConfig.profile==="organization"&&originalConfig.workspace_service_id===sourceService,"SOURCE_PROFILE");
 need(receiverDomain.workspace_profile==="personal"&&receiverDomain.enabled_profiles.length===1&&receiverDomain.enabled_profiles[0]==="personal","TARGET_PROFILE");
 need(originalPassport.service_id===sourceService&&originalPassport.output_object_types.includes(schema)&&originalPassport.permissions.objects.write.includes(schema),"ORIGINAL_OWNER");
 assert.deepEqual(receiverPassport.schemas[schema],originalPassport.schemas[schema]);
 need(receiverPassport.input_object_types.includes(schema)&&receiverPassport.permissions.objects.read.includes(schema)&&![receiverPassport.output_object_types,receiverPassport.permissions.objects.write,receiverPassport.permissions.objects.delete].some(xs=>xs.includes(schema))&&receiverPassport.permissions.packages.import_scope==="writable_objects","RECEIVER_SCOPE");
 stage="FACTORY";
 const {dynamicDecisionRecordFixture,auditDynamicDecisionRecord}=await load(d03,"runtime/artbazy-module/w5-dynamic-decision-record-audit.mjs");
 const {prepareDynamicManagementDecisionRecord,normalizeDynamicManagementDecisionRecord}=await load(d03,"runtime/artbazy-module/w5-dynamic-decision-record.mjs");
 need(auditDynamicDecisionRecord().status==="PASS","ORIGINAL_AUDIT");
 const fixture=dynamicDecisionRecordFixture(),before=JSON.stringify(fixture);
 const data=prepareDynamicManagementDecisionRecord(fixture);
 assert.deepEqual(normalizeDynamicManagementDecisionRecord(structuredClone(data)),data);
 need(before===JSON.stringify(fixture),"FACTORY_MUTATION");
 const timestamp=data.as_of+"T23:59:59Z";
 const row={workspace_id:data.workspace_id,object_id:data.record_id,schema_id:schema,schema_version:"1.0.0",created_by_service:sourceService,updated_by_service:sourceService,created_at:timestamp,updated_at:timestamp,revision:1,data,extensions:{},deleted:false};
 stage="READ_PROFILE";
 const reader=await load(d08,"model/artbazy-native-decision-source.mjs");
 const ws={workspace_id:data.workspace_id,profile:originalDomain.workspace_profile,read_only:true,deleted_at:null};
 const port={getWorkspace:async()=>structuredClone(ws),getObject:async()=>({object:structuredClone(row)})};
 const loc={workspaceId:row.workspace_id,objectId:row.object_id,expectedRevision:1};
 const prior=JSON.stringify(row);
 const result=await reader.readArtBazyNativeDecision(port,loc);
 need(result.sourceWorkspaceProfile==="organization"&&result.reference.workspaceId===row.workspace_id&&result.reference.objectId===row.object_id&&result.reference.revision===1,"READBACK");
 assert.deepEqual(result.periods,data.dynamic.selected_periods.map(p=>({id:p.period_id,from:p.from,through:p.through,revenueMinor:p.company_revenue_minor,operatingProfitMinor:p.company_operating_profit_minor})));
 need(result.reference.variantId===data.dynamic.rows[data.selected_index].variant_id&&!result.projectChanged&&!result.sourceResearchVerified&&!result.professionalResultAccepted&&!result.actionAuthorized&&JSON.stringify(row)===prior,"READONLY");
 assert.deepEqual(reader.listArtBazySourceWorkspaces([ws]),[{workspaceId:ws.workspace_id,profile:"organization"}]);
 await assert.rejects(()=>reader.readArtBazyNativeDecision({...port,getWorkspace:async()=>({...ws,profile:"learning"})},loc),/MARKETOPS_D03_DECISION_WORKSPACE/);
 let profiles=0;
 await assert.rejects(()=>reader.readArtBazyNativeDecision({...port,getWorkspace:async()=>({...ws,profile:profiles++?"personal":"organization"})},loc),/MARKETOPS_D03_DECISION_CHANGED/);
 console.log("D08_D03_ORIGINAL_FACTORY_PROFILE_CONTRACT=PASS");
 console.log("D08_D03_RECEIVER_WRITE_SCOPE_UNCHANGED=PASS");
 if(mode==="kernel"){
  stage="ORIGINAL_RUNTIME";
  const root=join(site,"dist"),current=json(root,"_iwxa/current.json");
  const sourceActive=json(d03,"runtime/t3-platform/active.json");
  const sourcePin=json(d03,"runtime/t3-platform/"+sourceActive.version+"/release.json");
  const siteActive=json(site,"runtime/t3-platform/candidate.json");
  const sitePin=json(site,"runtime/t3-platform/"+siteActive.version+"/release.json");
  need(sourceActive.version==="0.4.1"&&siteActive.version==="0.4.4"&&sitePin.kernelArtifact===sourcePin.kernelArtifact&&sitePin.originalRuntimeSha256===sourcePin.originalRuntimeSha256&&current.runtime_version==="0.3.6"&&current.contract_version==="1.3.0"&&current.runtime_url==="/_iwxa/runtime/0.3.6/runtime.js","RUNTIME_VERSION");
  console.log("D08_D03_D08_SECURITY_KERNEL_IDENTITY=PASS");
  const runtimePath=current.runtime_url.slice(1),runtimeBytes=read(root,runtimePath);
  need(createHash("sha256").update(runtimeBytes).digest("hex")===sourcePin.originalRuntimeSha256,"RUNTIME_DIGEST");
  const assembled=json(root,"_iwxa/services/ru.iwxa.marketops.workspace.json");
  assert.deepEqual(assembled.schemas[schema],originalPassport.schemas[schema]);
  const kernel=await load(root,runtimePath);
  need(kernel.RUNTIME_VERSION==="0.3.6"&&kernel.CONTRACT_VERSION==="1.3.0","RUNTIME_EXPORTS");
  const originalFetch=globalThis.fetch;
  const passport=read(d03,"runtime/t3-config/calculation-passport.json");
  globalThis.fetch=async input=>{
   const u=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,originalDomain.origin);
   if(u.origin!==originalDomain.origin||u.pathname!=="/_iwxa/services/"+sourceService+".json"||u.search)throw Error("D08_D03_WITNESS_UNEXPECTED_FETCH");
   return new Response(passport,{status:200,headers:{"Content-Type":"application/json"}});
  };
  try{
   stage="T0_CONNECT";
   const client=await kernel.connect({service_id:sourceService,required_levels:["T0"]},{domain:originalDomain,current,origin:originalDomain.origin});
   need(client.mode==="full"&&client.contract_version==="1.3.0"&&client.granted_levels.includes("T0"),"T0_GRANT");
   stage="T0_DIAGNOSTICS";
   const py=spawnSync("python3",["-c",`import json,sys,collections,jsonschema
x=json.load(sys.stdin)
V=jsonschema.validators.validator_for(x["schema"])
V.check_schema(x["schema"])
errors=list(V(x["schema"],format_checker=V.FORMAT_CHECKER).iter_errors(x["data"]))
counts=collections.Counter()
def collect(e):
    counts[e.validator or "unknown"]+=1
    for child in e.context: collect(child)
for e in errors: collect(e)
allowed={"type","required","additionalProperties","oneOf","anyOf","allOf","const","enum","pattern","format","minimum","maximum","minItems","maxItems","minLength","maxLength","uniqueItems","multipleOf","not","if","then","else"}
print("D08_D03_JSON_SCHEMA="+("PASS" if not errors else "FAIL"))
print("D08_D03_JSON_SCHEMA_ROOT_ERRORS="+str(len(errors)))
print("D08_D03_JSON_SCHEMA_KEYWORDS="+",".join(k+":"+str(v) for k,v in sorted(counts.items()) if k in allowed))
sys.exit(bool(errors))`],{input:JSON.stringify({schema:originalPassport.schemas[schema].json_schema,data}),encoding:"utf8"});
   if(py.stdout)for(const line of py.stdout.split("\n"))if(/^D08_D03_JSON_SCHEMA[A-Z_]*=[A-Za-z0-9_,:]*$/.test(line))console.log(line);
   const summarize=(label,res)=>{
    const errors=Array.isArray(res?.errors)?res.errors:[];
    const keys=new Set(),words=new Set(),scopes={data:0,envelope:0,unknown:0},known=["required","additionalProperties","oneOf","anyOf","allOf","const","enum","pattern","format","minimum","maximum","minItems","maxItems","type","schema","permission","unknown","invalid","object","workspace","revision"];
    for(const e of errors){
     if(typeof e?.code==="string"&&/^[A-Z][A-Z0-9_]{0,63}$/.test(e.code))keys.add(e.code);
     const path=typeof e?.path==="string"?e.path:"";
     scopes[/^\[\d+\]\.data(?:[.\[]|$)/.test(path)?"data":/^\[\d+\]/.test(path)?"envelope":"unknown"]++;
     const msg=typeof e?.message==="string"?e.message:"";
     for(const word of known)if(msg.toLowerCase().includes(word.toLowerCase()))words.add(word);
    }
    console.log("D08_D03_T0_"+label+"="+(res?.ok===true?"PASS":"FAIL"));
    console.log("D08_D03_T0_"+label+"_ERROR_COUNT="+errors.length);
    console.log("D08_D03_T0_"+label+"_CODES="+[...keys].sort().join(","));
    console.log("D08_D03_T0_"+label+"_KEYWORDS="+[...words].sort().join(","));
    console.log("D08_D03_T0_"+label+"_ERROR_SCOPE="+scopes.data+":"+scopes.envelope+":"+scopes.unknown);
   };
   // Controls follow the original D03 T0 witness and declaration.
   const control={object_id:"MODEL-ENTERPRISE-CARD",workspace_id:"MODEL-WS",schema_id:"ru.iwxa.artbazy.enterprise-card",schema_version:"1.0.0",created_by_service:sourceService,updated_by_service:sourceService,created_at:"2026-11-27T00:00:00Z",updated_at:"2026-11-27T00:00:00Z",revision:1,data:{contract_version:"1.0.0",display_name:"Мастерская Север"},extensions:{}};
   const controlGood=await client.t0.validate({objects:[control]});summarize("ORIGINAL_CONTROL",controlGood);
   const controlBad=await client.t0.validate({objects:[{...control,data:{...control.data,unexpected_contract_fixture_field:1}}]});summarize("ORIGINAL_CONTROL_NEGATIVE",controlBad);
   const good=await client.t0.validate({objects:[row]});summarize("READBACK_SHAPE",good);
   const canonical=structuredClone(row);delete canonical.deleted;
   const envelope=await client.t0.validate({objects:[canonical]});summarize("DECLARATION_SHAPE",envelope);
   const bad=structuredClone(canonical);bad.data.unexpected_d08_qualification_field=true;
   const rejected=await client.t0.validate({objects:[bad]});summarize("NEGATIVE",rejected);
   need(controlGood.ok===true&&controlBad.ok===false,"T0_ORIGINAL_CONTROL");
   need(py.status===0,"T0_SCHEMA_PAYLOAD");
   need(envelope.ok===true,"T0_VALIDATION");
   need(rejected.ok===false,"T0_REJECT");
   console.log("D08_D03_ORIGINAL_KERNEL_T0=PASS");
  }finally{globalThis.fetch=originalFetch;}
 }
 console.log("D08_D03_NATIVE_TRANSFER_AND_BROWSER_SAVE=NOT_RUN");
}catch(error){
 console.error("D08_D03_WITNESS_STAGE="+stage);
 console.error("D08_D03_WITNESS_FAILURE="+(String(error?.message??"").match(/^D08_D03_WITNESS_[A-Z0-9_]+$/)?.[0]??"CONTRACT_OR_RUNTIME"));
 process.exitCode=1;
}
