
import {planEye,relativePoint} from './oneill-pass-plan.mjs';
// Exact source Gate aperture: local z=-15.89; +8.45 world offset, yaw 180 => z=24.34.
export const gatePane=Object.freeze({plane:24.34,halfWidth:6.4,low:.54,high:3.04});
const V=`attribute vec3 p; uniform mat4 uProjection,uView; varying vec3 vRelative;
void main(){vRelative=p;gl_Position=uProjection*uView*vec4(p,1.0);}`;
const F=`precision highp float; varying vec3 vRelative;uniform vec3 uEye;uniform vec4 uPane;
void main(){
 if(vRelative.z<=0.0)discard;
 float a=(uPane.x-.04-uEye.z)/vRelative.z,b=(uPane.x+.04-uEye.z)/vRelative.z;
 if(a<=0.0||b>=1.0)discard;
 vec3 q=uEye+a*vRelative,r=uEye+b*vRelative;
 if(abs(q.x)>uPane.y||abs(r.x)>uPane.y||q.y<uPane.z||q.y>uPane.w||r.y<uPane.z||r.y>uPane.w)discard;
 // Inert geometry colour, not final terrain art or a textured backdrop.
 float sky=clamp((uEye.y+vRelative.y)/6400.0,0.0,1.0);
 vec3 c=mix(vec3(.17,.28,.24),vec3(.37,.47,.58),sky);
 gl_FragColor=vec4(c,1.0);
}`;
export async function createGateExteriorBatch(gl,raw,placement){
 // Placement must be supplied by the existing geometry owner; never choose a default.
 const t=placement?.worldTranslation, bounds=placement?.buildingEnvelope;
 if(!Array.isArray(t)||t.length!==3||!t.every(Number.isFinite)||!Array.isArray(bounds)||bounds.length!==2||!bounds.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||!bounds[0].every((v,i)=>v<bounds[1][i]))throw Error('Explicit geometry owner placement required');
 const translation=[...t], envelope=bounds.map(v=>[...v]);
 const anchor=[0,-11.2,0],ownerEnvelope=[[-15.2,-8.65,-15.2],[10.2,13.9,24.65]];
 if(!translation.every((x,i)=>x===anchor[i])||!envelope.every((r,i)=>r.every((x,j)=>x===ownerEnvelope[i][j])))throw Error('Unqualified surface anchor');
 if(!(raw instanceof Uint8Array)||raw.length!==467136)throw Error('Unqualified raw mesh');
 const original=Uint8Array.from(raw),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',original)),x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!=='f3d0b6598faba4211f04ecaac347948dab3a7dbab2d382453699acc752aeb665')throw Error('Unqualified mesh digest');
 const ext=gl.getExtension('OES_vertex_array_object');
 if(!ext||!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision)throw Error('Independent VAO and fragment highp required');
 const view=new DataView(original.buffer),triangles=[];
 for(let off=0;off<original.byteLength;off+=36){
  const tri=Array.from({length:3},(_,i)=>Array.from({length:3},(_,k)=>view.getFloat32(off+12*i+4*k,true)+translation[k]));
  if(!tri.every(v=>v.every(Number.isFinite)))throw Error('Invalid transformed vertices');
  if([0,1,2].every(k=>Math.min(...tri.map(p=>p[k]))<=envelope[1][k]&&Math.max(...tri.map(p=>p[k]))>=envelope[0][k]))continue;
  triangles.push(tri);
 }
 if(triangles.length<1||triangles.length>12976)throw Error('Unqualified mesh extent');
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
  loc=Object.fromEntries(['uProjection','uView','uEye','uPane'].map(n=>[n,gl.getUniformLocation(program,n)]));
  const index=gl.getAttribLocation(program,'p');
  if(index<0||Object.values(loc).some(v=>v==null)||new Set(Object.values(loc)).size!==4)throw Error('Gate exterior interface unavailable');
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
