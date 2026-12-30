import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Explicit .mjs proof for the registered node-changed publication profile.
// The unchanged canonical manual-state suites must run with the distinct fence.
const suites = Object.freeze([
  'stephanos-server/services/missionOrchestratorStore.test.js',
  'stephanos-server/services/missionOrchestratorStore.atomic-write.test.js',
  'stephanos-server/services/criticalBacklogManualWorktreeReconciliation.test.js',
  'stephanos-server/services/criticalBacklogConveyorService.test.js',
  'shared/agents/criticalBacklogConveyor.test.mjs',
  'shared/agents/missionOrchestrator.test.mjs',
  'shared/agents/missionOrchestratorWorker.test.mjs',
  'shared/agents/openClawGitHubAuthorization.test.mjs',
  'stephanos-server/services/programmeAuthorityService.test.js',
  'stephanos-server/services/missionOrchestratorWorkerService.test.js',
  'stephanos-server/services/missionOrchestratorWorkerConsumer.test.js',
  'stephanos-server/services/missionOrchestratorOriginalClaimFence.test.js',
  'shared/agents/sovereignCommanderFleetGoalSupervisorV1.test.mjs',
  'shared/agents/sovereignCommanderFleetGoalSupervisorReceiptV1.test.mjs',
  'scripts/battle-bridge-goal-discovery-heartbeat.test.mjs',
]);

test('original claim fence runs every complete affected suite with canonical manual-state bytes', t => {
  for (const suite of suites)
    assert.ok(existsSync(new URL('../../' + suite, import.meta.url)), 'Required suite missing: ' + suite);
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath,
    ['--test', '--test-concurrency=2', '--test-timeout=60000', ...suites], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)), env, shell: false, windowsHide: true,
      encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024,
    });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.signal, null, result.stderr);
  const failures = result.stdout.split(/\r?\n/).filter(line => /^\s*(?:✖|not ok)|^(?:ℹ|#) (?:tests|fail|pass|skipped) /.test(line));
  assert.equal(result.status, 0, failures.join('\n') + '\n' + result.stderr.slice(-4000));
  const count = result.stdout.match(/(?:ℹ|#) tests (\d+)/);
  assert.ok(count && Number(count[1]) > suites.length, 'Explicit source suites did not run.');
  assert.match(result.stdout, /(?:ℹ|#) fail 0(?:\r?\n|$)/);
  assert.match(result.stdout, /(?:ℹ|#) skipped 0(?:\r?\n|$)/);
  t.diagnostic(count[1] + ' tests passed across ' + suites.length + ' explicit affected suites.');
});
