import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {currentC3EvidenceDigest as digest} from '../scripts/run-c3-project-process-activation-binding-plan.mjs';
import {PROJECT_PROCESS_SOURCE_ACTIVATION,projectProcessProtectedActivationGateStatus,
 projectProcessSourceActivationGateStatus,assertT3ProtectedProjectProcessActivationSubject,T3_040_PROTECTED_ACTIVATION_SUBJECT}
 from '../src/modules/base/owners/project-process-source-owner.mjs';
import {selectQualifiedKernelRelease} from '../src/factory2/products/domain-completion/independent-browser-witness.mjs';
const record=JSON.parse(readFileSync(new URL('../docs/C3_T3_040_K036_OWNER_APPROVED_D4_2026_11_30.json',import.meta.url),'utf8'));
const plan=record.activationBindingPlan,receipt=plan.receipt,s=receipt.currentT3Subject;
test('historical D4 evidence is intact but cannot bind the new working subject',()=>{
 const {planSha256,...planBody}=plan;
 const {evidenceSha256,...d4Body}=record.d4Evidence;
 assert.equal(digest(planBody),planSha256);
 assert.equal(digest(d4Body),evidenceSha256);
 assert.equal(digest(record.rawStageDResult),record.d4Evidence.rawStageDResultSha256);
 assert.equal(receipt.d4EvidenceSha256,evidenceSha256);
 assert.equal(PROJECT_PROCESS_SOURCE_ACTIVATION.status,'QUALIFICATION_AND_D4_PENDING');
 assert.equal(PROJECT_PROCESS_SOURCE_ACTIVATION.writesAuthorized,false);
 assert.equal(PROJECT_PROCESS_SOURCE_ACTIVATION.expectedActivationReceiptSha256,null);
 assert.equal(PROJECT_PROCESS_SOURCE_ACTIVATION.expectedActivationGateSha256,null);
 assert.throws(()=>assertT3ProtectedProjectProcessActivationSubject(receipt),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
 assert.throws(()=>projectProcessProtectedActivationGateStatus({activationReceipt:receipt}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 const gate=projectProcessSourceActivationGateStatus({activationReceipt:receipt,config:plan.proposedCanonicalActivationConfig});
 assert.equal(gate.gateSha256,plan.activationGateSha256);
 assert.equal(record.productAccepted,false);
 assert.equal(record.publicationAuthorized,false);
 assert.equal(receipt.publicationAuthorized,false);
});
test('the original registry accepts only the exact selected artifact and preserves prior selection',()=>{
 const artifact=selectQualifiedKernelRelease({kernel:s.kernelVersion,contract:s.runtimeContractVersion,artifactId:s.kernelArtifactId});
 assert.equal(artifact.releaseAccepted,true);assert.equal(artifact.productionActivation,false);
 assert.equal(artifact.sourceTreeSha256,s.kernelSourceSha256);
 assert.equal(artifact.archiveSha256,s.kernelArchiveSha256);
 assert.equal(artifact.files.find(f=>f.path==='_iwxa/runtime/0.3.6/runtime.js').sha256,s.kernelRuntimeSha256);
 const prior=selectQualifiedKernelRelease({kernel:'0.3.6',contract:'1.3.0',artifactId:'iwxa-kernel-k036-same-store-history-20261019-qualified.1'});
 assert.notEqual(prior.archiveSha256,artifact.archiveSha256);
 const current=T3_040_PROTECTED_ACTIVATION_SUBJECT;
 assert.throws(()=>selectQualifiedKernelRelease({kernel:current.kernelVersion,contract:current.runtimeContractVersion,artifactId:current.kernelArtifactId}));
});
test('a missing or altered receipt cannot open the original owner gate',()=>{
 assert.throws(()=>projectProcessProtectedActivationGateStatus({}));
 const altered=structuredClone(receipt);altered.publicationAuthorized=true;
 assert.throws(()=>projectProcessProtectedActivationGateStatus({activationReceipt:altered}));
});
