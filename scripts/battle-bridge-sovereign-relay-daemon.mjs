#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveSharedWorkspaceRuntimeConfig } from '../shared/agents/sharedWorkspaceRuntimeConfig.mjs';
import { createSharedWorkspaceStatusRecord } from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import { BATTLE_BRIDGE_WINDOWS_HOST } from '../shared/agents/battleBridgeWindowsHosts.mjs';
import { createControlTowerBuildConsumerV1, controlTowerRequestPointersFromRelayStatusV1,
  controlTowerBuildInitialStatusV1, retainControlTowerBuildStatusV1 } from './control-tower-build-consumer-v1.mjs';
import { readJsonObject, projectMailboxGuardDiagnosticV1 } from './battle-bridge-github-command-mailbox-outbox-guard-v1.mjs';

export const SOVEREIGN_RELAY_SCHEMA = 'stephanos.sovereign-relay-daemon.v1';
export const SOVEREIGN_RELAY_HOT_POLL_MS = 2500;
export const SOVEREIGN_RELAY_WARM_POLL_MS = 5000;
export const SOVEREIGN_RELAY_IDLE_POLL_MS = 15000;
export const SOVEREIGN_RELAY_HOT_LEASE_MS = 5 * 60 * 1000;
export const SOVEREIGN_RELAY_WARM_LEASE_MS = 10 * 60 * 1000;
export const SOVEREIGN_RELAY_FAST_POLL_MS = SOVEREIGN_RELAY_HOT_POLL_MS;
export const SOVEREIGN_RELAY_CHILD_TIMEOUT_MS = 16 * 60 * 1000;
export const SOVEREIGN_RELAY_INFLIGHT_HEARTBEAT_MS = 10_000;
export const SOVEREIGN_RELAY_FALLBACK_COVERAGE_FAILURES = 3;
// A fast relay cannot be considered live while one guard cycle stalls for minutes.
// The independently scheduled mailbox retains custody and deduplication.
export const SOVEREIGN_RELAY_FAST_STALL_MS = 90_000;

const SOURCE_HEAD_PATTERN = /^[0-9a-f]{40}$/i;

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const expectedRepoRoot = resolve(homedir(), 'Documents', 'GitHub', 'stephan-os');
const guardPath = resolve(repoRoot, 'scripts', 'battle-bridge-github-command-mailbox-outbox-guard-v1.mjs');

function text(value) {
  return String(value ?? '').trim();
}

function samePath(left, right) {
  return resolve(left).toLowerCase() === resolve(right).toLowerCase();
}

function boundedText(value, max = 160) {
  return text(value).replace(/[\r\n\0]/g, ' ').slice(0, max);
}

function normalizeSourceHead(value) {
  const normalized = text(value).toLowerCase();
  return SOURCE_HEAD_PATTERN.test(normalized) ? normalized : '';
}

export function readSovereignRelaySourceHead({
  spawnSyncFn = spawnSync,
  platform = process.platform,
  cwd = repoRoot,
} = {}) {
  const gitExecutable = platform === 'win32' ? BATTLE_BRIDGE_WINDOWS_HOST.git : 'git';
  const result = spawnSyncFn(gitExecutable, ['-C', cwd, 'rev-parse', 'HEAD'], {
    cwd,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: 30_000,
  });
  const sourceHead = normalizeSourceHead(result?.stdout);
  if (result?.error || result?.status !== 0 || !sourceHead) {
    throw new Error('SOVEREIGN_RELAY_SOURCE_HEAD_UNPROVEN');
  }
  return sourceHead;
}

