import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
const methods=["test_all_four_independent_reserves_preserved","test_one_cent_gap_not_netted_by_other_parties","test_missing_external_positions_are_unknown","test_partial_receipt_never_imputed_as_full_or_zero","test_late_receipt_keeps_window_and_reserve_dimensions_separate","test_no_qualified_full_package_no_reserve_claim","test_bound_identity_and_unchanged_history","test_original_same_tick_order_unknown"];
const reasons=["HOLD_B2_ORIGINAL_PATH_STATUS","HOLD_B2_IDENTITY","HOLD_B2_FULL_PACKAGE_NOT_ADMISSIBLE","HOLD_B2_NATIVE_PREFIX","HOLD_B2_OWNER_SCOPE","HOLD_B2_ORIGINAL_EFFECT","HOLD_B2_PACKAGE_SCOPE","HOLD_B2_ORIGINAL_REQUIREMENTS","HOLD_B2_ORIGINAL_RECORD_SCOPE","HOLD_B2_ORIGINAL_RESERVE","HOLD_B2_ORIGINAL_RECEIPT","HOLD_B2_INPUT_REJECTED"];
const kinds=['AssertionError','ImportError','ModuleNotFoundError','SyntaxError','TypeError','KeyError','ValueError','AttributeError','InputError','RuntimeError','IndexError'];
let d,log;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'));log=readFileSync(join(dirname(process.argv[2]),'DIAG32_INDEPENDENT_RESERVE_PATHS.log'),'utf8')}catch{console.log('C22_B2_PHASE=0');process.exit(1)}
const lines=log.split(/\r?\n/), row=d.DIAG32_INDEPENDENT_RESERVE_PATHS;
const counts=lines.flatMap(l=>{const m=l.match(/^Ran (\d+) tests? in .+$/);return m?[Number(m[1])]:[]});
const headers=lines.flatMap((l,i)=>/^(FAIL|ERROR): /.test(l)?[{l,i}]:[]);
const blocks=methods.map(name=>{
 const stem=name+' (test_w5_akis_independent_reserve_paths.ReservePathTests.'+name+')';
 return headers.filter(h=>h.l.startsWith('FAIL: '+stem)||h.l.startsWith('ERROR: '+stem)).map(h=>{
  const end=lines.findIndex((l,j)=>j>h.i&&(/^={10,}$/.test(l)||/^Ran \d+ tests? in /.test(l)));
  return lines.slice(h.i,end<0?lines.length:end).join('\n');
 });
});
const status=methods.map((name,i)=>{
 const p=name+' (test_w5_akis_independent_reserve_paths.ReservePathTests.'+name+') ... ';
 const hits=lines.filter(l=>l.startsWith(p)).map(l=>l.slice(p.length));
 if(blocks[i].length)return 'FAIL';
 return hits.length===1&&['ok','FAIL','ERROR'].includes(hits[0])?hits[0]:null;
});
const known=status.reduce((v,s,i)=>v+(s!==null?2**i:0),0);
const failed=status.reduce((v,s,i)=>v+(s==='FAIL'||s==='ERROR'?2**i:0),0);
const phase=counts.length===1&&counts[0]===8&&known===255?2:1;
console.log('C22_B2_PHASE='+phase);console.log('C22_B2_KNOWN_MASK='+known);console.log('C22_B2_FAILURE_MASK='+failed);
const exc=b=>{for(let i=0;i<kinds.length;i++)if(new RegExp('^'+kinds[i]+':','m').test(b))return i+1;return 0};
if(phase!==2)console.log('C22_B2_EXCEPTION_KIND='+exc(log));
for(let i=0;i<methods.length;i++){
 if(!(failed&(2**i)))continue;
 for(const [j,block] of blocks[i].entries()){
  if(j>=4)break;
  const found=reasons.flatMap((v,k)=>block.includes("'reason': '"+v+"'")||block.includes('ValueError: '+v)?[k+1]:[]);
  const observed=block.split('\n').flatMap(l=>{const m=l.match(/^AssertionError: '(HOLD_B2_[A-Z_]+)' != '(HOLD_B2_[A-Z_]+)'/);return m?[reasons.indexOf(m[1])+1]:[]});
  const key='C22_B2_TEST_'+(i+1)+'_SUB_'+(j+1);
  console.log(key+'_EXCEPTION_KIND='+exc(block));
  console.log(key+'_HOLD_CODE='+(found.length===1?found[0]:0));
  console.log(key+'_OBSERVED_ASSERT_CODE='+(observed.length===1?observed[0]:0));
 }
}
if(phase!==2)process.exit(1);
const n=status.filter(v=>v==='ok').length;
const ok=failed===0&&row?.status==='PASS'&&row.passed===8&&row.total===8;
console.log('DIAG32_INDEPENDENT_RESERVE_PATHS='+(ok?'PASS':'FAIL')+' '+n+'/8');
if(!ok)process.exitCode=1;
