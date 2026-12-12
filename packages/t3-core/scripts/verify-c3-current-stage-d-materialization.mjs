#!/usr/bin/env node
// Build-time verification of materialized current T3 artifacts. Reuse the
// original deterministic ZIP and the original current-subject admission.
// The technical rehearsal cannot produce an approved D4 or a write grant.
// The executor must run the actual original build/verification pipeline,
// not substitute a previously reported archive hash for real bytes.
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve,relative,isAbsolute,sep,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {collectDirectoryEntries,createStoredZip,readStoredZip} from './zip-store.mjs';
import {buildCurrentT3C3StageDSubject,currentC3EvidenceDigest} from './run-c3-project-process-activation-binding-plan.mjs';
import {reviewCurrentT3C3Readiness} from './review-c3-current-t3-readiness.mjs';
import {PROJECT_PROCESS_SOURCE_ACTIVATION,assertT3ProtectedProjectProcessActivationSubject,T3_044_PROTECTED_ACTIVATION_SUBJECT,T3_PROTECTED_ACTIVATION_FILE} from '../src/modules/base/owners/project-process-source-owner.mjs';

import {assertInstalledOriginalKernelArtifact,requireLocalProtectedReadOnlySelection} from './installed-kernel-selection.mjs';
import {PROJECT_PROCESS_PROTECTED_SCHEMA_IDS,PROJECT_PROCESS_PROTECTED_DECLARATIONS} from '../src/modules/base/owners/project-process-protected-declarations.mjs';

const need=(condition,code)=>{if(!condition)throw Object.assign(Error(code),{code});};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const readJson=path=>JSON.parse(readFileSync(path,'utf8'));
const runtimePath='_iwxa/runtime/0.3.6/runtime.js';
const MAX_ARCHIVE=256*1024*1024;
const MAX_FILE_COUNT=65534;

function regularFile(path){
 const info=lstatSync(path);
 need(info.isFile()&&!info.isSymbolicLink()&&info.size>0&&info.size<=MAX_ARCHIVE,
  'CURRENT_D4_FILE_INVALID');
 return readFileSync(path);
}
function entries(dir){
 const root=resolve(dir),rootInfo=lstatSync(root);
 need(rootInfo.isDirectory()&&!rootInfo.isSymbolicLink(),'CURRENT_D4_DIRECTORY_INVALID');
 let count=0,total=0;
 function walk(path){
  const st=lstatSync(path);
  need(!st.isSymbolicLink(),'CURRENT_D4_SYMLINK');
  if(st.isDirectory()){for(const name of readdirSync(path))walk(join(path,name));}
  else{
   need(st.isFile(),'CURRENT_D4_FILE_INVALID');
   count++;total+=st.size;
   need(count<=MAX_FILE_COUNT&&total<=MAX_ARCHIVE,'CURRENT_D4_INVENTORY_LIMIT');
  }
 }
 walk(root);
 need(count>0,'CURRENT_D4_EMPTY_INVENTORY');
 const list=collectDirectoryEntries(root);
 const names=list.map(row=>row.name);
 need(list.length===count&&new Set(names.map(n=>n.toLowerCase())).size===count&&
  names.every(n=>!n.includes('\\')&&!n.includes(':')&&
   n.split('/').every(p=>p!==''&&p!=='.'&&p!=='..')),'CURRENT_D4_INVENTORY_INVALID');
 return list;
}

function contains(parent,child){
 const delta=relative(parent,child);
 return delta===''||(!isAbsolute(delta)&&delta!=='..'&&!delta.startsWith('..'+sep));
}
function plainPath(input){
 const path=resolve(input);
 for(let at=path;;at=dirname(at)){
  const info=lstatSync(at,{throwIfNoEntry:false});
  need(!info?.isSymbolicLink(),'CURRENT_D4_SYMLINK');
  if(dirname(at)===at)break;
 }
 return path;
}
function disjoint(first,second){
 const a=realpathSync(plainPath(first)),b=realpathSync(plainPath(second));
 need(a!==b,'CURRENT_D4_BUILD_ALIAS');
 need(!contains(a,b)&&!contains(b,a),'CURRENT_D4_BUILD_ROOT_OVERLAP');
}
// Observation only: establishes exact byte equality of two supplied roots,
// not independent execution, graph acceptance, D4 or owner authority.
export function measureCurrentD4DirectoryPair(first,second){
 disjoint(first,second);
 const a=entries(first),b=entries(second);
 const za=createStoredZip(a),zb=createStoredZip(b);
 need(za.equals(zb),'CURRENT_D4_INDEPENDENT_BUILD_MISMATCH');
 const parsed=readStoredZip(za);
 need(parsed.size===a.length&&a.every(r=>parsed.get(r.name)?.equals(r.bytes)),
  'CURRENT_D4_ARCHIVE_ROUNDTRIP_MISMATCH');
 return {sha256:sha(za),files:a.length,bytes:za.length};
}

