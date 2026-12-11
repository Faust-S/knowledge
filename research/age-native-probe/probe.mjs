import {inspectNativeHeader,selftest} from './age-header-gate.mjs';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
const [agePath,keygenPath]=process.argv.slice(2).map(resolveArg);
function resolveArg(s){return resolve(s)}
if(!agePath||!keygenPath)throw Error('pass exact verified age and age-keygen paths');
const root=mkdtempSync(join(tmpdir(),'public-age-synthetic-'));
let n=0;
const check=(cond,name)=>{if(!cond)throw Error(name);n++;};
const execute=(exe,args,input,policy='YES')=>{
 // Synthetic fixture only: file-backed stdin avoids spawnSync's pipe EPIPE
 // when age rejects a key before consuming the payload. Not a production temp-file design.
 const inputPath=join(root,'stdin.fixture');
 let fd=null;
 try{
  if(input!==undefined){writeFileSync(inputPath,input,{mode:0o600,flag:'wx'});fd=openSync(inputPath,'r');}
  const result=spawnSync(exe,args,{stdio:[fd===null?'ignore':fd,'pipe','pipe'],encoding:null,timeout:60000,maxBuffer:36*1024*1024,
   env:{PATH:'/usr/bin:/bin',HOME:root,LANG:'C',AGE_PQC_REQUIRED:policy}});
  if(result.error||result.signal||typeof result.status!=='number')throw Error('subprocess transport failure: '+(result.error?.code||result.signal||'NO_EXIT_STATUS'));
  return {ok:result.status===0,bytes:result.stdout};
 }finally{if(fd!==null)closeSync(fd);if(input!==undefined)unlinkSync(inputPath);}
};
const success=(exe,args,input,policy)=>{const r=execute(exe,args,input,policy);if(!r.ok)throw Error('unexpected command failure');return r.bytes;};
const deny=(exe,args,input,policy,label)=>{const r=execute(exe,args,input,policy);check(!r.ok,label);r.bytes?.fill(0);};
try{
 const structural=selftest();
 for(const exe of [agePath,keygenPath])check(success(exe,['--version']).toString().trim()==='v1.4.0','exact version');
 const gen=(i,classic=false)=>{
  const path=join(root,'identity-'+i);
  success(keygenPath,[...(classic?['-pq=false']:[]),'-o',path]);
  const recipient=success(keygenPath,['-y',path]).toString().trim();
  check(classic?/^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(recipient):
   /^age1pq1[023456789acdefghjklmnpqrstuvwxyz]{1952}$/.test(recipient),'recipient type and size');
  return {path,recipient};
 };
 const ids=Array.from({length:16},(_,i)=>gen(i)),legacy=gen('legacy',true),wrong=gen('wrong');
 check(new Set(ids.map(x=>x.recipient)).size===16,'independent recipients');
 const encrypt=(targets,data,policy='YES')=>success(agePath,['-e',...targets.flatMap(t=>['-r',t.recipient])],data,policy);
 const decrypt=(id,data,policy='YES')=>success(agePath,['-d','-i',id.path],data,policy);
 const measurements=[];
 for(const [count,size] of [[1,0],[1,65536],[2,1048576],[16,4096],[2,33554432]]){
  const input=randomBytes(size),selected=ids.slice(0,count),cipher=encrypt(selected,input);
  const h=inspectNativeHeader(cipher,'HYBRID_ONLY');
  check(h.state==='STRUCTURE_MATCH_ONLY'&&h.count===count&&h.headerBytes===70+1557*count,'real hybrid header');
  check(inspectNativeHeader(cipher,'LEGACY_ONLY').state==='REJECTED','no legacy classification');
  for(const id of selected)check(decrypt(id,cipher).equals(input),'exact roundtrip');
  deny(agePath,['-d','-i',wrong.path],cipher,'YES','wrong identity');
  const corrupted=Buffer.from(cipher);corrupted[corrupted.length-1]^=1;
  deny(agePath,['-d','-i',selected[0].path],corrupted,'YES','tamper final tag');
  deny(agePath,['-d','-i',selected[0].path],cipher.subarray(0,cipher.length-1),'YES','truncation');
  measurements.push({recipients:count,plaintextBytes:size,headerBytes:h.headerBytes,ciphertextBytes:cipher.length,overheadBytes:cipher.length-size});
  console.log(JSON.stringify({case:'PASS',...measurements.at(-1),completedChecks:n}));
 }
 const legacyPlain=Buffer.from('public synthetic legacy control');
 const old=encrypt([legacy],legacyPlain,'ALLOW_INSECURE');
 check(inspectNativeHeader(old,'LEGACY_ONLY').state==='STRUCTURE_MATCH_ONLY','real legacy classification');
 check(inspectNativeHeader(old,'HYBRID_ONLY').state==='REJECTED','no legacy write classification');
 check(decrypt(legacy,old,'ALLOW_ONLY_DECRYPT').equals(legacyPlain),'explicit legacy read');
 deny(agePath,['-e','-r',legacy.recipient],legacyPlain,'ALLOW_ONLY_DECRYPT','legacy write denied');
 deny(agePath,['-d','-i',legacy.path],old,'YES','legacy read denied under strict mode');
 deny(agePath,['-e','-r',ids[0].recipient,'-r',legacy.recipient],legacyPlain,'YES','mixed denied strict');
 deny(agePath,['-e','-r',ids[0].recipient,'-r',legacy.recipient],legacyPlain,'ALLOW_INSECURE','mixed denied by upstream labels');
 console.log(JSON.stringify({status:'PASS',scope:'PUBLIC_SYNTHETIC_UPSTREAM_CLI_ONLY',checks:n,structuralChecks:structural.checks,measurements,
  originalD7:'NOT_RUN',originalIwxa:'NOT_RUN',product:'NOT_RUN',independentAcceptance:'NOT_RUN',releaseProofSignature:'NOT_VERIFIED'},null,2));
}finally{rmSync(root,{recursive:true,force:true})}
