// Registry-only metadata restoration, no version changes or lifecycle scripts.
// Public output contains only bounded opaque record IDs and npm SRI values.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
const site=resolve(process.argv[2]||"");
const dir=mkdtempSync(join(tmpdir(),"d04-registry-integrity-"));
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const write=(p,value)=>writeFileSync(p,JSON.stringify(value,null,2)+"\n");
const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const json=v=>JSON.stringify(canonical(v));
const blobId=value=>{const data=Buffer.from(json(value));return createHash("sha1").update("blob "+data.length+"\0").update(data).digest("hex");};
const keyId=path=>{let h=14695981039346656037n;for(let i=0;i<path.length;i++)h=((h^BigInt(path.charCodeAt(i)))*1099511628211n)&((1n<<64n)-1n);return h.toString(16).padStart(16,"0");};
const pkgId=/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/;
const release=/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/;
const sri=/^sha512-[A-Za-z0-9+/]{86}==$/;
const origin="https://registry.npmjs.org/";
const tarball=(name,version)=>origin+name+"/-/"+name.split("/").at(-1)+"-"+version+".tgz";
const npm=(args,code)=>{
 const result=spawnSync("npm",args,{cwd:dir,encoding:"utf8",maxBuffer:16*1024*1024,timeout:300000,env:{...process.env,npm_config_registry:origin,npm_config_ignore_scripts:"true",npm_config_fetch_retries:"1",npm_config_fetch_timeout:"30000",npm_config_loglevel:"error"}});
 if(result.status!==0)throw Error(code);
 return result.stdout;
};
async function registry(name,version){
 if(!pkgId.test(name)||!release.test(version))throw Error("REGISTRY_ID");
 for(let attempt=0;attempt<3;attempt++){
  try{
   const response=await fetch(origin+encodeURIComponent(name)+"/"+encodeURIComponent(version),{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error("REGISTRY_RESPONSE");
   const data=await response.json();
   if(data.name!==name||data.version!==version||data.dist?.tarball!==tarball(name,version)||!sri.test(data.dist?.integrity??""))throw Error("REGISTRY_METADATA");
   return data.dist.integrity;
  }catch(e){if(attempt===2)throw Error(e?.message==="REGISTRY_METADATA"?"REGISTRY_METADATA":"REGISTRY_RESPONSE");}
 }
}
try{
 const old=read(join(site,"package-lock.json")),manifest=read(join(site,"package.json"));
 if(old.lockfileVersion!==3||!old.packages?.[""]||json(old.packages[""].dependencies)!==json(manifest.dependencies)||json(old.packages[""].devDependencies)!==json(manifest.devDependencies))throw Error("LOCK_ROOT");
 const rows=Object.entries(old.packages).filter(([k,v])=>k&&!v.inBundle&&!v.integrity);
 if(!rows.length||rows.length>600||rows.some(([k,v])=>v.resolved||v.name||v.link||!pkgId.test(k.split("node_modules/").at(-1))||!release.test(v.version)))throw Error("UNEXPECTED_RECORDS");
 const ids=new Set(Object.keys(old.packages).filter(Boolean).map(keyId));
 if(ids.size!==Object.keys(old.packages).length-1)throw Error("KEY_COLLISION");
 const patches=[],candidate=structuredClone(old),memo=new Map();
 let cursor=0;
 async function worker(){
  for(;;){
   const i=cursor++;if(i>=rows.length)return;
   const [key,row]=rows[i],name=key.split("node_modules/").at(-1),version=row.version,id=name+"@"+version;
   if(!memo.has(id))memo.set(id,registry(name,version));
   const integrity=await memo.get(id);
   candidate.packages[key].integrity=integrity;candidate.packages[key].resolved=tarball(name,version);
   patches.push([keyId(key),integrity]);
  }
 }
 await Promise.all(Array.from({length:12},worker));
 if(patches.length!==rows.length||Object.entries(candidate.packages).some(([k,v])=>k&&!v.inBundle&&!v.integrity))throw Error("MISSING_INTEGRITY");
 // Check exact reconstruction by removing only the newly obtained fields.
 const restored=structuredClone(candidate);
 for(const [key] of rows){delete restored.packages[key].integrity;delete restored.packages[key].resolved;}
 if(json(restored)!==json(old))throw Error("LOCK_CHANGED");
 write(join(dir,"package.json"),manifest);write(join(dir,"package-lock.json"),candidate);
 npm(["ci","--ignore-scripts","--no-fund","--no-audit","--include=dev"],"NPM_CI");
 if(json(read(join(dir,"package-lock.json")))!==json(candidate))throw Error("NPM_CI_CHANGED_LOCK");
 for(const scope of ["prod","all"]){
  const a=JSON.parse(npm(["audit","--json",...(scope==="prod"?["--omit=dev"]:[])],"NPM_AUDIT"));
  if(a.metadata?.vulnerabilities?.total!==0||Object.keys(a.vulnerabilities??{}).length!==0)throw Error("NPM_AUDIT_RESULT");
  console.log("D04_INTEGRITY_AUDIT="+scope+";TOTAL=0");
 }
 console.log("D04_INTEGRITY_NPM_CI=PASS");
 patches.sort((a,b)=>a[0].localeCompare(b[0]));
 console.log("D04_INTEGRITY_HEADER="+JSON.stringify({count:patches.length,baseBlob:blobId(old),candidateBlob:blobId(candidate),uniqueRegistryVersions:memo.size}));
 for(const row of patches)console.log("D04_INTEGRITY_PATCH="+JSON.stringify(row));
 console.log("D04_INTEGRITY_PATCH=COMPLETE");
}catch(error){
 const code=error?.message;
 console.log("D04_INTEGRITY=FAIL;CODE="+(/^[A-Z_]+$/.test(code)?code:"UNCLASSIFIED"));
 process.exitCode=1;
}finally{rmSync(dir,{recursive:true,force:true})}
