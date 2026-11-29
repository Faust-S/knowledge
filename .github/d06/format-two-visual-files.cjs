// Transport only formatting coordinates and hashes, never source text.
const { readFileSync }=require("node:fs");
const { createHash }=require("node:crypto");
const { resolve }=require("node:path");
const assert=require("node:assert/strict");
const dir=process.argv[2];
const prettier=require(resolve(dir,"package/index.cjs"));
const lock=JSON.parse(readFileSync("package-lock.json","utf8"));
const pin=lock.packages["node_modules/prettier"];
assert.equal(pin.version,"3.9.9");
assert.equal(prettier.version,pin.version);
const tar=readFileSync(resolve(dir,"prettier-3.9.9.tgz"));
assert.equal("sha512-"+createHash("sha512").update(tar).digest("base64"),pin.integrity);
const targets=[{"path":"src/rules/operating-budget.ts","sha":"944f42856a20a269a95cdb8a123223b20b1841a7"},{"path":"tests/ownershipEconomics.test.mjs","sha":"3849c23d2aa9b895b77e9c0918a6d57982d47d7b","zeroAt":1866}];
const allowed=new Set([9,10,13,32,34,39,40,41,44,58,59,91,92,93,96,123,124,125]);
function sha(s) {
 const bytes=Buffer.from(s,"utf8");
 return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
}
function parts(s) {
 const content=[],gaps=[];
 let offset=0;
 while(true){
  const start=offset;
  while(offset<s.length&&allowed.has(s.charCodeAt(offset)))offset++;
  gaps.push({start,value:s.slice(start,offset)});
  if(offset===s.length)break;
  content.push(s[offset++]);
 }
 return {content:content.join(""),gaps};
}
(async()=>{
 for(let i=0;i<targets.length;i++){
  const target=targets[i], source=readFileSync(target.path,"utf8");
  assert.equal(sha(source),target.sha);
  let base=source;
  // Known single numeric-token normalization: remove one trailing zero
  // from the previously identified fixture. No literal content is emitted.
  if(target.zeroAt!==undefined){
   const p=target.zeroAt;
   assert.equal(source.charCodeAt(p),48);
   assert.match(source.slice(p-2,p+2),/^\.\d0[,)]$/);
   base=source.slice(0,p)+source.slice(p+1);
  }
  const cfg=await prettier.resolveConfig(resolve(target.path));
  const output=await prettier.format(source,{...cfg,filepath:resolve(target.path)});
  assert.equal(output,await prettier.format(output,{...cfg,filepath:resolve(target.path)}));
  const a=parts(base),b=parts(output);
  assert.equal(a.content,b.content);assert.equal(a.gaps.length,b.gaps.length);
  const edits=[];
  for(let j=0;j<a.gaps.length;j++){
   if(a.gaps[j].value===b.gaps[j].value)continue;
   const codes=Array.from(b.gaps[j].value,c=>c.charCodeAt(0));
   assert.ok(codes.every(v=>allowed.has(v)));
   edits.push([a.gaps[j].start,a.gaps[j].value.length,codes]);
  }
  assert.ok(edits.length<2000);
  let replay=base;
  for(const [p,n,codes] of [...edits].reverse()) replay=replay.slice(0,p)+String.fromCharCode(...codes)+replay.slice(p+n);
  assert.equal(replay,output);
  console.log("D06_FMT_TWO_BLOB="+[i,target.sha,sha(base),sha(output),edits.length,target.zeroAt??-1].join(":"));
  for(let j=0;j<edits.length;j+=20)console.log("D06_FMT_TWO_COORD="+i+":"+JSON.stringify(edits.slice(j,j+20)));
 }
 console.log("D06_FMT_TWO=PASS");
})().catch(()=>{console.log("D06_FMT_TWO=FAIL");process.exitCode=1});
