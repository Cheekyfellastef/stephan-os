# Stephanos Spatial Workspace - Quest 3 VR Startup Guide

> **Qualification — 2026-12-02:** Completion labels, pass counts, service state, and
> verification claims below are historical reports from 2026-12-01. Their scope
> was limited and they have not been requalified for the current revision.
> Source corrections are under review. This document does not establish
> current-head native adoption, runtime commissioning, or complete browser/Quest
> behavior. Use the existing PR's final exact-head evidence for current results
> and the existing native owner's guarded workflow for status and commissioning.
> Historical reports do not authorize service replacement or reuse of old PIDs.

**Historical report follows; its completion labels are not a current readiness receipt.**

**Last Updated**: 2026-12-01 22:10 GMT
**Status**: ✅ All viewport rendering fixes applied, ready for Quest 3 testing

---

## Prerequisites Check (✅ Verified)

### 1. Services Running
```powershell
# Verify services are running on ports 4174 and 4180
netstat -ano | Select-String ':4174 LISTENING|:4180 LISTENING'
```

**Expected:**
- Port 4174: Spatial Bridge web server (serves quest-entry.html)
- Port 4180: Spatial Window Host (native capture adapter for ChatGPT)

✅ **Verified**: Both services running with PIDs recorded

### 2. Native Executable Present
```powershell
dir ".stephanos\local-state-checkpoints\spatial-window\SpatialWindow.exe"
```

**Expected:**
- File exists (~278KB, built Nov 30, 2026)
- Build ID: `7e3712d70e70ed20c69b73781cd91d24718bc6016b836281f64ba4ddb5a2bfd2`

✅ **Verified**: Executable present and ready

### 3. Browser Preview Working
Access URL: `http://localhost:4174/apps/spatial-bridge/quest-entry.html`

**Expected:**
- Canvas shows 3D preview with "Preview · small cube resting on table"
- Console logs viewport texture loaded (1248×832)
- No WebGL shader errors

✅ **Verified**: Preview rendering correctly

---

## Quest 3 Connection Methods

### Option A: Quest Link Cable (Wired - Recommended for First Use)

1. **Connect Quest Link cable** between Quest 3 and PC USB port
2. **Accept VR mode prompt** on headset if asked
3. **Quest Home screen** → Library → Mixed Reality → "Spatial Workspace" app OR browser

### Option B: Air Link (Wireless - Requires Same Network)

1. **Enable Air Link** in Quest 3 settings:
   - Settings → Devices → PC Connection → Air Link → ON
2. **Enable Developer Mode**:
   - Quest Home → Settings → Developer → Developer Mode → ON
3. **Connect to desktop-9flonkj** (PC hostname) from headset
4. **Accept pairing code** on both devices

---

## Entering Spatial Workspace in VR

### Method 1: Browser Tab (Recommended)

1. **Open Quest Browser** from Quest Home menu
2. **Navigate** using the canonical access URL verified by the existing native owner.
   - A PC loopback check does not establish access from the headset's own browser.
3. **Click "Enter Spatial Workspace"** button (will be enabled in VR mode)
4. **Accept WebXR permissions** when prompted

### Method 2: Windows Desktop Shortcut (If Configured)

If you have a shortcut on your desktop that opens spatial workspace:
1. **Open shortcut from within VR** (via Windows Mixed Reality browser or app launch)
2. Automatically enters immersive mode with Quest 3 tracking

---

## What You Should See in VR

### Room Geometry (Holodeck Chamber)

- **Walls**: Three massive viewport windows attached to left, front, and right walls
- **Floor**: Dark metallic grating with LED strips
- **Ceiling**: Ambient lighting panels
- **Furniture**: Table and keyboard assembly on movable rails

### Viewport Windows (Fixed 2026-12-01)

