import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createTrustedOriginalCompanyWorkspacePersistence,ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA} from '../src/t3/original-company-workspace-persistence.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const scope={organizationId:'org:factory',workspaceId:'workspace:factory',personId:'person:manager',contextEpoch:1};
const submissionId='a'.repeat(32),agentTaskId='TASK-CHAT-'+sha(submissionId).slice(0,24),resultId='RES-accepted';
const objective='Сопоставить отчеты и уточнить срок производства';
const sources=[{packageSha256:'1'.repeat(64),previewDigest:'2'.repeat(64)}];
const resultSha='a'.repeat(64),acceptedSha='b'.repeat(64);
const acceptedResultText=JSON.stringify({schema:'IWXA_T3_COMPANY_ACCEPTED_RESULT/1',
 origin:{agent_task_id:agentTaskId,agent_result_id:resultId,review_id:'REVIEW-1',accepted_artifact_id:'ACCEPTED-1',
  agent_result_sha256:resultSha,accepted_artifact_sha256:acceptedSha},
 accepted_result:{task_id:agentTaskId,result_id:resultId,summary:'Производство выполнило 58 единиц.'},
 human_review:{review_id:'REVIEW-1',result_ref:{ref_id:resultId},decision:'approve_draft',result_digest:resultSha},
 accepted_artifact:{accepted_artifact_id:'ACCEPTED-1',result_ref:{ref_id:resultId},acceptance_kind:'HUMAN_ACCEPTED_DRAFT',artifact_digest:acceptedSha}});
const text=JSON.stringify({schema:'IWXA_T3_MANAGEMENT_ANALYSIS_DOCUMENT/1',organizationId:scope.organizationId,
 workspaceId:scope.workspaceId,personId:scope.personId,submissionId,agentTaskId,objective,
 objectiveSha256:sha(objective),resultId,sources,acceptedResultText});
const selection={...scope,submissionId,agentTaskId,objectiveSha256:sha(objective),resultId,sources,contentSha256:sha(text)};

