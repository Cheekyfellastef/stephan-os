import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { importBundledModule, srcRoot } from '../test/renderHarness.mjs';

function createBaseStore(overrides = {}) {
  return {
    status: 'idle',
    isBusy: false,
    lastRoute: 'status',
    commandHistory: [],
    apiStatus: {
      state: 'checking',
      label: 'Checking backend...',
      detail: 'Waiting for health check.',
      baseUrl: '',
      frontendOrigin: 'http://localhost:5173',
      backendDefaultProvider: '',
      backendReachable: false,
      runtimeContext: null,
    },
    provider: 'ollama',
    providerSelectionSource: 'default:free-tier',
    routeMode: 'auto',
    devMode: true,
    fallbackEnabled: true,
    disableHomeNodeForLocalSession: false,
    fallbackOrder: ['groq', 'gemini', 'mock'],
    providerHealth: {},
    getActiveProviderConfig: () => ({ baseURL: '', model: '' }),
    getEffectiveProviderConfig: () => ({ baseURL: '', model: '' }),
    getEffectiveProviderConfigs: () => ({ ollama: { baseURL: '', model: '' } }),
    getActiveProviderConfigSource: () => 'saved:session',
    uiDiagnostics: {
      componentMarker: 'test-marker',
      aiConsoleMarker: 'test-ai-console',
    },
    lastExecutionMetadata: null,
    runtimeStatusModel: undefined,
    uiLayout: {
      commandDeck: true,
      statusPanel: true,
      providerControlsPanel: true,
    },
    togglePanel: () => {},
    setProvider: () => {},
    setUiDiagnostics: () => {},
    workingMemory: {
      recentCommands: [],
      currentTask: '',
      activeFocusLabel: '',
      missionNote: '',
    },
    projectMemory: {
      currentMilestone: '',
    },
    sessionRestoreDiagnostics: {
      message: 'Portable session state restored.',
      reasons: [],
      ignoredFields: [],
    },
    ...overrides,
  };
}

const storeModulePath = path.join(srcRoot, 'test/mockAIStore.js');
const nullComponentPath = path.join(srcRoot, 'test/nullComponent.jsx');
const useAIConsoleMockPath = path.join(srcRoot, 'test/useAIConsoleMock.js');
const useDebugConsoleMockPath = path.join(srcRoot, 'test/useDebugConsoleMock.js');

const statusPanelAliases = {
  '../state/aiStore': storeModulePath,
};

const appAliases = {
  './state/aiStore': storeModulePath,
  '../state/aiStore': storeModulePath,
  './hooks/useAIConsole': useAIConsoleMockPath,
  './hooks/useDebugConsole': useDebugConsoleMockPath,
  './components/DebugConsole': nullComponentPath,
  './components/ToolsPanel': nullComponentPath,
  './components/MemoryPanel': nullComponentPath,
  './components/KnowledgeGraphPanel': nullComponentPath,
  './components/SimulationListPanel': nullComponentPath,
  './components/SimulationPanel': nullComponentPath,
  './components/ProposalPanel': nullComponentPath,
  './components/ActivityPanel': nullComponentPath,
  './components/system/TelemetryFeed': nullComponentPath,
  './components/system/PromptBuilder': nullComponentPath,
  './components/system/PromptBuilder.jsx': nullComponentPath,
  './components/RoadmapPanel': nullComponentPath,
  './components/SimulationHistoryPanel': nullComponentPath,
  './components/ProviderToggle': nullComponentPath,
  './components/MissionPacketQueuePanel': nullComponentPath,
};

const appWithRealConsoleAliases = {
  './state/aiStore': storeModulePath,
  '../state/aiStore': storeModulePath,
  './hooks/useDebugConsole': useDebugConsoleMockPath,
  './components/DebugConsole': nullComponentPath,
  './components/ToolsPanel': nullComponentPath,
  './components/MemoryPanel': nullComponentPath,
  './components/KnowledgeGraphPanel': nullComponentPath,
  './components/SimulationListPanel': nullComponentPath,
  './components/SimulationPanel': nullComponentPath,
  './components/ProposalPanel': nullComponentPath,
  './components/ActivityPanel': nullComponentPath,
  './components/system/TelemetryFeed': nullComponentPath,
  './components/system/PromptBuilder': nullComponentPath,
  './components/system/PromptBuilder.jsx': nullComponentPath,
  './components/RoadmapPanel': nullComponentPath,
  './components/SimulationHistoryPanel': nullComponentPath,
  './components/ProviderToggle': nullComponentPath,
  './components/MissionPacketQueuePanel': nullComponentPath,
};

