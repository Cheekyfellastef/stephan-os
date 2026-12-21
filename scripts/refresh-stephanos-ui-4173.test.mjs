import test from 'node:test';
import assert from 'node:assert/strict';
import {
  refreshStephanosUi4173,
  resolveNpmStep,
  waitForExactHeadProof,
  waitForUiHealthState,
} from './refresh-stephanos-ui-4173.mjs';

const HEAD_A = 'a'.repeat(40);
const HEAD_D = 'd'.repeat(40);
const NO_PROOF_SAMPLE = Object.freeze({ outcome: 'NO_SAMPLE', healthOk: null, distOk: null,
  gitCommitMatches: null, runtimeMarkerMatches: null });

test('Windows build and verify steps use the controlled cmd npm wrapper', () => {
  assert.deepEqual(resolveNpmStep('win32', 'stephanos:build'), {
    command: 'cmd.exe',
    args: ['/d', '/s', '/c', 'npm.cmd', 'run', 'stephanos:build'],
  });
});

test('health-state wait tolerates a transient listener handoff', async () => {
  const observations = [
    { reachable: true },
    { reachable: true },
    { reachable: false, error: 'connection refused during restart' },
  ];
  const result = await waitForUiHealthState({
    expectedReachable: false,
    intervalMs: 0,
    timeoutMs: 1_000,
    probeFn: async () => observations.shift() || { reachable: false },
  });

  assert.equal(result.reached, true);
  assert.equal(result.last.reachable, false);
});

test('exact-head wait retries transient fetch failures until proof is ready', async () => {
  let attempts = 0;
  const result = await waitForExactHeadProof({
    currentHead: 'abc1234',
    intervalMs: 0,
    timeoutMs: 1_000,
    proofFn: async ({ currentHead }) => {
      attempts += 1;
      if (attempts === 1) throw new Error('fetch failed');
      if (attempts === 2) return { ready: false, currentHead };
      return { ready: true, currentHead, gitCommit: 'abc1234' };
    },
  });

  assert.equal(attempts, 3);
  assert.equal(result.ready, true);
  assert.equal(result.proof.gitCommit, 'abc1234');
});

test('stale live UI completes build, verify, stop, detached start, and exact-head proof', async () => {
  const steps = [];
  const result = await refreshStephanosUi4173({
    platform: 'win32',
    expectedHead: HEAD_A,
    currentHeadFn: () => HEAD_A,
    runStepFn: (label, command, args) => {
      steps.push({ label, command, args });
      return true;
    },
    probeHealthFn: async () => ({ reachable: true, status: 200 }),
    requestRestartFn: async () => ({ accepted: true, status: 202 }),
    waitForHealthStateFn: async ({ expectedReachable }) => {
      assert.equal(expectedReachable, false);
      return { reached: true, last: { reachable: false } };
    },
    startServerFn: () => ({ started: true, pid: 4173, logPath: 'logs/refresh' }),
    waitForExactHeadFn: async ({ currentHead }) => ({
      ready: true,
      proof: { ready: true, currentHead, gitCommit: HEAD_A },
    }),
  });

  assert.deepEqual(steps.map((step) => step.label), ['build-current-ui', 'verify-current-ui']);
  assert.equal(result.refreshed, true);
  assert.equal(result.restart.requested, true);
  assert.equal(result.start.pid, 4173);
  assert.equal(result.exactHeadProof.ready, true);
});

test('down UI skips restart request but still starts and proves the replacement', async () => {
  let restartCalls = 0;
  const result = await refreshStephanosUi4173({
    platform: 'linux',
    expectedHead: HEAD_D,
    currentHeadFn: () => HEAD_D,
    runStepFn: () => true,
    probeHealthFn: async () => ({ reachable: false, error: 'connection refused' }),
    requestRestartFn: async () => {
      restartCalls += 1;
      return { accepted: true };
    },
    startServerFn: () => ({ started: true, pid: 99, logPath: 'logs/refresh' }),
    waitForExactHeadFn: async ({ currentHead }) => ({ ready: true, proof: { ready: true, currentHead } }),
  });

  assert.equal(restartCalls, 0);
  assert.equal(result.restart.requested, false);
  assert.equal(result.exactHeadProof.currentHead, HEAD_D);
});

