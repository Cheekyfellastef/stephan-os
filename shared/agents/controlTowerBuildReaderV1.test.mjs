import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readControlTowerBuildRequestV1, readHistoricalControlTowerBuildRequestV1,
  isAuthenticatedControlTowerBuildRequestV1 } from './controlTowerBuildReaderV1.mjs';
import { fixture, inputs, zip, API, HEAD, NOW, SIGNED } from './fixtures/controlTowerBuildV1.mjs';
import { createControlTowerBuildRequestV1 } from './controlTowerBuildRequestV1.mjs';
const read = (f, extra = {}) => readControlTowerBuildRequestV1({ token: 'test-only', fetchImpl: f.fetchImpl, now: () => NOW, ...extra });

test('owner-comment artifact gains a native brand only after exact live comment and mailbox API readback', async () => {
  for (const operation of ['BUILD_NEXT_ELIGIBLE_GOAL', 'OBSERVE_CONTROL_SYSTEM']) {
    const f = fixture({ ownerComment: true, operation }), result = await read(f);
    assert.equal(result.ok, true, result.blocker);
    assert.equal(result.request.requestId, 'control-tower-comment-700-1');
    assert.equal(result.request.runId, 100); assert.equal(result.request.ownerCommentId, 700);
    assert.equal(result.request.operation, operation);
    assert.equal(isAuthenticatedControlTowerBuildRequestV1(result.request), true);
    assert.equal(isAuthenticatedControlTowerBuildRequestV1({ ...result.request }), false);
    assert(f.calls.some(call => call.url === API + '/issues/comments/700'));
    assert(f.calls.some(call => call.url === f.issue.url));
    for (const { url, init } of f.calls) {
      assert.equal(init.method, 'GET');
      assert.equal(init.headers.Authorization, url === SIGNED ? undefined : 'Bearer test-only');
    }
  }
});

test('post-artifact comment edits, owner substitution, expired consent and wrong provenance never mint authority', async () => {
  const cases = [
    ['edited comment', f => { f.comment.updated_at = NOW; }],
    ['same-time body substitution', f => { f.comment.body = f.comment.body.replace('BUILD_NEXT_ELIGIBLE_GOAL', 'OBSERVE_CONTROL_SYSTEM'); }],
    ['wrong comment ID', f => { f.comment.id = 701; }],
    ['wrong author ID', f => { f.comment.user.id = 1; }],
    ['bot type', f => { f.comment.user.type = 'Bot'; }],
    ['wrong issue', f => { f.comment.issue_url = API + '/issues/3149'; }],
    ['PR issue', f => { f.issue.pull_request = {}; }],
    ['saturated issue', f => { f.issue.comments = 2200; }],
    ...[undefined, null, '10', false].map(value => ['unproven comment count ' + value, f => { f.issue.comments = value; }]),
    ['artifact hash substitution', f => { f.repack({ ...f.request, ownerCommentSha256: 'b'.repeat(64) }); }],
    ['artifact consent renewal', f => { f.repack({ ...f.request,
      createdAtUtc: '2026-10-28T12:00:00Z', expiresAtUtc: '2026-10-28T12:10:00.000Z' }); }],
    ['extra artifact field', f => { f.repack({ ...f.request, authenticated: true }); }],
    ['wrong actor', f => { f.run.actor = { login: 'github-actions[bot]', id: 41898282, type: 'Bot' }; }],
    ['wrong triggering actor', f => { f.run.triggering_actor = { login: 'github-actions[bot]', id: 41898282, type: 'Bot' }; }],
    ['wrong workflow head', f => { f.run.head_sha = 'b'.repeat(40); }],
    ['main moved', f => { f.moved = { ...f.main, object: { sha: 'b'.repeat(40) } }; }],
  ];
  for (const [label, mutate] of cases) {
    const f = fixture({ ownerComment: true }); mutate(f);
    const result = await read(f); assert.equal(result.ok, false, label);
    assert.equal(result.request, null, label);
  }
  const expired = fixture({ ownerComment: true });
  assert.equal((await read(expired, { now: () => '2026-10-28T12:10:00.000Z' })).ok, false);
  const historical = await readHistoricalControlTowerBuildRequestV1({ token: 'test-only', fetchImpl: expired.fetchImpl,
    runId: 100, now: () => '2026-10-28T12:10:00.000Z' });
  assert.equal(historical.ok, true); assert.equal(historical.request.ownerCommentId, 700);
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(historical.request), false);
  const deleted = fixture({ ownerComment: true });
  const gone = await read(deleted, { fetchImpl: (url, init) => url === API + '/issues/comments/700'
    ? new Response(null, { status: 404 }) : deleted.fetchImpl(url, init) });
  assert.equal(gone.ok, false); assert.equal(gone.request, null);
});

