import {useState} from 'react';
import type {ProductRevisionReview,TextChangeReview,TransferContentIssue} from '../../modules/activity-base-anonymizer/technology-product-revision.mjs';
const markers:Record<TextChangeReview['changed_markers'][number]['kind'],string>={NUMBERS:'Числовые фрагменты',DESIGNATIONS:'Марки и нормативные обозначения',UNITS:'Единицы измерения',COMPARISONS:'Знаки сравнения',CONDITIONS:'Условия и последовательность',OBLIGATIONS:'Запреты и обязательность'};
const fields:Record<string,string>={title:'Название',technology:'Технология',terms:'Общие условия',purpose:'Назначение',inputs:'Входы',outputs:'Результат',applicability:'Применимость',instructions:'Инструкция',result_requirements:'Критерии результата',context_requirements:'Локальный контекст',operations:'Операции',quality_checks:'Контроль качества',label:'Наименование',role:'Роль',equipment_requirement:'Оборудование',material_requirement:'Материал',adaptation_guidance:'Адаптация',local_context_guidance:'Локальные требования',responsible_role:'Ответственный',declared_fields:'Требования',parameters:'Параметры',route_parameters:'Параметры маршрута',cadence:'Периодичность',guidance:'Правило адаптации',value:'Значение'};
const label=(path:string)=>path.split('.').slice(1).map(k=>fields[k]??(/^\d+$/.test(k)?String(Number(k)+1):k)).join(' / ');
const show=(items:string[])=>items.length?items.join(' · '):'нет';
export const contentIssueLabels:Record<TransferContentIssue['code'],string>={EXPLICIT_PLACEHOLDER:'Не заполнено содержательное условие',
 GENERIC_PROCEDURE:'Общая фраза вместо практического указания',PARAMETER_WITHOUT_SELECTION_RULE:'Нет правила выбора параметра',
 IDENTICAL_DISTINCT_ROLES:'Разные поля содержат одинаковое условие',GENERIC_RESOURCE_REQUIREMENT:'Не определено функциональное требование к ресурсу или исполнителю'};
const blockerLabels:Record<string,string>={TECHNOLOGY_PERSONAL_RECIPIENT_MESSAGE_LIMIT:'Инструкция превышает объём задания Agent',
 TECHNOLOGY_D05_DURATION_REQUIRES_FIXED_UNIT:'Не согласованы длительность и единица времени',
 TECHNOLOGY_D05_GUIDANCE_SCOPE_UNRESOLVED:'Не определена область практических правил'};
