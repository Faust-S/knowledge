// Corporate Task/Document/Draft/Result/History material is an ORIGINAL T2
// Object/Event in the company's signed Workspace, never an Agent WorkArea
// authority. No Store, IAM, Task Engine, signer, Exchange or new Result here.
// The installed native owner provides the ORIGINAL signed Task and reads the
// unmodified company artifact from its own installed Core; the web UI cannot
// supply content, an Access port, Kernel or a recipient.
import {createHash} from 'node:crypto';
import {createSubjectKernelBinding} from './subject-access-binding.mjs';
import {companyWorkRecordKeyParts,companyWorkEventPayload,readOriginalCompanyTaskRecords,readOriginalCompanyTaskMaterialSelection} from './company-workspace-readback.mjs';

export const ORIGINAL_COMPANY_RECORD_SCHEMA='iwxa.t3.company-work-record';
const RECORD_SCHEMA='IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1';
const KINDS=new Set(['TASK','DRAFT','DOCUMENT','RESULT','HISTORY']);
const ID=/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/;
const SHA=/^[a-f0-9]{64}$/;
const id=s=>typeof s==='string'&&ID.test(s);
const hex=s=>typeof s==='string'&&SHA.test(s);
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const fail=code=>{throw Object.assign(Error(code),{code});};
const requireThat=(ok,code)=>{if(!ok)fail(code);};
const readOnlyAbsent=error=>error?.code==='OBJECT_NOT_FOUND';
const workspaceAbsent=error=>error?.code==='WORKSPACE_NOT_FOUND';
function scope(task){
  requireThat(task&&typeof task==='object'&&!Array.isArray(task)&&
    ['organizationId','workspaceId','executorId','taskId'].every(k=>id(task[k]))&&
    hex(task.taskRevisionId)&&hex(task.packageSha256),
    'T3_COMPANY_ORIGINAL_SIGNED_TASK_REQUIRED');
  return Object.freeze(Object.fromEntries(
    ['organizationId','workspaceId','executorId','taskId',
      'taskRevisionId','packageSha256'].map(k=>[k,task[k]])));
}
const eq=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
function freezeSource(source,task,kind,artifactId){
  requireThat(source&&typeof source==='object'&&!Array.isArray(source)&&
    Object.keys(source).sort().join(',')===
      ['kind','artifactId','operationId','organizationId','workspaceId',
        'executorId','taskId','taskRevisionId','taskPackageSha256',
        'mimeType','text','sha256','sourceKind'].sort().join(',')&&
    source.kind===kind&&source.artifactId===artifactId&&
    eq(source,{organizationId:task.organizationId,workspaceId:task.workspaceId,
      executorId:task.executorId,taskId:task.taskId,
      taskRevisionId:task.taskRevisionId,
      taskPackageSha256:task.packageSha256},
      ['organizationId','workspaceId','executorId','taskId','taskRevisionId',
        'taskPackageSha256'])&&
    id(source.operationId)&&typeof source.text==='string'&&
    source.text.length>0&&source.text.length<=2000000&&
    hex(source.sha256)&&digest(source.text)===source.sha256&&
    typeof source.mimeType==='string'&&
    /^(?:text\/plain|text\/markdown|application\/json)$/.test(source.mimeType)&&
    (kind==='RESULT'
      ?source.sourceKind==='ORIGINAL_AGENT_HUMAN_ACCEPTED'
      :source.sourceKind==='ORIGINAL_COMPANY_WORKAREA'||
       kind==='TASK'&&source.sourceKind==='ORIGINAL_SIGNED_TASK'),
    'T3_COMPANY_TRUSTED_ARTIFACT_REQUIRED');
  return Object.freeze({...source});
}
function locator(task,kind,artifactId){
  requireThat(KINDS.has(kind)&&id(artifactId),
    'T3_COMPANY_ARTIFACT_ID_INVALID');
  const token=digest(JSON.stringify(companyWorkRecordKeyParts({...task,kind,artifactId})));
  return Object.freeze({
    workspace_id:task.workspaceId,
    object_id:'company:work:'+token,
    idempotency_key:token,
  });
}
function eventFor(data,locator){
  return {event_type:'iwxa.company.work-record.committed',
    payload:companyWorkEventPayload(data,locator.object_id)};
}
function prepared(task,source,where){
  const data={schema:RECORD_SCHEMA,...source};
  const event=eventFor(data,where);
  return {workspace_id:where.workspace_id,
    idempotency_key:where.idempotency_key,
    object:{object_id:where.object_id,schema_id:ORIGINAL_COMPANY_RECORD_SCHEMA,
      schema_version:'1.0.0',base_revision:0,data},
    relation_puts:[],relation_deletes:[],event};
}
// Original company Result provenance is observed from its existing Object
// and Event. Both the employee and recipient paths use these same readers.
async function fencedCompanyReadBinding({kernel,access,target,isHostActive}){
  const active=()=>requireThat(isHostActive()===true,'T3_COMPANY_ORIGINAL_HOST_NOT_ATTACHED');
  active();
  requireThat(access&&typeof access.currentContext==='function',
    'T3_COMPANY_SIGNED_JIT_REQUIRED');
  const fields=['kind','context_id','actor_id','principal_id','role_id',
    'grant_id','realm_id','audience','resource','purpose','workspace_id',
    'organization_id','scope_revision'];
  const identity=ctx=>JSON.stringify(fields.map(k=>ctx?.[k]));
  const scopeCheck=ctx=>requireThat(ctx?.kind==='CORP'&&ctx.organization_id===target.organizationId&&
    ctx.principal_id===target.organizationId&&ctx.actor_id===target.executorId&&
    ctx.workspace_id===target.workspaceId&&ctx.resource===target.workspaceId&&
    ctx.purpose==='workspace.read','T3_COMPANY_SHARED_READER_SCOPE_REQUIRED');
  const selected=await access.currentContext();scopeCheck(selected);
  const captured=identity(selected);
  const currentContext=async()=>{
    active();const ctx=await access.currentContext();active();scopeCheck(ctx);
    requireThat(identity(ctx)===captured,'T3_COMPANY_SHARED_READER_CONTEXT_CHANGED');
    return ctx;
  };
  // One original employee read owner and one selected D1 scope across
  // the whole Object/Event observation, including the final readback.
  const bound={
    currentContext,
    actionFor:async operation=>{
      const action=await access.actionFor(operation);
      requireThat(action==='workspace.read','T3_COMPANY_SHARED_READER_DATA_REQUIRED');
      return action;
    },
    operationDigest:input=>access.operationDigest(input),
    authorize:request=>access.authorize(request),
    verifyDecisionBinding:(request,decision)=>access.verifyDecisionBinding(request,decision),
  };
  return {binding:createSubjectKernelBinding({kernel,access:bound,isHostActive}),currentContext};
}

