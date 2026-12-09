import {useEffect,useRef,useState} from "react";
import type {WorkspaceMethodRoutePort,WorkspaceMethodRouteSource,WorkspaceMethodCatalog,WorkspaceMethodRouteSelection} from "../../../../t3/workspace-method-route-port.mjs";
import type {WorkspaceMethodWorkflowBinding} from "./WorkspaceMethodWorkflowPanel";
import {WorkspaceAtlasMaterials} from "./WorkspaceAtlasMaterials";

const button="min-h-[44px] px-3 py-1.5 rounded border border-slate-700 text-xs";
export type WorkspaceMethodAuthoringBinding=Readonly<{
 port:WorkspaceMethodRoutePort;
 selectedProjectId:string|null;
 refreshSaved:(projectId:string)=>Promise<void>;
}>;
type Scope={port:WorkspaceMethodRoutePort;workspaceId:string};
type Observation={scope:Scope;catalog:WorkspaceMethodCatalog};
type Selection={scope:Scope;value:WorkspaceMethodRouteSelection};
const same=(a:Scope|undefined|null,b:Scope|undefined|null)=>!!a&&!!b&&a.port===b.port&&a.workspaceId===b.workspaceId;
export function useWorkspaceMethodSelection(source:WorkspaceMethodRouteSource|null,workspaceId:string){
 // The route is below SignedSelectedWorkspaceGate. Observe availability here,
 // not before first-use Kernel creation. Fence late replies by source AND
 // Workspace. A revoked owner is never made available by a stale response.
 const deferred=source&&"resolveAvailable" in source?source:null;
 const [resolved,setResolved]=useState<{
  source:WorkspaceMethodRouteSource;workspaceId:string;attempt:number;port:WorkspaceMethodRoutePort|null;failed:boolean;
 }|null>(null);
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!deferred||!workspaceId)return;
  let active=true;
  setResolved(null);
  void deferred.resolveAvailable().then(port=>{
   if(active)setResolved({source:deferred,workspaceId,attempt:retry,port,failed:false});
  }).catch(()=>{
   if(active)setResolved({source:deferred,workspaceId,attempt:retry,port:null,failed:true});
  });
  return()=>{active=false};
 },[deferred,workspaceId,retry]);
 const observed=resolved?.source===source&&resolved?.workspaceId===workspaceId&&resolved?.attempt===retry?resolved:null;
 const port:WorkspaceMethodRoutePort|null=source&&!("resolveAvailable" in source)?source:
  observed?.port??null;
 const live=useRef<Scope|null>(null);
 live.current=port&&workspaceId?{port,workspaceId}:null;
 const sequence=useRef(0);
 const [catalog,setCatalog]=useState<Observation|null>(null),[selection,setSelection]=useState<Selection|null>(null);
 const [chosen,setChosen]=useState<Record<string,string>>({});
 const [requested,setRequested]=useState<{scope:Scope;projectId:string}|null>(null);
 const requestedId=same(requested?.scope,live.current)?requested!.projectId:null;
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const currentCatalog=same(catalog?.scope,live.current)?catalog!.catalog:null;
 const currentSelection=same(selection?.scope,live.current)?selection!.value:null;
 useEffect(()=>{
  sequence.current++;setCatalog(null);setSelection(null);setRequested(null);setChosen({});setBusy(false);setError("");
  return()=>{sequence.current++};
 },[port,workspaceId]);
 const run=async(action:(scope:Scope,valid:()=>boolean)=>Promise<void>)=>{
  const scope=live.current;if(!scope||busy)return;
  const token=++sequence.current,valid=()=>sequence.current===token&&same(scope,live.current);
  setBusy(true);setError("");
  try{await action(scope,valid);}
  catch{if(valid())setError("Не удалось подтвердить методику. Проверьте подключение рабочей области и обновите список.");}
  finally{if(valid())setBusy(false);}
 };
 const load=()=>run(async(scope,valid)=>{
  const value=await scope.port.listMethods(scope.workspaceId);
  if(!valid())return;
  if(value.workspaceId!==scope.workspaceId||typeof value.contextEpoch!=="string"||
    !Array.isArray(value.methods)||new Set(value.methods.map(row=>row.projectId)).size!==value.methods.length)
   throw Error("T3_METHOD_ROUTE_CATALOG_INVALID");
  setCatalog({scope,catalog:value});setSelection(null);setRequested(null);setChosen({});
 });
 const open=(projectId:string,refresh=false)=>run(async(scope,valid)=>{
  if(!currentCatalog||!currentCatalog.methods.some(row=>row.projectId===projectId))return;
  setRequested({scope,projectId});
  if(!refresh){setSelection(null);setChosen({});}
  const value=await scope.port.selectMethod({workspaceId:scope.workspaceId,projectId,contextEpoch:currentCatalog.contextEpoch});
  if(!valid())return;
  if(value.workspaceId!==scope.workspaceId||value.projectId!==projectId||
    value.contextEpoch!==currentCatalog.contextEpoch||!Array.isArray(value.stages)||!Array.isArray(value.tasks)||
    !Array.isArray(value.expected?.workRefs)||!value.expected?.projectRef||
    value.stages.length!==value.expected.workRefs.length)
   throw Error("T3_METHOD_ROUTE_SELECTION_INVALID");
  setSelection({scope,value});
  const taskIds=new Set(value.tasks.map(row=>row.taskId)),stepIds=new Set(value.stages.map(row=>row.stepId));
  setChosen(old=>refresh&&JSON.stringify(value.expected)===JSON.stringify(currentSelection?.expected)?
    Object.fromEntries(Object.entries(old).filter(([step,task])=>stepIds.has(step)&&taskIds.has(task))):{});
 });
 // Refresh the same catalog and exact selection after confirmed original
 // readback. A partial creation remains selectable for explicit recovery.
 const refreshSaved=(projectId:string)=>run(async(scope,valid)=>{
  const value=await scope.port.listMethods(scope.workspaceId);
  if(!valid())return;
  if(value.workspaceId!==scope.workspaceId||typeof value.contextEpoch!=="string"||
    !Array.isArray(value.methods)||!value.methods.some(row=>row.projectId===projectId))
   throw Error("T3_METHOD_ROUTE_CATALOG_INVALID");
  setCatalog({scope,catalog:value});setRequested({scope,projectId});setSelection(null);setChosen({});
  const selected=await scope.port.selectMethod({workspaceId:scope.workspaceId,projectId,contextEpoch:value.contextEpoch});
  if(!valid())return;
  if(selected.workspaceId!==scope.workspaceId||selected.projectId!==projectId||selected.contextEpoch!==value.contextEpoch||
   !Array.isArray(selected.expected?.workRefs)||!Array.isArray(selected.stages)||!Array.isArray(selected.tasks)||
   !selected.expected?.projectRef||selected.stages.length!==selected.expected.workRefs.length)
   throw Error("T3_METHOD_ROUTE_SELECTION_INVALID");
  setSelection({scope,value:selected});
 });
 const authoring:WorkspaceMethodAuthoringBinding|undefined=port?.authoring?{
  port,selectedProjectId:requestedId,refreshSaved,
 }:undefined;
 const binding:WorkspaceMethodWorkflowBinding|undefined=port&&currentSelection?{
   workspaceId,projectId:currentSelection.projectId,expected:currentSelection.expected,
   contextEpoch:currentSelection.contextEpoch,reader:port.reader,
   ...(currentSelection.personal?{personalResultSelections:currentSelection.stages.flatMap(row=>
     chosen[row.stepId]?[{stepId:row.stepId,taskId:chosen[row.stepId]}]:[])}:{})
 }:undefined;
 const control=port&&workspaceId?<section className="p-3 border border-slate-700 rounded mb-3 space-y-2" aria-label="Методики проектов">
  <div className="flex flex-wrap items-center gap-2"><strong className="text-sm">Методики проектов</strong>
   {port.methodCatalogAvailable!==false&&<button type="button" className={button} disabled={busy} onClick={()=>void load()}>{currentCatalog?"Обновить список":"Открыть методики"}</button>}
  </div>
  {port.methodCatalogAvailable===false?<p role="status" className="text-xs text-slate-300">Методики недоступны в текущей поставке T3. Сохранённые методики не загружены.</p>:
   !port.authoring&&<p role="status" className="text-xs text-slate-300">Сохранение методик недоступно. Сохранённые методики можно открывать.</p>}
  {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
  {(currentCatalog||port.materialScope?.workspaceId===workspaceId&&port.methodCatalogAvailable===false)&&
   (port.atlasTaskMaterials||port.atlasGraphMaterials)&&port.atlasMaterials&&<WorkspaceAtlasMaterials
   key={workspaceId+":"+(currentCatalog?.contextEpoch??port.materialScope!.contextEpoch)} port={port} workspaceId={workspaceId}
   contextEpoch={currentCatalog?.contextEpoch??port.materialScope!.contextEpoch}/>}
  {currentCatalog&&currentCatalog.methods.length===0&&<p className="text-xs">В этой рабочей области ещё нет сохранённых методик.</p>}
  {!!currentCatalog?.methods.length&&<div className="flex flex-wrap items-center gap-2">
   <label className="text-sm">Проект <select className="bg-slate-950 border border-slate-700 rounded min-h-[44px] px-2" value={requestedId??""} disabled={busy}
    onChange={e=>{const id=e.target.value;if(id)void open(id);else{sequence.current++;setRequested(null);setSelection(null);setChosen({});}}}>
    <option value="">Выберите проект</option>
    {currentCatalog.methods.map(row=><option key={row.projectId} value={row.projectId}>{row.name} ({row.workCount})</option>)}
   </select></label>
   {currentSelection&&<button type="button" className={button} disabled={busy} onClick={()=>void open(currentSelection.projectId,true)}>Обновить задачи и методику</button>}
  </div>}
  {currentSelection?.personal&&<details className="text-sm"><summary>Принятые задачи по этапам</summary>
   <p className="text-xs text-slate-400 my-2">Выберите результат конкретного этапа. Перед использованием Agent проверит его исходные материалы.</p>
   {currentSelection.taskCatalogUnavailable?<p role="status" className="text-xs">Методика открыта, но список принятых задач сейчас недоступен. Обновите его, чтобы выбрать результат.</p>:
    !currentSelection.tasks.length&&<p className="text-xs">Принятых задач пока нет.</p>}
   {currentSelection.stages.filter(row=>row.actor==="agent").map(row=><label className="block my-2 text-xs" key={row.stepId}>
    {row.name}
    <select aria-label={"Принятая задача: "+row.name} className="block w-full bg-slate-950 border border-slate-700 rounded px-2 min-h-[44px]" disabled={busy||currentSelection.taskCatalogUnavailable===true} value={chosen[row.stepId]??""}
      onChange={e=>setChosen(old=>({...old,[row.stepId]:e.target.value}))}>
     <option value="">Не выбрана</option>
     {currentSelection.tasks.filter(task=>!Object.entries(chosen).some(([step,id])=>step!==row.stepId&&id===task.taskId))
       .map(task=><option key={task.taskId} value={task.taskId}>{task.title}</option>)}
    </select>
   </label>)}
  </details>}
 </section>:null;
 // A deferred native source is a real product entry even if its original
 // owner is currently absent. Do not confuse unavailable with an empty
 // catalog, expose an unverified port, or change the unsigned site shell.
 const connection=deferred&&workspaceId&&!port?<section className="p-3 border border-slate-700 rounded mb-3 space-y-2" aria-label="Методики проектов">
  <strong className="text-sm">Методики проектов</strong>
  {!observed?<p role="status" className="text-xs text-slate-300">Проверяем подключение методик…</p>:
   <>
    <p role={observed.failed?"alert":"status"} className="text-xs">{observed.failed?
      "Не удалось подключить методики выбранной Workspace.":
      "Методики недоступны в текущей рабочей области. Сохранённые методики не загружены."}</p>
    <button type="button" className={button} onClick={()=>setRetry(n=>n+1)}>Проверить подключение методик</button>
   </>}
 </section>:null;
 return {binding,authoring,control:control??connection};
}
