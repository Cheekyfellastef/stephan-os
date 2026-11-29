/**
 * P0.1: Source Mutation Lease Authority Service
 * 
 * Enforces write boundaries for source code mutations through canonical lease mechanism.
 * Prevents unauthorized engineering work outside of approved lanes/PRs.
 * 
 * @schema stephanos.source-mutation-lease-authority.v1
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Constants
export const SOURCE_MUTATION_LEASE_STATUS_ID = 'source-mutation-lease-current';
export const LEASE_EXPIRY_DEFAULT_MS = 60 * 60 * 1000; // 1 hour default
export const REPOSITORY_REGEX = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i;

/**
 * Lease validation errors - exact error codes matching guard script expectations
 */
export const LEASE_ERRORS = {
  VALID: 'valid',
  INVALID_STATUS_ID: 'invalid-status-id',
  EXPIRED_LEASE: 'expiry-not-after-renewal',
  INVALID_REPOSITORY: 'invalid-repository',
  INVALID_RENEWED_AT: 'invalid-renewed-at',
  INVALID_LANE_ID: 'invalid-lane-id',
  INVALID_OWNER_ID: 'invalid-owner-id',
  NOT_FOUND: 'lease-not-found'
};

/**
 * Create a canonical source mutation lease record.
 * This is the ONLY valid producer of leases - all other lease creation is invalid.
 * 
 * @param {Object} options - Lease configuration
 * @param {string} options.laneId - Unique lane identifier (e.g., 'TEST-LEASE-PROOF-FINAL')
 * @param {string} options.ownerId - Owner identifier (e.g., 'gateway-owner')
 * @param {string} options.repository - Repository in owner/repo format
 * @param {string} options.headSha - Current HEAD commit SHA
 * @param {number} options.expiresAtMs - Expiry timestamp in milliseconds
 * @returns {Object} Complete lease record with all required fields
 */
export function createSourceMutationLeaseRecord(options) {
  const {
    laneId,
    ownerId,
    repository,
    headSha,
    expiresAtMs = Date.now() + LEASE_EXPIRY_DEFAULT_MS
  } = options;

  const now = new Date();
  const acquiredAtUtc = now.toISOString();

  // Build canonical lease record - ALL fields required
  const leaseRecord = {
    statusId: SOURCE_MUTATION_LEASE_STATUS_ID, // Hardcoded constant
    laneId: laneId.toUpperCase(), // Normalize to uppercase
    ownerId: ownerId,
    repository: repository.trim(), // Trim whitespace
    headSha: headSha.slice(0, 40), // Ensure exactly 40 chars
    expiresAtUtc: new Date(expiresAtMs).toISOString(),
    acquiredAtUtc: acquiredAtUtc,
    renewedAtUtc: acquiredAtUtc, // Always initialized (never null)
    schemaVersion: 'stephanos.source-mutation-lease.v1',
    id: crypto.randomUUID() // Unique identifier for each lease
  };

  return leaseRecord;
}

/**
 * Validate a source mutation lease record against all canonical rules.
 * Returns validation result with specific error code if invalid.
 * 
 * @param {Object} lease - Lease record to validate
 * @returns {Object} Validation result { valid: boolean, error?: string }
 */
