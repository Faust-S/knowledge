// Exact immutable management-analysis business document contract.
// Shared by the original native publisher and the recipient Workspace projection.
// No signature, grant, acceptance decision, or transport acknowledgement is inferred here.
export const ORIGINAL_MANAGEMENT_ANALYSIS_SCHEMA='iwxa.t3.management-analysis';
export const MANAGEMENT_DOCUMENT='IWXA_T3_MANAGEMENT_ANALYSIS_DOCUMENT/1';
export const MANAGEMENT_RECORD='IWXA_T3_MANAGEMENT_ANALYSIS_RECORD/1';
export const MANAGEMENT_EVENT='iwxa.company.management-analysis.published';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const fail=code=>{throw Object.assign(Error(code),{code});};
const requireThat=(ok,code)=>{if(!ok)fail(code);};
const eq=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
export const managementIdentityKeys=Object.freeze(['organizationId','workspaceId','personId','submissionId','agentTaskId','objectiveSha256','resultId']);
export const managementKeyParts=d=>[d.organizationId,d.workspaceId,d.personId,d.submissionId];
export const validManagementSources=rows=>Array.isArray(rows)&&rows.length<=8&&rows.every(r=>r&&Object.keys(r).length===2&&hex(r.packageSha256)&&hex(r.previewDigest))&&new Set(rows.map(r=>r.packageSha256)).size===rows.length;
export function acceptedCompanyArtifactId(row){
  let value;
  try{value=JSON.parse(row.result);}catch{fail('T3_COMPANY_ACCEPTED_COMPLETE_RESULT_REQUIRED');}
  const artifactId=value?.origin?.agent_result_id;
  requireThat(value?.schema==='IWXA_T3_COMPANY_ACCEPTED_RESULT/1'&&
    typeof artifactId==='string'&&/^RES-[A-Za-z0-9_-]+$/.test(artifactId)&&id(artifactId)&&
    value.accepted_result?.result_id===artifactId&&
    value.human_review?.result_ref?.ref_id===artifactId&&
    value.human_review?.decision==='approve_draft'&&
    value.accepted_artifact?.result_ref?.ref_id===artifactId&&
    value.accepted_artifact?.acceptance_kind==='HUMAN_ACCEPTED_DRAFT'&&
    value.origin.agent_task_id===value.accepted_result.task_id&&
    value.origin.review_id===value.human_review.review_id&&
    value.origin.accepted_artifact_id===value.accepted_artifact.accepted_artifact_id&&
    hex(value.origin.agent_result_sha256)&&hex(value.origin.accepted_artifact_sha256)&&
    value.human_review.result_digest===value.origin.agent_result_sha256&&
    value.accepted_artifact.artifact_digest===value.origin.accepted_artifact_sha256,
    'T3_COMPANY_ACCEPTED_COMPLETE_RESULT_REQUIRED');
  return artifactId;
}
export function parseManagementDocument(text,selection){
  requireThat(typeof text==='string'&&text.length>0&&text.length<=2000000,'T3_MANAGEMENT_ANALYSIS_PUBLICATION_CONTENT_CHANGED');
  let doc;
  try{doc=JSON.parse(text);}catch{fail('T3_MANAGEMENT_ANALYSIS_PUBLICATION_CONTENT_CHANGED');}
  requireThat(doc?.schema===MANAGEMENT_DOCUMENT&&Object.keys(doc).length===11&&
    managementIdentityKeys.every(k=>Object.hasOwn(doc,k))&&eq(doc,selection,managementIdentityKeys)&&
    ['organizationId','workspaceId','personId','resultId'].every(k=>id(doc[k]))&&
    typeof doc.submissionId==='string'&&/^[a-f0-9]{32}$/.test(doc.submissionId)&&
    typeof doc.agentTaskId==='string'&&/^TASK-CHAT-[a-f0-9]{24}$/.test(doc.agentTaskId)&&hex(doc.objectiveSha256)&&
    typeof doc.objective==='string'&&doc.objective.trim()===doc.objective&&doc.objective.length>0&&doc.objective.length<=6000&&
    validManagementSources(doc.sources)&&
    (!Object.hasOwn(selection,'sources')||JSON.stringify(doc.sources)===JSON.stringify(selection.sources))&&
    typeof doc.acceptedResultText==='string'&&acceptedCompanyArtifactId({result:doc.acceptedResultText})===selection.resultId&&
    JSON.parse(doc.acceptedResultText).origin.agent_task_id===selection.agentTaskId,
    'T3_MANAGEMENT_ANALYSIS_PUBLICATION_ACCEPTED_RESULT_REQUIRED');
  return doc;
}
export function managementEvent(data,where){
  return {event_type:MANAGEMENT_EVENT,payload:{schema:MANAGEMENT_RECORD,objectId:where.object_id,
    organizationId:data.organizationId,workspaceId:data.workspaceId,personId:data.personId,
    submissionId:data.submissionId,agentTaskId:data.agentTaskId,resultId:data.resultId,
    objectiveSha256:data.objectiveSha256,contentSha256:data.contentSha256}};
}
