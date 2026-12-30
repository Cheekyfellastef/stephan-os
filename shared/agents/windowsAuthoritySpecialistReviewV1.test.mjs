import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1,
  inspectCommanderHandoffContractsForTest,
  WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1,
  WINDOWS_AUTHORITY_MAILBOX_ROLLOVER_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1,
  WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_PATHS_V1,
  WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_PATHS_V1,
  WINDOWS_AUTHORITY_CANONICAL_MAILBOX_NATIVE_PATHS_V1,
  analyzeWindowsAuthoritySpecialistReview,
} from './windowsAuthoritySpecialistReviewV1.mjs';

await import('./windowsAuthoritySpecialistReviewCoreV1.test.mjs');
await import('./windowsAuthorityNoFaffRescueReviewV1.test.mjs');
await import('./windowsAuthorityRecoveryMeshGuardianReviewV1.test.mjs');
await import('./windowsAuthorityRecoveryMeshLaunchLivenessReviewV1.test.mjs');
await import('./windowsAuthorityLegacyBackendMigrationReviewV1.test.mjs');
await import('./windowsAuthorityOpenClawRecoveryReviewV1.test.mjs');
await import('./windowsAuthorityLocalChatRecoveryReviewV1.test.mjs');
await import('./windowsAuthorityMobileRecoveryExecutorReviewV1.test.mjs');
await import('./windowsAuthorityMobileRecoveryVerificationJournalReviewV1.test.mjs');
await import('./windowsAuthorityMobileRecoveryGitHubConsumerReviewV1.test.mjs');
await import('./windowsAuthorityMobileRecoveryLifeboatInstallerReviewV1.test.mjs');
await import('./windowsAuthorityBattleBridgeLifeboatActivationReviewV1.test.mjs');
await import('./windowsAuthorityLifeboatPrincipalSidReviewV1.test.mjs');
await import('./windowsAuthorityWorkerWatchdogReviewV1.test.mjs');
await import('./windowsAuthorityMissionWorkerCleanupReviewV1.test.mjs');
await import('./windowsAuthorityForgeM3ExecutorReviewV1.test.mjs');
await import('./windowsAuthorityForgePodmanPrerequisiteReviewV1.test.mjs');
await import('./windowsAuthorityIgnitionConvergenceReviewV1.test.mjs');
await import('./windowsAuthorityStarfieldVrLauncherReviewV1.test.mjs');
await import('./windowsAuthorityStarfieldVrAerObserveReviewV1.test.mjs');
// Exercise the exact fail-closed governor reviewer semantics in the hosted router suite.
await import('./windowsAuthorityVrResourceGovernorReviewV1.test.mjs');
await import('./windowsAuthoritySovereignFixedRuntimeReviewV1.test.mjs');
await import('./windowsAuthoritySovereignReviewerProfileReviewV1.test.mjs');
await import('./windowsAuthorityCanonicalMailboxNativeEvidenceReviewV1.test.mjs');
await import('./windowsAuthorityIgnitionDesktopRepairV1.test.mjs');

const HEAD = '7acff57ddff6a506244af99d518b9b73bf1208f6';
const BASE = 'e31861d2d74e564cd7e15434774a3a0313721baa';

// Preserve the established two-provider review independently of the separately
// qualified PR3550 runtime. Its complete new estate has its own pinned tests.
function legacyStarfieldSourceUrl(filename) {
  return new URL(filename === 'launch-starfield-vr.ps1'
    ? './fixtures/starfield-vr-four-card-3550/launch-starfield-vr-legacy-main9867.ps1.txt'
    : '../../scripts/windows/' + filename, import.meta.url);
}

function gitBlobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`, 'utf8').update(bytes).digest('hex');
}

function input(overrides = {}) {
  return {
    repository: 'Cheekyfellastef/stephan-os',
    prNumber: 2164,
    branch: 'fix/canonical-mailbox-rollover-2158-v1',
    sourceHead: HEAD,
    baseSha: BASE,
    analysis: {
      findings: WINDOWS_AUTHORITY_MAILBOX_ROLLOVER_PATHS_V1.map((path) => ({
        severity: 'P0',
        code: 'unsupported-high-risk-surface',
        path,
      })),
      counts: { P0: 2, P1: 0, P2: 0 },
    },
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository: 'Cheekyfellastef/stephan-os',
      sourceHead: HEAD,
      sourceCommitSha: HEAD,
      baseSha: BASE,
      liveMainBeforeSha: BASE,
      liveMainAfterSha: BASE,
      parents: [BASE],
      comparison: {
        status: 'ahead',
        aheadBy: 65,
        behindBy: 0,
        baseCommitSha: BASE,
        mergeBaseCommitSha: BASE,
      },
    },
    sources: [],
    ...overrides,
  };
}


test('router preserves exact governor specialist source pin after metadata fail-closed correction', async () => {
  const reviewerSource = await readFile(new URL('./windowsAuthorityVrResourceGovernorReviewV1.mjs', import.meta.url), 'utf8');
  const routerSource = await readFile(new URL('./windowsAuthoritySpecialistReviewV1.mjs', import.meta.url), 'utf8');
  assert.equal(gitBlobSha(reviewerSource), 'b1dc335860bc0088bba8decd89756b85b340fa3a');
  assert.ok(routerSource.includes("const VR_RESOURCE_GOVERNOR_BLOB_SHA = 'b1dc335860bc0088bba8decd89756b85b340fa3a';"));
  assert.ok(reviewerSource.includes('counts.P0 === 1'));
  assert.ok(reviewerSource.includes("analysis.verdict === 'findings'"));
});

test('router admits only the registered native governor source without granting runtime authority', async () => {
  const path = 'scripts/windows/run-vr-resource-governor.ps1';
  const content = await readFile(new URL('./fixtures/windows-authority-vr-resource-governor-review-v1/native-custody-04019.ps1', import.meta.url), 'utf8');
  const repository = 'Cheekyfellastef/stephan-os';
  const claim = {
    repository,
    sourceHead: HEAD,
    analysis: {
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path }],
      counts: { P0: 1, P1: 0, P2: 0 },
      verdict: 'findings',
    },
    sources: [{
      schemaVersion: 'stephanos.windows-authority-source.v1', repository, path,
      ref: HEAD, exists: true, size: Buffer.byteLength(content), blobSha: gitBlobSha(content), content,
    }],
  };
  const accepted = analyzeWindowsAuthoritySpecialistReview(claim);
  assert.equal(accepted.eligible, true);
  assert.equal(accepted.clean, true, JSON.stringify(accepted.findings));
  assert.deepEqual(accepted.reviewedPaths, [path]);
  for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
    assert.equal(accepted[key], false);
  }
  const changed = content + '\nStart-Process calc.exe\n';
  const rejected = analyzeWindowsAuthoritySpecialistReview({ ...claim, sources: [{
    ...claim.sources[0], content: changed, size: Buffer.byteLength(changed), blobSha: gitBlobSha(changed),
  }] });
  assert.equal(rejected.clean, false);
  assert.deepEqual(rejected.proofRefs, []);
  assert.ok(rejected.findings.some(item => item.code === 'vr-governor-source-contract-unregistered'));
});

test('routes exact #2164 two-path Windows escalation through the bounded mailbox rollover profile', () => {
  const result = analyzeWindowsAuthoritySpecialistReview(input());
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_MAILBOX_ROLLOVER_PATHS_V1);
  assert.ok(result.findings.some((item) => item.code === 'mailbox-rollover-source-inventory-invalid'));
});

test('accepts the exact escalation set independent of finding order', () => {
  const baseInput = input();
  const result = analyzeWindowsAuthoritySpecialistReview(input({
    analysis: {
      ...baseInput.analysis,
      findings: [...baseInput.analysis.findings].reverse(),
    },
  }));
  assert.equal(result.eligible, true);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_MAILBOX_ROLLOVER_PATHS_V1);
});

test('wrong PR, branch or escalation set cannot enter the #2164 profile', () => {
  assert.equal(analyzeWindowsAuthoritySpecialistReview(input({ prNumber: 2165 })).eligible, false);
  assert.equal(analyzeWindowsAuthoritySpecialistReview(input({ branch: 'other' })).eligible, false);
  const bad = input();
  bad.analysis = {
    findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path: WINDOWS_AUTHORITY_MAILBOX_ROLLOVER_PATHS_V1[0] }],
    counts: { P0: 1, P1: 0, P2: 0 },
  };
  assert.equal(analyzeWindowsAuthoritySpecialistReview(bad).eligible, false);
});

test('synthetic or repinned source bytes cannot be cleared by the exact source profile', () => {
  const sources = WINDOWS_AUTHORITY_MAILBOX_ROLLOVER_PATHS_V1.map((path) => {
    const content = `# synthetic ${path}\n`;
    return {
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: 'Cheekyfellastef/stephan-os',
      path,
      ref: HEAD,
      exists: true,
      size: Buffer.byteLength(content, 'utf8'),
      blobSha: gitBlobSha(content),
      content,
    };
  });
  const result = analyzeWindowsAuthoritySpecialistReview(input({ sources }));
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.findings.filter((item) => item.code === 'mailbox-rollover-exact-source-not-pinned').length, 2);
});

