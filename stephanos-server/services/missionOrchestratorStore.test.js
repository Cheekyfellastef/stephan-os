import test from 'node:test';
import assert from 'node:assert/strict';
import * as missionLockFs from 'node:fs/promises';
import { fstatSync, lstatSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  appendMissionEvent,
  createMissionRecord,
  listMissionRecords,
  readMissionRecord,
  resolveMissionOperationsSnapshotRoot,
  resolveMissionOrchestratorRoot,
  runWithMissionStatePrecondition,
} from './missionOrchestratorStore.js';

const base = {
  missionId: 'store-test-mission',
  operatorIntent: 'Implement and promote a bounded source change.',
  intendedOutcome: 'The change is merged and safely deployed.',
  missionKind: 'implementation',
  repository: 'Cheekyfellastef/stephan-os',
  repositoryRoot: 'C:\\repo',
  branch: 'openclaw/store-test-mission',
  worktreePath: 'C:\\worktrees\\store-test-mission',
  allowedFiles: ['shared/agents/**'],
  requiredEvidence: ['focused test output'],
  requiredTests: ['node --test focused.test.mjs'],
};

function proof(requirement, id) {
  return {
    receiptId: id,
    requirement,
    source: 'test-runner',
    evidenceType: 'command-output',
    verified: true,
    exitCode: 0,
  };
}

async function roots() {
  const parent = await mkdtemp(join(tmpdir(), 'mission-orchestrator-store-'));
  return {
    root: join(parent, 'state'),
    snapshotRoot: join(parent, 'proof', 'mission-operations'),
  };
}

async function append(rootOptions, missionId, eventId, eventType, fields = {}) {
  return appendMissionEvent(missionId, { eventId, eventType, ...fields }, rootOptions);
}

test('exhausted mission lock acquisition reports typed contention and preserves exact state and lock bytes', async () => {
  const options = await roots();
  await createMissionRecord(base, options);
  const lockPath = join(options.root, base.missionId + '.lock');
  const lockBytes = JSON.stringify({ pid: 51028, acquiredAt: '2026-10-24T19:46:38.712Z' }) + '\n';
  await writeFile(lockPath, lockBytes);
  const statePath = join(options.root, base.missionId + '.state.json');
  const stateBefore = await readFile(statePath, 'utf8');
  await assert.rejects(appendMissionEvent(base.missionId, {
    eventId: 'busy-lock-event-0001', eventType: 'MISSION_CANCELLED',
  }, options), error => error.code === 'MISSION_STATE_LOCK_BUSY'
    && error.missionId === base.missionId && error.message === 'Mission state lock is busy.');
  assert.equal(await readFile(lockPath, 'utf8'), lockBytes);
  assert.equal(await readFile(statePath, 'utf8'), stateBefore);
});

test('default roots live outside the repository under the Mission Runner directory', () => {
  const env = { USERPROFILE: 'C:\\Users\\Operator' };
  assert.match(resolveMissionOrchestratorRoot(env).replace(/\\/g, '/'), /OpenClaw-Standalone\/mission-runner\/orchestrator$/);
  assert.match(resolveMissionOperationsSnapshotRoot(env).replace(/\\/g, '/'), /OpenClaw-Standalone\/mission-runner\/proof\/mission-operations$/);
});

test('creates, lists, reads, and publishes an external mission record', async () => {
  const options = await roots();
  const created = await createMissionRecord(base, options);
  assert.equal(created.state.missionId, base.missionId);
  assert.equal(created.state.currentPhase, 'CREATE_WORKTREE');
  assert.equal(created.snapshot.published, true);
  const listed = await listMissionRecords(options);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].missionId, base.missionId);
  const read = await readMissionRecord(base.missionId, options);
  assert.equal(read.state.schemaVersion, 'stephanos.mission-orchestrator.v1');
  const snapshot = JSON.parse(await readFile(created.snapshot.path, 'utf8'));
  assert.equal(snapshot.schemaVersion, 'stephanos.mission-operations-snapshot.v1');
  assert.equal(snapshot.currentPhase, 'CREATE_WORKTREE');
});

test('event ids are single-use and duplicate delivery does not change state revision', async () => {
  const options = await roots();
  await createMissionRecord({
    ...base,
    missionId: 'runtime-store-test',
    operatorIntent: 'Inspect the live browser runtime.',
    intendedOutcome: 'Browser proof is collected.',
    missionKind: 'live-runtime-investigation',
    branch: 'openclaw/runtime-store-test',
    allowedFiles: [],
    requiredEvidence: ['browser proof'],
    requiredTests: [],
  }, options);
  const first = await append(options, 'runtime-store-test', 'dispatch-runtime-001', 'AGENT_DISPATCHED', { agentId: 'openclaw-standalone' });
  assert.equal(first.duplicate, false);
  assert.equal(first.state.dispatch.status, 'running');
  const duplicate = await append(options, 'runtime-store-test', 'dispatch-runtime-001', 'AGENT_DISPATCHED', { agentId: 'openclaw-standalone' });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.state.revision, first.state.revision);
});

