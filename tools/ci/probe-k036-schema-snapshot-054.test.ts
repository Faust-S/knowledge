// Synthetic source-level research witness only. Runs in a disposable,
// reconstructed original Kernel source tree; not exported or installed.
// The trusted owner is the only possible caller of the internal builder.
import "fake-indexeddb/auto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import { expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { join } from "node:path";
import { LocalStore } from "../src/local-store/LocalStore";
import { ALL_STORES, STORES } from "../src/local-store/types";
import { ScopedWorkspaceApi } from "../src/workspace-api/ScopedWorkspaceApi";
import { PackageBuilder } from "../src/package/export/PackageBuilder";
import { buildPassportRegistry } from "./helpers/build-passport-registry";
import type { ServicePassport } from "../src/public-contract";

type Trace = { mode: string; stores: string[] };
async function trace<T>(fn:()=>Promise<T>):Promise<{result:T;transactions:Trace[]}>{
  const prototype=IDBDatabase.prototype,original=prototype.transaction;
  const transactions:Trace[]=[];
  prototype.transaction=function(...args:Parameters<typeof original>){
    const tx=original.apply(this,args);
    transactions.push({mode:tx.mode,stores:Array.from(tx.objectStoreNames).sort()});
    return tx;
  };
  try{return {result:await fn(),transactions};}
  finally{prototype.transaction=original;}
}
async function canonical(value:unknown):Promise<unknown>{
  if(value instanceof Blob)return {blobBytes:Array.from(new Uint8Array(await value.arrayBuffer())),mime:value.type};
  if(value instanceof Uint8Array)return {bytes:Array.from(value)};
  if(Array.isArray(value))return Promise.all(value.map(canonical));
  if(value&&typeof value==="object"){
    const entries=await Promise.all(Object.entries(value).map(async([k,v])=>[k,await canonical(v)]));
    return Object.fromEntries(entries);
  }
  return value;
}
async function snapshot(store:LocalStore){
  const rows=await store.transact(ALL_STORES,"readonly",async tx=>Promise.all(ALL_STORES.map(name=>
    new Promise<{name:string;records:unknown[]}>( (resolve,reject)=>{
      const request=tx.objectStore(name).getAll();
      request.onsuccess=()=>resolve({name,records:request.result});
      request.onerror=()=>reject(request.error);
    }))));
  return canonical(rows);
}
const ws="qualification-snapshot",other="qualification-other";
const passport:ServicePassport={
  service_id:"qualification.snapshot.owner",service_version:"1.0.0",base_path:"/workspace/",
  supported_levels:["T0","T1","T2"],input_object_types:["thing"],output_object_types:["thing"],
  schemas:{thing:{schema_version:"1.0.0",preserve_unknown:true,json_schema:{type:"object"},embedded:{}}},
  permissions:{operations:["t1.commitObjectGraph"],
    workspace:{list:true,read:true,create:true,soft_delete:true,restore:true,purge:true},
    objects:{read:["*"],write:["*"],delete:["*"]},events:{read_scope:"workspace"},
    packages:{export:true,import:true,export_scope:"workspace",import_scope:"workspace"}}
};
const options={workspaces:[ws],include_history:true,include_assets:true,include_relations:true,include_schemas:true};

