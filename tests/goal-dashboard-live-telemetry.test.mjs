import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../apps/goal-dashboard/index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1] || '';

function runDashboard({ fetchImpl, hostname = 'localhost', protocol = 'http:', port = '', hostedExecutionBridgeUrl = '', conveyorNodes = new Map(), clock = null } = {}) {
  const telemetry = new Map();
  const documentEvents = new Map(), windowEvents = new Map(), timers = new Map(), timerDelays = new Map();
  let nextTimer = 0;
  const grid = {
    textContent: '',
    children: [],
    attrs: {},
    setAttribute(key, value) { this.attrs[key] = value; },
    appendChild(node) { this.children.push(node); },
  };
  const document = {
    visibilityState: 'visible',
    addEventListener(type, callback) { documentEvents.set(type, callback); },
    getElementById(id) { return id === 'goal-grid' ? grid : conveyorNodes.get(id) || null; },
    createElement(tag) {
      return { tag, className: '', attrs: {}, innerHTML: '', setAttribute(key, value) { this.attrs[key] = value; } };
    },
    querySelector(selector) {
      const match = String(selector).match(/data-live-telemetry-field="([^"]+)"/);
      if (!match) return null;
      const key = match[1];
      if (!telemetry.has(key)) telemetry.set(key, { textContent: '', attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } });
      return telemetry.get(key);
    },
  };
  const storage = {
    getItem(key) {
      if (key !== 'stephanos_hosted_execution_bridge_url' || !hostedExecutionBridgeUrl) return null;
      return JSON.stringify(hostedExecutionBridgeUrl);
    },
  };
  const windowObj = {
    location: { hostname, protocol, port },
    fetch: fetchImpl,
    localStorage: storage,
    addEventListener(type, callback) { windowEvents.set(type, callback); },
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, fn); timerDelays.set(id, delay); return id; },
    clearTimeout(id) { timers.delete(id); timerDelays.delete(id); },
  };
  windowObj.parent = windowObj;
  const context = {
    document,
    window: windowObj,
    URL,
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
  };
  if (clock) context.Date = class extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } };
  vm.runInNewContext(script, context);
  return { telemetry, grid, context, documentEvents, windowEvents, timers, timerDelays };
}

test('mission observability distinguishes active, queued, and unwatched mission attention without inventing work', () => {
  const { context } = runDashboard({ fetchImpl: async () => ({ ok: false }) });
  const mission = { issue: '#2670', title: 'Mission: Stephanos Whole-System Capability Closure', blockers: [] };

  const active = context.missionObservability(mission, [], {
    portfolioObservedAt: '2026-10-03T17:30:00.000Z',
    logicalGoalControllers: {
      truth: 'CURRENT',
      controllers: [{
        issueNumber: 2670,
        logicalControllerId: 'goal-2670',
        continuityState: 'ACTIVE',
        hostControllerId: 'controller-autonomous-goal-builder',
        hostControllerTitle: 'Stephanos Autonomous Goal Builder',
      }],
    },
    controllerFleet: { controllers: [] },
  }, false);
  assert.equal(active.systemLooking, true);
  assert.equal(active.attention, 'ACTIVE');
  assert.equal(active.owner, 'Stephanos Autonomous Goal Builder');

  const queued = context.missionObservability(mission, [], {
    logicalGoalControllers: {
      truth: 'CURRENT',
      controllers: [{
        issueNumber: 2670,
        logicalControllerId: 'goal-2670',
        continuityState: 'PARKED',
        selectedForAdmission: true,
        hostControllerTitle: 'Stephanos Autonomous Goal Builder',
      }],
    },
    controllerFleet: { controllers: [] },
  }, false);
  assert.equal(queued.systemLooking, false);
  assert.equal(queued.attention, 'QUEUED');

  const unwatched = context.missionObservability(mission, [], {
    logicalGoalControllers: { truth: 'CURRENT', controllers: [] },
    controllerFleet: { controllers: [] },
  }, false);
  assert.equal(unwatched.systemLooking, false);
  assert.equal(unwatched.attention, 'UNWATCHED');
  assert.match(unwatched.owner, /No mission-specific owner signal/);
});

