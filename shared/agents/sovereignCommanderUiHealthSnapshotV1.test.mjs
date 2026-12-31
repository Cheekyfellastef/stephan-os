import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { CANONICAL_MAILBOX_ISSUE } from './canonicalMailboxAuthorityV1.mjs';
import { validateSovereignCommanderRemoteCommandShape, executeSovereignCommanderRemoteOnBattleBridge } from './sovereignCommanderRemoteMailboxV1.mjs';
import { serializeBoundedReceiptJson } from '../../scripts/battle-bridge-github-command-mailbox.mjs';

const ROOT = path.resolve('ui-health-test-root');
const HEAD = 'a'.repeat(40);
const COMMAND = Object.freeze({
  schemaVersion: 'stephanos.battle-bridge-github-command.v1', requestId: 'ui-health-observation-test',
  operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION', repository: 'Cheekyfellastef/stephan-os',
  issueNumber: CANONICAL_MAILBOX_ISSUE, branch: 'main', operatorApproval: 'operator-approved',
  expectedHead: HEAD, expiresAt: '2026-12-15T00:00:00.000Z', remoteAction: 'ui-health-snapshot',
});
const collectorModule = () => import('./sovereignCommanderUiHealthSnapshotV1.mjs');
const body = (patch = {}) => ({
  service: 'stephanos-dist-server', port: 4173, staticRootPath: ROOT,
  distMountPath: '/apps/stephanos/dist/',
  runtimeUrl: 'http://127.0.0.1:4173/apps/stephanos/dist/',
  runtimeIndexUrl: 'http://127.0.0.1:4173/apps/stephanos/dist/index.html',
  launcherShellUrl: 'http://127.0.0.1:4173/', healthUrl: 'http://127.0.0.1:4173/__stephanos/health',
  ok: false, runtimeBuildCurrent: false, buildFreshness: 'STALE', blocker: 'SERVED_BUILD_SOURCE_MISMATCH',
  distEntryExists: true, distMetadataExists: true,
  gitCommit: 'b'.repeat(40), runtimeMarker: 'private-marker', buildTimestamp: '2026-12-14T21:00:00.000Z',
  sourceFingerprint: 'c'.repeat(64),
  launcherStatus: { secret: 'must-not-appear' }, credentials: 'must-not-appear', ...patch,
});

function transport(health = {}, dist = {}) {
  const calls = [];
  const requestFn = (options, callback) => {
    const spec = options.path === '/__stephanos/health' ? health : dist;
    const req = new EventEmitter();
    const res = new EventEmitter();
    const call = { options, requestDestroyed: false, responseDestroyed: false, bytesEmitted: 0 };
    calls.push(call);
    req.destroy = () => { call.requestDestroyed = true; spec.beforeRequestDestroy?.(); };
    res.destroy = () => { call.responseDestroyed = true; };
    req.end = () => queueMicrotask(() => {
      if (spec.networkError) { req.emit('error', new Error('private-network-detail')); return; }
      if (spec.stallBeforeHeaders) return;
      spec.beforeHeaders?.();
      res.statusCode = spec.status ?? 503;
      res.headers = spec.headers || {};
      callback(res);
      if (call.responseDestroyed || spec.stallBody) return;
      const chunks = spec.chunks || [Buffer.from(spec.text ?? JSON.stringify(body()))];
      for (const chunk of chunks) {
        if (call.responseDestroyed) break;
        spec.beforeChunk?.();
        call.bytesEmitted += chunk.length;
        res.emit('data', chunk);
      }
      if (!call.responseDestroyed) { spec.beforeEnd?.(); res.emit('end'); }
    });
    return req;
  };
  return { requestFn, calls };
}

async function collect(health, dist) {
  const io = transport(health, dist);
  const { collectUiHealthSnapshotV1 } = await collectorModule();
  const result = await collectUiHealthSnapshotV1({ requestFn: io.requestFn, repositoryRoot: ROOT });
  const { projectUiHealthSnapshotV1 } = await import('./sovereignCommanderRemoteMailboxV1.mjs');
  assert.notEqual(result, null);
  assert.deepEqual(projectUiHealthSnapshotV1(result), result, 'the already packaged public projector preserves the exact closed observation');
  return { result, calls: io.calls };
}

