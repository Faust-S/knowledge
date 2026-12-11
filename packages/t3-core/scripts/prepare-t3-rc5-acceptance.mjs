// Delivery only: assemble the already-qualified rc.5 bytes into one static Host.
// No compile, additional product runtime, mock Kernel, or model download.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {dirname,join,resolve,relative,isAbsolute} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {readStoredZip} from "./zip-store.mjs";
const CORE=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const BASE_PIN={version:"0.3.1-rc.5",sourceCommit:"a50d40dafc2e029fcc7668dece925f7fc38cc510",
 archiveSha256:"381e9845fea164569d9363dd4e0983b5d9971347450e93246c1ebd5023fb98c4",
 manifestSha256:"ef5824279883296d836eacb7ba00f352be357d0dd5c49e26b32ec1a02a336e48",
 kernelArchiveSha256:"7075b8b9590ef1283e34ecb3c21dd9d1b7342697287e1aa150cd4f4a60860b68",
 kernelRuntimeSha256:"e1737245aba309e900203b458087ca07cb08d9ccc89901754e1122cbc9a01e78",
 kernelArtifact:"iwxa-kernel-k036-same-store-history-20261019-qualified.1",kernel:"0.3.6",contract:"1.3.0",webllm:"0.2.87",
 platformQualificationRun:46012582910};
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const json=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+"\n");
const safePath=p=>typeof p==="string"&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(p)&&!p.split("/").some(x=>x==="."||x===".."||x===".git");
const put=(root,path,bytes)=>{assert.ok(safePath(path));const p=join(root,path);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,bytes,{flag:"wx"});};
const digest=p=>hash(readFileSync(p));
const [archiveArg,outputArg,originArg="https://localhost:18443",candidateArg]=process.argv.slice(2);
assert.ok(archiveArg&&outputArg&&process.argv.length<=6,"USAGE_PLATFORM_ZIP_FRESH_OUTPUT_ORIGIN_OPTIONAL_CANDIDATE_RECEIPT");
const candidate=candidateArg?JSON.parse(readFileSync(resolve(candidateArg),"utf8")):null;
const securityStable=candidate?.version==="0.4.1"||candidate?.version==="0.4.2"||candidate?.version==="0.4.3"||candidate?.version==="0.4.4";
const securityCandidate=securityStable||candidate?.version==="0.4.1-rc.1";
if(candidate){
 if(!securityCandidate)assert.match(candidate.version,/^0\.3\.1-rc\.[6-9][0-9]*$|^0\.3\.1-rc\.[1-9][0-9]+$/);
 for(const name of ["sourceCommit","archiveSha256","manifestSha256"])assert.match(candidate[name],name==="sourceCommit"?/^[a-f0-9]{40}$/:/^[a-f0-9]{64}$/);
 assert.equal(candidate.status,securityStable?"TECHNOLOGY_QUALIFIED_DOMAIN_NOT_ACCEPTED":"TECHNOLOGY_CANDIDATE_DOMAIN_NOT_ACCEPTED");
 assert.equal(candidate.kernel,BASE_PIN.kernel);assert.equal(candidate.contract,BASE_PIN.contract);
 if(securityCandidate){
  assert.equal(candidate.kernelArtifact,securityStable?"iwxa-kernel-k036-security-20261204-qualified.1":"iwxa-kernel-k036-security-20261204-candidate.1");
  assert.equal(candidate.originalKernelReleaseAccepted,securityStable);
  if(securityStable){assert.equal(candidate.acceptanceBasis,"OWNER_DIRECTED_ENGINEERING_RELEASE");assert.equal(candidate.independentBrowser,"NOT_ACCEPTED_PARTIAL");assert.match(candidate.kernelReleaseReceiptSha256,/^[a-f0-9]{64}$/);}
  assert.equal(candidate.kernelRuntimeSha256,"6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75");
  for(const name of ["kernelArchiveSha256","kernelCandidateReceiptSha256"])assert.match(candidate[name],/^[a-f0-9]{64}$/);
 }else{
  assert.equal(candidate.kernelArchiveSha256,BASE_PIN.kernelArchiveSha256);assert.equal(candidate.kernelArtifact,BASE_PIN.kernelArtifact);
 }
 assert.equal(candidate.webllm,BASE_PIN.webllm);assert.equal(candidate.modelWeightsIncluded,false);assert.equal(candidate.privateDomainIncluded,false);
 if(!securityCandidate)assert.equal(candidate.manifestFiles,174);
 else assert.ok(Number.isSafeInteger(candidate.manifestFiles)&&candidate.manifestFiles>0&&candidate.manifestFiles<1000);
 assert.ok(Number.isSafeInteger(candidate.qualificationRun));
}
const PIN=candidate?{...BASE_PIN,version:candidate.version,sourceCommit:candidate.sourceCommit,archiveSha256:candidate.archiveSha256,manifestSha256:candidate.manifestSha256,platformQualificationRun:candidate.qualificationRun,
 ...(securityCandidate?{kernelArtifact:candidate.kernelArtifact,kernelArchiveSha256:candidate.kernelArchiveSha256,kernelRuntimeSha256:candidate.kernelRuntimeSha256,originalKernelReleaseAccepted:securityStable,kernelCandidateReceiptSha256:candidate.kernelCandidateReceiptSha256,...(securityStable?{kernelReleaseReceiptSha256:candidate.kernelReleaseReceiptSha256,acceptanceBasis:candidate.acceptanceBasis,independentBrowser:candidate.independentBrowser}:{})}:{})}:BASE_PIN;
