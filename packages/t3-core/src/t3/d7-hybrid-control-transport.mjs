// Candidate extension of the existing native D7 Control route.
// No new HTTP endpoint, IAM, cryptography, Kernel, Store, or durable journal.
// The native Host must explicitly opt in AND implement the exact trusted review
// contract. A request digest or a browser-supplied boolean is NOT authorization.
import {createHash} from "node:crypto";
import {setImmediate as yieldControl} from "node:timers/promises";
import {HYBRID_D7_PROFILE as H,d7Require as need,snapshotNativeBinding,snapshotSealPlan,
  approvalDigest,requireApproval,sameBinding,requireHybridCarrier,isD7CommitMode,isD7PreviewModeList} from "./d7-protection-binding.mjs";
export const HYBRID_CONTROL_CONTRACT="IWXA_D7_HYBRID_CONTROL/1";
const MAX=32*1024*1024,SEALED=33*1024*1024;
const REF=/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/,HEX=/^[a-f0-9]{64}$/;
const ref=v=>typeof v==="string"&&REF.test(v),hex=v=>typeof v==="string"&&HEX.test(v);
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&
  (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const fail=code=>need(false,code);
const sha=v=>createHash("sha256").update(v).digest("hex");
const sameIds=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const fields=(v,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(v??{},k)).map(k=>[k,v[k]]));
const receiptFields=["import_id","format","format_version","package_digest","semantic_digest","mode",
  "conflict_policy","committed_at","applied","skipped_conflicts","workspace_id_map",
  "excluded_by_permission","cancelled"];
const handleFields=["preview_token","package_digest","semantic_digest","expires_at","allowed_modes","preview"];
const methodNames=["currentRecipient","prepareSeal","revalidateSeal","seal","previewInOriginalKernel",
  "commitInOriginalKernel","cancelInOriginalKernel","readbackInOriginalKernel"];
