// Verify that the four former mirror URLs refer to the original npm archives.
// Read the private lock without exporting it, package paths, or hashes.
import {readFileSync} from "node:fs";
const lock=JSON.parse(readFileSync("package-lock.json","utf8"));
const expected=["@epic-web/invariant","@fontsource/fraunces","@fontsource/manrope","cross-env"];
let verified=0;
try{
 for(const name of expected){
  const row=lock.packages["node_modules/"+name];
  if(!row||!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(row.version))throw Error("LOCK");
  const url="https://registry.npmjs.org/"+encodeURIComponent(name)+"/"+encodeURIComponent(row.version);
  const response=await fetch(url,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error("REGISTRY");
  const result=await response.json();
  if(result.name!==name||result.version!==row.version||result.dist?.integrity!==row.integrity||result.dist?.tarball!==row.resolved)throw Error("IDENTITY");
  verified++;
 }
 console.log("D04_REGISTRY_ORIGIN=PASS;VERIFIED="+verified);
}catch(e){
 console.log("D04_REGISTRY_ORIGIN=FAIL;VERIFIED="+verified);
 process.exitCode=1;
}
