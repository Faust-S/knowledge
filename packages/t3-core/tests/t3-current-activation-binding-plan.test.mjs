import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCurrentT3C3ActivationBindingPlan,buildCurrentT3C3ActivationReceipt,buildCurrentT3C3StageDSubject,T3_CURRENT_C3_CHECKS,currentC3EvidenceDigest} from '../scripts/run-c3-project-process-activation-binding-plan.mjs';
import {T3_040_PROTECTED_ACTIVATION_SUBJECT,PROJECT_PROCESS_SOURCE_ACTIVATION,projectProcessProtectedActivationGateStatus}
 from '../src/modules/base/owners/project-process-source-owner.mjs';
const x=n=>String(n).repeat(64);
const seal=(v,k)=>({...v,[k]:currentC3EvidenceDigest(v)});
function evidence(){
 // Isolated fictional evidence objects exercise validation only. Never
 // published as actual qualification/owner acceptance or used in runtime.
 const currentT3Subject={...T3_040_PROTECTED_ACTIVATION_SUBJECT,coreSourceCommit:'1'.repeat(40),coreTreeSha:'2'.repeat(40),
  nativeSourceCommit:'3'.repeat(40),agentSourceCommit:'4'.repeat(40),preAcceptanceDistSha256:x(5),
  kernelSourceSha256:x(6),workspaceSha256:x(7),productGraphSha256:x(8)};
 const basis={subjectSha256:currentC3EvidenceDigest(currentT3Subject),ownerId:'iwxa.project-process.owner',
  sourceFamilies:[...PROJECT_PROCESS_SOURCE_ACTIVATION.sourceKinds],productionWriteActivation:false,
  commonResultAcceptanceWrites:'FORBIDDEN'};
 const qualification=seal({...basis,schema:'IWXA_T3_C3_CURRENT_QUALIFICATION_V1',status:'PASS',qualificationHarnessPersistent:false,
  historicalRecoveryRequired:false,reproducibleBuildEvidenceSha256:x(9),checks:Object.fromEntries(T3_CURRENT_C3_CHECKS.map(key=>
   [key,{status:'PASS',evidenceSha256:x(1),runUrl:'https://github.com/Faust-S/knowledge/actions/runs/1'}]))},'receiptSha256');
 const ownerAdoptionApproval=seal({...basis,schema:'IWXA_T3_C3_CURRENT_OWNER_ADOPTION_V1',status:'APPROVED',decisionSource:'OWNER_EXPLICIT',
  persistence:'ORIGINAL_K036_PROTECTED_OBJECT_EVENT',qualificationReceiptSha256:qualification.receiptSha256},'receiptSha256');
 const runtimeAcceptance=seal({...basis,schema:'IWXA_T3_C3_CURRENT_RUNTIME_ACCEPTANCE_V1',status:'APPROVED',decisionSource:'OWNER_EXPLICIT',
  qualificationReceiptSha256:qualification.receiptSha256,ownerAdoptionApprovalSha256:ownerAdoptionApproval.receiptSha256,
  releaseZipSha256:currentT3Subject.preAcceptanceDistSha256},'lockSha256');
 const d4Evidence=seal({...basis,schema:'IWXA_T3_C3_CURRENT_D4_EVIDENCE_V1',status:'PASS',runtimeAcceptanceReceiptSha256:runtimeAcceptance.lockSha256,
  qualificationReceiptSha256:qualification.receiptSha256,releaseZipSha256:currentT3Subject.preAcceptanceDistSha256,
  releaseByteIdentityToPreAcceptance:true,rawStageDResultSha256:x(2)},'evidenceSha256');
 return {currentT3Subject,qualification,ownerAdoptionApproval,runtimeAcceptance,d4Evidence};
}
function reseal(o,k){delete o[k];o[k]=currentC3EvidenceDigest(o);}
test('current T3 binding plan reuses the original dual-hash gate without changing canonical authority',()=>{
 const before=structuredClone(PROJECT_PROCESS_SOURCE_ACTIVATION),e=evidence(),p=buildCurrentT3C3ActivationBindingPlan(e);
 assert.equal(p.status,'READY_FOR_EXACT_BINDING_COMMIT');assert.equal(p.nonEffects.writesAuthorizedNow,false);
 assert.equal(p.receipt.currentT3Subject.platformVersion,'0.4.0');
 assert.equal(p.receipt.kernelSourceSha256,e.currentT3Subject.kernelSourceSha256);
 assert.notEqual(p.receipt.kernelSourceSha256,e.currentT3Subject.kernelRuntimeSha256);
 assert.equal(p.proposedCanonicalActivationConfig.expectedActivationReceiptSha256,p.receipt.receiptSha256);
 assert.deepEqual(PROJECT_PROCESS_SOURCE_ACTIVATION,before);
 assert.throws(()=>projectProcessProtectedActivationGateStatus({activationReceipt:p.receipt}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
});
test('missing installed/cold qualification prevents receipt even with recomputed evidence hash',()=>{
 for(const key of ['installedCandidateMethodRoute','coldNativeRecovery','independentProtectedExchange']){
  const e=evidence();e.qualification.checks[key].status='NOT_RUN';reseal(e.qualification,'receiptSha256');
  assert.throws(()=>buildCurrentT3C3ActivationReceipt(e),{code:'T3_C3_CURRENT_QUALIFICATION_INCOMPLETE'});
 }
});
test('historical acceptance, missing owner decision and mismatched D4 cannot yield a current receipt',()=>{
 const a=evidence();a.currentT3Subject.platformVersion='0.3.3';
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(a),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
 const b=evidence();b.ownerAdoptionApproval.decisionSource='SYNTHETIC';reseal(b.ownerAdoptionApproval,'receiptSha256');
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(b),{code:'T3_C3_CURRENT_OWNER_ADOPTION_REQUIRED'});
 const c=evidence();c.runtimeAcceptance.releaseZipSha256=x(4);reseal(c.runtimeAcceptance,'lockSha256');
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(c),{code:'T3_C3_CURRENT_RUNTIME_ACCEPTANCE_REQUIRED'});
 const d=evidence();d.d4Evidence.releaseZipSha256=x(3);reseal(d.d4Evidence,'evidenceSha256');
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(d),{code:'T3_C3_CURRENT_D4_REQUIRED'});
 const e=evidence();e.currentT3Subject.coreSourceCommit='a'.repeat(40);
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(e),{code:'T3_C3_CURRENT_EVIDENCE_SUBJECT_MISMATCH'});
});

