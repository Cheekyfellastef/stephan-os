import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { appendFile, chmod, lstat, mkdir, mkdtemp, open, opendir, readFile, readdir, realpath, rename, rm, rmdir, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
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
function receiptDiagnosticJson(value) {
  return JSON.stringify(value, (_key, item) => {
    if (!(item instanceof Error)) return item;
    const result = {};
    const name = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(item), 'name');
    if (name && Object.hasOwn(name, 'value')) result.name = name.value;
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item))) {
      if (Object.hasOwn(descriptor, 'value')) result[key] = descriptor.value;
    }
    return result;
  });
}
const RECEIPT_CHILD_OUTPUT_LIMIT = 1024 * 1024;
const RECEIPT_CHILD_RESULT_LIMIT = 1024 * 1024;
function receiptChildGroup(root, captureFullResults) {
  return { root, captureFullResults, attempts: [], retainedOutputBytes: 0, outputOverflow: false };
}
function observeReceiptTestChild(child, observation) {
  const closed = new Promise(resolveClose => child.once('close', (code, signal) => {
    observation.closeObserved = true; observation.exitCode = code; observation.signal = signal;
    observation.closedAtUtc = new Date().toISOString(); resolveClose();
  }));
  child.once('error', error => { observation.spawnError = error; });
  return closed;
}
async function readReceiptTestChildCapture(observation, candidatePath, fullRequested) {
  try {
    observation.summary = JSON.parse(observation.stdout);
    if (observation.summary?.schemaVersion !== 'stephanos.receipt-test-child.v1'
      || observation.summary.pid !== observation.pid) throw Error('CHILD_SUMMARY_BINDING');
    observation.ok = observation.summary.ok; observation.reason = observation.summary.reason;
    if (observation.summary.captureStatus === 'NOT_REQUESTED') {
      if (fullRequested || observation.ok !== true) throw Error('CHILD_FULL_RESULT_REQUIRED');
      return;
    }
    const resultPath = candidatePath + '.result.json'; // Derived locally; no child-selected file locator.
    const info = await lstat(resultPath);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > RECEIPT_CHILD_RESULT_LIMIT) throw Error('CHILD_RESULT_TYPE_OR_BOUND');
    const bytes = await readFile(resultPath);
    if (bytes.length !== observation.summary.resultBytes || bytes.length > RECEIPT_CHILD_RESULT_LIMIT
      || createHash('sha256').update(bytes).digest('hex') !== observation.summary.resultSha256) throw Error('CHILD_RESULT_BINDING');
    observation.fullResult = JSON.parse(bytes.toString('utf8'));
    observation.fullResultBound = observation.summary.captureStatus === 'COMPLETE'
      && observation.fullResult.schemaVersion === 'stephanos.receipt-test-child-result.v1'
      && observation.fullResult.pid === observation.pid
      && observation.fullResult.result?.ok === observation.ok && observation.fullResult.result?.reason === observation.reason;
  } catch (error) { observation.captureError = error; }
}
async function appendInChildProcess(root, candidate, group) {
  const observation = { index: group.attempts.length, receiptId: candidate.receiptId, startedAtUtc: new Date().toISOString(),
    processCreated: false, pid: null, closeObserved: false, exitCode: null, signal: null,
    stdoutBytes: 0, stderrBytes: 0, stdoutChunks: [], stderrChunks: [] };
  group.attempts.push(observation);
  let closed;
  try {
    const inputDirectory = join(root, 'child-inputs');
    const candidatePath = join(inputDirectory, `${candidate.receiptId}.json`);
    await mkdir(inputDirectory, { recursive: true });
    await writeFile(candidatePath, JSON.stringify(candidate));
    const worker = `
      const [root, candidatePath, repoRoot, moduleUrl, captureMode] = process.argv.slice(1);
      const { readFile, open } = await import('node:fs/promises');
      const { createHash } = await import('node:crypto');
      ${receiptDiagnosticJson.toString()}
      let result, thrown;
      try {
        const { appendExecutionReceipt } = await import(moduleUrl);
        const candidate = JSON.parse(await readFile(candidatePath, 'utf8'));
        result = await appendExecutionReceipt(root, candidate, { repoRoot });
      } catch (error) { thrown = error; process.exitCode = 1; }
      const summary = { schemaVersion: 'stephanos.receipt-test-child.v1', pid: process.pid,
        ok: result?.ok, reason: result?.reason, captureStatus: 'NOT_REQUESTED' };
      // The large-record success path deliberately never serializes the full result.
      if (captureMode === 'full' || thrown || result?.ok !== true) {
        let text;
        try {
          text = receiptDiagnosticJson({ schemaVersion: 'stephanos.receipt-test-child-result.v1', pid: process.pid, result, thrown });
          if (Buffer.byteLength(text) > ${RECEIPT_CHILD_RESULT_LIMIT}) {
            text = JSON.stringify({ captureStatus: 'UNKNOWN', diagnosticReason: 'FULL_RESULT_BOUND', observedBytes: Buffer.byteLength(text) });
            summary.captureStatus = 'UNKNOWN'; process.exitCode = 2;
          } else summary.captureStatus = 'COMPLETE';
        } catch (error) {
          text = receiptDiagnosticJson({ captureStatus: 'UNKNOWN', diagnosticReason: 'FULL_RESULT_SERIALIZATION', error });
          summary.captureStatus = 'UNKNOWN'; process.exitCode = 2;
        }
        const bytes = Buffer.from(text), file = await open(candidatePath + '.result.json', 'wx');
        try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
        summary.resultBytes = bytes.length;
        summary.resultSha256 = createHash('sha256').update(bytes).digest('hex');
      }
      process.stdout.write(JSON.stringify(summary));
    `;
    const child = spawn(process.execPath, ['--input-type=module', '--eval', worker, root, candidatePath,
      resolve('.'), pathToFileURL(resolve('shared/agents/executionReceiptV1.mjs')).href,
      group.captureFullResults ? 'full' : 'summary'], { cwd: resolve('.'), windowsHide: true });
    observation.pid = child.pid ?? null;
    observation.processCreated = typeof child.pid === 'number';
    closed = observeReceiptTestChild(child, observation);
    const receive = (kind, chunk) => {
      const bytes = Buffer.from(chunk); observation[`${kind}Bytes`] += bytes.length;
      if (group.retainedOutputBytes + bytes.length > RECEIPT_CHILD_OUTPUT_LIMIT) { group.outputOverflow = true; return; }
      group.retainedOutputBytes += bytes.length; observation[`${kind}Chunks`].push(bytes);
    };
    child.stdout?.on('data', chunk => receive('stdout', chunk));
    child.stderr?.on('data', chunk => receive('stderr', chunk));
    // A created child's error event is evidence only, never a substitute for close.
    await closed;
    observation.stdout = Buffer.concat(observation.stdoutChunks).toString('utf8');
    observation.stderr = Buffer.concat(observation.stderrChunks).toString('utf8');
    delete observation.stdoutChunks; delete observation.stderrChunks;
    await readReceiptTestChildCapture(observation, candidatePath, group.captureFullResults);
  } catch (error) { observation.helperError = error; }
  finally {
    // Setup/output failures must not settle a helper while its created child remains alive.
    if (closed && !observation.closeObserved) await closed;
  }
  return observation;
}
function receiptChildrenClosed(group) {
  return group.attempts.filter(item => item.processCreated).every(item => item.closeObserved);
}
function receiptConcurrencyCleanupEligible(group, passed, evidence) {
  return passed && receiptChildrenClosed(group) && evidence?.traceComplete === true
    && (!group.captureFullResults || evidence.canonicalObservationState === 'KNOWN');
}
async function receiptChildren(group, candidates) {
  const settled = await Promise.allSettled(candidates.map(candidate => appendInChildProcess(group.root, candidate, group)));
  return settled.map((item, index) => item.status === 'fulfilled' ? item.value : { index, helperError: item.reason });
}
function assertReceiptChildren(group, results, expectedCount) {
  assert.equal(group.attempts.length, expectedCount);
  assert.equal(group.outputOverflow, false, 'complete child output must remain inside its declared bound');
  for (const item of results) {
    assert.equal(item.processCreated, true, `worker ${item.index} was not created`);
    assert.equal(item.closeObserved, true, `worker ${item.index} close is unproven`);
    assert.equal(item.exitCode, 0, `worker ${item.index} nonzero exit; retained capture has details`);
    assert.equal(item.signal, null);
    assert.equal(item.spawnError, undefined); assert.equal(item.helperError, undefined); assert.equal(item.captureError, undefined);
    assert.equal(item.summary?.schemaVersion, 'stephanos.receipt-test-child.v1');
    assert.equal(item.summary?.pid, item.pid);
    if (group.captureFullResults || item.summary.captureStatus !== 'NOT_REQUESTED') assert.equal(item.fullResultBound, true, `worker ${item.index} full result is unproven`);
    else if (item.ok === true) {
      assert.equal(item.summary.captureStatus, 'NOT_REQUESTED');
      assert.ok(item.stdoutBytes < 4096, 'large-record success must keep small summary stdout');
    }
  }
}
async function receiptFixtureIdentity(root) {
  const physical = await realpath(root), temp = await realpath(tmpdir()), info = await lstat(root, { bigint: true });
  assert.equal(dirname(physical).toLowerCase(), temp.toLowerCase());
  assert.equal(info.isDirectory(), true); assert.equal(info.isSymbolicLink(), false);
  return { physical, temp, dev: String(info.dev), ino: String(info.ino) };
}
async function removeReceiptConcurrencyFixture(root, prefix, identity) {
  const current = await receiptFixtureIdentity(root);
  assert.deepEqual(current, identity, 'the original private fixture identity must survive before cleanup');
  assert.ok(basename(current.physical).startsWith(prefix));
  await removePrivateLockFixture(root, prefix);
}
const RECEIPT_SNAPSHOT_PER_FILE_LIMIT = 32 * 1024 * 1024;
function receiptSnapshotMode(includeContents) {
  return { mode: includeContents ? 'FULL_CONTENT' : 'DIGEST_ONLY',
    totalReadLimit: (includeContents ? 32 : 48) * 1024 * 1024,
    perFileLimit: RECEIPT_SNAPSHOT_PER_FILE_LIMIT,
    capacityBasis: includeContents ? 'Bounded same-lease raw evidence'
      : 'Fixed 8 workers x 1 MiB x 5 canonical copies (candidate + duplicate-proof JSONL/current) plus bounded metadata' };
}
function receiptSnapshotReadFits(fileBytes, observedBytes, limits) {
  return typeof fileBytes === 'bigint' && fileBytes >= 0n && Number.isSafeInteger(observedBytes)
    && observedBytes >= 0 && observedBytes <= limits.totalReadLimit
    && fileBytes <= BigInt(limits.perFileLimit) && fileBytes <= BigInt(limits.totalReadLimit - observedBytes);
}
async function receiptFixtureSnapshot(root, includeContents) {
  const identity = await receiptFixtureIdentity(root), files = [], issues = [];
  const limits = receiptSnapshotMode(includeContents);
  let totalBytes = 0;
  async function walk(directory, depth) {
    if (depth > 8) { issues.push('DEPTH_BOUND'); return; }
    const handle = await opendir(directory), names = [];
    try {
      while (true) {
        const entry = await handle.read(); if (!entry) break;
        if (files.length + names.length >= 512) { issues.push('ENTRY_BOUND'); return; }
        names.push(entry.name);
      }
    } finally { await handle.close(); }
    names.sort();
    for (const name of names) {
      if (files.length >= 512) { issues.push('ENTRY_BOUND'); return; }
      const file = join(directory, name), info = await lstat(file, { bigint: true });
      const row = { path: file.slice(identity.physical.length + 1), dev: String(info.dev), ino: String(info.ino),
        bytes: String(info.size), nlink: String(info.nlink), directory: info.isDirectory(), symbolicLink: info.isSymbolicLink() }; files.push(row);
      const physical = await realpath(file), fromRoot = relative(identity.physical, physical);
      if (row.symbolicLink || (!row.directory && !info.isFile()) || fromRoot.startsWith('..') || isAbsolute(fromRoot)) { issues.push('ENTRY_TYPE_OR_PATH'); continue; }
      if (row.directory) { await walk(file, depth + 1); continue; }
      if (info.nlink !== 1n || !receiptSnapshotReadFits(info.size, totalBytes, limits)) { issues.push('FILE_LINK_OR_BYTE_BOUND'); continue; }
      const bytes = await readFile(file); totalBytes += bytes.length;
      if (bytes.length > limits.perFileLimit || totalBytes > limits.totalReadLimit) { issues.push('BYTE_BOUND'); continue; }
      row.sha256 = createHash('sha256').update(bytes).digest('hex');
      if (includeContents) row.contentBase64 = bytes.toString('base64');
      const after = await lstat(file, { bigint: true });
      if (after.dev !== info.dev || after.ino !== info.ino || after.size !== info.size || after.isSymbolicLink()) issues.push('FILE_CHANGED');
    }
  }
  try { await walk(identity.physical, 0); } catch (error) { issues.push('SNAPSHOT_READ_FAILED'); files.push({ error }); }
  return { identity, ...limits, retainedContent: includeContents, complete: issues.length === 0, issues, totalBytes, files,
    identityScope: 'Node lstat/realpath observations; no general native reparse or ABA exclusion claim' };
}
async function captureReceiptConcurrency(root, group, results, leaseKey, fullState) {
  const closed = receiptChildrenClosed(group);
  const snapshot = closed ? await receiptFixtureSnapshot(root, fullState) : { complete: false, issues: ['CREATED_CHILD_CLOSE_UNPROVEN'] };
  let current, history;
  if (closed && fullState && snapshot.complete) {
    try { current = await readCurrentExecutionReceipt(root, { leaseKey }, { repoRoot: resolve('.') }); } catch (error) { current = { observation: 'UNKNOWN', error }; }
    try { history = await readExecutionReceiptHistory(root, { leaseKey }, { repoRoot: resolve('.') }); } catch (error) { history = { observation: 'UNKNOWN', error }; }
  }
  const directory = await mkdtemp(join(root, 'concurrency-observation-'));
  const canonicalObservationState = !fullState ? 'NOT_REQUESTED'
    : current?.ok === true && history?.ok === true ? 'KNOWN' : 'UNKNOWN';
  const traceComplete = closed && snapshot.complete && !group.outputOverflow;
  const payload = receiptDiagnosticJson({ sourceOnly: true, runtimeQualificationGranted: false,
    lifetimeScope: group.modelOnly ? 'MODEL_ONLY byte/event control, not OS or process execution evidence'
      : 'Declared fixed Node workers direct-child close only; outer owned Job terminal is separate',
    closed, traceComplete, canonicalObservationState, outputOverflow: group.outputOverflow,
    retainedOutputBytes: group.retainedOutputBytes, results, snapshot, current, history });
  const path = join(directory, 'observation.json'), bytes = Buffer.from(payload);
  const file = await open(path, 'wx');
  try { await file.writeFile(bytes.length <= 48 * 1024 * 1024 ? bytes : Buffer.from('{"observation":"UNKNOWN","reason":"ARTIFACT_BOUND"}\n')); await file.sync(); }
  finally { await file.close(); }
  const boundedTraceComplete = traceComplete && bytes.length <= 48 * 1024 * 1024;
  return { path, traceComplete: boundedTraceComplete, canonicalObservationState,
    complete: boundedTraceComplete && (!fullState || canonicalObservationState === 'KNOWN') };
}
function receiptConcurrencyFailureSummary(root, group, results) {
  // This formats advisory log tokens, never admissible API outcomes or a reason allowlist.
  const token = value => typeof value === 'string' && /^[A-Z][A-Z0-9_-]{0,95}$/.test(value) ? value : null;
  return JSON.stringify({ fixture: basename(root), retained: true, started: group.attempts.filter(item => item.processCreated).length,
    closed: group.attempts.filter(item => item.processCreated && item.closeObserved).length, outputOverflow: group.outputOverflow,
    results: results.map(item => ({ index: item.index, exitCode: item.exitCode, signal: item.signal,
      reasonToken: token(item.reason), captureErrorToken: token(item.captureError?.message),
      errorCodeTokens: [...new Set([item.spawnError?.code, item.helperError?.code, item.captureError?.code,
        item.fullResult?.thrown?.code, item.fullResult?.result?.errorCode, item.fullResult?.result?.leaseLock?.errorCode,
        item.fullResult?.result?.historyLock?.errorCode, item.fullResult?.result?.history?.errorCode,
        item.fullResult?.result?.current?.errorCode].map(token).filter(Boolean))] })) });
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

test('cross-process same-lease concurrency stress preserves one canonical active execution', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-concurrent-'));
  const identity = await receiptFixtureIdentity(root), group = receiptChildGroup(root, true);
  let results = [], passed = false, captured = false, evidence;
  try {
    const workerCount = 12;
    const candidates = Array.from({ length: workerCount }, (_, index) => receipt({
      executionId: `execution-concurrent-${index}`,
      receiptId: `execution-concurrent-${index}-1`,
    }));
    results = await receiptChildren(group, candidates);
    evidence = await captureReceiptConcurrency(root, group, results, BASE.leaseKey, true);
    captured = true;
    assert.equal(evidence.traceComplete, true, 'complete private evidence must precede cardinality assertions');
    assert.equal(evidence.canonicalObservationState, 'KNOWN', 'a later read cannot erase before-assertion UNKNOWN');
    assertReceiptChildren(group, results, workerCount);
    assert.equal(results.filter((result) => result.reason === 'EXECUTION_RECEIPT_APPENDED').length, 1);
    assert.equal(results.filter((result) => result.reason === 'DUPLICATE_ACTIVE_EXECUTION_LEASE').length, workerCount - 1);
    const current = await readCurrentExecutionReceipt(root, { leaseKey: BASE.leaseKey }, { repoRoot: resolve('.') });
    assert.equal(current.ok, true);
    assert.equal(current.receipts.length, 1);
    assert.equal(candidates.some((candidate) => candidate.executionId === current.receipt.executionId), true);
    passed = true;
  } catch (error) {
    if (!captured) {
      try { await captureReceiptConcurrency(root, group, results, BASE.leaseKey, true); }
      catch { t.diagnostic('Private receipt evidence capture is UNKNOWN; original fixture is retained.'); }
    }
    t.diagnostic(receiptConcurrencyFailureSummary(root, group, results));
    throw error;
  } finally {
    if (receiptConcurrencyCleanupEligible(group, passed, evidence)) await removeReceiptConcurrencyFixture(root, 'execution-receipt-concurrent-', identity);
  }
});

