import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFile, chmod, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, rmdir, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  acquireExecutionReceiptHistoryLock,
  acquireSharedWorkspaceOperationLock,
  appendExecutionReceipt,
  buildExecutionWorkerAdapterContract,
  classifyExecutionReceiptSet,
  classifyExecutionReceiptTransition,
  createExecutionReceipt,
  executionReceiptFromCodexQueueRecord,
  projectExecutionReceipt,
  readCurrentExecutionReceipt,
  readExecutionReceiptHistory,
  renderExecutionReceiptStatus,
  toSharedWorkspaceExecutionReceipt,
  validateExecutionReceipt,
} from './executionReceiptV1.mjs';
import {
  CODEX_QUEUE_STATUS,
  createCodexQueueRecord,
  transitionCodexQueueRecord,
} from './codexDispatchQueue.mjs';

const HEAD = 'a'.repeat(40);

async function removePrivateLockFixture(root, prefix) {
  const actual = await realpath(root);
  assert.equal(dirname(actual).toLowerCase(), (await realpath(tmpdir())).toLowerCase());
  assert.ok(basename(actual).startsWith(prefix));
  assert.equal((await lstat(root)).isSymbolicLink(), false);
  await rm(actual, { recursive: true, force: true });
}

async function denyOwnerUnlink(ownerPath, directoryPath, denyRead = false) {
  if (process.platform !== 'win32') {
    assert.notEqual(process.getuid?.(), 0, 'permission-denial fixture needs an ordinary token');
    if (denyRead) { await chmod(ownerPath, 0o000); return async () => chmod(ownerPath, 0o600); }
    await chmod(directoryPath, 0o500);
    return async () => chmod(directoryPath, 0o700);
  }
  // Read-only, normal-token helper. The fixed program consumes only our
  // private fixture filename as data and never compiles or spawns children.
  const script = String.raw`$ErrorActionPreference='Stop'
$PSModuleAutoLoadingPreference='None'
$path=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))
$sharing=[Console]::ReadLine()
$pin=[IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare][int]$sharing)
try{[Console]::WriteLine('PINNED');[Console]::ReadLine()|Out-Null}finally{$pin.Dispose()}`;
  const child = spawn('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { windowsHide: true, env: { SystemRoot:'C:\\Windows', WINDIR:'C:\\Windows', PATH:'C:\\Windows\\System32' } });
  let stderr = '', output = '';
  child.stderr.setEncoding('utf8');child.stderr.on('data', value => { stderr += value; });
  const completion = once(child, 'close');
  const ready = new Promise((resolveReady, rejectReady) => {
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', value => { output += value; if (output.includes('PINNED')) resolveReady(); });
    child.once('error', rejectReady);
    completion.then(() => { if (!output.includes('PINNED')) rejectReady(new Error(stderr || 'pin child exited early')); });
  });
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('private owner pin deadline')), 5_000); });
  const unpin = async () => {
    child.stdin.end('\n');
    let deadline;
    const outcome = await Promise.race([completion, new Promise(resolveTimeout => { deadline=setTimeout(()=>resolveTimeout(null),5_000); })]);
    clearTimeout(deadline);
    if (!outcome) { child.kill(); await completion; throw new Error('private owner pin failed to exit'); }
    assert.equal(outcome[0], 0, stderr);
  };
  try {
    child.stdin.write(Buffer.from(ownerPath).toString('base64')+'\n'+(denyRead?'0':'3')+'\n');
    await Promise.race([ready, timeout]);
    return unpin;
  } catch (error) { await unpin(); throw error; }
  finally { clearTimeout(timer); }
}

test('operation lock exposes immutable live coordination metadata without authority or release delegation', async () => {
  const root=await mkdtemp(join(tmpdir(),'stephanos-lock-context-'));
  let lock;
  try {
    lock=await acquireSharedWorkspaceOperationLock(root,['status','source-mutation-lease-operation.lock']);
    assert.equal(lock.ok,true);
    const owner=lock.ownership;
    assert.ok(Object.isFrozen(owner) && Object.isFrozen(owner.record) && Object.isFrozen(owner.directoryIdentity));
    assert.equal(owner.record.pid,process.pid);
    assert.equal(owner.record.hostname,hostname().toLowerCase());
    assert.equal(owner.ownerFileName,`owner-${owner.record.token}.json`);
    const actual=await stat(owner.directoryPath,{bigint:true});
    assert.deepEqual(owner.directoryIdentity,{dev:String(actual.dev),ino:String(actual.ino)});
    assert.equal(lock.custodyState,'ACTIVE');
    assert.equal(await lock.verifyOwnership(),true);
    assert.equal(await lock.release(),true);
    assert.equal(lock.custodyState,'RELEASED');
    assert.equal(await lock.verifyOwnership(),false);
  } finally { if(lock && lock.custodyState!=='RELEASED')await lock.release();await removePrivateLockFixture(root,'stephanos-lock-context-'); }
});

test('a failed owner unlink retains genuine ownership until an exact retry can release it',
  {skip:process.platform!=='win32' && process.getuid?.()===0,timeout:15_000}, async () => {
    const root=await mkdtemp(join(tmpdir(),'stephanos-lock-unlink-'));
    let lock,unpin;
    try {
      lock=await acquireSharedWorkspaceOperationLock(root,['status','source-mutation-lease-operation.lock']);
      assert.equal(lock.ok,true);
      const descriptor=lock.ownership;
      unpin=await denyOwnerUnlink(join(descriptor.directoryPath,descriptor.ownerFileName),descriptor.directoryPath);
      assert.equal(await lock.release(),false);
      assert.equal(lock.custodyState,'RELEASE_UNRESOLVED');
      assert.equal(await lock.verifyOwnership(),true,'a real held owner must not be reported lost');
      const contender=await acquireSharedWorkspaceOperationLock(root,['status','source-mutation-lease-operation.lock'],{operationLockTimeoutMs:40,operationLockRetryMs:2,operationStaleLockMs:5});
      assert.equal(contender.ok,false,'failed release grants no contender ownership');
      await unpin();unpin=null;
      assert.equal(await lock.release(),true);
      assert.equal(lock.custodyState,'RELEASED');
      assert.equal(await lock.verifyOwnership(),false);
    } finally { if(unpin)await unpin();if(lock && lock.custodyState!=='RELEASED')await lock.release();await removePrivateLockFixture(root,'stephanos-lock-unlink-'); }
  });

