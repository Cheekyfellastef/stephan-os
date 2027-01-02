import test from 'node:test';
import assert from 'node:assert/strict';
import { createHolodeckCubeScene } from '../apps/spatial-bridge/holodeck-cube-scene-v1.mjs';
import { createHolodeckCubeStore, CUBE_STORAGE_KEY, validateSavedCubes } from '../apps/spatial-bridge/holodeck-cube-store-v1.mjs';
import { createHolodeckCubeInteraction } from '../apps/spatial-bridge/holodeck-cube-interaction-v1.mjs';
import { createHolodeckCubeGeometry } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { enterHolodeckBaseline } from '../apps/spatial-bridge/holodeck-baseline-v0.mjs';
import { HOLODECK_CUBES, HOLODECK_ROOM, HOLODECK_TABLE } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
const close=(a,b,t=0.001)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
const run=(scene,seconds=8)=>{for(let i=0;i<seconds*120;i++)scene.advance(1/120);};
const move=(scene,id,position,q)=>{const p=scene.getBody(id);p.grab('setup');p.moveHeld(position,q);p.release();};
const hand=(state,extra={})=>({id:'quest:left',kind:'quest',position:[...state.position],orientation:[0,0,0,1],
  rayOrigin:state.position.map((v,i)=>v+(i===2?0.3:0)),forward:[0,0,-1],
  grab:false,throw:false,reset:false,reach:0,rotate:0,...extra});

test('both rendered and physical edges are 57 and 114 mm; defaults are separate on the table',()=>{
  const scene=createHolodeckCubeScene();
  assert.deepEqual(scene.getStates().map(c=>c.size),[0.057,0.114]);
  close(HOLODECK_CUBES[1].size/HOLODECK_CUBES[0].size,2);
  for(const state of scene.getStates()) {
    const g=createHolodeckCubeGeometry(state);
    for(let axis=0;axis<3;axis++) {
      const values=g.solidPositions.filter((_,i)=>i%3===axis);
      close(Math.max(...values)-Math.min(...values),state.size);
    }
    close(state.position[1]-state.size/2,HOLODECK_TABLE.top+0.008);
  }
});

test('both sizes drop onto the table and collide with walls and floor',()=>{
  const scene=createHolodeckCubeScene();
  for(const id of ['small','large']) {
    const cube=scene.getBody(id),x=id==='small'?-0.4:0.4;
    move(scene,id,[x,2,-2.2]);run(scene);
    close(cube.getState().position[1]-cube.getState().size/2,0.888);
    move(scene,id,[id==='small'?-2:2,2,HOLODECK_ROOM.frontZ+6]);cube.release([0,1,-8],[3,2,1]);
    let bounced=false;
    for(let i=0;i<1800;i++) {scene.advance(1/120);const s=cube.getState();assert.ok(s.position[2]>HOLODECK_ROOM.frontZ);if(s.position[2]<HOLODECK_ROOM.frontZ+1&&s.velocity[2]>0)bounced=true;}
    assert.ok(bounced);close(cube.getState().position[1],cube.getState().size/2);
  }
});

test('a held cube cannot cross the other cube, and a stack falls when its support moves',()=>{
  const scene=createHolodeckCubeScene(),small=scene.getBody('small'),large=scene.getBody('large');
  move(scene,'large',[2,1.4,0]);run(scene);
  small.grab('left');small.moveHeld([1.5,1,0]);small.moveHeld([1.5,0.03,0]);small.moveHeld([3,0.03,0]);
  assert.ok(small.getState().position[0]<large.getState().position[0]);
  small.moveHeld([1.5,1,0]);small.moveHeld([2,1,0]);small.release();run(scene);
  close(small.getState().position[1],0.114+0.057/2,0.002);
  assert.equal(small.getState().sleeping,true);
  large.grab('right');large.moveHeld([3,0.0571,0]);
  run(scene);close(small.getState().position[1],0.057/2);
});

