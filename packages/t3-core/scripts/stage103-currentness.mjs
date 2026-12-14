// RESEARCH_ONLY: deny-only fence for one original signed APPLY route.
// Not an authority, writer, recovery method, witness or atomic cross-store lock.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const fail=code=>Object.assign(Error(code),{code});
const check=(ok,code)=>{if(!ok)throw fail(code);};
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const objectId='t3.access.signed-registry',schema='iwxa.t3.access.signed-registry';
const timestamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString()===v;
export function createRegistryCurrentnessFence({readFileState,readDelivery,digest,workspaceId,authorityId}={}){
 check([readFileState,readDelivery,digest].every(x=>typeof x==='function')&&/^workspace:registry:[a-f0-9]{64}$/.test(workspaceId)&&typeof authorityId==='string','D3_CURRENTNESS_INPUT');
 const H=v=>{const d=digest(v);check(hex(d),'D3_CURRENTNESS_DIGEST');return d;};
 const first=structuredClone(readFileState());const localPin=H(first);let externalPin=null,closed=false,busy=false,passes=0,denials=0,reason=null;
 const stop=code=>{if(!closed){closed=true;denials++;reason=code;}return fail(reason??'D3_CURRENTNESS_CLOSED');};
 const current=()=>{check(!closed,'D3_CURRENTNESS_CLOSED');try{check(H(readFileState())===localPin,'D3_CURRENTNESS_LOCAL_CHANGED');}catch(e){throw stop(e?.code==='D3_CURRENTNESS_LOCAL_CHANGED'?'D3_CURRENTNESS_LOCAL_CHANGED':'D3_CURRENTNESS_LOCAL_UNAVAILABLE');}};
 const active=()=>{try{current();return true;}catch{return false;}};
 const checkPair=(delivery)=>{
  const r=delivery?.record,events=delivery?.events;
  check(r?.workspace_id===workspaceId&&r.object_id===objectId&&r.schema_id===schema&&r.schema_version==='1.0.0'&&Number.isSafeInteger(r.revision)&&r.revision>0&&Array.isArray(events)&&events.length===r.revision,'D3_CURRENTNESS_PLACEMENT');
  const local=structuredClone(first),remote=structuredClone(r.data);
  check(remote&&remote.statusFloor?.[authorityId]===local.statusFloor?.[authorityId]&&Number.isSafeInteger(remote.statusFloor?.[authorityId]),'D3_CURRENTNESS_STATE_MISMATCH');
  // The original Kernel Registry stamps lastObservedAt on commit; only this
  // non-authority field may differ, and it must not move backwards.
  check(timestamp(remote.lastObservedAt)&&(local.lastObservedAt===undefined||(timestamp(local.lastObservedAt)&&Date.parse(remote.lastObservedAt)>=Date.parse(local.lastObservedAt))),'D3_CURRENTNESS_CLOCK');
  delete remote.lastObservedAt;delete local.lastObservedAt;
  check(H(local)===H(remote)&&H(delivery.rootPolicy)===H(first.policy),'D3_CURRENTNESS_STATE_MISMATCH');
  return H({record:r,events,rootPolicy:delivery.rootPolicy});
 };
 async function requireCurrent(){
  if(closed)throw stop('D3_CURRENTNESS_CLOSED');if(busy)throw stop('D3_CURRENTNESS_BUSY');busy=true;
  try{current();let delivery;try{delivery=await readDelivery();}catch{throw stop('D3_CURRENTNESS_KERNEL_UNAVAILABLE');}
   current();const observed=checkPair(delivery);if(externalPin===null)externalPin=observed;else check(observed===externalPin,'D3_CURRENTNESS_KERNEL_CHANGED');
   current();passes++;return true;
  }catch(e){throw stop(typeof e?.code==='string'&&e.code.startsWith('D3_CURRENTNESS_')?e.code:'D3_CURRENTNESS_OBSERVATION_INVALID');}finally{busy=false;}
 }
 function bindAccess(original){
  check(typeof original?.authorize==='function'&&typeof original.verifyDecisionBinding==='function','D3_CURRENTNESS_ACCESS');
  return Object.freeze({...original,async authorize(request){await requireCurrent();const decision=await original.authorize(request);await requireCurrent();return decision;},async verifyDecisionBinding(request,decision){if(await original.verifyDecisionBinding(request,decision)!==true)return false;await requireCurrent();return true;}});
 }
 function bindKernel(original){
  check(typeof original?.commitObjectGraph==='function','D3_CURRENTNESS_KERNEL');
  return Object.freeze({...original,async commitObjectGraph(command){await requireCurrent();current();return original.commitObjectGraph(command);}});
 }
 return Object.freeze({requireCurrent,active,bindAccess,bindKernel,close(){stop('D3_CURRENTNESS_CLOSED');},stats:()=>Object.freeze({passes,denials,closed,reason})});
}
async function selfTest(){
 const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');const ws='workspace:registry:'+'a'.repeat(64),authorityId='authority:test';
 const first={policy:{id:'p'},statusFloor:{[authorityId]:1},grants:{g:1},lastObservedAt:'2026-01-01T00:00:00.000Z'};
 let local=structuredClone(first),delivery={rootPolicy:structuredClone(first.policy),record:{workspace_id:ws,object_id:objectId,schema_id:schema,schema_version:'1.0.0',revision:1,data:structuredClone(first)},events:[{id:'one'}]};
 const make=()=>createRegistryCurrentnessFence({readFileState:()=>structuredClone(local),readDelivery:async()=>structuredClone(delivery),digest,workspaceId:ws,authorityId});
 let f=make(),writes=0,authorizations=0;const decision={allowed:true};const a=f.bindAccess({async authorize(){authorizations++;return decision;},async verifyDecisionBinding(r,d){return d===decision;}}),k=f.bindKernel({async commitObjectGraph(c){writes++;return c;}});
 assert.equal(await a.authorize({}),decision);assert.equal(await a.verifyDecisionBinding({},decision),true);assert.equal(await a.verifyDecisionBinding({},{}),false);assert.deepEqual(await k.commitObjectGraph({test:true}),{test:true});assert.equal(writes,1);assert.equal(authorizations,1);
 delivery.record.revision=2;delivery.events.push({id:'two'});await assert.rejects(k.commitObjectGraph({}),{code:'D3_CURRENTNESS_KERNEL_CHANGED'});assert.equal(writes,1);assert.equal(f.active(),false);
 delivery.record.revision=1;delivery.events.pop();await assert.rejects(f.requireCurrent());assert.equal(f.active(),false);
 f=make();delivery.record.data.grants.g=2;await assert.rejects(f.requireCurrent(),{code:'D3_CURRENTNESS_STATE_MISMATCH'});delivery.record.data.grants.g=1;assert.equal(f.active(),false);
 f=make();await f.requireCurrent();local.grants.g=3;assert.equal(f.active(),false);local=structuredClone(first);assert.equal(f.active(),false);
 f=createRegistryCurrentnessFence({readFileState:()=>local,readDelivery:async()=>{throw Error('unavailable');},digest,workspaceId:ws,authorityId});await assert.rejects(f.requireCurrent(),{code:'D3_CURRENTNESS_KERNEL_UNAVAILABLE'});assert.equal(f.active(),false);
 console.log('D3_CURRENTNESS_SELFTEST_PASS');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){if(process.argv[2]==='--self-test')await selfTest();else process.exitCode=1;}
