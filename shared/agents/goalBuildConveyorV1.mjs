export const GOAL_BUILD_CONVEYOR_SCHEMA = 'stephanos.goal-build-conveyor.v1';

export const GOAL_BUILD_CONVEYOR_STAGES = Object.freeze([
  Object.freeze({ id: 'GOAL', label: 'Goal' }),
  Object.freeze({ id: 'READY', label: 'Ready' }),
  Object.freeze({ id: 'SELECTED', label: 'Selected' }),
  Object.freeze({ id: 'MISSION', label: 'Mission' }),
  Object.freeze({ id: 'DISPATCHED', label: 'Dispatched' }),
  Object.freeze({ id: 'PICKED_UP', label: 'Picked up' }),
  Object.freeze({ id: 'BUILDING', label: 'Building' }),
  Object.freeze({ id: 'BUILT', label: 'Built' }),
  Object.freeze({ id: 'TESTED', label: 'Tested' }),
  Object.freeze({ id: 'COMPLETED', label: 'Completed' }),
]);

// Only this module's immutable journey projection carries local provenance.
// This is not a native receipt, build authority or substitute for custody.
const locallyProjectedJourneys = new WeakSet();

const GATE_BY_STAGE = Object.freeze({
  READY: 'ELIGIBLE_GOAL',
  SELECTED: 'SELECT',
  MISSION: 'MISSION',
  DISPATCHED: 'CLAIM',
  PICKED_UP: 'WORKER',
  BUILT: 'SOURCE_CHANGED',
  TESTED: 'TESTED',
  COMPLETED: 'TERMINAL_RECEIPT',
});

const READY_OR_BEYOND = new Set([
  'ELIGIBLE', 'READY', 'SELECTABLE', 'QUEUED', 'ACTIVE', 'BUILDING', 'RUNNING',
  'SELECTED', 'CLAIMED', 'SOURCE_CHANGED', 'TESTED', 'VERIFYING',
  'CHECKS_RUNNING', 'REVIEW_REQUIRED', 'REVIEWING',
]);

