// Exact released K036 + original Project/Work owner qualification witness.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canonicalStringify } from '../src/persistence/canonical-codec.mjs';
import { createWorkspaceMethodThroughSourceOwner } from '../src/modules/base/owners/project-process-method-materialization.mjs';
import { readWorkspaceMethodFromSourceOwner,readHistoricalWorkspaceMethod } from '../src/modules/base/owners/project-process-method-readback.mjs';
import { applyWorkspaceMethodRevision,inspectWorkspaceMethodRevision } from '../src/modules/base/owners/project-process-method-revision.mjs';
import { openK036C3QualificationOwner,captureK036C3CopyFixture,verifyK036C3CopyFixture } from './k036-c3-owner-qualification-adapter.mjs';
import { projectProcessSourceObjectId } from '../src/modules/base/owners/project-process-source-owner.mjs';
import { qualifyProjectProcessSameWorkspaceHistory } from '../src/modules/base/owners/project-process-history.mjs';
import { qualifyProjectProcessSourceOwnerWithHarness } from '../src/modules/base/owners/project-process-qualification.mjs';
import { readWorkspaceMethodStageInputBasis,readWorkspaceMethodInputOverview,previewWorkspaceMethodStageHandoff,inspectWorkspaceMethodMaterialEvidence,buildWorkspaceMethodPersonalTaskDraft,prepareWorkspaceMethodPersonalChain,buildWorkspaceMethodCorporateTaskReference,buildWorkspaceMethodCorporateTaskInputs } from '../src/modules/base/owners/project-process-method-stage-input.mjs';
import { createOriginalPersonalWorkflowTaskObserver,recoverOriginalPersonalWorkflowTaskSelection,recoverOriginalPersonalWorkflowTaskSelections,personalWorkflowTaskInspection } from '../src/t3/workspace-method-personal-draft.mjs';
import { compareWorkspaceMethodAlternatives } from '../src/modules/base/owners/project-process-method-comparison.mjs';
import { previewWorkspaceMethodAlternative,createWorkspaceMethodAlternativeThroughSourceOwner,readWorkspaceMethodAlternativeOrigin } from '../src/modules/base/owners/project-process-method-alternative.mjs';
import {runOriginalWorkspaceMethodAlternative,reopenOriginalSavedWorkspaceMethodAlternative} from '../src/t3/workspace-method-alternative-lifecycle.mjs';