test('accepted restart that never releases 4173 fails closed before replacement start', async () => {
  let startCalls = 0;
  await assert.rejects(
    refreshStephanosUi4173({
      platform: 'win32',
      expectedHead: HEAD_A,
      currentHeadFn: () => HEAD_A,
      runStepFn: () => true,
      probeHealthFn: async () => ({ reachable: true }),
      requestRestartFn: async () => ({ accepted: true, status: 202 }),
      waitForHealthStateFn: async () => ({ reached: false, last: { reachable: true } }),
      startServerFn: () => {
        startCalls += 1;
        return { started: true, pid: 1 };
      },
    }),
    /did not stop within the bounded handoff window/,
  );

  assert.equal(startCalls, 0);
});

test('replacement that never reaches exact HEAD fails with its bounded log location', async () => {
  await assert.rejects(
    refreshStephanosUi4173({
      platform: 'win32',
      expectedHead: HEAD_A,
      currentHeadFn: () => HEAD_A,
      runStepFn: () => true,
      probeHealthFn: async () => ({ reachable: false }),
      startServerFn: () => ({ started: true, pid: 1, logPath: 'logs/refresh-proof' }),
      waitForExactHeadFn: async () => ({ ready: false, error: 'fetch failed' }),
    }),
    /failed exact-head proof \(fetch failed\).*logs\/refresh-proof/,
  );
});

test('refresh child blocks an expected-head change before build or restart mutation', async () => {
  let reads = 0;
  const steps = [];
  await assert.rejects(refreshStephanosUi4173({
    platform: 'linux',
    expectedHead: HEAD_A,
    currentHeadFn: () => {
      reads += 1;
      return reads === 1 ? HEAD_A : HEAD_D;
    },
    runStepFn: (label) => { steps.push(label); return true; },
    probeHealthFn: async () => ({ reachable: true }),
    requestRestartFn: async () => { throw new Error('restart must not run'); },
  }), /UI_4173_REFRESH_EXPECTED_HEAD_MISMATCH/);
  assert.deepEqual(steps, ['build-current-ui', 'verify-current-ui']);
});

function observedRefreshFixture(failAt, thrown = new TypeError('PRIVATE_REFRESH_ERROR')) {
  const calls = [];
  const observe = (name, result) => {
    calls.push(name);
    if (name === failAt) throw thrown;
    return result;
  };
  return { calls, options: {
    expectedHead: HEAD_A,
    currentHeadFn: () => observe('head', HEAD_A),
    runStepFn: label => observe(label === 'build-current-ui' ? 'build' : 'verify', true),
    probeHealthFn: async () => observe('health', { reachable: true }),
    requestRestartFn: async () => observe('restart', { accepted: true }),
    waitForHealthStateFn: async () => observe('stop', { reached: true }),
    startServerFn: () => observe('start', { started: true, pid: 123, logPath: 'PRIVATE_LOG_PATH' }),
    waitForExactHeadFn: async () => observe('proof', { ready: true, proof: { ready: true, currentHead: HEAD_A } }),
  } };
}

test('UI failure observation identifies the actual throwing boundary and preserves the executed prefix', async t => {
  const cases = [
    ['head', 'HEAD_CHECK', ['head']],
    ['build', 'BUILD', ['head', 'build']],
    ['verify', 'VERIFY', ['head', 'build', 'verify']],
    ['health', 'HEALTH_PROBE', ['head', 'build', 'verify', 'head', 'health']],
    ['restart', 'RESTART_REQUEST', ['head', 'build', 'verify', 'head', 'health', 'head', 'restart']],
    ['stop', 'STOP_WAIT', ['head', 'build', 'verify', 'head', 'health', 'head', 'restart', 'stop']],
    ['start', 'DETACHED_START', ['head', 'build', 'verify', 'head', 'health', 'head', 'restart', 'stop', 'head', 'start']],
    ['proof', 'EXACT_HEAD_PROOF', ['head', 'build', 'verify', 'head', 'health', 'head', 'restart', 'stop', 'head', 'start', 'proof']],
  ];
  for (const [boundary, phase, prefix] of cases) await t.test(phase, async () => {
    const original = Object.freeze(new TypeError('PRIVATE_THROWN_COMMAND_AND_PATH'));
    const fx = observedRefreshFixture(boundary, original);
    await assert.rejects(refreshStephanosUi4173(fx.options), error => {
      assert.deepEqual(error.uiRefreshFailure, { phase, errorClass: 'TYPE_ERROR',
        ...(phase === 'EXACT_HEAD_PROOF' ? { proofSample: NO_PROOF_SAMPLE } : {}) });
      assert.equal(Object.isFrozen(error.uiRefreshFailure), true);
      assert.equal(error.cause, original);
      assert.doesNotMatch(JSON.stringify(error.uiRefreshFailure), /PRIVATE_/);
      return true;
    });
    assert.deepEqual(fx.calls, prefix, 'No later refresh operation may run after the original failure');
  });
});