test('fixed health observation retains actual unhealthy HTTP 503 and closed metadata facts', async () => {
  const { result, calls } = await collect({}, { status: 503 });
  assert.equal(result.healthHttpStatus, 503);
  assert.equal(result.distHttpStatus, 503);
  assert.equal(result.healthOutcome, 'OBSERVED');
  assert.equal(result.canonicalIdentity, true);
  assert.equal(result.buildFreshness, 'STALE');
  assert.equal(result.blocker, 'SERVED_BUILD_SOURCE_MISMATCH');
  assert.equal(result.reportedOk, false);
  assert.equal(result.runtimeMarkerPresent, true);
  assert.equal(result.runtimeCustodyProven, false);
  assert.equal(result.readinessProven, false);
  assert.equal(result.runtimeMutationAllowed, false);
  const output = JSON.stringify(result);
  for (const secret of [ROOT, 'http://', 'private-marker', 'must-not-appear', 'credentials', 'launcherStatus']) {
    assert.equal(output.includes(secret), false);
  }
  assert.deepEqual(calls.map((call) => call.options.path), ['/__stephanos/health', '/apps/stephanos/dist/']);
  for (const call of calls) {
    assert.equal(call.options.hostname, '127.0.0.1');
    assert.equal(call.options.port, 4173);
    assert.equal(call.options.method, 'GET');
    assert.equal(call.options.agent, false);
    assert.equal(call.options.maxHeaderSize, 8192);
    assert.equal(call.requestDestroyed, true);
    assert.equal(call.responseDestroyed, true);
    assert.equal(Object.hasOwn(call.options.headers, 'authorization'), false);
  }
  assert.equal(calls[1].bytesEmitted, 0, 'dist body is cancelled at headers');
});

test('health status stays independent of current-build body claims', async () => {
  const current = body({ ok: true, runtimeBuildCurrent: true, buildFreshness: 'CURRENT', blocker: '' });
  const { result } = await collect({ status: 503, text: JSON.stringify(current) }, { status: 200 });
  assert.equal(result.healthHttpStatus, 503);
  assert.equal(result.reportedOk, true);
  assert.equal(result.buildFreshness, 'CURRENT');
  assert.equal(result.blocker, 'NONE');
  assert.equal(result.readinessProven, false);
});

test('fixed observer reports malformed JSON, invalid UTF8, oversize and redirects without private output', async () => {
  for (const [health, outcome] of [
    [{ text: '{"secret":"must-not-appear",' }, 'MALFORMED'],
    [{ text: '[]' }, 'MALFORMED'],
    [{ chunks: [Buffer.from([0xff, 0xfe])] }, 'MALFORMED'],
    [{ headers: { 'content-length': '65537' } }, 'BODY_LIMIT_EXCEEDED'],
    [{ chunks: [Buffer.alloc(65536), Buffer.from('x')] }, 'BODY_LIMIT_EXCEEDED'],
    [{ status: 302, headers: { location: 'http://private-target/' } }, 'REDIRECT_REFUSED'],
    [{ networkError: true }, 'NETWORK_ERROR'],
  ]) {
    const { result, calls } = await collect(health, { status: 200 });
    assert.equal(result.healthOutcome, outcome);
    assert.equal(result.canonicalIdentity, null);
    assert.equal(result.buildFreshness, null);
    assert.equal(result.runtimeCustodyProven, false);
    assert.equal(calls.length, 2, 'no follow-up or redirect request');
    assert.equal(JSON.stringify(result).includes('private-network-detail'), false);
    assert.equal(JSON.stringify(result).includes('private-target'), false);
  }
});

test('fixed observer keeps missing and noncanonical identity distinct from proof', async () => {
  for (const patch of [
    { service: 'foreign-server' }, { port: 5173 }, { staticRootPath: path.resolve('other-root') },
    { distMountPath: '/' }, { runtimeUrl: 'http://127.0.0.1:4173/' }, { launcherShellUrl: 'http://foreign/' },
    { healthUrl: null },
  ]) {
    const { result } = await collect({ status: 200, text: JSON.stringify(body(patch)) }, { status: 200 });
    assert.equal(result.healthOutcome, 'NONCANONICAL');
    assert.notEqual(result.canonicalIdentity, true);
    assert.equal(result.readinessProven, false);
    assert.equal(result.distHttpStatus, 200);
  }
  const { result } = await collect({ text: JSON.stringify(body({ blocker: 'private-error-detail', buildFreshness: 'private-state' })) });
  assert.equal(result.blocker, 'UNRECOGNIZED');
  assert.equal(result.buildFreshness, null);
  assert.equal(JSON.stringify(result).includes('private-error-detail'), false);
});

