import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guardGitHubFetch, GithubFetchGuardError } from './githubApiFetchGuardV1.mjs';
import { readBrokeredGithubRateLimitHold, recordBrokeredGithubRateLimitHold,
  readBrokeredGithubJson } from './githubObservationBrokerV1.mjs';

const repository = 'Cheekyfellastef/stephan-os';
const url = `https://api.github.com/repos/${repository}/issues/comments/123`;
const NOW = Date.parse('2026-12-01T10:00:00Z');
function root(t) {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'github-fetch-guard-'));
  t.after(() => rmSync(workspaceRoot, { recursive: true, force: true }));
  return workspaceRoot;
}
const hold = (workspaceRoot, nowMs = NOW) => readBrokeredGithubRateLimitHold({ repository, workspaceRoot, nowMs });
const held = error => error instanceof GithubFetchGuardError
  && error.code === 'GITHUB_RATE_LIMIT_BACKOFF' && error.requestDispatched === false;

test('all three production consumers link the real guard export', async () => {
  for (const file of ['chatgptGithubAuthenticatedDiscoveryV1', 'chatgptGithubGoalExecutorV1',
    'canonicalMailboxRotationOwnerControlGitHubV2']) await import(`./${file}.mjs`);
});

test('forwards the exact Request/init/signal and returns an unconsumed streaming Response', async t => {
  const workspaceRoot = root(t), signal = new AbortController().signal;
  const input = new Request(url), init = Object.freeze({ method: 'GET', signal, cache: 'no-store' });
  const response = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('chunk')); c.close(); } }),
    { status: 206, headers: { 'x-exact-header': 'retained' } });
  let bodyReads = 0;
  const getReader = response.body.getReader.bind(response.body);
  response.body.getReader = (...args) => { bodyReads++; return getReader(...args); };
  response.clone = () => { throw Error('TRANSPORT_MUST_NOT_CLONE'); };
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => NOW,
    baseFetcher: async (actualInput, actualInit) => { assert.equal(actualInput, input); assert.equal(actualInit, init); return response; } });
  const result = await guarded(input, init);
  assert.equal(result, response); assert.equal(result.status, 206);
  assert.equal(result.headers.get('x-exact-header'), 'retained');
  assert.equal(result.bodyUsed, false); assert.equal(bodyReads, 0);
  assert.equal(await result.text(), 'chunk');
  assert.equal(existsSync(join(workspaceRoot, '.stephanos-github-guard')), false);
});

test('fresh GETs and different credentials never share cached authority payloads', async t => {
  const workspaceRoot = root(t), seen = [];
  const baseFetcher = async (input, init) => {
    seen.push(init.headers.Authorization);
    return new Response(JSON.stringify({ ownerApproved: seen.length === 1 }));
  };
  const a = guardGitHubFetch({ repository, workspaceRoot, baseFetcher });
  const b = guardGitHubFetch({ repository, workspaceRoot, baseFetcher });
  assert.equal((await (await a(url, { headers: { Authorization: 'Bearer fixture-a' } })).json()).ownerApproved, true);
  assert.equal((await (await a(url, { headers: { Authorization: 'Bearer fixture-a' } })).json()).ownerApproved, false);
  assert.equal((await (await b(url, { headers: { Authorization: 'Bearer fixture-b' } })).json()).ownerApproved, false);
  assert.deepEqual(seen, ['Bearer fixture-a', 'Bearer fixture-a', 'Bearer fixture-b']);
  assert.deepEqual(readdirSync(workspaceRoot), []);
});

for (const [status, headers, delay] of [
  [429, { 'retry-after': '90' }, 90000],
  [429, { 'retry-after': new Date(NOW + 180000).toUTCString() }, 180000],
  [403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String((NOW + 240000) / 1000) }, 240000],
  [403, { 'retry-after': '45' }, 45000],
  [429, { 'retry-after': 'invalid' }, 120000],
  [429, { 'retry-after': '1' }, 30000],
  [429, { 'retry-after': '999999' }, 3900000],
]) test(`first ${status} persists canonical hold (${JSON.stringify(headers)}) and suppresses retries`, async t => {
  const workspaceRoot = root(t); let calls = 0;
  const response = new Response('not inspected', { status, headers });
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => NOW,
    baseFetcher: async () => { calls++; return response; } });
  assert.equal(await guarded(url), response); assert.equal(response.bodyUsed, false);
  assert.equal(hold(workspaceRoot).untilMs, NOW + delay);
  await assert.rejects(guarded(url), held); assert.equal(calls, 1);
  const broker = readBrokeredGithubJson({ key: 'guard-cross-family', endpoint: `repos/${repository}/issues/123`,
    workspaceRoot, nowMs: NOW, spawnSyncFn: () => { throw Error('MUST_NOT_CALL_GH'); } });
  assert.equal(broker.reason, 'GITHUB_RATE_LIMIT_BACKOFF'); assert.equal(broker.upstreamCalls, 0);
});

