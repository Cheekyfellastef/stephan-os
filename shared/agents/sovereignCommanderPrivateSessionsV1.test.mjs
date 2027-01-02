import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSovereignCommanderMcpHandler } from '../../scripts/sovereign-commander-mcp.mjs';
import { executeSovereignCommanderCommandV1, captureSovereignPrivateSessionArgumentsV1 } from './sovereignCommanderV1.mjs';
import { buildStephanosExecutionCommandEnvelopeV1, STEPHANOS_EXECUTION_SURFACE } from './stephanosExecutionCommandFabricV1.mjs';

const local = { id: 1, isRequest: true, isNotification: false,
  transportKind: 'local-stdio-mcp', transportAuthenticated: false };
const http = { ...local, transportKind: 'authenticated-http-jsonrpc', transportAuthenticated: true };
const names = ['start_search', 'get_more_search_results', 'stop_search', 'list_searches',
  'get_usage_stats', 'get_recent_tool_calls', 'get_tool_result', 'list_remote_tool_calls'];
const call = (handler, name, args = {}, transport = local) => handler('tools/call', { name, arguments: args }, transport);
const value = response => response.structuredContent.structuredContent;
async function ready(options = {}) {
  const handler = createSovereignCommanderMcpHandler(options);
  await handler('initialize', {}, local);
  await handler('notifications/initialized', {}, { isNotification: true, isRequest: false });
  const listed = await handler('tools/list', {}, local);
  return { handler, listed };
}

test('new session tools are discoverable but require a real private request before execution', async () => {
  let calls = 0;
  const { handler, listed } = await ready({ executor: async () => { calls++; return { ok: true }; } });
  try {
    for (const name of names) assert.ok(listed.tools.some(tool => tool.name === name), name);
    for (const transport of [{ id: 1, isRequest: true }, { ...http, transportAuthenticated: false },
      { ...local, isRequest: false, isNotification: true }, { ...http, transportKind: 'public-mailbox' }]) {
      const denied = await call(handler, 'get_usage_stats', {}, transport);
      assert.equal(denied.isError, true);
      assert.equal(denied.structuredContent.blocker, 'SOVEREIGN_PRIVATE_SESSION_REQUIRED');
    }
    assert.equal(calls, 0);
    assert.equal((await call(handler, 'get_usage_stats', {}, local)).isError, false);
    assert.equal((await call(handler, 'get_usage_stats', {}, http)).isError, false);
    assert.equal(calls, 2);
  } finally { await handler.close(); }
});

test('session input rejects authority extras, accessors, symbols and coerced numbers without observing them', async () => {
  let calls = 0;
  const { handler } = await ready({ executor: async () => { calls++; return { ok: true }; } });
  try {
    for (const args of [null, [], Object.create({ offset: 0 }), { offset: '0' }, { limit: 51 },
      { offset: -1 }, { offset: 257 }, { path: 'C:\\outside' }, { sessionId: 'other' },
      { get limit() { throw Error('accessor must not execute'); } }, { [Symbol('authority')]: true }]) {
      const denied = await call(handler, 'get_recent_tool_calls', args);
      assert.equal(denied.isError, true);
      assert.equal(denied.structuredContent.blocker, 'SOVEREIGN_PRIVATE_SESSION_ARGUMENTS_INVALID');
    }
    assert.equal(calls, 0);
    assert.equal(captureSovereignPrivateSessionArgumentsV1('START_SEARCH',
      { path: ' C:\\scope', query: 'x' }), null);
    assert.equal(captureSovereignPrivateSessionArgumentsV1('START_SEARCH',
      { path: 'C:\\scope', query: 'x', command: 'powershell' }), null);
  } finally { await handler.close(); }
});

