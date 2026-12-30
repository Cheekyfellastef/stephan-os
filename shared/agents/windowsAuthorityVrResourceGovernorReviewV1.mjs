import { createHash } from 'node:crypto';
import { types } from 'node:util';

export const WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_PATHS_V1 = Object.freeze([
  'scripts/windows/run-vr-resource-governor.ps1',
]);

const SCHEMA = 'stephanos.windows-authority-specialist-review.v1';
const SOURCE_SCHEMA = 'stephanos.windows-authority-source.v1';
const SHA = /^[a-f0-9]{40}$/;
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const PATH = WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_PATHS_V1[0];

// Closed source contracts for current main ca89e8b0 and the original #3155
// idle-refresh delta c90b7caa. Both preserve ObserveAdmission, immediate
// headset eviction, the 0.5s/5s guard, real-VR-bound Ollama runtime suppression,
// and prior-protection-bound model/runtime reappearance evidence.
//
// Do not normalize PowerShell. Comments can contain #Requires directives and
// # inside an argument need not start a comment. A helper/literal match cannot
// qualify executable additions, action reassignment, aliases or shadowing.
// Every other byte sequence requires a newly qualified source contract.
// Changing these registrations is an approval-boundary self-change, not
// independent review, runtime proof, or permission to merge/install.
// Only pre-reviewer source contracts and reviewer-capable contracts with typed,
// two-minute UTC lease proofs remain eligible. Revoked blobs are audit history only.
const CURRENT_GOVERNOR_SOURCE_CONTRACTS = Object.freeze([
  Object.freeze({ blobSha: 'ae71e1e79ead63efeb5a4d73f4bce6a01ee0f1d9', size: 48838 }),
  Object.freeze({ blobSha: '9513dfe995a35087e1d715ef0c4dff4ca3578295', size: 49674 }),
  Object.freeze({ blobSha: '844e5d11b74a7fa864c0160f76fffd7addfbc221', size: 64032, reviewerReservation: true, corruptOverrideFailClosed: true, scalarOverrideSchema: true, typedPrepareLease: true, dateParsedUtcLease: true, objectRootOverride: true }),
  // Native probe ownership is a different complete-source contract from the
  // old synchronous Ollama helpers. It keeps the same caller action estate,
  // existing production preparation semantics and gaming priority. This registration and
  // its parent pin still require the separate protected bootstrap review.
  Object.freeze({ blobSha: '3abfb9a08a718efbffd67bc6e040da4f813725d7', size: 106099, nativeCustody: true }),
  Object.freeze({ blobSha: 'eca2e3fbcd18a53d7953a5fb8c8e7a1a830d7e23', size: 106166, nativeCustody: true, ollama0421: true }),
  // #3710 keeps native custody and the 0.40.21 pins. Only the complete
  // reviewed RDR2 runner and census implementation is eligible.
  Object.freeze({ blobSha: '7c5970e7368fca4de736a7046c02db28e9869d9e', size: 116394, nativeCustody: true, ollama0421: true }),
  // #3740 preserves an empty record as UNKNOWN until a separate owner pass.
  Object.freeze({ blobSha: '0836554fa91c899ba289de4cf30c385f969766ea', size: 118491, nativeCustody: true, ollama0421: true, emptyRecovery: true }),
]);

const finding = (code, summary = code) => Object.freeze({
  severity: 'P0',
  code,
  summary,
  path: PATH,
});

function blobSha(source) {
  const bytes = Buffer.from(source, 'utf8');
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}


function ownDataFields(value, fields) {
  // Review evidence must be literal data, never getter-based executable claims.
  return Boolean(value && typeof value === 'object' && !types.isProxy(value) && !Array.isArray(value)
    && fields.every((key) => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field && Object.hasOwn(field, 'value');
    }));
}

function exactEscalation(analysis = {}) {
  // Review findings, counts and verdict must be explicit, not inherited P0 claims.
  if (!ownDataFields(analysis, ['findings', 'counts', 'verdict'])
    || (Object.hasOwn(analysis, 'clean') && !ownDataFields(analysis, ['clean']))) return false;
  // A Proxy in an inherited prototype can execute its HasProperty trap when
  // the optional clean identity is checked. Only literal wire-object roots
  // are admitted; checking the direct prototype does not invoke its traps.
  const analysisPrototype = Object.getPrototypeOf(analysis);
  if (analysisPrototype !== null && analysisPrototype !== Object.prototype) return false;
  // A Proxy can execute code even through a property-descriptor inspection.
  // Review claims must be inert arrays, including on revoked proxies.
  if (types.isProxy(analysis.findings)) return false;
  const findings = Array.isArray(analysis.findings) ? analysis.findings : [];
  const counts = analysis.counts;
  // An accessor installed at array index zero is not a wire finding.
  const finding = Object.getOwnPropertyDescriptor(findings, '0')?.value;
  return findings.length === 1
    // A finding's P0 identity must be in its own wire fields, never a prototype.
    && ownDataFields(finding, ['severity', 'code', 'path'])
    && ownDataFields(counts, ['P0', 'P1', 'P2'])
    && Object.keys(counts).length === 3
    && counts.P0 === 1
    && counts.P1 === 0
    && counts.P2 === 0
    && (!('clean' in analysis)
      || (ownDataFields(analysis, ['clean'])
        && (analysis.clean === undefined || analysis.clean === false)))
    && analysis.verdict === 'findings'
    && findings[0]?.severity === 'P0'
    && findings[0]?.code === 'unsupported-high-risk-surface'
    && findings[0]?.path === PATH;
}

function exactSource(source, repository, head) {
  // Validate descriptors BEFORE reading content or hashing any supplied bytes.
  if (!ownDataFields(source,
    ['schemaVersion', 'repository', 'path', 'ref', 'exists', 'size', 'blobSha', 'content'])) return false;
  const body = typeof source.content === 'string' ? source.content : '';
  const size = Buffer.byteLength(body, 'utf8');
  return Boolean(
    source.schemaVersion === SOURCE_SCHEMA
    && source.repository === repository
    && source.path === PATH
    && source.ref === head
    && source.exists === true
    && Number.isSafeInteger(source.size)
    && source.size === size
    && size > 0
    && size <= 256 * 1024
    && typeof source.blobSha === 'string'
    && SHA.test(source.blobSha)
    && source.blobSha === blobSha(body)
  );
}

function requireLiteral(findings, source, literal, code, summary) {
  if (!source.includes(literal)) findings.push(finding(code, summary));
}

function requirePattern(findings, source, pattern, code, summary) {
  if (!pattern.test(source)) findings.push(finding(code, summary));
}

function forbidPattern(findings, source, pattern, code, summary) {
  if (pattern.test(source)) findings.push(finding(code, summary));
}

function parameterPrefix(source) {
  const end = source.indexOf('Set-StrictMode');
  return end >= 0 ? source.slice(0, end) : source.slice(0, 2500);
}

function governorFunction(source, name) {
  // Diagnostic inspection of an already byte-registered source only. This is
  // not a PowerShell parser and never makes an unknown source eligible.
  const marker = 'function ' + name + ' {';
  const start = source.indexOf(marker);
  if (start < 0 || source.indexOf(marker, start + marker.length) >= 0) return '';
  const next = source.indexOf('\nfunction ', start + marker.length);
  return source.slice(start, next < 0 ? source.length : next);
}

