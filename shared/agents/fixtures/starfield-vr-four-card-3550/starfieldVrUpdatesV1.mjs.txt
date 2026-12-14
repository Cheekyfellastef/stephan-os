import { createHash } from 'node:crypto';

// Goal #1904 owns update qualification. This module selects and projects
// candidates; an upstream release is never a launch or promotion permission.
export const STARFIELD_VR_UPDATES_SCHEMA = 'stephanos.starfield-vr-updates.v1';
export const STARFIELD_VR_UPDATES_STATUS_SCHEMA = 'stephanos.starfield-vr-updates-status.v1';
export const STARFIELD_VR_UPDATE_PROVIDERS = Object.freeze({
  'mutar-openxr': Object.freeze({
    label: 'MutaR / OpenXR', repository: 'mutars/starfield2vr',
    assetPattern: /^starfield-vr-openxr-v[0-9][A-Za-z0-9._-]*\.zip$/,
  }),
  starfield2vr: Object.freeze({
    label: 'Starfield2VR', repository: 'Kingmemarley/Starfield2VR',
    assetPattern: /^Starfield2VR-v[0-9][A-Za-z0-9._-]*-Starfield-[0-9]+\.[0-9]+\.[0-9]+\.zip$/,
  }),
});
export const MAX_UPDATE_ASSET_BYTES = 32 * 1024 * 1024;
export const AUTOMATIC_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const HASH = /^[a-f0-9]{64}$/;
const VERSION = /^v?[0-9]+\.[0-9]+\.[0-9]+(?:[.-][A-Za-z0-9._-]+)?$/;
const CHECKS = Object.freeze(['compatibility', 'dependencies', 'localPatches', 'startup', 'saveLoad', 'rollback']);

const clean = (value, limit = 160) => typeof value === 'string'
  ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, limit) : '';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function updateProvider(provider) {
  if (!Object.hasOwn(STARFIELD_VR_UPDATE_PROVIDERS, provider)) throw new Error('update-provider-not-allowlisted');
  return STARFIELD_VR_UPDATE_PROVIDERS[provider];
}

export function validReleaseAssetUrl(provider, version, assetName, url) {
  const spec = updateProvider(provider);
  if (!VERSION.test(version) || !spec.assetPattern.test(assetName)) return false;
  return url === `https://github.com/${spec.repository}/releases/download/${version}/${assetName}`;
}

export function starfieldVrCandidateDigest(candidate) {
  return createHash('sha256').update(JSON.stringify({
    provider: candidate.provider, repository: candidate.repository, version: candidate.version,
    releaseId: candidate.releaseId, assetSha256: candidate.asset.sha256,
    assetSize: candidate.asset.size, gameVersions: candidate.gameVersions, distribution: candidate.distribution,
  })).digest('hex');
}

function gameVersions(provider, release, asset) {
  if (provider === 'starfield2vr') {
    const match = asset.name.match(/-Starfield-([0-9]+\.[0-9]+\.[0-9]+)\.zip$/);
    return match ? [match[1]] : [];
  }
  // The upstream v2.0.1 release explicitly identifies this game build. Future
  // MutaR releases stay unknown until their compatibility evidence is supplied.
  return release.tag_name === 'v2.0.1.Public' ? ['1.16.236'] : [];
}

export function selectStarfieldVrUpdate(provider, releases, { experimentalOptIn = false, now = new Date() } = {}) {
  const spec = updateProvider(provider);
  if (!Array.isArray(releases) || releases.length > 100) throw new Error('release-list-invalid');
  const eligible = releases.filter(release => object(release)
    && release.draft === false && typeof release.prerelease === 'boolean'
    && (experimentalOptIn || release.prerelease === false)
    && VERSION.test(release.tag_name || '')
    && Number.isSafeInteger(release.id) && release.id > 0
    && Number.isFinite(Date.parse(release.published_at))
    && Date.parse(release.published_at) <= now.getTime());
  eligible.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  if (!eligible.length) return { ok: false, status: 'NO_ELIGIBLE_RELEASE', candidate: null };
  const release = eligible[0];
  const assets = Array.isArray(release.assets)
    ? release.assets.filter(asset => object(asset) && spec.assetPattern.test(asset.name || '')) : [];
  // A changed/ambiguous upstream layout requires inspection; never select the
  // installer, symbol archive, OpenVR payload or a different repository.
  if (assets.length !== 1) return { ok: false, status: 'RELEASE_ASSET_NOT_UNAMBIGUOUS', candidate: null };
  const asset = assets[0];
  const digest = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest || '')?.[1]?.toLowerCase();
  if (!digest || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > MAX_UPDATE_ASSET_BYTES
    || !validReleaseAssetUrl(provider, release.tag_name, asset.name, asset.browser_download_url)) {
    return { ok: false, status: 'RELEASE_ASSET_INTEGRITY_UNPROVEN', candidate: null };
  }
  const candidate = {
      provider, repository: spec.repository, version: release.tag_name,
      releaseId: release.id, publishedAtUtc: release.published_at,
      prerelease: release.prerelease, distribution: 'steam',
      gameVersions: gameVersions(provider, release, asset),
      asset: { name: asset.name, url: asset.browser_download_url, sha256: digest, size: asset.size },
      releaseNotes: clean(release.body, 2400), status: 'CANDIDATE_UPDATE',
  };
  candidate.candidateDigest = starfieldVrCandidateDigest(candidate);
  return { ok: true, status: 'CANDIDATE_UPDATE', candidate };
}

