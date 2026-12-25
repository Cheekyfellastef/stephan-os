import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHolodeckRoomGeometry, createHolodeckRoomRenderer } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { HOLODECK_ROOM, HOLODECK_TABLE, HOLODECK_CUBE, HOLODECK_OBSTACLES, HOLODECK_BODY_RADIUS, ONEILL_CYLINDER_VIEWPORTS } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { resolveHolodeckMovement } from '../apps/spatial-bridge/holodeck-collision-v1.mjs';
import { createHolodeckLocomotion, sampleHolodeckControls } from '../apps/spatial-bridge/holodeck-locomotion-v1.mjs';
const close = (a,b) => assert.ok(Math.abs(a-b)<0.001, `${a} != ${b}`);
const obstacle = { id:'test', minX:-0.5, maxX:0.5, minZ:-2, maxZ:-1 };
const pose = (x=0,z=0) => ({transform:{position:{x,y:1.7,z},orientation:{x:0,y:0,z:0,w:1}}});
const expandedInside = (p,b) => p.x>b.minX-HOLODECK_BODY_RADIUS+1e-7
  && p.x<b.maxX+HOLODECK_BODY_RADIUS-1e-7 && p.z>b.minZ-HOLODECK_BODY_RADIUS+1e-7
  && p.z<b.maxZ+HOLODECK_BODY_RADIUS-1e-7;

function createTrackedGl() {
  const calls=[],resources={buffers:[],textures:[]};
  const gl={drawingBufferWidth:800,drawingBufferHeight:400};
  for (const key of ['VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER',
    'STATIC_DRAW','DYNAMIC_DRAW','DEPTH_TEST','LEQUAL','BLEND','CULL_FACE','SCISSOR_TEST','FRAMEBUFFER','FLOAT',
    'TRIANGLES','LINES','FRONT','BACK','SRC_ALPHA','ONE_MINUS_SRC_ALPHA','TEXTURE_2D','TEXTURE_WRAP_S',
    'TEXTURE_WRAP_T','CLAMP_TO_EDGE','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','LINEAR','RGBA','UNSIGNED_BYTE','TEXTURE0']) gl[key]=key;
  gl.COLOR_BUFFER_BIT=1;gl.DEPTH_BUFFER_BIT=2;
  gl.createShader=gl.createProgram=()=>({});
  gl.createBuffer=()=>{const handle={buffer:resources.buffers.length};resources.buffers.push(handle);return handle;};
  gl.createTexture=()=>{const handle={texture:resources.textures.length};resources.textures.push(handle);return handle;};
  gl.getShaderParameter=gl.getProgramParameter=()=>true;
  gl.getAttribLocation=(_p,name)=>name;gl.getUniformLocation=(_p,name)=>name;
  const record=(key,args)=>calls.push([key,...args.map(v=>v instanceof Float32Array?Array.from(v):v)]);
  for (const key of ['shaderSource','compileShader','deleteShader','attachShader','linkProgram','deleteProgram',
    'vertexAttrib1f','vertexAttrib2f','vertexAttrib3f','bindFramebuffer','enable','depthFunc','depthMask','disable',
    'clearColor','clear','useProgram','uniformMatrix4fv','uniform1f','blendFunc','cullFace','viewport',
    'deleteBuffer','bindTexture','texParameteri','texImage2D','activeTexture','deleteTexture'])
    gl[key]=(...args)=>record(key,args);
  let boundBuffer,useTexture=0;
  const sizes=new Map(),enabled=new Set(),attributes=new Map(),uniforms=new Map();
  for (const [key,size] of [['uniform2f',2],['uniform3f',3],['uniform4f',4]]) {
    gl[key]=(location,...values)=>{
      assert.equal(values.length,size);
      assert.ok(values.every(Number.isFinite),`${location}: non-finite uniform`);
      uniforms.set(location,values);record(key,[location,...values]);
    };
  }
  gl.bindBuffer=(target,handle)=>{boundBuffer=handle;record('bindBuffer',[target,handle]);};
  gl.bufferData=(target,data,usage)=>{sizes.set(boundBuffer,data.byteLength);record('bufferData',[target,data,usage]);};
  gl.enableVertexAttribArray=location=>{enabled.add(location);record('enableVertexAttribArray',[location]);};
  gl.disableVertexAttribArray=location=>{enabled.delete(location);record('disableVertexAttribArray',[location]);};
  gl.vertexAttribPointer=(location,size,type,normalized,stride,offset)=>{
    assert.equal(type,location==='aMaterialClass'?gl.UNSIGNED_BYTE:gl.FLOAT);
    if(location==='aMaterialClass'){assert.equal(size,1);assert.equal(normalized,false);}
    attributes.set(location,{buffer:boundBuffer,size,stride,offset,componentBytes:type===gl.UNSIGNED_BYTE?1:4});
    record('vertexAttribPointer',[location,size,type,normalized,stride,offset]);
  };
  gl.uniform1i=(location,value)=>{if(location==='uUseTexture')useTexture=value;record('uniform1i',[location,value]);};
  gl.drawArrays=(primitive,first,count)=>{
    for(const location of enabled) {
      const attribute=attributes.get(location);
      assert.ok(attribute,`${location}: enabled attribute has no buffer binding`);
      const {buffer,size,stride,offset,componentBytes}=attribute;
      const required=count===0?0:offset+(first+count-1)*(stride||size*componentBytes)+size*componentBytes;
      assert.ok(sizes.get(buffer)>=required,
        `${primitive} ${location}: ${sizes.get(buffer)} bytes cannot cover ${first}+${count} vertices (${required} bytes)`);
    }
    const aperture=uniforms.get('uSideAperture');
    if(aperture?.[3]){
      const v=Object.values(ONEILL_CYLINDER_VIEWPORTS).find(v=>v.position.every((n,i)=>n===aperture[i]));
      assert.ok(v,'side aperture must identify an existing, physical window');
      assert.deepEqual(aperture,[...v.position,v.id==='oneill-center'?-2:Math.sign(v.position[0])]);
      assert.deepEqual(uniforms.get('uSideHalfSize'),[v.size[1]/2,v.size[2]/2]);
      assert.equal(primitive,gl.TRIANGLES);
      assert.ok(count>0,'a side aperture must draw real geometry');
      assert.equal(useTexture,0,'cylinder aperture draws must not sample the decorative texture');
      record('apertureDraw',[...aperture]);
    }
    if(primitive===gl.LINES) {
      assert.equal(aperture?.[3]??0,0,'clear aperture before room and object lines');
      assert.equal(enabled.has('aTexCoord'),false,'line vertices must not consume the solid UV buffer');
      assert.equal(useTexture,0,'line colors must not be sampled from the viewport image');
    }
    record('drawArrays',[primitive,first,count]);
  };
  return {gl,calls,resources};
}

