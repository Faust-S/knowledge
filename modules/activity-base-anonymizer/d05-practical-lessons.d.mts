export type ControlAttentionIssue='CHRONOLOGY_UNCERTAIN'|'NO_LATER_CHECK'|'CONTROL_ALIGNMENT_CHANGED'|'LAST_CHECK_NOT_POSITIVE'|'INTERVENING_NONPOSITIVE_CHECK'|'NO_LINKED_DEFECT'|'MISSING_CORRECTION_DESCRIPTION'|'DEFECT_NOT_RESOLVED_REWORK'|'MULTIPLE_CORRECTION_DESCRIPTIONS';
export type ControlAttention={model_number:number;report_number:number;quality_report_number:number;check_id:string;operation_id:string|null;scope:string;scope_number:number;status:string;defect_report_numbers:number[];followup_quality_report_number:number|null;followup_status:string|null;issues:ControlAttentionIssue[]};
export type PracticalLesson={lesson_id:string;control_number:number;check_id:string;control:string;operation_id:string|null;problem:string;action:string;disposition:string;
 observations:Array<{model_number:number;report_number:number;quality_report_number:number;defect_report_number:number;followup_quality_report_number:number|null;recorded_defect_status:string;followup_status:string|null;recorded_recheck:boolean;recheck_issues:ControlAttentionIssue[]}>;
 scope:string;severity:string;deviation_type:string|null;wording_review_required:boolean;
 variants:Array<{problem:string;action:string;order_count:number;observations:PracticalLesson['observations']}>;
 order_count:number;rechecked_order_count:number;unresolved_order_count:number;status:'REQUIRES_REVIEW'|'REPORTED_CORRECTION_AND_RECHECK';suggested_guidance:string|null};
export type PracticalLessonReview={status:'LOCAL_D05_PRACTICAL_LESSONS';source_model_number:number;source_sha256:string;
 source_model_numbers:number[];source_report_count:number;excluded_duplicate_order_count:number;excluded_unaligned_count:number;
 lessons:PracticalLesson[];control_attention:ControlAttention[];related_candidates:import('./practical-rule-wording.mjs').RelatedWordingPair[];related_comparison_limited:boolean;semantics:'RECORDED_CORRECTIONS_NOT_CAUSAL_PROOF';export_allowed:false;iwxa_package:null};
export type PracticalExperienceOptions={includeCompatibleDeclarations?:boolean};
export function extractD05PracticalLessons(review:unknown,groupId:string,modelNumber:number,options?:PracticalExperienceOptions):Promise<PracticalLessonReview>;
export function selectD05PracticalExperience(review:unknown,groupId:string,modelNumber:number,options?:PracticalExperienceOptions):Promise<{
 model_numbers:number[];reports:unknown[];duplicate_order_count:number;source_references:import('./technology-disclosure-generalization.mjs').SourceReference[]}>;


export function summarizeD05PracticalExperience(review:unknown,groupId:string,modelNumber:number,scope:Awaited<ReturnType<typeof selectD05PracticalExperience>>):Promise<PracticalLessonReview>;
