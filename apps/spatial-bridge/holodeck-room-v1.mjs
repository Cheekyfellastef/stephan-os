import { appendGateRoomToHolodeckGeometry, sharedCylinderViewportGeometry } from './gate-room-geometry-v1.mjs';
import { GATE_WINDOW } from './holodeck-gate-room-v1.mjs';
import { appendVirtualPrinterScenery } from './spatial-virtual-printer-placed-v1.mjs';
import { createManufacturingDeckGeometry,createManufacturingUnifiedGeometry,closedManufacturingPlatformBounds,PRINTERS as MANUFACTURING_PRINTERS,LOWER as MANUFACTURING_FLOOR } from './manufacturing-deck-world-v1.mjs';
import { closedFreightPlatformBounds } from './living-deck-closed-freight-demo-v1.mjs';
import { buildFreightGeometry } from './living-deck-freight-shaft-prototype.mjs';
import { gateRoomPointToWorld, TRANSFORMED_GATE_ROOM } from './holodeck-multi-region-collision-v1.mjs';
import { addCorridorEntrance, CORRIDOR_ENTRANCE, CORRIDOR_PASSAGE, mergeCorridorObstacles } from './holodeck-corridor-integration-v1.mjs';
import { createExpandedLivingDomePreview } from './living-deck-expanded-dome-preview.mjs';
import { applyHolodeckLocomotionToView } from './holodeck-locomotion-v1.mjs';
import { HOLODECK_ROOM, HOLODECK_TABLE, HOLODECK_CUBE, HOLODECK_CUBES, HOLODECK_OBSTACLES, HOLODECK_DISPLAY, HOLODECK_CONSOLE, ONEILL_CYLINDER_VIEWPORTS } from './holodeck-layout-v1.mjs';
import { HOLODECK_TABLE_SURFACE, HOLODECK_TABLE_BASE, HOLODECK_CONSOLE_SUPPORTS, HOLODECK_CONSOLE_TRAY } from './holodeck-layout-v1.mjs';
import { createHolodeckDisplayRenderer } from './holodeck-display-renderer-v1.mjs';
import { rotate3, add3, scale3, normalize3 } from './holodeck-cube-physics-v1.mjs';
import { consolePointToWorld, consoleDirectionToWorld, HOLODECK_KEYBOARD_DIALS } from './holodeck-comfort-v1.mjs';

// Rotation matrix for yaw-only rotation (around Y axis)
function rotateY(point, angle) {
  const [x, y, z] = point;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [
    x * cos - z * sin,
    y,
    x * sin + z * cos
  ];
}

// Rotate normal vector (same as point for pure rotation)
function rotateNormal(normal, angle) {
  return rotateY(normal, angle);
}

const CYAN = [0.32, 0.88, 1.0], ICE = [0.68, 0.9, 1.0], WARM = [1.0, 0.75, 0.43];
const GRID = [0.18, 0.43, 0.53], GRID_SOFT = [0.10, 0.24, 0.31];
// Design material values for the four explicitly authored console supports.
// Existing palette is interpreted as linear base color for this limited pilot;
// no measured surface, normal texture, environment map or reflection is claimed.
export const CONSOLE_PBR_MATERIALS=Object.freeze({
  metal:Object.freeze({id:1,roughness:.42,metalness:.88}),
  ceramic:Object.freeze({id:2,roughness:.68,metalness:0})
});
const CERAMIC = [0.56, 0.67, 0.73], METAL = [0.15, 0.23, 0.29], DARK = [0.04, 0.10, 0.14];

function viewportWindow(g, viewport) {
  // Create a thick glass window frame for the O'Neill Cylinder viewport
  const [wx, wy, wz] = viewport.position;
  const [thickness, height, width] = viewport.size;
  const rotation = viewport.rotation?.[1] ?? 0; // Yaw rotation around Y axis

  // Window frame (structural border)
  const frameColor = METAL;
  const borderThickness = 0.12; // 12cm structural border

  // Apply rotation to window corners
  const rotatePoint = (px, py, pz) => {
    const rotated = rotateY([px - wx, py - wy, pz - wz], rotation);
    return [wx + rotated[0], wy + rotated[1], wz + rotated[2]];
  };

  // Outer frame rectangle (rotated box)
  const halfW = width / 2 + borderThickness;
  const halfH = height / 2 + borderThickness;
  const halfT = thickness / 2;
  const corners = [
    rotatePoint(wx - halfW, wy - halfH, wz - halfT),
    rotatePoint(wx + halfW, wy - halfH, wz - halfT),
    rotatePoint(wx + halfW, wy + halfH, wz - halfT),
    rotatePoint(wx - halfW, wy + halfH, wz - halfT),
    rotatePoint(wx - halfW, wy - halfH, wz + halfT),
    rotatePoint(wx + halfW, wy - halfH, wz + halfT),
    rotatePoint(wx + halfW, wy + halfH, wz + halfT),
    rotatePoint(wx - halfW, wy + halfH, wz + halfT)
  ];

  // Render only the window frame SIDES (hollow interior so viewport scene shows through)
  // Side faces connecting front to back (skip front/back faces)
  const sidePairs = [[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]]; // Four sides
  for (const [i0,i1,i2,i3] of sidePairs) {
    quad(g, corners[i0], corners[i1], corners[i2], corners[i3], frameColor);
  }

  // Skip inner glass pane - let viewport scene show through directly

  // Decorative edge lines (cyan accent) - rotated
  const edgeHalfW = width / 2 - borderThickness;
  const edgeHalfH = height / 2 - borderThickness;
  const edgeCorners = [
    rotatePoint(wx - edgeHalfW, wy - edgeHalfH, wz + thickness/2),
    rotatePoint(wx + edgeHalfW, wy - edgeHalfH, wz + thickness/2),
    rotatePoint(wx + edgeHalfW, wy + edgeHalfH, wz + thickness/2),
    rotatePoint(wx - edgeHalfW, wy + edgeHalfH, wz + thickness/2)
  ];
  outline(g, edgeCorners, CYAN);
}

function line(g, a, b, color = CYAN) {
  g.positions.push(...a, ...b); g.colors.push(...color, ...color);
}
function triangle(g, a, b, c, color, emissive = 0) {
  const u = b.map((v, i) => v - a[i]), v = c.map((n, i) => n - a[i]);
  const cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
  const length = Math.hypot(...cross);
  for (const point of [a, b, c]) {
    g.solidPositions.push(...point); g.solidColors.push(...color);
    g.normals.push(...cross.map(n => n / length)); g.emissions.push(emissive);
    if (g.texCoords) g.texCoords.push(0, 0);
  }
}
function quad(g, a, b, c, d, color, emissive = 0) {
  triangle(g, a, b, c, color, emissive); triangle(g, a, c, d, color, emissive);
}
function contour(cx, cz, w, d, bevel, y) {
  return [[-w+bevel,-d],[w-bevel,-d],[w,-d+bevel],[w,d-bevel],
    [w-bevel,d],[-w+bevel,d],[-w,d-bevel],[-w,-d+bevel]].map(([x,z])=>[cx+x,y,cz+z]);
}
function slab(g, { cx = 0, cz = -2.2, w, d, bevel = 0.1, bottom, top, color, emissive = 0 }) {
  const low = contour(cx, cz, w, d, bevel, bottom), high = contour(cx, cz, w, d, bevel, top);
  for (let i = 0; i < 8; i++) {
    const j = (i+1)%8;
    triangle(g, [cx,top,cz], high[j], high[i], color, emissive);
    triangle(g, [cx,bottom,cz], low[i], low[j], color, emissive);
    quad(g, low[i], high[i], high[j], low[j], color, emissive);
  }
}
function outline(g, points, color) {
  points.forEach((p,i) => line(g, p, points[(i+1)%points.length], color));
}
function ring(g, center, radius, color, horizontal = false) {
  const points = Array.from({length:64}, (_,i) => {
    const a = i/64*Math.PI*2;
    return horizontal ? [center[0]+Math.cos(a)*radius,center[1],center[2]+Math.sin(a)*radius]
      : [center[0]+Math.cos(a)*radius,center[1]+Math.sin(a)*radius,center[2]];
  });
  outline(g, points, color);
}
function box(g, center, size, color) {
  const [x,y,z] = center, [w,h,d] = size.map(n => n/2);
  const p = [[x-w,y-h,z-d],[x+w,y-h,z-d],[x+w,y+h,z-d],[x-w,y+h,z-d],
    [x-w,y-h,z+d],[x+w,y-h,z+d],[x+w,y+h,z+d],[x-w,y+h,z+d]];
  for (const f of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]])
    quad(g,...f.map(i=>p[i]),color);
  return p;
}

function keyboardDial(g,dial) {
  const [x,y,z]=dial.center,r=dial.radius,halfDepth=dial.halfDepth,segments=32;
  // Tie each grabbable dial to the keyboard tray. The mount is generated inside
  // keyboardRanges, so it follows the exact same 0–90 degree hinge rotation.
  const side=x<0?-1:1;
  const trayEdge=side*(HOLODECK_CONSOLE.halfWidth-0.06);
  const fromX=trayEdge-side*HOLODECK_CONSOLE_TRAY.mountOverlap;
  const toX=x+side*0.02; // overlap the dial's axle
  const armY=y-0.032,armZ=z-0.028;
  box(g,[(fromX+toX)/2,armY,armZ],[Math.abs(toX-fromX),0.064,0.10],CERAMIC);
  line(g,[fromX,y+0.002,armZ-0.05],[toX,y+0.002,armZ-0.05],CYAN);
  box(g,[x,armY,armZ],[0.10,0.068,0.10],METAL);
  const point=(side,angle,radius=r)=>[x+side*halfDepth,y+Math.cos(angle)*radius,z+Math.sin(angle)*radius];
  for(let i=0;i<segments;i++) {
    const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2;
    quad(g,point(-1,a),point(1,a),point(1,b),point(-1,b),i%2?METAL:CERAMIC);
    for(const side of [-1,1]) {
      triangle(g,[x+side*halfDepth,y,z],point(side,a),point(side,b),METAL);
      line(g,point(side,a),point(side,b),CYAN);
      if(i%4===0)line(g,point(side,a,r*0.76),point(side,a),ICE);
    }
  }
  // A bright index follows the hinge angle; a wide rib is visible head-on.
  for(const side of [-1,1])line(g,[x+side*(halfDepth+0.002),y,z],
    [x+side*(halfDepth+0.002),y+r*0.85,z],WARM);
  line(g,[x-halfDepth,y,z+r+0.002],[x+halfDepth,y,z+r+0.002],WARM);
}