test('original-ledger comment identity filters a redelivery through a different authentic run', async () => {
  const f = fixture({ ownerComment: true, runId: 101 }), seen = [];
  const result = await read(f, { isRequestRecorded: id => { seen.push(id); return id === 'control-tower-comment-700-1'; } });
  assert.equal(result.ok, false); assert.equal(result.blocker, 'NO_CONTROL_TOWER_BUILD_REQUEST');
  assert.deepEqual(seen, ['control-tower-comment-700-1']);
  assert(f.calls.some(call => call.url === API + '/issues/comments/700'), 'record lookup cannot substitute for authentication');
});

test('more than ten unrelated skipped comment runs cannot hide the successful owner request', async () => {
  const f = fixture({ ownerComment: true });
  const allRuns = [...Array.from({ length: 25 }, (_, index) => ({ ...f.run, id: 200 + index,
    conclusion: 'skipped', created_at: '2026-10-28T12:00:10Z' })), f.run];
  const queried = [];
  const fetchImpl = async (url, init) => {
    if (url.startsWith(API + '/actions/workflows/stephanos-control-tower-build.yml/runs?')) {
      queried.push(url);
      const selected = new URL(url).searchParams.get('status') === 'success'
        ? allRuns.filter(run => run.conclusion === 'success') : allRuns;
      return Response.json({ total_count: selected.length, workflow_runs: selected.slice(0, 10) });
    }
    return f.fetchImpl(url, init);
  };
  const result = await read(f, { fetchImpl });
  assert.equal(result.ok, true, result.blocker);
  assert.equal(result.request.requestId, 'control-tower-comment-700-1');
  assert.equal(queried.length, 1); assert.equal(new URL(queried[0]).searchParams.get('status'), 'success');
});

test('fixed GET, owner run, full job estate and archive digest mint a frozen native intent', async () => {
  const f = fixture(), result = await read(f);
  assert.equal(result.ok, true); assert.equal(result.request.runId, 100);
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(result.request), true);
  assert.equal(isAuthenticatedControlTowerBuildRequestV1({ ...result.request }), false);
  assert.equal(Object.isFrozen(result.request), true);
  assert.equal(f.calls.length, 9);
  for (const { url, init } of f.calls) {
    assert.equal(init.method, 'GET');
    assert.equal(init.headers.Authorization, url === SIGNED ? undefined : 'Bearer test-only');
  }
});

test('historical reader rehydrates an expired owner artifact without minting live execution authority', async () => {
  const f = fixture();
  const result = await readHistoricalControlTowerBuildRequestV1({
    token: 'test-only', fetchImpl: f.fetchImpl, runId: 100,
    now: () => '2026-10-28T12:11:00.000Z',
  });
  assert.equal(result.ok, true);
  assert.equal(result.request.requestId, 'control-tower-build-100-1');
  assert.equal(result.request.operation, 'BUILD_NEXT_ELIGIBLE_GOAL');
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(result.request), false);
  for (const flag of ['admissionGranted', 'mergeAuthority', 'runtimeMutationAuthority', 'leaseSeizureAllowed', 'arbitraryShellAllowed'])
    assert.equal(result.request[flag], false);
  assert.equal((await readHistoricalControlTowerBuildRequestV1({
    token: 'test-only', fetchImpl: f.fetchImpl, runId: 100, now: () => NOW,
  })).ok, false);
});

