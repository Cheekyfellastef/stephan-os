import './spatial-workspace-carry-locomotion-v1.test.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { HOLODECK_ROOM, HOLODECK_CONSOLE, HOLODECK_TABLE } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { createHolodeckRoomGeometry } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { createCubeSolids } from '../apps/spatial-bridge/holodeck-cube-physics-v1.mjs';
import { createHolodeckComfortSolids } from '../apps/spatial-bridge/holodeck-comfort-v1.mjs';
import { consoleHit } from '../apps/spatial-bridge/holodeck-screen-input-v1.mjs';
import { SCREEN_KEYS } from '../apps/spatial-bridge/holodeck-screen-v1.mjs';
import { KEYCAP_RISE_METRES } from '../apps/spatial-bridge/holodeck-keycaps-v1.mjs';
import { createHolodeckCubeScene } from '../apps/spatial-bridge/holodeck-cube-scene-v1.mjs';
import {
  createHolodeckFurniture, createHolodeckFurnitureInteraction, FURNITURE_MATERIALS,
  SPATIAL_FURNITURE_STORAGE_KEY, furnitureFollow, furnitureGrabTarget,
} from '../apps/spatial-bridge/holodeck-furniture-v1.mjs';
import { createHolodeckAudioControls } from '../apps/spatial-bridge/holodeck-audio-v1.mjs';

const close = (actual, expected, tolerance=1e-5) =>
  assert.ok(Math.abs(actual-expected) < tolerance, `${actual} ≠ ${expected}`);
const vec = (actual,expected)=>actual.forEach((v,i)=>close(v,expected[i]));
const store = () => {
  const entries = new Map(),writes=[];
  return {writes, getItem:key=>entries.get(key)??null,
    setItem(key,value){writes.push({key,value});entries.set(key,value);}};
};
const tracked = (point) => ({transform:{
  position:{x:point[0],y:point[1],z:point[2]},
  orientation:{x:0,y:0,z:0,w:1},
}});
test('released table preserves its horizontal placement on the floor while keyboard height remains independent', () => {
  const storage=store(),furniture=createHolodeckFurniture({storage});
  furniture.setOffset('keyboard',[0.34,0.18,0.86]);
  furniture.setOffset('table',[-0.46,0.07,0.23]);
  assert.equal(storage.writes.length,0,'do not write every VR frame');
  assert.equal(furniture.flush(),true);
  assert.equal(storage.writes.length,1,'save positions together at release');
  assert.equal(storage.writes[0].key,SPATIAL_FURNITURE_STORAGE_KEY);
  const next=createHolodeckFurniture({storage});
  vec(next.getOffset('keyboard'),[0.34,0.18,0.86]);
  vec(next.getOffset('table'),[-0.46,0,0.23]);
  next.nudge('keyboard',0,0.1);
  vec(next.getOffset('table'),[-0.46,0,0.23]);
  const latest=createHolodeckFurniture({storage});
  vec(latest.getOffset('keyboard'),[0.44,0.18,0.86]);
  vec(latest.getOffset('table'),[-0.46,0,0.23]);
  latest.reset('keyboard');
  vec(latest.getOffset('table'),[-0.46,0,0.23]);
  vec(createHolodeckFurniture({storage}).getOffset('keyboard'),[0,0,0]);
});

test('out-of-room positions clamp to the room, invalid positions do not move furniture', () => {
  const storage=store(),furniture=createHolodeckFurniture({storage});
  furniture.setOffset('table',[100,100,100]);
  vec(furniture.getOffset('table'),[HOLODECK_ROOM.halfWidth-HOLODECK_TABLE.halfWidth,2.312,4.48]);
  furniture.setOffset('keyboard',[NaN,2,0]);
  vec(furniture.getOffset('keyboard'),[0,0,0]);
  furniture.flush();
  storage.setItem(SPATIAL_FURNITURE_STORAGE_KEY,JSON.stringify({
    version:1,offsets:{table:[999,0,0],keyboard:[0,0,0]},
  }));
  const restored=createHolodeckFurniture({storage});
  vec(restored.getOffset('table'),[HOLODECK_ROOM.halfWidth-HOLODECK_TABLE.halfWidth,0,0]);
  vec(restored.getOffset('keyboard'),[0,0,0]);
});

test('plastic material mass slows heavy table more than keyboard while both settle without rebound', () => {
  const start=[0,0,0],target=[0.5,0.14,0.5];
  const table=furnitureFollow(start,target,FURNITURE_MATERIALS.table.massKg,0.05);
  const keyboard=furnitureFollow(start,target,FURNITURE_MATERIALS.keyboard.massKg,0.05);
  assert.ok(table[0]>0&&table[0]<keyboard[0]&&keyboard[0]<target[0]);
  assert.deepEqual(furnitureFollow(table,target,10,0),table);
  assert.ok(FURNITURE_MATERIALS.table.massKg>FURNITURE_MATERIALS.keyboard.massKg);
  assert.equal(FURNITURE_MATERIALS.keyboard.material,'moulded-plastic');
});

