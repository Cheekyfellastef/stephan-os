import { HOLODECK_TABLE, HOLODECK_CONSOLE, HOLODECK_DISPLAY, HOLODECK_CONSOLE_TRAY, HOLODECK_KEYCAP_RISE_METRES } from './holodeck-layout-v1.mjs';
import { HOLODECK_KEYBOARD_HINGE, HOLODECK_KEYBOARD_DIALS, createHolodeckComfortSolids } from './holodeck-comfort-v1.mjs';
import { trackedPose, cubeTargeted, cubeDirectGripTargeted, cubeTableSolids, firstTableRayHit } from './holodeck-cube-interaction-v1.mjs';
import { rotate3, subtract3, add3, scale3, createTableSolids, createConsoleSolids, solidMotionLimit, boxSolid } from './holodeck-cube-physics-v1.mjs';

// Scene furniture is persistent *simulation* state. Mass is a damped visual and
// controller response, not a claim that virtual furniture can support a person.
import {FURNITURE_PHYSICAL_EXTENTS,FURNITURE_MOVEMENT_BOUNDS,
  FURNITURE_KEYBOARD_TRAY_REACH as trayReach,FURNITURE_KEYBOARD_TRAY_HIGH as trayHigh} from './holodeck-furniture-bounds-v1.mjs';
import {captureSpatialCheckpoint,SPATIAL_FURNITURE_STORAGE_KEY,CUBE_STORAGE_KEY} from './holodeck-cube-store-v1.mjs';
export {SPATIAL_FURNITURE_STORAGE_KEY,FURNITURE_PHYSICAL_EXTENTS,FURNITURE_MOVEMENT_BOUNDS};
export const FURNITURE_MATERIALS = Object.freeze({
  table: Object.freeze({ material: 'moulded-plastic', massKg: 10, settleSeconds: 0.31 }),
  keyboard: Object.freeze({ material: 'moulded-plastic', massKg: 3.8, settleSeconds: 0.17 }),
  display: Object.freeze({ material: 'holographic assembly', massKg: 3.8, settleSeconds: 0.17 }),
});
const targets = Object.freeze(['table', 'keyboard', 'display']);
const restsOnFloor = id => id === 'table';
const canAdjustHeight = id => targets.includes(id) && !restsOnFloor(id);
const c=HOLODECK_CONSOLE;
const initial = () => ({ table: [0,0,0], keyboard: [0,0,0], display: [0,0,0] });
const finite = array => Array.isArray(array) && array.length === 3 && array.every(Number.isFinite);
const clamp = (value, [min,max]) => Math.max(min,Math.min(max,value));
const bounded = (id, coords) => coords.map((value,axis) => clamp(value,FURNITURE_MOVEMENT_BOUNDS[id][axis]));
const sum = (a,b) => a.map((v,i)=>v+b[i]);
const place = (original,offset) => ({...original,center:sum(original.center,offset),
  ...(Number.isFinite(original.top)?{top:original.top+offset[1]}:{}),
  ...(Number.isFinite(original.bottom)?{bottom:original.bottom+offset[1]}:{})});
const d=HOLODECK_DISPLAY;
const displayShape=Object.freeze({center:[0,(d.bottom+d.top)/2,d.z],halfWidth:d.halfWidth,halfDepth:0.02,bottom:d.bottom,top:d.top});
const originShape = id=>id==='table'?HOLODECK_TABLE:id==='display'?displayShape:HOLODECK_CONSOLE;

export function furnitureObstacles(state) {
  return targets.map(id=>{
    const extents=FURNITURE_PHYSICAL_EXTENTS[id],offset=state[id]??[0,0,0];
    return {id:'furniture:'+id,...Object.fromEntries(['X','Y','Z'].flatMap((axis,i)=>[
      ['min'+axis,extents[i][0]+offset[i]],['max'+axis,extents[i][1]+offset[i]],
    ]))};
  });
}

