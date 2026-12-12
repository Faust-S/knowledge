import { createHash } from 'node:crypto';
import { canonicalStringify } from '../../../persistence/canonical-codec.mjs';
import { verifyProjectMethodAlternativeOrigin } from './project-process-method-origin.mjs';
import {
  PROJECT_PROCESS_NORMALIZERS,
  assertProjectMethodologyWork,
  assertProjectMethodologyCreation,
  assertProjectMethodologyCreationWork,
} from '../features/project-process/project-process.mjs';
import {
  MemoryCanonicalAdapter,
  OwnerWriteGateway,
} from '../../../persistence/canonical-persistence.mjs';
import {
  PROJECT_PROCESS_SOURCE_CONTRACT,
  assertProjectProcessSourceRecord,
  projectProcessSourceBinding,
} from './project-process-source-contract.mjs';

const OWNER_ID = 'iwxa.project-process.owner';
const SOURCE_KINDS = Object.freeze([
  'project',
  'work',
  'processDefinition',
  'processRun',
  'case',
  'decision',
  'activity',
  'event',
]);

// Current exact protected producer subject on the published T3 0.4.0 base.
// The new unified candidate.2 requires its own D4 binding; the candidate.1
// receipt does not authorize protected writes in this working integration.
// These are identities, NOT an approval or a new owner. The canonical
// activation configuration remains the only write gate. Changing any
// component requires a new current-subject receipt, not K035 acceptance.
export const T3_PROTECTED_ACTIVATION_FILE='_iwxa/protected-project-process-activation.json';
export const T3_040_PROTECTED_ACTIVATION_SUBJECT=Object.freeze({
  platformVersion:'0.4.0',
  platformSourceCommit:'55bce290ae6ae46504ce3952112d9ec80792b2a3',
  platformArchiveSha256:'808935fcf00005387c3573c9be1f07aed1a79c39fc08e98b6b05d95b11719964',
  platformManifestSha256:'49cec7522fa12c75933a9676d88e57998e91e57e1115fbd84395adb44b7d32e0',
  kernelVersion:'0.3.6',runtimeContractVersion:'1.3.0',
  kernelArtifactId:'iwxa-kernel-k036-protected-history-20261129-candidate.2',
  kernelSourceCommit:'2a85af7bb28c84eba3e2a69f4191707d3347c107',
  kernelArchiveSha256:'4f7cb4a7b87fd6496c37235943545d09821721cb72ae7e9c7212524af0308c5c',
  kernelRuntimeSha256:'acac9576b9c30868592ae85c5983c8c00755c3c5c4b5f9e48d101a8735c7c60d',
  serviceId:'iwxa.personal-agent.workspace',
});

// T3 0.4.1 successor identity. This is an exact known subject for qualification,
// not an accepted release or an activation receipt. The historical 0.4.0
// tuple remains available to historical evidence readers, not the new Host.
export const T3_041_PROTECTED_ACTIVATION_SUBJECT=Object.freeze({
  ...T3_040_PROTECTED_ACTIVATION_SUBJECT,
  platformVersion:'0.4.1',
  platformSourceCommit:'d055952b2fb56371dcf36559187d2afb9b70db89',
  platformArchiveSha256:'26b66018765d9e14a4188dc37eafbfba95c364463d9970515d2b470671a1e172',
  platformManifestSha256:'33fabbae62a0681614841f63cca2fcb4dde9a7bd0eed7726592c9972404cbded',
  kernelArtifactId:'iwxa-kernel-k036-protected-history-20261204-candidate.3',
  kernelArchiveSha256:'fe04ed17c7f7caf3354e3e576224b8693df2df699e22b83e30643c665375365e',
  kernelRuntimeSha256:'0428bdfeade544f3c962cb2913f3c48c98f1069b4928130a2bd225afa80c823e',
});

// Agent's separate 0.4.4 pre-binding composition. The portable 0.4.4
// release retains its ordinary security Kernel. The exact protected
// candidate.3 bytes have component-only engineering acceptance (09 Dec).
// This does not accept the new composition or permit protected writes.
// New current-subject D4 and exact canonical owner binding remain required.
export const T3_044_PROTECTED_ACTIVATION_SUBJECT=Object.freeze({
  ...T3_041_PROTECTED_ACTIVATION_SUBJECT,
  platformVersion:'0.4.4',
  platformSourceCommit:'100dcb40bfb95fbdd495a6b91c92dbc379e6e035',
  platformArchiveSha256:'9cc30f526d0ac4dd217a22fa9d5f735c1ff2a2bfbc7a0d97b869e3e64a83b0eb',
  platformManifestSha256:'59960c6aed47a6aebbb55c9958c7282b70a7e13213a86c1ee715ea9ae37097c6',
});

// Original accepted-artifact registry sourceTreeSha256 (not runtime SHA).
// Reject a different reconstructed Kernel source even when both copies of
// its digest in a proposed 0.4.4 receipt are changed consistently.
export const T3_044_PROTECTED_KERNEL_SOURCE_SHA256='55d0d23ce6dcaeebc6a08ca7ecf0233d057f25cb75c637a33a59bb6e3afef68e';

