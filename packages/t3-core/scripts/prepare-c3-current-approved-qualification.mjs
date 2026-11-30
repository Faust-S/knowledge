#!/usr/bin/env node
// Exact owner-approved pre-binding evidence. Never change the older observed
// review's PARTIAL rows. The installed product gate remains a separate phase.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {reviewCurrentT3C3Readiness} from './review-c3-current-t3-readiness.mjs';
import {currentC3EvidenceDigest as digest,readCurrentT3C3OwnerDecision,
 T3_CURRENT_C3_PREBIND_CHECKS,T3_CURRENT_C3_FINAL_INSTALLED_CHECKS,
 T3_CURRENT_C3_APPROVED_PREBIND_SCHEMA,buildCurrentT3C3StageDSubject} from './run-c3-project-process-activation-binding-plan.mjs';
import {assertT3ProtectedProjectProcessActivationSubject} from '../src/modules/base/owners/project-process-source-owner.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../docs/'+name,import.meta.url),'utf8'));
const seal=(body,field)=>({...body,[field]:digest(body)});
export function prepareApprovedCurrentC3Evidence(technical=read('C3_T3_040_K036_CURRENT_SUBJECT_TECHNICAL_REVIEW.json'),
 observations=read('C3_T3_040_K036_CURRENT_RUN_OBSERVATIONS.json')){
 const r=reviewCurrentT3C3Readiness(technical,observations);
 const s=technical.currentT3Subject;
 assertT3ProtectedProjectProcessActivationSubject({currentT3Subject:s,
  kernelSourceSha256:s?.kernelSourceSha256,workspaceSha256:s?.workspaceSha256,
  productGraphSha256:s?.productGraphSha256,releaseZipSha256:s?.preAcceptanceDistSha256});
 const d=readCurrentT3C3OwnerDecision(s);
 if(r.completedTechnicalChecks!==6||r.partialChecks!==2||
   r.joinedRecovery.status!=='QUALIFICATION_ONLY_PASS'||r.joinedRecovery.installedCoreEndToEnd!==false||
   r.checks.installedCandidateMethodRoute.status!=='PARTIAL'||r.checks.coldNativeRecovery.status!=='PARTIAL')
  throw Error('APPROVED_PREBIND_OBSERVED_SCOPE_MISMATCH');
 const basis={subjectSha256:r.subjectSha256,ownerId:r.decisionRequired.ownerId,
  sourceFamilies:r.decisionRequired.sourceFamilies,productionWriteActivation:false,commonResultAcceptanceWrites:'FORBIDDEN'};
 const checks={};
 for(const key of T3_CURRENT_C3_PREBIND_CHECKS.slice(0,6)){
  const row=r.checks[key];if(row.status!=='TECHNICAL_PASS')throw Error('APPROVED_PREBIND_COMPONENT_REQUIRED');
  checks[key]={status:'PASS',evidenceSha256:digest(row),runUrl:row.evidence[0].runUrl};
 }
 const cold=r.checks.coldNativeRecovery,installed=r.checks.installedCandidateMethodRoute;
 checks.joinedNativeRecoveryQualification={status:'PASS',evidenceSha256:digest({scope:'JOINED_QUALIFICATION_ONLY',evidence:cold.evidence,joined:r.joinedRecovery}),
  runUrl:cold.evidence.at(-1).runUrl};
 checks.installedReadOnlyAndWitnessPreparation={status:'PASS',evidenceSha256:digest({scope:'READ_ONLY_AND_SOURCE_WITNESS',evidence:installed.evidence,source:r.savedMethodWitnessSource}),
  runUrl:installed.evidence[0].runUrl};
 const qualification=seal({...basis,schema:T3_CURRENT_C3_APPROVED_PREBIND_SCHEMA,status:'PASS',
  qualificationHarnessPersistent:false,historicalRecoveryRequired:false,
  reproducibleBuildEvidenceSha256:checks.originalRuntimeReproducibility.evidenceSha256,
  ownerDecisionRecordSha256:d.decisionRecordSha256,observedReadinessSha256:r.reviewSha256,
  checks,finalInstalledQualification:{status:'PENDING',requiredChecks:[...T3_CURRENT_C3_FINAL_INSTALLED_CHECKS]},
  productAccepted:false},'receiptSha256');
 const ownerAdoptionApproval=seal({...basis,schema:'IWXA_T3_C3_CURRENT_OWNER_ADOPTION_V1',status:'APPROVED',
  decisionSource:'OWNER_EXPLICIT',persistence:'ORIGINAL_K036_PROTECTED_OBJECT_EVENT',
  scope:'FINAL_PRODUCT_QUALIFICATION_ONLY',decisionRecordSha256:d.decisionRecordSha256,
  qualificationReceiptSha256:qualification.receiptSha256},'receiptSha256');
 const runtimeAcceptance=seal({...basis,schema:'IWXA_T3_C3_CURRENT_RUNTIME_ACCEPTANCE_V1',status:'APPROVED',
  decisionSource:'OWNER_EXPLICIT',scope:'FINAL_PRODUCT_QUALIFICATION_ONLY',decisionRecordSha256:d.decisionRecordSha256,
  qualificationReceiptSha256:qualification.receiptSha256,ownerAdoptionApprovalSha256:ownerAdoptionApproval.receiptSha256,
  releaseZipSha256:s.preAcceptanceDistSha256,productAccepted:false},'lockSha256');
 const evidence={currentT3Subject:s,qualification,ownerAdoptionApproval,runtimeAcceptance};
 buildCurrentT3C3StageDSubject(evidence);
 return evidence;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const [out,...extra]=process.argv.slice(2);if(!out||extra.length)throw Error('APPROVED_PREBIND_USAGE');
  const e=prepareApprovedCurrentC3Evidence();
  writeFileSync(out,JSON.stringify(e,null,2)+'\n',{flag:'wx'});
  console.log('CURRENT_OWNER_DECISION=APPROVED_FOR_FINAL_QUALIFICATION');
  console.log('CURRENT_PREBIND_QUALIFICATION_SHA256='+e.qualification.receiptSha256);
  console.log('CURRENT_RUNTIME_ACCEPTANCE_SHA256='+e.runtimeAcceptance.lockSha256);
  console.log('FINAL_INSTALLED_QUALIFICATION=PENDING');
  console.log('PRODUCT_ACCEPTED=false');
 }catch(e){console.error(e?.code??'APPROVED_PREBIND_FAILED');process.exitCode=1;}
}
