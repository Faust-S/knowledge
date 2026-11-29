import {createHash} from 'node:crypto';
import { buildProjectProcessBridgePreview } from './project-process-bridge-preview.mjs';
import {
  createProjectProcessMigrationPreview,
  planProjectProcessMigrationCommit,
  recordProjectProcessMigrationCommit,
  recordProjectProcessMigrationRecovery,
} from './project-process-migration.mjs';
import { qualifyProjectProcessSameWorkspaceHistory } from './project-process-history.mjs';
import { canonicalStringify } from '../../../persistence/canonical-codec.mjs';
import { createWorkspaceMethodThroughSourceOwner,readWorkspaceMethodCreationIntent,
  resumeWorkspaceMethodThroughSourceOwner,inspectWorkspaceMethodCreation } from './project-process-method-materialization.mjs';
import { readWorkspaceMethodFromSourceOwner,readHistoricalWorkspaceMethod } from './project-process-method-readback.mjs';
import { previewWorkspaceMethodRevision,applyWorkspaceMethodRevision,
  inspectWorkspaceMethodRevision } from './project-process-method-revision.mjs';
import { compareWorkspaceMethodRevisions } from './project-process-method-comparison.mjs';
import {
  createProjectProcessSourceOwnerQualificationHarness,
  createProjectProcessSourceOwnerPostBindingQualificationHarness,
} from './project-process-source-owner.mjs';

const SOURCE_KINDS=Object.freeze([
  'project','work','processDefinition','processRun','case','decision','activity','event',
]);

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const keys=Object.keys(value).sort();
  return `{${keys.map((key)=>`${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
}

async function rejectsWithCode(action,code) {
  try {
    await action();
    return false;
  } catch (error) {
    return error?.code===code;
  }
}

