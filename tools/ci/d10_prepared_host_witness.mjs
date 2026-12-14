// Capture the actual output of the already authenticated native Host
// preparation step. This CI witness is not a product/owner release receipt.
// It never emits a private path, document, or digest.
import {createHash} from 'node:crypto';
import {lstatSync,readdirSync,readFileSync,realpathSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,relative,isAbsolute,sep,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

export const PAGES=Object.freeze({
  'index.html':'/workspace/',
  'exchange/index.html':'/workspace/exchange/',
  'lifecycle/index.html':'/workspace/lifecycle/',
  'studio/index.html':'/workspace/studio/',
});
const keys=Object.keys(PAGES);
const hash=b=>createHash('sha256').update(b).digest('hex');
const fail=code=>{throw Error('D10_HOST_WITNESS_'+code)};
function within(root,path){
  const rel=relative(root,path);
  return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);
}
function regular(root,file){
  try{
    const actual=realpathSync(file);
    return within(root,actual)&&actual===file&&lstatSync(file).isFile();
  }catch(e){
    if(e?.code==='ENOENT'||e?.code==='ENOTDIR')return false;
    throw e;
  }
}
function candidates(root){
  const result=[];
  function walk(dir){
    if(keys.every(name=>regular(root,join(dir,name))))result.push(dir);
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(entry.isSymbolicLink())fail('SYMLINK');
      if(entry.isDirectory())walk(join(dir,entry.name));
    }
  }
  walk(root);
  return result;
}
export function capture(host){
  const root=realpathSync(host);
  if(!lstatSync(root).isDirectory())fail('ROOT');
  const roots=candidates(root);
  if(roots.length!==1)fail(roots.length?'AMBIGUOUS':'LAYOUT');
  const base=roots[0];
  const documents=keys.map(file=>{
    const bytes=readFileSync(join(base,file));
    if(!bytes.length||!/<html(?:\s|>)/i.test(bytes.toString('utf8')))fail('DOCUMENT');
    return {file,route:PAGES[file],bytes:bytes.length,sha256:hash(bytes)};
  });
  return {schema:'D10_NATIVE_HOST_CI_WITNESS/1',base:relative(root,base),documents};
}
export function verify(host,witness){
  const actual=capture(host);
  if(JSON.stringify(actual)!==JSON.stringify(witness))fail('CHANGED');
  const base=join(realpathSync(host),actual.base);
  const routes=new Set(actual.documents.map(x=>x.route));
  return {base,pages:PAGES,targets:Object.freeze({size:routes.size,has:route=>routes.has(route)})};
}
function selfTest(){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'d10-host-witness-')));
  try{
    const base=join(root,'nested','workspace');
    const put=(dir,name,body='<html><body>synthetic private-sentinel</body></html>')=>{
      const file=join(dir,name);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,body);
    };
    for(const name of keys)put(base,name);
    const receipt=capture(root);
    assert.equal(receipt.documents.length,4);
    assert.equal(verify(root,receipt).targets.has('/workspace/exchange/'),true);
    assert.equal(verify(root,receipt).targets.has('/workspace/unknown/'),false);
    put(base,'studio/index.html','<html><body>changed</body></html>');
    assert.throws(()=>verify(root,receipt),/CHANGED/);
    put(base,'studio/index.html');
    assert.equal(verify(root,receipt).targets.size,4);
    const other=join(root,'duplicate');
    for(const name of keys)put(other,name);
    assert.throws(()=>capture(root),/AMBIGUOUS/);
    rmSync(other,{recursive:true,force:true});
    rmSync(join(base,'exchange/index.html'));
    assert.throws(()=>capture(root),/LAYOUT/);
    console.log('D10_HOST_WITNESS_SELF_TEST=PASS');
  }finally{rmSync(root,{recursive:true,force:true})}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    if(process.argv.length===3&&process.argv[2]==='--self-test')selfTest();
    else if(process.argv.length===4){
      const witness=capture(process.argv[2]);
      writeFileSync(process.argv[3],JSON.stringify(witness),{mode:0o600,flag:'wx'});
      console.log('D10_REAL_LINK_NATIVE_HOST_SNAPSHOT=PASS');
      console.log('D10_REAL_LINK_NATIVE_HOST_DOCUMENTS='+witness.documents.length);
    }else fail('USAGE');
  }catch(e){
    const codes=['ROOT','SYMLINK','AMBIGUOUS','LAYOUT','DOCUMENT','CHANGED','USAGE'];
    const code=codes.find(v=>e?.message==='D10_HOST_WITNESS_'+v)??'OTHER';
    console.log('D10_HOST_WITNESS_FAILURE_'+code+'=1');
    process.exitCode=1;
  }
}
