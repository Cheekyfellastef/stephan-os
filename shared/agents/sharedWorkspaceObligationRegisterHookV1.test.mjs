import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ensureSharedWorkspaceLayout } from './sharedAgentWorkspaceStore.mjs';
import {
  bindNativeEngineeringContinuationV1, createEngineeringContinuationV1,
  engineeringEventHooks, engineeringJournal, fingerprint,
} from './sharedWorkspaceEngineeringContinuationV1.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));
const source = { key: 'existing-owner', id: 'existing-incarnation', participant: 'incumbent' };
const original = { source, requestId: 'original-request', runId: 'original-run',
  inputId: 'original-input', messageId: 'original-result', goalId: '#3624',
  correlationId: 'original-obligation', owner: 'incumbent', depth: 0, outcome: 'FAILED' };

async function retainedFollowUp(t) {
  const root = await mkdtemp(join(tmpdir(), 'workspace-register-hook-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal((await ensureSharedWorkspaceLayout({ root })).ok, true);
  const journal = engineeringJournal(root);
  const decision = { action: 'REPAIR', current: true, instruction: 'Original bounded correction',
    fingerprint: fingerprint('original-owner-decision'), ancestors: [] };
  let sends = 0;
  const run = (resolved, current = () => true) => createEngineeringContinuationV1({
    journal, current, authenticate: value => value,
    evaluate: (_attempt, eventId) => ({ ...decision, eventId,
      ...(resolved ? { owner: source.participant, target: source } : {}) }),
    qualify: (attempt, next) => ({ authorized: true, qualified: true,
      issuedAtMs: Date.now(), expiresAtMs: Date.now() + 30000, current: true,
      governor: 'ADMIT', localOnly: true, provider: 'local-deterministic', fallbacks: [],
      owner: attempt.owner, eventId: next.eventId, fingerprint: next.fingerprint,
      action: next.action, target: next.target, instructionHash: fingerprint(next.instruction) }),
    admit: async () => true,
    dispatch: async () => { sends++; throw Error('fixture transport outcome unknown'); },
    observe: async () => null,
  })(original);
  const held = await run(false);
  assert.equal(held.status, 'WAIT_OWNER');
  return { root, journal, held, run, sends: () => sends };
}

async function receipts(root) {
  return Promise.all((await readdir(join(root, 'receipts'))).map(async name =>
    JSON.parse(await readFile(join(root, 'receipts', name), 'utf8'))));
}

test('missing register binding is explicitly UNBOUND while admitted recovery remains available', async () => {
  const recovered = [];
  const hooks = engineeringEventHooks({ attempts: () => [original],
    reconcile: attempt => { recovered.push(attempt); return { status: 'PENDING' }; } });
  assert.deepEqual((await hooks.onForemanReconcile()).map(row => row.value.status), ['PENDING']);
  assert.deepEqual(recovered, [original]);
  assert.deepEqual(hooks.getRegisterReconciliation(), {
    state: 'UNBOUND', blocker: 'OWNER_REGISTER_CALLBACK_UNBOUND',
    executionAuthority: false, completionProven: false,
  });
});

test('a supplied but unobserved callback stays UNKNOWN and its scope ends at actual return', async () => {
  let isCurrent;
  const hooks = engineeringEventHooks({ attempts: () => [], reconcile: assert.fail,
    reconcileRegister: ({ current }) => { isCurrent = current; assert.equal(current(), true); } });
  assert.equal(hooks.getRegisterReconciliation().state, 'UNKNOWN');
  assert.equal(hooks.getRegisterReconciliation().blocker, 'OWNER_REGISTER_NOT_RECONCILED');
  await hooks.onForemanReconcile();
  assert.equal(hooks.getRegisterReconciliation().state, 'RETURNED');
  assert.equal(isCurrent(), false);
  assert.equal(hooks.getRegisterReconciliation().completionProven, false);
});

test('register scope expires at its monotonic deadline even when the timer has not run', async t => {
  for (const elapsed of [0, 4999, 5000, 5001, 10000]) await t.test(`${elapsed}ms`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 12000, release, observed, calls = 0, attempts = 0;
    t.mock.method(performance, 'now', () => now);
    const hooks = engineeringEventHooks({
      attempts: () => { attempts++; return []; }, reconcile: assert.fail,
      reconcileRegister: async ({ current }) => {
        calls++;
        await new Promise(resolve => { release = resolve; });
        observed = current();
      },
    });
    const pending = hooks.onForemanReconcile();
    await flush();
    // Advance the monotonic clock without delivering any setTimeout callback.
    now += elapsed;
    release();
    assert.deepEqual(await pending, []);
    assert.equal(observed, elapsed < 5000);
    assert.deepEqual(hooks.getRegisterReconciliation(), {
      state: elapsed < 5000 ? 'RETURNED' : 'UNKNOWN',
      blocker: elapsed < 5000 ? '' : 'OWNER_REGISTER_RECONCILIATION_UNCERTAIN',
      executionAuthority: false, completionProven: false,
    });
    assert.equal(calls, 1); assert.equal(attempts, 1);
  });
});

test('register deadline starts at flight creation before deferred callback pickup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 24000, calls = 0, recovered = 0;
  t.mock.method(performance, 'now', () => now);
  const hooks = engineeringEventHooks({ attempts: () => [original],
    reconcile: () => { recovered++; return { status: 'PENDING' }; },
    reconcileRegister: () => { calls++; },
  });
  const pending = hooks.onForemanReconcile();
  now += 5000;
  assert.equal((await pending)[0].value.status, 'PENDING');
  assert.equal(calls, 0); assert.equal(recovered, 1);
  assert.equal(hooks.getRegisterReconciliation().state, 'UNKNOWN');
  assert.equal(hooks.getRegisterReconciliation().blocker, 'OWNER_REGISTER_RECONCILIATION_UNCERTAIN');
});

