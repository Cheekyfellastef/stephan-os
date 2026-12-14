/**
 * OpenClaw Automatic Reply Integration Utility Functions V1
 * 
 * Supporting utilities for openclawAutoReplyIntegrationV1.mjs
 */

import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * Ensure directory exists (creates if missing)
 */
export async function ensureDir(dirPath) {
  try {
    await mkdir(dirPath, { recursive: true });
    return { ok: true, path: dirPath };
  } catch (error) {
    if (error?.code === 'EEXIST') {
      return { ok: true, path: dirPath, alreadyExists: true };
    }
    return { ok: false, error: `DIR_CREATE_FAILED:${error?.code || 'unknown'}` };
  }
}

/**
 * Create a temporary receipts directory for testing.
 */
export function createTestReceiptsDir(basePath = '') {
  const testDir = `${basePath}/.test-auto-reply-receipts-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  return testDir;
}

/**
 * Clean up test receipts directory.
 */
export async function cleanupTestReceiptsDir(path) {
  try {
    const { rm } = await import('node:fs/promises');
    await rm(path, { recursive: true, force: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: `CLEANUP_FAILED:${error?.message || 'unknown'}` };
  }
}

export default Object.freeze({
  ensureDir,
  createTestReceiptsDir,
  cleanupTestReceiptsDir,
});
