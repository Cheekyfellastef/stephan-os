import { CANONICAL_MAILBOX_ISSUE as activeMailboxIssueForTest } from './canonicalMailboxAuthorityV1.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { win32 } from 'node:path';
import test from 'node:test';

import {
  STARFIELD_VR_DELIVERY_STATUS_OPERATION,
  STARFIELD_VR_SHORTCUT_INSTALL_OPERATION,
  executeStarfieldVrBattleBridgeCommand,
  projectStarfieldVrBattleBridgeCommand,
  validateStarfieldVrBattleBridgeCommandShape,
} from './starfieldVrBattleBridgeMailboxV1.mjs';

const HEAD = 'a'.repeat(40);
const INSTALLER_BLOB = '1'.repeat(40);
const PROBE_BLOB = '2'.repeat(40);
const ENV = { USERPROFILE: 'C:\\Users\\Stephan', SystemRoot: 'C:\\Windows' };
const NODE = 'C:\\Program Files\\nodejs\\node.exe';
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const SPLASH = 'C:\\Users\\Stephan\\Documents\\GitHub\\stephan-os\\scripts\\windows\\launch-starfield-vr-with-splash.ps1';
const PROFILE = 'C:\\Users\\Stephan\\Documents\\Stephanos-openclaw-workspace\\vr\\starfield-vr-launch-profile.json';
const EXPECTED_ARGUMENTS = `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${SPLASH}" -ProfilePath "${PROFILE}"`;
const REPOSITORY = win32.resolve(ENV.USERPROFILE, 'Documents', 'GitHub', 'stephan-os');
const SOURCE_PATHS = [
  'scripts/windows/install-starfield-vr-desktop-shortcut.ps1',
  'scripts/windows/launch-starfield-vr-with-splash.ps1',
  'scripts/windows/launch-starfield-vr.ps1',
  'scripts/starfield-vr-provider-slot.mjs',
  'shared/agents/starfieldVrLaunchPolicy.mjs',
  'scripts/starfield-vr-updates.mjs',
  'shared/agents/starfieldVrUpdatesV1.mjs',
  'scripts/windows/starfield2vr-attended-first-run.mjs',
  'scripts/windows/starfield2vr-attended-attempt-marker.mjs',
  'scripts/windows/starfield2vr-title-exit-correlation.mjs',
  'scripts/windows/starfield2vr-title-exit-read.mjs',
  'scripts/windows/starfield2vr-title-observer-preflight.mjs',
  'scripts/windows/starfield2vr-title-observer.ps1',
  'scripts/windows/starfield2vr-title-process-exit-witness.cs',
  'scripts/windows/starfield2vr-title-screen-adapter.ps1',
  'shared/agents/vrTransportEvidenceV1.mjs',
  'shared/agents/starfield2VrTitleScreenAdmissionV1.mjs',
];
const INSTALLER_SOURCE = readFileSync(new URL('../../scripts/windows/install-starfield-vr-desktop-shortcut.ps1', import.meta.url), 'utf8');
const PRODUCER_SCHEMA = /schemaVersion = '(stephanos\.starfield-vr-shortcut-install\.v[0-9]+)'/.exec(INSTALLER_SOURCE)?.[1];
const SPLASH_BYTES = Buffer.from('# reviewed splash fixture\r\n');
const SPLASH_SHA256 = createHash('sha256').update(SPLASH_BYTES).digest('hex');

function readSplash(path) {
  assert.equal(path, SPLASH, 'the handler may read only the canonical splash for receipt binding');
  return SPLASH_BYTES;
}

function installReceipt(overrides = {}) {
  return {
    schemaVersion: PRODUCER_SCHEMA,
    writtenAtUtc: '2026-09-16T00:30:00.000Z',
    goal: 1591,
    workerGoal: 1595,
    shortcutName: 'Starfield VR',
    shortcutPath: win32.resolve(ENV.USERPROFILE, 'Desktop', 'Starfield VR.lnk'),
    targetPath: POWERSHELL,
    arguments: EXPECTED_ARGUMENTS,
    workingDirectory: REPOSITORY,
    splashLauncherScript: SPLASH,
    splashLauncherSha256: SPLASH_SHA256,
    sourceHead: HEAD,
    sourceClean: true,
    sourcePaths: [...SOURCE_PATHS],
    launcherScript: win32.resolve(REPOSITORY, 'scripts/windows/launch-starfield-vr.ps1'),
    profilePath: PROFILE,
    iconPath: POWERSHELL,
    created: true,
    finalVerdict: 'STARFIELD_VR_SHORTCUT_INSTALLED',
    ...overrides,
  };
}

