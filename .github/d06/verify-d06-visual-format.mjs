import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const id="d06-t3-visual-format", path=".github/ci-requests/d06-t3-visual-format.json";
const fixed={"schema":"IWXA_D06_VISUAL_FORMAT/1","site":"4dde6dbad0dfb5307fc812ca8c6a557f04ec2653","siteTree":"b5e22953c5b49166442d0c061ff59c5782b02d4b","prettier":"3.9.9","targets":[{"path":"src/rules/operating-budget.ts","sha":"944f42856a20a269a95cdb8a123223b20b1841a7"},{"path":"tests/ownershipEconomics.test.mjs","sha":"3849c23d2aa9b895b77e9c0918a6d57982d47d7b","zeroAt":1866}],"profile":"two-files-format-only","purpose":"Resolve two unsupported formatting transports from completed visual source preflight 46260444362; no source, browser or release test repetition"};
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const json=p=>JSON.parse(readFileSync(p,"utf8"));
try {
  const env=process.env, head=env.GITHUB_SHA;
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.match(head,/^[a-f0-9]{40}$/);
  assert.equal(git("rev-parse","HEAD"),head);
  const parent=git("rev-parse","HEAD^"), branch="refs/heads/ci/once/"+id+"/"+parent;
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(git("rev-list","--parents","-n","1",head),head+" "+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent),parent+" "+"640fb40a04de3a592916146f66e38c708a4739cd");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",path]);
  assert.deepEqual(json(path),{...fixed,schema:"IWXA_CI_ONCE/1",workflow:id,prepared:parent});
  const event=json(env.GITHUB_EVENT_PATH);
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_VISUAL_FORMAT_ONE_SHOT=PASS");
} catch { console.error("D06_VISUAL_FORMAT_ONE_SHOT=FAIL");process.exitCode=1; }
