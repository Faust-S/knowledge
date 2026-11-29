import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCE,PROPOSAL,BUNDLE,FIELDS,preparePersonalExtractionRequest,reviewPersonalExtractionBundle,reviewPersonalPracticalExperience} from '../modules/activity-base-anonymizer/personal-technology-extraction.mjs';
import {personalRows,personalProposal} from './activity_technology_product_fixture.mjs';
function source(){
 const rows=personalRows().slice(0,2);
 return {status:SOURCE,workspace_id:'personal',rows,accepted_results:rows.map((r,i)=>({
  occurrence_ref:r.occurrence_ref,task_ref:r.task_ref,accepted_digest:r.accepted_digest,
  result_digest:'a'.repeat(64),review_digest:'b'.repeat(64),
  summary:'Read commitments, separate deadlines from preferences. Private client '+i,
  claims:[{text:'Overdue work needs a reason',basis:'assumption',assumption:'No calendar confirmation'}],
  uncertainties:['Calendar dates not confirmed'],draft_artifacts:['Draft plan for next week'],
  review_notes:'Keep deadlines distinct from preferences'
 })),export_allowed:false,iwxa_package:null};
}
async function bundle(s=source()){
 const req=await preparePersonalExtractionRequest(s),p=personalProposal();
 const values={...p,cadence_guidance:p.cadence.guidance};delete values.cadence;
 const fields=Object.fromEntries(FIELDS.map(k=>[k,{value:values[k],basis:'PROPOSED',refs:[],note:'Recipient-specific proposal'}]));
 fields.instructions={value:p.instructions,basis:'SOURCE_SUPPORTED',refs:[{id:'evidence_001',path:'summary',quote:'separate deadlines from preferences'}],note:''};
 return {status:BUNDLE,source:s,request_sha256:req.request_sha256,task_ref:'TASK-extraction',accepted_digest:'f'.repeat(64),
  proposal:{profile:PROPOSAL,request_sha256:req.request_sha256,fields},export_allowed:false,iwxa_package:null};
}
test('request uses content and human review, source identity is local and order independent',async()=>{
 const s=source(),before=JSON.stringify(s),a=await preparePersonalExtractionRequest(s);
 const b=await preparePersonalExtractionRequest({...s,rows:[...s.rows].reverse(),accepted_results:[...s.accepted_results].reverse()});
 assert.equal(a.request_sha256,b.request_sha256);
 assert.match(a.document_text,/Private client 0/);
 assert.match(a.document_text,/Keep deadlines distinct/);
 assert.match(a.document_text,/HUMAN_ACCEPTED_DRAFT_NOT_EXTERNAL_EXECUTION/);
 assert.ok(!a.document_text.includes('TASK-private'));
 assert.equal(JSON.stringify(s),before);
 const edited=source();edited.accepted_results[0].review_notes='Different review';
 assert.notEqual((await preparePersonalExtractionRequest(edited)).request_sha256,a.request_sha256);
});
test('mixed histories, missing or duplicate result, other workspace rejected',async()=>{
 const s=source();s.rows[0].interval_seconds=86400;
 await assert.rejects(()=>preparePersonalExtractionRequest(s),{code:'TECHNOLOGY_EXTRACTION_VARIANT_MIX'});
 const b=source();b.accepted_results[0].accepted_digest='e'.repeat(64);
 await assert.rejects(()=>preparePersonalExtractionRequest(b),{code:'TECHNOLOGY_EXTRACTION_RESULT_BINDING'});
 const d=source();d.accepted_results[1]=d.accepted_results[0];
 await assert.rejects(()=>preparePersonalExtractionRequest(d),{code:'TECHNOLOGY_EXTRACTION_RESULT_COVERAGE'});
 await assert.rejects(()=>preparePersonalExtractionRequest({...source(),workspace_id:'company'}),{code:'TECHNOLOGY_EXTRACTION_PERSONAL_SOURCE'});
});
test('source-linked proposal produces only the existing transferable product content',async()=>{
 const b=await bundle(),r=await reviewPersonalExtractionBundle(b);
 assert.equal(r.product.object_data.target,'PERSONAL_AGENT_TASK_PROMPT');
 assert.equal(r.product.object_data.technology.cadence.mode,'RECIPIENT_INTERVAL');
 const text=JSON.stringify(r.product.object_data);
 for(const value of ['Private client','TASK-private','source_sha256','accepted_digest','context_flags'])assert.ok(!text.includes(value));
 assert.equal(r.product.export_allowed,false);
 assert.equal(r.proposed_fields.length,8);
 assert.equal(r.evidence_semantics,'EXACT_QUOTATIONS_NOT_SEMANTIC_PROOF');
});
test('missing fields remain explicit instead of manufacturing a complete package',async()=>{
 const b=await bundle();b.proposal.fields.inputs={value:null,basis:'MISSING',refs:[],note:'Required inputs not established'};
 const r=await reviewPersonalExtractionBundle(b);
 assert.deepEqual(r.missing_fields,['inputs']);assert.equal(r.product,null);
 b.proposal.fields.inputs.value='Made-up input';
 await assert.rejects(()=>reviewPersonalExtractionBundle(b),{code:'TECHNOLOGY_EXTRACTION_UNKNOWN_VALUE'});
});
test('false quotes, stale result, extra keys and invalid proposal basis rejected',async()=>{
 const b=await bundle();b.proposal.fields.instructions.refs[0].quote='fabricated';
 await assert.rejects(()=>reviewPersonalExtractionBundle(b),{code:'TECHNOLOGY_EXTRACTION_REFERENCE_NOT_FOUND'});
 const c=await bundle();c.source.accepted_results[0].summary+=' changed';
 await assert.rejects(()=>reviewPersonalExtractionBundle(c),{code:'TECHNOLOGY_EXTRACTION_REQUEST_CHANGED'});
 const d=await bundle();d.proposal.fields.title.note='';
 await assert.rejects(()=>reviewPersonalExtractionBundle(d),{code:'TECHNOLOGY_EXTRACTION_FIELD_BASIS'});
 const e=await bundle();e.proposal.fields.permissions={value:true};
 await assert.rejects(()=>reviewPersonalExtractionBundle(e),{code:'TECHNOLOGY_EXTRACTION_REQUEST_CHANGED'});
});
test('oversized evidence is refused, not silently clipped',async()=>{
 const s=source();s.accepted_results[0].draft_artifacts=['x'.repeat(12000),'x'.repeat(12000),'x'.repeat(12000),'x'.repeat(12000)];
 await assert.rejects(()=>preparePersonalExtractionRequest(s),{code:'TECHNOLOGY_EXTRACTION_MODEL_INPUT_LIMIT'});
});