test('cross-process different-lease shared-history stress keeps large JSONL records whole', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-shared-history-'));
  const identity = await receiptFixtureIdentity(root), group = receiptChildGroup(root, false);
  let results = [], passed = false, captured = false, evidence;
  try {
    const workerCount = 8;
    const largeProofPayload = 'x'.repeat(1024 * 1024);
    const candidates = Array.from({ length: workerCount }, (_, index) => receipt({
      executionId: `execution-shared-history-${index}`,
      receiptId: `execution-shared-history-${index}-1`,
      leaseKey: `issue-1568-shared-history-${index}`,
      proofRefs: [`proof/${largeProofPayload}-${index}`],
    }));
    results = await receiptChildren(group, candidates);
    evidence = await captureReceiptConcurrency(root, group, results, null, false);
    captured = true;
    assert.equal(evidence.traceComplete, true, 'bounded private evidence must precede cardinality assertions');
    assert.equal(evidence.canonicalObservationState, 'NOT_REQUESTED');
    assertReceiptChildren(group, results, workerCount);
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
    passed = true;
  } catch (error) {
    if (!captured) {
      try { await captureReceiptConcurrency(root, group, results, null, false); }
      catch { t.diagnostic('Private receipt evidence capture is UNKNOWN; original fixture is retained.'); }
    }
    t.diagnostic(receiptConcurrencyFailureSummary(root, group, results));
    throw error;
  } finally {
    if (receiptConcurrencyCleanupEligible(group, passed, evidence)) await removeReceiptConcurrencyFixture(root, 'execution-receipt-shared-history-', identity);
  }
});

