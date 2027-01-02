import {types} from 'node:util';
// Pure fixture normalization only. This module has no authentic owner verifier.
// Actual harness observations cannot establish eligible native/calibrated evidence.
const base=()=>({nativeDeviceAuthenticated:false,sourceReceiptAuthenticated:false,ownerAuthenticated:false,productionAuthority:false,physicalHeadsetTimingMeasured:false,physicalHeadsetFps:null});
const hold=reason=>Object.freeze({status:'HOLD',reason,samples:null,...base()});
const own=(x,keys)=>{if(!x||typeof x!=='object'||types.isProxy(x)||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return null;
 const ds=Object.getOwnPropertyDescriptors(x),ks=Reflect.ownKeys(ds);if(ks.length!==keys.length||ks.some(k=>typeof k!=='string'||!keys.includes(k)))return null;
 const out=Object.create(null);for(const k of keys){const d=ds[k];if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;out[k]=d.value;}return out;};
const dense=(x,max)=>{if(!x||typeof x!=='object'||types.isProxy(x)||!Array.isArray(x)||Object.getPrototypeOf(x)!==Array.prototype)return null;
 const l=Object.getOwnPropertyDescriptor(x,'length');if(!l||!Number.isInteger(l.value)||l.value<1||l.value>max)return null;
 if(Reflect.ownKeys(x).length!==l.value+1)return null;const out=[];for(let i=0;i<l.value;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;out.push(d.value);}return out;};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x);
