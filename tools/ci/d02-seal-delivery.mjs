import {createHash,createPublicKey,createCipheriv,createDecipheriv,randomBytes,publicEncrypt,privateDecrypt,constants} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
const sha=b=>createHash('sha256').update(b).digest('hex');
const context='D02|eb701533fb89bf796c39dac5e0a39c70f0a3a096|d055952b2fb56371dcf36559187d2afb9b70db89|47361258720';
const limit=128*1024*1024, chunk=4*1024*1024;
const check=(v)=>{if(!v)throw Error('D02_TRANSPORT_INVALID')};
const fingerprint=k=>sha(createPublicKey(k).export({type:'spki',format:'der'}));
const idx=i=>{const b=Buffer.alloc(4);b.writeUInt32BE(i);return b};
const part=i=>'part-'+String(i).padStart(4,'0')+'.gcm';
const oaep={padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'};
const [mode,input,output,keyFile,run]=process.argv.slice(2);
check(process.argv.length===7&&/^[1-9][0-9]{0,19}$/.test(run));
const pem=readFileSync(keyFile);
if(mode==='seal'){
 const data=readFileSync(input);check(data.length>0&&data.length<=limit&&!existsSync(output));
 const key=randomBytes(32),prefix=randomBytes(8);
 const meta={schema:'IWXA_D02_SEALED/1',context,run,recipient:fingerprint(pem),bytes:data.length,sha256:sha(data),chunk,parts:Math.ceil(data.length/chunk),prefix:prefix.toString('hex'),wrapped:publicEncrypt({key:pem,...oaep},key).toString('base64')};
 const header=Buffer.from(JSON.stringify(meta)+'\n');
 mkdirSync(output,{mode:0o700});
 try{
  writeFileSync(join(output,'envelope.json'),header,{flag:'wx',mode:0o600});
  for(let i=0;i<meta.parts;i++){
   const c=createCipheriv('aes-256-gcm',key,Buffer.concat([prefix,idx(i)]));
   c.setAAD(Buffer.concat([header,idx(i)]));
   const body=Buffer.concat([c.update(data.subarray(i*chunk,(i+1)*chunk)),c.final(),c.getAuthTag()]);
   writeFileSync(join(output,part(i)),body,{flag:'wx',mode:0o600});
  }
 }catch(e){rmSync(output,{recursive:true,force:true});throw e}finally{key.fill(0)}
 console.log('D02_SEALED_DELIVERY=PASS; parts='+meta.parts);
}else if(mode==='open'){
 const header=readFileSync(join(input,'envelope.json'));check(header.length<8192);
 const m=JSON.parse(header);check(m.schema==='IWXA_D02_SEALED/1'&&m.context===context&&m.run===run&&m.recipient===fingerprint(pem)&&Number.isSafeInteger(m.bytes)&&m.bytes>0&&m.bytes<=limit&&m.chunk===chunk&&m.parts===Math.ceil(m.bytes/chunk)&&/^[a-f0-9]{64}$/.test(m.sha256)&&/^[a-f0-9]{16}$/.test(m.prefix));
 const names=['envelope.json',...Array.from({length:m.parts},(_,i)=>part(i))].sort();
 check(JSON.stringify(readdirSync(input).sort())===JSON.stringify(names)&&!existsSync(output)&&!existsSync(output+'.partial'));
 const key=privateDecrypt({key:pem,...oaep},Buffer.from(m.wrapped,'base64'));check(key.length===32);
 try{
  const parts=[];
  for(let i=0;i<m.parts;i++){
   const b=readFileSync(join(input,part(i)));check(b.length===Math.min(chunk,m.bytes-i*chunk)+16);
   const d=createDecipheriv('aes-256-gcm',key,Buffer.concat([Buffer.from(m.prefix,'hex'),idx(i)]));
   d.setAAD(Buffer.concat([header,idx(i)]));d.setAuthTag(b.subarray(-16));
   parts.push(Buffer.concat([d.update(b.subarray(0,-16)),d.final()]));
  }
  const data=Buffer.concat(parts);check(data.length===m.bytes&&sha(data)===m.sha256);
  writeFileSync(output+'.partial',data,{flag:'wx',mode:0o600});renameSync(output+'.partial',output);
 }finally{key.fill(0);rmSync(output+'.partial',{force:true})}
 console.log('D02_OPEN_DELIVERY=PASS');
}else throw Error('D02_TRANSPORT_MODE');