function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function canonicalIssue(value) {
  const raw = text(value);
  if (!raw) return '';
  const match = raw.match(/^(?:#?(\d+)|goal-(\d+))$/i);
  const issueNumber = match?.[1] || match?.[2] || '';
  return issueNumber ? `#${issueNumber}` : raw.toLowerCase();
}

function lightForGateState(value) {
  const state = text(value, 'UNKNOWN').toUpperCase();
  if (state === 'PASS') return 'GREEN';
  if (state === 'BLOCKED') return 'RED';
  if (state === 'WAITING') return 'AMBER';
  return 'GREY';
}

function stageRecord(id, label, trafficLight = 'GREY', proof = '', reason = '', source = '') {
  return Object.freeze({
    id,
    label,
    trafficLight,
    proven: trafficLight === 'GREEN',
    blocked: trafficLight === 'RED',
    waiting: trafficLight === 'AMBER',
    proof: text(proof),
    reason: text(reason),
    source: text(source),
  });
}

function exactTrackForGoal(goal, autonomyBuildTrack) {
  if (!autonomyBuildTrack || typeof autonomyBuildTrack !== 'object') return null;
  const goalIssue = canonicalIssue(goal?.issue || goal?.goalId);
  const trackIssue = canonicalIssue(autonomyBuildTrack?.issueNumber || autonomyBuildTrack?.issue);
  return goalIssue && trackIssue && goalIssue === trackIssue ? autonomyBuildTrack : null;
}

// Logical trace gates are diagnostic observations, not independent custody proof.
// A repeated identity is ambiguous even when the later state looks successful.
function gateMap(track) {
  const gates = new Map();
  for (const gate of Array.isArray(track?.gates) ? track.gates : []) {
    const id = text(gate?.id).toUpperCase();
    if (!id) continue;
    if (gates.has(id)) {
      gates.set(id, Object.freeze({
        id, state: 'BLOCKED', reason: 'DUPLICATE_AUTONOMY_GATE_ID',
      }));
    } else gates.set(id, gate);
  }
  return gates;
}

function recordFromGate(definition, gate, track) {
  if (!gate) return stageRecord(definition.id, definition.label);
  const state = text(gate.state, 'UNKNOWN').toUpperCase();
  const light = lightForGateState(state);
  return stageRecord(
    definition.id,
    definition.label,
    light,
    light === 'GREEN' ? `${definition.label} handoff proven for this exact goal.` : '',
    gate.reason || (light === 'AMBER' ? `${definition.label} is waiting for downstream proof.` : ''),
    `autonomy-build-track:${text(track?.cycleId || track?.missionId || 'current')}`,
  );
}

function replaceStage(stages, id, replacement) {
  const index = stages.findIndex((stage) => stage.id === id);
  if (index >= 0) stages[index] = replacement;
}

function greenStage(stages, id, proof, source) {
  const definition = GOAL_BUILD_CONVEYOR_STAGES.find((stage) => stage.id === id);
  // A logical label never overrules a contradictory BLOCKED or WAITING
  // canonical autonomy gate. Material downstream evidence is handled separately.
  const observed = stages.find((stage) => stage.id === id);
  if (!definition || observed?.blocked || (observed?.waiting
    && observed.source.startsWith('autonomy-build-track:'))) return;
  replaceStage(stages, id, stageRecord(id, definition.label, 'GREEN', proof, '', source));
}

function amberStage(stages, id, reason, source) {
  const definition = GOAL_BUILD_CONVEYOR_STAGES.find((stage) => stage.id === id);
  if (!definition) return;
  const current = stages.find((stage) => stage.id === id);
  if (current?.trafficLight === 'GREEN' || current?.trafficLight === 'RED') return;
  replaceStage(stages, id, stageRecord(id, definition.label, 'AMBER', '', reason, source));
}

function redStage(stages, id, reason, source) {
  const definition = GOAL_BUILD_CONVEYOR_STAGES.find((stage) => stage.id === id);
  if (!definition) return;
  replaceStage(stages, id, stageRecord(id, definition.label, 'RED', '', reason, source));
}

function firstUnprovenStage(stages) {
  return stages.find((stage) => stage.trafficLight !== 'GREEN') || stages.at(-1);
}

export function projectGoalBuildJourneyV1(goal = {}, autonomyBuildTrack = null) {
  const exactTrack = exactTrackForGoal(goal, autonomyBuildTrack);
  const gates = gateMap(exactTrack);
  const hasConflictingGateEvidence = [...gates.values()].some(
    (gate) => gate?.reason === 'DUPLICATE_AUTONOMY_GATE_ID',
  );
  const stages = GOAL_BUILD_CONVEYOR_STAGES.map((definition) => {
    if (definition.id === 'GOAL') {
      const truth = text(goal?.statusTruth || goal?.sourceTruth, 'UNKNOWN').toUpperCase();
      const light = truth === 'CURRENT' ? 'GREEN' : truth === 'STALE' ? 'AMBER' : 'GREY';
      return stageRecord(
        definition.id,
        definition.label,
        light,
        light === 'GREEN' ? 'Canonical goal record is current.' : '',
        light === 'AMBER' ? 'Goal record is stale and needs refreshing.' : '',
        text(goal?.source, 'goal-record'),
      );
    }
    const gateId = GATE_BY_STAGE[definition.id];
    return gateId ? recordFromGate(definition, gates.get(gateId), exactTrack) : stageRecord(definition.id, definition.label);
  });

  const goalState = text(goal?.state || goal?.status, 'UNKNOWN').toUpperCase();
  if (stages[0].trafficLight === 'GREEN' && READY_OR_BEYOND.has(goalState)) {
    greenStage(stages, 'READY', `Canonical goal state is ${goalState}.`, 'goal-record');
  }
  const buildTruthTruth = text(goal?.buildTruthTruth, 'UNKNOWN').toUpperCase();
  const currentBuildTruth = buildTruthTruth === 'CURRENT';
  if (currentBuildTruth && goal?.selectedForAdmission === true) {
    greenStage(stages, 'SELECTED', 'Current build truth reports this goal selected for admission.', 'stephanos-build-truth');
  }

  const buildState = text(goal?.buildState, 'UNKNOWN').toUpperCase();
  const builder = text(goal?.builder || exactTrack?.providerAdapter, 'UNKNOWN');
  // Physical stages need an uninterrupted same-goal and CURRENT dependency
  // chain. Even a WORKER PASS cannot erase an earlier ELIGIBLE/SELECT/MISSION
  // BLOCKED or WAITING. A downstream logical PASS is not a native witness.
  const requiredPhysicalGates = ['ELIGIBLE_GOAL', 'SELECT', 'MISSION', 'CLAIM', 'WORKER'];
  const logicalWorkerHandoffReported = Boolean(exactTrack
    && stages[0].trafficLight === 'GREEN'
    && currentBuildTruth
    && requiredPhysicalGates.every((id) => text(gates.get(id)?.state).toUpperCase() === 'PASS')
    && !hasConflictingGateEvidence);
  // These gates are a diagnostic trace, not an authenticated native STARTED
  // receipt. Neither a logical PASS nor an arbitrary buildProofRefs array can
  // establish physical pickup. Do not create a caller-selectable trust flag.
  // A future positive path must consume independent exact-goal/head native
  // receipt verification, not this caller-owned autonomy trace.
  const exactWorkerPickupProven = false;
  const pickup = stages.find((stage) => stage.id === 'PICKED_UP');
  const dispatch = stages.find((stage) => stage.id === 'DISPATCHED');
  if (pickup?.trafficLight === 'GREEN' && !exactWorkerPickupProven) {
    const upstreamBlocked = ['READY', 'SELECTED', 'MISSION', 'DISPATCHED']
      .some((id) => stages.find((item) => item.id === id)?.trafficLight === 'RED');
    replaceStage(stages, 'PICKED_UP', stageRecord(
      'PICKED_UP', 'Picked up', upstreamBlocked ? 'RED' : 'AMBER', '',
      upstreamBlocked
        ? 'UPSTREAM_GOAL_HANDOFF_BLOCKED'
        : 'CURRENT_EXACT_GOAL_FULL_HANDOFF_CUSTODY_UNPROVEN',
      'autonomy-build-track',
    ));
  }
  if (currentBuildTruth && buildState === 'BUILDING' && builder !== 'UNKNOWN') {
    if (exactWorkerPickupProven) {
      greenStage(stages, 'BUILDING',
        `Current build truth follows exact-goal CLAIM and WORKER pickup for ${builder}.`,
        'autonomy-build-track+stephanos-build-truth');
    } else {
      amberStage(stages, 'PICKED_UP',
        'Logical BUILDING is current, but physical CLAIM/WORKER pickup is not proven.',
        'stephanos-build-truth');
    }
  } else if (stages.find((stage) => stage.id === 'PICKED_UP')?.trafficLight === 'GREEN') {
    amberStage(stages, 'BUILDING', 'Builder pickup is proven; waiting for current material-build evidence.', 'autonomy-build-track');
  }

  if (stages.find((stage) => stage.id === 'BUILT')?.trafficLight === 'GREEN') {
    greenStage(stages, 'BUILDING', 'Material build completion proves the builder ran for this exact goal.', 'autonomy-build-track');
  }
  if (stages.find((stage) => stage.id === 'TESTED')?.trafficLight === 'GREEN') {
    greenStage(stages, 'BUILT', 'Focused test completion is downstream proof that the build stage completed.', 'autonomy-build-track');
  }
  if (stages.find((stage) => stage.id === 'COMPLETED')?.trafficLight === 'GREEN') {
    greenStage(stages, 'BUILDING', 'Terminal execution proof confirms the builder ran.', 'autonomy-build-track');
    greenStage(stages, 'BUILT', 'Terminal execution proof confirms build completion.', 'autonomy-build-track');
    greenStage(stages, 'TESTED', 'Terminal execution proof follows the canonical tested stage.', 'autonomy-build-track');
  }

  // Later SOURCE_CHANGED, TESTED and TERMINAL_RECEIPT logical gates cannot
  // retroactively prove a blocked, missing or contradictory worker pickup.
  // Keep their observations visible as AMBER, never aggregate false BUILDING.
  const physicalPickupCurrent = exactWorkerPickupProven
    && stages.find((stage) => stage.id === 'DISPATCHED')?.trafficLight === 'GREEN'
    && stages.find((stage) => stage.id === 'PICKED_UP')?.trafficLight === 'GREEN';
  if (!physicalPickupCurrent) {
    for (const id of ['BUILDING', 'BUILT', 'TESTED', 'COMPLETED']) {
      const stage = stages.find((item) => item.id === id);
      if (stage?.trafficLight === 'GREEN') {
        replaceStage(stages, id, stageRecord(
          id, stage.label, 'AMBER', '',
          'DOWNSTREAM_PROOF_NEEDS_CURRENT_EXACT_GOAL_WORKER_CUSTODY',
          'autonomy-build-track',
        ));
      }
    }
  }

  const exactBlocked = stages.find((stage) => stage.trafficLight === 'RED');
  if (!exactBlocked && buildState === 'BLOCKED') {
    const unresolved = firstUnprovenStage(stages);
    redStage(stages, unresolved?.id || 'READY', text(goal?.buildBlocker || goal?.blockers?.[0], 'Build truth reports this goal blocked.'), 'stephanos-build-truth');
  } else if (buildState === 'HELD' || goal?.bucket === 'parked' || goal?.bucket === 'waitingDependency' || goal?.bucket === 'operatorReady') {
    const unresolved = firstUnprovenStage(stages);
    amberStage(stages, unresolved?.id || 'READY', text(goal?.buildBlocker || goal?.blockers?.[0], 'Goal is waiting before the next build handoff.'), 'goal-build-truth');
  } else if (buildState === 'QUEUED') {
    const unresolved = firstUnprovenStage(stages);
    amberStage(stages, unresolved?.id || 'SELECTED', 'Goal is queued for the next proven handoff.', 'stephanos-build-truth');
  }

  const current = stages.find((stage) => stage.trafficLight === 'RED')
    || stages.find((stage) => stage.trafficLight === 'AMBER')
    || firstUnprovenStage(stages)
    || stages.at(-1);
  const provenStageCount = stages.filter((stage) => stage.proven).length;
  const proofRefs = Object.freeze([...(Array.isArray(goal?.buildProofRefs) ? goal.buildProofRefs : [])]);
  const journey = Object.freeze({
    schemaVersion: GOAL_BUILD_CONVEYOR_SCHEMA,
    goal: canonicalIssue(goal?.issue || goal?.goalId),
    title: text(goal?.title, 'Untitled durable goal'),
    missionId: exactTrack ? text(exactTrack?.missionId) : '',
    builder,
    currentStage: current?.id || 'GOAL',
    currentStageLabel: current?.label || 'Goal',
    currentTrafficLight: current?.trafficLight || 'GREY',
    provenStageCount,
    totalStageCount: stages.length,
    progressPercent: Math.round((provenStageCount / stages.length) * 100),
    exactAutonomyTrackBound: Boolean(exactTrack),
    logicalWorkerHandoffReported,
    physicalPickupProven: exactWorkerPickupProven,
    proofRefs,
    stages: Object.freeze(stages),
    truthBoundary: 'Logical autonomy PASS gates are diagnostic. Physical pickup and downstream material progress stay non-green until a separately authenticated exact-goal/current-head native STARTED receipt is integrated. Caller-supplied proof references cannot establish custody.',
  });
  locallyProjectedJourneys.add(journey);
  return journey;
}

export function projectGoalBuildConveyorV1(goals = []) {
  const journeys = (Array.isArray(goals) ? goals : [])
    .map((goal) => goal?.buildJourney)
    .filter((journey) => journey?.schemaVersion === GOAL_BUILD_CONVEYOR_SCHEMA);
  const currentStageCounts = {};
  const local = journey => locallyProjectedJourneys.has(journey);
  journeys.forEach((journey) => {
    const stage = local(journey) ? journey.currentStage : 'UNKNOWN';
    currentStageCounts[stage] = (currentStageCounts[stage] || 0) + 1;
  });
  // A copied/archived or caller-shaped journey is not an independent native
  // receipt. Even our own projection must prove physical pickup before it can
  // contribute to any material count. The current native seam remains unbound.
  const hasCurrentPickup = (journey) => local(journey)
    && journey.physicalPickupProven === true && journey.exactAutonomyTrackBound === true
    && ['GOAL', 'READY', 'SELECTED', 'MISSION', 'DISPATCHED', 'PICKED_UP'].every(
      (id) => journey.stages.find((stage) => stage.id === id)?.proven === true,
    );
  return Object.freeze({
    schemaVersion: GOAL_BUILD_CONVEYOR_SCHEMA,
    visibleGoalCount: journeys.length,
    provenToBuilderCount: journeys.filter(hasCurrentPickup).length,
    buildingCount: journeys.filter((journey) => hasCurrentPickup(journey)
      && journey.stages.find((stage) => stage.id === 'BUILDING')?.proven === true
      && journey.stages.find((stage) => stage.id === 'COMPLETED')?.proven !== true).length,
    completedCount: journeys.filter((journey) => hasCurrentPickup(journey)
      && journey.stages.find((stage) => stage.id === 'COMPLETED')?.proven === true).length,
    blockedCount: journeys.filter((journey) => local(journey) && journey.stages.some((stage) => stage.blocked)).length,
    exactTrackBoundCount: journeys.filter((journey) => local(journey) && journey.exactAutonomyTrackBound).length,
    currentStageCounts: Object.freeze(currentStageCounts),
    truthBoundary: 'This read-only projection of logical autonomy gates never converts PASS into physical STARTED, BUILDING or completed proof. A separate verified exact-goal native receipt is required; no scheduler, controller, worker, queue or authority is created.',
  });
}