const parsed=new URL(originArg);
const localOrigin=candidate?.version==="0.4.4"?"http://localhost:18447":candidate?.version==="0.4.3"?"http://localhost:18446":candidate?.version==="0.4.2"?"http://localhost:18445":securityStable?"http://localhost:18444":"http://localhost:18443";
const localAcceptance=originArg===localOrigin;
if(securityCandidate)assert.equal(localAcceptance,true,"SECURITY_CANDIDATE_LOOPBACK_ONLY");
assert.ok(parsed.protocol==="https:"||localAcceptance,"HTTPS_OR_EXACT_LOCAL_ACCEPTANCE_REQUIRED");
assert.equal(parsed.origin,originArg,"EXACT_ROOT_ORIGIN_REQUIRED");
assert.ok(!parsed.username&&!parsed.password);
const out=resolve(outputArg),archive=resolve(archiveArg),dist=join(out,"dist");
assert.ok(!existsSync(out),"FRESH_DELIVERY_OUTPUT_REQUIRED");
assert.equal(digest(archive),PIN.archiveSha256,"QUALIFIED_PLATFORM_ARCHIVE_CHANGED");
const entries=readStoredZip(archive);
const manifestBytes=entries.get("t3-platform-inputs.json");
assert.equal(hash(manifestBytes),PIN.manifestSha256);
const manifest=JSON.parse(manifestBytes);
assert.equal(manifest.schema,"IWXA_T3_PORTABLE_PLATFORM_INPUTS/1");
assert.equal(manifest.version,PIN.version);assert.equal(manifest.sourceCommit,PIN.sourceCommit);
assert.equal(manifest.originalKernel,PIN.kernel);assert.equal(manifest.runtimeContract,PIN.contract);
assert.equal(manifest.modelWeightsIncluded,false);assert.equal(manifest.installedProductAccepted,false);
assert.equal(manifest.files.length,securityCandidate?candidate.manifestFiles:174);assert.equal(entries.size,manifest.files.length+2);
const expected=new Set();
for(const row of manifest.files){
 assert.ok(safePath(row.path)&&!expected.has(row.path),"INVALID_PLATFORM_PATH");expected.add(row.path);
 const bytes=entries.get(row.path);assert.ok(bytes&&bytes.length===row.bytes&&hash(bytes)===row.sha256,"PLATFORM_ENTRY_CHANGED:"+row.path);
}
const kernelFile="qualified-runtime/"+PIN.kernelArtifact+".zip";
assert.equal(hash(entries.get(kernelFile)),PIN.kernelArchiveSha256);
let securityPin=null;
if(securityCandidate){
 const bytes=entries.get("qualified-runtime-source/k036-security-20261204/KERNEL_CANDIDATE.json");
 assert.ok(bytes);assert.equal(hash(bytes),PIN.kernelCandidateReceiptSha256);
 securityPin=JSON.parse(bytes);
 assert.equal(securityPin.schema,"IWXA_K036_SECURITY_KERNEL_CANDIDATE/1");
 assert.equal(securityPin.artifactId,securityStable?"iwxa-kernel-k036-security-20261204-candidate.1":PIN.kernelArtifact);
 assert.equal(securityPin.archiveSha256,PIN.kernelArchiveSha256);
 assert.equal(securityPin.releaseAccepted,false);assert.equal(securityPin.productionActivation,false);
 assert.equal(securityPin.runtimeSha256,PIN.kernelRuntimeSha256);
 assert.equal(manifest.originalKernelArtifact,PIN.kernelArtifact);
 assert.equal(manifest.originalKernelReleaseAccepted,securityStable);
 if(securityStable){
  const releaseBytes=entries.get("qualified-runtime-source/k036-security-20261204/KERNEL_RELEASE.json");
  assert.equal(hash(releaseBytes),PIN.kernelReleaseReceiptSha256);
  const release=JSON.parse(releaseBytes);
  assert.equal(release.artifactId,PIN.kernelArtifact);assert.equal(release.releaseAccepted,true);
  assert.equal(release.archiveSha256,PIN.kernelArchiveSha256);assert.equal(release.runtimeSha256,PIN.kernelRuntimeSha256);
  assert.deepEqual(release.files,securityPin.files);
 }
 assert.equal(manifest.kernelCandidateReceiptSha256,PIN.kernelCandidateReceiptSha256);
 const expectedPins={"_iwxa/loader.js":"f38f9e716dab71b37b41d74864a55f69d064eacb85ed8a43adbd234376f30126","_iwxa/validator.js":"457fee8f254eb061b9184c5bfcaeb31a3348c8f8b9fc9eee4755eb6bab16eba9","_iwxa/current.json":"862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13","_iwxa/runtime/0.3.6/runtime.js":"6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75"};
 assert.equal(securityPin.files.length,4);
 assert.equal(new Set(securityPin.files.map(row=>row.path)).size,4);
 for(const row of securityPin.files)assert.equal(row.sha256,expectedPins[row.path]);
}
const temp=mkdtempSync(join(tmpdir(),"iwxa-rc5-delivery-"));
const released=join(temp,"released"),kernel=join(temp,"kernel");
try{
 mkdirSync(released);mkdirSync(kernel);mkdirSync(dist,{recursive:true});
 for(const [path,bytes] of entries)put(released,path,bytes);
 const zip=join(released,kernelFile);
 if(process.platform==="win32")execFileSync("tar.exe",["-xf",zip,"-C",kernel],{stdio:"inherit"});
 else execFileSync("unzip",["-q",zip,"-d",kernel],{stdio:"inherit"});
 cpSync(join(kernel,"_iwxa"),join(dist,"_iwxa"),{recursive:true});
 const workspace=join(dist,"workspace");mkdirSync(workspace);
 for(const path of ["index.html","exchange/index.html","lifecycle/index.html"]){
  const bytes=readFileSync(join(released,"dist",path));
  assert.ok(bytes.includes("/workspace/assets/"),"ORIGINAL_HOST_ENTRY_REQUIRED");put(workspace,path,bytes);
 }
 cpSync(join(released,"dist","assets"),join(workspace,"assets"),{recursive:true});
 const original=async path=>import(pathToFileURL(join(released,path)).href);
 const {materializeIntegrationHost}=await original("scripts/real-kernel-e2e.mjs");
 const {registerT3LocalInferenceService}=await original("scripts/register-t3-local-inference.mjs");
 // The published materializer is HTTPS-only for deployed domains. For this
 // separately named localhost acceptance delivery, permit the exact origin
 // already supported by the original Host schema. Use the same materializer
 // implementation and inventory algorithm; never patch compiled Host/Kernel.
 if(localAcceptance){
  const path=join(released,"scripts/materialize-t3-domain-mode.mjs");
  const before=readFileSync(path,"utf8");
  const guard=securityCandidate
   ?'if (typeof domainOrigin !== "string" || !/^https:\\/\\/[^/]+$/.test(domainOrigin) || new URL(domainOrigin).origin !== domainOrigin) {'
   :'if (typeof domainOrigin !== "string" || !/^https:\\/\\/[^/]+$/.test(domainOrigin)) {';
  const localGuard=securityCandidate
   ?'if (typeof domainOrigin !== "string" || (!/^https:\\/\\/[^/]+$/.test(domainOrigin) && domainOrigin !== "http://localhost:18443") || new URL(domainOrigin).origin !== domainOrigin) {'
   :'if (typeof domainOrigin !== "string" || (!/^https:\\/\\/[^/]+$/.test(domainOrigin) && domainOrigin !== "http://localhost:18443")) {';
  assert.equal(before.split(guard).length,2,"PUBLISHED_MATERIALIZER_GUARD_CHANGED");
  writeFileSync(path,before.replace(guard,localGuard.replace("http://localhost:18443",localOrigin)));
 }
 const {materializeDomainMode}=await original("scripts/materialize-t3-domain-mode.mjs");
 const {assertQualifiedKernelArtifact}=await original("src/factory2/products/domain-completion/independent-browser-witness.mjs");
 const selector={kernel:PIN.kernel,contract:PIN.contract,artifactId:PIN.kernelArtifact};
 const verifyKernel=()=>{
  if(!securityPin||securityStable)return assertQualifiedKernelArtifact(dist,selector);
  for(const row of securityPin.files)assert.equal(digest(join(dist,row.path)),row.sha256,"SECURITY_CANDIDATE_KERNEL_RESOURCE_CHANGED");
 };
 verifyKernel();
 process.chdir(CORE);
 const host=materializeIntegrationHost(dist,originArg);
 host.domain.runtime.kernel_release=PIN.kernel;host.domain.runtime.runtime_version=PIN.kernel;
 host.workspaceConfig.host.required_runtime_version=PIN.kernel;
 host.workspaceConfig.host.required_contract_version=PIN.contract;
 registerT3LocalInferenceService({domain:host.domain,workspaceConfig:host.workspaceConfig,passport:host.passport});
 // The old integration fixture deliberately represents a schema-scoped service.
 // Its export may read all Workspace history, but its import correctly denies
 // other authors (including the Kernel's own iwxa.import.applied audit events).
 // For the generic, isolated local acceptance Host use the original T2
 // trusted universal Workspace passport, not a modified restricted service.
 // This is the immutable Kernel's existing workspace owner contract.
 if(candidate && localAcceptance){
  const previous=host.passport.service_id;
  assert.equal(previous,"iwxa.workspace.integration");
  assert.equal(host.workspaceConfig.workspace_service_id,previous);
  assert.equal(host.passport.permissions.packages.import_scope,"writable_objects");
  const owner="iwxa.integration.workspace";
  assert.equal(host.domain.modules.filter(m=>m.service_id===previous).length,1);
  assert.equal(host.controlPlane.services.filter(m=>m.service_id===previous).length,1);
  host.domain.modules.find(m=>m.service_id===previous).service_id=owner;
  host.workspaceConfig.workspace_service_id=owner;
  host.passport.service_id=owner;
  // Original Kernel isTrustedWorkspacePassport requires exactly one "*" on
  // each list. Do this AFTER the existing BLI schema registration, retaining
  // every declaration; do not alter domain security or corporate permissions.
  for(const kind of ["read","write","delete"])host.passport.permissions.objects[kind]=["*"];
  host.passport.permissions.packages.export_scope="workspace";
  host.passport.permissions.packages.import_scope="workspace";
  host.controlPlane.services.find(m=>m.service_id===previous).service_id=owner;
  json(join(dist,"_iwxa/security/capability-control-plane.json"),host.controlPlane);
  rmSync(join(dist,"_iwxa/services/"+previous+".json"));
 }
 json(join(dist,"_iwxa/domain.json"),host.domain);
 json(join(dist,"_iwxa/domain-shell.json"),host.shell);
 json(join(workspace,"workspace.config.json"),host.workspaceConfig);
 const passFile="_iwxa/services/"+host.passport.service_id+".json";
 const passBytes=Buffer.from(JSON.stringify(host.passport));
 writeFileSync(join(dist,passFile),passBytes);
 json(join(dist,"_iwxa/service-catalog.json"),{count:1,entries:[{service_id:host.passport.service_id,service_version:host.passport.service_version,base_path:host.passport.base_path,supported_levels:host.passport.supported_levels,file:passFile,sha256:hash(passBytes)}]});
 cpSync(join(dist,"favicon.ico"),join(workspace,"favicon.ico"));
 // A minimal entry page to the ACTUAL compiled Host, not a demonstration implementation.
 put(dist,"index.html",Buffer.from('<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>IWXA T3 '+PIN.version+'</title><link rel="icon" href="/favicon.ico"></head><body style="font:16px system-ui;max-width:700px;margin:40px auto;padding:0 20px"><main><h1>IWXA T3 '+PIN.version+'</h1><p>Независимая приёмка оригинального Workspace Host. Kernel 0.3.6 / Runtime Contract 1.3.0.</p><p><a href="/workspace/">Открыть рабочую область</a></p>'+(securityStable?'<p><a href="/workspace/exchange/">Обмен</a> · <a href="/workspace/lifecycle/">Жизненный цикл</a></p>':'')+'<p>Используйте только тестовые данные. Автономный режим и установка модели включаются отдельно по вашему выбору.</p></main></body></html>'));
 const materialized=materializeDomainMode(dist);
 verifyKernel();
 assert.equal(digest(join(dist,"_iwxa/runtime/0.3.6/runtime.js")),PIN.kernelRuntimeSha256);
 for(const row of manifest.files.filter(r=>r.path.startsWith("dist/assets/"))){
  assert.equal(digest(join(workspace,row.path.slice("dist/".length))),row.sha256,"COMPILED_ASSET_CHANGED:"+row.path);
 }
 const offlinePath=join(dist,"t3-offline-manifest.json");
 const offline=JSON.parse(readFileSync(offlinePath,"utf8"));
 assert.equal(offline.domain_origin,originArg);
 for(const page of ["/","/workspace/","/workspace/exchange/","/workspace/lifecycle/"])
  assert.ok(offline.files.some(r=>r.path===page),"MISSING_PAGE:"+page);
 for(const row of offline.files){
  const file=join(dist,(row.source||row.path).slice(1));
  const bytes=readFileSync(file);assert.equal(bytes.length,row.bytes);assert.equal(hash(bytes),row.sha256);
 }
 const receipt={schema:"IWXA_T3_RC5_ACCEPTANCE_DELIVERY/1",...PIN,origin:originArg,
  status:securityStable?"OWNER_DIRECTED_ENGINEERING_RELEASE_LOCAL_DELIVERY":candidate?"ENGINEERING_CANDIDATE_NOT_RELEASED":"READY_FOR_INDEPENDENT_BROWSER_ACCEPTANCE_NOT_PRODUCT_ACCEPTED",
  compiledAssetsUnchanged:true,originalKernelUnchanged:true,localAcceptanceOnly:localAcceptance,workspaceServiceId:host.passport.service_id,workspaceImportScope:host.passport.permissions.packages.import_scope,workspaceExportScope:host.passport.permissions.packages.export_scope,offlineVersion:materialized.version,
  offlineManifestSha256:digest(offlinePath),offlineFiles:offline.files.length,
  modelWeightsIncluded:false,privateDomainIncluded:false,installedProductAccepted:false};
 json(join(out,"acceptance-receipt.json"),receipt);
 if(candidate)json(join(out,"platform-candidate-receipt.json"),candidate);
 console.log("T3_RC5_ACCEPTANCE_DIST_READY "+JSON.stringify(receipt));
}catch(e){rmSync(out,{recursive:true,force:true});throw e;}finally{process.chdir(CORE);rmSync(temp,{recursive:true,force:true});}
