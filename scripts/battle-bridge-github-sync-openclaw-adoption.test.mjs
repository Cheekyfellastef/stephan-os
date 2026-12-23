import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { adoptPostSyncOpenClawSource, createFixedOpenClawAdoptionAdapter } from './battle-bridge-github-sync-openclaw-adoption.mjs';
import { runBattleBridgePostSyncRefresh } from './battle-bridge-post-sync-refresh.mjs';
import { validateSharedWorkspaceRecord } from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import { inspectPostSyncRefreshCompletion } from './battle-bridge-github-sync-policy.mjs';
import { POST_SYNC_OPENCLAW_PACKAGE_PATH, POST_SYNC_OPENCLAW_PLUGIN_ID } from '../shared/agents/postSyncPluginSourceAdoptionV1.mjs';
import { projectPostSyncRemainingIgnitionObligationsV1 } from '../shared/agents/postSyncRuntimeRefreshCoordinator.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40), H = 'c'.repeat(64), id = POST_SYNC_OPENCLAW_PLUGIN_ID;
const changedPaths = ['index.js', 'lib/oc2-deterministic-test-build.mjs', 'lib/oc2-gateway-provider.mjs', 'openclaw.plugin.json']
  .map(name => POST_SYNC_OPENCLAW_PACKAGE_PATH + '/' + name);
const beforeId = '22222222-2222-4222-8222-222222222222', afterId = '33333333-3333-4333-8333-333333333333';

async function fixture(t, { ownLock = true } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'openclaw-native-adoption-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: path.join(root, 'repo'), workspaceRoot: path.join(root, 'workspace') };
  await mkdir(paths.repoRoot); await mkdir(path.join(paths.workspaceRoot, 'locks'), { recursive: true });
  const lock = path.join(paths.workspaceRoot, 'locks', 'post-sync-runtime-refresh.lock');
  if (ownLock) await writeFile(lock, JSON.stringify({ pid: process.pid, acquiredAtUtc: new Date().toISOString() }));
  const state = { reloaded: false, reloadCalls: 0, sourceCalls: 0, gatewayCalls: 0, inspectCalls: 0, activeWork: false };
  const source = { ok: true, sourceHead: B, sourceTree: 'd'.repeat(40), packageSourceDigest: H, manifestSha256: H, hostVersion: '2026.11.6' };
  const gateway = { processId: 11296, startedAtUtc: new Date(Date.now() - 3_600_000).toISOString().replace('Z', '0000Z'),
    ownerSidSha256: H, executableSha256: H, entrySha256: H, configSha256: H, version: '2026.11.6' };
  const adapter = {
    async observeSource() { state.sourceCalls++; return { ...source }; },
    async observeGateway() { state.gatewayCalls++; return { ok: true, gateway: { ...gateway } }; },
    async inspectPlugin() { state.inspectCalls++; return { plugin: { id }, runtimeRetention: {
      pluginId: id, instanceId: state.reloaded ? afterId : beforeId, generation: state.reloaded ? 3 : 2,
      acceptingCalls: true, replacementPending: false, disposing: false,
      references: state.activeWork ? [{ kind: 'call', owner: 'unknown' }] : [], total: state.activeWork ? 1 : 0, omitted: 0,
    } }; },
    async reloadPlugin(expected, binding) {
      state.reloadCalls++; assert.equal(expected, H); assert.equal(binding.sourceHead, B);
      const stored = JSON.parse(await readFile(path.join(paths.workspaceRoot, 'status', 'post-sync-openclaw-adoption-current.json'), 'utf8'));
      assert.equal(stored.adoptionAttempt.phase, 'dispatching'); assert.equal(stored.adoptionAttempt.attemptId, binding.attemptId);
      assert.equal(stored.adoptionAttempt.ownerPid, process.pid); assert.equal(validateSharedWorkspaceRecord(stored).valid, true);
      state.reloaded = true;
      return { ok: true, restartRequired: false, pluginIds: [id], runtime: { operationId: '11111111-1111-4111-8111-111111111111',
        generation: 3, pluginIds: [id], sourceDigests: { [id]: H }, selectedEntries: { [id]: path.join(paths.repoRoot, POST_SYNC_OPENCLAW_PACKAGE_PATH, 'index.js') } } };
    },
  };
  const invoke = options => adoptPostSyncOpenClawSource({ afterHead: B, changedPaths, paths, expectedPaths: paths, adapter, ...options });
  return { paths, lock, state, source, gateway, adapter, invoke };
}

