import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewCurrentT3C3Readiness} from '../scripts/review-c3-current-t3-readiness.mjs';
import {buildCurrentT3C3ActivationReceipt,currentC3EvidenceDigest} from '../scripts/run-c3-project-process-activation-binding-plan.mjs';
import {PROJECT_PROCESS_SOURCE_ACTIVATION} from '../src/modules/base/owners/project-process-source-owner.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../docs/'+name,import.meta.url),'utf8'));
const fixture=()=>[read('C3_T3_040_K036_CURRENT_SUBJECT_TECHNICAL_REVIEW.json'),
 read('C3_T3_040_K036_CURRENT_RUN_OBSERVATIONS.json')];
test('actual observed candidate review: six technical passes, two incomplete installed conditions',()=>{
 const [subject,observations]=fixture(),before=structuredClone(PROJECT_PROCESS_SOURCE_ACTIVATION);
 const review=reviewCurrentT3C3Readiness(subject,observations);
 assert.equal(review.completedTechnicalChecks,6);assert.equal(review.partialChecks,2);
 assert.equal(review.checks.coldNativeRecovery.status,'PARTIAL');
 assert.equal(review.checks.installedCandidateMethodRoute.status,'PARTIAL');
 assert.equal(review.joinedRecovery.status,'QUALIFICATION_ONLY_PASS');
 assert.deepEqual([review.joinedRecovery.checks,review.joinedRecovery.signedProofs,
  review.joinedRecovery.protectedCommits],[55,358,[4,2,0]]);
 assert.equal(review.joinedRecovery.requestSidecar,false);
 assert.equal(review.joinedRecovery.installedCoreEndToEnd,false);
 assert.equal(review.joinedRecovery.installedGuiRoute,false);
 assert.equal(review.savedMethodWitnessSource.controls,31);
 assert.equal(review.savedMethodWitnessSource.installedCoreEndToEnd,false);
 assert.equal(review.checks.coldNativeRecovery.evidence.length,3);
 assert.equal(review.checks.installedCandidateMethodRoute.evidence.length,3);
 assert.equal(Object.values(review.checks).filter(x=>x.status==='TECHNICAL_PASS').length,6);
 assert.equal(review.ownerApprovalGranted,false);assert.equal(review.qualificationReceiptIssued,false);
 assert.deepEqual(PROJECT_PROCESS_SOURCE_ACTIVATION,before);
 assert.equal(review.productionWriteActivation,false);
 assert.deepEqual(reviewCurrentT3C3Readiness(subject,observations),review);
 const {reviewSha256,...body}=review;assert.equal(currentC3EvidenceDigest(body),reviewSha256);
});
test('observational review is not an original qualification receipt and cannot authorize binding',()=>{
 const [subject,observations]=fixture(),review=reviewCurrentT3C3Readiness(subject,observations);
 assert.throws(()=>buildCurrentT3C3ActivationReceipt({currentT3Subject:subject.currentT3Subject,qualification:review}),
  {code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
});
test('historical or mutated candidate rejected even with recomputed self-hash',()=>{
 const [subject,observations]=fixture();
 subject.currentT3Subject.kernelVersion='0.3.5';
 delete subject.recordSha256;subject.recordSha256=currentC3EvidenceDigest(subject);
 assert.throws(()=>reviewCurrentT3C3Readiness(subject,observations),{code:'C3_READINESS_REVIEW_DIGEST_MISMATCH'});
});
test('substituted job, incomplete job and foreign subject observations rejected',()=>{
 for(const change of [
  o=>o.observations.installed.jobId=1,
  o=>o.observations.installed.conclusion='failure',
  o=>o.observations.installed.headSha='0'.repeat(40),
  o=>o.subjectSha256='0'.repeat(64),
  o=>delete o.observations.physicalRecovery]){
  const [subject,observations]=fixture();change(observations);
  assert.throws(()=>reviewCurrentT3C3Readiness(subject,observations));
 }
});
test('lost evidence, changed release bytes or relabeled unfinished recovery rejected',()=>{
 for(const change of [
  o=>delete o.observations.reproducibleLifecycle.markers.ORIGINAL_SIGNED_INDEPENDENT_EXCHANGE,
  o=>o.observations.reproducibleLifecycle.markers.QUALIFICATION_ONE_DIST_ZIP_SHA256='0'.repeat(64),
  o=>o.observations.nativeRequestRecovery.markers.INSTALLED_CORE_END_TO_END='PASS',
  o=>o.observations.physicalRecovery.markers.INSTALLED_CORE_PROCESS_RESTART='PASS',
  o=>o.observations.platformGraph.markers.CURRENT_GRAPH_OWNER_ADOPTION='APPROVED',
  o=>o.observations.reproducibleLifecycle.markers.D4='PASS']){
  const [subject,observations]=fixture();change(observations);
  assert.throws(()=>reviewCurrentT3C3Readiness(subject,observations),e=>e.code.startsWith('C3_READINESS_OBSERVATION_MISMATCH:'));
 }
});

test('joined recovery is exact and cannot be relabeled as installed-product evidence',()=>{
 for(const change of [
  o=>delete o.observations.joinedNativeRecovery,
  o=>o.observations.joinedNativeRecovery.headSha='0'.repeat(40),
  o=>o.observations.joinedNativeRecovery.markers.NO_REQUEST_SIDECAR='FAIL',
  o=>o.observations.joinedNativeRecovery.markers.RESUME_JOINED_GRAPH_COMMITS='3',
  o=>o.observations.joinedNativeRecovery.markers.VERIFY_JOINED_GRAPH_COMMITS='1',
  o=>o.observations.joinedNativeRecovery.markers.CHECKPOINT_JOINED_JOURNAL_CHILD_EXIT='FAIL',
  o=>o.observations.joinedNativeRecovery.markers.INSTALLED_CORE_PROCESS_RESTART='PASS',
  o=>o.observations.joinedNativeRecovery.markers.INSTALLED_GUI_METHOD_ROUTE='PASS',
  o=>o.observations.joinedNativeRecovery.markers.PRODUCTION_WRITE_ACTIVATED='true',
  o=>o.observations.savedMethodWitnessSource.markers.INSTALLED_CORE_END_TO_END='PASS',
  o=>o.observations.savedMethodWitnessSource.markers.SAVED_METHOD_SOURCE_CONTROLS='30/31'
 ]){
  const [subject,observations]=fixture();change(observations);
  assert.throws(()=>reviewCurrentT3C3Readiness(subject,observations));
 }
});
