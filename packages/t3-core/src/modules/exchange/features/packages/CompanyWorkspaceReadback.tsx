import {useEffect,useRef,useState} from "react";
import type {KernelFacade} from "@/workspace-contract";
import {readOriginalCompanyWorkspace,type CompanyWorkspaceReadback as Readback,type ManagementAnalysisReadbackRecord} from "../../../../t3/company-workspace-readback.mjs";
const labels={TASK:"Поручение",DRAFT:"Черновик",DOCUMENT:"Документ",RESULT:"Результат",HISTORY:"История"} as const;


// The original reader has already checked the immutable Object, complete
// document bytes, digest, scope and Event. This is presentation only.
function ManagementAnalysisDetail({row}:{row:ManagementAnalysisReadbackRecord}){
  const document=JSON.parse(row.text);
  const envelope=JSON.parse(document.acceptedResultText);
  const result=envelope.accepted_result;
  const strings=(value:unknown):string[]=>Array.isArray(value)?value.filter((x):x is string=>typeof x==="string"):[];
  const claims=Array.isArray(result.claims)?result.claims.filter((x:unknown)=>x!==null&&typeof x==="object"&&typeof (x as {text?:unknown}).text==="string"):[];
  const uncertainties=strings(result.uncertainties),drafts=strings(result.draft_artifacts);
  return <div className="space-y-3 border-t border-slate-800 pt-3" data-testid="management-analysis-detail">
    <p className="text-xs text-slate-400 break-words">Автор: {row.personId}. Источников: {row.sourceCount}.</p>
    <p className="text-sm text-slate-200 break-words whitespace-pre-wrap">{document.objective}</p>
    <h5 className="text-xs font-semibold text-slate-300">Принятый автором результат</h5>
    <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">{typeof result.summary==="string"?result.summary:"Содержание доступно в исходном документе ниже."}</p>
    {claims.length>0&&<section className="space-y-1"><h5 className="text-xs font-semibold text-slate-300">Выводы</h5>
      {claims.map((claim:{text:string;basis?:string},i:number)=><p key={i} className="text-sm whitespace-pre-wrap break-words">{claim.text}{claim.basis==="assumption"&&<small className="text-slate-400"> (предположение)</small>}</p>)}</section>}
    {uncertainties.length>0&&<section className="space-y-1"><h5 className="text-xs font-semibold text-slate-300">Неопределённости</h5>
      {uncertainties.map((value,i)=><p key={i} className="text-sm whitespace-pre-wrap break-words">{value}</p>)}</section>}
    {drafts.length>0&&<section className="space-y-1"><h5 className="text-xs font-semibold text-slate-300">Подготовленные материалы</h5>
      {drafts.map((value,i)=><p key={i} className="text-sm whitespace-pre-wrap break-words">{value}</p>)}</section>}
    <details className="border border-slate-800 rounded p-2">
      <summary className="text-xs cursor-pointer">Исходный документ целиком</summary>
      <p className="text-xs text-slate-400 break-all">Object: {row.objectId}</p>
      <p className="text-xs text-slate-400 break-all">SHA-256: {row.contentSha256}</p>
      <pre className="text-xs whitespace-pre-wrap break-all text-slate-200">{row.text}</pre>
    </details>
  </div>;
}

