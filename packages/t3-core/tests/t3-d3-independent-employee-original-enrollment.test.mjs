// Genuine original Ed25519 issuer, actor proofs, STATUS, inherited T2 Kernel
// Object/Event persistence. This is not the installed independent Windows
// employee credential ceremony or full Admin -> Agent -> Admin D3 acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {keyObjectSigner,makeProof,signRecord,iso,digest,evaluate}
  from '../src/t3/access/core.mjs';
import {createOriginalEmployeeEnrollmentOwner}
  from '../src/t3/access/original-employee-enrollment.mjs';
import {createOriginalKernelRegistryStatePort,ORIGINAL_PROOF_KEY_ADMISSION,ORIGINAL_COMPANY_DOCUMENT_POLICY,prepareOriginalEmployeeRegistryRefresh,originalEmployeeRegistryWorkspaceId}
  from '../src/t3/access/original-kernel-registry-state.mjs';
import {verifyOrganizationEnrollment,createOrganizationalOperationGate}
  from '../src/t3/access/organizational-operation.mjs';
import {NOW,model,originalKernelFixture}
  from './support/t3-two-corp-original-authority.mjs';

const time=()=>NOW;
const employee=(id,person)=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 return {privateKey,signer:keyObjectSigner(id,privateKey),record:{
  subjectId:person,environment:'TEST',
  publicKey:publicKey.export({type:'spki',format:'pem'}).toString(),
  status:'ACTIVE',uses:['PROOF'],notBefore:iso(NOW-3600000),
  expiresAt:iso(NOW+3600000)
 }};
};
function setup({wrongManager=false,lostAck=false,pretrustEmployees=true,
 graphKernel=false,workflowTaskCeiling=false,management=false,productionDocument=false,verifyOriginalCompanyDocumentTask=null,registryWorkspaceId='ws:host-registry'}={}){
 const fixture=model(),north=fixture.all.north,
   auth=fixture.policy.authorities['issuer:north'];
 const alice=employee('key:buyer-alice','person:alice'),
   bob=employee('key:buyer-bob','person:bob');
 if(productionDocument){
  fixture.policy.environment='PRODUCTION';
  for(const k of Object.values(fixture.policy.keys))k.environment='PRODUCTION';
  for(const [id,env] of Object.entries(fixture.state.grants))
   fixture.state.grants[id]=signRecord({...env.payload,environment:'PRODUCTION'},fixture.signers[env.keyId]);
  for(const [id,env] of Object.entries(fixture.state.statuses))
   fixture.state.statuses[id]=signRecord({...env.payload,environment:'PRODUCTION'},fixture.signers[env.keyId]);
  alice.record.environment=bob.record.environment='PRODUCTION';
  auth.actions.push('grant.revoke');fixture.policy.actionCatalog['grant.revoke']='ADMINISTRATION';
 }
 if(pretrustEmployees){
  fixture.policy.keys[alice.signer.keyId]=alice.record;
  fixture.policy.keys[bob.signer.keyId]=bob.record;
 }
 auth.roles.push('worker','role:manager','assigner');
 auth.rightClasses.push('ADMINISTRATION','DATA');
 auth.resources.push('authority:issuer:north','workspace:ws:north',
  'subject:org:north','recipient:org:north','field:result','field:task','operation:UPSERT');
 if(workflowTaskCeiling)auth.resources.push('field:workflowInput');
 auth.actions.push('grant.issue','work.prepare','package.export');
 auth.actions.push('workspace.read','workspace.create','workspace.exchange.import',
  'workspace.exchange.export');
 auth.purposes.push('access-administration','work','handoff','assignment');
 auth.purposes.push('workspace.read','workspace.work','workspace.onboarding','workspace.exchange.import',
  'workspace.exchange.export');
 Object.assign(fixture.policy.actionCatalog,{
  'grant.issue':'ADMINISTRATION','work.prepare':'ACTION','package.export':'DATA',
  'workspace.read':'DATA','object.write':'ACTION',
  'workspace.create':'ACTION','workspace.exchange.import':'ACTION',
   'workspace.exchange.export':'DATA'
 });
 if(management){
  const add=(target,values)=>{for(const value of values)
   if(!target.includes(value))target.push(value);};
  add(auth.roles,['reviewer']);
  add(auth.rightClasses,['ACCEPTANCE']);
  add(auth.actions,['activity.read','task.assign','package.accept','package.reject','application.apply']);
  add(auth.purposes,['activity.read','package-reconciliation','application']);
  Object.assign(fixture.policy.actionCatalog,{
   'activity.read':'DATA','task.assign':'ACTION','package.accept':'ACCEPTANCE',
   'package.reject':'ACCEPTANCE','application.apply':'ACTION'
  });
 }
 // The Kernel's immutable initial trust anchor must match the expanded
 // fixture policy exactly. The test-only model keeps an independent copy.
 fixture.state.policy=structuredClone(fixture.policy);
 const admin={...fixture.state.grants['grant:north'].payload,
  id:'grant:admin-north',lineageId:'grant:admin-north',
  roleId:'role:manager',rightClass:'ADMINISTRATION',
  resources:['authority:issuer:north'],actions:productionDocument?['grant.issue','grant.revoke']:['grant.issue'],
  purposes:['access-administration'],evidenceRefs:['evidence:manager-custody']
 };
 fixture.state.grants[admin.id]=signRecord(admin,north.issuerSigner);
 const old=fixture.state.statuses['issuer:north'].payload;
 fixture.state.statuses['issuer:north']=signRecord({...old,
  entries:[...old.entries,{grantId:admin.id,state:'ACTIVE',
    effectiveAt:iso(NOW-2500),evidenceRef:'evidence:manager-custody'}]},
  north.issuerSigner);
 const kernel=originalKernelFixture(),original=kernel.api;
 let dropNext=false;
 const graphCalls=[];
 const persist=async cmd=>{
  const saved=await original.putObject(cmd);
  if(dropNext){dropNext=false;throw Error('SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT');}
  return saved;
 };
 const wrapped=graphKernel?{
  sessionInfo:original.sessionInfo,
  hasOperation:id=>['t1.getObject','t1.listEventsSince','t1.commitObjectGraph'].includes(id),
  getObject:original.getObject,listEventsSince:original.listEventsSince,
  async commitObjectGraph(cmd){
   assert.equal(cmd.workspace_id,registryWorkspaceId);
   assert.match(cmd.idempotency_key,/^[a-f0-9]{64}$/);
   assert.equal(cmd.object.schema_id,'iwxa.t3.access.signed-registry');
   assert.equal(cmd.event.event_type,'t3.access.signed_registry.persisted');
   graphCalls.push(structuredClone(cmd));
   return persist({...cmd.object,workspace_id:cmd.workspace_id,event:cmd.event});
  },
 }:{...original,putObject:persist};
 const opts={kernel:wrapped,workspaceId:registryWorkspaceId,
  trustedPolicy:fixture.policy,clock:time};
 const registry=createOriginalKernelRegistryStatePort(opts);
 const managerSigner=wrongManager?bob.signer:north.credentialSigner;
 const newOwner=()=>createOriginalEmployeeEnrollmentOwner({
  registry,issuerSigner:north.issuerSigner,clock:time,verifyOriginalCompanyDocumentTask,
  trustedOrganization:north.descriptors.organizations[0],
  trustedWorkspaceId:'ws:north',
  proveManager:async({request,challenge})=>
   makeProof(request,challenge,NOW,managerSigner,fixture.policy.environment)
 });
 const owner=newOwner();
 const input=target=>({
  organization:north.descriptors.organizations[0],
  workspaceId:'ws:north',employeePersonId:target.record.subjectId,
  credentialKeyId:target.signer.keyId,
  managerPersonId:'person:operator',
  managerGrantId:admin.id,ttlSeconds:600
 });
 return {fixture,north,alice,bob,registry,kernel,graphCalls,owner,input,newOwner,opts,
  init:()=>registry.commitSignedState(fixture.state),
  loseNext:()=>{dropNext=true;}};
}
test('independent employee grants have genuine Ed25519 proof and one original Kernel commit',async()=>{
 const s=setup();await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 assert.equal(started.signed,false);
 const proof=makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST');
 const issued=await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:proof});
 assert.equal(issued.state,'SIGNED_EMPLOYEE_ENROLLED_NOT_DELIVERED');
 assert.equal(issued.originalSigned,true);
 assert.equal(issued.invitationDelivered,false);
 assert.equal(issued.credential.holderPersonId,'person:alice');
 assert.equal(issued.credential.publicKeyRef,s.alice.signer.keyId);
 assert.notEqual(issued.credential.holderPersonId,'person:operator');
 assert.equal(issued.grantIds.work!==issued.grantIds.export,true);
 assert.deepEqual(issued.workGrant.payload.actions,['work.prepare']);
 assert.deepEqual(issued.exportGrant.payload.actions,['package.export']);
 assert.deepEqual(issued.exportGrant.payload.resources,[
  'workspace:ws:north','subject:org:north','recipient:org:north',
  'field:result','operation:UPSERT'
 ]);
 assert.equal(s.kernel.calls.length,2);
 const signed=await s.registry.readState();
 assert.equal(signed.statusFloor['issuer:north'],2);
 assert.equal(signed.statusFloor['issuer:south'],1);
 assert.equal(verifyOrganizationEnrollment(issued.enrollment,signed,
  s.input(s.alice).organization,NOW).personId,'person:alice');
 const recovered=await s.owner.readEnrollment({
  organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId});
 assert.equal(recovered.state,'ORIGINAL_GRANTS_ACTIVE');
 assert.equal(recovered.safeToReissue,false);
 await assert.rejects(s.owner.begin(s.input(s.alice)),
  {code:'T3_EMPLOYEE_ALREADY_ENROLLED_READBACK_REQUIRED'});
 const second=await s.owner.begin(s.input(s.bob));
 const proof2=makeProof(second.request,second.challenge,NOW,s.bob.signer,'TEST');
 const issued2=await s.owner.complete({enrollmentId:second.enrollmentId,
   employeeProof:proof2});
 assert.equal(issued2.employeePersonId,'person:bob');
 assert.equal(issued2.statusSequence,3);
 assert.equal(s.kernel.calls.length,3);
 const current=await s.registry.readState();
 assert.equal(current.statusFloor['issuer:north'],3);
 assert.equal(current.statusFloor['issuer:south'],1);
});
test('unsigned employee challenge can be cancelled without Kernel writes or grant issuance',async()=>{
 const s=setup();await s.init();
 const first=await s.owner.begin(s.input(s.alice));
 const initialCalls=s.kernel.calls.length;
 assert.equal(typeof s.owner.cancelPending,'function');
 assert.throws(()=>s.owner.cancelPending({
  enrollmentId:first.enrollmentId,employeePersonId:'person:bob'}),
  {code:'T3_EMPLOYEE_CANCEL_AFTER_DISPATCH_FORBIDDEN'});
 assert.throws(()=>s.owner.cancelPending({
  enrollmentId:'different-enrollment',employeePersonId:'person:alice'}),
  {code:'T3_EMPLOYEE_CANCEL_AFTER_DISPATCH_FORBIDDEN'});
 const cancelled=s.owner.cancelPending({
  enrollmentId:first.enrollmentId,employeePersonId:'person:alice'});
 assert.equal(cancelled.state,'UNSUBMITTED_EMPLOYEE_CHALLENGE_CANCELLED');
 assert.equal(cancelled.enrollmentId,first.enrollmentId);
 assert.equal(cancelled.employeePersonId,'person:alice');
 assert.equal(cancelled.originalKernelWriteAttempted,false);
 assert.equal(s.kernel.calls.length,initialCalls);
 assert.throws(()=>s.owner.cancelPending({
  enrollmentId:first.enrollmentId,employeePersonId:'person:alice'}),
  {code:'T3_EMPLOYEE_CANCEL_AFTER_DISPATCH_FORBIDDEN'});
 await assert.rejects(s.owner.complete({
  enrollmentId:first.enrollmentId,
  employeeProof:makeProof(first.request,first.challenge,NOW,s.alice.signer,'TEST')
 }),{code:'T3_EMPLOYEE_ENROLLMENT_CHALLENGE_STALE'});
 const state=await s.registry.readState();
 assert.equal(Object.keys(state.grants).length,
  Object.keys(s.fixture.state.grants).length);
 const second=await s.owner.begin(s.input(s.alice));
 assert.notEqual(second.enrollmentId,first.enrollmentId);
 const issued=await s.owner.complete({
  enrollmentId:second.enrollmentId,
  employeeProof:makeProof(second.request,second.challenge,NOW,s.alice.signer,'TEST')});
 assert.equal(issued.state,'SIGNED_EMPLOYEE_ENROLLED_NOT_DELIVERED');
 assert.equal(s.kernel.calls.length,initialCalls+1);
});
test('original employee proof challenge cannot be cancelled after failed dispatch or lost ACK',async()=>{
 const s=setup({lostAck:true});await s.init();
 const first=await s.owner.begin(s.input(s.alice));
 s.loseNext();
 await assert.rejects(s.owner.complete({
  enrollmentId:first.enrollmentId,
  employeeProof:makeProof(first.request,first.challenge,NOW,s.alice.signer,'TEST')
 }),/SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 assert.throws(()=>s.owner.cancelPending({
  enrollmentId:first.enrollmentId,employeePersonId:'person:alice'
 }),{code:'T3_EMPLOYEE_CANCEL_AFTER_DISPATCH_FORBIDDEN'});
 const restored=await s.owner.readEnrollment({
  organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:first.enrollmentId});
 assert.equal(restored.state,'ORIGINAL_GRANTS_ACTIVE');
 assert.equal(restored.safeToReissue,false);
 assert.equal(s.kernel.calls.length,2);
 assert.throws(()=>s.owner.cancelPending({
  enrollmentId:first.enrollmentId,employeePersonId:'person:alice'
 }),{code:'T3_EMPLOYEE_CANCEL_AFTER_DISPATCH_FORBIDDEN'});
});
test('independent signer cannot be substituted by another employee, unknown trust is denied',async()=>{
 const s=setup();await s.init();
 const start=await s.owner.begin(s.input(s.alice));
 await assert.rejects(s.owner.complete({enrollmentId:start.enrollmentId,
  employeeProof:makeProof(start.request,start.challenge,NOW,s.bob.signer,'TEST')}),
 {code:'T3_EMPLOYEE_PROOF_WRONG_CREDENTIAL'});
 assert.equal(s.kernel.calls.length,1);
 const t=setup();await t.init();
 await assert.rejects(t.owner.begin({...t.input(t.alice),
  credentialKeyId:'key:untrusted'}),{code:'T3_EMPLOYEE_CREDENTIAL_NOT_PRETRUSTED'});
 await assert.rejects(t.owner.begin({...t.input(t.alice),
  workspaceId:'ws:south'}),
  {code:'T3_EMPLOYEE_TRUSTED_ORGANIZATION_CONTEXT_CHANGED'});
 await assert.rejects(t.owner.begin({...t.input(t.alice),
  organization:t.fixture.all.south.descriptors.organizations.find(x=>x.organizationId==='org:south')}),
  {code:'T3_EMPLOYEE_TRUSTED_ORGANIZATION_CONTEXT_CHANGED'});
});
test('manager without original signed administration proof cannot add a worker',async()=>{
 const s=setup({wrongManager:true});await s.init();
 const start=await s.owner.begin(s.input(s.alice));
 await assert.rejects(s.owner.complete({enrollmentId:start.enrollmentId,
  employeeProof:makeProof(start.request,start.challenge,NOW,s.alice.signer,'TEST')}),
 {code:'T3_EMPLOYEE_MANAGER_NOT_AUTHORIZED'});
 assert.equal(s.kernel.calls.length,1);
});
test('original Kernel committed but ACK lost: readback finds it and issuance does not replay',async()=>{
 const s=setup();await s.init();
 const start=await s.owner.begin(s.input(s.alice));
 s.loseNext();
 await assert.rejects(s.owner.complete({enrollmentId:start.enrollmentId,
  employeeProof:makeProof(start.request,start.challenge,NOW,s.alice.signer,'TEST')}),
  /SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 const read=await s.owner.readEnrollment({organizationId:'org:north',
  employeePersonId:'person:alice',enrollmentId:start.enrollmentId});
 assert.equal(read.state,'ORIGINAL_GRANTS_ACTIVE');
 assert.equal(read.safeToReissue,false);
 assert.equal(read.originalSigned,true);
 assert.equal(read.credential.publicKeyRef,s.alice.signer.keyId);
 assert.equal(read.membership.personId,'person:alice');
 assert.equal(read.originalEnrollment.payload.membershipId,
   'member:'+start.enrollmentId);
 assert.equal(s.kernel.calls.length,2);
 await assert.rejects(s.owner.begin(s.input(s.alice)),
  {code:'T3_EMPLOYEE_ALREADY_ENROLLED_READBACK_REQUIRED'});
 // Only a different employee may begin once original committed state has
 // been explicitly reconciled. The lost enrollment is never re-issued.
 const second=await s.owner.begin(s.input(s.bob));
 assert.equal(second.signed,false);
});

test('signed employee grant revocation survives original Kernel readback',async()=>{
 const s=setup();await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 const issued=await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 const before=await s.registry.readState(),grantId=issued.grantIds.export;
 const authorityId='issuer:north',old=before.statuses[authorityId].payload;
 const next=structuredClone(before);
 next.tombstones[grantId]={effectiveAt:iso(NOW),reason:'intent:employee-revoke'};
 next.statuses[authorityId]=signRecord({...old,
  id:'status:employee-revoked',sequence:old.sequence+1,
  issuedAt:iso(NOW),entries:old.entries.map(row=>
    row.grantId===grantId?{...row,state:'REVOKED',effectiveAt:iso(NOW)}:row)
 },s.north.issuerSigner);
 next.statusFloor[authorityId]=old.sequence+1;
 await s.registry.commitSignedState(next);
 const current=await s.owner.readEnrollment({
  organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId});
 assert.equal(current.state,'ORIGINAL_GRANTS_REVOKED_OR_EXPIRED');
 assert.equal(current.safeToReissue,false);
 assert.equal((await s.registry.readState()).statusFloor[authorityId],old.sequence+1);
});


test('independent employee uses ORIGINAL signed organization JIT gate as Personal Agent',async()=>{
 const s=setup();await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 const issued=await s.owner.complete({enrollmentId:started.enrollmentId,
   employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 const cold=await s.owner.readEnrollment({organizationId:'org:north',
   employeePersonId:'person:alice',enrollmentId:started.enrollmentId});
 assert.equal(digest(cold.originalEnrollment),digest(issued.enrollment));
 const workspace=s.north.descriptors.workspaces.find(w=>w.workspaceId==='ws:north');
 const organization=s.north.descriptors.organizations.find(o=>o.organizationId==='org:north');
 const profile={...s.north.profile,
  personId:'person:alice',personalDataRootId:'root:personal:alice',
  personalPublicKeyRefs:['key:personal-alice']};
 const selection={...s.north.selection,
  personId:'person:alice',selectionId:'selection:alice',
  membershipId:issued.membership.membershipId,grantId:issued.grantIds.work,
  selectedAt:iso(NOW-1000)};
 const descriptors={organizations:[organization],workspaces:[workspace],
  memberships:[cold.membership],grants:[cold.binding]};
 const gate=createOrganizationalOperationGate({registry:s.registry});
 const inputs={profile,selection,descriptors,
  credential:cold.credential,enrollment:cold.originalEnrollment,
  operation:{operationId:'task:alice:work',
   productId:'IWXA_PERSONAL_AGENT',audience:'host:t3',
   resource:'ws:north',action:'work.prepare',purpose:'work',
   payloadDigest:'a'.repeat(64)},asOf:iso(NOW)};
 const preview=await gate.preview(inputs);
 assert.equal(preview.credentialKeyId,s.alice.signer.keyId);
 const challenge='real-original-enrollment-actor-challenge';
 const auth={now:iso(NOW),challenge,
  proof:makeProof(preview.request,challenge,NOW,s.alice.signer,'TEST')};
 const accepted=await gate.authorize(inputs,auth);
 assert.equal(accepted.outcome,'PERMITTED');
 assert.equal(accepted.actorId,'person:alice');
 assert.equal(accepted.grantId,issued.grantIds.work);
 assert.equal(accepted.organizationId,'org:north');
 // A separate DATA grant is evaluated by the SAME original T3 Access owner,
 // not inferred from work membership or silently promoted from ACTION.
 const exportRequest={id:'operation:alice:export',
  actorId:'person:alice',principalId:'org:north',roleId:'worker',
  grantId:issued.grantIds.export,audience:'host:t3',
  resource:'workspace:ws:north',action:'package.export',purpose:'handoff',
  realmId:'realm:iwxa',operationDigest:'b'.repeat(64)};
 const exportChallenge='real-original-employee-export-challenge';
 const exportedRight=evaluate(exportRequest,await s.registry.readState(),{
  now:iso(NOW),challenge:exportChallenge,
  proof:makeProof(exportRequest,exportChallenge,NOW,s.alice.signer,'TEST'),
  timeAssurance:'LOCAL_BEST_EFFORT'});
 assert.equal(exportedRight.allowed,true);
 assert.equal(exportedRight.statusSequence,2);
 const forbiddenExport=evaluate({...exportRequest,resource:'workspace:ws:south'},
  await s.registry.readState(),{
   now:iso(NOW),challenge:exportChallenge,
   proof:makeProof({...exportRequest,resource:'workspace:ws:south'},
     exportChallenge,NOW,s.alice.signer,'TEST'),
   timeAssurance:'LOCAL_BEST_EFFORT'});
 assert.equal(forbiddenExport.allowed,false);

 const replaced=await gate.authorize(inputs,{...auth,
  proof:makeProof(preview.request,challenge,NOW,s.bob.signer,'TEST')});
 assert.equal(replaced.allowed,false);
 assert.equal(replaced.outcome,'DENIED');
 // A signed work right cannot silently turn into export or administration.
 const escalation={...inputs,operation:{...inputs.operation,action:'grant.issue'}};
 const refused=await gate.authorize(escalation,auth);
 assert.equal(refused.allowed,false);
 assert.equal(s.kernel.calls.length,2);
});


function trustProof(s,{employee=s.alice,manager=s.north.credentialSigner,
  proofSigner=employee.signer}={}){
 const authorityId='issuer:north',organizationId='org:north',
  employeeWorkspaceId='ws:north',credentialKeyId=employee.signer.keyId,
  keyRecord=employee.record;
 const operationDigest=digest({schema:ORIGINAL_PROOF_KEY_ADMISSION,
  authorityId,organizationId,employeeWorkspaceId,credentialKeyId,keyRecord});
 const managerRequest={id:'proof-key:manager',actorId:'person:operator',
  principalId:organizationId,roleId:'role:manager',grantId:'grant:admin-north',
  audience:'host:t3',resource:'authority:'+authorityId,
  action:'grant.issue',purpose:'access-administration',
  realmId:'realm:iwxa',operationDigest};
 const employeeRequest={id:'proof-key:employee',actorId:employee.record.subjectId,
  principalId:organizationId,roleId:'worker',grantId:'proof-key:prospective',
  audience:'t3.employee.enrollment',resource:employeeWorkspaceId,
  action:'work.prepare',purpose:'work',
  realmId:'realm:iwxa',operationDigest};
 const managerChallenge='manager-original-admission-challenge';
 const employeeChallenge='employee-original-proof-challenge';
 return {authorityId,organizationId,employeeWorkspaceId,
  credentialKeyId,keyRecord,issuerSigner:s.north.issuerSigner,
  managerRequest,managerChallenge,
  managerProof:makeProof(managerRequest,managerChallenge,NOW,manager,keyRecord.environment),
  employeeRequest,employeeChallenge,
  employeeProof:makeProof(employeeRequest,employeeChallenge,NOW,proofSigner,keyRecord.environment)};
}
test('new independent employee proof credential is admitted by original signed STATUS with one Kernel Object/Event',async()=>{
 const s=setup({pretrustEmployees:false});await s.init();
 await assert.rejects(s.owner.begin(s.input(s.alice)),
  {code:'T3_EMPLOYEE_CREDENTIAL_NOT_PRETRUSTED'});
 const args=trustProof(s);
 const admitted=await s.registry.admitProofCredential(args);
 assert.equal(admitted.state,'ORIGINAL_PROOF_CREDENTIAL_ADMITTED');
 assert.equal(admitted.kernelRevision,2);
 assert.equal(admitted.statusSequence,2);
 assert.equal(s.kernel.calls.length,2);
 const observed=await s.registry.readProofCredential({
  credentialKeyId:args.credentialKeyId,
  employeePersonId:'person:alice',authorityId:'issuer:north'});
 assert.equal(observed.state,'ORIGINAL_PROOF_CREDENTIAL_ADMITTED');
 assert.equal(observed.safeToRetry,false);
 const cold=createOriginalKernelRegistryStatePort({
  kernel:s.kernel.api,workspaceId:'ws:host-registry',
  trustedPolicy:s.fixture.policy,clock:time
 });
 const newState=await cold.readState();
 assert.equal(newState.policy.keys[args.credentialKeyId].subjectId,'person:alice');
 assert.equal(newState.statusFloor['issuer:north'],2);
 assert.equal(digest(newState.policy),admitted.policyDigest);
 // An authenticated original Kernel Event may add only this single proven
 // independent employee as a task recipient; never a wildcard or coworker.
 const resources=newState.policy.authorities['issuer:north'].resources;
 assert.equal(admitted.recipientResource,'recipient:person:alice');
 assert.equal(resources.includes('recipient:person:alice'),true);
 assert.equal(resources.includes('recipient:person:bob'),false);
 assert.equal(resources.includes('recipient:*'),false);
 assert.equal(newState.policy.keys[args.credentialKeyId].uses.join(),'PROOF');
 assert.equal(s.fixture.policy.authorities['issuer:north'].resources
   .includes('recipient:person:alice'),false);
 await assert.rejects(cold.admitProofCredential(args),
  {code:'T3_ACCESS_PROOF_KEY_ALREADY_PRESENT'});
 const started=await s.owner.begin(s.input(s.alice));
 const issued=await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 assert.equal(issued.employeePersonId,'person:alice');
 assert.equal(issued.statusSequence,3);
 assert.equal(s.kernel.calls.length,3);
 const restored=await cold.readState();
 assert.equal(restored.grants[issued.grantIds.work].payload.holderId,'person:alice');
 assert.equal(restored.statusFloor['issuer:north'],3);
});
test('manager receives only original signed DATA export for independently enrolled Task recipient',async()=>{
 const s=setup({pretrustEmployees:false});await s.init();
 await s.registry.admitProofCredential(trustProof(s));
 const enrollment=await s.owner.begin(s.input(s.alice));
 const issued=await s.owner.complete({enrollmentId:enrollment.enrollmentId,
  employeeProof:makeProof(enrollment.request,enrollment.challenge,NOW,
   s.alice.signer,'TEST')});
 assert.equal(issued.state,'SIGNED_EMPLOYEE_ENROLLED_NOT_DELIVERED');
 const grantArgs={organizationId:'org:north',
  employeePersonId:'person:alice',enrollmentId:enrollment.enrollmentId,
  managerPersonId:'person:operator',managerGrantId:'grant:admin-north'};
 const signed=await s.owner.issueTaskGrant(grantArgs);
 assert.equal(signed.state,'ORIGINAL_MANAGER_TASK_DATA_ACTIVE');
 assert.equal(signed.recipientId,'person:alice');
 assert.equal(signed.taskSigned,false);
 assert.equal(signed.taskDelivered,false);
 assert.equal(signed.originalReadback,true);
 assert.equal(signed.safeToReissue,false);
 assert.equal(signed.grant.keyId,s.north.issuerSigner.keyId);
 assert.deepEqual(signed.grant.payload.resources,[
   'workspace:ws:north','subject:org:north','recipient:person:alice',
   'field:task','operation:UPSERT']);
 assert.deepEqual(signed.grant.payload.actions,['package.export']);
 assert.deepEqual(signed.grant.payload.purposes,['assignment']);
 assert.equal(signed.grant.payload.holderId,'person:operator');
 assert.equal(signed.grant.payload.roleId,'assigner');
 assert.equal(s.kernel.calls.length,4);
 const cold=createOriginalKernelRegistryStatePort({
  kernel:s.kernel.api,workspaceId:'ws:host-registry',
  trustedPolicy:s.fixture.policy,clock:time});
 const same=await s.owner.readTaskGrant(grantArgs);
 assert.equal(same.grantId,signed.grantId);
 assert.equal(same.statusSequence,signed.statusSequence);
 const req={id:'task:manager-signed-export',actorId:'person:operator',
  principalId:'org:north',roleId:'assigner',grantId:signed.grantId,
  audience:'host:t3',resource:'recipient:person:alice',
  action:'package.export',purpose:'assignment',realmId:'realm:iwxa',
  operationDigest:'f'.repeat(64)};
 const challenge='exact-independent-employee-task-export-proof';
 const authority=evaluate(req,await cold.readState(),{
  now:iso(NOW),challenge,
  proof:makeProof(req,challenge,NOW,s.north.credentialSigner,'TEST'),
  timeAssurance:'LOCAL_BEST_EFFORT'});
 assert.equal(authority.allowed,true);
 const other={...req,resource:'recipient:person:bob'};
 const forbidden=evaluate(other,await cold.readState(),{
  now:iso(NOW),challenge,
  proof:makeProof(other,challenge,NOW,s.north.credentialSigner,'TEST'),
  timeAssurance:'LOCAL_BEST_EFFORT'});
 assert.equal(forbidden.allowed,false);
 await assert.rejects(s.owner.issueTaskGrant(grantArgs),
  {code:'T3_EMPLOYEE_TASK_GRANT_EXISTS_USE_READBACK'});
 await assert.rejects(s.owner.readTaskGrant({...grantArgs,
   employeePersonId:'person:bob'}));
 assert.equal(s.kernel.calls.length,4);
});
test('lost Kernel ACK for manager Task DATA grant is read-only recoverable, never reissued',async()=>{
 // Installed Admin uses original T2 commitObjectGraph, not direct putObject.
 const s=setup({pretrustEmployees:false,graphKernel:true});await s.init();
 await s.registry.admitProofCredential(trustProof(s));
 const enrollment=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:enrollment.enrollmentId,
  employeeProof:makeProof(enrollment.request,enrollment.challenge,NOW,
   s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'};
 s.loseNext();
 await assert.rejects(s.owner.issueTaskGrant(args),
  /SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 const recovered=await s.owner.readTaskGrant(args);
 assert.equal(recovered.state,'ORIGINAL_MANAGER_TASK_DATA_ACTIVE');
 assert.equal(recovered.originalReadback,true);
 assert.equal(recovered.safeToReissue,false);
 assert.equal(s.kernel.calls.length,4);
 assert.equal(s.graphCalls.length,4);
 assert.equal(new Set(s.graphCalls.map(x=>x.idempotency_key)).size,4);
 await assert.rejects(s.owner.issueTaskGrant(args),
  {code:'T3_EMPLOYEE_TASK_GRANT_OUTCOME_UNKNOWN_READBACK'});
});
test('proof-key admission refuses unauthorized manager, wrong employee key and cross-scope change before Kernel commit',async()=>{
 for(const variant of ['manager','employee','organization']){
  const s=setup({pretrustEmployees:false});await s.init();
  const args=trustProof(s);
  if(variant==='manager')
   args.managerProof=makeProof(args.managerRequest,args.managerChallenge,NOW,
     s.bob.signer,'TEST');
  if(variant==='employee')
   args.employeeProof=makeProof(args.employeeRequest,args.employeeChallenge,NOW,
     s.bob.signer,'TEST');
  if(variant==='organization')args.organizationId='org:south';
  const old=await s.registry.readState();
  await assert.rejects(s.registry.admitProofCredential(args));
  const after=await s.registry.readState();
  assert.equal(digest(after),digest(old));
  assert.equal(s.kernel.calls.length,1);
 }
});


test('original proof-key trust refuses a second manager credential even with a valid signature',async()=>{
 const s=setup({pretrustEmployees:false});await s.init();
 const twin=employee('key:operator-double','person:operator');
 const args=trustProof(s,{employee:twin,proofSigner:twin.signer});
 await assert.rejects(s.registry.admitProofCredential(args),
  {code:'T3_ACCESS_PROOF_KEY_EMPLOYEE_MUST_BE_INDEPENDENT'});
 assert.equal(s.kernel.calls.length,1);
});
test('lost ACK after signed credential trust writes exactly one original Kernel event',async()=>{
 const s=setup({pretrustEmployees:false});await s.init();
 const args=trustProof(s);s.loseNext();
 await assert.rejects(s.registry.admitProofCredential(args),
  /SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 const recovered=await s.registry.readProofCredential({
  authorityId:args.authorityId,credentialKeyId:args.credentialKeyId,
  employeePersonId:'person:alice'});
 assert.equal(recovered.state,'ORIGINAL_PROOF_CREDENTIAL_ADMITTED');
 assert.equal(recovered.safeToRetry,false);
 assert.equal(s.kernel.calls.length,2);
 await assert.rejects(s.registry.admitProofCredential(args),
  {code:'T3_ACCESS_PROOF_KEY_ALREADY_PRESENT'});
 assert.equal(s.kernel.calls.length,2);
});
test('unsigned proof-key injection into Kernel Object/Event cannot update initial trusted issuer policy',async()=>{
 const s=setup({pretrustEmployees:false});await s.init();
 const {api}=s.kernel;
 const prior=(await api.getObject('ws:host-registry','t3.access.signed-registry')).object;
 const poisoned=structuredClone(prior.data);
 poisoned.policy.keys['key:rogue-employee']=s.alice.record;
 poisoned.policy.keys['key:rogue-employee'].subjectId='person:rogue';
 const revised=prior.revision+1;
 await api.putObject({workspace_id:'ws:host-registry',
  object_id:'t3.access.signed-registry',
  schema_id:'iwxa.t3.access.signed-registry',schema_version:'1.0.0',
  base_revision:prior.revision,data:poisoned,extensions:{},
  event:{event_type:'t3.access.signed_registry.persisted',payload:{
    object_id:'t3.access.signed-registry',revision:revised,
    policy_digest:digest(poisoned.policy),
    state_digest:digest(poisoned),status_sequences:poisoned.statusFloor
  }}});
 await assert.rejects(s.registry.readState(),
  {code:'T3_ACCESS_REGISTRY_ORIGINAL_HISTORY_CONFLICT'});
});

test('original installed Admin graph-only Kernel admits two independently signed employees and recovers from cold readback',async()=>{
 const s=setup({graphKernel:true,pretrustEmployees:false});await s.init();
 for(const who of [s.alice,s.bob]){
   const params=trustProof(s,{employee:who,proofSigner:who.signer});
   const admitted=await s.registry.admitProofCredential(params);
   assert.equal(admitted.exactReadback,true);
   const challenge=await s.owner.begin(s.input(who));
   const originalSigned=await s.owner.complete({
     enrollmentId:challenge.enrollmentId,
     employeeProof:makeProof(challenge.request,challenge.challenge,NOW,who.signer,'TEST')
   });
   assert.equal(originalSigned.state,'SIGNED_EMPLOYEE_ENROLLED_NOT_DELIVERED');
   const cold=createOriginalKernelRegistryStatePort({
     kernel:{
       sessionInfo:{contract_version:'1.3.0'},
       hasOperation:op=>['t1.commitObjectGraph','t1.getObject','t1.listEventsSince'].includes(op),
       commitObjectGraph:async()=>{throw Error('COLD_RECOVERY_MUST_BE_READ_ONLY');},
       getObject:s.kernel.api.getObject,
       listEventsSince:s.kernel.api.listEventsSince,
     },
     workspaceId:'ws:host-registry',trustedPolicy:s.fixture.policy,clock:time
   });
   const state=await cold.readState();
   assert.equal(state.grants[originalSigned.grantIds.work].payload.holderId,
     who.record.subjectId);
   const recovery=await s.owner.readEnrollment({
     organizationId:'org:north',employeePersonId:who.record.subjectId,
     enrollmentId:challenge.enrollmentId
   });
   assert.equal(recovery.state,'ORIGINAL_GRANTS_ACTIVE');
   assert.equal(digest(recovery.originalEnrollment),digest(originalSigned.enrollment));
   // The REAL installed Admin Kernel is graph-only. Grant a distinct
   // manager-held DATA export for this same independently proved worker
   // using its signed STATUS and original atomic graph, then cold-read it.
   const grantArgs={organizationId:'org:north',
     employeePersonId:who.record.subjectId,enrollmentId:challenge.enrollmentId,
     managerPersonId:'person:operator',managerGrantId:'grant:admin-north'};
   const data=await s.owner.issueTaskGrant(grantArgs);
   assert.equal(data.state,'ORIGINAL_MANAGER_TASK_DATA_ACTIVE');
   assert.equal(data.originalReadback,true);
   assert.equal(data.recipientId,who.record.subjectId);
   assert.deepEqual(data.grant.payload.resources,[
     'workspace:ws:north','subject:org:north',
     'recipient:'+who.record.subjectId,'field:task','operation:UPSERT']);
   const readAfterGraph=await cold.readState();
   assert.equal(readAfterGraph.grants[data.grantId].payload.holderId,'person:operator');
   const same=await s.owner.readTaskGrant(grantArgs);
   assert.equal(same.grantId,data.grantId);
   await assert.rejects(s.owner.issueTaskGrant(grantArgs),
     {code:'T3_EMPLOYEE_TASK_GRANT_EXISTS_USE_READBACK'});
 }
 assert.equal(s.graphCalls.length,7);
 assert.equal(s.kernel.calls.length,7);
 assert.equal(new Set(s.graphCalls.map(row=>row.idempotency_key)).size,7);
 assert.equal((await s.registry.readState()).statusFloor['issuer:north'],7);
});


test('explicit structured Workflow DATA grant is independently issued and read back without upgrading legacy Task grant',async()=>{
 const s=setup({pretrustEmployees:false,graphKernel:true,workflowTaskCeiling:true});await s.init();
 await s.registry.admitProofCredential(trustProof(s));
 const enrollment=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:enrollment.enrollmentId,
  employeeProof:makeProof(enrollment.request,enrollment.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'};
 const legacy=await s.owner.issueTaskGrant(args),v2={...args,taskProfileVersion:'2'};
 assert.equal((await s.owner.readTaskGrant(v2)).state,'ORIGINAL_MANAGER_TASK_DATA_NOT_FOUND');
 const signed=await s.owner.issueTaskGrant(v2);
 assert.equal(signed.state,'ORIGINAL_MANAGER_TASK_DATA_ACTIVE');
 assert.equal(signed.taskProfileVersion,'2');
 assert.notEqual(signed.grantId,legacy.grantId);
 assert.deepEqual(signed.grant.payload.resources,[
  'workspace:ws:north','subject:org:north','recipient:person:alice',
  'field:task','field:workflowInput','operation:UPSERT']);
 assert.equal(signed.grant.payload.evidenceRefs.includes('task-profile:2'),true);
 assert.equal(signed.grant.payload.resources.includes('field:result'),false);
 assert.equal(signed.taskSigned,false);
 assert.equal(signed.taskDelivered,false);
 assert.equal((await s.owner.readTaskGrant(args)).grantId,legacy.grantId);
 assert.equal((await s.owner.readTaskGrant(v2)).grantId,signed.grantId);
 assert.deepEqual((await s.registry.readState()).grants[legacy.grantId],legacy.grant);
 assert.equal(s.graphCalls.length,5);
 await assert.rejects(s.owner.issueTaskGrant(v2),{code:'T3_EMPLOYEE_TASK_GRANT_EXISTS_USE_READBACK'});
 await assert.rejects(s.owner.issueTaskGrant({...args,taskProfileVersion:'3'}),{code:'T3_EMPLOYEE_TASK_GRANT_PROFILE_INVALID'});
 await assert.rejects(s.owner.readTaskGrant({...v2,employeePersonId:'person:bob'}));
 assert.equal(s.graphCalls.length,5);
});

test('structured Workflow grant requires the original authority ceiling and cannot be issued concurrently',async()=>{
 const s=setup({pretrustEmployees:false});await s.init();
 await s.registry.admitProofCredential(trustProof(s));
 const enrollment=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:enrollment.enrollmentId,
  employeeProof:makeProof(enrollment.request,enrollment.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'};
 await assert.rejects(s.owner.issueTaskGrant({...args,taskProfileVersion:'2'}),
  {code:'T3_EMPLOYEE_TASK_GRANT_SIGNED_CEILING_REQUIRED'});
 assert.equal(s.kernel.calls.length,3);
 const first=s.owner.issueTaskGrant(args);
 await assert.rejects(s.owner.issueTaskGrant(args),{code:'T3_EMPLOYEE_TASK_GRANT_IN_PROGRESS'});
 assert.equal((await first).state,'ORIGINAL_MANAGER_TASK_DATA_ACTIVE');
 assert.equal(s.kernel.calls.length,4);
});

test('lost ACK of structured Workflow grant is recovered only by its exact profile',async()=>{
 const s=setup({pretrustEmployees:false,graphKernel:true,workflowTaskCeiling:true});await s.init();
 await s.registry.admitProofCredential(trustProof(s));
 const enrollment=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:enrollment.enrollmentId,
  employeeProof:makeProof(enrollment.request,enrollment.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'},v2={...args,taskProfileVersion:'2'};
 s.loseNext();
 await assert.rejects(s.owner.issueTaskGrant(v2),/SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 assert.equal((await s.owner.readTaskGrant(args)).state,'ORIGINAL_MANAGER_TASK_DATA_NOT_FOUND');
 const signed=await s.owner.readTaskGrant(v2);
 assert.equal(signed.state,'ORIGINAL_MANAGER_TASK_DATA_ACTIVE');
 assert.equal(signed.taskProfileVersion,'2');
 assert.equal(signed.safeToReissue,false);
 await assert.rejects(s.owner.issueTaskGrant(v2),{code:'T3_EMPLOYEE_TASK_GRANT_OUTCOME_UNKNOWN_READBACK'});
 assert.equal(s.graphCalls.length,4);
});

test('independent employee Workspace rights are separately approved, original signed, atomic and cold-readable',async()=>{
 const s=setup({graphKernel:true});await s.init();
 const begin=await s.owner.begin(s.input(s.alice));
 const enrollment=await s.owner.complete({enrollmentId:begin.enrollmentId,
   employeeProof:makeProof(begin.request,begin.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'};
 const before=await s.registry.readState(),initialEvents=s.graphCalls.length;
 const absent=await s.owner.readWorkspaceGrantSet(args);
 assert.equal(absent.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_NOT_FOUND');
 await assert.rejects(s.owner.issueWorkspaceGrantSet(args),
  {code:'T3_EMPLOYEE_WORKSPACE_EXPLICIT_APPROVAL_REQUIRED'});
 assert.equal(s.graphCalls.length,initialEvents,
  'No Kernel write before independent explicit manager consent');
 const issued=await s.owner.issueWorkspaceGrantSet({...args,confirmed:true});
 assert.equal(issued.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
 assert.equal(issued.originalReadback,true);
 assert.equal(issued.safeToReissue,false);
 assert.equal(s.graphCalls.length,initialEvents+1,
  'Four original grants and signed status in ONE existing Kernel graph');
 assert.equal(issued.statusSequence,before.statusFloor['issuer:north']+1);
 const spec={
  readAccess:['workspace.read','workspace.read','DATA'],
  writeAccess:['object.write','workspace.work','ACTION'],
  createAccess:['workspace.create','workspace.onboarding','ACTION'],
  importAccess:['workspace.exchange.import','workspace.exchange.import','ACTION']
 };
 const state=await s.registry.readState();
 for(const [key,[action,purpose,rightClass]] of Object.entries(spec)){
  const binding=issued.attachments[key];
  assert.equal(binding.grantId,binding.membership.grantId);
  assert.equal(binding.enrollment.payload.credentialPublicKeyRef,
   s.alice.signer.keyId);
  assert.equal(binding.binding.holderPersonId,'person:alice');
  assert.equal(state.grants[binding.grantId].payload.actions[0],action);
  assert.equal(state.grants[binding.grantId].payload.purposes[0],purpose);
  assert.equal(state.grants[binding.grantId].payload.rightClass,rightClass);
 }
 const original=await s.owner.readEnrollment({
  organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId});
 assert.equal(original.state,'ORIGINAL_GRANTS_ACTIVE',
  'Extra Workspace rights do NOT corrupt historical two-grant enrollment');
 const coldOwner=createOriginalEmployeeEnrollmentOwner({
  registry:s.registry,issuerSigner:s.north.issuerSigner,clock:time,
  trustedOrganization:s.north.descriptors.organizations[0],
  trustedWorkspaceId:'ws:north',
  proveManager:async({request,challenge})=>
   makeProof(request,challenge,NOW,s.north.credentialSigner,'TEST')
 });
 const recovered=await coldOwner.readWorkspaceGrantSet(args);
 assert.equal(recovered.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
 assert.deepEqual(recovered.grantIds.slice().sort(),issued.grantIds.slice().sort());
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,confirmed:true}),
  {code:'T3_EMPLOYEE_WORKSPACE_RIGHTS_EXIST_USE_READBACK'});
 await assert.rejects(s.owner.readWorkspaceGrantSet({...args,organizationId:'org:south'}),
  {code:'T3_EMPLOYEE_WORKSPACE_SCOPE_CHANGED'});
});


test('separate signed Workspace import right is revoked without losing original employee membership',async()=>{
 const s=setup({graphKernel:true});await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'};
 const permitted=await s.owner.issueWorkspaceGrantSet({...args,confirmed:true});
 assert.equal(permitted.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
 const importGrantId=permitted.attachments.importAccess.grantId;
 const prior=await s.registry.readState(),authority='issuer:north';
 const next=structuredClone(prior),status=prior.statuses[authority].payload;
 next.tombstones[importGrantId]={
  effectiveAt:iso(NOW),reason:'original-employee-exchange-revoke'};
 next.statuses[authority]=signRecord({...status,
  id:'status:employee-workspace-import-revoked',sequence:status.sequence+1,
  issuedAt:iso(NOW),entries:status.entries.map(row=>
   row.grantId===importGrantId?{...row,state:'REVOKED',effectiveAt:iso(NOW)}:row)
 },s.north.issuerSigner);
 next.statusFloor[authority]=status.sequence+1;
 await s.registry.commitSignedState(next);
 await assert.rejects(s.owner.readWorkspaceGrantSet(args),
  {code:'T3_EMPLOYEE_WORKSPACE_RIGHT_REVOKED_OR_UNKNOWN'});
 const enrolled=await s.owner.readEnrollment({
  organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId});
 assert.equal(enrolled.state,'ORIGINAL_GRANTS_ACTIVE');
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,confirmed:true}),
  {code:'T3_EMPLOYEE_WORKSPACE_RIGHTS_EXIST_USE_READBACK'});
});
test('lost ACK after original atomic employee Workspace rights commit cannot reissue grants',async()=>{
 const s=setup({graphKernel:true});await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north',confirmed:true};
 const count=s.graphCalls.length;s.loseNext();
 await assert.rejects(s.owner.issueWorkspaceGrantSet(args),
  /SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 assert.equal(s.graphCalls.length,count+1,
  'One original atomic Kernel write happened before the ACK was lost');
 const recovered=await s.owner.readWorkspaceGrantSet(args);
 assert.equal(recovered.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
 assert.equal(recovered.grantIds.length,4);
 await assert.rejects(s.owner.issueWorkspaceGrantSet(args),
  {code:'T3_EMPLOYEE_WORKSPACE_OUTCOME_UNKNOWN_READBACK'});
 assert.equal(s.graphCalls.length,count+1);
});

async function enrolledWorkspaceForReturn(){
 const s=setup({graphKernel:true});await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north',confirmed:true};
 return {s,args};
}
test('Workspace return export is explicit, separately signed DATA and not implied by package.export',async()=>{
 const {s,args}=await enrolledWorkspaceForReturn();
 const initial=s.graphCalls.length;
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,returnExport:'true'}),
  {code:'T3_EMPLOYEE_WORKSPACE_RETURN_EXPORT_OPTION_INVALID'});
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,confirmed:false,returnExport:true}),
  {code:'T3_EMPLOYEE_WORKSPACE_EXPLICIT_APPROVAL_REQUIRED'});
 assert.equal(s.graphCalls.length,initial);
 const issued=await s.owner.issueWorkspaceGrantSet({...args,returnExport:true});
 assert.equal(s.graphCalls.length,initial+1);
 assert.equal(issued.returnExportAvailable,true);
 assert.equal(issued.grantIds.length,5);
 const envelope=(await s.registry.readState()).grants[issued.attachments.exportAccess.grantId];
 assert.deepEqual(envelope.payload.actions,['workspace.exchange.export']);
 assert.deepEqual(envelope.payload.purposes,['workspace.exchange.export']);
 assert.deepEqual(envelope.payload.resources,['ws:north']);
 assert.equal(envelope.payload.rightClass,'DATA');
 assert.equal(envelope.payload.holderId,'person:alice');
 assert.equal(issued.attachments.exportAccess.enrollment.payload.credentialPublicKeyRef,
  s.alice.signer.keyId);
 const enrollment=await s.owner.readEnrollment(args);
 assert.equal(enrollment.state,'ORIGINAL_GRANTS_ACTIVE');
 assert.notEqual(enrollment.exportGrant.payload.id,issued.attachments.exportAccess.grantId);
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,returnExport:true}),
  {code:'T3_EMPLOYEE_WORKSPACE_RIGHTS_EXIST_USE_READBACK'});
 assert.equal(s.graphCalls.length,initial+1);
});
test('old Workspace grant set can be extended without changing four original signed grants',async()=>{
 const {s,args}=await enrolledWorkspaceForReturn();
 const old=await s.owner.issueWorkspaceGrantSet(args);
 assert.equal(old.returnExportAvailable,false);
 assert.equal(old.grantIds.length,4);
 assert.equal(old.attachments.exportAccess,undefined);
 const before=await s.registry.readState(),initial=s.graphCalls.length;
 const extended=await s.owner.issueWorkspaceGrantSet({...args,returnExport:true});
 const after=await s.registry.readState();
 assert.equal(extended.returnExportAvailable,true);
 assert.equal(extended.grantIds.length,5);
 assert.equal(s.graphCalls.length,initial+1);
 assert.equal(after.statusFloor['issuer:north'],before.statusFloor['issuer:north']+1);
 for(const id of old.grantIds){
  assert.ok(extended.grantIds.includes(id));
  assert.deepEqual(after.grants[id],before.grants[id]);
 }
 const recovered=await s.owner.readWorkspaceGrantSet(args);
 assert.deepEqual(recovered.grantIds,extended.grantIds);
 assert.equal(recovered.returnExportAvailable,true);
});
test('lost ACK during additive return export preserves previous grants and forbids duplicate issuance',async()=>{
 const {s,args}=await enrolledWorkspaceForReturn();
 const old=await s.owner.issueWorkspaceGrantSet(args);
 const before=s.graphCalls.length;s.loseNext();
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,returnExport:true}),
  /SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 assert.equal(s.graphCalls.length,before+1);
 const readback=await s.owner.readWorkspaceGrantSet(args);
 assert.equal(readback.returnExportAvailable,true);
 assert.equal(readback.grantIds.length,5);
 assert.ok(old.grantIds.every(id=>readback.grantIds.includes(id)));
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,returnExport:true}),
  {code:'T3_EMPLOYEE_WORKSPACE_OUTCOME_UNKNOWN_READBACK'});
 assert.equal(s.graphCalls.length,before+1);
});

