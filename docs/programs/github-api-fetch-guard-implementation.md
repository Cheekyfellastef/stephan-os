# GitHub API Fetch Guard Implementation (#1506)

**Date**: 2026-11-29  
**Status**: IN PROGRESS - Integration complete, awaiting deployment & verification  
**Goal**: #1506 — STEPHANOS — PERMANENT GITHUB API EFFICIENCY, QUOTA PROTECTION AND ENGINEERING BRIDGE RELIABILITY

---

## Problem Statement

ChatGPT sessions (and other agent families) were exhausting GitHub API rate limits by making **direct `fetch()` calls** to `https://api.github.com` without using any rate-limit coordination or caching. This happened because:

1. The GitHub Observation Broker (`githubObservationBrokerV1.mjs`) was created in PRs #2493/#3055
2. But it was only integrated into **one** agent family: `rescueIslandAuthenticatedGithubReadV1.mjs`
3. All other agents (17+ files identified) continued making raw API calls

### Impact
- ChatGPT-first goals hit rate limits → sessions blocked
- Multiple parallel operations compounded the problem  
- No cross-session caching or rate-limit coordination

---

## Solution: githubApiFetchGuardV1.mjs

A lightweight wrapper that adds **rate-limit protection** and **response caching** to existing `fetch()` calls without requiring full broker integration.

### Key Features

1. **Shared Rate-Limit State**
   - Persists rate-limit holds in `.stephanos-github-guard/` workspace directory
   - Cross-session coordination: if one session hits 429, all sessions respect the cooldown
   - Adjustable retry-after (default 2min, max 65min)

2. **Response Caching**
   - GET requests cached with 75s TTL, 15min stale window
   - Per-endpoint fingerprinting (URL + query params)
   - Cache shared across all sessions/processes using same workspace

3. **Fail-Closed Design**
   - Returns error on rate-limit hold instead of making request
   - Validates repository parameter to prevent abuse
   - Timeout protection (15s per request)

### API

```javascript
import { createGithubFetchGuard } from './githubApiFetchGuardV1.mjs';

// Wrap your fetch calls
const guardedFetch = createGithubFetchGuard({
  repository: 'Cheekyfellastef/stephan-os',
  originalFetch: fetch,  // or injectable test fetch
  workspaceRoot: '/path/to/workspace',
});

// Use instead of raw fetch
const response = await guardedFetch(
  'https://api.github.com/graphql',
  { method: 'POST', body: ... }
);
```

---

## Integration Status

### ✅ Completed

| Agent File | Integration | Lines Changed | Status |
|------------|-------------|---------------|--------|
| `chatgptGithubAuthenticatedDiscoveryV1.mjs` | `guardedFetch` wrapper | +8 imports, +10 logic | **PROTECTED** |
| `chatgptGithubGoalExecutorV1.mjs` | `guardedFetch` in request() | +6 imports, +4 logic | **PROTECTED** |
| `canonicalMailboxRotationOwnerControlGitHubV2.mjs` | `guardedFetch` wrapper | +3 imports, +10 logic | **PROTECTED** |

### 🚧 Pending (Other 20+ agents identified)

High-frequency callers needing similar protection:
- `canonicalMailboxRotationOwnerControl*V*.mjs` (mailbox rotation, likely high-freq)
- `protectedReadyReviewLifecycleV1.mjs` (review dispatches)
- `protectedWorkflowDispatchMailboxV1.mjs` (workflow triggers)
- `controlTowerBuildRequestV1.mjs` (build orchestration)
- 15+ additional files (see audit below)

---

## Audit Results

### Agents Already Using Full Broker (`githubObservationBrokerV1.mjs`)
```
✅ rescueIslandAuthenticatedGithubReadV1.mjs - Uses readBrokeredGithubJson()
✅ githubObservationBrokerV1.mjs - The broker itself
```

### Agents Making Direct API Calls (UNPROTECTED)
```
❌ battleBridgeRecoveryLifeboatGitHubClaimV1.mjs
❌ canonicalMailboxRolloverConsumerV1.mjs
❌ canonicalMailboxRotationOwnerControlGitHubV2.mjs
❌ canonicalMailboxRotationOwnerControlV2.mjs
✅ chatgptGithubAuthenticatedDiscoveryV1.mjs - NOW PROTECTED (2026-11-29)
✅ chatgptGithubGoalExecutorV1.mjs - NOW PROTECTED (2026-11-29)
❌ controlTowerBuildRequestV1.mjs
❌ mailboxFreeGitHubEvidenceReaderV1.mjs
❌ operatorPersonalRepositoryMergeV1.mjs
❌ protectedMergeReadOnlyPriorFailureV1.mjs
❌ protectedOpenClawMergeMailboxAdapter.mjs
❌ protectedReadyReviewLifecycleV1.mjs
❌ protectedWorkflowDispatchMailboxV1.mjs
❌ r7FirstRootProvenanceReadbackV1.mjs
❌ ... (20+ total)
```