test('Quest hands can own different cubes and releasing one does not release the other',()=>{
  const scene=createHolodeckCubeScene(),interaction=createHolodeckCubeInteraction({scene});
  const left=hand(scene.getStates()[0]),right=hand(scene.getStates()[1],{id:'quest:right'});
  interaction.update({time:0,hands:[left,right]});
  interaction.update({time:20,hands:[{...left,grab:true},{...right,grab:true}]});
  assert.deepEqual(scene.getStates().map(c=>c.heldBy),['quest:left','quest:right']);
  interaction.update({time:40,hands:[left,{...right,grab:true}]});
  assert.equal(scene.getStates()[0].heldBy,null);assert.equal(scene.getStates()[1].heldBy,'quest:right');
  interaction.stop();assert.ok(scene.getStates().every(c=>!c.heldBy));
});

test('Xbox selects and throws the large cube independently, then X recalls that cube',()=>{
  const scene=createHolodeckCubeScene(),interaction=createHolodeckCubeInteraction({scene});
  const originalSmall=scene.getStates()[0].position;
  const xbox=hand(scene.getStates()[1],{id:'xbox:0',kind:'xbox'});
  interaction.update({time:0,hands:[xbox]});
  interaction.update({time:20,hands:[{...xbox,grab:true}]});
  assert.equal(scene.getStates()[1].heldBy,'xbox:0');assert.equal(scene.getStates()[0].heldBy,null);
  interaction.update({time:40,hands:[{...xbox,grab:true,throw:true}]});
  assert.ok(scene.getStates()[1].velocity[2]<-2);
  interaction.update({time:60,hands:[{...xbox,reset:true}]});
  assert.deepEqual(scene.getStates()[1].position,HOLODECK_CUBES[1].center);
  assert.deepEqual(scene.getStates()[0].position,originalSmall);
});

test('both exact resting poses survive a new workspace and have no restored ownership',()=>{
  const storage=memory(),scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  move(scene,'small',[-0.6,1.2,-2.2]);move(scene,'large',[2,1.5,0]);run(scene);
  scene.checkpoint(1000,true);const before=scene.getStates();
  const restored=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  assert.deepEqual(restored.getStates(),before);
  run(restored);assert.deepEqual(restored.getStates(),before);
  assert.ok(before.every(c=>!c.heldBy));
});

test('restore does not displace a cube whose saved position occupies the other default slot',()=>{
  const storage=memory(),scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  move(scene,'large',[2,1.5,0]);run(scene);
  move(scene,'small',[0.28,1.2,-2.2]);run(scene);scene.checkpoint(1000,true);
  const restored=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  assert.deepEqual(restored.getStates(),scene.getStates());
});

test('leaving while held flushes the latest pose without a stuck grip or artificial throw',()=>{
  const storage=memory(),scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  const body=scene.getBody('large');body.grab('quest:left');body.moveHeld([2,1.7,0]);
  scene.checkpoint(10);body.moveHeld([2.2,1.8,0]);scene.stop();
  const restored=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  assert.deepEqual(restored.getStates()[1].position,[2.2,1.8,0]);
  assert.equal(restored.getStates()[1].heldBy,null);assert.deepEqual(restored.getStates()[1].velocity,[0,0,0]);
  run(restored);close(restored.getStates()[1].position[1],0.114/2);
});

test('malformed, out-of-room, duplicate and non-finite saved records safely use defaults',()=>{
  const storage=memory();
  const base={version:1,cubes:createHolodeckCubeScene().getStates()};
  for(const raw of ['{broken',JSON.stringify({version:1,cubes:[]}),
    JSON.stringify({...base,cubes:[base.cubes[0],base.cubes[0]]}),
    JSON.stringify({...base,cubes:base.cubes.map(c=>({...c,position:[999,0,0]}))}),
    JSON.stringify({...base,cubes:base.cubes.map(c=>({...c,orientation:[0,0,0,0]}))})]) {
    storage.setItem(CUBE_STORAGE_KEY,raw);
    const scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
    assert.deepEqual(scene.getStates().map(c=>c.position),HOLODECK_CUBES.map(c=>c.center));
  }
  assert.equal(validateSavedCubes({...base,cubes:base.cubes.map(c=>({...c,velocity:[NaN,0,0]}))}),null);
});

