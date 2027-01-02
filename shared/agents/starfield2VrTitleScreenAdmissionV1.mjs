import { vrTransportEvidenceBlockers } from './vrTransportEvidenceV1.mjs';
import { createHash, createPublicKey, verify } from 'node:crypto';
import path from 'node:path';

export const STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA =
  'stephanos.starfield2vr.title-screen-admission.v1';
export const STARFIELD2VR_TITLE_SCREEN_PRODUCER_SCHEMA =
  'stephanos.starfield2vr.title-screen-admission-producer.v1';
export const STARFIELD2VR_TITLE_SCREEN_PRODUCER_ID =
  'windows-starfield2vr-title-screen-admission-producer-v1';
export const STARFIELD2VR_TITLE_SCREEN_SIGNATURE_DOMAIN =
  'stephanos.starfield2vr.title-screen-admission.v1\0';
export const STARFIELD2VR_TITLE_SCREEN_ADAPTER_SCHEMA =
  'stephanos.starfield2vr.title-screen-adapter.v1';
export const STARFIELD2VR_TITLE_SCREEN_SCOPE = 'title-screen-only';
export const STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT =
  'STARFIELD2VR_TITLE_SCREEN_ADMISSION_READY';
export const STARFIELD2VR_TITLE_SCREEN_COMPLETION_VERDICT =
  'STARFIELD2VR_TITLE_SCREEN_COMPLETED';
export const STARFIELD2VR_TITLE_SCREEN_ACTION = 'LAUNCH_STARFIELD2VR_TITLE_SCREEN';
export const STARFIELD2VR_TITLE_SCREEN_ADAPTER_ID =
  'windows-starfield2vr-title-screen-process-adapter-v1';
export const STARFIELD2VR_TITLE_SCREEN_ADAPTER_SOURCE_PATH =
  'scripts/windows/starfield2vr-title-screen-adapter.ps1';
export const STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA =
  'stephanos.starfield2vr.title-screen-host-binding.v1';
export const STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH =
  'starfield2vr-title-screen-host-binding.json';

const REPOSITORY = 'Kingmemarley/Starfield2VR';
const SHA256 = /^[a-f0-9]{64}$/i;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const ATTEMPT_ID = /^[a-f0-9]{32}$/i;
const PROCESS_FILE_TIME = /^[0-9]{10,32}$/;
const TITLE_PHASES = new Set(['prelaunch', 'running', 'complete']);
const MAX_ADMISSION_AGE_MS = 5 * 60 * 1000;
const MAX_ADMISSION_FUTURE_SKEW_MS = 60 * 1000;
const MAX_OBSERVATION_AGE_MS = 2 * 60 * 1000;

function text(value, maximum = 512) {
  if (typeof value !== 'string') return '';
  const normalized = value.trim();
  return normalized.length > maximum ? '' : normalized;
}

function timestamp(value) {
  const candidate = text(value, 80);
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(candidate)) return NaN;
  const parsed = Date.parse(candidate);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function plainObject(value) {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      && Object.getPrototypeOf(value) === Object.prototype;
  } catch {
    return false;
  }
}

function own(value, key) {
  return plainObject(value) && Object.prototype.hasOwnProperty.call(value, key);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function base64Canonical(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) return null;
  try {
    const bytes = Buffer.from(value, 'base64');
    return bytes.toString('base64') === value ? bytes : null;
  } catch {
    return null;
  }
}

