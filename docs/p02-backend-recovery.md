# P0.2: Permanent Backend Recovery Mechanism

**Schema**: `stephanos.permanent-backend-recovery.v1`  
**Status**: Implementation Complete  
**Purpose**: Recover healthy but outdated backend instances without disrupting operator missions or losing runtime state.

---

## Problem Statement

The Battle Bridge backend may become stale after source updates if:
- The previous session crashed without clean shutdown
- A new session starts before the old one exits
- Source code advances but running process doesn't detect the change

This creates a divergence between the **source of truth** (Git repository) and **runtime behaviour** (stale backend process), which violates the canonical truth preservation principle.

---

## Design Principles

1. **Detection before action**: Never assume staleness; verify through measured evidence
2. **State preservation**: Backup all runtime state before any replacement operation
3. **Graceful replacement**: SIGTERM → wait → force kill fallback
4. **Bounded failure**: Maximum 3 attempts with exponential backoff prevents infinite loops
5. **Automatic rollback**: Failed recovery restores from preserved backups

---

## Architecture

```
┌─────────────────────────────────────────┐
│           recoverBackend()              │
│  Main orchestrator with bounded retries │
└──────────────┬──────────────────────────┘
               │
    ┌──────────┴──────────┐
    ▼                     ▼
┌──────────┐         ┌───────────┐
│ detect   │ ───────►│ preserve  │
│ stale    │         │ state     │
│ backend  │         │ (backup)  │
└──────────┘         └───────────┘
                              │
                              ▼
                        ┌───────────┐
                        │ replace   │
                        │ backend   │
                        └───────────┘
                              │
                              ▼
                        ┌───────────┐
                        │ verify    │
                        │ health    │
                        └───────────┘
                              │
                    ┌─────────┴─────────┐
                    ▼                   ▼
              ┌─────────┐        ┌─────────┐
              │ success │        │ rollback│
              └─────────┘        └─────────┘
```

---

## Component Specification

### 1. detectStaleBackend(context)

**Purpose**: Identify if a backend is running on port 8787 with outdated source.

**Inputs**:
- `context.expectedHead`: Expected HEAD commit hash (40 chars)
- `context.workDirectory`: Working directory for backend
- `context.backupDirectory`: Backup destination

**Detection Strategy**:
1. Check if any process is listening on port 8787 via `netstat`
2. Extract process PID from netstat output
3. Query `/health` endpoint to get current source head
4. Compare against expected HEAD
5. Return `null` if no backend found or backend is healthy

**Outputs**:
- `null`: No stale backend detected (either not running or healthy)
- `{ pid: number, currentHead: string, outdated: boolean }`: Stale backend found

**Error Handling**: Returns `null` on detection failures to avoid false positives.

---

### 2. preserveRuntimeState(context)

**Purpose**: Create point-in-time backup of runtime state before modification.

**Backup Targets**:
- `mission-queue.json` → `backups/mission-queue.{timestamp}.backup.json`
- `lease-authority.json` → `backups/lease-authority.{timestamp}.backup.json`

**Timestamp Format**: ISO 8601 with separators replaced (e.g., `2026-11-29T13-00-00Z`)

**Outputs**:
```javascript
{
  success: boolean,
  backups: string[], // ['mission-queue', 'lease-authority']
  error?: string
}
```

**Partial Success**: Returns `success: true` even if some files don't exist. The `backups` array contains only successfully backed up items.

---

### 3. replaceBackend(context, oldPid)

**Purpose**: Atomically replace stale backend with new instance.

**Replacement Sequence**:
1. Send SIGTERM to process `oldPid` via `taskkill /PID <pid> /T /F`
2. Wait for port 8787 to be released (max 2 seconds)
3. Launch new backend: `node server.js` with correct source head
4. Return new process PID

**Port Release Wait**: Checks every 500ms if port is free using `netstat`. Throws error after 2 seconds timeout.

**New Backend Startup**:
- Starts as detached process (allows parent to exit independently)
- Sets `PORT=8787` and inherits `NODE_ENV` from parent
- Uses `context.workDirectory` as working directory

**Outputs**:
```javascript
{
  success: boolean,
  newPid?: number,
  error?: string
}
```

---

### 4. verifyBackendHealth(context)

**Purpose**: Confirm new backend is serving correct source head.

**Verification Steps**:
1. Wait 2 seconds for backend to initialize
2. Query `http://localhost:8787/health` endpoint
3. Verify response contains:
   - `status === 'READY'`
   - `sourceHead === context.expectedHead` (exact 40-char SHA match)

**Health Endpoint Expected Response**:
```json
{
  "status": "READY",
  "sourceHead": "abc123def456...",
  "uptimeMs": 2500,
  // ... other health data
}
```

**Outputs**:
```javascript
{
  success: boolean,
  error?: string // Includes expected vs actual source head on mismatch
}
```

---

### 5. rollbackFromBackup(context)

**Purpose**: Restore runtime state from most recent backup after failed recovery.

