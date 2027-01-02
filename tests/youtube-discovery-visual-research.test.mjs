import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { mountVisualResearch } from '../apps/youtube-discovery/visual-research.mjs';

const ids=['video-url','question','recipient','keywords','research-clear','visual-file','visual-consent','visual-load',
  'visual-video','visual-play','visual-position','visual-pause','visual-label','visual-sample','visual-status',
  'visual-samples','visual-observe','visual-stop','visual-draft-consent','visual-draft-button','visual-draft','visual-clear'];
const VIDEO='https://www.youtube.com/watch?v=DemoVid0001';
async function until(predicate){for(let i=0;i<200;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,1));}assert.ok(predicate(),'fixture callback did not settle');}
function element() {
  const callbacks=new Map();
  return {value:'',checked:false,disabled:false,hidden:false,textContent:'',children:[],attrs:{},
    addEventListener(kind,fn){const rows=callbacks.get(kind)||[];rows.push(fn);callbacks.set(kind,rows);},
    async emit(kind,extra={}){for(const fn of callbacks.get(kind)||[])await fn({isTrusted:true,...extra});},
    replaceChildren(){this.children=[];},append(...items){this.children.push(...items);},
    setAttribute(k,v){this.attrs[k]=v;}
  };
}
function fixture({digest=webcrypto.subtle.digest.bind(webcrypto.subtle)}={}) {
  const fields=Object.fromEntries(ids.map(id=>[id,element()])),video=fields['visual-video'],file=fields['visual-file'];
  const document=element(),win=element(),timers=new Map(),revoked=[],created=[],draws=[];
  let timerId=0,blobSerial=0,wall=0,callbackId=0;const callbacks=new Map();let rgba=new Uint8ClampedArray(320*180*4);
  rgba.fill(17);
  document.visibilityState='visible';
  document.createElement=tag=>{
    const el=element();
    if(tag==='canvas')el.getContext=()=>({fillStyle:'',fillRect(){},drawImage(...args){draws.push(args);},
      getImageData(){return {data:rgba.slice()};}});
    return el;
  };
  file.files=[];Object.defineProperty(file,'value',{get(){return '';},set(v){if(v==='')this.files=[];}});
  Object.assign(video,{src:'',currentSrc:'',hidden:true,paused:true,muted:true,defaultMuted:true,volume:0,
    readyState:0,seeking:false,currentTime:0,duration:10,videoWidth:640,videoHeight:360,
    pause(){this.paused=true;},async play(){this.paused=false;},
    load(){this.currentSrc=this.src;this.readyState=this.src?2:0;},
    removeAttribute(k){if(k==='src'){this.src='';this.currentSrc='';}}});
  Object.assign(win,{performance:{now:()=>wall},URL:{createObjectURL(value){created.push(value);return 'blob:local-fixture-'+(++blobSerial);},
    revokeObjectURL(value){revoked.push(value);}},crypto:{subtle:{digest}},
    setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}});
  const root={ownerDocument:document,querySelector(s){return fields[s.slice(1)]||null;}};
  fields['video-url'].value=VIDEO;fields.question.value='What happens?';fields.recipient.value='Dot';
  const reset=mountVisualResearch(root,win);
  const choose=async(type='video/webm',size=1024)=>{file.files=[{type,size}];await file.emit('change');};
  const open=async()=>{await choose();fields['visual-consent'].checked=true;await fields['visual-consent'].emit('change');
    await fields['visual-load'].emit('click');await video.emit('loadedmetadata');await video.emit('loadeddata');};
  const sample=async(t,note='synthetic motion note')=>{video.currentTime=t;fields['visual-label'].value=note;
    await fields['visual-label'].emit('input');return fields['visual-sample'].emit('click');};
  return {fields,video,file,document,win,timers,created,revoked,draws,reset,choose,open,sample,callbacks,
    allowCallbacks(){video.requestVideoFrameCallback=fn=>{const id=++callbackId;callbacks.set(id,fn);return id;};video.cancelVideoFrameCallback=id=>callbacks.delete(id);},
    async callback(mediaTime,presentedFrames,elapsed=33){wall+=elapsed;const row=[...callbacks.entries()][0];assert.ok(row);callbacks.delete(row[0]);video.currentTime=mediaTime;row[1](wall,{mediaTime,presentedFrames});await until(()=>callbacks.size>0||video.paused);},
    pixels(value){rgba.fill(value);},get samples(){return fields['visual-samples'].children;},
    value(id){return fields[id].value;},async draft(){fields['visual-draft-consent'].checked=true;
      await fields['visual-draft-consent'].emit('change');await fields['visual-draft-button'].emit('click');
      return JSON.parse(fields['visual-draft'].value);}};
}
test('local file is never opened by selection, missing consent, synthetic click or invalid MIME/size',async()=>{
  const f=fixture();await f.choose();assert.equal(f.created.length,0);
  await f.fields['visual-load'].emit('click');assert.equal(f.created.length,0);
  f.fields['visual-consent'].checked=true;await f.fields['visual-consent'].emit('change');
  await f.fields['visual-load'].emit('click',{isTrusted:false});assert.equal(f.created.length,0);
  for(const [type,size] of [['audio/mp3',10],['video/mp4',0],['video/mp4',256*1024*1024+1]]){
    await f.choose(type,size);await f.fields['visual-load'].emit('click');assert.equal(f.created.length,0);
  }
  f.reset();
});
test('visible paused samples capture bounded pixels once, exact ordered time, repetitions not actions',async()=>{
  const f=fixture();await f.open();assert.equal(f.created.length,1);assert.equal(f.video.muted,true);
  assert.equal(f.video.volume,0);assert.equal(f.video.hidden,false);
  await f.fields['visual-play'].emit('click');await f.sample(1);assert.equal(f.draws.length,0);
  await f.fields['visual-pause'].emit('click');await f.sample(1);assert.equal(f.draws.length,1);
  assert.equal(f.samples.length,1);await f.sample(1);assert.equal(f.draws.length,1);
  await f.sample(2);f.pixels(42);await f.sample(3);assert.equal(f.samples.length,3);
  const r=await f.draft();
  assert.equal(r.transcriptProvenance,null);assert.equal(r.delivered,false);assert.equal(r.transmitted,false);
  assert.equal(r.visualEvidence.sampledFrameCount,3);assert.equal(r.visualEvidence.distinctSampledFrameDigestCount,2);
  assert.equal(r.visualEvidence.repeatedSampledFrameCount,1);assert.equal(r.visualEvidence.coverageComplete,false);
  assert.equal(r.visualEvidence.semanticActionCount,null);assert.equal(r.visualEvidenceSampling.rawFramesAttached,false);
  assert.equal(r.visualEvidence.observations[0].frameSha256,createHash('sha256').update(Buffer.alloc(320*180*4,17)).digest('hex'));
  assert.equal(r.visualEvidence.observations[0].note,'synthetic motion note');
  assert.equal(r.visualEvidence.observations[0].timestampMs,1000);
  assert.equal(f.samples[0].children[1].width,320);assert.equal(f.samples[0].children[1].height,180);
  f.reset();assert.deepEqual(f.revoked,['blob:local-fixture-1']);assert.equal(f.samples.length,0);
});
test('consent removal, file/link or page lifecycle clears visible local samples and revokes once',async()=>{
  for(const action of ['consent','link','file','pagehide','bfcache']){
    const f=fixture();await f.open();await f.sample(1);
    if(action==='consent'){f.fields['visual-consent'].checked=false;await f.fields['visual-consent'].emit('change');}
    if(action==='link'){f.fields['video-url'].value='https://youtu.be/DemoVid0002';await f.fields['video-url'].emit('input');}
    if(action==='file')await f.choose();
    if(action==='pagehide')await f.win.emit('pagehide');
    if(action==='bfcache')await f.win.emit('pageshow',{persisted:true});
    assert.deepEqual(f.revoked,['blob:local-fixture-1']);assert.equal(f.samples.length,0);
    assert.equal(f.value('visual-draft'),'');assert.equal(f.video.hidden,true);
    f.reset();assert.equal(f.revoked.length,1);
  }
});
test('metadata timeout or excessive duration/dimension holds and releases local blob',async()=>{
  const f=fixture();await f.choose();f.fields['visual-consent'].checked=true;
  await f.fields['visual-load'].emit('click');const pending=[...f.timers.values()].find(x=>x.ms===15000);
  assert.ok(pending);pending.fn();assert.deepEqual(f.revoked,['blob:local-fixture-1']);
  for(const field of ['duration','videoWidth']){
    const g=fixture();g.video[field]=field==='duration'?14401:8193;await g.open();
    assert.equal(g.revoked.length,1);assert.equal(g.video.hidden,true);
  }
});
test('seek or revoked consent cancels an in-flight sample; no stale image, draft or concurrent digest',async()=>{
  let release;let calls=0;
  const f=fixture({digest:()=>{calls++;return new Promise(resolve=>{release=resolve;});}});
  await f.open();const first=f.sample(1);
  await until(()=>calls===1);assert.equal(calls,1);
  await f.video.emit('seeking');await f.sample(2);assert.equal(calls,1);
  release(new Uint8Array(32).buffer);await first;assert.equal(f.samples.length,0);
  const second=f.sample(3);await until(()=>calls===2);assert.equal(calls,2);
  f.fields['visual-consent'].checked=false;await f.fields['visual-consent'].emit('change');
  release(new Uint8Array(32).buffer);await second;assert.equal(f.samples.length,0);
  assert.deepEqual(f.revoked,['blob:local-fixture-1']);assert.equal(f.value('visual-draft'),'');
});
test('visibility prevents sampling, digest failure and timeout fail closed',async()=>{
  const f=fixture();await f.open();f.document.visibilityState='hidden';await f.document.emit('visibilitychange');
  await f.sample(1);assert.equal(f.draws.length,0);f.reset();
  const g=fixture({digest:()=>Promise.reject(Error('fixture digest denied'))});await g.open();await g.sample(1);
  assert.equal(g.samples.length,0);g.reset();
  let release;const h=fixture({digest:()=>new Promise(resolve=>{release=resolve;})});await h.open();
  const pending=h.sample(1);await until(()=>[...h.timers.values()].some(x=>x.ms===5000));const timer=[...h.timers.values()].find(x=>x.ms===5000);
  assert.ok(timer);timer.fn();await pending;assert.equal(h.samples.length,0);release(new Uint8Array(32).buffer);await Promise.resolve();h.reset();
});