export function ProductRevisionComparison({review,disabled=false,onConfirm,onCancel}:{
 review:ProductRevisionReview;disabled?:boolean;onConfirm:()=>void;onCancel:()=>void;
}){
 const [page,setPage]=useState(0),[issuePage,setIssuePage]=useState(0),[matchPage,setMatchPage]=useState(0),[acknowledged,setAcknowledged]=useState(false);
 const warnings=review.edits.filter(e=>e.text_review.changed_markers.length>0).length;
 const content=review.content_review,matches=review.known_match_review;
 const introduced=new Set(content.introduced_issues.map(i=>i.path+'|'+i.code));
 const issues=[...content.remaining_issues].sort((a,b)=>Number(introduced.has(b.path+'|'+b.code))-Number(introduced.has(a.path+'|'+a.code)));
 const needsAcknowledgement=warnings>0||content.introduced_issues.length>0||content.introduced_recipient_blockers.length>0||!!matches?.introduced_field_count;
 return <div className="activity-domain-group">
  <h4>Сравнение редакций технологии</h4>
  <p>Изменяется полей: {review.edits.length}. Полей с изменившимися числовыми, условными или обязательными выражениями: {warnings}.</p>
  <div className="activity-v7-stats">
   <div><strong>{content.previous_issue_count} → {issues.length}</strong><span>Содержательных пробелов</span></div>
   <div><strong>{content.resolved_issues.length}</strong><span>Устранено</span></div>
   <div><strong>{content.introduced_issues.length}</strong><span>Появилось</span></div>
  </div>
  {issues.length?<details><summary>Оставшиеся предметные условия ({issues.length})</summary>
   {issues.slice(issuePage*5,(issuePage+1)*5).map(i=><div className="activity-domain-op" key={i.path+'|'+i.code}>
    <strong>{label(i.path)}</strong><span>{contentIssueLabels[i.code]}{introduced.has(i.path+'|'+i.code)?' (новое)':''}</span>
    {i.related_paths.length?<span>Сопоставьте: {i.related_paths.map(label).join('; ')}</span>:null}
   </div>)}
   {issues.length>5?<div className="activity-v7-actions"><button disabled={!issuePage} onClick={()=>setIssuePage(p=>p-1)}>Назад</button><span>{issuePage+1} / {Math.ceil(issues.length/5)}</span><button disabled={(issuePage+1)*5>=issues.length} onClick={()=>setIssuePage(p=>p+1)}>Далее</button></div>:null}
  </details>:null}
  {content.recipient_readiness.target==='PERSONAL_AGENT_TASK_PROMPT'?<p>Итоговая инструкция: {content.recipient_readiness.required_prompt_characters} из {content.recipient_readiness.prompt_limit} символов. Доступный контекст получателя: {content.recipient_readiness.recipient_context_capacity} символов.</p>:null}
  {content.recipient_readiness.blockers.map(code=><p key={code} className="activity-v7-note hold">{blockerLabels[code]??code}{content.introduced_recipient_blockers.includes(code)?' (новое)':''}.</p>)}
  {matches?<details><summary>Известные совпадения в фактической редакции: {matches.previous_field_count} → {matches.remaining_field_count} полей</summary>
   <p>Очищено полей: {matches.cleared_field_count}. Появилось совпадений в новых полях: {matches.introduced_field_count}. Нередактируемых полей с совпадениями: {matches.remaining_fixed_field_count}. Это сверка с исходным списком, а не новая проверка Presidio.</p>
   {matches.remaining_fields.slice(matchPage*5,(matchPage+1)*5).map(row=><p key={row.path}>{label(row.path)}: {row.match_count}{row.edit_kind==='FIXED'?' · фиксированное поле':row.changed?' · изменено':' · без изменения'}</p>)}
   {matches.remaining_fields.length>5?<div className="activity-v7-actions"><button disabled={!matchPage} onClick={()=>setMatchPage(p=>p-1)}>Назад</button><span>{matchPage+1} / {Math.ceil(matches.remaining_fields.length/5)}</span><button disabled={(matchPage+1)*5>=matches.remaining_fields.length} onClick={()=>setMatchPage(p=>p+1)}>Далее</button></div>:null}
  </details>:null}
  {review.edits.slice(page*5,(page+1)*5).map(e=><div key={e.path} className="activity-domain-op">
   <strong>{label(e.path)}</strong>
   <span>Было</span><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{e.previous}</p>
   <span>Стало</span><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{e.replacement}</p>
   {e.text_review.changed_markers.map(m=><p key={m.kind} className="activity-v7-note hold">{markers[m.kind]}: {show(m.before)} → {show(m.after)}</p>)}
  </div>)}
  {review.edits.length>5?<div className="activity-v7-actions"><button disabled={disabled||!page} onClick={()=>setPage(p=>p-1)}>Назад</button><span>{page+1} / {Math.ceil(review.edits.length/5)}</span><button disabled={disabled||(page+1)*5>=review.edits.length} onClick={()=>setPage(p=>p+1)}>Далее</button></div>:null}
  <p>Сравнение выявляет изменение выражений, но не устанавливает смысловую эквивалентность. Проверьте, что в новой редакции сохранены полезные условия, исключения и правила выполнения.</p>
  {needsAcknowledgement?<label><input type="checkbox" disabled={disabled} checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/> Проверены изменившиеся условия, новые пробелы и совпадения</label>:null}
  <div className="activity-v7-actions"><button className="activity-v7-primary" disabled={disabled||(needsAcknowledgement&&!acknowledged)} onClick={onConfirm}>Применить редакцию</button><button disabled={disabled} onClick={onCancel}>Отменить</button></div>
 </div>;
}
