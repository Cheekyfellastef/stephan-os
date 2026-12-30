
import {ONEILL_CYLINDER_VIEWPORTS as VP} from './holodeck-layout-v1.mjs';
import {GATE_WINDOW} from './holodeck-gate-room-v1.mjs';
import {createExpandedLivingDomePreview} from './living-deck-expanded-dome-preview.mjs';
const finite=(a,n)=>a?.length===n&&Array.from(a).every(Number.isFinite);
export function planEye(view,projection,viewport){
 if(!finite(view,16)||!finite(projection,16)||!finite(viewport,4)||!viewport.every(Number.isSafeInteger)||viewport[0]<0||viewport[1]<0||viewport[2]<=0||viewport[3]<=0)throw RangeError('Invalid eye');
 const rows=[[view[0],view[4],view[8]],[view[1],view[5],view[9]],[view[2],view[6],view[10]]];
 if([3,7,11].some(i=>Math.abs(view[i])>1e-6)||Math.abs(view[15]-1)>1e-6||rows.some((a,i)=>Math.abs(Math.hypot(...a)-1)>1e-5||rows.some((b,j)=>i!==j&&Math.abs(a.reduce((sum,v,k)=>sum+v*b[k],0))>1e-5)))throw RangeError('Non-rigid eye pose');
 const p=Array.from(projection);
 if(p[11]!==-1||p[15]!==0||p[0]<=0||p[5]<=0||[1,2,3,4,6,7,12,13].some(i=>p[i]!==0))throw RangeError('Unsupported perspective');
 const near=p[14]/(p[10]-1), split=p[14]/(p[10]+1), far=40000;
 if(!(near>0&&split>near&&split<far/2))throw RangeError('Unknown finite room depth range');
 const eye=[-view[0]*view[12]-view[1]*view[13]-view[2]*view[14],-view[4]*view[12]-view[5]*view[13]-view[6]*view[14],-view[8]*view[12]-view[9]*view[13]-view[10]*view[14]];
 const relativeView=Array.from(view);relativeView[12]=relativeView[13]=relativeView[14]=0;
 const farProjection=p.slice();farProjection[10]=-(far+split)/(far-split);farProjection[14]=-2*far*split/(far-split);
 return {eye,near,split,far,relativeView,nearProjection:p,farProjection,viewport:[...viewport],
 passes:['clear-eye-color-depth','far-aperture-mesh-own-depth','clear-eye-depth-only','near-aperture-exterior-and-local-opaque-shared-depth','ordinary-transparent-glass-after-local-depth'],
 require:['scissored per-eye clears','exclude exact obsolete picture/window-filler primitives only','near exterior shares local depth','ordinary near passes unmodified except obsolete exterior replacement','restore all GL state before normal drawing']};
}
export function relativePoint(plan,point){if(!finite(point,3))throw RangeError('Invalid point');return point.map((v,i)=>Math.fround(v-plan.eye[i]));}
export const apertureRectangles=[VP.left,VP.right,VP.center].map((p,i)=>({name:['left','right','front'][i],axis:i===2?2:0,sign:i===1?1:-1,plane:p.position[i===2?2:0],centre:p.position[i===2?0:2],half:p.size[2]/2,low:p.position[1]-p.size[1]/2,high:p.position[1]+p.size[1]/2})).concat({name:'gate',axis:2,sign:1,plane:24.34,centre:0,half:GATE_WINDOW.halfWidth,low:GATE_WINDOW.sill,high:GATE_WINDOW.head});
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const aim=(a,b)=>{const d=sub(b,a),l=Math.hypot(...d);return d.map(v=>v/l)};
export function hitTriangle(o,d,vs){
 const [a,b,c]=vs,e=sub(b,a),f=sub(c,a),p=cross(d,f),det=dot(e,p);
 if(Math.abs(det)<1e-8)return Infinity;
 const q=sub(o,a),u=dot(q,p)/det,r=cross(q,e),v=dot(d,r)/det,t=dot(f,r)/det;
 return u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8&&t>1e-8?t:Infinity;
}
const dome=createExpandedLivingDomePreview();
export function opening(eye,d){
 const hits=[];
 for(const a of apertureRectangles){
  if(a.sign*d[a.axis]<=1e-8)continue;
  const t=[a.plane-.04,a.plane+.04].map(p=>(p-eye[a.axis])/d[a.axis]);
  if(t.every(x=>{const lateral=eye[a.axis===0?2:0]+x*d[a.axis===0?2:0],y=eye[1]+x*d[1];return x>0&&Math.abs(lateral-a.centre)<=a.half&&y>=a.low&&y<=a.high;}))hits.push({name:a.name,t:Math.max(...t)});
 }
 // Dome first surface must be authored glass, not opaque end fan.
 if(eye[1]>4.2){
  let t=Infinity,index=-1;
  dome.roof.forEach((tri,i)=>{const h=hitTriangle(eye,d,tri);if(h<t){t=h;index=i;}});
  if(index>=0&&index<dome.glassPanelCount)hits.push({name:'dome',t});
 }
 return hits.sort((a,b)=>a.t-b.t)[0]??null;
}
export function exteriorTriangles(raw){
 const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);if(raw.byteLength%36)throw Error('Bad mesh');
 const result=[],min=[-10.1,-.1,-15.1],max=[10.1,13.9,24.55];
 for(let off=0;off<raw.byteLength;off+=36){
  const tri=Array.from({length:3},(_,i)=>Array.from({length:3},(_,k)=>view.getFloat32(off+12*i+4*k,true)));
  if(!tri.every(v=>finite(v,3)))throw Error('Bad geometry');
  if([0,1,2].every(i=>Math.min(...tri.map(p=>p[i]))<=max[i]&&Math.max(...tri.map(p=>p[i]))>=min[i]))continue;
  result.push(tri);
 }return result;
}
export function rayPlan(plan,d,mesh,localOpaqueDepth=Infinity){
 const gate=opening(plan.eye,d);
 if(!gate)return {surface:'blocked'};
 let depth=Infinity;
 for(const tri of mesh){const h=hitTriangle(plan.eye,d,tri);if(h>gate.t&&h<depth)depth=h;}
 if(!Number.isFinite(depth))return {surface:'empty'};
 const forward=-dot([plan.relativeView[2],plan.relativeView[6],plan.relativeView[10]],d),z=depth*forward;
 if(z<plan.near||z>plan.far||forward<=0)return {surface:'clipped'};
 const result={surface:localOpaqueDepth>=plan.near&&localOpaqueDepth<=plan.split&&localOpaqueDepth<z?'local':'exterior',z,pass:z<=plan.split?'near-shared':'far-own',opening:gate.name};
 return result;
}
