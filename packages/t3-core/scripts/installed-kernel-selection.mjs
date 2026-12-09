// Existing original accepted-release verifier plus explicitly selected, pinned
// qualification-only successor. This is build orchestration, never a runtime loader.
import {assertQualifiedKernelArtifact} from '../src/factory2/products/domain-completion/independent-browser-witness.mjs';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {projectProcessProtectedActivationGateStatus,T3_041_PROTECTED_ACTIVATION_SUBJECT,
  T3_PROTECTED_ACTIVATION_FILE} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {readInstalledProtectedProjectProcessActivation} from '../src/t3/workspace-method-stage-reader.mjs';
import {assertIsolatedProtectedKernelInput} from './protected-kernel-qualification-scope.mjs';
import {assertQualificationKernelCandidate,
  selectQualificationKernelCandidate} from './installed-kernel-candidate.mjs';

// Exact ordinary T3 0.4.1 release. The specialized candidate registry keeps its historical base.
export const PORTABLE_KERNEL_ARTIFACT='iwxa-kernel-k036-security-20261204-qualified.1';
const fail=code=>{throw Object.assign(Error(code),{code});};
export function requireProtectedActivationSelection(qualificationKernelCandidate,activationReceipt=null){
  if(activationReceipt===null)return null;
  if(qualificationKernelCandidate!==undefined)fail('T3_PROTECTED_RELEASE_CANDIDATE_MIX_FORBIDDEN');
  return projectProcessProtectedActivationGateStatus({activationReceipt});
}
export function readProtectedActivationReceiptFile(path){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size===0||stat.size>128*1024)
    fail('T3_PROTECTED_RELEASE_RECEIPT_INVALID');
  const receipt=JSON.parse(readFileSync(path,'utf8'));
  requireProtectedActivationSelection(undefined,receipt);
  if(receipt===null)fail('T3_PROTECTED_RELEASE_RECEIPT_INVALID');
  return receipt;
}

// Separate installer entry for a disposable qualification build. Stock
// install/release never calls this path; it retains the accepted registry.
export function assertIsolatedProtectedQualificationKernel({
  sandboxRoot,kernelDist,kernelArchive,activationReceipt,
}={}){
  const gate=requireProtectedActivationSelection(undefined,activationReceipt);
  if(!gate)fail('T3_PROTECTED_ISOLATED_OWNER_SCOPE_REQUIRED');
  const candidate=assertIsolatedProtectedKernelInput({sandboxRoot,kernelDist,kernelArchive,activationReceipt});
  return Object.freeze({...candidate,qualificationGateSha256:gate.gateSha256,releaseAccepted:false});
}

export function assertInstalledOriginalKernelArtifact(root,qualificationKernelCandidate,activationReceipt=null){
  const gate=requireProtectedActivationSelection(qualificationKernelCandidate,activationReceipt);
  if(gate){
    // A qualification-only artifact is not accepted by the inherited
    // release registry. No caller-provided boolean can promote it.
    const subject=T3_041_PROTECTED_ACTIVATION_SUBJECT;
    const selected=assertQualifiedKernelArtifact(root,{kernel:subject.kernelVersion,
      contract:subject.runtimeContractVersion,artifactId:subject.kernelArtifactId});
    if(selected.artifactId!==subject.kernelArtifactId||
       selected.archiveSha256!==subject.kernelArchiveSha256||
       selected.sourceSubjectSha256!==activationReceipt.kernelSourceSha256||
       selected.files.find(row=>row.path==='_iwxa/runtime/0.3.6/runtime.js')?.sha256!==subject.kernelRuntimeSha256)
      fail('T3_PROTECTED_RELEASE_ARTIFACT_MISMATCH');
    return selected;
  }
  return qualificationKernelCandidate===undefined
    ?assertQualifiedKernelArtifact(root,{kernel:'0.3.6',contract:'1.3.0',artifactId:PORTABLE_KERNEL_ARTIFACT})
    :assertQualificationKernelCandidate(root,qualificationKernelCandidate);
}

