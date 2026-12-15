// Source qualification: execute the immutable qualified ORIGINAL T2 runtime.
// Only browser platform storage and Web Locks are provided by a Node test
// environment. No replacement Kernel, codec, browser automation, fake T2
// receipts or claim of installed Windows GUI/production Access acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {materializeOriginalAdminT2Product} from '../scripts/materialize-original-admin-t2-product.mjs';
import {materializeOriginalAgentT2Product,buildOriginalAgentOneDist} from '../scripts/build-original-agent-one-dist.mjs';
import {assembleSignedControlDist} from '../scripts/assemble-signed-control-dist.mjs';
import {assertQualifiedKernelArtifact} from '../src/factory2/products/domain-completion/independent-browser-witness.mjs';
import {CANDIDATE_KERNEL_ARTIFACT,UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,selectQualificationKernelCandidate}
  from '../scripts/installed-kernel-candidate.mjs';
import {assertInstalledOriginalKernelArtifact,PORTABLE_KERNEL_ARTIFACT} from '../scripts/installed-kernel-selection.mjs';
import {companyExchangeServiceId} from '../src/t3/company-exchange-profile.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {createTrustedReconciliationKernelApply} from '../src/t3/reconciliation-kernel-apply.mjs';
import {managementKeyParts,managementEvent,ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA,MANAGEMENT_RECORD,MANAGEMENT_DOCUMENT} from '../src/t3/management-analysis-record.mjs';
import {companyWorkRecordKeyParts,companyWorkEventPayload,readOriginalCompanyWorkspace,
  validateCompanyMergeReceipt,projectCompanyManagementQueue} from '../src/t3/company-workspace-readback.mjs';
import {createTrustedOriginalCompanyWorkspacePersistence} from '../src/t3/original-company-workspace-persistence.mjs';

const qualified=process.env.IWXA_COMPANY_TEST_QUALIFIED_T2;
const idbModule=process.env.IWXA_COMPANY_TEST_IDB_MODULE;
const candidateDir=process.env.IWXA_COMPANY_TEST_CANDIDATE_T2;
const candidateReceipt=process.env.IWXA_COMPANY_TEST_CANDIDATE_RECEIPT;
const requestedCandidate=process.env.IWXA_COMPANY_TEST_CANDIDATE_ID??CANDIDATE_KERNEL_ARTIFACT;
const realCompiledUi=process.env.IWXA_COMPANY_TEST_COMPILED_T3;
// Ordinary builds use the accepted platform pin. An explicit candidate
// keeps its own historical qualified base as declared in the registry.
const artifactId=candidateDir
  ?selectQualificationKernelCandidate(requestedCandidate).baseQualifiedArtifactId
  :PORTABLE_KERNEL_ARTIFACT;
// Optional continuation of the existing real model/Core qualification.
// This is a source witness, not the installed signed-holder ceremony:
// the original Kernel and Exchange are real; admission is still a fixture.
const bridgePath=process.env.IWXA_COMPANY_TEST_COLD_MANAGEMENT_SOURCE;
const nativeRoles=process.env.IWXA_COMPANY_TEST_NATIVE_SIGNED_ROLES==='1';
const nativeCompanyKernel=process.env.IWXA_COMPANY_TEST_NATIVE_COMPANY_KERNEL==='1';
assert.ok(!nativeCompanyKernel||nativeRoles,'NATIVE_COMPANY_KERNEL_REQUIRES_NATIVE_ROLES');
const nativeFetch=globalThis.fetch.bind(globalThis);
assert.ok(!(nativeRoles&&bridgePath),'SELECT_ONE_EXACT_QUALIFICATION_ROUTE');
const bridge=bridgePath?JSON.parse(readFileSync(bridgePath,'utf8')):null;
const sha=s=>createHash('sha256').update(s).digest('hex');
if(bridge){
  assert.equal(bridge.schema,'ADMIN06_SOURCE_TEST_COLD_BRIDGE/1');
  assert.equal(bridge.authorityFixture,true);
  assert.equal(bridge.source.schema,'IWXA_AGENT_MANAGEMENT_ANALYSIS_PUBLICATION_SOURCE/1');
  assert.equal(bridge.source.humanAccepted,true);
  assert.equal(bridge.source.originalCoreReadback,true);
  assert.equal(sha(bridge.source.text),bridge.selection.contentSha256);
  assert.equal(bridge.source.contentSha256,bridge.proof.contentSha256);
  assert.equal(bridge.selection.contentSha256,bridge.proof.contentSha256);
  assert.equal(bridge.selection.agentTaskId,bridge.proof.taskId);
  assert.equal(bridge.selection.resultId,bridge.proof.resultId);
  assert.equal(bridge.selection.objectiveSha256,bridge.proof.objectiveSha256);
  assert.match(bridge.proof.modelDigest,/^[a-f0-9]{64}$/);
  assert.match(bridge.proof.runRecordSha256,/^[a-f0-9]{64}$/);
  assert.ok(process.env.IWXA_COMPANY_TEST_CENTER_FOLLOWUP_MODULE,'EXACT_CENTER_FOLLOWUP_REQUIRED');
}
const ws=bridge?.selection.workspaceId??'ws:corporate-roundtrip',
  org=bridge?.selection.organizationId??'org:corporate-roundtrip';
const put=(root,path,value)=>{
  const dest=join(root,path);mkdirSync(dirname(dest),{recursive:true});
  writeFileSync(dest,typeof value==='string'?value:JSON.stringify(value));return dest;
};
const json=(root,path)=>JSON.parse(readFileSync(join(root,path),'utf8'));
const full={workspaces:[ws],include_history:true,include_assets:true,include_relations:true,include_schemas:true};
const merge={mode:'merge',target_workspace:ws,conflict:'fail',include_workspaces:[ws],
  include_history:true,include_assets:true,include_relations:true};