test('registry source pins the current bounded mailbox recovery blobs and grants no mutation or qualification authority', async () => {
  const source = await readFile(new URL('./windowsAuthoritySpecialistReviewV1.mjs', import.meta.url), 'utf8');
  assert.match(source, /2c4bcfe69f030071e0bbd278f7fd55b7da9a0cba/);
  assert.match(source, /b86ac43ed02f9742bc3213b1e847707f79a6153f/);
  assert.match(source, /f66cc26ef865bb840522b16cbb53f830f9499838/);
  assert.match(source, /b1dc335860bc0088bba8decd89756b85b340fa3a/);
  assert.match(source, /1b103fda85c371a218f38f20fe5163ca3f5042bf/);
  assert.match(source, /sourceMutationAllowed:\s*false/);
  assert.match(source, /mergeAuthority:\s*false/);
  assert.match(source, /runtimeMutationAllowed:\s*false/);
  assert.match(source, /providerQualificationAuthority:\s*false/);
});

test('routes exact Lifeboat principal repair through the SID specialist before the frozen fallback', () => {
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    sourceHead: 'a'.repeat(40),
    analysis: {
      findings: [{
        severity: 'P0',
        code: 'unsupported-high-risk-surface',
        path: 'scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1',
      }],
      counts: { P0: 1, P1: 0, P2: 0 },
    },
    sources: [],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_SOURCE_REQUIRED');
});


test('routes exact Starfield VR launcher escalation through the qualified one-path specialist', async () => {
  const path = WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0];
  const content = await readFile(legacyStarfieldSourceUrl('launch-starfield-vr.ps1'), 'utf8');
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    sourceHead: HEAD,
    analysis: {
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path }],
      counts: { P0: 1, P1: 0, P2: 0 },
    },
    sources: [{
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: 'Cheekyfellastef/stephan-os',
      path,
      ref: HEAD,
      exists: true,
      size: Buffer.byteLength(content, 'utf8'),
      blobSha: gitBlobSha(content),
      content,
    }],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_SPECIALIST_CLEAN');
});


test('composes exact Starfield VR splash and launcher escalations without widening specialist scope', async () => {
  const splashPath = WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1.find((path) => path.endsWith('launch-starfield-vr-with-splash.ps1'));
  const launcherPath = WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0];
  const [splashContent, launcherContent] = await Promise.all([
    readFile(new URL('../../scripts/windows/launch-starfield-vr-with-splash.ps1', import.meta.url), 'utf8'),
    readFile(legacyStarfieldSourceUrl('launch-starfield-vr.ps1'), 'utf8'),
  ]);
  const sources = [[splashPath, splashContent], [launcherPath, launcherContent]].map(([path, content]) => ({
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository: 'Cheekyfellastef/stephan-os',
    path,
    ref: HEAD,
    exists: true,
    size: Buffer.byteLength(content, 'utf8'),
    blobSha: gitBlobSha(content),
    content,
  }));
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    sourceHead: HEAD,
    analysis: {
      findings: [splashPath, launcherPath].map((path) => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
      counts: { P0: 2, P1: 0, P2: 0 },
      verdict: 'findings',
    },
    sources,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.deepEqual(result.reviewedPaths, [splashPath, launcherPath]);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_STARFIELD_VR_COMPOSITE_SPECIALIST_CLEAN');
});


test('routes exact Starfield VR AER Observe escalation through the qualified specialist', async () => {
  const path = WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1[0];
  const content = await readFile(new URL('../../scripts/windows/run-starfield-aer-stabilizer-observe.ps1', import.meta.url), 'utf8');
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    sourceHead: HEAD,
    analysis: {
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path }],
      counts: { P0: 1, P1: 0, P2: 0 },
    },
    sources: [{
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: 'Cheekyfellastef/stephan-os',
      path,
      ref: HEAD,
      exists: true,
      size: Buffer.byteLength(content, 'utf8'),
      blobSha: gitBlobSha(content),
      content,
    }],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_SPECIALIST_CLEAN');
});

test('composes exact Starfield VR splash and AER Observe escalations without widening specialist scope', async () => {
  const splashPath = WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1.find((path) => path.endsWith('launch-starfield-vr-with-splash.ps1'));
  const aerPath = WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1[0];
  const [splashContent, aerContent] = await Promise.all([
    readFile(new URL('../../scripts/windows/launch-starfield-vr-with-splash.ps1', import.meta.url), 'utf8'),
    readFile(new URL('../../scripts/windows/run-starfield-aer-stabilizer-observe.ps1', import.meta.url), 'utf8'),
  ]);
  const sources = [[splashPath, splashContent], [aerPath, aerContent]].map(([path, content]) => ({
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository: 'Cheekyfellastef/stephan-os',
    path,
    ref: HEAD,
    exists: true,
    size: Buffer.byteLength(content, 'utf8'),
    blobSha: gitBlobSha(content),
    content,
  }));
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    sourceHead: HEAD,
    analysis: {
      findings: [splashPath, aerPath].map((path) => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
      counts: { P0: 2, P1: 0, P2: 0 },
      verdict: 'findings',
    },
    sources,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.deepEqual(result.reviewedPaths, [splashPath, aerPath]);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_STARFIELD_VR_AER_COMPOSITE_SPECIALIST_CLEAN');
});


test('composite reviewer rejects inherited P0 summaries behind unrelated three-key counts', async () => {
  const splashPath = WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1.find((path) =>
    path.endsWith('launch-starfield-vr-with-splash.ps1'));
  for (const [partnerPath, partnerFile] of [
    [WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0], 'launch-starfield-vr.ps1'],
    [WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1[0], 'run-starfield-aer-stabilizer-observe.ps1'],
  ]) {
    const content = await Promise.all([
      readFile(new URL('../../scripts/windows/launch-starfield-vr-with-splash.ps1', import.meta.url), 'utf8'),
      readFile(legacyStarfieldSourceUrl(partnerFile), 'utf8'),
    ]);
    const paths = [splashPath, partnerPath];
    const sources = content.map((bytes, index) => ({
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: 'Cheekyfellastef/stephan-os',
      path: paths[index],
      ref: HEAD,
      exists: true,
      size: Buffer.byteLength(bytes, 'utf8'),
      blobSha: gitBlobSha(bytes),
      content: bytes,
    }));
    const baseAnalysis = {
      findings: paths.map((path) => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
      counts: { P0: 2, P1: 0, P2: 0 },
      verdict: 'findings',
    };
    const review = (analysis) => analyzeWindowsAuthoritySpecialistReview({
      repository: 'Cheekyfellastef/stephan-os', sourceHead: HEAD, analysis, sources,
    });
    assert.equal(review(baseAnalysis).clean, true, 'reviewed legacy source must remain eligible');
    const inheritedCounts = Object.assign(Object.create({ P0: 2, P1: 0, P2: 0 }), {
      other1: 0, other2: 0, other3: 0,
    });
    const denied = review({ ...baseAnalysis, counts: inheritedCounts });
    assert.equal(denied.eligible, false, 'inherited authority claims must be refused before any sibling can inspect them');
    assert.equal(denied.clean, false);
    assert.equal(denied.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE');
    assert.deepEqual(denied.proofRefs, [], 'no positive source proof from inherited count claims');
    for (const key of ['sourceMutationAllowed', 'mergeAuthority',
      'runtimeMutationAllowed', 'providerQualificationAuthority']) {
      assert.equal(denied[key], false, key);
    }
  }
});

test('routes exact #3362 fixed-runtime Windows escalation through the sovereign specialist', () => {
  const head = 'a'.repeat(40);
  const base = '2f56252825d5bbc9aa0a684808fd141eff74c84c';
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    prNumber: 3362,
    branch: 'fix/2961-fixed-runtime-closure-relay-proof-20261031',
    sourceHead: head,
    baseSha: base,
    analysis: {
      findings: WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_PATHS_V1.map(path => ({
        severity: 'P0', code: 'unsupported-high-risk-surface', path,
      })),
      counts: { P0: 2, P1: 0, P2: 0 },
    },
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository: 'Cheekyfellastef/stephan-os',
      sourceHead: head,
      sourceCommitSha: head,
      baseSha: base,
      liveMainBeforeSha: base,
      liveMainAfterSha: base,
      parents: [base],
      comparison: { status: 'ahead', aheadBy: 1, behindBy: 0, baseCommitSha: base, mergeBaseCommitSha: base },
    },
    sources: [],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_SOVEREIGN_FIXED_RUNTIME_PATHS_V1);
  assert.ok(result.findings.some(item => item.code === 'fixed-runtime-specialist-exact-source-not-pinned'));
});