test('UI failure observation includes original guard refusals without weakening head stop or proof checks', async t => {
  for (const [phase, change, forbidden] of [
    ['HEAD_CHECK', { expectedHead: HEAD_D }, 'build'],
    ['STOP_WAIT', { waitForHealthStateFn: async () => ({ reached: false }) }, 'start'],
    ['EXACT_HEAD_PROOF', { waitForExactHeadFn: async () => ({ ready: false, error: 'PRIVATE_PROOF_ERROR' }) }, null],
  ]) await t.test(phase, async () => {
    const fx = observedRefreshFixture('never');
    await assert.rejects(refreshStephanosUi4173({ ...fx.options, ...change }), error => {
      assert.deepEqual(error.uiRefreshFailure, { phase, errorClass: 'ERROR',
        ...(phase === 'EXACT_HEAD_PROOF' ? { proofSample: NO_PROOF_SAMPLE } : {}) });
      return true;
    });
    if (forbidden) assert.equal(fx.calls.includes(forbidden), false);
  });
});

test('UI failure observation treats non-Error throws as unknown without reading private object getters', async () => {
  let accessed = false;
  const hostile = { get message() { accessed = true; throw new Error('PRIVATE_GETTER'); } };
  for (const thrown of [undefined, 'PRIVATE_STRING', hostile]) {
    const fx = observedRefreshFixture('build', thrown);
    // The fixture default is intentionally bypassed for an undefined throw.
    fx.options.runStepFn = () => { throw thrown; };
    await assert.rejects(refreshStephanosUi4173(fx.options), error => {
      assert.deepEqual(error.uiRefreshFailure, { phase: 'BUILD', errorClass: 'UNKNOWN' });
      assert.equal(error.message, 'UI_4173_REFRESH_FAILED');
      return true;
    });
  }
  assert.equal(accessed, false);
});

async function runProofSampleSequence(t, samples) {
  let elapsed = 0, calls = 0;
  t.mock.method(Date, 'now', () => elapsed);
  const result = await waitForExactHeadProof({ currentHead: HEAD_A, intervalMs: 0, timeoutMs: 100,
    proofFn: async ({ currentHead }) => {
      assert.equal(currentHead, HEAD_A);
      assert.ok(calls < samples.length, 'The existing deadline must stop further sampling');
      const sample = samples[calls++];
      if (calls === samples.length) elapsed = 100;
      if (sample instanceof Error) throw sample;
      return sample;
    },
  });
  assert.equal(calls, samples.length, 'Diagnostic changes must preserve retry count');
  return result;
}

test('UI proof sample clears an earlier exception after the latest completed negative sample', async t => {
  const negative = { ready: false, healthOk: true, distOk: false, gitCommitMatches: true,
    runtimeMarkerMatches: false, health: { secret: 'PRIVATE_HEALTH' } };
  const result = await runProofSampleSequence(t, [new Error('PRIVATE_EARLIER_FETCH_FAILURE'), negative]);
  assert.equal(result.ready, false);
  assert.equal(result.proof, negative);
  assert.equal(result.error, 'served runtime did not converge to exact HEAD before timeout');
  assert.deepEqual(result.proofSample, { outcome: 'NEGATIVE', healthOk: true, distOk: false,
    gitCommitMatches: true, runtimeMarkerMatches: false });
  assert.doesNotMatch(JSON.stringify(result.proofSample), /PRIVATE_/);
});

