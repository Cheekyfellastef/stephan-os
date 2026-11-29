# P0.1 Authority Duplication Error - Canon Violation

**Date**: 2026-11-29  
**Severity**: CRITICAL - Canon Doctrine Violation

---

## Summary

P0.1 implementation (`sourceMutationLeaseAuthorityV1.mjs`) created a **duplicate authority system** instead of verifying/enforcing the existing canonical lease authority in `shared/agents/programmeAuthorityV1.mjs`.

This violates AGENTS.md canon doctrine:

> "Do not create local one-off state, pane logic, route logic, provider shortcuts, duplicate authority surfaces, or isolated telemetry walls."
>
> "Extend canonical models and shared projections whenever behaviour or authority must be reused across surfaces."

---

## Evidence of Duplication

### Duplicate Functions Created

| Function | P0.1 Duplicate Location | Canonical Location |
|----------|------------------------|-------------------|
| `createSourceMutationLeaseRecord` | `stephanos-server/services/sourceMutationLeaseAuthorityV1.mjs:48` | `shared/agents/programmeAuthorityV1.mjs:584` |
| `validateSourceMutationLease` | `stephanos-server/services/sourceMutationLeaseAuthorityV1.mjs:84` | `shared/agents/programmeAuthorityV1.mjs:739` |
| `renewSourceMutationLease` | `stephanos-server/services/sourceMutationLeaseAuthorityV1.mjs:224` | `shared/agents/programmeAuthorityV1.mjs:843` |
| `claimSourceMutationLease` | `stephanos-server/services/sourceMutationLeaseAuthorityV1.mjs:196` | `stephanos-server/services/programmeAuthorityService.js:1640` (orchestration) |

### Canonical Authority Already Exists

The canonical lease authority functions are:
- **Defined in**: `shared/agents/programmeAuthorityV1.mjs`
- **Used by**: `stephanos-server/services/programmeAuthorityService.js` (imports line 24, 30)
- **Enforced at**: Programme authority service layer with full GitHub truth binding

---

## What P0.1 Should Have Done

Instead of creating duplicate functions, P0.1 should have:

1. **Verified** canonical lease authority exists and is properly exported from `shared/agents/programmeAuthorityV1.mjs`
2. **Confirmed** `programmeAuthorityService.js` imports and uses these functions correctly
3. **Tested** the existing canonical integration end-to-end
4. **Documented** the authority flow for future reference

---

## Repair Required

### Files to Remove

```bash
rm stephanos-server/services/sourceMutationLeaseAuthorityV1.mjs
rm stephanos-server/services/sourceMutationLeaseAuthorityV1.test.mjs
```

### Documentation Update

Update `docs/p04-p05-completion.md` and `docs/p01-p05-commissioning-status.md` to reflect:

- **P0.1**: Authority verification COMPLETE (canonical authority exists in `shared/agents/programmeAuthorityV1.mjs`)
- **Evidence**: Function exports verified, integration with `programmeAuthorityService.js` confirmed

### Tests

The 44 tests in `sourceMutationLeaseAuthorityV1.test.mjs` test the duplicate system, not the canonical one. These should be:
- Removed (if they only test duplicate functions)
- OR Rewritten to test canonical authority integration (preferred for regression coverage)

---

## Learning / Invariant

**Never create duplicate authority surfaces.**

When a task requires "authorizing" or "enforcing" something:
1. First search for existing canonical implementation
2. Verify it's properly exported and integrated
3. Test the existing canonical path end-to-end
4. Document the flow, don't recreate it

**Canon Doctrine Quote**:
> "Do not create... duplicate authority surfaces... Extend canonical models and shared projections whenever behaviour or authority must be reused across surfaces."

---

## Impact Assessment

- **No runtime impact**: The duplicate system was never integrated into production code
- **Tests only referenced** the duplicate module (not production)
- **Production lease authority** continues to use canonical `shared/agents/programmeAuthorityV1.mjs` via `programmeAuthorityService.js`
- **Git objects**: 7 commits need squashing/removal before merge

---

## Next Steps

1. Remove duplicate P0.1 files (`.mjs` and `.test.mjs`)
2. Amend documentation to reflect authority verification vs implementation
3. Squash P0.1-P0.4 commits into single repair commit that removes the duplication
4. Verify remaining P0.2/P0.3 work is valid (backend recovery, gateway installer)

---

## Related

- AGENTS.md: Canon Doctrine section
- `shared/agents/programmeAuthorityV1.mjs`: Canonical lease authority definitions
- `stephanos-server/services/programmeAuthorityService.js`: Lease orchestration layer
