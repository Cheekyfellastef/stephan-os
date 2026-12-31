import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { test, expect } from '@playwright/test';
import { evaluateBrowserProofResult } from '../../scripts/browser-proof-runner.mjs';

// Execute the actual production page.evaluate callback in Chromium's DOM. Do
// not duplicate its selectors or manufacture a precomputed checks object.
const runner = readFileSync(new URL('../../scripts/browser-proof-runner.mjs', import.meta.url), 'utf8');
const collectorMatches = [...runner.matchAll(/const checks = await page\.evaluate\((\(\) => \{[\s\S]*?\r?\n    \})\);(?=\r?\n    if \(expectedDistFingerprint\))/g)];
assert.equal(collectorMatches.length, 1, 'the actual browser proof DOM callback must be uniquely identified');
const collectDomChecks = new Script(`(${collectorMatches[0][1]})`).runInNewContext();

// Derive the label/value structure from the real UI source, so this regression
// cannot silently assume the test-id belongs to the value instead of its LI.
const cockpit = readFileSync(new URL('../../stephanos-ui/src/components/CockpitPanel.jsx', import.meta.url), 'utf8');
const fieldMarkup = cockpit.match(/<li\b[^>]*data-testid="operator-proof-concierge-next-proof"[^>]*>[\s\S]*?<\/li>/)?.[0];
assert.ok(fieldMarkup?.includes('<span>Next proof</span><strong>{operatorProofConcierge.nextProof}</strong>'));

function fixture(value = 'browser-proof-checklist', { legacy = false, missingStrong = false, missingCard = false, contradiction = false } = {}) {
  let field = fieldMarkup.replace('className=', 'class=').replace('{operatorProofConcierge.nextProof}', value);
  if (legacy) field = field.replace(' data-testid="operator-proof-concierge-next-proof"', '');
  if (missingStrong) field = field.replace(/<strong>[\s\S]*?<\/strong>/, '');
  const card = `<section ${legacy ? '' : 'data-testid="operator-proof-concierge"'} data-proof-concierge-instance="yes"
    data-proof-concierge-next-proof-rendered="browser-proof-checklist"
    data-proof-concierge-initial-render-next-proof="browser-proof-checklist"
    data-proof-concierge-post-hydration-current-dom-next-proof="browser-proof-checklist"
    data-proof-concierge-render-input-proof-state-contradiction-detected="${contradiction ? 'yes' : 'no'}">
      <ul>${field}</ul><button data-testid="operator-proof-concierge-primary-copy">Copy browser proof checklist</button>
    </section>`;
  return `<!doctype html><html><body>${missingCard ? '' : card}
    <footer class="runtime-diagnostic">Git commit: ${'a'.repeat(40)}\nBuild: 2026-12-01T00:00:00Z</footer>
    <p>Clone parity PASS</p></body></html>`;
}

async function observe(page, value, options) {
  await page.setContent(fixture(value, options));
  return page.evaluate(collectDomChecks);
}

test('collector reads the actual Cockpit LI strong value without its Next proof label', async ({ page }) => {
  const checks = await observe(page);
  await expect(page.getByTestId('operator-proof-concierge-next-proof')).toHaveText('Next proofbrowser-proof-checklist');
  expect(checks.proofConciergeDomNextProof).toBe('browser-proof-checklist');
  expect(checks.proofConciergeDomNextProofMatches).toBe(true);
  const verdict = evaluateBrowserProofResult({ browserAutomationAvailable: true, checks: { ...checks, consoleErrorCount: 0 } });
  expect(verdict.accepted).toBe(true);
  expect(verdict.mergeReady).toBe(true);
});

test('collector retains the supported legacy field and card selectors', async ({ page }) => {
  const checks = await observe(page, 'browser-proof-checklist', { legacy: true });
  expect(checks.proofConciergeDomNextProof).toBe('browser-proof-checklist');
  expect(checks.proofConciergeDomNextProofMatches).toBe(true);
});

for (const value of ['build-proof', '', '   ']) {
  test(`projection metadata cannot rescue a ${JSON.stringify(value)} DOM value`, async ({ page }) => {
    for (const legacy of [true, false]) {
      const checks = await observe(page, value, { legacy });
      expect(checks.proofConciergeDomNextProof).toBe(value.trim());
      expect(checks.proofConciergeDomNextProofMatches).toBe(false);
      const verdict = evaluateBrowserProofResult({ browserAutomationAvailable: true, checks: { ...checks, consoleErrorCount: 0 } });
      expect(verdict.mergeReady).toBe(false);
      expect(verdict.blocking).toContain('Proof Concierge DOM next proof is not browser-proof-checklist');
    }
  });
}

test('missing displayed value stays unproven despite a valid rendered metadata attribute', async ({ page }) => {
  for (const legacy of [true, false]) {
    const checks = await observe(page, 'browser-proof-checklist', { legacy, missingStrong: true });
    expect(checks.proofConciergeDomNextProof).toBe('');
    expect(checks.proofConciergeDomNextProofMatches).toBe(false);
  }
});

test('missing concierge card stays unproven', async ({ page }) => {
  const checks = await observe(page, 'browser-proof-checklist', { missingCard: true });
  expect(checks.proofConciergeDomNextProof).toBe('');
  expect(checks.proofConciergeDomNextProofMatches).toBe(false);
  expect(checks.proofConciergePrimaryButtonPresent).toBe(false);
});

test('a correct value does not mask contradiction or console-error merge blockers', async ({ page }) => {
  const checks = await observe(page, 'browser-proof-checklist', { contradiction: true });
  expect(checks.proofConciergeDomNextProofMatches).toBe(true);
  expect(checks.proofConciergeVisibleDriftClear).toBe(false);
  const verdict = evaluateBrowserProofResult({ browserAutomationAvailable: true, checks: { ...checks, consoleErrorCount: 1 } });
  expect(verdict.mergeReady).toBe(false);
  expect(verdict.blocking).toContain('console error count 1');
});
