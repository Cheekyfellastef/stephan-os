import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import test from 'node:test';
import {
  analyzeIndependentSecurityReview as analyzeCanonicalIndependentSecurityReview,
  isApprovalBoundaryBootstrapAnalysis,
} from './operatorMergeApprovalGateV2.mjs';
import {
  buildIndependentReviewFindingsArtifact,
  independentReviewFindingsArtifactPayloadSha256,
} from './operatorMergeReviewArtifactV1.mjs';
import { adjudicateQualifiedSpecialistReview } from './qualifiedSpecialistReviewV1.mjs';
import {
  analyzeOpenClawBuilderProviderSpecialistReviewV1 as analyzeComposedOpenClawSpecialist,
} from './openClawBuilderProviderSpecialistReviewV1.mjs';

import {
  OPENCLAW_PROVIDER_POOL_SUCCESSOR_SPECIALIST_PATHS_V1,
  OPENCLAW_UPDATE_PREFLIGHT_SUCCESSOR_SPECIALIST_PATHS_V1,
  OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1,
  OPENCLAW_SHARED_CONVERSATION_PR3563_SPECIALIST_PATHS_V1,
  OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1,
  GOVERNOR_PR3662_SPECIALIST_PATHS_V1,
  analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1,
} from './openClawBuilderProviderSpecialistReviewSuccessorV1.mjs';

const REPOSITORY = 'Cheekyfellastef/stephan-os';
const BRANCH = 'fix/battle-bridge-canonical-git-hardlink-v1';
const OC9_BRANCH = 'agent/1415-openclaw-update-preflight-v1';
const HEAD = '1111111111111111111111111111111111111111';
const BASE = '2222222222222222222222222222222222222222';
const PATH = 'scripts/windows/restart-approved-stephanos-runtime.ps1';

function analysis() {
  return {
    findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path: PATH }],
  };
}

function oc9Analysis() {
  return {
    findings: OPENCLAW_UPDATE_PREFLIGHT_SUCCESSOR_SPECIALIST_PATHS_V1.map((path) => ({
      severity: 'P0',
      code: 'unsupported-high-risk-surface',
      path,
    })),
  };
}

function lineage(overrides = {}) {
  return {
    schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
    repository: REPOSITORY,
    sourceHead: HEAD,
    sourceCommitSha: HEAD,
    baseSha: BASE,
    liveMainBeforeSha: BASE,
    liveMainAfterSha: BASE,
    parents: [BASE],
    comparison: {
      status: 'ahead',
      aheadBy: 1,
      behindBy: 0,
      baseCommitSha: BASE,
      mergeBaseCommitSha: BASE,
    },
    ...overrides,
  };
}

function blobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

function source(path, content) {
  return {
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository: REPOSITORY,
    path,
    ref: HEAD,
    exists: true,
    size: Buffer.byteLength(content, 'utf8'),
    blobSha: blobSha(content),
    content,
  };
}

function testSource(titles) {
  return titles.map((title) => `test('${title}', () => { assert.equal(true, true); });`).join('\n');
}

function oc9Contents(overrides = {}) {
  return {
    '.github/workflows/openclaw-update-preflight-proof.yml': [
      'permissions:',
      '  contents: read',
      'node --check shared/agents/openClawUpdatePreflightV1.mjs',
      'node --check scripts/openclaw-update-preflight.mjs',
      'node --test shared/agents/openClawUpdatePreflightV1.test.mjs scripts/openclaw-update-preflight.test.mjs',
      'git diff --check',
    ].join('\n'),
    'scripts/openclaw-update-preflight.mjs': [
      'const MAX_INPUT_BYTES = 256 * 1024;',
      'const result = buildOpenClawUpdatePreflightV1(input);',
      'stderr.write(`OPENCLAW_UPDATE_PREFLIGHT_ERROR=${error}`);',
      "return result.status === OPENCLAW_UPDATE_PREFLIGHT_STATUS.BLOCKED_WITH_RESTORE_PATH ? 2 : 0;",
    ].join('\n'),
    'scripts/openclaw-update-preflight.test.mjs': testSource([
      'CLI reads one bounded JSON observation from stdin and writes no mutation claim',
      'CLI exits 2 for a blocked preflight while still returning the rollback packet',
      'CLI rejects malformed JSON without emitting a packet',
      'CLI entrypoint detection handles Windows paths without depending on file URL spelling',
    ]),
    'shared/agents/openClawUpdatePreflightV1.mjs': [
      "const STATUS = { APPROVAL_REQUIRED: 'APPROVAL_REQUIRED', BLOCKED_WITH_RESTORE_PATH: 'BLOCKED_WITH_RESTORE_PATH' };",
      "const CLASS = { MANUAL_ONLY: 'MANUAL_ONLY' };",
      'const SECRET_PATH_PATTERN = /secret/;',
      "const OPENCLAW_GATEWAY_APPROVED_ENDPOINT = 'http://127.0.0.1:18789';",
      "const OPENCLAW_GATEWAY_STARTUP_SOURCE = 'source';",
      'getOpenClawGatewayStartupCommand();',
      'const safety = { mutationAllowed: false, updateAttempted: false, absolutePathsPublished: false };',
      "const dryRun = [{ action: 'REQUEST_EXACT_OPERATOR_APPROVAL' }];",
      "const rollback = [{ action: 'RESTORE_PREVIOUS_PINNED_OPENCLAW_PACKAGE' }, { action: 'RESTORE_PROTECTED_CONFIG_SOURCE_AND_RUNTIME_IDENTITIES' }];",
    ].join('\n'),
    'shared/agents/openClawUpdatePreflightV1.test.mjs': testSource([
      'builds a deterministic approval-required manifest without publishing absolute paths',
      'blocks unknown and secret-bearing inventory paths while retaining a rollback plan',
      'fails closed on gateway identity drift and unpinned update packets',
      'requires digests for protected identities but not rebuildable generated output',
      'rejects conflicting duplicate path identities with order-independent blocked evidence',
      'fails closed on links, malformed existence evidence, invalid sizes and stale absent digests',
      'reports no update needed when the pinned target version already matches',
    ]),
    ...overrides,
  };
}

function oc9Sources(overrides = {}) {
  const contents = oc9Contents(overrides);
  return OPENCLAW_UPDATE_PREFLIGHT_SUCCESSOR_SPECIALIST_PATHS_V1.map((path) => source(path, contents[path]));
}

function oc9Review({ lineageEvidence = lineage(), overrides = {} } = {}) {
  return analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 1654,
    branch: OC9_BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence,
    analysis: oc9Analysis(),
    sources: oc9Sources(overrides),
  });
}

test('successor specialist owns only the exact #2048 authority-bearing path', () => {
  assert.deepEqual(OPENCLAW_PROVIDER_POOL_SUCCESSOR_SPECIALIST_PATHS_V1, [PATH]);
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 2048,
    branch: BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence: lineage(),
    analysis: analysis(),
    sources: [],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, [PATH]);
  assert.equal(result.findings[0].code, 'battle-bridge-hardlink-exact-source-proof-invalid');
});

test('successor specialist refuses a different PR, branch, finding estate, or lineage', () => {
  for (const input of [
    { prNumber: 2049 },
    { branch: 'fix/other' },
    { analysis: { findings: [] } },
  ]) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
      repository: REPOSITORY,
      prNumber: 2048,
      branch: BRANCH,
      sourceHead: HEAD,
      baseSha: BASE,
      lineageEvidence: lineage(),
      analysis: analysis(),
      sources: [],
      ...input,
    });
    assert.equal(result.eligible, false);
    assert.equal(result.clean, false);
  }

  const stale = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 2048,
    branch: BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence: lineage({ liveMainAfterSha: '3333333333333333333333333333333333333333' }),
    analysis: analysis(),
    sources: [],
  });
  assert.equal(stale.eligible, true);
  assert.equal(stale.clean, false);
  assert.equal(stale.findings[0].code, 'battle-bridge-hardlink-reconciliation-lineage-invalid');
});

test('OC9 successor specialist reviews only the exact five-file #1654 estate and can return clean', () => {
  assert.deepEqual(OPENCLAW_UPDATE_PREFLIGHT_SUCCESSOR_SPECIALIST_PATHS_V1, [
    '.github/workflows/openclaw-update-preflight-proof.yml',
    'scripts/openclaw-update-preflight.mjs',
    'scripts/openclaw-update-preflight.test.mjs',
    'shared/agents/openClawUpdatePreflightV1.mjs',
    'shared/agents/openClawUpdatePreflightV1.test.mjs',
  ]);
  const result = oc9Review();
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true);
  assert.equal(result.finalVerdict, 'OPENCLAW_UPDATE_PREFLIGHT_SPECIALIST_CLEAN');
  assert.deepEqual(result.reviewedPaths, OPENCLAW_UPDATE_PREFLIGHT_SUCCESSOR_SPECIALIST_PATHS_V1);
  assert.equal(result.findings.length, 0);
  assert.equal(result.proofRefs.length, 5);
});

test('OC9 successor specialist accepts valid multi-commit ahead-only lineage', () => {
  const result = oc9Review({
    lineageEvidence: lineage({
      parents: ['3333333333333333333333333333333333333333'],
      comparison: { ...lineage().comparison, aheadBy: 3 },
    }),
  });
  assert.equal(result.clean, true);
});

test('OC9 successor specialist rejects any workflow write permission', () => {
  const baseWorkflow = oc9Contents()['.github/workflows/openclaw-update-preflight-proof.yml'];
  for (const widened of [
    `${baseWorkflow}\npermissions: write-all`,
    `${baseWorkflow}\njobs:\n  proof:\n    permissions:\n      id-token: write`,
    `${baseWorkflow}\njobs:\n  proof:\n    permissions: { contents: read, issues: write }`,
  ]) {
    const result = oc9Review({ overrides: { '.github/workflows/openclaw-update-preflight-proof.yml': widened } });
    assert.equal(result.clean, false);
    assert.ok(result.findings.some((item) => item.code === 'oc9-workflow-write-permission-forbidden'));
  }
});

test('OC9 successor specialist rejects dynamic child-process imports and process execution APIs', () => {
  const baseCli = oc9Contents()['scripts/openclaw-update-preflight.mjs'];
  for (const widened of [
    `${baseCli}\nconst child = await import('node:child_process');\nchild.execFileSync('powershell.exe', []);`,
    `${baseCli}\nconst child = require('child_process');\nchild.spawnSync('powershell.exe', []);`,
  ]) {
    const result = oc9Review({ overrides: { 'scripts/openclaw-update-preflight.mjs': widened } });
    assert.equal(result.clean, false);
    assert.ok(result.findings.some((item) => item.code === 'oc9-cli-process-filesystem-network-authority-forbidden'));
  }
});

test('OC9 successor specialist rejects markers moved into comments or inert strings', () => {
  const baseCli = oc9Contents()['scripts/openclaw-update-preflight.mjs'];
  const inertCli = baseCli.replace(
    'const result = buildOpenClawUpdatePreflightV1(input);',
    "const marker = 'buildOpenClawUpdatePreflightV1(input)';",
  );
  const cliResult = oc9Review({ overrides: { 'scripts/openclaw-update-preflight.mjs': inertCli } });
  assert.equal(cliResult.clean, false);
  assert.ok(cliResult.findings.some((item) => item.code === 'oc9-cli-canonical-model-call-missing'));

  const inertTests = [
    'CLI reads one bounded JSON observation from stdin and writes no mutation claim',
    'CLI exits 2 for a blocked preflight while still returning the rollback packet',
    'CLI rejects malformed JSON without emitting a packet',
    'CLI entrypoint detection handles Windows paths without depending on file URL spelling',
  ].map((title) => `'${title}';`).join('\n');
  const testResult = oc9Review({ overrides: { 'scripts/openclaw-update-preflight.test.mjs': inertTests } });
  assert.equal(testResult.clean, false);
  assert.ok(testResult.findings.some((item) => item.code === 'oc9-cli-test-mutation-denial-missing'));

  const model = oc9Contents()['shared/agents/openClawUpdatePreflightV1.mjs'];
  const commentedModel = model.replace(
    'const safety = { mutationAllowed: false, updateAttempted: false, absolutePathsPublished: false };',
    'const safety = { mutationAllowed: true, updateAttempted: false, absolutePathsPublished: false };\n// mutationAllowed: false',
  );
  const modelResult = oc9Review({ overrides: { 'shared/agents/openClawUpdatePreflightV1.mjs': commentedModel } });
  assert.equal(modelResult.clean, false);
  assert.ok(modelResult.findings.some((item) => item.code === 'oc9-model-mutation-denial-missing'));
});

test('OC9 successor specialist fails closed on stale lineage, widened source estate, or hidden authority', () => {
  const stale = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 1654,
    branch: OC9_BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence: lineage({ comparison: { ...lineage().comparison, behindBy: 1 } }),
    analysis: oc9Analysis(),
    sources: oc9Sources(),
  });
  assert.equal(stale.eligible, true);
  assert.equal(stale.clean, false);
  assert.equal(stale.findings[0].code, 'oc9-update-preflight-reconciliation-lineage-invalid');

  const widened = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 1654,
    branch: OC9_BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence: lineage(),
    analysis: oc9Analysis(),
    sources: [...oc9Sources(), source('extra.txt', 'extra')],
  });
  assert.equal(widened.clean, false);
  assert.ok(widened.findings.some((item) => item.code === 'oc9-update-preflight-source-evidence-estate-mismatch'));

  const hiddenAuthority = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 1654,
    branch: OC9_BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence: lineage(),
    analysis: oc9Analysis(),
    sources: oc9Sources({
      'shared/agents/openClawUpdatePreflightV1.mjs': `${oc9Contents()['shared/agents/openClawUpdatePreflightV1.mjs']}\nspawn('powershell.exe')`,
    }),
  });
  assert.equal(hiddenAuthority.clean, false);
  assert.ok(hiddenAuthority.findings.some((item) => item.code === 'oc9-model-dynamic-execution-forbidden'));
});
{
const HEAD = 'a'.repeat(40);
const BASE = 'b'.repeat(40);
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const CANONICAL_OC2_BRANCH = 'agent/openclaw-oc2-deterministic-test-build-v1';

function sha1Blob(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

function source(path, content) {
  return {
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository: REPOSITORY,
    path,
    ref: HEAD,
    exists: true,
    size: Buffer.byteLength(content),
    blobSha: sha1Blob(content),
    content,
  };
}

function analysis() {
  return {
    findings: OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1.map((path) => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
  };
}

function lineage() {
  return {
    schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
    repository: REPOSITORY,
    sourceHead: HEAD,
    sourceCommitSha: HEAD,
    baseSha: BASE,
    liveMainBeforeSha: BASE,
    liveMainAfterSha: BASE,
    parents: [BASE],
    comparison: { status: 'ahead', aheadBy: 1, behindBy: 0, baseCommitSha: BASE, mergeBaseCommitSha: BASE },
  };
}

const INDEX = `
${'import'} { OPENCLAW_OC1_GATEWAY_METHOD } from './oc1.mjs';
${'import'} { OPENCLAW_OC2_GATEWAY_METHOD, executeOpenClawOc2GatewayRequest } from './oc2.mjs';
function gatewayContext(method) { return { executingInsideOpenClawGateway: true, pluginId: 'stephanos-builder-provider', method, providerInstance: \`openclaw-gateway:\${process.pid}\` }; }
export default { register(api) {
  api.registerGatewayMethod(OPENCLAW_OC1_GATEWAY_METHOD, async () => ({}), { scope: 'operator.write' });
  api.registerGatewayMethod(OPENCLAW_OC2_GATEWAY_METHOD, async (params) => executeOpenClawOc2GatewayRequest(params, { gatewayRuntimeContext: gatewayContext(OPENCLAW_OC2_GATEWAY_METHOD) }), { scope: 'operator.write' });
  api.registerCommand({ description: 'Qualification is reserved for canonical Mission Worker claims executed by the OpenClaw Gateway plugin.' });
} };
`;

const EXECUTOR = `
export const OPENCLAW_OC2_TASK_CLASS = 'OC2_DETERMINISTIC_TEST_BUILD';
export const OPENCLAW_OC2_OPERATION = 'oc2-provider-regression-v1';
export const OPENCLAW_OC2_PROVIDER = 'openclaw-standalone';
export const OPENCLAW_OC2_PROVIDER_VERSION = '1.0.0';
export const OPENCLAW_OC2_ISSUE = 1725;
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const BRANCH = 'main';
const MAX_OUTPUT_BYTES = 1024 * 1024;
const OPENCLAW_OC2_FIXED_PLAN = [{ testId: 'OC2_PROVIDER_SOURCE_PARSE_V1' }, { testId: 'OC2_PROVIDER_REGRESSION_V1' }];
const BATTLE_BRIDGE_WINDOWS_HOST = { git: 'git.exe', node: 'node.exe' };
function runFixed(spawnSyncFn, executable, args, repoRoot, env, timeout = 120_000) {
  return spawnSyncFn(executable, args, { cwd: repoRoot, env, shell: false, windowsHide: true, timeout });
}
function runGit(spawnSyncFn, repoRoot, args, env) { return runFixed(spawnSyncFn, BATTLE_BRIDGE_WINDOWS_HOST.git, args, repoRoot, env, 15_000); }
async function validate(grant, claim, action, persisted) {
  if (grant?.schemaVersion !== 'stephanos.mission-worker-action-grant.v1'
    || grant?.boundedActionCount !== 1
    || grant?.mergeAuthority !== false
    || grant?.leaseSeizureAllowed !== false
    || grant?.adapter.toLowerCase() !== 'openclaw-readonly'
    || grant?.operation.toLowerCase() !== OPENCLAW_OC2_OPERATION
    || grant?.repository !== REPOSITORY
    || !FULL_SHA.test(text(grant?.sourceRevision).toLowerCase())) return false;
  if (claim?.item?.schemaVersion !== 'stephanos.mission-worker-queue-item.v1') return false;
  if (action?.schemaVersion !== 'stephanos.mission-worker-action.v1') return false;
  if (claim.item.payload !== action) return false;
  if (JSON.stringify(persisted) !== JSON.stringify(claim.item)) return false;
  return true;
}
async function execute(platform, task, spawnSyncFn, repoRoot, env) {
  if (platform !== 'win32') return false;
  const sourceHead = 'a';
  if (sourceHead !== task.requestedSourceHead) return false;
  const results = [];
  for (const plan of OPENCLAW_OC2_FIXED_PLAN) {
    results.push(runFixed(spawnSyncFn, BATTLE_BRIDGE_WINDOWS_HOST.node, [...plan.args], repoRoot, env));
  }
  const finalHead = sourceHead;
  const statusBefore = '';
  const statusAfter = '';
  if (finalHead !== sourceHead) return false;
  if (statusAfter !== statusBefore) return false;
  return { qualificationEligible: true, providerInstance, exactInputIdentity, exactOutputIdentity, createExecutionReceipt, toSharedWorkspaceExecutionReceipt, createSharedWorkspaceMessageRecord, writeAtomicJson, sourceMutationPerformed: false, arbitraryShellAllowed: false, arbitraryCommandAllowed: false, mergeAllowed: false, deploymentAllowed: false, selfQualificationAllowed: false, workerType: 'openclaw', channel: 'openclaw-provider-qualification' };
}
function classifyDirt() {}
`;

const GATEWAY = `
export const OPENCLAW_OC2_GATEWAY_METHOD = 'stephanos-builder-provider.oc2Qualification';
export const OPENCLAW_OC2_GATEWAY_REQUEST_SCHEMA = 'stephanos.openclaw-oc2-gateway-request.v1';
export const OPENCLAW_OC2_GATEWAY_RESULT_SCHEMA = 'stephanos.openclaw-oc2-gateway-result.v1';
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const REQUEST_KEYS = new Set(['schemaVersion', 'actionGrant']);
function gatewayInstance(context) { const providerInstance = context.providerInstance; return context?.executingInsideOpenClawGateway === true && context?.pluginId === 'stephanos-builder-provider' && context?.method === OPENCLAW_OC2_GATEWAY_METHOD && GATEWAY_INSTANCE.test(providerInstance); }
async function execute(request, options, queueRoot, grant, result) {
  if (grant?.boundedActionCount !== 1 || grant?.mergeAuthority !== false || grant?.leaseSeizureAllowed !== false) return false;
  const processingRoot = path.resolve(queueRoot, 'openclaw-readonly', 'processing');
  await executeClaimedOpenClawOc2DeterministicTestBuild();
  return { taskClass: OPENCLAW_OC2_TASK_CLASS, providerVersion: OPENCLAW_OC2_PROVIDER_VERSION, executionSurface: 'openclaw-gateway-plugin', qualificationEligible: result.success === true && result.qualificationEligible === true };
}
`;

const EXECUTOR_TEST = `
test('OC2 admits only the exact canonical claimed action and fixed operation', async () => { const valid = { task: { arbitraryCommandAuthority: false } }; assert.equal(valid.task.arbitraryCommandAuthority, false); });
test('OC2 executes only fixed node test IDs and proves source state unchanged', async () => { const result = { changedFiles: [] }; assert.deepEqual(result.changedFiles, []); assert.ok(nodeCalls.every((call) => call.options.shell === false)); });
test('OC2 fails closed if a fixed test changes repository source state', async () => { const result = { error: 'OPENCLAW_OC2_SOURCE_STATE_CHANGED' }; assert.equal(result.error, 'OPENCLAW_OC2_SOURCE_STATE_CHANGED'); });
`;

const GATEWAY_TEST = `
test('OC2 gateway rejects execution outside the actual OpenClaw Gateway plugin', async () => { const result = { success: false }; assert.equal(result.success, false); });
test('OC2 gateway rejects caller-selected operation or extra request fields', async () => { const extra = { error: 'OPENCLAW_OC2_GATEWAY_REQUEST_SHAPE_INVALID' }; assert.equal(extra.error, 'OPENCLAW_OC2_GATEWAY_REQUEST_SHAPE_INVALID'); });
test('OC2 gateway binds the persisted claimed item and executes the fixed plan', async () => { const result = { executionSurface: 'openclaw-gateway-plugin', result: { changedFiles: [] } }; assert.equal(result.executionSurface, 'openclaw-gateway-plugin'); assert.equal(result.result.changedFiles.length, 0); });
`;

const PLUGIN = JSON.stringify({ id: 'stephanos-builder-provider', description: 'OC2 deterministic test/build', activation: { onStartup: true }, configSchema: { type: 'object', additionalProperties: false, properties: {} } });

function sources(overrides = {}) {
  const contents = {
    [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[0]]: INDEX,
    [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: EXECUTOR,
    [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[2]]: GATEWAY,
    [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[3]]: EXECUTOR_TEST,
    [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[4]]: GATEWAY_TEST,
    [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[5]]: PLUGIN,
    ...overrides,
  };
  return OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1.map((path) => source(path, contents[path]));
}

function input(overrides = {}) {
  return { repository: REPOSITORY, prNumber: 1931, branch: CANONICAL_OC2_BRANCH, sourceHead: HEAD, baseSha: BASE, lineageEvidence: lineage(), analysis: analysis(), sources: sources(), ...overrides };
}

test('OC2 specialist cleanly reviews the exact closed OC2 surfaces', () => {
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input());
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(result.findings.length, 0);
});

test('OC2 specialist is not applicable to another PR, branch, or incomplete escalation', () => {
  assert.equal(analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({ prNumber: 1905 })).eligible, false);
  assert.equal(analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({ branch: 'replayed/oc2' })).eligible, false);
  const incomplete = analysis();
  incomplete.findings.pop();
  assert.equal(analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({ analysis: incomplete })).eligible, false);
});

test('OC2 specialist rejects every direct extra process route', () => {
  for (const injected of ['spawn(userExecutable, userArgs);', 'spawnSync(userExecutable, userArgs);', 'spawnSyncFn(userExecutable, userArgs);']) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
      sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: `${EXECUTOR}\n${injected}` }),
    }));
    assert.equal(result.clean, false);
    assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-unbounded-process-authority-forbidden'));
  }
});

test('OC2 specialist rejects aliased, bound, object, array, and property-stored process invocation', () => {
  for (const injected of [
    'const invoke = spawnSyncFn; invoke(userExecutable, userArgs);',
    'const invoke = spawnSyncFn.bind(null); invoke(userExecutable, userArgs);',
    'const holder = { run: spawnSyncFn }; holder.run(userExecutable, userArgs);',
    'const holder = [spawnSyncFn]; holder[0](userExecutable, userArgs);',
    'const holder = {}; holder.run = spawnSyncFn; holder.run(userExecutable, userArgs);',
  ]) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
      sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: `${EXECUTOR}\n${injected}` }),
    }));
    assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-unbounded-process-authority-forbidden'));
  }
});

