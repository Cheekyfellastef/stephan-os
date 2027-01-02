import { types as nodeTypes } from 'node:util';
import { createHash } from 'node:crypto';

// Keep the shared pure contract inside the existing fixed maintenance and
// reviewer source boundaries. Its compatibility facade imports this policy.
export const POST_SYNC_OPENCLAW_ADOPTION_SCHEMA = 'stephanos.post-sync-openclaw-source-adoption.v1';
export const POST_SYNC_OPENCLAW_PLUGIN_ID = 'stephanos-builder-provider';
export const POST_SYNC_OPENCLAW_HOST_VERSION = '2026.11.6';
export const POST_SYNC_OPENCLAW_PACKAGE_PATH = 'integrations/openclaw/stephanos-builder-provider';
const ADOPTION_INPUTS = Object.freeze({
  entry: `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/index.js`,
  'oc1-provider': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc1-gateway-provider.mjs`,
  'oc1-scout': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc1-repository-scout.mjs`,
  'oc2-provider': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc2-gateway-provider.mjs`,
  'oc2-runner': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc2-deterministic-test-build.mjs`,
  manifest: `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/openclaw.plugin.json`,
  package: `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/package.json`,
  // OC2 statically imports this canonical policy. Its pure adoption contract
  // therefore shares the same fresh native module owner under the stable tree.
  // This shared source is not included in the package digest claim.
  'sync-policy': 'scripts/battle-bridge-github-sync-policy.mjs',
});
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);

function own(value, keys) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) || nodeTypes.isProxy(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Reflect.ownKeys(descriptors).some(key => typeof key !== 'string')
      || Object.keys(descriptors).sort().join(',') !== [...keys].sort().join(',')) return null;
    const result = Object.create(null);
    for (const key of keys) {
      if (!Object.hasOwn(descriptors[key], 'value')) return null;
      result[key] = descriptors[key].value;
    }
    return result;
  } catch { return null; }
}

