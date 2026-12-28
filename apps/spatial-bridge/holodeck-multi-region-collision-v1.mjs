import { virtualPrinterNavigationObstacles } from './spatial-virtual-printer-placed-v1.mjs';
/**
 * Holodeck Multi-Region Collision System V1
 *
 * Supports navigation across multiple connected regions:
 * - Holodeck main chamber (HOLODECK_ROOM)
 * - Corridor passage (connects Holodeck back wall to Gate Room)
 * - Transformed Gate Room (aligned to corridor exit)
 *
 * Preserves static wall collisions with dynamic furniture obstacles.
 * Supports onWalk callbacks for DHD interaction and gate crossing detection.
 *
 * Goal: #1717 — VR Link V0 Holodeck Baseline with corridor+Gate Room integration
 */

import { HOLODECK_ROOM, HOLODECK_OBSTACLES, HOLODECK_BODY_RADIUS } from './holodeck-layout-v1.mjs';
import { CORRIDOR_ENTRANCE, CORRIDOR_PASSAGE, CORRIDOR_OBSTACLES, mergeCorridorObstacles, GATE_ROOM_ENTRANCE } from './holodeck-corridor-integration-v1.mjs';
import { GATE_ROOM, GATE_ROOM_OBSTACLES, GATE_PLANE, DHD, crossesGateForward, hitsDialPanel } from './holodeck-gate-room-v1.mjs';

const EPSILON = 1e-7;

const CORRIDOR_FAR_Z=CORRIDOR_ENTRANCE.z+CORRIDOR_PASSAGE.length;
const CORRIDOR_HALF=CORRIDOR_PASSAGE.width/2-0.1;

// A 180-degree yaw places the original room's local +Z back entrance
// at the end of the existing +Z corridor. Renderer and collision share it.
export const TRANSFORMED_GATE_ROOM = Object.freeze({
  ...GATE_ROOM,
  zOffset: CORRIDOR_FAR_Z+GATE_ROOM.backZ,
  frontZ: CORRIDOR_FAR_Z,
  backZ: CORRIDOR_FAR_Z+GATE_ROOM.backZ-GATE_ROOM.frontZ,
});
export function gateRoomPointToWorld(x,y,z) {
  return [-x,y,TRANSFORMED_GATE_ROOM.zOffset-z];
}
export function gateRoomWorldToLocal(position) {
  return {x:-position.x,z:TRANSFORMED_GATE_ROOM.zOffset-position.z};
}
export const TRANSFORMED_GATE_PLANE = Object.freeze({
  ...GATE_PLANE, x:-GATE_PLANE.x, z:TRANSFORMED_GATE_ROOM.zOffset-GATE_PLANE.z,
});
export const TRANSFORMED_DHD = Object.freeze({
  ...DHD, x:-DHD.x, z:TRANSFORMED_GATE_ROOM.zOffset-DHD.z,
});
export function holodeckGateDhdHit(origin,direction) {
  if(!Array.isArray(origin)||!Array.isArray(direction)||origin.length!==3||direction.length!==3||
     !origin.every(Number.isFinite)||!direction.every(Number.isFinite)||
     origin[2]<TRANSFORMED_GATE_ROOM.frontZ||origin[2]>TRANSFORMED_GATE_ROOM.backZ)return null;
  const start=gateRoomWorldToLocal({x:origin[0],z:origin[2]});
  const localDirection={x:-direction[0],y:direction[1],z:-direction[2]};
  if(!hitsDialPanel({...start,y:origin[1]},localDirection))return null;
  const distance=(DHD.z-start.z)/localDirection.z;
  return distance>0&&distance<=5?{id:'inert-gate-dhd',distance,gateDhd:true}:null;
}
export function transformGateRoomObstacles() {
  return GATE_ROOM_OBSTACLES.map(({minX,maxX,minZ,maxZ})=>({
    minX:-maxX,maxX:-minX,minZ:TRANSFORMED_GATE_ROOM.zOffset-maxZ,
    maxZ:TRANSFORMED_GATE_ROOM.zOffset-minZ,
  }));
}
const frameWall=(minX,maxX,minZ,maxZ)=>({minX,maxX,minZ,maxZ});
const half=HOLODECK_ROOM.halfWidth,gateHalf=GATE_ROOM.halfWidth;
const start=HOLODECK_ROOM.backZ,end=TRANSFORMED_GATE_ROOM.backZ;
const nearHalf=Math.min(CORRIDOR_ENTRANCE.halfWidth,CORRIDOR_HALF);
const boundaryWalls=Object.freeze([
  frameWall(-half,-nearHalf,start,start+.03), frameWall(nearHalf,half,start,start+.03),
  frameWall(-half,-half+.03,HOLODECK_ROOM.frontZ,start), frameWall(half-.03,half,HOLODECK_ROOM.frontZ,start),
  frameWall(-CORRIDOR_HALF-.03,-CORRIDOR_HALF,start,CORRIDOR_FAR_Z),
  frameWall(CORRIDOR_HALF,CORRIDOR_HALF+.03,start,CORRIDOR_FAR_Z),
  frameWall(-gateHalf,-CORRIDOR_HALF,CORRIDOR_FAR_Z-.03,CORRIDOR_FAR_Z),
  frameWall(CORRIDOR_HALF,gateHalf,CORRIDOR_FAR_Z-.03,CORRIDOR_FAR_Z),
  frameWall(-gateHalf-.03,-gateHalf,CORRIDOR_FAR_Z,end),
  frameWall(gateHalf,gateHalf+.03,CORRIDOR_FAR_Z,end),
]);