test('unsupported interval holds, preserving manual sampling without starting playback',async()=>{
 const f=fixture();await f.open();await f.fields['visual-observe'].emit('click');
 assert.equal(f.video.paused,true);assert.equal(f.callbacks.size,0);assert.match(f.fields['visual-status'].textContent,/unsupported/);
 await f.sample(1);assert.equal(f.samples.length,1);f.reset();
});
test('explicit visible interval captures actual callback times and counter gaps, not action counts',async()=>{
 const f=fixture();f.allowCallbacks();await f.open();
 await f.fields['visual-observe'].emit('click',{isTrusted:false});assert.equal(f.callbacks.size,0);
 await f.fields['visual-observe'].emit('click');assert.equal(f.video.paused,false);assert.equal(f.callbacks.size,1);
 await f.callback(0.125,100);f.pixels(42);await f.callback(0.250,103);f.pixels(43);await f.callback(0.375,104);
 assert.equal(f.samples.length,3);await f.fields['visual-stop'].emit('click');assert.equal(f.video.paused,true);assert.equal(f.callbacks.size,0);
 const r=await f.draft();assert.equal(r.visualEvidenceSampling.timeBasis,'LOCAL_VIDEO_FRAME_CALLBACK_MEDIA_TIME_MS');
 assert.equal(r.visualEvidenceSampling.intervalObservation.callbackCount,3);
 assert.equal(r.visualEvidenceSampling.intervalObservation.presentedFrameCounterGapCount,2);
 assert.equal(r.visualEvidenceSampling.intervalObservation.stopReason,'OPERATOR_STOP');
 assert.equal(r.visualEvidenceSampling.intervalObservation.counterGapIsNotNativeDroppedFrameCount,true);
 assert.equal(r.visualEvidence.semanticActionCount,null);assert.equal(r.visualEvidence.coverageComplete,false);
 assert.deepEqual(r.visualEvidence.observations.map(x=>x.timestampMs),[125,250,375]);
 f.reset();assert.equal(f.revoked.length,1);
});
test('interval wall limit, hidden state and nonmonotonic callback fence preserve partial evidence only',async()=>{
 for(const action of ['timeout','hidden','counter']){
  const f=fixture();f.allowCallbacks();await f.open();await f.fields['visual-observe'].emit('click');
  await f.callback(0.125,10);assert.equal(f.samples.length,1);
  if(action==='timeout'){const timer=[...f.timers.values()].find(x=>x.ms===5000);assert.ok(timer);timer.fn();}
  if(action==='hidden'){f.document.visibilityState='hidden';await f.document.emit('visibilitychange');}
  if(action==='counter')await f.callback(0.250,9);
  assert.equal(f.video.paused,true);assert.equal(f.callbacks.size,0);assert.equal(f.samples.length,1);f.reset();
 }
});
test('120-sample interval cap stops without scheduling an extra callback',async()=>{
 const f=fixture();f.allowCallbacks();await f.open();await f.fields['visual-observe'].emit('click');
 for(let i=1;i<=120;i++)await f.callback(i/30,i,10);
 assert.equal(f.samples.length,120);assert.equal(f.callbacks.size,0);assert.equal(f.video.paused,true);
 const r=await f.draft();assert.equal(r.visualEvidenceSampling.intervalObservation.stopReason,'SAMPLE_OR_MEDIA_LIMIT');
 assert.equal(r.visualEvidence.sampledFrameCount,120);f.reset();
});

