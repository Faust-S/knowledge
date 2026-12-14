// Research-only browser transport. The archived original T2 owns all state.
// No alternate Store, Event fabrication, write retry or direct IndexedDB access.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
export const artifactId='iwxa-kernel-k036-security-20261204-qualified.1';
export const archiveSha256='3c7dbbb0fe4d2ee4ac24d4f90b9eccf3fd069ee2b8e708791bb92c94181f07cd';
export const runtimeSha256='6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75';
const files=['_iwxa/loader.js','_iwxa/validator.js','_iwxa/current.json','_iwxa/runtime/0.3.6/runtime.js'];
const methods=['getWorkspace','getObject','listEventsSince','commitObjectGraph','createWorkspace','listObjects'];
const service='iwxa.workspace.integration',schema='iwxa.admin.applied-results';
const registrySchema='iwxa.t3.access.signed-registry',registryObject='t3.access.signed-registry';
const hash=b=>createHash('sha256').update(b).digest('hex');
const fault=code=>Object.assign(Error(code),{code});
const check=(ok,code)=>{if(!ok)throw fault(code);};
function unzip(args){const r=spawnSync('unzip',args,{maxBuffer:4*1024*1024,timeout:15000});check(r.status===0&&!r.error,'D3_REAL_ARCHIVE_READ');return r.stdout;}
function put(root,path,bytes){const f=join(root,path);mkdirSync(dirname(f),{recursive:true});writeFileSync(f,bytes);return f;}
function extract(archive,root){
 check(hash(readFileSync(archive))===archiveSha256,'D3_REAL_ARCHIVE_PIN');
 const names=unzip(['-Z1',archive]).toString('utf8').trim().split(/\r?\n/);
 for(const path of files){const matches=names.filter(n=>n===path||n.endsWith('/'+path));check(matches.length===1&&/^[A-Za-z0-9_./-]+$/.test(matches[0])&&!matches[0].startsWith('/')&&!matches[0].split('/').includes('..'),'D3_REAL_ARCHIVE_MEMBER');put(root,path,unzip(['-p',archive,matches[0]]));}
 check(hash(readFileSync(join(root,files[3])))===runtimeSha256,'D3_REAL_RUNTIME_PIN');
}
// Browser evaluation is a transport only. Preserve the original T2 error code
// without forwarding private message, details or stack across the test boundary.
async function invoke(page,method,args){
 check(methods.includes(method),'D3_REAL_METHOD');
 const result=await page.evaluate(async({service,method,args})=>{
  try{const s=await IWXA.connect({service_id:service});return {ok:true,value:await s.t1[method](...args)};}
  catch(e){return {ok:false,code:typeof e?.code==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(e.code)?e.code:'D3_REAL_BROWSER_OPERATION_FAILED'};}
 },{service,method,args});
 check(result&&typeof result.ok==='boolean','D3_REAL_REPLY');if(!result.ok)throw fault(result.code);return result.value;
}
export async function openOriginalBrowserBoundary({root,workspace,knowledge,registryWorkspace=null}){
 check(registryWorkspace===null||(/^workspace:registry:[a-f0-9]{64}$/.test(registryWorkspace)&&registryWorkspace!==workspace),'D3_REAL_REGISTRY_PLACEMENT');
 const project=join(knowledge,'packages/t3-core'),dist=join(root,'dist'),profile=join(root,'profile');
 const archive=join(project,'qualified-runtime',artifactId+'.zip');
 const {materializeIntegrationHost,serveRealKernelHost}=await import('./real-kernel-e2e.mjs');
 const {assertQualifiedKernelArtifact}=await import('../src/factory2/products/domain-completion/independent-browser-witness.mjs');
 const {chromium}=await import('playwright');
 mkdirSync(dist,{recursive:true});extract(archive,dist);
 const selector={kernel:'0.3.6',contract:'1.3.0',artifactId};
 const verified=assertQualifiedKernelArtifact(dist,selector);check(verified.archiveSha256===archiveSha256&&verified.files.length===4,'D3_REAL_RELEASE_PIN');
 let live=null,browser=null,page=null,negotiated=null,dispatch=0,lost=false,baseline=null,registryDispatch=0,registryLost=false,closed=false;
 const close=async()=>{closed=true;try{await browser?.close();}finally{browser=null;page=null;if(live){await new Promise((res,rej)=>live.server.close(e=>e?rej(e):res()));live=null;}}};
 const call=(method,...args)=>{check(!closed&&page,'D3_REAL_BROWSER_CLOSED');return invoke(page,method,args);};
 async function launch(){
  browser=await chromium.launchPersistentContext(profile,{headless:true,ignoreHTTPSErrors:true,serviceWorkers:'block',args:['--ignore-certificate-errors']});
  await browser.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===live.origin?route.continue():route.abort();});
  page=browser.pages()[0]??await browser.newPage();await page.goto(live.origin+'/workspace/');await page.waitForFunction(()=>typeof window.IWXA?.connect==='function');
  const served=await page.request.get(live.origin+'/'+files[3]);check(served.ok()&&hash(await served.body())===runtimeSha256,'D3_REAL_SERVED_RUNTIME_PIN');
  const found=await page.evaluate(async service=>{const s=await IWXA.connect({service_id:service});return {contract_version:s.contract_version,runtime_version:s.runtime_version,service_id:s.service?.service_id??null,mode:s.mode,granted_operations:s.granted_operations};},service);
  check(found.contract_version==='1.3.0'&&found.runtime_version==='0.3.6'&&found.service_id===service&&found.mode==='full'&&Array.isArray(found.granted_operations)&&methods.every(m=>found.granted_operations.includes('t1.'+m)),'D3_REAL_NEGOTIATION');
  if(negotiated)assert.deepEqual(found,negotiated,'D3_REAL_NEGOTIATION_CHANGED');else negotiated=found;
 }
 const inventory=async(ws=workspace)=>{const objects=await call('listObjects',{workspace_id:ws}),events=await call('listEventsSince',ws);check(Array.isArray(objects)&&Array.isArray(events),'D3_REAL_INVENTORY');check(objects.every(o=>o.workspace_id===ws)&&events.every(e=>e.workspace_id===ws),'D3_REAL_INVENTORY_SCOPE');return {objects,events};};
 try{
  live=await serveRealKernelHost(dist);const prior=process.cwd();let cfg;try{process.chdir(project);cfg=materializeIntegrationHost(dist,live.origin);}finally{process.chdir(prior);}
  cfg.domain.runtime.kernel_release='0.3.6';cfg.domain.runtime.runtime_version='0.3.6';cfg.workspaceConfig.host.required_runtime_version='0.3.6';cfg.workspaceConfig.host.required_contract_version='1.3.0';
  cfg.domain.security.allowed_object_classes.push(schema);cfg.passport.input_object_types.push(schema);cfg.passport.output_object_types.push(schema);
  cfg.passport.schemas[schema]={schema_version:'1.0.0',preserve_unknown:true,json_schema:{type:'object',properties:{schema:{const:'IWXA_T3_ADMIN_APPLIED_RESULTS/1'}}},embedded:{}};
  cfg.passport.permissions.objects.read.push(schema);cfg.passport.permissions.objects.write.push(schema);cfg.passport.permissions.operations=['t1.commitObjectGraph'];
  if(registryWorkspace!==null){
   cfg.domain.security.allowed_object_classes.push(registrySchema);
   cfg.passport.input_object_types.push(registrySchema);cfg.passport.output_object_types.push(registrySchema);
   cfg.passport.schemas[registrySchema]={schema_version:'1.0.0',preserve_unknown:true,json_schema:{type:'object'},embedded:{}};
   cfg.passport.permissions.objects.read.push(registrySchema);cfg.passport.permissions.objects.write.push(registrySchema);
  }
  put(dist,'_iwxa/domain.json',JSON.stringify(cfg.domain));put(dist,'workspace/workspace.config.json',JSON.stringify(cfg.workspaceConfig));
  const pass='_iwxa/services/'+service+'.json';const passport=put(dist,pass,JSON.stringify(cfg.passport));
  put(dist,'_iwxa/service-catalog.json',JSON.stringify({count:1,entries:[{service_id:service,service_version:cfg.passport.service_version,base_path:cfg.passport.base_path,supported_levels:cfg.passport.supported_levels,file:pass,sha256:hash(readFileSync(passport))}]}));
  put(dist,'workspace/index.html','<!doctype html><title>IWXA original T2 qualification</title><script src="/_iwxa/loader.js"></script>');
  await launch();await call('createWorkspace',{workspace_id:workspace,profile:'generic'});const ws=await call('getWorkspace',workspace);check(ws?.workspace_id===workspace&&ws.profile==='generic'&&!ws.deleted_at&&ws.read_only!==true,'D3_REAL_WORKSPACE');
  baseline=await inventory();assert.equal(baseline.objects.length,0);const baselineIds=new Set(baseline.events.map(e=>e.event_id));check(baselineIds.size===baseline.events.length,'D3_REAL_EVENT_DUPLICATE');
  let registryBaseline=null;
  if(registryWorkspace!==null){
   await call('createWorkspace',{workspace_id:registryWorkspace,profile:'generic'});
   const ws=await call('getWorkspace',registryWorkspace);
   check(ws?.workspace_id===registryWorkspace&&ws.profile==='generic'&&!ws.deleted_at&&ws.read_only!==true,'D3_REAL_REGISTRY_PLACEMENT');
   const initial=await inventory(registryWorkspace);assert.equal(initial.objects.length,0);
   registryBaseline=new Set(initial.events.map(e=>e.event_id));check(registryBaseline.size===initial.events.length,'D3_REAL_EVENT_DUPLICATE');
  }
  const api=Object.freeze({sessionInfo:Object.freeze({contract_version:negotiated.contract_version,runtime_version:negotiated.runtime_version,service_id:negotiated.service_id}),hasOperation:id=>negotiated.granted_operations.includes(id),
   getWorkspace:ws=>call('getWorkspace',ws),getObject:(ws,id)=>call('getObject',ws,id),listEventsSince:(ws,since)=>call('listEventsSince',ws,since),
   async commitObjectGraph(command){check(command.workspace_id===workspace,'D3_REAL_FOREIGN_WORKSPACE');dispatch++;const receipt=await call('commitObjectGraph',command);if(lost)throw fault('D3_REAL_ACK_WITHHELD_AFTER_ORIGINAL_RECEIPT');return receipt;}});
  // A distinct explicit management Workspace in the same original browser Store.
  // This test facade is graph-only and cannot change the business scope.
  const scope=(ws,id=registryObject)=>check(registryWorkspace!==null&&ws===registryWorkspace&&id===registryObject,'D3_REAL_REGISTRY_SCOPE');
  const registryApi=registryWorkspace===null?null:Object.freeze({
   sessionInfo:api.sessionInfo,hasOperation:id=>['t1.getObject','t1.listEventsSince','t1.commitObjectGraph'].includes(id)&&api.hasOperation(id),
   async getObject(ws,id){scope(ws,id);try{return await call('getObject',ws,id);}catch(e){if(e?.code==='OBJECT_NOT_FOUND')return null;throw e;}},
   listEventsSince(ws,since){scope(ws);return call('listEventsSince',ws,since);},
   async commitObjectGraph(command){scope(command.workspace_id,command.object?.object_id);check(command.object.schema_id===registrySchema,'D3_REAL_REGISTRY_SCHEMA');registryDispatch++;const receipt=await call('commitObjectGraph',command);if(registryLost)throw fault('D3_REAL_REGISTRY_ACK_WITHHELD_AFTER_ORIGINAL_RECEIPT');return receipt;}
  });
  async function countsFor(ws,initial){const {objects,events}=await inventory(ws);const ids=new Set(events.map(e=>e.event_id));check(ids.size===events.length&&[...initial].every(id=>ids.has(id)),'D3_REAL_HISTORY_CHANGED');return [objects.length,events.filter(e=>!initial.has(e.event_id)).length];}
  return {api,registryApi,artifactId,archiveSha256,runtimeSha256,dispatch:()=>dispatch,registryDispatch:()=>registryDispatch,loseAck(){lost=true;},loseRegistryAck(){registryLost=true;},counts:()=>countsFor(workspace,baselineIds),registryCounts(){scope(registryWorkspace);return countsFor(registryWorkspace,registryBaseline);},async reopen(){await browser.close();browser=null;page=null;dispatch=0;lost=false;registryDispatch=0;registryLost=false;await launch();},close};
 }catch(e){await close().catch(()=>{});throw e;}
}
async function probe(){
 const root=mkdtempSync(join(tmpdir(),'iwxa101-real-probe-'));let k;try{const knowledge=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),ws='workspace:stage101-probe',key='a'.repeat(64),id='result:applied:'+key;
 k=await openOriginalBrowserBoundary({root,workspace:ws,knowledge});assert.deepEqual(await k.counts(),[0,0]);
 const c={workspace_id:ws,idempotency_key:key,object:{object_id:id,schema_id:schema,schema_version:'1.0.0',base_revision:0,data:{schema:'IWXA_T3_ADMIN_APPLIED_RESULTS/1',records:[{workspaceId:ws,result:'synthetic public probe'}]}},event:{event_type:'iwxa.admin.result.applied',payload:{reconciliation_acceptance_id:'b'.repeat(64),reconciliation_revision_ids:['c'.repeat(64)]}}};
 const receipt=await k.api.commitObjectGraph(c);assert.equal(receipt.event.idempotency_key,key);assert.equal(receipt.object.revision,1);assert.deepEqual(await k.counts(),[1,1]);await k.reopen();const row=await k.api.getObject(ws,id);assert.deepEqual(row.object.data,c.object.data);assert.deepEqual(await k.counts(),[1,1]);assert.equal(k.dispatch(),0);console.log('D3_REAL_PUBLIC_PROBE_PASS');
 }finally{await k?.close();rmSync(root,{recursive:true,force:true});}
}
async function selfTest(){
 const input={workspace_id:'workspace:test',object:{object_id:'test'}};let calls=0;
 const page={async evaluate(_fn,params){calls++;assert.deepEqual(params,{service,method:'commitObjectGraph',args:[input]});return {ok:false,code:'OBJECT_REVISION_CONFLICT'};}};
 await assert.rejects(invoke(page,'commitObjectGraph',[input]),{code:'OBJECT_REVISION_CONFLICT'});assert.equal(calls,1);
 await assert.rejects(invoke(page,'deleteObject',[input]),{code:'D3_REAL_METHOD'});assert.equal(calls,1);
 assert.deepEqual(await invoke({evaluate:async()=>({ok:true,value:{object:{revision:1}}})},'getObject',['workspace:test','test']),{object:{revision:1}});
 console.log('D3_REAL_TRANSPORT_SELFTEST_PASS');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length===3&&['--probe','--self-test'].includes(process.argv[2]))(process.argv[2]==='--probe'?probe():selfTest()).catch(e=>{const code=e?.code??e?.message;console.log('D3_REAL_PUBLIC_PROBE_FAIL',typeof code==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(code)?code:'REDACTED_FAILURE');process.exitCode=1;});else process.exitCode=1;
}
