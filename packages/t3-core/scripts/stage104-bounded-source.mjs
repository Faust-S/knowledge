// Public bounded-source qualification adapter. No private source in this file.
// Original read-only getExactFile and import scanner retain their original scope.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const source='162f699d69f63e1d54bc002465c28c9781bf62ae';
const qualifier='a050bcf63906e57b51be7139e5dcfae7905ff523';
const profile=Object.freeze({files:63,bytes:926048,edges:140,manifest:'2c6c81f5150a6c911b015b8eb36c46f677f21902'});
const roots=Object.freeze(['tests/admin-original-host-port.test.mjs','tests/multi-employee-provisioning.test.mjs','tests/multi-employee-admin.test.mjs','tests/t3-company-atomic-graph-owner.test.mjs','access-control/domain-registry.json','interop/index.html','interop/app.js']);
const git=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const validPath=p=>typeof p==='string'&&/^(interop|reconciliation|access-control|tests)\/[A-Za-z0-9_./-]+\.(?:mjs|js|json|html)$/.test(p)&&!p.split('/').some(x=>!x||x==='.'||x==='..')&&!p.includes('..');
const check=(ok,code)=>{if(!ok)throw Error(code);};
const sortRows=rows=>rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
const manifest=rows=>git(Buffer.from(JSON.stringify(sortRows(rows))));
async function closure(scanner,fetchFile,entries,expected){
 const payload=new Map(),rows=[],pending=new Set(entries);let bytes=0,edges=0;
 while(pending.size){
  const batch=[...pending].slice(0,8);for(const path of batch){check(validPath(path),'D3_BOUNDARY_PATH');pending.delete(path);}
  check(payload.size+batch.length<=expected.files,'D3_BOUNDARY_FILE_COUNT');
  const got=await Promise.all(batch.map(path=>fetchFile(path)));
  for(let i=0;i<batch.length;i++){
   const path=batch[i],b=got[i];check(Buffer.isBuffer(b)&&b.length<=512*1024,'D3_BOUNDARY_BYTES');
   bytes+=b.length;check(bytes<=expected.bytes,'D3_BOUNDARY_TOTAL_BYTES');
   const imports=/\.(?:mjs|js)$/.test(path)?[...new Set(scanner.originalImportPaths(b.toString('utf8')).map(spec=>scanner.originalImportTarget(path,spec)))].sort():[];
   check(imports.every(validPath),'D3_BOUNDARY_IMPORT');edges+=imports.length;check(edges<=expected.edges,'D3_BOUNDARY_EDGE_COUNT');
   payload.set(path,Buffer.from(b));rows.push({path,gitBlob:git(b),bytes:b.length,imports});
  }
  for(const row of rows.slice(-batch.length))for(const child of row.imports)if(!payload.has(child))pending.add(child);
 }
 check(payload.size===expected.files&&bytes===expected.bytes&&edges===expected.edges&&manifest(rows)===expected.manifest,'D3_BOUNDARY_MANIFEST_MISMATCH');
 return Object.freeze({roots:Object.freeze([...entries]),count:payload.size,totalBytes:bytes,paths:Object.freeze(rows.map(r=>r.path)),fetchFile:async path=>{check(payload.has(path),'D3_BOUNDARY_UNPINNED');return Buffer.from(payload.get(path));}});
}
export async function readExactClosure(scanner,fetchFile){
 check(scanner.ORIGINAL_PRIVATE_SOURCE_PIN===source&&scanner.ORIGINAL_FINAL_OWNER_CANDIDATE_PIN===source,'D3_BOUNDARY_ORIGINAL_PIN');
 return closure(scanner,fetchFile,roots,profile);
}
// Same two pre-authorized T3 read channels as the original qualifier.
// Select the legacy channel only when the primary is absent, never after denial.
function authorizedToken(env){
 for(const key of ['T3_READ_TOKEN','DOMEN_PRIVATE_READ_TOKEN']){
  const token=env[key];if(typeof token==='string'&&token.trim())return {token,channel:key==='T3_READ_TOKEN'?'PRIMARY':'LEGACY'};
 }
 throw Error('D3_BOUNDARY_TOKEN_UNAVAILABLE');
}
function childEnv(root){return {PATH:process.env.PATH??'',HOME:root,TMPDIR:root,LANG:'C.UTF-8',CI:'true',PLAYWRIGHT_BROWSERS_PATH:'0'};}
function safeReport(record,exit){
 const r=record??{};const suite=r.priorOriginalSuite;const validSuite=suite&&Number.isSafeInteger(suite.tests)&&suite.tests>0&&suite.tests<=1000&&suite.passed===suite.tests&&suite.failed===0;
 const rows=Array.isArray(r.results)&&r.results.length<=7?r.results:[];
 const validRows=rows.every(x=>x&&['PASS','FAIL'].includes(x.status));
 const statuses=validRows?rows.map(x=>x.status):[];
 const knownCodes=new Set(['T3_D3_KERNEL_WRITE_MAY_HAVE_COMMITTED','T3_D3_SEPARATE_HUMAN_APPLY_REQUIRED','T3_D3_SIGNED_APPLICATION_GRANT_REQUIRED','T3_D3_SIGNED_APPLICATION_STATUS_REQUIRED','T3_D3_SIGNED_APPLICATION_DENIED','T3_D3_ORIGINAL_APPLICATION_PRECONDITION_DENIED','T3_OWNER_CORPORATE_PREVIEW_MISMATCH','T3_ACCESS_NOT_PERMITTED','T3_ACCESS_DECISION_BINDING_INVALID','T3_D3_ORIGINAL_OWNER_SOURCE_NOT_ACCEPTED','T3_PRIVATE_D3_ORIGINAL_OWNER_SOURCE_NOT_ACCEPTED','APPLICATION_PREVIEW_STALE','APPLICATION_APPLY_GRANT_REQUIRED','APPLICATION_APPLY_GRANT_REVOKED','APPLICATION_RECOVERY_HOLD','ASSERTION_OR_EXECUTION_FAILURE','ERR_ASSERTION','ERR_MODULE_NOT_FOUND','PRECONDITION_OR_EXECUTION_FAILED','D3_REAL_ARCHIVE_PIN','D3_REAL_ARCHIVE_MEMBER','D3_REAL_RUNTIME_PIN','D3_REAL_RELEASE_PIN','D3_REAL_SERVED_RUNTIME_PIN','D3_REAL_NEGOTIATION','D3_REAL_NEGOTIATION_CHANGED','D3_REAL_BROWSER_OPERATION_FAILED','D3_REAL_INVENTORY','D3_REAL_INVENTORY_SCOPE','D3_REAL_WORKSPACE','D3_REAL_HISTORY_CHANGED','D3_REAL_BROWSER_CLOSED','OBJECT_NOT_FOUND','WORKSPACE_NOT_FOUND','VALIDATION_FAILED','OBJECT_REVISION_CONFLICT','OPERATION_NOT_GRANTED','D3_FILE_REGISTRY_MEMORY_DIVERGED','D3_REAL_REGISTRY_PLACEMENT','D3_REAL_REGISTRY_SCOPE','D3_REAL_REGISTRY_SCHEMA','D3_REAL_REGISTRY_ACK_WITHHELD_AFTER_ORIGINAL_RECEIPT','T3_ACCESS_REGISTRY_TOMBSTONE_ROLLBACK','T3_ACCESS_REGISTRY_SEQUENCE_ROLLBACK','T3_ACCESS_REGISTRY_SIGNED_STATE_INVALID','T3_ACCESS_REGISTRY_ORIGINAL_SEQUENCE_ROLLBACK','T3_ACCESS_REGISTRY_TRUST_ANCHOR_MISMATCH','T3_ACCESS_REGISTRY_STATE_UNAVAILABLE','T3_ACCESS_REGISTRY_FLOOR_ROLLBACK','T3_ACCESS_REGISTRY_ORIGINAL_HISTORY_CONFLICT','T3_ACCESS_REGISTRY_ORIGINAL_COMMIT_INVALID','T3_ACCESS_REGISTRY_READBACK_MISMATCH','D3_CURRENTNESS_STATE_MISMATCH','D3_CURRENTNESS_KERNEL_CHANGED','D3_CURRENTNESS_LOCAL_CHANGED','D3_CURRENTNESS_LOCAL_UNAVAILABLE','D3_CURRENTNESS_KERNEL_UNAVAILABLE','D3_CURRENTNESS_PLACEMENT','D3_CURRENTNESS_CLOCK','D3_CURRENTNESS_CLOSED','D3_CURRENTNESS_BUSY','D3_CURRENTNESS_OBSERVATION_INVALID','D3_OBSERVATION_INPUT','D3_OBSERVATION_DIGEST','D3_OBSERVATION_READ_SCOPE','D3_OBSERVATION_WRITE_FORBIDDEN','D3_OBSERVATION_RECEIPT','D3_OBSERVATION_STATE_MISMATCH','D3_OBSERVATION_HISTORY','INPUT_TOO_DEEP','INVALID_STRING','INVALID_NUMBER','ARRAY_TOO_LARGE','SPARSE_OR_ACCESSOR_ARRAY','PLAIN_DATA_REQUIRED','OBJECT_TOO_LARGE','UNSAFE_PROPERTY','TypeError','ReferenceError','RangeError','OTHER_ERROR']);
 const kernelProfile={artifactId:'iwxa-kernel-k036-security-20261204-qualified.1',archiveSha256:'3c7dbbb0fe4d2ee4ac24d4f90b9eccf3fd069ee2b8e708791bb92c94181f07cd',runtimeSha256:'6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75',contract:'1.3.0',kernel:'0.3.6',browser:'chromium',receiptRoute:'HISTORICAL_BUSINESS_WORKSPACE',registryRoute:'EXPLICIT_TEST_MANAGEMENT_WORKSPACE'};
 const real=r.kernelProfile&&Object.keys(kernelProfile).every(k=>r.kernelProfile[k]===kernelProfile[k]);
 const safeCode=code=>knownCodes.has(code)?code:'REDACTED_FAILURE';
 const probe=r.deliveryProbe&&['PASS','FAIL'].includes(r.deliveryProbe.status)?(r.deliveryProbe.status==='PASS'?{status:'PASS',recordMatches:r.deliveryProbe.recordMatches===true}:{status:'FAIL',code:safeCode(r.deliveryProbe.code)}):null;
 const success=exit===0&&validSuite&&real&&r.currentnessFenceQualified===true&&r.privateFiles===63&&r.privateBytes===926048&&statuses.length===7&&statuses.every(x=>x==='PASS');
 return {schema:'IWXA_D3_REGISTRY_CURRENTNESS_STAGE104_PUBLIC_SUMMARY/1',directDeliveryProbe:probe,kernelProfile:real?kernelProfile:null,sourceCommit:source,manifest:profile.manifest,files:r.privateFiles===63?63:0,bytes:r.privateBytes===926048?926048:0,priorOriginalSuite:validSuite?{tests:suite.tests,passed:suite.passed,failed:suite.failed}:null,scenarios:statuses.map((status,i)=>({ordinal:i+1,status,...(rows[i].observationFailure?{observationFailure:safeCode(rows[i].observationFailure)}:{}),...(status==='FAIL'?{code:knownCodes.has(rows[i].code)?rows[i].code:'REDACTED_FAILURE'}:{})})),blocked:typeof r.blocked==='string'?(knownCodes.has(r.blocked)?r.blocked:'REDACTED_FAILURE'):null,subjectPass:success,subjectTestsPassed:statuses.filter(s=>s==='PASS').length,subjectTestsFailed:statuses.filter(s=>s==='FAIL').length,independentWitnessIntegrated:false,originalKernelQualified:false,physicalQualification:'HOLD',productionActivation:false,T3_READY:false};
}
async function selfTest(){
 const a=Buffer.from("import './b.mjs';\n"),b=Buffer.from('export const n=1;\n');const rows=[{path:'tests/a.mjs',gitBlob:git(a),bytes:a.length,imports:['tests/b.mjs']},{path:'tests/b.mjs',gitBlob:git(b),bytes:b.length,imports:[]}];const expected={files:2,bytes:a.length+b.length,edges:1,manifest:manifest(rows)};
 const scan={originalImportPaths:s=>[...s.matchAll(/import '([^']+)'/g)].map(x=>x[1]),originalImportTarget:(p,s)=>'tests/'+s.slice(2)};
 const input=async p=>p==='tests/a.mjs'?a:b;
 const r=await closure(scan,input,['tests/a.mjs'],expected);assert.equal(r.count,2);const copy=await r.fetchFile('tests/b.mjs');copy[0]=0;assert.deepEqual(await r.fetchFile('tests/b.mjs'),b);
 await assert.rejects(closure(scan,async p=>p==='tests/a.mjs'?a:Buffer.from('export const n=2;\n'),['tests/a.mjs'],expected),/D3_BOUNDARY_MANIFEST_MISMATCH/);
 await assert.rejects(closure(scan,input,['tests/../secret.mjs'],expected),/D3_BOUNDARY_PATH/);
 assert.deepEqual(authorizedToken({T3_READ_TOKEN:'test-primary',DOMEN_PRIVATE_READ_TOKEN:'test-legacy'}),{token:'test-primary',channel:'PRIMARY'});
 assert.deepEqual(authorizedToken({T3_READ_TOKEN:' ',DOMEN_PRIVATE_READ_TOKEN:'test-legacy'}),{token:'test-legacy',channel:'LEGACY'});
 assert.throws(()=>authorizedToken({}),/D3_BOUNDARY_TOKEN_UNAVAILABLE/);
 const env=childEnv('/tmp/isolated');assert.deepEqual(Object.keys(env).sort(),['CI','HOME','LANG','PATH','PLAYWRIGHT_BROWSERS_PATH','TMPDIR']);
 const leaked='PRIVATE_TEST_OUTPUT_DO_NOT_EXPOSE';const summary=safeReport({blocked:leaked,results:[{status:'FAIL',code:leaked,name:leaked}]},1);assert(!JSON.stringify(summary).includes(leaked));assert.equal(summary.subjectPass,false);
 console.log('D3_BOUNDARY_SELFTEST_PASS');
}
async function main(){
 if(process.argv.length===3&&process.argv[2]==='--self-test')return selfTest();
 check(process.argv.length===2,'D3_BOUNDARY_ARGS');
 const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
 const q=readFileSync(join(repo,'packages/t3-core/scripts/qualify-original-private-d3-owner.mjs'));check(git(q)===qualifier,'D3_BOUNDARY_QUALIFIER_PIN');
 const original=await import('data:text/javascript;base64,'+q.toString('base64'));
 const {token,channel}=authorizedToken(process.env);
 console.log('D3_BOUNDARY_READ_CHANNEL',channel);
 // A denial or other read failure is terminal; no alternate authorization is tried.
 const data=await readExactClosure(original,path=>original.getExactFile(path,token));
 const dir=mkdtempSync(join(tmpdir(),'iwxa-d3-bounded-'));try{
  const privateRoot=join(dir,'source');for(const path of data.paths){const local=join(privateRoot,path);mkdirSync(dirname(local),{recursive:true,mode:0o700});writeFileSync(local,await data.fetchFile(path),{mode:0o600,flag:'wx'});}
  console.log('D3_BOUNDARY_EXACT_SOURCE',JSON.stringify({files:data.count,bytes:data.totalBytes,manifest:profile.manifest}));
  const out=join(dir,'result.json');const child=spawnSync(process.execPath,[join(repo,'packages/t3-core/scripts/qualify-joint-d3-stage104.mjs'),'--source',privateRoot,'--knowledge',repo,'--output',out],{cwd:dir,env:childEnv(dir),encoding:'utf8',timeout:720000,maxBuffer:2*1024*1024});
  let result;try{result=JSON.parse(readFileSync(out,'utf8'));}catch{/* no raw output */}
  const summary=safeReport(result,child.status);
  // Only the original qualifier's fixed, bounded metric line is parsed.
  const m=(child.stdout??'').match(/^T3_PRIVATE_D3_ORIGINAL_SUITE tests=(\d+) pass=(\d+) fail=(\d+)$/m);
  if(m){const [tests,passed,failed]=m.slice(1).map(Number);if(tests<=1000&&passed+failed<=tests)summary.originalSuiteObserved={tests,passed,failed};}
  console.log('D3_REGISTRY_CURRENTNESS_STAGE104_SUMMARY',JSON.stringify(summary));
  if(!summary.subjectPass)process.exitCode=1;
 }finally{rmSync(dir,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{const code=typeof e?.message==='string'&&/^D3_BOUNDARY_[A-Z_]{2,80}$/.test(e.message)?e.message:'D3_BOUNDARY_SOURCE_READ_OR_EXECUTION_FAILED';console.log('D3_BOUNDARY_NOT_COMPLETED',code);process.exitCode=1;});
