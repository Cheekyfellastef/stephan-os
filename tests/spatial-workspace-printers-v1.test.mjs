import { HOLODECK_ROOM,HOLODECK_CUBES } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { validateSavedCubes } from '../apps/spatial-bridge/holodeck-cube-store-v1.mjs';
import { FURNITURE_MOVEMENT_BOUNDS,FURNITURE_PHYSICAL_EXTENTS } from '../apps/spatial-bridge/holodeck-furniture-bounds-v1.mjs';
// Isolated normal production renderer regression: virtual printer scenery only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHolodeckRoomRenderer } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { ONEILL_CYLINDER_VIEWPORTS } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { appendGateRoomToHolodeckGeometry } from '../apps/spatial-bridge/gate-room-geometry-v1.mjs';
import { getAllNavigationObstacles,resolveHolodeckMultiRegionMovement,TRANSFORMED_GATE_ROOM } from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';
import { appendVirtualPrinterScenery,virtualPrinterNavigationObstacles } from '../apps/spatial-bridge/spatial-virtual-printer-placed-v1.mjs';
import { PRINTERS as MANUFACTURING_PRINTERS,LOWER,createManufacturingDeckGeometry,createManufacturingUnifiedWorld } from '../apps/spatial-bridge/manufacturing-deck-world-v1.mjs';
import { createVirtualPrinterBay,printerBayMesh,PRINTER_BAY_FIXTURES,objectFitsPrinterBay,tracePrinterFrontExtraction } from '../apps/spatial-bridge/spatial-virtual-printer-bay-shell.mjs';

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
  gl.uniform3fv=(location,values)=>{assert.ok(values.length%3===0);assert.ok([...values].every(Number.isFinite));record('uniform3fv',[location,values]);};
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
      const v=Object.values(ONEILL_CYLINDER_VIEWPORTS).find(v=>v.position.every((x,i)=>Object.is(x,aperture[i])));
      assert.ok(v,'aperture must identify an existing, physical window');
      assert.deepEqual(aperture,[...v.position,v.id==='oneill-center'?-2:Math.sign(v.position[0])]);
      assert.deepEqual(uniforms.get('uSideHalfSize'),[v.size[1]/2,v.size[2]/2]);
      assert.equal(primitive,gl.TRIANGLES);
      assert.ok(count>0,'a side aperture must draw real geometry');
      assert.equal(useTexture,0,'side aperture draws must not sample the retained center texture');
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

const blank=()=>({solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[]});
const keys=Object.keys(blank());
const overlap=(a,b)=>a.minX<b.maxX && a.maxX>b.minX && a.minZ<b.maxZ && a.maxZ>b.minZ;

