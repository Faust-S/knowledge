import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createTrustedPersonalAtlasMaterialOwner} from '../src/t3/original-personal-atlas-material.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {createPersonalWorkspaceQualificationAuthority} from './support/personal-workspace-qualification-authority.mjs';
import {ATLAS_CALCULATION_MATERIAL_SCHEMA as SCHEMA,
 ATLAS_CALCULATION_MATERIAL_EVENT as EVENT,
 ATLAS_CALCULATION_MATERIAL_DECLARATION as DECLARATION} from '../src/t3/atlas-calculation-material-contract.mjs';
import {createWorkspaceMethodRoutePort,WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS,
 workflowRouteOutcomeUnknown} from '../src/t3/workspace-method-route-port.mjs';

const ws='workspace:personal:qualified',rid='TRR-atlas-material-fixture';
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex');
const source={owner:'iwxa.atlas',workspace_id:'personal',operation:'project.inspect',
 mode:'VERIFIED_NATIVE_HEAD_CALCULATION',nativeHeadRechecked:true,
 status:'CALCULATED',readOnly:true,liveNativeHead:false,acceptanceConfirmed:false,
 source:{revision:'12',snapshotSha256:'a'.repeat(64)},atlas_source_commit:'b'.repeat(40),
 input:{projectId:'project-1'},value:{durationDays:24}};
const input={receiptId:rid,data:source};
const sourceText='Original Atlas receipt '+rid+'\n\n'+JSON.stringify(source);
const acceptedSource={taskId:'TASK-atlas',snapshotId:'CSN-atlas',
 sourcePath:'attachments/01-tool-read-'+rid+'.txt',sha256:sha(sourceText),receiptId:rid};
const graphSource={executionId:'atlas-exec',nodeId:'calculate',
 graphDigest:'d'.repeat(64),artifactDigest:'e'.repeat(64)};
const graphRow={executionId:graphSource.executionId,graphId:'atlas-chain',graphDigest:graphSource.graphDigest};