function parseGuardResult(stdout = '') {
  const candidate = text(stdout);
  if (!candidate) return null;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function boundedCount(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 && count <= 100_000 ? count : 0;
}

function relayWorkspaceStatus({ timestampUtc, status, summary }) {
  return createSharedWorkspaceStatusRecord({
    statusId: 'sovereign-relay-current',
    participantId: 'sovereign-relay-daemon',
    timestampUtc,
    status,
    summary,
    proofRefs: [],
  });
}

export function hasSovereignRelayActivity(cycle = {}) {
  return [
    cycle?.mailboxSelectedCount,
    cycle?.mailboxReadyCount,
    cycle?.mailboxDeferredCount,
    cycle?.mailboxControlCount,
    cycle?.mailboxObservationCount,
    cycle?.mailboxBlockedCount,
    cycle?.attemptedPublicationCount,
    cycle?.pendingPublicationCountAfterChild,
  ].some((value) => boundedCount(value) > 0);
}

export function chooseSovereignRelayPoll({
  cycle = {},
  nowMs = Date.now(),
  lastActivityAtMs = null,
  fixedPollMs = null,
} = {}) {
  if (Number.isSafeInteger(fixedPollMs)) {
    return Object.freeze({
      mode: 'FIXED',
      pollMs: fixedPollMs,
      activity: hasSovereignRelayActivity(cycle),
      lastActivityAtMs: Number.isFinite(lastActivityAtMs) ? lastActivityAtMs : null,
    });
  }
  const activity = hasSovereignRelayActivity(cycle);
  const effectiveLastActivityAtMs = activity
    ? nowMs
    : (Number.isFinite(lastActivityAtMs) ? lastActivityAtMs : null);
  if (cycle?.ok !== true) {
    return Object.freeze({
      mode: 'DEGRADED',
      pollMs: SOVEREIGN_RELAY_IDLE_POLL_MS,
      activity,
      lastActivityAtMs: effectiveLastActivityAtMs,
    });
  }
  if (cycle?.busy === true) {
    return Object.freeze({
      mode: 'WARM',
      pollMs: SOVEREIGN_RELAY_WARM_POLL_MS,
      activity,
      lastActivityAtMs: effectiveLastActivityAtMs,
    });
  }
  if (!Number.isFinite(effectiveLastActivityAtMs)) {
    return Object.freeze({
      mode: 'IDLE',
      pollMs: SOVEREIGN_RELAY_IDLE_POLL_MS,
      activity,
      lastActivityAtMs: null,
    });
  }
  const ageMs = Math.max(0, nowMs - effectiveLastActivityAtMs);
  if (ageMs <= SOVEREIGN_RELAY_HOT_LEASE_MS) {
    return Object.freeze({
      mode: 'HOT',
      pollMs: SOVEREIGN_RELAY_HOT_POLL_MS,
      activity,
      lastActivityAtMs: effectiveLastActivityAtMs,
    });
  }
  if (ageMs <= SOVEREIGN_RELAY_WARM_LEASE_MS) {
    return Object.freeze({
      mode: 'WARM',
      pollMs: SOVEREIGN_RELAY_WARM_POLL_MS,
      activity,
      lastActivityAtMs: effectiveLastActivityAtMs,
    });
  }
  return Object.freeze({
    mode: 'IDLE',
    pollMs: SOVEREIGN_RELAY_IDLE_POLL_MS,
    activity,
    lastActivityAtMs: effectiveLastActivityAtMs,
  });
}

export function classifySovereignRelayDeliveryState({
  cycle = {},
  consecutiveCarrierFailures = 0,
  recoveredThisCycle = false,
} = {}) {
  if (cycle?.ok === true) {
    if (cycle?.busy === true) return 'FAST_BUSY';
    if (recoveredThisCycle) return 'FAST_RECOVERED';
    return 'FAST_ACTIVE';
  }
  if (boundedCount(consecutiveCarrierFailures) >= SOVEREIGN_RELAY_FALLBACK_COVERAGE_FAILURES) {
    return 'FALLBACK_REQUIRED';
  }
  return 'RECOVERING';
}

export function buildSovereignRelayInFlightStatus({
  now = new Date(),
  cycleStartedAtMs = Date.now(),
  previousStatus = null,
  consecutiveCarrierFailures = 0,
  sourceHead = '',
  controlTowerBuild = previousStatus?.controlTowerBuild || null,
} = {}) {
  const timestamp = now instanceof Date ? now : new Date(now);
  const timestampUtc = timestamp.toISOString();
  const cycleAgeMs = Math.max(0, timestamp.getTime() - cycleStartedAtMs);
  const fastCycleStalled = cycleAgeMs >= SOVEREIGN_RELAY_FAST_STALL_MS;
  const priorCarrierHealthy = previousStatus?.carrierHealthy === true;
  // Both fast and scheduled mailbox consumers use the same exclusive guard.
  // A stalled fast child may still own that guard, so elapsed time alone can
  // never attest that the scheduled fallback is capable of physical pickup.
  const fallbackRequired = !fastCycleStalled && !priorCarrierHealthy
    && boundedCount(consecutiveCarrierFailures) >= SOVEREIGN_RELAY_FALLBACK_COVERAGE_FAILURES;
  // Preserve the last settled failure throughout an in-flight cycle. Otherwise
  // each heartbeat erases the blocker exactly when remote diagnostics need it.
  const priorBlocker = priorCarrierHealthy ? '' : boundedText(previousStatus?.blocker || '');
  return Object.freeze({
    ...relayWorkspaceStatus({
      timestampUtc,
      status: fastCycleStalled || fallbackRequired || (!priorCarrierHealthy && consecutiveCarrierFailures > 0)
        ? 'ATTENTION_REQUIRED' : 'READY',
      summary: fastCycleStalled
        ? 'Fast relay cycle stalled; scheduled mailbox pickup remains unproven.'
        : 'Sovereign relay guard cycle is in flight.',
    }),
    schema: SOVEREIGN_RELAY_SCHEMA,
    daemonHealthy: true,
    carrierHealthy: !fastCycleStalled && priorCarrierHealthy,
    carrier: 'github-command-mailbox',
    executionOwner: 'sovereign-commander',
    authorityOwner: 'stephanos',
    sourceHead: normalizeSourceHead(sourceHead),
    controlTowerBuild,
    cycleInFlight: true,
    cycleStartedAtUtc: new Date(cycleStartedAtMs).toISOString(),
    heartbeatAtUtc: timestamp.toISOString(),
    fastCycleAgeMs: cycleAgeMs,
    fastCycleStalled,
    deliveryState: fastCycleStalled ? 'RECOVERING' : fallbackRequired ? 'FALLBACK_REQUIRED' : 'FAST_CHECKING',
    carrierConsecutiveFailures: boundedCount(consecutiveCarrierFailures),
    blocker: priorBlocker || (fastCycleStalled ? 'SOVEREIGN_RELAY_GUARD_CYCLE_STALLED' : ''),
    guardVerdict: boundedText(previousStatus?.guardVerdict || ''),
    // Keep the settled observation's own time; a heartbeat is not another guard result.
    guardDiagnostic: previousStatus?.sourceHead === normalizeSourceHead(sourceHead)
      ? projectMailboxGuardDiagnosticV1(previousStatus?.guardDiagnostic) : null,
    lastCarrierHealthyAtUtc: previousStatus?.lastCarrierHealthyAtUtc || null,
    scheduledMailboxFallbackExpected: true,
    fallbackRequired,
    fallbackCovered: false,
    duplicateExecutionAllowed: false,
    retryIdentityPreserved: true,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    finalVerdict: 'SOVEREIGN_RELAY_CYCLE_IN_FLIGHT',
  });
}

async function atomicWriteJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, path);
}

