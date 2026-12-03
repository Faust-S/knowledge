import test from 'node:test';
import assert from 'node:assert/strict';
import {readAudit,compareAudits} from './t3-platform-dependency-diagnosis.mjs';
const report=(vulnerabilities={})=>{
 const counts={info:0,low:0,moderate:0,high:0,critical:0,total:0};
 for(const v of Object.values(vulnerabilities)){counts[v.severity]++;counts.total++}
 return {auditReportVersion:2,vulnerabilities,metadata:{vulnerabilities:counts,dependencies:{total:10}}};
};
const item=(name,severity)=>({name,severity,isDirect:true,nodes:['node_modules/'+name],via:[{source:1,name,severity,range:'<2.0.0'}],fixAvailable:{name,version:'2.0.0',isSemVerMajor:true}});
test('clean, all and production counts are kept separate',()=>{
 const clean=readAudit(report(),0);
 assert.equal(clean.counts.total,0);
 const a=readAudit(report({a:item('a','critical'),b:item('b','high')}),1);
 const p=readAudit(report({b:item('b','high')}),1);
 assert.deepEqual(compareAudits(a,p),{all:{info:0,low:0,moderate:0,high:1,critical:1,total:2},production:{info:0,low:0,moderate:0,high:1,critical:0,total:1},productionNames:['b'],onlyFullNames:['a']});
 assert.equal(a.rows[0].via[0].source,1);
 assert.equal(a.rows[0].fix.version,'2.0.0');
});
test('unavailable, malformed, inconsistent or unsupported reports never diagnose successfully',()=>{
 for(const r of [null,{},report({a:{...item('a','high'),nodes:[]}}),report({a:{...item('a','high'),via:[{}]}}),report({a:{...item('a','high'),fixAvailable:{name:'a'}}}),{...report(),error:{code:'E503'}}])
  assert.throws(()=>readAudit(r,0),/T3_PUBLIC_AUDIT_INVALID/);
 assert.throws(()=>readAudit(report({a:item('a','high')}),0),/T3_PUBLIC_AUDIT_INVALID/);
 assert.throws(()=>readAudit(report(),1),/T3_PUBLIC_AUDIT_INVALID/);
 const broken=report({a:item('a','high')});broken.metadata.vulnerabilities.total=9;
 assert.throws(()=>readAudit(broken,1),/T3_PUBLIC_AUDIT_INVALID/);
});