function fixture({lostAck=false,draftCapability=false,lostDraftAck=false,savedCapability=false}={}){
 const authority=createPersonalWorkspaceQualificationAuthority({workspaceId:ws});
 const objects=new Map(),events=[];
 let commits=0,reads=0,epoch=1,malformed=null,storedReads=0,objectReads=0;
 const bind=()=>({subjectKind:'PERSONAL',sourceWorkspaceId:ws,agentWorkspaceId:'personal',
  contextEpoch:sha(String(epoch))});
 const native={
  readAtlasCalculationMaterial:async(receiptId,data,binding)=>{
   reads++;assert.equal(receiptId,rid);assert.deepEqual(data,source);
   assert.deepEqual(binding,bind());
   const outputDigest=sha(JSON.stringify(data)),text='Original Atlas receipt '+receiptId+'\n\n'+JSON.stringify(data);
   return {sourceWorkspaceId:ws,agentWorkspaceId:'personal',receiptId,outputDigest,
    attachment:{name:'tool-read-'+rid+'.txt',text},sha256:sha(text),
    readOnly:true,currentPlanClaimed:false,...malformed};
  },
 };
 native.listAcceptedTasks=async binding=>{assert.deepEqual(binding,bind());return [{taskId:acceptedSource.taskId,title:'Inspect plan'}];};
 native.listAcceptedAtlasMaterials=async(taskId,binding)=>{
  assert.equal(taskId,acceptedSource.taskId);assert.deepEqual(binding,bind());return [structuredClone(acceptedSource)];};
 native.readAcceptedAtlasMaterial=async(selection,binding)=>{
  assert.deepEqual(selection,acceptedSource);
  return {material:await native.readAtlasCalculationMaterial(rid,source,binding),data:structuredClone(source)};
 };
 native.listAtlasGraphExecutions=async binding=>{assert.deepEqual(binding,bind());return [structuredClone(graphRow)];};
 native.listAtlasGraphMaterials=async(executionId,graphDigest,binding)=>{
  assert.equal(executionId,graphSource.executionId);assert.equal(graphDigest,graphSource.graphDigest);
  assert.deepEqual(binding,bind());return [structuredClone(graphSource)];};
 native.readGraphAtlasMaterial=async(selection,binding)=>{
  assert.deepEqual(selection,graphSource);
  return {material:await native.readAtlasCalculationMaterial(rid,source,binding),data:structuredClone(source)};
 };
 if(savedCapability)native.readStoredAtlasMaterial=async(attachment,binding)=>{
  storedReads++;assert.deepEqual(binding,bind());
  assert.deepEqual(attachment,{name:'tool-read-'+rid+'.txt',text:sourceText});
  return {material:await native.readAtlasCalculationMaterial(rid,source,binding),data:structuredClone(source)};
 };
 const kernel={
  sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',service_id:'iwxa.personal-agent.workspace'},
  hasOperation:op=>['getWorkspace','getObject','listEventsSince','commitObjectGraph'].some(m=>op==='t1.'+m),
  getWorkspace:async id=>({workspace_id:id,deleted_at:null}),
  getObject:async (id,key)=>{objectReads++;return objects.has(key)?{object:structuredClone(objects.get(key)),
    relations:{incoming:[],outgoing:[]}}:null;},
  listEventsSince:async()=>structuredClone(events),
  commitObjectGraph:async cmd=>{
   commits++;
   assert.equal(cmd.workspace_id,ws);assert.equal(cmd.object.base_revision,0);
   assert.equal(cmd.object.schema_id,SCHEMA);assert.deepEqual(cmd.relation_puts,[]);
   assert.deepEqual(cmd.relation_deletes,[]);assert.equal(cmd.event.event_type,EVENT);
   assert.equal(objects.has(cmd.object.object_id),false,'must not dispatch duplicate');
   const object={workspace_id:ws,object_id:cmd.object.object_id,schema_id:SCHEMA,
    schema_version:'1.0.0',revision:1,deleted_at:null,deleted:false,data:structuredClone(cmd.object.data),extensions:{}};
   const event={event_id:'event:atlas-material',workspace_id:ws,object_id:object.object_id,
    event_type:EVENT,revision:1,idempotency_key:cmd.idempotency_key,occurred_at:'2026-12-05T09:00:00.000Z',payload:structuredClone(cmd.event.payload)};
   objects.set(object.object_id,object);events.push(event);
   if(lostAck)throw Error('ORIGINAL_KERNEL_ACK_LOST');
   return {workspace_id:ws,object,event,relations_put:[]};
  },
 };
 let draftWrites=0,confirmations=0,approveDraft=true;
 let draft={workspace_id:'personal',state:'EMPTY_OR_UNREADABLE',draft_digest:sha('empty'),
  text:'',knowledge_sources:[],attachments:[],local_model:null,pending_submission:null,pending_harness:null};
 const composer={currentBinding:bind,...(draftCapability?{composerDraft:async(request,binding)=>{
  assert.deepEqual(binding,bind());
  if(Object.keys(request).length===1)return structuredClone(draft);
  assert.equal(request.expected_draft_digest,draft.draft_digest);
  draftWrites++;
  draft={...draft,state:'SAVED',text:request.text,knowledge_sources:request.knowledge_sources,
   attachments:request.attachments,draft_digest:sha(JSON.stringify(request))};
  if(lostDraftAck)throw Error('DRAFT_ACK_LOST');
  return structuredClone(draft);
 }}:{})};
 const confirmPersonalDraft=draftCapability?async p=>{
  confirmations++;assert.equal(p.kind,'ATLAS_MATERIAL');assert.equal(p.workspaceId,ws);
  assert.equal(p.receiptId,rid);assert.equal(p.onlyEditableDraft,true);return approveDraft;
 }:null;
 const make=()=>createTrustedPersonalAtlasMaterialOwner({kernel,
  selectSignedAccess:authority.resolve,workspaceId:ws,isHostActive:authority.isHostActive,
  personalComposer:composer,personalTaskOwner:native,confirmPersonalDraft,clock:authority.clock});
 return {make,authority,kernel,objects,events,native,
  get commits(){return commits;},get reads(){return reads;},
  get storedReads(){return storedReads;},get objectReads(){return objectReads;},
  get draftWrites(){return draftWrites;},get confirmations(){return confirmations;},
  get draft(){return structuredClone(draft);},setDraft:value=>{draft={...draft,...value};},
  approveDraft:value=>{approveDraft=value;},composer,confirmPersonalDraft,
  changeBinding:()=>{epoch++;},malformed:value=>{malformed=value;}};
}
const confirm=(plan,extra={})=>({...input,expectedCandidateDigest:plan.candidateDigest,confirm:true,...extra});

