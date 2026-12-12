import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
const methods = ["test_native_early_completion_does_not_invalidate_cash_closure","test_exact_dates_and_native_closure","test_partial_claim_not_closed_cash","test_late_full_payment_not_timely_forecast","test_original_history_mutation","test_original_terms_cannot_be_rewritten","test_forecast_binding_and_causal_order","test_future_evidence_cannot_be_backdated"];
const reasons = ["HOLD_C21_MODEL_ONLY","HOLD_C21_HORIZON","HOLD_C21_HISTORY_MUTATION","HOLD_C21_UNSUPPORTED_SCOPE","HOLD_C21_REPORT_TIME","HOLD_C21_FUTURE_SOURCE","HOLD_C21_NEW_SOURCE_SCOPE","HOLD_C21_FORECAST_BINDING","HOLD_C21_OWNER_SCOPE","HOLD_C21_FORECAST_SCOPE","HOLD_C21_NEW_REPORT_SCOPE","HOLD_C21_ORIGINAL_FORECAST","HOLD_C21_FORECAST_ORDER","HOLD_C21_FORECAST_DEPENDENCY","HOLD_C21_FORECAST_PAYMENT","HOLD_C21_CHECKPOINT_MISMATCH","HOLD_C21_ORIGINAL_EFFECT","HOLD_C21_CLOSURE_RECONCILIATION","HOLD_C21_ORIGINAL_REJECTED"];
const kinds=['AssertionError','ImportError','ModuleNotFoundError','SyntaxError','TypeError','KeyError','ValueError','AttributeError','InputError','RuntimeError','IndexError','Skipped'];
let data,log;
try {
  data=JSON.parse(readFileSync(process.argv[2],'utf8'));
  log=readFileSync(join(dirname(process.argv[2]),'DIAG32_FORECAST_EXECUTION_BRIDGE.log'),'utf8');
} catch { console.log('C21_DIAGNOSTIC_PHASE=0'); process.exit(1); }
const r=data.DIAG32_FORECAST_EXECUTION_BRIDGE;
const lines=log.split(/\r?\n/);
const counts=lines.flatMap(l=>{const m=l.match(/^Ran (\d+) tests? in .+$/);return m?[Number(m[1])]:[]});
const states=methods.map(name=>{
  const p=name+' (test_w5_akis_forecast_execution_bridge.BridgeTests.'+name+') ... ';
  const found=lines.filter(l=>l.startsWith(p)).map(l=>l.slice(p.length));
  return found.length===1&&['ok','FAIL','ERROR'].includes(found[0])?found[0]:null;
});
const mask=states.reduce((n,v,i)=>n+((v==='FAIL'||v==='ERROR')?2**i:0),0);
const known=states.reduce((n,v,i)=>n+(v===null?0:2**i),0);
const phase=counts.length===1&&counts[0]===8&&known===255?2:1;
console.log('C21_DIAGNOSTIC_PHASE='+phase);
console.log('C21_KNOWN_STATUS_MASK='+known);
console.log('C21_FAILURE_MASK='+mask);
const excKind=block=>{for(let i=0;i<kinds.length;i++){if(new RegExp('^'+kinds[i]+':','m').test(block))return i+1;}return 0;};
if(phase===1){
  console.log('C21_IMPORT_EXCEPTION_KIND='+excKind(log));
} else {
  for(let i=0;i<methods.length;i++){
    if(!(mask&(2**i)))continue;
    const header=lines.findIndex(l=>l.startsWith('FAIL: '+methods[i]+' (')||l.startsWith('ERROR: '+methods[i]+' ('));
    const end=header<0?-1:lines.findIndex((l,j)=>j>header&&/^={10,}$|^Ran \d+ tests? in /.test(l));
    const block=header<0?'':lines.slice(header,end<0?lines.length:end).join('\n');
    const found=reasons.flatMap((v,j)=>block.includes("'reason': '"+v+"'")||block.includes('"reason": "'+v+'"')||block.includes('ValueError: '+v)?[j+1]:[]);
    console.log('C21_TEST_'+(i+1)+'_EXCEPTION_KIND='+excKind(block));
    console.log('C21_TEST_'+(i+1)+'_HOLD_CODE='+(found.length===1?found[0]:0));
    const mismatch=block.match(/'checkpoint_mismatch_mask': (\d{1,4})\b/g)||[];
    const masks=mismatch.map(v=>Number(v.split(': ')[1])).filter(n=>n>=0&&n<=2047);
    if(masks.length===1)console.log('C21_TEST_'+(i+1)+'_CHECKPOINT_MASK='+masks[0]);
  }
  const passed=states.filter(v=>v==='ok').length;
  const ok=mask===0&&r?.status==='PASS'&&r.passed===8&&r.total===8;
  console.log('DIAG32_FORECAST_EXECUTION_BRIDGE='+(ok?'PASS':'FAIL')+' '+passed+'/8');
  if(ok)process.exit(0);
}
process.exit(1);
