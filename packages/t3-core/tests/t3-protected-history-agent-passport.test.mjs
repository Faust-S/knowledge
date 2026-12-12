import test from 'node:test';
import assert from 'node:assert/strict';
import {assembleSignedControlDist,registerInstalledAgentProtectedHistoryRead,registerInstalledAgentProtectedHistoryWrite} from '../scripts/assemble-signed-control-dist.mjs';
import {PROJECT_PROCESS_PROTECTED_DECLARATIONS,PROJECT_PROCESS_PROTECTED_SCHEMA_IDS} from '../src/modules/base/owners/project-process-protected-declarations.mjs';
function fixture(){
  const existing=['iwxa.agent.accepted-result','iwxa.t3.company-work-record','iwxa.t3.access.signed-registry',
  'iwxa.t3.management-analysis','iwxa.atlas.calculation-material'];
  return {domain:{domain_id:'iwxa.personal-agent',status:'development',security:{allowed_object_classes:[...existing]}},
    config:{workspace_service_id:'iwxa.personal-agent.workspace'},
    passport:{service_id:'iwxa.personal-agent.workspace',schemas:Object.fromEntries(existing.map(id=>[id,{}])),
      input_object_types:[...existing],output_object_types:[...existing],
      permissions:{operations:['t1.commitObjectGraph'],objects:{read:[...existing],write:[...existing],delete:[]}}}};
}
test('exact Agent candidate adds eight strict source read schemas without altering existing write rights',()=>{
  const x=fixture(),prior=structuredClone(x.passport);
  registerInstalledAgentProtectedHistoryRead(x);
  assert.deepEqual(x.passport.permissions.operations,['t1.commitObjectGraph','t1.getObjectRevision']);
  assert.deepEqual(x.passport.output_object_types,prior.output_object_types);
  assert.deepEqual(x.passport.permissions.objects.write,prior.permissions.objects.write);
  assert.deepEqual(x.passport.permissions.objects.delete,[]);
  assert.equal(x.passport.permissions.objects.read.length,13);
  assert.deepEqual(x.passport.input_object_types,x.passport.permissions.objects.read);
  assert.deepEqual(x.domain.security.allowed_object_classes,x.passport.input_object_types);
  for(const id of PROJECT_PROCESS_PROTECTED_SCHEMA_IDS)assert.deepEqual(x.passport.schemas[id],PROJECT_PROCESS_PROTECTED_DECLARATIONS[id]);
});
test('wrong product, production domain, existing wildcard or collision refused',()=>{
  for(const mutate of [
    x=>x.domain.status='production',
    x=>x.domain.domain_id='iwxa.admin-center',
    x=>x.passport.permissions.objects.write.push('*'),
    x=>x.passport.permissions.objects.write.push(PROJECT_PROCESS_PROTECTED_SCHEMA_IDS[0]),
    x=>x.passport.schemas[PROJECT_PROCESS_PROTECTED_SCHEMA_IDS[0]]={},
    x=>x.passport.permissions.operations.push('t1.getObjectRevision'),
  ]){const x=fixture();mutate(x);assert.throws(()=>registerInstalledAgentProtectedHistoryRead(x),/PROTECTED_HISTORY/);}
});