/**
 * Combined obstacles for all regions
 */
export function getAllNavigationObstacles() {
  const holodeckWithCorridor = mergeCorridorObstacles(HOLODECK_OBSTACLES);
  const transformedGateRoom = transformGateRoomObstacles();
  return [...holodeckWithCorridor, ...transformedGateRoom, ...boundaryWalls, ...virtualPrinterNavigationObstacles()];
}

/**
 * Get room bounds for a given Z position (determines which region user is in)
 */
export function getActiveRegionBounds(z) {
  if (z <= HOLODECK_ROOM.backZ) {
    // User in Holodeck or corridor entrance
    return {
      minX: -HOLODECK_ROOM.halfWidth,
      maxX: HOLODECK_ROOM.halfWidth,
      minZ: HOLODECK_ROOM.frontZ,
      maxZ: TRANSFORMED_GATE_ROOM.backZ, // Extend to include corridor + gate room
      halfWidth: HOLODECK_ROOM.halfWidth,
    };
  } else if (z <= CORRIDOR_ENTRANCE.z + CORRIDOR_PASSAGE.length) {
    // User in corridor passage
    const wallHalfWidth = CORRIDOR_PASSAGE.width / 2 - 0.1;
    return {
      minX: -wallHalfWidth,
      maxX: wallHalfWidth,
      minZ: HOLODECK_ROOM.frontZ,
      maxZ: TRANSFORMED_GATE_ROOM.backZ,
      halfWidth: wallHalfWidth,
    };
  } else {
    // User in transformed Gate Room
    const gateRoomLocalX = 0; // Gate room is centered at X=0 relative to corridor
    return {
      minX: gateRoomLocalX - GATE_ROOM.halfWidth,
      maxX: gateRoomLocalX + GATE_ROOM.halfWidth,
      minZ: HOLODECK_ROOM.frontZ,
      maxZ: TRANSFORMED_GATE_ROOM.backZ,
      halfWidth: GATE_ROOM.halfWidth,
    };
  }
}

/**
 * Bounded delta calculation for multi-region navigation
 */
