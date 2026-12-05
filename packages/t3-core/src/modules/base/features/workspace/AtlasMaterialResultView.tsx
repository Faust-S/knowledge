import {useMemo} from "react";
import type {AtlasMaterialPreview} from "../../../../t3/workspace-method-route-port.mjs";

// This is a read-only presentation of the original Atlas owner's response.
// No scheduling, forecast or conflict-resolution rules are implemented here.
type Row=Record<string,unknown>;
const record=(v:unknown):Row=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const rows=(v:unknown):Row[]=>Array.isArray(v)?v.filter(x=>x!==null&&typeof x==="object"&&!Array.isArray(x)) as Row[]:[];
const strings=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"&&!!x.trim()):[];
const labels:Record<string,string>={todo:"Не начата",in_progress:"В работе",doing:"В работе",done:"Завершена",blocked:"Заблокирована",
 active:"В работе",planned:"Запланирован",draft:"Черновик",paused:"Приостановлен",cancelled:"Отменён",completed:"Завершён",
 proposed:"Предложено",approved:"Утверждено",implemented:"Выполнено",rejected:"Отклонено",
 FOCUS_CLEARED:"Конфликт выбранной работы устранён",RELIEVED:"Конфликт уменьшен",TRADEOFF:"Есть компромисс",BLOCKED:"Недоступен"};
const scalar=(v:unknown):string=>typeof v==="string"&&v.trim()?v:typeof v==="number"&&Number.isFinite(v)?String(v):typeof v==="boolean"?(v?"Да":"Нет"):"Нет данных";
const status=(v:unknown)=>typeof v==="string"?labels[v]??v:scalar(v);
const date=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.slice(8,10)+"."+v.slice(5,7)+"."+v.slice(0,4):scalar(v);
const days=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?String(v)+" дн.":scalar(v);
const pct=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?String(v)+"%":scalar(v);
const pair=(a:unknown,b:unknown)=>scalar(a)+" → "+scalar(b);
const named=(r:Row,key:string,fallback:string)=>scalar(r[key]??r[fallback]);

export function readAtlasMaterialResult(preview:AtlasMaterialPreview):Row|null{
 const text=preview.originalText;
 if(typeof text!=="string"||new TextEncoder().encode(text).length>44000||text.includes("\0"))return null;
 const start=text.indexOf("\n\n");if(start<0)return null;
 try{
  const d=record(JSON.parse(text.slice(start+2)));
  if(d.owner!=="iwxa.atlas"||d.workspace_id!=="personal"||d.operation!==preview.operation||
   record(d.source).revision!==preview.atlasRevision||d.readOnly!==true||d.status!=="CALCULATED"||
   d.liveNativeHead!==false||d.acceptanceConfirmed!==false||
   !(d.mode==="VERIFIED_ARCHIVE_CALCULATION"||d.mode==="VERIFIED_NATIVE_HEAD_CALCULATION"&&d.nativeHeadRechecked===true)||
   !d.value||typeof d.value!=="object"||Array.isArray(d.value))return null;
  return d;
 }catch{return null;}
}
type Metric=readonly [string,string];
type Column=readonly [string,(r:Row)=>string];
type Display={heading?:string;metrics:Metric[];title:string;columns:Column[];items:Row[];page?:Row;notes:string[]};
const metric=(name:string,v:unknown):Metric=>[name,scalar(v)];
const column=(name:string,key:string,format:(v:unknown)=>string=scalar):Column=>[name,r=>format(r[key])];
const titleColumn=(name:string,key:string,fallback:string):Column=>[name,r=>named(r,key,fallback)];
const notesFrom=(v:Row)=>[...(typeof v.warning==="string"&&v.warning.trim()?[v.warning]:[]),...strings(v.conditions),...strings(v.globalIssues)];

