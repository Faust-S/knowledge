import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
const methods=["test_native_completed_joint_lineage_and_aggregate","test_declared_union_not_selected_package","test_native_actual_quantity_not_forecast_stock","test_partial_payment_not_complete_group","test_bilateral_quantity_mismatch","test_missing_or_denied_owner_report","test_frozen_manifest_and_history","test_no_backdated_or_unrelated_new_evidence"];
const reasons=["HOLD_C22_MODEL_ONLY","HOLD_C22_HORIZON","HOLD_C22_HISTORY_MUTATION","HOLD_C22_FORECAST_BINDING","HOLD_C22_FUTURE_EVENT_SCOPE","HOLD_C22_UNSUPPORTED_FUNDING","HOLD_C22_PAYMENT_REPORT_SCOPE","HOLD_C22_PAYMENT_SOURCE_SCOPE","HOLD_C22_NEW_SOURCE_REUSE","HOLD_C22_OWNER_SCOPE","HOLD_C22_MATERIAL_REPORT_SCOPE","HOLD_C22_MATERIAL_REPORT_TIME","HOLD_C22_NEW_SOURCE_SCOPE","HOLD_C22_FUTURE_SOURCE_TIME","HOLD_C22_WORK_SCOPE","HOLD_C22_TRANSFER_SCOPE","HOLD_C22_ORIGINAL_GROUP_SCOPE","HOLD_C22_ORIGINAL_PREFIX_BLOCKED","HOLD_C22_WORK_CHECKPOINT","HOLD_C22_WORK_PRINCIPALS","HOLD_C22_ORIGINAL_SELECTION","HOLD_C22_CHECKPOINT_MISMATCH","HOLD_C22_ORIGINAL_EFFECT","HOLD_C22_ORIGINAL_AGGREGATE_SCOPE","HOLD_C22_ORIGINAL_REJECTED"];
const kinds=['AssertionError','ImportError','ModuleNotFoundError','SyntaxError','TypeError','KeyError','ValueError','AttributeError','InputError','RuntimeError','IndexError'];
let d,log;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'));log=readFileSync(join(dirname(process.argv[2]),'DIAG32_GROUP_EXECUTION_LINEAGE.log'),'utf8')}catch{console.log('C22_A_PHASE=0');process.exit(1)}
const lines=log.split(/\r?\n/), row=d.DIAG32_GROUP_EXECUTION_LINEAGE;
const counts=lines.flatMap(l=>{const m=l.match(/^Ran (\d+) tests? in .+$/);return m?[Number(m[1])]:[]});
// unittest subtest failures are reported separately from the parent status.
// Count a parent method once, and never infer success from a missing status.
const headers=lines.flatMap((l,i)=>/^(FAIL|ERROR): /.test(l)?[{l,i}]:[]);
const blocks=methods.map(name=>{
 const stem=name+' (test_w5_akis_group_execution_lineage.GroupLineageTests.'+name+')';
 return headers.filter(h=>h.l.startsWith('FAIL: '+stem)||h.l.startsWith('ERROR: '+stem)).map(h=>{
  const end=lines.findIndex((l,j)=>j>h.i&&(/^={10,}$/.test(l)||/^Ran \d+ tests? in /.test(l)));
  return lines.slice(h.i,end<0?lines.length:end).join('\n');
 });
});
const status=methods.map((name,i)=>{
 const p=name+' (test_w5_akis_group_execution_lineage.GroupLineageTests.'+name+') ... ';
 const hits=lines.filter(l=>l.startsWith(p)).map(l=>l.slice(p.length));
 if(blocks[i].length)return 'FAIL';
 return hits.length===1&&['ok','FAIL','ERROR'].includes(hits[0])?hits[0]:null;
});
const known=status.reduce((v,s,i)=>v+(s!==null?2**i:0),0);
const failed=status.reduce((v,s,i)=>v+(s==='FAIL'||s==='ERROR'?2**i:0),0);
const phase=counts.length===1&&counts[0]===8&&known===255?2:1;
console.log('C22_A_PHASE='+phase);console.log('C22_A_KNOWN_MASK='+known);console.log('C22_A_FAILURE_MASK='+failed);
const exc=b=>{for(let i=0;i<kinds.length;i++)if(new RegExp('^'+kinds[i]+':','m').test(b))return i+1;return 0};
if(phase!==2)console.log('C22_A_EXCEPTION_KIND='+exc(log));
for(let i=0;i<methods.length;i++){
 if(!(failed&(2**i)))continue;
 // Only allowlisted diagnostic identities, never exception text or values.
 for(const [j,block] of blocks[i].entries()){
  if(j>=4)break;
  const found=reasons.flatMap((v,k)=>block.includes("'reason': '"+v+"'")||block.includes('ValueError: '+v)?[k+1]:[]);
  const assertions=block.split('\n').filter(l=>l.startsWith('AssertionError:'));
  const observed=assertions.flatMap(l=>{const m=l.match(/^AssertionError: '(HOLD_C22_[A-Z_]+)' != '(HOLD_C22_[A-Z_]+)'/);return m?[reasons.indexOf(m[1])+1]:[]});
  const key='C22_A_TEST_'+(i+1)+'_SUB_'+(j+1);
  console.log(key+'_EXCEPTION_KIND='+exc(block));
  console.log(key+'_HOLD_CODE='+(found.length===1?found[0]:0));
  console.log(key+'_OBSERVED_ASSERT_CODE='+(observed.length===1?observed[0]:0));
  const masks=[...block.matchAll(/'checkpoint_mismatch_mask': (\d{1,4})\b/g)].map(m=>Number(m[1])).filter(v=>v>=0&&v<=2047);
  if(masks.length===1)console.log(key+'_CHECKPOINT_MASK='+masks[0]);
 }
}
if(phase!==2)process.exit(1);
const n=status.filter(v=>v==='ok').length;
const ok=failed===0&&row?.status==='PASS'&&row.passed===8&&row.total===8;
console.log('DIAG32_GROUP_EXECUTION_LINEAGE='+(ok?'PASS':'FAIL')+' '+n+'/8');
if(!ok)process.exitCode=1;