export const PROJECT_PROCESS_SOURCE_ACTIVATION = Object.freeze({
  status: 'QUALIFICATION_AND_D4_PENDING',
  writesAuthorized: false,
  expectedActivationReceiptSha256: null,
  expectedActivationGateSha256: null,
  qualificationHarnessPersistent: false,
  sourceKinds: SOURCE_KINDS,
  commonResultAcceptanceWrites: 'FORBIDDEN',
});

export class ProjectProcessSourceOwnerError extends Error {
  constructor(message, code = 'PROJECT_PROCESS_SOURCE_OWNER_ERROR') {
    super(message);
    this.name = 'ProjectProcessSourceOwnerError';
    this.code = code;
  }
}

function requireText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ProjectProcessSourceOwnerError(
      `${label} must be a non-empty string`,
      'INVALID_PROJECT_PROCESS_SOURCE_OWNER_FIELD',
    );
  }
  return value.trim();
}

function exactSourceKinds(value) {
  return Array.isArray(value)
    && value.length === SOURCE_KINDS.length
    && SOURCE_KINDS.every((kind,index) => value[index] === kind);
}

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const keys=Object.keys(value).sort();
  return `{${keys.map((key)=>`${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
}

function requireSha256(value,label) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
    throw new ProjectProcessSourceOwnerError(
      `${label} must be a lowercase SHA-256 digest`,
      'INVALID_PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_SHA256',
    );
  }
  return value;
}

export function assertProjectProcessSourceActivationConfiguration(
  config = PROJECT_PROCESS_SOURCE_ACTIVATION,
) {
  if (!config || typeof config !== 'object') {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process source activation configuration is required',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_CONFIG_REQUIRED',
    );
  }
  if (!exactSourceKinds(config.sourceKinds)) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process source activation must remain limited to the eight approved source kinds',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_SCOPE_INVALID',
    );
  }
  if (config.commonResultAcceptanceWrites !== 'FORBIDDEN') {
    throw new ProjectProcessSourceOwnerError(
      'Common Result/Acceptance writes must remain forbidden',
      'PROJECT_PROCESS_SOURCE_COMMON_RESULT_ACCEPTANCE_WRITES_FORBIDDEN',
    );
  }
  if (config.qualificationHarnessPersistent !== false) {
    throw new ProjectProcessSourceOwnerError(
      'Qualification harness must never become persistent activation',
      'PROJECT_PROCESS_SOURCE_QUALIFICATION_HARNESS_PERSISTENCE_FORBIDDEN',
    );
  }
  if (config.writesAuthorized === false) {
    if (config.status !== 'QUALIFICATION_AND_D4_PENDING'
      || config.expectedActivationReceiptSha256 !== null
      || config.expectedActivationGateSha256 !== null) {
      throw new ProjectProcessSourceOwnerError(
        'Pending Project/Process activation must not carry an activation receipt SHA',
        'PROJECT_PROCESS_SOURCE_PENDING_ACTIVATION_CONFIG_INVALID',
      );
    }
    return true;
  }
  if (config.writesAuthorized === true) {
    if (config.status !== 'ACTIVATED_EXACT_RECEIPT_BOUND'
      || typeof config.expectedActivationReceiptSha256 !== 'string'
      || !/^[0-9a-f]{64}$/.test(config.expectedActivationReceiptSha256)
      || typeof config.expectedActivationGateSha256 !== 'string'
      || !/^[0-9a-f]{64}$/.test(config.expectedActivationGateSha256)) {
      throw new ProjectProcessSourceOwnerError(
        'Activated Project/Process source writes require exact lowercase activation receipt and activation gate SHA-256 identities',
        'PROJECT_PROCESS_SOURCE_ACTIVE_ACTIVATION_CONFIG_INVALID',
      );
    }
    return true;
  }
  throw new ProjectProcessSourceOwnerError(
    'writesAuthorized must be an explicit boolean',
    'PROJECT_PROCESS_SOURCE_ACTIVATION_BOOLEAN_REQUIRED',
  );
}

function commandsFor(kind) {
  projectProcessSourceBinding(kind);
  return Object.freeze({
    create: `${kind}.create`,
    revise: `${kind}.revise`,
    release: `${kind}.release`,
  });
}