test('Activity alone extracts recurring explicit review criteria and context limitations from the accepted source',async()=>{
 const data=source();
 data.accepted_results[0].review_notes+='\nKeep deadlines distinct from preferences\nGood result\nНе подтверждено наличие договора\nНе считать оплату выполненной без подтверждения';
 data.accepted_results[1].review_notes+='\nGood result\nНе подтверждено наличие договора\nНе считать оплату выполненной без подтверждения';
 const view=await reviewPersonalPracticalExperience(data);
 assert.equal(view.occurrence_count,2);assert.equal(view.rules.length,3);
 const criterion=view.rules.find(r=>r.source_text==='Keep deadlines distinct from preferences');
 assert.equal(criterion.source_text,'Keep deadlines distinct from preferences');
 assert.equal(criterion.occurrence_count,2);assert.equal(criterion.evidence.length,2);
 assert.equal(view.rules.find(r=>r.kind==='REPORTED_CONTEXT_LIMITATION').source_text,'Calendar dates not confirmed');
 assert.ok(view.rules.some(r=>r.source_text==='Не считать оплату выполненной без подтверждения'));
 assert.ok(!view.rules.some(r=>r.source_text==='Good result'||r.source_text==='Overdue work needs a reason'||r.source_text==='Не подтверждено наличие договора'));
 assert.equal(view.export_allowed,false);
 assert.ok(view.single_candidates.every(r=>r.occurrence_count===1));
 const reversed=await reviewPersonalPracticalExperience({...data,rows:[...data.rows].reverse(),accepted_results:[...data.accepted_results].reverse()});
 assert.deepEqual(reversed,view);
 // The local extractor does not inherit the model input size limit.
 data.accepted_results[0].draft_artifacts=['x'.repeat(12000),'y'.repeat(12000),'z'.repeat(12000),'w'.repeat(12000)];
 assert.equal((await reviewPersonalPracticalExperience(data)).rules.length,3);
});