test('OC2 specialist rejects authority checks preserved only in comments or decoys', () => {
  const weakened = EXECUTOR.replace('grant?.boundedActionCount !== 1', 'true')
    .concat('\n// grant?.boundedActionCount !== 1\nfunction decoy(){ return grant?.boundedActionCount !== 1; }');
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
    sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: weakened }),
  }));
  assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-bounded-action-gate-missing'));
});

test('OC2 specialist binds rejecting predicates to their own consequent', () => {
  const weakened = EXECUTOR.replace('|| grant?.boundedActionCount !== 1', '|| false')
    .concat('\nfunction decoy(grant) { if (grant?.boundedActionCount !== 1) { audit(grant); } if (true) return false; }');
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
    sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: weakened }),
  }));
  assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-bounded-action-gate-missing'));
});

test('OC2 specialist rejects direct, aliased, and computed additional gateway registrations', () => {
  const direct = INDEX.replace(
    'api.registerCommand',
    "api.registerGatewayMethod('unexpected.method', async () => ({}), { scope: 'operator.write' });\n  api.registerCommand",
  );
  const aliased = INDEX.replace(
    'api.registerCommand',
    "const add = api.registerGatewayMethod.bind(api); add('unexpected.method', async () => ({}), { scope: 'operator.write' });\n  api.registerCommand",
  );
  const computed = INDEX.replace(
    'api.registerCommand',
    "api['registerGatewayMethod']('unexpected.method', async () => ({}), { scope: 'operator.write' });\n  api.registerCommand",
  );
  for (const widened of [direct, aliased, computed]) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
      sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[0]]: widened }),
    }));
    assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-index-gateway-registration-set-not-closed'));
  }
});

test('OC2 specialist rejects filesystem and network authority widening including aliases, computed access, and dynamic imports', () => {
  for (const injected of [
    "writeFileSync('/tmp/outside', 'x');",
    "fetch('https://example.com');",
    "import http from 'node:http';\nhttp.get(url);",
    "import { writeFileSync as save } from 'node:fs';\nsave('/tmp/outside', 'x');",
    "const { get: send } = await import('node:https');\nsend(url);",
    "const moduleName = 'node:https'; const { get: send } = await import(moduleName); send(url);",
    "https['get'](url);",
    "fs['writeFileSync']('/tmp/outside', 'x');",
  ]) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
      sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: `${EXECUTOR}\n${injected}` }),
    }));
    assert.equal(result.clean, false);
  }
});

test('OC2 specialist rejects skipped, commented, early-return, return-expression, and nested advertised regressions', () => {
  const variants = [
    EXECUTOR_TEST.replace("test('OC2 admits only", "test.skip('OC2 admits only"),
    EXECUTOR_TEST.replace('assert.deepEqual(result.changedFiles, []);', '// assert.deepEqual(result.changedFiles, []);'),
    EXECUTOR_TEST.replace('assert.deepEqual(result.changedFiles, []);', 'return; assert.deepEqual(result.changedFiles, []);'),
    EXECUTOR_TEST.replace('assert.deepEqual(result.changedFiles, []);', 'return false; assert.deepEqual(result.changedFiles, []);'),
    EXECUTOR_TEST.replace('assert.deepEqual(result.changedFiles, []);', '(() => { assert.deepEqual(result.changedFiles, []); })();'),
  ];
  for (const weakened of variants) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
      sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[3]]: weakened }),
    }));
    assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-test-active-regression-missing'));
  }
});

test('OC2 specialist rejects executor calls outside the registered OC2 callback and executor aliases', () => {
  const variants = [
    INDEX.replace('api.registerCommand', 'executeOpenClawOc2GatewayRequest({}, {});\n  api.registerCommand'),
    INDEX.replace('api.registerCommand', 'const runOc2 = executeOpenClawOc2GatewayRequest; runOc2({}, {});\n  api.registerCommand'),
    INDEX.replace(
      'api.registerCommand',
      'Reflect.apply(executeOpenClawOc2GatewayRequest, null, [params, { gatewayRuntimeContext: gatewayContext(OPENCLAW_OC2_GATEWAY_METHOD) }]);\n  api.registerCommand',
    ),
  ];
  for (const widened of variants) {
    const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
      sources: sources({ [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[0]]: widened }),
    }));
    assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-index-executor-binding-incomplete'));
  }
});

test('OC2 specialist fails closed on source evidence drift', () => {
  const drifted = sources();
  drifted[0] = { ...drifted[0], blobSha: 'c'.repeat(40) };
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({ sources: drifted }));
  assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-source-evidence-invalid'));
});

test('OC2 successor specialist parses default-parameter functions and permits one direct captured spawn result', () => {
  const defaultParameterExecutor = EXECUTOR
    .replace(
      'async function validate(grant, claim, action, persisted) {',
      'async function validate(grant, claim, action, persisted, options = {}) {',
    )
    .replace(
      'async function execute(platform, task, spawnSyncFn, repoRoot, env) {',
      'async function execute(platform, task, spawnSyncFn, repoRoot, env, options = {}) {',
    )
    .replace(
      'return spawnSyncFn(executable, args, { cwd: repoRoot, env, shell: false, windowsHide: true, timeout });',
      'const result = spawnSyncFn(executable, args, { cwd: repoRoot, env, shell: false, windowsHide: true, timeout }); return result;',
    );
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
    sources: sources({
      [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: defaultParameterExecutor,
    }),
  }));
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
});

test('OC2 successor specialist still rejects actual spawnSyncFn aliasing with default parameters', () => {
  const aliased = EXECUTOR
    .replace(
      'async function validate(grant, claim, action, persisted) {',
      'async function validate(grant, claim, action, persisted, options = {}) {',
    )
    .replace(
      'async function execute(platform, task, spawnSyncFn, repoRoot, env) {',
      'async function execute(platform, task, spawnSyncFn, repoRoot, env, options = {}) {',
    )
    .concat('\nconst invoke = spawnSyncFn; invoke(userExecutable, userArgs);\n');
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input({
    sources: sources({
      [OPENCLAW_OC2_SUCCESSOR_SPECIALIST_PATHS_V1[1]]: aliased,
    }),
  }));
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'openclaw-oc2-unbounded-process-authority-forbidden'));
});
}

const SHARED_CONVERSATION_BRANCH = 'fix/1506-openclaw-shared-conversation-native-20261121';
const SHARED_CONVERSATION_PATH = 'integrations/openclaw/stephanos-builder-provider/index.js';

function sharedConversationAnalysis() {
  return {
    findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path: SHARED_CONVERSATION_PATH }],
  };
}

function sharedConversationIndex(overrides = '') {
  return [
    "const SHARED_CONVERSATION_METHOD = 'stephanos-builder-provider.sharedConversation';",
    "const SHARED_CONVERSATION_SCHEMA = 'stephanos.openclaw-shared-conversation-gateway.v1';",
    "const SHARED_CONVERSATION_KEYS = Object.freeze([",
    "  'schemaVersion', 'requestId', 'messageId', 'threadId', 'turnId',",
    "  'relatedIssue', 'text', 'issuedAtUtc', 'expiresAtUtc',",
    "]);",
    "const SHARED_SECRET = /PRIVATE KEY|ghp_|sk-/i;",
    "function receiveOpenClawSharedConversationTurn(params = {}, context = {}, now = Date.now()) {",
    "  const deny = () => ({ arbitraryShellAllowed: false, sourceMutationAllowed: false, mergeAuthority: false });",
    "  if (Object.keys(params).sort().join(',') !== [...SHARED_CONVERSATION_KEYS].sort().join(',')) return deny();",
    "  if (params.text.length > 1200 || SHARED_SECRET.test(params.text)) return deny();",
    "  const issued = Date.parse(params.issuedAtUtc), expiry = Date.parse(params.expiresAtUtc);",
    "  if (expiry - issued > 30 * 60_000) return deny();",
    "  if (context.executingInsideOpenClawGateway !== true || context.pluginId !== 'stephanos-builder-provider'",
    "      || context.method !== SHARED_CONVERSATION_METHOD || !/^openclaw-gateway:[1-9][0-9]*$/.test(context.providerInstance || '')) return deny();",
    "  return { executionSurface: 'openclaw-gateway-plugin',",
    "    replyText: 'OpenClaw Gateway received the shared conversation turn. Native assistant reasoning is not yet qualified by this handshake.',",
    "    sourceHeadProven: false, modelResponseProven: false,",
    "    arbitraryShellAllowed: false, sourceMutationAllowed: false, mergeAuthority: false };",
    "}",
    "function gatewayContext(method) { return { method }; }",
    "function register(api) {",
    "  api.registerGatewayMethod(OPENCLAW_OC1_GATEWAY_METHOD, async () => ({}), { scope: 'operator.write' });",
    "  api.registerGatewayMethod(OPENCLAW_OC2_GATEWAY_METHOD, async () => ({}), { scope: 'operator.write' });",
    "  api.registerGatewayMethod(SHARED_CONVERSATION_METHOD, async (params) => receiveOpenClawSharedConversationTurn(params, gatewayContext(SHARED_CONVERSATION_METHOD)), { scope: 'operator.read' });",
    "}",
    overrides,
  ].join('\n');
}

function sharedConversationReview(content = sharedConversationIndex(), inputOverrides = {}) {
  return analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1({
    repository: REPOSITORY,
    prNumber: 3563,
    branch: SHARED_CONVERSATION_BRANCH,
    sourceHead: HEAD,
    baseSha: BASE,
    lineageEvidence: lineage(),
    analysis: sharedConversationAnalysis(),
    sources: [source(SHARED_CONVERSATION_PATH, content)],
    ...inputOverrides,
  });
}

test('PR #3563 specialist admits only the exact shared-conversation Gateway path and zero-authority handshake', () => {
  assert.deepEqual(OPENCLAW_SHARED_CONVERSATION_PR3563_SPECIALIST_PATHS_V1, [SHARED_CONVERSATION_PATH]);
  const result = sharedConversationReview();
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(result.finalVerdict, 'OPENCLAW_SHARED_CONVERSATION_PR3563_SPECIALIST_CLEAN');
});

test('PR #3563 specialist refuses wrong identity, escalation estate, lineage, and source evidence', () => {
  for (const overrides of [
    { prNumber: 3564 },
    { branch: 'fix/other' },
    { analysis: { findings: [] } },
    { lineageEvidence: lineage({ liveMainAfterSha: '3'.repeat(40) }) },
    { sources: [] },
  ]) {
    const result = sharedConversationReview(sharedConversationIndex(), overrides);
    if (overrides.prNumber || overrides.branch || overrides.analysis) assert.equal(result.eligible, false);
    else {
      assert.equal(result.eligible, true);
      assert.equal(result.clean, false);
    }
  }
});

test('PR #3563 specialist rejects permission, model-proof, mutation, process, and registration widening', () => {
  const variants = [
    sharedConversationIndex().replace("{ scope: 'operator.read' }", "{ scope: 'operator.write' }"),
    sharedConversationIndex().replace('modelResponseProven: false', 'modelResponseProven: true'),
    sharedConversationIndex().replace('sourceMutationAllowed: false, mergeAuthority: false };', 'sourceMutationAllowed: true, mergeAuthority: false };'),
    sharedConversationIndex('spawn(userExecutable, userArgs);'),
    sharedConversationIndex().replace(
      "  api.registerGatewayMethod(SHARED_CONVERSATION_METHOD, async (params) => receiveOpenClawSharedConversationTurn(params, gatewayContext(SHARED_CONVERSATION_METHOD)), { scope: 'operator.read' });",
      "  api.registerGatewayMethod(SHARED_CONVERSATION_METHOD, async (params) => receiveOpenClawSharedConversationTurn(params, gatewayContext(SHARED_CONVERSATION_METHOD)), { scope: 'operator.read' });\\n  api.registerGatewayMethod('unexpected.method', async () => ({}), { scope: 'operator.read' });",
    ),
  ];
  for (const content of variants) {
    const result = sharedConversationReview(content);
    assert.equal(result.eligible, true);
    assert.equal(result.clean, false);
  }
});

