import {test} from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,createHash} from 'node:crypto';import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';import {join,dirname} from 'node:path';import {tmpdir} from 'node:os';import {seal,open} from './d07-hosting-handoff.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('exact archive round trip and authenticated recipient only',()=>{
 const root=mkdtempSync(join(tmpdir(),'d07-test-'));try{
 const dist=join(root,'dist'),names=['.htaccess','index.html','t3-offline-manifest.json','workspace/index.html','workspace/exchange/index.html','workspace/lifecycle/index.html'].sort();mkdirSync(dist);
 const rows=names.map(path=>{const full=join(dist,path),b=Buffer.from(path);mkdirSync(dirname(full),{recursive:true});writeFileSync(full,b);return {path,bytes:b.length,sha256:sha(b)}});const tree=sha(Buffer.from(JSON.stringify(rows))),site='a'.repeat(40),input=join(root,'sealed'),out=join(root,'uslugovod-aaaaaaaa.zip');
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});const pem=join(root,'recipient.pem');writeFileSync(pem,privateKey.export({format:'pem',type:'pkcs8'}));
 const args={dist,out:input,site,tree,files:names.length,qualification:'12',run:'34',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')};
 assert.throws(()=>seal({...args,tree:'b'.repeat(64)}),/TREE/);assert.equal(existsSync(input),false);
 const m=seal(args);const recovery={input,out,site,tree,run:'34',zipSha256:m.zipSha256,privateKey:pem};assert.throws(()=>open({...recovery,tree:'b'.repeat(64)}),/IDENTITY/);assert.throws(()=>open({...recovery,zipSha256:'c'.repeat(64)}),/IDENTITY/);
 const payload=join(input,'payload.bin'),bytes=readFileSync(payload);const corrupt=Buffer.from(bytes);corrupt[0]^=1;writeFileSync(payload,corrupt);assert.throws(()=>open(recovery),/PAYLOAD_HASH/);assert.equal(existsSync(out),false);writeFileSync(payload,bytes);
 assert.equal(open(recovery).zipSha256,sha(readFileSync(out)));assert.throws(()=>open(recovery),/IDENTITY/);assert.throws(()=>seal(args),/OUTPUT/);
 }finally{rmSync(root,{recursive:true,force:true})}
});
