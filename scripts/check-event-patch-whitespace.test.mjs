import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { checkEventPatchWhitespace } from '../.github/scripts/check-event-patch-whitespace.mjs';

const repository = 'Cheekyfellastef/stephan-os';
const origin = `https://github.com/${repository}.git`;
const executable = process.platform === 'win32' ? 'C:\\Program Files\\Git\\cmd\\git.exe' : '/usr/bin/git';
const workflows = ['battle-bridge-github-sync-policy-proof.yml', 'battle-bridge-worker-watchdog-proof.yml'];
let root, template, remote, main, beforeMerge, head, nextFixture = 0;
function git(cwd, ...args) {
  return execFileSync(executable, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'core.autocrlf=false', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
}
function save(cwd, path, content) {
  writeFileSync(join(cwd, path), content);
  git(cwd, 'add', '--', path);
  git(cwd, 'commit', '-m', path);
  return git(cwd, 'rev-parse', 'HEAD');
}
before(() => {
  root = mkdtempSync(join(tmpdir(), 'stephanos-event-whitespace-'));
  template = join(root, 'template'); remote = join(root, 'remote.git');
  mkdirSync(template);
  git(template, 'init', '--initial-branch=main');
  git(template, 'config', 'core.autocrlf', 'false');
  save(template, 'base.txt', 'base\n');
  git(template, 'checkout', '-b', 'feature/preservation');
  beforeMerge = save(template, 'feature.txt', 'checkpoint fix\n');
  git(template, 'checkout', 'main');
  main = save(template, 'reviewed-main.md', 'Historical reviewed Markdown break.  \n');
  git(template, 'checkout', 'feature/preservation');
  git(template, 'merge', '--no-edit', '--no-stat', 'main');
  head = git(template, 'rev-parse', 'HEAD');
  git(root, 'clone', '--bare', '--no-hardlinks', template, remote);
});
after(() => {
  assert.ok(root && relative(tmpdir(), root).startsWith('stephanos-event-whitespace-'));
  rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const cwd = join(root, `case-${nextFixture++}`);
  git(root, 'clone', '--no-hardlinks', template, cwd);
  git(cwd, 'config', 'core.autocrlf', 'false');
  git(cwd, 'remote', 'set-url', 'origin', origin);
  return { cwd, event: { repository: { full_name: repository, default_branch: 'main' },
    ref: 'refs/heads/feature/preservation', before: beforeMerge, after: head, created: false, deleted: false },
  env: { GITHUB_REPOSITORY: repository, GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/feature/preservation', GITHUB_SHA: head },
  // Only the remote-network boundary is replaced. It still uses actual Git and
  // a real independent bare repository; every local identity/diff call is real.
  readCanonicalMain: () => `${git(root, 'ls-remote', '--refs', remote, 'refs/heads/main')}\n` };
}
const check = f => checkEventPatchWhitespace(f);
function pullRequest(f, checkoutSha = head) {
  f.env = { ...f.env, GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/1364/merge', GITHUB_SHA: checkoutSha };
  f.event = { repository: f.event.repository, number: 1364, pull_request: { number: 1364,
    base: { ref: 'main', sha: main, repo: { full_name: repository } },
    head: { sha: head, repo: { full_name: repository } } } };
  git(f.cwd, 'checkout', '--detach', checkoutSha);
  return f;
}

test('preservation push excludes reviewed-main whitespace but the old event range really fails', () => {
  const f = fixture();
  assert.throws(() => git(f.cwd, 'diff', '--check', `${beforeMerge}...${head}`));
  const result = check(f);
  assert.equal(result.ok, true);
  assert.equal(result.range, `${main}...${head}`);
  assert.equal(result.mode, 'branch-push');
});
test('new branch zero-before still checks its complete net patch', () => {
  const f = fixture(); f.event.before = '0'.repeat(40); f.event.created = true;
  assert.equal(check(f).ok, true);
  const bad = save(f.cwd, 'new-branch.txt', 'bad whitespace \n');
  f.env.GITHUB_SHA = f.event.after = bad;
  assert.equal(check(f).blocker, 'PROOF_PATCH_WHITESPACE_INVALID');
});
test('new branch whitespace after a preservation merge still fails', () => {
  const f = fixture();
  f.env.GITHUB_SHA = f.event.after = save(f.cwd, 'feature.txt', 'new bad whitespace \n');
  assert.equal(check(f).blocker, 'PROOF_PATCH_WHITESPACE_INVALID');
});
test('main push uses actual before and catches new whitespace without rechecking old lines', () => {
  const f = fixture(); git(f.cwd, 'checkout', '--detach', main);
  f.event.ref = f.env.GITHUB_REF = 'refs/heads/main'; f.event.before = main;
  f.env.GITHUB_SHA = f.event.after = save(f.cwd, 'main-clean.txt', 'clean\n');
  assert.equal(check(f).ok, true);
  const before = f.event.after;
  f.env.GITHUB_SHA = f.event.after = save(f.cwd, 'main-bad.txt', 'bad whitespace \n');
  f.event.before = before;
  assert.equal(check(f).blocker, 'PROOF_PATCH_WHITESPACE_INVALID');
});
test('PR checks exact base/head from either head or their exact synthetic merge', () => {
  const f = pullRequest(fixture());
  assert.equal(check(f).range, `${main}...${head}`);
  const merge = git(f.cwd, 'commit-tree', `${head}^{tree}`, '-p', main, '-p', head, '-m', 'synthetic PR merge');
  pullRequest(f, merge);
  assert.equal(check(f).ok, true);
});
test('PR newly introduced whitespace cannot be hidden by a synthetic checkout', () => {
  const f = pullRequest(fixture());
  const bad = save(f.cwd, 'pr-bad.txt', 'bad whitespace \n');
  f.event.pull_request.head.sha = bad; f.env.GITHUB_SHA = bad;
  assert.equal(check(f).blocker, 'PROOF_PATCH_WHITESPACE_INVALID');
});
test('PR synthetic checkout with unrelated or additional parents is refused', () => {
  const f = pullRequest(fixture());
  for (const parents of [[beforeMerge, head], [main, head, beforeMerge], [head, main]]) {
    const merge = git(f.cwd, 'commit-tree', `${head}^{tree}`, ...parents.flatMap(p => ['-p', p]), '-m', 'wrong merge');
    pullRequest(f, merge);
    assert.equal(check(f).blocker, 'PROOF_PATCH_PR_MERGE_UNBOUND');
  }
});

for (const [label, change] of [
  ['foreign event repository', f => { f.event.repository.full_name = 'other/repo'; }],
  ['foreign environment repository', f => { f.env.GITHUB_REPOSITORY = 'other/repo'; }],
  ['wrong default branch', f => { f.event.repository.default_branch = 'trunk'; }],
  ['tag push', f => { f.event.ref = f.env.GITHUB_REF = 'refs/tags/v1'; }],
  ['invalid branch ref', f => { f.event.ref = f.env.GITHUB_REF = 'refs/heads/'; }],
  ['deleted branch', f => { f.event.deleted = true; }],
  ['event/ref mismatch', f => { f.env.GITHUB_REF = 'refs/heads/other'; }],
  ['event/head mismatch', f => { f.event.after = main; }],
  ['checkout mismatch', f => { f.env.GITHUB_SHA = f.event.after = main; }],
  ['invalid head SHA', f => { f.env.GITHUB_SHA = '--invalid'; }],
  ['missing before SHA', f => { delete f.event.before; }],
  ['missing before object', f => { f.event.before = 'f'.repeat(40); }],
  ['unrelated before history', f => { f.event.before = git(f.cwd, 'commit-tree', `${main}^{tree}`, '-m', 'unrelated'); }],
  ['zero-before main', f => { f.event.ref = f.env.GITHUB_REF = 'refs/heads/main'; f.event.before = '0'.repeat(40); f.event.created = true; }],
  ['unsupported event', f => { f.env.GITHUB_EVENT_NAME = 'workflow_dispatch'; }],
  ['missing origin/main', f => { git(f.cwd, 'update-ref', '-d', 'refs/remotes/origin/main'); }],
  ['foreign origin', f => { git(f.cwd, 'remote', 'set-url', 'origin', 'https://example.invalid/repo'); }],
  ['origin URL rewrite', f => { git(f.cwd, 'config', 'url.https://example.invalid/.insteadOf', origin); }],
  ['remote main mismatch', f => { f.readCanonicalMain = () => `${beforeMerge}\trefs/heads/main\n`; }],
  ['ambiguous remote main', f => { f.readCanonicalMain = () => `${main}\trefs/heads/main\n${main}\trefs/heads/main\n`; }],
  ['unavailable remote', f => { f.readCanonicalMain = () => { throw new Error('network unavailable'); }; }],
  ['missing PR base object', f => { pullRequest(f); f.event.pull_request.base.sha = 'f'.repeat(40); }],
  ['foreign PR base', f => { pullRequest(f); f.event.pull_request.base.repo.full_name = 'other/repo'; }],
  ['foreign PR head', f => { pullRequest(f); f.event.pull_request.head.repo.full_name = 'other/repo'; }],
]) {
  test(`ambiguous or unavailable proof identity fails closed: ${label}`, () => {
    const f = fixture(); change(f);
    assert.equal(check(f).ok, false);
  });
}
test('moving checkout/ref during canonical-main observation cannot become a pass', () => {
  for (const target of ['HEAD', 'refs/remotes/origin/main']) {
    const f = fixture(); const read = f.readCanonicalMain;
    f.readCanonicalMain = () => { const response = read(); git(f.cwd, 'update-ref', target, beforeMerge); return response; };
    assert.equal(check(f).blocker, 'PROOF_PATCH_IDENTITY_CHANGED');
  }
});
test('unrelated canonical-main and branch history stays blocked', () => {
  const f = fixture();
  const other = git(f.cwd, 'commit-tree', `${main}^{tree}`, '-m', 'unrelated main');
  git(f.cwd, 'update-ref', 'refs/remotes/origin/main', other);
  f.readCanonicalMain = () => `${other}\trefs/heads/main\n`;
  assert.equal(check(f).ok, false);
});
test('both workflows keep read-only functional proofs and invoke the same fixed range guard', () => {
  for (const workflow of workflows) {
    const source = readFileSync(new URL(`../.github/workflows/${workflow}`, import.meta.url), 'utf8');
    assert.match(source, /permissions:\s*\n  contents: read/);
    assert.doesNotMatch(source, /(?:contents|actions|pull-requests|issues): write|workflow_dispatch:|environment:/);
    assert.match(source, /fetch-depth: 0/);
    assert.equal((source.match(/run: node \.github\/scripts\/check-event-patch-whitespace\.mjs/g) || []).length, 1);
    assert.match(source, /node --test scripts\/check-event-patch-whitespace\.test\.mjs/);
    assert.equal(source.split("'.github/scripts/check-event-patch-whitespace.mjs'").length - 1, 2);
    assert.equal(source.split("'scripts/check-event-patch-whitespace.test.mjs'").length - 1, 2);
    assert.doesNotMatch(source, /run: git diff --check|github\.event\.before/);
    assert.match(source, /\[System\.Management\.Automation\.Language\.Parser\]::ParseFile/);
    assert.match(source, workflow.includes('sync-policy') ? /scripts\/battle-bridge-github-sync-executor\.test\.mjs/ : /scripts\/battle-bridge-worker-watchdog-conveyor-fairness\.test\.mjs/);
  }
});
