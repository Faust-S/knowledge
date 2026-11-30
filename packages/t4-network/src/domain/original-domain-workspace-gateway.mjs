// Domain workspace gateway delegates all decisions and persistence to trusted original ports.
// It owns no identity database, subject store or independent authorization model.
const deny = code => { throw Object.assign(new Error(code), {code, outcome:'DENIED'}); };
const valid = x => typeof x === 'string' && x.length > 0 && x.trim() === x;
export function createT4OriginalDomainWorkspaceGateway({
  identityBinding, originalAccess, originalKernel
} = {}) {
  if (typeof identityBinding?.read !== 'function' ||
      typeof originalAccess?.authorizeWorkspace !== 'function' ||
      typeof originalKernel?.listWorkspaces !== 'function' ||
      typeof originalKernel?.openWorkspace !== 'function' ||
      typeof originalKernel?.saveWorkspace !== 'function')
    deny('T4_DOMAIN_ORIGINAL_PORTS_REQUIRED');
  async function actor(session) {
    const binding = await identityBinding.read(session);
    if (binding?.status !== 'BOUND' || !valid(binding.actorId))
      deny('T4_DOMAIN_ACTOR_NOT_BOUND');
    return binding.actorId;
  }
  async function allow(actorId, domainId, workspaceId, operation) {
    if (!valid(domainId) || (workspaceId !== null && !valid(workspaceId)))
      deny('T4_DOMAIN_WORKSPACE_SCOPE_REQUIRED');
    const decision = await originalAccess.authorizeWorkspace({
      actorId, domainId, workspaceId, operation
    });
    if (decision?.allowed !== true || decision.actorId !== actorId ||
        decision.domainId !== domainId || decision.workspaceId !== workspaceId ||
        decision.operation !== operation || !valid(decision.authorizationRef))
      deny('T4_DOMAIN_ORIGINAL_ACCESS_DENIED');
    return decision;
  }
  async function list({session, domainId} = {}) {
    const actorId = await actor(session);
    const decision = await allow(actorId, domainId, null, 'workspace.list');
    // Kernel must scope the list. UI cannot filter a broad unauthorized dump.
    return originalKernel.listWorkspaces({actorId, domainId, authorization:decision});
  }
  async function open({session,domainId,workspaceId} = {}) {
    const actorId = await actor(session);
    const decision = await allow(actorId, domainId, workspaceId, 'workspace.open');
    return originalKernel.openWorkspace({actorId,domainId,workspaceId,authorization:decision});
  }
  async function save({session,domainId,workspaceId,expectedRevision,mutation} = {}) {
    if (!valid(expectedRevision) || mutation === undefined || mutation === null)
      deny('T4_DOMAIN_WORKSPACE_MUTATION_REQUIRED');
    const actorId = await actor(session);
    const decision = await allow(actorId,domainId,workspaceId,'workspace.save');
    // Version precondition and original write-owner stay enforced by Kernel.
    const result = await originalKernel.saveWorkspace({
      actorId,domainId,workspaceId,expectedRevision,mutation,authorization:decision
    });
    if (!valid(result?.revision) || result.revision === expectedRevision)
      deny('T4_DOMAIN_WORKSPACE_COMMIT_UNCONFIRMED');
    const readDecision = await allow(actorId,domainId,workspaceId,'workspace.open');
    const persisted = await originalKernel.openWorkspace({
      actorId,domainId,workspaceId,authorization:readDecision
    });
    if (persisted?.revision !== result.revision)
      deny('T4_DOMAIN_WORKSPACE_READBACK_FAILED');
    return Object.freeze({revision:result.revision,workspaceId,domainId});
  }
  return Object.freeze({list,open,save});
}
