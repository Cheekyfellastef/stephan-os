import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const pngInfo = bytes => {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.subarray(12, 16).toString(), 'IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
};
test('normal launcher favicon is the 64px derivative; original touch icon stays intact', () => {
  const html = read('index.html').toString('utf8');
  assert.match(html, /<link rel="apple-touch-icon" href="stephanos-icon\.png">/);
  assert.match(html, /<link rel="icon" type="image\/png" sizes="64x64" href="assets\/stephanos-favicon-64\.png">/);
  assert.equal((html.match(/<link rel="icon"/g) || []).length, 1);
  const original = read('stephanos-icon.png');
  const favicon = read('assets/stephanos-favicon-64.png');
  assert.deepEqual(pngInfo(original), { width: 1024, height: 1024, colorType: 2 });
  assert.deepEqual(pngInfo(favicon), { width: 64, height: 64, colorType: 2 });
  assert.ok(favicon.length < 16 * 1024);
  assert.ok(favicon.length < original.length / 100);
  // The derivative is a full-frame high-quality bicubic resize of the retained
  // opaque source. If the source logo intentionally changes, regenerate it.
  assert.equal(sha(original), '31edd3f6ed8f555a6409c0420bc5ab80d496c4a82f4b0e9dced3fd7afb0d92b5');
  assert.equal(sha(favicon), '34351ff64927f874ec0c6385ec30d6fde433343fdcab8cde427f35ee5919db0e');
});