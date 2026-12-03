import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const pin={"schema":"IWXA_CI_ONCE/1","workflow":"d06-item-history-release-gate","site":"bbe227d77ddf9ce20206322865ccd19109e71be2","siteTree":"77132901173a1f01023c8e22c8f9bbbc850c1997","owner":"aa252933664ee6245b69bce99524b34db52c27e6","ownerTree":"e2bcb9fa56fc5db3e443256eacc07094b50dc4d4","core":"55bce290ae6ae46504ce3952112d9ec80792b2a3","coreTree":"a47dcb97a932a9cc77b8870fdbba87bedd349ab3","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","archive":"808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964","profile":"item-history-early-source-targeted-full-original-t3","previousEngineeringRun":47142802580,"attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(env.GITHUB_EVENT_NAME,"push");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"7cdd9c1af18c75daec77027cdac793d0badfe882");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/"+pin.workflow+".json"]);
 assert.deepEqual(read(".github/ci-requests/"+pin.workflow+".json"),{...pin,prepared:parent});
 const event=read(env.GITHUB_EVENT_PATH);
 assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
 assert.equal(event.before,parent);assert.equal(event.after,head);assert.equal(event.ref,env.GITHUB_REF);
 assert.equal(event.head_commit?.id,head);
 console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL"); process.exitCode=1; }
