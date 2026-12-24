import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const [lab,tools,deps,outfile]=process.argv.slice(2);
const {build}=createRequire(resolve(lab,'package.json'))('esbuild');
const read=p=>readFileSync(p,'utf8');
const edit=(s,a,b)=>{if(!s.includes(a))throw Error('SOURCE_CHANGED');return s.replace(a,b)};
let src=read('src/main-trusted-kernel-realm.ts');
src=edit(src,'const info={','const sou=session.service?.service_id==="iwxa.admin-center.workspace"&&session.runtime_version==="0.3.6";if(sou)originalMethods.add("applySouProfile");const info={souProfileOwner:sou,');
src=edit(src,'const fn=(plain','if(sou&&method==="applySouProfile"&&args.length===1)return applyPrivate(args[0],selected.sessionId,()=>active&&live,Store,changeSouProfile);const fn=(plain');
const contents='import {applyPrivate} from "../scripts/sou-profile-realm.mjs";import {Store,changeSouProfile} from "private-k036";'+src;
await build({stdin:{contents,loader:'ts',resolveDir:resolve('src')},bundle:true,platform:'browser',format:'esm',outfile,
 nodePaths:[resolve(deps,'node_modules'),resolve(lab,'node_modules')],
 plugins:[{name:'private-k036',setup(b){
  b.onResolve({filter:/^node:crypto$/},()=>({path:'node:crypto',external:true,sideEffects:false}));
  b.onResolve({filter:/^private-k036$/},()=>({namespace:'private',path:'profile'}));
  b.onLoad({filter:/.*/,namespace:'private'},()=>({loader:'ts',resolveDir:resolve(lab,'src/capability'),
   contents:read(resolve(tools,'souProfile.ts'))+'\nexport {LocalStore as Store} from "../local-store/LocalStore";'}));
 }}]});
