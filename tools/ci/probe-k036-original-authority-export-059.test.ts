// Disposable synthetic research. Keep original authority and static scope.
// No private fixture copied into public source. Original test files imported
// unchanged; additional original exports only from existing admitted scopes.
import "fake-indexeddb/auto";
import { beforeAll,afterAll,expect } from "vitest";
import { AsyncLocalStorage } from "node:async_hooks";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PackageBuilder } from "../src/package/export/PackageBuilder";
import { ScopedWorkspaceApi } from "../src/workspace-api/ScopedWorkspaceApi";
import { STORES } from "../src/local-store/types";
import * as authorities from "../src/capability/authority";
import * as authorization from "../src/capability/authorization";
import * as authorization04 from "../src/capability/authorization04";
import "./capability-package11.test";
import "./capability-import-authorization.test";
import "./capability-authorization.test";
import "./capability-router04.test";
import "./capability-authorization04-unguarded.test";
import "./capability-install-concurrency.test";
import "./capability-negative-boundaries.test";

type Mark={event:string;business?:boolean;security?:boolean;mode?:string};
type Trace={marks:Mark[];exportScope:boolean;additional:boolean;carrier?:boolean;returned?:boolean;authorityCalls:number};
type Scope={api:ScopedWorkspaceApi;exportAllowed:boolean};
const als=new AsyncLocalStorage<Trace>();
const scopes=new WeakMap<object,Scope[]>();
const rows:Trace[]=[],direct:Trace[]=[];
const undo:Array<()=>void>=[];
const business=[STORES.workspaces,STORES.objects,STORES.events,STORES.relations,STORES.assets];
const security=[STORES.capability_instances,STORES.capability_grants,STORES.capability_bindings,STORES.security_state,STORES.security_targets,STORES.authorization_decisions];
const originalFactory=ScopedWorkspaceApi.forService;
const originalExport=ScopedWorkspaceApi.prototype.exportPackage;
const originalBuild=PackageBuilder.prototype.buildPackage;
let scopeRegistrations=0,scopeWithAuthority=0,scopeExportAllowed=0,authorityMethodsWrapped=0;
let originalExports=0,additionalAttempts=0,additionalSuccess=0,additionalRejected=0,additionalNoCarrier=0;
let directAuthorityCalls=0,directSuccess=0,directWithScope=0,directWithExportScope=0,invalidWorkspaceArgument=0;
const tried=new WeakSet<object>();
function mark(event:string){als.getStore()?.marks.push({event});}
function newTrace(exportScope:boolean,additional:boolean):Trace{return {marks:[],exportScope,additional,authorityCalls:0};}
beforeAll(()=>{
 const proto=IDBDatabase.prototype,txOriginal=proto.transaction;
 proto.transaction=function(...args:Parameters<typeof txOriginal>){
  const tx=txOriginal.apply(this,args),trace=als.getStore();
  if(trace){
   const stores=Array.from(tx.objectStoreNames);
   const b=business.every(n=>stores.includes(n)),s=security.some(n=>stores.includes(n));
   const mode=tx.mode;
   trace.marks.push({event:"txStart",business:b,security:s,mode});
   tx.addEventListener("complete",()=>trace.marks.push({event:"txEnd",business:b,security:s,mode}),{once:true});
   tx.addEventListener("abort",()=>trace.marks.push({event:"txAbort",business:b,security:s,mode}),{once:true});
  }
  return tx;
 };
 undo.push(()=>{proto.transaction=txOriginal;});
 ScopedWorkspaceApi.forService=function(...args:Parameters<typeof originalFactory>){
  const api=originalFactory.apply(this,args);scopeRegistrations++;
  const p=args[1],a=args[4];
  if(a&&typeof a==="object"){
   scopeWithAuthority++;
   const permitted=p.permissions.packages.export===true;
   if(permitted)scopeExportAllowed++;
   const ss=scopes.get(a)??[];
   ss.push({api,exportAllowed:permitted});scopes.set(a,ss);
  }
  return api;
 };
 undo.push(()=>{ScopedWorkspaceApi.forService=originalFactory;});
 ScopedWorkspaceApi.prototype.exportPackage=async function(...args:Parameters<typeof originalExport>){
  const existing=als.getStore(),r=existing?.additional?existing:newTrace(true,false);
  if(!r.additional)originalExports++;
  return als.run(r,async()=>{
   mark("exportStart");
   try{
    const out=await originalExport.apply(this,args);
    r.carrier=!!(out.manifest as any).capability;r.returned=true;
    mark("exportEnd");return out;
   }catch(e){r.returned=false;mark("exportReject");throw e;}
   finally{rows.push(r);}
  });
 };
 undo.push(()=>{ScopedWorkspaceApi.prototype.exportPackage=originalExport;});
 PackageBuilder.prototype.buildPackage=async function(...args:Parameters<typeof originalBuild>){
  const existing=als.getStore(),r=existing??newTrace(false,false);
  return als.run(r,async()=>{
   mark("buildStart");
   try{
    const out=await originalBuild.apply(this,args);
    r.carrier=!!(out.manifest as any).capability;
    if(!existing)r.returned=true;
    mark("buildEnd");return out;
   }catch(e){if(!existing)r.returned=false;mark("buildReject");throw e;}
   finally{if(!existing)rows.push(r);}
  });
 };
 undo.push(()=>{PackageBuilder.prototype.buildPackage=originalBuild;});
 const seen=new Set<object>();
 for(const mod of [authorities,authorization,authorization04]){
  for(const value of Object.values(mod)){
   if(typeof value!=="function"||!value.prototype||seen.has(value.prototype))continue;
   const p=value.prototype;seen.add(p);
   const d=Object.getOwnPropertyDescriptor(p,"portableCarrierForWorkspaces");
   if(!d||typeof d.value!=="function"||!d.writable)continue;
   const orig=d.value;
   Object.defineProperty(p,"portableCarrierForWorkspaces",{...d,value:async function(this:object,...args:unknown[]){
    const existing=als.getStore();
    const r=existing??newTrace(false,false);
    if(!existing)directAuthorityCalls++;
    const result=await als.run(r,async()=>{
     r.authorityCalls++;mark("authorityStart");
     try{const v=await orig.apply(this,args);mark("authorityEnd");return v;}
     catch(e){mark("authorityReject");throw e;}
     finally{if(!existing)direct.push(r);}
    });
    if(existing||!result)return result;
    directSuccess++;
    const ss=scopes.get(this)??[];
    if(ss.length)directWithScope++;
    const eligible=ss.filter(s=>s.exportAllowed);
    if(eligible.length)directWithExportScope++;
    const workspaceIds=args[0];
    if(!Array.isArray(workspaceIds)||!workspaceIds.length||!workspaceIds.every(x=>typeof x==="string"&&x.length)){
     invalidWorkspaceArgument++;return result;
    }
    // Test-only extra original export in a live original synthetic scope.
    // No additional permission, grant, realm or binding; no retry after refusal.
    if(!eligible.length||tried.has(this))return result;
    tried.add(this);additionalAttempts++;
    const probe=newTrace(true,true);
    await als.run(probe,async()=>{
     try{
      const artifact=await eligible[eligible.length-1].api.exportPackage({workspaces:[...workspaceIds],include_history:true,include_assets:true,include_relations:true,include_schemas:true});
      if((artifact.manifest as any).capability)additionalSuccess++;
      else additionalNoCarrier++;
     }catch{additionalRejected++;}
    });
    return result;
   }});
   undo.push(()=>Object.defineProperty(p,"portableCarrierForWorkspaces",d));
   authorityMethodsWrapped++;
  }
 }
});
function summarize(r:Trace){
 const m=r.marks;
 const pos=(f:(x:Mark)=>boolean)=>m.findIndex(f);
 const bs=pos(x=>x.event==="txStart"&&x.business===true&&x.mode==="readonly");
 const be=pos(x=>x.event==="txEnd"&&x.business===true&&x.mode==="readonly");
 const a=pos(x=>x.event==="authorityStart"),z=pos(x=>x.event==="authorityEnd");
 const known=bs>=0&&be>=0&&a>=0&&z>=0;
 return {additional:r.additional,scoped:r.exportScope,carrier:r.carrier===true,returned:r.returned===true,
  authorityCalls:r.authorityCalls,orderKnown:known,
  authorityBeforeBusiness:known&&z<bs,authorityAfterBusiness:known&&a>be,
  authorityOverlapsBusiness:known&&a<=be&&z>=bs,
  securityReads:m.filter(x=>x.event==="txStart"&&x.security&&x.mode==="readonly").length,
  securityWrites:m.filter(x=>x.event==="txStart"&&x.security&&x.mode==="readwrite").length,
  businessReads:m.filter(x=>x.event==="txStart"&&x.business&&x.mode==="readonly").length};
}
afterAll(()=>{
 for(const f of undo.reverse())f();
 const summary=rows.map(summarize);
 const full=summary.filter(x=>x.scoped&&x.carrier&&x.returned&&x.authorityCalls>0);
 const d=direct.map(summarize);
 const o={schema:"IWXA_K036_ORIGINAL_AUTHORITY_EXPORT_WITNESS/1",
  scopeRegistrations,scopeWithAuthority,scopeExportAllowed,authorityMethodsWrapped,
  originalExports,additionalAttempts,additionalSuccess,additionalRejected,additionalNoCarrier,
  directAuthorityCalls,directSuccess,directWithScope,directWithExportScope,invalidWorkspaceArgument,
  scopedOriginalAuthorityCarriers:full.length,actualOrderKnown:full.filter(x=>x.orderKnown).length,
  actualAuthorityAfterBusiness:full.filter(x=>x.authorityAfterBusiness).length,
  actualAuthorityBeforeBusiness:full.filter(x=>x.authorityBeforeBusiness).length,
  actualAuthorityOverlapsBusiness:full.filter(x=>x.authorityOverlapsBusiness).length,
  directSecurityReadCalls:d.filter(x=>x.securityReads>0).length,
  directSecurityWriteCalls:d.filter(x=>x.securityWrites>0).length,
  traces:full,directTraces:d,originalSourceModified:false,originalAssertionsUnchanged:true,
  additionalSyntheticExportsOnly:true,noNewAuthority:true,nativeBrowser:false,coherentCaptureProven:false};
 writeFileSync(join(process.env.RUNNER_TEMP!,"k036-original-authority-export-observation.json"),JSON.stringify(o));
 expect(authorityMethodsWrapped).toBeGreaterThan(0);
 expect(directAuthorityCalls).toBeGreaterThan(0);
 // No positive scoped export qualification when fixture cannot supply it.
 expect(full.length).toBeGreaterThan(0);
 expect(o.actualOrderKnown).toBe(full.length);
});
