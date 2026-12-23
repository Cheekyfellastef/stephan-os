const assert = require('node:assert/strict');
const { before, test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { pathToFileURL } = require('node:url');
const productionFile = path.resolve(__dirname, '../shared/runtime/landingPageRegressionProtection.mjs');
let
  isProtectedFile,
  validateJavaScriptSyntax,
  detectDuplicateImports,
  detectUnusedImports,
  createBackup,
  restoreFromBackup,
  runRegressionCheck,
  attemptAutomaticRecovery;

before(async () => {
  ({ isProtectedFile, validateJavaScriptSyntax, detectDuplicateImports,
    detectUnusedImports, createBackup, restoreFromBackup, runRegressionCheck,
    attemptAutomaticRecovery } = await import(pathToFileURL(productionFile).href));
});

async function inProject(run) {
  const previous = process.cwd();
  const parent = fs.mkdtempSync(path.join(tmpdir(), 'stephanos-regression-protection-'));
  const project = path.join(parent, 'project');
  fs.mkdirSync(project);
  process.chdir(project);
  try {
    return await run(project, parent);
  } finally {
    process.chdir(previous);
    delete globalThis.__regressionBrowserState;
    fs.rmSync(parent, { recursive: true, force: true });
  }
}

function writeProjectFile(relative, content = 'export const working = true;\n') {
  const file = path.resolve(relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

async function fixedClock(run) {
  const OriginalDate = globalThis.Date;
  globalThis.Date = class extends OriginalDate {
    constructor(...args) {
      super(...(args.length ? args : ['2026-12-02T12:00:00.000Z']));
    }
    static now() { return OriginalDate.parse('2026-12-02T12:00:00.000Z'); }
  };
  try { return await run(); }
  finally { globalThis.Date = OriginalDate; }
}

const browserFixture = [
  "const state = globalThis.__regressionBrowserState;",
  "if (state.dependencyFailure) {",
  "  const error = new Error(state.dependencyFailure);",
  "  if (state.dependencyCode) error.code = state.dependencyCode;",
  "  throw error;",
  "}",
  "function fail(stage) { if (state.failAt === stage) throw new Error(state.message || stage + ' failed'); }",
  "export const chromium = {",
  "  async launch() {",
  "    state.launchCalls = (state.launchCalls || 0) + 1;",
  "    fail('launch');",
  "    const callbacks = {};",
  "    return {",
  "      async newPage() {",
  "        fail('page');",
  "        return {",
  "          on(name, callback) { callbacks[name] = callback; },",
  "          async goto(url) {",
  "            state.visited = url;",
  "            fail('navigation');",
  "            if (state.pageError) callbacks.pageerror(new Error(state.pageError));",
  "            return { ok: () => (state.httpStatus || 200) < 400, status: () => state.httpStatus || 200 };",
  "          },",
  "          async waitForSelector() { fail('render'); },",
  "          async $() { return state.registry === false ? null : {}; },",
  "          async $$() { return [{}, {}]; }",
  "        };",
  "      },",
  "      async close() { state.closeCalls = (state.closeCalls || 0) + 1; fail('close'); }",
  "    };",
  "  }",
  "};"
].join('\n');

async function withBrowserFixture(project, state) {
  globalThis.__regressionBrowserState = state;
  const copiedModule = path.join(project, 'landingPageRegressionProtection.mjs');
  fs.copyFileSync(productionFile, copiedModule);
  const packageDir = path.join(project, 'node_modules', 'playwright');
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ type: 'module', exports: './index.mjs' }));
  fs.writeFileSync(path.join(packageDir, 'index.mjs'), browserFixture);
  return import(pathToFileURL(copiedModule).href);
}

test('declared protected paths include runtime modules without crossing path segments', () => {
  for (const file of [
    'index.html', 'main.js', 'modules/command-deck/command-deck.js',
    'shared/runtime/memoryInsightsDisplay.mjs',
    'C:\\project\\shared\\runtime\\conversationMemory.mjs'
  ]) assert.equal(isProtectedFile(file), true, file);
  for (const file of ['shared/runtimeExtra/example.mjs', 'shared/runtime/deeper/example.mjs', 'shared/runtime/example.txt']) {
    assert.equal(isProtectedFile(file), false, file);
  }
});

