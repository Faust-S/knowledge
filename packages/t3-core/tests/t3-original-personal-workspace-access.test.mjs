import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyVault,generateVaultKey,encryptVault,vaultPrivateKey} from '../src/t3/access/local-vault.mjs';
import {digest,keyObjectSigner,signRecord} from '../src/t3/access/core.mjs';
import {createOriginalVaultProofSigner} from '../src/t3/access/original-vault-proof.mjs';
import {createOriginalPersonalWorkspaceAccess,ORIGINAL_PERSONAL_WORKSPACE_ACTIONS} from '../src/t3/access/original-personal-workspace-access.mjs';
import {createSignedAccessHostPort} from '../src/t3/signed-access-host-port.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
const now=Date.now(),iso=n=>new Date(n).toISOString(),ws='workspace:personal:qualified';
const descriptor={personId:'person:local:qualified',workspaceId:ws,realmId:'realm:local:qualified',
 audience:'iwxa.personal-agent.workspace',purpose:'workspace.work',roleId:'owner',
 dataGrantId:'grant:personal:data',actionGrantId:'grant:personal:action'};
function setup(){
 const d=descriptor,keyId='key:personal:qualified',authorityId='authority:personal:qualified';
 const vault=emptyVault(),key=generateVaultKey(vault,{keyId,subjectId:d.personId,createdAt:iso(now-5000)});
 const passphrase='CI_ONLY_LOCAL_PROFILE_QUALIFICATION',encrypted=encryptVault(vault,passphrase);
 const signer=keyObjectSigner(keyId,vaultPrivateKey(vault,keyId));
 const actionCatalog=Object.fromEntries(Object.entries(ORIGINAL_PERSONAL_WORKSPACE_ACTIONS).flatMap(([kind,actions])=>actions.map(action=>[action,kind])));
 const policy={schema:'IWXA_T3_ACCESS/1',id:'policy:personal:qualified',version:'1',realmId:d.realmId,
  environment:'PRODUCTION',statusMode:'OFFLINE_BOUNDED',timeAssurance:'LOCAL_BEST_EFFORT',
  proofMaxAgeSeconds:60,snapshotMaxAgeSeconds:300,offlineMaxAgeSeconds:86400,
  keys:{[keyId]:{subjectId:d.personId,environment:'PRODUCTION',publicKey:key.publicKeyPem,status:'ACTIVE',
    uses:['GRANT','STATUS','PROOF'],notBefore:iso(now-60000),expiresAt:iso(now+86400000)}},
  authorities:{[authorityId]:{principalId:d.personId,issuerKeys:[keyId],statusKeys:[keyId],
    audiences:[d.audience],resources:[ws],actions:Object.keys(actionCatalog),purposes:[d.purpose],
    roles:[d.roleId],rightClasses:['DATA','ACTION'],membershipEpoch:1,maxTtlSeconds:86400,maxDelegationDepth:0}},
  actionCatalog,prohibitions:[],confirmations:[]};
 const makeGrant=(id,rightClass)=>signRecord({kind:'GRANT',id,lineageId:id,renewalOf:null,parentGrantId:null,
  authorityId,principalId:d.personId,holderId:d.personId,roleId:d.roleId,rightClass,realmId:d.realmId,
  environment:'PRODUCTION',audience:d.audience,resources:[ws],actions:ORIGINAL_PERSONAL_WORKSPACE_ACTIONS[rightClass],
  purposes:[d.purpose],issuedAt:iso(now-5000),notBefore:iso(now-4000),expiresAt:iso(now+3600000),
  remainingDepth:0,membershipEpoch:1,policyId:policy.id,policyVersion:'1',evidenceRefs:['ceremony:local-person-qualified']},signer);
 const makeStatus=(sequence,state)=>signRecord({kind:'STATUS',id:'status:personal:'+sequence,
  environment:'PRODUCTION',realmId:d.realmId,authorityId,sequence,membershipEpoch:1,issuedAt:iso(now-2000),
  validUntil:iso(now+3600000),entries:[d.dataGrantId,d.actionGrantId].map(grantId=>({
    grantId,state:grantId===d.dataGrantId?state:'ACTIVE',effectiveAt:iso(now-3000),evidenceRef:'ceremony:local-person-qualified'}))},signer);
 const state={policy,grants:{[d.dataGrantId]:makeGrant(d.dataGrantId,'DATA'),
  [d.actionGrantId]:makeGrant(d.actionGrantId,'ACTION')},statuses:{[authorityId]:makeStatus(1,'ACTIVE')},
  statusFloor:{[authorityId]:1},tombstones:{}};
 let epoch=1,reads=0,active=true,proofs=0;
 const vaultProof=createOriginalVaultProofSigner({keyId,environment:'PRODUCTION',
  readEncryptedVault:()=>encrypted,unlockPassphrase:()=>passphrase});
 const resolve=createOriginalPersonalWorkspaceAccess({descriptor:d,readState:()=>{reads++;return structuredClone(state);},
  signProof:input=>{proofs++;return vaultProof(input);},currentEpoch:()=>epoch,isActive:()=>active,
  createSignedAccessHostPort,clock:()=>now});
 let calls=0;
 const kernel={sessionInfo:{contract_version:'1.3.0',runtime_version:'0.3.6',service_id:'iwxa.personal-agent.workspace'},
  hasOperation:id=>['t1.getWorkspace','t1.listObjects','t1.createWorkspace'].includes(id),
  getWorkspace:async workspace_id=>{calls++;return {workspace_id,deleted_at:null};},
  listObjects:async query=>{calls++;return [{workspace_id:query.workspace_id,object_id:'project'}];},
  createWorkspace:async input=>{calls++;return {workspace_id:input.workspace_id,deleted_at:null};}};
 const bind=name=>createSubjectKernelBinding({kernel,access:resolve(name),clock:()=>now,isHostActive:()=>active});
 return {resolve,bind,state,get calls(){return calls;},get reads(){return reads;},get proofs(){return proofs;},
  change(){epoch++;},close(){active=false;},revoke(){state.statuses[authorityId]=makeStatus(2,'SUSPENDED');state.statusFloor[authorityId]=2;}};
}
test('original production PERSONAL proof selects one DATA and one ACTION grant without corporate enrollment',async()=>{
 const f=setup(),read=f.bind('getWorkspace'),write=f.bind('createWorkspace');
 assert.equal(f.resolve('listAssets'),f.resolve('getObject'));
 assert.equal(f.resolve('activity.read'),null);
 assert.equal(f.resolve('exportPackage'),null);
 assert.equal((await f.resolve('getObject').currentContext()).organization_id,null);
 assert.notEqual((await f.resolve('getObject').currentContext()).grant_id,(await f.resolve('createWorkspace').currentContext()).grant_id);
 assert.equal((await read.getWorkspace(ws)).workspace_id,ws);
 assert.equal((await read.listObjects({workspace_id:ws})).length,1);
 await assert.rejects(read.createWorkspace({workspace_id:ws}),{code:'T3_PERSONAL_WORKSPACE_OPERATION_DENIED'});
 await assert.rejects(read.getWorkspace('workspace:other'));
 assert.equal((await write.createWorkspace({workspace_id:ws})).workspace_id,ws);
 assert.equal(f.calls,3);assert.equal(f.proofs,3);assert.equal(f.reads,3);
 f.revoke();await assert.rejects(read.getWorkspace(ws));assert.equal(f.calls,3);
 assert.equal((await write.createWorkspace({workspace_id:ws})).workspace_id,ws);
 f.change();await assert.rejects(read.getWorkspace(ws));assert.throws(()=>f.resolve('getWorkspace'),{code:'T3_PERSONAL_WORKSPACE_CONTEXT_CHANGED'});
});