function dataArray(value, max) {
  try {
    if (!Array.isArray(value) || nodeTypes.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
    const fields = Object.getOwnPropertyDescriptors(value);
    const length = fields.length?.value;
    if (!Number.isSafeInteger(length) || length > max || Reflect.ownKeys(fields).length !== length + 1) return null;
    const rows = [];
    for (let i = 0; i < length; i++) {
      if (!Object.hasOwn(fields[i] || {}, 'value')) return null;
      rows.push(fields[i].value);
    }
    return rows;
  } catch { return null; }
}

function iso(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function postSyncOpenClawPathSetSha256(paths) {
  const entries = dataArray(paths, 4000);
  if (!entries || entries.some(value => typeof value !== 'string')) return '';
  return createHash('sha256').update(JSON.stringify([...new Set(entries)].sort())).digest('hex');
}

// This is one explicit package, not an OpenClaw-wide exception. The native
// adapter cannot turn a neighbouring plugin, wrapper or updater into a target.
export function getPostSyncOpenClawAdoptionScope(paths) {
  const entries = dataArray(paths, Object.keys(ADOPTION_INPUTS).length);
  if (!entries?.length || entries.some(value => typeof value !== 'string') || new Set(entries).size !== entries.length) return null;
  const ids = [];
  for (const filename of entries) {
    const found = Object.entries(ADOPTION_INPUTS).find(([, source]) => filename === source);
    if (!found) return null;
    ids.push(found[0]);
  }
  return Object.freeze({ coveredPathIds: Object.freeze(ids.sort()), pathCount: ids.length,
    pathSetSha256: postSyncOpenClawPathSetSha256(entries) });
}

export function projectPostSyncOpenClawGatewayIdentity(value) {
  const gateway = own(value, ['processId', 'startedAtUtc', 'ownerSidSha256',
    'executableSha256', 'entrySha256', 'configSha256', 'version']);
  if (!gateway || !Number.isSafeInteger(gateway.processId) || gateway.processId <= 0 || gateway.processId > 0xffffffff
    || gateway.version !== POST_SYNC_OPENCLAW_HOST_VERSION
    || !matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{7}Z$/, gateway.startedAtUtc)
    || !iso(gateway.startedAtUtc.slice(0, 23) + 'Z')
    || ['ownerSidSha256', 'executableSha256', 'entrySha256', 'configSha256'].some(key => !matches(DIGEST, gateway[key]))) return null;
  return Object.freeze({ ...gateway });
}

// Durable settlement validates the historical transaction and its exact scope.
// Only the real adapter performs a fresh authenticated observation/reload. This
// projector grants no native execution, capability consent or receipt authorship.
export function projectPostSyncOpenClawAdoptionProof(value, expectedHead, {
  pathCount, pathSetSha256, nowMs, requireFresh = false,
} = {}) {
  const p = own(value, ['schemaVersion', 'sourceHead', 'sourceTree', 'pluginId', 'coveredPathIds',
    'expectedPackageSourceDigest', 'loadedPackageSourceDigest', 'manifestSha256', 'gateway', 'runtime',
    'startedAtUtc', 'completedAtUtc', 'verifiedAtUtc']);
  if (!p || !matches(SHA, expectedHead) || p.schemaVersion !== POST_SYNC_OPENCLAW_ADOPTION_SCHEMA
    || p.sourceHead !== expectedHead || !matches(SHA, p.sourceTree) || p.pluginId !== POST_SYNC_OPENCLAW_PLUGIN_ID
    || !matches(DIGEST, p.expectedPackageSourceDigest) || p.loadedPackageSourceDigest !== p.expectedPackageSourceDigest
    || !matches(DIGEST, p.manifestSha256)) return null;
  const ids = dataArray(p.coveredPathIds, Object.keys(ADOPTION_INPUTS).length);
  if (!ids?.length || ids.length !== pathCount || new Set(ids).size !== ids.length
    || ids.some((id, i) => typeof id !== 'string' || !Object.hasOwn(ADOPTION_INPUTS, id) || (i && ids[i - 1] >= id))
    || postSyncOpenClawPathSetSha256(ids.map(id => ADOPTION_INPUTS[id])) !== pathSetSha256) return null;
  const gateway = projectPostSyncOpenClawGatewayIdentity(p.gateway);
  if (!gateway) return null;
  const runtime = own(p.runtime, ['operationId', 'generationBefore', 'generationAfter', 'instanceIdBefore', 'instanceIdAfter', 'selectedEntry']);
  if (!runtime || !matches(UUID, runtime.operationId) || !matches(UUID, runtime.instanceIdBefore)
    || !matches(UUID, runtime.instanceIdAfter) || runtime.instanceIdBefore === runtime.instanceIdAfter
    || !Number.isSafeInteger(runtime.generationBefore) || runtime.generationBefore < 0
    || !Number.isSafeInteger(runtime.generationAfter) || runtime.generationAfter <= runtime.generationBefore
    || runtime.selectedEntry !== 'index.js') return null;
  if (![p.startedAtUtc, p.completedAtUtc, p.verifiedAtUtc].every(iso)) return null;
  const start = Date.parse(p.startedAtUtc), complete = Date.parse(p.completedAtUtc), verified = Date.parse(p.verifiedAtUtc);
  if (Date.parse(gateway.startedAtUtc) > start || complete < start || complete - start > 180_000 || verified < complete
    || (requireFresh && (!Number.isFinite(nowMs) || verified > nowMs + 2_000 || verified < nowMs - 15_000))) return null;
  return Object.freeze({ ...p, coveredPathIds: Object.freeze(ids), gateway: Object.freeze({ ...gateway }),
    runtime: Object.freeze({ ...runtime }) });
}

export const CANONICAL_SYNC_CONTRACT = Object.freeze({
  repositoryIdentity: 'Cheekyfellastef/stephan-os',
  canonicalWindowsCheckout: '%USERPROFILE%\\Documents\\GitHub\\stephan-os',
  branch: 'main',
  remote: 'origin',
  performsShellExecution: false,
  installsScheduledTask: false,
});

export const SYNC_CLASSIFICATIONS = Object.freeze({
  SYNC_NO_CHANGE: 'SYNC_NO_CHANGE',
  SYNC_FAST_FORWARD_READY: 'SYNC_FAST_FORWARD_READY',
  SYNC_FAST_FORWARD_APPLIED: 'SYNC_FAST_FORWARD_APPLIED',
  BLOCKED_DIRTY_SOURCE: 'BLOCKED_DIRTY_SOURCE',
  BLOCKED_NON_MAIN_BRANCH: 'BLOCKED_NON_MAIN_BRANCH',
  BLOCKED_REMOTE_MISMATCH: 'BLOCKED_REMOTE_MISMATCH',
  BLOCKED_HEAD_PROOF_MISSING: 'BLOCKED_HEAD_PROOF_MISSING',
  BLOCKED_DIVERGED_HISTORY: 'BLOCKED_DIVERGED_HISTORY',
  BLOCKED_FETCH_FAILED: 'BLOCKED_FETCH_FAILED',
  BLOCKED_FAST_FORWARD_FAILED: 'BLOCKED_FAST_FORWARD_FAILED',
  BLOCKED_POST_SYNC_REFRESH_REQUIRED: 'BLOCKED_POST_SYNC_REFRESH_REQUIRED',
  BLOCKED_RUNTIME_PROOF_FAILED: 'BLOCKED_RUNTIME_PROOF_FAILED',
  BLOCKED_INSTALL_OR_PERMISSION_REQUIRED: 'BLOCKED_INSTALL_OR_PERMISSION_REQUIRED',
});

export const FIXED_GIT_COMMANDS = Object.freeze({
  fetchOriginMain: Object.freeze({
    id: 'git-fetch-origin-main',
    executable: 'git',
    argv: Object.freeze(['fetch', '--prune', 'origin', 'main']),
    performsGitMutation: false,
    performsShellExecution: false,
  }),
  mergeFfOnlyOriginMain: Object.freeze({
    id: 'git-merge-ff-only-origin-main',
    executable: 'git',
    argv: Object.freeze(['merge', '--ff-only', 'origin/main']),
    performsGitMutation: true,
    performsShellExecution: false,
  }),
});

const UNSAFE_GIT_WORDS = new Set(['checkout', 'reset', 'clean', 'stash', 'rebase', 'push', 'branch', 'switch']);
const OBSERVED_COMMIT_SHA = /^[a-f0-9]{40}$/i;
const CANONICAL_REMOTE_PATTERNS = Object.freeze([
  /^https:\/\/github\.com\/Cheekyfellastef\/stephan-os(?:\.git)?\/?$/i,
  /^git@github\.com:Cheekyfellastef\/stephan-os(?:\.git)?$/i,
  /^ssh:\/\/git@github\.com\/Cheekyfellastef\/stephan-os(?:\.git)?\/?$/i,
]);
const REMOTE_DIRT_SAMPLE_LIMIT = 2;
const REMOTE_DIRT_SAMPLE_PATH_MAX = 72;
const REMOTE_DIRT_SUMMARY_MAX = 180;
const SAFE_REMOTE_DIRT_PATH = /^(?:[A-Za-z0-9._@+-]+\/)*[A-Za-z0-9._@+-]+$/;
const TOKEN_SHAPED_PATH = /(?:ghp|github_pat|sk(?:-proj)?|xox[baprs]|npm)[-_][A-Za-z0-9_-]{8,}/i;
const AWS_ACCESS_KEY_SHAPED_PATH = /(?:AKIA|ASIA)[A-Z0-9]{16}/i;
const JWT_SHAPED_PATH = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;

export const DEFAULT_RUNTIME_ONLY_ALLOWLIST = Object.freeze([
  'logs/',
  'tmp/',
  '.cache/',
  'apps/stephanos/dist/',
  'memory/.dreams/',
  'memory/dreaming/deep/',
  'memory/dreaming/light/',
  'memory/dreaming/rem/',
]);

export const DEFAULT_RUNTIME_ONLY_EXACT_STATUS = Object.freeze([
  Object.freeze({
    path: 'stephanos-server/data/memory/durable-memory.json',
    status: ' M',
  }),
  Object.freeze({
    path: '.openclaw/workspace-state.json',
    status: '??',
  }),
]);

export const POST_SYNC_REFRESH_REGISTRY = Object.freeze({
  'refresh-shared-workspace': Object.freeze({ id: 'refresh-shared-workspace', requiresSourceChange: false, rawCommand: null }),
  'refresh-ui-runtime': Object.freeze({ id: 'refresh-ui-runtime', requiresSourceChange: true, rawCommand: null }),
  'restart-approved-services': Object.freeze({ id: 'restart-approved-services', requiresSourceChange: true, rawCommand: null }),
  'run-exact-head-proof': Object.freeze({ id: 'run-exact-head-proof', requiresSourceChange: true, rawCommand: null }),
});

export function getFixedGitCommand(id) {
  const command = Object.values(FIXED_GIT_COMMANDS).find((candidate) => candidate.id === id);
  if (!command) throw new Error(`Unsupported Git command identity: ${id}`);
  if (command.argv.some((word) => UNSAFE_GIT_WORDS.has(word))) throw new Error(`Unsafe Git command identity rejected: ${id}`);
  return command;
}

export function rejectArbitraryShellPlan(plan) {
  if (!plan || typeof plan !== 'object') throw new Error('Command plan must be an object');
  if ('command' in plan || 'shell' in plan || 'powershell' in plan || 'script' in plan) {
    throw new Error('Arbitrary shell/PowerShell/workspace command execution is forbidden');
  }
  return getFixedGitCommand(plan.id);
}

export function classifyDirt(statusLines = [], options = {}) {
  const runtimeOnlyAllowlist = options.runtimeOnlyAllowlist ?? DEFAULT_RUNTIME_ONLY_ALLOWLIST;
  const runtimeOnlyExactStatus = options.runtimeOnlyExactStatus ?? DEFAULT_RUNTIME_ONLY_EXACT_STATUS;
  const generatedSourceAllowlist = options.generatedSourceAllowlist ?? [];
  const result = {
    trackedSource: [],
    untrackedSource: [],
    runtimeOnly: [],
    generatedSource: [],
    unknown: [],
    blocksSync: false,
  };
  for (const raw of statusLines) {
    if (!raw || !raw.trim()) continue;
    const status = raw.slice(0, 2);
    const path = raw.slice(3).trim();
    const isExactRuntime = runtimeOnlyExactStatus.some((entry) => entry?.path === path && entry?.status === status);
    const isRuntime = isExactRuntime || runtimeOnlyAllowlist.some((prefix) => path.startsWith(prefix));
    const isGenerated = generatedSourceAllowlist.some((prefix) => path.startsWith(prefix));
    if (!path) result.unknown.push(raw);
    else if (isRuntime) result.runtimeOnly.push(path);
    else if (isGenerated) result.generatedSource.push(path);
    else if (status === '??') result.untrackedSource.push(path);
    else if (/^[ MADRCU?!]{2}$/.test(status)) result.trackedSource.push(path);
    else result.unknown.push(raw);
  }
  result.blocksSync = result.trackedSource.length > 0 || result.untrackedSource.length > 0 || result.unknown.length > 0;
  return result;
}

function hasHighEntropyTokenShapedComponent(candidate) {
  return String(candidate || '').split('/').some((component) => {
    const stem = component.replace(/\.[A-Za-z0-9]{1,12}$/i, '');
    if (stem.length < 24) return false;
    if (/^[A-Fa-f0-9]{32,}$/.test(stem)) return true;
    return /^[A-Za-z0-9_-]{24,}$/.test(stem)
      && /[A-Za-z]/.test(stem)
      && /[0-9]/.test(stem);
  });
}

function safeRemoteDirtPath(value) {
  const candidate = String(value ?? '').trim().replace(/\\/g, '/');
  if (!candidate || candidate.length > REMOTE_DIRT_SAMPLE_PATH_MAX) return '';
  if (candidate.startsWith('/') || candidate.includes(':') || candidate.includes('..') || candidate.includes('//')) return '';
  if (!SAFE_REMOTE_DIRT_PATH.test(candidate)) return '';
  if (
    TOKEN_SHAPED_PATH.test(candidate)
    || AWS_ACCESS_KEY_SHAPED_PATH.test(candidate)
    || JWT_SHAPED_PATH.test(candidate)
    || hasHighEntropyTokenShapedComponent(candidate)
  ) return '';
  return candidate;
}

export function buildRemoteDirtBlockerSummary(dirt = {}) {
  const trackedSource = Array.isArray(dirt.trackedSource) ? dirt.trackedSource : [];
  const untrackedSource = Array.isArray(dirt.untrackedSource) ? dirt.untrackedSource : [];
  const unknownCount = Array.isArray(dirt.unknown) ? dirt.unknown.length : 0;
  const runtimeOnlyCount = Array.isArray(dirt.runtimeOnly) ? dirt.runtimeOnly.length : 0;
  const generatedSourceCount = Array.isArray(dirt.generatedSource) ? dirt.generatedSource.length : 0;
  const samples = [];
  let hiddenBlockingCount = 0;
  for (const [kind, values] of [['tracked', trackedSource], ['untracked', untrackedSource]]) {
    for (const value of values) {
      const safePath = safeRemoteDirtPath(value);
      if (!safePath || samples.length >= REMOTE_DIRT_SAMPLE_LIMIT) hiddenBlockingCount += 1;
      else samples.push(`${kind}:${safePath}`);
    }
  }
  const base = 'Resolve or preserve source dirt outside unattended sync.';
  const compactHiddenBlockingCount = hiddenBlockingCount + samples.length;
  const compact = `${base} tracked=${trackedSource.length}; untracked=${untrackedSource.length}; hidden=${compactHiddenBlockingCount}; unknown=${unknownCount}; runtime=${runtimeOnlyCount}; generated=${generatedSourceCount}; samplesRedacted=true`;
  if (samples.length === 0 && hiddenBlockingCount > 0) {
    return compact.length <= REMOTE_DIRT_SUMMARY_MAX ? compact : `${base} diagnosticSamplesRedacted=true`;
  }
  const details = [];
  if (samples.length) details.push(`blockingSamples=[${samples.join('|')}]`);
  if (hiddenBlockingCount) details.push(`hiddenBlockingCount=${hiddenBlockingCount}`);
  if (unknownCount) details.push(`unknownCount=${unknownCount}`);
  if (runtimeOnlyCount) details.push(`runtimeOnlyCount=${runtimeOnlyCount}`);
  if (generatedSourceCount) details.push(`generatedSourceCount=${generatedSourceCount}`);
  const detailed = details.length ? `${base} ${details.join('; ')}` : base;
  if (detailed.length <= REMOTE_DIRT_SUMMARY_MAX) return detailed;
  return compact.length <= REMOTE_DIRT_SUMMARY_MAX ? compact : `${base} diagnosticSamplesRedacted=true`;
}

function remoteMatches(remoteUrl) {
  const candidate = String(remoteUrl ?? '').trim();
  return CANONICAL_REMOTE_PATTERNS.some((pattern) => pattern.test(candidate));
}

function isObservedCommitSha(value) {
  return OBSERVED_COMMIT_SHA.test(String(value ?? '').trim());
}

export function evaluateSyncPolicy(facts) {
  const dirt = classifyDirt(facts.statusLines ?? [], facts);
  const blocked = (classification, exactNextAction) => ({
    classification,
    dirt,
    operatorNeeded: true,
    exactNextAction,
    performsGitMutation: false,
    performsShellExecution: false,
  });
  if (facts.currentBranch !== CANONICAL_SYNC_CONTRACT.branch) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_NON_MAIN_BRANCH, 'Return canonical checkout to main before sync.');
  if (!remoteMatches(facts.originUrl)) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_REMOTE_MISMATCH, 'Fix origin to the canonical GitHub repository before sync.');
  if (dirt.blocksSync) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_DIRTY_SOURCE, buildRemoteDirtBlockerSummary(dirt));
  if (facts.fetchOk === false) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_FETCH_FAILED, 'Investigate fetch failure without mutating local source.');
  if (!isObservedCommitSha(facts.localHead) || !isObservedCommitSha(facts.remoteHead)) {
    return blocked(SYNC_CLASSIFICATIONS.BLOCKED_HEAD_PROOF_MISSING, 'Collect concrete local and origin/main commit SHAs before classifying sync state.');
  }
  if (facts.localHead === facts.remoteHead) return { classification: SYNC_CLASSIFICATIONS.SYNC_NO_CHANGE, dirt, operatorNeeded: false, exactNextAction: 'No source update required.', performsGitMutation: false, performsShellExecution: false };
  if (facts.mergeBase !== facts.localHead) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_DIVERGED_HISTORY, 'Operator must resolve non-fast-forward history.');
  if (facts.mergeAttempted && facts.mergeOk === false) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_FAST_FORWARD_FAILED, 'Inspect failed git merge --ff-only origin/main.');
  if (facts.applied) {
    if (facts.localHeadAfter !== facts.remoteHead || facts.localHeadBefore !== facts.localHead) throw new Error('Applied receipt requires exact before/remote/after correlation');
    if (!facts.exactHeadProofOk) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_RUNTIME_PROOF_FAILED, 'Run exact-head proof before reporting completion.');
    if (facts.postSyncRefreshRequired && !facts.postSyncRefreshOk) return blocked(SYNC_CLASSIFICATIONS.BLOCKED_POST_SYNC_REFRESH_REQUIRED, 'Run allowlisted post-sync refresh plan.');
    return { classification: SYNC_CLASSIFICATIONS.SYNC_FAST_FORWARD_APPLIED, dirt, operatorNeeded: false, exactNextAction: 'Publish receipt with exact-head proof refs.', performsGitMutation: true, performsShellExecution: false };
  }
  return { classification: SYNC_CLASSIFICATIONS.SYNC_FAST_FORWARD_READY, dirt, operatorNeeded: false, exactNextAction: 'Run fixed git merge --ff-only origin/main after approval gate.', performsGitMutation: true, performsShellExecution: false };
}

