# Read-only targeted CIM observation; never retained-handle identity or custody.
# Use one fresh normal-token x64 Windows PowerShell 5.1 process, no profiles.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$ExpectedHead, [string]$RepoRoot)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest
$reviewedSourceHead = '2f8d07f09119a7e84e3ae08889ea1191e94bb010'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$specs = @(
    [pscustomobject]@{path='scripts/windows/run-vr-resource-governor.ps1';bytes=111168;blob='b20f5b7742be28b2e4e518930184468ed54c453f';sha256='5f0221060c0f079d77158d52866ba6f6c3ffef75a46271ace543f5001976bbee'},
    [pscustomobject]@{path='scripts/windows/run-sovereign-commander-hidden.ps1';bytes=70825;blob='44704e7ca773c6da95b5898f275dbe3d13a486ac';sha256='11302fee747b02422dc6c2fb8fce5f5142e2bc535bffbb228d72f35751b1086e'}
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
function Assert-ObservationTime {
    if ($null -eq $observationClock -or $observationClock.Elapsed.TotalMilliseconds -gt 15000) { throw 'OBSERVATION_DEADLINE_UNPROVEN' }
}
function Get-CimIdentitySummary($Item, [uint32]$ExpectedId) {
    if ($Item -isnot [Microsoft.Management.Infrastructure.CimInstance] -or
        $Item.CimSystemProperties.ClassName -ine 'Win32_Process' -or
        $Item.CimSystemProperties.Namespace -ine 'root/cimv2' -or
        ($Item.ProcessId -isnot [uint32] -and $Item.ProcessId -isnot [int]) -or $Item.ProcessId -ne $ExpectedId -or
        $Item.Handle -cne $ExpectedId.ToString([Globalization.CultureInfo]::InvariantCulture) -or
        ($Item.ParentProcessId -isnot [uint32] -and $Item.ParentProcessId -isnot [int]) -or
        $Item.ParentProcessId -lt 0 -or $Item.ParentProcessId -gt [int]::MaxValue -or
        ($Item.SessionId -isnot [uint32] -and $Item.SessionId -isnot [int]) -or $Item.SessionId -lt 0 -or
        $Item.CreationDate -isnot [DateTime] -or $Item.Name -isnot [string] -or
        $Item.Name -cnotmatch '\A[A-Za-z0-9][A-Za-z0-9 ._-]{0,127}\z') { throw 'CIM_ROW_UNPROVEN' }
    $birth=$Item.CreationDate.ToUniversalTime()
    if ($birth.Year -lt 2020 -or $birth -gt [DateTime]::UtcNow -or ($birth.Ticks % 10) -ne 0) { throw 'CIM_ROW_UNPROVEN' }
    return [pscustomobject]@{processId=[uint32]$Item.ProcessId;birthUtc=$birth.ToString('o');parentProcessId=[uint32]$Item.ParentProcessId;sessionId=[uint32]$Item.SessionId;processName=$Item.Name}
}
function Read-CimCandidate([uint32]$ProcessIdValue) {
    $evidence=[ordered]@{attempted=$false;returned=$false;rowCount=$null;status='NOT_ATTEMPTED';identity=$null}
    $row=$null
    try {
        Assert-ObservationTime
        if ($ProcessIdValue -eq 0 -or $ProcessIdValue -gt [int]::MaxValue) { throw 'CIM_PID_UNPROVEN' }
        $filter='ProcessId='+$ProcessIdValue.ToString([Globalization.CultureInfo]::InvariantCulture)
        $evidence.attempted=$true
        $rows=@(CimCmdlets\Get-CimInstance -ClassName Win32_Process -Namespace root/cimv2 -Filter $filter -Property ProcessId,Handle,CreationDate,ParentProcessId,SessionId,Name -OperationTimeoutSec 3 -ErrorAction Stop)
        $evidence.returned=$true; $evidence.rowCount=$rows.Count
        Assert-ObservationTime
        if ($rows.Count -eq 0) { $evidence.status='NOT_PRESENT' }
        elseif ($rows.Count -ne 1) { $evidence.status='AMBIGUOUS' }
        else { $evidence.identity=Get-CimIdentitySummary $rows[0] $ProcessIdValue; $row=$rows[0]; $evidence.status='OBSERVED' }
    } catch { $evidence.status='READ_UNPROVEN' }
    return [pscustomobject]@{row=$row;evidence=[pscustomobject]$evidence}
}
function Test-ExpectedCandidate($Identity) {
    return ($null -ne $Identity -and $Identity.processId -eq 33396 -and
        $Identity.birthUtc -ceq '2026-12-12T11:09:58.6581890Z' -and $Identity.processName -ieq 'powershell.exe')
}
$headBefore=$null; $headAfter=$null; $before=@(); $after=@(); $context=$null; $wrapperSha256=$null
$sourceRootValidated=$false; $validated=$false; $failure=$null; $phase='PREFLIGHT'; $observationClock=$null
$childBefore=$null; $childAfter=$null; $parent=$null; $stable=$false; $ownerClass='UNKNOWN'; $operatorSid=$null
$owner=[ordered]@{attempted=$false;status='NOT_ATTEMPTED';returnCode=$null;classification='UNKNOWN';boundToExpectedCandidate=$false}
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
    $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
    try {
        $operatorSid=$identity.User.Value
        $context=[pscustomobject]@{
            administrator=([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
            impersonationNone=($identity.ImpersonationLevel -eq [Security.Principal.TokenImpersonationLevel]::None)
            operatorSidForm=($operatorSid -cmatch '^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$')
            pointerBytes=[IntPtr]::Size;process64Bit=[Environment]::Is64BitProcess;powerShellVersion=$PSVersionTable.PSVersion.ToString()
        }
    } finally { $identity.Dispose() }
    if ($context.administrator -or -not $context.impersonationNone -or -not $context.operatorSidForm -or $context.pointerBytes -ne 8 -or -not $context.process64Bit) { throw 'NORMAL_CONTEXT_UNPROVEN' }
    foreach ($name in @('Get-CimInstance','Invoke-CimMethod')) {
        $command=Get-Command ('CimCmdlets\'+$name) -ErrorAction Stop
        if ($command.CommandType -ne [Management.Automation.CommandTypes]::Cmdlet -or $command.ModuleName -cne 'CimCmdlets' -or $command.Name -cne $name) { throw 'CIM_COMMAND_UNPROVEN' }
    }
    $phase='OBSERVATION'; $observationClock=[Diagnostics.Stopwatch]::StartNew()
    # Exactly two fixed-child reads, one intervening owner method and at most
    # one parent read. No full process query or production function is invoked.
    $childBefore=Read-CimCandidate 33396
    if (Test-ExpectedCandidate $childBefore.evidence.identity) {
        try {
            Assert-ObservationTime
            $owner.attempted=$true
            $reply=CimCmdlets\Invoke-CimMethod -InputObject $childBefore.row -MethodName GetOwnerSid -OperationTimeoutSec 3 -ErrorAction Stop
            if (($reply.ReturnValue -isnot [uint32] -and $reply.ReturnValue -isnot [int]) -or $reply.ReturnValue -lt 0) { throw 'OWNER_RESULT_UNPROVEN' }
            $owner.returnCode=[uint32]$reply.ReturnValue; $owner.status='RETURNED'
            Assert-ObservationTime
            if ($owner.returnCode -eq 0 -and $reply.Sid -is [string] -and $reply.Sid.Length -le 184) {
                $sid=[Security.Principal.SecurityIdentifier]::new($reply.Sid)
                if ($sid.Value -ceq $operatorSid) { $ownerClass='SAME_OPERATOR' }
                elseif ($sid.Value -ceq 'S-1-5-18') { $ownerClass='SYSTEM' }
                else { $ownerClass='OTHER' }
            }
        } catch { $owner.status='RESULT_UNPROVEN' }
        $parentId=$childBefore.evidence.identity.parentProcessId
        if ($parentId -gt 0 -and $parentId -ne 33396) { $parent=Read-CimCandidate $parentId }
    }
    $childAfter=Read-CimCandidate 33396
    Assert-ObservationTime
    $stable=(Test-ExpectedCandidate $childBefore.evidence.identity) -and (Test-ExpectedCandidate $childAfter.evidence.identity)
    if ($stable) {
        $stable=($childBefore.evidence.identity.parentProcessId -eq $childAfter.evidence.identity.parentProcessId -and
            $childBefore.evidence.identity.sessionId -eq $childAfter.evidence.identity.sessionId)
    }
    $validated=($childBefore.evidence.returned -and $childAfter.evidence.returned)
} catch { $failure='OBSERVATION_'+$phase+'_UNPROVEN' }
finally {
    if ($null -ne $observationClock) { $observationClock.Stop() }
    if ($sourceRootValidated) {
        $after=@(Read-WitnessSources); $headAfter=Read-WitnessHead
        if ($null -eq $headBefore -or -not $headAfter.onMain -or $headAfter.head -cne $ExpectedHead -or $after.Count -ne 2 -or $before.Count -ne 2) { $validated=$false; $failure='SOURCE_POSTCHECK_UNPROVEN' }
        elseif (@($after | Where-Object { -not $_.evidence.matchesReviewed }).Count -ne 0) { $validated=$false; $failure='SOURCE_POSTCHECK_UNPROVEN' }
        else {
            for ($index=0; $index -lt 2; $index++) {
                if ($after[$index].evidence.materializedSha256 -cne $before[$index].evidence.materializedSha256) { $validated=$false; $failure='SOURCE_POSTCHECK_UNPROVEN' }
            }
        }
    }
}
$candidateStable=($validated -and $stable); $parentRelation='UNKNOWN'
if ($candidateStable) {
    if ($owner.status -ceq 'RETURNED' -and $owner.returnCode -eq 0 -and $ownerClass -cne 'UNKNOWN') {
        $owner.classification=$ownerClass; $owner.boundToExpectedCandidate=$true
    }
    if ($null -ne $parent -and $parent.evidence.status -ceq 'OBSERVED') {
        if ($parent.row.CreationDate.ToUniversalTime() -gt $childBefore.row.CreationDate.ToUniversalTime()) { $parentRelation='PARENT_NEWER_THAN_CHILD_UNPROVEN' }
        else { $parentRelation='CIM_TIME_COMPATIBLE_ONLY' }
    }
}
$verdict=if (-not $validated) { 'CIM_OBSERVATION_INVALID' } elseif ($candidateStable) { 'CIM_CANDIDATE_STABLE' } else { 'CIM_CANDIDATE_UNPROVEN' }
[pscustomobject]@{
    schemaVersion='stephanos.governor-cim-candidate-observation.v1';observedAtUtc=[DateTime]::UtcNow.ToString('o')
    expectedHead=$ExpectedHead;reviewedSourceHead=$reviewedSourceHead;headBefore=$headBefore;headAfter=$headAfter;wrapperSha256=$wrapperSha256
    sourcesBefore=@($before | ForEach-Object { $_.evidence });sourcesAfter=@($after | ForEach-Object { $_.evidence });context=$context
    expectedCandidate=[pscustomobject]@{processId=33396;birthUtc='2026-12-12T11:09:58.6581890Z'}
    childBefore=$(if ($null -ne $childBefore) { $childBefore.evidence } else { $null });childAfter=$(if ($null -ne $childAfter) { $childAfter.evidence } else { $null })
    parent=$(if ($null -ne $parent) { $parent.evidence } else { $null });parentTimeRelation=$parentRelation;parentCustodyProven=$false;owner=[pscustomobject]$owner
    timing=[pscustomobject]@{operationTimeoutSeconds=3;observationBudgetMilliseconds=15000;elapsedMilliseconds=$(if ($null -ne $observationClock) { [Math]::Round($observationClock.Elapsed.TotalMilliseconds,3) } else { $null })}
    cimObservationOnly=$true;retainedHandleIdentity=$false;productionCensusProof=$false;custodyGranted=$false
    observationValidated=$validated;candidateIdentityStable=$candidateStable;failure=$failure;verdict=$verdict
} | ConvertTo-Json -Depth 8 -Compress
