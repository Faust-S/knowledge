// Real reconstructed K036 protected Runtime + original signed PERSONAL
// DATA/ACTION + original Project/Process owner harness. Qualification only:
// no production owner activation, installed WebView or new persistence.
import assert from 'node:assert/strict';
import {createPersonalWorkspaceQualificationAuthority} from '../tests/support/personal-workspace-qualification-authority.mjs';
import {createTrustedProtectedProjectProcessClient,createTrustedProtectedProjectProcessWriteOwner,createTrustedProtectedProjectProcessReadOwner} from '../src/t3/workspace-method-stage-reader.mjs';
import {createProtectedRevisionGateway} from '../src/modules/base/owners/project-process-protected-persistence.mjs';
import {createProjectProcessSourceOwnerQualificationHarness} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {createWorkspaceMethodThroughSourceOwner} from '../src/modules/base/owners/project-process-method-materialization.mjs';
import {applyWorkspaceMethodRevision,inspectWorkspaceMethodRevision} from '../src/modules/base/owners/project-process-method-revision.mjs';
import {readWorkspaceMethodFromSourceOwner,readHistoricalWorkspaceMethod} from '../src/modules/base/owners/project-process-method-readback.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {qualifyProjectProcessSourceOwnerWithHarness} from '../src/modules/base/owners/project-process-qualification.mjs';
import {createWorkspaceMethodAuthoringPort} from '../src/t3/workspace-method-authoring.mjs';
import {canonicalStringify} from '../src/persistence/canonical-codec.mjs';

