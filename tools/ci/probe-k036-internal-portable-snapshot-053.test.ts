// Synthetic source-level research witness only. Runs in a disposable,
// reconstructed original Kernel source tree; not exported or installed.
// The trusted owner is the only possible caller of the internal builder.
import "fake-indexeddb/auto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import { expect, it } from "vitest";
import { writeFileSync } from "node:fs";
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
it("observe exact original internal builder and public export transaction boundaries",async()=>{
  const store=await LocalStore.connect({factory:new FDBFactory() as unknown as IDBFactory});
  try{
    const registry=await buildPassportRegistry([passport]);
    const api=ScopedWorkspaceApi.forService(store,passport,"iwxa:test",registry);
    await api.createWorkspace({workspace_id:ws,profile:"test"});
    await api.createWorkspace({workspace_id:other,profile:"test"});
    for(const object_id of ["one","two"]){
      await api.putObject({workspace_id:ws,object_id,schema_id:"thing",schema_version:"1.0.0",data:{value:object_id},event:{event_type:"qualification.seed"}});
    }
    await api.putObject({workspace_id:other,object_id:"outside",schema_id:"thing",schema_version:"1.0.0",data:{outside:true},event:{event_type:"qualification.other"}});
    await api.putRelation({workspace_id:ws,relation_id:"rel",from_object_id:"one",to_object_id:"two",kind:"related",event:{event_type:"qualification.relation"}});
    await api.putAsset({workspace_id:ws,asset_id:"asset",object_id:"one",mime:"application/octet-stream",bytes:new Uint8Array([1,2,3]),event:{event_type:"qualification.asset"}});
    const before=await snapshot(store);
    const preview=await trace(()=>api.exportPreview(options));
    const afterPreview=await snapshot(store);
    const builder=new PackageBuilder({store,schemas:registry});
    const internal=await trace(()=>builder.buildPackage({...options,scope:{mode:"workspace"}}));
    const afterInternal=await snapshot(store);
    const external=await trace(()=>api.exportPackage(options));
    const afterExternal=await snapshot(store);
    // A separate denied public call is not a permission to use builder.
    const restricted=structuredClone(passport);restricted.permissions.packages.export=false;
    const denied=ScopedWorkspaceApi.forService(store,restricted,"iwxa:test",registry);
    await expect(denied.exportPackage(options)).rejects.toBeDefined();
    const afterDenied=await snapshot(store);
    const counts=internal.result.manifest.counts;
    const names=[STORES.workspaces,STORES.objects,STORES.relations,STORES.events,STORES.assets,STORES.schemas];
    function summary(transactions:Trace[]){
      const reads=transactions.filter(t=>t.mode==="readonly");
      const writes=transactions.filter(t=>t.mode==="readwrite");
      return {transactions:transactions.length,readonly:reads.length,readwrite:writes.length,
        oneReadonlyTransactionCoversBusinessAndSchemas:reads.some(t=>names.every(n=>t.stores.includes(n))),
        oneReadonlyTransactionCoversBusiness:reads.some(t=>names.slice(0,5).every(n=>t.stores.includes(n))),
        outboxWrite:writes.some(t=>t.stores.includes(STORES.outbox)),
        maxReadonlyStoreCount:Math.max(0,...reads.map(t=>t.stores.length))};
    }
    // All fixture rows in all physical stores are compared before and after.
    // Only selected, non-sensitive aggregate observations leave runner.
    const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
    const observations={
      schema:"IWXA_K036_INTERNAL_PORTABLE_SNAPSHOT_PROBE/1",
      substrate:"EXACT_RECONSTRUCTED_ORIGINAL_SOURCE_FAKE_INDEXEDDB",
      totalPhysicalStores:ALL_STORES.length,
      fixture:{workspaces:2,selectedWorkspaces:1,selectedObjects:2,relations:1,assets:1},
      preview:{...summary(preview.transactions),unchanged:equal(before,afterPreview),counts:preview.result.counts},
      internal:{...summary(internal.transactions),unchanged:equal(afterPreview,afterInternal),counts,validated:internal.result.validation.ok},
      external:{...summary(external.transactions),changed:!equal(afterInternal,afterExternal),counts:external.result.manifest.counts,validated:external.result.validation.ok},
      samePortableSemanticDigest:internal.result.semantic_digest===external.result.semantic_digest,
      deniedPublicExportUnchanged:equal(afterExternal,afterDenied),
      actualNativeBrowser:false,installedProduct:false,newRuntimeApi:false,originalAuthorityChanged:false
    };
    writeFileSync(join(process.env.RUNNER_TEMP!,"k036-internal-snapshot-observation.json"),JSON.stringify(observations));
    expect(preview.result.workspaces).toEqual([ws]);
    expect(internal.result.manifest.workspaces).toEqual([ws]);
    expect(external.result.manifest.workspaces).toEqual([ws]);
    expect(counts).toMatchObject({workspaces:1,objects:2,relations:1,assets:1});
    expect(internal.result.validation.ok).toBe(true);
    expect(external.result.validation.ok).toBe(true);
    expect(observations.deniedPublicExportUnchanged).toBe(true);
    // Diagnostic observations, not assumed outcomes: capture and write
    // coverage is evaluated from the actual transaction trace.
  }finally{store.close();}
},30000);
