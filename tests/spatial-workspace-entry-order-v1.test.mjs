import { appendGateRoomToHolodeckGeometry } from '../apps/spatial-bridge/gate-room-geometry-v1.mjs';
import { createHolodeckRoomGeometry, createFrameRateCubeMeter } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { addCorridorEntrance, CORRIDOR_ENTRANCE, CORRIDOR_PASSAGE } from '../apps/spatial-bridge/holodeck-corridor-integration-v1.mjs';
import { TRANSFORMED_GATE_ROOM } from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';
import { HOLODECK_ROOM } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import test from 'node:test';
import { createHolodeckNavigationObstacles } from '../apps/spatial-bridge/holodeck-baseline-v0.mjs';
import { getCorridorGuidance, resolveHolodeckMultiRegionMovement } from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { livingDeckDesktopAllowed } from '../apps/spatial-bridge/living-deck-world-v1.mjs';
import { createManufacturingUnifiedWorld,createClosedManufacturingFreightDemo,LOWER as MANUFACTURING_FLOOR } from '../apps/spatial-bridge/manufacturing-deck-world-v1.mjs';
import { attachPreviewCameraControls } from '../apps/spatial-bridge/preview-camera-controls.mjs';
import { attachGateSoundPreview, createGateLocalSoundPilot, GATE_SOUND_ANCHOR } from '../apps/spatial-bridge/gate-local-sound-pilot.mjs';
import {
  createHolodeckEntryLifecycle,
  createFrameRateCubeDiagnostic,
  createHolodeckCapabilityObserver,
  enterHolodeckBaseline,
} from '../apps/spatial-bridge/holodeck-baseline-v0.mjs';

