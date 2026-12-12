/**
 * Trusted local T2 Kernel realm for IWXA T3 D1. This entry runs ONLY at the
 * original pinned Control/Kernel origin, never at an ordinary domain origin.
 * It owns the ORIGINAL T2 loader, Store and existing Control Access/JIT.
 * The domain Workspace receives only an explicitly scoped MessagePort.
 */
import { connectKernel } from "./kernel-client/connect";
import {decodeOriginalImportArchive} from "./t3/original-kernel-relay-wire.mjs";
import {companyExchangeServiceId} from "./t3/company-exchange-profile.mjs";
import { createKernelFacade } from "./workspace-host/context/create-kernel-facade";
import {createOriginalNativeRelayFacade} from "./workspace-host/context/create-original-native-relay-facade";
import { createControlLoopbackOwner,hasControlHybridAge } from "./t3/control-loopback-owner.mjs";
import {
  acceptOriginalKernelRealmChannel,
  ISOLATED_KERNEL_SCHEMA,
  type IsolatedKernelReceiver,
} from "./t3/origin-isolated-kernel-transport.mjs";

const ORIGIN=/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/;
const TOKEN=/^[A-Za-z0-9_-]{40,128}$/;
const reject=(code:string)=>Object.assign(new Error(code),{code});
type RealmConfig={schema:"IWXA_T3_TRUSTED_KERNEL_REALM/1";
  ui_origin:string;service_id:string};

