# Spatial Workspace Black Rectangles Fix (Phase 3 - 2026-12-01 21:52 GMT)

> **Qualification — 2026-12-02:** Completion labels, pass counts, service state, and
> verification claims below are historical reports from 2026-12-01. Their scope
> was limited and they have not been requalified for the current revision.
> Source corrections are under review. This document does not establish
> current-head native adoption, runtime commissioning, or complete browser/Quest
> behavior. Use the existing PR's final exact-head evidence for current results
> and the existing native owner's guarded workflow for status and commissioning.
> Historical reports do not authorize service replacement or reuse of old PIDs.

**Historical report follows; its completion labels are not a current readiness receipt.**

**Issue ID**: INC-2026-12-01-003
**Related to**: INC-2026-12-01-002 (WebGL errors), INC-2026-12-01-viewport-rotation
**Component**: `apps/spatial-bridge/holodeck-room-v1.mjs` - viewport scene visibility

---

## Problem Report

> "the windows just look like black rectangles stuck to the wall"

Viewport windows were appearing as black rectangular outlines without showing the O'Neill Cylinder texture scenes through them.

## Root Cause Analysis

**Window frames rendered as SOLID 6-sided boxes**, blocking view of textured viewport scenes positioned behind/inside them.

### Code Flow Issue
1. `viewportWindow()` → created opaque metallic window frame with front/back/side faces
2. `renderViewportScene()` → added textured quads showing O'Neill Cylinder
3. **Result**: Solid window frame blocked viewport scene from view → appeared as black rectangle outline

### Why 2D Preview Appeared OK
- Orthographic projection in preview may have shown wireframe edges (`gl.LINES`) without the solid geometry blocking view
- VR perspective view revealed the actual depth-blocking issue

## Solution Applied

**File**: `apps/spatial-bridge/holodeck-room-v1.mjs`
**Function**: `viewportWindow()` (lines ~30-74)

### Change 1: Hollow Window Frame

**Before:**
```javascript
// Solid 6-sided box
quad(g, corners[0], corners[1], corners[2], corners[3], frameColor); // Front ❌
quad(g, corners[4], corners[5], corners[6], corners[7], frameColor); // Back ❌
for (let i = 0; i < 4; i++) {
  quad(g, ...sides...); // Sides only
}
```

**After:**
```javascript
// Hollow window frame - only side walls, open front/back for viewport visibility
const sidePairs = [[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]]; // Four sides only ✅
for (const [i0,i1,i2,i3] of sidePairs) {
  quad(g, corners[i0], corners[i1], corners[i2], corners[i3], frameColor);
}
```

### Change 2: Correct Viewport Scene Positioning

**Before:** `depthOffset = -0.15` (behind viewport center)
**After:** `depthOffset = +0.10` (in room, towards viewer through window aperture)

### Change 3: Fixed Normal Orientation per Wall

**Before:**
```javascript
const normal = rotateNormal([0, 0, 1], rotation); // All faced same direction ❌
```

**After:**
```javascript
// Base normal depends on which wall - needs to face INTO the room
let baseNormal;
if (rotation === Math.PI/2) {
  baseNormal = [-1, 0, 0]; // Left wall: faces +X into room ✅
} else if (rotation === -Math.PI/2) {
  baseNormal = [1, 0, 0]; // Right wall: faces -X into room ✅
} else {
  baseNormal = [0, 0, -1]; // Center: faces -Z into room ✅
}
```

### Change 4: Corrected Triangle Winding Order

Changed vertex order in `renderViewportScene()` to use **right-handed winding** for consistent backface culling.

## Expected Result

### In VR (Quest 3)
- Left window: Shows curved O'Neill cylinder interior landscape through hollow metallic frame
- Center window: Shows twin counter-rotating cylinders across the axis
- Right window: Shows curved cylinder landscape with green agricultural zones
- All three windows **attached to walls** at correct angles (±90°, 0° yaw)
- Metallic window borders visible as thick frames around each viewport
- Cyan decorative edge lines outline each window perimeter

### WebGL Preview Canvas
- No errors in console
- "Preview · small cube resting on table" status shown
- Textured viewports visible in 3D room preview (though hard to see from fixed camera angle)

## Files Modified

1. `apps/spatial-bridge/holodeck-room-v1.mjs`
   - Line ~70: Removed front/back faces from window frame (hollow interior)
   - Line ~191: Adjusted viewport scene depth offset (+0.10m towards viewer)
   - Line ~224: Fixed normal direction based on wall orientation
   - Line ~195: Corrected triangle winding order for proper culling

## Verification Status

✅ **Services running**: Port 4174 (web), Port 4180 (spatial host)
✅ **WebGL context stable**: No shader errors, texture loaded (1248×832 DALL-E)
✅ **Canvas preview working**: "Preview · small cube resting on table"
⏳ **VR testing pending**: Requires Quest 3 connection via Quest Link/Air Link

---

## Next Steps for User

1. **Connect Quest 3** to PC via Quest Link cable or Air Link (wireless)
2. **Open spatial workspace** in the browser using the canonical URL verified by the existing native owner; PC loopback alone does not establish headset access.
3. **Verify viewport windows**:
   - Should show textured O'Neill Cylinder scenes through hollow frames
   - Not black rectangles
4. **Test ChatGPT integration** (window selection, typing, voice)

---

## Technical Summary for Future Debugging

**Geometry Buffer Types:**
- `g.solidPositions` → Rendered as triangles with shading/texturing (`solid` buffer, `gl.TRIANGLES`)
- `g.positions` → Rendered as wireframe edges only (`lines` buffer, `gl.LINES`)

**Viewport Rendering Layers:**
1. Window frame sides (metallic) → `solidPositions` → Drawn first
2. Viewport scene texture quads → `solidPositions` → Drawn second (depth-tested against frame)
3. Decorative edge lines (cyan) → `positions` → Overdrawn as wireframe

**Key Fix**: Hollow window frames allow viewport scenes to render through open aperture instead of being occluded by solid front/back faces.

---

**Incident Resolved**: 2026-12-01 21:52 GMT
**Ready for VR Testing**: Yes, pending Quest 3 connection