test('save exact Atlas calculation through original signed PERSONAL DATA and ACTION, then cold readback',async()=>{
 const f=fixture(),owner=f.make(),plan=await owner.preview(input);
 assert.equal(plan.state,'READY_TO_SAVE');assert.equal(plan.currentPlanClaimed,false);
 assert.equal(plan.originalText,sourceText);assert.equal(sha(plan.originalText),plan.sha256);
 assert.equal(f.commits,0);
 await assert.rejects(owner.save(confirm(plan,{confirm:false})),{code:'T3_ATLAS_MATERIAL_CONFIRMATION_REQUIRED'});
 assert.equal(f.commits,0);
 const result=await owner.save(confirm(plan));
 assert.equal(result.state,'SAVED');assert.equal(result.originalKernelReadback,true);
 assert.equal(result.alreadyCommitted,false);assert.equal(f.commits,1);
 const o=f.objects.get(result.objectId);
 assert.equal(o.data.sourceWorkspaceId,ws);assert.equal(o.data.receiptId,rid);
 assert.equal(o.data.currentPlanClaimed,false);
 assert.equal(o.data.sha256,sha(o.data.attachment.text));assert.equal(o.data.atlasRevision,'12');
 assert.equal(o.data.attachment.name,'tool-read-'+rid+'.txt');
 assert.equal((await f.make().recover(input)).objectId,result.objectId);
 assert.equal((await owner.save(confirm(plan))).alreadyCommitted,true);
 assert.equal(f.commits,1);
 assert.ok(f.authority.proofs>0);
});
test('native owner rejects changed candidate, stale selection and mismatched material bytes',async()=>{
 const f=fixture(),owner=f.make(),plan=await owner.preview(input);
 await assert.rejects(owner.save(confirm(plan,{expectedCandidateDigest:'0'.repeat(64)})),
  {code:'T3_ATLAS_MATERIAL_PREVIEW_CHANGED'});
 f.changeBinding();
 await assert.rejects(owner.save(confirm(plan)),{code:'T3_ATLAS_MATERIAL_PREVIEW_CHANGED'});
 f.malformed({sha256:'0'.repeat(64)});
 await assert.rejects(owner.preview(input),{code:'T3_ATLAS_MATERIAL_ATTACHMENT_CHANGED'});
 f.malformed({sourceWorkspaceId:'workspace:other'});
 await assert.rejects(owner.preview(input),{code:'T3_ATLAS_MATERIAL_NATIVE_READBACK_CHANGED'});
 assert.equal(f.commits,0);
});
test('ordinary signed writer cannot fabricate or delete Atlas material and revoked ACTION denies native save',async()=>{
 const f=fixture(),owner=f.make(),plan=await owner.preview(input);
 const normal=createSubjectKernelBinding({kernel:f.kernel,
  access:f.authority.resolve('commitObjectGraph'),clock:f.authority.clock,
  isHostActive:f.authority.isHostActive});
 const command={workspace_id:ws,idempotency_key:'c'.repeat(64),
  object:{object_id:plan.objectId,schema_id:SCHEMA,schema_version:'1.0.0',base_revision:0,data:{}},
  relation_puts:[],relation_deletes:[],event:{event_type:EVENT,payload:{}}};
 await assert.rejects(normal.commitObjectGraph(command),{code:'T3_ATLAS_MATERIAL_NATIVE_OWNER_REQUIRED'});
 await assert.rejects(normal.putObject({workspace_id:ws,object_id:plan.objectId,schema_id:SCHEMA,data:{}}),
  {code:'T3_ATLAS_MATERIAL_NATIVE_OWNER_REQUIRED'});
 f.authority.revokeAction();
 await assert.rejects(owner.save(confirm(plan)));
 assert.equal(f.commits,0);
});
test('lost original graph ACK is reconciled from exact Object and Event without duplicate write',async()=>{
 const f=fixture({lostAck:true}),owner=f.make(),plan=await owner.preview(input);
 await assert.rejects(owner.save(confirm(plan)),{outcome:'UNKNOWN'});
 assert.equal(f.commits,1);
 const observed=await f.make().recover(input);
 assert.equal(observed.state,'SAVED');assert.equal(observed.alreadyCommitted,true);
 assert.equal((await owner.save(confirm(plan))).alreadyCommitted,true);
 assert.equal(f.commits,1);
});
test('a changed material Object or Event cannot be treated as the original calculation',async()=>{
 const f=fixture(),owner=f.make(),plan=await owner.preview(input);
 await owner.save(confirm(plan));
 const object=f.objects.get(plan.objectId);
 object.data.attachment.text+='changed';
 await assert.rejects(owner.recover(input),{code:'T3_ATLAS_MATERIAL_OBJECT_CHANGED'});
 object.data.attachment.text=object.data.attachment.text.slice(0,-7);
 f.events[0].payload.sha256='f'.repeat(64);
 await assert.rejects(owner.recover(input),{code:'T3_ATLAS_MATERIAL_EVENT_CHANGED'});
 assert.equal(f.commits,1);
});
test('optional original Workflow route negotiates only the three exact material operations',async()=>{
 const methods=['overview','inspect','previewHandoff','previewContinuation','recoverContinuation'];
 const calls=[],request=async(verb,payload)=>{calls.push({verb,payload});return true;};
 const plain=createWorkspaceMethodRoutePort(request,{available:true,methods});
 assert.equal(plain.atlasMaterials,undefined);
 const ready=createWorkspaceMethodRoutePort(request,{available:true,methods,atlasMaterials:WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS});
 await ready.atlasMaterials.previewAtlasMaterial(input);
 assert.deepEqual(calls,[{verb:'previewAtlasMaterial',payload:input}]);
 assert.equal(workflowRouteOutcomeUnknown('saveAtlasMaterial'),'T3_ATLAS_MATERIAL_OUTCOME_UNKNOWN');
 assert.throws(()=>createWorkspaceMethodRoutePort(request,{available:true,methods,atlasMaterials:['saveAtlasMaterial']}));
 assert.equal(DECLARATION.json_schema.additionalProperties,false);
 assert.equal(DECLARATION.json_schema.properties.currentPlanClaimed.const,false);
});

