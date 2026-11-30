import type { WorkspaceMethodRevisionSelection,WorkspaceMethodSourceRef,WorkspaceMethodCreationComparison,WorkspaceMethodOriginComparison } from '../modules/base/owners/project-process-method-comparison.mjs';
import type { WorkspaceMethodActor } from '../modules/base/features/workspace/workspace-project-method.mjs';
export type WorkspaceMethodReaderSelection = Readonly<{workspaceId:string;projectId:string;expected:WorkspaceMethodRevisionSelection}>;
export type WorkspaceMethodPublishedResultRef = Readonly<{workspace_id:string;object_id:string;schema_id:'iwxa.agent.accepted-result';revision:number}>;
export type WorkspaceMethodResultSelection = Readonly<{stepId:string;reference:WorkspaceMethodPublishedResultRef}>;
export type WorkspaceMethodPersonalResultSelection = Readonly<{stepId:string;taskId:string}>;
export type WorkspaceMethodCorporateResultSelection = Readonly<{stepId:string;acceptanceId:string;resultRevisionId:string}>;
export type WorkspaceMethodStageRequest = WorkspaceMethodReaderSelection & Readonly<{stepId:string;resultSelections?:readonly WorkspaceMethodResultSelection[];
  personalResultSelections?:readonly WorkspaceMethodPersonalResultSelection[];
  corporateResultSelections?:readonly WorkspaceMethodCorporateResultSelection[]}>;
