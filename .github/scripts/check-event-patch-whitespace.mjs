#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY = 'Cheekyfellastef/stephan-os';
const MAIN_REF = 'refs/remotes/origin/main';
const SHA = /^[a-f0-9]{40}$/;
const ZERO = '0'.repeat(40);
const SCHEMA = 'stephanos.event-patch-whitespace.v1';
const deny = code => { throw Object.assign(new Error(code), { code }); };

function git(args, cwd, allowFailure = false) {
  const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0',
    GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' };
  for (const key of Object.keys(env)) {
    if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG.*)$/i.test(key)) delete env[key];
  }
  const executable = process.platform === 'win32' ? 'C:\\Program Files\\Git\\cmd\\git.exe' : '/usr/bin/git';
  const result = spawnSync(executable, args, { cwd, env, shell: false, windowsHide: true,
    encoding: 'utf8', timeout: 30_000, maxBuffer: 256 * 1024 });
  if (result.error || (!allowFailure && result.status !== 0)) deny('PROOF_PATCH_GIT_READ_FAILED');
  return result;
}

function commit(ref, cwd) {
  const value = git(['rev-parse', '--verify', `${ref}^{commit}`], cwd).stdout.trim();
  if (!SHA.test(value)) deny('PROOF_PATCH_COMMIT_UNPROVEN');
  return value;
}

function exactSha(value) {
  if (typeof value !== 'string' || !SHA.test(value) || value === ZERO) deny('PROOF_PATCH_EVENT_SHA_INVALID');
  return value;
}

function canonicalMainResponse(cwd) {
  return git(['ls-remote', '--refs', 'origin', 'refs/heads/main'], cwd).stdout;
}

