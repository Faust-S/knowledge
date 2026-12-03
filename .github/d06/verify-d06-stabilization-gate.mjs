import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const pin={"schema":"IWXA_CI_ONCE/1","workflow":"d06-stabilization-gate","baseline":"8b8b0afb2201e93e8ee9c466e54584b213b4ae12","baselineTree":"be5aa997ac4015cd18c162ae1d484271d4adf335","site":"a95a8d5f091adca75cee2dc24bb3d601ba078d6c","siteTree":"1bf24c3a6e5226014a3d40572bd8d2cdd3e256f5","owner":"4f04b4480edd96dde2c8e4e6dc6214155625b0fb","ownerTree":"b9bdf2b782b4725748ce016eec4a0eddcfd8f4b1","profile":"stabilization-audited-dependencies-full-static-regression-paired-load","attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"6dc1fdf33d7c83b9498fbfbfc8ea3322d53ea6da");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-stabilization-gate.json"]);
 assert.deepEqual(read(".github/ci-requests/d06-stabilization-gate.json"),{...pin,prepared:parent});
 const e=read(env.GITHUB_EVENT_PATH);
 assert.equal(env.GITHUB_EVENT_NAME,"push");assert.equal(e.created,false);assert.equal(e.deleted,false);assert.equal(e.forced,false);
 assert.equal(e.before,parent);assert.equal(e.after,head);assert.equal(e.ref,env.GITHUB_REF);
 console.log("D06_AUDIT_REQUEST=PASS");
} catch {console.error("D06_AUDIT_REQUEST=FAIL");process.exitCode=1;}
