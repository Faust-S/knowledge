import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';

const sourcePath=resolve(process.argv[2]||fileURLToPath(new URL('./d02-retain-private-inputs-040-qualified.mjs',import.meta.url)));
const source=readFileSync(sourcePath,'utf8');
const expectedBlob='f1f8ce66cbb629a95b70a022ca79576a7d97cd0f';
const originalCandidate='5bfd78f9101beb874e17721a72b9879e97b9c81e';
const originalArchive='808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964';
const root='runtime/t3-platform/0.4.0/';
const ref='refs/heads/work/2026-11-29-club-t3-040-prepared-inputs';
const prefix='https://api.github.com/repos/Faust-S/club.iwxa.ru';
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex'),expectedBlob);

async function fixture(mode='retain',fault=''){
 const tmp=mkdtempSync(join(tmpdir(),'d02-retention-qa-'));
 const local=join(tmp,'site'),remote=join(tmp,'remote.git'),index=join(tmp,'remote.index');
 mkdirSync(local);const git=(cwd,args,{input,encoding='utf8',extraEnv={}}={})=>execFileSync('git',['-c','user.name=D02 synthetic test','-c','user.email=d02-test@example.invalid','-c','core.autocrlf=false',...args],{cwd,input,encoding,maxBuffer:32*1024*1024,stdio:['pipe','pipe','pipe'],env:{...process.env,GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_CONFIG_NOSYSTEM:'1',...extraEnv}});
 const put=(p,b)=>{const full=join(local,p);mkdirSync(dirname(full),{recursive:true});writeFileSync(full,b);};
 const read=(args,opts)=>git(remote,args,opts);const originalCwd=process.cwd(),originalFetch=globalThis.fetch,originalArg=process.argv[2],originalToken=process.env.GH_TOKEN,originalRun=process.env.GITHUB_RUN_ID,originalExit=process.exitCode,originalLog=console.log;
 const logs=[],calls=[];let commitWriteCount=0,refWrites=0,treeWrites=0,blobWrites=0,competing=null;
 try{
  git(local,['init','-q']);
  const archive=Buffer.from([0x50,0x4b,0,255,12,10]); // synthetic bytes, not a release ZIP
  const digest=sha(archive);put(root+'release.json',JSON.stringify({version:'0.4.0',archiveSha256:digest}));
  put('source.txt','immutable source\n');git(local,['add','.']);git(local,['commit','-qm','fixture source']);
  const candidate=git(local,['rev-parse','HEAD']).trim(),parentTree=git(local,['rev-parse','HEAD^{tree}']).trim();
  git(tmp,['clone','--bare','-q',local,remote]);read(['update-ref',ref,candidate]);
  const rows=(folder,entries)=>entries.map(([path,content])=>{const b=Buffer.from(content);put(root+folder+'/'+path,b);return {path,bytes:b.length,sha256:sha(b)}});
  const host=rows('club-host',[
   ...Array.from({length:7},(_,i)=>['assets/chunk-'+i+'.js','/*'+String(i).repeat(780000)+'*/\n']),
   ['assets/unicode.js','\ufeff// \u0422\u0435\u0441\u0442\n'],['assets/large.js','x'.repeat(1049000)],['assets/binary.wasm',Buffer.from([0,255,1,10])]
  ]);
  const support=rows('kernel-support',[['runtime.js','export const synthetic=1;\n']]);
  put(root+'club-host/club-t3-host-input.json',JSON.stringify({schema:'IWXA_CLUB_COMPILED_HOST_INPUT/1',state:'SOURCE_BUILD_NOT_PRODUCT_ACCEPTED',sourceCommit:'55bce290ae6ae46504ce3952112d9ec80792b2a3',assistant:{sourceCommit:'c9d83058f0b84f150379038819f3db7c680ce537',webllm:'0.2.87'},files:host}));
  put(root+'kernel-support/club-kernel-support.json',JSON.stringify({schema:'IWXA_CLUB_LOCAL_KERNEL_SUPPORT/1',state:'PUBLICATION_INPUT_NOT_PRODUCT_ACCEPTED',originalT2SupportSource:'e70de29b72b83e2546f7ab74b17572685a728c17',files:support}));
  put(root+'platform-inputs.zip',archive);
  if(fault==='corrupt')put(root+'club-host/assets/chunk-0.js','changed bytes');
  if(fault==='extra')put(root+'club-host/unlisted.txt','unlisted');
  if(fault==='staged-source')put('source.txt','edited source');
  if(fault==='symlink'){rmSync(join(local,root+'club-host/assets/unicode.js'));symlinkSync('chunk-0.js',join(local,root+'club-host/assets/unicode.js'));}
  if(fault==='archive')put(root+'platform-inputs.zip',Buffer.from([1,2,3]));
  git(local,['add','.']);const stagedTree=git(local,['write-tree']).trim();
  const makeCommit=(tree,parent,msg)=>read(['commit-tree',tree,'-p',parent,'-m',msg]).trim();
  if(fault==='wrong-head'){competing=makeCommit(parentTree,candidate,'unrelated update');read(['update-ref',ref,competing,candidate]);}
  const refValue=()=>read(['rev-parse',ref]).trim();
  const response=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json',...headers}});
  globalThis.fetch=async(url,options)=>{
   assert.ok(url===prefix||url.startsWith(prefix+'/'),'no external request');
   assert.equal(options.redirect,'error');assert.equal(options.headers.authorization,'Bearer synthetic-fixture-only');
   const path=url.slice(prefix.length),method=options.method,body=options.body?JSON.parse(options.body):null;
   calls.push(method+' '+path);const refPayload=()=>({ref,object:{sha:refValue()}});
   if(method==='GET'&&path==='')return response({private:fault!=='public-repo',full_name:'Faust-S/club.iwxa.ru'});
   if(method==='GET'&&path==='/git/ref/'+ref.slice(5))return response(refPayload());
   if(method==='GET'&&path.startsWith('/git/commits/')){
    const id=path.split('/').at(-1);return response({sha:id,tree:{sha:read(['rev-parse',id+'^{tree}']).trim()},parents:read(['show','-s','--format=%P',id]).trim().split(' ').filter(Boolean).map(sha=>({sha}))});
   }
   if(method==='POST'&&path==='/git/blobs'){
    if(fault==='denied')return response({message:'Resource not accessible by integration'},403);
    if(fault==='rate')return response({message:'API rate limit exceeded'},403,{'x-ratelimit-remaining':'0'});
    if(fault==='blob-failure'&&blobWrites===1)return response({message:'too large'},413);
    blobWrites++;const b=Buffer.from(body.content,body.encoding==='base64'?'base64':'utf8');
    return response({sha:read(['hash-object','-w','--stdin'],{input:b}).trim()},201);
   }
   if(method==='POST'&&path==='/git/trees'){
    treeWrites++;rmSync(index,{force:true});const opts={extraEnv:{GIT_INDEX_FILE:index}};
    read(['read-tree',body.base_tree],opts);
    for(const e of body.tree){const id=e.sha||read(['hash-object','-w','--stdin'],{input:Buffer.from(e.content,'utf8')}).trim();read(['update-index','--add','--cacheinfo',e.mode+','+id+','+e.path],opts);}
    const tree=read(['write-tree'],opts).trim();return response({sha:fault==='tree-mismatch'?parentTree:tree},201);
   }
   if(method==='POST'&&path==='/git/commits'){
    commitWriteCount++;const id=makeCommit(body.tree,body.parents[0],body.message);
    if(fault==='race'){competing=makeCommit(parentTree,candidate,'competing writer');read(['update-ref',ref,competing,candidate]);}
    return response({sha:id,tree:{sha:body.tree},parents:body.parents.map(sha=>({sha}))},201);
   }
   if(method==='PATCH'&&path==='/git/refs/'+ref.slice(5)){
    refWrites++;assert.equal(body.force,false);const previous=refValue();
    if(fault==='ref-denied')return response({message:'Repository rule violation GH013'},403);
    try{read(['merge-base','--is-ancestor',previous,body.sha]);read(['update-ref',ref,body.sha,previous]);}catch{return response({message:'not fast-forward'},422);}
    return response(refPayload());
   }
   throw Error('Unexpected simulated endpoint '+method+' '+path);
  };
  // Only the two exact pin literals differ from the production helper in this fixture.
  const code=source.replace(originalCandidate,candidate).replace(originalArchive,digest);
  assert.equal(code.replace(candidate,originalCandidate).replace(digest,originalArchive),source);
  const module=join(tmp,'fixture-helper.mjs');writeFileSync(module,code);
  process.chdir(local);process.argv[2]=mode;process.env.GH_TOKEN='synthetic-fixture-only';process.env.GITHUB_RUN_ID='1';process.exitCode=0;console.log=(...a)=>logs.push(a.join(' '));
  await import(pathToFileURL(module).href);
  const exit=process.exitCode||0,head=refValue(),tree=read(['rev-parse',head+'^{tree}']).trim();
  return {exit,logs,calls,candidate,head,tree,stagedTree,competing,commitWriteCount,refWrites,treeWrites,blobWrites,
   parent:read(['show','-s','--format=%P',head]).trim(),archiveReadback:head===candidate?null:(()=>{try{return read(['show',head+':'+root+'platform-inputs.zip'],{encoding:null})}catch{return null}})(),archive,
   diff:read(['diff','--name-status',candidate,head]).trim().split('\n').filter(Boolean)};
 }finally{
  console.log=originalLog;globalThis.fetch=originalFetch;process.chdir(originalCwd);process.argv[2]=originalArg;
  if(originalToken===undefined)delete process.env.GH_TOKEN;else process.env.GH_TOKEN=originalToken;
  if(originalRun===undefined)delete process.env.GITHUB_RUN_ID;else process.env.GITHUB_RUN_ID=originalRun;
  process.exitCode=originalExit??0;rmSync(tmp,{recursive:true,force:true});
 }
}
const contains=(r,value)=>assert.ok(r.logs.some(l=>l.includes(value)),r.logs.join('\n'));
test('real Git tree equality: chunked text, UTF-8 BOM, binary and large blobs',async()=>{
 const r=await fixture();assert.equal(r.exit,0);contains(r,'D02_T3_PRIVATE_RETENTION=PASS');
 assert.equal(r.tree,r.stagedTree);assert.equal(r.parent,r.candidate);assert.notEqual(r.head,r.candidate);assert.equal(r.commitWriteCount,1);assert.equal(r.refWrites,1);assert.ok(r.treeWrites>=2);assert.equal(r.blobWrites,3);assert.deepEqual(r.archiveReadback,r.archive);assert.equal(r.diff.length,14);assert.ok(r.diff.every(x=>x.startsWith('A\t'+root)));
});
test('write probe changes no ref content',async()=>{const r=await fixture('probe');assert.equal(r.exit,0);assert.equal(r.head,r.candidate);assert.equal(r.commitWriteCount,0);assert.equal(r.refWrites,1);contains(r,'D02_RETENTION_WRITE_PROBE=PASS');});
for(const [mode,fault,code] of [
 ['probe','denied','ACCESS_DENIED'],['probe','rate','RATE_LIMIT'],['retain','wrong-head','TARGET_HEAD_UNEXPECTED'],['retain','public-repo','PRIVATE_REPOSITORY_REQUIRED'],['retain','corrupt','RECEIPT_BYTES_MISMATCH'],['retain','extra','UNEXPECTED_RETAINED_FILE_COUNT'],['retain','staged-source','NOT_ADDITION'],['retain','symlink','INVALID_BLOB_ENTRY'],['retain','archive','RECEIPT_BYTES_MISMATCH'],['retain','blob-failure','REQUEST_TOO_LARGE'],['retain','tree-mismatch','REMOTE_TREE_MISMATCH'],['retain','race','TARGET_HEAD_UNEXPECTED'],['retain','ref-denied','REF_RULE']
])test(fault+' fails without publishing the candidate',async()=>{
 const r=await fixture(mode,fault);assert.equal(r.exit,1);contains(r,code);assert.equal(r.head,r.competing??r.candidate);assert.ok(!r.logs.some(l=>l.includes('D02_T3_PRIVATE_RETENTION=PASS')));assert.equal(r.diff.length,0);
 if(['denied','rate','wrong-head','public-repo','extra','staged-source','symlink','tree-mismatch','race'].includes(fault))assert.equal(r.refWrites,0);
});