test('deadline expiry retains one unresolved register flight across reconnect until actual settlement', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 36000, calls = 0, recovered = 0, release, isCurrent;
  t.mock.method(performance, 'now', () => now);
  const hooks = engineeringEventHooks({ attempts: () => [original],
    reconcile: () => { recovered++; return { status: 'PENDING' }; },
    reconcileRegister: async ({ current }) => {
      calls++;
      assert.equal(current(), true);
      if (calls === 1) {
        isCurrent = current;
        await new Promise(resolve => { release = resolve; });
      }
    },
  });
  const first = hooks.onHelloOk();
  await flush();
  now += 4999;
  assert.equal(isCurrent(), true);
  hooks.onClose();
  const reconnect = hooks.onHelloOk();
  assert.equal(isCurrent(), false);
  now += 1;
  const duplicate = hooks.onForemanReconcile();
  await flush();
  assert.equal(calls, 1);
  release();
  await Promise.all([first, reconnect, duplicate]);
  assert.equal(hooks.getRegisterReconciliation().state, 'UNKNOWN');
  assert.equal(recovered, 2);
  await hooks.onForemanReconcile();
  assert.equal(calls, 2); assert.equal(recovered, 3);
  assert.equal(hooks.getRegisterReconciliation().state, 'RETURNED');
  assert.equal(isCurrent(), false);
  assert.equal(hooks.getRegisterReconciliation().executionAuthority, false);
  assert.equal(hooks.getRegisterReconciliation().completionProven, false);
});

test('empty admitted attempts cannot hide a retained missing-owner obligation from its bound callback', async t => {
  const { root, journal, held, sends } = await retainedFollowUp(t);
  const before = await receipts(root), order = [];
  const hooks = engineeringEventHooks({
    reconcileRegister: async ({ trigger, current }) => {
      order.push(trigger);
      assert.equal(current(), true);
      const record = await journal.read(held.ownerFollowUp.receiptId);
      assert.equal(record.relatedIssue, '#3624');
      assert.equal(record.facts.retainedAttemptOwner, original.owner);
      assert.equal(record.facts.transferState, 'NOT_ACCEPTED');
      assert.equal(record.facts.executionAuthority, false);
    },
    attempts: () => { order.push('attempts'); return []; }, reconcile: assert.fail,
  });
  assert.deepEqual(await hooks.onForemanReconcile(), []);
  assert.deepEqual(order, ['FOREMAN', 'attempts']);
  assert.deepEqual(await receipts(root), before);
  assert.equal(sends(), 0);
  assert.equal(hooks.getRegisterReconciliation().state, 'RETURNED');
  assert.equal(hooks.getRegisterReconciliation().completionProven, false);
});

test('incumbent correction runs before a fresh attempt snapshot without the hook manufacturing admission', async t => {
  const { root, run, sends } = await retainedFollowUp(t);
  const order = [];
  const hooks = engineeringEventHooks({
    reconcileRegister: async ({ current }) => {
      order.push('owner-correction');
      // This fixture uses the existing engine and real journal. The hook does
      // not supply its grant, admission, request identity or transport effect.
      assert.equal((await run(true, current)).status, 'UNCERTAIN');
    },
    attempts: () => { order.push('fresh-attempts'); return []; }, reconcile: assert.fail,
  });
  assert.deepEqual(await hooks.onForemanReconcile(), []);
  assert.deepEqual(order, ['owner-correction', 'fresh-attempts']);
  assert.equal(sends(), 1);
  const saved = await receipts(root);
  assert.equal(saved.filter(row => row.disposition === 'SEND_INTENT').length, 1);
  assert.equal(saved.some(row => ['ACK', 'COMMISSIONED'].includes(row.disposition)), false);
});