// BEGIN exact PR #3659 reviewed-source profile regressions.
// Complete actual source fixtures are embedded below because the target product
// files are absent from the protected reviewer base during separate bootstrap.
// They are data only: the specialist never imports or executes candidate code.
const AUTO_REPLY_COMPLETE_SOURCE_FIXTURES = Object.freeze({
  "shared/agents/fixtures/openclawAutoReplyCrashWorkerV1.mjs": [
    "import { appendFile, readFile } from 'node:fs/promises';",
    "import { join } from 'node:path';",
    "import { deliverToSingleRecipient } from '../openclawAutoReplyIntegrationV1.mjs';",
    "import { input, adapter, acknowledgement, transport } from './openclawAutoReplyTestFixturesV1.mjs';",
    "",
    "const [root,mode] = process.argv.slice(2);",
    "const effects = join(root,'fixture-effects.jsonl');",
    "const hanging = () => new Promise(() => {});",
    "const {port} = adapter({",
    "  send:async args => {",
    "    await appendFile(effects,JSON.stringify({effectId:args.effectId})+'\\n',{flush:true});",
    "    if (mode === 'crash-after-effect') {",
    "      process.send({type:'point',point:'after-effect'});",
    "      await hanging();",
    "    }",
    "    return transport(args);",
    "  },",
    "  readAcknowledgement:async args => {",
    "    if (mode === 'reconcile-ack') {",
    "      const lines=(await readFile(effects,'utf8')).trim().split('\\n').filter(Boolean).map(JSON.parse);",
    "      if (lines.some(x=>x.effectId===args.effectId)) return acknowledgement(args);",
    "    }",
    "    return {status:'unknown'};",
    "  },",
    "});",
    "if (mode === 'crash-before-effect') {",
    "  let checks=0;",
    "  port.isCurrent=async()=>{",
    "    if (++checks===2) {",
    "      process.send({type:'point',point:'before-effect'});",
    "      await hanging();",
    "    }",
    "    return true;",
    "  };",
    "}",
    "process.on('message',async message=>{",
    "  if (message !== 'start') return;",
    "  try {",
    "    const result=await deliverToSingleRecipient(input(root,{recipientAdapter:port}));",
    "    process.send({type:'done',result},()=>process.exit(0));",
    "  } catch(error) {",
    "    process.send({type:'error',error:error.message},()=>process.exit(1));",
    "  }",
    "});",
    "process.send({type:'ready'});",
    "",
  ].join('\n'),
  "shared/agents/fixtures/openclawAutoReplyTestFixturesV1.mjs": [
    "import { buildAutoReplyPayload } from '../openclawAutoReplyIntegrationV1.mjs';",
    "",
    "export const source = Object.freeze({",
    "  goalId:'#1506', key:'agent:fixture:source', id:'native-a', participant:'openclaw',",
    "  requestId:'request-a', runId:'run-a', messageId:'final-a', correlationId:'corr-a',",
    "});",
    "export function destination(overrides = {}) {",
    "  return { type:'external', providerId:'fixture', recipientId:'recipient-a',",
    "    conversationRef:'thread-a', label:'Display label', ...overrides };",
    "}",
    "export function input(workspaceRoot, overrides = {}) {",
    "  return { source:{...source}, destination:destination(), workspaceRoot,",
    "    payload:buildAutoReplyPayload({correlationId:source.correlationId, subject:'Completed', body:'Fixture result'}),",
    "    ...overrides };",
    "}",
    "export function transport(args, status = 'queued') {",
    "  return { authenticated:true, effectId:args.effectId, ...args.identity,",
    "    bindingId:args.binding.bindingId, proofDigest:'2'.repeat(64),",
    "    status, accepted:true, messageId:'provider-message-a' };",
    "}",
    "export function acknowledgement(args) {",
    "  return { authenticated:true, effectId:args.effectId, ...args.identity,",
    "    bindingId:args.binding.bindingId, proofDigest:'3'.repeat(64), status:'acknowledged',",
    "    acknowledgementId:'recipient-ack-a', messageId:'provider-message-a' };",
    "}",
    "export function adapter(options = {}) {",
    "  const state = options.state || { sends:0, delivered:new Set() };",
    "  const port = {",
    "    async qualify({identity}) {",
    "      return { status:'BOUND', authenticated:true, sourceDigest:identity.sourceDigest,",
    "        recipientDigest:identity.recipientDigest, payloadDigest:identity.payloadDigest,",
    "        bindingId:'enrol-a', ownerId:'openclaw', proofDigest:'1'.repeat(64),",
    "        expiresAtMs:Date.now()+60000, ...options.qualification };",
    "    },",
    "    async isCurrent() { return true; },",
    "    async send(args) {",
    "      state.sends++;",
    "      if (options.send) return options.send(args,state);",
    "      state.delivered.add(args.effectId);",
    "      return transport(args);",
    "    },",
    "    async readAcknowledgement(args) {",
    "      if (options.readAcknowledgement) return options.readAcknowledgement(args,state);",
    "      return options.acknowledge && state.delivered.has(args.effectId)",
    "        ? acknowledgement(args) : {status:'unknown'};",
    "    },",
    "  };",
    "  return { port:{...port,...options.port}, state };",
    "}",
    "",
  ].join('\n'),
  "shared/agents/openclawAutoReplyIntegrationV1.mjs": [
    "/**",
    " * Recipient notification adapter for the existing Shared Workspace journal.",
    " *",
    " * This module does not discover/enrol recipients, start a watcher, transfer",
    " * tunnel custody, or implement a ChatGPT/Dot receiver. The incumbent host must",
    " * supply a qualified recipientAdapter. Missing capabilities are UNBOUND.",
    " *",
    " * The adapter is a trusted host boundary, not a model-supplied result object:",
    " * qualify authenticates the exact source event, recipient and payload;",
    " * isCurrent checks the current enrolment/owner authority;",
    " * send enforces the qualified binding at the actual native effect and uses",
    " * effectId as the provider idempotency key where supported;",
    " * readAcknowledgement reads authenticated recipient evidence for that effect.",
    " * A send result, model reply, queued run, or local file is never recipient ACK.",
    " * Transport messageId may identify a provider acceptance/job, while ACK",
    " * messageId identifies the recipient-side message. The qualified adapter must",
    " * verify their mapping to the exact effect/source/recipient/payload/binding;",
    " * identifiers from these different provider namespaces are not compared as",
    " * interchangeable strings. acknowledgementId separately identifies the ACK.",
    " *",
    " * One durable SEND_INTENT admits at most one dispatch. An uncertain intent is",
    " * never re-dispatched here, including after restart. Absence/timeout cannot",
    " * establish non-delivery. The existing owner must reconcile unresolved work.",
    " *",
    " * One canonical envelope is shared by identity derivation and every adapter",
    " * port. Source/destination carry only their validated identity fields; display",
    " * labels and extra origin/route metadata cannot influence the effect. Payload",
    " * and content have closed field sets. Optional requestId/correlationId are",
    " * origin aliases: omitted or empty legacy defaults are allowed, while supplied",
    " * values must equal the source identity. They are then omitted from the wire",
    " * payload because the canonical source already carries them. targetChannel is",
    " * an optional orchestration hint, never a recipient route at this boundary;",
    " * it is omitted so fanout can use one payload with each exact destination.",
    " * The validated semantic payload tuple and existing effect/receipt IDs stay",
    " * unchanged. Unknown effectful fields are rejected before qualification or IO.",
    " * The complete canonical wire payload, including trigger, is at most 8 KiB.",
    " * Every entry prepares immutable execution plans before calling any adapter:",
    " * the host's canonical journal root, bound adapter methods, and all recipient",
    " * envelopes are captured together. Adapter authority remains live through the",
    " * bound isCurrent method; caller mutation cannot select a new journal or route.",
    " */",
    "import { isDeepStrictEqual as same } from 'node:util';",
    "import { engineeringJournal, fingerprint } from './sharedWorkspaceEngineeringContinuationV1.mjs';",
    "import {",
    "  createSharedWorkspaceEventRecord, createSharedWorkspaceReceiptRecord,",
    "  SHARED_WORKSPACE_RECORD_KINDS as K,",
    "} from './sharedAgentWorkspaceStore.mjs';",
    "",
    "export const OPENCLAW_AUTO_REPLY_SCHEMA_VERSION = 'stephanos.openclaw-auto-reply-integration.v1';",
    "const PROTOCOL = 'qualified-recipient-delivery.v1';",
    "export const AUTO_REPLY_CHANNELS = Object.freeze({",
    "  DOT: 'dot', CHATGPT_WEB: 'chatgpt-web', CHATGPT_APP: 'chatgpt-app', INTERNAL_AGENT: 'internal-agent',",
    "});",
    "export const DELIVERY_STATES = Object.freeze({",
    "  PENDING: 'pending', QUEUED: 'queued', SENT: 'sent', REPLIED: 'replied',",
    "  UNKNOWN: 'unknown', UNBOUND: 'unbound', BLOCKED: 'blocked', FAILED: 'failed',",
    "  PARTIAL: 'partial', TIMEOUT: 'timeout',",
    "});",
    "export const REPLY_TRIGGER_TYPES = Object.freeze({",
    "  SESSION_COMPLETION: 'session-completion', TUNNEL_RECOVERY_COMPLETE: 'tunnel-recovery-complete',",
    "  OPERATOR_ATTENTION_ACK: 'operator-attention-ack', BLOCKER_RESOLVED: 'blocker-resolved',",
    "  MANUAL_TRIGGER: 'manual-trigger',",
    "});",
    "export const DEFAULT_REPLY_DESTINATIONS = Object.freeze({",
    "  dot: Object.freeze({ type: 'external', label: 'Dot' }),",
    "  'chatgpt-web': Object.freeze({ type: 'external', label: 'ChatGPT Web' }),",
    "  'chatgpt-app': Object.freeze({ type: 'external', label: 'ChatGPT App' }),",
    "});",
    "const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)",
    "  && [Object.prototype, null].includes(Object.getPrototypeOf(x));",
    "const id = x => typeof x === 'string' && x.length > 0 && x.length <= 512",
    "  && !/[\\u0000-\\u0020\\u007f]/u.test(x);",
    "const participant = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(x);",
    "const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);",
    "const text = (x, fallback = '') => typeof x === 'string' ? x : fallback;",
    "const key = values => 'eng-' + fingerprint(values);",
    "const outcome = (status, reason, extra = {}) => Object.freeze({",
    "  status, reason, acknowledgementWritten: false, recipientAcknowledged: false,",
    "  knownStatus: 'UNKNOWN', canRetry: false, ...extra,",
    "});",
    "function freeze(x) {",
    "  if (x && typeof x === 'object') { for (const v of Object.values(x)) freeze(v); Object.freeze(x); }",
    "  return x;",
    "}",
    "function snapshot(x) { return freeze(structuredClone(x)); }",
    "function sourceTuple(source) {",
    "  if (!object(source) || !id(source.goalId) || !/^#[1-9][0-9]*$/.test(source.goalId)",
    "      || !participant(source.participant)",
    "      || !['key','id','requestId','runId','messageId','correlationId'].every(k => id(source[k]))) {",
    "    throw Error('SOURCE_IDENTITY_REQUIRED');",
    "  }",
    "  return [source.goalId, source.key, source.id, source.participant,",
    "    source.requestId, source.runId, source.messageId, source.correlationId];",
    "}",
    "function recipientTuple(destination) {",
    "  if (!object(destination) || !id(destination.providerId) || !id(destination.recipientId)) {",
    "    throw Error('IMMUTABLE_RECIPIENT_REQUIRED');",
    "  }",
    "  if (destination.type === 'external' && id(destination.conversationRef)) {",
    "    return ['external', destination.providerId, destination.recipientId, destination.conversationRef];",
    "  }",
    "  if (destination.type === 'internal'",
    "      && ['agentId','sessionKey','sessionId'].every(k => id(destination[k]))) {",
    "    return ['internal', destination.providerId, destination.recipientId,",
    "      destination.agentId, destination.sessionKey, destination.sessionId];",
    "  }",
    "  throw Error('EXACT_RECIPIENT_ROUTE_REQUIRED');",
    "}",
    "function payloadTuple(payload) {",
    "  const c = payload?.content;",
    "  const allowedPayload = ['schemaVersion','requestId','correlationId','targetChannel','triggerType','content'];",
    "  const allowedContent = ['kind','subject','body','status','operatorActionRequired','nextOperatorAction'];",
    "  if (!object(payload) || payload.schemaVersion !== OPENCLAW_AUTO_REPLY_SCHEMA_VERSION || !object(c)",
    "      || Object.keys(payload).some(k => !allowedPayload.includes(k))",
    "      || Object.keys(c).some(k => !allowedContent.includes(k))",
    "      || c.kind !== 'openclaw-completion-notification'",
    "      || !['subject','body','status','nextOperatorAction'].every(k => typeof c[k] === 'string')",
    "      || typeof c.operatorActionRequired !== 'boolean' || typeof payload.triggerType !== 'string'",
    "      || Buffer.byteLength(JSON.stringify({ schemaVersion: payload.schemaVersion,",
    "        triggerType: payload.triggerType, content: c }), 'utf8') > 8192) throw Error('INVALID_PAYLOAD');",
    "  for (const field of ['requestId','correlationId','targetChannel']) {",
    "    if (payload[field] !== undefined && payload[field] !== '' && !id(payload[field])) {",
    "      throw Error('INVALID_PAYLOAD_ORIGIN_ALIAS');",
    "    }",
    "  }",
    "  return [payload.triggerType, c.kind, c.subject, c.body, c.status,",
    "    c.operatorActionRequired, c.nextOperatorAction];",
    "}",
    "function canonicalDeliveryEnvelopeV1(input) {",
    "  const rawSource = snapshot(input.source), rawDestination = snapshot(input.destination);",
    "  const rawPayload = snapshot(input.payload);",
    "  const s = sourceTuple(rawSource), r = recipientTuple(rawDestination);",
    "  payloadTuple(rawPayload);",
    "  const source = { goalId: s[0], key: s[1], id: s[2], participant: s[3],",
    "    requestId: s[4], runId: s[5], messageId: s[6], correlationId: s[7] };",
    "  for (const field of ['requestId','correlationId']) {",
    "    const alias = rawPayload[field];",
    "    if (alias !== undefined && alias !== '' && alias !== source[field]) {",
    "      throw Error('PAYLOAD_SOURCE_IDENTITY_MISMATCH');",
    "    }",
    "  }",
    "  const destination = r[0] === 'external'",
    "    ? { type: r[0], providerId: r[1], recipientId: r[2], conversationRef: r[3] }",
    "    : { type: r[0], providerId: r[1], recipientId: r[2], agentId: r[3], sessionKey: r[4], sessionId: r[5] };",
    "  const c = rawPayload.content;",
    "  const payload = { schemaVersion: OPENCLAW_AUTO_REPLY_SCHEMA_VERSION, triggerType: rawPayload.triggerType,",
    "    content: { kind: c.kind, subject: c.subject, body: c.body, status: c.status,",
    "      operatorActionRequired: c.operatorActionRequired, nextOperatorAction: c.nextOperatorAction } };",
    "  return freeze({ source, destination, payload });",
    "}",
    "export function buildAutoReplyPayload(input = {}) {",
    "  return freeze({",
    "    schemaVersion: OPENCLAW_AUTO_REPLY_SCHEMA_VERSION,",
    "    requestId: text(input.requestId), correlationId: text(input.correlationId),",
    "    targetChannel: text(input.targetChannel),",
    "    triggerType: text(input.triggerType, REPLY_TRIGGER_TYPES.SESSION_COMPLETION),",
    "    content: {",
    "      kind: 'openclaw-completion-notification',",
    "      subject: text(input.subject, 'OpenClaw completion'), body: text(input.body),",
    "      status: text(input.status, 'completed'),",
    "      operatorActionRequired: input.operatorActionRequired === true,",
    "      nextOperatorAction: text(input.nextOperatorAction),",
    "    },",
    "  });",
    "}",
    "export function buildFormattedMessage(payload) {",
    "  payloadTuple(payload);",
    "  const c = payload.content;",
    "  return c.subject + '\\n\\n' + c.body",
    "    + (c.operatorActionRequired ? '\\n\\nAction required: ' + c.nextOperatorAction : '');",
    "}",
    "export function verifyCorrelationId(actual, expected) {",
    "  return { valid: id(actual) && id(expected) && actual === expected };",
    "}",
    "export function validateAutoReplyConfig(config = {}) {",
    "  const errors = [];",
    "  if (config.schemaVersion !== OPENCLAW_AUTO_REPLY_SCHEMA_VERSION) errors.push('CONFIG_SCHEMA_REQUIRED');",
    "  if (!object(config.destinations) || !Object.keys(config.destinations).length",
    "      || Object.keys(config.destinations).length > 16) errors.push('BOUNDED_DESTINATIONS_REQUIRED');",
    "  else for (const destination of Object.values(config.destinations)) {",
    "    try { recipientTuple(destination); } catch { errors.push('RECIPIENT_BINDING_REQUIRED'); }",
    "  }",
    "  return { valid: errors.length === 0, errors };",
    "}",
    "export function buildReplyStatePacket(input = {}) {",
    "  // Advisory only. A missing acknowledgement never authorizes retry.",
    "  return Object.freeze({",
    "    schemaVersion: OPENCLAW_AUTO_REPLY_SCHEMA_VERSION, kind: 'reply-state-packet',",
    "    correlationId: text(input.correlationId), lastDeliveryStatus: text(input.lastDeliveryStatus, 'unknown'),",
    "    canRetry: false, requiresAuthoritativeReconciliation: true,",
    "  });",
    "}",
    "function identityForCanonicalEnvelope({ source, destination, payload }) {",
    "  const sourceDigest = fingerprint([PROTOCOL, 'source', sourceTuple(source)]);",
    "  const recipientDigest = fingerprint([PROTOCOL, 'recipient', recipientTuple(destination)]);",
    "  const payloadDigest = fingerprint([PROTOCOL, 'payload', payloadTuple(payload)]);",
    "  // Payload and display labels are intentionally excluded from effect identity.",
    "  // A changed payload for the same event must conflict with its original intent.",
    "  const effectId = key([PROTOCOL, 'effect', sourceDigest, recipientDigest]);",
    "  return Object.freeze({",
    "    effectId, sourceDigest, recipientDigest, payloadDigest,",
    "    eventId: key([PROTOCOL, 'event', sourceDigest]),",
    "    intentId: key([PROTOCOL, effectId, 'SEND_INTENT']),",
    "    transportId: key([PROTOCOL, effectId, 'TRANSPORT']),",
    "    ackId: key([PROTOCOL, effectId, 'RECIPIENT_ACK']),",
    "  });",
    "}",
    "export function deriveAutoReplyIdentityV1(input) {",
    "  return identityForCanonicalEnvelope(canonicalDeliveryEnvelopeV1(input));",
    "}",
    "function adapterPort(adapter) {",
    "  if (!object(adapter) || !['qualify','isCurrent','send','readAcknowledgement']",
    "    .every(k => typeof adapter[k] === 'function')) return null;",
    "  return Object.freeze(Object.fromEntries(['qualify','isCurrent','send','readAcknowledgement']",
    "    .map(k => [k, adapter[k].bind(adapter)])));",
    "}",
    "function deliveryContext(input) {",
    "  const workspaceRoot = input.workspaceRoot, port = adapterPort(input.recipientAdapter);",
    "  if (!port) return Object.freeze({ result: outcome('unbound', 'QUALIFIED_RECIPIENT_ADAPTER_REQUIRED') });",
    "  if (typeof workspaceRoot !== 'string' || !workspaceRoot) {",
    "    return Object.freeze({ result: outcome('unbound', 'CANONICAL_WORKSPACE_ROOT_REQUIRED') });",
    "  }",
    "  return Object.freeze({ workspaceRoot, port });",
    "}",
    "function prepareDeliveryPlan(input, context = deliveryContext(input)) {",
    "  if (context.result) return context;",
    "  try {",
    "    const envelope = canonicalDeliveryEnvelopeV1(input);",
    "    return Object.freeze({ ...context, ...envelope, identity: identityForCanonicalEnvelope(envelope) });",
    "  } catch { return Object.freeze({ result: outcome('blocked', 'INVALID_OR_UNQUALIFIED_DELIVERY') }); }",
    "}",
    "function bound(q, identity, now) {",
    "  return object(q) && q.status === 'BOUND' && q.authenticated === true",
    "    && q.sourceDigest === identity.sourceDigest && q.recipientDigest === identity.recipientDigest",
    "    && q.payloadDigest === identity.payloadDigest",
    "    && participant(q.ownerId) && participant(q.bindingId) && digest(q.proofDigest)",
    "    && Number.isSafeInteger(q.expiresAtMs) && q.expiresAtMs > now;",
    "}",
    "function factsFor(i, q) {",
    "  return { protocol: PROTOCOL, effectId: i.effectId, sourceDigest: i.sourceDigest,",
    "    recipientDigest: i.recipientDigest, payloadDigest: i.payloadDigest,",
    "    bindingId: q.bindingId, ownerId: q.ownerId };",
    "}",
    "function recordFor(source, i, facts, stage, extra = {}) {",
    "  const recordId = stage === 'SEND_INTENT' ? i.intentId",
    "    : stage === 'TRANSPORT' ? i.transportId : i.ackId;",
    "  return {",
    "    ...createSharedWorkspaceReceiptRecord({",
    "      receiptId: recordId, participantId: facts.ownerId,",
    "      timestampUtc: new Date().toISOString(), receivedRecordId: i.eventId,",
    "      correlationId: 'reply-' + fingerprint([source.correlationId]),",
    "      relatedIssue: source.goalId, proofRefs: [i.eventId],",
    "      disposition: stage, summary: 'Recipient delivery ' + stage,",
    "    }),",
    "    facts: { ...facts, ...extra },",
    "  };",
    "}",
    "function sameRecord(actual, expected) {",
    "  return object(actual) && same(actual, { ...expected, timestampUtc: actual.timestampUtc });",
    "}",
    "function matchesProof(proof, i, q) {",
    "  return object(proof) && proof.authenticated === true && proof.effectId === i.effectId",
    "    && proof.sourceDigest === i.sourceDigest && proof.recipientDigest === i.recipientDigest",
    "    && proof.payloadDigest === i.payloadDigest && proof.bindingId === q.bindingId",
    "    && digest(proof.proofDigest);",
    "}",
    "function transportEvidence(result, i, q) {",
    "  if (matchesProof(result, i, q)) {",
    "    if (result.accepted === true && ['accepted','queued','sent'].includes(result.status)",
    "        && id(result.messageId)) {",
    "      return { outcome: result.status, providerMessageId: result.messageId, proofDigest: result.proofDigest };",
    "    }",
    "    if (result.accepted === false && result.status === 'rejected' && result.definitive === true) {",
    "      return { outcome: 'rejected', providerMessageId: null, proofDigest: result.proofDigest };",
    "    }",
    "  }",
    "  return { outcome: 'unknown', providerMessageId: null, proofDigest: null };",
    "}",
    "function validTransport(f) {",
    "  return object(f) && ['accepted','queued','sent','rejected','unknown'].includes(f.outcome)",
    "    && (f.outcome === 'unknown' ? f.providerMessageId === null && f.proofDigest === null",
    "      : digest(f.proofDigest) && (f.outcome === 'rejected' ? f.providerMessageId === null : id(f.providerMessageId)));",
    "}",
    "function ackFields(proof, i, q) {",
    "  if (!matchesProof(proof, i, q) || proof.status !== 'acknowledged'",
    "      || !id(proof.acknowledgementId) || !id(proof.messageId)) return null;",
    "  return { acknowledgementId: proof.acknowledgementId,",
    "    providerMessageId: proof.messageId, proofDigest: proof.proofDigest };",
    "}",
    "function validAck(f) {",
    "  return object(f) && id(f.acknowledgementId) && id(f.providerMessageId) && digest(f.proofDigest);",
    "}",
    "",
    "/**",
    " * All network/native operations belong to recipientAdapter. Legacy",
    " * sessionsSendFn/conversationsTurnFn alone are deliberately insufficient.",
    " */",
    "export async function deliverToSingleRecipient(input = {}) {",
    "  return executeDeliveryPlan(prepareDeliveryPlan(input));",
    "}",
    "async function executeDeliveryPlan(plan) {",
    "  if (plan.result) return plan.result;",
    "  const { workspaceRoot, port, source, destination, payload, identity: i } = plan;",
    "  let q;",
    "  try {",
    "    q = snapshot(await port.qualify(Object.freeze({ source, destination, payload, identity: i })));",
    "    if (!bound(q, i, Date.now())) return outcome('unbound', 'RECIPIENT_BINDING_UNPROVEN');",
    "  } catch { return outcome('blocked', 'INVALID_OR_UNQUALIFIED_DELIVERY'); }",
    "  const facts = factsFor(i, q);",
    "  const journal = engineeringJournal(workspaceRoot);",
    "  const common = { effectId: i.effectId, recipientDigest: i.recipientDigest };",
    "  const current = async () => {",
    "    if (!bound(q, i, Date.now())) return false;",
    "    const live = await port.isCurrent(Object.freeze({ binding: q, identity: i }));",
    "    return live === true && bound(q, i, Date.now());",
    "  };",
    "  const args = Object.freeze({ binding: q, identity: i, effectId: i.effectId,",
    "    idempotencyKey: i.effectId, source, destination, payload });",
    "",
    "  async function readTransport() {",
    "    const transport = await journal.read(i.transportId);",
    "    if (transport) {",
    "      const f = transport.facts;",
    "      if (!validTransport(f) || !sameRecord(transport, recordFor(source, i, facts, 'TRANSPORT', {",
    "        outcome: f.outcome, providerMessageId: f.providerMessageId, proofDigest: f.proofDigest,",
    "      }))) throw Error('TRANSPORT_RECORD_CONFLICT');",
    "    }",
    "    return transport;",
    "  }",
    "  async function requireCompatibleTransport() {",
    "    const transport = await readTransport();",
    "    if (transport?.facts?.outcome === 'rejected') throw Error('CONTRADICTORY_RECIPIENT_PROOF');",
    "  }",
    "  async function reconcile() {",
    "    if (!await current()) return outcome('unknown', 'BINDING_NO_LONGER_CURRENT', common);",
    "    const transport = await readTransport();",
    "    const ack = await journal.read(i.ackId);",
    "    if (ack) {",
    "      const f = ack.facts;",
    "      if (!validAck(f) || !sameRecord(ack, recordFor(source, i, facts, 'RECIPIENT_ACK', {",
    "        acknowledgementId: f.acknowledgementId, providerMessageId: f.providerMessageId,",
    "        proofDigest: f.proofDigest,",
    "      }))) throw Error('RECIPIENT_ACK_CONFLICT');",
    "      if (!await current()) return outcome('unknown', 'BINDING_CHANGED_DURING_READBACK', common);",
    "      await requireCompatibleTransport();",
    "      return outcome('replied', 'DURABLE_RECIPIENT_ACK', { ...common, acknowledgementWritten: true,",
    "        recipientAcknowledged: true, knownStatus: 'ACKNOWLEDGED', deduplicated: true });",
    "    }",
    "    let observed;",
    "    try { observed = await port.readAcknowledgement(args); }",
    "    catch { return outcome('unknown', 'RECIPIENT_READBACK_UNAVAILABLE', common); }",
    "    const proof = ackFields(observed, i, q);",
    "    if (proof) {",
    "      if (!await current()) return outcome('unknown', 'BINDING_CHANGED_DURING_READBACK', common);",
    "      // A rejected dispatch and a later ACK are contradictory evidence.",
    "      await requireCompatibleTransport();",
    "      await journal.put(recordFor(source, i, facts, 'RECIPIENT_ACK', proof));",
    "      await requireCompatibleTransport();",
    "      return outcome('replied', 'DURABLE_RECIPIENT_ACK', { ...common, acknowledgementWritten: true,",
    "        recipientAcknowledged: true, knownStatus: 'ACKNOWLEDGED' });",
    "    }",
    "    if (transport) {",
    "      const f = transport.facts;",
    "      const status = f.outcome === 'queued' || f.outcome === 'accepted' ? 'queued'",
    "        : f.outcome === 'sent' ? 'sent' : f.outcome === 'rejected' ? 'failed' : 'unknown';",
    "      return outcome(status, f.outcome === 'rejected' ? 'DEFINITIVE_TRANSPORT_REJECTION'",
    "        : 'RECIPIENT_ACK_UNPROVEN', common);",
    "    }",
    "    return outcome('unknown', 'DURABLE_INTENT_REQUIRES_RECONCILIATION', common);",
    "  }",
    "",
    "  let intentPresent = false;",
    "  try {",
    "    // No private recipient route, message body or credential is persisted.",
    "    await journal.put({",
    "      ...createSharedWorkspaceEventRecord({",
    "        eventId: i.eventId, participantId: source.participant,",
    "        timestampUtc: new Date().toISOString(), eventKind: 'qualified-recipient-source',",
    "        summary: 'Authenticated source event for recipient notification',",
    "      }),",
    "      relatedIssue: source.goalId, facts: { protocol: PROTOCOL, sourceDigest: i.sourceDigest },",
    "    });",
    "    const intent = recordFor(source, i, facts, 'SEND_INTENT');",
    "    const prior = await journal.read(i.intentId);",
    "    if (prior) {",
    "      intentPresent = true;",
    "      if (!sameRecord(prior, intent)) throw Error('DELIVERY_INTENT_CONFLICT');",
    "      return await reconcile();",
    "    }",
    "    if (!await current()) return outcome('unbound', 'BINDING_NO_LONGER_CURRENT', common);",
    "    // Atomic publication is the cross-process winner election, before effect.",
    "    const won = await journal.put(intent);",
    "    intentPresent = true;",
    "    if (!won) return await reconcile();",
    "    if (!await current()) return outcome('unknown', 'INTENT_RETAINED_BINDING_CHANGED', common);",
    "    let sent;",
    "    try { sent = await port.send(args); } catch { sent = null; }",
    "    const transport = transportEvidence(sent, i, q);",
    "    await journal.put(recordFor(source, i, facts, 'TRANSPORT', transport));",
    "    return await reconcile();",
    "  } catch {",
    "    return outcome(intentPresent ? 'unknown' : 'blocked',",
    "      intentPresent ? 'DURABLE_DELIVERY_RECONCILIATION_REQUIRED' : 'CANONICAL_JOURNAL_UNAVAILABLE', common);",
    "  }",
    "}",
    "",
    "export async function orchestrateMultiRecipientDelivery(input = {}) {",
    "  const destinations = input.config?.destinations;",
    "  if (!object(destinations) || Object.keys(destinations).length === 0",
    "      || Object.keys(destinations).length > 16) {",
    "    return outcome('blocked', 'BOUNDED_DESTINATIONS_REQUIRED', {",
    "      recipientResults: [], allAcknowledged: false, partialAck: false, acknowledgedCount: 0, unknownCount: 0,",
    "    });",
    "  }",
    "  let payload;",
    "  try { payload = buildAutoReplyPayload(input); } catch {",
    "    return outcome('blocked', 'INVALID_PAYLOAD', { recipientResults: [], allAcknowledged: false });",
    "  }",
    "  const entries = Object.entries(destinations);",
    "  const context = deliveryContext(input), source = input.source;",
    "  // Complete every plan before the first qualify callback can mutate caller",
    "  // input. Invalid recipients retain their own result in the bounded fanout.",
    "  const plans = entries.map(([channel, destination]) => Object.freeze({ channel,",
    "    plan: prepareDeliveryPlan({ source, destination, payload }, context) }));",
    "  const recipientResults = await Promise.all(plans.map(async ({ channel, plan }) => {",
    "    try {",
    "      return { channel, ...await executeDeliveryPlan(plan) };",
    "    } catch { return { channel, ...outcome('blocked', 'RECIPIENT_RESULT_UNAVAILABLE') }; }",
    "  }));",
    "  const acknowledgedCount = recipientResults.filter(r => r.recipientAcknowledged === true",
    "    && r.acknowledgementWritten === true && r.status === 'replied').length;",
    "  const allAcknowledged = acknowledgedCount === entries.length;",
    "  const partialAck = acknowledgedCount > 0 && !allAcknowledged;",
    "  const unknownCount = recipientResults.filter(r => ['unknown','queued','sent'].includes(r.status)).length;",
    "  const blockedCount = recipientResults.filter(r => ['blocked','unbound'].includes(r.status)).length;",
    "  const failedCount = recipientResults.filter(r => r.status === 'failed').length;",
    "  return outcome(allAcknowledged ? 'replied' : partialAck ? 'partial' : unknownCount ? 'unknown'",
    "    : failedCount ? 'failed' : 'blocked',",
    "    allAcknowledged ? 'ALL_RECIPIENTS_ACKNOWLEDGED' : 'RECIPIENTS_REQUIRE_RECONCILIATION', {",
    "      recipientResults, allAcknowledged, partialAck, acknowledgedCount, unknownCount, blockedCount, failedCount,",
    "      recipientAcknowledged: allAcknowledged, acknowledgementWritten: allAcknowledged,",
    "      knownStatus: allAcknowledged ? 'ACKNOWLEDGED' : 'UNKNOWN',",
    "    });",
    "}",
    "export async function orchestrateAutoReplyDelivery(input = {}) {",
    "  if (input.multiRecipient === true) return orchestrateMultiRecipientDelivery(input);",
    "  const destination = input.config?.destinations?.[input.targetChannel];",
    "  if (!destination) return outcome('unbound', 'DESTINATION_NOT_CONFIGURED');",
    "  const context = deliveryContext(input);",
    "  return executeDeliveryPlan(prepareDeliveryPlan({",
    "    source: input.source, destination, payload: buildAutoReplyPayload(input),",
    "  }, context));",
    "}",
    "",
  ].join('\n'),
  "shared/agents/openclawAutoReplyIntegrationV1.test.mjs": [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { mkdtemp, rm, readFile, writeFile, mkdir, symlink, readdir } from 'node:fs/promises';",
    "import { join } from 'node:path';",
    "import { tmpdir } from 'node:os';",
    "import { fork } from 'node:child_process';",
    "import { once } from 'node:events';",
    "import * as delivery from './openclawAutoReplyIntegrationV1.mjs';",
    "import { engineeringJournal } from './sharedWorkspaceEngineeringContinuationV1.mjs';",
    "import { ensureSharedWorkspaceLayout } from './sharedAgentWorkspaceStore.mjs';",
    "import { input, destination, adapter, acknowledgement, transport, source } from './fixtures/openclawAutoReplyTestFixturesV1.mjs';",
    "",
    "test('qualified adapter may map transport and recipient IDs from distinct namespaces',async t=>{",
    "  const {request,state}=await run(t,{",
    "    send:async args=>({...transport(args),messageId:'provider-job-a'}),",
    "    readAcknowledgement:async args=>({...acknowledgement(args),messageId:'recipient-message-a'}),",
    "  });",
    "  const result=await call(request);",
    "  assert.equal(result.status,'replied');assert.equal(result.recipientAcknowledged,true);assert.equal(state.sends,1);",
    "});",
    "",
    "",
    "test('rejection published during recipient readback cannot become a fresh ACK',{timeout:10000},async t=>{",
    "  let enteredSend,releaseSend,enteredRead,releaseRead;",
    "  const sending=new Promise(r=>enteredSend=r),sendGate=new Promise(r=>releaseSend=r);",
    "  const reading=new Promise(r=>enteredRead=r),readGate=new Promise(r=>releaseRead=r);",
    "  let reads=0;",
    "  const {request,state,workspaceRoot}=await run(t,{",
    "    send:async args=>{",
    "      enteredSend();await sendGate;",
    "      return {...transport(args),status:'rejected',accepted:false,definitive:true};",
    "    },",
    "    readAcknowledgement:async args=>{",
    "      if(++reads===1){enteredRead();await readGate;return acknowledgement(args);}",
    "      return {status:'unknown'};",
    "    },",
    "  });",
    "  const winner=call(request);await sending;",
    "  const duplicate=call(request);await reading;",
    "  releaseSend();assert.equal((await winner).status,'failed');",
    "  releaseRead();assert.equal((await duplicate).status,'unknown');",
    "  assert.equal(await engineeringJournal(workspaceRoot).read(identity(request).ackId),null);",
    "  assert.equal(state.sends,1);",
    "});",
    "",
    "",
    "test('cached ACK cannot conceal a later definitive transport rejection',{timeout:10000},async t=>{",
    "  let entered,release;",
    "  const sending=new Promise(r=>entered=r),gate=new Promise(r=>release=r);",
    "  const {request,state,workspaceRoot}=await run(t,{",
    "    send:async args=>{",
    "      entered();",
    "      await gate;",
    "      return {...transport(args),status:'rejected',accepted:false,definitive:true};",
    "    },",
    "    readAcknowledgement:async args=>acknowledgement(args),",
    "  });",
    "  const winner=call(request);",
    "  await sending;",
    "  // The duplicate legitimately observes recipient proof while the send result",
    "  // is still outstanding. A later contradictory result must invalidate success.",
    "  const duplicate=await call(request);",
    "  assert.equal(duplicate.status,'replied');",
    "  release();",
    "  assert.equal((await winner).status,'unknown');",
    "  assert.equal((await call(request)).status,'unknown');",
    "  assert.equal(state.sends,1);",
    "  const journal=engineeringJournal(workspaceRoot),i=identity(request);",
    "  assert(await journal.read(i.ackId));",
    "  assert.equal((await journal.read(i.transportId)).facts.outcome,'rejected');",
    "});",
    "test('binding expiry during awaited isCurrent prevents send admission',async t=>{",
    "  let now=Date.now();",
    "  t.mock.method(Date,'now',()=>now);",
    "  const {request,state,workspaceRoot}=await run(t,{",
    "    port:{isCurrent:async()=>{now+=120000;return true;}},",
    "  });",
    "  assert.equal((await call(request)).status,'unbound');",
    "  assert.equal(state.sends,0);",
    "  assert.equal(await engineeringJournal(workspaceRoot).read(identity(request).intentId),null);",
    "});",
    "",
    "",
    "test('binding revoked during acknowledgement readback cannot publish completion',async t=>{",
    "  let current=true;",
    "  const {request,state,workspaceRoot}=await run(t,{",
    "    port:{isCurrent:async()=>current},",
    "    readAcknowledgement:async args=>{current=false;return acknowledgement(args);},",
    "  });",
    "  const result=await call(request);",
    "  assert.equal(result.status,'unknown');assert.equal(state.sends,1);",
    "  assert.equal(await engineeringJournal(workspaceRoot).read(identity(request).ackId),null);",
    "});",
    "test('recipient ACK persistence error retains uncertainty without a second send',async t=>{",
    "  const {request,state}=await run(t,{",
    "    readAcknowledgement:async args=>{",
    "      await mkdir(join(request.workspaceRoot,'receipts',args.identity.ackId+'.json'));",
    "      return acknowledgement(args);",
    "    },",
    "  });",
    "  assert.equal((await call(request)).status,'unknown');",
    "  assert.equal((await call(request)).status,'unknown');assert.equal(state.sends,1);",
    "});",
    "test('qualified definitive rejection remains failed without retry or false ACK',async t=>{",
    "  const p=await root(t),a=adapter({send:async args=>({...transport(args),status:'rejected',accepted:false,definitive:true})});",
    "  const request={source,workspaceRoot:p,recipientAdapter:a.port,body:'done',config:{destinations:{dot:destination()}}};",
    "  const first=await delivery.orchestrateMultiRecipientDelivery(request);",
    "  assert.equal(first.status,'failed');assert.equal(first.failedCount,1);assert.equal(first.allAcknowledged,false);",
    "  assert.equal((await delivery.orchestrateMultiRecipientDelivery(request)).status,'failed');assert.equal(a.state.sends,1);",
    "});",
    "test('a throwing recipient operation remains represented in fanout',async t=>{",
    "  const p=await root(t),a=adapter({send:async(args,s)=>{",
    "    if(args.destination.recipientId==='recipient-a')throw Error('ambiguous first recipient');",
    "    s.delivered.add(args.effectId);return transport(args);",
    "  },acknowledge:true});",
    "  const result=await delivery.orchestrateMultiRecipientDelivery({source,workspaceRoot:p,recipientAdapter:a.port,",
    "    config:{destinations:{first:destination(),second:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}}});",
    "  assert.equal(result.recipientResults.length,2);assert.equal(result.unknownCount,1);assert.equal(result.acknowledgedCount,1);",
    "  assert.equal(result.partialAck,true);assert.equal(result.allAcknowledged,false);",
    "});",
    "",
    "",
    "async function root(t) {",
    "  const p=await mkdtemp(join(tmpdir(),'recipient-review-'));",
    "  assert.equal((await ensureSharedWorkspaceLayout({root:p})).ok,true);",
    "  t.after(()=>rm(p,{recursive:true,force:true}));",
    "  return p;",
    "}",
    "async function run(t, options={}) {",
    "  const workspaceRoot=await root(t), a=adapter(options);",
    "  const request=input(workspaceRoot,{recipientAdapter:a.port});",
    "  return {workspaceRoot,...a,request};",
    "}",
    "const call=request=>delivery.deliverToSingleRecipient(request);",
    "const identity=request=>delivery.deriveAutoReplyIdentityV1(request);",
    "const countEffects=async p=>{",
    "  try{return (await readFile(join(p,'fixture-effects.jsonl'),'utf8')).trim().split('\\n').filter(Boolean).length;}",
    "  catch(e){if(e.code==='ENOENT')return 0;throw e;}",
    "};",
    "function worker(root,mode) {",
    "  const child=fork(new URL('./fixtures/openclawAutoReplyCrashWorkerV1.mjs',import.meta.url),[root,mode],",
    "    {stdio:['ignore','ignore','pipe','ipc']});",
    "  const queue=[],waiting=[];",
    "  child.on('message',message=>{",
    "    const at=waiting.findIndex(x=>x.type===message.type);",
    "    if(at>=0)waiting.splice(at,1)[0].resolve(message);else queue.push(message);",
    "  });",
    "  let stderr='';",
    "  child.stderr.on('data',b=>{stderr+=b.toString();});",
    "  child.on('error',e=>{for(const w of waiting.splice(0))w.reject(e);});",
    "  child.on('exit',(code,signal)=>{",
    "    if(code!==0 && signal!=='SIGKILL')for(const w of waiting.splice(0))w.reject(Error(stderr||'worker failed'));",
    "  });",
    "  const wait=type=>{",
    "    const at=queue.findIndex(x=>x.type===type);",
    "    if(at>=0)return Promise.resolve(queue.splice(at,1)[0]);",
    "    return new Promise((resolve,reject)=>waiting.push({type,resolve,reject}));",
    "  };",
    "  return {child,wait};",
    "}",
    "",
    "test('legacy callbacks and placeholders are UNBOUND, with no send',async t=>{",
    "  const p=await root(t);let sent=0;",
    "  const result=await call(input(p,{conversationsTurnFn:async()=>{sent++;return {status:'replied'};}}));",
    "  assert.equal(result.status,'unbound');assert.equal(sent,0);",
    "  assert.deepEqual(await readdir(join(p,'receipts')),[]);",
    "});",
    "test('configured root and authenticated current binding are required',async t=>{",
    "  const {request,state}=await run(t,{qualification:{authenticated:false}});",
    "  assert.equal((await call(request)).status,'unbound');assert.equal(state.sends,0);",
    "  assert.equal((await call({...request,workspaceRoot:''})).status,'unbound');",
    "});",
    "test('configuration requires exact provider, recipient and internal target IDs',()=>{",
    "  const config={schemaVersion:delivery.OPENCLAW_AUTO_REPLY_SCHEMA_VERSION,destinations:{dot:destination()}};",
    "  assert.equal(delivery.validateAutoReplyConfig(config).valid,true);",
    "  assert.equal(delivery.validateAutoReplyConfig({ ...config,destinations:{dot:{type:'external',conversationRef:'x'}}}).valid,false);",
    "  assert.equal(delivery.validateAutoReplyConfig({ ...config,destinations:{native:{type:'internal',providerId:'p',recipientId:'r',agentId:'a',sessionKey:'k'}}}).valid,false);",
    "});",
    "test('operator next action comes from content, and payloads are immutable',()=>{",
    "  const p=delivery.buildAutoReplyPayload({operatorActionRequired:true,nextOperatorAction:'Inspect proof',body:'Completed'});",
    "  assert.match(delivery.buildFormattedMessage(p),/Action required: Inspect proof/);",
    "  assert.equal(Object.isFrozen(p.content),true);",
    "});",
    "test('correlation comparison preserves exact case and separators',()=>{",
    "  assert.equal(delivery.verifyCorrelationId('Ab:c','Ab:c').valid,true);",
    "  assert.equal(delivery.verifyCorrelationId('Ab:c','abc').valid,false);",
    "  assert.equal(delivery.buildReplyStatePacket({acknowledgementExists:false}).canRetry,false);",
    "});",
    "test('an authenticated recipient acknowledgement is durably retained',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t,{acknowledge:true});",
    "  const first=await call(request),second=await call(request);",
    "  assert.equal(first.status,'replied');assert.equal(first.acknowledgementWritten,true);",
    "  assert.equal(second.status,'replied');assert.equal(second.deduplicated,true);",
    "  assert.equal(state.sends,1);",
    "  const receipts=await readdir(join(workspaceRoot,'receipts'));",
    "  assert.equal(receipts.length,3);",
    "  const disk=(await Promise.all(receipts.map(f=>readFile(join(workspaceRoot,'receipts',f),'utf8')))).join('');",
    "  assert(!disk.includes(request.destination.conversationRef));assert(!disk.includes(request.source.key));",
    "  assert(!disk.includes(request.payload.content.body));",
    "});",
    "test('concurrent same-effect calls admit at most one send',async t=>{",
    "  let release;const gate=new Promise(r=>release=r);",
    "  const {request,state}=await run(t,{send:async(args,s)=>{await gate;s.delivered.add(args.effectId);return transport(args);}});",
    "  const resultsPromise=Promise.all(Array.from({length:8},()=>call(request)));",
    "  setImmediate(release);",
    "  const results=await resultsPromise;",
    "  assert.equal(state.sends,1);assert(results.every(r=>r.status!=='replied'));",
    "});",
    "test('timeout persists a fence; same-key repeat does not send',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t,{send:async()=>({status:'timeout'})});",
    "  assert.equal((await call(request)).status,'unknown');",
    "  assert.equal((await call(request)).status,'unknown');assert.equal(state.sends,1);",
    "  assert(await engineeringJournal(workspaceRoot).read(identity(request).intentId));",
    "});",
    "test('send exception is uncertain and never authorizes retry',async t=>{",
    "  const {request,state}=await run(t,{send:async()=>{throw Error('ambiguous effect');}});",
    "  await call(request);const second=await call(request);",
    "  assert.equal(second.status,'unknown');assert.equal(state.sends,1);assert.equal(second.canRetry,false);",
    "});",
    "test('fresh adapter instance reconciles persisted uncertainty without send',async t=>{",
    "  const {request,state}=await run(t,{send:async()=>({status:'timeout'})});",
    "  await call(request);const other=adapter();",
    "  const result=await call({...request,recipientAdapter:other.port});",
    "  assert.equal(result.status,'unknown');assert.equal(other.state.sends,0);assert.equal(state.sends,1);",
    "});",
    "test('late authenticated ACK resolves uncertainty without resending',async t=>{",
    "  const {request,state}=await run(t,{send:async()=>({status:'timeout'})});",
    "  await call(request);const later=adapter({readAcknowledgement:async args=>acknowledgement(args)});",
    "  const result=await call({...request,recipientAdapter:later.port});",
    "  assert.equal(result.status,'replied');assert.equal(later.state.sends,0);assert.equal(state.sends,1);",
    "});",
    "test('lossy concatenation collision pairs are distinct effects',async t=>{",
    "  const {request,state}=await run(t,{acknowledge:true});",
    "  const a={...request,source:{...source,correlationId:'ab'},destination:destination({label:'c'}),",
    "    payload:{...request.payload,correlationId:'ab'}};",
    "  const b={...request,source:{...source,correlationId:'a'},destination:destination({label:'bc'}),",
    "    payload:{...request.payload,correlationId:'a'}};",
    "  assert.notEqual(identity(a).effectId,identity(b).effectId);",
    "  assert.equal((await call(a)).status,'replied');assert.equal((await call(b)).status,'replied');assert.equal(state.sends,2);",
    "});",
    "test('display-label rename does not repeat the effect',async t=>{",
    "  const {request,state}=await run(t,{acknowledge:true});",
    "  await call(request);",
    "  const result=await call({...request,destination:{...request.destination,label:'New display name'}});",
    "  assert.equal(result.status,'replied');assert.equal(state.sends,1);",
    "});",
    "test('recipient and source incarnation changes have distinct identities',async t=>{",
    "  const {request}=await run(t);",
    "  const variants=[",
    "    {...request,source:{...source,id:'native-b'}},",
    "    {...request,source:{...source,messageId:'final-b'}},",
    "    {...request,destination:destination({recipientId:'recipient-b'})},",
    "    {...request,destination:destination({conversationRef:'thread-b'})},",
    "    {...request,source:{...source,correlationId:'Corr-a'},payload:{...request.payload,correlationId:'Corr-a'}},",
    "  ];",
    "  assert.equal(new Set([identity(request).effectId,...variants.map(x=>identity(x).effectId)]).size,6);",
    "});",
    "test('changed payload for same effect is a conflict, not a second send',async t=>{",
    "  const {request,state}=await run(t,{acknowledge:true});",
    "  await call(request);",
    "  const modified={...request,payload:delivery.buildAutoReplyPayload({body:'Different content'})};",
    "  assert.equal(identity(request).effectId,identity(modified).effectId);",
    "  const result=await call(modified);",
    "  assert.equal(result.status,'unknown');assert.equal(result.recipientAcknowledged,false);assert.equal(state.sends,1);",
    "});",
    "for(const [name,response]of [",
    "  ['blocked',{ok:false,status:'blocked'}],['error',{status:'error'}],",
    "  ['malformed',{}],['unqualified reply',{status:'replied',messageId:'m'}],",
    "  ['null',null],",
    "])test(name+' transport result cannot become recipient ACK',async t=>{",
    "  const {request,state}=await run(t,{send:async()=>response});",
    "  const result=await call(request);",
    "  assert.equal(result.status,'unknown');assert.equal(result.recipientAcknowledged,false);",
    "  assert.equal(result.acknowledgementWritten,false);assert.equal(state.sends,1);",
    "});",
    "test('qualified queue/sent acceptance is not recipient acknowledgement',async t=>{",
    "  for(const status of ['queued','accepted','sent']){",
    "    const {request}=await run(t,{send:async args=>transport(args,status)});",
    "    const result=await call(request);assert.equal(result.recipientAcknowledged,false);",
    "    assert.equal(result.status,status==='sent'?'sent':'queued');",
    "  }",
    "});",
    "test('mismatched ACK identity/proof cannot complete delivery',async t=>{",
    "  const variants=[",
    "    p=>({...p,effectId:'eng-'+'0'.repeat(64)}),",
    "    p=>({...p,recipientDigest:'0'.repeat(64)}),",
    "    p=>({...p,sourceDigest:'0'.repeat(64)}),",
    "    p=>({...p,payloadDigest:'0'.repeat(64)}),",
    "    p=>({...p,bindingId:'other-enrol'}),",
    "    p=>({...p,authenticated:false}),",
    "    p=>({...p,status:'queued'}),",
    "  ];",
    "  for(const transform of variants){",
    "    const {request}=await run(t,{readAcknowledgement:async args=>transform(acknowledgement(args))});",
    "    const result=await call(request);assert.notEqual(result.status,'replied');",
    "  }",
    "});",
    "test('expired or revoked binding never admits a send',async t=>{",
    "  const expired=await run(t,{qualification:{expiresAtMs:1}});",
    "  assert.equal((await call(expired.request)).status,'unbound');assert.equal(expired.state.sends,0);",
    "  const revoked=await run(t,{port:{isCurrent:async()=>false}});",
    "  assert.equal((await call(revoked.request)).status,'unbound');assert.equal(revoked.state.sends,0);",
    "});",
    "test('binding revocation after intent leaves a durable no-retry fence',async t=>{",
    "  let checks=0;",
    "  const {request,state}=await run(t,{port:{isCurrent:async()=>++checks===1}});",
    "  assert.equal((await call(request)).status,'unknown');assert.equal(state.sends,0);",
    "  const fresh=adapter();assert.equal((await call({...request,recipientAdapter:fresh.port})).status,'unknown');",
    "  assert.equal(fresh.state.sends,0);",
    "});",
    "test('canonical receipt read error cannot be interpreted as absence',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t);",
    "  await mkdir(join(workspaceRoot,'receipts'),{recursive:true});",
    "  await mkdir(join(workspaceRoot,'receipts',identity(request).intentId+'.json'));",
    "  const result=await call(request);assert.equal(result.status,'blocked');assert.equal(state.sends,0);",
    "});",
    "test('unsafe receipt ancestor blocks effect',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t),outside=await root(t);",
    "  await rm(join(workspaceRoot,'receipts'),{recursive:true});",
    "  await symlink(outside,join(workspaceRoot,'receipts'),'dir');",
    "  const result=await call(request);assert.equal(result.status,'blocked');assert.equal(state.sends,0);",
    "});",
    "test('post-send receipt failure preserves intent and prevents resend',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t,{",
    "    send:async args=>{",
    "      await mkdir(join(args.source.testRoot || workspaceRoot,'receipts',args.identity.transportId+'.json'));",
    "      return transport(args);",
    "    },",
    "  });",
    "  assert.equal((await call(request)).status,'unknown');",
    "  await call(request);assert.equal(state.sends,1);",
    "  assert(await engineeringJournal(workspaceRoot).read(identity(request).intentId));",
    "});",
    "test('partial fanout includes unconfigured/malformed recipients and their exact channels',async t=>{",
    "  const p=await root(t),{port,state}=adapter({",
    "    readAcknowledgement:async args=>args.destination.recipientId==='recipient-a'?acknowledgement(args):{status:'unknown'},",
    "  });",
    "  const result=await delivery.orchestrateMultiRecipientDelivery({",
    "    source,workspaceRoot:p,recipientAdapter:port,body:'done',",
    "    config:{destinations:{dot:destination(),chat:destination({recipientId:'recipient-b',conversationRef:'thread-b'}),missing:null}},",
    "  });",
    "  assert.equal(result.recipientResults.length,3);assert.deepEqual(result.recipientResults.map(x=>x.channel),['dot','chat','missing']);",
    "  assert.equal(result.acknowledgedCount,1);assert.equal(result.unknownCount,1);assert.equal(result.blockedCount,1);",
    "  assert.equal(result.partialAck,true);assert.equal(result.allAcknowledged,false);assert.equal(state.sends,2);",
    "});",
    "test('fanout counts only durable recipient ACK, including repeated completed recipients',async t=>{",
    "  const p=await root(t),a=adapter({acknowledge:true});",
    "  const config={destinations:{a:destination(),b:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}};",
    "  const request={source,workspaceRoot:p,recipientAdapter:a.port,config,body:'done'};",
    "  assert.equal((await delivery.orchestrateMultiRecipientDelivery(request)).allAcknowledged,true);",
    "  assert.equal((await delivery.orchestrateMultiRecipientDelivery(request)).allAcknowledged,true);assert.equal(a.state.sends,2);",
    "});",
    "test('multiple processes compete on one canonical durable intent',{timeout:15000},async t=>{",
    "  const p=await root(t),workers=[worker(p,'concurrent'),worker(p,'concurrent')];",
    "  t.after(()=>workers.forEach(w=>w.child.kill()));",
    "  await Promise.all(workers.map(w=>w.wait('ready')));",
    "  workers.forEach(w=>w.child.send('start'));",
    "  const results=await Promise.all(workers.map(w=>w.wait('done')));",
    "  assert.equal(await countEffects(p),1);",
    "  assert(results.every(r=>!r.result.recipientAcknowledged));",
    "});",
    "test('killed sender after effect retains fence across restart, then ACK reconciles without repeat',{timeout:15000},async t=>{",
    "  const p=await root(t),w=worker(p,'crash-after-effect');t.after(()=>w.child.kill());",
    "  await w.wait('ready');w.child.send('start');assert.equal((await w.wait('point')).point,'after-effect');",
    "  const exited=once(w.child,'exit');w.child.kill('SIGKILL');await exited;",
    "  assert.equal(await countEffects(p),1);",
    "  const restart=worker(p,'reconcile');t.after(()=>restart.child.kill());",
    "  await restart.wait('ready');restart.child.send('start');assert.equal((await restart.wait('done')).result.status,'unknown');",
    "  assert.equal(await countEffects(p),1);",
    "  const ack=worker(p,'reconcile-ack');t.after(()=>ack.child.kill());",
    "  await ack.wait('ready');ack.child.send('start');assert.equal((await ack.wait('done')).result.status,'replied');",
    "  assert.equal(await countEffects(p),1);",
    "});",
    "test('killed worker after intent but before effect is held rather than blindly replayed',{timeout:15000},async t=>{",
    "  const p=await root(t),w=worker(p,'crash-before-effect');t.after(()=>w.child.kill());",
    "  await w.wait('ready');w.child.send('start');assert.equal((await w.wait('point')).point,'before-effect');",
    "  const exited=once(w.child,'exit');w.child.kill('SIGKILL');await exited;",
    "  const restart=worker(p,'reconcile');t.after(()=>restart.child.kill());",
    "  await restart.wait('ready');restart.child.send('start');assert.equal((await restart.wait('done')).result.status,'unknown');",
    "  assert.equal(await countEffects(p),0);",
    "});",
    "",
    "",
    "test('canonical envelope is identical and frozen at every recipient port',async t=>{",
    "  const p=await root(t),seen=[];",
    "  const a=adapter({",
    "    send:async(args,s)=>{seen.push(['send',args]);s.delivered.add(args.effectId);return transport(args);},",
    "    readAcknowledgement:async args=>{seen.push(['read',args]);return acknowledgement(args);},",
    "  });",
    "  const qualify=a.port.qualify;",
    "  a.port.qualify=async args=>{seen.push(['qualify',args]);return qualify(args);};",
    "  const request=input(p,{",
    "    source:{...source,operatorNote:'advisory source metadata'},",
    "    destination:destination({label:'Dot',routingHint:'untrusted route metadata'}),",
    "    payload:delivery.buildAutoReplyPayload({requestId:source.requestId,correlationId:source.correlationId,",
    "      targetChannel:'dot',subject:'Completed',body:'Fixture result'}),",
    "    recipientAdapter:a.port,",
    "  });",
    "  assert.equal((await call(request)).status,'replied');",
    "  const expectedDestination={type:'external',providerId:'fixture',recipientId:'recipient-a',conversationRef:'thread-a'};",
    "  const expectedPayload={schemaVersion:delivery.OPENCLAW_AUTO_REPLY_SCHEMA_VERSION,",
    "    triggerType:'session-completion',content:{...request.payload.content}};",
    "  assert.deepEqual(seen.map(([name])=>name),['qualify','send','read']);",
    "  for(const [,args]of seen){",
    "    assert.deepEqual(args.source,source);assert.deepEqual(args.destination,expectedDestination);",
    "    assert.deepEqual(args.payload,expectedPayload);",
    "    for(const value of [args.source,args.destination,args.payload,args.payload.content])assert(Object.isFrozen(value));",
    "  }",
    "});",
    "",
    "test('canonical optional origin aliases preserve the exact pre-correction effect and receipt identities',async t=>{",
    "  const {request,state}=await run(t,{acknowledge:true});",
    "  const historical={",
    "    effectId:'eng-d7ff2a868204ef4dda777ffb9be33f114f1d3dbc1f57dc00b4268f53480bb71f',",
    "    sourceDigest:'1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd',",
    "    recipientDigest:'bcc66444ae3e82c9ba5894b3078af0a224e7fca57f1cae8bde659747729c5437',",
    "    payloadDigest:'7c8dd31410f1e063e2bbf57e905336fd04237e89942790ebf2aad7df0f9464f9',",
    "    eventId:'eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55',",
    "    intentId:'eng-de2369e5a3c2b5dd11684472590e4df70aeb0d2f9ca5afa1d1e5cdce45a3a503',",
    "    transportId:'eng-d69b7283c1138941e4e23b2683692aa5b923eb609ab90714948c5acef52a85f0',",
    "    ackId:'eng-8d792821e93c0c6fd04c1b3a1cee6266626ff3312e16ebf4ebaacdb57fbbb6bc',",
    "  };",
    "  const {requestId,correlationId,targetChannel,...withoutAliases}=request.payload;",
    "  const variants=[request.payload,withoutAliases,{...request.payload,requestId:source.requestId,",
    "    correlationId:source.correlationId,targetChannel:'advisory-channel'}];",
    "  for(const payload of variants){",
    "    assert.deepEqual(identity({...request,payload}),historical);",
    "    assert.equal((await call({...request,payload})).status,'replied');",
    "  }",
    "  assert.equal(state.sends,1);",
    "});",
    "",
    "test('canonical origin disagreement and malformed aliases are refused before qualification or journal writes',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t);",
    "  let qualifications=0;",
    "  const qualify=request.recipientAdapter.qualify;",
    "  request.recipientAdapter.qualify=async args=>{qualifications++;return qualify(args);};",
    "  const invalid=[",
    "    {requestId:'different-request'},{correlationId:'different-correlation'},",
    "    {requestId:12},{correlationId:null},{targetChannel:{}},{targetChannel:'invalid hint'},",
    "  ];",
    "  for(const change of invalid){",
    "    const altered={...request,payload:{...request.payload,...change}};",
    "    assert.throws(()=>identity(altered));",
    "    assert.equal((await call(altered)).status,'blocked');",
    "  }",
    "  assert.equal(qualifications,0);assert.equal(state.sends,0);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'events')),[]);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),[]);",
    "});",
    "",
    "test('canonical source goal identity requires a primitive string before any adapter or journal operation',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t);",
    "  let qualifications=0;",
    "  request.recipientAdapter.qualify=async()=>{qualifications++;throw Error('must not qualify');};",
    "  for(const goalId of [new String('#1506'),['#1506'],1506,null]){",
    "    const altered={...request,source:{...source,goalId}};",
    "    assert.throws(()=>identity(altered));",
    "    assert.equal((await call(altered)).status,'blocked');",
    "  }",
    "  assert.equal(qualifications,0);assert.equal(state.sends,0);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'events')),[]);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),[]);",
    "});",
    "",
    "test('canonical source goal identity obeys the same 512-character identifier bound',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t);",
    "  let qualifications=0;",
    "  const qualify=request.recipientAdapter.qualify;",
    "  request.recipientAdapter.qualify=async args=>{qualifications++;return qualify(args);};",
    "  const bounded={...request,source:{...source,goalId:'#'+'1'.repeat(511)}};",
    "  assert.equal((await call(bounded)).status,'queued');",
    "  const before={events:await readdir(join(workspaceRoot,'events')),receipts:await readdir(join(workspaceRoot,'receipts'))};",
    "  for(const digits of [512,6000]){",
    "    const altered={...request,source:{...source,goalId:'#'+'1'.repeat(digits)}};",
    "    assert.throws(()=>identity(altered),/SOURCE_IDENTITY_REQUIRED/);",
    "    assert.equal((await call(altered)).status,'blocked');",
    "  }",
    "  assert.equal(qualifications,1);assert.equal(state.sends,1);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'events')),before.events);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),before.receipts);",
    "});",
    "",
    "test('canonical payload closure rejects every unknown top-level or content field before any adapter call',async t=>{",
    "  const {request,state,workspaceRoot}=await run(t);",
    "  let qualifications=0;",
    "  request.recipientAdapter.qualify=async()=>{qualifications++;throw Error('must not qualify');};",
    "  const variants=[",
    "    {...request.payload,attachment:'unqualified extra payload'},",
    "    {...request.payload,routeOverride:{recipient:'different'}},",
    "    {...request.payload,content:{...request.payload.content,attachment:'unqualified extra content'}},",
    "    {...request.payload,content:{...request.payload.content,extra:false}},",
    "  ];",
    "  for(const payload of variants){",
    "    assert.throws(()=>identity({...request,payload}));",
    "    assert.equal((await call({...request,payload})).status,'blocked');",
    "  }",
    "  assert.equal(qualifications,0);assert.equal(state.sends,0);",
    "  assert.deepEqual(await readdir(join(workspaceRoot,'receipts')),[]);",
    "});",
    "",
    "test('canonical cached ACK cannot certify a changed unqualified full payload',async t=>{",
    "  const {request,state}=await run(t,{acknowledge:true});",
    "  assert.equal((await call(request)).status,'replied');",
    "  const variants=[",
    "    {...request.payload,content:{...request.payload.content,adapterInstruction:'changed input'}},",
    "    {...request.payload,correlationId:'another-origin'},",
    "    {...request.payload,requestId:'another-request'},",
    "  ];",
    "  for(const payload of variants){",
    "    const result=await call({...request,payload});",
    "    assert.equal(result.status,'blocked');assert.equal(result.recipientAcknowledged,false);",
    "    assert.equal(result.acknowledgementWritten,false);",
    "  }",
    "  assert.equal(state.sends,1);",
    "});",
    "",
    "test('canonical semantic-field mutations retain effect identity but cannot reuse its payload ACK',async t=>{",
    "  const {request,state}=await run(t,{acknowledge:true});",
    "  const original=identity(request);",
    "  assert.equal((await call(request)).status,'replied');",
    "  const variants=[",
    "    {...request.payload,triggerType:'manual-trigger'},",
    "    ...Object.entries({subject:'Changed subject',body:'Changed body',status:'blocked',",
    "      operatorActionRequired:true,nextOperatorAction:'Inspect proof'})",
    "      .map(([key,value])=>({...request.payload,content:{...request.payload.content,[key]:value}})),",
    "  ];",
    "  for(const payload of variants){",
    "    const changed=identity({...request,payload});",
    "    assert.equal(changed.effectId,original.effectId);",
    "    assert.notEqual(changed.payloadDigest,original.payloadDigest);",
    "    assert.equal((await call({...request,payload})).status,'unknown');",
    "  }",
    "  assert.equal(state.sends,1);",
    "});",
    "",
    "test('canonical fanout routes external and internal recipients independently of the optional channel hint',async t=>{",
    "  const p=await root(t),seen=[];",
    "  const a=adapter({send:async(args,s)=>{seen.push(args);s.delivered.add(args.effectId);return transport(args);},acknowledge:true});",
    "  const result=await delivery.orchestrateMultiRecipientDelivery({",
    "    source,workspaceRoot:p,recipientAdapter:a.port,requestId:source.requestId,",
    "    correlationId:source.correlationId,targetChannel:'dot',subject:'Completed',body:'Fixture result',",
    "    config:{destinations:{",
    "      dot:destination({label:'Dot'}),",
    "      worker:{type:'internal',providerId:'fixture',recipientId:'recipient-b',agentId:'worker-a',",
    "        sessionKey:'agent:fixture:worker',sessionId:'worker-incarnation',label:'Worker',routeHint:'discard'},",
    "    }},",
    "  });",
    "  assert.equal(result.allAcknowledged,true);",
    "  assert.deepEqual(result.recipientResults.map(x=>x.channel),['dot','worker']);",
    "  assert.equal(seen.length,2);assert.notEqual(seen[0].effectId,seen[1].effectId);",
    "  assert.deepEqual(seen[0].payload,seen[1].payload);",
    "  assert.equal(Object.hasOwn(seen[0].payload,'targetChannel'),false);",
    "  const internal=seen.find(x=>x.destination.type==='internal').destination;",
    "  assert.deepEqual(internal,{type:'internal',providerId:'fixture',recipientId:'recipient-b',",
    "    agentId:'worker-a',sessionKey:'agent:fixture:worker',sessionId:'worker-incarnation'});",
    "});",
    "",
    "test('canonical envelope retains the pre-correction persisted UNKNOWN fence across fresh adapters',async t=>{",
    "  const p=await root(t),journal=engineeringJournal(p);",
    "  // Actual synthetic timeout records captured from exact 489290b, before this correction.",
    "  const retained=[{\"schemaVersion\":\"shared-agent-workspace-record.v1\",\"kind\":\"stephanos.shared_workspace.event\",\"eventId\":\"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55\",\"participantId\":\"openclaw\",\"timestampUtc\":\"2026-12-14T14:49:35.529Z\",\"eventKind\":\"qualified-recipient-source\",\"summary\":\"Authenticated source event for recipient notification\",\"relatedIssue\":\"#1506\",\"facts\":{\"protocol\":\"qualified-recipient-delivery.v1\",\"sourceDigest\":\"1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd\"}},{\"schemaVersion\":\"shared-agent-workspace-record.v1\",\"kind\":\"stephanos.shared_workspace.record.receipt\",\"receiptId\":\"eng-d69b7283c1138941e4e23b2683692aa5b923eb609ab90714948c5acef52a85f0\",\"participantId\":\"openclaw\",\"timestampUtc\":\"2026-12-14T14:49:35.544Z\",\"correlationId\":\"reply-ef1b78386dfef91d23fbadd016e6715e5d436afe76ccce85d75dacd42b666f09\",\"relatedIssue\":\"#1506\",\"relatedPr\":\"\",\"proofRefs\":[\"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55\"],\"receivedRecordId\":\"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55\",\"disposition\":\"TRANSPORT\",\"summary\":\"Recipient delivery TRANSPORT\",\"facts\":{\"protocol\":\"qualified-recipient-delivery.v1\",\"effectId\":\"eng-d7ff2a868204ef4dda777ffb9be33f114f1d3dbc1f57dc00b4268f53480bb71f\",\"sourceDigest\":\"1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd\",\"recipientDigest\":\"bcc66444ae3e82c9ba5894b3078af0a224e7fca57f1cae8bde659747729c5437\",\"payloadDigest\":\"7c8dd31410f1e063e2bbf57e905336fd04237e89942790ebf2aad7df0f9464f9\",\"bindingId\":\"enrol-a\",\"ownerId\":\"openclaw\",\"outcome\":\"unknown\",\"providerMessageId\":null,\"proofDigest\":null}},{\"schemaVersion\":\"shared-agent-workspace-record.v1\",\"kind\":\"stephanos.shared_workspace.record.receipt\",\"receiptId\":\"eng-de2369e5a3c2b5dd11684472590e4df70aeb0d2f9ca5afa1d1e5cdce45a3a503\",\"participantId\":\"openclaw\",\"timestampUtc\":\"2026-12-14T14:49:35.540Z\",\"correlationId\":\"reply-ef1b78386dfef91d23fbadd016e6715e5d436afe76ccce85d75dacd42b666f09\",\"relatedIssue\":\"#1506\",\"relatedPr\":\"\",\"proofRefs\":[\"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55\"],\"receivedRecordId\":\"eng-27e6af15d8e072f32bd9490cd4070e58f08caf110814da2928e9814d3fa81a55\",\"disposition\":\"SEND_INTENT\",\"summary\":\"Recipient delivery SEND_INTENT\",\"facts\":{\"protocol\":\"qualified-recipient-delivery.v1\",\"effectId\":\"eng-d7ff2a868204ef4dda777ffb9be33f114f1d3dbc1f57dc00b4268f53480bb71f\",\"sourceDigest\":\"1aabfe4f1b460923fcc2f6567fcf6bfbdbc1aa474c6cb65added74349699f2cd\",\"recipientDigest\":\"bcc66444ae3e82c9ba5894b3078af0a224e7fca57f1cae8bde659747729c5437\",\"payloadDigest\":\"7c8dd31410f1e063e2bbf57e905336fd04237e89942790ebf2aad7df0f9464f9\",\"bindingId\":\"enrol-a\",\"ownerId\":\"openclaw\"}}];",
    "  for(const record of retained)await journal.put(record);",
    "  const a=adapter(),request=input(p,{recipientAdapter:a.port});",
    "  const before=await journal.read(identity(request).intentId);",
    "  assert.equal((await call(request)).status,'unknown');assert.equal(a.state.sends,0);",
    "  const fresh=adapter({readAcknowledgement:async args=>acknowledgement(args)});",
    "  const resolved=await call({...request,payload:{...request.payload,requestId:source.requestId,",
    "    correlationId:source.correlationId,targetChannel:'dot'},recipientAdapter:fresh.port});",
    "  assert.equal(resolved.status,'replied');assert.equal(fresh.state.sends,0);",
    "  assert.deepEqual(await journal.read(identity(request).intentId),before);",
    "});",
    "",
    "test('canonical snapshots cannot be altered by caller changes during qualification',async t=>{",
    "  const p=await root(t);",
    "  const request=input(p,{source:{...source},destination:destination(),payload:{",
    "    ...delivery.buildAutoReplyPayload({correlationId:source.correlationId,subject:'Completed',body:'Fixture result'}),",
    "    content:{kind:'openclaw-completion-notification',subject:'Completed',body:'Fixture result',",
    "      status:'completed',operatorActionRequired:false,nextOperatorAction:''},",
    "  }});",
    "  let observed;",
    "  const a=adapter({send:async args=>{observed=args;return transport(args);}});",
    "  const qualify=a.port.qualify;",
    "  a.port.qualify=async args=>{",
    "    request.source.messageId='changed-message';request.destination.conversationRef='changed-route';",
    "    request.payload.content.body='changed-body';",
    "    return qualify(args);",
    "  };",
    "  await call({...request,recipientAdapter:a.port});",
    "  assert.equal(observed.source.messageId,source.messageId);",
    "  assert.equal(observed.destination.conversationRef,'thread-a');",
    "  assert.equal(observed.payload.content.body,'Fixture result');",
    "});",
    "",
    "test('the complete canonical wire payload has an 8 KiB UTF-8 budget before qualification',async t=>{",
    "  const p=await root(t),seen=[];",
    "  const a=adapter({send:async args=>{seen.push(args);return transport(args);}});",
    "  let qualified=0;",
    "  const qualify=a.port.qualify;",
    "  a.port.qualify=async args=>{qualified++;return qualify(args);};",
    "  const empty=delivery.buildAutoReplyPayload({subject:'',body:'',triggerType:''});",
    "  const wire={schemaVersion:empty.schemaVersion,triggerType:empty.triggerType,content:empty.content};",
    "  const remaining=8192-Buffer.byteLength(JSON.stringify(wire),'utf8');",
    "  const exact=delivery.buildAutoReplyPayload({subject:'',body:'x'.repeat(remaining),triggerType:''});",
    "  const request=input(p,{payload:exact,recipientAdapter:a.port});",
    "  assert.equal((await call(request)).status,'queued');",
    "  assert.equal(Buffer.byteLength(JSON.stringify(seen[0].payload),'utf8'),8192);",
    "  const before={events:await readdir(join(p,'events')),receipts:await readdir(join(p,'receipts'))};",
    "  const overflow=[",
    "    delivery.buildAutoReplyPayload({subject:'',body:'x'.repeat(remaining+1),triggerType:''}),",
    "    delivery.buildAutoReplyPayload({subject:'',body:'x'.repeat(remaining-1)+'é',triggerType:''}),",
    "    delivery.buildAutoReplyPayload({subject:'',body:'',triggerType:'t'.repeat(1024*1024)}),",
    "  ];",
    "  for(const payload of overflow){",
    "    const invalid={...request,payload};",
    "    assert.throws(()=>identity(invalid),/INVALID_PAYLOAD/);",
    "    assert.equal((await call(invalid)).status,'blocked');",
    "  }",
    "  assert.equal(qualified,1);assert.equal(a.state.sends,1);",
    "  assert.deepEqual(await readdir(join(p,'events')),before.events);",
    "  assert.deepEqual(await readdir(join(p,'receipts')),before.receipts);",
    "});",
    "",
    "test('every delivery entry retains the original journal fence when qualification mutates caller root',async t=>{",
    "  const entries=[",
    "    ['direct',call],",
    "    ['single orchestrator',delivery.orchestrateAutoReplyDelivery],",
    "    ['multi orchestrator',delivery.orchestrateMultiRecipientDelivery],",
    "    ['automatic fanout',request=>delivery.orchestrateAutoReplyDelivery({...request,multiRecipient:true})],",
    "  ];",
    "  for(const [name,invoke] of entries)await t.test(name,async t=>{",
    "    const p=await root(t),other=await root(t),a=adapter();",
    "    const request=input(p,{recipientAdapter:a.port,targetChannel:'dot',subject:'Completed',body:'Fixture result',",
    "      config:{destinations:{dot:destination()}}});",
    "    const expected=identity(request),qualify=a.port.qualify;",
    "    let mutate=false;",
    "    a.port.qualify=async args=>{",
    "      if(mutate)request.workspaceRoot=other;",
    "      return qualify(args);",
    "    };",
    "    await invoke(request);",
    "    assert.equal(a.state.sends,1);",
    "    const intent=await engineeringJournal(p).read(expected.intentId);",
    "    assert(intent);",
    "    mutate=true;",
    "    await invoke(request);",
    "    assert.equal(a.state.sends,1,'the same event must not acquire a second journal namespace during qualification');",
    "    assert.deepEqual(await engineeringJournal(p).read(expected.intentId),intent);",
    "    assert.deepEqual(await readdir(join(other,'events')),[]);",
    "    assert.deepEqual(await readdir(join(other,'receipts')),[]);",
    "  });",
    "});",
    "",
    "test('fanout prepares the whole execution context before invoking its first adapter port',async t=>{",
    "  for(const automatic of [false,true])await t.test(automatic?'automatic fanout':'multi orchestrator',async t=>{",
    "    const p=await root(t),other=await root(t),seen=[];",
    "    const a=adapter({send:async(args,s)=>{seen.push(args);s.delivered.add(args.effectId);return transport(args);},acknowledge:true});",
    "    const replacement=adapter();",
    "    const request={source:{...source},workspaceRoot:p,recipientAdapter:a.port,targetChannel:'dot',",
    "      multiRecipient:automatic,subject:'Completed',body:'Fixture result',",
    "      config:{destinations:{dot:destination(),second:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}}};",
    "    const expected=Object.values(request.config.destinations).map(d=>identity({source:request.source,",
    "      destination:d,payload:delivery.buildAutoReplyPayload(request)}));",
    "    const qualify=a.port.qualify;",
    "    let qualified=0;",
    "    a.port.qualify=async args=>{",
    "      if(++qualified===1){",
    "        request.source.messageId='changed-message';",
    "        request.config.destinations.second.conversationRef='changed-route';",
    "        request.config.destinations.third=destination({recipientId:'recipient-c',conversationRef:'thread-c'});",
    "        request.body='changed-body';request.workspaceRoot=other;",
    "        request.recipientAdapter=replacement.port;",
    "        a.port.send=replacement.port.send;",
    "      }",
    "      return qualify(args);",
    "    };",
    "    const result=await(automatic?delivery.orchestrateAutoReplyDelivery(request)",
    "      :delivery.orchestrateMultiRecipientDelivery(request));",
    "    assert.equal(result.allAcknowledged,true);assert.equal(result.recipientResults.length,2);",
    "    assert.equal(a.state.sends,2);assert.equal(replacement.state.sends,0);assert.equal(qualified,2);",
    "    seen.sort((a,b)=>a.destination.recipientId.localeCompare(b.destination.recipientId));",
    "    assert.deepEqual(seen.map(x=>[x.source.messageId,x.destination.conversationRef,x.payload.content.body]),[",
    "      ['final-a','thread-a','Fixture result'],['final-a','thread-b','Fixture result'],",
    "    ]);",
    "    assert.deepEqual(seen.map(x=>x.effectId),expected.map(x=>x.effectId));",
    "    for(const i of expected)assert(await engineeringJournal(p).read(i.intentId));",
    "    assert.deepEqual(await readdir(join(other,'events')),[]);",
    "    assert.deepEqual(await readdir(join(other,'receipts')),[]);",
    "  });",
    "});",
    "",
    "test('a captured fanout port still checks live adapter authority for every recipient',async t=>{",
    "  const p=await root(t);",
    "  const a=adapter({port:{",
    "    current:true,",
    "    async isCurrent(){return this.current;},",
    "  }});",
    "  const qualify=a.port.qualify;",
    "  a.port.qualify=async function(args){this.current=false;return qualify(args);};",
    "  const result=await delivery.orchestrateMultiRecipientDelivery({source,workspaceRoot:p,recipientAdapter:a.port,",
    "    config:{destinations:{dot:destination(),second:destination({recipientId:'recipient-b',conversationRef:'thread-b'})}}});",
    "  assert.equal(result.allAcknowledged,false);assert.equal(a.state.sends,0);",
    "  assert(result.recipientResults.every(x=>x.status==='unbound'&&x.reason==='BINDING_NO_LONGER_CURRENT'));",
    "  assert.deepEqual(await readdir(join(p,'receipts')),[]);",
    "});",
    "",
  ].join('\n'),
  "shared/agents/openclawChatTunnelOwnershipHandoffV1.mjs": [
    "/**",
    " * Retired candidate-only custody facade.",
    " *",
    " * Historical journal phases, a PID-absence callback, an existing marker file,",
    " * and a locally written receipt cannot establish exclusive native ownership.",
    " * Genuine vendor custody/maintenance lives in the incumbent's reviewed native",
    " * route. This source helper neither substitutes for that route nor invokes it.",
    " *",
    " * The two former entry points remain fail-closed so an old caller cannot turn",
    " * historical evidence or a fabricated HANDOFF_SUCCESS object into activation.",
    " * No native process, credential, lock, journal, or request is read or changed.",
    " */",
    "export const OWNERSHIP_HANDOFF_SCHEMA_VERSION = 'stephanos.openclaw-ownership-handoff.v1';",
    "export const HANDOFF_STATUS = Object.freeze({",
    "  BLOCKED_NATIVE_CUSTODY_UNBOUND: 'BLOCKED_NATIVE_CUSTODY_UNBOUND',",
    "});",
    "export async function validateOwnershipHandoff() {",
    "  return Object.freeze({",
    "    schemaVersion: OWNERSHIP_HANDOFF_SCHEMA_VERSION,",
    "    status: HANDOFF_STATUS.BLOCKED_NATIVE_CUSTODY_UNBOUND,",
    "    reason: 'GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED',",
    "    custodyTransferred: false,",
    "    nativeOperationInvoked: false,",
    "    releaseAuthority: false,",
    "  });",
    "}",
    "export async function createContinuityActivation() {",
    "  throw new Error('GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED');",
    "}",
    "",
  ].join('\n'),
  "shared/agents/openclawChatTunnelOwnershipHandoffV1.test.mjs": [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';",
    "import { tmpdir } from 'node:os';",
    "import { join } from 'node:path';",
    "import { validateOwnershipHandoff, createContinuityActivation, HANDOFF_STATUS } from './openclawChatTunnelOwnershipHandoffV1.mjs';",
    "",
    "test('historical source evidence and PID claims cannot create custody',async()=>{",
    "  const result=await validateOwnershipHandoff({",
    "    expectedJournalSha256:'a'.repeat(64),pidCheckFn:async()=>true,",
    "    priorBootShutdownVerified:true,sourceFilesVerified:true,",
    "  });",
    "  assert.equal(result.status,HANDOFF_STATUS.BLOCKED_NATIVE_CUSTODY_UNBOUND);",
    "  assert.equal(result.custodyTransferred,false);assert.equal(result.releaseAuthority,false);",
    "  assert.equal(result.nativeOperationInvoked,false);",
    "});",
    "test('retired facade does not read inputs or invoke injected native callbacks',async()=>{",
    "  const forbidden=new Proxy({},{get(){throw Error('input was read');}});",
    "  assert.equal((await validateOwnershipHandoff(forbidden)).releaseAuthority,false);",
    "});",
    "test('forged success objects cannot become continuity activation',async()=>{",
    "  await assert.rejects(createContinuityActivation({handoffReceipt:{status:'HANDOFF_SUCCESS'}}),",
    "    /GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED/);",
    "});",
    "test('existing private marker and journal remain byte-identical, no receipt is created',async t=>{",
    "  const root=await mkdtemp(join(tmpdir(),'custody-facade-'));t.after(()=>rm(root,{recursive:true,force:true}));",
    "  const lock=join(root,'connect-marker'),journal=join(root,'recovery-journal');",
    "  await writeFile(lock,'existing native custody');await writeFile(journal,'existing immutable journal');",
    "  await validateOwnershipHandoff({lockFilePath:lock,journalPath:journal,handoffReceiptPath:join(root,'new-receipt')});",
    "  assert.equal(await readFile(lock,'utf8'),'existing native custody');",
    "  assert.equal(await readFile(journal,'utf8'),'existing immutable journal');",
    "  assert.deepEqual((await readdir(root)).sort(),['connect-marker','recovery-journal']);",
    "});",
    "",
  ].join('\n'),
});

