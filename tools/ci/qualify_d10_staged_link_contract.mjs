// Read-only qualification of a separately pinned link contract against the
// exact private guide checkout and its native prepared Host. No source
// modification, archive, deployment or private diagnostic output.
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,renameSync,rmSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const log=(key,value)=>console.log('D10_REAL_LINK_'+key+'='+value);
const fail=()=>{throw Error('D10_REAL_LINK_CONTRACT_PRECONDITION')};
const ASSET=/\.(png|jpe?g|svg|webp|gif|ico|css|js|mjs|map|json|xml|txt|pdf|woff2?|ttf|otf|mp4|webm|avif)$/i;
const GUIDE=/(?:^|\/)(?:instructions?|guides?|instruktsii|instrukcii)(?:\/|$)/i;
const CATEGORIES=['HOST','OTHER_WORKSPACE','GUIDE','TOOL','METHOD','PUBLIC_MATERIAL','OTHER'];

function files(root){
  const result=[];
  function walk(dir){
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      const p=join(dir,entry.name);
      if(entry.isSymbolicLink())fail();
      if(entry.isDirectory())walk(p);
      else if(entry.isFile()&&p.endsWith('.html'))result.push(p);
    }
  }
  walk(root);return result.sort();
}
function routeClass(route,targets){
  if(targets.has(route))return 'HOST';
  if(route.startsWith('/workspace/'))return 'OTHER_WORKSPACE';
  if(GUIDE.test(route))return 'GUIDE';
  if(route.startsWith('/tools/'))return 'TOOL';
  if(route.startsWith('/diagnostiki/'))return 'METHOD';
  if(/^\/(?:materialy|materials|metodika|uslugi|situacii|primery-otchetov)\//.test(route))return 'PUBLIC_MATERIAL';
  return 'OTHER';
}
// The portable resolver is tested using the same explicit path-redirect
// semantics as the accessible native checker. The actual native checker
// runs independently below, so this analysis never replaces that gate.
function redirects(root){
  const p=join(root,'.htaccess'),body=existsSync(p)?readFileSync(p,'utf8'):'';
  const rules=[...body.matchAll(/^\s*RewriteRule\s+(\S+)\s+(\S+)\s+\[([^\]]+)\]/gim)]
    .filter(([,pattern,target,flags])=>/(?:^|,)R(?:=\d+)?(?:,|$)/i.test(flags)&&
      pattern!=='^'&&!target.includes('%{')&&!/^https?:\/\//i.test(target))
    .map(([,pattern,target])=>({pattern:new RegExp(pattern),target}));
  return {maxRedirects:rules.length,redirectedPath(route){
    for(const rule of rules){
      const m=route.replace(/^\//,'').match(rule.pattern);if(!m)continue;
      const target=rule.target.replace(/\$(\d+)/g,(_,n)=>m[Number(n)]??'');
      try{return new URL(target,'https://artbazy.ru/').pathname}catch{return null}
    }
    return null;
  }};
}
function audit(root,parse,resolveLinkDocument,targets){
  const all=files(root),missing=new Set(),prepared=new Set(),missingByClass=new Map(CATEGORIES.map(k=>[k,new Set()]));
  let inspected=0,strictMissing=0,stagedMissing=0,preparedOccurrences=0,preparedFromGuide=0,missingFromGuide=0,redirectedPhysical=0;
  const opts=redirects(root);
  for(const file of all){
    const source='/'+relative(root,file).split('\\').join('/');
    const doc=parse(readFileSync(file,'utf8'),{lowerCaseTagName:false,comment:false});
    for(const anchor of doc.querySelectorAll('a[href]')){
      const href=anchor.getAttribute('href')??'';
      if(!href.startsWith('/')||href.startsWith('//'))continue;
      const route=href.split('#')[0].split('?')[0];
      if(route==='/'||route===''||ASSET.test(route))continue;
      inspected++;
      const strict=resolveLinkDocument(root,route,opts);
      const staged=resolveLinkDocument(root,route,{...opts,preparedTargets:targets});
      if(strict.status==='missing')strictMissing++;
      if(staged.status==='prepared'){
        if(strict.status!=='missing')fail();
        preparedOccurrences++;prepared.add(staged.route);
        if(GUIDE.test(source))preparedFromGuide++;
      }else if(staged.status==='missing'){
        stagedMissing++;missing.add(route);
        missingByClass.get(routeClass(route,targets)).add(route);
        if(GUIDE.test(source))missingFromGuide++;
      }else if(staged.status==='physical'&&staged.route!==route)redirectedPhysical++;
    }
  }
  log('HTML_FILES',all.length);log('ANCHORS',inspected);
  log('STRICT_MISSING_OCCURRENCES',strictMissing);
  log('VERIFIED_PREPARED_OCCURRENCES',preparedOccurrences);
  log('VERIFIED_PREPARED_UNIQUE',prepared.size);
  log('VERIFIED_PREPARED_FROM_GUIDE',preparedFromGuide);
  log('STILL_MISSING_OCCURRENCES',stagedMissing);
  log('STILL_MISSING_UNIQUE',missing.size);
  log('STILL_MISSING_FROM_GUIDE',missingFromGuide);
  log('REDIRECTED_PHYSICAL_OCCURRENCES',redirectedPhysical);
  for(const [kind,values] of missingByClass)log('STILL_MISSING_'+kind+'_UNIQUE',values.size);
  return stagedMissing;
}
function nativeOnDiagnosticView(site,host,pages){
  // Use the actual checkout's npm command and its ordinary dist path,
  // even when its checker does not support an explicit root argument.
  // Only disposable build output is swapped; source files are untouched.
  const dist=join(site,'dist'),parent=join(site,'audit-runtime');
  mkdirSync(parent,{recursive:true});
  const tmp=mkdtempSync(join(parent,'d10-link-view-')),original=join(tmp,'original'),view=join(tmp,'view');
  let moved=false,installed=false;
  try{
    cpSync(dist,view,{recursive:true,errorOnExist:true,force:false});
    if(existsSync(join(view,'workspace')))fail();
    // Actual verified HTML bytes, not fabricated route placeholders.
    for(const file of Object.keys(pages)){
      const out=join(view,'workspace',file);
      mkdirSync(resolve(out,'..'),{recursive:true});
      cpSync(join(host,file),out,{errorOnExist:true,force:false});
    }
    renameSync(dist,original);moved=true;
    renameSync(view,dist);installed=true;
    const result=spawnSync('npm',['run','check:links'],{
      cwd:site,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024,
    });
    // Raw output stays in memory and is not exposed. Only native exit status.
    log('NATIVE_DIAGNOSTIC_EXIT',Number.isInteger(result.status)?result.status:999);
    return Number.isInteger(result.status)?result.status:1;
  }finally{
    if(installed)rmSync(dist,{recursive:true,force:true});
    if(moved)renameSync(original,dist);
    rmSync(tmp,{recursive:true,force:true});
  }
}
async function main(){
  const [siteArg,patchArg]=process.argv.slice(2);if(!siteArg||!patchArg||process.argv.length!==4)fail();
  const site=realpathSync(siteArg),patch=realpathSync(patchArg),dist=join(site,'dist');
  const host=realpathSync(join(site,'runtime/t3-platform/0.4.4/prepared-host'));
  if(!lstatSync(dist).isDirectory()||existsSync(join(dist,'workspace'))||existsSync(join(dist,'_iwxa')))fail();
  const {verifyPreparedArtbazyHost}=await import(pathToFileURL(join(site,'scripts/prepare-artbazy-t3-host.mjs')).href);
  const {WORKSPACE_SHELL_PAGES}=await import(pathToFileURL(join(site,'scripts/artbazy-workspace-chrome.mjs')).href);
  const {verifiedHostLinkTargets,resolveLinkDocument}=await import(pathToFileURL(join(patch,'scripts/staged-host-link-targets.mjs')).href);
  if(typeof verifyPreparedArtbazyHost!=='function'||!WORKSPACE_SHELL_PAGES)fail();
  const targets=verifiedHostLinkTargets(host,verifyPreparedArtbazyHost(host),WORKSPACE_SHELL_PAGES);
  log('ORIGINAL_HOST_DOCUMENTS',targets.size);
  log('ORIGINAL_HOST_EVIDENCE','PASS');
  const {parse}=createRequire(join(site,'package.json'))('node-html-parser');
  const missing=audit(dist,parse,resolveLinkDocument,targets);
  const native=nativeOnDiagnosticView(site,host,WORKSPACE_SHELL_PAGES);
  log('STATIC_CONTRACT',missing===0?'PASS':'FAIL');
  log('NATIVE_DIAGNOSTIC_VIEW',native===0?'PASS':'FAIL');
  log('PRODUCT_ASSEMBLY','NOT_RUN');
  // This is an experiment, not a release and not a successful original
  // native static gate. A residual link failure must remain a failure.
  if(missing||native)process.exitCode=1;
}
main().catch(()=>{log('CONTRACT_PRECONDITION','FAIL');process.exitCode=1});
