import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sampleHolodeckControls,
  createHolodeckLocomotion,
  applyHolodeckLocomotionToView,
} from '../apps/spatial-bridge/holodeck-locomotion-v1.mjs';
import { HOLODECK_ROOM, HOLODECK_BODY_RADIUS } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { enterHolodeckBaseline } from '../apps/spatial-bridge/holodeck-baseline-v0.mjs';

const close = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const buttons = (index = -1) => Array.from({ length: 16 }, (_, i) => ({ pressed: i === index }));
const xbox = (axes = [0, 0, 0, 0], extra = {}) => ({
  mapping: 'standard', connected: true, index: 0, axes, buttons: buttons(), ...extra,
});
const quest = (handedness, axes = [0, 0, 0, 0], extra = {}) => ({
  handedness, targetRayMode: 'tracked-pointer',
  gamepad: { mapping: 'xr-standard', connected: true, axes, buttons: buttons(), ...extra },
});
const pose = (x = 0, z = 0, yaw = 0) => ({ transform: {
  position: { x, y: 1.7, z }, orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
} });
const input = (axes = [0, 0, 0, 0], extra = {}) => sampleHolodeckControls({ gamepads: [xbox(axes, extra)] });
const neutral = input();
function ready(head = pose()) {
  const locomotion = createHolodeckLocomotion();
  locomotion.update({ time: 0, pose: head, input: neutral });
  return locomotion;
}

test('Xbox and Quest stick layouts produce identical walking and smooth-turn commands', () => {
  const a = input([0.4, -0.8, 0.7, 0]);
  const b = sampleHolodeckControls({ inputSources: [
    quest('left', [0, 0, 0.4, -0.8]), quest('right', [0, 0, 0.7, 0]),
  ] });
  for (const field of ['moveX', 'moveY', 'turn', 'reset']) assert.equal(a[field], b[field]);
  assert.equal(input([0, 0, 0, 0], { buttons: buttons(11) }).reset, true);
  assert.equal(sampleHolodeckControls({ inputSources: [quest('right', [0, 0, 0, 0], { buttons: buttons(3) })] }).reset, true);
});

test('drift, absent devices, unsupported mappings and disconnected gamepads are ignored', () => {
  const drift = input([0.08, -0.08, 0.1, 0]);
  assert.equal(drift.moveX, 0);
  assert.equal(drift.moveY, 0);
  for (const pad of [null, xbox([], { connected: false }), xbox([1, 1, 1, 1], { mapping: '' }), xbox([1, 1])]) {
    assert.equal(sampleHolodeckControls({ gamepads: [pad] }).source, 'none');
  }
  assert.equal(sampleHolodeckControls({ inputSources: [quest('left', [1, 1])] }).source, 'none');
  const invalid = input([NaN, Infinity, NaN, 0]);
  assert.equal(invalid.moveX, 0);
  assert.equal(invalid.moveY, 0);
  assert.equal(invalid.turn, 0);
});

test('an idle Quest pair permits Xbox movement and retains its ownership while sticks are released', () => {
  const sources = [quest('left'), quest('right')];
  const moving = sampleHolodeckControls({ inputSources: sources, gamepads: [xbox([0, -1, 0, 0])] });
  assert.equal(moving.source, 'gamepad:0');
  const released = sampleHolodeckControls({ inputSources: sources, gamepads: [xbox()], preferredSource: moving.source });
  assert.equal(released.source, 'gamepad:0');
  const both = sampleHolodeckControls({ inputSources: [quest('left', [0, 0, 0, -1])], gamepads: [xbox([0, -1, 0, 0])] });
  assert.equal(both.source, 'xr');
  assert.equal(both.moveY, -1);
});

test('movement requires neutral sticks initially and after changing controller type', () => {
  const nav = createHolodeckLocomotion();
  const forward = input([0, -1, 0, 0]);
  assert.equal(nav.update({ time: 0, pose: pose(), input: forward }).state, 'release-sticks');
  close(nav.update({ time: 20, pose: pose(), input: forward }).z, 0);
  nav.update({ time: 40, pose: pose(), input: neutral });
  close(nav.update({ time: 60, pose: pose(), input: forward }).z, -0.024);
  const xr = sampleHolodeckControls({ inputSources: [quest('left', [0, 0, 0, -1])] });
  assert.equal(nav.update({ time: 80, pose: pose(), input: xr }).state, 'release-sticks');
});

