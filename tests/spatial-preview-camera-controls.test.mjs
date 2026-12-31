import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewCameraState, attachPreviewCameraControls } from '../apps/spatial-bridge/preview-camera-controls.mjs';

const room = { eye: [3.7, 2.2, 1.7], target: [0, 1.5, -4] };
const presets = [room, { eye: [2.4, 1.85, -2.4], target: [0, 1.3, -5.05] },
  { eye: [0.275, 1.22, -3.395], target: [0, 1, -4] }];
const close = (actual, expected, tolerance = 1e-10) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const separation = ({ eye, target }) => Math.hypot(...target.map((value, index) => value - eye[index]));

function fixture() {
  const blurTarget = new EventTarget();
  const canvas = new EventTarget();
  canvas.style = { cursor: 'crosshair', touchAction: 'pan-y' };
  canvas.ownerDocument = { activeElement: null, defaultView: blurTarget };
  const captured = new Set();
  const released = [];
  canvas.setPointerCapture = id => captured.add(id);
  canvas.releasePointerCapture = id => { released.push(id); captured.delete(id); };
  canvas.focus = () => { canvas.ownerDocument.activeElement = canvas; };
  let active = true;
  const changes = [];
  const controls = attachPreviewCameraControls({ canvas, isEnabled: () => active, onChange: state => changes.push(state) });
  function send(type, properties = {}, target = canvas) {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, properties);
    target.dispatchEvent(event);
    return event;
  }
  const pointer = (type, overrides = {}) => send(type, { pointerId: 7, pointerType: 'mouse', isPrimary: true,
    button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: 10, clientY: 20, ...overrides });
  return { canvas, blurTarget, controls, captured, released, changes, send, pointer, setEnabled: value => { active = value; } };
}

test('neutral and reset preserve room, comfort and moving-cube presets exactly without aliasing', () => {
  const state = createPreviewCameraState();
  for (const preset of presets) {
    const before = structuredClone(preset);
    const neutral = state.getCamera(preset);
    assert.deepEqual(neutral, preset);
    assert.notEqual(neutral.eye, preset.eye);
    assert.notEqual(neutral.target, preset.target);
    state.rotateView(124, -37);
    state.zoom(0.6);
    assert.notDeepEqual(state.getCamera(preset), preset);
    assert.deepEqual(preset, before);
    state.reset();
    assert.deepEqual(state.getCamera(preset), preset);
  }
  const moving = { eye: [1, 2, -3], target: [0.2, 1.4, -3.6] };
  assert.deepEqual(state.getCamera(moving), moving);
  assert.equal(state.rotateView(0, 0), false);
  assert.equal(state.reset(), false);
});

test('look turns a fixed eye and prevents the vertical singularity across large and invalid deltas', () => {
  const state = createPreviewCameraState();
  const straight = { eye: [0, 1.6, 0], target: [0, 1.6, -4] };
  state.rotateView(100, 0);
  let camera = state.getCamera(straight);
  assert.deepEqual(camera.eye, straight.eye);
  assert.ok(camera.target[0] > 0, 'right input looks right');
  state.rotateView(0, 100);
  assert.ok(state.getCamera(straight).target[1] < straight.target[1], 'down input looks down');
  for (const delta of [1e308, -1e308, 2000, -2000]) {
    state.rotateView(delta, delta);
    for (const preset of presets) {
      camera = state.getCamera(preset);
      assert.deepEqual(camera.eye, preset.eye);
      assert.ok([...camera.eye, ...camera.target].every(Number.isFinite));
      const distance = separation(camera);
      close(distance, separation(preset));
      assert.ok(Math.abs((camera.target[1] - camera.eye[1]) / distance) < 0.999, 'view stays away from poles');
    }
    assert.ok(Math.abs(state.getState().yaw) <= Math.PI);
  }
  const before = state.getState();
  for (const [dx, dy] of [[NaN, 2], [2, Infinity], [-Infinity, 2]]) assert.equal(state.rotateView(dx, dy), false);
  assert.deepEqual(state.getState(), before);
});

test('zoom stays on the selected inspection line, cannot move behind its eye, and has a near bound', () => {
  const state = createPreviewCameraState();
  assert.equal(state.zoom(2), false, 'zoom out stops at the original viewpoint');
  state.zoom(1e-300);
  for (const preset of presets) {
    const camera = state.getCamera(preset);
    assert.deepEqual(camera.target, preset.target);
    const distance = separation(camera);
    assert.ok(distance >= Math.min(0.25, separation(preset)) - 1e-12);
    assert.ok(distance <= separation(preset));
    for (let index = 0; index < 3; index++) {
      assert.ok(camera.eye[index] >= Math.min(preset.eye[index], preset.target[index]) - 1e-12);
      assert.ok(camera.eye[index] <= Math.max(preset.eye[index], preset.target[index]) + 1e-12);
    }
  }
  const before = state.getState();
  for (const factor of [NaN, Infinity, -1, 0]) assert.equal(state.zoom(factor), false);
  assert.deepEqual(state.getState(), before);
  state.zoom(1e300);
  assert.deepEqual(state.getCamera(room), room);
  assert.throws(() => state.getCamera({ eye: [0, 0, 0], target: [0, 0, 0] }), RangeError);
  assert.throws(() => state.getCamera({ eye: [NaN, 0, 0], target: [0, 0, 1] }), TypeError);
});

