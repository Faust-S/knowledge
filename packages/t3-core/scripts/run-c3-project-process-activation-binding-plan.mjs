#!/usr/bin/env node
// T3 0.4 adaptation of the original C3 exact activation binding plan.
// Offline build-time evidence validation ONLY. Never changes the canonical
// config, promotes an artifact, issues an owner decision or grants a write.
// The original runtime gate consumes the exact reviewed receipt hash.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {PROJECT_PROCESS_SOURCE_ACTIVATION as config,
 assertT3ProtectedProjectProcessActivationSubject,
 assertProjectProcessSourceActivationReceipt,
 projectProcessSourceActivationGateStatus} from '../src/modules/base/owners/project-process-source-owner.mjs';

const kinds=config.sourceKinds;
const ownerId='iwxa.project-process.owner';
export const T3_CURRENT_C3_CHECKS=Object.freeze([
 'exactT3PlatformBuild','originalRuntimeReproducibility','originalEightFamilyLifecycle',
 'signedPersonalProducer','protectedSameWorkspaceHistory','independentProtectedExchange',
 'coldNativeRecovery','installedCandidateMethodRoute'
]);
// The owner-approved two-stage order preserves the original eight full
// product checks. Two narrower component checks are distinctly named,
// and the actual installed checks remain mandatory before publication.
export const T3_CURRENT_C3_PREBIND_CHECKS=Object.freeze([
 ...T3_CURRENT_C3_CHECKS.slice(0,6),
 'joinedNativeRecoveryQualification','installedReadOnlyAndWitnessPreparation'
]);
export const T3_CURRENT_C3_FINAL_INSTALLED_CHECKS=Object.freeze([
 'installedCandidateMethodRoute','coldNativeRecovery','installedMethodHistory',
 'installedInterruptedProtectedWriteRecovery','independentFinalProductAcceptance'
]);
export const T3_CURRENT_C3_APPROVED_PREBIND_SCHEMA='IWXA_T3_C3_CURRENT_PREBIND_QUALIFICATION_V1';
const req=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{code});};
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
function stable(v){
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
}
export const currentC3EvidenceDigest=value=>createHash('sha256').update(stable(value)).digest('hex');
function sealed(value,field){return Object.freeze({...value,[field]:currentC3EvidenceDigest(value)});}
function exactHash(value,field,code){
 req(value&&typeof value==='object'&&!Array.isArray(value)&&sha(value[field]),code);
 const {[field]:claimed,...body}=value;
 req(currentC3EvidenceDigest(body)===claimed,code);
 return claimed;
}
const exactKinds=value=>Array.isArray(value)&&stable(value)===stable(kinds);
const nonPromoting=value=>value?.productionWriteActivation===false&&
 value.commonResultAcceptanceWrites==='FORBIDDEN';
function reviewSubject(value,subjectSha256){
 req(value?.subjectSha256===subjectSha256&&value.ownerId===ownerId&&
  exactKinds(value.sourceFamilies)&&nonPromoting(value),'T3_C3_CURRENT_EVIDENCE_SUBJECT_MISMATCH');
}
function verifySubject(subject){
 // Match the exact fixed platform/kernel identity AND distinct source/build
 // digests; the proposed receipt is not an authorization.
 assertT3ProtectedProjectProcessActivationSubject({currentT3Subject:subject,
  kernelSourceSha256:subject?.kernelSourceSha256,workspaceSha256:subject?.workspaceSha256,
  productGraphSha256:subject?.productGraphSha256,releaseZipSha256:subject?.preAcceptanceDistSha256});
 return currentC3EvidenceDigest(subject);
}

// The recorded owner decision is exact to the already-reviewed subject.
 // It permits preparation and final qualification, not publication.
