// Disposable DIAG-04 qualification. Not registered with the Host, and not a
// Result/Acceptance writer, production grant, Agent Task or Exchange command.
import {domainResultAuthority} from '../../features/project-process/domain-result-authority-registry.mjs';
import {commonResultAcceptanceWriteAuthority} from '../../features/project-process/result-acceptance-authority.mjs';
import {openWorkspaceMethodStageClosure} from '../project-process-method-readback.mjs';

export const ARTBAZY_DIAG04_SOU02_QUALIFICATION=Object.freeze({
 caseId:'SIM-DIAG04-DEMO',domain:'D03',method:'DIAG-04',route:'FULL_CAUSAL_MODEL',
 projectId:'sou-model-b5dbd6886c7054da3554a040d8f9e825',
 templateId:'sou-method-b5dbd6886c7054da3554a040d8f9e825',
 templateRevision:'1d6a19681ade4f6aa2d7aa1eb90e40b83e44cfb4005e9ba874e9aa9f09c83fcd',
 sourceRevision:'26fb52be6306c86f764392cef0f6975a352f5e04c01bb7e237e2f0875fc414c5',
 producerStep:'SOU-02',consumerStep:'SOU-03',
});
const plan=ARTBAZY_DIAG04_SOU02_QUALIFICATION;
const text=x=>typeof x==='string'&&x.length>0&&x.length<=220&&x.trim()===x;
const same=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const refKeys=['family','objectId','recordId','revision'];
function reference(x,family){
 if(x?.family!==family||!text(x.objectId)||!text(x.recordId)||!Number.isSafeInteger(x.revision)||x.revision<1)return null;
 return Object.freeze(Object.fromEntries(refKeys.map(k=>[k,x[k]])));
}
const scopeKeys=['organizationId','workspaceId','caseId','sourceRevision','focusEpoch'];
function scopeView(s){
 if(s?.mode!=='SYNTHETIC_T3_QUALIFICATION'||!/^sou-qualification-artbazy-[a-z0-9-]+$/.test(s.workspaceId??'')||
   !/^SIM-ORG-[A-Z0-9-]+$/.test(s.organizationId??'')||s.caseId!==plan.caseId||
   s.sourceRevision!==plan.sourceRevision||!Number.isSafeInteger(s.focusEpoch)||s.focusEpoch<0)return null;
 return Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,s[k]])));
}
const outcome=(state,receipt=null)=>Object.freeze({state,mode:'SYNTHETIC_T3_QUALIFICATION',receipt,
 taskCreated:false,dispatchAuthorized:false,executionAuthority:false,writeAuthorized:false,
 professionalAcceptance:false,clientDelivery:false});
const identified=(candidate,expected,family)=>Boolean(reference(candidate,family))&&same(candidate,expected,refKeys);
function receiptView(row,address,authority){
 if(row?.mode!=='SYNTHETIC_T3_DOMAIN_OWNER_FIXTURE'||row.domain!==authority.domainId||row.owner!==authority.canonicalAuthorityCore||
  row.resultProducer!==authority.resultProducer||
  row.state!=='ACCEPTED_CURRENT_MODEL_RESULT'||row.readOnly!==true||row.actor!=='human'||
  row.producerStep!==plan.producerStep||
  !same(row,address,['organizationId','workspaceId','caseId','sourceRevision','projectId'])||
  !identified(row.projectRef,address.projectRef,'iwxa.project')||
  !identified(row.producerWorkRef,address.producerWorkRef,'iwxa.work')||
  !identified(row.resultRef,address.resultRef,'iwxa.result')||
  !identified(row.acceptanceRef,address.acceptanceRef,'iwxa.acceptance'))return null;
 return Object.freeze({resultRef:address.resultRef,acceptanceRef:address.acceptanceRef});
}