test('standalone Goal Dashboard static fallback remains honest when backend unavailable', async () => {
  const { telemetry, grid } = runDashboard({ fetchImpl: async () => ({ ok: false }) });
  await Promise.resolve();
  assert.equal(telemetry.get('goal-data-source').textContent, 'Seeded / source-controlled · BACKEND_UNAVAILABLE_STATIC_SEED_ONLY');
  assert.equal(telemetry.get('github-state').textContent, 'Not live in browser');
  assert.match(telemetry.get('telemetry-blocker').textContent, /BACKEND_UNAVAILABLE_STATIC_SEED_ONLY/);
  assert.equal(grid.attrs['data-goal-dashboard-source-state'], 'static-seed');
});

test('standalone Goal Dashboard renders live telemetry from approved endpoint', async () => {
  const calls = [];
  const { telemetry, grid } = runDashboard({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, json: async () => ({
        schemaVersion: 'stephanos.live-goal-projection.v1',
        sourceTruth: 'live',
        nextOperatorAction: 'Continue one active proof lane.',
        currentAgentStates: { github: { state: 'adapter-provided' }, stephanos: { state: 'backend_reachable' } },
        proofTruth: { local: 'unknown' },
        buildConciergeStatus: { roadmap: { phases: [{ version: 'V1', status: 'landed' }, { version: 'V8', status: 'implemented_guarded' }] }, executionEngine: { status: 'blocked_or_manual', watchedGoalCount: 1, classifiedGoalCount: 1, manualDispatchRequiredCount: 1, enrichedCandidates: [{ candidateId: 'bc-goal-live', classification: 'ui_surface_goal', dispatchReadiness: 'MANUAL_DISPATCH_REQUIRED' }] } },
        missions: [{ mission: { missionId: 'mission-live', title: '<script>alert(1)</script>', state: 'RUNNING', currentPhase: 'proof', nextAction: 'Inspect proof.' }, agent: { label: 'Codex' } }],
        queuedCandidates: [{ candidateId: 'bc-goal-live' }],
        activeProofLane: [{ candidateId: 'bc-goal-live' }],
        blockedCandidates: [{ candidateId: 'bc-goal-blocked' }],
        completedCandidates: [{ candidateId: 'bc-goal-done' }],
      }) };
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[0].url, '/api/shared-workspace/dashboard-feed');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[1].url, '/api/goal-projection/live');
  assert.equal(telemetry.get('goal-data-source').textContent, 'LIVE backend telemetry · /api/goal-projection/live');
  assert.equal(telemetry.get('github-state').textContent, 'adapter-provided');
  assert.equal(telemetry.get('automation-state').textContent, 'backend_reachable');
  assert.equal(telemetry.get('active-goal-queue').textContent, 'bc-goal-live');
  assert.equal(telemetry.get('active-proof-lane').textContent, 'bc-goal-live');
  assert.equal(telemetry.get('blocked-goals').textContent, 'bc-goal-blocked');
  assert.equal(telemetry.get('completed-goals').textContent, 'bc-goal-done');
  assert.match(telemetry.get('build-concierge-v1-v8-status').textContent, /V8:implemented_guarded/);
  assert.match(telemetry.get('build-concierge-v9-execution-engine').textContent, /classified 1/);
  assert.match(telemetry.get('build-concierge-v9-enriched-candidates').textContent, /ui_surface_goal/);
  assert.equal(telemetry.get('next-operator-action').textContent, 'Continue one active proof lane.');
  assert.equal(grid.attrs['data-goal-dashboard-source-state'], 'live-backend');
  assert.match(script, /function escapeHtml/);
  assert.match(script, /escapeHtml\(goal\.title\)/);
});


test('standalone Goal Dashboard resolves 4173 to backend 8787 shared workspace feed', async () => {
  const calls = [];
  runDashboard({ hostname: '127.0.0.1', protocol: 'http:', port: '4173', fetchImpl: async (url) => { calls.push(url); return { ok: false, json: async () => ({}) }; } });
  await Promise.resolve();
  assert.equal(calls[0], 'http://127.0.0.1:8787/api/shared-workspace/dashboard-feed');
});


test('standalone Goal Dashboard uses persisted HTTPS execution bridge on hosted surfaces', async () => {
  const calls = [];
  runDashboard({
    hostname: 'cheekyfellastef.github.io',
    protocol: 'https:',
    hostedExecutionBridgeUrl: 'https://battle-bridge.example.ts.net',
    fetchImpl: async (url) => {
      calls.push(url);
      return { ok: false, json: async () => ({}) };
    },
  });
  await Promise.resolve();
  assert.equal(calls[0], 'https://battle-bridge.example.ts.net/api/shared-workspace/dashboard-feed');
});