test('conditional appends fail atomically without consuming the event id', async () => {
  const options = await roots();
  const missionId = 'conditional-append-test';
  const created = await createMissionRecord({
    ...base,
    missionId,
    branch: 'openclaw/conditional-append-test',
  }, options);
  const ready = await append(options, missionId, 'conditional-worktree', 'WORKTREE_READY', {
    worktreePath: base.worktreePath,
    clean: true,
    receipt: proof('isolated worktree', 'conditional-worktree-proof'),
  });

  const stale = await appendMissionEvent(missionId, {
    eventId: 'conditional-dispatch',
    eventType: 'AGENT_DISPATCHED',
    agentId: 'codex',
    expectedRevision: created.state.revision,
    expectedCurrentPhase: created.state.currentPhase,
  }, options);
  assert.equal(stale.preconditionFailed, true);
  assert.equal(stale.reason, 'MISSION_STATE_PRECONDITION_FAILED');
  assert.equal(stale.state.revision, ready.state.revision);
  assert.equal(stale.state.currentPhase, 'AGENT_IMPLEMENTATION');
  assert.equal(stale.state.dispatch.status, 'pending');

  const durable = await readMissionRecord(missionId, options);
  assert.equal(durable.state.revision, ready.state.revision);
  assert.equal(durable.state.dispatch.status, 'pending');
  assert.equal(durable.state.storeMetadata.processedEventIds.includes('conditional-dispatch'), false);

  const applied = await appendMissionEvent(missionId, {
    eventId: 'conditional-dispatch',
    eventType: 'AGENT_DISPATCHED',
    agentId: 'codex',
    expectedRevision: ready.state.revision,
    expectedCurrentPhase: ready.state.currentPhase,
  }, options);
  assert.equal(applied.preconditionFailed, undefined);
  assert.equal(applied.duplicate, false);
  assert.equal(applied.state.dispatch.status, 'running');
});

test('a guarded operation holds the mission lock until exact-state publication completes', async () => {
  const options = await roots();
  const missionId = 'guarded-operation-test';
  const created = await createMissionRecord({
    ...base,
    missionId,
    branch: 'openclaw/guarded-operation-test',
  }, options);
  let enterOperation;
  const operationEntered = new Promise((resolveEntered) => {
    enterOperation = resolveEntered;
  });
  let releaseOperation;
  const operationGate = new Promise((resolveRelease) => {
    releaseOperation = resolveRelease;
  });
  const guardedPromise = runWithMissionStatePrecondition(
    missionId,
    {
      expectedRevision: created.state.revision,
      expectedCurrentPhase: created.state.currentPhase,
    },
    async (state) => {
      enterOperation();
      await operationGate;
      return { revision: state.revision, phase: state.currentPhase };
    },
    options,
  );
  await operationEntered;

  let appendSettled = false;
  const appendPromise = append(options, missionId, 'guarded-worktree-ready', 'WORKTREE_READY', {
    worktreePath: base.worktreePath,
    clean: true,
    receipt: proof('isolated worktree', 'guarded-worktree-proof'),
  }).then((result) => {
    appendSettled = true;
    return result;
  });
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 20));
  assert.equal(appendSettled, false);

  releaseOperation();
  const guarded = await guardedPromise;
  assert.equal(guarded.preconditionFailed, false);
  assert.deepEqual(guarded.result, {
    revision: created.state.revision,
    phase: created.state.currentPhase,
  });
  const appended = await appendPromise;
  assert.equal(appended.state.currentPhase, 'AGENT_IMPLEMENTATION');
});

test('verified runtime evidence advances to complete and updates the Mission Operations snapshot', async () => {
  const options = await roots();
  const created = await createMissionRecord({
    ...base,
    missionId: 'runtime-complete-test',
    operatorIntent: 'Inspect the live runtime and collect browser proof.',
    intendedOutcome: 'Browser proof is deterministically recorded.',
    missionKind: 'live-runtime-investigation',
    branch: 'openclaw/runtime-complete-test',
    allowedFiles: [],
    requiredEvidence: ['browser proof'],
    requiredTests: [],
  }, options);
  await append(options, 'runtime-complete-test', 'dispatch-runtime-002', 'AGENT_DISPATCHED', { agentId: 'openclaw-standalone' });
  const completed = await append(options, 'runtime-complete-test', 'result-runtime-002', 'AGENT_RESULT_RECEIVED', {
    success: true,
    resultId: 'browser-result',
    changedFiles: [],
    receipt: proof('browser proof', 'browser-proof-receipt'),
  });
  assert.equal(completed.state.currentPhase, 'COMPLETE');
  const snapshot = JSON.parse(await readFile(created.snapshot.path, 'utf8'));
  assert.equal(snapshot.state, 'COMPLETE');
});