test('pre-D4 preparation uses the full exact accepted T3 subject without requiring or manufacturing a D4 result',()=>{
 const before=structuredClone(PROJECT_PROCESS_SOURCE_ACTIVATION),e=evidence();
 delete e.d4Evidence;
 const d=buildCurrentT3C3StageDSubject(e);
 assert.equal(d.currentT3Subject.platformVersion,'0.4.0');
 assert.equal(d.currentT3Subject.kernelVersion,'0.3.6');
 assert.equal(d.requiredExecution.originalRuntimeContractVersion,'1.3.0');
 assert.deepEqual(d.expectedArtifacts,{
  platformArchiveSha256:e.currentT3Subject.platformArchiveSha256,
  platformManifestSha256:e.currentT3Subject.platformManifestSha256,
  kernelArchiveSha256:e.currentT3Subject.kernelArchiveSha256,
  kernelRuntimeSha256:e.currentT3Subject.kernelRuntimeSha256,
  compiledWorkspaceZipSha256:e.currentT3Subject.workspaceSha256,
  oneDistZipSha256:e.currentT3Subject.preAcceptanceDistSha256});
 assert.equal(d.qualificationReceiptSha256,e.qualification.receiptSha256);
 assert.equal(d.ownerAdoptionApprovalSha256,e.ownerAdoptionApproval.receiptSha256);
 assert.equal(d.runtimeAcceptanceReceiptSha256,e.runtimeAcceptance.lockSha256);
 assert.equal(d.stageDPassed,false);assert.equal(d.productAccepted,false);
 assert.equal(d.productionWriteActivation,false);
 assert.equal(d.qualificationHarnessPersistent,false);
 assert.equal(d.commonResultAcceptanceWrites,'FORBIDDEN');
 assert.equal(Object.hasOwn(d,'evidenceSha256'),false);
 const {executionSubjectSha256,...body}=d;
 assert.equal(executionSubjectSha256,currentC3EvidenceDigest(body));
 assert.deepEqual(PROJECT_PROCESS_SOURCE_ACTIVATION,before);
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(e),{code:'T3_C3_D4_HASH_REQUIRED'});
 assert.throws(()=>buildCurrentT3C3ActivationReceipt({...e,d4Evidence:d}),{code:'T3_C3_D4_HASH_REQUIRED'});
});
test('pre-D4 preparation denies partial qualifications, historical subject, unapproved and mismatched decisions',()=>{
 for(const key of ['coldNativeRecovery','installedCandidateMethodRoute']){
  const e=evidence();e.qualification.checks[key].status='PARTIAL';reseal(e.qualification,'receiptSha256');
  assert.throws(()=>buildCurrentT3C3StageDSubject(e),{code:'T3_C3_CURRENT_QUALIFICATION_INCOMPLETE'});
 }
 for(const change of [
  e=>delete e.qualification,
  e=>delete e.ownerAdoptionApproval,
  e=>delete e.runtimeAcceptance,
  e=>{e.ownerAdoptionApproval.decisionSource='SYNTHETIC';reseal(e.ownerAdoptionApproval,'receiptSha256')},
  e=>{e.runtimeAcceptance.decisionSource='SYNTHETIC';reseal(e.runtimeAcceptance,'lockSha256')},
  e=>{e.runtimeAcceptance.releaseZipSha256=x(4);reseal(e.runtimeAcceptance,'lockSha256')},
  e=>{e.currentT3Subject.runtimeContractVersion='1.2.0'},
  e=>{e.currentT3Subject.kernelVersion='0.3.5'},
  e=>{e.currentT3Subject.productGraphSha256=x(3)}
 ]){
  const e=evidence();change(e);assert.throws(()=>buildCurrentT3C3StageDSubject(e));
 }
});