test('owner-read uncertainty refuses verification and retains the acquired handle until evidence recovers',
  {skip:process.platform!=='win32' && process.getuid?.()===0,timeout:15_000}, async () => {
    const root=await mkdtemp(join(tmpdir(),'stephanos-lock-read-'));
    let lock,unpin;
    try {
      lock=await acquireSharedWorkspaceOperationLock(root,['status','source-mutation-lease-operation.lock']);
      assert.equal(lock.ok,true);
      const descriptor=lock.ownership,ownerPath=join(descriptor.directoryPath,descriptor.ownerFileName);
      const before=await readFile(ownerPath,'utf8');
      unpin=await denyOwnerUnlink(ownerPath,descriptor.directoryPath,true);
      await assert.rejects(readFile(ownerPath,'utf8'),'fixture must genuinely deny the owner read');
      assert.equal(await lock.verifyOwnership(),false,'UNKNOWN grants no live verification');
      assert.equal(await lock.release(),false);
      assert.equal(lock.custodyState,'RELEASE_UNRESOLVED');
      await unpin();unpin=null;
      assert.equal(await readFile(ownerPath,'utf8'),before);
      assert.equal(await lock.verifyOwnership(),true,'the original directory handle survived uncertainty');
      assert.equal(await lock.release(),true);
    } finally {if(unpin)await unpin();if(lock && lock.custodyState!=='RELEASED')await lock.release();await removePrivateLockFixture(root,'stephanos-lock-read-');}
  });

test('shared workspace operation lock exposes existing lock machinery only for lock paths', async () => {
  const refused = await acquireSharedWorkspaceOperationLock(
    process.cwd(),
    ['status', 'source-mutation-lease-current.json'],
  );
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'SHARED_WORKSPACE_OPERATION_LOCK_PATH_INVALID');
});