export function verifyCurrentD4DirectoryPair(first,second,expectedSha256){
 const measured=measureCurrentD4DirectoryPair(first,second);
 need(measured.sha256===expectedSha256,'CURRENT_D4_ACCEPTED_ARCHIVE_MISMATCH');
 return measured;
}
function matchFile(path,expected,code){
 const data=regularFile(path);
 need(sha(data)===expected,code);
 return data;
}

/** Verify the exact signed Desktop Workspace projection used by the
 * original assembler. No new archive format or authority. Ordinary T2
 * files, favicon and web-only pages have separate source ownership.
 */
export function verifyCurrentD4WorkspaceAttachment(workspace,oneDist,receipt){
 disjoint(workspace,oneDist);
 const compiled=entries(workspace),assembled=entries(oneDist);
 const signed=['signed-workspace.html','isolated-signed-workspace.html','trusted-kernel-realm.html'];
 const assets=compiled.filter(row=>row.name.startsWith('assets/'));
 need(assets.length>0&&receipt?.signed_assets===assets.length&&receipt?.isolated_realm_entries===true,
  'CURRENT_D4_WORKSPACE_ATTACHMENT_INVENTORY');
 const byName=new Map(assembled.map(row=>[row.name,row.bytes]));
 const compiledByName=new Map(compiled.map(row=>[row.name,row.bytes]));
 need(assembled.filter(row=>row.name.startsWith('workspace/assets/')).length===assets.length,
  'CURRENT_D4_WORKSPACE_ATTACHMENT_INVENTORY');
 for(const name of [...signed,...assets.map(row=>row.name)]){
  const source=compiledByName.get(name),target=byName.get('workspace/'+name);
  need(source&&target&&source.equals(target),'CURRENT_D4_WORKSPACE_ATTACHMENT_MISMATCH');
 }
 return {signedEntries:signed.length,signedAssets:assets.length,files:signed.length+assets.length};
}

/** Technical observation of the 0.4.4 local read-only pair.
 * It intentionally cannot emit the historical/current D4 acceptance schema.
 * Actual independent execution and graph provenance remain separate evidence.
 */
