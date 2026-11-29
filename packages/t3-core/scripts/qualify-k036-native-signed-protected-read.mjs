// Exact original native Control + signed JIT + original reconstructed Runtime.
// This qualification uses newly enrolled isolated TEST identities and
// fake-indexeddb only as the browser substrate. No installed production grant.
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {MessageChannel} from 'node:worker_threads';
import {openK036C3QualificationOwner} from './k036-c3-owner-qualification-adapter.mjs';
import {createTrustedProtectedProjectProcessReadOwner} from '../src/t3/workspace-method-stage-reader.mjs';
import {PROJECT_PROCESS_PROTECTED_SCHEMA_IDS} from '../src/modules/base/owners/project-process-protected-declarations.mjs';
import {createSignedAccessHostPort} from '../src/t3/signed-access-host-port.mjs';
import {createControlLoopbackOwner} from '../src/t3/control-loopback-owner.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {bindSignedOriginalKernelPort,createIsolatedKernelClient} from '../src/t3/origin-isolated-kernel-transport.mjs';
import {createIsolatedOriginalKernelBootstrap} from '../src/t3/origin-isolated-kernel-bootstrap.mjs';

export async function qualifyNativeSignedProtectedRead({nativeRoot,originalFetch,writer,reader,noGrantReader,revisionSchema,schemaVersion,serviceId,check,same,expectReject}){
  const native=path=>import(pathToFileURL(join(nativeRoot,path)).href);
  const [{provision},{openInterop},{startInteropServer}]=await Promise.all([
    native('interop/provision.mjs'),native('interop/runtime.mjs'),native('interop/server.mjs')]);
  const root=mkdtempSync(join(tmpdir(),'iwxa-native-history-qualification-'));
  const adminRoot=join(root,'admin'),controlRoot=join(root,'control');
  const now=Date.parse('2026-11-29T12:00:00Z'),clock=()=>now,passphrase='isolated-original-history-qualification';
  const op='t1.getObjectRevision',method='getObjectRevision',action='workspace.history.read';
  let admin,control,server,stop,receiver,client;
  const waitFor=async predicate=>{
    for(let i=0;i<100;i++){if(predicate())return true;await new Promise(r=>setTimeout(r,20));}
    return false;
  };
  const denied=async(label,run)=>{let failed=false;try{await run();}catch{failed=true;}check(label,failed);};
  try{
    provision({adminRoot,controlRoot,passphrase,now});
    admin=openInterop({root:adminRoot,product:'admin',passphrase,clock});
    control=openInterop({root:controlRoot,product:'control',passphrase,clock});
    control.importInvite(admin.invite({workspaceRead:true,workspaceWrite:false,workspaceCreate:false,workspaceHistoryRead:true}));
    control.selectContext('ORGANIZATION');
    server=await startInteropServer({product:'control',root:controlRoot,clock,trustedOriginalRuntime:control,t3SignedPortFactory:createSignedAccessHostPort});
    // Node fetch does not supply the browser's Origin header. Preserve the
    // existing server's origin, bearer, epoch and SSE checks.
    const loopback=createControlLoopbackOwner({origin:server.origin,token:server.token,
      fetchImpl:(url,opts={})=>originalFetch(url,{...opts,headers:{...opts.headers,Origin:server.origin}})});
    let invalidations=0;stop=loopback.subscribeSignedAccessInvalidation(()=>{invalidations++;});
    const nativeAccess=await loopback.signedKernelAccess(method);
    check('original native HTTP selects distinct enrolled history reader',!!nativeAccess);
    const context=await nativeAccess.currentContext(),scope=context.workspace_id;
    same('actual original signed action and selected subject',[context.kind,context.resource,context.purpose,await nativeAccess.actionFor(op)],['CORP',scope,action,action]);
    check('original native reader has independent DATA grant',context.grant_id!==(await (await loopback.signedKernelAccess('getWorkspace')).currentContext()).grant_id);
    same('native history grant does not provide graph authority',await loopback.signedKernelAccess('commitObjectGraph'),null);
    await denied('native owner refuses other operation under history right',()=>nativeAccess.actionFor('t1.getObject'));
    await denied('native owner refuses foreign Workspace before signing',()=>nativeAccess.operationDigest({operation:op,input:{workspace_id:'workspace:foreign',record_id:'native-r1'},context}));
    check('real original Runtime explicitly grants only history read',reader.granted_operations.includes(op)&&!reader.granted_operations.includes('t1.commitObjectGraph')&&!noGrantReader.granted_operations.includes(op));
    await writer.t1.createWorkspace({workspace_id:scope,profile:'personal'});
    await writer.t1.createWorkspace({workspace_id:'workspace:foreign',profile:'personal'});
    const {owner}=await openK036C3QualificationOwner({client:writer,workspaceId:scope,revisionSchema,schemaVersion,serviceId,
      producerSchemas:PROJECT_PROCESS_PROTECTED_SCHEMA_IDS,historyMode:'protected'});
    const basis={workspaceId:scope,projectId:'native-history-project',name:'Native original value',domainApplicability:['generic']};
    await owner.create('project',{...basis,recordId:'native-r1',knowledgeAt:'2026-11-29T00:00:00Z'});
    await owner.revise('project',{...basis,name:'Native revised value',recordId:'native-r2',baseRevisionId:'native-r1',knowledgeAt:'2026-11-29T00:00:01Z'});
    let dispatched=0,sourceHistoryReads=0;
    const kernel={sessionInfo:{contract_version:reader.contract_version,runtime_version:reader.runtime_version,service_id:reader.service.service_id},
      hasOperation:operation=>reader.granted_operations.includes(operation),
      getObjectRevision:(ws,id)=>{dispatched++;return reader.t1.getObjectRevision(ws,id);},
      getObject:(...args)=>reader.t1.getObject(...args),listObjects:(...args)=>reader.t1.listObjects(...args),
      listEventsSince:(...args)=>reader.t1.listEventsSince(...args)};
    const createSignedFacade=async name=>{
      if(name!==method)throw Object.assign(Error('only addressed history'),{code:'HISTORY_METHOD_REQUIRED'});
      const access=await loopback.signedKernelAccess(method);
      if(!access)throw Object.assign(Error('original signed owner required'),{code:'T3_D1_ACCESS_OWNER_REQUIRED'});
      return createSubjectKernelBinding({kernel,access,clock});
    };
    const ch=new MessageChannel();
    receiver=bindSignedOriginalKernelPort({port:ch.port1,createSignedFacade,isActive:()=>true,
      describeOriginalSession:()=>({contract_version:reader.contract_version,runtime_version:reader.runtime_version,service:reader.service,
        mode:reader.mode,granted_levels:reader.granted_levels,granted_operations:reader.granted_operations})});
    client=createIsolatedKernelClient({port:ch.port2});
    const bootstrap=createIsolatedOriginalKernelBootstrap({client,serviceId:reader.service.service_id});
    const original=await bootstrap.connect({service_id:reader.service.service_id});
    check('actual addressed operation traverses original isolated bootstrap',original.granted_operations.includes(op));
    same('native signed original history snapshot returned without transformation',await original.t1.getObjectRevision(scope,'native-r1'),await writer.t1.getObjectRevision(scope,'native-r1'));
    same('native signed read returns current revision separately',(await original.t1.getObjectRevision(scope,'native-r2')).record.payload.name,'Native revised value');
    same('absent history retains original null semantics',await original.t1.getObjectRevision(scope,'native-missing'),null);
    await expectReject('foreign Workspace refused through original subject binding',()=>original.t1.getObjectRevision('workspace:foreign','native-r1'),['T3_SUBJECT_WORKSPACE_OUT_OF_SCOPE']);
    same('only three valid reads dispatched to original Kernel',dispatched,3);
    // The production source read composition uses the SAME original adapter
    // as the qualified writer, but exposes no write or registration methods.
    const sourceKernel={...kernel,getObjectRevision:(...args)=>{sourceHistoryReads++;return reader.t1.getObjectRevision(...args);}};
    const source=await createTrustedProtectedProjectProcessReadOwner({kernel:sourceKernel,selectSignedAccess:loopback.signedKernelAccess,
      workspaceId:scope,producerServiceId:serviceId,isHostActive:()=>true,clock});
    check('source read owner exposes no write or registration functions',Object.isFrozen(source)&&['create','revise','release','execute','registerOwner'].every(k=>source[k]===undefined));
    same('source read owner retrieves current Project',(await source.load('project',scope,basis.projectId)).value.name,'Native revised value');
    same('source read owner retrieves exact historical Project',(await source.historyThrough('project',scope,basis.projectId,'native-r1',1))[0].payload.name,'Native original value');
    same('source read owner enumerates original history',(await source.history('project',scope,basis.projectId)).map(r=>r.recordId),['native-r1','native-r2']);
    same('source read owner preserves original audit count',(await source.audit()).length,2);
    await denied('source read owner refuses a different Workspace',()=>source.load('project','workspace:foreign',basis.projectId));
    check('source history reads reached original Runtime through separate signed grant',sourceHistoryReads>0);
    const beforeSourceRevocation=sourceHistoryReads;
    const before=invalidations;
    admin.revokeAuthority(context.grant_id);control.importStatus(admin.downloadStatus());
    check('original signed status invalidates current native binding over SSE',await waitFor(()=>invalidations>before));
    same('original status revokes only history grant',[control.snapshot().status.workspaceHistoryRead,control.snapshot().status.workspaceRead],['REVOKED','ACTIVE']);
    await denied('old native signed port cannot authorize after revocation',()=>nativeAccess.currentContext());
    await denied('fresh original history read refused after signed revocation',()=>original.t1.getObjectRevision(scope,'native-r1'));
    same('revoked read never dispatches to Runtime',dispatched,3);
    await denied('mounted semantic reader rejects access after native revoke',()=>source.historyThrough('project',scope,basis.projectId,'native-r1',1));
    same('revoked semantic read does not reach original Runtime',sourceHistoryReads,beforeSourceRevocation);
    const beforePersonal=invalidations;control.selectContext('PERSONAL');
    check('original owner context switch invalidates native connection',await waitFor(()=>invalidations>beforePersonal));
    same('corporate owner cannot grant PERSONAL history',await loopback.signedKernelAccess(method),null);
    check('one original Kernel database only',(await indexedDB.databases()).map(d=>d.name).join(',')==='iwxa-local');
    return {status:'PASS',originalRuntime:true,originalNativeRegistry:true,originalNativeSignedGrant:true,
      actualHttpAndSse:true,isolatedTransport:true,revocation:true,dispatched,
      installedWindows:false,productionWriteActivation:false,productionGrant:false};
  }finally{
    try{client?.close();}catch{}try{receiver?.close();}catch{}try{stop?.();}catch{}
    try{await server?.close();}catch{}try{control?.close();}catch{}try{admin?.close();}catch{}
    rmSync(root,{recursive:true,force:true});
  }
}
