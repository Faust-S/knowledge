/** Compatible dependency resolution in an isolated scratch directory.
 * No force, lifecycle scripts, source or lockfile publication, persistent private writes,
 * registry credentials or repository modifications. The optional bounded
 * delta consists ONLY of changed public npm package metadata. */
import {execFileSync,spawnSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
const site=resolve(process.argv[2]||"");
const here=mkdtempSync(join(tmpdir(),"d05-dependency-"));
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const write=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+"\n");
const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const packageId=/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/;
const pathId=/^(?:node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+\/)*node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/;
const release=/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/;
const removals=["@tanstack/zod-adapter","zod"];
const npm=(args,label,allowed=[0])=>{
 const r=spawnSync("npm",args,{cwd:here,encoding:"utf8",timeout:240000,maxBuffer:16*1024*1024,env:{...process.env,npm_config_registry:"https://registry.npmjs.org/",npm_config_ignore_scripts:"true",npm_config_fetch_retries:"1",npm_config_fetch_timeout:"30000",npm_config_loglevel:"error"}});
 if(r.status!==0){
  const stderr=(r.stderr??"")+"\n"+(r.stdout??"");
  let code=stderr.match(/^npm (?:error|ERR!) code ([A-Z][A-Z0-9_]+)\s*$/m)?.[1]??"UNKNOWN";
  try{const v=JSON.parse(r.stdout);const c=v.error?.code;if(typeof c==="string"&&/^[A-Z0-9_]+$/.test(c))code=c;}catch{}
  const category=/Invalid comparator/.test(stderr)?"INVALID_COMPARATOR":
    /ERESOLVE/.test(stderr)?"PEER_RESOLUTION":
    /ETARGET/.test(stderr)?"MISSING_VERSION":
    /EOVERRIDE/.test(stderr)?"OVERRIDE_CONFLICT":
    /ETIMEDOUT|EAI_AGAIN|ENETUNREACH/.test(stderr)?"NETWORK":"OTHER";
  console.log("D05_NPM_DIAGNOSTIC="+label+";EXIT="+r.status+";CODE="+code+";CATEGORY="+category+";STDERR_BYTES="+Buffer.byteLength(r.stderr??"")+";STDOUT_BYTES="+Buffer.byteLength(r.stdout??""));
  const peer=/peer(?:Optional)?\s+((?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+)@"?([~^<>=*0-9][A-Za-z0-9.*^~<>=| +_-]{0,100})"?\s+from\s+((?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+)@(\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)/gi;
  for(const m of [...stderr.matchAll(peer)].slice(0,8))console.log("D05_NPM_PEER="+JSON.stringify({package:m[1],range:m[2].trim(),requiredBy:m[3],version:m[4]}));
 }
 if(!allowed.includes(r.status))throw Error(label);
 return r;
};
function dependencyAudit(scope){
 const a=npm(["audit","--json",...(scope==="prod"?["--omit=dev"]:[])],"AUDIT",[0,1]);
 const v=JSON.parse(a.stdout),c=v.metadata?.vulnerabilities,f=v.vulnerabilities;
 const levels=["info","low","moderate","high","critical"];
 if(!c||!f||!levels.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||c.total!==Object.keys(f).length||c.total!==levels.reduce((n,k)=>n+c[k],0)||a.status!==(c.total?1:0))throw Error("AUDIT_RESULT");
 console.log("D05_CANDIDATE_AUDIT="+scope+";"+[...levels,"total"].map(k=>k.toUpperCase()+"="+c[k]).join(";"));
 for(const [name,item] of Object.entries(f)){
  if(!packageId.test(name)||!levels.includes(item.severity))throw Error("AUDIT_PACKAGE");
  const direct=(item.via||[]).filter(x=>x&&typeof x==="object"&&typeof x.url==="string").map(x=>x.url.match(/github\.com\/advisories\/(GHSA-[a-z0-9-]+)$/i)?.[1]).filter(Boolean);
  console.log("D05_CANDIDATE_FINDING="+scope+";PACKAGE="+name+";SEVERITY="+item.severity+";ADVISORIES="+[...new Set(direct)].join(","));
 }
 return c;
}
const stringList=v=>Array.isArray(v)&&v.every(x=>typeof x==="string"&&/^[A-Za-z0-9_.*!/-]{1,140}$/.test(x)&&!x.includes(".."));
const spec=v=>typeof v==="string"&&v.length<=200&&/^[A-Za-z0-9@<>=~^*|. +_:/()-]+$/.test(v)&&!/https?:|git:|file:|link:|workspace:|github:|\\\\|\.{2}/i.test(v);
function validRecord(path,record){
 if(!pathId.test(path)||!record||typeof record!=="object"||!release.test(record.version))return false;
 const bool=new Set(["dev","optional","peer","devOptional","inBundle","hasInstallScript"]);
 for(const [key,v] of Object.entries(record)){
  if(bool.has(key)){if(typeof v!=="boolean")return false;continue;}
  if(key==="version")continue;
  if(key==="name"){if(!packageId.test(v))return false;continue;}
  if(key==="resolved"){if(typeof v!=="string"||!/^https:\/\/registry\.npmjs\.org\/[A-Za-z0-9@_./%+-]+$/.test(v))return false;continue;}
  if(key==="integrity"){if(typeof v!=="string"||!/^sha(?:512|384|256|1)-[A-Za-z0-9+/=]+$/.test(v))return false;continue;}
  if(["dependencies","optionalDependencies","peerDependencies"].includes(key)){
   if(!v||typeof v!=="object"||Array.isArray(v)||!Object.entries(v).every(([p,s])=>packageId.test(p)&&spec(s)))return false;
   continue;
  }
  if(key==="peerDependenciesMeta"){
   if(!v||typeof v!=="object"||!Object.entries(v).every(([p,o])=>packageId.test(p)&&o&&Object.keys(o).every(k=>k==="optional")&&typeof o.optional==="boolean"))return false;
   continue;
  }
  if(["cpu","os","libc","bundleDependencies","bundledDependencies","workspaces"].includes(key)){
   if(!stringList(v)&&!(key==="bundleDependencies"&&typeof v==="boolean"))return false;continue;
  }
  if(key==="engines"){if(!v||typeof v!=="object"||!Object.entries(v).every(([k,s])=>/^[A-Za-z0-9_-]+$/.test(k)&&spec(s)))return false;continue;}
  if(key==="bin"){if(typeof v==="string"){if(!/^[A-Za-z0-9_.+/-]+$/.test(v)||v.startsWith("/")||v.includes(".."))return false;}
    else if(!v||typeof v!=="object"||!Object.entries(v).every(([k,s])=>/^[A-Za-z0-9_.-]+$/.test(k)&&typeof s==="string"&&/^[A-Za-z0-9_.+/-]+$/.test(s)&&!s.startsWith("/")&&!s.includes("..")))return false;continue;}
  if(key==="license"){if(typeof v!=="string"||v.length>160||!/^[A-Za-z0-9 .+()-]+$/.test(v))return false;continue;}
  // Funding is public registry metadata but is not necessary for reproducible
  // resolution. Do not emit URLs other than npm's tarball origin.
  return false;
 }
 return true;
}
try{
 const manifest=read(join(site,"package.json")),old=read(join(site,"package-lock.json"));
 if(old.lockfileVersion!==3||!old.packages?.[""]||!same(old.packages[""].dependencies,manifest.dependencies)||!same(old.packages[""].devDependencies,manifest.devDependencies))throw Error("LOCK_ROOT");
 // Refuse removal if the old adapter or Zod remains imported anywhere in the
 // executable sources. No matching source lines or file names are published.
 for(const pkg of removals){
  if(!(pkg in manifest.dependencies))throw Error("MISSING_ROOT_DEPENDENCY");
  const escaped=pkg.replace(/[.*+?^\${}()|[\]\\]/g,"\\$&");
  const search=spawnSync("git",["-C",site,"grep","-I","-l","-E","(from[[:space:]]+|import[[:space:]]*\\([[:space:]]*|require[[:space:]]*\\([[:space:]]*|import[[:space:]]+)[\"']"+escaped+"([/\"'])","--","src","t2-site-module","scripts"],{encoding:"utf8"});
  if(search.status===0){
   console.log("D05_CANDIDATE_ROOT_STILL_USED="+pkg+";FILES="+search.stdout.trim().split("\n").filter(Boolean).length);
   throw Error("DEPENDENCY_STILL_USED");
  }
  if(search.status!==1)throw Error("SOURCE_SCAN");
  delete manifest.dependencies[pkg];
 }
 const resolver=spawnSync("git",["-C",site,"grep","-I","-l","-F","@hookform/resolvers/zod","--","src","scripts","t2-site-module"],{encoding:"utf8"});
 if(resolver.status===0)throw Error("ZOD_RESOLVER_STILL_USED");
 if(resolver.status!==1)throw Error("SOURCE_SCAN");
 console.log("D05_CANDIDATE_UNUSED_ROOTS=2");
 const override=manifest.overrides;
 if(!override||Object.keys(override).length!==1||override["h3-v2"]!=="npm:h3@2.0.1-rc.22")throw Error("UNEXPECTED_OVERRIDE");
 const aliasSource=spawnSync("git",["-C",site,"grep","-I","-l","-F","h3-v2","--","src","scripts","t2-site-module","vite.config.ts","vite.host.config.ts"],{encoding:"utf8"});
 if(aliasSource.status===0)throw Error("ALIAS_STILL_USED");
 if(aliasSource.status!==1)throw Error("SOURCE_SCAN");
 const removedOverrides=[];
 write(join(here,"package.json"),manifest);
 write(join(here,"package-lock.json"),old);
 const diagnostic=(r,label)=>{
  let code="NONE";
  try{const v=JSON.parse(r.stdout);const c=v.error?.code;if(typeof c==="string"&&/^[A-Z0-9_]+$/.test(c))code=c;}catch{}
  console.log("D05_CANDIDATE_RESOLUTION="+label+";EXIT="+r.status+";ERROR="+code);
 };
 const flags=["--package-lock-only","--no-fund","--ignore-scripts","--prefer-online"];
 const resolveLock=()=>npm(["install",...flags,"--no-audit","--json"],"RESOLVE",[0,1]);
 const auditFix=()=>diagnostic(npm(["audit","fix",...flags,"--json"],"COMPATIBLE_FIX",[0,1]),"AUDIT_FIX");
 function evaluateSolved(label){
  const solved=read(join(here,"package-lock.json"));
  if(solved.lockfileVersion!==3||!same(solved.packages[""].dependencies,manifest.dependencies)||!same(solved.packages[""].devDependencies,manifest.devDependencies))throw Error("SOLVED_ROOT");
  const fixed=structuredClone(solved);
  // Reuse identical public package records rather than emitting metadata churn.
  for(const [key,row] of Object.entries(fixed.packages)){
   if(!key)continue;
   const before=old.packages[key];
   if(before&&before.version===row.version){
    const minimal=structuredClone(row),prior=structuredClone(before);
    for(const field of ["funding","resolved","integrity","license"]){delete minimal[field];delete prior[field];}
    if(same(minimal,prior)){fixed.packages[key]=before;continue;}
   }
   delete row.funding;
  }
  write(join(here,"package-lock.json"),fixed);
  console.log("D05_CANDIDATE_VARIANT="+label);
  const prod=dependencyAudit("prod"),all=dependencyAudit("all");
  // These versions were independently audited in the sibling domain; no
  // sibling lock records or source are copied into this resolution.
  const reference={"@tanstack/react-router":"1.170.46","@tanstack/react-start":"1.170.0","@tanstack/router-plugin":"1.170.0","seroval":"1.8.5","vite":"8.4.1","typescript-eslint":"8.74.0","puppeteer-core":"25.19.0"};
  for(const [pkg,version] of Object.entries(reference)){
   const actual=fixed.packages["node_modules/"+pkg]?.version;
   if(actual&&release.test(actual))console.log("D05_CANDIDATE_REFERENCE="+pkg+";RESOLVED="+actual+";D04="+version);
  }
  return {fixed,prod,all};
 }
 const initial=resolveLock();
 if(initial.status!==0)throw Error("INITIAL_RESOLVE");
 auditFix();
 let {fixed,prod,all}=evaluateSolved("retained-lock-audit");
 const updateTargets=["@tanstack/react-start","@tanstack/react-router","@tanstack/router-plugin","vite","vitest","@vitest/coverage-v8","puppeteer-core","wrangler","typescript-eslint"];
 if(prod.total||all.total){
  diagnostic(npm(["update",...updateTargets,...flags,"--no-audit","--json"],"COMPATIBLE_UPDATE",[0,1]),"TARGETED_UPDATE");
  auditFix();
  ({fixed,prod,all}=evaluateSolved("targeted"));
 }
 if(prod.total||all.total){
  // Test a candidate without the historical npm alias override but keep
  // the already resolved lock as the starting graph.
  delete manifest.overrides;
  write(join(here,"package.json"),manifest);
  const aliasFree=resolveLock();
  if(aliasFree.status!==0)throw Error("ALIAS_FREE_RESOLVE");
  diagnostic(npm(["update",...updateTargets,...flags,"--no-audit","--json"],"ALIAS_FREE_UPDATE",[0,1]),"ALIAS_FREE_UPDATE");
  auditFix();
  ({fixed,prod,all}=evaluateSolved("alias-free-retained-lock"));
 }
 if(prod.total||all.total)throw Error("AUDIT_NOT_ZERO");
 const aliasConsumers=Object.entries(fixed.packages).filter(([key,row])=>key.endsWith("/h3-v2")||["dependencies","optionalDependencies","peerDependencies"].some(group=>Object.hasOwn(row[group]??{},"h3-v2")));
 console.log("D05_ALIAS_RESOLVED_CONSUMERS="+aliasConsumers.length);
 if(aliasConsumers.length===0){
  delete manifest.overrides;
  removedOverrides.push("h3-v2");
  write(join(here,"package.json"),manifest);
  console.log("D05_ALIAS_UNUSED_IN_RESOLVED_GRAPH=PASS");
 }else if(!manifest.overrides){
  // An override-free graph containing the old alias is not the intended
  // candidate. Do not silently change the historical alias contract.
  throw Error("ALIAS_REMAINS_IN_RESOLVED_GRAPH");
 }
 npm(["ci","--ignore-scripts","--no-fund","--no-audit","--include=dev"],"LOCK_CI");
 if(!same(read(join(here,"package-lock.json")),fixed))throw Error("LOCK_CHANGED_DURING_CI");
 console.log("D05_CANDIDATE_NPM_CI=PASS");
 const delta=[],patch=[],keys=new Map();
 const keyId=path=>{let h=14695981039346656037n;for(let i=0;i<path.length;i++)h=((h^BigInt(path.charCodeAt(i)))*1099511628211n)&((1n<<64n)-1n);return h.toString(16).padStart(16,"0");};
 const blobId=value=>{const data=Buffer.from(JSON.stringify(canonical(value)));return createHash("sha1").update("blob "+data.length+"\0").update(data).digest("hex");};
 for(const key of Object.keys(old.packages).filter(Boolean)){
  const id=keyId(key);if(keys.has(id))throw Error("KEY_COLLISION");keys.set(id,key);
 }
 for(const key of [...new Set([...Object.keys(old.packages),...Object.keys(fixed.packages)])].sort()){
  if(!key||same(old.packages[key],fixed.packages[key]))continue;
  if(!pathId.test(key))throw Error("PACKAGE_PATH");
  const row=fixed.packages[key],prior=old.packages[key];
  if(row&&!validRecord(key,row))throw Error("NONPUBLIC_OR_UNRECOGNIZED_METADATA");
  delta.push([key,row??null]);
  if(!row){patch.push(["remove",keyId(key)]);continue;}
  if(!prior){patch.push(["add",key,row]);continue;}
  const set=[],unset=[];
  for(const field of [...new Set([...Object.keys(prior),...Object.keys(row)])].sort()){
   if(same(prior[field],row[field]))continue;
   if(!Object.hasOwn(row,field))unset.push(field);else set.push([field,row[field]]);
  }
  patch.push(["update",keyId(key),set,unset]);
 }
 const bytes=Buffer.byteLength(JSON.stringify(patch));
 console.log("D05_REGISTRY_PATCH_SIZE=ROWS:"+patch.length+";BYTES:"+bytes);
 // Only changed public registry fields, opaque keys for existing entries,
 // no full private file, no private root metadata. Bound diagnostics.
 if(patch.length>600||bytes>180000)throw Error("DELTA_LIMIT");
 if(prod.total!==0||all.total!==0)throw Error("AUDIT_NOT_ZERO");
 const root=structuredClone(old.packages[""]);for(const pkg of removals)delete root.dependencies[pkg];
 const reconstructed=structuredClone(old);reconstructed.packages[""]=root;
 for(const op of patch){
  const [kind,id,set,unset]=op;
  if(kind==="add"){if(Object.hasOwn(reconstructed.packages,id))throw Error("PATCH_ADD");reconstructed.packages[id]=set;}
  else if(kind==="remove"){if(!keys.has(id))throw Error("PATCH_REMOVE");delete reconstructed.packages[keys.get(id)];}
  else if(kind==="update"){
   const key=keys.get(id),row=reconstructed.packages[key];if(!row)throw Error("PATCH_UPDATE");
   for(const [field,value] of set)row[field]=value;
   for(const field of unset)delete row[field];
  }else throw Error("PATCH_KIND");
 }
 if(!same(reconstructed,fixed))throw Error("DELTA_RECONSTRUCTION");
 console.log("D05_REGISTRY_PATCH_HEADER="+JSON.stringify({count:patch.length,baseBlob:blobId(old),candidateBlob:blobId(fixed),removedRoots:removals,removedOverrides}));
 for(const row of patch)console.log("D05_REGISTRY_PATCH="+JSON.stringify(row));
 console.log("D05_REGISTRY_PATCH=COMPLETE");
 // Only the explicitly disposable checkout receives the audited manifests.
 if(process.argv[3]==="--qualify-disposable"){
  write(join(site,"package.json"),manifest);
  write(join(site,"package-lock.json"),fixed);
  console.log("D05_DISPOSABLE_CANDIDATE_READY");
 }

}catch(error){
 const code=error?.message;
 console.log("D05_CANDIDATE=FAIL;CODE="+(/^[A-Z_]+$/.test(code)?code:"UNCLASSIFIED"));
 process.exitCode=1;
}finally{rmSync(here,{recursive:true,force:true})}
