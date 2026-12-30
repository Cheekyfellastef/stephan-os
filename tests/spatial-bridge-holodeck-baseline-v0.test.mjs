import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createHolodeckCapabilityObserver,
  classifyHolodeckDevice,
  inspectHolodeckBaselineCapabilities,
} from '../apps/spatial-bridge/holodeck-baseline-v0.mjs';
import { createHolodeckRoomGeometry } from '../apps/spatial-bridge/holodeck-room-v1.mjs';

const questEntry = readFileSync(new URL('../apps/spatial-bridge/quest-entry.html', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../apps/spatial-bridge/app.json', import.meta.url), 'utf8'));

test('Holodeck Baseline device classification stays bounded', () => {
  assert.equal(classifyHolodeckDevice('OculusBrowser Quest 3'), 'Quest/browser');
  assert.equal(classifyHolodeckDevice('desktop browser'), 'browser');
});

test('Holodeck capability probe fails closed without WebXR', async () => {
  const capability = await inspectHolodeckBaselineCapabilities({ navigatorRef: { userAgent: 'desktop' } });
  assert.equal(capability.webxrAvailable, false);
  assert.equal(capability.immersiveSupported, false);
  assert.equal(capability.session, 'fallback');
});

test('Holodeck capability probe reports support without claiming a live session', async () => {
  const capability = await inspectHolodeckBaselineCapabilities({
    navigatorRef: {
      userAgent: 'OculusBrowser Quest',
      xr: { isSessionSupported: async (mode) => mode === 'immersive-vr' },
    },
  });
  assert.equal(capability.webxrAvailable, true);
  assert.equal(capability.immersiveSupported, true);
  assert.equal(capability.session, 'fallback');
  assert.equal(capability.device, 'Quest/browser');
});

test('Quest entry exposes the Spatial Workspace starting card', () => {
  assert.match(questEntry, /Stephanos Spatial Workspace/);
  assert.match(questEntry, /Starting Simulation · Holodeck Chamber/);
  assert.match(questEntry, /Enter Spatial Workspace/);
  assert.match(questEntry, /Inspect Local Projection/);
  assert.match(questEntry, /Open VR Research Lab/);
  assert.match(questEntry, /WebXR available/);
  assert.match(questEntry, /Backend route/);
  assert.match(questEntry, /enterHolodeckBaseline/);
});

test('Holodeck room geometry includes the chamber and first idea cube', () => {
  const geometry = createHolodeckRoomGeometry();
  assert.ok(geometry.vertexCount > 300);
  assert.equal(geometry.positions.length, geometry.colors.length);
  assert.equal(geometry.positions.length, geometry.vertexCount * 3);
  assert.deepEqual(geometry.ideaCube.center, [0, 0.9166, -2.2]);
  assert.equal(geometry.ideaCube.size, 0.057);
  const {room: {halfWidth, frontZ, backZ}, solidPositions} = geometry;
  assert.deepEqual({halfWidth, frontZ, backZ}, {halfWidth: 10, frontZ: -15, backZ: 3});
  assert.equal(2 * halfWidth * (backZ - frontZ), 360);
  const floors = new Set();
  for (let i = 0; i < solidPositions.length; i += 3) {
    if (solidPositions[i + 1] === 0) floors.add(solidPositions[i] + ',' + solidPositions[i + 2]);
  }
  for (const corner of ['-10,-15', '10,-15', '-10,3', '10,3']) assert.ok(floors.has(corner), 'missing rendered floor corner ' + corner);
  assert.equal(geometry.room.height, 3.2);
});

test('manifest separates source readiness from physical immersive proof', () => {
  assert.equal(manifest.authority, 'read-only');
  assert.equal(manifest.capabilities.includes('webxr-holodeck-baseline-source'), true);
  assert.equal(manifest.capabilities.includes('spatial-workspace-starting-chamber-v1'), true);
  assert.equal(manifest.capabilities.includes('idea-cube-visual-primitive'), true);
  assert.equal(manifest.questDistribution.immersiveRendererSourceReady, true);
  assert.equal(manifest.questDistribution.immersiveRendererReady, false);
  assert.equal(manifest.questDistribution.proofPending, true);
});

const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
function deferred() {
  let resolve;
  return { promise: new Promise(yes => { resolve = yes; }), resolve: value => resolve(value) };
}
function fixture({ inspect } = {}) {
  const windowRef = new EventTarget(), documentRef = new EventTarget(), xr = new EventTarget();
  documentRef.hidden = false;
  let supported = false, probes = 0, sessionRequests = 0, sequence = 0;
  xr.isSessionSupported = () => { probes += 1; return Promise.resolve(supported); };
  xr.requestSession = () => { sessionRequests += 1; throw new Error('observation cannot request XR'); };
  const navigatorRef = { xr, userAgent: 'Edge Windows' }, timers = new Map(), observed = [];
  const observer = createHolodeckCapabilityObserver({
    windowRef, documentRef, navigatorRef, ...(inspect ? { inspect } : {}),
    setTimeoutRef: callback => { const id = ++sequence; timers.set(id, callback); return id; },
    clearTimeoutRef: id => timers.delete(id),
    onCapability: (capability, options) => observed.push({ capability, options }),
  });
  return { observer, windowRef, documentRef, xr, navigatorRef, timers, observed,
    setSupported(value) { supported = value; },
    get probes() { return probes; }, get sessionRequests() { return sessionRequests; },
    async runTimers() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback()); await settle(); },
    pagehide(persisted) { const event = new Event('pagehide'); Object.defineProperty(event, 'persisted', { value: persisted }); windowRef.dispatchEvent(event); },
  };
}

