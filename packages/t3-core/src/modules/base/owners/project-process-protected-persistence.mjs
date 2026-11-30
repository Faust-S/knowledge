// One physical persistence adapter for the original Project/Process owner.
// Same original K036 Object/Event storage; no IndexedDB, new Store, graph
// engine or qualification owner is constructed here. Production writes
// remain gated by the original immutable owner activation receipt.
// Node-only: existing native owner can supply a signed Kernel port.
import { createHash } from 'node:crypto';
import { CANONICAL_STORAGE_SCHEMA,OwnerWriteGateway } from '../../../persistence/canonical-persistence.mjs';
import { canonicalStringify,decodeCanonicalValue } from '../../../persistence/canonical-codec.mjs';
import { CanonicalInstant } from '../../../foundation/time.mjs';
import { projectProcessSourceBinding,assertProjectProcessSourceRecord } from './project-process-source-contract.mjs';
import { projectProcessSourceObjectId,createProjectProcessSourceReadOwner,ProjectProcessSourceOwner,projectProcessProtectedActivationGateStatus } from './project-process-source-owner.mjs';
import { PROJECT_PROCESS_PROTECTED_SCHEMA_IDS } from './project-process-protected-declarations.mjs';

const ownerId='iwxa.project-process.owner';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sameWire=(left,right)=>canonicalStringify(decodeCanonicalValue(left))===canonicalStringify(decodeCanonicalValue(right));
function fail(code,message){throw Object.assign(new Error(message),{code});}
const invariant=(condition,message)=>{if(!condition)fail('PROJECT_PROCESS_PROTECTED_INTEGRITY',message);};
function identity(family,objectId,workspaceId){
  invariant(typeof objectId==='string','logical object identity required');
  const parts=objectId.split(':');
  invariant(parts.length===3,'malformed scoped logical identity');
  const [kind,encodedWorkspace,encodedId]=parts;
  const localId=decodeURIComponent(encodedId),scope=decodeURIComponent(encodedWorkspace);
  invariant(projectProcessSourceBinding(kind).family===family
    && projectProcessSourceObjectId(kind,scope,localId)===objectId,'canonical logical identity mismatch');
  if(scope!==workspaceId)fail('PROJECT_PROCESS_PROTECTED_SCOPE_MISMATCH','copied origin is not a target-local owner identity');
  return {kind,localId,family,objectId,workspaceId:scope,anchorId:'c3-a-'+hash([family,localId])};
}
function parseKey(key,workspaceId){
  const parts=JSON.parse(key);
  invariant(Array.isArray(parts)&&parts.length===2,'invalid canonical head key');
  return identity(parts[0],parts[1],workspaceId);
}
function exactText(value){return typeof value==='string'&&value.length>0&&value.trim()===value;}
function derivedHead(record){
  return {schema:'IWXA_T2_CANONICAL_HEAD_V1',family:record.family,objectId:record.objectId,
    recordId:record.recordId,revision:record.revision,ownerId,headKind:'source',
    sourceHeadRef:record.recordId,dependencyRefs:{}};
}
function derivedAudit(record){
  return {schema:'IWXA_T2_APPEND_ONLY_AUDIT_V1',auditId:'write:'+record.recordId,family:record.family,
    objectId:record.objectId,recordId:record.recordId,previousRevisionId:record.previousRevisionId,
    ownerId,commandId:record.commandId,operation:record.operation,knowledgeAt:record.knowledgeAt};
}
function validateRecord(wire,workspaceId){
  const record=decodeCanonicalValue(wire);
  invariant(record?.schema==='IWXA_T2_CANONICAL_RECORD_V1'&&record.ownerId===ownerId
    &&record.headKind==='source'&&exactText(record.recordId)&&Number.isSafeInteger(record.revision)
    &&record.revision>0&&record.knowledgeAt instanceof CanonicalInstant,'invalid original source record');
  const id=identity(record.family,record.objectId,workspaceId);
  if(record.refs?.workspaceId!==workspaceId)fail('PROJECT_PROCESS_PROTECTED_SCOPE_MISMATCH','record reference scope differs');
  invariant(record.revision===1?record.previousRevisionId===null:exactText(record.previousRevisionId),
    'invalid predecessor identity');
  invariant(record.operation==='upsert'||record.operation==='tombstone','invalid record operation');
  invariant(record.commandId===id.kind+'.'+(record.revision===1?'create':record.operation==='tombstone'?'release':'revise'),
    'command and revision mismatch');
  if(record.operation==='tombstone')invariant(record.payload===null,'invalid tombstone');
  else{
    const admitted=assertProjectProcessSourceRecord(id.kind,record.payload);
    invariant(admitted.workspaceId===workspaceId&&admitted.objectId===id.localId,'payload identity mismatch');
  }
  return id;
}