export function observeLocalT3044Materialization(materialized={}){
 requireLocalProtectedReadOnlySelection(true,undefined,null);
 const subject=T3_044_PROTECTED_ACTIVATION_SUBJECT,m=materialized;
 const roots=[m.workspaceFirst,m.workspaceSecond,m.oneDistFirst,m.oneDistSecond];
 for(let i=0;i<roots.length;i++)for(let j=i+1;j<roots.length;j++)disjoint(roots[i],roots[j]);
 const platform=matchFile(plainPath(m.platformArchive),subject.platformArchiveSha256,'CURRENT_D4_PLATFORM_ARCHIVE_MISMATCH');
 const manifest=matchFile(plainPath(m.platformManifest),subject.platformManifestSha256,'CURRENT_D4_PLATFORM_MANIFEST_MISMATCH');
 const kernel=matchFile(plainPath(m.kernelArchive),subject.kernelArchiveSha256,'CURRENT_D4_KERNEL_ARCHIVE_MISMATCH');
 const kernelEntries=readStoredZip(kernel),runtime=kernelEntries.get(runtimePath);
 need(kernelEntries.size===4&&runtime&&sha(runtime)===subject.kernelRuntimeSha256,'CURRENT_D4_KERNEL_RUNTIME_MISMATCH');
 const workspace=measureCurrentD4DirectoryPair(m.workspaceFirst,m.workspaceSecond);
 const oneDist=measureCurrentD4DirectoryPair(m.oneDistFirst,m.oneDistSecond);
 disjoint(m.receiptFirst,m.receiptSecond);
 const receipts=[],normalizedReceipts=[],attachments=[];
 const service=subject.serviceId;
 // Keep the five already established 0.4.4 producer families; the
 // protected projection adds eight reads and no producer family.
 const original=['iwxa.agent.accepted-result','iwxa.t3.company-work-record','iwxa.t3.access.signed-registry',
  'iwxa.t3.management-analysis','iwxa.atlas.calculation-material'].sort();
 const all=[...original,...PROJECT_PROCESS_PROTECTED_SCHEMA_IDS].sort();
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 for(const [dir,receiptPath,compiled] of [[m.oneDistFirst,m.receiptFirst,m.workspaceFirst],[m.oneDistSecond,m.receiptSecond,m.workspaceSecond]]){
  const root=resolve(dir),bytes=regularFile(plainPath(receiptPath)),receipt=JSON.parse(bytes);
  need(!roots.some(r=>contains(realpathSync(r),realpathSync(receiptPath))),'CURRENT_D4_RECEIPT_INSIDE_BUILD');
  need(receipt.schema==='iwxa.t3.signed-control-one-dist/1'&&
   receipt.original_qualified_artifact===subject.kernelArtifactId&&
   receipt.original_protected_local_read_only_qualification===true&&
   receipt.original_runtime_unchanged===true&&receipt.original_agent_d6_schema_registered===true&&
   receipt.original_protected_history_read_registered===true&&receipt.original_protected_history_write_activated===false&&
   receipt.original_runtime_sha256===subject.kernelRuntimeSha256&&receipt.workspace_service_id===service&&
   receipt.local_inference_registered===false&&receipt.isolated_realm_entries===true&&
   typeof receipt.output==='string'&&realpathSync(receipt.output)===realpathSync(root)&&
   !['original_kernel_candidate_artifact','original_kernel_candidate_archive_sha256','original_kernel_release_accepted',
      'original_protected_activation_receipt_sha256','original_protected_activation_gate_sha256','original_protected_activation_file_sha256'].some(k=>Object.hasOwn(receipt,k)),
   'CURRENT_D4_ORIGINAL_ASSEMBLY_RECEIPT_MISMATCH');
  const verified=assertInstalledOriginalKernelArtifact(root,undefined,null,true),list=entries(root);
  need(verified.files.every(row=>kernelEntries.get(row.path)&&sha(kernelEntries.get(row.path))===row.sha256)&&
   list.filter(x=>x.name.endsWith('/runtime.js')).length===1&&list.find(x=>x.name===runtimePath)?.bytes.equals(runtime)&&
   !list.some(x=>x.name===T3_PROTECTED_ACTIVATION_FILE),'CURRENT_D4_ORIGINAL_RUNTIME_CHANGED');
  const domain=readJson(join(root,'_iwxa/domain.json')),cfg=readJson(join(root,'workspace/workspace.config.json'));
  need(domain.domain_id==='iwxa.personal-agent'&&domain.status==='development'&&
   cfg.domain_id===domain.domain_id&&cfg.workspace_service_id===service,'CURRENT_D4_LOCAL_PRODUCT_IDENTITY');
  const catalog=readJson(join(root,'_iwxa/service-catalog.json'));
  need(catalog.entries.length===2&&catalog.count===2&&same(catalog.entries.map(e=>e.service_id).sort(),
   [service,'iwxa.personal-agent.exchange.workspace'].sort()),'CURRENT_D4_SERVICE_CATALOG_MISMATCH');
  for(const row of catalog.entries){
   need(row.file==='_iwxa/services/'+row.service_id+'.json'&&sha(regularFile(join(root,row.file)))===row.sha256,'CURRENT_D4_SERVICE_CATALOG_MISMATCH');
  }
  const passport=readJson(join(root,'_iwxa/services/'+service+'.json'));
  need(passport.service_id===service&&same(Object.keys(passport.schemas).sort(),all)&&
   same([...domain.security.allowed_object_classes].sort(),all)&&
   same([...passport.input_object_types].sort(),all)&&same([...passport.permissions.objects.read].sort(),all)&&
   same([...passport.output_object_types].sort(),original)&&same([...passport.permissions.objects.write].sort(),original)&&
   same(passport.permissions.objects.delete,[])&&same(passport.permissions.operations,['t1.commitObjectGraph','t1.getObjectRevision'])&&
   PROJECT_PROCESS_PROTECTED_SCHEMA_IDS.every(id=>currentC3EvidenceDigest(passport.schemas[id])===currentC3EvidenceDigest(PROJECT_PROCESS_PROTECTED_DECLARATIONS[id])),
   'CURRENT_D4_LOCAL_READ_ONLY_PASSPORT_MISMATCH');
  attachments.push(verifyCurrentD4WorkspaceAttachment(compiled,root,receipt));
  const {output,...normalized}=receipt;
  normalizedReceipts.push(currentC3EvidenceDigest(normalized));
  receipts.push(sha(bytes));
 }
 need(normalizedReceipts[0]===normalizedReceipts[1],'CURRENT_D4_ASSEMBLY_RECEIPT_PAIR_MISMATCH');
 const result={schema:'IWXA_T3_044_LOCAL_MATERIALIZATION_OBSERVATION_V1',
  status:'EXACT_BYTE_PAIR_OBSERVED_NOT_ACCEPTED',
  artifacts:{platformArchiveSha256:sha(platform),platformManifestSha256:sha(manifest),
   kernelArchiveSha256:sha(kernel),kernelRuntimeSha256:sha(runtime),workspace,oneDist},assemblyReceiptSha256:receipts,
  workspaceAttachments:attachments,normalizedAssemblyReceiptSha256:normalizedReceipts[0],
  independentExecutionVerified:false,reconstructedSourceGraphVerified:false,fullStageDExecuted:false,stageDPassed:false,
  productionWriteActivation:false,qualificationHarnessPersistent:false,commonResultAcceptanceWrites:'FORBIDDEN',
  productAccepted:false,publicationAuthorized:false};
 return {...result,observationSha256:currentC3EvidenceDigest(result)};
}

