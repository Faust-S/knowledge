#!/usr/bin/env node
// Same portable platform manifest contract as the 0.3.0 release workflow.
// Package only the public generic Host, original qualified Kernel and
// original platform-owned build/materialization inputs. No domain code,
// test witness, model weights, user data or private signer.
import {createHash} from "node:crypto";
import {existsSync,lstatSync,readdirSync,readFileSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {join,dirname,resolve,relative,isAbsolute,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
import {readStoredZip,writeStoredZip} from "./zip-store.mjs";
const core=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const repo=resolve(core,"../..");
const fail=reason=>{throw Error("T3_PORTABLE_PLATFORM_"+reason);};
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const git=(...args)=>execFileSync("git",args,{cwd:repo,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
const inside=(a,b)=>{const x=relative(a,b);return x===""||(!isAbsolute(x)&&x!==".."&&!x.startsWith(".."+sep));};
const originalT2="9c64951cd78411283e8a416641c36d71e169fc1d";
const baseArtifactId="iwxa-kernel-k036-same-store-history-20261019-qualified.1";
const baseKernelHash="7075b8b9590ef1283e34ecb3c21dd9d1b7342697287e1aa150cd4f4a60860b68";
const securityArtifactId="iwxa-kernel-k036-security-20261204-candidate.1";
const securityDir="qualified-runtime-source/k036-security-20261204/";
const securityReleaseArtifactId="iwxa-kernel-k036-security-20261204-qualified.1";
const securityFilePins=Object.freeze({
  "_iwxa/loader.js": "f38f9e716dab71b37b41d74864a55f69d064eacb85ed8a43adbd234376f30126",
  "_iwxa/validator.js": "457fee8f254eb061b9184c5bfcaeb31a3348c8f8b9fc9eee4755eb6bab16eba9",
  "_iwxa/current.json": "862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13",
  "_iwxa/runtime/0.3.6/runtime.js": "6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75"
});
function selectPortableKernel(version){
 // 0.4.2 repairs installation without changing the accepted security Kernel.
 const acceptedSecurityRelease=version==="0.4.1"||version==="0.4.2"||version==="0.4.3"||version==="0.4.4";
 if(!version.startsWith("0.4.1")&&!version.startsWith("0.4.2")&&!version.startsWith("0.4.3")&&!version.startsWith("0.4.4"))return {artifactId:baseArtifactId,kernelHash:baseKernelHash,extraRoots:[]};
 if(!acceptedSecurityRelease&&version!=="0.4.1-rc.1")fail("SECURITY_KERNEL_VERSION_INVALID");
 const bytes=readFileSync(join(core,securityDir,"KERNEL_CANDIDATE.json"));
 const receipt=JSON.parse(bytes);
 if(receipt.schema!=="IWXA_K036_SECURITY_KERNEL_CANDIDATE/1"||
    receipt.artifactId!==securityArtifactId||receipt.baseArtifact!==baseArtifactId||
    receipt.baseArchiveSha256!==baseKernelHash||receipt.kernel!=="0.3.6"||receipt.contract!=="1.3.0"||
    receipt.releaseAccepted!==false||receipt.productionActivation!==false||
    receipt.sourceBuildRun!==47292811013||receipt.sourceCommit!==originalT2||
    receipt.lockSha256!=="40732c294059645d5866b561c1f22cecd87acf25eb6c1f4816ee8e317edd06f5"||
    receipt.runtimeSha256!==securityFilePins["_iwxa/runtime/0.3.6/runtime.js"]||
    !/^[a-f0-9]{64}$/.test(receipt.archiveSha256)||!Array.isArray(receipt.files)||
    receipt.files.length!==4||new Set(receipt.files.map(row=>row.path)).size!==4||
    receipt.files.some(row=>securityFilePins[row.path]!==row.sha256))
  fail("SECURITY_KERNEL_CANDIDATE_IDENTITY");
 if(hash(readFileSync(join(core,securityDir,"package-lock.json")))!==receipt.lockSha256)
  fail("SECURITY_KERNEL_LOCK");
 if(acceptedSecurityRelease){
  const releaseBytes=readFileSync(join(core,securityDir,"KERNEL_RELEASE.json"));
  const release=JSON.parse(releaseBytes);
  if(release.schema!=="IWXA_K036_SECURITY_KERNEL_RELEASE/1"||release.artifactId!==securityReleaseArtifactId||
     release.priorCandidateArtifact!==receipt.artifactId||release.releaseAccepted!==true||release.productionActivation!==false||
     release.acceptanceBasis!=="OWNER_DIRECTED_ENGINEERING_RELEASE"||release.binaryUnchangedFromCandidate!==true||
     release.independentBrowser!=="NOT_ACCEPTED_PARTIAL"||release.archiveSha256!==receipt.archiveSha256||
     release.runtimeSha256!==receipt.runtimeSha256||JSON.stringify(release.files)!==JSON.stringify(receipt.files))
   fail("SECURITY_KERNEL_RELEASE_IDENTITY");
  return {artifactId:release.artifactId,kernelHash:release.archiveSha256,
   extraRoots:[securityDir+"KERNEL_CANDIDATE.json",securityDir+"KERNEL_RELEASE.json",securityDir+"DEPENDENCY_RECEIPT.json",securityDir+"package.json",securityDir+"package-lock.json"],
   fields:{originalKernelReleaseAccepted:true,kernelRuntimeSha256:release.runtimeSha256,
    kernelCandidateReceiptSha256:hash(bytes),kernelReleaseReceiptSha256:hash(releaseBytes),
    acceptanceBasis:release.acceptanceBasis,independentBrowser:release.independentBrowser}};
 }
 return {artifactId:receipt.artifactId,kernelHash:receipt.archiveSha256,
   extraRoots:[securityDir+"KERNEL_CANDIDATE.json",securityDir+"DEPENDENCY_RECEIPT.json",
               securityDir+"package.json",securityDir+"package-lock.json"],
   fields:{originalKernelReleaseAccepted:false,kernelRuntimeSha256:receipt.runtimeSha256,
     kernelCandidateReceiptSha256:hash(bytes)}};
}
export function packagePortablePlatform({output,sourceCommit,qualificationRun}={}){
 if(typeof output!=="string"||!/^[a-f0-9]{40}$/.test(sourceCommit||"")||git("rev-parse","HEAD")!==sourceCommit)
  fail("EXACT_SOURCE_REQUIRED");
 const dest=resolve(output);
 if(inside(repo,dest)||inside(dest,repo)||existsSync(dest))fail("FRESH_EXTERNAL_OUTPUT_REQUIRED");
 if(!Number.isSafeInteger(qualificationRun)||qualificationRun<1)fail("QUALIFICATION_RUN_REQUIRED");
 // Disposable generic build adds the official BLI module and locks WebLLM.
 // All exported authored sources must retain their actual Git bytes.
 const pkg=JSON.parse(readFileSync(join(core,"package.json"),"utf8"));
 const lock=JSON.parse(readFileSync(join(core,"package-lock.json"),"utf8"));
 const version=pkg.version;
 const stable=!version.includes("-rc.");
 const {artifactId,kernelHash,extraRoots,fields={}}=selectPortableKernel(version);
 const kernelFile="qualified-runtime/"+artifactId+".zip";
 if(pkg.name!=="@iwxa/t3-core"||!/^0\.\d+\.\d+(?:-rc\.[1-9]\d*)?$/.test(version)||
    version!==lock.version||version!==lock.packages[""].version||
    pkg.dependencies["@mlc-ai/web-llm"]!=="0.2.87"||lock.packages["node_modules/@mlc-ai/web-llm"]?.version!=="0.2.87")
  fail("VERSION_OR_LOCK");
 const trackedPackage=JSON.parse(git("show","HEAD:packages/t3-core/package.json"));
 if(trackedPackage.version!==version)fail("TRACKED_VERSION");
 if(hash(readFileSync(join(core,kernelFile)))!==kernelHash)fail("ORIGINAL_KERNEL_HASH");
 const roots=["dist",kernelFile,...extraRoots,"integration-sources/bli1",
   "package.json","package-lock.json",
   "docs/t3-consolidation-sources.json",
   "scripts/assemble-signed-control-dist.mjs","scripts/register-t3-local-inference.mjs",
   "scripts/materialize-t3-domain-mode.mjs","scripts/t3-pwa-manifest.mjs",
   "scripts/prepare-t3-one-dist-candidate.mjs","scripts/zip-store.mjs","scripts/real-kernel-e2e.mjs",
   // Original builder dependencies and existing Workflow owner dependencies.
   "scripts/installed-kernel-selection.mjs",
   "scripts/installed-kernel-candidate.mjs",
   "src/foundation/exact-decimal.mjs",
   "src/foundation/quantity-money.mjs",
   "src/foundation/time.mjs",
   "src/foundation/bitemporal.mjs",
   "src/foundation/causal-order.mjs",
   "src/persistence/canonical-codec.mjs",
   "src/persistence/canonical-persistence.mjs",
   "src/modules/base/features/project-process/project-process.mjs",
   "src/modules/base/features/workspace/workspace-project-method.mjs",
   "src/modules/base/features/workspace/workspace-persisted-view-state.mjs",
   "src/modules/base/features/workspace/workspace-view-state-boundary.mjs",
   "src/modules/base/owners/project-process-source-owner.mjs",
   "src/modules/base/owners/project-process-source-contract.mjs",
   "src/modules/base/owners/project-process-method-origin.mjs",
   "src/modules/base/owners/project-process-method-stage-input.mjs",
   "src/modules/base/owners/project-process-method-readback.mjs",
   "src/modules/base/owners/project-process-history.mjs",
   "src/t3","src/factory2/products/domain-completion/independent-browser-witness.mjs",
   "src/factory2/products/domain-completion/qualified-kernel-artifact.json"];
 const entries=[];
 function include(path){
  if(!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(path)||
     path.split("/").some(p=>p==="."||p===".."||p===".git"||p==="node_modules"||p.startsWith(".env"))||
     /\.(gguf|safetensors|onnx|pt|pth|map|log|pem|key)$/i.test(path))fail("FORBIDDEN_FILE");
  const full=join(core,path),st=lstatSync(full);
  if(st.isSymbolicLink())fail("SYMLINK");
  if(st.isDirectory()){
   for(const name of readdirSync(full).sort())include(path+"/"+name);
   return;
  }
  if(!st.isFile())fail("NON_FILE");
  const bytes=readFileSync(full);
  if(!bytes.length)fail("EMPTY_FILE");
  if(!path.startsWith("dist/")&&path!=="package.json"&&path!=="package-lock.json"){
   const tracked=execFileSync("git",["show","HEAD:packages/t3-core/"+path],{cwd:repo,maxBuffer:64*1024*1024});
   if(!tracked.equals(bytes))fail("TRACKED_SOURCE_CHANGED");
  }
  entries.push({name:path,bytes});
 }
 for(const path of roots)include(path);
 if(new Set(entries.map(x=>x.name)).size!==entries.length)fail("DUPLICATE");
 const assets=entries.filter(x=>/^dist\/assets\/.*\.js$/.test(x.name));
 // The compiler may inline a statically imported panel in its parent chunk.
 // Require its actual compiled UI markers together, not a compiler-chosen filename.
 if(assets.filter(x=>/^dist\/assets\/model-worker-[A-Za-z0-9_-]+\.js$/.test(x.name)).length!==1||
    ![
      ["t3-local-inference-panel","t3-d5-model-select","t3-d5-editable-draft"],
      ["t3-publisher-license-panel","publisher-package-preview","publisher-package-admit","publisher-package-recover"]
    ].every(markers=>assets.some(x=>markers.every(marker=>x.bytes.includes(marker))))||
    entries.some(x=>/\/quality-witness-|\/domain-assistant-|\/club-domain-assistant|\/\.vite\//.test(x.name))||
    assets.some(x=>x.bytes.includes("ru.iwxa.club.command.")||x.bytes.includes("__IWXA_T3_QUALITY_WITNESS__")))
  fail("GENERIC_COMPILED_HOST_SCOPE");
 const files=entries.map(x=>({path:x.name,bytes:x.bytes.length,sha256:hash(x.bytes)}))
   .sort((a,b)=>a.path.localeCompare(b.path,"en"));
 const manifest={schema:"IWXA_T3_PORTABLE_PLATFORM_INPUTS/1",version,sourceCommit,
  sourceTree:git("rev-parse","HEAD:packages/t3-core/src"),
  repositoryGitTree:git("rev-parse","HEAD^{tree}"),
  sourcePackageGitTree:git("rev-parse","HEAD:packages/t3-core"),
  webllm:"0.2.87",lockSha256:hash(readFileSync(join(core,"package-lock.json"))),
  originalT2SourceCommit:originalT2,originalKernel:"0.3.6",runtimeContract:"1.3.0",
  originalKernelArtifact:artifactId,...fields,releaseSubject:"LOCAL_BUILD_INPUT_FOR_ONE_PRODUCT_OWNED_FINAL_DIST",
  status:stable?"TECHNOLOGY_QUALIFIED_PORTABLE_INPUTS":"TECHNOLOGY_CANDIDATE_NOT_RELEASED",nativeSignerIncluded:false,modelWeightsIncluded:false,
  installedProductAccepted:false,domainMigrationAutoAuthorized:false,files};
 const bytes=Buffer.from(JSON.stringify(manifest,null,2)+"\n");
 const manifestSha256=hash(bytes);
 const sidecar=Buffer.from(files.map(x=>x.sha256+"  "+x.path).join("\n")+"\n"+manifestSha256+"  t3-platform-inputs.json\n");
 entries.push({name:"t3-platform-inputs.json",bytes},{name:"t3-platform-inputs.sha256",bytes:sidecar});
 if(entries.length>65500||entries.reduce((n,x)=>n+x.bytes.length,0)>256*1024*1024)fail("ARCHIVE_LIMIT");
 mkdirSync(dest,{recursive:true});
 try{
  const zip=join(dest,"platform-inputs.zip");
  writeStoredZip(zip,entries);
  const check=readStoredZip(zip);
  if(check.size!==entries.length||entries.some(x=>!check.get(x.name)?.equals(x.bytes)))fail("ARCHIVE_READBACK");
  const receipt={version,sourceCommit,sourceTree:manifest.sourceTree,
   sourcePackageGitTree:manifest.sourcePackageGitTree,
   repositoryGitTree:manifest.repositoryGitTree,webllm:manifest.webllm,
   lockSha256:manifest.lockSha256,qualificationRun,
   archiveSha256:hash(readFileSync(zip)),manifestSha256,manifestFiles:files.length,
   originalT2SourceCommit:originalT2,kernel:"0.3.6",contract:"1.3.0",kernelArtifact:artifactId,
   kernelArchiveSha256:kernelHash,...fields,status:stable?"TECHNOLOGY_QUALIFIED_DOMAIN_NOT_ACCEPTED":"TECHNOLOGY_CANDIDATE_DOMAIN_NOT_ACCEPTED",
   privateDomainIncluded:false,modelWeightsIncluded:false};
  writeFileSync(join(dest,"candidate-receipt.json"),JSON.stringify(receipt,null,2)+"\n",{flag:"wx"});
  console.log("T3_PORTABLE_PLATFORM_CANDIDATE_PASS "+JSON.stringify(receipt));
  return receipt;
 }catch(e){rmSync(dest,{recursive:true,force:true});throw e;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [output,sourceCommit,run]=process.argv.slice(2);
 if(process.argv.length!==5)fail("USAGE_OUTPUT_SOURCE_RUN");
 packagePortablePlatform({output,sourceCommit,qualificationRun:Number(run)});
}
