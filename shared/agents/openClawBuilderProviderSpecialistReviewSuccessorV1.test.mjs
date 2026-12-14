import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