test('candidate passport cannot acquire protected producer writes from an arbitrary receipt',()=>{
 const x=fixture(),before=structuredClone(x);
 assert.throws(()=>registerInstalledAgentProtectedHistoryWrite({...x,activationReceipt:{},
  kernelRoot:'/not-an-accepted-runtime'}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 assert.deepEqual(x,before);
});

import {assertInstalledOriginalKernelArtifact,requireProtectedActivationSelection,
  verifyInstalledProtectedAgentDist,readProtectedActivationReceiptFile,requireLocalProtectedReadOnlySelection} from '../scripts/installed-kernel-selection.mjs';
import {buildOriginalAgentOneDist,buildOriginalAgentOneDistFromQualifiedKernel,
  materializeOriginalAgentT2Product} from '../scripts/build-original-agent-one-dist.mjs';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
test('accepted writer selection never mixes with an unaccepted candidate',()=>{
 for(const candidate of ['iwxa-kernel-k036-protected-history-20261129-candidate.1','iwxa-kernel-k036-protected-history-20261129-candidate.2'])
  assert.throws(()=>requireProtectedActivationSelection(candidate,{}),{code:'T3_PROTECTED_RELEASE_CANDIDATE_MIX_FORBIDDEN'});
 assert.throws(()=>assertInstalledOriginalKernelArtifact('/not-a-kernel',undefined,{}),
  {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 assert.throws(()=>assembleSignedControlDist({protectedProjectProcessActivationReceipt:{},androidAgentAssets:true}),/PROTECTED_HISTORY_AGENT_ONLY/);
});
test('all real builder entrypoints remain closed until immutable current receipt is bound',async()=>{
 const options={desktopAgentControlOnly:true,protectedProjectProcessActivationReceipt:{}};
 const root=mkdtempSync(join(tmpdir(),'iwxa-protected-assembly-'));
 const output=join(root,'dist'),receipt=join(root,'assembly.json');
 try{
  assert.throws(()=>assembleSignedControlDist({...options,installedOriginalAgentD6:true,outputDir:output}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
  assert.throws(()=>buildOriginalAgentOneDist({...options,outputDir:output,receiptPath:receipt}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
  await assert.rejects(buildOriginalAgentOneDistFromQualifiedKernel({...options,outputDir:output,receiptPath:receipt}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
  await assert.rejects(materializeOriginalAgentT2Product({...options,outputRoot:output}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
  assert.equal(existsSync(output),false);assert.equal(existsSync(receipt),false);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('the real package readback refuses a fabricated activated assembly receipt or embedded gate',()=>{
 const root=mkdtempSync(join(tmpdir(),'iwxa-protected-package-'));
 try{
  assert.throws(()=>verifyInstalledProtectedAgentDist(root,{original_protected_history_write_activated:true}),
    {code:'T3_PROTECTED_RELEASE_RECEIPT_REQUIRED'});
  mkdirSync(join(root,'_iwxa'));
  const path=join(root,'_iwxa','protected-project-process-activation.json');
  writeFileSync(path,'{}');
  assert.throws(()=>readProtectedActivationReceiptFile(path),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
  assert.throws(()=>verifyInstalledProtectedAgentDist(root,{original_protected_history_write_activated:true}),
    {code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 }finally{rmSync(root,{recursive:true,force:true});}
});

/** Public refusal fixtures only. Temporarily isolate the two CI markers for
 * policy tests; no protected byte materialization or authority is simulated. */
async function localPolicy(body){
 const names=['GITHUB_ACTIONS','RUNNER_ENVIRONMENT'];
 const before=names.map(name=>[name,process.env[name]]);
 try{
  for(const name of names)delete process.env[name];
  return await body();
 }finally{for(const [name,value] of before){
  if(value===undefined)delete process.env[name];else process.env[name]=value;
 }}
}
test('local prebinding selection cannot mix receipts, historical candidates or nonboolean flags',async()=>{
 await localPolicy(()=>{
  assert.equal(requireLocalProtectedReadOnlySelection(true,undefined,null),true);
  assert.equal(requireLocalProtectedReadOnlySelection(false,undefined,null),false);
  assert.throws(()=>requireLocalProtectedReadOnlySelection('true',undefined,null),{code:'T3_LOCAL_PROTECTED_READ_ONLY_FLAG_INVALID'});
  assert.throws(()=>requireLocalProtectedReadOnlySelection(true,'iwxa-kernel-k036-protected-history-20261204-candidate.3'),{code:'T3_LOCAL_PROTECTED_READ_ONLY_SELECTION_MIX_FORBIDDEN'});
  assert.throws(()=>requireLocalProtectedReadOnlySelection(true,undefined,{}),{code:'T3_LOCAL_PROTECTED_READ_ONLY_SELECTION_MIX_FORBIDDEN'});
  assert.throws(()=>requireProtectedActivationSelection(undefined,{}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 });
});
test('local prebinding admission remains closed outside its exact one-shot hosted request',async()=>{
 await localPolicy(()=>{
  for(const name of ['GITHUB_ACTIONS','RUNNER_ENVIRONMENT']){
   process.env[name]='true';
   try{assert.throws(()=>requireLocalProtectedReadOnlySelection(true,undefined),{code:'T3_LOCAL_PROTECTED_READ_ONLY_LOCAL_OWNER_REQUIRED'});}
   finally{delete process.env[name];}
  }
 });
});
test('local read-only selection does not grant access to Android, Admin, web or unqualified fixture builds',async()=>{
 await localPolicy(async()=>{
  for(const flags of [{androidAgentAssets:true},{installedOriginalAdminD3:true},{},{installedOriginalAgentD6:true,desktopAgentControlOnly:true,testOnlyUnqualifiedFixture:true}]){
   assert.throws(()=>assembleSignedControlDist({...flags,localProtectedReadOnly:true}),/PROFILE_INVALID|LOCAL_PROTECTED_READ_ONLY_AGENT_ONLY/);
  }
  await assert.rejects(()=>buildOriginalAgentOneDistFromQualifiedKernel({localProtectedReadOnly:true}),/PROTECTED_HISTORY_AGENT_ONLY/);
  assert.throws(()=>buildOriginalAgentOneDist({localProtectedReadOnly:true}),/PROTECTED_HISTORY_AGENT_ONLY/);
 });
});
test('local prebinding selects only the actual accepted protected bytes, and cannot install an activation-free dist',async()=>{
 await localPolicy(async()=>{
  const root=mkdtempSync(join(tmpdir(),'t3-local-prebind-refusal-'));
  try{
   assert.throws(()=>assertInstalledOriginalKernelArtifact(root,undefined,null,true),/KERNEL_ARTIFACT_MISMATCH/);
   const profile=join(root,'profile.json'),out=join(root,'out'),kernel=join(root,'kernel');
   mkdirSync(kernel);
   writeFileSync(profile,JSON.stringify({schema:'IWXA_AGENT_ORIGINAL_T2_PRODUCT_PROFILE/1',
    productId:'iwxa.personal-agent',serviceId:'iwxa.personal-agent.workspace',configVersion:'0.6.0',
    origin:'http://127.0.0.1:18883',workspaceProfile:'generic',localStoreName:'iwxa-local',
    kernelVersion:'0.3.6',runtimeContract:'1.3.0',qualifiedArtifactId:'iwxa-kernel-k036-security-20261204-qualified.1',
    authorizedNativeOwner:'ORIGINAL_T3_SIGNED_EMPLOYEE',authorizedResultRecipient:null,installedAgentT3Mode:'EXPLICIT_OPT_IN'}));
   await assert.rejects(()=>materializeOriginalAgentT2Product({qualifiedKernelDist:kernel,agentProfile:profile,outputRoot:out,localProtectedReadOnly:true}),/KERNEL_ARTIFACT_MISMATCH/);
   assert.equal(existsSync(out),false);
   assert.throws(()=>verifyInstalledProtectedAgentDist(root,{original_qualified_artifact:'iwxa-kernel-k036-protected-history-20261204-candidate.3',original_protected_local_read_only_qualification:true,original_protected_history_write_activated:false}),{code:'T3_PROTECTED_RELEASE_RECEIPT_REQUIRED'});
  }finally{rmSync(root,{recursive:true,force:true});}
 });
});

test('hosted read-only scope never bypasses the pending write gate',()=>{
 assert.throws(()=>requireProtectedActivationSelection(undefined,{}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 assert.throws(()=>requireLocalProtectedReadOnlySelection(true,undefined,{}),{code:'T3_LOCAL_PROTECTED_READ_ONLY_SELECTION_MIX_FORBIDDEN'});
 assert.throws(()=>requireLocalProtectedReadOnlySelection(true,'iwxa-kernel-k036-protected-history-20261204-candidate.3',null),{code:'T3_LOCAL_PROTECTED_READ_ONLY_SELECTION_MIX_FORBIDDEN'});
});
