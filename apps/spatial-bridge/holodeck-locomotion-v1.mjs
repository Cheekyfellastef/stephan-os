// Controller motion changes only the rendered room, never the headset's tracking.
// XR thumbstick layout: https://immersive-web.github.io/webxr-gamepads-module/
import { resolveHolodeckMovement } from './holodeck-collision-v1.mjs';
import { resolveHolodeckMultiRegionMovement } from './holodeck-multi-region-collision-v1.mjs';
import { HOLODECK_ROOM, HOLODECK_OBSTACLES, HOLODECK_BODY_RADIUS } from './holodeck-layout-v1.mjs';
const DEAD_ZONE = 0.18;
const TURN_RADIANS_PER_SECOND = Math.PI / 2;
const SPEED = 1.2;
const MAX_FRAME_SECONDS = 0.05;
const TRACKING_GAP_MS = 250;
const BODY_HEAD_CLEARANCE = 0.12;

const axis = (value) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
const pressed = (button) => button?.pressed === true;

function movement(x, y) {
  x = axis(x);
  y = axis(y);
  const length = Math.hypot(x, y);
  if (length <= DEAD_ZONE) return { x: 0, y: 0 };
  const magnitude = (Math.min(1, length) - DEAD_ZONE) / (1 - DEAD_ZONE);
  return { x: x / length * magnitude, y: y / length * magnitude };
}

function controls(source, label, x, y, turn, reset) {
  const move = movement(x, y);
  return { source, label, moveX: move.x, moveY: move.y, turn: axis(turn), reset: Boolean(reset) };
}

const active = (input) => input && (input.moveX !== 0 || input.moveY !== 0
  || Math.abs(input.turn) > DEAD_ZONE || input.reset);

export function sampleHolodeckControls({ inputSources = [], gamepads = [], preferredSource = 'none' } = {}) {
  let left;
  let right;
  for (const source of inputSources) {
    const pad = source?.gamepad;
    if (source?.targetRayMode !== 'tracked-pointer' || pad?.mapping !== 'xr-standard'
      || pad.connected === false || pad.axes?.length < 4 || !pad.axes) continue;
    // A malformed used axis is absent evidence for this hand, not a
    // neutral observation. Keep the other hand and standard pads eligible.
    if (source.handedness === 'left' && Number.isFinite(pad.axes[2]) && Number.isFinite(pad.axes[3])) left ??= pad;
    if (source.handedness === 'right' && Number.isFinite(pad.axes[2])) right ??= pad;
  }
  const xr = left || right ? {
    ...controls('xr', 'Quest / VR controllers',
      left?.axes[2], left?.axes[3], right?.axes[2], pressed(right?.buttons?.[3])),
    xrHands: {
      left: left ? { neutral: [left.axes[2], left.axes[3]].every(Number.isFinite)
        && Math.hypot(left.axes[2], left.axes[3]) <= DEAD_ZONE } : null,
      right: right ? {
        turnNeutral: Number.isFinite(right.axes[2]) && Math.abs(right.axes[2]) <= DEAD_ZONE,
        resetPressed: typeof right.buttons?.[3]?.pressed === 'boolean' ? right.buttons[3].pressed : null,
      } : null,
    },
  } : null;

  const pads = [];
  for (const pad of gamepads) {
    // Xbox and compatible controllers use the browser's standard layout.
    // Never guess unknown mappings or treat tracked XR pads as Xbox pads.
    if (!pad || pad.connected === false || pad.mapping !== 'standard' || !pad.axes || pad.axes.length < 4
      || !Number.isFinite(pad.axes[0]) || !Number.isFinite(pad.axes[1]) || !Number.isFinite(pad.axes[2])) continue;
    const resetPressed = pad.buttons?.[11]?.pressed;
    pads.push({
      ...controls(`gamepad:${pad.index}`, 'Xbox / standard gamepad',
        pad.axes[0], pad.axes[1], pad.axes[2], resetPressed === true),
      standardResetPressed: typeof resetPressed === 'boolean' ? resetPressed : null,
    });
  }
  const gamepad = pads.find(active) ?? pads.find((pad) => pad.source === preferredSource) ?? pads[0];
  // An idle VR pair must not hide a connected Xbox controller. Only one device
  // drives locomotion per frame, so simultaneous inputs cannot double speed.
  const preferred = [xr, gamepad].find((input) => input?.source === preferredSource);
  return (active(xr) ? xr : active(gamepad) ? gamepad : preferred ?? xr ?? gamepad)
    ?? controls('none', 'No controller detected', 0, 0, 0, false);
}

