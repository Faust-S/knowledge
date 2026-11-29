// Owner-authorized D06 CI, public knowledge only. No private bytes here.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const workflow="d06-t3-release-gate";
const requestPath=".github/ci-requests/d06-t3-release-gate.json";
const frozen={"schema":"IWXA_D06_T3_QUALIFICATION/1","site":"4c19253a884eb6fe6a27dd0e7b68c534cd6c8ed8","siteTree":"9f4ff5b94533b10e5e30b19223a0824d477c46bb","owner":"79a659e09f909c12033f5edc78b0d0db4dd137c2","core":"55bce290ae6ae46504ce3952112d9ec80792b2a3","coreTree":"a47dcb97a932a9cc77b8870fdbba87bedd349ab3","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","archive":"808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964","profile":"t3-040-p0-home-recipient-full-static-native-exchange","attempt":25};
const reason="Qualify corrected history regression and collect independent static and native browser outcomes in one exact P0 run; no release before all gates pass";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
try {
  const env=process.env, head=env.GITHUB_SHA;
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.match(head,/^[a-f0-9]{40}$/);
  assert.equal(git("rev-parse","HEAD").trim(),head);
  assert.deepEqual(read(".github/d06/t3-release-request.json"),frozen);
  const event=read(env.GITHUB_EVENT_PATH);
  const parent=git("rev-parse","HEAD^").trim();
  const branch="refs/heads/ci/once/"+workflow+"/"+parent;
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"9c8e72a8673c1101f9546c3115ef8e9df98d4408");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",requestPath]);
  assert.deepEqual(read(requestPath),{...frozen,schema:"IWXA_CI_ONCE/1",workflow,prepared:parent,reason});
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL");process.exitCode=1; }
