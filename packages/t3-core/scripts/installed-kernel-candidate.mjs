// Build-time qualification selector only. Not a new Kernel or release registry.
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {dirname,resolve} from 'node:path';

export const BASE_KERNEL_ARTIFACT='iwxa-kernel-k036-same-store-history-20261019-qualified.1';
export const CANDIDATE_KERNEL_ARTIFACT='iwxa-kernel-k036-canonical-event-merge-20261125-candidate.1';
const pin=Object.freeze({
  artifactId:CANDIDATE_KERNEL_ARTIFACT,baseQualifiedArtifactId:BASE_KERNEL_ARTIFACT,
  kernel:'0.3.6',contract:'1.3.0',releaseAccepted:false,productionActivation:false,
  sourceCommit:'4e4ad5c5e566a74f24243b9d0744a6d64652a199',
  archiveSha256:'5320dcb6c42d5fca410880677c8a8b595d4c9a2a6cedf51089b5f60f4ceeb52a',
  files:Object.freeze([
    Object.freeze({path:'_iwxa/loader.js',sha256:'f38f9e716dab71b37b41d74864a55f69d064eacb85ed8a43adbd234376f30126'}),
    Object.freeze({path:'_iwxa/validator.js',sha256:'457fee8f254eb061b9184c5bfcaeb31a3348c8f8b9fc9eee4755eb6bab16eba9'}),
    Object.freeze({path:'_iwxa/current.json',sha256:'862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13'}),
    Object.freeze({path:'_iwxa/runtime/0.3.6/runtime.js',sha256:'559e8dd74988144733394114b020ea89a78d49ae5bbc8d49faafb86f9325c1e7'}),
  ]),
});
export const PROTECTED_HISTORY_CANDIDATE_ARTIFACT='iwxa-kernel-k036-protected-history-20261129-candidate.1';
const observedProtected=JSON.parse(readFileSync(new URL('./protected-k036-candidate-identity.json',import.meta.url),'utf8'));
const protectedPin=Object.freeze({
  artifactId:observedProtected.artifactId,baseQualifiedArtifactId:observedProtected.baseQualifiedArtifactId,
  kernel:observedProtected.kernel,contract:observedProtected.contract,
  releaseAccepted:false,productionActivation:false,sourceCommit:observedProtected.sourceCommit,
  archiveSha256:observedProtected.archiveSha256,
  files:Object.freeze(observedProtected.files.map(row=>Object.freeze({...row}))),
});
export const UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT='iwxa-kernel-k036-protected-history-20261129-candidate.2';
const observedUnified=JSON.parse(readFileSync(new URL('./protected-k036-unified-candidate-identity.json',import.meta.url),'utf8'));
const unifiedPin=Object.freeze({
  artifactId:observedUnified.artifactId,baseQualifiedArtifactId:observedUnified.baseQualifiedArtifactId,
  kernel:observedUnified.kernel,contract:observedUnified.contract,
  releaseAccepted:false,productionActivation:false,sourceCommit:observedUnified.sourceCommit,
  archiveSha256:observedUnified.archiveSha256,
  files:Object.freeze(observedUnified.files.map(row=>Object.freeze({...row}))),
});
// Existing original protected history with T3 0.4.1 dependency corrections.
// Observed in the independent archive rebuild, not an accepted release.
export const COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT='iwxa-kernel-k036-protected-history-20261204-candidate.3';
const observedCombined=JSON.parse(readFileSync(new URL('./protected-k036-combined-security-candidate-identity.json',import.meta.url),'utf8'));
const combinedPin=Object.freeze({
  artifactId:observedCombined.artifactId,baseQualifiedArtifactId:observedCombined.baseQualifiedArtifactId,
  kernel:observedCombined.kernel,contract:observedCombined.contract,
  releaseAccepted:false,productionActivation:false,sourceCommit:observedCombined.sourceCommit,
  archiveSha256:observedCombined.archiveSha256,
  files:Object.freeze(observedCombined.files.map(row=>Object.freeze({...row}))),
});
export const DECEMBER_EVENT_MERGE_CANDIDATE_ARTIFACT='iwxa-kernel-k036-december-event-merge-20261215-candidate.1';
const decemberEventMergePin=Object.freeze({
  artifactId:DECEMBER_EVENT_MERGE_CANDIDATE_ARTIFACT,
  baseQualifiedArtifactId:'iwxa-kernel-k036-security-20261204-qualified.1',
  kernel:'0.3.6',contract:'1.3.0',releaseAccepted:false,productionActivation:false,
  sourceCommit:'32c3d4e56f90e111eab30afed91a1aa1d55f1867',
  archiveSha256:'1e38dad058ae20759dbe98d3193f4c1685ecb8ff912f17d73fb99a74607fb652',
  files:Object.freeze(pin.files.map(row=>row.path==='_iwxa/runtime/0.3.6/runtime.js'
    ?Object.freeze({...row,sha256:'51ac1ecf3d7f9b05a0500c750ee31eabbe93c9cdff827658833a182e0ccb63ed'})
    :row)),
});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const deny=code=>{throw Error('T3_INSTALLED_KERNEL_CANDIDATE_'+code);};

