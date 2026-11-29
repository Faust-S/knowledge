import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const id="d06-t3-visual-preflight", path=".github/ci-requests/d06-t3-visual-preflight.json";
const fixed={"schema":"IWXA_D06_VISUAL_PREFLIGHT/1","site":"4dde6dbad0dfb5307fc812ca8c6a557f04ec2653","siteTree":"b5e22953c5b49166442d0c061ff59c5782b02d4b","owner":"cae777b0e0cd27018dc8f1575cc503c01d533753","ownerTree":"96e0270da4364e38068f952e8e32890a745d73e8","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","profile":"format-coordinates-and-source-regression","purpose":"Prepare exact formatted visual D06 candidate without browser installation or production retention; preserve full release qualification for the committed tree"};
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const json=p=>JSON.parse(readFileSync(p,"utf8"));
try {
  const env=process.env, head=env.GITHUB_SHA;
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.match(head,/^[a-f0-9]{40}$/);
  assert.equal(git("rev-parse","HEAD"),head);
  const parent=git("rev-parse","HEAD^");
  const branch="refs/heads/ci/once/"+id+"/"+parent;
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(git("rev-list","--parents","-n","1",head),head+" "+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent),parent+" "+"f5c9ba39387247b98898c78179c822a1a47f061f");
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",path]);
  assert.deepEqual(json(path),{...fixed,schema:"IWXA_CI_ONCE/1",workflow:id,prepared:parent});
  const event=json(env.GITHUB_EVENT_PATH);
  if(env.GITHUB_EVENT_NAME==="push"){
    assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
    assert.equal(event.after,head);assert.equal(event.before,parent);assert.equal(event.ref,branch);
    assert.equal(event.head_commit?.id,head);
  } else assert.equal(env.GITHUB_EVENT_NAME,"workflow_dispatch");
  console.log("D06_VISUAL_ONE_SHOT=PASS");
} catch { console.error("D06_VISUAL_ONE_SHOT=FAIL");process.exitCode=1; }
