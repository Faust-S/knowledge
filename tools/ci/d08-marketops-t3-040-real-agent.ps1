# Exact previously qualified site inputs; real Windows source owner and real domain UI.
# No private logs or archives leave the disposable runner.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $env:GITHUB_WORKSPACE
function Require($ok,[string]$code) { if (-not $ok) { throw $code } }
function GitValue([string]$repo,[string[]]$params) {
    $v=(& git -C $repo @params).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'D08_GIT_IDENTITY_FAILED' }
    return $v
}
$pins=@{domain='d6d4b3d6e7459785da99310d81677f6129eb93c2';site='3420b6796b5140dbdda7abe0a2d48e0986c4e105';assistant='c9d83058f0b84f150379038819f3db7c680ce537';t2='49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7';t3='55bce290ae6ae46504ce3952112d9ec80792b2a3';agent='71d96b74d4f8b445001de82bbe1da40310a5931f'}
foreach ($r in $pins.Keys) { Require ((GitValue $r @('rev-parse','HEAD')) -eq $pins[$r]) 'D08_EXACT_PIN' }
Require ((GitValue 'site' @('rev-parse','HEAD^{tree}')) -eq '27ca617deb84c3d771eb2d4a07bc43838b064bf3') 'D08_SITE_TREE'
Require ((GitValue 'site' @('rev-parse','HEAD^')) -eq '5079402425e833017e6413106536d03ee0c60184') 'D08_SITE_PARENT'
Require ((GitValue 'site' @('rev-parse','HEAD^^^^^')) -eq '41f0345bfb858aceaa424acdabb5e265388f3183') 'D08_EXCHANGE_QUALIFIED_ANCESTOR'
foreach ($path in @('src/lib/russian-business-opening.mjs','t2-site-module/marketops/decision/russian-business-opening.mjs')) {
    Require ((GitValue 'site' @('rev-parse',('HEAD:'+$path))) -eq 'ef09fd6ec48490cef1184950d554777875f4221d') 'D08_EXACT_TAX_SOURCE_BLOB'
}
Require ((GitValue 'domain' @('rev-parse','HEAD:model/russian-business-opening.mjs')) -eq 'ef09fd6ec48490cef1184950d554777875f4221d') 'D08_CANONICAL_TAX_SOURCE_BLOB'
Require ((GitValue 't3' @('rev-parse','HEAD:packages/t3-core')) -eq 'a47dcb97a932a9cc77b8870fdbba87bedd349ab3') 'D08_CORE_TREE'
Require ((GitValue 'agent' @('rev-parse','HEAD^{tree}')) -eq 'a7733d1f6b39d9eb17ee60b65010a08c93ff1433') 'D08_AGENT_TREE'
Require ((GitValue 'agent' @('rev-parse','HEAD:runtime/t3_local_model_share.py')) -eq 'f9b5d9b4582802ce2d019a139f169e8715be9baa') 'D08_AGENT_OWNER_BLOB'
$changed=@(& git -C site diff --name-only HEAD^^^^^ HEAD)
$expected=@('release/CABINET_OPENING_PROVENANCE_RU.md','tests/d08-t3-shared-agent-model-native.py','tests/d08-t3-shared-agent-model.browser.mjs','tests/d08-t3-kernel-support-diagnostics.test.mjs','scripts/prepare-d08-kernel-support.mjs','src/lib/russian-business-opening.mjs','t2-site-module/marketops/decision/russian-business-opening.mjs','src/routes/business.tsx','tests/d08-t3-money-limit-shortcut.test.mjs')
Require ($LASTEXITCODE -eq 0 -and $changed.Count -eq $expected.Count -and @($changed | Where-Object { $expected -cnotcontains $_ }).Count -eq 0) 'D08_ONLY_EXACT_SOURCE_LINK_SHORTCUT_AND_QUALIFICATION_FILES_MAY_CHANGE'
Write-Host 'D08_EXACT_SOURCE_LINK_AND_MODEL_OWNER=PASS'
$site=(Resolve-Path 'site').Path
$agent=(Resolve-Path 'agent').Path
$core=(Resolve-Path 't3/packages/t3-core').Path
$assistant=(Resolve-Path 'assistant').Path
$t2=(Resolve-Path 't2').Path
$env:IWXA_T2_SOURCE_DIR=$t2
$env:IWXA_D08_ORIGINAL_ASSISTANT=$assistant
$env:IWXA_T3_CORE_SOURCE_DIR=$core
$archive=Join-Path $env:RUNNER_TEMP 'd08-platform/platform-inputs.zip'
$hostOut=Join-Path $env:RUNNER_TEMP 'd08-host'
$kernelOut=Join-Path $env:RUNNER_TEMP 'd08-kernel'
$shortTemp=Join-Path $env:RUNNER_TEMP 'd08-t'
New-Item -ItemType Directory -Path $shortTemp | Out-Null
$env:TEMP=$shortTemp
$env:TMP=$shortTemp
$env:TMPDIR=$shortTemp
$script:kernelPhases=@('PREDECESSOR','SUCCESSOR','DEPENDENCIES','ORIGINAL_BUILD','SUPPORT_COPY','EXACT_ZIP','EXACT_STAGE','FINAL_RECEIPT')
$script:stage='START'
$script:markers=@(
 'D08_MODEL_PREVIEW_SERVER=PASS',
 'D08_MODEL_PREVIEW_BROWSER=PASS',
 'D08_MODEL_PREVIEW_PAGE=PASS',
 'D08_MODEL_PREVIEW_BEFORE_WEIGHTS=PASS',
 'D08_MODEL_NATIVE_RESULT_PREVIEW_WITHOUT_MODEL=PASS',
 'D08_MODEL_ORIGINAL_QWEN_READY=PASS',
 'D08_MODEL_EXACT_ORIGIN_CONNECTION=PASS',
 'D08_MODEL_WARM_REAL_RESULT_INFERENCE=PASS',
 'D08_MODEL_SITE_SERVER_STOPPED=PASS',
 'D08_MODEL_COLD_REAL_RESULT_INFERENCE=PASS',
 'D08_MODEL_NO_BROWSER_WEIGHT_DOWNLOAD=PASS',
 'D08_MODEL_ORIGINAL_WEIGHTS_REUSED=PASS'
)
function Gate([string]$Name,[string]$Command,[string[]]$Arguments) {
    $script:stage=$Name
    $log=Join-Path $env:RUNNER_TEMP ('d08-'+$Name+'.log')
    & $Command @Arguments *> $log
    $exitCode=$LASTEXITCODE
    if ($Name -eq 'KERNEL') {
        $lines=@(Get-Content -LiteralPath $log)
        foreach ($phase in $script:kernelPhases) {
            foreach ($state in @('START','PASS','FAIL')) {
                $marker='D08_T3_KERNEL_SUPPORT_PHASE_'+$phase+'='+$state
                if ($lines -ccontains $marker) { Write-Host $marker }
            }
        }
        if ($exitCode -eq 0) {
            foreach ($phase in $script:kernelPhases) {
                Require ($lines -ccontains ('D08_T3_KERNEL_SUPPORT_PHASE_'+$phase+'=PASS')) 'D08_KERNEL_PHASE_RECEIPT_MISSING'
            }
        }
    }
    if ($Name -eq 'REAL_MODEL') {
        $lines=@(Get-Content -LiteralPath $log)
        foreach ($marker in $script:markers) { if ($lines -ccontains $marker) { Write-Host $marker } }
        foreach ($line in $lines) {
            if ($line -cmatch '^D08_MODEL_FAILURE_PHASE=[A-Z_]{3,80}$' -or
                $line -cmatch '^D08_MODEL_FAILURE_STEP=[A-Z_]{3,80}$' -or
                $line -cmatch '^D08_MODEL_FAILURE_CODE=D08_MODEL_[A-Z0-9_]{3,100}$' -or
                $line -cmatch '^D08_MODEL_FAILURE_TYPE=(TimeoutError|ProtocolError|Error|TypeError|OTHER)$' -or
                $line -cmatch '^RuntimeError: D08_MODEL_[A-Z_]{3,80}$') { Write-Host $line }
        }
        if ($exitCode -eq 0) {
            foreach ($marker in $script:markers) { Require ($lines -ccontains $marker) 'D08_MODEL_WITNESS_INCOMPLETE' }
        }
    }
    if ($exitCode -ne 0) {
        # Emit only allowlisted stable build codes, never private stdout or paths.
        $raw=Get-Content -LiteralPath $log -Raw
        $safe=@([regex]::Matches($raw,'\b(?:D08_T3_[A-Z0-9_]{3,100}|MARKETOPS_T2_[A-Z0-9_]{3,100}|FACTORY2_K035_[A-Z0-9_]{3,100}|K035_SUCCESSOR_[A-Z0-9_]{3,100}|T2_QUALIFIED_KERNEL_STAGE_[A-Z0-9_]{3,100}|EXACT_BASE_MISMATCH|OVERLAY_BASE_MISMATCH|SOURCE_SYMLINK|SUCCESSOR_BYTES_MISMATCH|SUCCESSOR_TREE_MISMATCH|OUTPUT_MUST_BE_OUTSIDE_WORKTREE|OUTPUT_ALREADY_EXISTS|SOURCE_PATH_ESCAPE|EXACT_PACKAGE_MISMATCH|PREDECESSOR_AUTHORITY_MISMATCH|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|ERR_INVALID_ARG_VALUE|EAI_AGAIN|ENOTFOUND|ECONNRESET|ENOMEM|ETIMEDOUT|EPERM|ENOENT|EACCES|ENAMETOOLONG|EBUSY|EEXIST|ERESOLVE|EINTEGRITY|ENOSPC|EISDIR|ELIFECYCLE|EIO)\b') | ForEach-Object Value | Sort-Object -Unique | Select-Object -First 30)
        $categories=@{
            NPM_INSTALL_INTERNAL='Exit handler never called|npm (?:ERR!|error) Exit handler'
            VERSION_DRIFT='\[runtime-version\] DRIFT'
            SERVICE_CATALOG='\[build.mjs\] service catalog check failed|service.catalog.{0,60}(?:DRIFT|mismatch)'
            VITE_BUILD='vite build failed|RollupError'
            VALIDATOR_BUNDLE='validator bundle failed'
            OVERLAY_COPY='overlay copy failed'
            RUNTIME_BUNDLE='runtime bundle failed'
            PATH_LENGTH='filename or extension is too long|path too long'
        }
        foreach ($category in $categories.Keys) {
            if ($raw -match $categories[$category]) { Write-Host ('D08_'+$Name+'_CATEGORY='+$category) }
        }
        if ($safe.Count -gt 0) { Write-Host ('D08_'+$Name+'_CODES='+($safe -join ',')) }
        Write-Host ('D08_'+$Name+'=FAIL')
        throw ('D08_GATE_'+$Name)
    }
    Write-Host ('D08_'+$Name+'=PASS')
}
Push-Location $site
try {
    Gate 'ARCHIVE' 'node' @('scripts/t3-platform-inputs.mjs','verify',$archive)
    Gate 'WITNESS_SYNTAX' 'node' @('--check','tests/d08-t3-shared-agent-model.browser.mjs')
    Gate 'PY_WITNESS_SYNTAX' 'python' @('-c','import ast,pathlib; ast.parse(pathlib.Path("tests/d08-t3-shared-agent-model-native.py").read_text(encoding="utf-8"))')
    Gate 'INSTALL' 'npm.cmd' @('ci','--no-audit','--no-fund')
    Gate 'TAX_SOURCE_SITE' 'node' @('--test','tests/russian-business-opening.test.mjs')
    Gate 'MONEY_LIMIT_SHORTCUT' 'node' @('--test','tests/d08-t3-money-limit-shortcut.test.mjs')
    $chrome=@(
        (Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Google/Chrome/Application/chrome.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (-not $chrome) {
        Gate 'CHROME_INSTALL' 'node' @('node_modules/puppeteer/lib/cjs/puppeteer/node/cli.js','browsers','install','chrome')
        $chrome=Get-ChildItem (Join-Path $env:USERPROFILE '.cache/puppeteer') -Filter chrome.exe -Recurse | Select-Object -First 1 -ExpandProperty FullName
    }
    Require ([bool]$chrome) 'D08_CHROME_UNAVAILABLE'
    $env:PUPPETEER_EXECUTABLE_PATH=$chrome
    if (-not (Get-Command openssl -ErrorAction SilentlyContinue)) {
        $env:Path=(Join-Path $env:ProgramFiles 'Git/usr/bin')+';'+$env:Path
    }
    Require ([bool](Get-Command openssl -ErrorAction SilentlyContinue)) 'D08_OPENSSL_UNAVAILABLE'
    Gate 'KERNEL_DIAGNOSTICS' 'node' @('--test','tests/d08-t3-kernel-support-diagnostics.test.mjs')
    # Resolve the one previous failing stage before rebuilding the already qualified Host.
    Gate 'KERNEL' 'npm.cmd' @('run','prepare:t3:kernel','--',$t2,$kernelOut)
    Gate 'HOST' 'npm.cmd' @('run','prepare:t3:host','--',$core,$hostOut,$archive,$assistant)
    Gate 'HOST_VERIFY' 'npm.cmd' @('run','check:t3:host','--',$hostOut)
    Gate 'RETAIN_INPUTS' 'npm.cmd' @('run','retain:t3:inputs','--',$hostOut,$kernelOut,$archive)
    Gate 'RETAIN_READBACK' 'npm.cmd' @('run','check:t3:retained')
    Gate 'DIST' 'npm.cmd' @('run','build')
    Gate 'ZIP' 'python' @('scripts/package-hosting.py','--expected-head','3420b6796b5140dbdda7abe0a2d48e0986c4e105','--output',(Join-Path $env:RUNNER_TEMP 'd08-model-witness.zip'))
    Gate 'AGENT_DEPENDENCIES' 'python' @('-m','pip','install','--disable-pip-version-check','-r',(Join-Path $agent 'requirements-ci.txt'))
    Gate 'REAL_MODEL' 'python' @('tests/d08-t3-shared-agent-model-native.py','--agent',$agent,'--site',$site,'--core',$core)
    Write-Host 'D08_REAL_ORIGINAL_AGENT_ON_MARKETOPS=PASS'
    Write-Host 'D08_PRODUCT_ACCEPTED=false'
} finally {
    Pop-Location
}
