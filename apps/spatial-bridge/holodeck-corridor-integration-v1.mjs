/**
 * Holodeck Corridor Integration V1
 *
 * Integrates corridor entrance through back wall (Z=+backZ) connecting to Gate Room.
 * Preserves all existing Holodeck elements (three viewports, console, furniture).
 * Supports inert preview mode before any approved destination dispatch.
 *
 * Goal: #1717 - VR Link V0 Holodeck Baseline with corridor connection
 * Design verified: 2026-12-10 (gate-room-integration-design-record-20261210.md)
 *
 * CRITICAL: Uses solid geometry buffers (solidPositions, solidColors, normals, emissions, texCoords)
 * matching holodeck-room-v1.mjs structure. Do NOT write to positions/colors (LINES buffer).
 */

import { HOLODECK_ROOM } from './holodeck-layout-v1.mjs';

// Corridor entrance through back wall of Holodeck
export const CORRIDOR_ENTRANCE = Object.freeze({
  x: 0,                    // Centered horizontally on back wall
  z: HOLODECK_ROOM.backZ - 0.05, // Slightly inside back wall (3.0 - 0.05 = 2.95)
  halfWidth: 1.4,          // 2.8m wide doorway aperture
  halfHeight: 2.1,         // 4.2m tall (room height 3.2m, with header clearance)
  bottom: 0,               // Floor-to-ceiling entrance
  top: HOLODECK_ROOM.height + 0.5, // Extend above ceiling for headroom
});

// Corridor passage dimensions (connecting Holodeck to Gate Room)
export const CORRIDOR_PASSAGE = Object.freeze({
  length: 3.5,             // 3.5m corridor before reaching Gate Room
  width: 2.8,              // Matches doorway width
  height: 3.0,             // Standard ceiling height
  wallThickness: 0.15,     // Wall thickness
  ceilingLights: true,     // Ambient ceiling illumination
});

// Gate Room entrance from corridor perspective
export const GATE_ROOM_ENTRANCE = Object.freeze({
  x: 0,
  z: null,                // Calculated at runtime based on corridor length
  halfWidth: 2.5,         // Wider opening into Gate Room proper
  halfHeight: 1.5,        // Standard doorway height (arched top)
  bottom: 0,
  top: 3.0,
});

// Navigation boundaries for corridor pathfinding
export const CORRIDOR_OBSTACLES = Object.freeze([
  // Doorway pylons/frame elements at entrance
  Object.freeze({ minX: -1.5, maxX: -1.2, minZ: CORRIDOR_ENTRANCE.z - 0.1, maxZ: CORRIDOR_ENTRANCE.z + 0.1 }),
  Object.freeze({ minX: 1.2, maxX: 1.5, minZ: CORRIDOR_ENTRANCE.z - 0.1, maxZ: CORRIDOR_ENTRANCE.z + 0.1 }),
]);

/**
 * Add corridor doorway to existing Holodeck room geometry
 *
 * Modifies the g buffer (solidPositions/solidColors/normals/emissions/texCoords) to include:
 * - Doorway aperture in back wall (removes wall segment)
 * - Doorway frame/pylons with structural border
 * - Corridor passage extending from back wall
 * - Ambient lighting for corridor ceiling
 *
 * IMPORTANT: Uses SOLID geometry buffers only. Does NOT modify positions/colors (LINES buffer).
 */
