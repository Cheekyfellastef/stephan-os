// Spatial Workspace game scenery and conservative player-navigation footprints.
// Preserves the previously reviewed renderer-neutral virtual printer bay source.
import { createVirtualPrinterBay, printerBayMesh } from './spatial-virtual-printer-bay-shell.mjs';

export const VIRTUAL_PRINTER_PLACEMENTS = Object.freeze([
  Object.freeze({id:'normal', x:7.0, z:10.0}),
  Object.freeze({id:'large', x:5.9, z:19.68}),
  Object.freeze({id:'xl', x:-5.85, z:19.68}),
]);

const COLORS = Object.freeze({
  'satin-floor': Object.freeze([.12,.16,.20]),
  'dark-pbr-shell': Object.freeze([.08,.12,.17]),
  'brushed-frame': Object.freeze([.29,.37,.43]),
  'glass-dark': Object.freeze([.15,.23,.30]),
  'cool-cyan-emissive': Object.freeze([.34,.77,.86]),
});

const place = specs => specs.map(spec => {
  const bay=createVirtualPrinterBay(spec.id);
  return Object.freeze({spec,bay, footprint:Object.freeze({
    minX:Math.min(...bay.parts.map(p=>p.min[0]+spec.x)),
    maxX:Math.max(...bay.parts.map(p=>p.max[0]+spec.x)),
    minZ:Math.min(...bay.parts.map(p=>p.min[2]+spec.z)),
    maxZ:Math.max(...bay.parts.map(p=>p.max[2]+spec.z)),
  })});
});
const placed=place(VIRTUAL_PRINTER_PLACEMENTS);

// Conservative full footprints keep the standing/seated player out of the
// recessed scenery; object extraction uses the separate virtual part model,
// not this navigation projection or a physical machine collision contract.
export function virtualPrinterNavigationObstacles() {
  return placed.map(({footprint})=>({...footprint}));
}

// Appends only existing world-space renderer buffers, with consistent flat
// face normals and emissive status for the two small cyan accent strips.
export function appendVirtualPrinterScenery(g,{placements=VIRTUAL_PRINTER_PLACEMENTS,floorY=0}={}) {
  if(!Number.isFinite(floorY)||!Array.isArray(placements)||placements.length!==3||new Set(placements.map(p=>p.id)).size!==3||placements.some(p=>![p.x,p.z].every(Number.isFinite)||!createVirtualPrinterBay(p.id)))throw new TypeError('Invalid virtual printer placement');
  const source=placements===VIRTUAL_PRINTER_PLACEMENTS?placed:place(placements);
  const keys=['solidPositions','solidColors','normals','emissions','texCoords'];
  if (!g || keys.some(key=>!Array.isArray(g[key]))) {
    throw new TypeError('Expected the normal room geometry arrays');
  }
  const n=g.solidPositions.length/3;
  if(!Number.isInteger(n)||n%3!==0||g.solidColors.length!==n*3||
    g.normals.length!==n*3||g.emissions.length!==n||g.texCoords.length!==n*2)
    throw new Error('Room geometry arrays are not aligned');
  const staged=Object.fromEntries(keys.map(k=>[k,[]]));
  for(const {spec,bay} of source){
    const mesh=printerBayMesh(bay);
    for(const group of mesh.groups){
      const color=COLORS[group.material];
      if(!color)throw new Error('Unsupported printer scenery material');
      for(let i=group.start;i<group.start+group.count;i++){
        const at=mesh.indices[i]*3;
        staged.solidPositions.push(mesh.positions[at]+spec.x,mesh.positions[at+1]+floorY,mesh.positions[at+2]+spec.z);
        staged.normals.push(...mesh.normals.subarray(at,at+3));
        staged.solidColors.push(...color);
        staged.emissions.push(Number(group.material==='cool-cyan-emissive'));
        staged.texCoords.push(0,0);
      }
    }
  }
  // Publish only after a complete, finite staged build.
  if(!keys.every(k=>staged[k].every(Number.isFinite)))throw new Error('Non-finite virtual printer geometry');
  for(const k of keys)for(const v of staged[k])g[k].push(v);
  return g;
}