test('read-only inspection uses the same authenticated artifact without widening transport authority', async () => {
  const f = fixture();
  const { event, env } = inputs();
  event.inputs = { operation: 'OBSERVE_CONTROL_SYSTEM' };
  const minted = createControlTowerBuildRequestV1(event, env, HEAD, '2026-10-28T12:00:05.000Z');
  assert.equal(minted.ok, true);
  f.repack(minted.request);
  const result = await read(f);
  assert.equal(result.ok, true);
  assert.equal(result.request.operation, 'OBSERVE_CONTROL_SYSTEM');
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(result.request), true);
  assert.equal(result.request.runtimeMutationAuthority, false);
  assert.equal(result.request.arbitraryShellAllowed, false);
  assert.equal(result.request.admissionGranted, false);
  assert.equal(f.calls.length, 9);
});

test('a held build cannot starve a later authenticated inspection or become falsely recorded', async () => {
  const f = fixture();
  const { event, env } = inputs();
  event.inputs = { operation: 'OBSERVE_CONTROL_SYSTEM' }; env.GITHUB_RUN_ID = '101';
  const request = createControlTowerBuildRequestV1(event, env, HEAD, '2026-10-28T12:00:05.000Z').request;
  const archive = zip(request);
  const run = { ...f.run, id: 101 };
  f.list.workflow_runs.unshift(run); f.list.total_count = 2;
  const observed = [];
  const fetchImpl = async (url, init) => {
    observed.push(url);
    if (url === API + '/actions/runs/101') return Response.json(run);
    if (url === API + '/actions/runs/101/jobs?per_page=100') return Response.json({
      total_count: 2, jobs: f.jobs.jobs.map(job => ({ ...job, run_id: 101 })),
    });
    if (url === API + '/actions/runs/101/artifacts?per_page=100') return Response.json({ total_count: 1, artifacts: [{
      ...f.artifacts.artifacts[0], id: 201, name: 'stephanos-control-tower-build-101', size_in_bytes: archive.length,
      digest: 'sha256:' + createHash('sha256').update(archive).digest('hex'),
      workflow_run: { ...f.artifacts.artifacts[0].workflow_run, id: 101 },
    }] });
    if (url === API + '/actions/artifacts/201/zip') return new Response(null, { status: 302, headers: { location: SIGNED + '/observe' } });
    if (url === SIGNED + '/observe') {
      assert.equal(init.headers.Authorization, undefined);
      return new Response(archive);
    }
    return f.fetchImpl(url, init);
  };
  const queriedIds = [];
  const result = await readControlTowerBuildRequestV1({ token: 'test-only', now: () => NOW,
    fetchImpl, observationOnly: true, isRecorded: id => { queriedIds.push(id); return false; } });
  assert.equal(result.ok, true);
  assert.equal(result.request.runId, 101);
  assert.equal(result.request.operation, 'OBSERVE_CONTROL_SYSTEM');
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(result.request), true);
  assert.ok(observed.indexOf(API + '/actions/artifacts/200/zip') < observed.indexOf(API + '/actions/artifacts/201/zip'));
  assert.ok(queriedIds.includes(100) && queriedIds.includes(101));
  assert.equal((await read(f)).request.runId, 100, 'restrictive observation selection does not consume or mark the build');
});

