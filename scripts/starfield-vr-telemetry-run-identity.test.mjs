import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { resolveStarfieldVrTelemetryRunIdentity } from './report-starfield-vr-telemetry.mjs';

const performance = await readFile(new URL('./windows/starfield-vr-performance-mode.ps1', import.meta.url), 'utf8');
const launcher = await readFile(new URL('./windows/launch-starfield-vr.ps1', import.meta.url), 'utf8');
const diagnosis = await readFile(new URL('./windows/read-starfield-vr-performance-diagnosis.ps1', import.meta.url), 'utf8');

const mutar = {
  provider: 'mutar-openxr',
  profilePath: 'C:\\vr\\mutar.json',
  profileSha256: 'abc',
  launchSessionId: 'launch-mutar',
  sourceHead: '1234',
  telemetrySessionId: 'starfield-vr-performance-20261002-000000-000',
};

test('a MutaR telemetry session stays MutaR even when current launch state is VorpX', () => {
  const result = resolveStarfieldVrTelemetryRunIdentity({
    sessionId: mutar.telemetrySessionId,
    session: { routeIdentity: mutar },
    summary: { routeIdentity: mutar },
    launch: {
      routeIdentity: {
        provider: 'vorpx',
        launchSessionId: 'later-vorpx-launch',
        telemetrySessionId: '',
      },
    },
  });
  assert.equal(result.status, 'VERIFIED_PROVIDER');
  assert.equal(result.provider, 'mutar-openxr');
  assert.equal(result.launchReceiptMatched, false);
});

test('conflicting telemetry-bound providers fail closed', () => {
  const result = resolveStarfieldVrTelemetryRunIdentity({
    sessionId: mutar.telemetrySessionId,
    session: { routeIdentity: mutar },
    summary: { routeIdentity: { ...mutar, provider: 'vorpx' } },
  });
  assert.equal(result.status, 'PROVIDER_IDENTITY_CONFLICT');
  assert.equal(result.provider, 'UNKNOWN');
  assert.equal(result.providerSpecificRecommendationsAllowed, false);
});

test('matching launch session with conflicting provider fails closed', () => {
  const result = resolveStarfieldVrTelemetryRunIdentity({
    sessionId: mutar.telemetrySessionId,
    session: { routeIdentity: mutar },
    summary: { routeIdentity: mutar },
    launch: {
      routeIdentity: {
        ...mutar,
        provider: 'vorpx',
      },
    },
  });
  assert.equal(result.status, 'PROVIDER_IDENTITY_CONFLICT');
});

test('legacy telemetry without bound provider is explicitly unknown', () => {
  const result = resolveStarfieldVrTelemetryRunIdentity({
    sessionId: 'starfield-vr-performance-legacy',
    session: {},
    summary: {},
  });
  assert.equal(result.status, 'UNKNOWN_PROVIDER');
  assert.equal(result.provider, 'UNKNOWN');
});

test('launcher stamps route identity and performance mode persists it through samples and summary', () => {
  assert.match(launcher, /launchSessionId/);
  assert.match(launcher, /profileSha256/);
  assert.match(launcher, /sourceHead/);
  assert.match(launcher, /-Provider \$selectedProvider/);
  assert.match(performance, /telemetrySessionId/);
  assert.match(performance, /routeProvider/);
  assert.match(performance, /routeLaunchSessionId/);
  assert.match(performance, /routeProfileSha256/);
  assert.match(performance, /routeSourceHead/);
  assert.match(performance, /routeIdentity = \$session\.routeIdentity/);
});

test('diagnosis no longer treats current provider slot as telemetry provider truth', () => {
  assert.match(diagnosis, /providerIdentityStatus/);
  assert.match(diagnosis, /providerSlotProvider/);
  assert.match(diagnosis, /provider = \$telemetryProvider/);
  assert.match(diagnosis, /provider-identity-conflict/);
  assert.match(diagnosis, /provider-identity-missing/);
});

