// Original D7 signed Host source composition. No new IAM, Kernel, Store,
// durable journal or human UI. The installed native Host owns the actual
// native dialog and verified export/key resolver. Exact durable import receipt
// recovery requires a separate original Kernel successor contract; the 1.3.0
// signed Host has no such operation and must not synthesize a confirmation.
import * as contract from "./d7-protection-binding.mjs";
import {createSubjectKernelBinding} from "./subject-access-binding.mjs";
import {HYBRID_CONTROL_CONTRACT,hybridControlCapability} from "./d7-hybrid-control-transport.mjs";
const H=contract.HYBRID_D7_PROFILE;
const {d7Require:need,snapshotSealPlan,snapshotNativeBinding,sameBinding,approvalDigest,approvalBytes,requireApproval}=contract;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/,HEX=/^[a-f0-9]{64}$/;
const id=v=>typeof v==="string"&&ID.test(v),hex=v=>typeof v==="string"&&HEX.test(v);
const eq=(a,b)=>new TextDecoder().decode(approvalBytes(a))===new TextDecoder().decode(approvalBytes(b));
const keys=["kind","context_id","actor_id","principal_id","role_id","grant_id","realm_id","audience","resource","purpose","workspace_id","organization_id","scope_revision"];
function contextOf(c){
  need(c&&["PERSONAL","CORP"].includes(c.kind)&&keys.slice(1,-2).every(k=>id(c[k]))&&
    c.resource===c.workspace_id&&Number.isSafeInteger(c.scope_revision)&&c.scope_revision>0&&
    (c.kind==="PERSONAL"?c.organization_id===null:id(c.organization_id)&&c.principal_id===c.organization_id),
    "T3_D7_SIGNED_CONTEXT_REQUIRED");
  return Object.freeze(Object.fromEntries(keys.map(k=>[k,c[k]])));
}
const {isD7CommitMode,isD7PreviewModeList}=contract;
export async function createOriginalHybridD7SignedHost({kernel,access,createNativeOwner,
  resolveExportPlan,resolveLocalRecipient,confirmNativeHuman,
  currentEpoch,isHostActive,corporateBusinessExchange=false,personalBackupSeal=false,clock=Date.now}={}){
  need(kernel&&access&&[createNativeOwner,resolveExportPlan,resolveLocalRecipient,
    confirmNativeHuman,currentEpoch,isHostActive,clock].every(f=>typeof f==="function"),
    "T3_D7_ORIGINAL_HOST_REQUIRED");
  need(typeof personalBackupSeal==='boolean',"T3_D7_BACKUP_AUTHORIZATION_INVALID");
  const epoch=currentEpoch();need(Number.isSafeInteger(epoch)&&epoch>=0,"T3_D7_CONTEXT_EPOCH_INVALID");
  const active=()=>isHostActive()===true&&currentEpoch()===epoch;
  const live=()=>need(active(),"T3_D7_HOST_DISPOSED");
  const now=()=>{const n=clock();need(Number.isSafeInteger(n)&&n>0,"T3_D7_CLOCK_INVALID");return n;};
  live();const selected=contextOf(await access.currentContext());live();
  async function fresh(){live();const c=contextOf(await access.currentContext());live();
    need(eq(c,selected),"T3_D7_SIGNED_CONTEXT_CHANGED");return c;}
  let approval=null,reviewBusy=false,previewBusy=false,preview=null;
  const consumeAtKernel=({method,command,context,operationDigest,preview:original}={})=>{
    const a=approval,p=preview;
    // Only the exact approved native invocation can reach the ORIGINAL
    // signed facade. Its D1 authorization was verified immediately above.
    if(!active()||!a||a.state!=="ARMED"||!p||!hex(operationDigest))return false;
    const op=method==="importCommit"?"COMMIT":method==="importCancel"?"CANCEL":null;
    if(op!==a.intent.operation)return false;
    a.state="DENIED"; // one-shot attempt, never treat mismatch as consumption
    try{
      const allowed=a.expiresAt>now()&&eq(contextOf(context),selected)&&
        original?.workspace_id===selected.workspace_id&&
        original.preview_token===p.preview_token&&original.package_digest===p.package_digest&&
        original.semantic_digest===p.semantic_digest&&original.archiveSha256===p.archiveSha256&&
        original.expiresAt>now()&&command.preview_token===p.preview_token&&
        (op==="CANCEL"?Object.keys(command).length===1:
          Object.keys(command).sort().join(",")==="package_digest,plan,preview_token"&&
          command.package_digest===p.package_digest&&eq(command.plan,a.intent.plan));
      if(allowed)a.state="CONSUMED";
      return allowed;
    }catch{return false;}
  };
  const bound=createSubjectKernelBinding({kernel,access,isHostActive:active,clock,corporateBusinessExchange,
    importEffectPrecondition:consumeAtKernel,personalBackupAuthorization:personalBackupSeal&&selected.kind==='PERSONAL'&&!corporateBusinessExchange});
  const verifyHumanApproval=async(intent,digest)=>{
    const a=approval;
    if(!a||a.state!=="DISPATCHING"||a.digest!==digest)return false;
    a.state="VERIFYING";
    try{
      if(!eq(intent,a.intent)||await approvalDigest(intent)!==digest)return false;
      await fresh();
      if(intent.operation==="SEAL"){
        await bound.getWorkspace(selected.workspace_id);
        if(intent.plan.purpose==='BACKUP')await checkPersonalBackup(intent.plan);
      }
      await fresh();
      if(approval!==a||a.state!=="VERIFYING"||a.expiresAt<=now())return false;
      a.state=intent.operation==="SEAL"?"CONSUMED":"ARMED";
      return true;
    }catch{return false;}
  };
  // Runtime Contract 1.3.0 has no scoped exact-attempt receipt lookup.
  // The transport request cannot bind a durable original operation/approval.
  // Even a matching injected receipt must not be promoted to a recovered ACK.
  // Preserve signed read authority; never invoke a substitute reader or write.
  async function unavailableReceiptReadback(){
    await fresh();await bound.getWorkspace(selected.workspace_id);await fresh();
    return Object.freeze({status:"OUTCOME_UNKNOWN"});
  }
  // Direct composition with the native owner factory, never request input.
  const native=createNativeOwner({contract,resolveExportPlan,resolveLocalRecipient,
    verifyHumanApproval,originalKernel:bound,
    readPersistedImport:unavailableReceiptReadback,isHostActive:active});
  async function current(){await fresh();const b=snapshotNativeBinding(await native.currentRecipient());await fresh();return b;}
  // Both the existing installed Host and native owner must opt in.
  // Never infer a personal backup from recipient count or UI-provided identity.
  const backupEnabled=personalBackupSeal&&selected.kind==='PERSONAL'&&!corporateBusinessExchange&&native.personalBackupSeal===true;
  async function localBackupBinding(p){
    await fresh();
    const local=structuredClone(await resolveLocalRecipient());await fresh();
    const b=snapshotNativeBinding(local?.protectionBinding),actual=await current(),row=p.recipients[0];
    need(local?.binding?.purpose==='EXCHANGE'&&local.binding.subjectId===selected.principal_id&&
      local.binding.scopeId===selected.workspace_id&&hex(local.deviceId)&&sameBinding(actual,b)&&
      p.backupBindingEpoch===b.bindingEpoch&&p.policyEpoch===b.policyEpoch&&p.authorityEpoch===b.authorityEpoch&&
      p.providerSha256===b.providerSha256&&row.recipientId===b.recipientId&&row.keyVersion===b.keyVersion&&row.keySha256===b.keySha256,
      "T3_D7_PERSONAL_BACKUP_KEY_MISMATCH");
    return {deviceId:local.deviceId,binding:b};
  }
  async function checkPersonalBackup(p){
    need(backupEnabled&&p.purpose==='BACKUP'&&p.workspaceId===selected.workspace_id&&p.recipients.length===1,
      "T3_D7_PERSONAL_BACKUP_NOT_READY");
    const prior=await localBackupBinding(p);
    const planDigest=await approvalDigest({operation:"SEAL",plan:p});
    need(await bound.authorizePersonalBackupRelease({workspace_id:p.workspaceId,purpose:"BACKUP",
      archive_sha256:p.archiveSha256,archive_size:p.archiveSize,plan_digest:planDigest})===true,
      "T3_D7_PERSONAL_BACKUP_EXPORT_DENIED");
    const after=await localBackupBinding(p);
    need(prior.deviceId===after.deviceId&&sameBinding(prior.binding,after.binding)&&p.expiresAt>now(),
      "T3_D7_PERSONAL_BACKUP_KEY_MISMATCH");
    await fresh();
  }
  async function validateIntent(operation,intent,digest){
    need(intent?.operation===operation&&hex(digest)&&await approvalDigest(intent)===digest,
      "T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
    await fresh();
    if(operation==="SEAL"){
      const p=snapshotSealPlan(intent.plan,intent.plan,now());
      need(p.workspaceId===selected.workspace_id&&eq(intent,{operation,plan:p}),"T3_D7_PROTECTION_PLAN_MISMATCH");
      const rechecked=snapshotSealPlan(await native.revalidateSeal({plan:p,approvalDigest:digest}),p,now());
      need(eq(rechecked,p),"T3_D7_PROTECTION_PLAN_CHANGED");
      const workspace=await bound.getWorkspace(selected.workspace_id);
      await fresh();
      need(workspace?.workspace_id===selected.workspace_id&&!workspace.deleted_at,"T3_D7_WORKSPACE_UNAVAILABLE");
      if(p.purpose==='BACKUP')await checkPersonalBackup(p);
      return p.expiresAt;
    }
    const p=preview;
    need(p&&p.expiresAt>now()&&p.preview_token===intent.preview_token&&
      p.package_digest===intent.package_digest&&p.semantic_digest===intent.semantic_digest&&
      p.ciphertextSha256===intent.ciphertextSha256&&sameBinding(p.protectionBinding,intent.protectionBinding)&&
      sameBinding(await current(),p.protectionBinding),"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
    const expected={operation,preview_token:p.preview_token,package_digest:p.package_digest,
      semantic_digest:p.semantic_digest,...(operation==="COMMIT"?{plan:intent.plan}:{}),
      protectionBinding:p.protectionBinding,ciphertextSha256:p.ciphertextSha256};
    need(eq(intent,expected)&&preview===p&&
      (operation==="CANCEL"||isD7CommitMode(intent.plan?.mode)&&p.allowedModes.includes(intent.plan.mode)),
      "T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
    await fresh();return p.expiresAt;
  }
  const authorize=operation=>async q=>{
    await fresh();
    if(approval?.state==="APPROVED"&&approval.expiresAt<=now())approval=null;
    need(q?.contextEpoch===epoch&&!reviewBusy&&!previewBusy&&!approval,"T3_D7_NATIVE_REVIEW_BUSY");
    reviewBusy=true;
    try{
      const intent=structuredClone(q.intent),digest=q.approvalDigest;
      const expiresAt=Math.min(await validateIntent(operation,intent,digest),now()+60000);
      // Real independent native Human Review must be supplied by installed
      // product, not a WebView allow flag, LLM, or D3 ACCEPT receipt.
      const ack=await confirmNativeHuman({intent:structuredClone(intent),approvalDigest:digest,
        context:structuredClone(selected),contextEpoch:epoch,expiresAt});
      requireApproval(ack,digest);
      need(ack.contextEpoch===epoch,"T3_D7_SIGNED_CONTEXT_CHANGED");
      await validateIntent(operation,intent,digest);await fresh();
      need(expiresAt>now()&&!approval,"T3_D7_NATIVE_REVIEW_EXPIRED");
      approval={intent,digest,expiresAt,state:"APPROVED"};
      return {status:"CONFIRMED",approvalDigest:digest};
    }finally{reviewBusy=false;}
  };
  async function effect(operation,q){
    const a=approval;
    need(a&&a.state==="APPROVED"&&a.digest===q?.approvalDigest&&a.intent.operation===operation,
      "T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
    const request=structuredClone(q);
    // Claim synchronously, before any await. No competing native write.
    a.state="DISPATCHING";
    let result;
    try{
      await fresh();need(a.expiresAt>now(),"T3_D7_NATIVE_REVIEW_EXPIRED");
      if(operation==="SEAL"){
        const p=a.intent.plan;
        need(request.profile===H&&request.workspaceId===p.workspaceId&&
          request.archiveSha256===p.archiveSha256&&request.archiveSize===p.archiveSize&&request.purpose===p.purpose&&
          eq(request.protectionPlan,p)&&eq(request.recipientIds,p.recipientIds),
          "T3_D7_PROTECTION_PLAN_MISMATCH");
      }else{
        need(request.profile===H&&request.preview_token===a.intent.preview_token&&
          request.recipientId===a.intent.protectionBinding.recipientId&&
          sameBinding(request.protectionBinding,a.intent.protectionBinding)&&
          request.ciphertextSha256===a.intent.ciphertextSha256&&
          (operation==="CANCEL"||request.package_digest===a.intent.package_digest&&eq(request.plan,a.intent.plan)),
          "T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
      }
      result=await native[operation==="SEAL"?"seal":operation==="COMMIT"?"commitInOriginalKernel":"cancelInOriginalKernel"](request);
      await fresh();
      need(a.state==="CONSUMED","T3_D7_NATIVE_OUTCOME_UNKNOWN");
      if(operation==="SEAL"){
        // Encryption completion is not permission to release the ciphertext.
        // Reuse the original signed read, exact plan and context checks after
        // the provider finishes, including the existing human review deadline.
        // This protects the direct native Host route as well as the D7 client.
        await validateIntent(operation,a.intent,a.digest);
        need(a.expiresAt>now(),"T3_D7_NATIVE_REVIEW_EXPIRED");
      }
      return result;
    }catch(e){
      if(operation==="SEAL"&&result?.ciphertext instanceof Uint8Array)result.ciphertext.fill(0);
      throw e;
    }finally{
      if(approval===a)approval=null;
      if(operation!=="SEAL")preview=null;
      if(request.archiveBytes instanceof Uint8Array)request.archiveBytes.fill(0);
    }
  }
  const ageOwner=Object.freeze({protectionProfile:H,maxArchiveBytes:native.maxArchiveBytes,
    ...(backupEnabled?{personalBackupSeal:true}:{}),currentRecipient:current,
    prepareSeal:async q=>{const input=structuredClone(q);await fresh();need(input?.profile===H&&input.workspaceId===selected.workspace_id,"T3_D7_SELECTED_WORKSPACE_MISMATCH");
      if(Object.hasOwn(input,'purpose'))need(backupEnabled&&input.purpose==='BACKUP',"T3_D7_PERSONAL_BACKUP_NOT_READY");
      await bound.getWorkspace(selected.workspace_id);const result=await native.prepareSeal(input);await fresh();
      const p=snapshotSealPlan(result,input,now());
      if(p.purpose==='BACKUP')await checkPersonalBackup(p);
      return p;},
    revalidateSeal:async q=>{const input=structuredClone(q);await fresh();const result=await native.revalidateSeal(input);await fresh();
      if(input.plan?.purpose==='BACKUP'){
        const p=snapshotSealPlan(result,input.plan,now());
        need(eq(p,input.plan),"T3_D7_PROTECTION_PLAN_CHANGED");await checkPersonalBackup(p);return p;
      }
      return result;},
    seal:q=>effect("SEAL",q),
    previewInOriginalKernel:async q=>{
      need(!reviewBusy&&!previewBusy&&!approval&&(!preview||preview.expiresAt<=now()),"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
      previewBusy=true;
      try{
        await fresh();const opened=await native.previewInOriginalKernel(q);await fresh();
        const h=opened?.handle,b=snapshotNativeBinding(opened?.protectionBinding);
        need(opened.status==="KERNEL_PREVIEW_READY"&&opened.verified===true&&
          opened.profile===H&&opened.recipientId===b.recipientId&&sameBinding(q.protectionBinding,b)&&
          hex(opened.archiveSha256)&&hex(opened.ciphertextSha256)&&opened.ciphertextSha256===q.ciphertextSha256&&
          id(h?.preview_token)&&hex(h.package_digest)&&hex(h.semantic_digest)&&
          Date.parse(h.expires_at)>now()&&isD7PreviewModeList(h.allowed_modes),"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
        preview=Object.freeze({preview_token:h.preview_token,package_digest:h.package_digest,
          semantic_digest:h.semantic_digest,archiveSha256:opened.archiveSha256,ciphertextSha256:opened.ciphertextSha256,
          protectionBinding:b,expiresAt:Date.parse(h.expires_at),allowedModes:Object.freeze([...h.allowed_modes])});
        return opened;
      }finally{previewBusy=false;}
    },
    commitInOriginalKernel:q=>effect("COMMIT",q),cancelInOriginalKernel:q=>effect("CANCEL",q),
    readbackInOriginalKernel:async q=>{
      const input=structuredClone(q);
      const prior=await current();
      need(input?.profile===H&&input.recipientId===prior.recipientId&&
        sameBinding(input.protectionBinding,prior)&&id(input.preview_token)&&
        hex(input.package_digest)&&hex(input.semantic_digest)&&hex(input.ciphertextSha256)&&
        (isD7CommitMode(input.mode)||input.mode==="cancel"),"T3_D7_NATIVE_READBACK_REQUEST_INVALID");
      // Enforce the same boundary outside the native adapter, even if that
      // adapter ignores its supplied read-only port and manufactures a reply.
      const result=await unavailableReceiptReadback();
      need(sameBinding(await current(),prior),"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
      return result;
    }
  });
  const owner=Object.freeze({hybridD7Contract:HYBRID_CONTROL_CONTRACT,ageOwner,
    authorizeAgeSeal:authorize("SEAL"),authorizeAgeImportCommit:authorize("COMMIT"),
    authorizeAgeImportCancel:authorize("CANCEL")});
  need(hybridControlCapability(owner),"T3_D7_HYBRID_OWNER_NOT_READY");
  return owner;
}