const literal=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);
const pos=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=10000;
const count=x=>Number.isSafeInteger(x)&&x>0&&x<=256;
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const ROOT=['protocol','version','viewport','originIsLoopback','softwareRequested','host','results','deniedExternalRequests'];
const BASIC=['scope','scene','eyeWidth','height','warm','measured','uniqueCompletedStereoPairs','textureDimensions','backend','glVersion','submissionWall','completedWall','callbackWall','effectiveCompletedPairsPerSecond','gpuTimeMs','gpuTimeReason','pixelProof','samples'];
const TIMER=[...BASIC,'gpuTimer','gpuTimerSamplesMs'];
const TUPLE=['sourceHead','rendererSourceHash','sceneHash','workloadId','poseTraceHash','settingsHash','eyeWidth','eyeHeight','targetRefreshHz'];
const IDENTITY=['environmentFingerprint','cpuModel','gpuModel','driverVersion','browserVersion','rendererProfile','cpuTimerResolutionMs','gpuTimerResolutionMs'];
const GATE=['phase','overrideMode','ollamaLoadMode','cooldownUntilUtc','active','flatGameActive','airLinkActive','realAirLinkActive','virtualAirLinkTestActive','prepareLeaseActive','localModelAllowed','heavyModelAllowed','prepareRecordAbsent','observationAgeMs'];
function quiet(raw){const g=own(raw,GATE);return g&&g.phase==='NORMAL'&&g.overrideMode==='AUTO'&&g.ollamaLoadMode==='balanced'&&g.cooldownUntilUtc===''&&['active','flatGameActive','airLinkActive','realAirLinkActive','virtualAirLinkTestActive','prepareLeaseActive'].every(k=>g[k]===false)&&['localModelAllowed','heavyModelAllowed','prepareRecordAbsent'].every(k=>g[k]===true)&&Number.isSafeInteger(g.observationAgeMs)&&g.observationAgeMs>=0&&g.observationAgeMs<=30000;}
function tuple(raw){const t=own(raw,TUPLE);return t&&hex(t.sourceHead,40)&&['rendererSourceHash','sceneHash','poseTraceHash','settingsHash'].every(k=>hex(t[k],64))&&id(t.workloadId)&&['eyeWidth','eyeHeight'].every(k=>Number.isInteger(t[k])&&t[k]>0&&t[k]<=8192)&&typeof t.targetRefreshHz==='number'&&Number.isFinite(t.targetRefreshHz)&&t.targetRefreshHz>=30&&t.targetRefreshHz<=240?t:null;}
function ident(raw,side){const i=own(raw,IDENTITY);return i&&hex(i.environmentFingerprint,64)&&['cpuModel','gpuModel','driverVersion','browserVersion','rendererProfile'].every(k=>literal(i[k]))&&['cpuTimerResolutionMs','gpuTimerResolutionMs'].every(k=>pos(i[k])&&i[k]<=100)&&(side==='cloud'||(i.cpuModel==='Intel Core i7-9700K'&&i.gpuModel==='NVIDIA GeForce RTX 5090'))?i:null;}
function inspect(raw,index){const x=own(raw,ROOT);if(!x||!Number.isInteger(index)||index<0||x.originIsLoopback!==true||typeof x.softwareRequested!=='boolean'||!literal(x.version)||!Number.isSafeInteger(x.deniedExternalRequests)||x.deniedExternalRequests!==0)return {reason:'HARNESS_RECEIPT_INVALID'};
 const v=own(x.viewport,['width','height']),host=own(x.host,['platform','arch','cpu','logicalCpus']),results=dense(x.results,16);
 if(!v||![v.width,v.height].every(k=>Number.isInteger(k)&&k>0&&k<=8192)||!host||!literal(host.platform)||!literal(host.arch)||!literal(host.cpu)||!count(host.logicalCpus)||!results||index>=results.length)return {reason:'HARNESS_RECEIPT_INVALID'};
 if(x.protocol==='matched-stereo-calibration-v1')return {reason:'GPU_TIMING_NOT_MEASURED'};
 if(x.protocol!=='matched-stereo-GPU-timer-diagnostic-v1')return {reason:'HARNESS_RECEIPT_INVALID'};
 const r=own(results[index],TIMER);if(!r||!['gate-far','front'].includes(r.scene)||r.scope!=='actual production renderer with synthetic two-eye pose and disconnected synthetic console; not IWER nor physical headset'||![r.eyeWidth,r.height].every(k=>Number.isInteger(k)&&k>0&&k<=8192)||!count(r.warm)||!count(r.measured)||r.uniqueCompletedStereoPairs!==r.measured)return {reason:'STEREO_RECEIPT_INVALID'};
 const backend=own(r.backend,['vendor','renderer']),texture=dense(r.textureDimensions,2),pixels=dense(r.pixelProof,2),rows=dense(r.samples,256),timer=own(r.gpuTimer,['extensionSupported','disjointBefore','disjointAfter','measuredQueries','requestedQueries','availableCount','pollCount','pollElapsedMs']);
 if(!backend||!literal(backend.vendor)||!literal(backend.renderer)||!texture||!same(texture,[1248,832])||!pixels||pixels.length!==2||!rows||rows.length!==r.measured||!literal(r.glVersion)||!timer)return {reason:'STEREO_RECEIPT_INVALID'};
 for(let j=0;j<2;j++){const p=own(pixels[j],['eye','distinctSampledRGB','sha256']);if(!p||p.eye!==j||!Number.isSafeInteger(p.distinctSampledRGB)||p.distinctSampledRGB<=1||!hex(p.sha256,64))return {reason:'STEREO_RECEIPT_INVALID'};}
 if(r.gpuTimeReason!=='measured'||timer.extensionSupported!==true||timer.disjointBefore!==false||timer.disjointAfter!==false||![timer.measuredQueries,timer.requestedQueries,timer.availableCount].every(n=>n===r.measured)||!count(timer.pollCount)||!pos(timer.pollElapsedMs))return {reason:'GPU_TIMING_NOT_AVAILABLE'};
 const gpu=dense(r.gpuTimerSamplesMs,256);if(!gpu||gpu.length!==r.measured||!gpu.every(pos))return {reason:'GPU_TIMING_NOT_AVAILABLE'};
 const gs=own(r.gpuTimeMs,['n','median','p95','p99','within11_11']),sorted=[...gpu].sort((a,b)=>a-b),q=p=>sorted[Math.ceil(p*sorted.length)-1];if(!gs||gs.n!==gpu.length||gs.median!==q(.5)||gs.p95!==q(.95)||gs.p99!==q(.99)||gs.within11_11!==gpu.filter(x=>x<=11.11).length)return {reason:'GPU_TIMING_SUMMARY_CONFLICT'};
 const accepted=[],submit=[],complete=[],callbacks=[];let firstStart=null,previousStart=null,previousEnd=-1;for(let j=0;j<rows.length;j++){const z=own(rows[j],['pairId','submitMs','completeMs','callbackIntervalMs','start','end']);if(!z||z.pairId!==j||!pos(z.submitMs)||!pos(z.completeMs)||z.submitMs>z.completeMs||!Number.isFinite(z.start)||!Number.isFinite(z.end)||z.start<0||z.start<previousEnd||z.end-z.start!==z.completeMs||!pos(z.callbackIntervalMs)||(previousStart===null&&z.callbackIntervalMs>z.start)||(previousStart!==null&&z.callbackIntervalMs!==z.start-previousStart))return {reason:'STEREO_RECEIPT_INVALID'};
 // This fixture uses gl.finish inside each completion wall; cross-domain query > completion means no trusted decomposition.
 if(gpu[j]>z.completeMs)return {reason:'GPU_QUERY_COMPLETION_DOMAIN_UNRESOLVED'};
 if(firstStart===null)firstStart=z.start;previousStart=z.start;previousEnd=z.end;
 submit.push(z.submitMs);complete.push(z.completeMs);callbacks.push(z.callbackIntervalMs);
 accepted.push({cpuSubmitMs:z.submitMs,gpuElapsedMs:gpu[j]});}
 // Every harness wall aggregate uses the exact nearest-rank convention over the
 // measured rows. A warmed first callback is recorded but only subsequent
 // intervals can be checked against two retained start times.
 const coherentSummary=(raw,values)=>{const s=own(raw,['n','median','p95','p99','within11_11']),v=[...values].sort((a,b)=>a-b),q=p=>v[Math.ceil(p*v.length)-1];return s&&s.n===v.length&&s.median===q(.5)&&s.p95===q(.95)&&s.p99===q(.99)&&s.within11_11===v.filter(x=>x<=11.11).length;};
 const elapsed=previousEnd-firstStart,rate=r.measured*1000/elapsed;
 if(!coherentSummary(r.submissionWall,submit)||!coherentSummary(r.completedWall,complete)||!coherentSummary(r.callbackWall,callbacks)||!Number.isFinite(rate)||rate<=0||r.effectiveCompletedPairsPerSecond!==rate)return {reason:'WALL_TIMING_SUMMARY_CONFLICT'};
 return {x,r,host,backend,accepted};}