function tiltKeyboardArrays(source,target,ranges,angle) {
  for(const [key,range] of Object.entries(ranges))for(let i=range.start;i<range.end;i+=3) {
    const point=Array.from(source[key].slice(i,i+3));
    target[key].set(key==='normals'?consoleDirectionToWorld(point,angle):consolePointToWorld(point,angle),i);
  }
}

// Render the O'Neill Cylinder viewport scene through each massive window
// DALL-E 3 generated O'Neill Cylinder viewport texture (base64 embedded)
// Photorealistic 4K cinematic sci-fi concept art showing interior view from inside space habitat
const VIEWPORT_TEXTURE_BASE64 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD..."; // Truncated for edit - will be replaced with full base64

function renderViewportScene(g, viewport, time = 0) {
  // Render a textured quad showing the viewport scene (behind the glass)
  const [wx, wy, wz] = viewport.position;
  const [thickness, height, width] = viewport.size;
  const rotation = viewport.rotation?.[1] ?? 0; // Yaw rotation around Y axis

  const halfW = width / 2;
  const halfH = height / 2;
  // Position scene slightly in front of the viewport (towards camera)
  const depthOffset = +0.10; // Positive Z offset places it in room, visible through window

  // Create two triangles covering the viewport area (right-handed winding)
  const vertices = [
    [-halfW, -halfH, depthOffset],
    [halfW, halfH, depthOffset],
    [-halfW, halfH, depthOffset],
    [-halfW, -halfH, depthOffset],
    [halfW, -halfH, depthOffset],
    [halfW, halfH, depthOffset]
  ];

  // UV coordinates for texture mapping (0-1 range)
  const uvs = [
    [0, 1], // bottom-left
    [1, 0], // top-right
    [0, 0], // top-left
    [0, 1], // bottom-left
    [1, 1], // bottom-right
    [1, 0]  // top-right
  ];

  // Base color based on viewport type (used for tinting the texture)
  const sceneColor = viewport.viewportType === 'twin-cylinders'
    ? [0.42, 0.58, 0.72] // Blue-tinted twin cylinders
    : [0.36, 0.54, 0.42]; // Green agricultural landscape

  for (let i = 0; i < vertices.length; i++) {
    const pos = vertices[i];
    // Apply viewport rotation to vertex position
    const rotatedPos = rotateY(pos, rotation);
    g.solidPositions.push(wx + rotatedPos[0], wy + rotatedPos[1], wz + rotatedPos[2]);
    g.solidColors.push(...sceneColor);

    // Apply viewport rotation to normal (faces INTO the room, towards viewer)
    // Base normal depends on which wall - needs to face into the room
    let baseNormal;
    if (rotation === Math.PI/2) {
      baseNormal = [-1, 0, 0]; // Left wall: faces +X into room
    } else if (rotation === -Math.PI/2) {
      baseNormal = [1, 0, 0]; // Right wall: faces -X into room
    } else {
      baseNormal = [0, 0, -1]; // Center: faces -Z into room
    }
    const normal = rotateNormal(baseNormal, rotation);
    g.normals.push(normal[0], normal[1], normal[2]);

    g.emissions.push(0.4); // Mark as texture-receptive (>0.3 threshold in shader)

    // Keep UV entries aligned with the solid vertices, including window frames.
    g.texCoords.push(...uvs[i]);
  }
}

// Atlas industrial factory reference: actual guarded catwalk geometry, static
// dark metal-look rails with amber luminous strips and marked factory floor.
// Existing renderer is flat-lit; no reflection/PBR/area-light claim.
function manufacturingRail(g,{bounds:[x,y,z,X,Y,Z]}){
  const dark=[.12,.16,.20],amber=[.96,.48,.09],h=Y-y;
  const bar=(low,high)=>box(g,[(x+X)/2,(low+high)/2,(z+Z)/2],[X-x,high-low,Z-z],dark);
  bar(y,y+.10);bar(y+.48,y+.55);bar(Y-.09,Y);
  const axial=X-x>Z-z,length=axial?X-x:Z-z,n=Math.max(1,Math.ceil(length/1.5));
  for(let i=0;i<=n;i++){
    const c=(axial?x:z)+.025+(length-.05)*i/n;
    box(g,[axial?c:(x+X)/2,y+h/2,axial?(z+Z)/2:c],[axial?.05:X-x,h,axial?Z-z:.05],dark);
  }
  // Thin glow on actual top rail; does not add a collidable protrusion.
  const yy=Y+.002;quad(g,[x,yy,z],[x,yy,Z],[X,yy,Z],[X,yy,z],amber,1);
}
function manufacturingDetail(g,m){
  for(const {bounds:[x,,z,X,Y,Z]} of m.floors){
    const y=Y+.002,shade=[.08,.12,.16];
    for(let a=Math.ceil(x/2)*2;a<X;a+=2)if(a>x+.01)line(g,[a,y,z+.01],[a,y,Z-.01],shade);
    for(let b=Math.ceil(z/2)*2;b<Z;b+=2)if(b>z+.01)line(g,[x+.01,y,b],[X-.01,y,b],shade);
  }
  // Static markings on the actual unobstructed central floor route; the
  // interior descending stair at z=-9..-7.8 remains clear.
  const floor=MANUFACTURING_FLOOR+.003;
  for(const x of [-1.5,1.5])quad(g,[x-.018,floor,-7.4],[x-.018,floor,19],[x+.018,floor,19],[x+.018,floor,-7.4],[.80,.84,.85]);
  // Fixed emissive cyan conduits on the actual ceiling underside, not lights.
  for(const x of [-5,5])for(const [z,Z] of [[-14,-.5],[7,23.5]]){
    const y=-.113;quad(g,[x-.025,y,z],[x+.025,y,z],[x+.025,y,Z],[x-.025,y,Z],[.16,.65,.80],1);
  }
}