export function assertProjectProcessSourceActivationReceipt(
  activationReceipt,
  config = PROJECT_PROCESS_SOURCE_ACTIVATION,
) {
  assertProjectProcessSourceActivationConfiguration(config);
  if (!config.writesAuthorized || config.expectedActivationReceiptSha256 == null) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process source owner is adopted but write activation remains pending qualification and exact D4 closure',
      'PROJECT_PROCESS_SOURCE_WRITE_ACTIVATION_PENDING',
    );
  }
  if (!activationReceipt || typeof activationReceipt !== 'object') {
    throw new ProjectProcessSourceOwnerError(
      'full current Project/Process activation receipt is required',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_REQUIRED',
    );
  }
  if (activationReceipt.schema !== 'IWXA_T2_C3_PROJECT_PROCESS_CURRENT_ACTIVATION_RECEIPT_V1'
    || activationReceipt.status !== 'AUTHORIZED_FOR_EXACT_OWNER_GATE_BINDING'
    || activationReceipt.historicalRecoveryRequired !== false
    || activationReceipt.ownerId !== OWNER_ID) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process activation receipt identity is invalid',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_INVALID',
    );
  }
  if (!exactSourceKinds(activationReceipt.sourceFamilies)) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process activation receipt source scope must be exactly the eight approved kinds',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_SCOPE_INVALID',
    );
  }
  if (activationReceipt.bindingEffect?.writesAuthorizedNow !== false
    || activationReceipt.bindingEffect?.qualificationHarnessPersistent !== false
    || activationReceipt.bindingEffect?.commonResultAcceptanceWrites !== 'FORBIDDEN') {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process activation receipt must preserve pre-binding non-effects',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_EFFECT_INVALID',
    );
  }
  for (const [field,label] of [
    ['ownerAdoptionApprovalSha256','owner adoption approval'],
    ['d4PreflightSha256','D4 preflight'],
    ['d4SubjectSha256','D4 subject'],
    ['productGraphSha256','Product Graph'],
    ['kernelSourceSha256','Kernel source'],
    ['workspaceSha256','Workspace'],
    ['c3QualificationReceiptSha256','current C3 qualification'],
    ['r11ClosureSha256','R11 closure'],
    ['runtimeAcceptanceReceiptSha256','runtime acceptance'],
    ['d4EvidenceSha256','D4 evidence'],
    ['releaseZipSha256','release ZIP'],
  ]) requireSha256(activationReceipt[field],label);

  const declaredReceiptSha256=requireSha256(activationReceipt.receiptSha256,'activation receipt');
  const body={...activationReceipt};
  delete body.receiptSha256;
  const recomputedReceiptSha256=createHash('sha256').update(stableJson(body)).digest('hex');
  if (declaredReceiptSha256 !== recomputedReceiptSha256) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process activation receipt self-hash mismatch',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_SELF_HASH_MISMATCH',
    );
  }
  if (declaredReceiptSha256 !== config.expectedActivationReceiptSha256) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process activation receipt does not match the exact canonical binding',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_RECEIPT_MISMATCH',
    );
  }
  return declaredReceiptSha256;
}

// Validate the bound release subject separately from the generic inherited
// receipt parser. This is non-authorizing and usable for release preparation.
export function assertT3ProtectedProjectProcessActivationSubject(receipt){
  const s=receipt?.currentT3Subject;
  const fixed=s?.platformVersion==='0.4.4'?T3_044_PROTECTED_ACTIVATION_SUBJECT
    :s?.platformVersion==='0.4.1'?T3_041_PROTECTED_ACTIVATION_SUBJECT:T3_040_PROTECTED_ACTIVATION_SUBJECT;
  const exact=s&&typeof s==='object'&&!Array.isArray(s)&&
    Object.keys(fixed).every(key=>s[key]===fixed[key])&&
    Object.keys(s).length===Object.keys(fixed).length+8&&
    ['coreSourceCommit','coreTreeSha','nativeSourceCommit','agentSourceCommit'].every(key=>
      typeof s[key]==='string'&&/^[a-f0-9]{40}$/.test(s[key]))&&
    ['preAcceptanceDistSha256','kernelSourceSha256','workspaceSha256','productGraphSha256'].every(key=>
      typeof s[key]==='string'&&/^[a-f0-9]{64}$/.test(s[key]))&&
    (fixed!==T3_044_PROTECTED_ACTIVATION_SUBJECT||
      s.kernelSourceSha256===T3_044_PROTECTED_KERNEL_SOURCE_SHA256)&&
    receipt.kernelSourceSha256===s.kernelSourceSha256&&
    receipt.workspaceSha256===s.workspaceSha256&&
    receipt.productGraphSha256===s.productGraphSha256&&
    receipt.releaseZipSha256===s.preAcceptanceDistSha256;
  if(!exact)throw new ProjectProcessSourceOwnerError(
    'Exact T3 / K036 protected release subject required; platform and Kernel identities cannot be mixed',
    'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH');
  return true;
}

// The same original canonical owner gate, plus exact current subject.
// No override/config parameter may be supplied by the native or UI caller.
export function projectProcessProtectedActivationGateStatus({activationReceipt}={}){
  const gate=projectProcessSourceActivationGateStatus({activationReceipt});
  assertT3ProtectedProjectProcessActivationSubject(activationReceipt);
  // This new native composition cannot consume any earlier platform receipt.
  // Exact binding and original accepted-artifact gates still precede writes.
  if(activationReceipt.currentT3Subject.platformVersion!==T3_044_PROTECTED_ACTIVATION_SUBJECT.platformVersion)
    throw new ProjectProcessSourceOwnerError('Current T3 0.4.4 protected subject required',
      'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH');
  return gate;
}

