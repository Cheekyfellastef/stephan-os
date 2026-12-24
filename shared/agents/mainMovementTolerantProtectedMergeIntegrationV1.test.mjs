import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { evaluateMainMovementTolerantBaseBinding } from './operatorMergeBaseBindingV1.mjs';

const workflow = await readFile(
  new URL('../../.github/workflows/operator-merge-approval-gate.yml', import.meta.url),
  'utf8',
);
const handoff = await readFile(new URL('../../scripts/prove-protected-workflow-actor-handoff.mjs', import.meta.url), 'utf8');
const mailbox = await readFile(
  new URL('./protectedWorkflowDispatchMailboxV1.mjs', import.meta.url),
  'utf8',
);
const baseBinding = await readFile(
  new URL('./operatorMergeBaseBindingV1.mjs', import.meta.url),
  'utf8',
);
const personalMerge = await readFile(
  new URL('./operatorPersonalRepositoryMergeV1.mjs', import.meta.url),
  'utf8',
);
const personalMergeScript = await readFile(
  new URL('../../scripts/operator-protected-personal-repository-merge.mjs', import.meta.url),
  'utf8',
);

test('protected workflow derives material authorization from the owner comment, never caller workflow inputs', () => {
  assert.doesNotMatch(workflow, /^      authorization_head:\s*$/m);
  assert.doesNotMatch(workflow, /^      authorization_head_tree:\s*$/m);
  assert.doesNotMatch(workflow, /^      authorization_base:\s*$/m);
  assert.match(workflow, /authorization_head:\s*\$\{\{ steps\.authorization\.outputs\.authorization_head \}\}/);
  assert.match(workflow, /authorization_head_tree:\s*\$\{\{ steps\.authorization\.outputs\.authorization_head_tree \}\}/);
  assert.match(workflow, /authorization_base:\s*\$\{\{ steps\.authorization\.outputs\.authorization_base \}\}/);
  assert.match(handoff, /proof\.materialAuthorization\.authorizationHead/);
  assert.match(handoff, /proof\.materialAuthorization\.authorizationHeadTree/);
  assert.match(handoff, /proof\.materialAuthorization\.authorizationBase/);
  assert.match(workflow, /STEPHANOS_AUTHORIZATION_HEAD:\s*\$\{\{ needs\.personal-repository-evidence\.outputs\.authorization_head \}\}/);
  assert.match(workflow, /STEPHANOS_AUTHORIZATION_BASE:\s*\$\{\{ needs\.personal-repository-evidence\.outputs\.authorization_base \}\}/);
  assert.match(workflow, /EXPECTED_BASE/);
  assert.match(workflow, /mainMovementTolerantOperatorAuthorizationV1|main-movement-tolerant/i);
  assert.match(workflow, /expected_base:/);
});

test('canonical #1507 dispatch carries only fresh execution tuple and comment identity into workflow', () => {
  assert.match(mailbox, /authorizationBase/);
  assert.match(mailbox, /expectedBase/);
  assert.doesNotMatch(mailbox, /authorization_head:\s*c\.authorizationHead/);
  assert.doesNotMatch(mailbox, /authorization_head_tree:\s*c\.authorizationHeadTree/);
  assert.doesNotMatch(mailbox, /authorization_base:\s*c\.authorizationBase/);
  assert.match(mailbox, /authorization_comment_id:/);
  assert.match(mailbox, /historicalExecutionIdentity/);
});

test('base-binding policy explicitly consumes main-movement compatibility instead of globally weakening base checks', () => {
  assert.match(baseBinding, /mainMovementTolerantOperatorAuthorizationV1|main-movement-tolerant/i);
  assert.match(baseBinding, /authorizationBase/);
  assert.match(baseBinding, /executionBase|expectedBase/);
  assert.doesNotMatch(baseBinding, /reusableAcrossHeads:\s*true/);
});

test('personal-repository executor remains exact on the fresh execution tuple', () => {
  assert.match(personalMerge, /liveMainRef/);
  assert.match(personalMerge, /baseSha/);
  assert.match(personalMerge, /sourceHead/);
  assert.match(personalMerge, /sourceTree/);
  assert.match(personalMerge, /mergeable|mergeStateStatus/);
});

