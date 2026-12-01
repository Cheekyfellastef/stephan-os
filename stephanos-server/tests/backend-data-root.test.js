import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { backendStoreCapsuleContext, runBackendStoreTestCapsule,
  removeCapsuleData } from './helpers/backend-store-capsule.mjs';

const capsule = backendStoreCapsuleContext(import.meta.url);
if (!capsule) {
  test('actual backend stores and context remain canonical across three working directories', t => {
    runBackendStoreTestCapsule(import.meta.url, t, { cwds: ['repo', 'server', 'unrelated'] });
  });
} else {
  const { assistantContextService } = await import('../services/assistantContextService.js');
  const { getSubsystemRegistry } = await import('../services/subsystemRegistry.js');
  const { activityLogStore } = await import('../services/activityLogStore.js');
  const { graphStore } = await import('../services/graphStore.js');
  const { proposalStore } = await import('../services/proposalStore.js');
  const { roadmapStore } = await import('../services/roadmapStore.js');
  const { simulationHistoryStore } = await import('../services/simulationHistoryStore.js');
  const { listPresets, savePreset, loadPreset, deletePreset } = await import('../services/simulationPresets.js');
  const { memoryService } = await import('../services/memoryService.js');
  const storage = await import('../services/storageUtils.js');
  const stamp = '2026-01-01T00:00:00.000Z';
  const fixtures = {
    'activity/events.json': { events: [1, 2, 3].map(n => ({
      id: 'fixture-event-' + n, timestamp: stamp, type: 'fixture', summary: 'Fixture ' + n,
    })) },
    'knowledge-graph/nodes.json': { nodes: [{ id: 'fixture-node', label: 'Fixture', type: 'project' }] },
    'knowledge-graph/edges.json': { edges: [] },
    'proposals/proposals.json': { proposals: [{ id: 'fixture-proposal', status: 'pending', updated_at: stamp }] },
    'roadmap/roadmap.json': { items: [{ id: 'fixture-roadmap', status: 'open', updated_at: stamp }] },
    'simulations/history.json': { runs: [{ run_id: 'fixture-run', timestamp: stamp }] },
    'simulations/presets.json': { presets: [{ name: 'fixture-preset', simulationId: 'trajectory-demo', input: { startValue: 1 } }] },
    'memory.json': { items: [] },
  };
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  function snapshot() {
    return Object.fromEntries(Object.keys(fixtures).map(relative =>
      [relative, digest(fs.readFileSync(path.join(capsule.dataRoot, relative)))]));
  }
  function seed() {
    removeCapsuleData(capsule);
    for (const [relative, data] of Object.entries(fixtures)) {
      const target = path.join(capsule.dataRoot, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(data, null, 2) + '\n');
    }
    memoryService.loaded = false;
    memoryService.memory = [];
  }

  test('capsule cannot read source checkout or modify protected data/source', () => {
    assert.equal(process.permission.has('fs.read', capsule.sourceRoot), false);
    assert.equal(process.permission.has('fs.write', path.join(capsule.root, 'repo', 'data')), false);
    assert.equal(process.permission.has('net'), false);
    assert.equal(process.permission.has('child'), false);
    assert.equal(process.permission.has('worker'), false);
    assert.equal(process.permission.has('addons'), false);
    assert.throws(() => fs.readFileSync(path.join(capsule.sourceRoot, 'package.json')), { code: 'ERR_ACCESS_DENIED' });
    assert.throws(() => fs.writeFileSync(path.join(capsule.root, 'protected-user-data.json'), 'overwrite'),
      { code: 'ERR_ACCESS_DENIED' });
    assert.throws(() => fs.writeFileSync(new URL('../services/storageUtils.js', import.meta.url), 'overwrite'),
      { code: 'ERR_ACCESS_DENIED' });
    assert.throws(() => removeCapsuleData(capsule, '../../outside'));
  });

  test('default runtime data root is module-relative and immutable', () => {
    assert.equal(storage.BACKEND_RUNTIME_DATA_ROOT, capsule.dataRoot);
    assert.equal(Object.getOwnPropertyDescriptor(storage, 'BACKEND_RUNTIME_DATA_ROOT').set, undefined);
    assert.throws(() => { storage.BACKEND_RUNTIME_DATA_ROOT = process.cwd(); }, TypeError);
  });

  test('a non-file module context refuses a working-directory fallback', async () => {
    const actualSource = fs.readFileSync(new URL('../services/storageUtils.js', import.meta.url));
    await assert.rejects(import('data:text/javascript;base64,' + actualSource.toString('base64')),
      { code: 'ERR_INVALID_URL' });
  });

  test('real status and default context read the same nonempty data without rewriting it', t => {
    seed();
    const before = snapshot();
    const registry = getSubsystemRegistry();
    const bundle = assistantContextService.buildContextBundle();
    assert.equal(registry.find(row => row.id === 'activity_log').health.event_count, 3);
    assert.equal(bundle.recent_activity.length, 3);
    assert.deepEqual(bundle.recent_activity.map(event => event.id).sort(),
      ['fixture-event-1', 'fixture-event-2', 'fixture-event-3']);
    assert.equal(bundle.graph_summary.totals.nodes, 1);
    assert.equal(bundle.pending_proposals[0].id, 'fixture-proposal');
    assert.equal(bundle.recent_simulation_runs[0].run_id, 'fixture-run');
    assert.equal(bundle.roadmap_summary.total, 1);
    assert.deepEqual(snapshot(), before);
    t.diagnostic('canonical-data-read-proof ' + JSON.stringify({ datasetSha256: digest(JSON.stringify(before)) }));
  });

  test('all fixed store readers and presets share existing canonical fixture files', () => {
    seed();
    const before = snapshot();
    assert.equal(activityLogStore.readEvents().length, 3);
    assert.equal(graphStore.readNodes()[0].id, 'fixture-node');
    assert.equal(graphStore.readEdges().length, 0);
    assert.equal(proposalStore.readProposals()[0].id, 'fixture-proposal');
    assert.equal(roadmapStore.readItems()[0].id, 'fixture-roadmap');
    assert.equal(simulationHistoryStore.readRuns()[0].run_id, 'fixture-run');
    assert.equal(listPresets()[0].name, 'fixture-preset');
    assert.deepEqual(snapshot(), before);
  });

  test('real status and context counts preserve empty, single and larger existing datasets', () => {
    for (const count of [0, 1, 95]) {
      seed();
      fs.writeFileSync(path.join(capsule.dataRoot, 'activity/events.json'), JSON.stringify({
        events: Array.from({ length: count }, (_, n) => ({ id: 'count-fixture-' + n,
          type: 'fixture', timestamp: stamp })),
      }));
      const before = snapshot();
      assert.equal(getSubsystemRegistry().find(row => row.id === 'activity_log').health.event_count, count);
      assert.equal(assistantContextService.buildContextBundle().recent_activity.length, Math.min(count, 5));
      assert.deepEqual(snapshot(), before);
    }
  });

  test('all fixed writers and preset lifecycle stay inside the same temporary canonical root', () => {
    seed();
    activityLogStore.writeEvents([{ id: 'written-event', timestamp: stamp }]);
    graphStore.writeNodes([{ id: 'written-node' }]);
    graphStore.writeEdges([{ id: 'written-edge' }]);
    proposalStore.writeProposals([{ id: 'written-proposal' }]);
    roadmapStore.writeItems([{ id: 'written-roadmap' }]);
    simulationHistoryStore.writeRuns([{ run_id: 'written-run' }]);
    savePreset('written-preset', 'trajectory-demo', { startValue: 7 });
    assert.equal(loadPreset('written-preset').input.startValue, 7);
    assert.equal(deletePreset('written-preset').name, 'written-preset');
    const read = relative => JSON.parse(fs.readFileSync(path.join(capsule.dataRoot, relative), 'utf8'));
    assert.equal(read('activity/events.json').events[0].id, 'written-event');
    assert.equal(read('knowledge-graph/nodes.json').nodes[0].id, 'written-node');
    assert.equal(read('knowledge-graph/edges.json').edges[0].id, 'written-edge');
    assert.equal(read('proposals/proposals.json').proposals[0].id, 'written-proposal');
    assert.equal(read('roadmap/roadmap.json').items[0].id, 'written-roadmap');
    assert.equal(read('simulations/history.json').runs[0].run_id, 'written-run');
  });

  test('missing stores initialize only the canonical temporary data directory', () => {
    removeCapsuleData(capsule);
    memoryService.loaded = false;
    memoryService.memory = [];
    getSubsystemRegistry();
    listPresets();
    for (const relative of Object.keys(fixtures)) {
      assert.equal(fs.statSync(path.join(capsule.dataRoot, relative)).isFile(), true);
    }
    assert.equal(fs.existsSync(path.join(capsule.root, 'repo', 'data')), false);
    assert.equal(fs.existsSync(path.join(capsule.root, 'unrelated', 'data')), false);
  });
}

