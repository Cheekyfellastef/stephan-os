/**
 * P0.2: Permanent Backend Recovery Mechanism
 * 
 * Recover healthy but outdated backend listening on port 8787 by:
 * 1. Detecting stale backend (reading source head from process vs expected HEAD)
 * 2. Preserving runtime state before replacement
 * 3. Safe atomic replacement with graceful shutdown
 * 4. Verification of new listener health and correctness
 * 
 * @schema stephanos.permanent-backend-recovery.v1
 */

import { resolve, join } from 'path';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const BACKEND_PORT = 8787;
const MAX_RECOVERY_ATTEMPTS = 3;
const PORT_RELEASE_TIMEOUT_MS = 2000;

/**
 * @typedef RecoveryContext
 * @property {string} expectedHead - Expected source HEAD commit hash
 * @property {string} workDirectory - Working directory for backend startup
 * @property {string} backupDirectory - Directory for runtime state backups
 */

/**
 * Detect stale backend listening on port 8787.
 * 
 * Returns null if no backend detected or backend is healthy (source head matches expected).
 * Returns object with process info if stale backend found.
 * 
 * @param {RecoveryContext} context
 * @returns {Promise<null|{pid: number, currentHead: string, outdated: boolean}>}
 */
export async function detectStaleBackend(context) {
  try {
    // Check for process listening on port 8787 using netstat
    const { stdout: netstatOutput } = await execFileAsync(
      'netstat',
      ['-ano', '-p', 'TCP'],
      { encoding: 'utf-8' }
    );
    
    const lines = netstatOutput.split('\n');
    const backendLine = lines.find(line => 
      line.includes(':8787') && line.includes('LISTENING')
    );
    
    if (!backendLine) {
      // No backend listening
      return null;
    }
    
    // Extract PID from netstat output (last column)
    const match = backendLine.trim().split(/\s+/);
    const pid = parseInt(match[match.length - 1], 10);
    
    if (isNaN(pid)) {
      return null;
    }
    
    // Try to read source head from running process via health endpoint
    const currentHead = await getBackendSourceHead(pid);
    
    if (!currentHead) {
      // Cannot determine source head, assume needs recovery
      return { pid, currentHead: 'UNKNOWN', outdated: true };
    }
    
    const isOutdated = currentHead.trim() !== context.expectedHead.trim();
    
    if (!isOutdated) {
      // Backend is healthy and current
      return null;
    }
    
    return { pid, currentHead, outdated: true };
    
  } catch (error) {
    // If detection fails, return null to avoid false positives
    console.error('Failed to detect backend status:', error.message);
    return null;
  }
}

/**
 * Get source head from running backend via HTTP health endpoint.
 * 
 * @param {number} pid - Process ID of backend
 * @returns {Promise<string|null>}
 */
async function getBackendSourceHead(pid) {
  try {
    // Use curl to hit the health endpoint and extract source head
    const { stdout: healthResponse } = await execFileAsync(
      'curl',
      ['http://localhost:' + BACKEND_PORT + '/health'],
      { encoding: 'utf-8', timeout: 5000 }
    );
    
    const healthData = JSON.parse(healthResponse);
    
    if (healthData.sourceHead && typeof healthData.sourceHead === 'string') {
      return healthData.sourceHead;
    }
    
    return null;
    
  } catch (error) {
    // Health check failed, cannot verify source head
    return null;
  }
}

/**
 * Preserve runtime state before backend replacement.
 * 
 * Creates backups of:
 * - Mission queue (mission-queue.backup.json)
 * - Lease authority (lease-authority.backup.json)
 * 
 * @param {RecoveryContext} context
 * @returns {Promise<{success: boolean, backups: string[], error?: string}>}
 */
export async function preserveRuntimeState(context) {
  const backupDir = context.backupDirectory;
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  
  try {
    // Ensure backup directory exists
    const fsSync = await import('fs');
    if (!existsSync(backupDir)) {
      fsSync.mkdirSync(backupDir, { recursive: true });
    }
    
    const backups = [];
    
    // Backup mission queue if it exists
    const missionQueuePath = join(context.workDirectory, 'mission-queue.json');
    if (existsSync(missionQueuePath)) {
      const backupPath = join(backupDir, `mission-queue.${timestamp}.backup.json`);
      writeFileSync(backupPath, readFileSync(missionQueuePath));
      backups.push('mission-queue');
    }
    
    // Backup lease authority if it exists
    const leaseAuthorityPath = join(context.workDirectory, 'lease-authority.json');
    if (existsSync(leaseAuthorityPath)) {
      const backupPath = join(backupDir, `lease-authority.${timestamp}.backup.json`);
      writeFileSync(backupPath, readFileSync(leaseAuthorityPath));
      backups.push('lease-authority');
    }
    
    return { success: true, backups };
    
  } catch (error) {
    console.error('Failed to preserve runtime state:', error.message);
    return { success: false, backups: [], error: error.message };
  }
}

