import test from 'node:test';
import assert from 'node:assert/strict';
import {DECEMBER_EVENT_MERGE_CANDIDATE_ARTIFACT as id,selectQualificationKernelCandidate,
qualificationKernelCandidateFields} from '../scripts/installed-kernel-candidate.mjs';

const ref='refs/heads/ci/once/k036-december-windows/32c3d4e56f90e111eab30afed91a1aa1d55f1867';
const admitted={GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',RUNNER_OS:'Windows',
  GITHUB_EVENT_NAME:'push',GITHUB_REPOSITORY:'Faust-S/knowledge',GITHUB_REF:ref,
  GITHUB_WORKFLOW_REF:'Faust-S/knowledge/.github/workflows/k036-december-windows.yml@refs/heads/ci/once/k036-december-windows/32c3d4e56f90e111eab30afed91a1aa1d55f1867'};
test('one exact qualification identifies the verified December candidate, not a release',()=>{
  const pin=selectQualificationKernelCandidate(id,admitted);
  assert.equal(pin.baseQualifiedArtifactId,'iwxa-kernel-k036-security-20261204-qualified.1');
  assert.equal(pin.sourceCommit,'32c3d4e56f90e111eab30afed91a1aa1d55f1867');
  assert.equal(pin.archiveSha256,'1e38dad058ae20759dbe98d3193f4c1685ecb8ff912f17d73fb99a74607fb652');
  assert.equal(pin.files.length,4);
  assert.equal(pin.files.find(row=>row.path.endsWith('/runtime.js')).sha256,'51ac1ecf3d7f9b05a0500c750ee31eabbe93c9cdff827658833a182e0ccb63ed');
  assert.equal(pin.productionActivation,false);
  assert.equal(qualificationKernelCandidateFields(pin).original_kernel_release_accepted,false);
});
for(const [field,wrong] of Object.entries({GITHUB_ACTIONS:'false',RUNNER_ENVIRONMENT:'self-hosted',
  RUNNER_OS:'Linux',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:'Faust-S/T2',
  GITHUB_REF:'refs/heads/main',GITHUB_WORKFLOW_REF:'Faust-S/knowledge/.github/workflows/other.yml@'+ref})){
  test('December candidate rejects wrong or missing '+field,()=>{
    assert.throws(()=>selectQualificationKernelCandidate(id,{...admitted,[field]:wrong}),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
    const absent={...admitted};delete absent[field];
    assert.throws(()=>selectQualificationKernelCandidate(id,absent),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
  });
}
test('candidate is never selected implicitly',()=>{
  assert.equal(selectQualificationKernelCandidate(undefined,admitted),null);
  assert.throws(()=>selectQualificationKernelCandidate(id+'-other',admitted),/ID_INVALID/);
});
