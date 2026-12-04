// Resolve the public 0.4.1 candidate from the exact published 0.4.0 source.
// No source rewrite, no private checkout, no npm scripts, no forced major update.
// Only the explicit Zod migration can change a declared dependency range.
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readAudit,compareAudits} from './t3-platform-dependency-diagnosis.mjs';

const core=resolve('packages/t3-core');
const kernel=join(core,'qualified-runtime-source/k036-atomic-graph');
const registry='--registry=https://registry.npmjs.org';
const lockArgs=['--package-lock-only','--ignore-scripts','--no-fund','--include=dev','--omit-lockfile-registry-resolved',registry];
const common=['--package-lock-only','--ignore-scripts',registry,'--audit-level=info','--json'];
const pkgName='package.json',lockName='package-lock.json';
const json=(dir,name)=>JSON.parse(readFileSync(join(dir,name),'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function npm(cwd,args,allowNonzero=false){
 const r=spawnSync('npm',args,{cwd,encoding:'utf8',maxBuffer:20*1024*1024,
  env:{...process.env,CI:'true',npm_config_ignore_scripts:'true'}});
 if(r.error)throw r.error;
 if(r.status!==0&&!(allowNonzero&&r.status===1)){
  console.error('T3_NPM_COMMAND_FAILURE',args.join(' '),r.status,r.stderr?.slice(-4000));
  throw Error('T3_NPM_COMMAND_FAILURE');
 }
 return r;
}
function audit(dir,label){
 const a=npm(dir,['audit',...common,'--include=dev'],true);
 const p=npm(dir,['audit',...common,'--omit=dev'],true);
 const all=readAudit(JSON.parse(a.stdout),a.status);
 const prod=readAudit(JSON.parse(p.stdout),p.status);
 console.log('T3_RESOLUTION_AUDIT='+JSON.stringify({label,...compareAudits(all,prod)}));
 for(const [scope,result] of [['all',all],['production',prod]])
  for(const row of result.rows)console.log('T3_RESOLUTION_ADVISORY='+JSON.stringify({label,scope,...row}));
 return all.counts.total===0&&prod.counts.total===0;
}
function emit(dir,label){
 for(const name of [pkgName,lockName]){
  const bytes=readFileSync(join(dir,name)),source=bytes.toString('utf8');
  assert.equal(Buffer.from(source).compare(bytes),0);
  const lock=json(dir,lockName),pkg=json(dir,pkgName);
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
  assert.deepEqual(lock.packages[''].devDependencies,pkg.devDependencies);
  for(const entry of Object.values(lock.packages)){
   if(entry.resolved)assert.match(entry.resolved,/^https:\/\/registry\.npmjs\.org\//);
  }
  const size=6000,total=Math.ceil(source.length/size);
  console.log('T3_RESOLUTION_FILE='+JSON.stringify({label,name,bytes:bytes.length,sha256:hash(bytes),total}));
  for(let i=0;i<total;i++)console.log('T3_RESOLUTION_CHUNK='+JSON.stringify({label,name,i,data:source.slice(i*size,(i+1)*size)}));
 }
}
const origPkg=json(core,pkgName),origLock=json(core,lockName);
assert.equal(origPkg.name,'@iwxa/t3-core');
assert.equal(origPkg.version,'0.4.0');
assert.equal(origLock.packages['node_modules/zod'].version,'3.25.76');
assert.equal(origLock.packages['node_modules/fast-uri'].version,'3.1.4');
assert.equal(json(kernel,lockName).packages['node_modules/fast-uri'].version,'4.1.5');
const kernelLockHash=hash(readFileSync(join(kernel,lockName)));
audit(core,'original-core');
const kernelClean=audit(kernel,'original-kernel-source-lock');
const expected=structuredClone(origPkg);
expected.version='0.4.1-rc.1';
expected.dependencies.zod='4.6.7';
writeFileSync(join(core,pkgName),JSON.stringify(expected,null,2)+'\n');
npm(core,['install',...lockArgs,'--no-audit']);
const fix=npm(core,['audit','fix',...lockArgs,'--json'],true);
console.log('T3_COMPATIBLE_AUDIT_FIX_EXIT='+fix.status);
assert.deepEqual(json(core,pkgName),expected,'Unexpected direct dependency or script change');
const rootClean=audit(core,'candidate-core');
const resolved=json(core,lockName);
const changes=[];
for(const path of new Set([...Object.keys(origLock.packages),...Object.keys(resolved.packages)])){
 const before=origLock.packages[path]?.version,after=resolved.packages[path]?.version;
 if(path&&before!==after)changes.push({path,before:before??null,after:after??null});
}
console.log('T3_RESOLUTION_VERSION_CHANGES='+JSON.stringify(changes));
emit(core,'core');
const staged=mkdtempSync(join(tmpdir(),'t3-041-bli-lock-'));
let stagedClean=false;
try{
 for(const name of [pkgName,lockName])copyFileSync(join(core,name),join(staged,name));
 const stagedPkg=structuredClone(expected);
 stagedPkg.dependencies['@mlc-ai/web-llm']='0.2.87';
 writeFileSync(join(staged,pkgName),JSON.stringify(stagedPkg,null,2)+'\n');
 npm(staged,['install',...lockArgs,'--no-audit']);
 assert.deepEqual(json(staged,pkgName),stagedPkg);
 assert.equal(json(staged,lockName).packages['node_modules/@mlc-ai/web-llm'].version,'0.2.87');
 stagedClean=audit(staged,'candidate-bli');
 emit(staged,'bli');
}finally{rmSync(staged,{recursive:true,force:true});}
assert.equal(hash(readFileSync(join(kernel,lockName))),kernelLockHash);
console.log('T3_RESOLUTION_RESULT='+JSON.stringify({rootClean,stagedClean,kernelClean,sourceTests:'NOT_RUN',browser:'NOT_RUN',release:'NOT_RELEASED'}));
if(!rootClean||!stagedClean)process.exitCode=1;