test('absolute deadlines cover stalled headers and stalled bodies and close both requests', { timeout: 8000 }, async () => {
  const { result, calls } = await collect({ stallBody: true }, { stallBeforeHeaders: true });
  assert.equal(result.healthOutcome, 'TIMEOUT');
  assert.equal(result.healthHttpStatus, 503, 'status already observed before the body stalled');
  assert.equal(result.distOutcome, 'TIMEOUT');
  assert.equal(result.distHttpStatus, null);
  assert.equal(result.canonicalIdentity, null);
  assert.equal(calls.every((call) => call.requestDestroyed), true);
  assert.equal(calls[0].responseDestroyed, true);
});

test('fixed observer refuses nonidentity Content-Encoding before any body classification', async () => {
  for (const encoding of ['gzip', 'br', 'gzip, identity', '', ['identity']]) {
    const { result, calls } = await collect({
      status: 200, headers: { 'content-encoding': encoding }, text: JSON.stringify(body()),
    }, { status: 200 });
    assert.equal(result.healthHttpStatus, 200);
    assert.equal(result.healthOutcome, 'UNEXPECTED_PROTOCOL');
    assert.equal(result.canonicalIdentity, null);
    assert.equal(result.buildFreshness, null);
    assert.equal(calls[0].bytesEmitted, 0, 'even canonical plain JSON cannot satisfy a compressed declaration');
  }
  for (const headers of [{}, { 'content-encoding': 'identity' }]) {
    const { result } = await collect({ headers }, { status: 200, headers });
    assert.equal(result.healthOutcome, 'OBSERVED');
    assert.equal(result.distOutcome, 'OBSERVED');
    assert.equal(result.canonicalIdentity, true);
  }
});

test('internal monotonic deadline rejects overdue callbacks even before the timer can run', async (t) => {
  let clock = 0;
  // Mock only the builtin in this isolated test process. The production API has
  // no clock argument; these are the actual imported collector and projector.
  const mockedNow = t.mock.method(performance, 'now', () => clock);
  try {
    for (const phase of ['beforeHeaders', 'beforeChunk', 'beforeEnd', 'beforeRequestDestroy']) {
      for (const instant of [2999.999, 3000, 3000.001]) {
        clock = 0;
        const { result, calls } = await collect({
          [phase]: () => { clock = instant; }, status: 503,
        }, { status: 200 });
        assert.equal(result.healthOutcome, instant < 3000 ? 'OBSERVED' : 'TIMEOUT',
          phase + '@' + instant);
        assert.equal(result.healthHttpStatus,
          phase === 'beforeHeaders' && instant >= 3000 ? null : 503);
        assert.equal(result.canonicalIdentity, instant < 3000 ? true : null);
        assert.equal(calls.every((call) => call.requestDestroyed), true);
      }
    }
  } finally {
    mockedNow.mock.restore();
  }
});

test('closed UI projection rejects authority changes, accessors and proxies without invoking them', async () => {
  const { result } = await collect();
  const { projectUiHealthSnapshotV1 } = await import('./sovereignCommanderRemoteMailboxV1.mjs');
  for (const patch of [
    { runtimeMutationAllowed: true }, { readinessProven: true }, { runtimeCustodyProven: true },
    { unknownMeansGreen: true }, { healthHttpStatus: '503' }, { healthHttpStatus: 600 },
    { healthOutcome: 'healthy' }, { canonicalIdentity: false }, { capturedAtUtc: 'invalid' },
    { blocker: 'C:\\private\\detail' }, { distOutcome: 'MALFORMED' },
  ]) assert.equal(projectUiHealthSnapshotV1({ ...result, ...patch }), null);
  let reads = 0;
  const accessor = { ...result };
  Object.defineProperty(accessor, 'secret', { enumerable: true, get() { reads++; return 'private'; } });
  assert.equal(projectUiHealthSnapshotV1(accessor), null);
  assert.equal(reads, 0);
  let traps = 0;
  const proxy = new Proxy({ ...result }, {
    get() { traps++; throw new Error('proxy-get'); },
    ownKeys() { traps++; throw new Error('proxy-ownKeys'); },
    getOwnPropertyDescriptor() { traps++; throw new Error('proxy-descriptor'); },
    getPrototypeOf() { traps++; throw new Error('proxy-prototype'); },
  });
  assert.equal(projectUiHealthSnapshotV1(proxy), null);
  assert.equal(traps, 0);
  const revoked = Proxy.revocable({ ...result }, {});
  revoked.revoke();
  assert.doesNotThrow(() => assert.equal(projectUiHealthSnapshotV1(revoked.proxy), null));
  const stripped = projectUiHealthSnapshotV1({ ...result, secret: 'private', rawBody: 'private' });
  assert.equal(JSON.stringify(stripped).includes(':"private"'), false);
});