function boundedRecord(kind, evaluation, heads = {}, proofRefs = []) {
  const dirt = evaluation.dirt || {};
  return Object.freeze({
    kind,
    workspaceLocation: 'shared-agent-workspace-external-to-repo',
    localHeadBefore: heads.localHeadBefore ?? heads.localHead ?? null,
    remoteHeadObserved: heads.remoteHeadObserved ?? heads.remoteHead ?? null,
    localHeadAfter: heads.localHeadAfter ?? null,
    classification: evaluation.classification,
    dirtClassification: Object.freeze({
      trackedSourceCount: Array.isArray(dirt.trackedSource) ? dirt.trackedSource.length : 0,
      untrackedSourceCount: Array.isArray(dirt.untrackedSource) ? dirt.untrackedSource.length : 0,
      runtimeOnlyCount: Array.isArray(dirt.runtimeOnly) ? dirt.runtimeOnly.length : 0,
      generatedSourceCount: Array.isArray(dirt.generatedSource) ? dirt.generatedSource.length : 0,
      unknownCount: Array.isArray(dirt.unknown) ? dirt.unknown.length : 0,
      blocksSync: dirt.blocksSync === true,
      pathValuesPublished: false,
      sanitizedBlockingSamplesPublished: evaluation.classification === SYNC_CLASSIFICATIONS.BLOCKED_DIRTY_SOURCE
        && String(evaluation.exactNextAction || '').includes('blockingSamples=['),
    }),
    operatorNeeded: evaluation.operatorNeeded,
    exactNextAction: evaluation.exactNextAction,
    performsGitMutation: evaluation.performsGitMutation,
    performsShellExecution: false,
    proofRefs,
  });
}

