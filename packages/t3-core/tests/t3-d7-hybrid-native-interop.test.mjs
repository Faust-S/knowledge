// Public, synthetic source-level integration. Real age and original signed D1
// evaluator/proof flow. Kernel/Store and trusted human callbacks are TEST fixtures.
// No private T3 code, actual user keys, production authority or installed product.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {createTrustedAgeExchange} from '../src/t3/age-protected-exchange.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {createTemporaryOriginalPersonalAuthority} from './support/t3-original-personal-authority.mjs';
import {HYBRID_D7_PROFILE as H,approvalDigest,sameBinding,requireHybridCarrier} from '../src/t3/d7-protection-binding.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),FORMAT='age-encryption.org/v1';
const agePin='6626cb0c408c915ed7a0142e07a372407b7026acc851ae9850bdfed17f5707af';
const keygenPin='bcc001aa922dd062ebc8a83385abac101737e3cab7e7efc316097c374fabb7e3';
const ack=q=>({status:'CONFIRMED',approvalDigest:q.approvalDigest});
const sourceWs='ws:source',targetWs='ws:recipient';
const importPlan={mode:'merge',target_workspace:targetWs,include_workspaces:[sourceWs],conflict:'fail'};
test('original D7 hybrid route with real age and genuine original signed D1, test Kernel boundary',{skip:process.env.IWXA_D7_NATIVE_TEST!=='1',timeout:180000},async t=>{
 const root=mkdtempSync(join(tmpdir(),'iwxa-public-d7-')),age=process.env.IWXA_D7_AGE,keygen=process.env.IWXA_D7_KEYGEN;
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 for(const [binary,pin] of [[age,agePin],[keygen,keygenPin]]){assert.ok(typeof binary==='string'&&isAbsolute(binary));assert.equal(sha(readFileSync(binary)),pin);}
 const env={PATH:'/usr/bin:/bin',HOME:root,LANG:'C',AGE_PQC_REQUIRED:'YES'};
 function run(exe,args,policy='YES'){
   const r=spawnSync(exe,args,{env:{...env,AGE_PQC_REQUIRED:policy},stdio:['ignore','pipe','pipe'],maxBuffer:2*1024*1024,timeout:20000});
   r.stderr?.fill(0);
   if(r.error||r.status!==0||!Buffer.isBuffer(r.stdout)){r.stdout?.fill(0);throw Error('NATIVE_TEST_CLI_FAILED');}
   return r.stdout;
 }
 for(const exe of [age,keygen])assert.equal(run(exe,['--version']).toString().trim(),'v1.4.0');
 function makeKey(name,classic=false){
   const path=join(root,name+'.key');run(keygen,[classic?'-pq=false':'-pq=true','-o',path]);
   const pub=run(keygen,['-y',path]).toString().trim();
   assert.equal(pub.length,classic?62:1959);return {path,pub};
 }
 const keys=[makeKey('A'),makeKey('B'),makeKey('wrong')],legacy=makeKey('legacy',true);
 assert.equal(new Set(keys.map(k=>k.pub)).size,3);
 // Synthetic ZIP with a manifest and content, not evidence of original T2 export.
 const archiveFile=join(root,'synthetic.iwxa');
 const zipScript="import zipfile,json,hashlib,sys\nh=lambda b:hashlib.sha256(b).hexdigest()\np='content/objects.ndjson'\nb=(json.dumps({'workspace_id':'ws:source','object_id':'object:one','schema_id':'synthetic.probe','schema_version':'1.0.0','data':{'value':7}})+'\\n').encode()\nm={'format':'iwxa.package','format_version':'1.0','encryption':'none','workspaces':['ws:source'],'workspace_states':[{'workspace_id':'ws:source'}],'files':[{'path':p,'size':len(b),'sha256':h(b)}],'package_digest':h((p+'\\t'+h(b)+'\\n').encode()),'semantic_digest':h(b)}\nwith zipfile.ZipFile(sys.argv[1],'w',compression=zipfile.ZIP_STORED) as z:z.writestr('manifest.json',json.dumps(m));z.writestr(p,b)\nprint(json.dumps(m))";
 const z=spawnSync('python3',['-c',zipScript,archiveFile],{encoding:'utf8',env,timeout:10000});assert.equal(z.status,0);
 const manifest=JSON.parse(z.stdout),archive=new Uint8Array(readFileSync(archiveFile)),archiveSha256=sha(archive);
 const pd=manifest.package_digest,sd=manifest.semantic_digest;
 let counter=0;
 function encrypt(data,recipients,policy='YES'){
   const input=join(root,'synthetic-input-'+(++counter));writeFileSync(input,data,{mode:0o600,flag:'wx'});
   try{return new Uint8Array(run(age,['-e',...recipients.flatMap(r=>['-r',r]),input],policy));}finally{rmSync(input,{force:true});}
 }
 function decrypt(ciphertext,k){
   const input=join(root,'synthetic-cipher-'+(++counter));writeFileSync(input,ciphertext,{mode:0o600,flag:'wx'});
   try{return new Uint8Array(run(age,['-d','-i',k.path,input]));}finally{rmSync(input,{force:true});}
 }
 const sender=createTemporaryOriginalPersonalAuthority({workspaceId:sourceWs,operations:['t1.getWorkspace'],agentActorId:'agent:d7-sender'});
 const receiver=createTemporaryOriginalPersonalAuthority({workspaceId:targetWs,operations:['t1.getWorkspace','t2.importPreview','t2.importCommit']});
 const sourceKernel={sessionInfo:{contract_version:'1.3.0'},hasOperation:op=>op==='t1.getWorkspace',getWorkspace:async id=>({workspace_id:id,deleted_at:null})};
 let nSeal=0,nPreview=0,nCommit=0,nCancel=0,nReadback=0,prepared=null,planMutation=null,sealMutation=null;
 let humanSeal=q=>ack(q),humanImport=q=>ack(q),lostAck=false;
 const nativeBindings=keys.map((k,i)=>({recipientId:'recipient:'+i,bindingEpoch:'binding:1',profile:H,keyVersion:'key:1',keySha256:sha(k.pub),policyEpoch:'policy:1',authorityEpoch:'authority:1',providerSha256:agePin}));
 const rows=nativeBindings.slice(0,2).map(({recipientId,keyVersion,keySha256})=>({recipientId,keyVersion,keySha256}));
 let current={...nativeBindings[1]},receiveKey=keys[1];
 const pending=new Map(),store=join(root,'synthetic-committed.json');
 const receiptPath=token=>join(root,'receipt-'+token.replace(':','-')+'.json');
 let tokenCounter=0;
 const targetKernel={sessionInfo:{contract_version:'1.3.0'},hasOperation:op=>['t1.getWorkspace','t2.importPreview','t2.importCommit'].includes(op),
  getWorkspace:async id=>({workspace_id:id,deleted_at:null}),
  async importPreview(bytes){assert.deepEqual(new Uint8Array(bytes),archive);nPreview++;const token='preview:'+(++tokenCounter);
   return {preview_token:token,package_digest:pd,semantic_digest:sd,expires_at:new Date(Date.now()+120000).toISOString(),allowed_modes:['merge'],preview:{manifest,package_digest:pd,workspaces:[{workspace_id:sourceWs}],objects:[],conflicts:[]}};
  },
  async importCommit(q){nCommit++;assert.equal(q.package_digest,pd);assert.deepEqual(q.plan,importPlan);
   const r={format:'iwxa.import.receipt',format_version:'1.0',import_id:'import:'+nCommit,package_digest:pd,semantic_digest:sd,mode:q.plan.mode,workspace_id_map:{[sourceWs]:targetWs},skipped_conflicts:[],applied:{workspaces:1,objects:1}};
   writeFileSync(store,archive,{mode:0o600});return r;
  }};
 // Actual original Access/subject binding and temporary signed issuer/proofs.
 const bound=createSubjectKernelBinding({kernel:targetKernel,access:receiver.access,isHostActive:()=>true});
 const native={
  protectionProfile:H,maxArchiveBytes:32*1024*1024,
  async currentRecipient(){return {...current};},
  async prepareSeal(q){assert.equal(q.profile,H);if(q.workspaceId!==sourceWs||q.archiveSha256!==archiveSha256||q.archiveSize!==archive.length)throw Error('ORIGINAL_EXPORT_REQUIRED');
   prepared={...q,format:FORMAT,status:'READY',profile:H,planRef:'plan:'+counter,sourceExportRef:'export:synthetic',sourceRevisionRef:'revision:1',policyEpoch:'policy:1',authorityEpoch:'authority:1',providerSha256:agePin,expiresAt:Date.now()+120000,recipients:structuredClone(rows),recipientIds:rows.map(r=>r.recipientId)};return structuredClone(prepared);
  },
  async revalidateSeal(){const p=structuredClone(prepared);return planMutation?planMutation(p):p;},
  async seal(q){nSeal++;assert.deepEqual(q.archiveBytes,archive);assert.equal(q.approvalDigest,await approvalDigest({operation:'SEAL',plan:q.protectionPlan}));
   const ciphertext=encrypt(q.archiveBytes,keys.slice(0,2).map(k=>k.pub));
   const result={format:FORMAT,profile:H,planRef:q.protectionPlan.planRef,approvalDigest:q.approvalDigest,archiveSha256:q.archiveSha256,recipientIds:q.recipientIds,ciphertext,ciphertextSha256:sha(ciphertext)};
   return sealMutation?sealMutation(result):result;
  },
  async open(){throw Error('RAW_OPEN_MUST_NOT_BE_CALLED');},
  async previewInOriginalKernel(q){
   assert.ok(sameBinding(q.protectionBinding,current));assert.equal(q.ciphertextSha256,sha(q.ciphertext));
   const plain=decrypt(q.ciphertext,receiveKey);
   try{assert.deepEqual(plain,archive);const handle=await bound.importPreview(plain);
    const evidence={profile:H,protectionBinding:{...current},ciphertextSha256:q.ciphertextSha256};
    pending.set(handle.preview_token,{handle,evidence});
    return {status:'KERNEL_PREVIEW_READY',recipientId:current.recipientId,archiveSha256:sha(plain),verified:true,...evidence,handle};
   }finally{plain.fill(0);}
  },
  async commitInOriginalKernel(q){
   const row=pending.get(q.preview_token);assert.ok(row&&sameBinding(row.evidence.protectionBinding,current));
   assert.equal(q.ciphertextSha256,row.evidence.ciphertextSha256);
   assert.equal(q.approvalDigest,await approvalDigest({operation:'COMMIT',preview_token:q.preview_token,package_digest:q.package_digest,semantic_digest:sd,plan:q.plan,protectionBinding:q.protectionBinding,ciphertextSha256:q.ciphertextSha256}));
   const receipt=await bound.importCommit({preview_token:q.preview_token,package_digest:q.package_digest,plan:q.plan});
   pending.delete(q.preview_token);
   const response={...row.evidence,approvalDigest:q.approvalDigest,receipt};
   writeFileSync(receiptPath(q.preview_token),JSON.stringify(response),{mode:0o600,flag:'wx'});
   if(lostAck)throw Error('SYNTHETIC_ACK_LOSS');return response;
  },
  async cancelInOriginalKernel(q){
   const row=pending.get(q.preview_token);assert.ok(row&&sameBinding(row.evidence.protectionBinding,current));
   assert.equal(q.approvalDigest,await approvalDigest({operation:'CANCEL',preview_token:q.preview_token,package_digest:pd,semantic_digest:sd,protectionBinding:q.protectionBinding,ciphertextSha256:q.ciphertextSha256}));
   // This is a fixture cancellation, not evidence of original signed cancel.
   pending.delete(q.preview_token);nCancel++;return {...row.evidence,approvalDigest:q.approvalDigest,cancelled:true};
  },
  async readbackInOriginalKernel(q){
   nReadback++;if(!existsSync(receiptPath(q.preview_token)))return {status:'OUTCOME_UNKNOWN'};
   const stored=JSON.parse(readFileSync(receiptPath(q.preview_token),'utf8'));
   assert.deepEqual(new Uint8Array(readFileSync(store)),archive);
   return {status:'OWNER_READBACK_CONFIRMED',readbackVerified:true,preview_token:q.preview_token,recipientId:current.recipientId,...stored};
  }
 };
 const makePort=(extra={})=>createTrustedAgeExchange({kernel:sourceKernel,accessForRead:async()=>sender.access,ageOwner:native,
   protectionProfile:H,confirmRecipients:async q=>humanSeal(q),confirmImport:async q=>humanImport(q),isHostActive:()=>true,...extra});
 const port=makePort(),seal=()=>port.seal({workspace_id:sourceWs,archiveBytes:archive});
 let sealed;
 const preview=()=>port.previewInOriginalKernel({ciphertext:sealed.ciphertext});
 const commitArgs=h=>({preview_token:h.preview_token,package_digest:h.package_digest,plan:structuredClone(importPlan)});
 const readArgs=h=>({preview_token:h.preview_token,package_digest:h.package_digest,semantic_digest:h.semantic_digest,mode:'merge',ciphertextSha256:sealed.ciphertextSha256});
 await t.test('trusted opt-in and no public plaintext route',async()=>{
   assert.equal(port.protectionProfile,H);assert.equal(port.canPlaintextOpen,false);assert.equal(port.canSeal,true);assert.equal(port.canNativeKernelReadback,true);
   assert.throws(()=>makePort({confirmImport:undefined}),{code:'T3_D7_HYBRID_OWNER_NOT_READY'});
   assert.throws(()=>makePort({protectionProfile:'AUTO'}),{code:'T3_D7_PROTECTION_PROFILE_UNSUPPORTED'});
   await assert.rejects(port.open({ciphertext:new Uint8Array(32)}),{code:'T3_D7_NATIVE_PLAINTEXT_PRIVATE'});
 });
 await t.test('real native seal, two independently generated recipients, exact bytes',async()=>{
   sealed=await seal();assert.equal(sealed.profile,H);assert.equal(sealed.savedToDevice,false);assert.equal(sealed.recipientImported,false);
   assert.equal(requireHybridCarrier(sealed.ciphertext,2),2);assert.equal(sealed.ciphertextSha256,sha(sealed.ciphertext));assert.equal(sealed.archiveSha256,archiveSha256);
   for(const k of keys.slice(0,2)){const opened=decrypt(sealed.ciphertext,k);try{assert.deepEqual(opened,archive);}finally{opened.fill(0);}}
   assert.ok(sender.proofCount>0);
 });
 await t.test('wrong workspace and substituted export refused before native seal',async()=>{
   const n=nSeal;await assert.rejects(port.seal({workspace_id:'ws:foreign',archiveBytes:archive}),{code:'T3_D7_SELECTED_WORKSPACE_MISMATCH'});
   const other=archive.slice();other[other.length-1]^=1;await assert.rejects(port.seal({workspace_id:sourceWs,archiveBytes:other}),/ORIGINAL_EXPORT_REQUIRED/);assert.equal(nSeal,n);
 });
 await t.test('a boolean or mismatched human confirmation cannot seal',async()=>{
   const n=nSeal;for(const v of [true,{status:'CONFIRMED',approvalDigest:'0'.repeat(64)}]){humanSeal=()=>v;try{await assert.rejects(seal(),{code:'T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED'});}finally{humanSeal=ack;}}assert.equal(nSeal,n);
 });
 for(const field of ['policyEpoch','authorityEpoch','providerSha256','sourceExportRef','sourceRevisionRef','recipients']){
  await t.test('changed '+field+' denied before encryption',async()=>{
   const n=nSeal;planMutation=p=>{if(field==='recipients')p.recipients[0].keyVersion='key:changed';else p[field]=field==='providerSha256'?'f'.repeat(64):'changed:1';return p;};
   try{await assert.rejects(seal(),{code:'T3_D7_PROTECTION_PLAN_CHANGED'});}finally{planMutation=null;}assert.equal(nSeal,n);
  });
 }
 await t.test('receipt mismatch and classic carrier cannot be returned as hybrid',async()=>{
   for(const mutate of [r=>({...r,approvalDigest:'0'.repeat(64)}),r=>({...r,ciphertextSha256:'0'.repeat(64)})]){
    sealMutation=mutate;try{await assert.rejects(seal(),{code:'T3_D7_AGE_OWNER_RECEIPT_MISMATCH'});}finally{sealMutation=null;}
   }
   const classic=encrypt(archive,[legacy.pub],'ALLOW_INSECURE');
   sealMutation=r=>({...r,ciphertext:classic,ciphertextSha256:sha(classic)});
   try{await assert.rejects(seal(),{code:'T3_D7_HYBRID_CARRIER_REQUIRED'});}finally{sealMutation=null;}
   const n=nPreview;await assert.rejects(port.previewInOriginalKernel({ciphertext:classic}),{code:'T3_D7_HYBRID_CARRIER_REQUIRED'});assert.equal(nPreview,n);
 });
 await t.test('wrong real key, tamper and truncation fail before original preview',async()=>{
   const n=nPreview;receiveKey=keys[2];current={...nativeBindings[2]};
   try{await assert.rejects(preview(),/NATIVE_TEST_CLI_FAILED/);}finally{receiveKey=keys[1];current={...nativeBindings[1]};}
   const corrupted=sealed.ciphertext.slice();corrupted[corrupted.length-1]^=1;
   for(const cipher of [corrupted,sealed.ciphertext.subarray(0,-1)])await assert.rejects(port.previewInOriginalKernel({ciphertext:cipher}),/NATIVE_TEST_CLI_FAILED/);
   assert.equal(nPreview,n);
 });
 await t.test('changed recipient binding blocks commit; human denial makes no write',async()=>{
   const p=await preview(),n=nCommit;assert.equal(p.ciphertextSha256,sealed.ciphertextSha256);assert.equal(p.profile,H);
   current={...current,keyVersion:'key:changed'};
   try{await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)),{code:'T3_D7_NATIVE_PREVIEW_BINDING_INVALID'});}finally{current={...nativeBindings[1]};}
   humanImport=()=>true;try{await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)),{code:'T3_D7_EXACT_HUMAN_CONFIRMATION_REQUIRED'});}finally{humanImport=ack;}
   assert.equal(nCommit,n);
   humanImport=q=>{current={...current,policyEpoch:'policy:changed'};return ack(q);};
   try{await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)),{code:'T3_D7_NATIVE_PREVIEW_BINDING_INVALID'});}finally{current={...nativeBindings[1]};humanImport=ack;}
   assert.equal(nCommit,n);
   const r=await port.commitInOriginalKernel(commitArgs(p.handle));assert.equal(r.package_digest,pd);assert.equal(nCommit,n+1);
   await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)));assert.equal(nCommit,n+1);
   const fresh=makePort(),observed=await fresh.readbackInOriginalKernel(readArgs(p.handle));assert.equal(observed.status,'OWNER_READBACK_CONFIRMED');assert.equal(observed.ciphertextSha256,sealed.ciphertextSha256);assert.equal(nCommit,n+1);
   await assert.rejects(fresh.readbackInOriginalKernel({...readArgs(p.handle),ciphertextSha256:'0'.repeat(64)}),{code:'T3_D7_NATIVE_KERNEL_READBACK_INVALID'});
 });
 await t.test('lost ACK never repeats original write; fresh D7 reads fixture disk receipt',async()=>{
   const p=await preview(),n=nCommit;lostAck=true;
   try{await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)),{code:'T3_D7_NATIVE_OUTCOME_UNKNOWN'});}finally{lostAck=false;}
   assert.equal(nCommit,n+1);await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)));assert.equal(nCommit,n+1);
   const fresh=makePort(),r=await fresh.readbackInOriginalKernel(readArgs(p.handle));assert.equal(r.status,'OWNER_READBACK_CONFIRMED');assert.equal(nCommit,n+1);
 });
 await t.test('cancel uses exact confirmation and cannot be committed',async()=>{
   const p=await preview(),n=nCommit;assert.equal(await port.cancelInOriginalKernel({preview_token:p.handle.preview_token}),true);assert.equal(nCancel,1);
   await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)));assert.equal(nCommit,n);
 });
 await t.test('original signed D1 denies changed import scope before fixture Kernel writes',async()=>{
   const p=await preview(),n=nCommit;const q=commitArgs(p.handle);q.plan.target_workspace='ws:foreign';
   await assert.rejects(port.commitInOriginalKernel(q),{code:'T3_D7_NATIVE_OUTCOME_UNKNOWN'});assert.equal(nCommit,n);
 });
 await t.test('real signed receiver revocation denies commit even after authentic opening',async()=>{
   const p=await preview(),n=nCommit;receiver.revoke();
   await assert.rejects(port.commitInOriginalKernel(commitArgs(p.handle)),{code:'T3_D7_NATIVE_OUTCOME_UNKNOWN'});assert.equal(nCommit,n);
   const before=nPreview;await assert.rejects(preview());assert.equal(nPreview,before);assert.ok(receiver.proofCount>0);
 });
 await t.test('real signed sender revocation during confirmation denies encryption',async()=>{
   const n=nSeal;humanSeal=q=>{sender.revoke();return ack(q);};try{await assert.rejects(seal());}finally{humanSeal=ack;}assert.equal(nSeal,n);
 });
 console.log(JSON.stringify({scope:'REAL_AGE_AND_ORIGINAL_SIGNED_D1_TEST_KERNEL',sourceProofs:sender.proofCount,recipientProofs:receiver.proofCount,sealCalls:nSeal,fixturePreviewCalls:nPreview,fixtureCommitCalls:nCommit,fixtureCancelCalls:nCancel,fixtureReadbacks:nReadback,actualKernelStore:'NOT_RUN',privateOwner:'NOT_RUN',installedProduct:'NOT_RUN',humanAcceptance:'SIMULATED',nativeReleaseProofSignature:'NOT_VERIFIED'}));
});