test('real XRSystem devicechange automatically reconciles connect and disconnect; window events cannot impersonate it', async () => {
  const h = fixture();
  await h.observer.start();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, false);
  h.setSupported(true);
  h.windowRef.dispatchEvent(new Event('devicechange'));
  assert.equal(h.timers.size, 0);
  h.xr.dispatchEvent(new Event('devicechange'));
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, true);
  assert.equal(h.observed.at(-1).capability.session, 'fallback');
  h.setSupported(false);
  h.xr.dispatchEvent(new Event('devicechange'));
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, false);
  assert.equal(h.sessionRequests, 0);
  h.observer.stop();
});

test('focus and visibility return refresh real capability without polling or duplicate start listeners', async () => {
  const h = fixture();
  await h.observer.start(); await h.observer.start();
  assert.equal(h.probes, 1); assert.equal(h.timers.size, 0);
  h.setSupported(true);
  h.windowRef.dispatchEvent(new Event('focus'));
  await h.runTimers();
  assert.equal(h.probes, 2);
  h.documentRef.hidden = true; h.documentRef.dispatchEvent(new Event('visibilitychange'));
  h.xr.dispatchEvent(new Event('devicechange')); h.windowRef.dispatchEvent(new Event('focus'));
  assert.equal(h.timers.size, 0);
  h.setSupported(false);
  h.documentRef.hidden = false; h.documentRef.dispatchEvent(new Event('visibilitychange'));
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, false);
  assert.equal(h.probes, 3); assert.equal(h.timers.size, 0);
  h.observer.stop();
});

test('every direct refresh rejects older results, including lifecycle reason preservation', async () => {
  const old = deferred(), current = deferred(); let calls = 0;
  const h = fixture({ inspect: () => (++calls === 1 ? old.promise : current.promise) });
  const first = h.observer.start();
  const second = h.observer.refresh({ preserveReason: true });
  current.resolve({ immersiveSupported: true, reason: 'new', session: 'fallback' }); await second;
  old.resolve({ immersiveSupported: false, reason: 'old', session: 'fallback' }); await first;
  assert.equal(h.observed.length, 1);
  assert.equal(h.observed[0].capability.reason, 'new');
  assert.equal(h.observed[0].options.preserveReason, true);
  h.observer.stop();
});

test('device event invalidates a pending result before its debounced replacement begins', async () => {
  const old = deferred(); let calls = 0;
  const h = fixture({ inspect: () => ++calls === 1 ? old.promise : Promise.resolve({ immersiveSupported: true }) });
  const initial = h.observer.start();
  h.xr.dispatchEvent(new Event('devicechange'));
  old.resolve({ immersiveSupported: false }); await initial;
  assert.equal(h.observed.length, 0);
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, true);
  h.observer.stop();
});

