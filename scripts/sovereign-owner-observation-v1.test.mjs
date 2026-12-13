// Explicit proof entry for the registered node-changed escrow profile.
// Native installation/commissioning is a separate Windows acceptance boundary.
import './sovereign-fixed-runtime-installer-v1.test.mjs';
import './sovereign-fixed-runtime-adoption-v1.test.mjs';
import './sovereign-fixed-runtime-directory-package-v1.test.mjs';
import './sovereign-fixed-runtime-install-source-package-v1.test.mjs';
import './sovereign-fixed-runtime-identity-v1.test.mjs';
import './sovereign-fixed-runtime-parent-v1.test.mjs';
import './sovereign-fixed-runtime-source-closure-guard.test.mjs';
import './battle-bridge-mobile-install-release-v1.test.mjs';
import './battle-bridge-post-sync-refresh.test.mjs';
import '../shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs';
import '../shared/agents/postSyncGovernorDiagnosticV1.test.mjs';
import '../shared/agents/sovereignSignedExecutorObservationV1.test.mjs';
import '../shared/agents/windowsAuthoritySovereignFixedRuntimeReviewV1.test.mjs';
import '../shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs';
import './sovereign-owner-observation-source-adoption-v1.test.mjs';
import './build-sovereign-owner-observer-artifacts-v1.test.mjs';
import './sovereign-owner-observer-entry-custody-v1.test.mjs';
import './sovereign-owner-observation-native-acl-v1.test.mjs';
import './sovereign-owner-observation-acl-v1.test.mjs';
import './guard-launcher-scripts.test.mjs';
import '../tests/import-guard.test.mjs';
import './governor-progress-repair.test.mjs';
import './sovereign-source-fixture-python-v1.test.mjs';
import './sovereign-source-fixture-current-git-capsule-v1.test.mjs';
import './sovereign-source-fixture-stage-v1.test.mjs';
import './windows/request-battle-bridge-recovery-openclaw.test.mjs';
import './battle-bridge-recovery-canonical-mailbox-authority.test.mjs';
import './battle-bridge-recovery-mesh-installer.test.mjs';
import './battle-bridge-recovery-wake-safe-blocker.test.mjs';
import '../shared/agents/sovereignCommanderChatGPTTunnel.test.mjs';
import '../shared/agents/forgeWsl2DesktopBootstrapProductionV1.test.mjs';
import '../shared/agents/forgeShadowWsl2AuthorizationV1.test.mjs';
import '../shared/agents/windowsAuthorityForgeWsl2PrerequisiteReviewV1.test.mjs';
import './sovereign-core-retirement-artifact-v1.test.mjs';
import './build-sovereign-core-retirement-artifacts-v1.test.mjs';
import './sovereign-core-retirement-entry-v1.test.mjs';
import '../stephanos-server/services/programmeAuthorityService.test.js';
import '../shared/agents/executionReceiptV1.test.mjs';
import './sovereign-core-retirement-ci-contract-v1.test.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OWNER_OBSERVER_SOURCE_PATHS_V1, buildOwnerObserverInstallerCandidateV1,
  buildOwnerObserverInstallerHeaderV1, buildOwnerObserverSourceManifestV1,
  FIXED_RUNTIME_SOURCE_PATHS_V1, FIXED_RUNTIME_SOURCE_MEMBER_LIMIT_V1 } from './sovereign-fixed-runtime-installer-candidate-v1.mjs';
import { classifyPostSyncRefresh, executePostSyncRefreshPlan, POST_SYNC_REFRESH_CLASSIFICATIONS,
  POST_SYNC_REFRESH_TARGETS } from '../shared/agents/postSyncRuntimeRefreshCoordinator.mjs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function observerInput() {
  return { expectedMain: 'a'.repeat(40), sourceTree: 'b'.repeat(40),
    operatorSid: 'S-1-5-21-1-2-3-1001',
    records: OWNER_OBSERVER_SOURCE_PATHS_V1.map(path => {
      const bytes = Buffer.from('Test-only source capture: ' + path + '\n');
      return { path, contentBase64: bytes.toString('base64'),
        blobSha: createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex'),
        materializedSha256: digest(bytes) };
    }) };
}
const sorted = values => [...values].sort();
function image(managed) {
  const bytes = Buffer.alloc(1024);
  bytes.writeUInt16LE(0x5a4d, 0); bytes.writeUInt32LE(128, 60);
  bytes.writeUInt32LE(0x4550, 128); bytes.writeUInt16LE(0x8664, 132);
  bytes.writeUInt16LE(0x20b, 152);
  if (managed) bytes.writeUInt32LE(512, 128 + 24 + 112 + 14 * 8);
  return bytes;
}