test('routes exact #3302 seven Windows source-only P0s before the frozen legacy reviewer without granting native authority', () => {
  const head = 'a'.repeat(40), base = 'b'.repeat(40);
  const result = analyzeWindowsAuthoritySpecialistReview({
    repository: 'Cheekyfellastef/stephan-os',
    prNumber: 3302,
    branch: 'codex/2315-saturated-rotation-control-v1',
    sourceHead: head, baseSha: base,
    analysis: {
      findings: WINDOWS_AUTHORITY_CANONICAL_MAILBOX_NATIVE_PATHS_V1.map(path => ({
        severity: 'P0', code: 'unsupported-high-risk-surface', path,
      })),
      counts: { P0: 7, P1: 0, P2: 0 },
    },
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository: 'Cheekyfellastef/stephan-os', sourceHead: head,
      sourceCommitSha: head, baseSha: base,
      liveMainBeforeSha: base, liveMainAfterSha: base, parents: [base],
      comparison: { status: 'ahead', aheadBy: 1, behindBy: 0,
        baseCommitSha: base, mergeBaseCommitSha: base },
    },
    sources: [],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.findings.filter(x => x.code === 'mailbox-native-source-blob-mismatch').length, 7);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_CANONICAL_MAILBOX_NATIVE_PATHS_V1);
  assert.equal(result.nativeProducerQualified, false);
  assert.equal(result.nativeEvidenceAuthenticated, false);
  assert.equal(result.freezeCertified, false);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.epochAdoptionAuthorized, false);
});


test('routes exact #3439 Reviewer bootstrap escalation before frozen fallback', () => {
  const head='a'.repeat(40), base='b'.repeat(40);
  const result=analyzeWindowsAuthoritySpecialistReview({
    repository:'Cheekyfellastef/stephan-os',prNumber:3439,
    branch:'fix/sovereign-reviewer-win32-wsl-proof-bridge-20261012',
    sourceHead:head,baseSha:base,
    analysis:{findings:WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_PATHS_V1.map(path=>({
      severity:'P0',code:'unsupported-high-risk-surface',path})),counts:{P0:3,P1:0,P2:0}},
    lineageEvidence:{schemaVersion:'stephanos.windows-authority-reconciliation-lineage.v1',
      repository:'Cheekyfellastef/stephan-os',sourceHead:head,sourceCommitSha:head,baseSha:base,
      liveMainBeforeSha:base,liveMainAfterSha:base,parents:['c'.repeat(40)],
      comparison:{status:'ahead',aheadBy:1,behindBy:0,baseCommitSha:base,mergeBaseCommitSha:base}},
    sources:[],
  });
  assert.equal(result.eligible,true);
  assert.deepEqual(result.reviewedPaths,WINDOWS_AUTHORITY_SOVEREIGN_REVIEWER_PROFILE_PATHS_V1);
  assert.equal(result.clean,false);
});

test('composite specialist suppresses every positive source proof if either child fails exact evidence', async () => {
  const splashPath = WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1.find(path =>
    path.endsWith('launch-starfield-vr-with-splash.ps1'));
  for (const [partnerPath, file] of [
    [WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0], 'launch-starfield-vr.ps1'],
    [WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1[0], 'run-starfield-aer-stabilizer-observe.ps1'],
  ]) {
    const [splash, partner] = await Promise.all([
      readFile(new URL('../../scripts/windows/launch-starfield-vr-with-splash.ps1', import.meta.url), 'utf8'),
      readFile(legacyStarfieldSourceUrl(file), 'utf8'),
    ]);
    const paths = [splashPath, partnerPath];
    const sources = [splash, partner].map((content, index) => ({
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: 'Cheekyfellastef/stephan-os',
      path: paths[index], ref: HEAD, exists: true,
      size: Buffer.byteLength(content, 'utf8'), blobSha: gitBlobSha(content), content,
    }));
    const request = (evidence) => analyzeWindowsAuthoritySpecialistReview({
      repository: 'Cheekyfellastef/stephan-os', sourceHead: HEAD,
      analysis: {
        findings: paths.map(path => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
        counts: { P0: 2, P1: 0, P2: 0 },
        verdict: 'findings',
      },
      sources: evidence,
    });
    const clean = request(sources);
    assert.equal(clean.eligible, true);
    assert.equal(clean.clean, true, JSON.stringify(clean.findings));
    assert.ok(clean.proofRefs.length >= 1, 'baseline must contain a real positive proof');
    assert.equal(clean.schemaVersion, 'stephanos.windows-authority-specialist-review.v1');
    for (const property of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
      assert.equal(clean[property], false, property + ' must remain denied on clean composite evidence');
    }
    for (const damagedIndex of [0, 1]) {
      // Self-consistent metadata is not enough: one child has absent source bytes.
      // The other child remains valid and previously leaked a positive proofRef.
      const invalidSources = sources.map((entry, index) => index === damagedIndex
        ? { ...entry, content: '', size: 0, blobSha: gitBlobSha('') } : entry);
      const rejected = request(invalidSources);
      assert.equal(rejected.eligible, true);
      assert.equal(rejected.clean, false, 'one failed child must fail the composite');
      assert.ok(rejected.findings.length > 0);
      assert.deepEqual(rejected.proofRefs, [], 'no partial positive proof on any P0 finding');
      assert.equal(rejected.schemaVersion, 'stephanos.windows-authority-specialist-review.v1');
      for (const property of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
        assert.equal(rejected[property], false, property + ' must be an explicit denial on child rejection');
      }
    }
  }
});

