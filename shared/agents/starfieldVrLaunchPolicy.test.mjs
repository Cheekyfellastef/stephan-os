import assert from 'node:assert/strict';
import test from 'node:test';

import {
  STARFIELD_VR_LAUNCH_ACTIONS,
  STARFIELD_VR_LAUNCH_EVIDENCE_VERDICT,
  STARFIELD_VR_LAUNCH_SCHEMA,
  STARFIELD_VR_PROVIDER_QUALIFICATION_SCHEMA,
  inspectStarfield2VrNativeQualification,
  starfield2VrQualificationBlockers,
  evaluateStarfieldVrLaunch,
} from './starfieldVrLaunchPolicy.mjs';

const hash = (character) => character.repeat(64);
const gamePath = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Starfield\\Starfield.exe';
const proxyPath = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Starfield\\dxgi.dll';
const metaClientPath = 'C:\\Program Files\\Oculus\\Support\\oculus-client\\OculusClient.exe';

function mutarProfile() {
  return {
    schemaVersion: STARFIELD_VR_LAUNCH_SCHEMA,
    goal: 1591,
    workerGoal: 1595,
    status: 'ready',
    selectedProvider: 'mutar-openxr',
    transport: 'meta-air-link',
    game: {
      installationRoot: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Starfield',
      launchExecutablePath: gamePath,
      launchExecutableSha256: hash('a'),
    },
    runtime: { openxrRuntime: 'meta' },
    provider: {
      version: 'v2.0.1.Public',
      files: [{ role: 'injection-proxy', path: proxyPath, sha256: hash('b') }],
    },
    evidence: {
      verdict: STARFIELD_VR_LAUNCH_EVIDENCE_VERDICT,
      packetPath: 'C:\\Users\\Starfield Fixture\\Documents\\Stephanos-openclaw-workspace\\vr\\evidence\\packet.json',
      verifiedAtUtc: '2026-07-30T07:00:00.000Z',
    },
  };
}

function mutarObservations() {
  return {
    platform: 'win32',
    gameLauncher: { path: gamePath, sha256: hash('a'), exists: true },
    providerFiles: [{ path: proxyPath, sha256: hash('b'), exists: true }],
    metaClient: { path: metaClientPath, exists: true },
    airLinkSession: { active: true },
    activeOpenXrRuntimePath: 'C:\\Program Files\\Oculus\\Support\\oculus-runtime\\oculus_openxr_64.json',
  };
}

test('verified Mutar OpenXR profile launches through Meta Air Link', () => {
  const result = evaluateStarfieldVrLaunch(mutarProfile(), mutarObservations(), {
    now: new Date('2026-07-30T08:00:00.000Z'),
  });
  assert.equal(result.ok, true);
  assert.equal(result.action, STARFIELD_VR_LAUNCH_ACTIONS.MUTAR_OPENXR);
  assert.deepEqual(result.blockers, []);
});

test('Air Link must already be active before Starfield starts', () => {
  const observations = mutarObservations();
  observations.airLinkSession.active = false;
  const result = evaluateStarfieldVrLaunch(mutarProfile(), observations);
  assert.equal(result.action, STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED);
  assert.ok(result.blockers.includes('meta-air-link-session-not-active'));
});

test('current Meta Horizon Client.exe identity is accepted', () => {
  const observations = mutarObservations();
  observations.metaClient.path = 'C:\\Program Files\\Oculus\\Support\\oculus-client\\Client.exe';
  const result = evaluateStarfieldVrLaunch(mutarProfile(), observations);
  assert.equal(result.ok, true);
  assert.equal(result.action, STARFIELD_VR_LAUNCH_ACTIONS.MUTAR_OPENXR);
});

test('arbitrary Meta client executable names remain blocked', () => {
  const observations = mutarObservations();
  observations.metaClient.path = 'C:\\Program Files\\Oculus\\Support\\oculus-client\\Other.exe';
  const result = evaluateStarfieldVrLaunch(mutarProfile(), observations);
  assert.ok(result.blockers.includes('meta-horizon-link-client-identity-mismatch'));
});


test('game and provider hashes bind launch to the verified evidence packet', () => {
  const observations = mutarObservations();
  observations.gameLauncher.sha256 = hash('c');
  observations.providerFiles[0].sha256 = hash('d');
  const result = evaluateStarfieldVrLaunch(mutarProfile(), observations);
  assert.ok(result.blockers.includes('game-launcher-identity-mismatch'));
  assert.ok(result.blockers.includes('provider-file-identity-mismatch:injection-proxy'));
});