test('walking is head-relative, level, analog and diagonal speed is bounded', () => {
  const forward = ready();
  close(forward.update({ time: 50, pose: pose(), input: input([0, -1, 0, 0]) }).z, -0.06);
  const diagonal = ready().update({ time: 50, pose: pose(), input: input([1, -1, 0, 0]) });
  close(Math.hypot(diagonal.x, diagonal.z), 0.06);
  const turned = ready(pose(0, 0, -Math.PI / 2));
  const right = turned.update({ time: 50, pose: pose(0, 0, -Math.PI / 2), input: input([0, -1, 0, 0]) });
  close(right.x, 0.06);
  close(right.z, 0);
  close(ready().update({ time: 50, pose: pose(), input: input([0, -0.59, 0, 0]) }).z, -0.03);
});

test('both devices turn smoothly each frame with analog speed and frame-rate independence', () => {
  for (const source of ['xbox', 'quest']) {
    for (const frameMs of [10, 20, 50]) {
      const sample = (turn) => source === 'xbox' ? input([0, 0, turn, 0])
        : sampleHolodeckControls({ inputSources: [quest('right', [0, 0, turn, 0])] });
      const nav = createHolodeckLocomotion();
      nav.update({ time: 0, pose: pose(), input: sample(0) });
      let state;
      for (let t = frameMs; t <= 1000; t += frameMs) state = nav.update({ time: t, pose: pose(), input: sample(0.59) });
      close(state.yaw, -Math.PI / 4);
    }
  }
  const nav = ready();
  const first = nav.update({ time: 20, pose: pose(), input: input([0, 0, 1, 0]) });
  const second = nav.update({ time: 40, pose: pose(), input: input([0, 0, 1, 0]) });
  close(first.yaw, -Math.PI / 100);
  close(second.yaw, -Math.PI / 50);
  close(nav.update({ time: 60, pose: pose(), input: input([0, 0, 0.1, 0]) }).yaw, second.yaw);
});

test('turning pivots about the tracked head rather than orbiting the room origin', () => {
  const head = pose(1.4, -0.8);
  const state = ready(head).update({ time: 50, pose: head, input: input([0, 0, 1, 0]) });
  close(state.x + Math.cos(state.yaw) * 1.4 + Math.sin(state.yaw) * -0.8, 1.4);
  close(state.z - Math.sin(state.yaw) * 1.4 + Math.cos(state.yaw) * -0.8, -0.8);
});

test('tracking loss, lost visibility, pauses and disconnects stop motion until neutral', () => {
  for (const stop of [
    { pose: null }, { visible: false }, { time: 1000 },
    { input: sampleHolodeckControls() },
  ]) {
    const nav = ready();
    const forward = input([0, -1, 0, 0]);
    const before = nav.update({ time: 20, pose: pose(), input: forward });
    const stopped = nav.update({ time: 40, pose: pose(), input: forward, ...stop });
    close(stopped.z, before.z);
    const held = nav.update({ time: 1020, pose: pose(), input: forward });
    close(held.z, before.z);
    assert.equal(held.state, 'release-sticks');
    nav.update({ time: 1040, pose: pose(), input: neutral });
    close(nav.update({ time: 1060, pose: pose(), input: forward }).z, before.z - 0.024);
  }
  close(ready().update({ time: 200, pose: pose(), input: input([0, -1, 0, 0]) }).z, -0.06);
});

test('stick travel stays in the chamber without snapping an out-of-bounds physical head', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] });
  nav.update({ time: 0, pose: pose(), input: neutral });
  let state;
  for (let t = 50; t <= 20000; t += 50) state = nav.update({ time: t, pose: pose(), input: input([0, -1, 0, 0]) });
  close(state.z, HOLODECK_ROOM.frontZ+HOLODECK_BODY_RADIUS);
  const outside = ready(pose(HOLODECK_ROOM.halfWidth+3, 0));
  close(outside.update({ time: 50, pose: pose(HOLODECK_ROOM.halfWidth+3, 0), input: input([1, 0, 0, 0]) }).x, 0);
  close(outside.update({ time: 100, pose: pose(HOLODECK_ROOM.halfWidth+3, 0), input: input([-1, 0, 0, 0]) }).x, -0.06);
});