test('button-two attribution requires both exact collector records; older or foreign receipts stay unattributed', () => {
  const sessionId = 'starfield-vr-performance-20261220-190100-123';
  const routeIdentity = {
    provider: 'mutar-openxr', profilePath: 'C:\\fixture-only\\mutar-profile.json', profileSha256: 'a'.repeat(64),
    launchSessionId: 'b'.repeat(32), sourceHead: 'c'.repeat(40), telemetrySessionId: sessionId,
    splashPlaytestRoute: 'MUTAR_AER_OBSERVE_BUTTON_2',
  };
  const run = (sessionRoute, summaryRoute = routeIdentity, launchRoute = null) =>
    resolveStarfieldVrTelemetryRunIdentity({
      sessionId, session: { routeIdentity: sessionRoute }, summary: { routeIdentity: summaryRoute },
      launch: launchRoute ? {routeIdentity: launchRoute} : null,
    });
  const positive = run(routeIdentity);
  assert.deepEqual(positive.splashPlaytest, {button:2, route:'mutar-openxr', requestedMode:'AER_OBSERVE', attribution:'MATCHED_COLLECTOR_SESSION_AND_SUMMARY'});
  for(const patch of [{splashPlaytestRoute:undefined}, {splashPlaytestRoute:'BUTTON_FIVE'}, {sourceHead:'d'.repeat(40)},
    {profileSha256:'d'.repeat(64)}, {launchSessionId:'d'.repeat(32)}, {telemetrySessionId:'foreign'}, {provider:'vorpx'}]){
    assert.equal(Object.hasOwn(run({...routeIdentity,...patch}), 'splashPlaytest'),false);
  }
  assert.equal(Object.hasOwn(run(routeIdentity, routeIdentity, {...routeIdentity,splashPlaytestRoute:undefined}), 'splashPlaytest'),false);
  assert.equal(run(routeIdentity, routeIdentity, {launchSessionId:'d'.repeat(32),provider:'vorpx'}).splashPlaytest.button,2);
});

