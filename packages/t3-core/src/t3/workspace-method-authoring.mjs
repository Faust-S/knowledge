// Native-only adapter for the existing Project/Work owner and method
// lifecycle. No new store, owner, grant, raw Graph command or Task dispatch.
import {createHash} from 'node:crypto';
import {CanonicalInstant} from '../foundation/time.mjs';
import {canonicalStringify} from '../persistence/canonical-codec.mjs';
import {describeWorkspaceMethodSourceInputs} from '../modules/base/features/workspace/workspace-project-method.mjs';
import {readWorkspaceMethodFromSourceOwner} from '../modules/base/owners/project-process-method-readback.mjs';
import {inspectProjectProcessAttemptHistory} from '../modules/base/owners/project-process-source-owner.mjs';
import {createWorkspaceMethodThroughSourceOwner,readWorkspaceMethodCreationIntent,
 inspectWorkspaceMethodCreation,resumeWorkspaceMethodThroughSourceOwner} from '../modules/base/owners/project-process-method-materialization.mjs';
import {previewWorkspaceMethodRevision,inspectWorkspaceMethodRevision,
 applyWorkspaceMethodRevision,inspectWorkspaceMethodRevisionAbandonment} from '../modules/base/owners/project-process-method-revision.mjs';
import {WORKFLOW_ROUTE_AUTHORING_METHODS} from './workspace-method-route-port.mjs';

const deny=code=>{throw Object.assign(Error(code),{code});};
const check=(ok,code)=>{if(!ok)deny(code);};
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,63}$/u.test(value);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const baseFields=['workspaceId','contextEpoch','projectId'];
const attemptFields=['operationId','knowledgeAt'];
const fields=Object.freeze({
 openMethod:[],createMethod:['draft',...attemptFields],
 inspectMethodCreation:[],resumeMethodCreation:[],
 previewMethodRevision:['draft','expected'],
 inspectMethodRevision:['draft','expected',...attemptFields],
 applyMethodRevision:['draft','expected',...attemptFields],
});
const revisionAttempt=verb=>['inspectMethodRevision','applyMethodRevision'].includes(verb);
const creationRecordIds=(workspaceId,projectId,operationId,writeOrder)=>{
 const prefix='method-create:'+digest([workspaceId,projectId,operationId]);
 return {project:prefix+':project',works:Object.fromEntries(writeOrder.map(id=>[id,prefix+':'+digest(id)]))};
};
const methodView=method=>({workspaceId:method.workspaceId,projectId:method.projectId,
 draft:method.draft,expected:{projectRef:method.projectRef,workRefs:method.workRefs},
 executionAuthority:false});