test('right-stick press returns the tracked head to the entrance and requires release', () => {
  const head = pose(1, 2, 0.4);
  const nav = ready(head);
  const reset = nav.update({ time: 20, pose: head, input: input([0, 0, 0, 0], { buttons: buttons(11) }) });
  close(reset.yaw + 0.4, 0);
  close(reset.x + Math.cos(reset.yaw) + Math.sin(reset.yaw) * 2, 0);
  close(reset.z - Math.sin(reset.yaw) + Math.cos(reset.yaw) * 2, 0);
  assert.equal(reset.state, 'release-sticks');
});

test('virtual view transform preserves stereo eye spacing and tracked eye height', () => {
  const rig = { x: 1, z: -2, yaw: 0.7 };
  for (const eyeX of [-0.032, 0.032]) {
    const view = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -eyeX, -1.7, 0, 1]);
    const out = applyHolodeckLocomotionToView(view, rig);
    const worldEye = [rig.x + Math.cos(rig.yaw) * eyeX, 1.7, rig.z - Math.sin(rig.yaw) * eyeX, 1];
    for (let row = 0; row < 3; row++) {
      close(out[row] * worldEye[0] + out[4 + row] * worldEye[1]
        + out[8 + row] * worldEye[2] + out[12 + row], 0);
    }
    assert.equal(view[12], Math.fround(-eyeX));
  }
});

test('live frame adapter polls controllers, passes movement into stereo rendering, and stops on session end', async () => {
  const callbacks = {};
  const session = { inputSources: [], visibilityState: 'visible', renderState: {},
    updateRenderState(state) { Object.assign(this.renderState, state); },
    requestReferenceSpace: async () => ({}),
    addEventListener(name, callback) { callbacks[name] = callback; },
    requestAnimationFrame(callback) { callbacks.frame = callback; },
    end: async () => callbacks.end?.(),
  };
  let pad = xbox();
  let rendered;
  let disposed = false;
  const statuses = [];
  const result = await enterHolodeckBaseline({
    navigatorRef: { xr: { requestSession: async () => session }, getGamepads: () => [pad] },
    canvas: { getContext: () => ({}) }, xrWebGLLayerCtor: class {},
    rendererFactory: () => ({ geometry: {}, drawFrame: (_frame, _space, data) => {
      rendered = data; return { poseAvailable: Boolean(data.pose), viewCount: 2 };
    }, dispose() { disposed = true; } }),
    onLocomotionStatus: (status) => statuses.push(status),
  });
  assert.equal(result.ok, true);
  const frame = { session, getViewerPose: () => pose() };
  callbacks.frame(0, frame);
  pad = xbox([0, -1, 1, 0]);
  callbacks.frame(20, frame);
  assert.ok(rendered.navigation.z < 0);
  close(rendered.navigation.yaw, -Math.PI / 100);
  assert.equal(statuses[0].state, 'ready');
  const before = rendered;
  await session.end();
  callbacks.frame(40, frame);
  assert.equal(rendered, before);
  assert.equal(disposed, true);
  assert.equal(statuses.at(-1).state, 'ended');
});

test('entry explains smooth controls and the offline module graph includes locomotion', () => {
  const entry = readFileSync(new URL('../apps/spatial-bridge/quest-entry.html', import.meta.url), 'utf8');
  const worker = readFileSync(new URL('../apps/spatial-bridge/service-worker.js', import.meta.url), 'utf8');
  assert.match(entry, /right stick for smooth turning/);
  assert.match(entry, /onLocomotionStatus/);
  assert.match(worker, /'\.\/holodeck-locomotion-v1\.mjs'/);
});

