import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import {
  BATTLE_BRIDGE_CONTROL_PLANE_REPAIR_VERDICT,
  BATTLE_BRIDGE_CONTROL_PLANE_TASKS,
  BATTLE_BRIDGE_SOVEREIGN_COMMANDER_WATCHDOG_TASK,
  BATTLE_BRIDGE_MONITOR_MULTIPLEXER_TASK,
  BATTLE_BRIDGE_RUNTIME_CONTROL_PLANE_TASKS,
  reconcileBattleBridgeControlPlane,
  projectSovereignCaretakerExecutionEvidence,
  validateSovereignCommanderWatchdogReceipt,
  validateMonitorMultiplexerInstallerReceipt,
} from '../shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs';

const HEAD = 'a'.repeat(40);
const USER_HOME = resolve('/user');
const REPO_ROOT = resolve(USER_HOME, 'Documents', 'GitHub', 'stephan-os');

function lifeboatReceipt() {
  return {
    schemaVersion: 'stephanos.battle-bridge-recovery-lifeboat-install.v1',
    taskName: 'Stephanos Battle Bridge Recovery Lifeboat',
    startedNow: true,
    candidateHeartbeatRequiredBeforePromotion: true,
    payloadHashVerificationRequired: true,
    githubClaimConsumerIncluded: true,
    windowlessLauncher: true,
    scheduledTaskExecutable: 'C:\\Windows\\System32\\wscript.exe',
    directPowerShellTaskLaunch: false,
    repoCheckoutRequiredAfterInstall: false,
    openClawGatewayRequiredAfterInstall: false,
    intervalMinutes: 2,
    atLogon: true,
    runLevel: 'Limited',
    arbitraryPathAllowed: false,
    arbitraryTaskNameAllowed: false,
    arbitraryExecutableAllowed: false,
    arbitraryShellAllowed: false,
    gitMutationAllowed: false,
    sourceMutationAllowed: false,
    pcRestartAllowed: false,
  };
}
function recoveryReceipt() {
  return {
    schemaVersion: 'stephanos.battle-bridge-recovery-mesh-install.v1',
    taskName: 'Stephanos Battle Bridge Recovery Mesh',
    installed: true,
    startedNow: true,
    taskPresentAfter: true,
    whatIf: false,
    intervalMinutes: 1,
    atLogon: true,
    hidden: true,
    runLevel: 'Limited',
    multipleInstances: 'IgnoreNew',
    maximumConcurrentExecutors: 1,
    arbitraryShellAllowed: false,
    arbitraryTaskNameAllowed: false,
    sourceMutationAllowed: false,
    pcRestartAllowed: false,
    visiblePowerShellRequired: false,
  };
}
function watchdogReceipt() {
  return {
    taskName: 'Stephanos Mission Orchestrator Worker Watchdog',
    installed: true,
    intervalMinutes: 1,
    atLogon: true,
    hidden: true,
    runLevel: 'Limited',
    multipleInstances: 'IgnoreNew',
    startedNow: true,
    remoteCodexVisibilityReconciler: true,
    arbitraryTaskNameAllowed: false,
    arbitraryShellAllowed: false,
    visiblePowerShellRequired: false,
    headlessLauncher: true,
  };
}
function mailboxReceipt() {
  return {
    taskName: 'Stephanos Battle Bridge GitHub Command Mailbox',
    installed: true,
    receiptIndexEnabled: true,
    intervalMinutes: 5,
    atLogon: true,
    hidden: true,
    runLevel: 'Limited',
    startedNow: true,
    arbitraryShellAllowed: false,
    destructiveGitAllowed: false,
    liveOpenClawUpdateAllowed: false,
    headlessLauncher: true,
  };
}
function beaconReceipt() {
  return {
    schemaVersion: 'stephanos.battle-bridge-outbound-health-beacon-install.v1',
    taskName: 'Stephanos Battle Bridge Outbound Health Beacon',
    installed: true,
    startedNow: true,
    intervalMinutes: 1,
    atLogon: true,
    hidden: true,
    runLevel: 'Limited',
    multipleInstances: 'IgnoreNew',
    repository: 'Cheekyfellastef/stephan-os',
    issueNumber: 1889,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    taskMutationBeyondSelfAllowed: false,
    processRestartAllowed: false,
    destructiveGitAllowed: false,
    liveOpenClawUpdateAllowed: false,
    pcRestartAllowed: false,
    visiblePowerShellRequired: false,
  };
}
function multiplexerReceipt(overrides = {}) {
  return {
    taskName: 'Stephanos Battle Bridge Monitor Multiplexer',
    installed: true,
    intervalMinutes: 1,
    atLogon: true,
    hidden: true,
    runLevel: 'Limited',
    startedNow: true,
    arbitraryShellAllowed: false,
    arbitraryPowerShellAllowed: false,
    sourceMutationAllowed: false,
    mergeAuthority: false,
    externalTaskSlotsRequired: 1,
    maximumLogicalMonitors: 1000,
    maximumConcurrentHandlers: 16,
    headlessLauncher: true,
    ...overrides,
  };
}

