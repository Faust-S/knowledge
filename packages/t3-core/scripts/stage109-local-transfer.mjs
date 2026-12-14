// Public research transport: the previously admitted 63-file T3 closure is
// sealed for one local recipient. Never upload or log plaintext private bytes.
import assert from 'node:assert/strict';
import {createHash,createCipheriv,createDecipheriv,createPublicKey,publicEncrypt,privateDecrypt,generateKeyPairSync,randomBytes,constants} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,lstatSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
const SRC='162f699d69f63e1d54bc002465c28c9781bf62ae',BASE='100dcb40bfb95fbdd495a6b91c92dbc379e6e035',MANIFEST='2c6c81f5150a6c911b015b8eb36c46f677f21902';
export const RECIPIENT='766ec451e2477b319d771b15815abdf69b539c3cdbf7f89efbc86ea71d56ee03';
const QUALIFIER='a050bcf63906e57b51be7139e5dcfae7905ff523',READER='423123a22eba7c49171ceb9878d7bb18452faaeb';
const sha=b=>createHash('sha256').update(b).digest('hex');
const git=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const check=(v,code)=>{if(!v)throw Error(code);};
export const PUBLIC_PINS=Object.freeze({
 'scripts/qualify-original-private-d3-owner.mjs':QUALIFIER,
 'scripts/real-kernel-e2e.mjs':'8563cef59259e888fdcbf5f80064c37eefb762af',
 'scripts/stage102-real-kernel.mjs':'4944c3ed94b39d10e0d4d6418657271cce2e67ea',
 'scripts/stage103-currentness.mjs':'a78c351c282b40b2187296c75b286472d3b0c052',
 'scripts/stage104-registry-observation.mjs':'06824c7de1c10886d80b311272be4737ce45a647',
 'scripts/stage104-bounded-source.mjs':READER,
 'scripts/qualify-joint-d3-stage104.mjs':'f5b5b2f081b00322745f0eef56e066ff5a142847',
 'src/t3/signed-access-host-port.mjs':'10188a4a732492e666a8a86064c679ef96225456',
 'src/t3/subject-access-binding.mjs':'df8301b203b82f775772498037cfdd02985a9d4f',
 'src/t3/reconciliation-kernel-apply.mjs':'74955a05ec9143c7ef632fd536dcef2e87515f5e',
 'src/t3/access/original-kernel-registry-state.mjs':'51bce49fa921b1041c531f83ebab78ccd174bbde',
 'src/t3/access/core.mjs':'02c43828926ba1c02ed48cba5c4d4fe47c26cc0b',
 'src/t3/access/product-contracts.mjs':'f6e6654b69e7bb18823a454abbb0af7ddbbf6190',
 'src/factory2/products/domain-completion/independent-browser-witness.mjs':'665c6d2b83d074e3f51ebe744e35330db03d05a3',
 'src/factory2/products/domain-completion/qualified-kernel-artifact.json':'9ba80a829432ea69076dc2d89286e8d152c6b537',
 'public/favicon.ico':'6e7f22f17d338a2ffd6be37d78099188a7cdff62',
 'package.json':'4f834336a7475e5a99c642dcac08dd9b2afa1564',
 'package-lock.json':'b8d6166b7ffc5717813ca748fb30ca96766abc27'
});
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const project=join(root,'packages/t3-core');
const reqPath=join(root,'.github/ci-requests/t3-original-private-owner.json');
const publicKey=der=>{const k=createPublicKey({key:der,type:'spki',format:'der'});check(k.asymmetricKeyType==='rsa'&&k.asymmetricKeyDetails.modulusLength>=3072,'TRANSFER_KEY');return k;};
export function sealPayload(payload,der,identity){
 const k=publicKey(der),compressed=gzipSync(Buffer.from(JSON.stringify(payload)),{level:9});
 check(compressed.length>0&&compressed.length<=3*1024*1024,'TRANSFER_SIZE');
 const metadata={schema:'IWXA_D3_SOURCE_HANDOFF/1',...identity,recipient:sha(der),compressedBytes:compressed.length,compressedSha256:sha(compressed)};
 const key=randomBytes(32),nonce=randomBytes(12);
 try{
  const cipher=createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(Buffer.from(JSON.stringify(metadata)));
  const encrypted=Buffer.concat([cipher.update(compressed),cipher.final()]);
  const wrappedKey=publicEncrypt({key:k,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key);
  return {header:{metadata,nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),wrappedKey:wrappedKey.toString('base64')},encrypted};
 }finally{key.fill(0);compressed.fill(0);}
}
function selfTest(){
 const {privateKey,publicKey:k}=generateKeyPairSync('rsa',{modulusLength:3072});
 const der=k.export({format:'der',type:'spki'}),data={files:[{path:'tests/synthetic.mjs',base64:'YWJj'}]};
 const {header,encrypted}=sealPayload(data,der,{classification:'SYNTHETIC_TEST'});
 const key=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(header.wrappedKey,'base64'));
 const open=metadata=>{const d=createDecipheriv('aes-256-gcm',key,Buffer.from(header.nonce,'base64'));d.setAAD(Buffer.from(JSON.stringify(metadata)));d.setAuthTag(Buffer.from(header.tag,'base64'));return JSON.parse(gunzipSync(Buffer.concat([d.update(encrypted),d.final()])).toString('utf8'));};
 assert.deepEqual(open(header.metadata),data);assert.throws(()=>open({...header.metadata,classification:'CHANGED'}));encrypted[0]^=1;assert.throws(()=>open(header.metadata));key.fill(0);console.log('D3_TRANSFER_SELFTEST_PASS');
}
function request(){const q=JSON.parse(readFileSync(reqPath,'utf8'));const der=Buffer.from(q.recipient_spki,'base64');check(sha(der)===RECIPIENT&&q.recipient_sha256===RECIPIENT,'TRANSFER_RECIPIENT');publicKey(der);return {q,der};}
function publicBundle(out){
 const files=Object.keys(PUBLIC_PINS);for(const path of files){const p=join(project,path);check(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()&&git(readFileSync(p))===PUBLIC_PINS[path],'TRANSFER_PUBLIC_PIN');}
 const versions={};for(const name of ['playwright','playwright-core']){const p=join(project,'node_modules',name,'package.json');versions[name]=JSON.parse(readFileSync(p,'utf8')).version;check(versions[name]==='1.61.1','TRANSFER_PUBLIC_DEPENDENCY');}
 const paths=[...files,'node_modules/playwright','node_modules/playwright-core'].map(p=>'packages/t3-core/'+p);
 const tar=join(out,'public-support.tar.gz');execFileSync('tar',['-czf',tar,'--',...paths],{cwd:root,stdio:['ignore','ignore','pipe'],timeout:120000});
 const b=readFileSync(tar);check(b.length>0&&b.length<=25*1024*1024,'TRANSFER_PUBLIC_SIZE');writeFileSync(join(out,'public-support.json'),JSON.stringify({schema:'IWXA_D3_PUBLIC_SUPPORT/1',base:BASE,files:PUBLIC_PINS,versions,bytes:b.length,sha256:sha(b)},null,2)+'\n',{flag:'wx'});console.log('D3_PUBLIC_SUPPORT_READY',JSON.stringify({files:files.length,bytes:b.length,sha256:sha(b)}));
}
async function privateBundle(out){
 const {q,der}=request();const qb=readFileSync(join(project,'scripts/qualify-original-private-d3-owner.mjs'));check(git(qb)===QUALIFIER,'TRANSFER_QUALIFIER_PIN');
 const rp=join(project,'scripts/stage104-bounded-source.mjs');check(git(readFileSync(rp))===READER,'TRANSFER_READER_PIN');
 const scanner=await import('data:text/javascript;base64,'+qb.toString('base64'));const {readExactClosure}=await import('./stage104-bounded-source.mjs');
 // Exactly the previously admitted primary/legacy route; no fallback on denial.
 let token=process.env.T3_READ_TOKEN?.trim();if(!token)token=process.env.DOMEN_PRIVATE_READ_TOKEN?.trim();check(token,'TRANSFER_TOKEN_UNAVAILABLE');
 const closure=await readExactClosure(scanner,path=>scanner.getExactFile(path,token));
 check(closure.count===63&&closure.totalBytes===926048,'TRANSFER_CLOSURE');
 const files=[];for(const path of [...closure.paths].sort()){const b=await closure.fetchFile(path);files.push({path,bytes:b.length,gitBlob:git(b),base64:b.toString('base64')});}
 const identity={source:SRC,knowledgeBase:BASE,manifest:MANIFEST,files:63,bytes:926048,edges:140,run:String(process.env.GITHUB_RUN_ID),request:String(process.env.GITHUB_SHA),prepared:q.prepared_sha};
 check(/^\d+$/.test(identity.run)&&/^[a-f0-9]{40}$/.test(identity.request),'TRANSFER_RUN');
 const {header,encrypted}=sealPayload({schema:'IWXA_D3_PRIVATE_SOURCE_CLOSURE/1',files},der,identity);
 // Only authenticated encrypted payload and non-secret identity metadata leave this process.
 writeFileSync(join(out,'private-payload.bin'),encrypted,{flag:'wx',mode:0o600});writeFileSync(join(out,'private-header.json'),JSON.stringify(header,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('D3_PRIVATE_CLOSURE_SEALED',JSON.stringify({files:63,bytes:926048,manifest:MANIFEST,recipient:RECIPIENT,cipherBytes:encrypted.length,cipherSha256:sha(encrypted)}));
}
async function main(){const [mode,out]=process.argv.slice(2);if(mode==='--self-test'&&process.argv.length===3)return selfTest();check(['--public','--private'].includes(mode)&&process.argv.length===4&&out&&resolve(out).startsWith(resolve(process.env.RUNNER_TEMP??'/nonexistent')+'/'),'TRANSFER_ARGS');mkdirSync(out,{recursive:true,mode:0o700});if(mode==='--public')return publicBundle(out);return privateBundle(out);}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.log('D3_TRANSFER_NOT_COMPLETED',typeof e?.message==='string'&&/^TRANSFER_[A-Z_]{2,80}$/.test(e.message)?e.message:'TRANSFER_BOUNDED_READ_OR_SEAL_FAILED');process.exitCode=1;});
