import {readFileSync} from 'node:fs';
let d;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('C22_B1_EXCLUSION_DIAG=UNAVAILABLE');process.exit(1)}
const bounded=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
const list=(x,n,max)=>Array.isArray(x)&&x.length===n&&x.every(v=>bounded(v,max));
const row=r=>Array.isArray(r?.owner_codes)&&r.owner_codes.length===2&&r.owner_codes.every(v=>list(v,10,638)&&v.slice(8).every(x=>x<=2))&&list(r.joint_codes,5,638)&&list(r.flags,8,2);
const valid=d.schema==='C22_B1_PACKAGE_EXCLUSION_DIAG/1'&&d.status==='COMPLETE'&&d.case_count===5&&d.original_model_executions===5&&d.catalogue_size===637&&d.full_C20_group_bridge_qualified===false&&d.actual_bank_payment_verified===false&&Array.isArray(d.rows)&&d.rows.length===5&&d.rows.every(row)&&d.rows.every(r=>r.flags[0]===2&&r.flags[7]===2)&&d.rows[0].flags[2]===2&&d.rows[0].flags[3]===2;
if(!valid){console.log('C22_B1_EXCLUSION_DIAG=INVALID');process.exit(1)}
console.log('C22_B1_EXCLUSION_DIAG=COMPLETE');
console.log('C22_B1_EXCLUSION_CASES=5');
console.log('C22_B1_EXCLUSION_EXECUTIONS=5');
for(let i=0;i<5;i++){const r=d.rows[i];console.log('C22_B1_EXCLUSION_CASE_'+i+'_OWNER_0='+r.owner_codes[0].join(':'));console.log('C22_B1_EXCLUSION_CASE_'+i+'_OWNER_1='+r.owner_codes[1].join(':'));console.log('C22_B1_EXCLUSION_CASE_'+i+'_JOINT='+r.joint_codes.join(':'));console.log('C22_B1_EXCLUSION_CASE_'+i+'_FLAGS='+r.flags.join(':'))}
