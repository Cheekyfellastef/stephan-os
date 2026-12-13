import test from 'node:test';
import assert from 'node:assert/strict';

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyzeImportStructureInSource, extractImportedIdentifiers, runImportGuard } from '../scripts/guard-import-structure.mjs';

test('import guard passes when imports are at top and bindings are unique', () => {
  const source = [
    "import { a } from 'x';",
    "import b from 'y';",
    '',
    'const value = a + b;',
    'export { value };',
  ].join('\n');

  const violations = analyzeImportStructureInSource(source, 'valid.mjs');
  assert.equal(violations.length, 0);
});

test('import guard accepts a legal line-one shebang before imports', () => {
  const source = [
    '#!/usr/bin/env node',
    "import { a } from 'x';",
    "import b from 'y';",
    'const value = a + b;',
  ].join('\n');

  const violations = analyzeImportStructureInSource(source, 'executable.mjs');
  assert.equal(violations.length, 0);
});

test('a misplaced shebang is explicitly rejected as unparseable source', () => {
  const source = [
    'const value = 1;',
    '#!/usr/bin/env node',
    "import { a } from 'x';",
    'void value;',
  ].join('\n');

  const violations = analyzeImportStructureInSource(source, 'late-shebang.mjs');
  assert.ok(violations.some((violation) => violation.reason === 'import parser failure'));
});

test('import guard fails when an identifier is imported twice', () => {
  const source = [
    "import { a } from 'x';",
    "import { a } from 'x';",
    'const value = a;',
  ].join('\n');

  const violations = analyzeImportStructureInSource(source, 'duplicate.mjs');
  assert.ok(violations.some((violation) => violation.reason === 'duplicate import'));
});

test('import guard catches duplicate binding pattern that previously broke command deck', () => {
  const source = [
    "import { recordStartupLaunchTrigger } from '../../shared/runtime/startupLaunchDiagnostics.mjs';",
    'const ready = true;',
    "import { recordStartupLaunchTrigger } from '../../shared/runtime/startupLaunchDiagnostics.mjs';",
    'export { ready };',
  ].join('\n');

  const violations = analyzeImportStructureInSource(source, 'command-deck-duplicate.mjs');
  assert.ok(violations.some((violation) => violation.reason === 'duplicate import'));
  assert.ok(violations.some((violation) => violation.reason === 'import not at top'));
});

test('import guard fails when an import appears after executable code', () => {
  const source = [
    'const x = 1;',
    "import { a } from 'x';",
    'void x;',
  ].join('\n');

  const violations = analyzeImportStructureInSource(source, 'late-import.mjs');
  assert.ok(violations.some((violation) => violation.reason === 'import not at top'));
});

test('actual AST contexts exclude literal, comment, regex and nested template import lookalikes', () => {
  const cases = [
    "const fixture = `import bad from 'ghost';\nimport { a } from 'ghost';`;",
    'const fixture = "import bad from \'ghost\';";',
    "/* import bad from 'ghost'; */ const value = 1;",
    "// import bad from 'ghost';\nconst value = 1;",
    'const pattern = /import\\s+from/;',
    'const fixture = `outer ${`import bad from "ghost";`}`;',
    "const fixture = String.raw`import base64,hashlib,json,struct,sys,types\ndef observed(): pass`;",
  ];
  for (const source of cases) assert.deepEqual(analyzeImportStructureInSource(source, 'literal.mjs'), [], source);
  assert.ok(analyzeImportStructureInSource(cases[0] + "\nimport { a } from 'x';", 'late.mjs')
    .some(row => row.reason === 'import not at top'));
});

test('directives close the import region, while dynamic imports and import.meta are expressions', () => {
  assert.ok(analyzeImportStructureInSource("'use strict';\nimport a from 'x';", 'directive.mjs')
    .some(row => row.reason === 'import not at top'));
  assert.deepEqual(analyzeImportStructureInSource("const url=import.meta.url; const p=import('missing');", 'dynamic.mjs'), []);
});

