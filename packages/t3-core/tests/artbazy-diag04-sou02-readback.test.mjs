import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {observeArtBazyDiag04Sou02,ARTBAZY_DIAG04_SOU02_QUALIFICATION as plan} from '../src/modules/base/owners/qualification/artbazy-diag04-sou02-readback.mjs';
import {createProjectProcessSourceOwnerQualificationHarness} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {createWorkspaceMethodThroughSourceOwner} from '../src/modules/base/owners/project-process-method-materialization.mjs';
import {readWorkspaceMethodFromSourceOwner} from '../src/modules/base/owners/project-process-method-readback.mjs';
import {previewWorkspaceMethodStageHandoff} from '../src/modules/base/owners/project-process-method-stage-input.mjs';
const original=JSON.parse(readFileSync(new URL('./support/artbazy-diag04-original-plan.json',import.meta.url),'utf8'));
const projectId=original.draft.projectId;
const workspaceId='sou-qualification-artbazy-diag04';
async function fixture(){
 const {owner,qualificationOnly,persistent}=await createProjectProcessSourceOwnerQualificationHarness();
 assert.deepEqual([qualificationOnly,persistent],[true,false]);
 await createWorkspaceMethodThroughSourceOwner({owner,workspaceId,draft:original.draft,objects:[],
  recordIds:{project:'SIM-D03-PROJECT',works:Object.fromEntries(original.draft.steps.map(x=>[projectId+'.'+x.id,'SIM-WORK-'+x.id]))},
  knowledgeAt:'2026-12-19T14:00:00Z'});
 const expected=await readWorkspaceMethodFromSourceOwner({owner,workspaceId,projectId});
 const scope={mode:'SYNTHETIC_T3_QUALIFICATION',workspaceId,organizationId:'SIM-ORG-ARTBAZY',caseId:original.caseId,
  sourceRevision:original.sourceRevision,focusEpoch:1};
 const focusListeners=new Set(),reads=[],requests=[];
 const focus={read:()=>scope,observe:listener=>{focusListeners.add(listener);return()=>focusListeners.delete(listener)}};
 const resultRef={family:'iwxa.result',objectId:'SIM-D03-SOU02-RESULT',recordId:'SIM-D03-RESULT-R1',revision:1};
 const acceptanceRef={family:'iwxa.acceptance',objectId:'SIM-D03-SOU02-ACCEPTANCE',recordId:'SIM-D03-ACCEPTANCE-R1',revision:1};
 // An in-memory test double for the missing original D03 confirmation port,
 // not an original result/acceptance record or a production owner.
 const response={mode:'SYNTHETIC_T3_DOMAIN_OWNER_FIXTURE',domain:'D03',owner:'artbazy',resultProducer:'ArtBazy',state:'ACCEPTED_CURRENT_MODEL_RESULT',
  readOnly:true,actor:'human',producerStep:'SOU-02',projectId,workspaceId,caseId:scope.caseId,organizationId:scope.organizationId,
  sourceRevision:scope.sourceRevision,projectRef:expected.projectRef,producerWorkRef:expected.workRefs[1],resultRef,acceptanceRef,
  confidentialTestBody:'DO NOT RETURN THE MODEL BODY'};
 const domainOwner={readQualificationOwnerConfirmation:async address=>{requests.push(address);return structuredClone(response)}};
 const projectOwner={load:(kind,ws,id)=>{reads.push([kind,ws,id]);return owner.load(kind,ws,id)}};
 const inputs={projectOwner,domainOwner,focus,expected,resultRef,acceptanceRef};
 return {owner,scope,focusListeners,inputs,reads,requests,response};
}
test('uses the original exact SOU-03 closure and addresses SOU-02 twice; does not authorize a Task',async()=>{
 const f=await fixture(),oldAudit=await f.owner.audit();
 assert.deepEqual([plan.caseId,plan.sourceRevision,plan.projectId],[original.caseId,original.sourceRevision,projectId]);
 const out=await observeArtBazyDiag04Sou02(f.inputs);
 assert.equal(out.state,'MODEL_CONFIRMATION_OBSERVED_NO_ACTIVATION');
 assert.deepEqual(out.receipt,{resultRef:f.inputs.resultRef,acceptanceRef:f.inputs.acceptanceRef});
 assert.ok(!JSON.stringify(out).includes('DO NOT RETURN'));
 assert.deepEqual([out.taskCreated,out.dispatchAuthorized,out.executionAuthority,out.writeAuthorized,out.clientDelivery],[false,false,false,false,false]);
 assert.equal(f.requests.length,2);
 assert.deepEqual(f.requests[0],f.requests[1]);
 assert.deepEqual(new Set(f.reads.filter(x=>x[0]==='work').map(x=>x[2])),new Set(['SOU-01','SOU-02','SOU-03'].map(x=>projectId+'.'+x)));
 assert.equal(f.focusListeners.size,0);
 assert.deepEqual(await f.owner.audit(),oldAudit);
});
test('the canonical Task handoff still requires an original accepted predecessor and does not reuse the prototype',async()=>{
 const f=await fixture();
 const out=await previewWorkspaceMethodStageHandoff({owner:f.owner,workspaceId,projectId,stepId:'SOU-03',expected:f.inputs.expected,
  readObject:async()=>assert.fail('no material should be read')});
 assert.deepEqual([out.state,out.taskCreated,out.dispatchAuthorized],['PREDECESSOR_RESULTS_REQUIRED',false,false]);
 assert.equal(f.requests.length,0);
});
test('without the exact result and acceptance or with mismatched owner evidence it fails closed',async()=>{
 const f=await fixture();
 assert.equal((await observeArtBazyDiag04Sou02({...f.inputs,acceptanceRef:null})).state,'EXACT_RESULT_AND_ACCEPTANCE_REQUIRED');
 assert.equal(f.reads.length,0);
 for(const bad of [{caseId:'SIM-OTHER-CASE'},{organizationId:'SIM-ORG-OTHER'},{workspaceId:'sou-qualification-artbazy-other'},
  {sourceRevision:'f'.repeat(64)},{owner:'other'},{resultProducer:'iwxa.project-process.owner'},
  {resultProducer:undefined},{actor:'agent'},{producerStep:'SOU-03'},
  {acceptanceRef:{...f.inputs.acceptanceRef,revision:2}},{producerWorkRef:f.inputs.expected.workRefs[2]}]){
  const next=await fixture();Object.assign(next.response,bad);
  assert.equal((await observeArtBazyDiag04Sou02(next.inputs)).state,'ORIGINAL_OWNER_CONFIRMATION_REQUIRED');
  assert.equal(next.requests.length,1);
  assert.equal(next.focusListeners.size,0);
 }
});
test('a changed confirmation or transient focus move stops a pending read',async()=>{
 const f=await fixture();let calls=0;
 f.inputs.domainOwner.readQualificationOwnerConfirmation=async()=>{
  if(++calls===1)return f.response;
  return {...f.response,resultRef:{...f.response.resultRef,recordId:'RESULT-R2'}};
 };
 assert.equal((await observeArtBazyDiag04Sou02(f.inputs)).state,'ORIGINAL_OWNER_CONFIRMATION_CHANGED');
 const next=await fixture();
 next.inputs.domainOwner.readQualificationOwnerConfirmation=async()=>{
  for(const callback of next.focusListeners)callback();
  return next.response;
 };
 assert.equal((await observeArtBazyDiag04Sou02(next.inputs)).state,'QUALIFICATION_FOCUS_CHANGED');
 assert.equal(next.focusListeners.size,0);
});
test('the exact original owner detects a Work revision changed while the domain confirmation was pending',async()=>{
 const f=await fixture();
 f.inputs.domainOwner.readQualificationOwnerConfirmation=async()=>{
  const row=await f.owner.load('work',workspaceId,projectId+'.SOU-03');
  await f.owner.revise('work',{...row.value,recordId:'SIM-SOU03-REVISED',baseRevisionId:row.baseRevisionId,
   expectedCanonicalRefs:row.refs,knowledgeAt:'2026-12-19T14:15:00Z'});
  return f.response;
 };
 const out=await observeArtBazyDiag04Sou02(f.inputs);
 assert.deepEqual([out.state,out.receipt,out.taskCreated],['ORIGINAL_READBACK_UNAVAILABLE',null,false]);
});

test('denial by the owner on either read leaves no receipt and never uses the first response as fallback',async()=>{
 for(const denyCall of [1,2]){
  const f=await fixture(),oldAudit=await f.owner.audit();
  let calls=0;
  f.inputs.domainOwner.readQualificationOwnerConfirmation=async()=>{
   if(++calls===denyCall)throw Object.assign(new Error('SIM-DENIED-INTERNAL-OWNER-DETAIL'),{code:'T3_ACCESS_NOT_PERMITTED'});
   return f.response;
  };
  const out=await observeArtBazyDiag04Sou02(f.inputs);
  assert.deepEqual([out.state,out.receipt,out.taskCreated,out.executionAuthority,out.writeAuthorized,out.clientDelivery],
   ['ORIGINAL_READBACK_UNAVAILABLE',null,false,false,false,false]);
  assert.equal(calls,denyCall);
  assert.equal(f.focusListeners.size,0);
  assert.ok(!JSON.stringify(out).includes('SIM-DENIED'));
  assert.deepEqual(await f.owner.audit(),oldAudit);
 }
});
