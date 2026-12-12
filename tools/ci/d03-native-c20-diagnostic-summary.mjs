import {readFileSync} from 'node:fs';
let data;
try { data=JSON.parse(readFileSync(process.argv[2],'utf8')); }
catch { console.log('C20_DIAGNOSTIC=UNAVAILABLE'); process.exit(1); }
const self=data.C20_DIAGNOSTIC_SELFTEST;
const selfOK=self?.status==='PASS' && self.passed===3 && self.total===3;
console.log('C20_DIAGNOSTIC_SELFTEST='+ (selfOK?'PASS':'FAIL'));
const row=data.DIAG32_GROUP_CAUSAL_TWO_WINDOW_BOUNDARY;
const mask=row?.c20_failure_mask;
const valid=selfOK && row?.c20_diagnostic_phase===2 && Number.isInteger(mask) && mask>=0 && mask<=255 && row.total===8 &&
    row.passed===8-mask.toString(2).replaceAll('0','').length && ['PASS','FAIL'].includes(row.status) &&
    (row.status==='PASS')===(mask===0);
if (!valid) { console.log('C20_DIAGNOSTIC_PHASE=1'); process.exit(1); }
console.log('C20_DIAGNOSTIC_PHASE=2');
console.log('C20_DIAGNOSTIC_FAILURE_MASK='+mask);
console.log('DIAG32_GROUP_CAUSAL_TWO_WINDOW_BOUNDARY='+row.status+' '+row.passed+'/8');
if (mask!==0) process.exitCode=1;
