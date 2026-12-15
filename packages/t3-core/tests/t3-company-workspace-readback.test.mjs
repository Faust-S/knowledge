import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createTrustedOriginalCompanyWorkspacePersistence} from '../src/t3/original-company-workspace-persistence.mjs';
import {companyWorkRecordKeyParts,companyWorkEventPayload,readOriginalCompanyWorkspace,
  readOriginalCompanyTaskRecords,readOriginalCompanyManagementTaskWorkspace,readOriginalCompanyTaskMaterialSelection,companyResultCarrierArtifactId,projectCompanyManagementQueue,completeCompanyMergePlan,validateCompanyMergeReceipt} from '../src/t3/company-workspace-readback.mjs';
const ws='ws:company',org='org:one';
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const data=(kind,artifactId,text)=>({schema:'IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1',
  kind,artifactId,operationId:'operation:'+artifactId,organizationId:org,workspaceId:ws,
  executorId:'person:employee',taskId:'task:1',taskRevisionId:'a'.repeat(64),
  taskPackageSha256:'b'.repeat(64),mimeType:'text/plain',text,sha256:sha(text),
  sourceKind:kind==='RESULT'?'ORIGINAL_AGENT_HUMAN_ACCEPTED':'ORIGINAL_SIGNED_TASK'});