test('StatusPanel renders when runtimeStatusModel is null or undefined', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({ runtimeStatusModel: null });
  const rendered = renderStatusPanel();

  assert.match(rendered, /Status/);
  assert.match(rendered, /Copy Support Snapshot/);
  assert.doesNotMatch(rendered, /Copy Support Snapshot \[IGNITION LOCAL\]/);
  assert.match(rendered, /Copy Codex Handoff Packet/);
  assert.match(rendered, /Launch State:/);
  assert.match(rendered, /Dependency Summary: pending/);
  assert.match(rendered, /Final Route Source: unknown/);
  assert.match(rendered, /Guardrails Errors: 0/);
  assert.match(rendered, /Guardrails Detail: none/);
});

test('StatusPanel renders truthful placeholders when finalRoute is missing', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
      runtimeStatusModel: {
      appLaunchState: 'degraded',
      requestedRouteMode: 'auto',
      effectiveRouteMode: 'auto',
      selectedProvider: 'ollama',
      routeSelectedProvider: 'ollama',
      activeProvider: 'ollama',
      activeRouteKind: 'local',
      dependencySummary: 'pending',
      runtimeContext: {},
      readyCloudProviders: [],
      readyLocalProviders: [],
      attemptOrder: [],
    },
  });
  const rendered = renderStatusPanel();

  assert.match(rendered, /Final Route Source: unknown/);
  assert.match(rendered, /Final Route Reachable: no/);
  assert.match(rendered, /Preferred Target: unavailable/);
  assert.match(rendered, /Guardrails Warnings: 0/);
});

test('StatusPanel renders truthful placeholders when providerEligibility is missing', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'degraded',
      requestedRouteMode: 'auto',
      effectiveRouteMode: 'auto',
      selectedProvider: 'ollama',
      routeSelectedProvider: 'ollama',
      activeProvider: 'ollama',
      activeRouteKind: 'local',
      finalRoute: {
        routeKind: 'unavailable',
        source: 'route-diagnostics',
      },
      runtimeContext: {},
      readyCloudProviders: [],
      readyLocalProviders: [],
      attemptOrder: [],
    },
  });
  const rendered = renderStatusPanel();

  assert.match(rendered, /Backend-Mediated Providers Eligible: pending/);
  assert.match(rendered, /Local Providers Eligible: pending/);
  assert.match(rendered, /Cloud Providers Eligible: pending/);
});

test('StatusPanel renders freshness routing metadata from last execution', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    lastExecutionMetadata: {
      freshness_need: 'high',
      selected_answer_mode: 'fallback-stale-risk',
      stale_risk: 'high',
      freshness_reason: 'current office-holder query',
      freshness_warning: 'Fresh route unavailable; answer may be stale.',
      ai_policy_mode: 'local-first-cloud-when-needed',
      ai_policy_reason: 'Fresh cloud route was required but unavailable; using truthful stale-risk fallback.',
      context_assembly_used: true,
      context_assembly_mode: 'task-aware',
      context_sources_used: ['runtimeTruth', 'memory'],
      self_build_prompt_detected: false,
      system_awareness_level: 'multi-source',
      context_integrity_preserved: true,
      proposal_packet_active: true,
      proposal_packet_mode: 'self-build-mission-synthesis',
      proposal_packet_confidence: 'medium',
      proposal_packet_truth_preserved: true,
      codex_handoff_available: true,
      operator_approval_required: true,
      execution_eligible: false,
      proposed_move_id: 'codex-handoff-generator',
      proposed_move_title: 'Codex handoff generator',
      proposed_move_rationale: 'High-value move with prerequisites currently observed.',
      proposal_packet_warnings: ['proposal system signal not observed; proposal bridge moves are inferred priorities'],
    },
  });
  const rendered = renderStatusPanel();

  assert.match(rendered, /Last Freshness Need: high/);
  assert.match(rendered, /Last Answer Mode: fallback-stale-risk/);
  assert.match(rendered, /Last Freshness Warning: Fresh route unavailable; answer may be stale\./);
  assert.match(rendered, /AI Policy Mode: local-first-cloud-when-needed/);
  assert.match(rendered, /AI Policy Reason: Fresh cloud route was required but unavailable; using truthful stale-risk fallback\./);
  assert.match(rendered, /\[SYSTEM AWARENESS\] Context Assembly Used: true/);
  assert.match(rendered, /\[SYSTEM AWARENESS\] Assembly Mode: task-aware/);
  assert.match(rendered, /\[SYSTEM AWARENESS\] Context Integrity Preserved: true/);
  assert.match(rendered, /\[MISSION PACKET\] Active: true/);
  assert.match(rendered, /\[MISSION PACKET\] Approval Required: true/);
  assert.match(rendered, /\[MISSION PACKET\] Execution Eligible: false/);
});