// Read only the selected original T2 Workspace. This is a view of the
// existing records, not a separate inbox or a manager acceptance receipt.
export function CompanyWorkspaceReadback({kernel,workspaceId}:{kernel:KernelFacade;workspaceId:string|null}){
  const generation=useRef(0);
  const [data,setData]=useState<Readback|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [page,setPage]=useState(0);
  const [analysisPage,setAnalysisPage]=useState(0);
  const [selectedAnalysisId,setSelectedAnalysisId]=useState<string|null>(null);
  useEffect(()=>{
    generation.current++;
    setData(null);setBusy(false);setError(false);setPage(0);setAnalysisPage(0);setSelectedAnalysisId(null);
    return ()=>{generation.current++};
  },[kernel,workspaceId]);
  const refresh=async()=>{
    const ticket=++generation.current;
    setBusy(true);setError(false);setData(null);setPage(0);setAnalysisPage(0);setSelectedAnalysisId(null);
    try{
      const active=(await kernel.listWorkspaces({include_deleted:false})).filter(w=>!w.deleted_at);
      if(active.length!==1||(workspaceId&&active[0].workspace_id!==workspaceId))throw Error("WORKSPACE_SCOPE");
      const result=await readOriginalCompanyWorkspace({kernel,workspaceId:active[0].workspace_id});
      if(ticket===generation.current)setData(result);
    }catch{if(ticket===generation.current)setError(true)}
    finally{if(ticket===generation.current)setBusy(false)}
  };
  const size=20,total=data?.records.length??0;
  const analyses=data?.managementAnalyses??[],analysisSize=12;
  const changeAnalysisPage=(page:number)=>{setAnalysisPage(page);setSelectedAnalysisId(null);};
  return <section className="space-y-3 border-t border-slate-800 pt-3" aria-label="Рабочие записи организации">
    <h3 className="text-sm font-semibold text-slate-200">Рабочие записи организации</h3>
    <p className="text-xs text-slate-400">Чтение поручений, документов и результатов из исходной Workspace.
      Наличие записи не означает принятие подписанного результата руководителем.</p>
    <button type="button" id="iwxa-company-readback-refresh" disabled={busy} onClick={()=>void refresh()} className="px-3 py-2 rounded border border-slate-700 text-xs min-h-11">Прочитать рабочие записи</button>
    {busy&&<p role="status">Чтение исходной Workspace...</p>}
    {error&&<p role="alert" className="text-xs text-amber-300">Не удалось подтвердить рабочие записи и их исходные события. Запись не выполнялась.</p>}
    {data&&<div className="space-y-2">
      <p role="status" className="text-xs text-slate-300">{`Подтверждены рабочие записи: ${total}`}</p>
      {data.records.slice(page*size,(page+1)*size).map(row=>
        <details key={row.objectId} aria-label={`Рабочая запись ${labels[row.kind]}: ${row.taskId}`} className="border border-slate-800 rounded p-2">
          <summary className="text-sm cursor-pointer break-words">{labels[row.kind]}: {row.taskId}</summary>
          <p className="text-xs text-slate-400 break-all">Исполнитель: {row.executorId}. Редакция: {row.taskRevisionId}</p>
          <p className="text-xs text-slate-400 break-all">SHA-256: {row.sha256}</p>
          <p className="text-xs text-slate-400 break-all">SHA-256 подписанной Task: {row.taskPackageSha256}</p>
          <p className="text-xs text-slate-400 break-all">Артефакт: {row.artifactId}</p>
          <pre className="whitespace-pre-wrap break-words text-sm text-slate-200">{row.text}</pre>
        </details>)}
      {total>size&&<div className="flex items-center gap-2 text-xs">
        <button disabled={page===0} onClick={()=>setPage(p=>p-1)}>Назад</button>
        <span>{page+1} / {Math.ceil(total/size)}</span>
        <button disabled={(page+1)*size>=total} onClick={()=>setPage(p=>p+1)}>Далее</button>
      </div>}
      <section className="space-y-2 border-t border-slate-800 pt-3" aria-label="Собственная работа руководителей">
        <h4 className="text-sm font-semibold text-slate-200">Собственная работа руководителей</h4>
        <p className="text-xs text-slate-400">Документов: {analyses.length}. Это собственная работа авторов, не приёмка поручений сотрудников и не подтверждение применения решения.</p>
        {analyses.length===0&&<p className="text-xs text-slate-400">В прочитанной рабочей области нет таких документов.</p>}
        {analyses.slice(analysisPage*analysisSize,(analysisPage+1)*analysisSize).map(row=>
          <div key={row.objectId} className="space-y-2 border border-slate-800 rounded p-2">
            <button type="button" className="text-left text-sm break-words w-full min-h-11"
              aria-expanded={selectedAnalysisId===row.objectId}
              onClick={()=>setSelectedAnalysisId(id=>id===row.objectId?null:row.objectId)}>{row.title}</button>
            <p className="text-xs text-slate-400 break-words">Автор: {row.personId}. Источников: {row.sourceCount}.</p>
            {selectedAnalysisId===row.objectId&&<ManagementAnalysisDetail row={row}/>}
          </div>)}
        {analyses.length>analysisSize&&<div className="flex items-center gap-2 text-xs" aria-label="Страницы управленческих документов">
          <button type="button" aria-label="Предыдущая страница управленческих документов" disabled={analysisPage===0} onClick={()=>changeAnalysisPage(analysisPage-1)} className="min-h-11">Назад</button>
          <span>{analysisPage+1} / {Math.ceil(analyses.length/analysisSize)}</span>
          <button type="button" aria-label="Следующая страница управленческих документов" disabled={(analysisPage+1)*analysisSize>=analyses.length} onClick={()=>changeAnalysisPage(analysisPage+1)} className="min-h-11">Далее</button>
        </div>}
      </section>
    </div>}
  </section>
}