function fixture(){
 const f={active:true,holder:true,review:true,readRight:true,writeRight:true,deny:false,workspace:true,
  commits:0,coreReads:0,stored:null,events:[],loseAck:false,source:text};
 const context=(op)=>({kind:'CORP',context_id:'ctx:manager',actor_id:scope.personId,
  principal_id:scope.organizationId,organization_id:scope.organizationId,role_id:'role:worker',
  grant_id:'grant:'+op,realm_id:'realm:factory',audience:'service:agent',resource:scope.workspaceId,
  workspace_id:scope.workspaceId,purpose:op==='write'?'workspace.work':'workspace.read',scope_revision:1});
 const access=op=>({currentContext:()=>({...context(op),...(f.contextPatch??{})}),
  actionFor:()=>op==='write'?'object.write':'workspace.read',operationDigest:x=>sha(JSON.stringify(x)),
  authorize:request=>{
   if(op==='write')f.beforeWrite?.();
   return {schema:'IWXA_T3_ORGANIZATION_OPERATION_DECISION/1',allowed:!(op==='write'&&f.deny),
    outcome:op==='write'&&f.deny?'DENIED':'PERMITTED',evidenceOnly:true,requestDigest:sha(JSON.stringify(request)),
    policyDigest:'c'.repeat(64),operationDigest:'d'.repeat(64),evidenceDigest:'e'.repeat(64),
    statusSequence:1,organizationId:scope.organizationId,workspaceId:scope.workspaceId,
    grantId:'grant:'+op,productionActivation:false,doesNotTransferData:true,doesNotAcceptCorporateCopy:true,
    validUntil:new Date(Date.now()+60000).toISOString()};
  },verifyDecisionBinding:(request,decision)=>decision.requestDigest===sha(JSON.stringify(request))});
 const kernel={sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6'},
  hasOperation:op=>['t1.getWorkspace','t1.getObject','t1.listEventsSince','t1.commitObjectGraph'].includes(op),
  getWorkspace:async id=>f.workspace?{workspace_id:id,profile:'generic',deleted_at:null}:null,
  getObject:async(ws,id)=>f.stored?.object_id===id?{object:structuredClone(f.stored),relations:{incoming:[],outgoing:[]}}:null,
  listEventsSince:async()=>structuredClone(f.events),
  commitObjectGraph:async c=>{f.commits++;assert.equal(c.object.base_revision,0);
   assert.equal(c.object.schema_id,ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA);
   assert.equal(c.workspace_id,scope.workspaceId);assert.deepEqual(c.relation_puts,[]);assert.deepEqual(c.relation_deletes,[]);
   if(f.stored)throw Error('ORIGINAL_REVISION_CONFLICT');
   f.stored={workspace_id:c.workspace_id,object_id:c.object.object_id,schema_id:c.object.schema_id,
    schema_version:c.object.schema_version,revision:1,deleted:false,deleted_at:null,data:structuredClone(c.object.data)};
   const e={workspace_id:c.workspace_id,object_id:c.object.object_id,event_id:'event:analysis',revision:1,
    idempotency_key:c.idempotency_key,event_type:c.event.event_type,payload:structuredClone(c.event.payload)};
   f.events.push(e);if(f.loseAck)throw Error('ORIGINAL_KERNEL_ACK_LOST');return {workspace_id:c.workspace_id,object:f.stored,event:e,relations_put:[]};
  }};
 f.owner=()=>createTrustedOriginalCompanyWorkspacePersistence({kernel,
  selectSignedAccess:method=>method==='commitObjectGraph'?(f.writeRight?access('write'):null):(f.readRight?access('read'):null),
  readOriginalSignedTask:()=>{throw Error('NO_INCOMING_TASK')},readInstalledCompanyArtifact:()=>{throw Error('NO_EMPLOYEE_TASK_ARTIFACT')},
  isHostActive:()=>f.active,
  readOriginalManagementHolder:()=>({schema:'IWXA_T3_ORIGINAL_MANAGEMENT_HOLDER_SESSION/1',...scope,
   credentialKeyId:'key:manager',originalReadback:true,independentHolder:f.holder,holderProofVerified:true,
   holderProofValidUntil:new Date(Date.now()+60000).toISOString(),productionActivation:false,authorizationEstablished:false,
   groupStates:{issue:'SIGNED_ACTIVE',review:f.review?'SIGNED_ACTIVE':'HOLD'},...(f.holderPatch??{})}),
  readInstalledManagementAnalysis:async input=>{f.coreReads++;assert.equal(input.submissionId,submissionId);
   return {schema:'IWXA_AGENT_MANAGEMENT_ANALYSIS_PUBLICATION_SOURCE/1',humanAccepted:true,originalCoreReadback:true,
    contentSha256:sha(f.source),text:f.source,...(f.sourcePatch??{})};}});
 return f;
}
test('one independent accepted analysis becomes one original Workspace document and Event without incoming assignment',async()=>{
 const f=fixture(),p=f.owner(),v=await p.commitManagementAnalysis(selection);
 assert.equal(v.state,'MANAGEMENT_ANALYSIS_PUBLISHED');assert.equal(v.originalKernelReadback,true);
 assert.equal(v.decisionMade,false);assert.equal(v.applicationPerformed,false);assert.equal(v.deliveredToCompany,false);
 assert.equal(f.commits,1);assert.equal(f.coreReads,2);assert.equal(f.stored.data.text,text);
 assert.equal(f.stored.data.title,objective);assert.equal(f.events[0].payload.contentSha256,sha(text));
 const cold=await f.owner().recoverManagementAnalysis(selection);
 assert.equal(cold.originalObjectId,v.originalObjectId);assert.equal(cold.originalKernelReadback,true);
 assert.equal(cold.retrySafe,false);assert.equal(f.commits,1);
 const again=await p.commitManagementAnalysis(selection);assert.equal(again.alreadyCommitted,true);assert.equal(f.commits,1);
});
test('no signed manager, review DATA, write ACTION, existing Workspace or accepted Core means no publication',async()=>{
 for(const patch of [{holder:false},{review:false},{readRight:false},{writeRight:false},{workspace:false},{deny:true},
  {sourcePatch:{humanAccepted:false}},{sourcePatch:{originalCoreReadback:false}},{source:'wrong text'}]){
  const f=Object.assign(fixture(),patch),p=f.owner();
  await assert.rejects(p.commitManagementAnalysis(selection),e=>e.outcome==='DENIED');assert.equal(f.commits,0);
  assert.equal(p.outcomeUnknown,false);
 }
});
test('foreign scope, changed intent, another Task and modified Result are refused',async()=>{
 for(const patch of [{personId:'person:foreign'},{workspaceId:'workspace:foreign'},{contextEpoch:2},
  {agentTaskId:'TASK-CHAT-'+'b'.repeat(24)},{resultId:'RES-other'},{objectiveSha256:'c'.repeat(64)}]){
  const f=fixture();await assert.rejects(f.owner().commitManagementAnalysis({...selection,...patch}));
  assert.equal(f.commits,0);
 }
});
test('signed JIT rechecks actual manager at dispatch; revocation cannot create Object',async()=>{
 const f=fixture();f.beforeWrite=()=>{f.review=false;};
 await assert.rejects(f.owner().commitManagementAnalysis(selection),e=>e.outcome==='DENIED');
 assert.equal(f.commits,0);
});
test('lost ACK recovers exact original Object/Event without second dispatch',async()=>{
 const f=fixture();f.loseAck=true;const p=f.owner();
 await assert.rejects(p.commitManagementAnalysis(selection),e=>e.outcome==='UNKNOWN');
 assert.equal(p.outcomeUnknown,true);assert.equal(f.commits,1);
 await assert.rejects(p.commitManagementAnalysis(selection),/PREVIOUS_OUTCOME_UNKNOWN/);
 assert.equal((await f.owner().recoverManagementAnalysis(selection)).originalKernelReadback,true);
 f.events=[];await assert.rejects(f.owner().recoverManagementAnalysis(selection),/EVENT_CHANGED/);
 assert.equal(f.commits,1);
});
test('absence is unknown and modified content is never silently accepted',async()=>{
 const f=fixture();assert.equal((await f.owner().recoverManagementAnalysis(selection)).state,'OUTCOME_UNKNOWN');
 await f.owner().commitManagementAnalysis(selection);f.stored.data.text+='tampered';
 await assert.rejects(f.owner().recoverManagementAnalysis(selection),/CONTENT_CHANGED/);
 assert.equal(f.commits,1);
});
