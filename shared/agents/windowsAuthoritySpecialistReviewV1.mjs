import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { types } from 'node:util';

const BASE_PATH = './windowsAuthoritySpecialistReviewV1Base.mjs';
const LEGACY_ROUTER_PATH = './windowsAuthoritySpecialistReviewV1LegacyRouter.mjs';
const WSL2_PATH = './windowsAuthorityForgeWsl2PrerequisiteReviewV1.mjs';
const LIFEBOAT_PRINCIPAL_SID_PATH = './windowsAuthorityLifeboatPrincipalSidReviewV1.mjs';
const NATIVE_CAPACITY_PUBLISHER_PATH = './windowsAuthorityStephanosNativeCapacityPublisherReviewV1.mjs';
const STARFIELD_VR_SPLASH_PATH = './windowsAuthorityStarfieldVrSplashReviewV1.mjs';
const STARFIELD_VR_LAUNCHER_PATH = './windowsAuthorityStarfieldVrLauncherReviewV1.mjs';
const STARFIELD_VR_AER_OBSERVE_PATH = './windowsAuthorityStarfieldVrAerObserveReviewV1.mjs';
const MAILBOX_CADENCE_PATH = './windowsAuthorityMailboxCadenceReviewV1.mjs';
const IGNITION_CONVERGENCE_PATH = './windowsAuthorityIgnitionConvergenceReviewV1.mjs';
const MISSION_WORKER_CLEANUP_PATH = './windowsAuthorityMissionWorkerCleanupReviewV1.mjs';
const STEPHANOS_CORE_DAEMON_PATH = './windowsAuthorityStephanosCoreDaemonReviewV1.mjs';
const VR_RESOURCE_GOVERNOR_PATH = './windowsAuthorityVrResourceGovernorReviewV1.mjs';
const SOVEREIGN_FIXED_RUNTIME_PATH = './windowsAuthoritySovereignFixedRuntimeReviewV1.mjs';
const SOVEREIGN_REVIEWER_PROFILE_PATH = './windowsAuthoritySovereignReviewerProfileReviewV1.mjs';
const CANONICAL_MAILBOX_NATIVE_PATH = './windowsAuthorityCanonicalMailboxNativeEvidenceReviewV1.mjs';

const BASE_BLOB_SHA = 'b0d5a568b8d51e7a1343a05bdac72c910ea4037f';
const LEGACY_ROUTER_BLOB_SHA = '0bd8978f55ace41b6743fc3cc900575e4f0cdf8f';
const WSL2_BLOB_SHA = '492fb7cd3fa8d33cded13c97bba2a1041b029d30';
const LIFEBOAT_PRINCIPAL_SID_BLOB_SHA = '4aa91a912958f1baf637584a391bfd7f925797e8';
const NATIVE_CAPACITY_PUBLISHER_BLOB_SHA = '0b608e1f88d9a04e947f629a46f0cd2f6c2c331a';
const STARFIELD_VR_SPLASH_BLOB_SHA = '4f6ff4fc53748cbe2dc52b11885e6051b72fa48d';
const STARFIELD_VR_LAUNCHER_BLOB_SHA = '60c8bbca93dc9e2ddcb5f071a834d1afe72cb3de';
const STARFIELD_VR_AER_OBSERVE_BLOB_SHA = 'f66cc26ef865bb840522b16cbb53f830f9499838';
const MAILBOX_CADENCE_BLOB_SHA = 'd1319d542b219c786a36e8063f4080369f1f9a51';
const IGNITION_CONVERGENCE_BLOB_SHA = '8115a382c5c7b9a0bfe5611d4931fcbd969d1162';
const MISSION_WORKER_CLEANUP_BLOB_SHA = 'aba7123d16a26aa736ccd52be8e04ef2ecc4534e';
const STEPHANOS_CORE_DAEMON_BLOB_SHA = '074eab1b76e480f10c78d052188ba88764f4ad37';
const VR_RESOURCE_GOVERNOR_BLOB_SHA = 'facf85d88fe8b3369c08068980a31a2e1cf74771';
const SOVEREIGN_FIXED_RUNTIME_BLOB_SHA = 'c935439e0d45e6cdf9a90792c4f051b481de04f7';
const SOVEREIGN_REVIEWER_PROFILE_BLOB_SHA = '2882eaf285c6125a394670ed014028fbde8cebdb';
const CANONICAL_MAILBOX_NATIVE_BLOB_SHA = '1b103fda85c371a218f38f20fe5163ca3f5042bf';

// Keep the established switchboard proof vocabulary visible at the trusted
// composition boundary. The legacy router remains byte-pinned and supplies
// these older specialist routes unchanged; this wrapper only layers the two
// newly qualified children before that frozen fallback.
const MAILBOX_RECOVERY_GUARDIAN_BLOB_SHA = '70ea72980c29a4b69159ea44965b0d2af231cded';
const WORKER_WATCHDOG_BLOB_SHA = '148972def36e1af880f21876f4203f802c697ecb';
const MAILBOX_CADENCE_ROUTE = 'mailboxCadence.analyzeWindowsAuthorityMailboxCadenceReviewV1';
const MAILBOX_CADENCE_ROUTE_SEQUENCE = 'mailboxCadence.analyzeWindowsAuthorityMailboxCadenceReviewV1(input); if (mailboxCadenceResult.eligible) return mailboxCadenceResult;';
const MAILBOX_CADENCE_INVENTORY_GUARD = 'WINDOWS_AUTHORITY_MAILBOX_CADENCE_PATH_INVENTORY_MISMATCH';
const IGNITION_PATH_INVENTORY = 'WINDOWS_AUTHORITY_IGNITION_CONVERGENCE_PATHS_V1';
const MISSION_WORKER_PATH_INVENTORY = 'WINDOWS_AUTHORITY_MISSION_WORKER_CLEANUP_PATHS_V1';
const EXPECTED_IGNITION_CONVERGENCE_PATHS = Object.freeze(['scripts/windows/probe-battle-bridge-recovery-mesh.ps1','scripts/windows/repair-stephanos-battle-bridge.ps1','scripts/windows/restart-approved-stephanos-runtime.ps1','scripts/windows/start-stephanos-backend.ps1']);
const IGNITION_ROUTE_SEQUENCE = 'ignitionConvergence.analyzeWindowsAuthorityIgnitionConvergenceReview(input); if (ignitionConvergenceResult.eligible) return ignitionConvergenceResult;';
const MISSION_WORKER_ROUTE_SEQUENCE = 'missionWorkerCleanup.analyzeWindowsAuthorityMissionWorkerCleanupReviewV1(input); if (missionWorkerCleanupResult.eligible) return missionWorkerCleanupResult;';
const MAILBOX_RECOVERY_ROUTE = 'analyzeWindowsAuthorityMailboxRecoveryGuardianReview';
const LEGACY_RECOVERY_MESH_ROUTE = 'analyzeWindowsAuthorityRecoveryMeshGuardianReview';
const WORKER_WATCHDOG_ROUTE = 'analyzeWindowsAuthorityWorkerWatchdogReview';
const LEGACY_CORE_ROUTE = 'core.analyzeWindowsAuthoritySpecialistReview';
const MAILBOX_ROLLOVER_BLOB_SHA_BY_PATH = Object.freeze({
  'scripts/windows/install-battle-bridge-github-command-mailbox.ps1': '2c4bcfe69f030071e0bbd278f7fd55b7da9a0cba',
  'scripts/windows/request-battle-bridge-recovery.ps1': 'b86ac43ed02f9742bc3213b1e847707f79a6153f',
});
const REVIEW_AUTHORITY_BOUNDARY = Object.freeze({
  sourceMutationAllowed: false,
  mergeAuthority: false,
  runtimeMutationAllowed: false,
  providerQualificationAuthority: false,
});

function gitBlobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`, 'utf8').update(bytes).digest('hex');
}

function provePinnedModule(path, expectedBlobSha) {
  const url = new URL(path, import.meta.url);
  const content = readFileSync(url, 'utf8');
  const observedBlobSha = gitBlobSha(content);
  if (observedBlobSha !== expectedBlobSha) {
    throw new Error(`WINDOWS_AUTHORITY_SPECIALIST_PIN_MISMATCH:${path}:${observedBlobSha}`);
  }
  return Object.freeze({ url, content });
}

// Re-prove the long-standing specialist estate at this composition boundary.
// The byte-pinned legacy router performs the actual older dispatches.
provePinnedModule(BASE_PATH, BASE_BLOB_SHA);
const starfieldVrSplashModule = provePinnedModule(STARFIELD_VR_SPLASH_PATH, STARFIELD_VR_SPLASH_BLOB_SHA);
provePinnedModule(MAILBOX_CADENCE_PATH, MAILBOX_CADENCE_BLOB_SHA);
provePinnedModule(IGNITION_CONVERGENCE_PATH, IGNITION_CONVERGENCE_BLOB_SHA);
provePinnedModule(MISSION_WORKER_CLEANUP_PATH, MISSION_WORKER_CLEANUP_BLOB_SHA);
const stephanosCoreDaemonModule = provePinnedModule(STEPHANOS_CORE_DAEMON_PATH, STEPHANOS_CORE_DAEMON_BLOB_SHA);
const vrResourceGovernorModule = provePinnedModule(VR_RESOURCE_GOVERNOR_PATH, VR_RESOURCE_GOVERNOR_BLOB_SHA);
const sovereignFixedRuntimeModule = provePinnedModule(SOVEREIGN_FIXED_RUNTIME_PATH, SOVEREIGN_FIXED_RUNTIME_BLOB_SHA);
const sovereignReviewerProfileModule = provePinnedModule(SOVEREIGN_REVIEWER_PROFILE_PATH, SOVEREIGN_REVIEWER_PROFILE_BLOB_SHA);
const canonicalMailboxNativeModule = provePinnedModule(CANONICAL_MAILBOX_NATIVE_PATH, CANONICAL_MAILBOX_NATIVE_BLOB_SHA);
void MAILBOX_RECOVERY_GUARDIAN_BLOB_SHA;
void WORKER_WATCHDOG_BLOB_SHA;
void MAILBOX_CADENCE_ROUTE;
void MAILBOX_CADENCE_ROUTE_SEQUENCE;
void MAILBOX_CADENCE_INVENTORY_GUARD;
void IGNITION_PATH_INVENTORY;
void MISSION_WORKER_PATH_INVENTORY;
void EXPECTED_IGNITION_CONVERGENCE_PATHS;
void IGNITION_ROUTE_SEQUENCE;
void MISSION_WORKER_ROUTE_SEQUENCE;
void MAILBOX_RECOVERY_ROUTE;
void LEGACY_RECOVERY_MESH_ROUTE;
void WORKER_WATCHDOG_ROUTE;
void LEGACY_CORE_ROUTE;
void MAILBOX_ROLLOVER_BLOB_SHA_BY_PATH;

const legacyRouterModule = provePinnedModule(LEGACY_ROUTER_PATH, LEGACY_ROUTER_BLOB_SHA);
const wsl2Module = provePinnedModule(WSL2_PATH, WSL2_BLOB_SHA);
const lifeboatPrincipalSidModule = provePinnedModule(LIFEBOAT_PRINCIPAL_SID_PATH, LIFEBOAT_PRINCIPAL_SID_BLOB_SHA);
const nativeCapacityPublisherModule = provePinnedModule(
  NATIVE_CAPACITY_PUBLISHER_PATH,
  NATIVE_CAPACITY_PUBLISHER_BLOB_SHA,
);
const starfieldVrLauncherModule = provePinnedModule(STARFIELD_VR_LAUNCHER_PATH, STARFIELD_VR_LAUNCHER_BLOB_SHA);
const starfieldVrAerObserveModule = provePinnedModule(STARFIELD_VR_AER_OBSERVE_PATH, STARFIELD_VR_AER_OBSERVE_BLOB_SHA);

const base = await import(legacyRouterModule.url.href);
const wsl2 = await import(wsl2Module.url.href);
const lifeboatPrincipalSid = await import(lifeboatPrincipalSidModule.url.href);
const nativeCapacityPublisher = await import(nativeCapacityPublisherModule.url.href);
const starfieldVrSplash = await import(starfieldVrSplashModule.url.href);
const starfieldVrLauncher = await import(starfieldVrLauncherModule.url.href);
const starfieldVrAerObserve = await import(starfieldVrAerObserveModule.url.href);
const stephanosCoreDaemon = await import(stephanosCoreDaemonModule.url.href);
if (JSON.stringify(stephanosCoreDaemon.WINDOWS_AUTHORITY_STEPHANOS_CORE_DAEMON_PATHS_V1) !== JSON.stringify([
  'scripts/windows/run-sovereign-commander-hidden.ps1',
  'scripts/windows/status-stephanos-core-daemon.ps1',
  'scripts/windows/stephanos-core-process-observation.ps1',
])) throw new Error('WINDOWS_AUTHORITY_CORE_DAEMON_TRANSITIVE_INVENTORY_MISMATCH');
const vrResourceGovernor = await import(vrResourceGovernorModule.url.href);
const sovereignFixedRuntime = await import(sovereignFixedRuntimeModule.url.href);
const sovereignReviewerProfile = await import(sovereignReviewerProfileModule.url.href);
const canonicalMailboxNative = await import(canonicalMailboxNativeModule.url.href);

export * from './windowsAuthoritySpecialistReviewV1LegacyRouter.mjs';
export const WINDOWS_AUTHORITY_FORGE_WSL2_PREREQUISITE_PATHS_V1 = wsl2.WINDOWS_AUTHORITY_FORGE_WSL2_PREREQUISITE_PATHS_V1;
export const WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1 = lifeboatPrincipalSid.WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1;
export const WINDOWS_AUTHORITY_STEPHANOS_NATIVE_CAPACITY_PUBLISHER_PATHS_V1 = nativeCapacityPublisher.WINDOWS_AUTHORITY_STEPHANOS_NATIVE_CAPACITY_PUBLISHER_PATHS_V1;
export const WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1 = starfieldVrSplash.WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1;
export const WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1 = starfieldVrLauncher.WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1;
export const WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1 = starfieldVrAerObserve.WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1;
export const WINDOWS_AUTHORITY_STEPHANOS_CORE_DAEMON_PATHS_V1 = stephanosCoreDaemon.WINDOWS_AUTHORITY_STEPHANOS_CORE_DAEMON_PATHS_V1;
export const WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_PATHS_V1 = vrResourceGovernor.WINDOWS_AUTHORITY_VR_RESOURCE_GOVERNOR_PATHS_V1;
export const WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_PATHS_V1 = sovereignFixedRuntime.WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_PATHS_V1;
export const WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_PATHS_V1 = sovereignReviewerProfile.WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_PATHS_V1;
export const WINDOWS_AUTHORITY_CANONICAL_MAILBOX_NATIVE_PATHS_V1 = canonicalMailboxNative.WINDOWS_AUTHORITY_CANONICAL_MAILBOX_NATIVE_PATHS_V1;

const STARFIELD_VR_SPLASH_LAUNCH_PATH = 'scripts/windows/launch-starfield-vr-with-splash.ps1';
const STARFIELD_VR_LAUNCHER_SCRIPT_PATH = WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0];
const STARFIELD_VR_AER_OBSERVE_SCRIPT_PATH = WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1[0];


// A sibling specialist may inspect nested evidence before its own P0 route
// is known. Refuse hostile Proxy envelopes without invoking a single trap.
// Keep the walk bounded and inspect own DATA descriptors only: accessors are
// never evaluated by this preflight. Strict child evidence guards still apply.
function unsafeCriticalReviewIdentity(value, context) {
  // Retained siblings inspect identities before deciding eligibility. Validate
  // the authority-bearing subtree through descriptors, including inherited
  // claims, before any sibling can coerce or iterate it. Unknown presentation
  // extensions are still ignored, not evaluated or promoted into authority.
  const fields = context === 'analysis' ? { findings: 'array', counts: 'record', verdict: 'string', clean: 'boolean' }
    : context === 'counts' ? { P0: 'integer', P1: 'integer', P2: 'integer' }
    : context === 'finding' ? { path: 'string', severity: 'string', code: 'string' }
    : context === 'source' ? { schemaVersion: 'string', repository: 'string', path: 'string', ref: 'string',
      exists: 'boolean', size: 'integer', blobSha: 'string', content: 'string' }
    : context === 'lineage' ? { schemaVersion: 'string', repository: 'string', sourceHead: 'string', sourceCommitSha: 'string',
      baseSha: 'string', liveMainBeforeSha: 'string', liveMainAfterSha: 'string', parents: 'array', comparison: 'record' }
    : context === 'comparison' ? { status: 'string', aheadBy: 'integer', behindBy: 'integer', baseCommitSha: 'string', mergeBaseCommitSha: 'string' }
    : {};
  for (const [key, kind] of Object.entries(fields)) {
    let cursor = value;
    let depth = 0;
    while (cursor !== null) {
      if (types.isProxy(cursor) || depth++ >= 12) return true;
      const field = Object.getOwnPropertyDescriptor(cursor, key);
      if (field) {
        if (cursor !== value || !Object.hasOwn(field, 'value')) return true;
        const claim = field.value;
        if (claim === undefined) break;
        if (types.isProxy(claim)) return true;
        const valid = kind === 'array' ? Array.isArray(claim)
          : kind === 'record' ? claim !== null && typeof claim === 'object' && !Array.isArray(claim)
          : kind === 'integer' ? Number.isSafeInteger(claim) && claim >= 0 : typeof claim === kind;
        if (!valid) return true;
        break;
      }
      cursor = Object.getPrototypeOf(cursor);
    }
  }
  return false;
}

function unsafeNestedReviewEvidence(value, seen = new Map(), depth = 0, sourceEvidence = false, context = '') {
  if ((context || sourceEvidence) && typeof value === 'function') return true;
  if (value === null || typeof value !== 'object') return false;
  if (types.isProxy(value)) return true;
  if (unsafeCriticalReviewIdentity(value, context)) return true;
  const visitKey = (sourceEvidence ? 'source:' : 'general:') + context;
  const alreadySeen = seen.get(value)?.has(visitKey) === true;
  if (!alreadySeen && (depth >= 10 || seen.size >= 512)) return true;
  if (types.isProxy(Object.getPrototypeOf(value))) return true;
  const keys = Reflect.ownKeys(value);
  if (keys.length > 512) return true;
  const authorityArray = Array.isArray(value) && (sourceEvidence || ['finding-list', 'source-list', 'parents'].includes(context));
  if (authorityArray && (Object.getPrototypeOf(value) !== Array.prototype || keys.length !== value.length + 1
    || keys.some(key => key !== 'length' && (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)))
    || Array.from({ length: value.length }, (_, index) => Object.hasOwn(value, String(index))).some(present => !present))) return true;
  // Track both object and context. A metadata alias may have been traversed
  // without reading nested path claims; reaching it as actual findings must
  // traverse its children again under their authority-bearing contexts.
  if (alreadySeen) return false;
  if (!seen.has(value)) seen.set(value, new Set());
  seen.get(value).add(visitKey);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    // Array index accessors can run during child iteration, and P0
    // analysis identity accessors can run in older sibling specialists.
    // Source-envelope accessors can run before strict byte checks.
    // Harmless analysis extension accessors remain inert and compatible.
    if (!descriptor) return true;
    if (!Object.hasOwn(descriptor, 'value')) {
      if (sourceEvidence || (Array.isArray(value) && typeof key === 'string'
        && /^(0|[1-9][0-9]*)$/.test(key))
        || (typeof key === 'string' && ['findings', 'counts', 'verdict', 'clean', 'P0', 'P1', 'P2'].includes(key))) return true;
      continue;
    }
    const numeric = typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key);
    const nextContext = context === 'analysis' && key === 'findings' ? 'finding-list'
      : context === 'analysis' && key === 'counts' ? 'counts'
      : context === 'finding-list' && numeric ? 'finding'
      : context === 'source-list' && numeric ? 'source'
      : context === 'lineage' && key === 'comparison' ? 'comparison'
      : context === 'lineage' && key === 'parents' ? 'parents' : '';
    if (unsafeNestedReviewEvidence(descriptor.value, seen, depth + 1, sourceEvidence, nextContext)) return true;
  }
  return false;
}

function inertCompositeField(value, key) {
  // Walk literal data descriptors only. Never execute a getter while selecting
  // the specialist route; strict own-field checks still decide admission.
  let cursor = value;
  while (cursor !== null && (typeof cursor === 'object' || typeof cursor === 'function')) {
    // Descriptor and prototype operations on a Proxy can execute hostile traps.
    // Stop before touching a Proxy, including one in a plain object's prototype chain.
    if (types.isProxy(cursor)) return undefined;
    const slot = Object.getOwnPropertyDescriptor(cursor, key);
    if (slot) return Object.hasOwn(slot, 'value') ? slot.value : undefined;
    cursor = Object.getPrototypeOf(cursor);
  }
  return undefined;
}

function inertTwoP0CompositeFindings(analysis, expected) {
  const findings = inertCompositeField(analysis, 'findings');
  if (types.isProxy(findings) || !Array.isArray(findings) || findings.length !== 2) return null;
  // Two adjacent accessors cannot create a trusted two-P0 candidate.
  const entries = [inertCompositeField(findings, '0'), inertCompositeField(findings, '1')];
  const identities = entries.map((item) => ({
    path: inertCompositeField(item, 'path'),
    severity: inertCompositeField(item, 'severity'),
    code: inertCompositeField(item, 'code'),
  }));
  const known = [STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_LAUNCHER_SCRIPT_PATH, STARFIELD_VR_AER_OBSERVE_SCRIPT_PATH];
  // Let the matching composite own a known partner; never intercept the other.
  if (identities.some(({ path }) => typeof path === 'string'
    && known.includes(path.trim()) && !expected.has(path.trim()))) return null;
  // Any malformed identity beside a known candidate must fail closed through
  // the strict validator, not be evaluated to discover the candidate.
  if (identities.some(({ path, severity, code }) => typeof path !== 'string'
    || typeof severity !== 'string' || typeof code !== 'string')) {
    return identities.some(({ path }) => typeof path === 'string' && expected.has(path.trim()))
      ? findings : null;
  }
  const paths = identities.map(({ path }) => path.trim());
  if (new Set(paths).size !== 2 || paths.some((path) => !expected.has(path))) return null;
  if (identities.some(({ severity, code }) => severity.toUpperCase() !== 'P0'
    || code !== 'unsupported-high-risk-surface')) return null;
  return findings;
}

function starfieldVrCompositeFindings(analysis = {}) {
  return inertTwoP0CompositeFindings(analysis,
    new Set([STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_LAUNCHER_SCRIPT_PATH]));
}

function singleFindingAnalysis(finding) {
  // Split into literal one-P0 evidence, never spread untrusted analysis.
  return Object.freeze({
    findings: Object.freeze([finding]),
    counts: Object.freeze({ P0: 1, P1: 0, P2: 0 }),
    verdict: 'findings',
    clean: false,
  });
}

function compositeChildInput(input, finding) {
  // Retain own data fields without executing caller-defined accessors.
  const next = {};
  for (const key of Object.keys(input)) {
    const slot = Object.getOwnPropertyDescriptor(input, key);
    if (slot && Object.hasOwn(slot, 'value')) {
      Object.defineProperty(next, key, {
        value: slot.value, enumerable: true, configurable: true, writable: true,
      });
    }
  }
  next.analysis = singleFindingAnalysis(finding);
  return Object.freeze(next);
}

function literalCompositeFinding(findings, path) {
  // Strict envelope validation preceded this call. Never use the potentially
  // shadowed Array#find on untrusted review evidence.
  for (const index of ['0', '1']) {
    const entry = Object.getOwnPropertyDescriptor(findings, index)?.value;
    if (entry?.path === path) return entry;
  }
  return null;
}

/**
 * Composite specialist routing must preserve the original analysis identity.
 * In particular, recomputing two single-P0 subreviews cannot cleanse an
 * upstream contradictory counts/verdict envelope.
 */
function ownCompositeReviewData(value, keys) {
  // Accessor-backed claims are executable, not literal review evidence.
  return Boolean(value && typeof value === 'object' && !types.isProxy(value) && !Array.isArray(value)
    && keys.every((key) => {
      const slot = Object.getOwnPropertyDescriptor(value, key);
      return slot && Object.hasOwn(slot, 'value');
    }));
}

function exactTwoP0CompositeEnvelope(analysis) {
  // Refuse inherited or getter-backed P0 evidence before reading its values.
  if (!ownCompositeReviewData(analysis, ['findings', 'counts', 'verdict'])
    || (Object.hasOwn(analysis, 'clean') && !ownCompositeReviewData(analysis, ['clean']))) return false;
  const counts = analysis.counts;
  return ownCompositeReviewData(counts, ['P0', 'P1', 'P2'])
    && Object.keys(counts).length === 3
    && counts.P0 === 2
    && counts.P1 === 0
    && counts.P2 === 0
    && (!Object.hasOwn(analysis, 'clean') || analysis.clean === false)
    && analysis.verdict === 'findings';
}

// Do not let one-element JSON arrays masquerade as scalar P0 identities.
// This is reviewer-only source classification; it grants no game/runtime action.
function exactCompositeFindingScalars(findings) {
  // Array index accessors are executable too; inspect descriptors first.
  return !types.isProxy(findings) && Array.isArray(findings) && findings.length === 2 && [0, 1].every((index) => {
    const slot = Object.getOwnPropertyDescriptor(findings, String(index));
    const item = slot && Object.hasOwn(slot, 'value') ? slot.value : null;
    return ownCompositeReviewData(item, ['severity', 'code', 'path'])
      && item.severity === 'P0'
      && item.code === 'unsupported-high-risk-surface'
      && typeof item.path === 'string'
      && item.path === item.path.trim();
  });
}

function rejectedCompositeEnvelope(paths) {
  return Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible: true,
    clean: false,
    reviewedPaths: Object.freeze([...paths]),
    findings: Object.freeze([Object.freeze({
      severity: 'P0',
      code: 'windows-authority-composite-escalation-envelope-invalid',
      path: paths[0],
    })]),
    proofRefs: Object.freeze([]),
    ...REVIEW_AUTHORITY_BOUNDARY,
    finalVerdict: 'WINDOWS_AUTHORITY_COMPOSITE_ESCALATION_ENVELOPE_INVALID',
  });
}

function analyzeStarfieldVrCompositeReview(input = {}) {
  const findings = starfieldVrCompositeFindings(input.analysis);
  if (!findings) return null;
  if (!exactTwoP0CompositeEnvelope(input.analysis) || !exactCompositeFindingScalars(findings)) {
    return rejectedCompositeEnvelope([STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_LAUNCHER_SCRIPT_PATH]);
  }
  const splashFinding = literalCompositeFinding(findings, STARFIELD_VR_SPLASH_LAUNCH_PATH);
  const launcherFinding = literalCompositeFinding(findings, STARFIELD_VR_LAUNCHER_SCRIPT_PATH);
  const splash = starfieldVrSplash.analyzeWindowsAuthorityStarfieldVrSplashReviewV1(compositeChildInput(input, splashFinding));
  const launcher = starfieldVrLauncher.analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(compositeChildInput(input, launcherFinding));
  if (!splash.eligible || !launcher.eligible) return null;
  const combinedFindings = Object.freeze([...(splash.findings || []), ...(launcher.findings || [])]);
  const reviewedPaths = Object.freeze([STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_LAUNCHER_SCRIPT_PATH]);
  const clean = splash.clean === true && launcher.clean === true && combinedFindings.length === 0;
  // A partially rejected composite cannot advertise a positive source proof.
  const proofRefs = Object.freeze(clean
    ? [...new Set([...(splash.proofRefs || []), ...(launcher.proofRefs || [])])] : []);
  return Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible: true,
    clean,
    findings: combinedFindings,
    reviewedPaths,
    proofRefs,
    ...REVIEW_AUTHORITY_BOUNDARY,
    finalVerdict: clean
      ? 'WINDOWS_AUTHORITY_STARFIELD_VR_COMPOSITE_SPECIALIST_CLEAN'
      : 'WINDOWS_AUTHORITY_STARFIELD_VR_COMPOSITE_SPECIALIST_FINDINGS',
  });
}

function starfieldVrAerCompositeFindings(analysis = {}) {
  return inertTwoP0CompositeFindings(analysis,
    new Set([STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_AER_OBSERVE_SCRIPT_PATH]));
}

function analyzeStarfieldVrAerCompositeReview(input = {}) {
  const findings = starfieldVrAerCompositeFindings(input.analysis);
  if (!findings) return null;
  if (!exactTwoP0CompositeEnvelope(input.analysis) || !exactCompositeFindingScalars(findings)) {
    return rejectedCompositeEnvelope([STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_AER_OBSERVE_SCRIPT_PATH]);
  }
  const splashFinding = literalCompositeFinding(findings, STARFIELD_VR_SPLASH_LAUNCH_PATH);
  const aerFinding = literalCompositeFinding(findings, STARFIELD_VR_AER_OBSERVE_SCRIPT_PATH);
  const splash = starfieldVrSplash.analyzeWindowsAuthorityStarfieldVrSplashReviewV1(compositeChildInput(input, splashFinding));
  const aer = starfieldVrAerObserve.analyzeWindowsAuthorityStarfieldVrAerObserveReviewV1(compositeChildInput(input, aerFinding));
  if (!splash.eligible || !aer.eligible) return null;
  const combinedFindings = Object.freeze([...(splash.findings || []), ...(aer.findings || [])]);
  const reviewedPaths = Object.freeze([STARFIELD_VR_SPLASH_LAUNCH_PATH, STARFIELD_VR_AER_OBSERVE_SCRIPT_PATH]);
  const clean = splash.clean === true && aer.clean === true && combinedFindings.length === 0;
  // Never return a partial positive proof when the combined P0 review fails.
  const proofRefs = Object.freeze(clean
    ? [...new Set([...(splash.proofRefs || []), ...(aer.proofRefs || [])])] : []);
  return Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible: true,
    clean,
    findings: combinedFindings,
    reviewedPaths,
    proofRefs,
    ...REVIEW_AUTHORITY_BOUNDARY,
    finalVerdict: clean
      ? 'WINDOWS_AUTHORITY_STARFIELD_VR_AER_COMPOSITE_SPECIALIST_CLEAN'
      : 'WINDOWS_AUTHORITY_STARFIELD_VR_AER_COMPOSITE_SPECIALIST_FINDINGS',
  });
}

// Original #2961 consumer #3549. This additive source-only profile is inactive
// until this existing router is independently admitted on protected main. It
// cannot review itself, qualify native execution, enroll a reviewer or merge.
export const WINDOWS_AUTHORITY_IGNITION_DESKTOP_ESCALATION_PATHS_V1 = Object.freeze([
  'integrations/openclaw/stephanos-ignite-command/lib/recovery-wake.test.mjs',
  'scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1',
  'scripts/windows/install-stephanos-native-capacity-publisher.ps1',
  'scripts/windows/observe-post-sync-openclaw-gateway.ps1',
  'scripts/windows/read-sovereign-maintenance-owner-v2.ps1',
  'scripts/windows/retarget-stephanos-local-shortcut.ps1',
  'scripts/windows/stephanos-core-process-observation.ps1',
  'shared/agents/openClawBattleBridgeRecoveryExecutorV1.test.mjs',
]);

export const WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_BLOBS_V1 = Object.freeze({
  "integrations/openclaw/stephanos-ignite-command/lib/recovery-wake.mjs": "de39daec4b4bf57987b9bae69012f3c213ac123e",
  "integrations/openclaw/stephanos-ignite-command/lib/recovery-wake.test.mjs": "577a945c3007740be2dde6cff547c8feb7676a00",
  "scripts/battle-bridge-github-sync-openclaw-adoption.mjs": "1bc67c792535ff3d1a23495373ea6a7965056dee",
  "scripts/battle-bridge-github-sync-policy.mjs": "13657652648f2bbb9ecde736454516ef6b37e19d",
  "scripts/battle-bridge-ignition-supervisor.mjs": "0b3544256e7171a0ae99ca723d5c4a22849a1032",
  "scripts/battle-bridge-post-sync-refresh.mjs": "61965dca7d1343d23f869d132d64a2906dd6aa47",
  "scripts/stephanos-native-capacity-publisher-source-gate.mjs": "737dedbb1c6dbd7f9cdbd7e3b340866272156616",
  "scripts/stephanos-native-capacity-publisher.mjs": "a9df8610c3dd757fbc80d4fc41547a166ca5786e",
  "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1": "723c964235e6fea252bb44293bc24c42cb224199",
  "scripts/windows/install-stephanos-native-capacity-publisher.ps1": "c7b2d736d7d43f13ca4b2d3c147fe96a0e3051e3",
  "scripts/windows/observe-post-sync-openclaw-gateway.ps1": "5c500cd5db0e35e351fd80e8c62c41d17e8e108d",
  "scripts/windows/read-sovereign-maintenance-owner-v2.ps1": "132956a8a6f6e66fde1a63d6c5aea986ef2bd12c",
  "scripts/windows/retarget-stephanos-local-shortcut.ps1": "139f057581ae872e99d9648d1be4f72663ea2b09",
  "scripts/windows/run-sovereign-commander-hidden.ps1": "ae9dbc718509626154b8c7b2a5e4a4ff4689d550",
  "scripts/windows/run-stephanos-scheduled-task-windowless.vbs": "1147f37d72eebbd29d8ae0ae562ac3a2e84a6df3",
  "scripts/windows/status-stephanos-core-daemon.ps1": "523aca4b93fe9adf434fd157137c7cb4ef52fbca",
  "scripts/windows/stephanos-core-process-observation.ps1": "318505c945bb3ef810d64a4de9ef0f6e79417f9e",
  "shared/agents/battleBridgeMobileRecoveryLifeboatV1.mjs": "1fd81951ddd007db0f10a0bde66c9b71a80a7003",
  "shared/agents/openClawBattleBridgeRecoveryExecutorV1.mjs": "e692c1b50b66d29f4d707f871f9f6de8bb901c01",
  "shared/agents/openClawBattleBridgeRecoveryExecutorV1.test.mjs": "19e6669dcdb172e70dbcbf3cc4ea4c6c4ff12531",
  "shared/agents/postSyncPluginSourceAdoptionV1.mjs": "ddf7ab87fe4b17f200d810f1e8733a1b2265ec1c",
  "shared/agents/postSyncRuntimeRefreshCoordinator.mjs": "066a8c722018d0749a117f3004e57298b82fa5b0",
  "shared/agents/sharedAgentWorkspaceStore.mjs": "e024569140ac13b69ed981e487437162dcb01018",
  "windows/Invoke-Stephanos-Ignite-With-Approval.ps1": "936e4e82bc4b68197188f1d5894cb93830f26b46",
  "windows/Launch-Stephanos-Local.ps1": "5c31b14875855a7a60b7b042a908ec1761760177"
});
export const WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1 = Object.freeze(Object.keys(WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_BLOBS_V1));

const IGNITION_DESKTOP_REPOSITORY = 'Cheekyfellastef/stephan-os';
const IGNITION_DESKTOP_BRANCH = 'codex/ignition-remaining-blockers-20261119';
const IGNITION_DESKTOP_SHA = /^[a-f0-9]{40}$/;
const IGNITION_DESKTOP_SOURCE_FIELDS = Object.freeze([
  'schemaVersion', 'repository', 'path', 'ref', 'exists', 'size', 'blobSha', 'content',
]);
const IGNITION_DESKTOP_LINEAGE_FIELDS = Object.freeze([
  'schemaVersion', 'repository', 'sourceHead', 'sourceCommitSha', 'baseSha',
  'liveMainBeforeSha', 'liveMainAfterSha', 'parents', 'comparison',
]);

function ignitionDesktopRecord(value, fields) {
  if (!value || typeof value !== 'object' || types.isProxy(value) || Array.isArray(value)
    || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Reflect.ownKeys(value);
  return keys.length === fields.length && fields.every((key) => {
    const slot = Object.getOwnPropertyDescriptor(value, key);
    return slot && Object.hasOwn(slot, 'value') && slot.enumerable === true;
  });
}

function ignitionDesktopArray(value, length) {
  if (types.isProxy(value) || !Array.isArray(value) || value.length !== length
    || Reflect.ownKeys(value).length !== length + 1) return false;
  for (let index = 0; index < length; index++) {
    const slot = Object.getOwnPropertyDescriptor(value, String(index));
    if (!slot || !Object.hasOwn(slot, 'value') || slot.enumerable !== true) return false;
  }
  return true;
}

function ignitionDesktopLineage(input) {
  const lineage = input.lineageEvidence;
  if (!IGNITION_DESKTOP_SHA.test(input.sourceHead) || !IGNITION_DESKTOP_SHA.test(input.baseSha)
    || input.sourceHead === input.baseSha
    || !ignitionDesktopRecord(lineage, IGNITION_DESKTOP_LINEAGE_FIELDS)
    || lineage.schemaVersion !== 'stephanos.windows-authority-reconciliation-lineage.v1'
    || lineage.repository !== input.repository || lineage.sourceHead !== input.sourceHead
    || lineage.sourceCommitSha !== input.sourceHead || lineage.baseSha !== input.baseSha
    || lineage.liveMainBeforeSha !== input.baseSha || lineage.liveMainAfterSha !== input.baseSha
    || !ignitionDesktopArray(lineage.parents, 2)
    || typeof lineage.parents[0] !== 'string' || !IGNITION_DESKTOP_SHA.test(lineage.parents[0])
    || lineage.parents[0] === input.sourceHead || lineage.parents[0] === input.baseSha
    || lineage.parents[1] !== input.baseSha
    || !ignitionDesktopRecord(lineage.comparison, ['status', 'aheadBy', 'behindBy', 'baseCommitSha', 'mergeBaseCommitSha'])) return false;
  const comparison = lineage.comparison;
  return comparison.status === 'ahead' && Number.isSafeInteger(comparison.aheadBy)
    && comparison.aheadBy >= 1 && comparison.behindBy === 0
    && comparison.baseCommitSha === input.baseSha && comparison.mergeBaseCommitSha === input.baseSha;
}

function ignitionDesktopEscalations(analysis) {
  if (!ownCompositeReviewData(analysis, ['findings', 'counts', 'verdict'])
    || !ignitionDesktopRecord(analysis.counts, ['P0', 'P1', 'P2'])
    || analysis.counts.P0 !== WINDOWS_AUTHORITY_IGNITION_DESKTOP_ESCALATION_PATHS_V1.length
    || analysis.counts.P1 !== 0 || analysis.counts.P2 !== 0 || analysis.verdict !== 'findings'
    || (Object.hasOwn(analysis, 'clean') && analysis.clean !== false)
    || !ignitionDesktopArray(analysis.findings, WINDOWS_AUTHORITY_IGNITION_DESKTOP_ESCALATION_PATHS_V1.length)) return false;
  const paths = new Set();
  for (let index = 0; index < analysis.findings.length; index++) {
    const row = analysis.findings[index];
    if (!ownCompositeReviewData(row, ['severity', 'code', 'path'])
      || row.severity !== 'P0' || row.code !== 'unsupported-high-risk-surface'
      || typeof row.path !== 'string' || !WINDOWS_AUTHORITY_IGNITION_DESKTOP_ESCALATION_PATHS_V1.includes(row.path)
      || paths.has(row.path)) return false;
    paths.add(row.path);
  }
  return true;
}

function ignitionDesktopFinding(path, code) {
  return Object.freeze({ severity: 'P0', code, path,
    summary: 'The original Ignition repair must retain its independently inspected fixed source contract.' });
}

function inspectIgnitionDesktopSources(contents) {
  const findings = [];
  const requireText = (path, value, code) => {
    if (!contents[path].includes(value)) findings.push(ignitionDesktopFinding(path, code));
  };
  const forbid = (path, pattern, code) => {
    if (pattern.test(contents[path])) findings.push(ignitionDesktopFinding(path, code));
  };
  const requireOrder = (path, values, code) => {
    let after = 0;
    for (const value of values) {
      const index = contents[path].indexOf(value, after);
      if (index < 0) { findings.push(ignitionDesktopFinding(path, code)); return; }
      after = index + value.length;
    }
  };
  const native = 'scripts/windows/install-stephanos-native-capacity-publisher.ps1';
  const hiddenArguments = "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ";
  requireText(native, hiddenArguments, 'ignition-desktop-publisher-console-visible');
  // Prove the ONLY installer change against its established reviewed body.
  // This comparison never substitutes old bytes into the source evidence.
  const originalNative = contents[native].replace(hiddenArguments, '-NoProfile -NonInteractive -EncodedCommand ');
  if (gitBlobSha(originalNative) !== '8d3c7a8c528a62011967b986e3d87b8675810b5a') {
    findings.push(ignitionDesktopFinding(native, 'ignition-desktop-publisher-unreviewed-delta'));
  }
  requireText(native, '-LogonType Interactive -RunLevel Limited', 'ignition-desktop-publisher-principal-widened');
  requireOrder(native, ['STEPHANOS_NATIVE_PUBLISHER_SOURCE_GATE_PASS', 'Register-ScheduledTask'], 'ignition-desktop-publisher-source-gate-order');

  const lifeboat = 'scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1';
  const gatewayAction = "return [pscustomobject]@{ taskName = $openClawGatewayTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo \"{0}\" openclaw-gateway' -f $canonicalLauncher) }";
  requireText(lifeboat, gatewayAction, 'ignition-desktop-gateway-windowless-action-missing');
  const originalLifeboat = contents[lifeboat]
    .replace("$openClawGatewayTask = 'OpenClaw Gateway'\n", "$openClawGatewayTask = 'OpenClaw Gateway'\n$openClawGatewayPath = Join-Path $env:USERPROFILE '.openclaw\\gateway.cmd'\n")
    .replace(gatewayAction, "return [pscustomobject]@{ taskName = $openClawGatewayTask; expectedExecute = $openClawGatewayPath; expectedArguments = '' }");
  if (gitBlobSha(originalLifeboat) !== 'cbe71f4f42e33620452145f6daf297b9877535b4') {
    findings.push(ignitionDesktopFinding(lifeboat, 'ignition-desktop-gateway-unreviewed-delta'));
  }
  for (const value of ['$actions.Count -eq 1', '$taskPrincipalSid -eq $currentUserSid',
    "[string]$task.Principal.RunLevel -eq 'Limited'", "[string]$task.Settings.MultipleInstances -eq 'IgnoreNew'",
    'githubSyncStartAllowed = $false']) requireText(lifeboat, value, 'ignition-desktop-gateway-authority-guard-missing');
  requireOrder(lifeboat, ['if (-not $before.actionIdentityValid)', 'if (-not $before.authorityIdentityValid)',
    "if ([string]$before.state -ceq 'Running')", 'Start-ScheduledTask -TaskName $TaskName'], 'ignition-desktop-gateway-wake-before-proof');

  const wrapper = 'scripts/windows/run-stephanos-scheduled-task-windowless.vbs';
  for (const value of ['If WScript.Arguments.Count <> 1 Then', 'Case "openclaw-gateway"',
    'targetPath = shell.ExpandEnvironmentStrings("%USERPROFILE%\\.openclaw\\gateway.cmd")',
    'If Not fileSystem.FileExists(targetPath) Then', 'exitCode = shell.Run(command, 0, True)', 'Case Else']) {
    requireText(wrapper, value, 'ignition-desktop-gateway-wrapper-contract-missing');
  }

  const owner = 'scripts/windows/read-sovereign-maintenance-owner-v2.ps1';
  for (const value of ['OpenProcess(0x101000, false, pid)', 'WaitForSingleObject(process, 0)',
    'DateTime.FromFileTimeUtc(created).Ticks / 10L != expectedCreatedUtcTicks / 10L',
    'String.Equals(image.ToString(), expectedImage, StringComparison.OrdinalIgnoreCase)',
    'finally { CloseHandle(process); }', '@"C:\\Program Files\\nodejs\\node.exe"',
    '@"C:\\Program Files\\Tailscale\\tailscaled.exe"', "-Filter 'LocalPort = 18791 AND State = 2'"])
    requireText(owner, value, 'ignition-desktop-owner-native-identity-guard-missing');
  for (const value of ["$_.LocalAddress -in @('127.0.0.1','::1')", '$owners.Count -ne 1'])
    requireText(owner, value, 'ignition-desktop-owner-loopback-proof-missing');
  for (const value of ['$octets[0] -eq 100 -and $octets[1] -ge 64 -and $octets[1] -le 127',
    '$octets[0] -eq 253 -and $octets[1] -eq 122', '$octets[2] -eq 17 -and $octets[3] -eq 92',
    '$octets[4] -eq 161 -and $octets[5] -eq 224', "if (-not $tailnetAddress) { throw 'OWNER_LISTENER_NOT_PRIVATE' }",
    '$tailPid -lt 1 -or $tailPid -eq $owners[0]', "[string]$tail[0].Name -cne 'tailscaled.exe'",
    "if ($tailCode -cne '') { throw 'OWNER_LISTENER_UNPROVEN' }",
    'OWNER_NATIVE_FALLBACK_REQUIRES_LIMITED_TOKEN', 'OWNER_COMMAND_LINE_MISMATCH', 'observationOnly=$true']) {
    requireText(owner, value, 'ignition-desktop-owner-tailnet-or-command-proof-missing');
  }
  forbid(owner, /\b(?:WriteProcessMemory|ReadProcessMemory|TerminateProcess|OpenProcessToken|AdjustTokenPrivileges|Start-Process|Stop-Process|Register-ScheduledTask|Invoke-Expression)\b/,
    'ignition-desktop-owner-mutating-api-forbidden');

  const core = 'scripts/windows/stephanos-core-process-observation.ps1';
  const ownerSha256 = createHash('sha256').update(contents[owner], 'utf8').digest('hex');
  requireText(core, "if ($sourceDigest -cne '" + ownerSha256 + "')", 'ignition-desktop-core-helper-source-binding-mismatch');
  for (const value of ['CORE_PROCESS_NATIVE_FALLBACK_REQUIRES_LIMITED_TOKEN', '$attempted -lt 64',
    '$ownerNativeBytes.Length -gt 16384', '[Text.UTF8Encoding]::new($false, $true)',
    'CORE_PROCESS_COMMAND_LINE_UNAVAILABLE', 'CORE_PROCESS_COMMAND_LINE_MISMATCH',
    'processCount = if ($complete) { [int]$coreMatches.Count } else { $null }']) {
    requireText(core, value, 'ignition-desktop-core-readonly-guard-missing');
  }
  requireOrder(core, ['CORE_PROCESS_NATIVE_FALLBACK_REQUIRES_LIMITED_TOKEN',
    "$ownerNativePath = Join-Path $PSScriptRoot 'read-sovereign-maintenance-owner-v2.ps1'",
    "if ($sourceDigest -cne '" + ownerSha256 + "')", '. ([ScriptBlock]::Create($canonicalSource))'],
  'ignition-desktop-core-helper-loaded-before-qualification');
  forbid(core, /\b(?:Start-Process|Stop-Process|Register-ScheduledTask|Remove-Item|Invoke-Expression)\b/,
    'ignition-desktop-core-mutation-forbidden');

  const shortcut = 'scripts/windows/retarget-stephanos-local-shortcut.ps1';
  for (const value of ['$operator.SessionId -le 0 -or $operator.Administrator -ne $false',
    'STEPHANOS_LOCAL_SHORTCUT_OPERATOR_PROFILE_MISMATCH', 'STEPHANOS_LOCAL_SHORTCUT_NON_CANONICAL_ADAPTER',
    'STEPHANOS_LOCAL_SHORTCUT_REPARSE_PATH', 'STEPHANOS_LOCAL_SHORTCUT_PREIMAGE_MISMATCH',
    'STEPHANOS_LOCAL_SHORTCUT_PREIMAGE_CHANGED', '[IO.FileMode]::CreateNew',
    'STEPHANOS_LOCAL_SHORTCUT_BACKUP_UNPROVEN', 'STEPHANOS_LOCAL_SHORTCUT_READBACK_UNPROVEN',
    "$proof.publicationState -cne 'healthy-synced'", '$proof.head -cne $ExpectedHead',
    '$start.EnvironmentVariables.Clear()', '$start.UseShellExecute = $false; $start.CreateNoWindow = $true',
    "Arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File \"' + $launcher + '\" -Mode launcher-root -BootMode cockpit'",
    "if ($existingOwner -cin @('ONECLICK_PRIMARY', 'ATTENDED_LAUNCHER'))", 'existingShortcutPreserved = $true',
    'STEPHANOS_LOCAL_SHORTCUT_EXISTING_TARGET_UNRECOGNIZED', 'launcherExecuted = $false',
    'tasksChanged = $false', 'wrapperChanged = $false', 'otherLinksChanged = $false',
    'atomicityClaimed = $false; executionQualificationClaimed = $false']) {
    requireText(shortcut, value, 'ignition-desktop-shortcut-guard-missing');
  }
  requireOrder(shortcut, ['if (-not $Apply)', 'Assert-StephanosRetargetSource $context $ExpectedHead',
    '$backup = Write-StephanosRetargetBackup $context $preimage',
    'Assert-StephanosRetargetSource $context $ExpectedHead', 'STEPHANOS_LOCAL_SHORTCUT_PREIMAGE_CHANGED',
    'Save-StephanosRetargetView $context', 'STEPHANOS_LOCAL_SHORTCUT_READBACK_UNPROVEN',
    'Assert-StephanosRetargetSource $context $ExpectedHead'], 'ignition-desktop-shortcut-mutation-order-invalid');
  forbid(shortcut, /\b(?:Invoke-Expression|Invoke-Command|Start-Job|Register-ScheduledTask|Stop-ScheduledTask|Remove-Item)\b|-Verb\s+RunAs/,
    'ignition-desktop-shortcut-generic-authority-forbidden');

  const launcher = 'windows/Launch-Stephanos-Local.ps1';
  requireText(launcher, "$childWindowStyle = 'Hidden'", 'ignition-desktop-approval-host-console-visible');
  requireText(launcher, '-WindowStyle $childWindowStyle -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog',
    'ignition-desktop-approval-log-capture-missing');
  const approval = 'windows/Invoke-Stephanos-Ignite-With-Approval.ps1';
  for (const value of ['if (-not [bool]$Unattended) { return $true }', '$form.ShowDialog()',
    '$form.TopMost = $true', 'Show-SourceMergeCompletionApproval', "return 'cancel'",
    "Test-IgnitionAttendedActionAvailable -RequiredAction 'SOURCE_MERGE_COMPLETION'"]) {
    requireText(approval, value, 'ignition-desktop-attended-approval-boundary-missing');
  }

  const observation = 'scripts/windows/observe-post-sync-openclaw-gateway.ps1';
  for (const value of ['param()', "Get-NetTCPConnection -State Listen -LocalPort 18789",
    "$_.LocalAddress -notin @('127.0.0.1', '::1')", '$ownerIds.Count -ne 1',
    '$gateway.ExecutablePath -ine $expectedExecutable', '[uint32]$gateway.SessionId -eq 0',
    '$arguments.Count -ne 5', "$arguments[2] -cne 'gateway'",
    "$arguments[3] -cne '--port'", "$arguments[4] -cne '18789'",
    '$owner.Sid -cne $currentSid', '$gatewayAfter.CreationDate.ToUniversalTime().Ticks -ne $birth.Ticks',
    '$gatewayAfter.CommandLine -cne $gateway.CommandLine', '$gatewayAfter.SessionId -ne $gateway.SessionId',
    "$birth.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ')", 'ownerSidSha256 = Get-TextDigest $currentSid']) {
    requireText(observation, value, 'ignition-desktop-adoption-native-identity-guard-missing');
  }
  for (const value of ['$configBefore.Length -gt 8MB', '$configBytes = [IO.File]::ReadAllBytes($configPath)',
    '$configAfter.CreationTimeUtc.Ticks -ne $configBefore.CreationTimeUtc.Ticks',
    '$configAfter.LastWriteTimeUtc.Ticks -ne $configBefore.LastWriteTimeUtc.Ticks',
    '[Text.Encoding]::UTF8.GetString($configBytes)', '$configDigest = Get-BytesDigest $configBytes',
    'configSha256 = $configDigest', '$matches.Count -ne 1',
    "if ($version -cne '2026.11.6')", 'OPENCLAW_GATEWAY_REPARSE_POINT_UNPROVEN']) {
    requireText(observation, value, 'ignition-desktop-adoption-config-byte-binding-missing');
  }
  forbid(observation, /\b(?:Start-Process|Stop-Process|Register-ScheduledTask|Set-Content|Add-Content|WriteAllBytes|WriteAllText|Remove-Item|Invoke-Expression|Invoke-WebRequest)\b/,
    'ignition-desktop-adoption-observer-mutation-forbidden');

  const adoption = 'scripts/battle-bridge-github-sync-openclaw-adoption.mjs';
  for (const value of ['shell: false, windowsHide: true', "stdio: ['ignore', 'pipe', 'pipe']",
    "const payload = JSON.parse(result.stdout.trim());", "platform === 'win32' && !unsafeEnvironment(env)",
    "run('C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe'",
    "const gitExecutable = 'C:\\\\Program Files\\\\Git\\\\cmd\\\\git.exe';",
    "'OPENCLAW_CONFIG_PATH', 'OPENCLAW_STATE_DIR', 'OPENCLAW_PROFILE', 'OPENCLAW_GATEWAY_URL'",
    "'OPENCLAW_GATEWAY_PORT', 'OPENCLAW_HOME'", 'const matches = (pattern, value) => typeof value === \'string\' && pattern.test(value);',
    "INSPECTOR_SHA256 = 'a719805a664ca6e5713033462993e188a7748658159c0cb6c83e78bb55deffb4'",
    "LIFECYCLE_CLIENT_SHA256 = 'e983f3a3a065d6cf598dba9bf98f4db394caef094e57e0fd6ebe4bb33dae0c41'",
    'digest(await readFile(inspector)) !== INSPECTOR_SHA256',
    'digest(await readFile(clientFile)) !== LIFECYCLE_CLIENT_SHA256']) {
    requireText(adoption, value, 'ignition-desktop-adoption-fixed-transport-guard-missing');
  }
  for (const value of ["branch.stdout.trim() !== 'main'", 'head.stdout.trim() !== expectedHead',
    'classifyDirt(status.stdout.split(/\\r?\\n/)).blocksSync',
    "const manifestBytes = await readFile(manifestPath);", 'const manifestSha256 = digest(manifestBytes);',
    "const manifest = JSON.parse(manifestBytes.toString('utf8'));",
    "capture.t([{ pluginId: fixedPlugin, rootDir: packageRoot }])",
    'inspectCheckout() !== sourceTree', 'digest(await readFile(manifestPath)) !== manifestSha256',
    "const scope = getPostSyncOpenClawAdoptionScope(changedPaths);",
    "['repoRoot', 'workspaceRoot'].some(key => path.resolve(paths[key] || '') !== path.resolve(expectedPaths[key] || ''))"]) {
    requireText(adoption, value, 'ignition-desktop-adoption-canonical-source-guard-missing');
  }
  for (const value of ["'locks', 'post-sync-runtime-refresh.lock'", 'owner.pid === pid',
    '!await ownsPostSyncLock(paths, process.pid)', '!await ownsPostSyncLock(paths, process.ppid)',
    'activeOwnerCalls.has(paths.workspaceRoot)', 'finally { activeOwnerCalls.delete(paths.workspaceRoot); }',
    "stored.phase !== 'complete'", "return BLOCKED('OPENCLAW_ADOPTION_OUTCOME_UNCERTAIN');",
    "attempt.phase !== 'dispatching'", 'attempt.ownerPid !== process.ppid',
    'attempt.sourceHead !== expectedHead', 'attempt.attemptId !== attemptId',
    'attempt.expectedPackageSourceDigest !== expectedDigest',
    'Date.parse(attempt.startedAtUtc) < Date.now() - 180_000',
    "!equalData(gateway.gateway, attempt.gateway)", "phase: 'in-flight'"]) {
    requireText(adoption, value, 'ignition-desktop-adoption-owner-attempt-guard-missing');
  }
  requireOrder(adoption, ['try { await persist(attempt); }',
    'const payload = await adapter.reloadPlugin(', 'const receipt = reloadReceipt(',
    'const lastGateway = await adapter.observeGateway();', 'const lastSource = await adapter.observeSource(afterHead);',
    "await persist({ schemaVersion: JOURNAL_SCHEMA, phase: 'complete'"],
  'ignition-desktop-adoption-transaction-order-invalid');
  requireOrder(adoption, ["attempt.phase !== 'dispatching'", 'const source = await observeCanonicalOpenClawPackageSource(',
    "phase: 'in-flight'", 'const host = await importHost(pathToFileURL(clientFile).href);',
    "call('plugins.reload', { plugins: [{ pluginId: fixedPlugin, sourceDigests: { [fixedPlugin]: expectedDigest } }] })"],
  'ignition-desktop-adoption-dispatch-before-consumption');
  for (const value of ['row.acceptingCalls !== true || row.replacementPending !== false || row.disposing !== false',
    '(requireIdle && row.total !== 0)', 'matches(UUID, row.instanceId)', 'matches(UUID, row.operationId)',
    'payload.restartRequired !== false', 'payload.warnings.length', 'row.generation <= before.generation',
    'row.sourceDigests[fixedPlugin] !== expectedDigest', 'if (!idle || !equalData(before, idle))',
    '!equalData(firstGateway.gateway, lastGateway.gateway)', '!equalData(firstSource, lastSource)',
    'after.generation !== receipt.generation || after.instanceId === before.instanceId']) {
    requireText(adoption, value, 'ignition-desktop-adoption-terminal-proof-guard-missing');
  }
  forbid(adoption, /call\(['"](?:gateway\.restart|config\.|sessions\.|plugins\.install)|(?:allowConsent|force|restartRequired):\s*true/,
    'ignition-desktop-adoption-authority-widened');

  const projector = 'shared/agents/postSyncPluginSourceAdoptionV1.mjs';
  const policy = 'scripts/battle-bridge-github-sync-policy.mjs';
  // The compatibility module is an inert, explicit export facade. The shared
  // pure implementation belongs to the policy already in both fixed loaders.
  const facadeExports = ['export {',
    '  POST_SYNC_OPENCLAW_ADOPTION_SCHEMA,', '  POST_SYNC_OPENCLAW_PLUGIN_ID,',
    '  POST_SYNC_OPENCLAW_HOST_VERSION,', '  POST_SYNC_OPENCLAW_PACKAGE_PATH,',
    '  postSyncOpenClawPathSetSha256,', '  getPostSyncOpenClawAdoptionScope,',
    '  projectPostSyncOpenClawGatewayIdentity,', '  projectPostSyncOpenClawAdoptionProof,',
    "} from '../../scripts/battle-bridge-github-sync-policy.mjs';"].join('\n');
  if (contents[projector].split('\n').filter(line => !line.trim().startsWith('//')).join('\n').trim() !== facadeExports) {
    findings.push(ignitionDesktopFinding(projector, 'ignition-desktop-adoption-facade-not-inert'));
  }
  for (const value of ["import { types as nodeTypes } from 'node:util';",
    "import { createHash } from 'node:crypto';"]) {
    requireText(policy, value, 'ignition-desktop-adoption-fixed-source-closure-widened');
  }
  forbid(policy, /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"](?!node:)/,
    'ignition-desktop-adoption-fixed-source-closure-widened');
  forbid(policy, /['"]adoption-contract['"]\s*:/,
    'ignition-desktop-adoption-proof-shape-guard-missing');
  for (const value of ["POST_SYNC_OPENCLAW_PLUGIN_ID = 'stephanos-builder-provider'",
    "POST_SYNC_OPENCLAW_PACKAGE_PATH = 'integrations/openclaw/stephanos-builder-provider'",
    "POST_SYNC_OPENCLAW_HOST_VERSION = '2026.11.6'", 'nodeTypes.isProxy(value)',
    "Object.hasOwn(descriptors[key], 'value')", 'const entries = dataArray(paths, 4000);',
    "typeof value === 'string' && pattern.test(value)", "typeof id !== 'string' || !Object.hasOwn(ADOPTION_INPUTS, id)",
    "'sync-policy': 'scripts/battle-bridge-github-sync-policy.mjs'",
    'const entries = dataArray(paths, Object.keys(ADOPTION_INPUTS).length);',
    'filename === source', 'ids.map(id => ADOPTION_INPUTS[id])',
    'ids.length !== pathCount', '!== pathSetSha256', 'p.loadedPackageSourceDigest !== p.expectedPackageSourceDigest',
    'runtime.instanceIdBefore === runtime.instanceIdAfter', 'runtime.generationAfter <= runtime.generationBefore',
    'complete - start > 180_000', 'verified < complete', 'verified < nowMs - 15_000']) {
    requireText(policy, value, 'ignition-desktop-adoption-proof-shape-guard-missing');
  }
  forbid(policy, /from ['"]node:(?:child_process|fs)|\b(?:spawnSync|execFile|writeFile|fetch)\s*\(/,
    'ignition-desktop-adoption-proof-gained-execution');

  const coordinator = 'shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
  // Only this installer gains its existing fresh-invocation source owner.
  // Removing the exact addition must recover the already reviewed coordinator,
  // including every resident target, retained obligation and approval boundary.
  const installerSourceOwner =
    '  // The existing guarded installer owner reads this exact file in a fresh\n'
    + '  // PowerShell child. Adoption checks HEAD only: no task registration/start,\n'
    + '  // stored-bootstrap update, installed-window proof or signed-capacity claim.\n'
    + "  'scripts/windows/install-stephanos-native-capacity-publisher.ps1',\n";
  const freshSourceOwners = contents[coordinator].match(/const NATURAL_EXACT = new Set\(\[([\s\S]*?)\]\);/)?.[1];
  if (!freshSourceOwners?.includes(installerSourceOwner)
    || contents[coordinator].split(installerSourceOwner).length !== 2
    || gitBlobSha(contents[coordinator].replace(installerSourceOwner, '')) !== '0ca645f27429425aa31f82a3ec1abb7b7f8a4e71') {
    findings.push(ignitionDesktopFinding(coordinator, 'ignition-desktop-publisher-installer-source-owner-delta-invalid'));
  }
  requireText(coordinator, "if (path === 'scripts/battle-bridge-github-sync-policy.mjs') return true;",
    'ignition-desktop-adoption-active-owner-classification-missing');
  requireText(coordinator, "return path === 'shared/agents/postSyncRuntimeRefreshCoordinator.mjs'\n    || path === 'shared/agents/postSyncPluginSourceAdoptionV1.mjs'",
    'ignition-desktop-adoption-active-owner-classification-missing');
  const gatewayClassification = contents[coordinator].match(/function isOpenClawPath\(path\) \{([\s\S]*?)\n\}/)?.[1];
  if (!gatewayClassification || gatewayClassification.includes('postSyncPluginSourceAdoptionV1.mjs')) {
    findings.push(ignitionDesktopFinding(coordinator, 'ignition-desktop-adoption-facade-spurious-gateway-owner'));
  }
  for (const value of ['getPostSyncOpenClawAdoptionScope(plan.internal.openClawPaths)',
    "if (scope && typeof adapters.adoptOpenClawSource === 'function')",
    'adoption.exactHeadProofOk === true && adoption.sourceHead === afterHead',
    '{ ...scope, nowMs: Date.now(), requireFresh: true }', 'if (!openClawAdoptionProof) return Object.freeze({',
    'const missingOpenClawProof = plan.openClawPathCount > 0 && !openClawAdoptionProof;',
    "if (record.openClawPathCount && !openClawAdoption) remaining.push('openclaw-approval');"]) {
    requireText(coordinator, value, 'ignition-desktop-adoption-coordinator-proof-required');
  }
  const refresh = 'scripts/battle-bridge-post-sync-refresh.mjs';
  for (const value of ['changedPaths: plan.internal.openClawPaths',
    'adapter: createFixedOpenClawAdoptionAdapter({ spawnSyncFn })',
    'const lock = await acquireLock(paths.workspaceRoot, now, { bootStartedAtMs });',
    'await rm(lock.lockPath, { force: true }).catch(() => {});']) {
    requireText(refresh, value, 'ignition-desktop-adoption-original-owner-lock-missing');
  }
  requireOrder(refresh, ['const lock = await acquireLock(', 'const execution = await executePostSyncRefreshPlan(',
    'await rm(lock.lockPath, { force: true })'], 'ignition-desktop-adoption-executed-outside-owner-lock');
  requireText(policy, 'projectPostSyncOpenClawAdoptionProof(record.openClawAdoptionProof, span.afterHead,',
    'ignition-desktop-adoption-durable-debt-proof-missing');
  requireText(policy, '(record.openClawPathCount > 0 && !openClawAdoption)',
    'ignition-desktop-adoption-durable-debt-proof-missing');
  const writer = 'shared/agents/sharedAgentWorkspaceStore.mjs';
  requireText(writer, 'const FORBIDDEN_KEY = /secret|token|session|env|password|credential|privatekey|private_key|api[_-]?key|cache|log/i;',
    'ignition-desktop-adoption-writer-redaction-widened');
  requireText(writer, "flag: 'wx', mode: 0o600, ...(options.durable ? { flush: true } : {})",
    'ignition-desktop-adoption-durable-writer-contract-missing');

  const wakeTest = 'integrations/openclaw/stephanos-ignite-command/lib/recovery-wake.test.mjs';
  requireText(wakeTest, 'realpathSync', 'ignition-desktop-wake-realpath-fixture-missing');
  requireText(wakeTest, "process.platform === 'win32' ? 'junction' : 'dir'", 'ignition-desktop-wake-junction-fixture-missing');
  const recoveryTest = 'shared/agents/openClawBattleBridgeRecoveryExecutorV1.test.mjs';
  for (const value of ['openclaw-gateway', 'githubSyncStartAllowed', 'arbitraryShellAllowed', 'callerSelectedTaskAllowed']) {
    requireText(recoveryTest, value, 'ignition-desktop-recovery-negative-proof-missing');
  }
  return Object.freeze(findings);
}

// This seam returns semantic findings only. It cannot mint a clean review,
// override production source pins or enable a new specialist dispatch route.
export function inspectWindowsAuthorityIgnitionDesktopSourcesForTest(contents) {
  if (!ignitionDesktopRecord(contents, WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1)
    || WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1.some((path) => typeof contents[path] !== 'string'
      || Buffer.byteLength(contents[path], 'utf8') < 1 || Buffer.byteLength(contents[path], 'utf8') > 256 * 1024)) {
    throw new TypeError('IGNITION_DESKTOP_SEMANTIC_TEST_SOURCE_ESTATE_INVALID');
  }
  return inspectIgnitionDesktopSources(contents);
}

function analyzeIgnitionDesktopRepair(input) {
  if (input.repository !== IGNITION_DESKTOP_REPOSITORY || input.prNumber !== 3549
    || input.branch !== IGNITION_DESKTOP_BRANCH || !ignitionDesktopLineage(input)
    || !ignitionDesktopEscalations(input.analysis)) return null;
  const findings = [];
  const contents = {};
  if (!ignitionDesktopArray(input.sources, WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1.length)) {
    findings.push(ignitionDesktopFinding(WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1[0], 'ignition-desktop-source-estate-incomplete'));
  } else {
    for (let index = 0; index < input.sources.length; index++) {
      const source = input.sources[index];
      if (!ignitionDesktopRecord(source, IGNITION_DESKTOP_SOURCE_FIELDS)
        || typeof source.path !== 'string' || !Object.hasOwn(WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_BLOBS_V1, source.path)
        || Object.hasOwn(contents, source.path)
        || source.schemaVersion !== 'stephanos.windows-authority-source.v1'
        || source.repository !== input.repository || source.ref !== input.sourceHead || source.exists !== true
        || typeof source.content !== 'string' || !Number.isSafeInteger(source.size)
        || source.size < 1 || source.size > 256 * 1024 || source.size !== Buffer.byteLength(source.content, 'utf8')
        || source.blobSha !== WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_BLOBS_V1[source.path]
        || source.blobSha !== gitBlobSha(source.content)) {
        findings.push(ignitionDesktopFinding(WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1[0], 'ignition-desktop-source-evidence-invalid'));
        continue;
      }
      contents[source.path] = source.content;
    }
    if (Object.keys(contents).length !== WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1.length && findings.length === 0) {
      findings.push(ignitionDesktopFinding(WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1[0], 'ignition-desktop-source-estate-incomplete'));
    }
    if (findings.length === 0) findings.push(...inspectIgnitionDesktopSources(contents));
  }
  const clean = findings.length === 0;
  return Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1', eligible: true, clean,
    reviewedSourceHead: input.sourceHead, reviewedBaseSha: input.baseSha,
    reviewedPaths: WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1,
    findings: Object.freeze(findings),
    proofRefs: Object.freeze(clean ? input.sources.map((source) =>
      `proofs/windows-authority/ignition-desktop-3549/${source.path}@${input.sourceHead}#${source.blobSha}:${source.size}`) : []),
    ...REVIEW_AUTHORITY_BOUNDARY,
    finalVerdict: clean ? 'WINDOWS_AUTHORITY_IGNITION_DESKTOP_REPAIR_CLEAN' : 'WINDOWS_AUTHORITY_IGNITION_DESKTOP_REPAIR_FINDINGS',
  });
}