test('composite review refuses contradictory typed counts and verdict before delegating to child specialists', async () => {
  const splashPath = WINDOWS_AUTHORITY_STARFIELD_VR_SPLASH_PATHS_V1.find(path =>
    path.endsWith('launch-starfield-vr-with-splash.ps1'));
  for (const [partnerPath, filename] of [
    [WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0], 'launch-starfield-vr.ps1'],
    [WINDOWS_AUTHORITY_STARFIELD_VR_AER_OBSERVE_PATHS_V1[0], 'run-starfield-aer-stabilizer-observe.ps1'],
  ]) {
    const paths = [splashPath, partnerPath];
    const [splash, partner] = await Promise.all([
      readFile(new URL('../../scripts/windows/launch-starfield-vr-with-splash.ps1', import.meta.url), 'utf8'),
      readFile(legacyStarfieldSourceUrl(filename), 'utf8'),
    ]);
    const sources = [splash, partner].map((content, index) => ({
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: 'Cheekyfellastef/stephan-os',
      path: paths[index], ref: HEAD, exists: true,
      size: Buffer.byteLength(content, 'utf8'), blobSha: gitBlobSha(content), content,
    }));
    const analysis = {
      findings: paths.map(path => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
      counts: { P0: 2, P1: 0, P2: 0 },
      verdict: 'findings',
    };
    const review = (overrides = {}) => analyzeWindowsAuthoritySpecialistReview({
      repository: 'Cheekyfellastef/stephan-os', sourceHead: HEAD,
      analysis: { ...analysis, ...overrides }, sources,
    });
    assert.equal(review().clean, true, 'baseline confirms registered positive proof paths');

    // Presentation accessors stay inert and compatible. Method overrides on
    // the authority-bearing finding array are now refused before all siblings,
    // including those that call map/filter before deciding their eligibility.
    for (const kind of ['array-find', 'analysis-extra', 'input-extra']) {
      let getterCalls = 0;
      const unsafeFindings = analysis.findings.map((entry) => ({ ...entry }));
      const unsafeAnalysis = { ...analysis, findings: unsafeFindings };
      const unsafeInput = {
        repository: 'Cheekyfellastef/stephan-os', sourceHead: HEAD,
        analysis: unsafeAnalysis, sources,
      };
      const explosive = () => {
        getterCalls++;
        throw new Error('UNTRUSTED_COMPOSITE_GETTER_EXECUTED');
      };
      if (kind === 'array-find') {
        Object.defineProperty(unsafeFindings, 'find', { enumerable: true, get: explosive });
      } else if (kind === 'analysis-extra') {
        Object.defineProperty(unsafeAnalysis, 'untrustedExtra', { enumerable: true, get: explosive });
      } else {
        Object.defineProperty(unsafeInput, 'untrustedExtra', { enumerable: true, get: explosive });
      }
      const safe = analyzeWindowsAuthoritySpecialistReview(unsafeInput);
      assert.equal(getterCalls, 0, kind + ' must not invoke untrusted getter');
      if (kind === 'array-find') {
        assert.equal(safe.eligible, false, kind);
        assert.equal(safe.clean, false, kind + ' must be refused before dispatch');
        assert.deepEqual(safe.proofRefs, [], kind + ' cannot emit a partial proof');
        assert.equal(safe.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE');
      } else {
        assert.equal(safe.eligible, true, kind);
        assert.equal(safe.clean, true, kind + ' must preserve literal P0 evidence');
      }
      for (const authority of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
        assert.equal(safe[authority], false, kind + ' cannot grant ' + authority);
      }
    }

    // Accessor-backed upstream P0 identity claims are denied before any child
    // dispatch, rather than reaching the legacy composite classifier.
    for (const field of ['counts', 'verdict', 'clean']) {
      const forged = { ...analysis, clean: false };
      let getterCalls = 0;
      Object.defineProperty(forged, field, {
        enumerable: true, get() { getterCalls++; throw new Error('untrusted composite identity getter'); },
      });
      const denied = analyzeWindowsAuthoritySpecialistReview({
        repository: 'Cheekyfellastef/stephan-os', sourceHead: HEAD,
        analysis: forged, sources,
      });
      assert.equal(getterCalls, 0, field + ' getter must not execute');
      assert.equal(denied.eligible, false, field + ' accessor must be denied before child dispatch');
      assert.equal(denied.clean, false, field + ' accessor must fail closed');
      assert.deepEqual(denied.proofRefs, [], field + ' accessor must not yield proof');
      assert.equal(denied.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE');
    }
    // Sibling reviewers may read counts before the composite route selects a
    // specialist. Reject executable count identities at the shared entrypoint.
    for (const field of ['P0', 'P1', 'P2']) {
      const counts = { ...analysis.counts };
      const original = counts[field];
      let getterCalls = 0;
      Object.defineProperty(counts, field, {
        enumerable: true, get() { getterCalls++; return original; },
      });
      const denied = review({ counts });
      assert.equal(getterCalls, 0, field + ' must not execute before specialist dispatch');
      assert.equal(denied.eligible, false, field + ' count accessor must be denied at entrypoint');
      assert.equal(denied.clean, false, field + ' count accessor must fail closed');
      assert.deepEqual(denied.proofRefs, [], field + ' count accessor must not yield proof');
      assert.equal(denied.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE');
    }
    // Route discovery must not run getters even when they return the exact P0
    // identity. Both partner routes use this same candidate matcher.
    for (const index of [0, 1]) {
      for (const field of ['severity', 'code', 'path']) {
        const forgedFindings = analysis.findings.map((entry) => ({ ...entry }));
        const literal = forgedFindings[index][field];
        let getterCalls = 0;
        Object.defineProperty(forgedFindings[index], field, {
          enumerable: true,
          get() { getterCalls++; return literal; },
        });
        const denied = review({ findings: forgedFindings });
        assert.equal(getterCalls, 0, 'candidate discovery must not run ' + field + ' getter at ' + index);
        assert.equal(denied.clean, false);
        assert.deepEqual(denied.proofRefs, []);
      }
    }
    // Descriptor-only routing must not invoke Proxy traps, including proxies
    // nested in findings/counts, a prototype link, or revoked Proxy objects.
    // Cover both existing Starfield composite partner routes without new lanes.
    for (const kind of ['finding-0', 'finding-1', 'counts', 'prototype',
      'revoked-finding', 'revoked-counts']) {
      let trapCalls = 0;
      const findings = analysis.findings.map((entry) => ({ ...entry }));
      let counts = { ...analysis.counts };
      const hostile = (target) => new Proxy(target, {
        getOwnPropertyDescriptor(object, key) {
          trapCalls++;
          return Reflect.getOwnPropertyDescriptor(object, key);
        },
        getPrototypeOf(object) {
          trapCalls++;
          return Reflect.getPrototypeOf(object);
        },
        get(object, key, receiver) {
          trapCalls++;
          return Reflect.get(object, key, receiver);
        },
        has(object, key) {
          trapCalls++;
          return Reflect.has(object, key);
        },
      });
      if (kind === 'finding-0' || kind === 'finding-1') {
        const index = Number(kind.at(-1));
        findings[index] = hostile(findings[index]);
      } else if (kind === 'counts') {
        counts = hostile(counts);
      } else if (kind === 'prototype') {
        delete findings[0].path;
        Object.setPrototypeOf(findings[0], hostile({ path: paths[0] }));
      } else if (kind === 'revoked-finding') {
        const revoked = Proxy.revocable(findings[0], {});
        revoked.revoke();
        findings[0] = revoked.proxy;
      } else if (kind === 'revoked-counts') {
        const revoked = Proxy.revocable(counts, {});
        revoked.revoke();
        counts = revoked.proxy;
      }
      const denied = review({ findings, counts });
      assert.equal(trapCalls, 0, kind + ' must not execute a Proxy trap');
      // The router now rejects nested executable evidence BEFORE a sibling
      // reviewer can inspect it; stricter pre-dispatch denial replaces the
      // earlier post-dispatch composite-finding classification.
      assert.equal(denied.eligible, false, kind + ' must be rejected before child dispatch');
      assert.equal(denied.clean, false, kind + ' must not qualify clean review');
      assert.deepEqual(denied.proofRefs, [], kind + ' must not create positive proof');
      assert.equal(denied.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE', kind);
    }

    // Getter-backed array indices are also executable, not wire findings.
    for (const index of [0, 1]) {
      const forgedFindings = analysis.findings.map((entry) => ({ ...entry }));
      const literal = forgedFindings[index];
      let getterCalls = 0;
      Object.defineProperty(forgedFindings, String(index), {
        enumerable: true,
        get() { getterCalls++; return literal; },
      });
      const denied = review({ findings: forgedFindings });
      assert.equal(getterCalls, 0, 'candidate discovery must not run index getter ' + index);
      assert.equal(denied.clean, false);
      assert.deepEqual(denied.proofRefs, []);
    }
    // A valid upstream envelope may not carry prototype-forged P0 finding fields.
    for (const index of [0, 1]) {
      for (const field of ['severity', 'code', 'path']) {
        const findings = analysis.findings.map((item, i) => {
          if (i !== index) return item;
          const forged = { ...item };
          const inherited = forged[field];
          delete forged[field];
          Object.setPrototypeOf(forged, { [field]: inherited });
          assert.equal(Object.hasOwn(forged, field), false);
          return forged;
        });
        const denied = review({ findings });
        assert.equal(denied.eligible, false, 'inherited ' + field + ' must be refused before routing at index ' + index);
        assert.equal(denied.clean, false, 'inherited ' + field + ' at index ' + index);
        assert.deepEqual(denied.proofRefs, []);
        assert.equal(denied.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE');
      }
    }
    for (const [reason, forged] of [
      ['inherited full analysis', Object.create(analysis)],
      ['inherited findings', Object.assign(Object.create({ findings: analysis.findings }), {
        counts: analysis.counts, verdict: 'findings',
      })],
      ['inherited counts', Object.assign(Object.create({ counts: analysis.counts }), {
        findings: analysis.findings, verdict: 'findings',
      })],
      ['inherited verdict', Object.assign(Object.create({ verdict: 'findings' }), {
        findings: analysis.findings, counts: analysis.counts,
      })],
    ]) {
      const denied = analyzeWindowsAuthoritySpecialistReview({
        repository: 'Cheekyfellastef/stephan-os', sourceHead: HEAD,
        analysis: forged, sources,
      });
      assert.equal(denied.eligible, false, reason + ' must be refused before routing');
      assert.equal(denied.clean, false, reason);
      assert.deepEqual(denied.proofRefs, [], reason);
      assert.equal(denied.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE', reason);
    }
    for (const [reason, override] of [
      // Both composite routes must reject one-element-array coercion before child review.
      ...[0, 1].flatMap((index) => ['severity', 'code', 'path'].map((field) => [
        'coerced ' + field + ' in finding ' + index,
        { findings: analysis.findings.map((entry, i) => i === index
          ? { ...entry, [field]: [entry[field]] } : entry) },
      ])),
      ...[0, 1].flatMap((index) => [
        ['lowercase severity finding ' + index, {
          findings: analysis.findings.map((entry, i) => i === index
            ? { ...entry, severity: 'p0' } : entry),
        }],
        ['whitespace-padded source path finding ' + index, {
          findings: analysis.findings.map((entry, i) => i === index
            ? { ...entry, path: ' ' + entry.path + ' ' } : entry),
        }],
      ]),
      ['zero P0', { counts: { P0: 0, P1: 0, P2: 0 } }],
      ['extra P0', { counts: { P0: 3, P1: 0, P2: 0 } }],
      ['coerced P0', { counts: { P0: '2', P1: 0, P2: 0 } }],
      ['extra P1', { counts: { P0: 2, P1: 1, P2: 0 } }],
      ['extra P2', { counts: { P0: 2, P1: 0, P2: 1 } }],
      ['missing counts', { counts: undefined }],
      ['array counts', { counts: [2, 0, 0] }],
      ['unexpected count category', { counts: { P0: 2, P1: 0, P2: 0, P3: 1 } }],
      ['contradictory clean boolean', { clean: true }],
      ['wrong-typed clean claim', { clean: 'false' }],
      ['false clean', { verdict: 'clean' }],
      ['missing verdict', { verdict: undefined }],
    ]) {
      const result = review(override);
      const rejectedAtEntry = reason.startsWith('coerced ') || ['array counts', 'wrong-typed clean claim'].includes(reason);
      assert.equal(result.eligible, !rejectedAtEntry, reason);
      assert.equal(result.clean, false, reason);
      assert.deepEqual(result.proofRefs, [], reason);
      assert.equal(result.finalVerdict, rejectedAtEntry
        ? 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE'
        : 'WINDOWS_AUTHORITY_COMPOSITE_ESCALATION_ENVELOPE_INVALID', reason);
      assert.equal(result.schemaVersion, 'stephanos.windows-authority-specialist-review.v1', reason);
      for (const property of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
        assert.equal(result[property], false, reason + ': ' + property);
      }
    }
  }
});

test('specialist entry refuses a hostile or revoked root Proxy before child dispatch', () => {
  assert.equal(analyzeWindowsAuthoritySpecialistReview(input()).eligible, true,
    'ordinary literal input must preserve its existing route');
  let traps = 0;
  const hostile = new Proxy(input(), {
    get() { traps++; throw new Error('untrusted root get'); },
    getOwnPropertyDescriptor() { traps++; throw new Error('untrusted root descriptor'); },
    ownKeys() { traps++; throw new Error('untrusted root keys'); },
    getPrototypeOf() { traps++; throw new Error('untrusted root prototype'); },
    has() { traps++; throw new Error('untrusted root has'); },
  });
  const rejected = analyzeWindowsAuthoritySpecialistReview(hostile);
  assert.equal(traps, 0, 'no root Proxy trap may execute before route rejection');
  assert.equal(rejected.eligible, false);
  assert.equal(rejected.clean, false);
  assert.deepEqual(rejected.proofRefs, []);
  assert.equal(rejected.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_ROOT_PROXY');
  for (const key of ['mergeAuthority', 'runtimeMutationAllowed',
    'providerQualificationAuthority', 'sourceMutationAllowed']) {
    assert.equal(rejected[key], false, key + ' must remain denied');
  }
  const revoked = Proxy.revocable(input(), {});
  revoked.revoke();
  const revokedResult = analyzeWindowsAuthoritySpecialistReview(revoked.proxy);
  assert.equal(revokedResult.eligible, false);
  assert.equal(revokedResult.clean, false);
  assert.deepEqual(revokedResult.proofRefs, []);
  assert.equal(revokedResult.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_ROOT_PROXY');
});

test('specialist entry refuses accessor-backed or inherited root review evidence without executing it', () => {
  for (const field of ['analysis', 'repository', 'sources', 'sourceHead', 'prNumber', 'baseSha', 'lineageEvidence']) {
    let getterCalls = 0;
    const candidate = input();
    Object.defineProperty(candidate, field, {
      enumerable: true,
      configurable: true,
      get() { getterCalls++; throw new Error('hostile root getter ' + field); },
    });
    const result = analyzeWindowsAuthoritySpecialistReview(candidate);
    assert.equal(getterCalls, 0, field + ': getter cannot execute');
    assert.equal(result.eligible, false, field);
    assert.equal(result.clean, false, field);
    assert.deepEqual(result.proofRefs, [], field);
    assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_ROOT_EVIDENCE', field);
    for (const authority of ['sourceMutationAllowed', 'mergeAuthority',
      'runtimeMutationAllowed', 'providerQualificationAuthority']) {
      assert.equal(result[authority], false, field + ': ' + authority);
    }
  }
  let inheritedCalls = 0;
  const inherited = Object.create(Object.defineProperty({}, 'analysis', {
    get() { inheritedCalls++; throw new Error('hostile inherited analysis'); },
  }));
  // Define own wire fields without triggering the inherited accessor's missing setter.
  Object.defineProperties(inherited, Object.getOwnPropertyDescriptors(input()));
  delete inherited.analysis;
  const rejected = analyzeWindowsAuthoritySpecialistReview(inherited);
  assert.equal(inheritedCalls, 0, 'inherited analysis must never be read');
  assert.equal(rejected.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_ROOT_EVIDENCE');
  assert.deepEqual(rejected.proofRefs, []);
  let symbolCalls = 0;
  const symbolInput = input();
  Object.defineProperty(symbolInput, Symbol('untrusted'), {
    get() { symbolCalls++; throw new Error('hostile symbol getter'); },
  });
  const rejectedSymbol = analyzeWindowsAuthoritySpecialistReview(symbolInput);
  assert.equal(symbolCalls, 0, 'symbol accessor must never execute');
  assert.equal(rejectedSymbol.eligible, true, 'unread unrelated symbol accessor must preserve normal route');
  assert.equal(symbolCalls, 0, 'irrelevant symbol getter must not execute');
});


test('specialist entry denies nested Proxy review evidence before any sibling can evaluate traps', () => {
  const verdict = 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE';
  assert.notEqual(analyzeWindowsAuthoritySpecialistReview(input()).finalVerdict, verdict,
    'normal literal review payload remains routed');
  const cases = [
    ['analysis', (claim, hostile) => { claim.analysis = hostile(claim.analysis); }],
    ['analysis.findings', (claim, hostile) => { claim.analysis.findings = hostile(claim.analysis.findings); }],
    ['analysis.finding', (claim, hostile) => { claim.analysis.findings[0] = hostile(claim.analysis.findings[0]); }],
    ['analysis.counts', (claim, hostile) => { claim.analysis.counts = hostile(claim.analysis.counts); }],
    ['sources', (claim, hostile) => { claim.sources = hostile(claim.sources); }],
    ['source entry', (claim, hostile) => { claim.sources = [hostile({ path: 'untrusted.ps1' })]; }],
    ['lineage', (claim, hostile) => { claim.lineageEvidence = hostile(claim.lineageEvidence); }],
    ['lineage parents', (claim, hostile) => { claim.lineageEvidence.parents = hostile(claim.lineageEvidence.parents); }],
    ['lineage comparison', (claim, hostile) => { claim.lineageEvidence.comparison = hostile(claim.lineageEvidence.comparison); }],
    ['analysis prototype', (claim, hostile) => { Object.setPrototypeOf(claim.analysis, hostile({})); }],
  ];
  for (const [label, mutate] of cases) {
    let traps = 0;
    const hostile = (value) => new Proxy(value, {
      get() { traps++; throw new Error('nested Proxy get ' + label); },
      ownKeys() { traps++; throw new Error('nested Proxy ownKeys ' + label); },
      getPrototypeOf() { traps++; throw new Error('nested Proxy prototype ' + label); },
    });
    const claim = input();
    mutate(claim, hostile);
    const result = analyzeWindowsAuthoritySpecialistReview(claim);
    assert.equal(traps, 0, label + ': no untrusted trap may execute');
    assert.equal(result.finalVerdict, verdict, label);
    assert.equal(result.eligible, false, label);
    assert.equal(result.clean, false, label);
    assert.deepEqual(result.proofRefs, [], label);
    for (const authority of ['sourceMutationAllowed', 'mergeAuthority',
      'runtimeMutationAllowed', 'providerQualificationAuthority']) {
      assert.equal(result[authority], false, label + ': ' + authority);
    }
  }
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  const claim = input();
  claim.analysis.findings = revoked.proxy;
  const denied = analyzeWindowsAuthoritySpecialistReview(claim);
  assert.equal(denied.finalVerdict, verdict);
  assert.deepEqual(denied.proofRefs, []);
});

test('specialist preflight rejects source or array-index accessors before child iteration', () => {
  const verdict = 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE';
  const cases = [
    ['sources array index 0', (claim, getter) => {
      Object.defineProperty(claim.sources, '0', { enumerable: true, configurable: true, get: getter });
    }],
    ['sources array index 1', (claim, getter) => {
      claim.sources = [{ path: 'ordinary.ps1' }];
      Object.defineProperty(claim.sources, '1', { enumerable: true, configurable: true, get: getter });
    }],
    ['source object path', (claim, getter) => {
      claim.sources = [{ path: 'untrusted.ps1' }];
      Object.defineProperty(claim.sources[0], 'path', { enumerable: true, configurable: true, get: getter });
    }],
    ['source object content', (claim, getter) => {
      claim.sources = [{ path: 'ordinary.ps1' }];
      Object.defineProperty(claim.sources[0], 'content', { enumerable: true, configurable: true, get: getter });
    }],
    ['analysis findings index', (claim, getter) => {
      Object.defineProperty(claim.analysis.findings, '0', { enumerable: true, configurable: true, get: getter });
    }],
  ];
  for (const [label, alter] of cases) {
    let getterCalls = 0;
    const claim = input();
    alter(claim, () => { getterCalls++; throw new Error('untrusted nested evidence ' + label); });
    const denied = analyzeWindowsAuthoritySpecialistReview(claim);
    assert.equal(getterCalls, 0, label + ': nested getter must not execute');
    assert.equal(denied.finalVerdict, verdict, label);
    assert.equal(denied.eligible, false, label);
    assert.equal(denied.clean, false, label);
    assert.deepEqual(denied.proofRefs, [], label);
    for (const authority of ['sourceMutationAllowed', 'mergeAuthority',
      'runtimeMutationAllowed', 'providerQualificationAuthority']) {
      assert.equal(denied[authority], false, label + ': ' + authority);
    }
  }
  assert.notEqual(analyzeWindowsAuthoritySpecialistReview(input()).finalVerdict, verdict,
    'ordinary literal evidence must continue through its unchanged specialist route');
});

test('specialist preflight rejects executable analysis P0 identity getters before child dispatch', () => {
  const verdict = 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE';
  for (const field of ['findings', 'counts', 'verdict', 'clean']) {
    let getterCalls = 0;
    const claim = input();
    Object.defineProperty(claim.analysis, field, {
      enumerable: true,
      configurable: true,
      get() { getterCalls++; throw new Error('executable analysis ' + field); },
    });
    const result = analyzeWindowsAuthoritySpecialistReview(claim);
    assert.equal(getterCalls, 0, field + ': child must not evaluate analysis accessor');
    assert.equal(result.eligible, false, field);
    assert.equal(result.clean, false, field);
    assert.deepEqual(result.proofRefs, [], field);
    assert.equal(result.finalVerdict, verdict, field);
    for (const authority of ['sourceMutationAllowed', 'mergeAuthority',
      'runtimeMutationAllowed', 'providerQualificationAuthority']) {
      assert.equal(result[authority], false, field + ': ' + authority);
    }
  }
  let extensionCalls = 0;
  const extension = input();
  Object.defineProperty(extension.analysis, 'unusedExtensionField', {
    enumerable: true,
    get() { extensionCalls++; throw new Error('unread extension getter'); },
  });
  const outcome = analyzeWindowsAuthoritySpecialistReview(extension);
  assert.equal(extensionCalls, 0, 'unread extension getter remains inert');
  assert.notEqual(outcome.finalVerdict, verdict, 'benign extension does not force an unrelated rejection');
});

for (const fixture of ['rdr2-3710', 'empty-3740']) test('router admits only registered governor source without runtime authority: ' + fixture, async () => {
  const path = 'scripts/windows/run-vr-resource-governor.ps1';
  const content = await readFile(new URL('./fixtures/windows-authority-vr-resource-governor-review-v1/' + fixture + '.ps1', import.meta.url), 'utf8');
  const repository = 'Cheekyfellastef/stephan-os';
  const claim = {
    repository,
    sourceHead: HEAD,
    analysis: {
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path }],
      counts: { P0: 1, P1: 0, P2: 0 },
      verdict: 'findings',
    },
    sources: [{
      schemaVersion: 'stephanos.windows-authority-source.v1', repository, path,
      ref: HEAD, exists: true, size: Buffer.byteLength(content), blobSha: gitBlobSha(content), content,
    }],
  };
  const accepted = analyzeWindowsAuthoritySpecialistReview(claim);
  assert.equal(accepted.eligible, true);
  assert.equal(accepted.clean, true, JSON.stringify(accepted.findings));
  assert.deepEqual(accepted.reviewedPaths, [path]);
  for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
    assert.equal(accepted[key], false);
  }
  const changed = content.replace("$fresh.SessionId -ne $game.SessionId", "$fresh.SessionId -eq $game.SessionId");
  const rejected = analyzeWindowsAuthoritySpecialistReview({ ...claim, sources: [{
    ...claim.sources[0], content: changed, size: Buffer.byteLength(changed), blobSha: gitBlobSha(changed),
  }] });
  assert.equal(rejected.clean, false);
  assert.deepEqual(rejected.proofRefs, []);
  assert.ok(rejected.findings.some(item => item.code === 'vr-governor-source-contract-unregistered'));
});

test('router admits the separately registered 0.40.21 governor source without granting runtime authority', async () => {
  const path = 'scripts/windows/run-vr-resource-governor.ps1';
  const content = await readFile(new URL('./fixtures/windows-authority-vr-resource-governor-review-v1/native-custody-04021.ps1', import.meta.url), 'utf8');
  const repository = 'Cheekyfellastef/stephan-os';
  const claim = {
    repository,
    sourceHead: HEAD,
    analysis: {
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path }],
      counts: { P0: 1, P1: 0, P2: 0 },
      verdict: 'findings',
    },
    sources: [{
      schemaVersion: 'stephanos.windows-authority-source.v1', repository, path,
      ref: HEAD, exists: true, size: Buffer.byteLength(content), blobSha: gitBlobSha(content), content,
    }],
  };
  const accepted = analyzeWindowsAuthoritySpecialistReview(claim);
  assert.equal(accepted.eligible, true);
  assert.equal(accepted.clean, true, JSON.stringify(accepted.findings));
  assert.deepEqual(accepted.reviewedPaths, [path]);
  for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
    assert.equal(accepted[key], false);
  }
  const changed = content + '\nStart-Process calc.exe\n';
  const rejected = analyzeWindowsAuthoritySpecialistReview({ ...claim, sources: [{
    ...claim.sources[0], content: changed, size: Buffer.byteLength(changed), blobSha: gitBlobSha(changed),
  }] });
  assert.equal(rejected.clean, false);
  assert.deepEqual(rejected.proofRefs, []);
  assert.ok(rejected.findings.some(item => item.code === 'vr-governor-source-contract-unregistered'));
});

const reviewer3673SourceFixture = {
  repository: 'Cheekyfellastef/stephan-os', prNumber: 3673,
  branch: 'patch-escrow/issue-1574-cbf4f4fcc0c3',
  sourceHead: '1'.repeat(40), baseSha: '2'.repeat(40),
};
const reviewer3673Scope = [
  'scripts/sovereign-installed-reviewer-native-v1.test.mjs',
  'scripts/sovereign-installed-reviewer-v1.mjs',
  'scripts/sovereign-installed-reviewer-v1.test.mjs',
  'scripts/windows/SovereignReviewerProfileV1.cs',
  'scripts/windows/install-sovereign-reviewer-profile-v1.ps1',
];
function plannedReviewer3673SourceFixture() {
  const { repository, sourceHead, baseSha } = reviewer3673SourceFixture;
  return { ...reviewer3673SourceFixture,
    sources: [],
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository, sourceHead, sourceCommitSha: sourceHead, baseSha,
      liveMainBeforeSha: baseSha, liveMainAfterSha: baseSha,
      parents: ['d7cdb7bdbc3f75c7877026ede865867b96c54edd', baseSha],
      comparison: { status: 'ahead', aheadBy: 2, behindBy: 0, baseCommitSha: baseSha, mergeBaseCommitSha: baseSha },
    },
    analysis: {
      schemaVersion: 'stephanos.independent-security-analysis.v1', verdict: 'findings',
      finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS', counts: {P0: 2, P1: 0, P2: 0},
      findings: reviewer3673Scope.slice(-2).map(path => ({severity: 'P0', code: 'unsupported-high-risk-surface', path})),
      proofRefs: reviewer3673Scope.map(path => 'proofs/changed-file/' + path),
    },
  };
}
test('Reviewer #3673 planner requests the complete exact source estate, never a clean result at planning', () => {
  const result = analyzeWindowsAuthoritySpecialistReview(plannedReviewer3673SourceFixture());
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, [...reviewer3673Scope, 'scripts/windows/SovereignReviewerHostV1.cs']);
  for (const field of ['mergeAuthority','runtimeMutationAllowed','accountCreationAuthority','signingAuthority','installerExecutionAuthority']) {
    assert.equal(result[field], false);
  }
});
test('Reviewer #3673 planner rejects foreign inventory, extra findings, stale main, and replaced parent', () => {
  for (const mutate of [
    row => row.analysis.proofRefs.push('proofs/changed-file/scripts/foreign.mjs'),
    row => row.analysis.proofRefs[1]=row.analysis.proofRefs[0],
    row => row.analysis.counts.P1=1,
    row => row.analysis.findings[1]=row.analysis.findings[0],
    row => row.lineageEvidence.liveMainAfterSha='3'.repeat(40),
    row => row.lineageEvidence.parents.reverse(),
  ]) {
    const row = plannedReviewer3673SourceFixture();
    mutate(row);
    const result = analyzeWindowsAuthoritySpecialistReview(row);
    assert.equal(result.eligible, false);
    assert.equal(result.clean, false);
    assert.deepEqual(result.reviewedPaths, []);
  }
});

test('Button Five Steam successor plans only the three independently retained source files', () => {
  const repository = 'Cheekyfellastef/stephan-os';
  const branch = 'fix/starfield2vr-basic-steam-button-five';
  const sourceHead = 'a'.repeat(40);
  const baseSha = 'b'.repeat(40);
  const retained = '070b92315321b37e35c408b37a98b975cb896152';
  const launcher = 'scripts/windows/launch-starfield-vr.ps1';
  const paths = [launcher, 'scripts/windows/launch-starfield-vr-with-splash.ps1', 'scripts/starfield-vr-launcher-source.test.mjs'];
  const example = {
    repository, branch, prNumber: 3681, sourceHead, baseSha, sources: [],
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository, sourceHead, sourceCommitSha: sourceHead, baseSha,
      liveMainBeforeSha: baseSha, liveMainAfterSha: baseSha, parents: [retained, baseSha],
      comparison: {status: 'ahead', aheadBy: 1, behindBy: 0, baseCommitSha: baseSha, mergeBaseCommitSha: baseSha},
    },
    analysis: {
      schemaVersion: 'stephanos.independent-security-analysis.v1',
      verdict: 'findings', finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS', counts: {P0: 2, P1: 0, P2: 0},
      findings: [paths[1], launcher].map(path => ({severity: 'P0', path, code: 'unsupported-high-risk-surface'})),
      proofRefs: paths.map(p => 'proofs/changed-file/' + p),
    },
  };
  const planned = analyzeWindowsAuthoritySpecialistReview(example);
  assert.equal(planned.eligible, true);
  assert.equal(planned.clean, false);
  assert.deepEqual(new Set(planned.reviewedPaths), new Set(paths));
  for (const k of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
    'providerQualificationAuthority', 'installerExecutionAuthority', 'signingAuthority', 'gameLaunchAuthority']) {
    assert.equal(planned[k], false);
  }
  for (const revise of [
    x => { x.sourceHead = retained; },
    x => { x.lineageEvidence.parents.reverse(); },
    x => { x.lineageEvidence.liveMainAfterSha = 'c'.repeat(40); },
    x => { x.analysis.proofRefs.pop(); },
    x => { x.analysis.findings[0].code = 'starfield-launcher-process-estate-not-closed'; },
    x => { x.lineageEvidence.parents[0] = '7b0a8aa37b1ed2510edb31e6535feb90d4cb3bd4'; },
  ]) {
    const bad = structuredClone(example);
    revise(bad);
    const rejected = analyzeWindowsAuthoritySpecialistReview(bad);
    assert.notEqual(rejected.clean, true);
    assert.notEqual(rejected.finalVerdict, 'WINDOWS_AUTHORITY_STARFIELD_STEAM_3681_REVIEW_HELD');
  }
});