test('solid furniture, lighting and collisions share the same scene dimensions', () => {
  const g=createHolodeckRoomGeometry();
  assert.equal(g.table,HOLODECK_TABLE);
  assert.equal(g.ideaCube,HOLODECK_CUBE);
  assert.equal(g.room,HOLODECK_ROOM);
  assert.equal(g.obstacles,HOLODECK_OBSTACLES);
  assert.ok(g.solidVertexCount>500);
  assert.equal(g.solidPositions.length,g.solidVertexCount*3);
  assert.equal(g.solidColors.length,g.solidPositions.length);
  assert.equal(g.normals.length,g.solidPositions.length);
  assert.equal(g.emissions.length,g.solidVertexCount);
  for (const array of [g.positions,g.colors,g.solidPositions,g.solidColors,g.normals,g.emissions])
    assert.ok(array.every(Number.isFinite));
  for (let i=0;i<g.normals.length;i+=3) close(Math.hypot(...g.normals.slice(i,i+3)),1);
  assert.ok(g.emissions.some(n=>n===1));
  assert.ok(HOLODECK_CUBE.center[1]-HOLODECK_CUBE.size/2>HOLODECK_TABLE.top);
});

test('all three cylinder windows use live geometry rather than a textured picture', () => {
  for(const keyboardTilt of [0,Math.PI/2]) {
    const g=createHolodeckRoomGeometry({keyboardTilt});
    assert.equal(g.texCoords.length,g.solidVertexCount*2);
    assert.ok(g.texCoords.every(v=>v===0));
    assert.ok(!g.emissions.some(v=>Math.abs(v-.4)<.00001));
    const {position:[x,y,z],size:[,height,width]}=ONEILL_CYLINDER_VIEWPORTS.center;
    assert.equal(width,1.6*HOLODECK_ROOM.halfWidth);
    assert.equal(x,0); assert.equal(height,2.8);
    const f=HOLODECK_ROOM.frontZ;
    // Every actual opaque wall triangle on the front plane must remain outside
    // the interior of the opening. Frame faces at other depths are allowed.
    for(let i=0;i<g.solidPositions.length;i+=9){
      const t=Array.from(g.solidPositions.slice(i,i+9));
      if(![t[2],t[5],t[8]].every(v=>Math.abs(v-f)<1e-5))continue;
      const left=Math.min(t[0],t[3],t[6]),right=Math.max(t[0],t[3],t[6]);
      const bottom=Math.min(t[1],t[4],t[7]),top=Math.max(t[1],t[4],t[7]);
      assert.ok(right<=x-width/2+1e-5 || left>=x+width/2-1e-5 ||
        top<=y-height/2+1e-5 || bottom>=y+height/2-1e-5);
    }
    for(let i=0;i<g.positions.length;i+=6){
      const a=Array.from(g.positions.slice(i,i+6));
      if(![a[2],a[5]].every(v=>Math.abs(v-(f+.008))<1e-5)) continue;
      assert.ok(Math.max(a[0],a[3])<=x-width/2+1e-5 || Math.min(a[0],a[3])>=x+width/2-1e-5 ||
        Math.max(a[1],a[4])<=y-height/2+1e-5 || Math.min(a[1],a[4])>=y+height/2-1e-5);
    }
  }
});

