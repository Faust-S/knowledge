import {emptyVault,generateVaultKey,encryptVault,vaultPrivateKey} from '../../src/t3/access/local-vault.mjs';
import {digest,keyObjectSigner,signRecord} from '../../src/t3/access/core.mjs';
import {createOriginalVaultProofSigner} from '../../src/t3/access/original-vault-proof.mjs';
import {createOriginalPersonalWorkspaceAccess,ORIGINAL_PERSONAL_WORKSPACE_ACTIONS} from '../../src/t3/access/original-personal-workspace-access.mjs';
import {createSignedAccessHostPort} from '../../src/t3/signed-access-host-port.mjs';
// Test-only temporary credentials exercising the original production proof
// environment. No persistent native identity or product owner approval.
export function createPersonalWorkspaceQualificationAuthority({
 workspaceId:ws='workspace:personal:qualified',now=Date.now(),
}={}){
 const iso=n=>new Date(n).toISOString();
 const descriptor={personId:'person:local:qualified',workspaceId:ws,realmId:'realm:local:qualified',
 audience:'iwxa.personal-agent.workspace',purpose:'workspace.work',roleId:'owner',
 dataGrantId:'grant:personal:data',actionGrantId:'grant:personal:action'};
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
 const makeStatus=(sequence,dataState,actionState='ACTIVE')=>signRecord({kind:'STATUS',id:'status:personal:'+sequence,
  environment:'PRODUCTION',realmId:d.realmId,authorityId,sequence,membershipEpoch:1,issuedAt:iso(now-2000),
  validUntil:iso(now+3600000),entries:[d.dataGrantId,d.actionGrantId].map(grantId=>({
    grantId,state:grantId===d.dataGrantId?dataState:actionState,effectiveAt:iso(now-3000),evidenceRef:'ceremony:local-person-qualified'}))},signer);
 const state={policy,grants:{[d.dataGrantId]:makeGrant(d.dataGrantId,'DATA'),
  [d.actionGrantId]:makeGrant(d.actionGrantId,'ACTION')},statuses:{[authorityId]:makeStatus(1,'ACTIVE')},
  statusFloor:{[authorityId]:1},tombstones:{}};
 let epoch=1,reads=0,active=true,proofs=0;
 const vaultProof=createOriginalVaultProofSigner({keyId,environment:'PRODUCTION',
  readEncryptedVault:()=>encrypted,unlockPassphrase:()=>passphrase});
 const resolve=createOriginalPersonalWorkspaceAccess({descriptor:d,readState:()=>{reads++;return structuredClone(state);},
  signProof:input=>{proofs++;return vaultProof(input);},currentEpoch:()=>epoch,isActive:()=>active,
  createSignedAccessHostPort,clock:()=>now});

 return {resolve,state,clock:()=>now,isHostActive:()=>active,
  get reads(){return reads;},get proofs(){return proofs;},
  change(){epoch++;},close(){active=false;},
  revoke(){state.statuses[authorityId]=makeStatus(2,'SUSPENDED');state.statusFloor[authorityId]=2;},
  revokeAction(){state.statuses[authorityId]=makeStatus(2,'ACTIVE','SUSPENDED');state.statusFloor[authorityId]=2;}};
}
