import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git", args, {encoding:"utf8"});
const read = p => JSON.parse(readFileSync(p,"utf8"));
const pin = {"schema":"IWXA_CI_ONCE/1","workflow":"d06-payment-calendar-source-gate","site":"052e5cb831a98c2632a69bb14fa41714c06638d3","siteTree":"cb88ab986a7cf43f911747b82507bdbca0d437ed","owner":"4c5e722a95e819eb15b8777d46a245217d1bfe42","ownerTree":"bede7a8482fbf3dc4b2dfa9ac4ad63e7542a2e23","profile":"source-only-payment-calendar","attempt":1};
try {
  const env = process.env, head = env.GITHUB_SHA, parent = git("rev-parse","HEAD^").trim();
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.equal(git("rev-parse","HEAD").trim(),head);
  assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"e7182efa29bcfb21a1aee8b021b62b3821ae3b51");
  assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-payment-calendar-source-gate.json"]);
  assert.deepEqual(read(".github/ci-requests/d06-payment-calendar-source-gate.json"),{...pin,prepared:parent});
  const event = read(env.GITHUB_EVENT_PATH);
  assert.equal(env.GITHUB_EVENT_NAME,"push"); assert.equal(event.created,false);
  assert.equal(event.deleted,false); assert.equal(event.forced,false);
  assert.equal(event.before,parent); assert.equal(event.after,head); assert.equal(event.ref,env.GITHUB_REF);
  console.log("D06_PAYMENT_REQUEST=PASS");
} catch { console.error("D06_PAYMENT_REQUEST=FAIL"); process.exitCode=1; }