test('restart and duplicate reconcile retain the same UNKNOWN send fence without resend or false close', async t => {
  const { root, run, sends } = await retainedFollowUp(t);
  const outcomes = [];
  const connect = () => engineeringEventHooks({
    reconcileRegister: async ({ current }) => {
      outcomes.push((await run(true, current)).status);
      return { completed: true, accepted: true }; // Not consumed as proof.
    }, attempts: () => [], reconcile: assert.fail,
  });
  const first = connect();
  await Promise.all([first.onHelloOk(), first.onForemanReconcile(), first.onForemanReconcile()]);
  const persisted = await receipts(root);
  first.close();
  const restarted = connect();
  await restarted.onHelloOk();
  await restarted.onForemanReconcile();
  assert.ok(outcomes.length >= 3);
  assert.ok(outcomes.every(value => value === 'UNCERTAIN'));
  assert.equal(sends(), 1);
  assert.deepEqual(await receipts(root), persisted);
  assert.equal(restarted.getRegisterReconciliation().completionProven, false);
  assert.equal(restarted.getRegisterReconciliation().executionAuthority, false);
});

test('an unresolved callback stays single-flight across reconnection and cannot keep old scope current', async () => {
  let calls = 0, release, isCurrent;
  const hooks = engineeringEventHooks({ attempts: () => [], reconcile: assert.fail,
    reconcileRegister: async ({ current }) => {
      calls++; isCurrent = current;
      await new Promise(resolve => { release = resolve; });
    } });
  const originalWake = hooks.onHelloOk();
  await flush();
  assert.equal(isCurrent(), true);
  hooks.onClose();
  const reconnect = hooks.onHelloOk();
  const foreman = hooks.onForemanReconcile();
  await flush();
  assert.equal(calls, 1);
  assert.equal(isCurrent(), false);
  release();
  await Promise.all([originalWake, reconnect, foreman]);
  assert.equal(hooks.getRegisterReconciliation().state, 'UNKNOWN');
  assert.equal(hooks.getRegisterReconciliation().completionProven, false);
});

test('bounded pending register work stays UNKNOWN without blocking independent admitted recovery or starting a duplicate', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0, recovered = 0, release, isCurrent;
  const hooks = engineeringEventHooks({ attempts: () => [original],
    reconcile: () => { recovered++; return { status: 'PENDING' }; },
    reconcileRegister: async ({ current }) => {
      calls++; isCurrent = current;
      await new Promise(resolve => { release = resolve; });
    } });
  const first = hooks.onForemanReconcile();
  await flush();
  t.mock.timers.tick(5000);
  assert.equal((await first)[0].value.status, 'PENDING');
  assert.equal(isCurrent(), false);
  assert.deepEqual(hooks.getRegisterReconciliation(), {
    state: 'UNKNOWN', blocker: 'OWNER_REGISTER_CALLBACK_PENDING',
    executionAuthority: false, completionProven: false,
  });
  await hooks.onForemanReconcile();
  assert.equal(calls, 1);
  assert.equal(recovered, 2);
  release(); await flush();
  assert.equal(hooks.getRegisterReconciliation().state, 'UNKNOWN');
});

test('callback failure is a typed unknown observation, not empty inventory or a secret-bearing exception', async () => {
  let recovered = 0;
  const hooks = engineeringEventHooks({ attempts: () => [original],
    reconcile: () => { recovered++; return { status: 'PENDING' }; },
    reconcileRegister: () => { throw Error('private fixture detail'); } });
  await hooks.onForemanReconcile();
  assert.equal(recovered, 1);
  assert.deepEqual(hooks.getRegisterReconciliation(), {
    state: 'UNKNOWN', blocker: 'OWNER_REGISTER_CALLBACK_FAILED',
    executionAuthority: false, completionProven: false,
  });
});

test('native binder forwards only the explicitly supplied register composition and keeps absent binding UNBOUND', async t => {
  const { root } = await retainedFollowUp(t);
  const order = [];
  const dependencies = { root, client: { request: assert.fail }, router: {},
    owner: { attempts: () => { order.push('attempts'); return []; } } };
  const unbound = bindNativeEngineeringContinuationV1(dependencies);
  await unbound.onForemanReconcile();
  assert.equal(unbound.getRegisterReconciliation().state, 'UNBOUND');
  const bound = bindNativeEngineeringContinuationV1({ ...dependencies,
    reconcileRegister: () => { order.push('register'); } });
  await bound.onForemanReconcile();
  assert.deepEqual(order, ['attempts', 'register', 'attempts']);
  assert.equal(bound.getRegisterReconciliation().state, 'RETURNED');
  assert.equal(bound.getRegisterReconciliation().completionProven, false);
});

test('closing before callback pickup never invokes the owner or invents an attempt', async () => {
  const hooks = engineeringEventHooks({ attempts: assert.fail, reconcile: assert.fail,
    reconcileRegister: assert.fail });
  const pending = hooks.onForemanReconcile();
  hooks.close();
  assert.deepEqual(await pending, []);
  assert.equal(hooks.getRegisterReconciliation().state, 'UNKNOWN');
});
