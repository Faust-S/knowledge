import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createOriginalKernelNativeRelay} from '../src/t3/original-kernel-native-relay.mjs';
import {ATLAS_CALCULATION_MATERIAL_SCHEMA as SCHEMA,ATLAS_CALCULATION_MATERIAL_VERSION as VERSION,
 ATLAS_CALCULATION_MATERIAL_EVENT as EVENT,ATLAS_CALCULATION_MATERIAL_PREFIX as PREFIX,
 ATLAS_CALCULATION_MATERIAL_KIND as KIND,ATLAS_MATERIAL_OPERATIONS} from '../src/t3/atlas-calculation-material-contract.mjs';

const ws='workspace:personal:combined',epoch=1;
const readMethods=['getWorkspace','getObject','listObjects','getObjectRevision','listAssets','getAsset','listEventsSince'];
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
const granted_operations=[...readMethods,'commitObjectGraph','putObject'].map(x=>'t1.'+x);
const sessionInfo={contract_version:'1.3.0',runtime_version:'0.3.6',service_id:'iwxa.personal-agent.workspace',granted_operations};
function fixture({combined=false,info=sessionInfo}={}){
  const relay=createOriginalKernelNativeRelay({currentEpoch:()=>epoch,onAttach:()=>true,
    attachmentProfile:()=>'PERSONAL_ATLAS_MATERIAL',protectedWorkspaceFor:()=>ws,
    personalProtectedHistoryRead:combined});
  return {relay,attach:()=>relay.exchange({verb:'attach',payload:{sessionInfo:info}},epoch)};
}
function material(){
  const receiptId='TRR-existing-calc',text='Original Atlas calculation',key=sha(JSON.stringify([ws,receiptId]));
  const data={schema:KIND,title:'Calculation',sourceWorkspaceId:ws,agentWorkspaceId:'personal',
    receiptId,outputDigest:'b'.repeat(64),sha256:sha(text),operation:ATLAS_MATERIAL_OPERATIONS[0],
    atlasSourceCommit:'a'.repeat(40),atlasRevision:'1',currentPlanClaimed:false,
    attachment:{name:'tool-read-'+receiptId+'.txt',text}};
  return {workspace_id:ws,idempotency_key:key,object:{object_id:PREFIX+key,schema_id:SCHEMA,
    schema_version:VERSION,base_revision:0,data},relation_puts:[],relation_deletes:[],
    event:{event_type:EVENT,payload:{receiptId,outputDigest:data.outputDigest,sha256:data.sha256,operation:data.operation}}};
}
async function finish(relay,sessionId,method,call,result){
  const command=await relay.exchange({verb:'next',payload:{sessionId}},epoch);
  assert.equal(command.kind,'COMMAND');assert.equal(command.method,method);
  await relay.exchange({verb:'result',payload:{sessionId,id:command.id,ok:true,result}},epoch);
  assert.deepEqual(await call,result);
}
test('native combined material profile reads protected history and dispatches only the existing Atlas command',async()=>{
  const f=fixture({combined:true});try{
    const {sessionId}=await f.attach(),kernel=f.relay.nativeKernel;
    assert.equal(kernel.hasOperation('t1.getObjectRevision'),true);
    assert.equal(kernel.hasOperation('t1.putObject'),false);
    await finish(f.relay,sessionId,'getObjectRevision',kernel.getObjectRevision(ws,'revision-1'),{revision:1});
    assert.throws(()=>kernel.getObjectRevision('another-workspace','revision-1'),/CONTEXT_CHANGED/);
    const bad=material();bad.object.schema_id='iwxa.project';
    assert.throws(()=>kernel.commitObjectGraph(bad),/COMMAND_REQUIRED/);
    await finish(f.relay,sessionId,'commitObjectGraph',kernel.commitObjectGraph(material()),{committed:true});
  }finally{f.relay.close()}
});
test('ordinary material profile strips history; combined profile cannot invent absent original history grant',async()=>{
  const f=fixture();try{await f.attach();assert.equal(f.relay.nativeKernel.hasOperation('t1.getObjectRevision'),false)}finally{f.relay.close()}
  const missing=fixture({combined:true,info:{...sessionInfo,granted_operations:granted_operations.filter(x=>x!=='t1.getObjectRevision')}});
  try{await assert.rejects(missing.attach(),/OPERATIONS_REQUIRED/)}finally{missing.relay.close()}
});
