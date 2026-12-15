// Restricted private guide publication. No image bytes or credentials in logs.
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const repository="Faust-S/learn.iwxa.ru";
const branch="heads/work/2026-12-04-learn-0-4-2";
const endpoint="repos/"+repository;
const evidence="docs/user-guides/CAPTURE_EVIDENCE.json";
const base=process.env.D01_CAPTURE_REVISION;
const mode=process.argv[2];
function requireThat(test,code){if(!test)throw Error(code);}
function git(...args){
 const p=spawnSync("git",args,{maxBuffer:32*1024*1024,timeout:30000});
 requireThat(p.status===0,"GIT_READ");return p.stdout;
}
function g(...args){return git(...args).toString("utf8").trim();}
function api(stage,method,path,body){
 const args=["api","--method",method,"-H","Accept: application/vnd.github+json","-H","X-GitHub-Api-Version: 2022-11-28",endpoint+path];
 if(body!==undefined)args.push("--input","-");
 const p=spawnSync("gh",args,{input:body===undefined?undefined:JSON.stringify(body),encoding:"utf8",timeout:60000,maxBuffer:32*1024*1024,env:{...process.env,GH_PROMPT_DISABLED:"1"}});
 if(p.status!==0){
  const err=String(p.stderr||"");
  const status=err.match(/\bHTTP\s+([1-5][0-9]{2})\b/i)?.[1];
  const reason=/protected branch|branch protection|repository rule|GH013/i.test(err)?"BRANCH_RULE":/Resource not accessible by integration|permission|forbidden/i.test(err)?"PERMISSION":/non.fast.forward|reference update failed/i.test(err)?"REF_CONFLICT":p.error?.code==="ETIMEDOUT"?"TIMEOUT":"REQUEST";
  console.log("D01_PRIVATE_API_FAILURE="+stage+":"+(status?"HTTP_"+status:reason));
  throw Error("REMOTE_"+stage);
 }
 try{return JSON.parse(p.stdout)}catch{throw Error("RESPONSE_"+stage);}
}
function remoteBase(){
 const r=api("repository","GET","");
 requireThat(r.full_name===repository&&r.private===true&&r.permissions?.push===true,"DESTINATION");
 const ref=api("read_ref","GET","/git/ref/"+branch);
 requireThat(ref.ref==="refs/"+branch&&ref.object?.type==="commit"&&ref.object.sha===base,"BASE_CHANGED");
 return ref;
}
function createBlob(bytes,expected){
 const sha=createHash("sha1").update(Buffer.from("blob "+bytes.length+"\0")).update(bytes).digest("hex");
 requireThat(sha===expected,"LOCAL_BLOB");
 const r=api("create_blob","POST","/git/blobs",{content:bytes.toString("base64"),encoding:"base64"});
 requireThat(r.sha===sha,"REMOTE_BLOB");
 return r.sha;
}
function updateRef(sha){
 const r=api("update_ref","PATCH","/git/refs/"+branch,{sha,force:false});
 requireThat(r.ref==="refs/"+branch&&r.object?.sha===sha,"REF_RESPONSE");
 const reread=api("verify_ref","GET","/git/ref/"+branch);
 requireThat(reread.ref==="refs/"+branch&&reread.object?.sha===sha,"REF_READBACK");
}
try{
 requireThat(/^[0-9a-f]{40}$/.test(base||"")&&typeof process.env.GH_TOKEN==="string"&&process.env.GH_TOKEN.length>0,"INPUT");
 requireThat(mode==="preflight"||mode==="publish","MODE");
 remoteBase();
 if(mode==="preflight"){
  requireThat(g("rev-parse","HEAD")===base,"LOCAL_BASE");
  // Prove real Git-data write access using the exact bytes of an existing blob.
  // Rewriting an identical blob does not create a new file, tree or commit.
  createBlob(git("show",base+":"+evidence),g("rev-parse",base+":"+evidence));
  console.log("D01_PRIVATE_API_BLOB_WRITE=PASS");
  // Confirm ref-write permission without moving the ref.
  remoteBase();updateRef(base);
  console.log("D01_PRIVATE_API_PREFLIGHT=PASS");
 }else{
  const local=g("rev-parse","HEAD"),tree=g("rev-parse","HEAD^{tree}"),baseTree=g("rev-parse",base+"^{tree}");
  requireThat(g("rev-parse","HEAD^")===base,"LOCAL_PARENT");
  const actual=readFileSync(process.env.RUNNER_TEMP+"/d01-private-commit","utf8").trim();
  requireThat(local===actual,"LOCAL_COMMIT");
  const manifest=JSON.parse(readFileSync(process.env.RUNNER_TEMP+"/d01-crops/manifest.json","utf8"));
  const count=Number(readFileSync(process.env.RUNNER_TEMP+"/d01-publish-count","utf8").trim());
  const allowed=JSON.parse(process.env.D01_EXPECTED_SUITES);
  const permitted=new Set(Object.values(allowed).flat());
  const expectedImages=new Set(manifest.map(r=>"instrukcii/images/"+r.guide+"/"+r.file));
  requireThat(Array.isArray(manifest)&&manifest.length===count&&count>=1&&count<=13&&expectedImages.size===count&&manifest.every(r=>r.sourceRevision===base&&r.captureMethod==="firefox-ci"&&permitted.has(r.guide+"/"+r.file)),"INVENTORY");
  const changes=g("diff","--name-status","--no-renames",base,local).split("\n").map(x=>x.split("\t"));
  requireThat(changes.every(x=>x.length===2)&&new Set(changes.map(x=>x[1])).size===changes.length,"CHANGE_LIST");
  const images=new Set(changes.filter(([s,p])=>s==="A"&&expectedImages.has(p)).map(x=>x[1]));
  const pages=changes.filter(([s,p])=>s==="M"&&/^instrukcii\/[a-z0-9-]+\/index\.html$/.test(p));
  requireThat(images.size===count&&changes.filter(([s,p])=>s==="M"&&p===evidence).length===1&&pages.length>=1&&pages.length<=5&&changes.length===images.size+pages.length+1,"CHANGE_SCOPE");
  const entries=[];
  for(const [,path] of changes){
   const sha=g("rev-parse",local+":"+path);
   requireThat(/^[0-9a-f]{40}$/.test(sha)&&g("ls-tree",local,"--",path).startsWith("100644 blob "+sha+"\t"),"FILE_MODE");
   const bytes=git("cat-file","blob",sha);
   createBlob(bytes,sha);entries.push({path,mode:"100644",type:"blob",sha});
  }
  console.log("D01_PRIVATE_API_BLOBS="+entries.length);
  const t=api("create_tree","POST","/git/trees",{base_tree:baseTree,tree:entries});
  requireThat(t.sha===tree,"TREE_IDENTITY");
  console.log("D01_PRIVATE_REMOTE_TREE="+tree);
  const c=api("create_commit","POST","/git/commits",{message:"Integrate verified original Firefox guide fragments 044-052",tree,parents:[base]});
  requireThat(/^[0-9a-f]{40}$/.test(c.sha||"")&&c.tree?.sha===tree&&c.parents?.length===1&&c.parents[0].sha===base,"COMMIT_IDENTITY");
  console.log("D01_PRIVATE_REMOTE_COMMIT="+c.sha);
  const check=api("read_commit","GET","/git/commits/"+c.sha);
  requireThat(check.sha===c.sha&&check.tree?.sha===tree&&check.parents?.length===1&&check.parents[0].sha===base,"COMMIT_READBACK");
  console.log("D01_PRIVATE_REMOTE_COMMIT_VERIFIED=PASS");
  // If this fails, the remote commit is already stored and can be recovered
  // through a separately authorized branch update. Never force the ref.
  remoteBase();updateRef(c.sha);
  console.log("D01_PRIVATE_PUSH=PASS");
  console.log("D01_PRIVATE_INTEGRATED="+count);
  console.log("D01_PRIVATE_BRANCH_HEAD="+c.sha);
 }
}catch(e){
 const code=String(e?.message||"");
 console.log("D01_PRIVATE_API=FAIL:"+( /^[A-Z][A-Z0-9_]{0,80}$/.test(code)?code:"INTERNAL"));
 process.exitCode=1;
}
