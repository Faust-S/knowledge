// Native composition of the existing Agent calculation reader, PERSONAL
// Access and original T2 Kernel. No Store, ledger, signer or model call.
import {createHash} from 'node:crypto';
import {canonicalStringify} from '../persistence/canonical-codec.mjs';
import {createSubjectKernelBinding} from './subject-access-binding.mjs';
import {saveOriginalPersonalWorkflowDraft} from './workspace-method-personal-draft.mjs';
import {ATLAS_CALCULATION_MATERIAL_SCHEMA as SCHEMA,
 ATLAS_CALCULATION_MATERIAL_VERSION as VERSION,
 ATLAS_CALCULATION_MATERIAL_EVENT as EVENT,
 ATLAS_CALCULATION_MATERIAL_PREFIX as PREFIX,
 ATLAS_CALCULATION_MATERIAL_KIND as KIND,
 ATLAS_MATERIAL_OPERATIONS as OPERATIONS} from './atlas-calculation-material-contract.mjs';

const hex=/^[a-f0-9]{64}$/;
const id=/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/;
const trr=/^TRR-[A-Za-z0-9_-]{1,100}$/;
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex');
const canonical=canonicalStringify;
const equal=(a,b)=>canonical(a)===canonical(b);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
const check=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{code});};
const labels=Object.freeze({
 'portfolio.schedule':'График портфеля','portfolio.resources':'Ресурсы портфеля',
 'project.inspect':'Состояние проекта','project.forecast':'Прогноз проекта',
 'project.recovery':'Варианты восстановления плана','resource.inspect':'Загрузка ресурса',
 'resource.compare':'Сравнение вариантов использования ресурса',
});
const scopeFields=['kind','context_id','actor_id','principal_id','role_id','realm_id',
 'audience','resource','purpose','workspace_id','organization_id','scope_revision'];
const scope=c=>canonical(scopeFields.map(k=>c?.[k]));
const bindingFields=['subjectKind','sourceWorkspaceId','agentWorkspaceId','contextEpoch'];
const acceptedFields=['taskId','snapshotId','sourcePath','sha256','receiptId'];
const acceptedRef=value=>exact(value,acceptedFields)&&
 /^TASK-[A-Za-z0-9_-]{1,80}$/.test(value.taskId??'')&&
 /^CSN-[A-Za-z0-9_-]{1,100}$/.test(value.snapshotId??'')&&
 trr.test(value.receiptId??'')&&hex.test(value.sha256??'')&&
 typeof value.sourcePath==='string'&&/^attachments\/[0-9]{2}-tool-read-TRR-[A-Za-z0-9_-]{1,100}\.txt$/.test(value.sourcePath)&&
 value.sourcePath.endsWith('-tool-read-'+value.receiptId+'.txt');
const graphId=/^[A-Za-z0-9_.:-]{1,160}$/;
const graphRef=value=>exact(value,['executionId','nodeId','graphDigest','artifactDigest'])&&
 graphId.test(value.executionId??'')&&graphId.test(value.nodeId??'')&&
 hex.test(value.graphDigest??'')&&hex.test(value.artifactDigest??'');
const savedRef=value=>exact(value,['objectId','receiptId','sha256'])&&
 typeof value.objectId==='string'&&value.objectId.startsWith(PREFIX)&&hex.test(value.objectId.slice(PREFIX.length))&&
 trr.test(value.receiptId??'')&&hex.test(value.sha256??'');
const rawSelection=value=>exact(value,['receiptId','data'])||
 (exact(value,['savedSource'])&&savedRef(value.savedSource))||
 (exact(value,['acceptedSource'])&&acceptedRef(value.acceptedSource))||
 (exact(value,['graphSource'])&&graphRef(value.graphSource));


