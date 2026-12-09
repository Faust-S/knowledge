// Installer identity for narrow final product qualification, not a release.
// This module gives no capability to the Workspace or native relay.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import {
  assertQualificationKernelCandidate,
  COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,
} from './installed-kernel-candidate.mjs';
const sha = bytes=>createHash('sha256').update(bytes).digest('hex');
const deny = code=>{throw Object.assign(Error(code),{code});};
const check=(condition,code)=>{if(!condition)deny(code);};
const finalChecks=['installedCandidateMethodRoute','coldNativeRecovery','installedMethodHistory',
                   'installedInterruptedProtectedWriteRecovery','independentFinalProductAcceptance'];

// Reuse the exact existing bound owner receipt; a plain flag, a release
// receipt, or the candidate identity by itself cannot qualify anything.
export function assertIsolatedKernelReceiptScope(receipt) {
  check(receipt?.publicationAuthorized===false&&receipt.bindingEffect?.writesAuthorizedNow===false&&
    receipt.bindingEffect?.qualificationHarnessPersistent===false&&
    receipt.bindingEffect?.commonResultAcceptanceWrites==='FORBIDDEN'&&
    Array.isArray(receipt.finalInstalledQualificationRequired)&&
    receipt.finalInstalledQualificationRequired.length===finalChecks.length&&
    finalChecks.every((name,index)=>receipt.finalInstalledQualificationRequired[index]===name)&&
    receipt.currentT3Subject?.kernelArtifactId===COMBINED_PROTECTED_SECURITY_CANDIDATE_ARTIFACT,
    'T3_PROTECTED_ISOLATED_OWNER_SCOPE_REQUIRED');
}

// Strictly a path within the disposable run. Do not dereference junctions,
// symlinks, or an arbitrary application/profile exposed by the host.
export function assertIsolatedKernelPaths(temporaryRoot, sandboxPath, distPath, archivePath) {
  const dir=(raw,code)=>{
    check(typeof raw==='string'&&isAbsolute(raw)&&resolve(raw)===raw,code);
    const s=lstatSync(raw);
    check(s.isDirectory()&&!s.isSymbolicLink()&&realpathSync(raw)===raw,code);
    return raw;
  };
  const temp=dir(temporaryRoot,'T3_PROTECTED_ISOLATED_TEMP_INVALID');
  const sandbox=dir(sandboxPath,'T3_PROTECTED_ISOLATED_SANDBOX_INVALID');
  const name=relative(temp,sandbox);
  check(!name.includes(sep)&&/^iwxa-agent-method-qa-[a-f0-9]{16,64}$/.test(name),
    'T3_PROTECTED_ISOLATED_SANDBOX_INVALID');
  const dist=dir(distPath,'T3_PROTECTED_ISOLATED_DIST_INVALID');
  const distRelative=relative(sandbox,dist);
  check(distRelative==='kernel-input'||distRelative===['application','t3-one-dist'].join(sep),
    'T3_PROTECTED_ISOLATED_DIST_INVALID');
  if(distRelative!=='kernel-input'){
    const application=resolve(sandbox,'application');
    dir(application,'T3_PROTECTED_ISOLATED_DIST_INVALID');
  }
  check(typeof archivePath==='string'&&isAbsolute(archivePath)&&
    relative(sandbox,archivePath)==='kernel-candidate.zip'&&resolve(archivePath)===archivePath,
    'T3_PROTECTED_ISOLATED_ARCHIVE_INVALID');
  const archive=lstatSync(archivePath);
  check(archive.isFile()&&!archive.isSymbolicLink()&&realpathSync(archivePath)===archivePath&&
    archive.size>0&&archive.size<64*1024*1024,'T3_PROTECTED_ISOLATED_ARCHIVE_INVALID');
  return {dist,archive:archivePath};
}

export function assertIsolatedProtectedKernelInput({sandboxRoot,kernelDist,kernelArchive,activationReceipt}={}) {
  // A separate one-time, official Windows job must be selected. This is
  // not the production selector or a general-purpose local override.
  const env=process.env;
  check(process.platform==='win32'&&env.GITHUB_REPOSITORY==='Faust-S/Center'&&
    env.GITHUB_ACTIONS==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'&&
    /^refs\/heads\/ci\/once\/agent067-protected-history\/[a-f0-9]{40}$/.test(env.GITHUB_REF??'')&&
    env.GITHUB_RUN_ATTEMPT==='1','T3_PROTECTED_ISOLATED_CENTER_WINDOWS_REQUIRED');
  assertIsolatedKernelReceiptScope(activationReceipt);
  const entry=assertIsolatedKernelPaths(env.RUNNER_TEMP,sandboxRoot,kernelDist,kernelArchive);
  const selected=assertQualificationKernelCandidate(entry.dist,activationReceipt.currentT3Subject.kernelArtifactId);
  check(selected.releaseAccepted===false&&selected.productionActivation===false&&
    selected.archiveSha256===activationReceipt.currentT3Subject.kernelArchiveSha256&&
    sha(readFileSync(entry.archive))===selected.archiveSha256&&
    selected.files.find(row=>row.path==='_iwxa/runtime/0.3.6/runtime.js')?.sha256===
      activationReceipt.currentT3Subject.kernelRuntimeSha256,'T3_PROTECTED_ISOLATED_ARCHIVE_IDENTITY_INVALID');
  return Object.freeze({...selected,deliveryScope:'FINAL_PRODUCT_QUALIFICATION_ONLY'});
}
