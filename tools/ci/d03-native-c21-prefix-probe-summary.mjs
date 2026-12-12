import {readFileSync} from 'node:fs';
let d;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('C21_PREFIX_PROBE=UNAVAILABLE');process.exit(1)}
const keys=['reviewable','checkpoint','decision_match','decision_known','asof_ready','asof_claim_match','asof_non_source_match','future_reports_excluded','old_sources_preserved','extra_source_rows_present','accepted','cash_closed','cash_closed_known','dates_match'];
const valid=d.schema==='C21_DECISION_PREFIX_PROBE/1'&&d.status==='COMPLETE'&&d.case_count===6&&d.identical_input_prefix_count===6&&Number.isInteger(d.original_model_executions)&&d.original_model_executions>=7&&d.original_model_executions<=19&&d.general_nonanticipation_proven===false&&d.bank_actual_settlement_verified===false&&keys.every(k=>Number.isInteger(d.masks?.[k])&&d.masks[k]>=0&&d.masks[k]<=63);
if(!valid){console.log('C21_PREFIX_PROBE=INVALID');process.exit(1)}
console.log('C21_PREFIX_PROBE=COMPLETE');
console.log('C21_PREFIX_CASE_COUNT=6');
console.log('C21_PREFIX_ORIGINAL_EXECUTIONS='+d.original_model_executions);
for(const k of keys)console.log('C21_PREFIX_'+k.toUpperCase()+'_MASK='+d.masks[k]);