test('live furniture shape/collision moves with saved position and no longer blocks the old footprint', () => {
  const furniture=createHolodeckFurniture({storage:store()});
  const before=furniture.obstacles();
  furniture.setOffset('keyboard',[0.5,0.2,1]);
  furniture.setOffset('table',[-0.3,0.1,0.3]);
  const after=furniture.obstacles();
  close(after.find(x=>x.id==='furniture:keyboard').minZ-before.find(x=>x.id==='furniture:keyboard').minZ,1);
  close(after.find(x=>x.id==='furniture:table').minX-before.find(x=>x.id==='furniture:table').minX,-0.3);
  const [table,keyboard]=[furniture.shape('table'),furniture.shape('keyboard')];
  close(table.top,HOLODECK_TABLE.top+0.1);close(keyboard.top,HOLODECK_CONSOLE.top+0.2);
  const solids=createCubeSolids(table,keyboard);
  const unshifted=createCubeSolids();
  assert.notDeepEqual(solids[1],unshifted[1]);
  const refreshed=createHolodeckComfortSolids({keyboardTilt:37,furnitureOffset:furniture.getOffset('keyboard')});
  assert.equal(refreshed.length,4);
  // Fixed atlas coordinates and ray hits translate with the moved keyboard.
  const key=SCREEN_KEYS.find(item=>item.id==='key:g');
  const flat=[
    -HOLODECK_CONSOLE.halfWidth+0.1+
      (key.x+key.w/2)*(2*HOLODECK_CONSOLE.halfWidth-0.2),
    HOLODECK_CONSOLE.top+KEYCAP_RISE_METRES,
    HOLODECK_CONSOLE.center[2]-HOLODECK_CONSOLE.halfDepth+0.06+
      (key.y+key.h/2)*(2*HOLODECK_CONSOLE.halfDepth-0.12),
  ];
  const offset=furniture.getOffset('keyboard'),origin=flat.map((v,i)=>v+offset[i]+(i===1?1:0));
  assert.equal(consoleHit(origin,[0,-1,0],0,offset)?.id,key.id);
  assert.notEqual(consoleHit(origin,[0,-1,0],0,[0,0,0])?.id,key.id);
  const geometry=createHolodeckRoomGeometry();
  assert.ok(geometry.furnitureRanges.table.positions.end>geometry.furnitureRanges.table.positions.start);
  assert.ok(geometry.furnitureRanges.keyboard.solidPositions.end>geometry.furnitureRanges.keyboard.solidPositions.start);
});

test('Quest grip moves furniture with inertia and release saves instead of snapping back', () => {
  const storage=store(),furniture=createHolodeckFurniture({storage});
  const cubeScene={getStates:()=>[]};
  const interaction=createHolodeckFurnitureInteraction({furniture,cubeScene});
  const raySpace={},gripSpace={},buttons=[{}, {pressed:false}];
  const source={targetRayMode:'tracked-pointer',gamepad:{mapping:'xr-standard',connected:true,buttons},targetRaySpace:raySpace,gripSpace};
  let position=[0,0.98,-3.7];
  const frame={session:{inputSources:[source]},getPose(space){return tracked(position);}};
  const update=time=>interaction.update({time,frame,referenceSpace:{},pose:tracked([0,1.4,-3.7]),navigation:{x:0,y:0,z:0,yaw:0},gamepads:[]});
  assert.equal(furnitureGrabTarget(position,[0,0,-1],furniture)?.id,'keyboard');
  update(0);buttons[1].pressed=true;update(16);
  assert.equal(interaction.isHolding(),true);
  position=[0.55,0.98,-3.7];update(32);update(48);update(64);
  const moved=furniture.getOffset('keyboard');
  assert.ok(moved[0]>0&&moved[0]<0.55);
  buttons[1].pressed=false;update(80);
  assert.equal(interaction.isHolding(),false);
  const released=furniture.getOffset('keyboard');
  update(96);vec(furniture.getOffset('keyboard'),released);
  vec(createHolodeckFurniture({storage}).getOffset('keyboard'),released);
  assert.equal(storage.writes.length,1);
});

