import {test} from 'node:test';
import assert from 'node:assert/strict';

// Decision-table fixture only: callers must not turn these booleans into authority.
const expected = Object.freeze({
  head: '27db2f0a8951ddecba64f1fbd73d3f95462871e9',
  base: '7736df40b21076f341fe37c40db985801e8c6fbb',
  tree: 'd137e6dc72fdc094afaecf4fc8f78164d5db3e84',
  from: '/index.html/',
  to: '/index.html',
  paths: ['scripts/serve-stephanos-dist.mjs', 'scripts/serve-stephanos-dist.test.mjs'],
  approvedScope: 'launcher-local-bookmark-only',
  queryPreserved: true,
  focusedTestsPassed: true,
  requiredChecksPassed: true,
  independentExactHeadReview: true,
  rollbackPrepared: true,
  trustedReleaseTransport: true,
});
function observe(input) {
  const diff = Object.keys(expected).filter((key) => {
    if (key === 'paths') {
      return !Array.isArray(input.paths)
        || input.paths.length !== expected.paths.length
        || !expected.paths.every((path) => input.paths.includes(path));
    }
    return input[key] !== expected[key];
  });
  return { diff, candidate: diff.length === 0, mergeAuthority: false, deploymentAuthority: false };
}
test('exact scoped launcher is only a routine candidate', () => {
  assert.deepEqual(observe(expected), { diff: [], candidate: true, mergeAuthority: false, deploymentAuthority: false });
});
for (const [name, delta, reason] of [
  ['changed head', {head: 'a'.repeat(40)}, 'head'],
  ['stale base', {base: 'a'.repeat(40)}, 'base'],
  ['different tree', {tree: 'a'.repeat(40)}, 'tree'],
  ['wildcard path', {from:'/index.html/*'}, 'from'],
  ['external destination', {to:'https://example.invalid/'}, 'to'],
  ['lost query', {queryPreserved:false}, 'queryPreserved'],
  ['mixed native change', {paths:[...expected.paths,'src/windows/native.cs']}, 'paths'],
  ['modified release rules', {paths:[...expected.paths,'.github/workflows/merge.yml']}, 'paths'],
  ['duplicate path', {paths:[expected.paths[0], expected.paths[0]]}, 'paths'],
  ['failed focused tests', {focusedTestsPassed:false}, 'focusedTestsPassed'],
  ['red required check', {requiredChecksPassed:false}, 'requiredChecksPassed'],
  ['unknown review', {independentExactHeadReview:undefined}, 'independentExactHeadReview'],
  ['no bounded standing consent', {approvedScope:''}, 'approvedScope'],
  ['no rollback proof', {rollbackPrepared:false}, 'rollbackPrepared'],
  ['inactive transport', {trustedReleaseTransport:false}, 'trustedReleaseTransport'],
]) test(name, () => {
  const r = observe({...expected, ...delta});
  assert.ok(r.diff.includes(reason));
  assert.equal(r.candidate, false);
  assert.equal(r.mergeAuthority || r.deploymentAuthority, false);
});
