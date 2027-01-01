import {createGateExteriorOwner} from './gate-exterior-owner.mjs';
import { createHolodeckRoomRenderer, createFrameRateCubeMeter } from './holodeck-room-v1.mjs';
import { createManufacturingUnifiedWorld } from './manufacturing-deck-world-v1.mjs';
import { createHolodeckLocomotion, sampleHolodeckControls } from './holodeck-locomotion-v1.mjs';
import { createHolodeckCubeScene } from './holodeck-cube-scene-v1.mjs';
import { createHolodeckCubeInteraction, sampleControllerVisualHands } from './holodeck-cube-interaction-v1.mjs';
import { createHolodeckScreenInput } from './holodeck-screen-input-v1.mjs';
import { createHolodeckFurnitureInteraction } from './holodeck-furniture-v1.mjs';
import { createHolodeckComfortSolids } from './holodeck-comfort-v1.mjs';
import { createHolodeckDynamicObstacles } from './holodeck-collision-v1.mjs';

// Held items follow the controller, so they cannot obstruct the operator's
// own virtual walking body. All released objects and fixed room geometry remain solid.
export function createHolodeckNavigationObstacles({cubeStates=[],furnitureObstacles=[],heldFurnitureId=null}={}) {
  const cubes=createHolodeckDynamicObstacles(cubeStates);
  const objects=Array.isArray(furnitureObstacles)?furnitureObstacles:[];
  return [...cubes,...objects.filter(item=>!heldFurnitureId||item.id!==`furniture:${heldFurnitureId}`)];
}

// Local, read-only mirror of an already-rendered Cube value. No FPS estimation,
// extra frame or telemetry export. A single deadline drops stale numeric text.
export function createFrameRateCubeDiagnostic({
  write=()=>{},now=()=>performance.now(),setTimeoutRef=globalThis.setTimeout,clearTimeoutRef=globalThis.clearTimeout,
}={}) {
  let owner='preview',timer=null,deadline=null,lastText=null,epoch=0;
  const mode=()=>owner==='immersive'?'immersive app':'browser preview';
  function display(text){if(lastText!==text){lastText=text;try{write(text);}catch{}}}
  function cancel(){epoch++;if(timer!==null)clearTimeoutRef(timer);timer=null;deadline=null;}
  function clear(source,state='unavailable'){
    if(source!==owner)return;
    cancel();
    display((state==='stale'?'Stale':state==='stopped'?'Stopped':'Unavailable')+' · '+mode());
  }
  function select(source){
    if(source!=='preview'&&source!=='immersive')return;
    owner=source;clear(owner);
  }
  function expire(){
    timer=null;
    const current=now();
    if(!Number.isFinite(current)||deadline===null||current>deadline){clear(owner,'stale');return;}
    arm(current);
  }
  function arm(current){const ticket=epoch;timer=setTimeoutRef(()=>{if(ticket===epoch)expire();},Math.max(1,Math.ceil(deadline-current+1)));}
  function publish(source,value,time){
    if(source!==owner)return;
    if(!Number.isInteger(value)||value<=0||value>999||!Number.isFinite(time)){clear(source);return;}
    const current=now();
    if(!Number.isFinite(current)||time-current>250){clear(source);return;}
    if(current-time>250){clear(source,'stale');return;}
    deadline=time+250;
    display(String(value)+' fps · '+mode());
    // Do not replace the pending timer on every rendered callback.
    if(timer===null)arm(current);
  }
  return Object.freeze({select,clear,publish});
}

export const HOLODECK_BASELINE_SESSION_MODE = 'immersive-vr';
export const HOLODECK_BASELINE_MODE = 'Holodeck Baseline';

export function classifyHolodeckDevice(userAgent = '') {
  const normalized = String(userAgent).toLowerCase();
  if (normalized.includes('oculusbrowser') || normalized.includes('quest')) return 'Quest/browser';
  return 'browser';
}