test('bindings derive from real default, namespace, alias and escaped identifiers', () => {
  assert.deepEqual(extractImportedIdentifiers("import main, {value as local} from 'x';"), ['main', 'local']);
  assert.deepEqual(extractImportedIdentifiers("import main, * as space from 'x';"), ['main', 'space']);
  assert.deepEqual(extractImportedIdentifiers("import 'side-effect';"), []);
  const rows=analyzeImportStructureInSource(String.raw`import { value as a } from 'x'; import { value as \u0061 } from 'y';`, 'duplicate.mjs');
  assert.ok(rows.some(row => row.reason === 'duplicate import'));
  assert.ok(rows.some(row => row.reason === 'import parser failure'), 'parser errors are never discarded');
});

test('analysis neither resolves imports nor executes the supplied program and fails closed on syntax errors', () => {
  assert.deepEqual(analyzeImportStructureInSource("import 'missing-input-that-must-not-resolve'; throw new Error('MUST_NOT_EXECUTE');", 'inert.mjs'), []);
  assert.ok(analyzeImportStructureInSource('const broken = ;', 'broken.mjs').some(row => row.reason === 'import parser failure'));
});

test('the two actual hosted-failure source files contain no fixture-text imports', () => {
  for (const file of ['scripts/governor-progress-repair.test.mjs', 'scripts/guard-launcher-scripts.test.mjs']) {
    const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    assert.deepEqual(analyzeImportStructureInSource(source,file),[]);
  }
});

test('the complete repository import scan accepts actual source with the fixed parser', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  assert.deepEqual(runImportGuard(root), { clean: true, violations: [] });
});

test('importing the public guard API performs no source scan or child process dispatch', () => {
  const guardUrl = new URL('../scripts/guard-import-structure.mjs', import.meta.url).href;
  const source = [
    "import fs from 'node:fs'; import cp from 'node:child_process';",
    "import { syncBuiltinESMExports } from 'node:module';",
    "fs.readdirSync = () => { throw new Error('IMPORT_TIME_SCAN'); };",
    "cp.spawnSync = () => { throw new Error('IMPORT_TIME_PROCESS'); };",
    'syncBuiltinESMExports();',
    `const api = await import(${JSON.stringify(guardUrl)});`,
    "if (typeof api.analyzeImportStructureInSource !== 'function') throw new Error('PUBLIC_API_MISSING');",
  ].join('\n');
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
    encoding: 'utf8', shell: false, windowsHide: true, timeout: 15000, maxBuffer: 200000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test('real CLI path with spaces refuses real late imports, accepts fixture text and fails without its parser', () => {
  const directory=realpathSync.native(mkdtempSync(join(tmpdir(),'import guard spaces-')));
  const scripts=join(directory,'scripts'),vendor=join(directory,'shared','vendor'),modules=join(directory,'modules');
  mkdirSync(scripts,{recursive:true});mkdirSync(vendor,{recursive:true});mkdirSync(modules,{recursive:true});
  const script=join(scripts,'guard-import-structure.mjs');
  copyFileSync(fileURLToPath(new URL('../scripts/guard-import-structure.mjs',import.meta.url)),script);
  const parser=join(vendor,'babel-parser-7.29.2.cjs');
  copyFileSync(fileURLToPath(new URL('../shared/vendor/babel-parser-7.29.2.cjs',import.meta.url)),parser);
  const target=join(modules,'candidate.mjs');
  const run=()=>spawnSync(process.execPath,[script],{cwd:directory,encoding:'utf8',shell:false,windowsHide:true,timeout:15000,maxBuffer:200000});
  try {
    writeFileSync(target,"const value=1;\nimport {readFile} from 'node:fs';\n");
    const bad=run();assert.equal(bad.error,undefined);assert.equal(bad.status,1);assert.match(bad.stderr,/import not at top/);
    writeFileSync(target,"const fixture=String.raw`import bad from 'ghost';`;\nexport {fixture};\n");
    const good=run();assert.equal(good.error,undefined);assert.equal(good.status,0,good.stderr);
    rmSync(parser);
    const missing=run();assert.equal(missing.error,undefined);assert.notEqual(missing.status,0);assert.match(missing.stderr,/ERR_MODULE_NOT_FOUND/);
  } finally {
    const actual=realpathSync.native(directory),temporary=realpathSync.native(tmpdir());
    assert.ok(actual.startsWith(temporary+sep));assert.match(actual.slice(temporary.length+1),/^import guard spaces-[A-Za-z0-9]+$/);
    rmSync(actual,{recursive:true,force:true});
  }
});
