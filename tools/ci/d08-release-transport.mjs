import {createHash,createCipheriv,createDecipheriv,createPublicKey,createPrivateKey,publicEncrypt,privateDecrypt,randomBytes,constants} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
const SCHEMA='IWXA_D08_RELEASE_TRANSPORT/1';
const SITE='d824fd618a3372c3f2689e7e0c268e370a14bc45';
const ZIP='576ae86f115c0356641cfd62deec697e426e0427487803eed6d13ba575f375ae';
const CHUNK=4*1024*1024,MAX=32*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
const fingerprint=k=>hash(createPublicKey(k).export({type:'spki',format:'der'}));
const oaep={padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'};
const name=i=>`part-${String(i).padStart(3,'0')}.bin`;
const aad=(m,i)=>Buffer.from(JSON.stringify([SCHEMA,SITE,ZIP,m.recipient,m.payloadSha256,m.bytes,m.parts,i]));
const require=(ok,code)=>{if(!ok)throw Error(code);};
const [mode,input,keyPath,output]=process.argv.slice(2);
require(!!input&&!!keyPath&&!!output&&process.argv.length===6,'ARGUMENTS');
if(mode==='encrypt'){
 const plain=readFileSync(input),pub=readFileSync(keyPath),key=randomBytes(32);
 require(plain.length>0&&plain.length<=MAX,'SIZE');
 const m={schema:SCHEMA,site:SITE,zip:ZIP,recipient:fingerprint(pub),payloadSha256:hash(plain),bytes:plain.length,parts:Math.ceil(plain.length/CHUNK),wrappedKey:publicEncrypt({...oaep,key:pub},key).toString('base64')};
 mkdirSync(output,{mode:0o700});
 for(let i=0;i<m.parts;i++){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(m,i));
  const encrypted=Buffer.concat([cipher.update(plain.subarray(i*CHUNK,(i+1)*CHUNK)),cipher.final()]);
  writeFileSync(join(output,name(i)),Buffer.concat([iv,cipher.getAuthTag(),encrypted]),{flag:'wx',mode:0o600});
 }
 writeFileSync(join(output,'transfer.json'),JSON.stringify(m)+'\n',{flag:'wx',mode:0o600});
 key.fill(0);console.log('D08_ENCRYPTED_TRANSPORT=PASS');
}else if(mode==='decrypt'){
 const priv=readFileSync(keyPath),m=JSON.parse(readFileSync(join(input,'transfer.json'),'utf8'));
 require(m.schema===SCHEMA&&m.site===SITE&&m.zip===ZIP&&m.recipient===fingerprint(createPrivateKey(priv)),'IDENTITY');
 require(Number.isSafeInteger(m.bytes)&&m.bytes>0&&m.bytes<=MAX&&m.parts===Math.ceil(m.bytes/CHUNK)&&/^[a-f0-9]{64}$/.test(m.payloadSha256),'MANIFEST');
 const expected=['transfer.json',...Array.from({length:m.parts},(_,i)=>name(i))].sort();
 require(JSON.stringify(readdirSync(input).sort())===JSON.stringify(expected),'INVENTORY');
 const key=privateDecrypt({...oaep,key:priv},Buffer.from(m.wrappedKey,'base64'));require(key.length===32,'KEY');
 const chunks=[];
 for(let i=0;i<m.parts;i++){
  const bytes=readFileSync(join(input,name(i)));require(bytes.length===28+Math.min(CHUNK,m.bytes-i*CHUNK),'PART_SIZE');
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAAD(aad(m,i));cipher.setAuthTag(bytes.subarray(12,28));
  chunks.push(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]));
 }
 const plain=Buffer.concat(chunks);key.fill(0);require(plain.length===m.bytes&&hash(plain)===m.payloadSha256,'PAYLOAD');
 writeFileSync(output,plain,{flag:'wx',mode:0o600});console.log('D08_DECRYPTED_TRANSPORT=PASS');
}else throw Error('MODE');