function command(operation = STARFIELD_VR_DELIVERY_STATUS_OPERATION, overrides = {}) {
  return {
    schemaVersion: 'stephanos.battle-bridge-github-command.v1',
    requestId: 'starfield-vr-status-20260916',
    operation,
    repository: 'Cheekyfellastef/stephan-os',
    issueNumber: activeMailboxIssueForTest,
    branch: 'main',
    operatorApproval: 'operator-approved',
    expectedHead: HEAD,
    expiresAt: '2026-09-16T04:00:00.000Z',
    ...overrides,
  };
}

function observation(overrides = {}) {
  return {
    schemaVersion: 'stephanos.starfield-vr-local-delivery-observation.v1',
    observedAtUtc: '2026-09-16T00:30:00.000Z',
    desktopIconPresent: false,
    splashWrapperPresent: true,
    shortcutTargetPath: '',
    shortcutArguments: '',
    shortcutRoutesThroughSplash: false,
    installerReceiptPresent: false,
    installerReceiptVerdict: '',
    installedSourceHead: HEAD,
    ...overrides,
  };
}

function shortcutInspection(overrides = {}) {
  return {
    present: true,
    shortcutPath: 'C:\\Users\\Stephan\\Desktop\\Starfield VR.lnk',
    targetPath: POWERSHELL,
    arguments: EXPECTED_ARGUMENTS,
    ...overrides,
  };
}

function success(stdout) {
  return { status: 0, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), stderr: '', error: null };
}

function gitResult(args, overrides = {}) {
  if (args[0] === 'rev-parse' && args[1] === 'HEAD') return success(`${HEAD}\n`);
  if (args[0] === 'ls-remote' && args[1] === 'origin' && args[2] === 'refs/heads/main') {
    return success(`${overrides.githubMainHead || HEAD}\trefs/heads/main\n`);
  }
  if (args[0] === 'rev-parse' && /install-starfield-vr-desktop-shortcut\.ps1$/.test(args[1])) {
    return success(`${overrides.installerCommittedBlob || INSTALLER_BLOB}\n`);
  }
  if (args[0] === 'rev-parse' && /starfield-vr-delivery-truth-probe\.mjs$/.test(args[1])) {
    return success(`${overrides.probeCommittedBlob || PROBE_BLOB}\n`);
  }
  if (args[0] === 'hash-object' && /install-starfield-vr-desktop-shortcut\.ps1$/i.test(args.at(-1))) {
    return success(`${overrides.installerWorkingBlob || INSTALLER_BLOB}\n`);
  }
  if (args[0] === 'hash-object' && /starfield-vr-delivery-truth-probe\.mjs$/i.test(args.at(-1))) {
    return success(`${overrides.probeWorkingBlob || PROBE_BLOB}\n`);
  }
  throw new Error(`unexpected git args ${JSON.stringify(args)}`);
}

function spawnHarness({ installed = false, shortcut = shortcutInspection(), gitOverrides = {}, receipt = installReceipt(), observationOverrides = {} } = {}) {
  const calls = [];
  const probeObservation = observation({ ...(installed ? {
    desktopIconPresent: true,
    splashWrapperPresent: true,
    shortcutRoutesThroughSplash: true,
    installerReceiptPresent: true,
    installerReceiptVerdict: 'STARFIELD_VR_SHORTCUT_INSTALLED',
  } : {}), ...observationOverrides });
  return {
    calls,
    spawnSyncFn(executable, args, options) {
      calls.push({ executable, args, options });
      if (executable === 'git') return gitResult(args, gitOverrides);
      if (executable === NODE) return success(probeObservation);
      if (/powershell\.exe$/i.test(executable) && args.includes('-File')) {
        return success(receipt);
      }
      if (/powershell\.exe$/i.test(executable) && args.includes('-Command')) return success(shortcut);
      throw new Error(`unexpected executable ${executable}`);
    },
  };
}