test('return-export revocation is retained by original signed registry; no new right is issued silently',async()=>{
 const {s,args}=await enrolledWorkspaceForReturn();
 const permitted=await s.owner.issueWorkspaceGrantSet({...args,returnExport:true});
 const grantId=permitted.attachments.exportAccess.grantId;
 const next=structuredClone(await s.registry.readState()),authority='issuer:north';
 const status=next.statuses[authority].payload;
 next.tombstones[grantId]={effectiveAt:iso(NOW),reason:'workspace-return-revoked'};
 next.statuses[authority]=signRecord({...status,
  id:'status:employee-workspace-return-revoked',sequence:status.sequence+1,
  issuedAt:iso(NOW),entries:status.entries.map(row=>
   row.grantId===grantId?{...row,state:'REVOKED',effectiveAt:iso(NOW)}:row)
 },s.north.issuerSigner);
 next.statusFloor[authority]=status.sequence+1;
 await s.registry.commitSignedState(next);
 const initial=s.graphCalls.length;
 await assert.rejects(s.owner.readWorkspaceGrantSet(args),
  {code:'T3_EMPLOYEE_WORKSPACE_RIGHT_REVOKED_OR_UNKNOWN'});
 assert.equal((await s.owner.readEnrollment(args)).state,'ORIGINAL_GRANTS_ACTIVE');
 await assert.rejects(s.owner.issueWorkspaceGrantSet({...args,returnExport:true}),
  {code:'T3_EMPLOYEE_WORKSPACE_RIGHTS_EXIST_USE_READBACK'});
 assert.equal(s.graphCalls.length,initial);
});