test('Mutar cannot launch through a non-Meta OpenXR runtime', () => {
  const observations = mutarObservations();
  observations.activeOpenXrRuntimePath = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\SteamVR\\steamxr_win64.json';
  const result = evaluateStarfieldVrLaunch(mutarProfile(), observations);
  assert.ok(result.blockers.includes('meta-openxr-runtime-not-active'));
});

test('arbitrary executable paths are rejected even with matching hashes', () => {
  const profile = mutarProfile();
  const observations = mutarObservations();
  profile.game.launchExecutablePath = 'C:\\Windows\\System32\\cmd.exe';
  observations.gameLauncher.path = profile.game.launchExecutablePath;
  const result = evaluateStarfieldVrLaunch(profile, observations);
  assert.ok(result.blockers.includes('game-launcher-not-allowlisted'));
});

test('verified VorpX fallback remains a first-class launch action', () => {
  const profile = mutarProfile();
  profile.selectedProvider = 'vorpx';
  profile.provider = {
    version: 'operator-owned-baseline',
    companionExecutablePath: 'C:\\Program Files (x86)\\Animation Labs\\vorpX\\vorpControl.exe',
    companionExecutableSha256: hash('c'),
  };
  profile.runtime = { openxrRuntime: 'not-required' };
  const observations = mutarObservations();
  observations.companionExecutable = {
    path: profile.provider.companionExecutablePath,
    sha256: hash('c'),
    exists: true,
  };
  observations.activeOpenXrRuntimePath = '';
  const result = evaluateStarfieldVrLaunch(profile, observations);
  assert.equal(result.ok, true);
  assert.equal(result.action, STARFIELD_VR_LAUNCH_ACTIONS.VORPX);
});

test('a merely present dxgi.dll is not enough without verified evidence', () => {
  const profile = mutarProfile();
  profile.evidence.verdict = 'UNVERIFIED';
  const result = evaluateStarfieldVrLaunch(profile, mutarObservations());
  assert.ok(result.blockers.includes('verified-launch-evidence-missing'));
});

function starfield2VrFixture() {
  const profile = mutarProfile();
  const observations = mutarObservations();
  const loaderPath = profile.game.installationRoot + '\\openxr_loader.dll';
  profile.selectedProvider = 'starfield2vr';
  Object.assign(profile.game, { executableSha256: hash('a'), version: '1.16.244', distribution: 'steam' });
  profile.provider = {
    repository: 'Kingmemarley/Starfield2VR',
    version: 'v1.3.0', candidateDigest: hash('d'),
    files: [
      { role: 'injection-proxy', path: proxyPath, sha256: hash('e') },
      { role: 'openxr-loader', path: loaderPath, sha256: hash('f') },
    ],
  };
  profile.provider.qualification = {
    schemaVersion: STARFIELD_VR_PROVIDER_QUALIFICATION_SCHEMA,
    verdict: 'STARFIELD_VR_PROVIDER_QUALIFIED', provider: 'starfield2vr',
    repository: 'Kingmemarley/Starfield2VR', version: 'v1.3.0', candidateDigest: hash('d'),
    gameExecutableSha256: hash('a'), gameVersion: '1.16.244', distribution: 'steam',
    openxrRuntime: 'meta', transport: 'meta-air-link',
    files: profile.provider.files.map(({ role, sha256 }) => ({ role, sha256 })),
    checks: { compatibility: true, dependencies: true, localPatches: true, startup: true, saveLoad: true, rollback: true },
    verifiedAtUtc: '2026-12-01T10:00:00Z', evidencePacketSha256: hash('c'),
    diagnosticOnly: false, deploymentAllowed: true,
  };
  observations.providerFiles = profile.provider.files.map(({ path, sha256 }) => ({ path, sha256, exists: true }));
  observations.gameExecutable = { path: gamePath, sha256: hash('a'), exists: true, version: '1.16.244' };
  observations.gameDistribution = 'steam';
  return { profile, observations };
}