test('existing syntax, duplicate-import and unused-import diagnostics retain their results', async () => {
  await inProject(async () => {
    const malformed = writeProjectFile('bad.mjs', 'export function broken( {\n');
    assert.equal((await validateJavaScriptSyntax(malformed)).valid, false);
    const duplicates = writeProjectFile('duplicates.mjs', "import { first } from './a.mjs';\nimport { first } from './a.mjs';\n");
    assert.equal((await detectDuplicateImports(duplicates)).hasDuplicates, true);
    const unused = writeProjectFile('unused.mjs', "import { unused } from './a.mjs';\nexport const other = true;\n");
    assert.equal((await detectUnusedImports(unused)).hasUnused, true);
  });
});

test('retention preserves ten distinct newest backups, including same-millisecond calls', async () => {
  await inProject(async () => fixedClock(async () => {
    const original = writeProjectFile('nested/example.mjs');
    const backups = [];
    for (let index = 0; index < 14; index += 1) {
      fs.writeFileSync(original, String(index));
      backups.push(await createBackup(original));
    }
    assert.equal(new Set(backups).size, 14);
    assert.deepEqual(backups.map(file => fs.existsSync(file)), [false, false, false, false, ...Array(10).fill(true)]);
    assert.deepEqual(backups.slice(-10).map(file => fs.readFileSync(file, 'utf8')), Array.from({ length: 10 }, (_, index) => String(index + 4)));
  }));
});

test('cleanup leaves unrelated backup-like files untouched', async () => {
  await inProject(async () => {
    const original = writeProjectFile('nested/example.mjs');
    const other = writeProjectFile('.regression-backups/nested/example.mjs.backup-not-a-timestamp', 'unrelated');
    await createBackup(original);
    assert.equal(fs.readFileSync(other, 'utf8'), 'unrelated');
  });
});

test('restore maps the timestamped backup to the original project path and preserves backup bytes', async () => {
  await inProject(async () => {
    const original = writeProjectFile('nested/example.mjs', 'original\n');
    const backup = await createBackup(original);
    fs.writeFileSync(original, 'changed\n');
    assert.equal(await restoreFromBackup(backup), true);
    assert.equal(fs.readFileSync(original, 'utf8'), 'original\n');
    assert.equal(fs.readFileSync(backup, 'utf8'), 'original\n');
    assert.equal(fs.existsSync(path.join(path.dirname(backup), 'example.mjs')), false);
  });
});

test('restore can recreate a removed original file in its existing directory', async () => {
  await inProject(async () => {
    const original = writeProjectFile('nested/example.mjs', 'original\n');
    const backup = await createBackup(original);
    fs.unlinkSync(original);
    await restoreFromBackup(backup);
    assert.equal(fs.readFileSync(original, 'utf8'), 'original\n');
  });
});

test('backup and restore reject outside-project paths without modifying those files', async () => {
  await inProject(async (project, parent) => {
    const outside = path.join(parent, 'outside.mjs');
    fs.writeFileSync(outside, 'outside\n');
    await assert.rejects(createBackup(outside), /inside the project/);
    const fakeBackup = outside + '.backup-2026-12-02T12-00-00-000Z';
    fs.writeFileSync(fakeBackup, 'fake\n');
    await assert.rejects(restoreFromBackup(fakeBackup), /inside the project/);
    assert.equal(fs.readFileSync(outside, 'utf8'), 'outside\n');
    assert.equal(fs.readFileSync(fakeBackup, 'utf8'), 'fake\n');
  });
});

test('source and backup directory symlinks cannot redirect backup writes', async () => {
  await inProject(async (project, parent) => {
    const outside = path.join(parent, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'example.mjs'), 'outside\n');
    fs.symlinkSync(outside, path.join(project, 'linked'), 'junction');
    await assert.rejects(createBackup(path.join(project, 'linked', 'example.mjs')), /symbolic links/);
    const original = writeProjectFile('example.mjs');
    fs.symlinkSync(outside, path.join(project, '.regression-backups'), 'junction');
    await assert.rejects(createBackup(original), /symbolic links/);
    assert.deepEqual(fs.readdirSync(outside), ['example.mjs']);
  });
});

test('restore refuses a destination directory redirected through a symlink', async () => {
  await inProject(async (project, parent) => {
    const original = writeProjectFile('nested/example.mjs', 'original\n');
    const backup = await createBackup(original);
    const outside = path.join(parent, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'example.mjs'), 'outside\n');
    fs.rmSync(path.join(project, 'nested'), { recursive: true });
    fs.symlinkSync(outside, path.join(project, 'nested'), 'junction');
    await assert.rejects(restoreFromBackup(backup), /symbolic links/);
    assert.equal(fs.readFileSync(path.join(outside, 'example.mjs'), 'utf8'), 'outside\n');
  });
});