function headPose(pose, previousYaw) {
  const p = pose?.transform?.position;
  const q = pose?.transform?.orientation;
  if (!p || !q || ![p.x, p.y, p.z, q.x, q.y, q.z, q.w].every(Number.isFinite)) return null;
  const norm = Math.hypot(q.x, q.y, q.z, q.w);
  if (norm < 0.0001) return null;
  const x = q.x / norm, y = q.y / norm, z = q.z / norm, w = q.w / norm;
  const forwardX = -2 * (x * z + w * y);
  const forwardZ = -(1 - 2 * (x * x + y * y));
  const yaw = Math.hypot(forwardX, forwardZ) > 0.1
    ? Math.atan2(-forwardX, -forwardZ) : previousYaw;
  return { x: p.x, y: p.y, z: p.z, yaw };
}

function rotate(x, z, yaw) {
  return { x: Math.cos(yaw) * x + Math.sin(yaw) * z,
    z: -Math.sin(yaw) * x + Math.cos(yaw) * z };
}

export function createHolodeckLocomotion({
  room = HOLODECK_ROOM, obstacles = HOLODECK_OBSTACLES, comfort, floorRelativeY = false, multiRegion = false, deckWorld = null,
} = {}) {
  const rig = { x: 0, y: 0, z: 0, yaw: 0 };
  let previousTime = null;
  let previousSource = 'none';
  let headYaw = 0;
  let armed = false;
  let deckPosition=null,deckHeld=false;
  const deckEnabled=!!deckWorld&&floorRelativeY===true&&typeof deckWorld.move==='function';
  const handArmed = { left: false, turn: false, reset: false };
  let standardResetArmed = false;

  function update({ time, pose, input, visible = true, dynamicObstacles = [], onWalk, heldObjects=false }) {
    const heightOffset=comfort?.getState().heightOffset ?? 0;
    rig.y = (deckEnabled&&deckPosition?deckPosition.y:0)+heightOffset;
    const head = headPose(pose, headYaw);
    const elapsed = previousTime === null ? 0 : time - previousTime;
    const validTime = Number.isFinite(time) && elapsed >= 0 && elapsed <= TRACKING_GAP_MS;
    const neutral = input.moveX === 0 && input.moveY === 0
      && Math.abs(input.turn) <= DEAD_ZONE && !input.reset;
    function deckPositionCheck(){
      const tracked=rotate(head.x,head.z,rig.yaw),here={x:rig.x+tracked.x,z:rig.z+tracked.z};
      if(!Number.isFinite(heightOffset)||head.y+heightOffset+.12>1.95||head.y+heightOffset<=.3)return false;
      if(!deckPosition){const origin={...here,y:0},r=deckWorld.move(origin,{x:0,z:0},dynamicObstacles);if(!r.ok||Math.abs(r.position.y)>1e-6)return false;deckPosition=r.position;return true;}
      const physical={x:here.x-deckPosition.x,z:here.z-deckPosition.z};
      if(Math.hypot(physical.x,physical.z)>.18)return false;
      // After a hold, rearm only at exactly the previously validated pose.
      if(deckHeld&&(!neutral||Math.hypot(physical.x,physical.z)>1e-6))return false;
      if(physical.x===0&&physical.z===0){deckHeld=false;return true;}
      const r=deckWorld.move(deckPosition,physical,dynamicObstacles);
      if(!r.ok||Math.abs(r.position.y-deckPosition.y)>1e-6||Math.abs(r.position.x-here.x)>1e-6||Math.abs(r.position.z-here.z)>1e-6)return false;
      deckPosition=r.position;deckHeld=false;return true;
    }
    if(deckEnabled&&visible&&head&&validTime&&input.source==='none'){
      previousTime=time;armed=false;handArmed.left=handArmed.turn=handArmed.reset=false;standardResetArmed=false;previousSource=input.source;
      if(!deckPositionCheck()){deckHeld=true;return {...rig,controller:input.label,state:'deck-tracking-hold',renderAllowed:false,deckFloorY:deckPosition?.y??0};}
      return {...rig,controller:input.label,state:'paused',deckFloorY:deckPosition.y};
    }
    if (!visible || !head || !validTime || input.source === 'none') {
      previousTime = null;
      armed = false;
      handArmed.left = handArmed.turn = handArmed.reset = false;
      standardResetArmed = false;
      previousSource = input.source;
      if(deckEnabled){deckHeld=true;return {...rig,controller:input.label,state:'deck-tracking-hold',renderAllowed:false,deckFloorY:deckPosition?.y??0};}
      return { ...rig, controller: input.label, state: 'paused' };
    }
    previousTime = time;
    headYaw = head.yaw;
    if (input.source !== previousSource) {
      armed = false;
      handArmed.left = handArmed.turn = handArmed.reset = false;
      standardResetArmed = false;
      previousSource = input.source;
    }
    // A surviving hand keeps the composite XR source alive. Rearm the other
    // hand independently after an observed neutral sample, not just presence.
    if (input.source === 'xr') {
      const { left, right } = input.xrHands ?? {};
      if (!left) handArmed.left = false;
      else if (left.neutral === true) handArmed.left = true;
      if (!right) handArmed.turn = false;
      else if (right.turnNeutral === true) handArmed.turn = true;
      // Optional recenter button metadata may be absent while turn is valid.
      // An absent record is never an observed release.
      if (typeof right?.resetPressed !== 'boolean') handArmed.reset = false;
      else if (right.resetPressed === false && right.turnNeutral === true) handArmed.reset = true;
    } else {
      // Standard-pad motion remains usable if the optional button evidence is
      // absent. Recenter requires its own actual release on neutral sticks.
      if (typeof input.standardResetPressed !== 'boolean') standardResetArmed = false;
      else if (input.standardResetPressed === false && neutral) standardResetArmed = true;
    }
    if(deckEnabled&&!deckPositionCheck()){deckHeld=true;armed=false;standardResetArmed=false;return {...rig,controller:input.label,state:'deck-tracking-hold',renderAllowed:false,deckFloorY:deckPosition?.y??0};}
    if (!armed) {
      armed = neutral;
      return { ...rig, controller: input.label, state: armed ? 'ready' : 'release-sticks',...(deckEnabled?{deckFloorY:deckPosition.y}:{}) };
    }
    const xrInput = input.source === 'xr';
    if (input.reset && (xrInput ? handArmed.reset : standardResetArmed && input.standardResetPressed === true)) {
      rig.yaw = -headYaw;
      const headAtEntrance = rotate(head.x, head.z, rig.yaw);
      // With an admitted deck, recenter orientation around current supported
      // position. Never teleport from one level to another.
      rig.x = (deckEnabled?deckPosition.x:0)-headAtEntrance.x;
      rig.z = (deckEnabled?deckPosition.z:0)-headAtEntrance.z;
      armed = false;
      standardResetArmed = false;
      return { ...rig, controller: input.label, state: 'release-sticks',...(deckEnabled?{deckFloorY:deckPosition.y}:{}) };
    }
    const dt = Math.min(MAX_FRAME_SECONDS, elapsed / 1000);
    const turn = (xrInput && !handArmed.turn) || Math.abs(input.turn) <= DEAD_ZONE ? 0
      : Math.sign(input.turn) * (Math.abs(input.turn) - DEAD_ZONE) / (1 - DEAD_ZONE);
    if (turn !== 0) {
      const before = rotate(head.x, head.z, rig.yaw);
      rig.yaw -= turn * TURN_RADIANS_PER_SECOND * dt;
      rig.yaw = Math.atan2(Math.sin(rig.yaw), Math.cos(rig.yaw));
      const after = rotate(head.x, head.z, rig.yaw);
      // Turn about the current head position, including room-scale movement.
      rig.x += before.x - after.x;
      rig.z += before.z - after.z;
    }
    const direction = xrInput && !handArmed.left ? { x: 0, z: 0 }
      : rotate(input.moveX, input.moveY, rig.yaw + headYaw);
    const tracked = rotate(head.x, head.z, rig.yaw);
    const collisionObstacles = Array.isArray(dynamicObstacles) && dynamicObstacles.length
      ? [...obstacles, ...dynamicObstacles] : obstacles;
    const bodyBottomY = floorRelativeY ? rig.y : undefined;
    const bodyTopY = floorRelativeY ? rig.y + head.y + BODY_HEAD_CLEARANCE : undefined;
    const position = { x: rig.x + tracked.x, z: rig.z + tracked.z };
    const delta = { x: direction.x * SPEED * dt, z: direction.z * SPEED * dt };
    // The ordinary Holodeck keeps the existing room clamp. Only an explicit
    // normal-entry owner opt-in uses the already bounded corridor resolver.
    if(deckEnabled){
      if(delta.x===0&&delta.z===0)return {...rig,controller:input.label,state:'ready',deckFloorY:deckPosition.y};
      const result=deckWorld.move(deckPosition,delta,dynamicObstacles);
      if(!result.ok||Math.abs(result.position.y-deckPosition.y)>.18+1e-6||(heldObjects&&Math.abs(result.position.y-deckPosition.y)>1e-6))return {...rig,controller:input.label,state:'deck-obstacle',deckFloorY:deckPosition.y};
      rig.x+=result.position.x-deckPosition.x;rig.z+=result.position.z-deckPosition.z;
      deckPosition=result.position;rig.y=deckPosition.y+heightOffset;
      return {...rig,controller:input.label,state:'ready',deckFloorY:deckPosition.y};
    }
    const travel = multiRegion === true
      ? resolveHolodeckMultiRegionMovement(position, delta, {
        radius: HOLODECK_BODY_RADIUS, dynamicObstacles: collisionObstacles, onWalk,
      })
      : resolveHolodeckMovement(position, delta,
        { room, obstacles: collisionObstacles, bodyBottomY, bodyTopY });
    rig.x += travel.x;
    rig.z += travel.z;
    return { ...rig, controller: input.label, state: 'ready' };
  }

  return { update };
}

// Column-major: world view = tracked eye view * inverse(virtual walking rig).
// Each eye retains its native tracked pose and stereo separation.
export function applyHolodeckLocomotionToView(view, rig, output = new Float32Array(16)) {
  const c = Math.cos(rig.yaw), s = Math.sin(rig.yaw);
  const tx = -c * rig.x + s * rig.z;
  const ty = -(rig.y ?? 0);
  const tz = -s * rig.x - c * rig.z;
  for (let row = 0; row < 4; row += 1) {
    output[row] = view[row] * c + view[8 + row] * s;
    output[4 + row] = view[4 + row];
    output[8 + row] = -view[row] * s + view[8 + row] * c;
    output[12 + row] = view[row] * tx + view[4 + row] * ty + view[8 + row] * tz + view[12 + row];
  }
  return output;
}
