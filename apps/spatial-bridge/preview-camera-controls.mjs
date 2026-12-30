/*
 * Drag-look and reset adapted from the Immersive Web Community Group's
 * InlineViewerHelper, copyright 2019, under the MIT License.
 * Upstream: https://github.com/immersive-web/webxr-samples/blob/6d548461574f733e2d0578deb32b6f0387735dab/js/util/inline-viewer-helper.js
 * Full notice: ./third-party/immersive-web-inline-viewer-LICENSE.txt
 *
 * This adaptation operates on preview eye/target arrays only. It does not use
 * XR reference spaces, tracked poses, controller state or a rendering library.
 *
 * Copyright 2019 The Immersive Web Community Group
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 * of the Software, and to permit persons to whom the Software is furnished to
 * do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */

const LOOK_SPEED = 0.0025;
const PITCH_LIMIT = Math.PI / 2 - 0.05;
const MIN_DISTANCE_SCALE = 0.35;
const MIN_DISTANCE = 0.25;
const KEY_LOOK_DELTA = 40;
const ZOOM_STEP = 1.2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const wrapYaw = value => ((value + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

function cameraVectors(camera) {
  const { eye, target } = camera ?? {};
  if (![eye, target].every(vector => Array.isArray(vector) && vector.length === 3 && vector.every(Number.isFinite))) {
    throw new TypeError('Preview camera requires finite eye and target vectors.');
  }
  const direction = target.map((value, index) => value - eye[index]);
  const distance = Math.hypot(...direction);
  if (!Number.isFinite(distance) || distance < 1e-8) {
    throw new RangeError('Preview camera eye and target must be distinct.');
  }
  return { eye, target, direction, distance };
}

/** Local presentation state. The supplied camera and its arrays are never changed. */
export function createPreviewCameraState() {
  let yaw = 0;
  let pitch = 0;
  let distanceScale = 1;

  function rotateView(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
    const nextYaw = dx === 0 ? yaw : wrapYaw(yaw + dx * LOOK_SPEED);
    const nextPitch = clamp(pitch + dy * LOOK_SPEED, -PITCH_LIMIT, PITCH_LIMIT);
    if (nextYaw === yaw && nextPitch === pitch) return false;
    yaw = nextYaw;
    pitch = nextPitch;
    return true;
  }

  function zoom(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return false;
    const next = clamp(distanceScale * factor, MIN_DISTANCE_SCALE, 1);
    if (next === distanceScale) return false;
    distanceScale = next;
    return true;
  }

  function reset() {
    const changed = yaw !== 0 || pitch !== 0 || distanceScale !== 1;
    yaw = 0;
    pitch = 0;
    distanceScale = 1;
    return changed;
  }

  function getCamera(camera) {
    const { eye, target, direction, distance } = cameraVectors(camera);
    // Preserve every existing preset exactly, including moving cube targets and
    // comfort offsets; neutral controls must not introduce rounding or drift.
    if (yaw === 0 && pitch === 0 && distanceScale === 1) return { eye: [...eye], target: [...target] };
    const nextDistance = Math.max(Math.min(MIN_DISTANCE, distance), distance * distanceScale);
    // Zoom advances along the selected preset's inspection line. Looking around
    // keeps that position fixed instead of orbiting an interior camera through walls.
    const nextEye = distanceScale === 1 ? [...eye]
      : target.map((value, index) => value - direction[index] * nextDistance / distance);
    if (yaw === 0 && pitch === 0) return { eye: nextEye, target: [...target] };
    const heading = Math.atan2(direction[0], -direction[2]) + yaw;
    const elevation = clamp(Math.asin(clamp(direction[1] / distance, -1, 1)) - pitch, -PITCH_LIMIT, PITCH_LIMIT);
    const horizontal = Math.cos(elevation);
    const facing = [Math.sin(heading) * horizontal, Math.sin(elevation), -Math.cos(heading) * horizontal];
    return { eye: nextEye, target: nextEye.map((value, index) => value + facing[index] * nextDistance) };
  }

  return { rotateView, zoom, reset, getCamera, getState: () => ({ yaw, pitch, distanceScale,
    canZoomIn: distanceScale > MIN_DISTANCE_SCALE, canZoomOut: distanceScale < 1,
    isDefault: yaw === 0 && pitch === 0 && distanceScale === 1 }) };
}

/** Pointer Events cover mouse, touch and pen; all input shares one ownership gate. */
export function attachPreviewCameraControls({
  canvas,
  isEnabled = () => true,
  onChange = () => {},
  blurTarget = canvas?.ownerDocument?.defaultView,
} = {}) {
  if (!canvas?.addEventListener || !canvas?.removeEventListener) throw new TypeError('Preview controls require a canvas event target.');
  const state = createPreviewCameraState();
  const originalStyle = canvas.style && { cursor: canvas.style.cursor, touchAction: canvas.style.touchAction };
  let pointer = null;
  let disposed = false;

  function cancel() {
    const previous = pointer;
    pointer = null;
    if (previous) {
      try { canvas.releasePointerCapture?.(previous.id); } catch { /* Capture may already have been released by the browser. */ }
    }
    if (canvas.style && !disposed) canvas.style.cursor = isEnabled() ? 'grab' : originalStyle.cursor;
  }

  function enabled() {
    if (disposed) return false;
    if (isEnabled()) return true;
    cancel();
    return false;
  }

  function update(change) {
    if (!enabled() || !change()) return false;
    onChange(state.getState());
    return true;
  }

  const rotateView = (dx, dy) => update(() => state.rotateView(dx, dy));
  const zoom = factor => update(() => state.zoom(factor));
  const reset = () => {
    if (!enabled()) return false;
    cancel();
    return update(() => state.reset());
  };

  function pointerDown(event) {
    if (!enabled() || pointer || event.isPrimary === false || event.button !== 0
      || !Number.isFinite(event.pointerId) || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.focus?.({ preventScroll: true });
    try { canvas.setPointerCapture?.(event.pointerId); } catch { /* A release outside the canvas is also caught by lost capture or blur. */ }
    if (canvas.style) canvas.style.cursor = 'grabbing';
    event.preventDefault();
  }

  function pointerMove(event) {
    if (!enabled() || !pointer || event.pointerId !== pointer.id) return;
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) { cancel(); return; }
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const { x, y } = pointer;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    rotateView(event.clientX - x, event.clientY - y);
    event.preventDefault();
  }

  function pointerEnd(event) {
    if (pointer?.id === event.pointerId) cancel();
  }

  function keyDown(event) {
    if (event.target !== canvas || (canvas.ownerDocument && canvas.ownerDocument.activeElement !== canvas)
      || event.altKey || event.ctrlKey || event.metaKey || !enabled()) return;
    const actions = {
      ArrowLeft: () => rotateView(-KEY_LOOK_DELTA, 0),
      ArrowRight: () => rotateView(KEY_LOOK_DELTA, 0),
      ArrowUp: () => rotateView(0, -KEY_LOOK_DELTA),
      ArrowDown: () => rotateView(0, KEY_LOOK_DELTA),
      '+': () => zoom(1 / ZOOM_STEP),
      '=': () => zoom(1 / ZOOM_STEP),
      '-': () => zoom(ZOOM_STEP),
      '_': () => zoom(ZOOM_STEP),
      Home: reset,
      r: reset,
      R: reset,
    };
    if (!Object.hasOwn(actions, event.key)) return;
    actions[event.key]();
    event.preventDefault();
  }

  const handlers = { pointerdown: pointerDown, pointermove: pointerMove, pointerup: pointerEnd,
    pointercancel: pointerEnd, lostpointercapture: pointerEnd, blur: cancel, keydown: keyDown };
  for (const [name, handler] of Object.entries(handlers)) canvas.addEventListener(name, handler);
  blurTarget?.addEventListener('blur', cancel);

  function syncEnabled() {
    const active = enabled();
    if (canvas.style && !disposed) {
      canvas.style.cursor = active ? (pointer ? 'grabbing' : 'grab') : originalStyle.cursor;
      canvas.style.touchAction = active ? 'none' : originalStyle.touchAction;
    }
    return active;
  }

  function dispose() {
    if (disposed) return;
    cancel();
    disposed = true;
    for (const [name, handler] of Object.entries(handlers)) canvas.removeEventListener(name, handler);
    blurTarget?.removeEventListener('blur', cancel);
    if (originalStyle) Object.assign(canvas.style, originalStyle);
  }

  syncEnabled();
  return { getCamera: state.getCamera, getState: state.getState, rotateView, zoom, reset, cancel, syncEnabled, dispose };
}
