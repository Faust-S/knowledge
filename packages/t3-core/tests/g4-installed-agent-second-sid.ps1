# Original IWXA Agent installed Setup Core under a second REAL Windows SID.
# Public orchestration only: no private source, signer, model output or task
# content is printed or staged outside the runner. This accepts ONLY guest
# native installation, GUI readback and cold launch, never corporate D3.
[CmdletBinding(DefaultParameterSetName='Installed')]
param(
  [Parameter(Mandatory=$true,ParameterSetName='Installed')][string]$Setup,
  [Parameter(Mandatory=$true,ParameterSetName='Installed')][string]$AgentSourceSha,
  [Parameter(ParameterSetName='Installed')][string]$ExpectedKernelIdentity='',
  [Parameter(ParameterSetName='Installed')][string]$ExpectedAgentVersion='',
  [Parameter(Mandatory=$true,ParameterSetName='ProfileOnly')][switch]$ProfileOnly
)
$ErrorActionPreference='Stop'
$phase='PREPARE'
$account=$null
$root=$null
$workerProcess=$null
$nativePid=0
try {
  if([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT){
    throw 'G4_AGENT_GUEST_WINDOWS_REQUIRED'
  }
  if(!$ProfileOnly -and ($AgentSourceSha -cnotmatch '^[a-f0-9]{40}$' -or
     !(Test-Path -LiteralPath $Setup -PathType Leaf))){
    throw 'G4_AGENT_GUEST_ORIGINAL_SETUP_REQUIRED'
  }
  if($ExpectedAgentVersion -and $ExpectedAgentVersion -cnotmatch '^0\.6\.(0|[1-9][0-9]*)$'){
    throw 'G4_AGENT_GUEST_EXPECTED_VERSION_INVALID'
  }
  $managerSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $managerSession=[Diagnostics.Process]::GetCurrentProcess().SessionId
  if($managerSid -notmatch '^S-1-5-21-[0-9-]+$'){
    throw 'G4_AGENT_GUEST_MANAGER_IDENTITY_INVALID'
  }
  $phase='GUEST_WINDOWS_USER'
  $nonce=([guid]::NewGuid().ToString('N')).Substring(0,10)
  $account='iwxag4ag'+$nonce
  $random=New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
  $password=ConvertTo-SecureString (([Convert]::ToBase64String($random))+'Aa1!') -AsPlainText -Force
  $null=New-LocalUser -Name $account -Password $password -Description 'Disposable installed Agent G4 SID fixture' -AccountNeverExpires -PasswordNeverExpires -ErrorAction Stop
  $guestSid=(Get-LocalUser -Name $account -ErrorAction Stop).SID.Value
  if($guestSid -eq $managerSid -or $guestSid -notmatch '^S-1-5-21-[0-9-]+$'){
    throw 'G4_AGENT_GUEST_INDEPENDENT_SID_REQUIRED'
  }
  $phase='GUEST_BUNDLE_SCOPE'
  $root=Join-Path $env:ProgramData ('IWXA-G4-INSTALLED-GUEST-'+$nonce)
  $null=New-Item -ItemType Directory -Path $root -Force
  $acl=Join-Path $env:SystemRoot 'System32\icacls.exe'
  & $acl $root '/inheritance:r' '/grant:r' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' ('*'+$guestSid+':(OI)(CI)M') *> $null
  if($LASTEXITCODE -ne 0){throw 'G4_AGENT_GUEST_BUNDLE_ACL_FAILED'}
  $package=Join-Path $root 'original-setup-core.exe'
  if(!$ProfileOnly){
    Copy-Item -LiteralPath $Setup -Destination $package -ErrorAction Stop
    $originalHash=(Get-FileHash -LiteralPath $Setup -Algorithm SHA256).Hash
    if((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -cne $originalHash){
      throw 'G4_AGENT_GUEST_SETUP_BYTES_CHANGED'
    }
  }
  $request=Join-Path $root 'input.json'
  $candidate=$null
  if($ExpectedKernelIdentity){
    $candidate=Get-Content -LiteralPath $ExpectedKernelIdentity -Raw|ConvertFrom-Json
    if($candidate.schema -cne 'IWXA_T2_KERNEL_CANDIDATE_ARCHIVE/1' -or
       $candidate.releaseAccepted -ne $false -or $candidate.productionActivation -ne $false -or
       $candidate.archiveSha256 -cnotmatch '^[a-f0-9]{64}$'){
      throw 'G4_AGENT_GUEST_EXPECTED_KERNEL_IDENTITY_INVALID'
    }
  }
  [ordered]@{sourceSha=$AgentSourceSha;setup=$package;scope=$root;kernelCandidate=$candidate;expectedVersion=$ExpectedAgentVersion;
    expectedSid=$guestSid;managerSid=$managerSid;caseName=('IWXA-G4-INSTALLED-GUEST-'+$nonce);profileOnly=[bool]$ProfileOnly
  }|ConvertTo-Json -Depth 12 -Compress|Set-Content -LiteralPath $request -Encoding UTF8

  # Executed by the SECOND Windows SID, not the manager. Existing Setup Core
  # CLI is the only installer, product registry owner and uninstaller.
  $script=@'
param([Parameter(Mandatory=$true)][string]$ProofRoot)
$ErrorActionPreference='Stop'
$phase='BEGIN'
$native=$null
$script:setupFailureMode='NONE'
$script:setupFailureCode='NONE'
$script:setupFailurePhase='NONE'
try {
  $request=Get-Content -LiteralPath (Join-Path $ProofRoot 'input.json') -Raw -Encoding UTF8|ConvertFrom-Json
  $setup=[string]$request.setup
  # Setup Core intentionally refuses CommonApplicationData (ProgramData) for
  # every install/data location. ProofRoot is shared ONLY for ephemeral CI
  # receipts; the real installed application belongs to this guest SID.
  $phase='SECOND_SID_PROFILE'
  $user=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $session=[Diagnostics.Process]::GetCurrentProcess().SessionId
  $caseName=Split-Path -Path $ProofRoot -Leaf
  if($user -cne [string]$request.expectedSid -or $user -ceq [string]$request.managerSid -or
     $user -notmatch '^S-1-5-21-[0-9-]+$'){throw 'GUEST_PROFILE_TOKEN_SID_MISMATCH'}
  if($caseName -cnotmatch '^IWXA-G4-INSTALLED-GUEST-[a-f0-9]{10}$' -or
     $caseName -cne [string]$request.caseName){throw 'GUEST_PROFILE_CASE_SCOPE_INVALID'}
  # Use the OS registration for THIS token, not the caller's inherited
  # USERPROFILE and not a guessed C:\Users\<name> directory. LoadUserProfile
  # has to create and load the actual new user's registry hive.
  $profileKey='HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\'+$user
  $hive='Registry::HKEY_USERS\'+$user
  if(!(Test-Path -LiteralPath $profileKey) -or !(Test-Path -LiteralPath $hive)){
    throw 'GUEST_PROFILE_OS_REGISTRATION_MISSING'
  }
  $registered=[Environment]::ExpandEnvironmentVariables([string](Get-ItemProperty -LiteralPath $profileKey -ErrorAction Stop).ProfileImagePath)
  if([string]::IsNullOrWhiteSpace($registered) -or ![IO.Path]::IsPathRooted($registered) -or
     $registered.Contains('%') -or !(Test-Path -LiteralPath $registered -PathType Container)){
    throw 'GUEST_PROFILE_OS_HOME_INVALID'
  }
  $guestHome=[IO.Path]::GetFullPath($registered).TrimEnd('\')
  $env:USERPROFILE=$guestHome
  $drive=[IO.Path]::GetPathRoot($guestHome)
  $env:HOMEDRIVE=$drive.TrimEnd('\')
  $env:HOMEPATH=$guestHome.Substring($env:HOMEDRIVE.Length)
  # A fresh Windows profile may not yet contain the LocalAppData directory.
  # Create is the original Windows Shell known-folder operation. It does not
  # fall back to ProgramData or another user's profile.
  $guestLocal=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData,
    [Environment+SpecialFolderOption]::Create)
  $guestRoaming=[Environment]::GetFolderPath([Environment+SpecialFolder]::ApplicationData,
    [Environment+SpecialFolderOption]::Create)
  if([string]::IsNullOrWhiteSpace($guestLocal)){throw 'GUEST_PROFILE_LOCALAPPDATA_UNAVAILABLE'}
  if([string]::IsNullOrWhiteSpace($guestRoaming)){throw 'GUEST_PROFILE_APPDATA_UNAVAILABLE'}
  $guestLocal=[IO.Path]::GetFullPath($guestLocal).TrimEnd('\')
  $guestRoaming=[IO.Path]::GetFullPath($guestRoaming).TrimEnd('\')
  foreach($dir in @($guestLocal,$guestRoaming)){
    if(!$dir.StartsWith(($guestHome+'\'),[StringComparison]::OrdinalIgnoreCase) -or
       !(Test-Path -LiteralPath $dir -PathType Container)){
      throw 'GUEST_PROFILE_KNOWN_FOLDER_OUTSIDE_HOME'
    }
    # Reject junctions/symlinks along the entire relative path, not just
    # the leaf, so the physical location remains inside this guest profile.
    $cursor=$dir
    while($cursor -ine $guestHome){
      if((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){
        throw 'GUEST_PROFILE_KNOWN_FOLDER_REPARSE'
      }
      $cursor=Split-Path -Path $cursor -Parent
    }
  }
  $shellHome=[Environment]::GetFolderPath([Environment+SpecialFolder]::UserProfile)
  if([string]::IsNullOrWhiteSpace($shellHome) -or
     [IO.Path]::GetFullPath($shellHome).TrimEnd('\') -ine $guestHome){
    throw 'GUEST_PROFILE_SHELL_HOME_MISMATCH'
  }
  $env:LOCALAPPDATA=$guestLocal
  $env:APPDATA=$guestRoaming
  $guestRoot=Join-Path $guestLocal $caseName
  $null=New-Item -ItemType Directory -Path $guestRoot -ErrorAction Stop
  $probe=Join-Path $guestRoot 'profile-owner-probe.txt'
  [IO.File]::WriteAllText($probe,'PROFILE',[Text.UTF8Encoding]::new($false))
  if([IO.File]::ReadAllText($probe) -cne 'PROFILE'){throw 'GUEST_PROFILE_WRITE_READBACK_FAILED'}
  Remove-Item -LiteralPath $probe -Force
  # The same source of paths feeds actual Setup. No product admission bypass.
  $profileProof=[ordered]@{sid=$user;session=$session;status='PROFILE_READY';
    osProfile=$true;knownFolders=$true;guestWrite=$true}
  [IO.File]::WriteAllText((Join-Path $ProofRoot 'guest-profile-ready.json'),
    (ConvertTo-Json $profileProof -Compress),[Text.UTF8Encoding]::new($false))
  if($request.profileOnly -eq $true){
    Remove-Item -LiteralPath $guestRoot -Force
    exit 0
  }
  $program=Join-Path $guestRoot 'application'
  $data=Join-Path $guestRoot 'data'
  $locations=Join-Path $ProofRoot 'locations.json'
  $registry='HKCU:\Software\IWXA\SetupCore\Products\iwxa.personal-agent'
  if(Test-Path -LiteralPath $registry){throw 'GUEST_EXISTING_PRODUCT'}
  function InvokeOriginalSetup([string]$mode,[string]$output,[string]$arg=''){
    $script:setupFailureMode=switch($mode){
      '--inspect-file' {'INSPECT'}
      '--preflight-file' {'PREFLIGHT'}
      '--install-locations-file' {'INSTALL'}
      '--verify-installed-file' {'VERIFY'}
      '--uninstall-file' {'UNINSTALL'}
      default {'UNKNOWN'}
    }
    $argv=if($arg){
      '{0} "{1}" "{2}"' -f $mode,$arg,$output
    }else{
      '{0} "{1}"' -f $mode,$output
    }
    $p=Start-Process -FilePath $setup -ArgumentList $argv -PassThru -WindowStyle Hidden -ErrorAction Stop
    try {
      $exited=$p.WaitForExit(180000)
      $code=if($exited){$p.ExitCode}else{-1}
    }finally{$p.Dispose()}
    if(!(Test-Path -LiteralPath $output -PathType Leaf)){
      throw 'GUEST_SETUP_RECEIPT_MISSING'
    }
    $receipt=Get-Content -LiteralPath $output -Raw -Encoding UTF8|ConvertFrom-Json
    if($receipt.status -ceq 'ERROR'){
      # Setup Core's machine-readable error class is finite and path-free.
      # Never publish its unrestricted raw reason or exception text.
      $reason=[string]$receipt.reason
      $phase=[string]$receipt.installPhase
      if($reason -cmatch '^SETUP_[A-Z0-9_]{3,90}$'){
        $script:setupFailureCode=$reason
      }
      if($phase -cmatch '^[A-Z][A-Z0-9_]{2,45}$'){
        $script:setupFailurePhase=$phase
      }
    }
    if(-not $exited -or $code -ne 0){throw 'GUEST_SETUP_FAILED'}
    return $receipt
  }
  function LaunchNative {
    $exe=Join-Path $program 'desktop\bin\IWXA Personal.exe'
    if(!(Test-Path -LiteralPath $exe -PathType Leaf)){throw 'GUEST_NATIVE_EXE_MISSING'}
    $p=Start-Process -FilePath $exe -WorkingDirectory $program -PassThru -ErrorAction Stop
    for($i=0;$i -lt 160;$i++){
      $p.Refresh()
      if($p.HasExited){throw 'GUEST_NATIVE_WINDOW_EXITED'}
      if($p.MainWindowHandle -ne [IntPtr]::Zero -and
         $p.MainWindowTitle -ceq 'IWXA Personal'){return $p}
      Start-Sleep -Milliseconds 250
    }
    throw 'GUEST_NATIVE_WINDOW_UNAVAILABLE'
  }
  function ConfirmGuestEditor([Diagnostics.Process]$p){
    # A visible HWND precedes the WebView's Core-owned draft restoration.
    # Verify the fresh guest's empty editor on first launch and cold reopen.
    $probe=Join-Path $program 'tools\qualify_setup_core_native_gui.ps1'
    try {
      & $probe -WindowProcessId $p.Id -Mode readback -ExpectedSha256 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' | Out-Null
    }catch{throw 'GUEST_NATIVE_EDITOR_READBACK_FAILED'}
  }
  function StopNative([Diagnostics.Process]$p){
    if($p -eq $null){return}
    $p.Refresh()
    if(-not $p.HasExited){
      if(-not $p.CloseMainWindow()){throw 'GUEST_NATIVE_CLOSE_NOT_ACKNOWLEDGED'}
      # Allow the original WebView2 and local runtime to drain after WM_CLOSE.
      # Still require the *same* original process to exit, never force PASS.
      if(-not $p.WaitForExit(60000)){throw 'GUEST_NATIVE_GRACEFUL_CLOSE_FAILED'}
    }
  }
  $phase='SECOND_SID_SETUP'
  $user=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $session=[Diagnostics.Process]::GetCurrentProcess().SessionId
  $inspect=InvokeOriginalSetup '--inspect-file' (Join-Path $ProofRoot 'identity.json')
  if($inspect.status -cne 'VERIFIED' -or
     $inspect.product -cne 'iwxa.personal-agent' -or
     $inspect.sourceCommit -cne $request.sourceSha -or
     ($request.expectedVersion -and $inspect.version -cne $request.expectedVersion)){
    throw 'GUEST_SIGNED_ORIGINAL_SETUP_IDENTITY_INVALID'
  }
  $pre=InvokeOriginalSetup '--preflight-file' (Join-Path $ProofRoot 'preflight.json')
  if($pre.status -cne 'READY_FOR_FIRST_INSTALL'){throw 'GUEST_SETUP_PREFLIGHT_FAILED'}
  [ordered]@{
    schema='IWXA_SETUP_LOCATIONS/1';programRoot=$program;dataRoot=$data;
    softwareRoot=(Join-Path $guestRoot 'software');
    modelsRoot=(Join-Path $guestRoot 'models');
    cacheRoot=(Join-Path $guestRoot 'cache');startWithWindows=$false
  }|ConvertTo-Json -Compress|Set-Content -LiteralPath $locations -Encoding UTF8
  $installed=InvokeOriginalSetup '--install-locations-file' (Join-Path $ProofRoot 'installed.json') $locations
  if($installed.status -cne 'INSTALLED_NOT_LAUNCHED' -or
     -not (Test-Path -LiteralPath $registry) -or
     !(Test-Path -LiteralPath $program -PathType Container)){
    throw 'GUEST_ORIGINAL_INSTALL_NOT_REGISTERED'
  }
  $verified=InvokeOriginalSetup '--verify-installed-file' (Join-Path $ProofRoot 'verify.json')
  if($verified.status -cne 'OWNED_FILES_VERIFIED' -or
     ($request.expectedVersion -and ($installed.version -cne $request.expectedVersion -or
       $verified.version -cne $request.expectedVersion))){
    throw 'GUEST_SETUP_FILE_VERIFICATION_FAILED'
  }
  # A prior installed Agent can pass GUI/Qwen while shipping the OLD T3.
  # Verify the new company Workspace module is a real installed payload
  # file, not merely a staged CI checkout.
  $companyModules=@(Get-ChildItem -LiteralPath $program -Recurse -File -Filter 'original-company-workspace-persistence.mjs' -ErrorAction Stop)
  if($companyModules.Count -ne 1 -or $companyModules[0].Length -lt 1024){
    throw 'GUEST_ORIGINAL_T3_COMPANY_WORKSPACE_MODULE_MISSING'
  }
  $kernelChecked=$false
  $combinedPayloadChecked=$false
  if($null -ne $request.kernelCandidate){
    $phase='SECOND_SID_INSTALLED_KERNEL_BYTES'
    $candidate=$request.kernelCandidate
    $receipts=@(Get-ChildItem -LiteralPath $program -Recurse -File -Filter 'one-dist-receipt.json' -ErrorAction Stop|
      Where-Object {$_.Directory.Name -ceq 't3-one-core'})
    if($receipts.Count -ne 1){throw 'GUEST_ORIGINAL_KERNEL_RECEIPT_MISSING'}
    $receipt=Get-Content -LiteralPath $receipts[0].FullName -Raw|ConvertFrom-Json
    if($receipt.schema -cne 'iwxa.t3.signed-control-one-dist/1' -or
       $receipt.original_qualified_artifact -ne $null -or
       $receipt.original_kernel_candidate_artifact -cne $candidate.artifactId -or
       $receipt.original_kernel_candidate_archive_sha256 -cne $candidate.archiveSha256 -or
       $receipt.original_kernel_release_accepted -isnot [bool] -or
       $receipt.original_kernel_release_accepted -ne $false -or
       $receipt.original_protected_history_read_registered -ne $true -or
       $receipt.original_protected_history_write_activated -ne $false -or
       $receipt.original_agent_d6_schema_registered -ne $true -or
       $receipt.original_admin_d3_schema_registered -ne $false){
      throw 'GUEST_ORIGINAL_KERNEL_CANDIDATE_MISMATCH'
    }
    $dist=Join-Path $receipts[0].Directory.Parent.FullName 't3-one-dist'
    $expected=@('_iwxa/loader.js','_iwxa/validator.js','_iwxa/current.json','_iwxa/runtime/0.3.6/runtime.js')
    if(@($candidate.files).Count -ne $expected.Count){throw 'GUEST_ORIGINAL_KERNEL_FILE_SET_INVALID'}
    foreach($rel in $expected){
      $rows=@($candidate.files|Where-Object {$_.path -ceq $rel})
      if($rows.Count -ne 1 -or $rows[0].sha256 -cnotmatch '^[a-f0-9]{64}$'){
        throw 'GUEST_ORIGINAL_KERNEL_FILE_SET_INVALID'
      }
      $file=Join-Path $dist $rel
      if(!(Test-Path -LiteralPath $file -PathType Leaf) -or
         (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $rows[0].sha256){
        throw 'GUEST_ORIGINAL_KERNEL_BYTES_CHANGED'
      }
    }
    $kernelChecked=$true
    if($candidate.artifactId -ceq 'iwxa-kernel-k036-protected-history-20261204-candidate.3'){
      $phase='SECOND_SID_COMBINED_CORPORATE_PAYLOAD'
      $packageRoot=$receipts[0].Directory.Parent.FullName
      $manifestPath=Join-Path $packageRoot 'package-manifest.json'
      if(!(Test-Path -LiteralPath $manifestPath -PathType Leaf)){
        throw 'GUEST_COMBINED_PAYLOAD_IDENTITY_INVALID'
      }
      $manifest=Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8|ConvertFrom-Json
      if($manifest.schema -cne 'IWXA_EXPLORER_PACKAGE_MANIFEST/1.0.0' -or
         $manifest.source_commit -cne $request.sourceSha -or
         $manifest.t3_original_one_dist_included -ne $true -or
         $manifest.t3_original_signer_included -ne $true -or
         $manifest.t3_original_kernel_candidate_artifact -cne $candidate.artifactId -or
         $manifest.t3_original_kernel_candidate_archive_sha256 -cne $candidate.archiveSha256 -or
         $manifest.t3_original_kernel_release_accepted -isnot [bool] -or
         $manifest.t3_original_kernel_release_accepted -ne $false){
        throw 'GUEST_COMBINED_PAYLOAD_IDENTITY_INVALID'
      }
      $required=@(
        't3-one-core/src/t3/company-workspace-readback.mjs',
        't3-one-core/src/t3/original-company-workspace-persistence.mjs',
        't3-one-core/src/t3/management-analysis-record.mjs',
        't3-original-owner/interop/company-document-contract.mjs',
        't3-original-owner/interop/company-document-issuer-task.mjs',
        't3-original-owner/interop/management-analysis-admission.mjs',
        't3-original-owner/access-control/original-personal-workspace-owner.mjs',
        'runtime/t3_company_saved_document.py',
        'runtime/t3_original_employee_worker.mjs',
        'runtime/t3_original_transfer_readback.mjs'
      )
      foreach($rel in $required){
        $rows=@($manifest.files|Where-Object {$_.path -ceq $rel})
        $file=Join-Path $packageRoot $rel
        if($rows.Count -ne 1 -or $rows[0].sha256 -cnotmatch '^[a-f0-9]{64}$' -or
           !(Test-Path -LiteralPath $file -PathType Leaf) -or
           (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $rows[0].sha256){
          throw 'GUEST_COMBINED_PAYLOAD_FILE_MISMATCH'
        }
      }
      if(Test-Path -LiteralPath (Join-Path $dist '_iwxa/protected-project-process-activation.json')){
        throw 'GUEST_COMBINED_PAYLOAD_ACTIVATION_FORBIDDEN'
      }
      $combinedPayloadChecked=$true
    }
  }
  $phase='SECOND_SID_NATIVE_FIRST_GUI'
  $native=LaunchNative
  ConfirmGuestEditor $native
  StopNative $native
  $native=$null
  $phase='SECOND_SID_NATIVE_COLD_GUI'
  $native=LaunchNative
  ConfirmGuestEditor $native
  $reply=[ordered]@{sid=$user;session=$session;pid=$native.Id;
    coldHwnd=[int64]$native.MainWindowHandle;kernelCandidateVerified=$kernelChecked;combinedPayloadVerified=$combinedPayloadChecked}
  [IO.File]::WriteAllText((Join-Path $ProofRoot 'ui-ready.json'),
    (ConvertTo-Json $reply -Compress),[Text.UTF8Encoding]::new($false))
  $ack=Join-Path $ProofRoot 'manager-uia-confirmed'
  $observed=$false
  for($i=0;$i -lt 200;$i++){
    if(Test-Path -LiteralPath $ack){$observed=$true;break}
    Start-Sleep -Milliseconds 250
  }
  if(-not $observed){throw 'GUEST_MANAGER_UIA_ACK_MISSING'}
  StopNative $native
  $native=$null
  $phase='SECOND_SID_UNINSTALL'
  $marker=Join-Path $data 'guest-data-preservation.fixture'
  [IO.File]::WriteAllText($marker,'PRESERVE',[Text.UTF8Encoding]::new($false))
  $uninstall=InvokeOriginalSetup '--uninstall-file' (Join-Path $ProofRoot 'uninstall.json')
  if($uninstall.status -cne 'UNINSTALLED_USER_DATA_PRESERVED' -or
     (Test-Path -LiteralPath $registry) -or
     !(Test-Path -LiteralPath $marker -PathType Leaf) -or
     [IO.File]::ReadAllText($marker) -cne 'PRESERVE'){
    throw 'GUEST_UNINSTALL_OR_DATA_PRESERVATION_FAILED'
  }
  [IO.File]::WriteAllText((Join-Path $ProofRoot 'guest-finished.json'),
    (ConvertTo-Json ([ordered]@{status='PASS';sid=$user;sourceSha=$request.sourceSha;
      originalSetup=$true;nativeGuiCold=$true;uninstallPreservedData=$true;
      kernelCandidateVerified=$kernelChecked;combinedPayloadVerified=$combinedPayloadChecked
    }) -Compress),[Text.UTF8Encoding]::new($false))
} catch {
  $allowed=@('GUEST_EXISTING_PRODUCT','GUEST_SETUP_FAILED','GUEST_SETUP_RECEIPT_MISSING',
    'GUEST_NATIVE_EXE_MISSING','GUEST_NATIVE_WINDOW_EXITED',
    'GUEST_NATIVE_WINDOW_UNAVAILABLE','GUEST_NATIVE_CLOSE_NOT_ACKNOWLEDGED',
    'GUEST_NATIVE_GRACEFUL_CLOSE_FAILED','GUEST_NATIVE_EDITOR_READBACK_FAILED','GUEST_SIGNED_ORIGINAL_SETUP_IDENTITY_INVALID',
    'GUEST_SETUP_PREFLIGHT_FAILED','GUEST_ORIGINAL_INSTALL_NOT_REGISTERED',
    'GUEST_SETUP_FILE_VERIFICATION_FAILED','GUEST_MANAGER_UIA_ACK_MISSING',
    'GUEST_UNINSTALL_OR_DATA_PRESERVATION_FAILED',
    'GUEST_LOCAL_USER_PROFILE_INVALID','GUEST_PROFILE_TOKEN_SID_MISMATCH','GUEST_PROFILE_CASE_SCOPE_INVALID',
    'GUEST_PROFILE_OS_REGISTRATION_MISSING','GUEST_PROFILE_OS_HOME_INVALID',
    'GUEST_PROFILE_LOCALAPPDATA_UNAVAILABLE','GUEST_PROFILE_APPDATA_UNAVAILABLE',
    'GUEST_PROFILE_KNOWN_FOLDER_OUTSIDE_HOME','GUEST_PROFILE_KNOWN_FOLDER_REPARSE',
    'GUEST_PROFILE_SHELL_HOME_MISMATCH','GUEST_PROFILE_WRITE_READBACK_FAILED',
    'GUEST_ORIGINAL_KERNEL_RECEIPT_MISSING',
    'GUEST_ORIGINAL_KERNEL_CANDIDATE_MISMATCH','GUEST_ORIGINAL_KERNEL_FILE_SET_INVALID',
    'GUEST_ORIGINAL_KERNEL_BYTES_CHANGED','GUEST_COMBINED_PAYLOAD_IDENTITY_INVALID',
    'GUEST_COMBINED_PAYLOAD_FILE_MISMATCH','GUEST_COMBINED_PAYLOAD_ACTIVATION_FORBIDDEN')
  $reason=[string]$_.Exception.Message
  if($reason -cnotin $allowed){$reason='GUEST_UNKNOWN'}
  [IO.File]::WriteAllText((Join-Path $ProofRoot 'guest-failure.json'),
    (ConvertTo-Json ([ordered]@{
      phase=$phase;code=$reason;setupMode=$script:setupFailureMode;
      setupReason=$script:setupFailureCode;setupPhase=$script:setupFailurePhase
    }) -Compress),
    [Text.UTF8Encoding]::new($false))
  exit 1
} finally {
  if($native){
    try{
      $native.Refresh()
      if(-not $native.HasExited){Stop-Process -Id $native.Id -Force -ErrorAction SilentlyContinue}
    }catch{}
  }
}
'@
  $runner=Join-Path $root 'second-user-runner.ps1'
  [IO.File]::WriteAllText($runner,$script,[Text.UTF8Encoding]::new($false))
  $phase='SECOND_SID_ORIGINAL_INSTALL_GUI_COLD'
  $qualified=$env:COMPUTERNAME+'\'+$account
  $credential=[Management.Automation.PSCredential]::new($qualified,$password)
  $powershell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $args='-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$runner+'" -ProofRoot "'+$root+'"'
  $workerProcess=Start-Process -FilePath $powershell -ArgumentList $args -Credential $credential -LoadUserProfile -PassThru -WindowStyle Hidden -ErrorAction Stop
  $uiReady=Join-Path $root 'ui-ready.json'
  $failed=Join-Path $root 'guest-failure.json'
  $phase='SECOND_SID_PROFILE_READBACK'
  $profileReady=Join-Path $root 'guest-profile-ready.json'
  $profileObserved=$false
  for($i=0;$i -lt 180;$i++){
    if(Test-Path -LiteralPath $failed){throw 'G4_AGENT_GUEST_ORIGINAL_NATIVE_CHILD_FAILED'}
    if(Test-Path -LiteralPath $profileReady){$profileObserved=$true;break}
    Start-Sleep -Milliseconds 500
  }
  if(!$profileObserved){throw 'G4_AGENT_GUEST_PROFILE_RECEIPT_TIMEOUT'}
  $proof=Get-Content -LiteralPath $profileReady -Raw -Encoding UTF8|ConvertFrom-Json
  if($proof.status -cne 'PROFILE_READY' -or $proof.sid -cne $guestSid -or
     $proof.sid -ceq $managerSid -or $proof.session -ne $managerSession -or
     @('osProfile','knownFolders','guestWrite'|Where-Object {
       $proof.$_ -isnot [bool] -or $proof.$_ -ne $true}).Count -ne 0){
    throw 'G4_AGENT_GUEST_PROFILE_RECEIPT_INVALID'
  }
  Write-Output 'G4_AGENT_GUEST_ORIGINAL_WINDOWS_PROFILE_PASS'
  if($ProfileOnly){
    if(!$workerProcess.WaitForExit(30000) -or $workerProcess.ExitCode -ne 0){
      throw 'G4_AGENT_GUEST_PROFILE_ONLY_EXIT_FAILED'
    }
    Write-Output 'G4_AGENT_GUEST_PROFILE_ONLY_PASS'
    return
  }
  $phase='SECOND_SID_ORIGINAL_INSTALL_GUI_COLD'
  $observed=$false
  # Setup inspect, preflight, install, verify, launch and cold restart have
  # separate bounded waits. The old aggregate 170s was shorter than a
  # single installer timeout. Retain a finite aggregate bound.
  for($i=0;$i -lt 1440;$i++){
    if(Test-Path -LiteralPath $failed){throw 'G4_AGENT_GUEST_ORIGINAL_NATIVE_CHILD_FAILED'}
    if(Test-Path -LiteralPath $uiReady){$observed=$true;break}
    Start-Sleep -Milliseconds 500
  }
  if(-not $observed){throw 'G4_AGENT_GUEST_GUI_RECEIPT_TIMEOUT'}
  $ready=Get-Content -LiteralPath $uiReady -Raw -Encoding UTF8|ConvertFrom-Json
  if($ready.sid -cne $guestSid -or $ready.sid -ceq $managerSid -or
     $ready.session -ne $managerSession -or
     [int]$ready.pid -le 0){
    throw 'G4_AGENT_GUEST_NATIVE_PROCESS_NOT_SECOND_SID'
  }
  if($ExpectedKernelIdentity -and
     ($ready.kernelCandidateVerified -isnot [bool] -or $ready.kernelCandidateVerified -ne $true)){
    throw 'G4_AGENT_GUEST_KERNEL_BYTES_NOT_ATTESTED'
  }
  $combinedRequired=$null -ne $candidate -and $candidate.artifactId -ceq 'iwxa-kernel-k036-protected-history-20261204-candidate.3'
  if($combinedRequired -and ($ready.combinedPayloadVerified -isnot [bool] -or $ready.combinedPayloadVerified -ne $true)){
    throw 'G4_AGENT_GUEST_COMBINED_PAYLOAD_NOT_ATTESTED'
  }
  $nativePid=[int]$ready.pid
  $running=Get-Process -Id $nativePid -ErrorAction Stop
  if($running.SessionId -ne $managerSession -or
     $running.MainWindowHandle -eq [IntPtr]::Zero -or
     [int64]$running.MainWindowHandle -ne [int64]$ready.coldHwnd){
    throw 'G4_AGENT_GUEST_INSTALLED_NATIVE_WINDOW_CHANGED'
  }
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes -ErrorAction Stop
  $window=[Windows.Automation.AutomationElement]::FromHandle($running.MainWindowHandle)
  if($null -eq $window -or $window.Current.ProcessId -ne $nativePid){
    throw 'G4_AGENT_GUEST_NATIVE_CROSS_SID_UIA_FAILED'
  }
  [IO.File]::WriteAllText((Join-Path $root 'manager-uia-confirmed'),'OK',[Text.UTF8Encoding]::new($false))
  $phase='SECOND_SID_UNINSTALL_PRESERVE_READBACK'
  $done=Join-Path $root 'guest-finished.json'
  $completed=$false
  for($i=0;$i -lt 180;$i++){
    if(Test-Path -LiteralPath $failed){throw 'G4_AGENT_GUEST_ORIGINAL_NATIVE_CHILD_FAILED'}
    if(Test-Path -LiteralPath $done){$completed=$true;break}
    Start-Sleep -Milliseconds 400
  }
  if(-not $completed){throw 'G4_AGENT_GUEST_PRESERVATION_RECEIPT_TIMEOUT'}
  $result=Get-Content -LiteralPath $done -Raw -Encoding UTF8|ConvertFrom-Json
  # The ORIGINAL guest writer must emit typed JSON booleans ($true), not
  # PowerShell barewords (string "true"). Preserve exact identity comparison.
  $finalFailure=if($result.status -cne 'PASS'){
    'STATUS'
  }elseif($result.sid -cne $guestSid){
    'WINDOWS_SID'
  }elseif($result.sourceSha -cne $AgentSourceSha){
    'EXACT_AGENT_SOURCE'
  }elseif(($result.originalSetup -isnot [bool]) -or $result.originalSetup -cne $true){
    'ORIGINAL_SETUP_TYPED_BOOL'
  }elseif(($result.nativeGuiCold -isnot [bool]) -or $result.nativeGuiCold -cne $true){
    'NATIVE_COLD_TYPED_BOOL'
  }elseif(($result.uninstallPreservedData -isnot [bool]) -or $result.uninstallPreservedData -cne $true){
    'PRESERVED_DATA_TYPED_BOOL'
  }elseif($ExpectedKernelIdentity -and
    (($result.kernelCandidateVerified -isnot [bool]) -or $result.kernelCandidateVerified -cne $true)){
    'EXACT_KERNEL_BYTES'
  }elseif($combinedRequired -and (($result.combinedPayloadVerified -isnot [bool]) -or $result.combinedPayloadVerified -ne $true)){
    'COMBINED_CORPORATE_PAYLOAD'
  }else{'NONE'}
  if($finalFailure -cne 'NONE'){
    # Fixed finite enum only; never publish SID, key, path or source bytes.
    Write-Output ('G4_AGENT_GUEST_FINAL_RECEIPT_FAILURE_CLASS '+$finalFailure)
    throw 'G4_AGENT_GUEST_ORIGINAL_SETUP_FINAL_RECEIPT_INVALID'
  }
  Write-Output 'G4_AGENT_INSTALLED_GUEST_SECOND_WINDOWS_SID_PASS'
  Write-Output 'G4_AGENT_INSTALLED_GUEST_ORIGINAL_SETUP_CORE_PASS'
  Write-Output 'G4_AGENT_INSTALLED_GUEST_NATIVE_GUI_COLD_UIA_PASS'
  Write-Output 'G4_AGENT_INSTALLED_GUEST_UNINSTALL_PRESERVE_PASS'
  if($ExpectedKernelIdentity){Write-Output 'G4_AGENT_INSTALLED_GUEST_EXACT_UNACCEPTED_KERNEL_BYTES_PASS'}
  if($combinedRequired){Write-Output 'G4_AGENT_INSTALLED_GUEST_COMBINED_CORPORATE_PAYLOAD_PASS'}
  Write-Output 'G4_AGENT_INSTALLED_GUEST_NOT_CORPORATE_ACCEPT_APPLY'
} catch {
  $reason=[string]$_.Exception.Message
  $allowed=@('G4_AGENT_GUEST_WINDOWS_REQUIRED','G4_AGENT_GUEST_ORIGINAL_SETUP_REQUIRED',
    'G4_AGENT_GUEST_MANAGER_IDENTITY_INVALID','G4_AGENT_GUEST_INDEPENDENT_SID_REQUIRED',
    'G4_AGENT_GUEST_BUNDLE_ACL_FAILED','G4_AGENT_GUEST_SETUP_BYTES_CHANGED',
    'G4_AGENT_GUEST_ORIGINAL_NATIVE_CHILD_FAILED','G4_AGENT_GUEST_GUI_RECEIPT_TIMEOUT',
    'G4_AGENT_GUEST_PROFILE_RECEIPT_TIMEOUT','G4_AGENT_GUEST_PROFILE_RECEIPT_INVALID','G4_AGENT_GUEST_PROFILE_ONLY_EXIT_FAILED',
    'G4_AGENT_GUEST_NATIVE_PROCESS_NOT_SECOND_SID',
    'G4_AGENT_GUEST_INSTALLED_NATIVE_WINDOW_CHANGED',
    'G4_AGENT_GUEST_NATIVE_CROSS_SID_UIA_FAILED',
    'G4_AGENT_GUEST_PRESERVATION_RECEIPT_TIMEOUT',
    'G4_AGENT_GUEST_ORIGINAL_SETUP_FINAL_RECEIPT_INVALID',
    'G4_AGENT_GUEST_EXPECTED_KERNEL_IDENTITY_INVALID','G4_AGENT_GUEST_KERNEL_BYTES_NOT_ATTESTED')
  if($reason -cnotin $allowed){$reason='G4_AGENT_GUEST_UNCLASSIFIED'}
  Write-Output ('G4_AGENT_GUEST_FAILURE_PHASE '+$phase)
  Write-Output ('G4_AGENT_GUEST_FAILURE_CODE '+$reason)
  if($root){
    $failed=Join-Path $root 'guest-failure.json'
    if(Test-Path -LiteralPath $failed){
      try {
        $row=Get-Content -LiteralPath $failed -Raw -Encoding UTF8|ConvertFrom-Json
        if([string]$row.phase -cmatch '^[A-Z][A-Z0-9_]{2,70}$'){
          Write-Output ('G4_AGENT_GUEST_CHILD_FAILURE_PHASE '+$row.phase)
        }
        if([string]$row.code -cmatch '^GUEST_[A-Z0-9_]{4,90}$'){
          Write-Output ('G4_AGENT_GUEST_CHILD_FAILURE_CODE '+$row.code)
        }
        if([string]$row.setupMode -cin @('INSPECT','PREFLIGHT','INSTALL','VERIFY','UNINSTALL')){
          Write-Output ('G4_AGENT_GUEST_SETUP_FAILURE_MODE '+$row.setupMode)
        }
        if([string]$row.setupReason -cmatch '^SETUP_[A-Z0-9_]{3,90}$'){
          Write-Output ('G4_AGENT_GUEST_SETUP_FAILURE_REASON '+$row.setupReason)
        }
        if([string]$row.setupPhase -cmatch '^[A-Z][A-Z0-9_]{2,45}$' -and
           [string]$row.setupPhase -cne 'NONE'){
          Write-Output ('G4_AGENT_GUEST_SETUP_FAILURE_PHASE '+$row.setupPhase)
        }
      }catch{}
    }
  }
  throw 'G4_AGENT_GUEST_INSTALLED_ACCEPTANCE_FAILED'
} finally {
  if($nativePid -gt 0){Stop-Process -Id $nativePid -Force -ErrorAction SilentlyContinue}
  if($workerProcess){
    try {
      $workerProcess.Refresh()
      if(-not $workerProcess.HasExited){
        Stop-Process -Id $workerProcess.Id -Force -ErrorAction SilentlyContinue
      }
    }catch{}
  }
  if($account){Remove-LocalUser -Name $account -ErrorAction SilentlyContinue}
  if($root){Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue}
}