test('canonical evidence collector proves compatible main movement before admitting a diverged comparison', () => {
  assert.match(personalMerge, /mainMovementCompatibilityProven/);
  assert.match(personalMerge, /compatibilityProvenMovedBase/);
  assert.match(personalMergeScript, /proveMainMovementCompatibilityForEvidence/);
  assert.match(personalMergeScript, /evaluateMainMovementTolerantBaseBinding/);
  assert.match(personalMergeScript, /mainMovementCompatibilityProven:\s*mainMovementCompatibility\.proven === true/);
  assert.match(personalMergeScript, /currentHeadBaseRequiredChecksGreen:\s*proof\.requiredChecksGreen === true/);
  assert.match(personalMergeScript, /currentHeadBaseIndependentReviewClean:\s*proof\.independentReviewClean === true/);
});

test('wiring never introduces a raw merge, force, rebase or runtime authority helper into compatibility policy', async () => {
  const policy = await readFile(new URL('./mainMovementTolerantOperatorAuthorizationV1.mjs', import.meta.url), 'utf8');
  assert.match(policy, /mergeAuthority:\s*false/);
  assert.match(policy, /deploymentAuthority:\s*false/);
  assert.match(policy, /runtimeMutationAuthority:\s*false/);
  assert.doesNotMatch(policy, /merge_pull_request\s*\(|git\s+push\s+--force\b|git\s+reset\s+--hard\b|git\s+rebase\b/i);
});


// Execute the actual protected workflow collector with fixed read-only GitHub
// responses. Only its two imports are supplied as their production bindings;
// no policy decision or compatibility result is stubbed.
const collectorBlocks = [...workflow.matchAll(
  /^ {10}node --input-type=module <<'NODE'\r?\n([\s\S]*?)^ {10}NODE$/gm,
)].map(match => match[1].replace(/^ {10}/gm, ''));
const collectorMatches = collectorBlocks.filter(block => block.includes('const afterBlobEstate ='));
assert.equal(collectorMatches.length, 1, 'exactly one production material collector must be exercised');
const collectorSource = collectorMatches[0]
  .replace(/^import \{ evaluateMainMovementTolerantBaseBinding \} from '\.\/shared\/agents\/operatorMergeBaseBindingV1\.mjs';\r?\n/m, '')
  .replace(/^import \{ PERSONAL_REPOSITORY_AUTHORITY \} from '\.\/shared\/agents\/operatorPersonalRepositoryMergeV1\.mjs';\r?\n/m, '');
assert.doesNotMatch(collectorSource, /^import /m, 'unexpected production imports must be reviewed');
const authorityMatch = personalMerge.match(/^export const PERSONAL_REPOSITORY_AUTHORITY = '([^']+)';$/m);
assert.ok(authorityMatch, 'use the production authority identifier');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const executeCollector = new AsyncFunction(
  'process', 'fetch', 'console', 'evaluateMainMovementTolerantBaseBinding',
  'PERSONAL_REPOSITORY_AUTHORITY', collectorSource,
);

const BASE = 'abb2114b49df6d769e4aa8ef76629204a42e42f8';
const BASE_TREE = 'ba20c67e2ba675fb1d9dc1ad8c712cbed5f3c707';
const HEAD = 'f3e1e006a87d6a6817fdc890ca24ddc4e3575863';
const HEAD_TREE = '2bf2cbeea93158b9150c4c23bb55e8927d5bdc58';
const MOVED_BASE = 'a'.repeat(40);
const MOVED_HEAD = 'b'.repeat(40);
const MOVED_TREE = 'c'.repeat(40);
// Actual eight GitHub rename identities in the immutable BASE...HEAD comparison.
// These retain both paths; they are never normalized into ordinary after-blobs.
const approvedRenames = [
  ['ARCHITECTURE.md', 'docs/ARCHITECTURE.md', 'effd1763474c7f760c8696c8d1b5ca7baba8f0ad'],
  ['CURRENT_REPOSITORY_SNAPSHOT.md', 'docs/CURRENT_REPOSITORY_SNAPSHOT.md', 'cac3d4ca7a99c577edf2845549bb325ae6b818b3'],
  ['ROADMAP.md', 'docs/ROADMAP.md', 'cd887739021b1e85ff95daa08a265d46cb07673b'],
  ['STEWARD.md', 'docs/STEWARD.md', 'bc824cad7041c3468d4eceb264eb2b7b15e05ef4'],
  ['VISION.md', 'docs/VISION.md', 'b3d2dbfdec4d89500f3906b53a0fff4ffa3336c6'],
  ['project_state.md', 'docs/project_state.md', '43511580b3be07ab40671fdd748a880b4fc1c1f3'],
  ['settlement-to-receipt-ordering-correction-v1.md', 'docs/settlement-to-receipt-ordering-correction-v1.md', '23c513fb826c0161429a5cde72a61fc6cb045d22'],
  ['system_map.md', 'docs/system_map.md', 'fb59906d942ad31f275e381ad948c4b772b9b642'],
].map(([previous_filename, filename, sha]) => ({ previous_filename, filename, sha, status: 'renamed' }));

