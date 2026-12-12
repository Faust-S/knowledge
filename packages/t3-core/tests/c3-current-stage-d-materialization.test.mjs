import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectDirectoryEntries,createStoredZip} from '../scripts/zip-store.mjs';
import {measureCurrentD4DirectoryPair,verifyCurrentD4DirectoryPair,verifyCurrentD4WorkspaceAttachment,observeLocalT3044Materialization,verifyCurrentT3C3StageDMaterialization} from '../scripts/verify-c3-current-stage-d-materialization.mjs';
import {readFileSync} from 'node:fs';
const doc=name=>JSON.parse(readFileSync(new URL('../docs/'+name,import.meta.url),'utf8'));
function pair(fn){
 const root=mkdtempSync(join(tmpdir(),'current-d4-pair-'));
 const a=join(root,'a'),b=join(root,'b');mkdirSync(a);mkdirSync(b);
 try{
  for(const path of [a,b]){writeFileSync(join(path,'first.txt'),'same bytes');writeFileSync(join(path,'second.txt'),'other bytes');}
  const expected=createHash('sha256').update(createStoredZip(collectDirectoryEntries(a))).digest('hex');
  fn(a,b,expected);
 }finally{rmSync(root,{recursive:true,force:true});}
}
test('original deterministic archive matches both distinct directory inventories',()=>pair((a,b,expected)=>{
 assert.equal(verifyCurrentD4DirectoryPair(a,b,expected).sha256,expected);
 assert.equal(verifyCurrentD4DirectoryPair(a,b,expected).files,2);
}));
test('alias, changed bytes, added file and substituted expected digest fail',()=>pair((a,b,expected)=>{
 assert.throws(()=>verifyCurrentD4DirectoryPair(a,a,expected),{code:'CURRENT_D4_BUILD_ALIAS'});
 assert.throws(()=>verifyCurrentD4DirectoryPair(a,b,'0'.repeat(64)),{code:'CURRENT_D4_ACCEPTED_ARCHIVE_MISMATCH'});
 writeFileSync(join(b,'extra.txt'),'extra');
 assert.throws(()=>verifyCurrentD4DirectoryPair(a,b,expected),{code:'CURRENT_D4_INDEPENDENT_BUILD_MISMATCH'});
 rmSync(join(b,'extra.txt'));writeFileSync(join(b,'first.txt'),'changed');
 assert.throws(()=>verifyCurrentD4DirectoryPair(a,b,expected),{code:'CURRENT_D4_INDEPENDENT_BUILD_MISMATCH'});
}));
test('symbolic links cannot stand in for an independent build',()=>pair((a,b,expected)=>{
 rmSync(join(b,'first.txt'));symlinkSync(join(a,'first.txt'),join(b,'first.txt'),'file');
 assert.throws(()=>verifyCurrentD4DirectoryPair(a,b,expected),{code:'CURRENT_D4_SYMLINK'});
}));
test('a substituted graph or incomplete acceptance cannot pass even before archive reads',()=>{
 const technicalReview=doc('C3_T3_040_K036_CURRENT_SUBJECT_TECHNICAL_REVIEW.json');
 const observations=doc('C3_T3_040_K036_CURRENT_RUN_OBSERVATIONS.json');
 const observedGraphReview=structuredClone(technicalReview);
 observedGraphReview.subjectSha256='0'.repeat(64);
 assert.throws(()=>verifyCurrentT3C3StageDMaterialization({technicalReview,observations,observedGraphReview}),
  {code:'CURRENT_D4_RECONSTRUCTED_SOURCE_GRAPH_MISMATCH'});
 assert.throws(()=>verifyCurrentT3C3StageDMaterialization({technicalReview,observations,
  observedGraphReview:technicalReview,approvedEvidence:{currentT3Subject:technicalReview.currentT3Subject}}),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
});

test('observation shares the original ZIP digest without asserting an expected accepted digest',()=>pair((a,b,expected)=>{
 const observation=measureCurrentD4DirectoryPair(a,b);
 assert.deepEqual(observation,verifyCurrentD4DirectoryPair(a,b,expected));
 assert.throws(()=>verifyCurrentD4DirectoryPair(a,b,undefined),{code:'CURRENT_D4_ACCEPTED_ARCHIVE_MISMATCH'});
 assert.throws(()=>measureCurrentD4DirectoryPair(a,a),{code:'CURRENT_D4_BUILD_ALIAS'});
}));
test('directory observations reject nested roots and symlinked ancestry',()=>pair((a,b)=>{
 const nested=join(a,'nested');mkdirSync(nested);
 assert.throws(()=>measureCurrentD4DirectoryPair(a,nested),{code:'CURRENT_D4_BUILD_ROOT_OVERLAP'});
 const link=join(b,'link');symlinkSync(a,link,'dir');
 assert.throws(()=>measureCurrentD4DirectoryPair(a,link),{code:'CURRENT_D4_SYMLINK'});
}));
test('0.4.4 observation refuses an unrelated hosted request and cannot confer historical authority',()=>{
 const saved=['GITHUB_ACTIONS','GITHUB_REF'].map(name=>[name,process.env[name]]);
 process.env.GITHUB_ACTIONS='true';
 // Even in the real admitted qualification job this is a negative fixture.
 // Do not simulate a successful hosted or owner admission.
 process.env.GITHUB_REF='refs/heads/fixture/unrelated-prebinding';
 try{assert.throws(()=>observeLocalT3044Materialization({}),{code:'T3_LOCAL_PROTECTED_READ_ONLY_LOCAL_OWNER_REQUIRED'});}
 finally{for(const [name,before] of saved){if(before===undefined)delete process.env[name];else process.env[name]=before;}}
});

function attachmentFixture(fn){
 const root=mkdtempSync(join(tmpdir(),'current-d4-attachment-'));
 const w=join(root,'compiled'),d=join(root,'assembled');
 mkdirSync(join(w,'assets'),{recursive:true});
 mkdirSync(join(d,'workspace','assets'),{recursive:true});
 const files=['signed-workspace.html','isolated-signed-workspace.html','trusted-kernel-realm.html','assets/first.js','assets/second.css'];
 try{
  for(const file of files){
   writeFileSync(join(w,file),file+' bytes');
   writeFileSync(join(d,'workspace',file),file+' bytes');
  }
  // A non-Desktop page is deliberately outside the signed projection.
  writeFileSync(join(w,'index.html'),'ordinary compiled web page');
  fn(w,d,{signed_assets:2,isolated_realm_entries:true});
 }finally{rmSync(root,{recursive:true,force:true});}
}
test('signed Workspace attachment compares all three entries and all compiled assets, not unrelated web pages',()=>attachmentFixture((w,d,receipt)=>{
 assert.deepEqual(verifyCurrentD4WorkspaceAttachment(w,d,receipt),{signedEntries:3,signedAssets:2,files:5});
}));
test('independently equal pairs cannot hide a substituted compiled entry or asset',()=>attachmentFixture((w,d,receipt)=>{
 for(const file of ['isolated-signed-workspace.html','assets/first.js']){
  writeFileSync(join(d,'workspace',file),'other build bytes');
  assert.throws(()=>verifyCurrentD4WorkspaceAttachment(w,d,receipt),{code:'CURRENT_D4_WORKSPACE_ATTACHMENT_MISMATCH'});
  writeFileSync(join(d,'workspace',file),readFileSync(join(w,file)));
 }
}));
test('signed attachment rejects added, missing or uncounted assets',()=>attachmentFixture((w,d,receipt)=>{
 assert.throws(()=>verifyCurrentD4WorkspaceAttachment(w,d,{...receipt,signed_assets:3}),{code:'CURRENT_D4_WORKSPACE_ATTACHMENT_INVENTORY'});
 const extra=join(d,'workspace/assets/extra.js');
 writeFileSync(extra,'extra');
 assert.throws(()=>verifyCurrentD4WorkspaceAttachment(w,d,receipt),{code:'CURRENT_D4_WORKSPACE_ATTACHMENT_INVENTORY'});
 rmSync(extra);
 rmSync(join(d,'workspace/assets/second.css'));
 assert.throws(()=>verifyCurrentD4WorkspaceAttachment(w,d,receipt),{code:'CURRENT_D4_WORKSPACE_ATTACHMENT_INVENTORY'});
}));