export function addCorridorEntrance(g, existingRoom = HOLODECK_ROOM, visualSideOpening = null, visualWestOpening = null) {
  const CYAN = [0.32, 0.88, 1.0];
  const ICE = [0.68, 0.9, 1.0];
  const GRID = [0.18, 0.43, 0.53];
  const DARK = [0.04, 0.10, 0.14];
  const METAL = [0.15, 0.23, 0.29];

  const { x: dx, z: dz, halfWidth: dw } = CORRIDOR_ENTRANCE;
  const doorTop = existingRoom.height;

  // Helper: triangle for solid geometry (adds positions, colors, normals, emissions, texCoords)
  function triangle(solidPos, solidCol, norms, emiss, tex, a, b, c, color, emissive = 0) {
    // Compute normal
    const u = b.map((v, i) => v - a[i]), v = c.map((n, i) => n - a[i]);
    const cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const length = Math.hypot(...cross);
    const normal = length > 0 ? cross.map(n => n / length) : [0, 1, 0];

    for (const point of [a, b, c]) {
      solidPos.push(...point);
      solidCol.push(...color);
      norms.push(...normal);
      emiss.push(emissive);
      tex.push(0, 0); // UV coordinates (0,0) for non-textured surfaces
    }
  }

  // Helper: quad = 2 triangles for solid geometry
  function quad(solidPos, solidCol, norms, emiss, tex, a, b, c, d, color, emissive = 0) {
    triangle(solidPos, solidCol, norms, emiss, tex, a, b, c, color, emissive);
    triangle(solidPos, solidCol, norms, emiss, tex, a, c, d, color, emissive);
  }

  // Helper: box for solid geometry (pylons, arches)
  function boxSolid(solidPos, solidCol, norms, emiss, tex, center, size, color) {
    const [x,y,z] = center;
    const [w,h,d] = size.map(n => n/2);
    const p = [
      [x-w,y-h,z-d], [x+w,y-h,z-d], [x+w,y+h,z-d], [x-w,y+h,z-d],
      [x-w,y-h,z+d], [x+w,y-h,z+d], [x+w,y+h,z+d], [x-w,y+h,z+d]
    ];
    const faces = [
      [0,3,2,1], [4,5,6,7], // Left/Right
      [0,4,7,3], [1,2,6,5], // Front/Back
      [3,7,6,2], [0,1,5,4]  // Top/Bottom
    ];
    for (const [i0,i1,i2,i3] of faces) {
      quad(solidPos, solidCol, norms, emiss, tex,
        p[i0], p[i1], p[i2], p[i3], color);
      quad(solidPos, solidCol, norms, emiss, tex,
        p[i0], p[i2], p[i3], p[i3], color);
    }
  }

  // === DOORWAY FRAME (structural pylons on either side) ===
  const frameThickness = 0.15;
  const leftPylon = [dx - dw, doorTop/2, dz];
  const rightPylon = [dx + dw, doorTop/2, dz];

  // Left and right pylon boxes (solid geometry with normals)
  boxSolid(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    leftPylon, [frameThickness, doorTop, frameThickness], METAL);
  boxSolid(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    rightPylon, [frameThickness, doorTop, frameThickness], METAL);

  // Cyan accent lines on doorway pylons (LINES buffer for wireframe overlay)
  const outlinePoint = (xPos, yPos) => [
    [xPos - frameThickness/2, yPos, dz - frameThickness/2],
    [xPos + frameThickness/2, yPos, dz - frameThickness/2],
    [xPos + frameThickness/2, yPos + 0.1, dz - frameThickness/2],
    [xPos - frameThickness/2, yPos + 0.1, dz - frameThickness/2]
  ];
  const leftPoints = outlinePoint(leftPylon[0], 0);
  const rightPoints = outlinePoint(rightPylon[0], 0);
  for (const pts of [leftPoints, rightPoints]) {
    for (let i = 0; i < 4; i++) {
      g.positions.push(...pts[i], ...pts[(i+1)%4]);
      g.colors.push(...CYAN, ...CYAN);
    }
  }

  // === CORRIDOR PASSAGE WALLS (left/right) ===
  const passageEndZ = dz + CORRIDOR_PASSAGE.length;
  const wallHalfWidth = CORRIDOR_PASSAGE.width / 2 - 0.1;

  // Left corridor wall (solid geometry with normals)
  const leftWallX = -wallHalfWidth;
  if(visualWestOpening){
    const {z0,z1,top,landingX}=visualWestOpening;
    if(![z0,z1,top,landingX].every(Number.isFinite)||!(dz<z0&&z0<z1&&z1<passageEndZ&&0<top&&top<CORRIDOR_PASSAGE.height&&landingX<leftWallX))throw new RangeError('Invalid preview west opening');
    for(const [a,b,lo,hi] of [[0,CORRIDOR_PASSAGE.height,dz,z0],[0,CORRIDOR_PASSAGE.height,z1,passageEndZ],[top,CORRIDOR_PASSAGE.height,z0,z1]]){
      quad(g.solidPositions,g.solidColors,g.normals,g.emissions,g.texCoords,[leftWallX,a,lo],[leftWallX,a,hi],[leftWallX,b,hi],[leftWallX,b,lo],GRID);
    }
    quad(g.solidPositions,g.solidColors,g.normals,g.emissions,g.texCoords,[leftWallX,0,z0],[landingX,0,z0],[landingX,0,z1],[leftWallX,0,z1],DARK);
  } else {
  quad(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    [leftWallX, 0, dz], [leftWallX, 0, passageEndZ],
    [leftWallX, CORRIDOR_PASSAGE.height, passageEndZ], [leftWallX, CORRIDOR_PASSAGE.height, dz],
    GRID);
  }

  const rightWallX = wallHalfWidth;
  if(visualSideOpening){
    const {z0,z1,top,landingX}=visualSideOpening;
    if(![z0,z1,top,landingX].every(Number.isFinite)||!(dz<z0&&z0<z1&&z1<passageEndZ&&0<top&&top<CORRIDOR_PASSAGE.height&&rightWallX<landingX))throw new RangeError('Invalid preview side opening');
    for(const [a,b,lo,hi] of [[0,CORRIDOR_PASSAGE.height,dz,z0],[0,CORRIDOR_PASSAGE.height,z1,passageEndZ],[top,CORRIDOR_PASSAGE.height,z0,z1]]){
      quad(g.solidPositions,g.solidColors,g.normals,g.emissions,g.texCoords,[rightWallX,a,lo],[rightWallX,a,hi],[rightWallX,b,hi],[rightWallX,b,lo],GRID);
    }
    quad(g.solidPositions,g.solidColors,g.normals,g.emissions,g.texCoords,[rightWallX,0,z0],[rightWallX,0,z1],[landingX,0,z1],[landingX,0,z0],DARK);
  } else {
  // World-right is screen-left when walking toward the Gate Room. Use all
  // four corners once so the second triangle does not collapse to a point.
  const rightWallX = wallHalfWidth;
  quad(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    [rightWallX, 0, dz], [rightWallX, 0, passageEndZ],
    [rightWallX, CORRIDOR_PASSAGE.height, passageEndZ], [rightWallX, CORRIDOR_PASSAGE.height, dz],
    GRID);

  }

  // Corridor floor (dark gray)
  quad(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    [-wallHalfWidth, 0, dz], [-wallHalfWidth, 0, passageEndZ],
    [wallHalfWidth, 0, passageEndZ], [wallHalfWidth, 0, dz],
    DARK);

  // Keep corridor ceiling lighting outside the viewport texture-marker band.
  quad(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    [-wallHalfWidth, CORRIDOR_PASSAGE.height, dz],
    [wallHalfWidth, CORRIDOR_PASSAGE.height, dz],
    [wallHalfWidth, CORRIDOR_PASSAGE.height, passageEndZ],
    [-wallHalfWidth, CORRIDOR_PASSAGE.height, passageEndZ],
    ICE, 0.6);

  // Corridor end wall (partial, with gate room entrance opening)
  const entranceTop = GATE_ROOM_ENTRANCE.top;

  // Left side of end wall (above entrance)
  quad(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    [-wallHalfWidth, entranceTop, passageEndZ], [0, entranceTop, passageEndZ],
    [0, CORRIDOR_PASSAGE.height, passageEndZ], [-wallHalfWidth, CORRIDOR_PASSAGE.height, passageEndZ],
    GRID);

  // Right side of end wall (above entrance)
  quad(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    [0, entranceTop, passageEndZ], [wallHalfWidth, entranceTop, passageEndZ],
    [wallHalfWidth, CORRIDOR_PASSAGE.height, passageEndZ], [0, CORRIDOR_PASSAGE.height, passageEndZ],
    GRID);

  // Entrance aperture frame (top arch/cornice) - solid geometry
  const archHeight = 0.3;
  boxSolid(g.solidPositions, g.solidColors, g.normals, g.emissions, g.texCoords,
    // Start the cornice at the passage exit, so its underside never shares
    // the corridor ceiling's depth plane over a nonzero area.
    [0, entranceTop + archHeight/2, passageEndZ + 0.1],
    [CORRIDOR_ENTRANCE.halfWidth * 1.5, archHeight, 0.2],
    METAL);

  return {
    corridorObstacles: CORRIDOR_OBSTACLES,
    passageLength: CORRIDOR_PASSAGE.length,
    gateRoomZOffset: passageEndZ + GATE_ROOM_ENTRANCE.halfWidth // Approximate distance to Gate Room center
  };
}

/**
 * Check if navigation path crosses from Holodeck into corridor
 */
export function crossesCorridorEntrance(from, to) {
  if (![from?.x, from?.z, to?.x, to?.z].every(Number.isFinite)) return false;

  // Must be moving forward through the back wall (Z increasing past backZ)
  const backWall = HOLODECK_ROOM.backZ - 0.1;

  if (from.z > backWall || to.z <= backWall) return false;

  // Check horizontal alignment with doorway aperture
  const withinApertureX = Math.abs(from.x) < CORRIDOR_ENTRANCE.halfWidth;
  const withinApertureZ = from.z > HOLODECK_ROOM.backZ - 0.5 && to.z > backWall;

  return withinApertureX && withinApertureZ;
}

/**
 * Merge Holodeck and corridor obstacles for locomotion pathfinding
 */
export function mergeCorridorObstacles(holodeckObstacles, corridorObstacles = CORRIDOR_OBSTACLES) {
  return [...holodeckObstacles, ...corridorObstacles];
}