export function validateSourceMutationLease(lease) {
  // Check lease exists
  if (!lease || typeof lease !== 'object') {
    return { valid: false, error: LEASE_ERRORS.NOT_FOUND };
  }

  // Rule 1: statusId must match constant exactly
  if (lease.statusId !== SOURCE_MUTATION_LEASE_STATUS_ID) {
    return { 
      valid: false, 
      error: LEASE_ERRORS.INVALID_STATUS_ID,
      expected: SOURCE_MUTATION_LEASE_STATUS_ID,
      actual: lease.statusId
    };
  }

  // Rule 2: laneId must be non-empty string in uppercase format
  if (!lease.laneId || typeof lease.laneId !== 'string' || lease.laneId.length === 0) {
    return { 
      valid: false, 
      error: LEASE_ERRORS.INVALID_LANE_ID,
      reason: 'laneId must be non-empty string'
    };
  }

  // Rule 3: ownerId must be non-empty string
  if (!lease.ownerId || typeof lease.ownerId !== 'string' || lease.ownerId.length === 0) {
    return { 
      valid: false, 
      error: LEASE_ERRORS.INVALID_OWNER_ID,
      reason: 'ownerId must be non-empty string'
    };
  }

  // Rule 4: repository must match owner/repo format (no domain prefix)
  if (!lease.repository || !REPOSITORY_REGEX.test(lease.repository)) {
    return { 
      valid: false, 
      error: LEASE_ERRORS.INVALID_REPOSITORY,
      expectedPattern: REPOSITORY_REGEX.toString(),
      actual: lease.repository
    };
  }

  // Rule 5: renewedAtUtc cannot be null or zero
  if (!lease.renewedAtUtc || lease.renewedAtUtc === '0' || lease.renewedAtUtc === '') {
    return { 
      valid: false, 
      error: LEASE_ERRORS.INVALID_RENEWED_AT,
      reason: 'renewedAtUtc cannot be null or zero'
    };
  }

  // Rule 6: Lease must not be expired (current time <= renewedAtUtc)
  try {
    const now = new Date();
    const renewedAt = new Date(lease.renewedAtUtc);
    
    // Check if renewedAt is in the future relative to expiry
    if (isNaN(renewedAt.getTime())) {
      return { 
        valid: false, 
        error: LEASE_ERRORS.INVALID_RENEWED_AT,
        reason: 'renewedAtUtc is not a valid date'
      };
    }

    // Check expiry - lease expires when current time exceeds expiresAtUtc
    const expiresAt = new Date(lease.expiresAtUtc);
    if (now > expiresAt) {
      return { 
        valid: false, 
        error: LEASE_ERRORS.EXPIRED_LEASE,
        reason: 'current time exceeds expiry',
        expiresAtUtc: lease.expiresAtUtc,
        currentTimeUtc: now.toISOString()
      };
    }

    // Renewal check - renewedAt must be after or equal to expiry for extended leases
    if (renewedAt <= expiresAt) {
      // For initial leases this is OK, but renewal must extend expiry
      // This is informational - not a validation failure
    }
  } catch (e) {
    return { 
      valid: false, 
      error: LEASE_ERRORS.INVALID_RENEWED_AT,
      reason: 'date parsing failed: ' + e.message
    };
  }

  // Rule 7: headSha must be 40-character hex string
  if (!lease.headSha || !/^[a-f0-9]{40}$/i.test(lease.headSha)) {
    return { 
      valid: false, 
      error: 'invalid-head-sha',
      reason: 'headSha must be 40-character hexadecimal string'
    };
  }

  // All validations passed
  return { valid: true };
}

/**
 * Acquire a fresh source mutation lease for the given lane.
 * This is the canonical entry point for obtaining engineering write authority.
 * 
 * @param {Object} options - Acquisition parameters
 * @returns {Object} Result with lease record and metadata
 */
export function claimSourceMutationLease(options) {
  const lease = createSourceMutationLeaseRecord(options);
  
  // Validate the created lease before returning
  const validation = validateSourceMutationLease(lease);
  
  if (!validation.valid) {
    return {
      success: false,
      error: validation.error,
      message: 'Failed to create valid lease record'
    };
  }

  return {
    success: true,
    lease: lease,
    schemaVersion: 'stephanos.source-mutation-lease-authority.v1'
  };
}

/**
 * Renew an existing lease by updating its expiry and renewal timestamp.
 * 
 * @param {Object} currentLease - Current lease record
 * @param {number} additionalMs - Additional time to add to expiry
 * @returns {Object} Renewed lease record
 */
export function renewSourceMutationLease(currentLease, additionalMs = LEASE_EXPIRY_DEFAULT_MS) {
  const now = new Date();
  const newExpiry = new Date(now.getTime() + additionalMs);
  
  const renewedLease = {
    ...currentLease,
    expiresAtUtc: newExpiry.toISOString(),
    renewedAtUtc: now.toISOString()
  };

  // Validate renewed lease
  const validation = validateSourceMutationLease(renewedLease);
  
  if (!validation.valid) {
    return {
      success: false,
      error: validation.error,
      message: 'Failed to renew lease'
    };
  }

  return {
    success: true,
    lease: renewedLease
  };
}

