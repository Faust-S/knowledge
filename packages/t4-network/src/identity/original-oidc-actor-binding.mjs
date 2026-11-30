// External identity is evidence only. The existing original Kernel and Access
// remain the authority for actor binding and all domain operations.
const fail = code => { throw Object.assign(new Error(code), {code, outcome: 'DENIED'}); };
const valid = value => typeof value === 'string' && value.length > 0 && value === value.trim();
const exact = (value, expected, code) => {
  if (!valid(value) || value !== expected) fail(code);
};
export function requireVerifiedT4OidcIdentity({identity, issuer, audience, environment, now = Date.now()} = {}) {
  if (!valid(issuer) || !issuer.startsWith('https://') || !valid(audience) ||
      !['TEST', 'PRODUCTION'].includes(environment) || !Number.isFinite(now))
    fail('T4_IDENTITY_TRUST_CONFIGURATION_REQUIRED');
  // Must be provided by a trusted verifier, never raw unverified browser claims.
  if (!identity || identity.verified !== true || identity.tokenUse !== 'id' ||
      identity.signatureVerified !== true || identity.nonceVerified !== true ||
      identity.issuerVerified !== true || identity.audienceVerified !== true)
    fail('T4_IDENTITY_VERIFICATION_REQUIRED');
  exact(identity.iss, issuer, 'T4_IDENTITY_ISSUER_MISMATCH');
  exact(identity.aud, audience, 'T4_IDENTITY_AUDIENCE_MISMATCH');
  exact(identity.environment, environment, 'T4_IDENTITY_ENVIRONMENT_MISMATCH');
  if (!valid(identity.sub) || !Number.isSafeInteger(identity.exp) ||
      identity.exp * 1000 <= now || !Number.isSafeInteger(identity.iat) ||
      identity.iat * 1000 > now) fail('T4_IDENTITY_CLAIMS_INVALID');
  return Object.freeze({issuer, subject: identity.sub, environment, audience});
}
export function createT4OriginalOidcActorBinding({
  issuer, audience, environment, verifyIdentity, originalAccess,
  originalKernel, originalProof, now = Date.now
} = {}) {
  if (typeof verifyIdentity !== 'function' || typeof now !== 'function' ||
      typeof originalAccess?.authorizeBinding !== 'function' ||
      typeof originalKernel?.readBinding !== 'function' ||
      typeof originalKernel?.commitBinding !== 'function' ||
      typeof originalProof?.verifyPossession !== 'function')
    fail('T4_IDENTITY_ORIGINAL_PORTS_REQUIRED');
  const bindingKey = identity => JSON.stringify([identity.environment, identity.issuer, identity.subject]);
  async function trustedIdentity(session) {
    const verified = await verifyIdentity(session);
    return requireVerifiedT4OidcIdentity({identity: verified, issuer, audience, environment, now: now()});
  }
  async function read(session) {
    const identity = await trustedIdentity(session);
    const record = await originalKernel.readBinding(bindingKey(identity));
    if (!record) return Object.freeze({status: 'UNBOUND', identity});
    if (record.issuer !== identity.issuer || record.subject !== identity.subject ||
        record.environment !== identity.environment || !valid(record.actorId) ||
        record.status !== 'ACTIVE') fail('T4_IDENTITY_BINDING_HOLD');
    return Object.freeze({status: 'BOUND', actorId: record.actorId, identity});
  }
  async function bind({session, actorId, deviceRef, possession} = {}) {
    if (!valid(actorId) || !valid(deviceRef) || !valid(possession))
      fail('T4_IDENTITY_BINDING_INPUT_REQUIRED');
    const identity = await trustedIdentity(session);
    const key = bindingKey(identity);
    const existing = await originalKernel.readBinding(key);
    if (existing) {
      if (existing.actorId === actorId && existing.status === 'ACTIVE' &&
          existing.issuer === identity.issuer && existing.subject === identity.subject &&
          existing.environment === identity.environment)
        return Object.freeze({status: 'BOUND', actorId, identity, replay: true});
      fail('T4_IDENTITY_BINDING_CONFLICT');
    }
    const proof = await originalProof.verifyPossession({
      identity, actorId, deviceRef, possession, purpose: 'T4_OIDC_ACTOR_BIND'
    });
    if (proof?.verified !== true || proof?.singleUse !== true ||
        proof.actorId !== actorId || proof.deviceRef !== deviceRef ||
        proof.issuer !== identity.issuer || proof.subject !== identity.subject ||
        proof.environment !== identity.environment || proof.purpose !== 'T4_OIDC_ACTOR_BIND')
      fail('T4_IDENTITY_ORIGINAL_POSSESSION_REQUIRED');
    const authorized = await originalAccess.authorizeBinding({
      identity, actorId, deviceRef, purpose: 'T4_OIDC_ACTOR_BIND', proof
    });
    if (authorized?.allowed !== true) fail('T4_IDENTITY_ORIGINAL_ACCESS_DENIED');
    const record = Object.freeze({
      issuer: identity.issuer, subject: identity.subject, environment: identity.environment,
      actorId, deviceRef, status: 'ACTIVE'
    });
    // The original Kernel port must provide conditional/atomic commit by key.
    // A conflict is never converted into success without authoritative readback.
    const result = await originalKernel.commitBinding({key, record, ifAbsent: true, authorization: authorized});
    const persisted = await originalKernel.readBinding(key);
    if (persisted?.actorId !== actorId || persisted?.issuer !== identity.issuer ||
        persisted?.subject !== identity.subject || persisted?.environment !== identity.environment ||
        persisted?.status !== 'ACTIVE') fail('T4_IDENTITY_BINDING_READBACK_FAILED');
    if (result?.committed !== true && result?.alreadyCommitted !== true)
      fail('T4_IDENTITY_BINDING_COMMIT_NOT_CONFIRMED');
    return Object.freeze({status: 'BOUND', actorId, identity, replay: result.alreadyCommitted === true});
  }
  return Object.freeze({read, bind});
}