// Never infer a candidate from a runtime hash or an environment flag. Both
// the explicit immutable artifact ID and the disposable qualification context
// are necessary. The accepted-release selector remains separate and unchanged.
export function selectQualificationKernelCandidate(requested,env=process.env){
  if(requested===undefined)return null;
  if(requested===DECEMBER_EVENT_MERGE_CANDIDATE_ARTIFACT){
    if(env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||
       env.RUNNER_OS!=='Windows'||env.GITHUB_EVENT_NAME!=='push'||
       env.GITHUB_REPOSITORY!=='Faust-S/knowledge'||
       env.GITHUB_REF!=='refs/heads/ci/once/k036-december-windows/32c3d4e56f90e111eab30afed91a1aa1d55f1867'||
       env.GITHUB_WORKFLOW_REF!=='Faust-S/knowledge/.github/workflows/k036-december-windows.yml@refs/heads/ci/once/k036-december-windows/32c3d4e56f90e111eab30afed91a1aa1d55f1867')
      deny('DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED');
    return decemberEventMergePin;
  }
  if(requested===PROTECTED_HISTORY_CANDIDATE_ARTIFACT||requested===UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT||
      requested===COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT){
    const allowed=(env.GITHUB_REPOSITORY==='Faust-S/knowledge'&&/^refs\/heads\/ci\/once\/kernel-protected-history-candidate\/[a-f0-9]{40}$/.test(env.GITHUB_REF??''))||
      (env.GITHUB_REPOSITORY==='Faust-S/Center'&&/^refs\/heads\/ci\/once\/agent067-protected-history\/[a-f0-9]{40}$/.test(env.GITHUB_REF??''));
    if(env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||!allowed)
      deny('DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED');
    return requested===COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT?combinedPin:
      requested===UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT?unifiedPin:protectedPin;
  }
  if(requested!==CANDIDATE_KERNEL_ARTIFACT)deny('ID_INVALID');
  const allowed=(env.GITHUB_REPOSITORY==='Faust-S/Center'&&
      env.GITHUB_REF==='refs/heads/work/2026-11-24-corporate-installed-one-core')||
    (env.GITHUB_REPOSITORY==='Faust-S/knowledge'&&
      env.GITHUB_REF==='refs/heads/work/2026-11-25-k036-corporate-event-qualification');
  if(env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||!allowed)
    deny('DISPOSABLE_PUBLIC_QUALIFICATION_REQUIRED');
  return pin;
}

function exactRegularFile(root,path){
  const file=resolve(root,path);
  // Pin the fixed inventory, not caller-provided paths. Refuse symlinked
  // file/directory components, including a symlinked input root itself.
  for(let at=file;;at=dirname(at)){
    if(!existsSync(at)||lstatSync(at).isSymbolicLink())deny('FILE_PATH_INVALID');
    if(at===root)break;
    if(dirname(at)===at)deny('FILE_PATH_INVALID');
  }
  if(!lstatSync(file).isFile())deny('FILE_PATH_INVALID');
  return file;
}

export function assertQualificationKernelCandidate(root,requested){
  const selected=selectQualificationKernelCandidate(requested);
  if(!selected)deny('EXPLICIT_SELECTION_REQUIRED');
  const absolute=resolve(root);
  if(!existsSync(absolute)||lstatSync(absolute).isSymbolicLink()||
     !lstatSync(absolute).isDirectory())deny('DIST_ROOT_INVALID');
  const canonical=realpathSync(absolute);
  // Resolve the real parent once, while checking the paths inside that root.
  // On Windows a temporary directory may have a case-normalized spelling.
  for(const item of selected.files){
    if(sha(readFileSync(exactRegularFile(canonical,item.path)))!==item.sha256)
      deny('FILE_DIGEST_MISMATCH:'+item.path);
  }
  return Object.freeze({...selected,artifactSha256:sha(Buffer.from(JSON.stringify(selected.files)))});
}

export function qualificationKernelCandidateFields(selected){
  if(selected?.releaseAccepted!==false)return {};
  return {original_kernel_candidate_artifact:selected.artifactId,
    original_kernel_candidate_archive_sha256:selected.archiveSha256,
    original_kernel_release_accepted:false};
}
