import assert from 'node:assert/strict';
import test from 'node:test';
import { GATE_SOUND_ANCHOR, GATE_SOUND_PILOT, createGateLocalSoundPilot } from '../apps/spatial-bridge/gate-local-sound-pilot.mjs';
import { TRANSFORMED_GATE_PLANE } from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';

const pose = (dx=0) => ({ position: [dx===0 ? GATE_SOUND_ANCHOR[0] : GATE_SOUND_ANCHOR[0]+dx, ...GATE_SOUND_ANCHOR.slice(1)], forward: [0,0,-2], up: [0,3,0] });
const param = () => ({
  log: [],
  setValueAtTime(v,t) { this.log.push(['set',v,t]); },
  linearRampToValueAtTime(v,t) { this.log.push(['ramp',v,t]); },
});
const axes = prefix => Object.fromEntries([...'XYZ'].map(k=>[prefix+k,param()]));
class Context {
  static all = [];
  constructor() {
    this.currentTime=2;
    this.destination={};
    this.state='suspended';
    this.listener={...axes('position'), ...axes('forward'), ...axes('up')};
    this.events=new Map();
    this.closeCount=0;
    Context.all.push(this);
  }
  node() { return {connect(target) { this.to=target; },disconnect() { this.disconnected=true; }}; }
  createGain() { return this.gain={...this.node(), gain:param()}; }
  createPanner() { return this.panner={...this.node(), ...axes('position')}; }
  createOscillator() {
    return this.source={...this.node(), frequency:param(), stops:[],
      start(t) { this.startedAt=t; }, stop(t) { this.stops.push(t); }};
  }
  resume() { this.state='running'; return Promise.resolve(); }
  close() { this.closeCount++; this.state='closed'; return Promise.resolve(); }
  addEventListener(event,handler) { this.events.set(event,handler); }
  removeEventListener(event,handler) { if(this.events.get(event)===handler)this.events.delete(event); }
}
const start = (Ctor=Context, gesture=()=>true) => {
  const pilot=createGateLocalSoundPilot({AudioContextCtor:Ctor,hasUserGesture:gesture});
  pilot.setListenerPose(pose()); pilot.setEnabled(true);
  return pilot;
};

test('default mute, opt-in, pose and real gesture are independent prerequisites', async ()=>{
  const count=Context.all.length;
  let gesture=false;
  const pilot=createGateLocalSoundPilot({AudioContextCtor:Context,hasUserGesture:()=>gesture});
  assert.equal(await pilot.playFromGesture(),false);
  assert.equal(pilot.setEnabled('true'),false);
  pilot.setEnabled(true);
  assert.equal(await pilot.playFromGesture(),false);
  pilot.setListenerPose(pose());
  assert.equal(await pilot.playFromGesture(),false);
  assert.equal(Context.all.length,count);
  gesture=true;
  assert.equal(await pilot.playFromGesture(),true);
  assert.equal(Context.all.length,count+1);
  pilot.dispose();
});

test('actual transformed Gate anchor, supplied finite pose, HRTF and short quiet envelope', async ()=>{
  const pilot=start();
  assert.deepEqual([GATE_SOUND_ANCHOR[0],GATE_SOUND_ANCHOR[2]],[TRANSFORMED_GATE_PLANE.x,TRANSFORMED_GATE_PLANE.z]);
  // Coincident source must be finite and proves no relative-coordinate singularity.
  assert.equal(await pilot.playFromGesture(),true);
  const c=Context.all.at(-1);
  assert.deepEqual([...'XYZ'].map(k=>c.panner['position'+k].log[0][1]),GATE_SOUND_ANCHOR);
  assert.deepEqual([...'XYZ'].map(k=>c.listener['position'+k].log[0][1]),GATE_SOUND_ANCHOR);
  assert.deepEqual([...'XYZ'].map(k=>c.listener['forward'+k].log[0][1]),[0,0,-1]);
  assert.equal(c.panner.panningModel,'HRTF');
  assert.equal(c.panner.distanceModel,'inverse');
  assert.equal(c.panner.maxDistance,10);
  assert.equal(c.source.type,'sine');
  assert.deepEqual(c.gain.gain.log,[['set',0,2],['ramp',GATE_SOUND_PILOT.peak,2.035],['ramp',0,2.24]]);
  assert.deepEqual(c.source.stops,[2.24]);
  assert.ok(GATE_SOUND_PILOT.peak<=0.03 && GATE_SOUND_PILOT.seconds<=0.25);
  assert.equal(c.source.to,c.gain);
  assert.equal(c.gain.to,c.panner);
  assert.equal(c.panner.to,c.destination);
  assert.equal(await pilot.playFromGesture(),false);
  c.source.onended();
  assert.equal(c.closeCount,1);
  assert.ok([c.source,c.panner,c.gain].every(n=>n.disconnected));
  assert.equal(c.events.size,0);
  pilot.dispose();
});

