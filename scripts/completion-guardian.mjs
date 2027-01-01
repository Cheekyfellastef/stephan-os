#!/usr/bin/env node
import { readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { SELF_HOSTING_CRITICAL_BACKLOG } from '../shared/agents/criticalBacklogGoalBuildingBootstrapV1.mjs';
import { buildCompletionGuardianProjection } from '../shared/agents/completionGuardianV1.mjs';
import { reconcileExternalMergeObservation } from '../stephanos-server/services/completionGuardianMergeObservationService.js';
import { observeGitHubLifeboatLane7CurrentPickupV1 } from '../stephanos-server/services/githubLifeboatLane7ClaimAckKeeper.js';
import {
  createSharedWorkspaceHandoffRecord,
  createSharedWorkspaceProofRecord,
  createSharedWorkspaceStatusRecord,
  writeAtomicJson,
} from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import {
  listMissionRecords,
  resolveMissionOrchestratorRoot,
} from '../stephanos-server/services/missionOrchestratorStore.js';

export const COMPLETION_GUARDIAN_RUNNER_SCHEMA = 'stephanos.completion-guardian-runner.v1';

function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

export function resolveCompletionGuardianPaths({
  env = process.env,
  home = os.homedir(),
  repoRoot,
  workspaceRoot,
  missionRoot,
} = {}) {
  const userHome = path.resolve(env.USERPROFILE || env.HOME || home);
  const resolvedRepoRoot = path.resolve(repoRoot || userHome, ...(repoRoot ? [] : ['Documents', 'GitHub', 'stephan-os']));
  const resolvedWorkspaceRoot = workspaceRoot
    ? path.resolve(workspaceRoot)
    : path.resolve(userHome, 'Documents', 'Stephanos-openclaw-workspace');
  const resolvedMissionRoot = missionRoot
    ? path.resolve(missionRoot)
    : resolveMissionOrchestratorRoot({ ...env, USERPROFILE: userHome });
  return Object.freeze({
    repoRoot: resolvedRepoRoot,
    workspaceRoot: resolvedWorkspaceRoot,
    missionRoot: resolvedMissionRoot,
  });
}

async function readGoals(workspaceRoot) {
  const root = path.resolve(workspaceRoot, 'goals');
  let names = [];
  try { names = await readdir(root); } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const goals = [];
  for (const name of names.filter((value) => /^goal-[1-9]\d*\.json$/.test(value))) {
    try { goals.push(JSON.parse(await readFile(path.join(root, name), 'utf8'))); } catch {}
  }
  return goals;
}

function compactProjection(projection) {
  return Object.freeze({
    finalVerdict: projection.finalVerdict,
    actionableCount: projection.actionableCount,
    counts: projection.counts,
    repairQueue: projection.repairQueue,
    pickupPendingCount: projection.pickupPendingCount,
    pickupFollowUps: projection.pickupFollowUps,
    readyUnownedGoalIssueNumbers: projection.readyUnownedGoalIssueNumbers,
  });
}

export async function runCompletionGuardian(options = {}) {
  const paths = resolveCompletionGuardianPaths(options);
  // Explicit test-only injection; production always uses the canonical guarded writer.
  const writeRecord = options.testOnly === true && typeof options.writeRecord === 'function'
    ? options.writeRecord : writeAtomicJson;
  const observedAtUtc = options.observedAtUtc || new Date().toISOString();
  const [goals, retainedMissions] = await Promise.all([
    options.goals || readGoals(paths.workspaceRoot),
    options.missions || listMissionRecords({ root: paths.missionRoot }),
  ]);
  const mergeObservation = await reconcileExternalMergeObservation(retainedMissions, {
    root: paths.missionRoot, workspaceRoot: paths.workspaceRoot, env: options.env,
    ...(options.testOnly === true ? { testOnly: true, ...options.observationTestOptions } : {}),
  });
  const missions = retainedMissions.map(mission => mission.missionId === mergeObservation.missionId
    && mergeObservation.state ? mergeObservation.state : mission);
  // One bounded read-only owner observation for the selected external lane.
  // Other workers retain their existing pickup semantics.
  const lane7PickupObservation = missions.some(mission => mission.dispatch?.adapter === 'chatgpt-github'
      && mission.dispatch?.status === 'running')
    ? await observeGitHubLifeboatLane7CurrentPickupV1({
      ...(options.testOnly === true ? {testOnly:true, ...options.lane7PickupTestOptions} : {}),
      root: paths.missionRoot, repoRoot: paths.repoRoot, sharedWorkspaceRoot: paths.workspaceRoot, workerWorkspaceRoot: paths.workspaceRoot, env: options.env,
    }) : null;
  const projection = buildCompletionGuardianProjection({
    lane7PickupObservation,
    goals,
    missions,
    backlog: options.backlog || SELF_HOSTING_CRITICAL_BACKLOG,
    regressedMissionIds: options.regressedMissionIds || [],
    observedAtUtc,
  });
  const compact = compactProjection(projection);
  const proofRef = 'proof/completion-guardian-current.json';
  const relatedIssue = '#1284';

  const proof = {
    ...createSharedWorkspaceProofRecord({
      proofId: 'completion-guardian-current',
      participantId: 'completion-guardian',
      timestampUtc: observedAtUtc,
      correlationId: 'completion-guardian-current',
      relatedIssue,
      status: projection.finalVerdict,
      summary: `Completion Guardian reconciled ${missions.length} missions and ${goals.length} durable goals; ${projection.actionableCount} item(s) require continuation.`,
      refs: [proofRef],
      proofRefs: [proofRef],
    }),
    schema: COMPLETION_GUARDIAN_RUNNER_SCHEMA,
    ...compact,
    mergeObservation: { status: mergeObservation.status, reasonCode: mergeObservation.reasonCode,
      missionId: mergeObservation.missionId },
    duplicateSchedulerCreated: false,
    mergeAuthority: false,
    runtimeMutationAuthority: false,
  };
  const proofWrite = await writeRecord(paths.workspaceRoot, ['proof', 'completion-guardian-current.json'], proof, {
    repoRoot: paths.repoRoot,
    nowMs: Date.parse(observedAtUtc),
  });

  const status = {
    ...createSharedWorkspaceStatusRecord({
      statusId: 'completion-guardian-current',
      participantId: 'completion-guardian',
      timestampUtc: observedAtUtc,
      status: projection.finalVerdict,
      summary: proof.summary,
      proofRefs: [proofRef],
    }),
    schema: COMPLETION_GUARDIAN_RUNNER_SCHEMA,
    ...compact,
    proofRefs: [proofRef],
    running: true,
    nextSweepRequired: true,
    duplicateSchedulerCreated: false,
    mergeAuthority: false,
  };
  let handoffWrite = { ok: true, skipped: true, reason: 'NO_REPAIR_HANDOFF_REQUIRED' };
  if (projection.repairQueue.length > 0) {
    const primary = projection.repairQueue.find((item) => item.missionId === 'critical-1284-1286-completion-controller')
      || projection.repairQueue[0];
    const handoff = {
      ...createSharedWorkspaceHandoffRecord({
        handoffId: 'completion-guardian-repair-current',
        fromParticipantId: 'completion-guardian',
        toParticipantId: 'goal-building-agent',
        timestampUtc: observedAtUtc,
        correlationId: 'completion-guardian-current',
        relatedIssue: primary.issueNumbers[0] ? `#${primary.issueNumbers[0]}` : relatedIssue,
        proofRefs: [proofRef],
        summary: `Resume existing mission ${primary.missionId}; do not create a duplicate mission, branch, PR, or scheduler.`,
        body: JSON.stringify(primary),
      }),
      schema: COMPLETION_GUARDIAN_RUNNER_SCHEMA,
      requestedAction: primary.nextAction,
      existingMissionId: primary.missionId,
      duplicateMissionAllowed: false,
      duplicateBranchOrPrAllowed: false,
      sourceMutationAllowed: false,
      runtimeMutationAuthority: false,
      goalComplete: false,
      mergeAuthority: false,
    };
    handoffWrite = await writeRecord(paths.workspaceRoot, ['handoffs', 'completion-guardian-repair-current.json'], handoff, {
      repoRoot: paths.repoRoot,
      nowMs: Date.parse(observedAtUtc),
    });
  }

  // A Windows-pinned status snapshot must not suppress an already proven repair
  // handoff. Retain the failed publication as red truth rather than bypassing it.
  let statusWrite;
  try {
    statusWrite = await writeRecord(paths.workspaceRoot, ['status', 'completion-guardian-current.json'], status, {
      repoRoot: paths.repoRoot,
      nowMs: Date.parse(observedAtUtc),
    });
  } catch (error) {
    statusWrite = Object.freeze({
      ok: false,
      reason: 'COMPLETION_GUARDIAN_STATUS_PUBLICATION_FAILED',
      errorCode: String(error?.code || 'UNKNOWN').slice(0, 80),
      atomicRenameAttempts: Number.isInteger(error?.atomicRenameAttempts)
        ? error.atomicRenameAttempts : null,
    });
  }

  const ok = proofWrite.ok === true && statusWrite.ok === true && handoffWrite.ok === true;
  return Object.freeze({
    schema: COMPLETION_GUARDIAN_RUNNER_SCHEMA,
    ok,
    finalVerdict: projection.finalVerdict,
    paths,
    projection,
    writes: Object.freeze({ proofWrite, statusWrite, handoffWrite }),
  });
}

export async function main(stdout = process.stdout) {
  const result = await runCompletionGuardian();
  stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result.ok ? 0 : 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  try { process.exitCode = await main(); }
  catch (error) {
    console.error(`COMPLETION_GUARDIAN_BLOCKED: ${error?.message || error}`);
    process.exitCode = 2;
  }
}