test('MODEL_ONLY a child error event cannot settle the shared observer before actual close', async () => {
  const child = new EventEmitter();
  const observation = { processCreated: true, closeObserved: false, pid: 7 };
  const group = receiptChildGroup('MODEL_ONLY_NO_FILESYSTEM', true); group.modelOnly = true; group.attempts.push(observation);
  let settled = false;
  const closed = observeReceiptTestChild(child, observation).then(() => { settled = true; });
  child.emit('error', Object.assign(new Error('MODEL_ONLY_ERROR_BEFORE_CLOSE'), { code: 'MODEL_ONLY' }));
  await Promise.resolve();
  assert.equal(settled, false); assert.equal(observation.closeObserved, false);
  assert.equal(receiptChildrenClosed(group), false);
  assert.equal(receiptConcurrencyCleanupEligible(group, true, { traceComplete: true, canonicalObservationState: 'KNOWN' }), false);
  child.emit('close', 0, null); await closed;
  assert.equal(settled, true); assert.equal(observation.closeObserved, true);
  assert.equal(observation.spawnError.code, 'MODEL_ONLY');
});

test('MODEL_ONLY malformed, PID, digest and bound capture failures use the shared reader and retain private evidence', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-capture-negative-'));
  const input = join(root, 'child-inputs'); await mkdir(input);
  for (const [index, mode] of ['malformed', 'pid', 'digest', 'bound'].entries()) {
    const candidatePath = join(input, `model-${index}.json`);
    const payload = mode === 'bound' ? Buffer.alloc(RECEIPT_CHILD_RESULT_LIMIT + 1, 120)
      : Buffer.from(JSON.stringify({ schemaVersion: 'stephanos.receipt-test-child-result.v1', pid: 7,
        result: { ok: false, reason: 'MODEL_ONLY_CAPTURE' } }));
    await writeFile(candidatePath + '.result.json', payload);
    const summary = { schemaVersion: 'stephanos.receipt-test-child.v1', pid: mode === 'pid' ? 8 : 7,
      ok: false, reason: 'MODEL_ONLY_CAPTURE', captureStatus: 'COMPLETE', resultBytes: payload.length,
      resultSha256: mode === 'digest' ? '0'.repeat(64) : createHash('sha256').update(payload).digest('hex') };
    const observation = { index, modelOnly: true, processCreated: true, pid: 7, closeObserved: true, exitCode: 0,
      signal: null, stdoutBytes: 0, stderrBytes: 0, stderr: '', stdout: mode === 'malformed' ? '{' : JSON.stringify(summary) };
    const group = receiptChildGroup(root, true); group.modelOnly = true; group.attempts.push(observation);
    await readReceiptTestChildCapture(observation, candidatePath, true);
    const evidence = await captureReceiptConcurrency(root, group, [observation], BASE.leaseKey, false);
    assert.equal(evidence.traceComplete, true); assert.equal(evidence.canonicalObservationState, 'NOT_REQUESTED');
    assert.ok(observation.captureError instanceof Error);
    assert.throws(() => assertReceiptChildren(group, [observation], 1));
    assert.equal(receiptConcurrencyCleanupEligible(group, false, evidence), false);
    assert.equal((await lstat(root)).isDirectory(), true);
  }
  // These expected failure estates are deliberately retained, not evidence of a real child or kernel event.
  t.diagnostic(`MODEL_ONLY capture controls retained private estate ${basename(root)}`);
});

