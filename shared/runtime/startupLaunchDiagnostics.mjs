const DIAGNOSTIC_GLOBAL_KEY = '__stephanosStartupDiagnostics';
const INTERESTING_STORAGE_KEY_PATTERN = /(restore|resume|autolaunch|auto_launch|session|workspace|activeproject|launch|stephanos)/i;

function getGlobalDiagnostics() {
  if (!globalThis[DIAGNOSTIC_GLOBAL_KEY]) {
    globalThis[DIAGNOSTIC_GLOBAL_KEY] = {
      rootLanding: null,
      userInteraction: {
        interacted: false,
        type: null,
        at: null,
      },
      startupSettledAt: null,
      launchTriggers: [],
      renderStages: [],
      fatalRenderError: null,
    };
  }

  return globalThis[DIAGNOSTIC_GLOBAL_KEY];
}

function safeGetStorageEntries(storage, storageKind) {
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return [];
  }

  const entries = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !INTERESTING_STORAGE_KEY_PATTERN.test(String(key))) {
      continue;
    }

    let value = '';
    try {
      value = storage.getItem(key);
    } catch {
      value = '[unreadable]';
    }

    entries.push({
      storageKind,
      key,
      value,
    });
  }

  return entries;
}

function resolveStorageSignals() {
  const localEntries = safeGetStorageEntries(globalThis.localStorage, 'localStorage');
  const sessionEntries = safeGetStorageEntries(globalThis.sessionStorage, 'sessionStorage');
  return [...localEntries, ...sessionEntries];
}

export function markRootLandingLoaded({ href = globalThis.location?.href || '', readyState = globalThis.document?.readyState || '' } = {}) {
  const diagnostics = getGlobalDiagnostics();
  diagnostics.rootLanding = {
    at: new Date().toISOString(),
    href,
    readyState,
  };

  console.info('[StartupAudit] Root landing page loaded', diagnostics.rootLanding);
  return diagnostics.rootLanding;
}

export function attachStartupInteractionListeners(windowRef = globalThis.window) {
  if (!windowRef || typeof windowRef.addEventListener !== 'function') {
    return () => {};
  }

  const markInteraction = (type) => {
    const diagnostics = getGlobalDiagnostics();
    diagnostics.userInteraction = {
      interacted: true,
      type,
      at: new Date().toISOString(),
    };
  };

  const pointerHandler = () => markInteraction('pointerdown');
  const keyHandler = () => markInteraction('keydown');

  windowRef.addEventListener('pointerdown', pointerHandler, { once: true });
  windowRef.addEventListener('keydown', keyHandler, { once: true });

  return () => {
    windowRef.removeEventListener('pointerdown', pointerHandler);
    windowRef.removeEventListener('keydown', keyHandler);
  };
}

export function markStartupSettled() {
  const diagnostics = getGlobalDiagnostics();
  diagnostics.startupSettledAt = new Date().toISOString();
  return diagnostics.startupSettledAt;
}

export function recordStartupRenderStage({
  stage = 'unknown',
  status = 'info',
  sourceModule = 'unknown',
  sourceFunction = 'unknown',
  details = null,
} = {}) {
  const diagnostics = getGlobalDiagnostics();
  const stageRecord = {
    at: new Date().toISOString(),
    stage: String(stage || 'unknown'),
    status: String(status || 'info'),
    sourceModule,
    sourceFunction,
    details,
  };

  diagnostics.renderStages.unshift(stageRecord);
  if (diagnostics.renderStages.length > 100) {
    diagnostics.renderStages.length = 100;
  }

  if (stageRecord.status === 'fatal') {
    diagnostics.fatalRenderError = stageRecord;
  }

  console.info('[StartupAudit] Render stage observed', stageRecord);
  return stageRecord;
}

export function recordStartupLaunchTrigger({
  sourceModule = 'unknown',
  sourceFunction = 'unknown',
  triggerType = 'unknown',
  triggerPayload = null,
  rawTarget = '',
  resolvedTarget = '',
} = {}) {
  const diagnostics = getGlobalDiagnostics();
  const rememberedSessionSignals = resolveStorageSignals();
  const triggerRecord = {
    at: new Date().toISOString(),
    sourceModule,
    sourceFunction,
    triggerType,
    triggerPayload,
    rawTarget,
    resolvedTarget,
    rootLandingLoaded: Boolean(diagnostics.rootLanding),
    rootLanding: diagnostics.rootLanding,
    startupSettledAt: diagnostics.startupSettledAt,
    userInteracted: diagnostics.userInteraction.interacted,
    userInteraction: diagnostics.userInteraction,
    rememberedSessionStateDetected: rememberedSessionSignals.length > 0,
    rememberedSessionSignals,
  };

  diagnostics.launchTriggers.unshift(triggerRecord);
  if (diagnostics.launchTriggers.length > 50) {
    diagnostics.launchTriggers.length = 50;
  }

  console.info('[StartupAudit] Launch trigger observed', triggerRecord);
  return triggerRecord;
}

