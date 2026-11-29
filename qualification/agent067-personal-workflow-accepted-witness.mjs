// Original W05.10/W05.12/W05.15/W05.17 with the actual Agent Core and
// original qualification-only Project/Work owner. No signed production
// PERSONAL authority, native UI, original T2 write, or real model claimed.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [agentRoot,coreRoot]=process.argv.slice(2).map(arg=>resolve(arg));
const mod=p=>import(pathToFileURL(join(coreRoot,'packages/t3-core/src',p)).href);
const {createProjectProcessSourceOwnerQualificationHarness}=await mod('modules/base/owners/project-process-source-owner.mjs');
const {createWorkspaceMethodThroughSourceOwner}=await mod('modules/base/owners/project-process-method-materialization.mjs');
const {previewWorkspaceMethodStageHandoff,buildWorkspaceMethodPersonalTaskDraft,prepareWorkspaceMethodPersonalChain}=await mod('modules/base/owners/project-process-method-stage-input.mjs');
const {saveOriginalPersonalWorkflowDraft,inspectOriginalPersonalWorkflowTask,createOriginalPersonalWorkflowTaskObserver,recoverOriginalPersonalWorkflowTaskSelection,personalWorkflowTaskInspection}=await mod('t3/workspace-method-personal-draft.mjs');
const workspaceId='purchase-scope',projectId='purchase',knowledgeAt='2026-11-29T12:00:00Z';
const python=String.raw`
import contextlib,json,sys
from pathlib import Path
from runtime.daily_driver_engine import DailyDriverEngine
root=Path(sys.argv[1])
out=sys.stdout
cfg=json.loads(Path('config/daily-driver.example.json').read_text(encoding='utf-8'))
cfg['instance_root']=str(root/'instance')
config=root/'config.json'
config.write_text(json.dumps(cfg),encoding='utf-8')
selection={'subjectKind':'PERSONAL','sourceWorkspaceId':'purchase-scope','agentWorkspaceId':'personal','contextEpoch':'native:1'}
def open_engine():
    engine=DailyDriverEngine(config)
    ports=engine.original_personal_workflow_ports(lambda:dict(selection))
    return engine,ports['personalComposer'],ports['personalTaskOwner']
with contextlib.redirect_stdout(sys.stderr):
    engine,composer,tasks=open_engine()
for line in sys.stdin:
    try:
        with contextlib.redirect_stdout(sys.stderr):
            req=json.loads(line)
            op=req['operation']
            if op=='binding': value=composer.currentBinding()
            elif op=='draft': value=composer.composerDraft(req['request'],req['binding'])
            elif op=='ordinary': value=engine.composer_draft()
            elif op=='submit':
                draft=engine.composer_draft()
                assert draft['text'].strip()
                value=engine.chat(draft['text'],attachments=draft['attachments'],
                  workspace_id=draft['workspace_id'],use_memory=False,use_obsidian=False,use_web=False)
                # Existing ordinary composer owner; simulate explicit clearing
                # after successful Task submission, not a new submission route.
                engine.composer_draft(text='',attachments=[],knowledge_sources=[],
                  expected_draft_digest=draft['draft_digest'])
                value={'task_id':value['task_id']}
            elif op=='approve':
                engine.review(req['taskId'],'approve')
                value={'ok':True}
            elif op=='run': value=tasks.readAcceptedRun(req['taskId'],req['binding'])
            elif op=='document':
                value=tasks.taskDocumentSource(req['taskId'],req['snapshotId'],req['path'],req['sha256'],req['binding'])
            elif op=='reopen':
                engine,composer,tasks=open_engine()
                value={'ok':True}
            else: raise ValueError('fixture_operation_unknown')
        print(json.dumps({'ok':True,'data':value},ensure_ascii=True),file=out,flush=True)
    except Exception as exc:
        print(json.dumps({'ok':False,'code':str(exc)[:180]},ensure_ascii=True),file=out,flush=True)
`;
const dir=mkdtempSync(join(tmpdir(),'iwxa-workflow-accepted-'));
const proc=spawn('python',['-u','-c',python,dir],{cwd:agentRoot,stdio:['pipe','pipe','ignore'],env:{...process.env,PYTHONUTF8:'1'}});
const lines=createInterface({input:proc.stdout,crlfDelay:Infinity});
const iterator=lines[Symbol.asyncIterator]();
const call=async(operation,args={})=>{
 proc.stdin.write(JSON.stringify({operation,...args})+'\n');
 const row=await iterator.next();assert.equal(row.done,false,'actual native owner stopped');
 const response=JSON.parse(row.value);if(!response.ok)throw Error(response.code);return response.data;
};
const composer={currentBinding:()=>call('binding'),composerDraft:(request,binding)=>call('draft',{request,binding})};
const taskOwner={readAcceptedRun:(taskId,binding)=>call('run',{taskId,binding}),
 taskDocumentSource:(taskId,snapshotId,path,sha256,binding)=>call('document',{taskId,snapshotId,path,sha256,binding})};
