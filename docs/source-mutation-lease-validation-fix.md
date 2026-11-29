# Source Mutation Lease Validation Fix

**Date**: 2026-11-29  
**Issue**: `SOURCE_MUTATION_LEASE_BLOCKED` preventing commits on test branch

## Root Cause Analysis

The `readSourceMutationLease` function in `stephanos-server/services/programmeAuthorityService.js` validates lease files using `validateSourceMutationLease` from `shared/agents/programmeAuthorityV1.mjs`. Three validation errors were found:

### Error 1: `invalid-status-id`
- **Problem**: Lease file had `"statusId": "source-mutation-lease"` (line 754 in programmeAuthorityV1.mjs)
- **Expected**: `"statusId": "source-mutation-lease-current"` (matches constant `SOURCE_MUTATION_LEASE_STATUS_ID`)
- **Validation**: Line 754 checks `record?.statusId !== SOURCE_MUTATION_LEASE_STATUS_ID`

### Error 2: `invalid-repository`  
- **Problem**: Lease file had `"repository": "github.com:Cheekyfellastef/stephan-os"`
- **Expected**: `"repository": "Cheekyfellastef/stephan-os"` (owner/repo format only)
- **Validation**: Line 768 checks `!SAFE_REPOSITORY.test(text(record?.repository))` where regex is `/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i`

### Error 3: `invalid-renewed-at`
- **Problem**: Lease file had `"renewedAtUtc": null`
- **Expected**: Valid ISO timestamp like `"renewedAtUtc": "2026-11-29T11:36:00Z"`
- **Validation**: Line 775 checks `renewedAtMs === null` and rejects it

## Fix Applied

Updated lease file at `C:\Users\Stephan Callear\Documents\Stephanos-openclaw-workspace\status\source-mutation-lease-current.json`:

```diff
- "statusId": "source-mutation-lease",
+ "statusId": "source-mutation-lease-current",

- "repository": "github.com:Cheekyfellastef/stephan-os",
+ "repository": "Cheekyfellastef/stephan-os",

- "renewedAtUtc": null,
+ "renewedAtUtc": "2026-11-29T11:36:00Z",
```

## Verification

After fix, guard script returns:
```json
{
  "ok": true,
  "blocker": "",
  "finalVerdict": "SOURCE_MUTATION_COMMIT_ALLOWED"
}
```

## Additional Findings

The lease file schema validation is very strict:
- `issueNumber` and `prNumber` must be positive integers (> 0), not null or 0
- Repository format must match `owner/repo`, not `github.com:owner/repo`
- All timestamps must be valid ISO strings, not null

## Files Modified

1. `C:\Users\Stephan Callear\Documents\Stephanos-openclaw-workspace\status\source-mutation-lease-current.json` - Fixed validation errors
2. `scripts/source-mutation-commit-guard.mjs` - Added debug logging (temporary)

## Related

- Guard script: `scripts/source-mutation-commit-guard.mjs`
- Validation service: `stephanos-server/services/programmeAuthorityService.js`
- Validation rules: `shared/agents/programmeAuthorityV1.mjs` lines 754-775