export type WorkspaceMethodOverviewStage = Readonly<{
  stepId:string;name:string;actor:WorkspaceMethodActor;workRef:WorkspaceMethodSourceRef;
  state:'MATERIAL_REVIEW_REQUIRED'|'PREDECESSOR_RESULTS_REQUIRED'|'INPUT_REFERENCES_VERIFIED';
  inputBasisDigest:string|null;directPredecessorStepIds:readonly string[];prerequisiteCount:number;materialIssues:readonly string[];
}>;
export type WorkspaceMethodInputOverview = Readonly<{
  schema:'IWXA_T2_WORKSPACE_METHOD_INPUT_OVERVIEW_V1';workspaceId:string;projectId:string;
  projectRef:WorkspaceMethodSourceRef;stages:readonly WorkspaceMethodOverviewStage[];
  materials:readonly Readonly<{object_id:string;revision:number;state:'CURRENT'|'CHANGED'|'UNAVAILABLE';current:unknown}>[];
  counts:Readonly<{total:number;inputReferencesVerified:number;materialReviewRequired:number;predecessorResultsRequired:number;rootInputsVerified:number}>;
  completeMethodCurrentVerified:true;atomicSnapshot:false;writeAuthorized:false;executionAuthority:false;
  resultReuseProven:false;executionStatusObserved:false;
}>;
export type WorkspaceMethodStageInspection = Readonly<{
  state:string;stageInput:Readonly<{state:string;basis:Readonly<{workspaceId:string;projectId:string;stepId:string;stageRef:WorkspaceMethodSourceRef}>;
    inputBasisDigest:string|null}>;
  results:readonly Readonly<{stepId:string;state:string;reference:WorkspaceMethodPublishedResultRef|null;
    accepted:Readonly<{taskId:string;resultId:string}>|null}>[];
  executionAuthority:false;writeAuthorized:false;resultReuseProven:false;exactInputBindingProven:false;atomicSnapshot:false;
}>;
export type WorkspaceMethodHandoffPreview = Readonly<{
  schema:'IWXA_T2_WORKSPACE_METHOD_STAGE_HANDOFF_PREVIEW_V1';state:string;inspection:WorkspaceMethodStageInspection;
  candidateDigest:string|null;requiredOriginalOwnerChecks:readonly string[];
  subjectKind?:'PERSONAL'|'CORP';
  personalResultSelections?:readonly WorkspaceMethodPersonalResultSelection[];
  personalResults?:readonly Readonly<{stepId:string;canonicalWorkRef:WorkspaceMethodSourceRef;
    acceptedTask:Readonly<{taskId:string;resultId:string;reviewId:string;acceptedDigest:string;acceptedSummarySha256:string;candidateDigest:string;agentWorkspaceId:string}>}>[];
  corporateResultSelections?:readonly WorkspaceMethodCorporateResultSelection[];
  corporateResults?:readonly Readonly<{stepId:string;canonicalWorkRef:WorkspaceMethodSourceRef;
    acceptedResult:Readonly<{acceptanceId:string;resultRevisionId:string;packageSha256:string;taskId:string;
      taskRevisionId:string;taskPackageSha256:string;resultSha256:string;workflowInput:WorkspaceMethodCorporateTaskReference;
      organizationId:string;workspaceId:string;executorId:string;exactInputBindingProven:false;workCompleted:false}>}>[];
  materialEvidenceRequested?:true;materialEvidence?:WorkspaceMethodMaterialEvidence|null;
  signedTaskIssued:false;taskCreated:false;contentBindingProven:false;exactInputBindingProven:false;
  dispatchAuthorized:false;executionAuthority:false;writeAuthorized:false;resultReuseProven:false;
}>;
export type WorkspaceMethodNativeInspection = WorkspaceMethodStageInspection & Readonly<{
  nativeContinuationState:string;targetWorkBound:false;dispatchAuthorized:false;
  nativeContinuation:Readonly<{predecessorStepId:string;
    preview:Readonly<{status:'AVAILABLE'|'RECOVER_ONLY'|'OPERATION_IN_PROGRESS';operationId:string;recipientId:string;reference:WorkspaceMethodPublishedResultRef}>;
    receipt:Readonly<{status:'OWNER_READBACK_CONFIRMED'|'OUTCOME_UNKNOWN';operationId:string;resultRef?:string}>|null}>|null;
}>;
export type WorkspaceMethodMaterialEvidence=Readonly<{
  schema:'IWXA_T2_WORKSPACE_METHOD_MATERIAL_EVIDENCE_V1';
  state:'MATERIAL_REVIEW_REQUIRED'|'VISIBLE_MATERIAL_CONTENT_OBSERVED';
  stageInput:WorkspaceMethodStageInspection['stageInput'];
  materialEvidenceDigest:string|null;
  observation:Readonly<{materials:readonly unknown[];counts:Readonly<{materials:number;assets:number;assetBytes:number;canonicalBytes:number}>}>|null;
  atomicSnapshot:false;allAssetsProven:false;contentBindingProven:false;exactInputBindingProven:false;
  writeAuthorized:false;executionAuthority:false;resultReuseProven:false;dispatchAuthorized:false;
}>;
export type WorkspaceMethodPersonalDraftReceipt=Readonly<{
  state:'DRAFT_CONFIRMED'|'DRAFT_ALREADY_PRESENT'|'DRAFT_OCCUPIED'|'DRAFT_CHANGED'|'USER_CANCELLED'|'OUTCOME_UNKNOWN';
  candidateDigest:string;workspaceId:string;projectId:string;stepId:string;agentWorkspaceId:string;draftDigest:string|null;
  draftSaved:boolean;taskCreated:false;executionPerformed:false;modelInvoked:false;allAssetsProven:false;exactInputBindingProven:false;
}>;
export type WorkspaceMethodPersonalTaskInspection=Readonly<{
  state:'ORIGINAL_ACCEPTED_TASK_DECLARED_INPUTS_MATCHED';workspaceId:string;projectId:string;stepId:string;
  candidateDigest:string;agentWorkspaceId:string;taskId:string;resultId:string;taskDigest:string;
  reviewId:string;acceptedDigest:string;acceptedSummarySha256:string;snapshotId:string;snapshotDigest:string;
  projectionDigest:string;bundleDigest:string;nativeSystemSourceCount:number;nativeSystemSourcesDigest:string;
  declaredDraftInputsVerified:true;allAssetsProven:false;
  exactInputBindingProven:false;workCompleted:false;resultReuseProven:false;executionAuthority:false;writeAuthorized:false;
}>;
export type WorkspaceMethodRecoveredPersonalTask=WorkspaceMethodPersonalTaskInspection & Readonly<{
  recoveredFromOriginalTask:true;canonicalWorkRef:WorkspaceMethodSourceRef;
  personalResultSelections:readonly WorkspaceMethodPersonalResultSelection[];
}>;
export type WorkspaceMethodCorporateTaskReference=Readonly<{
  schema:'IWXA_T3_WORKFLOW_INPUT_REFERENCE/1';workspaceId:string;projectId:string;stepId:string;
  projectRef:WorkspaceMethodSourceRef;workRef:WorkspaceMethodSourceRef;
  inputBasisDigest:string;materialEvidenceDigest:string;candidateDigest:string;taskTextSha256:string;
}>;
export type WorkspaceMethodCorporateTaskReferencePlan=Readonly<{
  state:'CORPORATE_TASK_REFERENCE_PREPARED';task:string;workflowInput:WorkspaceMethodCorporateTaskReference;
  requiredOriginalOwnerChecks:readonly string[];signedTaskIssued:false;taskCreated:false;executionAuthority:false;
  writeAuthorized:false;exactInputBindingProven:false;allAssetsProven:false;resultReuseProven:false;workCompleted:false;
}>;
export type WorkspaceMethodCorporateTaskReferenceInspection=Readonly<{
  state:'SIGNED_CORPORATE_TASK_CURRENT_REFERENCE_MATCHED';taskId:string;taskRevisionId:string;packageSha256:string;
  recipientId:string;workflowInput:WorkspaceMethodCorporateTaskReference;declaredReferenceMatched:true;
  exactInputBindingProven:false;allAssetsProven:false;workCompleted:false;executionAuthority:false;
  writeAuthorized:false;resultReuseProven:false;
}>;
export type WorkspaceMethodAlternativeReceipt=Readonly<{
  state:'CREATED'|'RECOVERED'|'USER_CANCELLED'|'MATERIAL_REVIEW_REQUIRED'|'RECOVERY_MATERIAL_REVIEW_REQUIRED'|'OUTCOME_UNKNOWN'|'RECOVERY_REQUIRED'|'NOT_FOUND'|'CONFLICT';
  workspaceId:string;sourceProjectId:string;targetProjectId:string;
  selection:WorkspaceMethodRevisionSelection|null;
  executionAuthority:false;newAuthorityGranted:false;resultReuseProven:false;sourceModified:false;
}>;
export type WorkspaceMethodSavedAlternativeReceipt=Readonly<Omit<WorkspaceMethodAlternativeReceipt,'state'>&{
  state:Exclude<WorkspaceMethodAlternativeReceipt['state'],'CREATED'|'USER_CANCELLED'|'MATERIAL_REVIEW_REQUIRED'>|'OPENED';
}>;
export interface WorkspaceMethodStageReader {
  overview(input:WorkspaceMethodReaderSelection):Promise<WorkspaceMethodInputOverview>;
  compareCreation?(input:WorkspaceMethodReaderSelection):Promise<WorkspaceMethodCreationComparison>;
  compareOrigin?(input:WorkspaceMethodReaderSelection):Promise<WorkspaceMethodOriginComparison>;
  createAlternative?(input:WorkspaceMethodReaderSelection):Promise<WorkspaceMethodAlternativeReceipt>;
  recoverAlternative?(input:WorkspaceMethodReaderSelection&Readonly<{targetProjectId:string}>):Promise<WorkspaceMethodAlternativeReceipt>;
  // Original selected saved target, independent of transient source selection.
  // Complete current targets are read-only; partial creation uses native confirmation.
  reopenSavedAlternative?(input:Readonly<{workspaceId:string;projectId:string;targetProjectId:string}>):Promise<WorkspaceMethodSavedAlternativeReceipt>;
  inspect(input:WorkspaceMethodStageRequest):Promise<WorkspaceMethodStageInspection>;
  previewHandoff(input:WorkspaceMethodStageRequest&Readonly<{includeMaterialEvidence?:boolean}>):Promise<WorkspaceMethodHandoffPreview>;
  inspectMaterialEvidence?(input:WorkspaceMethodStageRequest):Promise<WorkspaceMethodMaterialEvidence>;
  prepareCorporateTaskReference?(input:WorkspaceMethodStageRequest&Readonly<{expectedCandidateDigest:string}>):Promise<WorkspaceMethodCorporateTaskReferencePlan>;
  inspectCorporateTaskReference?(input:WorkspaceMethodStageRequest&Readonly<{expectedCandidateDigest:string;taskId:string}>):Promise<WorkspaceMethodCorporateTaskReferenceInspection>;
  recoverCorporateTaskReference?(input:WorkspaceMethodStageRequest&Readonly<{taskId:string}>):Promise<WorkspaceMethodCorporateTaskReferenceInspection&Readonly<{recoveredFromOriginalTask:true}>>;
  createPersonalDraft?(input:WorkspaceMethodStageRequest&Readonly<{expectedCandidateDigest:string}>):Promise<WorkspaceMethodPersonalDraftReceipt>;
  recoverPersonalDraft?(input:WorkspaceMethodStageRequest&Readonly<{expectedCandidateDigest:string}>):Promise<WorkspaceMethodPersonalDraftReceipt>;
  inspectPersonalTask?(input:WorkspaceMethodStageRequest&Readonly<{expectedCandidateDigest:string;taskId:string}>):Promise<WorkspaceMethodPersonalTaskInspection>;
  recoverPersonalTask?(input:WorkspaceMethodReaderSelection&Readonly<{stepId:string;taskId:string}>):Promise<WorkspaceMethodRecoveredPersonalTask>;
  previewContinuation(input:WorkspaceMethodStageRequest&Readonly<{predecessorStepId:string}>):Promise<WorkspaceMethodNativeInspection>;
  recoverContinuation(input:WorkspaceMethodStageRequest&Readonly<{predecessorStepId:string}>):Promise<WorkspaceMethodNativeInspection>;
}
export function createTrustedWorkspaceMethodStageReader(input:{
  kernel:unknown;accessForRead:(operation:string)=>unknown;currentWorkspace:unknown;
  sourceOwner:unknown;originalAgentResultOwner?:unknown;nativeContinuation?:unknown;nativeRecipientId?:string|null;
  corporateTaskOwner?:unknown;corporateResultOwner?:unknown;personalTaskOwner?:unknown;personalComposer?:unknown;confirmPersonalDraft?:(preview:unknown)=>boolean|Promise<boolean>;
  confirmAlternative?:(preview:unknown)=>boolean|Promise<boolean>;
  isHostActive:()=>boolean;
}):WorkspaceMethodStageReader;