// Real inputs always held until an actual authenticated producer is separately qualified.
// The second argument may not elevate arbitrary caller declarations to authenticated authority.
export function inspectCalibrationHarnessEligibility(raw,index=0){const a=inspect(raw,index);return hold(a.reason||'AUTHENTICATED_OWNER_RECEIPT_UNAVAILABLE');}
// Only deterministic synthetic fixtures may exercise the V2 shape conversion; never use on real receipts.
// This role explicitly declares no authentication, no hardware verification and no native authority.
export function normalizeSyntheticCalibrationFixture(raw,index,rawFixture){
 const a=inspect(raw,index);if(a.reason)return hold(a.reason);
 const f=own(rawFixture,['role','side','tuple','identity','runId','sampleBindings','quietWindow','backendVendor','backendRenderer']);
 if(!f||f.role!=='SYNTHETIC_FIXTURE_ONLY'||!['cloud','native'].includes(f.side)||!id(f.runId))return hold('AUTHENTICATED_OWNER_RECEIPT_UNAVAILABLE');
 const t=tuple(f.tuple),i=ident(f.identity,f.side),b=dense(f.sampleBindings,256),{x,r,host,backend,accepted}=a;
 if(!t||!i||!b||b.length!==accepted.length||t.eyeWidth!==r.eyeWidth||t.eyeHeight!==r.height||t.workloadId!==r.scene||i.browserVersion!==x.version||i.cpuModel!==host.cpu||f.backendVendor!==backend.vendor||f.backendRenderer!==backend.renderer)return hold('FIXTURE_IDENTITY_MISMATCH');
 if(f.side==='native'&&(!quiet(f.quietWindow)||host.platform!=='win32'||x.softwareRequested!==false||!backend.renderer.includes('RTX 5090')||/swiftshader|software/i.test(backend.renderer)))return hold('QUIET_OR_HARDWARE_FIXTURE_UNPROVEN');
 if(f.side==='cloud'&&(f.quietWindow!==null||x.softwareRequested!==true||!/swiftshader|software/i.test(backend.renderer)))return hold('SOFTWARE_FIXTURE_UNPROVEN');
 const trials=new Set(),samples=new Set(),out=[];for(let j=0;j<b.length;j++){const k=own(b[j],['pairId','sampleId','trialId','workUnitId']),z=accepted[j];if(!k||k.pairId!==j||![k.sampleId,k.trialId,k.workUnitId].every(id)||trials.has(k.trialId)||samples.has(k.sampleId)||z.cpuSubmitMs<20*i.cpuTimerResolutionMs||z.gpuElapsedMs<20*i.gpuTimerResolutionMs)return hold('FIXTURE_SAMPLE_ID_OR_TIMER_UNRESOLVED');trials.add(k.trialId);samples.add(k.sampleId);
 out.push(Object.freeze({tuple:Object.freeze({...t}),identity:Object.freeze({...i}),runId:f.runId,sampleId:k.sampleId,trialId:k.trialId,workUnitId:k.workUnitId,environment:f.side==='cloud'?'CLOUD_SIMULATED':'NATIVE_PC',rendererMode:f.side==='cloud'?'SOFTWARE':'HARDWARE',deviceClass:f.side==='cloud'?'SOFTWARE_RENDERER':'RTX_5090',fullStereoComplete:true,leftEyeComplete:true,rightEyeComplete:true,cpuSubmitMs:z.cpuSubmitMs,gpuElapsedMs:z.gpuElapsedMs,gpuQueryReady:true,gpuDisjoint:false,timingBasis:'CPU_SUBMIT_AND_READY_GPU_ELAPSED_FULL_STEREO'}));}
 return Object.freeze({status:'SYNTHETIC_FIXTURE_SHAPE_ONLY',reason:'DECLARATIONS_NOT_AUTHENTICATED',samples:Object.freeze(out),...base()});
}