export async function runSovereignRelayCycleWithHeartbeat({
  runCycle,
  env = process.env,
  statusPath,
  now = () => new Date(),
  cycleStartedAtMs = Date.now(),
  previousStatus = null,
  consecutiveCarrierFailures = 0,
  sourceHead = '',
  observeBuild = null,
  heartbeatMs = SOVEREIGN_RELAY_INFLIGHT_HEARTBEAT_MS,
  writeStatus = atomicWriteJson,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  if (typeof runCycle !== 'function') throw new Error('SOVEREIGN_RELAY_RUN_CYCLE_REQUIRED');
  if (!text(statusPath)) throw new Error('SOVEREIGN_RELAY_STATUS_PATH_REQUIRED');
  if (!Number.isSafeInteger(heartbeatMs) || heartbeatMs < 1000 || heartbeatMs > 30_000) {
    throw new Error('SOVEREIGN_RELAY_INFLIGHT_HEARTBEAT_INTERVAL_INVALID');
  }

  let buildStatus = previousStatus?.controlTowerBuild || null;
  let buildTask = null;
  const refreshBuild = () => {
    if (typeof observeBuild !== 'function' || buildTask) return;
    // Timestamp the actual fixed consumer observation, not just this relay's
    // heartbeat. Otherwise an old cached wake could appear newly verified.
    buildTask = Promise.resolve().then(observeBuild).then(value => {
      buildStatus = retainControlTowerBuildStatusV1(buildStatus, value, { nowMs: now().getTime() });
    })
      .catch(() => { buildStatus = retainControlTowerBuildStatusV1(buildStatus, null, { nowMs: now().getTime() }); })
      .finally(() => { buildTask = null; });
  };

  const inFlightStatus = () => buildSovereignRelayInFlightStatus({
    now: now(),
    cycleStartedAtMs,
    previousStatus,
    consecutiveCarrierFailures,
    sourceHead,
    controlTowerBuild: buildStatus,
  });
  await writeStatus(statusPath, inFlightStatus());
  refreshBuild();

  let stopped = false;
  let heartbeatTimer = null;
  let heartbeatWrite = Promise.resolve();

  const scheduleHeartbeat = () => {
    heartbeatTimer = setTimeoutFn(() => {
      heartbeatWrite = heartbeatWrite
        .then(async () => {
          if (!stopped) await writeStatus(statusPath, inFlightStatus());
          if (!stopped) refreshBuild();
        })
        .catch(() => undefined);
      heartbeatWrite.then(() => {
        if (!stopped) scheduleHeartbeat();
      });
    }, heartbeatMs);
    heartbeatTimer?.unref?.();
  };

  scheduleHeartbeat();
  try {
    const cycle = await runCycle({ env });
    if (buildTask) await buildTask;
    return observeBuild ? Object.freeze({ ...cycle, controlTowerBuild: buildStatus }) : cycle;
  } catch (error) {
    if (buildTask) await buildTask;
    buildStatus = retainControlTowerBuildStatusV1(buildStatus, null,
      { nowMs: now().getTime(), failureBlocker: 'CONTROL_TOWER_RELAY_CYCLE_FAILED' });
    return Object.freeze({ ok: false, busy: false, blocker: 'SOVEREIGN_RELAY_GUARD_CYCLE_EXCEPTION',
      guardVerdict: '', detail: boundedText(error?.message || error), childExitCode: null,
      controlTowerBuild: buildStatus });
  } finally {
    stopped = true;
    if (heartbeatTimer) clearTimeoutFn(heartbeatTimer);
    await heartbeatWrite;
    if (buildTask) await buildTask;
  }
}

export function classifySovereignRelayGuardCycle({ exitCode = null, stdout = '', stderr = '', error = null } = {}) {
  const parsed = parseGuardResult(stdout);
  const blocker = boundedText(parsed?.blocker || '');
  const detail = boundedText(parsed?.error || stderr || error?.message || '');
  const busy = blocker === 'MAILBOX_OUTBOX_GUARD_FAILED' && /MAILBOX_OUTBOX_GUARD_ALREADY_RUNNING/i.test(detail);
  const ok = exitCode === 0 && parsed?.ok === true;
  const diagnostic = projectMailboxGuardDiagnosticV1(parsed?.guardDiagnostic);
  const diagnosticConsistent = diagnostic && (
    diagnostic.outcome === 'CHILD_SUCCEEDED'
      ? ok && !error && parsed?.finalVerdict === 'MAILBOX_OUTBOX_GUARD_READY'
      : !ok && parsed?.ok === false && parsed?.finalVerdict === 'MAILBOX_OUTBOX_GUARD_BLOCKED'
        && (diagnostic.outcome === 'GUARD_BUSY' ? busy : !busy)
  );
  return Object.freeze({
    ok: ok || busy,
    busy,
    blocker: ok || busy ? '' : (blocker || 'SOVEREIGN_RELAY_GUARD_CYCLE_BLOCKED'),
    guardVerdict: boundedText(parsed?.finalVerdict || ''),
    guardDiagnostic: diagnosticConsistent ? diagnostic : null,
    detail: ok || busy ? '' : detail,
    childExitCode: Number.isInteger(exitCode) ? exitCode : null,
    mailboxSelectedCount: boundedCount(parsed?.childMailboxSelectedCount),
    mailboxReadyCount: boundedCount(parsed?.childMailboxReadyCount),
    mailboxDeferredCount: boundedCount(parsed?.childMailboxDeferredCount),
    mailboxControlCount: boundedCount(parsed?.childMailboxControlCount),
    mailboxObservationCount: boundedCount(parsed?.childMailboxObservationCount),
    mailboxBlockedCount: boundedCount(parsed?.childMailboxBlockedCount),
    mailboxMaxConcurrencyObserved: boundedCount(parsed?.childMailboxMaxConcurrencyObserved),
    attemptedPublicationCount: boundedCount(parsed?.attemptedPublicationCount),
    pendingPublicationCountAfterChild: boundedCount(parsed?.pendingPublicationCountAfterChild),
  });
}

export async function runSovereignRelayGuardCycle({
  spawnFn = spawn,
  env = process.env,
  childTimeoutMs = SOVEREIGN_RELAY_CHILD_TIMEOUT_MS,
} = {}) {
  return new Promise((resolveCycle) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer = null;
    const child = spawnFn(process.execPath, [guardPath], {
      cwd: repoRoot,
      env,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolveCycle(result);
    };
    child.stdout?.on('data', (chunk) => {
      if (stdout.length < 128 * 1024) stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 32 * 1024) stderr += String(chunk);
    });
    child.once('error', (error) => {
      finish(classifySovereignRelayGuardCycle({ stdout, stderr, error }));
    });
    child.once('exit', (code) => {
      finish(classifySovereignRelayGuardCycle({ exitCode: code, stdout, stderr }));
    });
    timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish(Object.freeze({
        ok: false,
        busy: false,
        blocker: 'SOVEREIGN_RELAY_GUARD_CYCLE_TIMEOUT',
        guardVerdict: '',
        detail: '',
        childExitCode: null,
      }));
    }, childTimeoutMs);
    timer.unref?.();
  });
}

