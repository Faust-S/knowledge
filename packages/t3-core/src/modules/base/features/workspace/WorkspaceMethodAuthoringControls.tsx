import {useEffect,useMemo,useRef,useState} from "react";
import type {KernelFacade} from "../../../../workspace-contract";
import type {WorkspaceMethodAuthoringBinding} from "./WorkspaceMethodRouteSelection";
import type {WorkspaceMethodRoutePort} from "../../../../t3/workspace-method-route-port.mjs";
import type {WorkspaceMethodReaderSelection} from "../../../../t3/workspace-method-stage-reader.mjs";
import {describeWorkspaceMethodSourceInputs,type WorkspaceMethodDraft} from "./workspace-project-method.mjs";

type Basis=WorkspaceMethodReaderSelection["expected"];
type Owner=NonNullable<WorkspaceMethodRoutePort["authoring"]>;
type Scope={workspaceId:string;profileId:string;kernel:KernelFacade|undefined;port:WorkspaceMethodRoutePort|undefined};
type Opened={projectId:string;expected:Basis;draft:WorkspaceMethodDraft};
type AttemptInput={projectId:string;draft:WorkspaceMethodDraft;operationId:string;knowledgeAt:string;expected?:Basis;excludeWorkIds?:string[]};
type Attempt={kind:"create"|"revision";input:AttemptInput}|{kind:"resume";input:{projectId:string}};
type Preview={draft:WorkspaceMethodDraft;expected:Basis;counts:{create:number;revise:number;keep:number;releaseReview:number};removed:readonly {workId:string}[];state:string;exclusionsAccepted:boolean};
type Progress={state:string;canResume:boolean;canAbandon?:boolean};
type State={scope:Scope;opened:Opened|null;preview:Preview|null;pending:Attempt|null;progress:Progress|null;notice:string;error:string;busy:boolean;recoveryChecked:boolean;recovered:boolean};
const clean=(scope:Scope):State=>({scope,opened:null,preview:null,pending:null,progress:null,notice:"",error:"",busy:false,recoveryChecked:!scope.port?.recovery,recovered:false});
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const validRef=(r:any)=>!!r&&typeof r.family==="string"&&typeof r.objectId==="string"&&typeof r.recordId==="string"&&Number.isSafeInteger(r.revision)&&r.revision>0;
const check=(ok:unknown)=>{if(!ok)throw Error("T3_METHOD_AUTHORING_RESPONSE_INVALID");};
const code=(error:unknown)=>error&&typeof error==="object"&&"code" in error?String(error.code):"";
const btn="min-h-[44px] px-3 py-1.5 rounded border border-slate-700 text-xs disabled:opacity-40";
function operationId(){
 const bytes=new Uint8Array(16);globalThis.crypto.getRandomValues(bytes);
 return Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
}
function readOpened(raw:any,workspaceId:string,projectId:string):Opened{
 check(raw?.workspaceId===workspaceId&&raw.projectId===projectId&&raw.draft?.projectId===projectId&&
  raw.executionAuthority===false&&validRef(raw.expected?.projectRef)&&Array.isArray(raw.expected?.workRefs)&&
  raw.expected.workRefs.length===raw.draft?.steps?.length&&raw.expected.workRefs.every(validRef));
 describeWorkspaceMethodSourceInputs({workspaceId,draft:raw.draft});
 return {projectId,draft:structuredClone(raw.draft),expected:structuredClone(raw.expected)};
}

function readRetainedAttempt(raw:any,workspaceId:string):Attempt|null{
 check(raw?.sourceWorkspaceId===workspaceId&&/^[a-f0-9]{64}$/.test(raw.digest??"")&&Object.hasOwn(raw,"attempt"));
 if(raw.attempt===null)return null;
 const {kind,input}=raw.attempt;
 check((kind==="create"||kind==="revision")&&input&&typeof input.projectId==="string"&&
  /^[A-Za-z0-9_-]{1,128}$/.test(input.operationId??"")&&typeof input.knowledgeAt==="string"&&
  input.draft?.projectId===input.projectId);
 if(kind==="revision")check(validRef(input.expected?.projectRef)&&Array.isArray(input.expected?.workRefs)&&
  input.expected.workRefs.every(validRef)&&(!Object.hasOwn(input,"excludeWorkIds")||
  Array.isArray(input.excludeWorkIds)&&input.excludeWorkIds.every((id:unknown)=>typeof id==="string")));
 describeWorkspaceMethodSourceInputs({workspaceId,draft:input.draft});
 return structuredClone(raw.attempt);
}

