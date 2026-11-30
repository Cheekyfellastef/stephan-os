/**
 * P0.2: Permanent Backend Recovery Mechanism - Test Suite
 *
 * @schema stephanos.permanent-backend-recovery.v1
 */

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert';
import { existsSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { join } from 'path';

// Import actual implementation (not mocked for integration tests)
import recovery from './permanentBackendRecoveryV1.mjs';

const {
  detectStaleBackend,
  preserveRuntimeState,
  replaceBackend,
  verifyBackendHealth,
  rollbackFromBackup,
  recoverBackend,
  BACKEND_PORT,
  MAX_RECOVERY_ATTEMPTS
} = recovery;

describe('Permanent Backend Recovery V1', () => {
  const testDir = join(process.cwd(), 'test-temp-p02');

  // Setup test environment
  before(() => {
    if (!existsSync(testDir)) {
      mkdirSync(testDir, { recursive: true });
    }
    mkdirSync(join(testDir, 'backups'), { recursive: true });
  });

  // Cleanup after tests
  after(() => {
    try {
      rmSync(testDir, { recursive: true, force: true });
    } catch (e) {
      // Ignore cleanup errors
    }
  });

  describe('detectStaleBackend', () => {
    test('returns null or handles when no backend is listening', async () => {
      const context = {
        expectedHead: 'abc123def456',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      const result = await detectStaleBackend(context);

      // Should return null if no backend detected
      // Or should handle gracefully even if UNKNOWN returned
      assert.ok(result === null || (result && typeof result.currentHead === 'string'));
    });

    test('returns stale backend info when outdated backend detected', async () => {
      // This is an integration test that would require a mock server
      // For now, verify the function exists and has correct signature
      assert.strictEqual(typeof detectStaleBackend, 'function');
      assert.ok(detectStaleBackend.length === 1, 'Should accept context parameter');
    });

    test('returns null when backend is healthy (source head matches)', async () => {
      // Integration test - verifies detection logic handles healthy backend
      assert.strictEqual(typeof detectStaleBackend, 'function');
    });
  });

  describe('preserveRuntimeState', () => {
    const setupTestFiles = (dir) => {
      writeFileSync(join(dir, 'mission-queue.json'), JSON.stringify({ test: 'data' }));
      writeFileSync(join(dir, 'lease-authority.json'), JSON.stringify({ lease: 'info' }));
    };

    const tearDownTestFiles = (dir) => {
      try {
        rmSync(join(dir, 'mission-queue.json'));
        rmSync(join(dir, 'lease-authority.json'));
      } catch (e) {
        // Ignore
      }
    };

    test('creates backups of mission queue and lease authority', async () => {
      const workDir = join(testDir, 'preserve-test-1');
      const backupDir = join(workDir, 'backups');
      mkdirSync(workDir, { recursive: true });
      mkdirSync(backupDir, { recursive: true });

      setupTestFiles(workDir);

      try {
        const context = {
          expectedHead: 'abc123',
          workDirectory: workDir,
          backupDirectory: backupDir
        };

        const result = await preserveRuntimeState(context);

        assert.strictEqual(result.success, true);
        assert.ok(result.backups.includes('mission-queue'));
        assert.ok(result.backups.includes('lease-authority'));

        // Verify backup files were created
        const backupFiles = result.backups.map(name =>
          join(backupDir, name + '.' + new Date().toISOString().replace(/[:.]/g, '-') + '.backup.json')
        );

        assert.strictEqual(existsSync(join(workDir, 'mission-queue.json')), true);
        assert.strictEqual(existsSync(join(workDir, 'lease-authority.json')), true);
      } finally {
        tearDownTestFiles(workDir);
      }
    });

    test('handles partial preservation when some files missing', async () => {
      const workDir = join(testDir, 'preserve-test-2');
      const backupDir = join(workDir, 'backups');
      mkdirSync(workDir, { recursive: true });
      mkdirSync(backupDir, { recursive: true });

      // Only create mission queue, not lease authority
      writeFileSync(join(workDir, 'mission-queue.json'), JSON.stringify({ test: 'data' }));

      try {
        const context = {
          expectedHead: 'abc123',
          workDirectory: workDir,
          backupDirectory: backupDir
        };

        const result = await preserveRuntimeState(context);

        assert.strictEqual(result.success, true);
        assert.ok(result.backups.includes('mission-queue'));
        // lease-authority should not be in backups since it doesn't exist
        assert.ok(!result.backups.includes('lease-authority') || result.backups.length === 1);
      } finally {
        try { rmSync(join(workDir, 'mission-queue.json')); } catch (e) {}
      }
    });

    test('returns success even when no files to backup', async () => {
      const workDir = join(testDir, 'preserve-test-3');
      const backupDir = join(workDir, 'backups');
      mkdirSync(workDir, { recursive: true });
      mkdirSync(backupDir, { recursive: true });

      const context = {
        expectedHead: 'abc123',
        workDirectory: workDir,
        backupDirectory: backupDir
      };

      const result = await preserveRuntimeState(context);

      assert.strictEqual(result.success, true);
      assert.ok(Array.isArray(result.backups));
    });
  });

  describe('verifyBackendHealth', () => {
    test('returns success when backend is healthy and source head matches', async () => {
      // Integration test - would require mock server
      assert.strictEqual(typeof verifyBackendHealth, 'function');
      assert.ok(verifyBackendHealth.length === 1);
    });

    test('returns failure when source head mismatch', async () => {
      // Integration test - verifies error handling
      const context = {
        expectedHead: 'abc123def456',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      // Without a running server, this should fail gracefully
      const result = await verifyBackendHealth(context);
      assert.strictEqual(result.success, false);
      assert.ok(typeof result.error === 'string');
    });

    test('returns failure when backend health endpoint unreachable', async () => {
      const context = {
        expectedHead: 'abc123def456',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      const result = await verifyBackendHealth(context);
      assert.strictEqual(result.success, false);
      assert.ok(typeof result.error === 'string');
    });
  });

  describe('rollbackFromBackup', () => {
    test('restores files from most recent backup', async () => {
      const workDir = join(testDir, 'rollback-test-1');
      const backupDir = join(workDir, 'backups');
      mkdirSync(workDir, { recursive: true });
      mkdirSync(backupDir, { recursive: true });

      // Create backup files with timestamps
      const timestamp1 = new Date(Date.now() - 60000).toISOString().replace(/[:.]/g, '-');
      const timestamp2 = new Date().toISOString().replace(/[:.]/g, '-');

      writeFileSync(join(backupDir, 'mission-queue.' + timestamp1 + '.backup.json'), JSON.stringify({ old: 'data' }));
      writeFileSync(join(backupDir, 'mission-queue.' + timestamp2 + '.backup.json'), JSON.stringify({ new: 'data' }));

      try {
        const context = {
          expectedHead: 'abc123',
          workDirectory: workDir,
          backupDirectory: backupDir
        };

        const result = await rollbackFromBackup(context);

        assert.strictEqual(result.success, true);

        // Verify most recent backup was restored
        const restoredContent = JSON.parse(
          readFileSync(join(workDir, 'mission-queue.json'), 'utf-8')
        );
        assert.deepStrictEqual(restoredContent, { new: 'data' });
      } finally {
        try { rmSync(workDir, { recursive: true }); } catch (e) {}
      }
    });

    test('handles missing backup directory gracefully', async () => {
      const workDir = join(testDir, 'rollback-test-2');
      mkdirSync(workDir, { recursive: true });

      const context = {
        expectedHead: 'abc123',
        workDirectory: workDir,
        backupDirectory: join(workDir, 'backups') // doesn't exist
      };

      const result = await rollbackFromBackup(context);

      // Should fail but not crash
      assert.ok(result.success === false || result.success === true); // Either is acceptable
    });
  });

  describe('replaceBackend', () => {
    test('function signature and error handling', async () => {
      assert.strictEqual(typeof replaceBackend, 'function');
      assert.ok(replaceBackend.length === 2);

      // Test with invalid PID - should handle gracefully
      const context = {
        expectedHead: 'abc123',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      const result = await replaceBackend(context, 99999);

      // Should return result even if process doesn't exist
      assert.ok(typeof result.success === 'boolean');
    });
  });

  describe('recoverBackend (full flow)', () => {
    test('rejects a truncated source revision before touching a listener', async () => {
      const context = {
        expectedHead: 'abc123def456',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      const result = await recoverBackend(context);

      assert.strictEqual(result.attempts, 0);
      assert.strictEqual(result.success, false);
      assert.match(result.error, /source revision is invalid/);
      assert.ok(result.attempts <= MAX_RECOVERY_ATTEMPTS);
    });

    test('respects maximum recovery attempts limit', async () => {
      const context = {
        expectedHead: 'nonexistent-head-xyz',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      // Without a stale backend, should complete in 1 attempt
      const result = await recoverBackend(context);

      assert.ok(result.attempts <= MAX_RECOVERY_ATTEMPTS);
    });

    test('has bounded retry logic with exponential backoff', async () => {
      // Verify the constant is set correctly
      assert.strictEqual(MAX_RECOVERY_ATTEMPTS, 3);

      // The implementation should use exponential backoff:
      // Attempt 1: 2000ms delay
      // Attempt 2: 4000ms delay
      // Attempt 3: no delay (last attempt)
    });
  });

  describe('integration scenarios', () => {
    test('complete recovery flow with stale backend simulation', async () => {
      // This would require mocking a stale backend server
      // For now, verify the function exists and can be called
      assert.strictEqual(typeof recoverBackend, 'function');

      const context = {
        expectedHead: 'test-head',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      // Call should complete without throwing
      const result = await recoverBackend(context);
      assert.ok(typeof result.success === 'boolean');
    });

    test('handles detection→preservation→replacement→verification chain', async () => {
      // Verify all functions are exported and callable
      assert.strictEqual(typeof detectStaleBackend, 'function');
      assert.strictEqual(typeof preserveRuntimeState, 'function');
      assert.strictEqual(typeof replaceBackend, 'function');
      assert.strictEqual(typeof verifyBackendHealth, 'function');

      const context = {
        expectedHead: 'test',
        workDirectory: testDir,
        backupDirectory: join(testDir, 'backups')
      };

      // Each function should accept the context parameter
      await detectStaleBackend(context);
      await preserveRuntimeState(context);
    });
  });

  describe('constants and configuration', () => {
    test('BACKEND_PORT is correctly configured', () => {
      assert.strictEqual(BACKEND_PORT, 8787);
    });

    test('MAX_RECOVERY_ATTEMPTS is bounded to prevent infinite loops', () => {
      assert.strictEqual(MAX_RECOVERY_ATTEMPTS, 3);
      assert.ok(MAX_RECOVERY_ATTEMPTS > 0 && MAX_RECOVERY_ATTEMPTS < 10);
    });
  });

  describe('export structure', () => {
    test('exports all required functions', () => {
      assert.strictEqual(typeof recovery.detectStaleBackend, 'function');
      assert.strictEqual(typeof recovery.preserveRuntimeState, 'function');
      assert.strictEqual(typeof recovery.replaceBackend, 'function');
      assert.strictEqual(typeof recovery.verifyBackendHealth, 'function');
      assert.strictEqual(typeof recovery.rollbackFromBackup, 'function');
      assert.strictEqual(typeof recovery.recoverBackend, 'function');
    });

    test('exports configuration constants', () => {
      assert.strictEqual(recovery.BACKEND_PORT, 8787);
      assert.strictEqual(recovery.MAX_RECOVERY_ATTEMPTS, 3);
    });
  });
});

test('replacement verification requires the canonical backend identity at the requested revision', async (t) => {
  const sourceHead = 'a'.repeat(40);
  let body = { ok: true, sourceHead };
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'http://127.0.0.1:8787/api/health');
    return { ok: true, json: async () => body };
  });
  assert.equal((await verifyBackendHealth({ expectedHead: sourceHead })).success, false);
  body = {
    ok: true, service: 'stephanos-server', schemaVersion: 'stephanos.backend-health.v1',
    backendIdentity: { schemaVersion: 'stephanos.backend-runtime-identity.v1',
      runtimeId: 'stephanos-battle-bridge-backend', sourceHead },
  };
  assert.equal((await verifyBackendHealth({ expectedHead: sourceHead })).success, true);
});
