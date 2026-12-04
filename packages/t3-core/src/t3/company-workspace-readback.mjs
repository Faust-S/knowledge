// Read-only projection of the existing corporate Object/Event contract.
// This is not a Store, second Result, signature verifier or delivery receipt.
// The selected signed KernelFacade remains the only data authority.
import {ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA,MANAGEMENT_RECORD,MANAGEMENT_EVENT,managementKeyParts,parseManagementDocument,managementEvent} from './management-analysis-record.mjs';
const RECORD_SCHEMA='IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1';
export const COMPANY_WORK_SCHEMA='iwxa.t3.company-work-record';
const ACCEPTED_SCHEMA='iwxa.agent.accepted-result';
const KINDS=new Set(['TASK','DRAFT','DOCUMENT','RESULT','HISTORY']);
const ID=/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/;
const SHA=/^[a-f0-9]{64}$/;
const id=v=>typeof v==='string'&&ID.test(v);
const hex=v=>typeof v==='string'&&SHA.test(v);
const requireThat=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{code});};
// One original signed Result carrier can travel WITH the complete business
// Workspace as an immutable HISTORY record. No second result or ACK format.
// A bounded textual representation of the original .iwxa bytes, never a
// new signature or authorization supplied by the Object/Event projection.
export function companyResultCarrierArtifactId(resultArtifactId){
  requireThat(typeof resultArtifactId==='string'&&/^RES-[A-Za-z0-9_-]{1,120}$/.test(resultArtifactId),
    'T3_COMPANY_RESULT_CARRIER_ID_INVALID');
  return 'result-carrier:'+resultArtifactId;
}
export function companyWorkRecordKeyParts(data){
  return [data.organizationId,data.workspaceId,data.taskId,
    data.taskRevisionId,data.kind,data.artifactId];
}
export function companyWorkEventPayload(data,objectId){
  return {schema:data.schema,kind:data.kind,artifactId:data.artifactId,
    operationId:data.operationId,organizationId:data.organizationId,
    workspaceId:data.workspaceId,executorId:data.executorId,
    taskId:data.taskId,taskRevisionId:data.taskRevisionId,
    taskPackageSha256:data.taskPackageSha256,
    artifactSha256:data.sha256,sourceKind:data.sourceKind,objectId};
}
export function isInstalledCompanyExchange(kernel,signedWorkspaceScope){
  return signedWorkspaceScope===true&&
    ['iwxa.admin-center.workspace','iwxa.personal-agent.workspace']
      .includes(kernel?.sessionInfo?.service_id);
}
async function sha256Text(text){
  requireThat(typeof globalThis.crypto?.subtle?.digest==='function',
    'T3_COMPANY_READBACK_DIGEST_UNAVAILABLE');
  const digest=new Uint8Array(await globalThis.crypto.subtle.digest(
    'SHA-256',new TextEncoder().encode(text)));
  return [...digest].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const equalFields=(a,b)=>a&&typeof a==='object'&&!Array.isArray(a)&&
  Object.keys(a).length===Object.keys(b).length&&
  Object.keys(b).every(key=>a[key]===b[key]);

// Shared immutable record verification for whole Workspace and selected Task
// reads. Both paths use exactly the same Object, digest and Event rules.
async function verifyCompanyWorkRecord(row,{workspaceId,organizationId,eventIndex}){
  const d=row?.data;
  requireThat(row?.workspace_id===workspaceId&&row.schema_id===COMPANY_WORK_SCHEMA&&
    row.schema_version==='1.0.0'&&row.revision===1&&
    row.deleted!==true&&row.deleted_at==null&&d?.schema===RECORD_SCHEMA&&
    d.workspaceId===workspaceId&&
    ['organizationId','executorId','taskId','artifactId','operationId'].every(k=>id(d[k]))&&
    (organizationId===null||d.organizationId===organizationId)&&
    KINDS.has(d.kind)&&hex(d.taskRevisionId)&&hex(d.taskPackageSha256)&&
    hex(d.sha256)&&typeof d.text==='string'&&d.text.length>0&&d.text.length<=2000000&&
    ['text/plain','text/markdown','application/json'].includes(d.mimeType)&&
    (d.kind==='RESULT'?d.sourceKind==='ORIGINAL_AGENT_HUMAN_ACCEPTED':
      d.sourceKind==='ORIGINAL_COMPANY_WORKAREA'||
      d.kind==='TASK'&&d.sourceKind==='ORIGINAL_SIGNED_TASK'),
    'T3_COMPANY_READBACK_RECORD_INVALID');
  const token=await sha256Text(JSON.stringify(companyWorkRecordKeyParts(d)));
  requireThat(row.object_id==='company:work:'+token&&
    await sha256Text(d.text)===d.sha256,
    'T3_COMPANY_READBACK_CONTENT_MISMATCH');
  const matches=eventIndex.get(row.object_id)??[];
  requireThat(matches.length===1&&id(matches[0].event_id)&&
    matches[0].revision===row.revision&&matches[0].idempotency_key===token&&
    equalFields(matches[0].payload,companyWorkEventPayload(d,row.object_id)),
    'T3_COMPANY_READBACK_EVENT_MISMATCH');
  return Object.freeze({objectId:row.object_id,eventId:matches[0].event_id,
    organizationId:d.organizationId,workspaceId,executorId:d.executorId,
    taskId:d.taskId,taskRevisionId:d.taskRevisionId,
    taskPackageSha256:d.taskPackageSha256,artifactId:d.artifactId,
    kind:d.kind,mimeType:d.mimeType,sha256:d.sha256,text:d.text});
}

async function verifyManagementAnalysisRecord(row,{workspaceId,organizationId,eventIndex}){
  const d=row?.data;
  requireThat(row?.workspace_id===workspaceId&&row.schema_id===ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA&&
    row.schema_version==='1.0.0'&&row.revision===1&&row.deleted!==true&&row.deleted_at==null&&
    d?.schema===MANAGEMENT_RECORD&&Object.keys(d).length===13&&
    d.workspaceId===workspaceId&&(organizationId===null||d.organizationId===organizationId)&&
    hex(d.contentSha256)&&d.mimeType==='application/json',
    'T3_MANAGEMENT_ANALYSIS_READBACK_RECORD_INVALID');
  const doc=parseManagementDocument(d.text,d);
  const token=await sha256Text(JSON.stringify(managementKeyParts(d)));
  requireThat(row.object_id==='company:analysis:'+token&&
    d.agentTaskId==='TASK-CHAT-'+(await sha256Text(d.submissionId)).slice(0,24)&&
    d.title===doc.objective&&d.sourceCount===doc.sources.length&&
    await sha256Text(d.text)===d.contentSha256&&await sha256Text(doc.objective)===d.objectiveSha256,
    'T3_MANAGEMENT_ANALYSIS_READBACK_CONTENT_MISMATCH');
  const matches=eventIndex.get(row.object_id)??[];
  requireThat(matches.length===1&&id(matches[0].event_id)&&matches[0].event_type===MANAGEMENT_EVENT&&
    matches[0].revision===1&&matches[0].idempotency_key===token&&
    equalFields(matches[0].payload,managementEvent(d,{object_id:row.object_id}).payload),
    'T3_MANAGEMENT_ANALYSIS_READBACK_EVENT_MISMATCH');
  return Object.freeze({objectId:row.object_id,eventId:matches[0].event_id,
    organizationId:d.organizationId,workspaceId,personId:d.personId,submissionId:d.submissionId,
    agentTaskId:d.agentTaskId,resultId:d.resultId,objectiveSha256:d.objectiveSha256,
    contentSha256:d.contentSha256,sourceCount:d.sourceCount,title:d.title,text:d.text});
}

// Complete expectedRows come only from the ORIGINAL Kernel import preview.
// A cold read uses null expectedRows; it does not assert receipt of a
// particular archive. It returns current readback, not a delivery ACK.
export async function readOriginalCompanyWorkspace({
  kernel,workspaceId,expectedRows=null,organizationId=null,
}={}){
  requireThat(id(workspaceId)&&!workspaceId.startsWith('workspace:registry:')&&
    (organizationId===null||id(organizationId))&&
    kernel?.sessionInfo?.contract_version==='1.3.0'&&
    typeof kernel.hasOperation==='function'&&
    ['getWorkspace','listObjects','listEventsSince'].every(method=>
      typeof kernel[method]==='function'&&kernel.hasOperation('t1.'+method)),
    'T3_COMPANY_READBACK_ORIGINAL_KERNEL_REQUIRED');
  const before=await kernel.getWorkspace(workspaceId);
  requireThat(before?.workspace_id===workspaceId&&before.deleted_at==null,
    'T3_COMPANY_READBACK_WORKSPACE_MISSING');
  const rows=await kernel.listObjects({workspace_id:workspaceId,include_deleted:true});
  const events=await kernel.listEventsSince(workspaceId);
  requireThat(Array.isArray(rows)&&Array.isArray(events)&&
    rows.every(row=>row?.workspace_id===workspaceId&&id(row.object_id))&&
    events.every(event=>event?.workspace_id===workspaceId),
    'T3_COMPANY_READBACK_SCOPE_CHANGED');
  const byId=new Map(rows.map(row=>[row.object_id,row]));
  requireThat(byId.size===rows.length,'T3_COMPANY_READBACK_DUPLICATE_OBJECT');
  if(expectedRows!==null){
    requireThat(Array.isArray(expectedRows)&&
      new Set(expectedRows.map(row=>row.object_id)).size===expectedRows.length,
      'T3_COMPANY_READBACK_EXPECTED_OBJECTS_INVALID');
    for(const incoming of expectedRows){
      const local=byId.get(incoming?.object_id);
      requireThat(incoming?.workspace_id===workspaceId&&
        [COMPANY_WORK_SCHEMA,ACCEPTED_SCHEMA,ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA].includes(incoming.schema_id)&&
        Number.isSafeInteger(incoming.incoming_revision)&&incoming.incoming_revision>=1&&
        local?.schema_id===incoming.schema_id&&local.schema_version===incoming.schema_version&&
        local.revision===incoming.incoming_revision&&
        local.deleted!==true&&local.deleted_at==null,
        'T3_COMPANY_READBACK_IMPORTED_OBJECT_MISMATCH');
    }
  }
  // Index the existing event history once. No per-record Store calls and
  // no quadratic scan when a company has thousands of work records.
  const eventIndex=new Map();
  for(const event of events){
    if(event.event_type!=='iwxa.company.work-record.committed')continue;
    const matches=eventIndex.get(event.object_id)??[];
    matches.push(event);eventIndex.set(event.object_id,matches);
  }
  const analysisEventIndex=new Map();
  for(const event of events){
    if(event.event_type!==MANAGEMENT_EVENT)continue;
    const matches=analysisEventIndex.get(event.object_id)??[];
    matches.push(event);analysisEventIndex.set(event.object_id,matches);
  }
  const records=rows.filter(row=>row.schema_id===COMPANY_WORK_SCHEMA);
  const orgs=new Set();
  const result=[];
  for(let i=0;i<records.length;i+=16){
    const batch=await Promise.all(records.slice(i,i+16).map(async row=>{
      return verifyCompanyWorkRecord(row,{workspaceId,organizationId,eventIndex});
    }));
    for(const row of batch){orgs.add(row.organizationId);result.push(row);}
  }
  const managementAnalyses=[];
  for(const row of rows.filter(row=>row.schema_id===ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA)){
    const item=await verifyManagementAnalysisRecord(row,{workspaceId,organizationId,eventIndex:analysisEventIndex});
    orgs.add(item.organizationId);managementAnalyses.push(item);
  }
  requireThat(orgs.size<=1,'T3_COMPANY_READBACK_ORGANIZATION_MISMATCH');
  const after=await kernel.getWorkspace(workspaceId);
  // Never display a successful mixed snapshot if another operation updated
  // the original Workspace while we were reading its Object/Event data.
  requireThat(after?.workspace_id===workspaceId&&after.deleted_at==null&&
    typeof before.updated_at==='string'&&after.updated_at===before.updated_at,
    'T3_COMPANY_READBACK_WORKSPACE_CHANGED');
  result.sort((a,b)=>a.taskId.localeCompare(b.taskId)||
    a.taskRevisionId.localeCompare(b.taskRevisionId)||
    a.kind.localeCompare(b.kind)||a.artifactId.localeCompare(b.artifactId));
  return Object.freeze({workspaceId,originalKernelReadback:true,
    checkedImportedObjects:expectedRows===null?null:expectedRows.length,
    records:Object.freeze(result),managementAnalyses:Object.freeze(managementAnalyses.sort((a,b)=>a.objectId.localeCompare(b.objectId))),
    signedReceiptVerified:false});
}

// The native Admin owner already has an exact signed Task. Read only its
// Task and Result records using the existing Kernel event inventory and
// exact Object lookup, rather than copying the entire Workspace across IPC.
// This proves local readback, not an employee signature or D3 acceptance.
export async function readOriginalCompanyTaskRecords({kernel,organizationId,
  workspaceId,executorId,taskId,taskRevisionId,taskPackageSha256,
  selectedResultObjectId=null,includeResultCarrier=false}={}){
  requireThat([organizationId,workspaceId,executorId,taskId].every(id)&&
    !workspaceId.startsWith('workspace:registry:')&&
    hex(taskRevisionId)&&hex(taskPackageSha256)&&typeof includeResultCarrier==='boolean'&&
    (!includeResultCarrier||selectedResultObjectId!==null)&&
    (selectedResultObjectId===null||typeof selectedResultObjectId==='string'&&
      /^company:work:[a-f0-9]{64}$/.test(selectedResultObjectId))&&
    kernel?.sessionInfo?.contract_version==='1.3.0'&&
    typeof kernel.hasOperation==='function'&&
    ['getWorkspace','getObject','listEventsSince'].every(method=>
      typeof kernel[method]==='function'&&kernel.hasOperation('t1.'+method)),
    'T3_COMPANY_READBACK_ORIGINAL_KERNEL_REQUIRED');
  const before=await kernel.getWorkspace(workspaceId);
  requireThat(before?.workspace_id===workspaceId&&before.deleted_at==null,
    'T3_COMPANY_READBACK_WORKSPACE_MISSING');
  const events=await kernel.listEventsSince(workspaceId);
  requireThat(Array.isArray(events)&&events.every(event=>event?.workspace_id===workspaceId),
    'T3_COMPANY_READBACK_SCOPE_CHANGED');
  const eventIndex=new Map(),selected=new Set();
  for(const event of events){
    if(event.event_type!=='iwxa.company.work-record.committed')continue;
    const matches=eventIndex.get(event.object_id)??[];
    matches.push(event);eventIndex.set(event.object_id,matches);
    const data=event.payload;
    if(data?.taskId!==taskId||data.taskRevisionId!==taskRevisionId||
      !['TASK','RESULT'].includes(data.kind))continue;
    requireThat(data.organizationId===organizationId&&data.workspaceId===workspaceId&&
      data.executorId===executorId&&data.taskPackageSha256===taskPackageSha256&&
      data.schema===RECORD_SCHEMA&&id(data.artifactId)&&id(data.operationId)&&
      hex(data.artifactSha256)&&id(event.event_id)&&event.revision===1&&
      (data.kind==='RESULT'?data.sourceKind==='ORIGINAL_AGENT_HUMAN_ACCEPTED':
        data.artifactId===taskId&&data.sourceKind==='ORIGINAL_SIGNED_TASK')&&
      !selected.has(event.object_id),
      'T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH');
    // An event cannot direct the signed reader to an unrelated Object.
    const token=await sha256Text(JSON.stringify(companyWorkRecordKeyParts(data)));
    requireThat(event.object_id==='company:work:'+token&&data.objectId===event.object_id&&
      event.idempotency_key===token,'T3_COMPANY_READBACK_EVENT_MISMATCH');
    if(data.kind==='TASK'||selectedResultObjectId===null||
       event.object_id===selectedResultObjectId)selected.add(event.object_id);
  }
  const records=[];
  let selectedEvidence=null;
  // The original native relay has a single pending operation. Fetch only
  // selected immutable records, sequentially; never poll or retry writes.
  for(const objectId of selected){
    const response=await kernel.getObject(workspaceId,objectId);
    const row=response?.object;
    requireThat(row?.object_id===objectId&&row.data?.taskId===taskId&&
      row.data.taskRevisionId===taskRevisionId&&row.data.executorId===executorId&&
      row.data.taskPackageSha256===taskPackageSha256&&
      (row.data.kind==='RESULT'||row.data.kind==='TASK'&&
        row.data.artifactId===taskId&&row.data.sourceKind==='ORIGINAL_SIGNED_TASK'),
      'T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH');
    records.push(await verifyCompanyWorkRecord(row,{workspaceId,organizationId,eventIndex}));
    if(objectId===selectedResultObjectId){
      requireThat(row.data.kind==='RESULT','T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH');
      selectedEvidence=Object.freeze({object:structuredClone(row),
        events:Object.freeze([structuredClone(eventIndex.get(objectId)[0])])});
    }
  }
  const tasks=records.filter(row=>row.kind==='TASK');
  const results=records.filter(row=>row.kind==='RESULT');
  requireThat(tasks.length<=1&&(results.length===0||tasks.length===1)&&
    (selectedResultObjectId===null||tasks.length===1&&results.length===1&&selectedEvidence!==null),
    'T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH');
  let resultCarrier=null;
  if(includeResultCarrier){
    const result=results[0],artifactId=companyResultCarrierArtifactId(result.artifactId);
    const key=await sha256Text(JSON.stringify(companyWorkRecordKeyParts({
      organizationId,workspaceId,taskId,taskRevisionId,kind:'HISTORY',artifactId})));
    const objectId='company:work:'+key;
    const matching=eventIndex.get(objectId)??[];
    let record;
    try{record=(await kernel.getObject(workspaceId,objectId))?.object??null;}
    catch(error){if(error?.code!=='OBJECT_NOT_FOUND')throw error;record=null;}
    requireThat((record===null&&matching.length===0)||(record!==null&&matching.length===1),
      'T3_COMPANY_RESULT_CARRIER_READBACK_HOLD');
    if(record!==null){
      requireThat(record.object_id===objectId&&record.data?.kind==='HISTORY'&&
        record.data.artifactId===artifactId&&record.data.taskId===taskId&&
        record.data.taskRevisionId===taskRevisionId&&record.data.taskPackageSha256===taskPackageSha256&&
        record.data.executorId===executorId&&record.data.mimeType==='text/plain'&&
        record.data.sourceKind==='ORIGINAL_COMPANY_WORKAREA',
        'T3_COMPANY_RESULT_CARRIER_READBACK_HOLD');
      resultCarrier=await verifyCompanyWorkRecord(record,{workspaceId,organizationId,eventIndex});
    }
  }
  const after=await kernel.getWorkspace(workspaceId);
  requireThat(after?.workspace_id===workspaceId&&after.deleted_at==null&&
    typeof before.updated_at==='string'&&after.updated_at===before.updated_at,
    'T3_COMPANY_READBACK_WORKSPACE_CHANGED');
  results.sort((a,b)=>a.artifactId.localeCompare(b.artifactId));
  return Object.freeze({workspaceId,organizationId,executorId,taskId,
    taskRevisionId,taskPackageSha256,originalKernelReadback:true,
    signedReceiptVerified:false,task:tasks[0]??null,results:Object.freeze(results),
    ...(selectedResultObjectId===null?{}:{selectedEvidence}),
    ...(includeResultCarrier?{resultCarrier}:{})});
}

// Select immutable work materials BEFORE any carrier is built. This is
// native-internal source evidence, not an archive, DATA export grant, receipt,
// or a second Store. The original TASK is proof of the material's scope;
// signed Result and its HISTORY carrier keep their existing dedicated route.
const MATERIAL_KINDS=new Set(['DRAFT','DOCUMENT','HISTORY']);
const MATERIAL_LIMIT=64;
const MATERIAL_EVIDENCE_BYTES=2*1024*1024;
export async function readOriginalCompanyTaskMaterialSelection({
  kernel,organizationId,workspaceId,executorId,taskId,taskRevisionId,
  taskPackageSha256,taskSha256,materials
}={}){
  const code='T3_COMPANY_TASK_MATERIAL_SELECTION_HOLD';
  requireThat([organizationId,workspaceId,executorId,taskId].every(id)&&
    !workspaceId.startsWith('workspace:registry:')&&
    [taskRevisionId,taskPackageSha256,taskSha256].every(hex)&&
    Array.isArray(materials)&&materials.length>0&&materials.length<=MATERIAL_LIMIT&&
    kernel?.sessionInfo?.contract_version==='1.3.0'&&
    typeof kernel.hasOperation==='function'&&
    ['getWorkspace','getObject','listEventsSince'].every(method=>
      typeof kernel[method]==='function'&&kernel.hasOperation('t1.'+method)),code);
  const identity={organizationId,workspaceId,executorId,taskId,taskRevisionId,taskPackageSha256};
  const requested=new Map();
  async function select(kind,artifactId,sha256){
    const token=await sha256Text(JSON.stringify(companyWorkRecordKeyParts({...identity,kind,artifactId})));
    const objectId='company:work:'+token;
    requireThat(!requested.has(objectId),code);
    requested.set(objectId,{kind,artifactId,sha256,token});
  }
  const selection=materials.map(row=>{
    requireThat(row&&typeof row==='object'&&!Array.isArray(row)&&
      Object.keys(row).sort().join(',')==='artifactId,kind,sha256'&&
      MATERIAL_KINDS.has(row.kind)&&id(row.artifactId)&&hex(row.sha256)&&
      !row.artifactId.startsWith('result-carrier:'),code);
    return Object.freeze({kind:row.kind,artifactId:row.artifactId,sha256:row.sha256});
  });
  await select('TASK',taskId,taskSha256);
  for(const row of selection)await select(row.kind,row.artifactId,row.sha256);
  const before=await kernel.getWorkspace(workspaceId);
  requireThat(before?.workspace_id===workspaceId&&before.deleted_at==null&&typeof before.updated_at==='string',code);
  const allEvents=await kernel.listEventsSince(workspaceId);
  requireThat(Array.isArray(allEvents)&&allEvents.every(e=>e?.workspace_id===workspaceId),code);
  const eventIndex=new Map();
  for(const e of allEvents){
    if(e.event_type!=='iwxa.company.work-record.committed'||!requested.has(e.object_id))continue;
    const entries=eventIndex.get(e.object_id)??[];
    entries.push(e);eventIndex.set(e.object_id,entries);
  }
  // Validate ALL selected Event headers before retrieving even the first
  // Object. Missing/ambiguous/stale selection must never become partial export.
  const sameScope=d=>Object.entries(identity).every(([k,v])=>d?.[k]===v);
  for(const [objectId,want] of requested){
    const entries=eventIndex.get(objectId)??[],e=entries[0],d=e?.payload;
    requireThat(entries.length===1&&e.revision===1&&id(e.event_id)&&e.idempotency_key===want.token&&
      d?.schema===RECORD_SCHEMA&&d.objectId===objectId&&sameScope(d)&&
      d.kind===want.kind&&d.artifactId===want.artifactId&&d.artifactSha256===want.sha256&&
      id(d.operationId)&&d.sourceKind===(want.kind==='TASK'?'ORIGINAL_SIGNED_TASK':'ORIGINAL_COMPANY_WORKAREA'),code);
  }
  const selected=[];
  let task=null,bytes=0;
  for(const [objectId,want] of requested){
    const row=(await kernel.getObject(workspaceId,objectId))?.object;
    const d=row?.data;
    requireThat(row?.object_id===objectId&&d&&
      Object.keys(d).sort().join(',')===
        'artifactId,executorId,kind,mimeType,operationId,organizationId,schema,sha256,sourceKind,taskId,taskPackageSha256,taskRevisionId,text,workspaceId'&&
      sameScope(d)&&d.kind===want.kind&&d.artifactId===want.artifactId&&d.sha256===want.sha256&&
      d.sourceKind===(want.kind==='TASK'?'ORIGINAL_SIGNED_TASK':'ORIGINAL_COMPANY_WORKAREA'),code);
    const observed=await verifyCompanyWorkRecord(row,{workspaceId,organizationId,eventIndex});
    const evidence={object:structuredClone(row),events:[structuredClone(eventIndex.get(objectId)[0])]};
    // Bound complete evidence, not an excerpt; a caller must reduce the
    // explicit selection rather than silently truncating a material.
    bytes+=new TextEncoder().encode(JSON.stringify(evidence)).byteLength;
    requireThat(bytes<=MATERIAL_EVIDENCE_BYTES,'T3_COMPANY_TASK_MATERIAL_SELECTION_TOO_LARGE');
    if(want.kind==='TASK')task={record:observed,evidence};
    else selected.push({record:observed,evidence});
  }
  const after=await kernel.getWorkspace(workspaceId);
  requireThat(after?.workspace_id===workspaceId&&after.deleted_at==null&&after.updated_at===before.updated_at,code);
  requireThat(task!==null&&selected.length===selection.length,code);
  selected.sort((a,b)=>a.record.objectId.localeCompare(b.record.objectId));
  // Bind complete original evidence; property ordering on the wire is immaterial.
  const canonical=value=>JSON.stringify(value,(_key,v)=>
    v&&typeof v==='object'&&!Array.isArray(v)?
      Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  const selectionDigest=await sha256Text(canonical([
    'IWXA_T3_COMPANY_TASK_MATERIAL_SOURCE/1',identity,task.evidence,
    selected.map(x=>x.evidence)]));
  return { ...identity,task,selected,selectionDigest,originalKernelReadback:true,
    signedReceiptVerified:false };
}

// Trusted native task-scoped readback over the SAME original Object/Event
// owner. The caller must obtain these exact bindings from current signed
// Task readback and live original grants. This function does not grant
// authority, accept a Result, or infer authority from department labels.
export async function readOriginalCompanyManagementTaskWorkspace({
  kernel,organizationId,workspaceId,actorId,registryDigest,taskBindings
}={}){
  const fields=['taskId','executorId','taskRevisionId','taskPackageSha256'];
  requireThat([organizationId,workspaceId,actorId].every(id)&&
    !workspaceId.startsWith('workspace:registry:')&&hex(registryDigest)&&
    Array.isArray(taskBindings)&&taskBindings.length<=256&&
    kernel?.sessionInfo?.contract_version==='1.3.0'&&
    typeof kernel.hasOperation==='function'&&
    ['getWorkspace','getObject','listEventsSince'].every(method=>
      typeof kernel[method]==='function'&&kernel.hasOperation('t1.'+method)),
    'T3_MANAGEMENT_TASK_SCOPE_INVALID');
  const bindings=new Map();
  for(const t of taskBindings){
    requireThat(t&&typeof t==='object'&&!Array.isArray(t)&&
      Object.keys(t).length===fields.length&&fields.every(k=>Object.hasOwn(t,k))&&
      id(t.taskId)&&id(t.executorId)&&hex(t.taskRevisionId)&&hex(t.taskPackageSha256)&&
      !bindings.has(t.taskId),'T3_MANAGEMENT_TASK_SCOPE_INVALID');
    bindings.set(t.taskId,Object.fromEntries(fields.map(k=>[k,t[k]])));
  }
  const matches=d=>{const t=bindings.get(d?.taskId);return !!t&&
    d.organizationId===organizationId&&d.workspaceId===workspaceId&&
    fields.every(k=>d[k]===t[k]);};
  const canonical=[...bindings.values()].sort((a,b)=>a.taskId.localeCompare(b.taskId))
    .map(t=>fields.map(k=>t[k]));
  const taskScopeDigest=await sha256Text(JSON.stringify([
    'IWXA_T3_MANAGEMENT_TASK_SCOPE/1',organizationId,workspaceId,actorId,registryDigest,canonical]));
  const before=await kernel.getWorkspace(workspaceId);
  requireThat(before?.workspace_id===workspaceId&&before.deleted_at==null,
    'T3_COMPANY_READBACK_WORKSPACE_MISSING');
  // The original event inventory is metadata. Never retrieve an unrelated
  // Object or an analysis without an exact signed Task binding.
  const events=bindings.size?await kernel.listEventsSince(workspaceId):[];
  requireThat(Array.isArray(events)&&events.every(event=>event?.workspace_id===workspaceId),
    'T3_COMPANY_READBACK_SCOPE_CHANGED');
  const eventIndex=new Map(),selected=new Set();
  for(const event of events){
    if(event.event_type!=='iwxa.company.work-record.committed')continue;
    const entries=eventIndex.get(event.object_id)??[];
    entries.push(event);eventIndex.set(event.object_id,entries);
    const data=event.payload;
    if(!matches(data))continue;
    requireThat(data.schema===RECORD_SCHEMA&&KINDS.has(data.kind)&&
      id(data.artifactId)&&id(data.operationId)&&hex(data.artifactSha256)&&
      id(event.event_id)&&event.revision===1&&!selected.has(event.object_id),
      'T3_MANAGEMENT_TASK_SCOPE_RECORD_INVALID');
    const token=await sha256Text(JSON.stringify(companyWorkRecordKeyParts(data)));
    requireThat(event.object_id==='company:work:'+token&&data.objectId===event.object_id&&
      event.idempotency_key===token,'T3_COMPANY_READBACK_EVENT_MISMATCH');
    selected.add(event.object_id);
  }
  const records=[];
  for(const objectId of selected){
    const row=(await kernel.getObject(workspaceId,objectId))?.object;
    requireThat(row?.object_id===objectId&&matches(row.data),
      'T3_MANAGEMENT_TASK_SCOPE_RECORD_INVALID');
    records.push(await verifyCompanyWorkRecord(row,{workspaceId,organizationId,eventIndex}));
  }
  const after=await kernel.getWorkspace(workspaceId);
  requireThat(after?.workspace_id===workspaceId&&after.deleted_at==null&&
    typeof before.updated_at==='string'&&after.updated_at===before.updated_at,
    'T3_COMPANY_READBACK_WORKSPACE_CHANGED');
  records.sort((a,b)=>a.objectId.localeCompare(b.objectId));
  return Object.freeze({workspaceId,originalKernelReadback:true,checkedImportedObjects:null,
    taskScopeDigest,records:Object.freeze(records),managementAnalyses:Object.freeze([]),
    signedReceiptVerified:false});
}

// Original T2's atomic importer skips byte-equivalent existing objects and
// deduplicates identical event IDs. Never interpret a conflicting skip as
// success, and never accept an overwrite of an immutable company record.
export function completeCompanyMergePlan(preview,plan,workspaceId){
  return id(workspaceId)&&plan?.mode==='merge'&&plan.target_workspace===workspaceId&&
    (plan.conflict??'fail')==='fail'&&plan.include_workspaces?.length===1&&
    plan.include_workspaces[0]===workspaceId&&!(plan.include_objects?.length)&&
    plan.include_history===true&&plan.include_relations===true&&plan.include_assets===true&&
    preview?.workspaces?.length===1&&preview.workspaces[0]?.workspace_id===workspaceId&&
    Array.isArray(preview.objects)&&preview.objects.every(row=>
      row.workspace_id===workspaceId&&Number.isSafeInteger(row.incoming_revision)&&
      row.incoming_revision>=1&&row.conflict===false&&
      (row.local_revision===null||
        (row.data_equal===true&&row.local_revision===row.incoming_revision)));
}
export function validateCompanyMergeReceipt(preview,plan,receipt){
  const issues=[];
  const counts=receipt?.applied,allowed=preview?.included;
  const keys=['workspaces','objects_inserted','objects_updated','objects_skipped',
    'events','relations','assets','schemas_inserted','schemas_reused','schemas_rejected'];
  if(!completeCompanyMergePlan(preview,plan,plan?.target_workspace)||
     !allowed||!counts||keys.some(k=>!Number.isSafeInteger(counts[k])||counts[k]<0)||
     receipt.cancelled===true||receipt.mode!=='merge'||receipt.conflict_policy!=='fail'||
     !Array.isArray(receipt.skipped_conflicts)||receipt.skipped_conflicts.length!==0||
     Object.keys(receipt.workspace_id_map??{}).length!==1||
     receipt.workspace_id_map[plan.target_workspace]!==plan.target_workspace){
    return ['Квитанция не подтверждает полный корпоративный импорт без замены записей.'];
  }
  const identical=preview.objects.filter(row=>row.local_revision!==null&&row.data_equal===true).length;
  if(allowed.objects!==preview.objects.length||counts.objects_skipped!==identical||
     counts.objects_inserted!==allowed.objects-identical||counts.objects_updated!==0)
    issues.push('Не подтверждено сохранение всех новых и ранее полученных рабочих записей.');
  // The original importer compares the complete event on duplicate IDs
  // inside its transaction. A lower event INSERT counter is not a loss
  // when a prior identical event exists. Work record events are then read
  // back independently, not inferred from this counter.
  if(counts.events>allowed.events||counts.relations!==allowed.relations||
     counts.assets!==allowed.assets||counts.schemas_rejected!==0)
    issues.push('Квитанция не соответствует составу исходного архива.');
  return Object.freeze(issues);
}

// Management queue over the SAME verified company Object/Event readback.
// A row is evidence of a locally readable work record, not a manager's
// acceptance, a live execution heartbeat, or a new Task/Result store.
// Multiple revisions are deliberately not ordered by their SHA-256 IDs.
export async function projectCompanyManagementQueue(readback,{
  organizationId,workspaceId,offset=0,filter='ALL',executorId=null,
  executorOffset=0,taskId=null,recordOffset=0,analysisOffset=0,expectedSourceDigest=null
}={}){
  const statusKeys=['REVISION_REVIEW','TASK_MISSING','RESULT_PRESENT','TASK_PRESENT'];
  const size=16,detailSize=12;
  requireThat(id(organizationId)&&id(workspaceId)&&
    readback?.workspaceId===workspaceId&&readback.originalKernelReadback===true&&
    readback.signedReceiptVerified===false&&Array.isArray(readback.records)&&
    ['ALL',...statusKeys].includes(filter)&&(executorId===null||id(executorId))&&
    (taskId===null||id(taskId))&&(expectedSourceDigest===null||hex(expectedSourceDigest))&&
    [offset,executorOffset,recordOffset,analysisOffset].every(n=>Number.isSafeInteger(n)&&n>=0)&&analysisOffset%detailSize===0,
    'T3_MANAGEMENT_QUEUE_INPUT_INVALID');
  const taskScopeDigest=readback.taskScopeDigest;
  requireThat(taskScopeDigest===undefined||hex(taskScopeDigest)&&
    (readback.managementAnalyses??[]).length===0,'T3_MANAGEMENT_QUEUE_TASK_SCOPE_INVALID');
  const rows=[...readback.records].sort((a,b)=>String(a.objectId).localeCompare(String(b.objectId)));
  const tasks=new Map(),seen=new Set();
  for(const r of rows){
    requireThat(r.organizationId===organizationId&&r.workspaceId===workspaceId&&
      [r.objectId,r.eventId,r.executorId,r.taskId,r.artifactId].every(id)&&
      [r.taskRevisionId,r.taskPackageSha256,r.sha256].every(hex)&&
      KINDS.has(r.kind)&&typeof r.text==='string'&&!seen.has(r.objectId),
      'T3_MANAGEMENT_QUEUE_SOURCE_INVALID');
    seen.add(r.objectId);
    let task=tasks.get(r.taskId);
    if(!task){task={taskId:r.taskId,variants:new Map(),rows:[],executors:new Set()};tasks.set(r.taskId,task);}
    const key=JSON.stringify([r.taskRevisionId,r.taskPackageSha256,r.executorId]);
    let v=task.variants.get(key);
    if(!v){v={taskRevisionId:r.taskRevisionId,taskPackageSha256:r.taskPackageSha256,
      executorId:r.executorId,taskCount:0,resultCount:0};task.variants.set(key,v);}
    if(r.kind==='TASK')v.taskCount++;
    if(r.kind==='RESULT')v.resultCount++;
    task.rows.push(r);task.executors.add(r.executorId);
  }
  const analyses=[...(readback.managementAnalyses??[])].sort((a,b)=>String(a.objectId).localeCompare(String(b.objectId)));
  for(const a of analyses){
    requireThat(a.organizationId===organizationId&&a.workspaceId===workspaceId&&
      id(a.objectId)&&id(a.eventId)&&id(a.personId)&&id(a.agentTaskId)&&id(a.resultId)&&
      hex(a.contentSha256)&&typeof a.title==='string'&&Number.isSafeInteger(a.sourceCount)&&
      a.sourceCount>=0&&a.sourceCount<=8&&!seen.has(a.objectId),'T3_MANAGEMENT_QUEUE_SOURCE_INVALID');
    seen.add(a.objectId);
  }
  const sourceDigest=await sha256Text(JSON.stringify([organizationId,workspaceId,
    rows.map(r=>[r.objectId,r.eventId,r.taskId,r.taskRevisionId,r.taskPackageSha256,
      r.executorId,r.kind,r.artifactId,r.sha256]),
    analyses.map(a=>[a.objectId,a.eventId,a.personId,a.agentTaskId,a.resultId,a.contentSha256]),
    ...(taskScopeDigest===undefined?[]:[taskScopeDigest])]));
  const base={schema:'IWXA_T3_COMPANY_MANAGEMENT_QUEUE/1',organizationId,workspaceId,sourceDigest,
    ...(taskScopeDigest===undefined?{}:{taskScopeDigest}),
    originalKernelReadback:true,signedReceiptVerified:false,completeOrganizationInventory:false,
    executionStateVerified:false};
  if(expectedSourceDigest!==null&&expectedSourceDigest!==sourceDigest)
    return Object.freeze({...base,status:'SOURCE_CHANGED'});
  // Keep exact UTF-16 bounds used by native IPC and never split a
  // surrogate pair at the end of a bounded Russian/Unicode excerpt.
  const clipped=(s,max)=>s.slice(0,max).replace(/[\uD800-\uDBFF]$/,'');
  const excerpt=(s,max)=>clipped(s.trim().replace(/\s+/g,' '),max);
  const inventory=[],counts=Object.fromEntries(statusKeys.map(k=>[k,0]));
  const executors=new Map();
  for(const task of tasks.values()){
    const variants=[...task.variants.values()],r=task.rows;
    const taskCount=r.filter(x=>x.kind==='TASK').length,resultCount=r.filter(x=>x.kind==='RESULT').length;
    const status=variants.length!==1||taskCount>1?'REVISION_REVIEW':
      taskCount===0?'TASK_MISSING':resultCount>0?'RESULT_PRESENT':'TASK_PRESENT';
    counts[status]++;
    // Never attribute another holder's task/result to a person. Ambiguous
    // tasks are counted in a separate bucket, not as several assignments.
    const owner=task.executors.size===1?[...task.executors][0]:null;
    if(owner!==null){
      let e=executors.get(owner);
      if(!e){e={executorId:owner,observedTasks:0,resultPresent:0,needsEvidenceReview:0};executors.set(owner,e);}
      e.observedTasks++;
      if(status==='RESULT_PRESENT')e.resultPresent++;
      if(status==='REVISION_REVIEW'||status==='TASK_MISSING')e.needsEvidenceReview++;
    }
    const unambiguous=taskCount===1&&variants.length===1?r.find(x=>x.kind==='TASK'):null;
    inventory.push({taskId:task.taskId,executorId:owner,status,
      title:unambiguous?excerpt(unambiguous.text,160):'',
      taskCount,resultCount,recordCount:r.length,variantCount:variants.length,
      taskRevisionId:variants.length===1?variants[0].taskRevisionId:null,
      taskPackageSha256:variants.length===1?variants[0].taskPackageSha256:null});
  }
  inventory.sort((a,b)=>statusKeys.indexOf(a.status)-statusKeys.indexOf(b.status)||a.taskId.localeCompare(b.taskId));
  const people=[...executors.values()].sort((a,b)=>b.needsEvidenceReview-a.needsEvidenceReview||
    b.observedTasks-a.observedTasks||a.executorId.localeCompare(b.executorId));
  const matching=inventory.filter(r=>(filter==='ALL'||r.status===filter)&&
    (executorId===null||r.executorId===executorId));
  requireThat((offset===0||offset<matching.length)&&(executorOffset===0||executorOffset<people.length)&&
    (analysisOffset===0||analysisOffset<analyses.length),
    'T3_MANAGEMENT_QUEUE_OFFSET_INVALID');
  let selected=null;
  if(taskId!==null){
    const task=tasks.get(taskId),row=matching.find(r=>r.taskId===taskId);
    requireThat(task&&row&&(recordOffset===0||recordOffset<task.rows.length),
      'T3_MANAGEMENT_QUEUE_SELECTION_INVALID');
    const sorted=[...task.rows].sort((a,b)=>a.taskRevisionId.localeCompare(b.taskRevisionId)||
      a.taskPackageSha256.localeCompare(b.taskPackageSha256)||a.executorId.localeCompare(b.executorId)||
      (a.kind==='TASK'?0:1)-(b.kind==='TASK'?0:1)||a.objectId.localeCompare(b.objectId));
    selected={taskId,recordOffset,totalRecords:sorted.length,
      records:sorted.slice(recordOffset,recordOffset+detailSize).map(r=>({
        objectId:r.objectId,eventId:r.eventId,executorId:r.executorId,taskRevisionId:r.taskRevisionId,
        taskPackageSha256:r.taskPackageSha256,kind:r.kind,artifactId:r.artifactId,sha256:r.sha256,
        excerpt:r.kind==='HISTORY'&&r.artifactId.startsWith('result-carrier:')?
          'Подписанный исходный Result (.iwxa)':clipped(r.text,600),
        textTruncated:r.kind==='HISTORY'&&r.artifactId.startsWith('result-carrier:')||r.text.length>600}))};
  }else requireThat(recordOffset===0,'T3_MANAGEMENT_QUEUE_SELECTION_INVALID');
  return Object.freeze({...base,status:'CURRENT_LOCAL_READBACK',counts:{
    tasks:inventory.length,records:rows.length,executors:people.length,
    ambiguousExecutorTasks:inventory.filter(r=>r.executorId===null).length,
    ...counts},filter,executorId,offset,pageSize:size,matchingTasks:matching.length,
    rows:matching.slice(offset,offset+size),executorOffset,executorTotal:people.length,
    executors:people.slice(executorOffset,executorOffset+size),selected,
    managementAnalyses:Object.freeze({total:analyses.length,offset:analysisOffset,rows:Object.freeze(analyses.slice(analysisOffset,analysisOffset+detailSize).map(a=>Object.freeze({
      objectId:a.objectId,eventId:a.eventId,personId:a.personId,agentTaskId:a.agentTaskId,resultId:a.resultId,
      contentSha256:a.contentSha256,sourceCount:a.sourceCount,title:excerpt(a.title,240),titleTruncated:a.title.length>240})))})});
}
