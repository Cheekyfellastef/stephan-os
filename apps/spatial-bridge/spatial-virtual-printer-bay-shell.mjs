// Spatial Workspace virtual scenery only; dimensions are model-space metres.
const BAY_SIZES = Object.freeze({
  normal: Object.freeze({ width: 0.50, height: 0.50, depth: 0.65 }),
  large: Object.freeze({ width: 1.20, height: 1.15, depth: 1.35 }),
  xl: Object.freeze({ width: 3.20, height: 1.55, depth: 1.65 }),
});
export const PRINTER_BAY_SIZES = BAY_SIZES;
const CLEARANCE = 0.015;
const PANEL = 0.072;
const SKIN = 0.006;
const SHAPES = Object.freeze({
  lamp: Object.freeze({ width: 0.28, height: 0.38, depth: 0.28 }),
  chair: Object.freeze({ width: 0.68, height: 0.98, depth: 0.72 }),
  sofa: Object.freeze({ width: 2.4, height: 1, depth: 0.9 }),
});
export const PRINTER_BAY_FIXTURES = SHAPES;
const box = (id, material, min, max, collision = true) =>
  Object.freeze({ id, material, min: Object.freeze(min), max: Object.freeze(max), collision });
const isShape = shape => [shape?.width, shape?.height, shape?.depth].every(v => Number.isFinite(v) && v > 0);
const isBox = bounds => bounds?.min?.length === 3 && bounds?.max?.length === 3
  && bounds.min.every((v,i)=>Number.isFinite(v) && Number.isFinite(bounds.max[i]) && v < bounds.max[i]);
const positiveOverlap = (a,b) => a.min.every((v,i) => v < b.max[i] && a.max[i] > b.min[i]);

// Coordinate convention: x across, y up, positive z into the bay; z=0 at the open front.
// Outer surfaces wrap the finished clear aperture, never shrink it.
export function createVirtualPrinterBay(id) {
  if (!Object.hasOwn(BAY_SIZES,id)) return null;
  const dimensions = BAY_SIZES[id];
  const {width:w,height:h,depth:d}=dimensions;
  const half=w/2, q=PANEL;
  const interior = box('free-interior','void',[-half,0,0],[half,h,d],false);
  const parts = Object.freeze([
    box('floor','satin-floor',[-half-q,-q,0],[half+q,0,d+q]),
    box('roof','dark-pbr-shell',[-half-q,h,0],[half+q,h+q,d+q]),
    box('left-wall','dark-pbr-shell',[-half-q,0,0],[-half,h,d]),
    box('right-wall','dark-pbr-shell',[half,0,0],[half+q,h,d]),
    box('back','dark-pbr-shell',[-half,0,d],[half,h,d+q]),
    box('front-left-frame','brushed-frame',[-half-q,0,-q],[-half,h,0]),
    box('front-right-frame','brushed-frame',[half,0,-q],[half+q,h,0]),
    box('front-head-frame','brushed-frame',[-half-q,h,-q],[half+q,h+q,0]),
    box('front-sill-guard','brushed-frame',[-half-q,-q,-q],[half+q,0,0]),
    box('open-hatch-left-stowed','glass-dark',[-half-q-0.028,0.04,0.04],[-half-q,h-0.04,d*0.76]),
    box('open-hatch-right-stowed','glass-dark',[half+q,0.04,0.04],[half+q+0.028,h-0.04,d*0.76]),
    box('front-left-light','cool-cyan-emissive',[-half-q+0.02,0.035,-q-SKIN],[-half-0.026,h-0.035,-q],false),
    box('front-right-light','cool-cyan-emissive',[half+0.026,0.035,-q-SKIN],[half+q-0.02,h-0.035,-q],false),
  ]);
  const frontLane = box('front-extraction-corridor','void',[-half,0,-(d+0.35)],[half,h,0],false);
  return Object.freeze({ id, dimensions, hatchState:'open-stowed', interior, frontLane, parts,
    colliders:Object.freeze(parts.filter(part=>part.collision)) });
}

// Renderer-neutral indexed quad-box mesh, with distinct face normals for flat shell panels.
const FACES = [
  [[0,3,2,1],[0,0,-1]], [[4,5,6,7],[0,0,1]],
  [[0,4,7,3],[-1,0,0]], [[1,2,6,5],[1,0,0]],
  [[0,1,5,4],[0,-1,0]], [[3,7,6,2],[0,1,0]],
];
export function printerBayMesh(bay) {
  if (!bay?.parts) return null;
  const positions=[],normals=[],indices=[],groups=[];
  for (const part of bay.parts) {
    if (!isBox(part)) return null;
    const [x,y,z]=part.min,[u,v,w]=part.max;
    const corners=[[x,y,z],[u,y,z],[u,v,z],[x,v,z],[x,y,w],[u,y,w],[u,v,w],[x,v,w]];
    const start=indices.length;
    for (const [keys,normal] of FACES) {
      const offset=positions.length/3;
      for(const i of keys){positions.push(...corners[i]);normals.push(...normal);}
      indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
    }
    groups.push(Object.freeze({ id:part.id, material:part.material, start, count:indices.length-start }));
  }
  return { positions:Float32Array.from(positions), normals:Float32Array.from(normals),
    indices:Uint16Array.from(indices), groups:Object.freeze(groups) };
}

export function objectFitsPrinterBay(bay, shape) {
  if (!bay?.dimensions || !isShape(shape)) return false;
  return ['width','height','depth'].every(axis=>shape[axis]+2*CLEARANCE<=bay.dimensions[axis]+1e-9);
}

// Mock physics clearance witness for a centered, upright object. Swept AABB is exact
// for straight z-translation by an axis-aligned item; no real renderer/physics state.
export function tracePrinterFrontExtraction(bay, shape, obstacles = []) {
  if (!objectFitsPrinterBay(bay,shape)) return {clear:false, reason:'ITEM_OUTSIDE_CLEAR_BAY', blockers:[]};
  if (!Array.isArray(obstacles) || obstacles.some(obstacle=>!isBox(obstacle))) {
    return {clear:false, reason:'INVALID_MOCK_OBSTACLE', blockers:[]};
  }
  const y=CLEARANCE, startZ=(bay.dimensions.depth-shape.depth)/2;
  const sweep=box('extraction-sweep','void',[-shape.width/2,y,-shape.depth-0.18],
    [shape.width/2,y+shape.height,startZ+shape.depth],false);
  const blockers=[...bay.colliders,...obstacles].filter(obstacle=>positiveOverlap(obstacle,sweep)).map(o=>o.id||'mock obstacle');
  return {clear:blockers.length===0, reason:blockers.length?'EXTRACTION_BLOCKED':'FRONT_CLEAR', blockers, sweep};
}

export function printerColliderOverlap(bay, bounds) {
  if (!bay?.colliders || !isBox(bounds)) return null;
  return bay.colliders.filter(part=>positiveOverlap(part,bounds)).map(part=>part.id);
}