async function observeCompanyWorkspace(task,reader){
  let ws=null;
  try{ws=await reader.getWorkspace(task.workspaceId);}
  catch(error){if(!workspaceAbsent(error))throw error;}
  if(ws!==null&&ws!==undefined){
    requireThat(ws.workspace_id===task.workspaceId&&ws.deleted_at==null,
      'T3_COMPANY_ORIGINAL_WORKSPACE_NOT_READY');
    return ws;
  }
  return null; // Original T2 says missing, never a permission denial
}

async function observeCompanyRecord(task,kind,artifactId,reader,assertCurrent){
  const where=locator(task,kind,artifactId);
  await assertCurrent();
  const ws=await observeCompanyWorkspace(task,reader);
  if(ws===null)return {where,record:null,workspaceMissing:true};
  let read;
  try{read=await reader.getObject(where.workspace_id,where.object_id);}
  catch(error){
    if(readOnlyAbsent(error))return {where,record:null};
    throw error;
  }
  if(read==null)return {where,record:null};
  const record=read.object;
  requireThat(record?.workspace_id===where.workspace_id&&
    record.object_id===where.object_id&&
    record.schema_id===ORIGINAL_COMPANY_RECORD_SCHEMA&&
    record.schema_version==='1.0.0'&&
    record.revision===1&&record.deleted!==true&&record.deleted_at==null,
    'T3_COMPANY_ORIGINAL_OBJECT_READBACK_CHANGED');
  const data=record.data;
  requireThat(data?.schema===RECORD_SCHEMA&&
    data.kind===kind&&data.artifactId===artifactId&&
    data.organizationId===task.organizationId&&
    data.workspaceId===task.workspaceId&&
    data.executorId===task.executorId&&
    data.taskId===task.taskId&&
    data.taskRevisionId===task.taskRevisionId&&
    data.taskPackageSha256===task.packageSha256&&
    typeof data.text==='string'&&data.text.length>0&&
    data.text.length<=2000000&&
    hex(data.sha256)&&digest(data.text)===data.sha256,
    'T3_COMPANY_ORIGINAL_CONTENT_READBACK_CHANGED');
  const events=await reader.listEventsSince(where.workspace_id);
  const expected=eventFor(data,where).payload;
  const matches=events.filter(e=>
    e.workspace_id===where.workspace_id&&
    e.object_id===where.object_id&&
    e.revision===1&&e.idempotency_key===where.idempotency_key&&
    e.event_type==='iwxa.company.work-record.committed'&&
    eq(e.payload,expected,Object.keys(expected))&&
    Object.keys(e.payload??{}).length===Object.keys(expected).length);
  requireThat(matches.length===1,
    'T3_COMPANY_ORIGINAL_EVENT_READBACK_CHANGED');
  await assertCurrent();
  return {where,record};
}

