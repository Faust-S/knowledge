#!/usr/bin/env node
// Offline, non-promoting historical review of candidate.1 observations from completed CI.
// The canonical activation plan remains the only binding mechanism.
// This review never issues a qualification receipt, owner decision, D4,
// signer, new graph authority, production grant or release acceptance.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {currentC3EvidenceDigest,T3_CURRENT_C3_CHECKS}
 from './run-c3-project-process-activation-binding-plan.mjs';
import {PROJECT_PROCESS_SOURCE_ACTIVATION}
 from '../src/modules/base/owners/project-process-source-owner.mjs';

const require=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{code});};
const exact=(a,b)=>currentC3EvidenceDigest(a)===currentC3EvidenceDigest(b);
const SHA=/^[0-9a-f]{64}$/;
const EXPECTED_RUNS=Object.freeze({
 platformGraph:[46429841044,141886366058,'193731014ff03f2836fb1d660cf46a5075d8af2a'],
 reproducibleLifecycle:[46422557190,141861161728,'f99453e01f073d69f7f13cd23b56cfbc6c178165'],
 installed:[46416559384,141840630719,'90e3c19adb6c85eea996106581ae07f7b8929424'],
 physicalRecovery:[46420663428,141854679127,'17404081ff1233fdb3bc38b94bde7c906c2dd2bd'],
 nativeRequestRecovery:[46434614703,141903133255,'eb0981f3d9d9e7bc568d2eda6059ea9a5a5e3415'],
 joinedNativeRecovery:[46450791126,141960444997,'e4b0d4ffc8ba5a7a534a09bfdd1a7a350a4aee94'],
 savedMethodWitnessSource:[46444925924,141939674692,'ec07677028790af1b647b1254bffd7208e8e12bd'],
});
const expectedSubject='a07b9c13f9c6b9473939e8ce7401b6345e0b1bb6b57c98c0eb806386d24e34a2';
const expectedReview='72b0e7745bedad1c2b55ec80bfcde41602df31839ac6fbc6d48359116a827413';

