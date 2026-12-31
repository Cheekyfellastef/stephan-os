import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const source = readFileSync(new URL('../../.github/workflows/sovereign-commander-capability-parity.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pull = source.slice(source.indexOf('  pull_request:'), source.indexOf('  push:'));
const push = source.slice(source.indexOf('  push:'), source.indexOf('\npermissions:'));
const paths = section => [...section.matchAll(/^      - '([^']+)'/gm)].map(m => m[1]);

test('isolated changes anywhere in the qualified estate and reviewer rerun the native Windows job on PR and main', () => {
  const required = [
    'scripts/windows/run-sovereign-commander-hidden.ps1',
    'scripts/windows/status-stephanos-core-daemon.ps1',
    'scripts/windows/stephanos-core-process-observation.ps1',
    'shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.mjs',
    'shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
    'shared/agents/windowsAuthoritySpecialistBoundaryV1.test.mjs',
    'shared/agents/operatorMergeApprovalBoundaryV2.mjs',
    'shared/agents/canonicalMissionWorkerEvidenceV1.mjs',
    'stephanos-server/services/githubLifeboatLane7Service.js',
    'stephanos-server/services/githubLifeboatLane7ClaimAckKeeper.js',
    'stephanos-server/services/missionOrchestratorWorkerConsumer.js',
    'stephanos-server/services/missionOrchestratorWorkerService.js',
    'stephanos-server/services/missionOrchestratorStore.js',
    'scripts/battle-bridge-goal-discovery-heartbeat.mjs',
    'scripts/stephanos-core-daemon.mjs',
    'scripts/sovereign-commander-control-plane-repair.mjs',
    'scripts/sovereign-commander-control-plane-repair.test.mjs',
    'shared/agents/stephanosCoreDaemonV1.mjs',
    'shared/agents/stephanosCoreDaemonV1.test.mjs',
  ];
  assert.deepEqual(paths(pull), paths(push), 'PR and main must exercise the same qualification surface');
  for (const changedPath of required) {
    assert.ok(paths(pull).some(pattern => pattern.endsWith('*')
      ? changedPath.startsWith(pattern.slice(0, -1)) : changedPath === pattern), changedPath);
  }
  const windowsJob = qualificationJob('windows-core-qualification');
  assert.match(windowsJob, /runs-on: windows-latest/);
  for (const fixture of ['stephanos-server/services/githubLifeboatLane7Service.test.js',
    'stephanos-server/services/githubLifeboatLane7ClaimAckKeeper.test.js',
    'stephanos-server/services/missionOrchestratorWorkerConsumer.test.js',
    'stephanos-server/services/missionOrchestratorWorkerService.test.js',
    'stephanos-server/services/missionOrchestratorStore.test.js',
    'stephanos-server/services/missionOrchestratorStore.atomic-write.test.js',
    'scripts/battle-bridge-goal-discovery-heartbeat.test.mjs',
    'scripts/sovereign-commander-custody-recycle.test.mjs',
    'shared/agents/stephanosCoreDaemonV1.test.mjs',
    'scripts/sovereign-commander-control-plane-repair.test.mjs',
    'shared/agents/stephanosCoreProcessObservationV1.test.mjs',
    'scripts/sovereign-goal-builder-worker-evidence.test.mjs',
    'shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs']) {
    assert.ok(windowsJob.includes(fixture), fixture);
  }
});

function qualificationJob(id) {
  const first = '  ' + id + ':\n';
  assert.equal(source.split(first).length, 2, 'exactly one job: ' + id);
  const rest = source.slice(source.indexOf(first) + first.length);
  return first + rest.split(/^  (?:[\w-]+:|#)/m, 1)[0].trimEnd() + '\n';
}

function stepDigest(job) {
  const steps = job.slice(job.indexOf('    steps:\n')).trimEnd() + '\n';
  assert.ok(steps.startsWith('    steps:\n'));
  return createHash('sha256').update(steps).digest('hex');
}

test('the former single Windows qualification is split into independent bounded native jobs without changing any steps', () => {
  const native = qualificationJob('windows-core-qualification');
  const spatial = qualificationJob('windows-spatial-qualification');
  for (const job of [native, spatial]) {
    assert.match(job, /^  [\w-]+:\n    runs-on: windows-latest\n    timeout-minutes: 10\n    steps:\n/);
    assert.doesNotMatch(job, /^    (?:if|needs|continue-on-error|permissions):/m);
    assert.doesNotMatch(job, /continue-on-error:/);
    assert.match(job, /ref: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
  }
  // Exact former step sequences, including native tests, conditions, artifact
  // paths/names/retention, checkout identity and unchanged timeout-sensitive commands.
  assert.equal(stepDigest(native), 'b31619acb3fc5a7d8e2047fb666694aae21c8595ddff59b0b66032d83f80a270');
  assert.equal(stepDigest(spatial), '74ea824572a3162cb2e96fa44d423d78f2fe35b65386ed63f72eef7cb4ffbb40');
});

test('the stable admission check unconditionally adjudicates the two exact native job results', () => {
  const gate = qualificationJob('windows-core-admission');
  assert.equal(gate, [
    '  windows-core-admission:',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 2',
    '    needs: [windows-core-qualification, windows-spatial-qualification]',
    '    if: ${{ always() }}',
    '    steps:',
    '      - name: Require both independent Windows qualifications',
    '        shell: bash',
    '        env:',
    '          CORE_RESULT: ${{ needs.windows-core-qualification.result }}',
    '          SPATIAL_RESULT: ${{ needs.windows-spatial-qualification.result }}',
    '        run: |',
    '          if [[ "$CORE_RESULT" != success || "$SPATIAL_RESULT" != success ]]; then',
    "            echo 'Both Windows qualifications must succeed.'",
    '            exit 1',
    '          fi',
    '',
  ].join('\n'));
});

test('the actual stable admission Bash gate fails closed for every unsuccessful or absent child result', () => {
  const gate = qualificationJob('windows-core-admission');
  const marker = '        run: |\n';
  const script = gate.slice(gate.indexOf(marker) + marker.length).replace(/^          /gm, '');
  const results = ['success', 'failure', 'cancelled', 'skipped', '', undefined, 'unknown'];
  for (const core of results) for (const spatial of results) {
    const env = { ...process.env };
    delete env.CORE_RESULT; delete env.SPATIAL_RESULT;
    if (core !== undefined) env.CORE_RESULT = core;
    if (spatial !== undefined) env.SPATIAL_RESULT = spatial;
    const run = spawnSync('bash', ['-c', script], { env, encoding: 'utf8', timeout: 3000 });
    assert.equal(run.error, undefined, String(run.error));
    assert.equal(run.status, core === 'success' && spatial === 'success' ? 0 : 1, JSON.stringify({ core, spatial }));
  }
});