test('StatusPanel renders runtime adjudicator diagnostics from canonical runtime truth', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'degraded',
      requestedRouteMode: 'auto',
      effectiveRouteMode: 'cloud-first',
      selectedProvider: 'groq',
      routeSelectedProvider: 'groq',
      activeProvider: 'groq',
      finalRoute: {
        routeKind: 'cloud',
        source: 'backend-cloud-session',
        preferredTarget: 'https://stephanos.example',
        actualTarget: 'https://api.stephanos.example',
      },
        finalRouteTruth: {
          routeKind: 'cloud',
          requestedProvider: 'groq',
          selectedProvider: 'groq',
          executedProvider: 'groq',
          winningTransportKind: 'internet',
          routeSelectionSource: 'runtime-truth-adjudication',
          routeAutoSwitchActive: true,
          routeAutoSwitchReason: 'Auto-switched from home-node to cloud based on deterministic route scoring.',
        },
      runtimeTruth: {
        session: { sessionKind: 'hosted-web', nonLocalSession: true },
        route: { winningReason: 'cloud route won' },
        reachability: { uiReachableState: 'reachable' },
        provider: { executableProvider: 'groq' },
        diagnostics: { blockingIssues: [{ code: 'x' }], invariantWarnings: [{ code: 'y' }] },
      },
      runtimeAdjudication: {
        issues: [{ code: 'x' }, { code: 'y' }],
      },
      runtimeContext: {
        routeCandidates: [{ candidateKey: 'cloud' }],
        routeCandidateWinner: { candidateKey: 'cloud' },
      },
      readyCloudProviders: [],
      readyLocalProviders: [],
      attemptOrder: [],
    },
  });

  const rendered = renderStatusPanel();
  assert.match(rendered, /Adjudicator Blocking Issues: 1/);
  assert.match(rendered, /Adjudicator Warnings: 1/);
  assert.match(rendered, /Adjudicator Total Issues: 2/);
  assert.match(rendered, /Winning Transport Kind: internet/);
  assert.match(rendered, /Route Auto Switch Active: yes/);
  assert.match(rendered, /Route Candidate Count: 1/);
  assert.match(rendered, /Executable Provider \(Adjudicated\): groq/);
});

test('StatusPanel renders warmup retry truth rows without crashing on sparse metadata', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    lastExecutionMetadata: {
      selected_provider_model_warmup_likely: true,
      selected_provider_warmup_retry_eligible: true,
      selected_provider_warmup_retry_applied: true,
      selected_provider_warmup_retry_reason: 'ollama-cold-start-timeout',
      selected_provider_warmup_retry_timeout_ms: 105000,
      selected_provider_fallback_after_warmup_retry: true,
    },
  });
  const rendered = renderStatusPanel();
  assert.match(rendered, /Copy Support Snapshot/);
  assert.match(rendered, /Status/);
});