test('room draws without a texture still keep every enabled attribute within its buffer', () => {
  const {gl,calls,resources}=createTrackedGl();
  const renderer=createHolodeckRoomRenderer({gl});
  renderer.drawPreview();
  assert.ok(calls.some(call=>call[0]==='drawArrays'&&call[1]===gl.TRIANGLES));
  assert.ok(calls.some(call=>call[0]==='drawArrays'&&call[1]===gl.LINES));
  assert.equal(resources.textures.length,0);
  renderer.dispose();
  assert.deepEqual(new Set(calls.filter(call=>call[0]==='deleteBuffer').map(call=>call[1])),new Set(resources.buffers));
});

test('floor, ceiling and every wall have grid lines in both directions', () => {
  const g=createHolodeckRoomGeometry();
  const segments=[];
  for (let i=0;i<g.positions.length;i+=6) segments.push(Array.from(g.positions.slice(i,i+6)));
  for (const [axis,plane,axes] of [[1,0.008,[0,2]],[1,3.192,[0,2]],
    [2,HOLODECK_ROOM.backZ-0.008,[0,1]]]) {
    for (const direction of axes) assert.ok(segments.filter(s=>Math.abs(s[axis]-plane)<0.0001
      && Math.abs(s[axis+3]-plane)<0.0001 && Math.abs(s[direction]-s[direction+3])>2).length>=6,
    `missing grid axis ${direction} on plane ${axis}:${plane}`);
  }
});

test('side grid fully surrounds both apertures without crossing the opening', () => {
  const {positions}=createHolodeckRoomGeometry(), {height,frontZ,backZ}=HOLODECK_ROOM;
  const eps=.0001, near=(a,b)=>Math.abs(a-b)<eps;
  const intervals=(segments,d,fixed)=>{
    const other=d===1?2:1;
    return segments.filter(s=>near(s[other],fixed)&&near(s[other+3],fixed))
      .map(s=>[Math.min(s[d],s[d+3]),Math.max(s[d],s[d+3])])
      .filter(([start,end])=>end-start>eps).sort((a,b)=>a[0]-b[0]);
  };
  const check=(actual,expected)=>{
    assert.equal(actual.length,expected.length);
    for(let i=0;i<expected.length;i++) {
      close(actual[i][0],expected[i][0]);close(actual[i][1],expected[i][1]);
    }
  };
  for(const v of [ONEILL_CYLINDER_VIEWPORTS.left,ONEILL_CYLINDER_VIEWPORTS.right]) {
    const [x,y,z]=v.position,[,h,w]=v.size;
    const plane=x-Math.sign(x)*.008, y0=y-h/2,y1=y+h/2,z0=z-w/2,z1=z+w/2;
    const segments=[];
    for(let i=0;i<positions.length;i+=6){
      const s=Array.from(positions.slice(i,i+6));
      if (near(s[0],plane)&&near(s[3],plane)) segments.push(s);
    }
    for(let z=frontZ;z<=backZ;z+=.5) {
      check(intervals(segments,1,z),z>z0+eps&&z<z1-eps?[[0,y0],[y1,height]]:[[0,height]]);
    }
    for(let y=0;y<height;y+=.5) {
      check(intervals(segments,2,y),y>y0+eps&&y<y1-eps?[[frontZ,z0],[z1,backZ]]:[[frontZ,backZ]]);
    }
  }
});