test('operation lock remains bound to the acquired directory after pathname replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-lock-identity-'));
  const segments = ['receipt-locks', 'dream-migration', 'migration.lock'];
  const lockPath = join(root, ...segments);
  const displacedPath = `${lockPath}.displaced`;
  try {
    const first = await acquireSharedWorkspaceOperationLock(root, segments);
    assert.equal(first.ok, true);
    assert.equal(await first.verifyOwnership(), true);
    await rename(lockPath, displacedPath);
    const second = await acquireSharedWorkspaceOperationLock(root, segments, {
      operationLockTimeoutMs: 50,
      operationLockRetryMs: 2,
    });
    assert.equal(second.ok, true, 'replacement pathname can be acquired only as a different inode');
    assert.equal(await first.verifyOwnership(), false);
    assert.equal(await first.release(), false);
    assert.equal(await second.verifyOwnership(), true);
    assert.equal(await second.release(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const BASE = {
  repository: 'Cheekyfellastef/stephan-os',
  issueNumber: 1568,
  branch: 'goal-1568-execution-receipts-v1',
  sourceHead: HEAD,
  workerId: 'github-first-worker',
  workerType: 'github-first',
  executionId: 'execution-1568',
  leaseKey: 'issue-1568',
  timestampUtc: '2026-07-20T10:00:00.000Z',
  heartbeatExpiresAtUtc: '2026-07-20T10:02:00.000Z',
  proofRefs: ['proof/execution-1568.json'],
  expectedNextAction: 'start implementation',
};
function receipt(overrides = {}) { return createExecutionReceipt({ ...BASE, ...overrides }); }
function queueBase(overrides = {}) {
  return createCodexQueueRecord({
    issueNumber: 1568,
    branch: BASE.branch,
    prompt: 'Implement the bounded execution receipt slice.',
    requestedProofCommands: ['node --test shared/agents/executionReceiptV1.test.mjs'],
    proofRequirements: { refs: BASE.proofRefs },
    integrationState: { automatedCodexDispatchProven: true },
    createdAt: BASE.timestampUtc,
    ...overrides,
  });
}
function transition(record, status, timestamp, input = {}) {
  const result = transitionCodexQueueRecord(record, status, { timestamp, ...input });
  assert.equal(result.valid, true, result.errors?.join(',') || result.error);
  return result.record;
}
async function appendInChildProcess(root, candidate) {
  const inputDirectory = join(root, 'child-inputs');
  const candidatePath = join(inputDirectory, `${candidate.receiptId}.json`);
  await mkdir(inputDirectory, { recursive: true });
  await writeFile(candidatePath, JSON.stringify(candidate));
  const worker = `
    const [root, candidatePath, repoRoot, moduleUrl] = process.argv.slice(1);
    const { readFile } = await import('node:fs/promises');
    const { appendExecutionReceipt } = await import(moduleUrl);
    const candidate = JSON.parse(await readFile(candidatePath, 'utf8'));
    const result = await appendExecutionReceipt(root, candidate, { repoRoot });
    process.stdout.write(JSON.stringify({ ok: result.ok, reason: result.reason }));
  `;
  const child = spawn(process.execPath, [
    '--input-type=module',
    '--eval',
    worker,
    root,
    candidatePath,
    resolve('.'),
    pathToFileURL(resolve('shared/agents/executionReceiptV1.mjs')).href,
  ], { cwd: resolve('.'), windowsHide: true });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const [exitCode] = await once(child, 'close');
  assert.equal(exitCode, 0, stderr);
  return JSON.parse(stdout);
}

async function waitForFile(path, timeoutMs = 5_000) {
  const startedAt = Date.now();
  while (true) {
    try {
      return await readFile(path, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      if (Date.now() - startedAt >= timeoutMs) throw new Error(`Timed out waiting for ${path}`);
      await delay(10);
    }
  }
}

async function waitForMtimeAdvance(path, baselineMtimeMs, timeoutMs = 1_000) {
  const startedAt = Date.now();
  while (true) {
    const current = await stat(path);
    if (current.mtimeMs > baselineMtimeMs) return current;
    if (Date.now() - startedAt >= timeoutMs) {
      throw new Error(`Timed out waiting for heartbeat mtime advance at ${path}`);
    }
    await delay(10);
  }
}

async function startHistoryLockWorker(root, { holdMs = 250, crash = false, staleLockMs = 45 } = {}) {
  const inputDirectory = join(root, 'history-lock-worker');
  const markerPath = join(inputDirectory, 'history.locked');
  await mkdir(inputDirectory, { recursive: true });
  const worker = `
    const [root, markerPath, repoRoot, receiptModuleUrl, holdMs, crash, staleLockMs] = process.argv.slice(1);
    const { writeFile } = await import('node:fs/promises');
    const { setTimeout: delay } = await import('node:timers/promises');
    const { acquireExecutionReceiptHistoryLock } = await import(receiptModuleUrl);
    const lock = await acquireExecutionReceiptHistoryLock(root, {
      repoRoot,
      executionReceiptHistoryStaleLockMs: Number(staleLockMs),
      executionReceiptHistoryLockHeartbeatMs: 5,
    });
    if (!lock.ok) {
      process.stdout.write(JSON.stringify({ ok: false, reason: lock.reason }));
      process.exit(2);
    }
    await writeFile(markerPath, JSON.stringify({ pid: process.pid }));
    if (crash === 'true') process.exit(17);
    await delay(Number(holdMs));
    const released = await lock.release();
    process.stdout.write(JSON.stringify({ ok: released, reason: 'EXECUTION_RECEIPT_HISTORY_LOCK_RELEASED' }));
  `;
  const child = spawn(process.execPath, [
    '--input-type=module',
    '--eval',
    worker,
    root,
    markerPath,
    resolve('.'),
    pathToFileURL(resolve('shared/agents/executionReceiptV1.mjs')).href,
    String(holdMs),
    String(crash),
    String(staleLockMs),
  ], { cwd: resolve('.'), windowsHide: true });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const completion = (async () => {
    const [exitCode] = await once(child, 'close');
    return Object.freeze({
      exitCode,
      stderr,
      result: stdout ? JSON.parse(stdout) : null,
    });
  })();
  return Object.freeze({ child, markerPath, completion });
}

// Core schema and transition safety.
test('canonical receipt validates and is exact-head bound', () => {
  const result = validateExecutionReceipt(receipt(), { repository: BASE.repository, issueNumber: 1568, expectedHead: HEAD });
  assert.equal(result.valid, true);
  assert.equal(validateExecutionReceipt(receipt(), { expectedHead: 'b'.repeat(40) }).refusalReason, 'head-mismatch');
});

test('unknown state and malformed identities fail closed', () => {
  const invalid = { ...receipt(), state: 'imagined', workerId: '../worker' };
  const result = validateExecutionReceipt(invalid);
  assert.equal(result.valid, false);
  assert.equal(result.errors.includes('invalid-worker-id'), true);
  assert.equal(result.errors.includes('invalid-state'), true);
});

test('proof references must contain normalized nonempty safe evidence', () => {
  for (const proofRefs of [[null], [''], ['   '], [null, '   ']]) {
    const invalid = { ...receipt(), proofRefs };
    const validation = validateExecutionReceipt(invalid);
    assert.equal(validation.valid, false);
    assert.equal(validation.refusalReason, 'missing-proof-refs');
    assert.equal(toSharedWorkspaceExecutionReceipt(invalid).ok, false);
  }
});

test('transition rejects out-of-order receipts and cross-repository mutation', () => {
  const first = receipt({ state: 'queued', sequence: 1, expectedNextAction: 'accept task' });
  const next = receipt({ state: 'accepted', sequence: 3, predecessorReceiptId: first.receiptId, repository: 'other/repo', timestampUtc: '2026-07-20T10:00:10.000Z' });
  const result = classifyExecutionReceiptTransition(first, next);
  assert.equal(result.accepted, false);
  assert.equal(result.errors.includes('repository-changed'), true);
  assert.equal(result.errors.includes('out-of-order-sequence'), true);
});

test('conflicting terminal states are rejected', () => {
  const completed = receipt({ state: 'completed', phase: 'done', sequence: 4, predecessorReceiptId: 'execution-1568-3', timestampUtc: '2026-07-20T10:03:00.000Z', expectedNextAction: '' });
  const failed = receipt({ state: 'failed', phase: 'failed', sequence: 5, predecessorReceiptId: completed.receiptId, timestampUtc: '2026-07-20T10:04:00.000Z', expectedNextAction: '' });
  const result = classifyExecutionReceiptTransition(completed, failed);
  assert.equal(result.accepted, false);
  assert.equal(result.errors.includes('conflicting-terminal-state'), true);
});

test('receipt-set classification validates every adjacent execution transition', () => {
  const first = receipt({ state: 'started', sequence: 1, expectedNextAction: 'continue work' });
  const fabricated = receipt({ state: 'completed', sequence: 3, predecessorReceiptId: 'fabricated-2', timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: '' });
  const result = classifyExecutionReceiptSet([first, fabricated]);
  assert.equal(result.finalVerdict, 'EXECUTION_RECEIPT_SET_BLOCKED');
  assert.equal(result.chainErrors.some((error) => error.includes('out-of-order-sequence')), true);
  assert.equal(result.chainErrors.some((error) => error.includes('predecessor-mismatch')), true);
});

test('duplicate active leases fail closed while one valid chain passes', () => {
  const one = receipt({ executionId: 'execution-a', receiptId: 'execution-a-1' });
  const same = receipt({ executionId: 'execution-a', receiptId: 'execution-a-2', sequence: 2, predecessorReceiptId: one.receiptId, state: 'accepted', timestampUtc: '2026-07-20T10:00:10.000Z' });
  const duplicate = receipt({ executionId: 'execution-b', receiptId: 'execution-b-1' });
  assert.equal(classifyExecutionReceiptSet([one, same]).finalVerdict, 'EXECUTION_RECEIPT_SET_PASS');
  assert.equal(classifyExecutionReceiptSet([one, same, duplicate]).finalVerdict, 'DUPLICATE_ACTIVE_EXECUTION_LEASE');
});

// Projection and persistence safety.
test('missing receipt projects UNKNOWN and expired heartbeat projects STALE', () => {
  assert.equal(projectExecutionReceipt(null).operationalState, 'UNKNOWN');
  const projection = projectExecutionReceipt(receipt(), { nowMs: Date.parse('2026-07-20T10:03:00.000Z') });
  assert.equal(projection.operationalState, 'STALE');
  assert.equal(projection.blocker, 'EXECUTION_HEARTBEAT_STALE');
  assert.match(renderExecutionReceiptStatus(receipt(), { nowMs: Date.parse('2026-07-20T10:01:00.000Z') }), /EXECUTION_STATE=QUEUED/);
});

test('Shared Workspace append, transition and idempotent replay preserve canonical truth', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-test-'));
  try {
    const first = receipt();
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).reason, 'EXECUTION_RECEIPT_APPENDED');
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).reason, 'EXECUTION_RECEIPT_ALREADY_APPENDED');
    const second = receipt({ state: 'accepted', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'start worker' });
    assert.equal((await appendExecutionReceipt(root, second, { repoRoot: resolve('.') })).ok, true);
    const current = await readCurrentExecutionReceipt(root, { executionId: first.executionId }, { repoRoot: resolve('.'), nowMs: Date.parse('2026-07-20T10:01:30.000Z') });
    assert.equal(current.ok, true);
    assert.equal(current.receipt.receiptId, second.receiptId);
    assert.equal(current.projection.operationalState, 'ACCEPTED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('receipt-set classification rejects sequence two physically preceding sequence one', () => {
  const first = receipt({ state: 'started', sequence: 1, expectedNextAction: 'continue work' });
  const second = receipt({
    state: 'progress',
    sequence: 2,
    predecessorReceiptId: first.receiptId,
    timestampUtc: '2026-07-20T10:01:00.000Z',
    expectedNextAction: 'continue work',
  });
  const result = classifyExecutionReceiptSet([second, first]);
  assert.equal(result.finalVerdict, 'EXECUTION_RECEIPT_SET_BLOCKED');
  assert.equal(result.chainErrors.includes(`${first.executionId}:sequence-must-start-at-1`), true);
  assert.equal(result.chainErrors.some((error) => error.includes('out-of-order-sequence')), true);
});

test('receipt-set classification rejects valid sequence numbers with backward timestamps', () => {
  const first = receipt({ state: 'queued', sequence: 1, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'accept task' });
  const second = receipt({ state: 'accepted', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:00:00.000Z', expectedNextAction: 'start worker' });
  const result = classifyExecutionReceiptSet([first, second]);
  assert.equal(result.finalVerdict, 'EXECUTION_RECEIPT_SET_BLOCKED');
  assert.equal(result.chainErrors.some((error) => error.includes('non-monotonic-timestamp')), true);
});

test('valid-looking predecessors cannot rescue a physically backward chain', () => {
  const first = receipt({ state: 'started', sequence: 1, expectedNextAction: 'continue work' });
  const second = receipt({ state: 'progress', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'continue work' });
  const result = classifyExecutionReceiptSet([second, first]);
  assert.equal(result.finalVerdict, 'EXECUTION_RECEIPT_SET_BLOCKED');
  assert.equal(result.chainErrors.some((error) => error.includes('predecessor-mismatch')), true);
});

test('durable-order validation rejects duplicate positions, predecessor breaks and terminal regressions', () => {
  const first = receipt({ state: 'started', sequence: 1, expectedNextAction: 'continue work' });
  const duplicate = receipt({ receiptId: 'execution-1568-duplicate', state: 'progress', sequence: 1, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'continue work' });
  const broken = receipt({ state: 'progress', sequence: 2, predecessorReceiptId: 'fabricated-predecessor', timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'continue work' });
  const completed = receipt({ state: 'completed', sequence: 1, expectedNextAction: '' });
  const terminalRegression = receipt({ state: 'progress', sequence: 2, predecessorReceiptId: completed.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'continue work' });

  assert.equal(classifyExecutionReceiptSet([first, duplicate]).chainErrors.some((error) => error.includes('duplicate-sequence-position')), true);
  assert.equal(classifyExecutionReceiptSet([first, broken]).chainErrors.some((error) => error.includes('predecessor-mismatch')), true);
  assert.equal(classifyExecutionReceiptSet([completed, terminalRegression]).chainErrors.some((error) => error.includes('conflicting-terminal-state')), true);
});

test('correctly ordered receipt chains continue to pass durable-order validation', () => {
  const first = receipt({ state: 'queued', sequence: 1, expectedNextAction: 'accept task' });
  const second = receipt({ state: 'accepted', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'start worker' });
  const third = receipt({ state: 'started', sequence: 3, predecessorReceiptId: second.receiptId, timestampUtc: '2026-07-20T10:02:00.000Z', heartbeatExpiresAtUtc: '2026-07-20T10:04:00.000Z', expectedNextAction: 'continue work' });
  assert.equal(classifyExecutionReceiptSet([first, second, third]).finalVerdict, 'EXECUTION_RECEIPT_SET_PASS');
});

test('idempotent replay repairs a missing current-by-lease projection', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-missing-current-'));
  const currentPath = join(root, 'receipts', `${BASE.leaseKey}.json`);
  try {
    const first = receipt();
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
    await rm(currentPath, { force: true });

    const replay = await appendExecutionReceipt(root, first, { repoRoot: resolve('.') });
    assert.equal(replay.ok, true);
    assert.equal(replay.reason, 'EXECUTION_RECEIPT_ALREADY_APPENDED');
    assert.equal(replay.current.repaired, true);
    const persisted = JSON.parse(await readFile(currentPath, 'utf8'));
    assert.deepEqual(persisted, toSharedWorkspaceExecutionReceipt(first).record);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('idempotent replay replaces a stale current-by-lease projection with canonical latest history', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-stale-current-'));
  const currentPath = join(root, 'receipts', `${BASE.leaseKey}.json`);
  try {
    const first = receipt();
    const second = receipt({
      state: 'accepted',
      sequence: 2,
      predecessorReceiptId: first.receiptId,
      timestampUtc: '2026-07-20T10:01:00.000Z',
      expectedNextAction: 'start worker',
    });
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
    assert.equal((await appendExecutionReceipt(root, second, { repoRoot: resolve('.') })).ok, true);
    await writeFile(currentPath, `${JSON.stringify(toSharedWorkspaceExecutionReceipt(first).record, null, 2)}\n`);

    const replay = await appendExecutionReceipt(root, first, { repoRoot: resolve('.') });
    assert.equal(replay.ok, true);
    assert.equal(replay.reason, 'EXECUTION_RECEIPT_ALREADY_APPENDED');
    assert.equal(replay.current.repaired, true);
    const persisted = JSON.parse(await readFile(currentPath, 'utf8'));
    assert.deepEqual(persisted, toSharedWorkspaceExecutionReceipt(second).record);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('sequence two physically preceding sequence one in durable JSONL fails closed to UNKNOWN', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-backward-jsonl-'));
  const historyPath = join(root, 'receipts', 'execution-receipts.jsonl');
  try {
    const first = receipt({ state: 'queued', sequence: 1, expectedNextAction: 'accept task' });
    const second = receipt({ state: 'accepted', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'start worker' });
    await mkdir(join(root, 'receipts'), { recursive: true });
    await writeFile(historyPath, `${JSON.stringify(toSharedWorkspaceExecutionReceipt(second).record)}\n${JSON.stringify(toSharedWorkspaceExecutionReceipt(first).record)}\n`);

    const current = await readCurrentExecutionReceipt(root, { leaseKey: first.leaseKey }, { repoRoot: resolve('.') });
    assert.equal(current.ok, false);
    assert.equal(current.reason, 'EXECUTION_RECEIPT_SET_BLOCKED');
    assert.equal(current.receipt, null);
    assert.equal(current.projection.operationalState, 'UNKNOWN');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('idempotent replay refuses to repair current projection from backward durable history', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-backward-replay-'));
  const historyPath = join(root, 'receipts', 'execution-receipts.jsonl');
  const currentPath = join(root, 'receipts', `${BASE.leaseKey}.json`);
  try {
    const first = receipt({ state: 'queued', sequence: 1, expectedNextAction: 'accept task' });
    const second = receipt({ state: 'accepted', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'start worker' });
    await mkdir(join(root, 'receipts'), { recursive: true });
    await writeFile(historyPath, `${JSON.stringify(toSharedWorkspaceExecutionReceipt(second).record)}\n${JSON.stringify(toSharedWorkspaceExecutionReceipt(first).record)}\n`);
    const sentinel = '{"sentinel":"do-not-repair-from-corruption"}\n';
    await writeFile(currentPath, sentinel);

    const history = await readExecutionReceiptHistory(root, { leaseKey: first.leaseKey }, { repoRoot: resolve('.') });
    assert.equal(history.ok, false);
    assert.equal(history.reason, 'EXECUTION_RECEIPT_SET_BLOCKED');
    const replay = await appendExecutionReceipt(root, first, { repoRoot: resolve('.') });
    assert.equal(replay.ok, false);
    assert.equal(replay.reason, 'EXECUTION_RECEIPT_SET_BLOCKED');
    assert.equal(await readFile(currentPath, 'utf8'), sentinel);
    const current = await readCurrentExecutionReceipt(root, { leaseKey: first.leaseKey }, { repoRoot: resolve('.') });
    assert.equal(current.projection.operationalState, 'UNKNOWN');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('persistence refuses a duplicate active execution before overwriting current state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-duplicate-'));
  try {
    const first = receipt({ executionId: 'execution-a', receiptId: 'execution-a-1' });
    const duplicate = receipt({ executionId: 'execution-b', receiptId: 'execution-b-1' });
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
    const result = await appendExecutionReceipt(root, duplicate, { repoRoot: resolve('.') });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'DUPLICATE_ACTIVE_EXECUTION_LEASE');
    const current = await readCurrentExecutionReceipt(root, { leaseKey: BASE.leaseKey }, { repoRoot: resolve('.') });
    assert.equal(current.receipt.executionId, 'execution-a');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('cross-process same-lease concurrency stress preserves one canonical active execution', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-concurrent-'));
  try {
    const workerCount = 12;
    const candidates = Array.from({ length: workerCount }, (_, index) => receipt({
      executionId: `execution-concurrent-${index}`,
      receiptId: `execution-concurrent-${index}-1`,
    }));
    const results = await Promise.all(candidates.map((candidate) => appendInChildProcess(root, candidate)));
    assert.equal(results.filter((result) => result.reason === 'EXECUTION_RECEIPT_APPENDED').length, 1);
    assert.equal(results.filter((result) => result.reason === 'DUPLICATE_ACTIVE_EXECUTION_LEASE').length, workerCount - 1);
    const current = await readCurrentExecutionReceipt(root, { leaseKey: BASE.leaseKey }, { repoRoot: resolve('.') });
    assert.equal(current.ok, true);
    assert.equal(current.receipts.length, 1);
    assert.equal(candidates.some((candidate) => candidate.executionId === current.receipt.executionId), true);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('cross-process different-lease shared-history stress keeps large JSONL records whole', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-shared-history-'));
  try {
    const workerCount = 8;
    const largeProofPayload = 'x'.repeat(1024 * 1024);
    const candidates = Array.from({ length: workerCount }, (_, index) => receipt({
      executionId: `execution-shared-history-${index}`,
      receiptId: `execution-shared-history-${index}-1`,
      leaseKey: `issue-1568-shared-history-${index}`,
      proofRefs: [`proof/${largeProofPayload}-${index}`],
    }));
    const results = await Promise.all(candidates.map((candidate) => appendInChildProcess(root, candidate)));
    assert.equal(results.filter((result) => result.reason === 'EXECUTION_RECEIPT_APPENDED').length, workerCount);

    const payload = await readFile(join(root, 'receipts', 'execution-receipts.jsonl'), 'utf8');
    const lines = payload.split('\n').filter(Boolean);
    assert.equal(lines.length, workerCount);
    const records = lines.map((line) => JSON.parse(line));
    assert.deepEqual(
      new Set(records.map((record) => record.executionReceipt.leaseKey)),
      new Set(candidates.map((candidate) => candidate.leaseKey)),
    );
    assert.equal(records.every((record) => record.executionReceipt.proofRefs[0].length > 1024 * 1024), true);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('same-lease lock has deterministic contention refusal and stale-lock recovery', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-stale-lock-'));
  const lockDirectory = join(root, 'receipt-locks');
  const lockPath = join(lockDirectory, `${BASE.leaseKey}.lock`);
  try {
    await mkdir(lockDirectory, { recursive: true });
    await writeFile(lockPath, `${JSON.stringify({ token: 'abandoned-lock' })}\n`);
    const blocked = await appendExecutionReceipt(root, receipt(), {
      repoRoot: resolve('.'),
      executionReceiptLockTimeoutMs: 0,
      executionReceiptStaleLockMs: 60_000,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'EXECUTION_RECEIPT_LEASE_LOCK_TIMEOUT');

    const staleTime = new Date(Date.now() - 60_000);
    await utimes(lockPath, staleTime, staleTime);
    const recovered = await appendExecutionReceipt(root, receipt(), {
      repoRoot: resolve('.'),
      executionReceiptLockTimeoutMs: 1_000,
      executionReceiptStaleLockMs: 1,
    });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.reason, 'EXECUTION_RECEIPT_APPENDED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('workspace history lock has deterministic contention refusal and stale-lock recovery', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-history-lock-'));
  const lockDirectory = join(root, 'receipt-locks', 'history');
  const lockPath = join(lockDirectory, 'execution-receipts.lock');
  try {
    await mkdir(lockDirectory, { recursive: true });
    await writeFile(lockPath, `${JSON.stringify({ token: 'abandoned-history-lock' })}\n`);
    const blocked = await appendExecutionReceipt(root, receipt(), {
      repoRoot: resolve('.'),
      executionReceiptHistoryLockTimeoutMs: 0,
      executionReceiptHistoryStaleLockMs: 60_000,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'EXECUTION_RECEIPT_HISTORY_LOCK_TIMEOUT');

    const staleTime = new Date(Date.now() - 60_000);
    await utimes(lockPath, staleTime, staleTime);
    const recovered = await appendExecutionReceipt(root, receipt(), {
      repoRoot: resolve('.'),
      executionReceiptHistoryLockTimeoutMs: 1_000,
      executionReceiptHistoryStaleLockMs: 1,
    });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.reason, 'EXECUTION_RECEIPT_APPENDED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('workspace history lock heartbeat renews an active owner beyond the stale timeout', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-history-heartbeat-'));
  const lockPath = join(root, 'receipt-locks', 'history', 'execution-receipts.lock');
  try {
    const worker = await startHistoryLockWorker(root, { holdMs: 2_000, staleLockMs: 45 });
    await waitForFile(worker.markerPath);
    const [ownerFileName] = await readdir(lockPath);
    const ownerPath = join(lockPath, ownerFileName);
    await delay(120);
    const before = await stat(ownerPath);
    const after = await waitForMtimeAdvance(ownerPath, before.mtimeMs, 1_000);
    assert.equal(after.mtimeMs > before.mtimeMs, true);
    const completion = await worker.completion;
    assert.equal(completion.exitCode, 0, completion.stderr);
    assert.equal(completion.result.reason, 'EXECUTION_RECEIPT_HISTORY_LOCK_RELEASED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('workspace history lock refuses a contender while the owner process is still alive', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-history-live-owner-'));
  try {
    const contender = receipt({ executionId: 'execution-live-contender', receiptId: 'execution-live-contender-1', leaseKey: 'issue-1568-live-contender' });
    const worker = await startHistoryLockWorker(root, { holdMs: 300, staleLockMs: 30 });
    await waitForFile(worker.markerPath);
    await delay(90);

    const blocked = await appendExecutionReceipt(root, contender, {
      repoRoot: resolve('.'),
      executionReceiptHistoryLockTimeoutMs: 60,
      executionReceiptHistoryLockRetryMs: 5,
      executionReceiptHistoryStaleLockMs: 30,
      executionReceiptHistoryLockHeartbeatMs: 5,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'EXECUTION_RECEIPT_HISTORY_LOCK_TIMEOUT');

    const completion = await worker.completion;
    assert.equal(completion.exitCode, 0, completion.stderr);
    assert.equal(completion.result.reason, 'EXECUTION_RECEIPT_HISTORY_LOCK_RELEASED');
    assert.equal((await appendExecutionReceipt(root, contender, { repoRoot: resolve('.') })).reason, 'EXECUTION_RECEIPT_APPENDED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('workspace history lock refuses expired ownership evidence while its process is alive', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-history-expired-live-owner-'));
  const lockPath = join(root, 'receipt-locks', 'history', 'execution-receipts.lock');
  const token = 'expired-live-owner';
  const ownerPath = join(lockPath, `owner-${token}.json`);
  try {
    await mkdir(lockPath, { recursive: true });
    await writeFile(ownerPath, `${JSON.stringify({
      schemaVersion: 'stephanos.execution-receipt-lock.v1',
      token,
      pid: process.pid,
      hostname: hostname().toLowerCase(),
      acquiredAtUtc: new Date(Date.now() - 60_000).toISOString(),
    })}\n`);
    const expiredTime = new Date(Date.now() - 60_000);
    await utimes(ownerPath, expiredTime, expiredTime);

    const blocked = await appendExecutionReceipt(root, receipt({ leaseKey: 'issue-1568-expired-live-owner' }), {
      repoRoot: resolve('.'),
      executionReceiptHistoryLockTimeoutMs: 0,
      executionReceiptHistoryStaleLockMs: 1,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'EXECUTION_RECEIPT_HISTORY_LOCK_TIMEOUT');
    assert.equal(JSON.parse(await readFile(ownerPath, 'utf8')).token, token);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('execution receipt locks recover after their owner process is proven dead', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-dead-owner-'));
  try {
    const candidate = receipt({ executionId: 'execution-dead-owner', receiptId: 'execution-dead-owner-1', leaseKey: 'issue-1568-dead-owner' });
    const worker = await startHistoryLockWorker(root, { crash: true, staleLockMs: 30 });
    await waitForFile(worker.markerPath);
    const completion = await worker.completion;
    assert.equal(completion.exitCode, 17, completion.stderr);

    const recovered = await appendExecutionReceipt(root, candidate, {
      repoRoot: resolve('.'),
      executionReceiptLockTimeoutMs: 1_000,
      executionReceiptHistoryLockTimeoutMs: 1_000,
      executionReceiptStaleLockMs: 30,
      executionReceiptHistoryStaleLockMs: 30,
      executionReceiptLockHeartbeatMs: 5,
      executionReceiptHistoryLockHeartbeatMs: 5,
    });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.reason, 'EXECUTION_RECEIPT_APPENDED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('an old lock owner cannot delete a newer owner lock during release', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-newer-owner-'));
  const lockPath = join(root, 'receipt-locks', 'history', 'execution-receipts.lock');
  const newerToken = 'newer-owner-token';
  const newerOwnerPath = join(lockPath, `owner-${newerToken}.json`);
  try {
    const oldOwner = await acquireExecutionReceiptHistoryLock(root, {
      repoRoot: resolve('.'),
      executionReceiptHistoryLockHeartbeatMs: 5,
    });
    assert.equal(oldOwner.ok, true);
    const [oldOwnerFileName] = await readdir(lockPath);
    await unlink(join(lockPath, oldOwnerFileName));
    await rmdir(lockPath);
    await mkdir(lockPath);
    await writeFile(newerOwnerPath, `${JSON.stringify({
      schemaVersion: 'stephanos.execution-receipt-lock.v1',
      token: newerToken,
      pid: process.pid,
      hostname: hostname().toLowerCase(),
      acquiredAtUtc: new Date().toISOString(),
    })}\n`);
    assert.equal(await oldOwner.release(), false);
    const newerOwner = JSON.parse(await readFile(newerOwnerPath, 'utf8'));
    assert.equal(newerOwner.token, newerToken);
    assert.deepEqual(await readdir(lockPath), [`owner-${newerToken}.json`]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('newest invalid receipt blocks current projection instead of falling back to older state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-invalid-latest-'));
  try {
    const first = receipt();
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
    const second = receipt({ state: 'accepted', sequence: 2, predecessorReceiptId: first.receiptId, timestampUtc: '2026-07-20T10:01:00.000Z', expectedNextAction: 'start worker' });
    const converted = toSharedWorkspaceExecutionReceipt(second);
    assert.equal(converted.ok, true);
    const poisoned = { ...converted.record, executionReceipt: { ...second, sourceHead: 'b'.repeat(40) } };
    await appendFile(join(root, 'receipts', 'execution-receipts.jsonl'), `${JSON.stringify(poisoned)}\n`);
    const current = await readCurrentExecutionReceipt(root, { executionId: first.executionId, expectedHead: HEAD }, { repoRoot: resolve('.') });
    assert.equal(current.ok, false);
    assert.equal(current.receipt, null);
    assert.equal(current.projection.operationalState, 'UNKNOWN');
    assert.equal(current.projection.blocker, 'head-mismatch');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('malformed nested execution identity is validated before identity filtering', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-invalid-nested-identity-'));
  try {
    const first = receipt();
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
    const second = receipt({
      state: 'accepted',
      sequence: 2,
      predecessorReceiptId: first.receiptId,
      timestampUtc: '2026-07-20T10:01:00.000Z',
      expectedNextAction: 'start worker',
    });
    const converted = toSharedWorkspaceExecutionReceipt(second);
    assert.equal(converted.ok, true);
    const poisoned = {
      ...converted.record,
      executionReceipt: { ...second, executionId: 'execution-poisoned' },
    };
    await appendFile(join(root, 'receipts', 'execution-receipts.jsonl'), `${JSON.stringify(poisoned)}\n`);
    const current = await readCurrentExecutionReceipt(
      root,
      { executionId: first.executionId, leaseKey: first.leaseKey },
      { repoRoot: resolve('.') },
    );
    assert.equal(current.ok, false);
    assert.equal(current.receipt, null);
    assert.equal(current.reason, 'DUPLICATE_ACTIVE_EXECUTION_LEASE');
    assert.equal(current.projection.operationalState, 'UNKNOWN');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('missing nested execution receipt blocks filtered reads instead of falling back', async () => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-missing-nested-'));
  try {
    const first = receipt();
    assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
    const second = receipt({
      state: 'accepted',
      sequence: 2,
      predecessorReceiptId: first.receiptId,
      timestampUtc: '2026-07-20T10:01:00.000Z',
      expectedNextAction: 'start worker',
    });
    const converted = toSharedWorkspaceExecutionReceipt(second);
    assert.equal(converted.ok, true);
    const { executionReceipt: _removed, ...poisoned } = converted.record;
    await appendFile(join(root, 'receipts', 'execution-receipts.jsonl'), `${JSON.stringify(poisoned)}\n`);
    const current = await readCurrentExecutionReceipt(
      root,
      { executionId: first.executionId, leaseKey: first.leaseKey },
      { repoRoot: resolve('.') },
    );
    assert.equal(current.ok, false);
    assert.equal(current.reason, 'unbounded-schema');
    assert.equal(current.receipt, null);
    assert.equal(current.projection.operationalState, 'UNKNOWN');
  } finally { await rm(root, { recursive: true, force: true }); }
});

// First producer adapter safety.
test('Codex dispatch queue adapter rejects invalid source evidence before projecting state', () => {
  const invalid = executionReceiptFromCodexQueueRecord({ jobId: 'partial', status: 'RUNNING' }, { repository: BASE.repository, sourceHead: HEAD });
  assert.equal(invalid, null);
});

test('Codex dispatch queue approval wait blocker wins over conflicting metadata', () => {
  const waiting = transition(
    queueBase({ integrationState: { automatedCodexDispatchProven: false } }),
    CODEX_QUEUE_STATUS.WAITING_OPERATOR_APPROVAL,
    '2026-07-20T10:00:01.000Z',
    { blockerMetadata: { reason: 'QUEUE_METADATA_BLOCKER' } },
  );
  const adapted = executionReceiptFromCodexQueueRecord(waiting, {
    repository: BASE.repository,
    sourceHead: HEAD,
    sequence: 1,
    blocker: 'CALLER_BLOCKER',
  });
  assert.equal(adapted.operatorActionRequired, true);
  assert.equal(adapted.blocker, 'WAITING_OPERATOR_APPROVAL');
  assert.equal(validateExecutionReceipt(adapted).valid, true);
});

test('Codex dispatch queue adapter accepts a canonical RUNNING record', () => {
  let queueRecord = queueBase();
  queueRecord = transition(queueRecord, CODEX_QUEUE_STATUS.WAITING_OPERATOR_APPROVAL, '2026-07-20T10:00:01.000Z');
  queueRecord = transition(queueRecord, CODEX_QUEUE_STATUS.READY_FOR_MANUAL_DISPATCH, '2026-07-20T10:00:02.000Z', { approvalReceipt: 'operator-approved-1568' });
  queueRecord = transition(queueRecord, CODEX_QUEUE_STATUS.DISPATCHED_MANUAL, '2026-07-20T10:00:03.000Z');
  queueRecord = transition(queueRecord, CODEX_QUEUE_STATUS.CLAIMED, '2026-07-20T10:00:04.000Z');
  queueRecord = transition(queueRecord, CODEX_QUEUE_STATUS.RUNNING, '2026-07-20T10:00:05.000Z');
  const adapted = executionReceiptFromCodexQueueRecord(queueRecord, { repository: BASE.repository, sourceHead: HEAD, sequence: 1, expectedNextAction: 'publish progress heartbeat' });
  assert.equal(adapted.state, 'started');
  assert.equal(validateExecutionReceipt(adapted).valid, true);
  assert.equal(buildExecutionWorkerAdapterContract().firstProducer, 'codex-dispatch-queue');
});

test('Codex queue BLOCKED remains terminal in the execution projection', () => {
  const blockedQueue = transition(queueBase(), CODEX_QUEUE_STATUS.BLOCKED, '2026-07-20T10:00:01.000Z', { blockerMetadata: { reason: 'capacity unavailable' } });
  const adapted = executionReceiptFromCodexQueueRecord(blockedQueue, { repository: BASE.repository, sourceHead: HEAD, sequence: 1 });
  assert.equal(adapted.state, 'failed');
  assert.equal(adapted.expectedNextAction, '');
  assert.equal(projectExecutionReceipt(adapted).operationalState, 'FAILED');
});