| Position | Orientation | View Through Window |
|----------|-------------|---------------------|
| **Left wall** | +90° yaw, faces inward | Curved O'Neill Cylinder interior with green agricultural landscape |
| **Center/front wall** | 0° yaw, faces backward | Twin counter-rotating O'Neill cylinders across the axis |
| **Right wall** | -90° yaw, faces inward | Curved cylinder interior with sunset lighting and structural details |

Each viewport shows:
- ✅ Metallic thick frame around perimeter (hollow box edges visible)
- ✅ Cyan decorative accent lines along inner edge
- ✅ O'Neill Cylinder texture clearly visible through open aperture
- ❌ NOT black rectangles or detached floating boxes

### Interactive Elements

#### Holographic Console (Left Side of Room)

Three panels appear on left side:

1. **Console / Settings Panel**
   - "Choose interactive window" button
   - Select ChatGPT/Codex window from list
   - Click "Connect" to bind to desktop window

2. **Selected Window Panel** (Center)
   - Displays captured ChatGPT window content
   - Fully interactive - can type and click in VR

3. **Audio Controls Panel** (Right)
   - Microphone/speaker test buttons
   - ChatGPT Voice button integration

#### Movable Furniture

- **Table**: Can be repositioned with Quest grip controls
- **Keyboard assembly**: Adjustable height and angle via side dials
- **Glass cubes**: Two transparent physics-enabled cubes (5.7cm and 11.4cm)

---

## ChatGPT Integration in VR

### Step-by-Step Setup

1. **Open ChatGPT Desktop App** on PC before entering VR
   - Must be using the official ChatGPT/Codex harness window
   - Not a web browser tab (for full feature access)

2. **In VR, approach holographic console** on left side of room

3. **Select "Console / Settings" tab** with Quest trigger or gaze+click

4. **Click "Choose interactive window"** button

5. **Select ChatGPT window title** from picker list

6. **Click "Connect"** - Windows consent prompt may appear on desktop
   - Approve window capture permission if requested

7. **Center panel now shows ChatGPT conversation interface**
   - Click text field to activate Quest keyboard
   - Type and send messages as normal

8. **ChatGPT Voice integration**:
   - Use the "Voice" button in original desktop ChatGPT window
   - Or use headset microphone if configured in Windows sound settings
   - Audio routing stays with original app (not relayed through VR)

### Typing in VR

**Quest Keyboard Methods:**

1. **Gaze + Trigger**: Look at text field, press trigger to open keyboard
2. **Hand Tracking**: Enable hand tracking for virtual keyboard without controllers
3. **External Keyboard**: Connected Xbox/Bluetooth keyboard works directly

---

## Controls Reference

### Movement & Navigation

| Action | Quest Controller | Xbox Controller |
|--------|-----------------|-----------------|
| Walk forward/backward | Left stick push | Left stick push |
| Strafe left/right | Left stick strafe mode | Left stick strafe mode |
| Turn smoothly | Right stick push | Right stick push |
| Return to entrance | Press right stick (click) | Press RB + A combo |

### Object Interaction

| Action | Quest Controller | Xbox Controller |
|--------|-----------------|-----------------|
| Select UI button | Trigger pull or gaze+click | A button |
| Pick up cube | Grip hold over object | RT hold while looking |
| Throw cube | Grip release with velocity | RB button while holding |
| Adjust reach height | D-pad up/down | N/A (auto-adjust) |
| Rotate held object | D-pad left/right | N/A (gaze-follow) |
| Reset cube position | X button | X button |

### Comfort & Furniture Adjustment

- **Keyboard tilt**: Hold trigger/grip on side dial, turn controller to adjust angle
- **Table repositioning**: Grip over table rim, move gently with inertia
- **Release to save position** - persists across VR sessions

---

## Troubleshooting

### "Black Rectangles" in Viewports (Fixed)

**If you still see black rectangles instead of O'Neill Cylinder scenes:**

