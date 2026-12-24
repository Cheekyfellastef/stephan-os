// Isolated, inert interaction slice. No launch, dispatch, permissions or I/O.
export const GATE_ROOM = Object.freeze({ halfWidth: 8, frontZ: -16, backZ: 2, height: 3.4 });
export const GATE_WINDOW = Object.freeze({z:GATE_ROOM.frontZ+.11,halfWidth:6.4,sill:.54,head:3.04});
export const GATE_PLANE = Object.freeze({ x: 0, z: (GATE_ROOM.frontZ+GATE_ROOM.backZ)*.5, halfWidth: 0.95 });
export const DHD = Object.freeze({ x: -2.02, y: 1.18, z: GATE_PLANE.z+1.2, halfWidth: 0.60, halfHeight: 0.32 });
export const DESTINATION = Object.freeze({ id: 'starfield-preview', glyph: '◇', title: 'Starfield', icon: '✦' });

export const GATE_ROOM_OBSTACLES = Object.freeze([
  // Gate pylons and DHD plinth. Clear center aperture remains walkable.
  { minX: -1.61, maxX: -1.10, minZ: GATE_PLANE.z-.19, maxZ: GATE_PLANE.z+.19 },
  { minX: 1.10, maxX: 1.61, minZ: GATE_PLANE.z-.19, maxZ: GATE_PLANE.z+.19 },
  { minX: DHD.x-.57, maxX: DHD.x+.57, minZ: DHD.z-.475, maxZ: DHD.z+.215 },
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
