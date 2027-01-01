import { HOLODECK_ROOM,HOLODECK_CUBES } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { validateSavedCubes } from '../apps/spatial-bridge/holodeck-cube-store-v1.mjs';
import { FURNITURE_MOVEMENT_BOUNDS,FURNITURE_PHYSICAL_EXTENTS } from '../apps/spatial-bridge/holodeck-furniture-bounds-v1.mjs';
// Isolated normal production renderer regression: virtual printer scenery only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHolodeckRoomRenderer,createHolodeckRoomGeometry } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { ONEILL_CYLINDER_VIEWPORTS } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { appendGateRoomToHolodeckGeometry } from '../apps/spatial-bridge/gate-room-geometry-v1.mjs';
import { habitatPlanarPanes,habitatPlanarOpening } from '../apps/spatial-bridge/gate-exterior-batch.mjs';
import { getAllNavigationObstacles,resolveHolodeckMultiRegionMovement,TRANSFORMED_GATE_ROOM } from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';
import { appendVirtualPrinterScenery,virtualPrinterNavigationObstacles } from '../apps/spatial-bridge/spatial-virtual-printer-placed-v1.mjs';
import { PRINTERS as MANUFACTURING_PRINTERS,LOWER,CATWALK,createManufacturingDeckGeometry,createManufacturingUnifiedGeometry,createManufacturingUnifiedWorld,UPPER,SHAFT,createClosedManufacturingFreightDemo,closedManufacturingPlatformBounds } from '../apps/spatial-bridge/manufacturing-deck-world-v1.mjs';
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
    record('positionDraw',[attributes.get('aPosition')?.buffer,primitive,first,count]);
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
test('normal-room clear Gate mesh is retained once and drawn in both eyes without a legacy miniature',()=>{
  // In normal entry the real exterior owner, not the room's obsolete miniature,
  // owns planar exterior geometry. The local Gate mesh remains identical.
  const expected=appendGateRoomToHolodeckGeometry(blank(),'idle',false,false);
  const legacy=appendGateRoomToHolodeckGeometry(blank(),'idle');
  const count=expected.solidPositions.length/3;
  const expected32=Array.from(Float32Array.from(expected.solidPositions));
  const legacy32=Array.from(Float32Array.from(legacy.solidPositions));
  assert.notDeepEqual(expected32,legacy32,'Normal local Gate must exclude the legacy axial miniature');
  const paneNames=habitatPlanarPanes.map(p=>p.name);
  assert.deepEqual(paneNames,['left','right','front','gate']);
  const rects=habitatPlanarPanes.map(p=>[p.axis,p.sign,p.plane,p.centre,p.half,p.low,p.high]);
  assert.deepEqual(rects,[[0,-1,-9.92,-6,6,.20000000000000018,3],[0,1,9.92,-6,6,.20000000000000018,3],[2,-1,-14.92,0,8,.20000000000000018,3],[2,1,24.34,0,6.4,.54,3.04]]);
  for(const eyeX of [-.032,.032]){
    const eye=[eyeX,1.6,-6];
    assert.equal(habitatPlanarOpening(eye,[-20,1.6,-6]),'left');
    assert.equal(habitatPlanarOpening(eye,[20,1.6,-6]),'right');
    assert.equal(habitatPlanarOpening(eye,[0,1.6,-30]),'front');
    assert.equal(habitatPlanarOpening([eyeX,1.6,12],[0,1.6,40]),'gate');
    assert.equal(habitatPlanarOpening(eye,[0,10,-30]),null);
  }
  for(const admitted of [false,true]){
    const {gl,calls,resources}=createTrackedGl();
    const eyeCalls=[];
    // This is only the room-to-owner callback contract. The real exterior
    // shader, depth and four-aperture pixels are separately browser-tested.
    const gateExterior=admitted?{getState:()=> 'ready',drawEye(view,projection,viewport,local,glass){
      eyeCalls.push({view:Array.from(view),projection:Array.from(projection),viewport:[...viewport]});
      calls.push(['ownerEye',...viewport]);local();calls.push(['localDone']);glass();calls.push(['glassDone']);
    }}:null;
    const renderer=createHolodeckRoomRenderer({gl,gateRoomPreview:true,gateExterior});
    const matches=calls.map((c,i)=>[c,i]).filter(([c])=>c[0]==='bufferData'&&c[2].length===expected32.length&&c[2].every((v,i)=>v===expected32[i]));
    assert.equal(matches.length,1,'Single exact local Gate mesh upload, used by both eyes');
    assert.equal(calls.filter(c=>c[0]==='bufferData'&&c[2].length===legacy32.length&&c[2].every((v,i)=>v===legacy32[i])).length,0,'Obsolete full Gate miniature must not be uploaded');
    const gateBuffer=calls.slice(0,matches[0][1]).findLast(c=>c[0]==='bindBuffer')[2];
    const matrix=(x=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.7,-12,1]);
    const views=[-.032,.032].map((x,eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(x)}}}));
    const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
    calls.length=0;
    assert.deepEqual(renderer.drawFrame(frame,{}, {pose:{views}}),{poseAvailable:true,viewCount:2});
    assert.deepEqual(calls.filter(c=>c[0]==='viewport').map(c=>c.slice(1)),[[0,0,400,400],[400,0,400,400]]);
    assert.equal(calls.filter(c=>c[0]==='apertureDraw').length,0,'Normal room never substitutes legacy side/axial miniature');
    const eyeDraws=[];for(const c of calls){if(c[0]==='viewport')eyeDraws.push([]);if(c[0]==='positionDraw'&&c[1]===gateBuffer)eyeDraws.at(-1).push(c.slice(2));}
    assert.deepEqual(eyeDraws,[[[gl.TRIANGLES,0,count]],[[gl.TRIANGLES,0,count]]],'Exact local Gate positions drawn once per eye');
    assert.equal(renderer.getGateExteriorStatus(),admitted?'rendered-unverified':'unavailable');
    assert.deepEqual(eyeCalls,admitted?views.map(v=>({view:Array.from(v.transform.inverse.matrix),projection:Array.from(v.projectionMatrix),viewport:[v.eye*400,0,400,400]})):[]);
    assert.deepEqual(calls.filter(c=>['ownerEye','localDone','glassDone'].includes(c[0])).map(c=>c[0]),admitted?['ownerEye','localDone','glassDone','ownerEye','localDone','glassDone']:[]);
    renderer.dispose();
    assert.deepEqual(new Set(calls.filter(c=>c[0]==='deleteBuffer').map(c=>c[1])),new Set(resources.buffers));
  }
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

