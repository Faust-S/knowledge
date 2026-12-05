# Installed pair preflight; not the signed Task/document/result end-to-end test.
# Run only after both original Setup Core builders succeeded on the same runner.
# The existing installed Windows witnesses remain the owners of all GUI actions.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$CenterRoot,
  [Parameter(Mandatory=$true)][string]$OriginalT3Root,
  [Parameter(Mandatory=$true)][string]$AgentSetup,
  [Parameter(Mandatory=$true)][string]$ExpectedCenterSha,
  [Parameter(Mandatory=$true)][string]$ExpectedT3Sha,
  [Parameter(Mandatory=$true)][string]$ExpectedAgentSha,
  [Parameter(Mandatory=$true)][string]$ExpectedKernelIdentity
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
foreach($sha in @($ExpectedCenterSha,$ExpectedT3Sha,$ExpectedAgentSha)){
  if($sha -cnotmatch '^[a-f0-9]{40}$'){throw 'ADMIN06_INSTALLED_PAIR_SOURCE_PIN_INVALID'}
}
if(!(Test-Path -LiteralPath $AgentSetup -PathType Leaf) -or
   !(Test-Path -LiteralPath $ExpectedKernelIdentity -PathType Leaf)){
  throw 'ADMIN06_INSTALLED_PAIR_ORIGINAL_INPUTS_REQUIRED'
}
$candidate=Get-Content -LiteralPath $ExpectedKernelIdentity -Raw|ConvertFrom-Json
if($candidate.schema -cne 'IWXA_T2_KERNEL_CANDIDATE_ARCHIVE/1' -or
   $candidate.artifactId -cne 'iwxa-kernel-k036-protected-history-20261204-candidate.3' -or
   $candidate.archiveSha256 -cne 'fe04ed17c7f7caf3354e3e576224b8693df2df699e22b83e30643c665375365e' -or
   $candidate.releaseAccepted -isnot [bool] -or $candidate.releaseAccepted -ne $false -or
   $candidate.productionActivation -isnot [bool] -or $candidate.productionActivation -ne $false){
  throw 'ADMIN06_INSTALLED_PAIR_COMBINED_KERNEL_REQUIRED'
}
$registry='HKCU:\Software\IWXA\SetupCore\Products\iwxa.admin-center'
if(Test-Path -LiteralPath $registry){throw 'ADMIN06_INSTALLED_PAIR_CLEAN_CENTER_REQUIRED'}
$agentHash=(Get-FileHash -LiteralPath $AgentSetup -Algorithm SHA256).Hash
& (Join-Path $PSScriptRoot 'g4-installed-original-center-smoke.ps1') -CenterRoot $CenterRoot -OriginalT3Root $OriginalT3Root -ExpectedCenterSha $ExpectedCenterSha -ExpectedT3Sha $ExpectedT3Sha -ExpectedKernelIdentity $ExpectedKernelIdentity
$installRoot=[string](Get-ItemProperty -LiteralPath $registry).InstallLocation
if(!$installRoot -or !(Test-Path -LiteralPath (Join-Path $installRoot 'iwxa-admin-center.exe') -PathType Leaf)){
  throw 'ADMIN06_INSTALLED_PAIR_CENTER_REGISTRY_RECEIPT_MISSING'
}
& (Join-Path $PSScriptRoot 'g4-installed-original-center-first-use.ps1') -InstallRoot $installRoot
Write-Host 'ADMIN06_INSTALLED_PAIR_CENTER_ORIGINAL_OWNER_FIRST_USE=PASS'
if((Get-FileHash -LiteralPath $AgentSetup -Algorithm SHA256).Hash -cne $agentHash){
  throw 'ADMIN06_INSTALLED_PAIR_AGENT_SETUP_CHANGED'
}
& (Join-Path $PSScriptRoot 'g4-installed-agent-second-sid.ps1') -Setup $AgentSetup -AgentSourceSha $ExpectedAgentSha -ExpectedAgentVersion '0.6.11' -ExpectedKernelIdentity $ExpectedKernelIdentity
Write-Host 'ADMIN06_INSTALLED_PAIR_AGENT_SECOND_SID=PASS'
Write-Host 'ADMIN06_INSTALLED_PAIR_PREFLIGHT=PASS'
Write-Host 'ADMIN06_INSTALLED_THREE_PROFILE_DOCUMENT_CYCLE=NOT_RUN'
Write-Host 'ADMIN06_INSTALLED_RESULT_ACCEPT_APPLY=NOT_RUN'
Write-Host 'ADMIN06_PRODUCTION_ACTIVATION=FALSE'
