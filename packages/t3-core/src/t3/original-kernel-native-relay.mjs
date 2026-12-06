// D3: ephemeral transport between the ONE installed signed native owner and
// the ORIGINAL T2 KernelFacade in the existing trusted browser realm.
// It does not implement Kernel/Store, sign, authorize, persist, retry, or
// create a second Host. Native Reconciliation/SubjectBinding decides what to
// dispatch; this link carries only the already-authorized exact command.
import {randomBytes,createHash} from "node:crypto";
import {ATLAS_CALCULATION_MATERIAL_SCHEMA,ATLAS_CALCULATION_MATERIAL_VERSION,
  ATLAS_CALCULATION_MATERIAL_EVENT,ATLAS_CALCULATION_MATERIAL_PREFIX,ATLAS_CALCULATION_MATERIAL_KIND,
  ATLAS_MATERIAL_OPERATIONS} from "./atlas-calculation-material-contract.mjs";
import {decodeOriginalKernelRelayAsset} from "./original-kernel-relay-asset-wire.mjs";
import {projectProcessProtectedActivationGateStatus} from "../modules/base/owners/project-process-source-owner.mjs";
import {assertProtectedProjectProcessGraphCommit} from "../modules/base/owners/project-process-protected-persistence.mjs";
const METHODS=Object.freeze({
  getWorkspace:"t1.getWorkspace",
  createWorkspace:"t1.createWorkspace",
  commitObjectGraph:"t1.commitObjectGraph",
  getObject:"t1.getObject",
  listObjects:"t1.listObjects",
  getObjectRevision:"t1.getObjectRevision",
  listAssets:"t1.listAssets",
  getAsset:"t1.getAsset",
  listEventsSince:"t1.listEventsSince",
});
// Keep one issued command. Read-only Project/Work fan-out may wait in
// this bounded session queue; writes never queue or overtake a read.
const READ_METHODS=new Set(["getWorkspace","getObject","listObjects","getObjectRevision",
  "listAssets","getAsset","listEventsSince"]);
const MATERIAL_PROFILE="PERSONAL_ATLAS_MATERIAL";
const MATERIAL_READS=[...READ_METHODS].filter(name=>name!=="getObjectRevision");
const exact=(value,keys)=>value&&typeof value==="object"&&!Array.isArray(value)&&
  Object.keys(value).sort().join(",")===keys.slice().sort().join(",");
const hex=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const sha=value=>createHash("sha256").update(value,"utf8").digest("hex");
// Narrow transport ceiling. The original signed material owner verifies
// the exact receipt and ACTION authorization before dispatch.
function atlasCreate(command,workspaceId){
  if(!exact(command,["workspace_id","idempotency_key","object","relation_puts","relation_deletes","event"])||
     command.workspace_id!==workspaceId||!Array.isArray(command.relation_puts)||command.relation_puts.length||
     !Array.isArray(command.relation_deletes)||command.relation_deletes.length)return false;
  const object=command.object,data=object?.data,event=command.event;
  if(!exact(object,["object_id","schema_id","schema_version","base_revision","data"])||
     object.schema_id!==ATLAS_CALCULATION_MATERIAL_SCHEMA||object.schema_version!==ATLAS_CALCULATION_MATERIAL_VERSION||
     object.base_revision!==0||
     !exact(data,["schema","title","sourceWorkspaceId","agentWorkspaceId","receiptId","outputDigest","sha256","operation",
       "atlasSourceCommit","atlasRevision","currentPlanClaimed","attachment"])||
     data.schema!==ATLAS_CALCULATION_MATERIAL_KIND||data.sourceWorkspaceId!==workspaceId||
     data.agentWorkspaceId!=="personal"||data.currentPlanClaimed!==false||
     typeof data.title!=="string"||!data.title.trim()||data.title.length>240||
     typeof data.receiptId!=="string"||!/^TRR-[A-Za-z0-9_-]{1,100}$/.test(data.receiptId)||
     !hex(data.outputDigest)||!hex(data.sha256)||!ATLAS_MATERIAL_OPERATIONS.includes(data.operation)||
     typeof data.atlasSourceCommit!=="string"||!/^[a-f0-9]{40}$/.test(data.atlasSourceCommit)||
     typeof data.atlasRevision!=="string"||!/^(0|[1-9][0-9]*)$/.test(data.atlasRevision)||
     !exact(data.attachment,["name","text"])||data.attachment.name!=="tool-read-"+data.receiptId+".txt"||
     typeof data.attachment.text!=="string"||!data.attachment.text.trim()||data.attachment.text.includes("\0")||
     Buffer.byteLength(data.attachment.text,"utf8")>44000||sha(data.attachment.text)!==data.sha256)return false;
  const key=sha(JSON.stringify([workspaceId,data.receiptId]));
  return command.idempotency_key===key&&object.object_id===ATLAS_CALCULATION_MATERIAL_PREFIX+key&&
    exact(event,["event_type","payload"])&&event.event_type===ATLAS_CALCULATION_MATERIAL_EVENT&&
    exact(event.payload,["receiptId","outputDigest","sha256","operation"])&&
    ["receiptId","outputDigest","sha256","operation"].every(k=>event.payload[k]===data[k]);
}
const MAX_WAITING_READS=128;
const CODE=/^[A-Z][A-Z0-9_]{4,99}$/;
const fail=code=>{throw Object.assign(Error(code),{code});};
const check=(ok,code)=>{if(!ok)fail(code);};
const clone=value=>structuredClone(value);
const validSession=s=>s&&typeof s==="object"&&!Array.isArray(s)&&
  s.contract_version==="1.3.0"&&
  typeof s.runtime_version==="string"&&s.runtime_version.length<80&&
  typeof s.service_id==="string"&&s.service_id.length<160&&
  Array.isArray(s.granted_operations)&&s.granted_operations.length<128&&
  s.granted_operations.every(x=>typeof x==="string"&&x.length<128);

