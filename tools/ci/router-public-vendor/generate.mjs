// Public upstream dependency only; no product source or credentials.
import {readFileSync,readdirSync,lstatSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {parse} from "acorn";
import {build} from "esbuild";
const here=fileURLToPath(new URL("./",import.meta.url));
const fail=code=>{throw Error("D01_PUBLIC_ROUTER_"+code)};
const ast=source=>parse(source,{ecmaVersion:"latest",sourceType:"module",ranges:true});
async function compile(exports){
 const result=await build({absWorkingDir:here,stdin:{contents:"export {"+exports.join(",")+"} from 'react-router';",resolveDir:here,sourcefile:"router-public-exports.mjs"},bundle:true,format:"iife",globalName:"__iwxaRouterExports",platform:"browser",target:"es2022",define:{"process.env.NODE_ENV":'"production"'},minify:true,legalComments:"inline",write:false,metafile:true,logLevel:"silent",plugins:[{name:"existing-react-bridge",setup(b){
  b.onResolve({filter:/^react(?:-dom)?(?:\/.*)?$/},args=>{
   if(!["react","react-dom"].includes(args.path))fail("UNREVIEWED_REACT_IMPORT");
   return {path:args.path,namespace:"existing-react"};
  });
  b.onLoad({filter:/.*/,namespace:"existing-react"},args=>({contents:"module.exports="+(args.path==="react"?"__existingReact":"__existingReactDOM")+";",loader:"js"}));
 }}]});
 if(result.outputFiles.length!==1)fail("OUTPUT");
 for(const key of Object.keys(result.metafile.inputs))if(key!=="router-public-exports.mjs"&&!key.startsWith("existing-react:")&&!/^node_modules\/(?:react-router|cookie|set-cookie-parser)\//.test(key))fail("UNREVIEWED_INPUT");
 for(const output of Object.values(result.metafile.outputs))if(output.imports.some(row=>row.external))fail("EXTERNAL_IMPORT");
 const body=result.outputFiles[0].text;
 if(!body.includes("7.18.5")||!body.includes("__reactRouterVersion")||body.includes("react.transitional.element"))fail("VENDOR_IDENTITY");
 const factory="export function createLearnRouterBindings(__existingReact,__existingReactDOM){\n"+body+"\nreturn __iwxaRouterExports;\n}\n";
 ast(factory);return {factory,metafile:result.metafile};
}

const apis=["BrowserRouter","Link","NavLink","Route","Routes","useLocation","useNavigate","useParams","useSearchParams"];
const expected="ca6690775ec31956e1cd11a0ce7aab50d9442fe007560557bcb452546dc8c924";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const gitBlob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const a=await compile(apis),b=await compile(apis);
if(a.factory!==b.factory||sha(a.factory)!==expected)fail("REPRODUCIBILITY");
const dependencies=new Set();
for(const output of Object.values(a.metafile.outputs))for(const [path,row] of Object.entries(output.inputs))if(row.bytesInOutput>0&&path.startsWith("node_modules/"))dependencies.add(path.split("/")[1]);
if(!dependencies.has("react-router")||[...dependencies].some(name=>!["react-router","cookie","set-cookie-parser"].includes(name)))fail("CONTENTS");
const lock=JSON.parse(readFileSync(join(here,"package-lock.json"),"utf8"));
const coords=[...dependencies].sort().map(name=>({name,version:lock.packages["node_modules/"+name].version}));
const licenses=[];
for(const {name,version} of coords){
 const folder=join(here,"node_modules",name);
 const files=readdirSync(folder).filter(n=>/^licen[cs]e(?:\.|$)/i.test(n)&&lstatSync(join(folder,n)).isFile()).sort();
 if(!files.length)fail("LICENSE");
 for(const file of files)licenses.push(name+"@"+version+" / "+file+"\n\n"+readFileSync(join(folder,file),"utf8").trim()+"\n");
}
function emit(kind,value){
 const bytes=Buffer.from(value),encoded=bytes.toString("base64"),chunks=encoded.match(/.{1,2048}/g);
 console.log("D01_PUBLIC_ROUTER_FILE="+JSON.stringify({kind,bytes:bytes.length,sha256:sha(bytes),blob:gitBlob(bytes),chunks:chunks.length}));
 chunks.forEach((chunk,i)=>console.log("D01_PUBLIC_ROUTER_"+kind.toUpperCase()+"_CHUNK="+i+":"+chunk));
}
console.log("D01_PUBLIC_ROUTER_COORDINATES="+JSON.stringify(coords));
emit("vendor",a.factory);emit("license",licenses.join("\n"));
