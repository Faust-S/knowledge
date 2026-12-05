// Original Windows DPAPI issuer + two separately enrolled original employee
// identities, one delegated signed Task and cold Agent IPC readback.
// The actual original T2 runtime is supplied by the existing source witness.
// No browser automation, no synthetic permission, no license bypass.
// All native roots are disposable. Same Windows SID in this source test;
// NOT the installed three-SID, real model execution or ACCEPT/APPLY witness.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash,generateKeyPairSync,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createSignedAccessHostPort} from '../src/t3/signed-access-host-port.mjs';
import {createTrustedReconciliationKernelApply} from '../src/t3/reconciliation-kernel-apply.mjs';
import {createOriginalKernelRegistryStatePort,prepareOriginalEmployeeRegistryRefresh,
  originalEmployeeRegistryWorkspaceId} from '../src/t3/access/original-kernel-registry-state.mjs';
import {createOriginalEmployeeEnrollmentOwner} from '../src/t3/access/original-employee-enrollment.mjs';
import {createSubjectKernelBinding} from '../src/t3/subject-access-binding.mjs';
import {readOriginalCompanyWorkspace,readOriginalCompanyTaskRecords,readOriginalCompanyManagementTaskWorkspace,readOriginalCompanyTaskMaterialSelection,
  companyWorkRecordKeyParts,companyWorkEventPayload,projectCompanyManagementQueue}
  from '../src/t3/company-workspace-readback.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let lastPhase='INITIALIZE';
const phase=name=>{lastPhase=name;console.log('ADMIN06_NATIVE_ROLE_PHASE='+name);};
// Emit only bounded diagnostic codes and known source locations, never
// assertion actual/expected objects, invitation bytes, keys or raw stacks.
function reportFailure(error){
 const knownNames=['AccessError','AssertionError','Error','TypeError','ReferenceError','RangeError','SyntaxError','AggregateError','T3OriginalKernelRegistryError'];
 const kind=knownNames.includes(error?.name)?error.name:'UnknownError';
 const safeCode=/^(?:(?:ADMIN06|T3|INTEROP|CORP_SEAT|CORPORATE_CONSUMER|CORP|ERR)_[A-Z0-9_]{2,112}|PLAIN_DATA_REQUIRED|UNSAFE_PROPERTY|INPUT_TOO_DEEP|INVALID_STRING|INVALID_NUMBER|ARRAY_TOO_LARGE|OBJECT_TOO_LARGE|SPARSE_OR_ACCESSOR_ARRAY|ENOENT|EEXIST|EPERM|EACCES|EINVAL)$/;
 const code=[error?.code,error?.message].find(v=>typeof v==='string'&&safeCode.test(v))??'UNCLASSIFIED';
 console.log('ADMIN06_NATIVE_ROLE_FAILURE_PHASE='+lastPhase);
 console.log('ADMIN06_NATIVE_ROLE_FAILURE_KIND='+kind);
 console.log('ADMIN06_NATIVE_ROLE_FAILURE_CODE='+code);
 const allowed=/(?:^|[\\/])(admin06-native-signed-roles\.mjs|native-admin-d3\.mjs|organization-roles\.mjs|original-employee-enrollment\.mjs|original-kernel-registry-state\.mjs|runtime\.mjs|core\.mjs|iwxa-package\.mjs):(\d{1,6}):(\d{1,6})(?:\)|$)/;
 for(const line of String(error?.stack??'').split('\n').slice(1,12)){
   const match=line.trim().match(allowed);
   if(match)console.log('ADMIN06_NATIVE_ROLE_FAILURE_FRAME='+match[1]+':'+match[2]+':'+match[3]);
 }
}
const here=dirname(fileURLToPath(import.meta.url));
const core=resolve(here,'..');
const publicResult=(label,ok)=>{assert.ok(ok,label);console.log(label+'=PASS');};
const put=(path,value)=>{writeFileSync(path,JSON.stringify(value),{encoding:'utf8',flag:'wx'});return path;};
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const importAt=(base,path)=>import(pathToFileURL(join(base,path)).href);
const snapshot=owner=>owner.nativeState().view.snapshot;
function actionFor(owner,organizationId){
 return async(operation,input={},archivePath)=>{
   const s=snapshot(owner);
   const binding={organizationId,workspaceId:s.workspaceId,actorId:s.actorId,
     contextId:s.contextId,contextEpoch:s.contextEpoch};
   return (await owner.nativeAction({organizationId,operation,input,binding,
     ...(archivePath?{archivePath}:{})})).result;
 };
}
function childEnv(t3Root,agentRoot){
 const env={};
 for(const k of ['PATH','Path','SystemRoot','WINDIR','USERPROFILE','APPDATA','LOCALAPPDATA',
   'HOMEDRIVE','HOMEPATH','HOME','PSModulePath','ComSpec','ProgramData','PATHEXT',
   'TEMP','TMP','COMPUTERNAME','USERNAME','USERDOMAIN','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE']){
   if(process.env[k])env[k]=process.env[k];
 }
 return {...env,PYTHONPATH:agentRoot,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',
   PYTHONNOUSERSITE:'1',IWXA_T3_ORIGINAL_OWNER_DIR:t3Root,IWXA_T3_ONE_CORE_ROOT:core};
}
function child(command,args,env,workRoot){
 const result=spawnSync(command,args,{cwd:workRoot,env,encoding:'utf8',windowsHide:true,
   timeout:120000,maxBuffer:512*1024});
 if(result.status!==0){
   const workerPhase=(result.stdout??'').match(/^ADMIN06_NATIVE_ROLE_WORKER_FAILURE_PHASE ([A-Z0-9_]{3,100})\r?$/m);
   if(workerPhase)console.log('ADMIN06_NATIVE_ROLE_CHILD_PHASE='+workerPhase[1]);
   const code=(result.stdout??'').match(/^(?:G4_EMPLOYEE_BOOTSTRAP_FAILURE_CODE|ADMIN06_NATIVE_ROLE_WORKER_FAILURE)\s+([A-Z0-9_]{3,120})\r?$/m);
   if(code)console.log('ADMIN06_NATIVE_ROLE_CHILD_CODE='+code[1]);
   throw Error('ADMIN06_NATIVE_ROLE_CHILD_FAILED');
 }
 return JSON.parse(result.stdout.trim());
}
const ownerFactories={createSignedAccessHostPort,createTrustedReconciliationKernelApply,
 createOriginalKernelRegistryStatePort,createOriginalEmployeeEnrollmentOwner};

// Extended source witness: disposable Publisher signing authority using the
// original commercial contract and Windows Consumer. No installed Publisher
// claim, no synthetic Access decision, no model admission or seat bypass.
async function prepareOriginalSeatWitness({t3Root,workRoot,org,directorRoot}){
  const commercial=await import('../src/t3/access/corporate-product-license.mjs');
  const {keyObjectSigner}=await import('../src/t3/access/core.mjs');
  const {createCorporateProductDeliveryIwxa}=await importAt(t3Root,'access-control/product-license-person-iwxa.mjs');
  const {enrollWindowsCorporateProductConsumer,runWindowsCorporateProductConsumerOperation,
    openWindowsCorporateProductConsumerOperator}=await importAt(t3Root,'access-control/product-license-corporate-windows.mjs');
  const realm=JSON.parse(readFileSync(join(directorRoot,'identity.json'),'utf8')).realm;
  assert.ok(id(realm));
  const now=Date.now()-2000,day=86400000,iso=t=>new Date(t).toISOString();
  const authority='publisher:admin06:authority',licenseKey='publisher:admin06:license',
    statusKey='publisher:admin06:status';
  const issuer=generateKeyPairSync('ed25519'),status=generateKeyPairSync('ed25519');
  const key=(pair,use)=>({subjectId:'publisher:admin06',environment:'PRODUCTION',
    status:'ACTIVE',uses:[use],publicKey:pair.publicKey.export({format:'pem',type:'spki'}),
    notBefore:iso(now-day),expiresAt:iso(now+40*day)});
  const features=['WORKSPACE','PERSONAL_AGENT_CORPORATE'];
  const trust={policy:{environment:'PRODUCTION',realmId:realm,offlineMaxAgeSeconds:21600,
    keys:{[licenseKey]:key(issuer,'LICENSE'),[statusKey]:key(status,'LICENSE_STATUS')},
    authorities:{[authority]:{issuerKeys:[licenseKey],statusKeys:[statusKey]}}},
    corporateLicenseIssuers:{[authority]:{environment:'PRODUCTION',productId:'IWXA_ADMIN_CENTER',
      licenseKeyId:licenseKey,statusKeyId:statusKey,featureIds:features,
      maxAdminCenterSeats:1,maxEmployeeLimit:2,maxPersonalAgentSeats:1,maxTtlDays:35}}};
  const ownerState={...trust,trustOrigin:'HOST_PREINSTALLED_PUBLIC_POLICY'};
  const request={schema:commercial.CORPORATE_REQUEST_SCHEMA,kind:'CORPORATE_LICENSE_REQUEST',
    requestId:'request:admin06:seat',requestedAt:iso(now-1000),environment:'PRODUCTION',
    subject:{type:'ORGANIZATION',id:org},product:{id:'IWXA_ADMIN_CENTER',version:'0.5.0-dev.1'},
    tariff:{id:'TEAM',revision:2},featureIds:features,
    limits:{adminCenterSeats:1,employeeLimit:2,personalAgentSeats:1,quotas:[]},
    termDays:30,status:'UNSIGNED_REQUEST'};
  const payload=commercial.createCorporateLicenseCandidate({request,ownerState,issuerAuthorityId:authority,
    licenseId:'license:admin06:seat',lineageId:'lineage:admin06:seat',now});
  const license=commercial.signCorporateLicenseCandidate({payload,ownerState,
    signer:keyObjectSigner(licenseKey,issuer.privateKey),now});
  const statusEnvelope=commercial.signCorporateLicenseStatus({license,ownerState,
    signer:keyObjectSigner(statusKey,status.privateKey),sequence:1,state:'ACTIVE',
    validUntil:iso(now+3600000),now});
  // The original native Consumer admits only this canonical public filename.
  const trustPath=put(join(workRoot,'publisher-corporate-trust.json'),trust);
  const licensePath=join(workRoot,'publisher-corporate-license.iwxa');
  const archive=createCorporateProductDeliveryIwxa({license,statusEnvelope},
    {qualifiedCorporateContract:commercial,now}).archive;
  writeFileSync(licensePath,archive,{flag:'wx'});
  const fingerprint=sha(readFileSync(trustPath));
  const consumerArgs={root:join(workRoot,'director-license-consumer'),organizationId:org,
    qualifiedCorporateContract:commercial};
  phase('PUBLISHER_PUBLIC_TRUST_ENROLL');
  const enrolled=enrollWindowsCorporateProductConsumer({...consumerArgs,file:trustPath,expectedSha256:fingerprint});
  assert.equal(enrolled.operation,'CORPORATE_ENROLLED');
  assert.equal(enrolled.fingerprint,fingerprint);
  assert.equal(enrolled.publicOnly,true);
  assert.equal(enrolled.productionActivation,false);
  phase('PUBLISHER_SIGNED_LICENSE_RECEIVE');
  const intake=runWindowsCorporateProductConsumerOperation({...consumerArgs,action:'receive',file:licensePath,
    expectedSha256:sha(archive),expectedBytes:archive.length});
  assert.equal(intake.signatureVerified,true);
  assert.equal(intake.status,'ACTIVE');
  phase('PUBLISHER_CONSUMER_COLD_READ');
  const retained=runWindowsCorporateProductConsumerOperation({...consumerArgs,action:'read'});
  assert.equal(retained.view.revision,1);
  assert.equal(retained.view.organizationId,org);
  assert.equal(retained.productionActivation,false);
  const source={read(){
    const port=openWindowsCorporateProductConsumerOperator(consumerArgs);
    try{return port.readOriginalSeatLicenseState();}finally{port.close();}
  }};
  publicResult('ADMIN06_NATIVE_PUBLISHER_CONTRACT_CONSUMER',true);
  return {source,trustPath,fingerprint,licensePath};
}