test('canonical executor binds search scope and cannot execute session tools through another carrier', async () => {
  let called = 0;
  const envelope = buildStephanosExecutionCommandEnvelopeV1({
    surface: STEPHANOS_EXECUTION_SURFACE.SOVEREIGN_COMMANDER,
    actionId: 'fixture-action', missionId: 'fixture-session', relatedIssue: '#2573',
    operation: 'START_SEARCH', targetPaths: ['C:\\scope'], payload: { path: 'C:\\scope', query: 'needle' },
  });
  const searchSessions = { execute: async (operation, args) => {
    called++; assert.equal(operation, 'START_SEARCH'); assert.equal(args.path, 'C:\\scope');
    return { ok: true, status: 'RUNNING', complete: false };
  } };
  for (const options of [{}, { searchSessions }, { searchSessions,
    routeProof: { mcpSessionReady: true, commandPathProven: true, transport: 'public-mailbox', authenticatedMcp: true } }]) {
    assert.equal((await executeSovereignCommanderCommandV1(envelope, options)).blocker, 'SOVEREIGN_PRIVATE_SESSION_REQUIRED');
  }
  assert.equal(called, 0);
  const options = { searchSessions, routeProof: { mcpSessionReady: true, commandPathProven: true,
    transport: 'local-stdio-mcp', authenticatedMcp: false } };
  const allowed = await executeSovereignCommanderCommandV1(envelope, options);
  assert.equal(allowed.ok, true);
  assert.equal(allowed.structuredContent.status, 'RUNNING');
  assert.equal(allowed.structuredContent.complete, false);
  assert.equal(allowed.command.mergeAuthority, false);
  assert.equal(allowed.command.pcRestartAuthority, false);
  assert.match(allowed.proofHash, /^[a-f0-9]{64}$/);
  assert.equal((await executeSovereignCommanderCommandV1({ ...envelope, targetPaths: ['C:\\other'] }, options)).ok, false);
  assert.equal(called, 1);
});

