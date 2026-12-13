// Research-only instrumentation of original synthetic suites.
// The original provider, builder, authority and returned data stay intact.
import "fake-indexeddb/auto";
import { beforeAll, afterAll, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PackageBuilder } from "../src/package/export/PackageBuilder";
import { STORES } from "../src/local-store/types";
import * as authorities from "../src/capability/authority";
import * as authorization from "../src/capability/authorization";
import * as authorization04 from "../src/capability/authorization04";
import "./capability-package11.test";
import "./capability-import-authorization.test";
import "./capability-authorization.test";
import "./capability-router04.test";

type Mark={event:string; business?:boolean; security?:boolean; mode?:string};
type Row={carrier:boolean;providerWrapped:boolean;marks:Mark[]};
const rows:Row[]=[];
const business=[STORES.workspaces,STORES.objects,STORES.events,STORES.relations,STORES.assets];
const security=[STORES.capability_instances,STORES.capability_grants,STORES.capability_bindings,STORES.security_state,STORES.security_targets,STORES.authorization_decisions];
const original=PackageBuilder.prototype.buildPackage;
let active:Mark[]|null=null,invoked=0,rejected=0,overlaps=0,authorityMethodsWrapped=0,authorityCallsOutsideBuild=0;
const restoreAuthority:Array<()=>void>=[];
function observeFunction(fn:Function,mark:(event:string)=>void,prefix:string){
 return function(this:unknown,...args:unknown[]){
  mark(prefix+"Start");
  try{
   const result=fn.apply(this,args);
   if(result&&typeof result.then==="function"){
    // Return the original promise; attach observation without changing
    // settlement or the provider's resolved object.
    result.then(()=>mark(prefix+"End"),()=>mark(prefix+"Reject"));
   }else mark(prefix+"End");
   return result;
  }catch(e){mark(prefix+"Reject");throw e;}
 };
}
beforeAll(()=>{
 const seen=new Set<object>();
 for(const module of [authorities,authorization,authorization04]){
  for(const value of Object.values(module)){
   if(typeof value!=="function"||!value.prototype||seen.has(value.prototype))continue;
   const proto=value.prototype;
   seen.add(proto);
   const d=Object.getOwnPropertyDescriptor(proto,"portableCarrierForWorkspaces");
   if(!d||typeof d.value!=="function"||!d.writable)continue;
   const orig=d.value;
   const replacement=function(this:unknown,...args:unknown[]){
    const scope=active;
    if(!scope)authorityCallsOutsideBuild++;
    return observeFunction(orig,event=>scope?.push({event}),"authority").apply(this,args);
   };
   Object.defineProperty(proto,"portableCarrierForWorkspaces",{...d,value:replacement});
   restoreAuthority.push(()=>Object.defineProperty(proto,"portableCarrierForWorkspaces",d));
   authorityMethodsWrapped++;
  }
 }
 PackageBuilder.prototype.buildPackage=async function(...args:Parameters<typeof original>){
  invoked++;if(active)overlaps++;
  const prior=active,marks:Mark[]=[];active=marks;
  const proto=IDBDatabase.prototype,transaction=proto.transaction;
  proto.transaction=function(...args:Parameters<typeof transaction>){
   const t=transaction.apply(this,args),stores=Array.from(t.objectStoreNames);
   const b=business.every(s=>stores.includes(s)),s=security.some(n=>stores.includes(n));
   const mode=t.mode;
   marks.push({event:"txStart",business:b,security:s,mode});
   t.addEventListener("complete",()=>marks.push({event:"txEnd",business:b,security:s,mode}),{once:true});
   t.addEventListener("abort",()=>marks.push({event:"txAbort",business:b,security:s,mode}),{once:true});
   return t;
  };
  // Only instrument a named original dependency on the builder or its
  // immediate constructor options. Never search grant/Store contents.
  const candidates=[this as any];
  for(const k of ["deps","options","config","input","dependencies","ctx","params","opts"]){
   const d=Object.getOwnPropertyDescriptor(this,k);
   if(d&&d.value&&typeof d.value==="object")candidates.push(d.value);
  }
  let providerWrapped=false;
  const undo:Array<()=>void>=[];
  for(const obj of new Set(candidates)){
   const d=Object.getOwnPropertyDescriptor(obj,"capabilityCarrierProvider");
   if(!d||typeof d.value!=="function"||!d.writable)continue;
   Object.defineProperty(obj,"capabilityCarrierProvider",{...d,value:observeFunction(d.value,event=>marks.push({event}),"provider")});
   undo.push(()=>Object.defineProperty(obj,"capabilityCarrierProvider",d));
   providerWrapped=true;
  }
  try{
   const a=await original.apply(this,args);
   marks.push({event:"buildReturned"});
   rows.push({carrier:!!(a.manifest as any).capability,providerWrapped,marks});
   return a;
  }catch(e){rejected++;throw e;}
  finally{for(const f of undo.reverse())f();proto.transaction=transaction;active=prior;}
 };
});
afterAll(()=>{
 PackageBuilder.prototype.buildPackage=original;
 for(const f of restoreAuthority.reverse())f();
 const carriers=rows.filter(r=>r.carrier);
 function classify(r:Row,prefix:string){
  const m=r.marks;
  const first=(f:(v:Mark)=>boolean)=>m.findIndex(f);
  const bs=first(x=>x.event==="txStart"&&!!x.business&&x.mode==="readonly");
  const be=first(x=>x.event==="txEnd"&&!!x.business&&x.mode==="readonly");
  const ps=first(x=>x.event===prefix+"Start"),pe=first(x=>x.event===prefix+"End");
  const complete=ps>=0&&pe>=0&&bs>=0&&be>=0;
  return {calls:m.filter(x=>x.event===prefix+"Start").length,
   beforeBusiness:complete&&pe<bs,afterBusiness:complete&&ps>be,
   overlapsBusiness:complete&&ps<=be&&pe>=bs,
   knownOrder:complete,securityReads:m.filter(x=>x.event==="txStart"&&x.security&&x.mode==="readonly").length,
   securityWrites:m.filter(x=>x.event==="txStart"&&x.security&&x.mode==="readwrite").length};
 }
 const timing=carriers.map(r=>({providerWrapped:r.providerWrapped,provider:classify(r,"provider"),authority:classify(r,"authority")}));
 const o={schema:"IWXA_K036_CARRIER_TIMING_WITNESS/1",invoked,rejected,overlaps,authorityMethodsWrapped,authorityCallsOutsideBuild,
  successfulArtifacts:rows.length,carrierArtifacts:carriers.length,wrappedCarrierArtifacts:timing.filter(x=>x.providerWrapped).length,
  providerOrderKnown:timing.filter(x=>x.provider.knownOrder).length,
  actualAuthorityOrderKnown:timing.filter(x=>x.authority.knownOrder).length,
  providerBeforeBusiness:timing.filter(x=>x.provider.beforeBusiness).length,
  providerAfterBusiness:timing.filter(x=>x.provider.afterBusiness).length,
  providerOverlapsBusiness:timing.filter(x=>x.provider.overlapsBusiness).length,
  authorityBeforeBusiness:timing.filter(x=>x.authority.beforeBusiness).length,
  authorityAfterBusiness:timing.filter(x=>x.authority.afterBusiness).length,
  authorityOverlapsBusiness:timing.filter(x=>x.authority.overlapsBusiness).length,
  timing,originalSourceModified:false,originalAssertionsUnchanged:true,
  syntheticFixturesOnly:true,nativeBrowser:false,coherentCaptureProven:false};
 writeFileSync(join(process.env.RUNNER_TEMP!,"k036-carrier-timing-observation.json"),JSON.stringify(o));
 expect(overlaps).toBe(0);
 expect(carriers.length).toBeGreaterThan(0);
 // A positive timing claim requires observed real callback boundary.
 expect(o.providerOrderKnown).toBeGreaterThan(0);
});
