import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git",args,{encoding:"utf8"});
const read = p => JSON.parse(readFileSync(p,"utf8"));
const pin = {"schema":"IWXA_CI_ONCE/1","workflow":"d06-payment-format-gate","site":"1fe5bba1e7e819340c08b83b2d0518bb60d59923","siteTree":"4566688c4329f2f8936170abad0fdfd0a3863cf0","owner":"2e073dc146778c3f38e6d162efce41c73a4303d0","ownerTree":"d5c530120384e9e1f327ee13a28781a8b7dbc91d","profile":"format-coordinates-and-schema-check","attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"5844bb87336bb6bca6f81df6ddfb8731fc26ef68");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-payment-format-gate.json"]);
 assert.deepEqual(read(".github/ci-requests/d06-payment-format-gate.json"),{...pin,prepared:parent});
 const e=read(env.GITHUB_EVENT_PATH);
 assert.equal(env.GITHUB_EVENT_NAME,"push");assert.equal(e.created,false);assert.equal(e.deleted,false);assert.equal(e.forced,false);
 assert.equal(e.before,parent);assert.equal(e.after,head);assert.equal(e.ref,env.GITHUB_REF);
 console.log("D06_FORMAT_REQUEST=PASS");
} catch {console.error("D06_FORMAT_REQUEST=FAIL");process.exitCode=1;}
