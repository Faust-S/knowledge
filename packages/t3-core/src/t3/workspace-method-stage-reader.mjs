// Node Host composition candidate for W05. Uses original signed D1
// binding, original scoped Project/Work owner and already-installed
// original Agent readAccepted. No UI-selected owner, no new IAM, Task,
// Store or native dispatch. Do not mount before product owner adoption.
import {createHash} from 'node:crypto';
import {readFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import { canonicalClone,canonicalStringify } from '../persistence/canonical-codec.mjs';
import { createSubjectKernelBinding } from './subject-access-binding.mjs';
import {openProtectedProjectProcessReadOwner,openProtectedProjectProcessWriteOwner,
  assertProtectedProjectProcessGraphCommit} from '../modules/base/owners/project-process-protected-persistence.mjs';
import {projectProcessProtectedActivationGateStatus,PROJECT_PROCESS_SOURCE_ACTIVATION,
  T3_041_PROTECTED_ACTIVATION_SUBJECT,T3_PROTECTED_ACTIVATION_FILE} from '../modules/base/owners/project-process-source-owner.mjs';
import {PROJECT_PROCESS_PROTECTED_SCHEMA_IDS} from '../modules/base/owners/project-process-protected-declarations.mjs';
import {readWorkspaceMethodFromSourceOwner} from '../modules/base/owners/project-process-method-readback.mjs';
import {WORKFLOW_ROUTE_READER_METHODS,WORKFLOW_ROUTE_AUTHORING_METHODS,WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS,WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS,WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS,WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS,WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS} from './workspace-method-route-port.mjs';
import {createTrustedPersonalAtlasMaterialOwner} from './original-personal-atlas-material.mjs';
import {createWorkspaceMethodAuthoringPort} from './workspace-method-authoring.mjs';
import {compareWorkspaceMethodWithCreation,compareWorkspaceMethodWithOrigin} from '../modules/base/owners/project-process-method-comparison.mjs';
import {runOriginalWorkspaceMethodAlternative,reopenOriginalSavedWorkspaceMethodAlternative} from './workspace-method-alternative-lifecycle.mjs';
import { inspectWorkspaceMethodAgentPredecessorResults,readWorkspaceMethodInputOverview,
  previewWorkspaceMethodStageHandoff,inspectWorkspaceMethodNativeContinuation,inspectWorkspaceMethodMaterialEvidence,
  buildWorkspaceMethodPersonalTaskDraft,prepareWorkspaceMethodPersonalChain,buildWorkspaceMethodCorporateTaskReference,buildWorkspaceMethodCorporateTaskInputs,
  buildWorkspaceMethodProgramInput } from '../modules/base/owners/project-process-method-stage-input.mjs';

import {saveOriginalPersonalWorkflowDraft,inspectOriginalPersonalWorkflowTask,createOriginalPersonalWorkflowTaskObserver,
  recoverOriginalPersonalWorkflowTaskSelection,recoverOriginalPersonalWorkflowTaskSelections,personalWorkflowTaskInspection} from './workspace-method-personal-draft.mjs';

function deny(code){throw Object.assign(new Error(code),{code,outcome:'DENIED'});}
function check(ok,code){if(!ok)deny(code);}
/** Read the fixed receipt from the ONE verified installed distribution.
 * The canonical owner remains the sole gate. A pending release without
 * a receipt stays read-only; an injected/obsolete receipt never enables
 * authoring, even if its service passport claims to allow graph writes.
 */
export function readInstalledProtectedProjectProcessActivation(distRoot){
  check(typeof distRoot==='string'&&distRoot.length>0,'T3_PROTECTED_OWNER_HOST_REQUIRED');
  const receiptFile=join(distRoot,T3_PROTECTED_ACTIVATION_FILE);
  let stat;
  try{stat=lstatSync(receiptFile);}
  catch(error){
    if(error?.code!=='ENOENT')throw error;
    check(PROJECT_PROCESS_SOURCE_ACTIVATION.writesAuthorized===false,
      'T3_PROTECTED_INSTALLED_RECEIPT_REQUIRED');
    return null;
  }
  check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=128*1024,
    'T3_PROTECTED_INSTALLED_RECEIPT_INVALID');
  const receipt=JSON.parse(readFileSync(receiptFile,'utf8'));
  projectProcessProtectedActivationGateStatus({activationReceipt:receipt});
  // Only after the immutable receipt is confirmed, verify the actual
  // installed original bytes and service transport ceiling. No injected
  // verifier, environment-supplied receipt or candidate promotion.
  const subject=T3_041_PROTECTED_ACTIVATION_SUBJECT;
  const bytes=(path,max)=>{
    const file=join(distRoot,path),info=lstatSync(file);
    check(info.isFile()&&!info.isSymbolicLink()&&info.size>0&&info.size<=max,
      'T3_PROTECTED_INSTALLED_FILE_INVALID');
    return readFileSync(file);
  };
  const json=path=>JSON.parse(bytes(path,4*1024*1024).toString('utf8'));
  const sha=value=>createHash('sha256').update(value).digest('hex');
  check(sha(bytes('_iwxa/runtime/0.3.6/runtime.js',128*1024*1024))===subject.kernelRuntimeSha256,
    'T3_PROTECTED_INSTALLED_RUNTIME_MISMATCH');
  const domain=json('_iwxa/domain.json'),config=json('workspace/workspace.config.json');
  const catalog=json('_iwxa/service-catalog.json');
  const service=subject.serviceId,passportPath='_iwxa/services/'+service+'.json';
  const rows=catalog?.entries?.filter(row=>row.service_id===service)??[];
  const raw=bytes(passportPath,4*1024*1024),passport=JSON.parse(raw.toString('utf8'));
  check(domain?.domain_id==='iwxa.personal-agent'&&config?.domain_id===domain.domain_id&&
    config.workspace_service_id===service&&config.host?.required_contract_version===subject.runtimeContractVersion&&
    config.host?.required_runtime_version===subject.kernelVersion&&rows.length===1&&
    rows[0].file===passportPath&&rows[0].sha256===sha(raw)&&passport.service_id===service&&
    passport.base_path===config.base_path&&passport.permissions?.operations?.includes('t1.commitObjectGraph')&&
    passport.permissions?.operations?.includes('t1.getObjectRevision')&&
    PROJECT_PROCESS_PROTECTED_SCHEMA_IDS.every(id=>passport.schemas?.[id]?.schema_version==='1.0.0'&&
      passport.input_object_types?.includes(id)&&passport.output_object_types?.includes(id)&&
      passport.permissions.objects?.read?.includes(id)&&passport.permissions.objects?.write?.includes(id)),
    'T3_PROTECTED_INSTALLED_PRODUCER_PASSPORT_MISMATCH');
  return structuredClone(receipt);
}

