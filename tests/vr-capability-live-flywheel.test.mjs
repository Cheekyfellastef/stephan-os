import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONCEPT_CATALOG,
  CONCEPT_LIMIT,
  mergeLiveConcepts,
  rankConcepts,
} from '../apps/vr-capability-atlas/atlas-concepts.mjs';
import { projectVrCapabilityLiveTruth } from '../shared/agents/vrCapabilityLiveTruthV2.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ledger = JSON.parse(await readFile(resolve(root, 'VR-Research-Lab/capability-readiness.json'), 'utf8'));
const NOW = Date.parse('2026-09-19T21:30:00+01:00');
const clone = (value) => JSON.parse(JSON.stringify(value));

test('Atlas concept horizon can grow beyond the ten seed concepts', () => {
  const projected = projectVrCapabilityLiveTruth({
    baseLedger: clone(ledger),
    baseConcepts: clone(CONCEPT_CATALOG.slice(0, 10)),
    workspaceConceptCandidates: [{
      id: 'orbital-workshop',
      title: 'Orbital workshop habitat',
      description: 'A new proof-backed concept.',
      tags: ['spatial', 'workshop'],
      atlasVisible: true,
      designProven: true,
      evidence: ['proofs/vr-capability/orbital-workshop/design'],
    }],
    nowMs: NOW,
  });
  assert.equal(projected.concepts.length, 11);
  assert.equal(Number.isFinite(CONCEPT_LIMIT), false);
  mergeLiveConcepts(projected.concepts);
  assert.ok(rankConcepts(CONCEPT_CATALOG, [], CONCEPT_LIMIT).length >= 11);
});

test('Atlas and backend are wired to the live proof feed and Spatial Workspace visual path', async () => {
  const html = await readFile(resolve(root, 'apps/vr-capability-atlas/index-v3.html'), 'utf8');
  const client = await readFile(resolve(root, 'apps/vr-capability-atlas/atlas-live-capability-feed.mjs'), 'utf8');
  const route = await readFile(resolve(root, 'stephanos-server/routes/shared-workspace.js'), 'utf8');
  const service = await readFile(resolve(root, 'stephanos-server/services/vrCapabilityFeedService.js'), 'utf8');
  const publisher = await readFile(resolve(root, 'shared/agents/vrCapabilityEvidencePublisherV1.mjs'), 'utf8');
  assert.match(html, /atlas-live-capability-feed\.mjs/);
  assert.match(html, /no longer limited to ten ideas/);
  assert.match(client, /\/api\/shared-workspace\/vr-capability-feed/);
  assert.match(client, /currentViewUrl/);
  assert.match(client, /mergeLiveConcepts/);
  assert.match(route, /\/vr-capability-feed/);
  assert.match(service, /projectVrCapabilityLiveTruth/);
  assert.match(service, /readVrPlaytestFeed/);
  assert.match(service, /canonicalVrEvidence/);
  assert.match(html, /id="atlasCanonicalEvidenceHost"[^>]*><\/div>\s*<div id="view-atlas"/);
  assert.match(client, /canonicalVrEvidence/);
  assert.match(client, /atlas-canonical-vr-evidence/);
  assert.match(publisher, /spatialWorkspaceVisual|visualEvidence/);
  assert.doesNotMatch(html, /10 responsive thumbnails/);
});

for (const valid of [true, false]) {
  test('Atlas canonical evidence is independent of slow promotions; valid dedicated response: ' + valid, async t => {
    const paths = [];
    const children = [];
    const host = { querySelector: selector => children.find(item => '.' + item.className === selector),
      append: child => children.push(child) };
    const meta = { dataset: {}, textContent: "" };
    const backup = new Map();
    for (const name of ['document','window','MutationObserver','__STEPHANOS_VR_CAPABILITY_LIVE_FEED__'])
      backup.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.assign(globalThis,{
      document: { documentElement: {}, head: { append() {} }, addEventListener() {},
        querySelectorAll: () => [], querySelector: () => null,
        createElement: () => ({ dataset: {} }), getElementById: id => id === 'atlasCanonicalEvidenceHost' ? host : id === 'conceptMeta' ? meta : null },
      window: { location: { origin: 'http://127.0.0.1:4173' } },
      MutationObserver: class { observe() {} },
    });
    t.mock.method(globalThis, 'setInterval', () => 0);
    t.mock.method(console, 'warn', () => {});
    let resolveCombined;
    const combined = new Promise(resolve => { resolveCombined = resolve; });
    t.mock.method(globalThis, 'fetch', async url => {
      const endpoint = new URL(url).pathname;
      paths.push(endpoint);
      if (endpoint.endsWith('/vr-capability-feed')) return combined;
      assert.match(endpoint, /\/vr-playtest-feed$/);
      return new Response(JSON.stringify({
        schemaVersion: valid ? 'stephanos.vr-playtest-live-feed.v1' : 'wrong-schema',
        readOnly: true, state: 'stale',
        intelligence: { referenceCorpus: { sourceCount: 26 },
          latestEvidence: { sessionId: 'test-evidence' }, vrResearchAgent: { action: 'REVIEW_EVIDENCE' } },
      }));
    });
    try {
      const module = new URL('../apps/vr-capability-atlas/atlas-live-capability-feed.mjs', import.meta.url);
      module.searchParams.set('test', String(valid));
      await import(module);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(paths.filter(p => p.endsWith('/vr-playtest-feed')).length, 1);
      assert.equal(paths.filter(p => p.endsWith('/vr-capability-feed')).length, 1);
      const panel = host.querySelector('.atlas-canonical-vr-evidence');
      assert.equal(panel?.dataset.evidenceState, valid ? 'ready' : 'unavailable');
      assert.equal(panel?.dataset.sessionId, valid ? 'test-evidence' : '');
      assert.equal(globalThis.__STEPHANOS_VR_CAPABILITY_LIVE_FEED__, undefined,
        'fast canonical evidence must never promote capability cards or fabricate a broad feed');
    } finally {
      resolveCombined(new Response('{}', { status: 503 }));
      await new Promise(resolve => setImmediate(resolve));
      for (const [name, value] of backup) {
        if (value) Object.defineProperty(globalThis, name, value);
        else delete globalThis[name];
      }
    }
  });
}