export function readCurrentT3C3OwnerDecision(subject){
 verifySubject(subject);
 const decisionFile=subject.platformVersion==='0.4.4'
  ?'C3_T3_044_K036_CURRENT_OWNER_DECISION.json'
  :subject.platformVersion==='0.4.1'
   ?'C3_T3_041_K036_CURRENT_OWNER_DECISION.json'
   :'C3_T3_040_K036_OWNER_DECISION_2026_11_30.json';
 // A new exact decision is not produced here. In particular the old 0.4.0
 // owner's decision cannot authorize a new archive or newly compiled UI.
 let d;
 try{d=JSON.parse(readFileSync(new URL('../docs/'+decisionFile,import.meta.url),'utf8'));}
 catch(error){
  if(error?.code==='ENOENT')req(false,'T3_C3_EXACT_OWNER_QUALIFICATION_DECISION_REQUIRED');
  throw error;
 }
 req(d.schema==='IWXA_T3_C3_OWNER_RELEASE_QUALIFICATION_DECISION_V1'&&
  d.decisionSource==='OWNER_EXPLICIT'&&d.decision==='ACCEPT_EXACT_RUNTIME_FOR_FINAL_PRODUCT_QUALIFICATION'&&
  d.qualificationOrder==='PRE_BINDING_COMPONENTS_THEN_FINAL_INSTALLED_PRODUCT'&&
  d.subjectSha256===currentC3EvidenceDigest(subject)&&
  d.productGraphSha256===subject.productGraphSha256&&d.kernelSourceSha256===subject.kernelSourceSha256&&
  d.kernelArchiveSha256===subject.kernelArchiveSha256&&d.preAcceptanceDistSha256===subject.preAcceptanceDistSha256&&
  d.productionWriteActivation===false&&d.qualificationHarnessPersistent===false&&
  d.productAccepted===false&&d.publicationAuthorizedBeforeFinalQualification===false,
  'T3_C3_EXACT_OWNER_QUALIFICATION_DECISION_REQUIRED');
 return {...d,decisionRecordSha256:currentC3EvidenceDigest(d)};
}

// One validation path for the pre-D4 subject and final immutable binding.
 // Do not infer approval from an observational review or a previous Runtime.
