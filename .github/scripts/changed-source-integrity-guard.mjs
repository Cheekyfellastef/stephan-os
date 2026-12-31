#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHANGED_SOURCE_INTEGRITY_SCHEMA = 'stephanos.changed-source-integrity.v1';

const SOURCE_EXTENSION = /\.(?:cjs|js|mjs)$/i;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function bounded(value, max = 12000) {
  const normalized = typeof value === 'string' ? value : String(value ?? '');
  return normalized.length <= max ? normalized : normalized.slice(0, max);
}

export function collectChangedJavaScriptFiles({
  baseRef = 'origin/main',
  cwd = process.cwd(),
  execGit = execFileSync,
} = {}) {
  const output = execGit(
    'git',
    ['diff', '--name-only', '-z', '--diff-filter=ACMRT', `${baseRef}...HEAD`],
    { cwd, encoding: 'buffer', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const bytes = Buffer.isBuffer(output) ? output : Buffer.from(String(output), 'utf8');
  // Only NUL-delimited Git paths are unambiguous. Newlines are valid filenames.
  if (bytes.length && bytes[bytes.length - 1] !== 0) {
    throw new Error('CHANGED_SOURCE_DIFF_PATH_ENCODING_INVALID');
  }
  // Reject lossy path decoding; U+FFFD and a leading BOM may be real filename data.
  let decoded;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('CHANGED_SOURCE_DIFF_PATH_ENCODING_INVALID');
  }
  return Object.freeze(
    [...new Set(
      decoded
        .split('\0')
        .filter((path) => path && SOURCE_EXTENSION.test(path)),
    )].sort(),
  );
}

export function validateJavaScriptFiles(files = [], {
  cwd = process.cwd(),
  runNodeCheck = (path) => spawnSync(
    process.execPath,
    ['--check', resolve(cwd, path)],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ),
  stat = (path) => lstatSync(resolve(cwd, path)),
} = {}) {
  const checked = [];
  const failures = [];

  for (const path of files) {
    let fileStat;
    try {
      fileStat = stat(path);
    } catch (error) {
      failures.push(Object.freeze({
        path,
        blocker: 'CHANGED_SOURCE_FILE_MISSING',
        detail: bounded(error?.message || error),
      }));
      continue;
    }
    if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
      failures.push(Object.freeze({
        path,
        blocker: 'CHANGED_SOURCE_FILE_NOT_REGULAR',
        detail: 'Changed JavaScript source must be a regular non-symlink file.',
      }));
      continue;
    }

    const result = runNodeCheck(path);
    checked.push(path);
    if (result?.status !== 0) {
      failures.push(Object.freeze({
        path,
        blocker: 'CHANGED_SOURCE_SYNTAX_INVALID',
        detail: bounded(result?.stderr || result?.stdout || `node --check exited ${result?.status}`),
      }));
    }
  }

  return Object.freeze({
    ok: failures.length === 0,
    blocker: failures.length ? 'CHANGED_SOURCE_INTEGRITY_FAILED' : '',
    schemaVersion: CHANGED_SOURCE_INTEGRITY_SCHEMA,
    checked: Object.freeze(checked),
    failures: Object.freeze(failures),
    finalVerdict: failures.length
      ? 'CHANGED_SOURCE_INTEGRITY_BLOCKED'
      : 'CHANGED_SOURCE_INTEGRITY_PASS',
  });
}

export function runChangedSourceIntegrityGuard(options = {}) {
  let files;
  try {
    files = collectChangedJavaScriptFiles(options);
  } catch (error) {
    return Object.freeze({
      ok: false,
      blocker: 'CHANGED_SOURCE_DIFF_READ_FAILED',
      schemaVersion: CHANGED_SOURCE_INTEGRITY_SCHEMA,
      checked: Object.freeze([]),
      failures: Object.freeze([Object.freeze({
        path: '',
        blocker: 'CHANGED_SOURCE_DIFF_READ_FAILED',
        detail: bounded(error?.stderr || error?.message || error),
      })]),
      finalVerdict: 'CHANGED_SOURCE_INTEGRITY_BLOCKED',
    });
  }
  return validateJavaScriptFiles(files, options);
}

