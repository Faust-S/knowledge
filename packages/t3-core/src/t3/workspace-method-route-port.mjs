// Only original public StageReader operations cross the existing Host.
export const WORKFLOW_ROUTE_READER_METHODS=Object.freeze([
 'overview','inspect','compareCreation','compareOrigin','previewHandoff','inspectMaterialEvidence',
 'createPersonalDraft','recoverPersonalDraft','inspectPersonalTask','recoverPersonalTask',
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

// The original UI MessagePort is ready before the optional native Kernel
// relay. Wait only for Workflow requests, never the whole signed AppShell
// handshake or another owner. The trusted realm assigns waitForRelay before
// its next MessagePort event. No retries or authorization are provided here.
export function createNativeWorkflowRelayGate({waitForRelay,isActive,request}={}){
 const fail=()=>{throw Object.assign(Error('T3_METHOD_ROUTE_CONTEXT_CHANGED'),{code:'T3_METHOD_ROUTE_CONTEXT_CHANGED'});};
 if(typeof waitForRelay!=='function'||typeof isActive!=='function'||typeof request!=='function')
  throw Object.assign(Error('T3_METHOD_ROUTE_OWNER_REQUIRED'),{code:'T3_METHOD_ROUTE_OWNER_REQUIRED'});
 return async (verb,payload={})=>{
  if(isActive()!==true)fail();
  await waitForRelay();
  if(isActive()!==true)fail();
  return request(verb,payload);
 };
}
