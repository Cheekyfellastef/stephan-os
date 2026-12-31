import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getPostSyncOpenClawAdoptionScope, postSyncOpenClawPathSetSha256, projectPostSyncOpenClawAdoptionProof,
  POST_SYNC_OPENCLAW_ADOPTION_SCHEMA, POST_SYNC_OPENCLAW_PLUGIN_ID, POST_SYNC_OPENCLAW_PACKAGE_PATH,
} from './postSyncPluginSourceAdoptionV1.mjs';
import { buildPostSyncRefreshProjection, classifyPostSyncRefresh, executePostSyncRefreshPlan,
  projectPostSyncRemainingIgnitionObligationsV1, projectIgnitionSettledRefreshEvidenceV1,
  projectThreeAppDesktopStartupAdmissionV1 } from './postSyncRuntimeRefreshCoordinator.mjs';
import { inspectPostSyncRefreshCompletion } from '../../scripts/battle-bridge-github-sync-policy.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40), H = 'c'.repeat(64);
const paths = ['index.js', 'lib/oc2-deterministic-test-build.mjs', 'lib/oc2-gateway-provider.mjs', 'openclaw.plugin.json']
  .map(name => POST_SYNC_OPENCLAW_PACKAGE_PATH + '/' + name);
const scope = getPostSyncOpenClawAdoptionScope(paths);
function proof() {
  const now = Date.now();
  return { schemaVersion: POST_SYNC_OPENCLAW_ADOPTION_SCHEMA, sourceHead: B, sourceTree: 'd'.repeat(40),
    pluginId: POST_SYNC_OPENCLAW_PLUGIN_ID, coveredPathIds: [...scope.coveredPathIds],
    expectedPackageSourceDigest: H, loadedPackageSourceDigest: H, manifestSha256: H,
    gateway: { processId: 11296, startedAtUtc: new Date(now - 3_600_000).toISOString().replace('Z', '0000Z'),
      ownerSidSha256: H, executableSha256: H, entrySha256: H, configSha256: H, version: '2026.11.6' },
    runtime: { operationId: '11111111-1111-4111-8111-111111111111', generationBefore: 2, generationAfter: 3,
      instanceIdBefore: '22222222-2222-4222-8222-222222222222', instanceIdAfter: '33333333-3333-4333-8333-333333333333', selectedEntry: 'index.js' },
    startedAtUtc: new Date(now - 2_000).toISOString(), completedAtUtc: new Date(now - 1_000).toISOString(),
    verifiedAtUtc: new Date(now).toISOString() };
}
const project = input => projectPostSyncOpenClawAdoptionProof(input, B, scope);

test('closed proof binds the complete fixed package path set, source, live incarnation and native transaction', () => {
  const input = proof(), output = project(input);
  assert.ok(output); assert.ok(Object.isFrozen(output.gateway)); assert.ok(Object.isFrozen(output.coveredPathIds));
  assert.equal(projectPostSyncOpenClawAdoptionProof(input, B, { ...scope, requireFresh: true, nowMs: Date.now() })?.sourceHead, B);
  assert.equal(projectPostSyncOpenClawAdoptionProof(input, B, { ...scope, requireFresh: true, nowMs: Date.now() + 20_000 }), null);
  assert.equal(getPostSyncOpenClawAdoptionScope([...paths, 'integrations/openclaw/stephanos-ignite-command/index.mjs']), null);
  assert.equal(getPostSyncOpenClawAdoptionScope([...paths, paths[0]]), null);
  for (const change of [p => { p.loadedPackageSourceDigest = 'e'.repeat(64); }, p => { p.sourceHead = A; },
    p => { p.coveredPathIds.pop(); }, p => { p.coveredPathIds[0] = 'unknown'; }, p => { p.approved = true; },
    p => { p.runtime.instanceIdAfter = p.runtime.instanceIdBefore; }, p => { p.runtime.generationAfter = 2; },
    p => { p.gateway.startedAtUtc = p.gateway.startedAtUtc.slice(0, 23) + 'Z'; }, p => { p.gateway.version = '2026.12.1'; },
    p => { p.gateway.processId = 0; }, p => { p.runtime.selectedEntry = 'other.js'; }]) {
    const p = proof(); change(p); assert.equal(project(p), null);
  }
  assert.equal(projectPostSyncOpenClawAdoptionProof(input, B, { ...scope, pathSetSha256: H }), null);
  assert.equal(project({ ok: true, exactHeadProofOk: true, approved: true, sourceHead: B }), null);
});

