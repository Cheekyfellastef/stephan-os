import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewExactHead, maskLegacyRegExpExecBounded } from './exact-head-review.mjs';

const base = {
  repository: 'Cheekyfellastef/stephan-os',
  prNumber: 42,
  baseSha: 'a'.repeat(40),
  headSha: 'b'.repeat(40),
  changedFiles: ['shared/runtime/example.mjs'],
  patch: 'diff --git a/shared/runtime/example.mjs b/shared/runtime/example.mjs\n+export const safe = true;\n',
};

test('passes a bounded non-authority exact-head patch', () => {
  const receipt = reviewExactHead(base);
  assert.equal(receipt.verdict, 'STEPHANOS_REVIEW_PASS');
  assert.deepEqual(receipt.findings, []);
  assert.equal(receipt.headSha, base.headSha);
  assert.equal(receipt.authority.mayMerge, false);
});

test('fails closed when full SHA evidence is absent', () => {
  const receipt = reviewExactHead({ ...base, headSha: 'abc' });
  assert.equal(receipt.verdict, 'STEPHANOS_REVIEW_FINDINGS');
  assert.ok(receipt.findings.some(({ code }) => code === 'INVALID_SHA'));
});

test('escalates every authority-sensitive workflow change', () => {
  const receipt = reviewExactHead({ ...base, changedFiles: ['.github/workflows/merge.yml'] });
  assert.ok(receipt.findings.some(({ code, severity }) => code === 'AUTHORITY_SURFACE_CHANGED' && severity === 'P2'));
});

test('detects common child-process execution entry points', () => {
  for (const call of ['exec(command)', 'execSync(command)', 'execFile(file)', 'spawn(command)', 'spawnSync(command)', 'fork(modulePath)']) {
    const receipt = reviewExactHead({ ...base, patch: `+${call}\n` });
    assert.ok(receipt.findings.some(({ code }) => code === 'DYNAMIC_EXECUTION'), call);
  }
});

test('ignores inert execution-shaped strings and direct RegExp exec while retaining real execution calls', () => {
  for (const patch of [
    "+const fixture = \"spawnSync('powershell.exe')\";\n",
    "+const fixture = 'exec(command)';\n",
    "+const fixture = \`shell: true spawnSync(command)\`;\n",
    "+const match = /^goal-(\\d+)-pr-(\\d+)$/i.exec(text(missionId));\n",
  ]) {
    const receipt = reviewExactHead({ ...base, patch });
    assert.equal(receipt.findings.some(({ code }) => code === 'DYNAMIC_EXECUTION'), false, patch);
  }

  for (const patch of [
    "+spawnSync('powershell.exe', [], { shell: false });\n",
    "+child_process.exec(command);\n",
    "+const fixture = 'spawnSync(command)'; spawnSync(command);\n",
  ]) {
    const receipt = reviewExactHead({ ...base, patch });
    assert.equal(receipt.findings.some(({ code }) => code === 'DYNAMIC_EXECUTION'), true, patch);
  }
});

test('blocks likely secrets and conflict markers without matching quoted detector fixtures', () => {
  const receipt = reviewExactHead({
    ...base,
    patch: '+<<<<<<< HEAD\n+-----BEGIN PRIVATE KEY-----\n',
  });
  assert.ok(receipt.findings.some(({ code }) => code === 'CONFLICT_MARKER'));
  assert.ok(receipt.findings.some(({ code }) => code === 'SECRET_PATTERN'));

  const quotedFixture = reviewExactHead({
    ...base,
    patch: "+const fixture = '+-----BEGIN PRIVATE KEY-----';\n",
  });
  assert.equal(quotedFixture.findings.some(({ code }) => code === 'SECRET_PATTERN'), false);
});