const reviewNames=["authorizeAgeSeal","authorizeAgeImportCommit","authorizeAgeImportCancel"];
export function hybridControlCapability(owner){
  const age=owner?.ageOwner,limit=age?.maxArchiveBytes;
  if(owner?.hybridD7Contract!==HYBRID_CONTROL_CONTRACT||age?.protectionProfile!==H||
    !methodNames.every(k=>typeof age[k]==="function")||!reviewNames.every(k=>typeof owner[k]==="function")||
    !Number.isSafeInteger(limit)||limit<1||limit>MAX)return null;
  return Object.freeze({contract:HYBRID_CONTROL_CONTRACT,profile:H,seal:true,import:true,readback:true,maxArchiveBytes:limit});
}
function exact(v,keys){
  need(object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),
    "T3_D7_HYBRID_REQUEST_INVALID");
}
function bytes(encoded,limit){
  need(typeof encoded==="string"&&encoded.length>0&&encoded.length<=Math.ceil(limit/3)*4+4&&
    /^[A-Za-z0-9_-]+$/.test(encoded),"T3_D7_NATIVE_BYTES_INVALID");
  const result=Buffer.from(encoded,"base64url");
  if(!result.length||result.length>limit||result.toString("base64url")!==encoded){
    result.fill(0);fail("T3_D7_NATIVE_BYTES_INVALID");
  }
  return result;
}
// Bound the synchronous work for a large incoming ciphertext. The strict
// unpadded base64url language is equivalent to the original round trip:
// valid alphabet, length modulo four, and zero unused bits in the final sextet.
const PREVIEW_CHUNK=256*1024;
const B64URL="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function decodedLength(encoded,limit){
  need(typeof encoded==="string"&&encoded.length>0&&encoded.length<=Math.ceil(limit/3)*4+4,
    "T3_D7_NATIVE_BYTES_INVALID");
  const r=encoded.length%4,last=B64URL.indexOf(encoded[encoded.length-1]),length=Math.floor(encoded.length*3/4);
  need(r!==1&&last>=0&&(r!==2||(last&15)===0)&&(r!==3||(last&3)===0)&&length>0&&length<=limit,
    "T3_D7_NATIVE_BYTES_INVALID");
  return length;
}
async function boundedBytes(encoded,limit){
  const length=decodedLength(encoded,limit),raw=Buffer.alloc(length),hash=createHash("sha256");
  try{
    let offset=0;
    for(let start=0;start<encoded.length;start+=PREVIEW_CHUNK){
      const part=encoded.slice(start,start+PREVIEW_CHUNK),n=Math.floor(part.length*3/4);
      need(!/[^A-Za-z0-9_-]/.test(part)&&raw.write(part,offset,n,"base64url")===n,
        "T3_D7_NATIVE_BYTES_INVALID");
      hash.update(raw.subarray(offset,offset+n));offset+=n;
      if(start+PREVIEW_CHUNK<encoded.length)await yieldControl();
    }
    need(offset===length,"T3_D7_NATIVE_BYTES_INVALID");
    return {raw,digest:hash.digest("hex")};
  }catch(e){raw.fill(0);throw e;}
}
// Keep chunk boundaries divisible by three: only the final chunk can have
// unused base64url bits. The string remains private until the final live gate.
async function boundedCiphertext(raw){
  const step=PREVIEW_CHUNK/4*3,hash=createHash("sha256"),parts=[];
  for(let start=0;start<raw.length;start+=step){
    const part=raw.subarray(start,start+step);
    hash.update(part);parts.push(part.toString("base64url"));
    if(start+step<raw.length)await yieldControl();
  }
  return {digest:hash.digest("hex"),encoded:parts.join("")};
}
function exportInput(p,max){
  need(p?.profile===H&&ref(p.workspaceId)&&hex(p.archiveSha256)&&
    Number.isSafeInteger(p.archiveSize)&&p.archiveSize>0&&p.archiveSize<=max,
    "T3_D7_NATIVE_EXPORT_REQUEST_INVALID");
  return Object.freeze({profile:H,workspaceId:p.workspaceId,archiveSha256:p.archiveSha256,archiveSize:p.archiveSize});
}
function binding(v){
  const b=snapshotNativeBinding(v);exact(v,Object.keys(b));return b;
}
function exactSealPlan(raw,expected){
  const plan=snapshotSealPlan(raw,expected);
  exact(raw,Object.keys(plan));
  for(const r of raw.recipients)exact(r,["recipientId","keyVersion","keySha256"]);
  return plan;
}
async function planAndDigest(raw,expected,digest){
  const plan=exactSealPlan(raw,expected);
  need(hex(digest)&&await approvalDigest({operation:"SEAL",plan})===digest,
    "T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
  return plan;
}
function matchingReceipt(receipt,pd,sd,mode){
  need(receipt?.format==="iwxa.import.receipt"&&ref(receipt.import_id)&&
    receipt.package_digest===pd&&receipt.semantic_digest===sd&&receipt.mode===mode&&
    receipt.cancelled!==true&&object(receipt.applied),"T3_D7_NATIVE_KERNEL_READBACK_INVALID");
  return fields(receipt,receiptFields);
}
// Lifetime guards belong to THIS existing Control handler. They are not
// persistent replay protection; the original Host/Kernel owns durable effects.
export function createHybridD7ControlTransport(){
  const claims=new Map(),prepared=new Map(),usedPreviews=new Set(),usedSeals=new Set(),inFlight=new Set();
  let previewBusy=false,sealBytesReserved=0;
  // Candidate admission bound for Control-owned archive and ciphertext copies,
  // not an RSS or HTTP-body limit. Allows two maximum-size seals concurrently.
  const sealBytesLimit=2*(MAX+SEALED);
  function bound(set){need(set.size<4096,"T3_D7_HYBRID_SESSION_LIMIT");}
  function prune(epoch){
    for(const rows of [claims,prepared])for(const [k,v] of rows)
      if(v.expiresAt<=Date.now()||v.epoch!==epoch)rows.delete(k);
  }
  async function dispatch({owner,verb,payload:p,contextEpoch,assertLive}){
    const cap=hybridControlCapability(owner),age=owner?.ageOwner;
    need(cap&&p?.profile===H&&typeof assertLive==="function","T3_D7_HYBRID_OWNER_NOT_READY");
    const live=async()=>{await assertLive();need(hybridControlCapability(owner)?.maxArchiveBytes===cap.maxArchiveBytes&&
      owner.ageOwner===age,"T3_D7_PROTECTION_PROFILE_CHANGED");};
    const current=async()=>{await live();const b=snapshotNativeBinding(await age.currentRecipient());await live();return b;};
    const unchanged=async prior=>need(sameBinding(await current(),prior),"T3_D7_ORIGINAL_NATIVE_RECIPIENT_CHANGED");
    const refresh=async(plan,digest,expected)=>{
      await live();prune(contextEpoch);
      const issued=prepared.get(plan.planRef);
      need(issued&&issued.digest===digest&&issued.epoch===contextEpoch,"T3_D7_PROTECTION_PLAN_NOT_PREPARED");
      const fresh=snapshotSealPlan(await age.revalidateSeal({plan,approvalDigest:digest}),expected);
      need(await approvalDigest({operation:"SEAL",plan:fresh})===digest,"T3_D7_PROTECTION_PLAN_CHANGED");
      await live();need(plan.expiresAt>Date.now()&&prepared.get(plan.planRef)===issued,
        "T3_D7_PROTECTION_PLAN_EXPIRED");return fresh;
    };
    const review=async(method,intent,digest,more={})=>{
      await live();
      // Only the installed native review port may record real human consent
      // and signed JIT authority for this intent. The native age owner
      // independently verifies that stored consent inside its operation.
      const ack=await owner[method]({contextEpoch,...more,intent:structuredClone(intent),approvalDigest:digest});
      requireApproval(ack,digest);await live();
    };
    const evidence=(v,prior,ciphertextSha256,code)=>need(v?.profile===H&&
      sameBinding(v.protectionBinding,prior)&&v.ciphertextSha256===ciphertextSha256,code);
    await live();
    if(verb==="open")fail("T3_D7_NATIVE_PLAINTEXT_PRIVATE");
    if(verb==="currentRecipient"){exact(p,["profile"]);return current();}
    if(verb==="prepareSeal"){
      exact(p,["profile","workspaceId","archiveSha256","archiveSize"]);
      const expected=exportInput(p,cap.maxArchiveBytes);
      const plan=snapshotSealPlan(await age.prepareSeal(expected),expected);
      const digest=await approvalDigest({operation:"SEAL",plan});
      await live();prune(contextEpoch);
      need(plan.expiresAt>Date.now()&&!usedSeals.has("seal:"+plan.planRef),"T3_D7_PROTECTION_PLAN_EXPIRED");
      const issued=prepared.get(plan.planRef);
      need(issued?issued.digest===digest:prepared.size<256,"T3_D7_PROTECTION_PLAN_CHANGED");
      if(!issued)prepared.set(plan.planRef,Object.freeze({digest,epoch:contextEpoch,expiresAt:plan.expiresAt}));
      return plan;
    }
    if(verb==="revalidateSeal"){
      exact(p,["profile","plan","approvalDigest"]);
      const expected=exportInput(p.plan,cap.maxArchiveBytes);
      const plan=await planAndDigest(p.plan,expected,p.approvalDigest);
      return refresh(plan,p.approvalDigest,expected);
    }
    if(verb==="seal"){
      exact(p,["profile","workspaceId","archiveSha256","archiveSize","recipientIds","protectionPlan","approvalDigest","archiveBytesBase64url"]);
      // Freeze the exact intent and reserve admission before decoding can yield.
      const expected=exportInput(p,cap.maxArchiveBytes),plan=exactSealPlan(p.protectionPlan,expected),
        digest=p.approvalDigest,encoded=p.archiveBytesBase64url,key="seal:"+plan.planRef;
      need(hex(digest),"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
      need(sameIds(p.recipientIds,plan.recipientIds),"T3_D7_PROTECTION_PLAN_MISMATCH");
      need(decodedLength(encoded,cap.maxArchiveBytes)===expected.archiveSize,"T3_D7_PROTECTION_PLAN_MISMATCH");
      need(!inFlight.has(key)&&!usedSeals.has(key),"T3_D7_NATIVE_OUTCOME_UNKNOWN");bound(usedSeals);
      const reservation=expected.archiveSize+SEALED;
      need(sealBytesReserved+reservation<=sealBytesLimit,"T3_D7_HYBRID_SESSION_LIMIT");
      sealBytesReserved+=reservation;inFlight.add(key);
      let raw,dispatched=false;
      try{
        let archiveDigest;
        if(encoded.length>PREVIEW_CHUNK){
          const decoded=await boundedBytes(encoded,expected.archiveSize);
          raw=decoded.raw;archiveDigest=decoded.digest;
        }else{raw=bytes(encoded,expected.archiveSize);archiveDigest=sha(raw);}
        need(raw.length===expected.archiveSize&&archiveDigest===expected.archiveSha256,"T3_D7_PROTECTION_PLAN_MISMATCH");
        need(await approvalDigest({operation:"SEAL",plan})===digest,"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
        await refresh(plan,digest,expected);
        await review("authorizeAgeSeal",{operation:"SEAL",plan},digest,{...expected,recipientIds:[...plan.recipientIds],protectionPlan:plan});
        await refresh(plan,digest,expected);
        bound(usedSeals);usedSeals.add(key);dispatched=true;
        const result=await age.seal({...expected,archiveBytes:raw,recipientIds:[...plan.recipientIds],protectionPlan:plan,approvalDigest:digest});
        await refresh(plan,digest,expected);
        need(result?.format==="age-encryption.org/v1"&&result.profile===H&&result.planRef===plan.planRef&&
          result.approvalDigest===digest&&result.archiveSha256===expected.archiveSha256&&
          sameIds(result.recipientIds,plan.recipientIds)&&result.ciphertext instanceof Uint8Array&&
          result.ciphertext.length>0&&result.ciphertext.length<=SEALED,"T3_D7_AGE_OWNER_RECEIPT_MISMATCH");
        const cipher=Buffer.from(result.ciphertext);
        try{
          requireHybridCarrier(cipher,plan.recipientIds.length);
          const ownerDigest=result.ciphertextSha256;
          let ciphertextSha256,ciphertextBase64url;
          if(cipher.length>PREVIEW_CHUNK/4*3){
            const preparedOutput=await boundedCiphertext(cipher);
            ciphertextSha256=preparedOutput.digest;ciphertextBase64url=preparedOutput.encoded;
            need(ownerDigest===ciphertextSha256,"T3_D7_AGE_OWNER_RECEIPT_MISMATCH");
            // The additional yield must not extend authority to release bytes.
            await refresh(plan,digest,expected);
          }else{
            ciphertextSha256=sha(cipher);need(ownerDigest===ciphertextSha256,"T3_D7_AGE_OWNER_RECEIPT_MISMATCH");
            ciphertextBase64url=cipher.toString("base64url");
          }
          await live();
          return {format:"age-encryption.org/v1",profile:H,planRef:plan.planRef,approvalDigest:digest,
            archiveSha256:expected.archiveSha256,recipientIds:[...plan.recipientIds],ciphertextSha256,
            ciphertextBase64url};
        }finally{cipher.fill(0);}
      }catch(e){if(dispatched)fail("T3_D7_NATIVE_OUTCOME_UNKNOWN");throw e;}
      finally{raw?.fill(0);inFlight.delete(key);sealBytesReserved-=reservation;}
    }
    if(verb==="previewImport"){
      exact(p,["profile","recipientId","protectionBinding","ciphertextSha256","ciphertextBase64url"]);
      // Reserve the existing single-preview slot BEFORE allocation or yield.
      // Snapshot the selected recipient and exact input, not a mutable request.
      const prior=binding(p.protectionBinding),recipientId=p.recipientId,
        ciphertextSha256=p.ciphertextSha256,encoded=p.ciphertextBase64url;
      need(recipientId===prior.recipientId&&hex(ciphertextSha256),"T3_D7_HYBRID_PREVIEW_BINDING_INVALID");
      prune(contextEpoch);
      need(!previewBusy&&claims.size===0,"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
      previewBusy=true;
      let cipher;
      try{
        let digest;
        if(typeof encoded==="string"&&encoded.length>PREVIEW_CHUNK){
          const decoded=await boundedBytes(encoded,SEALED);
          cipher=decoded.raw;digest=decoded.digest;
        }else{cipher=bytes(encoded,SEALED);digest=sha(cipher);}
        need(digest===ciphertextSha256,"T3_D7_HYBRID_PREVIEW_BINDING_INVALID");
        requireHybridCarrier(cipher);
        await unchanged(prior);
        const opened=await age.previewInOriginalKernel({profile:H,recipientId:prior.recipientId,
          protectionBinding:prior,ciphertextSha256,ciphertext:cipher});
        await unchanged(prior);
        evidence(opened,prior,ciphertextSha256,"T3_D7_HYBRID_PREVIEW_BINDING_INVALID");
        const h=opened?.handle;
        need(opened?.status==="KERNEL_PREVIEW_READY"&&opened.verified===true&&opened.recipientId===prior.recipientId&&
          hex(opened.archiveSha256)&&ref(h?.preview_token)&&hex(h.package_digest)&&hex(h.semantic_digest)&&
          typeof h.expires_at==="string"&&Date.parse(h.expires_at)>Date.now()&&
          isD7PreviewModeList(h.allowed_modes)&&
          object(h.preview)&&!usedPreviews.has(h.preview_token)&&!claims.has(h.preview_token),
          "T3_D7_ORIGINAL_KERNEL_PREVIEW_INVALID");
        claims.set(h.preview_token,Object.freeze({epoch:contextEpoch,expiresAt:Date.parse(h.expires_at),
          packageDigest:h.package_digest,semanticDigest:h.semantic_digest,allowedModes:Object.freeze([...h.allowed_modes]),
          prior,ciphertextSha256}));
        return {status:"KERNEL_PREVIEW_READY",verified:true,profile:H,recipientId:prior.recipientId,
          protectionBinding:prior,ciphertextSha256,archiveSha256:opened.archiveSha256,
          handle:fields(h,handleFields)};
      }finally{cipher?.fill(0);previewBusy=false;}
    }
    if(verb==="commitImport"||verb==="cancelImport"){
      const commit=verb==="commitImport";
      exact(p,["profile","recipientId","protectionBinding","ciphertextSha256","preview_token","approvalDigest",
        ...(commit?["package_digest","plan"]:[])]);
      const prior=binding(p.protectionBinding),token=p.preview_token;
      need(ref(token)&&p.recipientId===prior.recipientId&&hex(p.ciphertextSha256),"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
      prune(contextEpoch);const claim=claims.get(token),key="import:"+token;
      need(claim&&sameBinding(prior,claim.prior)&&claim.ciphertextSha256===p.ciphertextSha256&&
        (!commit||(p.package_digest===claim.packageDigest&&object(p.plan)&&isD7CommitMode(p.plan.mode)&&claim.allowedModes.includes(p.plan.mode))),
        "T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
      need(!inFlight.has(key)&&!usedPreviews.has(token),"T3_D7_NATIVE_OUTCOME_UNKNOWN");bound(usedPreviews);
      inFlight.add(key);let dispatched=false;
      try{
        const intent={operation:commit?"COMMIT":"CANCEL",preview_token:token,package_digest:claim.packageDigest,
          semantic_digest:claim.semanticDigest,...(commit?{plan:structuredClone(p.plan)}:{}),
          protectionBinding:prior,ciphertextSha256:claim.ciphertextSha256};
        const digest=await approvalDigest(intent);
        need(p.approvalDigest===digest,"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
        await unchanged(prior);
        await review(commit?"authorizeAgeImportCommit":"authorizeAgeImportCancel",intent,digest,{
          recipientId:prior.recipientId,previewToken:token,packageDigest:claim.packageDigest,
          protectionBinding:prior,ciphertextSha256:claim.ciphertextSha256,...(commit?{plan:structuredClone(intent.plan)}:{})});
        await unchanged(prior);
        need(claims.get(token)===claim&&claim.expiresAt>Date.now(),"T3_D7_NATIVE_PREVIEW_BINDING_INVALID");
        claims.delete(token);usedPreviews.add(token);dispatched=true;
        const q={profile:H,recipientId:prior.recipientId,protectionBinding:prior,ciphertextSha256:claim.ciphertextSha256,
          preview_token:token,approvalDigest:digest,...(commit?{package_digest:claim.packageDigest,plan:intent.plan}:{})};
        const result=await age[commit?"commitInOriginalKernel":"cancelInOriginalKernel"](q);
        await unchanged(prior);
        evidence(result,prior,claim.ciphertextSha256,"T3_D7_NATIVE_OUTCOME_UNKNOWN");
        need(result.approvalDigest===digest,"T3_D7_NATIVE_OUTCOME_UNKNOWN");
        const base={profile:H,protectionBinding:prior,ciphertextSha256:claim.ciphertextSha256,approvalDigest:digest};
        if(commit)return {...base,receipt:matchingReceipt(result.receipt,claim.packageDigest,claim.semanticDigest,intent.plan.mode)};
        need(typeof result.cancelled==="boolean","T3_D7_NATIVE_OUTCOME_UNKNOWN");return {...base,cancelled:result.cancelled};
      }catch(e){if(dispatched)fail("T3_D7_NATIVE_OUTCOME_UNKNOWN");throw e;}
      finally{inFlight.delete(key);}
    }
    if(verb==="readbackImport"){
      exact(p,["profile","recipientId","protectionBinding","ciphertextSha256","preview_token","package_digest","semantic_digest","mode"]);
      const prior=binding(p.protectionBinding);
      need(p.recipientId===prior.recipientId&&ref(p.preview_token)&&hex(p.package_digest)&&hex(p.semantic_digest)&&
        hex(p.ciphertextSha256)&&(isD7CommitMode(p.mode)||p.mode==="cancel"),"T3_D7_NATIVE_READBACK_REQUEST_INVALID");
      await unchanged(prior);
      const observed=await age.readbackInOriginalKernel({...p,protectionBinding:prior});
      await unchanged(prior);
      if(p.mode==="cancel"||observed===null||observed===undefined||observed.status==="OUTCOME_UNKNOWN")return {status:"OUTCOME_UNKNOWN"};
      evidence(observed,prior,p.ciphertextSha256,"T3_D7_NATIVE_KERNEL_READBACK_INVALID");
      need(observed.status==="OWNER_READBACK_CONFIRMED"&&observed.readbackVerified===true&&
        observed.preview_token===p.preview_token&&observed.recipientId===prior.recipientId,"T3_D7_NATIVE_KERNEL_READBACK_INVALID");
      return {status:"OWNER_READBACK_CONFIRMED",readbackVerified:true,profile:H,protectionBinding:prior,
        ciphertextSha256:p.ciphertextSha256,recipientId:prior.recipientId,preview_token:p.preview_token,
        receipt:matchingReceipt(observed.receipt,p.package_digest,p.semantic_digest,p.mode)};
    }
    fail("T3_D7_HYBRID_REQUEST_INVALID");
  }
  return Object.freeze({dispatch});
}