test('actual guarded workspace writer stores attempt and completed proof before read-only same-instance reuse', async t => {
  const f = await fixture(t);
  const first = await f.invoke(); assert.equal(first.ok, true, first.blocker); assert.equal(f.state.reloadCalls, 1);
  const filename = path.join(f.paths.workspaceRoot, 'status', 'post-sync-openclaw-adoption-current.json');
  const stored = JSON.parse(await readFile(filename, 'utf8'));
  assert.equal(validateSharedWorkspaceRecord(stored).valid, true); assert.equal(stored.adoptionAttempt.phase, 'complete');
  assert.equal(Object.hasOwn(stored.adoptionAttempt.proof.gateway, 'sessionId'), false);
  f.state.activeWork = true;
  const reused = await f.invoke(); assert.equal(reused.ok, true, reused.blocker); assert.equal(f.state.reloadCalls, 1);
  assert.equal(reused.openClawAdoptionProof.runtime.operationId, first.openClawAdoptionProof.runtime.operationId);
  assert.equal(reused.openClawAdoptionProof.completedAtUtc, first.openClawAdoptionProof.completedAtUtc);
  const wider = await f.invoke({ changedPaths: [...changedPaths, POST_SYNC_OPENCLAW_PACKAGE_PATH + '/package.json'] });
  assert.equal(wider.ok, true); assert.equal(wider.openClawAdoptionProof.coveredPathIds.length, 5); assert.equal(f.state.reloadCalls, 1);
});

test('no source, identity, idle admission, ownership or durable write means no native reload', async t => {
  for (const problem of ['source', 'gateway', 'active', 'replacement', 'identity', 'owner', 'write', 'scope']) {
    const f = await fixture(t);
    let overrides = {};
    if (problem === 'source') f.source.sourceHead = A;
    if (problem === 'gateway') f.gateway.startedAtUtc = 'invalid';
    if (problem === 'active') f.state.activeWork = true;
    if (problem === 'replacement') f.adapter.inspectPlugin = async () => ({ plugin: { id }, runtimeRetention: { replacementPending: true } });
    if (problem === 'identity') { const read = f.adapter.inspectPlugin; f.adapter.inspectPlugin = async () => { const p = await read(); p.runtimeRetention.instanceId = '-'.repeat(36); return p; }; }
    if (problem === 'owner') await writeFile(f.lock, JSON.stringify({ pid: process.pid + 1, acquiredAtUtc: new Date().toISOString() }));
    if (problem === 'write') overrides.writeJournal = async () => ({ ok: false });
    if (problem === 'scope') overrides.changedPaths = ['integrations/openclaw/other/index.js'];
    assert.equal((await f.invoke(overrides)).ok, false, problem); assert.equal(f.state.reloadCalls, 0, problem);
  }
});

test('lost ACK, mismatching receipt or moved source leaves an unreplayed durable outcome hold', async t => {
  for (const problem of ['lost', 'digest', 'restart', 'extra-plugin', 'same-instance', 'source-moved', 'gateway-moved', 'warning']) {
    const f = await fixture(t), reload = f.adapter.reloadPlugin;
    f.adapter.reloadPlugin = async (...args) => {
      const p = await reload(...args);
      if (problem === 'lost') throw Error('transport lost after commit');
      if (problem === 'digest') p.runtime.sourceDigests[id] = 'e'.repeat(64);
      if (problem === 'restart') p.restartRequired = true;
      if (problem === 'extra-plugin') p.runtime.pluginIds.push('other');
      if (problem === 'same-instance') f.state.reloaded = false;
      if (problem === 'source-moved') f.source.sourceHead = A;
      if (problem === 'gateway-moved') f.gateway.startedAtUtc = f.gateway.startedAtUtc.replace(/0000Z$/, '0001Z');
      if (problem === 'warning') p.warnings = ['cleanup did not settle'];
      return p;
    };
    assert.equal((await f.invoke()).ok, false, problem);
    assert.equal((await f.invoke()).blocker, 'OPENCLAW_ADOPTION_OUTCOME_UNCERTAIN', problem);
    assert.equal((await f.invoke({ afterHead: 'f'.repeat(40) })).blocker, 'OPENCLAW_ADOPTION_OUTCOME_UNCERTAIN', problem);
    assert.equal(f.state.reloadCalls, 1, problem);
  }
});

test('the existing post-sync owner excludes simultaneous calls without a second controller', async t => {
  const f = await fixture(t);
  let release; const gate = new Promise(resolve => { release = resolve; });
  const original = f.adapter.observeSource; let entered; const ready = new Promise(resolve => { entered = resolve; });
  f.adapter.observeSource = async () => { entered(); await gate; return original(); };
  const running = f.invoke(); await ready;
  assert.equal((await f.invoke()).blocker, 'OPENCLAW_POST_SYNC_OWNER_UNPROVEN');
  release(); assert.equal((await running).ok, true); assert.equal(f.state.reloadCalls, 1);
});