function autoReplyAnalysis() {
  return {
    schemaVersion: 'stephanos.independent-security-analysis.v1',
    findings: OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1.map((path) => ({
      severity: 'P0', code: 'unsupported-high-risk-surface', path,
    })),
    counts: { P0: 6, P1: 0, P2: 0 },
    verdict: 'findings',
    proofRefs: OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1.map((path) => 'proofs/changed-file/' + path),
    finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
  };
}

function autoReplySources() {
  return OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1.map((path) =>
    source(path, AUTO_REPLY_COMPLETE_SOURCE_FIXTURES[path]));
}

function autoReplyInput(overrides = {}) {
  return {
    repository: REPOSITORY, prNumber: 3659,
    branch: 'issue-1506-autoreply-receipt-fence',
    sourceHead: HEAD, baseSha: BASE, lineageEvidence: lineage(),
    analysis: autoReplyAnalysis(), sources: autoReplySources(), ...overrides,
  };
}

function autoReplyReview(overrides = {}) {
  return analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(autoReplyInput(overrides));
}

const AUTO_REPLY_DELIVERY_PATH = 'shared/agents/openclawAutoReplyIntegrationV1.mjs';
const AUTO_REPLY_DELIVERY_TEST_PATH = 'shared/agents/openclawAutoReplyIntegrationV1.test.mjs';
const AUTO_REPLY_CUSTODY_PATH = 'shared/agents/openclawChatTunnelOwnershipHandoffV1.mjs';

