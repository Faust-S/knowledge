import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git",args,{encoding:"utf8"});
const read = p => JSON.parse(readFileSync(p,"utf8"));
const pin = {"schema":"IWXA_CI_ONCE/1","workflow":"d06-payment-format-gate","site":"32ff80340f0b63084a9a142c546877d412cc2e28","siteTree":"e4cbb6faf605f198dc61d5c600715cb92d5de9de","owner":"4f04b4480edd96dde2c8e4e6dc6214155625b0fb","ownerTree":"b9bdf2b782b4725748ce016eec4a0eddcfd8f4b1","profile":"format-coordinates-and-schema-check","attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"eeb8fcfb4a809b7faf109b0e8507b81d98400377");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-payment-format-gate.json"]);
 assert.deepEqual(read(".github/ci-requests/d06-payment-format-gate.json"),{...pin,prepared:parent});
 const e=read(env.GITHUB_EVENT_PATH);
 assert.equal(env.GITHUB_EVENT_NAME,"push");assert.equal(e.created,false);assert.equal(e.deleted,false);assert.equal(e.forced,false);
 assert.equal(e.before,parent);assert.equal(e.after,head);assert.equal(e.ref,env.GITHUB_REF);
 console.log("D06_FORMAT_REQUEST=PASS");
} catch {console.error("D06_FORMAT_REQUEST=FAIL");process.exitCode=1;}
