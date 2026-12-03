import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const pin={"schema":"IWXA_CI_ONCE/1","workflow":"d06-engineering-release-gate","site":"c69ded21bde6b1bd84adddbef46171e6f88fd34f","siteTree":"62dd77587ff69f826970f10dc7befe1acaa7603d","owner":"4df21492e6fd92d40f483b553e2a968f455dd7b1","ownerTree":"ad5be3ca41d55868c46bfa5e7487777fe7e0c9b7","payment":"4f04b4480edd96dde2c8e4e6dc6214155625b0fb","paymentTree":"b9bdf2b782b4725748ce016eec4a0eddcfd8f4b1","core":"55bce290ae6ae46504ce3952112d9ec80792b2a3","coreTree":"a47dcb97a932a9cc77b8870fdbba87bedd349ab3","assistant":"c9d83058f0b84f150379038819f3db7c680ce537","archive":"808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964","profile":"engineering-release-126-static-original-t3-offline-exchange-production-dist","previousEngineeringRun":47109384710,"attempt":1};
try {
 const env=process.env,head=env.GITHUB_SHA,parent=git("rev-parse","HEAD^").trim();
 assert.equal(env.GITHUB_REPOSITORY,"Faust-S/knowledge");
 assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
 assert.equal(env.GITHUB_EVENT_NAME,"push");
 assert.equal(git("rev-parse","HEAD").trim(),head);
 assert.equal(env.GITHUB_REF,"refs/heads/ci/once/"+pin.workflow+"/"+parent);
 assert.equal(git("rev-list","--parents","-n","1",parent).trim(),parent+" "+"6dc1fdf33d7c83b9498fbfbfc8ea3322d53ea6da");
 assert.equal(git("rev-list","--parents","-n","1",head).trim(),head+" "+parent);
 assert.deepEqual(git("diff","--name-status","-z","--no-renames",parent,head).split("\0").filter(Boolean),["A",".github/ci-requests/"+pin.workflow+".json"]);
 assert.deepEqual(read(".github/ci-requests/"+pin.workflow+".json"),{...pin,prepared:parent});
 const event=read(env.GITHUB_EVENT_PATH);
 assert.equal(event.created,false);assert.equal(event.deleted,false);assert.equal(event.forced,false);
 assert.equal(event.before,parent);assert.equal(event.after,head);assert.equal(event.ref,env.GITHUB_REF);
 assert.equal(event.head_commit?.id,head);
 console.log("D06_ONE_SHOT_REQUEST=PASS");
} catch { console.error("D06_ONE_SHOT_REQUEST=FAIL"); process.exitCode=1; }