function reviewAuthorityRestrictions(source, findings) {
  const params = parameterPrefix(source);
  if (/\$(?:Path|Executable|Command|Script|Arguments?|Url|Uri|TaskName|ServiceName)\b/i.test(params)) {
    findings.push(finding(
      'vr-governor-caller-command-authority-forbidden',
      'Governor parameters may not accept caller-selected paths, executables, commands, tasks, services or URLs.',
    ));
  }

  for (const [pattern, code, summary] of [
    [/\b(?:Invoke-Expression|Invoke-Command|Start-Job|ScriptBlock::Create)\b|\biex\b|cmd\.exe/i, 'vr-governor-dynamic-execution-forbidden', 'Dynamic shell or PowerShell execution is forbidden.'],
    [/\bStart-Process\b|taskkill/i, 'vr-governor-process-mutation-widened', 'The registered real-VR stop helper grants no additional process-start or arbitrary kill authority.'],
    [/\b(?:Register|New|Start|Stop|Unregister)-ScheduledTask(?:Action|Trigger|Principal|SettingsSet)?\b/i, 'vr-governor-scheduled-task-authority-forbidden', 'Scheduled-task mutation is outside the governor.'],
    [/\b(?:Start|Stop|Restart|Set|New|Remove)-Service\b|sc\.exe/i, 'vr-governor-service-authority-forbidden', 'Windows service mutation is outside the governor.'],
    [/\b(?:Set-ItemProperty|New-ItemProperty|Remove-ItemProperty)\b/i, 'vr-governor-registry-mutation-forbidden', 'Registry mutation is outside the governor.'],
    [/\b(?:Invoke-WebRequest|Invoke-RestMethod|WebClient|HttpClient|curl|wget)\b/i, 'vr-governor-network-authority-forbidden', 'Network authority is outside the governor.'],
    [/\bgit(?:\.exe)?\s+(?:push|reset|clean|rebase|checkout|switch|merge|stash|fetch)\b/i, 'vr-governor-git-mutation-forbidden', 'Git mutation is outside the governor.'],
    [/\b(?:Restart-Computer|Stop-Computer|shutdown\.exe)\b/i, 'vr-governor-host-mutation-forbidden', 'Host restart or shutdown authority is outside the governor.'],
    [/\$env:[A-Z0-9_]+_COMMAND\b/i, 'vr-governor-command-env-forbidden', 'Environment-selected command authority is forbidden.'],
  ]) forbidPattern(findings, source, pattern, code, summary);

}