// Extend the original C3 harness, not a separate owner or a product runtime.
// A second Workspace keeps the original eight-family lifecycle counts intact.
async function qualifyWorkspaceMethodWithOriginalOwner(owner){
  const workspaceId='ws-c3-method-qualification';
  const projectId='method-project';
  const knowledgeAt='2026-11-26T18:00:00Z';
  const objects=[
    {workspace_id:workspaceId,object_id:'measurement',revision:2,schema_id:'note'},
    {workspace_id:workspaceId,object_id:'model',revision:5,schema_id:'note'},
  ];
  const draft={templateId:'engineering-method',templateRevision:'1',projectId,
    name:'Compare model and measurements',objective:'Check the model against original measurement revisions',
    domainApplicability:['shared'],materials:objects.map(({object_id,revision})=>({object_id,revision})),
    steps:[
      {id:'prepare',name:'Prepare measurements',actor:'human',instruction:'Check units and data',dependsOn:[],materialIds:['measurement']},
      {id:'analyse',name:'Analyse observations',actor:'agent',instruction:'Determine admissible assumptions',dependsOn:['prepare'],materialIds:['measurement']},
      {id:'compute',name:'Compute model',actor:'program',instruction:'Run the original program after approval',dependsOn:['prepare'],materialIds:['model']},
      {id:'compare',name:'Compare results',actor:'human',instruction:'Check agreement and uncertainty',dependsOn:['analyse','compute'],materialIds:[]},
    ],
  };
  const recordIds={project:'c3-method:project@1',works:Object.fromEntries(draft.steps.map(step=>
    [projectId+'.'+step.id,'c3-method:'+step.id+'@1']))};
  let acknowledgedLost=false;
  const port={load:owner.load.bind(owner),history:owner.history.bind(owner),create:async(kind,input)=>{
    if(kind==='work'&&input.workId===projectId+'.compute'){
      throw Object.assign(new Error('qualification interrupted before write'),{code:'C3_METHOD_BEFORE_WRITE'});
    }
    const row=await owner.create(kind,input);
    if(kind==='work'&&input.workId===projectId+'.analyse'){
      acknowledgedLost=true;
      throw Object.assign(new Error('qualification lost write acknowledgement'),{code:'C3_METHOD_ACK_LOST'});
    }
    return row;
  }};
  const initialAudit=(await owner.audit()).length;
  const interrupted=await rejectsWithCode(()=>createWorkspaceMethodThroughSourceOwner({
    owner:port,workspaceId,objects,draft,recordIds,knowledgeAt,
  }),'C3_METHOD_BEFORE_WRITE');
  const partial=await inspectWorkspaceMethodCreation({owner,workspaceId,projectId,objects});
  const intent=await readWorkspaceMethodCreationIntent({owner,workspaceId,projectId});
  const originalIntent=canonicalStringify(intent.draft)===canonicalStringify(draft)
    && canonicalStringify(intent.recordIds)===canonicalStringify(recordIds);
  const stale=await inspectWorkspaceMethodCreation({owner,workspaceId,projectId,objects:[
    {...objects[0],revision:3},objects[1],
  ]});
  const partialReadback=(await owner.audit()).length===initialAudit+3
    && partial.state==='PARTIAL'&&partial.confirmedCount===3&&partial.missingCount===2
    && partial.resumeCandidate===true&&!stale.resumeCandidate&&stale.materialReviewRequired;
  const completed=await resumeWorkspaceMethodThroughSourceOwner({owner,workspaceId,projectId,objects});
  const repeated=await resumeWorkspaceMethodThroughSourceOwner({owner,workspaceId,projectId,objects});
  const exactRecovery=completed.alreadyPresentCount===3&&completed.createdCount===2
    && repeated.createdCount===0&&repeated.alreadyPresentCount===5
    && (await owner.audit()).length===initialAudit+5
    && canonicalStringify(completed.method.draft)===canonicalStringify(draft);
  const base=completed.method;
  const changed={...draft,steps:draft.steps.map(step=>step.id==='analyse'
    ?{...step,instruction:'Determine assumptions with a second method'}:step)};
  const compositionDraft={...draft,steps:[...draft.steps,
    {id:'validation',name:'Validate evidence',actor:'human',instruction:'Review evidence limits',dependsOn:['prepare'],materialIds:['measurement']}]};
  const composition=await previewWorkspaceMethodRevision({owner,workspaceId,projectId,expected:base,draft:compositionDraft,objects});
  const compositionReview=composition.projectCompositionChanged===true&&composition.projectIntentChanged===true
    &&composition.counts.create===1
    &&composition.workOperations.filter(item=>item.operation==='REVISE')
      .every(item=>item.reviewState==='PROJECT_INTENT_REVIEW'&&item.reviewRequired)
    &&composition.workOperations.find(item=>item.operation==='CREATE')?.reviewState==='NEW_STAGE';
  const preview=await previewWorkspaceMethodRevision({owner,workspaceId,projectId,expected:base,draft:changed,objects});
  const selectivePlan=preview.projectOperation.operation==='KEEP'
    &&preview.counts.revise===2&&preview.counts.keep===2
    &&preview.workOperations.filter(item=>item.operation==='REVISE').map(item=>item.workId).join(',')
      ===projectId+'.analyse,'+projectId+'.compare'
    &&preview.resultReuseProven===false&&preview.writeAuthorized===false;
  // Exercise the original selective operation, not a manual test-only loop.
  // The first revision commits but loses its response; the second has not
  // been written. A retained request must resume without rewriting the first.
  let revisionAckLost=false;
  const revisionPort={
    load:owner.load.bind(owner),history:owner.history.bind(owner),create:owner.create.bind(owner),
    revise:async(kind,input)=>{
      if(input.workId===projectId+'.compare'){
        throw Object.assign(new Error('qualification interrupted revision'),{code:'C3_METHOD_REVISION_BEFORE_WRITE'});
      }
      const result=await owner.revise(kind,input);
      revisionAckLost=true;
      throw Object.assign(new Error('qualification lost revision acknowledgement'),{code:'C3_METHOD_REVISION_ACK_LOST'});
    },
  };
  const revisionRequest={owner,workspaceId,projectId,expected:base,draft:changed,objects,
    operationId:'c3-method-revision-2',knowledgeAt:'2026-11-26T18:05:00Z'};
  const revisionInterrupted=await rejectsWithCode(()=>applyWorkspaceMethodRevision({
    ...revisionRequest,owner:revisionPort,
  }),'C3_METHOD_REVISION_BEFORE_WRITE');
  const revisionPartial=await inspectWorkspaceMethodRevision(revisionRequest);
  const revisionRecovery=await applyWorkspaceMethodRevision(revisionRequest);
  const revisionReplay=await applyWorkspaceMethodRevision(revisionRequest);
  const revisionResume=revisionInterrupted&&revisionAckLost
    &&revisionPartial.state==='PARTIAL'&&revisionPartial.confirmedCount===1
    &&revisionPartial.pendingCount===1&&revisionPartial.resumeCandidate
    &&revisionRecovery.alreadyPresentCount===1&&revisionRecovery.revisedCount===1
    &&revisionReplay.alreadyPresentCount===2&&revisionReplay.revisedCount===0
    &&revisionRecovery.attemptDigest===revisionReplay.attemptDigest;
  const actual=revisionRecovery.method;
  const expectedRefs=new Map(revisionPartial.records.map(row=>[row.targetRef.objectId,row.targetRef.recordId]));
  const selectiveReadback=actual.projectRef.recordId===base.projectRef.recordId
    &&actual.workRefs.every(row=>row.recordId===expectedRefs.get(row.objectId))
    &&canonicalStringify(actual.draft)===canonicalStringify(changed)
    &&(await owner.audit()).length===initialAudit+7;
  const comparison=compareWorkspaceMethodRevisions({before:base,after:actual});
  const semanticComparison=comparison.changedStepIds.join(',')==='analyse'
    &&comparison.affectedStepIds.join(',')==='analyse,compare'
    &&comparison.reviewRequired===true&&comparison.resultReuseProven===false
    &&comparison.sourceRevisionChanges.project.changed===false
    &&comparison.sourceRevisionChanges.works.filter(item=>item.changed).length===2;
  const staleBaseRejected=await rejectsWithCode(()=>previewWorkspaceMethodRevision({
    owner,workspaceId,projectId,expected:base,draft:changed,objects,
  }),'METHOD_REVISION_BASE_CHANGED');
  const historical=await readHistoricalWorkspaceMethod({owner,workspaceId,projectId,expected:base});
  const historicalReadback=canonicalStringify(historical.draft)===canonicalStringify(draft)
    &&historical.historicalRead===true&&historical.currentHeadVerified===false
    &&historical.executionAuthority===false&&historical.writeAuthorized===false;
  const compute=base.workRefs.find(ref=>ref.objectId.endsWith('.compute'));
  await owner.release('work',{workspaceId,objectId:projectId+'.compute',
    recordId:'method-compute-release',baseRevisionId:compute.recordId,
    knowledgeAt:'2026-11-26T18:06:00Z'});
  const historicalAfterRelease=canonicalStringify((await readHistoricalWorkspaceMethod({
    owner,workspaceId,projectId,expected:base,
  })).draft)===canonicalStringify(draft);
  const currentTombstone=await rejectsWithCode(()=>readWorkspaceMethodFromSourceOwner({owner,workspaceId,projectId}),
    'METHOD_SOURCE_INCOMPLETE');
  const history=[...(await owner.history('project',workspaceId,projectId))];
  for(const step of draft.steps)history.push(...await owner.history('work',workspaceId,projectId+'.'+step.id));
  const verifiedHistory=qualifyProjectProcessSameWorkspaceHistory({workspaceId,records:history});
  const historicalPlan=history.find(row=>row.recordId===recordIds.project)?.payload?.methodology?.creation;
  const originalPlanRetained=historicalPlan?.steps.find(step=>step.workId===projectId+'.analyse')?.instruction===draft.steps[1].instruction;
  const checks=Object.freeze({interrupted,lostAckObserved:acknowledgedLost,partialReadback,originalIntent,
    exactRecovery,compositionReview,selectivePlan,selectiveReadback,revisionResume,semanticComparison,staleBaseRejected,
    historicalReadback,historicalAfterRelease,currentTombstone,originalPlanRetained,
    sameWorkspaceHistory:verifiedHistory.status==='PASS'&&verifiedHistory.recordCount===8});
  return Object.freeze({status:Object.values(checks).every(Boolean)?'PASS':'FAIL',
    workspaceId,checks,recordCount:verifiedHistory.recordCount,objectCount:verifiedHistory.objectCount,
    auditDelta:(await owner.audit()).length-initialAudit,qualificationOnly:true,
    persistentHostQualified:false,executionAuthority:false,resultReuseProven:false});
}