test('a before-assert canonical UNKNOWN remains ineligible for cleanup after a later actual KNOWN read', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-observation-unknown-'));
  const first = receipt({ executionId: 'observation-unknown', receiptId: 'observation-unknown-1' });
  assert.equal((await appendExecutionReceipt(root, first, { repoRoot: resolve('.') })).ok, true);
  const path = join(root, 'receipts', 'execution-receipts.jsonl'), original = await readFile(path);
  await writeFile(path, '{invalid-history\n');
  const group = receiptChildGroup(root, true);
  const evidence = await captureReceiptConcurrency(root, group, [], BASE.leaseKey, true);
  assert.equal(evidence.traceComplete, true); assert.equal(evidence.canonicalObservationState, 'UNKNOWN');
  assert.equal(evidence.complete, false);
  const persisted = JSON.parse(await readFile(evidence.path, 'utf8'));
  assert.equal(persisted.canonicalObservationState, 'UNKNOWN');
  assert.equal(persisted.current.ok, false); assert.equal(persisted.history.ok, false);
  await writeFile(path, original);
  const later = await readCurrentExecutionReceipt(root, { leaseKey: BASE.leaseKey }, { repoRoot: resolve('.') });
  assert.equal(later.ok, true);
  assert.equal(receiptConcurrencyCleanupEligible(group, true, evidence), false);
  assert.equal((await lstat(root)).isDirectory(), true);
  t.diagnostic(`Private before-read UNKNOWN retained despite later KNOWN: ${basename(root)}`);
});