test('App render regression guard: real useAIConsole boot path still renders startup diagnostics', async () => {
  const { renderApp } = await importBundledModule(path.join(srcRoot, 'test/renderAppEntry.jsx'), appWithRealConsoleAliases);
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: undefined,
    setCommandHistory: () => {},
    setIsBusy: () => {},
    setStatus: () => {},
    setLastRoute: () => {},
    setDebugData: () => {},
    setApiStatus: () => {},
    getActiveProviderConfigSource: () => 'saved:session',
    getEffectiveProviderConfigs: () => ({ ollama: { baseURL: '', model: '' } }),
    getDraftProviderConfig: () => ({ baseURL: '', model: '' }),
    updateDraftProviderConfig: () => {},
    ollamaConnection: {
      lastSuccessfulBaseURL: '',
      lastSuccessfulHost: '',
      recentHosts: [],
      pcAddressHint: '',
      lastSelectedModel: '',
    },
    rememberSuccessfulOllamaConnection: () => {},
    homeNodePreference: null,
    homeNodeLastKnown: null,
    setHomeNodeLastKnown: () => {},
    setHomeNodeStatus: () => {},
    setProviderHealth: () => {},
    lastExecutionMetadata: null,
    setLastExecutionMetadata: () => {},
  });

  const rendered = renderApp();

  assert.match(rendered, /Stephanos Mission Console/);
  assert.match(rendered, /Diagnostics pending|Checking reachable Stephanos route/);
  assert.match(rendered, /Checking backend\.\.\./);
});

test('startup loading state does not blank the page', async () => {
  const { renderApp } = await importBundledModule(path.join(srcRoot, 'test/renderAppEntry.jsx'), appAliases);
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: undefined,
  });
  const rendered = renderApp();

  assert.match(rendered, /Stephanos Mission Console/);
  assert.match(rendered, /Status/);
  assert.match(rendered, /Checking backend\.\.\./);
});

test('Flywheel learning panel renders without window and keeps its document-relative route', async () => {
  const { renderApp } = await importBundledModule(path.join(srcRoot, 'test/renderAppEntry.jsx'), appAliases);
  assert.equal(typeof window, 'undefined');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    uiLayout: {
      commandDeck: true,
      statusPanel: true,
      providerControlsPanel: true,
      flywheelPanel: true,
    },
  });

  const rendered = renderApp();

  const frameSource = /title="OpenClaw Flywheel Learning Panel" src="([^"]+)"/.exec(rendered)?.[1];
  assert.equal(frameSource, '../../flywheel/learning-panel-v1.html');
  for (const [documentUrl, expectedPath] of [
    ['http://127.0.0.1:4173/apps/stephanos/dist/index.html?surface=flywheel', '/apps/flywheel/learning-panel-v1.html'],
    ['https://example.invalid/stephan-os/apps/stephanos/dist/index.html?surface=flywheel', '/stephan-os/apps/flywheel/learning-panel-v1.html'],
  ]) assert.equal(new URL(frameSource, documentUrl).pathname, expectedPath);
  assert.match(rendered, /Browser-local learning observations and suggestions/);
  assert.match(rendered, /All 23 gates remain unverified until the canonical feed publishes them/);
});


test('StatusPanel renders guardrails diagnostics without crashing on partial runtime data', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases);
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'degraded',
      requestedRouteMode: 'auto',
      effectiveRouteMode: 'auto',
      selectedProvider: 'ollama',
      routeSelectedProvider: 'ollama',
      activeProvider: 'ollama',
      activeRouteKind: 'local',
      finalRoute: {
        routeKind: 'unavailable',
        source: 'route-diagnostics',
        preferredTarget: 'unavailable',
        actualTarget: 'unavailable',
        reachability: { selectedRouteReachable: false },
        providerEligibility: {},
      },
      guardrails: {
        ok: false,
        hasErrors: true,
        hasWarnings: false,
        errors: [{ id: 'loopback-contamination', severity: 'error', message: 'Non-local sessions must never expose loopback or localhost as the client-facing route target.' }],
        warnings: [],
        invariants: [],
        summary: { total: 1, errors: 1, warnings: 0 },
      },
      runtimeContext: {},
      readyCloudProviders: [],
      readyLocalProviders: [],
      attemptOrder: [],
    },
  });
  const rendered = renderStatusPanel();

  assert.match(rendered, /Guardrails Errors: 1/);
  assert.match(rendered, /Guardrails Detail: Non-local sessions must never expose loopback or localhost as the client-facing route target\./);
});