export function assessUpdateCompatibility(candidate, manifest) {
  const blockers = [];
  if (!candidate || !manifest) return { ok: false, blockers: ['update-identity-missing'] };
  const spec = updateProvider(candidate.provider);
  if (candidate.repository !== spec.repository) blockers.push('update-repository-mismatch');
  if (manifest.distribution !== 'steam') blockers.push('game-distribution-unproven');
  if (!Array.isArray(candidate.gameVersions) || !candidate.gameVersions.length) blockers.push('upstream-game-compatibility-unproven');
  else if (!candidate.gameVersions.includes(manifest.gameVersion)) blockers.push('game-version-mismatch');
  if (!HASH.test(manifest.gameExecutableSha256 || '')) blockers.push('game-executable-identity-unproven');
  return { ok: blockers.length === 0, blockers };
}

export function assessStarfieldVrUpdatePromotion({ candidate, manifest, qualification, admission, pinned = false, experimentalOptIn = false, nativeAuthorityVerified = false }) {
  const blockers = assessUpdateCompatibility(candidate, manifest).blockers;
  if (pinned) blockers.push('working-version-pinned');
  if (candidate?.prerelease === true && experimentalOptIn !== true) blockers.push('experimental-release-not-opted-in');
  if (candidate?.status !== 'STAGED_AWAITING_QUALIFICATION') blockers.push('candidate-not-staged');
  if (!candidate?.asset || candidate.candidateDigest !== starfieldVrCandidateDigest(candidate)) blockers.push('candidate-identity-digest-mismatch');
  // This is a policy predicate, not an authentication route. Only the existing
  // native owner may supply an authenticated envelope and live admission.
  if (nativeAuthorityVerified !== true) blockers.push('native-qualification-authority-unproven');
  if (!qualification || qualification.schemaVersion !== 'stephanos.starfield-vr-provider-qualification.v1'
    || qualification.verdict !== 'STARFIELD_VR_PROVIDER_QUALIFIED') blockers.push('native-qualification-missing');
  else {
    for (const [field, expected] of Object.entries({
      provider: candidate?.provider, repository: candidate?.repository, version: candidate?.version,
      gameVersion: manifest?.gameVersion, distribution: manifest?.distribution,
      gameExecutableSha256: manifest?.gameExecutableSha256, assetSha256: candidate?.asset?.sha256,
      candidateDigest: candidate?.candidateDigest,
      openxrRuntime: 'meta', transport: 'meta-air-link',
    })) if (!expected || qualification[field] !== expected) blockers.push(`qualification-mismatch:${field}`);
    for (const check of CHECKS) if (qualification.checks?.[check] !== true) blockers.push(`qualification-missing:${check}`);
    if (!HASH.test(qualification.evidencePacketSha256 || '')) blockers.push('qualification-evidence-digest-missing');
    const verifiedAt = Date.parse(qualification.verifiedAtUtc);
    if (!Number.isFinite(verifiedAt) || verifiedAt > Date.now()) blockers.push('qualification-timestamp-invalid');
  }
  if (admission?.gamingIdle !== true || admission?.vrIdle !== true || admission?.custodyReleased !== true
    || admission?.ownerAdmitted !== true || admission?.fresh !== true) blockers.push('native-promotion-admission-unproven');
  return { ok: blockers.length === 0, status: blockers.length ? 'HELD' : 'ELIGIBLE_FOR_NATIVE_PROMOTION', blockers };
}

export function automaticUpdateCheckDue(state, now = new Date(), gameIdentity = '') {
  // One attempt record binds its outcome, time and game identity together.
  // Separate success/game clocks can otherwise suppress another provider or
  // repeatedly bypass failed-attempt backoff after a game update.
  const check = state?.check;
  const attemptedAt = Date.parse(check?.attemptedAtUtc);
  if (!check || !Number.isFinite(attemptedAt) || attemptedAt > now.getTime()) return true;
  if (gameIdentity && check.gameIdentity !== gameIdentity) return true;
  const retry = ['CHECK_FAILED', 'DEFERRED', 'IN_PROGRESS'].includes(check.outcome);
  return now.getTime() - attemptedAt >= (retry ? 5 * 60 * 1000 : AUTOMATIC_CHECK_INTERVAL_MS);
}

export function projectStarfieldVrUpdates(manifest, { status = 'READY', detail = '', now = new Date() } = {}) {
  const updates = manifest?.updates?.schemaVersion === STARFIELD_VR_UPDATES_SCHEMA ? manifest.updates : {};
  return {
    schemaVersion: STARFIELD_VR_UPDATES_STATUS_SCHEMA, ok: status !== 'BLOCKED', status,
    detail: clean(detail, 240), checkedAtUtc: clean(updates.checkedAtUtc, 40),
    observedAtUtc: now.toISOString(),
    providers: Object.entries(STARFIELD_VR_UPDATE_PROVIDERS).map(([provider, spec]) => {
      const state = updates.providers?.[provider] || {};
      const candidate = state.candidate;
      const currentVersion = clean(manifest?.providers?.[provider]?.version);
      return {
        provider, label: spec.label, currentVersion, candidateVersion: clean(candidate?.version),
        status: clean(state.status || (currentVersion ? 'CURRENT_VERSION_RETAINED' : 'PROFILE_NOT_COMMISSIONED')),
        detail: clean(state.detail || 'Updates never prevent you using a ready launch route.', 240),
        releaseNotes: clean(candidate?.releaseNotes, 2400), pinned: state.pinned === true,
        experimentalOptIn: state.experimentalOptIn === true,
        // Availability must come from a commissioned native rollback route.
        // The discovery/staging adapter cannot grant install authority.
        canRollback: false,
      };
    }),
  };
}
