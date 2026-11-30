import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createOriginalManagementReceiptWorkspacePort,originalEmployeeRegistryWorkspaceId} from "../src/t3/access/original-kernel-registry-state.mjs";
import {createSubjectKernelBinding} from "../src/t3/subject-access-binding.mjs";
const now=Date.parse("2026-11-30T09:00:00.000Z");
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const ids={organizationId:"org:one",authorityId:"authority:one",workspaceId:"workspace:one"};
const storage=originalEmployeeRegistryWorkspaceId(ids);
function fixture(){
  const context={kind:"CORP",context_id:"context:holder",actor_id:"person:holder",
    principal_id:ids.organizationId,organization_id:ids.organizationId,role_id:"reviewer",
    grant_id:"grant:provision",realm_id:"realm:one",audience:"host:t3",resource:ids.workspaceId,
    workspace_id:ids.workspaceId,purpose:"workspace.onboarding",scope_revision:1};
  const f={context,calls:[],digests:[],requests:[],value:null,active:true,allowed:true,loseAck:false,failCreate:false};
  f.kernel={sessionInfo:{contract_version:"1.3.0",service_id:"iwxa.admin-center.workspace"},
    hasOperation:op=>["t1.getWorkspace","t1.createWorkspace","t1.getObject","t1.commitObjectGraph"].includes(op),
    async getWorkspace(id){f.calls.push(["getWorkspace",id]);if(f.readError)throw Object.assign(Error(f.readError),{code:f.readError});
      return f.value;},
    async createWorkspace(input){f.calls.push(["createWorkspace",input]);if(f.failCreate)throw Error("create failure");
      f.value={...input,deleted_at:null,read_only:false};if(f.loseAck)throw Error("lost ACK");return f.value;},
    async getObject(){throw Error("unexpected object read");},
    async commitObjectGraph(){throw Error("unexpected graph write");}};
  f.access={currentContext:()=>context,actionFor:()=>f.action??"workspace.create",
    operationDigest:input=>{f.digests.push(input);return digest(input);},
    authorize:async request=>{f.requests.push(request);return {
      schema:"IWXA_T3_ORGANIZATION_OPERATION_DECISION/1",allowed:f.allowed&&!(f.denyCreate&&f.digests.at(-1)?.operation==="t1.createWorkspace"),outcome:f.allowed&&!(f.denyCreate&&f.digests.at(-1)?.operation==="t1.createWorkspace")?"PERMITTED":"DENIED",
      evidenceOnly:true,actorId:context.actor_id,principalId:context.principal_id,
      requestDigest:digest(request),policyDigest:digest("policy"),statusSequence:1,organizationId:ids.organizationId,
      workspaceId:ids.workspaceId,grantId:context.grant_id,operationDigest:request.operationDigest,
      evidenceDigest:digest(request),productionActivation:false,doesNotTransferData:true,
      doesNotAcceptCorporateCopy:true,validUntil:new Date(now+60000).toISOString()};},
    verifyDecisionBinding:()=>true};
  f.port=()=>createOriginalManagementReceiptWorkspacePort({...ids,kernel:f.kernel,access:f.access,
    isHostActive:()=>f.active,clock:()=>now});
  return f;
}
test("preparation requires separate confirmation, signs exact physical target, creates once and reads original Workspace",async()=>{
  const f=fixture(),p=f.port();
  assert.equal((await p.readback()).status,"NOT_CREATED");
  await assert.rejects(()=>p.initialize(),/CONFIRMATION_REQUIRED/);
  assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,0);
  const r=await p.initialize({confirmed:true});
  assert.equal(r.status,"READY");assert.equal(r.receiptWorkspaceId,storage);
  assert.equal(r.originalKernelReadback,true);assert.equal(r.registryInitialized,false);assert.equal(r.resultApplied,false);
  assert.deepEqual(f.calls.filter(([op])=>op==="createWorkspace"),[["createWorkspace",{workspace_id:storage,profile:"generic"}]]);
  assert.ok(f.digests.every(q=>q.input.workspace_id===ids.workspaceId&&q.input.original_management_storage_workspace_id===storage));
  assert.ok(f.requests.every(q=>q.resource===ids.workspaceId&&q.action==="workspace.create"&&q.purpose==="workspace.onboarding"));
  assert.equal((await p.initialize({confirmed:true})).createDispatched,false);
  assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,1);
});
test("lost ACK resolves by original readback without another create, including new port",async()=>{
  const f=fixture();f.loseAck=true;
  const p=f.port();assert.equal((await p.initialize({confirmed:true})).status,"READY");
  assert.equal((await f.port().readback()).status,"READY");
  assert.equal((await f.port().initialize({confirmed:true})).createDispatched,false);
  assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,1);
});
test("unconfirmed create outcome cannot be replayed in the same live owner",async()=>{
  const f=fixture();f.failCreate=true;const p=f.port();
  assert.equal((await p.initialize({confirmed:true})).status,"OUTCOME_UNKNOWN");
  await assert.rejects(()=>p.initialize({confirmed:true}),/READBACK_REQUIRED/);
  assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,1);
});
test("apply or wrong action cannot read or create service Workspace",async()=>{
  for(const mutate of [f=>f.context.purpose="application",f=>f.action="application.apply",
    f=>f.context.organization_id="org:other",f=>f.context.workspace_id="workspace:other",
    f=>f.allowed=false,f=>f.active=false]){
    const f=fixture();mutate(f);await assert.rejects(()=>f.port().initialize({confirmed:true}));
    assert.equal(f.calls.length,0);
  }
});
test("a failed permission read, malformed or read-only service Workspace does not authorize creation",async()=>{
  for(const mutate of [f=>f.readError="ACCESS_DENIED",f=>f.value={workspace_id:"other",profile:"generic"},
    f=>f.value={workspace_id:storage,profile:"generic",read_only:true},
    f=>f.value={workspace_id:storage,profile:"other"},f=>f.value={workspace_id:storage,profile:"generic",deleted_at:"deleted"}]){
    const f=fixture();mutate(f);await assert.rejects(()=>f.port().initialize({confirmed:true}));
    assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,0);
  }
});
test("trusted binding refuses arbitrary create input, object operations and generic Exchange alias",async()=>{
  const f=fixture(),scope={workspaceId:storage,organizationId:ids.organizationId,businessWorkspaceId:ids.workspaceId};
  const opts={kernel:f.kernel,access:f.access,clock:()=>now,managementProvisionScope:scope};
  const b=createSubjectKernelBinding(opts);
  await assert.rejects(()=>b.createWorkspace({workspace_id:ids.workspaceId,profile:"generic",extra:true}),/PROVISION_SCOPE_INVALID/);
  await assert.rejects(()=>b.createWorkspace({workspace_id:"workspace:other",profile:"generic"}));
  await assert.rejects(()=>b.getObject(ids.workspaceId,"object:one"),/PROVISION_SCOPE_INVALID/);
  await assert.rejects(()=>b.commitObjectGraph({workspace_id:ids.workspaceId}),/PROVISION_SCOPE_INVALID/);
  assert.throws(()=>createSubjectKernelBinding({...opts,corporateBusinessExchange:true}),/PROVISION_SCOPE_INVALID/);
  assert.equal(f.calls.length,0);
});
test("JIT denial at creation is a definite pre-dispatch refusal, not an unknown write",async()=>{
  const f=fixture(),p=f.port();f.denyCreate=true;
  await assert.rejects(()=>p.initialize({confirmed:true}),/ACCESS_NOT_PERMITTED/);
  assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,0);
  f.denyCreate=false;
  assert.equal((await p.initialize({confirmed:true})).status,"READY");
  assert.equal(f.calls.filter(([op])=>op==="createWorkspace").length,1);
});
