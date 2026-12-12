// Research witness only: detached candidate signatures over original Access
// records, plus unchanged original legacy evaluation. This is not a new
// Access verifier/issuer, product protocol, normative profile or admission API.
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync} from "node:crypto";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {canonical,digest,makeProof,keyObjectSigner,evaluate,ENVELOPE} from "../../src/t3/access/core.mjs";
import {createTemporaryOriginalPersonalAuthority} from "../../tests/support/t3-original-personal-authority.mjs";

const PROFILE="IWXA_SIG_HYBRID_C1",DOMAIN="IWXA-T3-ACCESS-RESEARCH-SIGNED-V1\0";
const kinds=["GRANT","STATUS","PROOF"],legacyIds={GRANT:"key:issuer",STATUS:"key:status",PROOF:"key:actor"};
const now=Date.now(),iso=t=>new Date(t).toISOString(),ws="crypto-research-workspace";
const temp=mkdtempSync(join(tmpdir(),"iwxa-composite-access-"));
const sha=b=>createHash("sha256").update(b).digest("hex");
const checks=[],decisions={},sizes={};
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log("PASS "+name);};
const exact=(x,ks)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
function validB64(x,n){
  if(typeof x!=="string"||x.length!==Math.ceil(n*8/6)||!/^[A-Za-z0-9_-]+$/.test(x))return false;
  const b=Buffer.from(x,"base64url");return b.length===n&&b.toString("base64url")===x;
}
function call(args,input){
  assert.ok(process.env.IWXA_COMPOSITE_CLASSPATH);
  const r=spawnSync("java",["-cp",process.env.IWXA_COMPOSITE_CLASSPATH,"AccessCompositeProbe",...args],{
    input,encoding:"utf8",timeout:15000,maxBuffer:32768
  });
  // Do not expose inputs, fixture private keys or provider stderr in public logs.
  assert.ok(!r.error&&r.status===0,"actual RFC provider operation failed: "+args[0]);
  return r.stdout.trim();
}
const context=kind=>"IWXA-T3-ACCESS-RESEARCH/1:"+kind;
function message(record,policy,b,kind){
  // Reuse ORIGINAL canonicalization and exact record payload, not a replacement
  // object schema or the T2 CapabilityGrant message construction.
  return Buffer.from(DOMAIN+canonical({
    schema:"IWXA_CRYPTO_ACCESS_RESEARCH_BINDING/1",profile:PROFILE,
    purpose:kind,keyId:b.id,keySha256:sha(Buffer.from(b.publicKey,"base64url")),
    subjectId:b.subjectId,policyDigest:digest(policy),
    source:{schema:record.schema,keyId:record.keyId,payload:record.payload}
  }));
}
function match(record,policy,b,kind){
  return record?.schema===ENVELOPE&&record.payload?.kind===kind&&record.payload.environment==="TEST"&&
    b?.profile===PROFILE&&b.kind===kind&&record.keyId===legacyIds[kind]&&record.keyId===b.legacyId&&
    policy.keys?.[b.legacyId]?.subjectId===b.subjectId&&policy.keys[b.legacyId].uses.includes(kind)&&
    validB64(b.publicKey,1984);
}
function sign(record,policy,b,kind){
  assert.ok(match(record,policy,b,kind));
  const bytes=message(record,policy,b,kind);
  const signature=call(["sign",b.path,context(kind)],bytes);
  assert.ok(validB64(signature,3373));
  sizes[kind]={canonicalInputBytes:bytes.length,signatureBytes:3373,signatureBase64urlChars:signature.length};
  return {profile:PROFILE,keyId:b.id,signature};
}
function verify(record,policy,b,kind,e){
  if(!match(record,policy,b,kind)||!exact(e,["profile","keyId","signature"])||
     e.profile!==PROFILE||e.keyId!==b.id||!validB64(e.signature,3373))return false;
  const r=call(["verify",b.publicKey,context(kind),e.signature],message(record,policy,b,kind));
  assert.ok(r==="VALID"||r==="INVALID");
  return r==="VALID";
}
function records(state,ctx){return {GRANT:state.grants["grant:personal"],STATUS:state.statuses["authority:personal"],PROOF:ctx.proof};}
function evidence(state,ctx,bindings){
  const rs=records(state,ctx);
  return Object.fromEntries(kinds.map(k=>[k,sign(rs[k],state.policy,bindings[k],k)]));
}
function allValid(state,ctx,bindings,proofs){
  if(!exact(proofs,kinds))return false;
  const rs=records(state,ctx);
  return kinds.every(k=>verify(rs[k],state.policy,bindings[k],k,proofs[k]));
}
let evaluations=0;
function combined(request,state,ctx,bindings,proofs){
  if(!allValid(state,ctx,bindings,proofs))return {allowed:false,outcome:"RESEARCH_CRYPTO_DENIED",reasons:["CANDIDATE_SIGNATURE_INVALID"]};
  evaluations++;
  return evaluate(request,state,ctx);
}
const flip=(e,index)=>{const b=Buffer.from(e.signature,"base64url");b[index]^=1;return {...e,signature:b.toString("base64url")};};
function expectDecision(name,request,state,ctx,bindings,proofs,allowed,reason){
  const before=evaluations,d=combined(request,state,ctx,bindings,proofs);
  check(name,d.allowed===allowed&&(reason===undefined||d.reasons.includes(reason))&&evaluations===before+1);
  decisions[name]={allowed:d.allowed,outcome:d.outcome,reasons:d.reasons};
}
try{
  // Actual original fixture issuer and status records. An ephemeral test actor
  // key is substituted in the isolated test policy so makeProof can expose its
  // real signed record to this witness. No installed owner is involved.
  const authority=createTemporaryOriginalPersonalAuthority({workspaceId:ws,now,operations:["t1.getWorkspace"]});
  const actor=generateKeyPairSync("ed25519");
  const actorSigner=keyObjectSigner("key:actor",actor.privateKey);
  const readState=()=>{
    const state=authority.snapshotSignedState();
    state.policy.keys["key:actor"].publicKey=actor.publicKey.export({type:"spki",format:"pem"}).toString();
    return state;
  };
  const state=readState();
  const request={id:"request:crypto-019",actorId:"person:local",principalId:"person:local",
    roleId:"role:member",grantId:"grant:personal",audience:"host:t3",resource:ws,
    action:"workspace.read",purpose:"purpose:work",realmId:"realm:personal",
    operationDigest:digest({operation:"t1.getWorkspace",input:{workspace_id:ws}})};
  const challenge="synthetic-challenge-for-crypto-019";
  const proofFor=(r=request)=>makeProof(r,challenge,now,actorSigner);
  const ctx={now:iso(now),challenge,proof:proofFor(),timeAssurance:"LOCAL_BEST_EFFORT"};
  const base=evaluate(request,state,ctx);
  check("unchanged original legacy evaluator permits legitimate fixture",base.allowed===true);
  const rs=records(state,ctx);
  check("actual original GRANT STATUS PROOF have legacy signatures",kinds.every(k=>validB64(rs[k].signature,64)));
  const bindings=Object.fromEntries(kinds.map(k=>{
    const legacyId=legacyIds[k],path=join(temp,k+".pkcs8");
    const publicKey=call(["gen",path]);
    assert.ok(validB64(publicKey,1984));
    return [k,Object.freeze({profile:PROFILE,kind:k,id:"research:composite:"+k.toLowerCase(),
      legacyId,subjectId:state.policy.keys[legacyId].subjectId,publicKey,path})];
  }));
  check("three independent composite keys separate from legacy ids",new Set(kinds.map(k=>bindings[k].publicKey)).size===3&&kinds.every(k=>bindings[k].id!==legacyIds[k]));
  const proofs=evidence(state,ctx,bindings);
  for(const k of kinds)check("actual RFC signature verifies original canonical "+k,verify(rs[k],state.policy,bindings[k],k,proofs[k]));
  expectDecision("candidate signatures and original authorization both pass",request,state,ctx,bindings,proofs,true);
  const reordered={...rs.GRANT,payload:Object.fromEntries(Object.entries(rs.GRANT.payload).reverse())};
  check("original canonicalization makes property order irrelevant",verify(reordered,state.policy,bindings.GRANT,"GRANT",proofs.GRANT));
  const mutations={GRANT:{...rs.GRANT,payload:{...rs.GRANT.payload,resources:["other-workspace"]}},
    STATUS:{...rs.STATUS,payload:{...rs.STATUS.payload,entries:rs.STATUS.payload.entries.map(e=>({...e,state:"REVOKED"}))}},
    PROOF:{...rs.PROOF,payload:{...rs.PROOF.payload,challenge:"different-challenge-019"}}};
  for(const k of kinds)check("altered original "+k+" rejected",!verify(mutations[k],state.policy,bindings[k],k,proofs[k]));
  check("profile downgrade rejected",!verify(rs.GRANT,state.policy,bindings.GRANT,"GRANT",{...proofs.GRANT,profile:"IWXA_CAP_ED25519_V1"}));
  check("legacy signature cannot replace candidate signature",!verify(rs.GRANT,state.policy,bindings.GRANT,"GRANT",{...proofs.GRANT,signature:rs.GRANT.signature}));
  check("unknown candidate key id rejected",!verify(rs.GRANT,state.policy,bindings.GRANT,"GRANT",{...proofs.GRANT,keyId:"foreign:key"}));
  check("foreign composite public key rejected",!verify(rs.GRANT,state.policy,{...bindings.GRANT,publicKey:bindings.STATUS.publicKey},"GRANT",proofs.GRANT));
  check("changed trusted policy digest rejected",!verify(rs.GRANT,{...state.policy,version:"v2"},bindings.GRANT,"GRANT",proofs.GRANT));
  check("wrong signed application context rejected",call(["verify",bindings.GRANT.publicKey,context("STATUS"),proofs.GRANT.signature],message(rs.GRANT,state.policy,bindings.GRANT,"GRANT"))==="INVALID");
  check("ML-DSA component alteration rejected on original GRANT",!verify(rs.GRANT,state.policy,bindings.GRANT,"GRANT",flip(proofs.GRANT,0)));
  check("Ed25519 component alteration rejected on original GRANT",!verify(rs.GRANT,state.policy,bindings.GRANT,"GRANT",flip(proofs.GRANT,3309)));
  check("truncated candidate signature rejected",!verify(rs.GRANT,state.policy,bindings.GRANT,"GRANT",{...proofs.GRANT,signature:proofs.GRANT.signature.slice(0,-1)}));
  const n=evaluations;
  check("missing candidate STATUS cannot fall back to legacy authorization",combined(request,state,ctx,bindings,{GRANT:proofs.GRANT,PROOF:proofs.PROOF}).outcome==="RESEARCH_CRYPTO_DENIED"&&evaluations===n);
  const badLegacy=structuredClone(state);
  badLegacy.grants["grant:personal"].signature=proofs.GRANT.signature;
  check("original legacy verifier does not silently adopt candidate signature",evaluate(request,badLegacy,ctx).allowed===false);
  const outside={...request,id:"request:outside",resource:"other-workspace"};
  const outsideCtx={...ctx,proof:proofFor(outside)};
  expectDecision("authentic actor proof does not enlarge workspace grant",outside,state,outsideCtx,bindings,evidence(state,outsideCtx,bindings),false,"REQUEST_OUTSIDE_GRANT");
  expectDecision("valid composite proof cannot satisfy fresh different challenge",request,state,{...ctx,challenge:"new-broker-challenge-019"},bindings,proofs,false,"PROOF_BINDING_MISMATCH");
  expectDecision("valid composite proof cannot extend expiry",request,state,{...ctx,now:iso(now+60001)},bindings,proofs,false,"PROOF_EXPIRED");
  const rollback=structuredClone(state);rollback.statusFloor["authority:personal"]=2;
  expectDecision("valid historical STATUS cannot bypass original status floor",request,rollback,ctx,bindings,proofs,false,"STATUS_ROLLBACK");
  const tombstone=structuredClone(state);tombstone.tombstones["grant:personal"]=true;
  expectDecision("valid signatures cannot erase original tombstone",request,tombstone,ctx,bindings,proofs,false,"GRANT_REVOKED");
  authority.revoke();const revoked=readState();
  expectDecision("correctly signed revocation prevents access",request,revoked,ctx,bindings,evidence(revoked,ctx,bindings),false,"GRANT_REVOKED");
  const needsHuman=structuredClone(state);
  needsHuman.policy.confirmations=[{authorityId:"authority:personal",action:request.action,resource:ws,principals:["person:local"],minimum:1}];
  expectDecision("valid signatures cannot substitute missing human confirmation",request,needsHuman,ctx,bindings,evidence(needsHuman,ctx,bindings),false,"DISTINCT_PRINCIPAL_CONFIRMATION_REQUIRED");
  const changed=structuredClone(state);
  changed.grants["grant:personal"].payload.evidenceRefs=["evidence:changed"];
  expectDecision("new candidate signature does not bypass original legacy integrity",request,changed,ctx,bindings,evidence(changed,ctx,bindings),false,"SIGNATURE_INVALID");
  console.log("IWXA_ACCESS_COMPOSITE_OBSERVATION "+JSON.stringify({
    schema:"IWXA_ACCESS_COMPOSITE_RESEARCH_WITNESS/1",status:"PASS_SCOPED_ORIGINAL_ACCESS_AND_CANDIDATE_SIGNATURE",
    provider:"BouncyCastle 1.87",profile:PROFILE,checks,decisions,sizes,evaluations,
    actualOriginalEvaluator:true,actualCompositeProvider:true,syntheticAuthority:true,actualHumanReview:false,
    productionSignatureProfileChanged:false,actualSuccessorEvaluator:false,actualCapabilityVerifier:false,productionActivation:false
  }));
}finally{rmSync(temp,{recursive:true,force:true});}
