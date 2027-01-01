#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdir, open, readFile, rm, stat } from 'node:fs/promises';
import { openSync, readSync, closeSync, fstatSync, lstatSync, realpathSync, constants as fsConstants } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { collectPostSyncRefreshDebt, resolvePostSyncRefreshDebt } from './battle-bridge-github-sync-policy.mjs';
import { fileURLToPath } from 'node:url';

import {
  BATTLE_BRIDGE_CONTROL_PLANE_TASKS,
  projectSovereignCaretakerExecutionEvidence,
  reconcileBattleBridgeControlPlane,
} from '../shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs';
import {
  buildPostSyncRefreshProjection,
  classifyPostSyncRefresh,
  executePostSyncRefreshPlan,
  parseGitChangedPathStatus,
  POST_SYNC_SOVEREIGN_RELAY_OBSERVATION_SCHEMA,
  POST_SYNC_SOVEREIGN_RELAY_PROOF_SCHEMA,
  postSyncRefreshTargetResultPass,
  projectPostSyncSovereignRelayObservation,
  projectPostSyncSovereignRelayProof,
  projectPostSyncGovernorProof,
  projectPostSyncGovernorWatchdogRefusal,
  projectPostSyncTransitionWatchdogRefusal,
  projectPostSyncTargetFailureHistory,
  reducePostSyncTargetFailureHistory,
} from '../shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
import {
  appendWorkspaceJsonl,
  createSharedWorkspaceEventRecord,
  createSharedWorkspaceProofRecord,
  createSharedWorkspaceStatusRecord,
  writeAtomicJson,
} from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import { refreshStephanosUi4173 } from './refresh-stephanos-ui-4173.mjs';
import { adoptPostSyncOpenClawSource, createFixedOpenClawAdoptionAdapter } from './battle-bridge-github-sync-openclaw-adoption.mjs';

export const POST_SYNC_REFRESH_RUNTIME_SCHEMA = 'stephanos.post-sync-runtime-refresh-runtime.v1';
export const POST_SYNC_REFRESH_RESULT_MARKER = 'POST_SYNC_REFRESH_RESULT=';
export const POST_SYNC_REFRESH_LOCK_STALE_AFTER_MS = 15 * 60 * 1000;
export const POST_SYNC_REFRESH_LOCK_BOOT_SKEW_MS = 5_000;
export const MISSION_WORKER_POST_SYNC_RESTART_BUDGET_MS = 90_000;
export const MISSION_WORKER_POST_SYNC_CHILD_EXIT_RESERVE_MS = 10_000;
const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const MAX_CHANGED_PATHS = 4000;
const CONTROL_PLANE_TASK_IDS = new Set(BATTLE_BRIDGE_CONTROL_PLANE_TASKS.map((task) => task.id));

function text(value) {
  return String(value ?? '').trim();
}

function splitLines(value) {
  return String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function isSafeHead(value) {
  return SHA_PATTERN.test(text(value));
}

export function projectControlPlaneFailureBlocker(reconcile = {}) {
  const blocker = text(reconcile?.blocker);
  if (!blocker) return '';
  const failedTaskId = text(reconcile?.failedTaskId);
  return CONTROL_PLANE_TASK_IDS.has(failedTaskId) ? `${blocker}:${failedTaskId}` : blocker;
}

function processIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

export function resolveCanonicalPostSyncRefreshPaths({ env = process.env, home = os.homedir() } = {}) {
  const userHome = path.resolve(env.USERPROFILE || env.HOME || home);
  const repoRoot = path.resolve(userHome, 'Documents', 'GitHub', 'stephan-os');
  const workspaceRoot = path.resolve(userHome, 'Documents', 'Stephanos-openclaw-workspace');
  return Object.freeze({
    repoRoot,
    workspaceRoot,
    restartScript: path.resolve(repoRoot, 'scripts', 'windows', 'restart-approved-stephanos-runtime.ps1'),
    vrAtlasProofScript: path.resolve(repoRoot, 'scripts', 'sovereign-commander-ui-runtime-proof.mjs'),
    mailboxInstaller: path.resolve(repoRoot, 'scripts', 'windows', 'install-battle-bridge-github-command-mailbox.ps1'),
    receiptRelative: '',
  });
}

function fixedRun(command, args, { cwd, timeout = 180_000, maxBuffer = 1024 * 1024, spawnSyncFn = spawnSync } = {}) {
  const result = spawnSyncFn(command, [...args], {
    cwd,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout,
    maxBuffer,
  });
  return Object.freeze({
    ok: !result?.error && result?.status === 0,
    exitedNormally: !result?.error && result?.signal == null && Number.isInteger(result?.status),
    status: result?.status ?? null,
    stdout: String(result?.stdout ?? ''),
    stderr: String(result?.stderr ?? '').slice(0, 1000),
    errorCode: result?.error?.code || '',
  });
}

function parseJsonOutput(stdout) {
  const full = String(stdout ?? '').trim();
  if (full) {
    try {
      const value = JSON.parse(full);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {}
  }
  const lines = splitLines(stdout);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const value = JSON.parse(lines[index]);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {}
  }
  return null;
}

// Read only this fixed watchdog's bounded source, separate from lifecycle admission.
// Two observations do not prove that the child loaded these bytes or stayed immutable.
const WATCHDOG_SOURCE_RELATIVE = 'scripts/windows/run-sovereign-commander-hidden.ps1';
const WATCHDOG_SOURCE_IO = Object.freeze({ lstatSync, realpathSync: realpathSync.native, openSync, readSync, closeSync, fstatSync });
const WATCHDOG_SOURCE_OPEN_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0);
const sameWatchdogPath = (left, right) => process.platform === 'win32'
  ? left.toLowerCase() === right.toLowerCase() : left === right;