function mutateAutoReplySource(path, mutate, { retainOldBlob = false } = {}) {
  return autoReplySources().map((item) => {
    if (item.path !== path) return item;
    const changed = mutate(item.content);
    assert.notEqual(changed, item.content, 'Hostile fixture must change actual source bytes');
    const evidence = source(path, changed);
    return retainOldBlob ? { ...evidence, blobSha: item.blobSha } : evidence;
  });
}

function assertAutoReplyFinding(result, code, path) {
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.finalVerdict, 'OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_FINDINGS');
  assert(result.findings.some((item) => item.severity === 'P0' && item.code === code
    && (path === undefined || item.path === path)));
}

test('PR #3659 specialist binds all six complete reviewed blobs and preserves source data', () => {
  const input = autoReplyInput();
  const before = structuredClone(input);
  const result = analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input);
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true);
  assert.equal(result.finalVerdict, 'OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_CLEAN');
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.reviewedPaths, Object.keys(AUTO_REPLY_COMPLETE_SOURCE_FIXTURES));
  assert.equal(result.reviewedPaths.length, 6);
  assert.equal(new Set(result.proofRefs).size, 6);
  for (const item of input.sources) {
    const sha256 = createHash('sha256').update(item.content, 'utf8').digest('hex');
    assert(result.proofRefs.some((proof) => proof.endsWith(
      item.path + '@' + HEAD + '#' + item.blobSha + ':' + sha256 + ':' + item.size)));
  }
  assert.deepEqual(input, before);
  assert(Object.isFrozen(result));
  assert(Object.isFrozen(result.reviewedPaths));
  assert(Object.isFrozen(result.findings));
  assert(Object.isFrozen(result.proofRefs));
  assert.deepEqual(autoReplyReview({ sources: [...input.sources].reverse() }), result);
});

