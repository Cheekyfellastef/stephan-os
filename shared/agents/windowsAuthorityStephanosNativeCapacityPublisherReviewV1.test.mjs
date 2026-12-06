import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  WINDOWS_AUTHORITY_STEPHANOS_NATIVE_CAPACITY_PUBLISHER_PATHS_V1,
  analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1,
} from './windowsAuthorityStephanosNativeCapacityPublisherReviewV1.mjs';

const REPOSITORY = 'Cheekyfellastef/stephan-os';
const SOURCE_HEAD = 'a'.repeat(40);
const PATH = WINDOWS_AUTHORITY_STEPHANOS_NATIVE_CAPACITY_PUBLISHER_PATHS_V1[0];
const FIXTURE_URL = new URL('./fixtures/stephanosNativeCapacityPublisherInstallerV1.fixture.txt', import.meta.url);
const FIXTURE = readFileSync(FIXTURE_URL, 'utf8').replace(/\r\n/g, '\n');
const EXPECTED_BLOB = '65253e069c91414bfe24cec8fc0db6ad14d9371c';
const REPAIRED_BLOB = '8d3c7a8c528a62011967b986e3d87b8675810b5a';
const REPAIRED_FIXTURE = readFileSync(new URL('./fixtures/stephanosNativeCapacityPublisherBootstrapRepairV1.fixture.txt', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function gitBlobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`, 'utf8').update(bytes).digest('hex');
}

function analysis(path = PATH) {
  return {
    counts: { P0: 1, P1: 0, P2: 0 },
    findings: [{
      severity: 'P0',
      code: 'unsupported-high-risk-surface',
      summary: 'Separate specialist review required.',
      path,
    }],
  };
}

function source(content = FIXTURE, overrides = {}) {
  const bytes = Buffer.byteLength(content, 'utf8');
  return {
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository: REPOSITORY,
    path: PATH,
    ref: SOURCE_HEAD,
    exists: true,
    size: bytes,
    blobSha: gitBlobSha(content),
    content,
    ...overrides,
  };
}

test('fixture is byte-identical to the exact native publisher installer blob reviewed by this specialist', () => {
  assert.equal(gitBlobSha(FIXTURE), EXPECTED_BLOB);
});

test('native publisher task starts hidden while retaining the reviewed bootstrap and task ownership', () => {
  const installer = readFileSync(new URL('../../scripts/windows/install-stephanos-native-capacity-publisher.ps1', import.meta.url), 'utf8');
  const argumentsAssignment = installer.match(/^\$arguments = '([^']+)' \+ \$encodedBootstrap$/mu);
  assert.ok(argumentsAssignment, 'Task arguments must still append the guarded encoded bootstrap.');
  assert.deepEqual(argumentsAssignment[1].trim().split(/\s+/u), [
    '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand',
  ]);

  const bootstrapPattern = /^\$bootstrap = @"\r?\n[\s\S]*?^"@\r?\n\$encodedBootstrap = [^\r\n]+/mu;
  const bootstrap = installer.match(bootstrapPattern)?.[0];
  assert.ok(bootstrap, 'The original encoded bootstrap must remain present.');
  assert.equal(bootstrap, REPAIRED_FIXTURE.match(bootstrapPattern)?.[0], 'Source denials and pinned environment must be byte-identical to the reviewed bootstrap.');

  const taskPattern = /^\$action = New-ScheduledTaskAction[\s\S]*?^if \(\$StartNow\) \{ Start-ScheduledTask -TaskName \$taskName \}/mu;
  const taskDefinition = installer.match(taskPattern)?.[0];
  assert.ok(taskDefinition, 'The original task registration and same-task start must remain present.');
  assert.equal(taskDefinition, REPAIRED_FIXTURE.match(taskPattern)?.[0], 'Task executable, logon trigger, Limited principal, IgnoreNew, retries, registration and readback must remain unchanged.');
  assert.equal(installer.match(/^\$taskName = [^\r\n]+/mu)?.[0], REPAIRED_FIXTURE.match(/^\$taskName = [^\r\n]+/mu)?.[0]);
});

test('exact pinned installer is eligible and clean with zero mutation authority', () => {
  const result = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY,
    sourceHead: SOURCE_HEAD,
    analysis: analysis(),
    sources: [source()],
  });

  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.reviewedPaths, [PATH]);
  assert.equal(result.sourceMutationAllowed, false);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAllowed, false);
  assert.equal(result.providerQualificationAuthority, false);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_STEPHANOS_NATIVE_CAPACITY_PUBLISHER_CLEAN');
});

test('independently reviewed bootstrap repair retains the exact source and denial policy', () => {
  assert.equal(gitBlobSha(REPAIRED_FIXTURE), REPAIRED_BLOB);
  const result = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY, sourceHead: SOURCE_HEAD, analysis: analysis(),
    sources: [source(REPAIRED_FIXTURE)],
  });
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.ok(result.proofRefs[0].includes('#' + REPAIRED_BLOB + ':'));
  assert.equal(result.sourceMutationAllowed, false);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAllowed, false);
  assert.equal(result.providerQualificationAuthority, false);
  const drifted = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY, sourceHead: SOURCE_HEAD, analysis: analysis(),
    sources: [source(REPAIRED_FIXTURE + '\nStart-Process cmd.exe\n')],
  });
  assert.equal(drifted.clean, false);
  assert.equal(drifted.findings[0].code, 'windows-authority-source-evidence-invalid');
});

test('any implementation-byte drift fails closed before semantic clearance', () => {
  const tampered = `${FIXTURE}\n# authority widening attempt\nStart-Process cmd.exe\n`;
  const result = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY,
    sourceHead: SOURCE_HEAD,
    analysis: analysis(),
    sources: [source(tampered)],
  });

  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.findings[0]?.code, 'windows-authority-source-evidence-invalid');
});

test('wrong source blob metadata fails closed even when content is unchanged', () => {
  const result = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY,
    sourceHead: SOURCE_HEAD,
    analysis: analysis(),
    sources: [source(FIXTURE, { blobSha: 'b'.repeat(40) })],
  });

  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.findings[0]?.code, 'windows-authority-source-evidence-invalid');
});

test('unrelated high-risk escalation cannot enter this specialist', () => {
  const result = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY,
    sourceHead: SOURCE_HEAD,
    analysis: analysis('scripts/windows/something-else.ps1'),
    sources: [source()],
  });

  assert.equal(result.eligible, false);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, []);
});

test('widened or duplicate source inventory fails closed', () => {
  const exact = source();
  const result = analyzeWindowsAuthorityStephanosNativeCapacityPublisherReviewV1({
    repository: REPOSITORY,
    sourceHead: SOURCE_HEAD,
    analysis: analysis(),
    sources: [exact, { ...exact }],
  });

  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.equal(result.findings[0]?.code, 'windows-authority-source-evidence-invalid');
});
