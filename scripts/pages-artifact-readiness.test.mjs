import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pagesAttemptIdentity, inspectPagesAttemptArtifact, waitForPagesAttemptArtifact } from '../.github/scripts/pages-artifact-readiness.mjs';

const expected = {
  repository: 'Cheekyfellastef/stephan-os', runId: '53152301073', attempt: '2',
  artifactName: 'github-pages-53152301073-2', artifactId: '18405719708',
};
const identity = pagesAttemptIdentity(expected);
const artifact = {
  id: 18405719708, name: expected.artifactName, expired: false, size_in_bytes: 22298234,
  workflow_run: { id: 53152301073 },
};
const priorAttempt = { ...artifact, id: 18406098358, name: 'github-pages-53152301073-1' };
const result = artifacts => ({ total_count: artifacts.length, artifacts });
const response = payload => ({
  ok: true, status: 200, headers: { get: () => null },
  get body() {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    return new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } });
  },
});
function fixture(sequence) {
  const calls = [], delays = [];
  return {
    calls, delays,
    options: {
      fetchImpl: async (url, options) => {
        calls.push({url, options});
        const candidate = sequence[Math.min(calls.length - 1, sequence.length - 1)];
        if (candidate instanceof Error) throw candidate;
        return candidate;
      },
      sleep: async delay => delays.push(delay),
    },
  };
}

test('exact attempt names match both official upload and deployment and retain existing workflow permission scope', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy-stephanos-pages.yml', import.meta.url), 'utf8');
  assert.match(workflow, /permissions:\s*\n  contents: read\n  pages: write\n  id-token: write\n\njobs:/);
  assert.match(workflow, /uses: actions\/upload-pages-artifact@v3\n        with:\n          path: _site\n          name: github-pages-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/);
  assert.match(workflow, /uses: actions\/deploy-pages@v4\n        with:\n          artifact_name: github-pages-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/);
  assert.match(workflow, /run: node \.github\/scripts\/pages-artifact-readiness\.mjs/);
  assert.match(workflow, /STEPHANOS_PAGES_ARTIFACT_ID: \$\{\{ steps\.upload_pages\.outputs\.artifact_id \}\}/);
  assert.ok(workflow.indexOf('Await exact Pages attempt artifact visibility') > workflow.indexOf('Upload Pages artifact'));
  assert.ok(workflow.indexOf('Await exact Pages attempt artifact visibility') < workflow.indexOf('Deploy current main to GitHub Pages'));
  assert.doesNotMatch(workflow, /actions:\s*(read|write)|STEPHANOS_PAGES_ARTIFACT_TOKEN/);
  assert.notEqual(identity.artifactName, pagesAttemptIdentity({ ...expected, attempt: '1', artifactName: priorAttempt.name }).artifactName);
});

test('first visibility delayed; prior attempt present alongside current, exact ID observed twice before readiness', async () => {
  const f = fixture([response(result([priorAttempt])), response(result([priorAttempt, artifact])), response(result([priorAttempt, artifact]))]);
  assert.deepEqual(await waitForPagesAttemptArtifact(expected, f.options), { artifactId: expected.artifactId, artifactName: expected.artifactName, polls: 3 });
  assert.deepEqual(f.delays, [2000, 2000]);
  for (const { url, options } of f.calls) {
    assert.equal(new URL(url).origin, 'https://api.github.com');
    assert.equal(new URL(url).pathname, '/repos/Cheekyfellastef/stephan-os/actions/runs/53152301073/artifacts');
    assert.equal(new URL(url).searchParams.get('name'), expected.artifactName);
    assert.equal(new URL(url).searchParams.get('per_page'), '100');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    assert.equal(Object.keys(options.headers).some(key => key.toLowerCase() === 'authorization'), false);
    assert.equal(options.signal instanceof AbortSignal, true);
  }
});

test('same run prior attempt alone never becomes ready; finite retry count', async () => {
  const f = fixture([response(result([priorAttempt]))]);
  await assert.rejects(waitForPagesAttemptArtifact(expected, f.options), /PAGES_ARTIFACT_VISIBILITY_TIMEOUT/);
  assert.equal(f.calls.length, 8);
  assert.equal(f.delays.length, 7);
});

