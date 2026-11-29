// Contract integration witness only. Actual public W05.10 + actual native
// SessionRuntime; trusted Host selection and lost ACK are controlled fixtures.
// No original signed grant, real installed UI, model or Task execution claimed.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const [agentRoot,coreRoot]=process.argv.slice(2).map(resolveArg=>resolve(resolveArg));
const {saveOriginalPersonalWorkflowDraft}=await import(pathToFileURL(join(coreRoot,'packages/t3-core/src/t3/workspace-method-personal-draft.mjs')).href);
const python=String.raw`
import sys,json
from runtime.session_runtime import SessionRuntime
from runtime.t3_personal_workflow_composer import OriginalPersonalWorkflowComposer
root=sys.argv[1]
profile='workflow-cross-language'
session=SessionRuntime(root)
selection={'subjectKind':'PERSONAL','sourceWorkspaceId':'workspace:supplier-comparison','agentWorkspaceId':'personal','contextEpoch':'native:1'}
def adapter():
    return OriginalPersonalWorkflowComposer(session,profile,lambda:dict(selection))
permissions=dict.fromkeys(('memory','obsidian','web','selected_notes'),False)
for line in sys.stdin:
    try:
        req=json.loads(line)
        op=req['operation']
        if op=='binding': data=adapter().currentBinding()
        elif op=='draft': data=adapter().composerDraft(req['request'],req['binding'])
        elif op=='ordinary': data=session.composer_draft(profile,**req.get('changes',{}))
        elif op=='switch_roundtrip':
            area=session.workspace_create(profile,'Other','',True,permissions)['area']['id']
            session.workspace_select(profile,area)
            session.workspace_select(profile,'personal')
            data={'ok':True}
        elif op=='reopen':
            session=SessionRuntime(root)
            data={'ok':True}
        else: raise ValueError('fixture_operation_unknown')
        print(json.dumps({'ok':True,'data':data},ensure_ascii=True),flush=True)
    except Exception as exc:
        print(json.dumps({'ok':False,'code':str(exc)[:180]},ensure_ascii=True),flush=True)
`;
const withOwner=async fn=>{
 const dir=mkdtempSync(join(tmpdir(),'iwxa-personal-workflow-'));
 const process=spawn('python',['-u','-c',python,dir],{cwd:agentRoot,stdio:['pipe','pipe','ignore']});
 const input=createInterface({input:process.stdout,crlfDelay:Infinity});
 const rows=input[Symbol.asyncIterator]();
 let writes=0,confirmations=0,loseAck=false;
 const call=async(operation,args={})=>{
  process.stdin.write(JSON.stringify({operation,...args})+'\n');
  const next=await rows.next();
  assert.equal(next.done,false,'native owner stopped');
  const row=JSON.parse(next.value);
  if(!row.ok)throw Error(row.code);
  return row.data;
 };
 const composer={
  currentBinding:()=>call('binding'),
  async composerDraft(request,binding){
   const write=Object.hasOwn(request,'text');
   if(write)writes++;
   const result=await call('draft',{request,binding});
   if(write&&loseAck){loseAck=false;throw Error('fixture_lost_ack');}
   return result;
  },
 };
 const plan=Object.freeze({workspaceId:'workspace:supplier-comparison',projectId:'project:purchase',stepId:'step:comparison',
  candidateDigest:createHash('sha256').update('qualified-stage-fixture').digest('hex'),
  draft:{text:'Compare offers for 150 steel brackets: delivery, VAT and total landed cost.',
   knowledge_sources:[],attachments:[{name:'supplier-offers.csv',text:'supplier,quantity,unit_price_rub,delivery_days\nA,150,520,5\nB,150,490,12\nC,150,505,7'}]},
  counts:{materialCount:1,assetCount:0,resultCount:0}});
 const submit=async({approve=async()=>true,recoverOnly=false}={})=>saveOriginalPersonalWorkflowDraft({
  plan,refreshPlan:async()=>plan,composer,guarded:async action=>action(),
  confirm:async candidate=>{confirmations++;return approve(candidate)},recoverOnly,
 });
 try{
  await fn({call,composer,plan,submit,counts:()=>({writes,confirmations}),loseNextAck:()=>{loseAck=true}});
 }finally{
  process.stdin.end();
  await new Promise(done=>{if(process.exitCode!==null||process.signalCode!==null)done();else process.once('exit',done);});
  input.close();rmSync(dir,{recursive:true,force:true});
 }
};
const pin={name:'fixture-local:1',digest:'f'.repeat(64)};
let passed=0;
await withOwner(async ({call,composer,plan,submit,counts})=>{
 await call('ordinary',{changes:{local_model:pin}});
 const initial=await composer.currentBinding();
 const result=await submit();
 assert.equal(result.state,'DRAFT_CONFIRMED');assert.equal(result.taskCreated,false);assert.equal(result.modelInvoked,false);
 const saved=await call('ordinary');assert.equal(saved.text,plan.draft.text);assert.deepEqual(saved.attachments,plan.draft.attachments);assert.deepEqual(saved.local_model,pin);
 assert.equal((await submit({recoverOnly:true})).state,'DRAFT_ALREADY_PRESENT');
 assert.deepEqual(counts(),{writes:1,confirmations:1});
 await call('reopen');assert.notDeepEqual(await composer.currentBinding(),initial);
 assert.equal((await submit({recoverOnly:true})).state,'DRAFT_ALREADY_PRESENT');
 assert.deepEqual(await call('ordinary'),saved);
});passed++;
await withOwner(async ({call,submit,counts})=>{
 await call('ordinary',{changes:{text:'Existing independent user work'}});
 assert.equal((await submit()).state,'DRAFT_OCCUPIED');assert.deepEqual(counts(),{writes:0,confirmations:0});
 assert.equal((await call('ordinary')).text,'Existing independent user work');
});passed++;
await withOwner(async ({call,submit,counts})=>{
 assert.equal((await submit({approve:async()=>false})).state,'USER_CANCELLED');
 assert.equal((await call('ordinary')).text,'');assert.deepEqual(counts(),{writes:0,confirmations:1});
});passed++;
await withOwner(async ({call,submit,counts})=>{
 assert.equal((await submit({approve:async()=>{await call('ordinary',{changes:{text:'Edited during confirmation'}});return true}})).state,'DRAFT_CHANGED');
 assert.equal((await call('ordinary')).text,'Edited during confirmation');assert.deepEqual(counts(),{writes:0,confirmations:1});
});passed++;
await withOwner(async ({call,submit,counts,loseNextAck})=>{
 loseNextAck();assert.equal((await submit()).state,'DRAFT_CONFIRMED');
 assert.ok((await call('ordinary')).text);assert.deepEqual(counts(),{writes:1,confirmations:1});
});passed++;
await withOwner(async ({call,submit,counts})=>{
 await assert.rejects(()=>submit({approve:async()=>{await call('switch_roundtrip');return true}}),/T3_METHOD_PERSONAL_DRAFT_NATIVE_SCOPE_CHANGED/);
 assert.equal((await call('ordinary')).text,'');assert.deepEqual(counts(),{writes:0,confirmations:1});
});passed++;
await withOwner(async ({call,submit,counts})=>{
 assert.equal((await submit({recoverOnly:true})).state,'OUTCOME_UNKNOWN');
 assert.equal((await call('ordinary')).text,'');assert.deepEqual(counts(),{writes:0,confirmations:0});
});passed++;
assert.equal(passed,7);console.log('ORIGINAL_W0510_ACTUAL_COMPOSER='+passed+'/7 PASS');
