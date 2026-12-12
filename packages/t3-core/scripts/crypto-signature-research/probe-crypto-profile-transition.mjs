// Scope: original Access 0.20, actual RFC10073 provider, synthetic authorized
// transition snapshots. No product router, issuer, new IAM or trusted registry.
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {canonical,digest,signRecord,keyObjectSigner,makeProof,evaluate,verifyRecord,assertRenewal,assertStatusTransitionHistory,createResearchHybridAccess,RESEARCH_HYBRID_POLICY as POLICY,RESEARCH_HYBRID_PROFILE as PROFILE} from "../../src/t3/access/core.mjs";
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
 return {policy,ids,engine:createResearchHybridAccess({trustedPolicy:policy,verifyComposite})};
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
 const legacy=fixture.snapshotSignedState();
 // Real Ed25519 fixture keys replace the temporary issuer fixture's keys;
 // original signed payload structures and authority ceilings are unchanged.
 const legacySigners={};
 for(const [id,key] of Object.entries(legacy.policy.keys)){
  const p=generateKeyPairSync("ed25519");
  key.publicKey=p.publicKey.export({type:"spki",format:"pem"}).toString();
  legacySigners[id]=keyObjectSigner(id,p.privateKey);
 }
 for(const [id,e] of Object.entries(legacy.grants))legacy.grants[id]=signRecord(e.payload,legacySigners[e.keyId]);
 const root1=legacy.grants["grant:personal"].payload;
 legacy.grants[revokedId]=signRecord({...root1,id:revokedId,lineageId:"lineage:historical-revoked"},legacySigners["key:issuer"]);
 legacy.tombstones[revokedId]=true;
 const status1=clone(getStatus(legacy));status1.entries.push({grantId:revokedId,state:"REVOKED",effectiveAt:iso(now-2500),evidenceRef:"evidence:historical-revocation"});
 legacy.statuses[aid]=signRecord(status1,legacySigners["key:status"]);
 const i1={root:"grant:personal",child:"grant:delegated-agent",lineage:"lineage:personal"},r1=request("legacy",i1.child);
 const c1={now:iso(now),challenge:"migration-legacy-challenge",proof:makeProof(r1,"migration-legacy-challenge",now,legacySigners["key:agent"]),timeAssurance:"LOCAL_BEST_EFFORT"};
 select("legacy",legacy,evaluate);
 outcome("legacy current delegated authority permitted",currentDecision(r1,legacy,c1),true);
 const historicalLegacy=canonical({state:legacy,request:r1,context:c1});
 const p2=clone(legacy.policy);p2.schema=POLICY;p2.version="v2";
 const ids2={issuer:"composite:issuer",status:"composite:status",delegator:"composite:delegator",actor:"composite:actor:v2"};
 p2.keys={};
 for(const [role,oldId] of Object.entries({issuer:"key:issuer",status:"key:status",delegator:"key:human-delegator",actor:"key:agent"}))p2.keys[ids2[role]]=compositeKey(ids2[role],legacy.policy.keys[oldId]);
 p2.authorities[aid].issuerKeys=[ids2.issuer];p2.authorities[aid].statusKeys=[ids2.status];
 const e2=hybridEpoch(p2,ids2),i2={root:"grant:hybrid-root-v2",child:"grant:hybrid-child-v2",lineage:"lineage:hybrid-v2"},t2=now+1000;
 const s2=reissue(legacy,i1,e2,i2,t2,2),r2=request("hybrid-v2",i2.child),c2=hybridProof(e2,r2,"migration-hybrid-challenge-v2",t2);
 check("new grant identities and policy version, not relabeled historical grants",s2.grants[i2.root].payload.policyVersion==="v2"&&s2.grants[i2.root].payload.renewalOf===null&&!Object.hasOwn(s2.grants,i1.root));
 check("reissued delegation keeps exact scope and expiry",["resources","actions","purposes","expiresAt","holderId","principalId","remainingDepth"].every(k=>canonical(s2.grants[i2.child].payload[k])===canonical(legacy.grants[i1.child].payload[k])));
 outcome("prepared hybrid snapshot cannot select itself before trusted cutover",currentDecision(r2,s2,c2),false,"NOT_CURRENT_TRUSTED_POLICY");
 // No automatic permission migration, both authorities sign a fresh chain.
 select("hybrid-v2",s2,e2.engine.evaluate);
 outcome("explicitly selected hybrid reissue permits same scoped operation",currentDecision(r2,s2,c2),true);
 outcome("legacy state denied after profile cutover",currentDecision(r1,legacy,c1),false,"NOT_CURRENT_TRUSTED_POLICY");
 outcome("legacy proof rejected by current hybrid evaluator",e2.engine.evaluate(r2,s2,{...c2,proof:c1.proof}),false,"MISSING_FIELD");
 outcome("default original Ed25519 route rejects hybrid snapshot",evaluate(r2,s2,c2),false,"UNSUPPORTED_POLICY");
 check("superseded and revoked entries retained in new signed status",getStatus(s2).entries.some(e=>e.grantId===i1.root&&e.state==="SUPERSEDED")&&getStatus(s2).entries.some(e=>e.grantId===revokedId&&e.state==="REVOKED")&&s2.tombstones[revokedId]===true);
 assert.throws(()=>assertStatusTransitionHistory(getStatus(s2),{...getStatus(s2),entries:getStatus(s2).entries.map(e=>e.grantId===revokedId?{...e,state:"ACTIVE"}:e)}),/STATUS_DELIVERY_TERMINAL_ROLLBACK/);
 check("original status chronology denies resurrection across cutover",true);
 const wrongVersion=clone(s2),g=wrongVersion.grants[i2.root];
 wrongVersion.grants[i2.root]=e2.engine.signRecord({...g.payload,policyVersion:"v1"},g.keyId,signComposite);
 outcome("fresh hybrid signature cannot validate old policy-version grant",e2.engine.evaluate(r2,wrongVersion,c2),false,"POLICY_REVALIDATION_REQUIRED");
 assert.throws(()=>assertRenewal({...s2.grants[i2.root].payload,lineageId:root1.lineageId,renewalOf:root1.id},root1),/RENEWAL_BINDING_CHANGED/);
 check("ordinary original renewal cannot silently bridge policy versions",true);
 const outside={...r2,id:"request:outside-v2",resource:"another-workspace"};
 outcome("reissue does not enlarge original workspace scope",currentDecision(outside,s2,hybridProof(e2,outside,"migration-outside-challenge",t2)),false,"REQUEST_OUTSIDE_GRANT");
 check("historical legacy bytes unchanged and original signature still verifies at captured context",canonical({state:legacy,request:r1,context:c1})===historicalLegacy&&verifyRecord(legacy.grants[i1.root],legacy.policy,now,"GRANT").subjectId==="issuer:local");
 // Historical evaluation is explicitly NOT current authorization or proof of
 // signing time. Captured policy and time are supplied by this test fixture.
 outcome("isolated legacy historical tuple still evaluates at captured time",evaluate(r1,legacy,c1),true);
 const historicalHybrid=canonical({state:s2,request:r2,context:c2});
 // Rotate just the actor key, preserving issuer/status/delegator keys.
 // Same policy version here is an isolated diagnostic, NOT a valid update.
 const actor3="composite:actor:v3",pDiagnostic=clone(p2);
 delete pDiagnostic.keys[ids2.actor];
 pDiagnostic.keys[actor3]=compositeKey(actor3,p2.keys[ids2.actor]);
 const ids3={...ids2,actor:actor3},diagnostic=hybridEpoch(pDiagnostic,ids3);
 const diagState={...clone(s2),policy:clone(pDiagnostic)};
 outcome("changing only actor key invalidates unchanged issuer grant signature under full-policy binding",
   diagnostic.engine.evaluate(r2,diagState,hybridProof(diagnostic,r2,"diagnostic-actor-change-challenge",t2)),false,"SIGNATURE_INVALID");
 check("diagnostic issuer and status keys are byte-identical",pDiagnostic.keys[ids2.issuer].publicKey===p2.keys[ids2.issuer].publicKey&&pDiagnostic.keys[ids2.status].publicKey===p2.keys[ids2.status].publicKey);
 // Actual third explicitly prepared policy revision, fresh authority records.
 const p3={...pDiagnostic,version:"v3"},e3=hybridEpoch(p3,ids3),i3={root:"grant:hybrid-root-v3",child:"grant:hybrid-child-v3",lineage:"lineage:hybrid-v3"},t3=now+2000;
 const s3=reissue(s2,i2,e3,i3,t3,3),r3=request("hybrid-v3",i3.child),c3=hybridProof(e3,r3,"migration-hybrid-challenge-v3",t3);
 outcome("prepared key rotation cannot select itself before trusted cutover",currentDecision(r3,s3,c3),false,"NOT_CURRENT_TRUSTED_POLICY");
 select("hybrid-v3",s3,e3.engine.evaluate);
 outcome("new actor key and reissued chain permit operation after rotation",currentDecision(r3,s3,c3),true);
 outcome("old hybrid policy denied by current trusted selection",currentDecision(r2,s2,c2),false,"NOT_CURRENT_TRUSTED_POLICY");
 outcome("old hybrid actor key rejected in current policy",e3.engine.evaluate(r3,s3,{...c3,proof:hybridProof(e2,r3,"migration-hybrid-challenge-v3",t3).proof}),false,"UNKNOWN_KEY");
 outcome("legacy policy still denied after hybrid rotation",currentDecision(r1,legacy,c1),false,"NOT_CURRENT_TRUSTED_POLICY");
 check("all historical supersessions and tombstone retained",getStatus(s3).entries.filter(e=>e.state==="SUPERSEDED").length===4&&getStatus(s3).entries.some(e=>e.grantId===revokedId&&e.state==="REVOKED")&&s3.tombstones[revokedId]===true);
 const stale=clone(s3);stale.statuses[aid]=e3.engine.signRecord({...getStatus(s3),sequence:2},ids3.status,signComposite);
 outcome("valid current signature below original status floor denied",currentDecision(r3,stale,c3),false,"STATUS_ROLLBACK");
 stale.statusFloor[aid]=2;
 outcome("fixture rejects caller-supplied lower status floor independently",currentDecision(r3,stale,c3),false,"UNTRUSTED_STATUS_FLOOR");
 outcome("limitation: isolated evaluator accepts lowered self-reported floor absent trusted boundary",e3.engine.evaluate(r3,stale,c3),true);
 check("archived hybrid state and signatures byte-for-byte unchanged",canonical({state:s2,request:r2,context:c2})===historicalHybrid);
 outcome("limitation: old pinned factory still evaluates old historical tuple",e2.engine.evaluate(r2,s2,c2),true);
 check("historical archive never replaces current policy",active.label==="hybrid-v3"&&active.policyDigest===digest(p3)&&active.floor===3);
 check("five independently generated composite public keys",generated.length===5&&new Set(generated).size===5);
 console.log("IWXA_CRYPTO_TRANSITION_OBSERVATION "+JSON.stringify({schema:"IWXA_CRYPTO_TRANSITION_WITNESS/1",status:"PASS_SCOPED_EXPLICIT_REISSUE_TRANSITION",checks,decisions,signs,verifies,compositeKeys:keyCount,policyVersions:["v1","v2","v3"],statusSequences:[1,2,3],actualRFCProvider:true,originalEvaluator:true,originalStatusChronology:true,syntheticAuthority:true,syntheticTrustedSelection:true,actualPolicyOwner:false,actualHumanReview:false,actualPersistence:false,productionActivation:false,observedLimits:["FULL_POLICY_DIGEST_REQUIRES_REISSUE","PINNED_OLD_FACTORY_NOT_SELF_REVOKING","TRUSTED_STATUS_FLOOR_REQUIRED"]}));
}finally{rmSync(temp,{recursive:true,force:true});}
