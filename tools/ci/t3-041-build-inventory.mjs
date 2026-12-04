import {readFileSync,appendFileSync,readdirSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const mode=process.argv[2];
if(mode==='instrument'){
 const path='vite.config.ts';
 const source=readFileSync(path,'utf8');
 const fs=await import('node:fs');
 assert.equal(source.split('plugins: [react(), tailwindcss()],').length,2);
 const plugin=[
   "import { appendFileSync } from 'node:fs';",
   "function qualificationModules(scope: string) {",
   "  return { name: 'iwxa-qualification-module-inventory', generateBundle(_options: any, bundle: any) {",
   "    const target = process.env.T3_BUILD_MODULE_REPORT;",
   "    if (!target) throw Error('T3_BUILD_MODULE_REPORT_REQUIRED');",
   "    for (const [file, chunk] of Object.entries(bundle) as [string, any][]) {",
   "      if (chunk.type !== 'chunk') continue;",
   "      const modules = Object.entries(chunk.modules).map(([id, info]: [string, any]) => ({id, renderedLength: info.renderedLength ?? null}));",
   "      appendFileSync(target, JSON.stringify({scope, file, modules})+'\\n');",
   "    }",
   "  }};",
   "}"
 ].join('\n');
 fs.writeFileSync(path,plugin+'\n'+source.replace('plugins: [react(), tailwindcss()],',
   "plugins: [react(), tailwindcss(), qualificationModules('host')],\n  worker: { plugins: () => [qualificationModules('worker')] },"));
}else if(mode==='report'){
 const rows=readFileSync(process.env.T3_BUILD_MODULE_REPORT,'utf8').trim().split('\n').map(JSON.parse);
 assert.ok(rows.length);
 const inventory=new Map();
 for(const row of rows)for(const module of row.modules){
  if(module.renderedLength===0)continue;
  const id=module.id.replaceAll('\\','/');
  const found=id.match(/\/node_modules\/((?:@[^/]+\/)?[^/]+)/g);
  if(!found)continue;
  const pkg=found.at(-1).replace('/node_modules/','');
  const current=inventory.get(pkg)??{name:pkg,files:new Set(),bytes:0};
  current.files.add(row.scope+':'+row.file);
  current.bytes+=module.renderedLength??0;
  inventory.set(pkg,current);
 }
 const list=[...inventory.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(x=>({...x,files:[...x.files].sort()}));
 console.log('T3_HOST_RENDERED_DEPENDENCIES='+JSON.stringify(list));
 console.log('T3_HOST_DEPENDENCY_INVENTORY='+JSON.stringify({chunks:rows.length,packages:list.length,zod:list.find(x=>x.name==='zod')??null,fastUri:list.find(x=>x.name==='fast-uri')??null,ajv:list.find(x=>x.name==='ajv')??null,webllm:list.find(x=>x.name==='@mlc-ai/web-llm')??null}));
 assert.ok(list.some(x=>x.name==='ajv'));
}else if(mode==='kernel'){
 // Original qualified binary; lexical markers are leads, not a complete SBOM.
 const root=resolve(process.argv[3]);
 const files=[];
 function scan(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   const path=join(dir,entry.name);
   if(entry.isDirectory())scan(path);
   else if(entry.isFile()&&/\.(?:m?js|map)$/i.test(entry.name)){
    const body=readFileSync(path,'utf8');
    const markers=['node_modules/fast-uri','fast-uri','node_modules/zod','ZodError','ZodType','Invalid input: expected','URI malformed','uriResolver','ajv','sourceMappingURL','@license'].filter(x=>body.includes(x));
    files.push({file:path.slice(root.length+1),bytes:statSync(path).size,markers});
   }
  }
 }
 scan(root);
 console.log('T3_ORIGINAL_KERNEL_BUNDLE_MARKERS='+JSON.stringify(files));
 console.log('T3_ORIGINAL_KERNEL_DEPENDENCY_ATTRIBUTION=UNRESOLVED_BY_LEXICAL_SCAN');
}else throw Error('unknown mode');