test('approval event log redacts the raw token while state keeps only its hash', async () => {
  const options = await roots();
  await createMissionRecord(base, options);
  await append(options, base.missionId, 'worktree-ready-001', 'WORKTREE_READY', { worktreePath: base.worktreePath, clean: true, receipt: proof('isolated worktree', 'worktree-proof') });
  await append(options, base.missionId, 'codex-dispatch-001', 'AGENT_DISPATCHED', { agentId: 'codex' });
  await append(options, base.missionId, 'codex-result-001', 'AGENT_RESULT_RECEIVED', { success: true, changedFiles: ['shared/agents/example.mjs'], receipt: proof('codex result', 'codex-proof') });
  await append(options, base.missionId, 'evidence-001', 'EVIDENCE_RECORDED', { receipts: [proof('focused test output', 'test-proof')] });
  await append(options, base.missionId, 'commit-001', 'GIT_OPERATION_COMPLETED', { operation: 'commit', commitSha: '1'.repeat(40), clean: true, receipt: proof('signed commit', 'commit-proof') });
  await append(options, base.missionId, 'push-001', 'GIT_OPERATION_COMPLETED', { operation: 'push', success: true, receipt: proof('signed push', 'push-proof') });
  await append(options, base.missionId, 'pr-open-001', 'PULL_REQUEST_OPENED', { prNumber: 1301, prUrl: 'https://github.com/Cheekyfellastef/stephan-os/pull/1301', headSha: '2'.repeat(40), mergeable: true, receipt: proof('open pull request', 'pr-proof') });
  await append(options, base.missionId, 'checks-001', 'PULL_REQUEST_CHECKS_UPDATED', { prNumber: 1301, headSha: '2'.repeat(40), prState: 'open', mergeable: true, checks: [{ name: 'Build', status: 'success', required: true }], receipt: proof('pull request checks', 'checks-proof') });
  const beforeApproval = await readMissionRecord(base.missionId, options);
  const approvalToken = beforeApproval.state.approval.requiredToken;
  const approved = await append(options, base.missionId, 'approval-001', 'OPERATOR_APPROVAL_RECORDED', { approvalToken });
  assert.equal(approved.state.currentPhase, 'MERGE_PULL_REQUEST');
  assert.match(approved.state.approval.suppliedTokenHash, /^[a-f0-9]{64}$/);
  const eventLog = await readFile(beforeApproval.eventPath, 'utf8');
  assert.equal(eventLog.includes(approvalToken), false);
  assert.match(eventLog, /\[REDACTED\]/);
});

const lockStorePath = new URL('./missionOrchestratorStore.js', import.meta.url);
async function loadMissionLockLifecycle(overrides = {}) {
  const source = await readFile(lockStorePath, 'utf8');
  const start = source.indexOf('function sameMissionLockIdentity(');
  const end = source.indexOf('function sanitizeEventForLog(', start);
  assert.ok(start >= 0 && end > start, 'test the existing private lock lifecycle exactly');
  const block = source.slice(start, end);
  const deps = { open: missionLockFs.open, lstat: missionLockFs.lstat, link: missionLockFs.link,
    unlink: missionLockFs.unlink, fstatSync, lstatSync, process, randomUUID, basename, LOCK_ATTEMPTS: 4, LOCK_DELAY_MS: 1,
    MISSION_STATE_LOCK_BUSY: 'MISSION_STATE_LOCK_BUSY', delay: async () => {}, ...overrides };
  return { ...runInNewContext(block + '\n;({acquireLock,releaseLock,observeOwnedMissionLockSynchronously})', deps), block };
}

