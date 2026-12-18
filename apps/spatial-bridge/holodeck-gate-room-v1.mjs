// Isolated, inert interaction slice. No launch, dispatch, permissions or I/O.
export const GATE_ROOM = Object.freeze({ halfWidth: 4, frontZ: -7, backZ: 2, height: 3.4 });
export const GATE_PLANE = Object.freeze({ x: 0, z: -3.55, halfWidth: 0.95 });
export const DHD = Object.freeze({ x: -2.02, y: 1.18, z: -2.35, halfWidth: 0.60, halfHeight: 0.32 });
export const DESTINATION = Object.freeze({ id: 'starfield-preview', glyph: '◇', title: 'Starfield', icon: '✦' });

export const GATE_ROOM_OBSTACLES = Object.freeze([
  // Gate pylons and DHD plinth. Clear center aperture remains walkable.
  { minX: -1.61, maxX: -1.10, minZ: -3.74, maxZ: -3.36 },
  { minX: 1.10, maxX: 1.61, minZ: -3.74, maxZ: -3.36 },
  { minX: -2.59, maxX: -1.45, minZ: -2.66, maxZ: -2.37 },
].map(Object.freeze));

export function crossesGateForward(from, to, gate = GATE_PLANE) {
  if (![from?.x, from?.z, to?.x, to?.z].every(Number.isFinite)) return false;
  // Half-open edge: consecutive frames can share a point on the plane, but
  // only the approach frame owns the crossing, never the departure frame.
  if (from.z <= gate.z || to.z > gate.z) return false;
  const t = (from.z - gate.z) / (from.z - to.z);
  const crossingX = from.x + (to.x - from.x) * t;
  return Math.abs(crossingX - gate.x) < gate.halfWidth;
}

export function createGateRoom() {
  let phase = 'idle';
  let crossingCount = 0;
  let canArm = true;
  return {
    selectDestination(id) {
      if (!canArm || phase !== 'idle' || id !== DESTINATION.id) return false;
      phase = 'armed';
      return true;
    },
    acceptWalk(from, to) {
      if (phase !== 'armed' || !crossesGateForward(from, to)) return null;
      phase = 'arrived';
      crossingCount += 1;
      return { type: 'preview-arrival', routeId: DESTINATION.id, crossingCount };
    },
    resetPreview() {
      if (phase === 'idle') return false;
      phase = 'idle';
      canArm = false;
      return true;
    },
    confirmEntrance(z) {
      // Rearm only after returning a deliberate walking distance on entry side.
      if (Number.isFinite(z) && z > GATE_PLANE.z + 0.55) canArm = true;
    },
    snapshot() { return { phase, crossingCount, canArm }; },
  };
}

export function hitsDialPanel(origin, direction, panel = DHD) {
  if (![origin?.x, origin?.y, origin?.z, direction?.x, direction?.y, direction?.z].every(Number.isFinite)
    || origin.z <= panel.z || direction.z >= -0.001) return false;
  const t = (panel.z - origin.z) / direction.z;
  return Math.abs(origin.x + t * direction.x - panel.x) <= panel.halfWidth
    && Math.abs(origin.y + t * direction.y - panel.y) <= panel.halfHeight;
}
