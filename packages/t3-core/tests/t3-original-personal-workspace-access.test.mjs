import test from 'node:test';
import assert from 'node:assert/strict';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {createPersonalWorkspaceQualificationAuthority} from './support/personal-workspace-qualification-authority.mjs';
import {createTrustedProtectedProjectProcessClient,createTrustedProtectedProjectProcessWriteOwner} from '../src/t3/workspace-method-stage-reader.mjs';
import {createProtectedRevisionGateway,assertProtectedProjectProcessGraphCommit} from '../src/modules/base/owners/project-process-protected-persistence.mjs';
import {createProjectProcessSourceOwnerQualificationHarness} from '../src/modules/base/owners/project-process-source-owner.mjs';
const ws='workspace:personal:qualified';
function setup(){
 const authority=createPersonalWorkspaceQualificationAuthority({workspaceId:ws});
 let calls=0;
 const kernel={sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',service_id:'iwxa.personal-agent.workspace'},
  hasOperation:id=>['t1.getWorkspace','t1.listObjects','t1.createWorkspace'].includes(id),
  getWorkspace:async workspace_id=>{calls++;return {workspace_id,deleted_at:null};},
  listObjects:async query=>{calls++;return [{workspace_id:query.workspace_id,object_id:'project'}];},
  createWorkspace:async input=>{calls++;return {workspace_id:input.workspace_id,deleted_at:null};}};
 const bind=name=>createSubjectKernelBinding({kernel,access:authority.resolve(name),
   clock:authority.clock,isHostActive:authority.isHostActive});
 Object.defineProperty(authority,'calls',{get:()=>calls});
 return Object.assign(authority,{bind});
}
test('original production PERSONAL proof selects one DATA and one ACTION grant without corporate enrollment',async()=>{
 const f=setup(),read=f.bind('getWorkspace'),write=f.bind('createWorkspace');
 assert.equal(f.resolve('listAssets'),f.resolve('getObject'));
 assert.equal(f.resolve('activity.read'),null);
 assert.equal(f.resolve('exportPackage'),null);
 assert.equal((await f.resolve('getObject').currentContext()).organization_id,null);
 assert.notEqual((await f.resolve('getObject').currentContext()).grant_id,(await f.resolve('createWorkspace').currentContext()).grant_id);
 assert.equal((await read.getWorkspace(ws)).workspace_id,ws);
 assert.equal((await read.listObjects({workspace_id:ws})).length,1);
 await assert.rejects(read.createWorkspace({workspace_id:ws}),{code:'T3_PERSONAL_WORKSPACE_OPERATION_DENIED'});
 await assert.rejects(read.getWorkspace('workspace:other'));
 assert.equal((await write.createWorkspace({workspace_id:ws})).workspace_id,ws);
 assert.equal(f.calls,3);assert.equal(f.proofs,3);assert.equal(f.reads,3);
 f.revoke();await assert.rejects(read.getWorkspace(ws));assert.equal(f.calls,3);
 assert.equal((await write.createWorkspace({workspace_id:ws})).workspace_id,ws);
 f.change();await assert.rejects(read.getWorkspace(ws));assert.throws(()=>f.resolve('getWorkspace'),{code:'T3_PERSONAL_WORKSPACE_CONTEXT_CHANGED'});
});