test('returning right Touch hand must release held turn and recenter without stopping left walking', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] });
  const head = pose(.34, .22, .4);
  const leftMoving = quest('left', [0, 0, 0, -1]);
  const frame = (time, ...inputSources) => nav.update({ time, pose: head, input: sampleHolodeckControls({ inputSources }) });
  frame(0, quest('left'), quest('right'));
  const continuous = frame(16, leftMoving, quest('right', [0, 0, 1, 0]));
  assert.notEqual(continuous.yaw, 0);
  const dropped = frame(32, leftMoving);
  const held = frame(48, leftMoving, quest('right', [0, 0, 1, 0], { buttons: buttons(3) }));
  close(held.yaw, dropped.yaw);
  close(Math.hypot(held.x - dropped.x, held.z - dropped.z), .0192);
  const malformed = frame(64, leftMoving, quest('right', [0, 0, NaN, 0]));
  const stillHeld = frame(80, leftMoving, quest('right', [0, 0, 1, 0], { buttons: buttons(3) }));
  close(stillHeld.yaw, malformed.yaw);
  close(Math.hypot(stillHeld.x - malformed.x, stillHeld.z - malformed.z), .0192);
  const released = frame(96, leftMoving, quest('right'));
  close(released.yaw, stillHeld.yaw);
  const deliberate = frame(112, leftMoving, quest('right', [0, 0, 1, 0]));
  assert.notEqual(deliberate.yaw, released.yaw);
  const reset = frame(128, leftMoving, quest('right', [0, 0, 0, 0], { buttons: buttons(3) }));
  close(reset.yaw, -.4);
  assert.equal(reset.state, 'release-sticks');
});

test('returning left Touch hand must release held travel without stopping right turn', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] });
  const head = pose();
  const heldLeft = quest('left', [0, 0, 0, -1]);
  const movingRight = quest('right', [0, 0, 1, 0]);
  const frame = (time, ...inputSources) => nav.update({ time, pose: head, input: sampleHolodeckControls({ inputSources }) });
  frame(0, quest('left'), quest('right'));
  const first = frame(16, movingRight);
  const held = frame(32, heldLeft, movingRight);
  close(held.z, first.z);
  assert.notEqual(held.yaw, first.yaw);
  frame(48, quest('left'), movingRight);
  const deliberate = frame(64, heldLeft, movingRight);
  close(Math.hypot(deliberate.x, deliberate.z), .0192);
});

test('optional Quest recenter button cannot arm without explicit release, while turn still works', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] });
  const head = pose(.24, .18, .4), noButton = { buttons: [] };
  const frame = (time, x, extra) => nav.update({ time, pose: head, input: sampleHolodeckControls({ inputSources: [
    quest('right', [0, 0, x, 0], extra),
  ] }) });
  frame(0, 0, noButton);
  const turning = frame(20, 1, noButton);
  assert.notEqual(turning.yaw, 0, 'button absence is not evidence of lost turn tracking');
  const heldNewButton = frame(40, 0, { buttons: buttons(3) });
  close(heldNewButton.yaw, turning.yaw);
  frame(60, 0, { buttons: buttons() });
  const resetAfterRelease = frame(80, 0, { buttons: buttons(3) });
  close(resetAfterRelease.yaw, -.4);
  assert.equal(resetAfterRelease.state, 'release-sticks');
});

test('unsampled or malformed XR evidence cannot authorize travel, turn, or recenter', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] });
  const head = pose(.24, .18, .4);
  const raw = { source:'xr', label:'unproven', moveX:0,moveY:0,turn:0,reset:false };
  const frame = (time,input) => nav.update({time,pose:head,input});
  frame(0, raw);
  const refused = frame(20,{...raw,moveY:-1,turn:1,reset:true});
  close(refused.x,0);close(refused.z,0);close(refused.yaw,0);
  const malformed = sampleHolodeckControls({inputSources:[quest('left',[0,0,NaN,0]),quest('right',[0,0,NaN,0])]});
  frame(40,malformed);
  const held = sampleHolodeckControls({inputSources:[quest('left',[0,0,0,-1]),quest('right',[0,0,1,0],{buttons:buttons(3)})]});
  const stillRefused = frame(60,held);
  close(stillRefused.x,0);close(stillRefused.z,0);close(stillRefused.yaw,0);
});