function fixture(){
  const rows=[data('TASK','task:1','Inspect manufacturing route'),data('RESULT','result:1','Verified route')].map(d=>({
    workspace_id:ws,object_id:'company:work:'+sha(JSON.stringify(companyWorkRecordKeyParts(d))),
    schema_id:'iwxa.t3.company-work-record',schema_version:'1.0.0',revision:1,data:d}));
  const events=rows.map((r,i)=>({workspace_id:ws,object_id:r.object_id,event_id:'evt:'+i,revision:1,
    idempotency_key:r.object_id.slice('company:work:'.length),event_type:'iwxa.company.work-record.committed',
    payload:companyWorkEventPayload(r.data,r.object_id)}));
  const preview={workspaces:[{workspace_id:ws}],objects:rows.map(r=>({
    workspace_id:ws,object_id:r.object_id,schema_id:r.schema_id,schema_version:r.schema_version,
    incoming_revision:1,local_revision:null,data_equal:false,conflict:false})),
    included:{objects:2,events:2,relations:1,assets:1}};
  const plan={mode:'merge',target_workspace:ws,conflict:'fail',include_workspaces:[ws],
    include_history:true,include_assets:true,include_relations:true};
  const receipt={mode:'merge',conflict_policy:'fail',workspace_id_map:{[ws]:ws},skipped_conflicts:[],
    applied:{workspaces:0,objects_inserted:2,objects_updated:0,objects_skipped:0,
      events:2,relations:1,assets:1,schemas_inserted:0,schemas_reused:1,schemas_rejected:0}};
  const kernel={sessionInfo:{contract_version:'1.3.0'},hasOperation:()=>true,
    getWorkspace:async()=>({workspace_id:ws,updated_at:'2026-11-25T00:00:00Z'}),
    listObjects:async()=>structuredClone(rows),listEventsSince:async()=>structuredClone(events),
    getObject:async(workspace,id)=>{const row=rows.find(row=>row.workspace_id===workspace&&row.object_id===id);return row?{object:structuredClone(row),relations:{incoming:[],outgoing:[]}}:null;}};
  return {rows,events,preview,plan,receipt,kernel};
}
test('all imported work rows and exact original event payloads are read independently; not signed acceptance',async()=>{
  const f=fixture();const result=await readOriginalCompanyWorkspace({kernel:f.kernel,workspaceId:ws,
    expectedRows:f.preview.objects,organizationId:org});
  assert.equal(result.checkedImportedObjects,2);
  assert.equal(result.records.find(r=>r.kind==='RESULT').text,'Verified route');
  assert.equal(result.signedReceiptVerified,false);
  assert.equal(result.originalKernelReadback,true);
  const cold=await readOriginalCompanyWorkspace({kernel:f.kernel,workspaceId:ws});
  assert.equal(cold.checkedImportedObjects,null);
  assert.deepEqual(cold.records,result.records);
});
test('missing imported row, changed content, changed event or mixed snapshot cannot confirm readback',async()=>{
  for(const mutate of [f=>f.rows.pop(),f=>f.rows[1].data.text='altered',
    f=>f.events[1].payload.taskId='another',f=>f.events.push(structuredClone(f.events[1])),
    f=>{let i=0;f.kernel.getWorkspace=async()=>({workspace_id:ws,updated_at:String(++i)})}]){
    const f=fixture();mutate(f);
    await assert.rejects(readOriginalCompanyWorkspace({kernel:f.kernel,workspaceId:ws,
      expectedRows:f.preview.objects,organizationId:org}));
  }
});
test('exact signed Task readback selects its returned Result, uses original Object/Event and excludes other revisions',async()=>{
  const scope={organizationId:org,workspaceId:ws,executorId:'person:employee',
    taskId:'task:1',taskRevisionId:'a'.repeat(64),taskPackageSha256:'b'.repeat(64)};
  const f=fixture();
  // Unrelated Task history must not cause a native read of another task.
  const extra=data('RESULT','result:other','Other assignment');
  extra.taskId='task:2';
  const objectId='company:work:'+sha(JSON.stringify(companyWorkRecordKeyParts(extra)));
  f.rows.push({workspace_id:ws,object_id:objectId,schema_id:'iwxa.t3.company-work-record',
    schema_version:'1.0.0',revision:1,data:extra});
  f.events.push({workspace_id:ws,object_id:objectId,event_id:'evt:other',revision:1,
    idempotency_key:objectId.slice('company:work:'.length),event_type:'iwxa.company.work-record.committed',
    payload:companyWorkEventPayload(extra,objectId)});
  let reads=0;
  const lookup=f.kernel.getObject;
  f.kernel.getObject=async(...args)=>{assert.notEqual(args[1],objectId);reads++;return lookup(...args)};
  const observed=await readOriginalCompanyTaskRecords({kernel:f.kernel,...scope});
  assert.equal(reads,2);
  assert.equal(observed.task.text,'Inspect manufacturing route');
  assert.deepEqual(observed.results.map(r=>r.text),['Verified route']);
  assert.equal(observed.signedReceiptVerified,false);
  const selected=await readOriginalCompanyTaskRecords({kernel:f.kernel,...scope,
    selectedResultObjectId:f.rows[1].object_id});
  assert.deepEqual(selected.results,observed.results);
  assert.deepEqual(selected.selectedEvidence,{object:f.rows[1],events:[f.events[1]]});
  await assert.rejects(readOriginalCompanyTaskRecords({kernel:f.kernel,...scope,
    selectedResultObjectId:objectId}),{code:'T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH'});
  assert.deepEqual((await readOriginalCompanyTaskRecords({kernel:f.kernel,...scope,
    taskRevisionId:'c'.repeat(64)})).results,[]);
  f.rows[1].data.text='altered';
  await assert.rejects(readOriginalCompanyTaskRecords({kernel:f.kernel,...scope}),
    {code:'T3_COMPANY_READBACK_CONTENT_MISMATCH'});
  const mismatched=fixture();
  mismatched.events[1].payload.taskPackageSha256='c'.repeat(64);
  await assert.rejects(readOriginalCompanyTaskRecords({kernel:mismatched.kernel,...scope}),
    {code:'T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH'});
  const missing=fixture();missing.rows.shift();missing.events.shift();
  await assert.rejects(readOriginalCompanyTaskRecords({kernel:missing.kernel,...scope}),
    {code:'T3_COMPANY_READBACK_SIGNED_TASK_MISMATCH'});
});
test('identical replay is complete without a duplicate object/event write; conflicting or partial receipts are not',()=>{
  const f=fixture();
  assert.equal(completeCompanyMergePlan(f.preview,f.plan,ws),true);
  assert.deepEqual(validateCompanyMergeReceipt(f.preview,f.plan,f.receipt),[]);
  Object.assign(f.preview.objects[0],{local_revision:1,data_equal:true});
  Object.assign(f.receipt.applied,{objects_inserted:1,objects_skipped:1,events:1});
  assert.deepEqual(validateCompanyMergeReceipt(f.preview,f.plan,f.receipt),[]);
  Object.assign(f.preview.objects[1],{local_revision:1,data_equal:true});
  Object.assign(f.receipt.applied,{objects_inserted:0,objects_skipped:2,events:0});
  assert.deepEqual(validateCompanyMergeReceipt(f.preview,f.plan,f.receipt),[]);
  for(const patch of [{objects_skipped:1},{objects_updated:1},{events:3},{assets:0}]){
    assert.ok(validateCompanyMergeReceipt(f.preview,f.plan,{...f.receipt,applied:{...f.receipt.applied,...patch}}).length);
  }
  assert.ok(validateCompanyMergeReceipt(f.preview,f.plan,{...f.receipt,skipped_conflicts:['some']}).length);
  assert.equal(completeCompanyMergePlan(f.preview,{...f.plan,conflict:'overwrite'},ws),false);
  f.preview.objects[0].local_revision=2;
  assert.equal(completeCompanyMergePlan(f.preview,f.plan,ws),false);
});