export function createOriginalKernelNativeRelay({
  currentEpoch,onAttach,onDetach=()=>{},timeoutMs=20000,
  idleLeaseMs=30000,attachmentProfile=()=>"D3",managementApplicationBootstrap=()=>false,
  protectedProjectProcessActivationReceipt=null,protectedWorkspaceFor=()=>null,
  // Native composition supplies these only from the admitted installed passport.
  // They compose existing transport ceilings, not source or action authority.
  personalProtectedHistoryRead=false,personalAtlasMaterials=false,
}={}){
  check(typeof currentEpoch==="function"&&typeof onAttach==="function"&&
    typeof onDetach==="function"&&typeof attachmentProfile==="function"&&typeof managementApplicationBootstrap==="function"&&typeof protectedWorkspaceFor==="function"&&typeof personalProtectedHistoryRead==="boolean"&&
    typeof personalAtlasMaterials==="boolean"&&Number.isSafeInteger(timeoutMs)&&
    timeoutMs>=1000&&timeoutMs<=60000&&
    Number.isSafeInteger(idleLeaseMs)&&idleLeaseMs>=1000&&idleLeaseMs<=120000,
    "T3_D3_ORIGINAL_KERNEL_RELAY_HOST_REQUIRED");
  const activationReceipt=protectedProjectProcessActivationReceipt===null?null:clone(protectedProjectProcessActivationReceipt);
  let live=null,pending=null,closed=false,nextId=1,attaching=null;
  const waitingReads=[];
  // Exactly one pending HTTP long-poll on the original Control. The signed
  // native owner can wake it immediately instead of waiting for hidden
  // WebView timer callbacks (which Windows/WebView2 may throttle).
  let idlePoll=null,idleLeaseTimer=null;
  const wakePoll=()=>{
    const wake=idlePoll;idlePoll=null;
    wake?.();
  };
  const detach=reason=>{
    if(idleLeaseTimer!==null){
      clearTimeout(idleLeaseTimer);idleLeaseTimer=null;
    }
    const prior=live;
    live=null;
    wakePoll();
    if(pending){
      const call=pending;pending=null;
      clearTimeout(call.timer);
      call.reject(Object.assign(Error(reason),{code:reason}));
    }
    for(const call of waitingReads.splice(0))
      call.reject(Object.assign(Error("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"),{
        code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"}));
    if(prior){try{onDetach();}catch{/* never restore a stale Host */}}
  };
  // The existing browser "next" long-poll renews this native session lease.
  // Pagehide/SSE may be lost when WebView2 terminates unexpectedly; without
  // a bounded idle lifetime Center could advertise an absent APPLY owner.
  const renewIdleLease=()=>{
    if(idleLeaseTimer!==null)clearTimeout(idleLeaseTimer);
    idleLeaseTimer=setTimeout(()=>{
      idleLeaseTimer=null;
      if(!live||closed)return;
      // After original graph dispatch a write may have committed, even if
      // the browser vanished before returning the original receipt.
      detach(pending?.issued&&["commitObjectGraph","createWorkspace"].includes(pending.method)
        ?"T3_D3_ORIGINAL_KERNEL_OUTCOME_UNKNOWN"
        :"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
    },idleLeaseMs);
    idleLeaseTimer.unref?.();
  };
  const same=(token,epoch)=>{
    check(!closed&&live&&token===live.sessionId&&epoch===live.epoch,
      "T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
  };
  const kernelFor=(epoch,grants,sessionId)=>Object.freeze({
    sessionInfo:Object.freeze({
      contract_version:"1.3.0",runtime_version:grants.runtime_version,
      service_id:grants.service_id,mode:grants.mode??"unknown",
    }),
    hasOperation:id=>Object.values(METHODS).includes(id)&&
      grants.granted_operations.includes(id),
    commitObjectGraph:input=>dispatch("commitObjectGraph",[input],epoch,sessionId),
    getWorkspace:ws=>dispatch("getWorkspace",[ws],epoch,sessionId),
    createWorkspace:input=>dispatch("createWorkspace",[input],epoch,sessionId),
    getObject:(ws,obj)=>dispatch("getObject",[ws,obj],epoch,sessionId),
    listObjects:query=>dispatch("listObjects",[query],epoch,sessionId),
    getObjectRevision:(ws,record)=>dispatch("getObjectRevision",[ws,record],epoch,sessionId),
    listAssets:query=>dispatch("listAssets",[query],epoch,sessionId),
    getAsset:(ws,id)=>dispatch("getAsset",[ws,id],epoch,sessionId),
    listEventsSince:(ws,since)=>dispatch("listEventsSince",[ws,since],epoch,sessionId),
  });
  const start=call=>{
    const timer=setTimeout(()=>{
      if(pending?.id!==call.id)return;
      // After a lost response, the original T2 graph may already have
      // committed. Never retry the command or reuse this uncertain realm.
      detach("T3_D3_ORIGINAL_KERNEL_OUTCOME_UNKNOWN");
    },timeoutMs);
    timer.unref?.();
    pending={...call,issued:false,timer};
    wakePoll();
  };
  const dispatch=(method,args,epoch,sessionId)=>{
    check(!closed&&live&&live.epoch===epoch&&live.sessionId===sessionId&&
      live.grants.granted_operations.includes(METHODS[method]),
      "T3_D3_ORIGINAL_KERNEL_NOT_CONNECTED");
    if(live.profile===MATERIAL_PROFILE){
      const requestedWorkspace=["listObjects","listAssets","commitObjectGraph"].includes(method)
        ?args[0]?.workspace_id:args[0];
      check(protectedWorkspaceFor(epoch)===live.workspaceId&&requestedWorkspace===live.workspaceId,
        "T3_ATLAS_MATERIAL_CONTEXT_CHANGED");
      if(!READ_METHODS.has(method))check(method==="commitObjectGraph"&&
        atlasCreate(args[0],live.workspaceId),"T3_ATLAS_MATERIAL_COMMAND_REQUIRED");
    }
    if(live.profile==="PERSONAL_WORKFLOW_WRITE"){
      const requestedWorkspace=["listObjects","listAssets","commitObjectGraph"].includes(method)
        ?args[0]?.workspace_id:args[0];
      check(protectedWorkspaceFor(epoch)===live.workspaceId&&requestedWorkspace===live.workspaceId,
        "T3_PROTECTED_OWNER_SCOPE_CHANGED");
      if(!READ_METHODS.has(method)){
        // A qualified Atlas material action uses its own original signed owner.
        // It must not be mistaken for a Project/Process revision or inherit that
        // revision's authority. Every other write retains the protected gate.
        const atlas=personalAtlasMaterials&&method==="commitObjectGraph"&&
          atlasCreate(args[0],live.workspaceId);
        if(!atlas){
          check(method==="commitObjectGraph"&&activationReceipt!==null&&
            assertProtectedProjectProcessGraphCommit(args[0],live.workspaceId)===true,
            "T3_PROTECTED_OWNER_COMMAND_REQUIRED");
          projectProcessProtectedActivationGateStatus({activationReceipt});
        }
      }
    }
    const mayWait=pending!==null&&READ_METHODS.has(method)&&READ_METHODS.has(pending.method);
    check(pending===null||mayWait,"T3_D3_ORIGINAL_KERNEL_OPERATION_IN_PROGRESS");
    check(!mayWait||waitingReads.length<MAX_WAITING_READS,
      "T3_D3_ORIGINAL_KERNEL_READ_QUEUE_FULL");
    const id=nextId++,input=clone(args);
    return new Promise((resolve,reject)=>{
      const call={id,method,args:input,resolve,reject};
      if(mayWait)waitingReads.push(call);
      else start(call);
    });
  };
  return Object.freeze({
    // An uncompleted native attach must never advertise an APPLY-capable
    // Kernel to the installed owner, even before its epoch is rechecked.
    get attached(){return !closed&&live!==null&&attaching!==live;},
    get nativeKernel(){return !closed&&live&&attaching!==live?live.kernel:null;},
    invalidate(){detach("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");},
    close(){closed=true;detach("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");},
    async exchange({verb,payload}={},requestEpoch){
      check(!closed&&Number.isSafeInteger(requestEpoch)&&
        requestEpoch>=0,"T3_D3_ORIGINAL_KERNEL_EPOCH_INVALID");
      if(await currentEpoch()!==requestEpoch){
        detach("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
        fail("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
      }
      // Discovery only: this private trusted-realm query can establish
      // that native APPLY has its own signed owner. It grants NO signed
      // browser read, create or write method and enqueues no command.
      if(verb==="available"){
        check(payload&&typeof payload==="object"&&!Array.isArray(payload)&&
          Object.keys(payload).length===0,"T3_D3_ORIGINAL_KERNEL_RELAY_REQUEST_INVALID");
        const available=await managementApplicationBootstrap()===true;
        check(!closed&&await currentEpoch()===requestEpoch,
          "T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
        return {managementApplicationBootstrap:available};
      }
      if(verb==="attach"){
        // The old onAttach may still be completing after a detach. Do not let
        // a new session race the native owner while its previous binding is
        // being installed or torn down.
        check(attaching===null,"T3_D3_ORIGINAL_KERNEL_ATTACH_IN_PROGRESS");
        check(!live&&validSession(payload?.sessionInfo),
          "T3_D3_ORIGINAL_KERNEL_SESSION_INVALID");
        const grants=clone(payload.sessionInfo);
        // The installed owner, not a request field or passport, selects the
        // attachment profile for this epoch. Keep the existing D3 Apply
        // contract intact. Personal Workflow can read without graph rights;
        // strip every mutating operation even if the original passport has it.
        const profile=attachmentProfile(requestEpoch);
        check(profile==="D3"||profile==="PERSONAL_WORKFLOW_READ"||profile==="PERSONAL_WORKFLOW_WRITE"||profile===MATERIAL_PROFILE,
          "T3_D3_ORIGINAL_KERNEL_ATTACHMENT_PROFILE_INVALID");
        const materialReads=personalProtectedHistoryRead?[...READ_METHODS]:MATERIAL_READS;
        const required=profile==="D3"
          ?["commitObjectGraph","getWorkspace","getObject","listEventsSince"]
          :profile===MATERIAL_PROFILE?[...materialReads,"commitObjectGraph"]
          :[...READ_METHODS,...(profile==="PERSONAL_WORKFLOW_WRITE"?["commitObjectGraph"]:[])];
        check(required.every(name=>grants.granted_operations.includes(METHODS[name])),
          "T3_D3_ORIGINAL_KERNEL_OPERATIONS_REQUIRED");
        let workspaceId=null;
        if(profile===MATERIAL_PROFILE){
          check(activationReceipt===null&&grants.service_id==="iwxa.personal-agent.workspace"&&
            grants.runtime_version==="0.3.6","T3_ATLAS_MATERIAL_ORIGINAL_OWNER_REQUIRED");
          workspaceId=protectedWorkspaceFor(requestEpoch);
          check(typeof workspaceId==="string"&&workspaceId.length>0,"T3_ATLAS_MATERIAL_CONTEXT_CHANGED");
        }
        if(profile==="PERSONAL_WORKFLOW_WRITE"){
          check(activationReceipt!==null&&grants.service_id==="iwxa.personal-agent.workspace"&&
            grants.runtime_version==="0.3.6","T3_PROTECTED_OWNER_HOST_REQUIRED");
          // Trusted native composition must establish one selected PERSONAL
          // workspace; never use a value supplied by the browser session.
          projectProcessProtectedActivationGateStatus({activationReceipt});
          workspaceId=protectedWorkspaceFor(requestEpoch);
          check(typeof workspaceId==="string"&&workspaceId.length>0,
            "T3_PROTECTED_OWNER_HOST_REQUIRED");
        }
        if(profile!=="D3")
          grants.granted_operations=grants.granted_operations.filter(op=>
            (profile===MATERIAL_PROFILE?materialReads:[...READ_METHODS]).some(name=>METHODS[name]===op)||
            (profile==="PERSONAL_WORKFLOW_WRITE"||profile===MATERIAL_PROFILE)&&op===METHODS.commitObjectGraph);
        const epoch=requestEpoch,sessionId=randomBytes(32).toString("base64url");
        const kernel=kernelFor(epoch,grants,sessionId);
        const state={epoch,sessionId,grants,kernel,profile,workspaceId};
        live=state;
        attaching=state;
        try{
          check(await onAttach(kernel,profile)===true,
            "T3_D3_ORIGINAL_KERNEL_OWNER_ATTACH_FAILED");
          if(await currentEpoch()!==epoch||live!==state)
            fail("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
          renewIdleLease();
          return {sessionId,contextEpoch:epoch};
        }catch(error){
          if(live===state)detach("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
          else{
            // A detach while onAttach was pending may have run BEFORE the
            // original native owner finished installing its binding. Close
            // that late binding now, before a replacement can be admitted.
            try{onDetach();}catch{/* never restore a stale Host */}
          }
          throw error;
        }finally{
          if(attaching===state)attaching=null;
        }
      }
      same(payload?.sessionId,requestEpoch);
      if(verb==="next"){
        renewIdleLease();
        // A single bounded pending request replaces 200-ms browser polling.
        // HTTP requestTimeout is 15s in the existing original Control Host;
        // this wait is 5s and never outlives its session.
        if(!pending){
          check(idlePoll===null,
            "T3_D3_ORIGINAL_KERNEL_POLL_IN_PROGRESS");
          await new Promise(resolve=>{
            const done=()=>{
              clearTimeout(timer);resolve();
            };
            const timer=setTimeout(()=>{
              if(idlePoll===done)idlePoll=null;
              done();
            },5000);
            timer.unref?.();
            idlePoll=done;
          });
          same(payload?.sessionId,requestEpoch);
          if(await currentEpoch()!==requestEpoch){
            detach("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
            fail("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
          }
        }
        if(!pending||pending.issued)return {kind:"IDLE"};
        pending.issued=true;
        return {kind:"COMMAND",id:pending.id,method:pending.method,
          args:clone(pending.args)};
      }
      if(verb==="result"){
        check(pending&&pending.issued&&
          payload?.id===pending.id&&
          (payload.ok===true||payload.ok===false),
          "T3_D3_ORIGINAL_KERNEL_RESULT_UNEXPECTED");
        const call=pending;pending=null;
        clearTimeout(call.timer);
        if(payload.ok===true){
          try{call.resolve(call.method==="getAsset"?
            decodeOriginalKernelRelayAsset(payload.result,...call.args):clone(payload.result));}
          catch{call.reject(Object.assign(
            Error("T3_D3_ORIGINAL_KERNEL_RESULT_INVALID"),
            {code:"T3_D3_ORIGINAL_KERNEL_RESULT_INVALID"}));}
        }else{
          const code=CODE.test(payload?.code??"")?payload.code:
            "T3_D3_ORIGINAL_KERNEL_RESULT_DENIED";
          call.reject(Object.assign(Error(code),{code}));
        }
        if(waitingReads.length)start(waitingReads.shift());
        renewIdleLease();
        return {accepted:true};
      }
      if(verb==="detach"){
        detach("T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED");
        return {detached:true};
      }
      fail("T3_D3_ORIGINAL_KERNEL_RELAY_VERB_INVALID");
    },
  });
}
