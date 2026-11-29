import type {ProductPreview} from '../../modules/activity-base-anonymizer/technology-product.mjs';
export type PersonalContextualForm={title:string;purpose:string;inputs:string;outputs:string;applicability:string;instructions:string;requirements:string;contexts:string;cadenceGuidance:string};
export function mergePersonalContextualForm(form:PersonalContextualForm,base:ProductPreview,revision:ProductPreview,retain?:boolean):{form:PersonalContextualForm;applied:Array<keyof PersonalContextualForm>;unchanged:Array<keyof PersonalContextualForm>;conflicts:Array<keyof PersonalContextualForm>};
