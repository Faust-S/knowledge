import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {BASE_KERNEL_ARTIFACT,CANDIDATE_KERNEL_ARTIFACT,selectQualificationKernelCandidate,
  assertQualificationKernelCandidate,qualificationKernelCandidateFields,PROTECTED_HISTORY_CANDIDATE_ARTIFACT,UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT} from '../scripts/installed-kernel-candidate.mjs';

const center={GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',GITHUB_REPOSITORY:'Faust-S/Center',
  GITHUB_REF:'refs/heads/work/2026-11-24-corporate-installed-one-core'};
const knowledge={...center,GITHUB_REPOSITORY:'Faust-S/knowledge',
  GITHUB_REF:'refs/heads/work/2026-11-25-k036-corporate-event-qualification'};

test('no implicit candidate even inside the authorized build context',()=>{
  assert.equal(selectQualificationKernelCandidate(undefined,center),null);
  assert.equal(selectQualificationKernelCandidate(undefined,{}),null);
});
test('only the exact candidate ID can be requested',()=>{
  for(const bad of [null,'',true,BASE_KERNEL_ARTIFACT,CANDIDATE_KERNEL_ARTIFACT+'-other'])
    assert.throws(()=>selectQualificationKernelCandidate(bad,center),/ID_INVALID/);
});
test('candidate pin is immutable and unaccepted in both authorized public contexts',()=>{
  const a=selectQualificationKernelCandidate(CANDIDATE_KERNEL_ARTIFACT,center);
  assert.equal(a,selectQualificationKernelCandidate(CANDIDATE_KERNEL_ARTIFACT,knowledge));
  assert.equal(a.baseQualifiedArtifactId,BASE_KERNEL_ARTIFACT);
  assert.equal(a.releaseAccepted,false);
  assert.equal(a.productionActivation,false);
  assert.equal(a.files.length,4);
  assert.equal(a.archiveSha256.length,64);
  assert.throws(()=>{a.releaseAccepted=true;},TypeError);
  assert.throws(()=>{a.files[0].sha256='fake';},TypeError);
  assert.throws(()=>a.files.push({}),TypeError);
});
test('private, local, non-disposable and wrong-branch builds reject candidate use',()=>{
  for(const bad of [{},{...center,GITHUB_ACTIONS:'false'}, {...center,RUNNER_ENVIRONMENT:'self-hosted'},
    {...center,GITHUB_REPOSITORY:'Faust-S/T2'},{...center,GITHUB_REPOSITORY:'Faust-S/T3'},
    {...center,GITHUB_REF:'refs/heads/main'},{...knowledge,GITHUB_REF:'refs/heads/main'}])
    assert.throws(()=>selectQualificationKernelCandidate(CANDIDATE_KERNEL_ARTIFACT,bad),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
});
test('candidate receipt fields never claim qualified-release acceptance',()=>{
  const pin=selectQualificationKernelCandidate(CANDIDATE_KERNEL_ARTIFACT,center);
  assert.deepEqual(qualificationKernelCandidateFields(pin),{
    original_kernel_candidate_artifact:CANDIDATE_KERNEL_ARTIFACT,
    original_kernel_candidate_archive_sha256:pin.archiveSha256,original_kernel_release_accepted:false});
  assert.deepEqual(qualificationKernelCandidateFields(null),{});
  assert.deepEqual(qualificationKernelCandidateFields({releaseAccepted:true}),{});
});
test('missing or fabricated files cannot be admitted even on the allowed runner',()=>{
  const saved=Object.fromEntries(Object.keys(center).map(k=>[k,process.env[k]]));
  const root=mkdtempSync(join(tmpdir(),'iwxa-candidate-pin-'));
  try{
    Object.assign(process.env,center);
    const pin=selectQualificationKernelCandidate(CANDIDATE_KERNEL_ARTIFACT);
    assert.throws(()=>assertQualificationKernelCandidate(root,undefined),/EXPLICIT_SELECTION_REQUIRED/);
    assert.throws(()=>assertQualificationKernelCandidate(root,CANDIDATE_KERNEL_ARTIFACT),/FILE_PATH_INVALID/);
    for(const row of pin.files){const p=join(root,row.path);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,'fabricated');}
    assert.throws(()=>assertQualificationKernelCandidate(root,CANDIDATE_KERNEL_ARTIFACT),/FILE_DIGEST_MISMATCH/);
  }finally{
    for(const [k,v] of Object.entries(saved))v===undefined?delete process.env[k]:process.env[k]=v;
    rmSync(root,{recursive:true,force:true});
  }
});

