import path from 'node:path';
import {
  STARFIELD2VR_TITLE_SCREEN_ACTION,
  evaluateStarfield2VrTitleScreenAdmission,
} from './starfield2VrTitleScreenAdmissionV1.mjs';

export const STARFIELD_VR_LAUNCH_SCHEMA = 'stephanos.starfield-vr-launch-profile.v1';
export const STARFIELD_VR_LAUNCH_EVIDENCE_VERDICT = 'STARFIELD_VR_LAUNCH_PATH_VERIFIED';
export const STARFIELD_VR_LAUNCH_ACTIONS = Object.freeze({
  MUTAR_OPENXR: 'LAUNCH_MUTAR_OPENXR',
  STARFIELD2VR: 'LAUNCH_STARFIELD2VR',
  STARFIELD2VR_TITLE_SCREEN: STARFIELD2VR_TITLE_SCREEN_ACTION,
  VORPX: 'LAUNCH_VORPX',
  BLOCKED: 'BLOCKED',
});

const ALLOWED_PROVIDERS = new Set(['mutar-openxr', 'vorpx', 'starfield2vr']);
export const STARFIELD2VR_REPOSITORY = 'Kingmemarley/Starfield2VR';
export const STARFIELD_VR_PROVIDER_QUALIFICATION_SCHEMA = 'stephanos.starfield-vr-provider-qualification.v1';
export const STARFIELD2VR_NATIVE_QUALIFICATION_BLOCKER = 'starfield2vr-native-qualification-unavailable';
const STARFIELD2VR_ROLES = Object.freeze(['injection-proxy', 'openxr-loader']);
const QUALIFICATION_CHECKS = Object.freeze(['compatibility', 'dependencies', 'localPatches', 'startup', 'saveLoad', 'rollback']);
const ALLOWED_GAME_LAUNCHERS = new Set(['starfield.exe', 'sfse_loader.exe']);
const ALLOWED_VORPX_COMPANIONS = new Set(['vorpcontrol.exe']);
const ALLOWED_META_CLIENTS = new Set(['oculusclient.exe', 'client.exe']);
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizedPath(value) {
  return text(value).replaceAll('/', '\\').toLowerCase();
}

function basename(value) {
  return path.win32.basename(text(value)).toLowerCase();
}

function addBlocker(blockers, condition, blocker) {
  if (condition && !blockers.includes(blocker)) blockers.push(blocker);
}

function exactFileMatches(expected, observed) {
  if (!expected || !observed) return false;
  return observed.exists === true
    && normalizedPath(expected.path) === normalizedPath(observed.path)
    && SHA256_PATTERN.test(text(expected.sha256))
    && text(expected.sha256).toLowerCase() === text(observed.sha256).toLowerCase();
}

function findObservedFile(observations, expectedPath) {
  const expected = normalizedPath(expectedPath);
  return (observations.providerFiles ?? []).find((entry) => normalizedPath(entry?.path) === expected);
}

// Goal #1904 does not yet expose an authenticated native qualification producer
// for this provider. A local JSON profile is descriptive input, not that
// authority. Keep every runtime entry held until the existing owner supplies a
// reviewed, receipt-verifying adapter; no profile field can switch this on.
export function inspectStarfield2VrNativeQualification() {
  return Object.freeze({ ok: false, blocker: STARFIELD2VR_NATIVE_QUALIFICATION_BLOCKER, ownerGoal: 1904 });
}