function sovereignReceipt(overrides = {}) {
  return {
    schemaVersion: 'stephanos.sovereign-commander-watchdog.v1',
    taskName: 'Stephanos Sovereign Commander',
    daemonHealthy: true,
    coreDaemonHealthy: true,
    fleetGoalSupervisorOk: true,
    healthy: true,
    canonicalGoalFabricOnly: true,
    sourceMutationDelegatedToMissionWorker: true,
    duplicateSchedulerAllowed: false,
    duplicateLeaseAllowed: false,
    vendorMeterRequired: false,
    externalSaasRelayRequired: false,
    networkInstallAllowed: false,
    packageMutationAllowed: false,
    arbitraryExecutableAllowed: false,
    arbitraryShellAllowed: false,
    unrelatedProcessRestartAllowed: false,
    pcRestartAllowed: false,
    visiblePowerShellRequired: false,
    finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_HEALTHY',
    ...overrides,
  };
}

function scriptedSpawn({ multiplexer = multiplexerReceipt(), sovereign = sovereignReceipt(), failCoreInstaller = '', failSovereignRunner = false } = {}) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args: [...args], options: { ...options } });
    if (args.includes('branch') && args.includes('--show-current')) return { status: 0, stdout: 'main\n', stderr: '' };
    if (args.includes('rev-parse') && args.includes('HEAD')) return { status: 0, stdout: `${HEAD}\n`, stderr: '' };
    if (args.includes('status') && args.includes('--porcelain=v1')) return { status: 0, stdout: '', stderr: '' };
    const file = args.find((arg) => String(arg).endsWith('.ps1')) || '';
    if (failCoreInstaller && String(file).endsWith(failCoreInstaller)) return { status: 1, stdout: '', stderr: 'bounded simulated installer failure' };
    if (String(file).endsWith('install-battle-bridge-recovery-lifeboat-v1.ps1')) return { status: 0, stdout: `${JSON.stringify(lifeboatReceipt())}\n`, stderr: '' };
    if (String(file).endsWith('install-battle-bridge-recovery-mesh.ps1')) return { status: 0, stdout: `${JSON.stringify(recoveryReceipt())}\n`, stderr: '' };
    if (String(file).endsWith('install-battle-bridge-worker-watchdog.ps1')) return { status: 0, stdout: `${JSON.stringify(watchdogReceipt())}\n`, stderr: '' };
    if (String(file).endsWith('install-battle-bridge-github-command-mailbox.ps1')) return { status: 0, stdout: `${JSON.stringify(mailboxReceipt())}\n`, stderr: '' };
    if (String(file).endsWith('install-battle-bridge-outbound-health-beacon.ps1')) return { status: 0, stdout: `${JSON.stringify(beaconReceipt())}\n`, stderr: '' };
    if (String(file).endsWith('install-battle-bridge-monitor-multiplexer.ps1')) return { status: 0, stdout: `${JSON.stringify(multiplexer)}\n`, stderr: '' };
    if (String(file).endsWith('run-sovereign-commander-hidden.ps1')) {
      if (failSovereignRunner) return { status: 5, stdout: '', stderr: 'bounded simulated Sovereign caretaker failure' };
      return { status: 0, stdout: `${JSON.stringify(sovereign)}\n`, stderr: '' };
    }
    throw new Error(`Unexpected command: ${command} ${args.join(' ')}`);
  };
  spawn.calls = calls;
  return spawn;
}