export async function inspectHolodeckBaselineCapabilities({
  navigatorRef = globalThis.navigator,
} = {}) {
  const webxrAvailable = Boolean(navigatorRef?.xr);
  let immersiveSupported = false;
  let reason = webxrAvailable ? 'immersive-vr support not yet proven' : 'WebXR API unavailable';

  if (webxrAvailable && typeof navigatorRef.xr.isSessionSupported === 'function') {
    try {
      immersiveSupported = await navigatorRef.xr.isSessionSupported(HOLODECK_BASELINE_SESSION_MODE);
      reason = immersiveSupported ? 'immersive-vr supported' : 'immersive-vr currently unavailable · waiting for this browser to detect a ready headset';
    } catch (error) {
      reason = `WebXR capability probe failed: ${error?.message || 'unknown error'}`;
    }
  }

  return {
    webxrAvailable,
    immersiveSupported,
    session: 'fallback',
    device: classifyHolodeckDevice(navigatorRef?.userAgent),
    reason,
  };
}

// Browser capability observations never start a session or change the XR runtime.
// One observer owns all refreshes, including direct entry-lifecycle refreshes.
export function createHolodeckCapabilityObserver({
  navigatorRef = globalThis.navigator,
  windowRef = globalThis.window,
  documentRef = globalThis.document,
  inspect = () => inspectHolodeckBaselineCapabilities({ navigatorRef }),
  onCapability = () => {},
  setTimeoutRef = globalThis.setTimeout,
  clearTimeoutRef = globalThis.clearTimeout,
} = {}) {
  let observing = false, pageActive = false, revision = 0, timer = null;
  const xr = navigatorRef?.xr;
  const canObserve = () => observing && pageActive && !documentRef?.hidden;
  function invalidate() {
    revision += 1;
    if (timer !== null) clearTimeoutRef(timer);
    timer = null;
  }
  async function refresh(options = {}) {
    invalidate();
    const ticket = revision;
    if (!canObserve()) return null;
    let capability;
    try { capability = await inspect(); }
    catch (error) {
      capability = {
        webxrAvailable: Boolean(xr), immersiveSupported: false, session: 'fallback',
        device: classifyHolodeckDevice(navigatorRef?.userAgent),
        reason: `WebXR capability probe failed: ${error?.message || 'unknown error'}`,
      };
    }
    if (ticket !== revision || !canObserve()) return null;
    onCapability(capability, options);
    return capability;
  }
  function scheduleRefresh() {
    // Invalidate immediately: an old result must not publish during the debounce.
    invalidate();
    if (!canObserve()) return;
    timer = setTimeoutRef(() => { timer = null; void refresh(); }, 150);
  }
  function visibilityChanged() {
    if (documentRef?.hidden) invalidate();
    else scheduleRefresh();
  }
  function pageHidden(event) {
    pageActive = false;
    invalidate();
    if (!event?.persisted) stop();
  }
  function pageShown() {
    if (!observing) return;
    pageActive = true;
    scheduleRefresh();
  }
  function start() {
    if (observing) return Promise.resolve(null);
    observing = true;
    pageActive = true;
    xr?.addEventListener?.('devicechange', scheduleRefresh);
    windowRef?.addEventListener?.('focus', scheduleRefresh);
    documentRef?.addEventListener?.('visibilitychange', visibilityChanged);
    windowRef?.addEventListener?.('pagehide', pageHidden);
    windowRef?.addEventListener?.('pageshow', pageShown);
    return refresh();
  }
  function stop() {
    observing = false;
    pageActive = false;
    invalidate();
    xr?.removeEventListener?.('devicechange', scheduleRefresh);
    windowRef?.removeEventListener?.('focus', scheduleRefresh);
    documentRef?.removeEventListener?.('visibilitychange', visibilityChanged);
    windowRef?.removeEventListener?.('pagehide', pageHidden);
    windowRef?.removeEventListener?.('pageshow', pageShown);
  }
  return { start, refresh, stop };
}

