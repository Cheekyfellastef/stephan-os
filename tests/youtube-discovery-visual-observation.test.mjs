import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareVisualObservationPacket, VISUAL_OBSERVATION_LIMITS } from '../apps/youtube-discovery/visual-observation.mjs';

// Original 2x2 opaque flat RGBA synthetic fingerprints, not any media asset.
const digests = [12, 54, 87, 134].map(value => createHash('sha256').update(Buffer.from([
  value,0,0,255, value,0,0,255, value,0,0,255, value,0,0,255,
])).digest('hex'));
const make = (time, n=0, note='') => ({timestampMs:time,frameSha256:digests[n],width:2,height:2,note});
const packet = (rows, extra={}) => ({videoId:'fixture_001',durationMs:10000,consent:true,sourceKind:'USER_PROVIDED_LOCAL_VIDEO',observations:rows,...extra});
const prepare = (rows,extra) => prepareVisualObservationPacket(packet(rows,extra));
const reject = value => assert.throws(()=>prepareVisualObservationPacket(value),{name:'TypeError',message:'Invalid local visual observation'});

test('discrete observed timestamps and fingerprints never imply coverage, decoded total or action count',()=>{
  const out=prepare([make(0,0,'standing'),make(50,0,'different note'),make(9999,1,'standing'),make(10000,0)]);
  assert.equal(out.sampledFrameCount,4); assert.equal(out.distinctSampledFrameDigestCount,2);
  assert.equal(out.repeatedSampledFrameCount,2); assert.equal(out.manualObservationCount,3);
  assert.deepEqual(out.gapsMs,[50,9949,1]); assert.equal(out.maxGapMs,9949);
  assert.equal(out.firstTimestampMs,0);assert.equal(out.lastTimestampMs,10000);assert.equal(out.sampledSpanMs,10000);
  assert.equal(out.staticSampleClassification,'MULTIPLE_SAMPLED_DIGESTS');
  for(const key of ['coverageComplete','nativeAnimationAssetIdentified','sourceAuthenticated','frameDigestsAuthenticated','analysisPerformed','transmitted','persisted']) assert.equal(out[key],false,key);
  for(const key of ['decodedFrameTotal','distinctObservedPoseCount','semanticActionCount','repeatedSamplePattern']) assert.equal(out[key],null,key);
  assert.equal(out.coverageKind,'DISCRETE_SAMPLES_ONLY');assert.equal(out.sourceKind,'USER_PROVIDED_LOCAL_VIDEO');
});
test('only identical samples, not a motionless video or one pose',()=>{
  const one=prepare([make(700,0,'pose')]);assert.equal(one.staticSampleClassification,'INSUFFICIENT_SAMPLES');assert.equal(one.maxGapMs,null);
  const many=prepare([make(0,0,'standing'),make(200,0,'moving'),make(10000,0,'walking')]);
  assert.equal(many.staticSampleClassification,'IDENTICAL_SAMPLED_DIGESTS');assert.equal(many.distinctSampledFrameDigestCount,1);assert.equal(many.repeatedSamplePattern,null);assert.equal(many.distinctObservedPoseCount,null);
});
test('exact repeated sampled pattern witness requires two periods and third opening',()=>{
  const a=[0,1,2,0,1,2,0].map((x,i)=>make(i*100,x));
  const result=prepare(a).repeatedSamplePattern;
  assert.deepEqual(result,{classification:'EXACT_SAMPLED_DIGEST_PATTERN_ONLY',firstTimestampMs:0,lastTimestampMs:600,observedPeriodMs:300,samplesPerPeriod:3,distinctSampledFrameDigestCount:3,matchingCompleteSamplePeriods:2,thirdOpeningBoundaryObserved:true,confirmedPlaybackLoop:false});
  assert.equal(prepare(a.slice(0,-1)).repeatedSamplePattern,null);
  const jitter=a.map(x=>({...x}));jitter[4].timestampMs+=1;assert.equal(prepare(jitter).repeatedSamplePattern,null);
  const changed=a.map(x=>({...x}));changed[4].frameSha256=digests[3];assert.equal(prepare(changed).repeatedSamplePattern,null);
  const wide=[0,1,2,0,1,2,0].map((x,i)=>make(i*1100,x));assert.equal(prepare(wide).repeatedSamplePattern,null);
  const alternating=[0,1,0,1,0,1,0,1,0].map((x,i)=>make(i*100,x));assert.equal(prepare(alternating).repeatedSamplePattern,null);
});
test('deterministic copy is frozen and detached from mutable caller input',()=>{
  const a=packet([make(10,0,'original'),make(20,1)]);const first=prepareVisualObservationPacket(a);
  assert.deepEqual(first,prepareVisualObservationPacket(a));assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first.observations)); assert.ok(Object.isFrozen(first.observations[0]));assert.ok(Object.isFrozen(first.gapsMs));
  a.observations[0].note='changed';a.observations.push(make(30,2));assert.equal(first.observations[0].note,'original');assert.equal(first.sampledFrameCount,2);
});
test('strict identity, consent, duration and source provenance',()=>{
  for(const videoId of ['fixture_001\n','not enough',new String('fixture_001'),{},null])reject(packet([make(0)],{videoId}));
  for(const consent of [false,'true',1,null,undefined])reject(packet([make(0)],{consent}));
  for(const durationMs of [0,1.5,-1,NaN,Infinity,21600001,'10000',null])reject(packet([make(0)],{durationMs}));
  for(const sourceKind of ['YOUTUBE_REMOTE','CREATOR_AUTHENTICATED','USER_PROVIDED_LOCAL_VIDEO ',null])reject(packet([make(0)],{sourceKind}));
  reject({...packet([make(0)]),actualMedia:'no'});reject({...packet([make(0)]),licensed:true});
});
test('timestamp identity/order and exact digest strings are not coerced',()=>{
  for(const time of [-1,NaN,Infinity,1.1,'0',10001,null])reject(packet([make(time)]));
  reject(packet([make(0),make(0,1)]));reject(packet([make(1),make(0,1)]));
  for(const frameSha256 of ['a'.repeat(64)+'\n','A'.repeat(64),'a'.repeat(63),new String(digests[0]),null,[digests[0]]])reject(packet([{...make(0),frameSha256}]));
});
test('fixed dimensions and bounded manual notes, no raw media fields',()=>{
  for(const width of [0,-1,321,1.5,'2',NaN])reject(packet([{...make(0),width}]));
  for(const height of [0,181,Infinity,'2'])reject(packet([{...make(0),height}]));
  reject(packet([make(0),{...make(1),width:3}]));
  for(const note of [' padded','padded ','a\n','a\u0000','a'.repeat(161),'\ud800','\udc00',{},null])reject(packet([{...make(0),note}]));
  assert.equal(prepare([make(0,0,'original 🦎')]).manualObservationCount,1);
  reject(packet([{...make(0),rgba:[]}]));reject(packet([{...make(0),poseCount:1}]));
});
test('dense arrays, bounded admission and no field getter execution',()=>{
  reject(packet([]));reject(packet(new Array(1)));reject(packet(Array.from({length:257},(_,i)=>make(i))));
  const valid=prepare(Array.from({length:VISUAL_OBSERVATION_LIMITS.maxSamples},(_,i)=>make(i,i%4)));
  assert.equal(valid.sampledFrameCount,256);
  const sparse=[make(0)];sparse.extra=1;reject(packet(sparse));
  let calls=0;const row=make(0);Object.defineProperty(row,'note',{enumerable:true,get(){calls++;return ''}});reject(packet([row]));
  const rows=[make(0)];Object.defineProperty(rows,'0',{enumerable:true,get(){calls++;return make(0)}});reject(packet(rows));
  const input=packet([make(0)]);Object.defineProperty(input,'durationMs',{enumerable:true,get(){calls++;return 10000}});reject(input);
  assert.equal(calls,0);
  const revocable=Proxy.revocable(packet([make(0)]),{});revocable.revoke();reject(revocable.proxy);
  reject(new Proxy(packet([make(0)]),{ownKeys(){throw Error('private')}}));
});