test('untrusted proof and coverage data cannot invoke coercions, accessors, iterators or proxy traps', () => {
  let effects = 0;
  const poison = { toString() { effects++; return H; }, [Symbol.toPrimitive]() { effects++; return H; } };
  const proxy = new Proxy({}, { get() { effects++; throw Error('read'); }, getPrototypeOf() { effects++; throw Error('prototype'); }, ownKeys() { effects++; throw Error('keys'); } });
  for (const value of [[H], poison, proxy, null, 42]) {
    for (const place of ['sourceTree', 'expectedPackageSourceDigest', 'manifestSha256']) {
      const p = proof(); p[place] = value; assert.equal(project(p), null);
    }
    for (const place of ['operationId', 'instanceIdBefore', 'instanceIdAfter']) {
      const p = proof(); p.runtime[place] = value; assert.equal(project(p), null);
    }
    const p = proof(); p.coveredPathIds[0] = value; assert.equal(project(p), null);
  }
  const p = proof(); Object.defineProperty(p, 'sourceHead', { get() { effects++; return B; } }); assert.equal(project(p), null);
  assert.equal(project(proxy), null);
  const covered = [...paths]; Object.defineProperty(covered, '0', { get() { effects++; return paths[0]; } });
  assert.equal(postSyncOpenClawPathSetSha256(covered), '');
  assert.equal(postSyncOpenClawPathSetSha256(new Proxy(paths, { get() { effects++; throw Error('array'); } })), '');
  assert.equal(getPostSyncOpenClawAdoptionScope(covered), null);
  assert.equal(effects, 0);
});