export function buildSovereignRelayStatus({
  now = new Date(),
  cycle = {},
  sourceHead = '',
  cycleStartedAtMs = Date.now(),
  cycleCompletedAtMs = Date.now(),
  poll = null,
  consecutiveCarrierFailures = 0,
  lastCarrierHealthyAtMs = null,
  recoveredThisCycle = false,
} = {}) {
  const completedAt = now instanceof Date ? now : new Date(now);
  const timestampUtc = completedAt.toISOString();
  return Object.freeze({
    ...relayWorkspaceStatus({
      timestampUtc,
      status: cycle?.ok === true ? 'READY' : 'ATTENTION_REQUIRED',
      summary: cycle?.ok === true
        ? 'Sovereign relay carrier is healthy.'
        : 'Sovereign relay carrier requires attention.',
    }),
    schema: SOVEREIGN_RELAY_SCHEMA,
    daemonHealthy: true,
    carrierHealthy: cycle?.ok === true,
    carrier: 'github-command-mailbox',
    executionOwner: 'sovereign-commander',
    authorityOwner: 'stephanos',
    sourceHead: normalizeSourceHead(sourceHead),
    controlTowerBuild: cycle?.controlTowerBuild || null,
    fastPollMs: SOVEREIGN_RELAY_FAST_POLL_MS,
    adaptivePollingEnabled: poll?.mode !== 'FIXED',
    adaptivePollMode: boundedText(poll?.mode || 'UNKNOWN'),
    nextPollMs: Number.isSafeInteger(poll?.pollMs) ? poll.pollMs : SOVEREIGN_RELAY_FAST_POLL_MS,
    hotPollMs: SOVEREIGN_RELAY_HOT_POLL_MS,
    warmPollMs: SOVEREIGN_RELAY_WARM_POLL_MS,
    idlePollMs: SOVEREIGN_RELAY_IDLE_POLL_MS,
    activityObserved: poll?.activity === true,
    cycleInFlight: false,
    deliveryState: classifySovereignRelayDeliveryState({
      cycle,
      consecutiveCarrierFailures,
      recoveredThisCycle,
    }),
    carrierConsecutiveFailures: boundedCount(consecutiveCarrierFailures),
    lastCarrierHealthyAtUtc: Number.isFinite(lastCarrierHealthyAtMs)
      ? new Date(lastCarrierHealthyAtMs).toISOString()
      : null,
    recoveredThisCycle: recoveredThisCycle === true,
    scheduledMailboxFallbackExpected: true,
    fallbackRequired: cycle?.ok !== true && boundedCount(consecutiveCarrierFailures) >= SOVEREIGN_RELAY_FALLBACK_COVERAGE_FAILURES,
    // A failed fast carrier does not prove the scheduled consumer acquired custody.
    fallbackCovered: false,
    retryIdentityPreserved: true,
    cycleStartedAtUtc: new Date(cycleStartedAtMs).toISOString(),
    heartbeatAtUtc: completedAt.toISOString(),
    cycleDurationMs: Math.max(0, cycleCompletedAtMs - cycleStartedAtMs),
    carrierBusy: cycle?.busy === true,
    blocker: boundedText(cycle?.blocker || ''),
    guardVerdict: boundedText(cycle?.guardVerdict || ''),
    guardDiagnostic: projectMailboxGuardDiagnosticV1(cycle?.guardDiagnostic),
    childExitCode: Number.isInteger(cycle?.childExitCode) ? cycle.childExitCode : null,
    externalCarrierRequiredForCloudChat: true,
    externalCarrierOwnsExecution: false,
    externalCarrierOwnsState: false,
    externalCarrierOwnsAuthority: false,
    vendorMeterRequiredForSovereignExecution: false,
    duplicateExecutionAllowed: false,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    retainedFallbacks: Object.freeze([
      'scheduled-github-mailbox',
      'tailscale-private',
      'openai-secure-mcp-tunnel',
      'remote-desktop-commander',
    ]),
    finalVerdict: cycle?.ok === true
      ? 'SOVEREIGN_RELAY_DAEMON_HEALTHY'
      : 'SOVEREIGN_RELAY_CARRIER_DEGRADED',
  });
}