test('swept collisions stop long movements at every side, including a thin cube', () => {
  for (const [p,d,axis,edge] of [
    [{x:0,z:0},{x:0,z:-5},'z',-0.72], [{x:0,z:-4},{x:0,z:4},'z',-2.28],
    [{x:-3,z:-1.5},{x:6,z:0},'x',-0.78], [{x:3,z:-1.5},{x:-6,z:0},'x',0.78],
  ]) {
    const result=resolveHolodeckMovement(p,d,{obstacles:[obstacle]});
    close(p[axis]+result[axis],edge);
    assert.equal(expandedInside({x:p.x+result.x,z:p.z+result.z},obstacle),false);
  }
  const cube={minX:-0.0285,maxX:0.0285,minZ:-2.2285,maxZ:-2.1715};
  const travel=resolveHolodeckMovement({x:0,z:0},{x:0,z:-5},{obstacles:[cube]});
  close(travel.z,cube.maxZ+HOLODECK_BODY_RADIUS);
});

test('diagonal contact slides along a face and can move away from a blocked edge', () => {
  const p={x:0,z:-0.7};
  const hit=resolveHolodeckMovement(p,{x:0.2,z:-0.2},{obstacles:[obstacle]});
  close(hit.x,0.2); close(p.z+hit.z,-0.72);
  const escaped=resolveHolodeckMovement({x:p.x+hit.x,z:p.z+hit.z},{x:0,z:0.2},{obstacles:[obstacle]});
  close(escaped.z,0.2);
});

test('corners, multiple objects and randomized approaches never tunnel into an obstacle', () => {
  const boxes=[obstacle,{minX:1,maxX:1.1,minZ:-4,maxZ:-0.5}];
  let seed=1947;
  const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/2**32;};
  for (let i=0;i<2000;i++) {
    const p={x:random()*8-4,z:random()*7-5};
    if (boxes.some(b=>expandedInside(p,b))) continue;
    const delta={x:random()*10-5,z:random()*10-5};
    const move=resolveHolodeckMovement(p,delta,{obstacles:boxes});
    const next={x:p.x+move.x,z:p.z+move.z};
    assert.equal(boxes.some(b=>expandedInside(next,b)),false,JSON.stringify({p,delta,next}));
  }
});

test('physical overlap is not snapped and sticks only recover towards the nearest exit', () => {
  const p={x:0,z:-0.9};
  assert.deepEqual(resolveHolodeckMovement(p,{x:0,z:0},{obstacles:[obstacle]}),{x:0,z:0});
  assert.deepEqual(resolveHolodeckMovement(p,{x:0,z:-0.1},{obstacles:[obstacle]}),{x:0,z:0});
  close(resolveHolodeckMovement(p,{x:0,z:0.1},{obstacles:[obstacle]}).z,0.1);
  const centre={x:0,z:-2.2};
  close(resolveHolodeckMovement(centre,{x:0,z:0.1}).z,0.1);
});

test('Xbox and Quest stop at the visible table while smooth turning remains available', () => {
  for (const device of ['xbox','quest']) {
    const sample=(forward=0,turn=0)=>sampleHolodeckControls(device==='xbox'
      ? {gamepads:[{mapping:'standard',connected:true,index:0,axes:[0,forward,turn,0]}]}
      : {inputSources:[{targetRayMode:'tracked-pointer',handedness:'left',gamepad:{mapping:'xr-standard',axes:[0,0,0,forward]}},
        {targetRayMode:'tracked-pointer',handedness:'right',gamepad:{mapping:'xr-standard',axes:[0,0,turn,0]}}]});
    const nav=createHolodeckLocomotion();
    nav.update({time:0,pose:pose(),input:sample()});
    let state;
    for (let time=50;time<=5000;time+=50) state=nav.update({time,pose:pose(),input:sample(-1)});
    close(state.z,HOLODECK_OBSTACLES[0].maxZ+HOLODECK_BODY_RADIUS);
    const turned=nav.update({time:5050,pose:pose(),input:sample(0,1)});
    close(turned.yaw,-Math.PI/40); close(turned.z,state.z);
  }
});

test('offline shell includes the shared layout and collision modules', () => {
  const worker=readFileSync(new URL('../apps/spatial-bridge/service-worker.js',import.meta.url),'utf8');
  assert.match(worker,/'\.\/holodeck-layout-v1\.mjs'/);
  assert.match(worker,/'\.\/holodeck-collision-v1\.mjs'/);
});