test('listener moves using supplied pose only; range loss and invalid axes synchronously disconnect', async ()=>{
  const pilot=start();
  await pilot.playFromGesture(); let c=Context.all.at(-1);
  assert.equal(pilot.setListenerPose({...pose(2),forward:[1,0,0]}),true);
  assert.equal(c.listener.positionX.log.at(-1)[1],GATE_SOUND_ANCHOR[0]+2);
  assert.equal(c.listener.forwardX.log.at(-1)[1],1);
  assert.equal(pilot.setListenerPose(pose(11)),false);
  assert.equal(c.source.disconnected,true);
  assert.equal(await pilot.playFromGesture(),false);
  pilot.setListenerPose(pose());
  await pilot.playFromGesture(); c=Context.all.at(-1);
  assert.equal(pilot.setListenerPose({...pose(),up:[0,0,1]}),false);
  assert.equal(c.source.disconnected,true);
  pilot.dispose();
});

test('pending resume never creates a source after Exit, opt-out or disposal', async ()=>{
  for(const action of ['exitGateRoom','dispose','optOut']){
    let complete;
    class Slow extends Context { resume() {return new Promise(resolve=>{complete=()=>{this.state='running';resolve();};});} }
    const pilot=start(Slow);
    const first=pilot.playFromGesture();
    assert.equal(await pilot.playFromGesture(),false);
    const c=Context.all.at(-1);
    if(action==='optOut')pilot.setEnabled(false);else pilot[action]();
    assert.equal(await first,false);
    complete();
    await Promise.resolve();
    assert.equal(c.source,undefined);
    assert.equal(c.closeCount,1);
    assert.equal(await pilot.playFromGesture(),false);
    pilot.dispose();
  }
});

test('active exit, close, and browser interruption leave no node connected', async ()=>{
  for(const action of ['exitGateRoom','dispose','interrupt']){
    const pilot=start();
    await pilot.playFromGesture();
    const c=Context.all.at(-1);
    if(action==='interrupt'){
      c.state='suspended'; c.events.get('statechange')();
    } else pilot[action]();
    assert.ok([c.source,c.panner,c.gain].every(n=>n.disconnected));
    assert.equal(c.closeCount,1);
    assert.equal(c.events.size,0);
    if(action==='dispose')assert.equal(pilot.setEnabled(true),false);
    pilot.dispose();
    assert.equal(c.closeCount,1);
  }
});

test('unsupported audio APIs and failed resume never play and clean up', async ()=>{
  const noApi=start(null);
  assert.equal(await noApi.playFromGesture(),false);
  class BadResume extends Context { resume() { return Promise.reject(new Error('Blocked')); } }
  const fail=start(BadResume);
  assert.equal(await fail.playFromGesture(),false);
  assert.equal(Context.all.at(-1).source,undefined);
  assert.equal(Context.all.at(-1).closeCount,1);
});

test('old WebAudio axis methods accept the same anchor and supplied pose', async ()=>{
  class Legacy extends Context {
    constructor(){super(); this.listener={
      setPosition(...v){this.position=v;},setOrientation(...v){this.orientation=v;} };}
    createPanner(){return this.panner={...this.node(),setPosition(...v){this.position=v;}};}
  }
  const pilot=start(Legacy);
  assert.equal(await pilot.playFromGesture(),true);
  const c=Context.all.at(-1);
  assert.deepEqual(c.panner.position,GATE_SOUND_ANCHOR);
  assert.deepEqual(c.listener.orientation,[0,0,-1,0,1,0]);
  pilot.dispose();
});


import { attachGateSoundPreview } from '../apps/spatial-bridge/gate-local-sound-pilot.mjs';
import { readFile } from 'node:fs/promises';