test('management queue groups original Task and Result records without claiming acceptance or live execution',async()=>{
 const f=fixture();
 const readback=await readOriginalCompanyWorkspace({kernel:f.kernel,workspaceId:ws,organizationId:org});
 const query={organizationId:org,workspaceId:ws};
 const q=await projectCompanyManagementQueue(readback,{...query,taskId:'task:1'});
 assert.equal(q.status,'CURRENT_LOCAL_READBACK');
 assert.deepEqual(q.counts,{tasks:1,records:2,executors:1,ambiguousExecutorTasks:0,
   REVISION_REVIEW:0,TASK_MISSING:0,RESULT_PRESENT:1,TASK_PRESENT:0});
 assert.equal(q.rows[0].title,'Inspect manufacturing route');
 assert.equal(q.rows[0].status,'RESULT_PRESENT');
 assert.equal(q.executors[0].observedTasks,1);
 assert.equal(q.selected.records.length,2);
 assert.equal(q.selected.records[1].excerpt,'Verified route');
 assert.equal(q.signedReceiptVerified,false);
 assert.equal(q.executionStateVerified,false);
 assert.equal(q.completeOrganizationInventory,false);
 const noResult=await projectCompanyManagementQueue({...readback,records:readback.records.filter(r=>r.kind==='TASK')},query);
 assert.equal(noResult.rows[0].status,'TASK_PRESENT');
 const missing=await projectCompanyManagementQueue({...readback,records:readback.records.filter(r=>r.kind==='RESULT')},query);
 assert.equal(missing.rows[0].status,'TASK_MISSING');
 const changed=await projectCompanyManagementQueue({...readback,records:readback.records.filter(r=>r.kind==='RESULT')},
   {...query,expectedSourceDigest:q.sourceDigest});
 assert.equal(changed.status,'SOURCE_CHANGED');
 assert.equal(Object.hasOwn(changed,'rows'),false);
 assert.deepEqual((await projectCompanyManagementQueue(readback,{...query,filter:'TASK_PRESENT'})).rows,[]);
 assert.deepEqual((await projectCompanyManagementQueue(readback,{...query,executorId:'person:other'})).rows,[]);
 await assert.rejects(projectCompanyManagementQueue(readback,{...query,taskId:'task:foreign'}));
 await assert.rejects(projectCompanyManagementQueue(readback,{...query,organizationId:'org:foreign'}));
});
test('management queue preserves conflicting revisions and does not multiply employee task counts',async()=>{
 const f=fixture(),readback=await readOriginalCompanyWorkspace({kernel:f.kernel,workspaceId:ws,organizationId:org});
 const query={organizationId:org,workspaceId:ws};
 const first=readback.records.find(r=>r.kind==='TASK');
 const second={...first,objectId:'company:work:'+'e'.repeat(64),eventId:'evt:extra',
   taskRevisionId:'c'.repeat(64),taskPackageSha256:'d'.repeat(64),executorId:'person:other'};
 const q=await projectCompanyManagementQueue({...readback,records:[...readback.records,second]},
   {...query,taskId:first.taskId});
 assert.equal(q.counts.tasks,1);
 assert.equal(q.counts.ambiguousExecutorTasks,1);
 assert.equal(q.rows[0].status,'REVISION_REVIEW');
 assert.equal(q.rows[0].executorId,null);
 assert.equal(q.rows[0].taskRevisionId,null);
 assert.equal(q.rows[0].variantCount,2);
 assert.equal(q.executors.length,0);
 assert.equal(q.selected.records.length,3);
 await assert.rejects(projectCompanyManagementQueue({...readback,records:[first,first]},query));
 const many=Array.from({length:35},(_,i)=>({...first,objectId:'company:work:'+i.toString(16).padStart(64,'0'),
   eventId:'evt:'+i,taskId:'task:'+i,artifactId:'task:'+i,executorId:'person:'+i,text:'X'.repeat(800)}));
 const paged=await projectCompanyManagementQueue({...readback,records:many},query);
 assert.equal(paged.counts.tasks,35);
 assert.equal(paged.rows.length,16);
 assert.equal(paged.executors.length,16);
 const last=await projectCompanyManagementQueue({...readback,records:many},
   {...query,offset:32,executorOffset:32,expectedSourceDigest:paged.sourceDigest});
 assert.equal(last.rows.length,3);
 assert.equal(last.executors.length,3);
 const detail=await projectCompanyManagementQueue({...readback,records:many},{...query,taskId:'task:0'});
 assert.equal(detail.selected.records[0].excerpt.length,600);
 assert.equal(detail.selected.records[0].textTruncated,true);
});