test('malformed used Xbox axes cannot stand in for neutral on a Touch-to-Xbox handoff',()=>{
 const nav=createHolodeckLocomotion({obstacles:[]}),head=pose();
 const questNeutral=sampleHolodeckControls({inputSources:[quest('left')]});
 const malformed=input([NaN,Infinity,NaN,0]),held=input([0,-1,0,0]);
 const frame=(time,input)=>nav.update({time,pose:head,input});
 assert.equal(frame(0,questNeutral).state,'ready');
 assert.equal(malformed.source,'none');assert.equal(frame(20,malformed).state,'paused');
 const firstHeld=frame(40,held);assert.equal(firstHeld.state,'release-sticks');close(firstHeld.z,0);
 close(frame(60,held).z,0);
 assert.equal(frame(80,neutral).state,'ready');
 close(frame(100,held).z,-.024);
});
test('already armed Xbox dropout requires real neutral before motion resumes; valid Touch remains available',()=>{
 const nav=createHolodeckLocomotion({obstacles:[]}),head=pose();
 const frame=(time,input)=>nav.update({time,pose:head,input});
 const held=input([0,-1,0,0]);
 frame(0,neutral);const moving=frame(20,held);close(moving.z,-.024);
 for(const axes of [[0,-1,NaN,0],[undefined,0,0,0],[0,Infinity,0,0]]){
  const invalid=input(axes);assert.equal(invalid.source,'none');
 }
 const bad=frame(40,input([0,-1,NaN,0]));assert.equal(bad.state,'paused');close(bad.z,moving.z);
 const returning=frame(60,held);assert.equal(returning.state,'release-sticks');close(returning.z,moving.z);
 frame(80,neutral);close(frame(100,held).z,-.048);
 const both=sampleHolodeckControls({inputSources:[quest('left',[0,0,0,-1])],gamepads:[xbox([0,-1,NaN,0])],preferredSource:'gamepad:0'});
 assert.equal(both.source,'xr');assert.equal(both.moveY,-1);
 const switchFrame=frame(120,both);assert.equal(switchFrame.state,'release-sticks');close(switchFrame.z,-.048);
 frame(140,sampleHolodeckControls({inputSources:[quest('left')],gamepads:[xbox([NaN,0,0,0])]}));
 close(frame(160,both).z,-.072);
});
test('unused Xbox axis and optional recenter metadata do not change valid movement routing',()=>{
 const a=input([0,-1,0,NaN],{buttons:[]});
 assert.equal(a.source,'gamepad:0');assert.equal(a.moveY,-1);assert.equal(a.reset,false);
 const b=input([0,0,1,undefined]);assert.equal(b.turn,1);assert.equal(b.source,'gamepad:0');
});

test('malformed preferred standard pad does not hide a valid idle alternate pad',()=>{
 const malformed=xbox([NaN,0,0,0]),alternate=xbox([0,0,0,0],{index:1});
 const selected=sampleHolodeckControls({gamepads:[malformed,alternate],preferredSource:'gamepad:0'});
 assert.equal(selected.source,'gamepad:1');assert.equal(selected.moveY,0);
 const nav=createHolodeckLocomotion({obstacles:[]}),head=pose();
 assert.equal(nav.update({time:0,pose:head,input:selected}).state,'ready');
 const returning=sampleHolodeckControls({gamepads:[xbox([0,-1,0,0]),alternate],preferredSource:selected.source});
 const result=nav.update({time:20,pose:head,input:returning});
 assert.equal(result.state,'release-sticks');close(result.z,0);
});

test('already armed malformed left Touch axes block travel until genuine neutral without stopping valid right turn', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] }), head = pose();
  const moving = quest('left', [0, 0, 0, -1]);
  const turning = quest('right', [0, 0, 1, 0]);
  const frame = (time, left, right) => nav.update({ time, pose: head,
    input: sampleHolodeckControls({ inputSources: [left, right] }) });
  frame(0, quest('left'), quest('right'));
  const first = frame(20, moving, turning);
  close(Math.hypot(first.x, first.z), .024);
  for (const [time, axes] of [[40, [0, 0, NaN, -1]], [60, [0, 0, 1, Infinity]], [80, [0, 0, undefined, 0]]]) {
    const held = frame(time, quest('left', axes), turning);
    close(held.x, first.x); close(held.z, first.z);
    assert.notEqual(held.yaw, first.yaw);
  }
  const restoredHeld = frame(100, moving, turning);
  close(restoredHeld.x, first.x); close(restoredHeld.z, first.z);
  const released = frame(120, quest('left'), turning);
  const resumed = frame(140, moving, turning);
  close(Math.hypot(resumed.x-released.x, resumed.z-released.z), .024);
});