export async function qualifyNativeSignedRoles({kernel,workRoot,qualifyCompanyKernel=null}){
 assert.equal(process.platform,'win32','ADMIN06_NATIVE_WINDOWS_REQUIRED');
 const t3Root=realpathSync(process.env.IWXA_NATIVE_ROLE_T3_ROOT);
 const agentRoot=realpathSync(process.env.IWXA_NATIVE_ROLE_AGENT_ROOT);
 const python=process.env.IWXA_NATIVE_ROLE_PYTHON??'python';
 const env=childEnv(t3Root,agentRoot);
 mkdirSync(workRoot,{recursive:true});workRoot=realpathSync(workRoot);
 const org='org:admin06-native-roles',ws='workspace:admin06-native-roles';
 const directorRoot=join(workRoot,'director'),managerRoot=join(workRoot,'manager'),workerRoot=join(workRoot,'worker');
 const {runNativeAdminD3,openInstalledOriginalAdminD3HostPort,openInstalledOriginalManagementHolderHostPort}
   =await importAt(t3Root,'interop/native-admin-d3.mjs');
 const {inspectReconciliationIwxa}=await importAt(t3Root,'reconciliation/contracts.mjs');
 const {originalWindowsEmployeeCandidate}=await importAt(t3Root,'interop/native-employee-d3.mjs');
 const departmentContext=process.env.IWXA_NATIVE_ROLE_DEPARTMENT_CONTEXT==='1';
 const documentAuthority=process.env.IWXA_NATIVE_ROLE_DOCUMENT_AUTHORITY==='1';
 const taskWorkspaceScope=process.env.IWXA_NATIVE_ROLE_TASK_WORKSPACE_SCOPE==='1';
 const assignedObservation=process.env.IWXA_NATIVE_ROLE_ASSIGNED_OBSERVATION==='1';
 assert.ok(!assignedObservation||taskWorkspaceScope,'ADMIN06_NATIVE_ASSIGNED_OBSERVATION_REQUIRES_SCOPE_WITNESS');
 const qualifySeat=process.env.IWXA_NATIVE_ROLE_CORPORATE_SEAT==='1';
 const realModel=process.env.IWXA_NATIVE_ROLE_REAL_MODEL==='1';
 const modelName=process.env.ADMIN06_NATIVE_REAL_MODEL_NAME??'qwen3:0.6b';
 assert.ok(!realModel||['qwen3:0.6b','qwen3:1.7b'].includes(modelName),'ADMIN06_NATIVE_REAL_MODEL_NAME_INVALID');
 const returnDecision=process.env.IWXA_NATIVE_ROLE_RETURN_DECISION==='1';
 const separateApply=process.env.IWXA_NATIVE_ROLE_SEPARATE_APPLY==='1';
 assert.ok(!separateApply||returnDecision,'ADMIN06_NATIVE_APPLY_REQUIRES_RETURNED_DECISION');
 assert.ok(!returnDecision||realModel,'ADMIN06_NATIVE_DECISION_REQUIRES_REAL_RESULT');
 assert.ok(!realModel||(qualifySeat&&qualifyCompanyKernel&&hash(process.env.ADMIN06_NATIVE_REAL_MODEL_DIGEST)), 'ADMIN06_NATIVE_REAL_MODEL_WITNESS_REQUIRED');
 let director=null,manager=null,seat=null,seatCommand=null,seatGrant=null,modelResult=null;
 try{
   phase('DIRECTOR_ENROLL');
   const enrollment=runNativeAdminD3(['d3-enroll',directorRoot,org,
     put(join(workRoot,'director-intent.json'),{organizationId:org,workspaceId:ws,
       organizationName:'Производственное предприятие М-241'})]);
   assert.equal(enrollment.view.status,'D3_OWNER_READY');
   assert.equal(enrollment.productionActivation,false);
   if(qualifySeat){
     phase('PUBLISHER_CORPORATE_CONSUMER');
     seat=await prepareOriginalSeatWitness({t3Root,workRoot,org,directorRoot});
   }
   await kernel.createWorkspace({workspace_id:ws,profile:'generic'});
   const openDirector=()=>openInstalledOriginalAdminD3HostPort({
     root:directorRoot,organizationId:org,kernel,...ownerFactories,
     ...(seat?{corporateSeatSource:seat.source}:{}),
     confirmHumanReview:async()=>false,confirmSeparateApply:async()=>false,
     isHostActive:()=>true,currentHostEpoch:()=>1});
   director=openDirector();
   let directorActor=snapshot(director).actorId;
   assert.ok(id(directorActor));
   let action=actionFor(director,org);
   phase('ORIGINAL_REGISTRY');
   const initial=await action('d3EmployeeRegistryReadback');
   assert.equal(initial.state,'ORIGINAL_KERNEL_REGISTRY_NOT_FOUND');
   const initialized=await action('d3EmployeeRegistryInitialize',{confirmed:true});
   assert.equal(initialized.state,'ORIGINAL_KERNEL_REGISTRY_CONFIRMED');
   assert.equal(initialized.originalKernel,true);
   const profile=(await action('d3EmployeeBootstrapProfile')).profile;
   const profilePath=put(join(workRoot,'public-bootstrap.json'),profile);
   const registryWs=originalEmployeeRegistryWorkspaceId({organizationId:org,
     authorityId:profile.authorityId,workspaceId:ws});
   assert.notEqual(registryWs,ws);
   assert.equal((await kernel.getObject(registryWs,'t3.access.signed-registry')).object.schema_id,
     'iwxa.t3.access.signed-registry');
   assert.equal(await kernel.getObject(ws,'t3.access.signed-registry'),null);
   publicResult('ADMIN06_NATIVE_DIRECTOR_ORIGINAL_REGISTRY',true);
   const bootstrapDriver=join(here,'g4-original-employee-bootstrap-driver.py');
   function employee(root,mode,extra={}){
     return child(python,[bootstrapDriver],{...env,G4_EMPLOYEE_BOOTSTRAP_MODE:mode,
       G4_EMPLOYEE_BOOTSTRAP_ROOT:root,G4_EMPLOYEE_PUBLIC_PROFILE_PATH:profilePath,...extra},workRoot);
   }
   async function enroll(root,label){
     phase(label+'_CANDIDATE');
     const candidate=employee(root,'CREATE').candidate;
     assert.notEqual(candidate.employeePersonId,directorActor);
     assert.deepEqual(originalWindowsEmployeeCandidate(root),candidate);
     const scope={employeePersonId:candidate.employeePersonId,credentialKeyId:candidate.credentialKeyId};
     const proof=(request,challenge,stage)=>employee(root,'COLD_PROOF',{
       G4_EMPLOYEE_PUBLIC_REQUEST_PATH:put(join(workRoot,label+'-'+stage+'.json'),request),
       G4_EMPLOYEE_ORIGINAL_CHALLENGE:challenge}).proof;
     phase(label+'_CREDENTIAL');
     const begin=await action('d3EmployeeCredentialBegin',{...scope,keyRecord:candidate.employeeProofKeyRecord});
     assert.equal(begin.state,'AWAITING_EMPLOYEE_CREDENTIAL_PROOF');
     const admitted=await action('d3EmployeeCredentialAdmit',{...scope,admissionId:begin.admissionId,
       employeeProof:proof(begin.employeeRequest,begin.employeeChallenge,'credential')});
     assert.equal(admitted.state,'ORIGINAL_PROOF_CREDENTIAL_ADMITTED');
     phase(label+'_MEMBERSHIP');
     const start=await action('d3EmployeeBegin',scope);
     assert.equal(start.state,'AWAITING_EMPLOYEE_PROOF');
     const enrolled=await action('d3EmployeeComplete',{...scope,enrollmentId:start.enrollmentId,
       employeeProof:proof(start.request,start.challenge,'membership')});
     assert.equal(enrolled.state,'SIGNED_EMPLOYEE_ENROLLED_NOT_DELIVERED');
     const binding={employeePersonId:scope.employeePersonId,enrollmentId:start.enrollmentId};
     const read=await action('d3EmployeeRead',binding);
     assert.equal(read.state,'ORIGINAL_GRANTS_ACTIVE');
     assert.equal(read.originalReadback,true);
     if(assignedObservation&&label==='MANAGER'){
       // A management-only holder must not obtain the worker's four
       // independent Workspace grants as a side effect of enrollment.
       const rights=await action('d3EmployeeWorkspaceGrantReadback',binding);
       assert.equal(rights.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_NOT_FOUND');
       assert.equal(rights.returnExportAvailable,false);
       assert.ok(!rights.attachments);
       publicResult('ADMIN06_NATIVE_MANAGER_NO_WORKER_WORKSPACE_RIGHTS',true);
     }else{
       const rights=await action('d3EmployeeWorkspaceGrantIssue',{...binding,confirmed:true});
       assert.equal(rights.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
       assert.equal(Object.keys(rights.attachments).length,4);
     }
     return {root,candidate,binding};
   }
   const lead=await enroll(managerRoot,'MANAGER'),staff=await enroll(workerRoot,'WORKER');
   assert.equal(new Set([directorActor,lead.candidate.employeePersonId,staff.candidate.employeePersonId]).size,3);
   assert.notEqual(lead.candidate.credentialKeyId,staff.candidate.credentialKeyId);
   assert.notEqual(lead.candidate.employeeProofKeyRecord.publicKey,staff.candidate.employeeProofKeyRecord.publicKey);
   publicResult('ADMIN06_NATIVE_TWO_INDEPENDENT_SIGNED_MEMBERSHIPS',true);
   if(realModel){
     // Return of a reviewed Result requires a fifth, independently signed
     // Workspace DATA grant. Enrollment and a commercial seat must not imply it.
     phase('DIRECTOR_WORKER_RESULT_RETURN_RIGHT');
     const prior=await action('d3EmployeeWorkspaceGrantReadback',staff.binding);
     assert.equal(prior.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
     assert.equal(prior.returnExportAvailable,false);
     assert.equal(Object.keys(prior.attachments).length,4);
     assert.equal(prior.attachments.exportAccess,undefined);
     const granted=await action('d3EmployeeWorkspaceGrantIssue',{
       ...staff.binding,confirmed:true,returnExport:true});
     assert.equal(granted.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_ACTIVE');
     assert.equal(granted.originalReadback,true);
     assert.equal(granted.returnExportAvailable,true);
     assert.equal(Object.keys(granted.attachments).length,5);
     const exp=granted.attachments.exportAccess;
     assert.ok(id(exp.grantId));
     assert.equal(exp.binding.holderPersonId,staff.binding.employeePersonId);
     assert.deepEqual(exp.binding.actions,['workspace.exchange.export']);
     assert.deepEqual(exp.binding.resources,[ws]);
     assert.deepEqual(exp.binding.purposes,['workspace.exchange.export']);
     for(const key of Object.keys(prior.attachments))
       assert.equal(granted.attachments[key].grantId,prior.attachments[key].grantId);
     const observed=await action('d3EmployeeWorkspaceGrantReadback',staff.binding);
     assert.equal(observed.returnExportAvailable,true);
     assert.equal(observed.attachments.exportAccess.grantId,exp.grantId);
     const managerBaseline=await action('d3EmployeeWorkspaceGrantReadback',lead.binding);
     assert.equal(managerBaseline.returnExportAvailable,false);
     assert.equal(managerBaseline.attachments?.exportAccess,undefined);
     if(assignedObservation)assert.equal(managerBaseline.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_NOT_FOUND');
     publicResult('ADMIN06_NATIVE_WORKER_RESULT_RETURN_RIGHT',true);
   }
   if(seat){
     phase('ORIGINAL_SEAT_POLICY');
     let view=await action('d3EmployeeSeatView');
     if(!view.seatPolicyReady){
       const enabled=await action('d3EmployeeSeatPolicyEnable',{confirmed:true,expectedRegistryDigest:view.registryDigest});
       assert.equal(enabled.originalReadback,true);
       view=enabled.view;
     }
     assert.equal(view.seatPolicyReady,true);
     assert.equal(view.availableSeats,1);
     assert.equal(view.reservedSeats,0);
     assert.equal(view.seatLimit,1);
     assert.equal(view.independentlyEnrolledEmployees,2);
     assert.ok(hash(view.licenseEvidenceDigest));
     phase('DIRECTOR_ALLOCATES_WORKER_SEAT');
     seatCommand={kind:'ASSIGN',commandId:'seat:admin06:worker',
       expectedRegistryDigest:view.registryDigest,expectedLicenseDigest:view.licenseEvidenceDigest,
       ...staff.binding,fromGrantId:null};
     const issued=await action('d3EmployeeSeatChange',{...seatCommand,confirmed:true});
     assert.equal(issued.outcome,'COMMITTED');
     assert.equal(issued.originalReadback,true);
     assert.ok(id(issued.grantId));
     seatGrant=issued.grantId;
     assert.equal(issued.view.reservedSeats,1);
     assert.equal(issued.view.availableSeats,0);
     assert.equal(issued.view.eligibleEmployees.find(e=>e.personId===staff.binding.employeePersonId)?.reserved,true);
     assert.equal(issued.view.eligibleEmployees.find(e=>e.personId===lead.binding.employeePersonId)?.reserved,false);
     publicResult('ADMIN06_NATIVE_WORKER_SEAT_ORIGINAL_REGISTRY',true);
   }
   phase('DIRECTOR_DELEGATION');
   const rights=await action('d3EmployeeManagementRightsReadback',lead.binding);
   const groups=[assignedObservation?'observeAssigned':'observe','issue','review',...(separateApply?['apply']:[])];
   assert.ok(groups.every(g=>rights.groupStates[g]==='NOT_ISSUED'));
   const issued=await action('d3EmployeeManagementRightsIssue',{...lead.binding,groups,
     ttlSeconds:Math.min(3600,rights.maxTtlSeconds),expectedRegistryDigest:rights.registryDigest,confirmed:true});
   assert.ok(groups.every(g=>issued.groupStates[g]==='SIGNED_ACTIVE'));
   assert.equal(issued.groupStates.apply,separateApply?'SIGNED_ACTIVE':'NOT_ISSUED');
   if(assignedObservation){
     assert.equal(issued.groupStates.observe,'NOT_ISSUED');
     assert.equal(issued.managementGrantIds.length,separateApply?4:3);
     await assert.rejects(action('d3EmployeeManagementRightsIssue',{...lead.binding,groups:['observe'],
       ttlSeconds:300,expectedRegistryDigest:issued.registryDigest,confirmed:true}));
     // A rejected administrative write requires cold reopening of the
     // original owner. Never continue with a stale native session.
     await director.close();director=null;
     director=openDirector();action=actionFor(director,org);
     const recoveredRegistry=await action('d3EmployeeRegistryReadback');
     assert.equal(recoveredRegistry.state,'ORIGINAL_KERNEL_REGISTRY_CONFIRMED');
     assert.equal(recoveredRegistry.originalReadback,true);
     const recovered=await action('d3EmployeeManagementRightsReadback',lead.binding);
     assert.equal(recovered.registryDigest,issued.registryDigest);
     assert.equal(recovered.groupStates.observe,'NOT_ISSUED');
     assert.equal(recovered.groupStates.observeAssigned,'SIGNED_ACTIVE');
     assert.deepEqual(recovered.managementGrantIds,issued.managementGrantIds);
     publicResult('ADMIN06_NATIVE_DIRECTOR_ASSIGNED_OBSERVATION_SIGNED',true);
   }
   const delegation={assignerPersonId:lead.binding.employeePersonId,
     assignerEnrollmentId:lead.binding.enrollmentId,...staff.binding};
   const before=await action('d3EmployeeDelegatedTaskGrantReadback',delegation);
   assert.equal(before.recordState,'NOT_ISSUED');
   const delegated=await action('d3EmployeeDelegatedTaskGrantIssue',{...delegation,
     expectedRegistryDigest:before.registryDigest,confirmed:true});
   assert.equal(delegated.recordState,'SIGNED_ACTIVE');
   assert.ok(id(delegated.grantId));
   publicResult('ADMIN06_NATIVE_DIRECTOR_DELEGATED_NAMED_WORKER',true);
   phase('FINAL_MANAGEMENT_RIGHTS_READBACK');
   const active=await action('d3EmployeeManagementRightsReadback',lead.binding);
   assert.ok(hash(active.registryDigest),'ADMIN06_NATIVE_ROLE_FINAL_REGISTRY_DIGEST_INVALID');
   assert.ok(groups.every(g=>active.groupStates[g]==='SIGNED_ACTIVE'),
     'ADMIN06_NATIVE_ROLE_FINAL_MANAGEMENT_RIGHTS_INACTIVE');
   assert.equal(active.groupStates.apply,separateApply?'SIGNED_ACTIVE':'NOT_ISSUED','ADMIN06_NATIVE_ROLE_APPLY_RIGHT_CHANGED');
   const leadInvite=join(workRoot,'manager.iwxa'),staffInvite=join(workRoot,'worker.iwxa');
   // Inspect only names of absent optional native event metadata.
   phase('ORIGINAL_REGISTRY_EVENT_METADATA');
   const eventRows=(await kernel.listEventsSince(registryWs)).filter(e=>
     e.event_type==='t3.access.signed_registry.persisted');
   assert.ok(eventRows.length>=8);
   for(const key of ['object_id','revision','causation_id','correlation_id','idempotency_key']){
     if(eventRows.some(e=>Object.hasOwn(e,key)&&e[key]===undefined))
       console.log('ADMIN06_NATIVE_ROLE_ABSENT_EVENT_FIELD='+key.toUpperCase());
   }
   phase('FINAL_MANAGER_INVITE_EXPORT');
   const departmentPlan={units:[{id:'department:production',name:'Производственный отдел',members:[
     {personId:staff.binding.employeePersonId,enrollmentId:staff.binding.enrollmentId,name:'Инженер'},
     {personId:'person:unconfirmed',enrollmentId:'enroll:unconfirmed',name:'Не подключён'}]}]};
   if(assignedObservation){
     const independent=await action('d3EmployeeWorkspaceGrantReadback',lead.binding);
     assert.equal(independent.state,'ORIGINAL_EMPLOYEE_WORKSPACE_RIGHTS_NOT_FOUND');
     assert.ok(!independent.attachments);
   }
   const invitation=await action('d3EmployeeExportInvite',{...lead.binding,includeManagementRights:true,
     expectedManagementRegistryDigest:active.registryDigest,
     ...(departmentContext?{managementDepartmentPlan:departmentPlan}:{})},leadInvite);
   const plainInvite=departmentContext?join(workRoot,'manager-plain.iwxa'):null;
   if(departmentContext){
     assert.ok(hash(invitation.managementDepartmentContextDigest),'ADMIN06_NATIVE_MANAGER_DEPARTMENT_SIGNATURE_RECEIPT_REQUIRED');
     const plain=await action('d3EmployeeExportInvite',{...lead.binding,includeManagementRights:true,
       expectedManagementRegistryDigest:active.registryDigest},plainInvite);
     assert.equal(plain.managementDepartmentContextDigest,undefined);
     assert.equal(plain.managementRegistryDigest,invitation.managementRegistryDigest);
     publicResult('ADMIN06_NATIVE_MANAGER_DEPARTMENT_INVITATION_EXPORTED',true);
   }
   phase('FINAL_MANAGER_INVITE_VERIFY');
   assert.equal(invitation.originalSigned,true,'ADMIN06_NATIVE_ROLE_MANAGER_INVITE_NOT_SIGNED');
   assert.equal(invitation.managementRightsIncluded,true,'ADMIN06_NATIVE_ROLE_MANAGER_INVITE_RIGHTS_MISSING');
   assert.equal(invitation.invitationDelivered,false,'ADMIN06_NATIVE_ROLE_MANAGER_INVITE_DELIVERY_UNEXPECTED');
   assert.equal(invitation.managementRegistryDigest,active.registryDigest,
     'ADMIN06_NATIVE_ROLE_MANAGER_INVITE_DIGEST_CHANGED');
   assert.ok(hash(invitation.packageSha256),'ADMIN06_NATIVE_ROLE_MANAGER_INVITE_HASH_INVALID');
   assert.equal(sha(readFileSync(leadInvite)),invitation.packageSha256,'ADMIN06_NATIVE_ROLE_MANAGER_INVITE_BYTES_CHANGED');
   publicResult('ADMIN06_NATIVE_MANAGER_INVITE_EXPORTED',true);
   phase('FINAL_WORKER_INVITE_EXPORT');
   const staffInvitation=await action('d3EmployeeExportInvite',staff.binding,staffInvite);
   phase('FINAL_WORKER_INVITE_VERIFY');
   assert.equal(staffInvitation.originalSigned,true,'ADMIN06_NATIVE_ROLE_WORKER_INVITE_NOT_SIGNED');
   assert.equal(staffInvitation.invitationDelivered,false,'ADMIN06_NATIVE_ROLE_WORKER_INVITE_DELIVERY_UNEXPECTED');
   assert.ok(hash(staffInvitation.packageSha256),'ADMIN06_NATIVE_ROLE_WORKER_INVITE_HASH_INVALID');
   assert.equal(sha(readFileSync(staffInvite)),staffInvitation.packageSha256,'ADMIN06_NATIVE_ROLE_WORKER_INVITE_BYTES_CHANGED');
   publicResult('ADMIN06_NATIVE_WORKER_INVITE_EXPORTED',true);
   phase('DIRECTOR_CLOSE_AFTER_INVITES');
   await director.close();director=null;

   phase('INDEPENDENT_MANAGER');
   const openManager=(invitationPath=null)=>openInstalledOriginalManagementHolderHostPort({
     root:lead.root,organizationId:org,currentHostEpoch:()=>1,isHostActive:()=>true,invitationPath,
     qualifiedOriginalRegistryRefresh:prepareOriginalEmployeeRegistryRefresh});
   manager=openManager(leadInvite);
   const holder=snapshot(manager).managementHolder;
   assert.equal(holder.personId,lead.binding.employeePersonId);
   assert.equal(holder.credentialKeyId,lead.candidate.credentialKeyId);
   assert.equal(holder.holderProofVerified,true);
   assert.ok(groups.every(g=>holder.groupStates[g]==='SIGNED_ACTIVE'));
   assert.equal(holder.groupStates.apply,separateApply?'SIGNED_ACTIVE':'NOT_RECEIVED');
   // Genuine original holder D1 read port on actual business Workspace.
   const objectReads=[];
   let scopedOnly=false;
   const observedKernel=taskWorkspaceScope?{...kernel,
     listObjects:(...args)=>{assert.equal(scopedOnly,false,'ADMIN06_NATIVE_SCOPED_ENUMERATION_FORBIDDEN');return kernel.listObjects(...args);},
     getObject:(w,o)=>{if(scopedOnly)objectReads.push(o);return kernel.getObject(w,o);}
   }:kernel;
   const attachManagerQueue=()=>manager.attachOriginalKernel({kernel:observedKernel,createSignedAccessHostPort,createSubjectKernelBinding,
     readOriginalCompanyWorkspace,readOriginalCompanyTaskRecords,readOriginalCompanyManagementTaskWorkspace,projectCompanyManagementQueue});
   attachManagerQueue();
   let managerAction=actionFor(manager,org);
   if(assignedObservation){
     phase('MANAGER_ASSIGNED_OBSERVATION_DENY_WIDE');
     const snapshotView=snapshot(manager);
     assert.equal(snapshotView.managementWorkspaceAvailable,false);
     assert.equal(snapshotView.managementBusinessReceiveAvailable,false);
     assert.equal(snapshotView.managementQueueAvailable,false);
     assert.equal(snapshotView.managementTaskScopedConnectAvailable,true);
     assert.equal(snapshotView.managementHolder.groupStates.observe,'NOT_RECEIVED');
     assert.equal(snapshotView.managementHolder.groupStates.observeAssigned,'SIGNED_ACTIVE');
     for(const input of [{},{readScope:'WORKSPACE'}]){
       const denied=await managerAction('d3ManagementQueueReadback',input);
       assert.equal(denied.status,'ACCESS_REQUIRED');
       assert.equal(denied.originalKernelReadback,false);
       assert.equal(Object.hasOwn(denied,'rows'),false);
     }
     // Observe the original native HTTP owner-selection callback; no
     // synthetic access grants are supplied and no generic route is opened.
     const dispatch=manager.mountOriginalControlHttp({
       createOriginalControlHttpHandler:config=>config.ownerFor,
       createSignedAccessHostPort,origin:'http://127.0.0.1:1420',
       token:'test-only',readToken:()=> 'test-only',subscribeInvalidation:()=>()=>{},
       uiOrigin:'http://127.0.0.1:1421',serviceId:'iwxa.admin-center.workspace',
       assetForPath:()=>null,originalKernelRelayFor:()=>null});
     for(const operation of ['getWorkspace','listObjects','getObject','listEventsSince','createWorkspace','importPreview'])
       assert.equal(await dispatch({scope:'kernel',operation}),null);
     assert.equal(await dispatch({scope:'activity',operation:'activity.read'}),null);
     publicResult('ADMIN06_NATIVE_MANAGER_ASSIGNED_OBSERVATION_DENIES_WIDE',true);
   }else{
     const queue=await managerAction('d3ManagementQueueReadback',{});
     assert.equal(queue.status,'CURRENT_LOCAL_READBACK');
     assert.equal(queue.originalKernelReadback,true);
     assert.equal(queue.signedReceiptVerified,false);
     assert.equal(queue.counts.tasks,0);
     publicResult('ADMIN06_NATIVE_MANAGER_SIGNED_ORIGINAL_QUEUE',true);
   }
   let emptyTaskScope=null,firstTaskScope=null,ownObjectId=null,foreignObjectId=null,otherRevisionObjectId=null;
   if(taskWorkspaceScope){
     phase('MANAGER_SCOPED_EMPTY_READBACK');
     assert.equal(snapshot(manager).managementTaskScopedQueueAvailable,true);
     scopedOnly=true;
     emptyTaskScope=await managerAction('d3ManagementQueueReadback',{readScope:'ASSIGNED_TASKS'});
     assert.equal(emptyTaskScope.status,'CURRENT_LOCAL_READBACK');
     assert.equal(emptyTaskScope.counts.tasks,0);assert.ok(hash(emptyTaskScope.taskScopeDigest));
     assert.ok(emptyTaskScope.managementAnalyses===undefined||emptyTaskScope.managementAnalyses.total===0&&emptyTaskScope.managementAnalyses.rows.length===0);
     await assert.rejects(managerAction('d3ManagementQueueReadback',{readScope:'ASSIGNED_TASKS',analysisOffset:0}));
     assert.deepEqual(objectReads,[]);
     publicResult('ADMIN06_NATIVE_MANAGER_ASSIGNED_ANALYSIS_PAGE_DENIED',true);
   }
   const targets=await managerAction('d3ManagementTaskTargets');
   assert.equal(targets.total,1);
   assert.equal(targets.rows[0].recipientId,staff.binding.employeePersonId);
   assert.equal(targets.rows[0].grantId,delegated.grantId);
   const target=targets.rows[0],taskId='task:admin06-'+randomUUID();
   const verifyDepartments=async(page)=>{
     const received=page.departmentContext;
     const {digest}=await importAt(t3Root,'access-control/core.mjs');
     assert.equal(received?.schema,'IWXA_T3_MANAGEMENT_DEPARTMENT_CONTEXT/1');
     assert.equal(received.organizationId,org);assert.equal(received.workspaceId,ws);
     assert.equal(received.personId,lead.binding.employeePersonId);
     assert.equal(received.enrollmentId,lead.binding.enrollmentId);
     assert.equal(received.assignmentGrantId,target.assignmentGrantId);
     assert.deepEqual(received.units,[{id:'department:production',name:'Производственный отдел',
       memberTotal:2,members:[{personId:staff.binding.employeePersonId,enrollmentId:staff.binding.enrollmentId,
         name:'Инженер',grantId:delegated.grantId}]}]);
     assert.equal(digest(received),invitation.managementDepartmentContextDigest);
   };
   if(departmentContext){
     phase('MANAGER_DEPARTMENT_READBACK');
     await verifyDepartments(targets);
     publicResult('ADMIN06_NATIVE_MANAGER_DEPARTMENT_SIGNED_READBACK',true);
   }else assert.equal(targets.departmentContext,undefined);
   const task=realModel?
     'Заказ М-241. Исходные данные смены: план 80 годных деталей; ОТК принял 58 деталей; 3 детали находятся на доработке и ещё не приняты; по складскому листу осталось 12 заготовок; срок обещанной поставки не подтверждён. Подготовь краткую записку руководителю на русском языке. Вначале отдельной строкой рассчитай остаток до плана: из 80 вычти 58 (учитывай только принятые ОТК детали, не прибавляй детали на доработке). Покажи числовое выражение и результат цифрами с единицей измерения. Затем отдельно укажи числом остаток заготовок и состояние подтверждения срока поставки. В конце предложи три конкретных действия для следующей смены. Не утверждай, что действия выполнены или материалы уже поступили. Включи вычисленный итог в поле summary результата, не ограничивайся повторением исходных данных.':
     'По заказу М-241 сверить 58 принятых деталей с планом 80. Подтвердить остаток 12 заготовок и срок поставки, подготовить записку руководителю. Не считать обещанную поставку фактом.';
   const intent={taskId,task,recipientId:target.recipientId,grantId:target.grantId,
     expectedRegistryDigest:targets.registryDigest,confirmed:true};
   phase('MANAGER_SIGN_TASK');
   const wrong={...intent,recipientId:directorActor};
   await assert.rejects(managerAction('d3ManagementTaskIssue',wrong));
   const signed=await managerAction('d3ManagementTaskIssue',intent);
   assert.equal(signed.status,'SIGNED_TASK_PERSISTED_NOT_DELIVERED');
   assert.equal(signed.actorId,lead.binding.employeePersonId);
   assert.equal(signed.recipientId,staff.binding.employeePersonId);
   assert.equal(signed.taskDelivered,false);
   assert.ok(hash(signed.packageSha256)&&hash(signed.taskRevisionId));
   const taskPath=join(workRoot,'delegated-task.iwxa');
   const exported=await managerAction('d3ManagementTaskExport',{taskId,recipientId:target.recipientId,
     packageSha256:signed.packageSha256,expectedRegistryDigest:targets.registryDigest,confirmed:true},taskPath);
   assert.equal(exported.status,'SIGNED_TASK_EXPORTED_NOT_DELIVERED');
   const bytes=readFileSync(taskPath);
   assert.equal(sha(bytes),signed.packageSha256);
   const carrier=inspectReconciliationIwxa(bytes,{trustedKeys:{
     [lead.candidate.credentialKeyId]:{publicKey:lead.candidate.employeeProofKeyRecord.publicKey,
       producerId:lead.binding.employeePersonId}}});
   assert.equal(carrier.signatureVerified,true);
   assert.equal(carrier.proofKeyId,lead.candidate.credentialKeyId);
   assert.equal(carrier.claims.scope.recipientId,staff.binding.employeePersonId);
   assert.equal(carrier.claims.source.actorId,lead.binding.employeePersonId);
   assert.equal(carrier.claims.changes[0].revisionId,signed.taskRevisionId);
   assert.equal(carrier.claims.changes[0].body.task,task);
   publicResult('ADMIN06_NATIVE_MANAGER_SIGNED_DELEGATED_TASK',true);
   if(taskWorkspaceScope){
     phase('MANAGER_SCOPED_OBJECT_READBACK');
     // Actual original Kernel Object/Event commits in a disposable test Workspace.
     // The own Task is bound to the verified signed carrier above. The other two
     // records deliberately model unrelated Object/Event data; they are not
     // additional signed carrier or employee delivery witnesses.
     const commitRecord=async({taskId,executorId,taskRevisionId,taskPackageSha256,text})=>{
       const data={schema:'IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1',kind:'TASK',artifactId:taskId,
         operationId:'operation:'+randomUUID(),organizationId:org,workspaceId:ws,
         executorId,taskId,taskRevisionId,taskPackageSha256,mimeType:'text/plain',text,sha256:sha(text),
         sourceKind:'ORIGINAL_SIGNED_TASK'};
       const token=sha(JSON.stringify(companyWorkRecordKeyParts(data))),objectId='company:work:'+token;
       await kernel.commitObjectGraph({workspace_id:ws,idempotency_key:token,
         object:{object_id:objectId,schema_id:'iwxa.t3.company-work-record',schema_version:'1.0.0',data,base_revision:0},
         event:{event_type:'iwxa.company.work-record.committed',payload:companyWorkEventPayload(data,objectId)}});
       return objectId;
     };
     const own={taskId,executorId:target.recipientId,taskRevisionId:signed.taskRevisionId,taskPackageSha256:signed.packageSha256,text:task};
     ownObjectId=await commitRecord(own);
     const foreignTask='task:other-'+randomUUID();
     foreignObjectId=await commitRecord({...own,taskId:foreignTask,taskRevisionId:'a'.repeat(64),taskPackageSha256:'b'.repeat(64),text:'Unrelated task'});
     otherRevisionObjectId=await commitRecord({...own,taskRevisionId:'c'.repeat(64),taskPackageSha256:'d'.repeat(64),text:'Unrelated revision'});
     objectReads.length=0;
     firstTaskScope=await managerAction('d3ManagementQueueReadback',{readScope:'ASSIGNED_TASKS',taskId});
     assert.equal(firstTaskScope.status,'CURRENT_LOCAL_READBACK');
     assert.equal(firstTaskScope.counts.tasks,1);assert.equal(firstTaskScope.counts.records,1);
     assert.equal(firstTaskScope.rows[0].taskId,taskId);
     assert.equal(firstTaskScope.selected.records[0].objectId,ownObjectId);
     assert.deepEqual(objectReads,[ownObjectId]);
     assert.ok(hash(firstTaskScope.taskScopeDigest));
     assert.notEqual(firstTaskScope.taskScopeDigest,emptyTaskScope.taskScopeDigest);
     const stale=await managerAction('d3ManagementQueueReadback',{readScope:'ASSIGNED_TASKS',
       expectedSourceDigest:emptyTaskScope.sourceDigest});
     assert.equal(stale.status,'SOURCE_CHANGED');assert.equal(Object.hasOwn(stale,'rows'),false);
     const refused=await managerAction('d3ManagementQueueReadback',{readScope:'ASSIGNED_TASKS',taskId:foreignTask});
     assert.equal(refused.status,'SOURCE_READ_HOLD');assert.equal(Object.hasOwn(refused,'selected'),false);
     assert.ok(objectReads.every(id=>id===ownObjectId));
     publicResult('ADMIN06_NATIVE_MANAGER_SCOPED_OBJECT_READBACK',true);
   }
   await manager.close();manager=null;

   phase('WORKER_ORIGINAL_AGENT_IPC');
   const expectedPath=put(join(workRoot,'expected-task.json'),{organizationId:org,workspaceId:ws,
     executorId:staff.binding.employeePersonId,taskId,taskRevisionId:signed.taskRevisionId,
     packageSha256:signed.packageSha256,task});
   const workerDriver=join(here,'admin06-native-signed-role-worker.py');
   const workerEnv=mode=>({...env,
     ...(realModel?{ADMIN06_NATIVE_REAL_MODEL_DIGEST:process.env.ADMIN06_NATIVE_REAL_MODEL_DIGEST,
       ADMIN06_NATIVE_REAL_MODEL_NAME:modelName,
       IWXA_OLLAMA_BASE_URL:'http://127.0.0.1:11434',IWXA_OLLAMA_MODEL:modelName}:{}),
     ADMIN06_NATIVE_ROLE_WORKER_MODE:mode,
     ADMIN06_NATIVE_ROLE_AGENT_ROOT:agentRoot,ADMIN06_NATIVE_ROLE_WORKER_ROOT:staff.root,
     ADMIN06_NATIVE_ROLE_TASK_EXPECTED:expectedPath,ADMIN06_NATIVE_ROLE_WORKER_INVITE:staffInvite,
     ADMIN06_NATIVE_ROLE_TASK_PATH:taskPath,
     ...(seat?{ADMIN06_NATIVE_ROLE_SEAT_GRANT:seatGrant,
       ADMIN06_NATIVE_ROLE_PUBLISHER_TRUST:seat.trustPath,
       ADMIN06_NATIVE_ROLE_PUBLISHER_FINGERPRINT:seat.fingerprint,
       ADMIN06_NATIVE_ROLE_PUBLISHER_LICENSE:seat.licensePath}:{})});
   const runWorker=(mode,extra={})=>child(python,[workerDriver],{...workerEnv(mode),...extra},workRoot);
   phase('WORKER_IPC_RECEIVE');
   const receipt=runWorker('RECEIVE');
   assert.equal(receipt.verified,true);
   if(seat){
     assert.equal(receipt.deniedBeforeTrust,true);
     assert.equal(receipt.deniedBeforeLicense,true);
     assert.equal(receipt.entitlementVerified,true);
     assert.equal(receipt.kernelGateVerified,true);
     publicResult('ADMIN06_NATIVE_WORKER_SEAT_DENIAL_BEFORE_TRUST',true);
     publicResult('ADMIN06_NATIVE_WORKER_SEAT_DENIAL_BEFORE_LICENSE',true);
     publicResult('ADMIN06_NATIVE_WORKER_SEAT_JIT_RECEIVE',true);
   }
   phase('WORKER_IPC_COLD');
   const cold=runWorker('COLD');
   assert.equal(receipt.verified,true);assert.equal(cold.verified,true);
   assert.equal(receipt.submissionId,cold.submissionId);
   publicResult('ADMIN06_NATIVE_WORKER_SIGNED_TASK_COLD',true);
   if(seat){
     assert.equal(receipt.deniedBeforeLicense,true);
     assert.equal(receipt.entitlementVerified,true);
     assert.equal(cold.entitlementVerified,true);
     assert.equal(cold.kernelGateVerified,true);
     publicResult('ADMIN06_NATIVE_WORKER_SEAT_JIT_COLD',true);
     publicResult('ADMIN06_NATIVE_WORKER_SEAT_REQUIRES_ATTACHED_KERNEL',true);
   }

   if(documentAuthority){
     // A signed Task is not document-disclosure authority. First observe
     // the original employee's existing Task and pre-grant registry.
     phase('WORKER_DOCUMENT_AUTHORITY_BEFORE');
     const absent=runWorker('DOCUMENT_AUTHORITY_BEFORE');
     assert.equal(absent.verified,true);
     assert.equal(absent.submissionId,cold.submissionId);
     assert.equal(absent.documentGrant.recordState,'POLICY_UNAVAILABLE');
     assert.equal(absent.documentGrant.recipientId,lead.binding.employeePersonId);
     publicResult('ADMIN06_NATIVE_WORKER_DOCUMENT_AUTHORITY_REQUIRED',true);
     phase('DIRECTOR_DOCUMENT_POLICY');
     director=openDirector();action=actionFor(director,org);
     // The original native owner binds an existing registry only through
     // explicit readback after reopening. Never initialize it a second time.
     const reopenedRegistry=await action('d3EmployeeRegistryReadback');
     assert.equal(reopenedRegistry.state,'ORIGINAL_KERNEL_REGISTRY_CONFIRMED');
     assert.equal(reopenedRegistry.originalReadback,true);
     const policy=await action('d3EmployeeDocumentPolicyReadback');
     assert.equal(policy.enabled,false);
     assert.equal(policy.grantIssued,false);
     const originalSelection={...delegation,taskId,taskRevisionId:signed.taskRevisionId,
       taskPackageSha256:signed.packageSha256,delegationGrantId:delegated.grantId};
     const before=await action('d3EmployeeDocumentTaskSelect',{},taskPath);
     assert.equal(before.signatureVerified,true);
     assert.deepEqual(before.selection,originalSelection);
     assert.equal(before.view.recordState,'POLICY_UNAVAILABLE');
     const enabled=await action('d3EmployeeDocumentPolicyEnable',{
       expectedRegistryDigest:policy.registryDigest,confirmed:true});
     assert.equal(enabled.enabled,true);
     assert.equal(enabled.originalReadback,true);
     assert.equal(enabled.grantIssued,false);
     phase('DIRECTOR_DOCUMENT_GRANT');
     const selection=await action('d3EmployeeDocumentTaskSelect',{},taskPath);
     assert.equal(selection.signatureVerified,true);
     assert.deepEqual(selection.selection,originalSelection);
     assert.equal(selection.view.recordState,'NOT_ISSUED');
     assert.ok(selection.view.maxTtlSeconds>0);
     const documentGrant=await action('d3EmployeeDocumentGrantIssue',{
       ...selection.selection,confirmed:true,expectedRegistryDigest:selection.view.registryDigest,
       ttlSeconds:Math.min(300,selection.view.maxTtlSeconds)});
     assert.equal(documentGrant.recordState,'SIGNED_ACTIVE');
     assert.ok(id(documentGrant.grantId));
     assert.equal(documentGrant.executorId,staff.binding.employeePersonId);
     assert.equal(documentGrant.recipientId,lead.binding.employeePersonId);
     assert.equal(documentGrant.taskId,taskId);
     assert.equal(documentGrant.taskRevisionId,signed.taskRevisionId);
     assert.equal(documentGrant.taskPackageSha256,signed.packageSha256);
     assert.equal(documentGrant.delegationGrantId,delegated.grantId);
     assert.equal(documentGrant.originalReadback,true);
     assert.equal(documentGrant.documentSigned,false);
     assert.equal(documentGrant.documentDelivered,false);
     assert.equal(documentGrant.safeToReissue,false);
     publicResult('ADMIN06_NATIVE_DIRECTOR_EXACT_DOCUMENT_GRANT',true);
     await director.close();director=null;
     phase('DIRECTOR_DOCUMENT_GRANT_COLD');
     director=openDirector();action=actionFor(director,org);
     const coldRegistry=await action('d3EmployeeRegistryReadback');
     assert.equal(coldRegistry.state,'ORIGINAL_KERNEL_REGISTRY_CONFIRMED');
     assert.equal(coldRegistry.originalReadback,true);
     const recovered=await action('d3EmployeeDocumentGrantReadback',originalSelection,taskPath);
     for(const key of ['grantId','registryDigest','statusSequence','expiresAt','taskPackageSha256','recipientId'])
       assert.equal(recovered[key],documentGrant[key]);
     assert.equal(recovered.recordState,'SIGNED_ACTIVE');
     assert.equal(recovered.safeToReissue,false);
     publicResult('ADMIN06_NATIVE_DIRECTOR_DOCUMENT_GRANT_COLD',true);
     phase('DIRECTOR_DOCUMENT_REGISTRY_DELIVERY');
     const refreshPath=join(workRoot,'worker-document-registry-refresh.iwxa');
     const refreshedInvite=await action('d3EmployeeExportInvite',staff.binding,refreshPath);
     assert.equal(refreshedInvite.originalSigned,true);
     assert.equal(refreshedInvite.invitationDelivered,false);
     assert.equal(sha(readFileSync(refreshPath)),refreshedInvite.packageSha256);
     await director.close();director=null;
     // Export did not update the recipient. His original saved Task still
     // lacks disclosure authority until the real invitation refresh.
     const stale=runWorker('DOCUMENT_AUTHORITY_BEFORE');
     assert.deepEqual(stale.documentGrant,absent.documentGrant);
     const extra={ADMIN06_NATIVE_ROLE_DOCUMENT_REFRESH:refreshPath,
       ADMIN06_NATIVE_ROLE_DOCUMENT_GRANT:documentGrant.grantId,
       ADMIN06_NATIVE_ROLE_DOCUMENT_RECIPIENT:lead.binding.employeePersonId};
     phase('WORKER_DOCUMENT_REGISTRY_REFRESH');
     const refreshed=runWorker('DOCUMENT_AUTHORITY_REFRESH',extra);
     assert.equal(refreshed.refresh,'VERIFIED_REFRESH');
     assert.equal(refreshed.submissionId,cold.submissionId);
     assert.equal(refreshed.documentGrant.grantId,documentGrant.grantId);
     assert.equal(refreshed.documentGrant.recordState,'SIGNED_ACTIVE');
     assert.equal(refreshed.documentGrant.recipientId,lead.binding.employeePersonId);
     assert.equal(refreshed.documentGrant.taskPackageSha256,signed.packageSha256);
     publicResult('ADMIN06_NATIVE_WORKER_DOCUMENT_REGISTRY_REFRESH',true);
     phase('WORKER_DOCUMENT_GRANT_COLD');
     const retained=runWorker('DOCUMENT_AUTHORITY_COLD',extra);
     assert.equal(retained.submissionId,cold.submissionId);
     assert.deepEqual(retained.documentGrant,refreshed.documentGrant);
     publicResult('ADMIN06_NATIVE_WORKER_DOCUMENT_GRANT_COLD',true);
     const repeated=runWorker('DOCUMENT_AUTHORITY_REFRESH',extra);
     assert.equal(repeated.refresh,'ALREADY_CURRENT');
     assert.deepEqual(repeated.documentGrant,retained.documentGrant);
     publicResult('ADMIN06_NATIVE_WORKER_DOCUMENT_REFRESH_IDEMPOTENT',true);
     // Authority is a prerequisite only. Actual saved document, signed
     // document carrier, recipient readback and installed GUI are separate.
     console.log('ADMIN06_NATIVE_DOCUMENT_AUTHORITY_SOURCE_ONLY=PASS');
   }

   if(qualifyCompanyKernel){
     phase('WORKER_ORIGINAL_HOST_KERNEL_ATTACHMENT');
     assert.ok(seat,'ADMIN06_NATIVE_COMPANY_REQUIRES_SEAT');
     modelResult=await qualifyCompanyKernel({python,workerDriver,workerEnv,workRoot,
       expected:JSON.parse(readFileSync(expectedPath,'utf8')),submissionId:cold.submissionId});
     publicResult('ADMIN06_NATIVE_WORKER_ORIGINAL_KERNEL_TASK_COLD',true);
   }
   phase('MANAGER_COLD_READBACK');
   manager=openManager();managerAction=actionFor(manager,org);
   if(departmentContext){
     phase('MANAGER_DEPARTMENT_COLD');
     await verifyDepartments(await managerAction('d3ManagementTaskTargets'));
     publicResult('ADMIN06_NATIVE_MANAGER_DEPARTMENT_COLD',true);
   }
   const read=await managerAction('d3ManagementTaskReadback',{taskId});
   assert.equal(read.originalReadback,true);
   assert.equal(read.taskText,task);assert.equal(read.packageSha256,signed.packageSha256);
   assert.equal(read.taskRevisionId,signed.taskRevisionId);
   assert.equal(read.taskDelivered,false);
   const inventory=await managerAction('d3ManagementTaskInventory',{offset:0,expectedCatalogDigest:null});
   assert.equal(inventory.total,1);
   assert.equal(inventory.rows[0].taskId,taskId);
   assert.equal(inventory.rows[0].status,'SIGNED_TASK_PERSISTED_NOT_DELIVERED');
   await assert.rejects(managerAction('d3ManagementTaskIssue',intent));
   publicResult('ADMIN06_NATIVE_MANAGER_COLD_NO_DUPLICATE_TASK',true);
   if(taskWorkspaceScope){
     phase('MANAGER_SCOPED_COLD_READBACK');
     attachManagerQueue();
     objectReads.length=0;
     const page=await managerAction('d3ManagementQueueReadback',{readScope:'ASSIGNED_TASKS',taskId,
       expectedSourceDigest:firstTaskScope.sourceDigest});
     assert.equal(page.status,'CURRENT_LOCAL_READBACK');
     assert.equal(page.sourceDigest,firstTaskScope.sourceDigest);
     assert.equal(page.taskScopeDigest,firstTaskScope.taskScopeDigest);
     assert.ok(page.managementAnalyses===undefined||page.managementAnalyses.total===0&&page.managementAnalyses.rows.length===0);
     if(assignedObservation){
       assert.equal(snapshot(manager).managementWorkspaceAvailable,false);
       assert.equal((await managerAction('d3ManagementQueueReadback',{})).status,'ACCESS_REQUIRED');
       publicResult('ADMIN06_NATIVE_MANAGER_ASSIGNED_OBSERVATION_COLD_DENIES_WIDE',true);
     }
     assert.deepEqual(objectReads,[ownObjectId]);
     assert.ok(!objectReads.includes(foreignObjectId)&&!objectReads.includes(otherRevisionObjectId));
     publicResult('ADMIN06_NATIVE_MANAGER_SCOPED_COLD_READBACK',true);
     manager.detachOriginalKernel();
     if(process.env.IWXA_NATIVE_ROLE_TASK_MATERIAL_SOURCE==='1'){
       phase('ORIGINAL_TASK_MATERIAL_SELECTION');
       // Original Kernel source witness, not installed Agent document generation.
       const base={schema:'IWXA_T3_ORIGINAL_COMPANY_WORK_RECORD/1',
         organizationId:org,workspaceId:ws,executorId:target.recipientId,
         taskId,taskRevisionId:signed.taskRevisionId,taskPackageSha256:signed.packageSha256,
         mimeType:'text/plain',sourceKind:'ORIGINAL_COMPANY_WORKAREA'};
       const put=async(kind,artifactId,text,scope={})=>{
         const d={...base,kind,artifactId,text,sha256:sha(text),operationId:'operation:'+randomUUID(),...scope};
         const token=sha(JSON.stringify(companyWorkRecordKeyParts(d))),objectId='company:work:'+token;
         const receipt=await kernel.commitObjectGraph({workspace_id:ws,idempotency_key:token,
           object:{object_id:objectId,schema_id:'iwxa.t3.company-work-record',schema_version:'1.0.0',data:d,base_revision:0},
           event:{event_type:'iwxa.company.work-record.committed',payload:companyWorkEventPayload(d,objectId)}});
         assert.equal(receipt.object.object_id,objectId);
         return {objectId,choice:{kind,artifactId,sha256:d.sha256}};
       };
       const doc=await put('DOCUMENT','doc:technical','Technical manufacturing document M-241');
       const history=await put('HISTORY','history:shift','Production shift history');
       const unselected=await put('DRAFT','draft:unselected','Unselected draft');
       const other=await put('DOCUMENT','doc:other','Unrelated work',{taskId:'task:other-'+randomUUID()});
       const select={kernel:observedKernel,organizationId:org,workspaceId:ws,
         executorId:base.executorId,taskId,taskRevisionId:base.taskRevisionId,
         taskPackageSha256:base.taskPackageSha256,taskSha256:sha(task),materials:[doc.choice,history.choice]};
       scopedOnly=true;objectReads.length=0;
       const source=await readOriginalCompanyTaskMaterialSelection(select);
       assert.equal(source.originalKernelReadback,true);assert.equal(source.signedReceiptVerified,false);
       assert.ok(hash(source.selectionDigest));assert.equal(source.selected.length,2);
       assert.deepEqual(new Set(objectReads),new Set([ownObjectId,doc.objectId,history.objectId]));
       assert.ok(!objectReads.includes(unselected.objectId)&&!objectReads.includes(other.objectId));
       for(const row of source.selected){
         assert.deepEqual(row.evidence.object,(await kernel.getObject(ws,row.record.objectId)).object);
         assert.equal(row.evidence.events[0].event_id,row.record.eventId);
       }
       objectReads.length=0;
       await assert.rejects(readOriginalCompanyTaskMaterialSelection({...select,materials:[other.choice]}));
       assert.deepEqual(objectReads,[]);
       const same=await readOriginalCompanyTaskMaterialSelection({...select,materials:[history.choice,doc.choice]});
       assert.equal(same.selectionDigest,source.selectionDigest);
       publicResult('ADMIN06_NATIVE_ORIGINAL_TASK_MATERIAL_SOURCE',true);
     }
   }
   if(realModel){
     phase('DELEGATED_MANAGER_RECEIVE_REAL_RESULT');
     assert.ok(modelResult&&hash(modelResult.model.carrierSha256));
     const archive=readFileSync(modelResult.carrierPath);
     assert.equal(sha(archive),modelResult.model.carrierSha256);
     const checked=inspectReconciliationIwxa(archive,{trustedKeys:{
       [staff.candidate.credentialKeyId]:{publicKey:staff.candidate.employeeProofKeyRecord.publicKey,
         producerId:staff.binding.employeePersonId}}});
     assert.equal(checked.signatureVerified,true);
     assert.equal(checked.claims.scope.recipientId,org);
     assert.equal(checked.claims.changes[0].body.result,modelResult.resultText);
     assert.equal(checked.claims.changes[0].body.taskId,taskId);
     assert.equal(checked.claims.changes[0].body.taskRevisionId,signed.taskRevisionId);
     let reviewed=await managerAction('d3ManagementResultReceive',{},modelResult.carrierPath);
     assert.equal(reviewed.schema,'IWXA_T3_MANAGEMENT_RESULT_REVIEW/1');
     assert.equal(reviewed.originalReadback,true);
     assert.equal(reviewed.signatureVerified,true);
     assert.equal(reviewed.organizationRecipient,true);
     assert.equal(reviewed.packageSha256,modelResult.model.carrierSha256);
     assert.equal(reviewed.taskRevisionId,signed.taskRevisionId);
     assert.equal(reviewed.taskId,taskId);
     assert.equal(reviewed.executorId,staff.binding.employeePersonId);
     assert.equal(reviewed.decisionState,'PENDING');
     const textParts=[reviewed.text];
     assert.equal(reviewed.offset,0);
     while(reviewed.nextOffset!==null){
       assert.ok(reviewed.nextOffset>reviewed.offset&&textParts.length<300);
       const offset=reviewed.nextOffset;
       reviewed=await managerAction('d3ManagementResultReadback',{packageSha256:checked.packageSha256,offset});
       assert.equal(reviewed.offset,offset);
       assert.equal(reviewed.packageSha256,modelResult.model.carrierSha256);
       assert.equal(reviewed.decisionState,'PENDING');
       textParts.push(reviewed.text);
     }
     assert.equal(textParts.join(''),modelResult.resultText);
     assert.equal(reviewed.allTextRead,true);
     assert.equal(reviewed.canAccept,true);
     publicResult('ADMIN06_NATIVE_MANAGER_REAL_RESULT_READ',true);
     // Explicit source-test decision using the independent holder's actual
     // review right. No human GUI action or external Core Apply is claimed.
     phase('DELEGATED_MANAGER_ACCEPT_REAL_RESULT');
     const accepted=await managerAction('d3ManagementResultDecide',{
       packageSha256:reviewed.packageSha256,previewDigest:reviewed.previewDigest,
       operationId:'decision:'+randomUUID(),decision:'ACCEPT',confirmed:true});
     assert.equal(accepted.decisionState,'ACCEPTED');
     assert.equal(accepted.packageSha256,reviewed.packageSha256);
     assert.equal(accepted.taskRevisionId,signed.taskRevisionId);
     assert.equal(accepted.externalContextCoreApplied,false);
     assert.ok(hash(accepted.acceptanceId));
     const acceptedId=accepted.acceptanceId;
     const inbox=await managerAction('d3ManagementResultInbox',{offset:0});
     assert.equal(inbox.total,1);
     assert.equal(inbox.rows[0].decisionState,'ACCEPTED');
     assert.equal(snapshot(manager).managementHolder.groupStates.apply,separateApply?'SIGNED_ACTIVE':'NOT_RECEIVED');
     const applicationSelection={packageSha256:accepted.packageSha256,acceptanceId:acceptedId,resultRevisionId:accepted.resultRevisionId};
     if(!separateApply){
       const denied=await managerAction('d3ManagementResultApplicationReadback',applicationSelection);
       assert.equal(denied.status,'ACCESS_REQUIRED');
       assert.equal(denied.applicationAuthorized,false);
       assert.equal(denied.externalContextCoreApplied,false);
     }
     const initialEffects=(await kernel.listEventsSince(registryWs)).filter(e=>e.event_type==='iwxa.admin.result.applied');
     assert.equal(initialEffects.length,0,'ADMIN06_NATIVE_ACCEPT_AUTOMATIC_APPLY_FORBIDDEN');
     publicResult('ADMIN06_NATIVE_MANAGER_REAL_RESULT_ACCEPTED_NOT_APPLIED',true);
     phase('DELEGATED_MANAGER_REAL_ACCEPTANCE_COLD');
     await manager.close();manager=openManager();managerAction=actionFor(manager,org);
     const reopened=await managerAction('d3ManagementResultReadback',{packageSha256:accepted.packageSha256,offset:0});
     assert.equal(reopened.decisionState,'ACCEPTED');
     assert.equal(reopened.acceptanceId,acceptedId);
     assert.equal(reopened.resultRevisionId,accepted.resultRevisionId);
     assert.equal(reopened.externalContextCoreApplied,false);
     const coldInbox=await managerAction('d3ManagementResultInbox',{offset:0});
     assert.equal(coldInbox.total,1);
     assert.equal(coldInbox.rows[0].packageSha256,reopened.packageSha256);
     publicResult('ADMIN06_NATIVE_MANAGER_REAL_ACCEPTANCE_COLD',true);
     if(returnDecision){
       phase('DELEGATED_MANAGER_EXPORT_ORIGINAL_DECISION');
       const decisionPath=join(workRoot,'manager-signed-decision.iwxa');
       const decision=await managerAction('d3ManagementResultDecisionExport',{
         packageSha256:reopened.packageSha256,acceptanceId:acceptedId,
         resultRevisionId:reopened.resultRevisionId,decisionState:'ACCEPTED',confirmed:true
       },decisionPath);
       assert.equal(decision.status,'SIGNED_DECISION_EXPORTED_NOT_DELIVERED');
       assert.equal(decision.schema,'IWXA_T3_MANAGEMENT_DECISION_EXPORT/1');
       assert.equal(decision.originalReadback,true);
       assert.equal(decision.signatureVerified,true);
       assert.equal(decision.decisionDelivered,false);
       assert.equal(decision.externalContextCoreApplied,false);
       assert.equal(decision.companyWideDecisionVerified,false);
       assert.equal(decision.acceptanceId,acceptedId);
       assert.equal(decision.packageSha256,modelResult.model.carrierSha256);
       assert.equal(decision.resultRevisionId,modelResult.model.resultRevisionId);
       assert.equal(decision.managerPersonId,lead.binding.employeePersonId);
       assert.equal(decision.executorId,staff.binding.employeePersonId);
       assert.equal(decision.taskId,taskId);
       assert.equal(decision.taskRevisionId,signed.taskRevisionId);
       assert.ok(id(decision.transferId));
       assert.ok(hash(decision.acknowledgmentDigest)&&hash(decision.acknowledgmentPackageSha256));
       assert.equal(sha(readFileSync(decisionPath)),decision.acknowledgmentPackageSha256);
       const decisionFields=['organizationId','workspaceId','executorId','taskId','taskRevisionId',
         'resultRevisionId','packageSha256','acceptanceId','managerPersonId','transferId',
         'acknowledgmentDigest','acknowledgmentPackageSha256'];
       const decisionProof=put(join(workRoot,'expected-decision.json'),
         Object.fromEntries(decisionFields.map(k=>[k,decision[k]])));
       publicResult('ADMIN06_NATIVE_MANAGER_ORIGINAL_DECISION_EXPORTED',true);
       // Manager and employee are independent native processes and key
       // roots. Stop the manager before the employee imports the same bytes.
       await manager.close();manager=null;
       const receiveDecision=mode=>child(python,[workerDriver],{...workerEnv(mode),
         ADMIN06_NATIVE_ROLE_DECISION_PATH:decisionPath,
         ADMIN06_NATIVE_ROLE_DECISION_EXPECTED:decisionProof},workRoot);
       phase('WORKER_ORIGINAL_DECISION_RECEIVE');
       const returned=receiveDecision('DECISION_RECEIVE');
       assert.equal(returned.verified,true);
       assert.equal(returned.decisionReceived,true);
       assert.equal(returned.submissionId,cold.submissionId);
       assert.equal(returned.acceptanceId,acceptedId);
       assert.equal(returned.resultRevisionId,reopened.resultRevisionId);
       assert.equal(returned.acknowledgmentDigest,decision.acknowledgmentDigest);
       assert.equal(returned.externalContextCoreApplied,false);
       publicResult('ADMIN06_NATIVE_WORKER_ORIGINAL_DECISION_RECEIVED',true);
       phase('WORKER_ORIGINAL_DECISION_COLD');
       const retained=receiveDecision('DECISION_COLD');
       assert.deepEqual(retained,{...returned,mode:'DECISION_COLD'});
       publicResult('ADMIN06_NATIVE_WORKER_ORIGINAL_DECISION_COLD_NO_DUPLICATE',true);
       manager=openManager();managerAction=actionFor(manager,org);
     }
     if(separateApply){
       phase('DELEGATED_MANAGER_APPLY_SEPARATE_RIGHT');
       assert.equal(snapshot(manager).managementHolder.groupStates.apply,'SIGNED_ACTIVE');
       let consent=false,prompts=0,expectedPreparation=null;
       const attachApplication=()=>manager.attachOriginalKernel({
         kernel,createSignedAccessHostPort,createTrustedReconciliationKernelApply,
         originalEmployeeRegistryWorkspaceId,confirmSeparateApply:async q=>{
           prompts++;
           assert.ok(expectedPreparation);
           const v=q.managementSelection;
           for(const k of ['packageSha256','acceptanceId','resultRevisionId','grantId','effectKey','payloadDigest','sourceLedgerDigest','sourceLedgerSequence'])
             assert.equal(v[k],expectedPreparation[k]);
           assert.equal(q.context.actor_id,lead.binding.employeePersonId);
           assert.equal(q.context.principal_id,org);
           assert.equal(q.context.workspace_id,ws);
           assert.equal(q.effectKey,v.effectKey);
           return consent;
         }});
       assert.equal(attachApplication(),true);
       assert.equal(snapshot(manager).managementApplicationAvailable,true);
       const businessBefore=await kernel.listEventsSince(ws);
       const applicationEvents=async()=> (await kernel.listEventsSince(registryWs)).filter(e=>e.event_type==='iwxa.admin.result.applied');
       assert.equal((await applicationEvents()).length,0);
       phase('DELEGATED_MANAGER_APPLY_PREPARE');
       expectedPreparation=await managerAction('d3ManagementResultApplicationReadback',applicationSelection);
       assert.equal(expectedPreparation.status,'SOURCE_READY');
       assert.equal(expectedPreparation.originalReadback,true);
       assert.equal(expectedPreparation.applicationAuthorized,false);
       assert.equal(expectedPreparation.applicationAttempted,false);
       assert.equal(expectedPreparation.externalContextCoreApplied,false);
       assert.ok(id(expectedPreparation.grantId));
       for(const k of ['effectKey','payloadDigest','sourceLedgerDigest'])assert.ok(hash(expectedPreparation[k]));
       assert.ok(Number.isSafeInteger(expectedPreparation.sourceLedgerSequence)&&expectedPreparation.sourceLedgerSequence>0);
       const applicationInput={...applicationSelection,...Object.fromEntries(
         ['grantId','effectKey','payloadDigest','sourceLedgerDigest','sourceLedgerSequence'].map(k=>[k,expectedPreparation[k]])),confirmed:true};
       const effectObject='result:applied:'+expectedPreparation.effectKey;
       assert.equal(await kernel.getObject(registryWs,effectObject),null);
       assert.equal(await kernel.getObject(ws,effectObject),null);
       publicResult('ADMIN06_NATIVE_MANAGER_APPLY_PREPARATION_NO_WRITE',true);
       phase('DELEGATED_MANAGER_APPLY_DECLINED');
       await assert.rejects(managerAction('d3ManagementResultApply',applicationInput),error=>
         (error?.code??error?.message)==='T3_D3_SEPARATE_HUMAN_APPLY_REQUIRED');
       assert.equal(prompts,1);
       assert.equal((await applicationEvents()).length,0);
       assert.equal(await kernel.getObject(registryWs,effectObject),null);
       assert.deepEqual(await kernel.listEventsSince(ws),businessBefore);
       publicResult('ADMIN06_NATIVE_MANAGER_APPLY_DECLINED_NO_WRITE',true);
       phase('DELEGATED_MANAGER_APPLY_EXPLICIT_CONSENT');
       consent=true; // explicit source-test confirmation, not a human GUI claim
       const fresh=await managerAction('d3ManagementResultApplicationReadback',applicationSelection);
       assert.equal(fresh.status,'SOURCE_READY');
       for(const k of ['grantId','effectKey','payloadDigest','sourceLedgerDigest','sourceLedgerSequence'])
         assert.equal(fresh[k],expectedPreparation[k]);
       expectedPreparation=fresh;
       const applied=await managerAction('d3ManagementResultApply',applicationInput);
       assert.equal(prompts,2);
       assert.equal(applied.status,'KERNEL_CONFIRMED');
       assert.equal(applied.targetKernelReadback,true);
       assert.equal(applied.externalContextCoreApplied,true);
       assert.equal(applied.applicationAuthorized,false);
       assert.equal(applied.applicationAttempted,true);
       assert.equal(applied.receiptWorkspaceId,registryWs);
       assert.equal(applied.objectId,effectObject);
       assert.equal(applied.automaticRetryAllowed,false);
       const appliedObject=(await kernel.getObject(registryWs,effectObject)).object;
       const data=appliedObject.data,events=await applicationEvents();
       assert.equal(appliedObject.revision,1);
       assert.equal(appliedObject.schema_id,'iwxa.admin.applied-results');
       assert.equal(data.schema,'IWXA_T3_ADMIN_APPLIED_RESULTS/1');
       assert.equal(data.records.length,1);
       assert.deepEqual(data.records[0],{taskId,taskRevisionId:signed.taskRevisionId,
         resultRevisionId:applicationSelection.resultRevisionId,organizationId:org,
         workspaceId:ws,executorId:staff.binding.employeePersonId,result:modelResult.resultText,acceptanceId:acceptedId});
       assert.equal(events.length,1);
       assert.equal(events[0].event_id,applied.eventId);
       assert.equal(events[0].object_id,effectObject);
       assert.equal(await kernel.getObject(ws,effectObject),null);
       assert.deepEqual(await kernel.listEventsSince(ws),businessBefore);
       publicResult('ADMIN06_NATIVE_MANAGER_APPLY_ORIGINAL_KERNEL',true);
       phase('DELEGATED_MANAGER_APPLY_COLD_RECOVERY');
       await manager.close();manager=openManager();managerAction=actionFor(manager,org);
       consent=false;assert.equal(attachApplication(),true);
       const recovered=await managerAction('d3ManagementResultRecover',applicationSelection);
       assert.equal(recovered.status,'KERNEL_CONFIRMED');
       assert.equal(recovered.applicationAttempted,false);
       assert.equal(recovered.externalContextCoreApplied,true);
       assert.equal(recovered.objectId,applied.objectId);
       assert.equal(recovered.eventId,applied.eventId);
       assert.equal(prompts,2,'ADMIN06_NATIVE_APPLY_RECOVERY_PROMPT_FORBIDDEN');
       const repeated=await managerAction('d3ManagementResultApply',applicationInput);
       assert.equal(repeated.status,'RECOVERY_REQUIRED');
       assert.equal(repeated.automaticRetryAllowed,false);
       assert.equal(prompts,2);
       assert.deepEqual(await applicationEvents(),events);
       assert.deepEqual((await kernel.getObject(registryWs,effectObject)).object,appliedObject);
       assert.deepEqual(await kernel.listEventsSince(ws),businessBefore);
       publicResult('ADMIN06_NATIVE_MANAGER_APPLY_COLD_NO_DUPLICATE',true);
     }
   }
   await manager.close();manager=null;
   if(departmentContext){
     phase('MANAGER_DEPARTMENT_REFRESH_PLAIN');
     manager=openManager(plainInvite);managerAction=actionFor(manager,org);
     const refreshed=await managerAction('d3ManagementTaskTargets');
     assert.equal(refreshed.departmentContext,undefined,'ADMIN06_NATIVE_MANAGER_DEPARTMENT_STALE_CONTEXT');
     assert.equal(refreshed.total,1);assert.equal(refreshed.rows[0].grantId,delegated.grantId);
     await manager.close();manager=null;
     publicResult('ADMIN06_NATIVE_MANAGER_DEPARTMENT_PLAIN_REFRESH',true);
   }

   phase('DIRECTOR_COLD_REGISTRY');
   director=openDirector();action=actionFor(director,org);
   const recovered=await action('d3EmployeeRegistryReadback');
   assert.equal(recovered.state,'ORIGINAL_KERNEL_REGISTRY_CONFIRMED');
   assert.equal(recovered.originalReadback,true);
   const d=await action('d3EmployeeDelegatedTaskGrantReadback',delegation);
   assert.equal(d.recordState,'SIGNED_ACTIVE');assert.equal(d.grantId,delegated.grantId);
   const record=await kernel.getObject(registryWs,'t3.access.signed-registry');
   assert.ok(record.object.revision>=8);
   assert.equal(await kernel.getObject(ws,'t3.access.signed-registry'),null);
   if(seat){
     phase('DIRECTOR_COLD_SEAT_READBACK');
     const recoveredSeat=await action('d3EmployeeSeatCommandReadback',seatCommand);
     assert.equal(recoveredSeat.outcome,'ALREADY_COMMITTED');
     assert.equal(recoveredSeat.grantId,seatGrant);
     assert.equal(recoveredSeat.automaticRetryAllowed,false);
     assert.equal(recoveredSeat.view.reservedSeats,1);
     publicResult('ADMIN06_NATIVE_DIRECTOR_COLD_SEAT_NO_DUPLICATE',true);
   }
   publicResult('ADMIN06_NATIVE_DIRECTOR_COLD_SIGNED_REGISTRY',true);
   console.log('ADMIN06_NATIVE_THREE_SIGNED_PROFILES_SOURCE_ONLY=PASS');
 }catch(error){
   reportFailure(error);
   throw error;
 }finally{
   if(manager)await manager.close();
   if(director)await director.close();
 }
}