export async function runSovereignRelayDaemon({
  env = process.env,
  pollMs = null,
  runCycle = runSovereignRelayGuardCycle,
  sourceHeadFn = readSovereignRelaySourceHead,
  now = () => new Date(),
  sleep = (delayMs) => new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs)),
  once = process.argv.includes('--once'),
} = {}) {
  if (process.platform === 'win32' && !samePath(repoRoot, expectedRepoRoot)) {
    throw new Error(`SOVEREIGN_RELAY_CANONICAL_CHECKOUT_REQUIRED:${expectedRepoRoot}`);
  }
  const sourceHead = normalizeSourceHead(await sourceHeadFn({
    env,
    platform: process.platform,
    cwd: repoRoot,
  }));
  if (!sourceHead) throw new Error('SOVEREIGN_RELAY_SOURCE_HEAD_UNPROVEN');
  const adaptiveDisabled = ['0', 'false', 'off']
    .includes(text(env.STEPHANOS_SOVEREIGN_RELAY_ADAPTIVE_POLLING).toLowerCase());
  const fixedPollMs = pollMs ?? (adaptiveDisabled ? SOVEREIGN_RELAY_FAST_POLL_MS : null);
  if (fixedPollMs !== null && (!Number.isSafeInteger(fixedPollMs) || fixedPollMs < 1000 || fixedPollMs > 60_000)) {
    throw new Error('SOVEREIGN_RELAY_POLL_INTERVAL_INVALID');
  }
  const workspace = resolveSharedWorkspaceRuntimeConfig({ repoRoot, env });
  if (!workspace.ok) throw new Error(`SOVEREIGN_RELAY_WORKSPACE_BLOCKED:${workspace.reason}`);
  const statusPath = resolve(workspace.root, 'status', 'sovereign-relay-current.json');
  // This existing status file carries locators only. The consumer re-reads the
  // original execution ledger for every retained outcome after a restart.
  let restoredRequestPointers = {};
  try {
    restoredRequestPointers = controlTowerRequestPointersFromRelayStatusV1(
      readJsonObject(statusPath, { allowMissing: true, maxBytes: 65536 }));
  } catch { /* Missing or unsafe status never creates an execution receipt. */ }
  const observeBuild = createControlTowerBuildConsumerV1({
    sourceHead, repoRoot, env, now, ...restoredRequestPointers,
    readSourceHead: () => sourceHeadFn({ env, platform: process.platform, cwd: repoRoot }),
  });

  // Preserve only bounded request locators in the first in-flight write too;
  // a crash before the first consumer result must not erase the saved pointers.
  let lastStatus = { controlTowerBuild: controlTowerBuildInitialStatusV1(restoredRequestPointers) };
  let lastActivityAtMs = Date.now();
  let consecutiveCarrierFailures = 0;
  let lastCarrierHealthyAtMs = null;
  do {
    const startedAtMs = Date.now();
    let cycle;
    try {
      cycle = await runSovereignRelayCycleWithHeartbeat({
        runCycle,
        env,
        statusPath,
        now,
        cycleStartedAtMs: startedAtMs,
        previousStatus: lastStatus,
        consecutiveCarrierFailures,
        sourceHead,
        observeBuild,
      });
    } catch (error) {
      cycle = Object.freeze({
        ok: false,
        busy: false,
        blocker: 'SOVEREIGN_RELAY_GUARD_CYCLE_EXCEPTION',
        guardVerdict: '',
        detail: boundedText(error?.message || error),
        childExitCode: null,
        controlTowerBuild: retainControlTowerBuildStatusV1(lastStatus?.controlTowerBuild, null,
          { nowMs: now().getTime(), failureBlocker: 'CONTROL_TOWER_RELAY_CYCLE_FAILED' }),
      });
    }
    const completedAtMs = Date.now();
    const recoveredThisCycle = cycle?.ok === true && consecutiveCarrierFailures > 0;
    if (cycle?.ok === true) {
      consecutiveCarrierFailures = 0;
      lastCarrierHealthyAtMs = completedAtMs;
    } else {
      consecutiveCarrierFailures = Math.min(100_000, consecutiveCarrierFailures + 1);
    }
    const poll = chooseSovereignRelayPoll({
      cycle,
      nowMs: completedAtMs,
      lastActivityAtMs,
      fixedPollMs,
    });
    lastActivityAtMs = poll.lastActivityAtMs;
    lastStatus = buildSovereignRelayStatus({
      now: now(),
      cycle,
      sourceHead,
      cycleStartedAtMs: startedAtMs,
      cycleCompletedAtMs: completedAtMs,
      poll,
      consecutiveCarrierFailures,
      lastCarrierHealthyAtMs,
      recoveredThisCycle,
    });
    await atomicWriteJson(statusPath, lastStatus);
    process.stdout.write(`${JSON.stringify(lastStatus)}\n`);
    if (!once) await sleep(poll.pollMs);
  } while (!once);

  return lastStatus;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  runSovereignRelayDaemon().catch((error) => {
    process.stderr.write(`${JSON.stringify({
      schemaVersion: SOVEREIGN_RELAY_SCHEMA,
      daemonHealthy: false,
      blocker: boundedText(error?.message || error),
      arbitraryShellAllowed: false,
      finalVerdict: 'SOVEREIGN_RELAY_DAEMON_BLOCKED',
    })}\n`);
    process.exitCode = 1;
  });
}