test('recognized action wordings share a review candidate but differing conditions remain separate',async()=>{
 const data=source();
 data.accepted_results[0].review_notes='Проверить наличие договора до оплаты.\nПроверить лимит 100 руб.\nПроверить наличие договора до оплаты.';
 data.accepted_results[1].review_notes='Проверьте наличие договора до оплаты\nПроверьте лимит 200 руб.\nПроверьте наличие договора после оплаты';
 const r=await reviewPersonalPracticalExperience(data);
 const rule=r.rules.find(x=>x.kind==='HUMAN_REVIEW_CRITERION');
 assert.ok(rule);
 assert.equal(r.rules.filter(x=>x.kind==='HUMAN_REVIEW_CRITERION').length,1);
 assert.equal(rule.occurrence_count,2);
 assert.equal(rule.variants.length,2);
 assert.equal(rule.wording_review_required,true);
 assert.deepEqual(rule.variants.map(x=>x.occurrence_count),[1,1]);
 assert.ok(rule.variants.every(x=>x.source_text.includes('до оплаты')));
 assert.equal(rule.evidence.length,2);
});

test('nonidentical owner instructions become review candidates, not automatically repeated rules',async()=>{
 const data=source();
 data.accepted_results[0].review_notes='Проверить наличие подписанного договора до оплаты.\nПроверить лимит 100 рублей.';
 data.accepted_results[1].review_notes='Проверьте наличие договора с подписью до оплаты.\nПроверьте лимит 200 рублей.';
 const r=await reviewPersonalPracticalExperience(data);
 assert.equal(r.rules.filter(x=>x.kind==='HUMAN_REVIEW_CRITERION').length,0);
 assert.equal(r.related_candidates.length,1);
 assert.equal(r.related_candidates[0].distinct_observations,2);
 assert.ok(r.related_candidates[0].shared_terms.includes('договора'));
 assert.equal(r.related_candidates[0].left.evidence.length,1);
 assert.equal(r.related_candidates[0].right.evidence.length,1);
 assert.equal(r.single_candidates.filter(x=>x.kind==='HUMAN_REVIEW_CRITERION').length,4);
 data.accepted_results[1].review_notes=data.accepted_results[1].review_notes.replace('до оплаты','после оплаты');
 assert.equal((await reviewPersonalPracticalExperience(data)).related_candidates.length,0);
});