export function getStartupDiagnosticsSnapshot() {
  const diagnostics = getGlobalDiagnostics();
  return {
    ...diagnostics,
    launchTriggers: diagnostics.launchTriggers.map((entry) => ({ ...entry })),
    renderStages: diagnostics.renderStages.map((entry) => ({ ...entry })),
    fatalRenderError: diagnostics.fatalRenderError ? { ...diagnostics.fatalRenderError } : null,
  };
}

export function resetStartupDiagnostics() {
  delete globalThis[DIAGNOSTIC_GLOBAL_KEY];
}

// Private pure observational projection: no browser APIs, URLs, storage, network, timers or repair actions.
const MAX_MS=600_000;
const ROUTES=new Set(['LOCAL_LAUNCHER','HOSTED_LAUNCHER','UNKNOWN']);
const SURFACES=new Set(['DESKTOP','TABLET','PHONE','XR_BROWSER','UNKNOWN']);
const MODES=new Set(['ADVANCED','FALLBACK','UNKNOWN']);
const boundedEnum=(value,allowed)=>typeof value==='string' && allowed.has(value)?value:'UNKNOWN';
const mark=value=>typeof value==='number' && Number.isFinite(value) && value>=0 && value<=MAX_MS ? value:null;
const elapsed=(a,b)=>a!==null&&b!==null&&b>=a?Math.round(b-a):null;
function projectStartupTiming(value) {
  const unknown=(status='UNKNOWN')=>Object.freeze({
    status,route:'UNKNOWN',surface:'UNKNOWN',mode:'UNKNOWN',
    htmlResponseMs:null,moduleEvaluatedMs:null,discoveryMs:null,firstTileRenderMs:null,
    settledMs:null,settledToBootGateMs:null,visibleBootGateMs:null,
    gateObserved:false,actualInteractionProven:false,repairAuthority:false,
  });
  try {
    if(!value||typeof value!=='object'||Array.isArray(value)) return unknown();
    const own=key=>Object.getOwnPropertyDescriptor(value,key)?.value;
    const route=boundedEnum(own('route'),ROUTES),surface=boundedEnum(own('surface'),SURFACES),mode=boundedEnum(own('mode'),MODES);
    const responseEnd=mark(own('htmlResponseEndMs'));
    const moduleEval=mark(own('moduleEvaluatedAtMs'));
    const discoveryStart=mark(own('discoveryStartedAtMs')),discoveryEnd=mark(own('discoveryFinishedAtMs'));
    const firstTile=mark(own('firstTileRenderAtMs')),settled=mark(own('settledAtMs')),bootGate=mark(own('bootGateAtMs'));
    // Mark origin is navigation-relative monotonic time. Missing timestamps remain unknown; no wall-clock inference.
    if(own('monotonicNavigationOriginConfirmed')!==true) return unknown();
    const rawKeys=['htmlResponseEndMs','moduleEvaluatedAtMs','discoveryStartedAtMs','discoveryFinishedAtMs','firstTileRenderAtMs','settledAtMs','bootGateAtMs'];
    if(rawKeys.some(key=>own(key)!==undefined&&own(key)!==null&&mark(own(key))===null)) return unknown('INVALID');
    const chain=[moduleEval,discoveryStart,discoveryEnd,firstTile,settled,bootGate].filter(x=>x!==null);
    if(chain.some((x,i)=>i>0&&x<chain[i-1])) return unknown('INVALID');
    const outcome=own('existingOutcome');
    const cancelled=outcome==='CANCELLED',failed=outcome==='FAILED';
    const gate=outcome==='SETTLED'&&settled!==null&&bootGate!==null&&own('bootOverlayDisposition')==='HIDDEN'&&own('visibleAtGate')===true;
    return Object.freeze({
      status:cancelled?'CANCELLED':failed?'FAILED':gate?'VISIBLE_SETTLE_GATE_OBSERVED':settled!==null?'SETTLED_GATE_NOT_OBSERVED':'UNKNOWN',
      route,surface,mode,
      htmlResponseMs:responseEnd===null?null:Math.round(responseEnd),
      moduleEvaluatedMs:moduleEval===null?null:Math.round(moduleEval),
      discoveryMs:elapsed(discoveryStart,discoveryEnd),
      firstTileRenderMs:firstTile===null?null:Math.round(firstTile), // completion of existing renderer, not proof of visible tile or usability
      settledMs:settled===null?null:Math.round(settled),
      settledToBootGateMs:gate?elapsed(settled,bootGate):null,
      visibleBootGateMs:gate?Math.round(bootGate):null,
      gateObserved:gate,actualInteractionProven:false,repairAuthority:false,
    });
  } catch {return unknown('INVALID');}
}

