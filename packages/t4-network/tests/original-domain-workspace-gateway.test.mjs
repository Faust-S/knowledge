import test from 'node:test';
import assert from 'node:assert/strict';
import {createT4OriginalDomainWorkspaceGateway} from '../src/domain/original-domain-workspace-gateway.mjs';
function setup({bound=true,permissions=true,readback=true}={}) {
  let writes=0, revision='r1';
  const gateway=createT4OriginalDomainWorkspaceGateway({
    identityBinding:{read:async()=>bound?{status:'BOUND',actorId:'actor-1'}:{status:'UNBOUND'}},
    originalAccess:{authorizeWorkspace:async ({actorId,domainId,workspaceId,operation})=>({
      allowed:permissions,actorId,domainId,workspaceId,operation,authorizationRef:'original:grant:1'
    })},
    originalKernel:{
      listWorkspaces:async ({domainId})=>[{domainId,workspaceId:'w1'}],
      openWorkspace:async ({workspaceId})=>({workspaceId,revision:readback?revision:'stale'}),
      saveWorkspace:async ({expectedRevision})=>{
        assert.equal(expectedRevision,'r1');writes++;revision='r2';return {revision};
      }
    }
  });
  return {gateway,get writes(){return writes;}};
}
test('bound actor lists and opens original scoped workspace',async()=>{
  const s=setup();
  assert.equal((await s.gateway.list({session:'s',domainId:'A'}))[0].workspaceId,'w1');
  assert.equal((await s.gateway.open({session:'s',domainId:'A',workspaceId:'w1'})).revision,'r1');
});
test('original save is conditional and independently read back',async()=>{
  const s=setup();
  assert.deepEqual(await s.gateway.save({
    session:'s',domainId:'A',workspaceId:'w1',expectedRevision:'r1',mutation:{change:'x'}
  }),{revision:'r2',workspaceId:'w1',domainId:'A'});
  assert.equal(s.writes,1);
});
test('unbound actor and absent original grant write nothing',async()=>{
  for (const config of [{bound:false},{permissions:false}]) {
    const s=setup(config);
    await assert.rejects(s.gateway.save({
      session:'s',domainId:'A',workspaceId:'w1',expectedRevision:'r1',mutation:{change:'x'}
    }),{outcome:'DENIED'});
    assert.equal(s.writes,0);
  }
});
test('missing revision and readback mismatch never report success',async()=>{
  const a=setup();
  await assert.rejects(a.gateway.save({
    session:'s',domainId:'A',workspaceId:'w1',mutation:{change:'x'}
  }),{code:'T4_DOMAIN_WORKSPACE_MUTATION_REQUIRED'});
  assert.equal(a.writes,0);
  const b=setup({readback:false});
  await assert.rejects(b.gateway.save({
    session:'s',domainId:'A',workspaceId:'w1',expectedRevision:'r1',mutation:{change:'x'}
  }),{code:'T4_DOMAIN_WORKSPACE_READBACK_FAILED'});
});
