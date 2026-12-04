// Diagnose only npm's structured reports for the public, digest-pinned T3 input.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const severities=['info','low','moderate','high','critical'];
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const namePattern=/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const fail=()=>{throw Error('T3_PUBLIC_AUDIT_INVALID')};
export function readAudit(report,exit){
 if(!record(report)||report.error||report.auditReportVersion!==2||!record(report.vulnerabilities)||
    !record(report.metadata?.vulnerabilities)||!record(report.metadata?.dependencies))fail();
 const counts=Object.fromEntries(severities.map(x=>[x,0])),rows=[];
 for(const [name,item] of Object.entries(report.vulnerabilities)){
  if(!namePattern.test(name)||!record(item)||item.name!==name||!severities.includes(item.severity)||
     typeof item.isDirect!=='boolean'||!Array.isArray(item.via)||!Array.isArray(item.nodes)||
     !item.nodes.length||!item.via.length)fail();
  const via=item.via.map(v=>{
   if(typeof v==='string'&&namePattern.test(v))return {dependency:v};
   if(!record(v)||!Number.isSafeInteger(v.source)||v.source<1||!namePattern.test(v.name)||
      !severities.includes(v.severity)||typeof v.range!=='string'||v.range.length>1000)fail();
   return {source:v.source,name:v.name,severity:v.severity,range:v.range};
  });
  const fix=item.fixAvailable;
  if(typeof fix!=='boolean'&&(!record(fix)||!namePattern.test(fix.name)||
     typeof fix.version!=='string'||!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/.test(fix.version)||
     typeof fix.isSemVerMajor!=='boolean'))fail();
  counts[item.severity]++;
  rows.push({name,severity:item.severity,direct:item.isDirect,nodes:item.nodes.length,via,fix});
 }
 const total=rows.length,m=report.metadata.vulnerabilities;
 if(m.total!==total||severities.some(k=>m[k]!==counts[k])||exit!==(total?1:0))fail();
 return {counts:{...counts,total},rows};
}
export function compareAudits(all,prod){
 // npm reports packages/meta-vulnerabilities, not the raw bulk advisory count.
 // Production is a dependency-tree classification, not proof of bundle reachability.
 return {all:all.counts,production:prod.counts,productionNames:prod.rows.map(x=>x.name),
  onlyFullNames:all.rows.map(x=>x.name).filter(n=>!prod.rows.some(p=>p.name===n))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==6)fail();
  const [a,p,ae,pe]=process.argv.slice(2);
  if(!/^[01]$/.test(ae)||!/^[01]$/.test(pe))fail();
  const all=readAudit(JSON.parse(readFileSync(a,'utf8')),Number(ae)),prod=readAudit(JSON.parse(readFileSync(p,'utf8')),Number(pe));
  for(const [scope,result] of [['all',all],['production',prod]]){
   for(const row of result.rows)console.log('T3_PUBLIC_AUDIT_PACKAGE='+JSON.stringify({scope,...row}));
  }
  console.log('T3_PUBLIC_AUDIT_SUMMARY='+JSON.stringify(compareAudits(all,prod)));
  console.log('T3_PUBLIC_AUDIT_DIAGNOSIS=PASS');
 }catch{console.log('T3_PUBLIC_AUDIT_DIAGNOSIS=UNAVAILABLE');process.exitCode=1;}
}
