import {useEffect,useRef,useState} from "react";
import {AtlasMaterialResultView,readAtlasMaterialResult} from './AtlasMaterialResultView';
import type {WorkspaceMethodRoutePort,AtlasAcceptedMaterialRef,AtlasGraphMaterialRef,AtlasMaterialGraph,AtlasMaterialSelection,AtlasMaterialPreview,AtlasMaterialReceipt,AtlasMaterialDraftReceipt,AtlasSavedMaterialPage} from "../../../../t3/workspace-method-route-port.mjs";

const button="min-h-[44px] px-3 py-1.5 rounded border border-slate-700 text-xs";
const field="block w-full bg-slate-950 border border-slate-700 rounded px-2 min-h-[44px]";
type Task={taskId:string;title:string};
type Props={port:WorkspaceMethodRoutePort;workspaceId:string;contextEpoch:string};
const hex=/^[a-f0-9]{64}$/;
const fail=()=>{throw Error("T3_ATLAS_MATERIAL_READBACK_CHANGED");};

export function WorkspaceAtlasMaterials({port,workspaceId,contextEpoch}:Props){
 const [tasks,setTasks]=useState<readonly Task[]|null>(null),[task,setTask]=useState("");
 const [materials,setMaterials]=useState<readonly AtlasAcceptedMaterialRef[]|null>(null),[receipt,setReceipt]=useState("");
 const [mode,setMode]=useState<"task"|"graph"|"saved">(()=>port.atlasSavedMaterials?"saved":"task");
 const [savedPage,setSavedPage]=useState<AtlasSavedMaterialPage|null>(null),[savedId,setSavedId]=useState("");
 const [graphs,setGraphs]=useState<readonly AtlasMaterialGraph[]|null>(null),[execution,setExecution]=useState("");
 const [graphMaterials,setGraphMaterials]=useState<readonly AtlasGraphMaterialRef[]|null>(null),[node,setNode]=useState("");
 const [preview,setPreview]=useState<AtlasMaterialPreview|null>(null),[saved,setSaved]=useState<AtlasMaterialReceipt|null>(null);
 const [draftState,setDraftState]=useState<AtlasMaterialDraftReceipt["state"]|null>(null);
 const [unknown,setUnknown]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const epoch=useRef(0),flight=useRef(false);
 const live=useRef<Props|null>(null);live.current={port,workspaceId,contextEpoch};
 useEffect(()=>{
  live.current={port,workspaceId,contextEpoch};
  epoch.current++;flight.current=false;setBusy(false);setTasks(null);setTask("");setMaterials(null);
  setMode(port.atlasSavedMaterials?"saved":"task");setSavedPage(null);setSavedId("");setGraphs(null);setExecution("");setGraphMaterials(null);setNode("");
  setReceipt("");setPreview(null);setSaved(null);setDraftState(null);setUnknown(false);setError("");
  return()=>{epoch.current++;flight.current=false;live.current=null;};
 },[port,workspaceId,contextEpoch]);
 const scope={workspaceId,contextEpoch},reader=port.atlasTaskMaterials,graphReader=port.atlasGraphMaterials,savedReader=port.atlasSavedMaterials,writer=port.atlasMaterials;
 if((!reader&&!graphReader&&!savedReader)||!writer)return null;
 const actualMode=mode==="saved"&&savedReader?"saved":mode==="task"&&reader?"task":mode==="graph"&&graphReader?"graph":savedReader?"saved":reader?"task":"graph";
 const selected=actualMode==="task"?materials?.find(row=>row.receiptId===receipt):undefined;
 const selectedGraph=actualMode==="graph"?graphMaterials?.find(row=>row.nodeId===node):undefined;
 const selectedSaved=actualMode==="saved"?savedPage?.materials.find(row=>row.source.objectId===savedId)?.source:undefined;
 const input:AtlasMaterialSelection|undefined=selected?{...scope,acceptedSource:selected}:
  selectedGraph?{...scope,graphSource:selectedGraph}:selectedSaved?{...scope,savedSource:selectedSaved}:undefined;
 async function run(action:(current:()=>boolean)=>Promise<void>,mayWrite=false){
  if(flight.current||!live.current)return;
  flight.current=true;const serial=++epoch.current;
  const current=()=>epoch.current===serial&&live.current?.port===port&&
   live.current.workspaceId===workspaceId&&live.current.contextEpoch===contextEpoch;
  setBusy(true);setError("");
  try{await action(current);}
  catch{if(current()){
   if(mayWrite){setUnknown(true);setError("Сохранение не подтверждено. Проверьте исходную запись, не повторяйте сохранение.");}
   else setError("Не удалось проверить расчёт Atlas. Проверьте подключение, обновите список и выберите расчёт снова.");
  }}
  finally{if(current()){flight.current=false;setBusy(false);}}
 }
 function clearSelection(){setPreview(null);setSaved(null);setReceipt("");setDraftState(null);setUnknown(false);}
 function load(){return run(async current=>{
  const value=await reader!.listAtlasMaterialTasks(scope);
  if(!current())return;
  if(value.workspaceId!==workspaceId||!Array.isArray(value.tasks))fail();
  setTasks(value.tasks);setTask("");setMaterials(null);clearSelection();
 });}
 function chooseTask(taskId:string){
  setTask(taskId);setMaterials(null);clearSelection();if(!taskId)return;
  void run(async current=>{
   const value=await reader!.listAcceptedAtlasMaterials({...scope,taskId});
   if(!current())return;
   if(value.workspaceId!==workspaceId||value.taskId!==taskId||!Array.isArray(value.materials)||
    value.materials.some(row=>row.taskId!==taskId||!hex.test(row.sha256)))fail();
   setMaterials(value.materials);
  });
 }
 function switchMode(next:"task"|"graph"|"saved"){
  if(flight.current||unknown)return;
  clearSelection();setTask("");setMaterials(null);setExecution("");setGraphMaterials(null);setNode("");setSavedId("");setSavedPage(null);setMode(next);setError("");
 }
 function loadGraphs(){return run(async current=>{
  const value=await graphReader!.listAtlasMaterialGraphs(scope);
  if(!current())return;
  if(value.workspaceId!==workspaceId||!Array.isArray(value.executions))fail();
  setGraphs(value.executions);setExecution("");setGraphMaterials(null);setNode("");clearSelection();
 });}
 function chooseGraph(executionId:string){
  setExecution(executionId);setGraphMaterials(null);setNode("");clearSelection();
  const graph=graphs?.find(row=>row.executionId===executionId);
  if(!graph)return;
  void run(async current=>{
   const value=await graphReader!.listAtlasGraphMaterials({...scope,executionId,graphDigest:graph.graphDigest});
   if(!current())return;
   if(value.workspaceId!==workspaceId||value.executionId!==executionId||value.graphDigest!==graph.graphDigest||
    !Array.isArray(value.materials)||value.materials.some(row=>row.executionId!==executionId||
     row.graphDigest!==graph.graphDigest||!hex.test(row.artifactDigest)))fail();
   setGraphMaterials(value.materials);
  });
 }
 function loadSaved(offset=0){
  if(!savedReader||offset>0&&!savedPage)return;
  void run(async current=>{
   const value=await savedReader.listAtlasSavedMaterials({...scope,offset,...(offset>0?{expectedCatalogDigest:savedPage!.catalogDigest}:{})});
   if(!current())return;
   if(value.workspaceId!==workspaceId||value.offset!==offset||!Number.isSafeInteger(value.total)||value.total<offset||
    !hex.test(value.catalogDigest)||offset>0&&value.catalogDigest!==savedPage!.catalogDigest||
    !Array.isArray(value.materials)||value.materials.length!==Math.min(50,value.total-offset)||
    new Set(value.materials.map(row=>row.source.objectId)).size!==value.materials.length||
    value.materials.some(row=>!/^atlas-material:[a-f0-9]{64}$/.test(row.source?.objectId)||
     !/^TRR-[A-Za-z0-9_-]{1,100}$/.test(row.source.receiptId)||!hex.test(row.source.sha256)||
     typeof row.title!=="string"||!row.title.trim()||row.title.length>240||
     !Number.isFinite(Date.parse(row.savedAt))))fail();
   setSavedPage(value);setSavedId("");clearSelection();
  });
 }
 function verifySaved(value:AtlasMaterialReceipt,expected:AtlasMaterialPreview){
  if(value.state!=="SAVED"||value.workspaceId!==workspaceId||value.objectId!==expected.objectId||
   value.originalKernelReadback!==true||value.revision!==1||value.receiptId!==expected.receiptId||
   value.sha256!==expected.sha256||value.currentPlanClaimed!==false)fail();
 }
 function inspect(){
  if(!input)return;
  void run(async current=>{
   const value=await writer!.previewAtlasMaterial(input);
   if(!current())return;
   if(value.workspaceId!==workspaceId||!/^TRR-[A-Za-z0-9_-]{1,100}$/.test(value.receiptId)||!hex.test(value.sha256)||
    (selected&&(value.receiptId!==selected.receiptId||value.sha256!==selected.sha256))||
    (selectedSaved&&(value.objectId!==selectedSaved.objectId||value.receiptId!==selectedSaved.receiptId||
     value.sha256!==selectedSaved.sha256||value.state!=="ALREADY_SAVED"||value.requiresConfirmation!==false))||
    value.currentPlanClaimed!==false||!hex.test(value.candidateDigest)||!value.objectId||
    !["READY_TO_SAVE","ALREADY_SAVED","OUTCOME_UNKNOWN"].includes(value.state))fail();
   if(value.originalText!==undefined&&!readAtlasMaterialResult(value))fail();
   if(selectedSaved){
    const existing=await writer!.recoverAtlasMaterial(input);
    if(!current())return;
    verifySaved(existing,value);setPreview(value);setSaved(existing);setUnknown(false);
   }else{setPreview(value);setSaved(null);setUnknown(value.state==="OUTCOME_UNKNOWN");}
  });
 }
 function save(recover:boolean){
  if(!input||!preview||(!recover&&(unknown||preview.state!=="READY_TO_SAVE"||!preview.requiresConfirmation)))return;
  void run(async current=>{
   const value=recover?await writer!.recoverAtlasMaterial(input):
    await writer!.saveAtlasMaterial({...input,expectedCandidateDigest:preview.candidateDigest,confirm:true});
   if(!current())return;
   if(value.workspaceId!==workspaceId||value.objectId!==preview.objectId)fail();
   if(value.state==="OUTCOME_UNKNOWN"){setUnknown(true);return;}
   verifySaved(value,preview);
   setSaved(value);setUnknown(false);
  },!recover);
 }
 function prepareTask(recover:boolean){
  const drafts=port.atlasMaterialDrafts;
  if(!input||!preview||!saved||!drafts||unknown||(!recover&&draftState==="OUTCOME_UNKNOWN"))return;
  const request={...input,expectedCandidateDigest:preview.candidateDigest,expectedObjectId:saved.objectId};
  void run(async current=>{
   try{
    const value=recover?await drafts.recoverAtlasMaterialDraft(request):
     await drafts.createAtlasMaterialDraft({...request,confirm:true});
    if(!current())return;
    const confirmed=["DRAFT_CONFIRMED","DRAFT_ALREADY_PRESENT"].includes(value.state);
    if(value.kind!=="ATLAS_MATERIAL"||value.workspaceId!==workspaceId||
     value.objectId!==saved.objectId||value.receiptId!==saved.receiptId||
     value.candidateDigest!==preview.candidateDigest||value.agentWorkspaceId!=="personal"||
     value.draftSaved!==confirmed||value.taskCreated!==false||value.executionPerformed!==false||
     value.modelInvoked!==false||(confirmed&&!hex.test(value.draftDigest??""))||
     !["DRAFT_CONFIRMED","DRAFT_ALREADY_PRESENT","DRAFT_OCCUPIED","DRAFT_CHANGED","USER_CANCELLED","OUTCOME_UNKNOWN"].includes(value.state))fail();
    setDraftState(value.state);
   }catch{
    if(current())setDraftState("OUTCOME_UNKNOWN");
   }
  });
 }
 const content=<>

  <p className="text-xs text-slate-300">Выберите сохранённый расчёт. Сохранится именно проверенная редакция, а не текущий план.</p>
  {((reader&&graphReader)||(savedReader&&(reader||graphReader)))&&<div className="flex flex-wrap gap-2" role="group" aria-label="Источник расчёта Atlas">
   {savedReader&&<button type="button" className={button} aria-pressed={actualMode==="saved"} disabled={busy||unknown} onClick={()=>switchMode("saved")}>Сохранённые материалы</button>}
   {reader&&<button type="button" className={button} aria-pressed={actualMode==="task"} disabled={busy||unknown} onClick={()=>switchMode("task")}>Из принятой задачи</button>}
   {graphReader&&<button type="button" className={button} aria-pressed={actualMode==="graph"} disabled={busy||unknown} onClick={()=>switchMode("graph")}>Из цепочки</button>}
  </div>}
  {actualMode==="saved"&&savedReader&&<>
   <p className="text-xs text-slate-300">Откройте материал из журнала этой Workspace. Искать исходную задачу или цепочку не нужно.</p>
   <button type="button" className={button} disabled={busy||unknown} onClick={()=>loadSaved()}>{savedPage?"Обновить материалы":"Открыть сохранённые материалы"}</button>
   {savedPage?.total===0&&<p role="status">Сохранённых расчётов Atlas пока нет. Добавьте расчёт из принятой задачи или цепочки.</p>}
   {!!savedPage?.materials.length&&<>
    <p className="text-xs" role="status">Материалы {savedPage.offset+1}–{savedPage.offset+savedPage.materials.length} из {savedPage.total}</p>
    <label className="block text-xs">Сохранённый материал Atlas
     <select className={field} value={savedId} disabled={busy||unknown} onChange={e=>{clearSelection();setSavedId(e.target.value);}}>
      <option value="">Выберите материал</option>
      {savedPage.materials.map(row=><option key={row.source.objectId} value={row.source.objectId}>{row.title} · {new Date(row.savedAt).toLocaleString("ru-RU")} · {row.source.receiptId}</option>)}
     </select>
    </label>
    {savedPage.total>50&&<div className="flex flex-wrap gap-2">
     <button type="button" className={button} disabled={busy||unknown||savedPage.offset===0} onClick={()=>loadSaved(savedPage.offset-50)}>Предыдущая страница</button>
     <button type="button" className={button} disabled={busy||unknown||savedPage.offset+50>=savedPage.total} onClick={()=>loadSaved(savedPage.offset+50)}>Следующая страница</button>
    </div>}
   </>}
  </>}
  {actualMode==="task"&&reader&&<>
  <button type="button" className={button} disabled={busy||unknown} onClick={()=>void load()}>{tasks?"Обновить принятые задачи":"Выбрать расчёт из задачи"}</button>
  {tasks&&tasks.length===0&&<p role="status">Принятых задач пока нет.</p>}
  {!!tasks?.length&&<label className="block text-xs">Задача с расчётом Atlas
   <select className={field} value={task} disabled={busy||unknown} onChange={e=>chooseTask(e.target.value)}>
    <option value="">Выберите принятую задачу</option>{tasks.map(row=><option key={row.taskId} value={row.taskId}>{row.title}</option>)}
   </select></label>}
  {materials&&materials.length===0&&<p role="status">В исходных документах задачи нет доступных квитанций Atlas.</p>}
  {!!materials?.length&&<label className="block text-xs">Квитанция расчёта Atlas
   <select className={field} value={receipt} disabled={busy||unknown} onChange={e=>{clearSelection();setReceipt(e.target.value);}}>
    <option value="">Выберите квитанцию</option>{materials.map(row=><option key={row.receiptId} value={row.receiptId}>{row.receiptId}</option>)}
   </select></label>}
  </>}
  {actualMode==="graph"&&graphReader&&<>
   <p className="text-xs text-slate-300">Завершённый шаг Atlas можно сохранить без создания задачи и повторного запуска цепочки.</p>
   <button type="button" className={button} disabled={busy||unknown} onClick={()=>void loadGraphs()}>{graphs?"Обновить сохранённые цепочки":"Выбрать расчёт из цепочки"}</button>
   {graphs&&graphs.length===0&&<p role="status">Среди последних цепочек нет завершённых расчётов Atlas этой рабочей области.</p>}
   {!!graphs?.length&&<label className="block text-xs">Сохранённая цепочка Atlas
    <select className={field} value={execution} disabled={busy||unknown} onChange={e=>chooseGraph(e.target.value)}>
     <option value="">Выберите цепочку</option>{graphs.map(row=><option key={row.executionId} value={row.executionId}>{row.graphId} · {row.executionId}</option>)}
    </select></label>}
   {graphMaterials&&graphMaterials.length===0&&<p role="status">В цепочке нет завершённых шагов Atlas.</p>}
   {!!graphMaterials?.length&&<label className="block text-xs">Завершённый шаг Atlas
    <select className={field} value={node} disabled={busy||unknown} onChange={e=>{clearSelection();setNode(e.target.value);}}>
     <option value="">Выберите шаг</option>{graphMaterials.map(row=><option key={row.nodeId} value={row.nodeId}>{row.nodeId}</option>)}
    </select></label>}
  </>}
  {input&&!saved&&!unknown&&<button type="button" className={button} disabled={busy} onClick={inspect}>{selectedSaved?"Открыть материал":"Проверить исходный расчёт"}</button>}
  {preview&&<div className="border border-slate-700 rounded p-2 space-y-2">
   <strong>{preview.title}</strong><p>Редакция Atlas: {preview.atlasRevision}</p>
   <p className="text-xs break-all">Квитанция: {preview.receiptId}</p>
   {preview.originalText!==undefined&&<AtlasMaterialResultView preview={preview}/>}
   {!saved&&!unknown&&preview.state==="READY_TO_SAVE"&&<button type="button" className={button} disabled={busy||!preview.requiresConfirmation} onClick={()=>save(false)}>{port.methodCatalogAvailable===false?"Сохранить в Workspace":"Сохранить в материалы методики"}</button>}
   {!saved&&(unknown||preview.state==="ALREADY_SAVED")&&<button type="button" className={button} disabled={busy} onClick={()=>save(true)}>Проверить сохранённый материал</button>}
  </div>}
  {saved&&<div role="status" className="text-xs text-emerald-200 space-y-1"><p>Расчёт сохранён в исходной Workspace.</p><p>{port.methodCatalogAvailable===false?"Материал доступен в исходной рабочей области.":"Обновите список объектов и выберите этот материал в методике."}</p><p className="break-all">{saved.objectId} · редакция {saved.revision}</p></div>}
  {saved&&port.atlasMaterialDrafts&&<div className="space-y-1">
   {draftState==="DRAFT_CONFIRMED"||draftState==="DRAFT_ALREADY_PRESENT"?
    <p role="status" className="text-xs text-emerald-200">Черновик задачи сохранён. Вернитесь в Agent, уточните вопрос и выберите доступную модель. Задача ещё не запущена.</p>:
    draftState==="OUTCOME_UNKNOWN"?<>
     <p role="status" className="text-xs">Сохранение черновика не подтверждено. Проверьте исходный редактор, не повторяйте передачу.</p>
     <button type="button" className={button} disabled={busy} onClick={()=>prepareTask(true)}>Проверить черновик задачи</button>
    </>:<>
     {draftState==="DRAFT_OCCUPIED"||draftState==="DRAFT_CHANGED"?
      <p role="status" className="text-xs">Редактор Agent уже занят или изменился. Сохраните свою работу. Исходный черновик не заменён.</p>:null}
     <button type="button" className={button} disabled={busy} onClick={()=>prepareTask(false)}>Подготовить задачу Agent</button>
     <p className="text-xs text-slate-300">В черновик попадёт только проверенный сохранённый расчёт. Запуска и изменения плана не будет.</p>
    </>}
  </div>}
  {unknown&&!error&&<p role="status" className="text-xs">Результат записи пока не подтверждён. Проверьте его по исходной квитанции.</p>}
  {busy&&<p role="status" className="text-xs">Проверяем исходную запись…</p>}
  {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
 </>;
 // When protected methods are unavailable this is the only working
 // material route. Keep its controls visible on initial and cold mount;
 // do not require opening a nested disclosure to use the stable feature.
 const frame="border border-slate-700 rounded p-2 space-y-2 text-sm";
 return port.methodCatalogAvailable===false?
  <section className={frame} aria-label="Материалы Atlas">
   <h3 className="text-sm font-semibold">Материалы Atlas</h3>{content}
  </section>:
  <details className={frame}><summary>Материалы Atlas</summary>{content}</details>;
}
