// Qualification of actual reconstructed Runtime plus original signed Host
// subject binding and MessagePort transport. The D1 decision port is a
// controlled test fixture, not a production signed grant or activation.
import { createHash } from 'node:crypto';
import { MessageChannel } from 'node:worker_threads';
import { openK036C3QualificationOwner } from './k036-c3-owner-qualification-adapter.mjs';
import { PROJECT_PROCESS_PROTECTED_SCHEMA_IDS } from '../src/modules/base/owners/project-process-protected-declarations.mjs';
import { createSubjectKernelBinding } from '../src/t3/subject-access-binding.mjs';
import { bindSignedOriginalKernelPort,createIsolatedKernelClient } from '../src/t3/origin-isolated-kernel-transport.mjs';
import { createIsolatedOriginalKernelBootstrap } from '../src/t3/origin-isolated-kernel-bootstrap.mjs';

export async function qualifySignedProtectedRead({writer,reader,noGrantReader,revisionSchema,schemaVersion,serviceId,check,same,expectReject}){
  const scope='qualification-signed-history',foreign='qualification-other-history',op='t1.getObjectRevision';
  await writer.t1.createWorkspace({workspace_id:scope,profile:'personal'});
  await writer.t1.createWorkspace({workspace_id:foreign,profile:'personal'});
  const {owner}=await openK036C3QualificationOwner({client:writer,workspaceId:scope,revisionSchema,schemaVersion,serviceId,
    producerSchemas:PROJECT_PROCESS_PROTECTED_SCHEMA_IDS,historyMode:'protected'});
  const basis={workspaceId:scope,projectId:'original-project',name:'Earlier exact project',domainApplicability:['generic']};
  await owner.create('project',{...basis,recordId:'history-r1',knowledgeAt:'2026-11-29T00:00:00Z'});
  await owner.revise('project',{...basis,name:'Updated project',recordId:'history-r2',baseRevisionId:'history-r1',knowledgeAt:'2026-11-29T00:00:01Z'});
  check('actual reader has separate history grant and no graph write',reader.granted_operations.includes(op)&&!reader.granted_operations.includes('t1.commitObjectGraph'));
  check('actual legacy reader lacks separate history grant',!noGrantReader.granted_operations.includes(op));
  const now=Date.parse('2026-11-29T12:00:00Z'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const context={kind:'PERSONAL',context_id:'context:history',actor_id:'person:1',principal_id:'person:1',
    role_id:'role:reader',grant_id:'grant:history',realm_id:'realm:person',audience:'host:t3',
    resource:scope,workspace_id:scope,purpose:'purpose:work',organization_id:null,scope_revision:1};
  let dispatched=0,decisions=0,allow=true,lastDigest;
  const access={currentContext:()=>context,actionFor:operation=>{
      if(operation!==op)throw Object.assign(Error('explicit history action required'),{code:'T3_TEST_HISTORY_ACTION_REQUIRED'});
      return 'action:history-read';
    },operationDigest:params=>{lastDigest=params;return digest(params);},
    authorize:async request=>{decisions++;return {schema:'IWXA_T3_AUTHORIZATION_DECISION/1',allowed:allow,
      outcome:allow?'PERMITTED':'DENIED',evidenceOnly:true,requestDigest:digest(request),policyDigest:digest('fixture-policy'),
      statusSequence:1,validUntil:new Date(now+60000).toISOString(),evaluatedAt:new Date(now).toISOString(),
      statusObservedAt:new Date(now).toISOString(),authorityPath:[{grantId:request.grantId}]};},
    verifyDecisionBinding:(request,result)=>result.requestDigest===digest(request)};
  const kernel={sessionInfo:{contract_version:reader.contract_version,runtime_version:reader.runtime_version,service_id:reader.service.service_id},
    hasOperation:operation=>reader.granted_operations.includes(operation),
    getObjectRevision:(workspaceId,recordId)=>{dispatched++;return reader.t1.getObjectRevision(workspaceId,recordId);}};
  const bound=createSubjectKernelBinding({kernel,access,clock:()=>now});
  const ch=new MessageChannel(),host=bindSignedOriginalKernelPort({port:ch.port1,createSignedFacade:()=>bound,isActive:()=>true,
    describeOriginalSession:()=>({contract_version:reader.contract_version,runtime_version:reader.runtime_version,
      service:reader.service,mode:reader.mode,granted_levels:reader.granted_levels,granted_operations:reader.granted_operations})});
  const client=createIsolatedKernelClient({port:ch.port2});
  try{
    const bootstrap=createIsolatedOriginalKernelBootstrap({client,serviceId:reader.service.service_id});
    const original=await bootstrap.connect({service_id:reader.service.service_id});
    check('history is negotiated through exact original isolated bootstrap',original.granted_operations.includes(op)&&typeof original.t1.getObjectRevision==='function');
    const before=await writer.t1.getObjectRevision(scope,'history-r1');
    same('signed isolated history returns actual immutable original snapshot',await original.t1.getObjectRevision(scope,'history-r1'),before);
    same('signed operation digest binds exact addressed revision',[lastDigest.operation,lastDigest.input],[op,{workspace_id:scope,record_id:'history-r1'}]);
    same('old and current values remain distinct',[before.record.payload.name,(await original.t1.getObjectRevision(scope,'history-r2')).record.payload.name],['Earlier exact project','Updated project']);
    await expectReject('foreign Workspace refused before original Runtime',()=>original.t1.getObjectRevision(foreign,'history-r1'),['T3_SUBJECT_WORKSPACE_OUT_OF_SCOPE']);
    same('foreign request did not reach D1 or Kernel',[decisions,dispatched],[2,2]);
    allow=false;
    let denied=false;try{await original.t1.getObjectRevision(scope,'history-r1');}catch{denied=true;}
    check('separate signed action denial does not dispatch original Runtime',denied&&decisions===3&&dispatched===2);
    allow=true;
    same('missing historical record retains original null semantics',await original.t1.getObjectRevision(scope,'missing-history'),null);
    check('one original Kernel database only',(await indexedDB.databases()).map(d=>d.name).join(',')==='iwxa-local');
    return {status:'PASS',actualRuntime:true,signedSubjectBinding:true,isolatedTransport:true,productionSignedGrant:false,productionWriteActivation:false,dispatched};
  }finally{client.close();host.close();}
}
