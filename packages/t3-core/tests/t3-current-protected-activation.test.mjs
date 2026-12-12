import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readInstalledProtectedProjectProcessActivation} from '../src/t3/workspace-method-stage-reader.mjs';
import {assertT3ProtectedProjectProcessActivationSubject,T3_040_PROTECTED_ACTIVATION_SUBJECT,T3_041_PROTECTED_ACTIVATION_SUBJECT,T3_044_PROTECTED_ACTIVATION_SUBJECT,
 projectProcessProtectedActivationGateStatus} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {createOriginalKernelNativeRelay} from '../src/t3/original-kernel-native-relay.mjs';
import {readCurrentT3C3OwnerDecision} from '../scripts/run-c3-project-process-activation-binding-plan.mjs';
import {selectQualifiedKernelRelease} from '../src/factory2/products/domain-completion/independent-browser-witness.mjs';
const subject=T3_044_PROTECTED_ACTIVATION_SUBJECT;
const kernelSourceSha256='55d0d23ce6dcaeebc6a08ca7ecf0233d057f25cb75c637a33a59bb6e3afef68e';
const receipt=()=>({currentT3Subject:{...subject,coreSourceCommit:'1'.repeat(40),coreTreeSha:'2'.repeat(40),
 nativeSourceCommit:'3'.repeat(40),agentSourceCommit:'4'.repeat(40),preAcceptanceDistSha256:'a'.repeat(64),
 kernelSourceSha256,workspaceSha256:'d'.repeat(64),productGraphSha256:'e'.repeat(64)},
 kernelSourceSha256,workspaceSha256:'d'.repeat(64),productGraphSha256:'e'.repeat(64),releaseZipSha256:'a'.repeat(64)});
