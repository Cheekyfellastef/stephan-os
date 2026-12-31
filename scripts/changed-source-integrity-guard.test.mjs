import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { mkdirSync, renameSync, unlinkSync, readFileSync } from 'node:fs';
import * as postSyncContract from '../shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
import {
  collectChangedJavaScriptFiles,
  runChangedSourceIntegrityGuard,
  validateJavaScriptFiles,
  validatePostSyncPrChangedPaths,
} from '../.github/scripts/changed-source-integrity-guard.mjs';

test('changed source discovery is deterministic and limits itself to JavaScript source', () => {
  const files = collectChangedJavaScriptFiles({
    execGit: (_command, args) => {
      assert.deepEqual(args, ['diff', '--name-only', '-z', '--diff-filter=ACMRT', 'origin/main...HEAD']);
      return 'z.mjs\0notes.md\0a.js\0a.js\0config.json\0worker.cjs\0';
    },
  });
  assert.deepEqual(files, ['a.js', 'worker.cjs', 'z.mjs']);
});

test('valid changed JavaScript passes syntax validation', () => {
  const root = mkdtempSync(join(tmpdir(), 'stephanos-source-integrity-'));
  writeFileSync(join(root, 'good.mjs'), 'export const value = 1;\n');
  const result = validateJavaScriptFiles(['good.mjs'], { cwd: root });
  assert.equal(result.ok, true);
  assert.equal(result.blocker, '');
  assert.equal(result.finalVerdict, 'CHANGED_SOURCE_INTEGRITY_PASS');
  assert.deepEqual(result.checked, ['good.mjs']);
});

test('truncated JavaScript is reported with exact file and typed blocker', () => {
  const root = mkdtempSync(join(tmpdir(), 'stephanos-source-integrity-'));
  writeFileSync(join(root, 'truncated.mjs'), 'export function broken() {\n  return 1;\n');
  const result = validateJavaScriptFiles(['truncated.mjs'], { cwd: root });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CHANGED_SOURCE_INTEGRITY_FAILED');
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].path, 'truncated.mjs');
  assert.equal(result.failures[0].blocker, 'CHANGED_SOURCE_SYNTAX_INVALID');
  assert.match(result.failures[0].detail, /SyntaxError|Unexpected end/i);
});

test('missing changed source fails closed rather than disappearing from proof', () => {
  const result = validateJavaScriptFiles(['missing.mjs'], {
    stat: () => { throw new Error('ENOENT'); },
  });
  assert.equal(result.ok, false);
  assert.equal(result.failures[0].blocker, 'CHANGED_SOURCE_FILE_MISSING');
});

test('type-changed and newline-containing changed filenames stay in integrity proof', () => {
  const files = collectChangedJavaScriptFiles({
    execGit: (_command, args) => {
      assert.equal(args.includes('--diff-filter=ACMRT'), true);
      assert.equal(args.includes('-z'), true);
      return Buffer.from('broken\nname.js\0link.mjs\0', 'utf8');
    },
  });
  assert.deepEqual(files, ['broken\nname.js', 'link.mjs']);
});

test('ambiguous newline-delimited Git output fails closed', () => {
  assert.throws(() => collectChangedJavaScriptFiles({
    execGit: () => 'safe.js\nunsafe.js\n',
  }), /CHANGED_SOURCE_DIFF_PATH_ENCODING_INVALID/);
});