export function createHolodeckFurniture({storage=globalThis.localStorage,comfort=null,onChange=()=>{},onStatus=()=>{}}={}) {
  let offsets=initial(),dirty=false,flushing=false,restorePending=false;
  let restoreMotions=[];
  const motionObservers=new Set();
  // Capture the primary record once. The scene must load these exact cubes,
  // even if another window publishes before it attaches; CAS then fails closed.
  const primary=captureSpatialCheckpoint(storage);
  let legacyRaw=null,legacyWritable=primary.kind==='none'||primary.kind==='legacy';
  try {
    if(primary.kind==='snapshot') {
      offsets=Object.fromEntries(targets.map(id=>[id,[...(primary.furniture.offsets[id]??[0,0,0])]]));
      restorePending=true;
    }else if(legacyWritable) {
      legacyRaw=storage?.getItem(SPATIAL_FURNITURE_STORAGE_KEY)??null;
      const decoded=legacyRaw?JSON.parse(legacyRaw):null;
      if(decoded?.version===1&&decoded.offsets&&typeof decoded.offsets==='object') {
        restorePending=true;
        for(const id of targets)if(finite(decoded.offsets[id])) {
          offsets[id]=bounded(id,decoded.offsets[id]);
          if(offsets[id].some((value,axis)=>value!==decoded.offsets[id][axis])) {
            dirty=true;restoreMotions.push({id,from:[...decoded.offsets[id]],to:[...offsets[id]]});
          }
        }
      }
    }else onStatus('Saved shared room checkpoint is unavailable or incompatible. Reopen the workspace; legacy positions were not adopted.');
  }catch{legacyWritable=false;onStatus('Furniture positions are session-only on this browser.');}
  const getCheckpoint=()=>({raw:primary.raw,unavailable:primary.kind==='unavailable',
    legacyFurnitureRaw:legacyRaw,legacyWritable});
  const getState=()=>({table:[...offsets.table],keyboard:[...offsets.keyboard],...(offsets.display.some(value=>value!==0)?{display:[...offsets.display]}:{})});
  const getOffset=id=>targets.includes(id)?[...offsets[id]]:[0,0,0];
  const getRestoreMotions=()=>restoreMotions.map(({id,from,to})=>({id,from:[...from],to:[...to]}));
  const comfortSolids=(offset=offsets.keyboard)=>createHolodeckComfortSolids({
    keyboardTilt:comfort?.getState().keyboardTilt??0,furnitureOffset:offset,displayOffset:offsets.display,
  });
  const solids=(id,offset=offsets[id])=>id==='table'?createTableSolids(place(HOLODECK_TABLE,offset)):
    id==='keyboard'?[...createConsoleSolids(place(HOLODECK_CONSOLE,offset)),
      ...comfortSolids(offset).filter(solid=>solid.owner==='keyboard')]:id==='display'?createHolodeckComfortSolids({displayOffset:offset}).filter(solid=>solid.owner==='display'):[];
  const motionSolids=(id,offset=offsets[id])=>id!=='keyboard'?solids(id,offset):[
    ...createConsoleSolids(place(HOLODECK_CONSOLE,offset)),
    // Reserve the analytic full tray/keycap hinge envelope in both directions.
    // Actual cube contact/support still uses the rendered current tray angle.
    boxSolid(add3([-HOLODECK_CONSOLE_TRAY.halfWidth,HOLODECK_CONSOLE_TRAY.bottom,
      HOLODECK_KEYBOARD_HINGE[2]-Math.hypot(trayReach,c.top-HOLODECK_CONSOLE_TRAY.bottom)],offset),
    add3([HOLODECK_CONSOLE_TRAY.halfWidth,trayHigh,
      HOLODECK_KEYBOARD_HINGE[2]+Math.max(HOLODECK_CONSOLE_TRAY.top-c.top,HOLODECK_KEYCAP_RISE_METRES)],offset),{owner:'keyboard'}),
    ...HOLODECK_KEYBOARD_DIALS.map(dial=>{
      const side=Math.sign(dial.center[0]),inner=side*(HOLODECK_CONSOLE_TRAY.halfWidth-HOLODECK_CONSOLE_TRAY.mountOverlap);
      const outer=dial.center[0]+side*dial.halfDepth;
      // The visible short mount lies inside its dial's radial hinge envelope.
      return boxSolid(add3([Math.min(inner,outer),dial.center[1]-dial.radius,dial.center[2]-dial.radius],offset),
        add3([Math.max(inner,outer),dial.center[1]+dial.radius,dial.center[2]+dial.radius],offset),{owner:'keyboard'});
    }),
  ];
  function setOffset(id,value,{save=false}={}) {
    if(!targets.includes(id)||!finite(value))return getState();
    const from=getOffset(id);
    let next=bounded(id,value);
    if(save && restsOnFloor(id))next[1]=FURNITURE_MOVEMENT_BOUNDS[id][1][0];
    let boundary=next.some((v,i)=>Math.abs(v-value[i])>1e-9)?'Movement limited by a room wall, floor or ceiling.':'';
    const delta=subtract3(next,from),fraction=solidMotionLimit(motionSolids(id,from),[
      ...targets.filter(other=>other!==id).flatMap(other=>motionSolids(other)),
    ],delta);
    if(fraction<1) {
      next=add3(from,scale3(delta,fraction));
      boundary='Movement stopped at another solid object.';
    }
    // Physics can shorten a proposed translation before either the furniture or
    // its supported bodies move. It never becomes a second furniture store.
    for(const observer of motionObservers) {
      if(!next.some((v,i)=>v!==from[i]))break;
      const limited=observer.constrain?.({id,from:[...from],to:[...next]});
      if(finite(limited)) {
        if(limited.some((v,i)=>Math.abs(v-next[i])>1e-9))boundary='Movement stopped: the furniture or a supported cube reached a solid surface.';
        next=bounded(id,limited);
      }
    }
    if(next.some((v,i)=>v!==offsets[id][i])) {
      offsets={...offsets,[id]:next};dirty=true;
      for(const observer of motionObservers) observer.moved?.({id,from:[...from],to:[...next]});
      onChange(getState());
    }
    if(save) {
      const saved=flush({restTable:restsOnFloor(id)});
      // Only an explicit nudge/release-save reports a boundary; held-frame
      // updates must not flood live announcements or overwrite other feedback.
      if(boundary)onStatus(boundary+(saved?'':' Position is session-only until storage is available.'));
    }
    return getState();
  }
  function flush({restTable=true}={}) {
    if(flushing)return false;
    flushing=true;
    try {
      const floor=FURNITURE_MOVEMENT_BOUNDS.table[1][0];
      if(restTable && offsets.table[1]>floor+1e-7) {
        // The same accepted motion carries resting cargo and stops at any
        // stationary solid. Held movement still uses the full three axes.
        const table=getOffset('table');table[1]=floor;
        setOffset('table',table);
      }
      const blocked=restTable && offsets.table[1]>floor+1e-7;
      const restingStatus=blocked
        ?'Table lowering stopped above the floor at a solid object. Clear the obstruction before releasing again.'
        :'Furniture positions saved.';
      if(!dirty) { if(blocked)onStatus(restingStatus);return true; }
      try {
        const writers=[...motionObservers].filter(observer=>typeof observer.persist==='function');
        if(writers.length) {
          if(writers.length!==1||writers[0].persist()!==true)throw new Error('Shared checkpoint was not saved');
        }else {
          // A standalone legacy client cannot write an ignored furniture key
          // after a canonical shared snapshot appears or either capture moves.
          if(!legacyWritable||storage.getItem(CUBE_STORAGE_KEY)!==primary.raw
            ||storage.getItem(SPATIAL_FURNITURE_STORAGE_KEY)!==legacyRaw)throw new Error('Furniture checkpoint changed');
          const raw=JSON.stringify({version:1,offsets:getState()});
          storage.setItem(SPATIAL_FURNITURE_STORAGE_KEY,raw);legacyRaw=raw;
        }
        dirty=false;restorePending=false;
        for(const observer of motionObservers)observer.flushed?.();
        restoreMotions=[];
        onStatus(restingStatus);return true;
      }catch{onStatus((blocked?restingStatus+' ':'')+'Furniture moved; position is session-only until storage is available.');return false;}
    }finally{flushing=false;}
  }
  function completeRestore() {
    if(!restorePending)return true;
    const saved=flush();
    if(saved)restorePending=false;
    return saved;
  }
  const reset=id=>setOffset(id,[0,0,0],{save:true});
  const nudge=(id,axis,amount)=>{
    if(!targets.includes(id)||![0,1,2].includes(axis)||!Number.isFinite(amount))return getState();
    if(axis===1 && !canAdjustHeight(id)) {
      onStatus('Table height uses grip lifting and floor-resting release.');return getState();
    }
    const next=getOffset(id);next[axis]+=amount;
    return setOffset(id,next,{save:true});
  };
  const shape=id=>targets.includes(id)?place(originShape(id),offsets[id]):null;
  const obstacles=()=>furnitureObstacles(offsets);
  const physicsShapes=()=>({table:shape('table'),keyboard:shape('keyboard')});
  const observeMotion=observer=>{motionObservers.add(observer);return()=>motionObservers.delete(observer);};
  return {getState,getOffset,getRestoreMotions,getCheckpoint,setOffset,flush,completeRestore,canAdjustHeight,reset,nudge,shape,solids,motionSolids,comfortSolids,obstacles,physicsShapes,observeMotion};
}

