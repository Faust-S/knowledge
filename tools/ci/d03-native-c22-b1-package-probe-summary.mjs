import {readFileSync} from 'node:fs';
let d;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('C22_B1_PACKAGE_PROBE=UNAVAILABLE');process.exit(1)}
const keys=['declared','compared','admissible','requirements_known','reserves_known','reserves_met','member_candidate_eligible','nonmember_finance_not_inferred','native_prefix_unblocked','same_base_prefix_trace','no_package_selected','identity_reviewable','checkpoint','receipts_in_windows','completed_stock','whole_union_admissible_from_bridge'];
const mask=x=>Number.isInteger(x)&&x>=0&&x<=7;
const valid=d.schema==='C22_B1_PACKAGE_RESERVE_PROBE/1'&&d.status==='COMPLETE'&&d.case_count===3&&Number.isInteger(d.original_model_executions)&&d.original_model_executions>=3&&d.original_model_executions<=15&&d.full_C20_group_bridge_qualified===false&&d.actual_bank_payment_verified===false&&d.compensation_executed===false&&keys.every(k=>mask(d.masks?.[k])&&mask(d.known_masks?.[k])&&(d.masks[k]&d.known_masks[k])===d.masks[k])&&Array.isArray(d.hold_codes)&&d.hold_codes.length===3&&d.hold_codes.every(x=>Number.isInteger(x)&&x>=0&&x<=8);
if(!valid){console.log('C22_B1_PACKAGE_PROBE=INVALID');process.exit(1)}
console.log('C22_B1_PACKAGE_PROBE=COMPLETE');
console.log('C22_B1_PACKAGE_CASES=3');
console.log('C22_B1_PACKAGE_EXECUTIONS='+d.original_model_executions);
for(const k of keys)console.log('C22_B1_PACKAGE_'+k.toUpperCase()+'_MASK='+d.masks[k]+':'+d.known_masks[k]);
for(let i=0;i<3;i++)console.log('C22_B1_PACKAGE_CASE_'+i+'_HOLD_CODE='+d.hold_codes[i]);