async function fixedRunner(patch = {}) {
  const source = await readFile(new URL('./sovereignCommanderUiHealthSnapshotV1.mjs', import.meta.url), 'utf8');
  const bytes = Buffer.from(source);
  const blob = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  const { result: snapshot } = await collect();
  const calls = [];
  let headReads = 0, branchReads = 0;
  const spawnSyncFn = (executable, args, options) => {
    calls.push({ executable, args, options });
    if (args.includes('branch')) {
      branchReads++;
      return { status: 0, stdout: patch.postBranch && branchReads === 3 ? 'other\n' : 'main\n' };
    }
    if (args.includes('rev-parse')) {
      if (args.at(-1) === 'HEAD') {
        headReads++;
        return { status: 0, stdout: (patch.postHead && headReads === 3 ? 'b'.repeat(40) : HEAD) + '\n' };
      }
      assert.equal(args.at(-1), HEAD + ':shared/agents/sovereignCommanderUiHealthSnapshotV1.mjs');
      return { status: patch.missingBlob ? 1 : 0, stdout: blob + '\n' };
    }
    if (args.includes('cat-file')) {
      assert.deepEqual(args.slice(-3), ['cat-file', 'blob', blob]);
      return { status: 0, stdout: patch.tamperedSource ? source + '\n' : source };
    }
    assert.equal(executable, process.execPath);
    assert.deepEqual(args, ['--input-type=module', '-']);
    return { status: patch.childFailed ? 124 : 0, stdout: patch.badPayload ? '{private' : JSON.stringify(snapshot) };
  };
  return { calls, spawnSyncFn, source, snapshot };
}

test('new fixed UI route admits only the existing authenticated command shape', () => {
  assert.equal(validateSovereignCommanderRemoteCommandShape(COMMAND).ok, true);
  for (const patch of [
    { targetUrl: 'http://foreign/' }, { path: '/' }, { pid: 33396 }, { headers: {} },
    { searchQuery: 'health' }, { targetHead: 'b'.repeat(40) }, { controllerActivity: {} },
    { remoteAction: 'status', remotePlan: ['ui-health-snapshot'] },
    { remoteAction: '', remotePlan: ['ui-health-snapshot'] },
  ]) assert.equal(validateSovereignCommanderRemoteCommandShape({ ...COMMAND, ...patch }).ok, false);
});

test('new fixed UI route executes authenticated complete blob without MCP or lifecycle effects', async () => {
  assert.equal(validateSovereignCommanderRemoteCommandShape(COMMAND).ok, true);
  const io = await fixedRunner();
  const result = await executeSovereignCommanderRemoteOnBattleBridge(COMMAND, {
    env: { USERPROFILE: 'C:\\Users\\Operator', NODE_OPTIONS: '--import=private-preload', GIT_REPLACE_REF_BASE: 'private' },
    spawnSyncFn: io.spawnSyncFn,
    fetchFn: () => assert.fail('MCP request forbidden'), ensureRuntimeFn: () => assert.fail('runtime recycle forbidden'),
  });
  assert.equal(result.ok, true);
  assert.equal(result.result.finalVerdict, 'SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_OBSERVED');
  assert.deepEqual(result.result.uiHealthSnapshot, io.snapshot);
  assert.equal(result.result.uiHealthSnapshot.healthHttpStatus, 503);
  assert.equal(result.result.sourceMutationAllowed, false);
  assert.equal(result.result.pcRestartAuthority, false);
  assert.equal(result.result.proofHash.length, 64);
  assert.equal(io.calls.length, 9);
  const child = io.calls.find((call) => call.executable === process.execPath);
  assert.ok(child.options.input.startsWith(io.source + '\n'));
  assert.equal(child.options.timeout <= 8000, true);
  assert.equal(child.options.maxBuffer, 8192);
  assert.equal(child.options.shell, false);
  assert.equal(Object.hasOwn(child.options.env, 'NODE_OPTIONS'), false);
  assert.equal(Object.hasOwn(child.options.env, 'GIT_REPLACE_REF_BASE'), false);
  for (const call of io.calls.slice(2).filter((call) => call.executable !== process.execPath)) {
    assert.equal(call.options.env.GIT_NO_REPLACE_OBJECTS, '1');
    assert.equal(call.options.env.GIT_OPTIONAL_LOCKS, '0');
    assert.equal(call.options.env.GIT_NO_LAZY_FETCH, '1');
    assert.equal(call.options.timeout <= 5000, true);
  }
});

