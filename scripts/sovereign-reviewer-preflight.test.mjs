import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { preflight } from './sovereign-reviewer-preflight.mjs';

const head = 'a'.repeat(40), args = ['--expected-main', head];
const sample = { sourceHead: head, sourceTree: 'b'.repeat(40), sourceFileCount: 26,
  script: 'private', artifactSha256: createHash('sha256').update('private').digest('hex'),
  installationPerformed: false, qualified: false };
test('returns metadata only, with no installation or approval', () => {
  const result = preflight(args, opts => {
    assert.deepEqual(opts, { expectedMain: head });
    return sample;
  });
  assert.deepEqual(result, { state: 'SOURCE_RECONSTRUCTED', sourceHead: head,
    sourceTree: sample.sourceTree, artifactSha256: sample.artifactSha256, bytes: 7,
    installedByAction: false, approvalGranted: false, enrolledByAction: false });
});
for (const invalid of [[], [...args, '--install'], ['--path', head], ['--expected-main', 'main']])
  test('reject scope ' + invalid.join(' '), () => {
    assert.throws(() => preflight(invalid, () => assert.fail()), /INVALID_SCOPE/);
  });
for (const change of [{ sourceHead: 'c'.repeat(40) }, { sourceTree: '' },
  { script: 'changed' }, { qualified: true }, { installationPerformed: true }, { sourceFileCount: 25 }])
  test('reject ' + Object.keys(change)[0], () => {
    assert.throws(() => preflight(args, () => ({ ...sample, ...change })), /UNVERIFIED_PACKAGE/);
  });