test('protected candidate uses its own exact public one-shot contexts and observed bytes',()=>{
  const publicScope={...knowledge,GITHUB_REF:'refs/heads/ci/once/kernel-protected-history-candidate/'+'a'.repeat(40)};
  const windowsScope={...center,GITHUB_REF:'refs/heads/ci/once/agent067-protected-history/'+'b'.repeat(40)};
  const pin=selectQualificationKernelCandidate(PROTECTED_HISTORY_CANDIDATE_ARTIFACT,publicScope);
  assert.equal(pin,selectQualificationKernelCandidate(PROTECTED_HISTORY_CANDIDATE_ARTIFACT,windowsScope));
  assert.equal(pin.archiveSha256,'97e59135e6cc692107ef3082c89ef23c79b48b454f3885f7a3d7014f81ac38e3');
  assert.equal(pin.files.find(r=>r.path.endsWith('/runtime.js')).sha256,'3753c891d7712f7c47dda79696dccb427b0ec8245b034bf77f0e62ebc58bbbaa');
  assert.equal(pin.releaseAccepted,false);assert.equal(pin.productionActivation,false);
  for(const env of [center,knowledge,{...publicScope,GITHUB_REF:publicScope.GITHUB_REF+'-other'},{...publicScope,GITHUB_REPOSITORY:'Faust-S/T2'},{...publicScope,RUNNER_ENVIRONMENT:'self-hosted'}])
    assert.throws(()=>selectQualificationKernelCandidate(PROTECTED_HISTORY_CANDIDATE_ARTIFACT,env),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
  assert.throws(()=>selectQualificationKernelCandidate(CANDIDATE_KERNEL_ARTIFACT,publicScope),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
});

test('unified protected and corporate candidate keeps separate exact bytes and the existing public-only admission',()=>{
  const scope={...knowledge,GITHUB_REF:'refs/heads/ci/once/kernel-protected-history-candidate/'+'c'.repeat(40)};
  const old=selectQualificationKernelCandidate(PROTECTED_HISTORY_CANDIDATE_ARTIFACT,scope);
  const next=selectQualificationKernelCandidate(UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,scope);
  assert.equal(next.archiveSha256,'4f7cb4a7b87fd6496c37235943545d09821721cb72ae7e9c7212524af0308c5c');
  assert.equal(next.sourceCommit,'2a85af7bb28c84eba3e2a69f4191707d3347c107');
  assert.equal(next.releaseAccepted,false);assert.equal(next.productionActivation,false);
  assert.notEqual(next.archiveSha256,old.archiveSha256);
  for(const row of next.files){
    const prior=old.files.find(x=>x.path===row.path);
    if(row.path.endsWith('/runtime.js'))assert.notEqual(row.sha256,prior.sha256);
    else assert.equal(row.sha256,prior.sha256);
  }
  for(const env of [center,knowledge,{...scope,GITHUB_REPOSITORY:'Faust-S/T2'},{...scope,RUNNER_ENVIRONMENT:'self-hosted'}])
    assert.throws(()=>selectQualificationKernelCandidate(UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,env),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
});

test('combined security candidate is separate, immutable and restricted to its own disposable native qualification',()=>{
  const scope={...knowledge,GITHUB_REF:'refs/heads/ci/once/admin06-combined-native/'+'a'.repeat(40)};
  const pin=selectQualificationKernelCandidate(COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,scope);
  assert.equal(pin.archiveSha256,'fe04ed17c7f7caf3354e3e576224b8693df2df699e22b83e30643c665375365e');
  assert.deepEqual(pin.files,[{"path":"_iwxa/loader.js","sha256":"f38f9e716dab71b37b41d74864a55f69d064eacb85ed8a43adbd234376f30126"},{"path":"_iwxa/validator.js","sha256":"457fee8f254eb061b9184c5bfcaeb31a3348c8f8b9fc9eee4755eb6bab16eba9"},{"path":"_iwxa/current.json","sha256":"862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13"},{"path":"_iwxa/runtime/0.3.6/runtime.js","sha256":"0428bdfeade544f3c962cb2913f3c48c98f1069b4928130a2bd225afa80c823e"}]);
  assert.equal(pin.releaseAccepted,false);assert.equal(pin.productionActivation,false);
  assert.throws(()=>{pin.files[3].sha256='fake';},TypeError);
  assert.equal(selectQualificationKernelCandidate(undefined,scope),null);
  for(const env of [center,knowledge,{}, {...scope,GITHUB_REPOSITORY:'Faust-S/T2'},
    {...scope,GITHUB_REF:'refs/heads/ci/once/kernel-protected-history-candidate/'+'b'.repeat(40)},
    {...scope,GITHUB_REF:'refs/heads/ci/once/k036-protected-security-archive/'+'b'.repeat(40)},
    {...scope,RUNNER_ENVIRONMENT:'self-hosted'}])
    assert.throws(()=>selectQualificationKernelCandidate(COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,env),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
  assert.throws(()=>selectQualificationKernelCandidate(UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,scope),/DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED/);
});
