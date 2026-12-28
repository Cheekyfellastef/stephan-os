import { GATE_PLANE } from './holodeck-gate-room-v1.mjs';
import { gateRoomPointToWorld } from './holodeck-multi-region-collision-v1.mjs';

// Match the existing renderer's ring centre (gate-room-geometry-v1).
export const GATE_SOUND_ANCHOR = Object.freeze(gateRoomPointToWorld(GATE_PLANE.x, 1.47, GATE_PLANE.z));
export const GATE_SOUND_PILOT = Object.freeze({ seconds: 0.24, hz: 174, peak: 0.028, refDistance: 1, maxDistance: 10, rolloffFactor: 2 });
const vec = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const unit = value => {
  const length = Math.hypot(...value);
  return length >= 1e-6 && Number.isFinite(length) ? value.map(axis => axis / length) : null;
};
const inRange = p => Math.hypot(...p.position.map((v, i) => v - GATE_SOUND_ANCHOR[i])) < GATE_SOUND_PILOT.maxDistance;
const dot = (a,b) => a.reduce((total, value, i) => total + value*b[i],0);

function safePose(input = {}) {
  if (![input?.position, input?.forward, input?.up].every(vec)) return null;
  const forward = unit(input.forward), referenceUp = unit(input.up);
  if (!forward || !referenceUp) return null;
  const alignment = dot(referenceUp, forward);
  const up = unit(referenceUp.map((value, i) => value - alignment*forward[i]));
  return up ? { position: [...input.position], forward, up } : null;
}

function axis(target, prefix, values, at) {
  const params = [...'XYZ'].map(key => target[prefix + key]);
  if (params.some(param => typeof param?.setValueAtTime !== 'function')) return false;
  params.forEach((param, i) => param.setValueAtTime(values[i], at));
  return true;
}

function placeSource(panner, at) {
  if (!axis(panner, 'position', GATE_SOUND_ANCHOR, at)) {
    if (typeof panner.setPosition !== 'function') return false;
    panner.setPosition(...GATE_SOUND_ANCHOR);
  }
  return true;
}

function placeListener(listener, pose, at) {
  if (!listener) return false;
  if (!axis(listener, 'position', pose.position, at)) {
    if (typeof listener.setPosition !== 'function') return false;
    listener.setPosition(...pose.position);
  }
  const forward = axis(listener, 'forward', pose.forward, at);
  const up = axis(listener, 'up', pose.up, at);
  if (!forward || !up) {
    if (typeof listener.setOrientation !== 'function') return false;
    listener.setOrientation(...pose.forward, ...pose.up);
  }
  return true;
}