test('model review keeps one-off conditions and reports direct coverage without treating quotations as meaning',async()=>{
 const data=source();
 data.accepted_results[0].review_notes='Проверить наличие договора до оплаты.\nНе отправлять документы без согласия владельца.';
 data.accepted_results[1].review_notes='Проверить наличие договора до оплаты.';
 data.accepted_results[1].uncertainties.push('Нет подтверждения доступности банковской выписки');
 const b=await bundle(data),fields=b.proposal.fields;
 const original='Проверить наличие договора до оплаты.';
 fields.result_requirements={value:[original],basis:'SOURCE_SUPPORTED',
  refs:[{id:'evidence_001',path:'review_notes',quote:original}],note:''};
 const result=await reviewPersonalExtractionBundle(b);
 const recurring=result.practical_experience.rules.find(r=>r.source_text===original);
 assert.ok(recurring);assert.equal(recurring.occurrence_count,2);
 const direct=result.practical_coverage.find(c=>c.rule_id===recurring.rule_id);
 assert.equal(direct.exact_in_expected_field,true);
 assert.deepEqual(direct.cited_by,['result_requirements']);
 const single=result.practical_experience.single_candidates.find(r=>r.source_text.includes('Не отправлять документы'));
 assert.ok(single);assert.equal(single.occurrence_count,1);
 assert.ok(result.practical_experience.single_candidates.some(r=>r.kind==='REPORTED_CONTEXT_LIMITATION'));
 assert.deepEqual(result.practical_coverage.find(c=>c.rule_id===single.rule_id).cited_by,[]);
 fields.result_requirements.refs[0].quote='наличие договора';
 fields.result_requirements.value=['Сопоставить обязательства'];
 const changed=await reviewPersonalExtractionBundle(b);
 assert.deepEqual(changed.practical_coverage.find(c=>c.rule_id===recurring.rule_id).cited_by,[]);
 assert.equal(changed.practical_coverage.find(c=>c.rule_id===recurring.rule_id).exact_in_expected_field,false);
 assert.equal(changed.request_sha256,result.request_sha256);
 assert.equal(changed.product.export_allowed,false);
});

test('personal extraction marks concrete content gaps before a complete product is available',async()=>{
 const b=await bundle();
 b.proposal.fields.instructions={value:'Выполнить задачу',basis:'PROPOSED',refs:[],note:'Generic suggestion'};
 b.proposal.fields.inputs={value:null,basis:'MISSING',refs:[],note:'Not known'};
 const result=await reviewPersonalExtractionBundle(b);
 assert.equal(result.product,null);
 assert.ok(result.attention_fields.includes('instructions'));
 assert.ok(result.content_issues.some(i=>i.field==='instructions'&&i.code==='GENERIC_PROCEDURE'));
 assert.ok(!result.attention_fields.includes('inputs'));
 assert.equal(result.export_allowed,false);
});

test('conditional practical instructions preserve predicates and multiline scope',async()=>{
 const data=source();
 data.accepted_results[0].review_notes='Перед запуском станка проверить положение упора.\nЕсли материал сухой, проверить ширину первой детали.\nЕсли не получено согласование:\n- Не отправлять документы.\n- Проверить полномочия.\n\nПеред запуском станка решили проверить упор.';
 data.accepted_results[1].review_notes='Перед запуском станка проверить положение упора.\nЕсли материал влажный, проверить ширину первой детали.\nЕсли не получено согласование:\n- Не отправлять документы.\n- Проверить полномочия.';
 const out=await reviewPersonalPracticalExperience(data);
 assert.ok(out.rules.some(r=>r.source_text==='Перед запуском станка проверить положение упора.'&&r.occurrence_count===2));
 assert.ok(out.single_candidates.some(r=>r.source_text.startsWith('Если материал сухой')));
 assert.ok(out.single_candidates.some(r=>r.source_text.startsWith('Если материал влажный')));
 assert.equal(out.related_candidates.length,0);
 assert.equal(out.conditional_blocks.length,1);
 assert.equal(out.conditional_blocks[0].observation_ids.length,2);
 assert.match(out.conditional_blocks[0].text,/Если не получено согласование:\n- Не отправлять документы/);
 assert.ok(![...out.rules,...out.single_candidates].some(r=>r.source_text==='Не отправлять документы.'||r.source_text==='Проверить полномочия.'||r.source_text.includes('решили')));
});
test('a related wording from another accepted result can be compared with an established repeated rule',async()=>{
 const data=source();
 data.accepted_results[0].review_notes='Проверить наличие подписанного договора до оплаты.';
 data.accepted_results[1].review_notes='Проверить наличие подписанного договора до оплаты.';
 const next=structuredClone(data.rows[1]),accepted=structuredClone(data.accepted_results[1]);
 next.occurrence_ref='OCC-003';next.task_ref='TASK-003';next.task_digest='8'.repeat(64);next.accepted_digest='9'.repeat(64);
 Object.assign(accepted,{occurrence_ref:next.occurrence_ref,task_ref:next.task_ref,accepted_digest:next.accepted_digest,
  review_notes:'Проверить наличие договора с подписью до оплаты.'});
 data.rows.push(next);data.accepted_results.push(accepted);
 const result=await reviewPersonalPracticalExperience(data);
 assert.equal(result.related_candidates.length,1);
 const pair=result.related_candidates[0];
 assert.deepEqual([pair.left.occurrence_count,pair.right.occurrence_count].sort(),[1,2]);
 assert.equal(pair.distinct_observations,3);
});

