// Original canonical owner + physical K036 wire fixtures + real Ed25519
// TEST authority. This exercises route composition, not a production grant
// or the original Runtime's physical persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createProjectProcessSourceOwnerQualificationHarness} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {createWorkspaceMethodThroughSourceOwner} from '../src/modules/base/owners/project-process-method-materialization.mjs';
import {canonicalStringify} from '../src/persistence/canonical-codec.mjs';
import {createTrustedWorkspaceMethodRoutePort,mountTrustedNativePersonalWorkflow} from '../src/t3/workspace-method-stage-reader.mjs';
import {createWorkspaceMethodRoutePort,createNativeWorkflowRelayGate} from '../src/t3/workspace-method-route-port.mjs';
import {createTemporaryOriginalPersonalAuthority} from './support/t3-original-personal-authority.mjs';
const ws='workspace:purchase',svc='iwxa.agent.workspace',projectId='purchase',time='2026-11-29T12:00:00Z';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function setup({nativeMount=false,workspaceExists=true,foreignContext=false}={}){
 const {owner}=await createProjectProcessSourceOwnerQualificationHarness();
 const material={workspace_id:ws,object_id:'offers',revision:1,schema_id:'fixture.material',schema_version:'1.0.0',extensions:{},data:{quantity:150}};
 const draft={templateId:'purchase-method',templateRevision:'1',projectId,name:'Supplier comparison',
  objective:'Select a supplier',domainApplicability:['generic'],materials:[{object_id:'offers',revision:1}],
  steps:[{id:'analyse',name:'Compare offers',actor:'agent',instruction:'Compare purchase offers',dependsOn:[],materialIds:['offers']},
   {id:'recommend',name:'Recommend',actor:'agent',instruction:'Use accepted comparison',dependsOn:['analyse'],materialIds:['offers']}]};
 const {method}=await createWorkspaceMethodThroughSourceOwner({owner,workspaceId:ws,objects:[material],draft,
  recordIds:{project:'project-r1',works:{'purchase.analyse':'analyse-r1','purchase.recommend':'recommend-r1'}},knowledgeAt:time});
 await owner.create('project',{workspaceId:ws,projectId:'without-method',name:'No methodology',domainApplicability:['generic'],recordId:'plain-r1',knowledgeAt:time});
 const objects=[material],records=[];
 for(const [kind,id] of [['project',projectId],['project','without-method'],['work','purchase.analyse'],['work','purchase.recommend']]){
  const history=await owner.history(kind,ws,id);
  const row=history.at(-1),raw=JSON.parse(canonicalStringify(row));
  const object_id='c3-history-'+hash([row.family,id]);
  objects.push({workspace_id:ws,object_id,schema_id:row.family,schema_version:'1.0.0',
    created_by_service:svc,revision:row.revision,deleted_at:null,data:{record:raw}});
  for(const rec of history)records.push({workspace_id:ws,object_id,schema_id:row.family,schema_version:'1.0.0',
    event_id:'c3-revision-'+hash(rec.recordId),revision:rec.revision,record:JSON.parse(canonicalStringify(rec))});
 }
 const op=['getWorkspace','getObject','getObjectRevision','listObjects','listEventsSince','listAssets','getAsset'];
 const authority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,operations:op.map(name=>'t1.'+name),clock:Date.now});
 let selected={workspace_id:ws,deleted_at:null},epoch=1,reads=0,workspaceReads=0;const listeners=new Set();
 const currentWorkspace={get:()=>selected,subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);}};
 const kernel={sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',service_id:svc},
  hasOperation:id=>op.some(name=>id==='t1.'+name),
  getWorkspace:async()=>{workspaceReads++;return workspaceExists?selected:null;},
  getObject:async(w,id)=>{reads++;const row=objects.find(o=>o.workspace_id===w&&o.object_id===id);return row?{object:structuredClone(row),relations:{incoming:[],outgoing:[]}}:null;},
  getObjectRevision:async(w,id)=>records.find(o=>o.workspace_id===w&&o.record.recordId===id)??null,
  listObjects:async q=>{reads++;return structuredClone(objects.filter(o=>o.workspace_id===q.workspace_id&&o.schema_id===q.schema_id));},
  listEventsSince:async()=>[],listAssets:async()=>[],getAsset:async()=>null};
 const accessForRead=()=>foreignContext?{...authority.access,currentContext:async()=>({
  ...(await authority.access.currentContext()),kind:'CORP',organization_id:'org:foreign'})}:authority.access;
 const native=nativeMount?await mountTrustedNativePersonalWorkflow({kernel,accessForRead,
  currentEpoch:()=>epoch,isHostActive:()=>true,subscribeInvalidation:currentWorkspace.subscribe}):
  await createTrustedWorkspaceMethodRoutePort({kernel,accessForRead,currentWorkspace,
  workspaceId:ws,producerServiceId:svc,currentEpoch:()=>epoch,isHostActive:()=>true});
 const ready=await native.request('available',{}),port=createWorkspaceMethodRoutePort(native.request,ready);
 return {native,port,method,authority,get reads(){return reads;},get workspaceReads(){return workspaceReads;},
  get listeners(){return listeners.size;},change(){epoch++;},invalidate(){epoch++;for(const fn of [...listeners])fn();},objects};
}
test('catalogue and complete selection use original protected Project/Work and signed PERSONAL read',async()=>{
 const f=await setup();
 const catalog=await f.port.listMethods(ws);
 assert.deepEqual(catalog,{workspaceId:ws,contextEpoch:'1',methods:[{projectId,name:'Supplier comparison',workCount:2}]});
 const choice=await f.port.selectMethod({workspaceId:ws,projectId,contextEpoch:'1'});
 assert.deepEqual(choice.expected,{projectRef:f.method.projectRef,workRefs:f.method.workRefs});
 assert.deepEqual(choice.stages.map(s=>s.stepId),['analyse','recommend']);
 assert.equal(choice.personal,false);
 assert.deepEqual(choice.tasks,[]);
 assert.equal((await f.port.reader.overview({workspaceId:ws,projectId,expected:choice.expected})).stages.length,2);
 assert.ok(f.authority.proofCount>0);
 const before=f.reads;f.change();
 await assert.rejects(f.port.listMethods(ws),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 assert.equal(f.reads,before);
});
test('catalogue denies foreign area, missing method and revoked personal authority',async()=>{
 const f=await setup();
 await assert.rejects(f.port.listMethods('workspace:other'),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 await assert.rejects(f.port.selectMethod({workspaceId:ws,projectId:'without-method',contextEpoch:'1'}));
 await assert.rejects(f.port.selectMethod({workspaceId:ws,projectId,contextEpoch:'2'}),{code:'T3_METHOD_ROUTE_REQUEST_INVALID'});
 await assert.rejects(f.native.request('readAcceptedRun',{workspaceId:ws}),{code:'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE'});
 f.authority.revoke();const before=f.reads;
 await assert.rejects(f.port.listMethods(ws));assert.equal(f.reads,before);
});

test('Workflow waits for the native relay before the first availability observation',async()=>{
 let release,active=true,calls=[];
 const ready=new Promise(resolve=>{release=resolve;});
 const gate=createNativeWorkflowRelayGate({waitForRelay:()=>ready,isActive:()=>active,
  request:async(verb,input)=>{calls.push([verb,input]);return {available:true};}});
 const availability=gate('available',{});
 await Promise.resolve();
 assert.deepEqual(calls,[]);
 release();
 assert.deepEqual(await availability,{available:true});
 assert.deepEqual(calls,[['available',{}]]);
 active=false;
 await assert.rejects(gate('listMethods',{workspaceId:ws}),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 assert.equal(calls.length,1);
});
test('Workflow never queries a late relay from a revoked context',async()=>{
 let release,active=true,calls=0;
 const ready=new Promise(resolve=>{release=resolve;});
 const gate=createNativeWorkflowRelayGate({waitForRelay:()=>ready,isActive:()=>active,
  request:async()=>{calls++;return {available:true};}});
 const pending=gate('available',{});
 active=false;release();
 await assert.rejects(pending,{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 assert.equal(calls,0);
});

test('native PERSONAL mount obtains its Workspace from signed owner and original Kernel readback',async()=>{
 const f=await setup({nativeMount:true});
 try{
  assert.equal(f.workspaceReads,1);
  assert.equal(f.listeners,1);
  const catalog=await f.port.listMethods(ws);
  assert.deepEqual(catalog.methods,[{projectId,name:'Supplier comparison',workCount:2}]);
  const choice=await f.port.selectMethod({workspaceId:ws,projectId,contextEpoch:'1'});
  assert.deepEqual(choice.expected,{projectRef:f.method.projectRef,workRefs:f.method.workRefs});
  assert.ok(f.authority.proofCount>0);
  f.invalidate();assert.equal(f.listeners,0);
  await assert.rejects(f.port.listMethods(ws),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
 }finally{f.native.dispose();}
});
test('native PERSONAL mount does not accept a corporate context or an absent original Workspace',async()=>{
 await assert.rejects(setup({nativeMount:true,foreignContext:true}),{code:'T3_METHOD_ROUTE_PERSONAL_SCOPE_REQUIRED'});
 await assert.rejects(setup({nativeMount:true,workspaceExists:false}),{code:'T3_METHOD_STAGE_WORKSPACE_REQUIRED'});
});

test('deferred original Workflow negotiation does not cache first-run absence or manufacture optional methods',async()=>{
 const {deferWorkspaceMethodRoutePort}=await import('../src/t3/workspace-method-route-port.mjs');
 const methods=['overview','inspect','previewHandoff','previewContinuation','recoverContinuation'];
 let created=false,reads=0;
 const source=deferWorkspaceMethodRoutePort(async(verb,input)=>{
  assert.equal(verb,'available');assert.deepEqual(input,{});reads++;
  return created?{available:true,methods}:{available:false};
 });
 assert.equal(reads,0);
 assert.equal(await source.resolveAvailable(),null);
 created=true;
 const available=await source.resolveAvailable();
 assert.deepEqual(Object.keys(available.reader),methods);
 assert.equal(available.reader.createPersonalDraft,undefined);
 assert.equal(reads,2);
 const malformed=deferWorkspaceMethodRoutePort(async()=>({available:true,methods:['overview']}));
 await assert.rejects(malformed.resolveAvailable(),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const denied=deferWorkspaceMethodRoutePort(async()=>{throw Object.assign(Error('revoked'),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});});
 await assert.rejects(denied.resolveAvailable(),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});
});

test('stable PERSONAL material relay permits only original receipt creation, without protected history',async()=>{
 const {createOriginalKernelNativeRelay}=await import('../src/t3/original-kernel-native-relay.mjs');
 let epoch=1,kernel;
 const relay=createOriginalKernelNativeRelay({currentEpoch:()=>epoch,
  attachmentProfile:()=>'PERSONAL_ATLAS_MATERIAL',protectedWorkspaceFor:e=>e===epoch?ws:null,
  onAttach:(k,profile)=>{kernel=k;assert.equal(profile,'PERSONAL_ATLAS_MATERIAL');return true;}});
 const granted_operations=['getWorkspace','getObject','listObjects','listEventsSince','listAssets','getAsset',
  'commitObjectGraph','getObjectRevision','createWorkspace'].map(m=>'t1.'+m);
 const info={contract_version:'1.3.0',runtime_version:'0.3.6',service_id:'iwxa.personal-agent.workspace',granted_operations};
 try{
  await assert.rejects(relay.exchange({verb:'attach',payload:{sessionInfo:{...info,service_id:'foreign'}}},epoch),
   {code:'T3_ATLAS_MATERIAL_ORIGINAL_OWNER_REQUIRED'});
  const {sessionId}=await relay.exchange({verb:'attach',payload:{sessionInfo:info}},epoch);
  assert.equal(kernel.hasOperation('t1.getObjectRevision'),false);
  assert.equal(kernel.hasOperation('t1.createWorkspace'),false);
  assert.equal(kernel.hasOperation('t1.commitObjectGraph'),true);
  const receiptId='TRR-atlas-1',text='original receipt',digest=createHash('sha256').update(text).digest('hex');
  const key=hash([ws,receiptId]);
  const data={schema:'IWXA_ATLAS_CALCULATION_MATERIAL/1',title:'Atlas',sourceWorkspaceId:ws,agentWorkspaceId:'personal',
   receiptId,outputDigest:'a'.repeat(64),sha256:digest,operation:'project.inspect',atlasSourceCommit:'b'.repeat(40),
   atlasRevision:'1',currentPlanClaimed:false,attachment:{name:'tool-read-'+receiptId+'.txt',text}};
  const command={workspace_id:ws,idempotency_key:key,object:{object_id:'atlas-material:'+key,
   schema_id:'iwxa.atlas.calculation-material',schema_version:'1.0.0',base_revision:0,data},
   relation_puts:[],relation_deletes:[],event:{event_type:'iwxa.atlas.calculation-material.saved',
    payload:{receiptId,outputDigest:data.outputDigest,sha256:digest,operation:data.operation}}};
  for(const mutate of [
   c=>{c.object.schema_id='iwxa.project';},c=>{c.object.base_revision=1;},
   c=>{c.relation_puts.push({});},c=>{c.object.data.attachment.text+='!';},
   c=>{c.event.payload.receiptId='TRR-other';},c=>{c.object.object_id='other';}]){
   const bad=structuredClone(command);mutate(bad);
   assert.throws(()=>kernel.commitObjectGraph(bad),{code:'T3_ATLAS_MATERIAL_COMMAND_REQUIRED'});
  }
  assert.throws(()=>kernel.getWorkspace('workspace:other'),{code:'T3_ATLAS_MATERIAL_CONTEXT_CHANGED'});
  const write=kernel.commitObjectGraph(command);
  const next=await relay.exchange({verb:'next',payload:{sessionId}},epoch);
  assert.equal(next.method,'commitObjectGraph');assert.deepEqual(next.args,[command]);
  await relay.exchange({verb:'result',payload:{sessionId,id:next.id,ok:true,result:{ok:true}}},epoch);
  assert.deepEqual(await write,{ok:true});
  epoch++;
  assert.throws(()=>kernel.commitObjectGraph(command),{code:'T3_ATLAS_MATERIAL_CONTEXT_CHANGED'});
 }finally{relay.close();}
});

test('stable native route exposes Atlas material scope and never substitutes an empty method catalogue',async()=>{
 const kernel={sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',service_id:'iwxa.personal-agent.workspace'},
  hasOperation:id=>['t1.getWorkspace','t1.getObject','t1.listEventsSince','t1.commitObjectGraph'].includes(id),
  getWorkspace:async()=>({workspace_id:ws,deleted_at:null}),getObject:async()=>null,listEventsSince:async()=>[],
  commitObjectGraph:async()=>{throw Error('unexpected write');}};
 const native=await createTrustedWorkspaceMethodRoutePort({kernel,
  accessForRead:()=>{throw Error('unexpected access');},currentWorkspace:{get:()=>({workspace_id:ws,deleted_at:null})},
  workspaceId:ws,producerServiceId:'iwxa.personal-agent.workspace',currentEpoch:()=>1,isHostActive:()=>true,
  personalComposer:{currentBinding:async()=>({})},personalTaskOwner:{readAtlasCalculationMaterial:async()=>({})}});
 const available=await native.request('available',{});
 assert.equal(available.methodCatalogAvailable,false);
 assert.deepEqual(available.materialScope,{workspaceId:ws,contextEpoch:'1'});
 assert.deepEqual(available.methods,[]);
 assert.equal(available.authoring,undefined);
 const port=createWorkspaceMethodRoutePort(native.request,available);
 assert.equal(port.methodCatalogAvailable,false);assert.ok(port.atlasMaterials);
 await assert.rejects(port.listMethods(ws),{code:'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE'});
 await assert.rejects(port.selectMethod({workspaceId:ws,contextEpoch:'1',projectId:'purchase'}),
  {code:'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE'});
 await assert.rejects(native.request('createMethod',{workspaceId:ws}),{code:'T3_METHOD_ROUTE_OPERATION_UNAVAILABLE'});
 assert.throws(()=>createWorkspaceMethodRoutePort(native.request,{...available,materialScope:null}),
  {code:'T3_METHOD_ROUTE_PORT_INVALID'});
});