const pressed = button => button?.pressed===true||Number(button?.value)>0.55;
function aabbHit(origin,direction,bounds) {
  let enter=-Infinity,leave=Infinity;
  for(const [axis,min,max] of [[0,bounds.minX,bounds.maxX],[1,bounds.minY,bounds.maxY],[2,bounds.minZ,bounds.maxZ]]) {
    const speed=direction[axis];
    if(Math.abs(speed)<1e-7){if(origin[axis]<min||origin[axis]>max)return null;continue;}
    const t0=(min-origin[axis])/speed,t1=(max-origin[axis])/speed;
    enter=Math.max(enter,Math.min(t0,t1));leave=Math.min(leave,Math.max(t0,t1));
  }
  return leave>=Math.max(0,enter)&&enter<=3.5?Math.max(0,enter):null;
}
export function furnitureGrabTarget(origin,direction,furniture) {
  if(!finite(origin)||!finite(direction))return null;
  const matches=targets.flatMap(id=>{
    const s=furniture.shape(id),rim=id==='display'?s.top-s.bottom:id==='table'?0.14:0.18;
    const edge={
      minX:s.center[0]-s.halfWidth-0.035,maxX:s.center[0]+s.halfWidth+0.035,
      minY:s.top-rim,maxY:s.top+0.08,
      minZ:s.center[2]-s.halfDepth-0.055,maxZ:s.center[2]+s.halfDepth+0.055,
    };
    const distance=aabbHit(origin,direction,edge);
    return distance===null?[]:[{id,distance}];
  });
  return matches.sort((a,b)=>a.distance-b.distance)[0]??null;
}