function registerApprovedFamilies(gateway) {
  if (!gateway || typeof gateway.registerOwner !== 'function' || !gateway.owners) {
    throw new TypeError('OwnerWriteGateway-compatible gateway is required');
  }
  const registrations={};
  for(const kind of SOURCE_KINDS){
    const binding=projectProcessSourceBinding(kind);
    const commands=commandsFor(kind);
    const commandList=[commands.create,commands.revise,commands.release];
    const existing=gateway.owners.registration(binding.family);
    if(existing){
      const compatible=existing.ownerId === OWNER_ID
        && existing.headKind === 'source'
        && existing.commands.length === commandList.length
        && commandList.every((command) => existing.commands.includes(command));
      if(!compatible){
        throw new ProjectProcessSourceOwnerError(
          `incompatible owner registration for ${binding.family}`,
          'INCOMPATIBLE_PROJECT_PROCESS_SOURCE_OWNER',
        );
      }
      registrations[kind]=existing;
      continue;
    }
    registrations[kind]=gateway.registerOwner({
      family:binding.family,
      ownerId:OWNER_ID,
      commands:commandList,
      headKind:'source',
    });
  }
  return Object.freeze(registrations);
}

function relationSpecs(kind, payload) {
  const relations=[];
  const add=(relation,targetKind,targetId) => {
    if(targetId != null){
      relations.push(Object.freeze({relation,targetKind,targetId}));
    }
  };
  if(kind === 'work'){
    add('project','project',payload.projectId);
    if(payload.methodology){
      for(const dependency of payload.dependencies){
        add('predecessor:'+dependency.predecessorWorkId,'work',dependency.predecessorWorkId);
      }
    }
  }
  if(kind === 'processRun'){
    add('definition','processDefinition',payload.definitionId);
    add('project','project',payload.projectId);
    add('work','work',payload.workId);
  }
  if(kind === 'case'){
    add('project','project',payload.projectId);
    add('run','processRun',payload.runId);
  }
  if(kind === 'decision'){
    add('run','processRun',payload.runId);
    add('case','case',payload.caseId);
  }
  if(kind === 'activity'){
    add('run','processRun',payload.runId);
    add('case','case',payload.caseId);
  }
  if(kind === 'event'){
    add('run','processRun',payload.runId);
    add('case','case',payload.caseId);
    add('activity','activity',payload.activityId);
  }
  return Object.freeze(relations);
}

function normalizeSource(kind, input) {
  projectProcessSourceBinding(kind);
  const normalizer=PROJECT_PROCESS_NORMALIZERS[kind];
  if(typeof normalizer !== 'function'){
    throw new ProjectProcessSourceOwnerError(
      `no source normalizer for ${kind}`,
      'UNKNOWN_PROJECT_PROCESS_SOURCE_KIND',
    );
  }
  const payload=normalizer(input);
  assertProjectProcessSourceRecord(kind,payload,{ownerId:OWNER_ID});
  return payload;
}

// An optional caller constraint on the original resolved references, not
// a grant or a substitute for the owner resolving its own live heads.
// Snapshot before awaiting any head lookup; never persist caller refs.
function expectedMethodRefs(kind,payload,expected){
  if(expected===undefined)return null;
  if(!['project','work'].includes(kind)||!payload.methodology||!expected||typeof expected!=='object'){
    throw new ProjectProcessSourceOwnerError('Exact method reference constraint requires a planned Project/Work',
      'PROJECT_PROCESS_METHOD_EXPECTED_REFS_INVALID');
  }
  return canonicalStringify(expected);
}
function assertExpectedMethodRefs(expected,actual){
  if(expected!==null&&expected!==canonicalStringify(actual)){
    throw new ProjectProcessSourceOwnerError('Resolved source references changed before the method write',
      'PROJECT_PROCESS_METHOD_EXPECTED_REFS_CHANGED');
  }
}

class ProjectProcessSourceOwnerCore {
  #gateway;

  constructor(gateway) {
    this.#gateway=gateway;
  }