test('lit renderer draws both eyes with distinct tracked matrices and releases GPU resources', () => {
  const {gl,calls,resources}=createTrackedGl();
  const renderer=createHolodeckRoomRenderer({gl,textureImage:{width:1248,height:832}});
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) {
    assert.ok(calls.some(call=>call[0]==='texParameteri'&&call[2]===axis&&call[3]===gl.CLAMP_TO_EDGE),
      `${axis}: the existing non-power-of-two image requires clamping in WebGL 1`);
  }
  const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,-1.7,0,1]);
  const views=[-0.032,0.032].map((eyeX,i)=>{
    const matrix=identity(); matrix[12]=-eyeX;
    return {eye:i,projectionMatrix:identity(),transform:{inverse:{matrix}}};
  });
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:view=>({x:view.eye*400,y:0,width:400,height:400})}}}};
  calls.length=0;
  assert.deepEqual(renderer.drawFrame(frame,{}, {pose:{views},navigation:{x:0.4,z:-1,yaw:0.2}}),{poseAvailable:true,viewCount:2});
  assert.deepEqual(calls.filter(c=>c[0]==='viewport').map(c=>c.slice(1)),[[0,0,400,400],[400,0,400,400]]);
  assert.deepEqual(calls.filter(c=>c[0]==='drawArrays').map(c=>c[1]),
    Array(2).fill(['TRIANGLES','TRIANGLES','TRIANGLES','TRIANGLES','LINES','TRIANGLES','TRIANGLES','TRIANGLES','TRIANGLES','LINES']).flat());
  const expectedApertures=[ONEILL_CYLINDER_VIEWPORTS.left,ONEILL_CYLINDER_VIEWPORTS.right,ONEILL_CYLINDER_VIEWPORTS.center]
    .map(({position,id})=>[...position,id==='oneill-center'?-2:Math.sign(position[0])]);
  assert.deepEqual(calls.filter(c=>c[0]==='apertureDraw').map(c=>c.slice(1)),
    [...expectedApertures,...expectedApertures]);
  const eyes=calls.filter(c=>c[0]==='uniform3f'&&c[1]==='uEyePosition').map(c=>c.slice(2));
  assert.equal(eyes.length,2);
  close(Math.hypot(...eyes[0].map((v,i)=>v-eyes[1][i])),.064);
  const matrices=calls.filter(c=>c[0]==='uniformMatrix4fv'&&c[1]==='uView').map(c=>c[3]);
  close(matrices[0][13],-1.7); close(matrices[1][13],-1.7);
  close(matrices[0][12]-matrices[1][12],0.064);
  calls.length=0;
  renderer.drawFrame(frame,{}, {pose:null});
  assert.equal(calls.filter(c=>c[0]==='drawArrays').length,0);
  renderer.drawPreview();
  for (const call of calls.filter(c=>c[0]==='uniformMatrix4fv')) assert.ok(call[3].every(Number.isFinite));
  renderer.dispose();
  assert.deepEqual(new Set(calls.filter(call=>call[0]==='deleteBuffer').map(call=>call[1])),new Set(resources.buffers));
  assert.deepEqual(new Set(calls.filter(call=>call[0]==='deleteTexture').map(call=>call[1])),new Set(resources.textures));
  assert.equal(calls.filter(c=>c[0]==='deleteProgram').length,1);
});

test('corridor stereo poses submit all three window apertures before entering the Holodeck', () => {
  const {gl,calls}=createTrackedGl();
  const renderer=createHolodeckRoomRenderer({gl});
  const matrix=(x=0,z=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,0,z,1]);
  const cameras=[{x:-0.032,z:HOLODECK_ROOM.backZ+0.32},{x:0.032,z:HOLODECK_ROOM.backZ+0.36}];
  const views=cameras.map(({x,z},eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(-x,-z)}}}));
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:view=>({x:view.eye*400,y:0,width:400,height:400})}}}};
  const apertures=[ONEILL_CYLINDER_VIEWPORTS.left,ONEILL_CYLINDER_VIEWPORTS.right,ONEILL_CYLINDER_VIEWPORTS.center]
    .map(({position,id})=>[...position,id==='oneill-center'?-2:Math.sign(position[0])]);
  calls.length=0;
  try {
    renderer.drawFrame(frame,{}, {pose:{views}});
    assert.deepEqual(calls.filter(c=>c[0]==='apertureDraw').map(c=>c.slice(1)),[...apertures,...apertures]);
    assert.deepEqual(calls.filter(c=>c[0]==='uniform2f'&&c[1]==='uSideHalfSize').map(c=>c.slice(2)), [[1.4,6],[1.4,6],[1.4,8],[1.4,6],[1.4,6],[1.4,8]]);
    const eyeUniforms=calls.filter(c=>c[0]==='uniform3f'&&c[1]==='uEyePosition');
    assert.equal(eyeUniforms.length,2);
    for(const [i,u] of eyeUniforms.entries()){
      close(u[2],cameras[i].x);close(u[4],cameras[i].z);
    }
  } finally {renderer.dispose();}
});
