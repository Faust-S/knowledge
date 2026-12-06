import test from 'node:test';
import assert from 'node:assert/strict';
import {selectQualificationKernelCandidate,qualificationKernelCandidateFields,COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT} from '../scripts/installed-kernel-candidate.mjs';

const env={GITHUB_REPOSITORY:'Faust-S/Center',GITHUB_REF:'refs/heads/ci/once/agent067-protected-history/'+'a'.repeat(40),GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted'};
test('combined protected kernel uses observed archive and runtime identities without production authority',()=>{
  const result=selectQualificationKernelCandidate(COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,env);
  assert.equal(result.archiveSha256,'fe04ed17c7f7caf3354e3e576224b8693df2df699e22b83e30643c665375365e');
  assert.equal(result.files.find(x=>x.path.endsWith('/runtime.js')).sha256,'0428bdfeade544f3c962cb2913f3c48c98f1069b4928130a2bd225afa80c823e');
  assert.equal(result.releaseAccepted,false);
  assert.equal(result.productionActivation,false);
  assert.deepEqual(qualificationKernelCandidateFields(result),{
    original_kernel_candidate_artifact:COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,
    original_kernel_candidate_archive_sha256:result.archiveSha256,
    original_kernel_release_accepted:false,
  });
  const historical=selectQualificationKernelCandidate(UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,env);
  assert.notEqual(historical.archiveSha256,result.archiveSha256);
  assert.equal(selectQualificationKernelCandidate(undefined,{}),null);
});
test('combined artifact selection does not expand existing disposable qualification scope',()=>{
  for(const changed of [{GITHUB_REPOSITORY:'Faust-S/iwxa-personal-agent'},{GITHUB_REF:'refs/heads/main'},{GITHUB_ACTIONS:'false'},{RUNNER_ENVIRONMENT:'self-hosted'}]){
    assert.throws(()=>selectQualificationKernelCandidate(COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,{...env,...changed}),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
  }
  assert.throws(()=>selectQualificationKernelCandidate(COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT+'-other',env),/ID_INVALID/);
});
