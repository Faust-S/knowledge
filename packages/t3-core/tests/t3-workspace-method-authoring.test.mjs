import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectProcessSourceOwnerQualificationHarness} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {createWorkspaceMethodAuthoringPort} from '../src/t3/workspace-method-authoring.mjs';
import {createTrustedProtectedProjectProcessWriteOwner} from '../src/t3/workspace-method-stage-reader.mjs';
import {createWorkspaceMethodRoutePort,workflowRouteOutcomeUnknown} from '../src/t3/workspace-method-route-port.mjs';
const workspaceId='workspace:authoring',contextEpoch='7',projectId='purchase';
const base={workspaceId,contextEpoch,projectId};
const draft={templateId:'purchase-method',templateRevision:'1',projectId,name:'Supplier comparison',
 objective:'Select a supplier',domainApplicability:['generic'],materials:[{object_id:'offers',revision:1}],
 steps:[{id:'analyse',name:'Compare offers',actor:'agent',instruction:'Compare purchase offers',dependsOn:[],materialIds:['offers']},
 {id:'recommend',name:'Recommend',actor:'human',instruction:'Use accepted comparison',dependsOn:['analyse'],materialIds:['offers']}]};
const create={...base,draft,operationId:'create-1',knowledgeAt:'2026-11-30T10:00:00Z'};
async function fixture(){
 const {owner}=await createProjectProcessSourceOwnerQualificationHarness();
 let revision=1,active=true,reads=0;
 const port=createWorkspaceMethodAuthoringPort({owner,workspaceId,contextEpoch,
  guard:()=>{if(!active)throw Object.assign(Error('changed'),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});},
  readObject:async(ws,id)=>{reads++;return {object:{workspace_id:ws,object_id:id,
   schema_id:'fixture.material',schema_version:'1.0.0',extensions:{},revision,deleted_at:null,data:{quantity:150}}};}});
 return {port,owner,setRevision:n=>revision=n,revoke:()=>active=false,get reads(){return reads;}};
}
test('original method creation, exact repeat and open preserve the original source revision set',async()=>{
 const f=await fixture(),saved=await f.port.request('createMethod',create);
 assert.equal(saved.createdCount,3);
 assert.equal(saved.method.expected.workRefs.length,2);
 const repeat=await f.port.request('createMethod',create);
 assert.equal(repeat.alreadyPresentCount,3);
 assert.deepEqual((await f.port.request('openMethod',base)).expected,saved.method.expected);
 assert.equal((await f.port.request('inspectMethodCreation',base)).state,'COMPLETE');
 assert.equal((await f.port.request('inspectMethodCreation',create)).state,'COMPLETE');
 await assert.rejects(f.port.request('inspectMethodCreation',{...create,operationId:'other-attempt'}),{code:'METHOD_SOURCE_CREATE_CONFLICT'});
 await assert.rejects(f.port.request('inspectMethodCreation',{...create,knowledgeAt:'2026-11-30T10:01:00Z'}),{code:'METHOD_SOURCE_CREATE_CONFLICT'});
 assert.equal((await f.port.request('resumeMethodCreation',base)).alreadyPresentCount,3);
});
test('selective original revision retains unchanged predecessor and exact repeat',async()=>{
 const f=await fixture(),saved=await f.port.request('createMethod',create);
 const changed=structuredClone(draft);changed.steps[1].instruction='Review comparison and select';
 const input={...base,draft:changed,expected:saved.method.expected};
 const preview=await f.port.request('previewMethodRevision',input);
 assert.equal(preview.counts.keep,1);assert.equal(preview.counts.revise,1);
 const attempt={...input,operationId:'revise-1',knowledgeAt:'2026-11-30T10:15:00Z'};
 const revised=await f.port.request('applyMethodRevision',attempt);
 assert.deepEqual(revised.method.draft,changed);
 assert.equal(revised.method.expected.workRefs[0].revision,1);
 assert.equal(revised.method.expected.workRefs[1].revision,2);
 assert.equal((await f.port.request('inspectMethodRevision',attempt)).state,'COMPLETE');
 assert.deepEqual((await f.port.request('applyMethodRevision',attempt)).method.expected,revised.method.expected);
});
test('stale catalog, foreign epoch, supplied objects and revoked scope do not write',async()=>{
 const f=await fixture();f.setRevision(2);
 await assert.rejects(f.port.request('createMethod',create),{code:'METHOD_MATERIAL_REVIEW_REQUIRED'});
 assert.equal(await f.owner.load('project',workspaceId,projectId),null);
 const reads=f.reads;
 await assert.rejects(f.port.request('createMethod',{...create,objects:[]}),{code:'T3_METHOD_AUTHORING_REQUEST_INVALID'});
 await assert.rejects(f.port.request('createMethod',{...create,contextEpoch:'8'}),{code:'T3_METHOD_AUTHORING_SCOPE_CHANGED'});
 f.revoke();
 await assert.rejects(f.port.request('createMethod',create),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 assert.equal(f.reads,reads);
});
test('canonical production activation remains closed and read-only negotiation unchanged',async()=>{
 await assert.rejects(createTrustedProtectedProjectProcessWriteOwner({activationReceipt:{}}),
  {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 const methods=['overview','inspect','previewHandoff','previewContinuation','recoverContinuation'];
 const ro=createWorkspaceMethodRoutePort(async()=>null,{available:true,methods});
 assert.equal(ro.authoring,undefined);
 assert.throws(()=>createWorkspaceMethodRoutePort(async()=>null,{available:true,methods,authoring:['commitObjectGraph']}),
  {code:'T3_METHOD_ROUTE_PORT_INVALID'});
 assert.equal(workflowRouteOutcomeUnknown('createMethod'),'T3_METHOD_SOURCE_OUTCOME_UNKNOWN');
 assert.equal(workflowRouteOutcomeUnknown('createPersonalDraft'),'T3_METHOD_DRAFT_OUTCOME_UNKNOWN');
 assert.equal(workflowRouteOutcomeUnknown('inspectMethodRevision'),null);
});

test('exact creation cancellation review distinguishes absent writes from superseded original history',async()=>{
 const f=await fixture();
 const review={...create,reviewAbandonment:true};
 assert.equal((await f.port.request('inspectMethodCreation',review)).abandonCandidate,true);
 assert.equal((await f.owner.audit()).length,0);
 const saved=await f.port.request('createMethod',create);
 assert.equal((await f.port.request('inspectMethodCreation',review)).observedWriteCount,3);
 const changed={...draft,objective:'Updated procurement'};
 await f.port.request('applyMethodRevision',{...base,draft:changed,expected:saved.method.expected,
  operationId:'revision-after-creation',knowledgeAt:'2026-11-30T10:30:00Z'});
 const observed=await f.port.request('inspectMethodCreation',review);
 assert.equal(observed.state,'WRITE_OBSERVED');assert.equal(observed.abandonCandidate,false);
 assert.equal(observed.observedWriteCount,3);
 assert.equal((await f.port.request('inspectMethodCreation',{...review,operationId:'unrelated'})).abandonCandidate,true);
});
test('revision cancellation review detects an exact superseded target even when current inspection conflicts',async()=>{
 const f=await fixture(),saved=await f.port.request('createMethod',create);
 const changed=structuredClone(draft);changed.steps[1].instruction='Revision one';
 const attempt={...base,draft:changed,expected:saved.method.expected,
  operationId:'revision-1',knowledgeAt:'2026-11-30T10:10:00Z'};
 assert.equal((await f.port.request('inspectMethodRevision',{...attempt,reviewAbandonment:true})).abandonCandidate,true);
 const revision=await f.port.request('applyMethodRevision',attempt);
 const newer=structuredClone(changed);newer.steps[1].instruction='Revision two';
 await f.port.request('applyMethodRevision',{...base,draft:newer,expected:revision.method.expected,
  operationId:'revision-2',knowledgeAt:'2026-11-30T10:20:00Z'});
 assert.equal((await f.port.request('inspectMethodRevision',attempt)).state,'CONFLICT');
 const observed=await f.port.request('inspectMethodRevision',{...attempt,reviewAbandonment:true});
 assert.equal(observed.observedWriteCount,1);assert.equal(observed.abandonCandidate,false);
 assert.equal((await f.port.request('inspectMethodRevision',{...attempt,operationId:'never-written',reviewAbandonment:true})).abandonCandidate,true);
});