// Check the same exact physical command made by the original adapter. This
// runs inside the trusted native owner, never on UI-supplied raw graph input.
// Semantic validation and Kernel CAS/record/event validation still apply.
export function assertProtectedProjectProcessGraphCommit(input,workspaceId){
  const o=input?.object,r=o?.data?.record;
  const keys=(v,expected)=>v&&typeof v==='object'&&!Array.isArray(v)&&
    Object.keys(v).sort().join(',')===expected;
  invariant(keys(input,'event,idempotency_key,object,protected_history,workspace_id')&&
    input.workspace_id===workspaceId&&input.protected_history===true&&
    keys(o,'base_revision,data,object_id,schema_id,schema_version')&&
    keys(o.data,'record')&&keys(input.event,'event_type')&&
    input.event.event_type==='iwxa.kernel.protected-revision.v1','exact original protected producer command required');
  const id=validateRecord(r,workspaceId);
  invariant(o.schema_id===id.family&&PROJECT_PROCESS_PROTECTED_SCHEMA_IDS.includes(o.schema_id)&&
    o.schema_version==='1.0.0'&&o.object_id==='c3-history-'+hash([id.family,id.localId])&&
    o.base_revision===r.revision-1&&input.idempotency_key==='c3-record-'+hash(r.recordId),
    'protected original producer command identity mismatch');
  return true;
}

