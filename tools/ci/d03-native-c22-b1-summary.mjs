import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
const methods=["test_exact_two_window_identity_not_group_package","test_duplicate_and_incomplete_partition","test_equal_amount_is_not_identity","test_original_terms_not_rewritten","test_frozen_packet_and_native_history","test_partial_receipt_is_unknown_not_zero","test_late_full_receipt_does_not_fund_closed_window","test_second_window_late_receipt_not_timely_completion"];
const reasons=["HOLD_B1_DUPLICATE_ID","HOLD_B1_FROZEN_PACKET","HOLD_B1_PREFIX","HOLD_B1_WINDOWS","HOLD_B1_UNSUPPORTED","HOLD_B1_UNKNOWN_NEXT_CASH","HOLD_B1_MAPPING_SCOPE","HOLD_B1_PARTITION","HOLD_B1_POSTING_NAMESPACE","HOLD_B1_WORK_PARTITION","HOLD_B1_ORIGINAL_TERMS","HOLD_B1_EXACT_TERMS","HOLD_B1_OBSERVATION","HOLD_B1_NATIVE_PREFIX","HOLD_B1_ORIGINAL_SOURCE","HOLD_B1_CASH_SHAPE","HOLD_B1_LINEAGE","HOLD_B1_NATIVE_RECEIPT","HOLD_B1_ORIGINAL_EFFECT","HOLD_B1_INPUT_REJECTED"];
const kinds=['AssertionError','ImportError','ModuleNotFoundError','SyntaxError','TypeError','KeyError','ValueError','AttributeError','InputError','RuntimeError','IndexError'];
let d,log;try{d=JSON.parse(readFileSync(process.argv[2],'utf8'));log=readFileSync(join(dirname(process.argv[2]),'DIAG32_TWO_WINDOW_IDENTITY.log'),'utf8')}catch{console.log('C22_B1_PHASE=0');process.exit(1)}
const lines=log.split(/\r?\n/), row=d.DIAG32_TWO_WINDOW_IDENTITY;
const counts=lines.flatMap(l=>{const m=l.match(/^Ran (\d+) tests? in .+$/);return m?[Number(m[1])]:[]});
const headers=lines.flatMap((l,i)=>/^(FAIL|ERROR): /.test(l)?[{l,i}]:[]);
const blocks=methods.map(name=>{
 const stem=name+' (test_w5_akis_two_window_identity.WindowIdentityTests.'+name+')';
 return headers.filter(h=>h.l.startsWith('FAIL: '+stem)||h.l.startsWith('ERROR: '+stem)).map(h=>{
  const end=lines.findIndex((l,j)=>j>h.i&&(/^={10,}$/.test(l)||/^Ran \d+ tests? in /.test(l)));
  return lines.slice(h.i,end<0?lines.length:end).join('\n');
 });
});
const status=methods.map((name,i)=>{
 const p=name+' (test_w5_akis_two_window_identity.WindowIdentityTests.'+name+') ... ';
 const hits=lines.filter(l=>l.startsWith(p)).map(l=>l.slice(p.length));
 if(blocks[i].length)return 'FAIL';
 return hits.length===1&&['ok','FAIL','ERROR'].includes(hits[0])?hits[0]:null;
});
const known=status.reduce((v,s,i)=>v+(s!==null?2**i:0),0);
const failed=status.reduce((v,s,i)=>v+(s==='FAIL'||s==='ERROR'?2**i:0),0);
const phase=counts.length===1&&counts[0]===8&&known===255?2:1;
console.log('C22_B1_PHASE='+phase);console.log('C22_B1_KNOWN_MASK='+known);console.log('C22_B1_FAILURE_MASK='+failed);
const exc=b=>{for(let i=0;i<kinds.length;i++)if(new RegExp('^'+kinds[i]+':','m').test(b))return i+1;return 0};
if(phase!==2)console.log('C22_B1_EXCEPTION_KIND='+exc(log));
for(let i=0;i<methods.length;i++){
 if(!(failed&(2**i)))continue;
 for(const [j,block] of blocks[i].entries()){
  if(j>=4)break;
  const found=reasons.flatMap((v,k)=>block.includes("'reason': '"+v+"'")||block.includes('ValueError: '+v)?[k+1]:[]);
  const observed=block.split('\n').flatMap(l=>{const m=l.match(/^AssertionError: '(HOLD_B1_[A-Z_]+)' != '(HOLD_B1_[A-Z_]+)'/);return m?[reasons.indexOf(m[1])+1]:[]});
  const key='C22_B1_TEST_'+(i+1)+'_SUB_'+(j+1);
  console.log(key+'_EXCEPTION_KIND='+exc(block));
  console.log(key+'_HOLD_CODE='+(found.length===1?found[0]:0));
  console.log(key+'_OBSERVED_ASSERT_CODE='+(observed.length===1?observed[0]:0));
 }
}
if(phase!==2)process.exit(1);
const n=status.filter(v=>v==='ok').length;
const ok=failed===0&&row?.status==='PASS'&&row.passed===8&&row.total===8;
console.log('DIAG32_TWO_WINDOW_IDENTITY='+(ok?'PASS':'FAIL')+' '+n+'/8');
if(!ok)process.exitCode=1;