test('production protected Project/Process writer stays closed before exact activation',async()=>{
 await assert.rejects(createTrustedProtectedProjectProcessWriteOwner({activationReceipt:{}}),
  {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
});

test('separate signed PERSONAL ACTION dispatches only original protected producer commands',async()=>{
 const authority=createPersonalWorkspaceQualificationAuthority({workspaceId:ws});
 const svc='iwxa.personal-agent.workspace',objects=new Map(),revisions=new Map(),events=[];
 let dispatches=0,last,permit=true;
 // Physical receipt fixture only. The exact original Runtime is tested
 // separately by probe-k036-c3-mapping --protected-personal-signed-write.
 const kernel={sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',service_id:svc},
  hasOperation:op=>['getObject','listObjects','listEventsSince','getObjectRevision','commitObjectGraph'].some(m=>op==='t1.'+m),
  getObject:async(w,id)=>objects.has(id)?{object:objects.get(id),relations:{incoming:[],outgoing:[]}}:null,
  listObjects:async q=>[...objects.values()].filter(o=>o.schema_id===q.schema_id),
  listEventsSince:async()=>events,getObjectRevision:async(w,id)=>revisions.get(id)??null,
  commitObjectGraph:async input=>{
    dispatches++;last=structuredClone(input);
    const r=input.object.data.record;
    const object={workspace_id:ws,object_id:input.object.object_id,schema_id:r.family,
     schema_version:'1.0.0',created_by_service:svc,revision:r.revision,deleted_at:null,data:{record:r}};
    const {createHash}=await import('node:crypto');
    const event={workspace_id:ws,event_type:'iwxa.kernel.protected-revision.v1',
     event_id:'c3-revision-'+createHash('sha256').update(JSON.stringify(r.recordId)).digest('hex'),
     object_id:object.object_id,revision:r.revision,service_id:svc,payload:{protected_revision:true}};
    objects.set(object.object_id,object);events.push(event);
    revisions.set(r.recordId,{workspace_id:ws,object_id:object.object_id,schema_id:r.family,
     schema_version:'1.0.0',event_id:event.event_id,revision:r.revision,record:r});
    return {workspace_id:ws,object,event,relations_put:[]};
  }};
 const options={kernel,selectSignedAccess:authority.resolve,workspaceId:ws,
  producerServiceId:svc,isHostActive:authority.isHostActive,clock:authority.clock};
 const reader=await createTrustedProtectedProjectProcessClient(options);
 assert.equal(reader.t1.commitObjectGraph,undefined);
 const client=await createTrustedProtectedProjectProcessClient({...options,
  protectedProjectProcessPrecondition:()=>permit});
 const {gateway}=await createProtectedRevisionGateway({client,workspaceId:ws,serviceId:svc,readOnly:false});
 const {owner}=await createProjectProcessSourceOwnerQualificationHarness({gateway});
 const project={workspaceId:ws,projectId:'purchase',name:'Supplier options',domainApplicability:['generic']};
 const time='2026-11-30T00:00:00Z';
 await owner.create('project',{...project,recordId:'purchase-r1',knowledgeAt:time});
 assert.equal(dispatches,1);
 assert.equal(assertProtectedProjectProcessGraphCommit(last,ws),true);
 const normal=createSubjectKernelBinding({kernel,access:authority.resolve('commitObjectGraph'),clock:authority.clock});
 await assert.rejects(normal.commitObjectGraph(last),{code:'T3_PROTECTED_OWNER_WRITE_ACTIVATION_PENDING'});
 await assert.rejects(client.t1.commitObjectGraph({...last,idempotency_key:'different'}),{code:'T3_PROTECTED_OWNER_PRECONDITION_DENIED'});
 await assert.rejects(client.t1.commitObjectGraph({...last,workspace_id:'workspace:other'}));
 const forged=structuredClone(last);forged.object.schema_id='iwxa.result';
 await assert.rejects(client.t1.commitObjectGraph(forged),{code:'T3_PROTECTED_OWNER_PRECONDITION_DENIED'});
 permit=false;
 await assert.rejects(owner.revise('project',{...project,name:'Not permitted',baseRevisionId:'purchase-r1',recordId:'purchase-r2',knowledgeAt:time}),
  {code:'T3_PROTECTED_OWNER_PRECONDITION_DENIED'});
 assert.equal(dispatches,1);
 permit=true;
 await owner.revise('project',{...project,name:'Approved comparison',baseRevisionId:'purchase-r1',recordId:'purchase-r2',knowledgeAt:time});
 assert.equal(dispatches,2);
 assert.deepEqual((await owner.history('project',ws,'purchase')).map(row=>row.payload.name),['Supplier options','Approved comparison']);
 authority.revokeAction();
 await assert.rejects(owner.revise('project',{...project,baseRevisionId:'purchase-r2',recordId:'purchase-r3',knowledgeAt:time}));
 assert.equal(dispatches,2);
 assert.equal((await owner.load('project',ws,'purchase')).value.name,'Approved comparison');
 await assert.rejects(createTrustedProtectedProjectProcessClient({...options,
  selectSignedAccess:()=>authority.resolve('getObject'),protectedProjectProcessPrecondition:()=>true}),
  {code:'T3_PROTECTED_OWNER_SEPARATE_ACTION_REQUIRED'});
 authority.close();
 await assert.rejects(owner.load('project',ws,'purchase'));
});
