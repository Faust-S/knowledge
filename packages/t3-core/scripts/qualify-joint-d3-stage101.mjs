// RESEARCH_ONLY: stage 100 unchanged private owner and D1/APPLY, real T2 browser boundary.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,realpathSync,lstatSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {openOriginalBrowserBoundary,artifactId,archiveSha256,runtimeSha256} from './stage101-real-kernel.mjs';
const git=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const fail=code=>Object.assign(Error(code),{code});
const pins=Object.freeze({closure:'2c6c81f5150a6c911b015b8eb36c46f677f21902',qualifier:'a050bcf63906e57b51be7139e5dcfae7905ff523',source:'162f699d69f63e1d54bc002465c28c9781bf62ae',knowledge:'100dcb40bfb95fbdd495a6b91c92dbc379e6e035',modules:{'signed-access-host-port.mjs':'10188a4a732492e666a8a86064c679ef96225456','subject-access-binding.mjs':'df8301b203b82f775772498037cfdd02985a9d4f','reconciliation-kernel-apply.mjs':'74955a05ec9143c7ef632fd536dcef2e87515f5e'}});
const pinned=(path,sha)=>{assert.equal(realpathSync(path),resolve(path),'SOURCE_SYMLINK');assert(lstatSync(path).isFile());const b=readFileSync(path);assert.equal(git(b),sha,'SOURCE_PIN');return b;};
const load=path=>import(pathToFileURL(path).href);
async function noWrite(k){assert.equal(k.dispatch(),0);assert.deepEqual(await k.counts(),[0,0]);}
async function main(){
 const argv=process.argv.slice(2);
 assert.equal(argv.length,6,'REQUIRE --source --knowledge --output');const a=new Map();for(let i=0;i<argv.length;i+=2){assert(['--source','--knowledge','--output'].includes(argv[i])&&!a.has(argv[i])&&argv[i+1]);a.set(argv[i],resolve(argv[i+1]));}assert.equal(a.size,3);
 const source=a.get('--source'),knowledge=a.get('--knowledge'),out=a.get('--output');
 const qualifier=pinned(join(knowledge,'packages/t3-core/scripts/qualify-original-private-d3-owner.mjs'),pins.qualifier);
 const publicModules=Object.entries(pins.modules).map(([name,sha])=>[name,pinned(join(knowledge,'packages/t3-core/src/t3',name),sha)]);
 const originalReader=await import('data:text/javascript;base64,'+qualifier.toString('base64'));
 const {readExactClosure}=await import('./stage101-bounded-source.mjs');
 const reader=await readExactClosure(originalReader,async path=>{
  const local=join(source,path);assert.equal(realpathSync(local),resolve(local),'SOURCE_SYMLINK');assert(lstatSync(local).isFile());return readFileSync(local);
 });
 const lock={roots:reader.roots,files:reader.paths.map(path=>({path}))};
 const work=mkdtempSync(join(tmpdir(),'iwxa101-owner-'));const results=[];const record={schema:'IWXA_D3_JOINT_OWNER_STAGE101_NATIVE/1',classification:'RESEARCH_ONLY',pins,environment:{node:process.version,platform:process.platform,sqlite:process.versions.sqlite},privateFiles:reader.count,privateBytes:reader.totalBytes,kernelProfile:{artifactId,archiveSha256,runtimeSha256,contract:'1.3.0',kernel:'0.3.6',browser:'chromium',receiptRoute:'HISTORICAL_BUSINESS_WORKSPACE'},originalKernelQualified:false,humanInterfaceQualified:false,originalFullApplyIntegrated:false,physicalQualification:'HOLD',productionActivation:false,T3_READY:false,results};
 try{
  const original=await import('data:text/javascript;base64,'+qualifier.toString('base64'));assert.equal(original.ORIGINAL_FINAL_OWNER_CANDIDATE_PIN,pins.source);assert.equal(original.ORIGINAL_PRIVATE_SOURCE_PIN,pins.source);
  const prior=await original.runOriginalPrivateOwnerSourceCheck({token:'LOCAL_AUTHORIZED_SOURCE',fetchFile:reader.fetchFile,testFiles:lock.roots.filter(p=>p.endsWith('.test.mjs'))});assert.equal(prior.count,63);assert(prior.tests>0);assert.equal(prior.passed,prior.tests);assert.equal(prior.failed,0);record.priorOriginalSuite={tests:prior.tests,passed:prior.passed,failed:prior.failed};
  for(const f of lock.files){const path=join(work,'private',f.path);mkdirSync(dirname(path),{recursive:true,mode:0o700});writeFileSync(path,await reader.fetchFile(f.path),{flag:'wx',mode:0o600});}
  mkdirSync(join(work,'public'),{mode:0o700});for(const [name,bytes] of publicModules)writeFileSync(join(work,'public',name),bytes,{flag:'wx',mode:0o600});
  const {provision}=await load(join(work,'private/interop/provision.mjs'));const {openInterop}=await load(join(work,'private/interop/runtime.mjs'));
  const {createSignedAccessHostPort}=await load(join(work,'public/signed-access-host-port.mjs'));const {createTrustedReconciliationKernelApply}=await load(join(work,'public/reconciliation-kernel-apply.mjs'));
  async function scenario(name,fn){const start=Date.now(),root=mkdtempSync(join(work,'scenario-')),adminRoot=join(root,'admin'),controlRoot=join(root,'control'),passphrase='stage98-disposable-test-only',now=Date.now(),clock=()=>now;let admin,control,k,port,prompts=0;
   try{provision({adminRoot,controlRoot,passphrase,now,environment:'TEST'});const open=()=>openInterop({root:adminRoot,product:'admin',passphrase,clock});admin=open();control=openInterop({root:controlRoot,product:'control',passphrase,clock});
    control.importInvite(admin.invite());control.selectContext('ORGANIZATION');control.receiveTask(admin.createTask('Stage98 isolated signed task'));control.prepare('Stage98 isolated signed result');const exp=control.previewExport(),received=admin.receive(control.exportResult(exp.previewDigest)).transportReceipt,review=admin.review(received.packageSha256),receipt=admin.decide(received.packageSha256,{decision:'ACCEPT',previewDigest:review.preview.previewDigest});
    const selection={acceptanceId:receipt.acceptanceId,revisionIds:[review.changes[0].revisionId],target:admin.applicationTargetFor()};const ctx=admin.signedAdminKernelContext();assert.equal(ctx.grant_id,'grant:application');assert.notEqual(ctx.grant_id,'grant:review');assert.equal(admin.registry.view().grants['grant:review'].payload.rightClass,'ACCEPTANCE');assert.equal(admin.registry.view().grants[ctx.grant_id].payload.rightClass,'ACTION');assert.equal(admin.inspectAcceptedApplication(selection).applicationAuthorized,false);
    k=await openOriginalBrowserBoundary({root:join(root,'kernel'),workspace:ctx.workspace_id,knowledge});const connect=confirm=>{port?.close();port=admin.signedAdminKernelApply({kernel:k.api,createSignedAccessHostPort,createTrustedReconciliationKernelApply,isHostActive:()=>true,confirmHumanApply:async d=>{prompts++;assert.equal(d.acceptanceId,selection.acceptanceId);assert.equal(d.context.grant_id,'grant:application');return confirm(d);}});return port.apply;};
    const f={get admin(){return admin;},get kernel(){return k;},selection,prompts:()=>prompts,connect,async reopen(){port?.close();port=null;admin.close();await k.reopen();admin=open();},localEmpty(){assert.equal(admin.snapshot().application.status,'NOT_PRESENT');}};
    await fn(f);f.localEmpty();results.push({name,status:'PASS',durationMs:Date.now()-start});console.log('PASS',name);
   }catch(e){results.push({name,status:'FAIL',code:/^[A-Z][A-Z0-9_]{2,120}$/.test(e?.code??e?.message??'')?(e.code??e.message):'ASSERTION_OR_EXECUTION_FAILURE'});console.log('FAIL',name);}
   finally{port?.close();admin?.close();control?.close();await k?.close();rmSync(root,{recursive:true,force:true});}
  }
  const confirmed=r=>{assert.equal(r.kernelWriteReadback,'CONFIRMED');assert.equal(r.externalProductAcceptance,'NOT_ACCEPTED');};
  await scenario('signed ACCEPT then separate APPLY, one Object/Event',async f=>{await noWrite(f.kernel);confirmed(await f.connect(async()=>true).applyAccepted(f.selection));assert.equal(f.prompts(),1);assert.equal(f.kernel.dispatch(),1);assert.deepEqual(await f.kernel.counts(),[1,1]);});
  await scenario('separate Human decline never dispatches',async f=>{await assert.rejects(f.connect(async()=>false).applyAccepted(f.selection),/T3_D3_SEPARATE_HUMAN_APPLY_REQUIRED/);assert.equal(f.prompts(),1);await noWrite(f.kernel);});
  await scenario('signed revoke during Human decision denies dispatch',async f=>{const before=f.admin.registry.view();await assert.rejects(f.connect(async()=>{f.admin.revokeAuthority('grant:application');return true;}).applyAccepted(f.selection));const after=f.admin.registry.view();assert(after.revision>before.revision);assert(after.tombstones['grant:application']);assert.equal(f.prompts(),1);await noWrite(f.kernel);await f.reopen();assert(f.admin.registry.view().tombstones['grant:application']);assert.throws(()=>f.admin.signedAdminKernelContext());await noWrite(f.kernel);});
  await scenario('lost ACK after original T2 receipt, browser and owner restart, no replay',async f=>{f.kernel.loseAck();await assert.rejects(f.connect(async()=>true).applyAccepted(f.selection),{code:'T3_D3_KERNEL_WRITE_MAY_HAVE_COMMITTED'});assert.deepEqual(await f.kernel.counts(),[1,1]);assert.equal(f.kernel.dispatch(),1);await f.reopen();const p=f.connect(async()=>{throw fail('UNEXPECTED_HUMAN_PROMPT');});const r=await p.recoverApplied(f.selection);confirmed(r);assert.equal(r.status,'ORIGINAL_KERNEL_APPLY_READBACK_CONFIRMED');assert.equal(r.automaticRetryAllowed,false);await assert.rejects(p.applyAccepted(f.selection));assert.equal(f.prompts(),1);assert.equal(f.kernel.dispatch(),0);assert.deepEqual(await f.kernel.counts(),[1,1]);});
  await scenario('missing effect remains UNKNOWN, no Human decision or write',async f=>{const r=await f.connect(async()=>{throw fail('UNEXPECTED_HUMAN_PROMPT');}).recoverApplied(f.selection);assert.equal(r.status,'OUTCOME_UNKNOWN');assert.equal(r.automaticRetryAllowed,false);assert.equal(f.prompts(),0);await noWrite(f.kernel);});
  record.originalOwnerApplyWithRealKernel=results.length===5&&results.every(r=>r.status==='PASS');
 }catch(e){record.blocked=/^[A-Z][A-Z0-9_]{2,120}$/.test(e?.code??e?.message??'')?(e.code??e.message):'PRECONDITION_OR_EXECUTION_FAILED';}
 finally{rmSync(work,{recursive:true,force:true});record.passed=results.filter(r=>r.status==='PASS').length;record.failed=results.filter(r=>r.status==='FAIL').length;record.newAddressedD3Tests=record.originalOwnerApplyWithRealKernel?5:0;writeFileSync(out,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});if(!record.originalOwnerApplyWithRealKernel)process.exitCode=1;}
}
main().catch(e=>{console.error('STAGE101_NOT_RUN',/^[A-Z][A-Z0-9_]{2,120}$/.test(e?.code??e?.message??'')?(e.code??e.message):'PRECONDITION_FAILED');process.exitCode=1;});