test('App route/provider labels are sourced from finalRouteTruth', async () => {
  const { renderApp } = await importBundledModule(path.join(srcRoot, 'test/renderAppEntry.jsx'), appAliases);
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'ready',
      dependencySummary: 'home-node degraded',
      statusTone: 'degraded',
      finalRoute: {
        routeKind: 'home-node',
        source: 'manual',
        preferredTarget: 'http://192.168.0.10:8787',
        actualTarget: 'http://192.168.0.10:8787',
        reachability: { selectedRouteReachable: false },
        providerEligibility: {},
      },
      finalRouteTruth: {
        routeKind: 'home-node',
        requestedProvider: 'ollama',
        selectedProvider: 'groq',
        executedProvider: 'gemini',
        preferredTarget: 'http://192.168.0.10:8787',
        actualTarget: 'http://192.168.0.10:8787',
        source: 'manual',
        routeUsable: false,
        backendReachable: true,
      },
    },
  });

  const rendered = renderApp();
  assert.match(rendered, /Route kind: <strong>home-node<\/strong>/);
  assert.match(rendered, /Requested provider: <strong>ollama<\/strong>/);
  assert.match(rendered, /Selected provider: <strong>groq<\/strong>/);
  assert.match(rendered, /Executed provider: <strong>gemini<\/strong>/);
});


test('Meaning strip projects canonical route truth and keeps unprobed runtime status unverified', async () => {
  const { renderApp } = await importBundledModule(path.join(srcRoot, 'test/renderAppEntry.jsx'), appAliases);

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'ready',
      canonicalRouteRuntimeTruth: {
        winningRoute: 'local-desktop',
        backendReachable: true,
        routeReachable: true,
        routeUsable: true,
        currentBackendHealthFresh: 'yes',
        routeTruthHealthSource: 'refresh-health-poll',
        selectedProvider: 'ollama',
        executedProvider: 'ollama',
        providerHealthState: 'READY',
        fallbackActive: false,
      },
      finalRouteTruth: {
        memoryMode: 'shared',
      },
    },
  });
  const renderedWithTruth = renderApp();
  assert.match(renderedWithTruth, /🟢 BACKEND REACHABLE \| 🧠 AI: OLLAMA \(SELECTED\) \| 📡 ROUTE: LOCAL-DESKTOP \| ✅ NO FALLBACK \| 💾 MEMORY: SHARED/);

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({ runtimeStatusModel: undefined });
  const renderedWithoutTruth = renderApp();
  assert.match(renderedWithoutTruth, /BACKEND UNVERIFIED/);
  assert.match(renderedWithoutTruth, /AI: UNVERIFIED/);
  assert.doesNotMatch(renderedWithoutTruth, /BACKEND REACHABLE|BACKEND UNREACHABLE/);

  const { renderMeaningStrip } = await importBundledModule(
    path.join(srcRoot, 'test/renderMeaningStripEntry.jsx'), {}, 'meaning-strip-missing-truth',
  );
  assert.match(renderMeaningStrip(null), /NO RUNTIME TRUTH AVAILABLE/);
});

test('AIConsole route/provider banner is sourced from finalRouteTruth', async () => {
  const { renderAIConsole } = await importBundledModule(path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'), statusPanelAliases);
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'ready',
      dependencySummary: 'degraded',
      statusTone: 'degraded',
      finalRoute: {
        routeKind: 'home-node',
        source: 'manual',
        preferredTarget: 'http://192.168.0.10:8787',
        actualTarget: 'http://192.168.0.10:8787',
        reachability: { selectedRouteReachable: false },
        providerEligibility: {},
      },
      finalRouteTruth: {
        routeKind: 'home-node',
        requestedProvider: 'ollama',
        selectedProvider: 'groq',
        executedProvider: 'gemini',
        preferredTarget: 'http://192.168.0.10:8787',
        source: 'manual',
        routeUsable: false,
      },
    },
  });
  const rendered = renderAIConsole();
  assert.match(rendered, /Requested: ollama · Selected: groq · Executed: gemini/);
});