test('already armed malformed right Touch axis clears turn and recenter while valid left keeps walking', () => {
  const nav = createHolodeckLocomotion({ obstacles: [] }), head = pose();
  const walking = quest('left', [0, 0, 0, -1]);
  const frame = (time, right) => nav.update({ time, pose: head,
    input: sampleHolodeckControls({ inputSources: [walking, right] }) });
  nav.update({ time: 0, pose: head, input: sampleHolodeckControls({inputSources:[quest('left'),quest('right')]}) });
  const first = frame(20, quest('right', [0, 0, 1, 0]));
  close(first.yaw, -Math.PI / 100);
  const bad = frame(40, quest('right', [0, 0, NaN, 0], {buttons:buttons(3)}));
  close(bad.yaw, first.yaw);
  close(Math.hypot(bad.x-first.x,bad.z-first.z), .024);
  const held = frame(60, quest('right', [0, 0, 1, 0], {buttons:buttons(3)}));
  close(held.yaw, bad.yaw);
  close(Math.hypot(held.x-bad.x,held.z-bad.z), .024);
  const neutralHeldReset = frame(80, quest('right', [0,0,0,0], {buttons:buttons(3)}));
  close(neutralHeldReset.yaw, held.yaw);
  close(Math.hypot(neutralHeldReset.x-held.x,neutralHeldReset.z-held.z), .024);
  frame(100, quest('right'));
  const deliberate = frame(120, quest('right',[0,0,1,0]));
  close(deliberate.yaw, first.yaw-Math.PI/100);
  assert.equal(frame(140, quest('right',[0,0,0,0],{buttons:buttons(3)})).state,'release-sticks');
});

test('both malformed Quest hands cannot mask an available standard pad or authorize motion', () => {
  const invalid = [quest('left',[0,0,NaN,-1]),quest('right',[0,0,Infinity,0],{buttons:buttons(3)})];
  assert.equal(sampleHolodeckControls({inputSources:invalid}).source,'none');
  const validPad = sampleHolodeckControls({inputSources:invalid,gamepads:[xbox([0,-1,0,NaN])]});
  assert.equal(validPad.source,'gamepad:0'); assert.equal(validPad.moveY,-1);
  const activeRight = sampleHolodeckControls({inputSources:[invalid[0],quest('right',[NaN,Infinity,1,NaN],{buttons:[]})]});
  assert.equal(activeRight.source,'xr');assert.equal(activeRight.moveY,0);assert.equal(activeRight.turn,1);
  const activeLeft = sampleHolodeckControls({inputSources:[quest('left',[NaN,Infinity,0,-1]),invalid[1]]});
  assert.equal(activeLeft.source,'xr');assert.equal(activeLeft.moveY,-1);assert.equal(activeLeft.turn,0);assert.equal(activeLeft.reset,false);
});

test('all malformed Touch hands drop the source and require a fresh neutral before held input resumes', () => {
  const nav = createHolodeckLocomotion({obstacles:[]}), head=pose();
  const frame=(time,...inputSources)=>nav.update({time,pose:head,input:sampleHolodeckControls({inputSources})});
  frame(0,quest('left'),quest('right'));
  const first=frame(20,quest('left',[0,0,0,-1]));
  close(first.z,-.024);
  const bad=frame(40,quest('left',[0,0,NaN,-1]),quest('right',[0,0,NaN,0]));
  assert.equal(bad.state,'paused');close(bad.z,first.z);
  close(frame(60,quest('left',[0,0,0,-1])).z,first.z);
  assert.equal(frame(80,quest('left')).state,'ready');
  close(frame(100,quest('left',[0,0,0,-1])).z,-.048);
});

