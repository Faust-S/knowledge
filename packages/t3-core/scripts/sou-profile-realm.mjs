const pin='b9b3f706f48a94c1c43cf107745f94b03e83cb0a6c3d0bd54c093fcc7000cebc';
const enc=s=>new TextEncoder().encode(s);
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc(s))),v=>v.toString(16).padStart(2,'0')).join('');
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?
 '['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const check=v=>{if(!v)throw Error('SOU_PROFILE_DENIED')};
let consumed=false;
export async function applyPrivate({intent:i,before,request:r,pem,proof},session,current,Store,change){
 const {schema,keyId,payload:p,signature}=proof;
 const valid=()=>current()&&Date.now()>=i.issued&&Date.now()<i.until&&Date.now()<Date.parse(p.expiresAt);
 check(!consumed&&valid()&&session&&i.session===session&&i.schema==='IWXA_SOU_PROFILE/1'&&
   i.organization==='iwxa'&&i.workspace==='iwxa-sou-test'&&i.service==='iwxa.admin-center.workspace'&&
   i.from==='generic'&&i.to==='organization'&&Number.isSafeInteger(i.issued)&&i.until===i.issued+600000&&
   i.backup===await hash(canonical(before))&&before.workspace_id===i.workspace&&before.profile===i.from&&
   schema==='IWXA_T3_ACCESS_SIGNED/1'&&p.kind==='PROOF'&&p.environment==='PRODUCTION'&&
   Date.parse(p.issuedAt)===i.issued&&Date.parse(p.expiresAt)===i.issued+60000&&
   r.principalId==='iwxa'&&r.action==='grant.issue'&&r.purpose==='access-administration'&&
   r.id.startsWith('sou-profile:')&&r.operationDigest===await hash(canonical(i))&&
   p.requestDigest===await hash(canonical(r))&&await hash(pem)===pin);
 const key=await crypto.subtle.importKey('spki',bytes(pem.replace(/-----[^-]+-----|\s/g,'')),'Ed25519',false,['verify']);
 check(await crypto.subtle.verify('Ed25519',key,bytes(signature),
   enc('IWXA-T3-ACCESS-SIGNED-V1\0'+canonical({schema,keyId,payload:p}))));
 check((await indexedDB.databases()).some(d=>d.name==='iwxa-local'&&d.version===8));
 check(!consumed&&valid());consumed=true;
 const store=await Store.connect();
 try{return await change({store,current:s=>s===session&&valid(),authorize:async x=>{
   check(valid()&&x.action==='apply'&&x.target===i.to&&canonical(x.before)===canonical(before));
   return {active:true,approved:true,sessionId:session,organization:i.organization,workspace:i.workspace,service:i.service};
 }},'apply',before)}finally{store.close()}
}
