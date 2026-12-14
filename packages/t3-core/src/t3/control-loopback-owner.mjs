// Browser side of the EXISTING Control loopback HTTP transport.
// Private Control/AccessRegistry/signers remain in the trusted local process.
// This is an AppShell owner port, never an issuer, grant cache or new Kernel.
// Only a trusted, explicitly compiled signed-workspace entry imports it.
import {HYBRID_D7_PROFILE,approvalDigest} from "./d7-protection-binding.mjs";
const LOCAL=/^https?:\/\/127\.0\.0\.1:[0-9]{1,5}$/;
const TOKEN=/^[A-Za-z0-9_-]{40,128}$/;
const KINDS=new Set(["kernel","activity"]);
const D6_VERBS=new Set(["available","preview","continueSelected","recover"]);
const D7_VERBS=new Set(["available","age.currentRecipient","age.prepareSeal",
  "age.revalidateSeal","age.seal","age.open","age.previewImport","age.commitImport",
  "age.cancelImport","age.readbackImport","publisher.currentSubject",
  "publisher.inspect",
  "publisher.apply","publisher.receipt","publisher.statusReadback"]);
const D7_LIMIT=Object.freeze({"age.seal":32*1024*1024,
  "age.open":33*1024*1024,"age.previewImport":33*1024*1024,
  "publisher.inspect":4*1024*1024,
  "publisher.apply":4*1024*1024});
const D7_FIELD=Object.freeze({"age.seal":"archiveBytes",
  "age.open":"ciphertext","age.previewImport":"ciphertext",
  "publisher.inspect":"archiveBytes",
  "publisher.apply":"archiveBytes"});
function b64(bytes){
  const segments=[];
  for(let i=0;i<bytes.length;i+=8192)
    segments.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return btoa(segments.join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function unb64(encoded,limit){
  check(typeof encoded==="string"&&encoded.length>0&&
    encoded.length<=Math.ceil(limit/3)*4+4&&
    /^[A-Za-z0-9_-]+$/.test(encoded),"T3_D7_NATIVE_BYTES_INVALID");
  const raw=atob(encoded.replace(/-/g,"+").replace(/_/g,"/"));
  const result=Uint8Array.from(raw,c=>c.charCodeAt(0));
  check(result.byteLength>0&&result.byteLength<=limit&&b64(result)===encoded,
    "T3_D7_NATIVE_BYTES_INVALID");
  return result;
}
const fail=code=>{const error=new Error(code);error.code=code;throw error;};
const failNativeDenied=code=>{
  const error=new Error(code);error.code=code;error.outcome="DENIED";throw error;
};
const check=(condition,code)=>{if(!condition)fail(code);};
// Native codec only when present. Preserve canonical round-trip validation
// and existing fallback syntax errors. No asynchronous authority boundary.
function makeCodec({to=Uint8Array.prototype.toBase64,from=Uint8Array.fromBase64}={}){
  const encode=bytes=>typeof to==='function'?to.call(bytes,{alphabet:'base64url',omitPadding:true}):b64(bytes);
  const decode=(encoded,limit)=>{
    if(typeof from!=='function'||typeof to!=='function')return unb64(encoded,limit);
    check(typeof encoded==="string"&&encoded.length>0&&
      encoded.length<=Math.ceil(limit/3)*4+4&&
      /^[A-Za-z0-9_-]+$/.test(encoded),"T3_D7_NATIVE_BYTES_INVALID");
    let result;
    try{result=from.call(Uint8Array,encoded,{alphabet:'base64url',lastChunkHandling:'loose'});}
    catch(error){if(error?.name!=='SyntaxError')throw error;return unb64(encoded,limit);}
    check(result.byteLength>0&&result.byteLength<=limit&&encode(result)===encoded,
      "T3_D7_NATIVE_BYTES_INVALID");
    return result;
  };
  return {encode,decode};
}
const controlCodec=makeCodec();
// Cooperative decoder. Only the complete canonical byte array leaves this function.
const COOPERATIVE_CHUNK=256*1024;
const COOPERATIVE_BUDGET_MS=8;
const yieldBrowserTask=()=>typeof globalThis.scheduler?.yield==='function'
  ?globalThis.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0));
