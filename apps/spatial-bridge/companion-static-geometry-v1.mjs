import {createHolodeck3DCompanionsScene} from './tools/companion-offline-preview/holodeck-companions-3d-v1.mjs';
import {loadSelectedModels} from './tools/companion-offline-preview/model-admission.mjs';
import {HOLODECK_ROOM,HOLODECK_OBSTACLES} from './holodeck-layout-v1.mjs';
const MAX_VERTICES=180000,MAX_BYTES=16*1024*1024;
// Reuse the reviewed renderer's actual transformed, authored indexed draw at a
// fixed pose. This CPU-only sink never contacts a real GL context or a network.
function createStaticDrawSink(){
 const gl={ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,FLOAT:3,TRIANGLES:4,UNSIGNED_SHORT:5,STATIC_DRAW:6,DYNAMIC_DRAW:7,NO_ERROR:0};
 const data=new Map(),bound=new Map(),attrs=new Map(),enabled=new Set(),constant=new Map(),draws=[];let allocated=0,deleted=0,bytes=0,vertices=0;
 gl.getError=()=>0;gl.createBuffer=()=>{const h={};data.set(h,null);allocated++;return h;};
 gl.deleteBuffer=h=>{if(!data.has(h))throw Error('unknown/deleted sink buffer');bytes-=data.get(h)?.byteLength??0;data.delete(h);deleted++;};
 gl.bindBuffer=(target,h)=>{if(h!==null&&!data.has(h))throw Error('unknown sink buffer');bound.set(target,h);};
 gl.bufferData=(target,value)=>{const h=bound.get(target);if(!h||!ArrayBuffer.isView(value)||value.byteLength>MAX_BYTES)throw Error('invalid sink upload');const copied=value.slice();bytes+=(copied.byteLength-(data.get(h)?.byteLength??0));if(bytes>MAX_BYTES)throw Error('sink memory cap');data.set(h,copied);};
 gl.enableVertexAttribArray=i=>enabled.add(i);gl.disableVertexAttribArray=i=>enabled.delete(i);
 gl.vertexAttribPointer=(i,size,type,normalized,stride,offset)=>{if(type!==gl.FLOAT||size!==3||normalized||stride||offset)throw Error('unsupported draw attribute');attrs.set(i,bound.get(gl.ARRAY_BUFFER));};
 gl.vertexAttrib3f=(i,x,y,z)=>constant.set(i,[x,y,z]);gl.vertexAttrib1f=(i,x)=>constant.set(i,[x]);
 const vec=(i,index)=>{if(!enabled.has(i)){const v=constant.get(i);if(!v)throw Error('missing constant');return v;}const a=data.get(attrs.get(i));if(!a||index*3+2>=a.length)throw Error('out of range vertex');return [a[index*3],a[index*3+1],a[index*3+2]];};
 function draw(mode,indices){if(mode!==gl.TRIANGLES||indices.length%3||vertices+indices.length>MAX_VERTICES)throw Error('invalid/capped triangle draw');const pos=[],norm=[],color=[],emission=[];for(const i of indices){if(!Number.isInteger(i)||i<0)throw Error('invalid index');pos.push(...vec(0,i));color.push(...vec(1,i));norm.push(...vec(2,i));emission.push(...vec(3,i));}if(![pos,norm,color,emission].every(a=>a.every(Number.isFinite)))throw Error('nonfinite GLB vertex');draws.push({pos,norm,color,emission});vertices+=indices.length;}
 gl.drawElements=(m,count,t,offset)=>{const a=data.get(bound.get(gl.ELEMENT_ARRAY_BUFFER));if(t!==gl.UNSIGNED_SHORT||offset!==0||!(a instanceof Uint16Array)||count!==a.length)throw Error('invalid index buffer');draw(m,a);};
 gl.drawArrays=(m,first,count)=>{if(first!==0||count<0||count>MAX_VERTICES)throw Error('invalid array draw');draw(m,Array.from({length:count},(_,i)=>i));};
 return {gl,draws,stats:()=>({allocated,deleted,remaining:data.size,bytes,vertices})};
}
export async function bakeSelectedCompanionGeometry(files,{current=()=>true,digest}={}){
 const loadBytes=await loadSelectedModels(files,{current,digest});if(!current())throw Error('selection superseded');
 const sink=createStaticDrawSink(),scene=createHolodeck3DCompanionsScene({gl:sink.gl,loadBytes,floorPlacement:'rear-wall-floor',includeOpenClawLobster:true,lobsterReducedMotion:true});
 let frame;try{await scene.loadAllCompanions();if(!current())throw Error('selection superseded');const names=scene.getState().loaded;if(['pylon','stackyGold','openClawLobster'].some(n=>!names.includes(n)))throw Error('originals incomplete');frame=scene.draw(null,null,420,[0,0,0],{posAttrib:0,colorAttrib:1,normalAttrib:2,emissionAttrib:3});if(frame.companionStates.length!==3||frame.companionStates.some(s=>!s.submitted))throw Error('incomplete draw');}finally{scene.dispose();}
 if(!current())throw Error('selection superseded');const stats=sink.stats();if(stats.remaining||stats.bytes||stats.allocated!==stats.deleted)throw Error('sink disposal incomplete');
 const sizes={solidPositions:stats.vertices*3,normals:stats.vertices*3,solidColors:stats.vertices*3,emissions:stats.vertices,texCoords:stats.vertices*2};const geometry=Object.fromEntries(Object.entries(sizes).map(([k,n])=>[k,new Float32Array(n)]));const groups=[];let start=0,drawIndex=0;
 for(const state of frame.companionStates){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],begin=start;for(let j=0;j<state.submitted;j++){const part=sink.draws[drawIndex++],n=part.pos.length/3;geometry.solidPositions.set(part.pos,start*3);geometry.normals.set(part.norm,start*3);geometry.solidColors.set(part.color,start*3);geometry.emissions.set(part.emission,start);for(let k=0;k<part.pos.length;k++){const axis=k%3;min[axis]=Math.min(min[axis],part.pos[k]);max[axis]=Math.max(max[axis],part.pos[k]);}start+=n;}groups.push({id:state.name,first:begin,count:start-begin,min,max});}
 if(start!==stats.vertices||drawIndex!==sink.draws.length)throw Error('draw coverage incomplete');
 // The legacy offline Stacky pedestal anchor is unsupported in the normal
 // room. Translate that complete model to the actual floor, preserving every
 // primitive, color, normal, transform and original GLB byte.
 for(const group of groups){if(group.id==='stackyGold'){const dy=-group.min[1];for(let i=group.first;i<group.first+group.count;i++)geometry.solidPositions[i*3+1]+=dy;group.max[1]+=dy;group.min[1]=0;}}
 const overlaps=(a,b)=>a.min[0]<b.max[0]&&a.max[0]>b.min[0]&&a.min[1]<b.max[1]&&a.max[1]>b.min[1]&&a.min[2]<b.max[2]&&a.max[2]>b.min[2];
 for(const a of groups){if(a.min[0]<-HOLODECK_ROOM.halfWidth||a.max[0]>HOLODECK_ROOM.halfWidth||a.min[2]<HOLODECK_ROOM.frontZ||a.max[2]>=HOLODECK_ROOM.backZ||Math.abs(a.min[1])>1e-5||a.max[1]>HOLODECK_ROOM.height)throw Error('companion outside floor placement');if(HOLODECK_OBSTACLES.some(o=>a.min[0]<o.maxX&&a.max[0]>o.minX&&a.min[2]<o.maxZ&&a.max[2]>o.minZ))throw Error('companion overlaps existing furniture');}
 if(groups.some((a,i)=>groups.slice(i+1).some(b=>overlaps(a,b))))throw Error('companion overlap');
 return {geometry,groups,stats};
}
const companionGroupNames=Object.freeze(['pylon','stackyGold','openClawLobster']);
const furnitureObstacleIds=Object.freeze(['furniture:table','furniture:keyboard','furniture:display']);
const finiteTriplet=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const intersects=(a,b)=>[0,1,2].every(i=>a.min[i]<b.max[i]&&a.max[i]>b.min[i]);
// Only the current page's already accepted Show result may be supplied here.
// A transfer owns no File, loader, persistent store or new selection.
export function readAcceptedCompanionGeometry({current,accepted,obstacles}={}){
 try{
  if(current?.()!==true)return null;
  const result=accepted?.(),geometry=result?.geometry,groups=result?.groups;
  if(!geometry||!Array.isArray(groups)||groups.length!==3||new Set(groups.map(g=>g?.id)).size!==3||companionGroupNames.some(id=>!groups.some(g=>g?.id===id)))return null;
  const n=geometry.solidPositions?.length/3;
  if(!(geometry.solidPositions instanceof Float32Array)||!Number.isInteger(n)||n<9||n>MAX_VERTICES||n%3)return null;
  let end=0;
  for(const g of groups){
   if(g.first!==end||!Number.isInteger(g.count)||g.count<3||g.count%3||!finiteTriplet(g.min)||!finiteTriplet(g.max)||g.min.some((v,i)=>v>g.max[i]))return null;
   if(g.min[0]<-HOLODECK_ROOM.halfWidth||g.max[0]>HOLODECK_ROOM.halfWidth||g.min[2]<HOLODECK_ROOM.frontZ||g.max[2]>=HOLODECK_ROOM.backZ||Math.abs(g.min[1])>1e-5||g.max[1]>HOLODECK_ROOM.height||HOLODECK_OBSTACLES.some(o=>g.min[0]<o.maxX&&g.max[0]>o.minX&&g.min[2]<o.maxZ&&g.max[2]>o.minZ))return null;
   end+=g.count;
  }
  if(end!==n||groups.some((g,i)=>groups.slice(i+1).some(other=>intersects(g,other))))return null;
  const raw=obstacles?.();
  if(!Array.isArray(raw)||raw.length!==3||new Set(raw.map(o=>o?.id)).size!==3||furnitureObstacleIds.some(id=>!raw.some(o=>o?.id===id)))return null;
  const boxes=raw.map(o=>({min:[o.minX,o.minY,o.minZ],max:[o.maxX,o.maxY,o.maxZ]}));
  if(boxes.some(b=>!finiteTriplet(b.min)||!finiteTriplet(b.max)||b.min.some((v,i)=>v>=b.max[i]))||groups.some(g=>boxes.some(b=>intersects(g,b))))return null;
  if(current?.()!==true||accepted?.()!==result)return null;
  return geometry;
 }catch{return null;}
}