// The native qualification owner supplies this evidence after proving a staged
// candidate. Presence of upstream release metadata or another provider's proof
// cannot qualify Starfield2VR. This function compares identity; it creates none.
export function starfield2VrQualificationBlockers({
  version, candidateDigest, files, gameExecutableSha256, gameVersion, distribution,
  qualification, now = new Date(),
} = {}) {
  const blockers = [];
  const proof = qualification && typeof qualification === 'object' && !Array.isArray(qualification) ? qualification : {};
  // #1904 launch guard: reject denied, contradictory, absent, string, or partial variants
  addBlocker(blockers,
    proof.diagnosticOnly !== false || proof.deploymentAllowed !== true,
    'starfield2vr-launch-guard-not-authorized',
  );

  addBlocker(blockers, proof.schemaVersion !== STARFIELD_VR_PROVIDER_QUALIFICATION_SCHEMA
    || proof.verdict !== 'STARFIELD_VR_PROVIDER_QUALIFIED', 'starfield2vr-qualification-missing');
  addBlocker(blockers, proof.provider !== 'starfield2vr' || proof.repository !== STARFIELD2VR_REPOSITORY,
    'starfield2vr-qualification-provider-mismatch');
  addBlocker(blockers, !text(version) || text(proof.version) !== text(version), 'starfield2vr-qualification-version-mismatch');
  addBlocker(blockers, !SHA256_PATTERN.test(text(candidateDigest))
    || text(proof.candidateDigest).toLowerCase() !== text(candidateDigest).toLowerCase(), 'starfield2vr-qualification-candidate-mismatch');
  addBlocker(blockers, !SHA256_PATTERN.test(text(gameExecutableSha256))
    || text(proof.gameExecutableSha256).toLowerCase() !== text(gameExecutableSha256).toLowerCase(), 'starfield2vr-qualification-game-mismatch');
  addBlocker(blockers, !/^\d+\.\d+\.\d+$/.test(text(gameVersion)) || text(proof.gameVersion) !== text(gameVersion),
    'starfield2vr-qualification-game-version-mismatch');
  addBlocker(blockers, distribution !== 'steam' || proof.distribution !== distribution,
    'starfield2vr-qualification-distribution-mismatch');
  addBlocker(blockers, proof.openxrRuntime !== 'meta' || proof.transport !== 'meta-air-link',
    'starfield2vr-qualification-runtime-mismatch');
  addBlocker(blockers, !SHA256_PATTERN.test(text(proof.evidencePacketSha256)), 'starfield2vr-qualification-evidence-missing');
  const timestamp = Date.parse(text(proof.verifiedAtUtc));
  addBlocker(blockers, !Number.isFinite(timestamp) || timestamp > now.getTime(), 'starfield2vr-qualification-time-invalid');
  for (const check of QUALIFICATION_CHECKS) {
    addBlocker(blockers, proof.checks?.[check] !== true, 'starfield2vr-qualification-check-not-proven:' + check);
  }
  const expectedFiles = Array.isArray(files) ? files : [];
  const provenFiles = Array.isArray(proof.files) ? proof.files : [];
  const closed = (entries) => entries.length === STARFIELD2VR_ROLES.length
    && STARFIELD2VR_ROLES.every((role) => entries.filter((entry) => entry?.role === role && SHA256_PATTERN.test(text(entry.sha256))).length === 1);
  addBlocker(blockers, !closed(expectedFiles) || !closed(provenFiles), 'starfield2vr-qualification-file-estate-invalid');
  for (const role of STARFIELD2VR_ROLES) {
    const expected = expectedFiles.find((file) => file?.role === role);
    const proven = provenFiles.find((file) => file?.role === role);
    addBlocker(blockers, !expected || !proven || text(expected.sha256).toLowerCase() !== text(proven.sha256).toLowerCase(),
      'starfield2vr-qualification-file-mismatch:' + role);
  }
  return Object.freeze(blockers);
}

