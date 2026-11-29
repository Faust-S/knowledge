// Activity local extraction of reusable corrective practice from recorded D05
// Results. No new result owner, quality gate, scheduler or technology format.
import {ActivityHold,sha256Canonical} from './engine.mjs';
import {practicalWordingKey,compareRelatedPracticalWordings} from './practical-rule-wording.mjs';
import {reviewD05RecurringTechnologies} from './d05-recurring-technology.mjs';
const need=(ok,code)=>{if(!ok)throw new ActivityHold(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const text=v=>typeof v==='string'&&v.trim()?v.trim():null;
const validNumber=v=>Number.isSafeInteger(v)&&v>0;
const adverse=new Set(['failed','passed_with_deviation','recheck_required']);
const positive=new Set(['passed','accepted_after_rework']);
const scopeKey=q=>JSON.stringify([q.control_number,q.scope,q.scope_number]);
const sameCanonical=(a,b)=>a.canonical_control_number===b.canonical_control_number&&(a.operation_id??null)===(b.operation_id??null);
const problemFor=(q,d)=>text(d.description)??text(q.comment)??text(q.deviation_type);
// These are reviewable chains of reported observations, not causal
// attribution. A later pass alone cannot identify which action worked.
function inspectControlCycle(q,scoped,linked){
 const issues=[];
 const sequences=scoped.map(v=>v.reported_sequence);
 const chronology=validNumber(q.reported_sequence)&&sequences.every(validNumber)&&new Set(sequences).size===sequences.length;
 if(!chronology)issues.push('CHRONOLOGY_UNCERTAIN');
 const later=chronology?scoped.filter(v=>v.reported_sequence>q.reported_sequence).sort((a,b)=>a.reported_sequence-b.reported_sequence):[];
 const last=later.at(-1),aligned=last&&sameCanonical(q,last)?last:null;
 if(chronology){
  if(!last)issues.push('NO_LATER_CHECK');
  else{
   if(later.some(v=>!sameCanonical(q,v)))issues.push('CONTROL_ALIGNMENT_CHANGED');
   if(!positive.has(last.status))issues.push('LAST_CHECK_NOT_POSITIVE');
   if(later.slice(0,-1).some(v=>!positive.has(v.status)))issues.push('INTERVENING_NONPOSITIVE_CHECK');
  }
 }
 if(!linked.length)issues.push('NO_LINKED_DEFECT');
 else{
  if(linked.some(({defect:d})=>!problemFor(q,d)||!text(d.resolution_note)))issues.push('MISSING_CORRECTION_DESCRIPTION');
  if(linked.some(({defect:d})=>d.disposition!=='rework'||d.status!=='resolved'))issues.push('DEFECT_NOT_RESOLVED_REWORK');
  const signatures=new Set(linked.map(({defect:d})=>JSON.stringify([
   practicalWordingKey(problemFor(q,d)??''),practicalWordingKey(text(d.resolution_note)??''),d.disposition,d.status,d.severity
  ])));
  if(signatures.size>1)issues.push('MULTIPLE_CORRECTION_DESCRIPTIONS');
 }
 return {aligned,issues};
}
export async function selectD05PracticalExperience(review,groupId,modelNumber,{includeCompatibleDeclarations=false}={}){
 const group=review?.groups?.find(g=>g.id===groupId);
 need(group?.model_numbers.includes(modelNumber)&&review.export_allowed===false&&typeof includeCompatibleDeclarations==='boolean','D05_LESSON_SELECTION');
 let numbers=[modelNumber];
 const draft=review.technology_draft?.groups?.find(g=>g.group_id===groupId);
 if(includeCompatibleDeclarations&&draft&&group.basis!=='AMBIGUOUS_OPERATION_OCCURRENCES'){
  const recurring=await reviewD05RecurringTechnologies(review,groupId);
  const family=recurring.families.find(f=>f.model_numbers.includes(modelNumber));
  // The recurring family checks its exact retained technical profile. Also
  // require the original complete normative comparison to have no differences
  // when extending practical evidence to other routes. This includes the
  // source context and fields intentionally omitted from the draft.
  const selected=review.recorded_execution_review?.profiles?.find(p=>p.model_number===modelNumber);
  if(family&&Array.isArray(selected?.matching_normative_models)&&selected.matching_normative_models.includes(modelNumber))
   numbers=family.model_numbers.filter(n=>selected.matching_normative_models.includes(n));
  // Older local projections have no per-profile proof and stay single-source.
 }
 const profiles=(review.recorded_execution_review?.profiles??[]).filter(p=>numbers.includes(p.model_number))
  .sort((a,b)=>a.model_number-b.model_number);
 const references=new Map(),source=[],orders=new Set(),duplicateOrders=new Set();
 for(const profile of profiles){
  for(const ref of profile.source_references??[])references.set(JSON.stringify([ref.value,ref.replacement,ref.kind]),ref);
  for(const report of profile.reports){
   const orderRefs=report.source_refs?.filter(r=>r.schema_id.endsWith('.production-order'))??[];
   need(orderRefs.length===1&&typeof orderRefs[0].object_id==='string'&&orderRefs[0].object_id.length>0,
    'D05_LESSON_ORDER_REFERENCE');
   const orderRef=orderRefs[0].object_id;
   if(orders.has(orderRef))duplicateOrders.add(orderRef);
   orders.add(orderRef);
   source.push({model_number:profile.model_number,report,order_ref:orderRef});
  }
 }
 // The same original order appearing under multiple projections is not
 // independent evidence. Exclude all copies rather than choose one.
 const reports=source.filter(s=>!duplicateOrders.has(s.order_ref));
 return {model_numbers:numbers,reports,duplicate_order_count:duplicateOrders.size,
  source_references:[...references.values()].sort((a,b)=>cmp(JSON.stringify(a),JSON.stringify(b)))};
}
export async function extractD05PracticalLessons(review,groupId,modelNumber,options){
 const scope=await selectD05PracticalExperience(review,groupId,modelNumber,options);
 return summarizeD05PracticalExperience(review,groupId,modelNumber,scope);
}
// Reuse the very same selected reports for the existing model document.
export async function summarizeD05PracticalExperience(review,groupId,modelNumber,scope){
 const {model_numbers,reports:source}=scope;
 const profile=review.technology_draft?.groups?.find(g=>g.group_id===groupId)?.profiles?.find(p=>p.model_number===modelNumber);
 const candidates=new Map(),control_attention=[];
 let excluded_unaligned_count=0;
 for(const {model_number,report,order_ref} of source){
  const orderKey=order_ref;
  const byScope=new Map(),byQuality=new Map(),cycles=new Map();
  for(const q of report.quality){
   if(q.kind!=='CONTROL_REPORT')continue;
   const key=scopeKey(q);
   if(!byScope.has(key))byScope.set(key,[]);
   byScope.get(key).push(q);
  }
  for(const [defectIndex,defect] of report.defects.entries()){
   const n=defect.quality_report_number;
   if(!byQuality.has(n))byQuality.set(n,[]);
   byQuality.get(n).push({defectIndex,defect});
  }
  for(const [index,q] of report.quality.entries()){
   if(q.kind!=='CONTROL_REPORT'||!validNumber(q.control_number)||!adverse.has(q.status))continue;
   const check=validNumber(q.canonical_control_number)?profile?.checks?.[q.canonical_control_number-1]:null;
   if(!check||check.operation_id!==(q.operation_id??null))continue;
   const linked=byQuality.get(index+1)??[];
   const cycle=inspectControlCycle(q,byScope.get(scopeKey(q)),linked);
   cycles.set(index+1,cycle);
   if(cycle.issues.length)control_attention.push({model_number,report_number:report.report_number,
    quality_report_number:index+1,check_id:check.id,operation_id:check.operation_id,
    scope:q.scope,scope_number:q.scope_number,status:q.status,defect_report_numbers:linked.map(v=>v.defectIndex+1),
    followup_quality_report_number:cycle.aligned?report.quality.indexOf(cycle.aligned)+1:null,
    followup_status:cycle.aligned?.status??null,issues:cycle.issues});
  }
  for(const [defectIndex,defect] of report.defects.entries()){
   const q=report.quality[defect.quality_report_number-1];
   if(!q||q.kind!=='CONTROL_REPORT'||!validNumber(q.control_number)||
      !['failed','passed_with_deviation','recheck_required'].includes(q.status))continue;
   const problem=problemFor(q,defect);
   const action=text(defect.resolution_note);
   if(!problem||!action)continue;
   // Plan order is never the identity of a canonical check, even in one
   // source. Keep the selected profile's symbolic scope for the portable rule.
   const controlNumber=q.canonical_control_number;
   const check=validNumber(controlNumber)?profile?.checks?.[controlNumber-1]:null;
   if(!check||check.operation_id!==(q.operation_id??null)){excluded_unaligned_count++;continue;}
   const cycle=cycles.get(defect.quality_report_number);
   const alignedFollowup=cycle.aligned,followup=alignedFollowup?.status??null;
   const recovered=cycle.issues.length===0;
   const key=JSON.stringify([controlNumber,q.operation_id??null,q.scope,q.deviation_type??null,defect.severity,
    defect.disposition,practicalWordingKey(problem),practicalWordingKey(action)]);
   let item=candidates.get(key);
   if(!item){item={control_number:controlNumber,check_id:check.id,control:q.control,operation_id:q.operation_id??null,
    key,problem,action,disposition:defect.disposition,scope:q.scope,severity:defect.severity,
    deviation_type:q.deviation_type??null,variants:new Map(),observations:[],orders:new Set(),recoveredOrders:new Set(),unresolvedOrders:new Set()};candidates.set(key,item);}
   const variantKey=JSON.stringify([problem,action]);
   let variant=item.variants.get(variantKey);
   if(!variant){variant={problem,action,orders:new Set(),observations:[]};item.variants.set(variantKey,variant);}
   const observation={model_number,report_number:report.report_number,quality_report_number:defect.quality_report_number,
    defect_report_number:defectIndex+1,followup_quality_report_number:alignedFollowup?report.quality.indexOf(alignedFollowup)+1:null,
    recorded_defect_status:defect.status,followup_status:followup,recorded_recheck:recovered,recheck_issues:cycle.issues};
   item.observations.push(observation);variant.observations.push(observation);variant.orders.add(orderKey);
   item.orders.add(orderKey);
   (recovered?item.recoveredOrders:item.unresolvedOrders).add(orderKey);
  }
 }
 const rows=[];
 for(const item of candidates.values()){
  const {orders,recoveredOrders,unresolvedOrders,variants:wordings,key,...rest}=item;
  const variants=[...wordings.values()].map(({orders,...v})=>({...v,order_count:orders.size}))
   .sort((a,b)=>b.order_count-a.order_count||cmp(a.problem,b.problem)||cmp(a.action,b.action));
  rest.problem=variants[0].problem;rest.action=variants[0].action;
  const state=unresolvedOrders.size?'REQUIRES_REVIEW':recoveredOrders.size?'REPORTED_CORRECTION_AND_RECHECK':'REQUIRES_REVIEW';
  const guidance=state==='REPORTED_CORRECTION_AND_RECHECK'?
   'При аналогичном отклонении («'+rest.problem+'») рассмотреть зарегистрированное корректирующее действие: '+rest.action+
   '. Повторно выполнить контроль «'+rest.control+'» по действующей карте качества. Не менять допуски и условия выпуска.':
   null;
  rows.push({...rest,lesson_id:'lesson_'+await sha256Canonical({groupId,modelNumber,key}),
   variants,wording_review_required:variants.length>1,
   order_count:orders.size,rechecked_order_count:[...recoveredOrders].filter(n=>!unresolvedOrders.has(n)).length,unresolved_order_count:unresolvedOrders.size,
   status:state,suggested_guidance:guidance&&guidance.length<=4096?guidance:null});
 }
 rows.sort((a,b)=>b.rechecked_order_count-a.rechecked_order_count||b.order_count-a.order_count||cmp(a.lesson_id,b.lesson_id));
 const related=compareRelatedPracticalWordings(rows.map(r=>({id:r.lesson_id,
  partition:JSON.stringify([r.control_number,r.operation_id,r.scope,r.deviation_type,r.severity,r.disposition]),
  sections:[r.problem,r.action],observations:[...new Set(r.observations.map(o=>o.model_number+':'+o.report_number))]})),{actionSection:1});
 return {status:'LOCAL_D05_PRACTICAL_LESSONS',source_model_number:modelNumber,related_candidates:related.pairs,related_comparison_limited:related.limited,
  source_sha256:await sha256Canonical({groupId,modelNumber,model_numbers,reports:source}),lessons:rows,control_attention,
  source_model_numbers:model_numbers,source_report_count:source.length,excluded_duplicate_order_count:scope.duplicate_order_count,excluded_unaligned_count,
  semantics:'RECORDED_CORRECTIONS_NOT_CAUSAL_PROOF',export_allowed:false,iwxa_package:null};
}
