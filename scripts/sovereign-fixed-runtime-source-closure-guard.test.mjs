// Reuse the canonical parse-only dependency proof in the unfiltered PR lane.
// No packaged repository module is linked, evaluated, installed or qualified.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs', import.meta.url));
function closure(...args) {
  return JSON.parse(execFileSync(process.execPath, ['--experimental-vm-modules', fixture, ...args],
    { cwd: root, encoding: 'utf8', timeout: 15000, maxBuffer: 2097152, stdio: ['ignore', 'pipe', 'pipe'] }));
}

test('every canonical fixed runtime module has a complete parse-only packaged dependency graph', () => {
  const result = closure();
  assert.equal(result.profile, 'fixed-runtime-v1');
  assert.equal(result.repositoryModulesEvaluated, false);
  assert.ok(result.parsed > 0);
  assert.deepEqual(result.missing, [], 'every import/read dependency must belong to the canonical package');
  assert.deepEqual(result.bare, [], 'no ambient package resolution is admitted');
});

test('a missing transitive dependency is reported without evaluating repository modules', () => {
  const path = 'shared/agents/boundedParallelConstructionLanesV1.mjs';
  const result = closure('--omit=' + path);
  assert.equal(result.repositoryModulesEvaluated, false);
  assert.ok(result.missing.some(row => row.target === path), 'the historical missing transitive edge must fail closed');
});

test('the universal PR lane runs canonical closure proof without a curated path filter', () => {
  const workflow = readFileSync(new URL('../.github/workflows/pr-clean.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.match(workflow, /^on:\s*\n  pull_request:\s*\n\s*\njobs:/m,
    'dependency changes must reach this proof without a path allowlist');
  assert.match(workflow, /^\s+run: node --test scripts\/sovereign-fixed-runtime-source-closure-guard\.test\.mjs\s*$/m);
});
