import {readFileSync} from 'node:fs';
const stages=['NODE_HISTORY','NODE_OWNER_MONTH','PYTHON_PROJECTIONS','MESA_EXISTING_BRIDGES','MESA_SHARED_CYCLE','NODE_TRANSFORMATION_BASIS','NODE_TRANSFORMATION','MESA_TRANSFORMATION','NODE_RESEARCH_RAW','MESA_UNIFIED_RESEARCH','PROFESSIONAL_STUDY','PROFESSIONAL_ALTERNATIVES','PROFESSIONAL_SCHEDULING','PROFESSIONAL_COMPETITION','PROFESSIONAL_OPPORTUNITY','PROFESSIONAL_BOTTLENECK','METHOD_CHANNELS','METHOD_LOAD','METHOD_RECONCILE','METHOD_VALIDATE','METHOD_COMPOSE','METHOD_RENDER','PROFESSIONAL_METHOD','DIAG32_EVIDENCE','DIAG32_ORIGINAL_CATALOG','DIAG32_PROCESS_HANDOFF','DIAG32_QUEUE_CONTROL','DIAG32_QUEUE_ECONOMICS','DIAG32_STAGED_TRANSFORMATION','DIAG32_ROBUST_SEARCH','DIAG32_ADAPTIVE_REVIEW','MESA_ORIGINAL_CASES'];
let data;
try{data=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('NATIVE_SUMMARY=UNAVAILABLE');process.exit(1)}
let all=true;
for(const label of stages){
 const row=data[label],status=['PASS','FAIL','NOT_RUN','TIMEOUT'].includes(row?.status)?row.status:'NOT_RUN';
 all&&=status==='PASS';
 const count=Number.isSafeInteger(row?.passed)&&Number.isSafeInteger(row?.total)&&row.passed>=0&&row.passed<=row.total&&row.total<=1000000?' '+row.passed+'/'+row.total:'';
 console.log(label+'='+status+count);
}
if(!all)process.exitCode=1;