export function createHolodeckRoomGeometry({keyboardTilt=0,gateRoomPreview=false,livingDeckVisualPreview=false,livingDeckWorld=false,freightCarDynamic=false,manufacturingSourcePreview=false,manufacturingUnifiedSourcePreview=false}={}) {
  const g = { positions: [], colors: [], solidPositions: [], solidColors: [], normals: [], emissions: [], texCoords: [] };
  const { halfWidth:w, frontZ:f, backZ:b, height:h } = HOLODECK_ROOM;
  const furnitureRanges={},consolePbrRanges=[];
  const startFurniture=id=>{furnitureRanges[id]=Object.fromEntries(['positions','solidPositions'].map(key=>[key,{start:g[key].length}]));};
  const endFurniture=id=>{for(const key of ['positions','solidPositions'])furnitureRanges[id][key].end=g[key].length;};

  // === O'Neill Cylinder Panoramic Viewports ===
  // Left viewport: curved cylinder interior landscape
  const leftViewport = ONEILL_CYLINDER_VIEWPORTS.left;
  viewportWindow(g, leftViewport);


  // Center/front aperture: same live cylinder geometry as the side apertures
  const centerViewport = ONEILL_CYLINDER_VIEWPORTS.center;
  viewportWindow(g, centerViewport);

  // Right viewport: curved cylinder interior landscape
  const rightViewport = ONEILL_CYLINDER_VIEWPORTS.right;
  viewportWindow(g, rightViewport);


  // Floor and ceiling (partial coverage)
  quad(g,[-w,0,f],[-w,0,b],[w,0,b],[w,0,f],[0.13,0.19,0.23]);
  quad(g,[-w,h,f],[w,h,f],[w,h,b],[-w,h,b],[0.19,0.26,0.31]);

  // Solid depth-writing rear wall. The grid is decorative and cannot occlude
  // the Gate Room. Only the shared corridor aperture may open this wall.
  const rearColor=[0.16,0.23,0.29];
  const rearWall=(left,right)=>quad(g,[left,0,b],[left,h,b],[right,h,b],[right,0,b],rearColor);
  if(gateRoomPreview===true){
    const {x:centre,halfWidth}=CORRIDOR_ENTRANCE;
    rearWall(-w,centre-halfWidth);
    rearWall(centre+halfWidth,w);
    const top=Math.min(CORRIDOR_PASSAGE.height,h);
    if(top<h)quad(g,[centre-halfWidth,top,b],[centre-halfWidth,h,b],
      [centre+halfWidth,h,b],[centre+halfWidth,top,b],rearColor);
  }else rearWall(-w,w);

  // Preserve the wall and collision boundary around the real forward aperture.
  const {position:[frontViewX,frontViewY,frontViewZ],size:[,frontViewH,frontViewW]}=centerViewport;
  const frontWindowX0=frontViewX-frontViewW/2,frontWindowX1=frontViewX+frontViewW/2,frontWindowY0=frontViewY-frontViewH/2,frontWindowY1=frontViewY+frontViewH/2;
  const frontWall=(left,right,bottom,top)=>quad(g,[left,bottom,f],[right,bottom,f],
    [right,top,f],[left,top,f],[.16,.23,.29]);
  frontWall(-w,frontWindowX0,0,h);frontWall(frontWindowX1,w,0,h);
  frontWall(frontWindowX0,frontWindowX1,0,frontWindowY0);frontWall(frontWindowX0,frontWindowX1,frontWindowY1,h);
  for (const y of [0.008,h-0.008]) {
    for (let x=-w;x<=w;x+=0.5) line(g,[x,y,f],[x,y,b], x%1===0?GRID:GRID_SOFT);
    for (let z=f;z<=b;z+=0.5) line(g,[-w,y,z],[w,y,z], z%1===0?GRID:GRID_SOFT);
  }
  for (let x=-w;x<=w;x+=0.5) {
    const color=x%1===0?GRID:GRID_SOFT;
    line(g,[x,0,b-.008],[x,h,b-.008],color);
    if(x<=frontWindowX0||x>=frontWindowX1)line(g,[x,0,f+.008],[x,h,f+.008],color);
    else{line(g,[x,0,f+.008],[x,frontWindowY0,f+.008],color);line(g,[x,frontWindowY1,f+.008],[x,h,f+.008],color);}
  }
  for(let y=0;y<h;y+=.5){
    const color=y%1===0?GRID:GRID_SOFT;
    line(g,[-w,y,b-.008],[w,y,b-.008],color);
    if(y<=frontWindowY0||y>=frontWindowY1)line(g,[-w,y,f+.008],[w,y,f+.008],color);
    else{line(g,[-w,y,f+.008],[frontWindowX0,y,f+.008],color);line(g,[frontWindowX1,y,f+.008],[w,y,f+.008],color);}
  }
  for(const {position:[x,y,z],size:[,windowHeight,windowWidth]} of [leftViewport,rightViewport]){
    const loY=y-windowHeight/2,hiY=y+windowHeight/2;
    const loZ=z-windowWidth/2,hiZ=z+windowWidth/2;
    const gridX=x-Math.sign(x)*.008;
    const wallPart=(bottom,top,from,to)=>quad(g,[x,bottom,from],[x,bottom,to],[x,top,to],[x,top,from],[.16,.23,.29]);
    wallPart(0,h,f,loZ);wallPart(0,h,hiZ,b);
    wallPart(0,loY,loZ,hiZ);wallPart(hiY,h,loZ,hiZ);
    for(let lineZ=f;lineZ<=b;lineZ+=.5){
      const color=lineZ%1===0?GRID:GRID_SOFT;
      if(lineZ<=loZ||lineZ>=hiZ)line(g,[gridX,0,lineZ],[gridX,h,lineZ],color);
      else{line(g,[gridX,0,lineZ],[gridX,loY,lineZ],color);line(g,[gridX,hiY,lineZ],[gridX,h,lineZ],color);}
    }
    for(let lineY=0;lineY<h;lineY+=.5){
      const color=lineY%1===0?GRID:GRID_SOFT;
      if(lineY<=loY||lineY>=hiY)line(g,[gridX,lineY,f],[gridX,lineY,b],color);
      else{line(g,[gridX,lineY,f],[gridX,lineY,loZ],color);line(g,[gridX,lineY,hiZ],[gridX,lineY,b],color);}
    }
  }
  // Continuous architectural cove lights, plus broad ceiling luminaires.
  for (const y of [0.07,h-0.14]) {
    for (const x of [-w+0.015,w-0.015])
      quad(g,[x,y,f],[x,y+0.035,f],[x,y+0.035,b],[x,y,b],y<1?CYAN:ICE,1);
    for (const z of [f+0.015,b-0.015])
      quad(g,[-w,y,z],[w,y,z],[w,y+0.035,z],[-w,y+0.035,z],y<1?CYAN:ICE,1);
  }
  for (const x of [-2.6,2.6]) {
    quad(g,[x-0.22,h-0.025,-4.8],[x+0.22,h-0.025,-4.8],
      [x+0.22,h-0.025,1.8],[x-0.22,h-0.025,1.8],ICE,1);
  }
  // Thirty-second-century workstation: suspended ceramic deck, dark inset
  // work surface, detached luminous edge, and a split sculpted pedestal.
  startFurniture('table');
  const t = HOLODECK_TABLE, cz=t.center[2];
  slab(g,{w:t.halfWidth,d:t.halfDepth,bevel:t.bevel,bottom:t.bottom,top:0.785,color:CERAMIC});
  slab(g,{w:t.halfWidth,d:t.halfDepth,bevel:t.bevel,bottom:0.803,top:t.top,color:CERAMIC});
  const surface=HOLODECK_TABLE_SURFACE,base=HOLODECK_TABLE_BASE;
  slab(g,{w:surface.halfWidth,d:surface.halfDepth,bevel:surface.bevel,bottom:surface.bottom,top:surface.top,color:DARK});
  slab(g,{w:t.halfWidth,d:t.halfDepth,bevel:t.bevel,bottom:0.785,top:0.803,color:CYAN,emissive:1});
  slab(g,{w:base.halfWidth,d:base.halfDepth,bevel:base.bevel,bottom:base.bottom,top:0.11,color:METAL});
  slab(g,{w:0.57,d:0.36,bevel:0.17,bottom:0.11,top:0.13,color:CYAN,emissive:1});
  for (const side of [-1,1]) {
    const low = contour(side*0.24,cz,0.12,0.24,0.06,0.13);
    const high = contour(side*0.62,cz,0.13,0.32,0.07,0.68);
    for (let i=0;i<8;i++) quad(g,low[i],high[i],high[(i+1)%8],low[(i+1)%8],CERAMIC);
    outline(g,high,CYAN);
    line(g,[side*0.24,0.16,cz+0.245],[side*0.62,0.66,cz+0.325],CYAN);
  }
  slab(g,{w:0.20,d:0.20,bevel:0.08,bottom:0.18,top:0.58,color:METAL});
  for (const y of [0.24,0.34,0.44,0.54]) ring(g,[0,y,cz],0.22,CYAN,true);
  outline(g,contour(0,cz,1.18,0.65,0.20,0.891),CYAN);
  ring(g,[0,0.894,cz],0.43,CYAN,true);
  ring(g,[0,0.895,cz],0.47,GRID,true);
  // Inlaid light segments and quiet interface markings, with no flashing.
  for (const side of [-1,1]) {
    for (let i=0;i<5;i++) line(g,[side*(0.63+i*0.09),0.895,cz+0.35],
      [side*(0.63+i*0.09),0.895,cz+0.48],i===0?WARM:CYAN);
    line(g,[side*0.63,0.895,cz-0.38],[side*1.03,0.895,cz-0.38],CYAN);
  }
  ring(g,[0,0.016,cz],1.62,[0.12,0.30,0.36],true);
  endFurniture('table');
  // Wall-wide suspended holographic field; separated light rails give it depth.
  const display=HOLODECK_DISPLAY,c=HOLODECK_CONSOLE;
  startFurniture('display');
  for(const depth of [0.02,-0.08]) {
    const z=display.z+depth;
    outline(g,[[-3.86,0.60,z],[3.86,0.60,z],[3.86,3.08,z],[-3.86,3.08,z]],depth>0?CYAN:GRID);
    for(const side of [-1,1]) {
      line(g,[side*3.86,0.60,z],[side*4.02,0.76,z-0.1],CYAN);
      line(g,[side*3.86,3.08,z],[side*4.02,2.92,z-0.1],CYAN);
      line(g,[side*4.02,0.76,z-0.1],[side*4.02,2.92,z-0.1],GRID);
    }
  }
  for(const x of [-3.6,-2.4,2.4,3.6]) {
    quad(g,[x-0.04,0.40,display.z-.24],[x+0.04,0.40,display.z-.24],[x+0.04,0.58,display.z],[x-0.04,0.58,display.z],CYAN,1);
  }
  endFurniture('display');
  startFurniture('keyboard');
  slab(g,{cz:c.center[2],w:c.halfWidth,d:c.halfDepth,bevel:c.bevel,bottom:c.bottom,top:c.top,color:CERAMIC});
  slab(g,{cz:c.center[2],w:c.halfWidth+0.012,d:c.halfDepth+0.012,bevel:c.bevel,bottom:0.88,top:0.90,color:CYAN,emissive:1});
  const keyboardRanges=Object.fromEntries(['positions','solidPositions','normals'].map(key=>[key,{start:g[key].length}]));
  // The thin keyboard tray tilts above the fixed desk/cube support surface.
  slab(g,{cz:c.center[2],w:c.halfWidth-0.06,d:c.halfDepth-0.02,bevel:c.bevel,
    bottom:c.top-0.02,top:c.top+0.001,color:DARK});
  HOLODECK_KEYBOARD_DIALS.forEach(dial=>keyboardDial(g,dial));
  for(const [key,range] of Object.entries(keyboardRanges))range.end=g[key].length;
  for(const support of HOLODECK_CONSOLE_SUPPORTS){
    const start=g.solidPositions.length/3;
    box(g,support.center,support.size,support.material==='metal'?METAL:CERAMIC);
    const material=CONSOLE_PBR_MATERIALS[support.material];
    if(material)consolePbrRanges.push(Object.freeze({start,end:g.solidPositions.length/3,material:support.material,id:material.id}));
  }
  for(const side of [-1,1]) {
    line(g,[side*1.3,0.08,-4.734],[side*1.3,0.82,-4.734],CYAN);
  }
  endFurniture('keyboard');
  // Source-only preview geometry: not admitted by createHolodeckRoomRenderer
  // or launcher. Never combine it with the existing active freight geometry.
  if((manufacturingSourcePreview||manufacturingUnifiedSourcePreview)&&(livingDeckVisualPreview||livingDeckWorld||!gateRoomPreview||manufacturingSourcePreview&&manufacturingUnifiedSourcePreview))throw new Error('Manufacturing source preview is isolated');
  const unified=manufacturingUnifiedSourcePreview===true?createManufacturingUnifiedGeometry():null;
  const manufacturing=unified?.m??(manufacturingSourcePreview===true?createManufacturingDeckGeometry():null);
  const livingDeck=unified?.m.old??(gateRoomPreview===true&&(livingDeckVisualPreview===true||livingDeckWorld===true)?createExpandedLivingDomePreview():null);
  const landing=livingDeck?.landings[0].bounds;
  if (gateRoomPreview===true) addCorridorEntrance(g, HOLODECK_ROOM, landing?{
    z0:landing[2],z1:landing[5],landingX:landing[0],top:2.25
  }:null,manufacturing?{z0:manufacturing.aperture.z0,z1:manufacturing.aperture.z1,landingX:-manufacturing.old.landings[0].bounds[0],top:manufacturing.aperture.top}:null);
  const freightCar={solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[],positions:[],colors:[]};
  if(manufacturing){
    for(const part of [...manufacturing.floors,...manufacturing.catwalk,...manufacturing.ceiling,...manufacturing.lowerWalls,...manufacturing.upper,...manufacturing.upperWalls,...manufacturing.stairs,...manufacturing.landings,...manufacturing.guards,...manufacturing.entryRails,...manufacturing.underStairBarriers,...manufacturing.shaftEnclosure,...manufacturing.shaftParts]){
      const [x,y,z,X,Y,Z]=part.bounds;
      const color=part.kind==='manufacturing-floor'?[.16,.19,.22]:part.kind==='catwalk-floor'?[.20,.24,.28]:part.kind.includes('guard')||part.kind.includes('rail')?[.18,.22,.26]:part.kind.endsWith('wall')?[.15,.20,.24]:[.23,.29,.34];
      const target=unified&&freightCarDynamic===true&&part.kind==='static-car-platform'?freightCar:g;
      box(target,[(x+X)/2,(y+Y)/2,(z+Z)/2],[X-x,Y-y,Z-z],color);
    }
    for(const rail of manufacturing.catwalkGuards)manufacturingRail(g,rail);
    manufacturingDetail(g,manufacturing);
    appendVirtualPrinterScenery(g,{placements:MANUFACTURING_PRINTERS,floorY:MANUFACTURING_FLOOR});
  }
  const domeGlass={solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[]};
  if(livingDeck){
    let parts;
    if(unified){
      // Replacement source shell: only the new closed parked car (already
      // emitted above); restore both old lift cuts and old gate slabs here.
      parts=[...unified.upperTiles.filter(part=>!manufacturing.upper.includes(part)),...livingDeck.stairs,...livingDeck.landings,...unified.upperGuards,...unified.u.domeWalls,unified.restoredGateFloor,unified.restoredGateCeiling];
    }else{
      const freight=buildFreightGeometry(livingDeck,TRANSFORMED_GATE_ROOM);
      const parked=freight.levelState({level:0,carY:0,speed:0,present:true,portalOpen:false,thresholdCovered:false});
      parts=[...freight.meshParts(parked),...livingDeck.walls];
    }
    for(const part of parts){
      const [x,y,z,X,Y,Z]=part.bounds;
      const target=freightCarDynamic===true&&livingDeckWorld===true&&part.kind==='static-car-platform'?freightCar:g;
      const color=part.kind==='restored-gate-floor'?[.17,.24,.29]:part.kind==='restored-gate-ceiling'?[.13,.20,.25]:part.kind==='upper-floor'?[.23,.29,.34]:part.kind.includes('guard')||part.kind.includes('rail')
        ?[.44,.30,.13]:part.kind.endsWith('wall')?[.21,.27,.29]:[.35,.36,.37];
      box(target,[(x+X)/2,(y+Y)/2,(z+Z)/2],[X-x,Y-y,Z-z],color);
    }
    for(let index=0;index<livingDeck.roof.length;index++){
      const [a,b,c]=livingDeck.roof[index];
      triangle(index<livingDeck.glassPanelCount?domeGlass:g,a,b,c,[.14,.23,.29]);
    }
    for(const [a,b] of livingDeck.frame)line(g,a,b,[.44,.61,.68]);
  }
  const arrays=Object.fromEntries(Object.entries(g).map(([key,value])=>[key,new Float32Array(value)]));
  if(keyboardTilt!==0)tiltKeyboardArrays(arrays,arrays,keyboardRanges,keyboardTilt);
  const materialClasses=new Uint8Array(g.solidPositions.length/3);
  for(const range of consolePbrRanges)materialClasses.fill(range.id,range.start,range.end);
  return Object.freeze({
    ...arrays,keyboardRanges,furnitureRanges,materialClasses,consolePbrRanges:Object.freeze(consolePbrRanges),
    ...(freightCar.solidPositions.length?{freightCar:Object.fromEntries(Object.entries(freightCar).map(([k,v])=>[k,new Float32Array(v)]))}:{}),
    ...(livingDeck?{domeGlass:Object.fromEntries(Object.entries(domeGlass).map(([k,v])=>[k,new Float32Array(v)]))}:{}),
    vertexCount:g.positions.length/3, solidVertexCount:g.solidPositions.length/3,
    primitive:'LINES', room:HOLODECK_ROOM, table:t, ideaCube:HOLODECK_CUBE, obstacles:gateRoomPreview===true?mergeCorridorObstacles(HOLODECK_OBSTACLES):HOLODECK_OBSTACLES,
  });
}

