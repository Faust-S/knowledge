// Candidate declarations for the existing eight approved Project/Process
// producer families in the original K036 protected Object/Event boundary.
// This is a physical schema mapping, NOT activation or an additional Store.
// The original normalizers and OwnerWriteGateway remain the semantic owner.
// The enclosing physical schema ID is the approved family; the embedded
// payload retains its exact original IWXA_T2_*_V1 schema identity.
import { PROJECT_PROCESS_SOURCE_CONTRACT } from './project-process-source-contract.mjs';

const bindings=PROJECT_PROCESS_SOURCE_CONTRACT.bindings;
const text={type:'string',minLength:1};
const integer={type:'integer',minimum:1,maximum:9007199254740991};
const nil={type:'null'};
const nullable=s=>({anyOf:[s,nil]});
const literal=value=>({const:value});
const enumOf=(...values)=>({enum:values});
const obj=(properties,optional=[])=>({type:'object',properties,
  required:Object.keys(properties).filter(key=>!optional.includes(key)),additionalProperties:false});
const array=(items,minItems=0,maxItems)=>({type:'array',items,minItems,...(maxItems===undefined?{}:{maxItems})});
const texts=(min=0)=>({...array(text,min),uniqueItems:true});
const tag=(kind,field)=>obj({'$iwxaType':literal(kind),[field]:{type:'string',pattern:'^(?:0|-?[1-9][0-9]*)$'}});
const instant=tag('canonical-instant','epochNanoseconds');
const bigint=tag('bigint','value');
const stageId={type:'string',pattern:'^[A-Za-z0-9_-]{1,63}$'};
const actor=enumOf('human','agent','program');
const material=obj({object_id:{type:'string',pattern:'^[A-Za-z0-9._:-]{1,128}$'},revision:integer});
const materialRefs=array(material,0,256);
const familyIds=Object.values(bindings).map(b=>b.family);
const canonicalRef=obj({family:enumOf(...familyIds),objectId:text,recordId:text});
const historicalRef=family=>obj({family:literal(family),objectId:text,recordId:text,revision:integer});
const origin=obj({version:literal(1),workspaceId:text,projectId:stageId,
  projectRef:historicalRef(bindings.project.family),workRefs:array(historicalRef(bindings.work.family),1,64)});
const step=obj({workId:text,recordId:text,name:{type:'string',minLength:1,maxLength:240},
  intendedActor:actor,instruction:{type:'string',maxLength:8000},materialRefs,
  predecessorWorkIds:array(text,0,63)});
const creation=obj({version:literal(1),projectRecordId:text,steps:array(step,1,64),origin},['origin']);
const projectMethod=obj({version:literal(1),objective:{type:'string',minLength:1,maxLength:4000},
  materialRefs,workIds:array(text,1,64),creation},['creation']);
const workMethod=obj({version:literal(1),stepId:stageId,intendedActor:actor,
  instruction:{type:'string',maxLength:8000},materialRefs});
const interval={startedAt:nullable(instant),finishedAt:nullable(instant)};
const dep=obj({predecessorWorkId:text,relation:enumOf('finish-to-start','start-to-start','finish-to-finish','start-to-finish'),
  lagNanoseconds:bigint});
const payloadFields={
  project:{name:text,status:text,domainApplicability:texts(1),templateRef:nullable(obj({templateId:text,templateRevision:text})),methodology:projectMethod},
  work:{projectId:text,name:text,status:text,dependencies:array(dep),schedule:obj({plannedStart:nullable(instant),plannedFinish:nullable(instant)}),methodology:workMethod},
  processDefinition:{versionId:text,name:text,domainApplicability:texts(1),activityIds:texts()},
  processRun:{definitionId:text,projectId:text,workId:nullable(text),mode:enumOf('operational','simulation'),operationalTruth:{type:'boolean'},status:text,...interval},
  case:{projectId:text,runId:text,status:text,subjectRef:nullable(text)},
  decision:{runId:text,caseId:text,decisionType:text,outcome:{},evidenceRefs:texts(1),decidedAt:instant},
  activity:{runId:text,caseId:nullable(text),definitionActivityId:text,status:text,...interval},
  event:{runId:text,caseId:nullable(text),activityId:nullable(text),eventType:text,occurredAt:instant,evidenceRefs:texts(1)},
};
function declaration(kind,binding){
  const payload=obj({schema:literal(binding.schema),objectKind:literal(kind),sourceTruth:literal(true),
    workspaceId:text,[binding.idField]:text,...payloadFields[kind]},['methodology']);
  const record=obj({schema:literal('IWXA_T2_CANONICAL_RECORD_V1'),family:literal(binding.family),objectId:text,
    recordId:text,revision:integer,previousRevisionId:nullable(text),ownerId:literal(PROJECT_PROCESS_SOURCE_CONTRACT.ownerId),
    commandId:enumOf(kind+'.create',kind+'.revise',kind+'.release'),headKind:literal('source'),
    operation:enumOf('upsert','tombstone'),knowledgeAt:instant,payload:nullable(payload),
    refs:obj({workspaceId:text,canonicalHeads:{type:'object',additionalProperties:canonicalRef}},['canonicalHeads'])});
  // Cross-field identity, predecessor closure and tombstone transition are
  // checked by the original Kernel primitive and the semantic write owner.
  return {schema_version:'1.0.0',preserve_unknown:false,json_schema:obj({record}),embedded:{}};
}
function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
export const PROJECT_PROCESS_PROTECTED_DECLARATIONS=freeze(Object.fromEntries(
  Object.entries(bindings).map(([kind,binding])=>[binding.family,declaration(kind,binding)])));
export const PROJECT_PROCESS_PROTECTED_SCHEMA_IDS=Object.freeze(Object.keys(PROJECT_PROCESS_PROTECTED_DECLARATIONS));