test('Starfield VR commands require exact-head closed-world envelope and forbid caller paths', () => {
  assert.equal(validateStarfieldVrBattleBridgeCommandShape(command()).ok, true);
  const missingHead = validateStarfieldVrBattleBridgeCommandShape(command(undefined, { expectedHead: '' }));
  assert.equal(missingHead.ok, false);
  assert.equal(missingHead.blocker, 'STARFIELD_VR_EXPECTED_HEAD_REQUIRED');
  for (const field of ['path', 'script', 'command', 'executable', 'args', 'profilePath', 'pid']) {
    const verdict = validateStarfieldVrBattleBridgeCommandShape(command(undefined, { [field]: 'unsafe' }));
    assert.equal(verdict.ok, false, field);
    assert.equal(verdict.blocker, 'STARFIELD_VR_FIELD_NOT_ALLOWED', field);
    assert.equal(verdict.field, field);
  }
});

test('projection preserves only the ordinary canonical command envelope', () => {
  const projected = projectStarfieldVrBattleBridgeCommand(command());
  assert.equal(projected.ok, true);
  assert.deepEqual(Object.keys(projected.command).sort(), [
    'branch', 'expectedHead', 'expiresAt', 'issueNumber', 'operation', 'operatorApproval',
    'repository', 'requestId', 'schemaVersion',
  ]);
  assert.equal(projected.command.expectedHead, HEAD);
});

test('read operation verifies canonical committed probe identity and inspects actual shortcut without mutation', async () => {
  const harness = spawnHarness();
  const result = await executeStarfieldVrBattleBridgeCommand(command(), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, true);
  assert.equal(result.finalVerdict, 'STARFIELD_VR_DELIVERY_STATUS_NOT_INSTALLED');
  assert.equal(result.installed, false);
  assert.equal(result.observation.desktopIconPresent, false);
  assert.equal(harness.calls.length, 5);
  assert.deepEqual(harness.calls[0].args, ['rev-parse', 'HEAD']);
  assert.deepEqual(harness.calls[1].args, ['rev-parse', `${HEAD}:scripts/starfield-vr-delivery-truth-probe.mjs`]);
  assert.deepEqual(harness.calls[2].args.slice(0, 3), [
    'hash-object', '--path=scripts/starfield-vr-delivery-truth-probe.mjs', '--',
  ]);
  assert.equal(harness.calls[2].args.includes('--no-filters'), false);
  assert.equal(harness.calls[3].executable, NODE);
  assert.equal(harness.calls[4].executable, POWERSHELL);
  assert.equal(harness.calls[4].args.includes('-Command'), true);
  assert.equal(harness.calls[4].options.shell, false);
  assert.equal(result.arbitraryShellAllowed, false);
  assert.equal(result.arbitraryPowerShellAllowed, false);
  assert.equal(result.arbitraryPathAllowed, false);
  assert.equal(result.profileOverrideAllowed, false);
  assert.equal(result.launchAllowed, false);
});

test('read receipt verdict carries installed truth without publishing local filesystem paths', async () => {
  const harness = spawnHarness({ installed: true });
  const result = await executeStarfieldVrBattleBridgeCommand(command(), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, true);
  assert.equal(result.installed, true);
  assert.equal(result.finalVerdict, 'STARFIELD_VR_DELIVERY_STATUS_INSTALLED');
});

test('install operation verifies current protected main and both scripts before mutation and requires actual shortcut route proof', async () => {
  const harness = spawnHarness({ installed: true });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, true);
  assert.equal(result.installed, true);
  assert.equal(result.finalVerdict, 'STARFIELD_VR_SHORTCUT_INSTALL_PROVEN');
  assert.equal(harness.calls.length, 9);
  assert.deepEqual(harness.calls[1].args, ['ls-remote', 'origin', 'refs/heads/main']);
  assert.deepEqual(harness.calls[3].args.slice(0, 3), [
    'hash-object', '--path=scripts/windows/install-starfield-vr-desktop-shortcut.ps1', '--',
  ]);
  assert.deepEqual(harness.calls[5].args.slice(0, 3), [
    'hash-object', '--path=scripts/starfield-vr-delivery-truth-probe.mjs', '--',
  ]);
  const firstPowerShellIndex = harness.calls.findIndex((call) => /powershell\.exe$/i.test(call.executable));
  assert.equal(firstPowerShellIndex, 6);
  assert.equal(harness.calls.slice(0, firstPowerShellIndex).every((call) => call.executable === 'git'), true);
  const installerCall = harness.calls[firstPowerShellIndex];
  assert.deepEqual(installerCall.args.slice(0, 5), [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
  ]);
  assert.equal(installerCall.args.length, 6);
  assert.match(installerCall.args[5], /install-starfield-vr-desktop-shortcut\.ps1$/i);
  assert.equal(result.observation.shortcutTargetPath, POWERSHELL);
  assert.equal(result.observation.shortcutArguments, EXPECTED_ARGUMENTS);
  assert.equal(result.observation.shortcutRoutesThroughSplash, true);
  assert.equal(result.providerMutationAllowed, false);
  assert.equal(result.sourceMutationAllowed, false);
});