test('management queue differentiates empty inventory, conflicting package evidence and bounded Unicode excerpts',async()=>{
 const f=fixture(),readback=await readOriginalCompanyWorkspace({kernel:f.kernel,workspaceId:ws,organizationId:org});
 const query={organizationId:org,workspaceId:ws};
 const empty=await projectCompanyManagementQueue({...readback,records:[]},query);
 assert.equal(empty.status,'CURRENT_LOCAL_READBACK');
 assert.equal(empty.counts.tasks,0);
 assert.deepEqual(empty.rows,[]);
 assert.equal(empty.completeOrganizationInventory,false);
 const first=readback.records.find(r=>r.kind==='TASK');
 const conflicting={...first,objectId:'company:work:'+'f'.repeat(64),eventId:'evt:conflict',
   taskPackageSha256:'f'.repeat(64)};
 const q=await projectCompanyManagementQueue({...readback,records:[...readback.records,conflicting]},query);
 assert.equal(q.rows[0].status,'REVISION_REVIEW');
 assert.equal(q.rows[0].executorId,first.executorId);
 assert.equal(q.executors[0].observedTasks,1);
 assert.equal(q.executors[0].needsEvidenceReview,1);
 const russian={...first,text:'Я'.repeat(159)+'\u{1f680}'+'Я'.repeat(438)+'\u{1f680}'};
 const clipped=await projectCompanyManagementQueue({...readback,records:[russian]},{...query,taskId:first.taskId});
 assert.equal(clipped.rows[0].title.length,159);
 assert.equal(clipped.selected.records[0].excerpt.length,599);
 assert.equal(clipped.selected.records[0].textTruncated,true);
 await assert.rejects(projectCompanyManagementQueue(readback,{...query,offset:16}));
 await assert.rejects(projectCompanyManagementQueue(readback,{...query,recordOffset:12}));
});

function carrierFixture(){
 const f=fixture(),d=f.rows[1].data;
 d.artifactId='RES-1';d.operationId='accepted:RES-1';
 f.rows[1].object_id='company:work:'+sha(JSON.stringify(companyWorkRecordKeyParts(d)));
 Object.assign(f.events[1],{object_id:f.rows[1].object_id,idempotency_key:f.rows[1].object_id.slice(13),
  payload:companyWorkEventPayload(d,f.rows[1].object_id)});
 // The original record key prefix is "company:work:" (13 bytes).
 const artifactId=companyResultCarrierArtifactId(d.artifactId);
 const c={...data('HISTORY',artifactId,'UEsDBAoAAAA='),sourceKind:'ORIGINAL_COMPANY_WORKAREA'};
 const objectId='company:work:'+sha(JSON.stringify(companyWorkRecordKeyParts(c)));
 const record={workspace_id:ws,object_id:objectId,schema_id:'iwxa.t3.company-work-record',schema_version:'1.0.0',revision:1,data:c};
 const event={workspace_id:ws,object_id:objectId,event_id:'evt:carrier',revision:1,
  idempotency_key:objectId.slice(13),event_type:'iwxa.company.work-record.committed',payload:companyWorkEventPayload(c,objectId)};
 const args={kernel:f.kernel,organizationId:org,workspaceId:ws,executorId:d.executorId,
  taskId:d.taskId,taskRevisionId:d.taskRevisionId,taskPackageSha256:d.taskPackageSha256,
  selectedResultObjectId:f.rows[1].object_id,includeResultCarrier:true};
 return {f,record,event,args,add(){f.rows.push(record);f.events.push(event);}};
}
test('selected Workspace Result reads its exact existing signed carrier HISTORY in the same snapshot, never asserts signature',async()=>{
 const x=carrierFixture();
 assert.equal((await readOriginalCompanyTaskRecords(x.args)).resultCarrier,null);
 x.add();
 const r=await readOriginalCompanyTaskRecords(x.args);
 assert.equal(r.resultCarrier.objectId,x.record.object_id);
 assert.equal(r.resultCarrier.text,x.record.data.text);
 assert.equal(r.signedReceiptVerified,false);
 const {includeResultCarrier,...regular}=x.args;
 assert.equal(Object.hasOwn(await readOriginalCompanyTaskRecords(regular),'resultCarrier'),false);
 const wsRead=await readOriginalCompanyWorkspace({kernel:x.f.kernel,workspaceId:ws,organizationId:org});
 const page=await projectCompanyManagementQueue(wsRead,{organizationId:org,workspaceId:ws,taskId:'task:1'});
 const shown=page.selected.records.find(row=>row.objectId===x.record.object_id);
 assert.equal(shown.excerpt,'Подписанный исходный Result (.iwxa)');
 assert.equal(shown.textTruncated,true);
 assert.equal(page.counts.RESULT_PRESENT,1);
});
test('carrier without exact immutable Object/Event, altered scope or changed bytes is HOLD',async()=>{
 for(const change of [x=>x.f.rows.pop(),x=>x.f.events.pop(),x=>x.record.data.text='changed',
   x=>x.record.data.executorId='person:other',x=>x.record.data.taskPackageSha256='c'.repeat(64),
   x=>x.f.events.push(structuredClone(x.event)),x=>x.record.revision=2]){
   const x=carrierFixture();x.add();change(x);
   await assert.rejects(readOriginalCompanyTaskRecords(x.args));
 }
 const x=carrierFixture();x.add();
 await assert.rejects(readOriginalCompanyTaskRecords({...x.args,selectedResultObjectId:null}));
 assert.throws(()=>companyResultCarrierArtifactId('foreign'));
});

