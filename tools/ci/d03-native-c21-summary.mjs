import {readFileSync} from 'node:fs';
let data;
try{data=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('C21_SUMMARY=UNAVAILABLE');process.exit(1)}
const r=data.DIAG32_FORECAST_EXECUTION_BRIDGE;
const status=['PASS','FAIL','NOT_RUN','TIMEOUT'].includes(r?.status)?r.status:'NOT_RUN';
const ok=status==='PASS'&&r.passed===8&&r.total===8;
console.log('DIAG32_FORECAST_EXECUTION_BRIDGE='+status+(Number.isInteger(r?.passed)&&Number.isInteger(r?.total)&&r.passed>=0&&r.passed<=r.total&&r.total<=8?' '+r.passed+'/'+r.total:''));
if(!ok)process.exitCode=1;
