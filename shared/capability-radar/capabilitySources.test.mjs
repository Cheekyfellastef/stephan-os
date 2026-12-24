import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPABILITY_RADAR_SOURCES,
  CAPABILITY_SOURCE_CATEGORIES,
  filterCapabilitySources,
} from './capabilitySources.mjs';

const ORIGINAL_SOURCES = [
  ['mcp-servers', 'GitHub', 'https://github.com/modelcontextprotocol/servers'],
  ['mcp-sdks', 'GitHub', 'https://github.com/modelcontextprotocol'],
  ['mcpservers-org', 'Directory', 'https://mcpservers.org'],
  ['ollama-core', 'GitHub', 'https://github.com/ollama/ollama'],
  ['ollama-js', 'GitHub', 'https://github.com/ollama/ollama-js'],
  ['ollama-python', 'GitHub', 'https://github.com/ollama/ollama-python'],
  ['llama-index', 'GitHub', 'https://github.com/run-llama/llama_index'],
  ['langgraph', 'GitHub', 'https://github.com/langchain-ai/langgraph'],
  ['langchain', 'GitHub', 'https://github.com/langchain-ai/langchain'],
  ['n8n', 'GitHub', 'https://github.com/n8n-io/n8n'],
  ['awesome-ai-agents-2026', 'GitHub', 'https://github.com/caramaschiHG/awesome-ai-agents-2026'],
  ['awesome-opensource-ai', 'GitHub', 'https://github.com/alvinreal/awesome-opensource-ai'],
  ['hf-models', 'Hugging Face', 'https://huggingface.co/models'],
  ['hf-spaces', 'Hugging Face', 'https://huggingface.co/spaces'],
  ['hf-papers', 'Hugging Face', 'https://huggingface.co/papers'],
];

const CHECKED_DIRECTORY_URLS = [
  'https://awesomesites.ai/',
  'https://developers.openai.com/showcase',
  'https://learn.chatgpt.com/showcase/websites',
  'https://github.com/explore',
  'https://huggingface.co/spaces',
  'https://registry.modelcontextprotocol.io/',
  'https://hub.openclaw.ai/',
  'https://threejs.org/examples/',
  'https://immersive-web.github.io/webxr-samples/',
  'https://aframe.io/examples/',
  'https://polyhaven.com/',
  'https://ambientcg.com/',
];

test('source discovery retains the original source identities and URLs without duplicates', () => {
  const byId = new Map(CAPABILITY_RADAR_SOURCES.map((source) => [source.id, source]));
  assert.equal(byId.size, CAPABILITY_RADAR_SOURCES.length);
  for (const [id, ecosystem, url] of ORIGINAL_SOURCES) {
    assert.ok(byId.has(id), `Original source ${id} remains discoverable`);
    assert.equal(byId.get(id).url, url);
    assert.equal(byId.get(id).ecosystem, ecosystem);
  }
  for (const url of CHECKED_DIRECTORY_URLS) {
    assert.equal(CAPABILITY_RADAR_SOURCES.filter((source) => source.url === url).length, 1, url);
  }
});

test('only the twelve checked directory pages receive a check date; runtime status stays separate', () => {
  const checkedUrls = new Set(CHECKED_DIRECTORY_URLS);
  for (const source of CAPABILITY_RADAR_SOURCES) {
    assert.equal(source.lastCheckedAt, checkedUrls.has(source.url) ? '2026-12-14' : null, source.id);
    assert.equal(Object.hasOwn(source, 'externalMindStatus'), false, source.id);
    for (const field of ['name', 'ecosystem', 'category', 'description', 'reuseStatus']) {
      assert.equal(typeof source[field], 'string', `${source.id}.${field}`);
      assert.ok(source[field].trim(), `${source.id}.${field} is readable`);
    }
  }
  assert.equal(CAPABILITY_RADAR_SOURCES.find((source) => source.id === 'ollama-core').reuseStatus,
    'Check individual project licences');
});

test('category choices are sorted, unique and include every directory category', () => {
  assert.deepEqual(CAPABILITY_SOURCE_CATEGORIES, [
    '3D Assets', 'AI Models & Tools', 'Agents & Automation', 'Apps & Websites',
    'MCP & Plugins', 'Open Source', 'VR & Spatial',
  ]);
  for (const source of CAPABILITY_RADAR_SOURCES) {
    assert.ok(CAPABILITY_SOURCE_CATEGORIES.includes(source.category), source.id);
  }
});

test('category and search combine to narrow actual discoveries', () => {
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, {
    category: 'VR & Spatial', query: 'WebXR',
  }).map((source) => source.id), ['webxr-samples']);
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, {
    category: 'Apps & Websites', query: 'WebXR',
  }), []);
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, {
    category: '3D Assets', query: 'textures',
  }).map((source) => source.id), ['poly-haven']);
});

test('search trims whitespace and ignores case across source metadata', () => {
  const sources = [
    { id: 'name', name: 'Photon display' },
    { id: 'description', description: 'A photon demonstration' },
    { id: 'ecosystem', ecosystem: 'Photon Tools' },
    { id: 'category', category: 'Photon Research' },
    { id: 'unrelated', name: 'Other source' },
  ];
  assert.deepEqual(filterCapabilitySources(sources, { query: '  pHoToN  ' })
    .map((source) => source.id), ['name', 'description', 'ecosystem', 'category']);
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, {
    query: '  hUGgIng fAcE  ', category: 'AI Models & Tools',
  }).map((source) => source.id), ['hf-models', 'hf-spaces', 'hf-papers']);
});

test('unknown categories are matched exactly without changing source records', () => {
  const extra = Object.freeze({ id: 'new', name: 'New discovery', category: 'Future category', custom: 42 });
  const incomplete = Object.freeze({ id: 'unknown', name: null, description: 123 });
  const sources = Object.freeze([extra, incomplete]);
  assert.deepEqual(filterCapabilitySources(sources), [extra, incomplete]);
  assert.deepEqual(filterCapabilitySources(sources, { category: 'Future category' }), [extra]);
  assert.deepEqual(filterCapabilitySources(sources, { category: 'future category' }), []);
  assert.deepEqual(filterCapabilitySources(sources, { query: 'missing' }), []);
  assert.strictEqual(filterCapabilitySources(sources)[0], extra);
  assert.equal(extra.custom, 42);
});

test('empty queries reset search while missing data and unmatched queries stay honest', () => {
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, { query: '   ' }), CAPABILITY_RADAR_SOURCES);
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, { query: 'no-source-has-this-name-2535' }), []);
  assert.deepEqual(filterCapabilitySources(CAPABILITY_RADAR_SOURCES, { category: 'Absent category' }), []);
  assert.deepEqual(filterCapabilitySources(null), []);
  assert.deepEqual(filterCapabilitySources(undefined), []);
  assert.deepEqual(filterCapabilitySources([null, undefined, 42, 'invalid', []]), []);
});