test('UI proof sample clears prior predicates and proof when the latest attempt throws', async t => {
  const result = await runProofSampleSequence(t, [
    { ready: false, healthOk: true, distOk: true, gitCommitMatches: false, runtimeMarkerMatches: false },
    new TypeError('PRIVATE_LATEST_FETCH_FAILURE'),
  ]);
  assert.equal(result.ready, false);
  assert.equal(result.proof, null, 'A previous completed sample must not be presented as the latest proof');
  assert.equal(result.error, 'PRIVATE_LATEST_FETCH_FAILURE');
  assert.deepEqual(result.proofSample, { ...NO_PROOF_SAMPLE, outcome: 'THREW' });
});

test('UI proof sample keeps eventual success and its original returned proof unchanged', async t => {
  const success = { ready: true, currentHead: HEAD_A, gitCommit: HEAD_A };
  const result = await runProofSampleSequence(t, [new Error('transient'), { ready: false }, success]);
  assert.deepEqual(result, { ready: true, proof: success, error: '' });
  assert.equal(result.proof, success);
});

test('UI proof sample contains only the latest completed predicates without evaluating getters', async t => {
  let getters = 0;
  const latest = Object.assign(Object.create({ gitCommitMatches: true }), { ready: false, healthOk: false });
  Object.defineProperties(latest, {
    distOk: { get() { getters += 1; throw new Error('PRIVATE_PREDICATE_GETTER'); } },
    runtimeMarkerMatches: { value: 'PRIVATE_NOT_A_BOOLEAN' },
    health: { get() { getters += 1; throw new Error('PRIVATE_HEALTH_GETTER'); } },
  });
  const result = await runProofSampleSequence(t, [
    { ready: false, healthOk: true, distOk: true, gitCommitMatches: true, runtimeMarkerMatches: false }, latest,
  ]);
  assert.equal(getters, 0);
  assert.equal(result.proof, latest);
  assert.deepEqual(result.proofSample, { outcome: 'NEGATIVE', healthOk: false, distOk: null,
    gitCommitMatches: null, runtimeMarkerMatches: null });
  assert.equal(Object.isFrozen(result.proofSample), true);
  assert.doesNotMatch(JSON.stringify(result.proofSample), /PRIVATE_/);
});

test('UI proof sample treats the original ready getter failure as a thrown latest attempt', async t => {
  let readyReads = 0;
  const sample = { get ready() { readyReads += 1; throw new Error('PRIVATE_READY_FAILURE'); },
    healthOk: true, distOk: true, gitCommitMatches: true, runtimeMarkerMatches: true };
  const result = await runProofSampleSequence(t, [sample]);
  assert.equal(readyReads, 1, 'Do not add or remove acceptance-predicate reads');
  assert.equal(result.proof, null);
  assert.deepEqual(result.proofSample, { ...NO_PROOF_SAMPLE, outcome: 'THREW' });
});

test('UI proof sample reaches the actual refresh failure wrapper with the original effect prefix', async () => {
  const fx = observedRefreshFixture('never');
  fx.options.waitForExactHeadFn = ({ currentHead }) => {
    fx.calls.push('proof');
    return waitForExactHeadProof({ currentHead, timeoutMs: 0, proofFn: async () => ({ ready: false,
      healthOk: true, distOk: true, gitCommitMatches: false, runtimeMarkerMatches: false,
      marker: 'PRIVATE_MARKER', command: 'PRIVATE_COMMAND', health: { secret: 'PRIVATE_HEALTH' },
    }) });
  };
  await assert.rejects(refreshStephanosUi4173(fx.options), error => {
    assert.deepEqual(error.uiRefreshFailure, { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR',
      proofSample: { outcome: 'NEGATIVE', healthOk: true, distOk: true,
        gitCommitMatches: false, runtimeMarkerMatches: false } });
    assert.equal(Object.isFrozen(error.uiRefreshFailure.proofSample), true);
    assert.doesNotMatch(JSON.stringify(error.uiRefreshFailure), /PRIVATE_/);
    assert.match(error.message, /PRIVATE_LOG_PATH/, 'Existing private failure text remains private and unchanged');
    return true;
  });
  assert.deepEqual(fx.calls, ['head', 'build', 'verify', 'head', 'health', 'head', 'restart',
    'stop', 'head', 'start', 'proof']);
});

