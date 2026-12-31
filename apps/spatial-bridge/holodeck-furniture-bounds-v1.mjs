// One physical extent contract serves motion, rendering and checkpoint validation.
import { HOLODECK_TABLE, HOLODECK_TABLE_SURFACE, HOLODECK_TABLE_BASE,
  HOLODECK_CONSOLE, HOLODECK_CONSOLE_TRAY, HOLODECK_CONSOLE_SUPPORTS,
  HOLODECK_KEYCAP_RISE_METRES, HOLODECK_DISPLAY, HOLODECK_ROOM } from './holodeck-layout-v1.mjs';
import { HOLODECK_KEYBOARD_HINGE, HOLODECK_KEYBOARD_DIALS } from './holodeck-comfort-v1.mjs';
const targets=Object.freeze(['table','keyboard','display']);
const frozenBounds = axes => Object.freeze(axes.map(axis => Object.freeze(axis)));
const c=HOLODECK_CONSOLE, t=HOLODECK_TABLE;
const supportExtents=axis=>HOLODECK_CONSOLE_SUPPORTS.flatMap(part=>[
  part.center[axis]-part.size[axis]/2,part.center[axis]+part.size[axis]/2,
]);
// Reserve the actual full hinge sweep, not a preferred operator pose. The tray
// reaches its highest point slightly before 90 degrees; the dials stay centred
// on the hinge. These room extents also contain the raised keycaps.
const trayReach=HOLODECK_KEYBOARD_HINGE[2]-(c.center[2]-HOLODECK_CONSOLE_TRAY.halfDepth);
const trayHigh=HOLODECK_KEYBOARD_HINGE[1]+Math.hypot(trayReach,
  HOLODECK_CONSOLE_TRAY.top-HOLODECK_KEYBOARD_HINGE[1]);
const keyboardExtents=frozenBounds([
  [Math.min(...supportExtents(0),...HOLODECK_KEYBOARD_DIALS.map(d=>d.center[0]-d.halfDepth)),
    Math.max(...supportExtents(0),...HOLODECK_KEYBOARD_DIALS.map(d=>d.center[0]+d.halfDepth))],
  [Math.min(c.bottom,...supportExtents(1),...HOLODECK_KEYBOARD_DIALS.map(d=>d.center[1]-d.radius)),
    Math.max(trayHigh,...supportExtents(1),...HOLODECK_KEYBOARD_DIALS.map(d=>d.center[1]+d.radius))],
  [Math.min(...supportExtents(2),c.center[2]-c.halfDepth,
    HOLODECK_KEYBOARD_HINGE[2]-Math.hypot(trayReach,c.top-HOLODECK_CONSOLE_TRAY.bottom)),
    Math.max(...supportExtents(2),...HOLODECK_KEYBOARD_DIALS.map(d=>d.center[2]+d.radius))],
]);
export const FURNITURE_PHYSICAL_EXTENTS=Object.freeze({
  table:frozenBounds([[t.center[0]-t.halfWidth,t.center[0]+t.halfWidth],
    [HOLODECK_TABLE_BASE.bottom,HOLODECK_TABLE_SURFACE.top],
    [t.center[2]-t.halfDepth,t.center[2]+t.halfDepth]]),
  keyboard:keyboardExtents,
  display:frozenBounds([[-4.02,4.02],[0.60,3.08],[HOLODECK_DISPLAY.z-0.18,HOLODECK_DISPLAY.z+0.02]]),
});
const roomExtents=[[-HOLODECK_ROOM.halfWidth,HOLODECK_ROOM.halfWidth],
  [0,HOLODECK_ROOM.height],[HOLODECK_ROOM.frontZ,HOLODECK_ROOM.backZ]];
export const FURNITURE_MOVEMENT_BOUNDS=Object.freeze(Object.fromEntries(targets.map(id=>[
  id,frozenBounds(FURNITURE_PHYSICAL_EXTENTS[id].map(([min,max],axis)=>[
    roomExtents[axis][0]-min,roomExtents[axis][1]-max,
  ])),
])));
export {trayReach as FURNITURE_KEYBOARD_TRAY_REACH,trayHigh as FURNITURE_KEYBOARD_TRAY_HIGH};
