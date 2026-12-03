import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git",args,{encoding:"utf8"});
const read = p => JSON.parse(readFileSync(p,"utf8"));
const pin = {"schema":"IWXA_CI_ONCE/1","workflow":"d06-payment-format-gate","site":"4cad102454f6829d96777276cbb9a0efb7f9582d","siteTree":"c1030e4174cc7cfca7bf1a3289130273f8169323","owner":"a9de33d52097ac6d82b3b85d3c525525357de7a6","ownerTree":"049defa6b273815b20ccd1ed0d137f0ffcbe47f2","profile":"format-coordinates-and-schema-check","attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"6068b170f04a509e44164dc44de22b0b77a2f72d");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-payment-format-gate.json"]);
 assert.deepEqual(read(".github/ci-requests/d06-payment-format-gate.json"),{...pin,prepared:parent});
 const e=read(env.GITHUB_EVENT_PATH);
 assert.equal(env.GITHUB_EVENT_NAME,"push");assert.equal(e.created,false);assert.equal(e.deleted,false);assert.equal(e.forced,false);
 assert.equal(e.before,parent);assert.equal(e.after,head);assert.equal(e.ref,env.GITHUB_REF);
 console.log("D06_FORMAT_REQUEST=PASS");
} catch {console.error("D06_FORMAT_REQUEST=FAIL");process.exitCode=1;}