export function createTrustedWorkspaceMethodRoutePort(input:{
  kernel:unknown;accessForRead:(operation:string)=>unknown;currentWorkspace:unknown;
  workspaceId:string;producerServiceId:string;currentEpoch:()=>number|string|Promise<number|string>;
  isHostActive:()=>boolean;personalComposer?:unknown;personalTaskOwner?:unknown;
  confirmPersonalDraft?:(preview:unknown)=>boolean|Promise<boolean>;
  protectedProjectProcessActivationReceipt?:unknown;
}):Promise<Readonly<{request(verb:string,input?:unknown):Promise<unknown>}>>;

// Native-only source reader. Do not bind the material payload to the UI
// reader or IPC display model. No task or execution grant is returned.
export type WorkspaceMethodCorporateTextInputs=Readonly<{
  state:'CORPORATE_TASK_TEXT_INPUTS_PREPARED';task:string;workflowInput:WorkspaceMethodCorporateTaskReference;
  taskId:string;taskRevisionId:string;packageSha256:string;recipientId:string;organizationId:string;workspaceId:string;
  originalContextEpoch:number;declaredReferenceMatched:true;observedMaterialBytesVerified:true;
  declaredSnapshotBytesVerified:true;attachmentDigest:string;
  attachments:readonly Readonly<{name:string;text:string}>[];
  counts:Readonly<{materials:number;assets:number;attachments:number;attachmentBytes:number;results?:number}>;
  allAssetsProven:false;exactInputBindingProven:false;taskCreated:false;executionAuthority:false;
  writeAuthorized:false;resultReuseProven:false;workCompleted:false;
}>;
export function createTrustedWorkspaceMethodCorporateInputReader(input:{
  kernel:unknown;accessForRead:(operation:string)=>unknown;currentWorkspace:unknown;
  sourceOwner:unknown;corporateTaskOwner:unknown;corporateResultOwner?:unknown;isHostActive:()=>boolean;
}):Readonly<{readInputs(input:WorkspaceMethodStageRequest&Readonly<{taskId:string}>):Promise<WorkspaceMethodCorporateTextInputs>}>;