export function createGateLocalSoundPilot({
  AudioContextCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  hasUserGesture = () => globalThis.navigator?.userActivation?.isActive === true,
  resumeTimeoutMs = 800,
} = {}) {
  let optedIn = false, disposed = false, pose = null, owner = null;
  const cancelled = Symbol('gate sound cancelled');
  const resumeLimit = Number.isInteger(resumeTimeoutMs) && resumeTimeoutMs > 0 ? Math.min(resumeTimeoutMs,800) : 800;
  const owns = item => !disposed && optedIn && owner === item && !item.released;
  function release(item) {
    if (!item || item.released) return;
    item.released = true;
    clearTimeout(item.resumeTimer);
    if (owner === item) owner = null;
    item.cancel(cancelled);
    if (item.source) {
      item.source.onended = null;
      if (item.started) try { item.source.stop(); } catch {}
    }
    if (item.context) try { item.context.removeEventListener?.('statechange', item.onState); } catch {}
    for (const node of [item.source, item.gain, item.panner]) try { node?.disconnect?.(); } catch {}
    if (item.context && item.context.state !== 'closed') {
      try { void Promise.resolve(item.context.close()).catch(() => {}); } catch {}
    }
  }
  function setEnabled(value) {
    if (disposed || typeof value !== 'boolean') return false;
    optedIn = value;
    if (!optedIn) release(owner);
    return true;
  }
  function setListenerPose(value) {
    if (disposed) return false;
    pose = safePose(value);
    if (!pose || !inRange(pose)) { release(owner); return false; }
    if (owner?.started) try {
      if (!placeListener(owner.context.listener, pose, owner.context.currentTime)) {
        release(owner);
        return false;
      }
    } catch { release(owner); return false; }
    return true;
  }
  async function playFromGesture() {
    if (disposed || !optedIn || !pose || !inRange(pose) || owner || typeof AudioContextCtor !== 'function') return false;
    try { if (hasUserGesture() !== true) return false; } catch { return false; }
    let cancel;
    const stopped = new Promise(resolve => { cancel = resolve; });
    const item = { cancel };
    owner = item;
    try {
      // Constructor and resume are called in the initiating gesture stack.
      item.context = new AudioContextCtor();
      const context = item.context;
      item.resumeTimer = setTimeout(() => { if (owns(item)) setEnabled(false); }, resumeLimit);
      const resumed = await Promise.race([Promise.resolve(context.resume()), stopped]);
      clearTimeout(item.resumeTimer);
      if (resumed === cancelled || !owns(item) || !pose || !inRange(pose) || context.state !== 'running') {
        release(item);
        return false;
      }
      const at = context.currentTime;
      if (!Number.isFinite(at) || !placeListener(context.listener, pose, at)) { release(item); return false; }
      item.panner = context.createPanner();
      item.panner.panningModel = 'HRTF';
      item.panner.distanceModel = 'inverse';
      Object.assign(item.panner, {
        refDistance: GATE_SOUND_PILOT.refDistance, maxDistance: GATE_SOUND_PILOT.maxDistance,
        rolloffFactor: GATE_SOUND_PILOT.rolloffFactor,
      });
      if (!placeSource(item.panner, at)) { release(item); return false; }
      item.source = context.createOscillator();
      item.source.type = 'sine';
      item.source.frequency.setValueAtTime(GATE_SOUND_PILOT.hz, at);
      item.gain = context.createGain();
      item.gain.gain.setValueAtTime(0, at);
      item.gain.gain.linearRampToValueAtTime(GATE_SOUND_PILOT.peak, at + 0.035);
      item.gain.gain.linearRampToValueAtTime(0, at + GATE_SOUND_PILOT.seconds);
      item.source.connect(item.gain);
      item.gain.connect(item.panner);
      item.panner.connect(context.destination);
      item.source.onended = () => release(item);
      item.onState = () => { if (item.started && context.state !== 'running') release(item); };
      context.addEventListener?.('statechange', item.onState);
      if (!owns(item)) { release(item); return false; }
      item.source.start(at);
      item.started = true;
      item.source.stop(at + GATE_SOUND_PILOT.seconds);
      return true;
    } catch { release(item); return false; }
  }
  function exitGateRoom() {
    pose = null;
    setEnabled(false);
  }
  function dispose() {
    if (disposed) return;
    exitGateRoom();
    disposed = true;
  }
  return Object.freeze({ setEnabled, setListenerPose, playFromGesture, exitGateRoom, dispose });
}
// View adapter intentionally admits only a successful browser preview draw.
// No headset, connection, microphone, or other device lifetime is owned here.
export function attachGateSoundPreview({ button, status, pilot = createGateLocalSoundPilot() }) {
  let ready = false, disposed = false, pending = false, epoch = 0;
  const put = text => { if (status.textContent !== text) status.textContent = text; };
  function pause() {
    if (disposed) return;
    epoch++;
    ready = false;
    pending = false;
    pilot.exitGateRoom();
    button.disabled = true;
    put('Muted. Walk into the Gate Room in browser preview to try one sound.');
  }
  function updateFrame(camera, inGateRoom) {
    if (disposed) return false;
    if (inGateRoom !== true || !vec(camera?.eye) || !vec(camera?.target)) {
      if (ready || pending) pause();
      return false;
    }
    const position = [...camera.eye];
    const forward = camera.target.map((axis, i) => axis - position[i]);
    if (!pilot.setListenerPose({ position, forward, up: [0,1,0] })) { pause(); return false; }
    if (!ready) {
      ready = true;
      put('Muted by default. Select Play once to hear a local preview sound; not headset audio.');
    }
    button.disabled = pending;
    return true;
  }
  async function click(event) {
    if (event?.isTrusted !== true || disposed || !ready || pending) return;
    const current = ++epoch;
    pending = true;
    button.disabled = true;
    pilot.setEnabled(true);
    const started = await pilot.playFromGesture();
    if (disposed || current !== epoch) return;
    pending = false;
    button.disabled = !ready;
    put(started ? 'One local Gate Room preview sound scheduled.' : 'Sound not scheduled. Muted; you can try again from the Gate Room preview.');
  }
  function dispose() {
    if (disposed) return;
    pause();
    disposed = true;
    button.removeEventListener('click', click);
    pilot.dispose();
  }
  pause();
  button.addEventListener('click', click);
  return Object.freeze({ updateFrame, pause, dispose });
}