function sampleWatchdogPathChain(repoRoot, fixedFile, io) {
  const chain = [repoRoot, path.join(repoRoot, 'scripts'), path.join(repoRoot, 'scripts', 'windows'), fixedFile];
  return chain.map((item, index) => {
    const ls = io.lstatSync(item, { bigint: true });
    if (ls.isSymbolicLink() || (index === 3 ? !ls.isFile() : !ls.isDirectory())
      || typeof ls.dev !== 'bigint' || typeof ls.ino !== 'bigint' || ls.ino <= 0n
      || !sameWatchdogPath(io.realpathSync(item), item)) throw new Error('WATCHDOG_SOURCE_PATH_UNPROVEN');
    if (index === 3 && (ls.nlink !== 1n || ls.size < 1n || ls.size > 262144n
      || typeof ls.mtimeNs !== 'bigint' || typeof ls.ctimeNs !== 'bigint')) throw new Error('WATCHDOG_SOURCE_FILE_UNPROVEN');
    return ls;
  });
}
function sameWatchdogFile(left, right) {
  return right.isFile() && left.dev === right.dev && left.ino === right.ino && left.size === right.size
    && left.nlink === right.nlink && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}
function sameWatchdogChain(before, after) {
  return before.every((row, index) => index === 3 ? sameWatchdogFile(row, after[index])
    : row.dev === after[index].dev && row.ino === after[index].ino);
}
// The fixed source is never read unless its canonical non-link path and opened
// regular-file identity are observed together; failures affect diagnostics only.
export function readBoundedWatchdogSource(file, repoRoot, io = WATCHDOG_SOURCE_IO) {
  if (typeof file !== 'string' || typeof repoRoot !== 'string' || !path.isAbsolute(repoRoot)) return null;
  const canonicalRoot = path.resolve(repoRoot);
  const fixedFile = path.join(canonicalRoot, ...WATCHDOG_SOURCE_RELATIVE.split('/'));
  if (!sameWatchdogPath(path.resolve(file), fixedFile)) return null;
  let fd, output = null;
  try {
    const before = sampleWatchdogPathChain(canonicalRoot, fixedFile, io);
    fd = io.openSync(fixedFile, WATCHDOG_SOURCE_OPEN_FLAGS);
    const opened = io.fstatSync(fd, { bigint: true });
    if (!sameWatchdogFile(before[3], opened)
      || !sameWatchdogChain(before, sampleWatchdogPathChain(canonicalRoot, fixedFile, io))) return null;
    // Never read bytes from an unexpected identity even when a rename/reparse
    // race occurs between preflight and open. No continuous source-load claim.
    const bytes = Buffer.alloc(Number(opened.size));
    let offset = 0;
    while (offset < bytes.length) {
      const count = io.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!Number.isSafeInteger(count) || count <= 0 || count > bytes.length - offset) return null;
      offset += count;
    }
    if (io.readSync(fd, Buffer.alloc(1), 0, 1, offset) !== 0
      || !sameWatchdogFile(before[3], io.fstatSync(fd, { bigint: true }))
      || !sameWatchdogChain(before, sampleWatchdogPathChain(canonicalRoot, fixedFile, io))) return null;
    output = bytes;
  } catch { return null; }
  finally { if (fd !== undefined) { try { io.closeSync(fd); } catch { output = null; } } }
  return output;
}
function watchdogSourceIdentity(bytes, expectedBlob) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 256 * 1024
    || !/^[a-f0-9]{40}$/.test(expectedBlob)) return null;
  const gitBlob = value => createHash('sha1').update('blob ' + value.length + '\0').update(value).digest('hex');
  let canonicalBlob = gitBlob(bytes);
  if (canonicalBlob !== expectedBlob) {
    // Accept exactly Git's CRLF-only working-tree materialization, not arbitrary changes.
    const canonical = Buffer.from(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      .replace(/\r\n/g, '\n'), 'utf8');
    canonicalBlob = gitBlob(canonical);
  }
  return canonicalBlob === expectedBlob ? createHash('sha256').update(bytes).digest('hex') : null;
}
function observeWatchdogSourceBefore({ afterHead, paths, runnerPath, gitCommand, spawnSyncFn, readWatchdogSourceFn }) {
  try {
    if (!/^[a-f0-9]{40}$/.test(afterHead)) return null;
    const bytes = readWatchdogSourceFn(runnerPath, paths.repoRoot);
    if (!Buffer.isBuffer(bytes)) return null;
    const opts = { cwd: paths.repoRoot, spawnSyncFn, timeout: 1000, maxBuffer: 4096 };
    const head = fixedRun(gitCommand, ['rev-parse', 'HEAD'], opts);
    if (!head.ok || !head.exitedNormally || text(head.stdout) !== afterHead) return null;
    const tree = fixedRun(gitCommand, ['ls-tree', afterHead, '--', WATCHDOG_SOURCE_RELATIVE], opts);
    const row = /^100644 blob ([a-f0-9]{40})\tscripts\/windows\/run-sovereign-commander-hidden\.ps1$/.exec(text(tree.stdout));
    if (!tree.ok || !tree.exitedNormally || !row) return null;
    const rawSha = watchdogSourceIdentity(bytes, row[1]);
    return rawSha ? { sourceHead: afterHead, watchdogSourceBlob: row[1], rawSha } : null;
  } catch { return null; }
}
function observeWatchdogSourceAfter(before, runnerPath, repoRoot, readWatchdogSourceFn) {
  if (!before) return false;
  try { return watchdogSourceIdentity(readWatchdogSourceFn(runnerPath, repoRoot), before.watchdogSourceBlob) === before.rawSha; }
  catch { return false; }
}

