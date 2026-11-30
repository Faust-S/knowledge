import test from 'node:test';
import assert from 'node:assert/strict';
import {registerInstalledAgentProtectedHistoryRead,registerInstalledAgentProtectedHistoryWrite} from '../scripts/assemble-signed-control-dist.mjs';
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
  kernelIdentity:{releaseAccepted:true}}),{code:'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING'});
 assert.deepEqual(x,before);
});
