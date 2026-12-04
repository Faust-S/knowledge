// The materializers in the exact original T2 checkout produce the original
// accepted same-store source. Only audited package inputs are then replaced.
// Private build/test logs and all source remain in the temporary runner.
import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const hash=b=>createHash('sha256').update(b).digest('hex');
const mode=process.argv[2],root=resolve(process.argv[3]);
if(mode==='prepare'){
 const input=resolve(process.argv[4]),receipt=JSON.parse(readFileSync(join(input,'DEPENDENCY_RECEIPT.json'),'utf8'));
 assert.equal(receipt.originalArtifactModified,false);
 assert.equal(receipt.sourceCodeIncluded,false);
 const original=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
 assert.equal(original.name,'iwxa-domain-kernel');
 assert.equal(original.version,'0.3.6');
 assert.equal(hash(readFileSync(join(root,'package.json'))),receipt.basePackageSha256);
 assert.equal(hash(readFileSync(join(root,'package-lock.json'))),receipt.baseLockSha256);
 const expected=structuredClone(original);
 expected.dependencies.zod='4.6.7';
 expected.overrides['fast-uri']='4.2.3';
 expected.devDependencies.vitest='4.1.12';
 for(const file of receipt.files){
  assert.ok(['package.json','package-lock.json'].includes(file.name));
  const bytes=readFileSync(join(input,file.name));
  assert.equal(hash(bytes),file.sha256);
  assert.equal(bytes.length,file.bytes);
  writeFileSync(join(root,file.name),bytes);
 }
 assert.deepEqual(JSON.parse(readFileSync(join(root,'package.json'),'utf8')),expected);
 const lock=JSON.parse(readFileSync(join(root,'package-lock.json'),'utf8'));
 assert.equal(lock.version,'0.3.6');
 assert.equal(lock.packages['node_modules/zod'].version,'4.6.7');
 assert.equal(lock.packages['node_modules/fast-uri'].version,'4.2.3');
 assert.equal(lock.packages['node_modules/ajv'].version,'8.20.0');
 function scan(dir,rows){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   if(['node_modules','dist','.git'].includes(entry.name))continue;
   const path=join(dir,entry.name);
   if(entry.isDirectory())scan(path,rows);
   else if(entry.isFile())rows.push({path:relative(root,path),sha256:hash(readFileSync(path))});
  }
 }
 const files=[];scan(root,files);files.sort((a,b)=>a.path.localeCompare(b.path));
 writeFileSync(join(process.env.RUNNER_TEMP,'k036-security-source-files.json'),JSON.stringify(files));
 console.log('K036_ORIGINAL_SOURCE_DEPENDENCY_OVERLAY=PASS');
 console.log('K036_ORIGINAL_SOURCE_FILES_PINNED='+files.length);
}else if(mode==='verify'){
 const files=JSON.parse(readFileSync(join(process.env.RUNNER_TEMP,'k036-security-source-files.json'),'utf8'));
 for(const row of files)assert.equal(hash(readFileSync(join(root,row.path))),row.sha256,'Original input changed during build');
 const lock=JSON.parse(readFileSync(join(root,'package-lock.json'),'utf8'));
 for(const name of ['ajv','fast-uri','zod','vite','vitest']){
  const actual=JSON.parse(readFileSync(join(root,'node_modules',name,'package.json'),'utf8')).version;
  assert.equal(actual,lock.packages['node_modules/'+name].version);
  console.log('K036_INSTALLED_DEPENDENCY='+JSON.stringify({name,version:actual}));
 }
 const filesToShip=['_iwxa/loader.js','_iwxa/validator.js','_iwxa/current.json','_iwxa/runtime/0.3.6/runtime.js'];
 const known={'_iwxa/loader.js':'f38f9e716dab71b37b41d74864a55f69d064eacb85ed8a43adbd234376f30126','_iwxa/current.json':'862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13'};
 for(const file of filesToShip){
  const bytes=readFileSync(join(root,'dist',file)),digest=hash(bytes);
  assert.ok(bytes.length>0);
  if(known[file])assert.equal(digest,known[file],'Original loader or current manifest changed');
  console.log('K036_CANDIDATE_RESOURCE='+JSON.stringify({file,bytes:bytes.length,sha256:digest}));
 }
 const cur=JSON.parse(readFileSync(join(root,'dist/_iwxa/current.json'),'utf8'));
 assert.equal(cur.runtime_version,'0.3.6');
 assert.equal(cur.contract_version,'1.3.0');
 assert.equal(cur.runtime_url,'/_iwxa/runtime/0.3.6/runtime.js');
 const runtime=readFileSync(join(root,'dist/_iwxa/runtime/0.3.6/runtime.js'));
 assert.notEqual(hash(runtime),'e1737245aba309e900203b458087ca07cb08d9ccc89901754e1122cbc9a01e78');
 console.log('K036_ORIGINAL_SOURCE_BYTES_PRESERVED=PASS');
 console.log('K036_CONTRACT_AND_LOADER=PASS');
}else if(mode==='tests'){
 const report=JSON.parse(readFileSync(root,'utf8'));
 console.log('K036_TEST_RESULTS='+JSON.stringify({total:report.numTotalTests,passed:report.numPassedTests,failed:report.numFailedTests,pending:report.numPendingTests,suites:report.numTotalTestSuites,failedSuites:report.numFailedTestSuites,success:report.success}));
 if(!report.success){
  for(const suite of report.testResults??[]){
   if(suite.status!=='failed')continue;
   const name=String(suite.name).split(/[/\\]/).at(-1);
   console.log('K036_FAILED_SUITE='+name);
  }
  process.exitCode=1;
 }
}else throw Error('unknown mode');
