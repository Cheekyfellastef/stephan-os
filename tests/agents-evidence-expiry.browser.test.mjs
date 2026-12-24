import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

// Uses the same existing esbuild dependency as stephanos-ui/src/test/renderHarness.mjs.
// No live service, browser storage, runtime endpoint or contributor data is needed.
const uiRoot = fileURLToPath(new URL('../stephanos-ui/', import.meta.url));
const uiRequire = createRequire(new URL('../stephanos-ui/package.json', import.meta.url));
const { build } = uiRequire('esbuild');
const stageIds = ['admission', 'select', 'claim', 'pickup', 'edit', 'test', 'commit', 'proof', 'merge'];
const blockerTitle = 'Current programme bottleneck: Current blocker fixture';

function syntheticFeed(at) {
  const iso = offset => new Date(at + offset).toISOString();
  return {
    schemaVersion: 'stephanos.shared-workspace-dashboard-feed.v1',
    state: 'ready',
    readOnly: true,
    projection: {
      readOnly: true,
      operatorAttention: { blockers: [] },
      goalBuildConveyorOverview: {
        schemaVersion: 'stephanos.goal-build-conveyor-overview.v1',
        readOnly: true,
        generatedAtUtc: iso(0),
        maxAgeMs: 10000,
        stages: stageIds.map((id, i) => ({
          id, label: 'Stage ' + id, state: i === 0 ? 'PROVEN' : i === 1 ? 'BLOCKED' : 'WAITING',
          ...(i === 0 ? { expiresAtUtc: iso(1000) } : i === 1 ? { expiresAtUtc: iso(2000) } : i === 2 ? {
            operational: { truth: 'CURRENT', label: 'Reported active', observedAtUtc: iso(0), expiresAtUtc: iso(3000) }
          } : {}),
        })),
        bottleneck: {
          gateId: 2, title: 'Current blocker fixture', reason: 'Synthetic only', owner: 'Fixture owner',
          expiresAtUtc: iso(4000),
        },
        queueCounts: { open: 0, eligible: 0 },
        uncertainGoalCount: 0,
        lastReportedBlocker: 'Historical blocker fixture',
      },
    },
  };
}

async function bundleFixture() {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import Canvas from './src/components/AgentsWorkspaceCanvas.jsx';
        let root = createRoot(document.getElementById('fixture'));
        window.setFixture = dashboardFeed => root.render(
          <Canvas view={{agents: [], stats: {}, sourceTruth: 'UNKNOWN'}} dashboardFeed={dashboardFeed} />
        );
        window.unmountFixture = () => root.unmount();
        window.remountFixture = dashboardFeed => {
          root = createRoot(document.getElementById('fixture'));
          window.setFixture(dashboardFeed);
        };
      `,
      resolveDir: uiRoot, loader: 'jsx',
    },
    bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return outputFiles[0].text;
}

test('Agents canvas expires retained evidence at inclusive deadlines without backend refresh', async () => {
  const bundle = await bundleFixture();
  const executablePath = process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel = process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : channel ? { channel } : {}),
  });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const requests = [];
    await context.route('**/*', route => {
      requests.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));

    const epoch = Date.parse('2026-01-01T00:00:00Z');
    await page.clock.install({ time: new Date(epoch) });
    // Pause in the future of installation, then all following timer advances are controlled.
    await page.clock.pauseAt(new Date(epoch + 1000));
    await page.setContent('<div id="fixture"></div>');
    await page.addScriptTag({ content: bundle });
    const at = await page.evaluate(() => Date.now());
    await page.evaluate(feed => window.setFixture(feed), syntheticFeed(at));

    const stage = id => page.locator('[data-programme-stage="' + id + '"]');
    const blocker = page.getByText(blockerTitle, { exact: true });
    await expect(stage('admission')).toContainText('Checkpoint evidenced');
    await expect(stage('select')).toContainText('Blocked checkpoint');
    await expect(stage('claim')).toContainText('Reported active');
    await expect(blocker).toHaveCount(1);

    // A checkpoint remains qualified at the exact expiry and only becomes stale after it.
    await page.clock.runFor(1000);
    await expect(stage('admission')).toContainText('Checkpoint evidenced');
    await page.clock.runFor(1);
    await expect(stage('admission')).toContainText('Stale checkpoint evidence');
    await expect(stage('select')).toContainText('Blocked checkpoint');

    await page.clock.runFor(1000);
    await expect(stage('select')).toContainText('Stale checkpoint evidence');
    await page.clock.runFor(1000);
    await expect(stage('claim')).toContainText('Current evidence unavailable');
    await page.clock.runFor(1000);
    await expect(blocker).toHaveCount(0);
    await expect(page.getByText('Last reported build blocker (historical): Historical blocker fixture', { exact: true })).toHaveCount(1);

    // Fresh feed replaces the expiry schedule. A clock jump without timer advancement
    // models a throttled/suspended tab; focus should immediately catch up.
    const nextAt = await page.evaluate(() => Date.now());
    await page.evaluate(feed => window.setFixture(feed), syntheticFeed(nextAt));
    await expect(stage('admission')).toContainText('Checkpoint evidenced');
    await page.clock.setSystemTime(new Date(nextAt + 4500));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(stage('admission')).toContainText('Stale checkpoint evidence');
    await expect(blocker).toHaveCount(0);

    // The global deadline also expires with no fetch or manual reload.
    await page.clock.runFor(5501);
    const staleOverview = page.getByText('Stale overview. No current handoffs established.', { exact: true });
    await expect(staleOverview).toHaveCount(1);
    // An expired generation must not become current when system time moves backward,
    // including a new object with identical source data and a component remount.
    await page.clock.setSystemTime(new Date(nextAt + 500));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(staleOverview).toHaveCount(1);
    await expect(stage('admission')).toContainText('Stale checkpoint evidence');
    await expect(blocker).toHaveCount(0);
    await page.evaluate(feed => window.setFixture(feed), syntheticFeed(nextAt));
    await expect(staleOverview).toHaveCount(1);
    await page.evaluate(() => window.unmountFixture());
    await page.evaluate(feed => window.remountFixture(feed), syntheticFeed(nextAt));
    await expect(staleOverview).toHaveCount(1);

    // A genuinely newer generation received under the corrected wall clock can
    // start its own expiry schedule; older generations cannot be replayed as current.
    const correctedAt = await page.evaluate(() => Date.now());
    await page.evaluate(feed => window.setFixture(feed), syntheticFeed(correctedAt));
    await expect(stage('admission')).toContainText('Checkpoint evidenced');
    await expect(blocker).toHaveCount(1);
    await page.clock.runFor(1001);
    await expect(stage('admission')).toContainText('Stale checkpoint evidence');
    await page.clock.setSystemTime(new Date(correctedAt + 200));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(stage('admission')).toContainText('Stale checkpoint evidence');
    // The monotonic part of the clock still advances the remaining stage deadlines.
    await page.clock.runFor(1000);
    await expect(stage('select')).toContainText('Stale checkpoint evidence');
    await page.evaluate(feed => window.setFixture(feed), syntheticFeed(nextAt));
    await expect(staleOverview).toHaveCount(1);
    await page.evaluate(() => window.unmountFixture());
    await page.clock.runFor(30000);
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await expect(page.locator('[data-programme-stage]')).toHaveCount(0);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});