// One explicit trailing CLI pair. All legacy argument layouts remain valid;
// malformed, repeated or unknown pairs are rejected by the calling CLI.
export function takeQualificationKernelCandidate(args){
  if(args.at(-2)!=='--qualification-kernel-candidate')return undefined;
  const requested=args.pop();args.pop();
  selectQualificationKernelCandidate(requested);
  return requested;
}

/** Read back the existing assembled distribution through the SAME native
 * canonical gate and original accepted release registry before packaging.
 * This helper verifies bytes; it never edits the release registry.
 */
export function verifyInstalledProtectedAgentDist(root,assemblyReceipt){
  const activation=readInstalledProtectedProjectProcessActivation(root);
  if(activation===null)fail('T3_PROTECTED_RELEASE_RECEIPT_REQUIRED');
  const gate=requireProtectedActivationSelection(undefined,activation);
  const artifact=assertInstalledOriginalKernelArtifact(root,undefined,activation);
  const fileSha256=createHash('sha256').update(readFileSync(join(root,T3_PROTECTED_ACTIVATION_FILE))).digest('hex');
  if(assemblyReceipt?.schema!=='iwxa.t3.signed-control-one-dist/1'||
     assemblyReceipt.original_qualified_artifact!==artifact.artifactId||
     assemblyReceipt.original_protected_history_read_registered!==true||
     assemblyReceipt.original_protected_history_write_activated!==true||
     assemblyReceipt.original_protected_activation_receipt_sha256!==activation.receiptSha256||
     assemblyReceipt.original_protected_activation_gate_sha256!==gate.gateSha256||
     assemblyReceipt.original_protected_activation_file_sha256!==fileSha256||
     assemblyReceipt.original_runtime_sha256!==T3_041_PROTECTED_ACTIVATION_SUBJECT.kernelRuntimeSha256||
     assemblyReceipt.original_runtime_unchanged!==true||
     assemblyReceipt.workspace_service_id!==T3_041_PROTECTED_ACTIVATION_SUBJECT.serviceId||
     assemblyReceipt.original_agent_d6_schema_registered!==true||
     assemblyReceipt.local_inference_registered!==false||
     ['original_kernel_candidate_artifact','original_kernel_candidate_archive_sha256',
       'original_kernel_release_accepted'].some(key=>Object.hasOwn(assemblyReceipt,key)))
    fail('T3_PROTECTED_RELEASE_ASSEMBLY_RECEIPT_MISMATCH');
  return Object.freeze({artifactId:artifact.artifactId,receiptSha256:activation.receiptSha256,
    gateSha256:gate.gateSha256,fileSha256});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [verb,...args]=process.argv.slice(2);
  if(verb==='--verify-isolated-protected-kernel-input'){
    const [sandboxRoot,kernelDist,kernelArchive,receipt,...extra]=args;
    if(!sandboxRoot||!kernelDist||!kernelArchive||!receipt||extra.length)
      fail('T3_PROTECTED_ISOLATED_VERIFY_USAGE');
    const candidate=assertIsolatedProtectedQualificationKernel({sandboxRoot,kernelDist,kernelArchive,
      activationReceipt:readProtectedActivationReceiptFile(receipt)});
    process.stdout.write(JSON.stringify({artifactId:candidate.artifactId,archiveSha256:candidate.archiveSha256,
      qualificationGateSha256:candidate.qualificationGateSha256,deliveryScope:candidate.deliveryScope,
      releaseAccepted:false,productionActivation:false})+'\n');
  }else{
    const [root,receipt,...extra]=args;
    if(verb!=='--verify-protected-agent-dist'||!root||!receipt||extra.length)
      fail('T3_PROTECTED_RELEASE_VERIFY_USAGE');
    process.stdout.write(JSON.stringify(verifyInstalledProtectedAgentDist(resolve(root),
      JSON.parse(readFileSync(resolve(receipt),'utf8'))))+'\n');
  }
}