const REVIEWER_3673_PR = 3673;
const REVIEWER_3673_REPOSITORY = 'Cheekyfellastef/stephan-os';
const REVIEWER_3673_BRANCH = 'patch-escrow/issue-1574-cbf4f4fcc0c3';
const REVIEWER_3673_RETAINED_PARENT = 'd7cdb7bdbc3f75c7877026ede865867b96c54edd';
const REVIEWER_3673_PROFILE = 'scripts/windows/SovereignReviewerProfileV1.cs';
const REVIEWER_3673_INSTALLER = 'scripts/windows/install-sovereign-reviewer-profile-v1.ps1';
const REVIEWER_3673_CONSUMER = 'scripts/sovereign-installed-reviewer-v1.mjs';
const REVIEWER_3673_HOST = 'scripts/windows/SovereignReviewerHostV1.cs';
const REVIEWER_3673_CHANGED_BLOBS = Object.freeze({
  'scripts/sovereign-installed-reviewer-native-v1.test.mjs': '2ead9f18adfd0454af44519818fb0d5dfc0292fe',
  [REVIEWER_3673_CONSUMER]: '437e302170c78fda803148b95bb127a66ed6de57',
  'scripts/sovereign-installed-reviewer-v1.test.mjs': 'b6eaeb862beed814f9eff535a99e7ff37737e112',
  [REVIEWER_3673_PROFILE]: '938e08e2b5b0943f42f173055d098842b292511c',
  [REVIEWER_3673_INSTALLER]: '0b66a46e773543b6d0c8cb4638b2cd39fb1ffbb3',
});
const REVIEWER_3673_SOURCES = Object.freeze({
  ...REVIEWER_3673_CHANGED_BLOBS,
  [REVIEWER_3673_HOST]: sovereignReviewerProfile.WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_BLOBS_V1[REVIEWER_3673_HOST],
});
const REVIEWER_3673_PATHS = Object.freeze(Object.keys(REVIEWER_3673_SOURCES));

