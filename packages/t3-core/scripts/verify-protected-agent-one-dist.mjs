// Verify the actual assembled Agent, not the generic C3 test service.
// Only the browser storage substrate is fake-indexeddb. No signer/owner
// is manufactured; this witnesses original product Kernel permissions,
// not Windows or signed production access/activation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync,existsSync,lstatSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {PROJECT_PROCESS_PROTECTED_SCHEMA_IDS,PROJECT_PROCESS_PROTECTED_DECLARATIONS}
  from '../src/modules/base/owners/project-process-protected-declarations.mjs';
import {assertQualificationKernelCandidate,PROTECTED_HISTORY_CANDIDATE_ARTIFACT}
  from './installed-kernel-candidate.mjs';
import {assertInstalledOriginalKernelArtifact} from './installed-kernel-selection.mjs';
import {T3_PROTECTED_ACTIVATION_FILE} from '../src/modules/base/owners/project-process-source-owner.mjs';

const extra=process.argv.slice(5);
assert.ok(extra.length===0||(extra.length===1&&extra[0]==='--local-protected-read-only'),'explicit witness mode');
const localProtectedReadOnly=extra.length===1;

const root=resolve(process.argv[2]),receipt=JSON.parse(readFileSync(process.argv[3],'utf8'));
const require=createRequire(join(resolve(process.argv[4]),'package.json'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const checks=[];
function same(label,a,b){assert.deepEqual(a,b,label);checks.push(label);}
function check(label,ok){assert.ok(ok,label);checks.push(label);}
let temp;
try{
  const pin=localProtectedReadOnly
    ?assertInstalledOriginalKernelArtifact(root,undefined,null,true)
    :assertQualificationKernelCandidate(root,PROTECTED_HISTORY_CANDIDATE_ARTIFACT);
  const service='iwxa.personal-agent.workspace';
  const domain=read('_iwxa/domain.json'),current=read('_iwxa/current.json'),cfg=read('workspace/workspace.config.json');
  const catalog=read('_iwxa/service-catalog.json'),entries=catalog.entries;
  same('actual Agent product identity',[domain.domain_id,cfg.domain_id,cfg.workspace_service_id],['iwxa.personal-agent','iwxa.personal-agent',service]);
  if(localProtectedReadOnly){
    check('component-only local qualification',domain.status==='development'&&
      receipt.original_qualified_artifact===pin.artifactId&&receipt.original_protected_local_read_only_qualification===true&&
      receipt.original_runtime_unchanged===true&&receipt.original_agent_d6_schema_registered===true&&
      receipt.local_inference_registered===false&&
      !['original_kernel_candidate_artifact','original_kernel_candidate_archive_sha256','original_kernel_release_accepted',
        'original_protected_activation_receipt_sha256','original_protected_activation_gate_sha256',
        'original_protected_activation_file_sha256'].some(k=>Object.hasOwn(receipt,k)));
    same('exact accepted original Runtime',receipt.original_runtime_sha256,pin.files.find(x=>x.path.endsWith('/runtime.js')).sha256);
    const activationPath=join(root,T3_PROTECTED_ACTIVATION_FILE);
    check('no embedded activation',!existsSync(activationPath)&&lstatSync(activationPath,{throwIfNoEntry:false})===undefined);
  }else{
    check('not a production release',domain.status==='development'&&receipt.original_qualified_artifact===null&&receipt.original_kernel_release_accepted===false);
    same('exact observed original Runtime',[receipt.original_kernel_candidate_artifact,receipt.original_kernel_candidate_archive_sha256,receipt.original_runtime_sha256],
      [pin.artifactId,pin.archiveSha256,pin.files.find(x=>x.path.endsWith('/runtime.js')).sha256]);
  }
  same('actual One Dist history declaration/read only',[receipt.original_protected_history_read_registered,receipt.original_protected_history_write_activated],[true,false]);
  same('existing separate company Exchange service retained',entries.map(x=>x.service_id).sort(),['iwxa.personal-agent.exchange.workspace',service].sort());
  for(const entry of entries)same('actual catalog digest '+entry.service_id,sha(readFileSync(join(root,entry.file))),entry.sha256);
  const passport=read(entries.find(x=>x.service_id===service).file);
  // The historical candidate witness retains its historical three-family
  // ceiling. The exact native 0.4.4 composition already has two additional
  // ordinary producers; read-only prebinding must preserve both.
  const existing=['iwxa.agent.accepted-result','iwxa.t3.company-work-record','iwxa.t3.access.signed-registry'];
  if(localProtectedReadOnly)existing.push('iwxa.t3.management-analysis','iwxa.atlas.calculation-material');
  existing.sort();
  const all=[...existing,...PROJECT_PROCESS_PROTECTED_SCHEMA_IDS].sort();
  same('exact producer schema inventory',Object.keys(passport.schemas).sort(),all);
  same('exact original read classes',passport.permissions.objects.read.slice().sort(),all);
  if(localProtectedReadOnly){
    same('exact domain read classes',domain.security.allowed_object_classes.slice().sort(),all);
    same('exact input object types',passport.input_object_types.slice().sort(),all);
  }
  same('no widening of original write classes',passport.permissions.objects.write.slice().sort(),existing);
  same('no widening of output classes',passport.output_object_types.slice().sort(),existing);
  same('no delete authority',passport.permissions.objects.delete,[]);
  same('actual original operation ceiling',passport.permissions.operations,['t1.commitObjectGraph','t1.getObjectRevision']);
  for(const id of PROJECT_PROCESS_PROTECTED_SCHEMA_IDS)same('strict schema '+id,passport.schemas[id],PROJECT_PROCESS_PROTECTED_DECLARATIONS[id]);
  for(const file of ['signed-workspace.html','isolated-signed-workspace.html','trusted-kernel-realm.html'])check('actual compiled entry '+file,readFileSync(join(root,'workspace',file),'utf8').includes('/workspace/assets/'));
  const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(join(dir,x.name)):[join(dir,x.name)]);
  same('one original Runtime in One Dist',walk(root).filter(x=>x.endsWith('/runtime.js')).map(x=>relative(root,x)),['_iwxa/runtime/0.3.6/runtime.js']);
  const originalFetch=globalThis.fetch;
  require('fake-indexeddb/auto');
  globalThis.indexedDB=new (require('fake-indexeddb').IDBFactory)();
  const held=new Set();
  Object.defineProperty(globalThis.navigator,'locks',{configurable:true,value:{async request(name,opts,cb){
    if(typeof opts==='function')cb=opts;
    while(held.has(name))await new Promise(r=>setTimeout(r,0));
    held.add(name);try{return await cb({name});}finally{held.delete(name);}
  }}});
  globalThis.fetch=async input=>{
    const url=new URL(typeof input==='string'?input:input.url??String(input),domain.origin);
    if(url.origin!==domain.origin)return new Response(null,{status:403});
    const path=resolve(root,'.'+url.pathname),rel=relative(root,path);
    if(!rel||rel.startsWith('..')||isAbsolute(rel))return new Response(null,{status:403});
    try{return new Response(readFileSync(path),{headers:{'content-type':'application/json'}});}catch{return new Response(null,{status:404});}
  };
  temp=mkdtempSync(join(tmpdir(),'iwxa-agent-one-dist-readback-'));
  const file=join(temp,'runtime.mjs');writeFileSync(file,readFileSync(join(root,'_iwxa/runtime/0.3.6/runtime.js')));
  const runtime=await import(pathToFileURL(file).href);
  const client=await runtime.connect({service_id:service,required_levels:['T1','T2']},{domain,current,origin:domain.origin});
  same('real assembled product runtime identity',[client.service.service_id,client.runtime_version,client.contract_version],[service,'0.3.6','1.3.0']);
  check('real assembled session negotiates addressed history',client.granted_operations.includes('t1.getObjectRevision')&&typeof client.t1.getObjectRevision==='function');
  check('existing original graph operation retained',client.granted_operations.includes('t1.commitObjectGraph'));
  const ws='qualification-agent-protected-product';
  await client.t1.createWorkspace({workspace_id:ws,profile:'generic'});
  same('empty Workspace historical lookup',await client.t1.getObjectRevision(ws,'no-revision'),null);
  const before=await client.t1.listEventsSince(ws);
  const record={schema:'IWXA_T2_CANONICAL_RECORD_V1',family:'iwxa.project',objectId:'project:'+encodeURIComponent(ws)+':p1',
    recordId:'product-test-r1',revision:1,previousRevisionId:null,ownerId:'iwxa.project-process.owner',
    commandId:'project.create',headKind:'source',operation:'upsert',
    knowledgeAt:{$iwxaType:'canonical-instant',epochNanoseconds:'1795953600000000000'},
    payload:{schema:'IWXA_T2_PROJECT_V1',objectKind:'project',sourceTruth:true,workspaceId:ws,projectId:'p1',
      name:'Product read-only trial',status:'planned',domainApplicability:['generic'],templateRef:null},
    refs:{workspaceId:ws,canonicalHeads:{}}};
  const physical='c3-history-'+sha(Buffer.from(JSON.stringify(['iwxa.project','p1'])));
  let denied;
  try{await client.t1.commitObjectGraph({workspace_id:ws,idempotency_key:'product-protected-read-only',protected_history:true,
    object:{object_id:physical,schema_id:'iwxa.project',schema_version:'1.0.0',base_revision:0,data:{record}},
    event:{event_type:'iwxa.kernel.protected-revision.v1'}});}catch(e){denied=e;}
  check('actual product Kernel refuses protected producer write',denied&&['PERMISSION_DENIED','CAPABILITY_DENIED'].includes(denied.code));
  same('rejected protected write leaves no current object',await client.t1.getObject(ws,physical),null);
  same('rejected protected write leaves no Event',await client.t1.listEventsSince(ws),before);
  same('only original physical database',(await indexedDB.databases()).map(d=>d.name),['iwxa-local']);
  globalThis.fetch=originalFetch;
  console.log(JSON.stringify({status:'PASS_ACTUAL_AGENT_ONE_DIST',checks:checks.length,
    artifactId:pin.artifactId,archiveSha256:pin.archiveSha256,assetFiles:walk(join(root,'workspace/assets')).length,
    actualProductPassport:true,originalRuntime:true,protectedHistoryRead:true,protectedHistoryWriteActivation:false,installedWindows:false}));
}catch(e){
  console.log(JSON.stringify({status:'FAIL_ACTUAL_AGENT_ONE_DIST',checks:checks.length,lastCheck:checks.at(-1)??null,
    code:/^[A-Z_0-9]+$/.test(e.code??'')?e.code:null,kind:e.name}));
  process.exitCode=1;
}finally{if(temp)rmSync(temp,{recursive:true,force:true});}