// Startup duration is local observation only; never feed launch/repair authority.
export function createStartupTimingObserver(performanceRef = globalThis.performance) {
  const state = { route:'UNKNOWN', surface:'UNKNOWN', mode:'UNKNOWN', monotonicNavigationOriginConfirmed:false };
  const allowedMarks = new Set(['moduleEvaluatedAtMs','discoveryStartedAtMs','discoveryFinishedAtMs','firstTileRenderAtMs','settledAtMs','bootGateAtMs']);
  let finished=false;
  function now() {
    try { const value=performanceRef?.now(); return mark(value); } catch { return null; }
  }
  try {
    const entry=performanceRef?.getEntriesByType?.('navigation')?.[0];
    const current=now();
    if(Number.isFinite(performanceRef?.timeOrigin)&&performanceRef.timeOrigin>0&&entry?.startTime===0&&current!==null) {
      state.monotonicNavigationOriginConfirmed=true;
      const response=mark(entry.responseEnd);
      if(response!==null&&response>0&&response<=current) state.htmlResponseEndMs=response;
    }
  } catch {}
  function observe(phase) {
    if(finished||!allowedMarks.has(phase)||Object.hasOwn(state,phase))return;
    const value=now();
    if(value!==null)state[phase]=value;
  }
  return Object.freeze({
    observe,
    finish({ mode='UNKNOWN', bootHidden=false, visible=false }={}) {
      if(finished)return;
      state.mode=boundedEnum(mode,MODES);
      state.existingOutcome='SETTLED';
      state.bootOverlayDisposition=bootHidden===true?'HIDDEN':'UNKNOWN';
      state.visibleAtGate=visible===true;
      observe('bootGateAtMs');
      finished=true;
    },
    snapshot:()=>projectStartupTiming(state),
  });
}

// The normal launcher does not mount the optional diagnostics panel. Publish
// only its existing bounded, navigation-relative summary on the existing
// diagnostics mount; never create visible UI or expose a runtime payload.
export function renderStartupTimingDataAttribute(node,summary) {
  if(!node)return;
  try {
    const own=key=>summary&&typeof summary==='object'?Object.getOwnPropertyDescriptor(summary,key)?.value:undefined;
    const number=key=>{
      const value=own(key);
      return Number.isSafeInteger(value)&&value>=0&&value<=MAX_MS?value:null;
    };
    const status=own('status');
    const settled=number('settledMs');
    const qualified=(status==='VISIBLE_SETTLE_GATE_OBSERVED'||status==='SETTLED_GATE_NOT_OBSERVED')&&settled!==null;
    const boot=number('visibleBootGateMs');
    const gate=qualified&&status==='VISIBLE_SETTLE_GATE_OBSERVED'&&own('gateObserved')===true&&boot!==null&&boot>=settled;
    const row={
      schemaVersion:1,
      mode:qualified?boundedEnum(own('mode'),MODES):'UNKNOWN',
      htmlResponseMs:qualified?number('htmlResponseMs'):null,
      moduleEvaluatedMs:qualified?number('moduleEvaluatedMs'):null,
      discoveryMs:qualified?number('discoveryMs'):null,
      firstTileRenderMs:qualified?number('firstTileRenderMs'):null,
      settledMs:qualified?settled:null,
      visibleBootGateMs:gate?boot:null,
    };
    node.setAttribute('data-stephanos-startup-timing',JSON.stringify(row));
  } catch {}
}

export function renderStartupTimingSummary(node, summary) {
  if(!node)return;
  try {
    const show=value=>Number.isSafeInteger(value)&&value>=0?`${value} ms`:'unknown';
    const mode=boundedEnum(summary?.mode,MODES);
    node.textContent=`Launch timing (navigation-relative): HTML response ${show(summary?.htmlResponseMs)} · module entry observed ${show(summary?.moduleEvaluatedMs)} · discovery ${show(summary?.discoveryMs)} · first tile renderer completed ${show(summary?.firstTileRenderMs)} · settled ${show(summary?.settledMs)} · visible settle gate ${show(summary?.visibleBootGateMs)} · ${mode}. Not interaction proof.`;
  } catch {}
}
