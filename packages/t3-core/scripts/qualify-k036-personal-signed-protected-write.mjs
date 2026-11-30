// Real reconstructed K036 protected Runtime + original signed PERSONAL
// DATA/ACTION + original Project/Process owner harness. Qualification only:
// no production owner activation, installed WebView or new persistence.
import assert from 'node:assert/strict';
import {createPersonalWorkspaceQualificationAuthority} from '../tests/support/personal-workspace-qualification-authority.mjs';
import {createTrustedProtectedProjectProcessClient,createTrustedProtectedProjectProcessWriteOwner,createTrustedProtectedProjectProcessReadOwner} from '../src/t3/workspace-method-stage-reader.mjs';
import {createProtectedRevisionGateway} from '../src/modules/base/owners/project-process-protected-persistence.mjs';
import {createProjectProcessSourceOwnerQualificationHarness} from '../src/modules/base/owners/project-process-source-owner.mjs';
import {createWorkspaceMethodThroughSourceOwner} from '../src/modules/base/owners/project-process-method-materialization.mjs';
import {applyWorkspaceMethodRevision} from '../src/modules/base/owners/project-process-method-revision.mjs';
import {readWorkspaceMethodFromSourceOwner,readHistoricalWorkspaceMethod} from '../src/modules/base/owners/project-process-method-readback.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';

export async function qualifyPersonalSignedProtectedWrite({writer,reconnect,anchorSchema,schemaVersion,serviceId,check,same}){
 const ws='workspace:personal:qualification',projectId='procurement',materialId='offers';
 const authority=createPersonalWorkspaceQualificationAuthority({workspaceId:ws});
 const clock=authority.clock,time=new Date(clock()).toISOString(),later=new Date(clock()+1000).toISOString();
 await writer.t1.createWorkspace({workspace_id:ws,profile:'personal'});
 await writer.t1.commitObjectGraph({workspace_id:ws,idempotency_key:'original-material',
  object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,data:{offers:3}},
  event:{event_type:'qualification.original-material'}});
 let runtime=writer,dispatched=0,permit=true,lose=false,last;
 const methods=['getObject','listObjects','listEventsSince','getObjectRevision','commitObjectGraph'];
 const kernel={sessionInfo:{contract_version:writer.contract_version,runtime_version:writer.runtime_version,service_id:writer.service.service_id},
  hasOperation:op=>runtime.granted_operations.includes(op)};
 for(const name of methods)kernel[name]=async(...args)=>{
  if(name!=='commitObjectGraph')return runtime.t1[name](...args);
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
 authority.revokeAction();
 await assert.rejects(owner.revise('project',{workspaceId:ws,projectId,name:'Denied',domainApplicability:['generic'],
  recordId:'denied-r2',baseRevisionId:'procurement-r1',knowledgeAt:later}));
 check('revoked ACTION leaves original DATA reader intact',dispatched===4&&
  (await reopened.listProjectMethods()).some(row=>row.projectId===projectId));
 same('only original Kernel database observed',(await indexedDB.databases()).map(d=>d.name),['iwxa-local']);
 return {status:'PASS',actualRuntime:true,realSignedPersonalProofs:authority.proofs,
  graphDispatches:dispatched,originalRuntimeReconnect:true,physicalBrowser:false,
  productionWriteActivation:false,productionGrant:false,qualificationHarnessOnly:true};
}