function makeCooperativeDecoder(codec,{chunkChars=COOPERATIVE_CHUNK,budgetMs=COOPERATIVE_BUDGET_MS,yieldTask=yieldBrowserTask,now=()=>performance.now()}={}){
  const invalid=()=>{const error=new Error('T3_D7_NATIVE_BYTES_INVALID');error.code='T3_D7_NATIVE_BYTES_INVALID';throw error;};
  return async function decode(encoded,limit,guard){
    guard();
    if(typeof encoded!=='string'||encoded.length===0||encoded.length>Math.ceil(limit/3)*4+4)invalid();
    const length=Math.floor(encoded.length*3/4),syntax=encoded.length%4===1;
    if(!syntax&&(!length||length>limit))invalid();
    const output=syntax?null:new Uint8Array(length);
    let offset=0,deadline=now()+budgetMs;
    try{
      for(let start=0;start<encoded.length;start+=chunkChars){
        const part=encoded.slice(start,start+chunkChars);
        if(syntax){if(/[^A-Za-z0-9_-]/.test(part))invalid();}
        else{
          const bytes=codec.decode(part,Math.ceil(part.length*3/4));
          try{output.set(bytes,offset);offset+=bytes.byteLength;}
          finally{bytes.fill(0);}
        }
        if(start+chunkChars<encoded.length&&now()>=deadline){
          await yieldTask();guard();deadline=now()+budgetMs;
        }
      }
      guard();
      // Reproduce the original atob exception without decoding a giant malformed string.
      if(syntax)return codec.decode('A',limit);
      if(offset!==length)invalid();
      return output;
    }catch(error){output?.fill(0);throw error;}
  };
}
// Timer tasks, rather than prioritized scheduler.yield, let ordinary browser
// tasks run between blocks. Thresholds are experimental encoded-character counts.
const nativeBrowserCodec=typeof Uint8Array.prototype.toBase64==="function"&&
  typeof Uint8Array.fromBase64==="function";
const cooperativeSealThreshold=nativeBrowserCodec?1024*1024:256*1024;
const decodeLargeSeal=makeCooperativeDecoder(controlCodec,{
  chunkChars:nativeBrowserCodec?COOPERATIVE_CHUNK:64*1024,
  yieldTask:()=>new Promise(resolve=>setTimeout(resolve,0))
});
const validObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);