test('missing or malformed Xbox recenter evidence never impersonates release after valid recenter', () => {
 const invalidButtons=[undefined,null,[],buttons().slice(0,11),
  Object.assign(buttons(),{11:null}),Object.assign(buttons(),{11:{}}),
  Object.assign(buttons(),{11:{pressed:'false'}}),Object.assign(buttons(),{11:{pressed:0}}),
  Object.assign(buttons(),{11:{pressed:NaN}}),Object.assign(buttons(),{11:{value:0}})];
 for(const missing of invalidButtons){
  const nav=createHolodeckLocomotion({obstacles:[]}),head=pose(.2,.3,.4),movedHead=pose(.3,.35,.5);
  const frame=(time,input,tracked=head)=>nav.update({time,pose:tracked,input});
  const held=input([0,0,0,0],{buttons:buttons(11)});
  assert.equal(frame(0,neutral).state,'ready');
  const first=frame(20,held);assert.equal(first.state,'release-sticks');
  frame(40,input([0,0,0,0],{buttons:missing}));
  const stillHeld=frame(60,held,movedHead);
  close(stillHeld.x,first.x);close(stillHeld.z,first.z);close(stillHeld.yaw,first.yaw);
  assert.equal(frame(80,neutral,movedHead).state,'ready');
  const fresh=frame(100,held,movedHead);
  assert.equal(fresh.state,'release-sticks');close(fresh.yaw,-.5);
  assert.ok(Math.hypot(fresh.x-first.x,fresh.z-first.z)>.05);
 }
});

test('Xbox reset absence before first press does not disable otherwise valid movement or turning',()=>{
 const nav=createHolodeckLocomotion({obstacles:[]}),head=pose(.2,.3,.4);
 const frame=(time,sample)=>nav.update({time,pose:head,input:sample});
 frame(0,neutral);
 const noButton=input([0,-1,0,0],{buttons:[]});
 const moved=frame(20,noButton);close(Math.hypot(moved.x,moved.z),.024);
 const turned=frame(40,input([0,0,1,0],{buttons:[]}));
 assert.notEqual(turned.yaw,moved.yaw);
 const held=input([0,0,0,0],{buttons:buttons(11)});
 const blocked=frame(60,held);close(blocked.x,turned.x);close(blocked.z,turned.z);close(blocked.yaw,turned.yaw);
 frame(80,neutral);
 const fresh=frame(100,held);assert.equal(fresh.state,'release-sticks');close(fresh.yaw,-.4);
 assert.equal(noButton.standardResetPressed,null);assert.equal(neutral.standardResetPressed,false);assert.equal(held.standardResetPressed,true);
});

test('observed Xbox disconnect, source switch, visibility loss and tracking gap invalidate reset release',()=>{
 const firstHead=pose(.2,.3,.4),movedHead=pose(.3,.35,.5);
 const held=input([0,0,0,0],{buttons:buttons(11)});
 const missing=input([0,0,0,0],{buttons:[]});
 for(const interruption of [
  {input:sampleHolodeckControls({gamepads:[xbox([0,0,0,0],{connected:false})]})},
  {input:sampleHolodeckControls({gamepads:[xbox([0,0,0,0],{index:1})]})},
  {input:sampleHolodeckControls({inputSources:[quest('left')]})},
  {visible:false}, {pose:null}, {time:1000},
 ]){
  const nav=createHolodeckLocomotion({obstacles:[]});
  const frame=(time,input,tracked=firstHead)=>nav.update({time,pose:tracked,input});
  frame(0,neutral);const first=frame(20,held);
  // A genuine release before interruption must not survive a return to this pad.
  frame(30,neutral);
  nav.update({time:40,pose:firstHead,input:neutral,...interruption});
  const next=interruption.time?1020:60;
  frame(next,missing,movedHead);
  const blocked=frame(next+20,held,movedHead);
  close(blocked.x,first.x);close(blocked.z,first.z);close(blocked.yaw,first.yaw);
  frame(next+40,neutral,movedHead);
  const fresh=frame(next+60,held,movedHead);assert.equal(fresh.state,'release-sticks');close(fresh.yaw,-.5);
 }
});

test('unsampled standard reset evidence cannot authorize recenter and contradictory evidence is refused',()=>{
 const nav=createHolodeckLocomotion({obstacles:[]}),head=pose(.2,.3,.4);
 const frame=(time,input)=>nav.update({time,pose:head,input});
 const raw={source:'gamepad:0',label:'unproven',moveX:0,moveY:0,turn:0,reset:false};
 frame(0,raw);const refused=frame(20,{...raw,reset:true});close(refused.yaw,0);
 frame(40,neutral);
 const contradiction=frame(60,{...raw,reset:true,standardResetPressed:false});close(contradiction.yaw,0);
 const sampled=frame(80,input([0,0,0,0],{buttons:buttons(11)}));
 assert.equal(sampled.state,'release-sticks');close(sampled.yaw,-.4);
});