function comparison(base, head, files) {
  return {
    status: base === head ? 'identical' : 'ahead', ahead_by: base === head ? 0 : 1,
    behind_by: 0, base_commit: { sha: base }, merge_base_commit: { sha: base },
    head_commit: { sha: head }, commits: base === head ? [] : [{ sha: head }], files,
  };
}

async function runCollectorFixture({ environment = {}, files = approvedRenames, mutate, unavailable } = {}) {
  const env = {
    STEPHANOS_EXECUTION_REPOSITORY: 'Cheekyfellastef/stephan-os',
    STEPHANOS_EXECUTION_PR_NUMBER: '3594',
    STEPHANOS_EXECUTION_BRANCH: 'protection-guardrails-20261201',
    STEPHANOS_EXECUTION_HEAD: HEAD, STEPHANOS_EXECUTION_HEAD_TREE: HEAD_TREE,
    STEPHANOS_EXECUTION_BASE: BASE, STEPHANOS_AUTHORIZATION_HEAD: HEAD,
    STEPHANOS_AUTHORIZATION_HEAD_TREE: HEAD_TREE, STEPHANOS_AUTHORIZATION_BASE: BASE,
    GH_TOKEN: 'unit-test-noncredential', ...environment,
  };
  const currentHead = env.STEPHANOS_EXECUTION_HEAD;
  const currentTree = env.STEPHANOS_EXECUTION_HEAD_TREE;
  const currentBase = env.STEPHANOS_EXECUTION_BASE;
  const treeEntries = files.filter(file => file.status !== 'removed').map(file => ({
    path: file.filename, sha: file.sha, mode: '100644', type: 'blob',
  }));
  const responses = new Map([
    ['/git/commits/' + HEAD, { sha: HEAD, tree: { sha: HEAD_TREE }, parents: [{ sha: 'd'.repeat(40) }] }],
    ['/git/commits/' + BASE, { sha: BASE, tree: { sha: BASE_TREE } }],
    ['/git/trees/' + BASE_TREE, { sha: BASE_TREE, truncated: false, tree: [] }],
    ['/git/trees/' + HEAD_TREE, { sha: HEAD_TREE, truncated: false, tree: treeEntries }],
    ['/git/trees/' + HEAD_TREE + '?recursive=1', { sha: HEAD_TREE, truncated: false, tree: treeEntries }],
    ['/compare/' + BASE + '...' + HEAD, comparison(BASE, HEAD, files)],
  ]);
  if (currentHead !== HEAD) responses.set('/git/commits/' + currentHead, {
    sha: currentHead, tree: { sha: currentTree }, parents: [{ sha: HEAD }, { sha: currentBase }],
  });
  responses.set('/compare/' + BASE + '...' + currentBase, comparison(BASE, currentBase,
    currentBase === BASE ? [] : [{ filename: 'unrelated-main.txt', status: 'modified', sha: 'e'.repeat(40) }]));
  if (currentTree !== HEAD_TREE) {
    responses.set('/git/trees/' + currentTree, { sha: currentTree, truncated: false, tree: treeEntries });
    responses.set('/git/trees/' + currentTree + '?recursive=1', { sha: currentTree, truncated: false, tree: treeEntries });
  }
  if (currentHead !== HEAD || currentBase !== BASE) {
    responses.set('/compare/' + currentBase + '...' + currentHead, comparison(currentBase, currentHead, files));
  }
  const reads = [], observations = [], occurrences = new Map();
  let compatibilityCalls = 0, error = null;
  const fetch = async (url, options) => {
    assert.equal(options.method, 'GET', 'collector must never mutate GitHub');
    assert.equal(options.redirect, 'error');
    const prefix = 'https://api.github.com/repos/Cheekyfellastef/stephan-os';
    assert.ok(url.startsWith(prefix + '/'));
    const path = url.slice(prefix.length);
    reads.push(path);
    if (path === unavailable) return { ok: false, status: 503 };
    assert.ok(responses.has(path), 'unexpected GitHub read: ' + path);
    const occurrence = (occurrences.get(path) || 0) + 1;
    occurrences.set(path, occurrence);
    let body = structuredClone(responses.get(path));
    if (mutate) body = mutate(body, path, occurrence);
    return { ok: true, status: 200, json: async () => body };
  };
  try {
    await executeCollector({ env }, fetch, { log: value => observations.push(JSON.parse(value)) },
      input => { compatibilityCalls += 1; return evaluateMainMovementTolerantBaseBinding(input); },
      authorityMatch[1]);
  } catch (caught) { error = caught; }
  return { error, reads, observations, compatibilityCalls };
}