test('UI proof sample uses no-sample for an unobserved wait failure and ignores diagnostic accessors', async t => {
  let getters = 0;
  for (const [name, wait] of [
    ['wait threw before reporting a sample', async () => { throw new Error('PRIVATE_WAIT_FAILURE'); }],
    ['missing diagnostic', async () => ({ ready: false, proof: { healthOk: true }, error: 'PRIVATE_ERROR' })],
    ['accessor diagnostic', async () => ({ ready: false, get proofSample() { getters += 1; throw new Error('PRIVATE_GETTER'); } })],
  ]) await t.test(name, async () => {
    const fx = observedRefreshFixture('never');
    fx.options.waitForExactHeadFn = wait;
    await assert.rejects(refreshStephanosUi4173(fx.options), error => {
      assert.deepEqual(error.uiRefreshFailure.proofSample, NO_PROOF_SAMPLE);
      assert.doesNotMatch(JSON.stringify(error.uiRefreshFailure), /PRIVATE_/);
      return true;
    });
  });
  assert.equal(getters, 0);
});

test('UI proof sample normalizes malformed imported diagnostics without exposing extra fields', async t => {
  let getters = 0;
  const valid = { outcome: 'NEGATIVE', healthOk: true, distOk: false, gitCommitMatches: null, runtimeMarkerMatches: null };
  const malformed = { outcome: 'NEGATIVE', healthOk: true, distOk: 'PRIVATE_BOOLEAN',
    get gitCommitMatches() { getters += 1; throw new Error('PRIVATE_GETTER'); },
    runtimeMarkerMatches: new Boolean(false), message: 'PRIVATE_MESSAGE', stack: 'PRIVATE_STACK' };
  const proxy = new Proxy(valid, { getOwnPropertyDescriptor() { getters += 1; throw new Error('PRIVATE_PROXY'); } });
  for (const [name, input, expected] of [
    ['wrong field types and getter', malformed, { ...valid, distOk: null }],
    ['unknown outcome', { ...valid, outcome: 'PRIVATE_OUTCOME' }, NO_PROOF_SAMPLE],
    ['thrown outcome cannot carry old values', { ...valid, outcome: 'THREW' }, { ...NO_PROOF_SAMPLE, outcome: 'THREW' }],
    ['proxy', proxy, NO_PROOF_SAMPLE],
  ]) await t.test(name, async () => {
    const fx = observedRefreshFixture('never');
    fx.options.waitForExactHeadFn = async () => ({ ready: false, proofSample: input });
    await assert.rejects(refreshStephanosUi4173(fx.options), error => {
      assert.deepEqual(error.uiRefreshFailure.proofSample, expected);
      assert.doesNotMatch(JSON.stringify(error.uiRefreshFailure), /PRIVATE_/);
      return true;
    });
  });
  assert.equal(getters, 0);
});

test('UI proof sample rejects a revoked diagnostic proxy without masking the original refresh failure', async () => {
  const { proxy, revoke } = Proxy.revocable({ outcome: 'NEGATIVE', healthOk: true }, {});
  revoke();
  const fx = observedRefreshFixture('never');
  fx.options.waitForExactHeadFn = async () => ({ ready: false, error: 'PRIVATE_ORIGINAL_PROOF_FAILURE', proofSample: proxy });
  await assert.rejects(refreshStephanosUi4173(fx.options), error => {
    assert.match(error.message, /PRIVATE_ORIGINAL_PROOF_FAILURE/);
    assert.deepEqual(error.uiRefreshFailure, { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR', proofSample: NO_PROOF_SAMPLE });
    assert.doesNotMatch(JSON.stringify(error.uiRefreshFailure), /PRIVATE_/);
    return true;
  });
});