// Native recipient-side readback, NOT a new ACCEPT operation or Store.
// The trusted original recipient supplies its own current ledger observation;
// the original signed Workspace DATA must independently read the same bytes.
export function createTrustedCompanyAcceptedWorkflowResultReader({
  kernel,selectSignedAccess,readOriginalAcceptedResult,isHostActive,
}={}){
  requireThat(kernel?.sessionInfo?.contract_version==='1.3.0'&&
    typeof kernel.hasOperation==='function'&&
    ['t1.getWorkspace','t1.getObject','t1.listEventsSince'].every(op=>kernel.hasOperation(op))&&
    typeof selectSignedAccess==='function'&&typeof readOriginalAcceptedResult==='function'&&
    typeof isHostActive==='function','T3_COMPANY_ACCEPTED_WORKFLOW_OWNER_REQUIRED');
  async function readAccepted({acceptanceId,resultRevisionId}={}){
    requireThat(hex(acceptanceId)&&hex(resultRevisionId),'T3_COMPANY_ACCEPTED_WORKFLOW_SELECTION_REQUIRED');
    requireThat(isHostActive()===true,'T3_COMPANY_ORIGINAL_HOST_NOT_ATTACHED');
    const access=selectSignedAccess('getObject');
    requireThat(access&&typeof access.currentContext==='function','T3_COMPANY_SIGNED_JIT_REQUIRED');
    const context=await access.currentContext();
    const target={organizationId:context?.organization_id,workspaceId:context?.workspace_id,executorId:context?.actor_id};
    const shared=await fencedCompanyReadBinding({kernel,access,target,isHostActive});
    const selection=Object.freeze({acceptanceId,resultRevisionId});
    const observe=async()=>{
      await shared.currentContext();
      const row=structuredClone(await readOriginalAcceptedResult(selection));
      await shared.currentContext();
      requireThat(row?.state==='ORIGINAL_CORPORATE_ACCEPTED_WORKFLOW_RESULT'&&
        row.originalRecipientReadback===true&&row.readOnly===true&&row.acceptanceState==='ACCEPTED'&&
        row.currentness==='CURRENT_BOUNDED'&&row.executionAuthorized===false&&row.workCompleted===false&&
        row.acceptanceId===acceptanceId&&row.resultRevisionId===resultRevisionId&&
        row.organizationId===target.organizationId&&row.workspaceId===target.workspaceId&&
        hex(row.packageSha256)&&hex(row.resultSha256)&&typeof row.result==='string'&&
        digest(row.result)===row.resultSha256&&
        row.workflowInput?.schema==='IWXA_T3_WORKFLOW_INPUT_REFERENCE/1'&&
        row.workflowInput.workspaceId===target.workspaceId&&
        typeof row.workflowInput.projectId==='string'&&typeof row.workflowInput.stepId==='string'&&
        hex(row.workflowInput.candidateDigest),'T3_COMPANY_ACCEPTED_WORKFLOW_SOURCE_CHANGED');
      return row;
    };
    const first=await observe();
    const source=scope({...first,packageSha256:first.taskPackageSha256});
    const artifactId=acceptedCompanyArtifactId(first);
    const seen=await observeCompanyRecord(source,'RESULT',artifactId,shared.binding,shared.currentContext);
    requireThat(seen.record!==null,'T3_COMPANY_SHARED_RESULT_NOT_FOUND');
    const {schema,...data}=seen.record.data;
    const content=freezeSource(data,source,'RESULT',artifactId);
    requireThat(content.sha256===first.resultSha256&&content.text===first.result,
      'T3_COMPANY_ACCEPTED_RESULT_CONTENT_CHANGED');
    const last=await observe();
    requireThat(JSON.stringify(last)===JSON.stringify(first),'T3_COMPANY_ACCEPTED_WORKFLOW_SOURCE_CHANGED');
    return Object.freeze({...last,artifactId,originalCompanyRecordId:seen.record.object_id,
      originalKernelReadback:true,executionAuthorized:false,workCompleted:false});
  }
  return Object.freeze({readAccepted});
}

