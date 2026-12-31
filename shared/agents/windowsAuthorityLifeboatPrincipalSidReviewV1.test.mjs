import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1,
  analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1,
} from './windowsAuthorityLifeboatPrincipalSidReviewV1.mjs';

const REPOSITORY = 'Cheekyfellastef/stephan-os';
const HEAD = 'a'.repeat(40);

function gitBlobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`, 'utf8').update(bytes).digest('hex');
}

function analysis() {
  return {
    findings: [{
      severity: 'P0',
      code: 'unsupported-high-risk-surface',
      path: 'scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1',
    }],
    counts: { P0: 1, P1: 0, P2: 0 },
  };
}

async function currentSources() {
  const rows = [];
  for (const path of WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1) {
    const content = await readFile(new URL(`../../${path}`, import.meta.url), 'utf8');
    rows.push({
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: REPOSITORY,
      path,
      ref: HEAD,
      exists: true,
      size: Buffer.byteLength(content, 'utf8'),
      blobSha: gitBlobSha(content),
      content,
    });
  }
  return rows;
}

// Historical test vectors, not current-head evidence or review authority.
const HISTORICAL_SOURCE_COMMIT = '87f72268ae4f9a7d0c71f1041b8064e6fa668231';
const HISTORICAL_BLOBS = Object.freeze({
  'scripts/battle-bridge-recovery-lifeboat-hidden-window.test.mjs': '55b288c47d195f886fbb6414a6e45a81a23eae0a',
  'scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1': '6cc2e3bbdff606e71e7f25ed596f789b22d6ee07',
});

async function historicalSources() {
  const fixture = JSON.parse(await readFile(new URL('../../tests/fixtures/windows-authority-lifeboat-principal-sid/historical-87f.json', import.meta.url), 'utf8'));
  assert.equal(fixture.schemaVersion, 'stephanos.historical-windows-specialist-test-fixture.v1');
  assert.equal(fixture.sourceCommit, HISTORICAL_SOURCE_COMMIT);
  assert.deepEqual(fixture.sources.map(row => row.path), WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1);
  return fixture.sources.map(row => {
    assert.equal(typeof row.content, 'string');
    assert.equal(row.blobSha, HISTORICAL_BLOBS[row.path]);
    assert.equal(gitBlobSha(row.content), HISTORICAL_BLOBS[row.path]);
    return {
      schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: REPOSITORY,
      path: row.path,
      ref: HEAD,
      exists: true,
      size: Buffer.byteLength(row.content, 'utf8'),
      blobSha: gitBlobSha(row.content),
      content: row.content,
    };
  });
}

test('Lifeboat principal SID specialist requests exactly the installer and static regression proof', () => {
  const result = analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1({
    repository: REPOSITORY,
    sourceHead: HEAD,
    analysis: analysis(),
    sources: [],
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_LIFEBOAT_PRINCIPAL_SID_PATHS_V1);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_SOURCE_REQUIRED');
});

test('exact SID-based principal repair is clean and grants no mutation or merge authority', async () => {
  const result = analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1({
    repository: REPOSITORY,
    sourceHead: HEAD,
    analysis: analysis(),
    sources: await historicalSources(),
  });
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_PASS');
  assert.equal(result.sourceMutationAllowed, false);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAllowed, false);
  assert.equal(result.providerQualificationAuthority, false);
});

test('raw principal name equality and widened source estates fail closed', async () => {
  const sources = await historicalSources();
  const installerIndex = sources.findIndex((entry) => entry.path.endsWith('install-battle-bridge-recovery-lifeboat-v1.ps1'));
  const weakenedContent = sources[installerIndex].content
    .replace('if ($taskPrincipalSid -ne $CurrentUserSid)', 'if ([string]$task.Principal.UserId -ne $CurrentUser)');
  sources[installerIndex] = {
    ...sources[installerIndex],
    content: weakenedContent,
    size: Buffer.byteLength(weakenedContent, 'utf8'),
    blobSha: gitBlobSha(weakenedContent),
  };
  const weakened = analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1({
    repository: REPOSITORY,
    sourceHead: HEAD,
    analysis: analysis(),
    sources,
  });
  assert.equal(weakened.clean, false);
  assert.ok(weakened.findings.length > 0);

  const widened = analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1({
    repository: REPOSITORY,
    sourceHead: HEAD,
    analysis: analysis(),
    sources: [...await historicalSources(), { path: 'extra' }],
  });
  assert.equal(widened.clean, false);
  assert.ok(widened.findings.some((item) => item.code === 'windows-authority-source-estate-widened'));
});

test('unrelated Windows escalation cannot enter the SID principal repair profile', () => {
  const result = analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1({
    repository: REPOSITORY,
    sourceHead: HEAD,
    analysis: {
      findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path: 'scripts/windows/other.ps1' }],
    },
    sources: [],
  });
  assert.equal(result.eligible, false);
});

test('current source is not silently requalified by the historical SID fixture', async () => {
  const current = await currentSources();
  const changed = current.filter(row => row.blobSha !== HISTORICAL_BLOBS[row.path]);
  const result = analyzeWindowsAuthorityLifeboatPrincipalSidReviewV1({
    repository: REPOSITORY,
    sourceHead: HEAD,
    analysis: analysis(),
    sources: current,
  });
  if (changed.length === 0) {
    // A checkout of the original source may still match the historical contract;
    // the pure test decision carries no production or merge authority.
    assert.equal(result.clean, true);
  } else {
    assert.equal(result.clean, false);
    for (const row of changed) {
      assert.ok(result.findings.some(item =>
        item.code === 'windows-authority-source-evidence-invalid' && item.path === row.path));
    }
  }
  assert.equal(result.sourceMutationAllowed, false);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAllowed, false);
  assert.equal(result.providerQualificationAuthority, false);
});