  async create(kind,{recordId,knowledgeAt,expectedCanonicalRefs,...input}) {
    const payload=normalizeSource(kind,input);
    const expectedRefs=expectedMethodRefs(kind,payload,expectedCanonicalRefs);
    const binding=projectProcessSourceBinding(kind);
    const commands=commandsFor(kind);
    const exactRecordId=requireText(recordId,'recordId');
    if(kind==='project'){
      assertProjectMethodologyCreation(payload,exactRecordId);
      if(payload.methodology?.creation?.origin)await verifyProjectMethodAlternativeOrigin(this,payload);
    }
    const refs=await this.#resolveRefs(kind,payload,{recordId:exactRecordId,knowledgeAt});
    assertExpectedMethodRefs(expectedRefs,refs);
    return this.#gateway.execute({
      ownerId:OWNER_ID,
      commandId:commands.create,
      family:binding.family,
      objectId:projectProcessSourceObjectId(kind,payload.workspaceId,payload[binding.idField]),
      recordId:exactRecordId,
      expectedRevisionId:null,
      knowledgeAt,
      payload,
      refs,
      operation:'upsert',
    });
  }

  async revise(kind,{recordId,baseRevisionId,knowledgeAt,expectedCanonicalRefs,...input}) {
    const payload=normalizeSource(kind,input);
    const expectedRefs=expectedMethodRefs(kind,payload,expectedCanonicalRefs);
    const binding=projectProcessSourceBinding(kind);
    const commands=commandsFor(kind);
    if(kind === 'project' || kind === 'work'){
      const expected=requireText(baseRevisionId,'baseRevisionId');
      const current=await this.#readLiveRecord(kind,payload.workspaceId,payload[binding.idField]);
      if(kind==='project' && current?.recordId===expected
          && stableJson(current.payload.methodology?.creation??null)!==stableJson(payload.methodology?.creation??null)){
        throw new ProjectProcessSourceOwnerError('The original creation plan is immutable','PROJECT_PROCESS_METHOD_CREATION_IMMUTABLE');
      }
      if(current?.recordId === expected && current.payload.methodology){
        if(!payload.methodology || (kind === 'work' && current.payload.projectId !== payload.projectId)){
          throw new ProjectProcessSourceOwnerError(
            'An existing method record requires explicit compatible methodology on revision',
            'PROJECT_PROCESS_METHODOLOGY_DOWNGRADE_FORBIDDEN',
          );
        }
      }
    }
    const refs=await this.#resolveRefs(kind,payload);
    assertExpectedMethodRefs(expectedRefs,refs);
    return this.#gateway.execute({
      ownerId:OWNER_ID,
      commandId:commands.revise,
      family:binding.family,
      objectId:projectProcessSourceObjectId(kind,payload.workspaceId,payload[binding.idField]),
      recordId:requireText(recordId,'recordId'),
      expectedRevisionId:requireText(baseRevisionId,'baseRevisionId'),
      knowledgeAt,
      payload,
      refs,
      operation:'upsert',
    });
  }

  async release(kind,{workspaceId,objectId,recordId,baseRevisionId,knowledgeAt}) {
    const binding=projectProcessSourceBinding(kind);
    const commands=commandsFor(kind);
    return this.#gateway.execute({
      ownerId:OWNER_ID,
      commandId:commands.release,
      family:binding.family,
      objectId:projectProcessSourceObjectId(kind,workspaceId,objectId),
      recordId:requireText(recordId,'recordId'),
      expectedRevisionId:requireText(baseRevisionId,'baseRevisionId'),
      knowledgeAt,
      payload:null,
      refs:Object.freeze({workspaceId:requireText(workspaceId,'workspaceId')}),
      operation:'tombstone',
    });
  }

  async load(kind,workspaceId,objectId) {
    const record=await this.#readLiveRecord(kind,workspaceId,objectId);
    if(!record) return null;
    return Object.freeze({
      objectId:record.objectId,
      baseRevisionId:record.recordId,
      revision:record.revision,
      knowledgeAt:record.knowledgeAt,
      value:record.payload,
      refs:record.refs,
    });
  }

  /** Address identity reservation through the original atomic head.
   * The head is retained on tombstone. Its absence denotes an unused
   * identity under the original adapter's atomic record/head invariant.
   * This is not an audit of a damaged or partially imported Store.
   */
  async sourceIdentityExists(kind,workspaceId,objectId) {
    return (await this.#readSourceRecord(kind,workspaceId,objectId))!==null;
  }

  async history(kind,workspaceId,objectId) {
    const binding=projectProcessSourceBinding(kind);
    return this.#gateway.history(
      binding.family,
      projectProcessSourceObjectId(kind,workspaceId,objectId),
    );
  }

  async historyThrough(kind,workspaceId,objectId,recordId,revision) {
    const binding=projectProcessSourceBinding(kind);
    const rows=await this.#gateway.historyThrough(binding.family,
      projectProcessSourceObjectId(kind,workspaceId,objectId),recordId,revision);
    // Keep this owner-scoped address operation within its original family
    // and Workspace identity; it is not a generic record lookup.
    if(rows.some(row=>row.ownerId!==OWNER_ID||row.headKind!=='source'||row.refs?.workspaceId!==workspaceId)){
      throw new ProjectProcessSourceOwnerError('Historical record is outside original source scope',
        'PROJECT_PROCESS_SOURCE_HEAD_MISMATCH');
    }
    return rows;
  }

  async audit() {
    return this.#gateway.audit();
  }

  // A validated original head includes a tombstone, if any. Never use
  // an unrelated record that happens to be named by a head.
  async #readSourceRecord(kind,workspaceId,id){
    workspaceId=requireText(workspaceId,'workspaceId');
    id=requireText(id,'objectId');
    const binding=projectProcessSourceBinding(kind);
    const objectId=projectProcessSourceObjectId(kind,workspaceId,id);
    const head=await this.#gateway.head(binding.family,objectId);
    if(!head) return null;
    const record=await this.#gateway.record(head.recordId);
    if(!record || head.family!==binding.family || head.objectId!==objectId
        || head.ownerId!==OWNER_ID || head.headKind!=='source'
        || record.family!==binding.family || record.objectId!==objectId
        || record.recordId!==head.recordId || record.revision!==head.revision
        || record.ownerId!==OWNER_ID || record.headKind!=='source'
        || record.refs?.workspaceId!==workspaceId){
      throw new ProjectProcessSourceOwnerError('Source head and record identity mismatch','PROJECT_PROCESS_SOURCE_HEAD_MISMATCH');
    }
    if(record.operation==='tombstone' && record.payload===null) return record;
    if(record.operation!=='upsert' || record.payload?.workspaceId!==workspaceId || record.payload?.[binding.idField]!==id){
      throw new ProjectProcessSourceOwnerError('Source payload identity mismatch','PROJECT_PROCESS_SOURCE_HEAD_MISMATCH');
    }
    assertProjectProcessSourceRecord(kind,record.payload,{ownerId:OWNER_ID});
    return record;
  }

  async #readLiveRecord(kind,workspaceId,id){
    const record=await this.#readSourceRecord(kind,workspaceId,id);
    return record?.operation==='tombstone'?null:record;
  }

  // This checks the exact prerequisite closure of planned source Work.
  // It does not compute readiness, schedule, run or result.
  async #assertMethodPredecessorClosure(project,candidate,record,seen,visiting,initialCreation=false){
    const work=record.payload;
    if(initialCreation){
      const expected=project.payload.methodology.creation.steps.find(step=>step.workId===work.workId);
      if(!expected || record.revision!==1 || record.recordId!==expected.recordId
          || project.knowledgeAt.compare(record.knowledgeAt)!==0){
        throw new ProjectProcessSourceOwnerError('Initial Work cannot depend on a different creation revision','PROJECT_PROCESS_METHOD_CREATION_REFERENCE_CHANGED');
      }
      assertProjectMethodologyCreationWork(project.payload,work,record.recordId);
    }
    if(work.workId===candidate.workId || visiting.has(work.workId)){
      throw new ProjectProcessSourceOwnerError('Cyclic method prerequisite','PROJECT_PROCESS_METHODOLOGY_DEPENDENCY_CYCLE');
    }
    const previous=seen.get(work.workId);
    if(previous){
      if(previous!==record.recordId) throw new ProjectProcessSourceOwnerError('Mixed prerequisite revisions','PROJECT_PROCESS_METHODOLOGY_REFERENCE_CHANGED');
      return;
    }
    assertProjectMethodologyWork(project.payload,work);
    const refs=record.refs?.canonicalHeads;
    const projectRef=refs?.project;
    if(projectRef?.recordId!==project.recordId || projectRef?.family!==project.family || projectRef?.objectId!==project.objectId){
      throw new ProjectProcessSourceOwnerError('Predecessor was designed against another Project revision','PROJECT_PROCESS_METHODOLOGY_REFERENCE_CHANGED');
    }
    if(seen.size>=64) throw new ProjectProcessSourceOwnerError('Method prerequisite limit exceeded','PROJECT_PROCESS_METHODOLOGY_REFERENCE_CHANGED');
    visiting.add(work.workId);
    for(const dependency of work.dependencies){
      const targetId=dependency.predecessorWorkId;
      if(targetId===candidate.workId || visiting.has(targetId)){
        throw new ProjectProcessSourceOwnerError('Cyclic method prerequisite','PROJECT_PROCESS_METHODOLOGY_DEPENDENCY_CYCLE');
      }
      const target=await this.#readLiveRecord('work',candidate.workspaceId,targetId);
      const ref=refs?.['predecessor:'+targetId];
      if(!target || ref?.recordId!==target.recordId || ref?.objectId!==target.objectId || ref?.family!==target.family){
        throw new ProjectProcessSourceOwnerError('Predecessor closure contains a changed or unavailable revision','PROJECT_PROCESS_METHODOLOGY_REFERENCE_CHANGED');
      }
      await this.#assertMethodPredecessorClosure(project,candidate,target,seen,visiting,initialCreation);
    }
    visiting.delete(work.workId);
    seen.set(work.workId,record.recordId);
  }

  async #resolveRefs(kind,payload,creationIdentity=null) {
    const canonicalHeads={};
    const seen=new Map(),visiting=new Set();
    let project=null;
    for(const relation of relationSpecs(kind,payload)){
      const record=await this.#readLiveRecord(relation.targetKind,payload.workspaceId,relation.targetId);
      if(!record){
        throw new ProjectProcessSourceOwnerError(
          `missing live owner-scoped source head for ${relation.relation}: ${relation.targetKind}/${relation.targetId}`,
          'MISSING_PROJECT_PROCESS_RELATION_HEAD',
        );
      }
      if(kind==='work' && relation.relation==='project'){
        project=record;
        const declared=record.payload.methodology?.workIds.includes(payload.workId);
        if(declared || payload.methodology) assertProjectMethodologyWork(record.payload,payload);
        if(creationIdentity && record.revision===1 && record.payload.methodology?.creation && declared){
          assertProjectMethodologyCreationWork(record.payload,payload,creationIdentity.recordId);
          if(record.knowledgeAt.compare(creationIdentity.knowledgeAt)!==0){
            throw new ProjectProcessSourceOwnerError('Work must retain the original creation knowledge time','PROJECT_PROCESS_METHOD_CREATION_TIME_CHANGED');
          }
        }
      }
      if(kind==='work' && relation.relation.startsWith('predecessor:')){
        const initialCreation=Boolean(creationIdentity && project.revision===1 && project.payload.methodology?.creation);
        await this.#assertMethodPredecessorClosure(project,payload,record,seen,visiting,initialCreation);
      }
      canonicalHeads[relation.relation]=Object.freeze({
        family:record.family,
        objectId:record.objectId,
        recordId:record.recordId,
      });
    }
    return Object.freeze({
      workspaceId:payload.workspaceId,
      canonicalHeads:Object.freeze(canonicalHeads),
    });
  }
}