function assertExactIdentity(result) {
  assert.equal(result.error, null, result.error?.stack);
  assert.equal(result.compatibilityCalls, 0, 'identity must not fabricate a compatibility result');
  assert.equal(result.reads.some(path => path.startsWith('/compare/')), false);
  assert.deepEqual(result.reads, [
    '/git/commits/' + HEAD, '/git/commits/' + HEAD, '/git/commits/' + BASE,
    '/git/trees/' + BASE_TREE, '/git/trees/' + HEAD_TREE,
  ]);
  assert.equal(result.observations.length, 1);
  assert.deepEqual(result.observations[0], {
    finalVerdict: 'EXACT_AUTHORIZED_SOURCE_IDENTITY_PROVEN',
    authorizationHead: HEAD, executionHead: HEAD,
    authorizationTree: HEAD_TREE, executionTree: HEAD_TREE,
    authorizationBase: BASE, executionBase: BASE, baseTree: BASE_TREE,
    mergeAuthority: false, deploymentAuthority: false, runtimeMutationAuthority: false,
  });
}

test('actual collector proves the unchanged authorized pair containing the eight real documentation renames', async () => {
  assert.equal(approvedRenames.length, 8);
  assertExactIdentity(await runCollectorFixture());
});

test('actual collector does not require an after-blob for a deletion in the unchanged authorized tree pair', async () => {
  const files = [
    { filename: 'ARCHITECTURE.md', status: 'removed', sha: approvedRenames[0].sha },
    { filename: 'docs/ARCHITECTURE.md', status: 'added', sha: approvedRenames[0].sha },
  ];
  assertExactIdentity(await runCollectorFixture({ files }));
});

test('every individual tuple drift excludes the exact-identity branch and preserves fail-closed behavior', async t => {
  for (const [label, environment, errorPattern] of [
    ['different head with the same tree', { STEPHANOS_EXECUTION_HEAD: MOVED_HEAD }, /unsupported or unprovable file identity/],
    ['different tree for the same commit', { STEPHANOS_EXECUTION_HEAD_TREE: MOVED_TREE }, /fresh execution source tree/],
    ['different base with the same head and tree', { STEPHANOS_EXECUTION_BASE: MOVED_BASE }, /unsupported or unprovable file identity/],
  ]) await t.test(label, async () => {
    const result = await runCollectorFixture({ environment });
    assert.ok(result.error);
    assert.match(result.error.message, errorPattern);
    assert.equal(result.observations.length, 0);
    assert.equal(result.compatibilityCalls, 0);
  });
});

test('drifted tuples retain the existing removed-file refusal', async () => {
  const result = await runCollectorFixture({
    environment: { STEPHANOS_EXECUTION_HEAD: MOVED_HEAD },
    files: [{ filename: 'ARCHITECTURE.md', status: 'removed', sha: approvedRenames[0].sha }],
  });
  assert.ok(result.error);
  assert.match(result.error.message, /unsupported or unprovable file identity: ARCHITECTURE.md/);
  assert.equal(result.observations.length, 0);
});

