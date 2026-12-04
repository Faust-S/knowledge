/** Compatible dependency resolution in an isolated scratch directory.
 * No force, lifecycle scripts, source or lockfile publication, persistent private writes,
 * registry credentials or repository modifications. The optional bounded
 * delta consists ONLY of changed public npm package metadata. */
import {execFileSync,spawnSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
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
 const alternate=process.env.D05_RESOLVER_CLI;
 const resolving=label==="EXPLICIT_QUALIFIED_SEED_RESOLVE"||label==="COMPATIBLE_TRANSITIVE_AUDIT_FIX";
 const r=spawnSync(resolving&&alternate?process.execPath:"npm",resolving&&alternate?[alternate,...args]:args,{cwd:here,encoding:"utf8",timeout:240000,maxBuffer:16*1024*1024,env:{...process.env,npm_config_registry:"https://registry.npmjs.org/",npm_config_ignore_scripts:"true",npm_config_fetch_retries:"1",npm_config_fetch_timeout:"30000",npm_config_loglevel:"error"}});
 if(r.status!==0){
  const stderr=(r.stderr??"")+"\n"+(r.stdout??"");
  let code=stderr.match(/^npm (?:error|ERR!) code ([A-Z][A-Z0-9_]+)\s*$/m)?.[1]??"UNKNOWN";
  try{const v=JSON.parse(r.stdout);const c=v.error?.code;if(typeof c==="string"&&/^[A-Z0-9_]+$/.test(c))code=c;}catch{}
  const category=/Cannot read properties of (?:null|undefined)/.test(stderr)?"NPM_INTERNAL_READ":
    /Invalid comparator/.test(stderr)?"INVALID_COMPARATOR":
    /ERESOLVE/.test(stderr)?"PEER_RESOLUTION":
    /ETARGET/.test(stderr)?"MISSING_VERSION":
    /EOVERRIDE/.test(stderr)?"OVERRIDE_CONFLICT":
    /ETIMEDOUT|EAI_AGAIN|ENETUNREACH/.test(stderr)?"NETWORK":"OTHER";
  const detail=stderr.match(/(?:Cannot read properties of (?:null|undefined) \(reading '[A-Za-z0-9_-]+'\)|Cannot set properties of (?:null|undefined) \(setting '[A-Za-z0-9_-]+'\)|unable to resolve dependency tree|No matching version found|Invalid comparator|Maximum call stack size exceeded)/i)?.[0]??"UNCLASSIFIED";
  const summary=(()=>{try{const value=JSON.parse(r.stdout);return Object.keys(value).filter(k=>/^[A-Za-z_]+$/.test(k)).join(",");}catch{return "NON_JSON";}})();
  console.log("D05_NPM_DIAGNOSTIC="+label+";EXIT="+r.status+";CODE="+code+";CATEGORY="+category+";DETAIL="+detail+";JSON_KEYS="+summary+";STDERR_BYTES="+Buffer.byteLength(r.stderr??"")+";STDOUT_BYTES="+Buffer.byteLength(r.stdout??""));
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
   const bundle=key==="bundleDependencies"||key==="bundledDependencies";
   if(bundle){if(typeof v!=="boolean"&&!(Array.isArray(v)&&v.every(p=>typeof p==="string"&&packageId.test(p))))return false;continue;}
   if(!stringList(v))return false;continue;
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
 // The native Node SSR path has independently rendered the entire site.
 const removedDevRoots=["wrangler"];
 if(!Object.hasOwn(manifest.devDependencies,"wrangler"))throw Error("MISSING_WRANGLER");
 const oldResolver=spawnSync("git",["-C",site,"grep","-I","-l","-F","resolve-wrangler","--","src","scripts","t2-site-module"],{encoding:"utf8"});
 if(oldResolver.status!==1)throw Error("WRANGLER_RESOLVER_REMAINS");
 const activeWrangler=spawnSync("git",["-C",site,"grep","-I","-l","-E","(from[[:space:]]+[\"']wrangler|import\\([\"']wrangler|require\\([\"']wrangler|wrangler[[:space:]]+dev|preset:[[:space:]]*[\"']cloudflare-module)","--","src","scripts","t2-site-module","vite.config.ts"],{encoding:"utf8"});
 if(activeWrangler.status!==1)throw Error("WRANGLER_EXECUTABLE_REFERENCE");
 delete manifest.devDependencies.wrangler;
 const override=manifest.overrides;
 if(!override||Object.keys(override).length!==1||override["h3-v2"]!=="npm:h3@2.0.1-rc.22")throw Error("UNEXPECTED_OVERRIDE");
 const aliasSource=spawnSync("git",["-C",site,"grep","-I","-l","-F","h3-v2","--","src","scripts","t2-site-module","vite.config.ts","vite.host.config.ts"],{encoding:"utf8"});
 if(aliasSource.status!==1)throw Error("ALIAS_SOURCE_REFERENCE");
 delete manifest.overrides;
 const removedOverrides=["h3-v2"];
 const rootUpdates={dependencies:{},devDependencies:{}};
 const pins={
  dependencies:{"@tanstack/react-start":"1.170.0","@tanstack/react-router":"1.170.46","@tanstack/router-plugin":"1.170.0"},
  devDependencies:{"vite":"8.4.1","typescript-eslint":"8.74.0","puppeteer-core":"25.19.0"}
 };
 function pin(group,pkg,version){
  if(!Object.hasOwn(manifest[group],pkg)||!release.test(version))throw Error("INVALID_ROOT_PIN");
  manifest[group][pkg]=version;
  rootUpdates[group][pkg]=version;
 }
 const testVersion="4.1.12";
 pins.devDependencies.vitest=testVersion;
 pins.devDependencies["@vitest/coverage-v8"]=testVersion;
 for(const [group,values] of Object.entries(pins))for(const [pkg,version] of Object.entries(values)){
  const q=npm(["view",pkg+"@"+version,"version","--json"],"PUBLIC_PIN_LOOKUP");
  if(JSON.parse(q.stdout)!==version)throw Error("PIN_NOT_AVAILABLE");
  pin(group,pkg,version);
  console.log("D05_ROOT_PIN="+pkg+"@"+version);
 }
 // npm receives an anonymous dependency-only manifest, never project source,
 // scripts, Git URLs, credentials or a sibling project's lockfile.
 for(const group of ["dependencies","devDependencies"])if(!Object.entries(manifest[group]).every(([pkg,value])=>packageId.test(pkg)&&spec(value)))throw Error("NONPUBLIC_ROOT_SPEC");
 const probe={name:"d05-public-package-resolution",version:"1.0.0",private:true,dependencies:manifest.dependencies,devDependencies:manifest.devDependencies};
 write(join(here,"package.json"),probe);
 console.log("D05_REMOVED_BUILD_ROOTS=3;OVERRIDES=1");
 // Start from an independently installed and audited registry graph with
 // the same TanStack/Vite/Nitro stack. Never import the other project's
 // root identity, scripts, overrides, source, or private metadata.
 const seedPath=process.env.D05_DEPENDENCY_SEED;
 if(!seedPath||!process.env.D05_RESOLVER_CLI)throw Error("MISSING_EXPLICIT_RESOLVER_INPUT");
 const donor=read(seedPath);
 if(donor.lockfileVersion!==3||!donor.packages?.[""])throw Error("SEED_LOCK_VERSION");
 const seedRoot={name:probe.name,version:probe.version,dependencies:donor.packages[""].dependencies,devDependencies:donor.packages[""].devDependencies};
 for(const group of ["dependencies","devDependencies"])if(!seedRoot[group]||!Object.entries(seedRoot[group]).every(([pkg,value])=>packageId.test(pkg)&&spec(value)))throw Error("NONPUBLIC_SEED_ROOT");
 const seed={name:probe.name,version:probe.version,lockfileVersion:3,requires:true,packages:{"":seedRoot}};
 for(const [path,row] of Object.entries(donor.packages)){
  if(!path)continue;
  const clean=structuredClone(row);delete clean.funding;
  if(!validRecord(path,clean)||(!clean.inBundle&&(!clean.resolved||!clean.integrity)))throw Error("NONPUBLIC_SEED_RECORD");
  seed.packages[path]=clean;
 }
 // Restore the exact target root specs through npm. Donor-only roots are
 // not added to the product; Vitest and target-specific ranges are resolved
 // from the official registry by the isolated solver.
 write(join(here,"package-lock.json"),seed);
 console.log("D05_QUALIFIED_REGISTRY_SEED_RECORDS="+(Object.keys(seed.packages).length-1));
 npm(["install","--package-lock-only","--no-audit","--no-fund","--ignore-scripts","--json"],"EXPLICIT_QUALIFIED_SEED_RESOLVE");
 // Compatible transitives only; no force, no root-version drift and
 // no permission to accept a nonzero final audit.
 npm(["audit","fix","--package-lock-only","--ignore-scripts","--no-fund","--json"],"COMPATIBLE_TRANSITIVE_AUDIT_FIX",[0,1]);
 if(!same(read(join(here,"package.json")),probe))throw Error("RESOLVER_ROOT_DRIFT");
 const solved=read(join(here,"package-lock.json"));
 if(solved.lockfileVersion!==3||!same(solved.packages[""].dependencies,manifest.dependencies)||!same(solved.packages[""].devDependencies,manifest.devDependencies))throw Error("SOLVED_ROOT");
 // Validate the direct versions using the semver already bundled with
 // the isolated npm resolver, without adding another project dependency.
 const semver=createRequire(process.env.D05_RESOLVER_CLI)("semver");
 for(const group of ["dependencies","devDependencies"])for(const [name,range] of Object.entries(manifest[group])){
  const key="node_modules/"+name,before=old.packages[key]?.version,after=solved.packages[key]?.version;
  if(!before||!after||!semver.valid(before)||!semver.valid(after)||!semver.satisfies(after,range)||semver.lt(after,before)){
   console.log("D05_DIRECT_VERSION_INVALID="+name);
   throw Error("DIRECT_VERSION_INVALID");
  }
 }
 console.log("D05_DIRECT_VERSION_COMPATIBILITY=PASS");
 const fixed=structuredClone(old);
 fixed.packages={"":{...structuredClone(old.packages[""]),dependencies:manifest.dependencies,devDependencies:manifest.devDependencies}};
 for(const [key,row] of Object.entries(solved.packages)){
  if(!key)continue;
  const prior=old.packages[key];
  const cleaned=structuredClone(row);delete cleaned.funding;
  if(prior){
   const priorClean=structuredClone(prior);delete priorClean.funding;
   if(same(cleaned,priorClean)){fixed.packages[key]=prior;continue;}
  }
  fixed.packages[key]=cleaned;
 }
 // The current resolver must no longer require either worker emulation or
 // the old h3 alias. Reject a graph that silently restores them.
 const obsolete=["wrangler","miniflare","workerd","h3-v2","@tanstack/zod-adapter"];
 const legacy=Object.entries(fixed.packages).filter(([key,row])=>key&&obsolete.some(p=>key.endsWith("/"+p)||["dependencies","optionalDependencies"].some(group=>Object.hasOwn(row[group]??{},p))));
 if(legacy.length){console.log("D05_OBSOLETE_GRAPH_RECORDS="+legacy.length);throw Error("OBSOLETE_GRAPH_REMAINS");}
 console.log("D05_OBSOLETE_GRAPH_RECORDS=0");
 write(join(here,"package.json"),manifest);
 write(join(here,"package-lock.json"),fixed);
 const prod=dependencyAudit("prod"),all=dependencyAudit("all");
 console.log("D05_CANDIDATE_PACKAGE_COUNTS="+JSON.stringify({before:Object.keys(old.packages).length-1,after:Object.keys(fixed.packages).length-1}));
 if(prod.total||all.total)throw Error("AUDIT_NOT_ZERO");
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
 const root=structuredClone(old.packages[""]);
 for(const pkg of removals)delete root.dependencies[pkg];
 for(const pkg of removedDevRoots)delete root.devDependencies[pkg];
 for(const group of Object.keys(rootUpdates))Object.assign(root[group],rootUpdates[group]);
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
 console.log("D05_REGISTRY_PATCH_HEADER="+JSON.stringify({count:patch.length,baseBlob:blobId(old),candidateBlob:blobId(fixed),removedRoots:removals,removedDevRoots,removedOverrides,rootUpdates}));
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