function boundedDeltaMultiRegion(current, delta, bounds, radius) {
  const min = bounds.min + radius;
  const max = bounds.max - radius;

  if (current < min) return Math.max(0, Math.min(delta, max - current));
  if (current > max) return Math.min(0, Math.max(delta, min - current));
  return Math.max(min, Math.min(max, current + delta)) - current;
}

/**
 * Check if point is inside bounding box
 */
const inside = (p, b) =>
  p.x > b.minX + EPSILON && p.x < b.maxX - EPSILON &&
  p.z > b.minZ + EPSILON && p.z < b.maxZ - EPSILON;

/**
 * Ray sweep for box collision detection
 */
function sweep(p, d, b) {
  let enter = -Infinity, leave = Infinity;
  let normal = { x: 0, z: 0 };

  for (const [axis, min, max] of [['x', b.minX, b.maxX], ['z', b.minZ, b.maxZ]]) {
    if (Math.abs(d[axis]) < EPSILON) {
      if (p[axis] <= min || p[axis] >= max) return null;
      continue;
    }
    const a = (min - p[axis]) / d[axis], c = (max - p[axis]) / d[axis];
    const near = Math.min(a, c), far = Math.max(a, c);

    if (near > enter + EPSILON) {
      enter = near;
      normal = { x: 0, z: 0, [axis]: -Math.sign(d[axis]) };
    } else if (Math.abs(near - enter) <= EPSILON) {
      normal[axis] = -Math.sign(d[axis]);
    }
    leave = Math.min(leave, far);
  }

  return enter >= -EPSILON && enter <= 1 && leave > Math.max(0, enter) && enter <= leave
    ? { time: Math.max(0, enter), normal } : null;
}

/**
 * Resolve movement across multi-region space with dynamic obstacles
 *
 * @param {Object} position - Current position {x, z}
 * @param {Object} delta - Desired movement {x, z}
 * @param {Object} options - Configuration
 *   - radius: Body collision radius
 *   - dynamicObstacles: Array of dynamic obstacle boxes
 *   - onWalk: Callback({from, to, crossedGate, hitDHD}) for interaction events
 * @returns {Object} Resolved movement {x, z}
 */