test('blocked/full storage warns without breaking physics; future saves are never overwritten',()=>{
  for(const storage of [{getItem(){throw Error('blocked');}}, {getItem:()=>null,setItem(){throw Error('full');}}]) {
    const messages=[],scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage,onStatus:m=>messages.push(m)})});
    move(scene,'large',[2,1,0]);scene.stop();run(scene);
    assert.ok(messages.some(m=>/unavailable|Could not save/.test(m)));
    close(scene.getStates()[1].position[1],0.057);
  }
  const storage=memory(),future=JSON.stringify({version:2,cubes:[]});storage.setItem(CUBE_STORAGE_KEY,future);
  const scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});move(scene,'large',[2,1,0]);scene.stop();
  assert.equal(storage.getItem(CUBE_STORAGE_KEY),future);
});

test('an older open workspace cannot replace a save made by another window',()=>{
  const storage=memory(),messages=[];
  const old=createHolodeckCubeScene({store:createHolodeckCubeStore({storage,onStatus:m=>messages.push(m)})});
  const newer=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  move(newer,'large',[2,1,0]);newer.stop();const saved=storage.getItem(CUBE_STORAGE_KEY);
  move(old,'small',[-2,1,0]);old.stop();
  assert.equal(storage.getItem(CUBE_STORAGE_KEY),saved);assert.match(messages.at(-1),/another window/);
});

test('entering and ending VR uses the existing room and flushes it for the next visit',async()=>{
  const storage=memory(),scene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  move(scene,'large',[2,1,0]);run(scene);
  const before=scene.getStates(),callbacks={};let rendered;
  const session={inputSources:[],visibilityState:'visible',renderState:{},
    updateRenderState(s){Object.assign(this.renderState,s);},requestReferenceSpace:async()=>({}),
    addEventListener:(n,fn)=>callbacks[n]=fn,requestAnimationFrame:fn=>callbacks.frame=fn,
    end:async()=>callbacks.end()};
  const result=await enterHolodeckBaseline({cubeScene:scene,
    navigatorRef:{xr:{requestSession:async()=>session}},canvas:{getContext:()=>({})},xrWebGLLayerCtor:class{},
    rendererFactory:()=>({geometry:{},drawFrame:(_f,_r,data)=>{rendered=data;},dispose(){}})});
  assert.equal(result.ok,true);
  callbacks.frame(0,{session,getViewerPose:()=>({transform:{position:{x:0,y:1.6,z:0},orientation:{x:0,y:0,z:0,w:1}}})});
  assert.deepEqual(rendered.cube.cubes.map(c=>c.position),before.map(c=>c.position));
  await session.end();
  const restored=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
  assert.deepEqual(restored.getStates(),before);
});

