// RESEARCH_ONLY: exact original owner and Registry, deny-only currentness fence.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,realpathSync,lstatSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {openOriginalBrowserBoundary,artifactId,archiveSha256,runtimeSha256} from './stage102-real-kernel.mjs';
import {createRegistryCurrentnessFence} from './stage103-currentness.mjs';
import {observeVerifiedRegistry} from './stage104-registry-observation.mjs';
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
 const accessDir=join(knowledge,'packages/t3-core/src/t3/access');
 for(const [name,sha] of Object.entries({'original-kernel-registry-state.mjs':'51bce49fa921b1041c531f83ebab78ccd174bbde','core.mjs':'02c43828926ba1c02ed48cba5c4d4fe47c26cc0b','product-contracts.mjs':'f6e6654b69e7bb18823a454abbb0af7ddbbf6190'}))pinned(join(accessDir,name),sha);
 const {createOriginalKernelRegistryStatePort,originalEmployeeRegistryWorkspaceId,ORIGINAL_REGISTRY_SCHEMA,ORIGINAL_REGISTRY_EVENT}=await load(join(accessDir,'original-kernel-registry-state.mjs'));
 const {digest,iso}=await load(join(accessDir,'core.mjs'));
 const originalReader=await import('data:text/javascript;base64,'+qualifier.toString('base64'));
 const {readExactClosure}=await import('./stage104-bounded-source.mjs');
 const reader=await readExactClosure(originalReader,async path=>{
  const local=join(source,path);assert.equal(realpathSync(local),resolve(local),'SOURCE_SYMLINK');assert(lstatSync(local).isFile());return readFileSync(local);
 });
 const lock={roots:reader.roots,files:reader.paths.map(path=>({path}))};
 const work=mkdtempSync(join(tmpdir(),'iwxa104-owner-'));const results=[];const record={schema:'IWXA_D3_JOINT_OWNER_STAGE104_NATIVE/1',classification:'RESEARCH_ONLY',pins,environment:{node:process.version,platform:process.platform,sqlite:process.versions.sqlite},privateFiles:reader.count,privateBytes:reader.totalBytes,kernelProfile:{artifactId,archiveSha256,runtimeSha256,contract:'1.3.0',kernel:'0.3.6',browser:'chromium',receiptRoute:'HISTORICAL_BUSINESS_WORKSPACE',registryRoute:'EXPLICIT_TEST_MANAGEMENT_WORKSPACE'},originalKernelQualified:false,humanInterfaceQualified:false,originalFullApplyIntegrated:false,physicalQualification:'HOLD',productionActivation:false,T3_READY:false,results};
 try{
  const original=await import('data:text/javascript;base64,'+qualifier.toString('base64'));assert.equal(original.ORIGINAL_FINAL_OWNER_CANDIDATE_PIN,pins.source);assert.equal(original.ORIGINAL_PRIVATE_SOURCE_PIN,pins.source);
  const prior=await original.runOriginalPrivateOwnerSourceCheck({token:'LOCAL_AUTHORIZED_SOURCE',fetchFile:reader.fetchFile,testFiles:lock.roots.filter(p=>p.endsWith('.test.mjs'))});assert.equal(prior.count,63);assert(prior.tests>0);assert.equal(prior.passed,prior.tests);assert.equal(prior.failed,0);record.priorOriginalSuite={tests:prior.tests,passed:prior.passed,failed:prior.failed};
  for(const f of lock.files){const path=join(work,'private',f.path);mkdirSync(dirname(path),{recursive:true,mode:0o700});writeFileSync(path,await reader.fetchFile(f.path),{flag:'wx',mode:0o600});}
  mkdirSync(join(work,'public'),{mode:0o700});for(const [name,bytes] of publicModules)writeFileSync(join(work,'public',name),bytes,{flag:'wx',mode:0o600});
  const {provision}=await load(join(work,'private/interop/provision.mjs'));const {openInterop}=await load(join(work,'private/interop/runtime.mjs'));
  const {createSignedAccessHostPort}=await load(join(work,'public/signed-access-host-port.mjs'));const {createTrustedReconciliationKernelApply}=await load(join(work,'public/reconciliation-kernel-apply.mjs'));
  async function scenario(name,fn){const start=Date.now(),root=mkdtempSync(join(work,'scenario-')),adminRoot=join(root,'admin'),controlRoot=join(root,'control'),passphrase='stage98-disposable-test-only',now=Date.now(),clock=()=>now;let admin,control,k,port,fence,prompts=0,observationFailure=null;
   try{provision({adminRoot,controlRoot,passphrase,now,environment:'TEST'});const open=()=>openInterop({root:adminRoot,product:'admin',passphrase,clock});admin=open();control=openInterop({root:controlRoot,product:'control',passphrase,clock});
    control.importInvite(admin.invite());control.selectContext('ORGANIZATION');control.receiveTask(admin.createTask('Stage98 isolated signed task'));control.prepare('Stage98 isolated signed result');const exp=control.previewExport(),received=admin.receive(control.exportResult(exp.previewDigest)).transportReceipt,review=admin.review(received.packageSha256),receipt=admin.decide(received.packageSha256,{decision:'ACCEPT',previewDigest:review.preview.previewDigest});
    const selection={acceptanceId:receipt.acceptanceId,revisionIds:[review.changes[0].revisionId],target:admin.applicationTargetFor()};const ctx=admin.signedAdminKernelContext();assert.equal(ctx.grant_id,'grant:application');assert.notEqual(ctx.grant_id,'grant:review');assert.equal(admin.registry.view().grants['grant:review'].payload.rightClass,'ACCEPTANCE');assert.equal(admin.registry.view().grants[ctx.grant_id].payload.rightClass,'ACTION');assert.equal(admin.inspectAcceptedApplication(selection).applicationAuthorized,false);
    const registryPath=join(adminRoot,'registry.json');
    const readFileState=()=>{const saved=JSON.parse(readFileSync(registryPath,'utf8'));const {audit,previews,...state}=admin.registry.view();assert.equal(digest(state),digest(saved.state),'D3_FILE_REGISTRY_MEMORY_DIVERGED');return saved.state;};
    const initial=readFileState(),trustedPolicy=structuredClone(initial.policy);
    const authorities=Object.keys(trustedPolicy.authorities);assert.equal(authorities.length,1);
    const authorityId=authorities[0];assert.equal(trustedPolicy.authorities[authorityId].principalId,ctx.organization_id);
    const registryWorkspace=originalEmployeeRegistryWorkspaceId({organizationId:ctx.organization_id,authorityId,workspaceId:ctx.workspace_id});
    k=await openOriginalBrowserBoundary({root:join(root,'kernel'),workspace:ctx.workspace_id,registryWorkspace,knowledge});
    const registry=()=>createOriginalKernelRegistryStatePort({kernel:k.registryApi,workspaceId:registryWorkspace,trustedPolicy,clock});
    const normalized=state=>({...structuredClone(state),lastObservedAt:iso(now)});
    const verifyState=async expected=>{const observed=await registry().readState();assert.equal(digest(observed),digest(normalized(expected)));return observed;};
    const commit=async state=>registry().commitSignedState(state);
    assert.deepEqual(await k.registryCounts(),[0,0]);assert.equal((await commit(initial)).revision,1);
    await verifyState(initial);assert.deepEqual(await k.registryCounts(),[1,1]);
    const firstBytes=readFileSync(registryPath);
    const codeOf=e=>typeof e?.code==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(e.code)?e.code:['TypeError','ReferenceError','RangeError'].includes(e?.name)?e.name:'OTHER_ERROR';
    // Diagnostic only; not consulted by any authorization or read path.
    if(record.deliveryProbe===undefined){try{const d=await registry().readRegistryDelivery();record.deliveryProbe={status:'PASS',recordMatches:digest(d.record.data)===digest(normalized(initial))};}catch(e){record.deliveryProbe={status:'FAIL',code:codeOf(e)};}}
    const readVerified=async()=>{try{return await observeVerifiedRegistry({kernel:k.registryApi,workspaceId:registryWorkspace,trustedPolicy,clock,digest,createOriginalKernelRegistryStatePort});}catch(e){observationFailure=codeOf(e);throw e;}};
    const connect=confirm=>{
     port?.close();fence?.close();
     const next=createRegistryCurrentnessFence({readFileState,readDelivery:readVerified,digest,workspaceId:registryWorkspace,authorityId});
     fence=next;
     port=admin.signedAdminKernelApply({kernel:next.bindKernel(k.api),
      createSignedAccessHostPort:options=>next.bindAccess(createSignedAccessHostPort(options)),
      createTrustedReconciliationKernelApply,isHostActive:()=>next.active(),
      confirmHumanApply:async d=>{prompts++;assert.equal(d.acceptanceId,selection.acceptanceId);assert.equal(d.context.grant_id,'grant:application');return confirm(d);}});
     const apply=port.apply;
     return Object.freeze({async applyAccepted(input){await next.requireCurrent();return apply.applyAccepted(input);},
      async recoverApplied(input){await next.requireCurrent();return apply.recoverApplied(input);}});
    };
    const f={get admin(){return admin;},get kernel(){return k;},selection,prompts:()=>prompts,connect,registry,registryWorkspace,authorityId,initial,readFileState,normalized,verifyState,commit,stats:()=>fence?.stats(),
      async reopen({restoreFile=false}={}){port?.close();port=null;fence?.close();fence=null;admin.close();admin=null;await k.reopen();if(restoreFile)writeFileSync(registryPath,firstBytes);admin=open();},
      localEmpty(){assert.equal(admin.snapshot().application.status,'NOT_PRESENT');}};
    await fn(f);f.localEmpty();results.push({name,status:'PASS',durationMs:Date.now()-start,observationFailure});console.log('PASS',name);
   }catch(e){results.push({name,status:'FAIL',observationFailure,code:/^[A-Z][A-Z0-9_]{2,120}$/.test(e?.code??e?.message??'')?(e.code??e.message):'ASSERTION_OR_EXECUTION_FAILURE'});console.log('FAIL',name);}
   finally{port?.close();fence?.close();admin?.close();control?.close();await k?.close();rmSync(root,{recursive:true,force:true});}
  }
  const confirmed=r=>{assert.equal(r.kernelWriteReadback,'CONFIRMED');assert.equal(r.externalProductAcceptance,'NOT_ACCEPTED');};
  const revoke=(f,id)=>{f.admin.revokeAuthority(id);const state=f.readFileState();assert(state.tombstones[id]);assert(state.statusFloor[f.authorityId]>f.initial.statusFloor[f.authorityId]);return state;};
  const closed=(f,reason)=>{const s=f.stats();assert.equal(s.closed,true);assert.equal(s.denials,1);assert.equal(s.reason,reason);};
  await scenario('current original state: separate APPLY and readback',async f=>{
   await noWrite(f.kernel);confirmed(await f.connect(async()=>true).applyAccepted(f.selection));
   assert.equal(f.prompts(),1);assert.equal(f.kernel.dispatch(),1);assert.deepEqual(await f.kernel.counts(),[1,1]);assert.deepEqual(await f.kernel.registryCounts(),[1,1]);
   assert(f.stats().passes>=5);assert.equal(f.stats().closed,false);
  });
  await scenario('cold stale file after signed revoke: fence closes before Human and graph',async f=>{
   const revoked=revoke(f,'grant:application');assert.equal((await f.commit(revoked)).revision,2);await f.reopen({restoreFile:true});
   await f.verifyState(revoked);assert.equal(f.admin.signedAdminKernelContext().grant_id,'grant:application');
   const p=f.connect(async()=>true);await assert.rejects(p.applyAccepted(f.selection),{code:'D3_CURRENTNESS_STATE_MISMATCH'});
   closed(f,'D3_CURRENTNESS_STATE_MISMATCH');await assert.rejects(p.applyAccepted(f.selection));assert.equal(f.prompts(),0);await noWrite(f.kernel);assert.deepEqual(await f.kernel.registryCounts(),[1,2]);
  });
  await scenario('newer local authority, older Kernel: no positive continuation',async f=>{
   const changed=revoke(f,'grant:task');assert.equal(f.admin.signedAdminKernelContext().grant_id,'grant:application');
   const p=f.connect(async()=>true);await assert.rejects(p.applyAccepted(f.selection),{code:'D3_CURRENTNESS_STATE_MISMATCH'});
   closed(f,'D3_CURRENTNESS_STATE_MISMATCH');assert.equal(f.prompts(),0);await noWrite(f.kernel);
   assert.equal((await f.commit(changed)).revision,2);await f.verifyState(changed);
   await assert.rejects(p.applyAccepted(f.selection));closed(f,'D3_CURRENTNESS_STATE_MISMATCH');await noWrite(f.kernel);
  });
  await scenario('same signed state but newer original Registry revision during consent',async f=>{
   const p=f.connect(async()=>{assert.equal((await f.commit(f.initial)).revision,2);return true;});
   await assert.rejects(p.applyAccepted(f.selection));closed(f,'D3_CURRENTNESS_KERNEL_CHANGED');
   assert.equal(f.prompts(),1);await noWrite(f.kernel);assert.deepEqual(await f.kernel.registryCounts(),[1,2]);await assert.rejects(p.applyAccepted(f.selection));await noWrite(f.kernel);
  });
  await scenario('original history rejects stale graph: no APPLY, ordinary revoke still works',async f=>{
   const changed=revoke(f,'grant:task');assert.equal((await f.commit(changed)).revision,2);const stale=f.normalized(f.initial),objectId='t3.access.signed-registry';
   const input={workspace_id:f.registryWorkspace,idempotency_key:digest({schema:'RESEARCH_STAGE103_STALE_GRAPH',workspaceId:f.registryWorkspace,priorRevision:2}),object:{object_id:objectId,schema_id:ORIGINAL_REGISTRY_SCHEMA,schema_version:'1.0.0',base_revision:2,data:stale,extensions:{}},event:{event_type:ORIGINAL_REGISTRY_EVENT,payload:{object_id:objectId,revision:3,policy_digest:digest(stale.policy),state_digest:digest(stale),status_sequences:stale.statusFloor}}};
   const raw=await f.kernel.registryApi.commitObjectGraph(input);assert.equal(raw.object.revision,3);
   await assert.rejects(f.registry().readState(),{code:'T3_ACCESS_REGISTRY_ORIGINAL_SEQUENCE_ROLLBACK'});
   const p=f.connect(async()=>true);await assert.rejects(p.applyAccepted(f.selection),{code:'D3_CURRENTNESS_KERNEL_UNAVAILABLE'});
   closed(f,'D3_CURRENTNESS_KERNEL_UNAVAILABLE');assert.equal(f.prompts(),0);await noWrite(f.kernel);
   const next=revoke(f,'grant:application');assert(next.tombstones['grant:task']);assert.throws(()=>f.admin.signedAdminKernelContext());await noWrite(f.kernel);assert.deepEqual(await f.kernel.registryCounts(),[1,3]);
  });
  await scenario('lost original APPLY ACK and cold guarded recovery without replay',async f=>{
   f.kernel.loseAck();await assert.rejects(f.connect(async()=>true).applyAccepted(f.selection),{code:'T3_D3_KERNEL_WRITE_MAY_HAVE_COMMITTED'});
   assert.equal(f.prompts(),1);assert.equal(f.kernel.dispatch(),1);assert.deepEqual(await f.kernel.counts(),[1,1]);
   await f.reopen();const p=f.connect(async()=>{throw fail('UNEXPECTED_HUMAN_PROMPT');});
   const r=await p.recoverApplied(f.selection);confirmed(r);assert.equal(r.status,'ORIGINAL_KERNEL_APPLY_READBACK_CONFIRMED');assert.equal(r.automaticRetryAllowed,false);
   await assert.rejects(p.applyAccepted(f.selection));assert.equal(f.prompts(),1);assert.equal(f.kernel.dispatch(),0);assert.deepEqual(await f.kernel.counts(),[1,1]);assert.deepEqual(await f.kernel.registryCounts(),[1,1]);
  });
  await scenario('guarded absent effect stays UNKNOWN without decision or write',async f=>{
   const r=await f.connect(async()=>{throw fail('UNEXPECTED_HUMAN_PROMPT');}).recoverApplied(f.selection);
   assert.equal(r.status,'OUTCOME_UNKNOWN');assert.equal(r.automaticRetryAllowed,false);assert.equal(f.prompts(),0);await noWrite(f.kernel);assert.deepEqual(await f.kernel.registryCounts(),[1,1]);
  });
  record.currentnessFenceQualified=results.length===7&&results.every(r=>r.status==='PASS');
  record.independentWitnessIntegrated=false;
 }catch(e){record.blocked=/^[A-Z][A-Z0-9_]{2,120}$/.test(e?.code??e?.message??'')?(e.code??e.message):'PRECONDITION_OR_EXECUTION_FAILED';}
 finally{rmSync(work,{recursive:true,force:true});record.passed=results.filter(r=>r.status==='PASS').length;record.failed=results.filter(r=>r.status==='FAIL').length;record.newAddressedD3Tests=record.currentnessFenceQualified?7:0;writeFileSync(out,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});if(!record.currentnessFenceQualified)process.exitCode=1;}
}
main().catch(e=>{console.error('STAGE104_NOT_RUN',/^[A-Z][A-Z0-9_]{2,120}$/.test(e?.code??e?.message??'')?(e.code??e.message):'PRECONDITION_FAILED');process.exitCode=1;});