export function createControlLoopbackOwner({origin,token,fetchImpl=globalThis.fetch}={}){
  check(typeof origin==="string"&&LOCAL.test(origin)&&
    new URL(origin).origin===origin,"T3_D1_TRUSTED_LOCAL_ORIGIN_REQUIRED");
  check(typeof token==="string"&&TOKEN.test(token),
    "T3_D1_TRUSTED_CONTROL_SESSION_REQUIRED");
  check(typeof fetchImpl==="function","T3_D1_LOCAL_FETCH_REQUIRED");
  const auth=Object.freeze({Authorization:"Bearer "+token});
  // Once the sole original Control invalidation transport fails, a new
  // React Host generation MUST NOT reacquire grants via still-live POSTs.
  // Recovery requires an explicit fresh trusted Control launch.
  let invalidationLost=false;
  const requireTransport=()=>check(!invalidationLost,
    "T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
  // An explicit Control invalidation is not a transport loss: a NEW signed
  // selection may recover, but every port created before the event is stale.
  // The same is true across a React unmount/remount of the SSE subscription.
  let selectionGeneration=0;
  const requireGeneration=generation=>check(generation===selectionGeneration,
    "STALE_CONTEXT_OPERATION");
  // The first signed operation must not race ahead of the existing Control
  // invalidation channel. A still-working POST endpoint alone is not enough.
  let streamAttached=false,readyForOperations=false,readyPromise=null;
  let resolveReady=null,failStream=null;
  const awaitReady=async()=>{
    requireTransport();
    check(streamAttached&&readyPromise,
      "T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
    if(!readyForOperations){
      let timer;
      const ready=await Promise.race([
        readyPromise,
        new Promise(resolve=>{timer=setTimeout(()=>resolve(false),5000);}),
      ]).finally(()=>clearTimeout(timer));
      if(ready!==true){
        failStream?.(); // Never authorize through an unconfirmed live stream.
        fail("T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
      }
    }
    requireTransport();
    check(streamAttached&&readyForOperations,
      "T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
  };
  const getEpoch=async()=>{
    await awaitReady();
    const response=await fetchImpl(origin+"/api/t3/context-epoch",{
      method:"GET",headers:auth,mode:"same-origin",cache:"no-store",
      credentials:"omit",
    });
    requireTransport();
    if(!response.ok)fail("T3_D1_CONTROL_SESSION_UNAVAILABLE");
    const value=await response.json();
    requireTransport();
    check(Number.isSafeInteger(value?.contextEpoch)&&value.contextEpoch>=0,
      "T3_D1_CONTROL_EPOCH_UNAVAILABLE");
    return value.contextEpoch;
  };
  const post=async (scope,operation,epoch,verb,payload={},generation=null)=>{
    await awaitReady();
    if(generation!==null)requireGeneration(generation);
    check(KINDS.has(scope)&&typeof operation==="string"&&
      Number.isSafeInteger(epoch),"T3_D1_OWNER_REQUEST_SCOPE_INVALID");
    const response=await fetchImpl(origin+"/api/t3/owner",{
      method:"POST",mode:"same-origin",cache:"no-store",
      credentials:"omit",
      headers:{...auth,"Content-Type":"application/json",
        "X-IWXA-Context-Epoch":String(epoch)},
      body:JSON.stringify({scope,operation,verb,...payload}),
    });
    requireTransport();
    if(generation!==null)requireGeneration(generation);
    if(!response.ok){
      let code="T3_D1_CONTROL_OPERATION_DENIED";
      try{
        const denied=await response.json();
        if(typeof denied?.error==="string"&&/^[A-Z0-9_]{5,100}$/.test(denied.error))
          code=denied.error;
      }catch{/* A failed control connection grants no fallback. */}
      fail(code);
    }
    const body=await response.json();
    requireTransport(); // A streamed revocation may arrive during this POST.
    if(generation!==null)requireGeneration(generation);
    return body;
  };
  // Reuse the EXACT existing signed HTTP session/epoch/SSE. D3 never gets
  // the original Reconciler, signer, Ledger or Kernel in the UI origin.
  const reconciliationRequest=async(verb,payload={})=>{
    requireTransport();
    const generation=selectionGeneration;
    check(["available","receive","preview","receipt","accept","reject",
      "inspectAcceptedApplication","applyAccepted","recoverApplied"].includes(verb)&&
      validObject(payload),"T3_D3_RECIPIENT_REQUEST_INVALID");
    let bodyPayload=payload;
    if(verb==="receive"){
      const bytes=payload.bytes;
      check(bytes instanceof Uint8Array&&bytes.byteLength>0&&
        bytes.byteLength<=32*1024*1024,
        "T3_D3_ORIGINAL_IWXA_BYTES_REQUIRED");
      // Base64url is transport encoding only. Original .iwxa bytes are
      // decoded unchanged by the existing native recipient owner.
      const chunks=[];
      for(let i=0;i<bytes.length;i+=8192)
        chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
      bodyPayload={archiveBase64url:btoa(chunks.join(""))
        .replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")};
    }
    const epoch=await getEpoch();
    requireGeneration(generation);
    const mayWrite=["receive","accept","reject","applyAccepted"].includes(verb);
    const requireCurrentAfterSend=()=>{
      // If the session changed after POST was sent, a native write may have
      // completed. Never surface a stale-subject error that invites replay.
      if(invalidationLost||generation!==selectionGeneration)
        fail(mayWrite?"T3_D3_OWNER_CONTEXT_CHANGED_OUTCOME_UNKNOWN":
          "T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
    };
    let response;
    try {
      response=await fetchImpl(origin+"/api/t3/reconciliation",{
        method:"POST",mode:"same-origin",cache:"no-store",credentials:"omit",
        headers:{...auth,"Content-Type":"application/json",
          "X-IWXA-Context-Epoch":String(epoch)},
        body:JSON.stringify({verb,payload:bodyPayload}),
      });
    }catch{
      fail(mayWrite?"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN":
        "T3_D3_ORIGINAL_RECIPIENT_UNAVAILABLE");
    }
    requireCurrentAfterSend();
    if(!response.ok){
      let code="T3_D3_ORIGINAL_RECIPIENT_DENIED";
      try{const denied=await response.json();
        if(typeof denied?.error==="string"&&/^[A-Z0-9_]{5,100}$/.test(denied.error))
          code=denied.error;
      }catch{/* A failed Control connection grants no fallback. */}
      requireCurrentAfterSend();
      // These owner errors are raised only AFTER the native ledger/Kernel
      // was invoked. A lost readback does not mean that ACCEPT/APPLY failed.
      if(mayWrite&&[
        "T3_D3_ORIGINAL_DECISION_READBACK_NOT_CONFIRMED",
        "T3_D3_KERNEL_WRITE_MAY_HAVE_COMMITTED",
        "T3_D3_PREVIEW_CHANGED_DURING_RECEIVE",
        "T3_D3_ORIGINAL_RECEIVE_INVALID",
      ].includes(code))fail("T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN");
      fail(code);
    }
    let result;
    try{result=await response.json();}
    catch{fail(mayWrite?"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN":
      "T3_D3_ORIGINAL_RECIPIENT_RESPONSE_INVALID");}
    requireCurrentAfterSend();
    check(result&&Object.hasOwn(result,"result"),
      "T3_D3_ORIGINAL_RECIPIENT_RESPONSE_INVALID");
    return result.result;
  };
  // Trusted Kernel realm only: the SAME authenticated original Control
  // carries native-signed commands to the ORIGINAL T2 Kernel. This method
  // is deliberately NOT exposed through the UI MessagePort allowlist.
  const originalKernelRelay=async(verb,payload={})=>{
    requireTransport();
    const generation=selectionGeneration;
    check(["describe","attach","next","result","detach"].includes(verb)&&
      validObject(payload),"T3_D3_ORIGINAL_KERNEL_RELAY_REQUEST_INVALID");
    const epoch=await getEpoch();
    requireGeneration(generation);
    let response;
    try{
      response=await fetchImpl(origin+"/api/t3/original-kernel",{
        method:"POST",mode:"same-origin",cache:"no-store",credentials:"omit",
        headers:{...auth,"Content-Type":"application/json",
          "X-IWXA-Context-Epoch":String(epoch)},
        body:JSON.stringify({verb,payload}),
      });
    }catch{
      fail("T3_D3_ORIGINAL_KERNEL_RELAY_TRANSPORT_LOST");
    }
    requireTransport();requireGeneration(generation);
    if(!response.ok){
      let code="T3_D3_ORIGINAL_KERNEL_RELAY_DENIED";
      try{
        const error=await response.json();
        if(typeof error?.error==="string"&&/^[A-Z0-9_]{5,100}$/.test(error.error))
          code=error.error;
      }catch{/* authenticated Control never has an unsigned fallback */}
      requireTransport();requireGeneration(generation);
      fail(code);
    }
    let body;
    try{body=await response.json();}
    catch{fail("T3_D3_ORIGINAL_KERNEL_RELAY_RESPONSE_INVALID");}
    requireTransport();requireGeneration(generation);
    check(body&&Object.hasOwn(body,"result"),
      "T3_D3_ORIGINAL_KERNEL_RELAY_RESPONSE_INVALID");
    return body.result;
  };
  // Signed installed-native D7 uses the SAME local bearer, SSE and epoch
  // as the original D1 Control. No private owner or key enters the UI realm.
  const nativeD6Request=async(verb,payload={})=>{
    requireTransport();
    const generation=selectionGeneration;
    check(D6_VERBS.has(verb)&&validObject(payload),
      "T3_D6_NATIVE_REQUEST_INVALID");
    const epoch=await getEpoch();
    requireGeneration(generation);
    const mayCommit=verb==="continueSelected";
    const codeOnLoss=mayCommit?"T3_D6_NATIVE_OUTCOME_UNKNOWN":
      "T3_D6_ORIGINAL_NATIVE_OWNER_UNAVAILABLE";
    const assertLive=()=>{
      if(invalidationLost||generation!==selectionGeneration)
        fail(mayCommit?"T3_D6_NATIVE_OUTCOME_UNKNOWN":
          "T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
    };
    let response;
    try{response=await fetchImpl(origin+"/api/t3/native-d6",{
      method:"POST",mode:"same-origin",cache:"no-store",credentials:"omit",
      headers:{...auth,"Content-Type":"application/json",
        "X-IWXA-Context-Epoch":String(epoch)},
      body:JSON.stringify({verb,payload}),
    });}
    catch{fail(codeOnLoss);}
    assertLive();
    if(!response.ok){
      let code=codeOnLoss,definiteDenial=false;
      try{
        const error=await response.json();
        if(typeof error?.error==="string"&&/^[A-Z0-9_]{5,100}$/.test(error.error)){
          code=error.error;
          definiteDenial=error.outcome==="DENIED"&&
            code!=="T3_D6_NATIVE_OUTCOME_UNKNOWN";
        }
      }catch{}
      // A changed signed session overrides even a previously definite
      // refusal: the browser cannot know the outcome of a sent native write.
      assertLive();
      if(definiteDenial)failNativeDenied(code);
      fail(mayCommit?"T3_D6_NATIVE_OUTCOME_UNKNOWN":code);
    }
    let body;
    try{body=await response.json();}
    catch{fail(mayCommit?"T3_D6_NATIVE_OUTCOME_UNKNOWN":
      "T3_D6_ORIGINAL_NATIVE_RESPONSE_INVALID");}
    assertLive();
    check(body&&Object.hasOwn(body,"result")&&validObject(body.result),
      "T3_D6_ORIGINAL_NATIVE_RESPONSE_INVALID");
    return body.result;
  };
  const nativeD7Request=async(verb,payload={})=>{
    requireTransport();
    const generation=selectionGeneration;
    check(D7_VERBS.has(verb)&&validObject(payload),
      "T3_D7_NATIVE_REQUEST_INVALID");
    let wire=payload;
    const field=D7_FIELD[verb];
    if(field){
      const bytes=payload[field];
      check(bytes instanceof Uint8Array&&bytes.byteLength>0&&
        bytes.byteLength<=D7_LIMIT[verb],"T3_D7_NATIVE_BYTES_INVALID");
      wire={...payload,[field+"Base64url"]:controlCodec.encode(bytes)};
      delete wire[field];
    }
    const epoch=await getEpoch();
    requireGeneration(generation);
    // A native cancel can consume the ORIGINAL Kernel preview even when its
    // ACK is lost. Treat this as a write with an UNKNOWN outcome, exactly as
    // commitImport; never suggest that it is safe to replay the operation.
    const write=["publisher.apply","age.commitImport","age.cancelImport"]
      .includes(verb)||(verb==="age.seal"&&payload.profile===HYBRID_D7_PROFILE);
    const validAfter=()=>{
      if(invalidationLost||generation!==selectionGeneration)
        fail(write?"T3_D7_NATIVE_OUTCOME_UNKNOWN":
          "T3_D1_CONTROL_INVALIDATION_UNAVAILABLE");
    };
    let response;
    try{response=await fetchImpl(origin+"/api/t3/native-d7",{
      method:"POST",mode:"same-origin",cache:"no-store",credentials:"omit",
      headers:{...auth,"Content-Type":"application/json",
        "X-IWXA-Context-Epoch":String(epoch)},
      body:JSON.stringify({verb,payload:wire}),
    });}
    catch{fail(write?"T3_D7_NATIVE_OUTCOME_UNKNOWN":
      "T3_D7_ORIGINAL_NATIVE_OWNER_UNAVAILABLE");}
    validAfter();
    if(!response.ok){
      let code="T3_D7_ORIGINAL_NATIVE_OWNER_UNAVAILABLE";
      try{
        const denied=await response.json();
        if(typeof denied?.error==="string"&&/^[A-Z0-9_]{5,100}$/.test(denied.error))
          code=denied.error;
      }catch{}
      validAfter();
      fail(write&&code==="T3_D7_NATIVE_OUTCOME_UNKNOWN"?code:
        write?"T3_D7_NATIVE_OUTCOME_UNKNOWN":code);
    }
    let answer;
    try{answer=await response.json();}
    catch{fail(write?"T3_D7_NATIVE_OUTCOME_UNKNOWN":
      "T3_D7_ORIGINAL_NATIVE_RESPONSE_INVALID");}
    validAfter();
    check(answer&&Object.hasOwn(answer,"result"),
      "T3_D7_ORIGINAL_NATIVE_RESPONSE_INVALID");
    const result=answer.result;
    if(verb==="age.seal"){
      check(validObject(result),"T3_D7_ORIGINAL_NATIVE_RESPONSE_INVALID");
      const {ciphertextBase64url,...meta}=result;
      if(wire.profile===HYBRID_D7_PROFILE&&typeof ciphertextBase64url==="string"&&
          ciphertextBase64url.length>cooperativeSealThreshold){
        let ciphertext;
        try{
          ciphertext=await decodeLargeSeal(ciphertextBase64url,33*1024*1024,validAfter);
          // Also cover invalidation after the decoder resolves, before release.
          validAfter();
          return {...meta,ciphertext};
        }catch(error){ciphertext?.fill(0);throw error;}
      }
      return {...meta,ciphertext:controlCodec.decode(ciphertextBase64url,33*1024*1024)};
    }
    if(verb==="age.open"){
      check(validObject(result),"T3_D7_ORIGINAL_NATIVE_RESPONSE_INVALID");
      const {archiveBytesBase64url,...meta}=result;
      return {...meta,archiveBytes:controlCodec.decode(archiveBytesBase64url,32*1024*1024)};
    }
    return result;
  };
  const select=async (scope,operation)=>{
    requireTransport();
    const generation=selectionGeneration;
    const epoch=await getEpoch(); // No independent subject selection or grant.
    requireGeneration(generation);
    const available=await post(scope,operation,epoch,"select",{},generation);
    if(available?.contextEpoch!==epoch)fail("STALE_CONTEXT_OPERATION");
    if(available.available!==true)return null;
    const issued=new WeakMap();
    return Object.freeze({
      async currentContext(){
        const response=await post(scope,operation,epoch,"context",{},generation);
        check(validObject(response?.context),"T3_D1_OWNER_CONTEXT_UNAVAILABLE");
        return response.context;
      },
      async actionFor(kernelOperation){
        const response=await post(scope,operation,epoch,"action",
          {kernelOperation},generation);
        check(typeof response?.action==="string","T3_D1_OWNER_ACTION_UNAVAILABLE");
        return response.action;
      },
      async operationDigest({operation:kernelOperation,input,context}){
        const response=await post(scope,operation,epoch,"digest",
          {kernelOperation,command:input,context},generation);
        check(typeof response?.digest==="string"&&
          /^[a-f0-9]{64}$/.test(response.digest),
          "T3_D1_OWNER_DIGEST_UNAVAILABLE");
        return response.digest;
      },
      async authorize(request){
        const response=await post(scope,operation,epoch,"authorize",{request},generation);
        check(validObject(response?.decision),"T3_D1_OWNER_DECISION_UNAVAILABLE");
        // The ORIGINAL native WeakMap verification was completed on the
        // local Control process BEFORE returning this decision. This local
        // identity is merely the browser-side continuity of that call.
        issued.set(response.decision,request);
        return response.decision;
      },
      verifyDecisionBinding(request,decision){
        return !invalidationLost && streamAttached && readyForOperations &&
          generation===selectionGeneration &&
          validObject(decision)&&issued.get(decision)===request;
      },
    });
  };
  const subscribeSignedAccessInvalidation=listener=>{
    check(typeof listener==="function","T3_D1_INVALIDATION_LISTENER_REQUIRED");
    if(invalidationLost){
      // A remount cannot heal a lost owner stream. The trusted Control must
      // explicitly relaunch the page with a fresh bearer session.
      void Promise.resolve().then(()=>{try{listener("unavailable");}catch{}});
      return ()=>{};
    }
    check(!streamAttached,"T3_D1_CONTROL_INVALIDATION_ALREADY_ATTACHED");
    streamAttached=true;readyForOperations=false;
    const readiness=new Promise(resolve=>{resolveReady=resolve;});
    readyPromise=readiness;
    const abort=new AbortController();
    let live=true;
    const lost=()=>{
      if(!live || invalidationLost)return;
      // Revocation transport is a hard authority dependency. A callback
      // alone would rebuild Host while the source POSTs were still allowed.
      invalidationLost=true;
      selectionGeneration++;
      readyForOperations=false;
      resolveReady?.(false);
      listener("unavailable");
    };
    failStream=lost;
    const stream=async()=>{
      const response=await fetchImpl(origin+"/api/t3/owner-events",{
        method:"GET",headers:{...auth,Accept:"text/event-stream"},
        mode:"same-origin",cache:"no-store",credentials:"omit",
        signal:abort.signal,
      });
      if(!response.ok || !response.body ||
          typeof response.body.getReader!=="function")
        fail("T3_D1_CONTROL_INVALIDATION_STREAM_REQUIRED");
      const reader=response.body.getReader(),decoder=new TextDecoder();
      let buffer="";
      while(live){
        const chunk=await reader.read();
        if(chunk.done)break;
        buffer+=decoder.decode(chunk.value,{stream:true});
        if(buffer.length>16384)fail("T3_D1_INVALIDATION_STREAM_OVERSIZED");
        // SSE allows LF or CRLF. Match delimiters across arbitrary HTTP
        // chunk boundaries, including a split between CR and LF. Do not
        // normalize each chunk independently: that can invent blank lines.
        let boundary;
        while((boundary=/\r?\n\r?\n/.exec(buffer))!==null){
          const event=buffer.slice(0,boundary.index).replace(/\r/g,"");
          buffer=buffer.slice(boundary.index+boundary[0].length);
          if(live&&/^event:\s*ready\s*$/m.test(event)){
            readyForOperations=true;
            resolveReady?.(true);
          }else if(live&&/^event:\s*invalidated\s*$/m.test(event)){
            selectionGeneration++;
            listener();
          }
        }
      }
      if(live)lost(); // Disconnected source cannot authorize new generations.
    };
    void stream().catch(()=>{if(live)lost();});
    return ()=>{
      live=false;abort.abort();
      if(readyPromise===readiness){
        selectionGeneration++;
        streamAttached=false;readyForOperations=false;
        readyPromise=null;resolveReady?.(false);
        resolveReady=null;failStream=null;
      }
    };
  };
  return Object.freeze({
    requireSignedOwner:true,
    signedKernelAccess:operation=>select("kernel",operation),
    // The existing signed Control owner decides the selected operation:
    // Activity Read never implies Activity Derive.
    signedActivityAccess:operation=>{
      check(operation===undefined||operation==="activity.read"||
        operation==="activity.derive","T3_D1_ACTIVITY_OPERATION_UNSUPPORTED");
      return select("activity",operation??"activity.read");
    },
    subscribeSignedAccessInvalidation,
    reconciliationRequest,
    originalKernelRelay,
    nativeD6Request,
    nativeD7Request,
  });
}

// Explicit candidate adapter for the existing D7 owner port. It never chooses
// a profile from a received carrier, downgrades, or manufactures human consent.
// The installed native Host performs independent exact review on effect.
export function hasControlHybridAge(availability){
  const cap=availability?.hybridAge;
  return Boolean(validObject(availability)&&validObject(cap)&&
    cap.contract==="IWXA_D7_HYBRID_CONTROL/1"&&
    cap.profile===HYBRID_D7_PROFILE&&cap.seal===true&&cap.import===true&&cap.readback===true&&
    Number.isSafeInteger(cap.maxArchiveBytes)&&cap.maxArchiveBytes>=4&&cap.maxArchiveBytes<=32*1024*1024&&
    availability.ageOpen===false&&availability.ageSeal===false&&
    availability.ageNativeImport===false&&availability.ageNativeReadback===false);
}
export function createControlHybridAgeOwner({request,availability,trustedSelectedWorkspace}={}){
  const cap=availability?.hybridAge,H=HYBRID_D7_PROFILE;
  check(typeof request==="function"&&hasControlHybridAge(availability),
    "T3_D7_HYBRID_OWNER_NOT_READY");
  const invoke=(verb,input={})=>{
    check(validObject(input)&&(input.profile===undefined||input.profile===H),"T3_D7_PROTECTION_PROFILE_UNSUPPORTED");
    return request("age."+verb,{...input,profile:H});
  };
  return Object.freeze({protectionProfile:H,maxArchiveBytes:cap.maxArchiveBytes,
    ...(typeof trustedSelectedWorkspace==="function"?{trustedSelectedWorkspace}:{}),
    currentRecipient:()=>invoke("currentRecipient"),
    prepareSeal:q=>invoke("prepareSeal",q),revalidateSeal:q=>invoke("revalidateSeal",q),
    seal:q=>invoke("seal",q),previewInOriginalKernel:q=>invoke("previewImport",q),
    commitInOriginalKernel:q=>invoke("commitImport",q),cancelInOriginalKernel:q=>invoke("cancelImport",q),
    readbackInOriginalKernel:q=>invoke("readbackImport",q)});
}

/** The existing isolated UI asks for permission to submit the EXACT intent.
 * This is a preliminary user decision, NOT native authorization. The original
 * signed Control independently records and verifies native review inside
 * age.seal / age.commitImport / age.cancelImport before the actual effect.
 * No review verb, signer, private key, raw open or bypass is exposed here. */
export function createControlHybridAgeBinding({request,availability,trustedSelectedWorkspace,confirmRequest}={}){
  check(typeof confirmRequest==="function","T3_D7_HYBRID_OWNER_NOT_READY");
  const ageOwner=createControlHybridAgeOwner({request,availability,trustedSelectedWorkspace});
  async function consent(intent,expected){
    const snapshot=structuredClone(intent);
    check(typeof expected==="string"&&/^[a-f0-9]{64}$/.test(expected)&&
      await approvalDigest(snapshot)===expected,"T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED");
    const answer=await confirmRequest({...snapshot,approvalDigest:expected});
    return answer===true?{status:"CONFIRMED",approvalDigest:expected}:
      {status:"DENIED",approvalDigest:expected};
  }
  return Object.freeze({protectionProfile:HYBRID_D7_PROFILE,ageOwner,
    confirmRecipients:q=>consent({operation:"SEAL",plan:q.protectionPlan},q.approvalDigest),
    confirmImport:q=>{
      const {approvalDigest:expected,...intent}=q;
      check(intent.operation==="COMMIT"||intent.operation==="CANCEL","T3_D7_HYBRID_REQUEST_INVALID");
      return consent(intent,expected);
    },
  });
}
