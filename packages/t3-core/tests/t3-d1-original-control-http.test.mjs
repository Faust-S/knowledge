import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes,createHash} from "node:crypto";
import {createOriginalControlHttpHandler}
  from "../src/t3/original-control-http-handler.mjs";
import {createControlLoopbackOwner,createControlHybridAgeOwner}
  from "../src/t3/control-loopback-owner.mjs";
import {createOriginalKernelNativeRelay}
  from "../src/t3/original-kernel-native-relay.mjs";
import {decodeOriginalImportArchive,ORIGINAL_IMPORT_ARCHIVE_LIMIT} from "../src/t3/original-kernel-relay-wire.mjs";
import {createSubjectKernelBinding}
  from "../src/t3/subject-access-binding.mjs";
import {createTemporaryOriginalPersonalAuthority}
  from "./support/t3-original-personal-authority.mjs";

async function fixture({reconciliationPortFor=null,nativeD7PortFor=null,
  nativeD6PortFor=null,originalKernelRelayFor=null,
  installedParentOrigin=null,assetForPath=null}={}){
  const token=randomBytes(32).toString("base64url");
  let origin=null,handle=null,epoch=1;
  const listeners=new Set(),calls=[];
  const authority=createTemporaryOriginalPersonalAuthority({
    workspaceId:"ws:personal",now:Date.now(),
  });
  const server=createServer((req,res)=>{
    if(!handle){res.writeHead(503);res.end();return;}
    void handle(req,res);
  });
  await new Promise((resolve,reject)=>{
    server.once("error",reject);
    server.listen(0,"127.0.0.1",resolve);
  });
  origin="http://127.0.0.1:"+server.address().port;
  handle=createOriginalControlHttpHandler({
    origin,token,
    uiOrigin:"http://127.0.0.1:"+(Number(new URL(origin).port)+1),
    serviceId:"iwxa.workspace.integration",
    currentEpoch:()=>epoch,
    subscribeInvalidation:listener=>{
      listeners.add(listener);
      return ()=>listeners.delete(listener);
    },
    ownerFor:({scope,operation})=>
      scope==="kernel"&&operation==="putObject"?authority.access:null,
    reconciliationPortFor,nativeD7PortFor,nativeD6PortFor,
    originalKernelRelayFor,installedParentOrigin,assetForPath,
  });
  const originFetch=(url,options={})=>fetch(url,{
    ...options,headers:{...options.headers,Origin:origin},
  });
  const browser=createControlLoopbackOwner({origin,token,fetchImpl:originFetch});
  const kernel={
    sessionInfo:{contract_version:"1.3.0",runtime_version:"0.3.6"},
    hasOperation:op=>op==="t1.putObject",
    async putObject(input){
      calls.push(input);
      return {object:{...input,revision:1},
        event:{event_id:"evt:personal:"+calls.length,workspace_id:input.workspace_id}};
    },
  };
  const stopServer=async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  };
  return {origin,token,browser,authority,calls,kernel,
    invalidate(){epoch++;for(const listener of [...listeners])listener();},
    async close(){await stopServer();},
  };
}
const command=id=>({workspace_id:"ws:personal",object_id:id,
  schema_id:"iwxa.demo.note",schema_version:"1.0.0",base_revision:0,
  data:{title:"Signed local T3"},extensions:{},
  event:{event_type:"t3.d1.signed",payload:{}}});