function validateCurrentPreD4({currentT3Subject,qualification,ownerAdoptionApproval,runtimeAcceptance}={}){

 const subjectSha256=verifySubject(currentT3Subject);
 const s=structuredClone(currentT3Subject);
 const qualificationSha=exactHash(qualification,'receiptSha256','T3_C3_QUALIFICATION_HASH_REQUIRED');
 reviewSubject(qualification,subjectSha256);
 const staged=qualification.schema===T3_CURRENT_C3_APPROVED_PREBIND_SCHEMA;
 const decision=staged?readCurrentT3C3OwnerDecision(s):null;
 const requiredChecks=staged?T3_CURRENT_C3_PREBIND_CHECKS:T3_CURRENT_C3_CHECKS;
 if(staged)req(qualification.ownerDecisionRecordSha256===decision.decisionRecordSha256&&
  qualification.finalInstalledQualification?.status==='PENDING'&&
  stable(qualification.finalInstalledQualification?.requiredChecks)===stable(T3_CURRENT_C3_FINAL_INSTALLED_CHECKS)&&
  qualification.productAccepted===false,'T3_C3_FINAL_INSTALLED_QUALIFICATION_REQUIRED');
 req((staged||qualification.schema==='IWXA_T3_C3_CURRENT_QUALIFICATION_V1')&&qualification.status==='PASS'&&
  qualification.qualificationHarnessPersistent===false&&
  qualification.historicalRecoveryRequired===false&&sha(qualification.reproducibleBuildEvidenceSha256),
  'T3_C3_CURRENT_QUALIFICATION_REQUIRED');
 req(qualification.checks&&Object.keys(qualification.checks).length===requiredChecks.length&&
  requiredChecks.every(key=>{
   const row=qualification.checks[key];
   return row?.status==='PASS'&&sha(row.evidenceSha256)&&
    /^https:\/\/github\.com\/Faust-S\/(knowledge|Center)\/actions\/runs\/[0-9]+(?:\/job\/[0-9]+)?$/u.test(row.runUrl??'');
  }),'T3_C3_CURRENT_QUALIFICATION_INCOMPLETE');

 const adoptionSha=exactHash(ownerAdoptionApproval,'receiptSha256','T3_C3_OWNER_ADOPTION_HASH_REQUIRED');
 reviewSubject(ownerAdoptionApproval,subjectSha256);
 req(ownerAdoptionApproval.schema==='IWXA_T3_C3_CURRENT_OWNER_ADOPTION_V1'&&
  ownerAdoptionApproval.status==='APPROVED'&&ownerAdoptionApproval.decisionSource==='OWNER_EXPLICIT'&&
  ownerAdoptionApproval.persistence==='ORIGINAL_K036_PROTECTED_OBJECT_EVENT'&&
  ownerAdoptionApproval.qualificationReceiptSha256===qualificationSha,
  'T3_C3_CURRENT_OWNER_ADOPTION_REQUIRED');

 if(staged)req(ownerAdoptionApproval.decisionRecordSha256===decision.decisionRecordSha256&&
  ownerAdoptionApproval.scope==='FINAL_PRODUCT_QUALIFICATION_ONLY','T3_C3_CURRENT_OWNER_ADOPTION_REQUIRED');

 const acceptanceSha=exactHash(runtimeAcceptance,'lockSha256','T3_C3_RUNTIME_ACCEPTANCE_HASH_REQUIRED');
 reviewSubject(runtimeAcceptance,subjectSha256);
 req(runtimeAcceptance.schema==='IWXA_T3_C3_CURRENT_RUNTIME_ACCEPTANCE_V1'&&
  runtimeAcceptance.status==='APPROVED'&&runtimeAcceptance.decisionSource==='OWNER_EXPLICIT'&&
  runtimeAcceptance.qualificationReceiptSha256===qualificationSha&&
  runtimeAcceptance.ownerAdoptionApprovalSha256===adoptionSha&&
  runtimeAcceptance.releaseZipSha256===s.preAcceptanceDistSha256,
  'T3_C3_CURRENT_RUNTIME_ACCEPTANCE_REQUIRED');

 if(staged)req(runtimeAcceptance.decisionRecordSha256===decision.decisionRecordSha256&&
  runtimeAcceptance.scope==='FINAL_PRODUCT_QUALIFICATION_ONLY'&&runtimeAcceptance.productAccepted===false,
  'T3_C3_CURRENT_RUNTIME_ACCEPTANCE_REQUIRED');
 return {s,subjectSha256,qualificationSha,adoptionSha,acceptanceSha,staged};
}

// Execution preparation, not Stage-D execution or a new acceptance policy.
// The subject retains the full current T3 composition, not a legacy K035
// kernel-only release ZIP. No gate binding or artifact promotion is performed.
export function buildCurrentT3C3StageDSubject(evidence){
 const {s,subjectSha256,qualificationSha,adoptionSha,acceptanceSha,staged}=validateCurrentPreD4(evidence);
 req(config.writesAuthorized===false&&config.expectedActivationReceiptSha256===null,
  'T3_C3_D4_PREBIND_GATE_REQUIRED');
 return sealed({
  schema:'IWXA_T3_C3_CURRENT_STAGE_D_EXECUTION_SUBJECT_V1',
  status:'PREPARED_FOR_EXACT_POST_ACCEPTANCE_D4_EXECUTION',
  currentT3Subject:s,currentT3SubjectSha256:subjectSha256,ownerId,
  sourceFamilies:[...kinds],
  qualificationReceiptSha256:qualificationSha,ownerAdoptionApprovalSha256:adoptionSha,
  runtimeAcceptanceReceiptSha256:acceptanceSha,
  expectedArtifacts:{platformArchiveSha256:s.platformArchiveSha256,
   platformManifestSha256:s.platformManifestSha256,kernelArchiveSha256:s.kernelArchiveSha256,
   kernelRuntimeSha256:s.kernelRuntimeSha256,compiledWorkspaceZipSha256:s.workspaceSha256,
   oneDistZipSha256:s.preAcceptanceDistSha256},
  requiredExecution:{originalSourceReconstruction:true,originalRuntimeContractVersion:s.runtimeContractVersion,
   originalOneDistAssembly:true,independentBuildAndByteIdentity:true,
   releaseVerification:true,sourceIntegrity:true,rawStageDResultRequired:true},
  ...(staged?{finalInstalledQualificationRequired:[...T3_CURRENT_C3_FINAL_INSTALLED_CHECKS]}:{}),
  stageDPassed:false,productionWriteActivation:false,qualificationHarnessPersistent:false,
  commonResultAcceptanceWrites:'FORBIDDEN',productAccepted:false
 },'executionSubjectSha256');
}

