import {readFileSync} from 'node:fs';
let d;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('C22_B1_FEASIBILITY=UNAVAILABLE');process.exit(1)}
const bounded=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
const list=(x,n,max)=>Array.isArray(x)&&x.length===n&&x.every(v=>bounded(v,max));
const row=r=>list(r?.codes,6,638)&&list(r.fund_counts,5,100)&&list(r.flags,15,2)&&bounded(r.local_gap,3)&&bounded(r.reserve_gap,3)&&bounded(r.bridge_hold_code,8)&&Number.isInteger(r.original_executions)&&r.original_executions>=1&&r.original_executions<=5;
const valid=d.schema==='C22_B1_FEASIBILITY_BOUNDARY/1'&&d.status==='COMPLETE'&&d.case_count===8&&d.catalogue_size===637&&d.full_C20_group_bridge_qualified===false&&d.compensation_executed===false&&d.actual_bank_payment_verified===false&&Array.isArray(d.rows)&&d.rows.length===8&&d.rows.every(row)&&d.original_model_executions===d.rows.reduce((n,r)=>n+r.original_executions,0)&&d.original_model_executions>=8&&d.original_model_executions<=20&&d.rows.every((r,i)=>[4,5,6].includes(i)||r.original_executions===1);
if(!valid){console.log('C22_B1_FEASIBILITY=INVALID');process.exit(1)}
console.log('C22_B1_FEASIBILITY=COMPLETE');
console.log('C22_B1_FEASIBILITY_CASES=8');
console.log('C22_B1_FEASIBILITY_EXECUTIONS='+d.original_model_executions);
for(let i=0;i<8;i++){const r=d.rows[i];console.log('C22_B1_FEASIBILITY_CASE_'+i+'_CODES='+r.codes.join(':'));console.log('C22_B1_FEASIBILITY_CASE_'+i+'_FUND='+r.fund_counts.join(':'));console.log('C22_B1_FEASIBILITY_CASE_'+i+'_FLAGS='+r.flags.join(':'));console.log('C22_B1_FEASIBILITY_CASE_'+i+'_GAPS='+r.local_gap+':'+r.reserve_gap);console.log('C22_B1_FEASIBILITY_CASE_'+i+'_BRIDGE='+r.original_executions+':'+r.bridge_hold_code)}