test('StatusPanel truth rows degrade uiReachable honestly and keep provider stages distinct', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases);
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    runtimeStatusModel: {
      appLaunchState: 'ready',
      routeKind: 'cloud',
      selectedProvider: 'mock',
      routeSelectedProvider: 'mock',
      activeProvider: 'mock',
      finalRoute: {
        routeKind: 'home-node',
        source: 'manual',
        preferredTarget: 'http://192.168.0.99:8787',
        actualTarget: 'http://192.168.0.99:8787',
        reachability: { selectedRouteReachable: false },
        providerEligibility: {},
      },
      finalRouteTruth: {
        routeKind: 'home-node',
        requestedProvider: 'ollama',
        selectedProvider: 'groq',
        executedProvider: 'gemini',
        uiReachable: false,
        routeUsable: false,
      },
    },
  });

  const rendered = renderStatusPanel();
  assert.match(rendered, /Requested Provider: ollama/);
  assert.match(rendered, /Route Selected Provider: groq/);
  assert.match(rendered, /Active Provider: gemini/);
  assert.match(rendered, /Route Kind: home-node/);
  assert.match(rendered, /Selected Route UI Reachable: no/);
  assert.doesNotMatch(rendered, /Route Kind: cloud/);
  assert.doesNotMatch(rendered, /Requested Provider: mock/);
});

test('StatusPanel renders mission synthesis rows without crashing on partial metadata', async () => {
  const { renderStatusPanel } = await importBundledModule(path.join(srcRoot, 'test/renderStatusPanelEntry.jsx'), statusPanelAliases, 'status-panel');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    lastExecutionMetadata: {
      planning_intent_detected: true,
      planning_mode: 'self-build-mission-synthesis',
      recommendation_reason: 'Top move strengthens bounded orchestration.',
      planning_evidence_sources: ['runtimeTruth'],
      proposal_eligible: true,
      codex_handoff_eligible: false,
      memory_elevation_active: true,
      elevated_memory_count: 2,
      top_memory_influencers: [{ memoryClass: 'build-relevant-memory', summary: 'dist parity recurrence', sourceType: 'durable-memory', graphLinks: [{ state: 'deferred' }] }],
    },
  });

  const rendered = renderStatusPanel();
  assert.match(rendered, /\[MISSION SYNTHESIS\] Active: true/);
  assert.match(rendered, /\[MISSION SYNTHESIS\] Recommended Move: n\/a/);
  assert.match(rendered, /\[MISSION SYNTHESIS\] Recommendation Reason: Top move strengthens bounded orchestration\./);
  assert.match(rendered, /\[MISSION SYNTHESIS\] Proposal Eligible: true/);
  assert.match(rendered, /\[MEMORY ELEVATION\] Active: true/);
  assert.match(rendered, /\[MEMORY ELEVATION\] Top Influencers: build-relevant-memory · dist parity recurrence · durable-memory · graph-deferred/);
});

