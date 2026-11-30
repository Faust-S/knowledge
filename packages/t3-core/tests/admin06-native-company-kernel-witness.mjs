// Source-only Windows witness: the actual original Agent native Host and
// its HTTP/SSE Control relay, connected to the actual inherited T2 runtime
// in the existing Node IndexedDB/Web Locks test substrate. No fake grants,
// Kernel receipts, replacement persistence, browser automation or GUI claim.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {createControlLoopbackOwner} from '../src/t3/control-loopback-owner.mjs';
import {encodeOriginalKernelRelayAsset} from '../src/t3/original-kernel-relay-asset-wire.mjs';
import {readOriginalCompanyTaskRecords} from '../src/t3/company-workspace-readback.mjs';

const fail=code=>{throw Object.assign(Error(code),{code});};
const methods=new Set(['getWorkspace','createWorkspace','getObject','listObjects',
  'listEventsSince','commitObjectGraph','getObjectRevision','listAssets','getAsset']);
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
async function bounded(promise,ms,code){
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error(code)),ms);
  })]);}finally{clearTimeout(timer);}
}
async function workerPhase({python,workerDriver,workerEnv,workRoot,dist,origin,nativeFetch,product,
  expected,submissionId,mode}){
  const child=spawn(python,[workerDriver],{cwd:workRoot,
    env:{...workerEnv(mode),IWXA_T3_ONE_DIST_ROOT:dist},
    stdio:['pipe','pipe','pipe'],windowsHide:true});
  child.stderr.resume();
  child.stdin.on('error',()=>{});
  const reader=createInterface({input:child.stdout,crlfDelay:Infinity});
  const lines=reader[Symbol.asyncIterator]();
  const exited=new Promise(resolve=>{
    child.once('error',()=>resolve(-1));child.once('exit',code=>resolve(code));
  });
  let owner=null,connection=null,unsubscribe=null,pump=null,running=false,pumpError=null;
  let finished=false;
  const read=async()=>{
    const row=await bounded(lines.next(),120000,'ADMIN06_NATIVE_ATTACHED_WORKER_TIMEOUT');
    if(row.done)fail('ADMIN06_NATIVE_ATTACHED_WORKER_EOF');
    const phase=row.value.match(/^ADMIN06_NATIVE_ROLE_WORKER_FAILURE_PHASE ([A-Z0-9_]{3,100})$/);
    if(phase){
      console.log('ADMIN06_NATIVE_ROLE_CHILD_PHASE='+phase[1]);
      const detail=await bounded(lines.next(),5000,'ADMIN06_NATIVE_ATTACHED_WORKER_FAILURE_TIMEOUT');
      const code=!detail.done&&detail.value.match(/^ADMIN06_NATIVE_ROLE_WORKER_FAILURE ([A-Z0-9_]{3,120})$/);
      if(code)console.log('ADMIN06_NATIVE_ROLE_CHILD_CODE='+code[1]);
      fail('ADMIN06_NATIVE_ATTACHED_WORKER_FAILED');
    }
    // READY contains a local ephemeral bearer, consumed only by this pipe.
    // Never serialize a failing comparison, raw output or URL into CI.
    if(row.value.length>8192)fail('ADMIN06_NATIVE_ATTACHED_WORKER_RESPONSE_LIMIT');
    try{return JSON.parse(row.value);}catch{fail('ADMIN06_NATIVE_ATTACHED_WORKER_RESPONSE_INVALID');}
  };
  try{
    const ready=await read();
    if(ready.kind!=='READY'||typeof ready.workspaceUrl!=='string')fail('ADMIN06_NATIVE_ORIGINAL_HOST_READY_REQUIRED');
    const url=new URL(ready.workspaceUrl),kernelUrl=new URL(origin);
    const uiPort=Number(kernelUrl.port)===65535?65534:Number(kernelUrl.port)+1;
    if(url.origin!=='http://127.0.0.1:'+uiPort||
       url.pathname!=='/workspace/isolated-signed-workspace.html'||
       url.search||!/^#[A-Za-z0-9_-]{40,128}$/.test(url.hash))
      fail('ADMIN06_NATIVE_ORIGINAL_HOST_URL_INVALID');
    // Use the actual browser-side Control owner. The Node platform adapter
    // supplies the same Origin header a browser adds; no HTTP routes are
    // replaced, and no session, token or authority is synthesized.
    owner=createControlLoopbackOwner({origin,token:url.hash.slice(1),fetchImpl:(input,init={})=>{
      const target=new URL(input);
      if(target.origin!==origin||!target.pathname.startsWith('/api/t3/'))
        fail('ADMIN06_NATIVE_RELAY_ORIGIN_CHANGED');
      const headers=new Headers(init.headers);
      if(init.method==='POST')headers.set('Origin',origin);
      return nativeFetch(target,{...init,headers,redirect:'error'});
    }});
    unsubscribe=owner.subscribeSignedAccessInvalidation(()=>{if(running)pumpError=Error('ADMIN06_NATIVE_RELAY_INVALIDATED');});
    const access=await owner.signedKernelAccess('getWorkspace');
    if(!access)fail('ADMIN06_NATIVE_WORKSPACE_READ_GRANT_REQUIRED');
    const scope=await access.currentContext();
    if(scope.kind!=='CORP'||scope.workspace_id!==expected.workspaceId||
       scope.organization_id!==expected.organizationId||scope.actor_id!==expected.executorId)
      fail('ADMIN06_NATIVE_RELAY_SCOPE_CHANGED');
    // The granted operations come ONLY from the actual T2 product session,
    // narrowed to methods that really exist. This test transport does not
    // supply a substitute Kernel or an authorization decision.
    const grants=product.granted_operations.filter(op=>
      op.startsWith('t1.')&&methods.has(op.slice(3))&&typeof product.t1[op.slice(3)]==='function');
    connection=await owner.originalKernelRelay('attach',{sessionInfo:{
      contract_version:product.contract_version,runtime_version:product.runtime_version,
      service_id:product.service?.service_id,mode:product.mode,granted_operations:grants}});
    if(typeof connection?.sessionId!=='string'||!Number.isSafeInteger(connection.contextEpoch))
      fail('ADMIN06_NATIVE_RELAY_ATTACH_INVALID');
    running=true;
    pump=(async()=>{
      while(running){
        const command=await owner.originalKernelRelay('next',{sessionId:connection.sessionId});
        if(!running)return;
        if(command?.kind==='IDLE')continue;
        if(command?.kind!=='COMMAND'||!Number.isSafeInteger(command.id)||
           !methods.has(command.method)||!grants.includes('t1.'+command.method)||!Array.isArray(command.args))
          fail('ADMIN06_NATIVE_RELAY_COMMAND_INVALID');
        let reply;
        try{
          let result=await product.t1[command.method](...command.args);
          if(command.method==='getAsset')result=encodeOriginalKernelRelayAsset(result);
          reply={ok:true,result};
        }catch(error){
          const code=typeof error?.code==='string'&&/^[A-Z][A-Z0-9_]{4,99}$/.test(error.code)
            ?error.code:'T3_D3_ORIGINAL_KERNEL_RESULT_DENIED';
          reply={ok:false,code};
        }
        await owner.originalKernelRelay('result',{sessionId:connection.sessionId,id:command.id,...reply});
      }
    })().catch(error=>{if(running)pumpError=error;});
    child.stdin.write('ATTACHED\n');
    const receipt=await Promise.race([read(),pump.then(()=>{
      if(running)throw pumpError??Error('ADMIN06_NATIVE_RELAY_STOPPED');
      return new Promise(()=>{});
    })]);
    if(pumpError)throw pumpError;
    if(receipt.verified!==true||receipt.submissionId!==submissionId||receipt.entitlementVerified!==true||
       receipt.originalKernelAttached!==true||receipt.originalTaskCommitted!==true||
       receipt.kernelGateVerified!==true||receipt.alreadyCommitted!==(mode==='ATTACHED_COLD')||
       receipt.artifactSha256!==digest(expected.task)||!/^company:work:[a-f0-9]{64}$/.test(receipt.objectId))
      fail('ADMIN06_NATIVE_ATTACHED_TASK_RECEIPT_INVALID');
    // Complete the original relay session before closing the original Host.
    running=false;
    await owner.originalKernelRelay('detach',{sessionId:connection.sessionId});
    connection=null;
    unsubscribe();unsubscribe=null;
    await bounded(pump,10000,'ADMIN06_NATIVE_RELAY_DETACH_TIMEOUT');
    child.stdin.end('CLOSE\n');
    if(await bounded(exited,30000,'ADMIN06_NATIVE_ATTACHED_WORKER_EXIT_TIMEOUT')!==0)
      fail('ADMIN06_NATIVE_ATTACHED_WORKER_EXIT_INVALID');
    finished=true;
    return receipt;
  }finally{
    running=false;
    if(connection)await bounded(owner.originalKernelRelay('detach',{sessionId:connection.sessionId}),
      7000,'ADMIN06_NATIVE_RELAY_CLEANUP_TIMEOUT').catch(()=>{});
    unsubscribe?.();
    if(pump)await bounded(pump,7000,'ADMIN06_NATIVE_RELAY_CLEANUP_TIMEOUT').catch(()=>{});
    if(!finished){
      child.stdin.end('CLOSE\n');
      await bounded(exited,5000,'ADMIN06_NATIVE_ATTACHED_WORKER_CLEANUP_TIMEOUT').catch(()=>{child.kill();});
    }
    reader.close();
  }
}
async function inspect(kernel,expected,receipt){
  const verified=await readOriginalCompanyTaskRecords({kernel,organizationId:expected.organizationId,
    workspaceId:expected.workspaceId,executorId:expected.executorId,taskId:expected.taskId,
    taskRevisionId:expected.taskRevisionId,taskPackageSha256:expected.packageSha256});
  assert.equal(verified.task.objectId,receipt.objectId);
  assert.equal(verified.task.text,expected.task);
  assert.equal(verified.task.sha256,digest(expected.task));
  assert.equal(verified.results.length,0);
  const events=await kernel.listEventsSince(expected.workspaceId);
  const writes=events.filter(e=>e.event_type==='iwxa.company.work-record.committed');
  assert.equal(writes.length,1);
  assert.equal(writes[0].object_id,receipt.objectId);
  return {task:verified.task,eventId:writes[0].event_id};
}
export async function qualifyAttachedCompanyTask(args){
  // Start with an independent, empty original Agent Store. The source test
  // must not create the Workspace on behalf of the employee.
  let existing;
  try{existing=await args.product.t1.getWorkspace(args.expected.workspaceId);}
  catch(error){if(error?.code!=='WORKSPACE_NOT_FOUND')throw error;existing=null;}
  assert.equal(existing,null,'ADMIN06_NATIVE_AGENT_WORKSPACE_NOT_EMPTY');
  const written=await workerPhase({...args,mode:'ATTACHED_WRITE'});
  const first=await inspect(args.kernel,args.expected,written);
  console.log('ADMIN06_NATIVE_WORKER_ORIGINAL_KERNEL_TASK_COMMITTED=PASS');
  // Dispose and reconnect the original runtime against its same test
  // IndexedDB factory. Reopen the actual native employee in another process.
  const cold=await args.reopen();
  const retained=await workerPhase({...args,...cold,mode:'ATTACHED_COLD'});
  assert.equal(retained.objectId,written.objectId);
  const after=await inspect(cold.kernel,args.expected,retained);
  assert.deepEqual(after,first);
  console.log('ADMIN06_NATIVE_WORKER_ORIGINAL_KERNEL_TASK_NO_DUPLICATE=PASS');
}