test('exact-head mismatch blocks before script identity checks or Windows mutation', async () => {
  const otherHead = 'b'.repeat(40);
  const calls = [];
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash,
    spawnSyncFn: (executable, args, options) => {
      calls.push({ executable, args, options });
      return success(`${otherHead}\n`);
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_LOCAL_HEAD_MISMATCH');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].executable, 'git');
});

test('install blocks if protected main has advanced beyond the approved head', async () => {
  const harness = spawnHarness({ gitOverrides: { githubMainHead: 'b'.repeat(40) }, installed: true });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_GITHUB_MAIN_HEAD_MISMATCH');
  assert.equal(result.githubMainHead, 'b'.repeat(40));
  assert.equal(harness.calls.length, 2);
  assert.deepEqual(harness.calls[1].args, ['ls-remote', 'origin', 'refs/heads/main']);
  assert.equal(harness.calls.some((call) => /powershell\.exe$/i.test(call.executable)), false);
});

test('dirty installer blocks before any PowerShell, probe or delivery proof execution', async () => {
  const harness = spawnHarness({ gitOverrides: { installerWorkingBlob: '3'.repeat(40) }, installed: true });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_EXECUTED_SCRIPT_DIRTY');
  assert.equal(result.script, 'scripts/windows/install-starfield-vr-desktop-shortcut.ps1');
  assert.equal(harness.calls.some((call) => /powershell\.exe$/i.test(call.executable)), false);
  assert.equal(harness.calls.some((call) => call.executable === NODE), false);
});

test('dirty probe blocks install before mutation so modified proof bytes cannot fabricate success', async () => {
  const harness = spawnHarness({ gitOverrides: { probeWorkingBlob: '4'.repeat(40) }, installed: true });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_EXECUTED_SCRIPT_DIRTY');
  assert.equal(result.script, 'scripts/starfield-vr-delivery-truth-probe.mjs');
  assert.equal(harness.calls.some((call) => /powershell\.exe$/i.test(call.executable)), false);
  assert.equal(harness.calls.some((call) => call.executable === NODE), false);
});

test('stale receipt and replaced shortcut cannot prove the splash route', async () => {
  const harness = spawnHarness({
    installed: true,
    shortcut: shortcutInspection({ targetPath: 'C:\\Windows\\System32\\notepad.exe', arguments: '' }),
  });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_SHORTCUT_INSTALL_NOT_PROVEN');
  assert.equal(result.observation.shortcutTargetPath, 'C:\\Windows\\System32\\notepad.exe');
  assert.equal(result.observation.shortcutRoutesThroughSplash, false);
});

test('installer receipt alone cannot claim delivery when filesystem probe is not ready', async () => {
  const harness = spawnHarness({ installed: false });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true, readFileSyncFn: readSplash,
    spawnSyncFn(executable, args, options) {
      if (executable === NODE) return success(observation({
        installerReceiptPresent: true,
        installerReceiptVerdict: 'STARFIELD_VR_SHORTCUT_INSTALLED',
      }));
      return harness.spawnSyncFn(executable, args, options);
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_SHORTCUT_INSTALL_NOT_PROVEN');
});

test('install fixture matches the PowerShell producer schema and default source estate', () => {
  assert.equal(PRODUCER_SCHEMA, 'stephanos.starfield-vr-shortcut-install.v2');
  const defaultSourceBlock = /\$shortcutSourcePaths = @\(\r?\n([\s\S]*?)\r?\n\)/.exec(INSTALLER_SOURCE)?.[1] ?? '';
  assert.deepEqual([...defaultSourceBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]), SOURCE_PATHS);
});

const invalidReceipts = [
  ['legacy schema', { schemaVersion: 'stephanos.starfield-vr-shortcut-install.v1' }],
  ['unknown schema', { schemaVersion: 'stephanos.starfield-vr-shortcut-install.v3' }],
  ['wrong source head', { sourceHead: 'b'.repeat(40) }],
  ['missing source head', { sourceHead: undefined }],
  ['dirty source', { sourceClean: false }],
  ['truthy source claim', { sourceClean: 'true' }],
  ['missing source paths', { sourcePaths: undefined }],
  ['legacy incomplete source estate', { sourcePaths: SOURCE_PATHS.slice(0, 7) }],
  ['reordered source estate', { sourcePaths: [...SOURCE_PATHS].reverse() }],
  ['extra source path', { sourcePaths: [...SOURCE_PATHS, 'other.ps1'] }],
  ['different source path', { sourcePaths: [SOURCE_PATHS[0], 'other.ps1', SOURCE_PATHS[2]] }],
  ['wrong splash path', { splashLauncherScript: win32.resolve(REPOSITORY, 'other.ps1') }],
  ['wrong splash hash', { splashLauncherSha256: '0'.repeat(64) }],
  ['missing splash hash', { splashLauncherSha256: undefined }],
  ['wrong launcher path', { launcherScript: SPLASH }],
  ['wrong profile path', { profilePath: win32.resolve(REPOSITORY, 'other.json') }],
  ['wrong working directory', { workingDirectory: ENV.USERPROFILE }],
  ['wrong target', { targetPath: 'C:\\Windows\\System32\\notepad.exe' }],
  ['wrong arguments', { arguments: EXPECTED_ARGUMENTS + ' -NoExit' }],
  ['relative shortcut path', { shortcutPath: 'Desktop\\Starfield VR.lnk' }],
  ['outside-home shortcut path', { shortcutPath: 'C:\\Other\\Starfield VR.lnk' }],
  ['wrong shortcut name', { shortcutPath: win32.resolve(ENV.USERPROFILE, 'Desktop', 'Other.lnk') }],
  ['preview receipt', { created: false, finalVerdict: 'STARFIELD_VR_SHORTCUT_PREVIEWED' }],
];

for (const [label, overrides] of invalidReceipts) {
  test(`install refuses ${label} before trusting probe or shortcut evidence`, async () => {
    const harness = spawnHarness({ installed: true, receipt: installReceipt(overrides) });
    const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
      platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true,
      readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
    });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'STARFIELD_VR_SHORTCUT_INSTALL_RECEIPT_INVALID');
    assert.equal(harness.calls.filter((call) => call.args.includes('-File')).length, 1);
    assert.equal(harness.calls.some((call) => call.executable === NODE || call.args.includes('-Command')), false);
    assert.doesNotMatch(JSON.stringify(result), /Users|Desktop|notepad|other\.ps1/i);
  });
}