test('observation-only selection rejects ambiguous configuration and never returns a build', async () => {
  for (const observationOnly of ['true', [], {}, 1, null])
    assert.equal((await read(fixture(), { observationOnly })).blocker, 'CONTROL_TOWER_REQUEST_OPERATION_FILTER_INVALID');
  const result = await read(fixture(), { observationOnly: true });
  assert.equal(result.ok, false);
  assert.equal(result.request, null);
});
test('read-only discovery artifacts, foreign workflows and incomplete jobs never become a build command', async () => {
  for (const mutate of [f => { f.definition.path = '.github/workflows/stephanos-mailbox-free-readonly.yml'; },
    f => { f.run.workflow_id = 9; }, f => { f.jobs.total_count = 3; },
    f => { f.jobs.jobs[0].conclusion = 'skipped'; }, f => { f.run.actor.id = 1; },
    f => { f.artifacts.artifacts[0].name = 'stephanos-mailbox-free-readonly-100'; },
    f => { f.artifacts.artifacts[0].workflow_run.repository_id = 1; }]) {
    const f = fixture(); mutate(f); assert.equal((await read(f)).ok, false);
  }
});
test('tampering, extra files, traversal, privileged fields and oversized archives fail closed', async () => {
  for (const mutate of [f => { f.archive[45] ^= 1; }, f => { f.repack({ ...f.request, admissionGranted: true }); },
    f => { f.repack({ ...f.request, command: 'anything' }); }, f => { f.repack(f.request, '../evil.json'); },
    f => { f.artifacts.total_count = 2; }, f => { f.artifacts.artifacts[0].size_in_bytes = 65537; },
    f => { f.artifacts.artifacts[0].expired = true; }]) {
    const f = fixture(); mutate(f); assert.equal((await read(f)).ok, false);
  }
});
test('source moving during IO, expired request and untrusted signed redirects never dispatch', async () => {
  const f = fixture(); f.moved = { ref: 'refs/heads/main', object: { sha: 'b'.repeat(40) } };
  assert.equal((await read(f)).blocker, 'CONTROL_TOWER_MAIN_MOVED');
  const g = fixture(); g.redirect = 'https://attacker.invalid/private';
  assert.equal((await read(g)).ok, false); assert.ok(!g.calls.some(c => c.url.includes('attacker')));
  assert.equal((await read(fixture(), { now: () => '2026-10-28T12:11:00.000Z' })).ok, false);
});
test('already recorded requests are not returned and more than five active requests cause backpressure', async () => {
  const f = fixture(); assert.equal((await read(f, { isRecorded: id => id === 100 })).blocker, 'NO_CONTROL_TOWER_BUILD_REQUEST');
  const g = fixture(); g.list = { total_count: 11, workflow_runs: Array.from({ length: 10 }, (_, i) => ({ ...g.run, id: i + 1 })) };
  assert.equal((await read(g)).blocker, 'CONTROL_TOWER_BUILD_ACTIVE_WINDOW_OVERFLOW');
  assert.equal(g.calls.length, 3);
});
test('oldest unseen active request is selected without giving failed or pending runs execution', async () => {
  const f = fixture(); f.list.workflow_runs.unshift({ ...f.run, id: 101 }); f.list.total_count = 2;
  assert.equal((await read(f)).request.runId, 100);
  const g = fixture(); g.list.workflow_runs[0].status = 'in_progress';
  assert.equal((await read(g)).blocker, 'CONTROL_TOWER_RUN_INVENTORY_INVALID');
});
test('a stale-head row contradicts the exact filtered result and prevents selection', async () => {
  const f = fixture();
  f.list.workflow_runs.push({ ...f.run, id: 99, head_sha: 'b'.repeat(40), created_at: '2026-10-28T11:59:00Z' });
  f.list.total_count = 2;
  const result = await read(f);
  assert.equal(result.ok, false); assert.equal(result.blocker, 'CONTROL_TOWER_RUN_INVENTORY_INVALID');
  assert.equal(result.request, null); assert.equal(f.calls.length, 3);
  assert.ok(f.calls.some(c => c.url.endsWith('head_sha=' + HEAD)));
  assert.ok(!f.calls.some(c => c.url.endsWith('/actions/runs/99')));
});

test('current-head authenticated owner push run is accepted from the same bounded GET carrier', async () => {
  const f = fixture();
  const { event, env } = inputs();
  env.GITHUB_EVENT_NAME = 'push';
  event.ref = 'refs/heads/main';
  event.before = 'b'.repeat(40);
  event.after = HEAD;
  event.head_commit = { id: HEAD };
  event.created = false;
  event.deleted = false;
  event.forced = false;
  delete event.inputs;
  const minted = createControlTowerBuildRequestV1(event, env, HEAD, '2026-10-28T12:00:05.000Z');
  assert.equal(minted.ok, true);
  f.repack(minted.request);
  f.run.event = 'push';
  f.list.workflow_runs[0].event = 'push';
  const value = await read(f);
  assert.equal(value.ok, true);
  assert.equal(value.request.runId, 100);
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(value.request), true);
  assert.ok(f.calls.some(c => c.url.includes('runs?status=success&per_page=10&head_sha=' + HEAD)));
});

test('other event classes and wrong owner cannot wake through unfiltered run inventory', async () => {
  const f = fixture();
  f.run.event = 'pull_request';
  f.list.workflow_runs[0].event = 'pull_request';
  assert.equal((await read(f)).blocker, 'NO_CONTROL_TOWER_BUILD_REQUEST');
  const g = fixture();
  g.run.event = 'push';
  g.list.workflow_runs[0].event = 'push';
  g.run.actor.id = 1;
  assert.equal((await read(g)).ok, false);
});