export function createFixedPostSyncRuntimeAdapter({ spawnSyncFn = spawnSync, refreshUiFn = refreshStephanosUi4173,
  readWatchdogSourceFn = readBoundedWatchdogSource } = {}) {
  const gitCommand = process.platform === 'win32' ? 'git.exe' : 'git';
  let ancestryBudgetMs = 5_000;
  return Object.freeze({
    adoptOpenClawSource({ afterHead, plan, paths }) {
      return adoptPostSyncOpenClawSource({ afterHead, changedPaths: plan.internal.openClawPaths, paths,
        adapter: createFixedOpenClawAdoptionAdapter({ spawnSyncFn }) });
    },
    isAncestor(beforeHead, afterHead, repoRoot) {
      if (typeof beforeHead !== 'string' || typeof afterHead !== 'string' || !/^[0-9a-f]{40}$/.test(beforeHead)
        || !/^[0-9a-f]{40}$/.test(afterHead) || ancestryBudgetMs <= 0) return { ok: false, ancestor: false };
      const started = Date.now();
      const result = fixedRun(gitCommand, ['merge-base', '--is-ancestor', beforeHead, afterHead], {
        cwd: repoRoot, spawnSyncFn, timeout: Math.min(1_000, ancestryBudgetMs), maxBuffer: 64 * 1024,
      });
      ancestryBudgetMs -= Math.max(1, Date.now() - started);
      return { ok: !result.errorCode && [0, 1].includes(result.status), ancestor: result.status === 0 };
    },
    inspectHeads({ beforeHead, afterHead, repoRoot }) {
      if (!isSafeHead(beforeHead) || !isSafeHead(afterHead)) return { ok: false, blocker: 'POST_SYNC_HEADS_INVALID' };
      const branch = fixedRun(gitCommand, ['branch', '--show-current'], { cwd: repoRoot, spawnSyncFn });
      const current = fixedRun(gitCommand, ['rev-parse', 'HEAD'], { cwd: repoRoot, spawnSyncFn });
      const ancestor = fixedRun(gitCommand, ['merge-base', '--is-ancestor', beforeHead, afterHead], { cwd: repoRoot, spawnSyncFn });
      const sourceHead = text(current.stdout).toLowerCase();
      if (!branch.ok || text(branch.stdout) !== 'main') return { ok: false, blocker: 'POST_SYNC_BRANCH_NOT_MAIN' };
      if (!current.ok || sourceHead !== text(afterHead).toLowerCase()) return { ok: false, blocker: 'POST_SYNC_AFTER_HEAD_NOT_CURRENT', sourceHead };
      if (!ancestor.ok) return { ok: false, blocker: 'POST_SYNC_BEFORE_NOT_ANCESTOR' };
      return { ok: true, sourceHead, branch: 'main', exactHeadProofOk: true };
    },
    changedPaths({ beforeHead, afterHead, repoRoot }) {
      if (!isSafeHead(beforeHead) || !isSafeHead(afterHead)) return { ok: false, blocker: 'POST_SYNC_HEADS_INVALID', paths: [] };
      const diff = fixedRun(gitCommand, ['diff', '--name-status', '--find-renames', '--diff-filter=ACDMRT', beforeHead, afterHead, '--'], { cwd: repoRoot, spawnSyncFn });
      if (!diff.ok) return { ok: false, blocker: 'POST_SYNC_CHANGED_PATHS_READ_FAILED', paths: [] };
      const parsed = parseGitChangedPathStatus(diff.stdout);
      if (!parsed.ok) return parsed;
      if (parsed.paths.length > MAX_CHANGED_PATHS) return { ok: false, blocker: 'POST_SYNC_CHANGED_PATHS_LIMIT_EXCEEDED', paths: [] };
      return { ok: true, paths: parsed.paths };
    },
    async refreshUi({ afterHead }) {
      const result = await refreshUiFn({ expectedHead: afterHead });
      const sourceHead = text(result?.currentHead).toLowerCase();
      const exactHeadProofOk = sourceHead === text(afterHead).toLowerCase() && result?.exactHeadProof?.ready === true;
      return {
        ok: result?.refreshed === true && exactHeadProofOk,
        blocker: exactHeadProofOk ? '' : 'UI_4173_EXACT_HEAD_PROOF_FAILED',
        sourceHead,
        exactHeadProofOk,
      };
    },
    proveVrAtlas({ afterHead, paths }) {
      const result = fixedRun(process.execPath, [
        paths.vrAtlasProofScript,
        '--profile', 'vr-atlas-status-pills',
      ], { cwd: paths.repoRoot, spawnSyncFn, timeout: 90_000 });
      const payload = parseJsonOutput(result.stdout);
      if (!payload) {
        return { ok: false, blocker: 'VR_ATLAS_BROWSER_PROOF_RESPONSE_INVALID', exactHeadProofOk: false, sourceHead: '' };
      }
      const sourceHead = text(payload.sourceHead).toLowerCase();
      const exactHeadProofOk = payload.exactHeadProofOk === true && sourceHead === text(afterHead).toLowerCase();
      return {
        ok: result.ok && payload.ok === true && exactHeadProofOk,
        blocker: text(payload.blocker || (payload.ok === true ? '' : 'VR_ATLAS_BROWSER_PROOF_BLOCKED')),
        sourceHead,
        exactHeadProofOk,
        profile: text(payload.profile),
        evidenceHash: text(payload.evidenceHash),
        screenshotCaptured: Boolean(payload.screenshotPath),
        receiptCaptured: Boolean(payload.receiptPath),
      };
    },
    restartApprovedTarget({ target, afterHead, paths }) {
      if (!['backend', 'mission-worker'].includes(target)) return { ok: false, blocker: 'RUNTIME_TARGET_NOT_ALLOWLISTED', exactHeadProofOk: false, sourceHead: '' };
      const restartArguments = [
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', paths.restartScript,
        '-Target', target,
        '-ExpectedHead', afterHead,
      ];
      let runtimeTimeoutMs = 240_000;
      if (target === 'mission-worker') {
        const restartDeadlineMs = Date.now() + MISSION_WORKER_POST_SYNC_RESTART_BUDGET_MS;
        restartArguments.push('-DeadlineUtc', new Date(restartDeadlineMs).toISOString());
        runtimeTimeoutMs = Math.max(
          1,
          restartDeadlineMs - Date.now() + MISSION_WORKER_POST_SYNC_CHILD_EXIT_RESERVE_MS,
        );
      }
      const result = fixedRun('powershell.exe', restartArguments, { cwd: paths.repoRoot, spawnSyncFn, timeout: runtimeTimeoutMs });
      const payload = parseJsonOutput(result.stdout);
      if (!payload) {
        if (result.errorCode === 'ETIMEDOUT') {
          return { ok: false, blocker: 'APPROVED_RUNTIME_RESTART_PROCESS_TIMEOUT', exactHeadProofOk: false, sourceHead: '' };
        }
        return { ok: false, blocker: 'APPROVED_RUNTIME_RESTART_RESPONSE_INVALID', exactHeadProofOk: false, sourceHead: '' };
      }
      return {
        ok: result.ok && payload.ok === true,
        blocker: text(payload.blocker),
        sourceHead: text(payload.sourceHead).toLowerCase(),
        exactHeadProofOk: payload.exactHeadProofOk === true,
        proofKind: text(payload.proofKind),
        canonicalActionVerified: payload.canonicalActionVerified === true,
        unrelatedTasksChanged: payload.unrelatedTasksChanged === true,
      };
    },
    reconcileControlPlane({ afterHead, paths }) {
      return reconcileBattleBridgeControlPlane({
        repoRoot: paths.repoRoot,
        expectedHead: afterHead,
        platform: process.platform,
        spawnSyncFn,
      });
    },
    refreshSovereignCommander({ afterHead, paths, requireSovereignRelayProof = false, requireGovernorProof = false }) {
      const runnerPath = path.resolve(paths.repoRoot, 'scripts', 'windows', 'run-sovereign-commander-hidden.ps1');
      const requiredCapabilityVersion = '2026-10-18-island-action-contract-v6';
      const requestedHead = text(afterHead).toLowerCase();
      const beforeSource = observeWatchdogSourceBefore({ afterHead: requestedHead, paths, runnerPath, gitCommand, spawnSyncFn, readWatchdogSourceFn });
      const invocationStartedAtUtc = new Date().toISOString();
      const result = fixedRun('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', runnerPath,
        '-RequireCapabilityVersion', requiredCapabilityVersion,
      ], { cwd: paths.repoRoot, spawnSyncFn, timeout: 120_000 });
      const payload = parseJsonOutput(result.stdout);
      const current = fixedRun(gitCommand, ['rev-parse', 'HEAD'], { cwd: paths.repoRoot, spawnSyncFn });
      const sourceHead = text(current.stdout).toLowerCase();
      const disposition = payload?.handoffDisposition;
      const handoffDisposition = ['VERIFIED_THIS_INVOCATION', 'NO_HANDOFF_PROOF',
        'RETIRED_WITHOUT_SUCCESSOR_PROOF', 'RETIREMENT_UNPROVEN'].includes(disposition) ? disposition : '';
      const residentBound = payload?.residentIdentityProven === true && payload.afterProcessCount === 1
        && Number.isSafeInteger(payload.residentPid) && payload.residentPid > 0
        && payload.residentHead === sourceHead && /^[a-f0-9]{40}$/.test(sourceHead);
      const launched = payload?.startRequested === true && payload.startedPid === payload.residentPid;
      const verifiedHandoff = handoffDisposition === 'VERIFIED_THIS_INVOCATION'
        && payload.previousOwnerRetired === true && payload.handoffCompleted === true
        && payload.handoffTarget === sourceHead && launched && payload.beforeProcessCount === 1;
      const ordinary = handoffDisposition === 'NO_HANDOFF_PROOF'
        && payload.previousOwnerRetired === false && payload.handoffCompleted === false && payload.handoffTarget === ''
        && ((launched && payload.beforeProcessCount === 0)
          || (payload.startRequested === false && payload.startedPid === 0 && payload.beforeProcessCount === 1));
      const checkoutMatches = current.ok && current.exitedNormally && sourceHead === text(afterHead).toLowerCase();
      const capabilityVersionAfter = typeof payload?.capabilityVersionAfter === 'string' ? payload.capabilityVersionAfter : '';
      // Exit 2 is Commander failure. Only the unrelated fleet, governor and
      // Core exits (3/4/5) can accompany an otherwise valid Commander receipt.
      const receiptValid = Boolean(
        result.exitedNormally && [0, 3, 4, 5].includes(result.status)
        && residentBound && (verifiedHandoff || ordinary)
        && payload
        && payload.schemaVersion === 'stephanos.sovereign-commander-watchdog.v1'
        && payload.taskName === 'Stephanos Sovereign Commander'
        && payload.daemonHealthy === true
        && payload.healthyAfter === true
        && payload.requiredCapabilityVersion === requiredCapabilityVersion
        && capabilityVersionAfter === requiredCapabilityVersion
        && payload.vendorMeterRequired === false
        && payload.externalSaasRelayRequired === false
        && payload.arbitraryShellAllowed === false
        && payload.pcRestartAllowed === false
        && payload.visiblePowerShellRequired === false
      );
      const exactHeadProofOk = receiptValid && checkoutMatches;
      const relayWatchdogReceiptSucceeded = receiptValid;
      const relayObservationInput = {
        schemaVersion: POST_SYNC_SOVEREIGN_RELAY_OBSERVATION_SCHEMA,
        watchdogSucceeded: relayWatchdogReceiptSucceeded,
        healthy: payload?.relayDaemonHealthy === true,
        sourceHead: text(payload?.relayDaemonSourceHead).toLowerCase(),
        sourceHeadMatchesLive: payload?.relayDaemonSourceHeadMatchesLive === true,
        processCount: Number.isSafeInteger(Number(payload?.relayDaemonProcessCount))
          ? Number(payload.relayDaemonProcessCount) : 0,
        heartbeatAgeSeconds: payload?.relayDaemonHeartbeatAgeSeconds === null
          || payload?.relayDaemonHeartbeatAgeSeconds === undefined
          ? null : Number(payload.relayDaemonHeartbeatAgeSeconds),
        blocker: text(payload?.relayDaemonBlocker),
      };
      const sovereignRelayObservation = projectPostSyncSovereignRelayObservation(
        relayObservationInput, text(afterHead).toLowerCase());
      const sovereignRelayProof = projectPostSyncSovereignRelayProof({
        schemaVersion: POST_SYNC_SOVEREIGN_RELAY_PROOF_SCHEMA,
        watchdogSucceeded: relayWatchdogReceiptSucceeded,
        healthy: payload?.relayDaemonHealthy,
        sourceHead: payload?.relayDaemonSourceHead,
        sourceHeadMatchesLive: payload?.relayDaemonSourceHeadMatchesLive,
        processCount: payload?.relayDaemonProcessCount,
        heartbeatAgeSeconds: payload?.relayDaemonHeartbeatAgeSeconds,
        blocker: payload?.relayDaemonBlocker,
      }, text(afterHead).toLowerCase());
      const governorProof = projectPostSyncGovernorProof({
        ...payload?.vrResourceGovernorAdoption,
        watchdogSucceeded: receiptValid && payload?.vrResourceGovernorHealthy === true && [0, 3, 5].includes(result.status),
      }, text(afterHead).toLowerCase());
      const sourceObservedBeforeAndAfter = checkoutMatches && beforeSource?.sourceHead === sourceHead
        && observeWatchdogSourceAfter(beforeSource, runnerPath, paths.repoRoot, readWatchdogSourceFn);
      const sourceObservation = sourceObservedBeforeAndAfter ? {
        watchdogSourceBlob: beforeSource.watchdogSourceBlob, invocationStartedAtUtc, observedAtUtc: new Date().toISOString(),
      } : null;
      const governorRefusalObservation = sourceObservation
        ? projectPostSyncGovernorWatchdogRefusal(payload, result, sourceHead, requestedHead, sourceObservation) : null;
      const transitionRefusalObservation = sourceObservation
        ? projectPostSyncTransitionWatchdogRefusal(payload, result, sourceHead, requestedHead, sourceObservation) : null;
      const governorProofOk = !requireGovernorProof || governorProof !== null;
      const relayProofOk = !requireSovereignRelayProof || sovereignRelayProof !== null;
      return {
        ok: receiptValid && exactHeadProofOk && relayProofOk && governorProofOk,
        blocker: !payload
          ? 'SOVEREIGN_COMMANDER_REFRESH_RECEIPT_INVALID'
          : !receiptValid
            ? text(payload.blocker) || 'SOVEREIGN_COMMANDER_REFRESH_PROOF_INVALID'
            : !exactHeadProofOk
              ? 'SOVEREIGN_COMMANDER_EXACT_HEAD_PROOF_FAILED'
              : !relayProofOk ? 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN'
                : governorProofOk ? '' : 'SOVEREIGN_GOVERNOR_REFRESH_PROOF_UNPROVEN',
        sourceHead,
        exactHeadProofOk,
        handoffDisposition,
        handoffCompleted: exactHeadProofOk && verifiedHandoff,
        freshProcessLoaded: exactHeadProofOk && relayProofOk && governorProofOk,
        governorProof,
        ...(governorRefusalObservation ? { governorRefusalObservation } : {}),
        ...(transitionRefusalObservation ? { transitionRefusalObservation } : {}),
        sovereignRelayProof,
        sovereignRelayObservation,
        capabilityVersion: capabilityVersionAfter,
        requiredCapabilityVersion,
        watchdogExitStatus: result.status,
        staleCapabilityRecycleRequested: payload?.staleCapabilityRecycleRequested === true,
      };
    },
    restartGitHubMailbox({ afterHead, paths }) {
      const result = fixedRun('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', paths.mailboxInstaller,
        '-StartNow',
      ], { cwd: paths.repoRoot, spawnSyncFn, timeout: 90_000 });
      const payload = parseJsonOutput(result.stdout);
      const current = fixedRun(gitCommand, ['rev-parse', 'HEAD'], { cwd: paths.repoRoot, spawnSyncFn });
      const sourceHead = text(current.stdout).toLowerCase();
      const exactHeadProofOk = current.ok && sourceHead === text(afterHead).toLowerCase();
      const quiesceProofOk = payload?.quiesceAttempted === true
        ? payload?.staleRunningInstanceQuiesced === true
        : payload?.quiesceAttempted === false && payload?.staleRunningInstanceQuiesced === false;
      const taskHealthy = payload?.installed === true
        && payload?.startedNow === true
        && quiesceProofOk;
      return {
        ok: result.ok && taskHealthy && exactHeadProofOk,
        blocker: !result.ok
          ? 'GITHUB_MAILBOX_RESTART_FAILED'
          : !taskHealthy
            ? 'GITHUB_MAILBOX_RESTART_PROOF_INVALID'
            : exactHeadProofOk
              ? ''
              : 'GITHUB_MAILBOX_EXACT_HEAD_PROOF_FAILED',
        sourceHead,
        exactHeadProofOk,
        freshProcessLoaded: result.ok && taskHealthy,
        staleRunningInstanceQuiesced: payload?.staleRunningInstanceQuiesced === true,
      };
    },
    confirmNaturalReload({ afterHead, repoRoot }) {
      const current = fixedRun(gitCommand, ['rev-parse', 'HEAD'], { cwd: repoRoot, spawnSyncFn });
      const sourceHead = text(current.stdout).toLowerCase();
      return {
        ok: current.ok && sourceHead === text(afterHead).toLowerCase(),
        blocker: current.ok ? '' : 'NATURAL_RELOAD_HEAD_READ_FAILED',
        sourceHead,
        exactHeadProofOk: current.ok && sourceHead === text(afterHead).toLowerCase(),
        freshProcessLoaded: true,
      };
    },
  });
}

