import test from 'node:test';
import assert from 'node:assert/strict';
import {createT4OriginalOidcActorBinding, requireVerifiedT4OidcIdentity}
  from '../src/identity/original-oidc-actor-binding.mjs';
const issuer = 'https://id.example.test/realms/iwxa';
const audience = 'domain-client';
const time = 1764547200000;
const identity = Object.freeze({
  verified: true, signatureVerified: true, nonceVerified: true,
  issuerVerified: true, audienceVerified: true, tokenUse: 'id',
  iss: issuer, aud: audience, sub: 'stable-sub', environment: 'TEST',
  iat: 1764547100, exp: 1764548000
});
function setup(overrides = {}) {
  const data = new Map();
  let commits = 0;
  const originalKernel = {
    readBinding: async key => data.get(key),
    commitBinding: async ({key,record,ifAbsent}) => {
      assert.equal(ifAbsent, true);
      commits++;
      if (data.has(key)) return {alreadyCommitted: true};
      data.set(key, record);
      return {committed: true};
    }
  };
  const originalAccess = {authorizeBinding: async () => ({allowed: true})};
  const originalProof = {verifyPossession: async args => ({
    verified: true, singleUse: true, actorId: args.actorId, deviceRef: args.deviceRef,
    issuer: args.identity.issuer, subject: args.identity.subject,
    environment: args.identity.environment, purpose: args.purpose
  })};
  const binding = createT4OriginalOidcActorBinding({
    issuer, audience, environment: 'TEST', now: () => time,
    verifyIdentity: async () => identity, originalKernel, originalAccess,
    originalProof, ...overrides
  });
  return {binding, data, get commits() {return commits;}};
}
test('verified OIDC identity is stable issuer/sub, not email', () => {
  assert.deepEqual(requireVerifiedT4OidcIdentity({
    identity, issuer, audience, environment: 'TEST', now: time
  }), {issuer,subject:'stable-sub',environment:'TEST',audience});
});
test('unknown identity cannot read domain actor', async () => {
  assert.equal((await setup().binding.read('session')).status, 'UNBOUND');
});
test('binding requires proof and Access, then original Kernel readback', async () => {
  const s = setup();
  const input = {session:'session',actorId:'actor-1',deviceRef:'device-1',possession:'proof'};
  assert.equal((await s.binding.bind(input)).status, 'BOUND');
  assert.equal((await s.binding.read('session')).actorId, 'actor-1');
  assert.equal((await s.binding.bind(input)).replay, true);
  assert.equal(s.commits, 1);
  await assert.rejects(s.binding.bind({...input,actorId:'actor-2'}), {code:'T4_IDENTITY_BINDING_CONFLICT'});
});
test('no subject mutation when issuer or audience differs', async () => {
  const s = setup({verifyIdentity:async()=>({...identity,iss:'https://foreign.example.test'})});
  await assert.rejects(s.binding.bind({session:'s',actorId:'a',deviceRef:'d',possession:'p'}),
    {code:'T4_IDENTITY_ISSUER_MISMATCH'});
  assert.equal(s.commits,0);
  const t = setup({verifyIdentity:async()=>({...identity,aud:'other-api'})});
  await assert.rejects(t.binding.read('s'),{code:'T4_IDENTITY_AUDIENCE_MISMATCH'});
});
test('raw unverified claims and expired tokens are denied', async () => {
  for (const value of [{...identity,verified:false},{...identity,tokenUse:'access'},
    {...identity,exp:1764547000},{...identity,nonceVerified:false}]) {
    const s = setup({verifyIdentity: async()=>value});
    await assert.rejects(s.binding.read('s'), {outcome:'DENIED'});
  }
});
test('Access denial and possession failure prevent Kernel commit', async () => {
  const input={session:'s',actorId:'a',deviceRef:'d',possession:'p'};
  const a=setup({originalAccess:{authorizeBinding:async()=>({allowed:false})}});
  await assert.rejects(a.binding.bind(input),{code:'T4_IDENTITY_ORIGINAL_ACCESS_DENIED'});
  assert.equal(a.commits,0);
  const b=setup({originalProof:{verifyPossession:async()=>({verified:false})}});
  await assert.rejects(b.binding.bind(input),{code:'T4_IDENTITY_ORIGINAL_POSSESSION_REQUIRED'});
  assert.equal(b.commits,0);
});
test('possession evidence for a different subject is rejected', async () => {
  const s = setup({originalProof:{verifyPossession: async args => ({
    verified:true, singleUse:true, actorId:args.actorId, deviceRef:args.deviceRef,
    issuer:args.identity.issuer,subject:'someone-else',
    environment:args.identity.environment,purpose:args.purpose
  })}});
  await assert.rejects(s.binding.bind({session:'s',actorId:'a',deviceRef:'d',possession:'p'}),
    {code:'T4_IDENTITY_ORIGINAL_POSSESSION_REQUIRED'});
  assert.equal(s.commits,0);
});
test('Kernel absent readback must not be treated as successful binding', async () => {
  const s = setup({originalKernel:{
    readBinding:async()=>null,commitBinding:async()=>({committed:true})
  }});
  await assert.rejects(s.binding.bind({session:'s',actorId:'a',deviceRef:'d',possession:'p'}),
    {code:'T4_IDENTITY_BINDING_READBACK_FAILED'});
});