export function createFrameRateCubeMeter() {
  let last=null, intervalMs=0, count=0, fps=null;
  function reset(){last=null;intervalMs=0;count=0;fps=null;}
  return {
    reset,
    read(time){return Number.isFinite(time)&&Number.isFinite(last)&&time>=last&&time-last<=250?fps:null;},
    observe(time,rendered){
      if(!rendered||!Number.isFinite(time)){reset();return;}
      if(last===null||time<=last||time-last>250){reset();last=time;return;}
      intervalMs+=time-last;count++;last=time;
      if(intervalMs>=250&&count>=3){const measured=Math.round(1000*count/intervalMs);fps=measured>0&&measured<=999?measured:null;intervalMs=0;count=0;}
    }
  };
}

// Centre visible stroke bounds, not character cells. Idea Cube markings
// share the object's local origin before applying its world transform.
function centerCubeStrokes(strokes,axis) {
  let min=Infinity,max=-Infinity;
  for(const stroke of strokes)for(const p of stroke){min=Math.min(min,p[axis]);max=Math.max(max,p[axis]);}
  const center=(min+max)/2;
  for(const stroke of strokes)for(const p of stroke)p[axis]-=center;
}

export function frameRateCubeSegments(fps,size) {
  const text=Number.isInteger(fps)&&fps>0&&fps<=999?String(fps):'---';
  const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
  const segments={a:[[-1,2],[1,2]],b:[[1,2],[1,0]],c:[[1,0],[1,-2]],d:[[-1,-2],[1,-2]],e:[[-1,0],[-1,-2]],f:[[-1,2],[-1,0]],g:[[-1,0],[1,0]]};
  const result=[],scale=size*.105,z=0;
  for(let i=0;i<text.length;i++){
    const chars=text[i]==='-'?'g':digits[Number(text[i])];
    for(const name of chars)result.push(segments[name].map(([x,y])=>[(x+(i-1)*3)*scale,y*scale-size*.10,z]));
  }
  centerCubeStrokes(result,0);
  // Fixed literal FPS glyph; lines are geometry, never a DOM overlay.
  const glyphs=[[[0,0],[0,2],[1,2]],[[0,1],[.8,1]],[[1.5,0],[1.5,2],[2.5,2],[2.5,1],[1.5,1]],[[4,2],[3,2],[3,1],[4,1],[4,0],[3,0]]];
  const gs=size*.098;
  for(const points of glyphs)for(let i=1;i<points.length;i++)result.push([points[i-1],points[i]].map(([x,y])=>[(x-2)*gs,y*gs+size*.15,z]));
  centerCubeStrokes(result,0);
  centerCubeStrokes(result,1);
  return result;
}

// Low-poly rounded bare-hand visual proxy in controller-grip metres.
// The grip button selects two authored poses; it does not infer finger joints.
const HAND_SKIN=[.73,.49,.33];
function handPart(g,a,b,rx,ry,color=HAND_SKIN) {
  const delta=b.map((v,i)=>v-a[i]),length=Math.hypot(...delta),axis=delta.map(v=>v/length);
  const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const right=normalize3(cross(Math.abs(axis[1])<.9?[0,1,0]:[1,0,0],axis)),up=cross(axis,right),center=a.map((v,i)=>(v+b[i])/2);
  const n=8,rings=[-.866,0,.866].map(z=>Array.from({length:n},(_,i)=>{
    const t=i*2*Math.PI/n,k=Math.sqrt(1-z*z);
    return center.map((v,j)=>v+axis[j]*z*length/2+right[j]*Math.cos(t)*k*rx+up[j]*Math.sin(t)*k*ry);
  }));
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    triangle(g,a,rings[0][j],rings[0][i],color);
    for(let k=0;k<rings.length-1;k++)quad(g,rings[k][i],rings[k][j],rings[k+1][j],rings[k+1][i],color);
    triangle(g,rings.at(-1)[i],rings.at(-1)[j],b,color);
  }
}
export function createControllerVisualHandGeometry(side,grip=false) {
  if(!['left','right'].includes(side))throw Error('Visual hand must have tracked handedness');
  const g={solidPositions:[],solidColors:[],normals:[],emissions:[]};
  handPart(g,[0,-.041,.085],[0,-.041,-.027],.039,.018);
  handPart(g,[0,-.041,.112],[0,-.041,.057],.026,.016,[.69,.45,.30]);
  for(const [i,x] of [-.027,-.009,.009,.027].entries()){
    const length=[.060,.077,.083,.066][i],start=[x,-.041,-.012];
    const middle=grip?[x,-.037,-.045]:[x,-.041,-.012-length*.58];
    const tip=grip?[x,-.018,-.032]:[x,-.042,-.012-length];
    handPart(g,start,[middle[0],middle[1],middle[2]-.004],.0085,.009);
    handPart(g,[middle[0],middle[1],middle[2]+.004],tip,.0075,.008,[.75,.51,.35]);
  }
  const thumb=1;
  handPart(g,[thumb*.026,-.042,.014],[thumb*.052,-.036,-.015],.012,.010);
  handPart(g,[thumb*.050,-.036,-.011],grip?[thumb*.035,-.016,-.028]:[thumb*.064,-.040,-.041],.010,.009,[.75,.51,.35]);
  // Reflect the complete left anatomy, not just thumb/finger roots. Reflection
  // reverses orientation, so reverse each triangle AND reflect its normals;
  // vertex colors/emissions follow the same corrected winding.
  if(side==='right'){
    for(const key of ['solidPositions','normals'])for(let i=0;i<g[key].length;i+=3)g[key][i]*=-1;
    for(const [key,stride] of [['solidPositions',3],['normals',3],['solidColors',3],['emissions',1]])
      for(let i=0;i<g[key].length;i+=3*stride)for(let j=0;j<stride;j++){
        const a=i+stride+j,b=i+2*stride+j,tmp=g[key][a];g[key][a]=g[key][b];g[key][b]=tmp;
      }
  }
  return Object.fromEntries(Object.entries(g).map(([k,v])=>[k,new Float32Array(v)]));
}