async function acquireLock(workspaceRoot, now, {
  aliveFn = processIsAlive,
  bootStartedAtMs = now.getTime() - (os.uptime() * 1000),
} = {}) {
  const lockPath = path.resolve(workspaceRoot, 'locks', 'post-sync-runtime-refresh.lock');
  await mkdir(path.dirname(lockPath), { recursive: true });
  const attempt = async () => {
    const handle = await open(lockPath, 'wx', 0o600);
    await handle.writeFile(`${JSON.stringify({ pid: process.pid, acquiredAtUtc: now.toISOString() })}\n`);
    await handle.close();
    return { ok: true, lockPath };
  };
  try {
    return await attempt();
  } catch (error) {
    if (error?.code !== 'EEXIST') return { ok: false, blocker: 'POST_SYNC_REFRESH_LOCK_FAILED' };
    let parsed = null;
    let ageMs = NaN;
    try {
      parsed = JSON.parse(await readFile(lockPath, 'utf8'));
      ageMs = now.getTime() - Date.parse(parsed.acquiredAtUtc);
    } catch {
      try { ageMs = now.getTime() - (await stat(lockPath)).mtimeMs; } catch {}
    }
    const acquiredAtMs = Number.isFinite(Date.parse(parsed?.acquiredAtUtc))
      ? Date.parse(parsed.acquiredAtUtc)
      : (Number.isFinite(ageMs) ? now.getTime() - ageMs : NaN);
    const predatesCurrentBoot = Number.isFinite(acquiredAtMs)
      && Number.isFinite(bootStartedAtMs)
      && acquiredAtMs + POST_SYNC_REFRESH_LOCK_BOOT_SKEW_MS < bootStartedAtMs;
    if (predatesCurrentBoot
        || (Number.isFinite(ageMs) && ageMs > POST_SYNC_REFRESH_LOCK_STALE_AFTER_MS && !aliveFn(Number(parsed?.pid)))) {
      await rm(lockPath, { force: true });
      try { return { ...(await attempt()), recoveredStaleLock: true, predatesCurrentBoot }; } catch {}
    }
    return { ok: false, blocker: 'POST_SYNC_REFRESH_ALREADY_RUNNING' };
  }
}