async function enrolledManagement(){
 const s=setup({graphKernel:true,management:true});await s.init();
 const started=await s.owner.begin(s.input(s.alice));
 const enrolled=await s.owner.complete({enrollmentId:started.enrollmentId,
  employeeProof:makeProof(started.request,started.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:started.enrollmentId,managerPersonId:'person:operator',
  managerGrantId:'grant:admin-north'};
 const before=await s.owner.readManagementGrantSet(args);
 return {s,args,enrolled,before};
}
test('management groups are separate original signed rights for an independent holder',async()=>{
 const {s,args,enrolled,before}=await enrolledManagement();
 assert.deepEqual(before.groupStates,{observe:'NOT_ISSUED',observeAssigned:'NOT_ISSUED',issue:'NOT_ISSUED',
  review:'NOT_ISSUED',apply:'NOT_ISSUED',provision:'NOT_ISSUED',receive:'NOT_ISSUED'});
 const initial=s.graphCalls.length;
 const request={...args,confirmed:true,groups:['observe','issue','review','apply'],
  ttlSeconds:300,expectedRegistryDigest:before.registryDigest};
 await assert.rejects(s.owner.issueManagementGrantSet({...request,confirmed:false}),
  {code:'T3_EMPLOYEE_MANAGEMENT_EXPLICIT_APPROVAL_REQUIRED'});
 await assert.rejects(s.owner.issueManagementGrantSet({...request,groups:['access']}),
  {code:'T3_EMPLOYEE_MANAGEMENT_GROUP_INVALID'});
 await assert.rejects(s.owner.issueManagementGrantSet({...request,expectedRegistryDigest:'0'.repeat(64)}),
  {code:'T3_EMPLOYEE_MANAGEMENT_REGISTRY_CHANGED'});
 await assert.rejects(s.owner.issueManagementGrantSet({...request,ttlSeconds:601}),
  {code:'T3_EMPLOYEE_MANAGEMENT_TTL_OUTSIDE_AUTHORITY'});
 assert.equal(s.graphCalls.length,initial);
 const issued=await s.owner.issueManagementGrantSet(request);
 assert.equal(s.graphCalls.length,initial+1);
 assert.equal(issued.grantIds.length,5);
 assert.deepEqual(issued.groupStates,{observe:'SIGNED_ACTIVE',observeAssigned:'NOT_ISSUED',issue:'SIGNED_ACTIVE',
  review:'SIGNED_ACTIVE',apply:'SIGNED_ACTIVE',provision:'NOT_ISSUED',receive:'NOT_ISSUED'});
 assert.equal(issued.independentManagementSession,false);
 assert.equal(issued.authorizationEstablished,false);
 assert.equal(issued.invitationDelivered,false);
 const state=await s.registry.readState();
 const expected={
  'management-workspace-read':['DATA','ws:north',['workspace.read']],
  'management-activity-read':['DATA','ws:north',['activity.read']],
  'management-task-assign':['ACTION','ws:north',['task.assign']],
  'management-review':['ACCEPTANCE','workspace:ws:north',['package.accept','package.reject']],
  'management-apply':['ACTION','ws:north',['application.apply']]
 };
 for(const [key,[rightClass,resource,actions]] of Object.entries(expected)){
  const attachment=issued.attachments[key];
  const grant=state.grants[attachment.grantId].payload;
  assert.equal(grant.holderId,'person:alice');
  assert.equal(grant.remainingDepth,0);
  assert.equal(grant.rightClass,rightClass);
  assert.deepEqual(grant.resources,[resource]);
  assert.deepEqual(grant.actions,actions);
  assert.equal(attachment.enrollment.payload.credentialPublicKeyRef,s.alice.signer.keyId);
 }
 // Reuse the original organizational-operation gate with the independent
 // holder's own proof, not the manager's key or a role-name shortcut.
 const a=issued.attachments['management-review'];
 const profile={...s.north.profile,personId:'person:alice',
  personalDataRootId:'root:personal:alice',personalPublicKeyRefs:['key:personal-alice']};
 const selection={...s.north.selection,personId:'person:alice',
  selectionId:'selection:alice:review',membershipId:a.membership.membershipId,
  grantId:a.grantId,selectedAt:iso(NOW)};
 const descriptors={
  organizations:[s.north.descriptors.organizations[0]],
  workspaces:[s.north.descriptors.workspaces[0]],
  memberships:[a.membership],grants:[a.binding]
 };
 const inputs={profile,selection,descriptors,credential:a.credential,
  enrollment:a.enrollment,asOf:iso(NOW),operation:{
   operationId:'management:alice:review',productId:'IWXA_ADMIN_CENTER',
   audience:'host:t3',resource:'workspace:ws:north',action:'package.accept',
   purpose:'package-reconciliation',payloadDigest:'a'.repeat(64)
 }};
 const gate=createOrganizationalOperationGate({registry:s.registry});
 const preview=await gate.preview(inputs),challenge='management-review-proof-challenge';
 const auth={now:iso(NOW),challenge,
  proof:makeProof(preview.request,challenge,NOW,s.alice.signer,'TEST')};
 assert.equal((await gate.authorize(inputs,auth)).outcome,'PERMITTED');
 assert.equal((await gate.authorize(inputs,{...auth,
  proof:makeProof(preview.request,challenge,NOW,s.bob.signer,'TEST')})).allowed,false);
 assert.equal((await gate.authorize({...inputs,operation:{...inputs.operation,
  resource:'workspace:ws:south'}},auth)).allowed,false);
 assert.equal((await gate.authorize({...inputs,operation:{...inputs.operation,
  action:'application.apply',resource:'ws:north',purpose:'application'}},auth)).allowed,false);
 const worker=await s.owner.readEnrollment(args);
 assert.deepEqual(worker.grants,[enrolled.grantIds.work,enrolled.grantIds.export].sort());
 assert.deepEqual((await s.owner.readManagementGrantSet(args)).grantIds,issued.grantIds);
 await assert.rejects(s.owner.issueManagementGrantSet({...request,
  expectedRegistryDigest:issued.registryDigest}),
  {code:'T3_EMPLOYEE_MANAGEMENT_EXISTING_OR_UNAVAILABLE_USE_READBACK'});
 assert.equal(s.graphCalls.length,initial+1);
});
test('management grant lost ACK is recovered from signed registry without reissue',async()=>{
 const {s,args,before}=await enrolledManagement();
 const initial=s.graphCalls.length,request={...args,confirmed:true,
  groups:['review'],ttlSeconds:300,expectedRegistryDigest:before.registryDigest};
 s.loseNext();
 await assert.rejects(s.owner.issueManagementGrantSet(request),
  /SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 const recovered=await s.owner.readManagementGrantSet(args);
 assert.equal(recovered.groupStates.review,'SIGNED_ACTIVE');
 assert.equal(recovered.groupStates.apply,'NOT_ISSUED');
 assert.equal(recovered.grantIds.length,1);
 await assert.rejects(s.owner.issueManagementGrantSet({...request,
  expectedRegistryDigest:recovered.registryDigest}),
  {code:'T3_EMPLOYEE_MANAGEMENT_OUTCOME_UNKNOWN_READBACK'});
 assert.equal(s.graphCalls.length,initial+1);
});

test('director authorizes one independent assigner to send Task only to a named enrolled employee',async()=>{
 const s=setup({graphKernel:true,management:true,pretrustEmployees:false});await s.init();
 const enrolled={};
 for(const employee of [s.alice,s.bob]){
  await s.registry.admitProofCredential(trustProof(s,{employee,proofSigner:employee.signer}));
  const start=await s.owner.begin(s.input(employee));
  enrolled[employee.record.subjectId]=await s.owner.complete({enrollmentId:start.enrollmentId,
    employeeProof:makeProof(start.request,start.challenge,NOW,employee.signer,'TEST')});
 }
 const a=enrolled['person:alice'],b=enrolled['person:bob'];
 const base={organizationId:'org:north',managerPersonId:'person:operator',managerGrantId:'grant:admin-north'};
 const args={...base,employeePersonId:'person:bob',enrollmentId:b.enrollmentId,
  assignerPersonId:'person:alice',assignerEnrollmentId:a.enrollmentId,confirmed:true};
 const intent=async()=>({...args,expectedRegistryDigest:digest(await s.registry.readState())});
 const initial=s.graphCalls.length;
 await assert.rejects(s.owner.issueTaskGrant(await intent()),{code:'T3_EMPLOYEE_TASK_DELEGATED_ASSIGNMENT_REQUIRED'});
 assert.equal(s.graphCalls.length,initial);
 await s.owner.issueManagementGrantSet({...base,employeePersonId:'person:alice',
  enrollmentId:a.enrollmentId,groups:['issue'],ttlSeconds:300,confirmed:true,
  expectedRegistryDigest:digest(await s.registry.readState())});
 const before=s.graphCalls.length;
 await assert.rejects(s.owner.issueTaskGrant({...await intent(),confirmed:false}),
  {code:'T3_EMPLOYEE_TASK_DELEGATED_INTENT_REQUIRED'});
 await assert.rejects(s.owner.issueTaskGrant({...await intent(),expectedRegistryDigest:'0'.repeat(64)}),
  {code:'T3_EMPLOYEE_TASK_DELEGATED_INTENT_REQUIRED'});
 assert.equal(s.graphCalls.length,before);
 const exported=await s.owner.issueTaskGrant(await intent());
 assert.equal(s.graphCalls.length,before+1);
 const grant=exported.grant.payload;
 assert.equal(grant.holderId,'person:alice');
 assert.equal(grant.rightClass,'DATA');
 assert.deepEqual(grant.actions,['package.export']);
 assert.deepEqual(grant.resources,['workspace:ws:north','subject:org:north','recipient:person:bob','field:task','operation:UPSERT']);
 assert.equal(grant.remainingDepth,0);
 assert.equal(grant.expiresAt,iso(NOW+300000));
 assert.equal(exported.taskSigned,false);
 assert.equal(exported.taskDelivered,false);
 assert.equal((await s.owner.readTaskGrant({...base,employeePersonId:'person:bob',
  enrollmentId:b.enrollmentId,managerPersonId:'person:alice'})).grantId,grant.id);
 const state=await s.registry.readState();
 const req={id:'task:delegated-export',actorId:'person:alice',principalId:'org:north',roleId:'assigner',
  grantId:grant.id,audience:'host:t3',resource:'recipient:person:bob',action:'package.export',purpose:'assignment',
  realmId:'realm:iwxa',operationDigest:'f'.repeat(64)};
 const allowed=(request,signer)=>{const challenge='independent-management-recipient-proof';return evaluate(request,state,{
  now:iso(NOW),challenge,proof:makeProof(request,challenge,NOW,signer,'TEST'),timeAssurance:'LOCAL_BEST_EFFORT'}).allowed;};
 assert.equal(allowed(req,s.alice.signer),true);
 assert.equal(allowed(req,s.bob.signer),false);
 assert.equal(allowed({...req,resource:'recipient:person:operator'},s.alice.signer),false);
 assert.equal(allowed({...req,action:'grant.issue'},s.alice.signer),false);
 assert.deepEqual((await s.owner.readEnrollment({organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:a.enrollmentId})).grants,[a.grantIds.work,a.grantIds.export].sort());
 await assert.rejects(s.owner.issueTaskGrant(await intent()),{code:'T3_EMPLOYEE_TASK_GRANT_EXISTS_USE_READBACK'});
 assert.equal(s.graphCalls.length,before+1);
});

test('management receipt provisioning is independently issued under original workspace onboarding, not inferred from Apply',async()=>{
 const {s,args,before}=await enrolledManagement();
 const apply=await s.owner.issueManagementGrantSet({...args,confirmed:true,groups:['apply'],
  ttlSeconds:300,expectedRegistryDigest:before.registryDigest});
 assert.equal(apply.groupStates.provision,'NOT_ISSUED');
 assert.equal(apply.attachments['management-provision'],undefined);
 const initial=s.graphCalls.length;
 const provision=await s.owner.issueManagementGrantSet({...args,confirmed:true,groups:['provision'],
  ttlSeconds:300,expectedRegistryDigest:apply.registryDigest});
 assert.equal(s.graphCalls.length,initial+1);
 assert.equal(provision.groupStates.provision,'SIGNED_ACTIVE');
 assert.equal(provision.groupStates.apply,'SIGNED_ACTIVE');
 assert.equal(provision.grantIds.length,2);
 const a=provision.attachments['management-provision'],state=await s.registry.readState();
 const g=state.grants[a.grantId].payload;
 assert.equal(g.holderId,'person:alice');assert.equal(g.rightClass,'ACTION');assert.equal(g.remainingDepth,0);
 assert.deepEqual(g.actions,['workspace.create']);assert.deepEqual(g.purposes,['workspace.onboarding']);
 assert.deepEqual(g.resources,['ws:north']);
 assert.ok(g.evidenceRefs.includes('management-right:management-provision'));
 assert.equal(a.enrollment.payload.credentialPublicKeyRef,s.alice.signer.keyId);
 const profile={...s.north.profile,personId:'person:alice',personalDataRootId:'root:personal:alice',
  personalPublicKeyRefs:['key:personal-alice']};
 const inputs={profile,selection:{...s.north.selection,personId:'person:alice',
   selectionId:'selection:alice:provision',membershipId:a.membership.membershipId,grantId:a.grantId,selectedAt:iso(NOW)},
  descriptors:{organizations:[s.north.descriptors.organizations[0]],workspaces:[s.north.descriptors.workspaces[0]],
   memberships:[a.membership],grants:[a.binding]},credential:a.credential,enrollment:a.enrollment,asOf:iso(NOW),
  operation:{operationId:'management:alice:provision',productId:'IWXA_ADMIN_CENTER',audience:'host:t3',
   resource:'ws:north',action:'workspace.create',purpose:'workspace.onboarding',payloadDigest:'b'.repeat(64)}};
 const gate=createOrganizationalOperationGate({registry:s.registry});
 const preview=await gate.preview(inputs),challenge='management-provision-proof-challenge';
 const auth={now:iso(NOW),challenge,proof:makeProof(preview.request,challenge,NOW,s.alice.signer,'TEST')};
 assert.equal((await gate.authorize(inputs,auth)).outcome,'PERMITTED');
 assert.equal((await gate.authorize({...inputs,operation:{...inputs.operation,action:'application.apply',purpose:'application'}},auth)).allowed,false);
});

test('manager business Workspace intake issues only two original scoped ACTION rights, independent of receipt provision and worker write',async()=>{
 const {s,args,before}=await enrolledManagement();
 const issued=await s.owner.issueManagementGrantSet({...args,confirmed:true,groups:['receive'],
  ttlSeconds:300,expectedRegistryDigest:before.registryDigest});
 assert.equal(issued.groupStates.receive,'SIGNED_ACTIVE');
 for(const k of ['observe','issue','review','apply','provision'])assert.equal(issued.groupStates[k],'NOT_ISSUED');
 assert.equal(issued.grantIds.length,2);
 assert.deepEqual(Object.keys(issued.attachments).sort(),['management-business-create','management-workspace-import']);
 const state=await s.registry.readState();
 for(const [kind,action,purpose] of [
   ['management-business-create','workspace.create','workspace.onboarding'],
   ['management-workspace-import','workspace.exchange.import','workspace.exchange.import']]){
  const a=issued.attachments[kind],g=state.grants[a.grantId].payload;
  assert.equal(g.holderId,'person:alice');assert.equal(g.rightClass,'ACTION');assert.equal(g.remainingDepth,0);
  assert.deepEqual(g.actions,[action]);assert.deepEqual(g.resources,['ws:north']);assert.deepEqual(g.purposes,[purpose]);
  assert.ok(g.evidenceRefs.includes('management-right:'+kind));
  assert.equal(a.enrollment.payload.credentialPublicKeyRef,s.alice.signer.keyId);
  const profile={...s.north.profile,personId:'person:alice',personalDataRootId:'root:personal:alice',personalPublicKeyRefs:['key:personal-alice']};
  const input={profile,selection:{...s.north.selection,personId:'person:alice',
    selectionId:'selection:alice:'+kind,membershipId:a.membership.membershipId,grantId:a.grantId,selectedAt:iso(NOW)},
    descriptors:{organizations:[s.north.descriptors.organizations[0]],workspaces:[s.north.descriptors.workspaces[0]],
      memberships:[a.membership],grants:[a.binding]},credential:a.credential,enrollment:a.enrollment,asOf:iso(NOW),
    operation:{operationId:'operation:'+kind,productId:'IWXA_ADMIN_CENTER',audience:'host:t3',resource:'ws:north',
      action,purpose,payloadDigest:'c'.repeat(64)}};
  const gate=createOrganizationalOperationGate({registry:s.registry});
  const preview=await gate.preview(input),challenge='management-business-intake-proof';
  const auth={now:iso(NOW),challenge,proof:makeProof(preview.request,challenge,NOW,s.alice.signer,'TEST')};
  assert.equal((await gate.authorize(input,auth)).outcome,'PERMITTED');
  assert.equal((await gate.authorize({...input,operation:{...input.operation,resource:'ws:south'}},auth)).allowed,false);
  assert.equal((await gate.authorize({...input,operation:{...input.operation,action:'object.write',purpose:'workspace.work'}},auth)).allowed,false);
 }
 assert.deepEqual((await s.owner.readWorkspaceGrantSet(args)).state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_NOT_FOUND');
 const cold=await s.owner.readManagementGrantSet(args);
 assert.equal(cold.groupStates.receive,'SIGNED_ACTIVE');assert.deepEqual(cold.grantIds,issued.grantIds);
 await assert.rejects(s.owner.issueManagementGrantSet({...args,confirmed:true,groups:['receive'],
   ttlSeconds:300,expectedRegistryDigest:cold.registryDigest}),{code:'T3_EMPLOYEE_MANAGEMENT_EXISTING_OR_UNAVAILABLE_USE_READBACK'});
});


test('Workflow task DATA and original full Workspace rights coexist without replacing signed grants',async()=>{
 const s=setup({graphKernel:true,workflowTaskCeiling:true,pretrustEmployees:false});await s.init();
 await s.registry.admitProofCredential(trustProof(s));
 const challenge=await s.owner.begin(s.input(s.alice));
 const enrollment=await s.owner.complete({enrollmentId:challenge.enrollmentId,
  employeeProof:makeProof(challenge.request,challenge.challenge,NOW,s.alice.signer,'TEST')});
 const args={organizationId:'org:north',employeePersonId:'person:alice',
  enrollmentId:enrollment.enrollmentId,managerPersonId:'person:operator',managerGrantId:'grant:admin-north'};
 const legacy=await s.owner.issueTaskGrant(args);
 const workflow=await s.owner.issueTaskGrant({...args,taskProfileVersion:'2'});
 const before=await s.registry.readState();
 const rights=await s.owner.issueWorkspaceGrantSet({...args,confirmed:true,returnExport:true});
 assert.equal(rights.grantIds.length,5);assert.equal(rights.returnExportAvailable,true);
 const after=await s.registry.readState();
 for(const id of [legacy.grantId,workflow.grantId,...Object.values(enrollment.grantIds)])assert.deepEqual(after.grants[id],before.grants[id]);
 assert.equal((await s.owner.readTaskGrant(args)).grantId,legacy.grantId);
 assert.equal((await s.owner.readTaskGrant({...args,taskProfileVersion:'2'})).grantId,workflow.grantId);
 assert.equal((await s.owner.readEnrollment(args)).state,'ORIGINAL_GRANTS_ACTIVE');
 assert.equal(s.graphCalls.length,6);
 for(const id of rights.grantIds)assert.equal(after.grants[id].payload.holderId,'person:alice');
});

test('assigned Task observation is a distinct original signed DATA grant and cannot silently coexist with broad observation',async()=>{
 const {s,args,before}=await enrolledManagement();
 const initial=s.graphCalls.length;
 const req={...args,confirmed:true,ttlSeconds:300,expectedRegistryDigest:before.registryDigest};
 await assert.rejects(s.owner.issueManagementGrantSet({...req,groups:['observe','observeAssigned']}),
  {code:'T3_EMPLOYEE_MANAGEMENT_OBSERVATION_SCOPE_CONFLICT'});
 assert.equal(s.graphCalls.length,initial);
 const issued=await s.owner.issueManagementGrantSet({...req,groups:['observeAssigned','issue','review']});
 assert.equal(issued.groupStates.observe,'NOT_ISSUED');
 assert.equal(issued.groupStates.observeAssigned,'SIGNED_ACTIVE');
 assert.equal(issued.grantIds.length,3);
 assert.equal(issued.attachments['management-workspace-read'],undefined);
 assert.equal(issued.attachments['management-activity-read'],undefined);
 const a=issued.attachments['management-assigned-task-read'];
 const state=await s.registry.readState(),g=state.grants[a.grantId].payload;
 assert.equal(g.rightClass,'DATA');assert.deepEqual(g.actions,['workspace.read']);
 assert.deepEqual(g.purposes,['assignment']);assert.deepEqual(g.resources,['ws:north']);
 assert.ok(g.evidenceRefs.includes('management-right:management-assigned-task-read'));
 const profile={...s.north.profile,personId:'person:alice',
  personalDataRootId:'root:personal:alice',personalPublicKeyRefs:['key:personal-alice']};
 const selection={...s.north.selection,personId:'person:alice',
  selectionId:'selection:alice:assigned',membershipId:a.membership.membershipId,
  grantId:a.grantId,selectedAt:iso(NOW)};
 const inputs={profile,selection,descriptors:{
  organizations:[s.north.descriptors.organizations[0]],workspaces:[s.north.descriptors.workspaces[0]],
  memberships:[a.membership],grants:[a.binding]},credential:a.credential,enrollment:a.enrollment,
  asOf:iso(NOW),operation:{operationId:'management:alice:assigned',productId:'IWXA_ADMIN_CENTER',
   audience:'host:t3',resource:'ws:north',action:'workspace.read',purpose:'assignment',payloadDigest:'a'.repeat(64)}};
 const gate=createOrganizationalOperationGate({registry:s.registry});
 const preview=await gate.preview(inputs),challenge='management-assigned-proof-challenge';
 const auth={now:iso(NOW),challenge,proof:makeProof(preview.request,challenge,NOW,s.alice.signer,'TEST')};
 assert.equal((await gate.authorize(inputs,auth)).outcome,'PERMITTED');
 for(const operation of [{...inputs.operation,purpose:'workspace.read'},
  {...inputs.operation,action:'activity.read',purpose:'activity.read'},
  {...inputs.operation,resource:'ws:south'}])
   assert.equal((await gate.authorize({...inputs,operation},auth)).allowed,false);
 await assert.rejects(s.owner.issueManagementGrantSet({...req,groups:['observe'],
  expectedRegistryDigest:issued.registryDigest}),{code:'T3_EMPLOYEE_MANAGEMENT_OBSERVATION_SCOPE_CONFLICT'});
 assert.equal(s.graphCalls.length,initial+1);
});
test('existing broad observer cannot silently receive a conflicting assigned observation right',async()=>{
 const {s,args,before}=await enrolledManagement();
 const req={...args,confirmed:true,ttlSeconds:300,expectedRegistryDigest:before.registryDigest};
 const full=await s.owner.issueManagementGrantSet({...req,groups:['observe']});
 await assert.rejects(s.owner.issueManagementGrantSet({...req,groups:['observeAssigned'],
  expectedRegistryDigest:full.registryDigest}),{code:'T3_EMPLOYEE_MANAGEMENT_OBSERVATION_SCOPE_CONFLICT'});
 assert.equal((await s.owner.readManagementGrantSet(args)).groupStates.observeAssigned,'NOT_ISSUED');
});
test('explicit document policy admission changes only one field; original Kernel signed journal survives cold readback',async()=>{
 const s=setup({graphKernel:true,productionDocument:true});await s.init();
 const before=await s.registry.readState(),initial=s.graphCalls.length;
 const args={managerPersonId:'person:operator',managerGrantId:'grant:admin-north',
   expectedRegistryDigest:digest(before),confirmed:true};
 await assert.rejects(s.owner.enableCompanyDocumentPolicy({...args,confirmed:false}),
   {code:'T3_EMPLOYEE_DOCUMENT_POLICY_CONFIRMATION_REQUIRED'});
 await assert.rejects(s.owner.enableCompanyDocumentPolicy({...args,expectedRegistryDigest:'0'.repeat(64)}),
   {code:'T3_EMPLOYEE_DOCUMENT_POLICY_REGISTRY_CHANGED'});
 assert.equal(s.graphCalls.length,initial);
 const enabled=await s.owner.enableCompanyDocumentPolicy(args);
 assert.equal(enabled.enabled,true);assert.equal(enabled.grantIssued,false);
 const after=await s.registry.readState(),expected=structuredClone(before.policy);
 expected.authorities['issuer:north'].resources.push('field:document');
 assert.deepEqual(after.policy,expected);assert.deepEqual(after.grants,before.grants);
 assert.deepEqual(after.tombstones,before.tombstones);
 assert.equal(after.statusFloor['issuer:north'],before.statusFloor['issuer:north']+1);
 assert.equal(after.statusFloor['issuer:south'],before.statusFloor['issuer:south']);
 assert.equal(s.graphCalls.length,initial+1);
 const last=s.graphCalls.at(-1).event.payload;
 assert.equal(last.company_document_policy_admission.schema,ORIGINAL_COMPANY_DOCUMENT_POLICY);
 const cold=createOriginalKernelRegistryStatePort(s.opts);
 assert.deepEqual(await cold.readState(),after);
 await assert.rejects(s.owner.enableCompanyDocumentPolicy({...args,expectedRegistryDigest:digest(after)}),
   {code:'T3_EMPLOYEE_DOCUMENT_POLICY_EXISTS_USE_READBACK'});
 assert.equal(s.graphCalls.length,initial+1);
 const wrong=setup({graphKernel:true,productionDocument:true,wrongManager:true});await wrong.init();
 await assert.rejects(wrong.owner.enableCompanyDocumentPolicy({...args,
   expectedRegistryDigest:digest(await wrong.registry.readState())}));
 assert.equal(wrong.graphCalls.length,1);
});

const nativeDocumentRoot=process.env.IWXA_ORIGINAL_T3_TEST_ROOT;
test('original document issuer integrates private signed Task carrier, exact scoped grant and lost ACK recovery',
 {skip:!nativeDocumentRoot},async()=>{
 const native=await import(pathToFileURL(join(nativeDocumentRoot,'interop/company-document-issuer-task.mjs')).href);
 const claims=await import(pathToFileURL(join(nativeDocumentRoot,'reconciliation/contracts.mjs')).href);
 const roles=await import(pathToFileURL(join(nativeDocumentRoot,'interop/organization-roles.mjs')).href);
 const identity={org:'org:north',workspace:'ws:north',authority:'issuer:north',realm:'realm:iwxa',
   audience:'host:t3',reviewer:'person:operator'};
 const verify=params=>native.verifyOriginalCompanyDocumentTask({...params,identity});
 const s=setup({graphKernel:true,management:true,pretrustEmployees:false,productionDocument:true,
   registryWorkspaceId:originalEmployeeRegistryWorkspaceId({organizationId:identity.org,authorityId:identity.authority,workspaceId:identity.workspace}),
   verifyOriginalCompanyDocumentTask:verify});await s.init();
 const enrolled={};
 for(const employee of [s.alice,s.bob]){
  await s.registry.admitProofCredential(trustProof(s,{employee,proofSigner:employee.signer}));
  const start=await s.owner.begin(s.input(employee));
  enrolled[employee.record.subjectId]=await s.owner.complete({enrollmentId:start.enrollmentId,
    employeeProof:makeProof(start.request,start.challenge,NOW,employee.signer,'PRODUCTION')});
 }
 const a=enrolled['person:alice'],b=enrolled['person:bob'];
 const admin={managerPersonId:'person:operator',managerGrantId:'grant:admin-north'};
 const base={organizationId:'org:north',...admin};
 const regDigest=async()=>digest(await s.registry.readState());
 await s.owner.issueManagementGrantSet({...base,employeePersonId:'person:alice',enrollmentId:a.enrollmentId,
   groups:['issue','observeAssigned'],ttlSeconds:300,confirmed:true,expectedRegistryDigest:await regDigest()});
 const deleg=await s.owner.issueTaskGrant({...base,assignerPersonId:'person:alice',assignerEnrollmentId:a.enrollmentId,
   employeePersonId:'person:bob',enrollmentId:b.enrollmentId,confirmed:true,expectedRegistryDigest:await regDigest()});
 const taskScope={workspaceId:'ws:north',subjectId:'org:north',recipientId:'person:bob',purpose:'assignment',selectedFields:['task']};
 const taskChange=claims.stampChange({kind:'OBJECT',id:'task:manufacturing',parents:[],operation:'UPSERT',
   body:{schemaId:'interop.task.v1',task:'Prepare manufacturing instructions'},authoredBy:'person:alice',projections:['CORPORATE']},taskScope);
 const taskClaims={schema:'IWXA_T3_RECONCILIATION_CLAIMS/1',scope:taskScope,source:{
   producerId:'person:alice',actorId:'person:alice',principalId:'org:north',authorityId:'issuer:north',
   roleId:'assigner',policyEpoch:'1',createdAt:iso(NOW),grantId:deleg.grantId},
   profile:{id:'interop.task',version:'1'},changes:[taskChange]};
 const task=claims.createReconciliationIwxa(taskClaims,{privateKey:s.alice.privateKey,keyId:s.alice.signer.keyId,
   packageInstanceId:'package:document-grant-task',transferId:'transfer:document-grant-task',createdAt:iso(NOW)});
 const selection={organizationId:'org:north',employeePersonId:'person:bob',enrollmentId:b.enrollmentId,
   assignerPersonId:'person:alice',assignerEnrollmentId:a.enrollmentId,taskId:taskChange.id,
   taskRevisionId:taskChange.revisionId,taskPackageSha256:task.packageSha256,delegationGrantId:deleg.grantId};
 const request=async()=>({...selection,...admin,ttlSeconds:120,confirmed:true,expectedRegistryDigest:await regDigest()});
 assert.equal((await s.owner.readCompanyDocumentGrant(selection,task.archive)).recordState,'POLICY_UNAVAILABLE');
 const initial=s.graphCalls.length,employeeBefore=await s.registry.readState();
 await assert.rejects(s.owner.issueCompanyDocumentGrant(await request(),task.archive));
 assert.equal(s.graphCalls.length,initial);
 await s.owner.enableCompanyDocumentPolicy({...admin,confirmed:true,expectedRegistryDigest:await regDigest()});
 assert.equal((await s.owner.readCompanyDocumentGrant(selection,task.archive)).recordState,'NOT_ISSUED');
 const before=await s.registry.readState(),beforeWrites=s.graphCalls.length;
 await assert.rejects(s.owner.issueCompanyDocumentGrant({...await request(),taskRevisionId:'f'.repeat(64)},task.archive));
 await assert.rejects(s.owner.issueCompanyDocumentGrant({...await request(),ttlSeconds:301},task.archive));
 await assert.rejects(s.owner.issueCompanyDocumentGrant({...await request(),confirmed:false},task.archive));
 assert.equal(s.graphCalls.length,beforeWrites);
 s.loseNext();
 await assert.rejects(s.owner.issueCompanyDocumentGrant(await request(),task.archive),/SIMULATED_LOST_ACK_AFTER_KERNEL_COMMIT/);
 assert.equal(s.graphCalls.length,beforeWrites+1);
 await assert.rejects(s.owner.issueCompanyDocumentGrant(await request(),task.archive),
   {code:'T3_EMPLOYEE_DOCUMENT_GRANT_OUTCOME_UNKNOWN_READBACK'});
 const cold=s.newOwner(),observed=await cold.readCompanyDocumentGrant(selection,task.archive);
 assert.equal(observed.recordState,'SIGNED_ACTIVE');assert.equal(observed.documentSigned,false);
 assert.equal(observed.documentDelivered,false);assert.equal(observed.safeToReissue,false);
 const after=await s.registry.readState(),g=after.grants[observed.grantId].payload;
 assert.deepEqual(g.resources,['workspace:ws:north','subject:org:north','recipient:person:alice','field:document','operation:UPSERT']);
 assert.equal(g.holderId,'person:bob');assert.equal(g.evidenceRefs.length,2);
 assert.equal(Object.keys(after.grants).length,Object.keys(before.grants).length+1);
 for(const [id,env] of Object.entries(before.grants))assert.deepEqual(after.grants[id],env);
 const access=roles.originalCompanyDocumentGrantAccess({state:after,identity,scope:{
   organizationId:'org:north',workspaceId:'ws:north',executorId:'person:bob',taskId:selection.taskId,
   taskRevisionId:selection.taskRevisionId,taskPackageSha256:selection.taskPackageSha256},
   recipientId:'person:alice',delegationGrantId:deleg.grantId,grantId:observed.grantId,now:NOW});
 assert.equal(access.employeeKeyId,s.bob.signer.keyId);assert.equal(access.managerKeyId,s.alice.signer.keyId);
 // The same original enrollment invitation delivery refreshes the employee
 // registry: replay the signed field admission and exact new grant, without
 // changing any existing enrollment pair or accepting stale policy.
 const delivery=await s.registry.readRegistryDelivery();
 const refreshed=prepareOriginalEmployeeRegistryRefresh({previousState:employeeBefore,delivery,
   organizationId:identity.org,authorityId:identity.authority,workspaceId:identity.workspace,now:NOW});
 assert.equal(refreshed.outcome,'VERIFIED_REFRESH');assert.equal(refreshed.originalReadback,true);
 for(const k of ['policy','grants','statuses','statusFloor','tombstones'])assert.deepEqual(refreshed.state[k],after[k]);
 const scope={organizationId:identity.org,workspaceId:identity.workspace,executorId:'person:bob',
   taskId:selection.taskId,taskRevisionId:selection.taskRevisionId,taskPackageSha256:selection.taskPackageSha256};
 const selected={identity:{...identity,person:'person:bob'},scope,recipientId:'person:alice',
   delegationGrantId:deleg.grantId,employeeKeyId:s.bob.signer.keyId,managerKeyId:s.alice.signer.keyId,now:NOW};
 assert.equal(roles.readOriginalCompanyDocumentGrant({...selected,state:employeeBefore}).recordState,'POLICY_UNAVAILABLE');
 assert.equal(roles.readOriginalCompanyDocumentGrant({...selected,state:refreshed.state}).grantId,observed.grantId);
 const repeated=prepareOriginalEmployeeRegistryRefresh({previousState:refreshed.state,delivery,
   organizationId:identity.org,authorityId:identity.authority,workspaceId:identity.workspace,now:NOW});
 assert.equal(repeated.outcome,'ALREADY_CURRENT');
 await assert.rejects(cold.issueCompanyDocumentGrant(await request(),task.archive),
   {code:'T3_EMPLOYEE_DOCUMENT_GRANT_EXISTING_OR_UNAVAILABLE_USE_READBACK'});
 assert.equal(s.graphCalls.length,beforeWrites+1);
});
