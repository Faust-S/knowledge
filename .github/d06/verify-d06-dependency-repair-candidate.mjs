import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const pin={"schema":"IWXA_CI_ONCE/1","workflow":"d06-dependency-repair-candidate","site":"8891db74b3049096546c949a05c76cbd8c0ea2fa","siteTree":"e761f8d6863f8402445b7cbfbf7f3e9a39dd6450","profile":"non-forced-dependency-repair-zod4","attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"79ce5c691dc0c220acd1e5ea61c0e522e1a72480");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-dependency-repair-candidate.json"]);
 assert.deepEqual(read(".github/ci-requests/d06-dependency-repair-candidate.json"),{...pin,prepared:parent});
 const e=read(env.GITHUB_EVENT_PATH);
 assert.equal(env.GITHUB_EVENT_NAME,"push");assert.equal(e.created,false);assert.equal(e.deleted,false);assert.equal(e.forced,false);
 assert.equal(e.before,parent);assert.equal(e.after,head);assert.equal(e.ref,env.GITHUB_REF);
 console.log("D06_DEP_REPAIR_REQUEST=PASS");
} catch {console.error("D06_DEP_REPAIR_REQUEST=FAIL");process.exitCode=1;}
