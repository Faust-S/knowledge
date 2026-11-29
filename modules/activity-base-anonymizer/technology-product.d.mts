import type {D05DisclosureCandidate} from './d05-route-comparison.mjs';
export const TECHNOLOGY_SCHEMA:'iwxa.activity.technology';
export const TECHNOLOGY_VERSION:'1.0.0';
export const PERSONAL_TARGET:'PERSONAL_AGENT_TASK_PROMPT';
export const D05_TARGET:'D05_OPERATION_ROUTE_QUALITY';
export type PersonalRoutineTechnology={purpose:string;inputs:string;outputs:string;applicability:string;instructions:string;
 result_requirements:string[];cadence:{mode:'RETAIN_INTERVAL'|'RECIPIENT_INTERVAL';interval_seconds:number|null;guidance:string|null};
 context_requirements:string[]};
export type TechnologyProduct={title:string;target:typeof PERSONAL_TARGET;technology:PersonalRoutineTechnology}|
 {title:string;target:typeof D05_TARGET;technology:D05DisclosureCandidate['technology']};
export type ProductPreview={status:'LOCAL_TECHNOLOGY_PRODUCT_PREVIEW';schema_id:typeof TECHNOLOGY_SCHEMA;
 schema_version:typeof TECHNOLOGY_VERSION;object_data:TechnologyProduct;product_sha256:string;
 disclosure_status:'REQUIRES_OWNER_REVIEW';recipient_validation:'REQUIRES_ORIGINAL_CONSUMER';
 anonymity:'NOT_ESTABLISHED';export_allowed:false;iwxa_package:null};
export type PersonalEvidenceRow={occurrence_ref:string;task_ref:string;task_digest:string;accepted_digest:string;
 objective:string;interval_seconds:number;context_flags:{memory:boolean;knowledge:boolean;web:boolean}};
export type PersonalEvidenceReview={status:'LOCAL_PERSONAL_ROUTINE_EVIDENCE';source_authority:'UNVERIFIED_LOCAL_PROJECTION';
 variants:Array<{variant_id:string;objective:string;interval_seconds:number;context_flags:PersonalEvidenceRow['context_flags'];
 occurrences:Array<Pick<PersonalEvidenceRow,'occurrence_ref'|'task_ref'|'task_digest'|'accepted_digest'>>;accepted_occurrence_count:number;
 repeatability:'REPEATED_ACCEPTED_TASKS_DECLARED'|'ONE_ACCEPTED_TASK_DECLARED'}>;
 source_sha256:string;anonymity:'NOT_ESTABLISHED';export_allowed:false;iwxa_package:null};
export function validateTechnologyProduct(data:unknown):TechnologyProduct;
export function readLocalTechnologyPreview(raw:unknown):Promise<ProductPreview>;
export function canRetainD05Parameter(field:string,value:unknown):boolean;
export function prepareD05TechnologyProduct(candidate:unknown,title:string):Promise<ProductPreview>;
export function groupPersonalRoutineEvidence(records:unknown):Promise<PersonalEvidenceReview>;
export function preparePersonalTechnologyProduct(records:unknown,variantId:string,proposal:unknown):Promise<ProductPreview>;
export function preparePersonalRecipientActivation(data:unknown,binding:unknown):{status:'RECIPIENT_ACTIVATION_PREVIEW';target:typeof PERSONAL_TARGET;
 job_kind:'task_prompt';payload:{message:string;use_memory:boolean;use_knowledge:boolean;use_web:boolean};
 options:{expected_workspace_id:string;due_at:string;interval_seconds:number};authority:'ORIGINAL_RECIPIENT_OWNER_REQUIRED';activated:false};
export function partitionD05Guidance(t:{terms:{local_context_guidance:string};operations:Array<{operation_id:string}>;quality_checks:Array<{check_id:string}>}):{common:string[];operations:Record<string,string[]>;quality:Record<string,string[]>;unresolved:string[]};
export function reviewD05GuidanceScopes(data:unknown):{common:string[];operations:Record<string,string[]>;quality:Record<string,string[]>;unresolved:string[]};
export function prepareD05RecipientInputs(data:unknown,binding:unknown,options?:{includeTransferGuidance:boolean}):{status:'RECIPIENT_INPUTS_PREVIEW';target:typeof D05_TARGET;
 route_inputs:Record<string,unknown>;quality_plan_inputs:{common:Record<string,unknown>;checks:Record<string,unknown>[];defects:[]};
 next:'SAVE_ROUTE_WITH_ORIGINAL_D05_THEN_LINK_AND_SAVE_QUALITY_PLAN';authority:'ORIGINAL_RECIPIENT_OWNER_REQUIRED';activated:false};

export type RecipientReadiness={status:'LOCAL_RECIPIENT_READINESS';applicability:'REQUIRES_RECIPIENT_REVIEW';recipient_validation:'REQUIRES_ORIGINAL_CONSUMER';activated:false}&(
 {target:typeof PERSONAL_TARGET;blockers:Array<'TECHNOLOGY_PERSONAL_RECIPIENT_MESSAGE_LIMIT'>;prompt_limit:number;required_prompt_characters:number;recipient_context_capacity:number;cadence:PersonalRoutineTechnology['cadence'];result_requirement_count:number;context_requirement_count:number}|
 {target:typeof D05_TARGET;blockers:Array<'TECHNOLOGY_D05_DURATION_REQUIRES_FIXED_UNIT'|'TECHNOLOGY_D05_GUIDANCE_SCOPE_UNRESOLVED'>;duration_issues:string[];unresolved_guidance:string[];operation_count:number;quality_check_count:number;parameter_mapping_count:number;resource_mapping_count:number;guidance_count:number});
export function reviewTechnologyRecipientReadiness(data:unknown):RecipientReadiness;