// Native-only selected file input for the existing program Task owner.
export type WorkspaceMethodProgramResultSelection=Readonly<{stepId:string;taskId:string;receiptId:string;candidateDigest:string}>;
export type WorkspaceMethodProgramPredecessor=WorkspaceMethodProgramResultSelection&Readonly<{
  workRef:WorkspaceMethodSourceRef;outputDigest:string;agentWorkspaceId:string;
  providerId:'QGIS_PROCESSING_V1'|'VALHALLA_ROUTING_V1';operation:'reproject_points'|'road_matrix';
  inputBasisDigest:string;materialEvidenceDigest:string;
}>;
export type WorkspaceMethodFleetAssignment=Readonly<{vehicleId:string;stepId:string;tariff:Readonly<{
  cost_unit:string;per_kilometre:number;per_hour:number}>}>;
export type WorkspaceMethodProgramSelection=WorkspaceMethodReaderSelection & Readonly<{
  programResultSelections?:readonly WorkspaceMethodProgramResultSelection[];
  fleetAssignments?:readonly WorkspaceMethodFleetAssignment[];
  stepId:string;sourceAsset:Readonly<{objectId:string;assetId:string;revision:number;name:string}>;
  program:Readonly<{providerId:string;operation:string;parameters:Readonly<Record<string,string>>;
    connectionEpoch:string;trustedCodeConfirmed:boolean}>;
}>;
export type WorkspaceMethodProgramInput=Readonly<{
  state:'ORIGINAL_PROGRAM_WORK_INPUT_PREPARED';candidateDigest:string;
  reference:Readonly<{schema:'IWXA_T3_PERSONAL_PROGRAM_WORK_INPUT/1';workspaceId:string;projectId:string;stepId:string;
    projectRef:WorkspaceMethodSourceRef;workRef:WorkspaceMethodSourceRef;inputBasisDigest:string;materialEvidenceDigest:string;
    source:Readonly<{objectId:string;objectRevision:number;assetId:string;revision:number;name:string;mime:string;bytes:number;sha256:string}>;
    program:WorkspaceMethodProgramSelection['program'];messageSha256:string;predecessorResults:readonly WorkspaceMethodProgramPredecessor[];
    fleetAssignments?:readonly WorkspaceMethodFleetAssignment[]}>;
  modelingSource:Readonly<{name:string;text:string;trusted_code_confirmed?:true}>;message:string;
  selectedAssetBytesVerified:true;observedMaterialBytesVerified:true;allAssetsProven:false;
  executionAuthority:false;taskCreated:false;workCompleted:false;resultReuseProven:false;
}>;
export function createTrustedWorkspaceMethodProgramInputReader(input:{
  kernel:unknown;accessForRead:(operation:string)=>unknown;currentWorkspace:unknown;
  sourceOwner:unknown;originalProgramResultOwner?:Readonly<{readVerified:(selection:WorkspaceMethodProgramResultSelection,context:unknown)=>unknown}>;isHostActive:()=>boolean;
}):Readonly<{readInputs(input:WorkspaceMethodProgramSelection):Promise<WorkspaceMethodProgramInput>}>;

