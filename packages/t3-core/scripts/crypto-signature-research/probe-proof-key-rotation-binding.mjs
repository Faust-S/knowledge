// Scope: original Access 0.20, actual RFC10073 provider, synthetic authorized
// transition snapshots. No product router, issuer, new IAM or trusted registry.
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {canonical,digest,signRecord,keyObjectSigner,makeProof,evaluate,verifyRecord,assertRenewal,assertStatusTransitionHistory,createResearchHybridAccess,RESEARCH_ROTATION_POLICY as POLICY,RESEARCH_HYBRID_POLICY as V2_POLICY,RESEARCH_HYBRID_PROFILE as PROFILE} from "../../src/t3/access/core.mjs";
import {createTemporaryOriginalPersonalAuthority} from "../../tests/support/t3-original-personal-authority.mjs";

const now=Date.now(),iso=t=>new Date(t).toISOString(),ws="crypto-migration-workspace",agent="agent:research-migration",aid="authority:personal";
const temp=mkdtempSync(join(tmpdir(),"iwxa-composite-migration-"));
const checks=[],decisions={};let signs=0,verifies=0,keyCount=0;
const clone=structuredClone;
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log("PASS "+name);};
function cli(args,input){
 const r=spawnSync("java",["-cp",process.env.IWXA_COMPOSITE_CLASSPATH,"AccessCompositeProbe",...args],{input,encoding:"utf8",timeout:15000,maxBuffer:32768});
 assert.ok(!r.error&&r.status===0,"actual provider operation failed: "+args[0]);return r.stdout.trim();
}
const paths=new Map(),generated=[];
function compositeKey(id,meta){
 const file=join(temp,"key-"+(++keyCount)+".pkcs8"),publicKey=cli(["gen",file]);
 assert.equal(publicKey.length,2646);paths.set(id,file);generated.push(publicKey);
 return {...meta,publicKey,signatureProfile:PROFILE};
}
function signComposite({keyId,bytes,context}){signs++;return cli(["sign",paths.get(keyId),context],bytes);}
function verifyComposite({publicKey,bytes,context,signature}){verifies++;return cli(["verify",publicKey,context,signature],bytes)==="VALID";}
function outcome(name,d,allowed,reason){
 check(name+((d.allowed===allowed&&(reason===undefined||d.reasons.includes(reason)))?"":" expected="+JSON.stringify({allowed,reason})+" observed="+JSON.stringify({allowed:d.allowed,outcome:d.outcome,reasons:d.reasons})),d.allowed===allowed&&(reason===undefined||d.reasons.includes(reason)));
 decisions[name]={allowed:d.allowed,outcome:d.outcome,reasons:d.reasons};
}
const getStatus=s=>s.statuses[aid].payload;
const revokedId="grant:historical-revoked";
let active=null;
// ONLY a synthetic trusted Host fixture. A request cannot choose an epoch,
// verifier or floor. This does not implement authentication or persistence
// of the original installed owner's state.
function currentDecision(request,state,context){
 if(digest(state.policy)!==active.policyDigest)return {allowed:false,outcome:"TEST_TRUST_BOUNDARY_DENIED",reasons:["NOT_CURRENT_TRUSTED_POLICY"]};
 if((state.statusFloor[aid]??0)<active.floor)return {allowed:false,outcome:"TEST_TRUST_BOUNDARY_DENIED",reasons:["UNTRUSTED_STATUS_FLOOR"]};
 return active.engine(request,state,context);
}
function select(label,state,engine){
 if(active)assertStatusTransitionHistory(active.status,getStatus(state));
 active={label,policyDigest:digest(state.policy),floor:getStatus(state).sequence,status:clone(getStatus(state)),engine};
}
function request(id,grantId){
 return {id:"request:"+id,actorId:agent,principalId:"person:local",roleId:"role:member",grantId,audience:"host:t3",resource:ws,action:"workspace.read",purpose:"purpose:work",realmId:"realm:personal",operationDigest:digest({operation:"t1.getWorkspace",input:{workspace_id:ws}})};
}
function hybridProof(epoch,r,nonce,t){
 return {now:iso(t),challenge:nonce,timeAssurance:"LOCAL_BEST_EFFORT",
 proof:epoch.engine.signRecord({kind:"PROOF",environment:"TEST",requestDigest:digest(r),challenge:nonce,issuedAt:iso(t),expiresAt:iso(t+60000)},epoch.ids.actor,signComposite)};
}
function hybridEpoch(policy,ids){
 return {policy,ids,engine:createResearchHybridAccess({trustedPolicy:policy,verifyComposite,bindingMode:'PROOF_KEY_ROTATION_ONLY'})};
}
function reissue(old,oldIds,epoch,newIds,t,sequence){
 const oldRoot=old.grants[oldIds.root].payload,oldChild=old.grants[oldIds.child].payload;
 // Explicit new grants made by the independent fixture issuer and delegator.
 // This is not a migration that automatically derives authority from a signature.
 const root={...oldRoot,id:newIds.root,lineageId:newIds.lineage,renewalOf:null,parentGrantId:null,policyVersion:epoch.policy.version,issuedAt:iso(t),notBefore:iso(t),evidenceRefs:["evidence:explicit-test-reissue"]};
 const child={...oldChild,id:newIds.child,lineageId:newIds.lineage,renewalOf:null,parentGrantId:root.id,policyVersion:epoch.policy.version,issuedAt:iso(t),notBefore:iso(t),evidenceRefs:["evidence:explicit-test-delegation"]};
 const status={...getStatus(old),sequence,issuedAt:iso(t),validUntil:iso(t+600000),entries:[
  ...getStatus(old).entries.map(e=>e.grantId===oldIds.root||e.grantId===oldIds.child?{...e,state:"SUPERSEDED",effectiveAt:iso(t),evidenceRef:"evidence:explicit-test-supersession"}:e),
  ...[root.id,child.id].map(grantId=>({grantId,state:"ACTIVE",effectiveAt:iso(t),evidenceRef:"evidence:explicit-test-activation"}))
 ]};
 assertStatusTransitionHistory(getStatus(old),status);
 const seal=(p,k)=>epoch.engine.signRecord(p,k,signComposite);
 return {policy:clone(epoch.policy),grants:{[root.id]:seal(root,epoch.ids.issuer),[child.id]:seal(child,epoch.ids.delegator)},statuses:{[aid]:seal(status,epoch.ids.status)},statusFloor:{[aid]:sequence},tombstones:clone(old.tombstones)};
}
try{
 const fixture=createTemporaryOriginalPersonalAuthority({workspaceId:ws,agentActorId:agent,now,operations:["t1.getWorkspace"]});
 const legacy=fixture.snapshotSignedState(),policy=clone(legacy.policy);policy.schema=POLICY;
 const ids={issuer:"rotation:issuer",status:"rotation:status",delegator:"rotation:delegator",actor:"rotation:actor:1"};
 policy.keys={};
 for(const [role,oldId] of Object.entries({issuer:"key:issuer",status:"key:status",delegator:"key:human-delegator",actor:"key:agent"}))policy.keys[ids[role]]=compositeKey(ids[role],legacy.policy.keys[oldId]);
 policy.authorities[aid].issuerKeys=[ids.issuer];policy.authorities[aid].statusKeys=[ids.status];
 const e1=hybridEpoch(policy,ids);
 const i={root:"grant:personal",child:"grant:delegated-agent"};
 const seal=(p,k,epoch=e1)=>epoch.engine.signRecord(p,k,signComposite);
 const state={policy:clone(policy),grants:{
   [i.root]:seal(legacy.grants[i.root].payload,ids.issuer),
   [i.child]:seal(legacy.grants[i.child].payload,ids.delegator)
 },statuses:{[aid]:seal(getStatus(legacy),ids.status)},statusFloor:clone(legacy.statusFloor),tombstones:clone(legacy.tombstones)};
 const r1=request("rotation-before",i.child),c1=hybridProof(e1,r1,"rotation-initial-challenge",now);
 select("original",state,e1.engine.evaluate);
 outcome("rotation V3 baseline delegated authorization",currentDecision(r1,state,c1),true);
 const durable=canonical({grants:state.grants,statuses:state.statuses}),signedBefore=signs;
 const p2=clone(policy),ids2={...ids,actor:"rotation:actor:2"};
 delete p2.keys[ids.actor];
 p2.keys[ids2.actor]=compositeKey(ids2.actor,policy.keys[ids.actor]);
 const e2=hybridEpoch(p2,ids2),s2={...clone(state),policy:clone(p2)},r2=request("rotation-after",i.child),c2=hybridProof(e2,r2,"rotation-new-challenge",now+1000);
 outcome("new proof policy cannot activate itself",currentDecision(r2,s2,c2),false,"NOT_CURRENT_TRUSTED_POLICY");
 // No extra signatures on grant or status. In an installed original Registry,
 // a key admission also requires its own signed authorization and sequence.
 // That owner is not changed or simulated as authenticated here.
 select("rotated",s2,e2.engine.evaluate);
 outcome("new proof key authorizes unchanged grants and status",currentDecision(r2,s2,c2),true);
 check("all durable grant and status bytes unchanged",canonical({grants:s2.grants,statuses:s2.statuses})===durable);
 check("zero grant/status re-signings for isolated proof key rotation",signs===signedBefore+1);
 outcome("old policy denied at current trusted selection",currentDecision(r1,state,c1),false,"NOT_CURRENT_TRUSTED_POLICY");
 outcome("removed actor key denied under rotated policy",e2.engine.evaluate(r2,s2,{...c2,proof:c1.proof}),false,"UNKNOWN_KEY");
 outcome("old challenge or request cannot use newly signed proof",e2.engine.evaluate(r1,s2,c2),false,"PROOF_BINDING_MISMATCH");
 // Keep the original actor key in a separately trusted policy. New PROOF
 // must still bind exact full policy even when its own public key is unchanged.
 const pBoth=clone(p2);pBoth.keys[ids.actor]=policy.keys[ids.actor];
 const both=hybridEpoch(pBoth,ids2),sBoth={...clone(s2),policy:pBoth};
 outcome("proof bound to prior full policy rejected after other proof key added",both.engine.evaluate(r2,sBoth,c2),false,"SIGNATURE_INVALID");
 outcome("fresh proof after independent key admission retains durable records",both.engine.evaluate(r2,sBoth,hybridProof(both,r2,"both-keys-challenge",now+1000)),true);
 const revoke=clone(p2);revoke.keys[ids2.actor].status="REVOKED";
 const er=hybridEpoch(revoke,ids2);
 outcome("revoked current proof key refused independently of durable binding",er.engine.evaluate(r2,{...clone(s2),policy:revoke},c2),false,"KEY_NOT_ACTIVE");
 const wrongPurpose=clone(p2);wrongPurpose.keys[ids2.actor].uses=["CONFIRMATION"];
 const ew=hybridEpoch(wrongPurpose,ids2);
 outcome("proof key purpose is still enforced",ew.engine.evaluate(r2,{...clone(s2),policy:wrongPurpose},c2),false,"KEY_USAGE_DENIED");
 // Every semantic or non-proof-only key mutation must break the durable signature.
 function semanticChange(name,mutate,reason){
   const p=clone(p2);mutate(p);
   const epoch=hybridEpoch(p,ids2),s={...clone(s2),policy:p};
   outcome(name,epoch.engine.evaluate(r2,s,hybridProof(epoch,r2,"semantic-change-"+name.replace(/[^a-z]/g,"-"),now+1000)),false,reason);
 }
 semanticChange("authority ceiling change requires revalidation",p=>p.authorities[aid].resources.push("another-workspace"),"SIGNATURE_INVALID");
 semanticChange("policy version change requires revalidation",p=>p.version="new-version","SIGNATURE_INVALID");
 semanticChange("prohibition change requires revalidation",p=>p.prohibitions.push({authorityId:aid,action:"workspace.read",resource:ws,purpose:"purpose:work",reason:"new-policy"}),"SIGNATURE_INVALID");
 semanticChange("status assurance change requires revalidation",p=>p.snapshotMaxAgeSeconds+=1,"SIGNATURE_INVALID");
 semanticChange("issuer validity metadata change requires revalidation",p=>p.keys[ids.issuer].expiresAt=iso(now+3600000),"SIGNATURE_INVALID");
 semanticChange("non-proof key admission is not excluded",p=>{p.keys["rotation:new-confirmation"]=compositeKey("rotation:new-confirmation",{...policy.keys[ids.actor],uses:["CONFIRMATION"]});},"SIGNATURE_INVALID");
 semanticChange("proof key referenced by issuer list is not excluded",p=>p.authorities[aid].issuerKeys.push(ids2.actor),"SIGNATURE_INVALID");
 semanticChange("mixed use key is not excluded",p=>p.keys[ids2.actor].uses.push("GRANT"),"SIGNATURE_INVALID");
 const outside={...r2,id:"request:outside",resource:"another-workspace"};
 outcome("actual original Access still refuses out of scope",e2.engine.evaluate(outside,s2,hybridProof(e2,outside,"outside-rotation-challenge",now+1000)),false,"REQUEST_OUTSIDE_GRANT");
 const status=clone(getStatus(s2));status.sequence+=1;status.issuedAt=iso(now+1000);status.entries=status.entries.map(x=>x.grantId===i.root?{...x,state:"REVOKED",effectiveAt:iso(now+1000)}:x);
 const denied={...clone(s2),statuses:{[aid]:seal(status,ids.status,e2)},statusFloor:{[aid]:status.sequence}};
 outcome("signed revocation still blocks unchanged grant chain",e2.engine.evaluate(r2,denied,c2),false,"GRANT_REVOKED");
 const tomb=clone(s2);tomb.tombstones[i.root]=true;
 outcome("original tombstone still denies",e2.engine.evaluate(r2,tomb,c2),false,"GRANT_REVOKED");
 const floor=clone(s2);floor.statusFloor[aid]+=1;
 outcome("original status floor still enforced",e2.engine.evaluate(r2,floor,c2),false,"STATUS_ROLLBACK");
 const v2p={...clone(p2),schema:V2_POLICY},v2=createResearchHybridAccess({trustedPolicy:v2p,verifyComposite}),v2s={...clone(s2),policy:v2p};
 outcome("V2 factory does not interpret V3 records as V2",v2.evaluate(r2,v2s,c2),false,"UNSUPPORTED_ENVELOPE");
 assert.throws(()=>createResearchHybridAccess({trustedPolicy:p2,verifyComposite}),/UNSUPPORTED_POLICY/);
 check("V3 research policy cannot choose V2 default binding",true);
 check("legacy default still rejects research schema",evaluate(r2,s2,c2).allowed===false);
 // Admission must reject caller-provided alternative policy even if projected digest matches.
 outcome("V3 factory still pins whole trusted current policy",e1.engine.evaluate(r2,s2,c2),false,"RESEARCH_TRUSTED_POLICY_MISMATCH");
 check("independent generated keys",generated.length===6&&new Set(generated).size===6);
 console.log("IWXA_PROOF_ROTATION_OBSERVATION "+JSON.stringify({schema:"IWXA_PROOF_ROTATION_WITNESS/1",status:"PASS_SCOPED_PROOF_ONLY_ROTATION",checks,decisions,signs,verifies,compositeKeys:keyCount,durableSignaturesRetained:3,durableReSigningsAtRotation:0,newProofSignaturesAtRotation:1,actualRFCProvider:true,originalEvaluator:true,syntheticTrustedSelection:true,actualPolicyOwner:false,actualRegistryPersistence:false,actualHumanReview:false,productionActivation:false}));
}finally{rmSync(temp,{recursive:true,force:true});}