function acceptedTransferFixture(){
 const x=carrierFixture(),d=x.f.rows[1].data,task=x.f.rows[0].data;
 const selected={organizationId:d.organizationId,workspaceId:d.workspaceId,
   executorId:d.executorId,taskId:d.taskId,taskRevisionId:d.taskRevisionId,packageSha256:d.taskPackageSha256};
 const ctx={kind:'CORP',context_id:'context:worker',actor_id:d.executorId,
   principal_id:d.organizationId,organization_id:d.organizationId,role_id:'worker',grant_id:'grant:read',
   realm_id:'realm:one',audience:'host:t3',resource:ws,workspace_id:ws,purpose:'workspace.read',scope_revision:1};
 const access={currentContext:()=>ctx,actionFor:()=> 'workspace.read',operationDigest:x=>sha(JSON.stringify(x)),
  authorize:req=>({schema:'IWXA_T3_ORGANIZATION_OPERATION_DECISION/1',allowed:true,outcome:'PERMITTED',evidenceOnly:true,
    requestDigest:sha(JSON.stringify(req)),policyDigest:sha('policy'),operationDigest:req.operationDigest,
    evidenceDigest:sha('evidence'),statusSequence:1,organizationId:org,workspaceId:ws,grantId:ctx.grant_id,
    productionActivation:false,doesNotTransferData:true,doesNotAcceptCorporateCopy:true,validUntil:new Date(Date.now()+60000).toISOString()}),
  verifyDecisionBinding:(req,dec)=>dec.requestDigest===sha(JSON.stringify(req))};
 const artifact=row=>{const {schema,...source}=row;return structuredClone(source);};
 let changed=false,reads=0,active=true;
 const p=createTrustedOriginalCompanyWorkspacePersistence({kernel:x.f.kernel,selectSignedAccess:()=>access,
   readOriginalSignedTask:()=>selected,isHostActive:()=>active,
   readInstalledCompanyArtifact:({kind})=>{
     const source=artifact(kind==='TASK'?task:d);
     if(kind==='RESULT'){reads++;if(changed&&reads>1){source.text+=' changed';source.sha256=sha(source.text);}}
     return source;
   }});
 return {x,p,selected,change:()=>{changed=true;},stop:()=>{active=false}};
}
test('sender rereads the complete original accepted Core result and exact Task from signed Kernel before carrier preparation',async()=>{
 const {x,p}=acceptedTransferFixture();
 const r=await p.readAcceptedResultForTransfer('RES-1');
 assert.equal(r.originalKernelReadback,true);assert.equal(r.signedReceiptVerified,false);
 assert.equal(r.results[0].sha256,x.f.rows[1].data.sha256);
 assert.equal(r.results[0].text,x.f.rows[1].data.text);
 assert.equal(r.task.text,x.f.rows[0].data.text);
 assert.equal(x.f.rows.length,2);assert.equal(x.f.events.length,2);
});
test('sender refuses stale Core content, changed original Task, absent Result or dead Host before signing',async()=>{
 for(const change of [f=>f.change(),f=>f.selected.taskRevisionId='c'.repeat(64),
   f=>{f.x.f.rows.pop();f.x.f.events.pop();},f=>f.stop()]){
   const f=acceptedTransferFixture();change(f);
   await assert.rejects(()=>f.p.readAcceptedResultForTransfer('RES-1'));
 }
});