function ui(pilot) {
  const map=new Map();
  const button={disabled:false,addEventListener(name,fn){map.set(name,fn);},
    removeEventListener(name,fn){if(map.get(name)===fn)map.delete(name);}};
  const status={textContent:''};
  const control=attachGateSoundPreview({button,status,pilot});
  return {button,status,control,click:event=>map.get('click')?.(event)};
}
function dummy() {
  const calls=[];
  let resolve;
  const pilot={
    setListenerPose(pose){calls.push(['pose',pose]);return true;},
    setEnabled(value){calls.push(['enabled',value]);return true;},
    playFromGesture(){calls.push(['play']);return new Promise(r=>{resolve=r;});},
    exitGateRoom(){calls.push(['exit']);},dispose(){calls.push(['dispose']);},
  };
  return {pilot,calls,finish:val=>resolve?.(val)};
}
const camera={eye:[0,1.6,9.4],target:[0,1.6,10.4]};
test('preview control updates one rendered camera pose and admits only trusted local gesture', async()=>{
  const d=dummy(), h=ui(d.pilot);
  assert.equal(h.button.disabled,true);
  await h.click({isTrusted:true});
  assert.equal(h.control.updateFrame(camera,false),false);
  assert.equal(h.control.updateFrame(camera,true),true);
  assert.equal(h.button.disabled,false);
  assert.deepEqual(d.calls.filter(([x])=>x==='pose'),[['pose',{position:camera.eye,forward:[0,0,1],up:[0,1,0]}]]);
  await h.click({isTrusted:false});
  assert.equal(d.calls.some(([x])=>x==='play'),false);
  const click=h.click({isTrusted:true});
  assert.equal(h.button.disabled,true);
  await h.click({isTrusted:true});
  assert.equal(d.calls.filter(([x])=>x==='play').length,1);
  d.finish(true);await click;
  assert.match(h.status.textContent,/One local/);
  assert.equal(h.button.disabled,false);
  h.control.dispose();
});

test('leaving the Gate, pause and dispose reject late UI and remove listeners',async()=>{
  for(const exit of ['walk-out','pause','dispose']){
    const d=dummy(),h=ui(d.pilot);
    h.control.updateFrame(camera,true);
    const click=h.click({isTrusted:true});
    if(exit==='walk-out')h.control.updateFrame(camera,false);
    else h.control[exit]();
    d.finish(true);await click;
    assert.equal(h.button.disabled,true);
    assert.match(h.status.textContent,/^Muted/);
    assert.equal(d.calls.filter(([x])=>x==='play').length,1);
    h.control.dispose();
    await h.click({isTrusted:true});
    assert.equal(d.calls.filter(([x])=>x==='play').length,1);
    assert.equal(d.calls.filter(([x])=>x==='dispose').length,1);
  }
});

