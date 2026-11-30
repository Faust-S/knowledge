import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareApprovedCurrentC3Evidence} from '../scripts/prepare-c3-current-approved-qualification.mjs';
import {buildCurrentT3C3StageDSubject,buildCurrentT3C3ActivationReceipt,currentC3EvidenceDigest as digest,
 T3_CURRENT_C3_PREBIND_CHECKS,T3_CURRENT_C3_FINAL_INSTALLED_CHECKS} from '../scripts/run-c3-project-process-activation-binding-plan.mjs';
function reseal(o,k){delete o[k];o[k]=digest(o);}
test('owner-approved exact technical basis retains independent installed obligations',()=>{
 const e=prepareApprovedCurrentC3Evidence(),d=buildCurrentT3C3StageDSubject(e);
 assert.deepEqual(Object.keys(e.qualification.checks),T3_CURRENT_C3_PREBIND_CHECKS);
 assert.equal(e.qualification.checks.coldNativeRecovery,undefined);
 assert.equal(e.qualification.checks.installedCandidateMethodRoute,undefined);
 assert.deepEqual(d.finalInstalledQualificationRequired,T3_CURRENT_C3_FINAL_INSTALLED_CHECKS);
 assert.equal(d.stageDPassed,false);assert.equal(d.productAccepted,false);
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(e),{code:'T3_C3_D4_HASH_REQUIRED'});
});
test('owner-approved scope cannot replace the final installed obligations',()=>{
 for(const mutate of [
  q=>q.finalInstalledQualification.status='PASS',
  q=>q.finalInstalledQualification.requiredChecks.pop(),
  q=>q.productAccepted=true,
  q=>q.ownerDecisionRecordSha256='0'.repeat(64)
 ]){
  const e=prepareApprovedCurrentC3Evidence();mutate(e.qualification);reseal(e.qualification,'receiptSha256');
  assert.throws(()=>buildCurrentT3C3StageDSubject(e),{code:'T3_C3_FINAL_INSTALLED_QUALIFICATION_REQUIRED'});
 }
});
test('rehearsal or missing post-acceptance execution cannot create a staged binding',()=>{
 const e=prepareApprovedCurrentC3Evidence(),s=e.currentT3Subject;
 e.d4Evidence={schema:'IWXA_T3_C3_CURRENT_D4_EVIDENCE_V1',status:'PASS',
  subjectSha256:digest(s),ownerId:e.qualification.ownerId,sourceFamilies:e.qualification.sourceFamilies,
  productionWriteActivation:false,commonResultAcceptanceWrites:'FORBIDDEN',
  runtimeAcceptanceReceiptSha256:e.runtimeAcceptance.lockSha256,qualificationReceiptSha256:e.qualification.receiptSha256,
  releaseZipSha256:s.preAcceptanceDistSha256,releaseByteIdentityToPreAcceptance:true,rawStageDResultSha256:'1'.repeat(64)};
 reseal(e.d4Evidence,'evidenceSha256');
 assert.throws(()=>buildCurrentT3C3ActivationReceipt(e),{code:'T3_C3_CURRENT_D4_POST_ACCEPTANCE_REQUIRED'});
});