async function loadResumeResults(workspaceRoot, afterHead, plan) {
  const statusPath = path.resolve(workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  try {
    const status = JSON.parse(await readFile(statusPath, 'utf8'));
    if (text(status?.afterHead).toLowerCase() !== text(afterHead).toLowerCase()) return [];
    return Array.isArray(status?.resultTargets)
      ? status.resultTargets.filter((entry) => plan.targetIds.includes(entry?.targetId)
        && postSyncRefreshTargetResultPass(entry, { targetId: entry.targetId, plan, expectedHead: afterHead }))
      : [];
  } catch {
    return [];
  }
}

async function publishProjection({ workspaceRoot, repoRoot, projection, afterHead, phase, now }) {
  const receiptFile = `${afterHead}-${phase}.json`;
  const receiptRelative = path.posix.join('receipts', 'post-sync-runtime-refresh', receiptFile);
  const proofRefs = [receiptRelative];
  const summary = `Post-sync runtime refresh ${projection.classification}`;
  const proof = Object.freeze({
    ...projection,
    ...createSharedWorkspaceProofRecord({
      proofId: `post-sync-refresh-${afterHead.slice(0, 16)}-${phase}`,
      timestampUtc: now.toISOString(),
      status: projection.classification,
      summary,
      refs: proofRefs,
      proofRefs,
      correlationId: `post-sync-${afterHead.slice(0, 16)}`,
      relatedIssue: '#1507',
    }),
    correlationId: `post-sync-${afterHead.slice(0, 16)}`,
    relatedIssue: '#1507',
    proofRefs,
    receiptType: 'post-sync-runtime-refresh',
    phase,
  });
  const receiptWrite = await writeAtomicJson(workspaceRoot, ['receipts', 'post-sync-runtime-refresh', receiptFile], proof, { repoRoot });
  if (!receiptWrite.ok) return { ok: false, blocker: 'POST_SYNC_REFRESH_RECEIPT_WRITE_FAILED' };

  const status = Object.freeze({
    ...projection,
    ...createSharedWorkspaceStatusRecord({
      statusId: 'post-sync-runtime-refresh-current',
      participantId: 'mission-orchestrator',
      timestampUtc: now.toISOString(),
      status: projection.classification,
      summary,
      proofRefs,
    }),
    phase,
  });
  const statusWrite = await writeAtomicJson(workspaceRoot, ['status', 'post-sync-runtime-refresh-current.json'], status, { repoRoot });
  if (!statusWrite.ok) return { ok: false, blocker: 'POST_SYNC_REFRESH_STATUS_WRITE_FAILED' };

  const event = Object.freeze({
    ...createSharedWorkspaceEventRecord({
      eventId: `post-sync-refresh-${afterHead.slice(0, 16)}-${phase}`,
      participantId: 'mission-orchestrator',
      timestampUtc: now.toISOString(),
      eventKind: `post-sync-runtime-refresh-${phase}`,
      summary,
    }),
    classification: projection.classification,
    proofRefs,
  });
  const eventWrite = await appendWorkspaceJsonl(workspaceRoot, ['events', 'post-sync-runtime-refresh.jsonl'], event, { repoRoot });
  if (!eventWrite.ok) return { ok: false, blocker: 'POST_SYNC_REFRESH_EVENT_WRITE_FAILED' };
  return { ok: true, proofRefs };
}

export async function runBattleBridgePostSyncRefresh({
  beforeHead,
  afterHead,
  env = process.env,
  now = new Date(),
  paths = resolveCanonicalPostSyncRefreshPaths({ env }),
  expectedPaths = resolveCanonicalPostSyncRefreshPaths({ env }),
  adapter = createFixedPostSyncRuntimeAdapter(),
  bootStartedAtMs = now.getTime() - (os.uptime() * 1000),
} = {}) {
  let normalizedBefore = text(beforeHead).toLowerCase();
  const normalizedAfter = text(afterHead).toLowerCase();
  if (!isSafeHead(normalizedBefore) || !isSafeHead(normalizedAfter) || normalizedBefore === normalizedAfter) {
    return Object.freeze({ ok: false, blocker: 'POST_SYNC_HEADS_INVALID', exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
  }
  if (path.resolve(paths.repoRoot) !== path.resolve(expectedPaths.repoRoot) || path.resolve(paths.workspaceRoot) !== path.resolve(expectedPaths.workspaceRoot)) {
    return Object.freeze({ ok: false, blocker: 'POST_SYNC_REFRESH_NON_CANONICAL_PATH', exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
  }
  await mkdir(paths.workspaceRoot, { recursive: true });
  const lock = await acquireLock(paths.workspaceRoot, now, { bootStartedAtMs });
  if (!lock.ok) return Object.freeze({ ok: false, blocker: lock.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
  try {
    const inspection = adapter.inspectHeads({ beforeHead: normalizedBefore, afterHead: normalizedAfter, repoRoot: paths.repoRoot });
    if (!inspection.ok) return Object.freeze({ ok: false, blocker: inspection.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
    const requestedBefore = normalizedBefore;
    const records = {};
    for (const [key, filename] of [['syncRecord', 'battle-bridge-github-sync-current.json'], ['refreshRecord', 'post-sync-runtime-refresh-current.json']]) {
      try {
        const raw = await readFile(path.join(paths.workspaceRoot, 'status', filename), 'utf8');
        records[key] = raw.length <= 64 * 1024 ? JSON.parse(raw) : {};
      } catch (error) { records[key] = error?.code === 'ENOENT' ? null : {}; }
    }
    const evidence = collectPostSyncRefreshDebt(records);
    if (!evidence.ok) return Object.freeze({ ok: false, blocker: evidence.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
    const retained = resolvePostSyncRefreshDebt({ ...evidence,
      requestedSpans: [{ beforeHead: normalizedBefore, afterHead: normalizedAfter }],
      currentHead: normalizedAfter,
      isAncestor: (before, after) => before === requestedBefore && after === normalizedAfter ? { ok: true, ancestor: true }
        : before === normalizedAfter && after === requestedBefore ? { ok: true, ancestor: false }
          : adapter.isAncestor?.(before, after, paths.repoRoot),
    });
    if (!retained.ok) return Object.freeze({ ok: false, blocker: retained.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
    if (!retained.debt) return Object.freeze({
      ...records.refreshRecord, schemaVersion: 'stephanos.post-sync-runtime-refresh.v1', ok: true,
      sourceHead: normalizedAfter, retainedCompletionReused: true, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_PASS',
    });
    normalizedBefore = retained.debt.beforeHead;
    const retainedInspection = adapter.inspectHeads({ beforeHead: normalizedBefore, afterHead: normalizedAfter, repoRoot: paths.repoRoot });
    if (!retainedInspection.ok) return Object.freeze({ ok: false, blocker: retainedInspection.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
    const changed = adapter.changedPaths({ beforeHead: normalizedBefore, afterHead: normalizedAfter, repoRoot: paths.repoRoot });
    if (!changed.ok) return Object.freeze({ ok: false, blocker: changed.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });

    const plan = classifyPostSyncRefresh(changed.paths, {
      sovereignRelayRefreshRequired: retained.debt.sovereignRelayRefreshRequired,
      governorRefreshRequired: retained.debt.governorRefreshRequired,
      spatialAdoptionRequired: retained.debt.spatialAdoptionRequired,
    });
    if (retained.debt.requiredTargetIds.some(id => !plan.targetIds.includes(id))) {
      return Object.freeze({ ok: false, blocker: 'POST_SYNC_RETAINED_TARGET_COVERAGE_UNPROVEN', exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
    }
    const completedResults = await loadResumeResults(paths.workspaceRoot, normalizedAfter, plan);
    // Resume eligibility and observation continuity are different state. Only
    // the exact successes above can skip work. Historical refusals never can.
    let targetFailureHistory = projectPostSyncTargetFailureHistory(records.refreshRecord?.targetFailureHistory,
      { expectedSourceHead: normalizedAfter, nowMs: now.getTime() });
    if (records.refreshRecord?.targetFailureHistory === undefined
      && records.refreshRecord?.afterHead === normalizedAfter && records.refreshRecord?.phase === 'blocked'
      && records.refreshRecord?.classification === 'BLOCKED_REFRESH_FAILED') {
      // A validated legacy terminal record has an original observation time.
      // Do not manufacture a failure from an absent target or a retry's time.
      for (const result of records.refreshRecord.resultTargets) {
        if (result.ok === true && result.exactHeadProofOk === true && result.sourceHead === normalizedAfter) continue;
        targetFailureHistory = reducePostSyncTargetFailureHistory(targetFailureHistory, {
          expectedSourceHead: normalizedAfter, observedAtUtc: records.refreshRecord.timestampUtc, nowMs: now.getTime(),
          targetId: result.targetId, result, failureKind: 'RESULT_UNPROVEN',
        });
      }
      targetFailureHistory = projectPostSyncTargetFailureHistory(targetFailureHistory,
        { expectedSourceHead: normalizedAfter, nowMs: now.getTime() });
    }
    // A new READY plan is current work, not proof that the preceding caretaker
    // denial disappeared. Retain only same-head, closed diagnostic fields.
    const retainedCaretakerFailure = text(records.refreshRecord?.afterHead).toLowerCase() === normalizedAfter
      && records.refreshRecord?.finalVerdict === 'POST_SYNC_RUNTIME_REFRESH_BLOCKED'
      ? projectSovereignCaretakerExecutionEvidence(records.refreshRecord?.lastSovereignCaretakerFailure, normalizedAfter)
      : null;
    // A legacy checkpoint can arrive in the previous Atlas-before-Backend
    // order. Publish only its ordered prefix; keep original order for the
    // executor so it can reject an early Atlas proof before resuming.
    const firstUnalignedResult = completedResults.findIndex((entry, index) => entry.targetId !== plan.targetIds[index]);
    const projectedResults = firstUnalignedResult < 0 ? completedResults : completedResults.slice(0, firstUnalignedResult);
    const planProjection = Object.freeze({
      ...buildPostSyncRefreshProjection({ ok: false, classification: plan.classification, plan, results: projectedResults }, { beforeHead: normalizedBefore, afterHead: normalizedAfter }),
      lastSovereignCaretakerFailure: retainedCaretakerFailure,
      targetFailureHistory,
    });
    const planPublication = await publishProjection({ workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot, projection: planProjection, afterHead: normalizedAfter, phase: 'plan', now });
    if (!planPublication.ok) return Object.freeze({ ok: false, blocker: planPublication.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });

    const execution = await executePostSyncRefreshPlan({
      beforeHead: normalizedBefore,
      afterHead: normalizedAfter,
      changedPaths: changed.paths,
      sovereignRelayRefreshRequired: retained.debt.sovereignRelayRefreshRequired,
      governorRefreshRequired: retained.debt.governorRefreshRequired,
      spatialAdoptionRequired: retained.debt.spatialAdoptionRequired,
      completedResults,
      adapters: {
        adoptOpenClawSource: ({ afterHead: head, plan: targetPlan }) => adapter.adoptOpenClawSource?.({ afterHead: head, plan: targetPlan, paths }),
        refreshUi: ({ afterHead: head }) => adapter.refreshUi({ afterHead: head }),
        proveVrAtlas: ({ afterHead: head }) => adapter.proveVrAtlas({ afterHead: head, paths }),
        restartBackend: ({ afterHead: head }) => adapter.restartApprovedTarget({ target: 'backend', afterHead: head, paths }),
        restartMissionWorker: ({ afterHead: head }) => adapter.restartApprovedTarget({ target: 'mission-worker', afterHead: head, paths }),
        restartGitHubMailbox: ({ afterHead: head }) => adapter.restartGitHubMailbox({ afterHead: head, paths }),
        refreshSovereignCommander: ({ afterHead: head, plan: targetPlan }) => adapter.refreshSovereignCommander({ afterHead: head, paths,
          requireSovereignRelayProof: targetPlan.sovereignRelayRefreshRequired, requireGovernorProof: targetPlan.governorRefreshRequired }),
        confirmNaturalReload: ({ afterHead: head }) => adapter.confirmNaturalReload({ afterHead: head, repoRoot: paths.repoRoot }),
      },
      onTargetComplete: async (results, observation) => {
        const observedAt = new Date();
        targetFailureHistory = reducePostSyncTargetFailureHistory(targetFailureHistory, {
          expectedSourceHead: normalizedAfter, observedAtUtc: observedAt.toISOString(), nowMs: observedAt.getTime(), ...observation,
        });
        const targetFailed = Boolean(observation.failureKind);
        const checkpoint = Object.freeze({ ...buildPostSyncRefreshProjection({
          ok: false,
          classification: targetFailed ? 'BLOCKED_REFRESH_FAILED' : 'REFRESH_READY',
          blocker: targetFailed ? targetFailureHistory?.failures.find(row => row.targetId === observation.targetId)?.blocker || 'REFRESH_TARGET_PROOF_FAILED' : '',
          plan,
          results,
          exactHeadProofOk: false,
        }, { beforeHead: normalizedBefore, afterHead: normalizedAfter }),
        lastSovereignCaretakerFailure: retainedCaretakerFailure,
        targetFailureHistory,
        });
        const checkpointPublication = await publishProjection({
          workspaceRoot: paths.workspaceRoot,
          repoRoot: paths.repoRoot,
          projection: checkpoint,
          afterHead: normalizedAfter,
          phase: targetFailed ? 'blocked' : `checkpoint-${results.length}`,
          now: observedAt,
        });
        if (!checkpointPublication.ok) throw new Error(checkpointPublication.blocker);
      },
    });

    const controlPlaneReconcile = execution.ok === true
      ? adapter.reconcileControlPlane({ afterHead: normalizedAfter, paths })
      : Object.freeze({ ok: false, skipped: true, blocker: '', sourceHead: '', exactHeadProofOk: false });
    const effectiveExecution = execution.ok === true && controlPlaneReconcile.ok !== true
      ? Object.freeze({ ...execution, ok: false, classification: 'BLOCKED_REFRESH_FAILED', blocker: projectControlPlaneFailureBlocker(controlPlaneReconcile) || 'CONTROL_PLANE_RECONCILE_BLOCKED', exactHeadProofOk: false })
      : execution;

    const sovereignCaretakerExecution = projectSovereignCaretakerExecutionEvidence(controlPlaneReconcile?.sovereignCaretakerExecution, normalizedAfter);
    const projection = Object.freeze({
      ...buildPostSyncRefreshProjection(effectiveExecution, { beforeHead: normalizedBefore, afterHead: normalizedAfter }),
      sovereignCaretakerExecution,
      lastSovereignCaretakerFailure: effectiveExecution.ok === true ? null : (sovereignCaretakerExecution || retainedCaretakerFailure),
      targetFailureHistory,
    });
    const publication = await publishProjection({ workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot, projection, afterHead: normalizedAfter, phase: effectiveExecution.ok ? 'complete' : 'blocked', now: new Date() });
    if (!publication.ok) return Object.freeze({ ok: false, blocker: publication.blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' });
    return Object.freeze({
      ...projection,
      ok: effectiveExecution.ok === true,
      phase: effectiveExecution.ok ? 'complete' : 'blocked',
      proofRefs: publication.proofRefs,
      sourceHead: normalizedAfter,
      exactHeadProofOk: effectiveExecution.exactHeadProofOk === true && controlPlaneReconcile.ok === true,
      controlPlaneReconcile,
      blocker: effectiveExecution.blocker || '',
      finalVerdict: effectiveExecution.ok === true ? 'POST_SYNC_RUNTIME_REFRESH_PASS' : 'POST_SYNC_RUNTIME_REFRESH_BLOCKED',
    });
  } finally {
    await rm(lock.lockPath, { force: true }).catch(() => {});
  }
}

export function parsePostSyncRefreshCliArgs(argv = process.argv.slice(2)) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = String(argv[index]);
    if (token === '--before' || token === '--after') {
      values[token.slice(2)] = String(argv[index + 1] || '');
      index += 1;
    } else if (token.startsWith('--before=')) values.before = token.slice('--before='.length);
    else if (token.startsWith('--after=')) values.after = token.slice('--after='.length);
    else throw new Error('POST_SYNC_REFRESH_ARGUMENT_NOT_ALLOWED');
  }
  if (!isSafeHead(values.before) || !isSafeHead(values.after)) throw new Error('POST_SYNC_HEADS_INVALID');
  return Object.freeze({ beforeHead: values.before.toLowerCase(), afterHead: values.after.toLowerCase() });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const input = parsePostSyncRefreshCliArgs();
    const result = await runBattleBridgePostSyncRefresh(input);
    process.stdout.write(`${POST_SYNC_REFRESH_RESULT_MARKER}${JSON.stringify(result)}\n`);
    process.exitCode = result.ok ? 0 : 2;
  } catch (error) {
    const blocker = /^[A-Z0-9_:-]+$/.test(text(error?.message)) ? text(error.message) : 'POST_SYNC_RUNTIME_REFRESH_FAILED';
    const result = { ok: false, blocker, exactHeadProofOk: false, finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' };
    process.stdout.write(`${POST_SYNC_REFRESH_RESULT_MARKER}${JSON.stringify(result)}\n`);
    process.exitCode = 2;
  }
}
