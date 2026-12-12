// Qualification of opt-in TEST-only successor in the original core.
// All candidate records have ONE RFC10073 composite signature. No legacy
// proof, signature conversion or alternate authority evaluator is used.
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {canonical,digest,makeProof,keyObjectSigner,evaluate,createResearchHybridAccess,RESEARCH_HYBRID_POLICY as POLICY,RESEARCH_HYBRID_PROFILE as PROFILE,RESEARCH_HYBRID_ENVELOPE as ENVELOPE} from "../../src/t3/access/core.mjs";
import {createTemporaryOriginalPersonalAuthority} from "../../tests/support/t3-original-personal-authority.mjs";

const now=Date.now(),iso=t=>new Date(t).toISOString(),ws="crypto-successor-workspace",agent="agent:research-successor";
const temp=mkdtempSync(join(tmpdir(),"iwxa-composite-successor-"));
const checks=[],decisions={};let verificationCalls=0,signCalls=0;
function check(name,ok){assert.ok(ok,name);checks.push(name);console.log("PASS "+name);}
function call(args,bytes){
 const r=spawnSync("java",["-cp",process.env.IWXA_COMPOSITE_CLASSPATH,"AccessCompositeProbe",...args],{input:bytes,encoding:"utf8",timeout:15000,maxBuffer:32768});
 assert.ok(!r.error&&r.status===0,"actual provider operation failed: "+args[0]);
 return r.stdout.trim();
}
function verifyComposite({publicKey,bytes,context,signature}){
 verificationCalls++;const r=call(["verify",publicKey,context,signature],bytes);
 assert.ok(r==="VALID"||r==="INVALID");return r==="VALID";
}
const clone=structuredClone;
const flip=(env,index)=>{const b=Buffer.from(env.signature,"base64url");b[index]^=1;return {...env,signature:b.toString("base64url")};};
try{
 const fixture=createTemporaryOriginalPersonalAuthority({workspaceId:ws,agentActorId:agent,now,operations:["t1.getWorkspace"]});
 const legacy=fixture.snapshotSignedState(),oldActor=generateKeyPairSync("ed25519");
 legacy.policy.keys["key:agent"].publicKey=oldActor.publicKey.export({type:"spki",format:"pem"}).toString();
 const request={id:"request:successor",actorId:agent,principalId:"person:local",roleId:"role:member",grantId:"grant:delegated-agent",audience:"host:t3",resource:ws,action:"workspace.read",purpose:"purpose:work",realmId:"realm:personal",operationDigest:digest({operation:"t1.getWorkspace",input:{workspace_id:ws}})};
 const challenge="original-broker-challenge-020";
 const oldContext={now:iso(now),challenge,proof:makeProof(request,challenge,now,keyObjectSigner("key:agent",oldActor.privateKey)),timeAssurance:"LOCAL_BEST_EFFORT"};
 check("unchanged default Ed25519 authorization permits original delegated fixture",evaluate(request,legacy,oldContext).allowed);
 const policy=clone(legacy.policy);policy.schema=POLICY;
 policy.keys={};const ids={},paths=new Map();
 const addKey=(oldId,key)=>{
   const id="research:"+oldId;ids[oldId]=id;
   const file=join(temp,oldId.replace(/[^a-z0-9-]/g,"_")+".pkcs8"),publicKey=call(["gen",file]);
   paths.set(id,file);policy.keys[id]={...key,publicKey,signatureProfile:PROFILE};
 };
 for(const [id,key] of Object.entries(legacy.policy.keys))addKey(id,key);
 addKey("key:confirm",{...legacy.policy.keys["key:agent"],subjectId:"person:local",uses:["CONFIRMATION"]});
 const a=policy.authorities["authority:personal"];a.issuerKeys=a.issuerKeys.map(id=>ids[id]);a.statusKeys=a.statusKeys.map(id=>ids[id]);a.resources.push("other-workspace");
 policy.confirmations=[{authorityId:"authority:personal",action:"workspace.read",resource:ws,principals:["person:local"],minimum:1}];
 const access=createResearchHybridAccess({trustedPolicy:policy,verifyComposite});
 const signComposite=({keyId,bytes,context})=>{signCalls++;return call(["sign",paths.get(keyId),context],bytes);};
 const seal=(payload,keyId)=>access.signRecord(payload,keyId,signComposite);
 const migrate=record=>seal(record.payload,ids[record.keyId]);
 const state={...clone(legacy),policy:clone(policy),
   grants:Object.fromEntries(Object.entries(legacy.grants).map(([id,e])=>[id,migrate(e)])),
   statuses:Object.fromEntries(Object.entries(legacy.statuses).map(([id,e])=>[id,migrate(e)]))};
 const proofFor=(r,kind="PROOF",keyId=ids["key:agent"],nonce=challenge,t=now)=>seal({kind,environment:"TEST",requestDigest:digest(r),challenge:nonce,issuedAt:iso(t),expiresAt:iso(t+60000)},keyId);
 const ctxFor=r=>({now:iso(now),challenge,proof:proofFor(r),confirmations:[proofFor(r,"CONFIRMATION",ids["key:confirm"])],timeAssurance:"LOCAL_BEST_EFFORT"});
 const ctx=ctxFor(request);
 const allRecords=[...Object.values(state.grants),...Object.values(state.statuses),ctx.proof,...ctx.confirmations];
 check("five independent composite keys",Object.keys(policy.keys).length===5&&new Set(Object.values(policy.keys).map(k=>k.publicKey)).size===5);
 check("all five original-purpose records have exactly one composite signature",allRecords.length===5&&allRecords.every(e=>e.schema===ENVELOPE&&e.profile===PROFILE&&Object.keys(e).sort().join(",")==="keyId,payload,profile,schema,signature"&&Buffer.from(e.signature,"base64url").length===3373));
 function decision(name,r,s,c,allowed,reason,engine=access){
   const d=engine.evaluate(r,s,c);
   check(name,d.allowed===allowed&&d.researchOnly===true&&d.schema==="IWXA_T3_RESEARCH_HYBRID_DECISION/1"&&d.productionActivation===false&&(reason===undefined||d.reasons.includes(reason)));
   decisions[name]={allowed:d.allowed,outcome:d.outcome,reasons:d.reasons};
 }
 decision("composite-only delegated authority and confirmation permitted",request,state,ctx,true);
 check("normal evaluator rejects research policy",!evaluate(request,state,ctx).allowed);
 decision("hybrid route rejects legacy policy and records",request,legacy,oldContext,false,"RESEARCH_TRUSTED_POLICY_MISMATCH");
 const mutate=(fn)=>{const s=clone(state);fn(s);return s;};
 let before=verificationCalls;
 decision("untrusted policy substitution denied before provider",request,mutate(s=>s.policy.version="attacker"),ctx,false,"RESEARCH_TRUSTED_POLICY_MISMATCH");
 check("untrusted policy makes zero provider calls",verificationCalls===before);
 decision("missing required confirmation denied",request,state,{...ctx,confirmations:[]},false,"DISTINCT_PRINCIPAL_CONFIRMATION_REQUIRED");
 decision("ordinary proof cannot be confirmation",request,state,{...ctx,confirmations:[ctx.proof]},false,"KEY_USAGE_DENIED");
 decision("foreign challenge denied",request,state,{...ctx,challenge:"new-broker-challenge-020"},false,"PROOF_BINDING_MISMATCH");
 decision("expired proof denied",request,state,{...ctx,now:iso(now+60001)},false,"PROOF_EXPIRED");
 decision("altered ML-DSA component denied",request,state,{...ctx,proof:flip(ctx.proof,0)},false,"SIGNATURE_INVALID");
 decision("altered Ed25519 component denied",request,state,{...ctx,proof:flip(ctx.proof,3309)},false,"SIGNATURE_INVALID");
 decision("truncated signature denied",request,state,{...ctx,proof:{...ctx.proof,signature:ctx.proof.signature.slice(0,-1)}},false,"INVALID_SIGNATURE_ENCODING");
 decision("legacy actor signature cannot replace composite",request,state,{...ctx,proof:{...ctx.proof,signature:oldContext.proof.signature}},false,"INVALID_SIGNATURE_ENCODING");
 decision("unknown envelope profile denied",request,state,{...ctx,proof:{...ctx.proof,profile:"legacy"}},false,"RESEARCH_PROFILE_MISMATCH");
 decision("wrong trusted key usage denied",request,state,{...ctx,proof:{...ctx.proof,keyId:ids["key:status"]}},false,"KEY_USAGE_DENIED");
 decision("tampered parent grant denied",request,mutate(s=>s.grants["grant:personal"]=flip(s.grants["grant:personal"],0)),ctx,false,"SIGNATURE_INVALID");
 decision("tampered delegated grant denied",request,mutate(s=>s.grants["grant:delegated-agent"]=flip(s.grants["grant:delegated-agent"],3309)),ctx,false,"SIGNATURE_INVALID");
 decision("tampered status denied",request,mutate(s=>s.statuses["authority:personal"]=flip(s.statuses["authority:personal"],0)),ctx,false,"SIGNATURE_INVALID");
 decision("tampered confirmation denied",request,state,{...ctx,confirmations:[flip(ctx.confirmations[0],3309)]},false,"SIGNATURE_INVALID");
 const outside={...request,id:"request:outside",resource:"other-workspace"};
 decision("valid signature outside grant denied",outside,state,ctxFor(outside),false,"REQUEST_OUTSIDE_GRANT");
 decision("valid signed expanded delegation denied",request,mutate(s=>{const e=s.grants["grant:delegated-agent"];s.grants[e.payload.id]=seal({...e.payload,resources:[ws,"other-workspace"]},e.keyId);}),ctx,false,"DELEGATION_EXPANDS_RIGHTS");
 decision("valid status below original floor denied",request,mutate(s=>s.statusFloor["authority:personal"]=2),ctx,false,"STATUS_ROLLBACK");
 decision("tombstone overrides valid composite signature",request,mutate(s=>s.tombstones["grant:personal"]=true),ctx,false,"GRANT_REVOKED");
 fixture.revoke();const revoked=fixture.snapshotSignedState();
 decision("valid composite revocation denies delegated access",request,mutate(s=>s.statuses["authority:personal"]=migrate(revoked.statuses["authority:personal"])),ctx,false,"GRANT_REVOKED");
 const renewed=mutate(s=>{
   const root=s.grants["grant:personal"],child=s.grants["grant:delegated-agent"];
   const next={...root.payload,id:"grant:renewed",renewalOf:root.payload.id,issuedAt:iso(now-25000),notBefore:iso(now-20000)};
   s.grants[next.id]=seal(next,root.keyId);
   s.grants[child.payload.id]=seal({...child.payload,parentGrantId:next.id},child.keyId);
   const old=s.statuses["authority:personal"];
   s.statuses["authority:personal"]=seal({...old.payload,entries:[...old.payload.entries.map(e=>e.grantId===root.payload.id?{...e,state:"SUPERSEDED"}:e),{grantId:next.id,state:"ACTIVE",effectiveAt:iso(now-3000),evidenceRef:"evidence:renewal"}]},old.keyId);
 });
 decision("composite renewal ancestry and delegation accepted",request,renewed,ctx,true);
 const badRenewal=clone(renewed);badRenewal.grants["grant:personal"]=flip(badRenewal.grants["grant:personal"],0);
 decision("tampered renewal predecessor denied",request,badRenewal,ctx,false,"SIGNATURE_INVALID");
 const unavailable=createResearchHybridAccess({trustedPolicy:policy,verifyComposite:()=>{throw Error("provider unavailable");}});
 decision("provider failure denies without fallback",request,state,ctx,false,undefined,unavailable);
 const asyncFalse=createResearchHybridAccess({trustedPolicy:policy,verifyComposite:()=>Promise.resolve(true)});
 decision("asynchronous provider result not treated as verified",request,state,ctx,false,"SIGNATURE_INVALID",asyncFalse);
 assert.throws(()=>createResearchHybridAccess({trustedPolicy:policy}),/RESEARCH_COMPOSITE_PROVIDER_REQUIRED/);check("missing trusted provider denied",true);
 assert.throws(()=>createResearchHybridAccess({trustedPolicy:{...policy,environment:"PRODUCTION"},verifyComposite}),/UNSUPPORTED_POLICY/);check("production policy prohibited",true);
 const dup=clone(policy);dup.keys[ids["key:confirm"]].publicKey=dup.keys[ids["key:agent"]].publicKey;
 assert.throws(()=>createResearchHybridAccess({trustedPolicy:dup,verifyComposite}),/RESEARCH_COMPOSITE_KEY_REUSED/);check("same composite public key across distinct IDs prohibited",true);
 check("default legacy authorization remains unchanged after research evaluations",evaluate(request,legacy,oldContext).allowed);
 console.log("IWXA_COMPOSITE_SUCCESSOR_OBSERVATION "+JSON.stringify({schema:"IWXA_COMPOSITE_SUCCESSOR_WITNESS/1",status:"PASS_SCOPED_TEST_ONLY_ORIGINAL_ACCESS_COMPOSITE",checks,decisions,verificationCalls,signCalls,independentCompositeKeys:5,actualRFCProvider:true,originalEvaluatorShared:true,legacySignatureRequired:false,syntheticAuthority:true,actualHumanReview:false,actualNativeOwner:false,actualCapabilityVerifier:false,productionActivation:false}));
}finally{rmSync(temp,{recursive:true,force:true});}
