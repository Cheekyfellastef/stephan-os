import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSharedWorkspaceRecord } from './sharedAgentWorkspaceStore.mjs';
import { ATTEMPT, INSTRUCTION, SOURCE, readFixtureLog } from '../../tests/fixtures/shared-workspace-continuation-crash-child.mjs';

// Newly authored adaptation of the baseline/log-point/effect-point comparison
// described at https://stately.ai/docs/packages/agent/persistence#crash-testing
// (consulted 2026-12-14). No Stately source, package or runtime is included.
// Stephanos intentionally holds an ambiguous fenced effect instead of adopting
// the upstream at-least-once retry contract. This suite tests process death, not
// power loss or native transport commissioning.
const childPath = fileURLToPath(new URL('../../tests/fixtures/shared-workspace-continuation-crash-child.mjs', import.meta.url));

function runChild(options) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [childPath, JSON.stringify(options)], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let report;
    let reached;
    let stderr = '';
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Crash fixture did not settle within 10 seconds: ' + JSON.stringify(options)));
    }, 10000);
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('message', message => {
      if (message.type === 'checkpoint') {
        reached = message.point;
        child.kill('SIGKILL');
      } else if (message.type === 'result') report = message.report;
    });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      try {
        assert.equal(stdout, '', 'Fixture output must use its bounded IPC result');
        assert.equal(stderr, '', 'Child fixture failed: ' + stderr);
        if (options.crashPoint) {
          assert.equal(reached, options.crashPoint, 'The requested crash boundary must actually be reached');
          assert.equal(signal, 'SIGKILL', 'The child must die abruptly, without running cleanup');
          assert.equal(report, undefined, 'A crashed process cannot report a completed operation');
        } else {
          assert.equal(code, 0);
          assert.equal(signal, null);
          assert.ok(report, 'A fresh process must return its actual continuation result');
        }
        resolve({ ...report, reached, childPid: child.pid });
      } catch (error) { reject(error); }
    });
  });
}

async function sandbox(t) {
  const base = await mkdtemp(join(tmpdir(), 'stephanos-continuation-crash-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  return base;
}

async function journalSnapshot(base) {
  const records = [];
  for (const directory of ['events', 'receipts']) {
    const path = join(base, 'workspace', directory);
    for (const name of (await readdir(path)).sort()) {
      const value = JSON.parse(await readFile(join(path, name), 'utf8'));
      assert.equal(validateSharedWorkspaceRecord(value).valid, true);
      // Only wall-clock creation time may differ from the uninterrupted run.
      const { timestampUtc, ...identityAndFacts } = value;
      assert.ok(timestampUtc);
      records.push({ directory, name, ...identityAndFacts });
    }
  }
  return records;
}

async function baseline(t) {
  const base = await sandbox(t);
  const observation = await runChild({ base, mode: 'start' });
  assert.equal(observation.result.status, 'EXECUTED');
  const dispatches = await readFixtureLog(base, 'dispatches');
  assert.equal(dispatches.length, 1);
  assert.equal(dispatches[0].instruction, INSTRUCTION);
  assert.deepEqual(dispatches[0].target, SOURCE);
  const records = await journalSnapshot(base);
  assert.equal(records.filter(record => record.directory === 'events').length, 1);
  assert.deepEqual(records.filter(record => record.directory === 'receipts').map(record => record.disposition).sort(),
    ['ACK', 'CLAIM', 'EXECUTED', 'PICKUP', 'SEND_INTENT']);
  return { observation, dispatches, records };
}

test('fresh processes recover durable continuation boundaries to the uninterrupted result', { timeout: 60000 }, async t => {
  const expected = await baseline(t);
  for (const crashPoint of ['before-first-write', 'after-event', 'after-claim', 'dispatch-accepted', 'after-ack', 'after-pickup', 'after-executed']) {
    await t.test(crashPoint, async t => {
      const base = await sandbox(t);
      const killed = await runChild({ base, mode: 'start', crashPoint });
      const recovered = await runChild({ base, mode: 'resume',
        ...(crashPoint === 'after-claim' ? { admissionRecovery: 'never-admitted' } : {}) });
      assert.notEqual(recovered.childPid, killed.childPid);
      assert.deepEqual(recovered.result, expected.observation.result);
      assert.deepEqual(await readFixtureLog(base, 'dispatches'), expected.dispatches);
      assert.deepEqual(await journalSnapshot(base), expected.records);
      assert.equal((await readFixtureLog(base, 'admissions')).length, 1);
      const again = await runChild({ base, mode: 'resume', replyMode: 'capped' });
      assert.deepEqual(again.result, recovered.result);
      assert.deepEqual(again.exactReads, [ATTEMPT.inputId, ATTEMPT.messageId]);
      assert.equal((await readFixtureLog(base, 'dispatches')).length, 1);
    });
  }
});

test('death after admission or a durable send fence stays uncertain without another dispatch', { timeout: 30000 }, async t => {
  for (const [crashPoint, status] of [['after-admission', 'PRE_ADMISSION_HELD'], ['after-send-intent', 'UNCERTAIN']]) {
    await t.test(crashPoint, async t => {
      const base = await sandbox(t);
      await runChild({ base, mode: 'start', crashPoint });
      for (let restart = 0; restart < 2; restart++) {
        const observed = await runChild({ base, mode: 'resume' });
        assert.equal(observed.result.status, status);
        assert.equal((await readFixtureLog(base, 'dispatches')).length, 0);
        assert.equal((await readFixtureLog(base, 'admissions')).length, 1);
      }
      const records = await journalSnapshot(base);
      assert.equal(records.filter(record => record.disposition === 'CLAIM').length, 1);
      assert.equal(records.some(record => ['ACK', 'PICKUP', 'EXECUTED', 'COMMISSIONED'].includes(record.disposition)), false);
      assert.equal(records.filter(record => record.disposition === 'SEND_INTENT').length, crashPoint === 'after-send-intent' ? 1 : 0);
    });
  }
});

test('a lost reply survives process death and bounded history reads recover the exact accepted work', { timeout: 30000 }, async t => {
  const expected = await baseline(t);
  const base = await sandbox(t);
  await runChild({ base, mode: 'start', crashPoint: 'dispatch-accepted' });

  for (const childHistory of ['hidden', 'wrong-session']) {
    const held = await runChild({ base, mode: 'resume', replyMode: 'capped', childHistory });
    assert.equal(held.result.status, 'UNCERTAIN');
    assert.deepEqual(held.exactReads, [ATTEMPT.inputId, ATTEMPT.messageId]);
    assert.equal((await readFixtureLog(base, 'dispatches')).length, 1);
    assert.equal((await journalSnapshot(base)).some(record => record.disposition === 'EXECUTED'), false);
  }

  const recovered = await runChild({ base, mode: 'resume', replyMode: 'capped' });
  assert.deepEqual(recovered.result, expected.observation.result);
  assert.deepEqual(recovered.exactReads, [ATTEMPT.inputId, ATTEMPT.messageId]);
  assert.equal(recovered.historyReads, 3, 'Two exact parent messages and one child execution read suffice');
  assert.deepEqual(await readFixtureLog(base, 'dispatches'), expected.dispatches);
  assert.deepEqual(await journalSnapshot(base), expected.records);
});