// The trusted composition must supply an already admitted ORIGINAL owner;
// this adapter does not activate it. Only the original lifecycle functions
// decide source identities, exact recovery, selective revision and readback.
export function createWorkspaceMethodAuthoringPort({owner,workspaceId,contextEpoch,guard,readObject}={}){
 check(typeof workspaceId==='string'&&workspaceId.length>0&&typeof contextEpoch==='string'&&contextEpoch.length>0&&
  typeof guard==='function'&&typeof readObject==='function'&&owner&&
  ['load','history','create','revise'].every(name=>typeof owner[name]==='function'),
  'T3_METHOD_AUTHORING_OWNER_REQUIRED');
 let busy=false;
 const guarded=async fn=>{await guard();const value=await fn();await guard();return value;};
 const scopedOwner=Object.freeze(Object.fromEntries(
  ['load','history','historyThrough','sourceIdentityExists','create','revise'].filter(name=>typeof owner[name]==='function')
  .map(name=>[name,(kind,...args)=>{
   check(['project','work'].includes(kind)&&
    (['create','revise'].includes(name)?args[0]?.workspaceId:args[0])===workspaceId,
    'T3_METHOD_AUTHORING_SCOPE_CHANGED');
   return guarded(()=>owner[name](kind,...args));
  }])));
 const catalog=async draft=>{
  const plan=describeWorkspaceMethodSourceInputs({workspaceId,draft});
  const objects=[];
  for(const pin of plan.projectInput.methodology.materialRefs){
   const value=await guarded(()=>readObject(workspaceId,pin.object_id));
   const row=value?.object;
   if(row==null)continue;
   check(row.workspace_id===workspaceId&&row.object_id===pin.object_id,
    'T3_METHOD_AUTHORING_MATERIAL_SCOPE_CHANGED');
   objects.push(row);
  }
  return {plan,objects};
 };
 async function request(verb,input){
  check(WORKFLOW_ROUTE_AUTHORING_METHODS.includes(verb)&&input&&typeof input==='object'&&!Array.isArray(input),
   'T3_METHOD_AUTHORING_REQUEST_INVALID');
  const exactCreation=verb==='inspectMethodCreation'&&['draft',...attemptFields].some(k=>Object.hasOwn(input,k));
  const required=[...baseFields,...fields[verb],...(exactCreation?['draft',...attemptFields]:[])];
  const reviewAbandonment=(verb==='inspectMethodRevision'||verb==='inspectMethodCreation'&&exactCreation)&&input.reviewAbandonment===true;
  const allowed=[...required,...(revisionAttempt(verb)?['excludeWorkIds']:[]),...(reviewAbandonment?['reviewAbandonment']:[])];
  check(Object.keys(input).every(k=>allowed.includes(k))&&required.every(k=>Object.hasOwn(input,k)),
   'T3_METHOD_AUTHORING_REQUEST_INVALID');
  // Snapshot before any await; do not accept a supplied owner or catalog.
  const value=structuredClone(input);
  check(value.workspaceId===workspaceId&&value.contextEpoch===contextEpoch&&validId(value.projectId),
   'T3_METHOD_AUTHORING_SCOPE_CHANGED');
  if(required.includes('draft'))check(value.draft?.projectId===value.projectId,
   'T3_METHOD_AUTHORING_REQUEST_INVALID');
  if(required.includes('operationId'))check(typeof value.operationId==='string'&&
   /^[A-Za-z0-9_-]{1,128}$/u.test(value.operationId)&&typeof value.knowledgeAt==='string'&&
   value.knowledgeAt.length<=80,'T3_METHOD_AUTHORING_REQUEST_INVALID');
  check(!busy,'T3_METHOD_AUTHORING_IN_PROGRESS');
  busy=true;
  try{
   await guard();
   const args={owner:scopedOwner,workspaceId,projectId:value.projectId};
   let result;
   if(verb==='openMethod'){
    result=methodView(await readWorkspaceMethodFromSourceOwner(args));
   }else if(verb==='inspectMethodCreation'||verb==='resumeMethodCreation'){
    if(reviewAbandonment){
     // A first Project may be absent, or already superseded. Derive the
     // target IDs from the submitted request, not from whichever head exists.
     CanonicalInstant.parse(value.knowledgeAt);
     const plan=describeWorkspaceMethodSourceInputs({workspaceId,draft:value.draft});
     const ids=creationRecordIds(workspaceId,value.projectId,value.operationId,plan.writeOrder);
     const evidence=await inspectProjectProcessAttemptHistory({owner:scopedOwner,workspaceId,
       targets:[{kind:'project',id:value.projectId,recordId:ids.project},
        ...plan.writeOrder.map(id=>({kind:'work',id,recordId:ids.works[id]}))]});
     await guard();return evidence;
    }
    const intent=await readWorkspaceMethodCreationIntent(args);
    if(exactCreation){
     // Recover only the actual submitted first creation intent, never a
     // different project that merely has the same logical ID.
     const submitted=describeWorkspaceMethodSourceInputs({workspaceId,draft:value.draft});
     const original=describeWorkspaceMethodSourceInputs({workspaceId,draft:intent.draft});
     const ids=creationRecordIds(workspaceId,value.projectId,value.operationId,submitted.writeOrder);
     check(!intent.alternativeOrigin&&canonicalStringify(ids)===canonicalStringify(intent.recordIds)&&
      canonicalStringify(submitted)===canonicalStringify(original)&&
      intent.knowledgeAt.compare(CanonicalInstant.parse(value.knowledgeAt))===0,
      'METHOD_SOURCE_CREATE_CONFLICT');
    }
    const {objects}=await catalog(intent.draft);
    if(verb==='inspectMethodCreation')result=await inspectWorkspaceMethodCreation({...args,objects});
    else{
     const saved=await resumeWorkspaceMethodThroughSourceOwner({...args,objects});
     result={...saved,method:methodView(saved.method)};
    }
   }else{
    const {plan,objects}=await catalog(value.draft);
    if(verb==='createMethod'){
     // Stable identities for one explicitly retained creation request.
     // A changed draft with the same identity is rejected by original owner.
     const recordIds=creationRecordIds(workspaceId,value.projectId,value.operationId,plan.writeOrder);
     const saved=await createWorkspaceMethodThroughSourceOwner({...args,objects,draft:value.draft,
      recordIds,knowledgeAt:value.knowledgeAt});
     result={...saved,method:methodView(saved.method)};
    }else{
     const revision={...args,objects,draft:value.draft,expected:value.expected,
      ...(revisionAttempt(verb)?{operationId:value.operationId,knowledgeAt:value.knowledgeAt,
       ...(Object.hasOwn(value,'excludeWorkIds')?{excludeWorkIds:value.excludeWorkIds}:{})}:{})};
     if(verb==='previewMethodRevision'){
      const preview=await previewWorkspaceMethodRevision(revision);
      result={state:preview.state,workspaceId,projectId:value.projectId,
       counts:preview.counts,baseRevisionSet:preview.baseRevisionSet,removed:preview.removed,
       workOperations:preview.workOperations.map(({input,...row})=>row),
       requiresExclusionDecision:preview.requiresExclusionDecision,executionAuthority:false,writeAuthorized:false};
     }else if(verb==='inspectMethodRevision')result=reviewAbandonment
      ?await inspectWorkspaceMethodRevisionAbandonment(revision):await inspectWorkspaceMethodRevision(revision);
     else{
      const saved=await applyWorkspaceMethodRevision(revision);
      result={...saved,method:methodView(saved.method)};
     }
    }
   }
   await guard();
   return result;
  }finally{busy=false;}
 }
 return Object.freeze({request});
}
