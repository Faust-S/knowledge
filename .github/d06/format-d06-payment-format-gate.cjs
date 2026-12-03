// Only formatting coordinates and hashes; never print private source or lint text.
const {execFileSync,spawnSync}=require("node:child_process");
const {createRequire}=require("node:module");
const {createHash}=require("node:crypto");
const {readFileSync,writeFileSync}=require("node:fs");
const path=require("node:path");
const req=createRequire(path.resolve("package.json"));
const prettier=req("prettier");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:64*1024*1024});
const files=git("ls-files","-z").split("\0").filter(Boolean).sort();
const chars=new Set([9,10,13,32,34,39,40,41,44,58,59,91,92,93,96,123,124,125]);
function sha(s){
 const bytes=Buffer.from(s,"utf8");
 return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
}
function parts(s){
 const content=[],gaps=[];
 let offset=0;
 while(true){
  const start=offset;
  while(offset<s.length&&chars.has(s.charCodeAt(offset)))offset++;
  gaps.push({start,value:s.slice(start,offset)});
  if(offset===s.length)break;
  content.push(s[offset++]);
 }
 return {content:content.join(""),gaps};
}
function lint(){
 const result=spawnSync(process.execPath,[path.resolve("node_modules/eslint/bin/eslint.js"),".","--format","json"],{encoding:"utf8",maxBuffer:64*1024*1024});
 if(result.status!==0&&result.status!==1)throw Error("lint");
 return JSON.parse(result.stdout);
}
function diagnose(reports){
 let count=0;
 for(const report of reports){
  const ordinal=files.indexOf(path.relative(process.cwd(),report.filePath).replaceAll("\\","/"))+1;
  if(!ordinal&&report.messages.length)throw Error("untracked lint");
  for(const m of report.messages){
   if(!m.ruleId||!/^[A-Za-z0-9@_/-]+$/.test(m.ruleId??""))continue;
   if(count++<100)console.log("D06_LINT_COORD="+[ordinal,m.line??0,m.column??0,m.severity,m.ruleId].join(":"));
  }
 }
 console.log("D06_LINT_REMAINING="+reports.reduce((n,r)=>n+r.messages.length,0));
}
(async()=>{
 const lock=JSON.parse(readFileSync("package-lock.json","utf8"));
 if(prettier.version!==lock.packages["node_modules/prettier"].version)throw Error("version");
 const reports=lint();
 const flagged=reports.filter(r=>r.messages.some(m=>m.ruleId==="prettier/prettier"));
 if(flagged.length>120)throw Error("format scope");
 let count=0,total=0,unsupported=0;
 for(const report of flagged){
  const relative=path.relative(process.cwd(),report.filePath).replaceAll("\\","/");
  const ordinal=files.indexOf(relative)+1;
  if(!ordinal||! /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/.test(relative))throw Error("target");
  const source=git("show","HEAD:"+relative);
  const sourceSha=git("rev-parse","HEAD:"+relative).trim();
  if(sha(source)!==sourceSha)throw Error("blob");
  const config=await prettier.resolveConfig(report.filePath);
  const output=await prettier.format(source,{...config,filepath:report.filePath});
  // Only the reported leading TypeScript union separator may additionally
  // disappear. Prove it against the pinned original file and the normal
  // non-format content comparison before adding its coordinate.
  if(relative==="src/components/workspace/CatalogOwnershipPanel.tsx" &&
     sourceSha==="71c07ae443ceb35ece365d37008c5e58baa6c488"){
   const needle="type State =\n  | ";
   if(source.split(needle).length!==2)throw Error("union source");
   const normalized=source.replace(needle,"type State = ");
   if(parts(normalized).content!==parts(output).content)throw Error("union content");
   if((source.match(/\|/g)??[]).length!==(output.match(/\|/g)??[]).length+1)throw Error("union count");
   chars.add(124);
  }
  const a=parts(source),b=parts(output);

  if(a.content!==b.content||a.gaps.length!==b.gaps.length){
   let prefix=0,suffix=0;
   while(prefix<a.content.length&&prefix<b.content.length&&a.content[prefix]===b.content[prefix])prefix++;
   while(suffix<a.content.length-prefix&&suffix<b.content.length-prefix&&a.content[a.content.length-1-suffix]===b.content[b.content.length-1-suffix])suffix++;
   const pos=a.gaps[Math.min(prefix,a.gaps.length-1)].start;
   console.log("D06_FMT_UNSUPPORTED="+ordinal);
   console.log("D06_FMT_MISMATCH="+[ordinal,source.slice(0,pos).split("\n").length,pos-source.lastIndexOf("\n",pos-1),a.content.length-prefix-suffix,b.content.length-prefix-suffix].join(":"));
   unsupported++;
   continue;
  }
  const edits=[];
  for(let i=0;i<a.gaps.length;i++){
   if(a.gaps[i].value===b.gaps[i].value)continue;
   const codes=Array.from(b.gaps[i].value,ch=>ch.charCodeAt(0));
   if(!codes.every(code=>chars.has(code)))throw Error("format chars");
   edits.push([a.gaps[i].start,a.gaps[i].value.length,codes]);
  }
  let replay=source;
  for(const [start,length,codes] of [...edits].reverse())replay=replay.slice(0,start)+String.fromCharCode(...codes)+replay.slice(start+length);
  if(replay!==output)throw Error("replay");
  if(!edits.length)continue;
  total+=edits.length;
  if(total>50000)throw Error("format edit scope");
  count++;
  console.log("D06_FMT_BLOB="+ordinal+":"+sourceSha+":"+sha(output)+":"+edits.length);
  for(let i=0;i<edits.length;i+=20)console.log("D06_FMT_COORD="+ordinal+":"+JSON.stringify(edits.slice(i,i+20)));
  // Only this disposable checkout is changed; the agent independently replays
  // and verifies the resulting hashes in the owning private repository.
  writeFileSync(report.filePath,output,"utf8");
  // The union separator is an allowed formatting character.
 }
 console.log("D06_FMT_COORD_FILES="+count);
 console.log("D06_FMT_COORD_TOTAL="+total);
 console.log("D06_FMT_COORD_UNSUPPORTED="+unsupported);
 const after=lint();
 diagnose(after);
 console.log("D06_FMT_CANDIDATE_LINT="+(after.every(r=>r.messages.length===0)?"PASS":"FAIL"));
 if(unsupported||after.some(r=>r.messages.length))process.exitCode=1;
})().catch(()=>{console.log("D06_FMT_COORD_ENGINE=FAIL");process.exitCode=1});
