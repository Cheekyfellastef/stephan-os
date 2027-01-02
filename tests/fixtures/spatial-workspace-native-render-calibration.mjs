import {types} from 'node:util';

const MAX_PAIRS=256, MIN_TRAIN=8, MIN_HOLDOUT=4;
const HEX40=/^[a-f0-9]{40}$/,HEX64=/^[a-f0-9]{64}$/;
const ID=/^[a-zA-Z0-9_-]{1,80}$/;
const base=()=>({physicalHeadsetTimingMeasured:false,physicalHeadsetFps:null,compositorDeadlineProven:false,
  nativeDeviceAuthenticated:false,sourceReceiptAuthenticated:false,productionAuthority:false});
const hold=reason=>Object.freeze({status:'UNKNOWN',reason,estimate:null,...base()});
const exact=(x,keys)=>{
  if(!x||typeof x!=='object'||types.isProxy(x)||Array.isArray(x))return null;
  if(Object.getPrototypeOf(x)!==Object.prototype&&Object.getPrototypeOf(x)!==null)return null;
  const ds=Object.getOwnPropertyDescriptors(x), ks=Reflect.ownKeys(ds);
  if(ks.length!==keys.length||ks.some(k=>typeof k!=='string'||!keys.includes(k)))return null;
  const out=Object.create(null);
  for(const k of keys){const d=ds[k];if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[k]=d.value;}
  return out;
};
const dense=(x,max)=>{
  if(!x||typeof x!=='object'||types.isProxy(x)||!Array.isArray(x)||Object.getPrototypeOf(x)!==Array.prototype)return null;
  const n=x.length;if(!Number.isInteger(n)||n<0||n>max)return null;
  const ds=Object.getOwnPropertyDescriptors(x);
  if(!Number.isInteger(n)||n<0||n>max||Reflect.ownKeys(ds).length!==n+1)return null;
  const out=[];for(let i=0;i<n;i++){const d=ds[i];if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;out.push(d.value);}return out;
};
const matchFields=['sourceHead','rendererSourceHash','sceneHash','workloadId','poseTraceHash','settingsHash','eyeWidth','eyeHeight','targetRefreshHz'];
function tuple(x){
  const t=exact(x,matchFields);
  return t&&typeof t.sourceHead==='string'&&HEX40.test(t.sourceHead)&&
    ['rendererSourceHash','sceneHash','poseTraceHash','settingsHash'].every(k=>typeof t[k]==='string'&&HEX64.test(t[k]))&&
    typeof t.workloadId==='string'&&ID.test(t.workloadId)&&
    ['eyeWidth','eyeHeight'].every(k=>Number.isInteger(t[k])&&t[k]>0&&t[k]<=8192)&&
    Number.isFinite(t.targetRefreshHz)&&t.targetRefreshHz>=30&&t.targetRefreshHz<=240?t:null;
}
const same=(a,b)=>a&&b&&matchFields.every(k=>a[k]===b[k]);
const ms=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=10000;
const identityFields=['environmentFingerprint','cpuModel','gpuModel','driverVersion','browserVersion','rendererProfile','cpuTimerResolutionMs','gpuTimerResolutionMs'];
const literal=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);
function identity(raw,side){
  const x=exact(raw,identityFields);
  if(!x||typeof x.environmentFingerprint!=='string'||!HEX64.test(x.environmentFingerprint)||
    !['cpuModel','gpuModel','driverVersion','browserVersion','rendererProfile'].every(k=>literal(x[k]))||
    !['cpuTimerResolutionMs','gpuTimerResolutionMs'].every(k=>typeof x[k]==='number'&&Number.isFinite(x[k])&&x[k]>0&&x[k]<=100))return null;
  if(side==='native'&&(x.cpuModel!=='Intel Core i7-9700K'||x.gpuModel!=='NVIDIA GeForce RTX 5090'))return null;
  return x;
}
function binding(raw){const b=exact(raw,['cloud','native']);if(!b)return null;const cloud=identity(b.cloud,'cloud'),native=identity(b.native,'native');return cloud&&native&&cloud.environmentFingerprint!==native.environmentFingerprint?{cloud,native}:null;}
const sameIdentity=(a,b)=>a&&b&&identityFields.every(k=>a[k]===b[k]);
function sample(raw,side,expected,expectedIdentity){
  const x=exact(raw,['tuple','runId','sampleId','workUnitId','trialId','identity','environment','rendererMode','deviceClass','fullStereoComplete','leftEyeComplete','rightEyeComplete','cpuSubmitMs','gpuElapsedMs','gpuQueryReady','gpuDisjoint','timingBasis']);
  if(!x||!same(tuple(x.tuple),expected)||!sameIdentity(identity(x.identity,side),expectedIdentity)||typeof x.trialId!=='string'||!ID.test(x.trialId)||typeof x.runId!=='string'||!ID.test(x.runId)||
    typeof x.sampleId!=='string'||!ID.test(x.sampleId)||typeof x.workUnitId!=='string'||!ID.test(x.workUnitId)||x.fullStereoComplete!==true||
    x.leftEyeComplete!==true||x.rightEyeComplete!==true||x.gpuQueryReady!==true||x.gpuDisjoint!==false||
    x.timingBasis!=='CPU_SUBMIT_AND_READY_GPU_ELAPSED_FULL_STEREO'||!ms(x.cpuSubmitMs)||!ms(x.gpuElapsedMs)||
    x.cpuSubmitMs<20*expectedIdentity.cpuTimerResolutionMs||x.gpuElapsedMs<20*expectedIdentity.gpuTimerResolutionMs)return null;
  if(side==='cloud'){
    if(x.environment!=='CLOUD_SIMULATED'||x.rendererMode!=='SOFTWARE'||x.deviceClass!=='SOFTWARE_RENDERER')return null;
  }else if(x.environment!=='NATIVE_PC'||x.rendererMode!=='HARDWARE'||x.deviceClass!=='RTX_5090')return null;
  return x;
}
const median=a=>{const s=[...a].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const scale=(rows,k)=>median(rows.map(r=>r.native[k]/r.cloud[k]));
const factorEnvelope=(rows,k,cloudResolution,nativeResolution)=>Object.freeze({
  lower:median(rows.map(r=>(r.native[k]-nativeResolution)/(r.cloud[k]+cloudResolution))),
  upper:median(rows.map(r=>(r.native[k]+nativeResolution)/(r.cloud[k]-cloudResolution)))
});
const range=(pred,error,cloudMs,cloudResolution,factorRange)=>Object.freeze({estimateMs:pred,
  empiricalResidualEnvelopeMs:Object.freeze([Math.max(0,(cloudMs-cloudResolution)*factorRange.lower*(1-error)),(cloudMs+cloudResolution)*factorRange.upper*(1+error)])});
const summary=(pairs,key,factor,cloudResolution,nativeResolution)=>{
  const errors=pairs.map(r=>Math.abs(r.native[key]-r.cloud[key]*factor)/(r.cloud[key]*factor));
  const quantized=pairs.map(r=>Math.max(
    Math.abs((r.native[key]-nativeResolution)/((r.cloud[key]+cloudResolution)*factor)-1),
    Math.abs((r.native[key]+nativeResolution)/((r.cloud[key]-cloudResolution)*factor)-1)));
  return Object.freeze({medianAbsoluteRelativeError:median(errors),maxAbsoluteRelativeError:Math.max(...errors),maxQuantizationAdjustedRelativeError:Math.max(...quantized)});
};
// Input observations are caller-supplied declarations, not independently authenticated receipts.
export function estimateNativeRenderWork(expectedTuple,rawPairs,rawQuery,rawIdentityBinding){
  const expected=tuple(expectedTuple),identities=binding(rawIdentityBinding),query=expected&&identities&&sample(rawQuery,'cloud',expected,identities.cloud),pairs=dense(rawPairs,MAX_PAIRS);
  if(!expected||!query||!pairs)return hold('INVALID_OR_MISSING_MATCHED_CLOUD_SAMPLE');
  const train=[],check=[],pairIds=new Set(),trialIds=new Set([query.trialId]),sampleIds=new Set(),trainRuns=new Set(),heldRuns=new Set();
  const queryKey='cloud:'+query.runId+':'+query.sampleId;
  for(const raw of pairs){
    const row=exact(raw,['pairId','partition','cloud','native']);
    if(!row||typeof row.pairId!=='string'||!ID.test(row.pairId)||pairIds.has(row.pairId)||!['TRAIN','HOLDOUT'].includes(row.partition))
      return hold('INVALID_OR_DUPLICATE_PAIR');
    pairIds.add(row.pairId);
    const cloud=sample(row.cloud,'cloud',expected,identities.cloud),native=sample(row.native,'native',expected,identities.native);
    if(!cloud||!native||cloud.workUnitId!==native.workUnitId||cloud.trialId!==native.trialId)return hold('MISSING_OR_INVALID_NATIVE_OR_WORKLOAD_PAIR');
    if(trialIds.has(cloud.trialId))return hold('DUPLICATE_OR_QUERY_TRIAL_REUSED');trialIds.add(cloud.trialId);
    const runKeys=['cloud:'+cloud.runId,'native:'+native.runId];
    for(const [i,x] of [cloud,native].entries()){
      const k=runKeys[i]+':'+x.sampleId;
      if(sampleIds.has(k)||k===queryKey)return hold('DUPLICATE_OR_QUERY_SAMPLE_REUSED');
      sampleIds.add(k);
    }
    const own=row.partition==='TRAIN'?trainRuns:heldRuns,other=row.partition==='TRAIN'?heldRuns:trainRuns;
    if(runKeys.some(k=>other.has(k))||cloud.runId===query.runId)return hold('PARTITION_OR_QUERY_RUN_REUSED');
    for(const k of runKeys)own.add(k);
    (row.partition==='TRAIN'?train:check).push({cloud,native});
  }
  const independent=runs=>['cloud:','native:'].every(prefix=>[...runs].filter(k=>k.startsWith(prefix)).length>=2);
  if(train.length<MIN_TRAIN||check.length<MIN_HOLDOUT||!independent(trainRuns)||!independent(heldRuns))return hold('INSUFFICIENT_INDEPENDENT_TRAIN_AND_HOLDOUT_PAIRS');
  for(const key of ['cpuSubmitMs','gpuElapsedMs']){
    const values=train.map(r=>r.cloud[key]);if(query[key]<Math.min(...values)||query[key]>Math.max(...values))return hold('QUERY_OUTSIDE_TRAINING_TIMING_RANGE');
  }
  const cpuFactor=scale(train,'cpuSubmitMs'),gpuFactor=scale(train,'gpuElapsedMs');
  const cpu=summary(check,'cpuSubmitMs',cpuFactor,identities.cloud.cpuTimerResolutionMs,identities.native.cpuTimerResolutionMs),gpu=summary(check,'gpuElapsedMs',gpuFactor,identities.cloud.gpuTimerResolutionMs,identities.native.gpuTimerResolutionMs);
  // Conservative admission threshold for this prototype, not a confidence interval.
  if(!(cpu.maxQuantizationAdjustedRelativeError<=0.25&&gpu.maxQuantizationAdjustedRelativeError<=0.25))
    return Object.freeze({...hold('HELD_OUT_ERROR_EXCEEDS_LIMIT'),heldOut:Object.freeze({cpu,gpu}),trainCount:train.length,holdoutCount:check.length});
  const cpuMs=query.cpuSubmitMs*cpuFactor,gpuMs=query.gpuElapsedMs*gpuFactor;
  const cpuRange=factorEnvelope(train,'cpuSubmitMs',identities.cloud.cpuTimerResolutionMs,identities.native.cpuTimerResolutionMs),gpuRange=factorEnvelope(train,'gpuElapsedMs',identities.cloud.gpuTimerResolutionMs,identities.native.gpuTimerResolutionMs);
  if(![cpuRange.lower,cpuRange.upper,gpuRange.lower,gpuRange.upper].every(x=>Number.isFinite(x)&&x>0))return hold('UNRESOLVED_TIMER_QUANTIZATION');
  if(!ms(cpuMs)||!ms(gpuMs))return hold('PREDICTED_TIMING_OUT_OF_RANGE');
  return Object.freeze({status:'MATCHED_PAIRED_TIMING_ESTIMATE',reason:'CALLER_DECLARED_MATCHED_MEASUREMENTS_ONLY',trainCount:train.length,holdoutCount:check.length,
    factors:Object.freeze({nativeOverCloudCpu:cpuFactor,nativeOverCloudGpu:gpuFactor}),heldOut:Object.freeze({cpu,gpu}),quantizedFactorEnvelope:Object.freeze({cpu:cpuRange,gpu:gpuRange}),
    estimate:Object.freeze({cpu:range(cpuMs,cpu.maxQuantizationAdjustedRelativeError,query.cpuSubmitMs,identities.cloud.cpuTimerResolutionMs,cpuRange),gpu:range(gpuMs,gpu.maxQuantizationAdjustedRelativeError,query.gpuElapsedMs,identities.cloud.gpuTimerResolutionMs,gpuRange),
      bottleneckIndicatorMs:Math.max(cpuMs,gpuMs),physicalFrameTimeProven:false}),
    confidenceIntervalProven:false,physicalFrameRateEstimated:false,...base()});
}
// Separate, explicitly conditional illustration. Never substitutes for measured pairs.
export function illustrateHypotheticalRenderWork(expectedTuple,rawQuery,rawScenario,rawCloudIdentity){
  const expected=tuple(expectedTuple),cloudIdentity=identity(rawCloudIdentity,'cloud'),query=expected&&cloudIdentity&&sample(rawQuery,'cloud',expected,cloudIdentity);
  const scenario=exact(rawScenario,['label','nativeOverCloudCpu','nativeOverCloudGpu']);
  if(!query||!scenario||typeof scenario.label!=='string'||!ID.test(scenario.label)||
    ![scenario.nativeOverCloudCpu,scenario.nativeOverCloudGpu].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0.01&&x<=100))
    return hold('INVALID_HYPOTHETICAL_ASSUMPTIONS');
  const c=query.cpuSubmitMs*scenario.nativeOverCloudCpu,g=query.gpuElapsedMs*scenario.nativeOverCloudGpu;
  if(!ms(c)||!ms(g))return hold('HYPOTHETICAL_TIMING_OUT_OF_RANGE');
  return Object.freeze({status:'HYPOTHETICAL_ONLY',label:scenario.label,estimate:Object.freeze({cpuSubmitMs:c,gpuElapsedMs:g,bottleneckIndicatorMs:Math.max(c,g)}),
    measuredCalibrationAvailable:false,uncertaintyKnown:false,physicalFrameRateEstimated:false,...base()});
}