export const buildSharedWorkspaceHeartbeat = (evaluation, heads, proofRefs) => boundedRecord('battle-bridge-github-sync-heartbeat', evaluation, heads, proofRefs);
export const buildSharedWorkspacePlan = (evaluation, heads, proofRefs) => boundedRecord('battle-bridge-github-sync-plan', evaluation, heads, proofRefs);
export const buildSharedWorkspaceBlocker = (evaluation, heads, proofRefs) => boundedRecord('battle-bridge-github-sync-blocker', evaluation, heads, proofRefs);
export const buildSharedWorkspaceReceipt = (evaluation, heads, proofRefs) => boundedRecord('battle-bridge-github-sync-receipt', evaluation, heads, proofRefs);

// Refresh debt belongs to the existing sync and refresh owners. These helpers
// only interpret their records; they perform no IO and grant no native action.
export const POST_SYNC_REFRESH_DEBT_SCHEMA = 'stephanos.post-sync-refresh-debt.v1';
export const POST_SYNC_SOVEREIGN_RELAY_PROOF_SCHEMA = 'stephanos.post-sync-sovereign-relay-proof.v1';
export const POST_SYNC_SOVEREIGN_RELAY_OBSERVATION_SCHEMA = 'stephanos.post-sync-sovereign-relay-observation.v1';
const SOVEREIGN_RELAY_PROOF_KEYS = Object.freeze(['schemaVersion', 'watchdogSucceeded', 'healthy',
  'sourceHead', 'sourceHeadMatchesLive', 'processCount', 'heartbeatAgeSeconds', 'blocker']);
const SOVEREIGN_RELAY_OBSERVATION_KEYS = Object.freeze(['schemaVersion', 'watchdogSucceeded', 'healthy',
  'sourceHead', 'sourceHeadMatchesLive', 'processCount', 'heartbeatAgeSeconds', 'blocker']);
const SOVEREIGN_RELAY_PUBLIC_BLOCKERS = Object.freeze(new Set([
  '',
  'SOVEREIGN_RELAY_DAEMON_NODE_MISSING',
  'SOVEREIGN_RELAY_DAEMON_NOT_HEALTHY',
  'SOVEREIGN_RELAY_DAEMON_SCRIPT_MISSING',
  'SOVEREIGN_RELAY_DAEMON_STALE_RECYCLE_FAILED',
  'SOVEREIGN_RELAY_DAEMON_START_FAILED',
  'SOVEREIGN_RELAY_LIVE_HEAD_UNPROVEN',
  'SOVEREIGN_RELAY_SOURCE_HEAD_MISSING',
  'SOVEREIGN_RELAY_SOURCE_HEAD_STALE',
  'SOVEREIGN_RELAY_STATUS_INVALID',
  'SOVEREIGN_RELAY_STATUS_MISSING',
]));

export function projectPostSyncSovereignRelayObservation(value, expectedHead = '') {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
    const keys = Reflect.ownKeys(value), descriptors = Object.getOwnPropertyDescriptors(value);
    if (keys.length !== SOVEREIGN_RELAY_OBSERVATION_KEYS.length
      || keys.some(key => !SOVEREIGN_RELAY_OBSERVATION_KEYS.includes(key)
        || !Object.hasOwn(descriptors[key], 'value'))) return null;
    const sourceHead = typeof value.sourceHead === 'string' ? value.sourceHead : '';
    const blocker = typeof value.blocker === 'string' && SOVEREIGN_RELAY_PUBLIC_BLOCKERS.has(value.blocker)
      ? value.blocker : null;
    const heartbeatAgeSeconds = value.heartbeatAgeSeconds === null
      ? null : Number.isSafeInteger(value.heartbeatAgeSeconds) && value.heartbeatAgeSeconds >= 0
        && value.heartbeatAgeSeconds <= 86400 ? value.heartbeatAgeSeconds : undefined;
    if (value.schemaVersion !== POST_SYNC_SOVEREIGN_RELAY_OBSERVATION_SCHEMA
      || typeof value.watchdogSucceeded !== 'boolean' || typeof value.healthy !== 'boolean'
      || (sourceHead !== '' && !/^[a-f0-9]{40}$/.test(sourceHead))
      || typeof value.sourceHeadMatchesLive !== 'boolean'
      || !Number.isSafeInteger(value.processCount) || value.processCount < 0 || value.processCount > 32
      || heartbeatAgeSeconds === undefined
      || blocker === null
      || (expectedHead && !/^[a-f0-9]{40}$/.test(expectedHead))) return null;
    return Object.freeze({
      schemaVersion: POST_SYNC_SOVEREIGN_RELAY_OBSERVATION_SCHEMA,
      watchdogSucceeded: value.watchdogSucceeded,
      healthy: value.healthy,
      sourceHead,
      sourceHeadMatchesLive: value.sourceHeadMatchesLive,
      processCount: value.processCount,
      heartbeatAgeSeconds,
      blocker,
    });
  } catch { return null; }
}

// Shared by fresh refresh execution and every retained-debt consumer. Keep this
// pure proof contract in the existing runtime closure; importing the coordinator
// here would add a new fixed-runtime source dependency.
// This is the watchdog's source-epoch receipt, not loaded-byte or OS attestation.
export function projectPostSyncSovereignRelayProof(value, expectedHead) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
    const keys = Reflect.ownKeys(value), descriptors = Object.getOwnPropertyDescriptors(value);
    if (keys.length !== SOVEREIGN_RELAY_PROOF_KEYS.length
      || keys.some(key => !SOVEREIGN_RELAY_PROOF_KEYS.includes(key) || !Object.hasOwn(descriptors[key], 'value'))) return null;
    if (value.schemaVersion !== POST_SYNC_SOVEREIGN_RELAY_PROOF_SCHEMA
      || value.watchdogSucceeded !== true || value.healthy !== true
      || typeof value.sourceHead !== 'string' || !/^[a-f0-9]{40}$/.test(value.sourceHead)
      || value.sourceHead !== expectedHead || value.sourceHeadMatchesLive !== true
      || value.processCount !== 1 || !Number.isSafeInteger(value.heartbeatAgeSeconds)
      || value.heartbeatAgeSeconds < 0 || value.heartbeatAgeSeconds > 30 || value.blocker !== '') return null;
    return Object.freeze(Object.fromEntries(SOVEREIGN_RELAY_PROOF_KEYS.map(key => [key, value[key]])));
  } catch { return null; }
}

