import {useLayoutEffect,useRef,useState,type ChangeEvent} from 'react';
import {prepareD05ExtractionRequest,reviewD05ExtractionProposal,type D05ExtractionRequest,type D05ExtractionReview}
 from '../../modules/activity-base-anonymizer/d05-technology-extraction.mjs';
import {D05ControlAttentionView} from './D05PracticalLessonsPanel';
import type {D05TechnologyProposalForm,D05ParameterDecision,D05RouteReview} from '../../modules/activity-base-anonymizer/d05-route-comparison.mjs';

function saveLocalRequest(request:D05ExtractionRequest){
 const blob=new Blob([JSON.stringify(request)],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='activity-d05-local-extraction-request.json';
 try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
const labels:Record<string,string>={title:'Название',purpose:'Назначение',inputs:'Входы',outputs:'Результат',
 applicability:'Применимость',adaptation_guidance:'Адаптация',local_context_guidance:'Локальные требования',
 label:'Название операции',role:'Роль',equipment:'Оборудование',material:'Материалы',responsible_role:'Роль при контроле'};
export function D05ExtractionPanel({review,groupId,modelNumber,form,decisions,onApply,scopeLabel}:{
 review:unknown;groupId:string;modelNumber:number;form:D05TechnologyProposalForm;
 decisions:Record<string,D05ParameterDecision>;
 onApply:(form:D05TechnologyProposalForm,decisions:Record<string,D05ParameterDecision>,title:string|null)=>void;
 scopeLabel:(scope:string)=>string;
}){
 const file=useRef<HTMLInputElement>(null),generation=useRef(0);
 const [request,setRequest]=useState<D05ExtractionRequest|null>(null),[result,setResult]=useState<D05ExtractionReview|null>(null);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(''),[page,setPage]=useState(0),[notePage,setNotePage]=useState(0);
 const [includeCompatibleDeclarations,setCompatible]=useState(true),[includeRecordedReports,setRecorded]=useState(true);
 const [includeLocalInstructions,setLocalInstructions]=useState(false);
 const localAvailable=(review as D05RouteReview)?.local_context_details?.profiles.some(p=>p.model_number===modelNumber)===true;
 useLayoutEffect(()=>{generation.current++;setRequest(null);setResult(null);setProblem('');setBusy(false);setPage(0);setNotePage(0);
  return()=>{generation.current++;};},[review,groupId,modelNumber,includeCompatibleDeclarations,includeRecordedReports,includeLocalInstructions,localAvailable]);
 async function prepare(){
  const token=++generation.current;setBusy(true);setProblem('');setResult(null);setRequest(null);
  try{const value=await prepareD05ExtractionRequest(review,groupId,modelNumber,{includeCompatibleDeclarations,includeRecordedReports,includeLocalInstructions:includeLocalInstructions&&localAvailable});
   if(token===generation.current)setRequest(value);}
  catch{if(token===generation.current)setProblem('Для извлечения нужен однозначный маршрут с исходной картой качества. Большие выборки необходимо разделить по технологиям.');}
  finally{if(token===generation.current)setBusy(false);}
 }
 async function load(e:ChangeEvent<HTMLInputElement>){
  const selected=e.target.files?.[0];e.target.value='';if(!selected)return;
  const token=++generation.current;setBusy(true);setProblem('');setResult(null);setPage(0);setNotePage(0);
  try{
   if(!selected.size||selected.size>2*1024*1024)throw Error('size');
   const raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer()));
   const value=await reviewD05ExtractionProposal(review,groupId,modelNumber,raw,{includeCompatibleDeclarations,includeRecordedReports,includeLocalInstructions:includeLocalInstructions&&localAvailable});
   if(token===generation.current)setResult(value);
  }catch{if(token===generation.current)setProblem('Ответ не соответствует точной редакции источника, полям предложения или указанным основаниям. Проверьте задачу в Agent.');}
  finally{if(token===generation.current)setBusy(false);}
 }
 function apply(selectedField?:string){
  if(!result)return;
  const attention=new Set(result.attention_fields);
  const eligible=(id:string)=>selectedField===undefined?!attention.has(id):selectedField===id;
  // A proposed model field only fills a gap; never overwrite accepted user edits.
  const next={...form,operations:{...form.operations},quality_roles:{...form.quality_roles}};
  for(const k of ['purpose','inputs','outputs','applicability','adaptation_guidance','local_context_guidance'] as const)
   if(eligible('technology.'+k)&&!next[k]?.trim()&&result.form[k])next[k]=result.form[k];
  for(const [id,fields] of Object.entries(result.form.operations??{})){
   const op={...next.operations[id]};
   for(const k of ['label','role','equipment','material'] as const)if(eligible(id+'.'+k)&&!op[k]?.trim()&&fields[k])op[k]=fields[k];
   next.operations[id]=op;
  }
  for(const [id,value] of Object.entries(result.form.quality_roles??{}))if(eligible(id+'.responsible_role')&&!next.quality_roles[id]?.trim())next.quality_roles[id]=value;
  onApply(next,selectedField===undefined?{...result.decisions,...decisions}:decisions,eligible('technology.title')?result.suggested_title:null);
 }
 const fields=result?Object.entries(result.fields):[],pageSize=12;
 const practicalRows=result?[...result.correction_review.map(row=>({...row,kind:'correction' as const})),
  ...result.note_review.map(row=>({...row,kind:'note' as const}))]:[];
 const currentGuidance=form.local_context_guidance??'';
 const normalizeLine=(line:string)=>line.trim().replace(/^(?:Операция|Operation|Контрольная точка|Quality check|Check)\s+/iu,'');
 const currentLines=new Set(currentGuidance.split(/\r?\n/).map(normalizeLine));
 const newScoped=[...new Set(result?.scope_review.scoped_lines??[])].filter(line=>!currentLines.has(normalizeLine(line)));
 const nextGuidance=[currentGuidance.trim(),...newScoped].filter(Boolean).join('\n');
 function appendScoped(){
  if(!result||!newScoped.length||nextGuidance.length>4096||result.scope_review.unresolved.length)return;
  onApply({...form,local_context_guidance:nextGuidance},decisions,null);
 }
 const family=request?.document.comparison.compatible_declarations;
 const recordedCount=request?.document.comparison.recorded_report_count??0;
 const recordedScope=request?.document.comparison.recorded_scope;
 return <div className="activity-domain-group">
  <h3>Автоматизированное извлечение технологии</h3>
  <p>Локальная модель обобщает выбранную технологию, не меняя операции, зависимости, допуски и контроль качества.</p>
  <label className="activity-domain-label">Объём исходного опыта
   <select disabled={busy} value={includeCompatibleDeclarations?'compatible':'single'} onChange={e=>setCompatible(e.target.value==='compatible')}>
    <option value="compatible">Выбранная технология и совпадающие технические декларации</option>
    <option value="single">Только выбранный вариант</option>
   </select>
  </label>
  <label><input type="checkbox" disabled={busy} checked={includeRecordedReports} onChange={e=>setRecorded(e.target.checked)}/> Учитывать связанные зарегистрированные результаты, отклонения и устранение дефектов</label>
  <label><input type="checkbox" disabled={busy||!localAvailable} checked={includeLocalInstructions&&localAvailable} onChange={e=>setLocalInstructions(e.target.checked)}/> Включить явные указания из исходных примечаний в локальное модельное задание</label>
  {localAvailable?<p>Включаются отдельные указания с областью операции или контроля. Они могут содержать частные обозначения; обобщение выполняется только разрешённой локальной моделью.</p>:<p>Для использования примечаний включите их локальный просмотр перед чтением исходных маршрутов.</p>}
  <p>Сходные маршруты с различными технологическими условиями или допусками остаются отдельными. Объём партии и календарь получателя не считаются техническими пределами.</p>
  <div className="activity-v7-actions"><button disabled={busy} onClick={()=>void prepare()}>Подготовить задание для локальной модели</button>
   {request?<button disabled={busy} onClick={()=>saveLocalRequest(request)}>Сохранить локальное задание Agent</button>:null}
   <input ref={file} className="visually-hidden" type="file" accept=".json,application/json" aria-label="Открыть извлечённую производственную технологию" onChange={load}/>
   <button disabled={busy} onClick={()=>file.current?.click()}>Открыть извлечённую технологию</button></div>
  {family?<div className="activity-v7-stats"><div><strong>{family.member_count}</strong><span>Совпадающих исходных деклараций</span></div>
   <div><strong>{family.technical_condition_count}</strong><span>Совпадающих технических условий</span></div>
   <div><strong>{family.control_count}</strong><span>Совпадающих контрольных точек</span></div></div>:null}
  {recordedCount>0?<p>Включено {recordedCount} связанных отчётов. Их фактические результаты помогают обобщать практику и не меняют нормативные допуски.</p>:null}
  {recordedScope?<p>Отчёты включены из {recordedScope.model_count} нормативно совместимых исходных вариантов. Исключены повторные заказы: {recordedScope.excluded_duplicate_orders}; несопоставленные проверки: {recordedScope.excluded_unaligned_controls}; связанные отклонения: {recordedScope.excluded_unaligned_defects}.</p>:null}
  {request?.document.comparison.local_instruction_count!==undefined?<p>Включено явных указаний из исходных примечаний: {request.document.comparison.local_instruction_count}.</p>:null}
  {request?<p role="status">Подготовлено {request.field_count} предметных полей. {family?'Повторение заявленных условий не подтверждает фактическое исполнение.':'Включён один исходный вариант.'} Откройте локальное задание в Agent. Используйте только разрешённую локальную модель и отдельную рабочую область; файл содержит частные сведения, не отправляйте его в облако.</p>:null}
  {busy?<p role="status">Проверяется выбранная редакция…</p>:null}
  {problem?<p role="alert" className="activity-v7-note hold">{problem}</p>:null}
  {result?<><div className="activity-v7-stats"><div><strong>{fields.length-result.missing_fields.length}</strong><span>Подготовлено полей</span></div>
    <div><strong>{result.proposed_fields.length}</strong><span>Предложения</span></div><div><strong>{result.missing_fields.length}</strong><span>Не установлено</span></div></div>
   <p>{result.product?'Предметное содержимое прошло проверку структуры.':'Нужны дополнительные предметные сведения или проверка обязательных условий.'} Исходные цитаты не заменяют проверку смысла.</p>
   {result.suggested_title?<p><strong>{result.suggested_title}</strong></p>:null}
   {result.attention_fields.length?<p className="activity-v7-note hold">Полей, требующих отдельного решения: {result.attention_fields.length}. Они не включаются при групповом заполнении. Их можно перенести по одному для уточнения.</p>:null}
   <D05ControlAttentionView key={result.request_sha256} rows={result.control_attention} scopeLabel={scopeLabel}/>
   {practicalRows.length?<details className="activity-domain-group"><summary>Практический опыт в предложении ({practicalRows.filter(n=>n.cited_by.length).length} / {practicalRows.length} со ссылками)</summary>
    <p>Ссылка на исходное указание не доказывает сохранение его смысла. Проверьте неиспользованные указания и область применения перед заполнением черновика.</p>
    {practicalRows.slice(notePage*6,(notePage+1)*6).map(n=><div key={n.ref} className="activity-domain-op">
     <strong>{scopeLabel(n.scope)}</strong><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{n.text}</p>
     {n.kind==='correction'?<p>Заказов: {n.order_count}. С зарегистрированной положительной повторной проверкой: {n.rechecked_order_count}. Требуют уточнения: {n.unresolved_order_count}.{n.wording_review_required?' Разные формулировки требуют согласования.':''}</p>:null}
     {n.cited_by.length?<p>Ссылки в полях: {n.cited_by.map(id=>{const [scope,field]=id.split('.');return scopeLabel(scope)+': '+(labels[field]??field);}).join('; ')}</p>:<p>В предложении нет ссылки на это указание.</p>}
     {n.scope_needs_review?<p className="activity-v7-note hold">Нет одновременно ссылки в локальных требованиях и строки нужной области. Проверьте перенос правила.</p>:null}
     {n.kind==='note'&&(!n.exact_in_scope||!n.full_quote_in_guidance)?<p>Исходное указание не перенесено дословно с полной цитатой. Проверьте предложенное смысловое обобщение.</p>:null}
    </div>)}
    {practicalRows.length>6?<div className="activity-v7-actions"><button disabled={!notePage} onClick={()=>setNotePage(p=>p-1)}>Назад</button><span>{notePage+1} / {Math.ceil(practicalRows.length/6)}</span><button disabled={(notePage+1)*6>=practicalRows.length} onClick={()=>setNotePage(p=>p+1)}>Далее</button></div>:null}
   </details>:null}
   {result.scope_review.unresolved.length?<p className="activity-v7-note hold">Некоторые строки содержат нераспознанные области. Уточните их в редакторе.</p>:null}
   {currentGuidance.trim()&&newScoped.length?<details className="activity-domain-group"><summary>Новые практические условия ({newScoped.length})</summary>
    <p>Существующие условия не заменяются. Сопоставьте новые указания с ними, исключите противоречия и частные сведения.</p>
    <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{newScoped.join('\n')}</p>
    <button disabled={nextGuidance.length>4096||!!result.scope_review.unresolved.length} onClick={appendScoped}>Добавить новые условия к существующим</button>
   </details>:null}
   <button className="activity-v7-primary" onClick={()=>apply()}>Заполнить поля без явных замечаний и настройки</button>
   <details><summary>Сведения и основания</summary>
    {fields.slice(page*pageSize,(page+1)*pageSize).map(([id,row])=>{
     const dot=id.indexOf('.'),scope=id.slice(0,dot),field=id.slice(dot+1);
     return <div className="activity-domain-op" key={id}><strong>{scopeLabel(scope)}: {labels[field]??field}</strong>
      <span>{row.basis==='MISSING'?'Не установлено':row.basis==='SOURCE_SUPPORTED'?'Есть ссылка на исходное поле':'Предложение модели'}</span>
      {row.value?<p>{row.value}</p>:null}{row.note?<p>{row.note}</p>:null}{row.refs.map((r,i)=><p key={i}>{r.quote}</p>)}
      {result.functional_attention.filter(x=>x.field_id===id).flatMap(x=>x.technical_marker_changes).map(m=><p key={m.kind} className="activity-v7-note hold">{m.before.join('; ')} → {m.after.join('; ')||'не сохранено'}</p>)}
      {result.attention_fields.includes(id)&&row.value?<><p>Требуется предметное уточнение.</p><button onClick={()=>apply(id)}>Перенести в незаполненное поле для уточнения</button></>:null}</div>;
    })}
    {fields.length>pageSize?<div className="activity-v7-actions"><button disabled={!page} onClick={()=>setPage(x=>x-1)}>Назад</button>
     <span>{page+1} / {Math.ceil(fields.length/pageSize)}</span><button disabled={(page+1)*pageSize>=fields.length} onClick={()=>setPage(x=>x+1)}>Далее</button></div>:null}
   </details>
  </>:null}
 </div>;
}
