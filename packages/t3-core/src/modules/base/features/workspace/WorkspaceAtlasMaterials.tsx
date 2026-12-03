import {useEffect,useRef,useState} from "react";
import type {WorkspaceMethodRoutePort,AtlasAcceptedMaterialRef,AtlasMaterialPreview,AtlasMaterialReceipt} from "../../../../t3/workspace-method-route-port.mjs";

const button="min-h-[44px] px-3 py-1.5 rounded border border-slate-700 text-xs";
const field="block w-full bg-slate-950 border border-slate-700 rounded px-2 min-h-[44px]";
type Task={taskId:string;title:string};
type Props={port:WorkspaceMethodRoutePort;workspaceId:string;contextEpoch:string};
const hex=/^[a-f0-9]{64}$/;
const fail=()=>{throw Error("T3_ATLAS_MATERIAL_READBACK_CHANGED");};

export function WorkspaceAtlasMaterials({port,workspaceId,contextEpoch}:Props){
 const [tasks,setTasks]=useState<readonly Task[]|null>(null),[task,setTask]=useState("");
 const [materials,setMaterials]=useState<readonly AtlasAcceptedMaterialRef[]|null>(null),[receipt,setReceipt]=useState("");
 const [preview,setPreview]=useState<AtlasMaterialPreview|null>(null),[saved,setSaved]=useState<AtlasMaterialReceipt|null>(null);
 const [unknown,setUnknown]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const epoch=useRef(0),flight=useRef(false);
 const live=useRef<Props|null>(null);live.current={port,workspaceId,contextEpoch};
 useEffect(()=>{
  live.current={port,workspaceId,contextEpoch};
  epoch.current++;flight.current=false;setBusy(false);setTasks(null);setTask("");setMaterials(null);
  setReceipt("");setPreview(null);setSaved(null);setUnknown(false);setError("");
  return()=>{epoch.current++;flight.current=false;live.current=null;};
 },[port,workspaceId,contextEpoch]);
 const scope={workspaceId,contextEpoch},reader=port.atlasTaskMaterials,writer=port.atlasMaterials;
 if(!reader||!writer)return null;
 const selected=materials?.find(row=>row.receiptId===receipt);
 async function run(action:(current:()=>boolean)=>Promise<void>,mayWrite=false){
  if(flight.current||!live.current)return;
  flight.current=true;const serial=++epoch.current;
  const current=()=>epoch.current===serial&&live.current?.port===port&&
   live.current.workspaceId===workspaceId&&live.current.contextEpoch===contextEpoch;
  setBusy(true);setError("");
  try{await action(current);}
  catch{if(current()){
   if(mayWrite){setUnknown(true);setError("Сохранение не подтверждено. Проверьте исходную запись, не повторяйте сохранение.");}
   else setError("Не удалось проверить расчёт Atlas. Проверьте подключение и выбранную задачу.");
  }}
  finally{if(current()){flight.current=false;setBusy(false);}}
 }
 function clearSelection(){setPreview(null);setSaved(null);setReceipt("");setUnknown(false);}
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
 function inspect(){
  if(!selected)return;
  void run(async current=>{
   const value=await writer!.previewAtlasMaterial({...scope,acceptedSource:selected});
   if(!current())return;
   if(value.workspaceId!==workspaceId||value.receiptId!==selected.receiptId||value.sha256!==selected.sha256||
    value.currentPlanClaimed!==false||!hex.test(value.candidateDigest)||!value.objectId||
    !["READY_TO_SAVE","ALREADY_SAVED","OUTCOME_UNKNOWN"].includes(value.state))fail();
   setPreview(value);setSaved(null);setUnknown(value.state==="OUTCOME_UNKNOWN");
  });
 }
 function save(recover:boolean){
  if(!selected||!preview||(!recover&&(unknown||preview.state!=="READY_TO_SAVE"||!preview.requiresConfirmation)))return;
  void run(async current=>{
   const input={...scope,acceptedSource:selected};
   const value=recover?await writer!.recoverAtlasMaterial(input):
    await writer!.saveAtlasMaterial({...input,expectedCandidateDigest:preview.candidateDigest,confirm:true});
   if(!current())return;
   if(value.workspaceId!==workspaceId||value.objectId!==preview.objectId)fail();
   if(value.state==="OUTCOME_UNKNOWN"){setUnknown(true);return;}
   if(value.state!=="SAVED"||value.originalKernelReadback!==true||value.revision!==1||
    value.receiptId!==selected.receiptId||value.sha256!==selected.sha256||value.currentPlanClaimed!==false)fail();
   setSaved(value);setUnknown(false);
  },!recover);
 }
 return <details className="border border-slate-700 rounded p-2 space-y-2 text-sm">
  <summary>Материалы Atlas</summary>
  <p className="text-xs text-slate-300">Выберите расчёт из исходных документов принятой задачи. Сохранится именно проверенная редакция, а не текущий план.</p>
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
  {selected&&!saved&&!unknown&&<button type="button" className={button} disabled={busy} onClick={inspect}>Проверить исходный расчёт</button>}
  {preview&&<div className="border border-slate-700 rounded p-2 space-y-2">
   <strong>{preview.title}</strong><p>Редакция Atlas: {preview.atlasRevision}</p>
   <p className="text-xs break-all">Квитанция: {preview.receiptId}</p>
   {!saved&&!unknown&&preview.state==="READY_TO_SAVE"&&<button type="button" className={button} disabled={busy||!preview.requiresConfirmation} onClick={()=>save(false)}>Сохранить в материалы методики</button>}
   {!saved&&(unknown||preview.state==="ALREADY_SAVED")&&<button type="button" className={button} disabled={busy} onClick={()=>save(true)}>Проверить сохранённый материал</button>}
  </div>}
  {saved&&<div role="status" className="text-xs text-emerald-200 space-y-1"><p>Расчёт сохранён в исходной Workspace.</p><p>Обновите список объектов и выберите этот материал в методике.</p><p className="break-all">{saved.objectId} · редакция {saved.revision}</p></div>}
  {unknown&&!error&&<p role="status" className="text-xs">Результат записи пока не подтверждён. Проверьте его по исходной квитанции.</p>}
  {busy&&<p role="status" className="text-xs">Проверяем исходную запись…</p>}
  {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
 </details>;
}