// Direct Quest grip is allowed on the physical body, not only a narrow ray edge.
export function furnitureGripTarget(point,furniture) {
  if(!finite(point)||!furniture)return null;
  const matches=targets.flatMap(id=>{
    const s=furniture.shape(id);
    const min=[s.center[0]-s.halfWidth,s.bottom,s.center[2]-s.halfDepth];
    const max=[s.center[0]+s.halfWidth,s.top,s.center[2]+s.halfDepth];
    const gap=point.map((v,i)=>Math.max(min[i]-v,0,v-max[i]));
    const distance=Math.hypot(...gap);
    return distance<=0.19?[{id,distance,near:true}]:[];
  });
  return matches.sort((a,b)=>a.distance-b.distance)[0]??null;
}

// Physics-inspired bounded follower: heavy plastic furniture visibly lags a held
// controller and settles when released. Not an external-force/haptic simulation.
export function furnitureFollow(current,target,massKg,seconds) {
  if(!finite(current)||!finite(target)||!Number.isFinite(seconds)||seconds<=0)return finite(current)?[...current]:[0,0,0];
  const tau=0.085+Math.sqrt(Math.max(1,massKg))*0.065;
  const fraction=1-Math.exp(-Math.min(0.05,seconds)/tau);
  return current.map((value,i)=>value+(target[i]-value)*fraction);
}

