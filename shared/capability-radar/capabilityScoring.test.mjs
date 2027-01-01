import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPABILITY_RADAR_CANDIDATES } from './capabilityCandidates.mjs';
import { buildCapabilityHandoff, scoreCapabilityCandidate } from './capabilityScoring.mjs';

test('scoreCapabilityCandidate returns bounded score and valid status', () => {
  const result = scoreCapabilityCandidate(CAPABILITY_RADAR_CANDIDATES[0]);
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.ok(result.supportedStatuses.includes(result.status));
});

test('buildCapabilityHandoff includes mandatory guardrails', () => {
  const text = buildCapabilityHandoff(CAPABILITY_RADAR_CANDIDATES[0], { score: 88, status: 'SANDBOX_TEST' });
  assert.match(text, /Do not install or execute without operator approval/i);
  assert.match(text, /Preserve canonical runtime truth rules/i);
});

test('REA is one research-only candidate with unqualified cost and no integration claim', () => {
  const candidates = CAPABILITY_RADAR_CANDIDATES.filter((entry) => entry.source === 'morluto/rea' || entry.id === 'rea-research');
  assert.equal(candidates.length, 1);
  const [candidate] = candidates;
  assert.equal(candidate.researchOnly, true);
  assert.equal(candidate.sourceUrl, 'https://github.com/morluto/rea');
  assert.equal(candidate.category, 'Software diagnostics / reverse engineering');
  assert.equal(candidate.costPosture, 'unqualified');
  assert.equal(candidate.localFirst, false);
  assert.equal(candidate.suggestedNextAction, 'WATCH');
  assert.match(candidate.why, /not installed/i);
  assert.match(candidate.why, /Stephanos-owned compiled artifacts/);
  assert.match(candidate.why, /authorized interoperability research/);
  assert.match(candidate.why, /optional engines, access, cost and reuse terms remain unqualified/);
  const score = scoreCapabilityCandidate(candidate);
  assert.equal(score.status, 'WATCH');
  assert.equal(buildCapabilityHandoff(candidate, score), '');
});