test('silent declared video change or zero callback counter cannot produce visual evidence',async()=>{
 const f=fixture();f.allowCallbacks();await f.open();await f.fields['visual-observe'].emit('click');
 f.fields['video-url'].value='https://youtu.be/DemoVid0002';await f.callback(0.125,1);
 assert.equal(f.samples.length,0);assert.equal(f.video.paused,true);assert.equal(f.callbacks.size,0);f.reset();
 const g=fixture();g.allowCallbacks();await g.open();await g.fields['visual-observe'].emit('click');
 await g.callback(0.125,0);assert.equal(g.samples.length,0);assert.equal(g.video.paused,true);g.reset();
});

test('metadata-only preload can start playback or an explicit interval, but cannot sample undecoded pixels',async()=>{
 const f=fixture();await f.open();f.video.readyState=1;await f.video.emit('loadedmetadata');
 assert.equal(f.fields['visual-play'].disabled,false);assert.equal(f.fields['visual-position'].disabled,false);
 await f.sample(1);assert.equal(f.draws.length,0);
 await f.fields['visual-play'].emit('click');assert.equal(f.video.paused,false);await f.fields['visual-pause'].emit('click');f.reset();
 const g=fixture();g.allowCallbacks();await g.open();g.video.readyState=1;await g.video.emit('loadedmetadata');
 assert.equal(g.fields['visual-observe'].disabled,false);await g.fields['visual-observe'].emit('click');
 assert.equal(g.video.paused,false);assert.equal(g.callbacks.size,1);
 g.video.readyState=2;await g.callback(0.125,1);assert.equal(g.samples.length,1);g.reset();
});