test('standalone Goal Dashboard rejects HTTP bridge on hosted surfaces to avoid mixed content', async () => {
  const calls = [];
  const { telemetry } = runDashboard({
    hostname: 'cheekyfellastef.github.io',
    protocol: 'https:',
    hostedExecutionBridgeUrl: 'http://100.100.100.100:8787',
    fetchImpl: async (url) => {
      calls.push(url);
      return { ok: true, json: async () => ({}) };
    },
  });
  await Promise.resolve();
  assert.equal(calls.length, 0);
  assert.match(telemetry.get('telemetry-blocker').textContent, /No persisted HTTPS Home Bridge\/Tailscale execution endpoint/);
});

test('standalone Goal Dashboard renders ready Shared Workspace feed before static fallback', async () => {
  const { telemetry, grid } = runDashboard({
    fetchImpl: async (url) => url.includes('shared-workspace') ? { ok: true, json: async () => ({
      schemaVersion: 'stephanos.shared-workspace-dashboard-feed.v1',
      state: 'ready',
      reason: 'WORKSPACE_RECORDS_CURRENT_OR_UNKNOWN_BY_GOAL',
      workspaceRoot: '/tmp/shared-workspace-live',
      exactNextAction: 'Review live proof refs.',
      polling: { pollIntervalMs: 15000 },
      projection: {
        sourceTruth: 'CURRENT',
        finalVerdict: 'LANDING_GOAL_DASHBOARD_CURRENT',
        queueDispatcher: { dispatcherState: 'RUNNING', queueDepth: 1, currentJob: 'job-1', capabilityMode: 'automated_dispatch_supported' },
        battleBridgeSupervisor: { overallState: 'CURRENT', services: [{ serviceId: 'publisher-loop', state: 'CURRENT' }] },
        openClawCapabilityLadder: { canRunNow: ['read-only-proof'], needsApproval: ['windows-action'], blocked: [] },
        operatorAttention: { approvals: [], localProofNeeded: [], blockers: [], exactNextAction: 'Review live proof refs.' },
        goals: [
          { issue: '#1290', title: 'Shared Agent Workspace', statusTruth: 'CURRENT', proofTruth: 'CURRENT', blockers: [], exactNextAction: 'Continue.' },
          { issue: '#1287', title: 'Verification Harness', statusTruth: 'CURRENT', proofTruth: 'STALE', blockers: ['STALE_PROOF_RECORD'], exactNextAction: 'Refresh proof.' },
          { issue: '#1291', title: 'Battle Bridge Supervisor', statusTruth: 'CURRENT', proofTruth: 'UNKNOWN', blockers: ['UNKNOWN_PROOF_RECORD'], exactNextAction: 'Publish proof.' },
        ],
      },
    }) } : { ok: false, json: async () => ({}) },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(telemetry.get('source-badge').textContent, 'READY');
  assert.equal(telemetry.get('source-badge').attrs['data-truth'], 'CURRENT');
  assert.match(telemetry.get('goal-data-source').textContent, /READY Shared Agent Workspace feed/);
  assert.equal(telemetry.get('proof-state').textContent, 'CURRENT 1 · STALE 1 · UNKNOWN 1');
  assert.equal(grid.attrs['data-goal-dashboard-source-state'], 'live-shared-workspace');
  assert.equal(grid.attrs['data-goal-dashboard-feed-state'], 'ready');
});

test('standalone Goal Dashboard renders stale Shared Workspace evidence without downgrading to static fallback', async () => {
  const calls = [];
  const { telemetry, grid } = runDashboard({
    fetchImpl: async (url) => {
      calls.push(url);
      return { ok: true, json: async () => ({
        schemaVersion: 'stephanos.shared-workspace-dashboard-feed.v1',
        state: 'stale',
        reason: 'STALE_WORKSPACE_RECORDS',
        workspaceRoot: '/tmp/shared-workspace-live',
        exactNextAction: 'Refresh stale records.',
        projection: {
          portfolioSource: 'BASE_PROJECTION_FALLBACK',
          goals: [{ issue: '#1291', title: 'Battle Bridge Supervisor', statusTruth: 'STALE', proofTruth: 'STALE', blockers: ['STALE_STATUS_RECORD'], exactNextAction: 'Refresh proof.' }],
          operatorAttention: { blockers: ['STALE_STATUS_RECORD'], exactNextAction: 'Refresh stale records.' },
        },
      }) };
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 2, 'the feed read and independent cheap backend health probe are both expected');
  assert.match(calls[1], /\/api\/health$/);
  assert.match(calls[0], /\/api\/shared-workspace\/dashboard-feed$/);
  assert.equal(telemetry.get('source-badge').textContent, 'STALE');
  assert.equal(telemetry.get('source-badge').attrs['data-truth'], 'STALE');
  assert.match(telemetry.get('goal-data-source').textContent, /STALE Shared Agent Workspace feed/);
  assert.equal(telemetry.get('telemetry-blocker').textContent, 'STALE_WORKSPACE_RECORDS');
  assert.equal(telemetry.get('next-operator-action').textContent, 'Refresh stale records.');
  assert.equal(grid.attrs['data-goal-dashboard-source-state'], 'live-shared-workspace');
  assert.equal(grid.attrs['data-goal-dashboard-feed-state'], 'stale');
});

test('standalone Goal Dashboard rejects stale feed labels when the canonical projection is missing', async () => {
  const calls = [];
  const { telemetry, grid } = runDashboard({
    fetchImpl: async (url) => {
      calls.push(url);
      if (calls.length === 1) {
        return { ok: true, json: async () => ({
          schemaVersion: 'stephanos.shared-workspace-dashboard-feed.v1',
          state: 'stale',
          reason: 'STALE_WORKSPACE_RECORDS',
        }) };
      }
      return { ok: false, json: async () => ({}) };
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 2);
  assert.equal(telemetry.get('source-badge').textContent, 'STATIC_FALLBACK');
  assert.equal(telemetry.get('source-badge').attrs['data-truth'], 'UNKNOWN');
  assert.equal(grid.attrs['data-goal-dashboard-source-state'], 'static-seed');
  assert.equal(grid.attrs['data-goal-dashboard-feed-state'], undefined);
});

test('standalone Goal Dashboard does not claim live proof without backend data and gates non-local fetches', async () => {
  const calls = [];
  const { telemetry, grid } = runDashboard({ hostname: 'example.com', fetchImpl: async () => { calls.push('called'); return { ok: true }; } });
  await Promise.resolve();
  assert.equal(calls.length, 0);
  assert.equal(telemetry.get('github-state').textContent, 'Not live in browser');
  assert.match(telemetry.get('telemetry-blocker').textContent, /No live GitHub proof, local proof, browser proof/);
  assert.equal(grid.attrs['data-goal-dashboard-source-state'], 'static-seed');
});


test('Goal Dashboard exposes the live autonomous build trace and diagnosis surface', () => {
  assert.match(html, /id="autonomy-build-trace"/);
  assert.match(html, /id="autonomy-build-diagnosis"/);
  assert.match(script, /function renderAutonomyBuildTrack/);
  assert.match(script, /data-autonomy-gate/);
  assert.match(script, /payload\.autonomyBuildTrack\|\|projection\.autonomyBuildTrack/);
  assert.match(script, /track\?\.diagnosis/);
  assert.match(script, /track\?\.exactNextAction/);
});



test('Goal Dashboard exposes live per-goal logical controller lanes and counts', () => {
  assert.match(html, /id="logical-goal-lane-grid"/);
  assert.match(html, /id="logical-goal-lane-summary"/);
  assert.match(script, /function renderLogicalGoalLanes\(lanes\)/);
  assert.match(script, /data-logical-controller-id/);
  assert.match(script, /activeMaterialLaneCount/);
  assert.match(script, /selectedForAdmissionCount/);
  assert.match(script, /projection\?\.logicalGoalControllers/);
});

test('Goal Dashboard exposes proof-backed five-controller fleet telemetry', () => {
  assert.match(html, /id="controller-fleet-grid"/);
  assert.match(html, /id="controller-fleet-summary"/);
  assert.match(script, /function renderControllerFleet\(fleet\)/);
  assert.match(script, /data-controller-id/);
  assert.match(script, /materialActionsSucceeded/);
  assert.match(script, /projection\?\.controllerFleet/);
});

test('dashboard pauses polling while hidden and refreshes on return and page restore', async () => {
  let reads = 0;
  const { context, documentEvents, windowEvents, timers } = runDashboard({
    fetchImpl: async url => {
      if (String(url).endsWith('/api/shared-workspace/dashboard-feed')) reads++;
      return { ok: false };
    },
  });
  const settled = () => new Promise(resolve => setImmediate(resolve));
  const refreshTimers = () => [...timers.values()].filter(fn => fn.name === 'refresh').length;
  await settled();
  assert.equal(reads, 1);
  assert.equal(refreshTimers(), 1);
  context.document.visibilityState = 'hidden';
  documentEvents.get('visibilitychange')();
  assert.equal(refreshTimers(), 0);
  assert.equal(reads, 1);
  context.document.visibilityState = 'visible';
  documentEvents.get('visibilitychange')();
  documentEvents.get('visibilitychange')();
  await settled();
  assert.equal(reads, 2);
  assert.equal(refreshTimers(), 1);
  windowEvents.get('pagehide')();
  assert.equal(refreshTimers(), 0);
  windowEvents.get('pageshow')();
  await settled();
  assert.equal(reads, 3);
  assert.equal(refreshTimers(), 1);
});

test('conveyor age timer pauses hidden, recomputes retained expiry before feed and resumes once', async () => {
  let writes=0;
  const status={attrs:{},setAttribute(k,v){this.attrs[k]=v;writes++;},set innerHTML(v){writes++;}};
  const flow={set innerHTML(v){writes++;}};
  const clock={now:Date.parse('2026-12-25T15:00:00Z')};
  const reads=[];
  const {context,documentEvents,windowEvents,timers,timerDelays}=runDashboard({
    clock,conveyorNodes:new Map([['cv-flow',flow],['cv-status',status]]),
    fetchImpl:async url=>{if(String(url).endsWith('/api/shared-workspace/dashboard-feed'))reads.push(status.attrs['data-cv-light']);return {ok:false};}
  });
  const settled=()=>new Promise(resolve=>setImmediate(resolve));
  const timerIds=name=>[...timers].filter(([,fn])=>fn.name===name).map(([id])=>id);
  await settled();
  context.renderConveyorOverview({goalBuildConveyorOverview:{
    schemaVersion:'stephanos.goal-build-conveyor-overview.v1',buildLive:true,buildState:'BUILDING',
    buildObservedAtUtc:new Date(clock.now).toISOString(),buildExpiresAtUtc:new Date(clock.now+1000).toISOString()
  }});
  assert.equal(status.attrs['data-cv-light'],'GREEN');
  assert.deepEqual(timerIds('refreshConveyorAge').map(id=>timerDelays.get(id)),[5000]);
  assert.deepEqual(timerIds('refresh').map(id=>timerDelays.get(id)),[15000]);

  context.document.visibilityState='hidden';documentEvents.get('visibilitychange')();
  assert.deepEqual(timerIds('refreshConveyorAge'),[]);assert.deepEqual(timerIds('refresh'),[]);
  const hiddenWrites=writes;clock.now+=6000;assert.equal(writes,hiddenWrites);

  context.document.visibilityState='visible';documentEvents.get('visibilitychange')();
  // Existing asynchronous feed has started, but expiry was rendered first.
  assert.equal(reads.at(-1),'AMBER');
  assert.equal(status.attrs['data-cv-light'],'AMBER');
  const visibleWrites=writes;documentEvents.get('visibilitychange')();
  assert.equal(writes,visibleWrites);
  assert.equal(timerIds('refreshConveyorAge').length,1);
  await settled();
  assert.equal(timerIds('refresh').length,1);
  const [ageId]=timerIds('refreshConveyorAge'),age=timers.get(ageId);
  timers.delete(ageId);timerDelays.delete(ageId);age();
  assert.deepEqual(timerIds('refreshConveyorAge').map(id=>timerDelays.get(id)),[5000]);

  windowEvents.get('pagehide')();assert.equal(timerIds('refreshConveyorAge').length,0);
  context.document.visibilityState='hidden';windowEvents.get('pageshow')();
  assert.equal(timerIds('refreshConveyorAge').length,0);
  context.document.visibilityState='visible';documentEvents.get('visibilitychange')();
  assert.equal(timerIds('refreshConveyorAge').length,1);
  await settled();
  assert.equal(timerIds('refresh').length,1);
});