test("existing Control HTTP protocol executes original Ed25519 PERSONAL proof and blocks revocation",{
  timeout:12000
},async()=>{
  const f=await fixture();
  const invalidated=new Promise(resolve=>f.resolveInvalidated=resolve);
  const stop=f.browser.subscribeSignedAccessInvalidation(
    ()=>f.resolveInvalidated());
  try{
    const port=await f.browser.signedKernelAccess("putObject");
    assert.ok(port);
    const bound=createSubjectKernelBinding({kernel:f.kernel,access:port});
    const receipt=await bound.putObject(command("object:first"));
    assert.equal(receipt.object.object_id,"object:first");
    assert.equal(f.calls.length,1);
    assert.equal(f.authority.proofCount,1);
    assert.equal(f.authority.registryReads,1);
    f.authority.revoke();
    await assert.rejects(bound.putObject(command("object:revoked")),
      {code:"T3_ACCESS_NOT_PERMITTED"});
    assert.equal(f.calls.length,1,"revoked signed status must not reach Kernel");
    f.invalidate();
    await Promise.race([invalidated,new Promise((_,reject)=>
      setTimeout(()=>reject(Error("CONTROL_INVALIDATION_NOT_DELIVERED")),2000))]);
    await assert.rejects(port.currentContext(),{code:"STALE_CONTEXT_OPERATION"});
    assert.equal(f.calls.length,1);
  }finally{stop();await f.close();}
});
test("native D3 refuses APPLY relay without original Workspace preflight",async()=>{
  let attached=0;
  const relay=createOriginalKernelNativeRelay({
    currentEpoch:()=>9,onAttach:()=>{attached++;return true;},
  });
  try{
    await assert.rejects(relay.exchange({verb:"attach",payload:{sessionInfo:{
      contract_version:"1.3.0",runtime_version:"0.3.6",
      service_id:"iwxa.workspace.relay",mode:"ready",
      granted_operations:["t1.commitObjectGraph","t1.getObject",
        "t1.listEventsSince"],
    }}},9),{code:"T3_D3_ORIGINAL_KERNEL_OPERATIONS_REQUIRED"});
    assert.equal(attached,0);
    assert.equal(relay.attached,false);
    assert.equal(relay.nativeKernel,null);
  }finally{relay.close();}
});
test("native D3 command immediately wakes one hidden trusted Kernel long-poll",{
  timeout:7000,
},async()=>{
  let epoch=33,dispatched=0;
  const relay=createOriginalKernelNativeRelay({
    currentEpoch:()=>epoch,onAttach:()=>true,timeoutMs:3000,
  });
  const info={contract_version:"1.3.0",runtime_version:"0.3.6",
    service_id:"iwxa.workspace.relay",mode:"ready",
    granted_operations:["t1.commitObjectGraph","t1.getWorkspace",
      "t1.getObject","t1.listEventsSince"]};
  const {sessionId}=await relay.exchange({
    verb:"attach",payload:{sessionInfo:info}},epoch);
  const waiting=relay.exchange({verb:"next",payload:{sessionId}},epoch);
  // Native Control admits at most one outstanding waiter, not a growing
  // poll queue that could duplicate a signed graph call.
  await new Promise(resolve=>setTimeout(resolve,20));
  await assert.rejects(relay.exchange({
    verb:"next",payload:{sessionId}},epoch),
  {code:"T3_D3_ORIGINAL_KERNEL_POLL_IN_PROGRESS"});
  const answer=relay.nativeKernel.getObject("ws:wakeup","object:wakeup");
  const command=await Promise.race([waiting,new Promise((_,reject)=>
    setTimeout(()=>reject(Error("D3_NATIVE_RELAY_WAKE_TIMEOUT")),1000))]);
  dispatched++;
  assert.equal(command.kind,"COMMAND");
  assert.equal(command.method,"getObject");
  assert.deepEqual(command.args,["ws:wakeup","object:wakeup"]);
  await relay.exchange({verb:"result",payload:{
    sessionId,id:command.id,ok:true,
    result:{object:{object_id:"object:wakeup"}}}},epoch);
  assert.equal((await answer).object.object_id,"object:wakeup");
  assert.equal(dispatched,1);
  const pending=relay.exchange({verb:"next",payload:{sessionId}},epoch);
  await new Promise(resolve=>setTimeout(resolve,20));
  epoch++;
  relay.invalidate();
  await assert.rejects(pending,{code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
  assert.equal(relay.attached,false);
  relay.close();
});
test("original D3 Kernel relay is session-bound and never replays an unknown graph write",{
  timeout:8000,
},async()=>{
  let hostEpoch=73,connected=0,detached=0,originalKernel=null;
  const relay=createOriginalKernelNativeRelay({
    currentEpoch:()=>hostEpoch,
    onAttach:kernel=>{originalKernel=kernel;connected++;return true;},
    onDetach:()=>{detached++;},
    timeoutMs:1000,
  });
  const info={contract_version:"1.3.0",runtime_version:"0.3.6",
    service_id:"iwxa.workspace.relay",mode:"ready",
    granted_operations:["t1.getWorkspace","t1.getObject",
      "t1.listEventsSince","t1.commitObjectGraph"]};
  const {sessionId}=await relay.exchange({
    verb:"attach",payload:{sessionInfo:info}},hostEpoch);
  assert.equal(connected,1);
  assert.equal(originalKernel.sessionInfo.contract_version,"1.3.0");
  assert.equal(originalKernel.hasOperation("t1.commitObjectGraph"),true);
  const read=originalKernel.getObject("workspace:one","result:one");
  const task=await relay.exchange({verb:"next",payload:{sessionId}},hostEpoch);
  assert.equal(task.kind,"COMMAND");
  assert.equal(task.method,"getObject");
  assert.deepEqual(task.args,["workspace:one","result:one"]);
  assert.deepEqual(await relay.exchange({
    verb:"next",payload:{sessionId}},hostEpoch),{kind:"IDLE"},
    "an in-flight original Kernel command cannot be dispatched twice");
  await assert.rejects(relay.exchange({
    verb:"result",payload:{sessionId:"foreign",id:task.id,ok:true,result:{}}},
    hostEpoch),{code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
  await relay.exchange({verb:"result",payload:{
    sessionId,id:task.id,ok:true,result:{object:{object_id:"result:one"}}}},
  hostEpoch);
  assert.deepEqual(await read,{object:{object_id:"result:one"}});
  const previous=originalKernel;
  const graph=previous.commitObjectGraph({
    workspace_id:"workspace:one",idempotency_key:"a".repeat(64)});
  const next=await relay.exchange({verb:"next",payload:{sessionId}},hostEpoch);
  assert.equal(next.method,"commitObjectGraph");
  // The browser may have committed before it lost its reply. A detached
  // session MUST NOT dispatch a second graph write, even at the same epoch.
  await relay.exchange({verb:"detach",payload:{sessionId}},hostEpoch);
  await assert.rejects(graph,{code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
  const newer=await relay.exchange({verb:"attach",payload:{
    sessionInfo:info}},hostEpoch);
  assert.notEqual(newer.sessionId,sessionId);
  assert.throws(()=>previous.getObject("workspace:one","result:one"),
    {code:"T3_D3_ORIGINAL_KERNEL_NOT_CONNECTED"},
    "old Kernel port must not bind to new session with unchanged Host epoch");
  hostEpoch++;
  await assert.rejects(relay.exchange({
    verb:"next",payload:{sessionId:newer.sessionId}},hostEpoch-1),
    {code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
  assert.equal(relay.attached,false);
  assert.equal(detached,2);
  relay.close();
});
test("original D3 relay closes a native binding completed after its session was revoked",{
  timeout:8000,
},async()=>{
  let nativeReady,releaseNative,attached=false,detaches=0,attempt=0;
  const entered=new Promise(resolve=>{nativeReady=resolve;});
  const gate=new Promise(resolve=>{releaseNative=resolve;});
  const relay=createOriginalKernelNativeRelay({
    currentEpoch:()=>7,
    onAttach:async()=>{
      attempt++;
      if(attempt===1){nativeReady();await gate;}
      // The native owner can finish AFTER the browser session was detached.
      attached=true;
      return true;
    },
    onDetach:()=>{attached=false;detaches++;},
    timeoutMs:1000,
  });
  const sessionInfo={contract_version:"1.3.0",runtime_version:"0.3.6",
    service_id:"iwxa.workspace.relay",mode:"ready",
    granted_operations:["t1.commitObjectGraph","t1.getWorkspace",
      "t1.getObject","t1.listEventsSince"]};
  const first=relay.exchange({verb:"attach",payload:{sessionInfo}},7);
  await entered;
  assert.equal(relay.attached,false,"an unfinished native bind is not live");
  assert.equal(relay.nativeKernel,null);
  relay.invalidate();
  await assert.rejects(relay.exchange({
    verb:"attach",payload:{sessionInfo}},7),
  {code:"T3_D3_ORIGINAL_KERNEL_ATTACH_IN_PROGRESS"},
  "a fresh session must not race an older native onAttach");
  releaseNative();
  await assert.rejects(first,{code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
  assert.equal(attached,false,
    "a native owner that attached after revocation must be detached again");
  assert.ok(detaches>=2,"cleanup occurs both on revoke and after late attach");
  const second=await relay.exchange({verb:"attach",payload:{sessionInfo}},7);
  assert.equal(relay.attached,true);
  assert.equal(attached,true);
  await relay.exchange({verb:"detach",payload:{sessionId:second.sessionId}},7);
  assert.equal(attached,false);
  relay.close();
});
test("D3 native Kernel owner loses APPLY availability after browser vanishes",{
  timeout:8000,
},async()=>{
  let nativeAttached=false,detached=0;
  const relay=createOriginalKernelNativeRelay({
    currentEpoch:()=>71,
    onAttach:()=>{nativeAttached=true;return true;},
    onDetach:()=>{nativeAttached=false;detached++;},
    timeoutMs:4000,idleLeaseMs:1000,
  });
  const sessionInfo={contract_version:"1.3.0",runtime_version:"0.3.6",
    service_id:"iwxa.workspace.relay",mode:"ready",
    granted_operations:["t1.commitObjectGraph","t1.getWorkspace",
      "t1.getObject","t1.listEventsSince"]};
  const {sessionId}=await relay.exchange({
    verb:"attach",payload:{sessionInfo}},71);
  assert.equal(nativeAttached,true);
  assert.equal(relay.attached,true);
  await new Promise(resolve=>setTimeout(resolve,1250));
  assert.equal(relay.attached,false);
  assert.equal(nativeAttached,false);
  assert.equal(detached,1);
  await assert.rejects(relay.exchange({
    verb:"next",payload:{sessionId}},71),
  {code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
  relay.close();
});
test("original D3 Kernel relay uses the SAME authenticated Control route, not another server",{
  timeout:12000,
},async()=>{
  let attached=0,proxy=null;
  const relay=createOriginalKernelNativeRelay({
    currentEpoch:()=>1,
    onAttach:kernel=>{attached++;proxy=kernel;return true;},
    timeoutMs:1000,
  });
  const f=await fixture({originalKernelRelayFor:()=>relay});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const info={contract_version:"1.3.0",runtime_version:"0.3.6",
      service_id:"iwxa.workspace.relay",mode:"ready",
      granted_operations:["t1.commitObjectGraph","t1.getWorkspace",
        "t1.getObject","t1.listEventsSince"]};
    const session=await f.browser.originalKernelRelay("attach",{
      sessionInfo:info});
    assert.match(session.sessionId,/^[A-Za-z0-9_-]{40,128}$/);
    assert.equal(attached,1);
    // An ordinary UI origin cannot use the signer’s Control bearer even
    // if it knows the port, because the actual POST Origin must match
    // the pinned trusted T2 Kernel realm.
    const forged=await fetch(f.origin+"/api/t3/original-kernel",{
      method:"POST",
      headers:{"Origin":"http://127.0.0.1:12001",
        "Authorization":"Bearer "+f.token,
        "Content-Type":"application/json","X-IWXA-Context-Epoch":"1"},
      body:JSON.stringify({verb:"next",payload:{sessionId:session.sessionId}}),
    });
    assert.equal(forged.status,403);
    const workspaceRead=proxy.getWorkspace("workspace:relay");
    const workspaceCommand=await f.browser.originalKernelRelay("next",{
      sessionId:session.sessionId});
    assert.equal(workspaceCommand.method,"getWorkspace");
    assert.deepEqual(workspaceCommand.args,["workspace:relay"]);
    await f.browser.originalKernelRelay("result",{
      sessionId:session.sessionId,id:workspaceCommand.id,ok:true,
      result:{workspace_id:"workspace:relay"}});
    assert.deepEqual(await workspaceRead,{workspace_id:"workspace:relay"});
    const read=proxy.getObject("workspace:relay","result:relay");
    const command=await f.browser.originalKernelRelay("next",{
      sessionId:session.sessionId});
    assert.deepEqual({method:command.method,args:command.args},{
      method:"getObject",args:["workspace:relay","result:relay"]});
    await f.browser.originalKernelRelay("result",{
      sessionId:session.sessionId,id:command.id,ok:true,
      result:{object:{object_id:"result:relay"}}});
    assert.equal((await read).object.object_id,"result:relay");
    await f.browser.originalKernelRelay("detach",{
      sessionId:session.sessionId});
    assert.equal(relay.attached,false);
  }finally{stop();relay.close();await f.close();}
});
test("D3 original Control selects KernelFacade names while independent signed D1 application JIT remains authoritative",{
  timeout:12000,
},async()=>{
  const token=randomBytes(32).toString("base64url");
  let epoch=901,applicationRevision=41,handler=null,reads=0,proofs=0;
  let selectedEpoch=null,selectedRevision=null;
  const issuedDigests=new Map();
  const invalidators=new Set();
  const owner=({scope,operation})=>{
    // Exactly the installed Admin selector, NOT an incoming raw t1.* grant.
    if(scope!=="kernel"||!["getObject","listEventsSince"].includes(operation))
      return null;
    // Original installed D1 owner is pinned to its Control epoch across
    // distinct HTTP requests, not silently re-created on every POST.
    if(selectedEpoch!==epoch){
      selectedEpoch=epoch;selectedRevision=applicationRevision;
      issuedDigests.clear();
    }
    const exactMethod="t1."+operation;
    const digests=issuedDigests.get(operation)??new Set();
    issuedDigests.set(operation,digests);
    const captured=selectedRevision;
    const current=()=> {
      if(captured!==applicationRevision)
        throw Object.assign(Error("T3_D3_SIGNED_KERNEL_OWNER_OR_CONTEXT_CHANGED"),
          {code:"T3_D3_SIGNED_KERNEL_OWNER_OR_CONTEXT_CHANGED"});
      return {kind:"CORP",context_id:"admin-application:one",
        actor_id:"person:reviewer",principal_id:"org:one",role_id:"role:reviewer",
        grant_id:"grant:application",organization_id:"org:one",
        workspace_id:"workspace:one",resource:"workspace:one",
        realm_id:"realm:one",audience:"audience:one",
        purpose:"application",scope_revision:captured};
    };
    let last=null;
    return {
      async currentContext(){reads++;return current();},
      async actionFor(method){
        current();
        if(method!==exactMethod)
          throw Object.assign(Error("T3_D3_KERNEL_OPERATION_NOT_GRANTED"),
            {code:"T3_D3_KERNEL_OPERATION_NOT_GRANTED"});
        return "application.apply";
      },
      async operationDigest({operation:method,input,context}){
        current();
        if(method!==exactMethod)
          throw Object.assign(Error("T3_D3_CONTROL_READ_ONLY_OPERATION_REQUIRED"),
            {code:"T3_D3_CONTROL_READ_ONLY_OPERATION_REQUIRED"});
        const digest=createHash("sha256")
          .update(JSON.stringify({method,input,context})).digest("hex");
        digests.add(digest);
        return digest;
      },
      async authorize(request){
        current();
        if(!digests.has(request?.operationDigest))
          throw Object.assign(Error("T3_D3_CONTROL_READ_ONLY_AUTHORIZATION_REQUIRED"),
            {code:"T3_D3_CONTROL_READ_ONLY_AUTHORIZATION_REQUIRED"});
        digests.delete(request.operationDigest);
        proofs++;
        last={request,decision:{allowed:true,action:"application.apply"}};
        return last.decision;
      },
      verifyDecisionBinding(request,decision){
        current();
        return last?.request===request&&last?.decision===decision;
      },
    };
  };
  const server=createServer((req,res)=>{void handler(req,res);});
  await new Promise((ok,bad)=>{
    server.once("error",bad);server.listen(0,"127.0.0.1",ok);
  });
  const origin="http://127.0.0.1:"+server.address().port;
  handler=createOriginalControlHttpHandler({
    origin,token,currentEpoch:()=>epoch,
    subscribeInvalidation:cb=>{
      invalidators.add(cb);return ()=>invalidators.delete(cb);
    },
    ownerFor:owner,
  });
  const client=createControlLoopbackOwner({origin,token,
    fetchImpl:(url,opts={})=>fetch(url,{
      ...opts,headers:{...opts.headers,Origin:origin},
    }),
  });
  const stop=client.subscribeSignedAccessInvalidation(()=>{});
  try{
    assert.equal(await client.signedKernelAccess("t1.getObject"),null,
      "HTTP must not resolve raw t1.* as a KernelFacade selector");
    assert.equal(await client.signedKernelAccess("putObject"),null,
      "ACCEPT never implies generic Object write");
    const read=await client.signedKernelAccess("getObject");
    const history=await client.signedKernelAccess("listEventsSince");
    assert.ok(read&&history);
    assert.equal(await client.signedKernelAccess("commitObjectGraph"),null,
      "raw browser commit must never bypass separate Human APPLY");
    const context=await read.currentContext();
    assert.equal(context.grant_id,"grant:application");
    assert.equal(context.scope_revision,41);
    assert.notEqual(epoch,context.scope_revision,
      "actual Host epoch and signed application scope remain independent");
    assert.equal(await read.actionFor("t1.getObject"),"application.apply");
    assert.equal(await history.actionFor("t1.listEventsSince"),"application.apply");
    await assert.rejects(read.actionFor("t1.commitObjectGraph"),
      {code:"T3_D3_KERNEL_OPERATION_NOT_GRANTED"});
    await assert.rejects(read.actionFor("t1.putObject"),
      {code:"T3_D3_KERNEL_OPERATION_NOT_GRANTED"});
    const digest=await read.operationDigest({
      operation:"t1.getObject",input:{workspace_id:"workspace:one"},context,
    });
    assert.match(digest,/^[a-f0-9]{64}$/);
    const request={action:"application.apply",grantId:"grant:application",
      resource:"workspace:one",operationDigest:digest};
    const decision=await read.authorize(request);
    assert.equal(read.verifyDecisionBinding(request,decision),true);
    assert.equal(proofs,1);
    assert.ok(reads>=1);
    // A private signed Task changes its ORIGINAL scope while the Control
    // transport epoch is unchanged. The old JIT owner must fail closed.
    applicationRevision++;
    await assert.rejects(read.currentContext(),
      {code:"T3_D3_SIGNED_KERNEL_OWNER_OR_CONTEXT_CHANGED"});
    // A separate Host invalidation revokes all previously selected ports.
    epoch++;
    for(const invalidate of invalidators)invalidate();
    await assert.rejects(read.actionFor("t1.getObject"),
      {code:"STALE_CONTEXT_OPERATION"});
  }finally{stop();server.closeAllConnections();
    await new Promise(ok=>server.close(ok));}
});
test("installed Host Control route denies missing token, forged Origin and stale epoch",async()=>{
  const f=await fixture();
  try{
    const launch=await fetch(f.origin+"/workspace/t3-signed-ui.json");
    assert.equal(launch.status,200);
    const pinned=await launch.json();
    assert.equal(pinned.schema,"IWXA_T3_SIGNED_WORKSPACE_LAUNCH/1");
    assert.equal(pinned.kernel_origin,f.origin);
    assert.notEqual(pinned.ui_origin,f.origin);
    const trusted=await (await fetch(f.origin+"/workspace/t3-kernel-realm.json")).json();
    assert.equal(trusted.ui_origin,pinned.ui_origin);
    assert.equal(trusted.service_id,pinned.service_id);
    // Never allow a second unsigned AppShell on the trusted Kernel origin.
    // Exchange/Lifecycle/Studio are separately built T2 entry points.
    for(const entry of ["/","/workspace/","/workspace/index.html",
      "/workspace/exchange/","/workspace/exchange/index.html",
      "/workspace/lifecycle/","/workspace/studio/",
      "/workspace/isolated-signed-workspace.html"]){
      const response=await fetch(f.origin+entry);
      assert.equal(response.status,403,"must deny raw signed-origin route "+entry);
      assert.equal((await response.json()).error,"T3_D1_RAW_T2_WORKSPACE_DISABLED");
    }
    const missing=await fetch(f.origin+"/api/t3/context-epoch");
    assert.equal(missing.status,401);
    const bad=await fetch(f.origin+"/api/t3/owner",{
      method:"POST",headers:{
        Authorization:"Bearer "+f.token,Origin:"https://attacker.example",
        "Content-Type":"application/json","X-IWXA-Context-Epoch":"1",
      },body:JSON.stringify({scope:"kernel",operation:"putObject",verb:"select"}),
    });
    assert.equal(bad.status,403);
    const stale=await fetch(f.origin+"/api/t3/owner",{
      method:"POST",headers:{
        Authorization:"Bearer "+f.token,Origin:f.origin,
        "Content-Type":"application/json","X-IWXA-Context-Epoch":"0",
      },body:JSON.stringify({scope:"kernel",operation:"putObject",verb:"select"}),
    });
    assert.equal(stale.status,403);
    assert.equal((await stale.json()).error,"STALE_CONTEXT_OPERATION");
    const denied=await fetch(f.origin+"/api/t3/owner",{
      method:"POST",headers:{
        Authorization:"Bearer "+f.token,Origin:f.origin,
        "Content-Type":"application/json","X-IWXA-Context-Epoch":"1",
      },body:JSON.stringify({scope:"kernel",operation:"other",verb:"select"}),
    });
    assert.deepEqual(await denied.json(),{available:false,contextEpoch:1});
    assert.equal(f.calls.length,0);
  }finally{await f.close();}
});

test("original Control denies an in-flight GET when the signed Host rotates its bearer",{
  timeout:10000,
},async()=>{
  const first=randomBytes(32).toString("base64url");
  const second=randomBytes(32).toString("base64url");
  let active=first,resolveSuspended,waitOnce=true;
  let handler=null;
  const server=createServer((request,response)=>{
    void handler(request,response);
  });
  await new Promise((ok,bad)=>{
    server.once("error",bad);server.listen(0,"127.0.0.1",ok);
  });
  const origin="http://127.0.0.1:"+server.address().port;
  handler=createOriginalControlHttpHandler({
    origin,token:first,readToken:()=>active,
    currentEpoch:async()=>{
      if(waitOnce){
        waitOnce=false;
        return await new Promise(ok=>{resolveSuspended=ok;});
      }
      return 2;
    },
    subscribeInvalidation:()=>()=>{},
    ownerFor:()=>null,
  });
  const get=async bearer=>fetch(origin+"/api/t3/context-epoch",{
    headers:{Authorization:"Bearer "+bearer},
  });
  try{
    const pending=get(first);
    while(typeof resolveSuspended!=="function")
      await new Promise(ok=>setImmediate(ok));
    // The old client passed its first token check, but cannot read the
    // newly selected subject's epoch after awaiting original Host state.
    active=second;
    resolveSuspended(1);
    const stale=await pending;
    assert.equal(stale.status,403);
    assert.equal((await stale.json()).error,"T3_D1_CONTROL_SESSION_ROTATED");
    assert.equal((await get(first)).status,401);
    const fresh=await get(second);
    assert.equal(fresh.status,200);
    assert.equal((await fresh.json()).contextEpoch,2);
    console.log("T3_D1_ORIGINAL_CONTROL_INFLIGHT_BEARER_ROTATION_PASS");
  }finally{
    server.closeAllConnections();
    await new Promise(ok=>server.close(()=>ok()));
  }
});


test("installed Admin D3 Browser Control is read-only even if native Kernel Apply becomes available",{
  timeout:12000,
},async()=>{
  // The private Admin owner gives Control a narrow projection of the
  // SAME Reconciliation. It never grants browser Accept/Reject or APPLY.
  let signedReceipts=0,nativeDispatch=0;
  const denied=code=>Object.assign(Error(code),{code});
  const browserPort=Object.freeze({
    receive:async()=>({status:"RECEIVED_NOT_APPLIED"}),
    preview:async()=>({status:"VERIFIED"}),
    receipt:async()=>{signedReceipts++;return {found:false};},
    inspectAcceptedApplication:async()=>({status:"CANDIDATE_REQUIRES_INDEPENDENT_HOST_AUTHORIZATION"}),
    accept:async()=>{throw denied("T3_D3_NATIVE_HUMAN_REVIEW_REQUIRED");},
    reject:async()=>{throw denied("T3_D3_NATIVE_HUMAN_REVIEW_REQUIRED");},
  });
  const f=await fixture({reconciliationPortFor:()=>browserPort});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    assert.deepEqual(await f.browser.reconciliationRequest("available"),
      {available:true,applyAvailable:false,recoverAvailable:false});
    const token={operationId:"d3:test",packageSha256:"a".repeat(64)};
    assert.equal((await f.browser.reconciliationRequest("receipt",token)).found,false);
    assert.equal(signedReceipts,1);
    await assert.rejects(f.browser.reconciliationRequest("accept",{
      operationId:"d3:browser-attempt",packageSha256:"b".repeat(64),
      previewDigest:"c".repeat(64),
    }),{code:"T3_D3_NATIVE_HUMAN_REVIEW_REQUIRED"});
    await assert.rejects(f.browser.reconciliationRequest("reject",{
      operationId:"d3:browser-reject",packageSha256:"b".repeat(64),
      previewDigest:"c".repeat(64),reason:"Browser cannot be a native review",
    }),{code:"T3_D3_NATIVE_HUMAN_REVIEW_REQUIRED"});
    const exactTarget={consumerId:"IWXA_ADMIN_CENTER",
      processId:"process:one",processVersion:"1.0.0",
      purpose:"result.apply",subjectId:"org:one",
      workspaceId:"ws:personal",dataRootId:"root:one"};
    await assert.rejects(f.browser.reconciliationRequest("applyAccepted",{
      acceptanceId:"a".repeat(64),revisionIds:["b".repeat(64)],
      target:exactTarget,
    }),{code:"T3_D3_ORIGINAL_APPLY_OWNER_REQUIRED"});
    await assert.rejects(f.browser.reconciliationRequest("recoverApplied",{
      acceptanceId:"a".repeat(64),revisionIds:["b".repeat(64)],
      target:exactTarget,
    }),{code:"T3_D3_ORIGINAL_APPLY_RECOVERY_UNAVAILABLE"});
    assert.equal(nativeDispatch,0,
      "only a separate installed Center native action can dispatch APPLY");
  }finally{stop();await f.close();}
});
test("original native D3 recipient uses the existing signed Control HTTP and isolated carrier",{
  timeout:12000
},async()=>{
  // Transport qualification only: a synthetic port verifies wire continuity.
  // Genuine native OfflinePackageReconciler, Human Review and Kernel are
  // supplied by the installed product, never by this HTTP regression.
  const events=[];
  const originalPort={
    receive:async bytes=>{
      events.push({kind:"receive",bytes:[...bytes]});
      return {transportReceipt:{state:"RECEIVED"},acceptanceState:"NOT_ACCEPTED"};
    },
    receipt:async (operationId,packageSha256)=>{
      events.push({kind:"receipt",operationId,packageSha256});
      return {found:true,receipt:{operationId,packageSha256,acceptanceState:"ACCEPTED"},
        kernelApplication:"NOT_ATTESTED_BY_RECONCILIATION_RECEIPT"};
    },
    preview:async digest=>{
      events.push({kind:"preview",digest});
      return {packageSha256:digest,allowedAction:"EXPLICIT_ACCEPT_ONLY"};
    },
    accept:async payload=>{
      events.push({kind:"accept",payload});
      // Original recipient may commit its ACCEPT but lose the subsequent
      // durable receipt readback; the browser must never replay that write.
      if(payload.operationId==="review:uncertain")
        throw Object.assign(new Error("ORIGINAL_ACK_LOST"),{
          code:"T3_D3_ORIGINAL_DECISION_READBACK_NOT_CONFIRMED"});
      return {acceptanceState:"ACCEPTED",kernelApplication:"NOT_APPLIED"};
    },
    reject:async payload=>{
      events.push({kind:"reject",payload});
      return {acceptanceState:"REJECTED",kernelApplication:"NOT_APPLIED"};
    },
    inspectAcceptedApplication:async payload=>{
      events.push({kind:"inspect",payload});
      return {status:"CANDIDATE_REQUIRES_INDEPENDENT_HOST_AUTHORIZATION"};
    },
    applyAccepted:async payload=>{
      events.push({kind:"apply",payload});
      return {kernelWriteReadback:"OWNER_UNCONFIRMED"};
    },
    recoverApplied:async payload=>{
      events.push({kind:"recover-apply",payload});
      return {status:"ORIGINAL_KERNEL_APPLY_READBACK_CONFIRMED",
        kernelWriteReadback:"CONFIRMED",automaticRetryAllowed:false};
    },
  };
  const f=await fixture({reconciliationPortFor:()=>originalPort});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    // A real native D3-only reviewer has separate ACCEPTANCE authority.
    // No implicit signed Workspace READ is issued, but its authenticated
    // Reconciliation port must remain available in the same trusted session.
    assert.equal(await f.browser.signedKernelAccess("getWorkspace"),null);
    assert.deepEqual(await f.browser.reconciliationRequest("available"),
      {available:true,applyAvailable:true,recoverAvailable:true});
    const archive=Uint8Array.from([0,1,2,3,251,253,254,255]);
    const incoming=await f.browser.reconciliationRequest("receive",{bytes:archive});
    assert.equal(incoming.acceptanceState,"NOT_ACCEPTED");
    assert.deepEqual(events[0],{kind:"receive",bytes:[...archive]});
    const digest="b".repeat(64);
    assert.equal((await f.browser.reconciliationRequest("preview",
      {packageSha256:digest})).packageSha256,digest);
    const accepted=await f.browser.reconciliationRequest("accept",{
      packageSha256:digest,previewDigest:"c".repeat(64),
      operationId:"review:one",decisionBy:"actor:one",
    });
    assert.equal(accepted.kernelApplication,"NOT_APPLIED");
    assert.equal(events.filter(e=>e.kind==="apply").length,0);
    const recovered=await f.browser.reconciliationRequest("receipt",{
      operationId:"review:one",packageSha256:digest,
    });
    assert.equal(recovered.receipt.operationId,"review:one");
    assert.equal(recovered.kernelApplication,
      "NOT_ATTESTED_BY_RECONCILIATION_RECEIPT");
    assert.equal(events.filter(e=>e.kind==="accept").length,1);
    // The Control, not only a React button, blocks a second original
    // Reconciliation dispatch for the same decision operation ID.
    await assert.rejects(f.browser.reconciliationRequest("accept",{
      packageSha256:digest,previewDigest:"c".repeat(64),
      operationId:"review:one",decisionBy:"actor:one",
    }),{code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.reconciliationRequest("reject",{
      packageSha256:digest,previewDigest:"c".repeat(64),
      operationId:"review:one",decisionBy:"actor:one",
    }),{code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    assert.equal(events.filter(e=>e.kind==="accept").length,1);
    assert.equal(events.filter(e=>e.kind==="reject").length,0);
    await assert.rejects(f.browser.reconciliationRequest("accept",{
      packageSha256:digest,previewDigest:"c".repeat(64),
      operationId:"review:uncertain",decisionBy:"actor:one",
    }),{code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    const afterLostAck=await f.browser.reconciliationRequest("receipt",{
      operationId:"review:uncertain",packageSha256:digest,
    });
    assert.equal(afterLostAck.found,true);
    assert.equal(afterLostAck.receipt.operationId,"review:uncertain");
    assert.equal(events.filter(e=>e.kind==="accept").length,2,
      "no automatic ACCEPT replay after readback failure");
    await assert.rejects(f.browser.reconciliationRequest("accept",{
      packageSha256:digest,previewDigest:"c".repeat(64),
      operationId:"review:uncertain",decisionBy:"actor:one",
    }),{code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    assert.equal(events.filter(e=>e.kind==="accept").length,2);
    const d3Target={consumerId:"IWXA_ADMIN_CENTER",
      processId:"process:one",processVersion:"1.0.0",
      purpose:"result.apply",subjectId:"org:one",
      workspaceId:"ws:personal",dataRootId:"root:one"};
    const apply=await f.browser.reconciliationRequest("applyAccepted",{
      acceptanceId:"a".repeat(64),revisionIds:[digest],target:d3Target,
    });
    assert.equal(apply.kernelWriteReadback,"OWNER_UNCONFIRMED");
    const recoveredApply=await f.browser.reconciliationRequest("recoverApplied",{
      acceptanceId:"a".repeat(64),revisionIds:[digest],target:d3Target,
    });
    assert.equal(recoveredApply.status,"ORIGINAL_KERNEL_APPLY_READBACK_CONFIRMED");
    assert.equal(recoveredApply.automaticRetryAllowed,false);
    assert.equal(events.filter(e=>e.kind==="apply").length,1,
      "read-only recovery must not call original APPLY a second time");
    await assert.rejects(f.browser.reconciliationRequest("applyAccepted",{
      acceptanceId:"a".repeat(64),revisionIds:[digest],target:d3Target,
    }),{code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    assert.equal(events.filter(e=>e.kind==="apply").length,1);
    assert.equal(events.filter(e=>e.kind==="recover-apply").length,1);
    // Ordinary untrusted pages cannot invoke native Reconciliation even
    // with the bearer unless they originate at the pinned Kernel origin.
    const forged=await fetch(f.origin+"/api/t3/reconciliation",{
      method:"POST",headers:{Authorization:"Bearer "+f.token,
        Origin:"https://untrusted.example","Content-Type":"application/json",
        "X-IWXA-Context-Epoch":"1"},
      body:JSON.stringify({verb:"preview",payload:{packageSha256:digest}}),
    });
    assert.equal(forged.status,403);
    assert.equal(events.filter(e=>e.kind==="preview").length,1);
    const stale=await fetch(f.origin+"/api/t3/reconciliation",{
      method:"POST",headers:{Authorization:"Bearer "+f.token,
        Origin:f.origin,"Content-Type":"application/json",
        "X-IWXA-Context-Epoch":"0"},
      body:JSON.stringify({verb:"preview",payload:{packageSha256:digest}}),
    });
    assert.equal(stale.status,403);
    assert.equal(events.filter(e=>e.kind==="preview").length,1);
    console.log("T3_D3_ORIGINAL_NATIVE_RECIPIENT_CONTROL_CARRIER_PASS");
  }finally{stop();await f.close();}
});


test("original D3 accepts a real-size carrier above the former 16 MiB limit",{
  timeout:45000,
},async()=>{
  const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
  const bytes=Buffer.alloc(16*1024*1024+1,0x5a);
  let received=0;
  const port={
    receive:async raw=>{
      received=raw.byteLength;
      assert.equal(createHash("sha256").update(raw).digest("hex"),
        createHash("sha256").update(bytes).digest("hex"));
      return {transportReceipt:{packageSha256:sha(raw)},
        acceptanceState:"NOT_ACCEPTED",kernelApplication:"NOT_APPLIED"};
    },
    preview:async()=>null,receipt:async()=>null,
    accept:async()=>null,reject:async()=>null,
    inspectAcceptedApplication:async()=>null,
  };
  const f=await fixture({reconciliationPortFor:()=>port});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const answer=await f.browser.reconciliationRequest("receive",{bytes});
    assert.equal(answer.transportReceipt.packageSha256,sha(bytes));
    assert.equal(received,bytes.byteLength);
  }finally{stop();await f.close();}
});

test("D7 signed native age/Publisher roundtrip stays on original Control and never exposes custody",{
  timeout:12000,
},async()=>{
  const archive=Uint8Array.from([80,75,3,4,1,2,3,4,5,6]);
  const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
  const originalAge=Uint8Array.from([
    ...new TextEncoder().encode("age-encryption.org/v1\n"),9,8,7,6,
  ]);
  const subject={holderId:"holder:installed",recipientId:"recipient:installed",
    subjectType:"PERSON",bindingEpoch:"epoch:installed:one"};
  let ageSealCount=0,ageOpenCount=0,applyCount=0,exportApprovals=0;
  let actualRecipients=["recipient:installed","recipient:independent"];
  const saved=new Map();
  const nativeD7PortFor=async()=>({
    ageOwner:{
      maxArchiveBytes:32*1024*1024,
      currentRecipient:async()=>({recipientId:"recipient:installed",
        bindingEpoch:"epoch:installed:one",privateKey:"NEVER_TO_WEB"}),
      prepareSeal:async input=>({
        format:"age-encryption.org/v1",status:"READY",
        recipientIds:[...actualRecipients],
        suppliedWorkspace:input.workspaceId,
      }),
      seal:async input=>{ageSealCount++;
        assert.deepEqual([...input.archiveBytes],[...archive]);
        return {format:"age-encryption.org/v1",archiveSha256:sha(archive),
          recipientIds:input.recipientIds,ciphertext:originalAge};},
      open:async input=>{ageOpenCount++;
        assert.deepEqual([...input.ciphertext],[...originalAge]);
        assert.equal(input.recipientId,"recipient:installed");
        return {format:"age-encryption.org/v1",status:"OPENED_VERIFIED",
          verified:true,recipientId:input.recipientId,
          archiveSha256:sha(archive),archiveBytes:archive,
          nativeIdentity:"NEVER_TO_WEB"};},
    },
    authorizeAgeSeal:async args=>{
      exportApprovals++;
      assert.equal(args.workspaceId,"ws:personal");
      assert.equal(args.archiveSha256,sha(archive));
      return true;
    },
    publisherHolder:{
      currentSubject:async()=>({...subject,privateCredential:"NEVER_TO_WEB"}),
      inspect:async input=>({
        kind:input.kind,packageSha256:input.packageSha256,
        previewDigest:"a".repeat(64),holderId:subject.holderId,
        recipientId:subject.recipientId,
        publisherId:"publisher:original",issuerAuthorityId:"issuer:original",
        operationId:"op:license",licenseId:"license:one",stage:"READY",
        publisherSignatureVerified:true,pinnedPublisherTrusted:true,
        secretSigner:"NEVER_TO_WEB",
      }),
      apply:async input=>{applyCount++;
        saved.set(input.operationId,{kind:input.kind,
          operationId:input.operationId,packageSha256:input.packageSha256,
          holderId:subject.holderId,recipientId:subject.recipientId,
          issuerAuthorityId:"issuer:original",licenseId:"license:one",
          state:"COMMITTED"});},
      receipt:async query=>saved.get(query.operationId)??null,
      statusReadback:async query=>{
        const record=saved.get(query.operationId);
        return record?{...record,persisted:true,statusSequenceFloor:7,
          privateStatusVault:"NEVER_TO_WEB"}:null;},
    },
    confirmPublisherApply:async()=>true,
  });
  const f=await fixture({nativeD7PortFor});
  const unsubscribe=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const available=await f.browser.nativeD7Request("available");
    assert.deepEqual(available,{ageOpen:true,ageSeal:true,
      ageNativeImport:false,ageNativeReadback:false,
      publisher:true,maxArchiveBytes:32*1024*1024});
    const recipient=await f.browser.nativeD7Request("age.currentRecipient");
    assert.deepEqual(recipient,{recipientId:"recipient:installed",
      bindingEpoch:"epoch:installed:one"});
    const encrypted=await f.browser.nativeD7Request("age.seal",{
      archiveBytes:archive,archiveSha256:sha(archive),
      recipientIds:["recipient:installed","recipient:independent"],
      workspaceId:"ws:personal",
    });
    assert.deepEqual([...encrypted.ciphertext],[...originalAge]);
    assert.equal(exportApprovals,1);
    assert.equal(ageSealCount,1);
    // Original native age and the existing D7 port both support 2..16
    // distinct trusted recipients, not just the two qualification roots.
    actualRecipients=["recipient:installed","recipient:independent",
      "recipient:third"];
    const multi=await f.browser.nativeD7Request("age.seal",{
      archiveBytes:archive,archiveSha256:sha(archive),
      recipientIds:["recipient:installed","recipient:independent",
        "recipient:third"],workspaceId:"ws:personal",
    });
    assert.equal(multi.recipientIds.length,3);
    assert.equal(ageSealCount,2);
    // A client cannot silently substitute an older or different recipient
    // list even when its source Workspace grant is valid.
    await assert.rejects(f.browser.nativeD7Request("age.seal",{
      archiveBytes:archive,archiveSha256:sha(archive),
      recipientIds:["recipient:installed","recipient:independent"],
      workspaceId:"ws:personal",
    }),{code:"T3_D7_NATIVE_RECIPIENT_PLAN_CHANGED"});
    assert.equal(ageSealCount,2);
    assert.equal(exportApprovals,2);
    const opened=await f.browser.nativeD7Request("age.open",{
      ciphertext:originalAge,recipientId:"recipient:installed",
    });
    assert.deepEqual([...opened.archiveBytes],[...archive]);
    assert.equal(ageOpenCount,1);
    assert.equal(Object.hasOwn(opened,"nativeIdentity"),false);
    const nativeSubject=await f.browser.nativeD7Request("publisher.currentSubject");
    assert.deepEqual(nativeSubject,subject);
    const inspected=await f.browser.nativeD7Request("publisher.inspect",{
      kind:"LICENSE",archiveBytes:archive,packageSha256:sha(archive),
      subject:nativeSubject,
    });
    assert.equal(inspected.publisherSignatureVerified,true);
    assert.equal(Object.hasOwn(inspected,"secretSigner"),false);
    await f.browser.nativeD7Request("publisher.apply",{
      kind:"LICENSE",archiveBytes:archive,packageSha256:sha(archive),
      previewDigest:"a".repeat(64),operationId:"op:license",
      subject:nativeSubject,
    });
    const query={kind:"LICENSE",operationId:"op:license",
      packageSha256:sha(archive),holderId:subject.holderId,
      recipientId:subject.recipientId};
    const receipt=await f.browser.nativeD7Request("publisher.receipt",query);
    const readback=await f.browser.nativeD7Request("publisher.statusReadback",query);
    assert.equal(receipt.state,"COMMITTED");
    assert.equal(readback.persisted,true);
    assert.equal(Object.hasOwn(readback,"privateStatusVault"),false);
    assert.equal(applyCount,1);
    // A duplicated native HTTP request or cold-open retry cannot apply
    // the same original operationId again, even after the UI is replaced.
    const duplicate=await f.browser.nativeD7Request("publisher.apply",{
      kind:"LICENSE",archiveBytes:archive,packageSha256:sha(archive),
      previewDigest:"a".repeat(64),operationId:"op:license",
      subject:nativeSubject,
    });
    assert.equal(duplicate.acknowledged,true);
    assert.equal(duplicate.recovered,true);
    assert.equal(applyCount,1);
    await assert.rejects(f.browser.nativeD7Request("publisher.apply",{
      kind:"LICENSE",archiveBytes:archive,packageSha256:sha(archive),
      previewDigest:"b".repeat(64),operationId:"op:license",
      subject:nativeSubject,
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(applyCount,1);
    await assert.rejects(f.browser.nativeD7Request("publisher.receipt",{
      ...query,holderId:"holder:someone-else",
    }),{code:"T3_D7_ORIGINAL_NATIVE_HOLDER_CHANGED"});
    // Untrusted windows have neither the kernel-origin Origin nor the SSE
    // session, even if an attacker knows the public local HTTP address.
    const forged=await fetch(f.origin+"/api/t3/native-d7",{
      method:"POST",headers:{Authorization:"Bearer "+f.token,
        Origin:"http://127.0.0.1:3333","Content-Type":"application/json",
        "X-IWXA-Context-Epoch":"1"},
      body:JSON.stringify({verb:"publisher.currentSubject",payload:{}}),
    });
    assert.equal(forged.status,403);
    const stale=await fetch(f.origin+"/api/t3/native-d7",{
      method:"POST",headers:{Authorization:"Bearer "+f.token,
        Origin:f.origin,"Content-Type":"application/json",
        "X-IWXA-Context-Epoch":"0"},
      body:JSON.stringify({verb:"publisher.currentSubject",payload:{}}),
    });
    assert.equal(stale.status,403);
  }finally{unsubscribe();await f.close();}
});

test("D7 native age refuses decrypted bytes if installed recipient changes mid-open",async()=>{
  const ciphertext=Uint8Array.from([
    ...new TextEncoder().encode("age-encryption.org/v1\n"),1,2,3,4]);
  let identityEpoch="epoch:first";
  const owner=()=>({ageOwner:{
    currentRecipient:async()=>({
      recipientId:"recipient:installed",bindingEpoch:identityEpoch}),
    open:async()=>{identityEpoch="epoch:changed";
      return {format:"age-encryption.org/v1",status:"OPENED_VERIFIED",
        verified:true,recipientId:"recipient:installed",
        archiveSha256:"a".repeat(64),
        archiveBytes:Uint8Array.of(80,75,3,4,1,2,3,4)};
    },
  }});
  const f=await fixture({nativeD7PortFor:owner});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const available=await f.browser.nativeD7Request("available");
    assert.equal(available.ageOpen,true);
    assert.equal(available.publisher,false);
    await assert.rejects(f.browser.nativeD7Request("age.open",{
      ciphertext,recipientId:"recipient:installed",
    }),{code:"T3_D7_ORIGINAL_NATIVE_RECIPIENT_CHANGED"});
  }finally{stop();await f.close();}
});

test("D6 original Control connects installed signed Result port without sending source Object",async()=>{
  const reference={workspace_id:"ws:personal",object_id:"result:001",
    schema_id:"original-result",revision:3};
  let writes=0;
  let recorded=false;
  // Transport-only fixture: the real installed product must supply a port
  // built with createTrustedNativeContinuation and original signed Kernel.
  const nativeD6PortFor=async()=>({
    preview:async input=>({status:recorded?"RECOVER_ONLY":"AVAILABLE",
      operationId:"op:native:one",recipientId:"recipient:atlas",reference:input}),
    continueSelected:async input=>{
      writes++;
      recorded=true;
      return {status:"OWNER_READBACK_CONFIRMED",operationId:"op:native:one",
        recipientId:"recipient:atlas",resultRef:"result:atlas:one",reference:input,
        internalCredential:"NEVER_TO_UI",sourceObject:{secret:"NEVER_TO_UI"}};
    },
    recover:async input=>({status:recorded?"OWNER_READBACK_CONFIRMED":"OUTCOME_UNKNOWN",
      operationId:"op:native:one",recipientId:"recipient:atlas",
      resultRef:recorded?"result:atlas:one":undefined,reference:input}),
  });
  const f=await fixture({nativeD6PortFor});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    assert.deepEqual(await f.browser.nativeD6Request("available",{}),
      {available:true});
    const preview=await f.browser.nativeD6Request("preview",{reference});
    assert.equal(preview.status,"AVAILABLE");
    assert.deepEqual(preview.reference,reference);
    const delivered=await f.browser.nativeD6Request("continueSelected",{reference});
    assert.equal(delivered.status,"OWNER_READBACK_CONFIRMED");
    assert.equal(delivered.resultRef,"result:atlas:one");
    assert.equal(Object.hasOwn(delivered,"internalCredential"),false);
    assert.equal(Object.hasOwn(delivered,"sourceObject"),false);
    assert.equal(writes,1);
    assert.equal((await f.browser.nativeD6Request("recover",{reference})).status,
      "OWNER_READBACK_CONFIRMED");
    // A second direct HTTP call must NOT dispatch a second native write,
    // even if the installed factory reconstructs a fresh D6 port each time.
    const second=await f.browser.nativeD6Request("continueSelected",{reference});
    assert.equal(second.status,"OUTCOME_UNKNOWN");
    assert.equal(writes,1);
    await assert.rejects(f.browser.nativeD6Request("preview",{
      reference:{...reference,revision:0},
    }),{code:"T3_D6_SELECTED_REFERENCE_INVALID"});
    // Native dispatch never began: authenticated original validation
    // refuses the bad revision without pretending a native ACK was lost.
    await assert.rejects(f.browser.nativeD6Request("continueSelected",{
      reference:{...reference,revision:0},
    }),{code:"T3_D6_SELECTED_REFERENCE_INVALID",outcome:"DENIED"});
    assert.equal(writes,1);
    const forged=await fetch(f.origin+"/api/t3/native-d6",{
      method:"POST",headers:{Authorization:"Bearer "+f.token,
        Origin:"http://127.0.0.1:3000","Content-Type":"application/json",
        "X-IWXA-Context-Epoch":"1"},
      body:JSON.stringify({verb:"preview",payload:{reference}}),
    });
    assert.equal(forged.status,403);
  }finally{stop();await f.close();}
});

test("D6 original Control preserves owner DENIED without granting native replay",async()=>{
  const reference={workspace_id:"ws:personal",object_id:"result:denied",
    schema_id:"original-result",revision:3};
  let writes=0;
  const denied=(code)=>Object.assign(new Error(code),{code,outcome:"DENIED"});
  const f=await fixture({nativeD6PortFor:async()=>({
    preview:async input=>({status:"AVAILABLE",recipientId:"recipient:atlas",
      operationId:"op:native:denied",reference:input}),
    continueSelected:async()=>{writes++;
      throw denied("ATLAS_T3_PROJECT_WRITE_NOT_AUTHORIZED");},
    recover:async()=>{throw denied("ATLAS_T3_PROJECT_READ_NOT_AUTHORIZED");},
  })});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    await assert.rejects(f.browser.nativeD6Request("continueSelected",{reference}),
      {code:"ATLAS_T3_PROJECT_WRITE_NOT_AUTHORIZED",outcome:"DENIED"});
    assert.equal(writes,1);
    assert.equal((await f.browser.nativeD6Request("preview",{reference}))
      .status,"RECOVER_ONLY","even a rebuilt READY native port cannot reopen dispatch");
    // An authenticated DENIED is not permission to send again: a write may
    // already be durable while its readback is forbidden by native owner.
    assert.equal((await f.browser.nativeD6Request("continueSelected",{reference}))
      .status,"OUTCOME_UNKNOWN");
    assert.equal(writes,1);
    await assert.rejects(f.browser.nativeD6Request("recover",{reference}),
      {code:"ATLAS_T3_PROJECT_READ_NOT_AUTHORIZED",outcome:"DENIED"});
  }finally{stop();await f.close();}

  let unknownWrites=0;
  const unknown=await fixture({nativeD6PortFor:async()=>({
    preview:async input=>({status:"AVAILABLE",recipientId:"recipient:atlas",
      operationId:"op:native:unknown",reference:input}),
    continueSelected:async()=>{unknownWrites++;
      throw Object.assign(new Error("unclassified native IPC failure"),
        {code:"ATLAS_T3_IPC_UNAVAILABLE"});},
    recover:async()=>({status:"OUTCOME_UNKNOWN"}),
  })});
  const close=unknown.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    await assert.rejects(unknown.browser.nativeD6Request("continueSelected",{reference}),
      {code:"T3_D6_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(unknownWrites,1);
    assert.equal((await unknown.browser.nativeD6Request("preview",{reference}))
      .status,"RECOVER_ONLY");
    assert.equal((await unknown.browser.nativeD6Request("continueSelected",{reference}))
      .status,"OUTCOME_UNKNOWN");
    assert.equal(unknownWrites,1);
  }finally{close();await unknown.close();}
});

test("D7 installed age verifies and previews original Kernel without returning decrypted .iwxa to WebView",async()=>{
  const cipher=Uint8Array.from([
    ...new TextEncoder().encode("age-encryption.org/v1\n"),1,2,3,4]);
  const archiveSha256="c".repeat(64);
  let opened=0,imports=0,cancels=0,receiptSemantic="sem:one";
  let signalCommitStarted,releaseCommit,signalCancelStarted,releaseCancel;
  const commitStarted=new Promise(resolve=>{signalCommitStarted=resolve;});
  const commitMayFinish=new Promise(resolve=>{releaseCommit=resolve;});
  const cancelStarted=new Promise(resolve=>{signalCancelStarted=resolve;});
  const cancelMayFinish=new Promise(resolve=>{releaseCancel=resolve;});
  const nativeD7PortFor=async()=>({ageOwner:{
    currentRecipient:async()=>({recipientId:"recipient:installed",
      bindingEpoch:"epoch:installed:one",privateKey:"NEVER_TO_WEB"}),
    // A real installed native owner keeps the decrypted .iwxa behind its
    // original Kernel; there is NO raw open() API in the public port.
    previewInOriginalKernel:async input=>{
      opened++;
      assert.equal(input.recipientId,"recipient:installed");
      assert.deepEqual([...input.ciphertext],[...cipher]);
      return {status:"KERNEL_PREVIEW_READY",
        recipientId:"recipient:installed",archiveSha256,
        archiveBytes:Uint8Array.of(80,75,3,4),
        privateKey:"NOT_FOR_UI",
        handle:{preview_token:opened===1?"tok:native:one":
          opened===2?"tok:native:unused":
          opened===3?"tok:native:cancel-first":"tok:native:semantic:wrong",
          package_digest:"digest:one",
          semantic_digest:"sem:one",expires_at:"2099-01-01T00:00:00Z",
          allowed_modes:["new-workspace"],
          preview:{workspaces:[],objects:[],warnings:[]},
          originalPrivateArchive:"NOT_FOR_UI"},
      };
    },
    commitInOriginalKernel:async input=>{
      imports++;
      signalCommitStarted();
      await commitMayFinish;
      return {
      import_id:"import:native:one",format:"iwxa.import.receipt",
      format_version:"1.0",package_digest:input.package_digest,
      semantic_digest:receiptSemantic,mode:input.plan.mode,
      conflict_policy:"fail",committed_at:"2026-11-15T00:00:00Z",
      applied:{workspaces:1,objects_inserted:0,objects_updated:0,
        objects_skipped:0,events:0,relations:0,assets:0,
        schemas_inserted:0,schemas_reused:0,schemas_rejected:0},
      skipped_conflicts:[],workspace_id_map:{},
      excluded_by_permission:{workspaces:0,objects:0,events:0,
        relations:0,assets:0},
      };
    },
    cancelInOriginalKernel:async input=>{
      if(input.preview_token==="tok:native:cancel-first"){
        cancels++;
        signalCancelStarted();
        await cancelMayFinish;
      }
      return true;
    },
  },authorizeAgeImportCommit:async()=>true});
  const f=await fixture({nativeD7PortFor});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const availability=await f.browser.nativeD7Request("available");
    assert.equal(availability.ageNativeImport,true);
    assert.equal(availability.ageNativeReadback,false);
    assert.equal(availability.ageOpen,true,"native import available without raw open");
    await assert.rejects(f.browser.nativeD7Request("age.open",{
      ciphertext:cipher,recipientId:"recipient:installed",
    }),{code:"T3_D7_NATIVE_PLAINTEXT_PRIVATE"});
    const result=await f.browser.nativeD7Request("age.previewImport",{ciphertext:cipher});
    assert.equal(result.status,"KERNEL_PREVIEW_READY");
    assert.equal(result.handle.preview_token,"tok:native:one");
    assert.equal(result.archiveSha256,archiveSha256);
    const plan={mode:"new-workspace",include_workspaces:[]};
    const request={preview_token:result.handle.preview_token,
      package_digest:result.handle.package_digest,plan};
    // The native Control must not commit or cancel original Kernel tokens
    // that were never issued through its verified age preview.
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",{
      ...request,preview_token:"tok:plain:foreign",
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.nativeD7Request("age.cancelImport",{
      preview_token:"tok:plain:foreign",
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",{
      ...request,package_digest:"digest:tampered",
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",{
      ...request,plan:{...plan,mode:"merge"},
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(imports,0);
    const first=f.browser.nativeD7Request("age.commitImport",request);
    await commitStarted;
    // Even when the installed product reconstructs its native owner for
    // every HTTP request, a second native write and a racing cancel cannot
    // pass while the first original Kernel commit is pending.
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",request),
      {code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.nativeD7Request("age.cancelImport",{
      preview_token:result.handle.preview_token,
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(imports,1);
    releaseCommit();
    const committed=await first;
    assert.equal(committed.format,"iwxa.import.receipt");
    assert.equal(committed.import_id,"import:native:one");
    assert.equal(committed.package_digest,"digest:one");
    // A lost ACK would otherwise permit a second write. After original
    // commit, only an independent original Kernel readback can establish
    // the outcome; this Control never re-dispatches that preview token.
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",request),
      {code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(imports,1);
    const unused=await f.browser.nativeD7Request("age.previewImport",{
      ciphertext:cipher,
    });
    assert.equal(unused.handle.preview_token,"tok:native:unused");
    const cancelled=await f.browser.nativeD7Request("age.cancelImport",{
      preview_token:unused.handle.preview_token,
    });
    assert.equal(cancelled.cancelled,true);
    // Cancellation started FIRST must exclude a racing native commit.
    // Otherwise the original Kernel can cancel and then import the same
    // preview during the first cancellation's pending acknowledgement.
    const pending=await f.browser.nativeD7Request("age.previewImport",{
      ciphertext:cipher,
    });
    assert.equal(pending.handle.preview_token,"tok:native:cancel-first");
    const cancelFirst=f.browser.nativeD7Request("age.cancelImport",{
      preview_token:pending.handle.preview_token,
    });
    await cancelStarted;
    const afterCancelRequest={...request,preview_token:"tok:native:cancel-first"};
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",
      afterCancelRequest),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(imports,1);
    releaseCancel();
    assert.deepEqual(await cancelFirst,{cancelled:true});
    assert.equal(cancels,1);
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",
      afterCancelRequest),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.nativeD7Request("age.cancelImport",{
      preview_token:"tok:native:cancel-first",
    }),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(imports,1);
    // A native receipt with the right package digest but the WRONG semantic
    // digest is not confirmation of the originally verified age preview.
    const semanticPreview=await f.browser.nativeD7Request("age.previewImport",{
      ciphertext:cipher,
    });
    assert.equal(semanticPreview.handle.preview_token,"tok:native:semantic:wrong");
    receiptSemantic="sem:unrelated";
    const semanticRequest={...request,
      preview_token:semanticPreview.handle.preview_token};
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",
      semanticRequest),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    await assert.rejects(f.browser.nativeD7Request("age.commitImport",
      semanticRequest),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    assert.equal(imports,2,"only one original Kernel call per native token");
    assert.equal(Object.hasOwn(result,"archiveBytes"),false);
    assert.equal(Object.hasOwn(result,"privateKey"),false);
    assert.equal(Object.hasOwn(result.handle,"originalPrivateArchive"),false);
    assert.equal(opened,4);
  }finally{stop();await f.close();}
});

// The encrypted age carrier can be larger than the 32 MiB original ZIP.
// Its base64url POST exceeds both the default strictJson 32 MiB and the
// D3 plaintext carrier budget. Confirm that the ORIGINAL installed owner
// actually receives it, not merely that HTTP accepts the content length.
test("D7 installed native age preview accepts bounded >32 MiB encrypted carrier",async()=>{
  const largeCipher=new Uint8Array(32*1024*1024+64*1024);
  largeCipher.set(new TextEncoder().encode("age-encryption.org/v1\n"));
  let previewCalls=0;
  const nativeD7PortFor=async()=>({ageOwner:{
    currentRecipient:async()=>({recipientId:"recipient:installed",
      bindingEpoch:"epoch:installed:one"}),
    previewInOriginalKernel:async({ciphertext,recipientId})=>{
      previewCalls++;
      assert.equal(recipientId,"recipient:installed");
      assert.equal(ciphertext.length,largeCipher.length);
      return {status:"KERNEL_PREVIEW_READY",recipientId,
        archiveSha256:"a".repeat(64),
        handle:{preview_token:"tok:large:one",package_digest:"digest:large",
          semantic_digest:"sem:large",expires_at:"2099-01-01T00:00:00Z",
          allowed_modes:["new-workspace"],preview:{workspaces:[],objects:[],
            warnings:[]}},
      };
    },
    commitInOriginalKernel:async()=>{throw Error("NEVER_COMMIT");},
    cancelInOriginalKernel:async()=>true,
  },authorizeAgeImportCommit:async()=>false});
  const f=await fixture({nativeD7PortFor});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const result=await f.browser.nativeD7Request("age.previewImport",{
      ciphertext:largeCipher,
    });
    assert.equal(result.status,"KERNEL_PREVIEW_READY");
    assert.equal(result.handle.preview_token,"tok:large:one");
    assert.equal(previewCalls,1);
  }finally{stop();await f.close();}
});

test("D7 independent installed Kernel readback resolves lost import ACK without another ZIP or commit",async()=>{
  let reads=0,commits=0,epoch="epoch:installed:one";
  const receipt={
    import_id:"import:native:persisted",format:"iwxa.import.receipt",
    format_version:"1.0",package_digest:"digest:persisted",
    semantic_digest:"semantic:persisted",mode:"new-workspace",
    conflict_policy:"fail",committed_at:"2026-11-15T00:00:00Z",
    applied:{workspaces:1,objects_inserted:1,objects_updated:0,
      objects_skipped:0,events:0,relations:0,assets:0,
      schemas_inserted:0,schemas_reused:0,schemas_rejected:0},
    workspace_id_map:{"ws:source":"ws:restored"},
    skipped_conflicts:[],excluded_by_permission:{},
  };
  const nativeD7PortFor=async()=>({ageOwner:{
    currentRecipient:async()=>({recipientId:"recipient:installed",
      bindingEpoch:epoch}),
    previewInOriginalKernel:async()=>{throw Error("ZIP_NOT_REQUESTED");},
    commitInOriginalKernel:async()=>{commits++;throw Error("NO_REIMPORT");},
    cancelInOriginalKernel:async()=>true,
    readbackInOriginalKernel:async input=>{
      reads++;
      assert.equal(input.recipientId,"recipient:installed");
      if(input.preview_token!=="tok:persisted"||
        input.package_digest!==receipt.package_digest||
        input.semantic_digest!==receipt.semantic_digest)return {status:"OUTCOME_UNKNOWN"};
      return {status:"OWNER_READBACK_CONFIRMED",readbackVerified:true,
        preview_token:input.preview_token,
        recipientId:"recipient:installed",receipt,
        sensitiveCredential:"NEVER_TO_WEB"};
    },
  },authorizeAgeImportCommit:async()=>false});
  const create=()=>fixture({nativeD7PortFor});
  const query={preview_token:"tok:persisted",
    package_digest:receipt.package_digest,
    semantic_digest:receipt.semantic_digest,mode:"new-workspace"};
  const f=await create();const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    assert.equal((await f.browser.nativeD7Request("available")).ageNativeReadback,true);
    const found=await f.browser.nativeD7Request("age.readbackImport",query);
    assert.equal(found.status,"OWNER_READBACK_CONFIRMED");
    assert.equal(found.receipt.import_id,receipt.import_id);
    assert.equal(Object.hasOwn(found,"sensitiveCredential"),false);
    assert.equal((await f.browser.nativeD7Request("age.readbackImport",{
      ...query,semantic_digest:"semantic:unknown",
    })).status,"OUTCOME_UNKNOWN");
    assert.equal(reads,2);assert.equal(commits,0);
  }finally{stop();await f.close();}
  // New Control process has NO preview claim. The original installed
  // recipient still resolves persisted evidence without importCommit.
  const cold=await create();const stopCold=cold.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const result=await cold.browser.nativeD7Request("age.readbackImport",query);
    assert.equal(result.status,"OWNER_READBACK_CONFIRMED");
    assert.equal(result.receipt.package_digest,receipt.package_digest);
    assert.equal(reads,3);assert.equal(commits,0);
  }finally{stopCold();await cold.close();}
});

test("D3 Control releases only proven pre-Apply Workspace refusals, not lost Kernel ACK",{
  timeout:12000,
},async()=>{
  // The original owner supplies these exact definite pre-dispatch codes.
  // Control must release its in-memory attempt as Center/native owner do;
  // an uncertain write still forbids replay in the SAME signed Host.
  const seen=new Map();
  const beforeWrite=["T3_D3_ORIGINAL_WORKSPACE_PROVISION_REQUIRED",
    "T3_D3_ORIGINAL_WORKSPACE_DELETED",
    "T3_D3_ORIGINAL_WORKSPACE_READ_ONLY"];
  const port=()=>({
    receive:async()=>({}),preview:async()=>({}),receipt:async()=>({}),
    accept:async()=>({}),reject:async()=>({}),
    inspectAcceptedApplication:async()=>({}),
    applyAccepted:async ({acceptanceId})=>{
      const count=(seen.get(acceptanceId)??0)+1;
      seen.set(acceptanceId,count);
      const code=acceptanceId==="a".repeat(64)?beforeWrite[count-1]:
        acceptanceId==="b".repeat(64)?"WORKSPACE_NOT_FOUND":
        acceptanceId==="c".repeat(64)?"T3_D3_ORIGINAL_KERNEL_OUTCOME_UNKNOWN":
        "PERMISSION_DENIED";
      if(code)throw Object.assign(Error(code),{code});
      return {kernelWriteReadback:"OWNER_UNCONFIRMED"};
    },
    recoverApplied:async()=>({status:"OUTCOME_UNKNOWN",automaticRetryAllowed:false}),
  });
  const f=await fixture({reconciliationPortFor:port});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  const target={consumerId:"IWXA_ADMIN_CENTER",processId:"process:one",
    processVersion:"1.0.0",purpose:"result.apply",
    subjectId:"org:one",workspaceId:"ws:one",dataRootId:"root:one"};
  const payload=acceptanceId=>({acceptanceId,revisionIds:["e".repeat(64)],target});
  try{
    const safe=payload("a".repeat(64));
    for(const code of beforeWrite)
      await assert.rejects(f.browser.reconciliationRequest("applyAccepted",safe),
        {code});
    assert.equal(seen.get(safe.acceptanceId),3,
      "each proven pre-commit refusal permits one new explicit attempt");
    assert.equal((await f.browser.reconciliationRequest("applyAccepted",safe))
      .kernelWriteReadback,"OWNER_UNCONFIRMED");
    await assert.rejects(f.browser.reconciliationRequest("applyAccepted",safe),
      {code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    assert.equal(seen.get(safe.acceptanceId),4,
      "a successful owner dispatch is never automatically replayed");
    for(const [id,code] of [["b","WORKSPACE_NOT_FOUND"],
      ["c","T3_D3_ORIGINAL_KERNEL_OUTCOME_UNKNOWN"],
      ["d","PERMISSION_DENIED"]]){
      const uncertain=payload(id.repeat(64));
      await assert.rejects(f.browser.reconciliationRequest(
        "applyAccepted",uncertain),{code});
      await assert.rejects(f.browser.reconciliationRequest(
        "applyAccepted",uncertain),
      {code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
      assert.equal(seen.get(uncertain.acceptanceId),1,
        "original owner must not be re-entered after an unproven refusal");
    }
  }finally{stop();await f.close();}
});
test("D3 two racing original Apply calls cannot dispatch twice when native port is reconstructed",{
  timeout:12000,
},async()=>{
  let entered=0,finish,signal;
  const ready=new Promise(resolve=>{signal=resolve;});
  const release=new Promise(resolve=>{finish=resolve;});
  const portFor=()=>({
    receive:async()=>({}),preview:async()=>({}),receipt:async()=>({}),
    accept:async()=>({}),reject:async()=>({}),
    inspectAcceptedApplication:async()=>({}),
    applyAccepted:async()=>{
      entered++;signal();
      await release;
      return {kernelWriteReadback:"CONFIRMED"};
    },
    recoverApplied:async()=>({status:"OUTCOME_UNKNOWN",automaticRetryAllowed:false}),
  });
  const f=await fixture({reconciliationPortFor:portFor});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  const payload={acceptanceId:"a".repeat(64),revisionIds:["b".repeat(64)],
    target:{consumerId:"IWXA_ADMIN_CENTER",processId:"process:one",
      processVersion:"1.0.0",purpose:"result.apply",
      subjectId:"org:one",workspaceId:"ws:one",dataRootId:"root:one"}};
  try{
    const first=f.browser.reconciliationRequest("applyAccepted",payload);
    await ready;
    await assert.rejects(f.browser.reconciliationRequest("applyAccepted",payload),
      {code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    assert.equal(entered,1,"only one original native Kernel Apply dispatched");
    finish();
    assert.equal((await first).kernelWriteReadback,"CONFIRMED");
    await assert.rejects(f.browser.reconciliationRequest("applyAccepted",payload),
      {code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
    assert.equal(entered,1);
    assert.equal((await f.browser.reconciliationRequest("recoverApplied",payload))
      .status,"OUTCOME_UNKNOWN","recovery remains an independent read-only owner call");
    assert.equal(entered,1);
    // A fresh signed context/HTTP client on the SAME Host must not turn
    // the earlier Apply into a second original Kernel dispatch.
    f.invalidate();
    const fresh=createControlLoopbackOwner({
      origin:f.origin,token:f.token,
      fetchImpl:(url,options={})=>fetch(url,{
        ...options,headers:{...options.headers,Origin:f.origin},
      }),
    });
    // Original T3 forbids even a READ before the fresh trusted client has
    // attached to its invalidation SSE. Qualify the actual new Host generation.
    const stopFresh=fresh.subscribeSignedAccessInvalidation(()=>{});
    try{
      await assert.rejects(fresh.reconciliationRequest("applyAccepted",payload),
        {code:"T3_D3_OWNER_REQUEST_OUTCOME_UNKNOWN"});
      assert.equal(entered,1,"epoch rotation cannot redispatch the same Apply");
    }finally{stopFresh();}
  }finally{finish();stop();await f.close();}
});


test("original nested Kernel allows only exact installed Agent grandparent",async()=>{
  const root=mkdtempSync(join(tmpdir(),"iwxa-native-kernel-parent-"));
  const page=join(root,"trusted-kernel-realm.html");
  const parent="http://127.0.0.1:18765";
  writeFileSync(page,'<base href="/workspace/"><script type="module" src="/workspace/assets/trusted-123.js"></script>');
  let f;
  try{
    f=await fixture({
      installedParentOrigin:parent,
      assetForPath:()=>({path:page,type:"text/html; charset=utf-8"}),
    });
    const response=await fetch(f.origin+"/workspace/trusted-kernel-realm.html");
    assert.equal(response.status,200);
    const uiOrigin="http://127.0.0.1:"+(Number(new URL(f.origin).port)+1);
    assert.ok(response.headers.get("content-security-policy")?.includes(
      "frame-ancestors "+uiOrigin+" "+parent));
    assert.equal(response.headers.get("x-frame-options"),null);
    assert.equal(await response.text(),
      '<base href="/workspace/"><script type="module" src="/workspace/assets/trusted-123.js"></script>');
  }finally{
    await f?.close();
    rmSync(root,{recursive:true,force:true});
  }
});

test("native relay negotiates original Workspace creation as an optional operation",async()=>{
  const operations=["t1.commitObjectGraph","t1.getWorkspace","t1.getObject","t1.listEventsSince"];
  for(const enabled of [false,true]){
    const relay=createOriginalKernelNativeRelay({currentEpoch:()=>7,onAttach:()=>true});
    try{
      const {sessionId}=await relay.exchange({verb:"attach",payload:{sessionInfo:{
        contract_version:"1.3.0",runtime_version:"0.3.6",
        service_id:"iwxa.workspace.relay",mode:"ready",
        granted_operations:enabled?[...operations,"t1.createWorkspace"]:operations
      }}},7);
      const input={workspace_id:"workspace:registry:qualification",profile:"generic"};
      assert.equal(relay.nativeKernel.hasOperation("t1.createWorkspace"),enabled);
      if(!enabled){
        assert.throws(()=>relay.nativeKernel.createWorkspace(input),{code:"T3_D3_ORIGINAL_KERNEL_NOT_CONNECTED"});
        continue;
      }
      const created=relay.nativeKernel.createWorkspace(input);
      const command=await relay.exchange({verb:"next",payload:{sessionId}},7);
      assert.equal(command.method,"createWorkspace");
      assert.deepEqual(command.args,[input]);
      await relay.exchange({verb:"result",payload:{sessionId,id:command.id,ok:true,result:input}},7);
      assert.deepEqual(await created,input);
    }finally{relay.close();}
  }
});


// Real original loopback HTTP, client, public D7 and signed D1 evaluation.
// Native encryption/DPAPI/Kernel persistence/review are synthetic fixtures.
// This does not qualify the private owner or installed products.
test("D7 explicit hybrid Control preserves the exact native protection and review contract",{timeout:60000},async t=>{
 const {HYBRID_D7_PROFILE:H,approvalDigest,sameBinding}=await import("../src/t3/d7-protection-binding.mjs");
 const {createTrustedAgeExchange}=await import("../src/t3/age-protected-exchange.mjs");
 const hash=b=>createHash("sha256").update(b).digest("hex");
 const archive=Uint8Array.of(80,75,3,4,1,2,3,4),archiveSha256=hash(archive);
 const cipher=new Uint8Array(Buffer.concat([Buffer.from("age-encryption.org/v1\n"+
  Array(2).fill("-> mlkem768x25519 "+"A".repeat(1494)+"\n"+"A".repeat(43)+"\n").join("")+
  "--- "+"A".repeat(43)+"\n"),Buffer.alloc(32)]));
 const cipherSha256=hash(cipher),pd="c".repeat(64),sd="d".repeat(64);
 const current={recipientId:"recipient:B",bindingEpoch:"binding:1",profile:H,keyVersion:"key:1",keySha256:"b".repeat(64),
   policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:"e".repeat(64)};
 const rows=[{recipientId:"recipient:A",keyVersion:"key:1",keySha256:"a".repeat(64)},
   {recipientId:current.recipientId,keyVersion:current.keyVersion,keySha256:current.keySha256}];
 const expected={profile:H,workspaceId:"ws:personal",archiveSha256,archiveSize:archive.length};
 let planSeq=0,tokenSeq=0,sealCalls=0,previewCalls=0,commitCalls=0,cancelCalls=0,readbacks=0,reviewCalls=0;
 let selected={...current},reviewHook=null,planMutation=null,receiptMutation=null,lostAck=false,reviewMode="CONFIRMED";
 const plans=new Map(),pending=new Map(),receipts=new Map(),approved=new Set();
 const ack=q=>({status:"CONFIRMED",approvalDigest:q.approvalDigest});
 function evidence(q){return {profile:H,protectionBinding:{...selected},ciphertextSha256:q.ciphertextSha256};}
 async function review(q){
   reviewCalls++;
   assert.equal(await approvalDigest(q.intent),q.approvalDigest);
   if(reviewHook)await reviewHook(q);
   if(reviewMode==="BOOLEAN")return true;
   if(reviewMode==="WRONG_DIGEST")return {status:"CONFIRMED",approvalDigest:"0".repeat(64)};
   if(reviewMode==="DENIED")return {status:"DENIED",approvalDigest:q.approvalDigest};
   approved.add(q.approvalDigest);return ack(q);
 }
 const verify=q=>assert.ok(approved.delete(q.approvalDigest),"native owner must independently consume trusted review");
 const native={
  protectionProfile:H,maxArchiveBytes:32*1024*1024,
  async currentRecipient(){return {...selected,privateKey:"SYNTHETIC_NEVER_EXPOSE"};},
  async prepareSeal(q){
   assert.deepEqual(q,expected);const plan={...expected,format:"age-encryption.org/v1",status:"READY",
    planRef:"plan:"+(++planSeq),sourceExportRef:"export:1",sourceRevisionRef:"revision:1",
    policyEpoch:"policy:1",authorityEpoch:"authority:1",providerSha256:current.providerSha256,expiresAt:Date.now()+120000,
    recipients:structuredClone(rows),recipientIds:rows.map(r=>r.recipientId)};
   plans.set(plan.planRef,plan);return {...structuredClone(plan),privateKey:"SYNTHETIC_NEVER_EXPOSE"};
  },
  async revalidateSeal(q){const plan=structuredClone(plans.get(q.plan.planRef));assert.ok(plan);
    assert.equal(await approvalDigest({operation:"SEAL",plan:q.plan}),q.approvalDigest);
    return planMutation?planMutation(plan):plan;},
  async seal(q){verify(q);sealCalls++;assert.deepEqual(new Uint8Array(q.archiveBytes),archive);
    assert.equal(q.archiveSize,archive.length);assert.equal(q.profile,H);
    assert.equal(await approvalDigest({operation:"SEAL",plan:q.protectionPlan}),q.approvalDigest);
    const result={format:"age-encryption.org/v1",profile:H,planRef:q.protectionPlan.planRef,approvalDigest:q.approvalDigest,
      archiveSha256,recipientIds:q.recipientIds,ciphertext:cipher.slice(),ciphertextSha256:cipherSha256,
      privateKey:"SYNTHETIC_NEVER_EXPOSE",archiveBytes:archive.slice()};
    return receiptMutation?receiptMutation(result):result;},
  async open(){throw Error("RAW_OPEN_MUST_NOT_BE_CALLED");},
  async previewInOriginalKernel(q){previewCalls++;assert.ok(sameBinding(q.protectionBinding,selected));assert.equal(q.ciphertextSha256,cipherSha256);
    assert.deepEqual(new Uint8Array(q.ciphertext),cipher);
    const h={preview_token:"tok:hybrid:"+(++tokenSeq),package_digest:pd,semantic_digest:sd,
      expires_at:new Date(Date.now()+120000).toISOString(),allowed_modes:["merge"],
      preview:{workspaces:[{workspace_id:"ws:personal"}],objects:[],warnings:[]}};
    pending.set(h.preview_token,h);
    return {...evidence(q),status:"KERNEL_PREVIEW_READY",verified:true,recipientId:selected.recipientId,archiveSha256,
      handle:{...h,privateKey:"SYNTHETIC_NEVER_EXPOSE"},archiveBytes:archive.slice(),privateKey:"SYNTHETIC_NEVER_EXPOSE"};},
  async commitInOriginalKernel(q){verify(q);assert.ok(pending.has(q.preview_token));pending.delete(q.preview_token);commitCalls++;
    const receipt={format:"iwxa.import.receipt",import_id:"import:"+commitCalls,package_digest:pd,semantic_digest:sd,mode:q.plan.mode,
      applied:{workspaces:1},workspace_id_map:{"ws:personal":"ws:target"},skipped_conflicts:[]};
    const result={...evidence(q),approvalDigest:q.approvalDigest,receipt};
    receipts.set(q.preview_token,structuredClone(result));
    if(lostAck)throw Error("SYNTHETIC_LOST_ACK");
    return {...result,privateKey:"SYNTHETIC_NEVER_EXPOSE"};},
  async cancelInOriginalKernel(q){verify(q);assert.ok(pending.has(q.preview_token));pending.delete(q.preview_token);cancelCalls++;
    return {...evidence(q),approvalDigest:q.approvalDigest,cancelled:true};},
  async readbackInOriginalKernel(q){readbacks++;
    const r=receipts.get(q.preview_token);if(!r)return {status:"OUTCOME_UNKNOWN"};
    return {...structuredClone(r),status:"OWNER_READBACK_CONFIRMED",readbackVerified:true,
      preview_token:q.preview_token,recipientId:selected.recipientId,privateKey:"SYNTHETIC_NEVER_EXPOSE"};}
 };
 const host={hybridD7Contract:"IWXA_D7_HYBRID_CONTROL/1",ageOwner:native,
   authorizeAgeSeal:review,authorizeAgeImportCommit:review,authorizeAgeImportCancel:review};
 let installed=host;
 const f=await fixture({nativeD7PortFor:async()=>installed});
 const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
 t.after(async()=>{stop();await f.close();});
 const request=(verb,payload)=>f.browser.nativeD7Request(verb,payload);
 let client;
 const sender=createTemporaryOriginalPersonalAuthority({workspaceId:"ws:personal",operations:["t1.getWorkspace"],agentActorId:"agent:hybrid-control"});
 const kernel={sessionInfo:{contract_version:"1.3.0"},hasOperation:op=>op==="t1.getWorkspace",
  async getWorkspace(id){return {workspace_id:id,deleted_at:null};}};
 let uiConfirm=ack;
 const makeD7=()=>createTrustedAgeExchange({kernel,accessForRead:async()=>sender.access,ageOwner:client,protectionProfile:H,
   confirmRecipients:async q=>uiConfirm(q),confirmImport:async q=>uiConfirm(q),isHostActive:()=>true});
 let d7,sealed;
 const makeSeal=async()=>{const plan=await client.prepareSeal(expected);return {...expected,archiveBytes:archive,
   protectionPlan:plan,recipientIds:plan.recipientIds,approvalDigest:await approvalDigest({operation:"SEAL",plan})};};
 const previewQ=()=>({profile:H,recipientId:current.recipientId,protectionBinding:{...current},
   ciphertextSha256:cipherSha256,ciphertext:cipher.slice()});
 const importPlan={mode:"merge",target_workspace:"ws:target",include_workspaces:["ws:personal"],conflict:"fail"};
 const commitQ=h=>({preview_token:h.preview_token,package_digest:h.package_digest,plan:structuredClone(importPlan)});
 const readQ=h=>({preview_token:h.preview_token,package_digest:h.package_digest,semantic_digest:h.semantic_digest,
   mode:"merge",ciphertextSha256:cipherSha256});
 const nativeCommitQ=async h=>{const intent={operation:"COMMIT",preview_token:h.preview_token,
   package_digest:h.package_digest,semantic_digest:h.semantic_digest,plan:structuredClone(importPlan),
   protectionBinding:{...current},ciphertextSha256:cipherSha256};
   return {...commitQ(h),profile:H,recipientId:current.recipientId,protectionBinding:{...current},
     ciphertextSha256:cipherSha256,approvalDigest:await approvalDigest(intent)};};
 await t.test("negotiation requires exact Host contract and never advertises hybrid as legacy",async()=>{
   const cap=await request("available",{});assert.equal(cap.ageOpen,false);assert.equal(cap.ageSeal,false);
   assert.equal(cap.ageNativeImport,false);assert.equal(cap.ageNativeReadback,false);assert.equal(cap.hybridAge.profile,H);
   client=createControlHybridAgeOwner({request,availability:cap});assert.equal(client.protectionProfile,H);assert.equal(Object.hasOwn(client,"open"),false);
   assert.deepEqual(await client.currentRecipient(),current);
   await assert.rejects(request("age.currentRecipient",{}),{code:"T3_D7_HYBRID_OWNER_NOT_READY"});
   await assert.rejects(request("age.open",{...previewQ()}),{code:"T3_D7_NATIVE_PLAINTEXT_PRIVATE"});
   installed={...host,authorizeAgeImportCancel:undefined};
   try{const a=await request("available",{});assert.equal(a.hybridAge,null);assert.equal(a.ageSeal,false);
     assert.throws(()=>createControlHybridAgeOwner({request,availability:a}),{code:"T3_D7_HYBRID_OWNER_NOT_READY"});
     await assert.rejects(client.currentRecipient(),{code:"T3_D7_HYBRID_OWNER_NOT_READY"});}finally{installed=host;}
   installed={ageOwner:{currentRecipient:async()=>({recipientId:"r:legacy",bindingEpoch:"e:1"})}};
   try{await assert.rejects(client.currentRecipient(),{code:"T3_D7_HYBRID_OWNER_NOT_READY"});
     assert.deepEqual(await request("age.currentRecipient",{}),{recipientId:"r:legacy",bindingEpoch:"e:1"});}finally{installed=host;}
   d7=makeD7();assert.equal(d7.canSeal,true);
 });
 await t.test("prepare and revalidate carry all exact plan fields and reject unissued or modified plan",async()=>{
   const q=await makeSeal();assert.equal(q.protectionPlan.sourceExportRef,"export:1");assert.equal(q.protectionPlan.recipients[1].keyVersion,"key:1");
   assert.equal(Object.hasOwn(q.protectionPlan,"privateKey"),false);
   const fresh=await client.revalidateSeal({plan:q.protectionPlan,approvalDigest:q.approvalDigest});
   assert.deepEqual(fresh,q.protectionPlan);
   const bad={...q.protectionPlan,planRef:"plan:unissued"};
   await assert.rejects(client.revalidateSeal({plan:bad,approvalDigest:await approvalDigest({operation:"SEAL",plan:bad})}),{code:"T3_D7_PROTECTION_PLAN_NOT_PREPARED"});
   const changed={...q.protectionPlan,sourceRevisionRef:"revision:changed"};
   await assert.rejects(client.revalidateSeal({plan:changed,approvalDigest:await approvalDigest({operation:"SEAL",plan:changed})}),{code:"T3_D7_PROTECTION_PLAN_NOT_PREPARED"});
 });
 await t.test("D7 with original signed D1 and independent native review seals exact plan over Control",async()=>{
   const n=sealCalls;sealed=await d7.seal({workspace_id:"ws:personal",archiveBytes:archive});
   assert.equal(sealed.profile,H);assert.equal(sealed.archiveSha256,archiveSha256);assert.equal(sealed.ciphertextSha256,cipherSha256);
   assert.deepEqual(sealed.ciphertext,cipher);assert.equal(sealed.savedToDevice,false);assert.equal(sealCalls,n+1);assert.ok(sender.proofCount>0);
 });
 await t.test("hybrid seal HTTP body remains exact through 33 MiB, without replay or stale release",async()=>{
   const raw=(fixture,verb,payload)=>fetch(fixture.origin+"/api/t3/native-d7",{
     method:"POST",headers:{Origin:fixture.origin,Authorization:"Bearer "+fixture.token,
       "Content-Type":"application/json","X-IWXA-Context-Epoch":"1"},
     body:JSON.stringify({verb,payload})
   });
   for(const size of [4096,1024*1024,33*1024*1024]){
     const q=await makeSeal(),{archiveBytes,...fields}=q,n=sealCalls;
     const wire={...fields,archiveBytesBase64url:Buffer.from(archiveBytes).toString("base64url")};
     const large=new Uint8Array(size);large.set(cipher);
     const digest=hash(large);
     receiptMutation=r=>({...r,ciphertext:large,ciphertextSha256:digest});
     try{
       const response=await raw(f,"age.seal",wire);
       assert.equal(response.status,200);
       assert.equal(response.headers.get("content-type"),"application/json; charset=utf-8");
       assert.equal(response.headers.get("cache-control"),"no-store");
       assert.equal(response.headers.get("x-content-type-options"),"nosniff");
       assert.equal(response.headers.get("referrer-policy"),"no-referrer");
       const exact=JSON.stringify({result:{format:"age-encryption.org/v1",profile:H,
         planRef:q.protectionPlan.planRef,approvalDigest:q.approvalDigest,archiveSha256,
         recipientIds:q.recipientIds,ciphertextSha256:digest,ciphertextBase64url:Buffer.from(large).toString("base64url")}});
       const body=Buffer.from(await response.arrayBuffer());
       assert.equal(body.length,Buffer.byteLength(exact));assert.equal(hash(body),hash(exact));
       const replay=await raw(f,"age.seal",wire);
       assert.equal(replay.status,403);assert.deepEqual(await replay.json(),{error:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
       assert.equal(sealCalls,n+1);
     }finally{receiptMutation=null;}
   }
   // Independently invalidate an original Control fixture after native seal.
   // No success body may be released, even if the owner returned exact bytes.
   const other=await fixture({nativeD7PortFor:async()=>host});
   try{
     const prepared=await raw(other,"age.prepareSeal",expected);
     assert.equal(prepared.status,200);const plan=(await prepared.json()).result;
     const wire={...expected,protectionPlan:plan,recipientIds:plan.recipientIds,
       archiveBytesBase64url:Buffer.from(archive).toString("base64url"),
       approvalDigest:await approvalDigest({operation:"SEAL",plan})};
     const n=sealCalls;
     receiptMutation=r=>{other.invalidate();return r;};
     const stale=await raw(other,"age.seal",wire);
     assert.equal(stale.status,403);assert.deepEqual(await stale.json(),{error:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
     assert.equal(sealCalls,n+1);
   }finally{receiptMutation=null;await other.close();}
 });
 await t.test("seal requires typed native approval, original plan and no arbitrary request fields",async()=>{
   const q=await makeSeal(),n=sealCalls;
   for(const mode of ["BOOLEAN","WRONG_DIGEST","DENIED"]){reviewMode=mode;try{await assert.rejects(client.seal(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}finally{reviewMode="CONFIRMED";}}
   await assert.rejects(client.seal({...q,approvalDigest:"0".repeat(64)}),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
   await assert.rejects(client.seal({...q,privateKey:"SYNTHETIC"}),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
   await assert.rejects(client.seal({...q,archiveBytes:Uint8Array.of(80,75,3,4,9,9,9,9)}),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
   assert.equal(sealCalls,n);
 });
 await t.test("native review cannot change plan before seal; no replay after dispatch",async()=>{
   const q=await makeSeal(),n=sealCalls;
   reviewHook=()=>{planMutation=p=>({...p,policyEpoch:"policy:changed"});};
   try{await assert.rejects(client.seal(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}finally{reviewHook=null;planMutation=null;}
   assert.equal(sealCalls,n);const ok=await client.seal(q);assert.equal(ok.profile,H);
   assert.equal(Object.hasOwn(ok,"privateKey"),false);assert.equal(Object.hasOwn(ok,"archiveBytes"),false);
   await assert.rejects(client.seal(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});assert.equal(sealCalls,n+1);
 });
 await t.test("malformed native receipt is unknown after dispatch, never returned or retried",async()=>{
   const q=await makeSeal(),n=sealCalls;receiptMutation=r=>({...r,ciphertextSha256:"0".repeat(64)});
   try{await assert.rejects(client.seal(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}finally{receiptMutation=null;}
   await assert.rejects(client.seal(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});assert.equal(sealCalls,n+1);
 });
 await t.test("preview preserves full binding, verified state and digest; rejects wrong input before owner",async()=>{
   const n=previewCalls;
   await assert.rejects(client.previewInOriginalKernel({...previewQ(),ciphertextSha256:"0".repeat(64)}),{code:"T3_D7_HYBRID_PREVIEW_BINDING_INVALID"});
   await assert.rejects(client.previewInOriginalKernel({...previewQ(),protectionBinding:{...current,keyVersion:"key:other"}}),{code:"T3_D7_ORIGINAL_NATIVE_RECIPIENT_CHANGED"});
   assert.equal(previewCalls,n);
   const p=await d7.previewInOriginalKernel({ciphertext:sealed.ciphertext});assert.equal(p.profile,H);assert.equal(p.ciphertextSha256,cipherSha256);
   assert.equal(Object.hasOwn(p,"archiveBytes"),false);assert.equal(Object.hasOwn(p.handle,"privateKey"),false);
   await assert.rejects(client.previewInOriginalKernel(previewQ()),{code:"T3_D7_NATIVE_PREVIEW_BINDING_INVALID"});assert.equal(previewCalls,n+1);
   const before=commitCalls,r=await d7.commitInOriginalKernel(commitQ(p.handle));
   assert.equal(r.package_digest,pd);assert.equal(Object.hasOwn(r,"privateKey"),false);assert.equal(commitCalls,before+1);
 });
 await t.test("one Control dispatch for concurrent exact requests, native receipt only",async()=>{
   const p=await client.previewInOriginalKernel(previewQ()),q=await nativeCommitQ(p.handle),n=commitCalls;
   let release,entered;const wait=new Promise(r=>release=r),started=new Promise(r=>entered=r);
   reviewHook=async()=>{entered();await wait;};
   const a=client.commitInOriginalKernel(q);await started;
   try{await assert.rejects(client.commitInOriginalKernel(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}
   finally{reviewHook=null;release();}
   const result=await a;assert.equal(result.receipt.package_digest,pd);assert.equal(commitCalls,n+1);
   await assert.rejects(client.commitInOriginalKernel(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
 });
 await t.test("lost acknowledgement never repeats write; fresh D7 readback retains exact original binding",async()=>{
   d7=makeD7();const p=await d7.previewInOriginalKernel({ciphertext:sealed.ciphertext}),n=commitCalls;
   lostAck=true;try{await assert.rejects(d7.commitInOriginalKernel(commitQ(p.handle)),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}finally{lostAck=false;}
   assert.equal(commitCalls,n+1);
   await assert.rejects(d7.commitInOriginalKernel(commitQ(p.handle)));assert.equal(commitCalls,n+1);
   const fresh=makeD7(),r=await fresh.readbackInOriginalKernel(readQ(p.handle));assert.equal(r.status,"OWNER_READBACK_CONFIRMED");
   assert.equal(r.ciphertextSha256,cipherSha256);assert.equal(r.receipt.package_digest,pd);
   assert.equal((await fresh.readbackInOriginalKernel({...readQ(p.handle),ciphertextSha256:"0".repeat(64)})).status,"OUTCOME_UNKNOWN");
   assert.equal(commitCalls,n+1);
 });
 await t.test("cancel is separately reviewed and cannot subsequently commit",async()=>{
   d7=makeD7();const p=await d7.previewInOriginalKernel({ciphertext:sealed.ciphertext}),n=commitCalls;
   const q=await nativeCommitQ(p.handle);
   await assert.rejects(client.commitInOriginalKernel({...q,approvalDigest:"0".repeat(64)}),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
   reviewMode="DENIED";try{await assert.rejects(client.commitInOriginalKernel(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}finally{reviewMode="CONFIRMED";}
   assert.equal(commitCalls,n);
   // Separate explicit cancellation, not an automatic retry of a write.
   assert.equal(await d7.cancelInOriginalKernel({preview_token:p.handle.preview_token}),true);
   assert.equal(cancelCalls,1);await assert.rejects(d7.commitInOriginalKernel(commitQ(p.handle)));assert.equal(commitCalls,n);
 });
 await t.test("signed D1 revocation during client consent never reaches native seal",async()=>{
   const n=sealCalls;uiConfirm=q=>{sender.revoke();return ack(q);};
   try{await assert.rejects(d7.seal({workspace_id:"ws:personal",archiveBytes:archive}));}finally{uiConfirm=ack;}
   assert.equal(sealCalls,n);
 });
 await t.test("Control epoch change after native review prevents dispatch",async()=>{
   const p=await client.previewInOriginalKernel(previewQ()),q=await nativeCommitQ(p.handle),n=commitCalls;
   reviewHook=()=>f.invalidate();try{await assert.rejects(client.commitInOriginalKernel(q),{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});}finally{reviewHook=null;}
   assert.equal(commitCalls,n);
 });
 console.log(JSON.stringify({scope:"ORIGINAL_CONTROL_PUBLIC_D7_SIGNED_D1_SYNTHETIC_NATIVE",sealCalls,previewCalls,commitCalls,cancelCalls,readbacks,reviewCalls,senderProofs:sender.proofCount,actualAge:"NOT_RUN",privateOwner:"NOT_RUN",actualKernelStore:"NOT_RUN",humanReview:"SIMULATED"}));
});


// D7 import uses the same original authenticated Control queue; synthetic
// native/realm facades here test transport only, never a production grant.
const d7RelayOperations=["t1.getWorkspace","t2.importPreview","t2.importCommit","t2.importCancel"];
const d7RelaySession=(operations=d7RelayOperations)=>({contract_version:"1.3.0",
  runtime_version:"0.3.6",service_id:"iwxa.workspace.relay",mode:"ready",granted_operations:operations});
const d7Attach=(relay,sessionInfo=d7RelaySession(),epoch=1)=>relay.exchange({verb:"attach",payload:{sessionInfo}},epoch);
test("D7 relay is a trusted construction option, not an attach-payload grant",async()=>{
  const legacy=createOriginalKernelNativeRelay({currentEpoch:()=>1,onAttach:()=>true});
  try{
    await assert.rejects(legacy.exchange({verb:"attach",payload:{profile:"D7_IMPORT",sessionInfo:d7RelaySession()}},1),
      {code:"T3_D3_ORIGINAL_KERNEL_OPERATIONS_REQUIRED"});
    const info=d7RelaySession([...d7RelayOperations,"t1.commitObjectGraph","t1.getObject","t1.listEventsSince"]);
    const attached=await legacy.exchange({verb:"attach",payload:{profile:"D7_IMPORT",sessionInfo:info}},1);
    assert.equal(attached.nativeD7Import,undefined);
    assert.equal(legacy.nativeKernel.importPreview,undefined);
    assert.equal(legacy.nativeKernel.hasOperation("t2.importPreview"),false);
  }finally{legacy.close();}
  assert.throws(()=>createOriginalKernelNativeRelay({currentEpoch:()=>1,onAttach:()=>true,profile:"anything"}),
    {code:"T3_D7_ORIGINAL_KERNEL_RELAY_PROFILE_INVALID"});
});
test("D7 relay requires the entire original recipient grant group",async()=>{
  for(const missing of d7RelayOperations){
    let attached=0;
    const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,onAttach:()=>{attached++;return true;}});
    try{
      await assert.rejects(d7Attach(relay,d7RelaySession(d7RelayOperations.filter(x=>x!==missing))),
        {code:"T3_D7_ORIGINAL_KERNEL_OPERATIONS_REQUIRED"});
      assert.equal(attached,0);assert.equal(relay.nativeKernel,null);
    }finally{relay.close();}
  }
});
test("D7 relay import-only and combined modes do not silently enable D3 or export",async()=>{
  const d3=["t1.commitObjectGraph","t1.getObject","t1.listEventsSince"];
  for(const profile of ["D7_IMPORT","D3_D7_IMPORT"]){
    const relay=createOriginalKernelNativeRelay({profile,currentEpoch:()=>1,onAttach:()=>true});
    try{
      if(profile==="D3_D7_IMPORT")await assert.rejects(d7Attach(relay),{code:"T3_D3_ORIGINAL_KERNEL_OPERATIONS_REQUIRED"});
      const r=await d7Attach(relay,d7RelaySession([...d7RelayOperations,...d3,"t2.exportPackage","t2.confirmExport"]));
      assert.equal(r.nativeD7Import,true);
      assert.equal(relay.nativeKernel.hasOperation("t2.importCommit"),true);
      assert.equal(relay.nativeKernel.hasOperation("t1.commitObjectGraph"),profile==="D3_D7_IMPORT");
      assert.equal(typeof relay.nativeKernel.commitObjectGraph,profile==="D3_D7_IMPORT"?"function":"undefined");
      for(const method of ["exportPackage","confirmExport"])assert.equal(relay.nativeKernel[method],undefined);
      assert.equal(relay.nativeKernel.hasOperation("t2.exportPackage"),false);
    }finally{relay.close();}
  }
});
test("D7 original relay preserves exact archive bytes through authenticated HTTP and never reissues commands",{timeout:12000},async()=>{
  const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,onAttach:()=>true});
  const f=await fixture({originalKernelRelayFor:()=>relay});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    const {sessionId,nativeD7Import}=await f.browser.originalKernelRelay("attach",{sessionInfo:d7RelaySession()});
    assert.equal(nativeD7Import,true);
    const backing=new Uint8Array([99,0,255,128,17,99]),slice=backing.subarray(1,5);
    const pending=relay.nativeKernel.importPreview(slice);backing.fill(42);
    const command=await f.browser.originalKernelRelay("next",{sessionId});
    assert.deepEqual(command,{kind:"COMMAND",id:command.id,method:"importPreview",args:["AP-AEQ"]});
    assert.deepEqual(decodeOriginalImportArchive(command.args[0]),new Uint8Array([0,255,128,17]));
    assert.deepEqual(await f.browser.originalKernelRelay("next",{sessionId}),{kind:"IDLE"});
    await assert.rejects(f.browser.originalKernelRelay("result",{sessionId,id:command.id+1,ok:true,result:{}}),
      {code:"T3_D3_ORIGINAL_KERNEL_RESULT_UNEXPECTED"});
    const handle={preview_token:"preview:fixture",package_digest:"a".repeat(64)};
    await f.browser.originalKernelRelay("result",{sessionId,id:command.id,ok:true,result:handle});
    assert.deepEqual(await pending,handle);
    const plan={preview_token:handle.preview_token,package_digest:handle.package_digest,plan:{mode:"merge"}};
    const commit=relay.nativeKernel.importCommit(plan);plan.plan.mode="full";
    const work=await f.browser.originalKernelRelay("next",{sessionId});
    assert.equal(work.method,"importCommit");assert.equal(work.args[0].plan.mode,"merge");
    const receipt={import_id:"import:fixture"};
    await f.browser.originalKernelRelay("result",{sessionId,id:work.id,ok:true,result:receipt});
    assert.deepEqual(await commit,receipt);
    await assert.rejects(f.browser.originalKernelRelay("result",{sessionId,id:work.id,ok:true,result:receipt}),
      {code:"T3_D3_ORIGINAL_KERNEL_RESULT_UNEXPECTED"});
    const cancel=relay.nativeKernel.importCancel("preview:other");
    const next=await f.browser.originalKernelRelay("next",{sessionId});
    assert.equal(next.method,"importCancel");assert.deepEqual(next.args,["preview:other"]);
    await f.browser.originalKernelRelay("result",{sessionId,id:next.id,ok:true,result:true});
    assert.equal(await cancel,true);
  }finally{stop();relay.close();await f.close();}
});
test("D7 native archive wire rejects malformed and out-of-bound encodings",async()=>{
  for(const input of ["","A","AB","AAB","AA=","AA+","AA/"," AA","AA\n",{},"A".repeat(Math.ceil(ORIGINAL_IMPORT_ARCHIVE_LIMIT*4/3)+1)])
    assert.throws(()=>decodeOriginalImportArchive(input),{code:"T3_D7_ORIGINAL_KERNEL_ARCHIVE_INVALID"});
  for(const input of ["AA","AAA","AAAA","-_8"])assert.equal(Buffer.from(decodeOriginalImportArchive(input)).toString("base64url"),input);
  const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,onAttach:()=>true});
  try{
    await d7Attach(relay);
    for(const input of [new Uint8Array(),new Uint8Array(ORIGINAL_IMPORT_ARCHIVE_LIMIT+1),[1,2],{0:1}])
      assert.throws(()=>relay.nativeKernel.importPreview(input),{code:"T3_D7_ORIGINAL_KERNEL_ARCHIVE_INVALID"});
  }finally{relay.close();}
});
test("D7 relay rejects stale session and reports UNKNOWN for lost issued import effects",async()=>{
  for(const method of ["importCommit","importCancel"]){
    const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,onAttach:()=>true});
    try{
      const {sessionId}=await d7Attach(relay);
      const prior=relay.nativeKernel;
      const effect=prior[method](method==="importCommit"?{preview_token:"preview:fixture"}:"preview:fixture");
      const observed=assert.rejects(effect,{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
      const command=await relay.exchange({verb:"next",payload:{sessionId}},1);
      assert.equal(command.method,method);
      assert.deepEqual(await relay.exchange({verb:"next",payload:{sessionId}},1),{kind:"IDLE"});
      relay.invalidate();await observed;
      assert.equal(relay.nativeKernel,null);
      await assert.rejects(relay.exchange({verb:"result",payload:{sessionId,id:command.id,ok:true,result:true}},1),
        {code:"T3_D3_ORIGINAL_KERNEL_SESSION_CHANGED"});
      const newer=await d7Attach(relay);assert.notEqual(newer.sessionId,sessionId);
      assert.throws(()=>prior[method]("preview:fixture"),{code:"T3_D3_ORIGINAL_KERNEL_NOT_CONNECTED"});
    }finally{relay.close();}
  }
});
test("D7 relay failed effect acknowledgement closes the realm and cannot be replayed",async()=>{
  const relay=createOriginalKernelNativeRelay({profile:"D7_IMPORT",currentEpoch:()=>1,onAttach:()=>true});
  try{
    const {sessionId}=await d7Attach(relay);const prior=relay.nativeKernel;
    const call=prior.importCommit({preview_token:"preview:fixture"});
    const observed=assert.rejects(call,{code:"T3_D7_NATIVE_OUTCOME_UNKNOWN"});
    const command=await relay.exchange({verb:"next",payload:{sessionId}},1);
    assert.deepEqual(await relay.exchange({verb:"result",payload:{sessionId,id:command.id,ok:false,code:"FIXTURE_ERROR"}},1),{accepted:true});
    await observed;assert.equal(relay.attached,false);
    assert.throws(()=>prior.importCommit({preview_token:"preview:fixture"}),{code:"T3_D3_ORIGINAL_KERNEL_NOT_CONNECTED"});
  }finally{relay.close();}
});


test("D7 startup description is configuration only through original authenticated Control",async()=>{
  for(const profile of ["D3","D7_IMPORT","D3_D7_IMPORT"]){
    let attaches=0;
    const relay=createOriginalKernelNativeRelay({profile,currentEpoch:()=>1,onAttach:()=>{attaches++;return true;}});
    const f=await fixture({originalKernelRelayFor:()=>relay});
    const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
    try{
      assert.deepEqual(await f.browser.originalKernelRelay("describe",{}),{
        schema:"IWXA_ORIGINAL_KERNEL_RELAY_CAPABILITY/1",nativeD7ImportConfigured:profile!=="D3"});
      assert.equal(attaches,0);assert.equal(relay.attached,false);assert.equal(relay.nativeKernel,null);
      await assert.rejects(f.browser.originalKernelRelay("describe",{profile:"D7_IMPORT"}),
        {code:"T3_D7_ORIGINAL_KERNEL_RELAY_DESCRIPTION_INVALID"});
      assert.equal(attaches,0);
      relay.close();
      assert.equal((await f.browser.originalKernelRelay("describe",{})).nativeD7ImportConfigured,profile!=="D3");
      assert.equal(relay.nativeKernel,null);
    }finally{stop();relay.close();await f.close();}
  }
});
test("legacy original relay description never calls legacy exchange or enables D7",async()=>{
  let calls=0;
  const f=await fixture({originalKernelRelayFor:()=>({exchange:async()=>{calls++;throw Error("LEGACY");}})});
  const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    assert.deepEqual(await f.browser.originalKernelRelay("describe",{}),{
      schema:"IWXA_ORIGINAL_KERNEL_RELAY_CAPABILITY/1",nativeD7ImportConfigured:false});
    assert.equal(calls,0);
  }finally{stop();await f.close();}
});
test("absent original relay remains optional and description requires live authenticated Control",async()=>{
  const f=await fixture();const stop=f.browser.subscribeSignedAccessInvalidation(()=>{});
  try{
    await assert.rejects(f.browser.originalKernelRelay("describe",{}),{code:"T3_D3_ORIGINAL_KERNEL_RELAY_NOT_AVAILABLE"});
    const response=await fetch(f.origin+"/api/t3/original-kernel",{method:"POST",
      headers:{"Content-Type":"application/json",Origin:f.origin,"X-IWXA-Context-Epoch":"1"},
      body:JSON.stringify({verb:"describe",payload:{}})});
    assert.equal(response.ok,false);
    f.invalidate();
  }finally{stop();await f.close();}
});