test('Xbox Button Five specialist plans exact successor and refuses old/foreign or incomplete input', () => {
  const repository='Cheekyfellastef/stephan-os';
  const sourceHead='a'.repeat(40), baseSha='b'.repeat(40);
  const retained='8771b2f5fb44fa8913924593d7c2e80e0bb37cd6';
  const paths=['scripts/windows/launch-starfield-vr.ps1','scripts/windows/launch-starfield-vr-with-splash.ps1','scripts/windows/test-starfield-vr-xbox-steam-profile.ps1'];
  const example={
    repository,branch:'patch-escrow/issue-1769-b6e217ebb74d',prNumber:3693,sourceHead,baseSha,sources:[],
    lineageEvidence:{schemaVersion:'stephanos.windows-authority-reconciliation-lineage.v1',repository,sourceHead,sourceCommitSha:sourceHead,baseSha,
      liveMainBeforeSha:baseSha,liveMainAfterSha:baseSha,parents:[retained,baseSha],
      comparison:{status:'ahead',aheadBy:1,behindBy:0,baseCommitSha:baseSha,mergeBaseCommitSha:baseSha}},
    analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',
      counts:{P0:3,P1:0,P2:0},findings:paths.map(path=>({severity:'P0',path,code:'unsupported-high-risk-surface'})),
      proofRefs:paths.map(p=>'proofs/changed-file/'+p)}
  };
  const planned=analyzeWindowsAuthoritySpecialistReview(example);
  assert.equal(planned.eligible,true);
  assert.equal(planned.clean,false);
  assert.deepEqual(new Set(planned.reviewedPaths),new Set(paths));
  assert.deepEqual(planned.findings.map(f=>f.code),['starfield-steam-3693-complete-exact-source-required']);
  for (const k of ['sourceMutationAllowed','mergeAuthority','runtimeMutationAllowed','providerQualificationAuthority','installerExecutionAuthority','signingAuthority','gameLaunchAuthority']) assert.equal(planned[k],false);
  for (const mutate of [
    x=>{x.prNumber=3694;},x=>{x.branch='foreign';},
    x=>{x.sourceHead=retained; x.lineageEvidence.sourceHead=retained; x.lineageEvidence.sourceCommitSha=retained;},
    x=>{x.lineageEvidence.parents=[x.baseSha];},x=>{x.lineageEvidence.parents.reverse();},
    x=>{x.lineageEvidence.parents[0]='5db92e9d22b943293839d72083889af04861ab5f';},
    x=>{x.lineageEvidence.liveMainAfterSha='c'.repeat(40);},x=>{x.analysis.proofRefs.pop();},
    x=>{x.analysis.findings[2].path=paths[0];},x=>{x.analysis.findings[0].code='real-semantic-finding';},
    x=>{x.analysis.counts.P1=1;},
  ]) {
    const bad=structuredClone(example);mutate(bad);
    const rejected=analyzeWindowsAuthoritySpecialistReview(bad);
    assert.notEqual(rejected.eligible,true);
    assert.notEqual(rejected.clean,true);
  }
});

