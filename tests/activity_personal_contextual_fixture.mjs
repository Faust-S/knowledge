// Public, synthetic native UI witness. No real model response, private source
// or release permission. All contracts and plan hashes are built by Activity.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SOURCE,PROPOSAL,BUNDLE,FIELDS,preparePersonalExtractionRequest,reviewPersonalExtractionBundle}
 from '../modules/activity-base-anonymizer/personal-technology-extraction.mjs';
import {CONTEXTUAL_PROPOSAL,CONTEXTUAL_RESULTS,prepareContextualGeneralizationPlan,prepareContextualGeneralizationHandoff,
 collectContextualPlanProposals,reviewContextualGeneralizationPlan}
 from '../modules/activity-base-anonymizer/technology-disclosure-generalization.mjs';
import {personalRows,personalProposal} from './activity_technology_product_fixture.mjs';

export async function personalContextualWitness(){
 const rows=personalRows().slice(0,2);
 const source={status:SOURCE,workspace_id:'personal',rows,
  accepted_results:rows.map(r=>({occurrence_ref:r.occurrence_ref,task_ref:r.task_ref,accepted_digest:r.accepted_digest,
   result_digest:'a'.repeat(64),review_digest:'b'.repeat(64),
   summary:'Review commitments and separate deadlines from preferences.',
   claims:[],uncertainties:['Calendar dates not confirmed'],draft_artifacts:[],review_notes:'Keep deadlines distinct from preferences'})),
  export_allowed:false,iwxa_package:null};
 const req=await preparePersonalExtractionRequest(source),p=personalProposal();
 const values={...p,cadence_guidance:p.cadence.guidance};delete values.cadence;
 const fields=Object.fromEntries(FIELDS.map(k=>[k,{value:values[k],basis:'PROPOSED',refs:[],note:'Synthetic local qualification proposal'}]));
 const extraction={status:BUNDLE,source,request_sha256:req.request_sha256,task_ref:'TASK-extraction',
  accepted_digest:'f'.repeat(64),proposal:{profile:PROPOSAL,request_sha256:req.request_sha256,fields},export_allowed:false,iwxa_package:null};
 const base=(await reviewPersonalExtractionBundle(extraction)).product;
 assert.ok(base);
 const plan=await prepareContextualGeneralizationPlan(base,[],'ru',[]);
 const expected={title:'Weekly commitments review',purpose:'Review scheduled commitments and plan next steps',owner_purpose:'Owner-specific purpose'};
 const changes={'object_data.title':expected.title,'object_data.technology.purpose':expected.purpose};
 const proposals=[];
 // The small witness is one original handoff group set. Fail rather than
 // silently invent or truncate additional batches.
 const handoff=await prepareContextualGeneralizationHandoff(base,[],'ru',[],plan.plan_sha256,0);
 assert.equal(handoff.requests.length,plan.batches.length);
 for(const req of handoff.requests)proposals.push({profile:CONTEXTUAL_PROPOSAL,request_sha256:req.request_sha256,
  fields:Object.fromEntries(req.document.fields.map(f=>[f.path,Object.hasOwn(changes,f.path)?
   {decision:'REWRITE',value:changes[f.path],reason:'Generalize the original wording'}:
   {decision:'RETAIN',value:null,reason:'Preserve the original wording'}]))});
 const responses={profile:CONTEXTUAL_RESULTS,plan_sha256:plan.plan_sha256,base_product_sha256:base.product_sha256,
  proposals,export_allowed:false,iwxa_package:null};
 const collected=collectContextualPlanProposals(plan,[responses]);
 const review=await reviewContextualGeneralizationPlan(base,[],'ru',[],plan.plan_sha256,collected,[]);
 assert.equal(review.revision,null);
 assert.deepEqual(review.answered_batches.flatMap(b=>b.fields).filter(f=>f.recommended).map(f=>f.path).sort(),
  Object.keys(changes).sort());
 const confirmed=await reviewContextualGeneralizationPlan(base,[],'ru',[],plan.plan_sha256,collected,Object.keys(changes));
 assert.equal(confirmed.revision.preview.export_allowed,false);
 assert.equal(confirmed.revision.preview.object_data.title,expected.title);
 assert.equal(confirmed.revision.preview.object_data.technology.purpose,expected.purpose);
 return {extraction,responses,expected,base,revision:confirmed.revision.preview};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=resolve(process.argv[2]);await mkdir(dir,{recursive:true});
 const {extraction,responses,expected,revision}=await personalContextualWitness();
 for(const [name,value] of Object.entries({extraction,responses,expected,product:revision}))
  await writeFile(join(dir,name+'.json'),JSON.stringify(value),'utf8');
 console.log('ACTIVITY_PERSONAL_CONTEXTUAL_FIXTURE=PASS synthetic_model_output=YES');
}