async function trustedConfig():Promise<RealmConfig>{
  const response=await fetch("/workspace/t3-kernel-realm.json",{
    cache:"no-store",credentials:"omit",
  });
  if(!response.ok)throw reject("T3_D1_TRUSTED_REALM_CONFIG_UNAVAILABLE");
  const body:unknown=await response.json();
  if(!body||typeof body!=="object"||Array.isArray(body))
    throw reject("T3_D1_TRUSTED_REALM_CONFIG_INVALID");
  const obj=body as Partial<RealmConfig>;
  if(obj.schema!=="IWXA_T3_TRUSTED_KERNEL_REALM/1"||
     typeof obj.ui_origin!=="string"||!ORIGIN.test(obj.ui_origin)||
     obj.ui_origin===location.origin||
     typeof obj.service_id!=="string"||
     !/^[A-Za-z0-9][A-Za-z0-9._-]{1,159}$/.test(obj.service_id))
    throw reject("T3_D1_TRUSTED_REALM_CONFIG_INVALID");
  return obj as RealmConfig;
}
const configPromise=trustedConfig();
let attempted=false;
let receiver:IsolatedKernelReceiver|null=null;
let stop: (()=>void)|null=null;
let stopNativeRelay:(()=>void)|null=null;
let live=false;
// Transport-only execution: native D3 has already verified the signed D1
// grant, original sealed effect and separate Human APPLY precondition.
// This private closure invokes ONLY the original T2 KernelFacade, never a
// second implementation or a method chosen by the untrusted UI origin.
async function attachOriginalNativeKernelRelay(
  owner:ReturnType<typeof createControlLoopbackOwner>,
  plain:ReturnType<typeof createKernelFacade>,
  session:{contract_version:string;runtime_version:string;
    service?:{service_id?:string};mode?:string;
    granted_operations?:readonly string[]},
):Promise<boolean>{
  const originalMethods=new Set([
    "commitObjectGraph","getWorkspace","getObject","listEventsSince","createWorkspace",
  ]);
  const info={
    contract_version:session.contract_version,
    runtime_version:session.runtime_version,
    service_id:session.service?.service_id??"",
    mode:session.mode??"unknown",
    // The original T2 runtime can declare an operation but lack its real
    // method. The inherited KernelFacade negotiates both before exposing it:
    // never advertise native APPLY for a grant-only declaration.
    granted_operations:[...plain.grantedOperations],
  };
  let connected:{sessionId:string;contextEpoch:number;nativeD7Import?:boolean}|null=null;
  try{
    connected=await owner.originalKernelRelay("attach",{sessionInfo:info});
  }catch(error){
    const code=(error as {code?:string}|null)?.code;
    // The ORIGINAL D3 owner is optional. Older signed D1 Hosts and an
    // empty local Workspace still function without a native relay.
    if(["T3_D3_ORIGINAL_KERNEL_RELAY_NOT_AVAILABLE",
      "T3_D1_CONTROL_ROUTE_DENIED",
      "T3_D3_ORIGINAL_KERNEL_OPERATIONS_REQUIRED",
      "T3_D7_ORIGINAL_KERNEL_OPERATIONS_REQUIRED",
      "T3_D3_ORIGINAL_KERNEL_OWNER_ATTACH_FAILED",
      "T3_D3_SIGNED_APPLICATION_GRANT_REQUIRED",
      "T3_D3_SIGNED_APPLICATION_STATUS_REQUIRED"].includes(code??""))return false;
    throw error;
  }
  if(!connected||typeof connected.sessionId!=="string"||
      connected.contextEpoch<0)throw reject("T3_D3_ORIGINAL_KERNEL_RELAY_INVALID");
  // The authenticated native relay may opt in to D7 import. The original
  // negotiated facade must actually own all these operations. This never
  // adds them to the UI-facing signed MessagePort or creates grants.
  if(connected.nativeD7Import===true){
    if(!(["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"] as const).every(
        op=>plain.grantedOperations.includes(op))){
      await owner.originalKernelRelay("detach",{sessionId:connected.sessionId}).catch(()=>{});
      throw reject("T3_D7_ORIGINAL_KERNEL_OPERATIONS_REQUIRED");
    }
    for(const method of ["importPreview","importCommit","importCancel"])originalMethods.add(method);
  }
  // SSE/Host invalidation may have happened while native onAttach was
  // pending. Never leave a late native Apply binding active without its
  // live original T2 realm.
  if(!live){
    await owner.originalKernelRelay("detach",{
      sessionId:connected.sessionId,
    }).catch(()=>{});
    return false;
  }
  let active=true;
  const selected=connected;
  stopNativeRelay=()=>{
    active=false;
    // Even if SSE has already failed, attempt to close the original owner
    // binding. Its own epoch/session guard remains authoritative.
    void owner.originalKernelRelay("detach",{
      sessionId:selected.sessionId}).catch(()=>{});
  };
  const invokeOriginal=async(method:string,args:unknown[])=>{
    if(!originalMethods.has(method)||!Array.isArray(args))
      throw reject("T3_D3_ORIGINAL_KERNEL_METHOD_DENIED");
    const fn=(plain as unknown as Record<string,unknown>)[method];
    if(typeof fn!=="function")
      throw reject("T3_D3_ORIGINAL_KERNEL_METHOD_DENIED");
    if(method==="importPreview"){
      if(args.length!==1)throw reject("T3_D7_ORIGINAL_KERNEL_ARCHIVE_INVALID");
      const bytes=decodeOriginalImportArchive(args[0]);
      try{return await plain.importPreview(bytes);}
      finally{bytes.fill(0);}
    }
    return (fn as (...args:unknown[])=>Promise<unknown>)(...args);
  };
  void (async()=>{
    while(active&&live){
      const selectedCommand=await owner.originalKernelRelay("next",{
        sessionId:selected.sessionId});
      if(!active||!live)return;
      if(selectedCommand?.kind==="IDLE"){
        // The original Control long-poll already waited for a native D3
        // command. Do not depend on throttled hidden-iframe timers.
        continue;
      }
      if(selectedCommand?.kind!=="COMMAND"||
        !Number.isSafeInteger(selectedCommand.id)||
        !originalMethods.has(selectedCommand.method)||
        !Array.isArray(selectedCommand.args))
        throw reject("T3_D3_ORIGINAL_KERNEL_RELAY_COMMAND_INVALID");
      let result:unknown,code:string|null=null;
      try{
        result=await invokeOriginal(
          selectedCommand.method,selectedCommand.args);
      }catch(error){
        const source=(error as {code?:string}|null)?.code;
        code=typeof source==="string"&&
          /^[A-Z][A-Z0-9_]{4,99}$/.test(source)
          ?source:"T3_D3_ORIGINAL_KERNEL_RESULT_DENIED";
      }
      // Only native D3's exact queued request may receive this reply. If
      // acknowledgement is lost AFTER a graph commit, native factory must
      // report OUTCOME_UNKNOWN, never repeat commitObjectGraph.
      await owner.originalKernelRelay("result",{
        sessionId:selected.sessionId,id:selectedCommand.id,
        ...(code===null?{ok:true,result}:{ok:false,code}),
      });
    }
  })().catch(()=>{
    // Failed native relay must close its old owner binding as well as the
    // browser's MessagePort. This can be a lost write ACK: never retry.
    stopNativeRelay?.();
    stopNativeRelay=null;
    active=false;live=false;receiver?.invalidate();
  });
  return connected.nativeD7Import===true;
}