test('automatic recovery rejects a backup for another file before writing either target', async () => {
  await inProject(async () => {
    const first = writeProjectFile('first.mjs', 'export const first = 1;\n');
    const second = writeProjectFile('second.mjs', 'export const second = 2;\n');
    const backup = await createBackup(first);
    fs.writeFileSync(first, 'modified first\n');
    const result = await attemptAutomaticRecovery(backup, second);
    assert.equal(result.success, false);
    assert.match(result.error, /does not belong/);
    assert.equal(fs.readFileSync(first, 'utf8'), 'modified first\n');
    assert.equal(fs.readFileSync(second, 'utf8'), 'export const second = 2;\n');
  });
});

test('automatic recovery restores and rechecks the intended noncritical file', async () => {
  await inProject(async () => {
    const original = writeProjectFile('example.mjs', 'export const working = true;\n');
    const backup = await createBackup(original);
    fs.writeFileSync(original, 'export function broken( {\n');
    assert.equal((await runRegressionCheck(original)).success, false);
    const result = await attemptAutomaticRecovery(backup, original);
    assert.equal(result.success, true);
    assert.equal(result.verification.success, true);
    assert.equal(fs.readFileSync(original, 'utf8'), 'export const working = true;\n');
  });
});

for (const stage of ['launch', 'page', 'navigation', 'render']) {
  test('browser ' + stage + ' failure remains a failure and closes any launched browser', async () => {
    await inProject(async project => {
      const state = { failAt: stage, message: 'observed ' + stage + ' failure' };
      const module = await withBrowserFixture(project, state);
      const result = await module.verifyWithBrowser('http://example.invalid/');
      assert.equal(result.success, false);
      assert.equal(result.status, 'FAILED');
      assert.equal(result.failureStage, stage);
      assert.equal(result.error, state.message);
      assert.equal(state.closeCalls || 0, stage === 'launch' ? 0 : 1);
    });
  });
}

test('HTTP failures and page JavaScript errors cannot produce a browser PASS', async () => {
  for (const state of [{ httpStatus: 500 }, { pageError: 'render crashed' }, { registry: false }]) {
    await inProject(async project => {
      const module = await withBrowserFixture(project, state);
      const result = await module.verifyWithBrowser();
      assert.equal(result.success, false);
      assert.equal(result.status, 'FAILED');
      assert.equal(state.closeCalls, 1);
    });
  }
});

test('successful browser verification reports the page and closes its browser', async () => {
  await inProject(async project => {
    const state = {};
    const module = await withBrowserFixture(project, state);
    const result = await module.verifyWithBrowser();
    assert.equal(result.success, true);
    assert.equal(result.status, 'PASSED');
    assert.equal(result.hasProjectRegistry, true);
    assert.equal(result.tileCount, 2);
    assert.equal(state.closeCalls, 1);
  });
});

test('browser cleanup failure is not hidden by an otherwise successful page', async () => {
  await inProject(async project => {
    const state = { failAt: 'close', message: 'browser did not close' };
    const module = await withBrowserFixture(project, state);
    const result = await module.verifyWithBrowser();
    assert.equal(result.success, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.failureStage, 'close');
    assert.equal(result.cleanupError, state.message);
  });
});

test('a missing browser dependency blocks critical-file verification rather than green SKIPPED', async () => {
  await inProject(async project => {
    const state = {
      dependencyFailure: "Cannot find package 'playwright' imported from regression verification",
      dependencyCode: 'ERR_MODULE_NOT_FOUND'
    };
    const module = await withBrowserFixture(project, state);
    const critical = writeProjectFile('main.js');
    const result = await module.runRegressionCheck(critical);
    assert.equal(result.success, false);
    assert.equal(result.blockingError, 'Browser verification failed');
    assert.equal(result.stages.browserVerification.status, 'UNAVAILABLE');
    assert.equal(state.launchCalls || 0, 0);
  });
});

test('module initialization errors are distinguished from a missing Playwright package', async () => {
  await inProject(async project => {
    const module = await withBrowserFixture(project, { dependencyFailure: 'transitive dependency initialization failed' });
    const result = await module.verifyWithBrowser();
    assert.equal(result.success, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.failureStage, 'dependency');
    assert.equal(result.error, 'transitive dependency initialization failed');
  });
});