test('ordinary post-open metadata write failures never expose a partial canonical mission lock', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mission-init-lock-failure-'));
  try {
    for (const code of ['ENOSPC','EIO','EEXIST']) {
      const lock = join(root, code + '.lock');
      let closeCount = 0, publishCount = 0;
      const { acquireLock } = await loadMissionLockLifecycle({
        open: async (...args) => {
          const file = await missionLockFs.open(...args);
          return { writeFile: async () => {
            await file.writeFile('{');
            throw Object.assign(new Error('fixture write failure'), { code });
          }, stat: (...args) => file.stat(...args), close: async () => { closeCount++; await file.close(); } };
        },
        link: async () => { publishCount++; assert.fail('an incomplete lock must never become canonical'); },
      });
      await assert.rejects(acquireLock(lock), error => error.code === code);
      assert.equal(publishCount, 0);
      assert.equal(closeCount, 1);
      assert.deepEqual(await missionLockFs.readdir(root), []);
      const real = await loadMissionLockLifecycle();
      const handle = await real.acquireLock(lock);
      const observed = JSON.parse(await readFile(lock, 'utf8'));
      assert.equal(observed.pid, process.pid);
      assert.ok(Number.isFinite(Date.parse(observed.acquiredAt)));
      assert.equal((await missionLockFs.lstat(lock)).nlink, 1);
      await real.releaseLock(handle, lock);
      assert.deepEqual(await missionLockFs.readdir(root), []);
    }
  } finally { await missionLockFs.rmdir(root); }
});

test('competing canonical lock is never replaced and unsupported atomic publish holds', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mission-init-lock-peer-'));
  const lock = join(root, 'shared.lock');
  try {
    const own = await loadMissionLockLifecycle();
    const first = await own.acquireLock(lock);
    const before = await readFile(lock, 'utf8');
    try {
      await assert.rejects(own.acquireLock(lock), error => error.code === 'MISSION_STATE_LOCK_BUSY');
      assert.equal(await readFile(lock, 'utf8'), before);
      assert.deepEqual(await missionLockFs.readdir(root), ['shared.lock']);
    } finally { await own.releaseLock(first, lock); }
    const notSupported = await loadMissionLockLifecycle({
      link: async () => { throw Object.assign(new Error('fixture mount has no hard links'), { code: 'ENOTSUP' }); },
    });
    await assert.rejects(notSupported.acquireLock(lock), error => error.code === 'MISSION_STATE_LOCK_ATOMIC_CREATE_UNAVAILABLE');
    assert.deepEqual(await missionLockFs.readdir(root), []);
  } finally { await missionLockFs.rmdir(root); }
});

test('process exit after create-only publication leaves complete metadata, never partial lock or automatic cleanup', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mission-init-lock-exit-'));
  const target = join(root, 'crashed.lock');
  try {
    const { block } = await loadMissionLockLifecycle();
    const child = spawnSync(process.execPath,['--input-type=module','-e',[
      "import {open, lstat, link as publish, unlink} from 'node:fs/promises';",
      "import {basename} from 'node:path'; import {randomUUID} from 'node:crypto';",
      "const LOCK_ATTEMPTS=4, LOCK_DELAY_MS=1, MISSION_STATE_LOCK_BUSY='MISSION_STATE_LOCK_BUSY', delay=async()=>{};",
      "const link=async (alias, canonical)=>{await publish(alias, canonical);process.exit(73);};",
      block,
      'await acquireLock(process.argv[1]);',
    ].join('\n'),target],{ encoding:'utf8',timeout:10000 });
    assert.equal(child.status, 73, child.stderr);
    const published = JSON.parse(await readFile(target, 'utf8'));
    assert.ok(Number.isSafeInteger(published.pid) && published.pid > 0);
    assert.ok(Number.isFinite(Date.parse(published.acquiredAt)));
    const own = await loadMissionLockLifecycle();
    await assert.rejects(own.acquireLock(target), error => error.code === 'MISSION_STATE_LOCK_BUSY');
    assert.deepEqual(JSON.parse(await readFile(target,'utf8')),published);
    const rows = await missionLockFs.readdir(root);
    assert.equal(rows.filter(f => f.startsWith('crashed.lock.prepare-')).length, 1);
    assert.equal(rows.length, 2);
    for (const name of rows) await missionLockFs.unlink(join(root, name)); // Fixture root only.
  } finally { await missionLockFs.rmdir(root); }
});

test('published lock with uncertain alias cleanup holds with complete evidence and is not granted', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mission-init-lock-ambiguous-'));
  const target = join(root, 'held.lock');
  try {
    const { acquireLock } = await loadMissionLockLifecycle({
      unlink: async () => { throw Object.assign(new Error('fixture alias cleanup unavailable'), { code: 'EIO' }); },
    });
    await assert.rejects(acquireLock(target), error => error.code === 'MISSION_STATE_LOCK_PUBLISHED_NOT_ADMITTED');
    const rows = await missionLockFs.readdir(root);
    assert.equal(rows.length, 2);
    const alias = rows.find(row => row.startsWith('held.lock.prepare-'));
    assert.ok(alias);
    const before = await readFile(target, 'utf8');
    assert.equal(JSON.parse(before).pid,process.pid);
    assert.equal(await readFile(join(root,alias),'utf8'),before);
    const contender = await loadMissionLockLifecycle();
    await assert.rejects(contender.acquireLock(target),error => error.code === 'MISSION_STATE_LOCK_BUSY');
    assert.equal(await readFile(target,'utf8'),before);
    await missionLockFs.unlink(target); // Fixture root only.
    await missionLockFs.unlink(join(root,alias));
  } finally { await missionLockFs.rmdir(root); }
});