test('factory catwalk guard geometry preserves metric height, connected posts and conservative collision envelope',()=>{
  const factory=createManufacturingUnifiedGeometry(),guards=factory.m.catwalkGuards;
  const g=createHolodeckRoomGeometry({gateRoomPreview:true,manufacturingUnifiedSourcePreview:true,freightCarDynamic:true});
  const tol=1e-5,close=(a,b)=>Math.abs(a-b)<=tol;
  const same=(a,b)=>a.length===b.length&&a.every((v,i)=>close(v,b[i]));
  const at=(i)=>Array.from(g.solidPositions.slice(i*3,i*3+3));
  const color=(i)=>Array.from(g.solidColors.slice(i*3,i*3+3));
  const metricBounds=(start,count)=>{
    const points=Array.from({length:count},(_,i)=>at(start+i));
    return [0,1,2].map(axis=>Math.min(...points.map(p=>p[axis]))).concat([0,1,2].map(axis=>Math.max(...points.map(p=>p[axis]))));
  };
  const dark=i=>same(color(i),[.12,.16,.20])&&g.emissions[i]===0;
  const corner=(point,bounds)=>point.map((v,k)=>close(v,bounds[k])?0:close(v,bounds[k+3])?1:-1);
  const rectFace=(triangles,axis,outward)=>{
    assert.equal(triangles.length,2,'each rectangular face has exactly two triangles');
    const keys=triangles.map(t=>t.map(p=>p.join('')));
    for(const [i,t] of triangles.entries()){
      assert.equal(new Set(keys[i]).size,3,'face triangle has three distinct corners');
      const [a,b,c]=t,u=(axis+1)%3,v=(axis+2)%3;
      const cross=(b[u]-a[u])*(c[v]-a[v])-(b[v]-a[v])*(c[u]-a[u]);
      assert.equal(Math.sign(cross),outward,'face winding is outward');
    }
    assert.equal(new Set(keys.flat()).size,4,'two triangles cover all four face corners');
    const common=keys[0].filter(k=>keys[1].includes(k));
    assert.equal(common.length,2,'two face triangles share exactly one diagonal');
    assert.equal([...common[0]].filter((v,k)=>v!==common[1][k]).length,2,'shared edge spans opposite face corners');
  };
  const glow=i=>same(color(i),[.96,.48,.09])&&g.emissions[i]===1&&close(at(i)[1],CATWALK+1.1+.002);
  const strips=[];
  for(let i=0;i+5<g.solidVertexCount;i+=3){
    if(Array.from({length:6},(_,k)=>glow(i+k)).every(Boolean)){
      strips.push({start:i,bounds:metricBounds(i,6)});i+=3;
    }
  }
  assert.equal(strips.length,guards.length,'every authored catwalk guard has exactly one rendered top strip, no extras');
  const used=new Set(),usedDark=new Set(),blocks=[];
  for(const guard of guards){
    const b=guard.bounds,[x,y,z,X,Y,Z]=b;
    assert.ok(close(y,CATWALK)&&close(Y-y,1.1),'metric floor-to-top height');
    const matches=strips.filter(strip=>same(strip.bounds,[x,Y+.002,z,X,Y+.002,Z]));
    assert.equal(matches.length,1,'exact rendered top strip matches authored footprint');
    const strip=matches[0];assert.ok(!used.has(strip.start));used.add(strip.start);
    const glowCorners=Array.from({length:6},(_,k)=>corner(at(strip.start+k),strip.bounds));
    assert.ok(glowCorners.every(p=>p.every(v=>v>=0)&&p[1]===0),'glow occupies the top rectangle');
    rectFace([glowCorners.slice(0,3),glowCorners.slice(3)],1,1);
    // The actual dark render boxes are emitted consecutively before this
    // non-colliding luminous top quad; validate mesh extents, not metadata.
    let first=strip.start;while(first>0&&dark(first-1))first--;
    assert.ok(strip.start>first&&(strip.start-first)%36===0,'whole dark solid boxes');
    const boxes=[];
    blocks.push({first,end:strip.start+6});
    for(let i=first;i<strip.start;i+=36){
      const bounds=metricBounds(i,36);
      assert.ok([0,1,2].every(k=>bounds[k+3]-bounds[k]>tol),'dark box has three positive extents');
      const corners=new Set(),faces=new Map();
      for(let j=i;j<i+36;j+=3){
        const points=[0,1,2].map(k=>corner(at(j+k),bounds));
        assert.ok(points.every(p=>p.every(v=>v>=0)),'box vertices occupy actual corner positions');
        for(let k=0;k<3;k++){assert.ok(!usedDark.has(j+k));usedDark.add(j+k);corners.add(points[k].join(''));}
        const fixed=[0,1,2].filter(k=>points.every(p=>p[k]===points[0][k]));
        assert.equal(fixed.length,1,'each triangle belongs to one nondegenerate box face');
        const axis=fixed[0],side=points[0][axis],key=axis+':'+side;
        if(!faces.has(key))faces.set(key,[]);faces.get(key).push(points);
      }
      assert.equal(corners.size,8,'no missing box corners');
      assert.equal(faces.size,6,'all six dark box faces exist');
      for(let axis=0;axis<3;axis++)for(const side of [0,1])
        rectFace(faces.get(axis+':'+side)??[],axis,side===0?-1:1);
      assert.ok([0,1,2].every(k=>bounds[k]>=b[k]-tol&&bounds[k+3]<=b[k+3]+tol),'posts and bars remain inside the physical envelope');
      boxes.push(bounds);
    }
    const posts=boxes.filter(p=>close(p[1],y)&&close(p[4],Y));
    const bars=boxes.filter(p=>!posts.includes(p)).sort((a,b)=>a[1]-b[1]);
    assert.equal(bars.length,3,'bottom, middle and top bars');
    assert.ok(bars.every(p=>same([p[0],p[2],p[3],p[5]],[x,z,X,Z])),'bars span the full guard footprint');
    assert.ok(same(bars.flatMap(p=>[p[1]-y,p[4]-y]),[0,.10,.48,.55,1.01,1.10]),'physical bar heights');
    const axis=(X-x)>(Z-z)?0:2,across=axis===0?2:0;
    posts.sort((a,b)=>a[axis]-b[axis]);
    const length=b[axis+3]-b[axis],segments=Math.max(1,Math.ceil(length/1.5));
    assert.equal(posts.length,segments+1,'exact authored post count, no missing or extra posts');
    for(let i=0;i<posts.length;i++)
      assert.ok(close((posts[i][axis]+posts[i][axis+3])/2,b[axis]+.025+(length-.05)*i/segments),'exact authored metric post center');
    assert.ok(close(posts[0][axis],b[axis])&&close(posts.at(-1)[axis+3],b[axis+3]),'end posts cover the guard length');
    assert.ok(posts.every(p=>close(p[axis+3]-p[axis],.05)&&close(p[across],b[across])&&close(p[across+3],b[across+3])),
      'full-height posts connect all bars across the guard width');
    for(let i=1;i<posts.length;i++){
      const previous=(posts[i-1][axis]+posts[i-1][axis+3])/2,current=(posts[i][axis]+posts[i][axis+3])/2;
      assert.ok(current-previous>=.05-tol&&current-previous<=1.5+tol,'post centers remain at most 1.5 metres apart');
    }
    const collision=factory.geometry.guards.filter(p=>p.kind===guard.kind&&same(p.bounds,b));
    assert.equal(collision.length,1,'one full-height conservative guard remains in the actual unified collision description');
    assert.ok(close(collision[0].bounds[4],Y)&&strip.bounds[4]>collision[0].bounds[4],'decorative glow does not raise the physical guard');
  }
  assert.equal(used.size,strips.length,'no rendered top strip remains unmatched');
  blocks.sort((a,b)=>a.first-b.first);
  for(let i=1;i<blocks.length;i++)
    assert.equal(blocks[i].first,blocks[i-1].end,'consecutive authored rails leave no unmatched mesh between them');
  // A matching dark printer-floor material exists downstairs; do not treat
  // every dark object in the room as rail geometry. The check is local to the
  // occupied catwalk guard envelopes, and shared corners between adjoining
  // guards are legal: a triangle need only belong to one verified block.
  for(let i=0;i+2<g.solidVertexCount;i+=3) {
    if(!dark(i)&&!dark(i+1)&&!dark(i+2))continue;
    const triangleBounds=metricBounds(i,3);
    const touchesGuard=guards.some(({bounds:b})=>[0,1,2].every(k=>
      triangleBounds[k]<=b[k+3]+tol&&triangleBounds[k+3]>=b[k]-tol));
    if(touchesGuard)
      assert.ok([0,1,2].every(k=>usedDark.has(i+k)),'unassigned dark triangle in a guard envelope');
  }
  const guardKinds=new Set(guards.map(g=>g.kind));
  assert.equal(factory.geometry.guards.filter(g=>guardKinds.has(g.kind)).length,guards.length,
    'no extra catwalk collision guards of the authored kinds');
});