export function createHolodeckCubeGeometry(state={}) {
  const g={positions:[],colors:[],solidPositions:[],solidColors:[],normals:[],emissions:[]};
  const position=state.position??HOLODECK_CUBE.center,orientation=state.orientation??[0,0,0,1];
  const size=state.size??HOLODECK_CUBE.size;
  const corners=box(g,[0,0,0],[size,size,size],[0.66,0.88,0.96]);
  for(let i=0;i<g.solidPositions.length;i+=3) {
    const moved=add3(position,rotate3([g.solidPositions[i],g.solidPositions[i+1],g.solidPositions[i+2]],orientation));
    const normal=rotate3([g.normals[i],g.normals[i+1],g.normals[i+2]],orientation);
    for(let component=0;component<3;component++){
      g.solidPositions[i+component]=moved[component];
      g.normals[i+component]=normal[component];
    }
  }
  const world=corners.map(p=>add3(position,rotate3(p,orientation)));
  for(const [a,b] of [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]])
    line(g,world[a],world[b],state.targeted||state.heldBy?ICE:[0.29,0.53,0.61]);
  if(state.id==='large')for(const [a,b] of frameRateCubeSegments(state.frameRateSample,size))
    line(g,add3(position,rotate3(a,orientation)),add3(position,rotate3(b,orientation)),ICE);
  for(const pointer of state.pointers??[]) {
    const distance=pointer.targeted?pointer.distance:Math.min(pointer.distance,1.5);
    const end=add3(pointer.origin,scale3(pointer.direction,distance));
    if(pointer.kind==='quest') line(g,pointer.origin,end,pointer.targeted?WARM:[0.12,0.28,0.32]);
    if(pointer.kind==='xbox'||pointer.targeted) {
      const right=normalize3(Math.abs(pointer.direction[1])<0.99?[-pointer.direction[2],0,pointer.direction[0]]:[1,0,0]);
      const up=normalize3([right[1]*pointer.direction[2]-right[2]*pointer.direction[1],
        right[2]*pointer.direction[0]-right[0]*pointer.direction[2],right[0]*pointer.direction[1]-right[1]*pointer.direction[0]]);
      for(const axis of [right,up]) line(g,add3(end,scale3(axis,-0.006*distance)),add3(end,scale3(axis,0.006*distance)),pointer.targeted?WARM:ICE);
    }
  }
  return {...Object.fromEntries(Object.entries(g).map(([key,value])=>[key,new Float32Array(value)])),
    vertexCount:g.positions.length/3,solidVertexCount:g.solidPositions.length/3};
}

function compileShader(gl,type,source) {
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source); gl.compileShader(shader);
  if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
    const message=gl.getShaderInfoLog(shader)||'shader compile failed'; gl.deleteShader(shader); throw new Error(message);
  }
  return shader;
}
function createProgram(gl) {
  const vertex=compileShader(gl,gl.VERTEX_SHADER,`
    attribute vec3 aPosition;
    attribute vec3 aColor;
    attribute vec3 aNormal;
    attribute float aEmission;
    attribute float aMaterialClass;
    attribute vec2 aTexCoord; // UV coordinates for texture mapping
    uniform mat4 uProjection;
    uniform mat4 uView;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying float vEmission;
    varying float vMaterialClass;
    varying vec2 vTexCoord; // Pass UVs to fragment shader
    void main() {
      vColor=aColor; vNormal=aNormal; vWorld=aPosition; vEmission=aEmission; vMaterialClass=aMaterialClass;
      vTexCoord = aTexCoord; // Forward texture coordinates
      gl_Position=uProjection*uView*vec4(aPosition,1.0);
    }
  `);
  let fragment;
  try { fragment=compileShader(gl,gl.FRAGMENT_SHADER,`
    precision mediump float;
    uniform float uGlass;
    uniform vec3 uEyePosition;
    uniform sampler2D uViewportTexture; // DALL-E generated texture
    uniform bool uUseTexture;
    uniform bool uGateLighting;
    uniform vec4 uSideAperture;
    uniform vec2 uSideHalfSize;
    uniform vec3 uGateLights[2];
    varying vec3 vColor;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying float vEmission;
    varying float vMaterialClass;
    varying vec2 vTexCoord;

    // Lighting function
    vec3 light(vec3 position,vec3 tint,vec3 normal) {
      vec3 delta=position-vWorld;
      float distanceSquared=dot(delta,delta);
      return tint*max(dot(normal,normalize(delta)),0.0)/(1.0+0.10*distanceSquared);
    }

    // Same direct GGX / Smith / Schlick terms as the validated isolated
    // material swatch; geometric normals only. No image-based reflection.
    vec3 consolePbrLight(vec3 base,float roughness,float metalness,vec3 N,vec3 V,vec3 lamp,vec3 tint){
      vec3 d=lamp-vWorld;
      float dist2=dot(d,d);
      if(dist2<.00006104)return vec3(0.0);
      vec3 L=d*inversesqrt(dist2);
      float nl=max(0.0,dot(N,L)),nv=max(0.0,dot(N,V));
      if(nl<=0.0||nv<=0.0)return vec3(0.0);
      vec3 hv=L+V;float hh=dot(hv,hv);
      if(hh<.00006104)return vec3(0.0);
      vec3 H=hv*inversesqrt(hh);
      float nh=clamp(dot(N,H),0.0,1.0),vh=clamp(dot(V,H),0.0,1.0);
      float a=roughness*roughness,a2=a*a,z=nh*nh*(a2-1.0)+1.0;
      float D=a2/max(.00006104,3.14159265*z*z);
      float G=4.0*nl*nv/((nl+sqrt(a2+(1.0-a2)*nl*nl))*(nv+sqrt(a2+(1.0-a2)*nv*nv)));
      vec3 F0=mix(vec3(.04),base,metalness),F=F0+(1.0-F0)*pow(1.0-vh,5.0);
      vec3 diffuse=(1.0-F)*(1.0-metalness)*base/3.14159265;
      vec3 specular=F*(D*G/max(.00006104,4.0*nl*nv));
      return (diffuse+specular)*tint*nl/(1.0+.10*dist2);
    }
    void main() {
      // Clip from the actual per-eye camera to the exact fixed window opening.
      if (abs(uSideAperture.w)>0.5) {
        bool axial=abs(uSideAperture.w)>1.5;
        float direction=axial?vWorld.z-uEyePosition.z:vWorld.x-uEyePosition.x;
        if(direction*uSideAperture.w<=0.0)discard;
        float planeDelta=axial?uSideAperture.z-uEyePosition.z:uSideAperture.x-uEyePosition.x;
        float toward=planeDelta/direction;
        if(toward<=0.0||toward>=1.0)discard;
        vec3 apertureHit=mix(uEyePosition,vWorld,toward);
        float lateral=axial?apertureHit.x-uSideAperture.x:apertureHit.z-uSideAperture.z;
        if(abs(apertureHit.y-uSideAperture.y)>uSideHalfSize.x ||
           abs(lateral)>uSideHalfSize.y)discard;
      }
      // Only viewport surfaces carry emission 0.4. Lights use 1.0 and keep
      // their original emissive colors instead of sampling the viewport image.
      if (uUseTexture && vEmission > 0.3 && vEmission < 0.5) {
        vec4 texel = texture2D(uViewportTexture, vTexCoord); // WebGL 1.0 compatible
        gl_FragColor = vec4(texel.rgb * vColor, 1.0);
        return;
      }
      // Fallback to original shader logic for non-textured surfaces
      if (vEmission>0.99) { gl_FragColor=vec4(vColor,1.0); return; }
      vec3 normal=normalize(vNormal);
      if (!gl_FrontFacing) normal=-normal;
      if (uGlass>0.5) {
        vec3 viewDirection=normalize(uEyePosition-vWorld);
        float fresnel=pow(1.0-abs(dot(normal,viewDirection)),4.0);
        if(uGlass>1.5){
          // Static canopy pilot: thin tinted glass, no refraction, sky map or PBR transport.
          vec3 tint=mix(vec3(0.20,0.49,0.56),vec3(0.62,0.87,0.94),fresnel);
          gl_FragColor=vec4(tint,0.13+0.28*fresnel);
          return;
        }
        vec3 reflection=reflect(-viewDirection,normal);
        vec3 color=vec3(0.32,0.58,0.67)+fresnel*vec3(0.36,0.37,0.33);
        float highlight=0.0;
        if(reflection.y>0.01) {
          vec3 ceiling=vWorld+reflection*((3.2-vWorld.y)/reflection.y);
          highlight=(1.0-smoothstep(0.16,0.25,abs(abs(ceiling.x)-2.6)))
            *step(-4.8,ceiling.z)*step(ceiling.z,1.8);
        }
        color=mix(color,vec3(0.92,0.98,1.0),highlight*0.85);
        gl_FragColor=vec4(color,0.10+0.42*fresnel+0.34*highlight);
        return;
      }
      if(vMaterialClass>.5){
        float roughness=vMaterialClass<1.5?${CONSOLE_PBR_MATERIALS.metal.roughness.toFixed(2)}:${CONSOLE_PBR_MATERIALS.ceramic.roughness.toFixed(2)};
        float metalness=vMaterialClass<1.5?${CONSOLE_PBR_MATERIALS.metal.metalness.toFixed(2)}:${CONSOLE_PBR_MATERIALS.ceramic.metalness.toFixed(2)};
        vec3 eyeDelta=uEyePosition-vWorld;float eyeLength=dot(eyeDelta,eyeDelta);
        vec3 V=eyeLength>.00006104?eyeDelta*inversesqrt(eyeLength):normal;
        vec3 base=clamp(vColor,0.0,1.0);
        // Diffuse-only ambient floor, not a fabricated reflected environment.
        vec3 direct=base*(1.0-metalness)*.05;
        direct+=consolePbrLight(base,roughness,metalness,normal,V,vec3(-2.6,3.05,-2.0),vec3(.72,.88,1.0));
        direct+=consolePbrLight(base,roughness,metalness,normal,V,vec3(2.6,3.05,-1.0),vec3(1.0,.88,.70));
        direct+=consolePbrLight(base,roughness,metalness,normal,V,vec3(0.0,1.8,-2.2),vec3(.12,.43,.52));
        gl_FragColor=vec4(pow(clamp(direct,0.0,1.0),vec3(1.0/2.2)),1.0);
        return;
      }
      vec3 illumination=vec3(0.36,0.40,0.44);
      illumination+=light(vec3(-2.6,3.05,-2.0),vec3(0.72,0.88,1.0),normal);
      illumination+=light(vec3(2.6,3.05,-1.0),vec3(1.0,0.88,0.70),normal);
      illumination+=light(vec3(0.0,1.8,-2.2),vec3(0.12,0.43,0.52),normal);
      if (uGateLighting) {
        illumination+=vec3(0.17,0.23,0.30);
        illumination+=light(uGateLights[0],vec3(.62,.85,1.05),normal);
        illumination+=light(uGateLights[1],vec3(.36,.59,.80),normal);
      }
      if (vWorld.y<0.02) {
        float contact=1.0-smoothstep(0.28,1.5,length((vWorld.xz-vec2(0.0,-2.2))*vec2(0.8,1.2)));
        illumination*=1.0-0.32*contact;
      }
      vec3 color=vColor*illumination;
      gl_FragColor=vec4(pow(clamp(color,0.0,1.0),vec3(0.88)),1.0);
    }
  `); } catch (error) { gl.deleteShader(vertex); throw error; }
  const program=gl.createProgram();
  gl.attachShader(program,vertex); gl.attachShader(program,fragment); gl.linkProgram(program);
  gl.deleteShader(vertex); gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    const message=gl.getProgramInfoLog(program)||'program link failed'; gl.deleteProgram(program); throw new Error(message);
  }
  return program;
}

