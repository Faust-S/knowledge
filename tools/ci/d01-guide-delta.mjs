// Package only the already qualified additive guide delta.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const root=process.cwd(),run=process.env.GITHUB_RUN_ID,site=process.env.D01_CAPTURE_REVISION,temp=process.env.RUNNER_TEMP;
const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024});
const g=(...args)=>git(...args).toString('utf8').trim();
const sha256=b=>createHash('sha256').update(b).digest('hex');
const blob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
const evidence='docs/user-guides/CAPTURE_EVIDENCE.json',key=r=>r.guide+'/'+r.file;
function check(){
 assert.match(site,/^[0-9a-f]{40}$/);assert.match(run,/^\d+$/);
 const commit=g('rev-parse','HEAD'),tree=g('rev-parse','HEAD^{tree}');
 assert.equal(commit,readFileSync(temp+'/d01-private-commit','utf8').trim());assert.equal(g('rev-parse','HEAD^'),site);
 const count=Number(readFileSync(temp+'/d01-publish-count','utf8').trim());
 const manifest=JSON.parse(readFileSync(temp+'/d01-crops/manifest.json','utf8'));
 const permitted=new Set(Object.values(JSON.parse(process.env.D01_EXPECTED_SUITES)).flat());
 assert.ok(Array.isArray(manifest)&&[16,17,33].includes(count)&&manifest.length===count&&new Set(manifest.map(key)).size===count);
 assert.ok(manifest.every(r=>r.sourceRevision===site&&r.captureMethod==='firefox-ci'&&permitted.has(key(r))));
 const images=new Map(manifest.map(r=>['instrukcii/images/'+key(r),r]));
 const changes=g('diff','--name-status','--no-renames',site,commit).split('\n').map(l=>l.split('\t'));
 const pages=changes.filter(([s,p])=>s==='M'&&/^instrukcii\/[a-z0-9-]+\/index\.html$/.test(p));
 assert.equal(changes.length,count+pages.length+1);assert.equal(changes.filter(([s,p])=>s==='M'&&p===evidence).length,1);assert.equal(changes.filter(([s,p])=>s==='A'&&images.has(p)).length,count);
 assert.ok(pages.length===([16,17].includes(count)?2:4)&&changes.every(r=>r.length===2)&&new Set(changes.map(r=>r[1])).size===changes.length);
 const files=[];
 for(const [status,path] of changes){
  const bytes=git('show',commit+':'+path),blobSha=g('rev-parse',commit+':'+path);
  assert.equal(blob(bytes),blobSha);assert.ok(g('ls-tree',commit,'--',path).startsWith('100644 blob '+blobSha+'\t'));
  if(images.has(path))assert.equal(sha256(bytes),images.get(path).sha256);
  files.push({path,status,mode:'100644',blobSha,sha256:sha256(bytes),size:bytes.length,base64:bytes.toString('base64')});
 }
 const before=JSON.parse(git('show',site+':'+evidence)),after=JSON.parse(git('show',commit+':'+evidence));
 const old=new Map(before.map(r=>[key(r),r])),incoming=new Map(manifest.map(r=>[key(r),r]));
 assert.equal(before.length,345);assert.equal(after.length,345+count);assert.equal(new Set(after.map(key)).size,after.length);
 for(const r of after){if(old.has(key(r)))assert.deepEqual(r,old.get(key(r)));else assert.deepEqual(r,incoming.get(key(r)));}
 const passed=readFileSync(temp+'/d01-passed-suites','utf8').trim().split('\n').filter(Boolean),failed=readFileSync(temp+'/d01-failed-suites','utf8').trim().split('\n').filter(Boolean);
 const value={schema:'D01_GUIDE_DELTA/1',repository:'Faust-S/learn.iwxa.ru',branch:'work/2026-12-04-learn-0-4-2',sourceRevision:site,run,localCommit:commit,expectedTree:tree,baseTree:g('rev-parse',site+'^{tree}'),integratedBefore:345,integratedAfter:345+count,planned:564,passed,failed,manifest,files};
 const encoded=Buffer.from(JSON.stringify(value)+'\n');assert.ok(encoded.length<9*1024*1024);
 writeFileSync(resolve(temp,'d01-guide-delta.json'),encoded,{flag:'wx',mode:0o600});
 console.log('D01_PRIVATE_DELTA=PASS:'+count+':'+files.length);
}
try{check()}catch{console.log('D01_PRIVATE_DELTA=FAIL');process.exitCode=1}