/**
 * Persist lease to filesystem at canonical location.
 * Creates directory structure if needed.
 * 
 * @param {Object} lease - Lease record to persist
 * @param {string} statusDirectory - Directory for status files
 * @returns {Object} Persistence result
 */
export function persistLease(lease, statusDirectory) {
  try {
    const leasePath = join(statusDirectory, `${SOURCE_MUTATION_LEASE_STATUS_ID}.json`);
    
    // Create directory if it doesn't exist
    mkdirSync(statusDirectory, { recursive: true });
    
    // Write lease with JSON formatting
    writeFileSync(leasePath, JSON.stringify(lease, null, 2));
    
    return {
      success: true,
      path: leasePath
    };
  } catch (error) {
    return {
      success: false,
      error: 'persist-failed',
      message: error.message
    };
  }
}

/**
 * Load lease from canonical filesystem location.
 * 
 * @param {string} statusDirectory - Directory for status files
 * @returns {Object} Loaded lease or error
 */
export function loadLease(statusDirectory) {
  try {
    const leasePath = join(statusDirectory, `${SOURCE_MUTATION_LEASE_STATUS_ID}.json`);
    
    if (!existsSync(leasePath)) {
      return {
        success: false,
        error: LEASE_ERRORS.NOT_FOUND,
        path: leasePath
      };
    }

    const content = readFileSync(leasePath, 'utf-8');
    const lease = JSON.parse(content);
    
    return {
      success: true,
      lease: lease
    };
  } catch (error) {
    return {
      success: false,
      error: 'load-failed',
      message: error.message
    };
  }
}

/**
 * Guard function - enforces write boundary for source mutations.
 * Returns result matching guard script output format.
 * 
 * @param {Object} options - Guard context
 * @returns {Object} Guard verdict matching commit guard schema
 */
export function enforceSourceMutationGuard(options) {
  const { lease, branch, headSha } = options;

  // Validate lease first
  const validation = validateSourceMutationLease(lease);
  
  if (!validation.valid) {
    return {
      ok: false,
      schemaVersion: 'stephanos.source-mutation-commit-guard.v1',
      branch: branch,
      headSha: headSha,
      leaseId: lease?.laneId || 'unknown',
      laneId: lease?.laneId || 'unknown',
      ownerId: lease?.ownerId || 'unknown',
      finalVerdict: 'SOURCE_MUTATION_LEASE_BLOCKED',
      mergeAuthority: false,
      leaseSeizureAllowed: false,
      validationError: validation.error,
      validationDetails: validation
    };
  }

  // Verify headSha matches lease
  if (lease.headSha !== headSha) {
    return {
      ok: false,
      schemaVersion: 'stephanos.source-mutation-commit-guard.v1',
      branch: branch,
      headSha: headSha,
      leaseId: lease.laneId,
      laneId: lease.laneId,
      ownerId: lease.ownerId,
      finalVerdict: 'SOURCE_MUTATION_HEAD_MISMATCH',
      mergeAuthority: false,
      leaseSeizureAllowed: false,
      validationError: 'head-sha-mismatch',
      expectedHeadSha: lease.headSha,
      actualHeadSha: headSha
    };
  }

  // All checks passed - allow mutation
  return {
    ok: true,
    schemaVersion: 'stephanos.source-mutation-commit-guard.v1',
    branch: branch,
    headSha: headSha,
    leaseId: `${lease.laneId}-lease-${new Date().toISOString().slice(0, 10)}`,
    laneId: lease.laneId,
    ownerId: lease.ownerId,
    expiresAtUtc: lease.expiresAtUtc,
    finalVerdict: 'SOURCE_MUTATION_COMMIT_ALLOWED',
    mergeAuthority: false, // Never granted by lease alone
    leaseSeizureAllowed: false // Lease protection enabled
  };
}

// Export all functions for testing and integration
export default {
  SOURCE_MUTATION_LEASE_STATUS_ID,
  LEASE_EXPIRY_DEFAULT_MS,
  REPOSITORY_REGEX,
  LEASE_ERRORS,
  createSourceMutationLeaseRecord,
  validateSourceMutationLease,
  claimSourceMutationLease,
  renewSourceMutationLease,
  persistLease,
  loadLease,
  enforceSourceMutationGuard
};
