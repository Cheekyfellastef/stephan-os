import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReviewerPreflightV1 } from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';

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