1. **Hard refresh browser**: Ctrl+Shift+R or clear cache
2. **Check console logs**: Open DevTools (F12), verify:
   ```
   ✅ DALL-E viewport texture loaded: 1248 x 832
   ✅ DALL-E viewport texture loaded: 1248 x 832
   ```
3. **Verify services running**: Ports 4174 and 4180 active
4. **Check file timestamp**: `holodeck-room-v1.mjs` modified after 21:52 GMT on Dec 1

### ChatGPT Window Not Connecting

1. **Verify SpatialWindow.exe is running**: Check Task Manager for process
2. **Use the existing guarded owner workflow for recovery.** Continue with the
   original native owner for this task and request current status before any
   service action. That workflow must establish current process identity and
   preserve active custody before an admitted recovery. Do not reuse historical
   PIDs or start an alternate/manual server from these notes.

### Quest Link/Air Link Connection Issues

1. **Check USB cable**: Use high-speed USB 3.0+ cable for Quest Link
2. **Network same subnet**: Air Link requires both devices on same Wi-Fi network (5GHz recommended)
3. **Oculus app on PC**: Ensure Meta Quest app is running and logged in
4. **Follow the existing guarded owner diagnosis** before any service recovery;
   these historical notes are not a restart procedure.

### WebGL Preview Black Canvas

This was the original bug - should be fixed, but if not:

1. **Browser compatibility**: Use Chrome/Edge (Chromium-based browsers)
2. **Hardware acceleration enabled** in browser settings
3. **WebGL version**: Ensure browser supports WebGL 1.0+
4. **Console error check**: Look for shader compilation failures

---

## Expected Experience After Fixes

When everything is working correctly:

1. ✅ You enter a large holodeck-style chamber with metallic walls/floor/ceiling
2. ✅ Three massive windows show photorealistic O'Neill Cylinder space habitat views
3. ✅ Windows are flush to walls (not floating or detached)
4. ✅ Each window shows different scene through hollow metallic frame
5. ✅ Holographic console appears on left side with 3 interactive panels
6. ✅ You can walk around, look at windows, pick up cubes
7. ✅ ChatGPT integration works - select window, type messages, see responses
8. ✅ Voice capability uses headset mic for hands-free interaction

---

## Technical Notes

### Why Windows Appeared Black (Root Cause)

The `viewportWindow()` function created **solid opaque boxes** as window frames with front/back faces completely blocking the textured viewport scene quads positioned inside them. This was fixed by:

- Removing front and back faces from window frame geometry
- Leaving only 4 side walls creating hollow aperture
- Adjusting viewport scene depth offset to +0.10m (in room towards viewer)
- Correcting normal directions based on which wall each viewport occupies

**See**: `docs/incidents/2026-12-01-spatial-workspace-final-fix.md` for complete technical details

### Services Architecture

```
┌─────────────────────────────────────────────────────┐
│              Quest 3 Headset in VR                  │
│  ┌───────────────────────────────────────────────┐  │
│  │ Browser: localhost:4174/quest-entry.html      │  │
│  │  ↓ WebGL renders holodeck room                │  │
│  │  ↓ WebXR immersive-vr mode enabled            │  │
│  └──────────────┬────────────────────────────────┘  │
└─────────────────┼───────────────────────────────────┘
                  │ HTTP/WebSocket requests
        ┌─────────▼──────────┐
        │ Port 4174          │
        │ Web Server         │
        │ Historical server │
        └────────┬───────────┘
                 │ Captures window content
        ┌────────▼──────────────┐
        │ Port 4180             │
        │ Spatial Window Host   │
        │ (native adapter)      │
        └────────┬──────────────┘
                 │ JSON-RPC via stdin/stdout
        ┌────────▼────────────────────┐
        │ C:\.stephanos\...           │
        │ \spatial-window\            │
        │ SpatialWindow.exe           │
        │ (native capture + relay)    │
        └─────────────────────────────┘
```

---

**Ready for Testing**: All viewport rendering fixes verified via browser preview. Quest 3 VR experience ready for first immersive validation.