const hash=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function schemaPassport(json_schema:Record<string,unknown>){
  const p=structuredClone(passport);
  p.schemas!.thing.json_schema=json_schema;
  return p;
}
function archiveEvidence(a:Awaited<ReturnType<PackageBuilder["buildPackage"]>>){
  const zip=unzipSync(a.bytes);
  const files=a.manifest.files.filter(f=>f.path.startsWith("schemas/"));
  expect(files).toHaveLength(1);
  const entry=files[0],bytes=zip[entry.path];
  expect(bytes).toBeDefined();
  expect(hash(bytes)).toBe(entry.sha256);
  expect(bytes.length).toBe(entry.size);
  const schema=JSON.parse(new TextDecoder().decode(bytes));
  expect(schema.schema_id).toBe("thing");
  expect(schema.schema_version).toBe("1.0.0");
  expect(schema.canonical_sha256).toMatch(/^[0-9a-f]{64}$/);
  return {schema, businessFiles:a.manifest.files.filter(f=>f.path.startsWith("content/")||f.path.startsWith("assets/")).map(f=>({path:f.path,sha256:f.sha256,size:f.size})).sort((a,b)=>a.path.localeCompare(b.path))};
}
const statusCodes=["known_domain","known_persisted","embedded_new","embedded_equal","conflict","missing","invalid"];
const errorCodes=["CONFIG_INVALID","KERNEL_UNAVAILABLE","PERMISSION_DENIED","CONFLICT","UNSUPPORTED_SCHEMA","SCHEMA_NOT_DECLARED","SCHEMA_INVALID","SCHEMA_CONFLICT","SCHEMA_DIGEST_MISMATCH","ZIP_PARSE","VERIFY_FAILED","INVALID_MANIFEST","NDJSON_PARSE","INVALID_RECORD","MISSING_DEPENDENCY","PREVIEW_TOKEN_INVALID","PREVIEW_ORIGIN_MISMATCH","CAPABILITY_DENIED","PACKAGE_DIGEST_MISMATCH","INTEGRITY_FAILED","UNSUPPORTED_FORMAT","UNSUPPORTED_ENCRYPTION"];
const origin="https://qualification.example.test";
async function inspect(api:ScopedWorkspaceApi,bytes:Uint8Array){
  let p;
  try{p=await api.importPreview(bytes);}
  catch(e){return {returned:false,statusCode:-1,conflicts:-1,validation:-1,cancelled:false,errorCode:errorCodes.indexOf(String((e as {code?:unknown})?.code??"")),errorClass:e instanceof TypeError?1:e instanceof ReferenceError?2:e instanceof Error?3:0};}
  const row=p.preview.schemas.find(r=>r.schema_id==="thing"&&r.schema_version==="1.0.0");
  const result={returned:true,statusCode:statusCodes.indexOf(row?.status??""),conflicts:p.preview.invalid.schema_conflicts,
    validation:p.preview.invalid.schema_validation,cancelled:await api.importCancel(p.preview_token),errorCode:-1,errorClass:0};
  expect(result.cancelled).toBe(true);
  return result;
}
it("observe same-version schema identity and original portable snapshot interpretation",async()=>{
  const store=await LocalStore.connect({factory:new FDBFactory() as unknown as IDBFactory});
  const recipients:LocalStore[]=[];
  try{
    // All three are independently created SYNTHETIC passport/registry sets.
    // No live registry is modified or substituted in an installed product.
    const pa=schemaPassport({type:"object",properties:{value:{type:"string"}}});
    const pe=schemaPassport({properties:{value:{type:"string"}},type:"object"});
    const pb=schemaPassport({type:"object",properties:{value:{type:"string",minLength:1}}});
    const ra=await buildPassportRegistry([pa]),re=await buildPassportRegistry([pe]),rb=await buildPassportRegistry([pb]);
    const a=ScopedWorkspaceApi.forService(store,pa,origin,ra);
    await a.createWorkspace({workspace_id:ws,profile:"test"});
    await a.putObject({workspace_id:ws,object_id:"one",schema_id:"thing",schema_version:"1.0.0",data:{value:"sample"},event:{event_type:"qualification.schema.seed",payload:{value:"sample"}}});
    const before=await snapshot(store);
    const ba=new PackageBuilder({store,schemas:ra}),be=new PackageBuilder({store,schemas:re}),bb=new PackageBuilder({store,schemas:rb});
    const xa=await trace(()=>ba.buildPackage({...options,scope:{mode:"workspace"}}));
    const xe=await trace(()=>be.buildPackage({...options,scope:{mode:"workspace"}}));
    const xb=await trace(()=>bb.buildPackage({...options,scope:{mode:"workspace"}}));
    const aa=archiveEvidence(xa.result),ae=archiveEvidence(xe.result),ab=archiveEvidence(xb.result);
    // Check the corrected synthetic envelope in the original archive, not
    // merely the supplied input. The original importer must still validate it.
    const seedRows=Object.entries(unzipSync(xa.result.bytes)).filter(([path])=>path.startsWith("content/")&&path.endsWith(".ndjson"))
      .flatMap(([,bytes])=>new TextDecoder().decode(bytes).split("\n").filter(x=>x.trim()).map(x=>JSON.parse(x)))
      .filter(x=>x.event_type==="qualification.schema.seed");
    expect(seedRows).toHaveLength(1);
    expect(seedRows[0].payload).toEqual({value:"sample"});
    expect(xa.result.validation.ok).toBe(true);
    expect(xe.result.validation.ok).toBe(true);
    expect(xb.result.validation.ok).toBe(true);
    expect(xa.result.manifest.counts.objects).toBe(1);
    expect(xa.result.manifest.counts.schemas).toBe(1);
    expect(xa.result.manifest.workspace_states).toEqual(xb.result.manifest.workspace_states);
    expect(aa.businessFiles).toEqual(ab.businessFiles);
    expect(aa.businessFiles).toEqual(ae.businessFiles);
    expect(aa.businessFiles.length).toBeGreaterThan(0);
    const noSchemaA=await ba.buildPackage({...options,include_schemas:false,scope:{mode:"workspace"}});
    const noSchemaB=await bb.buildPackage({...options,include_schemas:false,scope:{mode:"workspace"}});
    expect(noSchemaA.manifest.counts.schemas).toBe(0);
    expect(noSchemaB.manifest.counts.schemas).toBe(0);
    async function recipient(p:ServicePassport,registry:Awaited<ReturnType<typeof buildPassportRegistry>>,bytes:Uint8Array){
      const target=await LocalStore.connect({factory:new FDBFactory() as unknown as IDBFactory});
      recipients.push(target);
      const api=ScopedWorkspaceApi.forService(target,p,origin,registry);
      await api.createWorkspace({workspace_id:ws,profile:"test"});
      const prior=await snapshot(target);
      const result=await inspect(api,bytes);
      expect(same(prior,await snapshot(target))).toBe(true);
      return result;
    }
    const samePreview=await recipient(pa,ra,xa.result.bytes);
    const differentPreview=await recipient(pb,rb,xa.result.bytes);
    const reversePreview=await recipient(pa,ra,xb.result.bytes);
    const after=await snapshot(store);
    // Combined registry collision is tested independently, using a second
    // synthetic passport identity. We do not assume how admission resolves it.
    const other=structuredClone(pb);other.service_id="qualification.snapshot.other";other.base_path="/other/";
    let combinedRegistryAccepted=false;
    try{await buildPassportRegistry([pa,other]);combinedRegistryAccepted=true;}catch{}
    const phases=[xa,xe,xb].map(x=>({readonly:x.transactions.filter(t=>t.mode==="readonly").length,
      readwrite:x.transactions.filter(t=>t.mode==="readwrite").length,
      schemasInRead:x.transactions.some(t=>t.mode==="readonly"&&t.stores.includes(STORES.schemas))}));
    const observations={
      schema:"IWXA_K036_SCHEMA_SNAPSHOT_PROBE/1",
      substrate:"EXACT_RECONSTRUCTED_ORIGINAL_SOURCE_FAKE_INDEXEDDB",
      sameSchemaIdAndVersion:aa.schema.schema_id===ab.schema.schema_id&&aa.schema.schema_version===ab.schema.schema_version,
      equivalentKeyOrderCanonicalEqual:aa.schema.canonical_sha256===ae.schema.canonical_sha256,
      changedDefinitionCanonicalDifferent:aa.schema.canonical_sha256!==ab.schema.canonical_sha256,
      equivalentKeyOrderSemanticEqual:xa.result.semantic_digest===xe.result.semantic_digest,
      changedDefinitionSemanticDifferent:xa.result.semantic_digest!==xb.result.semantic_digest,
      equalBusinessFileInventory:same(aa.businessFiles,ab.businessFiles)&&same(aa.businessFiles,ae.businessFiles),
      businessFiles:aa.businessFiles.length,
      excludedSchemaSemanticEqual:noSchemaA.semantic_digest===noSchemaB.semantic_digest,
      excludedSchemaCounts:[noSchemaA.manifest.counts.schemas,noSchemaB.manifest.counts.schemas],
      samePreview,differentPreview,reversePreview,combinedRegistryAccepted,
      allFixtureStoreRecordsUnchanged:same(before,after),
      phases,
      actualCapabilityCarrierTested:false,actualNativeBrowser:false,installedProduct:false,
      newRuntimeApi:false,originalAuthorityChanged:false
    };
    writeFileSync(join(process.env.RUNNER_TEMP!,"k036-schema-snapshot-observation.json"),JSON.stringify(observations));
    // Diagnostic results are reported rather than assumed. Only exact input,
    // baseline valid export, identical business scope, and nonmutation gate.
    expect(observations.allFixtureStoreRecordsUnchanged).toBe(true);
    for(const k of ["sameSchemaIdAndVersion","equivalentKeyOrderCanonicalEqual","changedDefinitionCanonicalDifferent","equivalentKeyOrderSemanticEqual","changedDefinitionSemanticDifferent","equalBusinessFileInventory","excludedSchemaSemanticEqual"] as const)expect(observations[k]).toBe(true);
    expect(observations.combinedRegistryAccepted).toBe(false);
    expect(samePreview.returned).toBe(true);
    expect(samePreview.conflicts).toBe(0);
    for(const p of [differentPreview,reversePreview])expect(p.returned?p.conflicts>0||p.statusCode===4:p.errorCode===7).toBe(true);
  }finally{for(const target of recipients)target.close();store.close();}
},30000);