export function checkEventPatchWhitespace({ event, env = process.env, cwd = process.cwd(),
  readCanonicalMain = canonicalMainResponse } = {}) {
  try {
    if (env.GITHUB_REPOSITORY !== REPOSITORY || event?.repository?.full_name !== REPOSITORY
        || event.repository.default_branch !== 'main') deny('PROOF_PATCH_REPOSITORY_MISMATCH');
    const checkoutSha = exactSha(env.GITHUB_SHA);
    if (commit('HEAD', cwd) !== checkoutSha) deny('PROOF_PATCH_CHECKOUT_MISMATCH');
    const origin = git(['remote', 'get-url', 'origin'], cwd).stdout.trim();
    if (![ `https://github.com/${REPOSITORY}`, `https://github.com/${REPOSITORY}.git` ].includes(origin)) {
      deny('PROOF_PATCH_ORIGIN_UNTRUSTED');
    }
    // A URL rewrite must not redirect the fixed canonical-main observation.
    const rewrites = git(['config', '--get-regexp', '^url\\..*\\.insteadof$'], cwd, true);
    if (rewrites.status !== 1 || rewrites.stdout.trim()) deny('PROOF_PATCH_ORIGIN_REWRITE_UNPROVEN');

    let baseSha, headSha, mainSha = '', mode;
    if (env.GITHUB_EVENT_NAME === 'pull_request') {
      const pr = event.pull_request;
      if (!Number.isSafeInteger(event.number) || event.number < 1 || pr?.number !== event.number
          || pr.base?.ref !== 'main' || pr.base?.repo?.full_name !== REPOSITORY
          || pr.head?.repo?.full_name !== REPOSITORY
          || env.GITHUB_REF !== `refs/pull/${event.number}/merge`) deny('PROOF_PATCH_PR_IDENTITY_INVALID');
      baseSha = exactSha(pr.base.sha);
      headSha = exactSha(pr.head.sha);
      if (commit(baseSha, cwd) !== baseSha || commit(headSha, cwd) !== headSha) deny('PROOF_PATCH_COMMIT_UNPROVEN');
      if (checkoutSha !== headSha) {
        const parents = git(['rev-list', '--parents', '-n', '1', checkoutSha], cwd).stdout.trim().split(/\s+/);
        if (parents.join(' ') !== [checkoutSha, baseSha, headSha].join(' ')) deny('PROOF_PATCH_PR_MERGE_UNBOUND');
      }
      mode = 'pull-request';
    } else if (env.GITHUB_EVENT_NAME === 'push') {
      if (typeof event.ref !== 'string' || !event.ref.startsWith('refs/heads/')
          || event.ref !== env.GITHUB_REF || event.deleted !== false
          || event.after !== checkoutSha || typeof event.before !== 'string' || !SHA.test(event.before)) {
        deny('PROOF_PATCH_PUSH_IDENTITY_INVALID');
      }
      if (git(['check-ref-format', event.ref], cwd, true).status !== 0) deny('PROOF_PATCH_PUSH_IDENTITY_INVALID');
      headSha = exactSha(event.after);
      if (event.before !== ZERO) {
        if (commit(event.before, cwd) !== event.before
            || git(['merge-base', '--is-ancestor', event.before, headSha], cwd, true).status !== 0) {
          deny('PROOF_PATCH_PUSH_HISTORY_UNPROVEN');
        }
      } else if (event.created !== true) deny('PROOF_PATCH_PUSH_IDENTITY_INVALID');
      if (event.ref === 'refs/heads/main') {
        baseSha = exactSha(event.before);
        mode = 'main-push';
      } else {
        mainSha = commit(MAIN_REF, cwd);
        const advertised = readCanonicalMain(cwd);
        const match = typeof advertised === 'string' && /^([a-f0-9]{40})\trefs\/heads\/main\r?\n?$/.exec(advertised);
        if (!match || match[1] === ZERO || match[1] !== mainSha) deny('PROOF_PATCH_CANONICAL_MAIN_UNPROVEN');
        baseSha = mainSha;
        mode = 'branch-push';
      }
    } else deny('PROOF_PATCH_EVENT_UNSUPPORTED');

    const mergeBases = git(['merge-base', '--all', baseSha, headSha], cwd).stdout.trim().split(/\s+/);
    if (mergeBases.length !== 1 || !SHA.test(mergeBases[0])) deny('PROOF_PATCH_MERGE_BASE_UNPROVEN');
    const range = `${baseSha}...${headSha}`;
    const whitespace = git(['diff', '--check', '--no-ext-diff', '--no-textconv', range, '--'], cwd, true);
    if (whitespace.status !== 0) deny('PROOF_PATCH_WHITESPACE_INVALID');
    if (commit('HEAD', cwd) !== checkoutSha || commit(baseSha, cwd) !== baseSha
        || commit(headSha, cwd) !== headSha || (mainSha && commit(MAIN_REF, cwd) !== mainSha)
        || git(['remote', 'get-url', 'origin'], cwd).stdout.trim() !== origin) deny('PROOF_PATCH_IDENTITY_CHANGED');
    return { schemaVersion: SCHEMA, ok: true, blocker: '', mode, repository: REPOSITORY,
      checkoutSha, baseSha, headSha, canonicalMainSha: mainSha, range };
  } catch (error) {
    return { schemaVersion: SCHEMA, ok: false,
      blocker: /^PROOF_PATCH_[A-Z_]+$/.test(error?.code || '') ? error.code : 'PROOF_PATCH_EVIDENCE_UNAVAILABLE' };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let result;
  try {
    if (process.argv.length !== 2 || !process.env.GITHUB_EVENT_PATH) deny('PROOF_PATCH_ARGUMENTS_INVALID');
    const size = statSync(process.env.GITHUB_EVENT_PATH).size;
    if (size < 2 || size > 8 * 1024 * 1024) deny('PROOF_PATCH_EVENT_UNBOUNDED');
    result = checkEventPatchWhitespace({ event: JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) });
  } catch { result = { schemaVersion: SCHEMA, ok: false, blocker: 'PROOF_PATCH_EVENT_UNAVAILABLE' }; }
  // Do not print raw event data, credentials or offending source-line contents.
  console.log(JSON.stringify(result));
  process.exitCode = result.ok ? 0 : 1;
}