export async function enterHolodeckBaseline({
  navigatorRef = globalThis.navigator,
  canvas,
  xrWebGLLayerCtor = globalThis.XRWebGLLayer,
  rendererFactory = createHolodeckRoomRenderer,
  textureImage = null,
  gateRoomPreview = false,
  spatialDecks = false,
  gateExteriorEnabled = false,
  onGateExteriorStatus = () => {},
  getCompanionGeometry = null,
  onCompanionStatus = () => {},
  onFrame = () => {},
  onFrameRateSample = () => {},
  onEntryProgress = () => {},
  onLocomotionStatus = () => {},
  onCubeStatus = () => {},
  cubeScene = createHolodeckCubeScene(),
  screen,
  comfort=screen?.comfort,
  furniture=null,
  signal,
  onSession = () => {},
  onSessionEnd = () => {},
} = {}) {
  if (signal?.aborted) return { ok: false, session: null, reason: 'Immersive entry cancelled.' };
  if (!navigatorRef?.xr || typeof navigatorRef.xr.requestSession !== 'function') {
    return { ok: false, session: null, reason: 'WebXR immersive session API unavailable' };
  }

  let session;
  try {
    session = await navigatorRef.xr.requestSession(HOLODECK_BASELINE_SESSION_MODE, {
      optionalFeatures: ['local-floor'],
    });
  } catch (error) {
    return {
      ok: false,
      session: null,
      reason: `immersive-vr session rejected: ${error?.message || 'unknown error'}`,
    };
  }

  let active = true, ended = false, sharedStateStopped = false, endPromise;
  let resolveClosed;
  const sessionClosed = new Promise(resolve => { resolveClosed = resolve; });
  let renderer, cubeInteraction, screenInput, furnitureInput, gateExteriorOwner, deckResetSpace;
  let companionGeometry=null,companionUploadFailed=false,lastCompanionStatus='';
  function reportCompanions(state){if(!getCompanionGeometry||state===lastCompanionStatus)return;lastCompanionStatus=state;try{onCompanionStatus(state);}catch{}}
  function syncCompanions(){
    if(!getCompanionGeometry)return;
    let next=null;
    if(!companionUploadFailed){try{next=getCompanionGeometry()??null;}catch{}}
    if(next===companionGeometry)return;
    try{renderer.setStaticCompanions(next);companionGeometry=next;}
    catch(error){companionUploadFailed=true;renderer.setStaticCompanions(null);companionGeometry=null;}
  }
  let lastGateExteriorStatus='';
  function reportGate(state){if(!gateExteriorEnabled||state===lastGateExteriorStatus)return;lastGateExteriorStatus=state;try{onGateExteriorStatus(state)}catch{}}
  function gateContextLost(event){event.preventDefault();reportGate('unavailable');void endSession();}
  const frameRateMeter=createFrameRateCubeMeter();
  const reportFrameRate=(value,time=null,state='unavailable')=>{try{onFrameRateSample(value,time,state);}catch{}};
  const clearFrameRateDiagnostic=()=>reportFrameRate(null);
  let entryStage='session-granted',firstVisibleViewReturned=false,frameFailureDetail=null;
  const reportEntry=(stage,state,detail)=>{try{onEntryProgress({stage,state,detail});}catch{}};
  function releaseResources() {
    frameRateMeter.reset();
    canvas?.removeEventListener?.('webglcontextlost', stopUnifiedSession);
    deckResetSpace?.removeEventListener?.('reset', stopUnifiedSession);
    deckResetSpace = null;
    session.removeEventListener?.('visibilitychange',frameRateMeter.reset);
    session.removeEventListener?.('visibilitychange',clearFrameRateDiagnostic);
    reportFrameRate(null,null,'stopped');
    active = false;
    canvas?.removeEventListener?.('webglcontextlost',gateContextLost);
    gateExteriorOwner?.dispose();gateExteriorOwner=null;reportGate('stopped');
    for (const value of [renderer, cubeInteraction, screenInput, furnitureInput]) {
      try { if (value === renderer) value?.dispose(); else value?.stop(); } catch {}
    }
    renderer = cubeInteraction = screenInput = furnitureInput = null;companionGeometry=null;
    if (sharedStateStopped) return;
    sharedStateStopped = true;
    for (const value of [furniture, comfort]) try { value?.flush(); } catch {}
    try { cubeScene.stop(); } catch {}
    try { onLocomotionStatus(frameFailureDetail&&!ended
      ? {controller:'VR rendering stopped',state:'paused'}
      : {controller:'No active VR session',state:'ended'}); } catch {}
  }
  function sessionEnded() {
    if (ended) return;
    ended = true;
    resolveClosed();
    signal?.removeEventListener('abort', abortEntry);
    session.removeEventListener?.('end', sessionEnded);
    const resourcesAlreadyStopped=sharedStateStopped;
    releaseResources();
    if(frameFailureDetail){
      reportEntry('frame-render','failed',`${frameFailureDetail} XR session closed.`);
      if(resourcesAlreadyStopped)try { onLocomotionStatus({controller:'No active VR session',state:'ended'}); } catch {}
    }
    try { onSessionEnd(session); } catch {}
  }
  function endSession() {
    releaseResources();
    if (ended) return Promise.resolve();
    endPromise ??= (async () => {
      try { await Promise.race([session.end(), sessionClosed]); sessionEnded(); }
      catch(error){
        if(frameFailureDetail&&!ended)reportEntry('frame-render','failed',`${frameFailureDetail} XR session close was rejected: ${String(error?.message||'unknown error').slice(0,200)}. Waiting for the browser to end the owned session.`);
      }
    })();
    return endPromise;
  }
  function abortEntry() { void endSession(); }
  // Never reinterpret a discontinuous native tracking origin as walking. End
  // this attempt at its last validated position; a fresh explicit entry is
  // required. Graphics restoration cannot reactivate an ended attempt.
  function stopUnifiedSession(event) {
    if (!active) return;
    active=false;
    frameFailureDetail=event?.type==='reset'?'Immersive tracking origin reset.':'Immersive graphics context lost.';
    reportEntry('frame-render','failed',`${frameFailureDetail} Rendering stopped; requesting closure of the owned XR session.`);
    void endSession();
  }
  function requireActive() {
    if (!active || signal?.aborted || ended) throw new Error('Immersive session ended or entry was cancelled during setup.');
  }

  try {
    // Observe cancellation/end before any asynchronous graphics setup. A grant
    // received after pagehide belongs to this attempt and must only be ended.
    session.addEventListener('end', sessionEnded, { once: true });
    session.addEventListener?.('visibilitychange',frameRateMeter.reset);
    session.addEventListener?.('visibilitychange',clearFrameRateDiagnostic);
    signal?.addEventListener('abort', abortEntry, { once: true });
    onSession(session);
    requireActive();
    reportEntry('session-granted','ready','Immersive session granted; preparing graphics.');
    requireActive();
    entryStage='viewport-image';
    // Keep the click's XR request immediate. Image readiness belongs to the
    // granted session's guarded setup, so cancellation and failures close it.
    if (textureImage) {
      if (typeof textureImage.decode === 'function') {
        await Promise.race([textureImage.decode(), sessionClosed]);
        requireActive();
      }
      const width = textureImage.naturalWidth ?? textureImage.width;
      const height = textureImage.naturalHeight ?? textureImage.height;
      if (textureImage.complete === false || !(width > 0 && height > 0)) {
        throw new Error('Viewport texture image is unavailable or has no decoded pixels.');
      }
    }
    entryStage='graphics-context';
    const gl = canvas?.getContext?.('webgl', { xrCompatible: true, alpha: false, antialias: true });
    if (!gl || typeof xrWebGLLayerCtor !== 'function') throw new Error('WebXR graphics layer unavailable');
    if (typeof gl.makeXRCompatible === 'function') await Promise.race([gl.makeXRCompatible(), sessionClosed]);
    requireActive();
    entryStage='graphics-layer';
    session.updateRenderState({ baseLayer: new xrWebGLLayerCtor(session, gl) });
    reportEntry('graphics-layer','ready','Immersive graphics layer created; requesting reference space.');
    requireActive();
    entryStage='reference-space';
    let referenceSpaceType = 'local-floor';
    const referenceSpace = await Promise.race([session.requestReferenceSpace(referenceSpaceType)
      .catch(async () => {
        requireActive();
        referenceSpaceType = 'local';
        return session.requestReferenceSpace(referenceSpaceType);
      }), sessionClosed]);
    requireActive();

    reportEntry('reference-space','ready',`Reference space ready (${referenceSpaceType}); preparing the room.`);
    requireActive();
    entryStage='room-renderer';
    const gatePreviewEnabled = gateRoomPreview === true;
    const deckWorld=gatePreviewEnabled&&spatialDecks===true&&referenceSpaceType==='local-floor'?createManufacturingUnifiedWorld():null;
    if (deckWorld) {
      deckResetSpace = referenceSpace;
      canvas?.addEventListener?.('webglcontextlost', stopUnifiedSession);
      referenceSpace?.addEventListener?.('reset', stopUnifiedSession);
      if (gl.isContextLost?.()) stopUnifiedSession();
      requireActive();
    }
    if(gatePreviewEnabled&&gateExteriorEnabled===true){gateExteriorOwner=createGateExteriorOwner(gl);canvas?.addEventListener?.('webglcontextlost',gateContextLost);reportGate('loading');}
    renderer = rendererFactory({ gl, screen, comfort, furniture, textureImage,
      ...(gatePreviewEnabled ? {gateRoomPreview: true} : {}),...(deckWorld?{manufacturingUnifiedSourcePreview:true,allowUnifiedXr:true}:{}),...(gateExteriorOwner?{gateExterior:gateExteriorOwner}:{}) });
    requireActive();
    entryStage='room-controls';
    const locomotion = createHolodeckLocomotion({ room: renderer.geometry.room,
      obstacles: furniture?[]:renderer.geometry.obstacles, comfort,
      floorRelativeY: referenceSpaceType === 'local-floor',
      ...(gatePreviewEnabled ? {multiRegion: true} : {}),...(deckWorld?{deckWorld}:{}) });
    cubeInteraction = createHolodeckCubeInteraction({scene:cubeScene,furniture});
    screenInput = createHolodeckScreenInput({screen,comfort,furniture});
    furnitureInput = createHolodeckFurnitureInteraction({furniture,cubeScene});
    let collisionKey = '', environmentSolids = [];
    cubeScene.setEnvironmentSolids?.(() => {
      const tilt = comfort?.getState().keyboardTilt ?? 0;
      const offset=furniture?.getOffset?.('keyboard')??[0,0,0];
      const key=tilt+':'+offset.join(',');
      if (key !== collisionKey) {
        collisionKey = key;
        environmentSolids = createHolodeckComfortSolids({ keyboardTilt: tilt, furnitureOffset: offset });
      }
      return environmentSolids;
    });
    let lastCubeStatus = '';
    let lastLocomotionStatus = '';
    let activeController = 'none';
    const drawFrameBody = (time, frame) => {
      if (!active) return;
      if (deckWorld && gl.isContextLost?.()) { stopUnifiedSession(); return; }
      let gamepads = [];
      try { gamepads = navigatorRef.getGamepads?.() ?? []; } catch {}
      const pose = frame.getViewerPose(referenceSpace);
      const input = sampleHolodeckControls({ inputSources: session.inputSources, gamepads,
        preferredSource: activeController });
      if (!active) return;
      if (deckWorld && gl.isContextLost?.()) { stopUnifiedSession(); return; }
      activeController = input.source;
      const cubeStates=cubeScene.getStates?.()??[],heldFurnitureId=furnitureInput.getHeldId();
      const dynamicObstacles=createHolodeckNavigationObstacles({
        cubeStates,furnitureObstacles:furniture?.obstacles?.()??[],heldFurnitureId,
      });
      // Gripping a cube, furniture or dial never commandeers the sticks.
      const navigation = locomotion.update({ time, pose, input,
        visible: session.visibilityState === 'visible', dynamicObstacles,heldObjects:cubeStates.some(c=>c.heldBy)||!!heldFurnitureId });
      const statusKey = `${navigation.controller}:${navigation.state}`;
      if (statusKey !== lastLocomotionStatus) {
        lastLocomotionStatus = statusKey;
        try { onLocomotionStatus({ controller: navigation.controller, state: navigation.state }); } catch {}
      }
      if (!active) return;
      const deckInteractions= !deckWorld || navigation.renderAllowed!==false&&Math.abs(navigation.deckFloorY??0)<1e-6;
      const screenPointers = screenInput.update({time,frame,referenceSpace,pose,navigation,gamepads,visible:session.visibilityState==='visible'&&deckInteractions});
      if (!active) return;
      furnitureInput.update({time,frame,referenceSpace,pose,navigation,gamepads,
        blockedSources:screenInput.getCapturedSources(),visible:session.visibilityState==='visible'&&deckInteractions});
      if (!active) return;
      const cube = cubeInteraction.update({ time, pose, frame, referenceSpace, navigation, gamepads,
        blockedSources:new Set([...screenInput.getCapturedSources(),...furnitureInput.getCapturedSources()]),
        visible: session.visibilityState === 'visible'&&navigation.renderAllowed!==false,...(deckInteractions?{}:{hands:[]}) });
      if (!active) return;
      if(screenPointers.length)cube.pointers=screenPointers;
      const held = cube.cubes.find(c=>c.heldBy);
      const cubeStatus = held ? 'held' : cube.cubes.every(c=>c.sleeping) ? 'resting' : 'falling';
      if (cubeStatus !== lastCubeStatus) {
        lastCubeStatus = cubeStatus;
        try { onCubeStatus({ state: cubeStatus, controller: held?.heldBy }); } catch {}
      }
      if (!active) return;
      cube.frameRateSample=pose&&session.visibilityState==='visible'?frameRateMeter.read(time):null;
      const hands=sampleControllerVisualHands({frame,referenceSpace,navigation,pose,visible:session.visibilityState==='visible'});
      syncCompanions();
      const frameTruth = renderer.drawFrame(frame, referenceSpace, { pose, navigation, cube, hands })
        || { poseAvailable: false, viewCount: 0 };
      if(gateExteriorOwner)reportGate(renderer.getGateExteriorStatus?.()??'unavailable');
      if(getCompanionGeometry)reportCompanions(companionGeometry&&pose&&session.visibilityState==='visible'&&frameTruth.poseAvailable===true&&Number(frameTruth.viewCount)>0?'submitted-unverified':!companionGeometry?'unavailable':'retained');
      frameRateMeter.observe(time,session.visibilityState==='visible'&&frameTruth.poseAvailable===true&&Number(frameTruth.viewCount)>0);
      if (!active) return;
      reportFrameRate(pose&&session.visibilityState==='visible'&&frameTruth.poseAvailable===true&&Number(frameTruth.viewCount)>0?cube.frameRateSample:null,time);
      if(!firstVisibleViewReturned&&pose&&session.visibilityState==='visible'&&frameTruth.poseAvailable===true&&Number(frameTruth.viewCount)>0){
        firstVisibleViewReturned=true;
        reportEntry('first-view','ready',`Immersive rendering callback returned (${Number(frameTruth.viewCount)} views); physical display remains unverified.`);
      }
      if (!active) return;
      try {
        onFrame({
          time,
          poseAvailable: frameTruth.poseAvailable === true,
          viewCount: Number(frameTruth.viewCount) || 0,
        });
      } catch {}
      if (active) frame.session.requestAnimationFrame(draw);
    };
    const draw=(time,frame)=>{
      try{drawFrameBody(time,frame);}catch(error){
        if(!active)return;
        active=false;
        frameFailureDetail=`Immersive frame failed: ${String(error?.message||'unknown error').slice(0,200)}.`;
        reportEntry('frame-render','failed',`${frameFailureDetail} Rendering stopped; requesting closure of the owned XR session.`);
        void endSession();
      }
    };
    entryStage='first-frame';
    reportEntry('first-frame','waiting','Room prepared; waiting for a visible pose and returned immersive render view.');
    requireActive();
    session.requestAnimationFrame(draw);

    return {
      ok: true,
      session,
      referenceSpace,
      referenceSpaceType,
      room: renderer.geometry.room,
      ideaCube: renderer.geometry.ideaCube,
      reason: spatialDecks===true&&!deckWorld?'Stephanos Spatial Workspace lower rooms only: local-floor tracking unavailable for stairs.':'Stephanos Spatial Workspace chamber started; physical headset acceptance remains unproven',
    };
  } catch (error) {
    await endSession();
    return {
      ok: false,
      session: null,
      reason: `Holodeck renderer setup failed: ${error?.message || 'unknown error'} · stage ${entryStage}`,
    };
  }
}