// PR-controlled smoke only. Do not call this from the protected-base source
// integrity attestation: a proposed classifier is executable candidate code.
export function validatePostSyncPrChangedPaths({ baseSha, headSha, cwd = process.cwd(), execGit = execFileSync } = {}, contract = {}) {
  const fail = (blocker, detail = {}) => Object.freeze({
    ok: false, blocker, scope: 'PR_CONTROLLED_INFORMATIONAL_ONLY', runtimeAuthority: false,
    ...detail,
  });
  const sha = /^[a-f0-9]{40}$/;
  if (typeof baseSha !== 'string' || typeof headSha !== 'string' || !sha.test(baseSha) || !sha.test(headSha)) return fail('POST_SYNC_PR_IDENTITY_INVALID');
  const git = (...args) => execGit('git', ['--no-replace-objects', ...args], {
    cwd, encoding: 'buffer', maxBuffer: 4 * 1024 * 1024,
    timeout: 15_000, killSignal: 'SIGKILL', shell: false, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const readSha = (...args) => {
    const value = git(...args);
    return Buffer.isBuffer(value) ? value.toString('ascii').trim() : '';
  };
  try {
    if (readSha('rev-parse', '--verify', 'HEAD^{commit}') !== headSha)
      return fail('POST_SYNC_PR_HEAD_MISMATCH');
    if (readSha('merge-base', baseSha, headSha) !== baseSha)
      return fail('POST_SYNC_PR_BASE_NOT_ANCESTOR');
    // Match the existing post-sync reader's rename semantics, without losing
    // removed names or relying on Git's quoted/newline path rendering.
    const bytes = git('diff', '--name-status', '-z', '--find-renames', baseSha, headSha, '--');
    if (!Buffer.isBuffer(bytes) || bytes.length > 4 * 1024 * 1024
      || (bytes.length && bytes[bytes.length - 1] !== 0))
      return fail('POST_SYNC_PR_DIFF_ENCODING_INVALID');
    let fields;
    try { fields = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes).split('\0'); }
    catch { return fail('POST_SYNC_PR_DIFF_ENCODING_INVALID'); }
    fields.pop();
    const lines = [], rawPaths = [];
    for (let i = 0; i < fields.length;) {
      const status = fields[i++];
      if (!/^(?:[ADMT]|[CR][0-9]{1,3})$/.test(status) || (/^[CR]/.test(status) && Number(status.slice(1)) > 100))
        return fail('POST_SYNC_PR_DIFF_STATUS_INVALID');
      const count = /^[CR]/.test(status) ? 2 : 1;
      const paths = fields.slice(i, i + count);
      i += count;
      // The runtime parser is line-based and normalizes paths. Refuse any
      // alias, control delimiter or leading/trailing whitespace before using it.
      if (paths.length !== count || paths.some(path => !path || path !== path.trim()
        || /[\\\t\r\n]/.test(path) || path.startsWith('./')))
        return fail('POST_SYNC_PR_DIFF_PATH_UNSAFE');
      rawPaths.push(...paths);
      lines.push([status, ...paths].join('\t'));
    }
    const expected = [...new Set(rawPaths)].sort();
    const parsed = contract.parseGitChangedPathStatus(lines.join('\n'));
    if (!parsed?.ok) return fail(parsed?.blocker || 'POST_SYNC_PR_DIFF_PARSE_FAILED');
    if (!Array.isArray(parsed.paths) || JSON.stringify([...parsed.paths].sort()) !== JSON.stringify(expected))
      return fail('POST_SYNC_PR_DIFF_INVENTORY_MISMATCH');
    const plan = contract.classifyPostSyncRefresh(parsed.paths);
    const result = {
      scope: 'PR_CONTROLLED_INFORMATIONAL_ONLY', runtimeAuthority: false,
      baseSha, headSha, classification: plan.classification,
      changedPathCount: expected.length, unknownPathCount: plan.unknownPathCount, unsafePathCount: plan.unsafePathCount,
    };
    if (plan.unknownPathCount || plan.unsafePathCount)
      return fail('POST_SYNC_PR_CLASSIFICATION_BLOCKED', {
        ...result, unknownPaths: plan.internal.unknownPaths, unsafePaths: plan.internal.unsafePaths,
      });
    if (JSON.stringify([...plan.internal.safePaths].sort()) !== JSON.stringify(expected))
      return fail('POST_SYNC_PR_DIFF_INVENTORY_MISMATCH');
    // Intentional activation holds are classified correctly, not a defect.
    // In particular, no source smoke can clear OpenClaw/Spatial owner approval.
    return Object.freeze({ ok: true, blocker: '', ...result });
  } catch {
    return fail('POST_SYNC_PR_DIFF_READ_FAILED');
  }
}

function printResult(result) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.ok) {
    for (const failure of result.failures) {
      process.stderr.write(
        `[source-integrity] ${failure.path || '<diff>'}: ${failure.blocker}\n${failure.detail}\n`,
      );
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = runChangedSourceIntegrityGuard();
  printResult(result);
  process.exitCode = result.ok ? 0 : 1;
  // This direct invocation is the existing unprivileged pull_request smoke.
  // The separately protected base workflow calls only the export above.
  if (result.ok && process.env.GITHUB_EVENT_NAME === 'pull_request') {
    let pathResult;
    try {
      const { readFileSync } = await import('node:fs');
      const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
      const contract = await import('../../shared/agents/postSyncRuntimeRefreshCoordinator.mjs');
      pathResult = validatePostSyncPrChangedPaths({
        baseSha: event.pull_request?.base?.sha, headSha: event.pull_request?.head?.sha,
      }, contract);
    } catch {
      pathResult = { ok: false, blocker: 'POST_SYNC_PR_EVENT_OR_CLASSIFIER_UNAVAILABLE',
        scope: 'PR_CONTROLLED_INFORMATIONAL_ONLY', runtimeAuthority: false };
    }
    process.stdout.write(`${JSON.stringify(pathResult, null, 2)}\n`);
    if (!pathResult.ok) process.exitCode = 1;
  }
}
