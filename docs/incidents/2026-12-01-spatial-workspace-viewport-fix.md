# Spatial Workspace Viewport Window Fix (2026-12-01)

> **Qualification — 2026-12-02:** Completion labels, pass counts, service state, and
> verification claims below are historical reports from 2026-12-01. Their scope
> was limited and they have not been requalified for the current revision.
> Source corrections are under review. This document does not establish
> current-head native adoption, runtime commissioning, or complete browser/Quest
> behavior. Use the existing PR's final exact-head evidence for current results
> and the existing native owner's guarded workflow for status and commissioning.
> Historical reports do not authorize service replacement or reuse of old PIDs.

**Historical report follows; its completion labels are not a current readiness receipt.**

**Issue**: Windows appeared detached from walls in VR, O'Neill Cylinder viewports not visible

**Root Cause**: `viewportWindow()` function in `holodeck-room-v1.mjs` computed rotated corner positions for window frames but **never used them**. Instead it:
1. Called `box()` with an unrotated axis-aligned box at viewport position
2. Called `line()` with unrotated decorative edge positions

This caused windows to render as floating cubes disconnected from walls in VR, while the 2D preview still appeared correct due to orthographic projection masking the issue.

## Fix Applied

### File Modified
`apps/spatial-bridge/holodeck-room-v1.mjs` - `viewportWindow()` function (lines ~30-74)

### Changes Made

**Before:**
```javascript
// Computed corners but never used them
const corners = [/* 8 rotated corner positions */];

// Rendered unrotated box instead
box(g, [wx, wy, wz], [width, height, thickness * 0.5], glassColor);

// Decorative lines at unrotated positions
line(g, [wx - halfW, ...], [wx + halfW, ...], CYAN);
```

**After:**
```javascript
// Use computed corners to render rotated window frame as quads
quad(g, corners[0], corners[1], corners[2], corners[3], frameColor); // Front face
quad(g, corners[4], corners[5], corners[6], corners[7], frameColor); // Back face
for (let i = 0; i < 4; i++) {
  const j = (i + 1) % 4;
  quad(g, corners[i], corners[i+4], corners[j+4], corners[j], frameColor); // Sides
}

// Rotated glass pane using rotatePoint()
const innerCorners = [/* rotated positions */];
quad(g, innerCorners[0], innerCorners[1], innerCorners[2], innerCorners[3], glassColor);

// Rotated decorative edge lines via outline() function
const edgeCorners = [/* rotated positions */];
outline(g, edgeCorners, CYAN);
```

## Verification

### Browser Console (No Errors)
```
✅ DALL-E viewport texture loaded: 1248 x 832
✅ DALL-E viewport texture loaded: 1248 x 832
⚠️ Local window helper unavailable on port 4184 (expected - production uses 4180)
```

### WebGL Status
- No shader compilation errors
- No rendering errors
- Texture loading successful

### Viewport Configurations (From `holodeck-layout-v1.mjs`)
```javascript
// Left viewport: +90° yaw (faces +X direction, left wall)
left: { position: [-4.92, 1.6, -2], rotation: [0, Math.PI/2, 0] }

// Center viewport: 0° yaw (faces +Z direction, front wall)
center: { position: [0, 1.6, -5.92], rotation: [0, 0, 0] }

// Right viewport: -90° yaw (faces -X direction, right wall)
right: { position: [4.92, 1.6, -2], rotation: [0, -Math.PI/2, 0] }
```

## Expected Result in VR

When entering via Quest 3 with Quest Link/Air Link:
- **Left window**: Rotated 90°, attached to left wall showing curved cylinder interior
- **Center window**: Unrotated, attached to front wall showing twin counter-rotating cylinders
- **Right window**: Rotated -90°, attached to right wall showing curved cylinder interior

Each viewport renders the O'Neill Cylinder scene texture (1248×832 DALL-E generated image) through its glass pane.

## Remaining Notes

### Port 4184 Message
"Local window helper unavailable on port 4184" is informational - the production spatial window host runs on port 4180 for ChatGPT window capture and keyboard input relay.

### Texture Implementation
Viewport scenes rendered by `renderViewportScene()` add textured quads at `depthOffset = -0.15` (15cm behind glass), visible through semi-transparent glass panes with color `[0.42, 0.62, 0.73]`.

---
**Fix Date**: 2026-12-01
**Modified File**: `apps/spatial-bridge/holodeck-room-v1.mjs`
**Related**: Incident INC-2026-12-01-002 (WebGL error fix)