test('PR #3659 specialist probe admits source collection without claiming a clean review', () => {
  const result = autoReplyReview({ sources: [] });
  assertAutoReplyFinding(result, 'auto-reply-pr3659-source-estate-mismatch');
  assert.equal(result.reviewedPaths.length, 6);
  assert.equal(result.proofRefs.length, 0);
  for (const path of result.reviewedPaths) {
    assertAutoReplyFinding(result, 'auto-reply-pr3659-reviewed-source-evidence-invalid', path);
  }
});

test('PR #3659 specialist refuses other identities and normalized identity substitutions', async (t) => {
  const cases = [
    ['repository', { repository: 'other/stephan-os' }],
    ['repository whitespace', { repository: REPOSITORY + ' ' }],
    ['PR', { prNumber: 3660 }],
    ['PR string', { prNumber: '3659' }],
    ['branch', { branch: 'issue-1506-autoreply-other' }],
    ['branch whitespace', { branch: ' issue-1506-autoreply-receipt-fence' }],
    ['short head', { sourceHead: HEAD.slice(1) }],
    ['head whitespace', { sourceHead: HEAD + ' ' }],
    ['uppercase head', { sourceHead: 'A'.repeat(40) }],
    ['short base', { baseSha: BASE.slice(1) }],
    ['base whitespace', { baseSha: BASE + ' ' }],
    ['same head and base', { sourceHead: BASE }],
  ];
  for (const [name, overrides] of cases) await t.test(name, () => {
    const result = autoReplyReview(overrides);
    assert.equal(result.eligible, false);
    assert.equal(result.clean, false);
  });
});

test('PR #3659 specialist cannot erase the original seven-path denial or unrelated findings', async (t) => {
  const mutate = (fn) => { const analysis = autoReplyAnalysis(); fn(analysis); return analysis; };
  const cases = [
    ['old seven files', mutate((a) => {
      a.findings.push({ severity: 'P0', code: 'unsupported-high-risk-surface',
        path: 'shared/agents/openclawAutoReplyIntegrationUtilsV1.mjs' });
      a.counts.P0 = 7;
    })],
    ['missing file', mutate((a) => { a.findings.pop(); a.counts.P0 = 5; })],
    ['duplicate replaces path', mutate((a) => { a.findings[1] = { ...a.findings[0] }; })],
    ['different path', mutate((a) => { a.findings[0].path = 'shared/agents/other.mjs'; })],
    ['path whitespace', mutate((a) => { a.findings[0].path += ' '; })],
    ['real P0 finding', mutate((a) => { a.findings[0].code = 'arbitrary-process-authority'; })],
    ['real P1 finding', mutate((a) => { a.findings.push({ severity: 'P1', code: 'defect', path: AUTO_REPLY_DELIVERY_PATH }); a.counts.P1 = 1; })],
    ['real P2 finding', mutate((a) => { a.findings.push({ severity: 'P2', code: 'defect', path: AUTO_REPLY_DELIVERY_PATH }); a.counts.P2 = 1; })],
    ['severity normalization', mutate((a) => { a.findings[0].severity = 'p0'; })],
    ['wrong count', mutate((a) => { a.counts.P0 = 7; })],
    ['string count', mutate((a) => { a.counts.P0 = '6'; })],
    ['missing counts', mutate((a) => { delete a.counts; })],
    ['extra severity count', mutate((a) => { a.counts.P3 = 1; })],
    ['different schema', mutate((a) => { a.schemaVersion = 'untrusted'; })],
    ['clean verdict', mutate((a) => { a.verdict = 'clean'; })],
    ['clean final verdict', mutate((a) => { a.finalVerdict = 'INDEPENDENT_SECURITY_REVIEW_CLEAN'; })],
    ['missing complete diff scope', mutate((a) => { a.proofRefs = []; })],
    ['extra low-risk file', mutate((a) => { a.proofRefs.push('proofs/changed-file/docs/unreviewed.md'); })],
    ['changed canonical dependency', mutate((a) => { a.proofRefs.push('proofs/changed-file/shared/agents/sharedWorkspaceEngineeringContinuationV1.mjs'); })],
    ['duplicated file proof', mutate((a) => { a.proofRefs[1] = a.proofRefs[0]; })],
    ['proof path alias', mutate((a) => { a.proofRefs[0] += ' '; })],
    ['empty analysis', {}],
  ];
  for (const [name, analysis] of cases) await t.test(name, () => {
    const result = autoReplyReview({ analysis });
    assert.equal(result.eligible, false);
    assert.equal(result.clean, false);
    assert.deepEqual(result.proofRefs, []);
  });
});

test('PR #3659 specialist fails closed on stale or inconsistent exact lineage', async (t) => {
  const mutate = (fn) => { const evidence = lineage(); fn(evidence); return evidence; };
  const cases = [
    ['missing', undefined],
    ['schema', mutate((x) => { x.schemaVersion = 'other'; })],
    ['repository', mutate((x) => { x.repository = 'other/stephan-os'; })],
    ['head', mutate((x) => { x.sourceHead = BASE; })],
    ['commit', mutate((x) => { x.sourceCommitSha = BASE; })],
    ['base', mutate((x) => { x.baseSha = HEAD; })],
    ['main before', mutate((x) => { x.liveMainBeforeSha = HEAD; })],
    ['main after', mutate((x) => { x.liveMainAfterSha = HEAD; })],
    ['no parents', mutate((x) => { x.parents = []; })],
    ['malformed parent', mutate((x) => { x.parents = ['short']; })],
    ['comparison status', mutate((x) => { x.comparison.status = 'diverged'; })],
    ['not ahead', mutate((x) => { x.comparison.aheadBy = 0; })],
    ['behind', mutate((x) => { x.comparison.behindBy = 1; })],
    ['comparison base', mutate((x) => { x.comparison.baseCommitSha = HEAD; })],
    ['merge base', mutate((x) => { x.comparison.mergeBaseCommitSha = HEAD; })],
  ];
  for (const [name, lineageEvidence] of cases) await t.test(name, () => {
    assertAutoReplyFinding(autoReplyReview({ lineageEvidence }), 'auto-reply-pr3659-exact-lineage-invalid');
  });
});

test('PR #3659 specialist accepts preservation convergence only with all evidence rebound', () => {
  const head = 'a'.repeat(40), base = 'b'.repeat(40);
  const input = autoReplyInput({
    sourceHead: head, baseSha: base,
    lineageEvidence: lineage({
      sourceHead: head, sourceCommitSha: head, baseSha: base,
      liveMainBeforeSha: base, liveMainAfterSha: base, parents: ['c'.repeat(40)],
      comparison: { status: 'ahead', aheadBy: 3, behindBy: 0,
        baseCommitSha: base, mergeBaseCommitSha: base },
    }),
    sources: autoReplySources().map((item) => ({ ...item, ref: head })),
  });
  assert.equal(analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input).clean, true);
  const stale = { ...input, sources: autoReplySources() };
  assertAutoReplyFinding(analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(stale),
    'auto-reply-pr3659-reviewed-source-evidence-invalid');
});

test('PR #3659 specialist requires exactly one valid authenticated envelope for each path', async (t) => {
  const first = OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1[0];
  const cases = [
    ['schema', (x) => { x.schemaVersion = 'other'; }],
    ['repository', (x) => { x.repository = 'other/stephan-os'; }],
    ['path', (x) => { x.path = first + ' '; }],
    ['ref', (x) => { x.ref = BASE; }],
    ['exists', (x) => { x.exists = false; }],
    ['size mismatch', (x) => { x.size++; }],
    ['size string', (x) => { x.size = String(x.size); }],
    ['blob mismatch', (x) => { x.blobSha = '0'.repeat(40); }],
    ['missing content', (x) => { delete x.content; }],
    ['array content', (x) => { x.content = [x.content]; }],
    ['empty source', (x) => { x.content = ''; x.size = 0; x.blobSha = blobSha(''); }],
    ['oversize', (x) => { x.content = 'x'.repeat(256 * 1024 + 1); x.size = x.content.length; x.blobSha = blobSha(x.content); }],
  ];
  for (const [name, mutate] of cases) await t.test(name, () => {
    const sources = autoReplySources(); mutate(sources[0]);
    assertAutoReplyFinding(autoReplyReview({ sources }), 'auto-reply-pr3659-reviewed-source-evidence-invalid', first);
  });
  for (const [name, sources] of [
    ['missing', autoReplySources().slice(1)],
    ['extra', [...autoReplySources(), source('shared/agents/other.mjs', 'export const extra = true;')]],
    ['duplicate replaces another', [autoReplySources()[0], autoReplySources()[0], ...autoReplySources().slice(2)]],
    ['duplicate extra', [...autoReplySources(), autoReplySources()[0]]],
  ]) await t.test(name, () => {
    assert.equal(autoReplyReview({ sources }).clean, false);
  });
});

test('PR #3659 specialist rejects every changed complete file even with an authentic new Git blob', async (t) => {
  for (const path of OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1) {
    await t.test(path, () => {
      const sources = mutateAutoReplySource(path, (content) => content + '// separately unreviewed byte change\n');
      assert.equal(sources.find((x) => x.path === path).blobSha,
        blobSha(sources.find((x) => x.path === path).content));
      assertAutoReplyFinding(autoReplyReview({ sources }), 'auto-reply-pr3659-reviewed-source-evidence-invalid', path);
    });
  }
});

test('PR #3659 specialist rejects changed content paired with the formerly reviewed Git identity', async (t) => {
  for (const path of OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1) await t.test(path, () => {
    const sources = mutateAutoReplySource(path, (content) => content + '\n', { retainOldBlob: true });
    assertAutoReplyFinding(autoReplyReview({ sources }), 'auto-reply-pr3659-reviewed-source-evidence-invalid', path);
  });
});

test('PR #3659 specialist does not normalize materialized line endings into source proof', () => {
  for (const path of OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1) {
    const sources = mutateAutoReplySource(path, (content) => content.replaceAll('\n', '\r\n'));
    assertAutoReplyFinding(autoReplyReview({ sources }), 'auto-reply-pr3659-reviewed-source-evidence-invalid', path);
  }
});

test('PR #3659 specialist rejects active contract changes and inert-marker decoys', async (t) => {
  const cases = [
    ['raw envelope passed to ports', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('const envelope = canonicalDeliveryEnvelopeV1(input);', 'const envelope = input;')],
    ['unknown effect fields admitted', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('Object.keys(c).some(k => !allowedContent.includes(k))', 'false')],
    ['primitive source identity removed', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace("!id(source.goalId) || ", '')],
    ['full canonical payload limit widened', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace("'utf8') > 8192)", "'utf8') > 8192000)")],
    ['mutable root read restored after qualification', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('return Object.freeze({ workspaceRoot, port });',
        'return Object.freeze({ workspaceRoot, port, mutableInput: input });')
        .replace('const journal = engineeringJournal(workspaceRoot);',
          'const journal = engineeringJournal(plan.mutableInput.workspaceRoot);')],
    ['fanout plans deferred until after earlier adapter callbacks', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('plan: prepareDeliveryPlan({ source, destination, payload }, context)',
        'plan: () => prepareDeliveryPlan({ source, destination, payload }, context)')
        .replace('await executeDeliveryPlan(plan)', 'await executeDeliveryPlan(plan())')],
    ['atomic intent reduced to comment', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('const won = await journal.put(intent);',
        '/* const won = await journal.put(intent); */ const won = true;')],
    ['second effect admitted', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('sent = await port.send(args);', 'sent = await port.send(args); await port.send(args);')],
    ['post-await expiry check bypassed', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('return live === true && bound(q, i, Date.now());', 'return live === true;')],
    ['ACK check reduced to decoy', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('const proof = ackFields(observed, i, q);',
        "const decoy = 'const proof = ackFields(observed, i, q);'; const proof = observed;")],
    ['rejection readback removed', AUTO_REPLY_DELIVERY_PATH,
      (s) => s.replace('await requireCompatibleTransport();', '/* await requireCompatibleTransport(); */')],
    ['custody facade gains success', AUTO_REPLY_CUSTODY_PATH,
      (s) => s.replace('custodyTransferred: false', 'custodyTransferred: true')],
    ['custody activation allowed', AUTO_REPLY_CUSTODY_PATH,
      (s) => s.replace("throw new Error('GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED');",
        'return Object.freeze({ activated: true });')],
    ['advertised test skipped', AUTO_REPLY_DELIVERY_TEST_PATH,
      (s) => s.replace("test('canonical envelope is identical and frozen at every recipient port'", "test.skip('canonical envelope is identical and frozen at every recipient port'")],
    ['test assertion hollowed', AUTO_REPLY_DELIVERY_TEST_PATH,
      (s) => s.replace('assert.equal(state.sends,1)', 'assert.equal(1,1)')],
    ['fixture worker routes outside fixed arguments', OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1[0],
      (s) => s.replace('process.argv.slice(2)', "[process.env.HOME, 'crash-after-effect']")],
    ['fixture gains filesystem mutation', OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1[1],
      (s) => s + "\nexport const remove = async path => (await import('node:fs/promises')).rm(path, { recursive: true, force: true });\n"],
    ['indirect process authority', AUTO_REPLY_DELIVERY_PATH,
      (s) => s + "\nconst child = await import('node:child_process'); const invoke = child['exec']; invoke('unreviewed');\n"],
    ['network authority', AUTO_REPLY_DELIVERY_PATH,
      (s) => s + "\nawait globalThis['fetch']('https://unreviewed.invalid');\n"],
    ['dynamic execution', AUTO_REPLY_DELIVERY_PATH,
      (s) => s + "\n(new Function('return 1'))();\n"],
  ];
  for (const [name, path, mutate] of cases) await t.test(name, () => {
    const sources = mutateAutoReplySource(path, mutate);
    assertAutoReplyFinding(autoReplyReview({ sources }), 'auto-reply-pr3659-reviewed-source-evidence-invalid', path);
  });
});

test('PR #3659 specialist ignores caller-provided pin or review-authority overrides', () => {
  const sources = mutateAutoReplySource(AUTO_REPLY_DELIVERY_PATH, (s) => s + '\nexport const changed = true;\n');
  const overrides = {
    sources, approved: true, reviewMode: 'clean-independent', specialistReviewId: 123,
    reviewedBlobs: Object.fromEntries(sources.map((s) => [s.path, s.blobSha])),
    expectedBlobShaByPath: Object.fromEntries(sources.map((s) => [s.path, s.blobSha])),
    sovereignEnrollment: { qualified: true }, codexRequired: false,
  };
  assertAutoReplyFinding(autoReplyReview(overrides), 'auto-reply-pr3659-reviewed-source-evidence-invalid',
    AUTO_REPLY_DELIVERY_PATH);
});
test('PR #3659 specialist treats candidate source as data and never executes appended code', () => {
  const marker = '__stephanosPr3659UntrustedCandidateExecuted';
  assert.equal(Object.hasOwn(globalThis, marker), false);
  const sources = mutateAutoReplySource(AUTO_REPLY_DELIVERY_PATH,
    (s) => s + '\nglobalThis.__stephanosPr3659UntrustedCandidateExecuted = true;\n');
  assertAutoReplyFinding(autoReplyReview({ sources }),
    'auto-reply-pr3659-reviewed-source-evidence-invalid', AUTO_REPLY_DELIVERY_PATH);
  assert.equal(Object.hasOwn(globalThis, marker), false);
});

// The actual hosted findings are preserved as evidence, never as an approval.
const AUTO_REPLY_OBSERVED_FINDINGS_ARTIFACT = Object.freeze({
  "schemaVersion": "stephanos.independent-review-findings-artifact.v1",
  "kind": "stephanos.independent-review.findings-artifact",
  "artifactName": "stephanos-independent-review-49319636531-attempt-1",
  "artifactFile": "independent-review-result.json",
  "repository": "Cheekyfellastef/stephan-os",
  "prNumber": 3659,
  "branch": "issue-1506-autoreply-receipt-fence",
  "sourceHead": "28675d8c160ef5a6a5193957907118cfb821cb46",
  "baseSha": "e293d730ea1a44d6b797eefe4199fd4fa095eb86",
  "workflowRunId": 49319636531,
  "workflowRunAttempt": 1,
  "createdAtUtc": "2026-12-14T15:17:35.851Z",
  "analysis": {
    "schemaVersion": "stephanos.independent-security-analysis.v1",
    "findings": [
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "shared/agents/fixtures/openclawAutoReplyCrashWorkerV1.mjs"
      },
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "shared/agents/fixtures/openclawAutoReplyTestFixturesV1.mjs"
      },
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "shared/agents/openclawAutoReplyIntegrationV1.mjs"
      },
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "shared/agents/openclawAutoReplyIntegrationV1.test.mjs"
      },
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "shared/agents/openclawChatTunnelOwnershipHandoffV1.mjs"
      },
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "shared/agents/openclawChatTunnelOwnershipHandoffV1.test.mjs"
      }
    ],
    "counts": {
      "P0": 6,
      "P1": 0,
      "P2": 0
    },
    "verdict": "findings",
    "proofRefs": [
      "proofs/changed-file/shared/agents/fixtures/openclawAutoReplyCrashWorkerV1.mjs",
      "proofs/changed-file/shared/agents/fixtures/openclawAutoReplyTestFixturesV1.mjs",
      "proofs/changed-file/shared/agents/openclawAutoReplyIntegrationV1.mjs",
      "proofs/changed-file/shared/agents/openclawAutoReplyIntegrationV1.test.mjs",
      "proofs/changed-file/shared/agents/openclawChatTunnelOwnershipHandoffV1.mjs",
      "proofs/changed-file/shared/agents/openclawChatTunnelOwnershipHandoffV1.test.mjs"
    ],
    "finalVerdict": "INDEPENDENT_SECURITY_REVIEW_FINDINGS"
  },
  "payloadSha256": "bda6c0e4ac9ab9e5df85b3584461963d4cb7801db63cdd9f9ea5e39b38ebff14"
});

function canonicalAutoReplyAnalysis(extraFiles = {}, sourceHead = HEAD) {
  const contents = { ...AUTO_REPLY_COMPLETE_SOURCE_FIXTURES, ...extraFiles };
  const changedFiles = Object.entries(contents).map(([filename, content]) => ({
    filename, status: 'added', sha: blobSha(content),
  }));
  const diff = Object.entries(contents).map(([path, content]) => {
    const lines = content.replace(/\n$/, '').split('\n');
    return ['diff --git a/' + path + ' b/' + path, 'new file mode 100644',
      '--- /dev/null', '+++ b/' + path, '@@ -0,0 +1,' + lines.length + ' @@',
      ...lines.map((line) => '+' + line), ''].join('\n');
  }).join('');
  return analyzeCanonicalIndependentSecurityReview({
    repository: REPOSITORY, sourceHead, changedFiles, diff,
    protectedWorkflowSources: [], requireReviewerFilesInDiff: false,
  });
}

test('PR #3659 actual producer artifact reaches the existing composed wrapper with six complete proofs and two-parent current-main lineage', () => {
  const observed = JSON.parse(JSON.stringify(AUTO_REPLY_OBSERVED_FINDINGS_ARTIFACT));
  assert.equal(observed.sourceHead, '28675d8c160ef5a6a5193957907118cfb821cb46');
  assert.equal(observed.baseSha, 'e293d730ea1a44d6b797eefe4199fd4fa095eb86');
  assert.equal(observed.payloadSha256,
    'bda6c0e4ac9ab9e5df85b3584461963d4cb7801db63cdd9f9ea5e39b38ebff14');
  assert.equal(observed.payloadSha256, independentReviewFindingsArtifactPayloadSha256(observed));
  const oldProductHead = '489290b03e285a82c1339a65fdc61d026ad8d149';
  const analysis = canonicalAutoReplyAnalysis({}, observed.sourceHead);
  const expectedRefs = OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1.map(
    (path) => 'proofs/changed-file/' + path);
  assert.deepEqual(analysis.counts, { P0: 6, P1: 0, P2: 0 });
  assert.deepEqual(analysis.proofRefs, expectedRefs);
  assert.deepEqual(analysis, observed.analysis);
  assert.equal(isApprovalBoundaryBootstrapAnalysis(analysis), false);
  const priorSpecialist = adjudicateQualifiedSpecialistReview({
    repository: observed.repository, prNumber: observed.prNumber, branch: observed.branch,
    sourceHead: observed.sourceHead, baseSha: observed.baseSha,
    analysis, codexRequired: false, reviews: [], comments: [],
  });
  assert.equal(priorSpecialist.required, true);
  assert.equal(priorSpecialist.valid, false);
  // This is the same no-qualified-specialist selection used by the v2 producer.
  const selectedAnalysis = priorSpecialist.required && priorSpecialist.valid
    ? priorSpecialist.analysis : analysis;
  const produced = buildIndependentReviewFindingsArtifact({
    repository: observed.repository, prNumber: observed.prNumber, branch: observed.branch,
    sourceHead: observed.sourceHead, baseSha: observed.baseSha,
    workflowRunId: observed.workflowRunId, workflowRunAttempt: observed.workflowRunAttempt,
    createdAtUtc: observed.createdAtUtc, analysis: selectedAnalysis,
  });
  // Exercise the actual producer format after the wrapper's write/read boundary.
  const artifact = JSON.parse(JSON.stringify(produced));
  assert.deepEqual(artifact, observed);
  assert.equal(artifact.payloadSha256, independentReviewFindingsArtifactPayloadSha256(artifact));
  assert.deepEqual(artifact.analysis.proofRefs, expectedRefs);
  const wrapperInput = {
    repository: artifact.repository, prNumber: artifact.prNumber, branch: artifact.branch,
    sourceHead: artifact.sourceHead, baseSha: artifact.baseSha,
    lineageEvidence: lineage({
      sourceHead: artifact.sourceHead, sourceCommitSha: artifact.sourceHead,
      baseSha: artifact.baseSha, liveMainBeforeSha: artifact.baseSha, liveMainAfterSha: artifact.baseSha,
      parents: [oldProductHead, artifact.baseSha],
      comparison: { status: 'ahead', aheadBy: 3, behindBy: 0,
        baseCommitSha: artifact.baseSha, mergeBaseCommitSha: artifact.baseSha },
    }),
    analysis: artifact.analysis,
  };
  const probe = analyzeComposedOpenClawSpecialist({ ...wrapperInput, sources: [] });
  assert.equal(probe.eligible, true);
  assert.equal(probe.clean, false);
  assert.deepEqual(probe.reviewedPaths, OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_PATHS_V1);
  const collected = probe.reviewedPaths.map((path) => ({
    ...source(path, AUTO_REPLY_COMPLETE_SOURCE_FIXTURES[path]), ref: artifact.sourceHead,
  }));
  const reviewed = analyzeComposedOpenClawSpecialist({ ...wrapperInput, sources: collected });
  assert.equal(reviewed.clean, true);
  assert.equal(reviewed.finalVerdict, 'OPENCLAW_AUTO_REPLY_PR3659_SPECIALIST_CLEAN');
  assert.equal(reviewed.proofRefs.length, 6);
  // Qualification returns a separate result and cannot rewrite the hosted denial.
  assert.deepEqual(artifact, observed);
  assert.equal(artifact.payloadSha256, independentReviewFindingsArtifactPayloadSha256(artifact));
});

test('PR #3659 actual producer preserves extra file evidence so the six-file specialist remains ineligible', () => {
  for (const [path, content, expectedP0] of [
    ['docs/unreviewed-note.md', '# Unreviewed addition\n', 6],
    ['shared/agents/sharedWorkspaceEngineeringContinuationV1.mjs', 'export const changed = true;\n', 6],
    ['shared/agents/openclawAutoReplyIntegrationUtilsV1.mjs', 'export const oldExtra = true;\n', 7],
  ]) {
    const analysis = canonicalAutoReplyAnalysis({ [path]: content });
    assert.equal(analysis.counts.P0, expectedP0);
    assert.equal(analysis.proofRefs.length, 7);
    assert(analysis.proofRefs.includes('proofs/changed-file/' + path));
    const result = analyzeComposedOpenClawSpecialist(autoReplyInput({ analysis }));
    assert.equal(result.eligible, false);
    assert.equal(result.clean, false);
  }
});

// END exact PR #3659 reviewed-source profile regressions.

