import type { WorkspaceMethodStageReader,WorkspaceMethodReaderSelection } from './workspace-method-stage-reader.mjs';
export type WorkspaceMethodCatalogRow=Readonly<{projectId:string;name:string;workCount:number}>;
export type WorkspaceMethodCatalog=Readonly<{workspaceId:string;contextEpoch:string;methods:readonly WorkspaceMethodCatalogRow[]}>;
export type WorkspaceMethodRouteSelection=WorkspaceMethodReaderSelection&Readonly<{
 contextEpoch:string;personal:boolean;stages:readonly Readonly<{stepId:string;name:string;actor:'human'|'agent'|'program'}>[];
 tasks:readonly Readonly<{taskId:string;title:string}>[];
 taskCatalogUnavailable?:true;
}>;
export type WorkspaceMethodAuthoringVerb='openMethod'|'createMethod'|'inspectMethodCreation'|'resumeMethodCreation'|
 'previewMethodRevision'|'inspectMethodRevision'|'applyMethodRevision';
export type AtlasAcceptedMaterialRef=Readonly<{taskId:string;snapshotId:string;sourcePath:string;sha256:string;receiptId:string}>;
export type AtlasGraphMaterialRef=Readonly<{executionId:string;nodeId:string;graphDigest:string;artifactDigest:string}>;
export type AtlasMaterialGraph=Readonly<{executionId:string;graphId:string;graphDigest:string}>;
export type AtlasSavedMaterialRef=Readonly<{objectId:string;receiptId:string;sha256:string}>;
export type AtlasSavedMaterialRow=Readonly<{source:AtlasSavedMaterialRef;title:string;savedAt:string}>;
export type AtlasSavedMaterialPage=Readonly<{workspaceId:string;offset:number;total:number;catalogDigest:string;materials:readonly AtlasSavedMaterialRow[]}>;
export type AtlasMaterialScope=Readonly<{workspaceId:string;contextEpoch:string}>;
export type AtlasMaterialSelection=AtlasMaterialScope&(Readonly<{receiptId:string;data:Record<string,unknown>}>|Readonly<{acceptedSource:AtlasAcceptedMaterialRef}>|Readonly<{graphSource:AtlasGraphMaterialRef}>|Readonly<{savedSource:AtlasSavedMaterialRef}>);
export type AtlasMaterialPreview=Readonly<{state:'READY_TO_SAVE'|'ALREADY_SAVED'|'OUTCOME_UNKNOWN';workspaceId:string;objectId:string;title:string;receiptId:string;sha256:string;atlasRevision:string;operation:string;candidateDigest:string;originalText?:string;currentPlanClaimed:false;requiresConfirmation:boolean}>;
export type AtlasMaterialReceipt=Readonly<{state:'SAVED'|'OUTCOME_UNKNOWN';workspaceId:string;objectId:string;revision?:number;originalKernelReadback:boolean;receiptId?:string;sha256?:string;currentPlanClaimed?:false}>;
export type AtlasMaterialDraftRequest=AtlasMaterialSelection&Readonly<{expectedCandidateDigest:string;expectedObjectId:string}>;
export type AtlasMaterialDraftReceipt=Readonly<{kind:'ATLAS_MATERIAL';workspaceId:string;objectId:string;receiptId:string;candidateDigest:string;agentWorkspaceId:string;draftDigest:string|null;state:'DRAFT_CONFIRMED'|'DRAFT_ALREADY_PRESENT'|'DRAFT_OCCUPIED'|'DRAFT_CHANGED'|'USER_CANCELLED'|'OUTCOME_UNKNOWN';draftSaved:boolean;taskCreated:false;executionPerformed:false;modelInvoked:false}>;
export type AtlasMaterialVerb='previewAtlasMaterial'|'saveAtlasMaterial'|'recoverAtlasMaterial';
export interface WorkspaceMethodRoutePort{
 methodCatalogAvailable?:false;
 materialScope?:AtlasMaterialScope;
 atlasSavedMaterials?:Readonly<{
  listAtlasSavedMaterials:(input:AtlasMaterialScope&{offset:number;expectedCatalogDigest?:string})=>Promise<AtlasSavedMaterialPage>;
 }>;
 atlasMaterialDrafts?:Readonly<{
  createAtlasMaterialDraft:(input:AtlasMaterialDraftRequest&Readonly<{confirm:true}>)=>Promise<AtlasMaterialDraftReceipt>;
  recoverAtlasMaterialDraft:(input:AtlasMaterialDraftRequest)=>Promise<AtlasMaterialDraftReceipt>;
 }>;
 atlasMaterials?:Readonly<{
  previewAtlasMaterial:(input:AtlasMaterialSelection)=>Promise<AtlasMaterialPreview>;
  saveAtlasMaterial:(input:AtlasMaterialSelection&Readonly<{expectedCandidateDigest:string;confirm:true}>)=>Promise<AtlasMaterialReceipt>;
  recoverAtlasMaterial:(input:AtlasMaterialSelection)=>Promise<AtlasMaterialReceipt>;
 }>;
 atlasTaskMaterials?:Readonly<{
  listAtlasMaterialTasks:(input:AtlasMaterialScope)=>Promise<{workspaceId:string;tasks:readonly {taskId:string;title:string}[]}>;
  listAcceptedAtlasMaterials:(input:AtlasMaterialScope&{taskId:string})=>Promise<{workspaceId:string;taskId:string;materials:readonly AtlasAcceptedMaterialRef[]}>;
 }>;
 atlasGraphMaterials?:Readonly<{
  listAtlasMaterialGraphs:(input:AtlasMaterialScope)=>Promise<{workspaceId:string;executions:readonly AtlasMaterialGraph[]}>;
  listAtlasGraphMaterials:(input:AtlasMaterialScope&{executionId:string;graphDigest:string})=>Promise<{workspaceId:string;executionId:string;graphDigest:string;materials:readonly AtlasGraphMaterialRef[]}>;
 }>;
 authoring?:Readonly<Record<WorkspaceMethodAuthoringVerb,(input:unknown)=>Promise<any>>>;
 recovery?:Readonly<{
  readPendingMethod:(input:{workspaceId:string;contextEpoch:string})=>Promise<unknown>;
  acknowledgePendingMethod:(input:{workspaceId:string;contextEpoch:string;projectId:string;operationId:string})=>Promise<unknown>;
  abandonPendingMethod?:(input:{workspaceId:string;contextEpoch:string;projectId:string;operationId:string;confirm:boolean})=>Promise<unknown>;
 }>;
 listMethods(workspaceId:string):Promise<WorkspaceMethodCatalog>;
 selectMethod(input:{workspaceId:string;projectId:string;contextEpoch:string}):Promise<WorkspaceMethodRouteSelection>;
 reader:WorkspaceMethodStageReader;
}
export const WORKFLOW_ROUTE_READER_METHODS:readonly string[];
export const WORKFLOW_ROUTE_VERBS:readonly string[];
export const WORKFLOW_ROUTE_AUTHORING_METHODS:readonly WorkspaceMethodAuthoringVerb[];
export const WORKFLOW_ROUTE_RECOVERY_METHODS:readonly string[];
export const WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS:readonly AtlasMaterialVerb[];
export const WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS:readonly ('listAtlasSavedMaterials')[];
export const WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS:readonly ('createAtlasMaterialDraft'|'recoverAtlasMaterialDraft')[];
export const WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS:readonly ('listAtlasMaterialTasks'|'listAcceptedAtlasMaterials')[];
export const WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS:readonly ('listAtlasMaterialGraphs'|'listAtlasGraphMaterials')[];
export function workflowRouteOutcomeUnknown(verb:string):string|null;
export function createWorkspaceMethodRoutePort(request:(verb:string,input:unknown)=>Promise<any>,
 availability:unknown):WorkspaceMethodRoutePort;

export function createNativeWorkflowRelayGate(options:{
 waitForRelay:()=>Promise<void>;isActive:()=>boolean;
 request:(verb:string,payload:Record<string,unknown>)=>Promise<any>;
}):(verb:string,payload?:Record<string,unknown>)=>Promise<any>;

export type WorkspaceMethodRouteSource=WorkspaceMethodRoutePort|Readonly<{
 resolveAvailable:()=>Promise<WorkspaceMethodRoutePort|null>;
}>;
export function deferWorkspaceMethodRoutePort(request:(verb:string,input:unknown)=>Promise<any>):WorkspaceMethodRouteSource;