export function resolveHolodeckMultiRegionMovement(position, delta, {
  radius = HOLODECK_BODY_RADIUS,
  dynamicObstacles = [],
  onWalk,
} = {}) {
  const p = { x: position.x, z: position.z };

  // Validate inputs
  if (![p.x, p.z, delta.x, delta.z, radius].every(Number.isFinite) || radius < 0) {
    return { x: 0, z: 0 };
  }

  // Track original position for callbacks
  const fromPos = { ...p };

  // Get bounds based on current Z position
  const bounds = {minX:-HOLODECK_ROOM.halfWidth,maxX:HOLODECK_ROOM.halfWidth,minZ:HOLODECK_ROOM.frontZ,maxZ:TRANSFORMED_GATE_ROOM.backZ};

  // Apply static region bounds (with radius padding)
  let remaining = {
    x: boundedDeltaMultiRegion(p.x, delta.x, { min: bounds.minX, max: bounds.maxX }, radius),
    z: boundedDeltaMultiRegion(p.z, delta.z, { min: bounds.minZ, max: bounds.maxZ }, radius),
  };

  // Expand static obstacles by body radius
  const allStaticObstacles = getAllNavigationObstacles();
  const expandedObstacles = allStaticObstacles.map(b => ({
    minX: b.minX - radius,
    maxX: b.maxX + radius,
    minZ: b.minZ - radius,
    maxZ: b.maxZ + radius,
  }));

  // Add dynamic obstacles (already filtered by vertical overlap in caller)
  const allObstacles = [...expandedObstacles, ...dynamicObstacles];

  // Remove contained footprints for coherent collision resolution
  const boxes = allObstacles.filter((b, i) =>
    !allObstacles.some((other, j) => j !== i &&
      b.minX >= other.minX && b.maxX <= other.maxX &&
      b.minZ >= other.minZ && b.maxZ <= other.maxZ &&
      (j < i || b.minX > other.minX || b.maxX < other.maxX || b.minZ > other.minZ || b.maxZ < other.maxZ)
    )
  );

  // Exit if inside obstacle (nearest face recovery)
  for (const b of boxes) {
    if (!inside(p, b)) continue;

    const faces = [
      { distance: p.x - b.minX, x: -1, z: 0 },
      { distance: b.maxX - p.x, x: 1, z: 0 },
      { distance: p.z - b.minZ, x: 0, z: -1 },
      { distance: b.maxZ - p.z, x: 0, z: 1 },
    ];

    const nearest = Math.min(...faces.map(f => f.distance));
    const exits = faces.filter(f => f.distance <= nearest + EPSILON);
    const exit = exits.sort((a, c) =>
      (c.x * remaining.x + c.z * remaining.z) - (a.x * remaining.x + a.z * remaining.z)
    )[0];

    const outward = Math.max(0, remaining.x * exit.x + remaining.z * exit.z);
    remaining = { x: exit.x * outward, z: exit.z * outward };
  }

  // Sweep-based collision resolution (max 3 passes)
  for (let pass = 0; pass < 3 && Math.hypot(remaining.x, remaining.z) > EPSILON; pass++) {
    let hit = null;

    for (const box of boxes) {
      if (inside(p, box)) continue; // Only explicit outward recovery permitted

      const candidate = sweep(p, remaining, box);
      if (candidate && (!hit || candidate.time < hit.time)) {
        hit = candidate;
      }
    }

    if (!hit) {
      // No collision, apply full movement
      p.x += remaining.x;
      p.z += remaining.z;
      break;
    }

    // Stop just before collision
    const stop = Math.max(0, hit.time - 0.0001 / Math.hypot(remaining.x, remaining.z));
    p.x += remaining.x * stop;
    p.z += remaining.z * stop;

    // Zero remaining movement along collision normal
    remaining.x *= 1 - stop;
    remaining.z *= 1 - stop;
    if (hit.normal.x) remaining.x = 0;
    if (hit.normal.z) remaining.z = 0;
  }

  // Calculate actual displacement
  const toPos = { x: p.x, z: p.z };
  const resolved = { x: toPos.x - position.x, z: toPos.z - position.z };

  // Check for interaction events (gate crossing, DHD hit)
  if (onWalk && (resolved.x !== 0 || resolved.z !== 0)) {
    const crossedGate = crossesGateForward(gateRoomWorldToLocal(fromPos), gateRoomWorldToLocal(toPos));

    // Note: DHD raycasting requires view direction, handled separately in interaction system
    onWalk(fromPos, toPos, { crossedGate });
  }

  return resolved;
}

/**
 * Check if user can return from Gate Room to Holodeck (navigation validation)
 */
export function canReturnToHolodeck(currentZ) {
  // User must be able to walk backward through gate plane and corridor
  return Number.isFinite(currentZ) && currentZ >= HOLODECK_ROOM.frontZ &&
         currentZ < TRANSFORMED_GATE_ROOM.backZ;
}

/**
 * Get corridor entrance guidance (for UI hints)
 */
export function getCorridorGuidance(position) {
  const distToEntrance = CORRIDOR_ENTRANCE.z - position.z;
  const distToGateRoom = (CORRIDOR_ENTRANCE.z + CORRIDOR_PASSAGE.length) - position.z;

  return {
    distanceToCorridorEntrance: Math.max(0, distToEntrance),
    distanceToGateRoom: Math.max(0, distToGateRoom),
    inCorridor: position.z >= HOLODECK_ROOM.backZ && position.z < CORRIDOR_ENTRANCE.z + CORRIDOR_PASSAGE.length,
    inGateRoom: position.z >= CORRIDOR_ENTRANCE.z + CORRIDOR_PASSAGE.length,
  };
}