// Evidence comes only from the existing watchdog's observed lifecycle. This
// bounded projection is a source-epoch receipt, not native loaded-byte attestation.
export const POST_SYNC_GOVERNOR_PROOF_SCHEMA = 'stephanos.post-sync-governor-proof.v1';
const GOVERNOR_PROOF_KEYS = Object.freeze(['schemaVersion', 'watchdogSucceeded', 'normalOperatorObserved',
  'healthy', 'inventoryComplete', 'processCount', 'identityVerified', 'progressVerified',
  'currentSourceVerified', 'sourceHead', 'sourceHeadMatchesLive', 'sourceSha256', 'blocker']);
export function projectPostSyncGovernorProof(value, expectedHead) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) || nodeTypes.isProxy(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
    const keys = Reflect.ownKeys(value), descriptors = Object.getOwnPropertyDescriptors(value);
    if (keys.length !== GOVERNOR_PROOF_KEYS.length || keys.some(key => !GOVERNOR_PROOF_KEYS.includes(key)
      || !Object.hasOwn(descriptors[key], 'value'))) return null;
    const data = Object.fromEntries(keys.map(key => [key, descriptors[key].value]));
    if (data.schemaVersion !== POST_SYNC_GOVERNOR_PROOF_SCHEMA
      || ['watchdogSucceeded', 'normalOperatorObserved', 'healthy', 'inventoryComplete', 'identityVerified',
        'progressVerified', 'currentSourceVerified', 'sourceHeadMatchesLive'].some(key => data[key] !== true)
      || data.processCount !== 1 || typeof expectedHead !== 'string' || !/^[a-f0-9]{40}$/.test(expectedHead)
      || data.sourceHead !== expectedHead || typeof data.sourceSha256 !== 'string'
      || !/^[a-f0-9]{64}$/.test(data.sourceSha256) || data.blocker !== '') return null;
    return Object.freeze(Object.fromEntries(GOVERNOR_PROOF_KEYS.map(key => [key, data[key]])));
  } catch { return null; }
}

// Unlike missing legacy Relay metadata, missing Governor metadata does not imply
// a Governor obligation. Only its changed path or a retained scoped flag does.
function governorRequirement(value, targetIds) {
  if (value !== undefined && typeof value !== 'boolean') return null;
  return value === true && !targetIds.includes('sovereign-commander') ? null : value === true;
}
function completionGovernorBinding(completion) {
  const required = governorRequirement(completion.governorRefreshRequired, completion.targetIds);
  const hasProof = Object.hasOwn(completion, 'governorProof');
  const proof = hasProof ? projectPostSyncGovernorProof(completion.governorProof, completion.afterHead) : null;
  if (required === null || (hasProof && (!proof || !completion.targetIds.includes('sovereign-commander')))
    || (required && !proof)) return debtFailure('PENDING_POST_SYNC_GOVERNOR_COMPLETION_UNPROVEN');
  return Object.freeze({ ok: true, ...(required ? { governorRefreshRequired: true } : {}),
    ...(proof ? { governorProof: proof } : {}) });
}

const REFRESH_TARGETS = Object.freeze([
  'stephanos-ui-4173', 'stephanos-backend-8787', 'vr-capability-atlas-browser-proof',
  'mission-orchestrator-worker', 'github-command-mailbox', 'sovereign-commander', 'natural-reload',
]);
const REFRESH_MAX_SPANS = 4;
const debtFailure = blocker => Object.freeze({ ok: false, blocker });
const debtHead = value => typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : '';
const debtObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const targetSetValid = value => Array.isArray(value) && value.length <= REFRESH_TARGETS.length
  && new Set(value).size === value.length && value.every(id => REFRESH_TARGETS.includes(id));

function refreshSpan(value) {
  const beforeHead = debtHead(value?.beforeHead), afterHead = debtHead(value?.afterHead);
  return beforeHead && afterHead && beforeHead !== afterHead ? Object.freeze({ beforeHead, afterHead }) : null;
}

// Missing legacy Commander metadata means an unknown relay obligation, never
// an explicit non-relay classification. New writers always retain the boolean.
function relayRequirement(value, targetIds) {
  if (value !== undefined && typeof value !== 'boolean') return null;
  const required = value === undefined ? targetIds.includes('sovereign-commander') : value;
  return required && !targetIds.includes('sovereign-commander') ? null : required;
}

function completionRelayBinding(completion) {
  const hasCommander = completion.targetIds.includes('sovereign-commander');
  const flag = completion.sovereignRelayRefreshRequired;
  if (!hasCommander && Object.hasOwn(completion, 'sovereignRelayProof')) return debtFailure('PENDING_POST_SYNC_RELAY_COMPLETION_UNPROVEN');
  if (hasCommander && flag === undefined) {
    return Object.hasOwn(completion, 'sovereignRelayProof') ? debtFailure('PENDING_POST_SYNC_RELAY_COMPLETION_UNPROVEN')
      : Object.freeze({ ok: false, legacyCommanderCompletion: true, blocker: 'PENDING_POST_SYNC_RELAY_COMPLETION_LEGACY' });
  }
  if (relayRequirement(flag, completion.targetIds) === null) return debtFailure('PENDING_POST_SYNC_RELAY_COMPLETION_UNPROVEN');
  const proof = Object.hasOwn(completion, 'sovereignRelayProof')
    ? projectPostSyncSovereignRelayProof(completion.sovereignRelayProof, completion.afterHead) : null;
  if ((Object.hasOwn(completion, 'sovereignRelayProof') && !proof) || (flag === true && !proof)) {
    return debtFailure('PENDING_POST_SYNC_RELAY_COMPLETION_UNPROVEN');
  }
  return Object.freeze({ ok: true, sovereignRelayRefreshRequired: flag === true,
    ...(proof ? { sovereignRelayProof: proof } : {}) });
}

export function pendingPostSyncRefreshDebt(spans = [], requiredTargetIds = [], blocker = '', {
  sovereignRelayRefreshRequired, governorRefreshRequired = false, spatialAdoptionRequired = false,
} = {}) {
  const normalized = Array.isArray(spans) ? spans.map(refreshSpan) : [];
  const unique = [...new Map(normalized.filter(Boolean).map(span => [`${span.beforeHead}:${span.afterHead}`, span])).values()];
  const relayRequired = targetSetValid(requiredTargetIds) ? relayRequirement(sovereignRelayRefreshRequired, requiredTargetIds) : null;
  const governorRequired = targetSetValid(requiredTargetIds) ? governorRequirement(governorRefreshRequired, requiredTargetIds) : null;
  if (governorRequired === null || !Array.isArray(spans) || normalized.some(span => !span) || unique.length > REFRESH_MAX_SPANS || !targetSetValid(requiredTargetIds) || relayRequired === null
    || typeof spatialAdoptionRequired !== 'boolean' || (spatialAdoptionRequired && !unique.length)) {
    return Object.freeze({ schemaVersion: POST_SYNC_REFRESH_DEBT_SCHEMA, state: 'HELD', blocker: 'PENDING_POST_SYNC_DEBT_INVALID', spans: [], requiredTargetIds: [] });
  }
  if (blocker) return Object.freeze({ schemaVersion: POST_SYNC_REFRESH_DEBT_SCHEMA, state: 'HELD', blocker: 'PENDING_POST_SYNC_EVIDENCE_INVALID', spans: unique, requiredTargetIds: [...requiredTargetIds] });
  return unique.length ? Object.freeze({ schemaVersion: POST_SYNC_REFRESH_DEBT_SCHEMA, state: 'PENDING', spans: unique,
    requiredTargetIds: [...requiredTargetIds], sovereignRelayRefreshRequired: relayRequired,
    ...(governorRequired ? { governorRefreshRequired: true } : {}),
    ...(spatialAdoptionRequired ? { spatialAdoptionRequired: true } : {}) }) : null;
}

