import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  chooseSelectedConceptId,
  CONCEPT_CATALOG,
  CONCEPT_LIMIT,
  rankConcepts,
} from '../apps/vr-capability-atlas/atlas-concepts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function avifDimensions(filePath) {
  const bytes = fs.readFileSync(filePath);
  const data = filePath.endsWith('.b64.txt') ? Buffer.from(bytes.toString('ascii').replace(/\s+/g, ''), 'base64') : bytes;
  assert.equal(data.subarray(4, 12).toString('ascii'), 'ftypavif');
  const marker = data.indexOf(Buffer.from('ispe'));
  assert.ok(marker >= 4, `AVIF dimensions unavailable for ${filePath}`);
  return { width: data.readUInt32BE(marker + 8), height: data.readUInt32BE(marker + 12) };
}

test('deluxe atlas exposes 15 unique research-linked concept views', () => {
  assert.equal(CONCEPT_LIMIT, Number.POSITIVE_INFINITY);
  assert.equal(CONCEPT_CATALOG.length, 15);
  assert.equal(new Set(CONCEPT_CATALOG.map((concept) => concept.id)).size, 15);
  assert.equal(CONCEPT_CATALOG.filter((concept) => concept.id.startsWith('oneill-')).length, 5);
  for (const concept of CONCEPT_CATALOG) {
    assert.ok(concept.tags.length >= 8, `${concept.id} should have broad canonical research tags`);
  }
});

test('each concept has separate thumbnail, panel and correctly labelled hero assets', () => {
  const expected = { thumb: [640, 360], panel: [1920, 1080], hero: [3840, 2160] };
  for (const concept of CONCEPT_CATALOG) {
    for (const [variant, dimensions] of Object.entries(expected)) {
      const filePath = path.resolve(root, 'apps/vr-capability-atlas', concept.assets[variant]);
      assert.ok(fs.existsSync(filePath), `${concept.id} ${variant} asset missing`);
      const actual = avifDimensions(filePath);
      const natural = concept.mediaDimensions?.[variant];
      assert.deepEqual([actual.width, actual.height], natural ? [natural.width, natural.height] : dimensions, `${concept.id} ${variant} dimensions`);
    }
  }
});

test('canonical research changes the strongest current concept', () => {
  const hands = rankConcepts(CONCEPT_CATALOG, [{ name: 'Hand proof', text: 'tracked hands body physics grabbing interaction planck higgs vrik', weight: 3 }]);
  const cinema = rankConcepts(CONCEPT_CATALOG, [{ name: 'Cinema proof', text: 'room fixed stereo theatre cutscene halo cinematic camera comfort 6dof', weight: 3 }]);
  assert.equal(hands[0].id, 'physical-interaction');
  assert.equal(cinema[0].id, 'cinematic-theatre');
});

test('user selection survives reranking while automatic selection follows the strongest match', () => {
  const ranked = rankConcepts(CONCEPT_CATALOG, [{ name: 'Conversion', text: 'flat conversion uevr vorpx depth stereo reconstruction openxr', weight: 3 }]);
  assert.equal(chooseSelectedConceptId(ranked, 'adaptive-dialogue', true), 'adaptive-dialogue');
  assert.equal(chooseSelectedConceptId(ranked, 'adaptive-dialogue', false), ranked[0].id);
  assert.equal(chooseSelectedConceptId(ranked, 'missing-concept', true), ranked[0].id);
});

// The bundled form is only transport. These are the retained original AVIF byte identities.
const O_NEILL_ORIGINAL_SHA256 = Object.freeze({
  "apps/vr-capability-atlas/concepts/hero/oneill-agricultural-arc.avif.b64.txt": "495596c6c78443d84612a4521d2a374c66d4b87df240b95acdc925be44b88f19",
  "apps/vr-capability-atlas/concepts/hero/oneill-axis-transit.avif.b64.txt": "cfb39fdf93a3f962a7ab3b3ae47d9f5d6998aa58c338722c03c0dd9cfa2c1977",
  "apps/vr-capability-atlas/concepts/hero/oneill-exterior-dusk.avif.b64.txt": "e863362fa3883375fff7f0da20dcae1665742a06f9efaa0ea6f3640baa71662f",
  "apps/vr-capability-atlas/concepts/hero/oneill-holodeck-observatory.avif.b64.txt": "7ebfe960eb435f6fb7e73ff6b6562ed350c525ba021ba239f0fcbf5dc98eee6a",
  "apps/vr-capability-atlas/concepts/hero/oneill-river-city.avif.b64.txt": "27850a99cee843b5d06046fa0799a2d215ceda7a0ffa62cf4b66a011c9cc4997",
  "apps/vr-capability-atlas/concepts/panel/oneill-agricultural-arc.avif.b64.txt": "234716c9b3c96bb79a3c2d6bf7282504553ec5a6d391207fa7bb7736e71088f2",
  "apps/vr-capability-atlas/concepts/panel/oneill-axis-transit.avif.b64.txt": "d03c39e3675a322d8efc22fec56e515833e6077a6c1e894ea33186a35fef9fbe",
  "apps/vr-capability-atlas/concepts/panel/oneill-exterior-dusk.avif.b64.txt": "d726e66bd737e119b3666117895be09dcfb18e8b5e25f633049665da0f4f129e",
  "apps/vr-capability-atlas/concepts/panel/oneill-holodeck-observatory.avif.b64.txt": "0d56fa67b8b041ebc888608956eec6067e9aeee5cb33296e1838e1ad5249261b",
  "apps/vr-capability-atlas/concepts/panel/oneill-river-city.avif.b64.txt": "8bdfbdc242c5530f70a5b79886823154221f80b81af763a17720a0e24b90f4bb",
  "apps/vr-capability-atlas/concepts/thumb/oneill-agricultural-arc.avif.b64.txt": "2f5948a126d873ee783c7f502ec0d0d5bb97c52a4a1b97af3311feb501629f87",
  "apps/vr-capability-atlas/concepts/thumb/oneill-axis-transit.avif.b64.txt": "210427bd0267863201f320dfa6aa10edfeed1d00b38c658c06c2f1358fe3b545",
  "apps/vr-capability-atlas/concepts/thumb/oneill-exterior-dusk.avif.b64.txt": "6b80565ed6387b269de9ebd7d7068d2e75728cf6391850a881c388a9009c0057",
  "apps/vr-capability-atlas/concepts/thumb/oneill-holodeck-observatory.avif.b64.txt": "cf29b16cee3bd9ad76ebb0bfe8ebe8023962458b168b07b2752df8eda5a147ae",
  "apps/vr-capability-atlas/concepts/thumb/oneill-river-city.avif.b64.txt": "a4c5e539122798fc9e0e47bc40e5bd5f3db077c91310b5c9d91aa003c6a87745"
});

test('all fifteen bundled O’Neill variants decode byte-for-byte to the originals', () => {
  for (const [file, expected] of Object.entries(O_NEILL_ORIGINAL_SHA256)) {
    const encoded = fs.readFileSync(path.join(root, file), 'ascii').replace(/\s+/g, '');
    const bytes = Buffer.from(encoded, 'base64');
    assert.equal(bytes.toString('base64'), encoded, file);
    assert.equal(bytes.subarray(4, 12).toString('ascii'), 'ftypavif', file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, file);
  }
  assert.equal(Object.keys(O_NEILL_ORIGINAL_SHA256).length, 15);
});