const guarded=async action=>action();
let phase='SETUP';
try{
 const objects=[{workspace_id:workspaceId,object_id:'offers',revision:1,schema_id:'fixture.material',schema_version:'1.0.0',extensions:{},
 data:{quantity:150,offers:[{supplier:'A',rub:520,days:5},{supplier:'B',rub:490,days:12},{supplier:'C',rub:505,days:7}]}}];
 const {owner}=await createProjectProcessSourceOwnerQualificationHarness();
 const draft={templateId:'purchase-method',templateRevision:'1',projectId,name:'Supplier comparison',
 objective:'Select a supplier for 150 steel brackets',domainApplicability:['generic'],
 materials:[{object_id:'offers',revision:1}],steps:[
  {id:'analyse',name:'Compare offers',actor:'agent',instruction:'Compare cost and delivery periods',dependsOn:[],materialIds:['offers']},
  {id:'recommend',name:'Prepare recommendation',actor:'agent',instruction:'Prepare the recommendation from the accepted analysis',dependsOn:['analyse'],materialIds:['offers']}
 ]};
 const {method:expected}=await createWorkspaceMethodThroughSourceOwner({owner,workspaceId,objects,draft,
 recordIds:{project:'purchase-project',works:{'purchase.analyse':'purchase-analyse','purchase.recommend':'purchase-recommend'}},knowledgeAt});
 const args={owner,workspaceId,projectId,expected,subjectKind:'PERSONAL',resultSelections:[],includeMaterialEvidence:true,
 readObject:async(ws,id)=>({object:objects.find(o=>o.workspace_id===ws&&o.object_id===id)}),
 listAssets:async()=>[],getAsset:async()=>{throw Error('unexpected asset')}};
 const rootArgs={...args,stepId:'analyse'};
 phase='ROOT_DRAFT';
 const preview=await previewWorkspaceMethodStageHandoff(rootArgs);
 const rootPlan=await buildWorkspaceMethodPersonalTaskDraft({...rootArgs,expectedCandidateDigest:preview.candidateDigest});
 const save=(plan,refreshPlan)=>saveOriginalPersonalWorkflowDraft({plan,refreshPlan,composer,guarded,confirm:async()=>true});
 assert.equal((await save(rootPlan,async()=>buildWorkspaceMethodPersonalTaskDraft({...rootArgs,expectedCandidateDigest:preview.candidateDigest}))).state,'DRAFT_CONFIRMED');
 assert.deepEqual((await call('ordinary')).attachments,rootPlan.draft.attachments);
 phase='ROOT_REVIEW';
 const {task_id:first}=await call('submit');
 const observe=()=>createOriginalPersonalWorkflowTaskObserver({workspaceId,composer,taskOwner,guarded});
 let observer=await observe();
 await assert.rejects(()=>observer.read(rootPlan,first),/not_human_accepted/);
 await call('approve',{taskId:first});
 const inspection=await inspectOriginalPersonalWorkflowTask({plan:rootPlan,taskId:first,composer,taskOwner,guarded,refreshPlan:async()=>rootPlan});
 assert.equal(inspection.declaredDraftInputsVerified,true);assert.equal(inspection.workCompleted,false);
 const firstRun=await observer.read(rootPlan,first);
 phase='NEXT_STAGE';
 const selections=[{stepId:'analyse',taskId:first}];
 const prepare=(obs,extra={})=>prepareWorkspaceMethodPersonalChain({...args,stepId:'recommend',
 personalResultSelections:selections,readVerifiedPersonalResult:obs.read,...extra});
 const second=await prepare(observer);
 assert.equal(second.plan.draft.attachments.find(x=>x.name==='result-001.txt').text,firstRun.summary);
 assert.equal(second.report.personalResults[0].acceptedTask.taskId,first);
 assert.equal((await save(second.plan,async()=>(await prepare(observer,{expectedCandidateDigest:second.plan.candidateDigest})).plan)).state,'DRAFT_CONFIRMED');
 assert.equal((await call('ordinary')).attachments.find(x=>x.name==='result-001.txt').text,firstRun.summary);
 const {task_id:last}=await call('submit');assert.notEqual(last,first);
 await call('approve',{taskId:last});
 phase='RECOVER';
 const recovered=await recoverOriginalPersonalWorkflowTaskSelection({workspaceId,projectId,expected,
 stepId:'recommend',taskId:last,observer});
 assert.deepEqual(recovered.personalResultSelections,selections);
 assert.equal(recovered.candidateDigest,second.plan.candidateDigest);
 let observed=await prepare(observer,{targetTaskId:last,expectedCandidateDigest:recovered.candidateDigest});
 assert.equal(personalWorkflowTaskInspection(observed.plan,observed.targetAccepted).declaredDraftInputsVerified,true);
 phase='COLD_REOPEN';
 await call('reopen');observer=await observe();
 const reopened=await recoverOriginalPersonalWorkflowTaskSelection({workspaceId,projectId,expected,stepId:'recommend',taskId:last,observer});
 assert.deepEqual(reopened,recovered);
 const again=await prepare(observer,{targetTaskId:last,expectedCandidateDigest:reopened.candidateDigest});
 assert.deepEqual(again.targetAccepted,observed.targetAccepted);
 assert.equal((await observer.read(rootPlan,first)).summary,firstRun.summary);
 console.log('ORIGINAL_WORKFLOW_ACCEPTED_CHAIN_PASS');
}catch(error){
 // Public output receives phase and bounded code only, never task content.
 console.error('WORKFLOW_WITNESS_PHASE='+phase);
 const code=String(error?.code||error?.message||'').match(/^(?:T3_METHOD_[A-Z_]+|METHOD_[A-Z_]+|personal_workflow_[a-z_]+|k01_source_[a-z_]+)$/);
 if(code)console.error('WORKFLOW_WITNESS_CODE='+code[0]);
 process.exitCode=1;
}finally{
 proc.stdin.end();await new Promise(done=>{if(proc.exitCode!==null||proc.signalCode!==null)done();else proc.once('exit',done)});
 lines.close();rmSync(dir,{recursive:true,force:true});
}
