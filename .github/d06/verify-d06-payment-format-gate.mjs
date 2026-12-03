import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git",args,{encoding:"utf8"});
const read = p => JSON.parse(readFileSync(p,"utf8"));
const pin = {"schema":"IWXA_CI_ONCE/1","workflow":"d06-payment-format-gate","site":"347a0731f4dcf0a684dfe2c34912b3a62b44a5c4","siteTree":"467cb86378bca1316c4b154bbf1a943de79f1939","owner":"64144ca5493df6774dc461bcca9c848b86927505","ownerTree":"66742b7f826eee800b980e0a1f5253f024fa65e1","profile":"format-coordinates-and-schema-check","attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"764e53acbeaa7ca36374413d7edcd938f8cc9b66");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-payment-format-gate.json"]);
 assert.deepEqual(read(".github/ci-requests/d06-payment-format-gate.json"),{...pin,prepared:parent});
 const e=read(env.GITHUB_EVENT_PATH);
 assert.equal(env.GITHUB_EVENT_NAME,"push");assert.equal(e.created,false);assert.equal(e.deleted,false);assert.equal(e.forced,false);
 assert.equal(e.before,parent);assert.equal(e.after,head);assert.equal(e.ref,env.GITHUB_REF);
 console.log("D06_FORMAT_REQUEST=PASS");
} catch {console.error("D06_FORMAT_REQUEST=FAIL");process.exitCode=1;}