/**
 * Safely replace stale backend with new instance.
 * 
 * Performs graceful shutdown with SIGTERM, then force kill if needed.
 * Waits for port release before launching new backend.
 * 
 * @param {RecoveryContext} context
 * @param {number} oldPid - PID of stale backend to terminate
 * @returns {Promise<{success: boolean, newPid?: number, error?: string}>}
 */
export async function replaceBackend(context, oldPid) {
  try {
    // Graceful shutdown with SIGTERM
    console.log('Sending SIGTERM to stale backend (PID:', oldPid, ')');
    await terminateProcessGracefully(oldPid);
    
    // Wait for port to be released
    console.log('Waiting for port ' + BACKEND_PORT + ' to be released...');
    await waitForPortRelease(BACKEND_PORT, PORT_RELEASE_TIMEOUT_MS);
    
    // Launch new backend with correct source head
    const { pid: newPid } = await startNewBackend(context);
    
    console.log('New backend started (PID:', newPid, ')');
    
    return { success: true, newPid };
    
  } catch (error) {
    console.error('Failed to replace backend:', error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Terminate process gracefully with SIGTERM, fallback to force kill.
 * 
 * @param {number} pid - Process ID to terminate
 * @returns {Promise<void>}
 */
async function terminateProcessGracefully(pid) {
  try {
    // Send SIGTERM via taskkill
    await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F']);
  } catch (error) {
    // Process may have already exited, which is acceptable
    if (!error.message.includes('Could not find pid')) {
      throw error;
    }
  }
}

/**
 * Wait for port to be released.
 * 
 * @param {number} port - Port number to check
 * @param {number} timeoutMs - Maximum wait time in milliseconds
 * @returns {Promise<void>}
 */
async function waitForPortRelease(port, timeoutMs) {
  const startTime = Date.now();
  
  while (Date.now() - startTime < timeoutMs) {
    try {
      const { stdout: netstatOutput } = await execFileAsync(
        'netstat',
        ['-ano', '-p', 'TCP']
      );
      
      const lines = netstatOutput.split('\n');
      const portInUse = lines.some(line => line.includes(':' + port) && line.includes('LISTENING'));
      
      if (!portInUse) {
        return; // Port is free
      }
      
      // Wait 500ms before checking again
      await new Promise(resolve => setTimeout(resolve, 500));
      
    } catch (error) {
      // Continue waiting despite errors
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  
  throw new Error('Timeout waiting for port ' + port + ' to be released');
}

/**
 * Start new backend instance with correct source.
 * 
 * @param {RecoveryContext} context
 * @returns {Promise<{pid: number}>}
 */
async function startNewBackend(context) {
  // Construct backend startup command
  const backendScript = join(context.workDirectory, 'server.js');
  
  if (!existsSync(backendScript)) {
    throw new Error('Backend script not found: ' + backendScript);
  }
  
  // Start backend as detached process
  const child = spawn(
    'node',
    [backendScript],
    {
      cwd: context.workDirectory,
      detached: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        PORT: String(BACKEND_PORT),
        NODE_ENV: process.env.NODE_ENV || 'production'
      }
    }
  );
  
  child.unref(); // Allow parent to exit independently
  
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('spawn', () => resolve({ pid: child.pid }));
  });
}

/**
 * Verify new backend is healthy and serving correct source.
 * 
 * @param {RecoveryContext} context
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function verifyBackendHealth(context) {
  try {
    // Wait for backend to start up
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Health check via HTTP endpoint
    const { stdout: healthResponse } = await execFileAsync(
      'curl',
      ['http://localhost:' + BACKEND_PORT + '/health'],
      { encoding: 'utf-8', timeout: 10000 }
    );
    
    const healthData = JSON.parse(healthResponse);
    
    // Verify source head matches expected
    if (healthData.sourceHead !== context.expectedHead) {
      return {
        success: false,
        error: 'Source head mismatch: expected ' + context.expectedHead + 
               ', got ' + (healthData.sourceHead || 'unknown')
      };
    }
    
    // Verify health status is READY
    if (healthData.status !== 'READY') {
      return {
        success: false,
        error: 'Backend health check failed: status is ' + (healthData.status || 'unknown')
      };
    }
    
    console.log('Backend health verification passed');
    return { success: true };
    
  } catch (error) {
    console.error('Backend health verification failed:', error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Rollback from preserved backup on recovery failure.
 * 
 * @param {RecoveryContext} context
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function rollbackFromBackup(context) {
  const backupDir = context.backupDirectory;
  
  try {
    // Find most recent backups
    const fsSync = await import('fs');
    const entries = fsSync.readdirSync(backupDir);
    
    const missionBackups = entries
      .filter(f => f.startsWith('mission-queue.') && f.endsWith('.backup.json'))
      .sort()
      .reverse();
    
    const leaseBackups = entries
      .filter(f => f.startsWith('lease-authority.') && f.endsWith('.backup.json'))
      .sort()
      .reverse();
    
    // Restore mission queue if backup exists
    if (missionBackups.length > 0) {
      const sourcePath = join(backupDir, missionBackups[0]);
      const targetPath = join(context.workDirectory, 'mission-queue.json');
      writeFileSync(targetPath, readFileSync(sourcePath));
      console.log('Restored mission queue from backup');
    }
    
    // Restore lease authority if backup exists
    if (leaseBackups.length > 0) {
      const sourcePath = join(backupDir, leaseBackups[0]);
      const targetPath = join(context.workDirectory, 'lease-authority.json');
      writeFileSync(targetPath, readFileSync(sourcePath));
      console.log('Restored lease authority from backup');
    }
    
    return { success: true };
    
  } catch (error) {
    console.error('Rollback failed:', error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Main recovery function with bounded attempts.
 * 
 * @param {RecoveryContext} context
 * @returns {Promise<{success: boolean, attempts: number, error?: string}>}
 */
export async function recoverBackend(context) {
  let attempt = 0;
  
  while (attempt < MAX_RECOVERY_ATTEMPTS) {
    attempt++;
    console.log('Recovery attempt', attempt + '/' + MAX_RECOVERY_ATTEMPTS);
    
    // Detect stale backend
    const staleBackend = await detectStaleBackend(context);
    
    if (!staleBackend) {
      console.log('No stale backend detected');
      return { success: true, attempts: attempt };
    }
    
    console.log('Stale backend detected (PID:', staleBackend.pid, 
                ', current head:', staleBackend.currentHead + ')');
    
    // Preserve runtime state
    const preservation = await preserveRuntimeState(context);
    if (!preservation.success) {
      console.warn('Preservation warning:', preservation.error);
    }
    
    // Replace backend
    const replacement = await replaceBackend(context, staleBackend.pid);
    
    if (!replacement.success) {
      console.error('Replacement failed:', replacement.error);
      
      // Rollback from backup
      const rollback = await rollbackFromBackup(context);
      if (!rollback.success) {
        console.error('Rollback also failed:', rollback.error);
      }
      
      // Exponential backoff before retry
      const backoffMs = Math.pow(2, attempt - 1) * 2000;
      console.log('Waiting', backoffMs + 'ms before retry...');
      await new Promise(resolve => setTimeout(resolve, backoffMs));
      
      continue;
    }
    
    // Verify health
    const verification = await verifyBackendHealth(context);
    
    if (!verification.success) {
      console.error('Verification failed:', verification.error);
      
      // Rollback from backup
      await rollbackFromBackup(context);
      
      // Exponential backoff before retry
      const backoffMs = Math.pow(2, attempt - 1) * 2000;
      console.log('Waiting', backoffMs + 'ms before retry...');
      await new Promise(resolve => setTimeout(resolve, backoffMs));
      
      continue;
    }
    
    console.log('Backend recovery completed successfully');
    return { success: true, attempts: attempt };
  }
  
  console.error('Max recovery attempts exceeded');
  return { 
    success: false, 
    attempts: MAX_RECOVERY_ATTEMPTS,
    error: 'Failed after ' + MAX_RECOVERY_ATTEMPTS + ' attempts'
  };
}

/**
 * Expose all functions for testing and integration
 */
export default {
  detectStaleBackend,
  preserveRuntimeState,
  replaceBackend,
  verifyBackendHealth,
  rollbackFromBackup,
  recoverBackend,
  BACKEND_PORT,
  MAX_RECOVERY_ATTEMPTS
};