// The original JS facade can materialize absent optional Event fields as
// undefined; the original JSON archive omits those keys. Compare the exact
// defined data, including all optional fields when present. Do not normalize
// timestamps, nulls, payloads, IDs, actor/service identity or revisions.
const optionalEventFields=['causation_id','correlation_id','idempotency_key','object_id','revision'];
function eventWire(event){
  assert.ok(event&&typeof event.event_id==='string','ORIGINAL_EVENT_MISSING');
  const copy={...event};
  for(const key of optionalEventFields)if(copy[key]===undefined)delete copy[key];
  return copy;
}
function assertHistoryContains(actual,expected){
  assert.equal(new Set(actual.map(e=>e.event_id)).size,actual.length,
    'ORIGINAL_EVENT_DUPLICATED');
  for(const event of expected)
    assert.deepEqual(eventWire(actual.find(e=>e.event_id===event.event_id)),eventWire(event));
}
test('event wire equality only ignores absent original optional fields',()=>{
  const event={event_id:'event:1',event_type:'workspace.created',workspace_id:ws,
    service_id:'iwxa.personal-agent.workspace',occurred_at:'2026-11-25T00:00:00.000Z',
    payload:{profile:'generic'},object_id:undefined};
  assertHistoryContains([JSON.parse(JSON.stringify(event))],[event]);
  for(const patch of [{object_id:null},{revision:1},{causation_id:'event:prior'},
    {occurred_at:'2026-11-25T00:00:01.000Z'},{payload:{profile:'other'}},
    {service_id:'iwxa.admin-center.workspace'}])
    assert.throws(()=>assertHistoryContains([{...event,...patch}],[event]),{code:'ERR_ASSERTION'});
  assert.throws(()=>assertHistoryContains([event,event],[event]),{code:'ERR_ASSERTION'});
  assert.throws(()=>assertHistoryContains([],[event]),{code:'ERR_ASSERTION'});
});

