import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
test('root launcher declares shared stylesheet directly before root and tile overlays', () => {
  const html = read('index.html');
  const paths = Array.from(html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g), match => match[1]);
  assert.deepEqual(paths, ['shared/styles/stephanos-panels.css', 'style.css', 'modules/command-deck/enhancedTiles.css']);
  assert.ok(html.indexOf('href="modules/command-deck/enhancedTiles.css"') < html.indexOf('<style>'));
  for (const path of paths) assert.ok(read(path).trim(), `existing stylesheet ${path}`);
  assert.doesNotMatch(read('style.css'), /@import[^;]*stephanos-panels\.css/);
});

test('direct link resolves to the same stylesheet on local root and hosted repository subpath', () => {
  for (const page of ['http://localhost:4173/index.html', 'https://example.invalid/stephan-os/index.html']) {
    const priorRootCss = new URL('style.css', page);
    const priorImport = new URL('./shared/styles/stephanos-panels.css', priorRootCss);
    assert.equal(new URL('shared/styles/stephanos-panels.css', page).href, priorImport.href);
  }
});