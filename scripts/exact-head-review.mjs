#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';

const SHA_RE = /^[0-9a-f]{40}$/i;
const MAX_PATCH_BYTES = 2_000_000;


function addedPatchCode(patch) {
  return String(patch ?? '')
    .split(/\r?\n/)
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .map((line) => line.slice(1))
    .join('\n');
}

function maskQuotedLiterals(source) {
  let output = '';
  let quote = '';
  let escaped = false;
  for (const char of String(source ?? '')) {
    if (quote) {
      output += char === '\n' ? '\n' : ' ';
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === quote) {
        quote = '';
      }
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      output += ' ';
      continue;
    }
    output += char;
  }
  return output;
}

// Preserve the exact legacy /(^|prefix)\\/(?:escape|singleton)+\\/.../gm
// replacement language, including its deliberately unchanged lexical limits.
// The old escape and singleton branches overlap at a backslash, causing
// exponential failed searches. Compute each greedy continuation once instead.
// This is not a JavaScript lexer and does not qualify or change review policy.
export function maskLegacyRegExpExecBounded(input) {
  const source = String(input ?? '');
  const length = source.length;
  if (length > MAX_PATCH_BYTES) throw new RangeError('DYNAMIC_EXECUTION_EVIDENCE_BUDGET_EXHAUSTED');

  // At each position, record the end of the first successful greedy
  // continuation after a body token, or zero when no continuation matches.
  // As in the old expression, a backslash may be an escape or a singleton.
  const ends = new Int32Array(length + 2);
  const lineTerminator = (char) => char === '\n' || char === '\r' || char === '\u2028' || char === '\u2029';
  const whitespace = (char) => char !== undefined && /\s/.test(char);
  const flag = (char) => char !== undefined && /[dgimsuvy]/.test(char);

  function firstTokenAt(index) {
    if (source[index] === '\\' && index + 1 < length && !lineTerminator(source[index + 1]) && ends[index + 2]) {
      return ends[index + 2];
    }
    if (index < length && source[index] !== '/' && source[index] !== '\n' && ends[index + 1]) {
      return ends[index + 1];
    }
    return 0;
  }

  function suffixAt(index) {
    if (source[index] !== '/') return 0;
    let cursor = index + 1;
    while (flag(source[cursor])) cursor++;
    if (!source.startsWith('.exec', cursor)) return 0;
    cursor += 5;
    while (whitespace(source[cursor])) cursor++;
    return source[cursor] === '(' ? cursor + 1 : 0;
  }

  // Greedy repetition tries another body token before the suffix.
  // The first-token requirement preserves the original "+" quantifier.
  for (let index = length - 1; index >= 0; index--) {
    ends[index] = firstTokenAt(index) || suffixAt(index);
  }

  const chunks = [];
  let copied = 0;
  for (let index = 0; index < length;) {
    let slash = -1;
    let end = 0;

    // Preserve the original first, zero-width multiline-anchor alternative.
    if ((index === 0 || lineTerminator(source[index - 1])) && source[index] === '/') {
      end = firstTokenAt(index + 1);
      if (end) slash = index;
    }
    if (!end && '=(:,['.includes(source[index])) {
      let cursor = index + 1;
      while (whitespace(source[cursor])) cursor++;
      if (source[cursor] === '/') {
        end = firstTokenAt(cursor + 1);
        if (end) slash = cursor;
      }
    }
    if (end) {
      chunks.push(source.slice(copied, slash), 'REGEXP_EXEC(');
      copied = end;
      index = end;
    } else {
      index++;
    }
  }

  chunks.push(source.slice(copied));
  return chunks.join('');
}

function dynamicExecutionEvidence(patch) {
  const added = maskLegacyRegExpExecBounded(addedPatchCode(patch));
  return maskQuotedLiterals(added);
}