// Initiative manager work has no incoming signed assignment. Store its
// already Human-accepted original Agent Result as one immutable business
// document and Event in the SAME signed Workspace. It is not a Task carrier,
// employee acceptance, separate Apply, or a second store.
export {ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA} from './management-analysis-record.mjs';
import {ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA,MANAGEMENT_RECORD,MANAGEMENT_EVENT,acceptedCompanyArtifactId,validManagementSources,managementKeyParts,parseManagementDocument,managementEvent} from './management-analysis-record.mjs';
const managementScopeKeys=['organizationId','workspaceId','personId','contextEpoch'];
const analysisKeys=[...managementScopeKeys,'submissionId','agentTaskId','objectiveSha256','resultId','sources','contentSha256'];
function managementSelection(input){
  requireThat(input&&typeof input==='object'&&!Array.isArray(input)&&
    Object.keys(input).length===analysisKeys.length&&analysisKeys.every(k=>Object.hasOwn(input,k))&&
    managementScopeKeys.slice(0,3).every(k=>id(input[k]))&&Number.isSafeInteger(input.contextEpoch)&&input.contextEpoch>=0&&
    typeof input.submissionId==='string'&&/^[a-f0-9]{32}$/.test(input.submissionId)&&
    input.agentTaskId==='TASK-CHAT-'+digest(input.submissionId).slice(0,24)&&
    hex(input.objectiveSha256)&&id(input.resultId)&&/^RES-[A-Za-z0-9_-]+$/.test(input.resultId)&&
    hex(input.contentSha256)&&validManagementSources(input.sources),
    'T3_MANAGEMENT_ANALYSIS_PUBLICATION_SELECTION_INVALID');
  return Object.freeze({...input,sources:Object.freeze(input.sources.map(r=>Object.freeze({...r})))});
}
function managementLocator(selection){
  const token=digest(JSON.stringify(managementKeyParts(selection)));
  return {workspace_id:selection.workspaceId,object_id:'company:analysis:'+token,idempotency_key:token};
}
function managementDocument(text,selection){
  requireThat(typeof text==='string'&&digest(text)===selection.contentSha256,'T3_MANAGEMENT_ANALYSIS_PUBLICATION_CONTENT_CHANGED');
  const doc=parseManagementDocument(text,selection);
  requireThat(digest(doc.objective)===selection.objectiveSha256,'T3_MANAGEMENT_ANALYSIS_PUBLICATION_ACCEPTED_RESULT_REQUIRED');
  return doc;
}
function managementData(selection,text){
  const doc=managementDocument(text,selection);
  return {schema:MANAGEMENT_RECORD,organizationId:selection.organizationId,workspaceId:selection.workspaceId,
    personId:selection.personId,submissionId:selection.submissionId,agentTaskId:selection.agentTaskId,
    objectiveSha256:selection.objectiveSha256,resultId:selection.resultId,
    contentSha256:selection.contentSha256,sourceCount:selection.sources.length,
    title:doc.objective,mimeType:'application/json',text};
}
export function createTrustedOriginalCompanyWorkspacePersistence({
  kernel,selectSignedAccess,readOriginalSignedTask,
  readInstalledCompanyArtifact,isHostActive,
  readOriginalManagementHolder=null,readInstalledManagementAnalysis=null,
}={}){
  requireThat(kernel?.sessionInfo?.contract_version==='1.3.0'&&
    typeof kernel.hasOperation==='function'&&
    ['t1.getWorkspace','t1.getObject','t1.listEventsSince',
      't1.commitObjectGraph'].every(op=>kernel.hasOperation(op))&&
    typeof selectSignedAccess==='function'&&
    typeof readOriginalSignedTask==='function'&&
    typeof readInstalledCompanyArtifact==='function'&&
    typeof isHostActive==='function',
    'T3_COMPANY_ORIGINAL_T2_SIGNED_HOST_REQUIRED');
  let inFlight=false,unknown=false;
  const active=()=>requireThat(isHostActive()===true,
    'T3_COMPANY_ORIGINAL_HOST_NOT_ATTACHED');
  const current=async()=>{
    active();
    const task=scope(await readOriginalSignedTask());
    active();
    return task;
  };
  const signed=(op,{onCommitObjectGraphDispatch=null}={})=>{
    active();
    const access=selectSignedAccess(op);
    requireThat(access&&typeof access.currentContext==='function',
      'T3_COMPANY_SIGNED_JIT_REQUIRED');
    return createSubjectKernelBinding({kernel,access,isHostActive,
      onCommitObjectGraphDispatch});
  };
  const sharedReadBinding=target=>fencedCompanyReadBinding({kernel,access:selectSignedAccess('getObject'),target,isHostActive});
  const unchanged=async original=>{
    const recent=await current();
    requireThat(eq(recent,original,Object.keys(original)),
      'T3_COMPANY_SIGNED_TASK_CHANGED');
  };
  const observedWorkspace=(task,shared=null)=>observeCompanyWorkspace(task,shared??signed('getWorkspace'));
  async function ensureCompanyWorkspace(task){
    await unchanged(task);
    requireThat(kernel.hasOperation('t1.createWorkspace'),
      'T3_COMPANY_ORIGINAL_CREATE_OPERATION_UNAVAILABLE');
    // A signed company key may include the independent original
    // workspace.create ACTION. Its absence never authorizes fallback
    // creation or a new Store. A lost ACK is checked by original readback.
    const create=signed('createWorkspace');
    let createError=null;
    try{
      await create.createWorkspace({
        workspace_id:task.workspaceId,profile:'generic',
      });
    }catch(error){createError=error;}
    const observed=await observedWorkspace(task);
    if(observed?.workspace_id===task.workspaceId&&observed.profile==='generic'){
      await unchanged(task);
      return;
    }
    if(createError?.outcome==='DENIED')throw createError;
    unknown=true; // No second create after an ambiguous original write
    if(createError)throw createError;
    fail('T3_COMPANY_ORIGINAL_CREATE_READBACK_MISSING');
  }
  function recorded(task,kind,artifactId,readerTask=null,shared=null){
    const reader=shared??{
      getWorkspace:ws=>signed('getWorkspace').getWorkspace(ws),
      getObject:(ws,objectId)=>signed('getObject').getObject(ws,objectId),
      listEventsSince:ws=>signed('listEventsSince').listEventsSince(ws),
    };
    return observeCompanyRecord(task,kind,artifactId,reader,()=>unchanged(readerTask??task));
  }
  async function read(kind,artifactId){
    const task=await current(),seen=await recorded(task,kind,artifactId);
    return Object.freeze({state:seen.record?'COMPANY_ORIGINAL_COMMITTED':'NOT_FOUND',
      workspaceId:task.workspaceId,organizationId:task.organizationId,
      artifactId,kind,originalKernelReadback:seen.record!==null,
      ...(seen.record?{originalObject:structuredClone(seen.record)}:{})});
  }
  // Read the exact existing Result record written by a different original
  // employee Task in this SAME Workspace. The caller supplies a reference,
  // not content or authority. No Admin call, copy, selection export or new
  // Result. This is native-only original Object/Event evidence, NOT proof
  // of corporate acceptance, current Work, or permission to dispatch it.
  async function readSharedResult({sourceTask,artifactId,artifactSha256}={}){
    const target=await current(),source=scope(sourceTask);
    requireThat(source.organizationId===target.organizationId&&
      source.workspaceId===target.workspaceId&&id(artifactId)&&hex(artifactSha256),
      'T3_COMPANY_SHARED_RESULT_SCOPE_REQUIRED');
    const shared=await sharedReadBinding(target);
    const seen=await recorded(source,'RESULT',artifactId,target,shared.binding);
    await unchanged(target);
    await shared.currentContext();
    requireThat(seen.record!==null,'T3_COMPANY_SHARED_RESULT_NOT_FOUND');
    const {schema,...data}=seen.record.data;
    const content=freezeSource(data,source,'RESULT',artifactId);
    requireThat(content.sha256===artifactSha256,
      'T3_COMPANY_SHARED_RESULT_CONTENT_CHANGED');
    return Object.freeze({state:'COMPANY_ORIGINAL_RESULT_OBSERVED',
      workspaceId:target.workspaceId,organizationId:target.organizationId,
      readerExecutorId:target.executorId,artifactId,artifactSha256,
      sourceTask:source,originalObject:structuredClone(seen.record),
      originalKernelReadback:true,corporateAcceptanceProven:false,
      sourceCurrentnessProven:false,workCompleted:false,resultReuseProven:false,
      executionAuthorized:false,writeAuthorized:false});
  }
  // Native-only, read-only selection for the existing signed Result export.
  // Match the complete accepted Core artifact AGAIN against the original
  // Object/Event and selected signed Task before the sender may sign it.
  async function readAcceptedResultForTransfer(artifactId){
    const task=await current();
    const where=locator(task,'RESULT',artifactId);
    const source=freezeSource(await readInstalledCompanyArtifact({
      kind:'RESULT',artifactId,task:structuredClone(task)}),task,'RESULT',artifactId);
    const originalTask=freezeSource(await readInstalledCompanyArtifact({
      kind:'TASK',artifactId:task.taskId,task:structuredClone(task)}),task,'TASK',task.taskId);
    await unchanged(task);
    const reader=Object.freeze({sessionInfo:kernel.sessionInfo,
      hasOperation:op=>['t1.getWorkspace','t1.getObject','t1.listEventsSince'].includes(op)&&kernel.hasOperation(op),
      getWorkspace:ws=>signed('getWorkspace').getWorkspace(ws),
      getObject:(ws,id)=>signed('getObject').getObject(ws,id),
      listEventsSince:ws=>signed('listEventsSince').listEventsSince(ws)});
    const readback=await readOriginalCompanyTaskRecords({
      kernel:reader,organizationId:task.organizationId,workspaceId:task.workspaceId,
      executorId:task.executorId,taskId:task.taskId,taskRevisionId:task.taskRevisionId,
      taskPackageSha256:task.packageSha256,selectedResultObjectId:where.object_id});
    await unchanged(task);
    const r=readback.results[0];
    const keys=['kind','artifactId','organizationId','workspaceId','executorId','taskId',
      'taskRevisionId','taskPackageSha256','mimeType','text','sha256'];
    requireThat(readback.results.length===1&&eq(r,source,keys)&&eq(readback.task,originalTask,keys)&&
      eq(readback.selectedEvidence?.object?.data,source,[...keys,'operationId','sourceKind']),
      'T3_COMPANY_ACCEPTED_RESULT_TRANSFER_SOURCE_CHANGED');
    const recent=freezeSource(await readInstalledCompanyArtifact({
      kind:'RESULT',artifactId,task:structuredClone(task)}),task,'RESULT',artifactId);
    requireThat(eq(recent,source,Object.keys(source)),
      'T3_COMPANY_ACCEPTED_RESULT_TRANSFER_SOURCE_CHANGED');
    await unchanged(task);
    return readback;
  }
  // Native-only source selection for a future original signed transfer. The
  // request contains identifiers and expected content hashes, never payload
  // text, a recipient grant, authority, or a caller-supplied Object/Event.
  async function readTaskMaterialsForTransfer(materials){
    const code='T3_COMPANY_TASK_MATERIAL_SOURCE_CHANGED';
    requireThat(Array.isArray(materials)&&materials.length>0&&materials.length<=64,code);
    const choices=materials.map(x=>{
      requireThat(x&&typeof x==='object'&&!Array.isArray(x)&&
        Object.keys(x).sort().join(',')==='artifactId,kind,sha256'&&
        ['DRAFT','DOCUMENT','HISTORY'].includes(x.kind)&&id(x.artifactId)&&hex(x.sha256)&&
        !x.artifactId.startsWith('result-carrier:'),code);
      return Object.freeze({kind:x.kind,artifactId:x.artifactId,sha256:x.sha256});
    });
    requireThat(new Set(choices.map(x=>JSON.stringify([x.kind,x.artifactId]))).size===choices.length,code);
    const task=await current();
    const sources=[];
    const selections=[{kind:'TASK',artifactId:task.taskId},...choices];
    const readSource=async x=>freezeSource(await readInstalledCompanyArtifact({
      kind:x.kind,artifactId:x.artifactId,task:structuredClone(task)}),task,x.kind,x.artifactId);
    for(const choice of selections){
      const value=await readSource(choice);
      requireThat(choice.sha256===undefined||value.sha256===choice.sha256,code);
      sources.push(value);
      await unchanged(task);
    }
    const fenced=await sharedReadBinding(task),bound=fenced.binding;
    const reader=Object.freeze({sessionInfo:kernel.sessionInfo,
      hasOperation:op=>['t1.getWorkspace','t1.getObject','t1.listEventsSince'].includes(op)&&kernel.hasOperation(op),
      getWorkspace:bound.getWorkspace,getObject:bound.getObject,listEventsSince:bound.listEventsSince});
    const observation=await readOriginalCompanyTaskMaterialSelection({
      kernel:reader,organizationId:task.organizationId,workspaceId:task.workspaceId,
      executorId:task.executorId,taskId:task.taskId,taskRevisionId:task.taskRevisionId,
      taskPackageSha256:task.packageSha256,taskSha256:sources[0].sha256,materials:choices});
    for(const [i,choice] of selections.entries()){
      const source=sources[i],recent=await readSource(choice);
      const observed=i===0?observation.task:observation.selected.find(x=>
        x.record.kind===choice.kind&&x.record.artifactId===choice.artifactId);
      requireThat(observed&&eq(recent,source,Object.keys(source))&&
        eq(observed.evidence.object.data,source,Object.keys(source)),code);
      await unchanged(task);
    }
    await fenced.currentContext();
    await unchanged(task);
    return observation;
  }
  async function recover(kind,artifactId){
    const seen=await read(kind,artifactId);
    // The absence of an Object after a lost ACK is not proof that the
    // previous command did not dispatch. No automatic second write.
    return Object.freeze({...seen,state:seen.originalKernelReadback
      ?'COMPANY_ORIGINAL_COMMITTED':'OUTCOME_UNKNOWN',retrySafe:false});
  }
  async function commit(kind,artifactId){
    requireThat(!inFlight&&!unknown,
      'T3_COMPANY_ORIGINAL_PREVIOUS_OUTCOME_UNKNOWN');
    inFlight=true;
    let dispatched=false;
    try{
      const task=await current();
      const where=locator(task,kind,artifactId);
      // Exact content comes from the installed company scope or the HUMAN
      // ACCEPTED result, never from request JSON / personal Agent memory.
      const source=freezeSource(await readInstalledCompanyArtifact({
        kind,artifactId,task:structuredClone(task)}),task,kind,artifactId);
      await unchanged(task);
      let existing=await recorded(task,kind,artifactId);
      if(existing.workspaceMissing){
        await ensureCompanyWorkspace(task);
        existing=await recorded(task,kind,artifactId);
        requireThat(!existing.workspaceMissing,
          'T3_COMPANY_ORIGINAL_CREATE_READBACK_MISSING');
      }
      if(existing.record){
        requireThat(eq(existing.record.data,source,
          ['kind','artifactId','operationId','organizationId','workspaceId',
            'executorId','taskId','taskRevisionId','taskPackageSha256',
            'mimeType','text','sha256','sourceKind']),
          'T3_COMPANY_ORIGINAL_ARTIFACT_ALREADY_CHANGED');
        return Object.freeze({state:'COMPANY_ORIGINAL_COMMITTED',
          alreadyCommitted:true,originalKernelReadback:true,
          originalObjectId:where.object_id,workspaceId:task.workspaceId,
          organizationId:task.organizationId,artifactSha256:source.sha256});
      }
      const command=prepared(task,source,where);
      await unchanged(task);
      // Write only through original Kernel's signed JIT. No local journal,
      // alternative Store or second export/Result. Mark uncertain before
      // the native dispatch; a lost ACK never causes automatic retry.
      // The existing signed Host calls this hook AT the actual original
      // Kernel dispatch, after JIT grant/status/Task/context checks. A
      // definite pre-dispatch denial must not freeze the corporate WorkArea.
      const signedWrite=signed('commitObjectGraph',{
        onCommitObjectGraphDispatch:()=>{dispatched=true;},
      });
      const receipt=await signedWrite.commitObjectGraph(command);
      requireThat(receipt?.object?.object_id===where.object_id&&
        receipt.object.workspace_id===where.workspace_id,
        'T3_COMPANY_ORIGINAL_WRITE_RECEIPT_CHANGED');
      const readback=await recorded(task,kind,artifactId);
      requireThat(readback.record&&
        eq(readback.record.data,source,
          ['kind','artifactId','operationId','organizationId','workspaceId',
            'executorId','taskId','taskRevisionId','taskPackageSha256',
            'mimeType','text','sha256','sourceKind']),
        'T3_COMPANY_ORIGINAL_COMMITTED_DATA_CHANGED');
      return Object.freeze({state:'COMPANY_ORIGINAL_COMMITTED',
        alreadyCommitted:false,originalKernelReadback:true,
        originalObjectId:where.object_id,workspaceId:task.workspaceId,
        organizationId:task.organizationId,artifactSha256:source.sha256});
    }catch(error){
      // Unknown includes a possibly dispatched original Workspace create
      // whose ACK/readback could not be verified, not only ObjectGraph.
      if(dispatched||unknown){
        unknown=true;
        if(error&&typeof error==='object')error.outcome='UNKNOWN';
      }else if(error&&typeof error==='object'){
        // JIT denial or missing signing key BEFORE any original write.
        error.outcome='DENIED';
      }
      throw error;
    }finally{inFlight=false;}
  }
  function currentManagement(selection){
    active();
    requireThat(typeof readOriginalManagementHolder==='function'&&
      typeof readInstalledManagementAnalysis==='function','T3_MANAGEMENT_ANALYSIS_PUBLICATION_OWNER_REQUIRED');
    const view=readOriginalManagementHolder(selection);
    requireThat(view?.schema==='IWXA_T3_ORIGINAL_MANAGEMENT_HOLDER_SESSION/1'&&
      eq(view,selection,managementScopeKeys)&&view.originalReadback===true&&view.independentHolder===true&&
      view.holderProofVerified===true&&Date.parse(view.holderProofValidUntil)>Date.now()&&
      view.productionActivation===false&&view.authorizationEstablished===false&&id(view.credentialKeyId)&&
      ['observe','issue','review','apply','provision','receive'].some(k=>view.groupStates?.[k]==='SIGNED_ACTIVE')&&
      (selection.sources.length===0||view.groupStates?.review==='SIGNED_ACTIVE'),
      'T3_MANAGEMENT_ANALYSIS_PUBLICATION_HOLDER_CHANGED');
    return view.credentialKeyId;
  }
  async function observeManagement(selection,reader,assertCurrent){
    const where=managementLocator(selection);
    await assertCurrent();
    const ws=await observeCompanyWorkspace(selection,reader);
    requireThat(ws!==null,'T3_MANAGEMENT_ANALYSIS_PUBLICATION_WORKSPACE_REQUIRED');
    let row;
    try{row=await reader.getObject(where.workspace_id,where.object_id);}
    catch(error){if(readOnlyAbsent(error))row=null;else throw error;}
    if(!row){await assertCurrent();return {where,record:null};}
    const record=row.object;
    requireThat(record?.object_id===where.object_id&&record.workspace_id===where.workspace_id&&
      record.schema_id===ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA&&record.schema_version==='1.0.0'&&
      record.revision===1&&record.deleted!==true&&record.deleted_at==null,
      'T3_MANAGEMENT_ANALYSIS_PUBLICATION_OBJECT_CHANGED');
    const expected=managementData(selection,record.data?.text);
    requireThat(Object.keys(record.data).length===Object.keys(expected).length&&eq(record.data,expected,Object.keys(expected)),
      'T3_MANAGEMENT_ANALYSIS_PUBLICATION_CONTENT_CHANGED');
    const e=managementEvent(expected,where),events=await reader.listEventsSince(where.workspace_id);
    requireThat(events.filter(v=>v.workspace_id===where.workspace_id&&v.object_id===where.object_id&&
      v.event_type===e.event_type&&v.revision===1&&v.idempotency_key===where.idempotency_key&&
      Object.keys(v.payload??{}).length===Object.keys(e.payload).length&&eq(v.payload,e.payload,Object.keys(e.payload))).length===1,
      'T3_MANAGEMENT_ANALYSIS_PUBLICATION_EVENT_CHANGED');
    await assertCurrent();
    return {where,record};
  }
  function managementReceipt(selection,seen,alreadyCommitted=false){
    return Object.freeze({schema:'IWXA_T3_MANAGEMENT_ANALYSIS_PUBLICATION/1',
      organizationId:selection.organizationId,workspaceId:selection.workspaceId,personId:selection.personId,
      submissionId:selection.submissionId,agentTaskId:selection.agentTaskId,resultId:selection.resultId,
      contentSha256:selection.contentSha256,originalObjectId:seen.where.object_id,
      state:seen.record?'MANAGEMENT_ANALYSIS_PUBLISHED':'OUTCOME_UNKNOWN',
      originalKernelReadback:seen.record!==null,alreadyCommitted,
      retrySafe:false,deliveredToCompany:false,decisionMade:false,applicationPerformed:false});
  }
  async function managementReader(selection){
    const credential=currentManagement(selection);
    const shared=await sharedReadBinding({...selection,executorId:selection.personId});
    const assertCurrent=async()=>{
      requireThat(currentManagement(selection)===credential,'T3_MANAGEMENT_ANALYSIS_PUBLICATION_HOLDER_CHANGED');
      await shared.currentContext();
    };
    await assertCurrent();
    return {reader:shared.binding,assertCurrent,credential};
  }
  async function recoverManagementAnalysis(input){
    const selection=managementSelection(input);
    const {reader,assertCurrent}=await managementReader(selection);
    const seen=await observeManagement(selection,reader,assertCurrent);
    return managementReceipt(selection,seen,seen.record!==null);
  }
  async function commitManagementAnalysis(input){
    requireThat(!inFlight&&!unknown,'T3_COMPANY_ORIGINAL_PREVIOUS_OUTCOME_UNKNOWN');
    inFlight=true;
    let dispatched=false;
    try{
      const selection=managementSelection(input);
      const {reader,assertCurrent,credential}=await managementReader(selection);
      const readCore=async()=>{
        const value=await readInstalledManagementAnalysis(structuredClone(selection));
        requireThat(value?.schema==='IWXA_AGENT_MANAGEMENT_ANALYSIS_PUBLICATION_SOURCE/1'&&
          value.humanAccepted===true&&value.originalCoreReadback===true&&
          value.contentSha256===selection.contentSha256,
          'T3_MANAGEMENT_ANALYSIS_PUBLICATION_ACCEPTED_RESULT_REQUIRED');
        const data=managementData(selection,value.text);
        await assertCurrent();
        return data;
      };
      const data=await readCore();
      const existing=await observeManagement(selection,reader,assertCurrent);
      if(existing.record)return managementReceipt(selection,existing,true);
      const recent=await readCore();
      requireThat(eq(recent,data,Object.keys(data)),'T3_MANAGEMENT_ANALYSIS_PUBLICATION_CONTENT_CHANGED');
      const where=existing.where;
      const access=selectSignedAccess('commitObjectGraph');
      requireThat(access&&typeof access.currentContext==='function','T3_MANAGEMENT_ANALYSIS_PUBLICATION_WRITE_REQUIRED');
      const checked=Object.freeze({
        currentContext:async()=>{
          active();
          const ctx=await access.currentContext();
          requireThat(ctx?.kind==='CORP'&&ctx.organization_id===selection.organizationId&&
            ctx.principal_id===selection.organizationId&&ctx.actor_id===selection.personId&&
            ctx.workspace_id===selection.workspaceId&&ctx.resource===selection.workspaceId&&
            ctx.purpose==='workspace.work','T3_MANAGEMENT_ANALYSIS_PUBLICATION_WRITE_SCOPE_CHANGED');
          return ctx;
        },
        actionFor:async operation=>{
          const action=await access.actionFor(operation);
          requireThat(action==='object.write','T3_MANAGEMENT_ANALYSIS_PUBLICATION_WRITE_REQUIRED');
          return action;
        },
        operationDigest:value=>access.operationDigest(value),
        authorize:request=>access.authorize(request),
        verifyDecisionBinding:(request,decision)=>access.verifyDecisionBinding(request,decision),
      });
      const writer=createSubjectKernelBinding({kernel,access:checked,isHostActive,
        commitObjectGraphPrecondition:({command})=>currentManagement(selection)===credential&&
          command.object.object_id===where.object_id&&command.idempotency_key===where.idempotency_key&&
          command.object.data.contentSha256===selection.contentSha256,
        onCommitObjectGraphDispatch:()=>{dispatched=true;}});
      await assertCurrent();
      const receipt=await writer.commitObjectGraph({workspace_id:where.workspace_id,
        idempotency_key:where.idempotency_key,
        object:{object_id:where.object_id,schema_id:ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA,
          schema_version:'1.0.0',base_revision:0,data},
        relation_puts:[],relation_deletes:[],event:managementEvent(data,where)});
      requireThat(receipt?.object?.object_id===where.object_id&&receipt.object.workspace_id===where.workspace_id,
        'T3_MANAGEMENT_ANALYSIS_PUBLICATION_RECEIPT_CHANGED');
      const seen=await observeManagement(selection,reader,assertCurrent);
      requireThat(seen.record!==null,'T3_MANAGEMENT_ANALYSIS_PUBLICATION_READBACK_MISSING');
      return managementReceipt(selection,seen);
    }catch(error){
      if(dispatched)unknown=true;
      if(error&&typeof error==='object')error.outcome=dispatched||unknown?'UNKNOWN':'DENIED';
      throw error;
    }finally{inFlight=false;}
  }
  return Object.freeze({commit,read,recover,readSharedResult,readAcceptedResultForTransfer,readTaskMaterialsForTransfer,
    commitManagementAnalysis,recoverManagementAnalysis,
    get outcomeUnknown(){return unknown;}});
}