async function attach(event:MessageEvent){
  const cfg=await configPromise.catch(()=>null);
  if(!cfg||event.origin!==cfg.ui_origin||event.source!==window.parent||
     event.ports.length!==1||!event.data||
     event.data.schema!==ISOLATED_KERNEL_SCHEMA||
     event.data.kind!=="attach"||typeof event.data.nonce!=="string"||
     event.data.nonce.length<16||event.data.nonce.length>128||
     !TOKEN.test(event.data.bearer)||attempted)return;
  attempted=true;
  const port=event.ports[0];
  const respond=(code:string)=>{
    try{port.postMessage({schema:ISOLATED_KERNEL_SCHEMA,
      kind:"error",nonce:event.data.nonce,code});}catch{}
  };
  try{
    // This is the EXISTING original Control HTTP owner and SSE, used entirely
    // inside the trusted Kernel origin. No issuer or grants move to the UI.
    const owner=createControlLoopbackOwner({
      origin:location.origin,token:event.data.bearer,
    });
    live=true;
    stop=owner.subscribeSignedAccessInvalidation(()=>{
      // SSE revocation can arrive while the native owner is still attached.
      // Do not leave d3ApplyAvailable true with no live original T2 realm.
      stopNativeRelay?.();
      stopNativeRelay=null;
      live=false;
      receiver?.invalidate();
    });
    // A genuinely installed D3 recipient must be able to open the signed
    // Review/ACCEPT screen before it owns a Workspace READ grant. Human
    // ACCEPT is not Kernel APPLY and cannot create implicit read/write rights.
    // D7 has the same independent native-owner prerequisite for an empty
    // Workspace. For either owner the original KernelFacade still performs
    // signed D1 JIT separately on every T2 Object/Event operation.
    const reader=await owner.signedKernelAccess("getWorkspace");
    // Explicit native configuration breaks the bootstrap cycle: an owner
    // depending on the original relay cannot advertise readiness until
    // the trusted Kernel has attached. Older Control/D3 hosts are optional.
    const relayDescription=await owner.originalKernelRelay("describe",{}).catch((error:unknown)=>{
      const code=(error as {code?:string}|null)?.code;
      if(code==="T3_D3_ORIGINAL_KERNEL_RELAY_NOT_AVAILABLE"||
         code==="T3_D1_CONTROL_ROUTE_DENIED")return null;
      throw error;
    });
    if(relayDescription!==null&&(!relayDescription||
       relayDescription.schema!=="IWXA_ORIGINAL_KERNEL_RELAY_CAPABILITY/1"||
       typeof relayDescription.nativeD7ImportConfigured!=="boolean"))
      throw reject("T3_D7_ORIGINAL_KERNEL_RELAY_DESCRIPTION_INVALID");
    const requiredD7=relayDescription?.nativeD7ImportConfigured===true;
    // Configuration admits only trusted startup, NOT the UI-facing port.
    // Explicit D7 readiness will be verified below, even when READ is absent.
    if(!reader&&!requiredD7){
      const d3=await owner.reconciliationRequest("available",{}).catch((error:unknown)=>{
        const code=(error as {code?:string}|null)?.code;
        if(code==="T3_D1_CONTROL_ROUTE_DENIED"||
           code==="T3_D3_ORIGINAL_RECIPIENT_UNAVAILABLE"||
           code==="T3_D1_ORIGINAL_KERNEL_METHOD_FORBIDDEN")return null;
        throw error;
      });
      if(d3?.available!==true){
        const native=await owner.nativeD7Request("available",{}).catch((error:unknown)=>{
          const code=(error as {code?:string}|null)?.code;
          if(code==="T3_D1_CONTROL_ROUTE_DENIED"||
             code==="T3_D7_ORIGINAL_NATIVE_OWNER_UNAVAILABLE")return null;
          throw error;
        });
        // A fully advertised hybrid recipient can open the existing restore
        // surface before Workspace creation. It receives NO new D1 grants.
        if(native?.ageOpen!==true&&native?.publisher!==true&&!hasControlHybridAge(native))
          throw reject("T3_D1_SIGNED_WORKSPACE_READ_REQUIRED");
      }
    }
    if(!live)throw reject("T3_D1_SIGNED_WORKSPACE_READ_REQUIRED");
    const kernel=await connectKernel({serviceId:cfg.service_id});
    if(!live||!["ready","limited","read-only"].includes(kernel.status)||
       !("session" in kernel))
      throw reject("T3_D1_ORIGINAL_KERNEL_UNAVAILABLE");
    const originalSession=kernel.session;
    // Both connections use the SAME loaded original Runtime, origin,
    // domain SchemaRegistry and iwxa-local Store. The universal passport
    // remains inside this trusted realm; its T1 privileges are never exposed.
    const exchangeId=companyExchangeServiceId(cfg.service_id);
    const exchange=exchangeId?await connectKernel({serviceId:exchangeId,requiredLevels:["T1","T2"]}):null;
    if(!live)throw reject("T3_D1_ORIGINAL_KERNEL_UNAVAILABLE");
    const privateExchange=exchange&&"session" in exchange&&exchange.status==="ready"
      ?exchange.session:undefined;
    const signed=createKernelFacade({
      session:originalSession,
      signedKernelAccess:owner.signedKernelAccess,
      trustedCompanyExchangeSession:privateExchange,
      isHostActive:()=>live,
    });
    if(requiredD7){
      const attached=await attachOriginalNativeKernelRelay(
        owner,createOriginalNativeRelayFacade(originalSession,privateExchange),originalSession);
      if(!attached||!live)throw reject("T3_D7_ORIGINAL_KERNEL_RELAY_NOT_READY");
      const capability=await owner.nativeD7Request("available",{});
      if(!live||!hasControlHybridAge(capability))
        throw reject("T3_D7_HYBRID_OWNER_NOT_READY");
    }
    // The only execution of signed KernelFacade and original T2 happens
    // in this realm. The UI cannot access window.IWXA, IndexedDB or signer.
    receiver=acceptOriginalKernelRealmChannel({
      event,uiOrigin:cfg.ui_origin,parentWindow:window.parent,
      createSignedFacade:()=>signed,
      isActive:()=>live,
      describeOriginalSession:()=>({
        contract_version:originalSession.contract_version,
        runtime_version:originalSession.runtime_version,
        service:{...originalSession.service},
        mode:originalSession.mode,
        granted_levels:[...(originalSession.granted_levels??[])],
        granted_operations:[...signed.grantedOperations],
      }),
      validateOriginalObjects:(input:unknown)=>originalSession.t0.validate(
        input as Parameters<typeof originalSession.t0.validate>[0]),
      reconciliationRequest:(verb:string,payload:Record<string,unknown>={})=>
        owner.reconciliationRequest(verb,payload),
      nativeD6Request:(verb:string,payload:Record<string,unknown>={})=>
        owner.nativeD6Request(verb,payload),
      nativeD7Request:(verb:string,payload:Record<string,unknown>={})=>
        owner.nativeD7Request(verb,payload),
      selectedWorkspaceContext:async (operation:string)=>{
        if(operation!=="createWorkspace"&&operation!=="getWorkspace")
          throw reject("T3_D1_SELECTED_CONTEXT_OPERATION_DENIED");
        const selected=await owner.signedKernelAccess(operation);
        if(!selected||!live)return null;
        const c=await selected.currentContext() as {
          kind?:unknown;workspace_id?:unknown;resource?:unknown;
          organization_id?:unknown}|null;
        if(!live||!c||!["CORP","PERSONAL"].includes(String(c.kind))||
           (c.kind==="PERSONAL"&&c.organization_id!==null)||
           typeof c.workspace_id!=="string"||c.resource!==c.workspace_id)
          throw reject("T3_D1_SELECTED_CONTEXT_INVALID");
        return {kind:c.kind,workspace_id:c.workspace_id,
          resource:c.workspace_id,organization_id:c.organization_id};
      },
    });
    if(!receiver||!live)throw reject("T3_D1_TRUSTED_REALM_ATTACH_FAILED");
    // The trusted browser owns the ONLY genuine T2 IndexedDB Kernel. The
    // native signer and sealed application must remain in the ONE installed
    // D3 Host; relay execution is strictly behind its authorization.
    // D3 native APPLY is OPTIONAL; it must not make opening the existing
    // signed T2 Workspace wait for a separate native bridge handshake. The
    // original MessagePort above is already ready, and remains the only
    // UI-facing T2 interface even when this independent binding is absent.
    if(!requiredD7)void attachOriginalNativeKernelRelay(
      owner,createOriginalNativeRelayFacade(originalSession,privateExchange),originalSession,
    ).catch(()=>{
      // No false APPLY availability: native relay clears an incomplete
      // binding itself and never replays a possibly written graph.
      stopNativeRelay?.();
      stopNativeRelay=null;
    });
  }catch(error){
    live=false;
    receiver?.close();
    stopNativeRelay?.();
    stop?.();
    const code=error&&typeof error==="object"&&"code" in error&&
      typeof error.code==="string"&&/^[A-Z0-9_]{5,100}$/.test(error.code)
      ?error.code:"T3_D1_TRUSTED_KERNEL_REALM_UNAVAILABLE";
    respond(code);
  }
}
window.addEventListener("message",event=>{void attach(event);});
window.addEventListener("pagehide",()=>{
  stopNativeRelay?.();
  live=false;receiver?.invalidate();receiver?.close();stop?.();
});