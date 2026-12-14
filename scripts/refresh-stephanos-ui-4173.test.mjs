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
      assert.deepEqual(error.uiRefreshFailure, { phase, errorClass: 'TYPE_ERROR' });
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
      assert.deepEqual(error.uiRefreshFailure, { phase, errorClass: 'ERROR' });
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