test('actual refresh runtime publishes a completion accepted by the durable policy and reuses it', async t => {
  const f = await fixture(t, { ownLock: false });
  const adapter = {
    inspectHeads: () => ({ ok: true, sourceHead: B }), isAncestor: (before, after) => ({ ok: true, ancestor: before <= after }),
    changedPaths: () => ({ ok: true, paths: changedPaths }),
    adoptOpenClawSource: ({ afterHead, plan, paths }) => adoptPostSyncOpenClawSource({ afterHead,
      changedPaths: plan.internal.openClawPaths, paths, expectedPaths: paths, adapter: f.adapter }),
    reconcileControlPlane: () => ({ ok: true }),
  };
  // First prove the exact native-only completion through the actual producer,
  // checkpoint/publication path and guarded record validator.
  const first = await runBattleBridgePostSyncRefresh({ beforeHead: A, afterHead: B, paths: f.paths, expectedPaths: f.paths, adapter });
  assert.equal(first.ok, true, first.blocker); assert.equal(f.state.reloadCalls, 1);
  const record = JSON.parse(await readFile(path.join(f.paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json'), 'utf8'));
  assert.equal(validateSharedWorkspaceRecord(record).valid, true); assert.equal(inspectPostSyncRefreshCompletion(record).ok, true);
  assert.equal(record.openClawAdoptionProof.runtime.generationAfter, 3);
  const replay = await runBattleBridgePostSyncRefresh({ beforeHead: A, afterHead: B, paths: f.paths, expectedPaths: f.paths, adapter });
  assert.equal(replay.ok, true, replay.blocker); assert.equal(f.state.reloadCalls, 1);
});

test('actual Spatial hold retries re-observe the same native adoption without reloading or clearing optional debt', async t => {
  const f = await fixture(t, { ownLock: false });
  const adapter = {
    inspectHeads: () => ({ ok: true, sourceHead: B }), isAncestor: (before, after) => ({ ok: true, ancestor: before <= after }),
    changedPaths: () => ({ ok: true, paths: [...changedPaths, 'scripts/spatial-window-host.mjs'] }),
    adoptOpenClawSource: ({ afterHead, plan, paths }) => adoptPostSyncOpenClawSource({ afterHead,
      changedPaths: plan.internal.openClawPaths, paths, expectedPaths: paths, adapter: f.adapter }),
  };
  let observationsAfterFirst;
  for (let i = 0; i < 2; i++) {
    const result = await runBattleBridgePostSyncRefresh({ beforeHead: A, afterHead: B, paths: f.paths, expectedPaths: f.paths, adapter });
    assert.equal(result.ok, false); assert.equal(result.blocker, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN');
    const record = JSON.parse(await readFile(path.join(f.paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json'), 'utf8'));
    assert.equal(validateSharedWorkspaceRecord(record).valid, true);
    assert.deepEqual(projectPostSyncRemainingIgnitionObligationsV1(record, B).remaining, ['spatial-resident']);
    assert.equal(f.state.reloadCalls, 1);
    if (i === 0) observationsAfterFirst = { source: f.state.sourceCalls, gateway: f.state.gatewayCalls };
    else { assert.ok(f.state.sourceCalls > observationsAfterFirst.source); assert.ok(f.state.gatewayCalls > observationsAfterFirst.gateway); }
    f.state.activeWork = true;
  }
});

test('a malformed complete journal cannot erase uncertain provenance on a different source head', async t => {
  const f = await fixture(t);
  const result = await f.invoke({ readJournal: async () => ({ schemaVersion: 'stephanos.post-sync-openclaw-adoption-attempt.v1',
    phase: 'complete', sourceHead: A, proof: { approved: true } }) });
  assert.equal(result.blocker, 'OPENCLAW_ADOPTION_JOURNAL_UNPROVEN'); assert.equal(f.state.reloadCalls, 0);
});

test('fixed children are bounded, hidden and shell-free; uncertain stdout and redirected environments are refused', async () => {
  const calls = [], env = { USERPROFILE: '/fixture/operator', APPDATA: '/fixture/appdata' };
  const adapter = createFixedOpenClawAdoptionAdapter({ platform: 'win32', env,
    spawnSyncFn(command, args, options) { calls.push({ command, args, options }); return { status: 0, stdout: '{"ok":true}' }; } });
  await adapter.observeSource(B); await adapter.observeGateway(); await adapter.inspectPlugin();
  await adapter.reloadPlugin(H, { sourceHead: B, attemptId: '11111111-1111-4111-8111-111111111111' });
  assert.equal(calls.length, 4);
  for (const { args, options } of calls) {
    assert.equal(options.shell, false); assert.equal(options.windowsHide, true); assert.ok(options.timeout <= 60_000);
    assert.equal(args.includes('--wait'), false); assert.equal(args.includes('--force'), false); assert.equal(args.includes('--acknowledge-capabilities'), false);
    assert.equal(args.includes('gateway'), false, 'generic gateway.call must not replace the inspected local lifecycle client');
  }
  assert.deepEqual(calls[3].args.slice(-4), ['--reload-runtime', B, H, '11111111-1111-4111-8111-111111111111']);
  let invoked = false;
  const redirected = createFixedOpenClawAdoptionAdapter({ platform: 'win32', env: { ...env, OPENCLAW_GATEWAY_URL: 'https://elsewhere.invalid' },
    spawnSyncFn() { invoked = true; } });
  assert.equal(await redirected.inspectPlugin(), null); assert.equal(invoked, false);
  const uncertain = createFixedOpenClawAdoptionAdapter({ platform: 'win32', env,
    spawnSyncFn: () => ({ status: null, error: { code: 'ETIMEDOUT' }, stdout: '{"ok":true}' }) });
  assert.equal(await uncertain.reloadPlugin(H, { sourceHead: B, attemptId: '11111111-1111-4111-8111-111111111111' }), null);
});
