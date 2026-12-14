// Read-only qualification of a separately pinned link contract against the
// exact private guide checkout and its native prepared Host. No source
// modification, archive, deployment or private diagnostic output.
import {spawnSync} from 'node:child_process';
import {cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,renameSync,rmSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {verify as verifyHostWitness} from './d10_prepared_host_witness.mjs';

const log=(key,value)=>console.log('D10_REAL_LINK_'+key+'='+value);
const fail=()=>{throw Error('D10_REAL_LINK_CONTRACT_PRECONDITION')};
const ASSET=/\.(png|jpe?g|svg|webp|gif|ico|css|js|mjs|map|json|xml|txt|pdf|woff2?|ttf|otf|mp4|webm|avif)$/i;
const GUIDE=/(?:^|\/)(?:instructions?|guides?|instruktsii|instrukcii)(?:\/|$)/i;
const CATEGORIES=['HOST','OTHER_WORKSPACE','GUIDE','TOOL','METHOD','PUBLIC_MATERIAL','OTHER'];

function collectRows(root){
  const scratch=mkdtempSync(join(process.env.RUNNER_TEMP,'d10-link-rows-'));
  try{
    const output=join(scratch,'private.json');
    const result=spawnSync('python3',[fileURLToPath(new URL('./collect_d10_link_rows.py',import.meta.url)),root,output],{stdio:'pipe'});
    if(result.status!==0)fail();
    const rows=JSON.parse(readFileSync(output,'utf8'));
    if(!Array.isArray(rows)||!rows.length)fail();
    return rows;
  }finally{rmSync(scratch,{recursive:true,force:true})}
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
function audit(root,resolveLinkDocument,targets){
  const all=collectRows(root),missing=new Set(),prepared=new Set(),missingByClass=new Map(CATEGORIES.map(k=>[k,new Set()]));
  let inspected=0,strictMissing=0,stagedMissing=0,preparedOccurrences=0,preparedFromGuide=0,missingFromGuide=0,redirectedPhysical=0;
  const opts=redirects(root);
  for(const [source,hrefs] of all){
    for(const href of hrefs){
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
let phase='ARGS';
async function main(){
  const [siteArg,patchArg,witnessArg]=process.argv.slice(2);
  if(!siteArg||!patchArg||!witnessArg||process.argv.length!==5)fail();
  phase='ROOTS';
  const site=realpathSync(siteArg),patch=realpathSync(patchArg),dist=join(site,'dist');
  const host=realpathSync(join(site,'runtime/t3-platform/0.4.4/prepared-host'));
  if(!lstatSync(dist).isDirectory()||existsSync(join(dist,'workspace'))||existsSync(join(dist,'_iwxa')))fail();
  phase='HOST_WITNESS';
  // The original prepare:t3:host and retained-input verification ran before
  // this snapshot was captured. Compare bytes again after the static build.
  const witness=JSON.parse(readFileSync(witnessArg,'utf8'));
  const {base,pages,targets}=verifyHostWitness(host,witness);
  log('ORIGINAL_HOST_DOCUMENTS',targets.size);
  log('ORIGINAL_HOST_WITNESS','PASS');
  phase='PINNED_RESOLVER';
  const {resolveLinkDocument}=await import(pathToFileURL(join(patch,'scripts/staged-host-link-targets.mjs')).href);
  if(typeof resolveLinkDocument!=='function')fail();
  phase='STATIC_LINKS';
  const missing=audit(dist,resolveLinkDocument,targets);
  phase='NATIVE_VIEW';
  const native=nativeOnDiagnosticView(site,base,pages);
  log('STATIC_CONTRACT',missing===0?'PASS':'FAIL');
  log('NATIVE_DIAGNOSTIC_VIEW',native===0?'PASS':'FAIL');
  log('PRODUCT_ASSEMBLY','NOT_RUN');
  if(missing||native)process.exitCode=1;
}
main().catch(()=>{log('CONTRACT_PRECONDITION','FAIL');log('FAILED_PHASE_'+phase,1);process.exitCode=1});
