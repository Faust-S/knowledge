// Private reports are never uploaded. Only fixed numeric diagnostics leave the runner.
import {readFileSync,existsSync} from "node:fs";
import {resolve,relative} from "node:path";
import {execFileSync} from "node:child_process";
const paths=execFileSync("git",["ls-files","-z"],{encoding:"utf8"}).split("\0").filter(Boolean).sort();
const ordinal=file=>typeof file==="string"?paths.indexOf(relative(process.cwd(),resolve(file)).replaceAll("\\","/"))+1:0;
// Only allowlisted route ordinals, fixed viewport ordinals and bounded geometry.
const publicRoutes=[...readFileSync("src/site-routes.ts","utf8").matchAll(/^\s*"((?:\/[A-Za-z0-9_-]+)*\/)",\s*$/gm)].map(m=>m[1].replace(/\/$/,"")||"/");
const viewports=["mobile-360","mobile-390","tablet-768","desktop-1440"];
function emitLayoutDiagnostic(spec,text){
 const clean=text.replace(/\x1b\[[0-9;]*m/g,"");
 const overflow=clean.match(/horizontal overflow \((-?\d{1,5})px\) at (mobile-360|mobile-390|tablet-768|desktop-1440) on (\/[A-Za-z0-9_/-]*)(?=\s|$)/);
 const offscreen=clean.match(/off-screen controls at (mobile-360|mobile-390|tablet-768|desktop-1440) on (\/[A-Za-z0-9_/-]*)(?=\s|$)/);
 const fallback=String(spec.title??"").match(/^GET (\/[A-Za-z0-9_/-]*)$/);
 const rawRoute=overflow?.[3]??offscreen?.[2]??fallback?.[1];
 if(!rawRoute)return;
 const route=rawRoute.replace(/\/$/,"")||"/";
 const index=publicRoutes.indexOf(route);
 if(index<0)return;
 const viewport=overflow?.[2]??offscreen?.[1];
 console.log("D06_E2E_LAYOUT="+[index+1,viewports.indexOf(viewport)+1,overflow?Number(overflow[1]):0].join(":"));
}
const masks=[/Timeout/i,/toBeVisible/,/toHaveCount/,/toHaveText|toContainText/,/toHaveValue/,/strict mode/,/overflow|off-screen/i,/console error|uncaught error/i,/status|404/i,/toEqual/,/toBeEnabled|toBeDisabled/,/navigation|net::ERR/i];
try{
 const data=JSON.parse(readFileSync(process.argv[2],"utf8"));
 for(const key of ["expected","unexpected","flaky","skipped"]){
  const n=data.stats?.[key];if(!Number.isSafeInteger(n)||n<0)throw Error("stats");
  console.log("D06_E2E_"+key.toUpperCase()+"="+n);
 }
 let failures=0;
 function walk(suites){
  for(const suite of suites??[]){
   for(const spec of suite.specs??[])for(const test of spec.tests??[])for(const result of test.results??[]){
    if(!["failed","timedOut","interrupted"].includes(result.status))continue;
    failures++;
    const e=result.errors?.[0]??result.error??{}, loc=e.location??{}, text=String(e.message??"")+" "+String(e.stack??"");
    const stack=[...text.matchAll(/((?:tests|src|scripts)\/[A-Za-z0-9_./-]+\.(?:ts|tsx|mjs)):(\d+):(\d+)/g)].find(m=>ordinal(m[1])>0);
    const values=[ordinal(spec.file),Number(spec.line??0),ordinal(loc.file)||ordinal(stack?.[1])||ordinal(spec.file),Number(loc.line??stack?.[2]??spec.line??0),Number(loc.column??stack?.[3]??spec.column??0)];
    if(values.every(Number.isSafeInteger)&&failures<=50)console.log("D06_E2E_FAILURE="+[...values,masks.map(p=>p.test(text)?"1":"0").join("")].join(":"));
    if(failures<=50&&/overflow|off-screen/i.test(text))emitLayoutDiagnostic(spec,text);
   }
   walk(suite.suites);
  }
 }
 walk(data.suites);
 console.log("D06_E2E_FAILED_RESULTS="+failures);
 if(existsSync(".reports/readability-report.json")){
  const rows=JSON.parse(readFileSync(".reports/readability-report.json","utf8"));
  let count=0;
  for(const [index,row] of rows.entries())if(!row.ok){
   count++;const text=(row.failures??[]).join(" ");
   const mask=[/multiple <h1>/,/no <h1>/,/no <main>/,/<main> body too short/,/body text/,/meta description/,/<title>/,/internal links/,/html size/].map(p=>p.test(text)?"1":"0").join("");
   console.log("D06_READABILITY_FAILURE="+[index+1,Number(row.h1_count),Number(row.main_present),Number(row.main_text_length),mask].join(":"));
  }
  console.log("D06_READABILITY_FAILED_COUNT="+count);
 }
}catch{console.log("D06_PRIVATE_REPORT_SUMMARY=FAIL");process.exitCode=1}
