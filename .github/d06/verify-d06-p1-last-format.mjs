// Owner-authorized D06 CI, public knowledge only. No private bytes here.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const workflow="d06-p1-last-format";
const requestPath=".github/ci-requests/d06-p1-last-format.json";
const frozen={"schema":"IWXA_D06_T3_QUALIFICATION/1","site":"4943a4463f8f15f86471ede0bc87c0541cd7fac7","siteTree":"2549119ef81357013f2cec751a29c42c66da756b","profile":"p1-last-format-exact-leading-type-union","attempt":1,"formatRun":46411773261,"formatJob":141824232405};
const reason="Finish the remaining locked Prettier formatting; allow the exact redundant leading type-union separator only; no private output or archive delivery";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
try {
  const env=process.env, head=env.GITHUB_SHA;
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.match(head,/^[a-f0-9]{40}$/);
  assert.equal(git("rev-parse","HEAD").trim(),head);
  assert.deepEqual(read(".github/d06/d06-p1-last-format-request.json"),frozen);
  const event=read(env.GITHUB_EVENT_PATH);
  const parent=git("rev-parse","HEAD^").trim();
  const branch="refs/heads/ci/once/"+workflow+"/"+parent;
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"603bd9a0b3adf5a74a50e1a2832883d5f670eada");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",requestPath]);
  assert.deepEqual(read(requestPath),{...frozen,schema:"IWXA_CI_ONCE/1",workflow,prepared:parent,reason});
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL");process.exitCode=1; }