/** Use the addressed original owner port when present. Older qualified
 * ports can still enumerate original history. Do not fall back after a
 * failed or malformed addressed response.
 */
export async function hasProjectProcessSourceIdentity(owner,kind,workspaceId,objectId){
  if(typeof owner?.sourceIdentityExists==='function'){
    const exists=await owner.sourceIdentityExists(kind,workspaceId,objectId);
    if(typeof exists!=='boolean')throw new ProjectProcessSourceOwnerError('Invalid source identity response','PROJECT_PROCESS_SOURCE_HEAD_MISMATCH');
    return exists;
  }
  if(typeof owner?.history!=='function')throw new ProjectProcessSourceOwnerError('Original source identity/history port required','PROJECT_PROCESS_SOURCE_HISTORY_REQUIRED');
  const history=await owner.history(kind,workspaceId,objectId);
  if(!Array.isArray(history))throw new ProjectProcessSourceOwnerError('Invalid source history response','PROJECT_PROCESS_SOURCE_HEAD_MISMATCH');
  return history.length!==0;
}

/** Read-only evidence for an exact retained editor operation. Unlike a
 * current-head test, a history scan also finds superseded/tombstoned writes.
 * The caller derives all target record IDs from the original plan. This
 * result does not authorize cancellation or any write to Project/Work.
 */