test('duplicate exact attempt name, wrong ID, wrong run, expired and zero-size refuse', () => {
  for (const wrong of [
    result([artifact, { ...artifact, id: 18405719709 }]),
    result([{ ...artifact, id: priorAttempt.id }]),
    result([{ ...artifact, workflow_run: { id: 1 } }]),
    result([{ ...artifact, expired: true }]),
    result([{ ...artifact, size_in_bytes: 0 }]),
  ]) assert.throws(() => inspectPagesAttemptArtifact(wrong, identity), /PAGES_ARTIFACT_(LIST_MALFORMED|NAME_DUPLICATE|OBSERVED_IDENTITY_MISMATCH)/);
});

test('malformed or incomplete pagination refuses instead of guessing', () => {
  for (const payload of [null, {}, { total_count: 2, artifacts: [artifact] }, { total_count: 101, artifacts: Array(101).fill(artifact) }, { total_count: 1, artifacts: [null] }]) {
    assert.throws(() => inspectPagesAttemptArtifact(payload, identity), /PAGES_ARTIFACT_LIST_(INCOMPLETE|MALFORMED)/);
  }
});

test('isolated network and transient failures reset readiness; denied public endpoint fails closed', async () => {
  const good = response(result([artifact]));
  const f = fixture([good, new Error('temporary network failure'), { ok: false, status: 503 }, { ok: false, status: 429 }, good, good]);
  assert.equal((await waitForPagesAttemptArtifact(expected, f.options)).polls, 6);
  const denied = fixture([{ ok: false, status: 403 }]);
  await assert.rejects(waitForPagesAttemptArtifact(expected, denied.options), /PAGES_ARTIFACT_PUBLIC_READ_REFUSED:403/);
  assert.equal(denied.calls.length, 1);
  assert.equal(denied.delays.length, 0);
});

test('malformed run or attempt identity cannot access an arbitrary URL', () => {
  for (const value of [{ ...expected, repository: '../x' }, { ...expected, runId: '0' }, { ...expected, artifactId: '' }, { ...expected, artifactName: 'github-pages' }, { ...expected, attempt: '3' }]) {
    assert.throws(() => pagesAttemptIdentity(value), /PAGES_ARTIFACT_EXPECTED_IDENTITY_INVALID/);
  }
});


test('unexpected successful HTTP status, contradictory next-link, and repeated IDs across names refuse', async () => {
  const partial = fixture([{ ok: true, status: 206, json: async () => result([artifact]) }]);
  await assert.rejects(waitForPagesAttemptArtifact(expected, partial.options), /PAGES_ARTIFACT_PUBLIC_READ_REFUSED:206/);
  const linked = fixture([{ ...response(result([artifact])), headers: { get: key => key === 'link' ? '<https://api.github.com/next>; rel="next"' : null } }]);
  await assert.rejects(waitForPagesAttemptArtifact(expected, linked.options), /PAGES_ARTIFACT_LIST_INCOMPLETE/);
  assert.throws(() => inspectPagesAttemptArtifact(result([artifact, { ...priorAttempt, id: artifact.id }]), identity), /PAGES_ARTIFACT_LIST_MALFORMED/);
  assert.throws(() => inspectPagesAttemptArtifact(result([artifact, { ...priorAttempt, workflow_run: { id: 1 } }]), identity), /PAGES_ARTIFACT_LIST_MALFORMED/);
});


test('bounded application response body rejects oversized announced or streamed bytes before adoption', async () => {
  const announced = fixture([{
    ok: true, status: 200,
    headers: { get: key => key === 'content-length' ? '524289' : null },
    get body() { assert.fail('oversized announced body must not be read'); },
  }]);
  await assert.rejects(waitForPagesAttemptArtifact(expected, announced.options), /PAGES_ARTIFACT_RESPONSE_TOO_LARGE/);
  const streamed = fixture([{
    ok: true, status: 200, headers: { get: () => null },
    get body() {
      return new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array(400_000)); controller.enqueue(new Uint8Array(150_000)); controller.close(); },
      });
    },
  }]);
  await assert.rejects(waitForPagesAttemptArtifact(expected, streamed.options), /PAGES_ARTIFACT_RESPONSE_TOO_LARGE/);
});
