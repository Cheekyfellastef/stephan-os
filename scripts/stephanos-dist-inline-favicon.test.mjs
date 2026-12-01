import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  createStephanosDistManifest,
  getStephanosDistRuntimeAssetReferences,
  repoRoot,
} from './stephanos-build-utils.mjs';

const LOCAL_ASSETS = '<link rel="stylesheet" href="./assets/app.css"><script type="module" src="./assets/app.js"></script>';
const EMPTY_FAVICON = '<link rel="icon" href="data:," />';
const REFERENCES = ['assets/app.css', 'assets/app.js'];
const INVALID_REFERENCE = { code: 'STEPHANOS_DIST_ASSET_REFERENCE_INVALID' };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture(indexHtml = EMPTY_FAVICON + LOCAL_ASSETS) {
  const rootDir = mkdtempSync(join(tmpdir(), 'stephanos-inline-favicon-'));
  const distRoot = join(rootDir, 'apps', 'stephanos', 'dist');
  const files = {
    'index.html': indexHtml,
    'assets/app.js': 'globalThis.__MANIFEST_FIXTURE__ = true;\n',
    'assets/app.css': 'body { color: green; }\n',
    'stephanos-build.json': '{"fixture":true}\n',
  };
  for (const [relativePath, content] of Object.entries(files)) {
    const absolutePath = join(distRoot, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content);
  }
  return { rootDir, distRoot, files };
}

test('dist manifest classifies the real template empty favicon without losing its index bytes', () => {
  const source = readFileSync(join(repoRoot, 'stephanos-ui', 'index.html'), 'utf8');
  const favicon = source.match(/<link rel="icon" href="data:,"\s*\/?>/)?.[0];
  assert.ok(favicon, 'the actual source template retains the empty inline favicon');
  const f = fixture(favicon + LOCAL_ASSETS);
  assert.deepEqual(getStephanosDistRuntimeAssetReferences(f.files['index.html']), REFERENCES);
  const manifest = createStephanosDistManifest({ rootDir: f.rootDir });
  assert.equal(manifest.fileCount, 4);
  assert.equal(manifest.totalBytes, Object.values(f.files).reduce((total, value) => total + Buffer.byteLength(value), 0));
  assert.deepEqual(manifest.entries.map(entry => entry.path), ['index.html', ...REFERENCES, 'stephanos-build.json']);
  assert.equal(manifest.entries[0].sha256, hash(f.files['index.html']));
  assert.equal(manifest.entries[0].size, Buffer.byteLength(f.files['index.html']));
});

test('empty favicon recognition accepts only equivalent complete quoted rel and href attributes', () => {
  for (const tag of [
    EMPTY_FAVICON,
    "<link href='data:,' rel='icon'>",
    '<LINK\nHREF = "data:,"\tREL = "ICON"\n/>',
    '<link rel = "icon" href = \'data:,\' >',
  ]) {
    const references = getStephanosDistRuntimeAssetReferences(tag + LOCAL_ASSETS);
    assert.deepEqual(references, REFERENCES, tag);
    assert.equal(Object.isFrozen(references), true);
  }
});

test('empty favicon classification rejects payloads, non-icon relations, malformed and duplicate attributes', () => {
  for (const tag of [
    '<script src="data:,"></script>',
    '<script rel="icon" href="data:,"></script>',
    '<link rel="stylesheet" href="data:,">',
    '<link rel="preload" href="data:,">',
    '<link rel="shortcut icon" href="data:,">',
    '<link rel="icon stylesheet" href="data:,">',
    '<link rel="icon" href="data:,payload">',
    '<link rel="icon" href="data:image/svg+xml,<svg/>">',
    '<link rel="icon" href="data:;base64,">',
    '<link rel="icon" href="DATA:,">',
    '<link rel="icon" href="data:, ">',
    '<link rel="icon" href=" data:,">',
    '<link rel="icon" href="data:&#44;">',
    '<link rel="icon" href="data:," src="./assets/app.js">',
    '<link rel="icon" href="data:," src=./assets/app.js>',
    '<link rel="icon" src="data:,">',
    '<link rel="icon" href="data:," href="./assets/app.css">',
    '<link rel="icon" href="data:," HREF="data:,">',
    '<link rel="icon" href="data:," href=./assets/app.css>',
    '<link rel="icon" rel="stylesheet" href="data:,">',
    '<link rel="icon" REL="icon" href="data:,">',
    '<link rel="icon" href="data:," type="image/png">',
    '<link rel="icon" href="data:," onload="alert(1)">',
    '<link data-rel="icon" href="data:,">',
    '<link rel="icon" data-href="data:,">',
    '<link title=\'rel="icon"\' href="data:,">',
    '<link rel=icon href="data:,">',
    '<link rel="icon" href=data:,>',
    '<link rel="icon" href="data:," disabled>',
  ]) {
    assert.throws(() => getStephanosDistRuntimeAssetReferences(tag + LOCAL_ASSETS), INVALID_REFERENCE, tag);
  }
});