test('only the primary left pointer owns a drag and mouse release stops it', () => {
  const f = fixture();
  assert.equal(f.pointer('pointerdown', { button: 2, buttons: 2 }).defaultPrevented, false);
  assert.equal(f.pointer('pointerdown', { isPrimary: false }).defaultPrevented, false);
  assert.equal(f.captured.size, 0);
  assert.equal(f.pointer('pointerdown').defaultPrevented, true);
  assert.equal(f.canvas.ownerDocument.activeElement, f.canvas);
  assert.deepEqual([...f.captured], [7]);
  f.pointer('pointermove', { pointerId: 8, clientX: 90 });
  assert.equal(f.changes.length, 0);
  f.pointer('pointermove', { clientX: 90, clientY: 40 });
  assert.equal(f.changes.length, 1);
  close(f.controls.getState().yaw, 0.2);
  f.pointer('pointermove', { buttons: 0, clientX: 110 });
  assert.deepEqual(f.released, [7]);
  f.pointer('pointermove', { clientX: 200 });
  assert.equal(f.changes.length, 1);
});

for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  test(`touch ownership ends on ${end}; another finger cannot take over a stale drag`, () => {
    const f = fixture();
    f.pointer('pointerdown', { pointerType: 'touch' });
    f.pointer('pointerdown', { pointerType: 'touch', pointerId: 9, isPrimary: false });
    f.pointer('pointermove', { pointerType: 'touch', clientX: 70 });
    assert.equal(f.changes.length, 1);
    f.pointer(end, { pointerType: 'touch' });
    f.pointer('pointermove', { pointerType: 'touch', pointerId: 9, clientX: 200 });
    f.pointer('pointermove', { pointerType: 'touch', clientX: 200 });
    assert.equal(f.changes.length, 1);
    assert.equal(f.captured.size, 0);
    f.pointer('pointerdown', { pointerType: 'pen', pointerId: 11 });
    f.pointer('pointermove', { pointerType: 'pen', pointerId: 11, clientX: 80 });
    assert.equal(f.changes.length, 2);
  });
}

test('entry ownership disables every camera input and cancels a held drag before resumption', () => {
  const f = fixture();
  f.pointer('pointerdown', { pointerType: 'touch' });
  f.pointer('pointermove', { pointerType: 'touch', clientX: 40 });
  const before = f.controls.getState();
  f.setEnabled(false);
  assert.equal(f.controls.syncEnabled(), false);
  assert.equal(f.canvas.style.touchAction, 'pan-y');
  assert.equal(f.captured.size, 0);
  f.pointer('pointermove', { pointerType: 'touch', clientX: 200 });
  f.pointer('pointerdown');
  assert.equal(f.send('keydown', { key: 'ArrowRight' }).defaultPrevented, false);
  assert.equal(f.controls.rotateView(200, 100), false);
  assert.equal(f.controls.zoom(0.5), false);
  assert.equal(f.controls.reset(), false);
  assert.deepEqual(f.controls.getState(), before);
  f.setEnabled(true);
  f.controls.syncEnabled();
  f.pointer('pointermove', { pointerType: 'touch', clientX: 240 });
  assert.deepEqual(f.controls.getState(), before, 'a new pointerdown is required');
  f.pointer('pointerdown');
  f.pointer('pointermove', { clientX: 50 });
  assert.notDeepEqual(f.controls.getState(), before);
});

test('ownership is checked for each event even before a disabled-state UI refresh', () => {
  const f = fixture();
  f.pointer('pointerdown');
  f.setEnabled(false);
  f.pointer('pointermove', { clientX: 100 });
  assert.equal(f.captured.size, 0);
  assert.equal(f.changes.length, 0);
  f.setEnabled(true);
  f.pointer('pointermove', { clientX: 110 });
  assert.equal(f.changes.length, 0);
});

test('keyboard look, zoom and reset are focused on the canvas without swallowing other shortcuts', () => {
  const f = fixture();
  assert.equal(f.send('keydown', { key: 'ArrowRight' }).defaultPrevented, false);
  f.canvas.focus();
  for (const properties of [{ key: 'Tab' }, { key: 'ArrowRight', ctrlKey: true }, { key: '+', metaKey: true }, { key: 'Home', altKey: true }]) {
    assert.equal(f.send('keydown', properties).defaultPrevented, false);
  }
  assert.equal(f.changes.length, 0);
  assert.equal(f.send('keydown', { key: 'ArrowRight' }).defaultPrevented, true);
  assert.ok(f.controls.getState().yaw > 0);
  f.send('keydown', { key: 'ArrowUp' });
  assert.ok(f.controls.getState().pitch < 0);
  f.send('keydown', { key: '+' });
  assert.ok(f.controls.getState().distanceScale < 1);
  f.send('keydown', { key: '-' });
  close(f.controls.getState().distanceScale, 1);
  f.send('keydown', { key: 'Home' });
  assert.deepEqual(f.controls.getCamera(room), room);
  f.send('keydown', { key: 'ArrowLeft' });
  f.send('keydown', { key: 'r' });
  assert.deepEqual(f.controls.getCamera(room), room);
});

test('blur and disposal release capture, remove input listeners and restore owned styles', () => {
  const f = fixture();
  f.pointer('pointerdown');
  f.send('blur', {}, f.blurTarget);
  f.pointer('pointermove', { clientX: 100 });
  assert.equal(f.changes.length, 0);
  assert.equal(f.captured.size, 0);
  f.pointer('pointerdown');
  f.controls.dispose();
  f.controls.dispose();
  assert.equal(f.captured.size, 0);
  assert.deepEqual(f.canvas.style, { cursor: 'crosshair', touchAction: 'pan-y' });
  f.pointer('pointerdown');
  f.pointer('pointermove', { clientX: 100 });
  f.send('keydown', { key: 'ArrowRight' });
  assert.equal(f.controls.rotateView(20, 20), false);
  assert.equal(f.controls.zoom(0.7), false);
  assert.equal(f.controls.reset(), false);
  assert.equal(f.changes.length, 0);
});
