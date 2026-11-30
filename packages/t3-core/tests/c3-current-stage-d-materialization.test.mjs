import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectDirectoryEntries,createStoredZip} from '../scripts/zip-store.mjs';
import {verifyCurrentD4DirectoryPair,verifyCurrentT3C3StageDMaterialization} from '../scripts/verify-c3-current-stage-d-materialization.mjs';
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