test('Starfield2VR identity matching does not grant unauthenticated launch authority or inherit MutaR readiness', () => {
  const { profile, observations } = starfield2VrFixture();
  const authorizationAbsent = { ...profile.provider.qualification };
  delete authorizationAbsent.diagnosticOnly;
  delete authorizationAbsent.deploymentAllowed;
  assert.deepEqual(starfield2VrQualificationBlockers({
    version: profile.provider.version, candidateDigest: profile.provider.candidateDigest,
    files: profile.provider.files, gameExecutableSha256: profile.game.executableSha256,
    gameVersion: profile.game.version, distribution: profile.game.distribution,
    qualification: authorizationAbsent,
  }), ['starfield2vr-launch-guard-not-authorized']);

  assert.deepEqual(starfield2VrQualificationBlockers({
    version: profile.provider.version, candidateDigest: profile.provider.candidateDigest,
    files: profile.provider.files, gameExecutableSha256: profile.game.executableSha256,
    gameVersion: profile.game.version, distribution: profile.game.distribution,
    qualification: profile.provider.qualification,
  }), []);
  assert.notEqual(STARFIELD_VR_LAUNCH_ACTIONS.STARFIELD2VR, STARFIELD_VR_LAUNCH_ACTIONS.MUTAR_OPENXR);
  // Even a completely self-consistent file with every claimed check set true
  // is not authenticated evidence from the existing native qualification owner.
  profile.provider.qualification.nativeAuthorityVerified = true;
  const result = evaluateStarfieldVrLaunch(profile, observations);
  assert.equal(result.ok, false);
  assert.equal(result.action, STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED);
  assert.ok(result.blockers.includes('starfield2vr-native-qualification-unavailable'));
  assert.equal(inspectStarfield2VrNativeQualification({ nativeAuthorityVerified: true, qualification: profile.provider.qualification }).ok, false);
  const relabelled = mutarProfile();
  relabelled.selectedProvider = 'starfield2vr';
  const rejected = evaluateStarfieldVrLaunch(relabelled, mutarObservations());
  assert.equal(rejected.ok, false);
  assert.ok(rejected.blockers.includes('starfield2vr-qualification-missing'));
  assert.ok(rejected.blockers.includes('starfield2vr-repository-mismatch'));
});

test('Starfield2VR qualification binds candidate, actual game, files and each native proof', () => {
  for (const [field, value, blocker] of [
    ['provider', 'mutar-openxr', 'starfield2vr-qualification-provider-mismatch'],
    ['version', 'v1.2.0', 'starfield2vr-qualification-version-mismatch'],
    ['candidateDigest', hash('0'), 'starfield2vr-qualification-candidate-mismatch'],
    ['gameExecutableSha256', hash('0'), 'starfield2vr-qualification-game-mismatch'],
    ['gameVersion', '1.16.236', 'starfield2vr-qualification-game-version-mismatch'],
    ['distribution', 'gamepass', 'starfield2vr-qualification-distribution-mismatch'],
    ['openxrRuntime', 'vdxr', 'starfield2vr-qualification-runtime-mismatch'],
    ['evidencePacketSha256', '', 'starfield2vr-qualification-evidence-missing'],
    ['verifiedAtUtc', '2099-01-01T00:00:00Z', 'starfield2vr-qualification-time-invalid'],
  ]) {
    const { profile, observations } = starfield2VrFixture();
    profile.provider.qualification[field] = value;
    assert.ok(evaluateStarfieldVrLaunch(profile, observations).blockers.includes(blocker), field);
  }
  for (const check of ['compatibility', 'dependencies', 'localPatches', 'startup', 'saveLoad', 'rollback']) {
    const { profile, observations } = starfield2VrFixture();
    profile.provider.qualification.checks[check] = false;
    assert.ok(evaluateStarfieldVrLaunch(profile, observations).blockers.includes('starfield2vr-qualification-check-not-proven:' + check));
  }
  const { profile, observations } = starfield2VrFixture();
  profile.provider.qualification.files[0].sha256 = hash('b');
  assert.ok(evaluateStarfieldVrLaunch(profile, observations).blockers.includes('starfield2vr-qualification-file-mismatch:injection-proxy'));
});

test('Starfield2VR requires the observed Steam build and fixed installed DLL locations', () => {
  for (const mutate of [
    (fx) => { fx.observations.gameExecutable.version = '1.16.236'; },
    (fx) => { fx.observations.gameExecutable.sha256 = hash('0'); },
    (fx) => { fx.observations.gameDistribution = 'unknown'; },
    (fx) => { fx.observations.activeOpenXrRuntimePath = 'C:\\SteamVR\\steamxr_win64.json'; },
    (fx) => {
      fx.profile.provider.files[0].path = 'C:\\elsewhere\\dxgi.dll';
      fx.observations.providerFiles[0].path = fx.profile.provider.files[0].path;
    },
  ]) {
    const fixture = starfield2VrFixture();
    mutate(fixture);
    assert.equal(evaluateStarfieldVrLaunch(fixture.profile, fixture.observations).ok, false);
  }
});