test('current subject binds 0.4.4 and original component-only accepted protected Kernel',()=>{
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
 const kernel=JSON.parse(readFileSync(new URL('../scripts/protected-k036-combined-security-candidate-identity.json',import.meta.url)));
 assert.equal(pkg.version,subject.platformVersion);
 assert.equal(subject.platformVersion,'0.4.4');
 assert.equal(subject.platformSourceCommit,'100dcb40bfb95fbdd495a6b91c92dbc379e6e035');
 assert.equal(subject.platformArchiveSha256,'9cc30f526d0ac4dd217a22fa9d5f735c1ff2a2bfbc7a0d97b869e3e64a83b0eb');
 assert.equal(subject.platformManifestSha256,'59960c6aed47a6aebbb55c9958c7282b70a7e13213a86c1ee715ea9ae37097c6');
 assert.notEqual(subject.kernelArtifactId,'iwxa-kernel-k036-security-20261204-qualified.1');
 assert.equal(kernel.kernel,subject.kernelVersion);assert.equal(kernel.contract,subject.runtimeContractVersion);
 assert.equal(kernel.artifactId,subject.kernelArtifactId);assert.equal(kernel.sourceCommit,subject.kernelSourceCommit);
 assert.equal(kernel.archiveSha256,subject.kernelArchiveSha256);
 assert.equal(kernel.files.find(r=>r.path==='_iwxa/runtime/0.3.6/runtime.js').sha256,subject.kernelRuntimeSha256);
 // The historical candidate descriptor remains immutable; the original
 // accepted registry is the later component engineering admission.
 assert.equal(kernel.releaseAccepted,false);
 const accepted=selectQualifiedKernelRelease({kernel:subject.kernelVersion,
  contract:subject.runtimeContractVersion,artifactId:subject.kernelArtifactId});
 const record=JSON.parse(readFileSync(new URL('../docs/K036_COMBINED_PROTECTED_COMPONENT_ACCEPTANCE_2026_12_09.json',import.meta.url)));
 assert.equal(record.scope,'EXACT_KERNEL_COMPONENT_ONLY');
 assert.equal(record.productAccepted,false);
 assert.equal(accepted.releaseAccepted,true);
 assert.equal(accepted.productionActivation,false);
 assert.equal(record.productionActivation,false);
 assert.equal(accepted.archiveSha256,subject.kernelArchiveSha256);
 assert.equal(accepted.sourceTreeSha256,kernelSourceSha256);
 assert.equal(record.sourceTreeSha256,kernelSourceSha256);
 assert.equal(record.archiveSha256,accepted.archiveSha256);
 assert.equal(record.sourceCommit,subject.kernelSourceCommit);
 assert.deepEqual(accepted.files,record.files);
 assert.deepEqual(accepted.files,kernel.files);
 assert.equal(assertT3ProtectedProjectProcessActivationSubject(receipt()),true);
});
test('historic subject, changed platform, artifact, contract, core and release identities cannot transfer',()=>{
 const changes=[r=>delete r.currentT3Subject,r=>r.currentT3Subject.platformVersion='0.3.3',
  r=>r.currentT3Subject.kernelArtifactId='iwxa-kernel-k036-protected-history-20261129-candidate.1',
  r=>r.currentT3Subject.platformVersion='0.4.0',
  r=>r.currentT3Subject.platformVersion='0.4.1',
  r=>r.currentT3Subject.platformArchiveSha256=T3_041_PROTECTED_ACTIVATION_SUBJECT.platformArchiveSha256,
  r=>r.currentT3Subject.platformManifestSha256=T3_041_PROTECTED_ACTIVATION_SUBJECT.platformManifestSha256,
  r=>r.currentT3Subject.kernelArtifactId='iwxa-kernel-k036-security-20261204-qualified.1',
  r=>r.currentT3Subject.kernelArtifactId=T3_040_PROTECTED_ACTIVATION_SUBJECT.kernelArtifactId,
  r=>r.currentT3Subject.kernelArchiveSha256=T3_040_PROTECTED_ACTIVATION_SUBJECT.kernelArchiveSha256,
  r=>r.currentT3Subject.kernelVersion='0.3.5',r=>r.currentT3Subject.runtimeContractVersion='1.2.0',
  r=>r.currentT3Subject.kernelRuntimeSha256='b'.repeat(64),r=>r.currentT3Subject.platformArchiveSha256='b'.repeat(64),
  r=>r.currentT3Subject.coreTreeSha='bad',r=>r.releaseZipSha256='b'.repeat(64),
  r=>r.kernelSourceSha256=subject.kernelRuntimeSha256,r=>r.workspaceSha256='a'.repeat(64),
  r=>r.productGraphSha256='a'.repeat(64),r=>r.currentT3Subject.extra=true];
 for(const change of changes){const r=receipt();change(r);
  assert.throws(()=>assertT3ProtectedProjectProcessActivationSubject(r),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});}
});
test('0.4.4 rejects a substituted original Kernel source digest even with matching receipt fields',()=>{
 for(const substituted of ['c'.repeat(64),subject.kernelRuntimeSha256]){
  const r=receipt();
  r.currentT3Subject.kernelSourceSha256=substituted;
  r.kernelSourceSha256=substituted;
  assert.throws(()=>assertT3ProtectedProjectProcessActivationSubject(r),
   {code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
 }
});
test('historical identity remains inspectable but cannot be mixed with the current platform',()=>{
 for(const old of [T3_040_PROTECTED_ACTIVATION_SUBJECT,T3_041_PROTECTED_ACTIVATION_SUBJECT]){
  const historical=receipt();
  historical.currentT3Subject={...historical.currentT3Subject,...old};
  assert.equal(assertT3ProtectedProjectProcessActivationSubject(historical),true);
  assert.throws(()=>projectProcessProtectedActivationGateStatus({activationReceipt:historical}),
   {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 }
});
test('0.4.4 structural subject cannot substitute for a new exact owner decision',()=>{
 assert.throws(()=>readCurrentT3C3OwnerDecision(receipt().currentT3Subject),
  {code:'T3_C3_EXACT_OWNER_QUALIFICATION_DECISION_REQUIRED'});
});
test('current subject identity alone is not owner activation',()=>{
 assert.throws(()=>projectProcessProtectedActivationGateStatus({activationReceipt:receipt()}),
  {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
});
test('native PERSONAL write attachment is unavailable without the canonical current receipt',async()=>{
 const ops=['getWorkspace','getObject','listObjects','getObjectRevision','listAssets','getAsset','listEventsSince','commitObjectGraph','createWorkspace'].map(x=>'t1.'+x);
 for(const activationReceipt of [null,receipt()]){
  let attached=0;
  const relay=createOriginalKernelNativeRelay({currentEpoch:()=>4,onAttach:()=>{attached++;return true;},
   attachmentProfile:()=> 'PERSONAL_WORKFLOW_WRITE',protectedWorkspaceFor:()=> 'workspace:personal',
   protectedProjectProcessActivationReceipt:activationReceipt});
  try{
   await assert.rejects(relay.exchange({verb:'attach',payload:{sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',
    service_id:'iwxa.personal-agent.workspace',granted_operations:ops}}},4),
    {code:activationReceipt?'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING':'T3_PROTECTED_OWNER_HOST_REQUIRED'});
   assert.equal(relay.attached,false);assert.equal(attached,0);assert.equal(relay.nativeKernel,null);
  }finally{relay.close();}
 }
});

test('installed PERSONAL Host does not invent activation from a missing or injected receipt',t=>{
 const root=mkdtempSync(join(tmpdir(),'iwxa-t304-installed-protected-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 assert.equal(readInstalledProtectedProjectProcessActivation(root),null);
 mkdirSync(join(root,'_iwxa'));
 const file=join(root,'_iwxa','protected-project-process-activation.json');
 writeFileSync(file,JSON.stringify(receipt()));
 assert.throws(()=>readInstalledProtectedProjectProcessActivation(root),
  {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
});