test('snapshot modes preserve per-file and aggregate boundaries and retain overflow evidence', async (t) => {
  const full = receiptSnapshotMode(true), digest = receiptSnapshotMode(false), MiB = 1024 * 1024;
  assert.equal(full.mode, 'FULL_CONTENT'); assert.equal(full.totalReadLimit, 32 * MiB);
  assert.equal(digest.mode, 'DIGEST_ONLY'); assert.equal(digest.totalReadLimit, 48 * MiB);
  for (const limits of [full, digest]) {
    assert.equal(limits.perFileLimit, 32 * MiB);
    assert.equal(receiptSnapshotReadFits(BigInt(32 * MiB), 0, limits), true);
    assert.equal(receiptSnapshotReadFits(BigInt(32 * MiB + 1), 0, limits), false);
    assert.equal(receiptSnapshotReadFits(1n, limits.totalReadLimit - 1, limits), true);
    assert.equal(receiptSnapshotReadFits(2n, limits.totalReadLimit - 1, limits), false);
    assert.equal(receiptSnapshotReadFits(0n, limits.totalReadLimit + 1, limits), false);
  }
  const root = await mkdtemp(join(tmpdir(), 'execution-receipt-snapshot-overflow-'));
  const oversized = await open(join(root, 'per-file-overflow.bin'), 'wx');
  try { await oversized.truncate(32 * MiB + 1); } finally { await oversized.close(); }
  const group = receiptChildGroup(root, false);
  const evidence = await captureReceiptConcurrency(root, group, [], null, false);
  assert.equal(evidence.traceComplete, false); assert.equal(evidence.complete, false);
  assert.equal(receiptConcurrencyCleanupEligible(group, true, evidence), false);
  const persisted = JSON.parse(await readFile(evidence.path, 'utf8'));
  assert.equal(persisted.snapshot.mode, 'DIGEST_ONLY'); assert.equal(persisted.snapshot.totalReadLimit, 48 * MiB);
  assert.equal(persisted.snapshot.perFileLimit, 32 * MiB); assert.equal(persisted.snapshot.retainedContent, false);
  assert.equal(persisted.snapshot.totalBytes, 0); assert.ok(persisted.snapshot.issues.includes('FILE_LINK_OR_BYTE_BOUND'));
  assert.equal(persisted.snapshot.files.some(file => Object.hasOwn(file, 'contentBase64')), false);
  assert.equal((await lstat(root)).isDirectory(), true);
  t.diagnostic(`Private snapshot overflow retained without reading file content: ${basename(root)}`);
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
