// The only transferable payload is the bounded public npm registry metadata
// needed to reconstruct the lockfile. Never output the root package name,
// manifest contents, private source, raw logs or vulnerability descriptions.
const fs=require("node:fs");
const crypto=require("node:crypto");
const assert=require("node:assert/strict");
const [oldPath,newPath,manifestOldPath,manifestNewPath,prodPath,allPath]=process.argv.slice(2);
const read=path=>JSON.parse(fs.readFileSync(path,"utf8"));
const old=read(oldPath), next=read(newPath);
const oldManifest=read(manifestOldPath),nextManifest=read(manifestNewPath);
const expectedManifest=structuredClone(oldManifest);
expectedManifest.dependencies.zod="4.6.7";
assert.deepEqual(nextManifest,expectedManifest);
const expectedRoot=structuredClone(old.packages[""]);
expectedRoot.dependencies.zod="4.6.7";
assert.deepEqual(next.packages[""],expectedRoot);
assert.deepEqual({...old,packages:null},{...next,packages:null});
const hash=bytes=>crypto.createHash("sha1").update("blob "+Buffer.byteLength(bytes)+"\0").update(bytes).digest("hex");
const safeName=/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;
const safePath=/^(?:node_modules\/(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+\/)*node_modules\/(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;
const ver=/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/;
const flags=new Set(["dev","devOptional","hasInstallScript","inBundle","optional","peer"]);
const mapFields=new Set(["dependencies","optionalDependencies","peerDependencies","engines","bin"]);
const listFields=new Set(["bundleDependencies","cpu","os","libc"]);
const keysOld=Object.keys(old.packages).sort();
function checkString(s,max=512){assert.equal(typeof s,"string");assert(s.length<=max);assert(!/[\r\n\0]/.test(s));}
function checkFunding(value){
 if(Array.isArray(value)){assert(value.length<=12);for(const entry of value)checkFunding(entry);return;}
 const url=typeof value==="string"?value:value?.url;
 checkString(url);
 assert(/^https?:\/\/[A-Za-z0-9.-]+(?:[/:?#][^\s]*)?$/.test(url));
 if(typeof value==="object"){
  assert(Object.keys(value).every(k=>k==="url"||k==="type"));
  if(value.type!==undefined){checkString(value.type,80);assert(/^[A-Za-z0-9_.-]+$/.test(value.type));}
 }
}
function validate(path,p,oldEntry){
 assert(safePath.test(path));assert(p&&typeof p==="object"&&!Array.isArray(p));
 assert(ver.test(p.version));
 const publishedName=path.split("/node_modules/").at(-1).replace(/^node_modules\//,"");
 assert(safeName.test(publishedName));
 if(p.resolved!==undefined){
  checkString(p.resolved);
  const url=new URL(p.resolved);
  assert(url.protocol==="https:"&&url.hostname==="registry.npmjs.org"&&!url.username&&!url.password&&!url.search&&!url.hash);
  assert(url.pathname.endsWith("-"+p.version+".tgz"));
  assert(typeof p.integrity==="string"&&/^sha(?:1|256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(p.integrity));
 }else{
  // A registry-resolved updated package must carry integrity. Only retain
  // existing resolution-omitted metadata if the version has not changed.
  assert(oldEntry&&oldEntry.version===p.version&&!oldEntry.resolved);
 }
 for(const [key,value] of Object.entries(p)){
  if(key==="version"||key==="resolved"||key==="integrity")continue;
  if(key==="name"){assert(safeName.test(value));continue;}
  if(key==="license"){checkString(value,150);assert(/^[A-Za-z0-9 .()+-]+$/.test(value));continue;}
  if(flags.has(key)){assert(typeof value==="boolean");continue;}
  if(mapFields.has(key)){
   assert(value&&typeof value==="object"&&!Array.isArray(value));
   for(const [k,v] of Object.entries(value)){
    assert(safeName.test(k));checkString(v,256);
    if(key==="bin")assert(/^[A-Za-z0-9_./-]+$/.test(v));
    else assert(/^[A-Za-z0-9@*^~<>=| ._:+/-]+$/.test(v)&&!/(?:file:|https?:|git\+|workspace:)/i.test(v));
   }
   continue;
  }
  if(listFields.has(key)){
   assert(Array.isArray(value)&&value.length<=64);
   for(const v of value){checkString(v,100);assert(/^[!A-Za-z0-9@._/-]+$/.test(v));}
   continue;
  }
  if(key==="funding"){checkFunding(value);continue;}
  if(key==="peerDependenciesMeta"){
   assert(value&&typeof value==="object"&&!Array.isArray(value));
   for(const [k,v] of Object.entries(value)){
    assert(safeName.test(k));assert(v&&Object.keys(v).length===1&&typeof v.optional==="boolean");
   }
   continue;
  }
  throw Error("unknown public package metadata field");
 }
}
function counts(path){
 const c=read(path).metadata?.vulnerabilities;
 const keys=["info","low","moderate","high","critical","total"];
 assert(c&&keys.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0));
 return Object.fromEntries(keys.map(k=>[k,c[k]]));
}
const remove=[],update=[],add=[];
for(let i=1;i<keysOld.length;i++){
 const path=keysOld[i],p=next.packages[path];
 if(!p){assert(safePath.test(path));remove.push(i);continue;}
 if(JSON.stringify(old.packages[path])===JSON.stringify(p))continue;
 try{validate(path,p,old.packages[path]);}catch{console.log("D06_DEP_DELTA_UNSUPPORTED="+i);throw Error("public metadata validation");}
 update.push({n:i,p});
}
for(const [path,p] of Object.entries(next.packages)){
 if(Object.hasOwn(old.packages,path))continue;
 validate(path,p,null);
 add.push({path,p});
}
assert(remove.length+update.length+add.length<=220);
const replay=structuredClone(old);
replay.packages[""]=expectedRoot;
for(const i of remove)delete replay.packages[keysOld[i]];
for(const row of update)replay.packages[keysOld[row.n]]=row.p;
for(const row of add)replay.packages[row.path]=row.p;
replay.packages=Object.fromEntries(Object.entries(replay.packages).sort(([a],[b])=>a<b?-1:a>b?1:0));
const bytes=JSON.stringify(replay,null,2)+"\n";
assert.equal(bytes,fs.readFileSync(newPath,"utf8"));
assert.equal(JSON.stringify(expectedManifest,null,2)+"\n",fs.readFileSync(manifestNewPath,"utf8"));
console.log("D06_DEP_REPAIR_PRODUCTION="+JSON.stringify(counts(prodPath)));
console.log("D06_DEP_REPAIR_ALL="+JSON.stringify(counts(allPath)));
console.log("D06_DEP_REPAIR_LOCK_HASH="+hash(bytes));
console.log("D06_DEP_REPAIR_MANIFEST_HASH="+hash(fs.readFileSync(manifestNewPath,"utf8")));
console.log("D06_DEP_REPAIR_COUNTS="+JSON.stringify({remove:remove.length,update:update.length,add:add.length}));
for(const n of remove)console.log("D06_DEP_REMOVE="+n);
for(const row of update)console.log("D06_DEP_PUBLIC_META_UPDATE="+JSON.stringify(row));
for(const row of add)console.log("D06_DEP_PUBLIC_META_ADD="+JSON.stringify(row));
console.log("D06_DEP_REPAIR_REPLAY=PASS");