test('nested conditions remain inside the original block and require deliberate model review',async()=>{
 const data=source();
 data.accepted_results[0].review_notes='Если заказ согласован:\n- Если доступна выписка, проверить остаток.\n- Проверить лимит.\n\nПроверить срок заказа.';
 const out=await reviewPersonalPracticalExperience(data);
 assert.equal(out.conditional_blocks.length,1);
 assert.match(out.conditional_blocks[0].text,/Если заказ согласован:\n- Если доступна выписка, проверить остаток/);
 assert.ok(![...out.rules,...out.single_candidates].some(r=>r.source_text.includes('доступна выписка')||r.source_text==='Проверить лимит.'));
 assert.ok(out.single_candidates.some(r=>r.source_text==='Проверить срок заказа.'));
 const b=await bundle(data),review=await reviewPersonalExtractionBundle(b);
 assert.ok(review.attention_fields.includes('instructions'));
 assert.ok(review.attention_fields.includes('result_requirements'));
});

test('omitted or misplaced practical criteria and recipient context require deliberate field completion',async()=>{
 const data=source();
 const rule='Keep deadlines distinct from preferences',limitation='Calendar dates not confirmed';
 const b=await bundle(data),fields=b.proposal.fields;
 const initial=await reviewPersonalExtractionBundle(b);
 assert.ok(initial.attention_fields.includes('result_requirements'));
 assert.ok(initial.attention_fields.includes('context_requirements'));
 assert.ok(initial.practical_coverage.every(c=>c.review_required));
 fields.instructions.refs.push({id:'evidence_001',path:'review_notes',quote:rule});
 fields.result_requirements.value=[rule];
 fields.context_requirements.value=['Уточнить у получателя сведения, связанные с ограничением: «'+limitation+'».'];
 const misplaced=await reviewPersonalExtractionBundle(b);
 const c=misplaced.practical_coverage.find(x=>x.expected_field==='result_requirements');
 assert.equal(c.exact_in_expected_field,true);assert.equal(c.review_required,true);
 fields.result_requirements.refs=[{id:'evidence_001',path:'review_notes',quote:rule}];
 fields.context_requirements.refs=[{id:'evidence_001',path:'uncertainties.0',quote:limitation}];
 const direct=await reviewPersonalExtractionBundle(b);
 assert.ok(direct.practical_coverage.every(c=>!c.review_required));
 assert.ok(!direct.attention_fields.includes('result_requirements'));
 assert.ok(!direct.attention_fields.includes('context_requirements'));
 assert.equal(direct.product.export_allowed,false);
});

