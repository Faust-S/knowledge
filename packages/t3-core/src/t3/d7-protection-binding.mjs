// Public D7 candidate: exact plan/binding checks, not cryptographic trust or IAM.
export const HYBRID_D7_PROFILE='IWXA_CONF_AGE_HYBRID_C1';
const ID=/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/,HEX=/^[a-f0-9]{64}$/;
const FORMAT='age-encryption.org/v1';
// Runtime Contract 1.3.0 includes cancel in allowed_modes. It is not an
// executable commit plan in signed D7; it has a separately reviewed verb.
const commitModes=Object.freeze(['full','selective','merge','new-workspace']);
export const isD7CommitMode=mode=>commitModes.includes(mode);
export function isD7PreviewModeList(modes){
  return Array.isArray(modes)&&modes.length>0&&modes.length<=5&&
    Array.from(modes).every(m=>isD7CommitMode(m)||m==='cancel')&&
    new Set(modes).size===modes.length;
}
const ident=x=>typeof x==='string'&&ID.test(x), hex=x=>typeof x==='string'&&HEX.test(x);
export function d7Require(ok,code='T3_D7_PROTECTION_BINDING_INVALID'){
  if(!ok)throw Object.assign(new Error(code),{code,outcome:'DENIED'});
}
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
function pick(x,keys,validate){
  d7Require(object(x)&&keys.every(k=>Object.hasOwn(x,k)&&validate[k](x[k])));
  return Object.freeze(Object.fromEntries(keys.map(k=>[k,x[k]])));
}
export function snapshotNativeBinding(x){
  return pick(x,['recipientId','bindingEpoch','profile','keyVersion','keySha256','policyEpoch','authorityEpoch','providerSha256'],{
    recipientId:ident,bindingEpoch:ident,profile:v=>v===HYBRID_D7_PROFILE,keyVersion:ident,keySha256:hex,policyEpoch:ident,authorityEpoch:ident,providerSha256:hex});
}
export function snapshotSealPlan(x,expected,now=Date.now()){
  const backup=Object.hasOwn(expected??{},'purpose');
  d7Require(backup?expected.purpose==='BACKUP'&&x?.purpose==='BACKUP':!Object.hasOwn(x??{},'purpose')&&!Object.hasOwn(x??{},'backupBindingEpoch'),'T3_D7_PROTECTION_PURPOSE_MISMATCH');
  const p=pick(x,['format','status','profile','planRef','sourceExportRef','sourceRevisionRef','workspaceId','archiveSha256','archiveSize','policyEpoch','authorityEpoch','providerSha256','expiresAt'],{
    format:v=>v===FORMAT,status:v=>v==='READY',profile:v=>v===HYBRID_D7_PROFILE,planRef:ident,sourceExportRef:ident,sourceRevisionRef:ident,workspaceId:ident,archiveSha256:hex,archiveSize:v=>Number.isSafeInteger(v)&&v>0&&v<=32*1024*1024,policyEpoch:ident,authorityEpoch:ident,providerSha256:hex,expiresAt:v=>Number.isSafeInteger(v)&&v>now});
  d7Require(p.workspaceId===expected.workspaceId&&p.archiveSha256===expected.archiveSha256&&p.archiveSize===expected.archiveSize,'T3_D7_PROTECTION_PLAN_MISMATCH');
  d7Require(Array.isArray(x.recipients)&&(backup?x.recipients.length===1&&ident(x.backupBindingEpoch):x.recipients.length>=2&&x.recipients.length<=16));
  const recipients=Array.from(x.recipients,r=>pick(r,['recipientId','keyVersion','keySha256'],{recipientId:ident,keyVersion:ident,keySha256:hex}));
  const ids=recipients.map(r=>r.recipientId);
  d7Require(new Set(ids).size===ids.length&&new Set(recipients.map(r=>r.keySha256)).size===ids.length&&Array.isArray(x.recipientIds)&&x.recipientIds.length===ids.length&&ids.every((v,i)=>v===x.recipientIds[i]));
  return Object.freeze({...p,...(backup?{purpose:'BACKUP',backupBindingEpoch:x.backupBindingEpoch}:{}),recipients:Object.freeze(recipients),recipientIds:Object.freeze(ids)});
}
// Bounded deterministic JSON for approval binding; not a signature canonicalization profile.
export function approvalBytes(value){
  let nodes=0,chars=0;
  function visit(x,depth){
    d7Require(depth<=24&&++nodes<=8192,'T3_D7_APPROVAL_DATA_INVALID');
    let s;
    if(x===null||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x)||typeof x==='string'){
      if(typeof x==='string')d7Require(x.length<=262144,'T3_D7_APPROVAL_DATA_INVALID');
      s=JSON.stringify(x);chars+=s.length;
    }else if(Array.isArray(x)){
      d7Require(x.length<=8192&&Object.keys(x).length===x.length,'T3_D7_APPROVAL_DATA_INVALID');
      const items=[];for(let i=0;i<x.length;i++){d7Require(Object.hasOwn(x,i),'T3_D7_APPROVAL_DATA_INVALID');items.push(visit(x[i],depth+1));}
      s='['+items.join(',')+']';chars+=x.length+2;
    }else{
      d7Require(object(x),'T3_D7_APPROVAL_DATA_INVALID');const keys=Object.keys(x).sort();
      d7Require(keys.length<=8192,'T3_D7_APPROVAL_DATA_INVALID');
      const fields=keys.map(k=>{d7Require(k.length<=256,'T3_D7_APPROVAL_DATA_INVALID');const name=JSON.stringify(k);chars+=name.length+2;return name+':'+visit(x[k],depth+1);});s='{'+fields.join(',')+'}';chars+=2;
    }
    d7Require(chars<=262144,'T3_D7_APPROVAL_DATA_INVALID');return s;
  }
  const bytes=new TextEncoder().encode(visit(value,0));d7Require(bytes.length<=262144,'T3_D7_APPROVAL_DATA_INVALID');return bytes;
}
export async function approvalDigest(value){
  const bytes=approvalBytes(value),digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
}
export function requireApproval(ack,digest){
  d7Require(object(ack)&&ack.status==='CONFIRMED'&&ack.approvalDigest===digest,'T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED');
}
export function sameBinding(a,b){
  try{return JSON.stringify(snapshotNativeBinding(a))===JSON.stringify(snapshotNativeBinding(b));}catch{return false;}
}
// A bounded carrier subset check, derived from the public native age probe.
// NOT authentication: the installed owner still has to verify the whole ciphertext.
const MAGIC='age-encryption.org/v1\n',B64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64(s,n){const unused=s.length*6-n*8;return s.length===Math.ceil(n*8/6)&&[...s].every(c=>B64.includes(c))&&(!unused||(B64.indexOf(s.at(-1))&((1<<unused)-1))===0);}
export function requireHybridCarrier(raw,expectedCount){
  const bad=()=>d7Require(false,'T3_D7_HYBRID_CARRIER_REQUIRED');
  if(!(raw instanceof Uint8Array)||raw.length>33*1024*1024||raw.length<MAGIC.length+32)return bad();
  for(let i=0;i<MAGIC.length;i++)if(raw[i]!==MAGIC.charCodeAt(i))return bad();
  let pos=MAGIC.length,count=0;
  function line(){const start=pos;let s='';while(pos<raw.length&&pos<32768&&pos-start<=2048){const b=raw[pos++];if(b===10)return s;if(b<32||b>126)bad();s+=String.fromCharCode(b);}bad();}
  while(pos<32768){const s=line();if(s.startsWith('--- ')){
    if(!count||!b64(s.slice(4),32)||raw.length-pos<32||(expectedCount!==undefined&&count!==expectedCount))bad();return count;
  }
    const p='-> mlkem768x25519 ';if(!s.startsWith(p)||!b64(s.slice(p.length),1120)||++count>16||!b64(line(),32))bad();
  }bad();
}
