import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReviewerPreflightV1, reviewerPreflightFailureV1 } from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';

const head = 'a'.repeat(40);
const row = { state: 'SOURCE_RECONSTRUCTED', sourceHead: head,
  sourceTree: 'b'.repeat(40), artifactSha256: 'c'.repeat(64), bytes: 675130,
  installedByAction: false, approvalGranted: false, enrolledByAction: false };
const line = JSON.stringify(row);
test('accept one bounded exact-head package observation', () => {
  assert.deepEqual(parseReviewerPreflightV1(line + '\r\n', head), row);
});
for (const change of [{ sourceHead: 'f'.repeat(40) }, { sourceTree: 'bad' },
  { artifactSha256: '' }, { bytes: 0 }, { bytes: 1.5 }, { installedByAction: true },
  { approvalGranted: true }, { enrolledByAction: true }, { path: 'private' }]) {
  test('refuse ' + JSON.stringify(change), () => {
    assert.equal(parseReviewerPreflightV1(JSON.stringify({ ...row, ...change }), head), null);
  });
}
test('refuse duplicate, malformed or mixed output', () => {
  for (const value of [line + '\n' + line, 'noise' + line, null, '{}', line + ' '.repeat(1024)])
    assert.equal(parseReviewerPreflightV1(value, head), null);
});

test('classify rejected preflights with bounded labels and no child output', () => {
  const command = { plan: { processId: 'reviewer-install-preflight', expectedMain: head } };
  const denied = { command, ok: false, finalVerdict: 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED',
    blocker: 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN' };
  const refusal = raw => reviewerPreflightFailureV1({ structuredContent: raw }, {}, head);
  assert.equal(refusal(denied), 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN');
  assert.equal(refusal({ ...denied, blocker: 'SOVEREIGN_MAINTENANCE_OWNER_BUSY' }), 'REVIEWER_PREFLIGHT_OWNER_BUSY');
  assert.equal(refusal({ ...denied, blocker: 'private' }), 'REVIEWER_PREFLIGHT_OWNER_BLOCKED');
  assert.equal(refusal(null), 'REVIEWER_PREFLIGHT_ENVELOPE_UNPROVEN');
  const cycle = {};
  cycle.structuredContent = cycle;
  assert.equal(refusal(cycle), 'REVIEWER_PREFLIGHT_ENVELOPE_UNPROVEN');
  assert.equal(reviewerPreflightFailureV1(denied, {}, 'f'.repeat(40)), 'REVIEWER_PREFLIGHT_BINDING_UNPROVEN');
  const failed = change => reviewerPreflightFailureV1(null, { command, ok: true,
    finalVerdict: 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED', proofHash: 'b'.repeat(64),
    structuredContent: { status: 0, stdout: 'private' }, ...change }, head);
  assert.equal(failed({ command: { plan: {} } }), 'REVIEWER_PREFLIGHT_BINDING_UNPROVEN');
  for (const run of [{ status: 2 }, { status: 0, signal: 'private' }, { status: 0, errorCode: 'private' }])
    assert.equal(failed({ structuredContent: run }), 'REVIEWER_PREFLIGHT_PROCESS_FAILED');
  assert.equal(failed({ ok: false }), 'REVIEWER_PREFLIGHT_COMPLETION_UNPROVEN');
  assert.equal(failed({ proofHash: 'private' }), 'REVIEWER_PREFLIGHT_PROOF_UNPROVEN');
  assert.equal(failed({}), 'REVIEWER_PREFLIGHT_OUTPUT_UNPROVEN');
});