export function atlasMaterialDisplay(d:Row):Display{
 const v=record(d.value),t=record(v.totals),notes=notesFrom(v);
 const basic={metrics:[] as Metric[],items:[] as Row[],columns:[] as Column[],title:"",notes};
 switch(d.operation){
 case "portfolio.schedule":return {...basic,
  metrics:[metric("Проектов",t.projects),metric("С расчётными датами",t.dated),metric("Риск нарушения срока",t.deadlineRisks),metric("Без расчётного финиша",t.unknown)],
  title:"Календарный график проектов",page:v,items:rows(v.rows),columns:[titleColumn("Проект","name","id"),
   column("Начало","projectedStart",date),column("Расчётный финиш","projectedFinish",date),column("Контрольный срок","deadline",date),
   column("Превышение срока","deadlineSlipDays",days),column("Требует проверки","needsReview")]};
 case "portfolio.resources":return {...basic,
  metrics:[metric("Ресурсов",t.assignees),metric("Выше мощности",t.potentialConflicts),metric("Вне доступности",t.outsideAvailability),metric("Работ без ресурса",t.unlinked)],
  title:"Ресурсы портфеля",page:v,items:rows(v.rows),columns:[titleColumn("Ресурс","label","id"),
   column("Мощность","capacityPct",pct),column("Работ","itemCount"),column("Перегрузка","overloadDays",days),
   column("Вне доступности","unavailableDays",days),column("Работ без дат","undatedWork")]};
 case "project.inspect":{const w=record(v.work);return {...basic,heading:named(v,"name","projectId"),
  metrics:[["Состояние проекта",status(v.status)],["Начало",date(v.startDate)],["Контрольный срок",date(v.dueDate)],metric("Работ",w.total)],
  title:"Работы проекта",page:w,items:rows(w.rows),columns:[titleColumn("Работа","title","id"),column("Состояние","state",status),
   ["Длительность",r=>typeof r.estimateDays==="number"?String(r.estimateDays)+(r.durationUnit==="working_days"?" раб. дн.":" кал. дн."):"Нет данных"],
   column("Фактическое начало","actualStartDate",date),column("Фактический финиш","actualFinishDate",date),column("Контрольный срок","dueDate",date)]};}
 case "project.forecast":return {...basic,heading:named(v,"projectName","projectId"),
  metrics:[["Дата оценки",date(v.asOf)],["Текущий плановый финиш",date(v.currentPlanFinish)],
   ["Прогнозный финиш",v.available===true?date(v.finish):"Не рассчитан"],["Превышение срока",days(v.deadlineSlipDays)]],
  title:"Работы и прогноз",items:rows(v.rows),columns:[titleColumn("Работа","title","id"),
   column("Остаток","remainingDays",days),column("Плановый финиш","currentPlanFinish",date),
   column("Прогнозный финиш","projectedFinish",date),column("Фактический финиш","actualFinish",date),column("Критическая","critical")]};
 case "project.recovery":return {...basic,heading:named(v,"projectName","projectId"),
  metrics:[["Дата оценки",date(v.asOf)],["Исходный финиш",date(v.beforeFinish)],["Исходное превышение срока",days(v.beforeSlip)]],
  title:"Варианты восстановления",items:[...rows(v.options),...(v.combined&&typeof v.combined==="object"?[record(v.combined)]:[])],
  columns:[titleColumn("Вариант","title","id"),column("Рассчитан","valid"),column("Финиш","afterFinish",date),
   column("Сдвиг","advanceDays",days),column("Оставшееся превышение","remainingSlip",days),column("Ограничение","reason")]};
 case "resource.inspect":{const c=record(v.current);return {...basic,heading:named(v,"resourceLabel","resourceId"),
  metrics:[["Дней перегрузки",days(c.overloadDays)],["Дней вне доступности",days(c.unavailableDays)],metric("Работ без дат",v.undatedWork)],
  title:"Участники ресурсного конфликта",items:rows(v.participants),columns:[column("Проект","projectName"),
   titleColumn("Работа","title","workId"),column("Доля","allocationPct",pct),column("Перегрузка","overloadDays",days),
   column("Вне доступности","unavailableDays",days),column("Резерв","reserveDays",days)]};}
 case "resource.compare":return {...basic,heading:named(v,"resourceLabel","resourceId"),
  metrics:[metric("Дней перегрузки исходного плана",record(record(v.baseline).current).overloadDays),metric("Дней вне доступности",record(record(v.baseline).current).unavailableDays)],
  title:"Сравнение вариантов",items:rows(v.options),columns:[titleColumn("Вариант","title","id"),column("Рассчитан","valid"),
   ["Дней перегрузки до и после",r=>pair(record(record(r.source).before).overloadDays,record(record(r.source).after).overloadDays)],
   ["Работ в конфликте до и после",r=>pair(record(r.assessment).conflictedWorkBefore,record(r.assessment).conflictedWorkAfter)],
   column("Результат","classification",status),["Ограничение",r=>scalar(r.blocker??r.reason)]]};
 default:return basic;
 }
}

export function AtlasMaterialResultView({preview}:{preview:AtlasMaterialPreview}){
 const d=useMemo(()=>readAtlasMaterialResult(preview),[preview]);
 const display=useMemo(()=>d?atlasMaterialDisplay(d):null,[d]);
 if(!d||!display)return null;
 const {heading,metrics,title,items,columns,page,notes}=display;
 const projection=record(d.projection);
 return <section className="min-w-0 space-y-2" aria-label="Содержание расчёта Atlas">
  <p className="text-xs text-slate-300">Сведения относятся к сохранённой редакции. Это не текущий план и не подтверждение исполнения работ.</p>
  {heading&&<h4 className="font-semibold break-words">{heading}</h4>}
  {projection.kind==="RESOURCE_OPTIONS_SUMMARY"&&<p className="text-xs text-slate-300">Сохранена сводка вариантов. Подробные повторяющиеся таблицы не включены в исходный материал.</p>}
  {!!metrics.length&&<dl className="grid grid-cols-1 sm:grid-cols-2 gap-2">{metrics.map(([label,value])=><div key={label} className="min-w-0 rounded border border-slate-700 p-2"><dt className="text-xs text-slate-300">{label}</dt><dd className="font-medium break-words">{value}</dd></div>)}</dl>}
  {title&&<><h4 className="font-semibold text-xs">{title}</h4>
   {page&&typeof page.total==="number"&&typeof page.offset==="number"&&<p className="text-xs">В материале {items.length} из {page.total}; начало выборки: {page.offset+1}. Показаны только сохранённые строки.</p>}
   {items.length?<div className="max-w-full overflow-x-auto"><table className="w-full text-xs text-left"><thead><tr>{columns.map(([label])=><th key={label} scope="col" className="border-b border-slate-700 px-2 py-1 font-medium">{label}</th>)}</tr></thead><tbody>{items.map((row,index)=><tr key={index} className="border-b border-slate-700">{columns.map(([label,format])=><td key={label} className="align-top px-2 py-1 break-words">{format(row)}</td>)}</tr>)}</tbody></table></div>:<p className="text-xs">Нет сохранённых строк для этого раздела.</p>}</>}
  {!!notes.length&&<details><summary className="text-xs font-medium">Условия и ограничения расчёта</summary><ul className="text-xs list-disc pl-4 space-y-1">{notes.map((note,i)=><li key={i}>{note}</li>)}</ul></details>}
  <details><summary className="text-xs font-medium">Исходный расчёт полностью</summary><pre className="max-w-full max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs p-2 rounded border border-slate-700">{preview.originalText}</pre></details>
 </section>;
}
