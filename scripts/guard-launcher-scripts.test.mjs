import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { analyzeLauncherScriptSource, runLauncherScriptGuard } from './guard-launcher-scripts.mjs';
import { analyzePowerShellSources, inspectPowerShellParserHost, requireAdmittedPowerShellSource } from './launcher-script-powershell-parser-v1.mjs';

test('PowerShell safe interpolation with ${Label}: is allowed', () => {
  const source = 'Write-LiveLog "Opening ${Label}: $Url"\n';
  const violations = analyzeLauncherScriptSource(source, 'windows/sample.ps1');
  assert.equal(violations.length, 0);
});

test('PowerShell unsafe interpolation with $Label: is flagged', () => {
  const source = 'Write-LiveLog "Opening $Label: $Url"\n';
  const violations = analyzeLauncherScriptSource(source, 'windows/sample.ps1');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'ps-interpolation-colon');
});

test('single-quoted quote characters cannot turn a function argument into interpolation', () => {
  const source = String.raw`return '"'+[regex]::Replace($argument,'(\\*)("|$)',{param($match)})+'"'`;
  assert.deepEqual(analyzeLauncherScriptSource(source, 'windows/compiler.ps1'), []);
});

test('a real expanding string after a literal string still reports its hazard', () => {
  const source = `Write-Log 'literal ''quote'' "$Ignored:"'; Write-Log "risky $Label: $Url"`;
  const violations = analyzeLauncherScriptSource(source, 'windows/mixed.ps1');
  assert.equal(violations.length, 1);
  assert.match(violations[0].detail, /\$Label:/);
});

test('multiline literal and expanding here-strings retain their distinct contexts', () => {
  const source = ["$literal = @'", '"literal $Ignored:"', "'@", '$expanded = @"', 'risky $Label:', '"@'].join('\n');
  const violations = analyzeLauncherScriptSource(source, 'windows/here.ps1');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].line, 5);
  assert.match(violations[0].detail, /\$Label:/);
});

test('an expression following a here-string terminator is still scanned', () => {
  const source = ["$literal = @'", '"literal $Ignored:"', "'@ + \"risky $Label:\""].join('\n');
  const violations = analyzeLauncherScriptSource(source, 'windows/here-tail.ps1');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].line, 3);
});

test('ordinary multiline literal strings do not hide a later expanding string', () => {
  const source = ["Write-Log 'literal", '"$Ignored:"', "' ; Write-Log \"risky $Label:\""].join('\n');
  const violations = analyzeLauncherScriptSource(source, 'windows/multiline.ps1');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].line, 3);
});

test('backtick-escaped dollars are literal while escaped quotes preserve interpolation', () => {
  assert.deepEqual(analyzeLauncherScriptSource('Write-Log "literal `$Label: and `$Value,"', 'windows/escaped.ps1'), []);
  const violations = analyzeLauncherScriptSource('Write-Log "escaped `"quote`" and $Label:"', 'windows/escaped.ps1');
  assert.equal(violations.length, 1);
  assert.match(violations[0].detail, /\$Label:/);
  assert.equal(analyzeLauncherScriptSource('Write-Log "escaped backtick ``$Label:"', 'windows/escaped.ps1').length, 1);
});

test('line comments are inert and a block comment ends at its first terminator', () => {
  const source = ['# "ignored $Ignored:"', '<# <# #> Write-Log "risky $Label:"'].join('\n');
  const violations = analyzeLauncherScriptSource(source, 'windows/comments.ps1');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].line, 2);
});

test('actual PowerShell AST distinguishes nested code, variables, comments and quote families', () => {
  const corpus = [
    ['literal expression', "Write-Log \"$('$Ignored:')\"", 0],
    ['nested expanding string', 'Write-Log "$(Write-Log "risky $Label:")"', 1],
    ['variable in expression', 'Write-Log "$($Name, 2)"', 0],
    ['inner punctuation', 'Write-Log "$(Write-Log "risky $Label,")"', 1],
    ['atomic braced name', 'Write-Log "${name$Ignored,}"', 0],
    ['smart double', 'Write-Log “risky $Label:”', 1],
    ['smart single', 'Write-Log ‘literal $Ignored:’', 0],
    ['doubled double quotes', 'Write-Log "quoted ""risky $Label:"" text"', 1],
    ['argument hash', 'Write-Log token#literal "risky $Label:"', 1],
    ['argument variable hash', 'Write-Log $value#literal "risky $Label:"', 1],
    ['argument braced hash', 'Write-Log ${value}#literal "risky $Label:"', 1],
    ['assignment comment', '$s=$value#comment "ignored $Ignored:"', 0],
    ['braced assignment comment', '$s=${value}#comment "ignored $Ignored:"', 0],
    ['index comment', 'Write-Log $arr[0]#comment "ignored $Ignored:"', 0],
    ['member comment', 'Write-Log $value.Property#comment "ignored $Ignored:"', 0],
    ['member suffix', 'Write-Log "$Name.Member"', 0],
    ['multiline nested', "Write-Log \"$(\nWrite-Log 'ignored $Ignored:';\nWrite-Log \"risky $Label:\"\n)\"", 1],
  ];
  const results = analyzePowerShellSources(corpus.map(row => row[1]));
  corpus.forEach(([name, , count], index) => assert.equal(results[index].length, count, name));
});