test('accepted Task catalog returns locators only and saves the exact original selected calculation',async()=>{
 const f=fixture(),owner=f.make();
 assert.deepEqual(await owner.listAcceptedTasks({}),{workspaceId:ws,tasks:[{taskId:'TASK-atlas',title:'Inspect plan'}]});
 assert.deepEqual(await owner.listAcceptedMaterials({taskId:'TASK-atlas'}),{workspaceId:ws,taskId:'TASK-atlas',materials:[acceptedSource]});
 const raw={acceptedSource},plan=await owner.preview(raw);
 assert.equal(plan.sha256,acceptedSource.sha256);
 assert.equal(f.commits,0);
 const result=await owner.save({...raw,expectedCandidateDigest:plan.candidateDigest,confirm:true});
 assert.equal(result.state,'SAVED');
 assert.equal(f.objects.get(result.objectId).data.attachment.text,sourceText);
 assert.equal((await f.make().recover(raw)).objectId,result.objectId);
 assert.equal(f.commits,1);
 await assert.rejects(owner.preview({acceptedSource:{...acceptedSource,sourcePath:'../private'}}),
  {code:'T3_ATLAS_MATERIAL_SELECTION_INVALID'});
});

test('direct committed Graph material shares the exact original object with the accepted Task source',async()=>{
 const f=fixture(),owner=f.make(),raw={graphSource};
 assert.deepEqual(await owner.listGraphExecutions({}),{workspaceId:ws,executions:[graphRow]});
 assert.deepEqual(await owner.listGraphMaterials({executionId:graphSource.executionId,graphDigest:graphSource.graphDigest}),
  {workspaceId:ws,executionId:graphSource.executionId,graphDigest:graphSource.graphDigest,materials:[graphSource]});
 const plan=await owner.preview(raw),task=await owner.preview({acceptedSource});
 assert.equal(plan.objectId,task.objectId);
 assert.notEqual(plan.candidateDigest,task.candidateDigest);
 assert.equal(plan.sha256,acceptedSource.sha256);
 await assert.rejects(owner.save({...raw,expectedCandidateDigest:task.candidateDigest,confirm:true}),
  {code:'T3_ATLAS_MATERIAL_PREVIEW_CHANGED'});
 assert.equal(f.commits,0);
 const result=await owner.save({...raw,expectedCandidateDigest:plan.candidateDigest,confirm:true});
 assert.equal(result.state,'SAVED');assert.equal(f.commits,1);
 assert.equal((await f.make().recover({acceptedSource})).objectId,result.objectId);
 assert.equal((await f.make().recover(raw)).objectId,result.objectId);
 assert.equal(f.commits,1);
 await assert.rejects(owner.preview({graphSource:{...graphSource,artifactDigest:'bad'}}),
  {code:'T3_ATLAS_MATERIAL_SELECTION_INVALID'});
});