function reviewer3673Receipt(eligible, findings, proofRefs = []) {
  const clean = eligible && findings.length === 0;
  return Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible, clean,
    reviewedPaths: eligible ? REVIEWER_3673_PATHS : Object.freeze([]),
    findings: Object.freeze(findings),
    proofRefs: Object.freeze(proofRefs),
    ...REVIEW_AUTHORITY_BOUNDARY,
    installerExecutionAuthority: false, accountCreationAuthority: false, signingAuthority: false,
    finalVerdict: clean ? 'WINDOWS_AUTHORITY_REVIEWER_3673_EXACT_SOURCE_CHECKS_CLEAN'
      : 'WINDOWS_AUTHORITY_REVIEWER_3673_REVIEW_HELD',
  });
}

function reviewer3673Finding(path, code) {
  return Object.freeze({ severity: 'P0', code, summary: code, path });
}

function reviewer3673OneReversal(text, added, old, baseline) {
  const match = text.indexOf(added);
  return match >= 0 && text.indexOf(added, match + added.length) < 0
    && gitBlobSha(text.slice(0, match) + old + text.slice(match + added.length)) === baseline;
}

// Independently bound only by the existing trusted hosted caller: the plain
// input objects do not confer provenance. Its planning call has no sources;
// its second call reads all six exact GitHub files at the reconciled head.
function analyzeReviewer3673ExactSuccessor(input) {
  const { sourceHead, baseSha, lineageEvidence: l, analysis: a, sources } = input;
  const sha = /^[a-f0-9]{40}$/;
  const c = l?.comparison;
  const findingPaths = [REVIEWER_3673_PROFILE, REVIEWER_3673_INSTALLER];
  const refs = Object.keys(REVIEWER_3673_CHANGED_BLOBS).map(p => 'proofs/changed-file/' + p);
  if (input.repository !== REVIEWER_3673_REPOSITORY || !sha.test(sourceHead || '')
    || !sha.test(baseSha || '') || sourceHead === baseSha
    || l?.schemaVersion !== 'stephanos.windows-authority-reconciliation-lineage.v1'
    || l?.repository !== input.repository || l.sourceHead !== sourceHead
    || l.sourceCommitSha !== sourceHead || l.baseSha !== baseSha
    || l.liveMainBeforeSha !== baseSha || l.liveMainAfterSha !== baseSha
    || !ignitionDesktopArray(l.parents, 2) || l.parents[0] !== REVIEWER_3673_RETAINED_PARENT
    || l.parents[1] !== baseSha || sourceHead === REVIEWER_3673_RETAINED_PARENT
    || c?.status !== 'ahead' || !Number.isSafeInteger(c.aheadBy) || c.aheadBy < 1
    || c.behindBy !== 0 || c.baseCommitSha !== baseSha || c.mergeBaseCommitSha !== baseSha
    || a?.schemaVersion !== 'stephanos.independent-security-analysis.v1'
    || a.verdict !== 'findings' || a.finalVerdict !== 'INDEPENDENT_SECURITY_REVIEW_FINDINGS'
    || a.counts?.P0 !== 2 || a.counts?.P1 !== 0 || a.counts?.P2 !== 0
    || !ignitionDesktopArray(a.findings, 2) || !ignitionDesktopArray(a.proofRefs, refs.length)
    || new Set(a.proofRefs).size !== refs.length || refs.some(ref => !a.proofRefs.includes(ref))
    || findingPaths.some(path => a.findings.filter(row => row?.path === path
      && row.code === 'unsupported-high-risk-surface' && row.severity === 'P0').length !== 1)) {
    return reviewer3673Receipt(false, []);
  }
  if (!ignitionDesktopArray(sources, REVIEWER_3673_PATHS.length)) {
    return reviewer3673Receipt(true, [reviewer3673Finding(REVIEWER_3673_INSTALLER, 'reviewer-3673-complete-exact-source-required')]);
  }
  const contents = new Map();
  const failures = [];
  for (const p of REVIEWER_3673_PATHS) {
    const rows = sources.filter(row => row?.path === p);
    const s = rows[0];
    const manifest = ['schemaVersion', 'repository', 'path', 'ref', 'exists', 'size', 'blobSha', 'content'];
    if (rows.length !== 1 || !ignitionDesktopRecord(s, manifest)
      || s.schemaVersion !== 'stephanos.windows-authority-source.v1' || s.repository !== input.repository
      || s.ref !== sourceHead || s.exists !== true || typeof s.content !== 'string'
      || !Number.isSafeInteger(s.size) || s.size <= 0 || s.size > 262144 || Buffer.byteLength(s.content) !== s.size
      || typeof s.blobSha !== 'string' || !sha.test(s.blobSha) || gitBlobSha(s.content) !== s.blobSha) {
      failures.push(reviewer3673Finding(p, 'reviewer-3673-source-custody-not-proven'));
      continue;
    }
    contents.set(p, s);
  }
  if (failures.length) return reviewer3673Receipt(true, failures);
  const profile = contents.get(REVIEWER_3673_PROFILE).content;
  const installer = contents.get(REVIEWER_3673_INSTALLER).content;
  const consumer = contents.get(REVIEWER_3673_CONSUMER).content;
  const originalPins = sovereignReviewerProfile.WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_BLOBS_V1;
  const identityGuard = [
    'if($reviewer.Value -cne $ReviewerSid -or $reviewer.Value -ceq $installerSid){',
    " throw 'REVIEWER_INSTALL_DISTINCT_CANONICAL_PRINCIPAL_REQUIRED'",
    '}',
    '',
  ].join('\n');
  const activeInstaller = sovereignReviewerProfile.activePowerShell(installer);
  const installerIdentity = activeInstaller.indexOf('$installerSid=$identity.User.Value');
  const existingReviewer = activeInstaller.indexOf('[void]$reviewer.Translate([Security.Principal.NTAccount])');
  const distinctReviewerDeny = activeInstaller.indexOf(identityGuard);
  const firstInstallDirectory = activeInstaller.indexOf("New-ProtectedDirectory 'C:\\Program Files\\Stephanos';New-ProtectedDirectory $root");
  if (!(installerIdentity >= 0 && existingReviewer > installerIdentity
    && distinctReviewerDeny > existingReviewer && firstInstallDirectory > distinctReviewerDeny
    && reviewer3673OneReversal(installer, identityGuard, '', originalPins[REVIEWER_3673_INSTALLER]))) {
    failures.push(reviewer3673Finding(REVIEWER_3673_INSTALLER, 'reviewer-3673-canonical-distinct-identity-before-write-not-proven'));
  }
  const inference = 'return pins.ActualSid==pins.Installation.ReviewerSid&&!pins.Administrator';
  if (!reviewer3673OneReversal(profile, inference + '\n        &&pins.ActualSid!=pins.Installation.InstallerSid;',
    inference + ';', originalPins[REVIEWER_3673_PROFILE])) {
    failures.push(reviewer3673Finding(REVIEWER_3673_PROFILE, 'reviewer-3673-native-nonadmin-installer-separation-not-proven'));
  }
  const readback = '&& r.principalMatchesProfile===true&&r.principalAdministrator===false';
  if (!reviewer3673OneReversal(consumer, readback + '\n      &&r.principalDiffersFromInstaller===true;',
    readback + ';', '461a941d9cb796006805f484a8426ac8df56a52b')) {
    failures.push(reviewer3673Finding(REVIEWER_3673_CONSUMER, 'reviewer-3673-observed-installer-separation-not-proven'));
  }
  for (const [path, row] of contents) {
    if (row.blobSha !== REVIEWER_3673_SOURCES[path]) failures.push(reviewer3673Finding(path, 'reviewer-3673-foreign-source-change'));
  }
  const proofRefs = failures.length ? [] : [...contents].map(([p, row]) =>
    'proofs/windows-authority-reviewer-3673/' + p + '@' + sourceHead + '#' + row.blobSha + ':' + row.size);
  return reviewer3673Receipt(true, failures, proofRefs);
}


