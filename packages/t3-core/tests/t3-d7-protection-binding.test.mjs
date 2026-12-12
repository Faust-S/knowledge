import test from 'node:test';
import assert from 'node:assert/strict';
import {HYBRID_D7_PROFILE as H,snapshotNativeBinding,snapshotSealPlan,approvalDigest,approvalBytes,requireApproval,sameBinding,requireHybridCarrier,isD7CommitMode,isD7PreviewModeList} from '../src/t3/d7-protection-binding.mjs';
const binding={recipientId:'recipient:A',bindingEpoch:'epoch:1',profile:H,keyVersion:'key:1',keySha256:'a'.repeat(64),policyEpoch:'policy:1',authorityEpoch:'authority:1',providerSha256:'b'.repeat(64)};
const expected={workspaceId:'ws:one',archiveSha256:'c'.repeat(64),archiveSize:4096};
const plan={format:'age-encryption.org/v1',status:'READY',profile:H,planRef:'plan:1',sourceExportRef:'export:1',sourceRevisionRef:'revision:1',...expected,policyEpoch:'policy:1',authorityEpoch:'authority:1',providerSha256:'b'.repeat(64),expiresAt:10000,recipients:[{recipientId:'recipient:A',keyVersion:'key:1',keySha256:'a'.repeat(64)},{recipientId:'recipient:B',keyVersion:'key:2',keySha256:'d'.repeat(64)}],recipientIds:['recipient:A','recipient:B']};
const clone=x=>structuredClone(x);
test('native binding exact fields, changes and unknown profiles',()=>{assert.ok(sameBinding(binding,snapshotNativeBinding(binding)));for(const k of Object.keys(binding)){assert.throws(()=>snapshotNativeBinding({...binding,[k]:undefined}));assert.equal(sameBinding(binding,{...binding,[k]:undefined}),false);}assert.equal(sameBinding(binding,{...binding,keyVersion:'key:2'}),false);});
test('seal snapshot is immutable and binds exact bytes, recipient keys and order',()=>{const p=clone(plan),s=snapshotSealPlan(p,expected,0);p.recipients[0].keyVersion='key:changed';assert.equal(s.recipients[0].keyVersion,'key:1');assert.ok(Object.isFrozen(s.recipients[0]));assert.throws(()=>snapshotSealPlan({...p,archiveSize:4097},expected,0));assert.throws(()=>snapshotSealPlan({...p,recipientIds:[...p.recipientIds].reverse()},expected,0));assert.throws(()=>snapshotSealPlan({...p,recipients:[p.recipients[0],{...p.recipients[1],keySha256:p.recipients[0].keySha256}]},expected,0));assert.throws(()=>snapshotSealPlan(p,expected,10000));});
for(const k of Object.keys(plan))test('missing plan field '+k,()=>{const p=clone(plan);delete p[k];assert.throws(()=>snapshotSealPlan(p,expected,0));});
test('approval digest includes operation, plan, all fields and order; boolean is not approval',async()=>{const p=snapshotSealPlan(plan,expected,0),d=await approvalDigest({operation:'SEAL',plan:p});assert.equal(d.length,64);requireApproval({status:'CONFIRMED',approvalDigest:d},d);for(const ack of [true,null,{status:'CONFIRMED',approvalDigest:'0'.repeat(64)},{status:'DENIED',approvalDigest:d}])assert.throws(()=>requireApproval(ack,d));for(const k of ['profile','policyEpoch','authorityEpoch','providerSha256','planRef','sourceExportRef','sourceRevisionRef','expiresAt','archiveSha256','archiveSize','recipients'])assert.notEqual(await approvalDigest({operation:'SEAL',plan:{...p,[k]:null}}),d);assert.notEqual(await approvalDigest({operation:'COMMIT',plan:p}),d);assert.equal(await approvalDigest({a:1,b:2}),await approvalDigest({b:2,a:1}));});
test('approval bounds and rejects non-JSON and sparse structures',()=>{for(const x of [undefined,NaN,new Map(),new Date(),{x:undefined},[1,,2],{a:'x'.repeat(262145)},Array(8193).fill(1)])assert.throws(()=>approvalBytes(x));let x={};for(let i=0;i<26;i++)x={x};assert.throws(()=>approvalBytes(x));});
const fixture=(n,kind='mlkem768x25519')=>new Uint8Array(Buffer.concat([Buffer.from('age-encryption.org/v1\n'+Array(n).fill('-> '+kind+' '+'A'.repeat(kind==='X25519'?43:1494)+'\n'+'A'.repeat(43)+'\n').join('')+'--- '+'A'.repeat(43)+'\n'),Buffer.alloc(32)]));
for(let n=1;n<=16;n++)test('bounded hybrid stanza count '+n,()=>{assert.equal(requireHybridCarrier(fixture(n),n),n);assert.throws(()=>requireHybridCarrier(fixture(n),n+1));});
test('carrier rejects legacy, mixed, malformed and oversize',()=>{for(const x of [fixture(0),fixture(17),fixture(1,'X25519'),fixture(1,'scrypt'),fixture(1).subarray(0,-1)])assert.throws(()=>requireHybridCarrier(x));const f=fixture(1);f[100]=255;assert.throws(()=>requireHybridCarrier(f));const m=fixture(2);m.set(Buffer.from('X25519'),21+1557+3);assert.throws(()=>requireHybridCarrier(m));});

test('original preview advertises cancel without authorizing a cancel commit',()=>{
  const original=['full','selective','new-workspace','merge','cancel'];
  assert.equal(isD7PreviewModeList(original),true);
  assert.deepEqual(original.filter(isD7CommitMode),original.slice(0,4));
  assert.equal(isD7PreviewModeList(['cancel']),true);
  assert.equal(isD7CommitMode('cancel'),false);
  for(const bad of [[],['merge','future'],['merge','merge'],['merge',,'cancel'],null,'merge'])
    assert.equal(isD7PreviewModeList(bad),false);
});