test('audio devices are real browser-local tests and do not acquire mic without user action', async () => {
  const calls=[],events=[];
  const track={stop(){calls.push('stop');}};
  const devices={
    async enumerateDevices(){calls.push('enumerate');return [
      {kind:'audioinput',deviceId:'mic1',label:'Headset mic'},
      {kind:'audiooutput',deviceId:'out1',label:'Headset speakers'},
    ];},
    async getUserMedia(spec){calls.push(['getUserMedia',spec]);return {getTracks:()=>[track]};},
  };
  const audio=createHolodeckAudioControls({navigatorRef:{mediaDevices:devices},AudioContextCtor:null,onStatus:t=>events.push(t)});
  const found=await audio.listDevices();
  assert.deepEqual(found.inputs,[{id:'mic1',label:'Headset mic'}]);
  assert.deepEqual(found.outputs,[{id:'out1',label:'Headset speakers'}]);
  assert.deepEqual(calls,['enumerate']);
  const opened=await audio.testMicrophone('mic1');
  assert.equal(opened.ok,true);
  assert.equal(calls[1][1].audio.deviceId.exact,'mic1');
  audio.stopMicrophone();
  assert.equal(calls.at(-1),'stop');
  assert.equal(audio.microphoneLevel(),null);
  assert.equal((await audio.testSpeakers('out1')).ok,false);
  assert.ok(events.some(t=>t.includes('ChatGPT')));
});

test('launcher exposes persistent furniture and real device testing without inventing direct Voice control', () => {
  const page=readFileSync(new URL('../apps/spatial-bridge/quest-entry.html',import.meta.url),'utf8');
  const worker=readFileSync(new URL('../apps/spatial-bridge/service-worker.js',import.meta.url),'utf8');
  for(const marker of ['furniture-position','furniture-target','furniture-reset','furniture.flush()',
    'audio-test-microphone','audio-test-speakers','audio-voice-help','probe-capture'])assert.ok(page.includes(marker),marker);
  assert.match(worker,/holodeck-furniture-v1\.mjs/);
  assert.match(worker,/holodeck-furniture-bounds-v1\.mjs/);
  assert.match(worker,/holodeck-audio-v1\.mjs/);
  assertGateCacheContract(worker);
  const cacheVersion=/^(const CACHE_NAME = '.*-v)([1-9]\d*)(';)$/m.exec(worker);
  assert.ok(cacheVersion,'the version bump control must find the active cache key');
  const [,prefix,epoch,suffix]=cacheVersion;
  assertGateCacheContract(worker.replace(cacheVersion[0],prefix+String(Number(epoch)+1)+suffix));
  for(const asset of GATE_CACHE_MODULES) {
    assert.throws(()=>assertGateCacheContract(worker.replace("'"+asset+"',",'')),/mandatory Gate cache member/);
  }
  for(const asset of NESTED_RUNTIME_CACHE_MODULES) {
    assert.throws(()=>assertGateCacheContract(worker.replace("'"+asset+"',",'')),/mandatory nested runtime cache member/);
  }
  // The nested exception is only the audited runtime closure. A nearby tool,
  // private model, API route, or traversal must still fail the original guard.
  for(const asset of ['./tools/companion-offline-preview/preview-entry.mjs',
    './tools/companion-offline-preview/unapproved.glb','./tools/freight-lift-offline-preview/preview.mjs',
    './tools/freight-lift-offline-preview/model.mjs?private=1','./tools/private.mjs',
    './private.glb','./private.gltf','./private.glb/secret','../../shared/runtime/../secret.mjs','/api/session']) {
    assert.throws(()=>assertGateCacheContract(worker.replace('const CORE_ASSETS = [',"const CORE_ASSETS = [\n  '"+asset+"',")),/bounded public shell asset paths/);
  }
});

const GATE_CACHE_MODULES = [
  './gate-room-geometry-v1.mjs',
  './holodeck-gate-room-v1.mjs',
  './holodeck-corridor-integration-v1.mjs',
  './holodeck-multi-region-collision-v1.mjs',
];

// Exact public runtime dependencies from #1717 v31, not a generic tools path
// exception. All remain required so a cache install cannot omit a dependency.
const NESTED_RUNTIME_CACHE_MODULES = [
  './tools/companion-offline-preview/holodeck-companions-3d-v1.mjs',
  './tools/companion-offline-preview/model-admission.mjs',
  './tools/companion-offline-preview/glb-loader-v1.mjs',
  './tools/companion-offline-preview/lobster-room-geometry.mjs',
  './tools/companion-offline-preview/lobster-sample-adapter.mjs',
  './tools/companion-offline-preview/lobster-clip-selector.mjs',
  './tools/freight-lift-offline-preview/model.mjs',
];