export function createHolodeckFurnitureInteraction({furniture,cubeScene=null}={}) {
  const buttons=new Map(),ids=new WeakMap();let serial=0,hold=null,lastTime=null;
  const capturedSources=new Set();
  const isHolding=()=>Boolean(hold);
  function release(){if(hold){furniture?.flush({restTable:restsOnFloor(hold.id)});hold=null;}capturedSources.clear();}
  function stop(){release();buttons.clear();lastTime=null;}
  function update({time,frame,referenceSpace,pose,navigation,gamepads=[],visible=true,blockedSources=new Set()}={}) {
    if(!furniture)return capturedSources;
    const dt=lastTime===null?0:(time-lastTime)/1000;lastTime=time;
    if(!visible||!Number.isFinite(time)||dt<0||dt>0.25||!trackedPose(pose,navigation)){stop();return capturedSources;}
    const hands=[];
    for(const source of frame?.session?.inputSources??[]) {
      if(blockedSources.has(source)||source.targetRayMode!=='tracked-pointer'
        ||source.gamepad?.mapping!=='xr-standard'||source.gamepad.connected===false)continue;
      let grip,ray;
      try{
        grip=source.gripSpace?trackedPose(frame.getPose(source.gripSpace,referenceSpace),navigation):null;
        ray=trackedPose(frame.getPose(source.targetRaySpace,referenceSpace),navigation);
      }catch{}
      if(!ray||!grip)continue;
      if(!ids.has(source))ids.set(source,'quest:'+ ++serial);
      hands.push({id:ids.get(source),source,kind:'quest',grip,ray,down:pressed(source.gamepad.buttons?.[1])});
    }
    const head=trackedPose(pose,navigation);
    if(head)for(const pad of gamepads)if(pad?.mapping==='standard'&&pad.connected!==false&&pad.axes?.length>=4)
      hands.push({id:'xbox:'+pad.index+':'+(pad.id||''),kind:'xbox',ray:head,grip:head,
        down:pressed(pad.buttons?.[4]),axes:[pad.axes[0],pad.axes[1]]});
    const live=new Set(hands.map(x=>x.id));
    if(hold&&!live.has(hold.handId))release();
    for(const id of buttons.keys())if(!live.has(id))buttons.delete(id);
    for(const hand of hands) {
      const last=buttons.get(hand.id)??hand.down;
      const forward=rotate3([0,0,-1],hand.ray.orientation);
      const nearby=hand.kind==='quest'?furnitureGripTarget(hand.grip.position,furniture):null;
      const target=nearby??furnitureGrabTarget(hand.ray.position,forward,furniture);
      const tableSolids=cubeTableSolids(furniture);
      const cubeInWay=Boolean(target)&&(cubeScene?.getStates?.().some(cube=>{
        const intent={kind:hand.kind,position:hand.grip.position,rayOrigin:hand.ray.position,forward};
        if(cube.heldBy||!cubeTargeted(intent,cube,tableSolids))return false;
        // The existing direct cube grip has priority over the larger table rim.
        // Other furniture and unrelated direct grips retain their prior ownership.
        if(target.id==='table'&&cubeDirectGripTargeted(intent,cube,tableSolids))return true;
        if(nearby)return false;
        const delta=subtract3(cube.position,hand.ray.position);
        const along=delta.reduce((v,x,i)=>v+x*forward[i],0);
        if(along<0)return false;
        if(along<target.distance-0.02)return true;
        if(target.id!=='table'||hand.kind!=='quest')return false;
        const hit=firstTableRayHit(hand.ray.position,forward,tableSolids);
        return hit!==null&&along<hit-0.02;
      })??false);
      if(!hold&&hand.down&&!last&&target&&!cubeInWay) {
        hold={id:target.id,handId:hand.id,source:hand.source??null,
          handStart:[...hand.grip.position],offsetStart:furniture.getOffset(target.id),
          target:furniture.getOffset(target.id)};
        if(hand.source)capturedSources.add(hand.source);
      }
      if(hold?.handId===hand.id) {
        if(!hand.down){release();}
        else {
          if(hand.kind==='quest') hold.target=add3(hold.offsetStart,
            subtract3(hand.grip.position,hold.handStart));
          else {
            // Xbox LB + walking stick carries furniture with the operator.
            // Do not apply the same stick a second time as furniture velocity.
            hold.target=add3(hold.offsetStart,subtract3(hand.grip.position,hold.handStart));
          }
          furniture.setOffset(hold.id,furnitureFollow(furniture.getOffset(hold.id),
            hold.target,FURNITURE_MATERIALS[hold.id].massKg,dt));
        }
      }
      buttons.set(hand.id,hand.down);
    }
    return new Set(capturedSources);
  }
  return {update,stop,isHolding,getHeldId:()=>hold?.id??null,getCapturedSources:()=>new Set(capturedSources)};
}
