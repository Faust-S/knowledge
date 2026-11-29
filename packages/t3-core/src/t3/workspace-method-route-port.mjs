// Only original public StageReader operations cross the existing Host.
export const WORKFLOW_ROUTE_READER_METHODS=Object.freeze([
 'overview','inspect','compareCreation','compareOrigin','previewHandoff','inspectMaterialEvidence',
 'createAlternative','recoverAlternative','reopenSavedAlternative',
 'createPersonalDraft','recoverPersonalDraft','inspectPersonalTask','recoverPersonalTask',
 'prepareCorporateTaskReference','inspectCorporateTaskReference','recoverCorporateTaskReference',
 'previewContinuation','recoverContinuation',
]);
export const WORKFLOW_ROUTE_VERBS=Object.freeze(['available','listMethods','selectMethod',...WORKFLOW_ROUTE_READER_METHODS]);
export function createWorkspaceMethodRoutePort(request,availability){
 if(typeof request!=='function'||availability?.available!==true||
   !Array.isArray(availability.methods)||new Set(availability.methods).size!==availability.methods.length||
   !availability.methods.every(name=>WORKFLOW_ROUTE_READER_METHODS.includes(name))||
   !['overview','inspect','previewHandoff','previewContinuation','recoverContinuation'].every(name=>availability.methods.includes(name)))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 return Object.freeze({
  listMethods:workspaceId=>request('listMethods',{workspaceId}),
  selectMethod:input=>request('selectMethod',input),
  reader:Object.freeze(Object.fromEntries(availability.methods.map(name=>[name,input=>request(name,input)]))),
 });
}
