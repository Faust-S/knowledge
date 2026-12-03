import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git", args, {encoding:"utf8"});
const read = p => JSON.parse(readFileSync(p,"utf8"));
const pin = {"schema":"IWXA_CI_ONCE/1","workflow":"d06-payment-calendar-source-gate","site":"335bce6d99769890fc0ac1f5193251838ff36300","siteTree":"8bccd684f7b942e7f1eecd65825f3dd4af54aefc","owner":"64144ca5493df6774dc461bcca9c848b86927505","ownerTree":"66742b7f826eee800b980e0a1f5253f024fa65e1","profile":"source-only-payment-calendar","attempt":1};
try {
  const env = process.env, head = env.GITHUB_SHA, parent = git("rev-parse","HEAD^").trim();
  assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
  assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
  assert.equal(git("rev-parse","HEAD").trim(),head);
  assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
  assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"6068b170f04a509e44164dc44de22b0b77a2f72d");
  assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
  assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/d06-payment-calendar-source-gate.json"]);
  assert.deepEqual(read(".github/ci-requests/d06-payment-calendar-source-gate.json"),{...pin,prepared:parent});
  const event = read(env.GITHUB_EVENT_PATH);
  assert.equal(env.GITHUB_EVENT_NAME,"push"); assert.equal(event.created,false);
  assert.equal(event.deleted,false); assert.equal(event.forced,false);
  assert.equal(event.before,parent); assert.equal(event.after,head); assert.equal(event.ref,env.GITHUB_REF);
  console.log("D06_PAYMENT_REQUEST=PASS");
} catch { console.error("D06_PAYMENT_REQUEST=FAIL"); process.exitCode=1; }