export function buildCurrentT3C3ActivationReceipt(evidence={}){
 const {qualification,d4Evidence}=evidence;
 const {s,subjectSha256,qualificationSha,adoptionSha,acceptanceSha,staged}=validateCurrentPreD4(evidence);
 const d4Sha=exactHash(d4Evidence,'evidenceSha256','T3_C3_D4_HASH_REQUIRED');
 reviewSubject(d4Evidence,subjectSha256);
 req(d4Evidence.schema==='IWXA_T3_C3_CURRENT_D4_EVIDENCE_V1'&&d4Evidence.status==='PASS'&&
  d4Evidence.runtimeAcceptanceReceiptSha256===acceptanceSha&&
  d4Evidence.qualificationReceiptSha256===qualificationSha&&
  d4Evidence.releaseZipSha256===s.preAcceptanceDistSha256&&
  d4Evidence.releaseByteIdentityToPreAcceptance===true&&sha(d4Evidence.rawStageDResultSha256),
  'T3_C3_CURRENT_D4_REQUIRED');
 if(staged)req(d4Evidence.executionSubjectSha256===buildCurrentT3C3StageDSubject(evidence).executionSubjectSha256&&
  d4Evidence.postAcceptanceExecuted===true&&d4Evidence.productAccepted===false,
  'T3_C3_CURRENT_D4_POST_ACCEPTANCE_REQUIRED');
 const preflight=sealed({schema:'IWXA_T3_C3_CURRENT_D4_ACTIVATION_PREFLIGHT_V1',
  status:'READY_FOR_IMMUTABLE_ACTIVATION_RECEIPT_BINDING',subjectSha256,
  qualificationReceiptSha256:qualificationSha,ownerAdoptionApprovalSha256:adoptionSha,
  runtimeAcceptanceReceiptSha256:acceptanceSha,d4EvidenceSha256:d4Sha,
  productionWriteActivation:false,commonResultAcceptanceWrites:'FORBIDDEN'},'preflightSha256');
 // Existing canonical receipt schema and original owner gate, now bound to
 // the entire current T3 composition. Legacy field names remain compatible;
 // r11ClosureSha256 refers to current reproducibility evidence, not K035.
 return sealed({schema:'IWXA_T2_C3_PROJECT_PROCESS_CURRENT_ACTIVATION_RECEIPT_V1',
  status:'AUTHORIZED_FOR_EXACT_OWNER_GATE_BINDING',historicalRecoveryRequired:false,ownerId,
  sourceFamilies:[...kinds],currentT3Subject:s,ownerAdoptionApprovalSha256:adoptionSha,
  d4PreflightSha256:preflight.preflightSha256,d4SubjectSha256:subjectSha256,
  productGraphSha256:s.productGraphSha256,kernelSourceSha256:s.kernelSourceSha256,workspaceSha256:s.workspaceSha256,
  c3QualificationReceiptSha256:qualificationSha,r11ClosureSha256:qualification.reproducibleBuildEvidenceSha256,
  runtimeAcceptanceReceiptSha256:acceptanceSha,d4EvidenceSha256:d4Sha,releaseZipSha256:s.preAcceptanceDistSha256,
  ...(staged?{finalInstalledQualificationRequired:[...T3_CURRENT_C3_FINAL_INSTALLED_CHECKS],publicationAuthorized:false}:{}),
  bindingEffect:{writesAuthorizedNow:false,qualificationHarnessPersistent:false,commonResultAcceptanceWrites:'FORBIDDEN'},
  invalidationRule:'Any bound current T3 subject identity change invalidates this receipt.'},'receiptSha256');
}
export function buildCurrentT3C3ActivationBindingPlan(evidence){
 const receipt=buildCurrentT3C3ActivationReceipt(evidence);
 const gateBody={schema:'IWXA_T2_C3_PROJECT_PROCESS_SOURCE_ACTIVATION_GATE_V1',
  status:'ACTIVATED_EXACT_RECEIPT_BOUND',writesAuthorized:true,
  expectedActivationReceiptSha256:receipt.receiptSha256,qualificationHarnessPersistent:false,
  sourceKinds:[...kinds],commonResultAcceptanceWrites:'FORBIDDEN'};
 const activationGateSha256=currentC3EvidenceDigest(gateBody);
 const proposedConfig={...config,status:gateBody.status,writesAuthorized:true,
  expectedActivationReceiptSha256:receipt.receiptSha256,expectedActivationGateSha256:activationGateSha256};
 assertT3ProtectedProjectProcessActivationSubject(receipt);
 assertProjectProcessSourceActivationReceipt(receipt,proposedConfig);
 req(projectProcessSourceActivationGateStatus({activationReceipt:receipt,config:proposedConfig}).gateSha256===activationGateSha256,
  'T3_C3_GATE_HASH_MISMATCH');
 return sealed({schema:'IWXA_T2_C3_PROJECT_PROCESS_ACTIVATION_BINDING_PLAN_V1',
  status:'READY_FOR_EXACT_BINDING_COMMIT',currentCanonicalStatus:config.status,
  receipt,activationReceiptSha256:receipt.receiptSha256,activationGateSha256,
  proposedCanonicalActivationConfig:proposedConfig,
  requiredMutation:{path:'packages/t3-core/src/modules/base/owners/project-process-source-owner.mjs',
   target:'PROJECT_PROCESS_SOURCE_ACTIVATION',mode:'EXACT_ATOMIC_BINDING_COMMIT_AFTER_CURRENT_D4_ONLY'},
  nonEffects:{sourceFileModified:false,writesAuthorizedNow:false,commonResultAcceptanceWrites:'FORBIDDEN'}},'planSha256');
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);
 const prepareD4=args[0]==='--prepare-d4';
 if(prepareD4)args.shift();
 const [evidenceArg,outputArg,...extra]=args;
 if(!evidenceArg||!outputArg||extra.length){console.error('usage: node scripts/run-c3-project-process-activation-binding-plan.mjs [--prepare-d4] <current-t3-evidence.json> <output.json>');process.exit(2);}
 try{
  const output=resolve(outputArg);
  req(!existsSync(output),'ACTIVATION_BINDING_PLAN_OUTPUT_ALREADY_EXISTS');
  const evidence=JSON.parse(readFileSync(resolve(evidenceArg),'utf8'));
  const result=prepareD4?buildCurrentT3C3StageDSubject(evidence):buildCurrentT3C3ActivationBindingPlan(evidence);
  writeFileSync(output,JSON.stringify(result,null,2)+'\n',{encoding:'utf8',flag:'wx'});
  if(prepareD4){
   console.log('T3_CURRENT_D4_EXECUTION_SUBJECT_PREPARED='+result.executionSubjectSha256);
   console.log('D4=NOT_RUN');
   console.log('PRODUCTION_WRITE_ACTIVATED=false');
  }else console.log('T3_CURRENT_ACTIVATION_BINDING_PLAN_READY receipt='+result.activationReceiptSha256+' gate='+result.activationGateSha256);
 }catch(error){console.error(error?.code??'T3_CURRENT_ACTIVATION_BINDING_PLAN_FAILED');process.exitCode=1;}
}