export function evaluateStarfieldVrLaunch(profile, observations, { now = new Date() } = {}) {
  const blockers = [];
  const warnings = [];

  addBlocker(blockers, !profile || typeof profile !== 'object', 'profile-missing-or-invalid');
  addBlocker(blockers, !observations || typeof observations !== 'object', 'observations-missing-or-invalid');
  if (blockers.length > 0) {
    return Object.freeze({
      ok: false,
      action: STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED,
      blockers,
      warnings,
    });
  }

  addBlocker(blockers, profile.schemaVersion !== STARFIELD_VR_LAUNCH_SCHEMA, 'profile-schema-unsupported');
  addBlocker(blockers, profile.goal !== 1591, 'profile-goal-mismatch');
  addBlocker(blockers, profile.workerGoal !== 1595, 'profile-worker-goal-mismatch');
  addBlocker(blockers, profile.status !== 'ready', 'profile-not-ready');
  const virtualDesktopTitle = profile.selectedProvider === 'starfield2vr'
    && observations.titleScreenOnly === true && profile.transport === 'virtual-desktop';
  addBlocker(blockers, !virtualDesktopTitle && profile.transport !== 'meta-air-link', 'transport-not-meta-air-link');
  addBlocker(blockers, !ALLOWED_PROVIDERS.has(profile.selectedProvider), 'provider-not-allowlisted');
  addBlocker(blockers, observations.platform !== 'win32', 'windows-host-not-proven');

  const launchExecutable = {
    path: text(profile.game?.launchExecutablePath),
    sha256: text(profile.game?.launchExecutableSha256),
  };
  addBlocker(blockers, !text(profile.game?.installationRoot), 'game-installation-root-missing');
  addBlocker(blockers, !ALLOWED_GAME_LAUNCHERS.has(basename(launchExecutable.path)), 'game-launcher-not-allowlisted');
  addBlocker(blockers, !exactFileMatches(launchExecutable, observations.gameLauncher), 'game-launcher-identity-mismatch');

  if (!virtualDesktopTitle) {
    addBlocker(blockers, observations.metaClient?.exists !== true, 'meta-horizon-link-client-missing');
    addBlocker(blockers, !ALLOWED_META_CLIENTS.has(basename(observations.metaClient?.path)), 'meta-horizon-link-client-identity-mismatch');
    addBlocker(blockers, observations.airLinkSession?.active !== true, 'meta-air-link-session-not-active');
  }
  const evidenceTimestamp = Date.parse(text(profile.evidence?.verifiedAtUtc));
  addBlocker(blockers, profile.evidence?.verdict !== STARFIELD_VR_LAUNCH_EVIDENCE_VERDICT, 'verified-launch-evidence-missing');
  addBlocker(blockers, !text(profile.evidence?.packetPath), 'evidence-packet-path-missing');
  addBlocker(blockers, !Number.isFinite(evidenceTimestamp), 'evidence-timestamp-invalid');
  if (Number.isFinite(evidenceTimestamp)) {
    const ageDays = Math.max(0, (now.getTime() - evidenceTimestamp) / 86_400_000);
    if (ageDays > 30) warnings.push('launch-evidence-older-than-30-days');
  }

  let action = STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED;
  if (profile.selectedProvider === 'mutar-openxr' || profile.selectedProvider === 'starfield2vr') {
    const isStarfield2Vr = profile.selectedProvider === 'starfield2vr';
    const providerPrefix = isStarfield2Vr ? 'starfield2vr' : 'mutar';
    const providerFiles = Array.isArray(profile.provider?.files) ? profile.provider.files : [];
    if (!virtualDesktopTitle) {
      addBlocker(blockers, profile.runtime?.openxrRuntime !== 'meta', 'meta-openxr-runtime-not-selected-in-profile');
      addBlocker(
        blockers,
        !/(^|[\\/])(oculus|meta[^\\/]*)[^\\/]*[\\/]/i.test(text(observations.activeOpenXrRuntimePath)),
        'meta-openxr-runtime-not-active',
      );
    }
    addBlocker(blockers, providerFiles.length === 0, providerPrefix + '-provider-files-missing');
    addBlocker(
      blockers,
      !providerFiles.some((entry) => entry?.role === 'injection-proxy' && basename(entry?.path) === 'dxgi.dll'),
      providerPrefix + '-injection-proxy-not-declared',
    );
    for (const expected of providerFiles) {
      addBlocker(
        blockers,
        !exactFileMatches(expected, findObservedFile(observations, expected?.path)),
        `provider-file-identity-mismatch:${text(expected?.role) || 'unknown'}`,
      );
    }
    if (isStarfield2Vr) {
      const gameExecutable = { path: path.win32.join(text(profile.game?.installationRoot), 'Starfield.exe'), sha256: text(profile.game?.executableSha256) };
      addBlocker(blockers, profile.provider?.repository !== STARFIELD2VR_REPOSITORY, 'starfield2vr-repository-mismatch');
      addBlocker(blockers, !exactFileMatches(gameExecutable, observations.gameExecutable), 'starfield2vr-game-identity-mismatch');
      addBlocker(blockers, text(observations.gameExecutable?.version) !== text(profile.game?.version), 'starfield2vr-game-version-mismatch');
      addBlocker(blockers, observations.gameDistribution !== 'steam', 'starfield2vr-steam-installation-not-proven');
      for (const file of providerFiles) {
        const expectedName = file?.role === 'injection-proxy' ? 'dxgi.dll' : file?.role === 'openxr-loader' ? 'openxr_loader.dll' : '';
        addBlocker(blockers, !expectedName || normalizedPath(file?.path) !== normalizedPath(path.win32.join(text(profile.game?.installationRoot), expectedName)),
          'starfield2vr-provider-file-location-invalid');
      }
      if (observations.titleScreenOnly === true) {
        const titleAdmission = evaluateStarfield2VrTitleScreenAdmission({
          profile,
          observations,
          admission: observations.titleScreenAdmission,
          phase: observations.titleScreenPhase || 'prelaunch',
          now,
        });
        blockers.push(...titleAdmission.blockers);
        addBlocker(blockers, titleAdmission.launchAllowed !== true, 'starfield2vr-title-observation-not-launch-authority');
        action = STARFIELD_VR_LAUNCH_ACTIONS.STARFIELD2VR_TITLE_SCREEN;
      } else {
        const nativeQualification = inspectStarfield2VrNativeQualification();
        addBlocker(blockers, nativeQualification.ok !== true, nativeQualification.blocker);
        blockers.push(...starfield2VrQualificationBlockers({
          version: profile.provider?.version,
          candidateDigest: profile.provider?.candidateDigest,
          files: providerFiles,
          gameExecutableSha256: profile.game?.executableSha256,
          gameVersion: profile.game?.version,
          distribution: profile.game?.distribution,
          qualification: profile.provider?.qualification,
          now,
        }));
        action = STARFIELD_VR_LAUNCH_ACTIONS.STARFIELD2VR;
      }
    } else {
      action = STARFIELD_VR_LAUNCH_ACTIONS.MUTAR_OPENXR;
    }
  }

  if (profile.selectedProvider === 'vorpx') {
    const companion = {
      path: text(profile.provider?.companionExecutablePath),
      sha256: text(profile.provider?.companionExecutableSha256),
    };
    addBlocker(blockers, !ALLOWED_VORPX_COMPANIONS.has(basename(companion.path)), 'vorpx-companion-not-allowlisted');
    addBlocker(blockers, !exactFileMatches(companion, observations.companionExecutable), 'vorpx-companion-identity-mismatch');
    action = STARFIELD_VR_LAUNCH_ACTIONS.VORPX;
  }

  if (blockers.length > 0) action = STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED;
  return Object.freeze({
    ok: blockers.length === 0,
    action,
    selectedProvider: text(profile.selectedProvider) || 'unknown',
    blockers,
    warnings,
    evidencePacketPath: text(profile.evidence?.packetPath) || null,
  });
}
