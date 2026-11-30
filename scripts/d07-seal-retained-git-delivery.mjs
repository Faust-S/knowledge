// Recipient-only transport of the exact retained Git bundle. No remote write.
import {createHash,createCipheriv,createPublicKey,publicEncrypt,randomBytes,constants} from "node:crypto";
import {createReadStream,createWriteStream,mkdirSync,writeFileSync,readFileSync,lstatSync,rmSync} from "node:fs";
import {pipeline} from "node:stream/promises";
import {join,basename} from "node:path";
const [file,out,evidence,...extra]=process.argv.slice(2);
const expected="b7a645d66dcb9a07b104abe891b0766393365867";
const fail=code=>{throw Error("D07_RETAINED_DELIVERY_"+code)};
const digest=async p=>{const h=createHash("sha256");for await(const chunk of createReadStream(p))h.update(chunk);return h.digest("hex");};
const key=randomBytes(32);let created=false;
try{
 if(extra.length||basename(file)!=="D07-retained-"+expected.slice(0,8)+".bundle")fail("FILENAME");
 const value=JSON.parse(readFileSync(evidence,"utf8"));
 if(value.base!==expected||!(/^[a-f0-9]{40}$/).test(value.commit)||value.commit===expected||
    !(/^[a-f0-9]{40}$/).test(value.tree)||!(/^[a-f0-9]{64}$/).test(value.distTree)||value.inputFiles!==101)fail("IDENTITY");
 const stat=lstatSync(file),bytes=stat.size;
 if(!stat.isFile()||stat.isSymbolicLink()||bytes<=0||bytes>300*1024*1024)fail("SIZE");
 const publicKey=createPublicKey({key:Buffer.from(process.env.D07_TRANSIT_PUBLIC_KEY,"base64"),format:"der",type:"spki"});
 if(publicKey.asymmetricKeyType!=="rsa"||publicKey.asymmetricKeyDetails.modulusLength<3072)fail("RECIPIENT");
 const run=process.env.GITHUB_RUN_ID;
 if(!/^[1-9]\d*$/.test(run))fail("RUN");
 const identity={schema:"IWXA_D07_RETAINED_GIT_TRANSIT/1",site:expected,commit:value.commit,tree:value.tree,distTree:value.distTree,inputFiles:value.inputFiles,qualification:run,run,filename:basename(file),bytes,sha256:await digest(file)};
 const nonce=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,nonce);
 cipher.setAAD(Buffer.from(JSON.stringify(Object.values(identity))));
 mkdirSync(out,{mode:0o700});created=true;
 await pipeline(createReadStream(file),cipher,createWriteStream(join(out,"bundle.enc"),{flags:"wx",mode:0o600}));
 const header={...identity,nonce:nonce.toString("base64"),tag:cipher.getAuthTag().toString("base64"),wrappedKey:publicEncrypt({key:publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64")};
 writeFileSync(join(out,"header.json"),JSON.stringify(header,null,2)+"\n",{flag:"wx",mode:0o600});
 console.log("D07_RETAINED_SEALED=PASS");
 console.log("D07_RETAINED_BUNDLE_SHA256="+identity.sha256);
 console.log("D07_RETAINED_BUNDLE_BYTES="+identity.bytes);
 console.log("D07_RETAINED_PLAINTEXT_PUBLICATION=NONE");
}catch(error){if(created)rmSync(out,{recursive:true,force:true});console.error(/^D07_RETAINED_DELIVERY_[A-Z_]+$/.test(error?.message)?error.message:"D07_RETAINED_DELIVERY_FAILED");process.exitCode=1;}finally{key.fill(0);}
