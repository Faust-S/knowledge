// Ephemeral release transport. Never publishes a plaintext archive or a recipient secret.
import {createHash,createCipheriv,createPublicKey,publicEncrypt,randomBytes,constants} from 'node:crypto';
import {createReadStream,createWriteStream,mkdirSync,writeFileSync,statSync,rmSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {join,basename} from 'node:path';
const [file,out]=process.argv.slice(2);
const digest=async p=>{const h=createHash('sha256');for await(const c of createReadStream(p))h.update(c);return h.digest('hex');};
const key=randomBytes(32);
let created=false;
try{
 if(basename(file)!=='D07-qualified-76828bc8-dist.zip')throw Error('D07_DELIVERY_FILENAME');
 const bytes=statSync(file).size;if(bytes<=0||bytes>300*1024*1024)throw Error('D07_DELIVERY_SIZE');
 const publicKey=createPublicKey({key:Buffer.from(process.env.D07_TRANSIT_PUBLIC_KEY,'base64'),format:'der',type:'spki'});
 if(publicKey.asymmetricKeyType!=='rsa'||publicKey.asymmetricKeyDetails.modulusLength<3072)throw Error('D07_DELIVERY_RECIPIENT');
 const identity={schema:'IWXA_D07_DIST_TRANSIT/1',site:'76828bc88ec4a0ec8eee9a8fea14c69e494564fa',tree:'0011569afbab2006350b6047e6185df08ab111d42427bea4a1186dced19693a4',qualification:'46383292802',run:process.env.GITHUB_RUN_ID,filename:basename(file),bytes,sha256:await digest(file)};
 if(!/^\d+$/.test(identity.run))throw Error('D07_DELIVERY_RUN');
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
 cipher.setAAD(Buffer.from(JSON.stringify(Object.values(identity))));
 mkdirSync(out,{mode:0o700});created=true;
 await pipeline(createReadStream(file),cipher,createWriteStream(join(out,'dist.zip.enc'),{flags:'wx',mode:0o600}));
 const header={...identity,nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),wrappedKey:publicEncrypt({key:publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key).toString('base64')};
 writeFileSync(join(out,'header.json'),JSON.stringify(header,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('D07_SEALED_EXACT_DIST=PASS');
 console.log('D07_DIST_ZIP_SHA256='+identity.sha256);
}catch(error){if(created)rmSync(out,{recursive:true,force:true});console.error(/^D07_DELIVERY_[A-Z_]+$/.test(error.message)?error.message:'D07_DELIVERY_FAILED');process.exitCode=1;}finally{key.fill(0);}