test('ordinary movement labels and Unicode emoji are accepted; C0/C1/lone surrogate held before drawing',async()=>{
 const f=fixture();await f.open();
 await f.sample(1,'full body pose 2');await f.sample(2,'wave 👋');
 assert.equal(f.samples.length,2);assert.equal(f.draws.length,2);
 for(const note of ['bad\u0000note','bad\u0085note','bad\ud800note','bad\udc00note','\t'])await f.sample(3,note);
 assert.equal(f.samples.length,2);assert.equal(f.draws.length,2);f.reset();
});

test('video element hidden while digest is pending cannot publish a sample',async()=>{
 let release;const f=fixture({digest:()=>new Promise(resolve=>{release=resolve;})});await f.open();
 const pending=f.sample(1);await until(()=>typeof release==='function');f.video.hidden=true;
 release(new Uint8Array(32).buffer);await pending;assert.equal(f.samples.length,0);f.reset();
});

test('silent current duration or invalid geometry holds draft without discarding the already observed sample',async()=>{
 for(const field of ['duration','videoWidth']){
  const f=fixture();await f.open();await f.sample(1);const stable=await f.draft();
  assert.equal(stable.visualEvidence.durationMs,10000);assert.equal(f.samples.length,1);
  f.video[field]=field==='duration'?11:0;
  f.fields['visual-draft-consent'].checked=true;await f.fields['visual-draft-consent'].emit('change');
  await f.fields['visual-draft-button'].emit('click');
  assert.equal(f.value('visual-draft'),'');assert.equal(f.samples.length,1);
  assert.match(f.fields['visual-status'].textContent,/metadata changed/);assert.equal(f.revoked.length,0);
  if(field==='duration'){await f.video.emit('durationchange');assert.equal(f.samples.length,1);assert.equal(f.revoked.length,0);assert.equal((await f.draft()).visualEvidence.durationMs,11000);}
  f.reset();
 }
});


