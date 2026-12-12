// Existing original accepted-release verifier plus explicitly selected, pinned
// qualification-only successor. This is build orchestration, never a runtime loader.
import {assertQualifiedKernelArtifact} from '../src/factory2/products/domain-completion/independent-browser-witness.mjs';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {projectProcessProtectedActivationGateStatus,T3_044_PROTECTED_ACTIVATION_SUBJECT,
  T3_044_PROTECTED_KERNEL_SOURCE_SHA256,PROJECT_PROCESS_SOURCE_ACTIVATION,
  T3_PROTECTED_ACTIVATION_FILE} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {readInstalledProtectedProjectProcessActivation} from '../src/t3/workspace-method-stage-reader.mjs';
import {assertQualificationKernelCandidate,
  selectQualificationKernelCandidate} from './installed-kernel-candidate.mjs';

// Ordinary T3 0.4.4 retains this exact accepted security Kernel. The protected candidate remains separate.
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

// Reuse the same non-authorizing read-only assembly in one exact public
// Center request. Only the already preserved private Agent component is
// read; no private T2/T3 owner, signed receipt, or production grant.
const hostedPrefix='refs/heads/ci/once/agent0613-protected-prebind/';
const hostedRequest='.github/ci-requests/agent0613-protected-prebind.json';
const sourceBase='4ead2730477da9878ff6b9a136424e521402dc4e';
const centerBase='6c3ce44437386041c84a1966b42203af691bb524';
const sourcePaths=["packages/t3-core/scripts/installed-kernel-selection.mjs","packages/t3-core/scripts/verify-c3-current-stage-d-materialization.mjs","packages/t3-core/scripts/verify-protected-agent-one-dist.mjs","packages/t3-core/tests/t3-protected-history-agent-passport.test.mjs"];
function gitText(root,...args){
 return execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:15000}).trim();
}
function hostedReadOnlyRequest(){
 const env=process.env,ref=env.GITHUB_REF??'',parent=ref.slice(hostedPrefix.length);
 if(env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||
    env.GITHUB_REPOSITORY!=='Faust-S/Center'||env.GITHUB_EVENT_NAME!=='push'||
    env.GITHUB_RUN_ATTEMPT!=='1'||!ref.startsWith(hostedPrefix)||!/^[a-f0-9]{40}$/.test(parent)||
    !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA??'')||!env.GITHUB_WORKSPACE||!env.GITHUB_EVENT_PATH)return false;
 try{
  const work=resolve(env.GITHUB_WORKSPACE),requestRoot=join(work,'request');
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
  if(![join(work,'first'),join(work,'second')].includes(root))return false;
  const read=p=>{const st=lstatSync(p);if(!st.isFile()||st.isSymbolicLink()||st.size>128*1024)throw Error('request');return JSON.parse(readFileSync(p,'utf8'));};
  const event=read(env.GITHUB_EVENT_PATH),q=read(join(requestRoot,hostedRequest));
  if(event.ref!==ref||event.before!==parent||event.after!==env.GITHUB_SHA||
     !['created','deleted','forced'].every(k=>event[k]===false))return false;
  if(gitText(requestRoot,'rev-parse','HEAD')!==env.GITHUB_SHA||
     gitText(requestRoot,'rev-list','--parents','-n','1','HEAD')!==env.GITHUB_SHA+' '+parent||
     gitText(requestRoot,'rev-parse',parent+'^')!==centerBase||
     gitText(requestRoot,'diff-tree','--no-commit-id','--name-status','-r',parent,'HEAD')!=='A\t'+hostedRequest||
     gitText(requestRoot,'diff','--name-only','HEAD','--')!=='')return false;
  const allowed=['.github/workflows/agent0613-protected-prebind.yml','.ci/agent0613-protected-prebind/run.py','.ci/agent0613-protected-prebind/recipient.pem'].map(x=>'A\t'+x).sort();
  if(JSON.stringify(gitText(requestRoot,'diff-tree','--no-commit-id','--name-status','-r',parent).split('\n').sort())!==JSON.stringify(allowed))return false;
  if(q.schema!=='iwxa.ci.once/1'||q.preparedSha!==parent||
     q.profile!=='EXACT_AGENT0613_PROTECTED_READ_ONLY_PAIR'||
     q.agent!=='ee719bfb37954d53b79f2fbccb895f194339264d'||
     q.agentTree!=='287d9d71adc97aaf7d71932e3b1016220afecfab'||
     q.kernelBlob!=='c1fcaf252a965688cdb95f2e04def89bb4192a02'||
     q.kernelArchiveSha256!==T3_044_PROTECTED_ACTIVATION_SUBJECT.kernelArchiveSha256||
     q.agentProfileBlob!=='e5523dcc7076a9139e906535ebb42fcabe7e0fd4'||
     q.platformArtifact!==16537559858||q.platformArchiveSha256!==T3_044_PROTECTED_ACTIVATION_SUBJECT.platformArchiveSha256||
     q.platformManifestSha256!==T3_044_PROTECTED_ACTIVATION_SUBJECT.platformManifestSha256||
     q.publish!==false||q.productAccepted!==false||q.productionActivation!==false||
     q.privateSigner!==false||q.transfer!=='CMS_ENCRYPTED_ONLY')return false;
  if(!/^[a-f0-9]{40}$/.test(q.source??'')||!/^[a-f0-9]{40}$/.test(q.tree??'')||
     gitText(root,'rev-parse','HEAD')!==q.source||gitText(root,'rev-parse','HEAD^{tree}')!==q.tree||
     gitText(root,'rev-list','--parents','-n','1','HEAD')!==q.source+' '+sourceBase||
     gitText(root,'diff','--name-only','HEAD','--')!==''||
     JSON.stringify(gitText(root,'diff-tree','--no-commit-id','--name-only','-r','HEAD').split('\n').sort())!==JSON.stringify(sourcePaths))return false;
  return true;
 }catch{return false;}
}
// Explicit prebinding of the ALREADY accepted component, never a write gate.
// Existing local calls remain valid; other hosted calls still fail closed.
export function requireLocalProtectedReadOnlySelection(enabled,qualificationKernelCandidate,activationReceipt=null){
  if(typeof enabled!=='boolean')fail('T3_LOCAL_PROTECTED_READ_ONLY_FLAG_INVALID');
  if(!enabled)return false;
  if(qualificationKernelCandidate!==undefined||activationReceipt!==null)
    fail('T3_LOCAL_PROTECTED_READ_ONLY_SELECTION_MIX_FORBIDDEN');
  if((process.env.GITHUB_ACTIONS||process.env.RUNNER_ENVIRONMENT)&&!hostedReadOnlyRequest())
    fail('T3_LOCAL_PROTECTED_READ_ONLY_LOCAL_OWNER_REQUIRED');
  const pending=PROJECT_PROCESS_SOURCE_ACTIVATION;
  if(pending.status!=='QUALIFICATION_AND_D4_PENDING'||pending.writesAuthorized!==false||
     pending.expectedActivationReceiptSha256!==null||pending.expectedActivationGateSha256!==null||
     pending.qualificationHarnessPersistent!==false)
    fail('T3_LOCAL_PROTECTED_READ_ONLY_PENDING_GATE_REQUIRED');
  return true;
}

