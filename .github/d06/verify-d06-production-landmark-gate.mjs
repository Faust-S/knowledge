// Owner-authorized D06 CI, public knowledge only. No private bytes here.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const workflow="d06-production-landmark-gate";
const requestPath=".github/ci-requests/d06-production-landmark-gate.json";
const frozen={"site":"d07bc071ee1f98f9fac9cc2869aace676ce8fc95","siteTree":"650516c5bbdba4b7b9b09ce463ab3ddaab97de3d","owner":"4df21492e6fd92d40f483b553e2a968f455dd7b1","core":"55bce290ae6ae46504ce3952112d9ec80792b2a3","coreTree":"a47dcb97a932a9cc77b8870fdbba87bedd349ab3","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","archive":"808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964","profile":"t3-040-production-landmarks-exact","attempt":1,"ownerTree":"ad5be3ca41d55868c46bfa5e7487777fe7e0c9b7","addressedControlRun":46406793512,"addressedControlJob":141807120397,"previousFailedRun":46459589608,"schema":"IWXA_D06_T3_QUALIFICATION/1","priorExactTechnicalRun":46459589608,"priorExactTechnicalJob":141991842282};
const reason="Exact D06 integrated candidate: publication artwork cleanup, report preview, user-facing copy and transfer selection/projection corrections. Preserve every existing qualification gate and original T3 inputs. No private artifact delivery or product acceptance.";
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
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"50143c29d6f6c4e5d35b54c6f2f5ae551f8a8096");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",requestPath]);
  assert.deepEqual(read(requestPath),{...frozen,schema:"IWXA_CI_ONCE/1",workflow,prepared:parent,reason});
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL");process.exitCode=1; }