function recordOwner(record, statusId) {
  return debtObject(record) && record.schemaVersion === 'shared-agent-workspace-record.v1'
    && record.kind === 'stephanos.shared_workspace.status' && record.statusId === statusId;
}

// Reader release receipt authority is not commissioned. Refuse only the reserved
// reader obligation fields at legacy settlement boundaries; never interpret a
// caller-shaped claim as a completion, publish its values or grant authority.
export function hasUnqualifiedReaderRefreshEvidenceV1(value) {
  if (value === null || typeof value !== 'object') return false;
  if (nodeTypes.isProxy(value)) return true;
  try {
    const fields = Object.getOwnPropertyDescriptors(value);
    return ['readerDebt', 'readerDebtRequired', 'readerSourceInstall'].some(key => Object.hasOwn(fields, key));
  } catch { return true; }
}
const readerRefreshHeld = () => debtFailure('PENDING_POST_SYNC_READER_OBLIGATION_UNQUALIFIED');

export function inspectPendingPostSyncRefreshDebt(retained) {
  if (hasUnqualifiedReaderRefreshEvidenceV1(retained)) return readerRefreshHeld();
  if (retained === null || retained === undefined) return Object.freeze({ ok: true, spans: [], requiredTargetIds: [], sovereignRelayRefreshRequired: false });
  if (!debtObject(retained) || retained.schemaVersion !== POST_SYNC_REFRESH_DEBT_SCHEMA
    || retained.state !== 'PENDING' || !Array.isArray(retained.spans) || !retained.spans.length
    || retained.spans.length > REFRESH_MAX_SPANS || !retained.spans.every(refreshSpan)
    || !targetSetValid(retained.requiredTargetIds)
    || (retained.spatialAdoptionRequired !== undefined && typeof retained.spatialAdoptionRequired !== 'boolean')) return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  const sovereignRelayRefreshRequired = relayRequirement(retained.sovereignRelayRefreshRequired, retained.requiredTargetIds);
  const governorRefreshRequired = governorRequirement(retained.governorRefreshRequired, retained.requiredTargetIds);
  if (governorRefreshRequired === null || sovereignRelayRefreshRequired === null) return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  return Object.freeze({ ok: true, spans: retained.spans.map(refreshSpan), requiredTargetIds: [...retained.requiredTargetIds], sovereignRelayRefreshRequired,
    ...(governorRefreshRequired ? { governorRefreshRequired: true } : {}),
    ...(retained.spatialAdoptionRequired === true ? { spatialAdoptionRequired: true } : {}) });
}

export function inspectPostSyncRefreshCompletion(record) {
  if (hasUnqualifiedReaderRefreshEvidenceV1(record)) return readerRefreshHeld();
  const span = refreshSpan(record);
  if (!span || record?.phase !== 'complete' || record.finalVerdict !== 'POST_SYNC_RUNTIME_REFRESH_PASS'
    || record.exactHeadProofOk !== true || record.blocker !== '' || !targetSetValid(record.targetIds)
    || !Array.isArray(record.resultTargets) || record.resultTargets.length !== record.targetIds.length
    || record.pluginHostActivationRequired !== false
    || (record.spatialAdoptionRequired !== undefined && record.spatialAdoptionRequired !== false)
    || (record.spatialAdoptionPathCount !== undefined && record.spatialAdoptionPathCount !== 0)) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
  for (const key of ['changedPathCount', 'noRuntimePathCount', 'unknownPathCount', 'unsafePathCount', 'openClawPathCount']) {
    if (!Number.isSafeInteger(record[key]) || record[key] < 0) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
  }
  const openClawAdoption = projectPostSyncOpenClawAdoptionProof(record.openClawAdoptionProof, span.afterHead,
    { pathCount: record.openClawPathCount, pathSetSha256: record.openClawPathSetSha256 });
  if ((record.openClawPathCount > 0 && !openClawAdoption)
    || (!record.openClawPathCount && Object.hasOwn(record, 'openClawPathSetSha256'))
    || (Object.hasOwn(record, 'openClawAdoptionProof') && !openClawAdoption)) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
  if (record.unknownPathCount || record.unsafePathCount
    || record.noRuntimePathCount > record.changedPathCount) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
  const resultIds = record.resultTargets.map(result => result?.targetId);
  if (!targetSetValid(resultIds) || record.targetIds.some(id => !resultIds.includes(id))
    || record.resultTargets.some(result => result.ok !== true || result.exactHeadProofOk !== true
      || debtHead(result.sourceHead) !== span.afterHead || result.blocker !== '')) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
  const noRuntime = record.classification === 'NO_RUNTIME_REFRESH_REQUIRED' && !record.targetIds.length
    && record.changedPathCount === record.noRuntimePathCount;
  const refreshed = record.classification === 'REFRESH_COMPLETE' && (record.targetIds.length > 0 || openClawAdoption)
    && (record.changedPathCount > record.noRuntimePathCount || record.sovereignRelayRefreshRequired === true || record.governorRefreshRequired === true);
  if (!noRuntime && !refreshed) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
  const commander = record.resultTargets.find(row => row.targetId === 'sovereign-commander');
  const binding = completionRelayBinding({ ...span, targetIds: record.targetIds,
    ...(Object.hasOwn(record, 'sovereignRelayRefreshRequired') ? { sovereignRelayRefreshRequired: record.sovereignRelayRefreshRequired } : {}),
    ...(commander && Object.hasOwn(commander, 'sovereignRelayProof') ? { sovereignRelayProof: commander.sovereignRelayProof } : {}),
  });
  const governorBinding = completionGovernorBinding({ ...span, targetIds: record.targetIds,
    ...(Object.hasOwn(record, 'governorRefreshRequired') ? { governorRefreshRequired: record.governorRefreshRequired } : {}),
    ...(commander && Object.hasOwn(commander, 'governorProof') ? { governorProof: commander.governorProof } : {}),
  });
  if (!governorBinding.ok) return governorBinding;
  if (!binding.ok) return binding.legacyCommanderCompletion
    ? Object.freeze({ ...binding, ...span, targetIds: [...record.targetIds],
      ...(governorBinding.governorRefreshRequired ? { governorRefreshRequired: true } : {}),
    }) : binding;
  return Object.freeze({ ok: true, ...span, targetIds: [...record.targetIds],
    sovereignRelayRefreshRequired: binding.sovereignRelayRefreshRequired,
    ...(governorBinding.governorRefreshRequired ? { governorRefreshRequired: true } : {}),
    ...(governorBinding.governorProof ? { governorProof: governorBinding.governorProof } : {}),
    ...(binding.sovereignRelayProof ? { sovereignRelayProof: binding.sovereignRelayProof } : {}) });
}