test('mission precondition callback receives only live incumbent lock observation, retired after return',async t=>{
  const options=await roots();t.after(()=>missionLockFs.rm(join(options.root,'..'),{recursive:true,force:true}));
  await createMissionRecord(base,options);
  const statePath=join(options.root,base.missionId+'.state.json');
  const original=await readFile(statePath,'utf8');let retained;
  const result=await runWithMissionStatePrecondition(base.missionId,{expectedRevision:0},async (state,lock)=>{
    retained=lock;assert.equal(state.revision,0);assert.deepEqual(Object.keys(lock),['assertStillHeld','verifyStillHeld']);
    assert.equal(lock.assertStillHeld(),true);assert.equal(await lock.verifyStillHeld(),true);return 'observed';
  },options);
  assert.equal(result.result,'observed');assert.equal(retained.assertStillHeld(),false);assert.equal(await retained.verifyStillHeld(),false);
  assert.equal(await readFile(statePath,'utf8'),original);
  let called=false;
  const moved=await runWithMissionStatePrecondition(base.missionId,{expectedRevision:99},async()=>{called=true},options);
  assert.equal(moved.preconditionFailed,true);assert.equal(called,false);
});

test('mission observation refuses a replacement lock and existing release preserves foreign ownership',async t=>{
  const options=await roots();t.after(()=>missionLockFs.rm(join(options.root,'..'),{recursive:true,force:true}));
  await createMissionRecord(base,options);
  const lockPath=join(options.root,base.missionId+'.lock'),displaced=lockPath+'.displaced-fixture';
  const foreign=JSON.stringify({pid:99999,acquiredAt:'2026-10-24T00:00:00Z'})+'\n';let retained;
  await assert.rejects(runWithMissionStatePrecondition(base.missionId,{expectedRevision:0},async (_state,lock)=>{
    retained=lock;assert.equal(lock.assertStillHeld(),true);assert.equal(await lock.verifyStillHeld(),true);
    await missionLockFs.rename(lockPath,displaced);await writeFile(lockPath,foreign,{flag:'wx'});
    assert.equal(lock.assertStillHeld(),false);assert.equal(await lock.verifyStillHeld(),false);return null;
  },options),error=>error.code==='MISSION_STATE_LOCK_OWNERSHIP_UNPROVEN');
  assert.equal(retained.assertStillHeld(),false);assert.equal(await retained.verifyStillHeld(),false);
  assert.equal(await readFile(lockPath,'utf8'),foreign);
});

test('synchronous incumbent lock identity uses a real held fd, rejects closed fd, extra alias and reparse',async t=>{
  const root=await mkdtemp(join(tmpdir(),'mission-sync-observation-'));
  t.after(()=>missionLockFs.rm(root,{recursive:true,force:true}));
  const path=join(root,'owned.lock'), alias=join(root,'extra.lock');
  const {observeOwnedMissionLockSynchronously:observe}=await loadMissionLockLifecycle();
  const handle=await missionLockFs.open(path,'wx+');
  try {
    assert.equal(observe(handle,path),true);
    assert.equal(observe(handle,join(root,'missing.lock')),false);
    await missionLockFs.link(path,alias);
    assert.equal(observe(handle,path),false);
    await missionLockFs.unlink(alias);
    assert.equal(observe(handle,path),true);
    const directory=join(root,'directory'), reparse=join(root,'reparse');
    await missionLockFs.mkdir(directory);
    await missionLockFs.symlink(directory,reparse,'junction');
    assert.equal(observe(handle,reparse),false);
    assert.equal(observe(handle,path),true);
    const identity=fstatSync(handle.fd,{bigint:true});
    const simulatedBad=await loadMissionLockLifecycle({lstatSync:()=>({
      isFile:()=>true,isSymbolicLink:()=>true,ino:identity.ino,dev:identity.dev,nlink:identity.nlink})});
    assert.equal(simulatedBad.observeOwnedMissionLockSynchronously(handle,path),false);
  } finally { await handle.close(); }
  assert.equal(observe(handle,path),false);
});