test('unfiltered current-head inventory still prevents oldest current run starvation', async () => {
  const f = fixture();
  f.list.workflow_runs.push({ ...f.run, id: 99, event: 'pull_request', created_at: '2026-10-28T11:59:00Z' });
  f.list.total_count = 2;
  assert.equal((await read(f)).request.runId, 100);
});

test('filtered successful current-head catalogue rejects incomplete, duplicate or contradictory rows before any selection read', async () => {
  const cases = [
    ['short total', f => { f.list.total_count = 2; }],
    ['short full page', f => { f.list.total_count = 11; }],
    ['negative total', f => { f.list.total_count = -1; }],
    ['duplicate run', f => { f.list.total_count = 2; f.list.workflow_runs.push({...f.run}); }],
    ...[
      {id: '101'}, {id: 0}, {head_sha: 'b'.repeat(40)}, {status: 'in_progress'},
      {conclusion: 'failure'}, {event: 'schedule'}, {workflow_id: 9}, {path: '.github/workflows/other.yml'},
      {run_attempt: 0}, {created_at: 'broken'}, {created_at: '2026-02-31T12:00:00Z'}, {created_at: '2026-10-28T12:00:21Z'},
    ].map((patch, i) => ['contradictory row '+i, f => {
      f.list.total_count = 2; f.list.workflow_runs.push({...f.run,id: 101,...patch});
    }]),
    ['out of newest-first order', f => {
      f.list.total_count = 2; f.list.workflow_runs.unshift({...f.run,id:99,created_at:'2026-10-28T11:40:00Z'});
    }],
  ];
  for (const [label, mutate] of cases) {
    const f = fixture(); mutate(f); let historyCalls = 0;
    const result = await read(f, {isRecorded: () => { historyCalls++; return false; }});
    assert.equal(result.ok, false, label);
    assert.equal(result.blocker, 'CONTROL_TOWER_RUN_INVENTORY_INVALID', label);
    assert.equal(result.request, null, label);
    assert.equal(historyCalls, 0, label);
    assert.equal(f.calls.length, 3, label);
    assert.equal(isAuthenticatedControlTowerBuildRequestV1(result.request), false, label);
  }
});

test('complete older tail outside active window admits legitimate >10 results; active boundary still holds', async () => {
  const f = fixture();
  f.list.total_count = 11;
  f.list.workflow_runs.push(...Array.from({length:9},(_,i)=>({...f.run,id:99-i,created_at:'2026-10-28T11:40:00Z'})));
  const value = await read(f);
  assert.equal(value.ok,true,value.blocker);assert.equal(value.request.runId,100);
  assert.equal(isAuthenticatedControlTowerBuildRequestV1(value.request),true);
  assert.equal(f.calls.length,9);
  const g = fixture();g.list.total_count=11;
  g.list.workflow_runs.push(...Array.from({length:9},(_,i)=>({...g.run,id:99-i,created_at:'2026-10-28T11:50:20Z'})));
  const held = await read(g);assert.equal(held.blocker,'CONTROL_TOWER_BUILD_ACTIVE_WINDOW_OVERFLOW');
  assert.equal(g.calls.length,3);
});

test('equal timestamps deterministically select the lower unseen run ID, irrespective of provider tie order', async () => {
  for (const reverse of [false,true]) {
    const f=fixture();const sibling={...f.run,id:101};
    f.list.total_count=2;f.list.workflow_runs=reverse?[sibling,f.run]:[f.run,sibling];
    const result=await read(f);assert.equal(result.ok,true,result.blocker);
    assert.equal(result.request.runId,100);assert.equal(f.calls.length,9);
  }
});

test('selected list/detail identity contradictions cannot open jobs or ZIP', async () => {
  for (const patch of [{created_at:'2026-10-28T12:00:01Z'},{event:'push'},{run_attempt:2}]) {
    const f=fixture();f.list.workflow_runs=[{...f.run,...patch}];
    const result=await read(f);assert.equal(result.ok,false);
    assert.equal(result.blocker,'LATEST_CONTROL_TOWER_BUILD_REQUEST_NOT_READY');
    assert.equal(result.request,null);assert.equal(f.calls.length,4);
  }
});