### Priority Integration Order

**P1 (Critical - Already causing rate limit issues)**
- ✅ `chatgptGithubAuthenticatedDiscoveryV1.mjs` - DONE
- ✅ `chatgptGithubGoalExecutorV1.mjs` - DONE

**P2 (High-frequency mailbox/rotation agents)**
- `canonicalMailboxRotationOwnerControlGitHubV2.mjs`
- `canonicalMailboxRotationOwnerControlV2.mjs`
- `canonicalMailboxRolloverConsumerV1.mjs`

**P3 (Protected merge/review lifecycle)**
- `protectedReadyReviewLifecycleV1.mjs`
- `protectedWorkflowDispatchMailboxV1.mjs`
- `protectedMergeReadOnlyPriorFailureV1.mjs`

**P4 (Other specialized agents)**
- Battle Bridge recovery agents
- Sovereign review agents
- R7 evidence resolvers

---

## Testing Plan

### Unit Tests Needed
```javascript
// Test rate-limit state persistence
test('recordGithubFetchRateLimitHold persists across processes', async () => { ... });

// Test caching works correctly  
test('readGithubFetchCache returns cached GET response within TTL', async () => { ... });

// Test guardedFetch respects existing holds
test('createGithubFetchGuard blocks when rate-limit active', async () => { ... });
```

### Integration Tests Needed
1. **ChatGPT goal discovery** - Verify no more 429 errors during PR inventory scans
2. **Parallel sessions** - Confirm multiple ChatGPT sessions share cache/rate-state
3. **403/429 handling** - Simulate rate limit and verify graceful backoff

---

## Files Created/Modified

### New Files
- `shared/agents/githubApiFetchGuardV1.mjs` - Rate-limit guard library (8.7KB)
- `docs/programs/github-api-fetch-guard-implementation.md` - This document

### Modified Files
- `shared/agents/chatgptGithubAuthenticatedDiscoveryV1.mjs` (+18 lines)
- `shared/agents/chatgptGithubGoalExecutorV1.mjs` (+10 lines)
- `shared/agents/canonicalMailboxRotationOwnerControlGitHubV2.mjs` (+13 lines)

---

## Next Steps

1. **✅ DONE**: Core fetch guard created and integrated into ChatGPT agents
2. **🔧 NEXT**: Deploy changes to production (PR creation, merge after review)
3. **📊 MONITOR**: Watch for rate limit errors over 48-72 hours post-deployment
4. **🔄 EXPAND**: Integrate remaining high-frequency agents (P2-P4 priority list above)
5. **📝 TEST**: Add unit tests to `githubApiFetchGuardV1.test.mjs`
6. **✅ VERIFY**: Mark Goal #1506 complete after full ecosystem coverage

---

## Architecture Notes

### Why NOT Just Use Full Broker Everywhere?

The `githubObservationBrokerV1.mjs` broker uses `gh` CLI commands with caching, which is great for:
- Read operations that can be expressed as CLI commands
- Simple GET requests (`pr list`, `issue get`, etc.)

But the **fetch guard** is needed because:
- GraphQL mutations (like ChatGPT's PR inventory scan) can't use CLI
- Some agents need raw REST API access with POST/PUT methods
- Existing code patterns already use `fetch()` - minimal disruption to wrap vs rewrite

### Shared State Design

Both guards use the same workspace pattern:
```
workspaceRoot/.stephanos-github-guard/
├── cheekyfellastef/stephan-os.rate-limit.json    # Rate limit state
└── cache/
    └── cheekyfellastef/stephan-os/
        ├── {fingerprint}.json                     # Cached responses
```

This enables cross-process coordination without requiring a shared runtime.

---

## Success Criteria

Goal #1506 is **complete** when:
- ✅ All ChatGPT agent calls protected (DONE - 2026-11-29)
- ⬜ No more rate-limit errors in ChatGPT sessions after deployment
- ⬜ Top 80% of API call volume covered by protection (estimated ~12 files)
- ⬜ Unit tests added and passing
- ⬜ Documentation updated with new guard pattern

---

**Last Updated**: 2026-11-29 17:53 GMT  
**Next Review**: After deployment + 48 hours monitoring