// Exact CPU geometry and closed-car model only: no GPU, boarding or actual cargo.
test('factory freight platform and closed landing guards match emitted solid geometry and bounded Y-only movement',()=>{

  const options={gateRoomPreview:true,manufacturingUnifiedSourcePreview:true},g=createManufacturingUnifiedGeometry(),stat=createHolodeckRoomGeometry(options),dyn=createHolodeckRoomGeometry({...options,freightCarDynamic:true});
  const eq=(a,b)=>Math.abs(a-b)<2e-5;
  const sameBox=(a,b)=>a.length===b.length&&a.every((x,i)=>eq(x,b[i]));
  function bounds(v){let out=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];for(let i=0;i<v.length;i++){let a=i%3;out[a]=Math.min(out[a],v[i]);out[a+3]=Math.max(out[a+3],v[i]);}return out}
  function verifyClosedFaces(v,b){assert.equal(v.length,108);assert.ok(sameBox(bounds(v),b));let faces=new Map(),keys=new Set();
   for(let i=0;i<v.length;i+=9){let tri=[0,3,6].map(k=>Array.from(v.slice(i+k,i+k+3)));assert.equal(new Set(tri.map(p=>p.join(','))).size,3);
    assert.ok(tri.every(p=>p.every((x,k)=>eq(x,b[k])||eq(x,b[k+3]))));let sides=[];for(let k=0;k<3;k++)for(let j=0;j<2;j++)if(tri.every(p=>eq(p[k],b[k+3*j])))sides.push([k,j]);assert.equal(sides.length,1);
    let [k,j]=sides[0],u=tri[1].map((x,l)=>x-tri[0][l]),w=tri[2].map((x,l)=>x-tri[0][l]),cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
    assert.ok(cross[k]*(j?1:-1)>0);let edge=tri.map(p=>p.join(',')).sort().join('|');assert.ok(!keys.has(edge));keys.add(edge);
    let area=Math.abs(cross[k])/2,face=k+':'+j,old=faces.get(face)??[0,0];faces.set(face,[old[0]+1,old[1]+area]);
   }assert.equal(faces.size,6);for(let k=0;k<3;k++){let dims=[0,1,2].filter(i=>i!==k).map(i=>b[i+3]-b[i]);for(let j=0;j<2;j++){let f=faces.get(k+':'+j);assert.equal(f[0],2);assert.ok(Math.abs(f[1]-dims[0]*dims[1])<1e-4)}}}
  function selectFaces(a,b){let matches=[];for(let i=0;i<a.length;i+=9){let t=Array.from(a.slice(i,i+9));if(t.every((x,k)=>eq(x,b[k%3])||eq(x,b[k%3+3]))&&[0,1,2].some(k=>eq(t[k],t[k+3])&&eq(t[k],t[k+6])))matches.push(...t);}return matches}
  const base=dyn.freightCar.solidPositions,baseCopy=base.slice(),b=closedManufacturingPlatformBounds(LOWER);verifyClosedFaces(base,b);assert.equal(stat.solidVertexCount-dyn.solidVertexCount,36);verifyClosedFaces(selectFaces(stat.solidPositions,b),b);assert.equal(selectFaces(dyn.solidPositions,b).length,0);
  const guards=g.m.shaftParts.filter(x=>x.kind==='closed-landing-guard');assert.equal(guards.length,2);for(const guard of guards){verifyClosedFaces(selectFaces(stat.solidPositions,guard.bounds),guard.bounds);verifyClosedFaces(selectFaces(dyn.solidPositions,guard.bounds),guard.bounds);assert.ok(g.geometry.guards.includes(guard));}
  const [L,N,R,F]=SHAFT,x=(L+R)/2;function supportedAt(px,pz,y){return g.geometry.tiles.some(({bounds:a})=>eq(a[4],y)&&px>a[0]&&px<a[3]&&pz>a[2]&&pz<a[5]);}
  const world=createManufacturingUnifiedWorld();for(const level of [LOWER,UPPER]){let p=closedManufacturingPlatformBounds(level);assert.ok(eq(p[2]-N,.25));assert.ok(supportedAt(x,N-.05,level));assert.ok(!supportedAt(x,N+.125,level));assert.ok(!supportedAt(x,N+.3,level));for(const approachX of [x,x-1.45,x+1.45]){const r=world.move({x:approachX,y:level,z:N-.40},{x:0,z:.36});assert.equal(r.ok,false,`Closed guard must deny center and both clear-aperture edges at level ${level}, x ${approachX}`);assert.ok(r.position.z<=N-.08-.28+2e-5);}}
  // The expected guard span is independently derived from the shaft center,
  // not the source guard's own bounds. A too-narrow emitted guard cannot pass.
  for(const [i,level] of [LOWER,UPPER].entries()){const expected=[x-1.8,level,N-.08,x+1.8,level+1.1,N];assert.ok(sameBox(guards[i].bounds,expected),'Full closed guard must cover the independent 3.60m door aperture');verifyClosedFaces(selectFaces(dyn.solidPositions,expected),expected);}
  // Drive the actual public renderer entry point; bind the exact freight
  // position handle allocated once with DYNAMIC_DRAW, not an extracted function.
  const tracked=createTrackedGl(),{gl,resources}=tracked;
  gl.ELEMENT_ARRAY_BUFFER='ELEMENT_ARRAY_BUFFER';gl.UNSIGNED_SHORT='UNSIGNED_SHORT';
  let boundArray=null,boundElement=null,freightPosition=null,captured=null,calls=0,initialUploads=0;
  const indicesByHandle=new Map(),originalBind=gl.bindBuffer,originalData=gl.bufferData;
  gl.bindBuffer=(target,handle)=>{
    if(target===gl.ARRAY_BUFFER)boundArray=handle;
    if(target===gl.ELEMENT_ARRAY_BUFFER)boundElement=handle;
    originalBind(target,handle);
  };
  gl.bufferData=(target,data,usage)=>{
    if(target===gl.ARRAY_BUFFER&&freightPosition&&boundArray===freightPosition)
      assert.fail('Freight position data store must never be reinitialized');
    if(target===gl.ARRAY_BUFFER&&usage===gl.DYNAMIC_DRAW&&data instanceof Float32Array&&data.length===base.length&&data.every((v,i)=>v===base[i])){
      assert.equal(initialUploads,0,'single actual freight position allocation');
      assert.ok(boundArray);freightPosition=boundArray;initialUploads++;captured=data.slice();
    }
    if(target===gl.ELEMENT_ARRAY_BUFFER){assert.ok(boundElement);assert.ok(data instanceof Uint16Array);indicesByHandle.set(boundElement,data);}
    originalData(target,data,usage);
  };
  gl.bufferSubData=(target,offset,data)=>{
    assert.equal(target,gl.ARRAY_BUFFER);assert.equal(offset,0);
    assert.ok(boundArray&&resources.buffers.includes(boundArray));assert.ok(ArrayBuffer.isView(data));
    if(boundArray===freightPosition){assert.equal(data.length,108);captured=data.slice();calls++;}
  };
  // The unified preview also submits indexed canopy triangles. The test's
  // existing array-draw mock remains unchanged; validate index binding here.
  gl.drawElements=(primitive,count,type,offset)=>{
    assert.equal(primitive,gl.TRIANGLES);assert.equal(type,gl.UNSIGNED_SHORT);assert.equal(offset,0);
    const data=indicesByHandle.get(boundElement);assert.ok(data&&data.length===count&&count%3===0);
  };
  const renderer=createHolodeckRoomRenderer({gl,...options});
  assert.equal(initialUploads,1);assert.ok(resources.buffers.includes(freightPosition));
  assert.deepEqual(renderer.geometry.freightCar.solidPositions,base);
  const bufferCount=resources.buffers.length;
  function inspectHeight(y){
    const previous=calls;tracked.calls.length=0;renderer.drawPreview({freightHeight:y});
    assert.ok(calls===previous||calls===previous+1,'at most one position update per rendered frame');
    assert.equal(resources.buffers.length,bufferCount,'no new buffer allocation during freight movement');
    assert.equal(initialUploads,1);const v=captured;
    assert.ok(sameBox(bounds(v),closedManufacturingPlatformBounds(y)));
    for(let i=0;i<v.length;i++)assert.equal(v[i],i%3===1?Math.fround(base[i]+y-LOWER):base[i]);
    assert.deepEqual(tracked.calls.filter(c=>c[0]==='positionDraw'&&c[1]===freightPosition).map(c=>c.slice(2)),[[gl.TRIANGLES,0,36]],'actual freight buffer drawn once per normal preview frame');
  }
  const demo=createClosedManufacturingFreightDemo();function guardState(s){assert.ok(s.guardsClosed&&!s.boardingEnabled);assert.ok(Number.isFinite(s.height)&&s.height>=LOWER&&s.height<=UPPER);}
  guardState(demo.snapshot());inspectHeight(LOWER);assert.equal(demo.request(1),true);for(let i=0;i<600;i++){assert.equal(demo.advance(.02),true);let s=demo.snapshot();guardState(s);inspectHeight(s.height)}assert.equal(demo.snapshot().height,UPPER);assert.equal(demo.request(0),true);for(let i=0;i<600;i++){assert.equal(demo.advance(.02),true);let s=demo.snapshot();guardState(s);inspectHeight(s.height)}assert.equal(demo.snapshot().height,LOWER);assert.deepEqual(base,baseCopy);assert.equal(calls,400); // model tick 0.02s scaled threefold: 1200 calls, 400 changed heights
  assert.throws(()=>guardState({...demo.snapshot(),guardsClosed:false}));assert.throws(()=>guardState({...demo.snapshot(),boardingEnabled:true}));const callsBeforeInvalid=calls,uploadedBeforeInvalid=captured.slice();tracked.calls.length=0;assert.throws(()=>renderer.drawPreview({freightHeight:UPPER+.001}));assert.equal(calls,callsBeforeInvalid);assert.deepEqual(captured,uploadedBeforeInvalid);assert.equal(tracked.calls.filter(c=>c[0]==='positionDraw').length,0);renderer.dispose();assert.deepEqual(new Set(tracked.calls.filter(c=>c[0]==='deleteBuffer').map(c=>c[1])),new Set(resources.buffers));assert.throws(()=>verifyClosedFaces(base.slice(0,-9),b));let shifted=base.slice();shifted[0]+=.01;assert.throws(()=>verifyClosedFaces(shifted,b));

});