export function reviewCurrentT3C3Readiness(review,document){
 require(review?.schema==='IWXA_T3_C3_CURRENT_SUBJECT_TECHNICAL_REVIEW_V1'&&
  review.status==='CANDIDATE_GRAPH_READY_FOR_REVIEW_NOT_AUTHORIZED'&&
  review.productionWriteActivation===false&&review.productAccepted===false&&
  review.commonResultAcceptanceWrites==='FORBIDDEN','C3_READINESS_TECHNICAL_REVIEW_REQUIRED');
 const {recordSha256,...body}=review;
 require(recordSha256===expectedReview&&currentC3EvidenceDigest(body)===recordSha256,
  'C3_READINESS_REVIEW_DIGEST_MISMATCH');
 const subject=review.currentT3Subject;
 require(review.subjectSha256===expectedSubject&&currentC3EvidenceDigest(subject)===expectedSubject,
  'C3_READINESS_SUBJECT_MISMATCH');
 // This is the exact historical candidate.1 observation, not current approval.
 // The immutable expectedSubject and expectedReview hashes above bind every field.
 require(subject.kernelArtifactId==='iwxa-kernel-k036-protected-history-20261129-candidate.1', 'C3_READINESS_HISTORICAL_SUBJECT_MISMATCH');
 const graph=review.graph;
 require(graph?.status==='T3_040_PROTECTED_K036_SUCCESSOR_CANDIDATE_NOT_CURRENT'&&
  graph.productionActivation===false&&graph.release_ready===false&&
  graph.componentsBindingSha256===subject.productGraphSha256&&
  currentC3EvidenceDigest(graph.components)===graph.componentsBindingSha256,
  'C3_READINESS_GRAPH_CANDIDATE_MISMATCH');
 require(exact(review.requiredChecks,T3_CURRENT_C3_CHECKS),'C3_READINESS_CHECK_SET_MISMATCH');
 require(PROJECT_PROCESS_SOURCE_ACTIVATION.writesAuthorized===false&&
  PROJECT_PROCESS_SOURCE_ACTIVATION.expectedActivationReceiptSha256===null,
  'C3_READINESS_PENDING_GATE_REQUIRED');
 require(document?.schema==='IWXA_T3_C3_CURRENT_RUN_OBSERVATIONS_V1'&&
  document.classification==='BOUNDED_OBSERVED_COMPLETED_CI_MARKERS_NOT_ACCEPTANCE'&&
  document.subjectSha256===expectedSubject&&document.technicalReviewSha256===recordSha256&&
  document.productionWriteActivation===false&&document.productAccepted===false,
  'C3_READINESS_OBSERVATION_SUBJECT_MISMATCH');
 const observed=document.observations;
 require(observed&&exact(Object.keys(observed).sort(),Object.keys(EXPECTED_RUNS).sort()),
  'C3_READINESS_RUN_SET_MISMATCH');
 for(const [key,[runId,jobId,headSha]] of Object.entries(EXPECTED_RUNS)){
  const row=observed[key];
  require(row?.runId===runId&&row.jobId===jobId&&row.headSha===headSha&&row.conclusion==='success'&&
   row.runUrl==='https://github.com/Faust-S/Center/actions/runs/'+runId+'/job/'+jobId,
   'C3_READINESS_RUN_IDENTITY_MISMATCH');
  require(row.markers&&Object.entries(row.markers).every(([k,v])=>/^[A-Z0-9_]+$/.test(k)&&
   typeof v==='string'&&/^[A-Za-z0-9/_.:-]+$/.test(v)),'C3_READINESS_MARKER_SHAPE');
 }
 function prove(run,expected){
  const source=observed[run];
  for(const [key,value] of Object.entries(expected))
   require(source.markers[key]===value,'C3_READINESS_OBSERVATION_MISMATCH:'+run+':'+key);
  return {runUrl:source.runUrl,headSha:source.headSha,markers:expected,
   observationSha256:currentC3EvidenceDigest({runId:source.runId,jobId:source.jobId,
    headSha:source.headSha,conclusion:source.conclusion,markers:expected})};
 }
 const nonpromoting={PRODUCTION_WRITE_ACTIVATED:'false',PRODUCT_ACCEPTED:'false'};
 const platform=prove('platformGraph',{EXACT_SOURCE_REVIEW:'PASS',ORIGINAL_SOURCE_INVENTORY_FILES:'444',
  ORIGINAL_SOURCE_INVENTORY_REPRODUCIBLE:'PASS',K036_PROTECTED_SOURCE_TREE_SHA256:subject.kernelSourceSha256,
  T3_PLATFORM_PUBLICATION_BYTES:'PASS',ORIGINAL_FACTORY2_SEAL_ALGORITHM:'PASS',
  SIX_COMPONENT_CANDIDATE_BINDING:'PASS',PRODUCT_GRAPH_CANDIDATE_SHA256:subject.productGraphSha256,
  CURRENT_CANDIDATE_SUBJECT_SHA256:expectedSubject,CURRENT_CANDIDATE_REVIEW_SHA256:recordSha256,
  GRAPH_SUBSTITUTION_CONTROLS:'8/8',CURRENT_GRAPH_OWNER_ADOPTION:'PENDING',PRIVATE_CLEANUP:'PASS'});
 const reproducible=prove('reproducibleLifecycle',{EXACT_SOURCE_PINS:'PASS',EXACT_PRODUCT_INPUTS:'PASS',
  ACTUAL_PROTECTED_ARCHIVE:'PASS',ACTUAL_RUNTIME_DIGEST_MATCH:'PASS',T3_040_COMPILED_WORKSPACE:'PASS',
  ACTUAL_ONE_DIST_ASSEMBLY:'PASS',ACTUAL_PROTECTED_SETUP_PAYLOAD:'PASS',
  REPRODUCIBLE_COMPILED_WORKSPACE:'PASS',REPRODUCIBLE_ORIGINAL_ONE_DIST:'PASS',
  QUALIFICATION_DIST_ROUNDTRIP:'PASS',QUALIFICATION_ONE_DIST_ZIP_SHA256:subject.preAcceptanceDistSha256,
  QUALIFICATION_COMPILED_WORKSPACE_ZIP_SHA256:subject.workspaceSha256,
  QUALIFICATION_ONE_DIST_FILES:'79',QUALIFICATION_ONE_DIST_BYTES:'2789386',
  PRODUCT_GRAPH_ACCEPTANCE_BINDING:'PENDING',RUNTIME_ACCEPTANCE:'PENDING',D4:'PENDING',...nonpromoting});
 const lifecycle=prove('reproducibleLifecycle',{SIGNED_LIFECYCLE:'PASS',SIGNED_LIFECYCLE_CHECKS:'98',
  SIGNED_LIFECYCLE_SOURCEFAMILIES:'8',SIGNED_LIFECYCLE_SOURCEREVISIONS:'24',
  SIGNED_LIFECYCLE_TOMBSTONES:'8',SIGNED_LIFECYCLE_SIGNEDPROOFS:'1765'});
 const producer=prove('reproducibleLifecycle',{SIGNED_PROTECTED_WRITER:'PASS',SIGNED_PROTECTED_WRITER_CHECKS:'25',
  SIGNED_PERSONAL_PROOFS:'362',ORIGINAL_GRAPH_DISPATCHES:'7',ORIGINAL_SIGNED_METHOD_ROUTE:'PASS'});
 const history=prove('reproducibleLifecycle',{ORIGINAL_PARTIAL_REVISION_RECOVERY:'PASS',
  SIGNED_LIFECYCLE:'PASS',PHYSICAL_RECOVERY_EXECUTABLE_SOURCE_EQUIVALENCE:'PASS'});
 const exchange=prove('reproducibleLifecycle',{ORIGINAL_SIGNED_INDEPENDENT_EXCHANGE:'PASS',
  SIGNED_LIFECYCLE_SIGNEDIMPORTREADPROOFS:'57'});
 const physical=prove('physicalRecovery',{ACTUAL_NATIVE_INDEXEDDB:'PASS',CHECKPOINT_SIGNED_CHECKS:'15',
  CHECKPOINT_SIGNED_PROOFS:'242',CHECKPOINT_GRAPH_DISPATCHES:'5',CHECKPOINT_BROWSER_EXITS:'2',
  CHECKPOINT_COMPLETE:'PASS',CHECKPOINT_COORDINATOR_EXIT:'PASS',RESUME_SIGNED_CHECKS:'12',
  RESUME_SIGNED_PROOFS:'200',RESUME_GRAPH_DISPATCHES:'2',RESUME_BROWSER_EXITS:'1',
  FRESH_COORDINATOR_RECOVERY:'PASS',RETAINED_EXACT_REQUEST_UNCHANGED:'PASS',
  RESUME_COORDINATOR_EXIT:'PASS',EXACT_INDEPENDENT_COORDINATOR_RECOVERY:'PASS',
  INSTALLED_CORE_PROCESS_RESTART:'NOT_RUN',PRIVATE_CLEANUP:'PASS',...nonpromoting});
 const native=prove('nativeRequestRecovery',{INSTALLED_AGENT_EXECUTABLE_SOURCE_EQUIVALENCE:'PASS',
  ACTUAL_SESSION_PROCESS_CUTS:'PASS',METHOD_CRASH_CUTS:'8',METHOD_CRASH_CUT_FAILURES:'0',
  METHOD_CRASH_CUT_SKIPS:'0',EXACT_NATIVE_REQUEST_PROCESS_RECOVERY:'PASS',
  PROTECTED_BUSINESS_WRITE:'NOT_RUN',INSTALLED_CORE_END_TO_END:'NOT_RUN',
  PRIVATE_CLEANUP:'PASS',PRODUCT_ACCEPTED:'false'});
 // Joined recovery is stronger than isolated tests but remains a qualification
 // transport. The exact original installed HTTP listener and user-facing
 // authoring route have not yet performed a protected write.
 const joined=prove('joinedNativeRecovery',{
  EXACT_JOINED_METHOD_ADMISSION:'PASS',
  PRIVATE_READ:'PASS',
  SOURCE_PIN:'7594a923da6ef0d581a10a39c0120f5614628fa5',
  SOURCE_TREE:'e5e2992095a351e47ab394bf56566fee59eef890',
  THREE_ORIGINAL_AGENT_COMPONENT_IDENTITIES:'3/3',
  EXACT_KNOWLEDGE_SOURCE:'PASS',
  EXACT_T2_SOURCE:'PASS',
  EXACT_PROTECTED_KERNEL_WINDOWS:'PASS',
  JOINED_NATIVE_SCRIPT_PARSE:'PASS',
  JOINED_PYTHON_SCRIPT_PARSE:'PASS',
  CHECKPOINT_JOINED_PHASE_COMPLETE:'checkpoint',
  CHECKPOINT_JOINED_CHECKS:'20',
  CHECKPOINT_JOINED_GRAPH_COMMITS:'4',
  CHECKPOINT_JOINED_JOURNAL_CHILD_EXIT:'PASS',
  CHECKPOINT_JOINED_BROWSER_EXIT:'PASS',
  CHECKPOINT_SIGNED_PROOFS:'174',
  CHECKPOINT_COORDINATOR_EXIT:'PASS',
  NO_REQUEST_SIDECAR:'PASS',
  RESUME_JOINED_PHASE_COMPLETE:'resume',
  RESUME_JOINED_CHECKS:'22',
  RESUME_JOINED_GRAPH_COMMITS:'2',
  RESUME_JOINED_JOURNAL_CHILD_EXIT:'PASS',
  RESUME_JOINED_BROWSER_EXIT:'PASS',
  RESUME_SIGNED_PROOFS:'156',
  RESUME_COORDINATOR_EXIT:'PASS',
  VERIFY_JOINED_PHASE_COMPLETE:'verify',
  VERIFY_JOINED_CHECKS:'13',
  VERIFY_JOINED_GRAPH_COMMITS:'0',
  VERIFY_JOINED_JOURNAL_CHILD_EXIT:'PASS',
  VERIFY_JOINED_BROWSER_EXIT:'PASS',
  VERIFY_SIGNED_PROOFS:'28',
  VERIFY_COORDINATOR_EXIT:'PASS',
  JOINED_REAL_NATIVE_JOURNAL_AND_PROTECTED_OWNER:'PASS',
  REAL_WEBVIEW2_ORIGINAL_KERNEL:'PASS',
  PRIVATE_CLEANUP:'PASS',
  INSTALLED_CORE_PROCESS_RESTART:'NOT_RUN',
  INSTALLED_GUI_METHOD_ROUTE:'NOT_RUN',
  PRODUCTION_WRITE_ACTIVATED:'false',
  PRODUCT_ACCEPTED:'false'});
 const witnessSource=prove('savedMethodWitnessSource',{
  INSTALLED_AGENT_EXECUTABLE_SOURCE_EQUIVALENCE:'PASS',
  SAVED_METHOD_POWERSHELL_PARSE:'4/4',
  SAVED_METHOD_SOURCE_CONTROLS:'31/31',
  INSTALLED_CORE_END_TO_END:'NOT_RUN',
  PRODUCTION_WRITE_ACTIVATED:'false',
  PRODUCT_ACCEPTED:'false',
  PRIVATE_CLEANUP:'PASS'});
 const installed=prove('installed',{SETUP_OWNER_PIN:'PASS',SETUP_OWNER_TREE:'PASS',
  PROTECTED_AGENT_SETUP_BUILD:'PASS',PROTECTED_AGENT_SETUP_BYTES:'76618240',
  PROTECTED_AGENT_SETUP_SHA256:review.observed.installed.sha256,
  INSTALLED_NATIVE_COLD_LAUNCH_VERIFIED:'PASS',INSTALLED_ORIGINAL_PERSONAL_WORKSPACE_CATALOG_VERIFIED:'PASS',
  INSTALLED_ORIGINAL_PERSONAL_WORKSPACE_COLD_CATALOG_VERIFIED:'PASS',
  INSTALLED_ORIGINAL_PERSONAL_READ_ONLY_METHOD_PREVIEW_VERIFIED:'PASS',
  PROTECTED_AGENT_CLEAN_INSTALL:'PASS',PRIVATE_CLEANUP:'PASS',...nonpromoting});
 require(SHA.test(review.observed.installed.sha256),'C3_READINESS_INSTALLER_DIGEST_MISMATCH');
 const row=(status,scope,evidence,remaining=[])=>({status,scope,evidence,remaining});
 // The two incomplete conditions must stay incomplete even though all of
 // their narrower contributing jobs passed. This is not a qualification
 // receipt and cannot be submitted to the canonical binding planner.
 const checks={
  exactT3PlatformBuild:row('TECHNICAL_PASS','Published platform bytes and current integrated build',[platform,reproducible]),
  originalRuntimeReproducibility:row('TECHNICAL_PASS','Original protected source and repeated exact read-only One Dist',[platform,reproducible]),
  originalEightFamilyLifecycle:row('TECHNICAL_PASS','Original signed eight-family lifecycle qualification',[lifecycle]),
  signedPersonalProducer:row('TECHNICAL_PASS','Signed producer under qualification authority, not production grant',[producer]),
  protectedSameWorkspaceHistory:row('TECHNICAL_PASS','Original history and recovery, actual native IndexedDB',[history,physical]),
  independentProtectedExchange:row('TECHNICAL_PASS','Independent original protected Exchange qualification',[exchange]),
  coldNativeRecovery:row('PARTIAL','Joined original native journal, signed owner and physical WebView2 recovery (55 checks); installed Core end-to-end not run',[physical,native,joined],
   ['Cold reopen of saved method through installed Core and actual original Host']),
  installedCandidateMethodRoute:row('PARTIAL','Installed editor and cold catalog read; Windows witness predicates pass, no installed business write',[installed,witnessSource,joined],
   ['Actual save, revision and recovery of method through installed application']),
 };
 require(exact(Object.keys(checks),T3_CURRENT_C3_CHECKS),'C3_READINESS_CHECK_SET_MISMATCH');
 const result={schema:'IWXA_T3_C3_CURRENT_PREACCEPTANCE_READINESS_REVIEW_V1',
  status:'BLOCKED_PENDING_OWNER_DECISION_AND_END_TO_END',subjectSha256:expectedSubject,
  technicalReviewSha256:recordSha256,observationsSha256:currentC3EvidenceDigest(document),
  completedTechnicalChecks:6,partialChecks:2,checks,
  joinedRecovery:{status:'QUALIFICATION_ONLY_PASS',checks:55,signedProofs:358,
   coordinatorExits:3,journalChildExits:3,browserExits:3,protectedCommits:[4,2,0],
   requestSidecar:false,installedCoreEndToEnd:false,installedGuiRoute:false,
   productionWriteActivation:false,observationSha256:joined.observationSha256},
  savedMethodWitnessSource:{status:'SOURCE_ONLY_PASS',powerShellFiles:4,controls:31,
   installedCoreEndToEnd:false,observationSha256:witnessSource.observationSha256},
  decisionRequired:{graphCandidateSha256:subject.productGraphSha256,kernelSourceSha256:subject.kernelSourceSha256,
   ownerId:'iwxa.project-process.owner',sourceFamilies:[...PROJECT_PROCESS_SOURCE_ACTIVATION.sourceKinds],
   persistence:'ORIGINAL_K036_PROTECTED_OBJECT_EVENT',status:'PENDING_EXPLICIT_OWNER_ADOPTION'},
  remaining:['Explicit owner adoption of exact candidate','Installed Core saved-method route and recovery',
   'Exact qualification receipt','Explicit current Runtime acceptance','Actual post-acceptance D4',
   'Immutable gate binding and final installed product acceptance'],
  qualificationReceiptIssued:false,ownerApprovalGranted:false,runtimeAccepted:false,d4Passed:false,
  qualificationHarnessPersistent:false,productionWriteActivation:false,commonResultAcceptanceWrites:'FORBIDDEN',
  productAccepted:false,classification:'OFFLINE_REVIEW_OF_OBSERVED_CI_MARKERS_NOT_A_CI_ATTESTATION'};
 return {...result,reviewSha256:currentC3EvidenceDigest(result)};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [technical,observations,output,...extra]=process.argv.slice(2);
 try{
  require(technical&&observations&&output&&!extra.length,'C3_READINESS_USAGE');
  const result=reviewCurrentT3C3Readiness(JSON.parse(readFileSync(technical,'utf8')),
   JSON.parse(readFileSync(observations,'utf8')));
  writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log('C3_READINESS_REVIEW_VERIFIED=PASS');
  console.log('C3_TECHNICAL_CHECKS_COMPLETE='+result.completedTechnicalChecks);
  console.log('C3_TECHNICAL_CHECKS_PARTIAL='+result.partialChecks);
  console.log('C3_READINESS_STATUS='+result.status);
  console.log('C3_READINESS_REVIEW_SHA256='+result.reviewSha256);
  console.log('PRODUCTION_WRITE_ACTIVATED=false');
 }catch(error){console.error(error?.code??'C3_READINESS_FAILED');process.exitCode=1;}
}
