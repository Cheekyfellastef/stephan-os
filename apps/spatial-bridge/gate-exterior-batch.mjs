
import {planEye,relativePoint,apertureRectangles} from './oneill-pass-plan.mjs';
import {SPEC,REGIONS,createProceduralOneillOwner} from './procedural-oneill.mjs';
// One canonical planar aperture union; the authored dome is intentionally
// not included until a separately qualified GPU glass-silhouette path exists.
const expectedPlanar=[['left',0,-1],['right',0,1],['front',2,-1],['gate',2,1]];
export const habitatPlanarPanes=Object.freeze(expectedPlanar.map(([name,axis,sign])=>{
 const matches=apertureRectangles.filter(a=>a.name===name);
 if(matches.length!==1)throw Error('Habitat aperture identity mismatch');
 const a=matches[0];
 if(a.axis!==axis||a.sign!==sign||![a.plane,a.centre,a.half,a.low,a.high].every(Number.isFinite)||a.half<=0||a.high<=a.low)throw Error('Habitat aperture geometry mismatch');
 return Object.freeze({name,axis,sign,plane:a.plane,centre:a.centre,half:a.half,low:a.low,high:a.high});
}));
const [leftPane,rightPane,frontPane,gate]=habitatPlanarPanes;
export const gatePane=Object.freeze({plane:gate.plane,halfWidth:gate.half,low:gate.low,high:gate.high});
export function habitatPlanarOpening(eye,point){
 if(!Array.isArray(eye)||!Array.isArray(point)||eye.length!==3||point.length!==3||![...eye,...point].every(Number.isFinite))return null;
 const d=point.map((x,i)=>x-eye[i]);
 for(const a of habitatPlanarPanes){
  const axis=a.axis,lat=axis===0?2:0;
  if(a.sign*d[axis]<=0)continue;
  const ts=[a.plane-.04,a.plane+.04].map(p=>(p-eye[axis])/d[axis]);
  if(ts.every(t=>t>0&&t<1&&Math.abs(eye[lat]+t*d[lat]-a.centre)<=a.half&&eye[1]+t*d[1]>=a.low&&eye[1]+t*d[1]<=a.high))return a.name;
 }
 return null;
}
const V=`attribute vec3 p; uniform mat4 uProjection,uView; varying vec3 vRelative;
void main(){vRelative=p;gl_Position=uProjection*uView*vec4(p,1.0);}`;
const F=`precision highp float; varying vec3 vRelative; uniform vec3 uEye; uniform vec4 uPane;
uniform vec4 uLeft,uRight,uFront; uniform vec3 uUpper;
bool throughPane(float delta,float eyeAxis,float dLat,float eyeLat,float directionSign,vec4 pane,float high){
 if(directionSign*delta<=0.0)return false;
 float a=(pane.x-.04-eyeAxis)/delta,b=(pane.x+.04-eyeAxis)/delta;
 if(min(a,b)<=0.0||max(a,b)>=1.0)return false;
 float la=eyeLat+a*dLat,lb=eyeLat+b*dLat;
 float ya=uEye.y+a*vRelative.y,yb=uEye.y+b*vRelative.y;
 return abs(la-pane.y)<=pane.z&&abs(lb-pane.y)<=pane.z&&ya>=pane.w&&ya<=high&&yb>=pane.w&&yb<=high;
}
void main(){
 bool admitted=throughPane(vRelative.x,uEye.x,vRelative.z,uEye.z,-1.0,uLeft,uUpper.x)
  ||throughPane(vRelative.x,uEye.x,vRelative.z,uEye.z,1.0,uRight,uUpper.y)
  ||throughPane(vRelative.z,uEye.z,vRelative.x,uEye.x,-1.0,uFront,uUpper.z)
  ||throughPane(vRelative.z,uEye.z,vRelative.x,uEye.x,1.0,vec4(uPane.x,0.0,uPane.y,uPane.z),uPane.w);
 if(!admitted)discard;
 // Inert geometry colour, not final terrain art or a textured backdrop.
 float sky=clamp((uEye.y+vRelative.y)/6400.0,0.0,1.0);
 vec3 c=mix(vec3(.17,.28,.24),vec3(.37,.47,.58),sky);
 gl_FragColor=vec4(c,1.0);
}`;
// Validate the internally generated, bounded scene before any driver allocation.
// No externally supplied mesh, network resource, file or per-frame generation.
const R=SPEC.radiusM,L=SPEC.halfLengthM;
const relief=Object.freeze({'near-bank':{inner:2,angle:[-.018,.018],z:160},'transit-shoulder':{inner:1.8,angle:[.028,.037],z:600},'agricultural-arc':{inner:2,angle:[-.40,-.08],z:6400}});
export function validateProceduralOneillPositions(v){
 if(!(v instanceof Float32Array)||v.length!==SPEC.triangleCount*9||v.byteLength!==SPEC.positionsBytes)throw Error('Procedural geometry shape invalid');
 const eps=.004,angleEps=.000003;let seen=0;
 for(const region of REGIONS){
  if(region.startTriangle!==seen)throw Error('Procedural region sequence invalid');
  let loZ=Infinity,hiZ=-Infinity,loA=Infinity,hiA=-Infinity;
  for(let t=region.startTriangle;t<region.startTriangle+region.count;t++){
   const i=t*9,p=[v.subarray(i,i+3),v.subarray(i+3,i+6),v.subarray(i+6,i+9)];
   let centres=0;
   const f=relief[region.kind];
   for(const q of p){
    const [x,y,z]=q;
    if(![x,y,z].every(Number.isFinite)||Math.abs(x)>R+eps||y<0||y>2*R+eps||Math.abs(z)>L)throw Error('Procedural extent invalid');
    loZ=Math.min(loZ,z);hiZ=Math.max(hiZ,z);
    if(region.kind==='endcap'){
     const end=(t-region.startTriangle)<region.count/2?-L:L;
     if(z!==end)throw Error('Procedural endcap plane invalid');
     if(x===0&&y===R){centres++;continue;}
    }
    if(Math.abs(Math.hypot(x,R-y)-(R-(f?.inner??0)))>eps)throw Error('Procedural radius invalid');
    if(f){
     const angle=Math.atan2(x,R-y);
     if(angle<f.angle[0]-angleEps||angle>f.angle[1]+angleEps||Math.abs(z)>f.z)throw Error('Procedural relief bounds invalid');
     loA=Math.min(loA,angle);hiA=Math.max(hiA,angle);
    }
   }
   if(region.kind==='endcap'&&centres!==1)throw Error('Procedural endcap fan invalid');
   const [ax,ay,az]=p[0],[bx,by,bz]=p[1],[cx,cy,cz]=p[2];
   const ux=bx-ax,uy=by-ay,uz=bz-az,vx=cx-ax,vy=cy-ay,vz=cz-az;
   if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<=1e-6)throw Error('Procedural degenerate triangle');
  }
  const f=relief[region.kind];
  if(loZ!==-(f?.z??L)||hiZ!==(f?.z??L)||f&&(Math.abs(loA-f.angle[0])>angleEps||Math.abs(hiA-f.angle[1])>angleEps))throw Error('Procedural region endpoints invalid');
  seen+=region.count;
 }
 if(seen!==SPEC.triangleCount)throw Error('Procedural count invalid');
 return true;
}
export async function createGateExteriorBatch(gl,placement){
 // Placement must be supplied by the existing geometry owner; never choose a default.
 const t=placement?.worldTranslation, bounds=placement?.buildingEnvelope;
 if(!Array.isArray(t)||t.length!==3||!t.every(Number.isFinite)||!Array.isArray(bounds)||bounds.length!==2||!bounds.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||!bounds[0].every((v,i)=>v<bounds[1][i]))throw Error('Explicit geometry owner placement required');
 const translation=[...t], envelope=bounds.map(v=>[...v]);
 const anchor=[0,-11.2,0],ownerEnvelope=[[-15.2,-8.65,-15.2],[10.2,13.9,24.65]];
 if(!translation.every((x,i)=>x===anchor[i])||!envelope.every((r,i)=>r.every((x,j)=>x===ownerEnvelope[i][j])))throw Error('Unqualified surface anchor');
 const generated=createProceduralOneillOwner(),triangles=[];
 try{
  const v=generated.acquire();validateProceduralOneillPositions(v);
  for(let off=0;off<v.length;off+=9){
   const tri=Array.from({length:3},(_,i)=>Array.from({length:3},(_,k)=>v[off+3*i+k]+translation[k]));
   if(!tri.every(p=>p.every(Number.isFinite)))throw Error('Invalid transformed vertices');
   if([0,1,2].every(k=>Math.min(...tri.map(p=>p[k]))<=envelope[1][k]&&Math.max(...tri.map(p=>p[k]))>=envelope[0][k]))continue;
   triangles.push(tri);
  }
 }finally{generated.dispose();}
 if(triangles.length<1||triangles.length>SPEC.triangleCount)throw Error('Unqualified mesh extent');
 const ext=gl.getExtension('OES_vertex_array_object');
 if(!ext||!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision)throw Error('Independent VAO and fragment highp required');
 const positions=triangles.flat(), packed=new Float32Array(positions.length*3);
 const savedVAO=gl.getParameter(ext.VERTEX_ARRAY_BINDING_OES),savedArray=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
 let buffer,vao,program,shaders=[],disposed=false;
 const release=()=>{for(const s of shaders)gl.deleteShader(s);shaders=[];if(program)gl.deleteProgram(program);if(buffer)gl.deleteBuffer(buffer);if(vao)ext.deleteVertexArrayOES(vao);};
 let loc;
 try{
  program=gl.createProgram();if(!program)throw Error('shader program unavailable');
  for(const [type,source] of [[gl.VERTEX_SHADER,V],[gl.FRAGMENT_SHADER,F]]){
   const sh=gl.createShader(type);if(!sh)throw Error('shader allocation failed');shaders.push(sh);gl.shaderSource(sh,source);gl.compileShader(sh);
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Gate exterior shader compile failed');
   gl.attachShader(program,sh);
  }
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Gate exterior link failed');
  for(const s of shaders)gl.deleteShader(s);shaders=[];
  loc=Object.fromEntries(['uProjection','uView','uEye','uPane','uLeft','uRight','uFront','uUpper'].map(n=>[n,gl.getUniformLocation(program,n)]));
  const index=gl.getAttribLocation(program,'p');
  if(index<0||Object.values(loc).some(v=>v==null)||new Set(Object.values(loc)).size!==Object.keys(loc).length)throw Error('Gate exterior interface unavailable');
  vao=ext.createVertexArrayOES();buffer=gl.createBuffer();if(!vao||!buffer)throw Error('Gate exterior buffer unavailable');
  ext.bindVertexArrayOES(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,3,gl.FLOAT,false,0,0);
  if(gl.getError()!==gl.NO_ERROR)throw Error('Gate exterior initialisation failed');
 }catch(e){release();throw e;}finally{ext.bindVertexArrayOES(savedVAO);gl.bindBuffer(gl.ARRAY_BUFFER,savedArray);}
 function prepare(plan,projection,upload){
  if(disposed)throw Error('Gate exterior disposed');
  gl.useProgram(program);ext.bindVertexArrayOES(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
  gl.viewport(...plan.viewport);gl.enable(gl.SCISSOR_TEST);gl.scissor(...plan.viewport);
  if(upload){positions.forEach((p,i)=>packed.set(relativePoint(plan,p),3*i));gl.bufferData(gl.ARRAY_BUFFER,packed,gl.DYNAMIC_DRAW);}
  gl.uniformMatrix4fv(loc.uView,false,plan.relativeView);gl.uniformMatrix4fv(loc.uProjection,false,projection);gl.uniform3f(loc.uEye,...plan.eye);gl.uniform4f(loc.uPane,gatePane.plane,gatePane.halfWidth,gatePane.low,gatePane.high);
  for(const [name,pane] of [['uLeft',leftPane],['uRight',rightPane],['uFront',frontPane]])gl.uniform4f(loc[name],pane.plane,pane.centre,pane.half,pane.low);
  gl.uniform3f(loc.uUpper,leftPane.high,rightPane.high,frontPane.high);
  if(gl.getError()!==gl.NO_ERROR)throw Error('Gate exterior upload failed');
  gl.drawArrays(gl.TRIANGLES,0,positions.length);
  if(gl.getError()!==gl.NO_ERROR)throw Error('Gate exterior draw failed');
 }
 // Invoke after the caller's ordinary initial color+depth clear, before any room draw.
 // On exception caller must clear this eye color+depth before ordinary fallback.
 return Object.freeze({
  drawEye(view,projection,viewport,drawOpaque,drawGlass){
   if(typeof drawOpaque!=='function'||typeof drawGlass!=='function'||disposed)throw Error('Incomplete Gate draw callbacks');
   const plan=planEye(view,projection,viewport);
   const state={program:gl.getParameter(gl.CURRENT_PROGRAM),vao:gl.getParameter(ext.VERTEX_ARRAY_BINDING_OES),array:gl.getParameter(gl.ARRAY_BUFFER_BINDING),viewport:gl.getParameter(gl.VIEWPORT),scissor:gl.getParameter(gl.SCISSOR_BOX),depthMask:gl.getParameter(gl.DEPTH_WRITEMASK),depthFunc:gl.getParameter(gl.DEPTH_FUNC),depthClear:gl.getParameter(gl.DEPTH_CLEAR_VALUE),enabled:[gl.DEPTH_TEST,gl.BLEND,gl.CULL_FACE,gl.SCISSOR_TEST].map(cap=>[cap,gl.isEnabled(cap)])};
   if(!Array.from(state.viewport).every((v,i)=>v===plan.viewport[i]))throw Error('Caller must select exact eye viewport first');
   function restore(){gl.useProgram(state.program);ext.bindVertexArrayOES(state.vao);gl.bindBuffer(gl.ARRAY_BUFFER,state.array);gl.viewport(...state.viewport);gl.scissor(...state.scissor);gl.depthMask(state.depthMask);gl.depthFunc(state.depthFunc);gl.clearDepth(state.depthClear);for(const [cap,on] of state.enabled)(on?gl.enable:gl.disable).call(gl,cap);}
   try{
    // Each eye must own clear boundaries, even with side-by-side XR framebuffer.
    gl.enable(gl.SCISSOR_TEST);gl.scissor(...plan.viewport);gl.depthMask(true);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);
    prepare(plan,plan.farProjection,true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    prepare(plan,plan.nearProjection,false);
   }finally{restore();}
   // Near exterior's depth remains. Ordinary callbacks must not clear depth or draw the
   // obsolete axial window picture/filler. Glass must be last, ordinary blending/depth rules.
   drawOpaque(plan);drawGlass(plan);
   return plan;
  },
  dispose(){if(!disposed){disposed=true;release();}}
 });
}