test('native source adoption never invokes compilation, installation, tasks or recovery', async () => {
  const paths = [
    'scripts/windows/SovereignOwnerObservationNativeV1.cs',
    'scripts/windows/SovereignOwnerObservationIdentityV1.cs',
    'scripts/windows/SovereignOwnerObservationPipeV1.cs',
    'scripts/windows/SovereignOwnerObservationNativeSupportV1.h',
    'scripts/windows/SovereignOwnerObservationLauncherV1.cpp',
    'scripts/windows/SovereignOwnerObservationInstallerV1.cpp',
    'scripts/windows/build-sovereign-owner-observer-native-v1.ps1',
    'scripts/build-sovereign-owner-observer-artifacts-v1.mjs',
    'scripts/windows/test-sovereign-owner-observation-v1.ps1',
    'scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp',
  ];
  const plan = classifyPostSyncRefresh(paths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.targetIds, []); assert.equal(plan.noRuntimePathCount, paths.length);
  let calls = 0;
  const adapters = Object.fromEntries(['refreshUi', 'proveVrAtlas', 'restartBackend', 'restartMissionWorker',
    'restartGitHubMailbox', 'refreshSovereignCommander', 'confirmNaturalReload',
    'compileObserver', 'installObserver', 'startObserver', 'recoverCore'].map(key => [key, () => { calls++; assert.fail(key); }]));
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths: paths, adapters });
  assert.equal(result.ok, true); assert.equal(calls, 0); assert.deepEqual(result.results, []);
  assert.equal(Object.hasOwn(result, 'nativeQualificationGranted'), false);
  assert.deepEqual(classifyPostSyncRefresh(['scripts/windows/sovereign-owner-observation-client-v1.ps1']).targetIds,
    [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  for (const path of ['shared/agents/sovereignSignedExecutorObservationV1.mjs',
    'shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs']) {
    assert.ok(classifyPostSyncRefresh([path]).targetIds.includes(POST_SYNC_REFRESH_TARGETS.MISSION_WORKER));
  }
  assert.equal(classifyPostSyncRefresh(['scripts/windows/SovereignOwnerObservationInstallerV2.cpp']).classification,
    POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
});

test('captured observer closure agrees across installer and native entry without adding normal host roots', () => {
  const identity = source('scripts/windows/SovereignOwnerObservationIdentityV1.cs');
  const csList = identity.match(/RequiredSourcePaths\s*=\s*\{([\s\S]*?)\};/)?.[1];
  assert.ok(csList, 'native consumer must declare its exact closed source inventory');
  assert.deepEqual(sorted([...csList.matchAll(/"([^"]+)"/g)].map(row => row[1])),
    sorted(OWNER_OBSERVER_SOURCE_PATHS_V1));
  assert.equal(new Set(OWNER_OBSERVER_SOURCE_PATHS_V1).size, OWNER_OBSERVER_SOURCE_PATHS_V1.length);
  assert.equal(OWNER_OBSERVER_SOURCE_PATHS_V1.some(path => /install-.*\.ps1$|observer-compiler/.test(path)), false);
  assert.ok(OWNER_OBSERVER_SOURCE_PATHS_V1.includes('scripts/windows/SovereignOwnerObservationInstallerV1.cpp'));
  for (const path of OWNER_OBSERVER_SOURCE_PATHS_V1.filter(path => path.endsWith('.cs'))) {
    assert.equal(FIXED_RUNTIME_SOURCE_PATHS_V1.includes(path), false);
    // The privileged binary has no process-control, filesystem mutation or
    // token-privilege API. Fixed on-demand task invocation stays in the client.
    assert.doesNotMatch(source(path), /extern\s+\w+\s+(?:TerminateProcess|CreateProcess\w*|DeleteFile\w*|MoveFile\w*|AdjustTokenPrivileges|SetTokenInformation)\s*\(/);
  }
});

test('normal fixed profile and separate caretaker observation retain their exact source boundaries', () => {
  assert.equal(FIXED_RUNTIME_SOURCE_PATHS_V1.length, FIXED_RUNTIME_SOURCE_MEMBER_LIMIT_V1);
  assert.equal(new Set(FIXED_RUNTIME_SOURCE_PATHS_V1).size, FIXED_RUNTIME_SOURCE_PATHS_V1.length);
  for (const path of ['shared/agents/boundedParallelConstructionLanesV1.mjs',
    'shared/vendor/babel-parser-7.29.2.cjs', 'shared/vendor/babel-parser-7.29.2.LICENSE.txt']) {
    assert.ok(FIXED_RUNTIME_SOURCE_PATHS_V1.includes(path), path);
  }
  for (const path of ['scripts/windows/run-sovereign-commander-hidden.ps1',
    'scripts/windows/run-vr-resource-governor.ps1', 'scripts/windows/stephanos-core-process-observation.ps1',
    'scripts/windows/sovereign-owner-observation-client-v1.ps1']) {
    assert.ok(OWNER_OBSERVER_SOURCE_PATHS_V1.includes(path));
    assert.equal(FIXED_RUNTIME_SOURCE_PATHS_V1.includes(path), false);
  }
  assert.equal(OWNER_OBSERVER_SOURCE_PATHS_V1.length, 17);
});

test('native observer package binds exact artifacts and metadata cannot create build or installation authority', () => {
  const input = { ...observerInput(), observerBytes: image(true), launcherBytes: image(false), installerBytes: image(false) };
  const candidate = buildOwnerObserverInstallerCandidateV1(input);
  assert.equal(candidate.schemaVersion, 'stephanos.owner-observer-installer-candidate.v1');
  assert.equal(digest(candidate.installerBytes), candidate.installerSha256);
  assert.equal(digest(candidate.observerBytes), candidate.observerSha256);
  assert.equal(digest(candidate.launcherBytes), candidate.launcherSha256);
  assert.equal(digest(candidate.installationReceiptBytes), candidate.installationReceiptSha256);
  assert.deepEqual(Object.keys(JSON.parse(candidate.installationReceiptBytes)),
    ['SchemaVersion', 'SourceHead', 'SourceTree', 'OperatorSid', 'HelperSha256', 'LauncherSha256', 'ManifestSha256']);
  assert.equal(candidate.script, undefined); assert.equal(candidate.encodedCommand, undefined);
  assert.deepEqual(candidate.installerArguments, []);
  assert.equal(candidate.requiresHeldNativeImageApproval, true);
  for (const field of ['independentSourceAuthorityProven', 'operatorApprovalProven',
    'nativeBuildProven', 'elevationPerformed', 'installed', 'custodyReleased']) assert.equal(candidate[field], false);
  const redirected = buildOwnerObserverInstallerCandidateV1({ ...input,
    entry: 'C:/PRIVATE_CANARY.ps1', slot: 'CallerAuthority', paths: ['C:/PRIVATE_CANARY.ps1'] });
  assert.equal(redirected.artifactBindingSha256, candidate.artifactBindingSha256);
  input.installerBytes.fill(0);
  assert.equal(digest(candidate.installerBytes), candidate.installerSha256, 'captured image is independent of caller memory');
  input.installerBytes = image(false);
  for (const records of [input.records.slice(1), [...input.records, input.records[0]],
    input.records.map((row, index) => index === 0 ? { ...row, blobSha: 'f'.repeat(40) } : row),
    input.records.map((row, index) => index === 0 ? { ...row, path: 'scripts/../outside.ps1' } : row)]) {
    assert.throws(() => buildOwnerObserverInstallerCandidateV1({ ...input, records }),
      /FIXED_INSTALL_(?:EXACT_SOURCE_REQUIRED|SOURCE_RECORD_INVALID|SOURCE_BLOB_MISMATCH)/);
  }
  for (const [field, bytes] of [['installerBytes', image(true)], ['launcherBytes', image(true)],
    ['observerBytes', image(false)], ['installerBytes', Buffer.alloc(50)]]) {
    assert.throws(() => buildOwnerObserverInstallerCandidateV1({ ...input, [field]: bytes }),
      /OWNER_OBSERVER_(?:IMAGE_BOUND|IMAGE_ROLE_MISMATCH)/);
  }
});

test('managed manifest and unmanaged package share deterministic ordinal source identities', () => {
  const input = { ...observerInput(), observerBytes: image(true), launcherBytes: image(false) };
  const expected = [...OWNER_OBSERVER_SOURCE_PATHS_V1].sort();
  const manifest = JSON.parse(buildOwnerObserverSourceManifestV1(input).manifestBytes);
  const header = buildOwnerObserverInstallerHeaderV1(input).packageHeader;
  const members = header.split('inline const SourceMemberV1 SourceMembers[]={\n')[1].split('\n};')[0];
  const nativeRows = [...members.matchAll(/\{L("[^"]+"),"([a-f0-9]{40})","([a-f0-9]{64})"\}/g)]
    .map(row => ({ Path: JSON.parse(row[1]), GitBlobSha: row[2], Sha256: row[3] }));
  assert.deepEqual(manifest.Files.map(row => row.Path), expected);
  assert.deepEqual(nativeRows, manifest.Files);
  for (let offset = 0; offset < input.records.length; offset++) {
    const records = [...input.records.slice(offset), ...input.records.slice(0, offset)];
    assert.equal(buildOwnerObserverInstallerHeaderV1({ ...input, records }).packageHeader, header);
  }
});

const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const literal = text => "'" + text.replaceAll("'", "''") + "'";
const runWindows = script => execFileSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive',
  '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
{ encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 65536 }).trim();

test('actual governor lifecycle keeps complete recensus and every mutation inside its original owner',
  { skip: process.platform !== 'win32' }, () => {
    const path = fileURLToPath(new URL('./windows/run-sovereign-commander-hidden.ps1', import.meta.url));
    const script = String.raw`$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile(__PATH__,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'CARETAKER_PARSE_FAILED'}
$nodes=@($ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq 'Invoke-VrResourceGovernorLifecycle'},$true))
if($nodes.Count -ne 1){throw 'EXACT_LIFECYCLE_REQUIRED'}
. ([scriptblock]::Create($nodes[0].Extent.Text))
$vrGovernorScript='C:\fixture\run-vr-resource-governor.ps1';$repoRoot='C:\fixture';$powershellExecutable='C:\fixture\powershell.exe'
function Require([bool]$value){if(-not $value){throw 'OWNER_BOUNDARY_VIOLATED'}}
function Enter-GovernorMutationOwner{
 $script:events.Add('enter');$script:held=$script:mode -ne 'busy'
 return [pscustomobject]@{acquired=$script:held;abandoned=$script:mode -eq 'abandoned'}
}
function Exit-GovernorMutationOwner{param($Owner) Require $script:held;$script:events.Add('exit');$script:held=$false}
function Get-VrResourceGovernorProcesses{
 Require $script:held;$script:events.Add('observe');$script:vrGovernorInventoryComplete=$script:mode -ne 'unknown'
 return @()
}
function Get-VrResourceGovernorProgress{param($Process) Require $script:held;$script:events.Add('progress');return [pscustomobject]@{updatedAtUtc='2026-12-13T00:00:00.000Z';custodyHeld=$false;fresh=$true}}
function Set-VrResourceGovernorCustodyHold{param([bool]$Held) Require $script:held;Require $Held;$script:events.Add('custody-hold')}
function Start-Process{
 param($FilePath,$ArgumentList,$WorkingDirectory,$WindowStyle,[switch]$PassThru)
 Require $script:held;Require ($WindowStyle -ceq 'Hidden');$script:events.Add('start')
 $child=[pscustomobject]@{Id=1234};$child|Add-Member -MemberType ScriptMethod -Name Dispose -Value {};return $child
}
foreach($case in @('start','busy','unknown','abandoned')){
 $script:mode=$case;$script:held=$false;$script:events=[Collections.Generic.List[string]]::new()
 $script:vrGovernorInventoryComplete=$true
 $result=Invoke-VrResourceGovernorLifecycle -ExpectedProcess $null -ExpectedAbsent $true -ProgressProven $false
 Require (-not $script:held)
 if($case -ceq 'start'){Require ($result.startRequested -and $result.startedPid -eq 1234 -and ($script:events -join ',') -ceq 'enter,observe,progress,start,exit')}
 elseif($case -ceq 'busy'){Require ($result.blocker -ceq 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY' -and ($script:events -join ',') -ceq 'enter')}
 elseif($case -ceq 'unknown'){Require ($result.blocker -ceq 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN' -and ($script:events -join ',') -ceq 'enter,observe,exit')}
 else{Require ($result.blocker -ceq 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN' -and ($script:events -join ',') -ceq 'enter,custody-hold,exit')}
}
[Console]::Write('GOVERNOR_COMMON_OWNER_FIXTURES=4')`.replace('__PATH__', literal(path));
    assert.equal(runWindows(script), 'GOVERNOR_COMMON_OWNER_FIXTURES=4');
  });
