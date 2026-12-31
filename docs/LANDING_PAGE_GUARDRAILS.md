# Landing Page Protection Guardrails

> **Qualification — 2026-12-02:** Completion labels, pass counts, service state, and
> verification claims below are historical reports from 2026-12-01. Their scope
> was limited and they have not been requalified for the current revision.
> Source corrections are under review. This document does not establish
> current-head native adoption, runtime commissioning, or complete browser/Quest
> behavior. Use the existing PR's final exact-head evidence for current results
> and the existing native owner's guarded workflow for status and commissioning.
> Historical reports do not authorize service replacement or reuse of old PIDs.

**Historical report follows; its completion labels are not a current readiness receipt.**

## Purpose

The Stephanos landing page is **critical operational infrastructure**. All development work must preserve launcher functionality. These guardrails prevent regressions from reaching production or breaking local development.

---

## Rule 1: Pre-Commit Validation Mandatory

**Before ANY commit to launcher-critical files:**

```bash
# Run validation
pwsh -ExecutionPolicy Bypass -File "scripts/check-landing-page-simple.ps1"

# OR (comprehensive check)
node scripts/validate-landing-page.mjs
```

**Validation must pass before proceeding.** Do not work around failures by commenting out code or deleting functionality.

---

## Rule 2: Critical Files Protection

These files require validation before modification:

| File | Purpose | Risk Level |
|------|---------|------------|
| `main.js` | Launcher entry point | CRITICAL |
| `modules/command-deck/command-deck.js` | Tile rendering & launch routing | CRITICAL |
| `system/apps/app_discovery.js` | Application registry discovery | CRITICAL |
| `shared/runtime/launcherTileLayout.mjs` | Layout orchestration | HIGH |
| `shared/runtime/stephanosLocalUrls.mjs` | URL construction | HIGH |
| `shared/runtime/tileContextRegistry.mjs` | Tile context management | HIGH |

**Modification of CRITICAL files requires:**
1. Syntax validation pass (`node --check <file>`)
2. No duplicate imports (search existing imports first)
3. Functional test (page loads without console errors)

---

## Rule 3: HTTP 200 ≠ Working Page

**Browser execution verification is required for any change affecting:**
- Launcher shell (`index.html`, `main.js`)
- Command deck or tile rendering
- Import structures in critical files
- Shared runtime modules

**Verification steps:**
1. Open browser to `http://localhost:4173/`
2. Check DevTools Console (F12) for errors
3. Verify boot screen disappears and landing page renders
4. Confirm at least 3 project tiles visible
5. Test that clicking a tile navigates correctly

**HTTP 200 from server does NOT prove JavaScript executes without errors.**

---

## Rule 4: Import Discipline

**When adding imports to critical files:**

1. **Search first:** Check if module is already imported
   ```bash
   grep -n "from.*[your-module]" <file>
   ```

2. **Consolidate:** Add to existing import rather than creating duplicate
   ```javascript
   // ❌ WRONG: Duplicate import
   import { funcA } from './module.mjs';
   import { funcB } from './module.mjs';  // ERROR

   // ✅ CORRECT: Consolidated
   import { funcA, funcB } from './module.mjs';
   ```

3. **Validate:** Run `node --check` immediately after changes

---

## Rule 5: No Silent Degradation

**Changes must not:**
- Remove working functionality without explicit operator approval
- Comment out code as a "temporary fix" (commit it or don't)
- Hide errors in try-catch blocks without logging
- Reduce visibility of operational state

**Exception:** Removing broken/unused code after:
1. Verification it's not actively used
2. Backup creation (`cp file.js file.js.backup`)
3. Testing confirms no regression

---

## Rule 6: Automated Guardrails Integration

### Pre-Commit Hook (Recommended)

Add to `.git/hooks/pre-commit`:

```bash
#!/bin/bash
echo "Running landing page validation..."
pwsh -ExecutionPolicy Bypass -File "scripts/check-landing-page-simple.ps1"
if [ $? -ne 0 ]; then
    echo "❌ Landing page validation failed"
    echo "Fix errors before committing"
    exit 1
fi
echo "✅ Validation passed"
```

Make executable: `chmod +x .git/hooks/pre-commit`

### CI Pipeline (Required for Publication)

GitHub Actions workflow must include:
```yaml
- name: Validate Landing Page
  run: pwsh -ExecutionPolicy Bypass -File "scripts/check-landing-page-simple.ps1"

- name: Check Syntax All Critical Files
  run: node scripts/validate-landing-page.mjs
```

### Browser Test (Future Requirement)

Add Playwright/Puppeteer test to verify:
```javascript
// Pseudo-code for browser validation
await page.goto('http://localhost:4173/');
const errors = await page.evaluate(() => window.consoleErrors || []);
expect(errors.length).toBe(0);
const tiles = await page.$$eval('#project-registry .app-tile', tiles => tiles.length);
expect(tiles).toBeGreaterThanOrEqual(3);
```

---

## Rule 7: Regression Detection

**If landing page breaks:**

1. **Do not force-push or create duplicate PRs**
2. **Identify the change:** Use `git diff HEAD` to find what changed
3. **Create backup:** Copy affected files before modification
4. **Apply minimal fix:** Remove only the problematic code
5. **Restore intentionally removed features:** If working functionality was deleted, restore it from git history
6. **Validate fix:** Run all checks, test in browser
7. **Document:** Add to incident documentation

---

## Rule 8: Evidence Requirements

**Publication requires:**
- ✅ Validation script passes (exit code 0)
- ✅ Browser loads without console errors
- ✅ Server health endpoint responds OK (`/__stephanos/health`)
- ✅ No uncommitted changes in critical files after validation

**All evidence must be present in PR description or commit message.**

---

## Rule 9: Operator Notification

**Break the launcher = notify operator immediately:**
- Do not hide failures
- Do not silently rollback
- Do not create workarounds without disclosure
- Document what happened and why

**The operator is the final escalation point, not the first line of defense.**

---

## Rule 10: No Local Workarounds for Canonical Problems

**Do not:**
- Modify `gateway.bind` without explicit approval
- Create duplicate authority surfaces (second launchers, alternate entry points)
- Patch generated files (`dist/`, `apps/stephanos/dist/`)
- Bypass validation by changing file locations

**Use canonical paths and approved tools only.**

---

## Quick Reference: Before Modifying Launcher Code

```bash
# 1. Check current state
pwsh -ExecutionPolicy Bypass -File "scripts/check-landing-page-simple.ps1"

# 2. Make your changes in IDE/editor

# 3. Syntax check
node --check <modified-file>

# 4. Full validation again
pwsh -ExecutionPolicy Bypass -File "scripts/check-landing-page-simple.ps1"

# 5. Browser test (manual)
# Open http://localhost:4173/ and verify:
#   - No boot screen hang
#   - Project tiles visible
#   - Console has no errors

# 6. Commit if all pass
```

---

## Incident Reference

See `docs/incidents/2026-12-01-landing-page-regression.md` for the incident that established these guardrails.

---

## Enforcement

**These guardrails apply to:**
- All OpenClaw agents
- All development sessions
- All CI/CD pipelines
- All publication workflows

**Violation consequences:**
- Broken launcher = immediate rollback required
- Repeated violations = elevated review requirement
- Intentional bypass = incident report required

---

**Standing guardrail effective:** 2026-12-01
**Review cycle:** Quarterly or after each regression incident
**Last updated:** 2026-12-01 (post-regression remediation)
