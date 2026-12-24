import {materializeOriginalAdminT2Product} from './materialize-original-admin-t2-product.mjs';
import {materializeOriginalAgentT2Product} from './build-original-agent-one-dist.mjs';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [admin,agent,centerProfile,agentProfile,target]=process.argv.slice(2);
for(const [name,qualifiedKernelDist,build] of [
 ['center',admin,materializeOriginalAdminT2Product],['agent',agent,materializeOriginalAgentT2Product]]){
 for(const souWorkspace of ['foreign',null,'iwxa-sou-test']){
  const outputRoot=resolve(target,name+'-'+(souWorkspace??'default'));
  const run=()=>build({qualifiedKernelDist,centerProfile,agentProfile,outputRoot,souWorkspace});
  if(souWorkspace==='foreign'){await assert.rejects(run,/SOU_PROFILE_SCOPE/);continue}
  await run();
  const load=p=>JSON.parse(readFileSync(resolve(outputRoot,p)));
  const domain=load('_iwxa/domain.json'),config=load('workspace/workspace.config.json');
  assert.equal(config.profile,souWorkspace?'organization':'generic');
  assert.equal(domain.workspace_profile,config.profile);
  assert.deepEqual(domain.enabled_profiles,souWorkspace?['organization','generic']:['generic']);
  assert.equal(domain.local_store_name,'iwxa-local');
  const runtime='_iwxa/runtime/0.3.6/runtime.js';
  assert.deepEqual(readFileSync(resolve(qualifiedKernelDist,runtime)),readFileSync(resolve(outputRoot,runtime)));
  console.log(name,config.profile,'PASS');
 }
}