test('actual collector rejects missing or forged immutable commit/tree evidence', async t => {
  const cases = [
    ['missing authorization commit', '/git/commits/' + HEAD, 1, () => null],
    ['wrong authorization commit SHA', '/git/commits/' + HEAD, 1, value => ({ ...value, sha: MOVED_HEAD })],
    ['missing authorization tree binding', '/git/commits/' + HEAD, 1, value => ({ ...value, tree: {} })],
    ['wrong current commit SHA', '/git/commits/' + HEAD, 2, value => ({ ...value, sha: MOVED_HEAD })],
    ['wrong current tree binding', '/git/commits/' + HEAD, 2, value => ({ ...value, tree: { sha: MOVED_TREE } })],
    ['missing base commit SHA', '/git/commits/' + BASE, 1, value => ({ tree: value.tree })],
    ['wrong base commit SHA', '/git/commits/' + BASE, 1, value => ({ ...value, sha: MOVED_BASE })],
    ['invalid base tree SHA', '/git/commits/' + BASE, 1, value => ({ ...value, tree: { sha: 'invalid' } })],
    ['wrong base tree identity', '/git/trees/' + BASE_TREE, 1, value => ({ ...value, sha: MOVED_TREE })],
    ['wrong source tree identity', '/git/trees/' + HEAD_TREE, 1, value => ({ ...value, sha: MOVED_TREE })],
    ['missing source tree identity', '/git/trees/' + HEAD_TREE, 1, value => ({ tree: value.tree })],
    ['missing source tree entries', '/git/trees/' + HEAD_TREE, 1, value => ({ ...value, tree: null })],
    ['truncated source tree', '/git/trees/' + HEAD_TREE, 1, value => ({ ...value, truncated: true })],
  ];
  for (const [label, target, occurrence, change] of cases) await t.test(label, async () => {
    const result = await runCollectorFixture({
      mutate: (body, path, count) => path === target && count === occurrence ? change(body) : body,
    });
    assert.ok(result.error, label + ' must fail closed');
    assert.equal(result.observations.length, 0);
    assert.equal(result.compatibilityCalls, 0);
  });
});

test('unavailable immutable Git evidence blocks the exact-identity observation', async () => {
  const result = await runCollectorFixture({ unavailable: '/git/trees/' + HEAD_TREE });
  assert.ok(result.error);
  assert.match(result.error.message, /trusted GitHub evidence unavailable \(503\)/);
  assert.equal(result.observations.length, 0);
});

test('actual collector preserves successful legacy convergence for an ordinary disjoint modification', async () => {
  const result = await runCollectorFixture({
    environment: {
      STEPHANOS_EXECUTION_HEAD: MOVED_HEAD, STEPHANOS_EXECUTION_HEAD_TREE: MOVED_TREE,
      STEPHANOS_EXECUTION_BASE: MOVED_BASE,
    },
    files: [{ filename: 'source.mjs', status: 'modified', sha: 'f'.repeat(40) }],
  });
  assert.equal(result.error, null, result.error?.stack);
  assert.equal(result.compatibilityCalls, 1, 'execute the real existing compatibility evaluator');
  assert.equal(result.observations[0].finalVerdict, 'MAIN_MOVEMENT_TOLERANT_BASE_BINDING_READY');
  assert.equal(result.observations[0].authorizationMode, 'EVIDENCE_EQUIVALENT_PRESERVATION_CONVERGENCE');
  assert.equal(result.observations[0].mergeAuthority, false);
  assert.equal(result.observations[0].deploymentAuthority, false);
  assert.equal(result.observations[0].runtimeMutationAuthority, false);
});

test('the new identity observation cannot replace final protected approval or exact merge consumers', () => {
  const evidence = workflow.indexOf('node scripts/operator-protected-personal-repository-merge.mjs evidence', workflow.indexOf('Re-prove, squash exact head'));
  const identity = workflow.indexOf("finalVerdict: 'EXACT_AUTHORIZED_SOURCE_IDENTITY_PROVEN'");
  const approval = workflow.indexOf('node scripts/operator-protected-personal-repository-merge.mjs approve', identity);
  const merge = workflow.indexOf('node scripts/operator-protected-personal-repository-merge.mjs merge', approval);
  assert.ok(evidence >= 0 && evidence < identity && identity < approval && approval < merge);
  const finalConsumers = workflow.slice(approval - 1200, merge);
  for (const field of ['REPOSITORY', 'PR_NUMBER', 'BRANCH', 'SOURCE_HEAD', 'SOURCE_TREE',
    'BASE_SHA', 'WORKFLOW_RUN_ID', 'WORKFLOW_RUN_ATTEMPT', 'EVIDENCE_SHA256']) {
    assert.ok(finalConsumers.includes('STEPHANOS_EXPECTED_' + field), 'retain final binding: ' + field);
  }
  assert.ok(finalConsumers.includes('STEPHANOS_APPROVAL_RECEIPT'));
  assert.doesNotMatch(collectorSource, /approval_receipt|evidence_sha256\s*=/);
});