test('runtime meaning strip uses canonical backend reachability and selected AI provider without claiming execution', async () => {
  const { renderMeaningStrip } = await importBundledModule(
    path.join(srcRoot, 'test/renderMeaningStripEntry.jsx'),
    {}, 'runtime-meaning-strip',
  );

  const reachable = renderMeaningStrip({
    routeKind: 'local-desktop',
    backendReachableState: 'yes',
    currentBackendHealthFresh: 'yes',
    routeTruthHealthSource: 'refresh-health-poll',
    selectedProvider: 'ollama',
    executedProvider: 'unknown',
    providerExecutionGateStatus: 'pending-selection',
    routeLayerStatus: 'healthy',
    fallbackActive: false,
  }, 'recording-only');
  assert.match(reachable, /BACKEND REACHABLE/);
  assert.match(reachable, /AI: OLLAMA \(SELECTED\)/);
  assert.match(reachable, /MEMORY: RECORDING-ONLY/);
  assert.doesNotMatch(reachable, /AI: UNKNOWN|AI: OLLAMA \(EXECUTED\)/);

  const unreachable = renderMeaningStrip({
    routeKind: 'local-desktop',
    backendReachableState: 'no',
    currentBackendHealthFresh: 'yes',
    routeTruthHealthSource: 'refresh-health-poll',
    selectedProvider: 'ollama',
    executedProvider: 'none',
    providerExecutionGateStatus: 'route-blocked',
    routeLayerStatus: 'route-failure',
  });
  assert.match(unreachable, /BACKEND UNREACHABLE FROM UI/);
  assert.match(unreachable, /AI: OLLAMA \(SELECTED\)/);
  assert.match(unreachable, /ROUTE ISSUE/);
  assert.doesNotMatch(unreachable, /BACKEND REACHABLE/);

  const unknown = renderMeaningStrip({
    routeKind: 'unavailable',
    backendReachableState: 'unknown',
    selectedProvider: 'unknown',
    executedProvider: 'none',
  });
  assert.match(unknown, /BACKEND UNVERIFIED/);
  assert.match(unknown, /AI: UNVERIFIED/);
  assert.doesNotMatch(unknown, /BACKEND UNREACHABLE|BACKEND REACHABLE/);

  const stalePositive = renderMeaningStrip({
    routeKind: 'local-desktop',
    backendReachableState: 'yes',
    currentBackendHealthFresh: 'no',
    routeTruthHealthSource: 'stale-route-candidate',
    selectedProvider: 'ollama',
    executedProvider: 'groq',
    fallbackActive: true,
  }, '', { actual_provider_used: 'groq' });
  assert.match(stalePositive, /BACKEND UNVERIFIED/);
  assert.doesNotMatch(stalePositive, /BACKEND REACHABLE/);
  assert.match(stalePositive, /AI: GROQ \(EXECUTION RECORDED; OLLAMA SELECTED\)/);
  assert.match(stalePositive, /FALLBACK ACTIVE/);

  const noRequestYet = renderMeaningStrip({
    routeKind: 'local-desktop',
    backendReachableState: 'yes',
    currentBackendHealthFresh: 'yes',
    routeTruthHealthSource: 'refresh-health-poll',
    selectedProvider: 'ollama',
    executedProvider: 'groq',
  });
  assert.match(noRequestYet, /AI: OLLAMA \(SELECTED\)/);
  assert.doesNotMatch(noRequestYet, /EXECUTION RECORDED/);

  const staleNegative = renderMeaningStrip({
    backendReachableState: 'no', currentBackendHealthFresh: 'no',
    routeTruthHealthSource: 'stale-route-candidate',
  });
  assert.match(staleNegative, /BACKEND UNVERIFIED/);
  assert.doesNotMatch(staleNegative, /BACKEND UNREACHABLE FROM UI/);
});

test('Command Deck status wiring uses the final route projection and transport failure text does not assert service outage', async () => {
  const fs = await import('node:fs/promises');
  const app = await fs.readFile(path.join(srcRoot, 'App.jsx'), 'utf8');
  const consoleHook = await fs.readFile(path.join(srcRoot, 'hooks/useAIConsole.js'), 'utf8');

  assert.match(app, /<MeaningStrip finalRouteTruth=\{routeTruthView\} memoryMode=\{runtimeStatusModel\?\.finalRouteTruth\?\.memoryMode\} lastExecutionMetadata=\{lastExecutionMetadata\} \/>/);
  assert.doesNotMatch(app, /<MeaningStrip finalRouteTruth=\{runtimeStatusModel\?\.finalRouteTruth\}/);
  assert.match(consoleHook, /label: 'Backend connection unreachable from this browser'/);
  assert.doesNotMatch(consoleHook, /label: 'Backend offline'/);
});

test('local browser health preserves explicitly configured loopback backend host, not frontend hostname', async () => {
  const fs = await import('node:fs/promises');
  const hook = await fs.readFile(path.join(srcRoot, 'hooks/useAIConsole.js'), 'utf8');

  assert.match(hook, /const configuredLoopbackHost = extractHostname\(nextRuntimeConfig\.baseUrl\)/);
  assert.match(hook, /const configuredLocalBackend = localDesktopSession && isLoopbackHost\(configuredLoopbackHost\.replace\(/);
  assert.match(hook, /shouldIgnoreHomeNodeForThisSession && !configuredLocalBackend[\s\S]*?\? localDesktopBackendUrl[\s\S]*?: nextRuntimeConfig\.baseUrl/);
  assert.match(hook, /actualTargetUsed: configuredLocalBackend[\s\S]*?\? compatibleBackendBaseUrl/);
  assert.doesNotMatch(hook, /loopbackHostMismatch/, 'frontend origin must not override an explicit IPv4 loopback target');
  assert.match(hook, /const health = await checkApiHealth\(resolvedRuntimeContext\)/);
});
