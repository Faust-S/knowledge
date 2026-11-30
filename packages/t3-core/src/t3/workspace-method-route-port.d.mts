import type { WorkspaceMethodStageReader,WorkspaceMethodReaderSelection } from './workspace-method-stage-reader.mjs';
export type WorkspaceMethodCatalogRow=Readonly<{projectId:string;name:string;workCount:number}>;
export type WorkspaceMethodCatalog=Readonly<{workspaceId:string;contextEpoch:string;methods:readonly WorkspaceMethodCatalogRow[]}>;
export type WorkspaceMethodRouteSelection=WorkspaceMethodReaderSelection&Readonly<{
 contextEpoch:string;personal:boolean;stages:readonly Readonly<{stepId:string;name:string;actor:'human'|'agent'|'program'}>[];
 tasks:readonly Readonly<{taskId:string;title:string}>[];
}>;
export interface WorkspaceMethodRoutePort{
 listMethods(workspaceId:string):Promise<WorkspaceMethodCatalog>;
 selectMethod(input:{workspaceId:string;projectId:string;contextEpoch:string}):Promise<WorkspaceMethodRouteSelection>;
 reader:WorkspaceMethodStageReader;
}
export const WORKFLOW_ROUTE_READER_METHODS:readonly string[];
export const WORKFLOW_ROUTE_VERBS:readonly string[];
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