const ws='qualification-c3-owner-source',copyWs='qualification-c3-owner-copy',projectId='research-project';
const time='2026-11-27T12:00:00.000000123Z',time2='2026-11-27T12:01:00.000000456Z',time3='2026-11-27T12:02:00.000000789Z';
const materialId='original-research-material';
function method(){
  return {templateId:'research-method',templateRevision:'1',projectId,name:'Research project',
    objective:'Compare an independent calculation with analytical research',domainApplicability:['generic'],
    materials:[{object_id:materialId,revision:1}],steps:[
      {id:'prepare',name:'Prepare',actor:'human',instruction:'Read the original material',dependsOn:[],materialIds:[materialId]},
      {id:'analyse',name:'Analyse',actor:'agent',instruction:'Analyse the original material',dependsOn:['prepare'],materialIds:[materialId]},
      {id:'compute',name:'Compute',actor:'program',instruction:'Calculate independently',dependsOn:['prepare'],materialIds:[materialId]},
      {id:'review',name:'Review',actor:'human',instruction:'Compare both results',dependsOn:['analyse','compute'],materialIds:[]},
    ]};
}
const edit=(draft,id,instruction)=>({...draft,steps:draft.steps.map(s=>s.id===id?{...s,instruction}:s)});
const order=rows=>rows.slice().sort((a,b)=>a.recordId.localeCompare(b.recordId));
const exact=value=>canonicalStringify(value);
export async function qualifyOriginalC3OwnerOnK036({client,openEmpty,anchorSchema,revisionSchema,schemaVersion,serviceId,check,same,expectReject}){
  const options={anchorSchema,revisionSchema,schemaVersion,serviceId};
  const open=(c,workspaceId,extra={})=>openK036C3QualificationOwner({client:c,workspaceId,...options,...extra});
  const material=async(c,workspaceId)=>[(await c.t1.getObject(workspaceId,materialId)).object];
  const exportAll=(c,workspaceId)=>c.t2.exportPackage({workspaces:[workspaceId],include_history:true,
    include_relations:true,include_assets:true,include_schemas:true});
  const importAll=async(c,bytes,plan)=>{
    const p=await c.t2.importPreview(bytes);
    const receipt=await c.t2.importCommit({preview_token:p.preview_token,package_digest:p.package_digest,plan});
    return {receipt,packageDigest:p.package_digest};
  };
  await client.t1.createWorkspace({workspace_id:ws,profile:'personal'});
  await client.t1.commitObjectGraph({workspace_id:ws,idempotency_key:'original-material',
    object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,
      data:{kind:'material',value:'source observation'}},event:{event_type:'qualification.original-material'}});
  let lose=true;
  const source=await open(client,ws,{afterCommit:async input=>{
    const row=input.object.data?.record;
    if(lose&&row?.revision===2&&row.payload?.workId===projectId+'.analyse'){
      lose=false;throw Object.assign(new Error('simulated lost response after original commit'),{code:'FIXTURE_LOST_ACK'});
    }
  }});
  const objects=await material(client,ws),draft=method();
  const recordIds={project:'original-owner-project@1',
    works:Object.fromEntries(draft.steps.map(s=>[projectId+'.'+s.id,'original-owner-'+s.id+'@1']))};
  const created=await createWorkspaceMethodThroughSourceOwner({owner:source.owner,workspaceId:ws,objects,draft,recordIds,knowledgeAt:time});
  same('original owner creates five exact records through K036',created.createdCount,5);
  same('original owner material references restored from K036',exact(created.method.draft),exact(draft));
  const base=created.method;
  const readStage=(owner,c,workspaceId,expected,stepId)=>readWorkspaceMethodStageInputBasis({owner,workspaceId,projectId,expected,stepId,
    readObject:(...args)=>c.t1.getObject(...args)});
  const initialCompute=await readStage(source.owner,client,ws,base,'compute');
  const firstEdit=edit(draft,'analyse','Revised original analysis');
  const request=(owner,basis,target,operationId,knowledgeAt,objects)=>({owner,workspaceId:ws,projectId,
    expected:basis,draft:target,objects,operationId,knowledgeAt});
  const second=await applyWorkspaceMethodRevision(request(source.owner,base,firstEdit,'fixture-first-edit',time2,objects));
  same('original owner observes actual lost graph acknowledgement',second.recoveredAckCount,1);
  same('original owner writes only dependent second revision',second.revisedCount,1);
  same('original owner keeps three independent heads',second.keptCount,3);
  const independentCompute=await readStage(source.owner,client,ws,base,'compute');
  same('original K036 selected independent stage retains input basis after unrelated Work edit',independentCompute.inputBasisDigest,initialCompute.inputBasisDigest);
  same('original K036 selected stage does not assert entire method current',independentCompute.completeMethodCurrentVerified,false);
  await expectReject('original K036 changed dependent Work cannot use older selected basis',()=>readStage(source.owner,client,ws,base,'review'),['METHOD_STAGE_SOURCE_CHANGED']);
  same('exact historical method read through released K036',exact((await readHistoricalWorkspaceMethod({
    owner:source.owner,workspaceId:ws,projectId,expected:base})).draft),exact(draft));
  same('ordinary original owner operations do not enumerate catalog',source.metrics.catalogReads,0);
  same('ordinary original owner operations do not enumerate journal',source.metrics.journalReads,0);
  const beforePartial=second.method,thirdDraft=edit(firstEdit,'compute','Revised independent calculation');
  const interrupted={...Object.fromEntries(['create','revise','release','load','sourceIdentityExists','history','historyThrough','audit']
    .map(name=>[name,source.owner[name].bind(source.owner)])),
    revise:async(kind,input)=>{
      if(kind==='work'&&input.workId===projectId+'.review'){
        throw Object.assign(new Error('interrupted before dependent write'),{code:'FIXTURE_INTERRUPTED'});
      }
      return source.owner.revise(kind,input);
    }};
  const partialArgs=request(interrupted,beforePartial,thirdDraft,'fixture-partial-edit',time3,objects);
  await expectReject('original owner interruption retains partial exact history',
    ()=>applyWorkspaceMethodRevision(partialArgs),['FIXTURE_INTERRUPTED']);
  const observed=await inspectWorkspaceMethodRevision({...partialArgs,owner:source.owner});
  same('original owner detects partial method before export',observed.state,'PARTIAL');
  same('one saved revision before export',observed.confirmedCount,1);
  same('one pending dependent before export',observed.pendingCount,1);
  const auditBefore=order(await source.owner.audit());
  same('canonical audit includes exact eight saved revisions',auditBefore.length,8);
  const recordsBefore=await Promise.all(auditBefore.map(a=>source.gateway.record(a.recordId)));
  const artifact=await exportAll(client,ws);
  const restoredClient=await openEmpty();
  await importAll(restoredClient,artifact.bytes,{mode:'full'});
  const restored=await open(restoredClient,ws);
  const restoredObjects=await material(restoredClient,ws);
  const restoredAudit=order(await restored.owner.audit());
  same('same-ID package restores exact canonical audit including knowledge times',exact(restoredAudit),exact(auditBefore));
  same('same-ID package restores exact original canonical record bytes',
    exact(await Promise.all(auditBefore.map(a=>restored.gateway.record(a.recordId)))),exact(recordsBefore));
  same('same-ID original owner retains exact partial method after import',
    (await inspectWorkspaceMethodRevision(request(restored.owner,beforePartial,thirdDraft,'fixture-partial-edit',time3,restoredObjects))).state,'PARTIAL');
  const resumed=await applyWorkspaceMethodRevision(request(restored.owner,beforePartial,thirdDraft,'fixture-partial-edit',time3,restoredObjects));
  same('original owner resumes partial operation after package restore',resumed.alreadyPresentCount,1);
  same('only missing dependent written after restore',resumed.revisedCount,1);
  same('restored method exact content after resume',exact(resumed.method.draft),exact(thirdDraft));
  const replay=await applyWorkspaceMethodRevision(request(restored.owner,beforePartial,thirdDraft,'fixture-partial-edit',time3,restoredObjects));
  same('complete restored attempt replay does not write new revisions',replay.alreadyPresentCount,2);
  same('complete restored attempt retains exact nine audit records',(await restored.owner.audit()).length,9);
  same('old historical read survives restore and resume',exact((await readHistoricalWorkspaceMethod({
    owner:restored.owner,workspaceId:ws,projectId,expected:base})).draft),exact(draft));

  // Current-method read cost must not grow when unrelated history grows.
  const liveRead=()=>readWorkspaceMethodFromSourceOwner({owner:restored.owner,workspaceId:ws,projectId});
  let count=restored.metrics.addressedReads;
  await liveRead();
  const beforeReads=restored.metrics.addressedReads-count;
  count=restored.metrics.addressedReads;
  const selectedCompute=await readStage(restored.owner,restoredClient,ws,resumed.method,'compute');
  const beforeStageReads=restored.metrics.addressedReads-count;
  count=restored.metrics.addressedReads;
  const overviewBefore=await readWorkspaceMethodInputOverview({owner:restored.owner,workspaceId:ws,projectId,expected:resumed.method,
    readObject:(...args)=>restoredClient.t1.getObject(...args)});
  const beforeOverviewReads=restored.metrics.addressedReads-count;
  same('original K036 complete method overview shares exact selected stage digest',
    overviewBefore.stages.find(s=>s.stepId==='compute').inputBasisDigest,selectedCompute.inputBasisDigest);
  same('original K036 complete method overview observes all four stages without execution',
    overviewBefore.counts,{total:4,inputReferencesVerified:4,materialReviewRequired:0,predecessorResultsRequired:3,rootInputsVerified:1});
  same('original K036 complete method overview bounded addressed read count',beforeOverviewReads,45);
  // Explicit material evidence on the released runtime, not a new persisted
  // object or a new Task. Put the fixture Asset only after the earlier copy
  // tests: legacy Asset copy isolation is separately known to be defective.
  const attachmentId='qualification-material-attachment',attachment=new Uint8Array([1,2,3,4,5]);
  await restoredClient.t1.putAsset({workspace_id:ws,object_id:materialId,asset_id:attachmentId,
    mime:'application/octet-stream',bytes:attachment,base_revision:0,event:{event_type:'qualification.material.attachment',
      idempotency_key:'qualification-material-attachment'}});
  const contentArgs={owner:restored.owner,workspaceId:ws,projectId,expected:resumed.method,stepId:'compute',
    readObject:(...a)=>restoredClient.t1.getObject(...a),listAssets:q=>restoredClient.t1.listAssets(q),getAsset:(...a)=>restoredClient.t1.getAsset(...a)};
  const materialEvidence=await inspectWorkspaceMethodMaterialEvidence(contentArgs);
  same('original K036 visible material and attachment bytes observed',materialEvidence.observation.counts.assets,1);
  same('original K036 attachment byte count is exact',materialEvidence.observation.counts.assetBytes,5);
  same('original K036 material evidence retains exact stage input digest',materialEvidence.stageInput.inputBasisDigest,selectedCompute.inputBasisDigest);
  same('original K036 repeated content evidence is stable',(await inspectWorkspaceMethodMaterialEvidence(contentArgs)).materialEvidenceDigest,materialEvidence.materialEvidenceDigest);
  check('original K036 material evidence remains non-authorizing',materialEvidence.executionAuthority===false&&materialEvidence.allAssetsProven===false);
  const rootContentArgs={...contentArgs,stepId:'prepare',includeMaterialEvidence:true};
  const combinedHandoff=await previewWorkspaceMethodStageHandoff(rootContentArgs);
  same('original K036 combined root handoff observes visible attached material',combinedHandoff.materialEvidence.observation.counts.assets,1);
  same('original K036 combined handoff digest binds its original content evidence',combinedHandoff.binding.materialEvidenceDigest,combinedHandoff.materialEvidence.materialEvidenceDigest);
  check('original K036 combined handoff is not a signed or created Task',!!combinedHandoff.candidateDigest&&!combinedHandoff.taskCreated&&!combinedHandoff.signedTaskIssued&&!combinedHandoff.dispatchAuthorized);
  same('original K036 repeat combined handoff is deterministic',(await previewWorkspaceMethodStageHandoff(rootContentArgs)).candidateDigest,combinedHandoff.candidateDigest);
  // Avoid exporting this new synthetic Asset into the old copy-isolation
  // witness: its independent copy behavior is already measured elsewhere.
  await restoredClient.t1.deleteAsset({workspace_id:ws,asset_id:attachmentId,base_revision:1,event:{event_type:'qualification.material.attachment.removed',idempotency_key:'qualification-material-attachment-remove'}});
  check('original K036 stage input reads only selected prerequisite closure',beforeStageReads<=27);
  check('current-method read does not repeat already observed physical revision lookup',beforeReads<=30);
  const catalogBefore=(await restoredClient.t1.listObjects({workspace_id:ws})).length;
  const unrelated={workspaceId:ws,projectId:'unrelated-project',name:'Unrelated project',domainApplicability:['generic']};
  await restored.owner.create('project',{...unrelated,recordId:'unrelated-1',knowledgeAt:time});
  for(let revision=2;revision<=64;revision++){
    await restored.owner.revise('project',{...unrelated,name:'Unrelated revision '+revision,
      recordId:'unrelated-'+revision,baseRevisionId:'unrelated-'+(revision-1),knowledgeAt:time2});
  }
  count=restored.metrics.addressedReads;
  await liveRead();
  const afterReads=restored.metrics.addressedReads-count;
  count=restored.metrics.addressedReads;
  const selectedComputeAfter=await readStage(restored.owner,restoredClient,ws,resumed.method,'compute');
  const afterStageReads=restored.metrics.addressedReads-count;
  same('selected Work addressed read count remains independent of 64 unrelated revisions',afterStageReads,beforeStageReads);
  same('unrelated historical records do not change selected Work exact inputs',selectedComputeAfter.inputBasisDigest,selectedCompute.inputBasisDigest);
  count=restored.metrics.addressedReads;
  const overviewAfter=await readWorkspaceMethodInputOverview({owner:restored.owner,workspaceId:ws,projectId,expected:resumed.method,
    readObject:(...args)=>restoredClient.t1.getObject(...args)});
  const afterOverviewReads=restored.metrics.addressedReads-count;
  same('original K036 complete method overview read count independent of 64 unrelated revisions',afterOverviewReads,beforeOverviewReads);
  same('original K036 complete method overview stable after unrelated history',exact(overviewAfter),exact(overviewBefore));
  const rootProposal=await previewWorkspaceMethodStageHandoff({owner:restored.owner,workspaceId:ws,projectId,expected:resumed.method,
    stepId:'prepare',readObject:(...args)=>restoredClient.t1.getObject(...args)});
  same('original K036 root Work handoff proposal is read-only',rootProposal.state,'INPUTS_PREPARED_OWNER_SELECTION_REQUIRED');
  check('original K036 root handoff has candidate digest without Task or dispatch authority',
    /^[a-f0-9]{64}$/.test(rootProposal.candidateDigest)&&!rootProposal.taskCreated&&!rootProposal.dispatchAuthorized);
  same('addressed current method read is independent of unrelated 64 revision history',afterReads,beforeReads);
  const catalogAfter=(await restoredClient.t1.listObjects({workspace_id:ws})).length;
  same('unfiltered owner catalog grows by anchor plus all 64 unrelated revisions',catalogAfter-catalogBefore,65);
  // The alternative has its own original Project/Work identities and exact
  // historical origin stored in the original first Project plan.
  const alternativeId='research-option-b';
  const alternativeRequest={owner:restored.owner,workspaceId:ws,projectId,targetProjectId:alternativeId,
    selected:base,objects:restoredObjects,operationId:'fixture-alternative',knowledgeAt:time3};
  const preview=await previewWorkspaceMethodAlternative(alternativeRequest);
  same('original K036 owner admits exact historical alternative',preview.state,'ALTERNATIVE_READY');
  const fork=await createWorkspaceMethodAlternativeThroughSourceOwner({...alternativeRequest,confirmationDigest:preview.confirmationDigest});
  same('original K036 owner creates independent five-record alternative',fork.createdCount,5);
  same('alternative stores exact historical origin in original Project',exact(fork.method.originalCreation.origin),exact(preview.origin));
  same('creating alternative leaves source method unchanged',exact((await liveRead()).draft),exact(thirdDraft));
  // Independent copy cannot be represented as an unchanged original owner
  // record. Refuse, rather than read from the source or report unused IDs.
  const compare=await compareWorkspaceMethodAlternatives({owner:restored.owner,workspaceId:ws,
    before:{...resumed.method,projectId},after:{...fork.method,projectId:alternativeId}});
  same('original K036 alternative comparison preserves exact source origin',compare.origin.projectRef,base.projectRef);
  same('original K036 alternative comparison detects independent branch changes',compare.changedStepIds,['analyse','compute']);
  const basis=await readWorkspaceMethodStageInputBasis({owner:restored.owner,workspaceId:ws,projectId,expected:resumed.method,
    stepId:'review',readObject:(...args)=>restoredClient.t1.getObject(...args)});
  same('original K036 Work input basis reads exact declared original material',basis.state,'INPUT_REFERENCES_VERIFIED');
  same('original K036 Work input basis requires actual predecessor Result owner',basis.predecessors.map(r=>r.state),
    ['ORIGINAL_RESULT_OWNER_REQUIRED','ORIGINAL_RESULT_OWNER_REQUIRED']);
  const capture=async(c,workspaceId)=>captureK036C3CopyFixture({client:c,workspaceId,...options});
  const bind=async(c,workspaceId,source,packageDigest)=>verifyK036C3CopyFixture({client:c,workspaceId,source,packageDigest,...options});
  const sourceEvidence=await capture(restoredClient,ws);
  const completeArtifact=await exportAll(restoredClient,ws);
  const copied=await importAll(restoredClient,completeArtifact.bytes,{mode:'new-workspace',target_workspace:copyWs,workspace_id_map:{[ws]:copyWs}});
  const target=await open(restoredClient,copyWs);
  await expectReject('same-ID adapter refuses copied origin in independent target',
    ()=>readWorkspaceMethodFromSourceOwner({owner:target.owner,workspaceId:copyWs,projectId}),['C3_FIXTURE_SCOPE_MISMATCH']);
  await expectReject('copied identity is not silently reported as unused',
    ()=>target.owner.sourceIdentityExists('project',copyWs,projectId),['C3_FIXTURE_SCOPE_MISMATCH']);
  same('source owner remains unchanged after independent copy',exact((await liveRead()).draft),exact(thirdDraft));
  const copyBinding=await bind(restoredClient,copyWs,sourceEvidence,copied.packageDigest);
  const local=await open(restoredClient,copyWs,{copyBinding});
  const localRead=()=>readWorkspaceMethodFromSourceOwner({owner:local.owner,workspaceId:copyWs,projectId});
  const copyMethod=await localRead();
  same('verified copy fixture opens complete method through original owner',exact(copyMethod.draft),exact(thirdDraft));
  same('copied Project has target-local logical identity',copyMethod.projectRef.objectId,
    projectProcessSourceObjectId('project',copyWs,projectId));
  same('copied Project retains exact original record identity',copyMethod.projectRef.recordId,resumed.method.projectRef.recordId);
  same('copied Work refs use target scope and original record IDs',
    copyMethod.workRefs.map(r=>r.recordId),resumed.method.workRefs.map(r=>r.recordId));
  const copyCompute=await readStage(local.owner,restoredClient,copyWs,copyMethod,'compute');
  same('copied selected stage reads original local material',copyCompute.state,'INPUT_REFERENCES_VERIFIED');
  same('copied stage input basis uses target-local Workspace',copyCompute.basis.workspaceId,copyWs);
  check('independent Workspace cannot inherit source input basis digest',copyCompute.inputBasisDigest!==selectedCompute.inputBasisDigest);
  const copyOrigin=await readWorkspaceMethodAlternativeOrigin({owner:local.owner,workspaceId:copyWs,projectId:alternativeId});
  same('copied alternative uses exact target-local origin scope',copyOrigin.origin.workspaceId,copyWs);
  same('copied alternative resolves exact original historical content',exact(copyOrigin.source.draft),exact(draft));
  same('copied alternative preserves exact historical origin record IDs',copyOrigin.source.projectRef.recordId,base.projectRef.recordId);
  await expectReject('bound copy cannot read original Workspace via target owner',
    ()=>local.owner.load('project',ws,projectId),['C3_FIXTURE_SCOPE_MISMATCH']);
  const localObjects=await material(restoredClient,copyWs);
  const targetDraft=edit(thirdDraft,'analyse','Independent target analysis');
  const targetEdit=await applyWorkspaceMethodRevision({owner:local.owner,workspaceId:copyWs,projectId,expected:copyMethod,
    draft:targetDraft,objects:localObjects,operationId:'target-independent-edit',knowledgeAt:'2026-11-27T12:03:00Z'});
  same('bound copy evolves independently through original selective owner',targetEdit.revisedCount,2);
  same('target-local copy current method matches independent edit',exact((await localRead()).draft),exact(targetDraft));
  same('source original method remains unchanged after target edit',exact((await liveRead()).draft),exact(thirdDraft));
  const inherited=await local.owner.history('work',copyWs,projectId+'.analyse');
  same('target history preserves inherited canonical record IDs and adds local revision',
    inherited.map(r=>r.recordId),[...(await restored.owner.history('work',ws,projectId+'.analyse')).map(r=>r.recordId),
      targetEdit.method.workRefs.find(r=>r.objectId.endsWith('.analyse')).recordId]);
  const localAudit=await local.owner.audit();
  check('target-local audit verifies original inherited source events and local changes',
    localAudit.every(r=>r.objectId.includes(':'+copyWs+':')));
  const secondEvidence=await capture(restoredClient,copyWs);
  check('original raw copied record fingerprints remain unchanged after local revisions',
    sourceEvidence.ids().every(id=>secondEvidence.fingerprint(id)===sourceEvidence.fingerprint(id)));
  const nextCopyWs='qualification-c3-owner-copy-of-copy';
  const targetArtifact=await exportAll(restoredClient,copyWs);
  const recopy=await importAll(restoredClient,targetArtifact.bytes,{mode:'new-workspace',target_workspace:nextCopyWs,
    workspace_id_map:{[copyWs]:nextCopyWs}});
  const nextBinding=await bind(restoredClient,nextCopyWs,secondEvidence,recopy.packageDigest);
  const next=await open(restoredClient,nextCopyWs,{copyBinding:nextBinding});
  const nextMethod=await readWorkspaceMethodFromSourceOwner({owner:next.owner,workspaceId:nextCopyWs,projectId});
  same('copy of edited copy opens mixed-origin history through original owner',exact(nextMethod.draft),exact(targetDraft));
  same('copy of copy preserves exact selected Work record IDs',nextMethod.workRefs.map(r=>r.recordId),targetEdit.method.workRefs.map(r=>r.recordId));
  const nextLineage=await readWorkspaceMethodAlternativeOrigin({owner:next.owner,workspaceId:nextCopyWs,projectId:alternativeId});
  same('copy of copy resolves local historical alternative origin',exact(nextLineage.source.draft),exact(draft));
  same('copy of copy leaves original source unchanged',exact((await liveRead()).draft),exact(thirdDraft));
  same('copy of copy leaves edited first target unchanged',exact((await localRead()).draft),exact(targetDraft));
  const reopenedClient=await openEmpty();
  await importAll(reopenedClient,completeArtifact.bytes,{mode:'full'});
  const reopened=await open(reopenedClient,ws);
  const lineage=await readWorkspaceMethodAlternativeOrigin({owner:reopened.owner,workspaceId:ws,projectId:alternativeId});
  same('same-ID Exchange preserves explicit original alternative lineage',lineage.state,'ORIGIN_VERIFIED');
  same('restored alternative resolves exact original historical source',exact(lineage.source.draft),exact(draft));
  // Prepare a real root Agent Work against the original restored K036
  // objects and text Asset. This is not an installed Agent write.
  const personalProjectId='personal-root-project',personalMaterial=(await reopenedClient.t1.getObject(ws,materialId)).object;
  const personal=await createWorkspaceMethodThroughSourceOwner({owner:reopened.owner,workspaceId:ws,objects:[personalMaterial],
    draft:{templateId:'personal-root',templateRevision:'1',projectId:personalProjectId,name:'Personal research',
      objective:'Analyse source',domainApplicability:['generic'],materials:[{object_id:materialId,revision:personalMaterial.revision}],
      steps:[{id:'analyse',name:'Analyse',actor:'agent',instruction:'Prepare analysis',dependsOn:[],materialIds:[materialId]},
        {id:'review',name:'Review',actor:'agent',instruction:'Review analysis',dependsOn:['analyse'],materialIds:[]},
        {id:'finish',name:'Finish',actor:'agent',instruction:'Write conclusion',dependsOn:['review'],materialIds:[]}]},
    recordIds:{project:'personal-root-project@1',works:{[personalProjectId+'.analyse']:'personal-root-analyse@1',
      [personalProjectId+'.review']:'personal-root-review@1',[personalProjectId+'.finish']:'personal-root-finish@1'}},knowledgeAt:time});
  const actualText='Original K036 text attachment\r\nЁмкость ячейки: 42 Ω\n';
  await reopenedClient.t1.putAsset({workspace_id:ws,object_id:materialId,asset_id:'personal-root-text',
    mime:'text/plain',bytes:new TextEncoder().encode(actualText),base_revision:0,event:{event_type:'qualification.personal-text',
      idempotency_key:'qualification-personal-text'}});
  const personalArgs={owner:reopened.owner,workspaceId:ws,projectId:personalProjectId,expected:personal.method,
    stepId:'analyse',subjectKind:'PERSONAL',includeMaterialEvidence:true,resultSelections:[],
    readObject:(...a)=>reopenedClient.t1.getObject(...a),listAssets:q=>reopenedClient.t1.listAssets(q),getAsset:(...a)=>reopenedClient.t1.getAsset(...a)};
  // Reference-only corporate qualification using the original K036 source fixture.
  // Actual signed issuer is qualified separately.
  const corporateArgs={...personalArgs,subjectKind:'CORP'};
  const corporatePreview=await previewWorkspaceMethodStageHandoff(corporateArgs);
  const corporateReference=await buildWorkspaceMethodCorporateTaskReference({...corporateArgs,
    expectedCandidateDigest:corporatePreview.candidateDigest});
  same('original K036 corporate reference binds exact canonical Project and Work',
    exact([corporateReference.workflowInput.projectRef,corporateReference.workflowInput.workRef]),
    exact([personal.method.projectRef,personal.method.workRefs.find(r=>r.recordId==='personal-root-analyse@1')]));
  check('original K036 corporate reference never discloses attachment bytes or authorizes execution',
    !JSON.stringify(corporateReference).includes('Original K036 text attachment')&&
    corporateReference.workflowInput.materialEvidenceDigest===corporatePreview.materialEvidence.materialEvidenceDigest&&
    corporateReference.signedTaskIssued===false&&corporateReference.executionAuthority===false&&corporateReference.exactInputBindingProven===false);
  const corporateInputs=await buildWorkspaceMethodCorporateTaskInputs({...corporateArgs,
    expectedCandidateDigest:corporatePreview.candidateDigest});
  same('original K036 corporate native inputs carry exact attachment bytes',corporateInputs.attachments[1].text,actualText);
  same('original K036 corporate native inputs carry actual Object data',
    exact(JSON.parse(corporateInputs.attachments[0].text).data),exact(personalMaterial.data));
  same('original K036 corporate native inputs carry same signed reference',exact(corporateInputs.workflowInput),exact(corporateReference.workflowInput));
  check('original K036 native input preparation does not authorize execution or claim complete visibility',
    corporateInputs.observedMaterialBytesVerified===true&&corporateInputs.allAssetsProven===false&&corporateInputs.executionAuthority===false);
  const personalPreview=await previewWorkspaceMethodStageHandoff(personalArgs);
  const personalPlan=await buildWorkspaceMethodPersonalTaskDraft({...personalArgs,expectedCandidateDigest:personalPreview.candidateDigest});
  same('original K036 root personal draft has exact text attachment',personalPlan.draft.attachments[1].text,actualText);
  same('original K036 root personal draft retains original object data',exact(JSON.parse(personalPlan.draft.attachments[0].text).data),exact(personalMaterial.data));
  same('original K036 root personal draft provenance binds observed material digest',
    JSON.parse(personalPlan.draft.attachments[2].text).handoff.materialEvidenceDigest,personalPreview.materialEvidence.materialEvidenceDigest);
  // W05.19: exact released K036 persisted source, real Asset bytes and
  // same-ID .iwxa restore. Accepted Task ports remain controlled fixtures;
  // separate Center qualification exercises the actual Agent.
  const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
  const runs=new Map(),taskReads=[];
  const acceptFixture=(plan,taskId,summary)=>{
    const suffix=taskId.slice(5);
    const value={task:{task_id:taskId,objective:plan.draft.text.trim()},result:{task_id:taskId,result_id:'RES-'+suffix,
      task_digest:hash(taskId),context_projection_digest:hash(taskId+'projection'),run_bundle_digest:hash(taskId+'bundle'),
      performed_external_actions:false,summary},
      snapshot:{task_id:taskId,snapshot_id:'CSN-'+suffix,snapshot_digest:hash(taskId+'snapshot'),
        projection_digest:hash(taskId+'projection'),bundle_digest:hash(taskId+'bundle'),retrieval_refs:[],
        source_items:plan.draft.attachments.map((a,i)=>({path:'attachments/'+String(i+1).padStart(2,'0')+'-'+a.name,
          origin:'interaction_attachment',sha256:hash(a.text),bytes:Buffer.byteLength(a.text,'utf8')}))},
      acceptedSource:{task_id:taskId,workspace_ref:'personal',contract_version:'PA.K01_ACCEPTED_RESULT_SOURCE/0.1.0',
        state:'accepted',kind:'result',source_ref:'agent-result:'+taskId,read_only:true,commercial_approval_claimed:false,
        result_id:'RES-'+suffix,review_id:'REV-'+suffix,accepted_artifact_digest:hash(taskId+summary),
        revision:'sha256:'+hash(summary),content:summary}};
    runs.set(taskId,{value,attachments:structuredClone(plan.draft.attachments)});
  };
  const observer=await createOriginalPersonalWorkflowTaskObserver({workspaceId:ws,
    composer:{currentBinding:async()=>({subjectKind:'PERSONAL',sourceWorkspaceId:ws,agentWorkspaceId:'personal',contextEpoch:'fixture'})},
    taskOwner:{readAcceptedRun:async taskId=>{taskReads.push(taskId);return structuredClone(runs.get(taskId)?.value);},
      taskDocumentSource:async(taskId,snapshotId,path,sha256)=>({task_id:taskId,snapshot_id:snapshotId,path,sha256,
        text:runs.get(taskId).attachments[Number(path.slice(12,14))-1].text})},guarded:fn=>fn()});
  const rootSummary='Accepted original analysis\r\nСохранённый результат\n';
  acceptFixture(personalPlan,'TASK-k036-root',rootSummary);
  let assetReads=0;
  const chain=(c,o,stepId,personalResultSelections,extra={})=>prepareWorkspaceMethodPersonalChain({...personalArgs,
    owner:o,stepId,personalResultSelections,readObject:(...a)=>c.t1.getObject(...a),
    listAssets:q=>c.t1.listAssets(q),getAsset:(...a)=>{assetReads++;return c.t1.getAsset(...a);},
    readVerifiedPersonalResult:observer.read,
    resolvePersonalResultSelections:selections=>recoverOriginalPersonalWorkflowTaskSelections({workspaceId:ws,
      projectId:personalProjectId,expected:personal.method,observer,selections}),...extra});
  const rootSelection=[{stepId:'analyse',taskId:'TASK-k036-root'}];
  const review=await chain(reopenedClient,reopened.owner,'review',rootSelection);
  same('original K036 dependent Work receives exact accepted fixture text',review.plan.draft.attachments.find(a=>a.name==='result-001.txt').text,rootSummary);
  same('original K036 dependent Work shares attachment reads',assetReads,2);
  const reviewSummary='Accepted review conclusion\n';
  acceptFixture(review.plan,'TASK-k036-review',reviewSummary);
  const direct=[{stepId:'review',taskId:'TASK-k036-review'}];
  const final=await chain(reopenedClient,reopened.owner,'finish',direct);
  same('original K036 direct choice recovers exact prior fixture identities',final.resolvedSelections,[...rootSelection,...direct]);
  same('original K036 final Work receives only direct result',final.plan.draft.attachments.filter(a=>a.name.startsWith('result-')).map(a=>a.text),[reviewSummary]);
  acceptFixture(final.plan,'TASK-k036-finish','Accepted final conclusion');
  // W05.39: exact K036/Exchange persistence and material bytes for a
  // dependent corporate chain. Recipient ledger remains an addressed test
  // port here; Center separately qualifies the original signed recipient.
  const corporateAccepted=new Map(),corporateReadIds=[];
  let corporateAssetReads=0;
  const acceptCorporateFixture=(reference,stepId,result)=>{
    const taskId='task:k036-'+stepId,acceptanceId=hash('accept-'+stepId),resultRevisionId=hash('result-'+stepId);
    corporateAccepted.set(acceptanceId,Object.freeze({
      state:'ORIGINAL_CORPORATE_ACCEPTED_WORKFLOW_RESULT',originalRecipientReadback:true,readOnly:true,
      acceptanceState:'ACCEPTED',currentness:'CURRENT_BOUNDED',exactInputBindingProven:false,executionAuthorized:false,workCompleted:false,
      organizationId:'org:k036-fixture',workspaceId:ws,executorId:'person:k036-fixture',acceptanceId,resultRevisionId,taskId,
      taskRevisionId:hash('task-rev-'+stepId),taskPackageSha256:hash('task-package-'+stepId),packageSha256:hash('result-package-'+stepId),
      workflowInput:reference.workflowInput,result,resultSha256:hash(result)
    }));
    return {stepId,acceptanceId,resultRevisionId};
  };
  const readCorporateAcceptedResult=async selection=>{
    corporateReadIds.push(selection.acceptanceId);
    return structuredClone(corporateAccepted.get(selection.acceptanceId));
  };
  const corporateChainArgs=(c,o,stepId,corporateResultSelections)=>({...corporateArgs,owner:o,stepId,corporateResultSelections,
    organizationId:'org:k036-fixture',readCorporateAcceptedResult,
    readObject:(...a)=>c.t1.getObject(...a),listAssets:q=>c.t1.listAssets(q),
    getAsset:(...a)=>{corporateAssetReads++;return c.t1.getAsset(...a);}});
  const acceptedRoot=acceptCorporateFixture(corporateReference,'analyse','Corporate analysis\r\nТочные результаты: 42 Ω');
  const cReviewArgs=corporateChainArgs(reopenedClient,reopened.owner,'review',[acceptedRoot]);
  const cReviewPreview=await previewWorkspaceMethodStageHandoff(cReviewArgs);
  const cReview=await buildWorkspaceMethodCorporateTaskInputs({...cReviewArgs,expectedCandidateDigest:cReviewPreview.candidateDigest});
  same('original K036 corporate dependent Work receives exact direct predecessor bytes',
    cReview.attachments.filter(a=>a.name.startsWith('result-')).map(a=>a.text),[corporateAccepted.get(acceptedRoot.acceptanceId).result]);
  const acceptedReview=acceptCorporateFixture(cReview,'review','Corporate review\r\nПроверено без преобразования');
  const cFinalArgs=corporateChainArgs(reopenedClient,reopened.owner,'finish',[acceptedRoot,acceptedReview]);
  const cFinalPreview=await previewWorkspaceMethodStageHandoff(cFinalArgs);
  const cFinal=await buildWorkspaceMethodCorporateTaskInputs({...cFinalArgs,expectedCandidateDigest:cFinalPreview.candidateDigest});
  same('original K036 final corporate Work receives only its direct accepted predecessor',
    cFinal.attachments.filter(a=>a.name.startsWith('result-')).map(a=>a.text),[corporateAccepted.get(acceptedReview.acceptanceId).result]);
  check('original K036 corporate dependent inputs remain a preparation only',cFinal.executionAuthority===false&&cFinal.workCompleted===false);
  const chainPackage=await exportAll(reopenedClient,ws),chainClient=await openEmpty();
  await importAll(chainClient,chainPackage.bytes,{mode:'full'});
  const chainOwner=await open(chainClient,ws);
  const restoredCorporateArgs={...corporateArgs,owner:chainOwner.owner,
    readObject:(...a)=>chainClient.t1.getObject(...a),listAssets:q=>chainClient.t1.listAssets(q),getAsset:(...a)=>chainClient.t1.getAsset(...a)};
  const restoredCorporate=await buildWorkspaceMethodCorporateTaskReference({...restoredCorporateArgs,
    expectedCandidateDigest:corporatePreview.candidateDigest});
  same('original K036 same-ID Exchange preserves exact corporate Task reference',
    exact(restoredCorporate),exact(corporateReference));
  const restoredCorporateInputs=await buildWorkspaceMethodCorporateTaskInputs({...restoredCorporateArgs,
    expectedCandidateDigest:corporatePreview.candidateDigest});
  same('original K036 same-ID Exchange preserves actual corporate native input bytes and reference',
    exact(restoredCorporateInputs),exact(corporateInputs));
  const cRestoredArgs=corporateChainArgs(chainClient,chainOwner.owner,'finish',[acceptedRoot,acceptedReview]);
  const beforeCorporateAssets=corporateAssetReads,beforeCorporateResults=corporateReadIds.length;
  const cRestored=await buildWorkspaceMethodCorporateTaskInputs({...cRestoredArgs,expectedCandidateDigest:cFinalPreview.candidateDigest});
  same('original K036 same-ID restore preserves all corporate chain native input bytes',exact(cRestored),exact(cFinal));
  same('original K036 restored corporate chain reads each shared Asset twice',corporateAssetReads-beforeCorporateAssets,2);
  same('original K036 restored corporate chain reads each accepted predecessor twice',corporateReadIds.length-beforeCorporateResults,4);
  const originalAcceptedRoot=corporateAccepted.get(acceptedRoot.acceptanceId);
  const changedRoot=originalAcceptedRoot.result+' changed';
  corporateAccepted.set(acceptedRoot.acceptanceId,{...originalAcceptedRoot,result:changedRoot,resultSha256:hash(changedRoot)});
  await expectReject('original K036 changed accepted ancestor invalidates signed descendant lineage',
    ()=>buildWorkspaceMethodCorporateTaskInputs({...cRestoredArgs,expectedCandidateDigest:cFinalPreview.candidateDigest}),
    ['METHOD_CORPORATE_CHAIN_SIGNED_REFERENCE_CHANGED']);
  corporateAccepted.set(acceptedRoot.acceptanceId,originalAcceptedRoot);
  const recovered=await recoverOriginalPersonalWorkflowTaskSelection({workspaceId:ws,projectId:personalProjectId,
    stepId:'finish',taskId:'TASK-k036-finish',expected:personal.method,observer});
  same('original K036 same-ID restore retains canonical Work identity',recovered.canonicalWorkRef.recordId,'personal-root-finish@1');
  const beforeAssetReads=assetReads,beforeTaskReads=taskReads.length;
  const restoredChain=await chain(chainClient,chainOwner.owner,'finish',recovered.personalResultSelections,
    {expectedCandidateDigest:recovered.candidateDigest,targetTaskId:'TASK-k036-finish'});
  same('original K036 same-ID restore preserves exact dependent draft',exact(restoredChain.plan.draft),exact(final.plan.draft));
  same('original K036 same-ID restore preserves candidate digest',restoredChain.plan.candidateDigest,final.plan.candidateDigest);
  same('original K036 restored accepted-chain verification uses two shared Asset reads',assetReads-beforeAssetReads,2);
  same('original K036 restored accepted-chain verifies each fixture Task twice',taskReads.length-beforeTaskReads,6);
  const accepted=personalWorkflowTaskInspection(restoredChain.plan,restoredChain.targetAccepted);
  check('original K036 accepted-chain witness never claims completion or authority',accepted.declaredDraftInputsVerified===true&&accepted.workCompleted===false&&accepted.resultReuseProven===false);
  await chainClient.t1.putAsset({workspace_id:ws,object_id:materialId,asset_id:'personal-root-text',
    mime:'text/plain',bytes:new TextEncoder().encode(actualText+'Changed actual bytes'),base_revision:1,
    event:{event_type:'qualification.personal-text.changed',idempotency_key:'qualification-personal-text-changed'}});
  same('original K036 Asset edit leaves selected material Object revision unchanged',
    (await chainClient.t1.getObject(ws,materialId)).object.revision,personalMaterial.revision);
  await expectReject('original K036 changed actual attachment invalidates accepted chain without changing Object revision',
    ()=>chain(chainClient,chainOwner.owner,'finish',direct),['T3_METHOD_PERSONAL_TASK_INPUT_CHANGED']);
  await expectReject('original K036 actual attachment edit invalidates previous corporate Task reference',
    ()=>buildWorkspaceMethodCorporateTaskReference({...restoredCorporateArgs,expectedCandidateDigest:corporatePreview.candidateDigest}),
    ['METHOD_CORPORATE_TASK_EVIDENCE_CHANGED']);
  await expectReject('original K036 changed actual attachment refuses old corporate native inputs',
    ()=>buildWorkspaceMethodCorporateTaskInputs({...restoredCorporateArgs,expectedCandidateDigest:corporatePreview.candidateDigest}),
    ['METHOD_CORPORATE_TASK_EVIDENCE_CHANGED']);
  await expectReject('original K036 changed actual Asset invalidates dependent corporate chain',
    ()=>buildWorkspaceMethodCorporateTaskInputs({...cRestoredArgs,expectedCandidateDigest:cFinalPreview.candidateDigest}),
    ['METHOD_CORPORATE_CHAIN_SIGNED_REFERENCE_CHANGED']);
  // Independent original archive restore: no transient prior source selection,
  // no UI receipt, no new alternative identity. The actual K036 Exchange
  // transfers the partial original creation and exact declared material Asset.
  const transferClient=await openEmpty();
  await transferClient.t1.createWorkspace({workspace_id:ws,profile:'personal'});
  await transferClient.t1.commitObjectGraph({workspace_id:ws,idempotency_key:'transfer-original-material',
    object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,
      data:{kind:'material',value:'original material for alternative recovery'}},event:{event_type:'qualification.original-material'}});
  const transferBytes=new TextEncoder().encode('Exact original material for cold variant restore\\r\\n');
  await transferClient.t1.putAsset({workspace_id:ws,object_id:materialId,asset_id:'transfer-original-attachment',
    mime:'text/plain',bytes:transferBytes,base_revision:0,event:{event_type:'qualification.transfer.material',idempotency_key:'transfer-material-asset'}});
  const transferOwner=await open(transferClient,ws),transferObjects=await material(transferClient,ws);
  const originalTransfer=await createWorkspaceMethodThroughSourceOwner({owner:transferOwner.owner,workspaceId:ws,objects:transferObjects,
    draft:method(),recordIds,knowledgeAt:time});
  const interruptedAlternative={...Object.fromEntries(['load','history','historyThrough','sourceIdentityExists']
    .map(name=>[name,transferOwner.owner[name].bind(transferOwner.owner)])),
    create:async(kind,input)=>{if(kind==='work')throw Error('fixture interruption before variant Work');return transferOwner.owner.create(kind,input);}};
  const attempt=await runOriginalWorkspaceMethodAlternative({owner:interruptedAlternative,workspaceId:ws,projectId,
    expected:originalTransfer.method,readObject:(...a)=>transferClient.t1.getObject(...a),confirm:async()=>true});
  same('original K036 variant interrupted after initial Project',attempt.state,'OUTCOME_UNKNOWN');
  const savedTargetId=attempt.targetProjectId;
  const initialTarget=await transferOwner.owner.load('project',ws,savedTargetId);
  check('original K036 partial target first Project is actually persisted',!!initialTarget?.baseRevisionId);
  const changedTransferDraft=edit(method(),'analyse','New source revision after interrupted variant');
  const changedTransfer=await applyWorkspaceMethodRevision({owner:transferOwner.owner,workspaceId:ws,projectId,expected:originalTransfer.method,
    draft:changedTransferDraft,objects:transferObjects,operationId:'transfer-source-revision',knowledgeAt:time2});
  const transferAudit=order(await transferOwner.owner.audit()),transferPackage=await exportAll(transferClient,ws);
  const coldTransferClient=await openEmpty();await importAll(coldTransferClient,transferPackage.bytes,{mode:'full'});
  const coldTransferOwner=await open(coldTransferClient,ws);
  same('original K036 full same-ID archive restores partial variant audit exactly',exact(order(await coldTransferOwner.owner.audit())),exact(transferAudit));
  const asset=await coldTransferClient.t1.getAsset(ws,'transfer-original-attachment');
  same('original K036 same-ID archive restores exact original material Asset',Array.from(asset.bytes),Array.from(transferBytes));
  const recoveryConfirmations=[];
  const coldSelection={owner:coldTransferOwner.owner,workspaceId:ws,projectId,targetProjectId:savedTargetId,
    readObject:(...a)=>coldTransferClient.t1.getObject(...a),confirm:async preview=>{recoveryConfirmations.push(preview);return true;}};
  const coldRecovered=await reopenOriginalSavedWorkspaceMethodAlternative(coldSelection);
  same('original K036 same-ID cold reopen resumes original saved alternative',coldRecovered.state,'RECOVERED');
  same('original K036 restored alternative retains exact target Project record',coldRecovered.selection.projectRef.recordId,initialTarget.baseRevisionId);
  same('original K036 restored alternative uses original historical source selection',recoveryConfirmations[0].sourceSelection.projectRef,originalTransfer.method.projectRef);
  same('original K036 cold recovery writes only the four missing Works',(await coldTransferOwner.owner.audit()).length,transferAudit.length+4);
  same('original K036 cold recovery leaves revised source untouched',exact((await readWorkspaceMethodFromSourceOwner({owner:coldTransferOwner.owner,workspaceId:ws,projectId})).draft),exact(changedTransfer.method.draft));
  const coldAgain=await reopenOriginalSavedWorkspaceMethodAlternative(coldSelection);
  same('original K036 repeated cold target reopen is read-only',coldAgain.state,'OPENED');
  same('original K036 repeated cold target reopen preserves selected refs',exact(coldAgain.selection),exact(coldRecovered.selection));
  same('original K036 repeated cold target reopen does not reconfirm',recoveryConfirmations.length,1);
  same('original K036 repeated cold target reopen does not duplicate records',(await coldTransferOwner.owner.audit()).length,transferAudit.length+4);
  same('fixture owner and Exchange use only original database',(await indexedDB.databases()).map(d=>d.name),['iwxa-local']);
  return {status:'PASS_ORIGINAL_OWNER_FIXTURE_ONLY',recordCount:9,restoredPartial:true,copyBinding:'EXPLICIT_EPHEMERAL_FIXTURE_PASS_PRODUCTION_BLOCKED',
    currentMethodAddressedReads:{before:beforeReads,after:afterReads},unfilteredCatalog:{before:catalogBefore,after:catalogAfter},
    additionalHistoryRevisions:64,alternativeLineageRestored:true,
    savedAlternativeColdRestore:{sameIdArchive:true,exactAsset:true,originalHistoricalBasis:true,missingWorksResumed:4,reopenReadOnly:true,productionAdapterApproved:false},
    copiedMethodLocalProjection:true,copyOfCopyLocalProjection:true,durableCopyProvenance:false,
    stageInputBasisVerified:true,selectedStageAddressedReads:{before:beforeStageReads,after:afterStageReads},
    completeOverviewAddressedReads:{before:beforeOverviewReads,after:afterOverviewReads},rootHandoffPreview:true,
    corporateReferenceOriginalK036:{sameIdRestore:true,changedAssetRejected:true,actualSignedIssuerQualifiedSeparately:true,
      nativeTextInputsSameIdRestore:true,actualTextAndObjectBytesVerified:true,executionAuthorized:false},
    corporateChainOriginalK036:{sameIdRestore:true,sharedAssetReads:2,acceptedPredecessorsReadTwice:true,changedAncestorRejected:true,changedAssetRejected:true,acceptedResultOwner:'CONTROLLED_FIXTURE_ONLY',executionAuthorized:false},
    personalChainOriginalK036:{sameIdRestore:true,directSelection:true,sharedAssetReads:2,changedAssetRejected:true,
      acceptedTaskOwner:'CONTROLLED_FIXTURE_ONLY',workCompleted:false},physicalBrowser:false,productionAdapterApproved:false};
}

