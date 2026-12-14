# Instrumented read-only refusal observation; never production census proof.
# Run as a fresh normal-token x64
# Windows PowerShell 5.1 process with -NoProfile -NonInteractive -File.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$ExpectedHead, [string]$RepoRoot)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest
$reviewedSourceHead = '2f8d07f09119a7e84e3ae08889ea1191e94bb010'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$specs = @(
    [pscustomobject]@{path='scripts/windows/run-vr-resource-governor.ps1';bytes=111168;blob='b20f5b7742be28b2e4e518930184468ed54c453f';sha256='5f0221060c0f079d77158d52866ba6f6c3ffef75a46271ace543f5001976bbee';names=@('Get-GovernorNativeMetadataApiV1','Read-GovernorNativeCommandV1','Assert-GovernorCensusDeadlineV1','Get-GovernorOpaquePowerShellRowV1')},
    [pscustomobject]@{path='scripts/windows/run-sovereign-commander-hidden.ps1';bytes=70825;blob='44704e7ca773c6da95b5898f275dbe3d13a486ac';sha256='11302fee747b02422dc6c2fb8fce5f5142e2bc535bffbb228d72f35751b1086e';names=@('Get-VrResourceGovernorProcesses','Test-VrResourceGovernorProcessIdentity')}
)
function Get-WitnessHash([byte[]]$Bytes, [string]$Algorithm='SHA256') {
    $hash = [Security.Cryptography.HashAlgorithm]::Create($Algorithm)
    try { return ([BitConverter]::ToString($hash.ComputeHash($Bytes))).Replace('-','').ToLowerInvariant() }
    finally { $hash.Dispose() }
}
function Read-WitnessBytes([string]$Path, [int]$Maximum) {
    $info = [IO.FileInfo]::new($Path)
    if (-not $info.Exists -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $info.Length -gt $Maximum) { throw 'FILE_UNPROVEN' }
    $stream = [IO.FileStream]::new($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try {
        if ($stream.Length -gt $Maximum) { throw 'FILE_UNPROVEN' }
        $bytes = [byte[]]::new([int]$stream.Length); $offset = 0
        while ($offset -lt $bytes.Length) {
            $read = $stream.Read($bytes,$offset,$bytes.Length-$offset)
            if ($read -le 0) { throw 'FILE_UNPROVEN' }
            $offset += $read
        }
        if ($stream.ReadByte() -ne -1 -or $stream.Length -ne $bytes.Length) { throw 'FILE_UNPROVEN' }
        return ,$bytes
    } finally { $stream.Dispose() }
}
function Read-WitnessHead {
    $result = [ordered]@{head=$null;onMain=$false;readable=$false}
    try {
        $text = $utf8.GetString((Read-WitnessBytes (Join-Path $repoRoot '.git\HEAD') 512)).Trim()
        if ($text -ceq 'ref: refs/heads/main') {
            $result.onMain = $true
            $text = $utf8.GetString((Read-WitnessBytes (Join-Path $repoRoot '.git\refs\heads\main') 512)).Trim()
        }
        if ($text -cmatch '^[a-f0-9]{40}$') { $result.head=$text; $result.readable=$true }
    } catch { }
    return [pscustomobject]$result
}
function Read-WitnessSources {
    foreach ($spec in $specs) {
        $text = $null
        $evidence = [ordered]@{path=$spec.path;materializedBytes=$null;materializedSha256=$null;canonicalSha256=$null;blob=$null;matchesReviewed=$false}
        try {
            $bytes = Read-WitnessBytes (Join-Path $repoRoot $spec.path.Replace('/','\')) 262144
            $evidence.materializedBytes=$bytes.Length; $evidence.materializedSha256=Get-WitnessHash $bytes
            $text=$utf8.GetString($bytes); $lfText=$text.Replace("`r`n","`n"); $lf=$utf8.GetBytes($lfText)
            $evidence.canonicalSha256=Get-WitnessHash $lf
            $prefix=[Text.Encoding]::ASCII.GetBytes('blob '+$lf.Length+[char]0)
            $evidence.blob=Get-WitnessHash ([byte[]]($prefix+$lf)) 'SHA1'
            $crlfHash=Get-WitnessHash ($utf8.GetBytes($lfText.Replace("`n","`r`n")))
            $evidence.matchesReviewed=($lf.Length -eq $spec.bytes -and $evidence.canonicalSha256 -ceq $spec.sha256 -and $evidence.blob -ceq $spec.blob -and
                ($evidence.materializedSha256 -ceq $evidence.canonicalSha256 -or $evidence.materializedSha256 -ceq $crlfHash))
        } catch { }
        # Only evidence is serialized. Text remains the exact authenticated raw
        # materialization, including its original uniform LF or CRLF endings.
        [pscustomobject]@{text=$text;evidence=[pscustomobject]$evidence}
    }
}
function Get-WitnessLoadedBody($Captured) {
    $command=Get-Command -Name $Captured.name -CommandType Function -ErrorAction Stop
    $ast=$command.ScriptBlock.Ast
    if ($ast -is [Management.Automation.Language.FunctionDefinitionAst]) {
        if ($ast.Name -cne $Captured.name -or $ast.Extent.Text -cne $Captured.definition) { throw 'LOADED_DEFINITION_UNPROVEN' }
        $ast=$ast.Body
    } elseif ($ast -isnot [Management.Automation.Language.ScriptBlockAst]) { throw 'LOADED_DEFINITION_UNPROVEN' }
    if ($ast.Extent.Text -cne $Captured.body) { throw 'LOADED_DEFINITION_UNPROVEN' }
    return $ast.Extent.Text
}
function Get-WitnessInvocationDefinition($BaseDefinition) {
    if ($BaseDefinition.name -cne 'Get-GovernorOpaquePowerShellRowV1') { return $BaseDefinition }
    $eol=if ($BaseDefinition.definition.Contains("`r`n")) { "`r`n" } else { "`n" }
    $openLine='        $handle=$api::OpenProcess(0x101000,$false,$processIdValue)'
    $lastErrorLine='        $censusDiagnosticOpenError=[Runtime.InteropServices.Marshal]::GetLastWin32Error()'
    $invalidAnchor='        if($handle -eq [IntPtr]::Zero -or $handle -eq [IntPtr](-1)){'+$eol+'            $handle=[IntPtr]::Zero'
    $replacement=@(
        '        if($handle -eq [IntPtr]::Zero -or $handle -eq [IntPtr](-1)){',
        '            $censusDiagnosticHandleWasZero=($handle -eq [IntPtr]::Zero)',
        '            $handle=[IntPtr]::Zero',
        '            try {',
        '                $script:governorOpenRefusalObservation=[pscustomobject]@{',
        '                    originalCimPid=[uint32]$processIdValue;originalCimBirthUtc=$originalBirth.ToString(''o'')',
        '                    readableImagePresent=(-not [string]::IsNullOrEmpty($Process.ExecutablePath));rights=''0x00101000''',
        '                    invalidHandleKind=$(if($censusDiagnosticHandleWasZero){''ZERO''}else{''MINUS_ONE''});win32Error=[int]$censusDiagnosticOpenError',
        '                }',
        '            } catch { $script:governorOpenRefusalCaptureFailed=$true }'
    ) -join $eol
    foreach ($anchor in @($openLine,$invalidAnchor)) {
        $first=$BaseDefinition.definition.IndexOf($anchor,[StringComparison]::Ordinal)
        if ($first -lt 0 -or $first -ne $BaseDefinition.definition.LastIndexOf($anchor,[StringComparison]::Ordinal)) { throw 'INSTRUMENTATION_PREIMAGE_UNPROVEN' }
    }
    $text=$BaseDefinition.definition.Replace($openLine,$openLine+$eol+$lastErrorLine).Replace($invalidAnchor,$replacement)
    $tokens=$null; $errors=$null
    $ast=[Management.Automation.Language.Parser]::ParseInput($text,[ref]$tokens,[ref]$errors)
    $found=@($ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst]},$true))
    if ($errors.Count -ne 0 -or $found.Count -ne 1 -or $found[0].Name -cne $BaseDefinition.name -or $found[0].Extent.Text -cne $text) { throw 'INSTRUMENTED_DEFINITION_UNPROVEN' }
    $body=$found[0].Body.Extent.Text
    $definitionHash=Get-WitnessHash ($utf8.GetBytes($text)); $bodyHash=Get-WitnessHash ($utf8.GetBytes($body))
    $pins=@(
        [pscustomobject]@{definition='87550dcb3b44c346c32b46010c21a2b74135fa049a0c1aa11ce8fefe7cfa6bb9';body='196dbbbb8c404e2ea13489072223458e051c44d4bf72e89aa6e6c6159cc48ab5'},
        [pscustomobject]@{definition='d760c8c55b7855bd635801a05b8bc5ae0b27b6f6bebd1dce89787634d3982b1d';body='d8adddb0dc354ee246094607692b2ea0d82885036c0425a7d28d6a0a9a2448d5'}
    )
    if (@($pins | Where-Object { $_.definition -ceq $definitionHash -and $_.body -ceq $bodyHash }).Count -ne 1) { throw 'INSTRUMENTED_DEFINITION_UNPROVEN' }
    return [pscustomobject]@{name=$BaseDefinition.name;path=$BaseDefinition.path;line=$BaseDefinition.line;definition=$text;body=$body}
}
function Get-WitnessErrorProjection($Records, [bool]$Captured, $Capacity, $Complete, $Definitions) {
    $evidence=[ordered]@{captured=$Captured;outcome='CAPTURE_UNPROVEN';recordCount=$null;reportedCount=0;truncated=$false;bufferCapacity=$null;bufferAtCapacity=$null;order='oldest-retained-first';records=@()}
    if (-not $Captured) { return [pscustomobject]$evidence }
    $evidence.recordCount=$Records.Count
    if ($Capacity -is [int] -and $Capacity -gt 0) {
        $evidence.bufferCapacity=$Capacity; $evidence.bufferAtCapacity=($Records.Count -ge $Capacity)
    }
    $evidence.outcome=if ($Records.Count -gt 0) { 'ERROR_RECORDS_CAPTURED' } elseif ($Complete -is [bool] -and -not $Complete) { 'SILENT_INCOMPLETE' } else { 'NO_ERROR_RECORDS' }
    $evidence.truncated=($Records.Count -gt 4)
    $tokens=@('GOVERNOR_NATIVE_CONTEXT_UNPROVEN','GOVERNOR_RECOVERY_COMMAND_UNPROVEN','GOVERNOR_CENSUS_DEADLINE_UNPROVEN','GOVERNOR_CENSUS_IDENTITY_UNPROVEN','GOVERNOR_CENSUS_COMMAND_UNPROVEN','GOVERNOR_CENSUS_CLEANUP_UNPROVEN')
    for ($index=$Records.Count-1; $index -ge [Math]::Max(0,$Records.Count-4); $index--) {
        $projection=[ordered]@{token='UNKNOWN';exceptionType='UNKNOWN';category='UNKNOWN';function='UNKNOWN';relativeLine=$null;originBasis='UNKNOWN';projectionValid=$true}
        try {
            $record=$Records[$index]
            if ($record -isnot [Management.Automation.ErrorRecord]) { throw 'ERROR_RECORD_UNPROVEN' }
            $type=$record.Exception.GetType().FullName
            if ($type -is [string] -and $type.Length -le 160 -and $type -cmatch '^(System|Microsoft)\.[A-Za-z0-9_.+`]+$') { $projection.exceptionType=$type }
            $matchedTokens=@($tokens | Where-Object { $_ -ceq $record.Exception.Message -or $_ -ceq $record.FullyQualifiedErrorId })
            if ($matchedTokens.Count -eq 1) { $projection.token=$matchedTokens[0] }
            $category=$record.CategoryInfo.Category
            if ([Enum]::IsDefined([Management.Automation.ErrorCategory],$category)) { $projection.category=$category.ToString() }
            $invocation=$record.InvocationInfo; $origins=@()
            $literal=if ($projection.token -cne 'UNKNOWN') { "throw '"+$projection.token+"'" } else { '' }
            if ($null -ne $invocation -and $invocation.ScriptLineNumber -gt 0 -and $invocation.Line -is [string] -and $invocation.Line.Length -le 4096) {
                $line=$invocation.ScriptLineNumber; $text=$invocation.Line.TrimEnd([char[]]@([char]13,[char]10))
                foreach ($definition in $Definitions) {
                    $lines=$definition.definition -split '\r?\n'
                    if ($line -gt $lines.Count -or $lines[$line-1] -cne $text) { continue }
                    $command=$invocation.MyCommand; $bound=$false; $basis='UNKNOWN'
                    if ($literal) {
                        # A throw keyword need not carry a FunctionInfo. Bind its
                        # exact captured physical line, index and literal token.
                        $bound=$text.Contains($literal); $basis='EXACT_THROW_LINE'
                    } elseif ($command -is [Management.Automation.FunctionInfo] -and $command.Name -ceq $definition.name) {
                        $origin=$command.ScriptBlock.Ast
                        if ($origin -is [Management.Automation.Language.FunctionDefinitionAst]) {
                            $bound=($origin.Name -ceq $definition.name -and $origin.Extent.Text -ceq $definition.definition -and $origin.Body.Extent.Text -ceq $definition.body)
                        } elseif ($origin -is [Management.Automation.Language.ScriptBlockAst]) { $bound=($origin.Extent.Text -ceq $definition.body) }
                        $basis='EXACT_FUNCTION_AST_LINE'
                    } elseif ($command -is [Management.Automation.CmdletInfo] -and $command.Name -ceq 'Get-CimInstance' -and $command.ModuleName -ceq 'CimCmdlets' -and $definition.name -ceq 'Get-VrResourceGovernorProcesses') {
                        $bound=$true; $basis='EXACT_CIM_CALL_LINE'
                    }
                    if ($bound) { $origins+=,[pscustomobject]@{name=$definition.name;line=$line;basis=$basis} }
                }
            }
            if ($origins.Count -eq 0 -and $literal) {
                $trace=$record.ScriptStackTrace
                if ($trace -is [string] -and $trace.Length -le 8192 -and $utf8.GetByteCount($trace) -le 8192) {
                    $frames=@($trace -split '\r?\n')
                    if ($frames.Count -le 16) {
                        foreach ($frame in $frames) {
                            if ($frame -cmatch '\Aat ([A-Za-z][A-Za-z0-9-]{0,79}), <No file>: line ([1-9][0-9]{0,3})\z') {
                                $frameName=$Matches[1]; $frameLine=[int]$Matches[2]
                                foreach ($definition in $Definitions) {
                                    if ($definition.name -cne $frameName) { continue }
                                    $lines=$definition.definition -split '\r?\n'
                                    if ($frameLine -le $lines.Count -and $lines[$frameLine-1].Contains($literal)) {
                                        $origins+=,[pscustomobject]@{name=$definition.name;line=$frameLine;basis='EXACT_STACK_THROW_LINE'}
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if ($origins.Count -eq 1) {
                $projection.function=$origins[0].name; $projection.relativeLine=$origins[0].line; $projection.originBasis=$origins[0].basis
            }
        } catch { $projection.projectionValid=$false }
        $evidence.records+=,[pscustomobject]$projection
    }
    $evidence.reportedCount=$evidence.records.Count
    return [pscustomobject]$evidence
}
$headBefore=$null; $headAfter=$null; $before=@(); $after=@(); $captured=@(); $loadedDefinitions=@(); $functions=@()
$context=$null; $invoked=$false; $complete=$null; $ownerCount=$null; $owners=@(); $validated=$false
$failure=$null; $phase='PREFLIGHT'; $sourceRootValidated=$false; $wrapperSha256=$null
$censusErrorRecords=@(); $censusErrorsCaptured=$false; $censusErrorCapacity=$null
$script:governorOpenRefusalObservation=$null; $script:governorOpenRefusalCaptureFailed=$false
try {
    if ($ExpectedHead -cnotmatch '\A[a-f0-9]{40}\z' -or -not $env:USERPROFILE -or -not $env:SystemRoot -or
        [Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or
        $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1 -or
        -not [string]::Equals($PSHOME,(Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0'),[StringComparison]::OrdinalIgnoreCase)) { throw 'PREFLIGHT_UNPROVEN' }
    $canonicalRoot=[IO.Path]::GetFullPath((Join-Path $env:USERPROFILE 'Documents\GitHub\stephan-os'))
    if ([string]::IsNullOrEmpty($RepoRoot)) { $RepoRoot=$canonicalRoot }
    $repoRoot=[IO.Path]::GetFullPath($RepoRoot)
    if (-not [string]::Equals($repoRoot,$canonicalRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'CANONICAL_ROOT_UNPROVEN' }
    $sourceRootValidated=$true
    $wrapperSha256=Get-WitnessHash (Read-WitnessBytes $PSCommandPath 65536)
    $headBefore=Read-WitnessHead; $before=@(Read-WitnessSources)
    if (-not $headBefore.onMain -or $headBefore.head -cne $ExpectedHead -or $before.Count -ne 2 -or @($before | Where-Object { -not $_.evidence.matchesReviewed }).Count -ne 0) { throw 'SOURCE_IDENTITY_UNPROVEN' }
    $phase='CONTEXT'
    if ('Stephanos.GovernorNativeMetadataV1' -as [type]) { throw 'FRESH_CONTEXT_UNPROVEN' }
    $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
    try {
        $context=[pscustomobject]@{
            administrator=([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
            impersonationNone=($identity.ImpersonationLevel -eq [Security.Principal.TokenImpersonationLevel]::None)
            operatorSidForm=($identity.User.Value -cmatch '^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$')
            pointerBytes=[IntPtr]::Size;process64Bit=[Environment]::Is64BitProcess;powerShellVersion=$PSVersionTable.PSVersion.ToString()
        }
    } finally { $identity.Dispose() }
    if ($context.administrator -or -not $context.impersonationNone -or -not $context.operatorSidForm -or $context.pointerBytes -ne 8 -or -not $context.process64Bit) { throw 'NORMAL_CONTEXT_UNPROVEN' }
    $cimCommand=Get-Command Get-CimInstance -ErrorAction Stop
    if ($cimCommand.CommandType -ne [Management.Automation.CommandTypes]::Cmdlet -or $cimCommand.ModuleName -cne 'CimCmdlets') { throw 'CIM_COMMAND_UNPROVEN' }
    $phase='DEFINITIONS'
    for ($index=0; $index -lt $specs.Count; $index++) {
        $tokens=$null; $errors=$null
        $ast=[Management.Automation.Language.Parser]::ParseInput($before[$index].text,[ref]$tokens,[ref]$errors)
        if ($errors.Count -ne 0) { throw 'SOURCE_PARSE_UNPROVEN' }
        foreach ($name in $specs[$index].names) {
            $found=@($ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ieq $name},$true))
            if ($found.Count -ne 1 -or $found[0].Name -cne $name -or (Get-Command -Name $name -ErrorAction SilentlyContinue)) { throw 'FUNCTION_SET_UNPROVEN' }
            $captured+=,[pscustomobject]@{name=$name;path=$specs[$index].path;line=$found[0].Extent.StartLineNumber;definition=$found[0].Extent.Text;body=$found[0].Body.Extent.Text}
        }
    }
    if ($captured.Count -ne 6) { throw 'FUNCTION_SET_UNPROVEN' }
    foreach ($baseDefinition in $captured) {
        # Five definitions stay unchanged. The one declared helper derivative
        # adds only immediate last-error capture and a failed-open record.
        $definition=Get-WitnessInvocationDefinition $baseDefinition
        . ([ScriptBlock]::Create($definition.definition))
        $loaded=Get-WitnessLoadedBody $definition
        $loadedDefinitions+=,$definition
        if ($definition.name -ceq 'Get-GovernorOpaquePowerShellRowV1') {
            $functions+=,[pscustomobject]@{name=$definition.name;path=$definition.path;line=$definition.line;instrumented=$true;baseDefinitionSha256=(Get-WitnessHash ($utf8.GetBytes($baseDefinition.definition)));baseBodySha256=(Get-WitnessHash ($utf8.GetBytes($baseDefinition.body)));derivedDefinitionSha256=(Get-WitnessHash ($utf8.GetBytes($definition.definition)));derivedBodySha256=(Get-WitnessHash ($utf8.GetBytes($loaded)))}
        } else {
            $functions+=,[pscustomobject]@{name=$definition.name;path=$definition.path;line=$definition.line;instrumented=$false;definitionSha256=(Get-WitnessHash ($utf8.GetBytes($definition.definition)));capturedBodySha256=(Get-WitnessHash ($utf8.GetBytes($definition.body)));loadedBodySha256=(Get-WitnessHash ($utf8.GetBytes($loaded)))}
        }
    }
    # These are the original caretaker's lexical bindings, with the canonical
    # environment-derived root. No owner, state, probe or lifecycle is created.
    $powershellExecutable=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $vrGovernorScript=Join-Path $repoRoot 'scripts\windows\run-vr-resource-governor.ps1'
    $vrGovernorScriptPattern=[regex]::Escape($vrGovernorScript)
    $phase='CENSUS'
    $censusErrorCapacity=$MaximumErrorCount
    # Clear only this fresh diagnostic process's memory, then snapshot before
    # any projection or postcheck can add unrelated error records.
    $Error.Clear()
    $invoked=$true
    $observedOwners=@(Get-VrResourceGovernorProcesses)
    $censusErrorRecords=@($Error)
    $censusErrorsCaptured=$true
    $complete=$script:vrGovernorInventoryComplete
    $ownerCount=$observedOwners.Count
    if ($complete -isnot [bool]) { throw 'COMPLETION_FLAG_UNPROVEN' }
    foreach ($owner in $observedOwners) {
        $owners+=,[pscustomobject]@{processId=[long]$owner.ProcessId;birthUtc=$owner.CreationDate.ToUniversalTime().ToString('o');image=$owner.ExecutablePath}
    }
    $phase='POSTCHECK'
    foreach ($definition in $loadedDefinitions) { $null=Get-WitnessLoadedBody $definition }
    $validated=$true
} catch { $failure='WITNESS_'+$phase+'_UNPROVEN' }
finally {
    # A failed postcheck invalidates the witness; it never overwrites the real
    # production completion flag or turns an uninvoked census into zero owners.
    if ($sourceRootValidated) {
        $after=@(Read-WitnessSources); $headAfter=Read-WitnessHead
        if ($null -eq $headBefore -or -not $headAfter.onMain -or $headAfter.head -cne $ExpectedHead -or $after.Count -ne 2 -or $before.Count -ne 2) { $validated=$false; $failure='WITNESS_SOURCE_POSTCHECK_UNPROVEN' }
        elseif (@($after | Where-Object { -not $_.evidence.matchesReviewed }).Count -ne 0) { $validated=$false; $failure='WITNESS_SOURCE_POSTCHECK_UNPROVEN' }
        else {
            for ($index=0; $index -lt 2; $index++) {
                if ($after[$index].evidence.materializedSha256 -cne $before[$index].evidence.materializedSha256) { $validated=$false; $failure='WITNESS_SOURCE_POSTCHECK_UNPROVEN' }
            }
        }
    }
}
$errorCapture=Get-WitnessErrorProjection -Records $censusErrorRecords -Captured $censusErrorsCaptured -Capacity $censusErrorCapacity -Complete $complete -Definitions $loadedDefinitions
if (-not $invoked) { $errorCapture.outcome='NOT_INVOKED' }
$verdict='INSTRUMENTED_WITNESS_INVALID'
if ($validated) { $verdict=if ($complete) { 'INSTRUMENTED_CENSUS_COMPLETE' } else { 'INSTRUMENTED_CENSUS_INCOMPLETE' } }
[pscustomobject]@{
    schemaVersion='stephanos.instrumented-governor-openprocess-observation.v1';observedAtUtc=[DateTime]::UtcNow.ToString('o')
    expectedHead=$ExpectedHead;reviewedSourceHead=$reviewedSourceHead;headBefore=$headBefore;headAfter=$headAfter;wrapperSha256=$wrapperSha256
    sourcesBefore=@($before | ForEach-Object { $_.evidence });sourcesAfter=@($after | ForEach-Object { $_.evidence });functions=$functions;context=$context
    instrumentedDiagnostic=$true;productionCensusProof=$false;openProcessRefusal=$script:governorOpenRefusalObservation;refusalCaptureFailed=$script:governorOpenRefusalCaptureFailed
    errorCapture=$errorCapture;censusInvoked=$invoked;censusComplete=$complete;returnedOwnerCount=$ownerCount;owners=$owners;observationValidated=$validated;failure=$failure;verdict=$verdict
} | ConvertTo-Json -Depth 8 -Compress