export async function inspectProjectProcessAttemptHistory({owner,workspaceId,targets}={}){
  if(typeof owner?.history!=='function'||!Array.isArray(targets)||targets.length>65||
     new Set(targets.map(row=>row.recordId)).size!==targets.length)
    throw new ProjectProcessSourceOwnerError('Exact target history required','PROJECT_PROCESS_SOURCE_HISTORY_REQUIRED');
  const rows=[];
  for(const target of targets){
    if(!['project','work'].includes(target.kind)||typeof target.id!=='string'||typeof target.recordId!=='string')
      throw new ProjectProcessSourceOwnerError('Invalid target history address','PROJECT_PROCESS_SOURCE_HISTORY_REQUIRED');
    const history=await owner.history(target.kind,workspaceId,target.id);
    const objectId=projectProcessSourceObjectId(target.kind,workspaceId,target.id);
    if(!Array.isArray(history)||history.some(row=>row?.objectId!==objectId||typeof row.recordId!=='string'||
      row.refs?.workspaceId!==workspaceId))
      throw new ProjectProcessSourceOwnerError('Invalid original history response','PROJECT_PROCESS_SOURCE_HEAD_MISMATCH');
    rows.push(Object.freeze({kind:target.kind,id:target.id,recordId:target.recordId,
      observed:history.some(row=>row.recordId===target.recordId)}));
  }
  const observedWriteCount=rows.filter(row=>row.observed).length;
  return Object.freeze({state:observedWriteCount?'WRITE_OBSERVED':'NO_WRITE_OBSERVED',
    abandonCandidate:observedWriteCount===0,observedWriteCount,records:Object.freeze(rows),
    atomicSnapshot:false,writeAuthorized:false,executionAuthority:false});
}

export function projectProcessSourceObjectId(kind,workspaceId,objectId) {
  projectProcessSourceBinding(kind);
  return `${kind}:${encodeURIComponent(requireText(workspaceId,'workspaceId'))}:${encodeURIComponent(requireText(objectId,'objectId'))}`;
}