function reviewNativeGovernor(source, findings, sourceContract) {
  // Whole-source identity remains the authority boundary. These scoped checks
  // document the safety properties the native-custody registration depends on,
  // so a future registered revision cannot silently inherit the legacy rules.
  const requirements = [
    ['', "[ValidateSet('Watch','Reconcile','Status','ObserveAdmission','PrepareGaming','CancelPrepare','SetAuto','ForceOn','ForceOff')][string]$Action = 'Watch'", 'action-estate-widened'],
    ['', "if ($MyInvocation.InvocationName -ne '.' -and $Action -eq 'ObserveAdmission') {", 'readonly-admission-observation-missing'],
    ['', "if ($MyInvocation.InvocationName -eq '.') { return }", 'definition-only-import-missing'],
    ['', "$workspaceRoot = Join-Path $env:USERPROFILE 'Documents\\Stephanos-openclaw-workspace'", 'workspace-root-not-fixed'],
    ['', "$statePath = Join-Path $stateRoot 'vr-resource-governor-current.json'", 'state-path-not-fixed'],
    ['', "$overridePath = Join-Path $stateRoot 'gaming-resource-override.json'", 'override-path-not-fixed'],
    ['', "$preparePath = Join-Path $stateRoot 'gaming-resource-prepare.json'", 'prepare-path-not-fixed'],
    ['', "$profilesPath = Join-Path $stateRoot 'gaming-resource-profiles.json'", 'profiles-path-not-fixed'],
    ['', "$telemetryPath = Join-Path $stateRoot 'gaming-resource-governor-events.jsonl'", 'telemetry-path-not-fixed'],
    ['Get-GovernorNativeMetadataApiV1', '$identity.ImpersonationLevel -ne [Security.Principal.TokenImpersonationLevel]::None', 'native-impersonation-gate-missing'],
    ['Get-GovernorNativeMetadataApiV1', 'IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)', 'native-normal-token-gate-missing'],
    ['Get-GovernorNativeMetadataApiV1', '[IntPtr]::Size -ne 8 -or -not [Environment]::Is64BitProcess', 'native-x64-gate-missing'],
    ['Get-GovernorNativeMetadataApiV1', "$kernel = 'C:\\Windows\\System32\\kernel32.dll'", 'native-kernel-library-not-fixed'],
    ['Get-GovernorNativeMetadataApiV1', "$ntdll = 'C:\\Windows\\System32\\ntdll.dll'", 'native-nt-library-not-fixed'],
    ['New-GovernorMutationMutex', '$security.SetAccessRuleProtection($true, $false)', 'native-owner-dacl-unprotected'],
    ['New-GovernorMutationMutex', "('Global\\Stephanos.VrResourceGovernor.V1.' + $userSid.Value)", 'native-owner-mutex-not-fixed'],
    ['New-GovernorMutationMutex', '$rules.Count -ne 2', 'native-owner-estate-widened'],
    ['Enter-GovernorMutationOwner', '$acquired = $mutex.WaitOne(0)', 'native-owner-acquisition-unbounded'],
    ['Write-GovernorOwnedStateJsonV1', '[IO.File]::WriteAllText($statePath, $Json, [Text.UTF8Encoding]::new($false))', 'native-publication-retry-target-widened'],
    ['Write-GovernorOwnedStateJsonV1', 'Assert-GovernorMutationOwner -AllowAbandoned:$AllowAbandoned', 'native-publication-retry-owner-missing'],
    ['Write-GovernorOwnedStateJsonV1', '$remaining = 250.0 - $writeClock.Elapsed.TotalMilliseconds', 'native-publication-retry-budget-widened'],
    ['Write-GovernorOwnedStateJsonV1', '$remaining = [Math]::Min($remaining, 5000.0 - $elapsed)', 'native-publication-retry-cycle-budget-widened'],
    ['Write-GovernorOwnedStateJsonV1', 'if ($remaining -lt 1 -or $sharingFailures -ge 25) { throw $firstFailure }', 'native-publication-retry-attempts-unbounded'],
    ['Write-GovernorOwnedStateJsonV1', 'Start-Sleep -Milliseconds ([int][Math]::Min(10, [Math]::Floor($remaining)))', 'native-publication-retry-sleep-unbounded'],
    ['Write-GovernorOwnedStateJsonV1', 'if ($cause -isnot [IO.IOException] -or', 'native-publication-retry-error-type-unchecked'],
    ['Write-GovernorOwnedStateJsonV1', '($cause.HResult -band 0x7fff0000) -ne 0x00070000', 'native-publication-retry-error-facility-unchecked'],
    ['Write-GovernorOwnedStateJsonV1', '($cause.HResult -band 0xffff) -notin @(32,33)', 'native-publication-retry-error-estate-widened'],
    ['Write-GovernorOwnedStateJsonV1', '$depth -lt 8 -and $null -ne $cause -and $cause -isnot [IO.IOException]', 'native-publication-retry-exception-chain-unbounded'],
    ['Write-GovernorOwnedStateJsonV1', '$elapsed -lt 0 -or $elapsed -lt $lastCycleElapsed', 'native-publication-retry-clock-regression-unchecked'],
    ['Revoke-GovernorCpuProbeContinuity', 'Write-GovernorOwnedStateJsonV1 -Json ($state | ConvertTo-Json -Depth 8) -AllowAbandoned', 'native-cpu-revocation-publication-owner-bypass'],
    ['Start-GovernorCpuProbeContinuity', 'Write-GovernorOwnedStateJsonV1 -Json ($state | ConvertTo-Json -Depth 8)', 'native-cpu-continuity-publication-owner-bypass'],
    ['Set-GovernorNativeCustodyHold', 'Write-GovernorOwnedStateJsonV1 -Json ($heldState | ConvertTo-Json -Depth 8) -AllowAbandoned:$Held', 'native-preparing-publication-owner-bypass'],
    ['Set-GovernorNativeCustodyHold', 'Write-GovernorOwnedStateJsonV1 -Json ($heldState|ConvertTo-Json -Depth 8) -AllowAbandoned:$Held', 'native-bound-publication-owner-bypass'],
    ['Write-GovernorState', 'Write-GovernorOwnedStateJsonV1 -Json $publishedJson', 'native-final-publication-owner-bypass'],
    ['Invoke-GovernorNativeProbe', "[ValidateSet('GpuSnapshot','OllamaInventory','OllamaStop')][string]$Operation", 'native-probe-estate-widened'],
    ['Invoke-GovernorNativeProbe', "$arguments = '--query-gpu=memory.free,memory.used,memory.total,utilization.gpu --format=csv,noheader,nounits'", 'native-gpu-command-widened'],
    ['Invoke-GovernorNativeProbe', "if ($Operation -eq 'OllamaInventory') { $arguments = 'ps' }", 'native-inventory-command-widened'],
    ['Invoke-GovernorNativeProbe', "$Model -cnotmatch '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$'", 'native-model-identity-unbounded'],
    ['Invoke-GovernorNativeProbe', "$arguments = 'stop ' + $Model", 'native-model-stop-command-widened'],
    ['Invoke-GovernorNativeProbe', '$child.StartInfo.UseShellExecute = $false', 'native-shell-execution-enabled'],
    ['Invoke-GovernorNativeProbe', '$child.StartInfo.RedirectStandardOutput = $true', 'native-stdout-unbounded'],
    ['Invoke-GovernorNativeProbe', '$child.StartInfo.RedirectStandardError = $true', 'native-stderr-unbounded'],
    ['Invoke-GovernorNativeProbe', '[math]::Min(1000, 5000 - $script:governorNativeClock.Elapsed.TotalMilliseconds)', 'native-probe-deadline-unbounded'],
    ['Invoke-GovernorNativeProbe', "if ($total -gt 32768) { $reason = 'OUTPUT_LIMIT'; break }", 'native-probe-output-unbounded'],
    ['Invoke-GovernorNativeProbe', 'if ($child.HasExited -and $outDone -and $errDone)', 'native-exit-evidence-incomplete'],
    ['Invoke-GovernorNativeProbe', "if ($child.ExitCode -ne 0) { $reason = 'NONZERO_EXIT'; break }", 'native-nonzero-failclose-missing'],
    ['Invoke-GovernorNativeProbe', '$exitProven = -not $startAttempted', 'native-start-uncertainty-not-held'],
    ['Invoke-GovernorNativeProbe', '$exitProven = $child.WaitForExit(500)', 'native-retained-child-cleanup-unbounded'],
    ['Invoke-GovernorNativeProbe', "throw 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN'", 'native-unproven-exit-not-held'],
    ['Set-GovernorNativeCustodyHold', 'Assert-GovernorMutationOwner -AllowAbandoned:$Held', 'native-hold-owner-proof-missing'],
    ['Set-GovernorNativeCustodyHold', '$script:governorNativeProbeExitProven -ne $true', 'native-release-exit-proof-missing'],
    ['Set-GovernorNativeCustodyHold', '-cne $script:governorNativeAttemptDigest', 'native-release-attempt-proof-missing'],
    ['Set-GovernorNativeCustodyHold', '$heldState.nativeProbeAttempt.ownerCreationFileTime -ne $epoch.ownerCreationFileTime', 'native-release-birth-proof-missing'],
    ['Set-GovernorNativeCustodyHold', "$heldState.nativeProbeAttempt.phase='BOUND'", 'native-attempt-binding-missing'],
    ['Set-GovernorNativeCustodyHold', "@('heavyModelAllowed',$false),@('localModelAllowed',$false)", 'native-held-model-denial-missing'],
    ['Assert-GovernorNativeCustodyUnheld', '$state.nativeProbeCustodyHeld -isnot [bool] -or $state.nativeProbeCustodyHeld -ne $false', 'native-held-state-failclose-missing'],
    ['Assert-GovernorRecoveryDeadlineV1', "$elapsed -lt $script:governorRecoveryLastElapsed -or $elapsed -gt 5000) { throw 'GOVERNOR_RECOVERY_OBSERVATION_UNPROVEN' }", 'native-recovery-deadline-unbounded'],
    ['Get-GovernorProbeCandidatesV1', "$name -ieq 'nvidia-smi.exe' -or $name -ieq 'ollama.exe'", 'native-recovery-domain-widened'],
    ['Get-GovernorProbeCandidatesV1', 'if(++$count -gt 4096 -or', 'native-recovery-census-unbounded'],
    ['Get-GovernorProbeCandidatesV1', 'if($pidValue -eq 0 -or $rows.Count -ge 64)', 'native-recovery-candidate-estate-unbounded'],
    ['Assert-GovernorServePinV1', '$Pin.birth -ne $birth', 'native-recovery-process-birth-missing'],
    ['Assert-GovernorServePinV1', "$command -cne ('\"'+$path+'\" serve') -and $command -cne ($path+' serve')", 'native-recovery-serve-command-widened'],
    ['Assert-GovernorRecoveryStateHandleV1', '$info.links -ne 1', 'native-recovery-hardlink-rejection-missing'],
    ['Assert-GovernorRecoveryStateHandleV1', '$info.low -gt 32768', 'native-recovery-state-unbounded'],
    ['Invoke-GovernorHeldProbeRecoveryV1', (sourceContract.ollama0421 === true ? "if($pin.hash -cnotin @('4ccefcbfecc50fb6526471adabbc20869dd614e29e351120b15083cb174b0b8a','61bb47664837c91af44e6bb0a9d3237e89ae9d87ed20ecdccf53284125db74b0','38f6f442525d79d538e2902a2c879de299ca055c7d586d59eb5f8c26473de73e'))" : "if($pin.hash -cnotin @('4ccefcbfecc50fb6526471adabbc20869dd614e29e351120b15083cb174b0b8a','61bb47664837c91af44e6bb0a9d3237e89ae9d87ed20ecdccf53284125db74b0'))"), 'native-recovery-executable-pins-widened'],
    ['Invoke-GovernorHeldProbeRecoveryV1', 'Open-GovernorRecoveryParentPinsV1 $stateRoot', 'native-recovery-parent-pins-missing'],
    ['Invoke-GovernorHeldProbeRecoveryV1', '[IO.FileShare]::None', 'native-recovery-state-exclusion-missing'],
    ['Invoke-GovernorHeldProbeRecoveryV1', 'originalBytesBase64=[Convert]::ToBase64String($original)', 'native-recovery-original-evidence-missing'],
    ['Invoke-GovernorHeldProbeRecoveryV1', "historicalOutcome='UNKNOWN'", 'native-recovery-historical-outcome-invented'],
    ['Invoke-GovernorHeldProbeRecoveryV1', '[IO.FileMode]::CreateNew', 'native-recovery-audit-overwrite-allowed'],
    ['Invoke-GovernorHeldProbeRecoveryV1', '$audit.Flush($true)', 'native-recovery-durable-audit-missing'],
    ['Invoke-GovernorHeldProbeRecoveryV1', '(Get-GovernorBytesDigestV1 $check) -cne $digest', 'native-recovery-state-digest-missing'],
    ['Invoke-GovernorHeldProbeRecoveryV1', (sourceContract.emptyRecovery === true
      ? "@('nativeProbeCustodyHeld',[bool]$exactEmpty),@('heavyModelAllowed',$false),@('localModelAllowed',$false)"
      : "@('nativeProbeCustodyHeld',$false),@('heavyModelAllowed',$false),@('localModelAllowed',$false)"), 'native-recovery-grants-model-authority'],
    ['Invoke-GovernorHeldProbeRecoveryV1', 'catch {return $false}', 'native-recovery-failure-open'],
    ['Start-GovernorCpuProbeContinuity', '$script:governorCpuPriorStateSha256', 'native-cpu-prior-publication-proof-missing'],
    ['Start-GovernorCpuProbeContinuity', "$Effective.phase -cne 'NORMAL'", 'native-cpu-nonidle-grant'],
    ['Start-GovernorCpuProbeContinuity', '($now - $priorAt).TotalMilliseconds -gt 10000)', 'native-cpu-prior-observation-unbounded'],
    ['Start-GovernorCpuProbeContinuity', 'if ($remaining -le 0 -or $remaining -gt 5000) { return }', 'native-cpu-lease-unbounded'],
    ['Revoke-GovernorCpuProbeContinuity', '$state.cpuProbeContinuity.allowed = $false', 'native-cpu-revocation-missing'],
    ['Get-LoadedOllamaModels', 'Invoke-GovernorNativeProbe -Operation OllamaInventory', 'native-inventory-owner-bypass'],
    ['Get-LoadedOllamaModels', "throw 'OLLAMA_INVENTORY_INVALID'", 'native-inventory-shape-unchecked'],
    ['Get-LoadedOllamaModels', 'Set-GovernorDependencyUnknown', 'native-inventory-failure-becomes-empty'],
    ['Get-GpuSnapshot', 'Set-GovernorDependencyUnknown', 'native-gpu-failure-becomes-success'],
    ['Stop-OllamaModel', 'Invoke-GovernorNativeProbe -Operation OllamaStop -Model $Model', 'native-model-stop-owner-bypass'],
    ['Read-GovernorState', "throw 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN'", 'native-corrupt-state-custody-erased'],
    ['Read-GovernorState', "$raw -notmatch '^\\s*\\{'", 'native-state-object-root-unchecked'],
    ['Read-GovernorState', '$state.phase -isnot [string]', 'native-state-phase-untyped'],
    ['Read-GovernorState', '$state.active -isnot [bool]', 'native-state-active-untyped'],
    ['Read-GovernorState', '$state.localModelAllowed -isnot [bool]', 'native-state-permission-untyped'],
    ['Write-GovernorState', 'Assert-GovernorNativeCustodyUnheld', 'native-publication-custody-bypass'],
    ['Write-GovernorState', 'heavyModelAllowed = [bool]($script:governorDependencyHealthy -and -not $ShouldParkHeavy)', 'native-heavy-model-denial-missing'],
    ['Write-GovernorState', 'localModelAllowed = [bool]($script:governorDependencyHealthy -and -not ($Active -and $ParkAllModels))', 'native-local-model-denial-missing'],
    ['Write-GovernorState', 'zeroLocalModelInvariant = [bool]($script:governorDependencyHealthy -and $ZeroLocalModelInvariant)', 'native-zero-model-proof-missing'],
    ['Invoke-Reconcile', '$modelsToPark = if ($parkAllModels) { @($loadedBefore) } else { @($heavyBefore) }', 'native-park-all-selection-missing'],
    ['Invoke-Reconcile', 'Revoke-GovernorCpuProbeContinuity', 'native-reconcile-revocation-missing'],
    ['Invoke-ImmediateVrModelEviction', 'if (-not (Test-RealAirLinkActive)) { return $false }', 'native-headset-eviction-gate-widened'],
    ['Stop-OllamaRuntimeForRealVr', 'Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction Stop', 'native-observed-runtime-stop-missing'],
    ['Invoke-GovernorWatchTick', '[void](Invoke-ImmediateVrModelEviction)', 'native-immediate-headset-eviction-missing'],
    ['Invoke-GovernorWatchTick', '$guardIntervalSeconds = if ($effective.active -and $effective.profile.parkAllModels) { 0.5 } else { 5 }', 'native-gaming-guard-cadence-widened'],
    ['Invoke-GovernorWatchTick', '$idleHeartbeatDue = ($now.ToUniversalTime() - $observedUtc).TotalSeconds -ge 5', 'native-idle-heartbeat-stale'],
    ['Read-OverrideMode', "$raw -notmatch '^\\s*\\{'", 'native-override-object-root-unchecked'],
    ['Read-OverrideMode', "if (-not (Test-Path -LiteralPath $overridePath -ErrorAction Stop)) { return 'AUTO' }", 'native-override-genuine-absence-unproven'],
    ['Read-OverrideMode', '$info.PSIsContainer -or $info.Length -lt 2 -or $info.Length -gt 32768', 'native-override-present-object-unbounded'],
    ['Read-OverrideMode', '($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0', 'native-override-reparse-point-accepted'],
    ['Read-OverrideMode', '$state.schemaVersion -is [string]', 'native-override-schema-untyped'],
    ['Read-OverrideMode', "schemaVersion -eq 'stephanos.gaming-resource-override.v1'", 'native-override-schema-unchecked'],
    ['Read-OverrideMode', '$state.mode -is [string]', 'native-override-mode-untyped'],
    ['Read-OverrideMode', "$state.mode -in @('AUTO','FORCE_ON','FORCE_OFF')", 'native-override-mode-estate-widened'],
    ['Read-OverrideMode', "return 'FORCE_ON'", 'native-corrupt-override-failure-open'],
    ['Read-PrepareLease', '$lease -isnot [pscustomobject]', 'native-lease-shape-untyped'],
    ['Read-PrepareLease', "$raw -notmatch '^\\s*\\{'", 'native-lease-object-root-unchecked'],
    ['Read-PrepareLease', '$lease.schemaVersion -isnot [string]', 'native-lease-schema-untyped'],
    ['Read-PrepareLease', '$lease.active -isnot [bool]', 'native-lease-active-untyped'],
    ['Read-PrepareLease', '$lease.processName -isnot [string]', 'native-lease-principal-untyped'],
    ['Read-PrepareLease', '$lease.profileName -isnot [string]', 'native-lease-profile-untyped'],
    ['Read-PrepareLease', '$lease.createdAtUtc -isnot [string]', 'native-lease-creation-untyped'],
    ['Read-PrepareLease', '$lease.expiresAtUtc -isnot [string]', 'native-lease-expiry-untyped'],
    ['Read-PrepareLease', '$lease.createdAtUtc -isnot [datetime]', 'native-lease-parsed-creation-untyped'],
    ['Read-PrepareLease', '$lease.expiresAtUtc -isnot [datetime]', 'native-lease-parsed-expiry-untyped'],
    ['Read-PrepareLease', '$expiry -gt $created.AddMinutes(2)', 'native-lease-expiry-unbounded'],
    ['Read-PrepareLease', '$created -gt $nowUtc.AddSeconds(5)', 'native-lease-creation-in-future'],
    ['Invoke-GovernorOneShot', 'Exit-GovernorMutationOwner -Owner $script:governorMutationOwner', 'native-owner-release-missing'],
  ];
  if (sourceContract.emptyRecovery === true) {
    for (const [literal, code] of [
      ['$exactEmpty=$info.Length -eq 0', 'empty-length'],
      ['Assert-GovernorRecoveryStateHandleV1 $stream -ExactEmpty:$exactEmpty', 'empty-handle'],
      ["phase='UNKNOWN';active=$true", 'empty-phase'],
      ['nativeProbeCustodyHeld=$true;heavyModelAllowed=$false;localModelAllowed=$false', 'empty-hold'],
      ['emptyOriginalRecoveryReceiptSha256', 'empty-receipt'],
      ['(Get-GovernorBytesDigestV1 $readback) -cne (Get-GovernorBytesDigestV1 $bytes)', 'empty-readback'],
    ]) requirements.push(['Invoke-GovernorHeldProbeRecoveryV1', literal, 'native-recovery-' + code + '-missing']);
  }
  for (const [name, literal, code] of requirements) {
    requireLiteral(findings, name ? governorFunction(source, name) : source, literal,
      'vr-governor-' + code, 'Registered native governor contract requires: ' + (name || 'entry point') + ': ' + code + '.');
  }
  const probe = governorFunction(source, 'Invoke-GovernorNativeProbe');
  const publication = governorFunction(source, 'Write-GovernorOwnedStateJsonV1');
  requirePattern(findings, publication,
    /Start-Sleep[\s\S]+continue[\s\S]+WriteAllText/,
    'vr-governor-native-publication-retry-recheck-missing',
    'Retry must re-enter owner and deadline validation after every sleep.');
  forbidPattern(findings, publication, /ConvertTo-Json|Get-Date|\$Json\s*=/,
    'vr-governor-native-publication-observation-renewed',
    'Retry must write the already-serialized observation without renewing its timestamp or attempt.');
  requirePattern(findings, governorFunction(source, 'Set-GovernorNativeCustodyHold'),
    new RegExp([
      String.raw`\$heldState\.nativeProbeAttempt\.phase='BOUND'`,
      String.raw`[\s\S]+Write-GovernorOwnedStateJsonV1 -Json \(\$heldState\|ConvertTo-Json -Depth 8\) -AllowAbandoned:\$Held`,
      String.raw`[\s\S]+\$script:governorNativeAttemptDigest=Get-GovernorBytesDigestV1`,
      String.raw`[\s\S]+\$script:governorNativeProbeOwnedHold = \$Held`,
    ].join('')),
    'vr-governor-native-bound-publication-order-unproven',
    'The owned-hold flag and attempt digest must follow successful BOUND publication.');
  requirePattern(findings, probe,
    /Set-GovernorNativeCustodyHold -Held \$true[\s\S]+\$startAttempted = \$true[\s\S]+\$started = \$child\.Start\(\)/,
    'vr-governor-native-launch-before-custody', 'Persist and bind custody before attempting any native launch.');
  requirePattern(findings, probe,
    /if \(-not \$exitProven\) \{[\s\S]+throw 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN'[\s\S]+\$script:governorNativeProbeExitProven = \$true[\s\S]+Set-GovernorNativeCustodyHold -Held \$false/,
    'vr-governor-native-release-before-exit-proof', 'An unresolved retained child must prevent custody release.');
  const recovery = governorFunction(source, 'Invoke-GovernorHeldProbeRecoveryV1');
  requirePattern(findings, recovery,
    new RegExp([
      String.raw`\$first=@\(Get-GovernorProbeCandidatesV1 \$clock\)`,
      String.raw`[\s\S]+\$second=@\(Get-GovernorProbeCandidatesV1 \$clock\)`,
      String.raw`[\s\S]+\$audit\.Flush\(\$true\)`,
      String.raw`[\s\S]+\$final=@\(Get-GovernorProbeCandidatesV1 \$clock\)`,
      String.raw`[\s\S]+\$stream\.Write\(\$bytes,0,\$bytes\.Length\)`,
    ].join('')),
    'vr-governor-native-recovery-evidence-order-unproven', 'Archive original bytes and re-prove the closed native census before retiring custody.');
  reviewAuthorityRestrictions(source, findings);
  // There is exactly one retained Process start/kill site, inside the owned
  // closed-operation probe. Shell-based legacy invocations are not admissible.
  if ((source.match(/\$child\.Start\(\)/g) || []).length !== 1
    || (source.match(/\$child\.Kill\(\)/g) || []).length !== 1
    || /&\s+\$OllamaExecutable\b/.test(source)) {
    findings.push(finding('vr-governor-native-process-estate-widened'));
  }
}

function reviewGovernor(source, findings) {
  const observed = { blobSha: blobSha(source), size: Buffer.byteLength(source, 'utf8') };
  const sourceContract = CURRENT_GOVERNOR_SOURCE_CONTRACTS.find((entry) =>
    entry.blobSha === observed.blobSha && entry.size === observed.size);
  if (!sourceContract) {
    findings.push(finding('vr-governor-source-contract-unregistered',
      'Governor bytes do not match a registered complete source contract; unknown variants require independent qualification.'));
    return;
  }
  // Future reviewer-capable registrations must not reintroduce an unbounded lease.
  if (sourceContract.reviewerReservation && (!sourceContract.typedPrepareLease || !sourceContract.dateParsedUtcLease || !sourceContract.objectRootOverride)) {
    findings.push(finding('vr-governor-reviewer-lease-contract-unqualified',
      'Reviewer-capable source requires a typed UTC creation time and a maximum two-minute prepare lease.'));
    return;
  }
  if (sourceContract.nativeCustody) {
    reviewNativeGovernor(source, findings, sourceContract);
    return;
  }
  for (const [literal, code, summary] of [
    ["[ValidateSet('Watch','Reconcile','Status','ObserveAdmission','PrepareGaming','CancelPrepare','SetAuto','ForceOn','ForceOff')][string]$Action = 'Watch'", 'vr-governor-action-estate-widened', 'Governor actions must remain the fixed nine-value surface including read-only observation.'],
    ["if ($Action -eq 'ObserveAdmission') {", 'vr-governor-readonly-admission-observation-missing', 'The fresh read-only admission observation must remain separate from reconciliation.'],
    ["$workspaceRoot = Join-Path $env:USERPROFILE 'Documents\\Stephanos-openclaw-workspace'", 'vr-governor-workspace-root-not-fixed', 'Governor state must remain inside the fixed Stephanos workspace.'],
    ["$statePath = Join-Path $stateRoot 'vr-resource-governor-current.json'", 'vr-governor-state-path-not-fixed', 'Canonical governor state path must remain fixed.'],
    ["$overridePath = Join-Path $stateRoot 'gaming-resource-override.json'", 'vr-governor-override-path-not-fixed', 'Gaming override state path must remain fixed.'],
    ["$preparePath = Join-Path $stateRoot 'gaming-resource-prepare.json'", 'vr-governor-prepare-path-not-fixed', 'Prepare lease path must remain fixed.'],
    ["$profilesPath = Join-Path $stateRoot 'gaming-resource-profiles.json'", 'vr-governor-profiles-path-not-fixed', 'Gaming profile path must remain fixed.'],
    ["$telemetryPath = Join-Path $stateRoot 'gaming-resource-governor-events.jsonl'", 'vr-governor-telemetry-path-not-fixed', 'Governor telemetry path must remain fixed.'],
    ["$lightweightModel = 'llama3.2:3b'", 'vr-governor-lightweight-identity-not-fixed', 'The lightweight fallback identity must remain explicit.'],
    ["foreach ($name in @('vrcompositor', 'vrdashboard'))", 'vr-governor-vr-runtime-signal-estate-widened', 'SteamVR detection must retain its closed process-name set.'],
    ['return -not (Test-StaleOculusDashAfterCrash)', 'vr-governor-vr-runtime-signal-estate-widened', 'OculusDash must remain protected unless the complete stale-crash evidence holds.'],
    ["$name = 'vr-maximum'", 'vr-governor-vr-profile-missing', 'VR maximum profile must remain explicit.'],
    ["$parkAllModels = $true", 'vr-governor-park-all-contract-missing', 'VR maximum must retain park-all-models behavior.'],
    ["if ($RequestedProfileName -eq 'vr-maximum')", 'vr-governor-explicit-vr-profile-gate-missing', 'Explicit VR preparation must remain a dedicated profile gate.'],
    ["function Get-LoadedOllamaModels", 'vr-governor-loaded-model-enumerator-missing', 'Loaded Ollama models must be enumerated before eviction.'],
    ["$lines = @(& $OllamaExecutable ps 2>$null)", 'vr-governor-ollama-ps-not-fixed', 'Loaded-model discovery must use only the fixed Ollama ps operation.'],
    ["function Stop-OllamaModel", 'vr-governor-model-stop-helper-missing', 'Model eviction must remain isolated in the fixed helper.'],
    ["& $OllamaExecutable stop $Model *> $null", 'vr-governor-model-stop-command-not-fixed', 'Model eviction must use only Ollama stop for the observed model identity.'],
    ["$modelsToPark = if ($parkAllModels) { @($loadedBefore) } else { @($heavyBefore) }", 'vr-governor-park-all-selection-not-fixed', 'Park-all mode must target every observed loaded model.'],
    ["localModelAllowed = -not ($Active -and $ParkAllModels)", 'vr-governor-local-model-denial-missing', 'Active park-all mode must publish local-model denial.'],
    ["zeroLocalModelInvariant = [bool]$ZeroLocalModelInvariant", 'vr-governor-zero-model-proof-missing', 'Governor state must publish the zero-local-model invariant.'],
    ["reappearanceDetected = [bool]$ReappearanceDetected", 'vr-governor-reappearance-proof-missing', 'Governor telemetry must expose model reappearance.'],
    ["reappearanceCount = [int]$ReappearanceCount", 'vr-governor-reappearance-count-missing', 'Governor telemetry must count model reappearance.'],
    ["$zeroLocalModelInvariant = [bool](", 'vr-governor-zero-model-evaluation-missing', 'The zero-model invariant must be evaluated after eviction.'],
    ["$priorParkAllModels = $false", 'vr-governor-prior-vr-latch-missing', 'VR park-all state must be carried across transient runtime-signal loss.'],
    ["$profile = $PriorState.profile", 'vr-governor-prior-profile-latch-missing', 'A protected prior VR profile must be retained for the active game session.'],
    ["$guardIntervalSeconds = if ($effective.active -and $effective.profile.parkAllModels) { 0.5 } else { 5 }", 'vr-governor-vr-guard-cadence-not-fixed', 'Active park-all VR protection must retain the stronger half-second guard.'],
    ['[void](Invoke-ImmediateVrModelEviction)', 'vr-governor-immediate-headset-eviction-missing', 'Every Watch tick must retain immediate real-headset model eviction.'],
    ['Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction Stop', 'vr-governor-bounded-runtime-suppression-missing', 'The exact source contract permits only observed-PID stopping inside real-VR Ollama suppression.'],
    ["@($prepared.loadedModelsAfter).Count -gt 0", 'vr-governor-prepare-loaded-model-failclose-missing', 'VR preparation must fail closed if any model remains loaded.'],
    ["$prepared.zeroLocalModelInvariant -ne $true", 'vr-governor-prepare-invariant-failclose-missing', 'VR preparation must fail closed when zero-model proof is absent.'],
    ["$RequestedProfileName -eq 'review-large-context'", 'vr-governor-reviewer-profile-not-fixed', 'Large-context reviewer reservation must use the fixed profile identity.'],
    ["$process -eq 'SovereignReviewer'", 'vr-governor-reviewer-process-not-fixed', 'Large-context reservation must remain bound to SovereignReviewer.'],
    ["$custom = if ($reviewerReservation) { $null } else { Get-ProfileOverride -RequestedProcessName $process }", 'vr-governor-reviewer-custom-profile-forbidden', 'Reviewer reservation must never inherit caller profile overrides.'],
    ["phase = 'REVIEWING'", 'vr-governor-reviewer-phase-missing', 'Reviewer reservation must publish a distinct non-gaming REVIEWING phase.'],
    ["reason = 'reviewer-resource-reservation'", 'vr-governor-reviewer-reason-missing', 'Reviewer reservation must publish its fixed bounded reason.'],
    ["$ProfileName -eq 'review-large-context'", 'vr-governor-reviewer-prepare-gate-missing', 'PrepareGaming must separately verify the fixed reviewer reservation.'],
    ["$ProcessName -ne 'SovereignReviewer' -or", 'vr-governor-reviewer-prepare-process-failclose-missing', 'Reviewer preparation must fail closed for any other process identity.'],
  ]) {
    // The original registered governors predate reviewer reservations. Apply
    // these extra gates only to the exact registered reviewer-capable variant.
    if (code.startsWith('vr-governor-reviewer-') && !sourceContract.reviewerReservation) continue;
    requireLiteral(findings, source, literal, code, summary);
  }

  requirePattern(
    findings,
    source,
    /if \(\$RequestedProfileName -eq 'vr-maximum'\)[\s\S]{0,500}\$parkAllModels = \$true/,
    'vr-governor-requested-vr-profile-not-park-all',
    'An explicitly requested VR maximum profile must force park-all behavior.',
  );
  if (sourceContract.reviewerReservation) {
  requirePattern(
    findings,
    source,
    /\$reviewerReservation = \[bool\]\([\s\S]{0,260}\$RequestedProfileName -eq 'review-large-context'[\s\S]{0,260}\$process -eq 'SovereignReviewer'[\s\S]{0,260}-not \$Signal\.active[\s\S]{0,260}\)/,
    'vr-governor-reviewer-reservation-not-closed',
    'Reviewer reservation must require the fixed profile, fixed process and an idle gaming signal.',
  );
  requirePattern(
    findings,
    source,
    /if \(\$Signal\.active\) \{[\s\S]{0,180}Clear-PrepareLease[\s\S]{0,500}phase = 'GAMING'[\s\S]{0,1200}phase = 'REVIEWING'/,
    'vr-governor-gaming-not-ahead-of-reviewer',
    'A real game/headset signal must clear preparation and win before REVIEWING can be projected.',
  );
  requirePattern(
    findings,
    source,
    /\[string\]\$profile\.name -eq 'review-large-context'[\s\S]{0,180}\[string\]\$profile\.processName -eq 'SovereignReviewer'[\s\S]{0,220}phase = 'REVIEWING'[\s\S]{0,160}active = \$false/,
    'vr-governor-reviewer-effective-state-widened',
    'REVIEWING must remain an inactive fixed-profile reservation rather than gaming authority.',
  );
  requireLiteral(findings, source,
    "if ($phase -in @('GAMING','PREPARING')) { return $true }",
    'vr-governor-reviewer-pending-game-cooldown-protection-missing',
    'Reviewer reservation cannot displace gaming or preparation before the cooldown is published.');
  requireLiteral(findings, source,
    '$protectedUntilUtc = $nowUtc.AddSeconds($protectedSeconds)',
    'vr-governor-reviewer-pending-cooldown-deadline-missing',
    'The original gaming cooldown duration must be materialized before reviewer admission.');
  requireLiteral(findings, source,
    'Test-ReviewerReservationBlockedByCooldown -State $PriorState',
    'vr-governor-reviewer-cooldown-protection-missing',
    'A reviewer lease cannot displace a prior protected gaming cooldown.');
  // Both admission and no-lease reconciliation must consult the *same*
  // persisted-state consistency classifier. These are source-exact gates;
  // the two reviewer-definition bootstrap P0 holds remain independent.
  requireLiteral(findings, source,
    "if ($phase -notin @('NORMAL','REVIEWING','GAMING','PREPARING','COOLDOWN')) { return $true }",
    'vr-governor-reviewer-unknown-prior-state-failclosed-missing',
    'An unknown persisted gaming phase must remain protected even when stored idle flags look safe.');
  requireLiteral(findings, source,
    "return [bool]($State.active -eq $true -or $State.localModelAllowed -eq $false)",
    'vr-governor-reviewer-contradictory-idle-protection-missing',
    'Contradictory NORMAL or REVIEWING flags must not release a gaming cooldown.');
  requireLiteral(findings, source,
    "return (Test-InconsistentGovernorIdleState -State $State)",
    'vr-governor-reviewer-admission-classifier-missing',
    'Reviewer admission must use the same protected-idle predicate as watcher reconciliation.');
  requireLiteral(findings, source,
    "$priorInconsistent = (Test-InconsistentGovernorIdleState -State $PriorState)",
    'vr-governor-reviewer-unknown-phase-reconcile-missing',
    'Watch and cancellation must classify persisted protected idle state before reconciliation.');
  requireLiteral(findings, source,
    "if ($priorWasProtected -and ($priorInconsistent -or $cooldownUntil -eq [DateTime]::MinValue)) {",
    'vr-governor-reviewer-contradictory-expired-deadline-failclosed-missing',
    'Contradictory or unknown states must reconstruct a cooldown even when a persisted deadline parses but is expired.');
  requireLiteral(findings, source,
    "throw 'GOVERNOR_PERSISTED_STATE_REQUIRED_FIELD_MISSING'",
    'vr-governor-persisted-missing-required-fields-not-rejected',
    'Present but incomplete persisted state must not become permissive NORMAL.');
  requireLiteral(findings, source,
    "throw 'GOVERNOR_PERSISTED_STATE_REQUIRED_FIELD_INVALID'",
    'vr-governor-persisted-invalid-required-types-not-rejected',
    'Wrong-typed persisted phase or permission flags must remain protected.');
  requireLiteral(findings, source,
    "throw 'GOVERNOR_PERSISTED_STATE_INVALID_SHAPE'",
    'vr-governor-unreadable-state-shape-not-rejected',
    'A persisted unreadable or non-object state cannot be mistaken for clean first boot.');
  requireLiteral(findings, source,
    "reason = 'unreadable-governor-state'",
    'vr-governor-unreadable-state-failclosed-missing',
    'Persisted source corruption must project UNKNOWN protection and a bounded cooldown.');
  requireLiteral(findings, source,
    '$recoveryProfileRequired = [bool](',
    'vr-governor-recovery-profile-check-missing',
    'Unknown or contradictory state must select a protective cooldown profile.');
  requireLiteral(findings, source,
    '($PriorState.localModelAllowed -eq $false -and -not [bool]$profile.parkAllModels)',
    'vr-governor-persisted-model-denial-recovery-missing',
    'Persisted model denial must not inherit a permissive profile.');
  requirePattern(findings, source,
    /if \(\$recoveryProfileRequired\) \{[\s\S]{0,270}lightweightOnly = \$true[\s\S]{0,95}parkAllModels = \$true/,
    'vr-governor-recovery-park-all-contract-missing',
    'Recovered corrupt or denied state must deny heavy and all local models.');
  if (sourceContract.corruptOverrideFailClosed) {
    const overrideReader = source.split('function Read-OverrideMode {')[1]
      ?.split('function Write-OverrideMode {')[0] || '';
    requireLiteral(findings, overrideReader,
      "if (-not (Test-Path -LiteralPath $overridePath -PathType Leaf)) { return 'AUTO' }",
      'vr-governor-override-absent-default-not-fixed',
      'Only a genuinely absent override may default to AUTO.');
    requireLiteral(findings, overrideReader,
      "schemaVersion -eq 'stephanos.gaming-resource-override.v1'",
      'vr-governor-override-schema-not-checked',
      'A present override must validate its exact schema before granting AUTO.');
    if (sourceContract.scalarOverrideSchema) {
      requireLiteral(findings, overrideReader,
        '$state.schemaVersion -is [string]',
        'vr-governor-override-schema-type-not-checked',
        'A collection-valued schema may not authorise FORCE_OFF or AUTO.');
    }
    if (sourceContract.objectRootOverride) {
      requireLiteral(findings, overrideReader,
        "$raw -notmatch '^\\s*\\{'",
        'vr-governor-override-wire-root-unchecked',
        'A persisted single-element JSON array may never become a scalar FORCE_OFF or AUTO.');
      requireLiteral(findings, overrideReader,
        '$state = $raw | ConvertFrom-Json',
        'vr-governor-override-wire-parse-not-bound',
        'Parse the same root-validated raw text, not an unverified pipeline.');
    }
    requireLiteral(findings, overrideReader,
      '$state.mode -is [string]',
      'vr-governor-override-mode-type-not-checked',
      'Wrong-typed persisted override must never become AUTO.');
    requireLiteral(findings, overrideReader,
      "return 'FORCE_ON'",
      'vr-governor-override-corrupt-failclosed-missing',
      'Unreadable or invalid persisted override must retain forced gaming protection.');
  }
  if (sourceContract.typedPrepareLease) {
    const leaseReader = source.split('function Read-PrepareLease {')[1]
      ?.split('function Get-ProfileOverride {')[0] || '';
    for (const [required, code] of [
      ['$lease -isnot [pscustomobject]', 'vr-governor-prepare-lease-object-type-unchecked'],
      ["$raw -notmatch '^\\s*\\{'", 'vr-governor-prepare-lease-root-array-unchecked'],
      ['$lease.schemaVersion -isnot [string]', 'vr-governor-prepare-lease-schema-type-unchecked'],
      ['$lease.active -isnot [bool]', 'vr-governor-prepare-lease-active-type-unchecked'],
      ['$lease.processName -isnot [string]', 'vr-governor-prepare-lease-principal-type-unchecked'],
      ['$lease.profileName -isnot [string]', 'vr-governor-prepare-lease-profile-type-unchecked'],
      ['$lease.createdAtUtc -isnot [string]', 'vr-governor-prepare-lease-created-type-unchecked'],
      ['$lease.expiresAtUtc -isnot [string]', 'vr-governor-prepare-lease-expiry-type-unchecked'],
      ['$expiry -gt $created.AddMinutes(2)', 'vr-governor-prepare-lease-unbounded-expiry'],
      ['$created -gt $nowUtc.AddSeconds(5)', 'vr-governor-prepare-lease-future-created'],
      ['Clear-PrepareLease', 'vr-governor-prepare-lease-corrupt-cleanup-missing'],
    ]) requireLiteral(findings, leaseReader, required, code,
      'A persisted reviewer reservation must remain a typed, bounded two-minute lease.');
    if (sourceContract.dateParsedUtcLease) {
      for (const required of [
        '$lease.createdAtUtc -isnot [datetime]',
        '$lease.expiresAtUtc -isnot [datetime]',
        '$lease.createdAtUtc.ToUniversalTime().ToString',
        '$lease.expiresAtUtc.ToUniversalTime().ToString',
        'TryParse($createdText', 'TryParse($expiryText',
      ]) requireLiteral(findings, leaseReader, required,
        'vr-governor-prepare-lease-date-normalization-missing',
        'ISO UTC JSON strings parsed as DateTime must retain bounded scalar custody.');
    }
  }
  requireLiteral(findings, source,
    'REVIEWER_RESERVATION_BLOCKED_BY_GAMING_COOLDOWN',
    'vr-governor-reviewer-cooldown-preflight-missing',
    'The reviewer admission path must reject a protected cooldown before writing a lease.');
  }
  requirePattern(
    findings,
    source,
    /\$runtimeReappearanceDetected = \[bool\]\([\s\S]{0,700}\$PriorState\.localModelAllowed -eq \$false[\s\S]{0,700}\$modelReappearanceDetected = \[bool\]\([\s\S]{0,700}\$PriorState\.localModelAllowed -eq \$false/,
    'vr-governor-reappearance-not-protection-bound',
    'Both runtime and model reappearance must remain bound to an already protected session.',
  );
  requireLiteral(findings, source,
    '$reappearanceDetected = [bool]($runtimeReappearanceDetected -or $modelReappearanceDetected)',
    'vr-governor-reappearance-composition-missing',
    'Reappearance evidence must retain both independently protected sources.');
  requirePattern(
    findings,
    source,
    /evictionHealthy = \[bool\]\([\s\S]{0,300}\$ZeroLocalModelInvariant/,
    'vr-governor-eviction-health-not-zero-model-bound',
    'Eviction health must include the zero-model invariant.',
  );
  reviewAuthorityRestrictions(source, findings);

  const ollamaInvocations = source.split(/\r?\n/).filter((line) => /&\s+\$OllamaExecutable\b/.test(line));
  if (ollamaInvocations.length !== 2
    || ollamaInvocations.some((line) => !/\$OllamaExecutable (?:ps|stop \$Model)/.test(line))) {
    findings.push(finding(
      'vr-governor-ollama-command-estate-widened',
      'The Ollama command estate must remain exactly ps plus stop of an observed model.',
    ));
  }
}

export function analyzeWindowsAuthorityVrResourceGovernorReviewV1(input = {}) {
  // Fail closed rather than coercing collection identities into trusted source claims.
  const hasIdentity = ownDataFields(input, ['repository', 'sourceHead', 'analysis']);
  const repository = hasIdentity && typeof input.repository === 'string' ? input.repository : '';
  const sourceHead = hasIdentity && typeof input.sourceHead === 'string' ? input.sourceHead : '';
  if (repository !== REPOSITORY || !SHA.test(sourceHead) || !exactEscalation(input.analysis)) {
    return Object.freeze({
      schemaVersion: SCHEMA,
      eligible: false,
      clean: false,
      reviewedPaths: Object.freeze([]),
      findings: Object.freeze([]),
      proofRefs: Object.freeze([]),
      sourceMutationAllowed: false,
      mergeAuthority: false,
      runtimeMutationAllowed: false,
      providerQualificationAuthority: false,
      finalVerdict: 'WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_SPECIALIST_NOT_APPLICABLE',
    });
  }

  const sources = ownDataFields(input, ['sources']) && !types.isProxy(input.sources)
    && Array.isArray(input.sources) ? input.sources : [];
  const source = sources.length === 1 ? Object.getOwnPropertyDescriptor(sources, '0')?.value : null;
  const findings = [];
  const proofRefs = [];
  if (!exactSource(source, repository, sourceHead)) {
    findings.push(finding('windows-authority-vr-resource-governor-source-evidence-invalid'));
  } else {
    reviewGovernor(source.content, findings);
    // A rejected P0 source is never positive custody proof, even with a self-consistent envelope.
    if (findings.length === 0) proofRefs.push(
      'proofs/windows-authority-vr-resource-governor/'
      + PATH + '@' + sourceHead + '#' + source.blobSha + ':' + source.size,
    );
  }
  if (sources.length !== 1) findings.push(finding('windows-authority-vr-resource-governor-source-estate-widened'));

  const clean = findings.length === 0;
  return Object.freeze({
    schemaVersion: SCHEMA,
    eligible: true,
    clean,
    reviewedPaths: WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_PATHS_V1,
    findings: Object.freeze(findings),
    proofRefs: Object.freeze(proofRefs),
    sourceMutationAllowed: false,
    mergeAuthority: false,
    runtimeMutationAllowed: false,
    providerQualificationAuthority: false,
    finalVerdict: clean
      ? 'WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_SPECIALIST_CLEAN'
      : 'WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_SPECIALIST_FINDINGS',
  });
}
