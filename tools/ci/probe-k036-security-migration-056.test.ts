// Synthetic physical migration witness; not a product API or trust issuer.
// Execute only in the disposable reconstructed original source tree.
import "fake-indexeddb/auto";
import FDBFactory from "fake-indexeddb/lib/FDBFactory";
import { expect,it } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { LocalStore } from "../src/local-store/LocalStore";
import { DB_NAME,DB_VERSION,STORES,ALL_STORES } from "../src/local-store/types";
import { runMigrations } from "../src/local-store/internal/migrations";

const clock="2026-02-01T00:00:00.000Z",ws="qualification-migration";
type Row={store:string,value:Record<string,unknown>};
const baseRows:Row[]=[
 {store:STORES.workspaces,value:{workspace_id:ws,profile:"test",capabilities:[],created_at:clock,updated_at:clock}},
 {store:STORES.objects,value:{workspace_id:ws,object_id:"one",schema_id:"qualification.thing",schema_version:"1.0.0",created_by_service:"qualification",updated_by_service:"qualification",created_at:clock,updated_at:clock,revision:1,data:{marker:"object"},extensions:{}}},
 {store:STORES.events,value:{workspace_id:ws,event_id:"qualification-event",service_id:"qualification",object_id:"one",event_type:"qualification.saved",occurred_at:clock,payload:{marker:"event"}}},
 {store:STORES.relations,value:{workspace_id:ws,relation_id:"qualification-edge",from_object_id:"one",to_object_id:"one",kind:"test",created_at:clock,created_by_service:"qualification"}},
 {store:STORES.capability_instances,value:{instance_id:"qualification-instance",lineage_id:"qualification-lineage",audience_service_id:"qualification",marker:"physical-only"}},
 {store:STORES.capability_grants,value:{grant_id:"qualification-grant",instance_id:"qualification-instance",lineage_id:"qualification-lineage",audience_service_id:"qualification",marker:"physical-only"}},
 {store:STORES.capability_bindings,value:{workspace_id:ws,service_id:"qualification",instance_id:"qualification-instance",lineage_id:"qualification-lineage",marker:"physical-only"}}
];
const securityRows:Row[]=[
 {store:STORES.security_state,value:{scope_id:"qualification-scope",state:"TEST_ONLY",snapshot_digest:"qualification-snapshot",marker:"physical-only"}},
 {store:STORES.security_targets,value:{key:"qualification-target",snapshot_digest:"qualification-snapshot",semantic_type:"test",semantic_version:"1",marker:"physical-only"}},
 {store:STORES.authorization_decisions,value:{decision_id:"qualification-decision",workspace_id:ws,service_id:"qualification",evaluated_at:clock,marker:"physical-only"}}
];
const graphRows:Row[]=[{store:STORES.graph_commits,value:{workspace_id:ws,service_id:"qualification",idempotency_key:"qualification-graph",marker:"physical-only"}}];
function request<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function openAt(factory:IDBFactory,version:number,seed:Row[]=[],legacy5=false){
 return new Promise<IDBDatabase>((resolve,reject)=>{
  const req=factory.open(DB_NAME,version);
  req.onupgradeneeded=e=>{
   const db=req.result,tx=req.transaction!;
   runMigrations(db,tx,e.oldVersion,e.newVersion!);
   if(legacy5){
    // Current original migration 3 uses DB8 compound keys. Reconstruct the
    // known pre-DB8 single-key fixture shape while preserving its indexes.
    // The original DB8 migration itself is NOT changed.
    for(const [name,keyPath] of [[STORES.events,"event_id"],[STORES.relations,"relation_id"]]){
     const old=tx.objectStore(name);
     const indexes=Array.from(old.indexNames).map(n=>{const x=old.index(n);return {name:n,keyPath:x.keyPath,unique:x.unique,multiEntry:x.multiEntry};});
     db.deleteObjectStore(name);
     const replacement=db.createObjectStore(name,{keyPath});
     for(const x of indexes)replacement.createIndex(x.name,x.keyPath,{unique:x.unique,multiEntry:x.multiEntry});
    }
   }
   for(const row of seed)tx.objectStore(row.store).put(row.value);
  };
  req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error("qualification open blocked"));
  req.onsuccess=()=>resolve(req.result);
 });
}
async function verifyRows(db:IDBDatabase,rows:Row[]){
 const names=[...new Set(rows.map(r=>r.store))];
 const tx=db.transaction(names,"readonly");
 const values=await Promise.all(names.map(n=>request(tx.objectStore(n).getAll())));
 for(let i=0;i<names.length;i++){
  expect(values[i]).toEqual(rows.filter(r=>r.store===names[i]).map(r=>r.value));
 }
}
async function metadata(db:IDBDatabase){
 const names=Array.from(db.objectStoreNames);
 const tx=db.transaction(names,"readonly");
 const shapes=Object.fromEntries(names.map(n=>{const x=tx.objectStore(n);return [n,{keyPath:x.keyPath,indexes:Array.from(x.indexNames).sort()}];}));
 const marks=await request(tx.objectStore(STORES.migrations).getAll());
 return {version:db.version,count:names.length,shapes,markers:marks.map(r=>r.id).sort((a,b)=>a-b)};
}
function checkSecurity(m:Awaited<ReturnType<typeof metadata>>){
 expect(m.shapes[STORES.security_state]).toEqual({keyPath:"scope_id",indexes:["by_snapshot","by_state"]});
 expect(m.shapes[STORES.security_targets]).toEqual({keyPath:"key",indexes:["by_semantic","by_snapshot"]});
 expect(m.shapes[STORES.authorization_decisions]).toEqual({keyPath:"decision_id",indexes:["by_evaluated_at","by_workspace_service"]});
}
it("preserves legacy capability and security storage through original DB6 DB7 DB8 migration",async()=>{
 expect(DB_VERSION).toBe(8);
 const factory=new FDBFactory() as unknown as IDBFactory;
 let db=await openAt(factory,5,baseRows,true);
 try{
  await verifyRows(db,baseRows);
  const m5=await metadata(db);expect(m5.version).toBe(5);expect(m5.count).toBe(14);
  expect(m5.shapes[STORES.events].keyPath).toBe("event_id");
  expect(m5.shapes[STORES.relations].keyPath).toBe("relation_id");
  expect(m5.shapes[STORES.security_state]).toBeUndefined();
  db.close();db=await openAt(factory,6,securityRows);
  await verifyRows(db,[...baseRows,...securityRows]);
  const m6=await metadata(db);expect(m6.version).toBe(6);expect(m6.count).toBe(17);checkSecurity(m6);
  expect(m6.markers).toEqual([1,2,3,4,5,6]);
  db.close();db=await openAt(factory,7,graphRows);
  await verifyRows(db,[...baseRows,...securityRows,...graphRows]);
  const m7=await metadata(db);expect(m7.count).toBe(18);checkSecurity(m7);
  expect(m7.shapes[STORES.events].keyPath).toBe("event_id");
  db.close();
  const original=await LocalStore.connect({factory});original.close();
  db=await openAt(factory,8);
  const all=[...baseRows,...securityRows,...graphRows];
  await verifyRows(db,all);
  const m8=await metadata(db);expect(m8.version).toBe(8);expect(m8.count).toBe(ALL_STORES.length);checkSecurity(m8);
  expect(m8.markers).toEqual([1,2,3,4,5,6,7,8]);
  expect(m8.shapes[STORES.events].keyPath).toEqual(["workspace_id","event_id"]);
  expect(m8.shapes[STORES.relations].keyPath).toEqual(["workspace_id","relation_id"]);
  expect(m8.shapes[STORES.graph_commits].keyPath).toEqual(["workspace_id","service_id","idempotency_key"]);
  db.close();db=await openAt(factory,8);await verifyRows(db,all);
  // Independent direct populated DB5 -> current DB8 via original LocalStore.
  const directFactory=new FDBFactory() as unknown as IDBFactory;
  const old=await openAt(directFactory,5,baseRows,true);old.close();
  const current=await LocalStore.connect({factory:directFactory});current.close();
  const direct=await openAt(directFactory,8);
  try{
   await verifyRows(direct,baseRows);
   const md=await metadata(direct);checkSecurity(md);expect(md.markers).toEqual(m8.markers);
   expect(md.shapes).toEqual(m8.shapes);
  }finally{direct.close();}
  writeFileSync(join(process.env.RUNNER_TEMP!,"k036-security-migration-observation.json"),JSON.stringify({
   schema:"IWXA_K036_SECURITY_MIGRATION_WITNESS/1",versions:[5,6,7,8],storeCounts:[m5.count,m6.count,m7.count,m8.count],
   preservedRows:all.length,capabilityRows:3,securityRows:3,graphRows:1,directUpgradePreservedRows:baseRows.length,
   migrationMarkers:m8.markers,securityIndexesPreserved:true,compoundHistoryKeys:true,coldReopenExact:true,directUpgradeExact:true,
   syntheticLegacyShape:true,physicalRecordsOnly:true,actualCapabilityActivation:false,actualNativeBrowser:false,originalSourceModified:false
  }));
 }finally{db.close();}
},30000);
