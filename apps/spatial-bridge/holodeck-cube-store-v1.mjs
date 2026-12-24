import { HOLODECK_CUBES, HOLODECK_ROOM } from './holodeck-layout-v1.mjs';
import { FURNITURE_MOVEMENT_BOUNDS } from './holodeck-furniture-bounds-v1.mjs';

export const CUBE_STORAGE_KEY = 'stephanos.spatial-workspace.cubes.v1';
export const SPATIAL_FURNITURE_STORAGE_KEY = 'stephanos.spatial.furniture.v1';
const vector = (v, length, limit) => Array.isArray(v) && v.length === length
  && v.every(n => Number.isFinite(n) && Math.abs(n) <= limit);
const finiteVector3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function validateSavedCubes(value) {
  if (value?.version !== 1 || !Array.isArray(value.cubes) || value.cubes.length !== HOLODECK_CUBES.length) return null;
  const result = [];
  for (const definition of HOLODECK_CUBES) {
    const matches = value.cubes.filter(cube => cube?.id === definition.id);
    if (matches.length !== 1) return null;
    const cube = matches[0];
    if (!finiteVector3(cube.position) || !vector(cube.orientation, 4, 1.001)
      || Math.abs(Math.hypot(...cube.orientation) - 1) > 0.01
      || !vector(cube.velocity, 3, 8) || !vector(cube.angularVelocity, 3, 16)
      || typeof cube.sleeping !== 'boolean') return null;
    const [x,y,z] = cube.position;
    if (Math.abs(x) > HOLODECK_ROOM.halfWidth || y < 0 || y > HOLODECK_ROOM.height
      || z < HOLODECK_ROOM.frontZ || z > HOLODECK_ROOM.backZ) return null;
    // IDs and sizes come from the room definition; stored data cannot add bodies
    // or restore controller ownership. Resting bodies never resume stale motion.
    result.push({id:definition.id,position:[...cube.position],orientation:[...cube.orientation],
      velocity:cube.sleeping?[0,0,0]:[...cube.velocity],
      angularVelocity:cube.sleeping?[0,0,0]:[...cube.angularVelocity],sleeping:cube.sleeping});
  }
  return result;
}

// Version 2 is the sole persisted shared pose checkpoint. Legacy keys are read
// for import only once a workspace attaches; one atomic setItem commits both.
export function validateSavedFurniture(value) {
  if(value?.version!==1||!value.offsets||typeof value.offsets!=='object'
    ||!['keyboard,table','display,keyboard,table'].includes(Object.keys(value.offsets).sort().join(',')))return null;
  const offsets={};
  for(const id of Object.keys(value.offsets)) {
    const coords=value.offsets[id],bounds=FURNITURE_MOVEMENT_BOUNDS[id];
    if(!finiteVector3(coords)||coords.some((n,axis)=>n<bounds[axis][0]-1e-7||n>bounds[axis][1]+1e-7))return null;
    offsets[id]=[...coords];
  }
  return {version:1,offsets};
}
function parseCheckpoint(raw) {
  if(raw===null||raw==='')return {kind:'none',raw,cubes:null,furniture:null};
  let value;try{value=JSON.parse(raw);}catch{return {kind:'invalid',raw,cubes:null,furniture:null};}
  if(value?.version===2) {
    const cubes=validateSavedCubes({version:1,cubes:value.cubes}),furniture=validateSavedFurniture(value.furniture);
    return cubes&&furniture?{kind:'snapshot',raw,cubes,furniture}:{kind:'invalid',raw,cubes:null,furniture:null};
  }
  if(value?.version&&value.version!==1)return {kind:'newer',raw,cubes:null,furniture:null};
  return {kind:'legacy',raw,cubes:validateSavedCubes(value),furniture:null};
}
export function captureSpatialCheckpoint(storage) {
  try{return parseCheckpoint(storage?.getItem(CUBE_STORAGE_KEY)??null);}
  catch{return {kind:'unavailable',raw:null,cubes:null,furniture:null};}
}
export function createHolodeckCubeStore({storage,onStatus=()=>{}}={}) {
  let expectedRaw=null,writable=true,loaded=false,lastStatus='',savedCubes=null,savedFurniture=null,legacyCapture;
  const copy=cubes=>cubes?.map(c=>({...c,position:[...c.position],orientation:[...c.orientation],velocity:[...c.velocity],angularVelocity:[...c.angularVelocity]}))??null;
  function status(message){if(message!==lastStatus){lastStatus=message;onStatus(message);}}
  try{storage??=globalThis.localStorage;}catch{writable=false;}
  if(!storage)writable=false;
  function load(captured) {
    if(loaded)return copy(savedCubes);
    loaded=true;
    if(!writable){status('Saving unavailable — cube positions will last only for this visit.');return null;}
    const record=captured?(captured.unavailable?{kind:'unavailable',raw:null}:parseCheckpoint(captured.raw)):captureSpatialCheckpoint(storage);
    expectedRaw=record.raw;
    if(['invalid','newer','unavailable'].includes(record.kind)) {
      writable=false;status('Saved shared room checkpoint is unavailable or newer. Reopen the updated workspace before saving.');return null;
    }
    savedCubes=record.cubes;savedFurniture=record.furniture;
    if(captured&&record.kind!=='snapshot')legacyCapture={raw:captured.legacyFurnitureRaw,writable:captured.legacyWritable};
    status(savedCubes?'Saved cube positions restored on this device.':'Cube positions will save automatically on this device.');
    return copy(savedCubes);
  }
  function save(cubes,{furniture}={}) {
    if(!loaded)load();
    const validated=validateSavedCubes({version:1,cubes});
    if(!writable||!validated)return false;
    const paired=furniture===undefined?savedFurniture:validateSavedFurniture(furniture);
    if(furniture!==undefined&&!paired)return false;
    try {
      if(storage.getItem(CUBE_STORAGE_KEY)!==expectedRaw
        ||(paired&&legacyCapture&&(!legacyCapture.writable
          ||storage.getItem(SPATIAL_FURNITURE_STORAGE_KEY)!==legacyCapture.raw))) {
        writable=false;status('Shared room positions changed in another window. Reopen this workspace to use the latest positions.');return false;
      }
      const raw=JSON.stringify(paired?{version:2,cubes:validated,furniture:paired}:{version:1,cubes:validated});
      if(raw!==expectedRaw)storage.setItem(CUBE_STORAGE_KEY,raw);
      expectedRaw=raw;savedCubes=validated;savedFurniture=paired;legacyCapture=undefined;
      status('Cube positions saved on this device.');return true;
    }catch{writable=false;status('Could not save shared room positions. Keep this workspace open to avoid losing changes.');return false;}
  }
  return {load,save};
}