test('saved original Atlas material becomes one editable native draft, never a new Task or computation',async()=>{
 const f=fixture({draftCapability:true}),owner=f.make(),plan=await owner.preview({graphSource});
 const request={graphSource,expectedCandidateDigest:plan.candidateDigest,expectedObjectId:plan.objectId};
 await assert.rejects(owner.createDraft({...request,confirm:true}),{code:'T3_ATLAS_MATERIAL_SAVED_SOURCE_REQUIRED'});
 assert.equal(f.draftWrites,0);
 await owner.save({graphSource,expectedCandidateDigest:plan.candidateDigest,confirm:true});
 await assert.rejects(owner.createDraft({...request,confirm:false}),{code:'T3_ATLAS_MATERIAL_CONFIRMATION_REQUIRED'});
 await assert.rejects(owner.createDraft({...request,expectedCandidateDigest:'0'.repeat(64),confirm:true}),{code:'T3_ATLAS_MATERIAL_PREVIEW_CHANGED'});
 f.approveDraft(false);
 assert.equal((await owner.createDraft({...request,confirm:true})).state,'USER_CANCELLED');
 assert.equal(f.draftWrites,0);
 f.approveDraft(true);
 const ready=await owner.createDraft({...request,confirm:true});
 assert.equal(ready.state,'DRAFT_CONFIRMED');assert.equal(ready.kind,'ATLAS_MATERIAL');
 assert.equal(ready.objectId,plan.objectId);assert.equal(ready.receiptId,rid);
 assert.equal(ready.taskCreated,false);assert.equal(ready.modelInvoked,false);assert.equal(ready.executionPerformed,false);
 assert.equal(f.draftWrites,1);
 assert.deepEqual(f.draft.attachments,[f.objects.get(plan.objectId).data.attachment]);
 assert.deepEqual(f.draft.knowledge_sources,[]);
 assert.equal(f.commits,1);
 assert.equal((await f.make().recoverDraft(request)).state,'DRAFT_ALREADY_PRESENT');
 assert.equal((await f.make().createDraft({...request,confirm:true})).state,'DRAFT_ALREADY_PRESENT');
 assert.equal(f.draftWrites,1);
 f.events[0].payload.sha256='0'.repeat(64);
 await assert.rejects(f.make().recoverDraft(request),{code:'T3_ATLAS_MATERIAL_EVENT_CHANGED'});
 assert.equal(f.draftWrites,1);
});
test('existing draft and pending harness are retained; lost composer reply is resolved by original readback',async()=>{
 const f=fixture({draftCapability:true,lostDraftAck:true}),owner=f.make(),plan=await owner.preview(input);
 await owner.save(confirm(plan));
 const req={...input,expectedObjectId:plan.objectId,expectedCandidateDigest:plan.candidateDigest};
 f.setDraft({state:'SAVED',text:'Other work',draft_digest:sha('other')});
 assert.equal((await owner.createDraft({...req,confirm:true})).state,'DRAFT_OCCUPIED');
 assert.equal(f.draft.text,'Other work');assert.equal(f.confirmations,0);
 f.setDraft({text:'',pending_harness:{pending:true}});
 assert.equal((await owner.createDraft({...req,confirm:true})).state,'DRAFT_OCCUPIED');
 assert.equal(f.draftWrites,0);
 f.setDraft({pending_harness:null,local_model:{name:'chosen',digest:'a'.repeat(64)}});
 assert.equal((await owner.recoverDraft(req)).state,'OUTCOME_UNKNOWN');
 assert.equal(f.confirmations,0);
 assert.equal((await owner.createDraft({...req,confirm:true})).state,'DRAFT_CONFIRMED');
 assert.equal(f.draftWrites,1);assert.equal(f.confirmations,1);
 assert.equal(f.draft.local_model.name,'chosen');
 assert.equal((await f.make().recoverDraft(req)).state,'DRAFT_ALREADY_PRESENT');
 assert.equal(f.draftWrites,1);
});