// Original native SessionRuntime optionally retains the submitted editor
// request across restart. The original owner alone persists Project/Work.
// Restoring the request never executes it; no browser-side persistence.
export function useWorkspaceMethodAuthoring({workspaceId,profileId,kernel,binding,draft,adopt}:{
 workspaceId:string;profileId:string;kernel?:KernelFacade;binding?:WorkspaceMethodAuthoringBinding;
 draft:WorkspaceMethodDraft|null;adopt:(draft:WorkspaceMethodDraft)=>void;
}){
 const port=binding?.port;
 const scope=useMemo<Scope>(()=>({workspaceId,profileId,kernel,port}),[workspaceId,profileId,kernel,port]);
 const live=useRef<Scope|null>(scope);live.current=scope;
 const inFlight=useRef<Scope|null>(null);
 const [state,setState]=useState<State>(()=>clean(scope));
 const current=state.scope===scope?state:clean(scope);
 const update=(patch:Partial<Omit<State,"scope">>)=>setState(old=>({...((old.scope===scope)?old:clean(scope)),...patch}));
 useEffect(()=>{live.current=scope;return()=>{if(live.current===scope)live.current=null;};},[scope]);
 const owner=port?.authoring;
 const recovery=port?.recovery;
 const [recoveryRetry,setRecoveryRetry]=useState(0);
 useEffect(()=>{
  if(!port?.recovery)return;
  let active=true;
  const valid=()=>active&&live.current===scope;
  setState(old=>({...((old.scope===scope)?old:clean(scope)),recoveryChecked:false,error:""}));
  void (async()=>{
   try{
    const catalog=await port.listMethods(workspaceId);if(!valid())return;
    check(catalog.workspaceId===workspaceId&&typeof catalog.contextEpoch==="string"&&catalog.contextEpoch.length>0);
    const raw=await port.recovery!.readPendingMethod({workspaceId,contextEpoch:catalog.contextEpoch});
    if(!valid())return;
    const pending=readRetainedAttempt(raw,workspaceId);
    setState(old=>({...((old.scope===scope)?old:clean(scope)),pending,recovered:pending!==null,recoveryChecked:true,
     progress:null,error:"",notice:""}));
   }catch{
    if(valid())setState(old=>({...((old.scope===scope)?old:clean(scope)),error:"Не удалось проверить незавершённое сохранение. Повторите проверку."}));
   }
  })();
  return()=>{active=false;};
 },[scope,recoveryRetry]);
 const base=current.opened?.projectId===draft?.projectId?current.opened:null;
 const preview=current.preview&&base&&same(current.preview.expected,base.expected)&&same(current.preview.draft,draft)?current.preview:null;
 const locked=current.busy||current.pending!==null||!current.recoveryChecked;
 const dirty=!!draft&&(base?!same(draft,base.draft):!!(draft.name||draft.objective||draft.materials.length||draft.steps.some(s=>s.name||s.instruction)));
 const run=async(action:(owner:Owner,context:{workspaceId:string;contextEpoch:string},valid:()=>boolean)=>Promise<void>)=>{
  if(!owner||!port||!current.recoveryChecked||inFlight.current===scope||live.current!==scope)return;
  inFlight.current=scope;const valid=()=>live.current===scope;
  update({busy:true,error:"",notice:""});
  try{
   const catalog=await port.listMethods(workspaceId);if(!valid())return;
   check(catalog.workspaceId===workspaceId&&typeof catalog.contextEpoch==="string"&&catalog.contextEpoch.length>0);
   await action(owner,{workspaceId,contextEpoch:catalog.contextEpoch},valid);
  }catch(error){
   if(valid())update({error:code(error)==="METHOD_MATERIAL_REVIEW_REQUIRED"?"Материалы изменились. Проверьте актуальные редакции.":
    "Не удалось подтвердить операцию. Если сохранение уже отправлено, сначала проверьте его результат."});
  }finally{
   if(inFlight.current===scope)inFlight.current=null;
   if(valid())update({busy:false});
  }
 };
 const accept=async(raw:any,projectId:string,valid:()=>boolean,saved:boolean)=>{
  if(!valid())return;
  const opened=readOpened(raw,workspaceId,projectId);
  adopt(opened.draft);
  update({opened,preview:null,pending:null,recovered:false,progress:null,error:"",
   notice:saved?"Методика сохранена. Исходные редакции подтверждены.":"Открыта сохранённая методика."});
  if(saved&&binding){
   try{await binding.refreshSaved(projectId);}catch{/* saving was already confirmed */}
  }
 };
 const open=()=>{const projectId=binding?.selectedProjectId;if(!projectId||locked)return;
  void run(async(o,ctx,valid)=>accept(await o.openMethod({...ctx,projectId}),projectId,valid,false));
 };
 const inspectSelected=()=>{const projectId=binding?.selectedProjectId;if(!projectId||locked)return;
  void run(async(o,ctx,valid)=>{
   const progress=await o.inspectMethodCreation({...ctx,projectId});if(!valid())return;
   if(progress.state==="COMPLETE"){update({notice:"Сохранение подтверждено. Откройте выбранную методику, когда будете готовы заменить текущий черновик."});return;}
   update({pending:{kind:"resume",input:{projectId}},progress:{state:progress.state,canResume:progress.resumeCandidate===true},
    notice:"Проверены исходные записи незавершённой методики."});
  });
 };
 const prepareRevision=()=>{if(!base||!draft||locked)return;const snapshot=structuredClone(draft);
  void run(async(o,ctx,valid)=>{
   const result=await o.previewMethodRevision({...ctx,projectId:snapshot.projectId,draft:snapshot,expected:base.expected});if(!valid())return;
   check(result?.workspaceId===workspaceId&&result.projectId===snapshot.projectId&&same(result.baseRevisionSet,base.expected)&&
    result.counts&&["create","revise","keep","releaseReview"].every(k=>Number.isSafeInteger(result.counts[k])&&result.counts[k]>=0)&&
    Array.isArray(result.removed)&&result.removed.every((row:any)=>typeof row.workId==="string"));
   update({preview:{draft:snapshot,expected:base.expected,counts:result.counts,removed:result.removed,
    state:result.state,exclusionsAccepted:false},notice:result.state==="UNCHANGED"?"Изменений нет.":""});
  });
 };
 const acknowledge=async(attempt:Attempt,ctx:{workspaceId:string;contextEpoch:string},valid:()=>boolean)=>{
  if(!recovery||attempt.kind==="resume"||!valid())return;
  const receipt:any=await recovery.acknowledgePendingMethod({...ctx,projectId:attempt.input.projectId,operationId:attempt.input.operationId});
  if(valid())check(receipt?.cleared===true);
 };
 const dispatch=async(attempt:Attempt,o:Owner,ctx:{workspaceId:string;contextEpoch:string},valid:()=>boolean)=>{
  if(!valid())return;
  update({pending:attempt,progress:null,notice:""});
  const input={...ctx,...attempt.input};
  const result=attempt.kind==="create"?await o.createMethod(input):attempt.kind==="revision"?await o.applyMethodRevision(input):await o.resumeMethodCreation(input);
  if(!valid())return;
  readOpened(result?.method,workspaceId,attempt.input.projectId);
  await acknowledge(attempt,ctx,valid);
  await accept(result?.method,attempt.input.projectId,valid,true);
 };
 const save=()=>{
  if(!draft||locked||!dirty)return;
  if(base&&(!preview||preview.state==="UNCHANGED"||(preview.removed.length>0&&!preview.exclusionsAccepted)))return;
  let snapshot:WorkspaceMethodDraft;
  try{snapshot=structuredClone(draft);describeWorkspaceMethodSourceInputs({workspaceId,draft:snapshot});}
  catch{update({error:"Заполните методику и проверьте структуру."});return;}
  const input:AttemptInput={projectId:snapshot.projectId,draft:snapshot,operationId:operationId(),knowledgeAt:new Date().toISOString()};
  if(base&&preview){input.expected=structuredClone(preview.expected);if(preview.removed.length)input.excludeWorkIds=preview.removed.map(row=>row.workId);}
  const attempt:Attempt={kind:base?"revision":"create",input};
  void run((o,ctx,valid)=>dispatch(attempt,o,ctx,valid));
 };
 const inspectPending=()=>{
  const attempt=current.pending;if(!attempt||current.busy||current.recovered)return;
  void run(async(o,ctx,valid)=>{
   const projectId=attempt.input.projectId;
   let result:any;
   if(attempt.kind==="revision")result=await o.inspectMethodRevision({...ctx,...attempt.input});
   else{
    try{result=await o.inspectMethodCreation({...ctx,projectId,...(attempt.kind==="create"?attempt.input:{})});}
    catch(error){
     if(valid()&&attempt.kind==="create"&&code(error)==="METHOD_SOURCE_CREATION_UNAVAILABLE"){
      // Only the exact retained creation request may be tried, explicitly;
      // original preflight still rejects existing incompatible history.
      update({progress:{state:"CREATION_NOT_OBSERVED",canResume:true},
       notice:"Первичная запись не подтверждена. Допустима проверка тем же запросом, без новой идентичности."});return;
     }
     throw error;
    }
   }
   if(!valid())return;
   if(result.state==="COMPLETE"||result.state==="UNCHANGED"){
    const raw=await o.openMethod({...ctx,projectId});if(!valid())return;
    const observed=readOpened(raw,workspaceId,projectId);
    const actual=[observed.expected.projectRef,...observed.expected.workRefs];
    check(Array.isArray(result.records));
    if(attempt.kind==="revision"){
     const refs=result.records.filter((row:any)=>row.state!=="EXCLUDED_RETAINED").map((row:any)=>row.targetRef);
     check(refs.length===actual.length&&refs.every(validRef)&&
      refs.every((ref:any)=>actual.some(row=>same(row,ref))));
    }else{
     const refs=result.records.filter((row:any)=>row.state==="CONFIRMED").map((row:any)=>row.recordId);
     check(refs.length===actual.length&&new Set(refs).size===actual.length&&
      actual.every(row=>row.revision===1&&refs.includes(row.recordId)));
    }
    await acknowledge(attempt,ctx,valid);
    await accept(raw,projectId,valid,true);return;
   }
   update({progress:{state:result.state,canResume:result.resumeCandidate===true},
    notice:result.resumeCandidate===true?"Исходные записи проверены. Можно продолжить точное сохранение.":
    "Продолжение не подтверждено. Проверьте материалы или конфликт редакций."});
  });
 };
 const resume=()=>{
  const attempt=current.pending;if(!attempt||current.busy||current.recovered||!current.progress?.canResume)return;
  // Reuse the complete original creation/revision request, including its
  // immutable operation identity; an explicit catalog recovery has its own
  // original resume operation.
  void run((o,ctx,valid)=>dispatch(attempt,o,ctx,valid));
 };
 const reviewAbandonment=()=>{
  const attempt=current.pending;if(!attempt||attempt.kind==="resume"||current.busy||current.recovered||!recovery?.abandonPendingMethod)return;
  void run(async(_o,ctx,valid)=>{
   const result:any=await recovery.abandonPendingMethod!({...ctx,projectId:attempt.input.projectId,
    operationId:attempt.input.operationId,confirm:false});
   if(!valid())return;
   check(typeof result?.abandonCandidate==="boolean");
   update({progress:{state:current.progress?.state??"REVIEW",canResume:current.progress?.canResume===true,
    canAbandon:result.abandonCandidate},notice:result.abandonCandidate?
    "В истории нет записей этого запроса. Его можно отменить без изменения проекта.":
    "В истории есть записи этого запроса. Отмена недоступна; требуется восстановление или разбор конфликта."});
  });
 };
 const abandon=()=>{
  const attempt=current.pending;if(!attempt||attempt.kind==="resume"||current.busy||!current.progress?.canAbandon||!recovery?.abandonPendingMethod)return;
  void run(async(o,ctx,valid)=>{
   // A revision cancellation returns to a current original method, never
   // treats a recovered revision draft as a new Project creation.
   const projectId=attempt.input.projectId;
   let latest:any=null;
   if(attempt.kind==="revision"){
    latest=await o.openMethod({...ctx,projectId});if(!valid())return;
    readOpened(latest,workspaceId,projectId);
   }
   const result:any=await recovery.abandonPendingMethod!({...ctx,projectId,
    operationId:attempt.input.operationId,confirm:true});
   if(!valid())return;
   check(result?.cleared===true&&result.resolution==="ABANDONED");
   if(latest)await accept(latest,projectId,valid,false);
   else update({pending:null,preview:null,recovered:false,progress:null,error:""});
   if(valid())update({notice:"Запрос отменён. Исходные записи не изменены."});
  });
 };
 const restore=()=>{
  const attempt=current.pending;
  if(!current.recovered||!attempt||attempt.kind==="resume"||live.current!==scope)return;
  adopt(structuredClone(attempt.input.draft));
  update({opened:null,preview:null,recovered:false,notice:"Запрос восстановлен. Проверьте исходные записи перед продолжением."});
 };
 const recoveryBanner=recovery&&!current.recoveryChecked?<div className="border border-slate-700 rounded p-2 space-y-2 text-xs">
  <p role={current.error?"alert":"status"}>{current.error||"Проверяется незавершённое сохранение методики…"}</p>
  {current.error&&<button type="button" className={btn} onClick={()=>setRecoveryRetry(n=>n+1)}>Повторить проверку сохранения</button>}
 </div>:current.recovered&&current.pending?<div className="border border-amber-900/60 rounded p-2 space-y-2 text-xs text-amber-200">
  <p role="status">Найден запрос сохранения с предыдущего запуска: {current.pending.input.projectId}. Работы автоматически не запускаются.</p>
  <button type="button" className={btn} onClick={restore}>{draft?"Восстановить запрос вместо черновика":"Восстановить запрос сохранения"}</button>
 </div>:null;
 if(!owner||!draft)return {controls:null,locked,recoveryBanner};
 const controls=<div className="space-y-2 border border-emerald-900/60 rounded p-2" aria-label="Сохранение методики">
  <div className="flex flex-wrap gap-2">
   {binding?.selectedProjectId&&<button type="button" className={btn} disabled={locked}
    onClick={open}>{dirty?"Открыть выбранную вместо черновика":"Открыть выбранную методику"}</button>}
   {binding?.selectedProjectId&&<button type="button" className={btn} disabled={locked}
    onClick={inspectSelected}>Проверить сохранение выбранной</button>}
   {base&&<button type="button" className={btn} disabled={locked||!dirty} onClick={prepareRevision}>Проверить изменения</button>}
   <button type="button" className={btn+" bg-emerald-900/40"} disabled={locked||!dirty||
    (!!base&&(!preview||preview.state==="UNCHANGED"||!!preview.removed.length&&!preview.exclusionsAccepted))}
    onClick={save}>{base?"Сохранить изменения":"Сохранить методику"}</button>
  </div>
  {base&&<p className="text-xs text-slate-400">Сохранённая редакция проекта: {base.expected.projectRef.revision}. Работ: {base.expected.workRefs.length}.</p>}
  {preview&&<div className="space-y-2 text-xs" data-testid="method-authoring-revision-preview">
   <p>Новых этапов: {preview.counts.create}. Изменяется: {preview.counts.revise}. Сохраняется без изменений: {preview.counts.keep}.</p>
   {!!preview.removed.length&&<label className="flex items-start gap-2">
    <input type="checkbox" checked={preview.exclusionsAccepted} disabled={locked}
     onChange={event=>update({preview:{...preview,exclusionsAccepted:event.target.checked}})}/>
    <span>Исключить {preview.removed.length} этапа из состава методики, сохранив исходные работы и историю.</span>
   </label>}
  </div>}
  {current.pending&&!current.recovered&&<div className="space-y-2 text-xs text-amber-200">
   <p>Подтверждение сохранения ожидается. {recovery?"Запрос сохранён в Agent.":"Черновик и идентификатор операции сохранены в текущем редакторе."} Не создавайте новую методику вместо проверки.</p>
   <div className="flex flex-wrap gap-2">
    <button type="button" className={btn} disabled={current.busy} onClick={inspectPending}>Проверить результат сохранения</button>
    {current.progress?.canResume&&<button type="button" className={btn} disabled={current.busy} onClick={resume}>Продолжить сохранение</button>}
    {recovery?.abandonPendingMethod&&current.pending.kind!=="resume"&&
      <button type="button" className={btn} disabled={current.busy} onClick={reviewAbandonment}>Проверить возможность отмены</button>}
    {current.progress?.canAbandon&&<button type="button" className={btn} disabled={current.busy} onClick={abandon}>Отменить запрос</button>}
   </div>
  </div>}
  {current.busy&&<p role="status" className="text-xs">Проверяется исходное хранилище…</p>}
  {current.notice&&<p role="status" className="text-xs text-emerald-200">{current.notice}</p>}
  {current.error&&current.recoveryChecked&&<p role="alert" className="text-xs text-rose-200">{current.error}</p>}
 </div>;
 return {controls,locked,recoveryBanner};
}