test('reopened extraction retains the exact preliminary Agent plan and transfers only confirmed edits to the standalone form',async()=>{
 const {prepareContextualGeneralizationPlan,prepareContextualGeneralizationHandoff,collectContextualPlanProposals,reviewContextualGeneralizationPlan,CONTEXTUAL_PROPOSAL,CONTEXTUAL_RESULTS}=await import('../modules/activity-base-anonymizer/technology-disclosure-generalization.mjs');
 const {mergePersonalContextualForm}=await import('../desktop/src/personal-contextual-form.mjs');
 const data=await bundle(),first=(await reviewPersonalExtractionBundle(data)).product,base=(await reviewPersonalExtractionBundle(JSON.parse(JSON.stringify(data)))).product;
 assert.equal(base.product_sha256,first.product_sha256);
 const plan=await prepareContextualGeneralizationPlan(first,[],'ru',[]);
 const reopened=await prepareContextualGeneralizationPlan(base,[],'ru',[]);
 assert.equal(plan.plan_sha256,reopened.plan_sha256);
 const proposals=[];
 for(let i=0;i<plan.batches.length;){
  const handoff=await prepareContextualGeneralizationHandoff(first,[],'ru',[],plan.plan_sha256,i);
  for(const req of handoff.requests)proposals.push({profile:CONTEXTUAL_PROPOSAL,request_sha256:req.request_sha256,
   fields:Object.fromEntries(req.document.fields.map(f=>[f.path,f.path==='object_data.title'?{decision:'REWRITE',value:'Weekly commitments review',reason:'Generalize the title'}:{decision:'RETAIN',value:null,reason:'Keep the current wording'}]))});
  assert.ok(handoff.requests.length);i+=handoff.requests.length;
 }
 const responses={profile:CONTEXTUAL_RESULTS,plan_sha256:plan.plan_sha256,base_product_sha256:first.product_sha256,proposals,export_allowed:false,iwxa_package:null};
 const loaded=collectContextualPlanProposals(reopened,[responses]);
 const preliminary=await reviewContextualGeneralizationPlan(base,[],'ru',[],reopened.plan_sha256,loaded,[]);
 assert.equal(preliminary.revision,null);
 assert.equal(preliminary.export_allowed,false);
 const confirmed=await reviewContextualGeneralizationPlan(base,[],'ru',[],reopened.plan_sha256,loaded,['object_data.title']);
 assert.equal(confirmed.revision.preview.export_allowed,false);
 const form={title:'',purpose:'Owner wording',inputs:'',outputs:'',applicability:'',instructions:'',requirements:'',contexts:'',cadenceGuidance:''};
 const result=mergePersonalContextualForm(form,base,confirmed.revision.preview);
 assert.deepEqual(result.applied,['title']);
 assert.deepEqual(result.form,{...form,title:'Weekly commitments review'});
 assert.equal(form.title,'');
 const conflict=mergePersonalContextualForm({...form,title:'Owner title'},base,confirmed.revision.preview);
 assert.deepEqual(conflict.conflicts,['title']);assert.equal(conflict.form.title,'Owner title');
 assert.deepEqual(mergePersonalContextualForm(result.form,base,confirmed.revision.preview).unchanged,['title']);
 assert.throws(()=>collectContextualPlanProposals(reopened,[{...responses,base_product_sha256:'0'.repeat(64)}]));
});

test('native witness fixture preserves current owner wording and applies the other confirmed field',async()=>{
 const {personalContextualWitness}=await import('./activity_personal_contextual_fixture.mjs');
 const {mergePersonalContextualForm}=await import('../desktop/src/personal-contextual-form.mjs');
 const {base,revision,expected}=await personalContextualWitness();
 const form={title:'',purpose:expected.owner_purpose,inputs:'',outputs:'',applicability:'',instructions:'',requirements:'',contexts:'',cadenceGuidance:''};
 const result=mergePersonalContextualForm(form,base,revision);
 assert.deepEqual(result.applied,['title']);assert.deepEqual(result.conflicts,['purpose']);
 assert.equal(result.form.title,expected.title);assert.equal(result.form.purpose,expected.owner_purpose);
 assert.equal(form.title,'');
 const untouched=structuredClone(base),multiline=structuredClone(base);
 multiline.object_data.technology.result_requirements=['One criterion\nwith two lines'];
 assert.deepEqual(mergePersonalContextualForm(form,base,multiline).conflicts,['requirements']);
 const cadence=structuredClone(base);cadence.object_data.technology.cadence.guidance='Review on a regular schedule';
 assert.deepEqual(mergePersonalContextualForm(form,base,cadence,true).conflicts,['cadenceGuidance']);
 assert.deepEqual(base,untouched);
});
