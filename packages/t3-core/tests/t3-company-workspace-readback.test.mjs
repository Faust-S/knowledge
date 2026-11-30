import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {companyWorkRecordKeyParts,companyWorkEventPayload,readOriginalCompanyWorkspace,
  readOriginalCompanyTaskRecords,companyResultCarrierArtifactId,projectCompanyManagementQueue,completeCompanyMergePlan,validateCompanyMergeReceipt} from '../src/t3/company-workspace-readback.mjs';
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
    getObject:async(workspace,id)=>({object:structuredClone(rows.find(row=>row.workspace_id===workspace&&row.object_id===id))})};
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