test('a broker-created hold blocks fetch including writes, then expiry permits a fresh request', async t => {
  const workspaceRoot = root(t); let at = NOW, calls = 0;
  recordBrokeredGithubRateLimitHold({ repository, workspaceRoot, nowMs: at, retryAfterMs: 30000 });
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => at,
    baseFetcher: async () => { calls++; return new Response('{}'); } });
  for (const method of ['GET', 'POST', 'PATCH']) await assert.rejects(guarded(url, { method }), held);
  assert.equal(calls, 0); at += 30000;
  assert.equal((await guarded(url)).status, 200); assert.equal(calls, 1);
});

test('slow response records Retry-After from response time and never shortens another hold', async t => {
  const workspaceRoot = root(t); let at = NOW;
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => at, baseFetcher: async () => {
    at += 20000;
    recordBrokeredGithubRateLimitHold({ repository, workspaceRoot, nowMs: at, retryAfterMs: 300000 });
    return new Response('{}', { status: 429, headers: { 'retry-after': '60' } });
  } });
  await guarded(url); assert.equal(hold(workspaceRoot, at).untilMs, at + 300000);
});

test('ordinary permission denial retains its Response and does not poison shared quota', async t => {
  const workspaceRoot = root(t); let calls = 0;
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => NOW,
    baseFetcher: async () => { calls++; return new Response('{}', { status: 403 }); } });
  for (let n = 0; n < 2; n++) assert.equal((await guarded(url)).status, 403);
  assert.equal(calls, 2); assert.equal(hold(workspaceRoot), null);
});

test('upstream cancellation and transport exceptions retain identity without retries', async t => {
  const workspaceRoot = root(t), abort = new DOMException('fixture cancellation', 'AbortError'); let calls = 0;
  const guarded = guardGitHubFetch({ repository, workspaceRoot,
    baseFetcher: async () => { calls++; throw abort; } });
  await assert.rejects(guarded(url), error => error === abort); assert.equal(calls, 1);
});

test('repository traversal and invalid clock are rejected before transport', t => {
  const workspaceRoot = root(t), baseFetcher = () => { throw Error('MUST_NOT_FETCH'); };
  for (const bad of ['', 'x/../../escape', 'owner/repo/extra', 'owner//repo'])
    assert.throws(() => guardGitHubFetch({ repository: bad, workspaceRoot, baseFetcher }), /REPOSITORY_INVALID/);
  assert.throws(() => guardGitHubFetch({ repository, workspaceRoot, baseFetcher, nowMs: () => NaN }), /CLOCK_INVALID/);
});

test('failed hold persistence is explicit after a definite quota response', async t => {
  const workspaceRoot = join(root(t), 'not-a-directory'); writeFileSync(workspaceRoot, 'fixture');
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => NOW,
    baseFetcher: async () => new Response('{}', { status: 429 }) });
  await assert.rejects(guarded(url), error => error instanceof GithubFetchGuardError
    && error.code === 'GITHUB_RATE_LIMIT_HOLD_PERSISTENCE_FAILED' && error.requestDispatched === true);
});


test('a contended shorter canonical hold cannot stand in for a longer observed deadline', async t => {
  const workspaceRoot = root(t);
  const guarded = guardGitHubFetch({ repository, workspaceRoot, nowMs: () => NOW, baseFetcher: async () => {
    recordBrokeredGithubRateLimitHold({ repository, workspaceRoot, nowMs: NOW, retryAfterMs: 30000 });
    const directory = join(workspaceRoot, 'status', 'github-observation-broker');
    const receipt = readdirSync(directory).find(name => name.startsWith('hold-') && name.endsWith('.json'));
    writeFileSync(join(directory, receipt.replace('.json', '.lock')), JSON.stringify({ ownerToken: 'other-fixture-writer' }));
    return new Response('{}', { status: 429, headers: { 'retry-after': '120' } });
  } });
  await assert.rejects(guarded(url), error => error instanceof GithubFetchGuardError
    && error.code === 'GITHUB_RATE_LIMIT_HOLD_PERSISTENCE_FAILED');
  assert.equal(hold(workspaceRoot).untilMs, NOW + 30000);
});
