// RESEARCH_ONLY. Observe the exact reads authenticated by the original Registry.
// No fallback authorization, alternate Store, independent witness or writer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRegistryCurrentnessFence} from './stage103-currentness.mjs';
const objectId='t3.access.signed-registry',schema='iwxa.t3.access.signed-registry',eventType='t3.access.signed_registry.persisted';
const fail=code=>Object.assign(Error(code),{code});
const check=(ok,code)=>{if(!ok)throw fail(code);};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export async function observeVerifiedRegistry({kernel,workspaceId,trustedPolicy,clock,digest,createOriginalKernelRegistryStatePort}={}){
 check(typeof digest==='function'&&typeof createOriginalKernelRegistryStatePort==='function'&&typeof kernel?.getObject==='function'&&typeof kernel?.listEventsSince==='function'&&typeof kernel?.hasOperation==='function','D3_OBSERVATION_INPUT');
 const H=x=>{const d=digest(x);check(hex(d),'D3_OBSERVATION_DIGEST');return d;};
 const root=structuredClone(trustedPolicy);let record,events,reads=0;
 const facade=Object.freeze({sessionInfo:kernel.sessionInfo,hasOperation:op=>['t1.getObject','t1.listEventsSince','t1.commitObjectGraph'].includes(op)&&kernel.hasOperation(op),
  async getObject(ws,id){check(ws===workspaceId&&id===objectId&&reads===0,'D3_OBSERVATION_READ_SCOPE');reads++;const answer=structuredClone(await kernel.getObject(ws,id));record=answer?.object;return answer;},
  async listEventsSince(ws){check(ws===workspaceId&&reads===1,'D3_OBSERVATION_READ_SCOPE');reads++;events=structuredClone(await kernel.listEventsSince(ws));return events;},
  async commitObjectGraph(){throw fail('D3_OBSERVATION_WRITE_FORBIDDEN');}});
 const port=createOriginalKernelRegistryStatePort({kernel:facade,workspaceId,trustedPolicy:root,clock});
 // The original verifier MUST succeed on this one Object/Event read pair.
 // An exception from it is terminal; no alternate read or policy is tried.
 const state=await port.readState();
 check(reads===2&&record?.workspace_id===workspaceId&&record.object_id===objectId&&record.schema_id===schema&&record.schema_version==='1.0.0'&&Number.isSafeInteger(record.revision)&&record.revision>0&&Array.isArray(events),'D3_OBSERVATION_RECEIPT');
 check(H(record.data)===H(state),'D3_OBSERVATION_STATE_MISMATCH');
 const journal=events.filter(e=>e?.event_type===eventType&&e?.payload?.object_id===objectId);
 check(journal.length===record.revision,'D3_OBSERVATION_HISTORY');
 const ids=new Set();const projected=journal.map((e,i)=>{
  check(e.workspace_id===workspaceId&&typeof e.event_id==='string'&&e.event_id.length>0&&!ids.has(e.event_id)&&e.payload.revision===i+1,'D3_OBSERVATION_HISTORY');ids.add(e.event_id);
  // Pin original authority payload and event identity, not undefined optional
  // transport envelope properties. The complete signed state is not projected.
  const v={event_id:e.event_id,event_type:e.event_type,workspace_id:e.workspace_id,payload:structuredClone(e.payload)};
  for(const key of ['service_id','occurred_at','object_id','revision','causation_id','correlation_id','idempotency_key'])if(e[key]!==undefined)v[key]=structuredClone(e[key]);
  H(v);return v;
 });
 const observation={rootPolicy:root,record:{workspace_id:record.workspace_id,object_id:record.object_id,schema_id:record.schema_id,schema_version:record.schema_version,revision:record.revision,data:structuredClone(state)},events:projected};
 H(observation);return observation;
}
async function selfTest(){
 // Deliberately synthetic verifier and transport. Tests observation mechanics,
 // not original signatures, genuine Kernel state or product qualification.
 const ws='workspace:registry:'+'a'.repeat(64),aid='authority:test',root={id:'root'};
 const state={policy:root,statusFloor:{[aid]:1},grants:{g:1},lastObservedAt:'2026-01-01T00:00:00.000Z'};
 const digest=v=>createHash('sha256').update(JSON.stringify(v,(_k,x)=>{if(x===undefined)throw Error('noncanonical');return x;})).digest('hex');
 const fixture=()=>{
  let reads=0,writes=0,verifications=0;
  const record={workspace_id:ws,object_id:objectId,schema_id:schema,schema_version:'1.0.0',revision:1,data:structuredClone(state),optionalEnvelope:undefined};
  const events=[{event_type:'workspace.created',event_id:'baseline'},{event_type:eventType,event_id:'event:1',workspace_id:ws,correlation_id:undefined,payload:{object_id:objectId,revision:1,state_digest:digest(state)}}];
  const kernel={sessionInfo:{contract_version:'1.3.0'},hasOperation:()=>true,async getObject(){reads++;return {object:record};},async listEventsSince(){reads++;return events;},async commitObjectGraph(){writes++;}};
  const factory=({kernel,workspaceId})=>({async readState(){verifications++;const r=await kernel.getObject(workspaceId,objectId);await kernel.listEventsSince(workspaceId);return structuredClone(r.object.data);}});
  const options={kernel,workspaceId:ws,trustedPolicy:root,clock:()=>1,digest,createOriginalKernelRegistryStatePort:factory};
  return {record,events,kernel,factory,options,counts:()=>[reads,writes,verifications]};
 };
 let f=fixture();const observed=await observeVerifiedRegistry(f.options);assert.deepEqual(observed.record.data,state);assert.equal(observed.events.length,1);assert(!Object.hasOwn(observed.events[0],'correlation_id'));assert.deepEqual(f.counts(),[2,0,1]);console.log('D3_OBSERVATION_CASE 1 PASS');
 f=fixture();f.options.createOriginalKernelRegistryStatePort=()=>({async readState(){throw fail('ORIGINAL_DENIED');}});await assert.rejects(observeVerifiedRegistry(f.options),{code:'ORIGINAL_DENIED'});assert.deepEqual(f.counts(),[0,0,0]);console.log('D3_OBSERVATION_CASE 2 PASS');
 f=fixture();f.options.createOriginalKernelRegistryStatePort=o=>({async readState(){const x=await f.factory(o).readState();x.grants.g=2;return x;}});await assert.rejects(observeVerifiedRegistry(f.options),{code:'D3_OBSERVATION_STATE_MISMATCH'});console.log('D3_OBSERVATION_CASE 3 PASS');
 f=fixture();f.options.createOriginalKernelRegistryStatePort=o=>({async readState(){await o.kernel.getObject(ws,objectId);return o.kernel.getObject(ws,objectId);}});await assert.rejects(observeVerifiedRegistry(f.options),{code:'D3_OBSERVATION_READ_SCOPE'});console.log('D3_OBSERVATION_CASE 4 PASS');
 f=fixture();f.options.createOriginalKernelRegistryStatePort=o=>({readState:()=>o.kernel.commitObjectGraph({})});await assert.rejects(observeVerifiedRegistry(f.options),{code:'D3_OBSERVATION_WRITE_FORBIDDEN'});assert.deepEqual(f.counts(),[0,0,0]);console.log('D3_OBSERVATION_CASE 5 PASS');
 f=fixture();f.events[1].workspace_id='foreign';await assert.rejects(observeVerifiedRegistry(f.options),{code:'D3_OBSERVATION_HISTORY'});console.log('D3_OBSERVATION_CASE 6 PASS');
 f=fixture();const fence=createRegistryCurrentnessFence({readFileState:()=>structuredClone(state),readDelivery:()=>observeVerifiedRegistry(f.options),digest,workspaceId:ws,authorityId:aid});await fence.requireCurrent();f.events[1].event_id='event:changed';await assert.rejects(fence.requireCurrent(),{code:'D3_CURRENTNESS_KERNEL_CHANGED'});assert.equal(fence.active(),false);console.log('D3_OBSERVATION_CASE 7 PASS');
 f=fixture();f.record.data.grants.g=2;const mismatch=createRegistryCurrentnessFence({readFileState:()=>structuredClone(state),readDelivery:()=>observeVerifiedRegistry(f.options),digest,workspaceId:ws,authorityId:aid});await assert.rejects(mismatch.requireCurrent(),{code:'D3_CURRENTNESS_STATE_MISMATCH'});assert.equal(mismatch.active(),false);console.log('D3_OBSERVATION_CASE 8 PASS');
 console.log('D3_OBSERVATION_SELFTEST_PASS');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){if(process.argv[2]==='--self-test')await selfTest();else process.exitCode=1;}