export async function qualifyProjectProcessSourceOwnerWithHarness(harness,methodOwner=harness.owner) {
  const workspaceId='ws-c3-qualification';
  const owner=harness.owner;

  const project1=await owner.create('project',{
    workspaceId,projectId:'project-1',name:'C3 qualification',domainApplicability:['shared'],
    recordId:'project-1@1',knowledgeAt:'2026-09-18T00:00:00Z',
  });
  const project2=await owner.revise('project',{
    workspaceId,projectId:'project-1',name:'C3 qualification',status:'active',domainApplicability:['shared'],
    recordId:'project-1@2',baseRevisionId:project1.recordId,knowledgeAt:'2026-09-18T00:01:00Z',
  });

  const work1=await owner.create('work',{
    workspaceId,workId:'work-1',projectId:'project-1',name:'Qualification work',dependencies:[],
    recordId:'work-1@1',knowledgeAt:'2026-09-18T00:02:00Z',
  });
  const work2=await owner.revise('work',{
    workspaceId,workId:'work-1',projectId:'project-1',name:'Qualification work',status:'active',dependencies:[],
    recordId:'work-1@2',baseRevisionId:work1.recordId,knowledgeAt:'2026-09-18T00:03:00Z',
  });

  const definition1=await owner.create('processDefinition',{
    workspaceId,definitionId:'definition-1',versionId:'v1',name:'Qualification process',
    domainApplicability:['shared'],activityIds:['inspect'],
    recordId:'definition-1@1',knowledgeAt:'2026-09-18T00:04:00Z',
  });
  const definition2=await owner.revise('processDefinition',{
    workspaceId,definitionId:'definition-1',versionId:'v2',name:'Qualification process',
    domainApplicability:['shared'],activityIds:['inspect'],
    recordId:'definition-1@2',baseRevisionId:definition1.recordId,knowledgeAt:'2026-09-18T00:05:00Z',
  });

  const run1=await owner.create('processRun',{
    workspaceId,runId:'run-1',definitionId:'definition-1',projectId:'project-1',workId:'work-1',status:'running',
    recordId:'run-1@1',knowledgeAt:'2026-09-18T00:06:00Z',
  });
  const run2=await owner.revise('processRun',{
    workspaceId,runId:'run-1',definitionId:'definition-1',projectId:'project-1',workId:'work-1',status:'completed',
    recordId:'run-1@2',baseRevisionId:run1.recordId,knowledgeAt:'2026-09-18T00:07:00Z',
  });

  const case1=await owner.create('case',{
    workspaceId,caseId:'case-1',projectId:'project-1',runId:'run-1',
    recordId:'case-1@1',knowledgeAt:'2026-09-18T00:08:00Z',
  });
  const case2=await owner.revise('case',{
    workspaceId,caseId:'case-1',projectId:'project-1',runId:'run-1',status:'closed',
    recordId:'case-1@2',baseRevisionId:case1.recordId,knowledgeAt:'2026-09-18T00:09:00Z',
  });

  const activity1=await owner.create('activity',{
    workspaceId,activityId:'activity-1',runId:'run-1',caseId:'case-1',definitionActivityId:'inspect',
    recordId:'activity-1@1',knowledgeAt:'2026-09-18T00:10:00Z',
  });
  const activity2=await owner.revise('activity',{
    workspaceId,activityId:'activity-1',runId:'run-1',caseId:'case-1',definitionActivityId:'inspect',status:'completed',
    recordId:'activity-1@2',baseRevisionId:activity1.recordId,knowledgeAt:'2026-09-18T00:11:00Z',
  });

  const event1=await owner.create('event',{
    workspaceId,eventId:'event-1',runId:'run-1',caseId:'case-1',activityId:'activity-1',
    eventType:'observed',occurredAt:'2026-09-18T00:12:00Z',evidenceRefs:['evidence:event-1'],
    recordId:'event-1@1',knowledgeAt:'2026-09-18T00:12:30Z',
  });
  const event2=await owner.revise('event',{
    workspaceId,eventId:'event-1',runId:'run-1',caseId:'case-1',activityId:'activity-1',
    eventType:'verified',occurredAt:'2026-09-18T00:13:00Z',evidenceRefs:['evidence:event-1'],
    recordId:'event-1@2',baseRevisionId:event1.recordId,knowledgeAt:'2026-09-18T00:13:30Z',
  });

  const decision1=await owner.create('decision',{
    workspaceId,decisionId:'decision-1',runId:'run-1',caseId:'case-1',decisionType:'gate',
    outcome:{pass:true},evidenceRefs:['evidence:decision-1'],decidedAt:'2026-09-18T00:14:00Z',
    recordId:'decision-1@1',knowledgeAt:'2026-09-18T00:14:30Z',
  });
  const decision2=await owner.revise('decision',{
    workspaceId,decisionId:'decision-1',runId:'run-1',caseId:'case-1',decisionType:'gate',
    outcome:{pass:true,qualified:true},evidenceRefs:['evidence:decision-1'],decidedAt:'2026-09-18T00:15:00Z',
    recordId:'decision-1@2',baseRevisionId:decision1.recordId,knowledgeAt:'2026-09-18T00:15:30Z',
  });

  const revisionConflictQualified=await rejectsWithCode(
    ()=>owner.revise('project',{
      workspaceId,projectId:'project-1',name:'stale revision',status:'active',domainApplicability:['shared'],
      recordId:'project-1@stale',baseRevisionId:project1.recordId,knowledgeAt:'2026-09-18T00:16:00Z',
    }),
    'REVISION_CONFLICT',
  );

  const latestByKind=Object.freeze({
    project:project2,work:work2,processDefinition:definition2,processRun:run2,
    case:case2,decision:decision2,activity:activity2,event:event2,
  });
  const ids=Object.freeze({
    project:'project-1',work:'work-1',processDefinition:'definition-1',processRun:'run-1',
    case:'case-1',decision:'decision-1',activity:'activity-1',event:'event-1',
  });
  const loadQualified={};
  for(const kind of SOURCE_KINDS){
    const loaded=await owner.load(kind,workspaceId,ids[kind]);
    loadQualified[kind]=loaded?.baseRevisionId===latestByKind[kind].recordId;
  }

  const resultScopeRejected=await rejectsWithCode(
    ()=>owner.create('result',{
      workspaceId,resultId:'result-1',projectId:'project-1',workId:'work-1',resultType:'artifact',
      evidenceRefs:['evidence:result-1'],recordId:'result-1@1',knowledgeAt:'2026-09-18T00:17:00Z',
    }),
    'PROJECT_PROCESS_FAMILY_OUTSIDE_APPROVED_SCOPE',
  );
  const acceptanceScopeRejected=await rejectsWithCode(
    ()=>owner.create('acceptance',{
      workspaceId,acceptanceId:'acceptance-1',projectId:'project-1',resultId:'result-1',
      criteria:[{criterionId:'current',required:true,satisfied:true,evidenceRefs:['evidence:acceptance-1']}],
      recordId:'acceptance-1@1',knowledgeAt:'2026-09-18T00:17:30Z',
    }),
    'PROJECT_PROCESS_FAMILY_OUTSIDE_APPROVED_SCOPE',
  );

  const releases=[];
  let minute=18;
  for(const kind of ['event','decision','activity','case','processRun','processDefinition','work','project']){
    releases.push(await owner.release(kind,{
      workspaceId,
      objectId:ids[kind],
      recordId:`${ids[kind]}@3`,
      baseRevisionId:latestByKind[kind].recordId,
      knowledgeAt:`2026-09-18T00:${String(minute).padStart(2,'0')}:00Z`,
    }));
    minute+=1;
  }

  const records=Object.freeze([
    project1,project2,work1,work2,definition1,definition2,run1,run2,
    case1,case2,activity1,activity2,event1,event2,decision1,decision2,...releases,
  ]);
  const history=qualifyProjectProcessSameWorkspaceHistory({workspaceId,records});

  const loadAfterReleaseQualified={};
  for(const kind of SOURCE_KINDS){
    loadAfterReleaseQualified[kind]=(await owner.load(kind,workspaceId,ids[kind]))===null;
  }

  // Verify actual stored immutable revisions, not just returned write receipts.
  const readHistory=[];
  for(const kind of SOURCE_KINDS)readHistory.push(...await owner.history(kind,workspaceId,ids[kind]));
  const orderHistory=rows=>[...rows].sort((a,b)=>a.recordId.localeCompare(b.recordId));
  const exactHistoricalReadback=canonicalStringify(orderHistory(readHistory))===canonicalStringify(orderHistory(records));
  const audit=await owner.audit();
  const auditIdentityQualified=audit.length===records.length
    && audit.every((entry)=>entry.ownerId==='iwxa.project-process.owner');

  const bridge=buildProjectProcessBridgePreview({
    bridgeId:'c3-project-process-d1-qualification',
    affectedKinds:SOURCE_KINDS,
    semanticSourceIds:['T2.5:0.20.0','Project/Process:0.8-0.9'],
    changeSpecRef:'change-spec:c3-project-process',
    behavioralSpecRef:'behavioral-spec:c3-project-process',
    strongContractRef:'strong-contract:c3-project-process',
    harnessOracleRef:'harness:c3-project-process',
    boundedRequirements:['REQ-T25-020-006','REQ-T25-020-007','REQ-T25-020-016','REQ-T25-020-018','REQ-T25-020-029'],
    adoptionTopologyDeltaRef:'adoption-topology:c3-project-process',
    sourceBaselineEligibility:true,
    conflicts:[],
    openQuestions:[],
  });

  const migrationPreview=createProjectProcessMigrationPreview({
    migrationId:'c3-project-process-migration-qualification',
    workspaceId,
    predecessorSnapshotRef:'snapshot:c3-predecessor',
    bridgePreview:bridge,
    objects:[
      {kind:'project',sourceRecordId:'legacy:project-1',targetObjectId:'project-1'},
      {kind:'work',sourceRecordId:'legacy:work-1',targetObjectId:'work-1'},
    ],
  });
  const commitPlan=planProjectProcessMigrationCommit(migrationPreview,{commitId:'c3-commit-plan'});
  const commitReceipt=recordProjectProcessMigrationCommit(commitPlan,{
    commitReceiptRef:'receipt:c3-commit',
    committedRecordRefs:['project-1@1','work-1@1'],
  });
  const recoveryReceipt=recordProjectProcessMigrationRecovery(commitReceipt,{
    recoveryProofRef:'proof:c3-recovery',
    rollbackPolicy:'rollback',
  });

  const relationChecks=Object.freeze({
    workToProject:work2.refs.canonicalHeads.project.recordId===project2.recordId,
    runToDefinition:run2.refs.canonicalHeads.definition.recordId===definition2.recordId,
    runToWork:run2.refs.canonicalHeads.work.recordId===work2.recordId,
    caseToRun:case2.refs.canonicalHeads.run.recordId===run2.recordId,
    activityToCase:activity2.refs.canonicalHeads.case.recordId===case2.recordId,
    eventToActivity:event2.refs.canonicalHeads.activity.recordId===activity2.recordId,
    decisionToCase:decision2.refs.canonicalHeads.case.recordId===case2.recordId,
  });

  const methodQualification=await qualifyWorkspaceMethodWithOriginalOwner(methodOwner);
  const pass=methodQualification.status==='PASS' && history.families.length===8
    && Object.values(relationChecks).every(Boolean)
    && Object.values(loadQualified).every(Boolean)
    && Object.values(loadAfterReleaseQualified).every(Boolean)
    && releases.every((record)=>record.operation==='tombstone'&&record.payload===null)
    && revisionConflictQualified
    && resultScopeRejected
    && acceptanceScopeRejected
    && auditIdentityQualified
    && exactHistoricalReadback
    && recoveryReceipt.recoveryProven;

  return Object.freeze({
    schema:'IWXA_T2_C3_PROJECT_PROCESS_QUALIFICATION_RESULT_V2',
    status:pass?'PASS':'FAIL',
    exactCurrentSubject:true,
    historicalRecoveryRequired:false,
    productionWriteActivation:false,
    commonResultAcceptanceWrites:'FORBIDDEN',
    qualificationHarnessPersistent:harness.persistent,
    workspaceId,
    ownerId:'iwxa.project-process.owner',
    sourceFamiliesQualified:history.families,
    recordCount:history.recordCount,
    objectCount:history.objectCount,
    commandsQualified:Object.freeze({create:8,revise:8,load:8,release:8}),
    relationChecks,
    loadQualified:Object.freeze(loadQualified),
    loadAfterReleaseQualified:Object.freeze(loadAfterReleaseQualified),
    revisionConflictQualified,
    resultAcceptanceScopeRejection:Object.freeze({result:resultScopeRejected,acceptance:acceptanceScopeRejected}),
    auditIdentityQualified,
    exactHistoricalReadback,
    auditCount:audit.length,
    releaseQualified:releases.every((record)=>record.operation==='tombstone'&&record.payload===null),
    migrationRecoveryProven:recoveryReceipt.recoveryProven,
    migrationQualificationKind:'SPEC_RECEIPT_SIMULATION',
    physicalMigrationRecoveryQualified:false,
    methodQualification,
    predecessorArchiveAllowedAfterRecovery:recoveryReceipt.predecessorArchiveAllowed,
    rollbackPolicy:recoveryReceipt.rollbackPolicy,
    d4ExactRelease:'PENDING',
  });
}

export async function qualifyProjectProcessSourceOwner() {
  const harness=await createProjectProcessSourceOwnerQualificationHarness();
  return qualifyProjectProcessSourceOwnerWithHarness(harness);
}

export async function qualifyProjectProcessPostBinding({activationReceipt,config}={}) {
  const harness=await createProjectProcessSourceOwnerPostBindingQualificationHarness({
    activationReceipt,
    config,
  });
  const base=await qualifyProjectProcessSourceOwnerWithHarness(harness);
  const result={
    ...base,
    schema:'IWXA_T2_C3_PROJECT_PROCESS_POST_BINDING_QUALIFICATION_RESULT_V1',
    postBindingSimulation:true,
    activationGateQualified:true,
    activationGateSha256:harness.gate.gateSha256,
    activationReceiptSha256:harness.gate.expectedActivationReceiptSha256,
    productionWriteActivation:false,
    qualificationHarnessPersistent:false,
  };
  return Object.freeze({
    ...result,
    qualificationSha256:createHash('sha256').update(stableJson(result)).digest('hex'),
  });
}