function previewMatrices(width,height,eye,target) {
  const normalize=a=>{const l=Math.hypot(...a);return a.map(v=>v/l);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const z=normalize(eye.map((v,i)=>v-target[i])),x=normalize(cross([0,1,0],z)),y=cross(z,x);
  const dot=a=>a.reduce((sum,v,i)=>sum+v*eye[i],0);
  const view=new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x),-dot(y),-dot(z),1]);
  const near=0.05,far=50,f=1/Math.tan(Math.PI/6);
  const projection=new Float32Array([f/(width/height),0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
  return {view,projection};
}

export function createHolodeckRoomRenderer({gl,screen,comfort=screen?.comfort,furniture=null,textureImage=null,gateRoomPreview=false,livingDeckVisualPreview=false,livingDeckWorld=false,manufacturingUnifiedSourcePreview=false,allowUnifiedXr=false,gateExterior=null}={}) {
  if (!gl) throw new Error('WebGL context required');
  const previewOnly=gateRoomPreview===true&&livingDeckVisualPreview===true;
  const worldMode=gateRoomPreview===true&&livingDeckWorld===true&&!previewOnly;
  const unifiedMode=manufacturingUnifiedSourcePreview===true;
  if(unifiedMode&&(!gateRoomPreview||previewOnly||worldMode))throw new Error('Manufacturing source preview is isolated');
  const geometry=createHolodeckRoomGeometry({gateRoomPreview,livingDeckVisualPreview:previewOnly,livingDeckWorld:worldMode,freightCarDynamic:worldMode||unifiedMode,manufacturingUnifiedSourcePreview:unifiedMode}),program=createProgram(gl),buffers=[];
  const display=screen?createHolodeckDisplayRenderer({gl,screen,comfort,furniture}):null;
  const attributes=Object.fromEntries(['Position','Color','Normal','Emission','MaterialClass'].map(name=>[name,gl.getAttribLocation(program,`a${name}`)]));
  const texCoordLocation = gl.getAttribLocation(program, 'aTexCoord'); // UV coordinate attribute
  const projectionLocation=gl.getUniformLocation(program,'uProjection'),viewLocation=gl.getUniformLocation(program,'uView');
  const glassLocation=gl.getUniformLocation(program,'uGlass'),eyeLocation=gl.getUniformLocation(program,'uEyePosition');
  const useTextureLocation = gl.getUniformLocation(program, 'uUseTexture');
  const gateLightingLocation = gl.getUniformLocation(program,'uGateLighting');
  const sideApertureLocation=gl.getUniformLocation(program,'uSideAperture');
  const sideHalfSizeLocation=gl.getUniformLocation(program,'uSideHalfSize');
  const gateLightsLocation = gl.getUniformLocation(program,'uGateLights[0]');
  const gateLights = new Float32Array([...gateRoomPointToWorld(-2.0,3.1,-1.4),
    ...gateRoomPointToWorld(2.0,3.05,-4.7)]);
  const viewportTextureLocation = gl.getUniformLocation(program, 'uViewportTexture');

  // Create WebGL texture from DALL-E generated viewport image
  let viewportTexture = null;
  if (textureImage) {
    viewportTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, viewportTexture);
    // The embedded image is non-power-of-two; WebGL 1 requires clamped axes.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureImage);
    console.log('✅ DALL-E viewport texture loaded:', textureImage.width, 'x', textureImage.height);
  } else {
    console.warn('⚠️ No textureImage provided - viewports will use fallback colors');
  }

  function buffer(data) {
    const handle=gl.createBuffer(); buffers.push(handle); gl.bindBuffer(gl.ARRAY_BUFFER,handle);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW); return handle;
  }
  let companionBatch=null;
  function clearStaticCompanions(){const old=companionBatch;companionBatch=null;if(old)for(const handle of old.handles)gl.deleteBuffer(handle);}
  function setStaticCompanions(geometry){
    if(geometry==null){clearStaticCompanions();return true;}
    const n=geometry.solidPositions?.length/3;
    const fields=[['Position','solidPositions',3],['Color','solidColors',3],['Normal','normals',3],['Emission','emissions',1],['TexCoord','texCoords',2]];
    if(!Number.isInteger(n)||n<3||n%3||n>180000||fields.some(([,k,stride])=>!(geometry[k] instanceof Float32Array)||geometry[k].length!==n*stride||!geometry[k].every(Number.isFinite)))throw Error('Invalid static companion geometry');
    const staged={count:n,handles:[]};try{for(const [key,k] of fields){const handle=gl.createBuffer();if(!handle)throw Error('Companion GPU allocation');staged.handles.push(handle);gl.bindBuffer(gl.ARRAY_BUFFER,handle);gl.bufferData(gl.ARRAY_BUFFER,geometry[k],gl.STATIC_DRAW);if(gl.getError()!=gl.NO_ERROR)throw Error('Companion GPU upload');staged[key]=handle;}}catch(error){for(const handle of staged.handles)gl.deleteBuffer(handle);throw error;}
    clearStaticCompanions();companionBatch=staged;return true;
  }
  const solid={Position:buffer(geometry.solidPositions),Color:buffer(geometry.solidColors),
    Normal:buffer(geometry.normals),Emission:buffer(geometry.emissions),MaterialClass:buffer(geometry.materialClasses)};
  // Each solid vertex owns a UV pair; non-viewport surfaces use (0,0).
  const texCoords = geometry.texCoords ? buffer(geometry.texCoords) : null;
  const lines={Position:buffer(geometry.positions),Color:buffer(geometry.colors)};
  // Line vertices have a separate layout and never consume the solid UV buffer.
  if (texCoords) solid.TexCoord = texCoords;
  const freightBatch=geometry.freightCar?(()=>{const g=geometry.freightCar,position=gl.createBuffer();buffers.push(position);gl.bindBuffer(gl.ARRAY_BUFFER,position);gl.bufferData(gl.ARRAY_BUFFER,g.solidPositions,gl.DYNAMIC_DRAW);return {Position:position,Color:buffer(g.solidColors),Normal:buffer(g.normals),Emission:buffer(g.emissions),TexCoord:buffer(g.texCoords),count:g.solidPositions.length/3,base:g.solidPositions,updated:g.solidPositions.slice(),height:unifiedMode?MANUFACTURING_FLOOR:0};})():null;
  function updateFreightCar(height){
    if(!freightBatch)return;
    if(unifiedMode)closedManufacturingPlatformBounds(height);else closedFreightPlatformBounds(height);
    if(height===freightBatch.height)return;
    freightBatch.updated.set(freightBatch.base);
    for(let i=1;i<freightBatch.updated.length;i+=3)freightBatch.updated[i]+=height-(unifiedMode?MANUFACTURING_FLOOR:0);
    gl.bindBuffer(gl.ARRAY_BUFFER,freightBatch.Position);gl.bufferSubData(gl.ARRAY_BUFFER,0,freightBatch.updated);
    freightBatch.height=height;
  }
  const roomArrays=Object.fromEntries(['positions','solidPositions','normals']
    .map(key=>[key,geometry[key].slice()]));
  let roomVersion='';
  function updateRoom() {
    const tilt=comfort?.getState().keyboardTilt??0;
    const offsets=furniture?.getState?.()??{table:[0,0,0],keyboard:[0,0,0]};
    const version=JSON.stringify([tilt,offsets.table,offsets.keyboard,offsets.display]);
    if(version===roomVersion)return;
    roomVersion=version;
    for(const key of ['positions','solidPositions','normals'])roomArrays[key].set(geometry[key]);
    tiltKeyboardArrays(geometry,roomArrays,geometry.keyboardRanges,tilt);
    for(const id of ['table','keyboard','display']) {
      const offset=offsets[id]??[0,0,0];
      for(const key of ['positions','solidPositions']) {
        const range=geometry.furnitureRanges[id][key];
        for(let i=range.start;i<range.end;i+=3)for(let axis=0;axis<3;axis++)roomArrays[key][i+axis]+=offset[axis];
      }
    }
    for(const [handle,data] of [[solid.Position,roomArrays.solidPositions],
      [solid.Normal,roomArrays.normals],[lines.Position,roomArrays.positions]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER,handle);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    }
  }
  const canopy=(previewOnly||worldMode||unifiedMode)?(()=>{
    const g=geometry.domeGlass,centres=[];
    const index=gl.createBuffer(); buffers.push(index);
    for(let i=0;i<g.solidPositions.length;i+=9){
      centres.push([(g.solidPositions[i]+g.solidPositions[i+3]+g.solidPositions[i+6])/3,
        (g.solidPositions[i+1]+g.solidPositions[i+4]+g.solidPositions[i+7])/3,
        (g.solidPositions[i+2]+g.solidPositions[i+5]+g.solidPositions[i+8])/3]);
    }
    return {Position:buffer(g.solidPositions),Color:buffer(g.solidColors),Normal:buffer(g.normals),
      Emission:buffer(g.emissions),TexCoord:buffer(g.texCoords),centres,index};
  })():null;
  const admittedGateExterior=gateRoomPreview===true && gateExterior!==null;
  if(admittedGateExterior&&typeof gateExterior.drawEye!=='function')throw Error('Invalid Gate exterior batch');
  let gateExteriorStatus=admittedGateExterior?'not-yet-drawn':gateRoomPreview===true?'unavailable':'legacy-miniature-no-true-scale';
  const gatePreview=gateRoomPreview===true ? (()=>{
    const g=appendGateRoomToHolodeckGeometry({solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[]},'idle',previewOnly||worldMode||unifiedMode,false);
    const make=data=>buffer(new Float32Array(data));
    return {Position:make(g.solidPositions),Color:make(g.solidColors),Normal:make(g.normals),
      Emission:make(g.emissions),TexCoord:make(g.texCoords),count:g.solidPositions.length/3};
  })() : null;
  const gatePane=admittedGateExterior?(()=>{
    const {halfWidth:w,sill:y0,head:y1,z}=GATE_WINDOW,plane=gateRoomPointToWorld(0,0,z)[2];
    const p=[-w,y0,plane,w,y0,plane,w,y1,plane,-w,y0,plane,w,y1,plane,-w,y1,plane];
    const make=data=>buffer(new Float32Array(data));
    return {Position:make(p),Color:make(Array(18).fill(.5)),Normal:make(Array.from({length:6},()=>[0,0,-1]).flat()),Emission:make(Array(6).fill(0)),count:6};
  })():null;
  // Normal spatial entry never substitutes the old miniature when the shared true-scale owner is unavailable.
  const sideCylinder=gateRoomPreview===true?[]:(()=>{
    const {positions,colors}=sharedCylinderViewportGeometry();
    const make=data=>buffer(new Float32Array(data));
    // Only upload triangles which can cross the corresponding wall plane.
    // The shader still clips the intersection to the actual window.
    return [ONEILL_CYLINDER_VIEWPORTS.left,ONEILL_CYLINDER_VIEWPORTS.right,ONEILL_CYLINDER_VIEWPORTS.center].map(viewport=>{
      const axis=viewport.id==='oneill-center'?2:0,plane=viewport.position[axis];
      const sign=axis===2?-1:Math.sign(plane),p=[],c=[];
      for(let i=0;i<positions.length;i+=9){
        if(![positions[i+axis],positions[i+3+axis],positions[i+6+axis]].some(v=>(v-plane)*sign>0))continue;
        p.push(...positions.slice(i,i+9));c.push(...colors.slice(i,i+9));
      }
      return {viewport,Position:make(p),Color:make(c),count:p.length/3};
    });
  })();
  const cubeSolid={Position:buffer(new Float32Array()),Color:buffer(new Float32Array()),
    Normal:buffer(new Float32Array()),Emission:buffer(new Float32Array())};
  const cubeLines={Position:buffer(new Float32Array()),Color:buffer(new Float32Array())};
  // The six parts already contain Float32Array values. Copy directly into the
  // final batch rather than expanding and flattening transient JavaScript arrays.
  // Preserve the old conversion for malformed NaN data, including payload bits.
  function combineCubeFloatParts(parts,key) {
    for(const part of parts){const values=part[key];for(let i=0;i<values.length;i++)if(Number.isNaN(values[i]))return new Float32Array(parts.flatMap(p=>Array.from(p[key])));}
    const merged=new Float32Array(parts.reduce((sum,part)=>sum+part[key].length,0));
    let offset=0;for(const part of parts){const values=part[key];merged.set(values,offset);offset+=values.length;}
    return merged;
  }
  function updateCube(state) {
    const states=state?.cubes??(state?[state]:HOLODECK_CUBES.map(c=>({...c,position:c.center})));
    const parts=states.map((cube,i)=>createHolodeckCubeGeometry({...cube,frameRateSample:state?.frameRateSample,pointers:i===0?state?.pointers:[]}));
    const g=Object.fromEntries(['positions','colors','solidPositions','solidColors','normals','emissions']
      .map(key=>[key,combineCubeFloatParts(parts,key)]));
    g.vertexCount=g.positions.length/3;
    g.groups=states.map((cube,i)=>({position:cube.position,first:i*36,count:36}));
    for(const [batch,fields] of [[cubeSolid,{Position:g.solidPositions,Color:g.solidColors,Normal:g.normals,Emission:g.emissions}],
      [cubeLines,{Position:g.positions,Color:g.colors}]]) for(const [key,data] of Object.entries(fields)) {
      gl.bindBuffer(gl.ARRAY_BUFFER,batch[key]);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    }
    return g;
  }
  // Four local authored meshes, two stable GPU slots, one upload per XR frame,
  // then the same opaque depth-tested batch is drawn in both actual eye passes.
  let visualHandBatch=null;
  function updateVisualHands(hands) {
    const valid=[];
    for(const side of ['left','right']){
      const found=(hands??[]).filter(h=>h?.side===side&&h.position?.length===3&&h.orientation?.length===4&&[...h.position,...h.orientation].every(Number.isFinite)&&Math.abs(Math.hypot(...h.orientation)-1)<1e-3);
      if(found.length===1)valid.push(found[0]);
    }
    if(!valid.length)return null;
    if(!visualHandBatch){
      const meshes=Object.fromEntries(['left','right'].flatMap(side=>[false,true].map(grip=>[side+grip,createControllerVisualHandGeometry(side,grip)])));
      const first=meshes.leftfalse,n=first.solidPositions.length,positions=new Float32Array(n*2),normals=new Float32Array(n*2);
      const twice=data=>{const result=new Float32Array(data.length*2);result.set(data);result.set(data,data.length);return result;};
      const dynamic=data=>{const handle=gl.createBuffer();buffers.push(handle);gl.bindBuffer(gl.ARRAY_BUFFER,handle);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);return handle;};
      visualHandBatch={meshes,n,positions,normals,Position:dynamic(positions),Normal:dynamic(normals),Color:buffer(twice(first.solidColors)),Emission:buffer(twice(first.emissions)),count:0};
    }
    const batch=visualHandBatch;
    for(const [slot,h] of valid.entries()){
      const mesh=batch.meshes[h.side+(h.grip===true)], [x,y,z,w]=h.orientation, [px,py,pz]=h.position;
      const rotateInto=(source,dest,translate)=>{for(let i=0;i<source.length;i+=3){
        const a=source[i],b=source[i+1],c=source[i+2],u=2*(y*c-z*b),v=2*(z*a-x*c),t=2*(x*b-y*a),j=slot*batch.n+i;
        dest[j]=a+w*u+y*t-z*v+(translate?px:0);dest[j+1]=b+w*v+z*u-x*t+(translate?py:0);dest[j+2]=c+w*t+x*v-y*u+(translate?pz:0);
      }};
      rotateInto(mesh.solidPositions,batch.positions,true);rotateInto(mesh.normals,batch.normals,false);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,batch.Position);gl.bufferSubData(gl.ARRAY_BUFFER,0,batch.positions);
    gl.bindBuffer(gl.ARRAY_BUFFER,batch.Normal);gl.bufferSubData(gl.ARRAY_BUFFER,0,batch.normals);
    batch.count=valid.length*batch.n/3;return batch;
  }
  function bind(batch) {
    for (const [name,location] of Object.entries(attributes)) {
      if (batch[name]) {
        gl.bindBuffer(gl.ARRAY_BUFFER,batch[name]); gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location,name==='Emission'||name==='MaterialClass'?1:3,name==='MaterialClass'?gl.UNSIGNED_BYTE:gl.FLOAT,false,0,0);
      } else {
        gl.disableVertexAttribArray(location);
        if (name==='Emission') gl.vertexAttrib1f(location,1); else if(name==='MaterialClass')gl.vertexAttrib1f(location,0); else gl.vertexAttrib3f(location,0,1,0);
      }
    }
    // Bind texture coordinates if available
    if (batch.TexCoord) {
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.TexCoord);
      gl.enableVertexAttribArray(texCoordLocation);
      gl.vertexAttribPointer(texCoordLocation, 2, gl.FLOAT, false, 0, 0);
    } else {
      gl.disableVertexAttribArray(texCoordLocation);
      gl.vertexAttrib2f(texCoordLocation, 0, 0);
    }
  }
  function begin(framebuffer) {
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.06,0.10,0.14,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT); gl.useProgram(program);
  }
  // Canopy vertices are immutable. Translation shifts all depths equally;
  // only an identical finite depth axis may reuse this frame's exact order.
  // Keep each eye's own upload/draw and never reuse across frames or canted axes.
  function sortedCanopyIndices(centres,view,cache=null) {
    const axis=[view[2],view[6],view[10]],valid=axis.every(Number.isFinite);
    if(valid&&cache?.axis&&axis.every((value,i)=>Object.is(value,cache.axis[i])))return cache.indices;
    const depth=([x,y,z])=>axis[0]*x+axis[1]*y+axis[2]*z;
    const order=centres.map((centre,i)=>({i,z:depth(centre)})).sort((a,b)=>a.z-b.z||a.i-b.i);
    const indices=Uint16Array.from(order.flatMap(({i})=>[3*i,3*i+1,3*i+2]));
    if(cache){cache.axis=valid?axis:null;cache.indices=valid?indices:null;}
    return indices;
  }
  function draw(projection,view,cube,hands=null,viewport=null,canopyOrderCache=null) {
    const eye=[-view[0]*view[12]-view[1]*view[13]-view[2]*view[14],
      -view[4]*view[12]-view[5]*view[13]-view[6]*view[14],-view[8]*view[12]-view[9]*view[13]-view[10]*view[14]];
    function opaque(){
    gl.uniformMatrix4fv(projectionLocation,false,projection); gl.uniformMatrix4fv(viewLocation,false,view);
    gl.uniform3f(eyeLocation,...eye);
    // Enable viewport textures if we have a texture loaded
    const useTexture = viewportTexture !== null;
    gl.uniform1i(useTextureLocation, useTexture ? 1 : 0);
    if (useTexture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, viewportTexture);
      gl.uniform1i(viewportTextureLocation, 0);
    }
    gl.uniform1f(glassLocation,0);
    bind(solid); gl.drawArrays(gl.TRIANGLES,0,geometry.solidVertexCount);
    gl.uniform1i(useTextureLocation,0);
    if (gatePreview) {
      gl.uniform1i(gateLightingLocation,1);gl.uniform3fv(gateLightsLocation,gateLights);
      bind(gatePreview);gl.drawArrays(gl.TRIANGLES,0,gatePreview.count);
      gl.uniform1i(gateLightingLocation,0);
    }
    if(freightBatch){bind(freightBatch);gl.drawArrays(gl.TRIANGLES,0,freightBatch.count);}
    if(companionBatch){bind(companionBatch);gl.drawArrays(gl.TRIANGLES,0,companionBatch.count);}
    // Visibility follows the eye ray and opaque scene depth, not room membership.
    for(const batch of sideCylinder){
      const {position:[x,y,z],size:[,height,width]}=batch.viewport;
      gl.uniform4f(sideApertureLocation,x,y,z,batch.viewport.id==='oneill-center'?-2:Math.sign(x));
      gl.uniform2f(sideHalfSizeLocation,height/2,width/2);
      bind(batch);gl.drawArrays(gl.TRIANGLES,0,batch.count);
    }
    gl.uniform4f(sideApertureLocation,0,0,0,0);
    bind(lines); gl.drawArrays(gl.LINES,0,geometry.vertexCount);
    display?.draw(projection,view);
    gl.useProgram(program);

    if(hands){bind(hands);gl.drawArrays(gl.TRIANGLES,0,hands.count);}
    }
    function transparent(showPane){
    // Gate glass has depth testing but no depth writes; draw before nearer
    // transparent room objects so their existing blend remains last.
    if(showPane&&gatePane){
      gl.uniform1f(glassLocation,2);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.disable(gl.CULL_FACE);
      bind(gatePane);gl.drawArrays(gl.TRIANGLES,0,gatePane.count);
      gl.depthMask(true);gl.disable(gl.BLEND);gl.uniform1f(glassLocation,0);
    }
    gl.uniform1f(glassLocation,1);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);gl.enable(gl.CULL_FACE);bind(cubeSolid);
    // Sort transparent bodies for each eye, drawing each one's back faces first.
    const distance=group=>Math.hypot(...group.position.map((v,i)=>v-eye[i]));
    for(const group of [...cube.groups].sort((a,b)=>distance(b)-distance(a))) {
      gl.cullFace(gl.FRONT);gl.drawArrays(gl.TRIANGLES,group.first,group.count);
      gl.cullFace(gl.BACK);gl.drawArrays(gl.TRIANGLES,group.first,group.count);
    }
    gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.depthMask(true);gl.uniform1f(glassLocation,0);
    bind(cubeLines);gl.drawArrays(gl.LINES,0,cube.vertexCount);
    if(canopy){
      const indices=sortedCanopyIndices(canopy.centres,view,canopyOrderCache);
      bind(canopy);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,canopy.index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.DYNAMIC_DRAW);
      gl.uniform1f(glassLocation,2);gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
      gl.depthMask(true);gl.disable(gl.BLEND);gl.uniform1f(glassLocation,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
    }
    }
    if(!admittedGateExterior){opaque();transparent(false);return;}
    if(typeof gateExterior.getState==='function'&&gateExterior.getState()!=='ready'){gateExteriorStatus=gateExterior.getState()==='loading'?'loading':'unavailable';opaque();transparent(false);return;}
    let localStarted=false,glassStarted=false;
    try{
      gateExterior.drawEye(view,projection,viewport,()=>{if(localStarted||glassStarted)throw Error('Invalid Gate opaque order');localStarted=true;opaque();},()=>{if(!localStarted||glassStarted)throw Error('Invalid Gate glass order');glassStarted=true;transparent(true);});
      if(!localStarted||!glassStarted)throw Error('Incomplete Gate eye batch');
      if(gateExteriorStatus!=='unavailable')gateExteriorStatus='rendered-unverified';
    }catch(error){
      gateExteriorStatus='unavailable';
      if(localStarted)throw error; // never replay a partially submitted ordinary room
      // Clear only this eye's partial exterior colour/depth. Retain ordinary
      // local geometry, stripped planar apertures, no old miniature substituted.
      const was=gl.isEnabled(gl.SCISSOR_TEST),box=gl.getParameter(gl.SCISSOR_BOX),mask=gl.getParameter(gl.DEPTH_WRITEMASK),depth=gl.getParameter(gl.DEPTH_CLEAR_VALUE);
      try{gl.enable(gl.SCISSOR_TEST);gl.scissor(...viewport);gl.depthMask(true);gl.clearDepth(1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);}
      finally{gl.scissor(...box);gl.depthMask(mask);gl.clearDepth(depth);if(!was)gl.disable(gl.SCISSOR_TEST);}
      opaque();transparent(false);
    }
  }
  const locomotionView=new Float32Array(16);
  function drawFrame(frame,referenceSpace,{pose,navigation,cube:state,hands}={}) {
    if(previewOnly)throw new Error('Living deck geometry is restricted to static preview');
    if(worldMode)throw new Error('Living deck world is restricted to desktop walking');
    if(unifiedMode&&!allowUnifiedXr)throw new Error('Manufacturing source preview is restricted to desktop qualification');
    if(unifiedMode&&(!navigation||!Number.isFinite(navigation.deckFloorY)||navigation.renderAllowed===false)){begin(frame.session.renderState.baseLayer.framebuffer);return {poseAvailable:false,viewCount:0};}
    if(pose===undefined)pose=frame.getViewerPose(referenceSpace);
    updateRoom();
    display?.update();
    const layer=frame.session.renderState.baseLayer; begin(layer.framebuffer);
    if(admittedGateExterior)gateExteriorStatus='not-yet-drawn';
    if (!pose) return {poseAvailable:false,viewCount:0};
    const cube=updateCube(state), handBatch=updateVisualHands(hands);
    const canopyOrderCache=canopy?{}:null;
    for (const view of pose.views) {
      const viewport=layer.getViewport(view); gl.viewport(viewport.x,viewport.y,viewport.width,viewport.height);
      draw(view.projectionMatrix,navigation?applyHolodeckLocomotionToView(view.transform.inverse.matrix,navigation,locomotionView):view.transform.inverse.matrix,cube,handBatch,[viewport.x,viewport.y,viewport.width,viewport.height],canopyOrderCache);
    }
    return {poseAvailable:true,viewCount:pose.views.length};
  }
  function drawPreview({width=gl.drawingBufferWidth,height=gl.drawingBufferHeight,eye=[3.4,2.35,2.1],target=[0,1.15,-2.2],cube:state,freightHeight=unifiedMode?MANUFACTURING_FLOOR:0}={}) {
    updateRoom();updateFreightCar(freightHeight);
    display?.update();
    const {projection,view}=previewMatrices(Math.max(1,width),Math.max(1,height),eye,target);
    if(admittedGateExterior)gateExteriorStatus='not-yet-drawn';
    begin(null); gl.viewport(0,0,width,height); draw(projection,view,updateCube(state),null,[0,0,width,height]);
  }
  function dispose() {
    clearStaticCompanions();display?.dispose();buffers.forEach(handle=>gl.deleteBuffer(handle));
    if (viewportTexture) gl.deleteTexture(viewportTexture);
    gl.deleteProgram(program);
  }
  return Object.freeze({geometry,drawFrame,drawPreview,setStaticCompanions,dispose,getGateExteriorStatus:()=>gateExteriorStatus});
}
