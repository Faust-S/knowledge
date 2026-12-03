import type { WorkspaceMethodStageReader,WorkspaceMethodReaderSelection } from './workspace-method-stage-reader.mjs';
export type WorkspaceMethodCatalogRow=Readonly<{projectId:string;name:string;workCount:number}>;
export type WorkspaceMethodCatalog=Readonly<{workspaceId:string;contextEpoch:string;methods:readonly WorkspaceMethodCatalogRow[]}>;
export type WorkspaceMethodRouteSelection=WorkspaceMethodReaderSelection&Readonly<{
 contextEpoch:string;personal:boolean;stages:readonly Readonly<{stepId:string;name:string;actor:'human'|'agent'|'program'}>[];
 tasks:readonly Readonly<{taskId:string;title:string}>[];
}>;
export type WorkspaceMethodAuthoringVerb='openMethod'|'createMethod'|'inspectMethodCreation'|'resumeMethodCreation'|
 'previewMethodRevision'|'inspectMethodRevision'|'applyMethodRevision';
export type AtlasMaterialSelection=Readonly<{workspaceId:string;contextEpoch:string;receiptId:string;data:Record<string,unknown>}>;
export type AtlasMaterialVerb='previewAtlasMaterial'|'saveAtlasMaterial'|'recoverAtlasMaterial';
export interface WorkspaceMethodRoutePort{
 atlasMaterials?:Readonly<{
  previewAtlasMaterial:(input:AtlasMaterialSelection)=>Promise<unknown>;
  saveAtlasMaterial:(input:AtlasMaterialSelection&Readonly<{expectedCandidateDigest:string;confirm:true}>)=>Promise<unknown>;
  recoverAtlasMaterial:(input:AtlasMaterialSelection)=>Promise<unknown>;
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