test('stable native route negotiates saved material composer only with an original confirmation owner',async()=>{
 const f=fixture({draftCapability:true});
 const {createTrustedWorkspaceMethodRoutePort}=await import('../src/t3/workspace-method-stage-reader.mjs');
 const route=await createTrustedWorkspaceMethodRoutePort({kernel:f.kernel,accessForRead:f.authority.resolve,
  workspaceId:ws,currentWorkspace:{get:()=>({workspace_id:ws,deleted_at:null})},
  producerServiceId:'iwxa.personal-agent.workspace',currentEpoch:()=>1,isHostActive:f.authority.isHostActive,
  personalComposer:f.composer,personalTaskOwner:f.native,confirmPersonalDraft:f.confirmPersonalDraft});
 const available=await route.request('available',{});
 assert.equal(available.methodCatalogAvailable,false);
 assert.deepEqual(available.atlasMaterialDrafts,['createAtlasMaterialDraft','recoverAtlasMaterialDraft']);
 const port=createWorkspaceMethodRoutePort(route.request,available);
 const selection={workspaceId:ws,contextEpoch:'1',graphSource};
 const plan=await port.atlasMaterials.previewAtlasMaterial(selection);
 await port.atlasMaterials.saveAtlasMaterial({...selection,expectedCandidateDigest:plan.candidateDigest,confirm:true});
 const request={...selection,expectedCandidateDigest:plan.candidateDigest,expectedObjectId:plan.objectId};
 await assert.rejects(port.atlasMaterialDrafts.createAtlasMaterialDraft({...request,contextEpoch:'2',confirm:true}),
  {code:'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE'});
 assert.equal((await port.atlasMaterialDrafts.createAtlasMaterialDraft({...request,confirm:true})).state,'DRAFT_CONFIRMED');
 assert.equal((await port.atlasMaterialDrafts.recoverAtlasMaterialDraft(request)).state,'DRAFT_ALREADY_PRESENT');
 assert.equal(f.draftWrites,1);assert.equal(f.commits,1);
 assert.throws(()=>createWorkspaceMethodRoutePort(route.request,{...available,atlasMaterialDrafts:['createAtlasMaterialDraft']}),
  {code:'T3_METHOD_ROUTE_PORT_INVALID'});
 assert.equal(workflowRouteOutcomeUnknown('createAtlasMaterialDraft'),'T3_METHOD_DRAFT_OUTCOME_UNKNOWN');
});