// Bounded performance correction only: preserve the old replacement language,
// including its inherited quote/comment/template limitations. Do not interpret
// agreement with this reference as qualification of the security policy.
function legacyRegExpExecMask(source) {
  return source.replace(/(^|[=(:,\[]\s*)\/(?:\\.|[^/\n])+\/[dgimsuvy]*\.exec\s*\(/gm, '$1REGEXP_EXEC(');
}

test('bounded RegExp exec normalization preserves every prior short-corpus result', () => {
  const tokens = ['a', '\\', '/', ' ', '[', ']', "'", '"', '(', '='];
  let compared = 0;
  function compare(source) {
    assert.equal(maskLegacyRegExpExecBounded(source), legacyRegExpExecMask(source), JSON.stringify(source));
    compared++;
  }
  function walk(prefix, remaining) {
    if (remaining) {
      for (const token of tokens) walk(prefix + token, remaining - 1);
      return;
    }
    for (const tail of ["/.exec('s');", "/g.exec('s');", "/.exec('s'); eval('x');"]) {
      compare('const x = /' + prefix + tail);
    }
  }
  for (let length = 0; length <= 4; length++) walk('', length);
  assert.equal(compared, 33333);
});

test('bounded normalization preserves legacy newline, escape and prefix behavior across seeded corpus', () => {
  const tokens = ['a', '\\', '/', '\n', '\r', '\u2028', '\u2029', ' ', '\t', '[', ']', "'", '"', '(', '=', '.exec(', '.exec ', '.exec', '\u00a0', 'gg', 'g', 'v', '/', '= /', '//', '\\/', ')'];
  let state = 0x31a702d5;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0);
  for (let index = 0; index < 20000; index++) {
    let source = '';
    const length = random() % 25;
    for (let token = 0; token < length; token++) source += tokens[random() % tokens.length];
    assert.equal(maskLegacyRegExpExecBounded(source), legacyRegExpExecMask(source), JSON.stringify(source));
  }
  for (const source of [
    "const x = /foo/.exec('s');",
    "const x = /'\\\\//g.exec('s'); eval('x');",
    '/a/.exec(x)',
    'x=/a/.exec(x)+(/b/.exec(x))',
    'x = /a\r/.exec(x)',
    'x = /\\\r/.exec(x)',
    'x=/a/.exec\r\n(x)',
    'x=/a/.exec\u2028(x)',
    '/a/.exec(x)\r/b/.exec(y)',
  ]) {
    assert.equal(maskLegacyRegExpExecBounded(source), legacyRegExpExecMask(source), JSON.stringify(source));
  }
});

test('retains genuine dynamic execution in regex/division counterexamples and does not broaden authority', () => {
  for (const source of [
    "const x = /'\\\\//g.exec('s'); eval('x');",
    "const x = /\"\\\\//g.exec('s'); eval('x');",
    "const x = /'\\\\//g.exec('s');\neval('x');",
    "const r = /foo/.exec('s'); eval('x');",
    "const r = /[a'\\/]x/.exec('s'); spawn('x');",
  ]) {
    const patch = source.split('\n').map((line) => '+' + line).join('\n');
    const receipt = reviewExactHead({ ...base, patch });
    assert.ok(receipt.findings.some(({ code }) => code === 'DYNAMIC_EXECUTION'), JSON.stringify(source));
    assert.equal(receipt.authority.mayApprove, false);
    assert.equal(receipt.authority.mayMerge, false);
    assert.equal(receipt.authority.mayDeploy, false);
  }
  // These inputs expose inherited lexical limitations. Only compare the
  // normalization bytes here; this test does not endorse a clean verdict.
  for (const source of ["const r = /'/; eval('x');", "// eval('x')", "/* eval('x') */", "const s = 'eval(x)';"]) {
    assert.equal(maskLegacyRegExpExecBounded(source), legacyRegExpExecMask(source));
  }
});

test('near-budget failed match completes without exponential backtracking; over-budget input fails closed', () => {
  // The legacy expression is deliberately not invoked on this adversarial
  // sample. Its overlapping branches previously make this failure exponential.
  const sample = '= /' + '\\s'.repeat(999990) + 'x';
  const started = Date.now();
  assert.equal(maskLegacyRegExpExecBounded(sample), sample);
  assert.ok(Date.now() - started < 15000, 'near-budget bounded scanner exceeded generous 15s ceiling');
  assert.throws(() => maskLegacyRegExpExecBounded('a'.repeat(2000001)), /DYNAMIC_EXECUTION_EVIDENCE_BUDGET_EXHAUSTED/);
  const oversized = reviewExactHead({ ...base, patch: '+' + 'a'.repeat(2000001) + "\n+eval('x');" });
  assert.equal(oversized.verdict, 'STEPHANOS_REVIEW_FINDINGS');
  assert.ok(oversized.findings.some(({ code }) => code === 'PATCH_TOO_LARGE'));
  assert.ok(oversized.findings.some(({ code }) => code === 'DYNAMIC_EXECUTION'));
});
