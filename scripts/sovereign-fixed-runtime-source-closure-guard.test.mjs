// Reuse the canonical parse-only dependency proof in the unfiltered PR lane.
// No packaged repository module is linked, evaluated, installed or qualified.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync, realpathSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { tmpdir } from 'node:os';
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
  assert.equal(result.memberCount, 305);
  assert.ok(result.parsedPaths.includes('shared/vendor/babel-parser-7.29.2.cjs'));
  assert.ok(result.parsed > 0);
  assert.deepEqual(result.missing, [], 'every import/read dependency must belong to the canonical package');
  assert.deepEqual(result.bare, [], 'no ambient package resolution is admitted');
});

test('the exact parser and its license are mandatory closed-package dependencies', () => {
  for (const path of ['shared/vendor/babel-parser-7.29.2.cjs', 'shared/vendor/babel-parser-7.29.2.LICENSE.txt']) {
    const result=closure('--omit='+path);
    assert.equal(result.repositoryModulesEvaluated,false);
    assert.ok(result.missing.some(row=>row.target===path),path);
  }
});

function packageClone() {
  const directory=realpathSync.native(mkdtempSync(join(tmpdir(),'fixed-closure-vendor-')));
  const manifest=JSON.parse(readFileSync(new URL('../shared/agents/sovereignFixedRuntimeSourceClosureV1.json',import.meta.url),'utf8'));
  for (const path of [...manifest.paths,'shared/agents/sovereignFixedRuntimeSourceClosureV1.json']) {
    const target=join(directory,path);mkdirSync(dirname(target),{recursive:true});
    copyFileSync(join(root,path),target);
  }
  return { directory, manifest };
}
function removeClone(directory) {
  const actual=realpathSync.native(directory),temporary=realpathSync.native(tmpdir());
  assert.ok(actual.startsWith(temporary+sep));
  assert.match(actual.slice(temporary.length+1),/^fixed-closure-vendor-[A-Za-z0-9]+$/);
  rmSync(actual,{recursive:true,force:true});
}

test('substituted parser code cannot add a require edge or execute during closure inspection', () => {
  const {directory}=packageClone();
  try {
    const target=join(directory,'shared/vendor/babel-parser-7.29.2.cjs');
    writeFileSync(target,readFileSync(target,'utf8')+"\nrequire('unadmitted-parser-dependency'); throw new Error('MUST_NOT_RUN');\n");
    const result=closure('--fixture-root='+directory);
    assert.equal(result.repositoryModulesEvaluated,false);
    assert.ok(result.missing.some(row=>row.file==='shared/vendor/babel-parser-7.29.2.cjs'&&row.commonJsSourceUnproven));
  } finally {removeClone(directory);}
});

test('the finite CommonJS contract rejects every additional module even inside a changed manifest', () => {
  const {directory,manifest}=packageClone();
  try {
    const path='shared/vendor/unadmitted.cjs';manifest.paths.push(path);
    writeFileSync(join(directory,path),"throw new Error('MUST_NOT_RUN');\n");
    writeFileSync(join(directory,'shared/agents/sovereignFixedRuntimeSourceClosureV1.json'),JSON.stringify(manifest));
    const result=closure('--fixture-root='+directory);
    assert.equal(result.repositoryModulesEvaluated,false);
    assert.ok(result.missing.some(row=>row.file===path&&row.commonJsSourceUnproven));
  } finally {removeClone(directory);}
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