test('absolute critical file paths retain mandatory browser verification', async () => {
  for (const file of ['main.js', 'index.html', 'modules/command-deck/command-deck.js']) {
    await inProject(async project => {
      const module = await withBrowserFixture(project, { failAt: 'navigation', message: 'page unavailable' });
      const result = await module.runRegressionCheck(writeProjectFile(file));
      assert.equal(result.success, false);
      assert.equal(result.stages.browserVerification.status, 'FAILED');
      assert.equal(result.stages.browserVerification.error, 'page unavailable');
    });
  }
});

test('Node syntax checking rejects balanced invalid JavaScript and duplicate bindings', async () => {
  await inProject(async () => {
    const balanced = writeProjectFile('balanced-invalid.mjs', 'export const broken = ;\n');
    const syntax = await validateJavaScriptSyntax(balanced);
    assert.equal(syntax.valid, false);
    assert.match(syntax.errors[0].message, /SyntaxError/);
    const duplicate = writeProjectFile('duplicate-binding.mjs',
      "import { first } from './a.mjs';\nimport { second as first } from './b.mjs';\n");
    assert.equal((await validateJavaScriptSyntax(duplicate)).valid, false);
    const diagnostic = await detectDuplicateImports(duplicate);
    assert.equal(diagnostic.hasDuplicates, true);
    assert.deepEqual(diagnostic.duplicates.map(item => item.module), ['./a.mjs', './b.mjs']);
    assert.ok(diagnostic.duplicates.every(item => item.binding === 'first'));
  });
});

test('valid JavaScript strings, comments and distinct imports from one module remain valid', async () => {
  await inProject(async () => {
    const file = writeProjectFile('valid-delimiters.mjs',
      "import { first } from './same.mjs';\nimport { second } from './same.mjs';\n"
      + "const text = '({[';\n// unmatched comment delimiters: } } ) ]\n"
      + "export const value = first + second + text;\n");
    assert.equal((await validateJavaScriptSyntax(file)).valid, true);
    assert.deepEqual(await detectDuplicateImports(file), { hasDuplicates: false, duplicates: [] });
    assert.equal((await runRegressionCheck(file)).success, true);
  });
});

test('syntax checking does not execute top-level code or resolve its imports', async () => {
  await inProject(async () => {
    const file = writeProjectFile('do-not-execute.mjs',
      "import { writeFileSync } from 'node:fs';\n"
      + "import './does-not-exist.mjs';\n"
      + "writeFileSync('execution-marker', 'must not run');\n"
      + "throw new Error('must not run');\n");
    assert.equal((await validateJavaScriptSyntax(file)).valid, true);
    assert.equal(fs.existsSync('execution-marker'), false);
  });
});

test('CommonJS files use their own syntax mode while ES modules retain module syntax', async () => {
  await inProject(async () => {
    const cjs = writeProjectFile('common.cjs', 'if (true) return;\nmodule.exports = {};\n');
    const esm = writeProjectFile('module.mjs', 'if (true) return;\n');
    const invalidCjs = writeProjectFile('invalid.cjs', 'export const value = 1;\n');
    assert.equal((await validateJavaScriptSyntax(cjs)).valid, true);
    assert.equal((await validateJavaScriptSyntax(esm)).valid, false);
    assert.equal((await validateJavaScriptSyntax(invalidCjs)).valid, false);
  });
});

test('HTML syntax is explicitly not applicable and still requires browser verification', async () => {
  await inProject(async project => {
    const file = writeProjectFile('apps/flywheel/flywheel-panel.html',
      '<!doctype html><html><body><main>Fixture</main></body></html>\n');
    const syntax = await validateJavaScriptSyntax(file);
    assert.equal(syntax.valid, true);
    assert.equal(syntax.status, 'NOT_APPLICABLE');
    const module = await withBrowserFixture(project, { failAt: 'navigation', message: 'browser unavailable' });
    const result = await module.runRegressionCheck(file);
    assert.equal(result.stages.syntaxValidation.status, 'NOT_APPLICABLE');
    assert.equal(result.success, false);
    assert.equal(result.stages.browserVerification.status, 'FAILED');
  });
});

test('oversized parser input is refused without executing or truncating it', async () => {
  await inProject(async () => {
    const file = writeProjectFile('oversized.mjs', ' '.repeat(8 * 1024 * 1024 + 1));
    const result = await validateJavaScriptSyntax(file);
    assert.equal(result.valid, false);
    assert.match(result.errors[0].message, /8 MiB/);
  });
});