test('same consented immutable blob accepts bounded revised duration and retires old draft',async()=>{
 const f=fixture();await f.open();await f.sample(.705);await f.draft();
 f.video.currentTime=2.777;f.video.duration=10.041667;await f.video.emit('durationchange');
 assert.equal(f.samples.length,1);assert.equal(f.revoked.length,0);assert.equal(f.fields['visual-consent'].checked,true);
 assert.equal(f.fields['visual-draft-consent'].checked,false);assert.equal(f.value('visual-draft'),'');
 f.pixels(42);await f.sample(2.777);const packet=await f.draft();
 assert.equal(packet.visualEvidence.durationMs,10041);assert.deepEqual(packet.visualEvidence.observations.map(x=>x.timestampMs),[705,2777]);
 assert.notEqual(packet.visualEvidence.observations[0].frameSha256,packet.visualEvidence.observations[1].frameSha256);
 f.video.duration=9;await f.video.emit('loadedmetadata');assert.equal(f.samples.length,2);assert.equal(f.revoked.length,0);
 assert.equal(f.value('visual-draft'),'');assert.equal((await f.draft()).visualEvidence.durationMs,9000);f.reset();
});
test('duration revision refuses changed source, invalid metadata or an out-of-range observation/position',async()=>{
 for(const action of ['source','file','consent','nan','negative','inf','oversize','geometry','ready','sample','position']){
  const f=fixture();await f.open();await f.sample(3);f.video.currentTime=1;f.video.duration=11;
  if(action==='source')f.video.currentSrc='blob:different';
  if(action==='file')f.file.files=[{type:'video/webm',size:1024}];
  if(action==='consent')f.fields['visual-consent'].checked=false;
  if(action==='nan')f.video.duration=NaN;
  if(action==='negative')f.video.duration=-1;
  if(action==='inf')f.video.duration=Infinity;
  if(action==='oversize')f.video.duration=14401;
  if(action==='geometry')f.video.videoWidth=0;
  if(action==='ready')f.video.readyState=0;
  if(action==='sample')f.video.duration=2;
  if(action==='position'){f.video.duration=4;f.video.currentTime=5;}
  await f.video.emit('durationchange');assert.equal(f.samples.length,0,action);assert.equal(f.revoked.length,1,action);
  assert.equal(f.fields['visual-consent'].checked,false,action);f.reset();assert.equal(f.revoked.length,1,action);
 }
});
test('duration revision retires pending manual digest and active interval without accepting late samples',async()=>{
 let release;const f=fixture({digest:()=>new Promise(resolve=>{release=resolve;})});await f.open();
 const pending=f.sample(1);await until(()=>typeof release==='function');
 f.video.duration=11;await f.video.emit('durationchange');release(new Uint8Array(32).buffer);await pending;
 assert.equal(f.samples.length,0);assert.equal(f.revoked.length,0);f.reset();
 const g=fixture();g.allowCallbacks();await g.open();await g.fields['visual-observe'].emit('click');await g.callback(.125,1);
 const late=[...g.callbacks.values()][0];g.video.duration=11;await g.video.emit('durationchange');
 assert.equal(g.callbacks.size,0);assert.equal(g.video.paused,true);late(100,{mediaTime:.25,presentedFrames:2});
 assert.equal(g.samples.length,1);const packet=await g.draft();
 assert.equal(packet.visualEvidence.durationMs,11000);assert.equal(packet.visualEvidenceSampling.intervalObservation.stopReason,'DURATION_REVISED');
 g.reset();
});


test('synthetic delayed rendered image after seek is admitted as playback-position evidence, not decoded-frame time',async()=>{const f=fixture();await f.open();f.pixels(17);await f.sample(.5);f.fields['visual-position'].value='1500';await f.fields['visual-position'].emit('change');f.video.seeking=true;await f.video.emit('seeking');f.video.seeking=false;await f.video.emit('seeked');assert.equal(f.video.currentTime,1.5);f.fields['visual-label'].value='synthetic delayed image';await f.fields['visual-label'].emit('input');assert.equal(f.fields['visual-sample'].disabled,false);await f.fields['visual-sample'].emit('click');f.pixels(42);await f.sample(2);const packet=await f.draft();assert.equal(packet.visualEvidenceSampling.timeBasis,'LOCAL_PLAYBACK_POSITION_MS');assert.deepEqual(packet.visualEvidence.observations.map(x=>x.timestampMs),[500,1500,2000]);const digest=v=>createHash('sha256').update(Buffer.alloc(320*180*4,v)).digest('hex');assert.deepEqual(packet.visualEvidence.observations.map(x=>x.frameSha256),[digest(17),digest(17),digest(42)]);assert.equal(packet.visualEvidence.coverageComplete,false);f.reset();});