// One pending grant or active room per entry surface. enter() deliberately calls
// the room adapter before scheduling telemetry or returning to the event loop.
export function createHolodeckEntryLifecycle({
  enterRoom = enterHolodeckBaseline,
  createTelemetry = async () => null,
  onState = () => {},
  onTelemetryStatus = () => {},
} = {}) {
  let current = null;
  const notify = (callback, value) => { try { callback(value); } catch {} };
  const owns = run => current === run && !run.controller.signal.aborted && !run.sessionEnded;
  function telemetryFailure(run, error) {
    if (owns(run)) notify(onTelemetryStatus, { state: 'degraded', detail: `Telemetry unavailable: ${error?.message || 'unknown error'}` });
  }
  function endTelemetry(run) {
    if (!run.telemetry || run.telemetryClosed) return;
    run.telemetryClosed = true;
    void Promise.resolve().then(() => run.telemetry.end?.()).catch(error => telemetryFailure(run, error));
  }
  function finish(run, state, result) {
    if (current !== run) return;
    current = null;
    if (state !== 'failed') endTelemetry(run);
    notify(onState, { state, result });
  }
  function onEnded(run) {
    run.sessionEnded = true;
    endTelemetry(run);
    if (run.settled) finish(run, run.result.ok ? 'ended' : 'failed', run.result);
  }
  function enter(roomOptions = {}, telemetryOptions = {}) {
    if (current) return Promise.resolve({ ok: false, busy: true, session: null, reason: 'A Spatial Workspace session is already pending or active.' });
    const run = { controller: new AbortController(), session: null, sessionEnded: false,
      settled: false, result: null, telemetry: null, telemetryClosed: false, telemetryAttached: false };
    current = run;
    let pending;
    try {
      pending = enterRoom({
        ...roomOptions, signal: run.controller.signal,
        onSession: session => { run.session = session; },
        onSessionEnd: session => { if (session === run.session) onEnded(run); },
        onEntryProgress: progress => { if(owns(run)||(current===run&&!run.sessionEnded&&progress.stage==='frame-render')) notify(roomOptions.onEntryProgress,progress); },
        onGateExteriorStatus: state => {if(owns(run))notify(roomOptions.onGateExteriorStatus,state);},
        onCompanionStatus: state => {if(owns(run))notify(roomOptions.onCompanionStatus,state);},
        onFrameRateSample: (value,time,state) => {
          if(owns(run)||(value===null&&current===run&&!run.sessionEnded))try{roomOptions.onFrameRateSample?.(value,time,state);}catch{}
        },
        onFrame: frame => {
          if (!owns(run)) return;
          try { if (run.telemetryAttached && !run.telemetryClosed) run.telemetry?.recordFrame(frame); } catch (error) { telemetryFailure(run, error); }
          try { roomOptions.onFrame?.(frame); } catch {}
        },
      });
    } catch (error) {
      pending = Promise.reject(error);
    }
    notify(onState, { state: 'requesting' });
    run.promise = Promise.resolve(pending).catch(error => ({ ok: false, session: null,
      reason: `Immersive entry failed: ${error?.message || 'unknown error'}` })).then(result => {
      if (result.ok && !owns(run)) result = { ok: false, session: null, reason: 'Immersive entry ended or was cancelled before setup completed.' };
      run.settled = true;
      run.result = result;
      if (!result.ok || !owns(run)) {
        if (!result.ok && run.session && !run.sessionEnded) run.controller.abort();
        if (!run.session || run.sessionEnded) finish(run, result.ok ? 'ended' : 'failed', result);
        else if (current === run) notify(onState, { state: 'stopping', result });
      } else {
        notify(onState, { state: 'active', result });
        if (!owns(run)) {
          result = { ok: false, session: null, reason: 'Immersive entry ended or was cancelled before entry completed.' };
          run.result = result;
        }
      }
      return result;
    });
    void Promise.resolve().then(async () => {
      const telemetry = await createTelemetry({ ...telemetryOptions,
        onStatus: status => { if (owns(run) && !run.telemetryClosed) notify(onTelemetryStatus, status); } });
      run.telemetry = telemetry;
      if (!telemetry) return;
      if (run.controller.signal.aborted || run.sessionEnded) { endTelemetry(run); return; }
      const result = await run.promise;
      if (!result.ok && !run.telemetryClosed) { await telemetry.fail?.(new Error(result.reason)); endTelemetry(run); return; }
      if (!owns(run)) { endTelemetry(run); return; }
      telemetry.attachSession(result.session, { referenceSpaceType: result.referenceSpaceType });
      if (!owns(run)) { endTelemetry(run); return; }
      run.telemetryAttached = true;
      await telemetry.start();
    }).catch(error => { telemetryFailure(run, error); endTelemetry(run); });
    return run.promise;
  }
  function stop() {
    const run = current;
    if (!run) return;
    run.controller.abort();
    endTelemetry(run);
    if (current === run) notify(onState, { state: 'stopping', result: run.result });
  }
  return Object.freeze({ enter, stop, isBusy: () => current !== null });
}