test('resolution-bearing input is refused before parsing, including conservative literal lookalikes', () => {
  for (const source of [
    "using module 'unread-fixture'", "using <# comment #> assembly 'unread.dll'",
    "using # comment\nmodule 'unread-fixture'", "using\u0085module 'unread-fixture'",
    "u`sing ass`embly 'unread.dll'", "using `u{6d}odule 'unread-fixture'",
    'Write-Log "using module is unsupported here too"', 'Import-DscResource -ModuleName unread',
  ]) assert.throws(() => requireAdmittedPowerShellSource(source), { code: 'LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT' });
  for (const source of ['using namespace System.Text', 'diffusing module', 'using Modular']) requireAdmittedPowerShellSource(source);
});

test('actual parser host proves policy, constrained canary, restoration and retry refusal without a compiler', () => {
  const host = inspectPowerShellParserHost();
  assert.equal(host.canaryProven, true);
  assert.equal(host.defaultRunspaceRestored, true);
  assert.equal(host.noQueueCanaryProven, true);
  assert.equal(host.inputScriptEvaluated, false);
  assert.equal(host.externalCompilerInvoked, false);
  assert.equal(host.runtimeQualificationGranted, false);
  assert.equal(host.deepProbe.characters, 16393);
  assert.equal(host.deepProbe.defaultRunspaceRestored, true);
  assert.equal(host.deepProbe.sameScheduler, true);
  assert.equal(host.deepProbe.sameThread, true);
  if (host.deepProbe.retryAttempts) {
    assert.equal(host.deepProbe.retryRefused, true);
    assert.equal(host.deepProbe.outcome, 'RETRY_REFUSED');
  } else assert.notEqual(host.deepProbe.outcome, 'RETRY_REFUSED');
});

test('actual configuration input is unsupported rather than a clean inspection', () => {
  assert.throws(() => analyzeLauncherScriptSource('configuration LauncherInspectionFixture {}', 'fixture.ps1'), { code: 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION' });
});

test('importing the synchronous guard API neither starts a parser nor executes its CLI', () => {
  const url = new URL('./guard-launcher-scripts.mjs', import.meta.url).href;
  const code = `import childProcess from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    childProcess.spawnSync = () => { throw new Error('IMPORT_STARTED_A_PROCESS'); };
    syncBuiltinESMExports();
    await import(${JSON.stringify(url)});`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('missing parser and unproven parser output cannot become a clean source result', () => {
  const url = new URL('./guard-launcher-scripts.mjs', import.meta.url).href;
  const code = `import childProcess from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    import assert from 'node:assert/strict';
    let missing = true;
    childProcess.spawnSync = () => missing
      ? { error: Object.assign(new Error('missing'), { code: 'ENOENT' }) }
      : { status: 0, stdout: JSON.stringify({ canaryProven: false }), stderr: '' };
    syncBuiltinESMExports();
    const guard = await import(${JSON.stringify(url)});
    assert.throws(() => guard.analyzeLauncherScriptSource('Write-Log "literal"', 'fixture.ps1'), { code: 'LAUNCHER_PARSER_UNAVAILABLE' });
    missing = false;
    assert.throws(() => guard.analyzeLauncherScriptSource('Write-Log "literal"', 'fixture.ps1'), { code: 'LAUNCHER_PARSER_RESULT_INVALID' });`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('batch escaped parentheses are allowed inside IF block', () => {
  const source = [
    '@echo off',
    'if "%~1"=="" (',
    '  echo launcher-root default ^(auto-open is enabled^).',
    ')',
  ].join('\n');

  const violations = analyzeLauncherScriptSource(source, 'windows/sample.cmd');
  assert.equal(violations.length, 0);
});

test('batch raw parentheses are flagged inside IF block', () => {
  const source = [
    '@echo off',
    'if "%~1"=="" (',
    '  echo launcher-root default (auto-open is enabled).',
    ')',
  ].join('\n');

  const violations = analyzeLauncherScriptSource(source, 'windows/sample.cmd');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'batch-block-unescaped-parenthesis');
});

test('repository launcher and compiler scripts pass the actual dist verification guard', () => {
  const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
  const result = runLauncherScriptGuard(repositoryRoot);
  assert.equal(result.clean, true, JSON.stringify(result.violations, null, 2));
});

test('guard CLI actually rejects hazards when its own module path contains spaces', () => {
  const root = mkdtempSync(join(tmpdir(), 'stephanos-script-guard-'));
  const entry = join(root, 'guard fixture.mjs');
  const scripts = join(root, 'windows');
  try {
    writeFileSync(entry, readFileSync(new URL('./guard-launcher-scripts.mjs', import.meta.url)));
    writeFileSync(join(root, 'launcher-script-powershell-parser-v1.mjs'), readFileSync(new URL('./launcher-script-powershell-parser-v1.mjs', import.meta.url)));
    mkdirSync(scripts);
    writeFileSync(join(scripts, 'analyze-launcher-scripts-v1.ps1'), readFileSync(new URL('./windows/analyze-launcher-scripts-v1.ps1', import.meta.url)));
    const script = join(scripts, 'launcher.ps1');
    writeFileSync(script, 'Write-LiveLog "Opening $Label: $Url"\n');
    const rejected = spawnSync(process.execPath, [entry], { cwd: root, encoding: 'utf8' });
    assert.ifError(rejected.error);
    assert.equal(rejected.status, 1, rejected.stderr);
    assert.match(rejected.stderr, /ps-interpolation-colon/);
    writeFileSync(script, 'Write-LiveLog "Opening ${Label}: $Url"\n');
    const accepted = spawnSync(process.execPath, [entry], { cwd: root, encoding: 'utf8' });
    assert.ifError(accepted.error);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.equal(accepted.stderr, '');
  } finally {
    const target = resolve(root);
    assert.ok(target.startsWith(resolve(tmpdir()) + sep));
    assert.ok(basename(target).startsWith('stephanos-script-guard-'));
    rmSync(target, { recursive: true, force: true });
  }
});