function assertExactAcceptedProtectedKernel(root,sourceSha256){
  const subject=T3_044_PROTECTED_ACTIVATION_SUBJECT;
  const selected=assertQualifiedKernelArtifact(root,{kernel:subject.kernelVersion,
    contract:subject.runtimeContractVersion,artifactId:subject.kernelArtifactId});
  if(selected.artifactId!==subject.kernelArtifactId||
     selected.archiveSha256!==subject.kernelArchiveSha256||
     selected.sourceSubjectSha256!==sourceSha256||
     selected.files.find(row=>row.path==='_iwxa/runtime/0.3.6/runtime.js')?.sha256!==subject.kernelRuntimeSha256)
    fail('T3_PROTECTED_RELEASE_ARTIFACT_MISMATCH');
  return selected;
}

export function assertInstalledOriginalKernelArtifact(root,qualificationKernelCandidate,activationReceipt=null,localProtectedReadOnly=false){
  if(requireLocalProtectedReadOnlySelection(localProtectedReadOnly,qualificationKernelCandidate,activationReceipt))
    return assertExactAcceptedProtectedKernel(root,T3_044_PROTECTED_KERNEL_SOURCE_SHA256);
  const gate=requireProtectedActivationSelection(qualificationKernelCandidate,activationReceipt);
  if(gate)return assertExactAcceptedProtectedKernel(root,activationReceipt.kernelSourceSha256);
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
     assemblyReceipt.original_runtime_sha256!==T3_044_PROTECTED_ACTIVATION_SUBJECT.kernelRuntimeSha256||
     assemblyReceipt.original_runtime_unchanged!==true||
     assemblyReceipt.workspace_service_id!==T3_044_PROTECTED_ACTIVATION_SUBJECT.serviceId||
     assemblyReceipt.original_agent_d6_schema_registered!==true||
     assemblyReceipt.local_inference_registered!==false||
     ['original_kernel_candidate_artifact','original_kernel_candidate_archive_sha256',
       'original_kernel_release_accepted'].some(key=>Object.hasOwn(assemblyReceipt,key)))
    fail('T3_PROTECTED_RELEASE_ASSEMBLY_RECEIPT_MISMATCH');
  return Object.freeze({artifactId:artifact.artifactId,receiptSha256:activation.receiptSha256,
    gateSha256:gate.gateSha256,fileSha256});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [verb,root,receipt,...extra]=process.argv.slice(2);
  if(verb!=='--verify-protected-agent-dist'||!root||!receipt||extra.length)
    fail('T3_PROTECTED_RELEASE_VERIFY_USAGE');
  process.stdout.write(JSON.stringify(verifyInstalledProtectedAgentDist(resolve(root),
    JSON.parse(readFileSync(resolve(receipt),'utf8'))))+'\n');
}
