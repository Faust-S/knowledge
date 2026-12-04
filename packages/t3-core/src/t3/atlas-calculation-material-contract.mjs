// An ordinary subject material in the original T2/T3 Object graph.
// No new archive, storage, task, grant, planning engine or execution protocol.
export const ATLAS_CALCULATION_MATERIAL_SCHEMA='iwxa.atlas.calculation-material';
export const ATLAS_CALCULATION_MATERIAL_VERSION='1.0.0';
export const ATLAS_CALCULATION_MATERIAL_EVENT='iwxa.atlas.calculation-material.saved';
export const ATLAS_CALCULATION_MATERIAL_PREFIX='atlas-material:';
export const ATLAS_CALCULATION_MATERIAL_KIND='IWXA_ATLAS_CALCULATION_MATERIAL/1';
export const ATLAS_MATERIAL_OPERATIONS=Object.freeze([
 'portfolio.schedule','portfolio.resources','project.inspect','project.forecast',
 'project.recovery','resource.inspect','resource.compare',
]);
const hex={type:'string',pattern:'^[a-f0-9]{64}$'};
export const ATLAS_CALCULATION_MATERIAL_DECLARATION=Object.freeze({
 schema_version:ATLAS_CALCULATION_MATERIAL_VERSION,preserve_unknown:false,embedded:{},
 json_schema:{type:'object',additionalProperties:false,
  properties:{
   schema:{const:ATLAS_CALCULATION_MATERIAL_KIND},
   title:{type:'string',minLength:1,maxLength:240},
   sourceWorkspaceId:{type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$'},
   agentWorkspaceId:{const:'personal'},
   receiptId:{type:'string',pattern:'^TRR-[A-Za-z0-9_-]{1,100}$'},
   outputDigest:hex,sha256:hex,
   operation:{enum:ATLAS_MATERIAL_OPERATIONS},
   atlasSourceCommit:{type:'string',pattern:'^[a-f0-9]{40}$'},
   atlasRevision:{type:'string',pattern:'^(0|[1-9][0-9]*)$'},
   currentPlanClaimed:{const:false},
   attachment:{type:'object',additionalProperties:false,
    properties:{name:{type:'string',pattern:'^tool-read-TRR-[A-Za-z0-9_-]{1,100}\\.txt$'},
     text:{type:'string',minLength:1,maxLength:44000}},
    required:['name','text']},
  },
  required:['schema','title','sourceWorkspaceId','agentWorkspaceId','receiptId','outputDigest','sha256',
   'operation','atlasSourceCommit','atlasRevision','currentPlanClaimed','attachment']},
});
export function isAtlasCalculationMaterialCommand(method,input){
 const object=method==='commitObjectGraph'?input?.object:input;
 return object?.schema_id===ATLAS_CALCULATION_MATERIAL_SCHEMA||
  (typeof object?.object_id==='string'&&object.object_id.startsWith(ATLAS_CALCULATION_MATERIAL_PREFIX))||
  input?.event?.event_type===ATLAS_CALCULATION_MATERIAL_EVENT;
}
