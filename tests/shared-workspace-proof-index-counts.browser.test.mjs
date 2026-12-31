import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const uiRoot = fileURLToPath(new URL('../stephanos-ui/', import.meta.url));
const uiRequire = createRequire(new URL('../stephanos-ui/package.json', import.meta.url));
const { build } = uiRequire('esbuild');

const proofEntry = (goal, state) => ({ goal, state, proofId: 'fixture-' + goal,
  stage: 'TEST', reportedResult: 'RECORDED', participant: 'Fixture',
  nextGate: 'INDEPENDENT_REVIEW', observedAgeSeconds: 1 });
function feed(state, entries, total, omittedCount = 0) {
  return { state, proofIndex: { schemaVersion: 'stephanos.shared-workspace-proof-index.v1',
    readOnly: true, sourceAvailable: true, entries, totalValidRecords: total, visibleCount: entries.length, omittedCount } };
}

test('Proof Index preserves unknown counts and labels bounded loaded counts', async () => {
  const { outputFiles } = await build({ stdin: {
    contents: `import React from 'react'; import { createRoot } from 'react-dom/client';
      import Index from './src/components/SharedWorkspaceProofIndex.jsx';
      const root=createRoot(document.getElementById('fixture'));
      window.setFeed=feed=>root.render(<Index feed={feed}/>);`,
    resolveDir: uiRoot, loader: 'jsx',
  }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } });
  const executablePath=process.env.STEPHANOS_BROWSER_EXECUTABLE_PATH;
  const channel=process.env.STEPHANOS_BROWSER_CHANNEL;
  const browser=await chromium.launch({ headless:true,
    ...(executablePath ? { executablePath } : channel ? { channel } : {}) });
  try {
    const context=await browser.newContext({serviceWorkers:'block'});
    const requests=[], errors=[];
    await context.route('**/*', route=>{requests.push(route.request().url());return route.abort();});
    const page=await context.newPage(); page.on('pageerror',e=>errors.push(String(e)));
    await page.setContent('<div id="fixture"></div>');
    await page.addScriptTag({content:outputFiles[0].text});
    const state=page.locator('.shared-proof-index__state');
    const summary=page.locator('.shared-proof-index__instrument-row');
    const goal=page.getByRole('searchbox',{name:'Goal / issue'});
    const setFeed=value=>page.evaluate(value=>window.setFeed(value),value);

    await setFeed(null);
    await expect(state).toHaveText('INACCESSIBLE');
    await expect(summary.locator('strong')).toHaveText(['Unknown','Unknown','Unknown']);

    await setFeed(feed('unavailable', [], 0));
    await expect(state).toHaveText('INACCESSIBLE');
    await expect(summary.locator('strong')).toHaveText(['Unknown','Unknown','Unknown']);

    await setFeed(feed('ready', [], 0));
    await expect(state).toHaveText('READY');
    await expect(summary.locator('strong')).toHaveText(['0','0','0']);

    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED'),proofEntry(1722,'FAILED')], 5000, 4998));
    await expect(summary.locator('strong')).toHaveText(['5000','1','1']);
    await expect(summary).toContainText('unverified in loaded records');
    await expect(summary).toContainText('failures or superseded in loaded records');

    await goal.fill('invalid');
    await expect(state).toHaveText('INVALID FILTER');
    await expect(summary.locator('strong')).toHaveText(['Unknown','Unknown','Unknown']);

    await goal.fill('#1290');
    await expect(state).toHaveText('READY');
    await expect(summary.locator('strong')).toHaveText(['1','1','0']);
    await expect(summary).toContainText('loaded goal records');

    await goal.fill('');
    await setFeed(feed('stale', [proofEntry(1290,'UNVERIFIED')], 5000, 4999));
    await expect(state).toHaveText('STALE');
    await expect(summary.locator('strong')).toHaveText(['5000','1','0']);

    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED')], '5000'));
    await expect(summary.locator('strong')).toHaveText(['Unknown','1','0']);
    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED')], 0));
    await expect(summary.locator('strong')).toHaveText(['Unknown','1','0']);
    // A reported total is only meaningful if the complete source count equation agrees.
    const missingOmitted=feed('ready', [], 0);
    delete missingOmitted.proofIndex.omittedCount;
    await setFeed(missingOmitted);
    await expect(summary.locator('strong')).toHaveText(['Unknown','0','0']);
    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED')], 5000, 0));
    await expect(summary.locator('strong')).toHaveText(['Unknown','1','0']);
    await setFeed(feed('ready', [], 0, -1));
    await expect(summary.locator('strong')).toHaveText(['Unknown','0','0']);
    await setFeed(feed('ready', [], 0, '0'));
    await expect(summary.locator('strong')).toHaveText(['Unknown','0','0']);
    const mismatchedVisible=feed('ready', [proofEntry(1290,'UNVERIFIED')], 1);
    mismatchedVisible.proofIndex.visibleCount=0;
    await setFeed(mismatchedVisible);
    await expect(summary.locator('strong')).toHaveText(['Unknown','1','0']);
    const invalidVisible=feed('ready', [], 0);
    invalidVisible.proofIndex.visibleCount='0';
    await setFeed(invalidVisible);
    await expect(summary.locator('strong')).toHaveText(['Unknown','0','0']);
    const legacyNoVisible=feed('ready', [], 0);
    delete legacyNoVisible.proofIndex.visibleCount;
    await setFeed(legacyNoVisible);
    await expect(summary.locator('strong')).toHaveText(['0','0','0']);
    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED')], 5001, 5000));
    await expect(summary.locator('strong')).toHaveText(['Unknown','1','0']);
    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED')], Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER-1));
    await expect(summary.locator('strong')).toHaveText(['Unknown','1','0']);
    await setFeed(feed('ready', [proofEntry(1290,'UNVERIFIED'),proofEntry(1722,'FAILED')], 5000, 4998));
    await expect(summary.locator('strong')).toHaveText(['5000','1','1']);
    assert.deepEqual(requests,[]); assert.deepEqual(errors,[]);
    await context.close();
  } finally { await browser.close(); }
});
