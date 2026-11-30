import test from 'node:test';
import assert from 'node:assert/strict';
import {assembleSignedControlDist,registerInstalledAgentProtectedHistoryRead,registerInstalledAgentProtectedHistoryWrite} from '../scripts/assemble-signed-control-dist.mjs';
import {PROJECT_PROCESS_PROTECTED_DECLARATIONS,PROJECT_PROCESS_PROTECTED_SCHEMA_IDS} from '../src/modules/base/owners/project-process-protected-declarations.mjs';
function fixture(){
  const existing=['iwxa.agent.accepted-result','iwxa.t3.company-work-record','iwxa.t3.access.signed-registry'];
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
  assert.equal(x.passport.permissions.objects.read.length,11);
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
  verifyInstalledProtectedAgentDist,readProtectedActivationReceiptFile} from '../scripts/installed-kernel-selection.mjs';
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