// The actual product recipes must admit the explicit original candidate.
// No post-assembly runtime replacement or self-declared build hashes.
function candidateSelection(verified){
  assert.equal(Boolean(candidateDir),Boolean(candidateReceipt),'CANDIDATE_INPUT_PAIR_REQUIRED');
  if(!candidateDir)return undefined;
  assert.ok([CANDIDATE_KERNEL_ARTIFACT,UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT].includes(requestedCandidate),'COMPANY_CANDIDATE_ID_INVALID');
  const pin=selectQualificationKernelCandidate(requestedCandidate);
  const receipt=JSON.parse(readFileSync(candidateReceipt,'utf8'));
  assert.equal(receipt.schema,'IWXA_T2_KERNEL_CANDIDATE_ARCHIVE/1');
  assert.equal(receipt.status,'SOURCE_AND_BUILD_PASS_CANDIDATE_UNACCEPTED');
  for(const key of ['artifactId','baseQualifiedArtifactId','sourceCommit','archiveSha256',
    'kernel','contract','releaseAccepted','productionActivation','files'])
    assert.deepEqual(receipt[key],pin[key],'CANDIDATE_ARCHIVE_IDENTITY_MISMATCH:'+key);
  for(const row of verified.files){
    const next=pin.files.find(f=>f.path===row.path);
    assert.ok(next);
    if(row.path==='_iwxa/runtime/0.3.6/runtime.js')assert.notEqual(row.sha256,next.sha256);
    else assert.equal(row.sha256,next.sha256);
  }
  assertInstalledOriginalKernelArtifact(candidateDir,requestedCandidate);
  assert.throws(()=>assertInstalledOriginalKernelArtifact(qualified,requestedCandidate),
    /FILE_DIGEST_MISMATCH/,'old accepted bytes cannot claim the candidate identity');
  assert.throws(()=>assertQualifiedKernelArtifact(candidateDir,{kernel:'0.3.6',contract:'1.3.0',artifactId}),
    /KERNEL_ARTIFACT_MISMATCH/,'candidate must not be admitted under the prior accepted ID');
  return requestedCandidate;
}
test(candidateDir?'original K036 source-built UNACCEPTED candidate cross-product complete archive and repeated same-Workspace merge':
  'original qualified T2 cross-product complete archive and repeated same-Workspace merge',async()=>{
  assert.ok(qualified&&existsSync(join(qualified,'_iwxa/runtime/0.3.6/runtime.js')),
    'QUALIFIED_ORIGINAL_T2_REQUIRED');
  assert.ok(idbModule&&existsSync(idbModule),'TEST_INDEXEDDB_PLATFORM_REQUIRED');
  const idb=await import(pathToFileURL(resolve(idbModule)).href);
  // A Node BroadcastChannel owns a ref'ed MessagePort; close only the
  // channels created inside this browser-platform test realm on exit.
  const globals=new Map(),channels=new Set();
  const setGlobal=(name,value)=>{
    if(!globals.has(name))globals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
  };
  const PlatformBroadcastChannel=globalThis.BroadcastChannel;
  if(typeof PlatformBroadcastChannel==='function'){
    setGlobal('BroadcastChannel',class extends PlatformBroadcastChannel{
      constructor(name){super(name);channels.add(this);}
      close(){try{super.close();}finally{channels.delete(this);}}
    });
  }
  for(const [name,value] of Object.entries(idb))if(name.startsWith('IDB')&&typeof value==='function')
    setGlobal(name,value);
  // Sequential source test: real runtime's lock callback is executed once
  // per request. No concurrency or native OS locking claim is made.
  setGlobal('navigator',{locks:{
    request:async(_name,options,callback)=>typeof options==='function'
      ?options({name:_name}):callback({name:_name})}});
  setGlobal('window',globalThis);
  const tmp=mkdtempSync(join(tmpdir(),'iwxa-company-runtime-'));
  let active=null;
  const staged=[];
  try{
    const verified=assertQualifiedKernelArtifact(qualified,{kernel:'0.3.6',contract:'1.3.0',artifactId});
    const qualificationKernelCandidate=candidateSelection(verified);
    const input=qualificationKernelCandidate?candidateDir:qualified;
    const selected=assertInstalledOriginalKernelArtifact(input,qualificationKernelCandidate);
    const compiled=realCompiledUi?resolve(realCompiledUi):join(tmp,'compiled');
    if(qualificationKernelCandidate)
      assert.ok(realCompiledUi,'CANDIDATE_REAL_COMPILED_T3_REQUIRED');
    if(!realCompiledUi){
      for(const file of ['signed-workspace.html','isolated-signed-workspace.html','trusted-kernel-realm.html'])
        put(compiled,file,'<base href="/workspace/"><script type="module" src="/workspace/assets/fixture.js"></script>');
      put(compiled,'assets/fixture.js','// test-only compiled UI placeholder: not executed');
      put(compiled,'favicon.ico','fixture');
    }
    // A genuine candidate is only usable in the two native corporate
    // profiles, not as a normal site, browser domain or test fixture.
    if(qualificationKernelCandidate){
      assert.throws(()=>assembleSignedControlDist({t2Dist:input,t3Build:compiled,
        outputDir:join(tmp,'forbidden-web-dist'),qualificationKernelCandidate}),
        /CANDIDATE_NATIVE_CORPORATE_QUALIFICATION_ONLY/);
      assert.throws(()=>assembleSignedControlDist({t2Dist:input,t3Build:compiled,
        outputDir:join(tmp,'forbidden-fixture-dist'),qualificationKernelCandidate,
        testOnlyUnqualifiedFixture:true}),/CANDIDATE_NATIVE_CORPORATE_QUALIFICATION_ONLY/);
      assert.equal(existsSync(join(tmp,'forbidden-web-dist')),false);
      assert.equal(existsSync(join(tmp,'forbidden-fixture-dist')),false);
    }
    async function stage(which){
      const agent=which==='agent'||which==='agent-third';
      const productId=agent?'iwxa.personal-agent':'iwxa.admin-center';
      const serviceId=productId+'.workspace',origin=which==='agent-third'?'http://127.0.0.1:18884':agent?'http://127.0.0.1:18883':'http://127.0.0.1:18885';
      const profile={schema:agent?'IWXA_AGENT_ORIGINAL_T2_PRODUCT_PROFILE/1':'IWXA_ADMIN_ORIGINAL_T2_PRODUCT_PROFILE/1',
        productId,serviceId,origin,configVersion:agent?'0.6.0':'0.3.0-dev.1',workspaceProfile:'generic',
        localStoreName:'iwxa-local',kernelVersion:'0.3.6',runtimeContract:'1.3.0',
        qualifiedArtifactId:agent?PORTABLE_KERNEL_ARTIFACT:'iwxa-kernel-k036-same-store-history-20261019-qualified.1',
        authorizedNativeOwner:agent?'ORIGINAL_T3_SIGNED_EMPLOYEE':'ORIGINAL_T3_SIGNED_ADMIN',
        ...(agent?{authorizedResultRecipient:null,installedAgentT3Mode:'EXPLICIT_OPT_IN'}:{installedAdminT3Mode:'EXPLICIT_OPT_IN'})};
      const profilePath=nativeCompanyKernel&&which==='agent'
        ?join(process.env.IWXA_NATIVE_ROLE_AGENT_ROOT,'config/original-t2-agent-product.json')
        :put(tmp,which+'.json',profile);
      if(nativeCompanyKernel&&which==='agent')assert.deepEqual(JSON.parse(readFileSync(profilePath,'utf8')),profile);
      const source=join(tmp,which+'-source'),dist=join(tmp,which+'-dist');
      const product=agent
        ?await materializeOriginalAgentT2Product({qualifiedKernelDist:input,agentProfile:profilePath,outputRoot:source,qualificationKernelCandidate})
        :await materializeOriginalAdminT2Product({qualifiedKernelDist:input,centerProfile:profilePath,outputRoot:source,qualificationKernelCandidate});
      let assembled;
      if(agent){
        const receiptPath=join(tmp,which+'-assembled-receipt.json');
        const built=buildOriginalAgentOneDist({t2Dist:source,t3Build:compiled,outputDir:dist,
          receiptPath,desktopAgentControlOnly:true,qualificationKernelCandidate});
        assembled=JSON.parse(readFileSync(receiptPath,'utf8'));
        assert.equal(built.productId,'iwxa.personal-agent');
        assert.equal(built.original_qualified_artifact,assembled.original_qualified_artifact);
      }else{
        assembled=assembleSignedControlDist({t2Dist:source,t3Build:compiled,outputDir:dist,
          qualificationKernelCandidate,installedOriginalAdminD3:true,desktopAdminControlOnly:true});
      }
      assert.equal(assembled.original_kernel,'0.3.6');
      assert.equal(assertInstalledOriginalKernelArtifact(dist,qualificationKernelCandidate).artifactSha256,selected.artifactSha256);
      if(qualificationKernelCandidate){
        assert.equal(product.originalQualifiedArtifactId,null);
        assert.equal(assembled.original_qualified_artifact,null);
        for(const receipt of [product,assembled]){
          assert.equal(receipt.original_kernel_candidate_artifact,selected.artifactId);
          assert.equal(receipt.original_kernel_candidate_archive_sha256,selected.archiveSha256);
          assert.equal(receipt.original_kernel_release_accepted,false);
        }
      }else assert.equal(assembled.original_qualified_artifact,artifactId);
      if([UNIFIED_PROTECTED_HISTORY_CANDIDATE_ARTIFACT,COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT].includes(qualificationKernelCandidate)){
        assert.equal(assembled.original_protected_history_read_registered,agent);
        assert.equal(assembled.original_protected_history_write_activated,false);
      }
      const runtimePath=join(dist,'_iwxa/runtime/0.3.6/runtime.js');
      const runtime=await import(pathToFileURL(runtimePath).href);
      const productStage={runtime,serviceId,origin,dist,db:new idb.IDBFactory(),domain:json(dist,'_iwxa/domain.json'),current:json(dist,'_iwxa/current.json')};
      staged.push(productStage);return productStage;
    }
    const source=nativeRoles&&!nativeCompanyKernel?null:await stage('agent'),recipient=await stage('admin');
    if(nativeCompanyKernel)assert.notEqual(source.db,recipient.db);
    const third=bridge?await stage('agent-third'):null;
    if(third)assert.ok(source.db!==recipient.db&&source.db!==third.db&&recipient.db!==third.db);
    setGlobal('fetch',async(input)=>{
      assert.ok(active,'ORIGINAL_RUNTIME_TEST_ORIGIN_MISSING');
      const url=new URL(typeof input==='string'?input:input.url??String(input),active.origin);
      if(url.origin!==active.origin||!url.pathname.startsWith('/_iwxa/')||url.pathname.includes('..'))
        return new Response('',{status:403});
      const file=join(active.dist,...url.pathname.slice(1).split('/'));
      return existsSync(file)?new Response(readFileSync(file),{status:200,
        headers:{'Content-Type':url.pathname.endsWith('.json')?'application/json':'application/octet-stream'}}):new Response('',{status:404});
    });
    async function activate(s,{nativeOnly=false}={}){
      active=s;
      setGlobal('indexedDB',s.db);
      setGlobal('location',new URL(s.origin+'/workspace/'));
      const ctx={domain:s.domain,current:s.current,origin:s.origin};
      const product=await s.runtime.connect({service_id:s.serviceId,required_levels:['T1','T2']},ctx);
      const exchange=await s.runtime.connect({service_id:companyExchangeServiceId(s.serviceId),required_levels:['T1','T2']},ctx);
      assert.equal(product.contract_version,'1.3.0');assert.equal(exchange.runtime_version,'0.3.6');
      assert.equal(product.mode,'full');assert.equal(exchange.mode,'full');
      assert.ok(!product.granted_operations.includes('t1.purgeCommit'));
      assert.ok(exchange.granted_operations.includes('t2.importCommit'));
      const kernel={sessionInfo:{contract_version:product.contract_version,service_id:s.serviceId},
        hasOperation:op=>product.granted_operations.includes(op)};
      for(const name of ['getWorkspace','getObject','listObjects','listEventsSince','commitObjectGraph'])
        kernel[name]=(...args)=>product.t1[name](...args);
      for(const name of ['exportPreview','exportPackage','confirmExport','importPreview','importCommit','importCancel'])
        kernel[name]=(...args)=>exchange.t2[name](...args);
      if(nativeOnly)return {product,exchange,kernel};
      // This is a test signed-port fixture, not production signatures.
      // The real T2 dispatch, parser, transaction and receipt are unchanged.
      const context={kind:'CORP',context_id:'context:corp',actor_id:'person:employee',
        principal_id:org,role_id:'role:employee',grant_id:'grant:corp',realm_id:'realm:corp',
        audience:'host:t3',resource:ws,purpose:'purpose:work',workspace_id:ws,
        organization_id:org,scope_revision:1};
      const dg='a'.repeat(64),access={currentContext:()=>context,actionFor:()=> 'action:work',
        operationDigest:()=>dg,authorize:()=>({
          schema:'IWXA_T3_ORGANIZATION_OPERATION_DECISION/1',allowed:true,outcome:'PERMITTED',
          evidenceOnly:true,requestDigest:dg,policyDigest:dg,statusSequence:1,organizationId:org,
          workspaceId:ws,grantId:context.grant_id,operationDigest:dg,evidenceDigest:dg,
          productionActivation:false,doesNotTransferData:true,doesNotAcceptCorporateCopy:true,
          validUntil:new Date(Date.now()+60000).toISOString()}),verifyDecisionBinding:()=>true};
      const bound=createSubjectKernelBinding({kernel,access,previewSession:{},corporateBusinessExchange:true});
      return {product,exchange,kernel,bound,context,access};
    }
    if(nativeRoles){
      const original=await activate(recipient,{nativeOnly:true});
      const kernel={...original.kernel,
        createWorkspace:(...args)=>original.product.t1.createWorkspace(...args),
        putObject:(...args)=>original.product.t1.putObject(...args),
        getObject:async(...args)=>{
          try{return await original.product.t1.getObject(...args);}
          catch(error){if(error?.code==='OBJECT_NOT_FOUND')return null;throw error;}
        }};
      const {qualifyNativeSignedRoles}=await import('./admin06-native-signed-roles.mjs');
      const qualifyCompanyKernel=nativeCompanyKernel?async args=>{
        const {qualifyAttachedCompanyTask}=await import('./admin06-native-company-kernel-witness.mjs');
        try{
          const initial=await activate(source,{nativeOnly:true});
          return await qualifyAttachedCompanyTask({...args,dist:source.dist,origin:source.origin,nativeFetch,
            product:initial.product,kernel:initial.kernel,reopen:async()=>{
              await source.runtime.__resetKernelStoreForTests();
              return activate(source,{nativeOnly:true});
            }});
        }finally{
          await source.runtime.__resetKernelStoreForTests();
          await activate(recipient,{nativeOnly:true});
        }
      }:null;
      await qualifyNativeSignedRoles({kernel,workRoot:join(tmp,'native-roles'),qualifyCompanyKernel});
      return;
    }
    const a=await activate(source);
    await a.product.t1.createWorkspace({workspace_id:ws,profile:'generic'});
    const rows=[];
    for(const [kind,artifactId,text] of [['TASK','task:roundtrip','Task text'],['RESULT','result:roundtrip','Result text']]){
      const data={schema:'IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1',kind,artifactId,
        operationId:'operation:'+kind,organizationId:org,workspaceId:ws,executorId:'person:employee',
        taskId:'task:roundtrip',taskRevisionId:'b'.repeat(64),taskPackageSha256:'c'.repeat(64),
        mimeType:'text/plain',text,sha256:sha(text),
        sourceKind:kind==='TASK'?'ORIGINAL_SIGNED_TASK':'ORIGINAL_AGENT_HUMAN_ACCEPTED'};
      const token=sha(JSON.stringify(companyWorkRecordKeyParts(data))),objectId='company:work:'+token;
      const applied=await a.product.t1.commitObjectGraph({workspace_id:ws,idempotency_key:token,
        object:{object_id:objectId,schema_id:'iwxa.t3.company-work-record',schema_version:'1.0.0',data,base_revision:0},
        event:{event_type:'iwxa.company.work-record.committed',payload:companyWorkEventPayload(data,objectId)}});
      rows.push(applied.object);
    }
    await a.product.t1.putRelation({workspace_id:ws,relation_id:'relation:roundtrip',
      from_object_id:rows[0].object_id,to_object_id:rows[1].object_id,kind:'result-of',
      event:{event_type:'iwxa.company.test.relation'}});
    // The original package maps asset IDs to archive paths. Use a portable
    // filename-safe identifier, never a colon-delimited logical object ID.
    const attachment=Uint8Array.from([0,1,2,3,255]);
    await a.product.t1.putAsset({workspace_id:ws,asset_id:'asset-roundtrip',
      object_id:rows[1].object_id,mime:'application/octet-stream',bytes:attachment,base_revision:0,
      event:{event_type:'iwxa.company.test.asset'}});
    // Independent management work is not an employee Task carrier.
    // Check actual service registration and physical archive transport of the full document.
    const submissionId='e'.repeat(32),agentTaskId='TASK-CHAT-'+sha(submissionId).slice(0,24);
    const objective='Проверить план работ подразделения',resultId='RES-management-roundtrip';
    const acceptedResultText=JSON.stringify({schema:'IWXA_T3_COMPANY_ACCEPTED_RESULT/1',
      origin:{agent_task_id:agentTaskId,agent_result_id:resultId,review_id:'REVIEW-roundtrip',
        accepted_artifact_id:'ACCEPTED-roundtrip',agent_result_sha256:'a'.repeat(64),accepted_artifact_sha256:'b'.repeat(64)},
      accepted_result:{task_id:agentTaskId,result_id:resultId,summary:'План проверен'},
      human_review:{review_id:'REVIEW-roundtrip',result_ref:{ref_id:resultId},decision:'approve_draft',result_digest:'a'.repeat(64)},
      accepted_artifact:{accepted_artifact_id:'ACCEPTED-roundtrip',result_ref:{ref_id:resultId},
        acceptance_kind:'HUMAN_ACCEPTED_DRAFT',artifact_digest:'b'.repeat(64)}});
    const doc=bridge?JSON.parse(bridge.source.text):{schema:MANAGEMENT_DOCUMENT,organizationId:org,workspaceId:ws,personId:'person:manager',
      submissionId,agentTaskId,objective,objectiveSha256:sha(objective),resultId,sources:[],acceptedResultText};
    const analysisText=bridge?bridge.source.text:JSON.stringify(doc);
    const analysisData={schema:MANAGEMENT_RECORD,organizationId:org,workspaceId:ws,personId:doc.personId,
      submissionId:doc.submissionId,agentTaskId:doc.agentTaskId,resultId:doc.resultId,objectiveSha256:doc.objectiveSha256,contentSha256:sha(analysisText),
      sourceCount:doc.sources.length,title:doc.objective,mimeType:'application/json',text:analysisText};
    const analysisToken=sha(JSON.stringify(managementKeyParts(analysisData))),analysisObjectId='company:analysis:'+analysisToken;
    if(bridge){
      // Execute the ORIGINAL management publication owner against the real
      // Agent Kernel, not a hand-constructed graph put of the model bytes.
      // The callback here is the exact retained Core readback from the
      // previous Python process. Authority and the callback transport are
      // source-test fixtures, not installed signed-holder evidence.
      const selection=bridge.selection;
      for(const k of ['organizationId','workspaceId','personId','submissionId','agentTaskId','objectiveSha256','resultId'])
        assert.equal(doc[k],selection[k]);
      assert.deepEqual(doc.sources,selection.sources);
      let callbackReads=0;
      const scopedAccess=write=>{
        const action=write?'object.write':'workspace.read';
        const context={...a.context,actor_id:doc.personId,
          purpose:write?'workspace.work':'workspace.read'};
        return {currentContext:()=>context,actionFor:()=>action,
          operationDigest:input=>sha(JSON.stringify(input)),
          authorize:request=>({...a.access.authorize(request),requestDigest:sha(JSON.stringify(request))}),
          verifyDecisionBinding:(request,decision)=>decision.requestDigest===sha(JSON.stringify(request))};
      };
      const owner=()=>createTrustedOriginalCompanyWorkspacePersistence({
        kernel:a.kernel,selectSignedAccess:op=>scopedAccess(op==='commitObjectGraph'),
        readOriginalSignedTask:()=>{throw Error('NO_INCOMING_MANAGEMENT_TASK');},
        readInstalledCompanyArtifact:()=>{throw Error('NO_EMPLOYEE_ARTIFACT_FOR_MANAGEMENT');},
        isHostActive:()=>true,
        readOriginalManagementHolder:()=>({
          schema:'IWXA_T3_ORIGINAL_MANAGEMENT_HOLDER_SESSION/1',
          organizationId:org,workspaceId:ws,personId:doc.personId,
          contextEpoch:selection.contextEpoch,credentialKeyId:'key:manager-source-test',
          originalReadback:true,independentHolder:true,holderProofVerified:true,
          holderProofValidUntil:new Date(Date.now()+60000).toISOString(),
          productionActivation:false,authorizationEstablished:false,
          groupStates:{observe:'SIGNED_ACTIVE',issue:'SIGNED_ACTIVE',review:'SIGNED_ACTIVE'}}),
        readInstalledManagementAnalysis:async requested=>{
          assert.deepEqual(requested,selection);callbackReads++;
          return structuredClone(bridge.source);
        }
      });
      const published=await owner().commitManagementAnalysis(selection);
      assert.equal(published.originalObjectId,analysisObjectId);
      assert.equal(published.originalKernelReadback,true);
      assert.equal(published.state,'MANAGEMENT_ANALYSIS_PUBLISHED');
      assert.equal(published.deliveredToCompany,false);
      assert.equal(published.applicationPerformed,false);
      assert.equal(published.decisionMade,false);
      assert.equal(callbackReads,2);
      const recovered=await owner().recoverManagementAnalysis(selection);
      assert.equal(recovered.alreadyCommitted,true);
      assert.equal(recovered.contentSha256,selection.contentSha256);
      assert.equal(callbackReads,2);
      console.log('ADMIN06_REAL_CORE_SOURCE_ORIGINAL_PUBLICATION_PASS');
    }else{
      await a.product.t1.commitObjectGraph({workspace_id:ws,idempotency_key:analysisToken,
        object:{object_id:analysisObjectId,schema_id:ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA,schema_version:'1.0.0',base_revision:0,data:analysisData},
        event:managementEvent(analysisData,{object_id:analysisObjectId})});
    }
    const preview=await a.bound.exportPreview(full);
    assert.equal(preview.summary.scope_mode,'workspace');
    assert.equal(preview.counts.objects,3);assert.equal(preview.counts.assets,1);
    const archive=await a.bound.exportPackage(full);
    await a.bound.confirmExport({package_digest:archive.package_digest,workspace_ids:[ws]});
    assert.equal(archive.manifest.counts.relations,1);
    const originalEvents=await a.product.t1.listEventsSince(ws);
    assert.ok(originalEvents.length>=2);
    await source.runtime.__resetKernelStoreForTests();
    const b=await activate(recipient);
    await b.product.t1.createWorkspace({workspace_id:ws,profile:'generic'});
    // The original restricted destination passport is a negative control.
    const narrow=await b.product.t2.importPreview(archive.bytes);
    assert.equal(narrow.preview.scope_mode,'writable_objects');
    assert.ok(narrow.preview.excluded_by_permission.events>0);
    assert.ok(narrow.preview.excluded_by_permission.assets>0);
    await b.product.t2.importCancel(narrow.preview_token);
    const incoming=await b.bound.importPreview(archive.bytes);
    assert.equal(incoming.preview.scope_mode,'workspace');
    assert.equal(incoming.preview.included.events,archive.manifest.counts.events);
    assert.equal(incoming.preview.included.assets,1);
    const receipt=await b.bound.importCommit({preview_token:incoming.preview_token,
      package_digest:incoming.package_digest,plan:merge});
    assert.deepEqual(validateCompanyMergeReceipt(incoming.preview,merge,receipt),[]);
    const observed=await readOriginalCompanyWorkspace({kernel:b.kernel,workspaceId:ws,
      expectedRows:incoming.preview.objects,organizationId:org});
    assert.equal(observed.records.length,2);
    assert.equal(observed.records.find(r=>r.kind==='RESULT').text,'Result text');
    assert.equal(observed.signedReceiptVerified,false);
    assert.equal(observed.managementAnalyses.length,1);
    assert.equal(observed.managementAnalyses[0].objectId,analysisObjectId);
    assert.equal(observed.managementAnalyses[0].text,analysisText);
    if(bridge){
      const {prepareManagementAnalysisFollowup,recheckManagementAnalysisFollowup,managementFollowupTaskText}
        =await import(pathToFileURL(resolve(process.env.IWXA_COMPANY_TEST_CENTER_FOLLOWUP_MODULE)).href);
      // Read the actual imported Object/Event through the original queue
      // projection and use the existing Center Task-text preparation.
      // The native holder binding below is explicitly a source fixture:
      // no Task has been signed or delivered by this read-only action.
      const binding={organizationId:org,workspaceId:ws,actorId:'person:recipient-manager',
        contextId:'context:recipient-manager',contextEpoch:1};
      const view={status:'D3_HOLDER_READY',queueAvailable:true,taskAvailable:true,holder:{
        organizationId:org,workspaceId:ws,personId:binding.actorId,
        contextId:binding.contextId,contextEpoch:binding.contextEpoch,
        originalReadback:true,independentHolder:true,holderProofVerified:true,
        groupStates:{observe:'SIGNED_ACTIVE',issue:'SIGNED_ACTIVE'}}};
      const queue=async(query={})=>({...await projectCompanyManagementQueue(
        await readOriginalCompanyWorkspace({kernel:b.kernel,workspaceId:ws,organizationId:org}),
        {organizationId:org,workspaceId:ws,...query}),...binding});
      const selected=prepareManagementAnalysisFollowup(view,await queue(),analysisObjectId);
      assert.equal(selected.row.contentSha256,bridge.proof.contentSha256);
      const current=await recheckManagementAnalysisFollowup({view,source:selected,
        invoke:async(command,args)=>{
          assert.equal(command,'center_management_holder_queue');
          assert.deepEqual(args.binding,binding);
          return queue(args.query);
        }});
      assert.equal(current,true);
      const next=managementFollowupTaskText('Проверить остаток и подтвердить план следующей смены.',selected);
      for(const v of [ws,analysisObjectId,doc.resultId,bridge.proof.contentSha256])assert.ok(next.includes(v));
      assert.ok(!next.includes(analysisText));
      console.log('ADMIN06_REAL_MODEL_CENTER_FOLLOWUP_DRAFT_PASS');
    }
    const readEvents=await b.product.t1.listEventsSince(ws);
    assertHistoryContains(readEvents,originalEvents);
    const asset=await b.exchange.t1.getAsset(ws,'asset-roundtrip');
    assert.deepEqual(asset.bytes,attachment);
    assert.equal(asset.asset.service_id,source.serviceId);
    const relation=await b.exchange.t1.getObject(ws,rows[0].object_id);
    assert.ok(relation.relations.outgoing.some(r=>r.relation_id==='relation:roundtrip'));
    // Apply the accepted administrative effect to the SAME original Admin
    // Kernel, but its already provisioned private administrative Workspace.
    // The access fixture is not a production signature; the persisted graph,
    // independent readback, physical archive and transactions are original T2.
    const adminStorage='workspace:registry:'+sha(org+'|'+ws);
    await b.product.t1.createWorkspace({workspace_id:adminStorage,profile:'generic'});
    const effect=sha('accepted administrative effect'),acceptanceId=sha('acceptance'),
      resultRevision=sha('accepted revision'),objId='result:applied:'+effect;
    const target={consumerId:'IWXA_ADMIN_CENTER',processId:'admin.applied-results',
      processVersion:'1',purpose:'application',subjectId:org,workspaceId:ws,dataRootId:'root:org'};
    const adminContext={...b.context,purpose:'application',role_id:'role:manager',
      actor_id:'person:manager',grant_id:b.context.grant_id};
    let approved=false;
    const command={workspace_id:ws,idempotency_key:effect,object:{
      object_id:objId,schema_id:'iwxa.admin.applied-results',schema_version:'1.0.0',
      base_revision:0,data:{schema:'IWXA_T3_ADMIN_APPLIED_RESULTS/1',records:[{
        taskId:'task:roundtrip',taskRevisionId:'b'.repeat(64),resultRevisionId:resultRevision,
        organizationId:org,workspaceId:ws,executorId:'person:employee',
        result:'Result text',acceptanceId}]}},
      event:{event_type:'iwxa.admin.result.applied',payload:{
        reconciliation_acceptance_id:acceptanceId,reconciliation_revision_ids:[resultRevision]}}};
    const makeApply=port=>createTrustedReconciliationKernelApply({
      kernel:port.kernel,access:{...port.access,currentContext:()=>adminContext},
      admission:{inspectAcceptedApplication:async()=>({})},isHostActive:()=>true,
      resolveReceiptWorkspace:async()=>adminStorage,
      stageFromOriginalOwner:()=>({command,binding:{
        schema:'IWXA_T3_APPLICATION_HOST_BINDING/1',effectKey:effect,
        operation:{operationId:'effect:'+effect,payloadDigest:sha('payload'),
          resource:ws,productId:'IWXA_ADMIN_CENTER',audience:adminContext.audience,
          purpose:'application',action:'application.apply'},expectedRevision:0,
        applicationAuthorized:false,writeAllowed:false,hostJitRequired:true,
        explicitHumanDecisionRequired:true,decisionCheckAtCommit:true,
        externalContextCoreApplied:false,commitPrecondition:()=>approved},
        authorizationContext:{operationId:'effect:'+effect,payloadDigest:sha('payload'),
          organizationId:org,workspaceId:ws,dataRootId:target.dataRootId,
          storageScopeDigest:sha('storage'),expectedRevision:0,actorId:adminContext.actor_id,
          principalId:org,roleId:adminContext.role_id,grantId:adminContext.grant_id,
          operationDigest:sha('operation')}}),
      confirmSeparateApply:async()=>{approved=true;return true;}});
    const selection={acceptanceId,revisionIds:[resultRevision],target};
    const applied=await makeApply(b).applyAccepted(selection);
    assert.equal(applied.originalKernelReceipt.workspace_id,adminStorage);
    assert.equal(applied.originalKernelReadback.object.data.records[0].workspaceId,ws);
    const returnArchive=await b.bound.exportPackage(full);
    await b.bound.confirmExport({package_digest:returnArchive.package_digest,workspace_ids:[ws]});
    assert.equal(returnArchive.manifest.counts.objects,3);
    assert.ok(!(await b.product.t1.listEventsSince(ws)).some(e=>e.event_type==='iwxa.admin.result.applied'));
    // Repeat on a new original Runtime connection, same recipient Store.
    await recipient.runtime.__resetKernelStoreForTests();
    const cold=await activate(recipient);
    const recovered=await makeApply(cold).recoverApplied(selection);
    assert.equal(recovered.status,'ORIGINAL_KERNEL_APPLY_READBACK_CONFIRMED');
    assert.equal(recovered.originalEventReadback.workspace_id,adminStorage);
    await assert.rejects(makeApply(cold).applyAccepted(selection),
      {code:'T3_D3_ORIGINAL_EFFECT_ALREADY_RECORDED_USE_RECOVERY'});
    const prior=await readOriginalCompanyWorkspace({kernel:cold.kernel,workspaceId:ws,organizationId:org});
    assert.deepEqual(prior.records,observed.records);
    assert.deepEqual(prior.managementAnalyses,observed.managementAnalyses);
    assertHistoryContains(await cold.product.t1.listEventsSince(ws),readEvents);
    const again=await cold.bound.importPreview(archive.bytes);
    const second=await cold.bound.importCommit({preview_token:again.preview_token,
      package_digest:again.package_digest,plan:merge});
    assert.equal(second.applied.objects_inserted,0);
    assert.equal(second.applied.objects_skipped,3);
    assert.deepEqual(validateCompanyMergeReceipt(again.preview,merge,second),[]);
    assert.deepEqual((await readOriginalCompanyWorkspace({kernel:cold.kernel,workspaceId:ws})).records,observed.records);
    const mergedEvents=await cold.product.t1.listEventsSince(ws);
    assertHistoryContains(mergedEvents,readEvents);
    const coldAsset=await cold.exchange.t1.getAsset(ws,'asset-roundtrip');
    assert.deepEqual(coldAsset.bytes,attachment);
    assert.equal(coldAsset.asset.service_id,source.serviceId);
    await recipient.runtime.__resetKernelStoreForTests();
    if(third){
      // The return archive goes to a third independent, previously empty
      // Agent product Store. No original source or Center storage shared.
      const c=await activate(third);
      await c.product.t1.createWorkspace({workspace_id:ws,profile:'generic'});
      const blank=await readOriginalCompanyWorkspace({kernel:c.kernel,workspaceId:ws,organizationId:org});
      assert.equal(blank.records.length,0);
      assert.equal(blank.managementAnalyses.length,0);
      const incomingThird=await c.bound.importPreview(returnArchive.bytes);
      assert.ok(incomingThird.preview.objects.every(o=>o.schema_id!=='iwxa.admin.applied-results'));
      const thirdReceipt=await c.bound.importCommit({preview_token:incomingThird.preview_token,
        package_digest:incomingThird.package_digest,plan:merge});
      assert.deepEqual(validateCompanyMergeReceipt(incomingThird.preview,merge,thirdReceipt),[]);
      assert.equal(thirdReceipt.applied.objects_inserted,3);
      await third.runtime.__resetKernelStoreForTests();
      const cCold=await activate(third);
      const thirdRead=await readOriginalCompanyWorkspace({kernel:cCold.kernel,workspaceId:ws,organizationId:org});
      assert.deepEqual(thirdRead.records,observed.records);
      assert.deepEqual(thirdRead.managementAnalyses,observed.managementAnalyses);
      assert.equal(sha(thirdRead.managementAnalyses[0].text),bridge.proof.contentSha256);
      assert.equal(thirdRead.managementAnalyses[0].text,bridge.source.text);
      const thirdEvents=await cCold.product.t1.listEventsSince(ws);
      assertHistoryContains(thirdEvents,readEvents);
      assert.ok(!thirdEvents.some(e=>e.event_type==='iwxa.admin.result.applied'));
      assert.deepEqual((await cCold.exchange.t1.getAsset(ws,'asset-roundtrip')).bytes,attachment);
      await third.runtime.__resetKernelStoreForTests();
      console.log('ADMIN06_REAL_MODEL_THIRD_INDEPENDENT_STORE_COLD_PASS');
    }
    // Admin -> employee return is a second physical archive import. Its
    // history/assets/relations are still the original business records.
    const employeeCold=await activate(source);
    const returned=await employeeCold.bound.importPreview(returnArchive.bytes);
    assert.ok(returned.preview.objects.every(o=>o.schema_id!=='iwxa.admin.applied-results'));
    const returnedReceipt=await employeeCold.bound.importCommit({preview_token:returned.preview_token,
      package_digest:returned.package_digest,plan:merge});
    assert.deepEqual(validateCompanyMergeReceipt(returned.preview,merge,returnedReceipt),[]);
    const employeeRows=await readOriginalCompanyWorkspace({kernel:employeeCold.kernel,workspaceId:ws});
    assert.deepEqual(employeeRows.records,observed.records);
    assert.deepEqual(employeeRows.managementAnalyses,observed.managementAnalyses);
    const employeeEvents=await employeeCold.product.t1.listEventsSince(ws);
    assertHistoryContains(employeeEvents,readEvents);
    assert.ok(!employeeEvents.some(e=>e.event_type==='iwxa.admin.result.applied'));
    const returnedAsset=await employeeCold.exchange.t1.getAsset(ws,'asset-roundtrip');
    assert.deepEqual(returnedAsset.bytes,attachment);
    assert.equal(returnedAsset.asset.service_id,source.serviceId);
    const returnedRelation=await employeeCold.exchange.t1.getObject(ws,rows[0].object_id);
    assert.ok(returnedRelation.relations.outgoing.some(r=>r.relation_id==='relation:roundtrip'));
    await source.runtime.__resetKernelStoreForTests();
  }finally{
    try{
      for(const product of staged)await product.runtime.__resetKernelStoreForTests();
    }finally{
      for(const channel of [...channels])channel.close();
      for(const [name,descriptor] of [...globals].reverse()){
        if(descriptor)Object.defineProperty(globalThis,name,descriptor);
        else delete globalThis[name];
      }
      rmSync(tmp,{recursive:true,force:true});
    }
  }
});