// Synthetic tracked XR inputs exercise the ordinary adapter arbitration and
// checkpoint/render payload; supplied frame timestamps are deterministic and
// never change production tracking/timeout guards. No physical headset claim.
import { createHolodeckFurniture } from '../apps/spatial-bridge/holodeck-furniture-v1.mjs';
import { cubeDirectGripTargeted,cubeTargeted,cubeTableSolids,firstTableRayHit } from '../apps/spatial-bridge/holodeck-cube-interaction-v1.mjs';
const xrPose=(p,q=[0,0,0,1])=>({transform:{position:{x:p[0],y:p[1],z:p[2]},orientation:{x:q[0],y:q[1],z:q[2],w:q[3]}}});
async function persistenceAdapter(storage=memory()){
  const furniture=createHolodeckFurniture({storage}),scene=createHolodeckCubeScene({furniture,store:createHolodeckCubeStore({storage})});
  const callbacks={},hands=new Map(),pads=[];let rendered,time=0;
  const session={inputSources:[],visibilityState:'visible',renderState:{},
    updateRenderState(s){Object.assign(this.renderState,s);},requestReferenceSpace:async()=>({}),
    addEventListener:(n,fn)=>callbacks[n]=fn,requestAnimationFrame:fn=>callbacks.frame=fn,
    end:async()=>callbacks.end()};
  const head=xrPose([0,1.2,0]);
  const result=await enterHolodeckBaseline({cubeScene:scene,furniture,
    navigatorRef:{xr:{requestSession:async()=>session},getGamepads:()=>pads},canvas:{getContext:()=>({})},xrWebGLLayerCtor:class{},
    rendererFactory:()=>({geometry:{room:HOLODECK_ROOM,obstacles:[]},
      drawFrame:(_f,_r,data)=>{rendered=data;return {poseAvailable:true,viewCount:2};},dispose(){}})});
  assert.equal(result.ok,true,result.reason);
  function source(side,p,q=[0,0,0,1],rayP=p,rayQ=q){
    let hand=hands.get(side);
    if(!hand){hand={handedness:side,targetRayMode:'tracked-pointer',gripSpace:{},targetRaySpace:{},
      gamepad:{mapping:'xr-standard',connected:true,axes:[0,0,0,0],buttons:Array.from({length:7},()=>({pressed:false,value:0}))}};
      hands.set(side,hand);session.inputSources.push(hand);}
    hand.grip=xrPose(p,q);hand.ray=xrPose(rayP,rayQ);return hand;
  }
  function squeeze(side,on){const button=hands.get(side).gamepad.buttons[1];button.pressed=on;button.value=Number(on);}
  function step(n=1,ms=16){for(let i=0;i<n;i++){callbacks.frame(time,{session,getViewerPose:()=>head,
    getPose:space=>{for(const h of hands.values()){if(space===h.gripSpace)return h.grip;if(space===h.targetRaySpace)return h.ray;}return null;}});time+=ms;}}
  return {furniture,scene,storage,source,squeeze,step,session,get rendered(){return rendered;}};
}
test('ordinary tracked Touch grip wins against table rim; settled pose and real render geometry reproduce after new session',async()=>{
  const a=await persistenceAdapter(),before=a.scene.getStates(),small=before[0];
  a.source('right',small.position);a.step();a.squeeze('right',true);a.step(12);
  assert.match(a.scene.getStates()[0].heldBy,/quest:right/);assert.deepEqual(a.furniture.getOffset('table'),[0,0,0]);
  a.source('right',[0,1.35,-2.14]);a.step(12);a.source('right',[1.7,1.35,-2.14]);a.step(20);
  a.source('right',[1.7,.14,-2.14]);a.step(24);a.squeeze('right',false);a.step(180);
  const saved=a.storage.getItem(CUBE_STORAGE_KEY),settled=a.scene.getStates();
  assert.ok(settled[0].sleeping);assert.equal(settled[0].heldBy,null);assert.notDeepEqual(settled[0].position,small.position);
  assert.deepEqual(settled[1],before[1]);assert.deepEqual(a.rendered.cube.cubes[0].position,settled[0].position);
  const vertices=Array.from(createHolodeckCubeGeometry(a.rendered.cube.cubes[0]).solidPositions);
  await a.session.end();const b=await persistenceAdapter(a.storage);b.step();
  assert.deepEqual(b.scene.getStates(),settled);assert.equal(b.storage.getItem(CUBE_STORAGE_KEY),saved);
  assert.deepEqual(Array.from(createHolodeckCubeGeometry(b.rendered.cube.cubes[0]).solidPositions),vertices);
  await b.session.end();
});
test('ordinary unrelated direct table grip still moves table and supported cube by same vector, without acquiring cube',async()=>{
  const a=await persistenceAdapter(),before=a.scene.getStates();
  a.source('left',[-1,.9,-2.2]);a.step();a.squeeze('left',true);a.step();
  a.source('left',[-1,.9,-1.8]);a.step(25);a.squeeze('left',false);a.step();
  const delta=a.furniture.getOffset('table');assert.ok(delta[2]>0);assert.equal(delta[1],0);
  for(const [i,cube] of a.scene.getStates().entries()){
    assert.equal(cube.heldBy,null);for(let j=0;j<3;j++)close(cube.position[j],before[i].position[j]+delta[j],1e-6);
  }
  await a.session.end();
});
test('translated table blocks beneath-table direct and ray targeting; actual above-table Touch remains eligible',async()=>{
  for(const mode of ['direct','ray','above']){
    const a=await persistenceAdapter();a.furniture.setOffset('table',[2,0,0]);
    const small=a.scene.getStates()[0];close(small.position[0],2);
    const below=[2,.84,-2.16],lower=[2,.60,-2.2],up=[Math.SQRT1_2,0,0,Math.SQRT1_2];
    const p=mode==='direct'?below:mode==='ray'?lower:small.position,q=mode==='ray'?up:[0,0,0,1];
    a.source('right',p,q);a.step();a.squeeze('right',true);a.step(10);
    const held=a.scene.getStates()[0].heldBy;
    if(mode==='above')assert.match(held,/quest:right/);else assert.equal(held,null,mode);
    await a.session.end();
  }
});
test('actual ray pickup ahead of physical table top beats forgiving grab rim; large and small keep independent owners',async()=>{
  const a=await persistenceAdapter(),small=a.scene.getStates()[0],large=a.scene.getStates()[1],p=[0,1.2,-1.6],angle=-Math.atan2(p[1]-small.position[1],.6);
  a.source('left',p,[Math.sin(angle/2),0,0,Math.cos(angle/2)]);a.source('right',large.position);
  a.step();a.squeeze('left',true);a.squeeze('right',true);a.step(15);
  const held=a.scene.getStates();assert.match(held[0].heldBy,/quest:left/);assert.match(held[1].heldBy,/quest:right/);
  a.squeeze('left',false);a.step();assert.equal(a.scene.getStates()[0].heldBy,null);assert.match(a.scene.getStates()[1].heldBy,/quest:right/);
  a.squeeze('right',false);a.step();await a.session.end();
});
test('qualified table occlusion rejects unavailable/malformed geometry rather than granting new eligibility',()=>{
  const cube={position:[2,.9166,-2.2],size:.057},intent={kind:'quest',position:[2,.84,-2.16],rayOrigin:[2,.6,-2.2],forward:[0,1,0]};
  for(const bad of [null,[],[null],[[[[0,0,0],1]]],[[[[NaN,1,0],2],[[1,0,0],4],[[0,1,0],1],[[0,0,1],1]]]]){
    assert.equal(firstTableRayHit(intent.rayOrigin,intent.forward,bad),null);assert.equal(cubeDirectGripTargeted(intent,cube,bad),false);assert.equal(cubeTargeted(intent,cube,bad),false);
  }
  const a=createHolodeckFurniture({storage:memory()});assert.equal(cubeTableSolids({solids(){throw Error('unavailable')}}),null);
  a.setOffset('table',[2,0,0]);const solids=cubeTableSolids(a);
  assert.equal(cubeDirectGripTargeted(intent,cube,solids),false);assert.equal(cubeTargeted(intent,cube,solids),false);
});
test('normal tracked grip cannot carry through table or solid room wall, and tracking-gap safe drop stays enforced',async()=>{
  const a=await persistenceAdapter(),small=a.scene.getStates()[0];
  a.source('left',small.position);a.step();a.squeeze('left',true);a.step();
  assert.match(a.scene.getStates()[0].heldBy,/quest:left/);
  a.source('left',[0,.4,-2.14]);a.step(30);const blocked=a.scene.getStates()[0];
  assert.ok(blocked.position[1]-blocked.size/2>=.8879,'table must remain solid');
  a.source('left',[0,1.4,-2.14]);a.step(20);a.source('left',[30,1.4,-2.14]);a.step(250);
  assert.ok(a.scene.getStates()[0].position[0]+small.size/2<HOLODECK_ROOM.halfWidth+.001,'room wall must remain solid');
  a.step(1,300);a.step();assert.equal(a.scene.getStates()[0].heldBy,null,'tracking gap still safely drops');
  await a.session.end();
});
