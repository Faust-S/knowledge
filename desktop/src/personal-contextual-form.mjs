import {validateTechnologyProduct,PERSONAL_TARGET} from '../../modules/activity-base-anonymizer/technology-product.mjs';

// Only a local form projection. The original contextual reviewer owns comparison,
// selection, and base-digest verification; no new product or transfer format.
function project(preview){
 if(preview?.status!=='LOCAL_TECHNOLOGY_PRODUCT_PREVIEW'||preview.export_allowed!==false||preview.iwxa_package!==null)throw Error('PERSONAL_CONTEXTUAL_PREVIEW');
 const p=validateTechnologyProduct(preview.object_data);
 if(p.target!==PERSONAL_TARGET||p.technology.cadence.mode!=='RECIPIENT_INTERVAL')throw Error('PERSONAL_CONTEXTUAL_TARGET');
 const t=p.technology;
 return {title:p.title,purpose:t.purpose,inputs:t.inputs,outputs:t.outputs,applicability:t.applicability,
  instructions:t.instructions,requirements:t.result_requirements,contexts:t.context_requirements,cadenceGuidance:t.cadence.guidance};
}
const serialize=v=>Array.isArray(v)?v.join('\n'):v;
const representable=v=>Array.isArray(v)?JSON.stringify(v)===JSON.stringify(v.join('\n').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)):v.trim()===v;
export function mergePersonalContextualForm(form,base,revision,retain=false){
 const before=project(base),after=project(revision),next={...form},applied=[],unchanged=[],conflicts=[];
 for(const key of Object.keys(before)){
  if(JSON.stringify(before[key])===JSON.stringify(after[key]))continue;
  const old=serialize(before[key]),value=serialize(after[key]);
  // Do not silently split a multiline criterion or switch the user's cadence.
  if((retain&&key==='cadenceGuidance')||!representable(before[key])||!representable(after[key])){conflicts.push(key);continue;}
  if(form[key]===value){unchanged.push(key);continue;}
  if(form[key]===''||form[key]===old){next[key]=value;applied.push(key);}
  else conflicts.push(key);
 }
 return {form:next,applied,unchanged,conflicts};
}