function caretakerResult(commandResult, { emergency = false } = {}) {
  const spawn = scriptedSpawn({ failCoreInstaller: emergency ? 'install-battle-bridge-recovery-mesh.ps1' : '' });
  return reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT, expectedHead: HEAD, platform: 'win32',
    spawnSyncFn: (command, args, options) => args.some(arg => String(arg).endsWith('run-sovereign-commander-hidden.ps1'))
      ? commandResult : spawn(command, args, options),
    env: { USERPROFILE: USER_HOME }, home: USER_HOME,
  });
}

test('nonzero caretaker denial survives normal and emergency reconciliation without becoming health proof', () => {
  const denied = sovereignReceipt({ healthy: false, daemonHealthy: false,
    blocker: 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN',
    finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED', privatePath: 'PRIVATE_PATH', secret: 'PRIVATE_TOKEN' });
  for (const emergency of [false, true]) {
    const result = caretakerResult({ status: 2, stdout: JSON.stringify(denied), stderr: 'PRIVATE_STDERR' }, { emergency });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, emergency ? 'CONTROL_PLANE_FIXED_INSTALLER_FAILED' : 'SOVEREIGN_COMMANDER_WATCHDOG_EXECUTION_FAILED');
    const evidence = result.sovereignCaretakerExecution;
    assert.equal(evidence.exitStatus, 2);
    assert.equal(evidence.expectedSourceHead, HEAD);
    assert.equal(evidence.reportedBlocker, denied.blocker);
    assert.equal(evidence.reportedVerdict, denied.finalVerdict);
    assert.equal(evidence.failureReceiptRecognized, true);
    assert.equal(evidence.diagnosticOnly, true);
    assert.equal(result.tasks.at(-1).healthy, false);
    assert.equal(result.tasks.at(-1).receiptValid, false);
    assert.deepEqual(result.tasks.at(-1).executionEvidence, evidence);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
  }
});

test('Commander handoff failure evidence is exact, diagnostic only and never a successful repair', () => {
  for (const blocker of ['SOVEREIGN_COMMANDER_HANDOFF_UNPROVEN', 'SOVEREIGN_COMMANDER_HANDOFF_TARGET_CHANGED',
    'SOVEREIGN_COMMANDER_SUCCESSOR_UNPROVEN', 'SOVEREIGN_COMMANDER_HANDOFF_UNPROVEN_PRIVATE',
    'SOVEREIGN_COMMANDER_TRANSITION_BUSY', 'SOVEREIGN_COMMANDER_TRANSITION_BUSY_PRIVATE']) {
    const denied = sovereignReceipt({ healthy: false, daemonHealthy: false, blocker,
      finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED' });
    for (const emergency of [false, true]) {
      const result = caretakerResult({ status: 2, stdout: JSON.stringify(denied) }, { emergency });
      const evidence = projectSovereignCaretakerExecutionEvidence(result.sovereignCaretakerExecution, HEAD);
      assert.equal(result.ok, false);
      assert.equal(evidence.diagnosticOnly, true);
      assert.equal(evidence.failureReceiptRecognized, !blocker.endsWith('_PRIVATE'));
      assert.equal(evidence.reportedBlocker, blocker.endsWith('_PRIVATE') ? '' : blocker);
    }
  }
});

test('the fixed early normal-token denial is diagnostic even without a late task receipt', () => {
  const denied = { schemaVersion: 'stephanos.sovereign-commander-watchdog.v1', healthy: false,
    normalOperatorObserved: false, runtimeActivationGranted: false, sourceMutationAllowed: false,
    arbitraryShellAllowed: false, pcRestartAllowed: false,
    blocker: 'SOVEREIGN_COMMANDER_NORMAL_OPERATOR_REQUIRED', finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED' };
  const result = caretakerResult({ status: 2, stdout: JSON.stringify(denied) });
  assert.equal(result.sovereignCaretakerExecution.reportedBlocker, denied.blocker);
  assert.equal(result.ok, false);
});

test('governor custody and lifecycle denials remain typed diagnostic failures through repeated projection', () => {
  const blockers = ['CHILD_CUSTODY_UNPROVEN', 'BUSY', 'OWNER_UNPROVEN', 'STARTING']
    .map(code => `SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_${code}`);
  for (const blocker of blockers) for (const emergency of [false, true]) {
    const denied = sovereignReceipt({ healthy: false, daemonHealthy: false, blocker,
      finalVerdict: 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BLOCKED',
      privatePath: 'PRIVATE_PATH', runtimeActivationGranted: true, sourceMutationAllowed: true });
    const result = caretakerResult({ status: 4, stdout: JSON.stringify(denied), stderr: 'PRIVATE_STDERR' }, { emergency });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, emergency ? 'CONTROL_PLANE_FIXED_INSTALLER_FAILED' : 'SOVEREIGN_COMMANDER_WATCHDOG_EXECUTION_FAILED');
    const evidence = result.sovereignCaretakerExecution;
    assert.equal(evidence.failureReceiptRecognized, true);
    assert.equal(evidence.reportedBlocker, blocker);
    assert.equal(evidence.exitStatus, 4);
    assert.equal(evidence.diagnosticOnly, true);
    assert.equal(result.tasks.at(-1).healthy, false);
    assert.equal(result.tasks.at(-1).receiptValid, false);
    assert.deepEqual(projectSovereignCaretakerExecutionEvidence(
      projectSovereignCaretakerExecutionEvidence(evidence, HEAD), HEAD), evidence);
    assert.equal(Object.hasOwn(evidence, 'runtimeActivationGranted'), false);
    assert.equal(Object.hasOwn(evidence, 'sourceMutationAllowed'), false);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
  }
  const unrecognized = sovereignReceipt({ healthy: false,
    blocker: 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_PRIVATE_TOKEN',
    finalVerdict: 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BLOCKED' });
  const refused = caretakerResult({ status: 4, stdout: JSON.stringify(unrecognized) });
  assert.equal(refused.ok, false);
  assert.equal(refused.sovereignCaretakerExecution.failureReceiptRecognized, false);
  assert.equal(refused.sovereignCaretakerExecution.reportedBlocker, '');
});

test('caretaker timeout and transport failures retain only typed OS evidence', () => {
  for (const command of [
    { status: null, error: { code: 'ETIMEDOUT', message: 'PRIVATE_ERROR' }, signal: 'SIGTERM' },
    { status: null, error: { code: 'ENOBUFS' } },
    { status: null, error: { code: 'PRIVATE_ERROR' }, signal: 'PRIVATE_SIGNAL' },
    { status: 5 },
  ]) {
    const result = caretakerResult({ ...command, stdout: JSON.stringify(sovereignReceipt()), stderr: 'PRIVATE_STDERR' });
    assert.equal(result.ok, false);
    assert.equal(result.sovereignCaretakerExecution.exitStatus, command.status);
    assert.equal(result.sovereignCaretakerExecution.spawnErrorCode, command.error?.code === 'PRIVATE_ERROR' ? 'CHILD_PROCESS_ERROR' : command.error?.code || '');
    assert.equal(result.sovereignCaretakerExecution.terminationSignal, command.signal === 'PRIVATE_SIGNAL' ? 'UNKNOWN' : command.signal || '');
    assert.equal(result.sovereignCaretakerExecution.failureReceiptRecognized, false);
    assert.equal(result.sovereignCaretakerExecution.reportedBlocker, '');
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
  }
});

test('foreign malformed oversized or contradictory caretaker output never supplies a trusted denial', () => {
  const denied = sovereignReceipt({ healthy: false, blocker: 'SOVEREIGN_COMMANDER_NOT_HEALTHY', finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED' });
  const outputs = ['', '{PRIVATE_MALFORMED', 'x'.repeat(128 * 1024 + 1),
    JSON.stringify({ ...denied, taskName: 'PRIVATE_FOREIGN_TASK' }),
    JSON.stringify({ ...denied, schemaVersion: 'foreign' }),
    JSON.stringify({ ...denied, healthy: true }),
    JSON.stringify({ ...denied, arbitraryShellAllowed: true }),
    JSON.stringify({ ...denied, blocker: 'SOVEREIGN_COMMANDER_PRIVATE_TOKEN' }),
    JSON.stringify(sovereignReceipt())];
  for (const stdout of outputs) {
    const result = caretakerResult({ status: 2, stdout, stderr: 'PRIVATE_STDERR' });
    assert.equal(result.ok, false);
    assert.equal(result.tasks.at(-1).receiptValid, false);
    assert.equal(result.sovereignCaretakerExecution.exitStatus, 2);
    assert.equal(result.sovereignCaretakerExecution.failureReceiptRecognized, false);
    assert.equal(result.sovereignCaretakerExecution.reportedBlocker, '');
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
  }
});

test('persisted caretaker evidence rejects missing or foreign source identity and drops extra fields', () => {
  const evidence = caretakerResult({ status: 5, stdout: '' }).sovereignCaretakerExecution;
  assert.equal(projectSovereignCaretakerExecutionEvidence(evidence, 'b'.repeat(40)), null);
  assert.equal(projectSovereignCaretakerExecutionEvidence({ ...evidence, expectedSourceHead: '' }), null);
  assert.equal(projectSovereignCaretakerExecutionEvidence({ ...evidence, expectedSourceHead: [HEAD] }), null);
  assert.equal(projectSovereignCaretakerExecutionEvidence({ ...evidence, observedAtUtc: 'PRIVATE_TIMESTAMP' }), null);
  assert.deepEqual(projectSovereignCaretakerExecutionEvidence({ ...evidence, stdout: 'PRIVATE_DATA', privatePath: 'PRIVATE_PATH' }, HEAD), evidence);
});

test('a thrown caretaker launch error is diagnosed without leaking its message or reporting success', () => {
  const spawn = scriptedSpawn();
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT, expectedHead: HEAD, platform: 'win32',
    spawnSyncFn: (command, args, options) => {
      if (args.some(arg => String(arg).endsWith('run-sovereign-commander-hidden.ps1'))) throw Error('PRIVATE_LAUNCH_ERROR');
      return spawn(command, args, options);
    },
    env: { USERPROFILE: USER_HOME }, home: USER_HOME,
  });
  assert.equal(result.ok, false);
  assert.equal(result.sovereignCaretakerExecution.exitStatus, null);
  assert.equal(result.sovereignCaretakerExecution.spawnErrorCode, 'CHILD_PROCESS_ERROR');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
});

test('runtime control plane extends the preserved five-task core with monitor and Sovereign caretaker tasks', () => {
  assert.equal(BATTLE_BRIDGE_CONTROL_PLANE_TASKS.length, 5);
  assert.equal(BATTLE_BRIDGE_RUNTIME_CONTROL_PLANE_TASKS.length, 7);
  assert.deepEqual(BATTLE_BRIDGE_RUNTIME_CONTROL_PLANE_TASKS.slice(0, 5), BATTLE_BRIDGE_CONTROL_PLANE_TASKS);
  assert.deepEqual(BATTLE_BRIDGE_MONITOR_MULTIPLEXER_TASK, {
    id: 'monitorMultiplexer',
    taskName: 'Stephanos Battle Bridge Monitor Multiplexer',
    installerRelativePath: 'scripts/windows/install-battle-bridge-monitor-multiplexer.ps1',
    intervalMinutes: 1,
  });
  assert.deepEqual(BATTLE_BRIDGE_SOVEREIGN_COMMANDER_WATCHDOG_TASK, {
    id: 'sovereignCommanderWatchdog',
    taskName: 'Stephanos Sovereign Commander',
    runnerRelativePath: 'scripts/windows/run-sovereign-commander-hidden.ps1',
    intervalMinutes: 1,
  });
  assert.equal(BATTLE_BRIDGE_RUNTIME_CONTROL_PLANE_TASKS[5], BATTLE_BRIDGE_MONITOR_MULTIPLEXER_TASK);
  assert.equal(BATTLE_BRIDGE_RUNTIME_CONTROL_PLANE_TASKS[6], BATTLE_BRIDGE_SOVEREIGN_COMMANDER_WATCHDOG_TASK);
});

test('monitor multiplexer installer receipt is exact and authority-bounded', () => {
  assert.equal(validateMonitorMultiplexerInstallerReceipt(multiplexerReceipt()), true);
  for (const mutation of [
    { taskName: 'Lookalike Multiplexer' },
    { installed: false },
    { startedNow: false },
    { intervalMinutes: 5 },
    { runLevel: 'Highest' },
    { arbitraryShellAllowed: true },
    { arbitraryPowerShellAllowed: true },
    { sourceMutationAllowed: true },
    { mergeAuthority: true },
    { externalTaskSlotsRequired: 2 },
    { maximumLogicalMonitors: 1001 },
    { maximumConcurrentHandlers: 17 },
    { headlessLauncher: false },
  ]) assert.equal(validateMonitorMultiplexerInstallerReceipt(multiplexerReceipt(mutation)), false, JSON.stringify(mutation));
});

test('Sovereign caretaker receipt proves Commander, Core Daemon and bounded authority', () => {
  assert.equal(validateSovereignCommanderWatchdogReceipt(sovereignReceipt()), true);
  for (const mutation of [
    { taskName: 'Lookalike Sovereign Commander' },
    { daemonHealthy: false },
    { coreDaemonHealthy: false },
    { fleetGoalSupervisorOk: false },
    { healthy: false },
    { canonicalGoalFabricOnly: false },
    { sourceMutationDelegatedToMissionWorker: false },
    { duplicateSchedulerAllowed: true },
    { duplicateLeaseAllowed: true },
    { vendorMeterRequired: true },
    { externalSaasRelayRequired: true },
    { networkInstallAllowed: true },
    { packageMutationAllowed: true },
    { arbitraryExecutableAllowed: true },
    { arbitraryShellAllowed: true },
    { unrelatedProcessRestartAllowed: true },
    { pcRestartAllowed: true },
    { visiblePowerShellRequired: true },
    { finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED' },
  ]) assert.equal(validateSovereignCommanderWatchdogReceipt(sovereignReceipt(mutation)), false, JSON.stringify(mutation));
});

test('canonical Battle Bridge reconciliation runs Sovereign caretaker seventh and never depends on Remote Commander', () => {
  const spawnSyncFn = scriptedSpawn();
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT,
    expectedHead: HEAD,
    platform: 'win32',
    spawnSyncFn,
    env: { USERPROFILE: USER_HOME },
    home: USER_HOME,
  });
  assert.equal(result.ok, true);
  assert.equal(result.taskCount, 7);
  assert.equal(result.tasks.length, 7);
  assert.equal(result.tasks[5].id, 'monitorMultiplexer');
  assert.equal(result.tasks[5].receiptValid, true);
  assert.equal(result.tasks[6].id, 'sovereignCommanderWatchdog');
  assert.equal(result.tasks[6].healthy, true);
  assert.equal(result.tasks[6].receiptValid, true);
  assert.equal(result.sovereignCommanderRequired, true);
  assert.equal(result.sovereignCommanderHealthy, true);
  assert.equal(result.remoteCommanderRequired, false);
  assert.equal(result.canonicalTaskNames.at(-1), 'Stephanos Sovereign Commander');
  const powershellCalls = spawnSyncFn.calls.filter((call) => call.command.includes('WindowsPowerShell'));
  assert.equal(powershellCalls.length, 7);
  assert.equal(powershellCalls[5].args.some((arg) => String(arg).endsWith('install-battle-bridge-monitor-multiplexer.ps1')), true);
  assert.equal(powershellCalls[6].args.some((arg) => String(arg).endsWith('run-sovereign-commander-hidden.ps1')), true);
  assert.equal(powershellCalls[5].args.at(-1), '-StartNow');
  assert.equal(powershellCalls[6].args.includes('-StartNow'), false);
  assert.deepEqual(powershellCalls[6].args.slice(-2), ['-RequireCapabilityVersion', '2026-10-18-island-action-contract-v6']);
  assert.equal(powershellCalls[6].options.shell, false);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('install-desktop-commander-watchdog.ps1'))), false);
});

test('malformed multiplexer installer receipt fails closed after the preserved core is healthy', () => {
  const spawnSyncFn = scriptedSpawn({ multiplexer: multiplexerReceipt({ mergeAuthority: true }) });
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT,
    expectedHead: HEAD,
    platform: 'win32',
    spawnSyncFn,
    env: { USERPROFILE: USER_HOME },
    home: USER_HOME,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_RECEIPT_INVALID');
  assert.equal(result.failedTaskId, 'monitorMultiplexer');
  assert.equal(result.taskCount, 6);
});

test('unhealthy Sovereign caretaker blocks control-plane green instead of falling back to Remote Commander', () => {
  const spawnSyncFn = scriptedSpawn({ sovereign: sovereignReceipt({ coreDaemonHealthy: false, healthy: false }) });
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT,
    expectedHead: HEAD,
    platform: 'win32',
    spawnSyncFn,
    env: { USERPROFILE: USER_HOME },
    home: USER_HOME,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SOVEREIGN_COMMANDER_WATCHDOG_RECEIPT_INVALID');
  assert.equal(result.failedTaskId, 'sovereignCommanderWatchdog');
  assert.equal(result.remoteCommanderRequired, false);
  assert.equal(result.tasks.at(-1).receiptValid, false);
});

test('failed Sovereign caretaker execution remains a real blocker and does not route to the meter', () => {
  const spawnSyncFn = scriptedSpawn({ failSovereignRunner: true });
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT,
    expectedHead: HEAD,
    platform: 'win32',
    spawnSyncFn,
    env: { USERPROFILE: USER_HOME },
    home: USER_HOME,
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SOVEREIGN_COMMANDER_WATCHDOG_EXECUTION_FAILED');
  assert.equal(result.remoteCommanderRequired, false);
  assert.equal(result.tasks.at(-1).id, 'sovereignCommanderWatchdog');
  assert.equal(result.tasks.at(-1).runnerExitOk, false);
});

test('non-canonical test seams preserve legacy five-task behaviour and never run runtime extensions', () => {
  const spawnSyncFn = scriptedSpawn();
  const result = reconcileBattleBridgeControlPlane({ repoRoot: '/repo', expectedHead: HEAD, platform: 'win32', spawnSyncFn });
  assert.equal(result.ok, true);
  assert.equal(result.taskCount, 5);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('install-battle-bridge-monitor-multiplexer.ps1'))), false);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('run-sovereign-commander-hidden.ps1'))), false);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('install-desktop-commander-watchdog.ps1'))), false);
});