const STEAM3681_BRANCH = 'fix/starfield2vr-basic-steam-button-five';
const STEAM3681_RETAINED_PARENT = '070b92315321b37e35c408b37a98b975cb896152';
const STEAM3681_REPOSITORY = 'Cheekyfellastef/stephan-os';
const STEAM3681_REF = /^[0-9a-f]{40}$/;
const STEAM3681_LAUNCHER='scripts/windows/launch-starfield-vr.ps1';
const STEAM3681_SPLASH='scripts/windows/launch-starfield-vr-with-splash.ps1';
const STEAM3681_TESTS='scripts/starfield-vr-launcher-source.test.mjs';
const STEAM3681_BLOBS=new Map([[STEAM3681_LAUNCHER,'2e3c9a9647b9be0ea5c2c1deb68dcbbcf5a83254'],[STEAM3681_SPLASH,'61613c34a57f349e46ea2704264ee05cde53a18e'],[STEAM3681_TESTS,'d945837c1bdfaa6d06bcea90071bb6746c3aac97']]);
function inspect3681SteamDispatch(source){
 const normalized=source.replace(/\r\n/g,'\n');
 const split=normalized.split('\nif ($BasicSteamMode) {\n');
 if(split.length!==2)return false;
 const prefix=split[0], after=split[1];
 const close=after.indexOf('\n}\n');
 if(close<0)return false;
 const lines=after.slice(0,close).split('\n').map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
 const pinnedGuard=[
   "if ($ReadinessOnly -and $BasicSteamMode -ne 'Check') { exit 2 }",
   "$basicSteamExecutable = 'C:\\Program Files (x86)\\Steam\\steam.exe'",
   'if (-not (Test-Starfield2VrBasicSteamReady -SteamExecutable $basicSteamExecutable)) { exit 2 }',
   "if ($BasicSteamMode -eq 'Check') { exit 0 }",
   'try {',
   "Start-Process -FilePath $basicSteamExecutable -ArgumentList '-applaunch','1716740' -ErrorAction Stop",
   'exit 0','}','catch { exit 3 }'
 ];
 const starts=normalized.split('\n').map(x=>x.trim()).filter(x=>!x.startsWith('#') && /(?:^|[=\s])Start-Process(?:\s|$)/i.test(x));
 const readiness=['[ValidateSet(\'Check\', \'Launch\')][string]$BasicSteamMode','Test-BasicSteamOrdinaryPath','Get-AuthenticodeSignature -LiteralPath $SteamExecutable',"'Valve Corp.'","'active-verified'","'official-v1.3.0'","'Starfield.exe'","'dxgi.dll'","'openxr_loader.dll'","Get-FileHash -LiteralPath $target -Algorithm SHA256",'"StateFlags"','"BytesToDownload"','"BytesToStage"','Get-Process Starfield,sfse_loader,ModOrganizer'];
 return JSON.stringify(lines)===JSON.stringify(pinnedGuard)
  && readiness.every(x=>prefix.includes(x))
  && starts.length===4
  && starts.includes("Start-Process -FilePath $basicSteamExecutable -ArgumentList '-applaunch','1716740' -ErrorAction Stop")
  && starts.includes('return Start-Process -FilePath $ExecutablePath -WorkingDirectory $WorkingDirectory -PassThru')
  && starts.includes('$companionProcess = Start-Process -FilePath $companionExecutable -PassThru')
  && starts.includes('Start-Process -FilePath $metaClientPath | Out-Null')
  && normalized.includes("if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {");
}

