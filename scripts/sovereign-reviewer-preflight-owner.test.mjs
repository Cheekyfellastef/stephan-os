import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { classifySovereignMaintenanceExecutionRouteV1 } from './sovereign-commander-http.mjs';
import { reviewerProbePlanMatchesV1 } from './sovereign-commander-http.mjs';
const root = resolve('.'), head = 'd'.repeat(40);
const plan = { kind: 'fixed-process', processId: 'reviewer-install-preflight',
  expectedMain: head, executable: process.execPath, timeoutMs: 240000,
  args: [resolve(root, 'scripts', 'sovereign-reviewer-preflight.mjs'), '--expected-main', head] };
test('Windows keeps preflight under the owner and refuses unknown installer actions', () => {
  const route = id => classifySovereignMaintenanceExecutionRouteV1(id, { nativeWindows: true });
  assert.equal(route(plan.processId), 'OWNED_REVIEWER_SOURCE_PROBE');
  assert.equal(route('reviewer-install'), 'BLOCKED_UNQUALIFIED');
});
test('bind source observation to one exact process and current installed head', () => {
  assert.equal(reviewerProbePlanMatchesV1(plan, root, head), true);
  for (const mutation of [{ executable: 'other' }, { args: [...plan.args, '--install'] },
      { expectedMain: 'b'.repeat(40) }, { timeoutMs: 0 }, { kind: 'other' }, { processId: 'other' },
      { args: ['other', '--expected-main', head] }])
    assert.equal(reviewerProbePlanMatchesV1({ ...plan, ...mutation }, root, head), false);
  assert.equal(reviewerProbePlanMatchesV1(plan, root, ''), false);
});