test('leading-dash changed JavaScript paths use genuine Git discovery and Node syntax checks', () => {
  const root = mkdtempSync(join(tmpdir(), 'stephanos-source-integrity-dash-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const commit = (message) => git(
    '-c', 'user.name=CI Fixture',
    '-c', 'user.email=ci-fixture@example.invalid',
    'commit', '-qm', message,
  );

  git('init', '-q');
  writeFileSync(join(root, 'baseline.txt'), 'baseline\n');
  git('add', '--', 'baseline.txt');
  commit('baseline');

  const dashPaths = ['-literal.mjs', '--guard.js', '-worker.cjs'];
  for (const path of dashPaths) {
    writeFileSync(
      join(root, path),
      path.endsWith('.cjs') ? 'module.exports = { value: 1 };\n' : 'const value = 1;\n',
    );
  }
  git('add', '--', ...dashPaths);
  commit('add leading-dash JavaScript filenames');

  const discovered = collectChangedJavaScriptFiles({ cwd: root, baseRef: 'HEAD~1' });
  assert.deepEqual(discovered, [...dashPaths].sort());
  const result = validateJavaScriptFiles(discovered, { cwd: root });
  assert.equal(result.ok, true, JSON.stringify(result.failures));
  assert.deepEqual(result.checked, discovered);
});

test('invalid UTF-8 raw Git paths cannot alias valid replacement-character filenames', { skip: process.platform === 'win32' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'stephanos-source-integrity-utf8-'));
  const git = (...args) => execFileSync('git', args, { cwd: root });
  const commit = (message) => git('-c', 'user.name=CI Fixture', '-c', 'user.email=ci-fixture@example.invalid', 'commit', '-qm', message);
  try {
    git('init', '-q');
    writeFileSync(join(root, 'bad\uFFFD.js'), 'const good = 1;\n');
    git('add', '--', '.');
    commit('baseline');
    const rawPath = Buffer.concat([Buffer.from(root + '/bad'), Buffer.from([0xff]), Buffer.from('.js')]);
    writeFileSync(rawPath, 'const broken = ;\n');
    git('add', '--', '.');
    commit('invalid UTF-8 changed filename');
    const result = runChangedSourceIntegrityGuard({ cwd: root, baseRef: 'HEAD~1' });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'CHANGED_SOURCE_DIFF_READ_FAILED');
    assert.match(result.failures[0].detail, /CHANGED_SOURCE_DIFF_PATH_ENCODING_INVALID/);
    assert.deepEqual(result.checked, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('valid Unicode, replacement character, leading BOM and newline remain exact filenames', () => {
  const names = ['\uFEFFleading.js', 'bad\uFFFD.js', 'café.mjs', 'line\nbreak.cjs'];
  const discovered = collectChangedJavaScriptFiles({
    execGit: () => Buffer.from(names.join('\0') + '\0', 'utf8'),
  });
  assert.deepEqual(discovered, [...names].sort());
});

const fixtureBase = 'a'.repeat(40);
const fixtureHead = 'b'.repeat(40);
function validateStatus(fields, { actualHead = fixtureHead, ancestor = fixtureBase, baseSha = fixtureBase } = {}) {
  return validatePostSyncPrChangedPaths({
    baseSha, headSha: fixtureHead,
    execGit: (git, args, options) => {
      assert.equal(git, 'git');
      assert.equal(options.timeout, 15_000);
      assert.equal(options.maxBuffer, 4 * 1024 * 1024);
      assert.equal(options.killSignal, 'SIGKILL');
      assert.equal(options.shell, false);
      if (args[1] === 'rev-parse') return Buffer.from(actualHead + '\n');
      if (args[1] === 'merge-base') return Buffer.from(ancestor + '\n');
      assert.deepEqual(args, ['--no-replace-objects', 'diff', '--name-status', '-z', '--find-renames', baseSha, fixtureHead, '--']);
      return Buffer.isBuffer(fields) ? fields : Buffer.from(fields.join('\0') + '\0');
    },
  }, postSyncContract);
}

test('exact PR classifier preserves existing runtime hold distinctions and rejects unknown paths', () => {
  for (const [path, expected] of [
    ['shared/vr/spatialWorkspaceTelemetryProjectionV1.mjs', true],
    ['scripts/sovereign-reviewer-first-commissioning.test.mjs', true],
    ['.github/scripts/changed-source-integrity-guard.mjs', true],
    ['scripts/changed-source-integrity-guard.test.mjs', true],
    ['shared/vr/__unclassified-preventive-fixture__.mjs', false],
    ['scripts/tests/__unclassified-preventive-fixture__.cs', false],
    ['apps/spatial-bridge/quest-entry.html', true],
    ['integrations/openclaw/__existing-owner-hold-fixture__.mjs', true],
    ['docs/example.md', true],
  ]) {
    const r = validateStatus(['A', path]);
    assert.equal(r.ok, expected, JSON.stringify(r));
    assert.equal(r.runtimeAuthority, false);
    assert.equal(r.scope, 'PR_CONTROLLED_INFORMATIONAL_ONLY');
  }
  // The earlier #3852 regression is recognized against whichever exact
  // classifier is under test. A later explicit classification fix may admit it.
  const reviewerPaths = ['scripts/tests/ReviewerMachineClaimFixtureV1.cs',
    'scripts/tests/ReviewerMachineEvidenceFixtureV1.mjs'];
  const reviewerPlan = postSyncContract.classifyPostSyncRefresh(reviewerPaths);
  const reviewer = validateStatus(reviewerPaths.flatMap(path => ['A', path]));
  assert.equal(reviewer.ok, reviewerPlan.unknownPathCount === 0 && reviewerPlan.unsafePathCount === 0);
  assert.equal(reviewer.unknownPathCount, reviewerPlan.unknownPathCount);
  assert.equal(reviewer.changedPathCount, 2);
  assert.equal(validateStatus(['A', 'docs/example.md']).classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.equal(validateStatus(['A', 'integrations/openclaw/fixture.mjs']).classification, 'APPROVAL_REQUIRED_OPENCLAW');
  assert.equal(validateStatus(['M', 'apps/spatial-bridge/quest-entry.html']).classification,
    postSyncContract.classifyPostSyncRefresh(['apps/spatial-bridge/quest-entry.html']).classification);
});

test('exact PR classifier fails closed on malformed identities, malformed bytes, aliases and required removals', () => {
  for (const [r, reason] of [
    [validateStatus(['A', 'docs/example.md'], { baseSha: 'origin/main' }), 'POST_SYNC_PR_IDENTITY_INVALID'],
    [validateStatus(['A', 'docs/example.md'], { actualHead: fixtureBase }), 'POST_SYNC_PR_HEAD_MISMATCH'],
    [validateStatus(['A', 'docs/example.md'], { ancestor: 'c'.repeat(40) }), 'POST_SYNC_PR_BASE_NOT_ANCESTOR'],
    [validateStatus(Buffer.from('M\0docs/example.md')), 'POST_SYNC_PR_DIFF_ENCODING_INVALID'],
    [validateStatus(Buffer.from([65, 0, 0xff, 0])), 'POST_SYNC_PR_DIFF_ENCODING_INVALID'],
    [validateStatus(['U', 'docs/example.md']), 'POST_SYNC_PR_DIFF_STATUS_INVALID'],
    [validateStatus(['R999', 'docs/a.md', 'docs/b.md']), 'POST_SYNC_PR_DIFF_STATUS_INVALID'],
    [validateStatus(['R100', 'docs/a.md']), 'POST_SYNC_PR_DIFF_PATH_UNSAFE'],
    [validateStatus(['A', ' docs/example.md']), 'POST_SYNC_PR_DIFF_PATH_UNSAFE'],
    [validateStatus(['A', 'docs/line\nbreak.md']), 'POST_SYNC_PR_DIFF_PATH_UNSAFE'],
    [validateStatus(['A', 'docs\\example.md']), 'POST_SYNC_PR_DIFF_PATH_UNSAFE'],
  ]) {
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(r.blocker, reason);
    assert.equal(r.runtimeAuthority, false);
  }
  const required = 'scripts/windows/probe-mission-orchestrator-worker-watchdog.ps1';
  const removed = validateStatus(['D', required]);
  assert.equal(removed.ok, false);
  assert.equal(removed.blocker, 'POST_SYNC_CANONICAL_WORKER_WATCHDOG_PROBE_REMOVED');
  assert.equal(validateStatus(['R100', required, 'docs/replacement.md']).blocker,
    'POST_SYNC_CANONICAL_WORKER_WATCHDOG_PROBE_REMOVED');
  const unknownRename = validateStatus(['R100', 'docs/example.md', 'shared/vr/__unclassified-rename__.mjs']);
  assert.equal(unknownRename.ok, false);
  assert.deepEqual(unknownRename.unknownPaths, ['shared/vr/__unclassified-rename__.mjs']);
  const duplicate = validateStatus(['M', 'docs/a.md', 'C100', 'docs/a.md', 'docs/b.md']);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.changedPathCount, 2);
});

test('actual Git exact-base and head fixture keeps deletion and both rename paths', () => {
  const root = mkdtempSync(join(tmpdir(), 'stephanos-post-sync-pr-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = message => git('-c', 'user.name=CI Fixture', '-c', 'user.email=ci-fixture@example.invalid', 'commit', '-qm', message);
  const write = (path, text) => {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, text);
  };
  try {
    git('init', '-q');
    write('docs/rename-from.md', '// unique rename content\n');
    write('docs/delete.md', 'unique deletion content\n');
    git('add', '--', '.');
    commit('baseline');
    const baseSha = git('rev-parse', 'HEAD');
    mkdirSync(join(root, 'shared/vr'), { recursive: true });
    renameSync(join(root, 'docs/rename-from.md'), join(root, 'shared/vr/__unclassified-rename__.mjs'));
    unlinkSync(join(root, 'docs/delete.md'));
    write('docs/added.md', 'different addition content\n');
    git('add', '-A');
    commit('changed');
    const headSha = git('rev-parse', 'HEAD');
    const result = validatePostSyncPrChangedPaths({ baseSha, headSha, cwd: root }, postSyncContract);
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.deepEqual(result.unknownPaths, ['shared/vr/__unclassified-rename__.mjs']);
    assert.equal(result.changedPathCount, 4);
    git('update-ref', 'refs/remotes/origin/main', baseSha);
    // The existing protected caller's syntax export remains unchanged; only
    // the direct PR smoke invokes the proposed classifier.
    assert.equal(runChangedSourceIntegrityGuard({ cwd: root, baseRef: baseSha }).ok, true);
    for (const path of ['.github/scripts/changed-source-integrity-guard.mjs',
      'shared/agents/postSyncRuntimeRefreshCoordinator.mjs', 'shared/agents/postSyncPluginSourceAdoptionV1.mjs',
      'scripts/battle-bridge-github-sync-policy.mjs']) {
      write(path, readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
    }
    const eventPath = join(root, 'event.json');
    writeFileSync(eventPath, JSON.stringify({ pull_request: { base: { sha: baseSha }, head: { sha: headSha } } }));
    const run = name => spawnSync(process.execPath, ['.github/scripts/changed-source-integrity-guard.mjs'], {
      cwd: root, env: { ...process.env, GITHUB_EVENT_NAME: name, GITHUB_EVENT_PATH: eventPath }, encoding: 'utf8',
    });
    const pr = run('pull_request');
    assert.equal(pr.status, 1, pr.stdout + pr.stderr);
    assert.match(pr.stdout, /POST_SYNC_PR_CLASSIFICATION_BLOCKED/);
    assert.match(pr.stdout, /"runtimeAuthority": false/);
    const nonPr = run('push');
    assert.equal(nonPr.status, 0, nonPr.stdout + nonPr.stderr);
    assert.doesNotMatch(nonPr.stdout, /PR_CONTROLLED_INFORMATIONAL_ONLY/);
    const wrong = validatePostSyncPrChangedPaths({ baseSha, headSha: baseSha, cwd: root }, postSyncContract);
    assert.equal(wrong.blocker, 'POST_SYNC_PR_HEAD_MISMATCH');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('exact PR classifier refuses bounded Git timeouts without another invocation or authority', () => {
  for (const failAt of [1, 2, 3]) {
    let calls = 0;
    const r = validatePostSyncPrChangedPaths({
      baseSha: fixtureBase, headSha: fixtureHead,
      execGit: (git, args, options) => {
        calls++;
        assert.equal(git, 'git');
        assert.equal(options.timeout, 15_000);
        assert.equal(options.maxBuffer, 4 * 1024 * 1024);
        assert.equal(options.killSignal, 'SIGKILL');
        assert.equal(options.shell, false);
        if (calls === failAt) throw Object.assign(new Error('fixture timeout'), { code: 'ETIMEDOUT' });
        if (args[1] === 'rev-parse') return Buffer.from(fixtureHead + '\n');
        if (args[1] === 'merge-base') return Buffer.from(fixtureBase + '\n');
        throw new Error('unexpected subsequent call');
      },
    }, postSyncContract);
    assert.equal(r.ok, false);
    assert.equal(r.blocker, 'POST_SYNC_PR_DIFF_READ_FAILED');
    assert.equal(r.runtimeAuthority, false);
    assert.equal(calls, failAt);
  }
});