export async function createProtectedRevisionGateway({client,workspaceId,revisionSchema,schemaVersion='1.0.0',serviceId,afterCommit,producerSchemas=PROJECT_PROCESS_PROTECTED_SCHEMA_IDS,readOnly=true}={}){
  const type='iwxa.kernel.protected-revision.v1',prefix='c3-history-';
  const physical=id=>prefix+hash([id.family,id.localId]);
  const eventId=id=>'c3-revision-'+hash(id);
  invariant(exactText(workspaceId)&&exactText(schemaVersion)&&exactText(serviceId)&&typeof readOnly==='boolean'&&
    (afterCommit===undefined||(!readOnly&&typeof afterCommit==='function')),
    'explicit protected mapping scope and schema required');
  const declared=producerSchemas===null?null:[...producerSchemas];
  // Only the legacy qualification wrapper supplies the generic fixture schema.
  invariant(declared!==null||(!readOnly&&exactText(revisionSchema)),'strict declared producer schemas required for source read');
  invariant(declared===null||(declared.length===8&&new Set(declared).size===8&&Object.values(['project','work','processDefinition','processRun','case','decision','activity','event']).every(kind=>declared.includes(projectProcessSourceBinding(kind).family))), 'exact eight physical producer schemas required');
  const schemaFor=id=>declared===null?revisionSchema:id.family;
  const methods=['getObjectRevision','getObject','listObjects','listEventsSince',...(!readOnly?['commitObjectGraph']:[])];
  invariant(Array.isArray(client?.granted_operations)&&methods.every(method=>
    client.granted_operations.includes('t1.'+method)&&typeof client.t1?.[method]==='function'),'original protected Runtime grants required');
  const metrics={addressedReads:0,catalogReads:0,journalReads:0,graphWrites:0};
  function validateCurrent(object,id){
    invariant(object?.workspace_id===workspaceId&&object.object_id===physical(id)
      &&object.schema_id===schemaFor(id)&&object.schema_version===schemaVersion
      &&object.created_by_service===serviceId&&!object.deleted&&object.deleted_at==null,
      'invalid current protected physical object');
    const raw=object.data?.record,actual=validateRecord(raw,workspaceId);
    invariant(actual.family===id.family&&actual.objectId===id.objectId&&object.revision===raw.revision,
      'protected current canonical identity mismatch');
    return raw;
  }
  async function current(id){
    metrics.addressedReads++;
    const row=await client.t1.getObject(workspaceId,physical(id));
    return row?validateCurrent(row.object,id):null;
  }
  async function readRecord(recordId){
    invariant(exactText(recordId),'exact protected record address required');
    metrics.addressedReads++;
    const row=await client.t1.getObjectRevision(workspaceId,recordId);
    if(!row)return null;
    const raw=row.record,id=validateRecord(raw,workspaceId);
    invariant(raw.recordId===recordId&&row.workspace_id===workspaceId&&row.object_id===physical(id)
      &&row.event_id===eventId(recordId)&&row.revision===raw.revision
      &&row.schema_id===schemaFor(id)&&row.schema_version===schemaVersion,'protected addressed record identity mismatch');
    return raw;
  }
  async function historyFromHead(raw){
    const rows=[],ids=new Set(),id=validateRecord(raw,workspaceId);
    let next=raw.recordId;
    for(let revision=raw.revision;revision>=1;revision--){
      invariant(exactText(next)&&!ids.has(next),'protected history missing or cyclic');
      ids.add(next);
      const r=await readRecord(next);
      invariant(r&&r.revision===revision&&r.family===id.family&&r.objectId===id.objectId
        &&(revision!==raw.revision||sameWire(r,raw)),'protected history chain does not match observed head');
      rows.push(r);next=r.previousRevisionId;
    }
    invariant(next===null,'protected history does not terminate');
    return rows.reverse();
  }
  async function listRecords(){
    metrics.catalogReads++;
    const objects=(await Promise.all((declared??[revisionSchema]).map(schema_id=>client.t1.listObjects({workspace_id:workspaceId,schema_id})))).flat();
    const rows=[],seen=new Set();
    for(const object of objects){
      invariant(object.object_id?.startsWith(prefix),'unexpected object in protected producer schema');
      const id=validateRecord(object.data?.record,workspaceId);
      for(const record of await historyFromHead(validateCurrent(object,id))){
        invariant(!seen.has(record.recordId),'duplicate canonical protected record');
        seen.add(record.recordId);rows.push(record);
      }
    }
    return rows;
  }
  // Current original Project objects only. Do not scan all revision history
  // or build a parallel catalogue; the selected method is read back separately.
  async function listProjectMethods(){
    invariant(declared!==null,'original protected project schema required');
    metrics.catalogReads++;
    const family=projectProcessSourceBinding('project').family;
    const objects=await client.t1.listObjects({workspace_id:workspaceId,schema_id:family});
    invariant(Array.isArray(objects),'invalid original Project catalogue');
    const methods=[],seen=new Set();
    for(const object of objects){
      const id=validateRecord(object.data?.record,workspaceId);
      invariant(id.kind==='project'&&!seen.has(id.localId),'invalid Project catalogue identity');
      seen.add(id.localId);
      const raw=validateCurrent(object,id),method=raw.payload?.methodology;
      if(raw.operation==='tombstone'||!method)continue;
      invariant(/^[A-Za-z0-9_-]{1,63}$/u.test(id.localId)&&
        typeof raw.payload.name==='string'&&raw.payload.name.trim()&&
        Array.isArray(method.workIds)&&method.workIds.length>0&&method.workIds.length<=64,
        'invalid original method catalogue entry');
      methods.push({projectId:id.localId,name:raw.payload.name,workCount:method.workIds.length});
    }
    return methods.sort((a,b)=>a.name.localeCompare(b.name)||a.projectId.localeCompare(b.projectId));
  }
  const adapter={
    async initialize(){return CANONICAL_STORAGE_SCHEMA;},
    async getHead(key){const row=await current(parseKey(key,workspaceId));return row?derivedHead(row):null;},
    async getRecord(recordId){return readRecord(recordId);},
    async commitRevision({key,expectedHeadRecordId,record,head,audit}){
      if(readOnly)fail('PROJECT_PROCESS_PROTECTED_WRITE_DISABLED','source history reader cannot write');
      const id=parseKey(key,workspaceId),actual=validateRecord(record,workspaceId);
      invariant(id.family===actual.family&&id.objectId===actual.objectId
        &&record.previousRevisionId===expectedHeadRecordId&&sameWire(head,derivedHead(record))
        &&sameWire(audit,derivedAudit(record)),'protected original owner record/head/audit mismatch');
      const prior=await current(id);
      if((prior?.recordId??null)!==expectedHeadRecordId||(prior?.revision??0)+1!==record.revision)
        fail('REVISION_CONFLICT','exact original protected head changed');
      const input={workspace_id:workspaceId,idempotency_key:'c3-record-'+hash(record.recordId),protected_history:true,
        object:{object_id:physical(id),schema_id:schemaFor(id),schema_version:schemaVersion,base_revision:record.revision-1,data:{record}},
        event:{event_type:type}};
      if(declared!==null)assertProtectedProjectProcessGraphCommit(input,workspaceId);
      let receipt;
      metrics.graphWrites++;
      try{receipt=await client.t1.commitObjectGraph(input);}
      catch(error){if(error?.code==='CONFLICT')fail('REVISION_CONFLICT','original protected graph compare-and-swap refused');throw error;}
      invariant(receipt.workspace_id===workspaceId&&receipt.event?.event_type===type
        &&receipt.event.event_id===eventId(record.recordId)&&receipt.event.object_id===physical(id)
        &&receipt.event.revision===record.revision&&receipt.event.service_id===serviceId
        &&sameWire(receipt.event.payload,{protected_revision:true})
        &&sameWire(validateCurrent(receipt.object,id),record),'protected original commit receipt mismatch');
      if(afterCommit)await afterCommit(input,receipt);
      return head;
    },
    listRecords,
    async listAudit(){
      const records=await listRecords();
      metrics.journalReads++;
      const events=(await client.t1.listEventsSince(workspaceId)).filter(e=>e.event_type===type);
      const byId=new Map(events.map(e=>[e.event_id,e]));
      invariant(events.length===records.length&&byId.size===events.length,'protected audit journal closure mismatch');
      return records.map(r=>{
        const e=byId.get(eventId(r.recordId)),id=validateRecord(r,workspaceId);
        invariant(e&&e.workspace_id===workspaceId&&e.service_id===serviceId
          &&e.object_id===physical(id)&&e.revision===r.revision&&sameWire(e.payload,{protected_revision:true}),
          'protected audit event mismatch');
        return derivedAudit(r);
      });
    },
  };
  const gateway=new OwnerWriteGateway({adapter});
  await gateway.initialize();
  return Object.freeze({gateway,metrics,readOnly,listProjectMethods});
}

