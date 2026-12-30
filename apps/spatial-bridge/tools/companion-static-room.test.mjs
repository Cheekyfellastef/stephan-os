import fs from 'node:fs';import vm from 'node:vm';import test from 'node:test';import assert from 'node:assert/strict';import {bakeSelectedCompanionGeometry} from '../companion-static-geometry-v1.mjs';import {createHolodeckRoomRenderer} from '../holodeck-room-v1.mjs';import {ONEILL_CYLINDER_VIEWPORTS} from '../holodeck-layout-v1.mjs';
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


test('invalid local selection rejected without reading model bytes',async()=>{let reads=0;await assert.rejects(bakeSelectedCompanionGeometry([{name:'unapproved.glb',size:10,arrayBuffer:async()=>{reads++;return new ArrayBuffer(10);}}]));assert.equal(reads,0);});
test('normal room static companion batch is default-off, same in both eyes, transactional and disposable',()=>{
 const n=12345,geometry={solidPositions:new Float32Array(n*3),solidColors:new Float32Array(n*3),normals:new Float32Array(n*3),emissions:new Float32Array(n),texCoords:new Float32Array(n*2)};
 const {gl,calls,resources}=createTrackedGl();gl.NO_ERROR=0;gl.getError=()=>0;const renderer=createHolodeckRoomRenderer({gl,gateRoomPreview:true});const matrix=(x=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.7,-12,1]);const views=[-.032,.032].map((x,eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(x)}}}));const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
 const draws=()=>{calls.length=0;assert.deepEqual(renderer.drawFrame(frame,{}, {pose:{views}}),{poseAvailable:true,viewCount:2});return calls.filter(c=>c[0]==='drawArrays'&&c[1]===gl.TRIANGLES&&c[3]===n).length;};
 assert.equal(draws(),0);const before=resources.buffers.length;renderer.setStaticCompanions(geometry);assert.equal(resources.buffers.length,before+5);for(let i=0;i<4;i++)assert.equal(draws(),2);assert.equal(resources.buffers.length,before+5);
 assert.throws(()=>renderer.setStaticCompanions({...geometry,normals:new Float32Array(1)}),/Invalid/);assert.equal(draws(),2);
 const create=gl.createBuffer;let created=0;gl.createBuffer=()=>++created===3?null:create();calls.length=0;assert.throws(()=>renderer.setStaticCompanions(geometry),/allocation/);assert.equal(calls.filter(c=>c[0]==='deleteBuffer').length,2);gl.createBuffer=create;assert.equal(draws(),2);
 calls.length=0;renderer.setStaticCompanions(null);assert.equal(calls.filter(c=>c[0]==='deleteBuffer').length,5);renderer.setStaticCompanions(null);assert.equal(calls.filter(c=>c[0]==='deleteBuffer').length,5);assert.equal(draws(),0);renderer.dispose();
});
test('normal entry keeps explicit local show/hide, async generation and context/visibility fences',()=>{const s=fs.readFileSync(new URL('../quest-entry.html',import.meta.url),'utf8');for(const v of ['Original local avatar models (three GLB files)','if(!event.isTrusted||!canDrawPreview()||livingWorld||companionPending','generation===companionGeneration&&canDrawPreview()','bakeSelectedCompanionGeometry(files,{current})','hideCompanions({lost:true});','gatePreviewSound.pause();hideCompanions();discardDeckRenderer();','companionInput.disabled=!enabled;','generation===companionGeneration&&canDrawPreview()&&!livingWorld;','previewRenderer?.setStaticCompanions(null);'])assert.ok(s.includes(v),v);});
const entrySource=fs.readFileSync(new URL('../quest-entry.html',import.meta.url),'utf8');
test('actual normal preview treats post-draw GL error as strict companion failure without changing ordinary preview status',()=>{
 const a=entrySource.indexOf('    function drawPreview({requireClean=false,frameRateSample=null}={}) {'),b=entrySource.indexOf("    window.addEventListener('resize', drawPreview);",a);assert.ok(a>=0&&b>a);
 function sample(strict){let errors=0,logs=0,draws=0,pauses=0;
  const gl={NO_ERROR:0,getError:()=>++errors===1?0:1282,isContextLost:()=>false};
  const ctx={livingWorld:null,freightDemo:null,MANUFACTURING_FLOOR:-8.4,canDrawPreview:()=>true,frameRateDiagnostic:{clear(){},publish(){}},previewTime:null,screen:null,canvas:{getContext:()=>gl,clientWidth:100,clientHeight:100,width:100,height:100,style:{}},window:{devicePixelRatio:1},previewRenderer:{drawPreview:()=>{draws++;},getGateExteriorStatus:()=> 'loading'},cubeScene:{getStates:()=>[{position:[0,0,0]},{position:[1,1,1]}]},inspectKeyboard:false,inspectCube:false,comfort:{getState:()=>({heightOffset:0})},previewControls:{getCamera:x=>x},walkPosition:null,gatePreviewSound:{pause:()=>{pauses++;},updateFrame:()=>{}},console:{error:()=>{logs++;},warn:()=>{}},document:{getElementById:()=>({textContent:''})}};
  const result=vm.runInNewContext(entrySource.split('\n').find(line=>line.includes('function showGateExterior('))+'\n'+entrySource.slice(a,b)+'\ndrawPreview('+JSON.stringify({requireClean:strict})+')',ctx);return {result,logs,draws,pauses};
 }
 assert.deepEqual(sample(true),{result:false,logs:1,draws:1,pauses:1});assert.deepEqual(sample(false),{result:true,logs:1,draws:1,pauses:1});
});
function showTransaction({lose=false,recoveryFails=false,fail=true,previous=true}={}){
 const a=entrySource.indexOf('        const old=companionVisible,renderer=previewRenderer;'),b=entrySource.indexOf('      }catch(error)',a);assert.ok(a>=0&&b>a);
 const old=previous?{}:null,candidate={},calls=[],status={textContent:''};let live=5*(previous?1:0),valid=true,draws=0,hidden=0;
 const renderer={setStaticCompanions(x){calls.push(x);live=x?5:0;}};
 const context={result:{geometry:candidate},previewRenderer:renderer,companionVisible:old,current:()=>valid,companionStatus:status,
  drawPreview(options){assert.equal(options.requireClean,true);draws++;if(draws===1&&lose){valid=false;context.previewRenderer=null;context.companionVisible=null;live=0;hidden++;return false;}return draws===1?!fail:!recoveryFails;},
  hideCompanions(){hidden++;valid=false;context.companionVisible=null;renderer.setStaticCompanions(null);}
 };
 try{vm.runInNewContext('(function(){'+entrySource.slice(a,b)+'})()',context);}catch(e){assert.equal(e.message,'Room draw unavailable');}
 return {old,candidate,calls,status,live,hidden,draws,visible:context.companionVisible};
}
test('failed strict candidate draw restores and redraws old accepted GPU/CPU batch, never reports success',()=>{
 const r=showTransaction();assert.deepEqual(r.calls,[r.candidate,r.old]);assert.equal(r.draws,2);assert.equal(r.live,5);assert.equal(r.visible,r.old);assert.equal(r.status.textContent,'');
 const empty=showTransaction({previous:false});assert.deepEqual(empty.calls,[empty.candidate,null]);assert.equal(empty.live,0);assert.equal(empty.visible,null);
 const success=showTransaction({fail:false});assert.equal(success.visible,success.candidate);assert.match(success.status.textContent,/Three original companions visible/);
});
test('failed rollback and context-loss-after-upload clear private geometry, never restore stale generation',()=>{
 const failed=showTransaction({recoveryFails:true});assert.deepEqual(failed.calls,[failed.candidate,failed.old,null]);assert.equal(failed.live,0);assert.equal(failed.visible,null);assert.equal(failed.hidden,1);
 const lost=showTransaction({lose:true});assert.deepEqual(lost.calls,[lost.candidate]);assert.equal(lost.visible,null);assert.equal(lost.live,0);assert.equal(lost.hidden,1);assert.equal(lost.status.textContent,'');
});