function scopedManagementFixture(){
 const f=fixture(),own=f.rows[0].data;
 const binding={taskId:own.taskId,executorId:own.executorId,taskRevisionId:own.taskRevisionId,
   taskPackageSha256:own.taskPackageSha256};
 const add=(d)=>{
   const objectId='company:work:'+sha(JSON.stringify(companyWorkRecordKeyParts(d)));
   const row={workspace_id:ws,object_id:objectId,schema_id:'iwxa.t3.company-work-record',
     schema_version:'1.0.0',revision:1,data:d};
   const event={workspace_id:ws,object_id:objectId,event_id:'evt:scope:'+f.rows.length,revision:1,
     idempotency_key:objectId.slice(13),event_type:'iwxa.company.work-record.committed',
     payload:companyWorkEventPayload(d,objectId)};
   f.rows.push(row);f.events.push(event);return {row,event};
 };
 const draft=add({...data('DRAFT','draft:own','Working draft'),sourceKind:'ORIGINAL_COMPANY_WORKAREA'});
 const foreign=add({...data('TASK','task:foreign','Foreign department private text'),
   taskId:'task:foreign',executorId:'person:foreign'});
 const otherTask=add({...data('TASK','task:other','Other task of same employee'),taskId:'task:other'});
 const otherRevision=add({...data('RESULT','result:old','Other revision'),taskRevisionId:'c'.repeat(64)});
 const reads=[];
 let eventReads=0;
 const kernel={...f.kernel,listObjects:async()=>{throw Error('unrestricted object enumeration');},
   listEventsSince:async(...args)=>{eventReads++;return f.kernel.listEventsSince(...args);},
   getObject:async(w,o)=>{reads.push(o);return f.kernel.getObject(w,o);}};
 const input={kernel,organizationId:org,workspaceId:ws,actorId:'person:manager',
   registryDigest:sha('current original registry'),taskBindings:[binding]};
 return {f,own,binding,draft,foreign,otherTask,otherRevision,input,reads,eventReads:()=>eventReads};
}
test('task-scoped management reads only exact signed Task tuples, not other objects or analysis',async()=>{
 const x=scopedManagementFixture();
 const readback=await readOriginalCompanyManagementTaskWorkspace(x.input);
 assert.equal(readback.records.length,3);
 assert.deepEqual(readback.managementAnalyses,[]);
 assert.deepEqual(new Set(x.reads),new Set([x.f.rows[0].object_id,x.f.rows[1].object_id,x.draft.row.object_id]));
 assert.equal(x.eventReads(),1);
 const q=await projectCompanyManagementQueue(readback,{organizationId:org,workspaceId:ws,taskId:x.own.taskId});
 assert.equal(q.counts.tasks,1);
 assert.equal(q.counts.records,3);
 assert.equal(q.selected.records.length,3);
 assert.equal(q.taskScopeDigest,readback.taskScopeDigest);
 assert.equal(q.completeOrganizationInventory,false);
 assert.equal(q.signedReceiptVerified,false);
 assert.doesNotMatch(JSON.stringify(q),/Foreign department|Other task|Other revision|person:foreign/);
 await assert.rejects(projectCompanyManagementQueue(readback,{organizationId:org,workspaceId:ws,taskId:'task:foreign'}));
});
test('task scope changes invalidate even an empty page; outside record changes do not expose new content',async()=>{
 const x=scopedManagementFixture(),query={organizationId:org,workspaceId:ws};
 const q=await projectCompanyManagementQueue(await readOriginalCompanyManagementTaskWorkspace(x.input),query);
 x.foreign.row.data.text='changed private text';
 x.foreign.row.data.sha256=sha(x.foreign.row.data.text);
 x.foreign.event.payload=companyWorkEventPayload(x.foreign.row.data,x.foreign.row.object_id);
 const again=await projectCompanyManagementQueue(await readOriginalCompanyManagementTaskWorkspace(x.input),query);
 assert.equal(again.sourceDigest,q.sourceDigest);
 const changed=await projectCompanyManagementQueue(await readOriginalCompanyManagementTaskWorkspace(
   {...x.input,registryDigest:sha('new registry')}),{...query,expectedSourceDigest:q.sourceDigest});
 assert.equal(changed.status,'SOURCE_CHANGED');
 assert.equal(Object.hasOwn(changed,'rows'),false);
 x.reads.length=0;const before=x.eventReads();
 const empty=await readOriginalCompanyManagementTaskWorkspace({...x.input,taskBindings:[]});
 assert.deepEqual(x.reads,[]);assert.equal(x.eventReads(),before);
 const page=await projectCompanyManagementQueue(empty,query);
 assert.equal(page.counts.tasks,0);
 assert.notEqual(page.sourceDigest,q.sourceDigest);
 const unrelated=await readOriginalCompanyManagementTaskWorkspace({...x.input,taskBindings:[
   {...x.binding,taskId:'task:nonexistent'}]});
 const page2=await projectCompanyManagementQueue(unrelated,{...query,expectedSourceDigest:page.sourceDigest});
 assert.equal(page2.status,'SOURCE_CHANGED');
});
test('task scope is explicit, bounded, canonical and fails closed on ambiguous bindings',async()=>{
 const x=scopedManagementFixture();
 const second={...x.binding,taskId:'task:other'};
 const a=await readOriginalCompanyManagementTaskWorkspace({...x.input,taskBindings:[x.binding,second]});
 const b=await readOriginalCompanyManagementTaskWorkspace({...x.input,taskBindings:[second,x.binding]});
 assert.equal(a.taskScopeDigest,b.taskScopeDigest);
 const full=Array.from({length:512},(_,i)=>i===511?x.binding:{...x.binding,taskId:'task:extra-'+i});
 const fullRead=await readOriginalCompanyManagementTaskWorkspace({...x.input,taskBindings:full});
 assert.equal(fullRead.taskScopeDigest.length,64);
 assert.deepEqual(fullRead.records,a.records.filter(row=>row.taskId===x.binding.taskId));
 for(const taskBindings of [undefined,null,[x.binding,x.binding],[x.binding,{...x.binding,executorId:'person:other'}],
   [{...x.binding,extra:true}],Array.from({length:513},(_,i)=>({...x.binding,taskId:'task:'+i}))]){
   await assert.rejects(readOriginalCompanyManagementTaskWorkspace({...x.input,taskBindings}));
 }
 await assert.rejects(readOriginalCompanyManagementTaskWorkspace({...x.input,registryDigest:'unsigned'}));
});
test('task-scoped read denies malformed selected Event, altered Object and a changing Workspace',async()=>{
 for(const change of [
   x=>{x.draft.event.idempotency_key='wrong';},
   x=>{x.f.events.push(structuredClone(x.draft.event));},
   x=>{x.draft.row.data.text='altered';},
   x=>{x.draft.row.data.executorId='person:other';},
   x=>{let n=0;x.input.kernel.getWorkspace=async()=>({workspace_id:ws,updated_at:String(++n)});}
 ]){
   const x=scopedManagementFixture();change(x);
   await assert.rejects(readOriginalCompanyManagementTaskWorkspace(x.input));
 }
 const x=scopedManagementFixture();
 const readback=await readOriginalCompanyManagementTaskWorkspace(x.input);
 await assert.rejects(projectCompanyManagementQueue({...readback,managementAnalyses:[{}]},{organizationId:org,workspaceId:ws}));
});