test('fixed UI route fails closed on missing/tampered source, changed main, child failure or malformed output', async () => {
  for (const patch of [
    { missingBlob: true }, { tamperedSource: true }, { postHead: true }, { postBranch: true },
    { childFailed: true }, { badPayload: true },
  ]) {
    const io = await fixedRunner(patch);
    const result = await executeSovereignCommanderRemoteOnBattleBridge(COMMAND, {
      env: { USERPROFILE: 'C:\\Users\\Operator' }, spawnSyncFn: io.spawnSyncFn,
      fetchFn: () => assert.fail('network forbidden'), ensureRuntimeFn: () => assert.fail('recycle forbidden'),
    });
    assert.equal(result.ok, false);
    assert.match(result.blocker, /^SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_/);
    assert.equal(JSON.stringify(result).includes('{private'), false);
    if (patch.missingBlob || patch.tamperedSource) {
      assert.equal(io.calls.some((call) => call.executable === process.execPath), false);
    }
  }
});

function publicReceipt(snapshot) {
  return {
    ...COMMAND, schemaVersion: 'stephanos.battle-bridge-github-command-receipt.v1',
    state: 'DONE', processSourceHead: HEAD, proofRefs: [],
    result: {
      ok: true, verdict: 'COMMAND_EXECUTION_COMPLETE', operation: COMMAND.operation, requestId: COMMAND.requestId,
      result: {
        ok: true, finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_OBSERVED', remoteAction: 'ui-health-snapshot',
        sourceHead: HEAD, proofHash: 'b'.repeat(64), publicReceiptSafe: true, secretMaterialReturned: false,
        uiHealthSnapshot: snapshot, rawOutput: 'must-not-appear',
      },
    },
  };
}

test('public normal and compact receipts preserve only the closed UI observation', async () => {
  const { result } = await collect();
  const receipt = publicReceipt({ ...result, rawBody: 'must-not-appear', privatePath: ROOT });
  const encoded = serializeBoundedReceiptJson(receipt);
  const decoded = JSON.parse(encoded);
  assert.equal(decoded.result.result.uiHealthSnapshot.healthHttpStatus, 503);
  assert.equal(decoded.result.result.uiHealthSnapshot.distHttpStatus, 503);
  assert.equal(decoded.result.result.uiHealthSnapshot.runtimeCustodyProven, false);
  assert.equal(encoded.includes('must-not-appear'), false);
  assert.equal(encoded.includes(ROOT), false);
  assert.ok(Buffer.byteLength(encoded) <= 9 * 1024);
  const compactEncoded = serializeBoundedReceiptJson(receipt, 4096);
  const compact = JSON.parse(compactEncoded);
  assert.equal(compact.result.result.uiHealthSnapshot.healthHttpStatus, 503);
  assert.equal(compact.result.result.uiHealthSnapshot.distHttpStatus, 503);
  assert.ok(Buffer.byteLength(compactEncoded) <= 4096);
  assert.equal(compactEncoded.includes('must-not-appear'), false);
  for (const bad of [
    null, { ...result, readinessProven: true }, { ...result, healthOutcome: 'private-error' },
  ]) {
    const rejected = JSON.parse(serializeBoundedReceiptJson(publicReceipt(bad)));
    assert.equal(rejected.result.result.uiHealthSnapshot, null);
  }
});