test('normal source retains preview renderer/controls; sound tracks one draw camera and caches its local module', async()=>{
  const get=path=>readFile(new URL(path, import.meta.url),'utf8');
  const [entry,cache,source]=await Promise.all([get('../apps/spatial-bridge/quest-entry.html'),get('../apps/spatial-bridge/service-worker.js'),get('../apps/spatial-bridge/gate-local-sound-pilot.mjs')]);
  assert.match(entry,/id="gate-preview-sound-once"[^>]* disabled/);
  assert.match(entry,/import \{ createHolodeckAudioControls \} from '\.\/holodeck-audio-v1\.mjs';/);
  assert.match(entry,/id="preview-walk-mode" aria-pressed="false" disabled/);
  assert.match(entry,/id="audio-test-speakers"/);
  assert.match(entry,/const frameCamera = previewControls\.getCamera[^;]+;\s*previewRenderer\.drawPreview\(\{ cube:\{cubes,frameRateSample\}, \.\.\.frameCamera,freightHeight:freightDemo\?\.snapshot\(\)\.height\?\?MANUFACTURING_FLOOR \}\)/);
  assert.equal((entry.match(/gatePreviewSound\.updateFrame/g)||[]).length,1);
  assert.match(entry,/if \(document.hidden\) \{ gatePreviewSound\.pause\(\)/);
  assert.match(entry,/if\(event.persisted\)gatePreviewSound\.pause\(\);else gatePreviewSound\.dispose\(\)/);
  assert.match(entry,/immersiveActive = true;\s*gatePreviewSound\.pause\(\)/);
  assert.match(cache,/const CACHE_NAME = 'stephanos-spatial-workspace-v1-preview-camera-v44';/);
  assert.match(cache,/'\.\/gate-local-sound-pilot\.mjs'/);
  assert.doesNotMatch(source,/getUserMedia|enumerateDevices|MediaRecorder|getDisplayMedia|\bfetch\(|getViewerPose|requestAnimationFrame/);
});


test('stuck resume times out to muted usable control; late provider does not play',async()=>{
  let finish;
  class Stuck extends Context {resume(){return new Promise(r=>{finish=()=>{this.state='running';r();};});}}
  const pilot=createGateLocalSoundPilot({AudioContextCtor:Stuck,hasUserGesture:()=>true,resumeTimeoutMs:8});
  const h=ui(pilot);h.control.updateFrame({eye:pose().position,target:[GATE_SOUND_ANCHOR[0],1.47,GATE_SOUND_ANCHOR[2]+1]},true);
  const pending=h.click({isTrusted:true});
  assert.equal(h.button.disabled,true);
  await h.click({isTrusted:true});
  const c=Context.all.at(-1);
  await pending;
  assert.equal(h.button.disabled,false);
  assert.match(h.status.textContent,/Sound not scheduled\. Muted/);
  assert.equal(c.closeCount,1);
  finish();await Promise.resolve();
  assert.equal(c.source,undefined);
  h.control.dispose();
});


test('render error branch pauses audio rather than publishing its pose, without changing legacy draw status', async()=>{
  const html=(await readFile(new URL('../apps/spatial-bridge/quest-entry.html',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
  const branch=html.match(/if \(renderError !== gl\.NO_ERROR\) \{([\s\S]*?)\} else \{([\s\S]*?)\n        \}\n        canvas\.style\.border = '';\n        return true;/);
  assert.ok(branch,'preview still leaves legacy return outside the audio-only branch');
  assert.match(branch[1],/gatePreviewSound\.pause\(\)/);
  assert.match(branch[1],/if\(requireClean===true\)return false;/);
  assert.doesNotMatch(branch[1].replace('if(requireClean===true)return false;',''),/gatePreviewSound\.updateFrame|return false/);
  assert.match(branch[2],/gatePreviewSound\.updateFrame\(frameCamera,cameraInGateRoom\)/);
});

test('missing optional Gate cue does not block entry; delayed import cannot attach after disposal', async()=>{
  const entry=await readFile(new URL('../apps/spatial-bridge/quest-entry.html',import.meta.url),'utf8');
  assert.doesNotMatch(entry,/import\s*\{\s*attachGateSoundPreview\s*\}\s*from/);
  const binding=entry.match(/const gatePreviewSound=\(\(\)=>\{[\s\S]*?\n    \}\)\(\);/);
  assert.ok(binding,'entry contains the actual optional adapter');
  const instantiate=new Function('document','load',binding[0].replace('const gatePreviewSound=','return ').replace("import('./gate-local-sound-pilot.mjs')","load()"));
  for(const mode of ['missing','normal','late']){
    let resolve,reject;const pending=new Promise((a,b)=>{resolve=a;reject=b;});
    const button={disabled:false},status={textContent:''};
    let loads=0,attached=0,frames=0,paused=0,disposed=0;
    const adapter=instantiate({getElementById:id=>id.endsWith('once')?button:status},()=>{loads++;return pending;});
    assert.equal(button.disabled,true);
    assert.equal(loads,0,'optional module must not compete with startup');
    assert.equal(adapter.updateFrame(camera,false),false);
    assert.equal(loads,0,'outside Gate Room never starts the optional loader');
    assert.equal(adapter.updateFrame(camera,true),false);
    assert.equal(adapter.updateFrame(camera,true),false);
    assert.equal(loads,1,'one load only on first actual Gate frame');
    if(mode==='late')adapter.dispose();
    if(mode==='missing')reject(Error('missing optional module'));
    else resolve({attachGateSoundPreview(){attached++;return {updateFrame(){frames++;return true;},pause(){paused++;},dispose(){disposed++;}};}});
    await pending.catch(()=>{});
    await Promise.resolve();await Promise.resolve();
    if(mode==='missing'){assert.equal(button.disabled,true);assert.match(status.textContent,/unavailable/);assert.equal(adapter.updateFrame(camera,true),false);}
    if(mode==='late'){assert.equal(attached,0);assert.equal(adapter.updateFrame(camera,true),false);}
    if(mode==='normal'){assert.equal(attached,1);assert.equal(adapter.updateFrame(camera,true),true);assert.equal(frames,1);adapter.pause();adapter.dispose();assert.equal(paused,1);assert.equal(disposed,1);assert.equal(adapter.updateFrame(camera,true),false);}
  }
});