**Rollback Strategy**:
1. Scan `context.backupDirectory` for backup files
2. Find most recent backup (highest timestamp in filename)
3. Copy back to original locations:
   - `mission-queue.{timestamp}.backup.json` → `workDirectory/mission-queue.json`
   - `lease-authority.{timestamp}.backup.json` → `workDirectory/lease-authority.json`

**Outputs**:
```javascript
{
  success: boolean,
  error?: string
}
```

---

### 6. recoverBackend(context)

**Purpose**: Orchestrate full recovery flow with bounded retry logic.

**Recovery Algorithm**:
```pseudo
for attempt in 1..MAX_RECOVERY_ATTEMPTS (3):
  
  // Detect stale backend
  stale = detectStaleBackend(context)
  if stale is null:
    return { success: true, attempts: attempt }
  
  // Preserve state
  preservation = preserveRuntimeState(context)
  log warning if preservation fails
  
  // Replace backend
  replacement = replaceBackend(context, stale.pid)
  if replacement fails:
    rollbackFromBackup(context)
    wait exponentialBackoff(attempt)
    continue
  
  // Verify health
  verification = verifyBackendHealth(context)
  if verification fails:
    rollbackFromBackup(context)
    wait exponentialBackoff(attempt)
    continue
  
  // Success
  return { success: true, attempts: attempt }

// Max attempts exceeded
return { 
  success: false, 
  attempts: MAX_RECOVERY_ATTEMPTS,
  error: 'Failed after N attempts' 
}
```

**Exponential Backoff**:
- Attempt 1→2: Wait 2000ms (2^1 × 1000)
- Attempt 2→3: Wait 4000ms (2^2 × 1000)
- Attempt 3: Final attempt, no backoff needed

**Outputs**:
```javascript
{
  success: boolean,
  attempts: number,
  error?: string
}
```

---

## Error Cases and Recovery

| Scenario | Detection | Action | Rollback |
|----------|-----------|--------|----------|
| No backend running | `null` returned | Success, no action needed | N/A |
| Backend healthy (correct HEAD) | `null` returned | Success, no action needed | N/A |
| Backend stale (wrong HEAD) | PID + old HEAD detected | Preserve → Replace → Verify | On failure |
| Preservation fails | Partial backup created | Continue with replacement | Available partial |
| Replacement fails (port timeout) | Error from `replaceBackend()` | Rollback from backup | Full restore |
| Verification fails (health check) | Wrong source head | Rollback from backup | Full restore |
| All 3 attempts fail | N/A | Return failure status | Last backup preserved |

---

## Test Coverage

### Unit Tests (in `permanentBackendRecoveryV1.test.mjs`)

**Detection Scenarios**:
- ✅ No backend listening → returns `null`
- ✅ Stale backend detected → returns PID + HEAD info
- ✅ Healthy backend → returns `null`

**Preservation Scenarios**:
- ✅ Full preservation (both files exist)
- ✅ Partial preservation (only mission queue exists)
- ✅ Empty preservation (no files to backup)

**Verification Scenarios**:
- ✅ Healthy backend with matching source head
- ✅ Missing source head in health response → failure
- ✅ Connection failure → failure with error message

**Recovery Flow Scenarios**:
- ✅ Success on first attempt (no stale backend)
- ✅ Retry after replacement failure
- ✅ Max attempts exceeded → bounded failure

### Integration Test Fixtures

Test would require mock server simulating:
- Stale backend responding with old HEAD
- Health endpoint returning various states
- Port binding/unbinding simulation

---

## Schema Version Contract

**Schema**: `stephanos.permanent-backend-recovery.v1`  
**Versioning**: Major version changes for breaking API changes  
**Current Version**: 1 (initial implementation)

**Backward Compatibility**:
- Adding new backup files is compatible (preservation handles missing files gracefully)
- Changing port number requires schema bump (hardcoded in constant)
- Modifying health endpoint structure requires schema bump (verification assumes current format)

---

## Security Considerations

1. **No external network access**: All operations are local (`localhost:8787`)
2. **Process termination uses safe commands**: `taskkill` with PID verification
3. **Backup files use deterministic naming**: No path injection risk
4. **No privilege escalation**: Runs with same permissions as parent process

---

## Performance Characteristics

| Operation | Typical Duration | Worst Case |
|-----------|------------------|------------|
| Detection | < 100ms | 5 seconds (health check timeout) |
| Preservation | < 10ms | 100ms (file I/O) |
| Replacement | 2-4 seconds | 4+ seconds (port release timeout) |
| Verification | 2.1 seconds | 12.1 seconds (startup + timeout) |
| Full recovery | < 3 seconds | ~20 seconds (max attempts × timeouts) |

---

## Future Improvements

- [ ] Add metrics collection (recovery attempt count, success rate)
- [ ] Support multiple backend ports (current: hardcoded 8787)
- [ ] Graceful degradation for partial failures (e.g., preserve only critical state)
- [ ] Integration with telemetry system for alerting on repeated failures

---

## Related Documents

- P0.1: Source Mutation Lease Authority (docs/p01-source-mutation-lease-commissioning.md)
- P0.3: Gateway Recovery Mechanism (PR #3580)
- AGENTS.md - Architecture canon (preservation of truth boundaries)
- PR #3577 - Runtime classification repair