export function projectProcessSourceActivationGateStatus({
  activationReceipt,
  config = PROJECT_PROCESS_SOURCE_ACTIVATION,
} = {}) {
  const activationReceiptSha256=assertProjectProcessSourceActivationReceipt(activationReceipt,config);
  const gate={
    schema:'IWXA_T2_C3_PROJECT_PROCESS_SOURCE_ACTIVATION_GATE_V1',
    status:'ACTIVATED_EXACT_RECEIPT_BOUND',
    writesAuthorized:true,
    expectedActivationReceiptSha256:activationReceiptSha256,
    qualificationHarnessPersistent:false,
    sourceKinds:SOURCE_KINDS,
    commonResultAcceptanceWrites:'FORBIDDEN',
  };
  const gateSha256=createHash('sha256').update(stableJson(gate)).digest('hex');
  if (gateSha256 !== config.expectedActivationGateSha256) {
    throw new ProjectProcessSourceOwnerError(
      'Project/Process activation gate does not match the exact canonical gate binding',
      'PROJECT_PROCESS_SOURCE_ACTIVATION_GATE_MISMATCH',
    );
  }
  return Object.freeze({...gate,gateSha256});
}

export function registerProjectProcessSourceOwner(gateway,{activationReceipt}={}) {
  projectProcessSourceActivationGateStatus({activationReceipt});
  return registerApprovedFamilies(gateway);
}

// The same original semantic reader is usable without activating any
// producer commands. No registerApprovedFamilies, gateway.execute or write
// methods escape this surface; scope is fixed by the trusted Host.
export function createProjectProcessSourceReadOwner({gateway,workspaceId}={}){
  const scope=requireText(workspaceId,'workspaceId');
  if(scope!==workspaceId||!gateway||!['head','record','history','historyThrough','audit'].every(name=>typeof gateway[name]==='function'))
    throw new ProjectProcessSourceOwnerError('Exact source read gateway and Workspace required','PROJECT_PROCESS_SOURCE_READ_SCOPE_INVALID');
  const core=new ProjectProcessSourceOwnerCore(gateway);
  const scoped=(requested)=>{
    if(requested!==scope)throw new ProjectProcessSourceOwnerError('Source reader belongs to another Workspace','PROJECT_PROCESS_SOURCE_READ_SCOPE_INVALID');
    return scope;
  };
  return Object.freeze({
    load:(kind,ws,id)=>core.load(kind,scoped(ws),id),
    sourceIdentityExists:(kind,ws,id)=>core.sourceIdentityExists(kind,scoped(ws),id),
    history:(kind,ws,id)=>core.history(kind,scoped(ws),id),
    historyThrough:(kind,ws,id,recordId,revision)=>core.historyThrough(kind,scoped(ws),id,recordId,revision),
    audit:()=>core.audit(),
  });
}

export class ProjectProcessSourceOwner {
  #core;

  constructor({gateway,activationReceipt}) {
    registerProjectProcessSourceOwner(gateway,{activationReceipt});
    this.#core=new ProjectProcessSourceOwnerCore(gateway);
  }

  async create(kind,input) { return this.#core.create(kind,input); }
  async revise(kind,input) { return this.#core.revise(kind,input); }
  async release(kind,input) { return this.#core.release(kind,input); }
  async load(kind,workspaceId,objectId) { return this.#core.load(kind,workspaceId,objectId); }
  async sourceIdentityExists(kind,workspaceId,objectId) { return this.#core.sourceIdentityExists(kind,workspaceId,objectId); }
  async history(kind,workspaceId,objectId) { return this.#core.history(kind,workspaceId,objectId); }
  async historyThrough(kind,workspaceId,objectId,recordId,revision) {
    return this.#core.historyThrough(kind,workspaceId,objectId,recordId,revision);
  }
  async audit() { return this.#core.audit(); }
}

export async function createProjectProcessSourceOwnerQualificationHarness({
  gateway = new OwnerWriteGateway({adapter:new MemoryCanonicalAdapter()}),
} = {}) {
  registerApprovedFamilies(gateway);
  await gateway.initialize();
  const owner=new ProjectProcessSourceOwnerCore(gateway);
  return Object.freeze({
    qualificationOnly:true,
    persistent:false,
    owner,
  });
}

export async function createProjectProcessSourceOwnerPostBindingQualificationHarness({
  activationReceipt,
  config,
} = {}) {
  const gate=projectProcessSourceActivationGateStatus({activationReceipt,config});
  const gateway=new OwnerWriteGateway({adapter:new MemoryCanonicalAdapter()});
  registerApprovedFamilies(gateway);
  await gateway.initialize();
  const owner=new ProjectProcessSourceOwnerCore(gateway);
  return Object.freeze({
    qualificationOnly:true,
    postBindingSimulation:true,
    persistent:false,
    gate,
    owner,
  });
}

export function isProjectProcessSourceRecord(record) {
  if(!record || record.ownerId !== OWNER_ID) return false;
  return Object.values(PROJECT_PROCESS_SOURCE_CONTRACT.bindings)
    .some((binding) => binding.family === record.family);
}
