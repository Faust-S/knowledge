// Only verified token-equivalent generated-route formatting may be restored.
const {execFileSync}=require("node:child_process");
const {readFileSync}=require("node:fs");
const {createRequire}=require("node:module");
const {resolve}=require("node:path");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
const path="src/routeTree.gen.ts";
try {
  const changes=git("diff","--name-only","-z","HEAD","--").split("\0").filter(Boolean);
  if(!changes.length){console.log("D06_GENERATED_ROUTE_TREE=PASS");process.exit(0);}
  if(changes.length!==1||changes[0]!==path)throw Error("unexpected tracked change");
  const ts=createRequire(resolve("package.json"))("typescript");
  const tokens=source=>{
    const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,source);
    const out=[];
    while(true){
      const kind=scanner.scan();if(kind===ts.SyntaxKind.EndOfFileToken)break;
      out.push([kind,kind===ts.SyntaxKind.StringLiteral||kind===ts.SyntaxKind.Identifier?scanner.getTokenValue():scanner.getTokenText()]);
    }
    return out;
  };
  const a=tokens(git("show","HEAD:"+path)),b=tokens(readFileSync(path,"utf8"));
  if(JSON.stringify(a)!==JSON.stringify(b)){
    let first=0;while(first<Math.min(a.length,b.length)&&JSON.stringify(a[first])===JSON.stringify(b[first]))first++;
    console.log("D06_GENERATED_ROUTE_TOKEN_MISMATCH="+[first,a.length,b.length,a[first]?.[0]??-1,b[first]?.[0]??-1].join(":"));
    throw Error("not formatting-only");
  }
  git("restore","--source=HEAD","--",path);
  if(git("diff","--name-only","HEAD","--").trim())throw Error("dirty generated tree");
  console.log("D06_GENERATED_ROUTE_FORMAT_ONLY=PASS");
  console.log("D06_GENERATED_ROUTE_TREE=PASS");
}catch{console.log("D06_GENERATED_ROUTE_TREE=FAIL");process.exitCode=1}