const commanderPaths = Object.keys(WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1);
function commanderHandoffCandidateForTest() {
  const sourceHead = '7d86be89ecfeb5a7e0d88c28310f0bf614314c9f';
  const baseSha = '6460658ac7e49d9f3372799dac3f0c29771a8713';
  const repository = 'Cheekyfellastef/stephan-os';
  return {
    repository, prNumber: 3687, branch: 'fix/1574-commander-idle-handoff', sourceHead, baseSha, sources: [],
    analysis: {
      counts: { P0: 1, P1: 0, P2: 0 }, verdict: 'findings',
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface',
        path: 'scripts/windows/run-sovereign-commander-hidden.ps1' }],
      proofRefs: commanderPaths.map(path => 'proofs/changed-file/' + path),
    },
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository, sourceHead, sourceCommitSha: sourceHead, baseSha,
      liveMainBeforeSha: baseSha, liveMainAfterSha: baseSha,
      parents: ['d81e078e55ce0e0a538fc1ee46b6c53870d1299c'],
      comparison: { status: 'ahead', aheadBy: 5, behindBy: 0, baseCommitSha: baseSha, mergeBaseCommitSha: baseSha },
    },
  };
}

test('#3687 source acquisition asks for the complete exact changed estate without approval', () => {
  const input = commanderHandoffCandidateForTest();
  const assertAcquisition = candidate => {
    const result = analyzeWindowsAuthoritySpecialistReview(candidate);
    assert.equal(result.eligible, true);
    assert.equal(result.clean, false);
    assert.equal(result.findings[0].code, 'commander-handoff-source-estate-incomplete');
    assert.equal(result.reviewedPaths.length, 22);
    assert.deepEqual(result.reviewedPaths.slice(0, 13), commanderPaths);
    assert.deepEqual(result.proofRefs, []);
    for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority'])
      assert.equal(result[key], false);
  };
  assertAcquisition(input);
  const original = input.sourceHead;
  const fresh = 'bb251f2095b9ad08f749599cb6c6c1fdc13b6273', base = '2cfdc37a05654650a3707afb8233cb20f90605cd';
  input.sourceHead = fresh;
  input.baseSha = base;
  Object.assign(input.lineageEvidence, {
    sourceHead: fresh, sourceCommitSha: fresh, baseSha: base,
    liveMainBeforeSha: base, liveMainAfterSha: base, parents: [original, base],
  });
  Object.assign(input.lineageEvidence.comparison, { baseCommitSha: base, mergeBaseCommitSha: base });
  assertAcquisition(input);
  const staleAnchorBypass = structuredClone(input);
  const newerBase = 'b'.repeat(40);
  staleAnchorBypass.sourceHead = 'a'.repeat(40);
  staleAnchorBypass.baseSha = newerBase;
  Object.assign(staleAnchorBypass.lineageEvidence, {sourceHead: staleAnchorBypass.sourceHead,
    sourceCommitSha: staleAnchorBypass.sourceHead, baseSha: newerBase, liveMainBeforeSha: newerBase,
    liveMainAfterSha: newerBase, parents: [original, newerBase]});
  Object.assign(staleAnchorBypass.lineageEvidence.comparison, {baseCommitSha: newerBase, mergeBaseCommitSha: newerBase});
  assert.equal(analyzeWindowsAuthoritySpecialistReview(staleAnchorBypass).eligible, false);
  input.lineageEvidence.parents.reverse();
  assert.equal(analyzeWindowsAuthoritySpecialistReview(input).eligible, false);
});

