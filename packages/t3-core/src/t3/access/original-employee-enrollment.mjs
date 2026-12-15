// Original T3 D3 independent employee enrollment, TRUSTED HOST ONLY.
// No new registry, vault, Store, signing algorithm or .iwxa serializer.
// Only the existing T2 Kernel signed-registry port can persist authority.
// A second employee must own an independently pinned Ed25519 proof credential.
import {randomUUID,createHash} from 'node:crypto';
import {
  copy,digest,evaluate,iso,identifier,makeProof,signRecord,timestamp,
  validateGrant,validateStatusSnapshot,verifyRecord,checkCeiling,
  hasRecordedTombstone,verifiedChain
} from './core.mjs';
import {isOriginalKernelRegistryStatePort,ORIGINAL_COMPANY_DOCUMENT_POLICY,
  companyDocumentPolicyReady} from './original-kernel-registry-state.mjs';
import {signOrganizationEnrollment,verifyOrganizationEnrollment}
  from './organizational-operation.mjs';
import {PRODUCT_CONTRACT_IDS,validateProductContract} from './product-contracts.mjs';
import {createOriginalCorporateSeatOwner} from './original-corporate-seat-owner.mjs';

const refuse=code=>{const e=new Error(code);e.name='T3OriginalEmployeeEnrollmentError';e.code=code;throw e;};
const check=(ok,code)=>{if(!ok)refuse(code);};
const id=value=>{try{return identifier(value);}catch{refuse('T3_EMPLOYEE_ID_INVALID');}};
const original=(kind,data)=>validateProductContract(kind,
  {kind,schema:PRODUCT_CONTRACT_IDS[kind],...data});
const audienceResource=({organizationId,workspaceId})=>[
  'workspace:'+workspaceId,'subject:'+organizationId,
  'recipient:'+organizationId,'field:result','operation:UPSERT'
];
const coreGrant=(state,{id:grantId,organization,employeePersonId,roleId,
  resources,actions,purposes,rightClass,ttlSeconds,enrollmentId,
  credentialKeyId,employeeProofDigest,now,
  holderId=employeePersonId,evidenceRefs=null})=>{
  const authority=state.policy.authorities[organization.issuerAuthorityId];
  const grant={
    kind:'GRANT',id:grantId,lineageId:grantId,renewalOf:null,
    parentGrantId:null,authorityId:organization.issuerAuthorityId,
    principalId:organization.organizationId,holderId,
    roleId,rightClass,realmId:organization.realmId,
    environment:state.policy.environment,audience:authority.audiences[0],
    resources,actions,purposes,issuedAt:iso(now),notBefore:iso(now),
    expiresAt:iso(now+ttlSeconds*1000),remainingDepth:0,
    membershipEpoch:organization.membershipEpoch,policyId:state.policy.id,
    policyVersion:state.policy.version,
    // Both original signed grants must retain the exact proof credential and
    // employee actor proof digest for cold reconstruction after a lost ACK.
    evidenceRefs:evidenceRefs??['employee-enrollment:'+enrollmentId,
      'employee-credential:'+credentialKeyId,
      'employee-proof-sha256:'+employeeProofDigest]
  };
  try{validateGrant(grant);checkCeiling(grant,authority,state.policy);}
  catch{refuse('T3_EMPLOYEE_GRANT_OUTSIDE_SIGNED_AUTHORITY');}
  return grant;
};

/**
 * The issuer and manager signers are existing owner-held credentials supplied
 * by the installed Host. "begin" gives the OTHER employee an original
 * makeProof challenge. Nothing is persisted before their separate proof.
 * The pending challenge is process-local: a cold start cannot replay it.
 */