// W05.61. Native Host supplies the original program picker and exact
// preview/confirmation owner. The display model never receives Asset bytes,
// raw instruction or an authority-bearing source port.
export type WorkspaceMethodProgramWorkPreview=Readonly<{
  state:'ORIGINAL_PROGRAM_WORK_PREVIEW_READY';workspaceId:string;projectId:string;stepId:string;
  projectRef:WorkspaceMethodSourceRef;workRef:WorkspaceMethodSourceRef;
  candidateDigest:string;previewDigest:string;requestId:string;agentWorkspaceId:string;
  providerId:string;operation:string;source:WorkspaceMethodProgramInput['reference']['source'];
  nativeSource:Readonly<{name:string;bytes:number;sha256:string}>;
  predecessorCount:number;fleetAssignmentCount:number;trustedCodeConfirmed:boolean;
  taskCreated:false;executionPerformed:false;executionAuthority:false;workCompleted:false;finalHumanAcceptanceProven:false;
}>;
export type WorkspaceMethodProgramWorkReceipt=Readonly<{
  state:'READY_FOR_REVIEW'|'TASK_AVAILABLE'|'RECOVERY_REQUIRED';workspaceId:string;projectId:string;stepId:string;
  candidateDigest:string;previewDigest:string;requestId:string;agentWorkspaceId:string;taskId:string;reused:boolean;
  executionPerformed:false;executionAuthority:false;workCompleted:false;finalHumanAcceptanceProven:false;
}>;
export interface WorkspaceMethodProgramWorkPort{
  selectInputs(input:WorkspaceMethodReaderSelection&Readonly<{stepId:string}>):Promise<WorkspaceMethodProgramSelection|null>;
  preview(input:WorkspaceMethodProgramSelection):Promise<WorkspaceMethodProgramWorkPreview>;
  // Only trusted installed Host calls the native prepare-confirmed owner.
  // A return to the same request recovers the original deterministic Task.
  prepare(input:Readonly<{selection:WorkspaceMethodProgramSelection;requestId:string;previewDigest:string}>):Promise<WorkspaceMethodProgramWorkReceipt>;
  openTask(receipt:WorkspaceMethodProgramWorkReceipt):Promise<void>;
}

export function mountTrustedNativePersonalWorkflow(input:{
 kernel:unknown;accessForRead:(operation:string)=>unknown;
 currentEpoch:()=>number|string|Promise<number|string>;
 subscribeInvalidation:(listener:()=>void)=>()=>void;isHostActive:()=>boolean;
 personalComposer?:unknown;personalTaskOwner?:unknown;
 confirmPersonalDraft?:(preview:unknown)=>boolean|Promise<boolean>;
 protectedProjectProcessActivationReceipt?:unknown;
}):Promise<Readonly<{request(verb:string,input?:unknown):Promise<unknown>;dispose():void}>>;

/** Native-only admission of the immutable original receipt from the verified installed dist. */
export function readInstalledProtectedProjectProcessActivation(distRoot:string):unknown|null;