export function verifyCurrentT3C3StageDMaterialization({technicalReview,observations,observedGraphReview,
 materialized,approvedEvidence=null}={}){
 const review=reviewCurrentT3C3Readiness(technicalReview,observations);
 const subject=technicalReview.currentT3Subject;
 need(currentC3EvidenceDigest(observedGraphReview)===currentC3EvidenceDigest(technicalReview),
  'CURRENT_D4_RECONSTRUCTED_SOURCE_GRAPH_MISMATCH');
 assertT3ProtectedProjectProcessActivationSubject({currentT3Subject:subject,
  kernelSourceSha256:subject?.kernelSourceSha256,workspaceSha256:subject?.workspaceSha256,
  productGraphSha256:subject?.productGraphSha256,releaseZipSha256:subject?.preAcceptanceDistSha256});
 const approved=approvedEvidence!==null;
 // Preparation uses the already-existing full acceptance predicates. No
 // historical approval, PARTIAL promotion or inferred decision is allowed.
 // The raw result is not itself the normative D4 evidence receipt.
 const executionSubject=approved?buildCurrentT3C3StageDSubject(approvedEvidence):null;
 if(approved)need(executionSubject.currentT3SubjectSha256===review.subjectSha256,
  'CURRENT_D4_APPROVED_SUBJECT_MISMATCH');
 need(PROJECT_PROCESS_SOURCE_ACTIVATION.writesAuthorized===false&&
  PROJECT_PROCESS_SOURCE_ACTIVATION.expectedActivationReceiptSha256===null,
  'CURRENT_D4_PREBIND_GATE_REQUIRED');
 const m=materialized??{};
 const platform=matchFile(m.platformArchive,subject.platformArchiveSha256,'CURRENT_D4_PLATFORM_ARCHIVE_MISMATCH');
 const manifest=matchFile(m.platformManifest,subject.platformManifestSha256,'CURRENT_D4_PLATFORM_MANIFEST_MISMATCH');
 const kernel=matchFile(m.kernelArchive,subject.kernelArchiveSha256,'CURRENT_D4_KERNEL_ARCHIVE_MISMATCH');
 // Original protected archive uses the existing deterministic STORE codec.
 // Exact SHA-256 has already authenticated the full archive bytes.
 const kernelEntries=readStoredZip(kernel);
 const originalRuntime=kernelEntries.get(runtimePath);
 need(originalRuntime&&sha(originalRuntime)===subject.kernelRuntimeSha256,
  'CURRENT_D4_KERNEL_RUNTIME_MISMATCH');
 const workspace=verifyCurrentD4DirectoryPair(m.workspaceFirst,m.workspaceSecond,subject.workspaceSha256);
 const oneDist=verifyCurrentD4DirectoryPair(m.oneDistFirst,m.oneDistSecond,subject.preAcceptanceDistSha256);
 for(const [dir,receiptPath] of [[m.oneDistFirst,m.receiptFirst],[m.oneDistSecond,m.receiptSecond]]){
  const receipt=readJson(receiptPath),list=entries(dir);
  need(receipt.original_kernel_release_accepted===false&&receipt.original_runtime_unchanged===true&&
   receipt.original_protected_history_read_registered===true&&receipt.original_protected_history_write_activated===false&&
   receipt.original_kernel_candidate_artifact===subject.kernelArtifactId&&
   receipt.original_kernel_candidate_archive_sha256===subject.kernelArchiveSha256&&
   receipt.original_runtime_sha256===subject.kernelRuntimeSha256,'CURRENT_D4_ORIGINAL_ASSEMBLY_RECEIPT_MISMATCH');
  need(list.filter(x=>x.name.endsWith('/runtime.js')).length===1&&
   list.find(x=>x.name===runtimePath)?.bytes.equals(originalRuntime),'CURRENT_D4_ORIGINAL_RUNTIME_CHANGED');
 }
 const raw={
  schema:'IWXA_T3_C3_CURRENT_D4_RAW_MATERIALIZATION_V1',
  status:approved?'POST_ACCEPTANCE_MATERIALIZATION_VERIFIED':'TECHNICAL_REHEARSAL_MATERIALIZATION_VERIFIED',
  currentT3SubjectSha256:review.subjectSha256,
  technicalReviewSha256:review.technicalReviewSha256,
  reconstructedSourceGraphVerified:true,
  executionSubjectSha256:executionSubject?.executionSubjectSha256??null,
  qualificationReceiptSha256:executionSubject?.qualificationReceiptSha256??null,
  runtimeAcceptanceReceiptSha256:executionSubject?.runtimeAcceptanceReceiptSha256??null,
  artifacts:{platformArchiveSha256:sha(platform),platformManifestSha256:sha(manifest),
   kernelArchiveSha256:sha(kernel),kernelRuntimeSha256:sha(originalRuntime),
   workspace,oneDist},
  releaseByteIdentityToPreAcceptance:true,
  // Source-integrity and actual command execution are observed separately by
  // the executor; this verifier alone must not claim their successful run.
  fullStageDExecuted:false,stageDPassed:false,productionWriteActivation:false,
  qualificationHarnessPersistent:false,commonResultAcceptanceWrites:'FORBIDDEN',productAccepted:false,
 };
 return {...raw,materializationSha256:currentC3EvidenceDigest(raw)};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  const local=args[0]==='--observe-local-044';
  if(local)args.shift();
  const [input,output,...extra]=args;
  need(input&&output&&!extra.length&&!existsSync(output),'CURRENT_D4_MATERIALIZATION_USAGE');
  if(local){
   plainPath(output);
   const materialized=readJson(plainPath(input));
   need(![materialized.workspaceFirst,materialized.workspaceSecond,materialized.oneDistFirst,materialized.oneDistSecond].some(r=>contains(realpathSync(r),resolve(output))),
    'CURRENT_D4_OBSERVATION_INSIDE_BUILD');
   const observation=observeLocalT3044Materialization(materialized);
   writeFileSync(output,JSON.stringify(observation,null,2)+'\n',{flag:'wx'});
   console.log('LOCAL_044_BYTE_PAIR_OBSERVATION=PASS');
   console.log('D4=NOT_ACCEPTED');
   console.log('PRODUCTION_WRITE_ACTIVATED=false');
  }else{
  const result=verifyCurrentT3C3StageDMaterialization(readJson(input));
  writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log('CURRENT_D4_MATERIALIZED_ARTIFACTS=PASS');
  console.log('CURRENT_D4_MATERIALIZATION_SHA256='+result.materializationSha256);
  console.log('D4=NOT_ACCEPTED');
  console.log('PRODUCTION_WRITE_ACTIVATED=false');
  }
 }catch(e){
  console.error(typeof e?.code==='string'&&/^CURRENT_D4_[A-Z_]+$/.test(e.code)?e.code:'CURRENT_D4_MATERIALIZATION_FAILED');
  process.exitCode=1;
 }
}