// Execute the original owner qualification against the exact candidate
// Runtime; use the old released-runtime witness only for its historical
// feasibility/copy evidence. No production activation or synthetic Store.
export async function qualifyOriginalC3OwnerOnProtectedK036({client,reconnect,anchorSchema,revisionSchema,schemaVersion,serviceId,check,same,expectReject}){
  const options={historyMode:'protected',anchorSchema,revisionSchema,schemaVersion,serviceId};
  const open=(c,workspaceId,extra={})=>openK036C3QualificationOwner({client:c,workspaceId,...options,...extra});
  const familyWs='ws-c3-qualification',methodWs='ws-c3-method-qualification';
  await client.t1.createWorkspace({workspace_id:familyWs,profile:'personal'});
  await client.t1.createWorkspace({workspace_id:methodWs,profile:'personal'});
  const family=await open(client,familyWs),methodFixture=await open(client,methodWs);
  const result=await qualifyProjectProcessSourceOwnerWithHarness(family.harness,methodFixture.owner);
  same('protected original C3 all eight source family lifecycle',result.status,'PASS');
  same('protected original C3 exact historical readback',result.exactHistoricalReadback,true);
  same('protected original C3 eight families and 24 revisions',[result.objectCount,result.recordCount,result.auditCount],[8,24,24]);
  same('protected original C3 one current physical object per family',(await client.t1.listObjects({workspace_id:familyWs})).length,8);
  same('protected original C3 method interrupted creation and revision recovered',result.methodQualification.status,'PASS');
  same('protected original C3 method records and current physical objects',[result.methodQualification.recordCount,(await client.t1.listObjects({workspace_id:methodWs})).length],[8,5]);
  check('protected original C3 remains qualification-only',!result.productionWriteActivation&&!result.qualificationHarnessPersistent);

  // Actual material and method, with cold owner recreation on the same
  // original Runtime database. The normal route uses only addressed reads.
  const scope='qualification-c3-protected-workspace';
  await client.t1.createWorkspace({workspace_id:scope,profile:'personal'});
  await client.t1.commitObjectGraph({workspace_id:scope,idempotency_key:'protected-material',
    object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,
      data:{kind:'material',value:'source observation'}},event:{event_type:'qualification.original-material'}});
  const objects=[(await client.t1.getObject(scope,materialId)).object],draft=method();
  const original=await open(client,scope);
  const recordIds={project:'protected-original-project@1',
    works:Object.fromEntries(draft.steps.map(s=>[projectId+'.'+s.id,'protected-original-'+s.id+'@1']))};
  const made=await createWorkspaceMethodThroughSourceOwner({owner:original.owner,workspaceId:scope,objects,draft,recordIds,knowledgeAt:time});
  same('protected real original material method saved',made.createdCount,5);
  const target=edit(draft,'analyse','Revised original analysis');
  const args={workspaceId:scope,projectId,expected:made.method,draft:target,objects,operationId:'protected-selective-edit',knowledgeAt:time2};
  let lost=false;
  const writer=await open(client,scope,{afterCommit:async input=>{
    if(!lost&&input.object.data.record.payload?.workId===projectId+'.analyse'){
      lost=true;throw Object.assign(new Error('qualification lost acknowledgement'),{code:'FIXTURE_LOST_ACK'});
    }
  }});
  const revised=await applyWorkspaceMethodRevision({...args,owner:writer.owner});
  same('protected actual committed revision lost acknowledgement recovery',[lost,revised.recoveredAckCount],[true,1]);
  same('protected original independent Work not unnecessarily revised',revised.keptCount,3);
  same('protected original normal method no catalog and journal enumeration',[original.metrics.catalogReads,writer.metrics.catalogReads,original.metrics.journalReads,writer.metrics.journalReads],[0,0,0,0]);
  const coldClient=await reconnect();
  const cold=await open(coldClient,scope);
  const current=()=>readWorkspaceMethodFromSourceOwner({owner:cold.owner,workspaceId:scope,projectId});
  let start=cold.metrics.addressedReads;
  same('protected original method survives Runtime reconnect',exact((await current()).draft),exact(target));
  const beforeReads=cold.metrics.addressedReads-start;
  same('protected historical original method survives reconnect',exact((await readHistoricalWorkspaceMethod({
    owner:cold.owner,workspaceId:scope,projectId,expected:made.method})).draft),exact(draft));
  const catalogBefore=(await coldClient.t1.listObjects({workspace_id:scope})).length;
  const other={workspaceId:scope,projectId:'unrelated-project',name:'Unrelated project',domainApplicability:['generic']};
  await cold.owner.create('project',{...other,recordId:'protected-unrelated-1',knowledgeAt:time});
  for(let n=2;n<=64;n++)await cold.owner.revise('project',{...other,name:'Unrelated revision '+n,
    recordId:'protected-unrelated-'+n,baseRevisionId:'protected-unrelated-'+(n-1),knowledgeAt:time2});
  start=cold.metrics.addressedReads;
  same('protected real method unchanged after 64 unrelated revisions',exact((await current()).draft),exact(target));
  const afterReads=cold.metrics.addressedReads-start;
  same('protected original current read cost independent of unrelated history',afterReads,beforeReads);
  const catalogAfter=(await coldClient.t1.listObjects({workspace_id:scope})).length;
  same('protected 64 revisions add one physical current catalog object',catalogAfter-catalogBefore,1);
  same('protected normal current reads and writes use no catalog or journal scans',[cold.metrics.catalogReads,cold.metrics.journalReads],[0,0]);
  const history=await cold.owner.historyThrough('project',scope,'unrelated-project','protected-unrelated-64',64);
  same('protected complete addressed 64-revision history',history.map(r=>r.revision),Array.from({length:64},(_,i)=>i+1));
  const fullAudit=await cold.owner.audit();
  same('protected explicit original audit covers all saved exact revisions',fullAudit.length,71);
  same('protected original owner has one original database',(await indexedDB.databases()).map(d=>d.name),['iwxa-local']);
  return {status:'PASS_PROTECTED_ORIGINAL_OWNER_FIXTURE_ONLY',sourceFamilies:8,familyRecords:24,methodRecords:8,
    protectedCurrentObjects:{families:8,method:5},additionalHistoryRevisions:64,
    currentMethodAddressedReads:{before:beforeReads,after:afterReads},unfilteredCatalog:{before:catalogBefore,after:catalogAfter},
    fullAudit:fullAudit.length,originalRuntimeReconnect:true,physicalBrowser:false,exchangeQualified:false,productionAdapterApproved:false};
}