test('all three retained virtual sizes fit their intended objects and unchanged extraction clearances',()=>{
  const sizes=[[.50,.50,.65],[1.20,1.15,1.35],[3.20,1.55,1.65]];
  for(const [i,{id}] of MANUFACTURING_PRINTERS.entries()){
    const bay=createVirtualPrinterBay(id), item=PRINTER_BAY_FIXTURES[['lamp','chair','sofa'][i]];
    assert.deepEqual([bay.dimensions.width,bay.dimensions.height,bay.dimensions.depth],sizes[i]);
    assert.equal(objectFitsPrinterBay(bay,item),true);
    assert.equal(tracePrinterFrontExtraction(bay,item).clear,true);
  }
  assert.equal(objectFitsPrinterBay(createVirtualPrinterBay('normal'),PRINTER_BAY_FIXTURES.sofa),false);
  assert.equal(objectFitsPrinterBay(createVirtualPrinterBay('xl'),{width:3.5,height:1,depth:1}),false);
});
test('manufacturing uploads exact three indexed shell meshes below deck0; neither Gate mode draws them',()=>{
  const added=appendVirtualPrinterScenery(blank(),{placements:MANUFACTURING_PRINTERS,floorY:LOWER});
  let at=0;
  for(const {id,x,z} of MANUFACTURING_PRINTERS){
    const mesh=printerBayMesh(createVirtualPrinterBay(id));
    for(const index of mesh.indices){
      assert.deepEqual(added.solidPositions.slice(at,at+3),[mesh.positions[index*3]+x,mesh.positions[index*3+1]+LOWER,mesh.positions[index*3+2]+z]);at+=3;
    }
  }
  assert.equal(added.solidPositions.length,at);
  assert.ok(added.emissions.some(x=>x===1));
  assert.ok(keys.every(k=>added[k].every(Number.isFinite)));
  for(const phase of ['idle','armed']){
    const all=appendGateRoomToHolodeckGeometry(blank(),phase);
    assert.notDeepEqual(all.solidPositions.slice(-added.solidPositions.length),added.solidPositions);
  }
  assert.notDeepEqual(appendGateRoomToHolodeckGeometry(blank(),'idle',true).solidPositions.slice(-added.solidPositions.length),added.solidPositions);
});
test('old Gate printer obstacles are removed; exact lower factory housings remain conservative',()=>{
 const all=getAllNavigationObstacles(),old=virtualPrinterNavigationObstacles(),factory=createManufacturingDeckGeometry(),world=createManufacturingUnifiedWorld();
 assert.equal(TRANSFORMED_GATE_ROOM.halfWidth,8);
 for(const p of old){assert.ok(!all.some(o=>o.minX===p.minX&&o.maxX===p.maxX&&o.minZ===p.minZ&&o.maxZ===p.maxZ));const start={x:(p.minX+p.maxX)/2,z:p.minZ-.27};assert.ok(Math.abs(resolveHolodeckMultiRegionMovement(start,{x:0,z:.5},{radius:.18}).z-.5)<1e-6);}
 for(const [i,p] of factory.footprints.entries()){
  assert.ok(!factory.footprints.some((q,j)=>i!==j&&Math.min(p[2],q[2])>Math.max(p[0],q[0])&&Math.min(p[3],q[3])>Math.max(p[1],q[1])));
  const start={x:(p[0]+p[2])/2,y:LOWER,z:p[1]-.4};const r=world.move(start,{x:0,z:.36});assert.equal(r.ok,false);assert.ok(r.position.z<=p[1]-.28+1e-6);
 }
 for(const z of [5,8.8,10.8])assert.ok(Math.abs(resolveHolodeckMultiRegionMovement({x:0,z},{x:0,z:.1}).z-.1)<1e-6,'central approach clear');
});
test('actual normal-room renderer creates the Gate buffer once then draws the clear Gate in both eye passes with aligned attributes',()=>{
  const {gl,calls,resources}=createTrackedGl();
  const renderer=createHolodeckRoomRenderer({gl,gateRoomPreview:true});
  const expected=appendGateRoomToHolodeckGeometry(blank(),'idle');
  const count=expected.solidPositions.length/3;
  const expected32=Array.from(Float32Array.from(expected.solidPositions));
  const matches=calls.filter(c=>c[0]==='bufferData'&&c[2].length===expected32.length&&c[2].every((v,i)=>v===expected32[i]));
  assert.equal(matches.length,1,'single complete Gate mesh upload, used by both eyes');
  const matrix=(x=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.7,-12,1]);
  const views=[-.032,.032].map((x,eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(x)}}}));
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
  calls.length=0;
  assert.deepEqual(renderer.drawFrame(frame,{}, {pose:{views}}),{poseAvailable:true,viewCount:2});
  assert.deepEqual(calls.filter(c=>c[0]==='viewport').map(c=>c.slice(1)),[[0,0,400,400],[400,0,400,400]]);
  const expectedApertures=['left','right','center'].map(key=>{
    const v=ONEILL_CYLINDER_VIEWPORTS[key];
    return [...v.position,v.id==='oneill-center'?-2:Math.sign(v.position[0])];
  });
  const eyeApertures=[];
  for(const c of calls){
    if(c[0]==='viewport')eyeApertures.push([]);
    if(c[0]==='apertureDraw'){
      assert.ok(eyeApertures.length,'aperture draw must belong to an eye');
      eyeApertures.at(-1).push(c.slice(1));
    }
  }
  assert.deepEqual(eyeApertures,[expectedApertures,expectedApertures],'both eye passes must draw ordered left, right and center apertures');
  assert.equal(calls.filter(c=>c[0]==='drawArrays'&&c[1]===gl.TRIANGLES&&c[3]===count).length,2);
  renderer.dispose();
  assert.deepEqual(new Set(calls.filter(c=>c[0]==='deleteBuffer').map(c=>c[1])),new Set(resources.buffers));
});
test('cache closure includes both printer modules and retains mandatory Gate local audio',()=>{
  const s=readFileSync(new URL('../apps/spatial-bridge/service-worker.js',import.meta.url),'utf8');
  for(const f of ['./spatial-virtual-printer-bay-shell.mjs','./spatial-virtual-printer-placed-v1.mjs','./gate-local-sound-pilot.mjs'])assert.ok(s.includes("'"+f+"'"));
});

test('existing saved cube and furniture checkpoint bounds do not admit lower manufacturing objects',()=>{
  const saved=HOLODECK_CUBES.map(c=>({id:c.id,position:[...c.center],orientation:[0,0,0,1],velocity:[0,0,0],angularVelocity:[0,0,0],sleeping:true}));
  assert.deepEqual(validateSavedCubes({version:1,cubes:saved}),saved);
  for(const footprint of createManufacturingDeckGeometry().footprints){
    assert.ok(footprint[1]>HOLODECK_ROOM.backZ);
    const invalid=saved.map(s=>({...s,position:[...s.position]}));
    invalid[0].position=[(footprint[0]+footprint[2])/2,LOWER,(footprint[1]+footprint[3])/2];
    assert.equal(validateSavedCubes({version:1,cubes:invalid}),null);
  }
  for(const [id,bounds] of Object.entries(FURNITURE_MOVEMENT_BOUNDS)){
    const maximum=FURNITURE_PHYSICAL_EXTENTS[id][2][1]+bounds[2][1];
    assert.ok(createManufacturingDeckGeometry().footprints.every(p=>maximum<p[1]));
  }
});
