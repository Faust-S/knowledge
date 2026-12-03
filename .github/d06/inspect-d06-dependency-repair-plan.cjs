// Report only numeric coordinates within the locked public npm tree.
// No names of vulnerable dependencies, advisory text, source, or raw audit logs.
const fs = require("node:fs");
const crypto = require("node:crypto");
const [oldPath, candidatePath, auditPath, afterPath, manifestBefore, manifestAfter] = process.argv.slice(2);
const read = path => JSON.parse(fs.readFileSync(path,"utf8"));
const hash = bytes => crypto.createHash("sha1").update("blob "+Buffer.byteLength(bytes)+"\0").update(bytes).digest("hex");
const old = read(oldPath);
const next = read(candidatePath);
const keys = Object.keys(old.packages).sort();
const version = value => typeof value === "string" && /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(value);
const safeCounts = path => {
 const a = read(path);
 const c = a.metadata?.vulnerabilities;
 if (!c || !["info","low","moderate","high","critical","total"].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)) throw Error("audit");
 return {counts:c, vulnerabilities:a.vulnerabilities};
};
const before = safeCounts(auditPath);
const after = safeCounts(afterPath);
console.log("D06_DEP_BEFORE="+JSON.stringify(before.counts));
console.log("D06_DEP_AFTER="+JSON.stringify(after.counts));
for (const v of Object.values(before.vulnerabilities)) {
 if (!["info","low","moderate","high","critical"].includes(v.severity)) throw Error("severity");
 for (const path of v.nodes) {
   const n=keys.indexOf(path);
   if(n<1) continue;
   const candidate=next.packages[path]?.version;
   console.log("D06_DEP_COORD="+JSON.stringify({n,severity:v.severity,direct:v.isDirect===true,old:old.packages[path].version,candidate:version(candidate)?candidate:null}));
 }
}
const sameManifest = fs.readFileSync(manifestBefore).equals(fs.readFileSync(manifestAfter));
const sameKeys = JSON.stringify(Object.keys(next.packages).sort()) === JSON.stringify(keys);
const rootSame = JSON.stringify(old.packages[""]) === JSON.stringify(next.packages[""]);
const outerSame = JSON.stringify({...old,packages:null})===JSON.stringify({...next,packages:null});
console.log("D06_DEP_MANIFEST_UNCHANGED="+(sameManifest&&rootSame&&outerSame?"PASS":"REVIEW"));
console.log("D06_DEP_TOPOLOGY_UNCHANGED="+(sameKeys?"PASS":"REVIEW"));
console.log("D06_DEP_TOPOLOGY_COUNTS="+JSON.stringify({old:keys.length,new:Object.keys(next.packages).length}));
let count=0,unsupported=0;
const edits=[];
for (const path of keys) {
 const a=old.packages[path],b=next.packages[path];
 if (JSON.stringify(a)===JSON.stringify(b)) continue;
 count++;
 const n=keys.indexOf(path);
 if(!b || !path || !version(a.version)||!version(b.version)||typeof a.resolved!=="string"||typeof b.resolved!=="string"||!a.resolved.startsWith("https://registry.npmjs.org/")||!b.resolved.startsWith("https://registry.npmjs.org/")||typeof b.integrity!=="string"||!/^sha(?:1|256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(b.integrity)) {unsupported++;continue;}
 // Version-only patch of an existing public package. All other metadata must
 // remain identical, including dependency constraints and lifecycle flags.
 const expectedUrl=a.resolved.replace(new RegExp("-"+a.version.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&")+"\\.tgz$"),"-"+b.version+".tgz");
 const patch={...a,version:b.version,resolved:expectedUrl,integrity:b.integrity};
 if(expectedUrl!==b.resolved||JSON.stringify(patch)!==JSON.stringify(b)){unsupported++;console.log("D06_DEP_REVIEW_COORD="+n);continue;}
 edits.push({n,version:b.version,integrity:b.integrity});
}
console.log("D06_DEP_CHANGES="+count);
console.log("D06_DEP_UNSUPPORTED="+unsupported);
console.log("D06_DEP_CANDIDATE_HASH="+hash(fs.readFileSync(candidatePath,"utf8")));
if(sameManifest&&sameKeys&&rootSame&&outerSame&&unsupported===0&&count<=40){
 for(const edit of edits)console.log("D06_DEP_PUBLIC_VERSION_PATCH="+JSON.stringify(edit));
 console.log("D06_DEP_REPLAYABLE=PASS");
}else console.log("D06_DEP_REPLAYABLE=REVIEW");