const STEAM3681_PATHS = Object.freeze([...STEAM3681_BLOBS.keys()]);
const STEAM3681_UPSTREAM_ESCALATION_PATHS = Object.freeze([STEAM3681_SPLASH, STEAM3681_LAUNCHER]);

function reviewSteam3681ExactSuccessor(input) {
  const {sourceHead: head, baseSha: base, analysis: a, lineageEvidence: lineage, sources} = input;
  const match = lineage?.comparison;
  const finding = (code, path = STEAM3681_LAUNCHER) => Object.freeze({severity:'P0', code, summary:code, path});
  const output = (eligible, findings, proofRefs = []) => Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible, clean: eligible && findings.length === 0,
    reviewedPaths: eligible ? STEAM3681_PATHS : Object.freeze([]),
    findings: Object.freeze(findings), proofRefs: Object.freeze(proofRefs),
    ...REVIEW_AUTHORITY_BOUNDARY,
    installerExecutionAuthority: false, signingAuthority: false, gameLaunchAuthority: false,
    finalVerdict: eligible && findings.length === 0
      ? 'WINDOWS_AUTHORITY_STARFIELD_STEAM_3681_EXACT_SOURCE_CHECKS_CLEAN'
      : 'WINDOWS_AUTHORITY_STARFIELD_STEAM_3681_REVIEW_HELD',
  });
  const refs = STEAM3681_PATHS.map(path => 'proofs/changed-file/' + path);
  if (input.repository !== STEAM3681_REPOSITORY || typeof head !== 'string' || !STEAM3681_REF.test(head)
    || typeof base !== 'string' || !STEAM3681_REF.test(base) || head === base || head === STEAM3681_RETAINED_PARENT
    || lineage?.schemaVersion !== 'stephanos.windows-authority-reconciliation-lineage.v1'
    || lineage.repository !== input.repository || lineage.sourceHead !== head || lineage.sourceCommitSha !== head
    || lineage.baseSha !== base || lineage.liveMainBeforeSha !== base || lineage.liveMainAfterSha !== base
    || !ignitionDesktopArray(lineage.parents, 2)
    || lineage.parents[0] !== STEAM3681_RETAINED_PARENT || lineage.parents[1] !== base
    || match?.status !== 'ahead' || match.behindBy !== 0 || !Number.isSafeInteger(match.aheadBy) || match.aheadBy < 1
    || match.baseCommitSha !== base || match.mergeBaseCommitSha !== base
    || a?.schemaVersion !== 'stephanos.independent-security-analysis.v1'
    || a.verdict !== 'findings' || a.finalVerdict !== 'INDEPENDENT_SECURITY_REVIEW_FINDINGS'
    || a.counts?.P0 !== 2 || a.counts?.P1 !== 0 || a.counts?.P2 !== 0
    || !ignitionDesktopArray(a.findings, 2)
    || STEAM3681_UPSTREAM_ESCALATION_PATHS.some(path => a.findings.filter(f => f?.code === 'unsupported-high-risk-surface' && f.severity === 'P0' && f.path === path).length !== 1)
    || !ignitionDesktopArray(a.proofRefs, refs.length)
    || new Set(a.proofRefs).size !== refs.length || refs.some(ref => !a.proofRefs.includes(ref))) return output(false, []);

  if (!ignitionDesktopArray(sources, STEAM3681_PATHS.length)) {
    return output(true, [finding('starfield-steam-3681-complete-exact-source-required')]);
  }
  const byPath = new Map();
  for (const source of sources) {
    const fields = ['schemaVersion','repository','path','ref','exists','size','blobSha','content'];
    if (!ignitionDesktopRecord(source, fields) || !STEAM3681_BLOBS.has(source.path) || byPath.has(source.path)
      || source.schemaVersion !== 'stephanos.windows-authority-source.v1' || source.repository !== input.repository
      || source.ref !== head || source.exists !== true || typeof source.content !== 'string'
      || !Number.isSafeInteger(source.size) || source.size < 1 || source.size > 262144
      || Buffer.byteLength(source.content) !== source.size || source.blobSha !== STEAM3681_BLOBS.get(source.path)
      || gitBlobSha(source.content) !== source.blobSha) return output(true,[finding('starfield-steam-3681-source-estate-mismatch')]);
    byPath.set(source.path,source);
  }
  if (!inspect3681SteamDispatch(byPath.get(STEAM3681_LAUNCHER).content)
    || !/\$basicSteamButton\.Add_Click\(\{\s*Start-BasicSteamRequest -Mode Launch/.test(byPath.get(STEAM3681_SPLASH).content)
    || !/\$form\.Add_Shown\(\{\s*Start-BasicSteamRequest -Mode Check/.test(byPath.get(STEAM3681_SPLASH).content))
    return output(true,[finding('starfield-steam-3681-scope-or-click-boundary-mismatch')]);
  return output(true,[],STEAM3681_PATHS.map(p=>'proofs/windows-authority-starfield-steam-3681/'+p+'@'+head+'#'+byPath.get(p).blobSha+':'+byPath.get(p).size));
}

const STEAM3693_BRANCH = 'patch-escrow/issue-1769-b6e217ebb74d';
const STEAM3693_RETAINED_PARENT = '8771b2f5fb44fa8913924593d7c2e80e0bb37cd6';
const STEAM3693_FIXTURE = 'scripts/windows/test-starfield-vr-xbox-steam-profile.ps1';
const STEAM3693_BLOBS = new Map([
  [STEAM3681_LAUNCHER, '6bcc8ac457ab4fdc9c388e4ea54c59d1203b245f'],
  [STEAM3681_SPLASH, 'c709c834839ad14fed54fc385edaae394b85b5df'],
  [STEAM3693_FIXTURE, 'a1edff9dd63b424ab9ec66881c96ed0d0bbe1336'],
]);
const STEAM3693_PATHS = Object.freeze([...STEAM3693_BLOBS.keys()]);

function reviewSteam3693ExactSuccessor(input) {
  const {sourceHead: head, baseSha: base, analysis: a, lineageEvidence: lineage, sources} = input;
  const match = lineage?.comparison;
  const output = (eligible, reason, proofRefs = []) => Object.freeze({
    schemaVersion:'stephanos.windows-authority-specialist-review.v1',
    eligible, clean:eligible && !reason, reviewedPaths:eligible ? STEAM3693_PATHS : Object.freeze([]),
    findings:Object.freeze(reason ? [Object.freeze({severity:'P0',code:reason,summary:reason,path:STEAM3681_LAUNCHER})] : []),
    proofRefs:Object.freeze(proofRefs), ...REVIEW_AUTHORITY_BOUNDARY,
    installerExecutionAuthority:false, signingAuthority:false, gameLaunchAuthority:false,
    finalVerdict:eligible && !reason ? 'WINDOWS_AUTHORITY_STARFIELD_STEAM_3693_EXACT_SOURCE_CHECKS_CLEAN' : 'WINDOWS_AUTHORITY_STARFIELD_STEAM_3693_REVIEW_HELD',
  });
  const refs = STEAM3693_PATHS.map(path => 'proofs/changed-file/' + path);
  if (input.repository !== STEAM3681_REPOSITORY || input.prNumber !== 3693 || input.branch !== STEAM3693_BRANCH
    || typeof head !== 'string' || !STEAM3681_REF.test(head) || typeof base !== 'string' || !STEAM3681_REF.test(base)
    || head === base || head === STEAM3693_RETAINED_PARENT || base === STEAM3693_RETAINED_PARENT
    || lineage?.schemaVersion !== 'stephanos.windows-authority-reconciliation-lineage.v1'
    || lineage.repository !== input.repository || lineage.sourceHead !== head || lineage.sourceCommitSha !== head
    || lineage.baseSha !== base || lineage.liveMainBeforeSha !== base || lineage.liveMainAfterSha !== base
    || !ignitionDesktopArray(lineage.parents,2) || lineage.parents[0] !== STEAM3693_RETAINED_PARENT || lineage.parents[1] !== base
    || match?.status !== 'ahead' || match.behindBy !== 0 || !Number.isSafeInteger(match.aheadBy) || match.aheadBy < 1
    || match.baseCommitSha !== base || match.mergeBaseCommitSha !== base
    || a?.schemaVersion !== 'stephanos.independent-security-analysis.v1'
    || a.verdict !== 'findings' || a.finalVerdict !== 'INDEPENDENT_SECURITY_REVIEW_FINDINGS'
    || a.counts?.P0 !== 3 || a.counts?.P1 !== 0 || a.counts?.P2 !== 0
    || !ignitionDesktopArray(a.findings,3)
    || STEAM3693_PATHS.some(path=>a.findings.filter(f=>f?.code==='unsupported-high-risk-surface' && f.severity==='P0' && f.path===path).length!==1)
    || !ignitionDesktopArray(a.proofRefs,refs.length) || new Set(a.proofRefs).size!==refs.length || refs.some(ref=>!a.proofRefs.includes(ref))) return output(false);
  if (!ignitionDesktopArray(sources,STEAM3693_PATHS.length)) return output(true,'starfield-steam-3693-complete-exact-source-required');
  const byPath = new Map();
  for (const row of sources) {
    const fields = ['schemaVersion','repository','path','ref','exists','size','blobSha','content'];
    if (!ignitionDesktopRecord(row,fields) || !STEAM3693_BLOBS.has(row.path) || byPath.has(row.path)
      || row.schemaVersion !== 'stephanos.windows-authority-source.v1' || row.repository !== input.repository
      || row.ref !== head || row.exists !== true || typeof row.content !== 'string'
      || !Number.isSafeInteger(row.size) || row.size < 1 || row.size > 262144
      || Buffer.byteLength(row.content) !== row.size || row.blobSha !== STEAM3693_BLOBS.get(row.path)
      || gitBlobSha(row.content) !== row.blobSha) return output(true,'starfield-steam-3693-source-estate-mismatch');
    byPath.set(row.path,row);
  }
  const launch=byPath.get(STEAM3681_LAUNCHER).content;
  const splash=byPath.get(STEAM3681_SPLASH).content;
  const fixture=byPath.get(STEAM3693_FIXTURE).content;
  const stock="if ($observedProxySha256 -ieq $stockProxySha256)";
  const xbox="elseif ($observedProxySha256 -ieq $xboxProxySha256)";
  const xboxAt=launch.indexOf(xbox);
  const exactXboxLines=[
    "steam-xbox-launch-profile.json'",'Test-BasicSteamOrdinaryPath -Path $receiptPath',
    "$receiptFile.Length -gt 4096","steamAppId = '1716740'","workflowRun = '50547832952'",
    "buildArtifact = '17333952841'","$property.Value -isnot [string]",
    "$property.Value -cne $expectedReceipt[$key]",
  ];
  if (!inspect3681SteamDispatch(launch) || !launch.includes(stock) || xboxAt<launch.indexOf(stock)
    || !launch.slice(0,xboxAt).includes('steam-temporary-switch-verified.json')
    || exactXboxLines.some(line=>!launch.slice(xboxAt).includes(line))
    || !/\$basicSteamButton\.Add_Click\(\{\s*Start-BasicSteamRequest -Mode Launch/.test(splash)
    || !/\$form\.Add_Shown\(\{\s*Start-BasicSteamRequest -Mode Check/.test(splash)
    || !fixture.includes("function Mock-Start-Process { throw 'No fixture may send a real launch.' }")) return output(true,'starfield-steam-3693-scope-or-click-boundary-mismatch');
  return output(true,null,STEAM3693_PATHS.map(p=>'proofs/windows-authority-starfield-steam-3693/'+p+'@'+head+'#'+byPath.get(p).blobSha+':'+byPath.get(p).size));
}


// #1574 / PR #3687. A proposed source-only profile, usable only after
// independent approval of this router through protected reviewer bootstrap.
// Its output cannot bootstrap itself, enroll a reviewer or authorize Windows.
export const WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1 = Object.freeze({
  'scripts/battle-bridge-monitor-multiplexer-control-plane.test.mjs': '8d39ec19055dc654649e42c0877d834df83ecc13',
  'scripts/battle-bridge-post-sync-refresh.mjs': 'ed7e333a7e6b4d0dd637c910952fa9b5442d348e',
  'scripts/battle-bridge-post-sync-refresh.test.mjs': 'a9e122c0d336cc7842902549425b40df9795d0f6',
  'scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs': 'fdbf73299fe38dbde54d37cebe4292128b3bc979',
  'scripts/sovereign-commander-handoff-v1.test.mjs': '44b6053aaf5e62785c68811262a54e25b488f343',
  'scripts/sovereign-commander-http.mjs': '581639c2ecf12fd83df19dc3982f3cf60dd03ed8',
  'scripts/sovereign-fixed-runtime-directory-package-v1.test.mjs': 'e383f474368c18128586e00bce36947e2883b48e',
  'scripts/windows/run-sovereign-commander-hidden.ps1': 'd7bd9baa0b60f961f339d4557d3710a9b48bc34b',
  'shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs': '7c5b0d24fcb0dfdeb704561ceef4e7032589be65',
  'shared/agents/postSyncRuntimeRefreshCoordinator.mjs': '1cd61b2082f6e47574e9c565585770707edee09e',
  'shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs': '45c83c5bf358425cbd4e564616a1e31bf8b7fd85',
  'shared/agents/postSyncRuntimeRefreshNativeBuildOwnership.test.mjs': '99bc1aa6ffaf73fe0541787e91460cee21fa3b11',
  'shared/agents/sovereignCommanderWindows.test.mjs': '1174ece78cb6b66f9eb05161c950840d3545d4d8',
});
const COMMANDER_HANDOFF_PATHS = Object.freeze(Object.keys(WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1));
const COMMANDER_HANDOFF_RUNNER = 'scripts/windows/run-sovereign-commander-hidden.ps1';
const COMMANDER_HANDOFF_HEAD = '7d86be89ecfeb5a7e0d88c28310f0bf614314c9f';
const COMMANDER_HANDOFF_BASE = '6460658ac7e49d9f3372799dac3f0c29771a8713';
const COMMANDER_HANDOFF_PARENT = 'd81e078e55ce0e0a538fc1ee46b6c53870d1299c';
// Exact independently reviewed prior reconciliation. The only permitted new
// pin preserves #3735's passive checker classification; no generic lineage
// relaxation, new Windows execution authority, or self-qualification.
const COMMANDER_HANDOFF_RECONCILED_HEAD = 'bb251f2095b9ad08f749599cb6c6c1fdc13b6273';
const COMMANDER_HANDOFF_RECONCILED_BASE = '2cfdc37a05654650a3707afb8233cb20f90605cd';
const COMMANDER_HANDOFF_SUCCESSOR_COORDINATOR = 'a0fefe92f7d8f6b78eaef3b9fcc53316dc237f40';



const COMMANDER_HANDOFF_BASE_BINDINGS = Object.freeze({
  'scripts/sovereign-maintenance-custody-store-v1.mjs': '3f234df550c3b46f152a9b17a514be0771d4585f',
  'scripts/battle-bridge-ignition-supervisor.mjs': '0b3544256e7171a0ae99ca723d5c4a22849a1032',
  'scripts/sovereign-fixed-runtime-parent-v1.mjs': '8eb4ce2b42d6a3049443def99c122598229c4803',
  'shared/agents/sovereignMaintenanceAdmissionV1.mjs': '5e3aa57c9ac97aa9d59eea7ef5fc158389736d24',
  'scripts/windows/SovereignFixedRuntimeHostV1.cs': 'f007f370a839952dceaaa9cb26262a728075794e',
  'scripts/windows/stephanos-core-process-observation.ps1': '318505c945bb3ef810d64a4de9ef0f6e79417f9e',
  'scripts/independent-merge-security-review-with-windows-specialist-v1.mjs': '66f8a656b77f41d2f042790a1762a3cc05605566',
  'scripts/independent-merge-security-review-v2.mjs': '7b8a746d05b526875c5fecf5332f6df1ebea4774',
  'shared/agents/operatorMergeApprovalGateV2.mjs': 'd47327f2e44c997b6e7652b6ebd13a7c5a31b82f',
});
const COMMANDER_HANDOFF_SOURCE_PINS = Object.freeze({ ...WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1,
  ...COMMANDER_HANDOFF_BASE_BINDINGS });
const COMMANDER_HANDOFF_ESTATE = Object.freeze(Object.keys(COMMANDER_HANDOFF_SOURCE_PINS));

// Independently audit the three effect/receipt boundaries even after the
// exact byte gate. This finite source model never runs the reviewed scripts.
export function inspectCommanderHandoffContractsForTest(contents) {
  const violations = [];
  const segment = (raw, start, end) => {
    const source = raw.replace(/\r\n/g, '\n').split('\n')
      .filter(line => !/^\s*(?:#|\/\/)/.test(line)).join('\n');
    const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
    return a < 0 || b < 0 ? '' : source.slice(a, b);
  };
  const ordered = (source, ...marks) => {
    let after = 0;
    for (const mark of marks) {
      const i = source.indexOf(mark, after);
      if (i < 0) return false;
      after = i + mark.length;
    }
    return true;
  };
  const runner = contents[COMMANDER_HANDOFF_RUNNER] ?? '';
  const request = segment(runner, 'function Request-CommanderIdleHandoff', 'function Test-CommanderSuccessor');
  const transition = segment(runner, '$handoffCompleted = $false', '$transition.Dispose()');
  if (!ordered(request, '$Candidate.ExecutablePath -ne $canonicalNode', '$target -cne (Get-CommanderCheckoutHead)',
    '$listeners[0].OwningProcess -ne $owner.Id', 'http://127.0.0.1:$port/watchdog/retire-idle',
    '-MaximumRedirection 0', '$owner.WaitForExit(10000)', '$owner.ExitCode -ne 0',
    '$remaining.Count -eq 0 -and $bound.Count -eq 0')
    || !ordered(transition, '$healthBefore.timeoutCustodyHeld -eq $true',
      '$healthBefore.maintenanceInFlight -eq $true', '$before.Count -eq 0 -or $retired',
      '(Get-CommanderCheckoutHead) -cne $retirement.target', 'Start-Process -FilePath $canonicalNode',
      'Test-CommanderSuccessor -Retirement $retirement', 'RETIRED_WITHOUT_SUCCESSOR_PROOF')
    || (transition.match(/\bStart-Process\b/g) ?? []).length !== 1
    || /\b(?:Stop-Process|taskkill|Invoke-Expression|Restart-Computer|Start-ScheduledTask)\b/i.test(request + transition))
    violations.push('commander-handoff-runner-contract-unproven');

  const http = contents['scripts/sovereign-commander-http.mjs'] ?? '';
  const fence = segment(http, '    freezeIdleOwner: () =>', '    stop: () =>');
  const handler = segment(http, "url.pathname === '/watchdog/retire-idle'", 'if (await caravanHandler');
  const budget = segment(http, 'const readBoundedHandoffSource =', '  let handlers =');
  const worker = segment(http, 'function readHandoffSourceOffThread()', 'export async function runSovereignCommanderHttpServer');
  if (!ordered(fence, 'nativeCyclePromise', 'state.maintenanceInFlight', 'state.timeoutCustodyHeld',
    'custodyStore?.status()?.held !== false', 'stopped = true')
    || !ordered(handler, "req.socket.remoteAddress !== '127.0.0.1'", 'safeTokenEqual(mac,',
      'await readBoundedHandoffSource(res, expires)', 'observedTarget !== target', '!idleForThisResponse()',
      '!continuousRepairGuardian.freezeIdleOwner()', 'retiring = true', 'server.close()', 'frozen: true')
    || !ordered(budget, 'if (handoffSourceInFlight)', 'Math.min(8000, expires - Date.now())',
      'handoffSourceInFlight = true', '.finally(() => { handoffSourceInFlight = false; })',
      "res.once('close', onClose)", 'setTimeout(onClose, budget)')
    || !ordered(worker, 'new Worker(new URL(import.meta.url)', 'execArgv: []',
      "worker.once('exit', code => resolve(!failed && code === 0 && messages === 1")
    || !ordered(http, "if (!isMainThread && workerData === 'stephanos-commander-handoff-source-v1')",
      'parentPort.postMessage(readMaintenanceRecoverySourceV1())', 'else if (isMainThread &&')
    || /\b(?:spawn|spawnSync|exec|execFile|eval|Function)\s*\(/.test(handler + worker))
    violations.push('commander-handoff-http-contract-unproven');

  const refresh = segment(contents['scripts/battle-bridge-post-sync-refresh.mjs'] ?? '',
    '    refreshSovereignCommander({', '    refresh');
  if (!ordered(refresh, 'run-sovereign-commander-hidden.ps1', "'-RequireCapabilityVersion', requiredCapabilityVersion",
    "handoffDisposition === 'VERIFIED_THIS_INVOCATION'", "handoffDisposition === 'NO_HANDOFF_PROOF'",
    'result.exitedNormally && [0, 3, 4, 5].includes(result.status)',
    'residentBound && (verifiedHandoff || ordinary)', 'exactHeadProofOk = receiptValid && checkoutMatches',
    'handoffCompleted: exactHeadProofOk && verifiedHandoff'))
    violations.push('commander-handoff-refresh-contract-unproven');
  return Object.freeze(violations);
}
function commanderHandoffLineage(input) {
  const { repository, sourceHead, baseSha, lineageEvidence: lineage } = input;
  if (typeof sourceHead !== 'string' || typeof baseSha !== 'string'
    || !IGNITION_DESKTOP_SHA.test(sourceHead) || !IGNITION_DESKTOP_SHA.test(baseSha)
    || sourceHead === baseSha || !ignitionDesktopRecord(lineage, IGNITION_DESKTOP_LINEAGE_FIELDS)
    || lineage.schemaVersion !== 'stephanos.windows-authority-reconciliation-lineage.v1'
    || lineage.repository !== repository || lineage.sourceHead !== sourceHead
    || lineage.sourceCommitSha !== sourceHead || lineage.baseSha !== baseSha
    || lineage.liveMainBeforeSha !== baseSha || lineage.liveMainAfterSha !== baseSha
    || !ignitionDesktopRecord(lineage.comparison, ['status', 'aheadBy', 'behindBy', 'baseCommitSha', 'mergeBaseCommitSha'])) return false;
  const comparison = lineage.comparison;
  if (comparison.status !== 'ahead' || !Number.isSafeInteger(comparison.aheadBy) || comparison.aheadBy < 1
    || comparison.behindBy !== 0 || comparison.baseCommitSha !== baseSha
    || comparison.mergeBaseCommitSha !== baseSha) return false;
  if (sourceHead === COMMANDER_HANDOFF_HEAD) return baseSha === COMMANDER_HANDOFF_BASE
    && ignitionDesktopArray(lineage.parents, 1) && lineage.parents[0] === COMMANDER_HANDOFF_PARENT ? 'original' : false;
  // Preserve the original direct reconciliation profile exactly. Only the
  // already reviewed bb251f... anchor has one further preservation successor.
  if (!ignitionDesktopArray(lineage.parents, 2) || lineage.parents[1] !== baseSha
    || baseSha === COMMANDER_HANDOFF_BASE || baseSha === COMMANDER_HANDOFF_HEAD) return false;
  if (lineage.parents[0] === COMMANDER_HANDOFF_HEAD)
    return sourceHead === COMMANDER_HANDOFF_RECONCILED_HEAD && baseSha === COMMANDER_HANDOFF_RECONCILED_BASE ? 'original' : false;
  if (lineage.parents[0] !== COMMANDER_HANDOFF_RECONCILED_HEAD
    || sourceHead === COMMANDER_HANDOFF_RECONCILED_HEAD
    || baseSha === COMMANDER_HANDOFF_RECONCILED_HEAD
    || baseSha === COMMANDER_HANDOFF_RECONCILED_BASE) return false;
  return 'preservation-successor';
}

function analyzeCommanderHandoffExactSuccessor(input) {
  const { repository, analysis, sources, sourceHead, baseSha } = input;
  const result = (code, clean = false, paths = COMMANDER_HANDOFF_ESTATE) => Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible: paths.length > 0, clean, reviewedPaths: paths,
    reviewedSourceHead: clean ? sourceHead : '', reviewedBaseSha: clean ? baseSha : '',
    findings: Object.freeze(clean ? [] : [Object.freeze({
      severity: 'P0', path: COMMANDER_HANDOFF_RUNNER, code,
      summary: 'The Commander handoff needs the exact independently reviewed source and current protected lineage.',
    })]),
    proofRefs: Object.freeze(clean ? paths.map(path => 'proofs/windows-authority-commander-handoff/' + path) : []),
    ...REVIEW_AUTHORITY_BOUNDARY,
    finalVerdict: clean ? 'WINDOWS_AUTHORITY_COMMANDER_HANDOFF_SOURCE_CLEAN'
      : 'WINDOWS_AUTHORITY_COMMANDER_HANDOFF_SOURCE_HELD',
  });
  if (!ownCompositeReviewData(analysis, ['findings', 'counts', 'verdict', 'proofRefs'])
    || !ignitionDesktopRecord(analysis.counts, ['P0', 'P1', 'P2'])
    || analysis.counts.P0 !== 1 || analysis.counts.P1 !== 0 || analysis.counts.P2 !== 0
    || analysis.verdict !== 'findings' || (Object.hasOwn(analysis, 'clean') && analysis.clean !== false)
    || !ignitionDesktopArray(analysis.findings, 1)
    || !ownCompositeReviewData(analysis.findings[0], ['severity', 'code', 'path'])
    || analysis.findings[0].severity !== 'P0' || analysis.findings[0].code !== 'unsupported-high-risk-surface'
    || analysis.findings[0].path !== COMMANDER_HANDOFF_RUNNER)
    return result('commander-handoff-generic-findings-preserved', false, Object.freeze([]));

  const lineageProfile = commanderHandoffLineage(input);
  if (repository !== 'Cheekyfellastef/stephan-os' || !lineageProfile)
    return result('commander-handoff-lineage-unproven', false, Object.freeze([]));
  const sourcePins = lineageProfile === 'preservation-successor' ? Object.freeze({
    ...COMMANDER_HANDOFF_SOURCE_PINS,
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs': COMMANDER_HANDOFF_SUCCESSOR_COORDINATOR,
  }) : COMMANDER_HANDOFF_SOURCE_PINS;
  if (!ignitionDesktopArray(analysis.proofRefs, COMMANDER_HANDOFF_PATHS.length)
    || new Set(analysis.proofRefs).size !== COMMANDER_HANDOFF_PATHS.length
    || COMMANDER_HANDOFF_PATHS.some(path => !analysis.proofRefs.includes('proofs/changed-file/' + path)))
    return result('commander-handoff-changed-inventory-unproven', false, Object.freeze([]));
  if (!ignitionDesktopArray(sources, COMMANDER_HANDOFF_ESTATE.length)) return result('commander-handoff-source-estate-incomplete');
  const remaining = new Set(COMMANDER_HANDOFF_ESTATE);
  const contents = Object.create(null);
  for (const source of sources) {
    if (!ignitionDesktopRecord(source, IGNITION_DESKTOP_SOURCE_FIELDS)
      || source.schemaVersion !== 'stephanos.windows-authority-source.v1'
      || source.repository !== repository || source.ref !== sourceHead || source.exists !== true
      || typeof source.path !== 'string' || !remaining.delete(source.path)
      || typeof source.content !== 'string' || !Number.isSafeInteger(source.size)
      || source.size <= 0 || source.size > 262144 || source.size !== Buffer.byteLength(source.content)
      || source.blobSha !== sourcePins[source.path]
      || gitBlobSha(source.content) !== source.blobSha) return result('commander-handoff-exact-source-unproven');
    contents[source.path] = source.content;
  }
  const violations = inspectCommanderHandoffContractsForTest(contents);
  if (violations.length) return result(violations[0]);
  return result('', true);
}

export function analyzeWindowsAuthoritySpecialistReview(input = {}) {
  // A caller-controlled root Proxy can execute traps inside any downstream
  // specialist before composite evidence classification begins. A revoked
  // Proxy is equally untrusted; types.isProxy inspects both without traps.
  if (types.isProxy(input)) {
    return Object.freeze({
      schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
      eligible: false,
      clean: false,
      reviewedPaths: Object.freeze([]),
      findings: Object.freeze([]),
      proofRefs: Object.freeze([]),
      ...REVIEW_AUTHORITY_BOUNDARY,
      finalVerdict: 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_ROOT_PROXY',
    });
  }
  // Validate the actual root review identity fields before child dispatch.
  // Unrelated extension accessors are not read by the existing router and
  // must not invalidate otherwise literal, independently pinned P0 evidence.
  // Keep the Proxy guard first so no Proxy trap can run.
  const rootPrototype = input && typeof input === 'object' ? Object.getPrototypeOf(input) : undefined;
  const rootIdentityFields = ['repository', 'prNumber', 'branch', 'sourceHead', 'baseSha', 'analysis', 'sources', 'lineageEvidence'];
  const rootScalarFields = new Set(['repository', 'prNumber', 'branch', 'sourceHead', 'baseSha']);
  const literalRoot = input && typeof input === 'object' && !Array.isArray(input)
    && (rootPrototype === Object.prototype || rootPrototype === null)
    && rootIdentityFields.every((key) => {
      const field = Object.getOwnPropertyDescriptor(input, key);
      if (!field) return true;
      if (!Object.hasOwn(field, 'value')) return false;
      if (!rootScalarFields.has(key) || field.value === undefined || field.value === null) return true;
      return typeof field.value === 'string' || (key === 'prNumber' && Number.isSafeInteger(field.value));
    });
  if (!literalRoot) {
    return Object.freeze({
      schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
      eligible: false,
      clean: false,
      reviewedPaths: Object.freeze([]),
      findings: Object.freeze([]),
      proofRefs: Object.freeze([]),
      ...REVIEW_AUTHORITY_BOUNDARY,
      finalVerdict: 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_ROOT_EVIDENCE',
    });
  }
  // A literal root can conceal an executable Proxy in a nested finding,
  // source or lineage array. Check before any sibling specialist dispatch.
  const untrustedNestedEvidence = ['analysis', 'sources', 'lineageEvidence'].some((key) => {
    const field = Object.getOwnPropertyDescriptor(input, key);
    return field && Object.hasOwn(field, 'value')
      && unsafeNestedReviewEvidence(field.value, new Map(), 0, key === 'sources',
        key === 'analysis' ? 'analysis' : key === 'sources' ? 'source-list' : 'lineage');
  });
  if (untrustedNestedEvidence) {
    return Object.freeze({
      schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
      eligible: false,
      clean: false,
      reviewedPaths: Object.freeze([]),
      findings: Object.freeze([]),
      proofRefs: Object.freeze([]),
      ...REVIEW_AUTHORITY_BOUNDARY,
      finalVerdict: 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE',
    });
  }

  if (input.prNumber === 3687 && input.branch === 'fix/1574-commander-idle-handoff') {
    return analyzeCommanderHandoffExactSuccessor(input);
  }

  const ignitionDesktopRepair = analyzeIgnitionDesktopRepair(input);
  if (ignitionDesktopRepair) return ignitionDesktopRepair;

  // Original #2315 source-only review, never an installed native-signer qualification.
  const mailboxNative = canonicalMailboxNative.analyzeWindowsAuthorityCanonicalMailboxNativeEvidenceReviewV1(input);
  if (mailboxNative.eligible) return mailboxNative;
  if (input.prNumber === REVIEWER_3673_PR && input.branch === REVIEWER_3673_BRANCH) {
    return analyzeReviewer3673ExactSuccessor(input);
  }
  const sovereignReviewerProfileResult = sovereignReviewerProfile.analyzeWindowsAuthoritySovereignReviewerProfileReviewV1(input);
  if (sovereignReviewerProfileResult.eligible) return sovereignReviewerProfileResult;
  const sovereignFixedRuntimeResult = sovereignFixedRuntime.analyzeWindowsAuthoritySovereignFixedRuntimeReviewV1(input);
  if (sovereignFixedRuntimeResult.eligible) return sovereignFixedRuntimeResult;

  const vrResourceGovernorResult = vrResourceGovernor.analyzeWindowsAuthorityVrResourceGovernorReviewV1(input);
  if (vrResourceGovernorResult.eligible) return vrResourceGovernorResult;

  const stephanosCoreDaemonResult = stephanosCoreDaemon.analyzeWindowsAuthorityStephanosCoreDaemonReviewV1(input);
  if (stephanosCoreDaemonResult.eligible) return stephanosCoreDaemonResult;

  const lifeboatPrincipalSidResult = lifeboatPrincipalSid.analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1(input);
  if (lifeboatPrincipalSidResult.eligible) return lifeboatPrincipalSidResult;

  const nativeCapacityPublisherResult = nativeCapacityPublisher.analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1(input);
  if (nativeCapacityPublisherResult.eligible) return nativeCapacityPublisherResult;

  // PR3550's full consumer estate is reviewed only after independent source
  // qualification of this existing specialist has landed on trusted main.
  const starfieldPairedResult = starfieldVrLauncher.analyzeWindowsAuthorityStarfieldPairedReviewV1(input);
  if (starfieldPairedResult.eligible) return starfieldPairedResult;

  if (input.prNumber === 3681 && input.branch === STEAM3681_BRANCH) {
    const steam3681 = reviewSteam3681ExactSuccessor(input);
    if (steam3681.eligible) return steam3681;
  }
  if (input.prNumber === 3693 && input.branch === STEAM3693_BRANCH) {
    const steam3693 = reviewSteam3693ExactSuccessor(input);
    if (steam3693.eligible) return steam3693;
  }
  const starfieldVrFourCardResult = starfieldVrLauncher.analyzeWindowsAuthorityStarfieldVrFourCardReviewV1(input);
  if (starfieldVrFourCardResult.eligible) return starfieldVrFourCardResult;

  const starfieldVrAerCompositeResult = analyzeStarfieldVrAerCompositeReview(input);
  if (starfieldVrAerCompositeResult) return starfieldVrAerCompositeResult;

  const starfieldVrCompositeResult = analyzeStarfieldVrCompositeReview(input);
  if (starfieldVrCompositeResult) return starfieldVrCompositeResult;

  const starfieldVrAerObserveResult = starfieldVrAerObserve.analyzeWindowsAuthorityStarfieldVrAerObserveReviewV1(input);
  if (starfieldVrAerObserveResult.eligible) return starfieldVrAerObserveResult;

  const starfieldVrLauncherResult = starfieldVrLauncher.analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input);
  if (starfieldVrLauncherResult.eligible) return starfieldVrLauncherResult;

  const wsl2Result = wsl2.analyzeWindowsAuthorityForgeWsl2PrerequisiteReview(input);
  if (wsl2Result.eligible) return wsl2Result;

  return base.analyzeWindowsAuthoritySpecialistReview(input);
}