export function reviewExactHead({ repository, prNumber, baseSha, headSha, changedFiles, patch }) {
  const findings = [];

  const add = (severity, code, message, file = null) => {
    findings.push({ severity, code, message, file });
  };

  if (!repository || !Number.isInteger(prNumber) || prNumber < 1) {
    add('P1', 'INVALID_IDENTITY', 'Repository and positive PR number are required.');
  }
  if (!SHA_RE.test(baseSha ?? '') || !SHA_RE.test(headSha ?? '')) {
    add('P1', 'INVALID_SHA', 'Base and head must be full 40-character commit SHAs.');
  }
  if (!Array.isArray(changedFiles) || changedFiles.length === 0) {
    add('P1', 'MISSING_CHANGED_FILES', 'Changed-file evidence is unavailable or empty.');
  }
  if (typeof patch !== 'string' || patch.length === 0) {
    add('P1', 'MISSING_PATCH', 'Complete pull-request patch evidence is unavailable.');
  } else if (Buffer.byteLength(patch, 'utf8') > MAX_PATCH_BYTES) {
    add('P1', 'PATCH_TOO_LARGE', `Patch exceeds ${MAX_PATCH_BYTES} bytes and requires escalation.`);
  }

  const files = Array.isArray(changedFiles) ? changedFiles : [];
  const authorityPatterns = [
    /^\.github\/workflows\//,
    /^shared\/agents\/operatorMergeApprovalGate\.mjs$/,
    /^scripts\/.*merge/i,
    /policy/i,
    /credential/i,
    /secret/i,
  ];

  for (const file of files) {
    if (authorityPatterns.some((pattern) => pattern.test(file))) {
      add('P2', 'AUTHORITY_SURFACE_CHANGED', 'Authority-sensitive surface changed; require explicit human or escalated AI review.', file);
    }
  }

  if (typeof patch === 'string') {
    if (/^\+<{7}|^\+={7}|^\+>{7}/m.test(patch)) {
      add('P1', 'CONFLICT_MARKER', 'Added conflict marker detected.');
    }
    if (/^\+\s*(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16})\s*$/m.test(patch)) {
      add('P0', 'SECRET_PATTERN', 'Potential credential or private key added.');
    }
    try {
      if (Buffer.byteLength(patch, 'utf8') > MAX_PATCH_BYTES) throw new RangeError('DYNAMIC_EXECUTION_EVIDENCE_BUDGET_EXHAUSTED');
      const executableEvidence = dynamicExecutionEvidence(patch);
      if (/(?:\beval\s*\(|\bnew\s+Function\s*\(|\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*\(|child_process\.(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*\(|shell:\s*true)/m.test(executableEvidence)) {
        add('P2', 'DYNAMIC_EXECUTION', 'New dynamic or shell execution requires escalated review.');
      }
    } catch {
      // Incomplete evidence cannot clear a finding. Keep the same P2 escalation
      // class, in addition to any existing PATCH_TOO_LARGE or other findings.
      add('P2', 'DYNAMIC_EXECUTION', 'Dynamic execution evidence could not be established within the bounded scanner; escalated review is required.');
    }
  }

  const blocking = findings.some(({ severity }) => severity === 'P0' || severity === 'P1' || severity === 'P2');
  return Object.freeze({
    schemaVersion: 1,
    reviewer: 'stephanos-deterministic-review-v1',
    repository,
    prNumber,
    baseSha,
    headSha,
    reviewedAt: new Date().toISOString(),
    changedFileCount: files.length,
    verdict: blocking ? 'STEPHANOS_REVIEW_FINDINGS' : 'STEPHANOS_REVIEW_PASS',
    findings,
    authority: Object.freeze({ readOnly: true, mayEdit: false, mayApprove: false, mayMerge: false, mayDeploy: false }),
  });
}

async function main() {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3] ?? 'exact-head-review-receipt.json';
  if (!inputPath) throw new Error('Usage: node scripts/exact-head-review.mjs <input.json> [output.json]');

  const input = JSON.parse(await fs.readFile(inputPath, 'utf8'));
  const receipt = reviewExactHead(input);
  await fs.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');

  console.log(`${receipt.verdict} PR #${receipt.prNumber} @ ${receipt.headSha}`);
  for (const finding of receipt.findings) {
    console.log(`${finding.severity} ${finding.code}${finding.file ? ` ${finding.file}` : ''}: ${finding.message}`);
  }
  process.exitCode = receipt.verdict === 'STEPHANOS_REVIEW_PASS' ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error?.stack ?? String(error));
    process.exitCode = 1;
  });
}