test('real private file receipt is retrieved without replay and remains inaccessible to another handler', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sovereign-history-integration-'));
  const file = join(root, 'private.txt');
  const secretMarker = 'LOCAL_FIXTURE_PRIVATE_CONTENT';
  await writeFile(file, secretMarker);
  const first = await ready(), second = await ready();
  try {
    const original = await call(first.handler, 'read_file', { path: file });
    assert.equal(original.isError, false);
    const callId = original.structuredContent.command.commandId;
    const listing = value(await call(first.handler, 'get_recent_tool_calls'));
    assert.equal(listing.calls.length, 1);
    assert.equal(listing.calls[0].callId, callId);
    assert.equal(JSON.stringify(listing).includes(secretMarker), false);
    assert.equal(JSON.stringify(listing).includes(file), false);
    assert.equal(listing.calls[0].nativeOutcome, 'UNKNOWN');
    await writeFile(file, 'changed after execution');
    const retained = value(await call(first.handler, 'get_tool_result', { callId }));
    assert.equal(retained.resultAvailable, true);
    assert.equal(retained.result.contentText, secretMarker);
    assert.equal(retained.independentlyVerified, false);
    assert.equal((await call(second.handler, 'get_tool_result', { callId })).isError, true);
    assert.equal(value(await call(first.handler, 'list_remote_tool_calls')).calls.length, 0);
    const stats = value(await call(first.handler, 'get_usage_stats'));
    assert.equal(stats.counters.recordedToolCalls, 1, 'history queries do not recursively fill history');
    assert.equal(stats.billingUsage, 'NOT_OBSERVED');
  } finally {
    await first.handler.close(); await second.handler.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('HTTP receipt history is session-local and failed actions expose only metadata', async () => {
  const { handler } = await ready({ executor: async (envelope, options) => {
    if (envelope.operation.startsWith('GET_') || envelope.operation === 'LIST_REMOTE_TOOL_CALLS')
      return executeSovereignCommanderCommandV1(envelope, options);
    return { ok: false, blocker: 'PRIVATE_ERROR_LOCATION', contentText: 'PRIVATE_ERROR_CONTENT' };
  } });
  try {
    await call(handler, 'read_file', { path: 'C:\\private' }, http);
    const listing = value(await call(handler, 'list_remote_tool_calls', {}, http));
    assert.equal(listing.calls.length, 1);
    assert.equal(listing.calls[0].responseOk, false);
    assert.equal(listing.calls[0].resultAvailable, false);
    assert.equal(JSON.stringify(listing).includes('PRIVATE_ERROR'), false);
  } finally { await handler.close(); }
});

test('advisory history failure cannot replace original action receipts or release custody', async () => {
  const original = Object.freeze({ ok: true, executionCustodyReleased: false, proofHash: 'a'.repeat(64) });
  const { handler } = await ready({ executor: async () => original,
    sessionHistoryFactory: () => ({ begin: () => ({ recorded: true }), finish: () => { throw Error('cache failure'); },
      execute: () => ({ ok: false }), dispose() {} }) });
  try {
    const received = await call(handler, 'get_config');
    assert.equal(received.structuredContent, original);
    assert.equal(received.structuredContent.executionCustodyReleased, false);
  } finally { await handler.close(); }
});

test('transport close disposes only private session state and refuses reuse', async () => {
  let searchClosed = 0, historyClosed = 0;
  const { handler } = await ready({
    searchSessionsFactory: () => ({ execute: () => ({ ok: true }), dispose: () => { searchClosed++; } }),
    sessionHistoryFactory: () => ({ begin: () => ({ recorded: false }), finish() {}, execute: () => ({ ok: true }),
      dispose: () => { historyClosed++; } }),
  });
  await handler.close(); await handler.close();
  assert.equal(searchClosed, 1); assert.equal(historyClosed, 1);
  await assert.rejects(call(handler, 'get_usage_stats'), /MCP_SESSION_CLOSED/);
});

test('authenticated localhost advisory history is own-session only and never billing or execution truth', { timeout: 15000 }, async t => {
  const { createSovereignCommanderHttpServer } = await import('../../scripts/sovereign-commander-http.mjs');
  const token = 'sovereign-advisory-history-synthetic-token-'.padEnd(64, 'x');
  // A source-only local protocol fixture, not the installed listener or a new
  // transport. No user paths, actual account, file or runtime operation.
  const created = await createSovereignCommanderHttpServer({
    token, host: '127.0.0.1', port: 0, repoRoot: join(tmpdir(), 'synthetic-history-no-file-repo'),
    env: {}, mobileInstallationPublicOrigin: '', continuousRepairEnabled: false,
  });
  await new Promise((resolve, reject) => {
    created.server.once('error', reject);
    created.server.listen(0, created.host, resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    created.server.close(error => error ? reject(error) : resolve());
  }));
  const url = 'http://127.0.0.1:' + created.server.address().port + '/mcp';
  let id = 1;
  async function rpc(method, params = {}, session, authenticate = true) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json',
        ...(authenticate ? { authorization: 'Bearer ' + token } : {}),
        ...(session ? { 'mcp-session-id': session } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0',
        ...(method.startsWith('notifications/') ? {} : { id: id++ }), method, params }),
      signal: AbortSignal.timeout(5000),
    });
    const raw = await response.text();
    return { status: response.status, session: response.headers.get('mcp-session-id'), body: raw ? JSON.parse(raw) : null };
  }
  async function open() {
    const init = await rpc('initialize');
    assert.equal(init.status, 200);
    assert.ok(init.session);
    assert.equal((await rpc('notifications/initialized', {}, init.session)).status, 202);
    const list = await rpc('tools/list', {}, init.session);
    assert.equal(list.status, 200);
    for (const name of ['get_usage_stats', 'get_recent_tool_calls', 'get_tool_result', 'list_remote_tool_calls'])
      assert.equal(list.body.result.tools.find(tool => tool.name === name)?.annotations.readOnlyHint, true);
    return init.session;
  }
  const tool = (name, arguments_ = {}) => ({ name, arguments: arguments_ });
  const invoke = (session, name, args = {}, auth = true) =>
    rpc('tools/call', tool(name, args), session, auth);
  const result = (rpcResult) => {
    assert.equal(rpcResult.status, 200);
    assert.equal(rpcResult.body.result.isError, false);
    return rpcResult.body.result.structuredContent.structuredContent;
  };
  const assertNoAccountOrAuthority = stats => {
    assert.equal(stats.coverage, 'CALLS_OBSERVED_BY_THIS_HANDLER');
    assert.equal(stats.historyQueriesIncluded, false);
    assert.equal(stats.vendorMeterUsage, 'NOT_OBSERVED');
    assert.equal(stats.billingUsage, 'NOT_OBSERVED');
  };
  assert.equal((await rpc('initialize', {}, undefined, false)).status, 401);
  const owner = await open(), foreign = await open();
  const config = await invoke(owner, 'get_config');
  const configValue = result(config);
  assert.equal(configValue.implementation, 'stephanos-local-node');
  assert.equal(configValue.vendorMeterRequired, false);
  assert.equal(configValue.mergeAuthority, false);
  const callId = config.body.result.structuredContent.command.commandId;
  assert.equal(typeof callId, 'string');

  for (const [name,args] of [
    ['get_usage_stats',{}], ['get_recent_tool_calls',{}],
    ['get_tool_result',{callId}], ['list_remote_tool_calls',{}],
  ]) assert.equal((await invoke(owner,name,args,false)).status,401);

  const recent = result(await invoke(owner, 'get_recent_tool_calls'));
  const remote = result(await invoke(owner, 'list_remote_tool_calls'));
  for (const listing of [recent, remote]) {
    assert.equal(listing.calls.length, 1);
    assert.equal(listing.calls[0].callId, callId);
    assert.equal(listing.calls[0].tool, 'get_config');
    assert.equal(listing.calls[0].transportKind, 'authenticated-http-jsonrpc');
    assert.equal(listing.calls[0].nativeOutcome, 'UNKNOWN');
    assert.equal(listing.calls[0].executionAuthority, false);
    assert.equal(JSON.stringify(listing).includes('stephanos-local-node'), false);
    assert.equal(JSON.stringify(listing).includes(token), false);
  }
  assert.equal(remote.remoteDefinition, 'THIS_SESSION_AUTHENTICATED_HTTP_JSONRPC_CALLS');
  assert.equal(recent.remoteDefinition, null);

  const retained = result(await invoke(owner,'get_tool_result',{callId}));
  assert.equal(retained.resultAvailable,true);
  assert.deepEqual(retained.result.structuredContent,configValue);
  assert.equal(retained.resultProvenance,'COPY_OF_THIS_SESSION_RETURNED_VALUE');
  assert.equal(retained.independentlyVerified,false);
  const ownedStats = result(await invoke(owner,'get_usage_stats'));
  assertNoAccountOrAuthority(ownedStats);
  assert.equal(ownedStats.counters.recordedToolCalls,1);
  assert.equal(JSON.stringify(ownedStats).includes('stephanos-local-node'),false);
  assert.equal(JSON.stringify(ownedStats).includes(token),false);
  const foreignStats = result(await invoke(foreign,'get_usage_stats'));
  assertNoAccountOrAuthority(foreignStats);
  assert.equal(foreignStats.counters.recordedToolCalls,0);
  assert.equal(result(await invoke(foreign,'get_recent_tool_calls')).calls.length,0);
  assert.equal(result(await invoke(foreign,'list_remote_tool_calls')).calls.length,0);
  assert.equal((await invoke(foreign,'get_tool_result',{callId})).body.result.isError,true);
  const other = await invoke(foreign,'get_config');
  assert.equal(other.body.result.isError,false);
  assert.notEqual(other.body.result.structuredContent.command.commandId,callId);
  assert.equal((await invoke(foreign,'get_tool_result',{callId})).body.result.isError,true);
  assert.equal(result(await invoke(foreign,'get_usage_stats')).counters.recordedToolCalls,1);
  assert.equal(result(await invoke(owner,'get_usage_stats')).counters.recordedToolCalls,1);
  assert.equal(result(await invoke(owner,'list_remote_tool_calls')).calls[0].callId,callId);
});
