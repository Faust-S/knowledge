// Only the pinned public recovery toolchain is sent to the advisory API.
import {readFileSync} from "node:fs";
const pkg=JSON.parse(readFileSync(new URL("./package.json",import.meta.url),"utf8"));
const lock=JSON.parse(readFileSync(new URL("./package-lock.json",import.meta.url),"utf8"));
const fail=code=>{throw Error("D01_ROUTER_PROBE_"+code)};
const allowed=new Set([...Object.keys(pkg.dependencies),...Object.keys(pkg.devDependencies),"cookie","set-cookie-parser","scheduler","esrecurse","estraverse",...Object.keys(lock.packages["node_modules/esbuild"].optionalDependencies)]);
if(lock.lockfileVersion!==3||JSON.stringify(lock.packages[""].dependencies)!==JSON.stringify(pkg.dependencies)||JSON.stringify(lock.packages[""].devDependencies)!==JSON.stringify(pkg.devDependencies)||Object.keys(lock.packages).length!==allowed.size+1)fail("LOCK");
const coordinates=[];
for(const name of [...allowed].sort()){
 const row=lock.packages["node_modules/"+name],version=row?.version,leaf=name.split("/").at(-1);
 if(!/^(?:@[a-z0-9-]+\/)?[a-z0-9-]+$/.test(name)||typeof version!=="string"||!/^\d+\.\d+\.\d+$/.test(version)||row.resolved!=="https://registry.npmjs.org/"+name+"/-/"+leaf+"-"+version+".tgz"||!/^sha512-[A-Za-z0-9+/]{86}==$/.test(row.integrity??"")||row.link||row.hasInstallScript&&name!=="esbuild")fail("LOCK_ENTRY");
 if((pkg.dependencies[name]??pkg.devDependencies[name]??version)!==version)fail("LOCK_PIN");
 for(const dep of Object.keys(row.dependencies??{}))if(!allowed.has(dep))fail("LOCK_TRANSITIVE");
 coordinates.push({name,version});
}
console.log("D01_ROUTER_PROBE_LOCK="+JSON.stringify({packages:coordinates.length}));
if(process.argv.includes("--audit")){
 const queries=coordinates.map(({name,version})=>({package:{ecosystem:"npm",name},version}));
 let pending=queries.map((query,index)=>({query,index})),rounds=0;const findings=new Map();
 while(pending.length){
  if(++rounds>5)fail("PAGINATION");
  const response=await fetch("https://api.osv.dev/v1/querybatch",{method:"POST",redirect:"error",headers:{"content-type":"application/json"},signal:AbortSignal.timeout(20000),body:JSON.stringify({queries:pending.map(x=>x.query)})});
  if(!response.ok)fail("OSV_HTTP");
  const data=await response.json();if(!Array.isArray(data?.results)||data.results.length!==pending.length)fail("OSV_RESPONSE");
  const next=[];
  for(const [i,row] of data.results.entries()){
   if(!row||Array.isArray(row)||typeof row!=="object"||Object.keys(row).some(k=>!["vulns","next_page_token"].includes(k))||row.vulns!==undefined&&!Array.isArray(row.vulns))fail("OSV_FORMAT");
   const item=pending[i];
   for(const v of row.vulns??[]){if(typeof v?.id!=="string"||!/^[A-Z][A-Za-z0-9-]{2,100}$/.test(v.id)||typeof v.modified!=="string")fail("OSV_FORMAT");findings.set(item.index+":"+v.id,{...coordinates[item.index],id:v.id})}
   if(row.next_page_token!==undefined){if(typeof row.next_page_token!=="string"||!row.next_page_token||row.next_page_token.length>4096||row.next_page_token===item.query.page_token)fail("PAGINATION");next.push({index:item.index,query:{...queries[item.index],page_token:row.next_page_token}})}
  }pending=next;
 }
 console.log("D01_ROUTER_PROBE_OSV="+JSON.stringify({checked:coordinates.length,affected:new Set([...findings.values()].map(x=>x.name+"@"+x.version)).size,advisories:findings.size}));
 for(const row of findings.values())console.log("D01_ROUTER_PROBE_ADVISORY="+JSON.stringify(row));
 if(findings.size)fail("ADVISORIES");
}