test('an inline favicon cannot exempt remote, escaping or duplicate external resources', () => {
  for (const reference of [
    'https://example.test/app.js', '//example.test/app.js', '/assets/app.js',
    '../outside.js', './assets/../outside.js', './assets//app.js', '././assets/app.js',
    './assets/app.js?version=1', './assets/app.js#fragment', './assets/%2e%2e/outside.js',
    'data:,', 'javascript:alert(1)', '',
  ]) {
    assert.throws(() => getStephanosDistRuntimeAssetReferences(
      `${EMPTY_FAVICON}<script src="${reference}"></script>`,
    ), INVALID_REFERENCE, reference);
  }
  assert.throws(() => getStephanosDistRuntimeAssetReferences(
    EMPTY_FAVICON + LOCAL_ASSETS + '<script src="./assets/app.js"></script>',
  ), { code: 'STEPHANOS_DIST_ASSET_REFERENCE_DUPLICATE' });
  const missing = fixture(EMPTY_FAVICON + '<script src="./assets/missing.js"></script>');
  assert.throws(() => createStephanosDistManifest({ rootDir: missing.rootDir }), {
    code: 'STEPHANOS_DIST_MANIFEST_REQUIRED_FILE_MISSING',
  });
});

test('manifest fingerprint still binds inline markup and every external resource byte', () => {
  const f = fixture();
  const initial = createStephanosDistManifest({ rootDir: f.rootDir });
  writeFileSync(join(f.distRoot, 'index.html'), '<link href="data:," rel="icon">' + LOCAL_ASSETS);
  const changedInlineMarkup = createStephanosDistManifest({ rootDir: f.rootDir });
  assert.notEqual(changedInlineMarkup.fingerprint, initial.fingerprint);
  assert.notEqual(changedInlineMarkup.entries[0].sha256, initial.entries[0].sha256);
  writeFileSync(join(f.distRoot, 'assets', 'app.js'), 'globalThis.__CHANGED__ = true;\n');
  const changedScript = createStephanosDistManifest({ rootDir: f.rootDir });
  assert.notEqual(changedScript.fingerprint, changedInlineMarkup.fingerprint);
  writeFileSync(join(f.distRoot, 'assets', 'app.css'), 'body { color: red; }\n');
  assert.notEqual(createStephanosDistManifest({ rootDir: f.rootDir }).fingerprint, changedScript.fingerprint);
});

test('empty inline favicon retains manifest file count and byte bounds', () => {
  const f = fixture();
  const manifest = createStephanosDistManifest({ rootDir: f.rootDir });
  assert.throws(() => createStephanosDistManifest({ rootDir: f.rootDir, maxFiles: 3 }), {
    code: 'STEPHANOS_DIST_MANIFEST_TOO_MANY_FILES',
  });
  assert.throws(() => createStephanosDistManifest({
    rootDir: f.rootDir, maxFileBytes: Buffer.byteLength(f.files['index.html']) - 1,
  }), { code: 'STEPHANOS_DIST_MANIFEST_FILE_TOO_LARGE' });
  assert.throws(() => createStephanosDistManifest({
    rootDir: f.rootDir, maxTotalBytes: manifest.totalBytes - 1,
  }), { code: 'STEPHANOS_DIST_MANIFEST_FILE_TOO_LARGE' });
});
