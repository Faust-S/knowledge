// Report only ordinal/source coordinates and fixed error categories, never private text.
import {readFileSync,existsSync} from "node:fs";
import {resolve,relative} from "node:path";
import {execFileSync} from "node:child_process";
const paths=execFileSync("git",["ls-files","-z"],{encoding:"utf8"}).split("\0").filter(Boolean).sort();
const ordinal=file=>{
  if(typeof file!=="string")return 0;
  const normalized=relative(process.cwd(),resolve(file)).replaceAll("\\","/");
  return paths.indexOf(normalized)+1;
};
const masks=[/Timeout/i,/toBeVisible/,/toHaveCount/,/toHaveText|toContainText/,/toHaveValue/,/strict mode/,/overflow|off-screen/i,/console error|uncaught error/i,/status|404/i,/toEqual/,/toBeEnabled|toBeDisabled/,/navigation|net::ERR/i];
try{
  const data=JSON.parse(readFileSync(process.argv[2],"utf8"));
  for(const key of ["expected","unexpected","flaky","skipped"]){
    const n=data.stats?.[key];if(!Number.isSafeInteger(n)||n<0)throw Error("invalid stats");
    console.log("D06_E2E_"+key.toUpperCase()+"="+n);
  }
  let failures=0;
  function walk(suites){
    for(const suite of suites??[]){
      for(const spec of suite.specs??[]){
        for(const test of spec.tests??[]){
          for(const result of test.results??[]){
            if(!["failed","timedOut","interrupted"].includes(result.status))continue;
            failures++;
            const error=result.errors?.[0]??result.error??{};
            const location=error.location??{};
            const text=String(error.message??"")+" "+String(error.stack??"");
            const stack=[...text.matchAll(/((?:tests|src|scripts)\/[A-Za-z0-9_./-]+\.(?:ts|tsx|mjs)):(\d+):(\d+)/g)].find(m=>ordinal(m[1])>0);
            const where=ordinal(location.file)||ordinal(stack?.[1])||ordinal(spec.file);
            const line=Number(location.line??stack?.[2]??spec.line??0);
            const col=Number(location.column??stack?.[3]??spec.column??0);
            if(failures<=50)console.log("D06_E2E_FAILURE="+[ordinal(spec.file),spec.line??0,where,line,col,masks.map(p=>p.test(text)?"1":"0").join("")].join(":"));
          }
        }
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
      console.log("D06_READABILITY_FAILURE="+[index+1,row.h1_count,Number(row.main_present),row.main_text_length,mask].join(":"));
    }
    console.log("D06_READABILITY_FAILED_COUNT="+count);
  }
}catch{console.log("D06_PRIVATE_REPORT_SUMMARY=FAIL");process.exitCode=1}
