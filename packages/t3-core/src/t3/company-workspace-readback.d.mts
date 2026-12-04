import type {KernelFacade} from '../workspace-contract';
import type {PreviewObjectRow} from '../kernel-client/contracts/runtime-1.3.0';
export const COMPANY_WORK_SCHEMA:string;
export interface CompanyWorkReadbackRecord {
  readonly objectId:string;readonly eventId:string;
  readonly organizationId:string;readonly workspaceId:string;readonly executorId:string;
  readonly taskId:string;readonly taskRevisionId:string;readonly taskPackageSha256:string;
  readonly artifactId:string;readonly kind:'TASK'|'DRAFT'|'DOCUMENT'|'RESULT'|'HISTORY';
  readonly mimeType:string;readonly sha256:string;readonly text:string;
}
export interface ManagementAnalysisReadbackRecord {
  readonly objectId:string;readonly eventId:string;readonly organizationId:string;readonly workspaceId:string;
  readonly personId:string;readonly submissionId:string;readonly agentTaskId:string;readonly resultId:string;
  readonly objectiveSha256:string;readonly contentSha256:string;readonly sourceCount:number;readonly title:string;readonly text:string;
}
export interface CompanyWorkspaceReadback {
  readonly workspaceId:string;readonly originalKernelReadback:true;
  readonly checkedImportedObjects:number|null;
  readonly records:readonly CompanyWorkReadbackRecord[];
  readonly taskScopeDigest?:string;
  readonly managementAnalyses?:readonly ManagementAnalysisReadbackRecord[];
  readonly signedReceiptVerified:false;
}
export function isInstalledCompanyExchange(kernel:KernelFacade,signedWorkspaceScope:boolean):boolean;
export function companyWorkRecordKeyParts(data:Record<string,unknown>):unknown[];
export function companyWorkEventPayload(data:Record<string,unknown>,objectId:string):Record<string,unknown>;
export function readOriginalCompanyWorkspace(input:{
  kernel:KernelFacade;workspaceId:string;expectedRows?:readonly PreviewObjectRow[]|null;
  organizationId?:string|null;
}):Promise<CompanyWorkspaceReadback>;

export interface CompanyManagementTaskBinding {
  readonly taskId:string;readonly executorId:string;readonly taskRevisionId:string;readonly taskPackageSha256:string;
}
export function readOriginalCompanyManagementTaskWorkspace(input:{
  kernel:Pick<KernelFacade,'sessionInfo'|'hasOperation'|'getWorkspace'|'getObject'|'listEventsSince'>;
  organizationId:string;workspaceId:string;actorId:string;registryDigest:string;
  taskBindings:readonly CompanyManagementTaskBinding[];
}):Promise<CompanyWorkspaceReadback & Readonly<{taskScopeDigest:string}>>;

export interface CompanyTaskMaterialChoice {
  readonly kind:'DRAFT'|'DOCUMENT'|'HISTORY';readonly artifactId:string;readonly sha256:string;
}
export interface CompanyTaskMaterialEvidence {
  readonly record:CompanyWorkReadbackRecord;
  readonly evidence:{readonly object:unknown;readonly events:readonly unknown[]};
}
export function readOriginalCompanyTaskMaterialSelection(input:{
  kernel:Pick<KernelFacade,'sessionInfo'|'hasOperation'|'getWorkspace'|'getObject'|'listEventsSince'>;
  organizationId:string;workspaceId:string;executorId:string;taskId:string;
  taskRevisionId:string;taskPackageSha256:string;taskSha256:string;
  materials:readonly CompanyTaskMaterialChoice[];
}):Promise<Readonly<CompanyManagementTaskBinding & {
  organizationId:string;workspaceId:string;task:CompanyTaskMaterialEvidence;
  selected:readonly CompanyTaskMaterialEvidence[];selectionDigest:string;
  originalKernelReadback:true;signedReceiptVerified:false;
}>>;

export function completeCompanyMergePlan(preview:unknown,plan:unknown,workspaceId:string):boolean;
export function validateCompanyMergeReceipt(preview:unknown,plan:unknown,receipt:unknown):readonly string[];

export function readOriginalCompanyTaskRecords(input:{
  kernel:Pick<KernelFacade,'sessionInfo'|'hasOperation'|'getWorkspace'|'getObject'|'listEventsSince'>;
  organizationId:string;workspaceId:string;executorId:string;taskId:string;
  taskRevisionId:string;taskPackageSha256:string;selectedResultObjectId?:string|null;
}):Promise<Readonly<{
  organizationId:string;workspaceId:string;executorId:string;taskId:string;
  taskRevisionId:string;taskPackageSha256:string;originalKernelReadback:true;
  signedReceiptVerified:false;task:CompanyWorkReadbackRecord|null;
  results:readonly CompanyWorkReadbackRecord[];
  selectedEvidence?:Readonly<{object:unknown;events:readonly unknown[]}>;
}>>;

export type CompanyManagementStatus='REVISION_REVIEW'|'TASK_MISSING'|'RESULT_PRESENT'|'TASK_PRESENT';
export interface CompanyManagementQueueQuery {
  organizationId:string;workspaceId:string;offset?:number;filter?:'ALL'|CompanyManagementStatus;
  executorId?:string|null;executorOffset?:number;taskId?:string|null;recordOffset?:number;analysisOffset?:number;
  expectedSourceDigest?:string|null;
}
export function projectCompanyManagementQueue(readback:CompanyWorkspaceReadback,input:CompanyManagementQueueQuery):Promise<Readonly<{
  schema:'IWXA_T3_COMPANY_MANAGEMENT_QUEUE/1';organizationId:string;workspaceId:string;sourceDigest:string;taskScopeDigest?:string;
  originalKernelReadback:true;signedReceiptVerified:false;completeOrganizationInventory:false;executionStateVerified:false;
}&({status:'SOURCE_CHANGED'}|{status:'CURRENT_LOCAL_READBACK';counts:Readonly<Record<string,number>>;
  filter:string;executorId:string|null;offset:number;pageSize:number;matchingTasks:number;
  rows:readonly Readonly<{taskId:string;executorId:string|null;status:CompanyManagementStatus;title:string;
    taskCount:number;resultCount:number;recordCount:number;variantCount:number;
    taskRevisionId:string|null;taskPackageSha256:string|null}>[];
  executorOffset:number;executorTotal:number;
  executors:readonly Readonly<{executorId:string;observedTasks:number;resultPresent:number;needsEvidenceReview:number}>[];
  managementAnalyses:Readonly<{total:number;offset:number;rows:readonly Readonly<{objectId:string;eventId:string;personId:string;
    agentTaskId:string;resultId:string;contentSha256:string;sourceCount:number;title:string;titleTruncated:boolean}>[]}>;
  selected:null|Readonly<{taskId:string;recordOffset:number;totalRecords:number;records:readonly Readonly<{
    objectId:string;eventId:string;executorId:string;taskRevisionId:string;taskPackageSha256:string;
    kind:CompanyWorkReadbackRecord['kind'];artifactId:string;sha256:string;excerpt:string;textTruncated:boolean;
  }>[]}>})>>;
