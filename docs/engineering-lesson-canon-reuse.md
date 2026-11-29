# Engineering Lesson: Discover and Reuse Canonical Mechanisms

**Date**: 2026-11-29  
**Lesson ID**: `ENGINEERING-LESSON-CANON-REUSE-V1`  
**Trigger**: P0.1 authority duplication error (PR #3580 canon repair)

---

## The Error

When implementing P0.1 source mutation lease authority, a new module `sourceMutationLeaseAuthorityV1.mjs` was created containing 44 tests and comprehensive validation logic. However, **identical functionality already existed** in the canonical module `shared/agents/programmeAuthorityV1.mjs`:

| Duplicate Function (P0.1) | Canonical Location | Line |
|---------------------------|-------------------|------|
| `createSourceMutationLeaseRecord()` | `shared/agents/programmeAuthorityV1.mjs` | 584 |
| `validateSourceMutationLease()` | `shared/agents/programmeAuthorityV1.mjs` | 739 |
| `renewSourceMutationLeaseRecord()` | `shared/agents/programmeAuthorityV1.mjs` | 843 |

### Canon Doctrine Violation

AGENTS.md explicitly states:

> "Do not create local one-off state, pane logic, route logic, provider shortcuts, **duplicate authority surfaces**, or isolated telemetry walls."
>
> "**Extend canonical models and shared projections whenever behaviour or authority must be reused across surfaces.**"

### Impact

- **Duplicate code**: 400+ lines of duplicate implementation created then removed
- **Confused documentation**: Commissioning docs incorrectly claimed "new implementation" instead of verification
- **Review overhead**: Time spent reviewing non-existent new functionality
- **Merge delay**: Canon repair commit required before PR could proceed

---

## Correct Procedure

### Before Creating New Implementations

1. **Search canonical locations first**:
   ```bash
   # Search for existing implementations by function name or concept
   git grep -E "function (create|validate|renew).*lease" shared/agents/
   git grep -E "export.*Lease" shared/agents/*.mjs
   ```

2. **Check programmeAuthorityService.js** (orchestration layer):
   - Review imports at top of file
   - Identify which canonical functions are already used
   - Verify integration points in orchestration code

3. **Read module exports**:
   ```bash
   git show HEAD:shared/agents/programmeAuthorityV1.mjs | Select-String "^export function"
   ```

4. **Verify existing tests cover requirements**:
   - Check if canonical module has adequate test coverage
   - Review integration tests in `programmeAuthorityService.test.mjs`

### If Canonical Exists, Do This

✅ **Document the verification** (not implementation)  
✅ **Reference exact line numbers** in canonical module  
✅ **Update commissioning docs** to reflect discovery/verification  
✅ **Remove any duplicate code** before merge  

### If Canonical Does NOT Exist, Then Create

✅ **First check if it should extend existing module**  
✅ **If truly new**, place in appropriate `shared/` directory  
✅ **Add comprehensive tests** covering all edge cases  
✅ **Document the authority surface** with clear ownership  

---

## Detection Strategies

### Search by Concept
```bash
# Lease-related functions
git grep -i "lease" shared/agents/*.mjs | Select-String "export function"

# Authority/validation patterns
git grep -E "(Authority|Guard|Lease)" stephanos-server/services/*.mjs
```

### Check Imports in Orchestration Layer
```bash
# What does programmeAuthorityService.js import?
head -100 stephanos-server/services/programmeAuthorityService.js
```

### Verify No Duplicate Exports
```bash
# List all exports by keyword across the codebase
git grep "^export.*function.*lease" -- '*.mjs' | Sort-Object Value
```

---

## Signs You're About to Duplicate

⚠️ **New module** with similar function names to existing `shared/agents/*.mjs` files  
⚠️ **"Authority"** or **"Guard"** in new module name when orchestration already exists  
⚠️ **Validation logic** that mirrors existing patterns  
⚠️ **Tests written before verifying** canonical implementation existence  

---

## Recovery Procedure (When Duplication Discovered)

1. **Stop all work** on duplicate module
2. **Search thoroughly** for canonical implementation:
   - Check `shared/agents/*.mjs` directories
   - Review orchestration service imports
   - Search git history for similar function names

3. **If canonical found**:
   - Delete duplicate files
   - Document the error (create analysis doc)
   - Update commissioning docs to reflect verification instead of implementation
   - Amend PR description if already created

4. **If truly new**:
   - Verify it doesn't extend existing modules
   - Place in appropriate `shared/` location
   - Add comprehensive tests

---

## Related Canon Doctrine

From AGENTS.md:

- **Architecture canon (must preserve)**: "Keep provider intent/selected/executable/actual truths distinct"
- **Canonical-adapter doctrine**: "Do not create... duplicate authority surfaces"
- **Ignition + convergence direction**: "Prefer the smallest **systemic** correction, not the smallest textual patch"
- **Professionalisation clause**: "Every programme goal must preserve or improve production-grade reliability, maintainability, operator trust, and reusable capability"

---

## Evidence of This Lesson

- **Commit**: `862d40dc8` - canon-repair(P0.1): remove duplicate authority system
- **Error doc**: `docs/p01-authority-duplication-error.md`
- **PR**: #3580 - Recovery mechanisms with canon repair applied
- **Canonical location**: `shared/agents/programmeAuthorityV1.mjs` (lines 584, 739, 843)

---

## Standing Constraint

**ALWAYS SEARCH BEFORE CREATING**. If you find yourself writing a new module:

1. First ask: "Does this extend existing canonical code?"
2. Search for it using function names or concepts
3. Check orchestration services for similar functionality
4. Only create if genuinely new and properly scoped

**NO RECEIPT = NO CLAIM**. You must verify canonical existence before claiming something is new.