test('#3687 one exact preservation successor has only source acquisition authority', () => {
  const input = commanderHandoffCandidateForTest();
  const anchor = 'bb251f2095b9ad08f749599cb6c6c1fdc13b6273';
  const head = 'c'.repeat(40), base = 'd'.repeat(40);
  input.sourceHead = head;
  input.baseSha = base;
  Object.assign(input.lineageEvidence, {
    sourceHead: head, sourceCommitSha: head, baseSha: base,
    liveMainBeforeSha: base, liveMainAfterSha: base, parents: [anchor, base],
  });
  Object.assign(input.lineageEvidence.comparison, {
    baseCommitSha: base, mergeBaseCommitSha: base,
  });
  const result = analyzeWindowsAuthoritySpecialistReview(input);
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.findings[0].code, 'commander-handoff-source-estate-incomplete');
  assert.equal(result.reviewedPaths.length, 22);
  for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority'])
    assert.equal(result[key], false);
  for (const mutate of [
    x => x.lineageEvidence.parents.reverse(),
    x => { x.lineageEvidence.parents[0] = 'e'.repeat(40); },
    x => { x.lineageEvidence.parents[0] = x.sourceHead; },
    x => { x.lineageEvidence.sourceCommitSha = 'e'.repeat(40); },
    x => { x.lineageEvidence.liveMainAfterSha = 'e'.repeat(40); },
    x => { x.lineageEvidence.comparison.mergeBaseCommitSha = 'e'.repeat(40); },
    x => { x.lineageEvidence.sourceTree = 'e'.repeat(40); },
    x => { x.analysis.proofRefs[0] = 'proofs/changed-file/unknown.ps1'; },
    x => { x.analysis.findings[0].code = 'real-code-finding'; },
    x => { x.sourceHead = anchor; x.lineageEvidence.sourceHead = anchor; x.lineageEvidence.sourceCommitSha = anchor; },
    x => { x.baseSha = '2cfdc37a05654650a3707afb8233cb20f90605cd'; Object.assign(x.lineageEvidence, { baseSha: x.baseSha, liveMainBeforeSha: x.baseSha, liveMainAfterSha: x.baseSha, parents: [anchor, x.baseSha] }); Object.assign(x.lineageEvidence.comparison, { baseCommitSha: x.baseSha, mergeBaseCommitSha: x.baseSha }); },
  ]) {
    const bad = structuredClone(input); mutate(bad);
    const rejected = analyzeWindowsAuthoritySpecialistReview(bad);
    assert.equal(rejected.eligible, false);
    assert.equal(rejected.clean, false);
    for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority'])
      assert.equal(rejected[key], false);
  }
  input.sources = result.reviewedPaths.map(path => ({
    schemaVersion: 'stephanos.windows-authority-source.v1', repository: input.repository,
    path, ref: input.sourceHead, exists: true, size: 1, content: 'x',
    blobSha: WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1[path],
  }));
  const wrongBlobs = analyzeWindowsAuthoritySpecialistReview(input);
  assert.equal(wrongBlobs.clean, false);
  assert.equal(wrongBlobs.findings[0].code, 'commander-handoff-exact-source-unproven');
});