test('mailbox self-repair skip leaves mailbox running and still runs Sovereign caretaker', () => {
  const spawnSyncFn = scriptedSpawn();
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT,
    expectedHead: HEAD,
    platform: 'win32',
    spawnSyncFn,
    env: { USERPROFILE: USER_HOME },
    home: USER_HOME,
    skipTaskIds: ['githubCommandMailbox'],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.skippedTaskIds, ['githubCommandMailbox']);
  assert.equal(result.taskCount, 6);
  assert.equal(result.tasks.some((task) => task.id === 'githubCommandMailbox'), false);
  assert.equal(result.tasks.some((task) => task.id === 'sovereignCommanderWatchdog' && task.healthy === true), true);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('run-sovereign-commander-hidden.ps1'))), true);
});

test('Sovereign caretaker repair continues when an earlier core installer fails', () => {
  const spawnSyncFn = scriptedSpawn({
    failCoreInstaller: 'install-battle-bridge-recovery-mesh.ps1',
  });
  const result = reconcileBattleBridgeControlPlane({
    repoRoot: REPO_ROOT,
    expectedHead: HEAD,
    platform: 'win32',
    spawnSyncFn,
    env: { USERPROFILE: USER_HOME },
    home: USER_HOME,
    skipTaskIds: ['githubCommandMailbox'],
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_FAILED');
  assert.equal(result.independentSovereignRepairAttempted, true);
  assert.equal(result.independentSovereignRepairSucceeded, true);
  assert.equal(result.sovereignRunnerExitOk, true);
  assert.equal(result.sovereignReceiptValid, true);
  const emergencyCaretaker = spawnSyncFn.calls.find((call) => call.args.some((arg) => String(arg).endsWith('run-sovereign-commander-hidden.ps1')));
  assert.deepEqual(emergencyCaretaker.args.slice(-2), ['-RequireCapabilityVersion', '2026-10-18-island-action-contract-v6']);
  assert.equal(result.tasks.some((task) => task.id === 'sovereignCommanderWatchdog' && task.healthy === true), true);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('run-sovereign-commander-hidden.ps1'))), true);
  assert.equal(spawnSyncFn.calls.some((call) => call.args.some((arg) => String(arg).endsWith('install-desktop-commander-watchdog.ps1'))), false);
});