export function createOriginalEmployeeEnrollmentOwner({
  registry,issuerSigner,proveManager,trustedOrganization,
  trustedWorkspaceId,clock=Date.now,corporateSeatSource=null,
  verifyOriginalCompanyDocumentTask=null
}={}){
  check(isOriginalKernelRegistryStatePort(registry)&&
    issuerSigner&&typeof issuerSigner.sign==='function'&&
    typeof issuerSigner.keyId==='string'&&typeof proveManager==='function'&&
    typeof clock==='function'&&(verifyOriginalCompanyDocumentTask===null||
      typeof verifyOriginalCompanyDocumentTask==='function'),
    'T3_EMPLOYEE_ORIGINAL_OWNER_REQUIRED');
  // Organizational identity and Workspace are chosen by the trusted Host,
  // NEVER inferred from a caller-provided invitation or arbitrary UI input.
  let pinnedOrganization;
  try{pinnedOrganization=validateProductContract(
    'OrganizationIdentity',trustedOrganization);
    identifier(trustedWorkspaceId);
  }catch{refuse('T3_EMPLOYEE_TRUSTED_HOST_CONTEXT_REQUIRED');}
  let pending=null,operationAttempted=false;
  const now=()=>{const t=clock();check(Number.isSafeInteger(t)&&t>0,'T3_EMPLOYEE_CLOCK_INVALID');return t;};
  const state=()=>registry.readState();
  function checkInput(input,at,state){
    check(input&&Object.getPrototypeOf(input)===Object.prototype&&
      Object.keys(input).sort().join()===
      ['credentialKeyId','employeePersonId','managerGrantId',
       'managerPersonId','organization','ttlSeconds','workspaceId'].sort().join(),
      'T3_EMPLOYEE_ENROLLMENT_INPUT_INVALID');
    const {organization,credentialKeyId,employeePersonId,managerPersonId,
      managerGrantId,workspaceId,ttlSeconds}=input;
    const org=validateProductContract('OrganizationIdentity',organization);
    check(digest(org)===digest(pinnedOrganization)&&
      workspaceId===trustedWorkspaceId,
      'T3_EMPLOYEE_TRUSTED_ORGANIZATION_CONTEXT_CHANGED');
    id(employeePersonId);id(managerPersonId);id(credentialKeyId);
    id(managerGrantId);id(workspaceId);
    check(employeePersonId!==managerPersonId,
      'T3_EMPLOYEE_INDEPENDENT_PERSON_REQUIRED');
    const auth=state.policy.authorities[org.issuerAuthorityId];
    check(!!auth&&auth.principalId===org.organizationId&&
      org.realmId===state.policy.realmId&&
      auth.membershipEpoch===org.membershipEpoch&&
      org.issuerPublicKeyRefs.includes(issuerSigner.keyId)&&
      auth.issuerKeys.includes(issuerSigner.keyId),
      'T3_EMPLOYEE_ORGANIZATION_AUTHORITY_MISMATCH');
    const issuerKey=state.policy.keys[issuerSigner.keyId];
    check(issuerKey?.status==='ACTIVE'&&issuerKey.uses.includes('GRANT')&&
      issuerKey.uses.includes('STATUS')&&
      timestamp(issuerKey.notBefore)<=at&&at<timestamp(issuerKey.expiresAt),
      'T3_EMPLOYEE_ISSUER_NOT_ACTIVE');
    const credential=state.policy.keys[credentialKeyId];
    check(credential&&credential.subjectId===employeePersonId&&
      credential.status==='ACTIVE'&&
      credential.uses.length===1&&credential.uses[0]==='PROOF'&&
      !auth.issuerKeys.includes(credentialKeyId)&&
      !auth.statusKeys.includes(credentialKeyId)&&
      credential.environment===state.policy.environment&&
      timestamp(credential.notBefore)<=at&&at<timestamp(credential.expiresAt),
      'T3_EMPLOYEE_CREDENTIAL_NOT_PRETRUSTED');
    const managerGrant=state.grants[managerGrantId]?.payload;
    check(managerGrant&&managerGrant.holderId===managerPersonId&&
      managerGrant.principalId===org.organizationId&&
      managerGrant.authorityId===org.issuerAuthorityId&&
      managerGrant.rightClass==='ADMINISTRATION'&&
      managerGrant.actions.includes('grant.issue')&&
      managerGrant.resources.includes('authority:'+org.issuerAuthorityId),
      'T3_EMPLOYEE_MANAGER_GRANT_REQUIRED');
    check(Number.isSafeInteger(ttlSeconds)&&ttlSeconds>0&&
      ttlSeconds<=auth.maxTtlSeconds&&
      at+ttlSeconds*1000<=timestamp(issuerKey.expiresAt)&&
      at+ttlSeconds*1000<=timestamp(credential.expiresAt),
      'T3_EMPLOYEE_CREDENTIAL_OR_GRANT_EXPIRY');
    const required=[
      {rightClass:'ACTION',actions:['work.prepare'],purposes:['work'],
        resources:[workspaceId]},
      {rightClass:'DATA',actions:['package.export'],purposes:['handoff'],
        resources:audienceResource({organizationId:org.organizationId,workspaceId})}
    ];
    check(auth.resources.includes(workspaceId)&&
      required.every(entry=>entry.actions.every(action=>auth.actions.includes(action)&&
        state.policy.actionCatalog[action]===entry.rightClass)&&
        entry.purposes.every(purpose=>auth.purposes.includes(purpose))&&
        entry.resources.every(resource=>auth.resources.includes(resource))),
      'T3_EMPLOYEE_POLICY_CEILING_REQUIRES_TRUSTED_UPDATE');
    const existing=Object.values(state.grants).some(record=>{
      const g=record.payload;
      return g.holderId===employeePersonId&&
        g.authorityId===org.issuerAuthorityId&&
        g.resources.includes(workspaceId)&&
        g.evidenceRefs.some(ref=>ref.startsWith('employee-enrollment:'));
    });
    check(!existing,'T3_EMPLOYEE_ALREADY_ENROLLED_READBACK_REQUIRED');
    return {organization:org,auth,managerGrant,required};
  }
  function proofRequest(input,enrollmentId){
    const org=input.organization;
    return {
      id:'employee-proof:'+enrollmentId,
      actorId:input.employeePersonId,
      principalId:org.organizationId,
      roleId:'worker',grantId:'enrollment:'+enrollmentId,
      audience:'t3.employee.enrollment',
      resource:input.workspaceId,action:'work.prepare',
      purpose:'work',realmId:org.realmId,
      operationDigest:digest({schema:'IWXA_T3_EMPLOYEE_INTENT/1',
        input,enrollmentId})
    };
  }
  // Rebuild the EXACT same signed issuer enrollment from original persisted
  // grants after a cold restart. Never mint new IDs or a replacement grant.
  function reconstruct({saved,employeePersonId,enrollmentId,at,signEnrollment=true}){
    const organization=pinnedOrganization,workspaceId=trustedWorkspaceId;
    check(organization.organizationId&&employeePersonId&&enrollmentId,
      'T3_EMPLOYEE_RECOVERY_INPUT_REQUIRED');
    const rows=Object.values(saved.grants).filter(env=>{
      const g=env.payload;
      return g.principalId===organization.organizationId&&
        g.authorityId===organization.issuerAuthorityId&&
        g.holderId===employeePersonId&&
        (g.resources.includes(workspaceId)||g.resources.includes('workspace:'+workspaceId))&&
        g.evidenceRefs.includes('employee-enrollment:'+enrollmentId);
    });
    check(rows.length===2,'T3_EMPLOYEE_ORIGINAL_GRANT_PAIR_REQUIRED');
    const workRecord=rows.find(x=>x.payload.rightClass==='ACTION'&&
      x.payload.actions.length===1&&x.payload.actions[0]==='work.prepare');
    const exportRecord=rows.find(x=>x.payload.rightClass==='DATA'&&
      x.payload.actions.length===1&&x.payload.actions[0]==='package.export');
    check(workRecord&&exportRecord&&workRecord!==exportRecord,
      'T3_EMPLOYEE_ORIGINAL_GRANT_PAIR_INVALID');
    const work=workRecord.payload,exportGrant=exportRecord.payload;
    const fields=['issuedAt','notBefore','expiresAt','roleId','realmId',
      'environment','membershipEpoch','audience','principalId','holderId',
      'authorityId'];
    check(fields.every(k=>work[k]===exportGrant[k])&&
      work.roleId==='worker'&&work.resources.length===1&&
      work.resources[0]===workspaceId&&work.purposes.length===1&&
      work.purposes[0]==='work'&&
      exportGrant.purposes.length===1&&
      exportGrant.purposes[0]==='handoff'&&
      JSON.stringify(exportGrant.resources)===JSON.stringify(
        audienceResource({organizationId:organization.organizationId,workspaceId})),
      'T3_EMPLOYEE_RECOVERY_GRANT_SCOPE_CHANGED');
    check(workRecord.keyId===issuerSigner.keyId&&
      exportRecord.keyId===issuerSigner.keyId,
      'T3_EMPLOYEE_RECOVERY_ORIGINAL_SIGNER_REQUIRED');
    for(const env of rows){
      verifyRecord(env,saved.policy,at,'GRANT');
      verifiedChain(env.payload.id,saved,at);
    }
    const proofEvidence=(record,prefix)=>record.payload.evidenceRefs
      .filter(x=>x.startsWith(prefix));
    const keyRefs=proofEvidence(workRecord,'employee-credential:');
    const digestRefs=proofEvidence(workRecord,'employee-proof-sha256:');
    check(keyRefs.length===1&&digestRefs.length===1&&
      exportRecord.payload.evidenceRefs.includes(keyRefs[0])&&
      exportRecord.payload.evidenceRefs.includes(digestRefs[0]),
      'T3_EMPLOYEE_RECOVERY_PROOF_EVIDENCE_CHANGED');
    const credentialKeyId=keyRefs[0].slice('employee-credential:'.length);
    const proofDigest=digestRefs[0].slice('employee-proof-sha256:'.length);
    check(/^[a-f0-9]{64}$/.test(proofDigest)&&
      saved.policy.keys[credentialKeyId]?.subjectId===employeePersonId&&
      saved.policy.keys[credentialKeyId]?.status==='ACTIVE'&&
      saved.policy.keys[credentialKeyId]?.uses.includes('PROOF'),
      'T3_EMPLOYEE_RECOVERY_CREDENTIAL_UNTRUSTED');
    const status=validateStatusSnapshot(organization.issuerAuthorityId,saved,at);
    check(rows.every(x=>status.entries.some(entry=>
      entry.grantId===x.payload.id&&entry.state==='ACTIVE')&&
      !hasRecordedTombstone(saved,x.payload.id)),
      'T3_EMPLOYEE_RECOVERY_AUTHORITY_NOT_ACTIVE');
    const membershipId='member:'+enrollmentId;
    const credential=original('AdminIssuedCredential',{
      credentialId:'credential:'+credentialKeyId,
      organizationId:organization.organizationId,membershipId,
      issuerAuthorityId:organization.issuerAuthorityId,
      holderPersonId:employeePersonId,publicKeyRef:credentialKeyId,
      custody:'HOLDER_ORG_SCOPED',personalKeySource:false,
      notBefore:work.notBefore,expiresAt:work.expiresAt,status:'ACTIVE'
    });
    const membership=original('StaffMembership',{
      membershipId,organizationId:organization.organizationId,
      personId:employeePersonId,workspaceId,roleId:'worker',
      grantId:work.id,issuerAuthorityId:organization.issuerAuthorityId,
      membershipEpoch:organization.membershipEpoch,
      notBefore:work.notBefore,expiresAt:work.expiresAt,
      status:'ACTIVE',statusObservedAt:status.issuedAt,
      statusValidUntil:status.validUntil
    });
    const binding=original('OrganizationGrant',{
      organizationId:organization.organizationId,membershipId,
      grantId:work.id,authorityId:organization.issuerAuthorityId,
      realmId:organization.realmId,holderPersonId:employeePersonId,
      roleId:'worker',membershipEpoch:organization.membershipEpoch,
      resources:work.resources,actions:work.actions,purposes:work.purposes,
      notBefore:work.notBefore,expiresAt:work.expiresAt,
      signedEnvelopeDigest:digest(workRecord)
    });
    // Product inventory needs the original verified grant pair and proof
    // binding, not another enrollment signature or invitation.
    if(!signEnrollment)return Object.freeze({
      enrollmentId,organizationId:organization.organizationId,employeePersonId,
      workspaceId,credentialPublicKeyRef:credentialKeyId,
      grantIds:{work:work.id,export:exportGrant.id},statusSequence:status.sequence,
      originalSigned:true});
    const enrollment=signOrganizationEnrollment({
      schema:'IWXA_T3_ORGANIZATION_ENROLLMENT_CLAIMS/1',
      organizationId:organization.organizationId,
      realmId:organization.realmId,
      issuerAuthorityId:organization.issuerAuthorityId,
      personId:employeePersonId,workspaceId,membershipId,
      credentialId:credential.credentialId,credentialPublicKeyRef:credentialKeyId,
      grantId:work.id,signedGrantDigest:digest(workRecord),
      organizationDataRootId:organization.organizationDataRootId,
      membershipEpoch:organization.membershipEpoch,
      issuedAt:work.issuedAt,notBefore:work.notBefore,expiresAt:work.expiresAt
    },issuerSigner);
    verifyOrganizationEnrollment(enrollment,saved,organization,at);
    return Object.freeze({state:'SIGNED_EMPLOYEE_ENROLLED_NOT_DELIVERED',
      enrollmentId,organizationId:organization.organizationId,
      employeePersonId,workspaceId,credentialPublicKeyRef:credentialKeyId,
      grantIds:{work:work.id,export:exportGrant.id},
      statusSequence:status.sequence,membership,credential,binding,enrollment,
      exportGrant:exportRecord,workGrant:workRecord,
      originalSigned:true,invitationDelivered:false,automaticTransfer:false,
      productionActivation:false});
  }
  async function begin(input){
    check(!pending&&!operationAttempted,'T3_EMPLOYEE_PENDING_OR_OUTCOME_UNKNOWN');
    const at=now(),signed=await state();
    checkInput(input,at,signed);
    const enrollmentId=randomUUID(),challenge=randomUUID()+randomUUID();
    const intent=copy(input),request=proofRequest(intent,enrollmentId);
    pending={enrollmentId,input:intent,request,challenge,
      grantIds:{work:'grant:'+randomUUID(),export:'grant:'+randomUUID()},
      validUntil:at+60000,attempted:false};
    return Object.freeze({
      state:'AWAITING_EMPLOYEE_PROOF',enrollmentId,request:copy(request),
      challenge,validUntil:iso(pending.validUntil),credentialKeyId:intent.credentialKeyId,
      // No invitation or corporate membership exists at this stage.
      signed:false,member:false
    });
  }
  // This is exclusively a process-local UNSUBMITTED challenge. No Kernel
  // Object/Event, signed grant or STATUS exists until complete() dispatches.
  // Even a failed complete() may have committed before losing its ACK, so
  // cancellation MUST refuse after the first attempt without using readback
  // to guess whether the write happened.
  function cancelPending({enrollmentId,employeePersonId}={}){
    const p=pending;
    check(p&&!p.attempted&&!operationAttempted&&
      p.enrollmentId===enrollmentId&&
      p.input.employeePersonId===employeePersonId,
      'T3_EMPLOYEE_CANCEL_AFTER_DISPATCH_FORBIDDEN');
    pending=null;
    return Object.freeze({
      schema:'IWXA_T3_ORIGINAL_EMPLOYEE_CHALLENGE_CANCEL/1',
      state:'UNSUBMITTED_EMPLOYEE_CHALLENGE_CANCELLED',
      enrollmentId,employeePersonId,
      originalKernelWriteAttempted:false
    });
  }
  async function complete({enrollmentId,employeeProof}={}){
    const p=pending,at=now();
    check(p&&!p.attempted&&p.enrollmentId===enrollmentId&&
      at<p.validUntil,'T3_EMPLOYEE_ENROLLMENT_CHALLENGE_STALE');
    p.attempted=true;operationAttempted=true;
    // The operation may commit even if the later ACK is lost. No retry here.
    const before=await state(),{organization,managerGrant,required}=
      checkInput(p.input,at,before);
    const currentStatus=validateStatusSnapshot(organization.issuerAuthorityId,before,at);
    check(!hasRecordedTombstone(before,managerGrant.id)&&
      currentStatus.entries.some(x=>x.grantId===managerGrant.id&&x.state==='ACTIVE'),
      'T3_EMPLOYEE_MANAGER_REVOKED');
    check(employeeProof?.keyId===p.input.credentialKeyId,
      'T3_EMPLOYEE_PROOF_WRONG_CREDENTIAL');
    let key;
    try{key=verifyRecord(employeeProof,before.policy,at,'PROOF');}
    catch{refuse('T3_EMPLOYEE_ORIGINAL_PROOF_INVALID');}
    check(key.subjectId===p.input.employeePersonId&&
      employeeProof.payload.requestDigest===digest(p.request)&&
      employeeProof.payload.challenge===p.challenge&&
      timestamp(employeeProof.payload.issuedAt)<=at&&
      at<timestamp(employeeProof.payload.expiresAt)&&
      at-timestamp(employeeProof.payload.issuedAt)<
        before.policy.proofMaxAgeSeconds*1000,
      'T3_EMPLOYEE_PROOF_BINDING_OR_TIME_INVALID');
    const managerRequest={
      id:'enroll-manager:'+enrollmentId,actorId:p.input.managerPersonId,
      principalId:organization.organizationId,roleId:managerGrant.roleId,
      grantId:managerGrant.id,audience:managerGrant.audience,
      resource:'authority:'+organization.issuerAuthorityId,
      action:'grant.issue',purpose:'access-administration',
      realmId:before.policy.realmId,
      operationDigest:digest({enrollmentId,request:p.request,
        employeeProofDigest:digest(employeeProof)})
    };
    const managerChallenge=randomUUID()+randomUUID();
    const managerProof=await proveManager({request:copy(managerRequest),
      challenge:managerChallenge,asOf:iso(at),
      managerPersonId:p.input.managerPersonId,
      organizationId:organization.organizationId});
    const decision=evaluate(managerRequest,before,{now:iso(at),
      challenge:managerChallenge,proof:managerProof,
      timeAssurance:'LOCAL_BEST_EFFORT'});
    check(decision.allowed===true&&decision.outcome==='PERMITTED',
      'T3_EMPLOYEE_MANAGER_NOT_AUTHORIZED');
    const evidence={credentialKeyId:p.input.credentialKeyId,
      employeeProofDigest:digest(employeeProof)};
    const ttl=p.input.ttlSeconds,work=coreGrant(before,{
      id:p.grantIds.work,organization,employeePersonId:p.input.employeePersonId,
      roleId:'worker',ttlSeconds:ttl,enrollmentId,now:at,...evidence,...required[0]});
    const exportGrant=coreGrant(before,{
      id:p.grantIds.export,organization,employeePersonId:p.input.employeePersonId,
      roleId:'worker',ttlSeconds:ttl,enrollmentId,now:at,...evidence,...required[1]});
    const workSigned=signRecord(work,issuerSigner);
    const exportSigned=signRecord(exportGrant,issuerSigner);
    try{
      verifyRecord(workSigned,before.policy,at,'GRANT');
      verifyRecord(exportSigned,before.policy,at,'GRANT');
    }catch{refuse('T3_EMPLOYEE_ORIGINAL_ISSUER_SIGNATURE_INVALID');}
    const next=copy(before),authorityId=organization.issuerAuthorityId;
    next.grants[work.id]=workSigned;
    next.grants[exportGrant.id]=exportSigned;
    const previous=next.statuses[authorityId].payload;
    const sequence=previous.sequence+1;
    const issuedAt=iso(at);
    const expiry=Math.min(at+next.policy.offlineMaxAgeSeconds*1000,
      timestamp(next.policy.keys[issuerSigner.keyId].expiresAt));
    check(expiry>at,'T3_EMPLOYEE_STATUS_WINDOW_INVALID');
    const entries=[
      ...previous.entries,
      ...[work,exportGrant].map(g=>({grantId:g.id,state:'ACTIVE',
        effectiveAt:issuedAt,evidenceRef:'employee-enrollment:'+enrollmentId}))
    ].sort((a,b)=>a.grantId.localeCompare(b.grantId));
    next.statuses[authorityId]=signRecord({...previous,
      id:'status:'+randomUUID(),sequence,issuedAt,validUntil:iso(expiry),
      entries},issuerSigner);
    next.statusFloor[authorityId]=sequence;
    // The original Kernel owns the one authoritative Object+Event commit.
    // Lost ACK => original readback, NEVER an alternative Store or new grants.
    const saved=await registry.commitSignedState(next);
    const readback=await state();
    check(readback.statusFloor[authorityId]===sequence&&
      digest(readback.grants[work.id])===digest(workSigned)&&
      digest(readback.grants[exportGrant.id])===digest(exportSigned),
      'T3_EMPLOYEE_ORIGINAL_COMMIT_READBACK_HOLD');
    const finalized=reconstruct({saved:readback,employeePersonId:p.input.employeePersonId,
      enrollmentId,at});
    check(finalized.statusSequence===sequence&&
      finalized.grantIds.work===work.id&&finalized.grantIds.export===exportGrant.id,
      'T3_EMPLOYEE_ORIGINAL_READBACK_BINDING_CHANGED');
    pending=null;
    operationAttempted=false;
    return Object.freeze({...finalized,kernelReceipt:saved});
  }
  async function readEnrollment({organizationId,employeePersonId,enrollmentId}={}){
    id(organizationId);id(employeePersonId);id(enrollmentId);
    check(organizationId===pinnedOrganization.organizationId,
      'T3_EMPLOYEE_TRUSTED_ORGANIZATION_CONTEXT_CHANGED');
    const at=now(),saved=await state();
    const rows=Object.values(saved.grants).filter(env=>
      env.payload.principalId===organizationId&&
      env.payload.authorityId===pinnedOrganization.issuerAuthorityId&&
      env.payload.holderId===employeePersonId&&
      (env.payload.resources.includes(trustedWorkspaceId)||
       env.payload.resources.includes('workspace:'+trustedWorkspaceId))&&
      env.payload.evidenceRefs.includes('employee-enrollment:'+enrollmentId));
    check(rows.length===2,'T3_EMPLOYEE_ENROLLMENT_READBACK_NOT_FOUND');
    let authorityState='ORIGINAL_GRANTS_ACTIVE';
    for(const env of rows){
      const g=env.payload;
      try {
        verifyRecord(env,saved.policy,at,'GRANT');
        if(hasRecordedTombstone(saved,g.id)||
           timestamp(g.expiresAt)<=at||timestamp(g.notBefore)>at){
          authorityState='ORIGINAL_GRANTS_REVOKED_OR_EXPIRED';continue;
        }
        verifiedChain(g.id,saved,at);
        const status=validateStatusSnapshot(g.authorityId,saved,at);
        const row=status.entries.find(x=>x.grantId===g.id);
        if(!row||row.state!=='ACTIVE')
          authorityState='ORIGINAL_GRANTS_REVOKED_OR_EXPIRED';
      }catch{
        authorityState='ORIGINAL_STATUS_UNKNOWN_HOLD';
      }
    }
    // Once original Kernel readback establishes a non-replayed outcome, a
    // different employee can be admitted. The same employee cannot be reissued.
    if(pending?.enrollmentId===enrollmentId){
      pending=null;operationAttempted=false;
    }
    const base={state:authorityState,enrollmentId,organizationId,
      employeePersonId,grants:rows.map(x=>x.payload.id).sort(),
      originalReadback:true,safeToReissue:false,invitationDelivered:false};
    if(authorityState!=='ORIGINAL_GRANTS_ACTIVE')return Object.freeze(base);
    const restored=reconstruct({saved,employeePersonId,enrollmentId,at});
    return Object.freeze({...base,originalSigned:true,
      originalEnrollment:restored.enrollment,
      membership:restored.membership,credential:restored.credential,
      binding:restored.binding,workGrant:restored.workGrant,
      exportGrant:restored.exportGrant,
      statusSequence:restored.statusSequence});
  }

  // A manager needs a DIFFERENT signed DATA right before exporting a Task
  // to an independently enrolled colleague. Worker ACTION/DATA grants alone
  // never authorize the manager to export to that recipient.
  // The structured Task profile signs only metadata, not material or Result
  // contents. Its DATA grant is separate from the existing v1 grant, and the
  // original signed authority ceiling must explicitly include workflowInput.
  const checkTaskProfile=version=>check(version==='1'||version==='2',
    'T3_EMPLOYEE_TASK_GRANT_PROFILE_INVALID');
  const taskRecipientResources=(org,personId,version)=>[
    'workspace:'+trustedWorkspaceId,
    'subject:'+org.organizationId,
    'recipient:'+personId,'field:task',
    ...(version==='2'?['field:workflowInput']:[]),'operation:UPSERT'
  ];
  const relatedTaskGrants=(saved,{enrollmentId,employeePersonId,
    managerPersonId,taskProfileVersion})=>Object.values(saved.grants).filter(env=>
    env?.payload?.holderId===managerPersonId&&
    env.payload.evidenceRefs?.includes('employee-enrollment:'+enrollmentId)&&
    env.payload.evidenceRefs?.includes('task-recipient:'+employeePersonId)&&
    (taskProfileVersion==='2'?
      env.payload.evidenceRefs.includes('task-profile:2'):
      !env.payload.evidenceRefs.includes('task-profile:2')));
  async function readTaskGrant({organizationId,employeePersonId,enrollmentId,
    managerPersonId,taskProfileVersion='1'}={}){
    checkTaskProfile(taskProfileVersion);
    id(organizationId);id(employeePersonId);id(enrollmentId);id(managerPersonId);
    check(organizationId===pinnedOrganization.organizationId&&
      employeePersonId!==managerPersonId,
      'T3_EMPLOYEE_TASK_GRANT_TRUSTED_SCOPE_REQUIRED');
    const at=now(),saved=await state();
    // Verifies both original employee grants, their STATUS and the signed
    // enrollment. A revoked worker must not retain newly issued Task rights.
    reconstruct({saved,employeePersonId,enrollmentId,at});
    const rows=relatedTaskGrants(saved,{enrollmentId,employeePersonId,
      managerPersonId,taskProfileVersion});
    check(rows.length<=1,'T3_EMPLOYEE_TASK_GRANT_CONFLICT');
    const base={schema:'IWXA_T3_ORIGINAL_EMPLOYEE_TASK_DATA_READBACK/1',
      organizationId,workspaceId:trustedWorkspaceId,
      employeePersonId,recipientId:employeePersonId,enrollmentId,
      managerPersonId,...(taskProfileVersion==='2'?{taskProfileVersion}:{}),
      originalReadback:true,safeToReissue:false};
    if(!rows.length)return Object.freeze({...base,
      state:'ORIGINAL_MANAGER_TASK_DATA_NOT_FOUND'});
    const env=rows[0],g=env.payload;
    const exact=taskRecipientResources(pinnedOrganization,employeePersonId,taskProfileVersion);
    const markers=g.evidenceRefs.filter(x=>x.startsWith('task-profile:'));
    check(taskProfileVersion==='2'?markers.length===1&&markers[0]==='task-profile:2':
      markers.length===0,'T3_EMPLOYEE_TASK_GRANT_SIGNED_SCOPE_CHANGED');
    check(g.principalId===organizationId&&
      g.authorityId===pinnedOrganization.issuerAuthorityId&&
      g.roleId==='assigner'&&g.rightClass==='DATA'&&
      g.actions.length===1&&g.actions[0]==='package.export'&&
      g.purposes.length===1&&g.purposes[0]==='assignment'&&
      JSON.stringify(g.resources)===JSON.stringify(exact)&&
      env.keyId===issuerSigner.keyId,
      'T3_EMPLOYEE_TASK_GRANT_SIGNED_SCOPE_CHANGED');
    try{
      verifyRecord(env,saved.policy,at,'GRANT');
      verifiedChain(g.id,saved,at);
      const status=validateStatusSnapshot(g.authorityId,saved,at);
      const active=status.entries.some(x=>x.grantId===g.id&&x.state==='ACTIVE');
      return Object.freeze({...base,grantId:g.id,grant:copy(env),
        statusSequence:status.sequence,
        state:active&&!hasRecordedTombstone(saved,g.id)
          ?'ORIGINAL_MANAGER_TASK_DATA_ACTIVE'
          :'ORIGINAL_MANAGER_TASK_DATA_REVOKED_OR_EXPIRED'});
    }catch{
      return Object.freeze({...base,grantId:g.id,
        state:'ORIGINAL_MANAGER_TASK_DATA_STATUS_UNKNOWN_HOLD'});
    }
  }
  let taskGrantAttempted=false,taskGrantInFlight=false;
  async function issueTaskGrant(input={}){
    check(!taskGrantAttempted,'T3_EMPLOYEE_TASK_GRANT_OUTCOME_UNKNOWN_READBACK');
    check(!taskGrantInFlight,'T3_EMPLOYEE_TASK_GRANT_IN_PROGRESS');
    taskGrantInFlight=true;
    try{return await issueTaskGrantOnce(input);}
    finally{taskGrantInFlight=false;}
  }
  async function issueTaskGrantOnce({organizationId,employeePersonId,enrollmentId,
    managerPersonId,managerGrantId,taskProfileVersion='1',assignerPersonId=null,assignerEnrollmentId=null,
    expectedRegistryDigest=null,confirmed=false}={}){
    checkTaskProfile(taskProfileVersion);
    id(organizationId);id(employeePersonId);id(enrollmentId);
    id(managerPersonId);id(managerGrantId);
    check(organizationId===pinnedOrganization.organizationId&&
      employeePersonId!==managerPersonId,
      'T3_EMPLOYEE_TASK_GRANT_TRUSTED_SCOPE_REQUIRED');
    const at=now(),saved=await state(),org=pinnedOrganization;
    const enrolled=reconstruct({saved,employeePersonId,enrollmentId,at});
    const delegated=assignerPersonId!==null||assignerEnrollmentId!==null;
    let assignment=null,holder=null;
    if(delegated){
      check(taskProfileVersion==='1','T3_EMPLOYEE_TASK_DELEGATED_PROFILE_UNSUPPORTED');
      id(assignerPersonId);id(assignerEnrollmentId);
      check(confirmed===true&&assignerPersonId!==managerPersonId&&
        assignerPersonId!==employeePersonId&&
        /^[a-f0-9]{64}$/.test(expectedRegistryDigest??'')&&digest(saved)===expectedRegistryDigest,
        'T3_EMPLOYEE_TASK_DELEGATED_INTENT_REQUIRED');
      holder=reconstruct({saved,employeePersonId:assignerPersonId,enrollmentId:assignerEnrollmentId,
        at,signEnrollment:false});
      const rights=managementGrantReadback({organizationId,employeePersonId:assignerPersonId,
        enrollmentId:assignerEnrollmentId,saved,at});
      check(rights.groupStates.issue==='SIGNED_ACTIVE',
        'T3_EMPLOYEE_TASK_DELEGATED_ASSIGNMENT_REQUIRED');
      assignment=saved.grants[rights.attachments['management-task-assign'].grantId].payload;
      const validHolderKey=(key,person)=>key?.subjectId===person&&key.status==='ACTIVE'&&
        key.uses.includes('PROOF')&&!key.uses.some(use=>['GRANT','STATUS','LICENSE','LICENSE_STATUS'].includes(use))&&
        timestamp(key.notBefore)<=at&&at<timestamp(key.expiresAt);
      check(validHolderKey(saved.policy.keys[holder.credentialPublicKeyRef],assignerPersonId)&&
        validHolderKey(saved.policy.keys[enrolled.credentialPublicKeyRef],employeePersonId),
        'T3_EMPLOYEE_TASK_DELEGATED_HOLDER_KEY_REQUIRED');
    }else check(expectedRegistryDigest===null,'T3_EMPLOYEE_TASK_DELEGATED_INTENT_REQUIRED');
    const recipientOfRight=delegated?assignerPersonId:managerPersonId;
    const previous=relatedTaskGrants(saved,{enrollmentId,employeePersonId,
      managerPersonId:recipientOfRight,taskProfileVersion});
    check(previous.length===0,'T3_EMPLOYEE_TASK_GRANT_EXISTS_USE_READBACK');
    const authority=saved.policy.authorities[org.issuerAuthorityId];
    const resources=taskRecipientResources(org,employeePersonId,taskProfileVersion);
    check(authority&&authority.principalId===organizationId&&
      resources.every(x=>authority.resources.includes(x))&&
      authority.roles.includes('assigner')&&
      authority.rightClasses.includes('DATA')&&
      authority.actions.includes('package.export')&&
      authority.purposes.includes('assignment')&&
      saved.policy.actionCatalog['package.export']==='DATA',
      'T3_EMPLOYEE_TASK_GRANT_SIGNED_CEILING_REQUIRED');
    const manager=saved.grants[managerGrantId]?.payload;
    check(manager?.holderId===managerPersonId&&
      manager.principalId===organizationId&&
      manager.authorityId===org.issuerAuthorityId&&
      manager.rightClass==='ADMINISTRATION'&&
      manager.actions.includes('grant.issue')&&
      manager.resources.includes('authority:'+org.issuerAuthorityId),
      'T3_EMPLOYEE_TASK_MANAGER_GRANT_REQUIRED');
    const issuerKey=saved.policy.keys[issuerSigner.keyId];
    check(issuerKey?.status==='ACTIVE'&&
      timestamp(issuerKey.notBefore)<=at&&at<timestamp(issuerKey.expiresAt),
      'T3_EMPLOYEE_TASK_ISSUER_NOT_ACTIVE');
    const managerRequest={
      id:'employee-task-grant:'+randomUUID(),
      actorId:managerPersonId,principalId:organizationId,
      roleId:manager.roleId,grantId:managerGrantId,
      audience:manager.audience,
      resource:'authority:'+org.issuerAuthorityId,
      action:'grant.issue',purpose:'access-administration',
      realmId:org.realmId,
      operationDigest:digest({schema:'IWXA_T3_ORIGINAL_EMPLOYEE_TASK_DATA_INTENT/1',
        organizationId,employeePersonId,enrollmentId,managerPersonId,
        managerGrantId,workGrantId:enrolled.grantIds.work,
        ...(taskProfileVersion==='2'?{taskProfileVersion}:{}),resources,...(delegated?{assignerPersonId,assignerEnrollmentId,
          assignmentGrantId:assignment.id,assignerCredentialKeyId:holder.credentialPublicKeyRef,
          expectedRegistryDigest}:{})})
    };
    const challenge=randomUUID()+randomUUID();
    const managerProof=await proveManager({
      request:copy(managerRequest),challenge,asOf:iso(at),
      managerPersonId,organizationId
    });
    const decision=evaluate(managerRequest,saved,{now:iso(at),
      challenge,proof:managerProof,timeAssurance:'LOCAL_BEST_EFFORT'});
    check(decision.allowed===true&&decision.outcome==='PERMITTED',
      'T3_EMPLOYEE_TASK_MANAGER_NOT_AUTHORIZED');
    const ttlSeconds=Math.min(authority.maxTtlSeconds,86400,
      ...(delegated?[timestamp(assignment.expiresAt),timestamp(saved.grants[holder.grantIds.work].payload.expiresAt),
        timestamp(saved.policy.keys[holder.credentialPublicKeyRef].expiresAt),
        timestamp(saved.policy.keys[enrolled.credentialPublicKeyRef].expiresAt)]
        .map(until=>Math.floor((until-at)/1000)):[]),
      Math.floor((timestamp(enrolled.workGrant.payload.expiresAt)-at)/1000),
      Math.floor((timestamp(manager.expiresAt)-at)/1000),
      Math.floor((timestamp(issuerKey.expiresAt)-at)/1000));
    check(ttlSeconds>0,'T3_EMPLOYEE_TASK_GRANT_EXPIRY');
    const grantId='grant:'+randomUUID();
    const grant=coreGrant(saved,{id:grantId,organization:org,
      employeePersonId,holderId:recipientOfRight,roleId:'assigner',
      rightClass:'DATA',resources,actions:['package.export'],
      purposes:['assignment'],ttlSeconds,enrollmentId,now:at,
      credentialKeyId:enrolled.credentialPublicKeyRef,
      employeeProofDigest:'task-grant-manager-proof',
      evidenceRefs:['employee-enrollment:'+enrollmentId,
        'task-recipient:'+employeePersonId,
        ...(taskProfileVersion==='2'?['task-profile:2']:[]),
        'employee-credential:'+enrolled.credentialPublicKeyRef,
        'manager-approval:'+digest(decision),
        ...(delegated?['management-task-export:'+assignerEnrollmentId,
          'management-assignment-grant:'+assignment.id,
          'management-holder-credential:'+holder.credentialPublicKeyRef]:[])]});
    const signed=signRecord(grant,issuerSigner);
    try{verifyRecord(signed,saved.policy,at,'GRANT');}
    catch{refuse('T3_EMPLOYEE_TASK_GRANT_ISSUER_SIGNATURE_INVALID');}
    const next=copy(saved),authorityId=org.issuerAuthorityId;
    next.grants[grant.id]=signed;
    const prior=next.statuses[authorityId].payload;
    const sequence=prior.sequence+1;
    const validUntil=Math.min(at+saved.policy.offlineMaxAgeSeconds*1000,
      timestamp(issuerKey.expiresAt));
    check(validUntil>at,'T3_EMPLOYEE_TASK_STATUS_WINDOW_INVALID');
    next.statuses[authorityId]=signRecord({...prior,
      id:'status:'+randomUUID(),sequence,issuedAt:iso(at),
      validUntil:iso(validUntil),
      entries:[...prior.entries,{grantId:grant.id,state:'ACTIVE',
        effectiveAt:iso(at),evidenceRef:'employee-enrollment:'+enrollmentId}]
        .sort((a,b)=>a.grantId.localeCompare(b.grantId))
    },issuerSigner);
    next.statusFloor[authorityId]=sequence;
    // From this point a lost response can follow the original Kernel write.
    // NEVER automatically issue a replacement under another grant ID.
    if(delegated)check(digest(await state())===expectedRegistryDigest&&
      timestamp(decision.validUntil)>now(),'T3_EMPLOYEE_TASK_DELEGATED_INTENT_CHANGED');
    taskGrantAttempted=true;
    const kernelReceipt=await registry.commitSignedState(next,
      ...(delegated?[{expectedStateDigest:expectedRegistryDigest}]:[]));
    const readback=await readTaskGrant({
      organizationId,employeePersonId,enrollmentId,managerPersonId:recipientOfRight,taskProfileVersion});
    check(readback.state==='ORIGINAL_MANAGER_TASK_DATA_ACTIVE'&&
      readback.grantId===grantId&&readback.statusSequence===sequence,
      'T3_EMPLOYEE_TASK_GRANT_ORIGINAL_READBACK_UNKNOWN');
    // Another DIFFERENT employee can now be served by this same Host.
    // The same enrollment is still protected by original saved grant history.
    taskGrantAttempted=false;
    return Object.freeze({...readback,kernelReceipt,
      taskSigned:false,taskDelivered:false});
  }

  // The four baseline permissions and optional return-export permission
  // are existing original AccessRegistry grants. The
  // employee's work.prepare or package.export NEVER implies these T2 rights.
  // Use a distinct evidence marker: the original two-grant enrollment
  // reconstruction remains unchanged and survives cold compatibility.
  const workspaceRights=Object.freeze([
    {key:'readAccess',rightClass:'DATA',action:'workspace.read',
      purpose:'workspace.read'},
    {key:'writeAccess',rightClass:'ACTION',action:'object.write',
      purpose:'workspace.work'},
    {key:'createAccess',rightClass:'ACTION',action:'workspace.create',
      purpose:'workspace.onboarding'},
    {key:'importAccess',rightClass:'ACTION',action:'workspace.exchange.import',
      purpose:'workspace.exchange.import'},
  ]);
  const returnExportRight=Object.freeze({key:'exportAccess',rightClass:'DATA',
    action:'workspace.exchange.export',purpose:'workspace.exchange.export'});
  const workspaceMarker=enrollmentId=>'employee-workspace-rights:'+enrollmentId;
  const relatedWorkspaceGrants=(saved,enrollmentId,employeePersonId)=>
    Object.values(saved.grants).filter(env=>
      env?.payload?.holderId===employeePersonId&&
      env.payload.principalId===pinnedOrganization.organizationId&&
      env.payload.authorityId===pinnedOrganization.issuerAuthorityId&&
      env.payload.evidenceRefs?.includes(workspaceMarker(enrollmentId)));
  function workspaceAttachment({spec,env,saved,enrolled,status,at}){
    const g=env.payload,memberId='member:'+spec.key+':'+enrolled.enrollmentId;
    const org=pinnedOrganization,issuer=org.issuerAuthorityId;
    const membership=original('StaffMembership',{
      membershipId:memberId,organizationId:org.organizationId,
      personId:enrolled.employeePersonId,workspaceId:trustedWorkspaceId,
      roleId:g.roleId,grantId:g.id,issuerAuthorityId:issuer,
      membershipEpoch:org.membershipEpoch,notBefore:g.notBefore,
      expiresAt:g.expiresAt,status:'ACTIVE',statusObservedAt:status.issuedAt,
      statusValidUntil:status.validUntil,
    });
    const binding=original('OrganizationGrant',{
      organizationId:org.organizationId,membershipId:memberId,
      grantId:g.id,authorityId:issuer,realmId:org.realmId,
      holderPersonId:enrolled.employeePersonId,roleId:g.roleId,
      membershipEpoch:org.membershipEpoch,
      resources:g.resources,actions:g.actions,purposes:g.purposes,
      notBefore:g.notBefore,expiresAt:g.expiresAt,
      signedEnvelopeDigest:digest(env),
    });
    const credential=original('AdminIssuedCredential',{
      credentialId:'credential:'+spec.key+':'+enrolled.credentialPublicKeyRef,
      organizationId:org.organizationId,membershipId:memberId,
      issuerAuthorityId:issuer,holderPersonId:enrolled.employeePersonId,
      publicKeyRef:enrolled.credentialPublicKeyRef,custody:'HOLDER_ORG_SCOPED',
      personalKeySource:false,notBefore:g.notBefore,expiresAt:g.expiresAt,
      status:'ACTIVE',
    });
    const enrollment=signOrganizationEnrollment({
      schema:'IWXA_T3_ORGANIZATION_ENROLLMENT_CLAIMS/1',
      organizationId:org.organizationId,realmId:org.realmId,
      issuerAuthorityId:issuer,personId:enrolled.employeePersonId,
      workspaceId:trustedWorkspaceId,membershipId:memberId,
      credentialId:credential.credentialId,
      credentialPublicKeyRef:enrolled.credentialPublicKeyRef,
      grantId:g.id,signedGrantDigest:digest(env),
      organizationDataRootId:org.organizationDataRootId,
      membershipEpoch:org.membershipEpoch,issuedAt:g.issuedAt,
      notBefore:g.notBefore,expiresAt:g.expiresAt,
    },issuerSigner);
    verifyOrganizationEnrollment(enrollment,saved,org,at);
    return Object.freeze({grantId:g.id,membership,binding,
      credential,enrollment});
  }
  async function readWorkspaceGrantSet({organizationId,employeePersonId,
    enrollmentId}={}){
    id(organizationId);id(employeePersonId);id(enrollmentId);
    check(organizationId===pinnedOrganization.organizationId,
      'T3_EMPLOYEE_WORKSPACE_SCOPE_CHANGED');
    const at=now(),saved=await state();
    return workspaceGrantReadback({organizationId,employeePersonId,enrollmentId,saved,at});
  }
  function workspaceGrantReadback({organizationId,employeePersonId,enrollmentId,saved,at}){
    const enrolled=reconstruct({saved,employeePersonId,enrollmentId,at});
    const rows=relatedWorkspaceGrants(saved,enrollmentId,employeePersonId);
    const base={schema:'IWXA_T3_ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS/1',
      organizationId,employeePersonId,enrollmentId,
      workspaceId:trustedWorkspaceId,originalReadback:true,
      safeToReissue:false};
    if(rows.length===0)return Object.freeze({
      ...base,state:'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_NOT_FOUND',
      returnExportAvailable:false});
    // Old four-grant enrollments remain valid. A fifth row is accepted only
    // if it is the exact separately signed Workspace export DATA right.
    const hasReturnExport=rows.length===workspaceRights.length+1;
    check(rows.length===workspaceRights.length||hasReturnExport,
      'T3_EMPLOYEE_WORKSPACE_SIGNED_GRANT_SET_INCOMPLETE');
    const specs=hasReturnExport?[...workspaceRights,returnExportRight]:workspaceRights;
    const status=validateStatusSnapshot(pinnedOrganization.issuerAuthorityId,
      saved,at);
    const attachments={};
    const ids=new Set();
    for(const spec of specs){
      const match=rows.filter(row=>{
        const g=row.payload;
        return g.actions?.length===1&&g.actions[0]===spec.action;
      });
      check(match.length===1,
        'T3_EMPLOYEE_WORKSPACE_SIGNED_GRANT_SET_CHANGED');
      const env=match[0],g=env.payload;
      check(!ids.has(g.id)&&g.rightClass===spec.rightClass&&
        g.roleId==='worker'&&g.purposes.length===1&&
        g.purposes[0]===spec.purpose&&
        g.resources.length===1&&g.resources[0]===trustedWorkspaceId&&
        env.keyId===issuerSigner.keyId&&
        !g.evidenceRefs.includes('employee-enrollment:'+enrollmentId),
        'T3_EMPLOYEE_WORKSPACE_SIGNED_GRANT_SCOPE_CHANGED');
      ids.add(g.id);
      verifyRecord(env,saved.policy,at,'GRANT');
      verifiedChain(g.id,saved,at);
      check(status.entries.some(item=>item.grantId===g.id&&
        item.state==='ACTIVE')&&!hasRecordedTombstone(saved,g.id),
        'T3_EMPLOYEE_WORKSPACE_RIGHT_REVOKED_OR_UNKNOWN');
      attachments[spec.key]=workspaceAttachment({
        spec,env,saved,enrolled,status,at});
    }
    return Object.freeze({...base,state:'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE',
      statusSequence:status.sequence,grantIds:Object.freeze([...ids]),
      returnExportAvailable:hasReturnExport,
      attachments:Object.freeze(attachments)});
  }
  let workspaceRightsAttempted=false;
  async function issueWorkspaceGrantSet({organizationId,employeePersonId,
    enrollmentId,managerPersonId,managerGrantId,confirmed=false,returnExport=false}={}){
    check(confirmed===true,'T3_EMPLOYEE_WORKSPACE_EXPLICIT_APPROVAL_REQUIRED');
    check(typeof returnExport==='boolean','T3_EMPLOYEE_WORKSPACE_RETURN_EXPORT_OPTION_INVALID');
    check(!workspaceRightsAttempted,
      'T3_EMPLOYEE_WORKSPACE_OUTCOME_UNKNOWN_READBACK');
    id(organizationId);id(employeePersonId);id(enrollmentId);
    id(managerPersonId);id(managerGrantId);
    check(organizationId===pinnedOrganization.organizationId&&
      employeePersonId!==managerPersonId,
      'T3_EMPLOYEE_WORKSPACE_TRUSTED_SCOPE_REQUIRED');
    const at=now(),saved=await state(),org=pinnedOrganization;
    const enrolled=reconstruct({saved,employeePersonId,enrollmentId,at});
    const existing=relatedWorkspaceGrants(saved,enrollmentId,employeePersonId);
    let requested=returnExport?[...workspaceRights,returnExportRight]:workspaceRights;
    if(existing.length!==0){
      check(returnExport&&existing.length===workspaceRights.length,
        'T3_EMPLOYEE_WORKSPACE_RIGHTS_EXIST_USE_READBACK');
      // Upgrade an intact historical set from the same registry snapshot.
      // Never replace baseline rights or sign an implicit export right.
      const prior=workspaceGrantReadback({organizationId,employeePersonId,
        enrollmentId,saved,at});
      check(prior.state==='ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE'&&
        prior.returnExportAvailable===false,
        'T3_EMPLOYEE_WORKSPACE_RIGHTS_EXIST_USE_READBACK');
      requested=[returnExportRight];
    }
    const authority=saved.policy.authorities[org.issuerAuthorityId];
    check(authority?.principalId===organizationId&&
      authority.roles.includes('worker')&&
      authority.resources.includes(trustedWorkspaceId)&&
      requested.every(spec=>
        authority.rightClasses.includes(spec.rightClass)&&
        authority.actions.includes(spec.action)&&
        authority.purposes.includes(spec.purpose)&&
        saved.policy.actionCatalog[spec.action]===spec.rightClass),
      'T3_EMPLOYEE_WORKSPACE_RIGHTS_POLICY_CEILING_REQUIRED');
    const manager=saved.grants[managerGrantId]?.payload;
    check(manager?.holderId===managerPersonId&&
      manager.principalId===organizationId&&
      manager.authorityId===org.issuerAuthorityId&&
      manager.rightClass==='ADMINISTRATION'&&
      manager.actions.includes('grant.issue')&&
      manager.resources.includes('authority:'+org.issuerAuthorityId),
      'T3_EMPLOYEE_WORKSPACE_MANAGER_GRANT_REQUIRED');
    const issuerKey=saved.policy.keys[issuerSigner.keyId];
    check(issuerKey?.status==='ACTIVE'&&
      issuerKey.uses.includes('GRANT')&&issuerKey.uses.includes('STATUS')&&
      timestamp(issuerKey.notBefore)<=at&&at<timestamp(issuerKey.expiresAt),
      'T3_EMPLOYEE_WORKSPACE_ISSUER_NOT_ACTIVE');
    const request={
      id:'employee-workspace-grants:'+randomUUID(),
      actorId:managerPersonId,principalId:organizationId,
      roleId:manager.roleId,grantId:managerGrantId,
      audience:manager.audience,resource:'authority:'+org.issuerAuthorityId,
      action:'grant.issue',purpose:'access-administration',
      realmId:org.realmId,
      operationDigest:digest({schema:'IWXA_T3_ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_INTENT/1',
        organizationId,employeePersonId,enrollmentId,
        managerPersonId,managerGrantId,
        workGrantId:enrolled.grantIds.work,
        existingGrantIds:existing.map(row=>row.payload.id).sort(),
        rights:requested.map(x=>[x.action,x.purpose,x.rightClass])}),
    };
    const challenge=randomUUID()+randomUUID();
    const proof=await proveManager({request:copy(request),challenge,
      asOf:iso(at),managerPersonId,organizationId});
    const decision=evaluate(request,saved,{
      now:iso(at),challenge,proof,timeAssurance:'LOCAL_BEST_EFFORT'});
    check(decision.allowed===true&&decision.outcome==='PERMITTED',
      'T3_EMPLOYEE_WORKSPACE_MANAGER_NOT_AUTHORIZED');
    const ttlSeconds=Math.min(authority.maxTtlSeconds,86400,
      Math.floor((timestamp(enrolled.workGrant.payload.expiresAt)-at)/1000),
      Math.floor((timestamp(manager.expiresAt)-at)/1000),
      Math.floor((timestamp(issuerKey.expiresAt)-at)/1000));
    check(ttlSeconds>0,'T3_EMPLOYEE_WORKSPACE_GRANT_EXPIRY');
    const next=copy(saved),authorityId=org.issuerAuthorityId;
    const granted=[];
    for(const spec of requested){
      const grant=coreGrant(saved,{
        id:'grant:'+randomUUID(),organization:org,
        employeePersonId,roleId:'worker',
        rightClass:spec.rightClass,actions:[spec.action],
        purposes:[spec.purpose],resources:[trustedWorkspaceId],
        ttlSeconds,enrollmentId,now:at,
        credentialKeyId:enrolled.credentialPublicKeyRef,
        employeeProofDigest:'workspace-grants-manager-proof',
        evidenceRefs:[workspaceMarker(enrollmentId),
          'employee-credential:'+enrolled.credentialPublicKeyRef,
          'manager-approval:'+digest(decision)],
      });
      const signed=signRecord(grant,issuerSigner);
      verifyRecord(signed,saved.policy,at,'GRANT');
      next.grants[grant.id]=signed;
      granted.push(grant);
    }
    const prior=next.statuses[authorityId].payload,sequence=prior.sequence+1;
    const until=Math.min(at+saved.policy.offlineMaxAgeSeconds*1000,
      timestamp(issuerKey.expiresAt));
    check(until>at,'T3_EMPLOYEE_WORKSPACE_STATUS_WINDOW_INVALID');
    next.statuses[authorityId]=signRecord({...prior,
      id:'status:'+randomUUID(),sequence,
      issuedAt:iso(at),validUntil:iso(until),
      entries:[...prior.entries,...granted.map(g=>({
        grantId:g.id,state:'ACTIVE',effectiveAt:iso(at),
        evidenceRef:workspaceMarker(enrollmentId),
      }))].sort((a,b)=>a.grantId.localeCompare(b.grantId)),
    },issuerSigner);
    next.statusFloor[authorityId]=sequence;
    // The original signed-registry Kernel commit is the only write. If its
    // reply is lost, this process will refuse reissue until cold readback.
    workspaceRightsAttempted=true;
    const kernelReceipt=await registry.commitSignedState(next);
    const recovered=await readWorkspaceGrantSet({
      organizationId,employeePersonId,enrollmentId});
    check(recovered.state==='ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE'&&
      recovered.statusSequence===sequence&&
      recovered.returnExportAvailable===returnExport&&
      granted.every(g=>recovered.grantIds.includes(g.id)),
      'T3_EMPLOYEE_WORKSPACE_RIGHTS_ORIGINAL_READBACK_UNKNOWN');
    workspaceRightsAttempted=false;
    return Object.freeze({...recovered,kernelReceipt});
  }


  // Management rights are additional original grant/membership/credential
  // attachments for the SAME independently proved person. The base worker
  // enrollment and its two grants are not rewritten. These exact actions
  // have an existing T3 contract; organization-wide administration, seats,
  // staff admission and Atlas coordination need their own product ports.
  const managementSpecs=Object.freeze([
    {group:'observe',key:'management-workspace-read',roleId:'reviewer',rightClass:'DATA',
      actions:['workspace.read'],purpose:'workspace.read',resource:trustedWorkspaceId},
    {group:'observe',key:'management-activity-read',roleId:'reviewer',rightClass:'DATA',
      actions:['activity.read'],purpose:'activity.read',resource:trustedWorkspaceId},
    {group:'observeAssigned',key:'management-assigned-task-read',roleId:'reviewer',rightClass:'DATA',
      actions:['workspace.read'],purpose:'assignment',resource:trustedWorkspaceId},
    {group:'issue',key:'management-task-assign',roleId:'assigner',rightClass:'ACTION',
      actions:['task.assign'],purpose:'assignment',resource:trustedWorkspaceId},
    {group:'review',key:'management-review',roleId:'reviewer',rightClass:'ACCEPTANCE',
      actions:['package.accept','package.reject'],purpose:'package-reconciliation',
      resource:'workspace:'+trustedWorkspaceId},
    {group:'apply',key:'management-apply',roleId:'reviewer',rightClass:'ACTION',
      actions:['application.apply'],purpose:'application',resource:trustedWorkspaceId},
    {group:'provision',key:'management-provision',roleId:'reviewer',rightClass:'ACTION',
      actions:['workspace.create'],purpose:'workspace.onboarding',resource:trustedWorkspaceId},
    // Distinct from administrative receipt provisioning and ordinary worker
    // write rights. The independent holder can prepare the one business
    // Workspace and merge a complete package through the original Exchange.
    {group:'receive',key:'management-business-create',roleId:'reviewer',rightClass:'ACTION',
      actions:['workspace.create'],purpose:'workspace.onboarding',resource:trustedWorkspaceId},
    {group:'receive',key:'management-workspace-import',roleId:'reviewer',rightClass:'ACTION',
      actions:['workspace.exchange.import'],purpose:'workspace.exchange.import',resource:trustedWorkspaceId}
  ]);
  const managementGroups=Object.freeze(['observe','observeAssigned','issue','review','apply','provision','receive']);
  const managementMarker=enrollmentId=>'employee-management-rights:'+enrollmentId;
  const managementRows=(saved,enrollmentId,employeePersonId)=>Object.values(saved.grants).filter(env=>
    env?.payload?.holderId===employeePersonId&&
    env.payload.principalId===pinnedOrganization.organizationId&&
    env.payload.authorityId===pinnedOrganization.issuerAuthorityId&&
    env.payload.evidenceRefs?.includes(managementMarker(enrollmentId)));
  const managementSpecAvailable=(saved,spec)=>{
    const authority=saved.policy.authorities[pinnedOrganization.issuerAuthorityId];
    return !!(authority?.principalId===pinnedOrganization.organizationId&&
      authority.roles.includes(spec.roleId)&&authority.rightClasses.includes(spec.rightClass)&&
      authority.resources.includes(spec.resource)&&authority.purposes.includes(spec.purpose)&&
      spec.actions.every(action=>authority.actions.includes(action)&&
        saved.policy.actionCatalog[action]===spec.rightClass));
  };
  function managementGrantReadback({organizationId,employeePersonId,enrollmentId,saved,at}){
    const enrolled=reconstruct({saved,employeePersonId,enrollmentId,at,signEnrollment:false});
    const related=managementRows(saved,enrollmentId,employeePersonId);
    const status=validateStatusSnapshot(pinnedOrganization.issuerAuthorityId,saved,at);
    const attachments={},groupStates={},grantIds=[];
    // Unknown or conflicting records must never be interpreted as missing.
    check(related.every(env=>managementSpecs.some(spec=>
      env.payload.evidenceRefs.includes('management-right:'+spec.key))),
      'T3_EMPLOYEE_MANAGEMENT_UNKNOWN_GRANT_HOLD');
    for(const group of managementGroups){
      const specs=managementSpecs.filter(spec=>spec.group===group);
      const matches=specs.map(spec=>related.filter(env=>
        env.payload.evidenceRefs.includes('management-right:'+spec.key)));
      if(matches.every(rows=>rows.length===0)){
        groupStates[group]=specs.every(spec=>managementSpecAvailable(saved,spec))?'NOT_ISSUED':'POLICY_UNAVAILABLE';
        continue;
      }
      if(matches.some(rows=>rows.length!==1)){
        groupStates[group]='HOLD';continue;
      }
      const staged={};let active=true;
      try{
        for(let i=0;i<specs.length;i++){
          const spec=specs[i],env=matches[i][0],g=env.payload;
          check(g.roleId===spec.roleId&&g.rightClass===spec.rightClass&&
            g.remainingDepth===0&&g.parentGrantId===null&&g.renewalOf===null&&
            env.keyId===issuerSigner.keyId&&
            JSON.stringify(g.actions)===JSON.stringify(spec.actions)&&
            JSON.stringify(g.resources)===JSON.stringify([spec.resource])&&
            JSON.stringify(g.purposes)===JSON.stringify([spec.purpose])&&
            g.evidenceRefs.includes('employee-credential:'+enrolled.credentialPublicKeyRef)&&
            !g.evidenceRefs.includes('employee-enrollment:'+enrollmentId)&&
            !grantIds.includes(g.id)&&
            status.entries.some(row=>row.grantId===g.id&&row.state==='ACTIVE')&&
            !hasRecordedTombstone(saved,g.id),
            'T3_EMPLOYEE_MANAGEMENT_GRANT_HOLD');
          verifyRecord(env,saved.policy,at,'GRANT');
          verifiedChain(g.id,saved,at);
          staged[spec.key]=workspaceAttachment({spec,env,saved,enrolled,status,at});
        }
      }catch{active=false;}
      if(!active){groupStates[group]='HOLD';continue;}
      Object.assign(attachments,staged);
      grantIds.push(...Object.values(staged).map(row=>row.grantId));
      groupStates[group]='SIGNED_ACTIVE';
    }
    return Object.freeze({schema:'IWXA_T3_ORIGINAL_EMPLOYEE_MANAGEMENT_RIGHTS/1',
      organizationId,workspaceId:trustedWorkspaceId,employeePersonId,enrollmentId,
      registryDigest:digest(saved),statusSequence:status.sequence,
      groupStates:Object.freeze(groupStates),grantIds:Object.freeze(grantIds),
      attachments:Object.freeze(attachments),originalReadback:true,
      independentManagementSession:false,authorizationEstablished:false,
      invitationDelivered:false,safeToReissue:false,productionActivation:false});
  }
  async function readManagementGrantSet({organizationId,employeePersonId,enrollmentId}={}){
    id(organizationId);id(employeePersonId);id(enrollmentId);
    check(organizationId===pinnedOrganization.organizationId,'T3_EMPLOYEE_MANAGEMENT_SCOPE_CHANGED');
    const saved=await state();
    return managementGrantReadback({organizationId,employeePersonId,enrollmentId,saved,at:now()});
  }
  let managementRightsBusy=false,managementOutcomeUnknown=false;
  async function issueManagementGrantSet({organizationId,employeePersonId,enrollmentId,
    managerPersonId,managerGrantId,groups,ttlSeconds,expectedRegistryDigest,confirmed=false}={}){
    check(confirmed===true,'T3_EMPLOYEE_MANAGEMENT_EXPLICIT_APPROVAL_REQUIRED');
    check(!managementRightsBusy&&!managementOutcomeUnknown,'T3_EMPLOYEE_MANAGEMENT_OUTCOME_UNKNOWN_READBACK');
    id(organizationId);id(employeePersonId);id(enrollmentId);id(managerPersonId);id(managerGrantId);
    check(organizationId===pinnedOrganization.organizationId&&employeePersonId!==managerPersonId,
      'T3_EMPLOYEE_MANAGEMENT_SCOPE_CHANGED');
    check(Array.isArray(groups)&&groups.length>0&&groups.length<=managementGroups.length&&
      new Set(groups).size===groups.length&&groups.every(group=>managementGroups.includes(group)),
      'T3_EMPLOYEE_MANAGEMENT_GROUP_INVALID');
    check(Number.isSafeInteger(ttlSeconds)&&ttlSeconds>0&&/^[a-f0-9]{64}$/.test(expectedRegistryDigest??''),
      'T3_EMPLOYEE_MANAGEMENT_INTENT_INVALID');
    managementRightsBusy=true;
    try{
      const saved=await state(),at=now(),org=pinnedOrganization,authorityId=org.issuerAuthorityId;
      check(digest(saved)===expectedRegistryDigest,'T3_EMPLOYEE_MANAGEMENT_REGISTRY_CHANGED');
      const enrolled=reconstruct({saved,employeePersonId,enrollmentId,at,signEnrollment:false});
      const prior=managementGrantReadback({organizationId,employeePersonId,enrollmentId,saved,at});
      check(groups.every(group=>prior.groupStates[group]==='NOT_ISSUED'),
        'T3_EMPLOYEE_MANAGEMENT_EXISTING_OR_UNAVAILABLE_USE_READBACK');
      // Do not silently widen, replace or revoke the existing observation
      // grant set. A different scope requires an explicit rights transition.
      check(!(groups.includes('observe')&&groups.includes('observeAssigned'))&&
        (!groups.includes('observe')||prior.groupStates.observeAssigned==='NOT_ISSUED'||
          prior.groupStates.observeAssigned==='POLICY_UNAVAILABLE')&&
        (!groups.includes('observeAssigned')||prior.groupStates.observe==='NOT_ISSUED'||
          prior.groupStates.observe==='POLICY_UNAVAILABLE'),
        'T3_EMPLOYEE_MANAGEMENT_OBSERVATION_SCOPE_CONFLICT');
      const specs=managementSpecs.filter(spec=>groups.includes(spec.group));
      check(specs.every(spec=>managementSpecAvailable(saved,spec)),
        'T3_EMPLOYEE_MANAGEMENT_POLICY_CEILING_REQUIRED');
      const authority=saved.policy.authorities[authorityId],manager=saved.grants[managerGrantId]?.payload;
      check(manager?.holderId===managerPersonId&&manager.principalId===organizationId&&
        manager.authorityId===authorityId&&manager.rightClass==='ADMINISTRATION'&&
        manager.actions.includes('grant.issue')&&manager.resources.includes('authority:'+authorityId)&&
        manager.purposes.includes('access-administration'),
        'T3_EMPLOYEE_MANAGEMENT_MANAGER_GRANT_REQUIRED');
      const issuerKey=saved.policy.keys[issuerSigner.keyId],employeeKey=saved.policy.keys[enrolled.credentialPublicKeyRef];
      check(issuerKey?.status==='ACTIVE'&&issuerKey.uses.includes('GRANT')&&issuerKey.uses.includes('STATUS')&&
        timestamp(issuerKey.notBefore)<=at&&at<timestamp(issuerKey.expiresAt)&&
        employeeKey?.subjectId===employeePersonId&&employeeKey.status==='ACTIVE'&&
        employeeKey.uses.includes('PROOF')&&
        !employeeKey.uses.some(use=>['GRANT','STATUS','LICENSE','LICENSE_STATUS'].includes(use))&&
        !authority.issuerKeys.includes(enrolled.credentialPublicKeyRef)&&!authority.statusKeys.includes(enrolled.credentialPublicKeyRef)&&
        timestamp(employeeKey.notBefore)<=at&&at<timestamp(employeeKey.expiresAt),
        'T3_EMPLOYEE_MANAGEMENT_CREDENTIAL_SCOPE_INVALID');
      const maximum=Math.min(authority.maxTtlSeconds,
        Math.floor((timestamp(saved.grants[enrolled.grantIds.work].payload.expiresAt)-at)/1000),
        Math.floor((timestamp(manager.expiresAt)-at)/1000),
        Math.floor((timestamp(issuerKey.expiresAt)-at)/1000),
        Math.floor((timestamp(employeeKey.expiresAt)-at)/1000));
      check(ttlSeconds<=maximum,'T3_EMPLOYEE_MANAGEMENT_TTL_OUTSIDE_AUTHORITY');
      const request={id:'employee-management-rights:'+randomUUID(),actorId:managerPersonId,
        principalId:organizationId,roleId:manager.roleId,grantId:managerGrantId,
        audience:manager.audience,resource:'authority:'+authorityId,
        action:'grant.issue',purpose:'access-administration',realmId:org.realmId,
        operationDigest:digest({schema:'IWXA_T3_ORIGINAL_EMPLOYEE_MANAGEMENT_INTENT/1',
          organizationId,workspaceId:trustedWorkspaceId,employeePersonId,enrollmentId,
          managerPersonId,managerGrantId,expectedRegistryDigest,
          credentialKeyId:enrolled.credentialPublicKeyRef,ttlSeconds,
          rights:specs.map(spec=>({key:spec.key,roleId:spec.roleId,rightClass:spec.rightClass,
            actions:spec.actions,resource:spec.resource,purpose:spec.purpose}))})};
      const challenge=randomUUID()+randomUUID();
      const proof=await proveManager({request:copy(request),challenge,
        asOf:iso(at),managerPersonId,organizationId});
      const decision=evaluate(request,saved,{now:iso(at),challenge,proof,timeAssurance:'LOCAL_BEST_EFFORT'});
      check(decision.allowed===true&&decision.outcome==='PERMITTED'&&
        timestamp(decision.validUntil)>now(),'T3_EMPLOYEE_MANAGEMENT_MANAGER_NOT_AUTHORIZED');
      check(digest(await state())===expectedRegistryDigest,
        'T3_EMPLOYEE_MANAGEMENT_REGISTRY_CHANGED');
      const next=copy(saved),granted=[];
      for(const spec of specs){
        const grant=coreGrant(saved,{id:'grant:'+randomUUID(),organization:org,
          employeePersonId,roleId:spec.roleId,rightClass:spec.rightClass,
          resources:[spec.resource],actions:spec.actions,purposes:[spec.purpose],
          ttlSeconds,enrollmentId,now:at,credentialKeyId:enrolled.credentialPublicKeyRef,
          employeeProofDigest:'management-grants-manager-proof',
          evidenceRefs:[managementMarker(enrollmentId),'management-right:'+spec.key,
            'employee-credential:'+enrolled.credentialPublicKeyRef,'manager-approval:'+digest(decision)]});
        const envelope=signRecord(grant,issuerSigner);
        verifyRecord(envelope,saved.policy,at,'GRANT');
        next.grants[grant.id]=envelope;granted.push(grant);
      }
      const previous=next.statuses[authorityId].payload,sequence=previous.sequence+1;
      const until=Math.min(at+saved.policy.offlineMaxAgeSeconds*1000,timestamp(issuerKey.expiresAt));
      check(until>at,'T3_EMPLOYEE_MANAGEMENT_STATUS_WINDOW_INVALID');
      next.statuses[authorityId]=signRecord({...previous,id:'status:'+randomUUID(),sequence,
        issuedAt:iso(at),validUntil:iso(until),entries:[...previous.entries,...granted.map(g=>({
          grantId:g.id,state:'ACTIVE',effectiveAt:iso(at),evidenceRef:managementMarker(enrollmentId)
        }))].sort((a,b)=>a.grantId.localeCompare(b.grantId))},issuerSigner);
      next.statusFloor[authorityId]=sequence;
      // One original Kernel write, with exact CAS. Lost ACK blocks reissue;
      // original readback remains available and cold reopen is required.
      check(timestamp(decision.validUntil)>now(),
        'T3_EMPLOYEE_MANAGEMENT_MANAGER_NOT_AUTHORIZED');
      managementOutcomeUnknown=true;
      const kernelReceipt=await registry.commitSignedState(next,{expectedStateDigest:expectedRegistryDigest});
      const recovered=await readManagementGrantSet({organizationId,employeePersonId,enrollmentId});
      check(recovered.statusSequence===sequence&&groups.every(group=>recovered.groupStates[group]==='SIGNED_ACTIVE')&&
        granted.every(g=>recovered.grantIds.includes(g.id)),
        'T3_EMPLOYEE_MANAGEMENT_ORIGINAL_READBACK_UNKNOWN');
      managementOutcomeUnknown=false;
      return Object.freeze({...recovered,kernelReceipt});
    }finally{managementRightsBusy=false;}
  }

  // A director's explicit recipient-specific delegation uses the original
  // Task DATA grant owner. The bounded view never hands an issuer key,
  // registry snapshot or administrative privilege to the selected assignee.
  async function readDelegatedTaskGrant({organizationId,assignerPersonId,assignerEnrollmentId,
    employeePersonId,enrollmentId}={}){
    [organizationId,assignerPersonId,assignerEnrollmentId,employeePersonId,enrollmentId].forEach(id);
    check(organizationId===pinnedOrganization.organizationId&&assignerPersonId!==employeePersonId,
      'T3_EMPLOYEE_TASK_DELEGATED_SCOPE_REQUIRED');
    const saved=await state(),at=now();
    const holder=reconstruct({saved,employeePersonId:assignerPersonId,enrollmentId:assignerEnrollmentId,
      at,signEnrollment:false});
    const target=reconstruct({saved,employeePersonId,enrollmentId,at,signEnrollment:false});
    const rights=managementGrantReadback({organizationId,employeePersonId:assignerPersonId,
      enrollmentId:assignerEnrollmentId,saved,at});
    const assignment=rights.attachments['management-task-assign']?.grantId??null;
    const resource=taskRecipientResources(pinnedOrganization,employeePersonId);
    const rows=relatedTaskGrants(saved,{enrollmentId,employeePersonId,managerPersonId:assignerPersonId});
    const authority=saved.policy.authorities[pinnedOrganization.issuerAuthorityId],
      status=validateStatusSnapshot(pinnedOrganization.issuerAuthorityId,saved,at);
    let recordState='HOLD',grantId=null,expiresAt=null;
    if(rows.length===0)recordState=assignment===null?'ASSIGNMENT_REQUIRED':
      resource.every(x=>authority.resources.includes(x))&&authority.roles.includes('assigner')&&
      authority.rightClasses.includes('DATA')&&authority.actions.includes('package.export')&&
      authority.purposes.includes('assignment')&&saved.policy.actionCatalog['package.export']==='DATA'
        ?'NOT_ISSUED':'POLICY_UNAVAILABLE';
    if(rows.length===1){
      const env=rows[0],g=env.payload;
      try{
        check(assignment!==null&&g.principalId===organizationId&&g.authorityId===pinnedOrganization.issuerAuthorityId&&
          g.holderId===assignerPersonId&&g.roleId==='assigner'&&g.rightClass==='DATA'&&
          g.remainingDepth===0&&g.parentGrantId===null&&g.renewalOf===null&&env.keyId===issuerSigner.keyId&&
          JSON.stringify(g.resources)===JSON.stringify(resource)&&JSON.stringify(g.actions)==='["package.export"]'&&
          JSON.stringify(g.purposes)==='["assignment"]'&&g.audience===saved.grants[assignment].payload.audience&&
          g.evidenceRefs.includes('management-task-export:'+assignerEnrollmentId)&&
          g.evidenceRefs.includes('management-assignment-grant:'+assignment)&&
          g.evidenceRefs.includes('management-holder-credential:'+holder.credentialPublicKeyRef)&&
          g.evidenceRefs.includes('employee-credential:'+target.credentialPublicKeyRef)&&
          timestamp(g.expiresAt)<=timestamp(saved.grants[assignment].payload.expiresAt)&&
          timestamp(g.expiresAt)<=timestamp(saved.grants[holder.grantIds.work].payload.expiresAt)&&
          timestamp(g.expiresAt)<=timestamp(saved.grants[target.grantIds.work].payload.expiresAt),
          'T3_EMPLOYEE_TASK_DELEGATED_GRANT_SCOPE_CHANGED');
        verifyRecord(env,saved.policy,at,'GRANT');verifiedChain(g.id,saved,at);
        check(status.entries.some(e=>e.grantId===g.id&&e.state==='ACTIVE')&&!hasRecordedTombstone(saved,g.id),
          'T3_EMPLOYEE_TASK_DELEGATED_GRANT_HOLD');
        recordState='SIGNED_ACTIVE';grantId=g.id;expiresAt=g.expiresAt;
      }catch{/* A retained or ambiguous right is not a missing grant. */}
    }
    return Object.freeze({schema:'IWXA_T3_DELEGATED_TASK_DATA_VIEW/1',
      organizationId,workspaceId:trustedWorkspaceId,assignerPersonId,assignerEnrollmentId,
      employeePersonId,enrollmentId,registryDigest:digest(saved),statusSequence:status.sequence,
      recordState,assignmentGrantId:assignment,grantId,expiresAt,
      originalReadback:true,taskSigned:false,taskDelivered:false});
  }


  // The original issuer can enable only the fixed disclosure field. The
  // signed admission is replayed from the original Kernel event journal.
  async function readCompanyDocumentPolicy(){
    const saved=await state(),authorityId=pinnedOrganization.issuerAuthorityId;
    return Object.freeze({organizationId:pinnedOrganization.organizationId,workspaceId:trustedWorkspaceId,
      enabled:companyDocumentPolicyReady(saved.policy,authorityId),registryDigest:digest(saved),
      statusSequence:validateStatusSnapshot(authorityId,saved,now()).sequence,
      originalReadback:true,grantIssued:false});
  }
  let documentPolicyBusy=false;
  async function enableCompanyDocumentPolicy(input={}){
    check(input&&Object.keys(input).sort().join()==='confirmed,expectedRegistryDigest,managerGrantId,managerPersonId'&&
      input.confirmed===true&&!documentPolicyBusy,'T3_EMPLOYEE_DOCUMENT_POLICY_CONFIRMATION_REQUIRED');
    documentPolicyBusy=true;
    try{
      const saved=await state(),at=now(),org=pinnedOrganization,authorityId=org.issuerAuthorityId;
      const {managerPersonId,managerGrantId,expectedRegistryDigest}=input;
      id(managerPersonId);id(managerGrantId);
      check(digest(saved)===expectedRegistryDigest&&saved.policy.environment==='PRODUCTION',
        'T3_EMPLOYEE_DOCUMENT_POLICY_REGISTRY_CHANGED');
      check(!companyDocumentPolicyReady(saved.policy,authorityId),
        'T3_EMPLOYEE_DOCUMENT_POLICY_EXISTS_USE_READBACK');
      const manager=saved.grants[managerGrantId]?.payload;
      check(manager?.holderId===managerPersonId&&manager.authorityId===authorityId&&
        manager.rightClass==='ADMINISTRATION'&&manager.actions.includes('grant.issue')&&
        manager.actions.includes('grant.revoke'),'T3_EMPLOYEE_DOCUMENT_POLICY_MANAGER_REQUIRED');
      const request={id:'document-policy:'+randomUUID(),actorId:managerPersonId,
        principalId:org.organizationId,roleId:manager.roleId,grantId:managerGrantId,
        audience:manager.audience,resource:'authority:'+authorityId,action:'grant.issue',
        purpose:'access-administration',realmId:org.realmId,
        operationDigest:digest({schema:ORIGINAL_COMPANY_DOCUMENT_POLICY,authorityId,
          organizationId:org.organizationId,oldPolicyDigest:digest(saved.policy)})};
      const challenge=randomUUID()+randomUUID();
      const proof=await proveManager({request:copy(request),challenge,asOf:iso(at),managerPersonId,
        organizationId:org.organizationId});
      const receipt=await registry.enableCompanyDocumentPolicy({authorityId,
        organizationId:org.organizationId,issuerSigner,managerRequest:request,
        managerChallenge:challenge,managerProof:proof,expectedStateDigest:expectedRegistryDigest,
        confirmed:true});
      const readback=await readCompanyDocumentPolicy();
      check(readback.enabled===true,'T3_EMPLOYEE_DOCUMENT_POLICY_READBACK_UNKNOWN');
      return Object.freeze({...readback,kernelReceipt:receipt});
    }finally{documentPolicyBusy=false;}
  }

  // The original private Task verifier is supplied by the trusted native
  // Host, never selected in UI. No callback, no issuance. Only the actual
  // signed .iwxa bytes are accepted as Task evidence, not draft text or a
  // caller-provided "verified" flag.
  const documentReadFields=['organizationId','employeePersonId','enrollmentId','assignerPersonId',
    'assignerEnrollmentId','taskId','taskRevisionId','taskPackageSha256','delegationGrantId'];
  const hex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const selectDocumentFields=input=>Object.fromEntries(documentReadFields.map(k=>[k,input[k]]));
  const exactDocumentFields=(input,extra=[])=>input&&typeof input==='object'&&!Array.isArray(input)&&
    Object.keys(input).sort().join()===[...documentReadFields,...extra].sort().join();
  async function documentContext(input,carrier,saved,at){
    const org=pinnedOrganization,authorityId=org.issuerAuthorityId;
    check(exactDocumentFields(input)&&input.organizationId===org.organizationId&&
      input.employeePersonId!==input.assignerPersonId&&saved.policy.environment==='PRODUCTION'&&
      typeof verifyOriginalCompanyDocumentTask==='function'&&carrier instanceof Uint8Array&&
      carrier.byteLength>0&&carrier.byteLength<=4*1024*1024&&
      hex64(input.taskRevisionId)&&hex64(input.taskPackageSha256)&&
      /^task:[A-Za-z0-9-]{1,100}$/.test(input.taskId??''),
      'T3_EMPLOYEE_DOCUMENT_TASK_EVIDENCE_REQUIRED');
    for(const k of ['organizationId','employeePersonId','enrollmentId','assignerPersonId',
      'assignerEnrollmentId','delegationGrantId'])id(input[k]);
    const archive=Buffer.from(carrier);
    check(createHash('sha256').update(archive).digest('hex')===input.taskPackageSha256,
      'T3_EMPLOYEE_DOCUMENT_TASK_PACKAGE_CHANGED');
    const worker=reconstruct({saved,employeePersonId:input.employeePersonId,enrollmentId:input.enrollmentId,at,signEnrollment:false});
    const holder=reconstruct({saved,employeePersonId:input.assignerPersonId,enrollmentId:input.assignerEnrollmentId,at,signEnrollment:false});
    const delegated=await readDelegatedTaskGrant({organizationId:input.organizationId,employeePersonId:input.employeePersonId,
      enrollmentId:input.enrollmentId,assignerPersonId:input.assignerPersonId,assignerEnrollmentId:input.assignerEnrollmentId});
    check(delegated.recordState==='SIGNED_ACTIVE'&&delegated.grantId===input.delegationGrantId&&
      delegated.registryDigest===digest(saved),'T3_EMPLOYEE_DOCUMENT_DELEGATION_REQUIRED');
    const rights=managementGrantReadback({organizationId:input.organizationId,employeePersonId:input.assignerPersonId,
      enrollmentId:input.assignerEnrollmentId,saved,at});
    check(rights.groupStates.issue==='SIGNED_ACTIVE'&&
      (rights.groupStates.observe==='SIGNED_ACTIVE'||rights.groupStates.observeAssigned==='SIGNED_ACTIVE'),
      'T3_EMPLOYEE_DOCUMENT_RECIPIENT_READ_REQUIRED');
    const scope={organizationId:input.organizationId,workspaceId:trustedWorkspaceId,
      executorId:input.employeePersonId,taskId:input.taskId,taskRevisionId:input.taskRevisionId,
      taskPackageSha256:input.taskPackageSha256};
    const expected={...scope,recipientId:input.assignerPersonId,delegationGrantId:input.delegationGrantId,
      employeeKeyId:worker.credentialPublicKeyRef,managerKeyId:holder.credentialPublicKeyRef};
    const inspected=await verifyOriginalCompanyDocumentTask({archive,state:copy(saved),
      expected:Object.freeze({...expected}),now:at});
    check(inspected?.signatureVerified===true&&Object.entries(expected).every(([k,v])=>inspected[k]===v)&&
      digest(await state())===digest(saved),'T3_EMPLOYEE_DOCUMENT_TASK_SIGNATURE_HOLD');
    const marker='company-document:'+digest([scope,input.assignerPersonId,input.delegationGrantId,
      worker.credentialPublicKeyRef,holder.credentialPublicKeyRef]);
    const resources=['workspace:'+trustedWorkspaceId,'subject:'+input.organizationId,
      'recipient:'+input.assignerPersonId,'field:document','operation:UPSERT'];
    const status=validateStatusSnapshot(authorityId,saved,at),authority=saved.policy.authorities[authorityId];
    const rows=Object.values(saved.grants).filter(env=>env.payload.evidenceRefs.includes(marker));
    check(rows.length<=1,'T3_EMPLOYEE_DOCUMENT_GRANT_CONFLICT');
    const maximumUntil=Math.min(timestamp(delegated.expiresAt),
      ...[worker,holder].flatMap(e=>[timestamp(saved.grants[e.grantIds.work].payload.expiresAt),
        timestamp(saved.policy.keys[e.credentialPublicKeyRef].expiresAt)]),
      ...['management-task-assign',rights.groupStates.observe==='SIGNED_ACTIVE'?
        'management-workspace-read':'management-assigned-task-read'].map(k=>
          timestamp(saved.grants[rights.attachments[k].grantId].payload.expiresAt)));
    return {scope,worker,holder,marker,resources,rows,status,authority,maximumUntil};
  }
  function documentGrantView(input,saved,at,ctx){
    const {rows,scope,resources,marker,status,authority,maximumUntil}=ctx;
    let recordState=resources.every(r=>authority.resources.includes(r))?'NOT_ISSUED':'POLICY_UNAVAILABLE';
    let grantId=null,expiresAt=null;
    if(rows.length){
      recordState='HOLD';
      const env=rows[0],g=env.payload;
      try{
        check(env.keyId===issuerSigner.keyId&&g.holderId===scope.executorId&&g.principalId===scope.organizationId&&
          g.authorityId===pinnedOrganization.issuerAuthorityId&&g.roleId==='worker'&&g.rightClass==='DATA'&&
          g.audience===authority.audiences[0]&&g.remainingDepth===0&&g.parentGrantId===null&&g.renewalOf===null&&
          JSON.stringify(g.actions)==='["package.export"]'&&JSON.stringify(g.resources)===JSON.stringify(resources)&&
          JSON.stringify(g.purposes)==='["handoff"]'&&g.evidenceRefs.length===2&&g.evidenceRefs.includes(marker)&&
          g.evidenceRefs.some(x=>/^manager-approval:[a-f0-9]{64}$/.test(x))&&
          timestamp(g.expiresAt)<=maximumUntil&&status.entries.some(e=>e.grantId===g.id&&e.state==='ACTIVE')&&
          !hasRecordedTombstone(saved,g.id),'T3_EMPLOYEE_DOCUMENT_GRANT_HOLD');
        verifyRecord(env,saved.policy,at,'GRANT');verifiedChain(g.id,saved,at);
        recordState='SIGNED_ACTIVE';grantId=g.id;expiresAt=g.expiresAt;
      }catch{/* Existing unusable grant is never reported as absent. */}
    }
    return Object.freeze({...scope,recipientId:input.assignerPersonId,delegationGrantId:input.delegationGrantId,
      registryDigest:digest(saved),statusSequence:status.sequence,recordState,grantId,expiresAt,
      maxTtlSeconds:Math.max(0,Math.min(authority.maxTtlSeconds,Math.floor((Math.min(maximumUntil,
        timestamp(saved.policy.keys[issuerSigner.keyId].expiresAt))-at)/1000))),
      originalReadback:true,safeToReissue:false,documentSigned:false,documentDelivered:false});
  }
  async function readCompanyDocumentGrant(input,carrier){
    check(exactDocumentFields(input),'T3_EMPLOYEE_DOCUMENT_TASK_EVIDENCE_REQUIRED');
    const request=copy(input),saved=await state(),at=now(),ctx=await documentContext(request,carrier,saved,at);
    return documentGrantView(request,saved,at,ctx);
  }
  let documentGrantBusy=false,documentGrantUnknown=false;
  async function issueCompanyDocumentGrant(input={},carrier){
    check(!documentGrantBusy&&!documentGrantUnknown,'T3_EMPLOYEE_DOCUMENT_GRANT_OUTCOME_UNKNOWN_READBACK');
    check(exactDocumentFields(input,['managerPersonId','managerGrantId','expectedRegistryDigest','ttlSeconds','confirmed'])&&
      input.confirmed===true&&hex64(input.expectedRegistryDigest)&&Number.isSafeInteger(input.ttlSeconds)&&input.ttlSeconds>0,
      'T3_EMPLOYEE_DOCUMENT_GRANT_INTENT_REQUIRED');
    input=copy(input);
    const archive=carrier instanceof Uint8Array&&carrier.byteLength<=4*1024*1024?Buffer.from(carrier):null;
    documentGrantBusy=true;
    try{
      const request=selectDocumentFields(input),saved=await state(),at=now(),org=pinnedOrganization;
      const authorityId=org.issuerAuthorityId;
      check(digest(saved)===input.expectedRegistryDigest,'T3_EMPLOYEE_DOCUMENT_GRANT_REGISTRY_CHANGED');
      const ctx=await documentContext(request,archive,saved,at);
      const prior=documentGrantView(request,saved,at,ctx);
      check(prior.recordState==='NOT_ISSUED','T3_EMPLOYEE_DOCUMENT_GRANT_EXISTING_OR_UNAVAILABLE_USE_READBACK');
      const manager=saved.grants[input.managerGrantId]?.payload,issuerKey=saved.policy.keys[issuerSigner.keyId];
      check(manager?.holderId===input.managerPersonId&&manager.holderId!==request.employeePersonId&&
        manager.authorityId===authorityId&&manager.principalId===org.organizationId&&
        manager.rightClass==='ADMINISTRATION'&&manager.actions.includes('grant.issue')&&
        manager.resources.includes('authority:'+authorityId)&&manager.purposes.includes('access-administration')&&
        issuerKey?.status==='ACTIVE'&&issuerKey.uses.includes('GRANT')&&issuerKey.uses.includes('STATUS')&&
        timestamp(issuerKey.notBefore)<=at&&at<timestamp(issuerKey.expiresAt),
        'T3_EMPLOYEE_DOCUMENT_GRANT_MANAGER_REQUIRED');
      const maximum=Math.min(ctx.authority.maxTtlSeconds,Math.floor((Math.min(ctx.maximumUntil,
        timestamp(manager.expiresAt),timestamp(issuerKey.expiresAt))-at)/1000));
      check(input.ttlSeconds<=maximum,'T3_EMPLOYEE_DOCUMENT_GRANT_TTL_OUTSIDE_AUTHORITY');
      const intent={id:'document-grant:'+randomUUID(),actorId:input.managerPersonId,
        principalId:org.organizationId,roleId:manager.roleId,grantId:input.managerGrantId,audience:manager.audience,
        resource:'authority:'+authorityId,action:'grant.issue',purpose:'access-administration',realmId:org.realmId,
        operationDigest:digest({schema:'IWXA_T3_COMPANY_DOCUMENT_GRANT_INTENT/1',selection:request,
          marker:ctx.marker,resources:ctx.resources,ttlSeconds:input.ttlSeconds,expectedRegistryDigest:input.expectedRegistryDigest})};
      const challenge=randomUUID()+randomUUID();
      const proof=await proveManager({request:copy(intent),challenge,asOf:iso(at),managerPersonId:input.managerPersonId,
        organizationId:org.organizationId});
      const decision=evaluate(intent,saved,{now:iso(at),challenge,proof,timeAssurance:'LOCAL_BEST_EFFORT'});
      check(decision.allowed===true&&decision.outcome==='PERMITTED'&&timestamp(decision.validUntil)>now()&&
        digest(await state())===input.expectedRegistryDigest,'T3_EMPLOYEE_DOCUMENT_GRANT_MANAGER_DENIED');
      const grant=coreGrant(saved,{id:'grant:'+randomUUID(),organization:org,employeePersonId:request.employeePersonId,
        roleId:'worker',rightClass:'DATA',resources:ctx.resources,actions:['package.export'],purposes:['handoff'],
        ttlSeconds:input.ttlSeconds,enrollmentId:request.enrollmentId,now:at,
        credentialKeyId:ctx.worker.credentialPublicKeyRef,employeeProofDigest:'document-grant-manager-proof',
        evidenceRefs:[ctx.marker,'manager-approval:'+digest(decision)]});
      const envelope=signRecord(grant,issuerSigner);verifyRecord(envelope,saved.policy,at,'GRANT');
      const next=copy(saved),previous=next.statuses[authorityId].payload,sequence=previous.sequence+1;
      next.grants[grant.id]=envelope;
      const validUntil=Math.min(at+saved.policy.offlineMaxAgeSeconds*1000,timestamp(issuerKey.expiresAt));
      check(validUntil>at&&timestamp(decision.validUntil)>now(),'T3_EMPLOYEE_DOCUMENT_GRANT_MANAGER_DENIED');
      next.statuses[authorityId]=signRecord({...previous,id:'status:'+randomUUID(),sequence,issuedAt:iso(at),
        validUntil:iso(validUntil),entries:[...previous.entries,{grantId:grant.id,state:'ACTIVE',
          effectiveAt:iso(at),evidenceRef:ctx.marker}].sort((a,b)=>a.grantId.localeCompare(b.grantId))},issuerSigner);
      next.statusFloor[authorityId]=sequence;
      documentGrantUnknown=true;
      const receipt=await registry.commitSignedState(next,{expectedStateDigest:input.expectedRegistryDigest});
      const observed=await readCompanyDocumentGrant(request,archive);
      check(observed.recordState==='SIGNED_ACTIVE'&&observed.grantId===grant.id&&observed.statusSequence===sequence,
        'T3_EMPLOYEE_DOCUMENT_GRANT_ORIGINAL_READBACK_UNKNOWN');
      documentGrantUnknown=false;
      return Object.freeze({...observed,kernelReceipt:receipt});
    }finally{documentGrantBusy=false;}
  }

  const corporateSeats=corporateSeatSource===null?null:createOriginalCorporateSeatOwner({
    registry,issuerSigner,proveManager,trustedOrganization:pinnedOrganization,clock,
    resolveEnrollment:reconstruct,readLicenseState:corporateSeatSource.read,
    installedTrust:corporateSeatSource.installedTrust});
  return Object.freeze({begin,complete,readEnrollment,cancelPending,
    issueTaskGrant,readTaskGrant,issueWorkspaceGrantSet,readWorkspaceGrantSet,
    issueManagementGrantSet,readManagementGrantSet,readDelegatedTaskGrant,
    readCompanyDocumentPolicy,enableCompanyDocumentPolicy,readCompanyDocumentGrant,issueCompanyDocumentGrant,...(corporateSeats?{
      viewCorporateSeats:corporateSeats.view,changeCorporateSeat:corporateSeats.change,
      enableCorporateSeatPolicy:corporateSeats.enablePolicy,
      readCorporateSeatCommand:corporateSeats.readCommand}: {})});
}