test('saved material catalog and direct open use original Object and Event, not a Graph or Task',async()=>{
 const f=fixture({savedCapability:true,draftCapability:true}),owner=f.make();
 assert.equal((await owner.listSavedMaterials({offset:0})).total,0);
 const preview=await owner.preview({graphSource});
 const saved=await owner.save({graphSource,expectedCandidateDigest:preview.candidateDigest,confirm:true});
 const before=f.objectReads;
 const page=await f.make().listSavedMaterials({offset:0});
 assert.equal(page.total,1);assert.equal(page.offset,0);assert.equal(page.materials.length,1);
 assert.equal(f.objectReads,before);assert.equal(f.storedReads,0);
 const selected=page.materials[0].source;
 assert.deepEqual(selected,{objectId:saved.objectId,receiptId:rid,sha256:saved.sha256});
 delete f.native.readGraphAtlasMaterial;delete f.native.readAcceptedAtlasMaterial;
 delete f.native.listAtlasGraphExecutions;delete f.native.listAcceptedTasks;
 const cold=f.make(),input={savedSource:selected};
 const reopened=await cold.preview(input);
 assert.equal(reopened.state,'ALREADY_SAVED');assert.equal(reopened.requiresConfirmation,false);
 assert.equal(reopened.objectId,saved.objectId);assert.equal(reopened.atlasRevision,'12');
 assert.equal(reopened.originalText,sourceText);assert.equal(sha(reopened.originalText),saved.sha256);
 assert.equal(f.objects.get(saved.objectId).data.attachment.text,reopened.originalText);
 assert.equal(f.commits,1);assert.equal(f.draftWrites,0);
 assert.equal((await cold.recover(input)).eventId,saved.eventId);
 await assert.rejects(cold.save({...input,expectedCandidateDigest:reopened.candidateDigest,confirm:true}),
  {code:'T3_ATLAS_MATERIAL_CONFIRMATION_REQUIRED'});
 const draft=await cold.createDraft({...input,expectedCandidateDigest:reopened.candidateDigest,expectedObjectId:saved.objectId,confirm:true});
 assert.equal(draft.state,'DRAFT_CONFIRMED');assert.equal(draft.taskCreated,false);
 assert.deepEqual(f.draft.attachments,[f.objects.get(saved.objectId).data.attachment]);
 assert.equal(f.commits,1);assert.equal(f.draftWrites,1);
 await assert.rejects(cold.preview({savedSource:{...selected,objectId:'atlas-material:'+'f'.repeat(64)}}),
  {code:'T3_ATLAS_MATERIAL_SELECTION_INVALID'});
 f.objects.get(saved.objectId).data.attachment.text+=' modified';
 await assert.rejects(cold.preview(input),{code:'T3_ATLAS_MATERIAL_OBJECT_CHANGED'});
 f.objects.get(saved.objectId).data.attachment.text=sourceText;
 f.events[0].payload.outputDigest='0'.repeat(64);
 await assert.rejects(cold.recover(input),{code:'T3_ATLAS_MATERIAL_EVENT_CHANGED'});
 assert.equal(f.commits,1);assert.equal(f.draftWrites,1);
});
test('paged original event catalogue is bounded and cannot silently shift after a write',async()=>{
 const f=fixture({savedCapability:true}),owner=f.make();
 for(let i=0;i<53;i++){
  const receiptId='TRR-saved-'+i,key=sha(JSON.stringify([ws,receiptId]));
  f.events.push({event_id:'event:saved-'+i,workspace_id:ws,object_id:'atlas-material:'+key,
   revision:1,idempotency_key:key,event_type:EVENT,occurred_at:new Date(Date.UTC(2026,11,5,9,0,i)).toISOString(),
   payload:{receiptId,outputDigest:'a'.repeat(64),sha256:'b'.repeat(64),operation:'project.inspect'}});
 }
 const before=f.objectReads,p=await owner.listSavedMaterials({offset:0});
 assert.equal(p.total,53);assert.equal(p.materials.length,50);
 assert.equal(p.materials[0].source.receiptId,'TRR-saved-52');
 const q=await owner.listSavedMaterials({offset:50,expectedCatalogDigest:p.catalogDigest});
 assert.equal(q.materials.length,3);assert.equal(q.materials.at(-1).source.receiptId,'TRR-saved-0');
 assert.equal(f.objectReads,before);assert.equal(f.storedReads,0);
 f.events.pop();
 await assert.rejects(owner.listSavedMaterials({offset:50,expectedCatalogDigest:p.catalogDigest}),{code:'T3_ATLAS_MATERIAL_CATALOG_CHANGED'});
 f.events.push(structuredClone(f.events[0]));
 await assert.rejects(owner.listSavedMaterials({offset:0}),{code:'T3_ATLAS_MATERIAL_CATALOG_INVALID'});
});

test('stable original route negotiates the saved material catalogue and denies invalid scope',async()=>{
 const f=fixture({savedCapability:true});
 const {createTrustedWorkspaceMethodRoutePort}=await import('../src/t3/workspace-method-stage-reader.mjs');
 const route=await createTrustedWorkspaceMethodRoutePort({kernel:f.kernel,accessForRead:f.authority.resolve,
  workspaceId:ws,currentWorkspace:{get:()=>({workspace_id:ws,deleted_at:null})},
  producerServiceId:'iwxa.personal-agent.workspace',currentEpoch:()=>1,isHostActive:f.authority.isHostActive,
  personalComposer:f.composer,personalTaskOwner:f.native});
 const availability=await route.request('available',{});
 assert.equal(availability.methodCatalogAvailable,false);
 assert.deepEqual(availability.atlasSavedMaterials,['listAtlasSavedMaterials']);
 const port=createWorkspaceMethodRoutePort(route.request,availability);
 const scope={workspaceId:ws,contextEpoch:'1'};
 assert.equal((await port.atlasSavedMaterials.listAtlasSavedMaterials({...scope,offset:0})).total,0);
 await assert.rejects(port.atlasSavedMaterials.listAtlasSavedMaterials({...scope,contextEpoch:'2',offset:0}),
  {code:'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE'});
 await assert.rejects(port.atlasSavedMaterials.listAtlasSavedMaterials({...scope,workspaceId:'other',offset:0}),
  {code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 assert.throws(()=>createWorkspaceMethodRoutePort(route.request,{...availability,atlasSavedMaterials:['listAtlasSavedMaterials','unknown']}),
  {code:'T3_METHOD_ROUTE_PORT_INVALID'});
});