function assertGateCacheContract(worker) {
  const prefix=/^const CACHE_PREFIX = '([^']+)';$/m.exec(worker)?.[1];
  const name=/^const CACHE_NAME = '([^']+)';$/m.exec(worker)?.[1];
  assert.equal(prefix,'stephanos-spatial-workspace-v1-');
  assert.ok(name?.startsWith(prefix),'cache key must belong to the scoped cleanup namespace');
  assert.match(name.slice(prefix.length),/^preview-camera-v[1-9]\d*$/);
  assert.ok(Number(name.split('-v').at(-1))>=14,'Gate offline cache must not reuse the v13 key');
  const array=/^const CORE_ASSETS = \[([\s\S]*?)^\];$/m.exec(worker)?.[1];
  assert.ok(array,'missing authoritative precache array');
  const assets=array.trim().split('\n').filter(line=>line.trim()).map(line=>/^\s*'([^']+)'[,]?\s*$/.exec(line)?.[1]);
  assert.ok(assets.every(asset=>typeof asset==='string'&&!/\.(?:glb|gltf)$/i.test(asset)&&(asset==='./'||/^(?:\.\/|\.{2}\/\.{2}\/shared\/(?:runtime|vr)\/)[a-z0-9._-]+$/i.test(asset)||NESTED_RUNTIME_CACHE_MODULES.includes(asset))),
    'precache must contain only bounded public shell asset paths');
  assert.equal(new Set(assets).size,assets.length,'duplicate mandatory cache asset');
  for(const asset of GATE_CACHE_MODULES) assert.ok(assets.includes(asset),'mandatory Gate cache member: '+asset);
  for(const asset of NESTED_RUNTIME_CACHE_MODULES) assert.ok(assets.includes(asset),'mandatory nested runtime cache member: '+asset);
  assert.match(worker,/event\.request\.headers\?\.has\?\.\('authorization'\)/);
  assert.match(worker,/url\.origin!==self\.location\.origin \|\| !STATIC_PATHS\.has\(url\.pathname\)/);
  assert.match(worker,/if\(url\.search&&!launcherNavigation\)return;/);
  assert.match(worker,/request\.mode==='navigate'&&url\.href===PUBLIC_LAUNCHER_ENTRY_URL\.href/);
  assert.match(worker,/launcherNavigation\?QUEST_ENTRY_URL\.href:event\.request/);
}

test('worker admits only exact public launcher navigations and keeps query state out of installed cache keys', async () => {
  const worker=readFileSync(new URL('../apps/spatial-bridge/service-worker.js',import.meta.url),'utf8');
  for(const href of ['https://fixture.invalid/stephan-os/apps/spatial-bridge/service-worker.js','http://localhost:8080/apps/spatial-bridge/service-worker.js']) {
    const listeners=new Map(),reads=[],writes=[],network=[];
    const canonical=new URL('./quest-entry.html',href);
    const normal=new URL(canonical);
    normal.searchParams.set('stephanosLauncherShellUrl',new URL('../../',href).href);
    const installed=new Response('installed shell');
    runInNewContext(worker,{
      URL,Response,
      self:{location:new URL(href),addEventListener:(name,fn)=>listeners.set(name,fn)},
      fetch:async request=>{network.push(request.url);return new Response('new shell');},
      caches:{open:async()=>({match:async key=>{reads.push(key);return installed;},put:async(...args)=>writes.push(args)})}
    });
    const request=(url,mode='navigate',opts={})=>{
      let response;
      const {headers,...rest}=opts;
      listeners.get('fetch')({request:{url:String(url),method:'GET',cache:'default',mode,headers:new Headers(headers),...rest},
        respondWith(value){response=value;},waitUntil(){}});
      return response;
    };
    for(const [url,mode,opts] of [
      [new URL(canonical.pathname,'https://outside.invalid'),'navigate',{}],
      [new URL('./private.glb',href),'navigate',{}],
      [new URL('./holodeck-room-v1.mjs?private=1',href),'navigate',{}],
      [new URL('./quest-entry.html?private=1',href),'navigate',{}],
      [normal.href+'&private=1','navigate',{}],
      [normal.href+'&'+normal.search.slice(1),'navigate',{}],
      [normal.href+'#fragment','navigate',{}],
      [normal.href.replace('%3A','%3a'),'navigate',{}],
      [normal.href.replace(encodeURIComponent(new URL('../../',href).href),encodeURIComponent('https://outside.invalid/')),'navigate',{}],
      [normal,'cors',{}],
      [normal,'navigate',{method:'POST'}],
      [normal,'navigate',{method:'HEAD'}],
      [normal,'navigate',{cache:'no-store'}],
      [normal,'navigate',{headers:{authorization:'Bearer fixture'}}],
    ])assert.equal(request(url,mode,opts),undefined,`must bypass: ${url} ${mode} ${JSON.stringify(opts)}`);
    assert.deepEqual(network,[]);assert.deepEqual(reads,[]);assert.deepEqual(writes,[]);
    assert.equal(await request(normal),installed);
    assert.deepEqual(network,[normal.href]);assert.deepEqual(reads,[canonical.href]);assert.deepEqual(writes,[]);
  }
});