// W07.1: observe original Exchange behavior with the qualified protected
// history candidate. The boundary report is evidence, NOT acceptance of
// incomplete, unauthorized or copied archives. All fixtures are synthetic.
export async function observeProtectedOriginalC3Exchange({client,limitedExporter,ordinaryExporter,openEmpty,
    anchorSchema,revisionSchema,schemaVersion,serviceId,containsArchiveText,check,same,expectReject,requireClosure=false,requireCopy=false,producerSchemas,reconnect,writeIncompleteFixture,readIncompleteFixture,onObservations}){
  const scope='qualification-c3-protected-exchange',copyScope=scope+'-copy';
  const options={historyMode:'protected',anchorSchema,revisionSchema,schemaVersion,serviceId,producerSchemas};
  const open=(c,workspaceId,extra={})=>openK036C3QualificationOwner({client:c,workspaceId,...options,...extra});
  const pack={workspaces:[scope],include_history:true,include_relations:true,include_assets:true,include_schemas:true};
  const observations={};
  const marker='qualification-protected-history-exclusive-original-name';
  const observe=async action=>{
    try{return {status:'RETURNED',value:await action()};}
    catch(error){
      const messages=[error?.details?.reason,error?.message,error?.cause?.message,error?.details?.message].filter(v=>typeof v==='string');
      const reason=messages.flatMap(m=>m.match(/\b(?:protected_exchange_[a-z_]+|protected_revision_[a-z_]+|IMPORT_[A-Z_]+)\b/g)??[])[0];
      return {status:'REJECTED',code:typeof error?.code==='string'?error.code:null,reason:reason??null};
    }
  };
  const summarize=({status,code,reason})=>({status,...(code?{code}:{}),...(reason?{reason}:{})});
  let importStage=null;
  const importArchive=async(c,archive,plan={mode:'full'})=>{
    importStage='preview';
    const preview=await c.t2.importPreview(archive.bytes);
    importStage='commit';
    const receipt=await c.t2.importCommit({preview_token:preview.preview_token,package_digest:preview.package_digest,plan});
    importStage='committed';
    return receipt;
  };
  await client.t1.createWorkspace({workspace_id:scope,profile:'personal'});
  await client.t1.commitObjectGraph({workspace_id:scope,idempotency_key:'exchange-original-material',
    object:{object_id:materialId,schema_id:anchorSchema,schema_version:schemaVersion,base_revision:0,
      data:{kind:'material',value:'source observation'}},event:{event_type:'qualification.original-material'}});
  const materialBytes=new Uint8Array([1,3,5,7,9,0,255]);
  await client.t1.putAsset({workspace_id:scope,object_id:materialId,asset_id:'exchange-original-attachment',
    mime:'application/octet-stream',bytes:materialBytes,base_revision:0,event:{event_type:'qualification.material.attachment',
      idempotency_key:'exchange-material-attachment'}});
  const objects=[(await client.t1.getObject(scope,materialId)).object],draft=method();
  const original=await open(client,scope);
  const recordIds={project:'exchange-original-project@1',
    works:Object.fromEntries(draft.steps.map(s=>[projectId+'.'+s.id,'exchange-original-'+s.id+'@1']))};
  const made=await createWorkspaceMethodThroughSourceOwner({owner:original.owner,workspaceId:scope,objects,draft,recordIds,knowledgeAt:time});
  same('exchange fixture creates actual original five-record method',made.createdCount,5);
  const target=edit(draft,'analyse','Revised original analysis');
  const args={workspaceId:scope,projectId,expected:made.method,draft:target,objects,operationId:'exchange-partial-edit',knowledgeAt:time2};
  const interrupted={...Object.fromEntries(['create','revise','release','load','sourceIdentityExists','history','historyThrough','audit']
    .map(name=>[name,original.owner[name].bind(original.owner)])),revise:async(kind,input)=>{
      if(kind==='work'&&input.workId===projectId+'.review')
        throw Object.assign(Error('fixture interruption before dependent Work'),{code:'FIXTURE_INTERRUPTED'});
      return original.owner.revise(kind,input);
    }};
  await expectReject('exchange fixture partial original revision',()=>applyWorkspaceMethodRevision({...args,owner:interrupted}),['FIXTURE_INTERRUPTED']);
  same('exchange fixture partial method before export',(await inspectWorkspaceMethodRevision({...args,owner:original.owner})).state,'PARTIAL');
  // A separate original source object contains the marker ONLY in its past
  // revision (not in any immutable Project methodology creation plan).
  const other={workspaceId:scope,projectId:'history-exclusive',name:marker,domainApplicability:['generic']};
  await original.owner.create('project',{...other,recordId:'exchange-exclusive-1',knowledgeAt:time});
  await original.owner.revise('project',{...other,name:'Current source name',recordId:'exchange-exclusive-2',
    baseRevisionId:'exchange-exclusive-1',knowledgeAt:time2});
  const audit=order(await original.owner.audit());
  const records=await Promise.all(audit.map(r=>original.gateway.record(r.recordId)));
  same('exchange fixture complete source history count',audit.length,8);
  check('historical marker absent from visible current catalog',
    !JSON.stringify(await client.t1.listObjects({workspace_id:scope})).includes(marker));
  check('historical marker absent from generic original journal',
    !JSON.stringify(await client.t1.listEventsSince(scope,'')).includes(marker));
  const full=await client.t2.exportPackage(pack);
  check('authorized full original Exchange includes past snapshot',containsArchiveText(full,marker));
  observations.fullArchive={objects:full.manifest.counts.objects,events:full.manifest.counts.events,assets:full.manifest.counts.assets};
  for(const [key,who] of [['schemaRestricted',limitedExporter],['noHistoryGrant',ordinaryExporter]]){
    const r=await observe(()=>who.t2.exportPackage(pack));
    observations[key]={...summarize(r),historySnapshotVisible:r.status==='RETURNED'&&containsArchiveText(r.value,marker)};
  }
  const incomplete=await observe(()=>client.t2.exportPackage({...pack,include_history:false}));
  observations.noHistoryExport={...summarize(incomplete),objects:incomplete.value?.manifest.counts.objects??null};
  if(writeIncompleteFixture){
    check('legacy incomplete original archive exists',incomplete.status==='RETURNED');
    writeIncompleteFixture(incomplete.value.bytes);
    return {status:'LEGACY_INCOMPLETE_FIXTURE_WRITTEN',productionAdapterApproved:false};
  }
  // Independently restore the full package through original secure preview
  // and commit, and compare original record identities and material bytes.
  let completedSource=null;
  const fresh=await openEmpty();
  const restored=await observe(async()=>{
    await importArchive(fresh,full);
    const owner=await open(fresh,scope);
    const restoredAudit=order(await owner.owner.audit());
    same('full restored canonical audit equals source audit',exact(restoredAudit),exact(audit));
    same('full restored exact original records',exact(await Promise.all(audit.map(r=>owner.gateway.record(r.recordId)))),exact(records));
    same('full restored actual material bytes',Array.from((await fresh.t1.getAsset(scope,'exchange-original-attachment')).bytes),Array.from(materialBytes));
    same('full restored compact current catalog',(await fresh.t1.listObjects({workspace_id:scope})).length,7);
    same('full restored original Exchange semantic digest',(await fresh.t2.exportPackage(pack)).manifest.semantic_digest,full.manifest.semantic_digest);
    const restoredObjects=[(await fresh.t1.getObject(scope,materialId)).object],resumeArgs={...args,owner:owner.owner,objects:restoredObjects};
    const partial=await inspectWorkspaceMethodRevision(resumeArgs);
    same('restored method retains partial operation',[partial.state,partial.confirmedCount,partial.pendingCount],['PARTIAL',1,1]);
    const done=await applyWorkspaceMethodRevision(resumeArgs);
    same('restored method resumes missing original Work only',[done.alreadyPresentCount,done.revisedCount],[1,1]);
    same('restored current methodology equals target',exact((await readWorkspaceMethodFromSourceOwner({owner:owner.owner,workspaceId:scope,projectId})).draft),exact(target));
    same('restored first methodology unchanged',exact((await readHistoricalWorkspaceMethod({owner:owner.owner,workspaceId:scope,projectId,expected:made.method})).draft),exact(draft));
    const replay=await applyWorkspaceMethodRevision(resumeArgs);
    same('restored completed operation is idempotent',[replay.alreadyPresentCount,replay.revisedCount],[2,0]);
    same('restored audit has only one additional revision',(await owner.owner.audit()).length,audit.length+1);
    if(requireCopy){
      const alternativeId='exchange-independent-option';
      const request={owner:owner.owner,workspaceId:scope,projectId,targetProjectId:alternativeId,
        selected:made.method,objects:restoredObjects,operationId:'exchange-independent-alternative',knowledgeAt:time3};
      const preview=await previewWorkspaceMethodAlternative(request);
      same('source alternative ready',preview.state,'ALTERNATIVE_READY');
      const alternative=await createWorkspaceMethodAlternativeThroughSourceOwner({...request,confirmationDigest:preview.confirmationDigest});
      same('source alternative original owner records',alternative.createdCount,5);
      const sourceRows=order(await owner.owner.audit());
      const snapshots=await Promise.all(sourceRows.map(row=>fresh.t1.getObjectRevision(scope,row.recordId)));
      const sourceArchive=await fresh.t2.exportPackage(pack);
      const sourceCurrent=await readWorkspaceMethodFromSourceOwner({owner:owner.owner,workspaceId:scope,projectId});
      const copied=await observe(async()=>{
        const copyPlan={mode:'new-workspace',target_workspace:copyScope,workspace_id_map:{[scope]:copyScope}};
        await importArchive(fresh,sourceArchive,copyPlan);
        const active=await reconnect(),local=await open(active,copyScope);
        const localAudit=order(await local.owner.audit());
        same('copied audit retains original revision count',localAudit.length,sourceRows.length);
        same('all inherited record identities preserved',localAudit.map(r=>r.recordId),sourceRows.map(r=>r.recordId));
        for(const snapshot of snapshots){
          const row=await active.t1.getObjectRevision(copyScope,snapshot.record.recordId);
          if(!row||row.origin?.workspace_id!==scope||row.record.refs.workspaceId!==copyScope)
            throw Object.assign(Error('copy source and target scope mismatch'),{code:'COPY_ORIGIN_SCOPE_MISMATCH'});
          if(!isDeepStrictEqual(row.origin.transfers,[{source_workspace_id:scope,target_workspace_id:copyScope,package_digest:sourceArchive.package_digest}]))
            throw Object.assign(Error('copy transfer binding mismatch'),{code:'COPY_ORIGIN_TRANSFER_MISMATCH'});
          if(!isDeepStrictEqual(row.origin.record,snapshot.record))
            throw Object.assign(Error('copy original snapshot mismatch'),{code:'COPY_ORIGIN_RECORD_MISMATCH'});
        }
        check('all inherited snapshots and package-bound transfer provenance verified',true);
        const localCurrent=await readWorkspaceMethodFromSourceOwner({owner:local.owner,workspaceId:copyScope,projectId});
        same('copied current method content',exact(localCurrent.draft),exact(target));
        same('copied selected Work identities',localCurrent.workRefs.map(r=>r.recordId),sourceCurrent.workRefs.map(r=>r.recordId));
        const firstOrigin=await readWorkspaceMethodAlternativeOrigin({owner:local.owner,workspaceId:copyScope,projectId:alternativeId});
        same('copied alternative exact historical origin',[firstOrigin.state,firstOrigin.origin.workspaceId,exact(firstOrigin.source.draft)],['ORIGIN_VERIFIED',copyScope,exact(draft)]);
        same('copied actual attachment bytes',Array.from((await active.t1.getAsset(copyScope,'exchange-original-attachment')).bytes),Array.from(materialBytes));
        const localObjects=[(await active.t1.getObject(copyScope,materialId)).object];
        const localDraft=edit(target,'compute','Independent copied calculation');
        const localRequest={owner:local.owner,workspaceId:copyScope,projectId,expected:localCurrent,draft:localDraft,
          objects:localObjects,operationId:'exchange-copy-edit',knowledgeAt:'2026-11-27T12:04:00.000000001Z'};
        const localEdit=await applyWorkspaceMethodRevision(localRequest);
        same('independent copy editable',exact(localEdit.method.draft),exact(localDraft));
        same('copy edit retains original source',[exact((await readWorkspaceMethodFromSourceOwner({owner:(await open(active,scope)).owner,workspaceId:scope,projectId})).draft),(await (await open(active,scope)).owner.audit()).length],[exact(target),sourceRows.length]);
        const editedRows=order(await local.owner.audit());
        const replay=await applyWorkspaceMethodRevision(localRequest);
        same('copy edit replay writes no extra records',[replay.revisedCount,(await local.owner.audit()).length],[0,editedRows.length]);
        const duplicate=await observe(()=>importArchive(active,sourceArchive,copyPlan));
        same('duplicate copy cannot overwrite edited copy',duplicate.status,'REJECTED');
        same('duplicate copy preserves local revision set',exact(order(await local.owner.audit())),exact(editedRows));
        const localSnapshot=await active.t1.getObjectRevision(copyScope,localEdit.method.workRefs.find(r=>r.recordId!==localCurrent.workRefs.find(q=>q.objectId===r.objectId)?.recordId).recordId);
        check('new independent revision has local origin without inherited provenance',localSnapshot.record.refs.workspaceId===copyScope&&!localSnapshot.origin);
        const localArchive=await active.t2.exportPackage({...pack,workspaces:[copyScope]});
        completedSource={localArchive,localDraft,editedRows,sourceArchive,sourceRows,snapshots,alternativeId,localSnapshot};
        return {exactInheritedRecords:sourceRows.length,localRecords:editedRows.length,originalUnchanged:true,duplicateRefused:true,attachment:true,alternativeOrigin:true};
      });
      observations.completeIndependentCopy={...summarize(copied),...copied.value};
    }
    return {exactHistory:true,materialBytes:true,resumed:true,idempotent:true};
  });
  observations.sameIdRestore={...summarize(restored),stage:importStage,...restored.value};
  if(incomplete.status==='RETURNED'){
    const empty=await openEmpty();
    const r=await observe(()=>importArchive(empty,incomplete.value));
    const head=await empty.t1.getWorkspace(scope);
    observations.noHistoryImport={...summarize(r),workspaceCreated:!!head,
      historicalReadAvailable:!!head&&!!await empty.t1.getObjectRevision(scope,'exchange-exclusive-1').catch(()=>null)};
  }else observations.noHistoryImport={status:'NOT_APPLICABLE'};
  if(readIncompleteFixture){
    const empty=await openEmpty();
    const legacy={bytes:readIncompleteFixture()};
    const r=await observe(()=>importArchive(empty,legacy));
    const head=await empty.t1.getWorkspace(scope);
    observations.legacyIncompleteImport={...summarize(r),workspaceCreated:!!head};
  }
  const incompletePlanTarget=await openEmpty();
  const incompletePlan=await observe(()=>importArchive(incompletePlanTarget,full,{mode:'full',include_history:false}));
  observations.incompletePlan={...summarize(incompletePlan),workspaceCreated:!!await incompletePlanTarget.t1.getWorkspace(scope)};
  const independent=await openEmpty();
  const copied=await observe(()=>importArchive(independent,full,{mode:'new-workspace',target_workspace:copyScope,workspace_id_map:{[scope]:copyScope}}));
  const copiedWorkspace=await independent.t1.getWorkspace(copyScope);
  const copyRead=copiedWorkspace?await observe(()=>independent.t1.getObjectRevision(copyScope,'exchange-exclusive-1')):null;
  observations.independentCopy={...summarize(copied),workspaceCreated:!!copiedWorkspace,
    historyReadable:copyRead?.status==='RETURNED'&&!!copyRead.value,historyReadStatus:copyRead?.status??null};
  if(requireCopy&&completedSource){
    const c=completedSource,localArchive=c.localArchive;
    const cold=await openEmpty();
    const restoredCopy=await observe(async()=>{
      await importArchive(cold,localArchive);
      const active=await reconnect(),local=await open(active,copyScope);
      check('same-ID copy restoration does not require original Workspace',!await active.t1.getWorkspace(scope));
      same('cold copied method content',exact((await readWorkspaceMethodFromSourceOwner({owner:local.owner,workspaceId:copyScope,projectId})).draft),exact(c.localDraft));
      same('cold copied original audit',exact(order(await local.owner.audit())),exact(c.editedRows));
      const first=await active.t1.getObjectRevision(copyScope,c.snapshots[0].record.recordId);
      same('cold original snapshot provenance preserved',first.origin.record,c.snapshots[0].record);
      same('cold copied archive semantic digest',(await active.t2.exportPackage({...pack,workspaces:[copyScope]})).manifest.semantic_digest,localArchive.manifest.semantic_digest);
      return {originalAbsent:true,exactHistory:true};
    });
    observations.restoredCopy={...summarize(restoredCopy),...restoredCopy.value};
    const nextScope=copyScope+'-next',next=await openEmpty();
    const nextCopy=await observe(async()=>{
      await importArchive(next,localArchive,{mode:'new-workspace',target_workspace:nextScope,workspace_id_map:{[copyScope]:nextScope}});
      const active=await reconnect(),local=await open(active,nextScope);
      check('copy of copy needs neither previous Workspace',!await active.t1.getWorkspace(scope)&&!await active.t1.getWorkspace(copyScope));
      const methodRead=await readWorkspaceMethodFromSourceOwner({owner:local.owner,workspaceId:nextScope,projectId});
      same('copy of copy reads independently edited method',exact(methodRead.draft),exact(c.localDraft));
      const nextAudit=order(await local.owner.audit());
      same('copy of copy has all revision identities',nextAudit.map(r=>r.recordId),c.editedRows.map(r=>r.recordId));
      const inherited=await active.t1.getObjectRevision(nextScope,c.snapshots[0].record.recordId);
      same('two transfer hops retained',[inherited.origin.workspace_id,inherited.origin.record,inherited.origin.transfers],
        [scope,c.snapshots[0].record,[{source_workspace_id:scope,target_workspace_id:copyScope,package_digest:c.sourceArchive.package_digest},
         {source_workspace_id:copyScope,target_workspace_id:nextScope,package_digest:localArchive.package_digest}]]);
      const mixed=await active.t1.getObjectRevision(nextScope,c.localSnapshot.record.recordId);
      same('mixed-origin locally created revision provenance',[mixed.origin.workspace_id,mixed.origin.record,mixed.origin.transfers],
        [copyScope,c.localSnapshot.record,[{source_workspace_id:copyScope,target_workspace_id:nextScope,package_digest:localArchive.package_digest}]]);
      const alternative=await readWorkspaceMethodAlternativeOrigin({owner:local.owner,workspaceId:nextScope,projectId:c.alternativeId});
      same('copy of copy reads exact alternative lineage',[alternative.state,alternative.origin.workspaceId,exact(alternative.source.draft)],['ORIGIN_VERIFIED',nextScope,exact(draft)]);
      same('copy of copy restores exact attachment',Array.from((await active.t1.getAsset(nextScope,'exchange-original-attachment')).bytes),Array.from(materialBytes));
      return {exactHistory:true,twoTransfers:true,mixedOrigin:true,alternativeOrigin:true,sourceAbsent:true};
    });
    observations.copyOfCopy={...summarize(nextCopy),...nextCopy.value};
  }
  if(requireCopy){
    const missingMapTarget=await openEmpty();
    const missing=await observe(()=>importArchive(missingMapTarget,full,{mode:'new-workspace',target_workspace:copyScope}));
    observations.missingCopyMap={...summarize(missing),workspaceCreated:!!await missingMapTarget.t1.getWorkspace(copyScope)};
  }
  // W07.4: qualify the existing eight producer families through the same
  // original independent Exchange, including their logical tombstones and
  // exact inter-family references. Reuse the original owner lifecycle witness;
  // do not manufacture record bodies or use an ephemeral copy binding.
  if(requireCopy){
    const familyScope='ws-c3-qualification',methodScope='ws-c3-method-qualification';
    const familyTarget=familyScope+'-independent';
    const familyCopy=await observe(async()=>{
      const sourceClient=await openEmpty();
      await sourceClient.t1.createWorkspace({workspace_id:familyScope,profile:'personal'});
      await sourceClient.t1.createWorkspace({workspace_id:methodScope,profile:'personal'});
      const sourceOwner=await open(sourceClient,familyScope);
      const methodOwner=await open(sourceClient,methodScope);
      const qualified=await qualifyProjectProcessSourceOwnerWithHarness(sourceOwner.harness,methodOwner.owner);
      same('eight original producer lifecycle before independent copy',
        [qualified.status,qualified.sourceFamiliesQualified.length,qualified.recordCount,qualified.auditCount],
        ['PASS',8,24,24]);
      const originalAudit=order(await sourceOwner.owner.audit());
      const originalSnapshots=await Promise.all(originalAudit.map(a=>sourceClient.t1.getObjectRevision(familyScope,a.recordId)));
      check('all original producer snapshots are local before copy',originalSnapshots.every(r=>r&&!r.origin));
      if(producerSchemas){
        same('eight actual physical producer schemas used by original owner',Array.from(new Set(originalSnapshots.map(r=>r.schema_id))).sort(),[...producerSchemas].sort());
        check('every addressed revision retains its declared family schema',originalSnapshots.every(r=>r.schema_id===r.record.family));
        const catalog=await sourceClient.t1.listObjects({workspace_id:familyScope});
        same('strict producer schema catalog contains no fixture revision objects',catalog.map(o=>o.schema_id).sort(),[...producerSchemas].sort());
        // Direct negative graph proposals use valid canonical identity but invalid
        // producer payload. No change to the owner or any real source data.
        const seed=originalSnapshots.find(r=>r.record.family==='iwxa.project'&&r.record.revision===1).record;
        const rejectGraph=async(label,record,schema_id)=>{
          const [kind,,encoded]=record.objectId.split(':');
          const logicalId=decodeURIComponent(encoded);
          const physical='c3-history-'+createHash('sha256').update(JSON.stringify([record.family,logicalId])).digest('hex');
          const before=(await sourceClient.t1.listEventsSince(familyScope,'')).length;
          const refused=await observe(()=>sourceClient.t1.commitObjectGraph({workspace_id:familyScope,
            idempotency_key:'negative-producer-'+record.recordId,protected_history:true,
            object:{object_id:physical,schema_id,schema_version:schemaVersion,base_revision:0,data:{record}},event:{event_type:'iwxa.kernel.protected-revision.v1'}}));
          same(label+' rejected',refused.status,'REJECTED');
          check(label+' leaves no object or Event',!await sourceClient.t1.getObject(familyScope,physical)
            &&(await sourceClient.t1.listEventsSince(familyScope,'')).length===before);
        };
        const invalid=id=>({...seed,objectId:projectProcessSourceObjectId('project',familyScope,id),recordId:id+'@1',payload:{...seed.payload,projectId:id}});
        const noName=invalid('negative-missing-name');delete noName.payload.name;
        await rejectGraph('missing original Project name',noName,'iwxa.project');
        const wrongType=invalid('negative-wrong-name');wrongType.payload.name=19;
        await rejectGraph('incorrect original Project field type',wrongType,'iwxa.project');
        await rejectGraph('Project cannot occupy Work schema',invalid('negative-wrong-family'),'iwxa.work');
      }
      const familyArchive=await sourceClient.t2.exportPackage({...pack,workspaces:[familyScope]});
      const targetClient=await openEmpty();
      await importArchive(targetClient,familyArchive,{mode:'new-workspace',target_workspace:familyTarget,
        workspace_id_map:{[familyScope]:familyTarget}});
      const active=await reconnect(),targetOwner=await open(active,familyTarget);
      check('eight-family copy does not need original or auxiliary Workspace',
        !await active.t1.getWorkspace(familyScope)&&!await active.t1.getWorkspace(methodScope));
      const targetAudit=order(await targetOwner.owner.audit());
      same('eight-family copy keeps exactly all 24 canonical revision identities',
        targetAudit.map(a=>a.recordId),originalAudit.map(a=>a.recordId));
      const targetRecords=await Promise.all(targetAudit.map(a=>targetOwner.gateway.record(a.recordId)));
      const closure=qualifyProjectProcessSameWorkspaceHistory({workspaceId:familyTarget,records:targetRecords});
      same('eight-family target canonical dependency closure',[closure.status,closure.families.length,closure.objectCount,closure.recordCount],
        ['PASS',8,8,24]);
      const byRecord=new Map(targetRecords.map(r=>[r.recordId,r]));
      for(const snapshot of originalSnapshots){
        const raw=snapshot.record;
        const row=await active.t1.getObjectRevision(familyTarget,raw.recordId);
        check('eight-family addressed snapshot '+raw.recordId,!!row&&row.record.refs.workspaceId===familyTarget
          &&row.origin?.workspace_id===familyScope&&isDeepStrictEqual(row.origin.record,raw));
        if(producerSchemas)same('eight-family physical schema unchanged '+raw.recordId,row.schema_id,raw.family);
        same('eight-family bound transfer '+raw.recordId,row.origin.transfers,
          [{source_workspace_id:familyScope,target_workspace_id:familyTarget,package_digest:familyArchive.package_digest}]);
        const [kind,,encodedId]=raw.objectId.split(':');
        const expectedId=projectProcessSourceObjectId(kind,familyTarget,decodeURIComponent(encodedId));
        same('eight-family canonical scope and revision '+raw.recordId,
          [row.record.objectId,row.record.family,row.record.recordId,row.record.revision,row.record.previousRevisionId,row.record.ownerId,row.record.commandId,row.record.operation,row.record.knowledgeAt],
          [expectedId,raw.family,raw.recordId,raw.revision,raw.previousRevisionId,raw.ownerId,raw.commandId,raw.operation,raw.knowledgeAt]);
        same('eight-family exact payload '+raw.recordId,row.record.payload,
          raw.payload===null?null:{...raw.payload,workspaceId:familyTarget});
        const expectedHeads=Object.fromEntries(Object.entries(raw.refs.canonicalHeads??{}).map(([key,ref])=>{
          const target=byRecord.get(ref.recordId);
          if(!target)throw Object.assign(Error('missing copied producer reference'),{code:'COPY_PRODUCER_REFERENCE_MISSING'});
          return [key,{...ref,objectId:target.objectId}];
        }));
        same('eight-family exact reference projection '+raw.recordId,row.record.refs,
          {...raw.refs,workspaceId:familyTarget,...(Object.hasOwn(raw.refs,'canonicalHeads')?{canonicalHeads:expectedHeads}:{})});
        if(raw.operation==='tombstone'){
          same('eight-family released source remains logically absent '+raw.family,
            [await targetOwner.owner.load(kind,familyTarget,decodeURIComponent(encodedId)),
             await targetOwner.owner.sourceIdentityExists(kind,familyTarget,decodeURIComponent(encodedId))],[null,true]);
          const history=await targetOwner.owner.historyThrough(kind,familyTarget,decodeURIComponent(encodedId),raw.recordId,raw.revision);
          same('eight-family exact addressed history through tombstone '+raw.family,history.map(r=>r.revision),[1,2,3]);
        }
      }
      const copiedArchive=await active.t2.exportPackage({...pack,workspaces:[familyTarget]});
      const coldClient=await openEmpty();
      await importArchive(coldClient,copiedArchive);
      const cold=await reconnect(),coldOwner=await open(cold,familyTarget);
      check('eight-family cold restore does not require source',!await cold.t1.getWorkspace(familyScope));
      same('eight-family cold original audit',exact(order(await coldOwner.owner.audit())),exact(targetAudit));
      same('eight-family cold records',exact(await Promise.all(targetAudit.map(a=>coldOwner.gateway.record(a.recordId)))),exact(targetRecords));
      same('eight-family cold archive semantic digest',
        (await cold.t2.exportPackage({...pack,workspaces:[familyTarget]})).manifest.semantic_digest,copiedArchive.manifest.semantic_digest);
      return {families:8,objects:8,records:24,tombstones:8,exactHistory:true,sourceAbsent:true};
    });
    observations.eightFamilyIndependentCopy={...summarize(familyCopy),...familyCopy.value};
  }
  onObservations?.({status:'PROTECTED_EXCHANGE_OBSERVED',...observations});
  if(requireClosure){
    same('complete same-ID archive restoration and method continuation',[observations.sameIdRestore.status,observations.sameIdRestore.exactHistory,observations.sameIdRestore.resumed,observations.sameIdRestore.idempotent],['RETURNED',true,true,true]);
    check('restricted exporter cannot expose historical marker',!observations.schemaRestricted.historySnapshotVisible);
    same('ordinary exporter without history permission denied',[observations.noHistoryGrant.status,observations.noHistoryGrant.historySnapshotVisible],['REJECTED',false]);
    same('incomplete protected archive cannot be exported',observations.noHistoryExport.status,'REJECTED');
    same('incomplete protected import plan is atomic refusal',[observations.incompletePlan.status,observations.incompletePlan.workspaceCreated],['REJECTED',false]);
    if(requireCopy){
      same('explicit independent copy restores protected historical address',[observations.independentCopy.status,observations.independentCopy.workspaceCreated,observations.independentCopy.historyReadable],['RETURNED',true,true]);
      same('complete independent methodology copy qualified',observations.completeIndependentCopy?.status,'RETURNED');
      same('cold same-ID edited copy qualified',observations.restoredCopy?.status,'RETURNED');
      same('independent copy of edited copy qualified',observations.copyOfCopy?.status,'RETURNED');
      same('eight original producer families independently copied and restored',observations.eightFamilyIndependentCopy?.status,'RETURNED');
      same('unsupported implicit mapping refused atomically',[observations.missingCopyMap.status,observations.missingCopyMap.workspaceCreated],['REJECTED',false]);
    }else same('unsupported scope change is refused before creating a target Workspace',[observations.independentCopy.status,observations.independentCopy.workspaceCreated],['REJECTED',false]);
    if(readIncompleteFixture)same('legacy incomplete archive denied before target creation',[observations.legacyIncompleteImport.status,observations.legacyIncompleteImport.workspaceCreated],['REJECTED',false]);
  }
  return {status:requireCopy?'PASS_PROTECTED_EXCHANGE_COPY':requireClosure?'PASS_PROTECTED_EXCHANGE_CLOSURE':'OBSERVED_PROTECTED_EXCHANGE_BOUNDARIES',...observations,productionAdapterApproved:false};
}