function buildMaterial(workspaceId,receiptId,data,observed){
 check(exact(observed,['sourceWorkspaceId','agentWorkspaceId','receiptId','outputDigest',
  'attachment','sha256','readOnly','currentPlanClaimed'])&&
  observed.sourceWorkspaceId===workspaceId&&observed.agentWorkspaceId==='personal'&&
  observed.receiptId===receiptId&&hex.test(observed.outputDigest??'')&&
  hex.test(observed.sha256??'')&&observed.readOnly===true&&observed.currentPlanClaimed===false,
  'T3_ATLAS_MATERIAL_NATIVE_READBACK_CHANGED');
 const attachment=observed.attachment;
 check(exact(attachment,['name','text'])&&attachment.name==='tool-read-'+receiptId+'.txt'&&
  typeof attachment.text==='string'&&attachment.text.trim()&&!attachment.text.includes('\0')&&
  Buffer.byteLength(attachment.text,'utf8')<=44000&&sha(attachment.text)===observed.sha256,
  'T3_ATLAS_MATERIAL_ATTACHMENT_CHANGED');
 // Agent verifies the original TRR using its own exact digest codec. Never
 // recalculate Python's receipt digest from JavaScript number serialization.
 // Independently ensure the exact verified text contains this same selection.
 let parsed;
 try{
  const start=attachment.text.indexOf('\n\n');
  check(start>=0,'T3_ATLAS_MATERIAL_ATTACHMENT_CHANGED');
  parsed=JSON.parse(attachment.text.slice(start+2));
 }catch{check(false,'T3_ATLAS_MATERIAL_ATTACHMENT_CHANGED');}
 check(equal(parsed,data)&&data.owner==='iwxa.atlas'&&data.status==='CALCULATED'&&
  data.readOnly===true&&data.liveNativeHead===false&&data.acceptanceConfirmed===false&&
  (data.mode==='VERIFIED_ARCHIVE_CALCULATION'||(data.mode==='VERIFIED_NATIVE_HEAD_CALCULATION'&&data.nativeHeadRechecked===true))&&
  data.workspace_id==='personal'&&OPERATIONS.includes(data.operation)&&
  /^[a-f0-9]{40}$/.test(data.atlas_source_commit??'')&&
  typeof data.source?.revision==='string'&&/^(0|[1-9][0-9]*)$/.test(data.source.revision),
  'T3_ATLAS_MATERIAL_CALCULATION_REQUIRED');
 return {schema:KIND,title:'Atlas. '+labels[data.operation],sourceWorkspaceId:workspaceId,
  agentWorkspaceId:'personal',receiptId,outputDigest:observed.outputDigest,
  sha256:observed.sha256,operation:data.operation,atlasSourceCommit:data.atlas_source_commit,
  atlasRevision:data.source.revision,currentPlanClaimed:false,attachment:structuredClone(attachment)};
}
function commandFor(workspaceId,data){
 const key=sha(canonical([workspaceId,data.receiptId]));
 return {workspace_id:workspaceId,idempotency_key:key,
  object:{object_id:PREFIX+key,schema_id:SCHEMA,schema_version:VERSION,base_revision:0,data},
  relation_puts:[],relation_deletes:[],
  event:{event_type:EVENT,payload:{receiptId:data.receiptId,
   outputDigest:data.outputDigest,sha256:data.sha256,operation:data.operation}}};
}
export function createTrustedPersonalAtlasMaterialOwner({
 kernel,selectSignedAccess,workspaceId,isHostActive,personalComposer,personalTaskOwner,confirmPersonalDraft=null,clock=Date.now,
}={}){
 check(id.test(workspaceId??'')&&typeof isHostActive==='function'&&typeof clock==='function'&&
  typeof selectSignedAccess==='function'&&kernel?.sessionInfo?.contract_version==='1.3.0'&&
  kernel.sessionInfo.service_id==='iwxa.personal-agent.workspace'&&
  ['getWorkspace','getObject','listEventsSince','commitObjectGraph'].every(m=>
   typeof kernel[m]==='function'&&kernel.hasOperation('t1.'+m))&&
  typeof personalComposer?.currentBinding==='function'&&
  typeof personalTaskOwner?.readAtlasCalculationMaterial==='function',
  'T3_ATLAS_MATERIAL_ORIGINAL_OWNER_REQUIRED');
 const active=()=>check(isHostActive()===true,'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
 const binding=async()=>{
  active();const b=structuredClone(await personalComposer.currentBinding());active();
  check(exact(b,bindingFields)&&b.subjectKind==='PERSONAL'&&
   b.sourceWorkspaceId===workspaceId&&b.agentWorkspaceId==='personal'&&hex.test(b.contextEpoch??''),
   'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  return b;
 };
 function validScope(c){
  check(c?.kind==='PERSONAL'&&c.organization_id===null&&
   c.workspace_id===workspaceId&&c.resource===workspaceId&&
   typeof c.actor_id==='string'&&c.actor_id===c.principal_id,
   'T3_ATLAS_MATERIAL_PERSONAL_SCOPE_REQUIRED');
  return scope(c);
 }
 async function getAccess(operation,identity,requiredAction){
  active();const access=await selectSignedAccess('t1.'+operation);
  check(typeof access?.currentContext==='function','T3_ATLAS_MATERIAL_SIGNED_ACCESS_REQUIRED');
  const first=await access.currentContext(),observed=validScope(first);
  check(identity===null||identity===observed,'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  const guard=async()=>{
   active();const current=await access.currentContext();active();
   check(validScope(current)===observed&&current.grant_id===first.grant_id,
    'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
   return current;
  };
  return {identity:observed,grant:first.grant_id,guard,access:{
   currentContext:guard,
   actionFor:async op=>{const action=await access.actionFor(op);
    check(action===requiredAction,'T3_ATLAS_MATERIAL_SIGNED_ACCESS_REQUIRED');return action;},
   operationDigest:args=>access.operationDigest(args),
   authorize:request=>access.authorize(request),
   verifyDecisionBinding:(request,decision)=>access.verifyDecisionBinding(request,decision),
  }};
 }
 let busy=false;
 // Only a live, possibly dispatched command is tracked. Kernel's own
 // deterministic idempotency key remains the durable authority on restart.
 const uncertain=new Set();
 const acceptedAvailable=['listAcceptedTasks','listAcceptedAtlasMaterials','readAcceptedAtlasMaterial']
  .every(name=>typeof personalTaskOwner[name]==='function');
 const savedAvailable=typeof personalTaskOwner.readStoredAtlasMaterial==='function';
 const draftAvailable=typeof personalComposer.composerDraft==='function'&&typeof confirmPersonalDraft==='function';
 const graphAvailable=['listAtlasGraphExecutions','listAtlasGraphMaterials','readGraphAtlasMaterial']
  .every(name=>typeof personalTaskOwner[name]==='function');
 async function prepare(input){
  const accepted=input.acceptedSource,graph=input.graphSource,saved=input.savedSource;
  check(saved!==undefined?(savedAvailable&&savedRef(saved)&&saved.objectId===PREFIX+sha(canonical([workspaceId,saved.receiptId]))):
   graph!==undefined?(graphAvailable&&graphRef(graph)):
   accepted!==undefined?(acceptedAvailable&&acceptedRef(accepted)):
   (trr.test(input.receiptId??'')&&input.data!==null&&typeof input.data==='object'&&!Array.isArray(input.data)),
   'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const b=await binding(),read=await getAccess('getObject',null,'workspace.read');
  const reader=createSubjectKernelBinding({kernel,access:read.access,clock,isHostActive});
  const ws=await reader.getWorkspace(workspaceId);
  check(ws?.workspace_id===workspaceId&&ws.deleted_at==null,'T3_ATLAS_MATERIAL_WORKSPACE_REQUIRED');
  let selected,observed,receiptId;
  if(saved!==undefined){
   // The original saved Object is the address, not an old Graph or Task
   // catalogue. Re-attest its original attachment bytes in Agent.
   const original=await reader.getObject(workspaceId,saved.objectId);
   const o=original?.object;
   check(o?.workspace_id===workspaceId&&o.object_id===saved.objectId&&
    o.schema_id===SCHEMA&&o.schema_version===VERSION&&o.revision===1&&
    o.deleted!==true&&o.deleted_at==null&&o.data?.receiptId===saved.receiptId&&
    o.data?.sha256===saved.sha256&&exact(o.data?.attachment,['name','text'])&&
    o.data.attachment.name==='tool-read-'+saved.receiptId+'.txt'&&
    typeof o.data.attachment.text==='string'&&Buffer.byteLength(o.data.attachment.text,'utf8')<=44000&&
    sha(o.data.attachment.text)===saved.sha256,'T3_ATLAS_MATERIAL_OBJECT_CHANGED');
   const result=await personalTaskOwner.readStoredAtlasMaterial(structuredClone(o.data.attachment),b);
   check(exact(result,['material','data'])&&result.material?.receiptId===saved.receiptId&&
    result.material?.sha256===saved.sha256&&equal(result.material.attachment,o.data.attachment),
    'T3_ATLAS_MATERIAL_NATIVE_READBACK_CHANGED');
   selected=result.data;observed=result.material;receiptId=saved.receiptId;
  }else if(graph!==undefined){
   const result=await personalTaskOwner.readGraphAtlasMaterial(graph,b);
   check(exact(result,['material','data'])&&trr.test(result.material?.receiptId??''),
    'T3_ATLAS_MATERIAL_NATIVE_READBACK_CHANGED');
   selected=result.data;observed=result.material;receiptId=observed.receiptId;
  }else if(accepted!==undefined){
   const result=await personalTaskOwner.readAcceptedAtlasMaterial(accepted,b);
   check(exact(result,['material','data'])&&result.material?.sha256===accepted.sha256,
    'T3_ATLAS_MATERIAL_NATIVE_READBACK_CHANGED');
   selected=result.data;observed=result.material;receiptId=accepted.receiptId;
  }else{
   selected=input.data;receiptId=input.receiptId;
   observed=await personalTaskOwner.readAtlasCalculationMaterial(receiptId,selected,b);
  }
  const data=buildMaterial(workspaceId,receiptId,selected,observed);
  const command=commandFor(workspaceId,data);
  const current=async()=>{
   await read.guard();check(equal(await binding(),b),'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  };
  await current();
  return {reader,read,b,current,command,
   digest:sha(canonical({binding:b,command,...(accepted?{acceptedSource:accepted}:{}),...(graph?{graphSource:graph}:{}),...(saved?{savedSource:saved}:{})}))};
 }
 async function observe(p){
  const {command,reader}=p,objectId=command.object.object_id;
  let result;
  try{result=await reader.getObject(workspaceId,objectId);}
  catch(e){if(e?.code!=='OBJECT_NOT_FOUND')throw e;result=null;}
  await p.current();
  if(result==null)return null;
  const o=result.object;
  check(o?.workspace_id===workspaceId&&o.object_id===objectId&&
   o.schema_id===SCHEMA&&o.schema_version===VERSION&&o.revision===1&&
   o.deleted!==true&&o.deleted_at==null&&equal(o.data,command.object.data),
   'T3_ATLAS_MATERIAL_OBJECT_CHANGED');
  const events=await reader.listEventsSince(workspaceId);
  const matching=events.filter(e=>e.object_id===objectId);
  check(matching.length===1&&matching[0].workspace_id===workspaceId&&
   matching[0].revision===1&&matching[0].idempotency_key===command.idempotency_key&&
   matching[0].event_type===EVENT&&equal(matching[0].payload,command.event.payload)&&
   id.test(matching[0].event_id??''),'T3_ATLAS_MATERIAL_EVENT_CHANGED');
  await p.current();
  return {objectId,revision:1,eventId:matching[0].event_id};
 }
 function receipt(p,seen,alreadyCommitted){
  const data=p.command.object.data;
  return Object.freeze({state:'SAVED',workspaceId,...seen,receiptId:data.receiptId,
   outputDigest:data.outputDigest,sha256:data.sha256,alreadyCommitted,
   originalKernelReadback:true,currentPlanClaimed:false});
 }
 async function preview(raw){
  check(rawSelection(raw),'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const input=structuredClone(raw),p=await prepare(input),seen=await observe(p);
  check(!input.savedSource||seen!==null,'T3_ATLAS_MATERIAL_SAVED_SOURCE_REQUIRED');
  const data=p.command.object.data;
  return Object.freeze({state:seen?'ALREADY_SAVED':uncertain.has(p.command.object.object_id)?
   'OUTCOME_UNKNOWN':'READY_TO_SAVE',workspaceId,objectId:p.command.object.object_id,
   title:data.title,receiptId:data.receiptId,sha256:data.sha256,
   atlasRevision:data.atlasRevision,operation:data.operation,candidateDigest:p.digest,
   originalText:data.attachment.text,
   currentPlanClaimed:false,requiresConfirmation:!seen});
 }
 async function save(raw){
  check((exact(raw,['receiptId','data','expectedCandidateDigest','confirm'])||
    (exact(raw,['acceptedSource','expectedCandidateDigest','confirm'])&&acceptedRef(raw.acceptedSource))||
    (exact(raw,['graphSource','expectedCandidateDigest','confirm'])&&graphRef(raw.graphSource)))&&
   raw.confirm===true&&hex.test(raw.expectedCandidateDigest??'')&&!busy,
   'T3_ATLAS_MATERIAL_CONFIRMATION_REQUIRED');
  const input=structuredClone(raw);busy=true;
  let dispatched=false,objectId=null;
  try{
   const p=await prepare(input);
   check(p.digest===input.expectedCandidateDigest,'T3_ATLAS_MATERIAL_PREVIEW_CHANGED');
   objectId=p.command.object.object_id;
   let seen=await observe(p);
   if(seen){uncertain.delete(objectId);return receipt(p,seen,true);}
   check(!uncertain.has(objectId),'T3_ATLAS_MATERIAL_OUTCOME_UNKNOWN');
   const write=await getAccess('commitObjectGraph',p.read.identity,'object.write');
   check(write.grant!==p.read.grant,'T3_ATLAS_MATERIAL_SEPARATE_ACTION_REQUIRED');
   await p.current();await write.guard();
   const writer=createSubjectKernelBinding({kernel,access:write.access,clock,isHostActive,
    atlasMaterialPrecondition:({command,context})=>isHostActive()===true&&
     validScope(context)===p.read.identity&&equal(command,p.command),
    onCommitObjectGraphDispatch:()=>{dispatched=true;}});
   await writer.commitObjectGraph(p.command);
   seen=await observe(p);
   check(seen!==null,'T3_ATLAS_MATERIAL_WRITE_READBACK_REQUIRED');
   uncertain.delete(objectId);return receipt(p,seen,false);
  }catch(e){
   if(dispatched&&objectId!==null){uncertain.add(objectId);if(e&&typeof e==='object')e.outcome='UNKNOWN';}
   throw e;
  }finally{busy=false;}
 }
 async function recover(raw){
  check(rawSelection(raw),'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const p=await prepare(structuredClone(raw)),seen=await observe(p);
  if(seen){uncertain.delete(p.command.object.object_id);return receipt(p,seen,true);}
  return Object.freeze({state:'OUTCOME_UNKNOWN',workspaceId,
   objectId:p.command.object.object_id,originalKernelReadback:false,retrySafe:false});
 }
 // Reuse only the exact already-saved original calculation. The ordinary
 // Agent composer is the sole writer; no new Task or model call is implied.
 async function draftMaterial(raw,recoverOnly){
  check(draftAvailable&&!busy&&raw&&typeof raw==='object'&&!Array.isArray(raw),
   'T3_ATLAS_MATERIAL_DRAFT_UNAVAILABLE');
  const {expectedCandidateDigest,expectedObjectId,...rest}=structuredClone(raw);
  const selection={...rest};
  if(!recoverOnly){
   check(selection.confirm===true,'T3_ATLAS_MATERIAL_CONFIRMATION_REQUIRED');
   delete selection.confirm;
  }
  check(rawSelection(selection)&&hex.test(expectedCandidateDigest??'')&&
   typeof expectedObjectId==='string'&&expectedObjectId.startsWith(PREFIX)&&
   hex.test(expectedObjectId.slice(PREFIX.length)),'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  busy=true;
  try{
   const preparePlan=async()=>{
    const p=await prepare(selection);
    check(p.digest===expectedCandidateDigest&&p.command.object.object_id===expectedObjectId,
     'T3_ATLAS_MATERIAL_PREVIEW_CHANGED');
    const seen=await observe(p);
    check(seen!==null,'T3_ATLAS_MATERIAL_SAVED_SOURCE_REQUIRED');
    const data=p.command.object.data;
    return {p,plan:{workspaceId,nativeBinding:p.b,candidateDigest:p.digest,
     materialIdentity:{objectId:seen.objectId,receiptId:data.receiptId},
     draft:{text:'Проанализируй сохранённый расчёт Atlas. Объясни выводы, ограничения и возможные следующие действия. Не изменяй план. Учитывай, что это ранее сохранённая редакция, а не текущий план.',
      knowledge_sources:[],attachments:[structuredClone(data.attachment)]},counts:{materials:1}}};
   };
   const {p,plan}=await preparePlan();
   const guarded=async action=>{await p.current();const value=await action();await p.current();return value;};
   return await saveOriginalPersonalWorkflowDraft({plan,refreshPlan:async()=>(await preparePlan()).plan,
    composer:personalComposer,guarded,confirm:confirmPersonalDraft,recoverOnly});
  }finally{busy=false;}
 }
 // Derive an address-only paged catalogue from the original event journal.
 // No parallel index and no read of calculation content until selection.
 async function listSavedMaterials(raw){
  check(savedAvailable&&(exact(raw,['offset'])||exact(raw,['offset','expectedCatalogDigest']))&&
   Number.isSafeInteger(raw.offset)&&raw.offset>=0&&raw.offset%50===0&&
   (raw.offset===0?raw.expectedCatalogDigest===undefined:hex.test(raw.expectedCatalogDigest??'')),
   'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const b=await binding(),read=await getAccess('getObject',null,'workspace.read');
  const reader=createSubjectKernelBinding({kernel,access:read.access,clock,isHostActive});
  const ws=await reader.getWorkspace(workspaceId);
  check(ws?.workspace_id===workspaceId&&ws.deleted_at==null,'T3_ATLAS_MATERIAL_WORKSPACE_REQUIRED');
  const events=await reader.listEventsSince(workspaceId);
  const records=events.filter(e=>e.event_type===EVENT).map(e=>{
   const p=e.payload,key=sha(canonical([workspaceId,p?.receiptId??null]));
   check(e.workspace_id===workspaceId&&e.object_id===PREFIX+key&&e.idempotency_key===key&&
    e.revision===1&&id.test(e.event_id??'')&&exact(p,['receiptId','outputDigest','sha256','operation'])&&
    trr.test(p.receiptId??'')&&hex.test(p.outputDigest??'')&&hex.test(p.sha256??'')&&
    OPERATIONS.includes(p.operation)&&typeof e.occurred_at==='string'&&
    e.occurred_at.length<=40&&Number.isFinite(Date.parse(e.occurred_at)),
    'T3_ATLAS_MATERIAL_CATALOG_INVALID');
   return {source:{objectId:e.object_id,receiptId:p.receiptId,sha256:p.sha256},
    title:'Atlas. '+labels[p.operation],savedAt:e.occurred_at,eventId:e.event_id};
  });
  check(new Set(records.map(r=>r.source.objectId)).size===records.length&&
   new Set(records.map(r=>r.eventId)).size===records.length,'T3_ATLAS_MATERIAL_CATALOG_INVALID');
  records.sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt)||a.eventId.localeCompare(b.eventId));
  const digest=sha(canonical(records));
  check(raw.offset===0||raw.expectedCatalogDigest===digest,'T3_ATLAS_MATERIAL_CATALOG_CHANGED');
  check(raw.offset===0||raw.offset<records.length,'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  await read.guard();check(equal(await binding(),b),'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  return {workspaceId,offset:raw.offset,total:records.length,catalogDigest:digest,
   materials:records.slice(raw.offset,raw.offset+50).map(({eventId,...r})=>r)};
 }
 // Catalog is bounded and only the explicitly selected accepted Task is
 // opened. Return locators, not content, to the original Workspace UI.
 async function listAcceptedTasks(raw){
  check(acceptedAvailable&&exact(raw,[]),'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const b=await binding(),read=await getAccess('getObject',null,'workspace.read');
  const reader=createSubjectKernelBinding({kernel,access:read.access,clock,isHostActive});
  const ws=await reader.getWorkspace(workspaceId);
  check(ws?.workspace_id===workspaceId&&ws.deleted_at==null,'T3_ATLAS_MATERIAL_WORKSPACE_REQUIRED');
  const tasks=await personalTaskOwner.listAcceptedTasks(b);
  check(Array.isArray(tasks)&&tasks.length<=200&&new Set(tasks.map(r=>r?.taskId)).size===tasks.length&&
    tasks.every(r=>exact(r,['taskId','title'])&&/^TASK-[A-Za-z0-9_-]{1,80}$/.test(r.taskId??'')&&
     typeof r.title==='string'&&r.title.trim()&&r.title.length<=240),'T3_ATLAS_MATERIAL_CATALOG_INVALID');
  await read.guard();check(equal(await binding(),b),'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  return {workspaceId,tasks:structuredClone(tasks)};
 }
 async function listAcceptedMaterials(raw){
  check(acceptedAvailable&&exact(raw,['taskId'])&&/^TASK-[A-Za-z0-9_-]{1,80}$/.test(raw.taskId??''),
   'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const taskId=raw.taskId,b=await binding(),read=await getAccess('getObject',null,'workspace.read');
  const reader=createSubjectKernelBinding({kernel,access:read.access,clock,isHostActive});
  const ws=await reader.getWorkspace(workspaceId);
  check(ws?.workspace_id===workspaceId&&ws.deleted_at==null,'T3_ATLAS_MATERIAL_WORKSPACE_REQUIRED');
  const materials=await personalTaskOwner.listAcceptedAtlasMaterials(taskId,b);
  check(Array.isArray(materials)&&materials.length<=8&&materials.every(r=>acceptedRef(r)&&r.taskId===taskId)&&
   new Set(materials.map(r=>r.receiptId)).size===materials.length,'T3_ATLAS_MATERIAL_CATALOG_INVALID');
  await read.guard();check(equal(await binding(),b),'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  return {workspaceId,taskId,materials:structuredClone(materials)};
 }
 async function readGraphCatalog(readCatalog){
  const b=await binding(),read=await getAccess('getObject',null,'workspace.read');
  const reader=createSubjectKernelBinding({kernel,access:read.access,clock,isHostActive});
  const ws=await reader.getWorkspace(workspaceId);
  check(ws?.workspace_id===workspaceId&&ws.deleted_at==null,'T3_ATLAS_MATERIAL_WORKSPACE_REQUIRED');
  const result=await readCatalog(b);
  await read.guard();check(equal(await binding(),b),'T3_ATLAS_MATERIAL_CONTEXT_CHANGED');
  return result;
 }
 async function listGraphExecutions(raw){
  check(graphAvailable&&exact(raw,[]),'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const executions=await readGraphCatalog(b=>personalTaskOwner.listAtlasGraphExecutions(b));
  check(Array.isArray(executions)&&executions.length<=100&&
   executions.every(r=>exact(r,['executionId','graphId','graphDigest'])&&
    graphId.test(r.executionId??'')&&graphId.test(r.graphId??'')&&hex.test(r.graphDigest??''))&&
   new Set(executions.map(r=>r.executionId)).size===executions.length,'T3_ATLAS_MATERIAL_CATALOG_INVALID');
  return {workspaceId,executions:structuredClone(executions)};
 }
 async function listGraphMaterials(raw){
  check(graphAvailable&&exact(raw,['executionId','graphDigest'])&&
   graphId.test(raw.executionId??'')&&hex.test(raw.graphDigest??''),'T3_ATLAS_MATERIAL_SELECTION_INVALID');
  const {executionId,graphDigest}=raw;
  const materials=await readGraphCatalog(b=>personalTaskOwner.listAtlasGraphMaterials(executionId,graphDigest,b));
  check(Array.isArray(materials)&&materials.length<=128&&materials.every(r=>graphRef(r)&&
   r.executionId===executionId&&r.graphDigest===graphDigest)&&
   new Set(materials.map(r=>r.nodeId)).size===materials.length,'T3_ATLAS_MATERIAL_CATALOG_INVALID');
  return {workspaceId,executionId,graphDigest,materials:structuredClone(materials)};
 }
 return Object.freeze({preview,save,recover,...(draftAvailable?{createDraft:input=>draftMaterial(input,false),recoverDraft:input=>draftMaterial(input,true)}:{}),
  ...(savedAvailable?{listSavedMaterials}:{}),
  ...(acceptedAvailable?{listAcceptedTasks,listAcceptedMaterials}:{}),
  ...(graphAvailable?{listGraphExecutions,listGraphMaterials}:{})});
}
