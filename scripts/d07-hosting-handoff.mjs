import {createHash,createCipheriv,createDecipheriv,createPublicKey,createPrivateKey,publicEncrypt,privateDecrypt,randomBytes,constants} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative,sep,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
const schema='IWXA_D07_HOSTING_HANDOFF/1';
const fail=code=>{throw Error('D07_HOSTING_HANDOFF_'+code)};
const sha=b=>createHash('sha256').update(b).digest('hex');
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/.test(s);
const digits=s=>typeof s==='string'&&/^[1-9][0-9]*$/.test(s);
const maxBytes=512*1024*1024;
const goodPath=p=>typeof p==='string'&&/^[\x21-\x7e]+$/.test(p)&&!/[\\:\*?"<>|]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&!s.endsWith('.')&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s));
function rows(root){
 if(lstatSync(root).isSymbolicLink())fail('SYMLINK');
 root=realpathSync(root);const list=[];
 function walk(dir){for(const name of readdirSync(dir)){
  const full=join(dir,name),p=relative(root,full).split(sep).join('/'),s=lstatSync(full);
  if(!goodPath(p)||s.isSymbolicLink())fail('PATH');
  if(s.isDirectory())walk(full);else if(s.isFile()){const b=readFileSync(full);list.push({path:p,bytes:b.length,sha256:sha(b)});}else fail('FILE');
 }}
 walk(root);list.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(new Set(list.map(r=>r.path.toLowerCase())).size!==list.length)fail('CASE_COLLISION');
 if(!['index.html','.htaccess','t3-offline-manifest.json','workspace/index.html','workspace/exchange/index.html','workspace/lifecycle/index.html'].every(p=>list.some(r=>r.path===p)))fail('INCOMPLETE');
 return list;
}
const identity=list=>({tree:sha(Buffer.from(JSON.stringify(list))),files:list.length,distBytes:list.reduce((n,r)=>n+r.bytes,0)});
const keyId=k=>sha(k.export({format:'der',type:'spki'}));
function regular(p,limit){const s=lstatSync(p);if(s.isSymbolicLink()||!s.isFile()||s.size<1||s.size>limit)fail('INPUT');return s.size;}
function validMeta(m){return m&&m.schema===schema&&hex(m.site,40)&&hex(m.tree,64)&&hex(m.zipSha256,64)&&hex(m.recipient,64)&&digits(m.qualification)&&digits(m.run)&&Number.isSafeInteger(m.files)&&m.files>0&&Number.isSafeInteger(m.distBytes)&&m.distBytes>0&&Number.isSafeInteger(m.zipBytes)&&m.zipBytes>0&&m.zipBytes<=maxBytes&&m.filename==='uslugovod-'+m.site.slice(0,8)+'.zip';}
export function seal({dist,out,site,tree,files,qualification,run,publicKey}){
 if(!hex(site,40)||!hex(tree,64)||!Number.isSafeInteger(files)||files<1||!digits(qualification)||!digits(run))fail('PIN');
 dist=realpathSync(dist);out=resolve(out);const rel=relative(dist,out);
 if(existsSync(out)||!rel||(!rel.startsWith('..'+sep)&&rel!=='..'&&!/^[A-Za-z]:/.test(rel)))fail('OUTPUT');
 const initial=rows(dist),observed=identity(initial);if(observed.tree!==tree||observed.files!==files)fail('TREE');
 const publicObject=createPublicKey({key:Buffer.from(publicKey,'base64'),format:'der',type:'spki'});
 if(publicObject.asymmetricKeyType!=='rsa'||publicObject.asymmetricKeyDetails.modulusLength<3072)fail('RECIPIENT');
 const temp=mkdtempSync(join(tmpdir(),'d07-hosting-')),archive=join(temp,'hosting.zip'),extracted=join(temp,'extracted');
 let made=false,key,plain;
 try{
  execFileSync('zip',['-q','-6','-X',archive,'-@'],{cwd:dist,input:Buffer.from(initial.map(r=>r.path).join('\n')+'\n'),stdio:['pipe','pipe','pipe']});
  regular(archive,maxBytes);
  const names=execFileSync('unzip',['-Z1',archive],{encoding:'utf8',maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']}).trimEnd().split(/\r?\n/).sort();
  if(JSON.stringify(names)!==JSON.stringify(initial.map(r=>r.path)))fail('ZIP_SCOPE');
  mkdirSync(extracted);execFileSync('unzip',['-q',archive,'-d',extracted],{stdio:['ignore','pipe','pipe']});
  if(JSON.stringify(rows(extracted))!==JSON.stringify(initial)||JSON.stringify(rows(dist))!==JSON.stringify(initial))fail('ZIP_ROUNDTRIP');
  plain=readFileSync(archive);
  const metadata={schema,site,tree,files,distBytes:observed.distBytes,qualification,run,filename:'uslugovod-'+site.slice(0,8)+'.zip',zipBytes:plain.length,zipSha256:sha(plain),recipient:keyId(publicObject)};
  if(!validMeta(metadata))fail('METADATA');
  key=randomBytes(32);const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from(JSON.stringify(metadata)));
  const wrappedKey=publicEncrypt({key:publicObject,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key);
  const payload=Buffer.concat([cipher.update(plain),cipher.final()]);
  mkdirSync(out);made=true;writeFileSync(join(out,'payload.bin'),payload,{flag:'wx'});
  writeFileSync(join(out,'header.json'),JSON.stringify({metadata,nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),wrappedKey:wrappedKey.toString('base64'),ciphertextSha256:sha(payload)},null,2)+'\n',{flag:'wx'});
  return metadata;
 }catch(e){if(made)rmSync(out,{recursive:true,force:true});throw e}finally{key?.fill(0);plain?.fill(0);rmSync(temp,{recursive:true,force:true});}
}
export function open({input,out,site,tree,run,zipSha256,privateKey}){
 if(!hex(site,40)||!hex(tree,64)||!digits(run)||!hex(zipSha256,64))fail('PIN');
 regular(join(input,'header.json'),65536);regular(privateKey,65536);
 const header=JSON.parse(readFileSync(join(input,'header.json'),'utf8')),m=header.metadata;
 if(!validMeta(m)||m.site!==site||m.tree!==tree||m.run!==run||m.zipSha256!==zipSha256||basename(out)!==m.filename||existsSync(out))fail('IDENTITY');
 const priv=createPrivateKey(readFileSync(privateKey));if(keyId(createPublicKey(priv))!==m.recipient)fail('RECIPIENT');
 if(regular(join(input,'payload.bin'),maxBytes)!==m.zipBytes)fail('PAYLOAD_SIZE');
 const payload=readFileSync(join(input,'payload.bin'));if(sha(payload)!==header.ciphertextSha256)fail('PAYLOAD_HASH');
 const nonce=Buffer.from(header.nonce,'base64'),tag=Buffer.from(header.tag,'base64');if(nonce.length!==12||tag.length!==16)fail('AUTH');
 let key,plain;try{
  key=privateDecrypt({key:priv,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(header.wrappedKey,'base64'));
  if(key.length!==32)fail('KEY');const decipher=createDecipheriv('aes-256-gcm',key,nonce);decipher.setAAD(Buffer.from(JSON.stringify(m)));decipher.setAuthTag(tag);
  plain=Buffer.concat([decipher.update(payload),decipher.final()]);if(plain.length!==m.zipBytes||sha(plain)!==zipSha256)fail('ZIP_HASH');
  writeFileSync(out,plain,{flag:'wx',mode:0o600});return m;
 }finally{key?.fill(0);plain?.fill(0);}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [mode,...a]=process.argv.slice(2);let v;
 if(mode==='seal'&&a.length===7){const [dist,out,site,tree,files,qualification,run]=a;v=seal({dist,out,site,tree,files:Number(files),qualification,run,publicKey:process.env.D07_TRANSIT_PUBLIC_KEY});}
 else if(mode==='open'&&a.length===7){const [input,out,site,tree,run,zipSha256,privateKey]=a;v=open({input,out,site,tree,run,zipSha256,privateKey});}
 else fail('USAGE');console.log('D07_HOSTING_'+mode.toUpperCase()+'=PASS '+JSON.stringify(v));}
 catch(e){console.error(/^D07_HOSTING_HANDOFF_[A-Z_]+$/.test(e?.message)?e.message:'D07_HOSTING_HANDOFF_FAILED');process.exitCode=1;}
}