async function execute(extra = [], extraAdapters = {}) {
  return executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: [...paths, ...extra],
    adapters: { adoptOpenClawSource: async () => ({ ok: true, blocker: '', sourceHead: B,
      exactHeadProofOk: true, openClawAdoptionProof: proof() }), ...extraAdapters } });
}
function completion(result) {
  return { ...buildPostSyncRefreshProjection(result, { beforeHead: A, afterHead: B }), phase: 'complete',
    schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.status', statusId: 'post-sync-runtime-refresh-current' };
}

test('real coordinator, completion policy and settled witness retain the closed source adoption proof', async () => {
  const result = await execute(); assert.equal(result.ok, true); assert.equal(result.classification, 'REFRESH_COMPLETE');
  const record = completion(result);
  assert.equal(inspectPostSyncRefreshCompletion(record).ok, true);
  assert.deepEqual(projectPostSyncRemainingIgnitionObligationsV1(record, B).remaining, []);
  const witness = { schemaVersion: 'stephanos.ignition-settled-refresh.v1', sourceHead: B,
    ancestry: [{ beforeHead: A, afterHead: B, ancestor: true }, { beforeHead: B, afterHead: A, ancestor: false }],
    syncStatusRecord: { schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.status',
      statusId: 'battle-bridge-github-sync-current', classification: 'SYNC_NO_CHANGE', localHeadBefore: B,
      remoteHeadObserved: B, pendingRefresh: null }, refreshCompletionRecord: record };
  const settled = projectIgnitionSettledRefreshEvidenceV1(witness, B);
  assert.ok(settled); assert.ok(projectIgnitionSettledRefreshEvidenceV1(JSON.parse(JSON.stringify(settled)), B));
  for (const field of ['openClawAdoptionProof', 'openClawPathSetSha256']) {
    const broken = { ...record }; delete broken[field];
    assert.equal(inspectPostSyncRefreshCompletion(broken).ok, false);
    assert.equal(projectIgnitionSettledRefreshEvidenceV1({ ...witness, refreshCompletionRecord: broken }, B), null);
  }
  const invented = buildPostSyncRefreshProjection({ ...result, openClawAdoptionProof: { approved: true } }, { beforeHead: A, afterHead: B });
  assert.equal(invented.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_BLOCKED'); assert.equal(invented.exactHeadProofOk, false);
});

test('unknown OpenClaw scope cannot invoke the adopter and valid adoption preserves independent optional holds', async () => {
  let calls = 0;
  const unknown = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: ['integrations/openclaw/other/index.js'], adapters: { adoptOpenClawSource() { calls++; return { approved: true }; } } });
  assert.equal(calls, 0); assert.equal(unknown.blocker, 'OPENCLAW_REFRESH_APPROVAL_REQUIRED');
  const spatial = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: paths,
    spatialAdoptionRequired: true, adapters: { adoptOpenClawSource: async () => ({ ok: true, blocker: '', sourceHead: B,
      exactHeadProofOk: true, openClawAdoptionProof: proof() }) } });
  assert.equal(spatial.blocker, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN');
  const record = { ...completion(spatial), phase: 'blocked' };
  assert.deepEqual(projectPostSyncRemainingIgnitionObligationsV1(record, B).remaining, ['spatial-resident']);
  assert.equal(projectThreeAppDesktopStartupAdmissionV1(record, B)?.admitted, true);
  assert.equal(inspectPostSyncRefreshCompletion(record).ok, false);
  const native = classifyPostSyncRefresh(['scripts/battle-bridge-github-sync-openclaw-adoption.mjs',
    'scripts/windows/observe-post-sync-openclaw-gateway.ps1']);
  assert.equal(native.openClawPathCount, 0); assert.deepEqual(native.targetIds, ['natural-reload']);
  assert.equal(classifyPostSyncRefresh(['scripts/windows/observe-post-sync-openclaw-gateway-v2.ps1']).openClawPathCount, 1);
});

test('Gateway ownership follows the OC2 policy while its contract facade retains its actual hosts', () => {
  const provider = readFileSync(new URL('../../integrations/openclaw/stephanos-builder-provider/lib/oc2-deterministic-test-build.mjs', import.meta.url), 'utf8');
  assert.match(provider, /battle-bridge-github-sync-policy\.mjs/);
  const policy = readFileSync(new URL('../../scripts/battle-bridge-github-sync-policy.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(policy, /postSyncPluginSourceAdoptionV1\.mjs/);
  const facade = readFileSync(new URL('./postSyncPluginSourceAdoptionV1.mjs', import.meta.url), 'utf8');
  assert.match(facade, /from '\.\.\/\.\.\/scripts\/battle-bridge-github-sync-policy\.mjs'/);
  const policyPath = 'scripts/battle-bridge-github-sync-policy.mjs';
  const facadePath = 'shared/agents/postSyncPluginSourceAdoptionV1.mjs';
  const plan = classifyPostSyncRefresh([policyPath, facadePath]);
  assert.equal(plan.openClawPathCount, 1);
  assert.deepEqual(plan.targetIds, ['stephanos-backend-8787', 'mission-orchestrator-worker', 'github-command-mailbox', 'natural-reload']);
  assert.deepEqual(getPostSyncOpenClawAdoptionScope([policyPath]).coveredPathIds, ['sync-policy']);
  assert.equal(getPostSyncOpenClawAdoptionScope([facadePath]), null);
  const facadePlan = classifyPostSyncRefresh([facadePath]);
  assert.equal(facadePlan.openClawPathCount, 0);
  assert.deepEqual(facadePlan.targetIds, ['stephanos-backend-8787', 'mission-orchestrator-worker', 'github-command-mailbox']);
  for (const input of ['scripts/battle-bridge-github-sync-policy-v2.mjs', 'shared/agents/postSyncPluginSourceAdoptionV2.mjs'])
    assert.equal(getPostSyncOpenClawAdoptionScope([input]), null);
});
