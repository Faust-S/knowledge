// Composition of the ORIGINAL T3 signed evaluator and the existing native
// personal credential. No enrollment, issuer, registry implementation, data
// storage or authorization bypass. A trusted installed owner supplies the
// already pinned descriptor and fresh signed state, never UI input.
import {digest,identifier} from './core.mjs';
import {createOriginalPersonalAccessCheck} from './original-personal-evaluator.mjs';
const deny=code=>{throw Object.assign(Error(code),{code,outcome:'DENIED'});};
const check=(ok,code)=>{if(!ok)deny(code);};
const OPERATIONS=Object.freeze({
  getWorkspace:['DATA','workspace.read'],
  getObject:['DATA','workspace.read'],
  listObjects:['DATA','workspace.read'],
  listEventsSince:['DATA','workspace.read'],
  getObjectRevision:['DATA','workspace.history.read'],
  listAssets:['DATA','asset.read'],
  getAsset:['DATA','asset.read'],
  createWorkspace:['ACTION','workspace.create'],
  putObject:['ACTION','object.write'],
  commitObjectGraph:['ACTION','object.write'],
});
export const ORIGINAL_PERSONAL_WORKSPACE_ACTIONS=Object.freeze({
  DATA:Object.freeze(['workspace.read','workspace.history.read','asset.read']),
  ACTION:Object.freeze(['workspace.create','object.write']),
});
export function createOriginalPersonalWorkspaceAccess({
  descriptor,readState,signProof,currentEpoch,isActive,createSignedAccessHostPort,clock=Date.now,
}={}){
  for(const fn of [readState,signProof,currentEpoch,isActive,createSignedAccessHostPort,clock])
    check(typeof fn==='function','T3_PERSONAL_WORKSPACE_OWNER_REQUIRED');
  check(descriptor&&typeof descriptor==='object'&&!Array.isArray(descriptor)&&
    Object.keys(descriptor).sort().join(',')===
    'actionGrantId,audience,dataGrantId,personId,purpose,realmId,roleId,workspaceId'&&
    descriptor.dataGrantId!==descriptor.actionGrantId,'T3_PERSONAL_WORKSPACE_DESCRIPTOR_INVALID');
  const d=Object.freeze(structuredClone(descriptor));
  for(const value of Object.values(d))identifier(value);
  const epoch=currentEpoch();
  check(Number.isSafeInteger(epoch)&&epoch>=0&&isActive()===true,'T3_PERSONAL_WORKSPACE_CONTEXT_CHANGED');
  const guard=()=>check(isActive()===true&&currentEpoch()===epoch,'T3_PERSONAL_WORKSPACE_CONTEXT_CHANGED');
  const verifyState=async()=>{
    guard();
    const state=await readState();
    guard();
    check(state?.policy?.environment==='PRODUCTION'&&state.policy.realmId===d.realmId,
      'T3_PERSONAL_WORKSPACE_ORIGINAL_STATE_REQUIRED');
    return state;
  };
  const evaluate=createOriginalPersonalAccessCheck({readState:verifyState,signProof:async input=>{
    guard();const proof=await signProof(input);guard();return proof;
  },clock});
  const ports=new Map();
  return operation=>{
    guard();
    const method=typeof operation==='string'&&operation.startsWith('t1.')?operation.slice(3):operation;
    if(typeof method!=='string'||!Object.hasOwn(OPERATIONS,method))return null;
    const [rightClass]=OPERATIONS[method];
    let port=ports.get(rightClass);
    if(!port){
      const context=Object.freeze({kind:'PERSONAL',context_id:'personal:'+digest([d.personId,d.workspaceId,epoch]).slice(0,48),
        actor_id:d.personId,principal_id:d.personId,role_id:d.roleId,
        grant_id:rightClass==='DATA'?d.dataGrantId:d.actionGrantId,
        realm_id:d.realmId,audience:d.audience,resource:d.workspaceId,workspace_id:d.workspaceId,
        purpose:d.purpose,organization_id:null,scope_revision:epoch});
      port=createSignedAccessHostPort({
        currentContext:()=>{guard();return context;},
        actionFor:operation=>{
          guard();const name=typeof operation==='string'&&operation.startsWith('t1.')?operation.slice(3):null;
          check(name&&Object.hasOwn(OPERATIONS,name)&&OPERATIONS[name][0]===rightClass,
            'T3_PERSONAL_WORKSPACE_OPERATION_DENIED');
          return OPERATIONS[name][1];
        },
        operationDigest:({operation,input,context:observed})=>{
          guard();check(digest(observed)===digest(context),'T3_PERSONAL_WORKSPACE_CONTEXT_CHANGED');
          check(input?.workspace_id===d.workspaceId,'T3_PERSONAL_WORKSPACE_SCOPE_MISMATCH');
          return digest({operation,input,context});
        },
        canonicalDigest:digest,personal:{check:evaluate},clock,
      });
      ports.set(rightClass,port);
    }
    return port;
  };
}
