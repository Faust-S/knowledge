import {readFileSync,readdirSync,writeFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes,createCipheriv,publicEncrypt,constants,createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const [dir,pubpath,dest]=process.argv.slice(2);
const pub=readFileSync(pubpath),docs={};let size=0;
for(const name of readdirSync(dir).sort()){
 if(!/^[A-Z_]+\.log$|^DIAG32_[A-Z_]+\.log$|^summary\.json$/.test(name)&&!/^NATIVE_METHODOLOGY_DPS0[2-7]\.log$/.test(name)&&!['NATIVE_MATERIALIZE_PRIVATE_W5_MODULE.log','W5_BROWSER_BUNDLE.log'].includes(name))continue;
 const path=join(dir,name),stat=lstatSync(path);
 if(!stat.isFile()||stat.isSymbolicLink())throw Error('REPORT_PATH');
 size+=stat.size;if(size>64*1024*1024)throw Error('REPORT_SIZE');
 docs[name]=readFileSync(path).toString('base64');
}
const aad=Buffer.from('IWXA_NATIVE_REPORT/1');
const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad);
const payload=gzipSync(Buffer.from(JSON.stringify(docs)));
const encrypted=Buffer.concat([cipher.update(payload),cipher.final()]);
const wrapped=publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key);
writeFileSync(dest,JSON.stringify({schema:'IWXA_NATIVE_REPORT/1',key_fingerprint:createHash('sha256').update(pub).digest('hex'),wrapped_key:wrapped.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:encrypted.toString('base64')})+'\n',{mode:0o600,flag:'wx'});