const html = readFileSync(new URL('../apps/spatial-bridge/quest-entry.html', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const gateStatusSource=html.split('\n').find(line=>line.includes('function showGateExterior('));
const gateDiscardSource=html.slice(html.indexOf('    function discardDeckRenderer('),html.indexOf('    function leaveLivingDeck('));
assert.ok(gateStatusSource&&gateDiscardSource.includes('previewGateExterior?.dispose()'));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function sessionFixture({ referenceSpace, endError } = {}) {
  const session = new EventTarget();
  Object.assign(session, {
    inputSources: [], visibilityState: 'visible', renderState: {},
    endCalls: 0, frameRequests: 0, referenceRequests: 0,
    updateRenderState(value) { Object.assign(this.renderState, value); },
    requestReferenceSpace() { this.referenceRequests += 1; return referenceSpace?.promise ?? Promise.resolve({}); },
    requestAnimationFrame(callback) { this.frameRequests += 1; this.frame = callback; },
    async end() {
      this.endCalls += 1;
      if (endError) throw endError;
      this.dispatchEvent(new Event('end'));
    },
  });
  return session;
}
function recorderFixture({ startGate } = {}) {
  return {
    starts: 0, ends: 0, frames: 0, sessions: [], failures: [],
    attachSession(session) { this.sessions.push(session); },
    start() { this.starts += 1; return startGate?.promise ?? Promise.resolve(); },
    async end() { this.ends += 1; },
    recordFrame() { this.frames += 1; },
    async fail(error) { this.failures.push(error.message); },
  };
}
function fixture({ request, session = sessionFixture(), graphics, rendererError, createTelemetry = async () => null } = {}) {
  const events = [], states = [], telemetryStatuses = [], renderers = [];
  const canvas = { getContext() { events.push('graphics'); return { makeXRCompatible: () => graphics?.promise ?? Promise.resolve() }; } };
  const room = {
    canvas,
    navigatorRef: { xr: { requestSession(mode) {
      assert.equal(mode, 'immersive-vr');
      events.push('request');
      return request ? request() : Promise.resolve(session);
    } } },
    xrWebGLLayerCtor: class {},
    rendererFactory(options) {
      events.push('renderer');
      if (rendererError) throw rendererError;
      const renderer = { geometry: {}, disposed: 0, draws: 0, textureImage: options.textureImage,
        drawFrame() { this.draws += 1; return { poseAvailable: true, viewCount: 2 }; },
        dispose() { this.disposed += 1; } };
      renderers.push(renderer);
      return renderer;
    },
  };
  const entry = createHolodeckEntryLifecycle({
    enterRoom: options => enterHolodeckBaseline({ ...room, ...options }),
    createTelemetry(options) { events.push('telemetry'); return createTelemetry(options); },
    onState: value => states.push(value),
    onTelemetryStatus: value => telemetryStatuses.push(value),
  });
  return { entry, session, canvas, events, states, telemetryStatuses, renderers, room };
}
function frame(session) {
  return { session, getViewerPose: () => ({ transform: {
    position: { x: 0, y: 1.6, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 },
  } }) };
}


function gateSoundFixture(document) {
  const button = document?.getElementById('gate-preview-sound-once') ?? new EventTarget();
  const status = document?.getElementById('gate-preview-sound-status') ?? { textContent: '' };
  let contextRequests = 0;
  const pilot = createGateLocalSoundPilot({
    AudioContextCtor: class { constructor() { contextRequests++; throw Error('Fixture denies hardware audio'); } },
    hasUserGesture: () => false,
  });
  const control = attachGateSoundPreview({ button, status, pilot });
  return { button, status, control, contextRequests: () => contextRequests };
}
function inGateCamera() {
  return { eye: [...GATE_SOUND_ANCHOR], target: GATE_SOUND_ANCHOR.map((point, axis) => point + Number(axis === 2)) };
}

// Execute the page's actual preview owner; only the browser/GL boundary is a
// fixture. This proves scheduling and ownership, not real GPU restoration.
function previewFixture({finePointer=true}={}) {
  const start = html.indexOf('    const selectedCube = ');
  const end = html.indexOf("    document.getElementById('preview-cube').addEventListener", start);
  assert.ok(start > 0 && end > start);
  const companionStart=html.indexOf('    let companionGeneration=');
  const companionEnd=html.indexOf('    let previewReady = false;',companionStart);
  assert.ok(companionStart>0&&companionEnd>companionStart);
  const walkStart = html.indexOf('    let walkPosition = null;');
  const walkEnd = html.indexOf('    function refreshComfortUI(', walkStart);
  assert.ok(walkStart > 0 && walkEnd > walkStart);
  let lost = false, busy = false, nextFrame = 0, onDraw = () => {}, onCapabilityRefresh = () => {};
  const scheduled = new Map(), renderers = [], errors = [];
  const calls = { advances: 0, checkpoints: 0, draws: 0, creates: 0,
    stops: 0, pagehides: 0, capabilities: 0, micStops: 0 };
  const cubes = [
    { id: 'small', position: [0, 1, 0], sleeping: true },
    { id: 'large', position: [1, 1, 0], sleeping: true },
  ];
  const makeRenderer = () => {
    const renderer = { disposed: 0, draws: 0, companionClears:0,
      setStaticCompanions(geometry){assert.equal(geometry,null,'ordinary preview fixture never opts in to private files');this.companionClears++;},
      getGateExteriorStatus(){return 'loading'},
      drawPreview(camera) { this.draws++; this.camera=camera; calls.draws++; onDraw(); },
      dispose() { this.disposed++; } };
    renderers.push(renderer);
    return renderer;
  };
  const gateOwners=[];
  const makeGateOwner=()=>{const o={disposed:0,settled:new Promise(()=>{}),getState(){return this.disposed?'disposed':'loading'},dispose(){this.disposed++}};gateOwners.push(o);return o};
  const initialGateOwner=makeGateOwner();
  const initialRenderer = makeRenderer();
  const gl = { NO_ERROR: 0, getError: () => 0, isContextLost: () => lost };
  const canvas = new EventTarget();
  const canvasAttributes = new Map();
  Object.assign(canvas, { id: 'holodeck-canvas', width: 800, height: 400,
    clientWidth: 800, clientHeight: 400, style: {}, getContext: () => gl,
    setAttribute: (name, value) => canvasAttributes.set(name, value),
    getAttribute: name => canvasAttributes.get(name) });
  const status = { textContent: 'Preview ready' };
  const elements = new Map([['preview-status', status]]);
  const document = new EventTarget();
  const walkButtons = ['forward','back','left','right'].map(step=>Object.assign(new EventTarget(),{dataset:{step}}));
  Object.assign(document, { hidden: false, querySelectorAll: selector => selector==='[data-step]'?walkButtons:[],
    getElementById: id => {
      if (!elements.has(id)) elements.set(id, Object.assign(new EventTarget(), { value: 'small', disabled: false, files: [], setAttribute(name,value){this[name]=value;} }));
      return elements.get(id);
    } });
  const window = new EventTarget(); window.devicePixelRatio = 1;
  const pointerMedia=Object.assign(new EventTarget(),{matches:finePointer});
  window.matchMedia=query=>{assert.equal(query,'(hover: hover) and (pointer: fine)');return pointerMedia;};
  document.defaultView = window;
  canvas.ownerDocument = document;
  canvas.focus = () => { document.activeElement = canvas; };
  const comfort = { state: { heightOffset: 0.17, keyboardTilt: 37 }, flushes: 0,
    getState() { return this.state; }, flush() { this.flushes++; } };
  const furniture = { state: { table: [0.1, 0, 0.2] }, flushes: 0, obstacles: () => [],
    flush() { this.flushes++; } };
  const cubeScene = { getStates: () => cubes,
    getBody: id => ({ getState: () => cubes.find(cube => cube.id === id) }),
    advance() { calls.advances++; return cubes; },
    checkpoint() { calls.checkpoints++; }, stop() { calls.stops++; } };
  const workspaceEntry = { isBusy: () => busy, stop() { calls.stops++; } };
  const client = { pagehide() { calls.pagehides++; } };
  const sound = gateSoundFixture(document);
  let fpsNow=0;
  const fpsWrites=[],frameRateDiagnostic=createFrameRateCubeDiagnostic({write:text=>fpsWrites.push(text),now:()=>fpsNow,setTimeoutRef:()=>1,clearTimeoutRef:()=>{}});
  const context = vm.createContext({ canvas, document, window, comfort, furniture,frameRateDiagnostic,
    cubeScene, workspaceEntry, client, navigator:{userAgent:'desktop fixture',platform:'Win32',maxTouchPoints:0},
    enterButton:document.getElementById('enter-holodeck'), lastCapability:{immersiveSupported:true},
    createManufacturingUnifiedWorld,livingDeckDesktopAllowed,createClosedManufacturingFreightDemo,MANUFACTURING_FLOOR,gatePreviewSound: sound.control, previewReady: true, immersiveActive: false,
    attachPreviewCameraControls, previewControls: null, getCorridorGuidance, resolveHolodeckMultiRegionMovement, createHolodeckNavigationObstacles, createFrameRateCubeMeter,
    previewRenderer: initialRenderer, previewGateExterior: initialGateOwner, createGateExteriorOwner:makeGateOwner, inspectKeyboard: false, viewportTextureImage: {},
    screen: { render() {} }, stopMicTest() { calls.micStops++; },
    refreshCapabilities() { calls.capabilities++; return onCapabilityRefresh(); },
    createHolodeckRoomRenderer(options) { assert.equal(options.gateExterior,gateOwners.at(-1));calls.creates++; return makeRenderer(); },
    requestAnimationFrame(callback) { const id = ++nextFrame; scheduled.set(id, callback); return id; },
    cancelAnimationFrame(id) { scheduled.delete(id); },
    console: { warn() {}, error(...args) { errors.push(args); } },
  });
  vm.runInContext(gateStatusSource+'\n'+html.slice(companionStart,companionEnd) + '\n' + html.slice(walkStart,walkEnd) + '\n' + html.slice(start, end) + '\nglobalThis.previewOwner = {\n' +
    ' draw: drawPreview, play: playPreview, renderer: () => previewRenderer\n};', context);
  const event = (target, type, fields = {}) => {
    const value = new Event(type, { cancelable: type === 'webglcontextlost' });
    Object.assign(value, fields); target.dispatchEvent(value); return value;
  };
  return { canvas, document, window, gl, status, calls, renderers, errors, cubes,
    comfort, furniture, cubeScene, workspaceEntry, client, scheduled, initialRenderer, gateOwners,
    owner: context.previewOwner, walkButtons, sound,fpsWrites,
    ownership(value, active = false) { busy = value; context.immersiveActive = active; },
    onDraw(callback) { onDraw = callback; }, setLost(value) { lost = value; },
    onCapabilityRefresh(callback) { onCapabilityRefresh = callback; },
    lose() { lost = true; return event(canvas, 'webglcontextlost'); },
    restore() { lost = false; return event(canvas, 'webglcontextrestored'); },
    event,
    next(time) {
      const next = scheduled.entries().next().value;
      assert.ok(next, 'the actual owner must schedule a frame');
      const [id, callback] = next; scheduled.delete(id);fpsNow=time??id*16;callback(fpsNow);
    },
  };
}

test('actual preview loss cancels its frame and invalidates GL resources even when getError is NO_ERROR', () => {
  const h = previewFixture(); h.owner.play();
  const stale = [...h.scheduled.values()][0];
  const event = h.lose();
  assert.equal(event.defaultPrevented, true, 'the real owner must request restoration');
  assert.equal(h.scheduled.size, 0);
  assert.equal(h.owner.renderer(), null);
  assert.match(h.status.textContent, /unavailable.*context lost/);
  assert.equal(h.owner.draw(), false);
  stale(32);
  assert.equal(h.scheduled.size, 0);
  assert.equal(h.calls.advances, 0);
  assert.equal(h.calls.draws, 0);
  assert.equal(h.calls.creates, 0);
  assert.equal(h.initialRenderer.disposed, 0, 'invalid GL handles are not reused or disposed while lost');
  assert.equal(h.gateOwners[0].disposed,1,'exterior owner retires even when handles are invalid');
  assert.deepEqual(h.errors, []);
});

test('actual preview waits for a healthy restored context and rebuilds only its renderer', () => {
  const h = previewFixture();
  const retained = { cubes: structuredClone(h.cubes), comfort: structuredClone(h.comfort.state),
    furniture: structuredClone(h.furniture.state) };
  h.lose();
  h.event(h.canvas, 'webglcontextrestored');
  assert.equal(h.scheduled.size, 0, 'an event cannot make a still-lost context healthy');
  assert.equal(h.calls.creates, 0);
  h.restore();
  assert.equal(h.calls.creates, 0, 'restoration rebuilds lazily in the actual draw owner');
  assert.equal(h.scheduled.size, 1);
  h.next();
  assert.equal(h.calls.creates, 1);
  assert.equal(h.calls.draws, 1);
  assert.notEqual(h.owner.renderer(), h.initialRenderer);
  assert.doesNotMatch(h.status.textContent, /unavailable/);
  assert.deepEqual({ cubes: h.cubes, comfort: h.comfort.state, furniture: h.furniture.state }, retained);
  assert.equal(h.calls.pagehides, 0);
  assert.equal(h.calls.stops, 0);
  assert.equal(h.calls.capabilities, 0, 'graphics recovery does not request a new permission or session');
});

test('actual preview survives repeated losses and an old queued frame cannot replace the restored generation', () => {
  const h = previewFixture();
  for (let cycle = 1; cycle <= 2; cycle++) {
    h.owner.play(); const stale = [...h.scheduled.values()][0];
    const oldRenderer = h.owner.renderer();
    h.lose(); h.restore();
    const restoredFrame = [...h.scheduled.keys()];
    stale(100 + cycle);
    assert.deepEqual([...h.scheduled.keys()], restoredFrame);
    assert.equal(h.calls.draws, cycle - 1);
    h.next();
    assert.equal(h.calls.creates, cycle);
    assert.equal(h.calls.draws, cycle);
    assert.notEqual(h.owner.renderer(), oldRenderer);
    assert.equal(oldRenderer.disposed, 0);
  }
  assert.equal(h.scheduled.size, 0, 'sleeping scene does not create a new render loop');
});

test('actual preview restoration cannot take pending, active or stopping XR ownership', async t => {
  for (const [phase, active] of [['pending', true], ['active', true], ['stopping', false]]) {
    await t.test(phase, () => {
      const h = previewFixture(); h.owner.play(); const stale = [...h.scheduled.values()][0];
      h.ownership(true, active); h.lose(); h.restore(); stale(16); h.owner.play();
      assert.equal(h.scheduled.size, 0);
      assert.equal(h.owner.draw(), false);
      assert.equal(h.calls.creates, 0);
      assert.equal(h.calls.draws, 0);
      assert.equal(h.calls.advances, 0);
      assert.equal(h.calls.pagehides, 0);
      h.ownership(false); h.owner.play(); h.next();
      assert.equal(h.calls.creates, 1, 'the existing owner may resume only after XR releases it');
    });
  }
});

test('actual preview pagehide blocks a late restoration and stale frame until the existing pageshow owner resumes', () => {
  const h = previewFixture(); h.owner.play(); const stale = [...h.scheduled.values()][0];
  h.lose(); h.event(h.window, 'pagehide', { persisted: true }); h.restore(); stale(16);
  assert.equal(h.scheduled.size, 0);
  assert.equal(h.owner.draw(), false);
  assert.equal(h.calls.draws, 0); assert.equal(h.calls.creates, 0);
  assert.equal(h.calls.pagehides, 1); assert.equal(h.calls.stops, 2);
  assert.equal(h.comfort.flushes, 1); assert.equal(h.furniture.flushes, 1);
  h.event(h.window, 'pageshow', { persisted: true }); h.next();
  assert.equal(h.calls.creates, 1);
  assert.equal(h.calls.capabilities, 0, 'the capability observer owns its separate pageshow refresh');
});

test('actual preview and capability observer resume together after BFCache without a duplicate or stale capability refresh', async () => {
  const h = previewFixture(), suspended = deferred(), timers = new Map(), observed = [];
  let probes = 0, nextTimer = 0;
  const observer = createHolodeckCapabilityObserver({
    navigatorRef: { xr: new EventTarget() }, windowRef: h.window, documentRef: h.document,
    inspect() {
      probes++;
      return probes === 1 ? suspended.promise : Promise.resolve({ immersiveSupported: true, reason: 'current' });
    },
    onCapability: capability => observed.push(capability),
    setTimeoutRef: callback => { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeoutRef: id => timers.delete(id),
  });
  h.onCapabilityRefresh(() => observer.refresh());
  const initial = observer.start();
  h.owner.play(); const staleFrame = [...h.scheduled.values()][0];
  h.lose(); h.event(h.window, 'pagehide', { persisted: true }); h.restore(); staleFrame(16);
  suspended.resolve({ immersiveSupported: false, reason: 'stale hidden result' });
  await initial;
  assert.equal(observed.length, 0, 'the suspended probe cannot publish after pagehide');
  assert.equal(h.scheduled.size, 0); assert.equal(timers.size, 0);
  assert.equal(h.calls.creates, 0); assert.equal(probes, 1);
  h.event(h.window, 'pageshow', { persisted: true });
  assert.equal(h.scheduled.size, 1); assert.equal(timers.size, 1);
  assert.equal(probes, 1, 'pageshow defers capability observation to its single observer');
  h.next();
  const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback());
  await flush();
  assert.equal(h.calls.creates, 1); assert.equal(h.calls.draws, 1);
  assert.equal(h.calls.capabilities, 0, 'preview resume cannot also call the capability wrapper');
  assert.equal(probes, 2); assert.equal(observed.length, 1);
  assert.deepEqual(observed[0], { immersiveSupported: true, reason: 'current' });
  assert.equal(timers.size, 0);
  observer.stop();
});

test('actual preview keeps restoration suspended while hidden and resumes through visibility ownership', () => {
  const h = previewFixture(); h.owner.play(); h.lose();
  h.document.hidden = true; h.event(h.document, 'visibilitychange'); h.restore();
  assert.equal(h.scheduled.size, 0); assert.equal(h.owner.draw(), false);
  assert.equal(h.calls.creates, 0); assert.equal(h.calls.advances, 0);
  h.document.hidden = false; h.event(h.document, 'visibilitychange'); h.next();
  assert.equal(h.calls.creates, 1); assert.equal(h.calls.draws, 1);
});

test('actual preview loss during a draw cannot publish success or keep invalid resources', async t => {
  for (const throws of [false, true]) await t.test(throws ? 'lost draw throws' : 'lost draw returns', () => {
    const h = previewFixture();
    h.onDraw(() => { h.setLost(true); if (throws) throw new Error('context lost during draw'); });
    assert.equal(h.owner.draw(), false);
    assert.equal(h.owner.renderer(), null);
    assert.match(h.status.textContent, /unavailable.*context lost/);
    assert.equal(h.scheduled.size, 0); assert.deepEqual(h.errors, []);
  });
});

test('the actual Enter handler requests XR in the click before any telemetry work; stalled telemetry cannot hold entry', { timeout: 1000 }, async () => {
  const telemetry = deferred(), startGate = deferred(), recorder = recorderFixture({ startGate });
  let activated = false, click;
  const h = fixture({ createTelemetry: () => telemetry.promise,
    request: () => { assert.equal(activated, true); return Promise.resolve(h.session); } });
  const viewportTextureImage = { complete: true, naturalWidth: 1248, naturalHeight: 832,
    decode() { h.events.push('decode'); return Promise.resolve(); } };
  const start = html.indexOf("    enterButton.addEventListener('click'");
  const end = html.indexOf("    pingButton.addEventListener('click'", start);
  assert.ok(start > 0 && end > start);
  const transferStart=html.indexOf('    function hideCompanions('),transferEnd=html.indexOf("    companionInput.addEventListener('change'",transferStart);
  assert.ok(transferStart>=0&&transferEnd>transferStart);
  const pageContext={
    workspaceEntry: h.entry, canvas: h.canvas, livingWorld:null,
    companionAccepted:null,companionAcceptedGeneration:-1,companionGeneration:0,companionVisible:null,companionPending:false,companionGeometryReader:null,previewCompanionGeometry:null,companionStaging:false,previewCompanionUploadFailed:false,companionInput:{value:'unaccepted-selection'},companionStatus:{},previewRenderer:null,refreshCompanionControls:()=>{},
    cubeScene: undefined, screen: undefined, comfort: undefined, furniture: undefined,
    lastCapability: { device: 'Quest/browser' }, controllerStatus: {}, viewportTextureImage, entryDiagnostic:null,sessionReason:{},
    document: { getElementById: () => ({}) },
    enterButton: { addEventListener: (_name, callback) => { click = callback; } },
  };
  vm.runInNewContext(gateStatusSource+'\n'+html.slice(transferStart,transferEnd)+'\n'+html.slice(start,end),pageContext);
  pageContext.livingWorld={};click();assert.deepEqual(h.events,[],'upper mode must not request XR');pageContext.livingWorld=null;
  activated = true;
  click();
  activated = false;
  assert.deepEqual(h.events, ['request']);assert.equal(pageContext.companionInput.value,'');assert.equal(pageContext.companionAccepted,null);
  await flush();
  assert.equal(h.states.at(-1).state, 'active');
  assert.equal(h.entry.isBusy(), true);
  assert.equal(h.renderers[0].textureImage, viewportTextureImage, 'the real page must pass its existing image through the immersive adapter');
  assert.ok(h.events.indexOf('request') < h.events.indexOf('decode'));
  assert.ok(h.events.indexOf('request') < h.events.indexOf('telemetry'));
  telemetry.resolve(recorder);
  await flush();
  assert.equal(recorder.starts, 1);
  assert.deepEqual(recorder.sessions, [h.session]);
  assert.equal(h.states.at(-1).state, 'active');
  await h.session.end();
  startGate.resolve();
  await flush();
  assert.equal(recorder.ends, 1);
  assert.equal(h.entry.isBusy(), false);
});

test('pending and active entries reject overlapping clicks, including a late capability probe', async () => {
  const grant = deferred(), capability = deferred();
  const h = fixture({ request: () => grant.promise });
  const first = h.entry.enter();
  assert.equal((await h.entry.enter()).busy, true);
  const enterButton = { disabled: false };
  const source = html.slice(html.indexOf('    function applyCapabilities('), html.indexOf('    async function refreshCapabilities('));
  const context = vm.createContext({ workspaceEntry: h.entry, enterButton, lastCapability: null, livingWorld:null,
    webxrStatus: {}, deviceStatus: {}, sessionReason: {} });
  vm.runInContext(source + '\napply = applyCapabilities;', context);
  const observer = createHolodeckCapabilityObserver({
    navigatorRef: {}, windowRef: new EventTarget(), documentRef: { hidden: false },
    inspect: () => capability.promise, onCapability: context.apply,
  });
  const refresh = observer.start();
  capability.resolve({ immersiveSupported: true, device: 'Quest/browser', reason: 'available' });
  await refresh;
  assert.equal(enterButton.disabled, true);
  observer.stop();
  grant.resolve(h.session);
  assert.equal((await first).ok, true);
  assert.equal((await h.entry.enter()).busy, true);
  assert.equal(h.events.filter(value => value === 'request').length, 1);
  await h.session.end();
  assert.equal(h.entry.isBusy(), false);
});

test('actual pagehide invalidates a pending request and closes a late grant without graphics or adoption', async () => {
  const grant = deferred();
  const h = fixture({ request: () => grant.promise });
  const result = h.entry.enter();
  let pagehide;
  const source = html.split('\n').find(line => line.includes("window.addEventListener('pagehide'"));
  assert.ok(source);
  const sound = gateSoundFixture();
  assert.equal(sound.control.updateFrame(inGateCamera(), true), true);
  assert.equal(sound.button.disabled, false);
  const cleanup=[];
  vm.runInNewContext(gateStatusSource+'\n'+gateDiscardSource+'\n'+source, {
    previewPageHidden: false, stopPreviewFrame() {}, gatePreviewSound: sound.control, document:{getElementById:()=>({})},
    previewGateExterior:{dispose(){cleanup.push('gate-owner')}},previewRenderer:{dispose(){cleanup.push('renderer')}},
    hideCompanions(){cleanup.push('hide');},leaveLivingDeck(){cleanup.push('leave');},
    workspaceEntry: h.entry, comfort: { flush() {} }, furniture: { flush() {} },
    stopMicTest() {}, cubeScene: { stop() {} }, client: { pagehide() {} },
    window: { addEventListener: (_name, callback) => { pagehide = callback; } },
  });
  pagehide({ persisted: true });
  assert.deepEqual(cleanup,['hide','leave','gate-owner','renderer']);
  assert.equal(sound.button.disabled, true);
  assert.equal(sound.contextRequests(), 0);
  assert.equal(h.entry.isBusy(), true);
  assert.equal((await h.entry.enter()).busy, true);
  grant.resolve(h.session);
  assert.equal((await result).ok, false);
  await flush();
  assert.equal(h.session.endCalls, 1);
  assert.equal(h.events.includes('graphics'), false);
  assert.equal(h.events.includes('renderer'), false);
  assert.equal(h.states.some(value => value.state === 'active'), false);
  assert.equal(h.entry.isBusy(), false);
});

test('stopping during asynchronous graphics setup prevents later reference-space work and rendering', async () => {
  const graphics = deferred();
  const h = fixture({ graphics });
  const result = h.entry.enter();
  await flush();
  assert.equal(h.events.includes('graphics'), true);
  h.entry.stop();
  assert.equal(h.entry.isBusy(), true, 'the setup continuation still owns the pending attempt');
  assert.equal((await result).ok, false);
  assert.equal(h.entry.isBusy(), false, 'proven session closure does not wait for graphics completion');
  assert.equal(h.session.referenceRequests, 0);
  assert.equal(h.renderers.length, 0);
  assert.equal(h.session.endCalls, 1);
  const next = sessionFixture();
  assert.equal((await h.entry.enter({ canvas: { getContext: () => ({}) },
    navigatorRef: { xr: { requestSession: () => Promise.resolve(next) } } })).ok, true);
  graphics.resolve();
  await flush();
  assert.equal(h.renderers.length, 1);
  assert.equal(h.renderers[0].disposed, 0);
  assert.equal(h.entry.isBusy(), true);
  await next.end();
});

test('an external session end during reference-space setup prevents adoption and does not request another space', async () => {
  const referenceSpace = deferred(), session = sessionFixture({ referenceSpace });
  const h = fixture({ session });
  const result = h.entry.enter();
  await flush();
  assert.equal(session.referenceRequests, 1);
  session.dispatchEvent(new Event('end'));
  assert.equal(h.entry.isBusy(), true);
  assert.equal((await result).ok, false);
  referenceSpace.reject(new Error('floor unavailable after end'));
  await flush();
  assert.equal(session.referenceRequests, 1);
  assert.equal(h.renderers.length, 0);
  assert.equal(h.entry.isBusy(), false);
});

test('an actual end event settles cleanup even when the end call itself remains pending', async () => {
  const never = deferred(), session = sessionFixture();
  session.end = function () { this.endCalls += 1; this.dispatchEvent(new Event('end')); return never.promise; };
  const h = fixture({ session, rendererError: new Error('renderer failed') });
  assert.equal((await h.entry.enter()).ok, false);
  assert.equal(h.entry.isBusy(), false);
  never.resolve();
});

test('a reentrant stop from active publication cannot return successful entry, while a healthy entry can', async () => {
  const session = sessionFixture();
  let entry;
  entry = createHolodeckEntryLifecycle({
    enterRoom: options => enterHolodeckBaseline({ ...options,
      navigatorRef: { xr: { requestSession: () => Promise.resolve(session) } },
      canvas: { getContext: () => ({}) }, xrWebGLLayerCtor: class {},
      rendererFactory: () => ({ geometry: {}, dispose() {} }),
    }),
    onState: ({ state }) => { if (state === 'active') entry.stop(); },
  });
  assert.equal((await entry.enter()).ok, false);
  assert.equal(session.endCalls, 1);
  assert.equal(entry.isBusy(), false);
  const healthy = fixture();
  assert.equal((await healthy.entry.enter()).ok, true);
  await healthy.session.end();
});

test('late telemetry cannot attach to an ended session or overwrite a newer session status', async () => {
  const oldFactory = deferred(), oldRecorder = recorderFixture(), newRecorder = recorderFixture();
  const sessions = [sessionFixture(), sessionFixture()];
  let telemetryCount = 0, requestCount = 0, oldStatus;
  const h = fixture({ request: () => Promise.resolve(sessions[requestCount++]),
    createTelemetry: options => {
      if (telemetryCount++ === 0) { oldStatus = options.onStatus; return oldFactory.promise; }
      return newRecorder;
    } });
  await h.entry.enter();
  await sessions[0].end();
  await h.entry.enter();
  await flush();
  oldFactory.resolve(oldRecorder);
  await flush();
  oldStatus({ state: 'live', detail: 'obsolete session' });
  assert.equal(oldRecorder.starts, 0);
  assert.equal(oldRecorder.ends, 1);
  assert.deepEqual(oldRecorder.sessions, []);
  assert.deepEqual(newRecorder.sessions, [sessions[1]]);
  assert.equal(newRecorder.ends, 0);
  assert.equal(h.telemetryStatuses.some(value => value.detail === 'obsolete session'), false);
  assert.equal(h.states.at(-1).state, 'active');
  sessions[0].dispatchEvent(new Event('end'));
  assert.equal(h.entry.isBusy(), true);
  assert.equal(h.renderers[1].disposed, 0);
  await sessions[1].end();
});

test('telemetry factory and start failures degrade observation without preventing or stopping the room', async t => {
  for (const point of ['factory-throw', 'factory-reject', 'start-throw', 'start-reject']) {
    await t.test(point, async () => {
      const recorder = recorderFixture();
      if (point === 'start-throw') recorder.start = () => { throw new Error(point); };
      if (point === 'start-reject') recorder.start = () => Promise.reject(new Error(point));
      const h = fixture({ createTelemetry: () => {
        if (point === 'factory-throw') throw new Error(point);
        if (point === 'factory-reject') return Promise.reject(new Error(point));
        return recorder;
      } });
      assert.equal((await h.entry.enter()).ok, true);
      await flush();
      assert.equal(h.entry.isBusy(), true);
      assert.equal(h.session.endCalls, 0);
      assert.equal(h.states.at(-1).state, 'active');
      assert.match(h.telemetryStatuses.at(-1).detail, new RegExp(point));
      await h.session.end();
    });
  }
});

test('unavailable XR, synchronous request errors and rejected permission keep failure reasons and release entry', async t => {
  for (const point of ['unavailable', 'request-throw', 'request-reject']) {
    await t.test(point, async () => {
      const h = fixture({ request: () => {
        if (point === 'request-throw') throw new Error(point);
        return Promise.reject(new Error(point));
      } });
      const options = point === 'unavailable' ? { navigatorRef: {} } : {};
      const result = await h.entry.enter(options);
      assert.equal(result.ok, false);
      assert.match(result.reason, point === 'unavailable' ? /unavailable/ : new RegExp(point));
      assert.equal(h.states.at(-1).state, 'failed');
      assert.equal(h.entry.isBusy(), false);
      assert.equal(h.renderers.length, 0);
    });
  }
});

test('synchronous canvas and renderer failures close the granted session and keep the concrete error', async t => {
  for (const point of ['canvas', 'renderer']) {
    await t.test(point, async () => {
      const h = fixture({ rendererError: point === 'renderer' ? new Error('renderer failed') : null });
      const options = point === 'canvas' ? { canvas: { getContext() { throw new Error('canvas failed'); } } } : {};
      const result = await h.entry.enter(options);
      assert.equal(result.ok, false);
      assert.match(result.reason, new RegExp(point + ' failed'));
      assert.equal(h.session.endCalls, 1);
      assert.equal(h.entry.isBusy(), false);
      assert.equal(h.states.at(-1).state, 'failed');
    });
  }
});

test('unproven session closure holds entry until the actual end event, instead of permitting an overlapping grant', async () => {
  const session = sessionFixture({ endError: new Error('end failed') });
  const h = fixture({ session, rendererError: new Error('setup failed') });
  assert.equal((await h.entry.enter()).ok, false);
  assert.equal(h.entry.isBusy(), true);
  assert.equal(h.states.at(-1).state, 'stopping');
  assert.equal((await h.entry.enter()).busy, true);
  assert.equal(h.events.filter(value => value === 'request').length, 1);
  session.dispatchEvent(new Event('end'));
  assert.equal(h.entry.isBusy(), false);
});

test('stopping inside a frame callback disposes only that room and never rearms its frame loop', async () => {
  const recorder = recorderFixture();
  const h = fixture({ createTelemetry: async () => recorder });
  await h.entry.enter({ onFrame: () => h.entry.stop() });
  await flush();
  const oldFrame = h.session.frame;
  const before = h.session.frameRequests;
  oldFrame(0, frame(h.session));
  await flush();
  assert.equal(h.session.frameRequests, before);
  assert.equal(h.renderers[0].disposed, 1);
  assert.equal(recorder.frames, 1);
  assert.equal(recorder.ends, 1);
  oldFrame(16, frame(h.session));
  assert.equal(h.renderers[0].draws, 1);
  assert.equal(recorder.frames, 1);
});

test('immersive texture decode waits after the synchronous XR request and forwards the same ready image', async () => {
  const decoded = deferred();
  const h = fixture();
  const textureImage = { complete: false, naturalWidth: 0, naturalHeight: 0,
    decode() { h.events.push('decode'); return decoded.promise; } };
  const pending = h.entry.enter({ textureImage });
  assert.deepEqual(h.events, ['request']);
  await flush();
  assert.ok(h.events.indexOf('request') < h.events.indexOf('decode'));
  assert.equal(h.events.includes('graphics'), false);
  assert.equal(h.renderers.length, 0);
  assert.equal(h.entry.isBusy(), true);
  Object.assign(textureImage, { complete: true, naturalWidth: 1248, naturalHeight: 832 });
  decoded.resolve();
  assert.equal((await pending).ok, true);
  assert.equal(h.renderers[0].textureImage, textureImage);
  await h.session.end();
  assert.equal(h.renderers[0].disposed, 1);
  assert.equal(h.entry.isBusy(), false);
});

test('texture decode failures and broken image dimensions close the direct adapter grant without a renderer', async t => {
  const images = {
    'decode rejects': { complete: false, naturalWidth: 0, naturalHeight: 0,
      decode: () => Promise.reject(new Error('texture decode rejected')) },
    'decode throws': { complete: true, naturalWidth: 1248, naturalHeight: 832,
      decode() { throw new Error('texture decode threw'); } },
    'decoded image has no pixels': { complete: true, naturalWidth: 0, naturalHeight: 0,
      decode: () => Promise.resolve() },
    'unloaded image without decode': { complete: false, naturalWidth: 1248, naturalHeight: 832 },
  };
  for (const [name, textureImage] of Object.entries(images)) await t.test(name, async () => {
    const h = fixture();
    const result = await enterHolodeckBaseline({ ...h.room, textureImage });
    assert.equal(result.ok, false);
    assert.match(result.reason, /texture|Viewport/);
    assert.equal(h.session.endCalls, 1, 'the direct adapter must close its own grant');
    assert.equal(h.renderers.length, 0);
    assert.equal(h.events.includes('graphics'), false);
    assert.equal(h.session.frameRequests, 0);
  });
});

test('stop, actual pagehide and external end cancel delayed texture decode without adopting late completion', async t => {
  for (const mode of ['stop', 'pagehide', 'external-end']) await t.test(mode, async () => {
    const decoded = deferred();
    const h = fixture();
    const textureImage = { complete: false, naturalWidth: 0, naturalHeight: 0,
      decode: () => decoded.promise };
    const pending = h.entry.enter({ textureImage });
    await flush();
    assert.equal(h.entry.isBusy(), true);
    if (mode === 'stop') h.entry.stop();
    else if (mode === 'external-end') await h.session.end();
    else {
      let pagehide;
      const source = html.split('\n').find(line => line.includes("window.addEventListener('pagehide'"));
      assert.ok(source);
      const sound = gateSoundFixture();
      assert.equal(sound.control.updateFrame(inGateCamera(), true), true);
      const cleanup=[];
      vm.runInNewContext(gateStatusSource+'\n'+gateDiscardSource+'\n'+source, {
        previewPageHidden: false, stopPreviewFrame() {}, gatePreviewSound: sound.control, document:{getElementById:()=>({})},
        previewGateExterior:{dispose(){cleanup.push('gate-owner')}},previewRenderer:{dispose(){cleanup.push('renderer')}},
        hideCompanions(){cleanup.push('hide');},leaveLivingDeck(){cleanup.push('leave');},
        workspaceEntry: h.entry, comfort: { flush() {} }, furniture: { flush() {} },
        stopMicTest() {}, cubeScene: { stop() {} }, client: { pagehide() {} },
        window: { addEventListener: (_name, callback) => { pagehide = callback; } },
      });
      pagehide({ persisted: true });
      assert.deepEqual(cleanup,['hide','leave','gate-owner','renderer']);
      assert.equal(sound.button.disabled, true);
      assert.equal(sound.contextRequests(), 0);
    }
    assert.equal((await pending).ok, false);
    assert.equal(h.session.endCalls, 1);
    assert.equal(h.entry.isBusy(), false);
    assert.equal(h.renderers.length, 0);
    assert.equal(h.session.frameRequests, 0);
    decoded.reject(new Error('late texture decode failure after session closed'));
    await flush();
    assert.equal(h.renderers.length, 0);
    assert.equal(h.states.some(value => value.state === 'active'), false);
  });
});

test('optional texture preserves null compatibility and accepts decoded canvas-like sources', async () => {
  for (const textureImage of [null, { width: 1248, height: 832 }]) {
    const h = fixture();
    assert.equal((await h.entry.enter({ textureImage })).ok, true);
    assert.equal(h.renderers[0].textureImage, textureImage);
    await h.session.end();
  }
});

test('preview walk advances through the shared corridor, pauses while XR owns the canvas, and exits to the preserved camera',()=>{
  const h=previewFixture({finePointer:false}),toggle=h.document.getElementById('preview-walk-mode');
  const location=h.document.getElementById('preview-walk-location');
  const keyboard=h.document.getElementById('comfort-preview'),cubes=h.document.getElementById('cube-inspect');
  assert.equal(h.owner.draw(),true);
  const original=JSON.stringify(h.owner.renderer().camera.eye);
  h.event(toggle,'click');
  assert.equal(toggle.textContent,'Stop lower-room preview');
  assert.equal(location.textContent,'Holodeck');
  assert.equal(keyboard.disabled,true);assert.equal(cubes.disabled,true);
  const forward=h.walkButtons[0], areas=[];
  for(let i=0;i<20;i++){h.event(forward,'click');if(location.textContent!==areas.at(-1))areas.push(location.textContent);}
  assert.deepEqual(areas,['Holodeck','Corridor','Gate Room']);
  assert.equal(h.sound.button.disabled,false,'a healthy rendered Gate pose permits an explicit sound click');
  assert.equal(h.sound.contextRequests(),0,'walking into the Gate never opens an audio graph');
  const reached=JSON.stringify(h.owner.renderer().camera.eye);
  h.ownership(true,true);h.event(forward,'click');
  assert.equal(JSON.stringify(h.owner.renderer().camera.eye),reached);
  h.ownership(false);h.event(toggle,'click');
  assert.equal(toggle.textContent,'Walk lower rooms (limited preview)');assert.equal(location.hidden,true);
  assert.equal(h.sound.button.disabled,true,'leaving the Gate invalidates the sound control');
  assert.equal(keyboard.disabled,false);assert.equal(cubes.disabled,false);
  assert.equal(JSON.stringify(h.owner.renderer().camera.eye),original);
  assert.deepEqual(h.errors,[]);
});

const emptySolidGeometry = () => ({ positions:[], colors:[], solidPositions:[], solidColors:[], normals:[], emissions:[], texCoords:[] });
const close = (a,b) => Math.abs(a-b)<1e-5;
function solidTriangles(points) {
  return Array.from({length:points.length/9},(_,i)=>Array.from(points.slice(9*i,9*i+9)));
}
function triangleCovers(x,y,points) {
  const vertices=[0,3,6].map(i=>[points[i],points[i+1]]);
  const sides=vertices.map(([ax,ay],i)=>{
    const [bx,by]=vertices[(i+1)%3];return (bx-ax)*(y-ay)-(by-ay)*(x-ax);
  });
  return Math.abs(sides.reduce((sum,v)=>sum+v,0))>1e-8 &&
    (sides.every(v=>v>=-1e-8)||sides.every(v=>v<=1e-8));
}

test('both real entrance meshes block side shoulders and roof while preserving the sightline through the passage',()=>{
  const gate=appendGateRoomToHolodeckGeometry(emptySolidGeometry());
  const holodeck=createHolodeckRoomGeometry({gateRoomPreview:true});
  const apertureHalf=CORRIDOR_PASSAGE.width/2-.1;
  const behind=[{geometry:holodeck,plane:HOLODECK_ROOM.backZ,headerPlane:HOLODECK_ROOM.backZ,
    side:CORRIDOR_ENTRANCE.halfWidth},
  {geometry:gate,plane:TRANSFORMED_GATE_ROOM.frontZ,headerPlane:TRANSFORMED_GATE_ROOM.frontZ+.01,side:apertureHalf}];
  for(const {geometry,plane,headerPlane,side} of behind){
    const at=z=>solidTriangles(geometry.solidPositions).filter(t=>[2,5,8].every(i=>close(t[i],z)));
    const wall=at(plane),header=at(headerPlane);
    for(const x of [-3.6,-side-.02,side+.02,3.6])for(const y of [.2,1.6,2.8]){
      assert(wall.some(t=>triangleCovers(x,y,t)),'an entrance shoulder must occlude the next room');
    }
    for(const x of [-apertureHalf+.1,0,apertureHalf-.1]){
      assert(!wall.some(t=>triangleCovers(x,1.6,t)),'eye-level doorway must stay open');
      assert(header.some(t=>triangleCovers(x,CORRIDOR_PASSAGE.height+.08,t)),'no sightline above the corridor roof');
    }
  }
});

test('corridor side has two non-degenerate triangles and the roof stays out of the viewport texture band and cornice overlap',()=>{
  const g=emptySolidGeometry();addCorridorEntrance(g);
  const right=CORRIDOR_PASSAGE.width/2-.1,end=CORRIDOR_ENTRANCE.z+CORRIDOR_PASSAGE.length;
  const walls=[],roofs=[],overlaps=[];
  solidTriangles(g.solidPositions).forEach((t,i)=>{
    if([0,3,6].every(j=>close(t[j],right))&&close(Math.min(t[2],t[5],t[8]),CORRIDOR_ENTRANCE.z)&&
      close(Math.max(t[2],t[5],t[8]),end)){
      const area=Math.abs((t[4]-t[1])*(t[8]-t[2])-(t[5]-t[2])*(t[7]-t[1]))/2;
      if(area>1e-8)walls.push(area);
    }
    if(![1,4,7].every(j=>close(t[j],CORRIDOR_PASSAGE.height)))return;
    const area=Math.abs((t[3]-t[0])*(t[8]-t[2])-(t[6]-t[0])*(t[5]-t[2]))/2;
    if(area<=1e-8||Math.min(t[2],t[5],t[8])>=end-1e-5)return;
    const shade=g.emissions[i*3];
    if(shade>.55&&shade<.99)roofs.push(area);else overlaps.push(area);
  });
  assert.equal(walls.length,2);
  assert(walls.every(a=>close(a,CORRIDOR_PASSAGE.height*CORRIDOR_PASSAGE.length/2)));
  assert.equal(roofs.length,2);
  assert(roofs.every(a=>close(a,right*CORRIDOR_PASSAGE.length)));
  assert.deepEqual(overlaps,[],'no other triangles should share the roof depth before the exit');
});

test('XR entry diagnostics wait for a visible returned view, then report it once', async () => {
  const h=fixture(), progress=[];
  const pending=h.entry.enter({onEntryProgress: value=>progress.push(value)});
  assert.deepEqual(h.events,['request'],'diagnostic never precedes the trusted immersive request');
  assert.equal((await pending).ok,true);
  assert.deepEqual(progress.map(p=>p.stage),['session-granted','graphics-layer','reference-space','first-frame']);
  assert.equal(progress.at(-1).state,'waiting');
  h.renderers[0].drawFrame=()=>({poseAvailable:false,viewCount:0});
  h.session.frame(0,{session:h.session,getViewerPose:()=>null});
  assert.equal(progress.at(-1).stage,'first-frame');
  h.renderers[0].drawFrame=()=>({poseAvailable:true,viewCount:2});
  h.session.visibilityState='hidden';
  h.session.frame(16,frame(h.session));
  assert.equal(progress.at(-1).stage,'first-frame');
  h.session.visibilityState='visible';
  h.session.frame(32,frame(h.session));
  h.session.frame(48,frame(h.session));
  assert.equal(progress.filter(p=>p.stage==='first-view').length,1);
  assert.match(progress.at(-1).detail,/2 views.*physical display remains unverified/);
  await h.session.end();
});

test('XR frame failure reports actual error without rearming or retrying, then genuine end allows re-entry',async()=>{
  const first=sessionFixture(),second=sessionFixture();let selected=first;
  const h=fixture({session:first,request:()=>Promise.resolve(selected)}),one=[],two=[];
  assert.equal((await h.entry.enter({onEntryProgress:p=>one.push(p)})).ok,true);
  h.renderers[0].drawFrame=()=>{throw Error('fixture frame draw failure');};
  const oldFrame=first.frame,before=first.frameRequests,closing=deferred();
  first.end=()=>{first.endCalls++;return closing.promise;};
  const requestsBefore=h.events.filter(e=>e==='request').length;
  assert.doesNotThrow(()=>oldFrame(0,frame(first)));
  assert.equal(first.frameRequests,before);
  assert.equal(one.at(-1).stage,'frame-render');
  assert.equal(one.at(-1).state,'failed');
  assert.match(one.at(-1).detail,/fixture frame draw failure/);
  assert.equal(first.endCalls,1,'request closure of exactly the owned session');
  assert.equal(h.entry.isBusy(),true);
  oldFrame(8,frame(first));
  assert.equal(first.frameRequests,before);assert.equal(first.endCalls,1);
  assert.equal(h.renderers[0].disposed,1);
  assert.equal((await h.entry.enter()).busy,true);
  assert.equal(h.events.filter(e=>e==='request').length,requestsBefore);
  assert.notEqual(h.states.at(-1).state,'ended');
  closing.resolve();await flush();
  assert.equal(h.entry.isBusy(),false);
  assert.equal(h.states.at(-1).state,'ended');
  assert.match(one.at(-1).detail,/fixture frame draw failure.*XR session closed/);
  selected=second;
  assert.equal((await h.entry.enter({onEntryProgress:p=>two.push(p)})).ok,true);
  const oldCount=one.length;
  oldFrame(16,frame(first));
  assert.equal(one.length,oldCount,'obsolete callback cannot report against new entry');
  assert.equal(two.at(-1).stage,'first-frame');
  second.frame(0,frame(second));
  assert.equal(two.at(-1).stage,'first-view');
  await second.end();
});

test('XR rejected frame-close remains owner-held until native end, with no retry',async()=>{
  const session=sessionFixture({endError:new Error('fixture close rejection')}),events=[];
  const h=fixture({session});
  assert.equal((await h.entry.enter({onEntryProgress:p=>events.push(p)})).ok,true);
  h.renderers[0].drawFrame=()=>{throw Error('fixture draw failed');};
  const frameCallback=session.frame,before=session.frameRequests;
  frameCallback(0,frame(session));await flush();
  assert.equal(session.endCalls,1);assert.equal(h.entry.isBusy(),true);
  assert.match(events.at(-1).detail,/fixture draw failed.*fixture close rejection.*Waiting/);
  h.entry.stop();frameCallback(16,frame(session));await flush();
  assert.equal(session.endCalls,1);assert.equal(session.frameRequests,before);
  assert.equal((await h.entry.enter()).busy,true);
  assert.notEqual(h.states.at(-1).state,'ended');
  session.dispatchEvent(new Event('end'));await flush();
  assert.equal(h.entry.isBusy(),false);assert.equal(h.states.at(-1).state,'ended');
  assert.match(events.at(-1).detail,/fixture draw failed.*XR session closed/);
});

test('page retains actual frame diagnostic after ending and only reports returned views',()=>{
  assert.match(html,/onEntryProgress: progress=>\{entryDiagnostic=progress;sessionReason\.textContent=progress\.detail;\s*if\(progress\.stage==='frame-render'&&progress\.state==='failed'\)sessionStatus\.textContent='stopping';\}/);
  assert.match(html,/entryDiagnostic\?\.stage==='frame-render'&&entryDiagnostic\.state==='failed'\?entryDiagnostic\.detail/);
});


test('first-open entry remains visibly disabled until bound capability is ready',()=>{
  assert.match(html,/<button type="button" id="enter-holodeck" disabled aria-describedby="session-reason">Preparing Spatial Workspace…<\/button>/);
  const listener=html.indexOf("    enterButton.addEventListener('click'"), start=html.indexOf('    void capabilityObserver.start();');
  assert.ok(listener>0&&start>listener,'capability admission must follow actual click binding');
  let busy=false;
  const enterButton={disabled:true,textContent:'Preparing Spatial Workspace…'}, sessionReason={};
  const source=html.slice(html.indexOf('    function applyCapabilities('),html.indexOf('    async function refreshCapabilities('));
  const context=vm.createContext({workspaceEntry:{isBusy:()=>busy},enterButton,lastCapability:null,livingWorld:null,
    webxrStatus:{},deviceStatus:{},sessionReason});
  vm.runInContext(source+'\napply=applyCapabilities;',context);
  context.apply({immersiveSupported:false,webxrAvailable:true,device:'Quest/browser',reason:'waiting for headset'});
  assert.equal(enterButton.disabled,true);
  assert.equal(sessionReason.textContent,'waiting for headset');
  context.apply({immersiveSupported:true,webxrAvailable:true,device:'Quest/browser',reason:'supported'});
  assert.equal(enterButton.disabled,false);
  assert.equal(enterButton.textContent,'Enter Spatial Workspace');
  busy=true;
  context.apply({immersiveSupported:true,webxrAvailable:true,device:'Quest/browser',reason:'supported'});
  assert.equal(enterButton.disabled,true);
});

test('normal supported desktop shows one unified walk entrance and the hidden limited route cannot enter',()=>{
  const desktop=previewFixture();desktop.owner.play();
  assert.equal(desktop.owner.draw(),true);
  const limited=desktop.document.getElementById('preview-walk-mode'),unified=desktop.document.getElementById('living-deck-walk');
  assert.equal(limited.hidden,true);assert.equal(limited.disabled,true);
  assert.equal(unified.hidden,false);assert.equal(unified.disabled,false);
  assert.equal(unified.textContent,'Walk Spatial Workspace');
  const before=JSON.stringify(desktop.owner.renderer().camera.eye);
  desktop.event(limited,'click');
  assert.equal(JSON.stringify(desktop.owner.renderer().camera.eye),before);
  const fallback=previewFixture({finePointer:false});fallback.owner.play();
  assert.equal(fallback.owner.draw(),true);
  assert.equal(fallback.document.getElementById('living-deck-walk').hidden,true);
  const lower=fallback.document.getElementById('preview-walk-mode');
  assert.equal(lower.hidden,false);assert.equal(lower.textContent,'Walk lower rooms (limited preview)');
});

test('Cube diagnostic mirrors only admitted integer samples, deduplicates writes and expires without a new frame',()=>{
  let now=100,serial=0;const scheduled=new Map(),writes=[];
  const mirror=createFrameRateCubeDiagnostic({write:x=>writes.push(x),now:()=>now,
    setTimeoutRef:fn=>{const id=++serial;scheduled.set(id,fn);return id;},clearTimeoutRef:id=>scheduled.delete(id)});
  mirror.publish('preview',90,100);assert.deepEqual(writes,['90 fps · browser preview']);assert.equal(scheduled.size,1);
  for(let i=0;i<20;i++){now+=10;mirror.publish('preview',90,now);}
  assert.equal(writes.length,1);assert.equal(serial,1,'same value does not create a timer per frame');
  const [id,first]=scheduled.entries().next().value;scheduled.delete(id);now=351;first();
  assert.equal(writes.length,1);assert.equal(scheduled.size,1,'existing deadline follows last successful callback');
  const [next,expiry]=scheduled.entries().next().value;scheduled.delete(next);now=551;expiry();
  assert.equal(writes.at(-1),'Stale · browser preview');
  mirror.publish('preview',NaN,now);assert.equal(writes.at(-1),'Unavailable · browser preview');
  mirror.publish('preview',120,now);const queued=[...scheduled.values()][0];
  mirror.select('immersive');mirror.publish('preview',90,now);assert.equal(writes.at(-1),'Unavailable · immersive app');
  mirror.publish('immersive',90,now);queued();assert.equal(writes.at(-1),'90 fps · immersive app');
  mirror.publish('immersive',1000,now);assert.equal(writes.at(-1),'Unavailable · immersive app');
  mirror.publish('immersive',90,now-251);assert.equal(writes.at(-1),'Stale · immersive app');
  mirror.clear('immersive','stopped');assert.equal(writes.at(-1),'Stopped · immersive app');assert.equal(scheduled.size,0);
});

test('XR diagnostic receives the very same value passed to the Cube, not the independent telemetry frame',async()=>{
  const first=sessionFixture(),second=sessionFixture();let selected=first;
  const h=fixture({session:first,request:()=>Promise.resolve(selected)}),samples=[],drawn=[],telemetryFrames=[];
  assert.equal((await h.entry.enter({onFrameRateSample:(...args)=>samples.push(args),onFrame:f=>telemetryFrames.push(f)})).ok,true);
  h.renderers[0].drawFrame=(_frame,_space,{cube})=>{drawn.push(cube.frameRateSample);return {poseAvailable:true,viewCount:2};};
  for(let i=0;i<32;i++)h.session.frame(100+i*1000/90,frame(h.session));
  assert.deepEqual(samples.map(sample=>sample[0]),drawn);assert.ok(drawn.includes(90));
  assert.ok(telemetryFrames.every(f=>!Object.hasOwn(f,'frameRateSample')));
  h.session.frame(800,frame(h.session));assert.equal(drawn.at(-1),null);assert.equal(samples.at(-1)[0],null);
  h.session.visibilityState='hidden';h.session.dispatchEvent(new Event('visibilitychange'));
  assert.equal(samples.at(-1)[0],null);
  const old=h.session.frame;await h.session.end();assert.deepEqual(samples.at(-1),[null,null,'stopped']);
  const count=samples.length,newSamples=[];selected=second;
  assert.equal((await h.entry.enter({onFrameRateSample:(...args)=>newSamples.push(args)})).ok,true);
  second.frame(900,frame(second));assert.equal(newSamples.at(-1)[0],null);
  const newCount=newSamples.length;old(1000,frame(h.session));assert.equal(samples.length,count);assert.equal(newSamples.length,newCount);
  await second.end();
});

test('ordinary preview diagnostic matches the clean Cube render and stops when the Cube rests',()=>{
  const h=previewFixture();h.cubes[1].sleeping=false;h.owner.play();
  for(let i=0;i<32;i++)h.next(100+i*1000/90);
  assert.equal(h.initialRenderer.camera.cube.frameRateSample,90);
  assert.equal(h.fpsWrites.at(-1),'90 fps · browser preview');
  h.cubes[1].sleeping=true;h.next(500);
  assert.equal(h.initialRenderer.camera.cube.frameRateSample,null);
  assert.equal(h.fpsWrites.at(-1),'Stopped · browser preview');assert.equal(h.scheduled.size,0);
});
