// Only original public StageReader operations cross the existing Host.
export const WORKFLOW_ROUTE_READER_METHODS=Object.freeze([
 'overview','inspect','compareCreation','compareOrigin','previewHandoff','inspectMaterialEvidence',
 'createPersonalDraft','recoverPersonalDraft','inspectPersonalTask','recoverPersonalTask',
 'previewContinuation','recoverContinuation',
]);
export const WORKFLOW_ROUTE_AUTHORING_METHODS=Object.freeze([
 'openMethod','createMethod','inspectMethodCreation','resumeMethodCreation',
 'previewMethodRevision','inspectMethodRevision','applyMethodRevision',
]);
export const WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS=Object.freeze(['previewAtlasMaterial','saveAtlasMaterial','recoverAtlasMaterial']);
export const WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS=Object.freeze(['listAtlasMaterialTasks','listAcceptedAtlasMaterials']);
export const WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS=Object.freeze(['listAtlasMaterialGraphs','listAtlasGraphMaterials']);
export const WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS=Object.freeze(['listAtlasSavedMaterials']);
export const WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS=Object.freeze(['createAtlasMaterialDraft','recoverAtlasMaterialDraft']);
export function workflowRouteOutcomeUnknown(verb){
 if(verb==='createAtlasMaterialDraft')return 'T3_METHOD_DRAFT_OUTCOME_UNKNOWN';
 if(verb==='saveAtlasMaterial')return 'T3_ATLAS_MATERIAL_OUTCOME_UNKNOWN';
 return verb==='createPersonalDraft'?'T3_METHOD_DRAFT_OUTCOME_UNKNOWN':
  ['createMethod','resumeMethodCreation','applyMethodRevision'].includes(verb)?'T3_METHOD_SOURCE_OUTCOME_UNKNOWN':null;
}
export const WORKFLOW_ROUTE_RECOVERY_METHODS=Object.freeze(['readPendingMethod','acknowledgePendingMethod','abandonPendingMethod']);
export const WORKFLOW_ROUTE_VERBS=Object.freeze(['available','listMethods','selectMethod',...WORKFLOW_ROUTE_READER_METHODS,...WORKFLOW_ROUTE_AUTHORING_METHODS,...WORKFLOW_ROUTE_RECOVERY_METHODS,...WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS,...WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS,...WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS,...WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS,...WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS]);
export function createWorkspaceMethodRoutePort(request,availability){
 const materialOnly=availability?.methodCatalogAvailable===false;
 const scope=availability?.materialScope;
 if(typeof request!=='function'||availability?.available!==true||
   !Array.isArray(availability.methods)||new Set(availability.methods).size!==availability.methods.length||
   !availability.methods.every(name=>WORKFLOW_ROUTE_READER_METHODS.includes(name))||
   (materialOnly?(availability.methods.length!==0||!scope||Object.keys(scope).sort().join(',')!=='contextEpoch,workspaceId'||
      typeof scope.workspaceId!=='string'||!scope.workspaceId||typeof scope.contextEpoch!=='string'||!scope.contextEpoch||
      availability.authoring!==undefined||availability.durableRecovery!==undefined||!availability.atlasMaterials):
    !['overview','inspect','previewHandoff','previewContinuation','recoverContinuation'].every(name=>availability.methods.includes(name))))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const atlasMaterials=availability.atlasMaterials;
 if(atlasMaterials!==undefined&&(!Array.isArray(atlasMaterials)||
  atlasMaterials.length!==WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS.length||
  new Set(atlasMaterials).size!==atlasMaterials.length||
  !atlasMaterials.every(name=>WORKFLOW_ROUTE_ATLAS_MATERIAL_METHODS.includes(name))))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const atlasTaskMaterials=availability.atlasTaskMaterials;
 if(atlasTaskMaterials!==undefined&&(!atlasMaterials||!Array.isArray(atlasTaskMaterials)||
  atlasTaskMaterials.length!==WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS.length||
  new Set(atlasTaskMaterials).size!==atlasTaskMaterials.length||
  !atlasTaskMaterials.every(name=>WORKFLOW_ROUTE_ATLAS_TASK_MATERIAL_METHODS.includes(name))))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const atlasGraphMaterials=availability.atlasGraphMaterials;
 if(atlasGraphMaterials!==undefined&&(!atlasMaterials||!Array.isArray(atlasGraphMaterials)||
  atlasGraphMaterials.length!==WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS.length||
  new Set(atlasGraphMaterials).size!==atlasGraphMaterials.length||
  !atlasGraphMaterials.every(name=>WORKFLOW_ROUTE_ATLAS_GRAPH_MATERIAL_METHODS.includes(name))))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const atlasSavedMaterials=availability.atlasSavedMaterials;
 if(atlasSavedMaterials!==undefined&&(!atlasMaterials||!Array.isArray(atlasSavedMaterials)||
  atlasSavedMaterials.length!==1||atlasSavedMaterials[0]!==WORKFLOW_ROUTE_ATLAS_SAVED_MATERIAL_METHODS[0]))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const atlasMaterialDrafts=availability.atlasMaterialDrafts;
 if(atlasMaterialDrafts!==undefined&&(!atlasMaterials||!Array.isArray(atlasMaterialDrafts)||
  atlasMaterialDrafts.length!==WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS.length||
  new Set(atlasMaterialDrafts).size!==atlasMaterialDrafts.length||
  !atlasMaterialDrafts.every(name=>WORKFLOW_ROUTE_ATLAS_MATERIAL_DRAFT_METHODS.includes(name))))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 const authoring=availability.authoring;
 if(authoring!==undefined&&(!Array.isArray(authoring)||authoring.length!==WORKFLOW_ROUTE_AUTHORING_METHODS.length||
  new Set(authoring).size!==authoring.length||!authoring.every(name=>WORKFLOW_ROUTE_AUTHORING_METHODS.includes(name))))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 if(availability.durableRecovery!==undefined&&(availability.durableRecovery!==true||!authoring))
  throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 return Object.freeze({
  ...(materialOnly?{methodCatalogAvailable:false,materialScope:Object.freeze({...scope})}:{}),
  ...(availability.durableRecovery===true?{recovery:Object.freeze({
    readPendingMethod:input=>request('readPendingMethod',input),
    acknowledgePendingMethod:input=>request('acknowledgePendingMethod',input),
    abandonPendingMethod:input=>request('abandonPendingMethod',input),
  })}:{}),
  ...(atlasMaterials?{atlasMaterials:Object.freeze(Object.fromEntries(atlasMaterials.map(name=>[name,input=>request(name,input)])))}:{}),
  ...(atlasTaskMaterials?{atlasTaskMaterials:Object.freeze(Object.fromEntries(atlasTaskMaterials.map(name=>[name,input=>request(name,input)])))}:{}),
  ...(atlasGraphMaterials?{atlasGraphMaterials:Object.freeze(Object.fromEntries(atlasGraphMaterials.map(name=>[name,input=>request(name,input)])))}:{}),
  ...(atlasSavedMaterials?{atlasSavedMaterials:Object.freeze({listAtlasSavedMaterials:input=>request('listAtlasSavedMaterials',input)})}:{}),
  ...(atlasMaterialDrafts?{atlasMaterialDrafts:Object.freeze(Object.fromEntries(atlasMaterialDrafts.map(name=>[name,input=>request(name,input)])))}:{}),
  ...(authoring?{authoring:Object.freeze(Object.fromEntries(authoring.map(name=>[name,input=>request(name,input)])))}:{}),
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

// Do not observe native availability during AppShell bootstrap: on a clean
// install the original selected Workspace may not exist until the signed
// first-run gate has completed create/readback. Resolve only from the mounted
// Workspace route. This does not fabricate availability or cache an absent
// owner, and each resolution negotiates the exact original methods.
export function deferWorkspaceMethodRoutePort(request){
 if(typeof request!=='function')throw Object.assign(Error('T3_METHOD_ROUTE_PORT_INVALID'),{code:'T3_METHOD_ROUTE_PORT_INVALID'});
 return Object.freeze({async resolveAvailable(){
  let availability;
  try{availability=await request('available',{});}
  catch(error){
   if(['T3_D1_ORIGINAL_KERNEL_METHOD_FORBIDDEN','T3_METHOD_ROUTE_OWNER_UNAVAILABLE',
     'T3_D1_CONTROL_ROUTE_DENIED','CONTROL_OWNER_UNAVAILABLE'].includes(error?.code))return null;
   throw error;
  }
  if(availability?.available===false)return null;
  return createWorkspaceMethodRoutePort(request,availability);
 }});
}