test('actual reporter publishes a bound button-two current and history packet from the existing collector, never stale diagnosis metrics', async t => {
  const { mkdtemp, realpath, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { reportStarfieldVrTelemetry, buildStarfieldVrTelemetryHeadlineProjection } = await import('./report-starfield-vr-telemetry.mjs');
  const { ensureSharedWorkspaceLayout } = await import('../shared/agents/sharedAgentWorkspaceStore.mjs');
  const parent = await mkdtemp(join(await realpath(tmpdir()), 'starfield-attributed-'));
  t.after(() => rm(parent,{recursive:true,force:true}));
  const repoRoot = join(parent,'isolated-repo');
  const root = join(parent,'local-workspace');
  const diag = join(repoRoot,'scripts','windows');
  const sessions = join(root,'vr','starfield-vr-performance-sessions');
  await mkdir(diag,{recursive:true});
  await mkdir(sessions,{recursive:true});
  await writeFile(join(diag,'read-starfield-vr-performance-diagnosis.ps1'), "param([string]$WorkspaceRoot)\n'{\"metrics\":{\"frameTimeTelemetryAvailable\":true,\"avgApplicationFrameTimeMs\":777,\"headsetRefreshRateHz\":120}}'\n");
  const env = {STEPHANOS_SHARED_AGENT_WORKSPACE:root};
  const layout = await ensureSharedWorkspaceLayout({root,repoRoot});
  assert.equal(layout.ok,true);
  const sessionId = 'starfield-vr-performance-20261220-190100-123';
  const routeIdentity = {
    provider:'mutar-openxr',profileSha256:'a'.repeat(64),launchSessionId:'b'.repeat(32),
    sourceHead:'c'.repeat(40),telemetrySessionId:sessionId,splashPlaytestRoute:'MUTAR_AER_OBSERVE_BUTTON_2',
    profilePath:'C:\\fixture-private\\profile.json',
  };
  await writeFile(join(sessions,sessionId+'.csv'),'date\nfixture\n');
  await writeFile(join(sessions,sessionId+'.json'),JSON.stringify({routeIdentity}));
  const summary = {
    routeIdentity, endedAtUtc:'2026-12-20T19:01:02.500Z', sessionOutcome:'COMPLETE',
    frameTimeTelemetryAvailable:true,avgApplicationFrameTimeMs:11.1,p95ApplicationFrameTimeMs:14,
    avgDeliveredCadenceHz:88.1,headsetRefreshRateHz:90,visualTelemetrySampleCount:14,missingStereoEyeSampleCount:1,
    effectiveStereoSetting:'pretend-full-stereo',physicalInputPath:'pretend-xbox',
  };
  const summaryPath = join(sessions,sessionId+'.summary.json');
  await writeFile(summaryPath,JSON.stringify(summary));
  const result=await reportStarfieldVrTelemetry({repoRoot,env,now:new Date('2026-12-20T19:03:00Z')});
  const headline=buildStarfieldVrTelemetryHeadlineProjection(result).headline;
  assert.equal(result.runIdentity.splashPlaytest?.button,2);
  assert.equal(headline.splashPlaytest?.button,2);
  assert.equal(headline.playtestMeasurements.avgApplicationFrameTimeMs,11.1);
  assert.equal(headline.playtestMeasurements.reportedHeadsetRefreshRateHz,90);
  assert.equal(headline.playtestMeasurements.physicalInputPath,null);
  assert.equal(headline.playtestMeasurements.effectiveStereoSetting,null);
  assert.doesNotMatch(JSON.stringify(headline),/fixture-private|pretend-full|777/);
  const current=JSON.parse(await readFile(join(root,'vr','performance','current.json'),'utf8'));
  const history=JSON.parse(await readFile(join(root,'vr','performance','history-index.json'),'utf8'));
  assert.equal(current.headline.splashPlaytest.button,2);
  assert.equal(history.sessions[0].splashPlaytest.button,2);
  const metaWindowSummary = {
    ...summary, frameTimeTelemetryAvailable:false, avgApplicationFrameTimeMs:null, p95ApplicationFrameTimeMs:null,
    metaRenderWindowTimingBasis:'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES', metaRenderWindowCount:20,
    avgMetaRenderWindowMedianMs:10, p95MetaRenderWindowMedianMs:10,
  };
  await writeFile(summaryPath,JSON.stringify(metaWindowSummary));
  const meta = await reportStarfieldVrTelemetry({repoRoot,env,now:new Date('2026-12-20T19:03:20Z')});
  assert.equal(meta.headline.playtestMeasurements.metaRenderWindowCount,20);
  assert.equal(meta.headline.playtestMeasurements.metaRenderWindowTimingBasis,'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES');
  assert.equal(meta.headline.playtestMeasurements.p95MetaRenderWindowMedianMs,10);
  assert.equal(meta.headline.playtestMeasurements.p95ApplicationFrameTimeMs,null);
  assert.equal(meta.headline.playtestMeasurements.avgDeliveredCadenceHz,88.1);
  await writeFile(summaryPath,JSON.stringify({...summary,routeIdentity:{...routeIdentity,splashPlaytestRoute:'BUTTON_FIVE'}}));
  const foreign=await reportStarfieldVrTelemetry({repoRoot,env,now:new Date('2026-12-20T19:04:00Z')});
  assert.equal(Object.hasOwn(foreign.headline,'splashPlaytest'),false);
  assert.equal(Object.hasOwn(foreign.headline,'playtestMeasurements'),false);
});

test('only the attended AER Observe route can carry Button Two attribution to the collector', async () => {
  const splash = await readFile(new URL('./windows/launch-starfield-vr-with-splash.ps1', import.meta.url),'utf8');
  const observe = await readFile(new URL('./windows/run-starfield-aer-stabilizer-observe.ps1', import.meta.url),'utf8');
  assert.match(splash, /\$mutarButton\.Add_Click\([\s\S]*?Start-ProviderRoute -Provider 'mutar-openxr'[^\n]+-Mode 'AER_OBSERVE' -ButtonTwoPlaytest/);
  assert.match(splash, /Start-AerObserveProcess -ButtonTwoPlaytest:\$processState\.ButtonTwoPlaytest/);
  assert.doesNotMatch(launcher, /SplashPlaytestRoute/);
  assert.match(observe, /-ProviderTelemetryPath \$liveLog 2>&1 \| Out-String/);
  assert.match(observe, /\$env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = if \(\$SplashPlaytestRoute -ceq 'MUTAR_AER_OBSERVE_BUTTON_2'\) \{ \$launchSessionId \} else \{ \$null \}/);
  assert.match(observe, /finally \{\s*\$env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = \$previousButtonTwoLaunchId/);
  assert.match(observe, /matchedSplashPlaytestRoute/);
  assert.match(performance, /\$env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID -ceq \$routeIdentity\.launchSessionId/);
  assert.match(performance,/routeIdentity\.splashPlaytestRoute = 'MUTAR_AER_OBSERVE_BUTTON_2'/);
});