// Mount the existing original source reader on the same signed Kernel
// facade used by Workflow. History uses its independently selected DATA
// grant, not the ordinary read grant or a raw persistent write capability.
// The trusted Host retains the fixed selected epoch across all calls.
// Shared original signed Kernel client for the protected source owner. The
// writer precondition is a native-only composition dependency; no ordinary
// route can supply it. Production always constructs it from the immutable
// activation gate below. Qualification may use this transport with ephemeral
// signed identities and the original nonpersistent source-owner harness.
export async function createTrustedProtectedProjectProcessClient({
  kernel,selectSignedAccess,workspaceId,producerServiceId,isHostActive,clock=Date.now,
  protectedProjectProcessPrecondition=null,
}={}){
  const writable=protectedProjectProcessPrecondition!==null;
  const methods=['getObject','listObjects','listEventsSince','getObjectRevision',
    ...(writable?['commitObjectGraph']:[])];
  check(kernel?.sessionInfo?.contract_version==='1.3.0'&&kernel.sessionInfo.runtime_version==='0.3.6'&&
    typeof workspaceId==='string'&&workspaceId.length>0&&typeof producerServiceId==='string'&&producerServiceId.length>0&&
    typeof selectSignedAccess==='function'&&typeof isHostActive==='function'&&isHostActive()===true&&
    typeof kernel.hasOperation==='function'&&methods.every(m=>kernel.hasOperation('t1.'+m)&&typeof kernel[m]==='function'),
    'T3_PROTECTED_SOURCE_READER_HOST_REQUIRED');
  if(writable)check(typeof protectedProjectProcessPrecondition==='function'&&
    producerServiceId==='iwxa.personal-agent.workspace'&&kernel.sessionInfo.service_id===producerServiceId,
    'T3_PROTECTED_OWNER_HOST_REQUIRED');
  const scopeOf=c=>JSON.stringify([c?.kind,c?.context_id,c?.actor_id,c?.principal_id,c?.workspace_id,c?.organization_id,c?.scope_revision]);
  const selected=await selectSignedAccess('getObject');
  check(selected&&typeof selected.currentContext==='function','T3_PROTECTED_SOURCE_READER_ACCESS_REQUIRED');
  const initial=await selected.currentContext(),scope=scopeOf(initial);
  const active=c=>isHostActive()===true&&c?.workspace_id===workspaceId&&c.resource===workspaceId&&scopeOf(c)===scope;
  check(active(initial),'T3_PROTECTED_SOURCE_READER_SCOPE_CHANGED');
  const history=await selectSignedAccess('getObjectRevision');
  check(history&&typeof history.currentContext==='function'&&active(await history.currentContext()),
    'T3_PROTECTED_SOURCE_READER_HISTORY_ACCESS_REQUIRED');
  let writeGrant=null;
  if(writable){
    const action=await selectSignedAccess('commitObjectGraph');
    const c=await action?.currentContext();
    check(initial.kind==='PERSONAL'&&initial.organization_id===null&&active(c)&&
      c.grant_id!==initial.grant_id&&c.grant_id!==(await history.currentContext()).grant_id&&
      await action.actionFor('t1.commitObjectGraph')==='object.write',
      'T3_PROTECTED_OWNER_SEPARATE_ACTION_REQUIRED');
    writeGrant=c.grant_id;
  }
  async function invoke(method,args){
    const access=await selectSignedAccess(method);
    const context=await access?.currentContext();
    check(access&&typeof access.currentContext==='function'&&active(context),
      'T3_PROTECTED_SOURCE_READER_SCOPE_CHANGED');
    const writing=method==='commitObjectGraph';
    if(writing)check(context.grant_id===writeGrant&&
      (await selected.currentContext()).grant_id!==writeGrant&&
      (await history.currentContext()).grant_id!==writeGrant,
      'T3_PROTECTED_OWNER_SEPARATE_ACTION_REQUIRED');
    const bound=createSubjectKernelBinding({kernel,access,clock,isHostActive,
      ...(writing?{protectedProjectProcessPrecondition:input=>
        active(input.context)&&input.context.grant_id===writeGrant&&
        assertProtectedProjectProcessGraphCommit(input.command,workspaceId)&&
        protectedProjectProcessPrecondition(input)===true}:{})});
    const result=await bound[method](...args);
    check(active(await access.currentContext())&&active(await selected.currentContext())&&active(await history.currentContext()),
      'T3_PROTECTED_SOURCE_READER_SCOPE_CHANGED');
    return result;
  }
  return Object.freeze({granted_operations:methods.map(m=>'t1.'+m),
    t1:Object.freeze(Object.fromEntries(methods.map(m=>[m,(...args)=>invoke(m,args)])))});
}
export async function createTrustedProtectedProjectProcessReadOwner(options={}){
  const {workspaceId,producerServiceId}=options;
  const client=await createTrustedProtectedProjectProcessClient({...options,protectedProjectProcessPrecondition:null});
  return openProtectedProjectProcessReadOwner({client,workspaceId,serviceId:producerServiceId});
}
export async function createTrustedProtectedProjectProcessWriteOwner({activationReceipt,...options}={}){
  // Current canonical owner configuration must already be activated. A
  // caller cannot supply a config override or an alternate fixture receipt.
  const gate=projectProcessProtectedActivationGateStatus({activationReceipt});
  const receipt=structuredClone(activationReceipt);
  const client=await createTrustedProtectedProjectProcessClient({...options,
    protectedProjectProcessPrecondition:()=>
      projectProcessProtectedActivationGateStatus({activationReceipt:receipt}).gateSha256===gate.gateSha256,
  });
  return openProtectedProjectProcessWriteOwner({client,workspaceId:options.workspaceId,
    serviceId:options.producerServiceId,activationReceipt:receipt});
}
export function createTrustedWorkspaceMethodStageReader(options={}){return createReader(options,false);}
// Native-only entry point. The ordinary UI reader does not expose actual
// material contents or an input transport callback.
export function createTrustedWorkspaceMethodCorporateInputReader(options={}){
  return createReader(options,true);
}
// Native-only program owner input transport. Never expose file text to the
// ordinary Workspace reader or accept a UI-supplied owner.
export function createTrustedWorkspaceMethodProgramInputReader(options={}){
  return createReader(options,false,true);
}
function createReader({kernel,accessForRead,currentWorkspace,
  sourceOwner,originalAgentResultOwner=null,nativeContinuation=null,nativeRecipientId=null,
  personalComposer=null,confirmPersonalDraft=null,personalTaskOwner=null,corporateTaskOwner=null,corporateResultOwner=null,
  confirmAlternative=null,originalProgramResultOwner=null,isHostActive}={},nativeCorporateOnly=false,nativeProgramOnly=false){
  check(kernel?.sessionInfo?.contract_version==='1.3.0'&&typeof kernel.hasOperation==='function'
    &&kernel.hasOperation('t1.getObject')===true&&typeof accessForRead==='function'
    &&typeof currentWorkspace?.get==='function'&&typeof currentWorkspace?.subscribe==='function'
    &&typeof sourceOwner?.load==='function'
    &&(originalAgentResultOwner===null||typeof originalAgentResultOwner?.readAccepted==='function')
    &&(nativeContinuation===null||(typeof nativeContinuation?.preview==='function'&&typeof nativeContinuation?.recover==='function'
      &&typeof nativeRecipientId==='string'&&nativeRecipientId.length>0))
    &&(personalComposer===null||(typeof personalComposer.currentBinding==='function'
      &&typeof personalComposer.composerDraft==='function'&&typeof confirmPersonalDraft==='function'))
    &&(personalTaskOwner===null||(personalComposer!==null&&typeof personalTaskOwner.readAcceptedRun==='function'
      &&typeof personalTaskOwner.taskDocumentSource==='function'))
    &&(corporateTaskOwner===null||typeof corporateTaskOwner.readSignedTask==='function')
    &&(corporateResultOwner===null||typeof corporateResultOwner.readAccepted==='function'||typeof corporateResultOwner.readAcceptedForInputs==='function'||
      typeof corporateResultOwner.readSharedResult==='function')
    &&(originalProgramResultOwner===null||typeof originalProgramResultOwner.readVerified==='function')
    &&typeof isHostActive==='function'&&(!nativeCorporateOnly||corporateTaskOwner!==null),'T3_METHOD_STAGE_TRUSTED_HOST_REQUIRED');
  if(nativeCorporateOnly)check(typeof corporateTaskOwner.verifyTextInputs==='function','T3_METHOD_CORPORATE_TASK_INPUT_VERIFIER_REQUIRED');
  // Actual scoped source-owner write adoption and native confirmation are
  // required from trusted Host composition. Never enable from UI inputs.
  const alternativeEnabled=!nativeCorporateOnly&&!nativeProgramOnly&&confirmAlternative!==null;
  if(alternativeEnabled)check(typeof confirmAlternative==='function'
    &&['create','load','history','historyThrough'].every(name=>typeof sourceOwner[name]==='function'),
    'T3_METHOD_ALTERNATIVE_ORIGINAL_OWNER_REQUIRED');
  let alternativeInFlight=false;
  async function alternativeAction(input,mode){
    check(alternativeEnabled&&!alternativeInFlight,'T3_METHOD_ALTERNATIVE_IN_PROGRESS_OR_UNAVAILABLE');
    alternativeInFlight=true;
    try{return await read(input,mode);}finally{alternativeInFlight=false;}
  }
  let personalDraftInFlight=false;
  async function personalDraft(input,mode){
    check(!personalDraftInFlight,'T3_METHOD_PERSONAL_DRAFT_IN_PROGRESS');
    personalDraftInFlight=true;
    try{return await read(input,mode);}finally{personalDraftInFlight=false;}
  }
  async function read(input,mode,selectedOnly=false){
    const savedAlternativeMode=mode==='alternative-reopen';
    const alternativeMode=mode==='alternative-create'||mode==='alternative-recover'||savedAlternativeMode;
    const programMode=mode==='program-input';
    check(!programMode||nativeProgramOnly,'T3_METHOD_PROGRAM_NATIVE_OWNER_REQUIRED');
    const methodOnly=mode==='overview'||mode==='compare-creation'||mode==='compare-origin'||alternativeMode;
    // Native-only selection from an existing signed Task, never from UI metadata.
    const selected=selectedOnly?currentWorkspace.get():null;
    if(selectedOnly)check(nativeCorporateOnly&&mode==='corporate-inputs'&&input&&
      Object.keys(input).length===1&&/^task:[A-Za-z0-9:-]{1,100}$/.test(input.taskId??'')&&
      typeof selected?.workspace_id==='string'&&selected.deleted_at==null,'T3_METHOD_STAGE_SELECTION_REQUIRED');
    // Snapshot selections before any original owner await. No caller port,
    // context, Result content, digest, permission or dispatch callback.
    check(selectedOnly||(savedAlternativeMode?(alternativeEnabled&&input&&Object.keys(input).sort().join(',')==='projectId,targetProjectId,workspaceId'
      &&typeof input.workspaceId==='string'&&/^[A-Za-z0-9_-]{1,63}$/u.test(input.projectId??'')
      &&typeof input.projectId==='string'&&typeof input.targetProjectId==='string'&&/^[A-Za-z0-9_-]{1,63}$/u.test(input.targetProjectId)
      &&input.projectId!==input.targetProjectId):(input&&typeof input.workspaceId==='string'&&typeof input.projectId==='string'
      &&(methodOnly||typeof input.stepId==='string')&&Array.isArray(input.expected?.workRefs)
      &&(!alternativeMode||alternativeEnabled)
      &&(!programMode||(input.sourceAsset&&input.program&&(input.resultSelections??[]).length===0
        &&input.personalResultSelections===undefined&&input.corporateResultSelections===undefined))
      &&(input.programResultSelections===undefined||(programMode&&Array.isArray(input.programResultSelections)
        &&input.programResultSelections.length<=32&&(!input.programResultSelections.length||originalProgramResultOwner!==null)))
      &&(input.fleetAssignments===undefined||(programMode&&Array.isArray(input.fleetAssignments)&&input.fleetAssignments.length<=32))
      &&(mode!=='alternative-recover'||(typeof input.targetProjectId==='string'
        &&/^[A-Za-z0-9_-]{1,63}$/u.test(input.targetProjectId)&&input.targetProjectId!==input.projectId))
      &&input.expected.workRefs.length>0&&input.expected.workRefs.length<=64
      &&(methodOnly||input.resultSelections==null||(Array.isArray(input.resultSelections)&&input.resultSelections.length<=64))
      &&(!['native-preview','native-recover'].includes(mode)||typeof input.predecessorStepId==='string')
      &&(mode!=='handoff'||input.includeMaterialEvidence===undefined||typeof input.includeMaterialEvidence==='boolean')
      &&(!['personal-draft','personal-draft-recover','personal-task-inspect','corporate-reference','corporate-reference-inspect'].includes(mode)||/^[a-f0-9]{64}$/.test(input.expectedCandidateDigest??''))
      &&(!['personal-task-inspect','personal-task-recover','corporate-reference-inspect','corporate-reference-recover','corporate-inputs'].includes(mode)||typeof input.taskId==='string')
      &&(!['corporate-reference-inspect','corporate-reference-recover','corporate-inputs'].includes(mode)||/^task:[A-Za-z0-9:-]{1,100}$/.test(input.taskId))
      &&(!['corporate-reference-recover','corporate-inputs'].includes(mode)||input.expectedCandidateDigest===undefined)
      &&(mode!=='corporate-inputs'||(nativeCorporateOnly&&(input.resultSelections??[]).length===0))
      &&(input.corporateResultSelections===undefined||(['handoff','corporate-reference','corporate-reference-inspect','corporate-reference-recover','corporate-inputs'].includes(mode)
        &&Array.isArray(input.corporateResultSelections)&&input.corporateResultSelections.length>0&&input.corporateResultSelections.length<=63
        &&(input.resultSelections??[]).length===0&&input.personalResultSelections===undefined
        &&(mode!=='handoff'||input.includeMaterialEvidence===true)))
      &&(mode!=='personal-task-recover'||(input.personalResultSelections===undefined&&(input.resultSelections??[]).length===0))
      &&(input.personalResultSelections===undefined||(['handoff','personal-draft','personal-draft-recover','personal-task-inspect'].includes(mode)
        &&Array.isArray(input.personalResultSelections)&&input.personalResultSelections.length<=63
        &&(input.resultSelections??[]).length===0)))),
      'T3_METHOD_STAGE_SELECTION_REQUIRED');
    const ref=value=>({family:value?.family,objectId:value?.objectId,recordId:value?.recordId,revision:value?.revision});
    const request=selectedOnly?{workspaceId:selected.workspace_id,taskId:input.taskId,resultSelections:[]}:savedAlternativeMode?
      canonicalClone({workspaceId:input.workspaceId,projectId:input.projectId,targetProjectId:input.targetProjectId}):canonicalClone({workspaceId:input.workspaceId,projectId:input.projectId,
      expected:{projectRef:ref(input.expected.projectRef),workRefs:input.expected.workRefs.map(ref)},
      ...(mode==='alternative-recover'?{targetProjectId:input.targetProjectId}:{}),
      ...(programMode?{sourceAsset:input.sourceAsset,program:input.program,
        ...(input.programResultSelections===undefined?{}:{programResultSelections:input.programResultSelections}),
        ...(input.fleetAssignments===undefined?{}:{fleetAssignments:input.fleetAssignments})}:{}),
      ...(methodOnly?{}:{stepId:input.stepId,
        resultSelections:(input.resultSelections??[]).map(row=>({stepId:row.stepId,reference:{
          workspace_id:row.reference?.workspace_id,object_id:row.reference?.object_id,
          schema_id:row.reference?.schema_id,revision:row.reference?.revision}}))}),
      ...(['native-preview','native-recover'].includes(mode)?{predecessorStepId:input.predecessorStepId}:{}),
      ...(mode==='handoff'&&input.includeMaterialEvidence===true?{includeMaterialEvidence:true}:{}),
      ...(['personal-draft','personal-draft-recover','personal-task-inspect','corporate-reference','corporate-reference-inspect'].includes(mode)?{expectedCandidateDigest:input.expectedCandidateDigest}:{}),
      ...(['personal-task-inspect','personal-task-recover','corporate-reference-inspect','corporate-reference-recover','corporate-inputs'].includes(mode)?{taskId:input.taskId}:{}),
      ...(input.personalResultSelections===undefined?{}:{personalResultSelections:input.personalResultSelections.map(row=>({
        stepId:row?.stepId,taskId:row?.taskId}))}),
      ...(input.corporateResultSelections===undefined?{}:{corporateResultSelections:input.corporateResultSelections.map(row=>({
        stepId:row?.stepId,acceptanceId:row?.acceptanceId,resultRevisionId:row?.resultRevisionId}))})});
    check(isHostActive()===true,'T3_HOST_DISPOSED');
    const workspaceSelection=selectedOnly?selected:currentWorkspace.get();
    check(workspaceSelection?.workspace_id===request.workspaceId&&workspaceSelection.deleted_at==null,'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
    let changed=false;
    const unsubscribe=currentWorkspace.subscribe(()=>{changed=true;});
    const active=()=>isHostActive()===true&&!changed&&currentWorkspace.get()===workspaceSelection;
    const live=()=>check(active(),'T3_METHOD_STAGE_WORKSPACE_CHANGED');
    try{
      live();
      const access=await accessForRead('t1.getObject');
      live();
      const context=canonicalClone(await access.currentContext());
      live();
      check(context?.workspace_id===request.workspaceId&&context.resource===request.workspaceId,
        'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
      const corporateMode=['corporate-reference','corporate-reference-inspect','corporate-reference-recover','corporate-inputs'].includes(mode);
      const corporateChain=request.corporateResultSelections!==undefined;
      if(corporateMode||corporateChain)check(context.kind==='CORP','T3_METHOD_CORPORATE_TASK_SCOPE_REQUIRED');
      if(programMode)check(context.kind==='PERSONAL','T3_METHOD_PROGRAM_PERSONAL_OWNER_REQUIRED');
      const personalChain=request.personalResultSelections!==undefined;
      const recoverTask=mode==='personal-task-recover';
      const inspectTask=mode==='personal-task-inspect'||recoverTask;
      const personalMode=personalChain||inspectTask||['personal-draft','personal-draft-recover'].includes(mode);
      if(personalChain&&mode==='personal-task-inspect')check(!request.personalResultSelections.some(row=>row.taskId===request.taskId),
        'T3_METHOD_STAGE_SELECTION_REQUIRED');
      if(personalMode)check(context.kind==='PERSONAL'&&personalComposer!==null,'T3_METHOD_PERSONAL_DRAFT_PERSONAL_OWNER_REQUIRED');
      const identity=canonicalStringify(context);
      const unchanged=async()=>{
        live();
        check(canonicalStringify(await access.currentContext())===identity,'T3_METHOD_STAGE_SIGNED_CONTEXT_CHANGED');
        live();
      };
      const signed=createSubjectKernelBinding({kernel,access,isHostActive:active});
      const guarded=async fn=>{await unchanged();const result=await fn();await unchanged();return result;};
      const owner={load:(kind,workspaceId,id)=>{
        check(workspaceId===request.workspaceId,'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
        return guarded(()=>sourceOwner.load(kind,workspaceId,id));
      },...((mode==='compare-creation'||mode==='compare-origin'||alternativeMode)&&typeof sourceOwner.historyThrough==='function'?{
        historyThrough:(kind,workspaceId,id,recordId,revision)=>{
          check(workspaceId===request.workspaceId,'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
          return guarded(()=>sourceOwner.historyThrough(kind,workspaceId,id,recordId,revision));
        },
      }:{}),...(alternativeMode?{
        history:(kind,workspaceId,id)=>{
          check(workspaceId===request.workspaceId,'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
          return guarded(()=>sourceOwner.history(kind,workspaceId,id));
        },
        ...(typeof sourceOwner.sourceIdentityExists==='function'?{
          sourceIdentityExists:(kind,workspaceId,id)=>{
            check(workspaceId===request.workspaceId,'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
            return guarded(()=>sourceOwner.sourceIdentityExists(kind,workspaceId,id));
          },
        }:{}),
        create:async(kind,input)=>{
          check(['project','work'].includes(kind)&&input?.workspaceId===request.workspaceId,
            'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
          // Re-observe the original D1 read before each original source
          // write. The adopted source owner must independently authorize
          // CREATE; the read grant and human confirmation are not a write grant.
          const current=await guarded(()=>signed.getWorkspace(request.workspaceId));
          check(current?.workspace_id===request.workspaceId&&current.deleted_at==null,'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
          return guarded(()=>sourceOwner.create(kind,input));
        },
      }:{})};
      const readObject=(workspaceId,id)=>{
        check(workspaceId===request.workspaceId,'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
        return guarded(()=>signed.getObject(workspaceId,id));
      };
      const readAccepted=reference=>{
        check(originalAgentResultOwner!==null,'T3_METHOD_STAGE_RESULT_OWNER_REQUIRED');
        check(reference.workspace_id===request.workspaceId,'T3_METHOD_STAGE_SIGNED_SCOPE_MISMATCH');
        return guarded(()=>originalAgentResultOwner.readAccepted(reference));
      };
      // Establish a current original D1 workspace read even for a stage
      // without material or Result references. The trusted source-owner
      // port remains independently responsible for its own permissions.
      check(kernel.hasOperation('t1.getWorkspace')===true,'T3_METHOD_STAGE_WORKSPACE_READ_REQUIRED');
      const workspace=await guarded(()=>signed.getWorkspace(request.workspaceId));
      check(workspace?.workspace_id===request.workspaceId&&workspace.deleted_at==null,'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
      // The original recipient (Admin) may read its accepted Result for
      // planning. Native execution is a DIFFERENT original access route:
      // no fallback to the administrator's data access when running a Task.
      const planningResult=selected=>{
        check(typeof corporateResultOwner?.readAccepted==='function','T3_METHOD_CORPORATE_RESULT_ORIGINAL_OWNER_REQUIRED');
        return guarded(()=>corporateResultOwner.readAccepted(selected,context));
      };
      if(corporateChain&&mode!=='corporate-inputs')check(typeof corporateResultOwner?.readAccepted==='function',
        'T3_METHOD_CORPORATE_RESULT_ORIGINAL_OWNER_REQUIRED');
      const args={...request,owner,readObject,readAccepted,subjectKind:context.kind,
        ...(corporateChain?{organizationId:context.organization_id,readCorporateAcceptedResult:planningResult}:{})};
      let report;
      if(mode==='overview')report=await readWorkspaceMethodInputOverview(args);
      else if(mode==='compare-creation')report=await compareWorkspaceMethodWithCreation(args);
      else if(mode==='compare-origin')report=await compareWorkspaceMethodWithOrigin(args);
      else if(savedAlternativeMode)report=await reopenOriginalSavedWorkspaceMethodAlternative({...args,
        confirm:value=>guarded(()=>confirmAlternative(value))});
      else if(alternativeMode)report=await runOriginalWorkspaceMethodAlternative({...args,
        confirm:value=>guarded(()=>confirmAlternative(value))});
      else if(mode==='handoff'&&!request.includeMaterialEvidence&&!personalChain)report=await previewWorkspaceMethodStageHandoff(args);
      else if(mode==='material-evidence'||mode==='handoff'||personalMode||corporateMode||programMode){
        // Resolve the ORIGINAL owner for each Asset operation, then fence
        // its complete signed context against the already selected method.
        // Each individual read still receives a fresh D1 authorization.
        const assetPort=async operation=>{
          check(kernel.hasOperation(operation)===true,'T3_METHOD_STAGE_ASSET_READ_REQUIRED');
          const original=await guarded(()=>accessForRead(operation));
          check(original&&typeof original.currentContext==='function','T3_METHOD_STAGE_SIGNED_OWNER_REQUIRED');
          const matches=async()=>check(canonicalStringify(await original.currentContext())===identity,
            'T3_METHOD_STAGE_SIGNED_CONTEXT_CHANGED');
          await guarded(matches);
          const binding=createSubjectKernelBinding({kernel,access:original,isHostActive:active});
          return fn=>guarded(async()=>{await matches();const value=await fn(binding);await matches();return value;});
        };
        const list=await assetPort('t1.listAssets'),get=await assetPort('t1.getAsset');
        const evidenceArgs={...args,listAssets:query=>list(binding=>binding.listAssets(query)),
          getAsset:(workspaceId,id)=>get(binding=>binding.getAsset(workspaceId,id))};
        if(programMode)report=await buildWorkspaceMethodProgramInput({...evidenceArgs,
          ...(originalProgramResultOwner===null?{}:{readVerifiedProgramResult:choice=>guarded(async()=>{
            const current=await signed.getWorkspace(request.workspaceId);
            check(current?.workspace_id===request.workspaceId&&current.deleted_at==null,'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
            return originalProgramResultOwner.readVerified(choice,context);
          })})});
        else if(corporateMode){
          if(mode==='corporate-reference')report=await buildWorkspaceMethodCorporateTaskReference(evidenceArgs);
          else{
            check(corporateTaskOwner!==null,'T3_METHOD_CORPORATE_TASK_ORIGINAL_OWNER_REQUIRED');
            const readReference=async()=>{
              const value=canonicalClone(await guarded(()=>corporateTaskOwner.readSignedTask(request.taskId,context)));
              const reference=value?.workflowReference;
              check(value?.found===true&&value.taskId===request.taskId&&/^[a-f0-9]{64}$/.test(value.taskRevisionId??'')
                &&/^[a-f0-9]{64}$/.test(value.packageSha256??'')&&typeof value.recipientId==='string'
                &&reference?.state==='SIGNED_WORKFLOW_REFERENCE_ONLY'&&reference.taskId===value.taskId
                &&reference.taskRevisionId===value.taskRevisionId&&reference.exactInputBindingProven===false
                &&reference.workCompleted===false&&reference.resultReuseProven===false&&reference.executionAuthorized===false,
                'T3_METHOD_CORPORATE_TASK_SIGNED_REFERENCE_REQUIRED');
              if(mode==='corporate-inputs')check(value.status==='SIGNED_TASK_CURRENT_SELECTED'&&
                value.organizationId===context.organization_id&&value.workspaceId===context.workspace_id
                &&value.recipientId===context.actor_id&&Number.isSafeInteger(value.originalContextEpoch)&&value.originalContextEpoch>0,
                'T3_METHOD_CORPORATE_TASK_EXECUTOR_MISMATCH');
              return {taskId:value.taskId,taskRevisionId:value.taskRevisionId,packageSha256:value.packageSha256,
                recipientId:value.recipientId,workflowInput:reference.workflowInput,
                ...(mode==='corporate-inputs'?{organizationId:value.organizationId,workspaceId:value.workspaceId,
                  originalContextEpoch:value.originalContextEpoch}:{})};
            };
            const first=await readReference();
            // A signed original Task may supply its own expected reference after restart.
            // Native selected-only reads reconstruct precisely its declared closure;
            // historical explicit selections continue to use the full method set.
            // Never derive authority or complete material content from carrier metadata.
            const recovering=mode==='corporate-reference-recover'||mode==='corporate-inputs';
            const w=first.workflowInput;
            const signedSelection=selectedOnly?{
              projectId:w?.projectId,stepId:w?.stepId,expected:{projectRef:w?.projectRef,
                workRefs:[w?.workRef,...(Array.isArray(w?.acceptedPredecessors)?w.acceptedPredecessors.map(row=>row?.acceptedResult?.workflowInput?.workRef):[])]},
              selectedClosureOnly:true}:null;
            const effectiveRequest=signedSelection?{...request,...signedSelection}:request;
            if(recovering)check(w?.schema==='IWXA_T3_WORKFLOW_INPUT_REFERENCE/1'&&w.workspaceId===request.workspaceId
              &&w.projectId===effectiveRequest.projectId&&w.stepId===effectiveRequest.stepId
              &&canonicalStringify(w.projectRef)===canonicalStringify(effectiveRequest.expected.projectRef)
              &&effectiveRequest.expected.workRefs.some(ref=>canonicalStringify(ref)===canonicalStringify(w.workRef))
              &&/^[a-f0-9]{64}$/.test(w.candidateDigest??''),
              'T3_METHOD_CORPORATE_TASK_REFERENCE_SCOPE_MISMATCH');
            const prepare=mode==='corporate-inputs'?buildWorkspaceMethodCorporateTaskInputs:buildWorkspaceMethodCorporateTaskReference;
            const preparedArgs=recovering?{...evidenceArgs,...(signedSelection??{}),expectedCandidateDigest:w.candidateDigest}:evidenceArgs;
            // New independent assignments carry only a flat, signed list
            // of the selected accepted Result references. Recover the
            // complete prerequisite closure without UI/manager lookup.
            const signedPredecessors=w.acceptedPredecessors;
            const sharedSnapshot=mode==='corporate-inputs'&&signedPredecessors!==undefined;
            if(signedPredecessors!==undefined){
              check(Array.isArray(signedPredecessors)&&signedPredecessors.length>0&&signedPredecessors.length<=63,
                'T3_METHOD_CORPORATE_TASK_REFERENCE_SCOPE_MISMATCH');
              const declared=signedPredecessors.map(row=>({
                stepId:row.stepId,acceptanceId:row.acceptedResult.acceptanceId,
                resultRevisionId:row.acceptedResult.resultRevisionId}));
              const byStep=new Map(signedPredecessors.map(row=>[row.stepId,row]));
              check(byStep.size===declared.length,'T3_METHOD_CORPORATE_TASK_REFERENCE_SCOPE_MISMATCH');
              if(request.corporateResultSelections!==undefined){
                const ordered=rows=>rows.slice().sort((a,b)=>a.stepId.localeCompare(b.stepId));
                check(canonicalStringify(ordered(declared))===canonicalStringify(ordered(request.corporateResultSelections)),
                  'T3_METHOD_CORPORATE_TASK_REFERENCE_SCOPE_MISMATCH');
              }
              preparedArgs.corporateResultSelections=declared;
              preparedArgs.organizationId=context.organization_id;
              if(sharedSnapshot){
                check(typeof corporateResultOwner?.readSharedResult==='function',
                  'T3_METHOD_CORPORATE_RESULT_ORIGINAL_OWNER_REQUIRED');
                preparedArgs.corporateResultObservation='SIGNED_ASSIGNMENT_SNAPSHOT';
                preparedArgs.readCorporateAcceptedResult=selected=>guarded(async()=>{
                  const row=byStep.get(selected.stepId),a=row?.acceptedResult;
                  check(a&&a.acceptanceId===selected.acceptanceId&&a.resultRevisionId===selected.resultRevisionId
                    &&a.organizationId===context.organization_id&&a.workspaceId===context.workspace_id,
                    'T3_METHOD_CORPORATE_TASK_REFERENCE_SCOPE_MISMATCH');
                  const sourceTask={organizationId:a.organizationId,workspaceId:a.workspaceId,executorId:a.executorId,
                    taskId:a.taskId,taskRevisionId:a.taskRevisionId,packageSha256:a.taskPackageSha256};
                  // This is the existing native company Workspace persistence
                  // owner, with the employee's own DATA. No Admin readback.
                  const seen=canonicalClone(await corporateResultOwner.readSharedResult({
                    sourceTask,artifactId:row.artifactId,artifactSha256:a.resultSha256},context,first));
                  const obj=seen?.originalObject,data=obj?.data;
                  check(seen?.state==='COMPANY_ORIGINAL_RESULT_OBSERVED'&&seen.originalKernelReadback===true
                    &&seen.corporateAcceptanceProven===false&&seen.sourceCurrentnessProven===false
                    &&seen.executionAuthorized===false&&seen.writeAuthorized===false&&seen.workCompleted===false
                    &&seen.organizationId===context.organization_id&&seen.workspaceId===context.workspace_id
                    &&seen.readerExecutorId===context.actor_id&&canonicalStringify(seen.sourceTask)===canonicalStringify(sourceTask)
                    &&seen.artifactId===row.artifactId&&seen.artifactSha256===a.resultSha256
                    &&obj.workspace_id===context.workspace_id&&obj.object_id===row.originalCompanyRecordId
                    &&obj.schema_id==='iwxa.t3.company-work-record'&&obj.revision===1&&obj.deleted!==true&&obj.deleted_at==null
                    &&data?.schema==='IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1'&&data.kind==='RESULT'
                    &&data.sourceKind==='ORIGINAL_AGENT_HUMAN_ACCEPTED'&&data.artifactId===row.artifactId
                    &&['organizationId','workspaceId','executorId','taskId','taskRevisionId'].every(k=>data[k]===sourceTask[k])
                    &&data.taskPackageSha256===sourceTask.packageSha256&&data.sha256===a.resultSha256
                    &&typeof data.text==='string'&&createHash('sha256').update(data.text,'utf8').digest('hex')===a.resultSha256,
                    'T3_METHOD_CORPORATE_SHARED_RESULT_READBACK_MISMATCH');
                  return Object.freeze({...a,artifactId:row.artifactId,originalCompanyRecordId:row.originalCompanyRecordId,
                    result:data.text,state:'ORIGINAL_SIGNED_WORKFLOW_PREDECESSOR_OBSERVED',originalRecipientReadback:false,
                    originalKernelReadback:true,readOnly:true,acceptanceState:'ACCEPTED',currentness:'ISSUER_ACCEPTANCE_AT_SIGNING',
                    sourceCurrentnessProven:false,executionAuthorized:false});
                });
              }else{
                check(typeof corporateResultOwner?.readAccepted==='function','T3_METHOD_CORPORATE_RESULT_ORIGINAL_OWNER_REQUIRED');
                preparedArgs.readCorporateAcceptedResult=planningResult;
              }
            }else if(mode==='corporate-inputs'&&corporateChain){
              // Historical signed v2 without the new declaration must not
              // borrow Admin planning authority. Its existing explicit
              // installed recipient input port remains separate.
              check(typeof corporateResultOwner?.readAcceptedForInputs==='function',
                'T3_METHOD_CORPORATE_RESULT_ORIGINAL_OWNER_REQUIRED');
              preparedArgs.readCorporateAcceptedResult=selected=>guarded(()=>corporateResultOwner.readAcceptedForInputs(selected,context,first));
            }
            const prepared=await prepare(preparedArgs);
            if(mode==='corporate-inputs'){
              // The original Task owner now performs the final selected
              // signed-carrier read AND independently verifies every byte.
              // Keep two owner observations, no additional full Asset read.
              check(canonicalStringify(first.workflowInput)===canonicalStringify(prepared.workflowInput),
                'T3_METHOD_CORPORATE_TASK_REFERENCE_MISMATCH');
              const attachmentDigest=createHash('sha256').update(canonicalStringify(prepared.attachments),'utf8').digest('hex');
              const verified=canonicalClone(await guarded(()=>corporateTaskOwner.verifyTextInputs({
                taskId:first.taskId,taskRevisionId:first.taskRevisionId,packageSha256:first.packageSha256,
                attachments:canonicalClone(prepared.attachments)},context)));
              check(verified?.taskId===first.taskId&&verified.taskRevisionId===first.taskRevisionId
                &&verified.packageSha256===first.packageSha256&&verified.originalContextEpoch===first.originalContextEpoch,
                'T3_METHOD_CORPORATE_TASK_REVISION_CHANGED');
              check(verified.state==='WORKFLOW_TEXT_INPUT_SNAPSHOT_MATCHED'
                &&verified.candidateDigest===first.workflowInput.candidateDigest&&verified.attachmentDigest===attachmentDigest
                &&verified.declaredSnapshotBytesVerified===true&&verified.sourceCurrentnessProven===false
                &&verified.allAssetsProven===false&&verified.disclosureAuthorized===false&&verified.executionAuthorized===false
                &&verified.exactInputBindingProven===false&&verified.workCompleted===false
                &&['materials','assets','attachments','attachmentBytes'].every(k=>verified.counts?.[k]===prepared.counts[k])
                &&verified.counts?.results===(prepared.counts.results??0),'T3_METHOD_CORPORATE_TASK_INPUT_VERIFICATION_FAILED');
              report=Object.freeze({...prepared,...first,declaredReferenceMatched:true,
                declaredSnapshotBytesVerified:true,attachmentDigest,
                ...(sharedSnapshot?{predecessorAcceptanceObservation:'ISSUER_ACCEPTANCE_AT_SIGNING',sourceCurrentnessProven:false}:{})});
            }else{
              const last=await readReference();
              check(canonicalStringify(first)===canonicalStringify(last),'T3_METHOD_CORPORATE_TASK_REVISION_CHANGED');
              check(canonicalStringify(last.workflowInput)===canonicalStringify(prepared.workflowInput),'T3_METHOD_CORPORATE_TASK_REFERENCE_MISMATCH');
              report=Object.freeze({state:'SIGNED_CORPORATE_TASK_CURRENT_REFERENCE_MATCHED',...last,
                ...(recovering?{recoveredFromOriginalTask:true}:{}),declaredReferenceMatched:true,exactInputBindingProven:false,allAssetsProven:false,workCompleted:false,
                executionAuthority:false,writeAuthorized:false,resultReuseProven:false});
            }
          }
        }else if(personalMode){
          const observer=(personalChain||recoverTask)?await createOriginalPersonalWorkflowTaskObserver({workspaceId:request.workspaceId,
            composer:personalComposer,taskOwner:personalTaskOwner,guarded}):null;
          const recovered=recoverTask?await recoverOriginalPersonalWorkflowTaskSelection({...request,observer}):null;
          const selectedArgs=recovered?{...evidenceArgs,personalResultSelections:recovered.personalResultSelections,
            expectedCandidateDigest:recovered.candidateDigest}:evidenceArgs;
          const chain=personalChain||!!recovered?.personalResultSelections.length;
          let resolvedSelections=null;
          const prepare=async()=>{
            const prepared=chain?await prepareWorkspaceMethodPersonalChain({...selectedArgs,
              ...(resolvedSelections?{personalResultSelections:resolvedSelections}:{}),
              resolvePersonalResultSelections:selections=>recoverOriginalPersonalWorkflowTaskSelections({
                workspaceId:request.workspaceId,projectId:request.projectId,expected:request.expected,observer,selections}),
              readVerifiedPersonalResult:observer.read,...(inspectTask?{targetTaskId:request.taskId}:{})}):
              {plan:await buildWorkspaceMethodPersonalTaskDraft(selectedArgs)};
            // Scope-local exact resolved choices only. On consent recheck
            // every actual Task and byte again; no repeated discovery and
            // no durable cache or implicit selection of a later result.
            if(chain)resolvedSelections=prepared.resolvedSelections;
            const current=await guarded(()=>signed.getWorkspace(request.workspaceId));
            check(current?.workspace_id===request.workspaceId&&current.deleted_at==null,'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
            if(observer)await observer.verifyCurrent();
            return observer?{...prepared,plan:Object.freeze({...prepared.plan,nativeBinding:observer.binding})}:prepared;
          };
          const build=async()=>(await prepare()).plan;
          const prepared=await prepare(),plan=prepared.plan;
          if(mode==='handoff')report=prepared.report;
          else if(inspectTask){
            check(personalTaskOwner!==null,'T3_METHOD_PERSONAL_TASK_ORIGINAL_OWNER_REQUIRED');
            report=chain?personalWorkflowTaskInspection(plan,prepared.targetAccepted):
              await inspectOriginalPersonalWorkflowTask({plan,taskId:request.taskId,composer:personalComposer,
                taskOwner:personalTaskOwner,guarded,refreshPlan:build});
            if(recovered)report=Object.freeze({...report,recoveredFromOriginalTask:true,
              canonicalWorkRef:recovered.canonicalWorkRef,personalResultSelections:recovered.personalResultSelections});
          }else report=await saveOriginalPersonalWorkflowDraft({plan,refreshPlan:build,composer:personalComposer,
            guarded,confirm:confirmPersonalDraft,recoverOnly:mode==='personal-draft-recover'});
        }else report=mode==='handoff'?await previewWorkspaceMethodStageHandoff(evidenceArgs):
          await inspectWorkspaceMethodMaterialEvidence(evidenceArgs);
      }
      else if(['native-preview','native-recover'].includes(mode)){
        check(nativeContinuation!==null,'T3_METHOD_STAGE_NATIVE_OWNER_REQUIRED');
        // Only the original installed D6 port supplied by trusted Host
        // composition can be used. No recipient/dispatch from UI.
        const port=Object.freeze({
          preview:reference=>guarded(()=>nativeContinuation.preview(reference,context)),
          recover:reference=>guarded(()=>nativeContinuation.recover(reference,context)),
        });
        report=await inspectWorkspaceMethodNativeContinuation({...args,nativeContinuation:port,
          recipientId:nativeRecipientId,recover:mode==='native-recover'});
      }else report=await inspectWorkspaceMethodAgentPredecessorResults(args);
      const finalWorkspace=await guarded(()=>signed.getWorkspace(request.workspaceId));
      check(finalWorkspace?.workspace_id===request.workspaceId&&finalWorkspace.deleted_at==null,'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
      await unchanged();
      return report;
    }finally{unsubscribe();}
  }
  if(nativeProgramOnly)return Object.freeze({readInputs:input=>read(input,'program-input')});
  if(nativeCorporateOnly)return Object.freeze({readInputs:input=>read(input,'corporate-inputs'),
    readSelectedInputs:input=>read(input,'corporate-inputs',true)});
  return Object.freeze({
    inspect:input=>read(input,'inspect'),
    overview:input=>read(input,'overview'),
    ...(typeof sourceOwner.historyThrough==='function'?{compareCreation:input=>read(input,'compare-creation'),
      compareOrigin:input=>read(input,'compare-origin')}:{}),
    ...(alternativeEnabled?{createAlternative:input=>alternativeAction(input,'alternative-create'),
      recoverAlternative:input=>alternativeAction(input,'alternative-recover'),
      reopenSavedAlternative:input=>alternativeAction(input,'alternative-reopen')}:{}),
    previewHandoff:input=>read(input,'handoff'),
    inspectMaterialEvidence:input=>read(input,'material-evidence'),
    prepareCorporateTaskReference:input=>read(input,'corporate-reference'),
    ...(corporateTaskOwner===null?{}:{inspectCorporateTaskReference:input=>read(input,'corporate-reference-inspect'),
      recoverCorporateTaskReference:input=>read(input,'corporate-reference-recover')}),
    ...(personalComposer===null?{}:{
      createPersonalDraft:input=>personalDraft(input,'personal-draft'),
      recoverPersonalDraft:input=>personalDraft(input,'personal-draft-recover'),
    }),
    ...(personalTaskOwner===null?{}:{inspectPersonalTask:input=>read(input,'personal-task-inspect'),
      recoverPersonalTask:input=>read(input,'personal-task-recover')}),
    previewContinuation:input=>read(input,'native-preview'),
    recoverContinuation:input=>read(input,'native-recover'),
  });
}

// Original signed reader, original protected Project/Work, original StageReader
// and existing Agent ports, bound to one selected Workspace and epoch.
// Retain one handle per selected native context. No authority is issued here.
export async function createTrustedWorkspaceMethodRoutePort({
  kernel,accessForRead,currentWorkspace,workspaceId,producerServiceId,
  currentEpoch,isHostActive,personalComposer=null,personalTaskOwner=null,
  confirmPersonalDraft=null,protectedProjectProcessActivationReceipt=null,
}={}){
  check(typeof currentEpoch==='function'&&typeof isHostActive==='function'&&
    typeof currentWorkspace?.get==='function'&&typeof accessForRead==='function',
    'T3_METHOD_ROUTE_OWNER_REQUIRED');
  const epoch=String(await currentEpoch());
  const active=()=>isHostActive()===true&&currentWorkspace.get()?.workspace_id===workspaceId&&
    currentWorkspace.get()?.deleted_at==null;
  const guard=async()=>{
    check(active()&&String(await currentEpoch())===epoch&&active(),'T3_METHOD_ROUTE_CONTEXT_CHANGED');
  };
  check(epoch.length>0&&epoch.length<=160&&epoch!=='undefined'&&epoch!=='null',
    'T3_METHOD_ROUTE_EPOCH_REQUIRED');
  await guard();
  const personal=personalComposer!==null&&personalTaskOwner!==null;
  const atlasMaterials=personal&&typeof personalTaskOwner.readAtlasCalculationMaterial==='function'&&
    kernel.sessionInfo.service_id==='iwxa.personal-agent.workspace'&&
    ['getWorkspace','getObject','listEventsSince','commitObjectGraph'].every(method=>
      typeof kernel[method]==='function'&&kernel.hasOperation('t1.'+method))
    ?createTrustedPersonalAtlasMaterialOwner({kernel,selectSignedAccess:accessForRead,
      workspaceId,isHostActive:active,personalComposer,personalTaskOwner,confirmPersonalDraft}):null;
  // Material objects are independent of protected revision history.
  // Never manufacture an empty methodology catalogue when it is unavailable.
  const history=kernel.hasOperation('t1.getObjectRevision')===true&&typeof kernel.getObjectRevision==='function';
  check(history||atlasMaterials!==null,'T3_PROTECTED_SOURCE_READER_HOST_REQUIRED');
  const sourceOwner=history?await createTrustedProtectedProjectProcessReadOwner({
    kernel,selectSignedAccess:method=>accessForRead('t1.'+method),
    workspaceId,producerServiceId,isHostActive:active,
  }):null;
  await guard();
  const reader=sourceOwner?createTrustedWorkspaceMethodStageReader({
    kernel,accessForRead,currentWorkspace,sourceOwner,
    personalComposer,personalTaskOwner,confirmPersonalDraft,isHostActive:active,
  }):null;
  const methods=reader?WORKFLOW_ROUTE_READER_METHODS.filter(name=>typeof reader[name]==='function'):[];
  // Only an immutable receipt supplied by the trusted native composition can
  // construct a writer. A browser request cannot switch this read-only route.
  let authoring=null;
  if(protectedProjectProcessActivationReceipt!==null){
    check(sourceOwner!==null,'T3_PROTECTED_SOURCE_READER_HOST_REQUIRED');
    const owner=await createTrustedProtectedProjectProcessWriteOwner({
      kernel,selectSignedAccess:method=>accessForRead('t1.'+method),
      workspaceId,producerServiceId,isHostActive:active,
      activationReceipt:protectedProjectProcessActivationReceipt,
    });
    const access=await accessForRead('t1.getObject');
    const context=canonicalStringify(await access.currentContext());
    const originalGuard=async()=>{
      await guard();
      check(canonicalStringify(await access.currentContext())===context,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      await guard();
    };
    const signed=createSubjectKernelBinding({kernel,access,isHostActive:active});
    await originalGuard();
    authoring=createWorkspaceMethodAuthoringPort({owner,workspaceId,contextEpoch:epoch,
      guard:originalGuard,readObject:(ws,id)=>signed.getObject(ws,id)});
  }
  async function request(verb,input={}){
    await guard();
    if(verb==='available'){
      check(Object.keys(input).length===0,'T3_METHOD_ROUTE_REQUEST_INVALID');
      return {available:true,methods,...(!sourceOwner?{methodCatalogAvailable:false,
        materialScope:{workspaceId,contextEpoch:epoch}}:{}),...(authoring?{authoring:WORKFLOW_ROUTE_AUTHORING_METHODS}:{}),
        ...(atlasMaterials?{atlasMaterials:WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS}:{}),
        ...(atlasMaterials?.listAcceptedTasks?{atlasTaskMaterials:WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS}:{}),
        ...(atlasMaterials?.listGraphExecutions?{atlasGraphMaterials:WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS}:{}),
        ...(atlasMaterials?.listSavedMaterials?{atlasSavedMaterials:WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS}:{}),
        ...(atlasMaterials?.createDraft?{atlasMaterialDrafts:WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS}:{})};
    }
    check(input&&typeof input==='object'&&!Array.isArray(input)&&input.workspaceId===workspaceId,
      'T3_METHOD_ROUTE_CONTEXT_CHANGED');
    let result;
    if(verb==='listMethods'){
      check(sourceOwner!==null,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      check(Object.keys(input).length===1,'T3_METHOD_ROUTE_REQUEST_INVALID');
      result={workspaceId,contextEpoch:epoch,methods:await sourceOwner.listProjectMethods()};
    }else if(verb==='selectMethod'){
      check(sourceOwner!==null,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      check(Object.keys(input).sort().join(',')==='contextEpoch,projectId,workspaceId'&&
        input.contextEpoch===epoch&&/^[A-Za-z0-9_-]{1,63}$/u.test(input.projectId??''),
        'T3_METHOD_ROUTE_REQUEST_INVALID');
      const observed=await readWorkspaceMethodFromSourceOwner({owner:sourceOwner,workspaceId,projectId:input.projectId});
      let tasks=[],taskCatalogUnavailable=false;
      if(personal&&typeof personalTaskOwner.listAcceptedTasks==='function'){
        const access=await accessForRead('t1.getObject');
        const context=await access?.currentContext();
        check(context?.kind==='PERSONAL'&&context.workspace_id===workspaceId,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
        const binding=await personalComposer.currentBinding();
        check(binding?.subjectKind==='PERSONAL'&&binding.sourceWorkspaceId===workspaceId,
          'T3_METHOD_ROUTE_CONTEXT_CHANGED');
        // Task links are optional; their transport must not hide a method
        // already read from its signed source. Context or invalid data still
        // fail closed, and no Task reference survives an unavailable lookup.
        try{
          tasks=await personalTaskOwner.listAcceptedTasks(binding);
        }catch(error){
          if(error?.code!=='T3_AGENT_PERSONAL_WORKFLOW_CORE_UNAVAILABLE'&&error?.name!=='AbortError')throw error;
          taskCatalogUnavailable=true;
        }
        check(JSON.stringify(await personalComposer.currentBinding())===JSON.stringify(binding)&&
          Array.isArray(tasks)&&tasks.length<=200&&new Set(tasks.map(row=>row.taskId)).size===tasks.length&&
          tasks.every(row=>/^TASK-[A-Za-z0-9_-]{1,80}$/.test(row?.taskId??'')&&
            typeof row.title==='string'&&row.title.trim()&&row.title.length<=240),
          'T3_METHOD_ROUTE_TASK_CATALOG_INVALID');
      }
      result={workspaceId,projectId:input.projectId,contextEpoch:epoch,
        expected:{projectRef:observed.projectRef,workRefs:observed.workRefs},
        stages:observed.draft.steps.map(row=>({stepId:row.id,name:row.name,actor:row.actor})),
        personal,tasks,...(taskCatalogUnavailable?{taskCatalogUnavailable:true}:{})};
    }else if(WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS.includes(verb)){
      check(typeof atlasMaterials?.listGraphExecutions==='function'&&input.contextEpoch===epoch,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      const {workspaceId:ws,contextEpoch,...selection}=structuredClone(input);
      check(ws===workspaceId,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      result=await atlasMaterials[verb==='listAtlasMaterialGraphs'?'listGraphExecutions':'listGraphMaterials'](selection);
    }else if(WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS.includes(verb)){
      check(typeof atlasMaterials?.listAcceptedTasks==='function'&&input.contextEpoch===epoch,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      const {workspaceId:ws,contextEpoch,...selection}=structuredClone(input);
      check(ws===workspaceId,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      result=await atlasMaterials[verb==='listAtlasMaterialTasks'?'listAcceptedTasks':'listAcceptedMaterials'](selection);
    }else if(WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS.includes(verb)){
      check(typeof atlasMaterials?.listSavedMaterials==='function'&&input.contextEpoch===epoch,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      const {workspaceId:ws,contextEpoch,...selection}=structuredClone(input);
      check(ws===workspaceId,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      result=await atlasMaterials.listSavedMaterials(selection);
    }else if(WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS.includes(verb)){
      check(typeof atlasMaterials?.createDraft==='function'&&input.contextEpoch===epoch,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      const {workspaceId:ws,contextEpoch,...selection}=structuredClone(input);
      check(ws===workspaceId,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      result=await atlasMaterials[verb==='createAtlasMaterialDraft'?'createDraft':'recoverDraft'](selection);
    }else if(WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS.includes(verb)){
      check(atlasMaterials!==null&&input.contextEpoch===epoch,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      const {workspaceId:ws,contextEpoch,...selection}=structuredClone(input);
      check(ws===workspaceId,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      result=await atlasMaterials[verb==='previewAtlasMaterial'?'preview':
        verb==='saveAtlasMaterial'?'save':'recover'](selection);
    }else if(WORKFLOW_ROUTE_AUTHORING_METHODS.includes(verb)){
      check(authoring!==null,'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      result=await authoring.request(verb,input);
    }else{
      check(methods.includes(verb),'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE');
      result=await reader[verb](input);
    }
    await guard();
    return result;
  }
  return Object.freeze({request});
}

// Native composition of the existing PERSONAL Workflow route. The selected
// Workspace comes from the original signed access owner and an original
// getWorkspace readback, not a UI id, WorkArea guess or second data store.
// This is invoked AFTER the original Kernel relay is attached.
export async function mountTrustedNativePersonalWorkflow({
  kernel,accessForRead,currentEpoch,subscribeInvalidation,isHostActive,
  personalComposer=null,personalTaskOwner=null,confirmPersonalDraft=null,
  protectedProjectProcessActivationReceipt=null,
}={}){
  check(typeof accessForRead==='function'&&typeof currentEpoch==='function'&&
    typeof subscribeInvalidation==='function'&&typeof isHostActive==='function'&&
    typeof kernel?.sessionInfo?.service_id==='string'&&kernel.sessionInfo.service_id.length>0,
    'T3_METHOD_ROUTE_OWNER_REQUIRED');
  let mounted=true,stop=()=>{};
  const listeners=new Set();
  const active=()=>mounted&&isHostActive()===true;
  const dispose=()=>{
    if(!mounted)return;
    mounted=false;
    for(const listener of [...listeners]){try{listener();}catch{}}
    listeners.clear();
    stop();
  };
  const unsubscribe=subscribeInvalidation(dispose);
  check(typeof unsubscribe==='function','T3_METHOD_ROUTE_OWNER_REQUIRED');
  if(!mounted)unsubscribe();else stop=unsubscribe;
  try{
    const epoch=String(await currentEpoch());
    const guard=async()=>check(active()&&String(await currentEpoch())===epoch&&active(),
      'T3_METHOD_ROUTE_CONTEXT_CHANGED');
    await guard();
    const scope=context=>{
      check(context?.kind==='PERSONAL'&&context.organization_id===null&&
        typeof context.workspace_id==='string'&&context.workspace_id.length>0&&
        context.resource===context.workspace_id&&typeof context.actor_id==='string'&&
        context.actor_id.length>0&&typeof context.principal_id==='string'&&context.principal_id.length>0,
        'T3_METHOD_ROUTE_PERSONAL_SCOPE_REQUIRED');
      return JSON.stringify([context.kind,context.context_id,context.actor_id,context.principal_id,
        context.realm_id,context.workspace_id,context.organization_id,context.scope_revision]);
    };
    const workspaceAccess=await accessForRead('t1.getWorkspace');
    check(workspaceAccess&&typeof workspaceAccess.currentContext==='function',
      'T3_METHOD_ROUTE_OWNER_UNAVAILABLE');
    const context=await workspaceAccess.currentContext(),identity=scope(context);
    const workspaceId=context.workspace_id;
    const selectedAccess=async operation=>{
      await guard();
      const access=await accessForRead(operation);
      check(access&&typeof access.currentContext==='function','T3_METHOD_ROUTE_OWNER_UNAVAILABLE');
      check(scope(await access.currentContext())===identity,'T3_METHOD_ROUTE_CONTEXT_CHANGED');
      await guard();
      return access;
    };
    const signed=createSubjectKernelBinding({kernel,access:await selectedAccess('t1.getWorkspace'),
      isHostActive:active});
    const workspace=await signed.getWorkspace(workspaceId);
    await guard();
    check(workspace?.workspace_id===workspaceId&&workspace.deleted_at==null,
      'T3_METHOD_STAGE_WORKSPACE_REQUIRED');
    // One immutable readback for this native selection lifetime. The original
    // epoch/invalidation is authoritative; no persistent catalogue or cache.
    const selectedWorkspace=Object.freeze(workspace);
    const currentWorkspace=Object.freeze({
      get:()=>active()?selectedWorkspace:null,
      subscribe:listener=>{
        check(active()&&typeof listener==='function','T3_METHOD_ROUTE_CONTEXT_CHANGED');
        listeners.add(listener);return ()=>listeners.delete(listener);
      },
    });
    const route=await createTrustedWorkspaceMethodRoutePort({
      kernel,accessForRead:selectedAccess,currentWorkspace,workspaceId,
      producerServiceId:kernel.sessionInfo.service_id,currentEpoch,isHostActive:active,
      personalComposer,personalTaskOwner,confirmPersonalDraft,protectedProjectProcessActivationReceipt,
    });
    await guard();
    return Object.freeze({request:route.request,dispose});
  }catch(error){dispose();throw error;}
}