function materialSelectionFixture(){
 const x=scopedManagementFixture();
 function add(kind,artifactId,text,overrides={}){
   const d={...data(kind,artifactId,text),sourceKind:'ORIGINAL_COMPANY_WORKAREA',...overrides};
   const objectId='company:work:'+sha(JSON.stringify(companyWorkRecordKeyParts(d)));
   const row={workspace_id:ws,object_id:objectId,schema_id:'iwxa.t3.company-work-record',
     schema_version:'1.0.0',revision:1,data:d};
   const event={workspace_id:ws,object_id:objectId,event_id:'evt:material:'+x.f.rows.length,
     revision:1,idempotency_key:objectId.slice(13),event_type:'iwxa.company.work-record.committed',
     payload:companyWorkEventPayload(d,objectId)};
   x.f.rows.push(row);x.f.events.push(event);return {row,event};
 }
 const doc=add('DOCUMENT','doc:own','Complete approved technical document');
 const history=add('HISTORY','history:own','Work history');
 const hidden=add('DOCUMENT','doc:other','Unselected private content');
 const carrier=add('HISTORY','result-carrier:RES-1','Signed carrier already has dedicated route');
 const choice=row=>({kind:row.data.kind,artifactId:row.data.artifactId,sha256:row.data.sha256});
 const input={kernel:x.input.kernel,organizationId:org,workspaceId:ws,
   ...x.binding,taskSha256:x.own.sha256,materials:[choice(doc.row),choice(history.row)]};
 return {...x,input,doc,history,hidden,carrier,choice};
}
test('material selection retrieves complete exact selected source Object/Event plus original Task, not unselected records',async()=>{
 const x=materialSelectionFixture(),result=await readOriginalCompanyTaskMaterialSelection(x.input);
 assert.equal(result.task.record.kind,'TASK');
 assert.deepEqual(result.task.evidence.object,x.f.rows[0]);
 assert.deepEqual(result.task.evidence.events,[x.f.events[0]]);
 assert.equal(result.selected.length,2);
 assert.deepEqual(new Set(x.reads),new Set([x.f.rows[0].object_id,x.doc.row.object_id,x.history.row.object_id]));
 for(const selected of result.selected){
   const source=[x.doc,x.history].find(v=>v.row.object_id===selected.record.objectId);
   assert.deepEqual(selected.evidence,{object:source.row,events:[source.event]});
   assert.equal(selected.record.text,source.row.data.text);
 }
 assert.equal(result.originalKernelReadback,true);
 assert.equal(result.signedReceiptVerified,false);
 assert.doesNotMatch(JSON.stringify(result),/Unselected private|Foreign department|Other revision|Verified route|Signed carrier already/);
 const again=await readOriginalCompanyTaskMaterialSelection({...x.input,materials:[...x.input.materials].reverse()});
 assert.equal(again.selectionDigest,result.selectionDigest);
});
test('invalid or stale material choices fail before fetching any Object; no whole Workspace fallback',async()=>{
 for(const change of [
   x=>{x.input.materials.push(x.input.materials[0]);},
   x=>{x.input.materials=[];},
   x=>{x.input.materials=[x.choice(x.carrier.row)];},
   x=>{x.input.materials=[x.choice(x.f.rows[1])];},
   x=>{x.input.materials[0].sha256='f'.repeat(64);},
   x=>{x.input.materials[0].text='not a selection';},
   x=>{x.doc.event.payload.executorId='person:other';},
   x=>{x.f.events.push(structuredClone(x.doc.event));},
   x=>{x.f.events.splice(x.f.events.indexOf(x.history.event),1);},
   x=>{x.input.taskSha256='c'.repeat(64);}
 ]){
   const x=materialSelectionFixture();change(x);
   await assert.rejects(readOriginalCompanyTaskMaterialSelection(x.input));
   assert.deepEqual(x.reads,[]);
 }
});
test('material selection refuses changed data, excess evidence and inconsistent Workspace observation',async()=>{
 for(const change of [
   x=>{x.doc.row.data.text+='changed';},
   x=>{x.doc.row.data.extraPrivateField='unrelated data';},
   x=>{x.doc.row.data.text='аб'.repeat(600000);x.doc.row.data.sha256=sha(x.doc.row.data.text);
      x.doc.event.payload=companyWorkEventPayload(x.doc.row.data,x.doc.row.object_id);
      x.input.materials[0]=x.choice(x.doc.row);},
   x=>{let n=0;x.input.kernel.getWorkspace=async()=>({workspace_id:ws,updated_at:String(++n)});}
 ]){
   const x=materialSelectionFixture();change(x);
   await assert.rejects(readOriginalCompanyTaskMaterialSelection(x.input));
 }
});
function materialOwnerFixture(){
 const x=materialSelectionFixture();
 const task={organizationId:org,workspaceId:ws,executorId:x.binding.executorId,taskId:x.binding.taskId,
   taskRevisionId:x.binding.taskRevisionId,packageSha256:x.binding.taskPackageSha256};
 const ctx={kind:'CORP',context_id:'context:employee',actor_id:task.executorId,principal_id:org,
   organization_id:org,role_id:'worker',grant_id:'grant:read',realm_id:'realm:one',
   audience:'host:t3',resource:ws,workspace_id:ws,purpose:'workspace.read',scope_revision:1};
 let active=true,changeSource=false,reads=0;
 const access={currentContext:()=>({...ctx}),actionFor:()=> 'workspace.read',operationDigest:x=>sha(JSON.stringify(x)),
  authorize:req=>({schema:'IWXA_T3_ORGANIZATION_OPERATION_DECISION/1',allowed:true,outcome:'PERMITTED',evidenceOnly:true,
    requestDigest:sha(JSON.stringify(req)),policyDigest:sha('policy'),operationDigest:req.operationDigest,
    evidenceDigest:sha('evidence'),statusSequence:1,organizationId:org,workspaceId:ws,grantId:ctx.grant_id,
    productionActivation:false,doesNotTransferData:true,doesNotAcceptCorporateCopy:true,validUntil:new Date(Date.now()+60000).toISOString()}),
  verifyDecisionBinding:(req,dec)=>dec.requestDigest===sha(JSON.stringify(req))};
 const p=createTrustedOriginalCompanyWorkspacePersistence({kernel:x.input.kernel,selectSignedAccess:()=>access,
   readOriginalSignedTask:()=>task,isHostActive:()=>active,
   readInstalledCompanyArtifact:({kind,artifactId})=>{
     const source=structuredClone(x.f.rows.find(v=>v.data.kind===kind&&v.data.artifactId===artifactId).data);
     delete source.schema;
     if(changeSource&&kind==='DOCUMENT'&&++reads>1){source.text+='changed';source.sha256=sha(source.text);}
     return source;
   }});
 return {x,p,task,ctx,stop:()=>{active=false;},change:()=>{changeSource=true;}};
}
test('native sender rereads selected complete installed artifacts and original signed Task, without writing',async()=>{
 const {x,p}=materialOwnerFixture(),n=x.f.rows.length,e=x.f.events.length;
 const observed=await p.readTaskMaterialsForTransfer(x.input.materials);
 assert.equal(observed.selected.length,2);
 assert.equal(observed.task.record.sha256,x.own.sha256);
 assert.equal(x.f.rows.length,n);assert.equal(x.f.events.length,e);
 assert.equal(p.outcomeUnknown,false);
});
test('native material source refuses changed installed text, lost task/Host and wrong signed subject',async()=>{
 for(const change of [f=>f.change(),f=>f.stop(),f=>{f.task.packageSha256='d'.repeat(64);},
   f=>{f.ctx.actor_id='person:foreign';}]){
   const f=materialOwnerFixture();change(f);
   await assert.rejects(f.p.readTaskMaterialsForTransfer(f.x.input.materials));
 }
});

test('material source digest binds exact original evidence independent of property and selection order',async()=>{
 const x=materialSelectionFixture(),first=await readOriginalCompanyTaskMaterialSelection(x.input);
 x.doc.row.data=Object.fromEntries(Object.entries(x.doc.row.data).reverse());
 x.doc.event.payload=Object.fromEntries(Object.entries(x.doc.event.payload).reverse());
 const reorder=await readOriginalCompanyTaskMaterialSelection({...x.input,materials:[...x.input.materials].reverse()});
 assert.equal(reorder.selectionDigest,first.selectionDigest);
 x.doc.row.data.operationId='operation:changed';
 x.doc.event.payload=companyWorkEventPayload(x.doc.row.data,x.doc.row.object_id);
 const changed=await readOriginalCompanyTaskMaterialSelection(x.input);
 assert.notEqual(changed.selectionDigest,first.selectionDigest);
 x.f.events[0].event_id='evt:other-task-origin';
 const differentTask=await readOriginalCompanyTaskMaterialSelection(x.input);
 assert.notEqual(differentTask.selectionDigest,changed.selectionDigest);
});