test('#3687 rejects mismatched review data without consuming or cleaning other findings', () => {
  for (const mutate of [
    input => input.analysis.counts.P1++,
    input => input.analysis.findings[0].code = 'real-code-finding',
    input => input.analysis.proofRefs.pop(),
    input => input.analysis.proofRefs[0] = input.analysis.proofRefs[1],
    input => input.analysis.proofRefs[0] = 'proofs/changed-file/third-party.ps1',
    input => input.lineageEvidence.liveMainAfterSha = 'a'.repeat(40),
    input => input.lineageEvidence.comparison.behindBy = 1,
    input => input.branch = 'fix/other',
    input => input.prNumber = 3711,
  ]) {
    const input = commanderHandoffCandidateForTest();
    mutate(input);
    const result = analyzeWindowsAuthoritySpecialistReview(input);
    assert.equal(result.clean, false);
    assert.equal(result.eligible, false);
    assert.deepEqual(result.proofRefs, []);
  }
  const input = commanderHandoffCandidateForTest();
  input.sources = analyzeWindowsAuthoritySpecialistReview(input).reviewedPaths.map(path => ({
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository: input.repository, path, ref: input.sourceHead, exists: true,
    size: 1, content: 'x', blobSha: WINDOWS_AUTHORITY_COMMANDER_HANDOFF_BLOBS_V1[path],
  }));
  const result = analyzeWindowsAuthoritySpecialistReview(input);
  assert.equal(result.clean, false);
  assert.equal(result.findings[0].code, 'commander-handoff-exact-source-unproven');
  assert.deepEqual(result.proofRefs, []);
});

test('#3687 semantic defenses detect independently changed authority stages', () => {
  const runner = [
    'function Request-CommanderIdleHandoff',
    '$Candidate.ExecutablePath -ne $canonicalNode', '$target -cne (Get-CommanderCheckoutHead)',
    '$listeners[0].OwningProcess -ne $owner.Id', 'http://127.0.0.1:$port/watchdog/retire-idle',
    '-MaximumRedirection 0', '$owner.WaitForExit(10000)', '$owner.ExitCode -ne 0',
    '$remaining.Count -eq 0 -and $bound.Count -eq 0', 'function Test-CommanderSuccessor',
    '$handoffCompleted = $false', '$healthBefore.timeoutCustodyHeld -eq $true',
    '$healthBefore.maintenanceInFlight -eq $true', '$before.Count -eq 0 -or $retired',
    '(Get-CommanderCheckoutHead) -cne $retirement.target', 'Start-Process -FilePath $canonicalNode',
    'Test-CommanderSuccessor -Retirement $retirement', 'RETIRED_WITHOUT_SUCCESSOR_PROOF', '$transition.Dispose()',
  ].join('\n');
  const http = [
    '    freezeIdleOwner: () =>', 'nativeCyclePromise', 'state.maintenanceInFlight', 'state.timeoutCustodyHeld',
    'custodyStore?.status()?.held !== false', 'stopped = true', '    stop: () =>',
    'const readBoundedHandoffSource =', 'if (handoffSourceInFlight)', 'Math.min(8000, expires - Date.now())',
    'handoffSourceInFlight = true', '.finally(() => { handoffSourceInFlight = false; })',
    "res.once('close', onClose)", 'setTimeout(onClose, budget)', '  let handlers =',
    "url.pathname === '/watchdog/retire-idle'", "req.socket.remoteAddress !== '127.0.0.1'", 'safeTokenEqual(mac,',
    'await readBoundedHandoffSource(res, expires)', 'observedTarget !== target', '!idleForThisResponse()',
    '!continuousRepairGuardian.freezeIdleOwner()', 'retiring = true', 'server.close()', 'frozen: true',
    'if (await caravanHandler', 'function readHandoffSourceOffThread()', 'new Worker(new URL(import.meta.url)',
    'execArgv: []', "worker.once('exit', code => resolve(!failed && code === 0 && messages === 1",
    'export async function runSovereignCommanderHttpServer',
    "if (!isMainThread && workerData === 'stephanos-commander-handoff-source-v1')",
    'parentPort.postMessage(readMaintenanceRecoverySourceV1())', 'else if (isMainThread &&',
  ].join('\n');
  const refresh = [
    '    refreshSovereignCommander({', 'run-sovereign-commander-hidden.ps1',
    "'-RequireCapabilityVersion', requiredCapabilityVersion", "handoffDisposition === 'VERIFIED_THIS_INVOCATION'",
    "handoffDisposition === 'NO_HANDOFF_PROOF'", 'result.exitedNormally && [0, 3, 4, 5].includes(result.status)',
    'residentBound && (verifiedHandoff || ordinary)', 'exactHeadProofOk = receiptValid && checkoutMatches',
    'handoffCompleted: exactHeadProofOk && verifiedHandoff', '    refreshFollowing',
  ].join('\n');
  const paths = ['scripts/windows/run-sovereign-commander-hidden.ps1', 'scripts/sovereign-commander-http.mjs',
    'scripts/battle-bridge-post-sync-refresh.mjs'];
  const sample = Object.fromEntries(paths.map((path,index) => [path,[runner,http,refresh][index]]));
  assert.deepEqual(inspectCommanderHandoffContractsForTest(sample), []);
  for (const [index, before, after, finding] of [
    [0, 'Start-Process -FilePath $canonicalNode', 'Stop-Process -Name node\nStart-Process -FilePath $canonicalNode', 'runner'],
    [0, '$owner.ExitCode -ne 0', '$owner.ExitCode -ne 99', 'runner'],
    [1, 'safeTokenEqual(mac,', '// safeTokenEqual(mac,', 'http'],
    [1, 'Math.min(8000, expires - Date.now())', 'expires', 'http'],
    [1, 'custodyStore?.status()?.held !== false', 'false', 'http'],
    [1, 'observedTarget !== target', 'false', 'http'],
    [2, 'handoffCompleted: exactHeadProofOk && verifiedHandoff', 'handoffCompleted: true', 'refresh'],
  ]) {
    const path = paths[index];
    assert.ok(inspectCommanderHandoffContractsForTest({ ...sample,
      [path]: sample[path].replace(before, after) }).includes('commander-handoff-' + finding + '-contract-unproven'));
  }
});