test('hidden page cancels queued work and excludes in-flight results', async () => {
  const pending = deferred();
  const h = fixture({ inspect: () => pending.promise });
  const initial = h.observer.start();
  h.xr.dispatchEvent(new Event('devicechange'));
  assert.equal(h.timers.size, 1);
  h.documentRef.hidden = true; h.documentRef.dispatchEvent(new Event('visibilitychange'));
  pending.resolve({ immersiveSupported: true }); await initial; await h.runTimers();
  assert.equal(h.timers.size, 0); assert.equal(h.observed.length, 0);
  h.observer.stop();
});

test('BFCache suspension excludes late results and resumes once; permanent stop detaches every listener', async () => {
  const pending = deferred(); let calls = 0;
  const h = fixture({ inspect: () => ++calls === 1 ? pending.promise : Promise.resolve({ immersiveSupported: true }) });
  const initial = h.observer.start();
  h.pagehide(true);
  pending.resolve({ immersiveSupported: false }); await initial;
  assert.equal(h.observed.length, 0);
  h.windowRef.dispatchEvent(new Event('pageshow')); await h.runTimers();
  assert.equal(h.observed.length, 1);
  for (let i = 0; i < 3; i += 1) { h.pagehide(true); h.windowRef.dispatchEvent(new Event('pageshow')); }
  assert.equal(h.timers.size, 1); await h.runTimers();
  assert.equal(h.observed.length, 2);
  h.pagehide(false);
  h.xr.dispatchEvent(new Event('devicechange')); h.windowRef.dispatchEvent(new Event('focus'));
  h.windowRef.dispatchEvent(new Event('pageshow')); h.documentRef.dispatchEvent(new Event('visibilitychange'));
  await h.runTimers();
  assert.equal(h.observed.length, 2); assert.equal(h.timers.size, 0);
  assert.equal(await h.observer.refresh(), null);
});

test('event bursts create one bounded queued observation and stopping/restarting does not adopt an old result', async () => {
  const pending = deferred(); let calls = 0;
  const h = fixture({ inspect: () => ++calls === 1 ? pending.promise : Promise.resolve({ immersiveSupported: true }) });
  const initial = h.observer.start();
  for (let i = 0; i < 50; i += 1) h.xr.dispatchEvent(new Event('devicechange'));
  assert.equal(h.timers.size, 1);
  h.observer.stop(); await h.observer.start();
  pending.resolve({ immersiveSupported: false }); await initial; await h.runTimers();
  assert.equal(h.observed.length, 1); assert.equal(h.observed[0].capability.immersiveSupported, true);
  h.observer.stop();
});

test('probe rejection fails closed and stopping excludes a late rejection', async () => {
  const h = fixture({ inspect: () => Promise.reject(new Error('runtime unavailable')) });
  await h.observer.start();
  assert.equal(h.observed[0].capability.immersiveSupported, false);
  assert.match(h.observed[0].capability.reason, /runtime unavailable/);
  h.observer.stop();
});

test('actual page projection cannot enable Enter or replace session reason while lifecycle is busy', () => {
  const html = readFileSync(new URL('../apps/spatial-bridge/quest-entry.html', import.meta.url), 'utf8');
  const start = html.indexOf('    function applyCapabilities(');
  const end = html.indexOf('    async function refreshCapabilities(', start);
  assert.ok(start > 0 && end > start);
  let busy = true;
  const context = vm.createContext({ lastCapability: null, livingWorld: null,
    workspaceEntry: { isBusy: () => busy }, enterButton: { disabled: true },
    webxrStatus: {}, deviceStatus: {}, sessionReason: { textContent: 'active session' },
  });
  vm.runInContext(html.slice(start, end) + '\napply = applyCapabilities;', context);
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, true); assert.equal(context.sessionReason.textContent, 'active session');
  busy = false;
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, false); assert.equal(context.sessionReason.textContent, 'available');
  context.livingWorld = {};
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, true, 'upper living deck owns the desktop canvas');
  context.livingWorld = null;
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, false);
});