export function collectPostSyncRefreshDebt({ syncRecord = null, refreshRecord = null } = {}) {
  if (hasUnqualifiedReaderRefreshEvidenceV1(syncRecord) || hasUnqualifiedReaderRefreshEvidenceV1(refreshRecord)) return readerRefreshHeld();
  const spans = [], targets = new Set();
  let sovereignRelayRefreshRequired = false;
  let governorRefreshRequired = false;
  let spatialAdoptionRequired = false;
  if (syncRecord !== null) {
    if (!recordOwner(syncRecord, 'battle-bridge-github-sync-current') || !Object.values(SYNC_CLASSIFICATIONS).includes(syncRecord.classification)) return debtFailure('PENDING_POST_SYNC_SYNC_RECORD_INVALID');
    const retained = syncRecord.pendingRefresh;
    if (retained !== undefined && retained !== null) {
      const inspected = inspectPendingPostSyncRefreshDebt(retained);
      if (!inspected.ok) return inspected;
      spans.push(...inspected.spans);
      inspected.requiredTargetIds.forEach(id => targets.add(id));
      sovereignRelayRefreshRequired ||= inspected.sovereignRelayRefreshRequired;
      governorRefreshRequired ||= inspected.governorRefreshRequired === true;
      spatialAdoptionRequired ||= inspected.spatialAdoptionRequired === true;
    }
    if (syncRecord.classification === 'BLOCKED_POST_SYNC_REFRESH_REQUIRED') {
      const legacy = refreshSpan({ beforeHead: syncRecord.localHeadBefore, afterHead: syncRecord.localHeadAfter || syncRecord.remoteHeadObserved });
      if (!legacy) return debtFailure('PENDING_POST_SYNC_HEADS_INVALID');
      spans.push(legacy);
    }
  }
  let completion = null;
  if (refreshRecord !== null) {
    if (!recordOwner(refreshRecord, 'post-sync-runtime-refresh-current') || !refreshSpan(refreshRecord)
      || typeof refreshRecord.phase !== 'string' || !/^(?:plan|blocked|complete|checkpoint-[1-7])$/.test(refreshRecord.phase)
      || !targetSetValid(refreshRecord.targetIds)
      || (refreshRecord.spatialAdoptionRequired !== undefined && typeof refreshRecord.spatialAdoptionRequired !== 'boolean')
      || (refreshRecord.spatialAdoptionPathCount !== undefined
        && (!Number.isSafeInteger(refreshRecord.spatialAdoptionPathCount) || refreshRecord.spatialAdoptionPathCount < 0
          || refreshRecord.spatialAdoptionPathCount > 2
          || (refreshRecord.spatialAdoptionPathCount > 0 && refreshRecord.spatialAdoptionRequired !== true)))
      || (refreshRecord.classification === 'BLOCKED_SPATIAL_ADOPTION_REQUIRED' && refreshRecord.spatialAdoptionRequired !== true)) return debtFailure('PENDING_POST_SYNC_RUNTIME_RECORD_INVALID');
    if (refreshRecord.phase === 'complete') {
      const inspected = inspectPostSyncRefreshCompletion(refreshRecord);
      if (!inspected.ok && !inspected.legacyCommanderCompletion) return inspected;
      if (inspected.legacyCommanderCompletion) {
        // Only a fully validated old completion envelope reaches this narrow
        // migration. Preserve its own span/targets for the existing owner to
        // re-observe; malformed or contradictory records remain held.
        spans.push(refreshSpan(inspected));
        inspected.targetIds.forEach(id => targets.add(id));
        sovereignRelayRefreshRequired = true;
        governorRefreshRequired ||= inspected.governorRefreshRequired === true;
      } else completion = inspected;
    } else {
      if (!['NO_RUNTIME_REFRESH_REQUIRED', 'REFRESH_READY', 'REFRESH_COMPLETE', 'APPROVAL_REQUIRED_OPENCLAW', 'BLOCKED_SPATIAL_ADOPTION_REQUIRED',
        'BLOCKED_UNSAFE_CHANGED_PATH', 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH', 'BLOCKED_REFRESH_FAILED'].includes(refreshRecord.classification)
        || refreshRecord.finalVerdict !== 'POST_SYNC_RUNTIME_REFRESH_BLOCKED' || refreshRecord.exactHeadProofOk !== false
        || typeof refreshRecord.blocker !== 'string' || refreshRecord.blocker.length > 240
        || !Array.isArray(refreshRecord.resultTargets) || !targetSetValid(refreshRecord.resultTargets.map(result => result?.targetId))
        || typeof refreshRecord.pluginHostActivationRequired !== 'boolean'
        || ['changedPathCount', 'noRuntimePathCount', 'unknownPathCount', 'unsafePathCount', 'openClawPathCount'].some(key => !Number.isSafeInteger(refreshRecord[key]) || refreshRecord[key] < 0)
        || refreshRecord.noRuntimePathCount > refreshRecord.changedPathCount
        || refreshRecord.resultTargets.some(result => !refreshRecord.targetIds.includes(result.targetId)
          || typeof result.ok !== 'boolean' || typeof result.exactHeadProofOk !== 'boolean'
          || typeof result.blocker !== 'string' || result.blocker.length > 240
          || (result.sourceHead !== '' && !debtHead(result.sourceHead)))) return debtFailure('PENDING_POST_SYNC_RUNTIME_RECORD_INVALID');
      spans.push(refreshSpan(refreshRecord));
      refreshRecord.targetIds.forEach(id => targets.add(id));
      const required = relayRequirement(refreshRecord.sovereignRelayRefreshRequired, refreshRecord.targetIds);
      if (required === null) return debtFailure('PENDING_POST_SYNC_RUNTIME_RECORD_INVALID');
      const governorRequired = governorRequirement(refreshRecord.governorRefreshRequired, refreshRecord.targetIds);
      if (governorRequired === null) return debtFailure('PENDING_POST_SYNC_RUNTIME_RECORD_INVALID');
      governorRefreshRequired ||= governorRequired;
      sovereignRelayRefreshRequired ||= required;
      spatialAdoptionRequired ||= refreshRecord.spatialAdoptionRequired === true;
    }
  }
  const requiredTargetIds = REFRESH_TARGETS.filter(id => targets.has(id));
  const pending = pendingPostSyncRefreshDebt(spans, requiredTargetIds, '', { sovereignRelayRefreshRequired, governorRefreshRequired, spatialAdoptionRequired });
  if (pending?.state === 'HELD') return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  return Object.freeze({ ok: true, spans: pending?.spans || [], requiredTargetIds, sovereignRelayRefreshRequired, completion,
    ...(governorRefreshRequired ? { governorRefreshRequired: true } : {}),
    ...(spatialAdoptionRequired ? { spatialAdoptionRequired: true } : {}) });
}

export function resolvePostSyncRefreshDebt(input = {}) {
  if (hasUnqualifiedReaderRefreshEvidenceV1(input)) return readerRefreshHeld();
  let { spans = [], requestedSpans = [], requiredTargetIds = [], completion = null,
    sovereignRelayRefreshRequired, governorRefreshRequired = false, spatialAdoptionRequired = false, currentHead = '', requireCurrentCoverage = true, isAncestor } = input;
  if (hasUnqualifiedReaderRefreshEvidenceV1(completion)) return readerRefreshHeld();
  if (!Array.isArray(spans) || !Array.isArray(requestedSpans) || !targetSetValid(requiredTargetIds)) return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  let relayRequired = relayRequirement(sovereignRelayRefreshRequired, requiredTargetIds);
  let governorRequired = governorRequirement(governorRefreshRequired, requiredTargetIds);
  if (governorRequired === null || relayRequired === null || typeof spatialAdoptionRequired !== 'boolean') return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  if (completion) {
    const span = refreshSpan(completion);
    if (!span || completion.ok !== true || !targetSetValid(completion.targetIds)
      || (completion.spatialAdoptionRequired !== undefined && completion.spatialAdoptionRequired !== false)
      || (completion.spatialAdoptionPathCount !== undefined && completion.spatialAdoptionPathCount !== 0)) return debtFailure('PENDING_POST_SYNC_COMPLETION_UNPROVEN');
    const binding = completionRelayBinding({ ...completion, ...span });
    const governorBinding = completionGovernorBinding({ ...completion, ...span });
    if (!governorBinding.ok) return governorBinding;
    if (!binding.ok && !binding.legacyCommanderCompletion) return binding;
    if (binding.legacyCommanderCompletion) {
      spans = [...spans, span];
      requiredTargetIds = REFRESH_TARGETS.filter(id => requiredTargetIds.includes(id) || completion.targetIds.includes(id));
      relayRequired = true;
      governorRequired ||= governorBinding.governorRefreshRequired === true;
      completion = null;
    } else completion = Object.freeze({ ok: true, ...span, targetIds: [...completion.targetIds],
      sovereignRelayRefreshRequired: binding.sovereignRelayRefreshRequired,
      ...(governorBinding.governorRefreshRequired ? { governorRefreshRequired: true } : {}),
      ...(governorBinding.governorProof ? { governorProof: governorBinding.governorProof } : {}),
      ...(binding.sovereignRelayProof ? { sovereignRelayProof: binding.sovereignRelayProof } : {}) });
  }
  const pending = pendingPostSyncRefreshDebt([...spans, ...requestedSpans], requiredTargetIds, '', {
    sovereignRelayRefreshRequired: relayRequired, governorRefreshRequired: governorRequired, spatialAdoptionRequired,
  });
  if (pending?.state === 'HELD') return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  const uniqueSpans = pending?.spans || [];
  if (!uniqueSpans.length && !completion) return Object.freeze({ ok: true, debt: null, discharged: false });
  const current = debtHead(currentHead);
  if (!current) return debtFailure('PENDING_POST_SYNC_CURRENT_HEAD_INVALID');
  const endpoints = [...new Set([...uniqueSpans.flatMap(span => [span.beforeHead, span.afterHead]),
    ...(completion ? [completion.beforeHead, completion.afterHead] : []), current])];
  if (endpoints.length > 11 || endpoints.some(head => !debtHead(head))) return debtFailure('PENDING_POST_SYNC_DEBT_INVALID');
  const cache = new Map();
  let calls = 0;
  const ancestor = (before, after) => {
    if (before === after) return true;
    const key = `${before}:${after}`;
    if (cache.has(key)) return cache.get(key);
    if (++calls > 64) throw new Error('PENDING_POST_SYNC_ANCESTRY_BUDGET_EXHAUSTED');
    const result = typeof isAncestor === 'function' ? isAncestor(before, after) : null;
    if (result?.ok !== true || typeof result.ancestor !== 'boolean') throw new Error('PENDING_POST_SYNC_ANCESTRY_UNPROVEN');
    cache.set(key, result.ancestor);
    return result.ancestor;
  };
  try {
    endpoints.sort((left, right) => {
      if (left === right) return 0;
      if (ancestor(left, right)) return -1;
      if (ancestor(right, left)) return 1;
      throw new Error('PENDING_POST_SYNC_SPANS_UNRELATED');
    });
    for (let index = 1; index < endpoints.length; index += 1) {
      if (!ancestor(endpoints[index - 1], endpoints[index])) return debtFailure('PENDING_POST_SYNC_SPANS_UNRELATED');
    }
    const position = head => endpoints.indexOf(head);
    if (uniqueSpans.some(span => position(span.beforeHead) >= position(span.afterHead))) return debtFailure('PENDING_POST_SYNC_SPAN_REVERSED');
    if (completion && (position(completion.beforeHead) >= position(completion.afterHead)
      || position(completion.afterHead) > position(current))) return debtFailure('PENDING_POST_SYNC_COMPLETION_HEAD_UNPROVEN');
    // No Spatial adoption verifier is admitted by this change. Generic target
    // success, a reverted net diff, or an older completion cannot pay this debt.
    const covered = (span, targets, requiresRelay = false, requiresGovernor = false) => Boolean(!spatialAdoptionRequired && completion && position(completion.beforeHead) <= position(span.beforeHead)
      && position(span.afterHead) <= position(completion.afterHead) && targets.every(id => completion.targetIds.includes(id))
      && (!requiresRelay || (completion.sovereignRelayRefreshRequired === true && completion.sovereignRelayProof))
      && (!requiresGovernor || (completion.governorRefreshRequired === true && completion.governorProof)));
    // Pay covered old spans before adding a newer source delta. Otherwise a
    // reverted file can disappear from the net old-before/new-after diff even
    // though a completed intermediate version is still loaded by its owner.
    const retained = spans.map(refreshSpan).filter(span => !covered(span, requiredTargetIds, relayRequired, governorRequired));
    // An unpaid relay obligation still needs the original owner at the newest
    // observed source. A generic or non-covering completion cannot trim a newer
    // requested span while leaving that owner pointed at an obsolete head.
    const retainedRelay = retained.length > 0 && relayRequired;
    const retainedObligation = retainedRelay || (retained.length > 0 && governorRequired) || (retained.length > 0 && spatialAdoptionRequired);
    const requested = requestedSpans.map(refreshSpan).filter(span => retainedObligation || !covered(span, []));
    const remaining = [...retained, ...requested];
    if (!remaining.length) return Object.freeze({ ok: true, debt: null, discharged: uniqueSpans.length > 0 });
    const beforeHead = endpoints[Math.min(...remaining.map(span => position(span.beforeHead)))];
    const afterHead = endpoints[Math.max(...remaining.map(span => position(span.afterHead)),
      ...(retainedObligation && completion ? [position(completion.afterHead)] : []))];
    if (requireCurrentCoverage && position(afterHead) > position(current)) return debtFailure('PENDING_POST_SYNC_RETAINED_HEAD_NOT_CURRENT');
    const targets = new Set(retained.length ? requiredTargetIds : []);
    let nextRelayRequired = retained.length > 0 && relayRequired;
    let nextGovernorRequired = retained.length > 0 && governorRequired;
    if (completion && position(beforeHead) < position(completion.afterHead) && position(completion.afterHead) <= position(afterHead)) {
      completion.targetIds.forEach(id => targets.add(id));
      nextRelayRequired ||= completion.sovereignRelayRefreshRequired;
      nextGovernorRequired ||= completion.governorRefreshRequired === true;
    }
    return Object.freeze({ ok: true, debt: Object.freeze({ beforeHead, afterHead,
      requiredTargetIds: REFRESH_TARGETS.filter(id => targets.has(id)), sovereignRelayRefreshRequired: nextRelayRequired,
      ...(nextGovernorRequired ? { governorRefreshRequired: true } : {}),
      ...(spatialAdoptionRequired ? { spatialAdoptionRequired: true } : {}) }), discharged: false });
  } catch (error) {
    return debtFailure(/^PENDING_POST_SYNC_[A-Z_]+$/.test(error?.message || '') ? error.message : 'PENDING_POST_SYNC_ANCESTRY_UNPROVEN');
  }
}
