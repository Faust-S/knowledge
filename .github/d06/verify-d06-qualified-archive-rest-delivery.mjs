// Owner-authorized D06 CI, public knowledge only. No private bytes here.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const workflow="d06-qualified-archive-rest-delivery";
const requestPath=".github/ci-requests/d06-qualified-archive-rest-delivery.json";
const frozen={"site":"d0233f462f36a9c6458b41a436c94bda43fe515e","siteTree":"32070c4a7994f997e3738e9f41aac2f73ae51e04","core":"55bce290ae6ae46504ce3952112d9ec80792b2a3","coreTree":"a47dcb97a932a9cc77b8870fdbba87bedd349ab3","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","archive":"808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964","evidence":"c9efd9f549dd4fba129dd462a1ec58b84958d1db","packager":"32abdac07955c65f3f55086d166cbbc9c24ac3e1","retention":"be7e994af3aba9837d6ee2c3ce17373e47dd1cdc","retentionBranch":"test/2026-11-25-d06-t3-production-inputs-ready","qualifiedRun":46475926763,"qualifiedJob":142049954091,"qualifiedRequest":"57ab05d83b654d116573ead0a227da1d99f86f53","attempt":1,"profile":"t3-040-qualified-build-and-private-rest-archive-only","schema":"IWXA_D06_ARCHIVE_DELIVERY/1","retentionApiBlob":"5e1073497d77e402cd3764e4075def3ba6b82052","priorDeliveryRun":46490501145};
const reason="Owner requested continuing archive delivery. Use the official Git Data API with existing authorized DOMEN on exactly the same unprotected private branch. Actual receipt write and readback before build; stop on denial or conflict. No force, no permission changes, no public artifact, no product regression.";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
try {
  const env=process.env, head=env.GITHUB_SHA;
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.match(head,/^[a-f0-9]{40}$/);
  assert.equal(git("rev-parse","HEAD").trim(),head);
  assert.deepEqual(read(".github/d06/d06-qualified-archive-rest-delivery-request.json"),frozen);
  const event=read(env.GITHUB_EVENT_PATH);
  const parent=git("rev-parse","HEAD^").trim();
  const branch="refs/heads/ci/once/"+workflow+"/"+parent;
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"4fe4cfd7990998d5431ac092fd56bdd6f83b83fd");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",requestPath]);
  assert.deepEqual(read(requestPath),{...frozen,schema:"IWXA_CI_ONCE/1",workflow,prepared:parent,reason});
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL");process.exitCode=1; }