// BEGIN exact PR #3662 reviewed-source profile regressions.
// Complete actual candidate bytes are compressed as inert fixture data to keep
// this protected bootstrap self-contained while the product is absent on main.
// No candidate PowerShell or test code is imported or executed by this reviewer.
const GOVERNOR_PR3662_COMPRESSED_SOURCE_FIXTURES = Object.freeze({
  "scripts/governor-progress-repair.test.mjs": [
    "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",
  ].join(''),
  "scripts/windows/run-sovereign-commander-hidden.ps1": [
    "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",
  ].join(''),
  "scripts/windows/run-vr-resource-governor.ps1": [
    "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",
    "WYiYo4W8nubnBw==",
  ].join(''),
});
const GOVERNOR_PR3662_COMPLETE_SOURCE_FIXTURES = Object.freeze(Object.fromEntries(
  Object.entries(GOVERNOR_PR3662_COMPRESSED_SOURCE_FIXTURES).map(([path, encoded]) => [
    path, new TextDecoder('utf-8', { fatal: true }).decode(brotliDecompressSync(Buffer.from(encoded, 'base64'), {
      maxOutputLength: 256 * 1024,
    })),
  ]),
));
const GOVERNOR_PR3662_OBSERVED_FINDINGS_ARTIFACT = Object.freeze({
  "schemaVersion": "stephanos.independent-review-findings-artifact.v1",
  "kind": "stephanos.independent-review.findings-artifact",
  "artifactName": "stephanos-independent-review-49341248360-attempt-1",
  "artifactFile": "independent-review-result.json",
  "repository": "Cheekyfellastef/stephan-os",
  "prNumber": 3662,
  "branch": "fix/2961-governor-census-native-fallback-20261214",
  "sourceHead": "c33b8c0f0acd225b41232a8ad9f8c234b0b2dee1",
  "baseSha": "ea5bfd0e83de0922e604a26612830cad2b8ae2ab",
  "workflowRunId": 49341248360,
  "workflowRunAttempt": 1,
  "createdAtUtc": "2026-12-14T16:57:16.693Z",
  "analysis": {
    "schemaVersion": "stephanos.independent-security-analysis.v1",
    "findings": [
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "scripts/windows/run-sovereign-commander-hidden.ps1"
      },
      {
        "severity": "P0",
        "code": "unsupported-high-risk-surface",
        "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
        "path": "scripts/windows/run-vr-resource-governor.ps1"
      }
    ],
    "counts": {
      "P0": 2,
      "P1": 0,
      "P2": 0
    },
    "verdict": "findings",
    "proofRefs": [
      "proofs/changed-file/scripts/governor-progress-repair.test.mjs",
      "proofs/changed-file/scripts/windows/run-sovereign-commander-hidden.ps1",
      "proofs/changed-file/scripts/windows/run-vr-resource-governor.ps1"
    ],
    "finalVerdict": "INDEPENDENT_SECURITY_REVIEW_FINDINGS"
  },
  "payloadSha256": "9b1f1af6c7adb152cdd0f033d28b21584fae4c4d4909f15bfc2adf6e2c6902c7"
});

const GOVERNOR_PR3662_GOVERNOR = 'scripts/windows/run-vr-resource-governor.ps1';
const GOVERNOR_PR3662_CARETAKER = 'scripts/windows/run-sovereign-commander-hidden.ps1';
const GOVERNOR_PR3662_TEST = 'scripts/governor-progress-repair.test.mjs';
const GOVERNOR_PR3662_PINS = Object.freeze({
  [GOVERNOR_PR3662_TEST]: ['d71790f5ba54ac4a5d55ff47cc4daad6f1e6c934',
    '6915b6556f351112a62534413ca4d18de9b31326624e109d5ec3d39753bcb929', 123056],
  [GOVERNOR_PR3662_CARETAKER]: ['44704e7ca773c6da95b5898f275dbe3d13a486ac',
    '11302fee747b02422dc6c2fb8fce5f5142e2bc535bffbb228d72f35751b1086e', 70825],
  [GOVERNOR_PR3662_GOVERNOR]: ['b20f5b7742be28b2e4e518930184468ed54c453f',
    '5f0221060c0f079d77158d52866ba6f6c3ffef75a46271ace543f5001976bbee', 111168],
});

function governorPr3662Input(overrides = {}) {
  const artifact = JSON.parse(JSON.stringify(GOVERNOR_PR3662_OBSERVED_FINDINGS_ARTIFACT));
  return {
    repository: artifact.repository, prNumber: artifact.prNumber, branch: artifact.branch,
    sourceHead: artifact.sourceHead, baseSha: artifact.baseSha,
    lineageEvidence: lineage({
      sourceHead: artifact.sourceHead, sourceCommitSha: artifact.sourceHead,
      baseSha: artifact.baseSha, liveMainBeforeSha: artifact.baseSha, liveMainAfterSha: artifact.baseSha,
      parents: [artifact.baseSha], comparison: { status: 'ahead', aheadBy: 1, behindBy: 0,
        baseCommitSha: artifact.baseSha, mergeBaseCommitSha: artifact.baseSha },
    }),
    analysis: artifact.analysis,
    sources: GOVERNOR_PR3662_SPECIALIST_PATHS_V1.map((path) => ({
      ...source(path, GOVERNOR_PR3662_COMPLETE_SOURCE_FIXTURES[path]), ref: artifact.sourceHead,
    })),
    ...overrides,
  };
}

function governorPr3662Review(input = governorPr3662Input()) {
  return analyzeComposedOpenClawSpecialist(input);
}

function assertGovernorPr3662Denied(result) {
  assert.equal(result.clean, false);
  assert.deepEqual(result.proofRefs, []);
  for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
    'providerQualificationAuthority']) assert.notEqual(result[field], true, field);
}

test('PR #3662 specialist binds all three complete reviewed files without native or merge authority', () => {
  const input = governorPr3662Input();
  const before = JSON.stringify(input);
  assert.deepEqual(GOVERNOR_PR3662_SPECIALIST_PATHS_V1, Object.keys(GOVERNOR_PR3662_PINS));
  for (const item of input.sources) {
    const [git, sha256, bytes] = GOVERNOR_PR3662_PINS[item.path];
    assert.equal(item.blobSha, git);
    assert.equal(item.size, bytes);
    assert.equal(createHash('sha256').update(item.content, 'utf8').digest('hex'), sha256);
  }
  const result = governorPr3662Review(input);
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true);
  assert.equal(result.finalVerdict, 'GOVERNOR_PR3662_SPECIALIST_CLEAN');
  assert.deepEqual(result.reviewedPaths, GOVERNOR_PR3662_SPECIALIST_PATHS_V1);
  assert.deepEqual(result.findings, []);
  assert.equal(result.proofRefs.length, 3);
  for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
    'providerQualificationAuthority']) assert.equal(result[field], false, field);
  assert.equal(JSON.stringify(input), before);
});

test('PR #3662 actual digest-bound two-P0 producer artifact plans and collects three sources without rewriting the denial', () => {
  const observed = JSON.parse(JSON.stringify(GOVERNOR_PR3662_OBSERVED_FINDINGS_ARTIFACT));
  assert.equal(observed.payloadSha256, independentReviewFindingsArtifactPayloadSha256(observed));
  assert.deepEqual(observed.analysis.counts, { P0: 2, P1: 0, P2: 0 });
  assert.deepEqual(observed.analysis.findings.map((item) => item.path),
    [GOVERNOR_PR3662_CARETAKER, GOVERNOR_PR3662_GOVERNOR]);
  assert.deepEqual(observed.analysis.proofRefs,
    GOVERNOR_PR3662_SPECIALIST_PATHS_V1.map((path) => 'proofs/changed-file/' + path));
  const unqualified = adjudicateQualifiedSpecialistReview({
    repository: observed.repository, prNumber: observed.prNumber, branch: observed.branch,
    sourceHead: observed.sourceHead, baseSha: observed.baseSha,
    analysis: observed.analysis, codexRequired: false, reviews: [], comments: [],
  });
  assert.equal(unqualified.required, true);
  assert.equal(unqualified.valid, false);
  const produced = JSON.parse(JSON.stringify(buildIndependentReviewFindingsArtifact({
    repository: observed.repository, prNumber: observed.prNumber, branch: observed.branch,
    sourceHead: observed.sourceHead, baseSha: observed.baseSha,
    workflowRunId: observed.workflowRunId, workflowRunAttempt: observed.workflowRunAttempt,
    createdAtUtc: observed.createdAtUtc, analysis: observed.analysis,
  })));
  assert.deepEqual(produced, observed);
  // Mirrors the unchanged wrapper's plan/read/review boundary. An eligible plan
  // is a source collection request, never a successful review by itself.
  const input = governorPr3662Input({ analysis: produced.analysis, sources: [] });
  const plan = governorPr3662Review(input);
  assert.equal(plan.eligible, true);
  assertGovernorPr3662Denied(plan);
  assert.deepEqual(plan.reviewedPaths, GOVERNOR_PR3662_SPECIALIST_PATHS_V1);
  input.sources = plan.reviewedPaths.map((path) => ({
    ...source(path, GOVERNOR_PR3662_COMPLETE_SOURCE_FIXTURES[path]), ref: input.sourceHead,
  }));
  assert.equal(governorPr3662Review(input).clean, true);
  input.sources = input.sources.filter((item) => item.path !== GOVERNOR_PR3662_TEST);
  assertGovernorPr3662Denied(governorPr3662Review(input));
  assert.deepEqual(produced, observed);
  assert.equal(produced.payloadSha256, independentReviewFindingsArtifactPayloadSha256(produced));
});

test('PR #3662 specialist refuses normalized, wrong or nonprimitive target identities', async (t) => {
  for (const [name, mutate] of [
    ['repository', (x) => { x.repository = 'other/stephan-os'; }],
    ['repository whitespace', (x) => { x.repository += ' '; }],
    ['PR', (x) => { x.prNumber = 3663; }],
    ['string PR', (x) => { x.prNumber = '3662'; }],
    ['boxed PR', (x) => { x.prNumber = new Number(3662); }],
    ['branch', (x) => { x.branch += '-copy'; }],
    ['branch whitespace', (x) => { x.branch = ' ' + x.branch; }],
    ['short head', (x) => { x.sourceHead = x.sourceHead.slice(0, 12); }],
    ['uppercase head', (x) => { x.sourceHead = x.sourceHead.toUpperCase(); }],
    ['uppercase base', (x) => { x.baseSha = x.baseSha.toUpperCase(); }],
    ['same head and base', (x) => { x.baseSha = x.sourceHead; }],
  ]) await t.test(name, () => {
    const input = governorPr3662Input(); mutate(input);
    const result = governorPr3662Review(input);
    assert.equal(result.eligible, false); assertGovernorPr3662Denied(result);
  });
});

test('PR #3662 specialist cannot suppress an altered finding or widen the three-file proof estate', async (t) => {
  for (const [name, mutate] of [
    ['missing finding', (a) => { a.findings.pop(); }],
    ['duplicate path', (a) => { a.findings[1] = { ...a.findings[0] }; }],
    ['other path', (a) => { a.findings[0].path = GOVERNOR_PR3662_TEST; }],
    ['P1', (a) => { a.findings[0].severity = 'P1'; a.counts = { P0: 1, P1: 1, P2: 0 }; }],
    ['P2', (a) => { a.findings[0].severity = 'P2'; a.counts = { P0: 1, P1: 0, P2: 1 }; }],
    ['specific code', (a) => { a.findings[0].code = 'unsafe-native-process-authority'; }],
    ['normalized severity', (a) => { a.findings[0].severity = 'p0'; }],
    ['extra finding', (a) => { a.findings.push({ ...a.findings[0], code: 'specific-native-finding' }); a.counts.P0 = 3; }],
    ['typed count', (a) => { a.counts.P0 = '2'; }],
    ['extra count', (a) => { a.counts.P3 = 0; }],
    ['clean verdict', (a) => { a.verdict = 'clean'; }],
    ['contradictory clean', (a) => { a.clean = true; }],
    ['final verdict', (a) => { a.finalVerdict = 'INDEPENDENT_SECURITY_REVIEW_CLEAN'; }],
    ['schema', (a) => { a.schemaVersion += '-other'; }],
    ['missing test proof', (a) => { a.proofRefs.shift(); }],
    ['duplicate proof', (a) => { a.proofRefs[0] = a.proofRefs[1]; }],
    ['fourth ordinary file', (a) => { a.proofRefs.push('proofs/changed-file/docs/unreviewed.md'); }],
    ['fourth high-risk file', (a) => { a.proofRefs.push('proofs/changed-file/scripts/windows/new-controller.ps1'); }],
  ]) await t.test(name, () => {
    const input = governorPr3662Input(); mutate(input.analysis);
    const before = JSON.stringify(input.analysis);
    const result = governorPr3662Review(input);
    assert.equal(result.eligible, false); assertGovernorPr3662Denied(result);
    assert.equal(JSON.stringify(input.analysis), before);
  });
});

test('PR #3662 specialist refuses stale or inconsistent current-main lineage and partial proofs', async (t) => {
  for (const [name, mutate] of [
    ['missing', (x) => { x.lineageEvidence = null; }],
    ...['sourceHead', 'sourceCommitSha', 'baseSha', 'liveMainBeforeSha', 'liveMainAfterSha']
      .map((field) => [field, (x) => { x.lineageEvidence[field] = 'a'.repeat(40); }]),
    ['foreign repository', (x) => { x.lineageEvidence.repository = 'other/repo'; }],
    ['no parents', (x) => { x.lineageEvidence.parents = []; }],
    ['duplicate parents', (x) => { x.lineageEvidence.parents.push(x.baseSha); }],
    ['nonprimitive parent', (x) => { x.lineageEvidence.parents = [new String(x.baseSha)]; }],
    ['uppercase parent', (x) => { x.lineageEvidence.parents = [x.baseSha.toUpperCase()]; }],
    ['behind', (x) => { x.lineageEvidence.comparison.behindBy = 1; }],
    ['diverged', (x) => { x.lineageEvidence.comparison.status = 'diverged'; }],
    ['identical', (x) => { x.lineageEvidence.comparison.aheadBy = 0; }],
    ['string ahead', (x) => { x.lineageEvidence.comparison.aheadBy = '1'; }],
    ['wrong comparison base', (x) => { x.lineageEvidence.comparison.baseCommitSha = HEAD; }],
    ['wrong merge base', (x) => { x.lineageEvidence.comparison.mergeBaseCommitSha = HEAD; }],
  ]) await t.test(name, () => {
    const input = governorPr3662Input(); mutate(input);
    assertGovernorPr3662Denied(governorPr3662Review(input));
  });
});

test('PR #3662 preservation convergence requires every source and lineage identity rebound to the current tuple', () => {
  const input = governorPr3662Input(); const oldHead = input.sourceHead;
  input.sourceHead = '8'.repeat(40); input.baseSha = '7'.repeat(40);
  assertGovernorPr3662Denied(governorPr3662Review(input));
  input.lineageEvidence = lineage({
    sourceHead: input.sourceHead, sourceCommitSha: input.sourceHead, baseSha: input.baseSha,
    liveMainBeforeSha: input.baseSha, liveMainAfterSha: input.baseSha, parents: [oldHead, input.baseSha],
    comparison: { status: 'ahead', aheadBy: 2, behindBy: 0,
      baseCommitSha: input.baseSha, mergeBaseCommitSha: input.baseSha },
  });
  assertGovernorPr3662Denied(governorPr3662Review(input));
  input.sources = input.sources.map((item) => ({ ...item, ref: input.sourceHead }));
  const result = governorPr3662Review(input);
  assert.equal(result.clean, true);
  assert(result.proofRefs.every((proof) => proof.includes('@' + input.sourceHead + '#')));
});

test('PR #3662 specialist requires one authenticated complete source envelope per path', async (t) => {
  for (const [name, mutate] of [
    ['missing test', (x) => { x.sources.shift(); }],
    ['test only', (x) => { x.sources = [x.sources[0]]; }],
    ['duplicate source', (x) => { x.sources[1] = { ...x.sources[0] }; }],
    ['extra source', (x) => { x.sources.push(source('docs/extra.md', '# Extra\n')); }],
    ['stale ref', (x) => { x.sources[1].ref = HEAD; }],
    ['foreign repository', (x) => { x.sources[1].repository = 'other/repo'; }],
    ['wrong schema', (x) => { x.sources[1].schemaVersion = 'source.v2'; }],
    ['absent', (x) => { x.sources[1].exists = false; }],
    ['string size', (x) => { x.sources[1].size = String(x.sources[1].size); }],
    ['wrong size', (x) => { x.sources[1].size -= 1; }],
    ['uppercase blob', (x) => { x.sources[1].blobSha = x.sources[1].blobSha.toUpperCase(); }],
    ['old blob new bytes', (x) => { x.sources[1].content += '# changed\n'; }],
    ['nonprimitive content', (x) => { x.sources[1].content = new String(x.sources[1].content); }],
  ]) await t.test(name, () => {
    const input = governorPr3662Input(); mutate(input);
    assertGovernorPr3662Denied(governorPr3662Review(input));
  });
});

test('PR #3662 specialist treats nested evidence as inert wire data without running getters', () => {
  for (const field of ['analysis', 'sources', 'lineageEvidence']) {
    let reads = 0; const input = governorPr3662Input();
    const object = field === 'sources' ? input.sources[0] : input[field];
    Object.defineProperty(object, 'untrusted', { enumerable: true, get() { reads++; throw Error('getter ran'); } });
    assertGovernorPr3662Denied(governorPr3662Review(input));
    assert.equal(reads, 0);
  }
  const cyclic = governorPr3662Input(); cyclic.analysis.cycle = cyclic.analysis;
  assertGovernorPr3662Denied(governorPr3662Review(cyclic));
  const inherited = governorPr3662Input();
  inherited.analysis = Object.create(inherited.analysis);
  assertGovernorPr3662Denied(governorPr3662Review(inherited));
});

test('PR #3662 specialist rejects changes to active census, custody and regression contracts even with authentic new blob metadata', async (t) => {
  const mutations = [
    [GOVERNOR_PR3662_GOVERNOR, 'broader access', 'OpenProcess(0x101000,$false,$processIdValue)', 'OpenProcess(0x1fffff,$false,$processIdValue)'],
    [GOVERNOR_PR3662_GOVERNOR, 'wrong PID', '$processIdValue=[uint32]$Process.ProcessId', '$processIdValue=[uint32]1'],
    [GOVERNOR_PR3662_GOVERNOR, 'unbounded clock', '$elapsed -gt 5000', '$elapsed -gt 5000000'],
    [GOVERNOR_PR3662_GOVERNOR, 'recovery-global clock', '$elapsed=$Observation.clock.Elapsed.TotalMilliseconds', '$elapsed=$script:governorRecoveryLastElapsed'],
    [GOVERNOR_PR3662_GOVERNOR, 'liveness removed', '$api::WaitForSingleObject($handle,0) -ne 258', '$false'],
    [GOVERNOR_PR3662_GOVERNOR, 'birth drift ignored', '($pass -gt 0 -and $birth -ne $pinnedBirth)', '$false'],
    [GOVERNOR_PR3662_GOVERNOR, 'one command read', 'if($pass -lt 2){', 'if($pass -lt 1){'],
    [GOVERNOR_PR3662_GOVERNOR, 'command drift ignored', '($pass -gt 0 -and $command -cne $pinnedCommand)', '$false'],
    [GOVERNOR_PR3662_GOVERNOR, 'cleanup ignored', "if($handle -ne [IntPtr]::Zero -and -not $api::CloseHandle($handle)){throw 'GOVERNOR_CENSUS_CLEANUP_UNPROVEN'}", '[void]$api::CloseHandle($handle)'],
    [GOVERNOR_PR3662_GOVERNOR, 'fixture-selected production API', 'function Get-GovernorNativeMetadataApiV1 {', 'function Get-GovernorNativeMetadataApiV1 {\n    if ("OpaqueGovernorCensusFixture" -as [type]) { return [OpaqueGovernorCensusFixture] }'],
    [GOVERNOR_PR3662_CARETAKER, 'duplicates ignored', '$seen.ContainsKey([string]$row.ProcessId)', '$false'],
    [GOVERNOR_PR3662_CARETAKER, 'invalid rows discarded', "$row.Name -isnot [string] -or $row.Name -ine 'powershell.exe'", '$false'],
    [GOVERNOR_PR3662_CARETAKER, 'unbounded inventory', '$rows.Count -gt 4096', '$rows.Count -gt 99999999'],
    [GOVERNOR_PR3662_TEST, 'Windows cases skipped', '{skip:!windows}', '{skip:true}'],
    [GOVERNOR_PR3662_TEST, 'negative assertion erased', 'assert.equal(row.accepted,positive,JSON.stringify(row));', 'assert.ok(true);'],
  ];
  for (const [path, name, before, after] of mutations) await t.test(name, () => {
    const input = governorPr3662Input();
    const index = input.sources.findIndex((item) => item.path === path);
    const content = input.sources[index].content;
    assert(content.includes(before), name + ' must mutate the actual reviewed source');
    const changed = content.replace(before, after); assert.notEqual(changed, content);
    input.sources[index] = { ...source(path, changed), ref: input.sourceHead };
    assert.notEqual(input.sources[index].blobSha, GOVERNOR_PR3662_PINS[path][0]);
    const result = governorPr3662Review(input);
    assertGovernorPr3662Denied(result);
    assert(result.findings.some((item) => item.code === 'governor-pr3662-reviewed-source-evidence-invalid' && item.path === path));
  });
});

test('PR #3662 specialist cannot normalize different bytes or accept caller-selected pins and authority', () => {
  for (const path of GOVERNOR_PR3662_SPECIALIST_PATHS_V1) {
    for (const change of [(content) => content + '\n', (content) => content.replace(/\n/g, '\r\n')]) {
      const input = governorPr3662Input(); const index = input.sources.findIndex((item) => item.path === path);
      input.sources[index] = { ...source(path, change(input.sources[index].content)), ref: input.sourceHead };
      input.reviewedSourcePins = { [path]: { blobSha: input.sources[index].blobSha } };
      input.clean = true; input.sourceMutationAllowed = true; input.mergeAuthority = true;
      input.runtimeMutationAllowed = true; input.providerQualificationAuthority = true;
      input.nativeRuntimeProof = 'claimed-normal-token-success';
      assertGovernorPr3662Denied(governorPr3662Review(input));
    }
  }
  const marker = '__governor_pr3662_candidate_executed';
  const input = governorPr3662Input(); const index = input.sources.findIndex((item) => item.path === GOVERNOR_PR3662_GOVERNOR);
  const changed = input.sources[index].content + '\nglobalThis.' + marker + ' = true;\nStart-Process powershell.exe\nStop-Process -Id 1\n';
  input.sources[index] = { ...source(GOVERNOR_PR3662_GOVERNOR, changed), ref: input.sourceHead };
  assertGovernorPr3662Denied(governorPr3662Review(input));
  assert.equal(Object.hasOwn(globalThis, marker), false);
});