// This is the actual read-only owner composition, not a persistent
// qualification harness. Only exact registered producer families are used.
// The existing semantic owner supplies load/history/historyThrough/audit.
export async function openProtectedProjectProcessReadOwner({client,workspaceId,serviceId}={}){
  const {gateway,listProjectMethods}=await createProtectedRevisionGateway({client,workspaceId,serviceId});
  return Object.freeze({...createProjectProcessSourceReadOwner({gateway,workspaceId}),listProjectMethods});
}


// The real original producer. No qualification harness, activation-config
// override or separate IndexedDB adapter is accepted here.
export async function openProtectedProjectProcessWriteOwner({client,workspaceId,serviceId,activationReceipt}={}){
  projectProcessProtectedActivationGateStatus({activationReceipt});
  const {gateway,listProjectMethods}=await createProtectedRevisionGateway({
    client,workspaceId,serviceId,readOnly:false,
  });
  const owner=new ProjectProcessSourceOwner({gateway,activationReceipt});
  const reader=createProjectProcessSourceReadOwner({gateway,workspaceId});
  const scoped=input=>{
    invariant(input?.workspaceId===workspaceId,'original producer Workspace changed');
    return input;
  };
  return Object.freeze({...reader,listProjectMethods,
    create:(kind,input)=>owner.create(kind,scoped(input)),
    revise:(kind,input)=>owner.revise(kind,scoped(input)),
    release:(kind,input)=>owner.release(kind,scoped(input)),
  });
}