// A physical browser witness supplies only the database enumeration through
// its disposable transport; all persistence still belongs to original K036.
// Existing Node qualification keeps its original IndexedDB substrate.
export async function qualifyPersonalSignedProtectedWrite({writer,reconnect,anchorSchema,schemaVersion,serviceId,check,same,
 listDatabases=()=>indexedDB.databases(),stopAtPartial=false}){
 const ws='workspace:personal:qualification',projectId='procurement',materialId='offers';
 const authority=createPersonalWorkspaceQualificationAuthority({workspaceId:ws});
 const clock=authority.clock,time=new Date(clock()).toISOString(),later=new Date(clock()+1000).toISOString();
 await writer.t1.createWorkspace({workspace_id:ws,profile:'personal'});
 await writer.t1.commitObjectGraph({workspace_id:ws,idempotency_key:'original-material',
  object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,data:{offers:3}},
  event:{event_type:'qualification.original-material'}});
 let runtime=writer,dispatched=0,permit=true,lose=false,last,interruptAfter=null;
 const methods=['getObject','listObjects','listEventsSince','getObjectRevision','commitObjectGraph'];
 const kernel={sessionInfo:{contract_version:writer.contract_version,runtime_version:writer.runtime_version,service_id:writer.service.service_id},
  hasOperation:op=>runtime.granted_operations.includes(op)};
 for(const name of methods)kernel[name]=async(...args)=>{
  if(name!=='commitObjectGraph')return runtime.t1[name](...args);
  if(interruptAfter!==null&&dispatched>=interruptAfter)throw Object.assign(Error('qualification interrupted before next original commit'),{code:'QUALIFICATION_PROCESS_INTERRUPTED'});
  dispatched++;last=structuredClone(args[0]);
  const result=await runtime.t1.commitObjectGraph(...args);
  if(lose){lose=false;throw Object.assign(Error('lost qualification acknowledgment after original commit'),{code:'QUALIFICATION_LOST_ACK'});}
  return result;
 };
 const options={kernel,selectSignedAccess:authority.resolve,workspaceId:ws,
  producerServiceId:serviceId,isHostActive:authority.isHostActive,clock};
 const read=await createTrustedProtectedProjectProcessClient(options);
 check('ordinary protected reader has no graph write',read.t1.commitObjectGraph===undefined);
 await assert.rejects(createTrustedProtectedProjectProcessWriteOwner({...options,activationReceipt:{}}),
  {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 check('ordinary product owner activation still closed',dispatched===0);
 const client=await createTrustedProtectedProjectProcessClient({...options,
  protectedProjectProcessPrecondition:()=>permit});
 const action=await authority.resolve('commitObjectGraph').currentContext(),
       data=await authority.resolve('getObjectRevision').currentContext();
 check('actual signed PERSONAL DATA and ACTION are separate',action.grant_id!==data.grant_id&&action.workspace_id===data.workspace_id);
 const {gateway}=await createProtectedRevisionGateway({client,workspaceId:ws,serviceId,readOnly:false});
 const {owner}=await createProjectProcessSourceOwnerQualificationHarness({gateway});
 const objects=[(await client.t1.getObject(ws,materialId)).object];
 const draft={templateId:'procurement-method',templateRevision:'1',projectId,name:'Supplier procurement',
  objective:'Compare commercial offers and recommend supplier',domainApplicability:['generic'],
  materials:[{object_id:materialId,revision:1}],
  steps:[{id:'compare',name:'Compare offers',actor:'agent',instruction:'Compare three offers',dependsOn:[],materialIds:[materialId]},
   {id:'review',name:'Review recommendation',actor:'human',instruction:'Check conclusion',dependsOn:['compare'],materialIds:[]}]};
 const recordIds={project:'procurement-r1',works:{'procurement.compare':'compare-r1','procurement.review':'review-r1'}};
 const created=await createWorkspaceMethodThroughSourceOwner({owner,workspaceId:ws,objects,draft,recordIds,knowledgeAt:time});
 same('three original protected graph writes via signed ACTION',[created.createdCount,dispatched],[3,3]);
 same('saved original method matches exact editor input',created.method.draft,draft);
 const ordinary=createSubjectKernelBinding({kernel,access:authority.resolve('commitObjectGraph'),clock});
 await assert.rejects(ordinary.commitObjectGraph(last),{code:'T3_PROTECTED_OWNER_WRITE_ACTIVATION_PENDING'});
 await assert.rejects(client.t1.commitObjectGraph({...last,idempotency_key:'foreign'}),{code:'T3_PROTECTED_OWNER_PRECONDITION_DENIED'});
 await assert.rejects(client.t1.commitObjectGraph({...last,workspace_id:'workspace:foreign'}));
 check('generic and malformed protected writes never reach Runtime',dispatched===3);
 const target={...draft,steps:draft.steps.map(s=>s.id==='review'?{...s,instruction:'Check costs and delivery commitments'}:s)};
 const attempt={owner,workspaceId:ws,projectId,expected:created.method,draft:target,objects,operationId:'procurement-revision-2',knowledgeAt:later};
 permit=false;
 await assert.rejects(applyWorkspaceMethodRevision(attempt),{code:'T3_PROTECTED_OWNER_PRECONDITION_DENIED'});
 check('missing exact owner consent does not write',dispatched===3);
 permit=true;lose=true;
 const revised=await applyWorkspaceMethodRevision(attempt);
 same('actual committed revision recovered without repeating graph write',[revised.recoveredAckCount,revised.keptCount,dispatched],[1,2,4]);
 same('revised stage matches exact selected method',revised.method.draft,target);
 same('only three current producer objects exist',(await runtime.t1.listObjects({workspace_id:ws})).filter(o=>o.object_id.startsWith('c3-history-')).length,3);
 const historical=await readHistoricalWorkspaceMethod({owner,workspaceId:ws,projectId,
  expected:{projectRef:created.method.projectRef,workRefs:created.method.workRefs}});
 same('previous original method reconstructed from protected history',historical.draft,draft);
 same('original audit closes over four committed records',(await owner.audit()).length,4);
 runtime=await reconnect();
 const reopened=await createTrustedProtectedProjectProcessReadOwner(options);
 same('same original Runtime store reconnect retains current method',(await readWorkspaceMethodFromSourceOwner({owner:reopened,workspaceId:ws,projectId})).draft,target);
 // Interrupt an actual multi-record revision after the first protected
 // write. The qualification runner retains ONLY the exact request JSON,
 // not the old owner, gateway or an imitation persistence layer.
 const restartTarget={...target,objective:'Compare cost, delivery and contractual conditions'};
 const retained=JSON.stringify({workspaceId:ws,projectId,
  expected:{projectRef:revised.method.projectRef,workRefs:revised.method.workRefs},
  draft:restartTarget,operationId:'procurement-revision-restart',knowledgeAt:new Date(clock()+2000).toISOString()});
 interruptAfter=dispatched+1;
 await assert.rejects(applyWorkspaceMethodRevision({...JSON.parse(retained),owner,objects}),
  {code:'QUALIFICATION_PROCESS_INTERRUPTED'});
 same('interrupted original multi-record attempt dispatched exactly one new commit',dispatched,5);
 const partial=await inspectWorkspaceMethodRevision({...JSON.parse(retained),owner,objects});
 same('partial attempt reports confirmed and pending original records',[partial.state,partial.confirmedCount,partial.pendingCount,partial.conflictCount],['PARTIAL',1,2,0]);
 if(stopAtPartial){
  // No authority, owner, catalog or runtime snapshot crosses the process
  // boundary. The test runner retains only the exact request and its digest.
  authority.close();
  return {status:'PARTIAL_CHECKPOINT',request:JSON.parse(retained),attemptDigest:partial.attemptDigest,
   graphDispatches:dispatched,realSignedPersonalProofs:authority.proofs,qualificationHarnessOnly:true,
   productionWriteActivation:false,productionGrant:false};
 }
 runtime=await reconnect();interruptAfter=null;
 const recoveredClient=await createTrustedProtectedProjectProcessClient({...options,
  protectedProjectProcessPrecondition:()=>permit});
 const {gateway:recoveredGateway}=await createProtectedRevisionGateway({client:recoveredClient,workspaceId:ws,serviceId,readOnly:false});
 const {owner:recoveredOwner}=await createProjectProcessSourceOwnerQualificationHarness({gateway:recoveredGateway});
 const recoveredObjects=[(await recoveredClient.t1.getObject(ws,materialId)).object];
 const recoveredAttempt={...JSON.parse(retained),owner:recoveredOwner,objects:recoveredObjects};
 const progress=await inspectWorkspaceMethodRevision(recoveredAttempt);
 same('fresh original owner reconstructs exact partial revision from retained request',[progress.state,progress.confirmedCount,progress.pendingCount,progress.attemptDigest],['PARTIAL',1,2,partial.attemptDigest]);
 const completed=await applyWorkspaceMethodRevision(recoveredAttempt);
 same('resume writes only missing original records',[completed.alreadyPresentCount,completed.revisedCount,dispatched],[1,2,7]);
 same('recovered method is exact, with no duplicated original audit records',[(await readWorkspaceMethodFromSourceOwner({owner:recoveredOwner,workspaceId:ws,projectId})).draft,(await recoveredOwner.audit()).length],[restartTarget,7]);
 authority.revokeAction();
 await assert.rejects(recoveredOwner.revise('project',{workspaceId:ws,projectId,name:'Denied',domainApplicability:['generic'],
  recordId:'denied-r2',baseRevisionId:completed.method.projectRef.recordId,knowledgeAt:new Date(clock()+3000).toISOString()}));
 check('revoked ACTION leaves original DATA reader intact',dispatched===7&&
  (await reopened.listProjectMethods()).some(row=>row.projectId===projectId));
 same('only original Kernel database observed',(await listDatabases()).map(d=>d.name),['iwxa-local']);
 return {status:'PASS',actualRuntime:true,realSignedPersonalProofs:authority.proofs,
  graphDispatches:dispatched,originalRuntimeReconnect:true,partialRevisionRecoveryAfterReconnect:true,retainedExactRequest:true,physicalBrowser:false,
  productionWriteActivation:false,productionGrant:false,qualificationHarnessOnly:true};
}

// Second independent qualification process. Fresh temporary signed identity,
// original read/write ports, no retained JS owner or in-memory record cache.
// This does not represent a restart of the installed Agent Core.
export async function resumePersonalSignedProtectedWrite({writer,checkpoint,serviceId,check,same,listDatabases=()=>indexedDB.databases()}){
 assert.deepEqual(Object.keys(checkpoint).sort(),['attemptDigest','request']);
 const {request,attemptDigest}=checkpoint;
 const ws='workspace:personal:qualification',projectId='procurement',materialId='offers';
 assert.equal(request.workspaceId,ws);assert.equal(request.projectId,projectId);
 assert.equal(request.operationId,'procurement-revision-restart');
 assert.match(attemptDigest,/^[a-f0-9]{64}$/);
 const authority=createPersonalWorkspaceQualificationAuthority({workspaceId:ws});
 const clock=authority.clock;
 let dispatched=0;
 const kernel={sessionInfo:{contract_version:writer.contract_version,runtime_version:writer.runtime_version,service_id:writer.service.service_id},
  hasOperation:op=>writer.granted_operations.includes(op)};
 for(const name of ['getObject','listObjects','listEventsSince','getObjectRevision','commitObjectGraph'])kernel[name]=async(...args)=>{
  if(name==='commitObjectGraph')dispatched++;
  return writer.t1[name](...args);
 };
 const options={kernel,selectSignedAccess:authority.resolve,workspaceId:ws,
  producerServiceId:serviceId,isHostActive:authority.isHostActive,clock};
 try{
  await assert.rejects(createTrustedProtectedProjectProcessWriteOwner({...options,activationReceipt:{}}),
   {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
  check('fresh process still denies ordinary product activation',dispatched===0);
  const reader=await createTrustedProtectedProjectProcessReadOwner(options);
  const historical=await readHistoricalWorkspaceMethod({owner:reader,workspaceId:ws,projectId,expected:request.expected});
  same('fresh signed reader restores exact previous methodology',historical.draft,
   {...request.draft,objective:'Compare commercial offers and recommend supplier'});
  same('fresh process sees five original audit records before resume',(await reader.audit()).length,5);
  const client=await createTrustedProtectedProjectProcessClient({...options,protectedProjectProcessPrecondition:()=>true});
  const {gateway}=await createProtectedRevisionGateway({client,workspaceId:ws,serviceId,readOnly:false});
  const {owner}=await createProjectProcessSourceOwnerQualificationHarness({gateway});
  const objects=[(await client.t1.getObject(ws,materialId)).object];
  const attempt={...request,owner,objects};
  const progress=await inspectWorkspaceMethodRevision(attempt);
  same('fresh process derives exact interrupted attempt',[progress.state,progress.confirmedCount,progress.pendingCount,progress.conflictCount,progress.attemptDigest],
   ['PARTIAL',1,2,0,attemptDigest]);
  same('read and inspection did not issue writes',dispatched,0);
  const completed=await applyWorkspaceMethodRevision(attempt);
  same('only two missing revisions written after process exit',[completed.alreadyPresentCount,completed.revisedCount,completed.attemptDigest,dispatched],[1,2,attemptDigest,2]);
  const current=await readWorkspaceMethodFromSourceOwner({owner:reader,workspaceId:ws,projectId});
  same('fresh reader sees exact completed methodology',current.draft,request.draft);
  const audit=await reader.audit();
  same('exactly seven unique audit records',[audit.length,new Set(audit.map(r=>r.recordId)).size],[7,7]);
  const replay=await applyWorkspaceMethodRevision(attempt);
  same('replaying same request adds no writes',[replay.alreadyPresentCount,replay.revisedCount,dispatched],[3,0,2]);
  same('physical history remains unchanged after replay',(await reader.audit()).length,7);
  authority.revokeAction();
  await assert.rejects(owner.revise('project',{workspaceId:ws,projectId,name:'Denied',domainApplicability:['generic'],
   recordId:'denied-r2',baseRevisionId:completed.method.projectRef.recordId,knowledgeAt:new Date(clock()+3000).toISOString()}));
  check('revoked action leaves fresh reader intact',dispatched===2&&
   (await reader.listProjectMethods()).some(row=>row.projectId===projectId));
  same('only original Kernel database exists',(await listDatabases()).map(d=>d.name),['iwxa-local']);
  return {status:'PASS',realSignedPersonalProofs:authority.proofs,graphDispatches:dispatched,
   qualificationHarnessOnly:true,productionWriteActivation:false,productionGrant:false};
 }finally{authority.close();}
}

// Reuse the ORIGINAL C3 lifecycle and actual method authoring route in one
// rebuilt protected Runtime. All identities and write preconditions are
// ephemeral qualification fixtures; this must never enter a product package.
// The independent .iwxa is produced by original T2, not a fixture codec.
export async function qualifyPersonalSignedProtectedLifecycle({
 writer,reconnect,openEmpty,anchorSchema,schemaVersion,serviceId,check,same,
}){
 const familyWs='ws-c3-qualification',methodWs='ws-c3-method-qualification';
 const routeWs='workspace:personal:original-method-route',targetWs=familyWs+'-independent';
 const methods=['getObject','listObjects','listEventsSince','getObjectRevision','commitObjectGraph'];
 let runtime=writer,epoch=1;
 const counts=new Map(),authorities=[];
 let stopAfter=null;
 const count=ws=>counts.get(ws)??0;
 const open=async(workspaceId,{readOnly=false}={})=>{
  const authority=createPersonalWorkspaceQualificationAuthority({workspaceId});
  authorities.push(authority);
  const kernel={
   sessionInfo:{contract_version:runtime.contract_version,runtime_version:runtime.runtime_version,service_id:runtime.service.service_id},
   hasOperation:op=>runtime.granted_operations.includes(op),
  };
  for(const name of methods)kernel[name]=async(...args)=>{
   if(name!=='commitObjectGraph')return runtime.t1[name](...args);
   assert.equal(args[0].workspace_id,workspaceId);
   if(workspaceId===routeWs&&stopAfter!==null&&count(workspaceId)>=stopAfter)
    throw Object.assign(Error('original route interrupted before next protected commit'),{code:'QUALIFICATION_ROUTE_INTERRUPTED'});
   const result=await runtime.t1.commitObjectGraph(...args);
   counts.set(workspaceId,count(workspaceId)+1);
   return result;
  };
  const options={kernel,selectSignedAccess:authority.resolve,workspaceId,producerServiceId:serviceId,
   isHostActive:authority.isHostActive,clock:authority.clock};
  const read=await createTrustedProtectedProjectProcessClient(options);
  if(readOnly){
   const owner=await createTrustedProtectedProjectProcessReadOwner(options);
   return {authority,owner,client:read};
  }
  const client=await createTrustedProtectedProjectProcessClient({...options,
    protectedProjectProcessPrecondition:()=>authority.isHostActive()===true});
  const {gateway}=await createProtectedRevisionGateway({client,workspaceId,serviceId,readOnly:false});
  const harness=await createProjectProcessSourceOwnerQualificationHarness({gateway});
  return {authority,client,harness,owner:harness.owner};
 };
 for(const workspace_id of [familyWs,methodWs,routeWs])await runtime.t1.createWorkspace({workspace_id,profile:'personal'});
 const family=await open(familyWs),method=await open(methodWs);
 const result=await qualifyProjectProcessSourceOwnerWithHarness(family.harness,method.owner);
 same('original eight-family lifecycle over signed PERSONAL DATA and ACTION',
  [result.status,result.sourceFamiliesQualified.length,result.recordCount,result.auditCount],['PASS',8,24,24]);
 check('no original Result or Acceptance authority added',result.resultAcceptanceScopeRejection.result&&result.resultAcceptanceScopeRejection.acceptance);
 same('all 24 canonical family writes reached the exact Runtime through signed client',count(familyWs),24);
 same('actual family catalog uses eight strict producer schemas',new Set((await runtime.t1.listObjects({workspace_id:familyWs})).map(r=>r.schema_id)).size,8);
 const familyAudit=(await family.owner.audit()).slice().sort((a,b)=>a.recordId.localeCompare(b.recordId));
 const raw=await Promise.all(familyAudit.map(a=>family.client.t1.getObjectRevision(familyWs,a.recordId)));
 same('every signed family record retained its declared physical schema',raw.map(r=>r.schema_id),raw.map(r=>r.record.family));
 same('eight exact release records',raw.filter(r=>r.record.operation==='tombstone').length,8);
 const pack={workspaces:[familyWs],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
 const archive=await runtime.t2.exportPackage(pack);

 // Real material and real user-route adapter. Keep the exact submitted
 // request across a new owner and selection epoch, not a synthesized draft.
 const materialId='offers',projectId='route-procurement';
 await runtime.t1.commitObjectGraph({workspace_id:routeWs,idempotency_key:'original-route-material',
  object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,data:{offers:3}},
  event:{event_type:'qualification.original-material'}});
 let selected=await open(routeWs);
 const portFor=entry=>createWorkspaceMethodAuthoringPort({owner:entry.owner,workspaceId:routeWs,
   contextEpoch:String(epoch),guard:()=>{assert.ok(entry.authority.isHostActive());},
   readObject:(workspaceId,id)=>entry.client.t1.getObject(workspaceId,id)});
 let route=portFor(selected);
 const ctx=()=>({workspaceId:routeWs,contextEpoch:String(epoch),projectId});
 const time=new Date(selected.authority.clock()).toISOString(),later=new Date(selected.authority.clock()+1000).toISOString();
 const draft={templateId:'procurement-method',templateRevision:'1',projectId,name:'Supplier procurement',
  objective:'Compare actual offers',domainApplicability:['generic'],materials:[{object_id:materialId,revision:1}],
  steps:[{id:'analyse',name:'Compare offers',actor:'agent',instruction:'Compare offers',dependsOn:[],materialIds:[materialId]},
   {id:'review',name:'Review',actor:'human',instruction:'Verify recommendation',dependsOn:['analyse'],materialIds:[]}]};
 const first={...ctx(),draft,operationId:'route-create',knowledgeAt:time};
 const never=await route.request('inspectMethodCreation',{...first,reviewAbandonment:true});
 same('never-written original route request is cancellable',[never.abandonCandidate,never.observedWriteCount],[true,0]);
 const created=await route.request('createMethod',first);
 same('actual signed method creation route writes exactly three source records',[created.createdCount,count(routeWs)],[3,3]);
 same('original route independently opens exactly saved source refs',(await route.request('openMethod',ctx())).expected,created.method.expected);
 same('completed creation cannot be abandoned',(await route.request('inspectMethodCreation',{...first,reviewAbandonment:true})).abandonCandidate,false);
 const revisedDraft={...draft,objective:'Compare offers and delivery risks'};
 const attempt={...ctx(),draft:revisedDraft,expected:created.method.expected,operationId:'route-revise',knowledgeAt:later};
 stopAfter=count(routeWs)+1;
 await assert.rejects(route.request('applyMethodRevision',attempt),{code:'QUALIFICATION_ROUTE_INTERRUPTED'});
 same('actual route interrupted after exactly one new protected write',count(routeWs),4);
 const partial=await route.request('inspectMethodRevision',attempt);
 same('actual signed route reports partial original write',[partial.state,partial.confirmedCount,partial.pendingCount],['PARTIAL',1,2]);
 const review=await route.request('inspectMethodRevision',{...attempt,reviewAbandonment:true});
 same('actual historical inspection prevents cancelling partially written request',[review.abandonCandidate,review.observedWriteCount],[false,1]);
 const savedRequest=JSON.parse(JSON.stringify(attempt));
 const previousRoute=route;
 selected.authority.close();
 runtime=await reconnect();epoch++;stopAfter=null;
 selected=await open(routeWs);route=portFor(selected);
 await assert.rejects(previousRoute.request('openMethod',{...ctx(),contextEpoch:'1'}));
 const resumed={...savedRequest,contextEpoch:String(epoch)};
 const before=count(routeWs);
 same('new signed owner and epoch inspect exact retained request',(await route.request('inspectMethodRevision',resumed)).attemptDigest,partial.attemptDigest);
 const completed=await route.request('applyMethodRevision',resumed);
 same('actual signed route resumes only missing records',[completed.alreadyPresentCount,completed.revisedCount,count(routeWs)-before],[1,2,2]);
 same('actual route reopens final method without duplicate audit',[(await route.request('openMethod',ctx())).draft,(await selected.owner.audit()).length],[revisedDraft,6]);
 const abandon={...ctx(),draft:{...revisedDraft,objective:'Not submitted'},expected:completed.method.expected,
   operationId:'route-never-written',knowledgeAt:new Date(selected.authority.clock()+2000).toISOString(),reviewAbandonment:true};
 same('fresh original historical no-write review does not dispatch',
  [(await route.request('inspectMethodRevision',abandon)).abandonCandidate,count(routeWs)],[true,6]);

 // Close all signed owners before creating a genuinely empty original
 // Runtime. Import via its existing T2 preview/commit; reopen using freshly
 // signed DATA scoped to the independent Workspace (not the source).
 for(const authority of authorities)authority.close();
 runtime=await openEmpty();
 const preview=await runtime.t2.importPreview(archive.bytes);
 await runtime.t2.importCommit({preview_token:preview.preview_token,package_digest:preview.package_digest,
  plan:{mode:'new-workspace',target_workspace:targetWs,workspace_id_map:{[familyWs]:targetWs}}});
 check('independent protected copy does not rely on the source Workspace',!await runtime.t1.getWorkspace(familyWs));
 const independent=await open(targetWs,{readOnly:true});
 const importedAudit=(await independent.owner.audit()).slice().sort((a,b)=>a.recordId.localeCompare(b.recordId));
 same('independent signed DATA reads all original record identities',importedAudit.map(a=>a.recordId),familyAudit.map(a=>a.recordId));
 const imported=await Promise.all(raw.map(row=>independent.client.t1.getObjectRevision(targetWs,row.record.recordId)));
 for(let i=0;i<raw.length;i++){
  const original=raw[i],copy=imported[i];
  check('signed independent historical identity '+original.record.recordId,
   copy?.record?.refs?.workspaceId===targetWs&&copy.origin?.workspace_id===familyWs&&
   copy.schema_id===original.schema_id);
  // Both snapshots are ALREADY canonical wire JSON. canonicalStringify is
  // the encoder for decoded source values, and intentionally rejects a
  // reserved $iwxaType in an ordinary object. Compare the full wire shape
  // with Node's exact structural assertion, as in the existing Exchange
  // qualification; do not normalize away raw provenance or temporal tags.
  same('signed readback of exact immutable origin '+original.record.recordId,
   copy.origin.record,original.record);
  same('signed copy transfer binding '+original.record.recordId,copy.origin.transfers,
   [{source_workspace_id:familyWs,target_workspace_id:targetWs,package_digest:archive.package_digest}]);
 }
 const afterImportProofs=independent.authority.proofs;
 independent.authority.close();runtime=await reconnect();
 const cold=await open(targetWs,{readOnly:true});
 same('fresh signed DATA owner restores independent protected audit after Runtime reconnect',
  canonicalStringify((await cold.owner.audit()).slice().sort((a,b)=>a.recordId.localeCompare(b.recordId))),canonicalStringify(importedAudit));
 same('original Kernel uses one Workspace database after independent copy',
  (await indexedDB.databases()).map(d=>d.name),['iwxa-local']);
 return {status:'PASS',sourceFamilies:8,sourceRevisions:24,tombstones:8,signedFamilyWrites:count(familyWs),
  signedMethodFixtureWrites:count(methodWs),signedRouteWrites:count(routeWs),
  signedProofs:authorities.reduce((sum,a)=>sum+a.proofs,0),signedImportReadProofs:afterImportProofs,
  independentProtectedExchange:true,originalMethodRoute:true,partialRecovery:true,originalRuntimeReconnect:true,
  physicalBrowser:false,productionWriteActivation:false,qualificationHarnessOnly:true};
}