test('install receipt must name the actual inspected Desktop shortcut', async () => {
  const harness = spawnHarness({ installed: true, receipt: installReceipt({
    shortcutPath: win32.resolve(ENV.USERPROFILE, 'OtherDesktop', 'Starfield VR.lnk'),
  }) });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true,
    readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_SHORTCUT_INSTALL_RECEIPT_INVALID');
});

test('unreadable current splash cannot be replaced by the receipt hash claim', async () => {
  const harness = spawnHarness({ installed: true });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true,
    readFileSyncFn: () => { throw new Error('fixture read failure'); }, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_SHORTCUT_INSTALL_RECEIPT_INVALID');
  assert.equal(harness.calls.some((call) => call.executable === NODE), false);
});

test('actual shortcut inspection cannot override a production probe route veto', async () => {
  const harness = spawnHarness({ installed: true, observationOverrides: { shortcutRoutesThroughSplash: false } });
  const result = await executeStarfieldVrBattleBridgeCommand(command(STARFIELD_VR_SHORTCUT_INSTALL_OPERATION), {
    platform: 'win32', env: ENV, nodeExecutable: NODE, existsSyncFn: () => true,
    readFileSyncFn: readSplash, spawnSyncFn: harness.spawnSyncFn,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'STARFIELD_VR_SHORTCUT_INSTALL_NOT_PROVEN');
  assert.equal(result.observation.shortcutRoutesThroughSplash, false);
});
