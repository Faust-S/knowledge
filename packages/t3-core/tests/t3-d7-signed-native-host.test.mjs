// Actual public Control/D7 and original Ed25519 D1 signed facade.
// Native age/DPAPI, actual human dialog, original Kernel and Store are fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {createServer} from "node:http";
import {MessageChannel} from "node:worker_threads";
import {bindSignedOriginalKernelPort,createIsolatedKernelClient} from "../src/t3/origin-isolated-kernel-transport.mjs";
import {createSubjectKernelBinding} from "../src/t3/subject-access-binding.mjs";
import {createOriginalHybridD7SignedHost} from "../src/t3/d7-signed-native-host.mjs";
import {createOriginalControlHttpHandler} from "../src/t3/original-control-http-handler.mjs";
import {createControlLoopbackOwner,createControlHybridAgeOwner,createControlHybridAgeBinding,hasControlHybridAge} from "../src/t3/control-loopback-owner.mjs";
import {createTrustedAgeExchange} from "../src/t3/age-protected-exchange.mjs";
import {createTemporaryOriginalPersonalAuthority} from "./support/t3-original-personal-authority.mjs";
import {HYBRID_D7_PROFILE as H,approvalDigest,sameBinding} from "../src/t3/d7-protection-binding.mjs";
const hash=b=>createHash("sha256").update(b).digest("hex"),ws="ws:personal",pd="c".repeat(64),sd="d".repeat(64);
const archive=Uint8Array.of(80,75,3,4,1,2,3,4),archiveSha256=hash(archive);
const cipher=new Uint8Array(Buffer.concat([Buffer.from("age-encryption.org/v1\n"+
  Array(2).fill("-> mlkem768x25519 "+"A".repeat(1494)+"\n"+"A".repeat(43)+"\n").join("")+
  "--- "+"A".repeat(43)+"\n"),Buffer.alloc(32)]));
const ciphertextSha256=hash(cipher);
const binding={recipientId:"recipient:B",bindingEpoch:"binding:1",profile:H,keyVersion:"key:1",keySha256:"b".repeat(64),
  policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:"e".repeat(64)};
const rows=[{recipientId:"recipient:A",keyVersion:"key:1",keySha256:"a".repeat(64)},
  {recipientId:binding.recipientId,keyVersion:binding.keyVersion,keySha256:binding.keySha256}];
