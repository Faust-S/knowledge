// Observe the original synthetic capability tests without changing their
// assertions, grants, signatures, issuer, or original source implementation.
import "fake-indexeddb/auto";
import { beforeAll, afterAll, expect } from "vitest";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { PackageBuilder } from "../src/package/export/PackageBuilder";
import { STORES } from "../src/local-store/types";
import "./capability-package11.test";
import "./capability-import-authorization.test";

type Trace={mode:string;stores:string[]};
const original=PackageBuilder.prototype.buildPackage;
const rows:Array<{
 format11:boolean; carrier:boolean; instanceListed:boolean; grantListed:boolean;
 instanceHashMatches:boolean; grantHashMatches:boolean; packageDigestPresent:boolean;
 semanticDigestPresent:boolean; validationOK:boolean; singleBusinessRead:boolean;
 sharedCarrierAndBusinessRead:boolean; separateCarrierReads:number; businessReads:number;
 readonly:number; readwrite:number; instanceAndGrantClaimIdentityMatches:boolean;
 hasSignedClaims:boolean; allSelectedBusinessFilesHashed:boolean
}>=[];
let invoked=0,rejected=0,observationErrors=0;
const hash=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const business=[STORES.workspaces,STORES.objects,STORES.events,STORES.relations,STORES.assets];
const carrierStores=[STORES.capability_instances,STORES.capability_grants,STORES.capability_bindings,STORES.security_state,STORES.security_targets,STORES.authorization_decisions];
const hasBusiness=(t:Trace)=>business.every(s=>t.stores.includes(s));
const hasCarrier=(t:Trace)=>carrierStores.some(s=>t.stores.includes(s));
const hex=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{64}$/i.test(v);
beforeAll(()=>{
 PackageBuilder.prototype.buildPackage=async function(...args:Parameters<typeof original>){
  invoked++;
  const proto=IDBDatabase.prototype,transact=proto.transaction,trace:Trace[]=[];
  proto.transaction=function(...args:Parameters<typeof transact>){
   const t=transact.apply(this,args);trace.push({mode:t.mode,stores:Array.from(t.objectStoreNames)});return t;
  };
  try{
   const a=await original.apply(this,args);
   try{
    const m=a.manifest as typeof a.manifest&{capability?:{instance_path:string;grant_path:string}};
    const zip=unzipSync(a.bytes),c=m.capability;
    const fi=c?m.files.find(f=>f.path===c.instance_path):undefined;
    const fg=c?m.files.find(f=>f.path===c.grant_path):undefined;
    const bi=c?zip[c.instance_path]:undefined,bg=c?zip[c.grant_path]:undefined;
    const i=bi?JSON.parse(new TextDecoder().decode(bi)):null;
    const g=bg?JSON.parse(new TextDecoder().decode(bg)):null;
    const claim=g?.signed_claims,instance=claim?.instance;
    const reads=trace.filter(t=>t.mode==="readonly");
    rows.push({
     format11:m.format_version==="1.1",carrier:!!c,instanceListed:!!fi,grantListed:!!fg,
     instanceHashMatches:!!(fi&&bi&&hash(bi)===fi.sha256&&bi.length===fi.size),
     grantHashMatches:!!(fg&&bg&&hash(bg)===fg.sha256&&bg.length===fg.size),
     packageDigestPresent:hex(a.package_digest),semanticDigestPresent:hex(a.semantic_digest),
     validationOK:a.validation.ok===true,singleBusinessRead:reads.filter(hasBusiness).length===1,
     sharedCarrierAndBusinessRead:reads.some(t=>hasBusiness(t)&&hasCarrier(t)),
     separateCarrierReads:reads.filter(t=>hasCarrier(t)&&!hasBusiness(t)).length,
     businessReads:reads.filter(hasBusiness).length,readonly:reads.length,
     readwrite:trace.filter(t=>t.mode==="readwrite").length,
     instanceAndGrantClaimIdentityMatches:!!(i&&instance&&typeof i.instance_id==="string"&&instance.instance_id===i.instance_id&&instance.lineage_id===i.lineage_id),
     hasSignedClaims:!!(claim&&g.signature),
     allSelectedBusinessFilesHashed:m.files.filter(f=>f.path.startsWith("content/")||f.path.startsWith("assets/")).every(f=>!!zip[f.path]&&hash(zip[f.path])===f.sha256&&zip[f.path].length===f.size)
    });
   }catch{observationErrors++;}
   return a;
  }catch(e){rejected++;throw e;}
  finally{proto.transaction=transact;}
 };
});
afterAll(()=>{
 PackageBuilder.prototype.buildPackage=original;
 const portable=rows.filter(r=>r.carrier);
 const observation={
  schema:"IWXA_K036_ORIGINAL_CARRIER_PROVENANCE_PROBE/1",
  invoked,rejected,observationErrors,successfulArtifacts:rows.length,carrierArtifacts:portable.length,
  format11Carriers:portable.filter(r=>r.format11).length,
  bothCarrierEntriesHashed:portable.filter(r=>r.instanceListed&&r.grantListed&&r.instanceHashMatches&&r.grantHashMatches).length,
  carrierClaimsPresent:portable.filter(r=>r.hasSignedClaims).length,
  sameInstanceLineageInClaims:portable.filter(r=>r.instanceAndGrantClaimIdentityMatches).length,
  exactPackageAndSemanticDigestsPresent:portable.filter(r=>r.packageDigestPresent&&r.semanticDigestPresent).length,
  validatedCarrierArtifacts:portable.filter(r=>r.validationOK).length,
  businessFilesHashed:portable.filter(r=>r.allSelectedBusinessFilesHashed).length,
  singleBusinessRead:portable.filter(r=>r.singleBusinessRead).length,
  sharedCarrierAndBusinessRead:portable.filter(r=>r.sharedCarrierAndBusinessRead).length,
  withSeparateCarrierReads:portable.filter(r=>r.separateCarrierReads>0).length,
  transactionCounts:portable.map(r=>({readonly:r.readonly,readwrite:r.readwrite,businessReads:r.businessReads,separateCarrierReads:r.separateCarrierReads})),
  originalTestAssertionsUnchanged:true,originalSourceModified:false,syntheticOriginalFixturesOnly:true,
  nativeBrowser:false,installedProduct:false,coherentCarrierCaptureProven:false
 };
 writeFileSync(join(process.env.RUNNER_TEMP!,"k036-carrier-provenance-observation.json"),JSON.stringify(observation));
 // Do not let a successful empty instrumentation become positive evidence.
 expect(observationErrors).toBe(0);
 expect(portable.length).toBeGreaterThan(0);
 expect(observation.bothCarrierEntriesHashed).toBe(portable.length);
 expect(observation.carrierClaimsPresent).toBe(portable.length);
 expect(observation.exactPackageAndSemanticDigestsPresent).toBe(portable.length);
 expect(observation.businessFilesHashed).toBe(portable.length);
});