export async function observeArtBazyDiag04Sou02({projectOwner,domainOwner,focus,expected,resultRef,acceptanceRef}={}){
 if(typeof projectOwner?.load!=='function'||typeof domainOwner?.readQualificationOwnerConfirmation!=='function'||
   typeof focus?.read!=='function'||typeof focus?.observe!=='function')return outcome('ORIGINAL_READ_PORTS_REQUIRED');
 const authority=domainResultAuthority(plan.domain),common=commonResultAcceptanceWriteAuthority();
 if(authority?.domainId!==plan.domain||authority.resultProducer!=='ArtBazy'||authority.canonicalAuthorityCore!=='artbazy'||
   common.result!==false||common.acceptance!==false)return outcome('ORIGINAL_D03_AUTHORITY_REQUIRED');
 const result=reference(resultRef,'iwxa.result'),acceptance=reference(acceptanceRef,'iwxa.acceptance');
 if(!result||!acceptance||result.recordId===acceptance.recordId)return outcome('EXACT_RESULT_AND_ACCEPTANCE_REQUIRED');
 let moved=false,detach=null;
 try{
  detach=focus.observe(()=>{moved=true});
  const initial=scopeView(focus.read());
  if(typeof detach!=='function'||!initial||moved)return outcome('QUALIFICATION_FOCUS_REQUIRED');
  const active=()=>{
   const now=scopeView(focus.read());
   return !moved&&now&&same(initial,now,scopeKeys);
  };
  const selected=structuredClone(expected);
  const closure=await openWorkspaceMethodStageClosure({owner:projectOwner,workspaceId:initial.workspaceId,
   projectId:plan.projectId,stepId:plan.consumerStep,expected:selected});
  if(!active())return outcome('QUALIFICATION_FOCUS_CHANGED');
  const producer=closure.works.find(x=>x.work.methodology.stepId===plan.producerStep);
  const consumer=closure.works.find(x=>x.work.methodology.stepId===plan.consumerStep);
  if(!same(closure.project.templateRef,plan,['templateId','templateRevision'])||
    closure.project.domainApplicability.length!==1||closure.project.domainApplicability[0]!==plan.domain||
    producer?.work?.methodology?.intendedActor!=='human'||consumer?.work?.methodology?.intendedActor!=='agent'||
    consumer.work.dependencies.length!==1||consumer.work.dependencies[0].predecessorWorkId!==producer.work.workId||
    closure.works.some(({work})=>work.methodology.materialRefs.length!==0))return outcome('ORIGINAL_DIAG04_CLOSURE_REQUIRED');

  const address=Object.freeze({domain:plan.domain,organizationId:initial.organizationId,workspaceId:initial.workspaceId,
   caseId:initial.caseId,sourceRevision:initial.sourceRevision,projectId:plan.projectId,projectRef:closure.projectRef,
   producerStep:plan.producerStep,producerWorkRef:producer.workRef,resultRef:result,acceptanceRef:acceptance});
  const first=receiptView(await domainOwner.readQualificationOwnerConfirmation(address),address,authority);
  if(!active())return outcome('QUALIFICATION_FOCUS_CHANGED');
  if(!first)return outcome('ORIGINAL_OWNER_CONFIRMATION_REQUIRED');
  await closure.verifyCurrent();
  if(!active())return outcome('QUALIFICATION_FOCUS_CHANGED');
  const second=receiptView(await domainOwner.readQualificationOwnerConfirmation(address),address,authority);
  if(!active())return outcome('QUALIFICATION_FOCUS_CHANGED');
  if(!second)return outcome('ORIGINAL_OWNER_CONFIRMATION_CHANGED');
  await closure.verifyCurrent();
  if(!active())return outcome('QUALIFICATION_FOCUS_CHANGED');
  return outcome('MODEL_CONFIRMATION_OBSERVED_NO_ACTIVATION',first);
 }catch{return outcome('ORIGINAL_READBACK_UNAVAILABLE')}
 finally{
  if(typeof detach==='function'){
   try{detach()}catch{return outcome('QUALIFICATION_FOCUS_OBSERVER_UNAVAILABLE')}
  }
 }
}
