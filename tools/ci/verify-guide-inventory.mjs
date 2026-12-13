import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const site=resolve(process.argv[2]??'.');
const {D11_INSTRUCTION_INDEX:index}=await import(pathToFileURL(resolve(site,'src/lib/public-instruction-index.mjs')));
const {d11InstructionBySlug:load}=await import(pathToFileURL(resolve(site,'src/lib/public-instructions.mjs')));
const expected=Array.from({length:50},(_,i)=>i+1).filter(i=>i!==49);
assert.deepEqual(index.map(x=>x.number).sort((a,b)=>a-b),expected);
const slugs=new Set(index.map(x=>x.slug)), figures=new Set();
assert.equal(slugs.size,49);
let steps=0;
for(const {slug} of index){
 assert.match(slug,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
 const guide=await load(slug);
 assert.ok(guide.title&&guide.steps.length);
 if(!process.argv.includes('--source-only'))assert.ok(statSync(resolve(site,'dist/instrukcii',slug,'index.html')).isFile());
 for(const step of guide.steps){
  steps++;assert.ok(step.title&&step.paragraphs.length&&step.figures.length);
  for(const f of step.figures){
   assert.match(f.src,/^\/instruction-images\/[a-z0-9/-]+\.png$/);
   assert.ok(!figures.has(f.src)&&f.alt?.trim()&&f.caption?.trim()&&f.width>0&&f.height>0&&f.bytes>16);
   assert.match(f.sha256,/^[a-f0-9]{64}$/);
   figures.add(f.src);
   if(!process.argv.includes('--source-only')){
    const bytes=readFileSync(resolve(site,'dist',f.src.slice(1)));
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(bytes.subarray(12,16).toString('ascii'),'IHDR');
    assert.equal(bytes.readUInt32BE(16),f.width);assert.equal(bytes.readUInt32BE(20),f.height);
    assert.equal(bytes.length,f.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);
   }
  }
 }
 for(const {href} of guide.links??[]){
  if(href?.startsWith('/instrukcii/')&&href!=='/instrukcii/')assert.ok(slugs.has(href.split('/')[2]));
 }
}
assert.equal(steps,346);assert.equal(figures.size,927);
console.log(`D11_CATALOG_${process.argv.includes('--source-only')?'SOURCE':'DIST'}=PASS guides=49 steps=346 png=927 missing=49`);