function canonical(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (typeof value !== 'object' || seen.has(value)) return 'null';
  seen.add(value);
  if (Array.isArray(value)) {
    const output = `[${value.map((item) => canonical(item, seen)).join(',')}]`;
    seen.delete(value);
    return output;
  }
  if (!plainObject(value)) {
    seen.delete(value);
    return 'null';
  }
  const output = `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key], seen)}`).join(',')}}`;
  seen.delete(value);
  return output;
}

export function sha256Canonical(value) {
  return sha256(canonical(value));
}

export function titleScreenAdmissionSigningBytes(admission) {
  if (!plainObject(admission)) return Buffer.from('');
  const { producer: _producer, ...payload } = admission;
  return Buffer.from(STARFIELD2VR_TITLE_SCREEN_SIGNATURE_DOMAIN + canonical(payload));
}

function normalizedPath(value) {
  return text(value, 2048).replaceAll('/', '\\').toLowerCase();
}

function basename(value) {
  return path.win32.basename(text(value, 2048)).toLowerCase();
}

function add(blockers, condition, blocker) {
  if (condition && !blockers.includes(blocker)) blockers.push(blocker);
}

function result({ ok, phase, blockers, admission, completed = false }) {
  return Object.freeze({
    ok,
    phase,
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    verdict: ok
      ? (completed ? STARFIELD2VR_TITLE_SCREEN_COMPLETION_VERDICT : STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT)
      : 'STARFIELD2VR_TITLE_SCREEN_ADMISSION_BLOCKED',
    action: ok && phase === 'prelaunch' ? STARFIELD2VR_TITLE_SCREEN_ACTION : 'BLOCKED',
    launchAllowed: ok && phase === 'prelaunch',
    completed,
    attemptId: text(admission?.attemptId, 64) || null,
    blockers: Object.freeze([...blockers]),
  });
}

function fileIdentity(file) {
  return plainObject(file) && {
    role: text(file.role, 80),
    path: text(file.path, 2048),
    sha256: text(file.sha256, 64).toLowerCase(),
  };
}

function closedProviderFiles(files) {
  if (!Array.isArray(files) || files.length !== 2) return false;
  const byRole = new Map(files.map(file => [text(file?.role, 80), fileIdentity(file)]));
  return byRole.size === 2
    && ['injection-proxy', 'openxr-loader'].every(role => {
      const file = byRole.get(role);
      return Boolean(file) && SHA256.test(file.sha256) && basename(file.path) === (role === 'injection-proxy' ? 'dxgi.dll' : 'openxr_loader.dll');
    });
}

function sameFileSet(expected, observed) {
  if (!closedProviderFiles(expected) || !closedProviderFiles(observed)) return false;
  return ['injection-proxy', 'openxr-loader'].every(role => {
    const left = expected.find(file => file?.role === role);
    const right = observed.find(file => file?.role === role);
    return normalizedPath(left?.path) === normalizedPath(right?.path)
      && text(left?.sha256, 64).toLowerCase() === text(right?.sha256, 64).toLowerCase();
  });
}

function expectedGame(profile) {
  const game = profile?.game;
  const root = text(game?.installationRoot, 2048);
  return {
    installationRoot: root,
    executablePath: path.win32.join(root, 'Starfield.exe'),
    executableSha256: text(game?.executableSha256, 64).toLowerCase(),
    version: text(game?.version, 64),
    distribution: text(game?.distribution, 32),
  };
}

function expectedCandidate(profile) {
  const provider = profile?.provider;
  const candidateDigest = text(provider?.candidateDigest, 64).toLowerCase();
  return {
    repository: text(provider?.repository, 256),
    version: text(provider?.version, 128),
    candidateDigest,
    archiveSha256: text(provider?.archiveSha256 || provider?.archiveDigest || candidateDigest, 64).toLowerCase(),
    files: Array.isArray(provider?.candidateFiles) ? provider.candidateFiles
      : Array.isArray(provider?.files) ? provider.files : [],
  };
}

function validApproval(admission, nowMs, blockers) {
  const approval = admission?.operatorApproval;
  add(blockers, !plainObject(approval), 'title-admission-approval-missing');
  if (!plainObject(approval)) return;
  add(blockers, approval.schemaVersion !== `${STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA}.approval`, 'title-admission-approval-schema-invalid');
  add(blockers, approval.approved !== true, 'title-admission-approval-not-granted');
  add(blockers, approval.scope !== STARFIELD2VR_TITLE_SCREEN_SCOPE, 'title-admission-approval-scope-mismatch');
  add(blockers, approval.attemptId !== admission.attemptId, 'title-admission-approval-attempt-mismatch');
  add(blockers, !SAFE_ID.test(text(approval.decisionId, 128)), 'title-admission-approval-id-invalid');
  const approvedAt = timestamp(approval.approvedAtUtc);
  add(blockers, !Number.isFinite(approvedAt) || approvedAt > nowMs, 'title-admission-approval-time-invalid');
  const approvalDigest = sha256Canonical({
    decisionId: approval.decisionId,
    scope: approval.scope,
    attemptId: approval.attemptId,
    approvedAtUtc: approval.approvedAtUtc,
    approved: approval.approved,
  });
  add(blockers, !SHA256.test(text(approval.approvalSha256, 64)) || approval.approvalSha256.toLowerCase() !== approvalDigest,
    'title-admission-approval-digest-mismatch');
}

function validProducer(admission, trustedProducer, blockers) {
  const producer = admission?.producer;
  add(blockers, !plainObject(producer), 'title-admission-producer-missing');
  add(blockers, !plainObject(trustedProducer), 'title-admission-producer-trust-missing');
  if (!plainObject(producer) || !plainObject(trustedProducer)) return;
  for (const [actual, expected, blocker] of [
    [producer.schemaVersion, STARFIELD2VR_TITLE_SCREEN_PRODUCER_SCHEMA, 'title-admission-producer-schema-invalid'],
    [producer.producerId, STARFIELD2VR_TITLE_SCREEN_PRODUCER_ID, 'title-admission-producer-id-invalid'],
    [producer.schemaVersion, trustedProducer.schemaVersion, 'title-admission-producer-trusted-schema-mismatch'],
    [producer.producerId, trustedProducer.producerId, 'title-admission-producer-trusted-id-mismatch'],
    [producer.keyId, trustedProducer.keyId, 'title-admission-producer-key-id-mismatch'],
    [producer.publicKeyPem, trustedProducer.publicKeyPem, 'title-admission-producer-key-mismatch'],
    [producer.publicKeySha256, trustedProducer.publicKeySha256, 'title-admission-producer-key-digest-mismatch'],
  ]) add(blockers, actual !== expected, blocker);
  const publicKeyPem = text(producer.publicKeyPem, 8192);
  const publicKeySha256 = sha256(publicKeyPem);
  add(blockers, !publicKeyPem || !SHA256.test(text(producer.publicKeySha256, 64))
    || producer.publicKeySha256.toLowerCase() !== publicKeySha256, 'title-admission-producer-key-digest-invalid');
  const signature = base64Canonical(producer.signatureBase64);
  add(blockers, !signature || signature.length !== 64, 'title-admission-producer-signature-invalid');
  if (!publicKeyPem || !signature || signature.length !== 64) return;
  try {
    const key = createPublicKey(publicKeyPem);
    add(blockers, key.asymmetricKeyType !== 'ed25519'
      || !verify(null, titleScreenAdmissionSigningBytes(admission), key, signature),
    'title-admission-producer-signature-mismatch');
  } catch {
    add(blockers, true, 'title-admission-producer-key-invalid');
  }
}

function validAdapter(admission, observations, phase, nowMs, blockers) {
  const expected = admission?.adapter;
  const observed = observations?.titleScreenAdapter;
  add(blockers, !plainObject(expected), 'title-admission-adapter-missing');
  add(blockers, !plainObject(observed), 'title-admission-adapter-observation-missing');
  if (!plainObject(expected) || !plainObject(observed)) return null;

  for (const [value, blocker] of [
    [expected.schemaVersion, 'title-admission-adapter-schema-invalid'],
    [observed.schemaVersion, 'title-admission-adapter-observation-schema-invalid'],
  ]) add(blockers, value !== STARFIELD2VR_TITLE_SCREEN_ADAPTER_SCHEMA, blocker);
  for (const [value, blocker] of [
    [expected.adapterId, 'title-admission-adapter-id-invalid'],
    [observed.adapterId, 'title-admission-adapter-observation-id-invalid'],
  ]) add(blockers, value !== STARFIELD2VR_TITLE_SCREEN_ADAPTER_ID, blocker);
  for (const [value, blocker] of [
    [expected.sourcePath, 'title-admission-adapter-source-path-invalid'],
    [observed.sourcePath, 'title-admission-adapter-observation-source-path-invalid'],
  ]) add(blockers, value !== STARFIELD2VR_TITLE_SCREEN_ADAPTER_SOURCE_PATH, blocker);
  for (const [value, blocker] of [
    [expected.sourceSha256, 'title-admission-adapter-source-digest-invalid'],
    [observed.sourceSha256, 'title-admission-adapter-observation-source-digest-invalid'],
  ]) add(blockers, !SHA256.test(text(value, 64)), blocker);
  add(blockers, text(expected.sourceSha256, 64).toLowerCase()
    !== text(observed.sourceSha256, 64).toLowerCase(), 'title-admission-adapter-source-digest-mismatch');
  add(blockers, expected.hostId !== observed.hostId, 'title-admission-adapter-host-mismatch');
  add(blockers, expected.sessionId !== observed.sessionId, 'title-admission-adapter-session-mismatch');
  add(blockers, observed.scope !== STARFIELD2VR_TITLE_SCREEN_SCOPE, 'title-admission-adapter-scope-mismatch');
  add(blockers, observed.attemptId !== admission.attemptId, 'title-admission-adapter-attempt-mismatch');
  add(blockers, observed.phase !== phase, 'title-admission-adapter-phase-mismatch');
  add(blockers, observed.trust !== 'fixed-native-process-adapter', 'title-admission-adapter-trust-invalid');
  add(blockers, observed.preexistingReceipt === true, 'title-admission-adapter-preexisting-receipt');

  const observedAt = timestamp(observed.observedAtUtc);
  add(blockers, !Number.isFinite(observedAt)
    || observedAt > nowMs + MAX_ADMISSION_FUTURE_SKEW_MS
    || nowMs - observedAt > MAX_OBSERVATION_AGE_MS, 'title-admission-adapter-observation-stale');
  add(blockers, !plainObject(observed.observation), 'title-admission-adapter-observation-invalid');
  if (plainObject(observed.observation)) {
    add(blockers, !SHA256.test(text(observed.observationSha256, 64))
      || observed.observationSha256.toLowerCase() !== sha256Canonical(observed.observation),
    'title-admission-adapter-observation-digest-mismatch');
  }

  if (phase === 'prelaunch') {
    add(blockers, JSON.stringify(observed.observation) !== JSON.stringify(expected.observation),
      'title-admission-adapter-prelaunch-binding-mismatch');
  }
  return observed;
}

function validIsolation(admission, blockers) {
  const isolation = admission?.isolation;
  add(blockers, !plainObject(isolation), 'title-admission-isolation-missing');
  if (!plainObject(isolation)) return;
  for (const [value, blocker] of [
    [isolation.saveLoad, 'title-admission-save-load-isolation-invalid'],
    [isolation.steamCloud, 'title-admission-steam-cloud-isolation-invalid'],
  ]) {
    add(blockers, !plainObject(value)
      || value.mode !== 'blocked'
      || value.observed !== true
      || value.source !== 'fixed-native-process-adapter'
      || !SHA256.test(text(value.evidenceSha256, 64)), blocker);
  }
}

function validRollback(admission, blockers) {
  const rollback = admission?.rollback;
  add(blockers, !plainObject(rollback), 'title-admission-rollback-plan-missing');
  if (!plainObject(rollback)) return;
  add(blockers, rollback.required !== true, 'title-admission-rollback-not-required');
  add(blockers, !plainObject(rollback.providerPreference)
    || rollback.providerPreference.preserved !== true
    || !SHA256.test(text(rollback.providerPreference.sha256, 64)), 'title-admission-provider-preference-not-bound');
  add(blockers, !plainObject(rollback.slot)
    || rollback.slot.restoreRequired !== true
    || rollback.slot.restoreAfter !== 'title-screen-exit'
    || !SHA256.test(text(rollback.slot.previousReceiptSha256, 64)), 'title-admission-slot-rollback-not-bound');
}

function validHostBinding(admission, observedAdapter, blockers) {
  const expected = admission?.hostBinding;
  const observed = observedAdapter?.observation?.hostBinding;
  add(blockers, !plainObject(expected), 'title-admission-host-binding-missing');
  add(blockers, !plainObject(observed), 'title-admission-host-binding-observation-missing');
  if (!plainObject(expected) || !plainObject(observed)) return;
  for (const [left, right, blocker] of [
    [expected.schemaVersion, STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA, 'title-admission-host-binding-schema-invalid'],
    [observed.schemaVersion, STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA, 'title-admission-host-binding-observation-schema-invalid'],
    [expected.source, 'fixed-native-process-adapter', 'title-admission-host-binding-source-invalid'],
    [observed.source, 'fixed-native-process-adapter', 'title-admission-host-binding-observation-source-invalid'],
    [expected.hostId, observed.hostId, 'title-admission-host-binding-host-mismatch'],
    [expected.sessionId, observed.sessionId, 'title-admission-host-binding-session-mismatch'],
    [expected.receiptPath, STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH, 'title-admission-host-binding-receipt-path-invalid'],
    [observed.receiptPath, STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH, 'title-admission-host-binding-observation-receipt-path-invalid'],
    [expected.containment, 'title-screen-only', 'title-admission-host-binding-containment-invalid'],
    [observed.containment, 'title-screen-only', 'title-admission-host-binding-observation-containment-invalid'],
    [expected.saveLoadIsolation, 'blocked', 'title-admission-host-binding-save-load-invalid'],
    [observed.saveLoadIsolation, 'blocked', 'title-admission-host-binding-observation-save-load-invalid'],
    [expected.steamCloudIsolation, 'blocked', 'title-admission-host-binding-steam-cloud-invalid'],
    [observed.steamCloudIsolation, 'blocked', 'title-admission-host-binding-observation-steam-cloud-invalid'],
    [expected.observed, true, 'title-admission-host-binding-not-observed'],
    [observed.observed, true, 'title-admission-host-binding-observation-not-observed'],
  ]) add(blockers, left !== right, blocker);
  const { receiptSha256: expectedReceipt, ...expectedPayload } = expected;
  const { receiptSha256: observedReceipt, ...observedPayload } = observed;
  add(blockers, !SHA256.test(text(expectedReceipt, 64))
    || expectedReceipt.toLowerCase() !== sha256Canonical(expectedPayload),
  'title-admission-host-binding-receipt-invalid');
  add(blockers, !SHA256.test(text(observedReceipt, 64))
    || observedReceipt.toLowerCase() !== sha256Canonical(observedPayload)
    || observedReceipt.toLowerCase() !== text(expectedReceipt, 64).toLowerCase(),
  'title-admission-host-binding-observation-receipt-invalid');
}

function validEnvelope(admission, nowMs, blockers, readbackOnly = false) {
  add(blockers, !plainObject(admission), 'title-admission-envelope-invalid');
  if (!plainObject(admission)) return;
  add(blockers, admission.schemaVersion !== STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA, 'title-admission-schema-invalid');
  add(blockers, admission.verdict !== STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT, 'title-admission-verdict-invalid');
  add(blockers, admission.scope !== STARFIELD2VR_TITLE_SCREEN_SCOPE, 'title-admission-scope-invalid');
  add(blockers, !ATTEMPT_ID.test(text(admission.attemptId, 64)), 'title-admission-attempt-id-invalid');
  add(blockers, admission.attemptNumber !== 1, 'title-admission-attempt-count-invalid');
  add(blockers, admission.consumed !== false, 'title-admission-already-consumed');
  const issued = timestamp(admission.issuedAtUtc);
  const expires = timestamp(admission.expiresAtUtc);
  add(blockers, !Number.isFinite(issued) || !Number.isFinite(expires)
    || issued > nowMs + MAX_ADMISSION_FUTURE_SKEW_MS
    || (!readbackOnly && expires <= nowMs) || expires <= issued || expires - issued > MAX_ADMISSION_AGE_MS,
  'title-admission-window-invalid');
  validApproval(admission, nowMs, blockers);
  validIsolation(admission, blockers);
  validRollback(admission, blockers);
}

function bindCandidate(admission, profile, manifest, blockers) {
  const candidate = admission?.candidate;
  add(blockers, !plainObject(candidate), 'title-admission-candidate-missing');
  if (!plainObject(candidate)) return;
  const expected = profile ? expectedCandidate(profile) : {
    repository: text(manifest?.providers?.starfield2vr?.repository, 256),
    version: text(manifest?.providers?.starfield2vr?.version, 128),
    candidateDigest: text(manifest?.providers?.starfield2vr?.candidateDigest, 64).toLowerCase(),
    archiveSha256: text(manifest?.providers?.starfield2vr?.archiveSha256
      || manifest?.providers?.starfield2vr?.archiveDigest
      || manifest?.providers?.starfield2vr?.candidateDigest, 64).toLowerCase(),
    files: Array.isArray(manifest?.providers?.starfield2vr?.files) ? manifest.providers.starfield2vr.files : [],
  };
  add(blockers, candidate.repository !== REPOSITORY || expected.repository !== REPOSITORY
    || candidate.repository !== expected.repository, 'title-admission-repository-mismatch');
  add(blockers, !text(expected.version) || candidate.version !== expected.version, 'title-admission-version-mismatch');
  add(blockers, !SHA256.test(candidate.candidateDigest)
    || candidate.candidateDigest.toLowerCase() !== expected.candidateDigest, 'title-admission-candidate-digest-mismatch');
  add(blockers, !SHA256.test(candidate.archiveSha256)
    || candidate.archiveSha256.toLowerCase() !== expected.archiveSha256, 'title-admission-archive-digest-mismatch');
  add(blockers, !sameFileSet(candidate.files, expected.files), 'title-admission-provider-files-mismatch');
}

function bindGame(admission, profile, observations, manifest, blockers) {
  const game = admission?.game;
  add(blockers, !plainObject(game), 'title-admission-game-binding-missing');
  if (!plainObject(game)) return;
  const expected = profile ? expectedGame(profile) : {
    installationRoot: text(manifest?.gameRoot, 2048),
    executablePath: text(manifest?.gameExecutablePath, 2048),
    executableSha256: text(manifest?.gameExecutableSha256, 64).toLowerCase(),
    version: text(manifest?.gameVersion, 64),
    distribution: text(manifest?.distribution, 32),
  };
  add(blockers, normalizedPath(game.installationRoot) !== normalizedPath(expected.installationRoot)
    || normalizedPath(game.executablePath) !== normalizedPath(expected.executablePath), 'title-admission-game-path-mismatch');
  add(blockers, !SHA256.test(game.executableSha256)
    || game.executableSha256.toLowerCase() !== expected.executableSha256, 'title-admission-game-digest-mismatch');
  add(blockers, game.version !== expected.version, 'title-admission-game-version-mismatch');
  add(blockers, game.distribution !== 'steam' || expected.distribution !== 'steam', 'title-admission-steam-distribution-mismatch');
  add(blockers, game.steamAppId !== '1716740', 'title-admission-steam-app-mismatch');

  if (!profile || !observations) return;
  const observed = observations.gameExecutable;
  add(blockers, observations.gameDistribution !== 'steam', 'title-admission-observed-steam-distribution-mismatch');
  add(blockers, !plainObject(observed)
    || normalizedPath(observed.path) !== normalizedPath(game.executablePath)
    || text(observed.sha256, 64).toLowerCase() !== game.executableSha256
    || text(observed.version, 64) !== game.version
    || observed.exists !== true, 'title-admission-observed-game-mismatch');
}

function bindBytes(admission, profile, observations, blockers) {
  if (!profile || !observations) return;
  const bindings = admission?.bindings;
  add(blockers, !plainObject(bindings), 'title-admission-byte-bindings-missing');
  if (!plainObject(bindings)) return;
  add(blockers, !SHA256.test(text(bindings.profileSha256, 64))
    || text(observations.profile?.sha256, 64).toLowerCase() !== bindings.profileSha256.toLowerCase(), 'title-admission-profile-bytes-mismatch');
  add(blockers, !SHA256.test(text(bindings.providerCacheSha256, 64))
    || text(observations.providerCache?.sha256, 64).toLowerCase() !== bindings.providerCacheSha256.toLowerCase(), 'title-admission-cache-bytes-mismatch');
}

function bindRuntime(profile, observations, blockers) {
  if (!profile || !observations) return;
  add(blockers, profile.runtime?.openxrRuntime !== 'meta', 'title-admission-profile-openxr-mismatch');
  add(blockers, !/(^|[\\/])(oculus|meta[^\\/]*)[^\\/]*[\\/]/i.test(text(observations.activeOpenXrRuntimePath, 2048)),
    'title-admission-observed-openxr-mismatch');
  add(blockers, observations.metaClient?.exists !== true, 'title-admission-meta-client-missing');
  add(blockers, observations.airLinkSession?.active !== true || observations.airLinkSession?.simulated === true,
    'title-admission-air-link-not-actual');
}

function bindSlotReceipt(admission, observations, blockers, required, phase) {
  if (!required) return;
  const completing = phase === 'complete';
  if (phase === 'prelaunch') add(blockers, observations?.titleScreenConsumed === true, 'title-admission-attempt-already-consumed');
  if (completing) add(blockers, observations?.titleScreenConsumed !== true, 'title-admission-attempt-consumption-missing');
  const receipt = observations?.providerSlotReceipt;
  add(blockers, !plainObject(receipt), 'title-admission-provider-slot-receipt-missing');
  if (!plainObject(receipt)) return;
  const admissionSha256 = text(observations?.titleScreenAdmissionFile?.sha256, 64).toLowerCase();
  const hostBindingSha256 = text(observations?.titleScreenHostBindingFile?.sha256, 64).toLowerCase();
  add(blockers, receipt.schemaVersion !== 'stephanos.starfield-vr-provider-slot-receipt.v1'
    || receipt.verdict !== (completing ? 'STARFIELD_VR_PROVIDER_SLOT_RESTORED' : 'STARFIELD_VR_PROVIDER_SLOT_READY')
    || (completing && receipt.launchAllowed !== false)
    || receipt.applied !== true
    || receipt.provider !== 'starfield2vr'
    || receipt.scope !== STARFIELD2VR_TITLE_SCREEN_SCOPE
    || !SHA256.test(admissionSha256)
    || text(receipt.titleAdmissionSha256, 64).toLowerCase() !== admissionSha256
    || !SHA256.test(hostBindingSha256)
    || text(receipt.hostBindingReceiptSha256, 64).toLowerCase() !== hostBindingSha256
    || !plainObject(observations?.titleScreenHostBinding)
    || sha256Canonical(observations.titleScreenHostBinding) !== sha256Canonical(admission?.hostBinding),
  'title-admission-provider-slot-receipt-invalid');
  const transaction = receipt.transaction;
  if (plainObject(transaction)) {
    add(blockers, transaction.scope !== STARFIELD2VR_TITLE_SCREEN_SCOPE
      || transaction.state !== (completing ? 'ROLLED_BACK' : 'COMMITTED')
      || transaction.previousReceiptSha256 !== admission?.rollback?.slot?.previousReceiptSha256
      || transaction.attemptId !== admission.attemptId
      || text(transaction.titleAdmissionSha256, 64).toLowerCase() !== admissionSha256
      || text(transaction.hostBindingReceiptSha256, 64).toLowerCase() !== hostBindingSha256,
    'title-admission-provider-slot-transaction-invalid');
  } else add(blockers, true, 'title-admission-provider-slot-transaction-missing');
}

function bindCompletedSlot(admission, observations, observed, blockers) {
  const receipt = observations?.providerSlotReceipt;
  const terminal = observed?.observation?.terminalSlot;
  const tx = receipt?.transaction;
  const source = observations?.providerSlotReceiptFile;
  const roles = ['injection-proxy', 'openxr-loader'];
  const restored = receipt?.files;
  const images = terminal?.liveFiles;
  add(blockers, !terminal || !tx || !SHA256.test(text(source?.sha256, 64))
    || terminal.journalSha256 !== source.sha256 || terminal.transactionId !== tx.id
    || terminal.previousReceiptSha256 !== admission?.rollback?.slot?.previousReceiptSha256
    || terminal.restoredProvider !== tx.previous?.provider || terminal.restoredProvider !== receipt.restoredProvider
    || !['mutar-openxr','vorpx'].includes(terminal.restoredProvider)
    || terminal.restoredAtUtc !== receipt.writtenAtUtc, 'title-admission-terminal-rollback-identity-invalid');
  add(blockers, !Array.isArray(images) || images.length !== roles.length ||
    !Array.isArray(restored) || restored.length !== roles.length ||
    !Array.isArray(tx?.files) || tx.files.length !== roles.length ||
    roles.some((role,i) => {
      const hash = tx?.files?.[i]?.beforeSha256;
      return (!SHA256.test(text(hash,64)) && !(role === 'openxr-loader' && hash === null))
       || tx?.files?.[i]?.role !== role || restored?.[i]?.role !== role || images?.[i]?.role !== role
       || hash !== restored?.[i]?.sha256 || hash !== images?.[i]?.sha256;
    }), 'title-admission-terminal-rollback-bytes-invalid');
}

function bindAdmissionToObservedAdapter(admission, observed, blockers) {
  const isolation = observed?.observation;
  if (!plainObject(isolation)) return;
  validHostBinding(admission, observed, blockers);
  add(blockers, isolation.saveLoadIsolation !== 'blocked'
    || isolation.steamCloudIsolation !== 'blocked'
    || isolation.providerPreferencePreserved !== true
    || isolation.rollbackReady !== true, 'title-admission-host-isolation-not-proven');
}

function validateProcessObservation(admission, observed, phase, nowMs, blockers) {
  const process = observed?.observation?.process;
  if (phase === 'prelaunch') {
    add(blockers, process !== null, 'title-admission-prelaunch-process-present');
    return;
  }
  add(blockers, !plainObject(process), 'title-admission-process-identity-missing');
  if (!plainObject(process)) return;
  add(blockers, !Number.isInteger(process.pid) || process.pid <= 0, 'title-admission-process-pid-invalid');
  add(blockers, !PROCESS_FILE_TIME.test(text(process.createdFileTime, 32)), 'title-admission-process-birth-invalid');
  add(blockers, process.name !== 'Starfield', 'title-admission-process-name-mismatch');
  add(blockers, normalizedPath(process.executablePath) !== normalizedPath(admission.game.executablePath),
    'title-admission-process-path-mismatch');
  add(blockers, text(process.executableSha256, 64).toLowerCase() !== text(admission.game.executableSha256, 64).toLowerCase(),
    'title-admission-process-digest-mismatch');
  add(blockers, observed.consumed !== true || observed.consumedAtUtc === undefined,
    'title-admission-attempt-not-consumed');
  add(blockers, observed.consumedAttemptId !== admission.attemptId, 'title-admission-consumption-attempt-mismatch');
  const consumedAt = timestamp(observed.consumedAtUtc);
  const issued = timestamp(admission.issuedAtUtc);
  const expires = timestamp(admission.expiresAtUtc);
  const startedAt = timestamp(process.startedAtUtc);
  add(blockers, !Number.isFinite(consumedAt) || !Number.isFinite(startedAt)
    || consumedAt < issued || consumedAt >= expires || startedAt < consumedAt || startedAt >= expires,
    'title-admission-consumption-time-invalid');
  add(blockers, phase === 'complete' && observed.processExited !== true, 'title-admission-process-exit-not-observed');
  if (phase === 'complete') {
    const exitAt = timestamp(observed.processExitedAtUtc);
    const releaseAt = timestamp(observed.xrReleasedAtUtc);
    const restoredAt = timestamp(observed.observation?.terminalSlot?.restoredAtUtc);
    add(blockers, !Number.isFinite(exitAt) || !Number.isFinite(releaseAt) || !Number.isFinite(restoredAt)
      || releaseAt < startedAt || releaseAt > exitAt || exitAt > restoredAt || restoredAt > nowMs + MAX_ADMISSION_FUTURE_SKEW_MS,
      'title-admission-xr-release-time-invalid');
    add(blockers, observed.xrReleaseObserved !== true || observed.xrReleased !== true,
      'title-admission-xr-release-not-observed');
    add(blockers, observed.xrReleasePreexisting === true || observed.preexistingReceipt === true,
      'title-admission-xr-release-preexisting');
    add(blockers, observed.saveLoadedObserved !== false || observed.saveLoadAttempted !== false,
      'title-admission-save-load-observed');
    add(blockers, observed.providerSlotRestored !== true || observed.providerPreferencePreserved !== true,
      'title-admission-rollback-not-observed');
    add(blockers, !SHA256.test(text(observed.completionReceiptSha256, 64)),
      'title-admission-completion-receipt-missing');
    add(blockers, observed.completionAttemptId !== admission.attemptId,
      'title-admission-completion-attempt-mismatch');
    add(blockers, Number.isFinite(nowMs) && Number.isFinite(releaseAt) && releaseAt > nowMs + MAX_ADMISSION_FUTURE_SKEW_MS,
      'title-admission-xr-release-future');
  }
}

export function evaluateStarfield2VrTitleScreenAdmission({
  profile, observations, admission, now = new Date(), phase = 'prelaunch', manifest,
  requireSlotReceipt = true,
} = {}) {
  const blockers = [];
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  add(blockers, !Number.isFinite(nowMs), 'title-admission-now-invalid');
  add(blockers, !TITLE_PHASES.has(phase), 'title-admission-phase-invalid');
  validEnvelope(admission, nowMs, blockers, phase === 'complete');
  validProducer(admission, manifest?.providers?.starfield2vr?.titleScreenAdmissionProducer
    || observations?.titleScreenTrustedProducer, blockers);
  if (plainObject(admission)) {
    add(blockers, admission.provider !== 'starfield2vr', 'title-admission-provider-mismatch');
    bindCandidate(admission, profile, manifest, blockers);
    bindGame(admission, profile, observations, manifest, blockers);
    bindBytes(admission, profile, observations, blockers);
  }
  if (profile) {
    add(blockers, profile.selectedProvider !== 'starfield2vr', 'title-admission-selected-provider-mismatch');
    // The route is covered by the existing producer signature. Never infer
    // Virtual Desktop or physical input from a running client alone.
    if (profile.transport === 'virtual-desktop' || admission?.xrRoute !== undefined) {
      const route = admission?.xrRoute;
      const adapter = observations?.titleScreenAdapter;
      blockers.push(...vrTransportEvidenceBlockers({
        profile, route, observed: { ...observations?.xrRuntimeFiles, child: adapter?.observation?.xrChild },
        attemptId: admission?.attemptId, sessionId: admission?.hostBinding?.sessionId,
        nowMs, phase, process: adapter?.observation?.process,
      }));
      const proxy = Array.isArray(admission?.candidate?.files)
        ? admission.candidate.files.find(file => file?.role === 'injection-proxy') : null;
      add(blockers, profile.controller !== 'physical-xbox' || route?.controller !== 'physical-xbox'
        || route?.physicalXboxConnected !== true || route?.inputMode !== 'gamepad'
        || route?.stereoMode !== 'full-stereo' || route?.proxySha256 !==
          text(proxy?.sha256,64).toLowerCase()
        || !SHA256.test(text(route?.proxySha256,64)), 'title-admission-xbox-profile-mismatch');
      add(blockers, profile.transport === 'virtual-desktop' && observations?.airLinkSession?.simulated === true,
        'title-admission-vd-simulation-conflict');
    }
    if (profile.transport !== 'virtual-desktop') {
      add(blockers, profile.transport !== 'meta-air-link', 'title-admission-transport-mismatch');
      if (phase !== 'complete') bindRuntime(profile, observations, blockers);
    }
    bindSlotReceipt(admission, observations, blockers, requireSlotReceipt, phase);
  }
  const observedAdapter = validAdapter(admission, observations, phase, nowMs, blockers);
  bindAdmissionToObservedAdapter(admission, observedAdapter, blockers);
  validateProcessObservation(admission, observedAdapter, phase, nowMs, blockers);
  if (phase === 'complete') bindCompletedSlot(admission, observations, observedAdapter, blockers);
  return result({ ok: blockers.length === 0, phase, blockers, admission,
    completed: blockers.length === 0 && phase === 'complete' });
}

export function validateStarfield2VrTitleScreenSlotAdmission({ admission, manifest, now = new Date() } = {}) {
  const admissionResult = evaluateStarfield2VrTitleScreenAdmission({ admission, manifest, now, phase: 'prelaunch',
    observations: { titleScreenAdapter: admission?.adapter }, requireSlotReceipt: false });
  if (admissionResult.blockers.length > 0) return admissionResult;
  const blockers = [];
  const provider = manifest?.providers?.starfield2vr;
  add(blockers, provider?.status !== 'verified-source', 'title-admission-provider-not-verified-source');
  add(blockers, normalizedPath(admission.game.executablePath) !== normalizedPath(path.win32.join(admission.game.installationRoot, 'Starfield.exe')),
    'title-admission-game-executable-path-not-fixed');
  for (const file of admission.candidate.files || []) {
    const expected = file.role === 'injection-proxy' ? 'dxgi.dll' : file.role === 'openxr-loader' ? 'openxr_loader.dll' : '';
    // Candidate paths are the exact provider-cache source paths. The slot
    // executor separately derives the only permitted live targets from the
    // bound game root; admission must not confuse source and target custody.
    add(blockers, !expected || basename(file.path) !== expected,
      'title-admission-provider-file-location-invalid');
  }
  return result({ ok: blockers.length === 0, phase: 'prelaunch', blockers, admission });
}

export function createTitleScreenAdapterObservation(input = {}) {
  const observation = input.observation && plainObject(input.observation) ? input.observation : {};
  return Object.freeze({
    schemaVersion: STARFIELD2VR_TITLE_SCREEN_ADAPTER_SCHEMA,
    adapterId: STARFIELD2VR_TITLE_SCREEN_ADAPTER_ID,
    sourcePath: STARFIELD2VR_TITLE_SCREEN_ADAPTER_SOURCE_PATH,
    sourceSha256: text(input.sourceSha256, 64).toLowerCase(),
    hostId: text(input.hostId, 128),
    sessionId: text(input.sessionId, 128),
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    attemptId: text(input.attemptId, 64),
    phase: text(input.phase, 32),
    trust: 'fixed-native-process-adapter',
    preexistingReceipt: input.preexistingReceipt === true,
    observedAtUtc: text(input.observedAtUtc, 80),
    observation,
    observationSha256: sha256Canonical(observation),
    ...(input.consumed !== undefined ? { consumed: input.consumed } : {}),
    ...(input.consumedAtUtc !== undefined ? { consumedAtUtc: input.consumedAtUtc } : {}),
    ...(input.consumedAttemptId !== undefined ? { consumedAttemptId: input.consumedAttemptId } : {}),
    ...(input.processExited !== undefined ? { processExited: input.processExited } : {}),
    ...(input.processExitedAtUtc !== undefined ? { processExitedAtUtc: input.processExitedAtUtc } : {}),
    ...(input.xrReleaseObserved !== undefined ? { xrReleaseObserved: input.xrReleaseObserved } : {}),
    ...(input.xrReleased !== undefined ? { xrReleased: input.xrReleased } : {}),
    ...(input.xrReleasedAtUtc !== undefined ? { xrReleasedAtUtc: input.xrReleasedAtUtc } : {}),
    ...(input.xrReleasePreexisting !== undefined ? { xrReleasePreexisting: input.xrReleasePreexisting } : {}),
    ...(input.saveLoadedObserved !== undefined ? { saveLoadedObserved: input.saveLoadedObserved } : {}),
    ...(input.saveLoadAttempted !== undefined ? { saveLoadAttempted: input.saveLoadAttempted } : {}),
    ...(input.providerSlotRestored !== undefined ? { providerSlotRestored: input.providerSlotRestored } : {}),
    ...(input.providerPreferencePreserved !== undefined ? { providerPreferencePreserved: input.providerPreferencePreserved } : {}),
    ...(input.completionReceiptSha256 !== undefined ? { completionReceiptSha256: input.completionReceiptSha256 } : {}),
    ...(input.completionAttemptId !== undefined ? { completionAttemptId: input.completionAttemptId } : {}),
  });
}
