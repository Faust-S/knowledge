// Owner-authorized D06 CI, public knowledge only. No private bytes here.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const workflow="d06-production-landmark-gate";
const requestPath=".github/ci-requests/d06-production-landmark-gate.json";
const frozen={"site":"d0233f462f36a9c6458b41a436c94bda43fe515e","siteTree":"32070c4a7994f997e3738e9f41aac2f73ae51e04","owner":"4df21492e6fd92d40f483b553e2a968f455dd7b1","core":"55bce290ae6ae46504ce3952112d9ec80792b2a3","coreTree":"a47dcb97a932a9cc77b8870fdbba87bedd349ab3","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","archive":"808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964","profile":"t3-040-production-landmarks-exact","attempt":1,"ownerTree":"ad5be3ca41d55868c46bfa5e7487777fe7e0c9b7","addressedControlRun":46406793512,"addressedControlJob":141807120397,"previousFailedRun":46468735208,"schema":"IWXA_D06_T3_QUALIFICATION/1","priorExactTechnicalRun":46468735208,"priorExactTechnicalJob":142024476629};
const reason="Exact D06 release correction after functional qualification 46468735208: fix all recorded lint diagnostics, remove duplicate report records, and qualify selection context. Preserve every required gate on success; stop before redundant lengthy builds if source check fails. No private artifact delivery or product acceptance.";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
try {
  const env=process.env, head=env.GITHUB_SHA;
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.match(head,/^[a-f0-9]{40}$/);
  assert.equal(git("rev-parse","HEAD").trim(),head);
  assert.deepEqual(read(".github/d06/d06-production-landmark-gate-request.json"),frozen);
  const event=read(env.GITHUB_EVENT_PATH);
  const parent=git("rev-parse","HEAD^").trim();
  const branch="refs/heads/ci/once/"+workflow+"/"+parent;
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"720d0f7c8d4ce80bbdb6bd40344953a7bbf0e676");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",requestPath]);
  assert.deepEqual(read(requestPath),{...frozen,schema:"IWXA_CI_ONCE/1",workflow,prepared:parent,reason});
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL");process.exitCode=1; }