test('PR #3662 reviewer extension retains protected bootstrap P0 findings and cannot qualify itself', () => {
  const paths = [
    'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.mjs',
    'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.test.mjs',
  ];
  const contents = paths.map((path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
  // A full-source fixture diff exercises the canonical classifier. The actual
  // protected bootstrap still requires its own exact Git head/base diff.
  const diff = paths.map((path, index) => {
    const lines = contents[index].replace(/\n$/, '').split('\n');
    return ['diff --git a/' + path + ' b/' + path, 'new file mode 100644',
      '--- /dev/null', '+++ b/' + path, '@@ -0,0 +1,' + lines.length + ' @@',
      ...lines.map((line) => '+' + line), ''].join('\n');
  }).join('');
  const analysis = analyzeCanonicalIndependentSecurityReview({
    repository: REPOSITORY, sourceHead: HEAD,
    changedFiles: paths.map((filename, i) => ({ filename, status: 'added', sha: blobSha(contents[i]) })),
    diff, protectedWorkflowSources: [], requireReviewerFilesInDiff: false,
  });
  assert.deepEqual(analysis.counts, { P0: 2, P1: 0, P2: 0 });
  assert.equal(isApprovalBoundaryBootstrapAnalysis(analysis), true);
  assert.deepEqual(analysis.findings.map((item) => [item.severity, item.code, item.path]), paths.map((path) => [
    'P0', 'approval-boundary-v2-self-change-requires-qualified-review', path,
  ]));
  const original = JSON.stringify(analysis);
  const result = governorPr3662Review(governorPr3662Input({ analysis }));
  assert.equal(result.eligible, false); assertGovernorPr3662Denied(result);
  assert.equal(JSON.stringify(analysis), original);
});
// END exact PR #3662 reviewed-source profile regressions.

 // BEGIN exact PR #3984 successor profile regressions.
const AUTO_REPLY_3984_TRANSFORMS={
  "shared/agents/openclawAutoReplyIntegrationV1.mjs": [
    {
      "anchor": "import { isDeepStrictEqual as same } from 'node:util';",
      "replacement": "import { isDeepStrictEqual as same, types } from 'node:util';"
    },
    {
      "anchor": "function canonicalDeliveryEnvelopeV1(input) {\n  const rawSource = snapshot(input.source), rawDestination = snapshot(input.destination);\n  const rawPayload = snapshot(input.payload);",
      "replacement": "// Capture only the existing identity/semantic fields without executing\n// caller accessors. Ignored source/destination display metadata must not\n// change the selected identity; closed payload records reject all extras.\nfunction ownData(record, name) {\n  if (!record || typeof record !== 'object' || types.isProxy(record) || !object(record))\n    throw Error('INVALID_DELIVERY_RECORD');\n  const d = Object.getOwnPropertyDescriptor(record, name);\n  if (!d) return undefined;\n  if (!Object.hasOwn(d, 'value') || !d.enumerable) throw Error('INVALID_DELIVERY_FIELD');\n  return d.value;\n}\nfunction selectedData(record, names, closed = false) {\n  if (!record || typeof record !== 'object' || types.isProxy(record) || !object(record))\n    throw Error('INVALID_DELIVERY_RECORD');\n  if (closed && Reflect.ownKeys(record).some(k => !names.includes(k)))\n    throw Error('INVALID_DELIVERY_FIELD');\n  const fields = {};\n  for (const k of names) {\n    if (Object.hasOwn(record,k)) fields[k] = ownData(record,k);\n  }\n  return fields;\n}\nfunction canonicalDeliveryEnvelopeV1(input) {\n  const rawSource = selectedData(ownData(input,'source'),\n    ['goalId','key','id','participant','requestId','runId','messageId','correlationId']);\n  const proposedDestination = ownData(input,'destination');\n  const type = ownData(proposedDestination,'type');\n  const rawDestination = selectedData(proposedDestination,\n    ['type','providerId','recipientId', ...(type === 'external' ? ['conversationRef'] : ['agentId','sessionKey','sessionId'])]);\n  const rawPayload = selectedData(ownData(input,'payload'),\n    ['schemaVersion','requestId','correlationId','targetChannel','triggerType','content'], true);\n  rawPayload.content = selectedData(rawPayload.content,\n    ['kind','subject','body','status','operatorActionRequired','nextOperatorAction'], true);"
    },
    {
      "anchor": "export function buildAutoReplyPayload(input = {}) {\n  return freeze({",
      "replacement": "const PAYLOAD_BUILD_FIELDS = ['requestId','correlationId','targetChannel','triggerType',\n  'subject','body','status','operatorActionRequired','nextOperatorAction'];\nconst DELIVERY_OPTION_FIELDS = ['workspaceRoot','recipientAdapter','source','config','multiRecipient', ...PAYLOAD_BUILD_FIELDS];\nexport function buildAutoReplyPayload(input = {}) {\n  input = selectedData(input, PAYLOAD_BUILD_FIELDS);\n  return freeze({"
    },
    {
      "anchor": "function adapterPort(adapter) {\n  if (!object(adapter) || !['qualify','isCurrent','send','readAcknowledgement']\n    .every(k => typeof adapter[k] === 'function')) return null;\n  return Object.freeze(Object.fromEntries(['qualify','isCurrent','send','readAcknowledgement']\n    .map(k => [k, adapter[k].bind(adapter)])));\n}\nfunction deliveryContext(input) {\n  const workspaceRoot = input.workspaceRoot, port = adapterPort(input.recipientAdapter);\n  if (!port) return Object.freeze({ result: outcome('unbound', 'QUALIFIED_RECIPIENT_ADAPTER_REQUIRED') });\n  if (typeof workspaceRoot !== 'string' || !workspaceRoot) {\n    return Object.freeze({ result: outcome('unbound', 'CANONICAL_WORKSPACE_ROOT_REQUIRED') });\n  }\n  return Object.freeze({ workspaceRoot, port });\n}",
      "replacement": "function adapterPort(adapter) {\n  const methods = ['qualify','isCurrent','send','readAcknowledgement'];\n  let captured;\n  try { captured = selectedData(adapter, methods); } catch { return null; }\n  if (!methods.every(k => typeof captured[k] === 'function' && !types.isProxy(captured[k]))) return null;\n  return Object.freeze(Object.fromEntries(methods.map(k => [k,\n    Function.prototype.bind.call(captured[k],adapter)])));\n}\nfunction deliveryContext(input) {\n  try {\n    const workspaceRoot = ownData(input,'workspaceRoot'), port = adapterPort(ownData(input,'recipientAdapter'));\n    if (!port) return Object.freeze({ result: outcome('unbound', 'QUALIFIED_RECIPIENT_ADAPTER_REQUIRED') });\n    if (typeof workspaceRoot !== 'string' || !workspaceRoot) {\n      return Object.freeze({ result: outcome('unbound', 'CANONICAL_WORKSPACE_ROOT_REQUIRED') });\n    }\n    return Object.freeze({ workspaceRoot, port });\n  } catch { return Object.freeze({ result: outcome('blocked', 'INVALID_OR_UNQUALIFIED_DELIVERY') }); }\n}\nfunction captureDestinations(config) {\n  const destinations = ownData(config,'destinations');\n  if (!destinations || typeof destinations !== 'object' || types.isProxy(destinations) || !object(destinations))\n    throw Error('INVALID_DESTINATIONS');\n  const keys = Reflect.ownKeys(destinations);\n  if (!keys.length || keys.length > 16 || keys.some(k=>typeof k !== 'string')) throw Error('INVALID_DESTINATIONS');\n  return keys.map(k=>[k,ownData(destinations,k)]);\n}"
    },
    {
      "anchor": "export async function orchestrateMultiRecipientDelivery(input = {}) {\n  const destinations = input.config?.destinations;\n  if (!object(destinations) || Object.keys(destinations).length === 0\n      || Object.keys(destinations).length > 16) {\n    return outcome('blocked', 'BOUNDED_DESTINATIONS_REQUIRED', {\n      recipientResults: [], allAcknowledged: false, partialAck: false, acknowledgedCount: 0, unknownCount: 0,\n    });\n  }\n  let payload;\n  try { payload = buildAutoReplyPayload(input); } catch {\n    return outcome('blocked', 'INVALID_PAYLOAD', { recipientResults: [], allAcknowledged: false });\n  }\n  const entries = Object.entries(destinations);\n  const context = deliveryContext(input), source = input.source;",
      "replacement": "export async function orchestrateMultiRecipientDelivery(input = {}) {\n  let entries;\n  try {\n    input = selectedData(input, DELIVERY_OPTION_FIELDS);\n    entries = captureDestinations(input.config);\n  } catch {\n    return outcome('blocked', 'BOUNDED_DESTINATIONS_REQUIRED', {\n      recipientResults: [], allAcknowledged: false, partialAck: false, acknowledgedCount: 0, unknownCount: 0,\n    });\n  }\n  let payload;\n  try { payload = buildAutoReplyPayload(input); } catch {\n    return outcome('blocked', 'INVALID_PAYLOAD', { recipientResults: [], allAcknowledged: false });\n  }\n  const context = deliveryContext(input), source = input.source;"
    },
    {
      "anchor": "export async function orchestrateAutoReplyDelivery(input = {}) {\n  if (input.multiRecipient === true) return orchestrateMultiRecipientDelivery(input);\n  const destination = input.config?.destinations?.[input.targetChannel];\n  if (!destination) return outcome('unbound', 'DESTINATION_NOT_CONFIGURED');\n  const context = deliveryContext(input);\n  return executeDeliveryPlan(prepareDeliveryPlan({\n    source: input.source, destination, payload: buildAutoReplyPayload(input),\n  }, context));\n}",
      "replacement": "export async function orchestrateAutoReplyDelivery(input = {}) {\n  let destination;\n  try {\n    input = selectedData(input, DELIVERY_OPTION_FIELDS);\n    if (input.multiRecipient === true) return orchestrateMultiRecipientDelivery(input);\n    const entries = captureDestinations(input.config);\n    destination = entries.find(([key])=>key===input.targetChannel)?.[1];\n  } catch {\n    return outcome('unbound', 'DESTINATION_NOT_CONFIGURED');\n  }\n  if (!destination) return outcome('unbound', 'DESTINATION_NOT_CONFIGURED');\n  const context = deliveryContext(input);\n  return executeDeliveryPlan(prepareDeliveryPlan({\n    source: input.source, destination, payload: buildAutoReplyPayload(input),\n  }, context));\n}"
    },
    {
      "anchor": "  return Object.freeze(Object.fromEntries(methods.map(k => [k,\n    Function.prototype.bind.call(captured[k],adapter)])));",
      "replacement": "  // Do not bind callable metadata: Function#bind reads name/length on the\n  // target. Capture the exact method and fixed receiver without inspecting it.\n  return Object.freeze(Object.fromEntries(methods.map(k => [k,\n    (...args)=>Reflect.apply(captured[k],adapter,args)])));"
    }
  ],
  "shared/agents/openclawAutoReplyIntegrationV1.test.mjs": [
    {
      "append": "\ntest('canonical identity preparation never invokes metadata or semantic accessors',()=>{\n  const payload=delivery.buildAutoReplyPayload({body:'Synthetic result'});\n  const request={source,destination:destination(),payload};\n  const expected=delivery.deriveAutoReplyIdentityV1(request);\n  let reads=0;\n  const ignored={};\n  Object.defineProperty(ignored,'label',{enumerable:true,get(){\n    reads++; ignored.requestId='mutated-request'; return 'ignored';\n  }});\n  Object.assign(ignored,source);\n  assert.deepEqual(delivery.deriveAutoReplyIdentityV1({...request,source:ignored}),expected);\n  assert.equal(reads,0);\n  const withGetter=(record,key)=>{\n    const changed={...record};\n    Object.defineProperty(changed,key,{enumerable:true,get(){reads++; return record[key];}});\n    return changed;\n  };\n  for(const candidate of [\n    {...request,source:withGetter(source,'requestId')},\n    {...request,destination:withGetter(request.destination,'conversationRef')},\n    {...request,payload:{...payload,content:withGetter(payload.content,'body')}},\n    withGetter(request,'source'),\n  ]) assert.throws(()=>delivery.deriveAutoReplyIdentityV1(candidate));\n  assert.equal(reads,0);\n  const hidden={...payload.content};\n  Object.defineProperty(hidden,'unexpected',{value:true,enumerable:false});\n  assert.throws(()=>delivery.deriveAutoReplyIdentityV1({...request,payload:{...payload,content:hidden}}));\n  assert.throws(()=>delivery.deriveAutoReplyIdentityV1({...request,payload:{...payload,[Symbol('unexpected')]:true}}));\n  const proxy=new Proxy(source,{get(){reads++;return undefined},getPrototypeOf(){reads++;return null}});\n  assert.throws(()=>delivery.deriveAutoReplyIdentityV1({...request,source:proxy}));\n  assert.equal(reads,0);\n  assert.equal(delivery.deriveAutoReplyIdentityV1({...request,payload:delivery.buildAutoReplyPayload({body:'Changed'})}).effectId,\n    expected.effectId);\n  assert.notEqual(delivery.deriveAutoReplyIdentityV1({...request,destination:destination({conversationRef:'distinct-thread'})}).effectId,\n    expected.effectId);\n});\n"
    },
    {
      "append": "\ntest('host option getter cannot substitute another source before qualification',async()=>{\n  const payload=delivery.buildAutoReplyPayload({body:'Synthetic result'});\n  const original={...source};\n  const request={source:original,destination:destination(),payload};\n  const expected=delivery.deriveAutoReplyIdentityV1(request);\n  let reads=0, qualified=0, sent=0, observed;\n  Object.defineProperty(request,'workspaceRoot',{enumerable:true,get(){\n    reads++;original.requestId='mutated-request';return '/synthetic-unused';\n  }});\n  request.recipientAdapter={\n    qualify:async ({identity})=>{qualified++;observed=identity;return null;},\n    isCurrent:async()=>false,send:async()=>{sent++;throw Error('no send')},\n    readAcknowledgement:async()=>{throw Error('no readback')},\n  };\n  const result=await delivery.deliverToSingleRecipient(request);\n  assert.equal(result.recipientAcknowledged,false);\n  assert.equal(sent,0);\n  assert.equal(reads,0);\n  assert.equal(qualified,0);\n  assert.equal(observed,undefined);\n});\n\ntest('every delivery entry captures host options and recipient methods without getters',async()=>{\n  let reads=0,qualifies=0,sends=0;\n  const baseSource={...source};\n  const ordinary={source:baseSource,workspaceRoot:'/synthetic-unused',recipientAdapter:{\n    qualify:async()=>{qualifies++; return null;},isCurrent:async()=>false,\n    send:async()=>{sends++;throw Error('no send')},readAcknowledgement:async()=>{throw Error('no readback')},\n  },targetChannel:'dot',body:'Synthetic result',config:{destinations:{dot:destination()}},};\n  const withGetter=(record,key)=>{\n    const changed={...record};\n    Object.defineProperty(changed,key,{enumerable:true,get(){reads++;return record[key];}});\n    return changed;\n  };\n  for(const candidate of [\n    withGetter(ordinary,'source'),withGetter(ordinary,'config'),withGetter(ordinary,'body'),\n    {...ordinary,config:withGetter(ordinary.config,'destinations')},\n    {...ordinary,config:{destinations:withGetter(ordinary.config.destinations,'dot')}},\n    {...ordinary,recipientAdapter:withGetter(ordinary.recipientAdapter,'qualify')},\n  ]){\n    const a=await delivery.orchestrateAutoReplyDelivery(candidate);\n    const b=await delivery.orchestrateMultiRecipientDelivery(candidate);\n    assert.equal(a.recipientAcknowledged,false);assert.equal(b.recipientAcknowledged,false);\n  }\n  const proxied={...ordinary,recipientAdapter:new Proxy(ordinary.recipientAdapter,{get(){reads++;throw Error('unexpected');}})};\n  assert.equal((await delivery.orchestrateAutoReplyDelivery(proxied)).recipientAcknowledged,false);\n  assert.equal(reads,0);assert.equal(qualifies,0);assert.equal(sends,0);\n  assert.equal((await delivery.orchestrateAutoReplyDelivery(ordinary)).recipientAcknowledged,false);\n  assert.equal((await delivery.orchestrateMultiRecipientDelivery(ordinary)).recipientAcknowledged,false);\n  assert.equal(qualifies,2);assert.equal(sends,0);\n});\n"
    },
    {
      "append": "\ntest('capturing an exact owner callable never reads its function metadata',async()=>{\n  const original={...source};\n  const request={source:original,destination:destination(),payload:delivery.buildAutoReplyPayload({body:'Synthetic'}),\n    workspaceRoot:'/synthetic-unused'};\n  const expected=delivery.deriveAutoReplyIdentityV1(request);\n  let reads=0,calls=0,send=0;\n  function qualify({identity}){\n    assert.equal(this,request.recipientAdapter);calls++;assert.deepEqual(identity,expected);return null;\n  }\n  for(const field of ['name','length'])Object.defineProperty(qualify,field,{configurable:true,get(){\n    reads++;original.requestId='mutated-request';return field==='name'?'mutated':1;\n  }});\n  request.recipientAdapter={qualify,isCurrent:async()=>false,send:async()=>{send++;throw Error('no send')},readAcknowledgement:async()=>{throw Error('no readback')}};\n  assert.equal((await delivery.deliverToSingleRecipient(request)).recipientAcknowledged,false);\n  assert.equal(reads,0);assert.equal(calls,1);assert.equal(send,0);\n});\n"
    }
  ]
};
const AR3984_PATHS=Object.keys(AUTO_REPLY_3984_TRANSFORMS);
const AR3984_ORIGINAL_HEAD='c6b91a3b24078036d0ee0e1c67ff7b4bbd7aeb16';
const AR3984_ORIGINAL_TREE='df9f3301db1bc6d089ceaad7b3af2fa1b53db385';
const AR3984_ORIGINAL_BASE='266886b904e49385415e15d548442258193585a6';
const AR3984_HEAD='a'.repeat(40),AR3984_BASE='b'.repeat(40),AR3984_PRIOR='c'.repeat(40);
const AR3984_POLICY_PATHS=[
 'shared/agents/sovereignSpecialistAuthorityClosureV1.json',
 'scripts/independent-merge-security-review-with-openclaw-specialist-v1.mjs',
 'scripts/independent-merge-security-review-with-openclaw-specialist-v1.test.mjs',
 'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.mjs',
 'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.test.mjs',
];
function ar3984Sources(){
 return AR3984_PATHS.map(path=>{
  let content=AUTO_REPLY_COMPLETE_SOURCE_FIXTURES[path];
  for(const step of AUTO_REPLY_3984_TRANSFORMS[path]){
   if(step.append){content+=step.append;continue;}
   assert.equal(content.split(step.anchor).length,2);
   content=content.replace(step.anchor,()=>step.replacement);
  }
  return {...source(path,content),ref:AR3984_HEAD};
 });
}
function ar3984Input(){
 const sources=ar3984Sources();
 return {
  repository:REPOSITORY,prNumber:3984,branch:'fix/1506-auto-reply-own-data-identity-20270101',
  sourceHead:AR3984_HEAD,baseSha:AR3984_BASE,
  analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',counts:{P0:2,P1:0,P2:0},verdict:'findings',finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
    findings:AR3984_PATHS.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path})),
    proofRefs:AR3984_PATHS.map(path=>'proofs/changed-file/'+path)},
  lineageEvidence:lineage({sourceHead:AR3984_HEAD,sourceCommitSha:AR3984_HEAD,baseSha:AR3984_BASE,liveMainBeforeSha:AR3984_BASE,liveMainAfterSha:AR3984_BASE,
    parents:[AR3984_ORIGINAL_HEAD,AR3984_BASE],comparison:{status:'ahead',aheadBy:2,behindBy:0,baseCommitSha:AR3984_BASE,mergeBaseCommitSha:AR3984_BASE},
    autoReply3984:{schemaVersion:'stephanos.openclaw-auto-reply-pr3984-lineage.v1',originalHead:AR3984_ORIGINAL_HEAD,originalTree:AR3984_ORIGINAL_TREE,
     originalParents:[AR3984_ORIGINAL_BASE],sourceHead:AR3984_HEAD,sourceTreeSha:'d'.repeat(40),policyBaseSha:AR3984_BASE,policyBaseTreeSha:'e'.repeat(40),
     policyPriorBaseSha:AR3984_PRIOR,policyBaseParents:[AR3984_PRIOR],
     baseSources:AR3984_PATHS.map(path=>({...source(path,AUTO_REPLY_COMPLETE_SOURCE_FIXTURES[path]),ref:AR3984_BASE})),
     sourceModes:sources.map(x=>({path:x.path,mode:'100644',type:'blob',sha:x.blobSha})),
     baseModes:AR3984_PATHS.map(path=>({path,mode:'100644',type:'blob',sha:blobSha(AUTO_REPLY_COMPLETE_SOURCE_FIXTURES[path])})),
     sourceFiles:sources.map(x=>({filename:x.path,status:'modified',sha:x.blobSha})),sourceComparisonCommitShas:[AR3984_ORIGINAL_HEAD,AR3984_HEAD],
     policyComparison:{status:'ahead',aheadBy:1,behindBy:0,baseCommitSha:AR3984_PRIOR,mergeBaseCommitSha:AR3984_PRIOR,commitShas:[AR3984_BASE],
      files:AR3984_POLICY_PATHS.map(filename=>({filename,status:'modified',sha:'f'.repeat(40)}))}}}),
  sources,
 };
}
const ar3984Review=input=>analyzeOpenClawBuilderProviderSpecialistReviewSuccessorV1(input);
test('PR #3984 specialist exact two source bytes and direct policy/source lineage only',()=>{
 const i=ar3984Input();
 assert.deepEqual(i.sources.map(x=>[x.blobSha,x.size,createHash('sha256').update(x.content,'utf8').digest('hex')]),[
 ['77a6bf38c43e4c879b59b4d468275c4e41244894',27405,'e1a668f5fc4a96d937543b11ba911b64461dd1ab6577fa159a4036a4dabacc39'],
 ['5ea8d2334d6357c1b289c5b1660e50e32860810f',48241,'c788aca34b86e57d9e27d4119974d8424d35e2bd82b47525b7f886f221bf386b']
 ]);
 const r=ar3984Review(i);assert.equal(r.clean,true);assert.equal(r.eligible,true);assert.deepEqual(r.reviewedPaths,AR3984_PATHS);
 assert.equal(r.proofRefs.length,2);assert.equal(r.sourceMutationAllowed,false);assert.equal(r.mergeAuthority,false);
 assert.equal(r.runtimeMutationAllowed,false);assert.equal(r.providerQualificationAuthority,false);
});
test('PR #3984 specialist remains held without fresh authenticated direct lineage or exact policy estate',()=>{
 const mutations=[
 i=>delete i.lineageEvidence.autoReply3984,
 i=>i.lineageEvidence.parents.reverse(),
 i=>i.lineageEvidence.parents.push('9'.repeat(40)),
 i=>i.lineageEvidence.comparison.aheadBy=1,
 i=>i.lineageEvidence.autoReply3984.originalTree='8'.repeat(40),
 i=>i.lineageEvidence.autoReply3984.originalHead='8'.repeat(40),
 i=>i.lineageEvidence.autoReply3984.originalParents=['8'.repeat(40)],
 i=>delete i.lineageEvidence.autoReply3984.sourceTreeSha,
 i=>i.lineageEvidence.autoReply3984.sourceTreeSha=AR3984_ORIGINAL_TREE,
 i=>i.lineageEvidence.autoReply3984.policyBaseTreeSha='bad',
 i=>i.lineageEvidence.autoReply3984.policyBaseParents=['8'.repeat(40)],
 i=>i.lineageEvidence.autoReply3984.policyComparison.commitShas=['8'.repeat(40)],
 i=>i.lineageEvidence.autoReply3984.policyComparison.files.pop(),
 i=>i.lineageEvidence.autoReply3984.policyComparison.files.push({filename:'other',status:'modified',sha:'8'.repeat(40)}),
 i=>i.lineageEvidence.autoReply3984.sourceFiles[0].sha='8'.repeat(40),
 i=>delete i.lineageEvidence.autoReply3984.baseSources,
 i=>i.lineageEvidence.autoReply3984.baseSources[0]={...source(AR3984_PATHS[0],i.lineageEvidence.autoReply3984.baseSources[0].content+'\\n'),ref:AR3984_BASE},
 i=>i.lineageEvidence.autoReply3984.baseSources[0].ref=AR3984_ORIGINAL_BASE,
 i=>i.lineageEvidence.autoReply3984.baseSources.push(i.lineageEvidence.autoReply3984.baseSources[0]),
 i=>delete i.lineageEvidence.autoReply3984.sourceModes,
 i=>delete i.lineageEvidence.autoReply3984.baseModes,
 i=>i.lineageEvidence.autoReply3984.sourceModes[0].mode='100755',
 i=>i.lineageEvidence.autoReply3984.baseModes[0].mode='100755',
 i=>i.lineageEvidence.autoReply3984.sourceModes[0].type='tree',
 i=>i.lineageEvidence.autoReply3984.baseModes[0].sha='8'.repeat(40),
 i=>i.lineageEvidence.autoReply3984.sourceModes[1]=i.lineageEvidence.autoReply3984.sourceModes[0],
 i=>i.lineageEvidence.autoReply3984.sourceComparisonCommitShas=[AR3984_HEAD,AR3984_HEAD],
 i=>i.lineageEvidence.liveMainAfterSha='8'.repeat(40),
 i=>i.sources[0].content+='\n',
 i=>i.sources.push(i.sources[0]),
 i=>i.sources=[],
 ];
 for(const mutate of mutations){
  const i=ar3984Input();mutate(i);const r=ar3984Review(i);
  assert.equal(r.eligible,true);assert.equal(r.clean,false);assert.deepEqual(r.proofRefs,[]);
 }
});
test('PR #3984 specialist refuses wrong identity, old six-path and unrelated findings',()=>{
 const mutations=[
 i=>i.prNumber='3984',i=>i.branch='wrong',i=>i.sourceHead=i.sourceHead.toUpperCase(),
 i=>i.analysis.counts.P1=1,i=>i.analysis.findings[0].code='actual-defect',
 i=>i.analysis.proofRefs.push('proofs/changed-file/other'),
 i=>i.analysis.proofRefs[1]=i.analysis.proofRefs[0],
 i=>i.analysis=autoReplyAnalysis(),
 ];
 for(const mutate of mutations){const i=ar3984Input();mutate(i);const r=ar3984Review(i);assert.equal(r.eligible,false);assert.equal(r.clean,false);assert.deepEqual(r.proofRefs,[]);}
});
 // END exact PR #3984 successor profile regressions.
