// Resolve dependencies of the already-public, exact original K036 source lock.
// This never changes the qualified original Kernel or republishes private sources.
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readAudit,compareAudits} from './t3-platform-dependency-diagnosis.mjs';
const root=resolve('packages/t3-core/qualified-runtime-source/k036-atomic-graph');
const temp=mkdtempSync(join(tmpdir(),'iwxa-k036-security-'));
const names=['package.json','package-lock.json'];
const read=name=>JSON.parse(readFileSync(join(temp,name),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const registry='--registry=https://registry.npmjs.org';
const args=['--package-lock-only','--ignore-scripts',registry,'--include=dev','--no-fund'];
function npm(argv,allow=false){
 const r=spawnSync('npm',argv,{cwd:temp,encoding:'utf8',maxBuffer:20*1024*1024,env:{...process.env,CI:'true',npm_config_ignore_scripts:'true'}});
 if(r.error)throw r.error;
 if(r.status!==0&&!(allow&&r.status===1)){console.error('K036_NPM_FAILURE',r.status,r.stderr?.slice(-4000));throw Error('K036_NPM_FAILURE');}
 return r;
}
function audit(label){
 const common=['audit','--json','--package-lock-only','--ignore-scripts',registry,'--audit-level=info'];
 const a=npm([...common,'--include=dev'],true),p=npm([...common,'--omit=dev'],true);
 const all=readAudit(JSON.parse(a.stdout),a.status),prod=readAudit(JSON.parse(p.stdout),p.status);
 console.log('K036_SECURITY_AUDIT='+JSON.stringify({label,...compareAudits(all,prod)}));
 for(const [scope,result] of [['all',all],['production',prod]])for(const row of result.rows)console.log('K036_SECURITY_ADVISORY='+JSON.stringify({label,scope,...row}));
 return !all.counts.total&&!prod.counts.total;
}
try{
 for(const name of names)copyFileSync(join(root,name),join(temp,name));
 const original=read('package.json'),before=read('package-lock.json');
 assert.equal(original.name,'iwxa-domain-kernel');assert.equal(original.version,'0.3.6');
 assert.equal(original.overrides['fast-uri'],'4.1.5');assert.equal(before.packages['node_modules/zod'].version,'4.4.3');
 for(const name of names)console.log('K036_SECURITY_BASE='+JSON.stringify({name,sha256:sha(readFileSync(join(temp,name)))}));
 audit('original');
 const expected=structuredClone(original);
 // Security fixes, not a new Kernel version or runtime contract.
 expected.overrides['fast-uri']='4.2.3';
 expected.dependencies.zod='4.6.7';
 // Existing T3 uses this clean Vitest version. Unlike Vitest 3 it removes
 // the vulnerable tinypool dependency; do not force a jump to Vitest 5.
 expected.devDependencies.vitest='4.1.12';
 writeFileSync(join(temp,'package.json'),JSON.stringify(expected,null,2)+'\n');
 npm(['install',...args,'--no-audit']);
 const fixed=npm(['audit','fix',...args,'--json'],true);
 console.log('K036_COMPATIBLE_FIX_EXIT='+fixed.status);
 assert.deepEqual(read('package.json'),expected);
 const after=read('package-lock.json');
 assert.equal(after.version,'0.3.6');assert.equal(after.packages[''].version,'0.3.6');
 assert.deepEqual(after.packages[''].dependencies,expected.dependencies);
 assert.deepEqual(after.packages[''].devDependencies,expected.devDependencies);
 for(const [key,entry] of Object.entries(after.packages)){
  if(entry.resolved)assert.match(entry.resolved,/^https:\/\/registry\.npmjs\.org\//);
  if(key.endsWith('/fast-uri'))assert.equal(entry.version,'4.2.3');
 }
 const clean=audit('candidate');
 const changes=[];
 for(const path of new Set([...Object.keys(before.packages),...Object.keys(after.packages)])){
  const a=before.packages[path]?.version,b=after.packages[path]?.version;
  if(path&&a!==b)changes.push({path,before:a??null,after:b??null});
 }
 console.log('K036_SECURITY_VERSION_CHANGES='+JSON.stringify(changes));
 if(!clean)throw Error('K036_SECURITY_AUDIT_NOT_CLEAN');
 // All these inputs are public npm metadata, from the public K036 mirror.
 for(const name of names){
  const bytes=readFileSync(join(temp,name)),data=bytes.toString('utf8');
  assert.equal(Buffer.from(data).compare(bytes),0);
  const size=6000,total=Math.ceil(data.length/size);
  console.log('K036_SECURITY_FILE='+JSON.stringify({name,bytes:bytes.length,sha256:sha(bytes),total}));
  for(let i=0;i<total;i++)console.log('K036_SECURITY_CHUNK='+JSON.stringify({name,i,data:data.slice(i*size,(i+1)*size)}));
 }
 console.log('K036_SECURITY_LOCK=PASS');
 console.log('K036_SECURITY_BINARY=NOT_BUILT');
}finally{rmSync(temp,{recursive:true,force:true});}
