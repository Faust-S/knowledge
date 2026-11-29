/** Qualified Kernel candidate extension. This file does not change the
 * immutable accepted Runtime 1.3.0 snapshot or its service permissions.
 * Host negotiation alone does not grant signed subject access.
 */
export const PROTECTED_REVISION_READ = "t1.getObjectRevision" as const;
export type ProtectedRevisionReadOperation = typeof PROTECTED_REVISION_READ;
export type ProtectedRevisionSnapshot = {
  workspace_id: string;
  object_id: string;
  schema_id: string;
  schema_version: string;
  revision: number;
  event_id: string;
  record: {
    schema: "IWXA_T2_CANONICAL_RECORD_V1";
    family: string;
    objectId: string;
    recordId: string;
    revision: number;
    ownerId: "iwxa.project-process.owner";
    refs: {workspaceId: string; canonicalHeads?: Record<string, unknown>};
    [key: string]: unknown;
  };
  origin?: {
    workspace_id: string;
    record: ProtectedRevisionSnapshot["record"];
    transfers: {source_workspace_id: string; target_workspace_id: string; package_digest: string}[];
  };
};
export type ProtectedRevisionReader =
  (workspaceId: string, recordId: string) => Promise<ProtectedRevisionSnapshot | null>;

type RuntimeLike = {
  contract_version?: unknown;
  runtime_version?: unknown;
  granted_operations?: readonly string[];
  t1?: unknown;
};
export function negotiateProtectedRevisionRead(session: RuntimeLike):
  {surface: {getObjectRevision: ProtectedRevisionReader}} | null {
  if (session.contract_version !== "1.3.0" || session.runtime_version !== "0.3.6" ||
      !session.granted_operations?.includes(PROTECTED_REVISION_READ) ||
      !session.t1 || typeof session.t1 !== "object" ||
      typeof (session.t1 as {getObjectRevision?: unknown}).getObjectRevision !== "function")
    return null;
  return {surface: session.t1 as {getObjectRevision: ProtectedRevisionReader}};
}