const expected={profile:H,workspaceId:ws,archiveSha256,archiveSize:archive.length};
const importPlan={mode:"merge",target_workspace:ws,include_workspaces:[ws],conflict:"fail"};
const ack=q=>({status:"CONFIRMED",approvalDigest:q.approvalDigest,contextEpoch:q.contextEpoch});
const uiAck=q=>({status:"CONFIRMED",approvalDigest:q.approvalDigest});
async function fixture(options={}){
  const state={time:Date.now(),epoch:1,active:true,review:ack,selected:{...binding},mode:"NORMAL",plans:new Map(),previews:new Map(),
    receipts:new Map(),nativeSeal:0,nativeCommit:0,nativeCancel:0,kernelCommit:0,kernelCancel:0,reviewCalls:0,reads:0,seq:0,planSeq:0,
    mutatePlan:false,receiptReadbackCalls:0,nativeReadbackCalls:0,operationProofs:0,expireDuringCommit:false};
  const clock=()=>state.time;
  const authority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,now:clock(),clock,
    operations:["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"]});
  const access={...authority.access,
    async authorize(q){const d=await authority.access.authorize(q);if(q.action==="package.import.commit"&&state.expireDuringCommit)state.time+=60001;return d;}};
  const rawKernel={sessionInfo:{contract_version:"1.3.0",runtime_version:"0.3.6"},
    hasOperation:op=>["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"].includes(op),
    async getWorkspace(id){state.reads++;return {workspace_id:id,deleted_at:state.workspaceDeleted?new Date(clock()).toISOString():null};},
    async importPreview(bytes){assert.deepEqual(new Uint8Array(bytes),archive);
      const h={preview_token:"tok:d7:"+(++state.seq),package_digest:pd,semantic_digest:sd,
        expires_at:new Date(clock()+120000).toISOString(),allowed_modes:["full","selective","new-workspace","merge","cancel"],
        preview:{manifest:{workspaces:[ws]},package_digest:pd,workspaces:[{workspace_id:ws}],objects:[],conflicts:[]}};
      state.previews.set(h.preview_token,h);return structuredClone(h);},
    async importCommit(q){state.kernelCommit++;assert.ok(state.previews.has(q.preview_token));state.previews.delete(q.preview_token);
      return {format:"iwxa.import.receipt",format_version:"1.0",import_id:"import:"+state.kernelCommit,package_digest:pd,semantic_digest:sd,
        mode:q.plan.mode,workspace_id_map:{[ws]:ws},applied:{workspaces:1},skipped_conflicts:[]};},
    async importCancel(token){state.kernelCancel++;assert.ok(state.previews.delete(token));return true;}
  };
  const evidence=q=>({profile:H,protectionBinding:{...state.selected},ciphertextSha256:q.ciphertextSha256});
  const readPersistedImport=async q=>{
    state.receiptReadbackCalls++;const r=state.receipts.get(q.preview_token);if(!r)return {status:"OUTCOME_UNKNOWN"};
    return {...structuredClone(r),status:"OWNER_READBACK_CONFIRMED",readbackVerified:true,
      preview_token:q.preview_token,recipientId:state.selected.recipientId};
  };
  const createNativeOwner=({contract,verifyHumanApproval,originalKernel,readPersistedImport,isHostActive})=>{
    assert.equal(contract.HYBRID_D7_PROFILE,H);
    const imported=new Map();
    return {
      protectionProfile:H,maxArchiveBytes:32*1024*1024,
      async currentRecipient(){return {...state.selected};},
      async prepareSeal(q){assert.deepEqual(q,expected);const plan={...expected,format:"age-encryption.org/v1",status:"READY",
        planRef:"plan:"+(++state.planSeq),sourceExportRef:"export:1",sourceRevisionRef:"revision:1",
        policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:binding.providerSha256,
        expiresAt:clock()+120000,recipients:structuredClone(rows),recipientIds:rows.map(r=>r.recipientId)};
        state.plans.set(plan.planRef,plan);return structuredClone(plan);},
      async revalidateSeal(q){const p=structuredClone(state.plans.get(q.plan.planRef));assert.ok(p);
        return state.mutatePlan?{...p,sourceRevisionRef:"revision:changed"}:p;},
      async seal(q){const intent={operation:"SEAL",plan:q.protectionPlan};
        assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
        assert.equal(await verifyHumanApproval(intent,q.approvalDigest),false);
        assert.deepEqual(new Uint8Array(q.archiveBytes),archive);state.nativeSeal++;
        if(state.mode==="SEAL_REVOKED")authority.revoke();
        if(state.mode==="SEAL_REVIEW_EXPIRED")state.time+=60001;
        if(state.mode==="SEAL_WORKSPACE_DELETED")state.workspaceDeleted=true;
        if(state.mode==="SEAL_PLAN_CHANGED")state.mutatePlan=true;
        state.lastSealedCiphertext=cipher.slice();
        return {format:"age-encryption.org/v1",profile:H,planRef:q.protectionPlan.planRef,approvalDigest:q.approvalDigest,
          archiveSha256,recipientIds:q.recipientIds,ciphertext:state.lastSealedCiphertext,ciphertextSha256:ciphertextSha256};},
      async previewInOriginalKernel(q){assert.deepEqual(new Uint8Array(q.ciphertext),cipher);
        assert.ok(sameBinding(q.protectionBinding,state.selected));const h=await originalKernel.importPreview(archive);
        imported.set(h.preview_token,h);
        return {status:"KERNEL_PREVIEW_READY",verified:true,profile:H,recipientId:state.selected.recipientId,
          archiveSha256:state.mode==="WRONG_ARCHIVE_EVIDENCE"?"0".repeat(64):archiveSha256,
          ...evidence(q),handle:h};},
      async commitInOriginalKernel(q){
        state.nativeCommit++;const h=imported.get(q.preview_token);assert.ok(h);
        const intent={operation:"COMMIT",preview_token:q.preview_token,package_digest:h.package_digest,semantic_digest:h.semantic_digest,
          plan:q.plan,protectionBinding:q.protectionBinding,ciphertextSha256:q.ciphertextSha256};
        if(state.mode!=="SKIP_VERIFY"){
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
          assert.equal(await verifyHumanApproval(intent,q.approvalDigest),false);
        }
        if(state.mode==="REVOKE_AFTER_VERIFY")authority.revoke();
        if(state.mode==="EPOCH_AFTER_VERIFY")state.epoch++;
        if(state.mode==="FORGED_RECEIPT")return {...evidence(q),approvalDigest:q.approvalDigest,
          receipt:{format:"iwxa.import.receipt",import_id:"import:forged",package_digest:pd,semantic_digest:sd,mode:q.plan.mode}};
        const plan=state.mode==="MUTATE_PLAN"?{...q.plan,conflict:"overwrite"}:q.plan;
        const receipt=await originalKernel.importCommit({preview_token:q.preview_token,package_digest:q.package_digest,plan});
        const result={...evidence(q),approvalDigest:q.approvalDigest,receipt};
        state.receipts.set(q.preview_token,result);
        if(state.mode==="LOST_ACK")throw Error("SYNTHETIC_LOST_ACK");
        return result;
      },
      async cancelInOriginalKernel(q){state.nativeCancel++;const h=imported.get(q.preview_token);assert.ok(h);
        const intent={operation:"CANCEL",preview_token:q.preview_token,package_digest:h.package_digest,
          semantic_digest:h.semantic_digest,protectionBinding:q.protectionBinding,ciphertextSha256:q.ciphertextSha256};
        assert.equal(await verifyHumanApproval(intent,q.approvalDigest),true);
        const cancelled=await originalKernel.importCancel(q.preview_token);
        return {...evidence(q),approvalDigest:q.approvalDigest,cancelled};},
      async readbackInOriginalKernel(q){
        state.nativeReadbackCalls++;
        if(state.mode==="FORGED_READBACK"){
          const r=state.receipts.get(q.preview_token);
          return {...structuredClone(r),status:"OWNER_READBACK_CONFIRMED",readbackVerified:true,
            preview_token:q.preview_token,recipientId:state.selected.recipientId};
        }
        return readPersistedImport(q);
      }
    };
  };
  const reopen=()=>createOriginalHybridD7SignedHost({kernel:rawKernel,access,createNativeOwner,
    resolveExportPlan:async()=>{throw Error("FIXTURE_RESOLVER_NOT_USED");},
    resolveLocalRecipient:async()=>{throw Error("FIXTURE_CUSTODY_NOT_USED");},readPersistedImport,
    confirmNativeHuman:async q=>{state.reviewCalls++;assert.equal(q.context.workspace_id,ws);
      assert.equal(q.context.actor_id,"person:local");assert.equal(q.context.grant_id,"grant:personal");
      assert.equal(await approvalDigest(q.intent),q.approvalDigest);return state.review(q);},
    currentEpoch:()=>state.epoch,isHostActive:()=>state.active,clock,...options});
  const owner=await reopen(),port=owner.ageOwner;
  const prepare=async()=>{const p=await port.prepareSeal(expected);const intent={operation:"SEAL",plan:p};
    const digest=await approvalDigest(intent);return {review:{contextEpoch:state.epoch,intent,approvalDigest:digest},
      effect:{...expected,archiveBytes:archive,protectionPlan:p,recipientIds:p.recipientIds,approvalDigest:digest}};};
  const preview=()=>port.previewInOriginalKernel({profile:H,recipientId:binding.recipientId,
    protectionBinding:{...binding},ciphertextSha256,ciphertext:cipher.slice()});
  const decision=async(h,operation="COMMIT",plan=importPlan)=>{
    const intent={operation,preview_token:h.preview_token,package_digest:h.package_digest,semantic_digest:h.semantic_digest,
      ...(operation==="COMMIT"?{plan:structuredClone(plan)}:{}),protectionBinding:{...binding},ciphertextSha256};
    const digest=await approvalDigest(intent);
    return {review:{contextEpoch:state.epoch,intent,approvalDigest:digest},
      effect:{profile:H,recipientId:binding.recipientId,protectionBinding:{...binding},ciphertextSha256,
        preview_token:h.preview_token,approvalDigest:digest,...(operation==="COMMIT"?{package_digest:pd,plan:structuredClone(plan)}:{})}};
  };
  return {owner,port,state,authority,access,rawKernel,prepare,preview,decision,reopen};
}
test("complete public Control D7 and original signed Host facade review composition",{timeout:30000},async t=>{
  const f=await fixture(),token=randomBytes(32).toString("base64url"),listeners=new Set();
  let handler;
  const server=createServer((req,res)=>void handler(req,res));
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const origin="http://127.0.0.1:"+server.address().port;
  handler=createOriginalControlHttpHandler({origin,token,uiOrigin:"http://127.0.0.1:"+(server.address().port+1),
    serviceId:"iwxa.workspace.integration",currentEpoch:()=>f.state.epoch,
    subscribeInvalidation:listener=>{listeners.add(listener);return ()=>listeners.delete(listener);},
    ownerFor:()=>null,nativeD7PortFor:async()=>f.owner});
  const client=createControlLoopbackOwner({origin,token,fetchImpl:(url,q={})=>fetch(url,{...q,headers:{...q.headers,Origin:origin}})});
  const stop=client.subscribeSignedAccessInvalidation(()=>{});
  t.after(async()=>{stop();server.closeAllConnections();await new Promise(r=>server.close(r));});
  const request=(verb,payload)=>client.nativeD7Request(verb,payload);
  const ageOwner=createControlHybridAgeOwner({request,availability:await request("available",{})});
  const makeD7=()=>createTrustedAgeExchange({kernel:f.rawKernel,accessForRead:async()=>f.authority.access,
    ageOwner,protectionProfile:H,confirmRecipients:async q=>uiAck(q),confirmImport:async q=>uiAck(q),isHostActive:()=>true});
  const d7=makeD7(),sealed=await d7.seal({workspace_id:ws,archiveBytes:archive});
  assert.equal(sealed.ciphertextSha256,ciphertextSha256);
  const p=await d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  assert.deepEqual(p.handle.allowed_modes,["full","selective","new-workspace","merge","cancel"]);
  const cancelPlan={...importPlan,mode:"cancel"};
  await assert.rejects(d7.commitInOriginalKernel({preview_token:p.handle.preview_token,package_digest:pd,plan:cancelPlan}),
    {code:"T3_D7_NATIVE_PREVIEW_BINDING_INVALID"});
  const malformed=await f.decision(p.handle,"COMMIT",cancelPlan);
  // The browser transport uses a namespaced verb and conservatively reports
  // UNKNOWN for any denied dispatched write. Check that the server neither
  // reviews nor executes the disguised cancel, and still admits valid commit.
  await assert.rejects(request("age.commitImport",malformed.effect),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
  assert.equal(f.state.kernelCommit,0);assert.equal(f.state.kernelCancel,0);
  assert.equal(f.state.reviewCalls,1);
  const receipt=await d7.commitInOriginalKernel({preview_token:p.handle.preview_token,package_digest:pd,plan:importPlan});
  assert.equal(receipt.package_digest,pd);assert.equal(f.state.kernelCommit,1);
  const fresh=makeD7(),seen=await fresh.readbackInOriginalKernel({preview_token:p.handle.preview_token,
    package_digest:pd,semantic_digest:sd,mode:"merge",ciphertextSha256});
  assert.deepEqual(seen,{status:"OUTCOME_UNKNOWN"});
  assert.equal(f.state.kernelCommit,1);assert.equal(f.state.receiptReadbackCalls,0);
  assert.equal(f.state.nativeReadbackCalls,0);
  assert.deepEqual(await fresh.readbackInOriginalKernel({preview_token:p.handle.preview_token,
    package_digest:pd,semantic_digest:sd,mode:"cancel",ciphertextSha256}),{status:"OUTCOME_UNKNOWN"});
  assert.equal(f.state.reviewCalls,2);assert.ok(f.authority.proofCount>=4);
  console.log(JSON.stringify({scope:"ORIGINAL_SIGNED_HOST_CONTROL_D7_SYNTHETIC_NATIVE",signedProofs:f.authority.proofCount,
    nativeSeal:f.state.nativeSeal,originalFixtureKernelCommit:f.state.kernelCommit,nativeReview:f.state.reviewCalls,
    receiptReadback:f.state.receiptReadbackCalls,actualAge:"NOT_RUN",actualPrivateOwner:"NOT_RUN",
    actualKernelStore:"NOT_RUN",actualHumanDialog:"SIMULATED"}));
});
test("native seal requires independent typed human approval, exact current plan and one-use verification",async()=>{
  const f=await fixture(),q=await f.prepare();
  await assert.rejects(f.port.seal(q.effect),{code:"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED"});
  f.state.review=()=>true;await assert.rejects(f.owner.authorizeAgeSeal(q.review));
  f.state.review=r=>({...ack(r),contextEpoch:2});await assert.rejects(f.owner.authorizeAgeSeal(q.review));
  f.state.review=r=>{f.state.mutatePlan=true;return ack(r);};
  await assert.rejects(f.owner.authorizeAgeSeal(q.review),{code:"T3_D7_PROTECTION_PLAN_CHANGED"});f.state.mutatePlan=false;
  f.state.review=ack;await f.owner.authorizeAgeSeal(q.review);
  const r=await f.port.seal(q.effect);assert.equal(r.profile,H);assert.equal(f.state.nativeSeal,1);
  await assert.rejects(f.port.seal(q.effect),{code:"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED"});assert.equal(f.state.nativeSeal,1);
});
test("unissued token and changed local key rejected before human review or native effect",async()=>{
  const f=await fixture(),p=await f.preview(),q=await f.decision(p.handle);
  const bad={...q.review.intent,preview_token:"tok:foreign"};
  await assert.rejects(f.owner.authorizeAgeImportCommit({...q.review,intent:bad,approvalDigest:await approvalDigest(bad)}),
    {code:"T3_D7_NATIVE_PREVIEW_BINDING_INVALID"});
  f.state.selected.keyVersion="key:changed";
  await assert.rejects(f.owner.authorizeAgeImportCommit(q.review),{code:"T3_D7_NATIVE_PREVIEW_BINDING_INVALID"});
  assert.equal(f.state.reviewCalls,0);assert.equal(f.state.kernelCommit,0);
});
for(const [mode,code] of [
  ["SKIP_VERIFY","T3_D7_ORIGINAL_IMPORT_PRECONDITION_DENIED"],
  ["MUTATE_PLAN","T3_D7_ORIGINAL_IMPORT_PRECONDITION_DENIED"],
  ["WRONG_ARCHIVE_EVIDENCE","T3_D7_ORIGINAL_IMPORT_PRECONDITION_DENIED"],
  ["FORGED_RECEIPT","T3_D7_NATIVE_OUTCOME_UNKNOWN"],
  ["REVOKE_AFTER_VERIFY","T3_ACCESS_NOT_PERMITTED"],
  ["EPOCH_AFTER_VERIFY","T3_HOST_DISPOSED"]
]){
  test("original final signed import denies "+mode,async()=>{
    const f=await fixture();f.state.mode=mode;const p=await f.preview(),q=await f.decision(p.handle);
    await f.owner.authorizeAgeImportCommit(q.review);
    await assert.rejects(f.port.commitInOriginalKernel(q.effect),{code});
    assert.equal(f.state.kernelCommit,0);
    await assert.rejects(f.port.commitInOriginalKernel(q.effect));assert.equal(f.state.kernelCommit,0);
  });
}
test("expiry during original signed JIT cannot write",async()=>{
  const f=await fixture(),p=await f.preview(),q=await f.decision(p.handle);
  await f.owner.authorizeAgeImportCommit(q.review);f.state.expireDuringCommit=true;
  await assert.rejects(f.port.commitInOriginalKernel(q.effect));assert.equal(f.state.kernelCommit,0);
});
test("separate signed cancellation is one-use, never a commit",async()=>{
  const f=await fixture(),p=await f.preview(),q=await f.decision(p.handle,"CANCEL");
  await f.owner.authorizeAgeImportCancel(q.review);
  const r=await f.port.cancelInOriginalKernel(q.effect);assert.equal(r.cancelled,true);assert.equal(f.state.kernelCancel,1);
  assert.equal(f.state.kernelCommit,0);
  await assert.rejects(f.port.cancelInOriginalKernel(q.effect));assert.equal(f.state.kernelCancel,1);
  assert.ok(f.authority.proofCount>=2);
});
test("parallel native dispatch consumes one exact approval",async()=>{
  const f=await fixture(),p=await f.preview(),q=await f.decision(p.handle);
  await f.owner.authorizeAgeImportCommit(q.review);
  const r=await Promise.allSettled([f.port.commitInOriginalKernel(q.effect),f.port.commitInOriginalKernel(q.effect)]);
  assert.equal(r.filter(x=>x.status==="fulfilled").length,1);assert.equal(f.state.kernelCommit,1);
});
test("lost ACK never repeats signed original write, readback remains separately signed",async()=>{
  const f=await fixture(),p=await f.preview(),q=await f.decision(p.handle);
  await f.owner.authorizeAgeImportCommit(q.review);f.state.mode="LOST_ACK";
  await assert.rejects(f.port.commitInOriginalKernel(q.effect),/SYNTHETIC_LOST_ACK/);
  assert.equal(f.state.kernelCommit,1);
  await assert.rejects(f.port.commitInOriginalKernel(q.effect));assert.equal(f.state.kernelCommit,1);
  const input={profile:H,recipientId:binding.recipientId,protectionBinding:{...binding},ciphertextSha256,
    preview_token:p.handle.preview_token,package_digest:pd,semantic_digest:sd,mode:"merge"};
  const r=await f.port.readbackInOriginalKernel(input);
  assert.deepEqual(r,{status:"OUTCOME_UNKNOWN"});assert.equal(f.state.kernelCommit,1);
  const reopened=await f.reopen();
  assert.deepEqual(await reopened.ageOwner.readbackInOriginalKernel(input),{status:"OUTCOME_UNKNOWN"});
  await assert.rejects(reopened.ageOwner.commitInOriginalKernel(q.effect));
  assert.equal(f.state.kernelCommit,1);
  f.authority.revoke();await assert.rejects(reopened.ageOwner.readbackInOriginalKernel(input),{code:"T3_ACCESS_NOT_PERMITTED"});
  assert.equal(f.state.receiptReadbackCalls,0);assert.equal(f.state.nativeReadbackCalls,0);
});

test("unqualified original contract cannot promote a matching or forged native receipt",async()=>{
  const f=await fixture(),p=await f.preview(),q=await f.decision(p.handle);
  await f.owner.authorizeAgeImportCommit(q.review);
  const committed=await f.port.commitInOriginalKernel(q.effect);
  assert.equal(committed.receipt.import_id,"import:1");
  f.state.mode="FORGED_READBACK";
  const input={profile:H,recipientId:binding.recipientId,protectionBinding:{...binding},ciphertextSha256,
    preview_token:p.handle.preview_token,package_digest:pd,semantic_digest:sd,mode:"merge"};
  for(const token of [input.preview_token,"tok:different-attempt"]){
    f.state.receipts.set(token,committed);
    assert.deepEqual(await f.port.readbackInOriginalKernel({...input,preview_token:token}),{status:"OUTCOME_UNKNOWN"});
  }
  assert.equal(f.state.kernelCommit,1);
  assert.equal(f.state.nativeReadbackCalls,0);
  assert.equal(f.state.receiptReadbackCalls,0);
});
test("unqualified readback denies changed recipient and malformed request without disclosing a receipt",async()=>{
  const f=await fixture(),p=await f.preview();
  const input={profile:H,recipientId:binding.recipientId,protectionBinding:{...binding},ciphertextSha256,
    preview_token:p.handle.preview_token,package_digest:pd,semantic_digest:sd,mode:"merge"};
  await assert.rejects(f.port.readbackInOriginalKernel({...input,package_digest:"not-a-digest"}),
    {code:"T3_D7_NATIVE_READBACK_REQUEST_INVALID"});
  f.state.selected.keyVersion="key:changed";
  await assert.rejects(f.port.readbackInOriginalKernel(input),{code:"T3_D7_NATIVE_READBACK_REQUEST_INVALID"});
  assert.equal(f.state.kernelCommit,0);assert.equal(f.state.nativeReadbackCalls,0);
});
test("unqualified cancellation readback is unknown and never performs a cancellation",async()=>{
  const f=await fixture(),p=await f.preview();
  const input={profile:H,recipientId:binding.recipientId,protectionBinding:{...binding},ciphertextSha256,
    preview_token:p.handle.preview_token,package_digest:pd,semantic_digest:sd,mode:"cancel"};
  assert.deepEqual(await f.port.readbackInOriginalKernel(input),{status:"OUTCOME_UNKNOWN"});
  assert.equal(f.state.kernelCancel,0);assert.equal(f.state.kernelCommit,0);
  assert.equal(f.state.nativeReadbackCalls,0);
});

test("original cancel advertised as a preview mode never authorizes a signed commit plan",async()=>{
  const f=await fixture(),p=await f.preview();
  assert.ok(p.handle.allowed_modes.includes("cancel"));
  const q=await f.decision(p.handle,"COMMIT",{...importPlan,mode:"cancel"});
  await assert.rejects(f.owner.authorizeAgeImportCommit(q.review),{code:"T3_D7_NATIVE_PREVIEW_BINDING_INVALID"});
  assert.equal(f.state.reviewCalls,0);assert.equal(f.state.kernelCommit,0);assert.equal(f.state.kernelCancel,0);
  const cancellation=await f.decision(p.handle,"CANCEL");
  await f.owner.authorizeAgeImportCancel(cancellation.review);
  assert.equal((await f.port.cancelInOriginalKernel(cancellation.effect)).cancelled,true);
  assert.equal(f.state.kernelCancel,1);assert.equal(f.state.kernelCommit,0);
});


// Target the direct native Host, not the outer D7 client's already existing
// post-seal read. Actual original Ed25519 grants/status/proofs; synthetic
// provider and Kernel facade. Baseline observation is explicit and test-only.
for(const [mode,code] of [
  ["SEAL_REVOKED","T3_ACCESS_NOT_PERMITTED"],
  ["SEAL_REVIEW_EXPIRED","T3_D7_NATIVE_REVIEW_EXPIRED"],
  ["SEAL_WORKSPACE_DELETED","T3_D7_WORKSPACE_UNAVAILABLE"],
  ["SEAL_PLAN_CHANGED","T3_D7_PROTECTION_PLAN_CHANGED"]
]){
  test("native seal final release "+mode,async()=>{
    const f=await fixture(),q=await f.prepare();
    await f.owner.authorizeAgeSeal(q.review);
    const context=await f.access.currentContext(),proofs=f.authority.proofCount;
    f.state.mode=mode;
    const baseline=process.env.IWXA_D7_OBSERVE_UNCORRECTED_RELEASE==="1";
    if(baseline){
      const r=await f.port.seal(q.effect);
      assert.deepEqual(r.ciphertext,cipher);
      assert.equal(r.ciphertextSha256,ciphertextSha256);
      console.log("D7_NATIVE_RELEASE_BASELINE_EXPOSED "+mode);
    }else{
      await assert.rejects(f.port.seal(q.effect),{code});
      assert.ok(f.state.lastSealedCiphertext instanceof Uint8Array);
      assert.ok(f.state.lastSealedCiphertext.every(v=>v===0));
      console.log("D7_NATIVE_RELEASE_CORRECTED_DENIED "+mode);
    }
    assert.deepEqual(await f.access.currentContext(),context);
    assert.ok(f.authority.proofCount>proofs);
    assert.equal(f.state.nativeSeal,1);
    await assert.rejects(f.port.seal(q.effect),{code:"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED"});
    assert.equal(f.state.nativeSeal,1);
    assert.equal(f.state.kernelCommit,0);
    if(mode==="SEAL_REVOKED"){
      // The selected context remains identical but actual signed D1 refuses.
      await assert.rejects(f.prepare(),{code:"T3_ACCESS_NOT_PERMITTED"});
    }
  });
}
test("native seal final release unchanged authority and plan",async()=>{
  const f=await fixture(),q=await f.prepare();
  await f.owner.authorizeAgeSeal(q.review);
  const r=await f.port.seal(q.effect);
  assert.deepEqual(r.ciphertext,cipher);
  assert.equal(r.ciphertextSha256,ciphertextSha256);
  assert.equal(f.state.nativeSeal,1);
  await assert.rejects(f.port.seal(q.effect),{code:"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED"});
  assert.equal(f.state.nativeSeal,1);
  console.log("D7_NATIVE_RELEASE_UNCHANGED_PERMITTED");
});

test("isolated application hybrid binding requires separate original native review and signed Kernel",{timeout:30000},async t=>{
  const f=await fixture(),token=randomBytes(32).toString("base64url"),listeners=new Set();
  let handler;
  const server=createServer((req,res)=>void handler(req,res));
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const port=server.address().port,origin="http://127.0.0.1:"+port;
  handler=createOriginalControlHttpHandler({origin,token,uiOrigin:"http://127.0.0.1:"+(port===65535?port-1:port+1),
    serviceId:"iwxa.workspace.integration",currentEpoch:()=>f.state.epoch,
    subscribeInvalidation:listener=>{listeners.add(listener);return ()=>listeners.delete(listener);},
    ownerFor:()=>null,nativeD7PortFor:async()=>f.owner});
  const control=createControlLoopbackOwner({origin,token,fetchImpl:(url,q={})=>fetch(url,{...q,headers:{...q.headers,Origin:origin}})});
  const stop=control.subscribeSignedAccessInvalidation(()=>{});
  const signed=createSubjectKernelBinding({kernel:f.rawKernel,access:f.access,clock:()=>f.state.time});
  const ch=new MessageChannel();
  const receiver=bindSignedOriginalKernelPort({port:ch.port1,isActive:()=>f.state.active,
    createSignedFacade:()=>signed,selectedWorkspaceContext:async()=>f.access.currentContext(),
    nativeD7Request:(verb,payload)=>control.nativeD7Request(verb,payload)});
  const realm=createIsolatedKernelClient({port:ch.port2});
  t.after(async()=>{realm.close();receiver.close();stop();server.closeAllConnections();await new Promise(r=>server.close(r));});
  const request=(verb,payload)=>realm.invoke("nativeD7Request",verb,payload);
  const availability=await request("available",{});
  assert.equal(hasControlHybridAge(availability),true);
  assert.equal(hasControlHybridAge({...availability,ageOpen:true}),false);
  assert.equal(hasControlHybridAge({...availability,hybridAge:null}),false);
  assert.equal(hasControlHybridAge({...availability,hybridAge:{...availability.hybridAge,readback:false}}),false);
  let submit=false;const requests=[];
  const hybrid=createControlHybridAgeBinding({request,availability,
    trustedSelectedWorkspace:()=>realm.invoke("selectedWorkspaceContext","getWorkspace"),
    confirmRequest:async q=>{const {approvalDigest:d,...intent}=q;assert.equal(await approvalDigest(intent),d);
      requests.push(q.operation);return submit;}});
  const kernel={hasOperation:op=>op==="t1.getWorkspace",getWorkspace:id=>realm.invoke("getWorkspace",id)};
  const d7=createTrustedAgeExchange({kernel,...hybrid,isHostActive:()=>true});
  const seal=()=>d7.seal({workspace_id:ws,archiveBytes:archive});
  await assert.rejects(seal(),{code:"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED"});
  assert.equal(f.state.reviewCalls,0);assert.equal(f.state.nativeSeal,0);
  submit=true;f.state.review=q=>({status:"DENIED",approvalDigest:q.approvalDigest,contextEpoch:q.contextEpoch});
  await assert.rejects(seal());
  assert.equal(f.state.reviewCalls,1);assert.equal(f.state.nativeSeal,0);
  f.state.review=ack;
  const sealed=await seal();assert.equal(sealed.ciphertextSha256,ciphertextSha256);
  assert.equal(f.state.nativeSeal,1);assert.equal(f.state.reviewCalls,2);
  const cancelled=await d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  assert.equal(await d7.cancelInOriginalKernel({preview_token:cancelled.handle.preview_token}),true);
  assert.equal(f.state.kernelCancel,1);assert.equal(f.state.kernelCommit,0);
  const p=await d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});
  const receipt=await d7.commitInOriginalKernel({preview_token:p.handle.preview_token,package_digest:pd,plan:importPlan});
  assert.equal(receipt.package_digest,pd);assert.equal(f.state.kernelCommit,1);
  assert.equal(f.state.reviewCalls,4);
  assert.deepEqual(requests,["SEAL","SEAL","SEAL","CANCEL","COMMIT"]);
  await assert.rejects(request("age.open",{profile:H,ciphertext:sealed.ciphertext}),{code:"T3_D7_NATIVE_PLAINTEXT_PRIVATE"});
  assert.ok(f.authority.proofCount>0);
  console.log("D7_ISOLATED_COMPOSITION "+JSON.stringify({scope:"PUBLIC_SIGNED_ORIGINAL_CONTROL_MESSAGEPORT_SYNTHETIC_OWNER",nativeReview:f.state.reviewCalls,
    preliminaryRequests:requests.length,nativeSeal:f.state.nativeSeal,originalFixtureCommit:f.state.kernelCommit,
    originalFixtureCancel:f.state.kernelCancel,actualPrivateOwner:false,actualHumanReview:false,actualWindows:false}));
});
