import { useEffect, useRef, useState } from 'react';
import { buildProviderStatusSummary, resolveProviderEndpointForDisplay } from '../ai/providerConfig';
import { useAIStore } from '../state/aiStore';
import { ensureRuntimeStatusModel } from '../state/runtimeStatusDefaults';
import { buildFinalRouteTruthView } from '../state/finalRouteTruthView';
import { buildSupportSnapshot } from '../state/supportSnapshot';
import { deriveContinuityLoopSnapshot } from '../state/continuityLoopSnapshot.js';
import { buildMissionPacketKey, normalizeMissionPacketTruth } from '../state/missionPacketWorkflow';
import {
  buildCanonicalCurrentIntent,
  buildCanonicalMemoryContext,
  buildCanonicalMissionPacket,
  buildCanonicalSourceDistAlignment,
} from '../state/runtimeOrchestrationTruth';
import { deriveRuntimeOrchestrationSelectors } from '../state/runtimeOrchestrationSelectors.js';
import {
  STEPHANOS_UI_BUILD_TARGET,
  STEPHANOS_UI_BUILD_TARGET_IDENTIFIER,
  STEPHANOS_UI_BUILD_TIMESTAMP,
  STEPHANOS_UI_GIT_COMMIT,
  STEPHANOS_UI_RUNTIME_ID,
  STEPHANOS_UI_RUNTIME_MARKER,
  STEPHANOS_UI_SOURCE,
  STEPHANOS_UI_SOURCE_FINGERPRINT,
  STEPHANOS_UI_VERSION,
} from '../runtimeInfo';
import {
  STEPHANOS_PROVIDER_ROUTING_MARKER,
  STEPHANOS_ROUTE_ADOPTION_MARKER,
} from '../../../shared/runtime/stephanosRouteMarkers.mjs';
import CollapsiblePanel from './CollapsiblePanel';
import { COPY_STATE, useClipboardButtonState } from '../hooks/useClipboardButtonState';
import { writeTextToClipboard } from '../utils/clipboardCopy';
import { recordCopyFeedbackEvent } from '../utils/copyFeedbackRecorder';
import UIRealityStatusPanel from './UIRealityStatusPanel';
import { requestStephanosBackend, resolveStephanosBackendClientTarget } from '../../../shared/runtime/backendClient.mjs';

function nodeVisibleInDom(node) {
  if (!node || typeof window === 'undefined') return false;
  const style = window.getComputedStyle(node);
  if (!style || style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = node.getBoundingClientRect?.();
  return Boolean(rect && rect.width > 0 && rect.height > 0);
}

function buildLiveUiRealitySnapshot({ cachedReality = null } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return { reality: cachedReality, source: 'unavailable' };
  const sampledAt = new Date().toISOString();
  const aiCoreNode = document.querySelector('[data-testid="ai-core-mission-console"]');
  const aiCorePane = document.querySelector('[data-pane-id="aiCoreMissionConsolePanel"]');
  const marker =
    aiCoreNode?.querySelector('[data-mission-console-component="MissionConsoleTile"]')
    || aiCorePane?.querySelector('[data-mission-console-component="MissionConsoleTile"]')
    || null;
  const componentTrace = {
    source: marker && aiCoreNode?.contains(marker) ? 'dom' : marker ? 'pane-fallback' : 'missing',
    isMissionConsoleTile: marker ? 'yes' : 'no',
    panelId: marker?.getAttribute('data-mission-console-panel-id') || 'unknown',
    registrationEffectSeen: marker?.getAttribute('data-mission-console-registration-effect-seen') || 'no',
    registrationCallbackPropPresent: marker?.getAttribute('data-mission-console-registration-callback-prop-present') || 'no',
    registrationCallbackInvoked: marker?.getAttribute('data-mission-console-registration-callback-invoked') || 'no',
    registrationDropBoundary: marker?.getAttribute('data-mission-console-registration-drop-boundary') || 'visible-surface-not-missionconsoletile',
  };
  const rendered = Boolean(aiCoreNode);
  const closestPane = aiCoreNode?.closest?.('[data-pane-id]') || null;
  const collapsedAncestor = aiCoreNode?.closest?.('.panel-body[hidden], [data-testid$="-body"][hidden]') || null;
  const visible = rendered && nodeVisibleInDom(aiCoreNode) && !collapsedAncestor;
  const visibilityReason = !rendered ? 'not-mounted' : collapsedAncestor ? 'collapsed-ancestor' : visible ? 'visible' : 'hidden-css';
  const reality = {
    ...(cachedReality && typeof cachedReality === 'object' ? cachedReality : {}),
    sampledAt,
    aiCoreMissionConsole: {
      ...((cachedReality && cachedReality.aiCoreMissionConsole) || {}),
      rendered,
      visible,
      visibilityReason,
      collapsedAncestorPaneId: collapsedAncestor?.closest?.('[data-pane-id]')?.getAttribute?.('data-pane-id') || null,
      domParentPaneId: closestPane?.getAttribute?.('data-pane-id') || 'unknown',
      domParentPaneTitle: closestPane?.getAttribute?.('data-pane-title') || 'unknown',
      componentTrace,
    },
    stateDomMismatch: Boolean(cachedReality?.aiCoreMissionConsole?.visibilityReason === 'collapsed' && visible),
    stateDomMismatchReason: cachedReality?.aiCoreMissionConsole?.visibilityReason === 'collapsed' && visible
      ? 'state-collapsed-dom-visible'
      : 'none',
  };
  return { reality, source: 'live-dom' };
}

export default function StatusPanel({ finalAgentView = null, intentToBuildTruth = null, missionBridgeTruth = null } = {}) {
  const [copyNotice, setCopyNotice] = useState(null);
  const { copyState: supportSnapshotCopyState, setCopyState: setSupportSnapshotCopyState } = useClipboardButtonState();
  const { copyState: codexHandoffCopyState, setCopyState: setCodexHandoffCopyState } = useClipboardButtonState();
  const [frictionText, setFrictionText] = useState('');
  const {
    status,
    isBusy,
    lastRoute,
    commandHistory,
    apiStatus,
    provider,
    providerSelectionSource,
    routeMode,
    devMode,
    fallbackEnabled,
    disableHomeNodeForLocalSession,
    fallbackOrder,
    providerHealth,
    getActiveProviderConfig,
    getEffectiveProviderConfig,
    getActiveProviderConfigSource,
    uiDiagnostics,
    lastExecutionMetadata,
    runtimeStatusModel,
    operatorReliefProjectionBridge,
    uiLayout,
    togglePanel,
    workingMemory,
    projectMemory,
    sessionRestoreDiagnostics,
    homeNodeStatus,
    missionPacketWorkflow,
    surfaceFrictionEvents,
    surfaceFrictionPatterns,
    surfaceProtocolRecommendations,
    acceptedSurfaceRules,
    reportSurfaceFriction,
    clearSurfaceFrictionEvents,
    acceptSurfaceRecommendation,
    rejectSurfaceRecommendation,
    revertSurfaceRule,
    debugData,
  } = useAIStore();

  const safeApiStatus = apiStatus || {};
  const safeProviderHealth = providerHealth && typeof providerHealth === 'object' ? providerHealth : {};
  const safeUiLayout = uiLayout || {};
  const safeCommandHistory = Array.isArray(commandHistory) ? commandHistory : [];
  const safeSessionRestoreDiagnostics = sessionRestoreDiagnostics || { message: 'Portable session state restored.', reasons: [], ignoredFields: [] };
  const safeWorkingMemory = workingMemory || { recentCommands: [], currentTask: '', activeFocusLabel: '', missionNote: '', lastIntentType: '', lastMissionPacketSummary: '' };
  const safeProjectMemory = projectMemory || { currentMilestone: '' };
  const latest = safeCommandHistory[safeCommandHistory.length - 1];
  const continuityMode = latest?.continuity_mode || 'recording-only';
  const activeConfig = getActiveProviderConfig();
  const statusSummary = buildProviderStatusSummary(provider, activeConfig, safeApiStatus.baseUrl, safeProviderHealth[provider]);
  const runtimeStatus = ensureRuntimeStatusModel(runtimeStatusModel);
  // finalRoute is the sole resolved route truth for UI rendering; guardrails report when any projection drifts.
  const finalRoute = runtimeStatus.finalRoute ?? {};
  const finalRouteTruth = runtimeStatus.finalRouteTruth ?? {};
  const runtimeTruth = runtimeStatus.runtimeTruth ?? {};
  const canonicalTruth = runtimeStatus.canonicalRouteRuntimeTruth ?? {};
  const adjudication = runtimeStatus.runtimeAdjudication ?? { issues: [] };
  const runtimeSessionTruth = runtimeTruth.session ?? {};
  const runtimeRouteTruth = runtimeTruth.route ?? {};
  const runtimeReachabilityTruth = runtimeTruth.reachabilityTruth ?? {};
  const runtimeProviderTruth = runtimeTruth.provider ?? {};
  const runtimeDiagnosticsTruth = runtimeTruth.diagnostics ?? {};
  const runtimeContext = runtimeStatus.runtimeContext ?? {};
  const routeTruthView = buildFinalRouteTruthView(runtimeStatus);
  const routeCandidates = Array.isArray(runtimeContext.routeCandidates) ? runtimeContext.routeCandidates : [];
  const routeWinner = runtimeContext.routeCandidateWinner || {};
  const persistenceTruth = finalRouteTruth.persistence
    || runtimeContext?.bridgeTransportTruth?.persistence
    || {};
  const continuitySnapshot = deriveContinuityLoopSnapshot({ runtimeStatus, commandHistory: safeCommandHistory });
  const providerEligibility = runtimeTruth.providerEligibility ?? finalRoute.providerEligibility ?? {};
  const reachability = runtimeTruth.reachabilityRaw ?? runtimeTruth.reachability ?? finalRoute.reachability ?? {};
  const homeNodeDiagnostics = runtimeContext.routeDiagnostics?.['home-node'] ?? {};
  const interactionAuditSummary = [
    `click:${uiDiagnostics.homeNodeInputClickReceived ? 'yes' : 'no'}`,
    `focus:${uiDiagnostics.homeNodeInputFocusReceived ? 'yes' : 'no'}`,
    `input:${uiDiagnostics.homeNodeInputEventReceived ? 'yes' : 'no'}`,
    `state-updated:${uiDiagnostics.homeNodeInputStateUpdated ? 'yes' : 'no'}`,
    `overwritten:${uiDiagnostics.homeNodeInputStateOverwritten ? 'yes' : 'no'}`,
  ].join(' · ');
  const homeNodeAttempts = Array.isArray(homeNodeStatus?.attempts) ? homeNodeStatus.attempts : [];
  const runtimeDiagnostics = uiDiagnostics.runtimeDiagnostics || {};
  const surfaceAwareness = runtimeContext.surfaceAwareness || {};
  const surfaceIdentity = surfaceAwareness.surfaceIdentity || {};
  const surfaceCapabilities = surfaceAwareness.surfaceCapabilities || {};
  const effectiveSurfaceExperience = surfaceAwareness.effectiveSurfaceExperience || {};
  const latestSurfaceFriction = Array.isArray(surfaceFrictionEvents) && surfaceFrictionEvents.length > 0
    ? surfaceFrictionEvents[surfaceFrictionEvents.length - 1]
    : null;
  const latestPattern = Array.isArray(surfaceFrictionPatterns) && surfaceFrictionPatterns.length > 0
    ? surfaceFrictionPatterns[surfaceFrictionPatterns.length - 1]
    : null;
  const homeNodeAttemptSummary = homeNodeAttempts.length
    ? homeNodeAttempts.map((attempt) => {
      const base = `${attempt.source || 'unknown'}:${attempt.host || 'unknown'}`;
      return attempt.ok
        ? `${base} accepted`
        : `${base} rejected (${attempt.failureDetail || attempt.reason || 'unknown failure'})`;
    }).join(' | ')
    : 'no probe attempts captured';
  const homeNodeActionMatch = String(homeNodeDiagnostics.blockedReason || homeNodeDiagnostics.reason || '')
    .match(/Action:\s*([^]+)$/i);
  const homeNodeAction = homeNodeActionMatch?.[1]?.trim() || 'n/a';
  const missionPacketTruth = normalizeMissionPacketTruth(lastExecutionMetadata || {});
  const missionPacketKey = buildMissionPacketKey(missionPacketTruth);
  const missionPacketDecision = missionPacketWorkflow?.decisions?.find((entry) => entry.packetKey === missionPacketKey) || null;
  const missionPacketDecisionLabel = missionPacketDecision?.decision || 'pending-review';
  const guardrails = runtimeStatus.guardrails ?? { summary: { total: 0, errors: 0, warnings: 0 }, errors: [], warnings: [] };
  const cognitiveAdjudication = runtimeStatus.cognitiveAdjudication ?? {};
  const watcherSummary = cognitiveAdjudication.diagnosisSummary ?? {};
  const watcherContradictions = Array.isArray(cognitiveAdjudication.contradictions) ? cognitiveAdjudication.contradictions : [];
  const watcherPatterns = Array.isArray(cognitiveAdjudication.patternMatches) ? cognitiveAdjudication.patternMatches : [];
  const watcherCandidates = Array.isArray(cognitiveAdjudication.rootCauseCandidates) ? cognitiveAdjudication.rootCauseCandidates : [];
  const primaryGuardrailMessage = guardrails.errors?.[0]?.message || guardrails.warnings?.[0]?.message || 'none';
  const executionTruth = isBusy
    ? 'busy'
    : !lastExecutionMetadata?.actual_provider_used
      ? status
      : lastExecutionMetadata.provider_answered === false
        ? `failed via ${lastExecutionMetadata.actual_provider_used}`
      : lastExecutionMetadata.fallback_used
        ? `fallback via ${lastExecutionMetadata.actual_provider_used} after ${lastExecutionMetadata.requested_provider_for_request || lastExecutionMetadata.selected_provider || 'selected-provider'} failure`
        : lastExecutionMetadata.actual_provider_used === 'mock'
          ? 'mock response'
          : `${lastExecutionMetadata.actual_provider_used} answered`;
  const responseTruth = lastExecutionMetadata?.actual_provider_used
    ? (lastExecutionMetadata.actual_provider_used === 'mock' ? 'mock' : 'live')
    : 'n/a';
  const providerEndpointDisplay = resolveProviderEndpointForDisplay({
    providerKey: provider,
    config: activeConfig,
    runtimeContext,
    sessionRestoreDiagnostics,
  });
  const readyCloudProviders = runtimeStatus.readyCloudProviders.length > 0 ? runtimeStatus.readyCloudProviders.join(', ') : 'pending';
  const readyLocalProviders = runtimeStatus.readyLocalProviders.length > 0 ? runtimeStatus.readyLocalProviders.join(', ') : 'pending';
  const attemptOrder = runtimeStatus.attemptOrder.length > 0 ? runtimeStatus.attemptOrder.join(' → ') : 'pending';
  const sessionRestoreReason = safeSessionRestoreDiagnostics.reasons?.[0] || runtimeContext.restoreDecision || 'Portable session state restored.';
  const browserWindow = typeof window !== 'undefined' ? window : null;
  const browserNavigator = typeof navigator !== 'undefined' ? navigator : null;
  const uiRealityHarness = browserWindow?.__STEPHANOS_UI_REALITY__ || runtimeDiagnostics?.stephanosUiReality || null;
  const snapshotProviderKey = routeTruthView.selectedProvider || routeTruthView.executedProvider || provider;
  const snapshotProviderConfig = (typeof getEffectiveProviderConfig === 'function'
    ? getEffectiveProviderConfig(snapshotProviderKey)
    : null) || activeConfig;
  const snapshotStatusSummary = buildProviderStatusSummary(
    snapshotProviderKey,
    snapshotProviderConfig,
    safeApiStatus.baseUrl,
    safeProviderHealth[snapshotProviderKey],
  );
  const snapshotProviderEndpointDisplay = resolveProviderEndpointForDisplay({
    providerKey: snapshotProviderKey,
    config: snapshotProviderConfig,
    runtimeContext,
    sessionRestoreDiagnostics,
  });
  const workspaceBackendReachability = String(routeTruthView.backendReachableState || '').toLowerCase();
  const workspaceBackendState = ['yes', 'true', 'online', 'reachable', 'ready'].includes(workspaceBackendReachability)
    ? 'online'
    : ['no', 'false', 'offline', 'unreachable', 'failed'].includes(workspaceBackendReachability)
      ? 'offline'
      : 'unknown';
  const workspaceRenderState = Number(runtimeDiagnostics.eventRatePerSecond || 0) > 100
    ? 'looping'
    : isBusy
      ? 'busy'
      : 'stable';
  const workspaceBackendRuntimeContext = {
    frontendOrigin: browserWindow?.location?.origin || '',
    baseUrl: safeApiStatus.baseUrl || '',
    hostedExecutionBridgeUrl: runtimeContext?.bridgeTransportTruth?.bridgeHostedExecutionBridgeUrl
      || runtimeContext?.bridgeTransportTruth?.bridgeHostedExecutionTarget
      || '',
    bridgeUrl: runtimeContext?.homeNodeBridge?.backendUrl
      || runtimeContext?.bridgeTransportTruth?.bridgeOperatorTransportUrl
      || '',
    homeNodeBridge: runtimeContext?.homeNodeBridge || null,
  };

  const resolveWorkspaceTarget = context => {
    try { return resolveStephanosBackendClientTarget(context).resolvedBaseUrl || ''; }
    catch { return ''; }
  };
  const displayWorkspaceTarget = resolveWorkspaceTarget(workspaceBackendRuntimeContext);
  const latestWorkspaceContext = useRef(workspaceBackendRuntimeContext);
  const workspaceRoute = useRef({ target: displayWorkspaceTarget, revision: 0 });
  const [workspaceLearningObservation, setWorkspaceLearningObservation] = useState(null);
  const unknownWorkspaceLearning = { state: 'unknown', lessonCount: 0, latestLessonId: 'none',
    latestLessonSummary: 'No Shared Lesson loaded.' };
  const sharedWorkspaceLearning = workspaceLearningObservation?.target === displayWorkspaceTarget
    && workspaceLearningObservation?.revision === workspaceRoute.current.revision
    ? workspaceLearningObservation.learning : unknownWorkspaceLearning;
  const observeWorkspaceTarget = target => {
    if (workspaceRoute.current.target !== target) {
      workspaceRoute.current = { target, revision: workspaceRoute.current.revision + 1 };
      setWorkspaceLearningObservation(null);
    }
    return workspaceRoute.current.revision;
  };
  // Display invalidation follows effective routing without adding read/write polls.
  useEffect(() => {
    latestWorkspaceContext.current = workspaceBackendRuntimeContext;
    observeWorkspaceTarget(displayWorkspaceTarget);
  }, [workspaceBackendRuntimeContext, displayWorkspaceTarget]);

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    // Cancel only superseded reads; the existing advisory POST is independent.
    const readLifetime = new AbortController();
    const observeCurrentTarget = () => {
      if (!cancelled) observeWorkspaceTarget(resolveWorkspaceTarget(latestWorkspaceContext.current));
    };

    const refreshSharedWorkspaceBridge = async () => {
      const readTarget = resolveWorkspaceTarget(latestWorkspaceContext.current);
      const readRevision = observeWorkspaceTarget(readTarget);
      try {
        if (!readTarget) throw new Error('Shared Workspace observation route unavailable.');
        const readUrl = new URL('/api/shared-workspace/dashboard-feed', readTarget).href;
        const observationUrl = new URL('/api/shared-workspace/support-observation', readTarget).href;
        // Bind this advisory read/write pair to the same incumbent route; never
        // accept redirected lesson evidence or dispatch observations elsewhere.
        const fetchExact = (expectedUrl, expectedMethod) => async (url, options) => {
          if (new URL(url).href !== expectedUrl || options.method !== expectedMethod) {
            throw new Error('Shared Workspace observation route changed.');
          }
          const response = await globalThis.fetch(url, { ...options, redirect: 'error' });
          if (response.redirected !== false || new URL(response.url).href !== expectedUrl) {
            throw new Error('Shared Workspace observation response route unverified.');
          }
          return response;
        };
        const feedResult = await requestStephanosBackend({
          path: '/api/shared-workspace/dashboard-feed',
          fetchImpl: fetchExact(readUrl, 'GET'),
          runtimeContext: latestWorkspaceContext.current,
          timeoutMs: 10000,
          signal: readLifetime.signal,
        });
        observeCurrentTarget();
        if (cancelled || feedResult.transport?.successfulBaseUrl !== readTarget
          || workspaceRoute.current.target !== readTarget || workspaceRoute.current.revision !== readRevision) return;
        const lessons = Array.isArray(feedResult.json?.records?.lessonRecords)
          ? feedResult.json.records.lessonRecords
          : [];
        const latestLesson = lessons[0] || null;
        const learning = {
          state: String(feedResult.json?.state || 'unknown'),
          lessonCount: lessons.length,
          latestLessonId: latestLesson?.lessonId || 'none',
          latestLessonSummary: latestLesson?.summary || 'No Shared Lesson loaded.',
        };
        setWorkspaceLearningObservation({ target: readTarget, revision: readRevision, learning });

        try {
          await requestStephanosBackend({
            path: '/api/shared-workspace/support-observation',
            method: 'POST',
            fetchImpl: fetchExact(observationUrl, 'POST'),
            runtimeContext: latestWorkspaceContext.current,
            timeoutMs: 10000,
            body: {
              backendState: workspaceBackendState,
              routeMode: routeTruthView.requestedMode || routeMode || 'auto',
              flywheelState: learning.state,
              lessonCount: learning.lessonCount,
              latestLessonId: learning.latestLessonId,
              renderState: workspaceRenderState,
            },
          });
        } catch {
          // Outbound Support Snapshot observation is advisory only.
          // Preserve the successfully read Shared Workspace learning truth.
        }
      } catch {
        observeCurrentTarget();
        if (!cancelled && workspaceRoute.current.target === readTarget && workspaceRoute.current.revision === readRevision) {
          setWorkspaceLearningObservation(previous => ({ target: readTarget, revision: readRevision,
            learning: { ...(previous?.target === readTarget && previous?.revision === readRevision
              ? previous.learning : unknownWorkspaceLearning), state: 'unreachable' } }));
        }
      } finally {
        if (!cancelled && typeof window !== 'undefined') {
          timer = window.setTimeout(refreshSharedWorkspaceBridge, 30000);
        }
      }
    };

    void refreshSharedWorkspaceBridge();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', observeCurrentTarget);
      window.addEventListener('storage', observeCurrentTarget);
    }
    return () => {
      cancelled = true;
      readLifetime.abort();
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', observeCurrentTarget);
        window.removeEventListener('storage', observeCurrentTarget);
      }
      if (timer !== null && typeof window !== 'undefined') window.clearTimeout(timer);
    };
  }, [
    workspaceBackendRuntimeContext.frontendOrigin,
    workspaceBackendRuntimeContext.baseUrl,
    workspaceBackendRuntimeContext.hostedExecutionBridgeUrl,
    workspaceBackendRuntimeContext.bridgeUrl,
    workspaceBackendState,
    workspaceRenderState,
    routeTruthView.requestedMode,
    routeMode,
  ]);

  const notifyCopyResult = (message, tone) => {
    setCopyNotice({ message, tone });
    globalThis.setTimeout(() => {
      setCopyNotice((current) => (current?.message === message ? null : current));
    }, 2800);
  };
  const handleReportSurfaceFriction = () => {
    const candidate = String(frictionText || '').trim();
    if (!candidate) {
      notifyCopyResult('Enter friction text before submitting.', 'error');
      return;
    }
    const frictionEvent = reportSurfaceFriction({ userText: candidate, source: 'operator-text' });
    setFrictionText('');
    notifyCopyResult(`Surface friction captured: ${frictionEvent.frictionType}`, 'success');
  };
  const activeRecommendations = Array.isArray(surfaceProtocolRecommendations)
    ? surfaceProtocolRecommendations.filter((entry) => entry.status === 'active')
    : [];
  const orchestrationMemoryContext = buildCanonicalMemoryContext({
    continuitySnapshot,
    missionPacketWorkflow,
    memoryElevation: runtimeStatus?.runtimeTruth?.memoryElevation || {},
    surfaceAwareness,
    surfaceFrictionPatterns,
  });
  const orchestrationCurrentIntent = buildCanonicalCurrentIntent({
    intent: runtimeStatus?.runtimeTruth?.intent || {},
    missionPacket: {
      ...missionPacketTruth,
      status: missionPacketDecisionLabel === 'accept' ? 'accepted' : 'awaiting-approval',
      title: missionPacketTruth.moveTitle,
    },
    proposal: {
      active: missionPacketTruth.active,
      moveId: missionPacketTruth.moveId,
      warnings: missionPacketTruth.warnings,
      status: missionPacketTruth.active ? 'proposed' : 'proposed',
    },
    execution: {
      lastExecutionMetadata,
      status: lastExecutionMetadata?.provider_answered === false
        ? 'failed'
        : lastExecutionMetadata?.actual_provider_used ? 'completed' : 'not-executing',
      actualProvider: lastExecutionMetadata?.actual_provider_used,
    },
  });
  const orchestrationMissionPacket = buildCanonicalMissionPacket({
    missionPacketTruth,
    missionPacketWorkflow,
    currentIntent: orchestrationCurrentIntent,
  });
  const sourceDistAlignment = buildCanonicalSourceDistAlignment({
    sourceFingerprint: STEPHANOS_UI_SOURCE_FINGERPRINT,
    buildRuntimeMarker: STEPHANOS_UI_RUNTIME_MARKER,
    buildCommit: STEPHANOS_UI_GIT_COMMIT,
    buildTimestamp: STEPHANOS_UI_BUILD_TIMESTAMP,
    runtimeTruth: runtimeStatus?.runtimeTruth || {},
    runtimeContext: runtimeStatus?.runtimeContext || {},
  });
  const orchestrationSelectors = deriveRuntimeOrchestrationSelectors({
    canonicalMemoryContext: orchestrationMemoryContext,
    canonicalCurrentIntent: orchestrationCurrentIntent,
    canonicalMissionPacket: orchestrationMissionPacket,
    missionPacketWorkflow,
    finalRouteTruth: routeTruthView,
  });
  const buildSnapshotText = (uiRealityInput, uiRealitySampling = {}) => buildSupportSnapshot({
    runtimeStatus: {
      ...runtimeStatus,
      sharedWorkspaceLearning,
      lastExecutionMetadata: lastExecutionMetadata && typeof lastExecutionMetadata === 'object' ? lastExecutionMetadata : {},
      operatorReliefProjectionBridge,
      providerSelectionSource,
      activeProviderConfigSource: getActiveProviderConfigSource(),
      devMode,
      fallbackEnabled,
      providerEndpoint: snapshotProviderEndpointDisplay,
      providerModel: snapshotStatusSummary.model,
      lastUiDefaultProvider: lastExecutionMetadata?.ui_default_provider || provider,
      lastUiRequestedProvider: lastExecutionMetadata?.ui_requested_provider,
      lastRequestedProviderIntent: lastExecutionMetadata?.requested_provider_intent || 'n/a',
      lastExplicitProviderOverrideForRequest: lastExecutionMetadata?.explicit_provider_override_for_request || 'no',
      lastFreshnessCandidateProvider: lastExecutionMetadata?.freshness_candidate_provider || 'n/a',
      lastExecutionRequestedProvider: lastExecutionMetadata?.execution_requested_provider || 'n/a',
      lastRequestedProviderForRequest: lastExecutionMetadata?.requested_provider_for_request || lastExecutionMetadata?.requested_provider,
      lastFallbackProviderUsed: lastExecutionMetadata?.fallback_provider_used || 'n/a',
      lastBackendDefaultProvider: lastExecutionMetadata?.backend_default_provider || safeApiStatus.backendDefaultProvider,
      lastRequestedProvider: lastExecutionMetadata?.requested_provider
        || lastExecutionMetadata?.requested_provider_for_request
        || routeTruthView.requestedProvider,
      lastRequestSelectedProvider: lastExecutionMetadata?.selected_provider || 'n/a',
      lastRouterSelectedProvider: lastExecutionMetadata?.router_selected_provider || 'n/a',
      lastSelectedProvider: lastExecutionMetadata?.execution_selected_provider
        || lastExecutionMetadata?.actual_provider_used
        || lastExecutionMetadata?.timeout_effective_provider
        || routeTruthView?.executedProvider
        || routeTruthView?.selectedProvider
        || 'n/a',
      lastExecutableProvider: lastExecutionMetadata?.executable_provider || 'n/a',
      lastActualProviderUsed: lastExecutionMetadata?.actual_provider_used,
      lastActualModelUsed: lastExecutionMetadata?.actual_model_used || 'n/a',
      lastModelUsed: lastExecutionMetadata?.model_used,
      lastProviderOverrideReason: lastExecutionMetadata?.provider_override_reason || 'n/a',
      lastOllamaModelDefault: lastExecutionMetadata?.ollama_model_default || 'n/a',
      lastOllamaModelPreferred: lastExecutionMetadata?.ollama_model_preferred || 'n/a',
      lastOllamaModelRequested: lastExecutionMetadata?.ollama_model_requested || 'n/a',
      lastOllamaModelSelected: lastExecutionMetadata?.ollama_model_selected || 'n/a',
      lastOllamaLoadMode: lastExecutionMetadata?.ollama_load_mode || 'n/a',
      lastOllamaLoadPolicyApplied: String(lastExecutionMetadata?.ollama_load_policy_applied ?? 'n/a'),
      lastOllamaLoadPolicyReason: lastExecutionMetadata?.ollama_load_policy_reason || 'n/a',
      lastOllamaHeavyModelRequested: String(lastExecutionMetadata?.ollama_heavy_model_requested ?? 'n/a'),
      lastOllamaHeavyModelAllowed: String(lastExecutionMetadata?.ollama_heavy_model_allowed ?? 'n/a'),
      lastOllamaModelBeforeLoadPolicy: lastExecutionMetadata?.ollama_model_before_load_policy || 'n/a',
      lastOllamaModelAfterLoadPolicy: lastExecutionMetadata?.ollama_model_after_load_policy || 'n/a',
      lastOllamaReasoningMode: lastExecutionMetadata?.ollama_reasoning_mode || 'n/a',
      lastOllamaEscalationActive: String(lastExecutionMetadata?.ollama_escalation_active ?? 'n/a'),
      lastOllamaEscalationReason: lastExecutionMetadata?.ollama_escalation_reason || 'n/a',
      lastFastResponseLaneEligible: String(lastExecutionMetadata?.fast_response_lane_eligible ?? 'n/a'),
      lastFastResponseLaneActive: String(lastExecutionMetadata?.fast_response_lane_active ?? 'n/a'),
      lastFastResponseLaneReason: lastExecutionMetadata?.fast_response_lane_reason || 'n/a',
      lastFastResponseModel: lastExecutionMetadata?.fast_response_model || 'n/a',
      lastFastResponseStreaming: String(lastExecutionMetadata?.fast_response_streaming ?? 'n/a'),
      lastStreamingRequested: String(lastExecutionMetadata?.streaming_requested ?? 'n/a'),
      lastStreamingModePreference: lastExecutionMetadata?.streaming_mode_preference || 'n/a',
      lastStreamingPreferenceRehydrated: lastExecutionMetadata?.streaming_mode_preference_rehydrated === true ? 'yes' : 'no',
      lastStreamingPersistenceSource: lastExecutionMetadata?.streaming_persistence_source || 'n/a',
      lastStreamingPersistenceUpdatedAt: lastExecutionMetadata?.streaming_persistence_updated_at || 'n/a',
      lastStreamingRequestSource: lastExecutionMetadata?.streaming_request_source || 'n/a',
      lastStreamingPolicyDecision: lastExecutionMetadata?.streaming_policy_decision || 'n/a',
      lastStreamingPolicyReason: lastExecutionMetadata?.streaming_policy_reason || 'n/a',
      lastStreamingSupported: String(lastExecutionMetadata?.streaming_supported ?? 'n/a'),
      lastStreamingUsed: String(lastExecutionMetadata?.streaming_used ?? 'n/a'),
      lastStreamingProvider: lastExecutionMetadata?.streaming_provider || 'n/a',
      lastStreamingModel: lastExecutionMetadata?.streaming_model || 'n/a',
      lastStreamingFinalized: String(lastExecutionMetadata?.streaming_finalized ?? 'n/a'),
      lastStreamingCompletionQuality: lastExecutionMetadata?.streaming_completion_quality || 'n/a',
      lastFinalMetadataMissing: String(lastExecutionMetadata?.final_metadata_missing ?? 'n/a'),
      lastStreamingFallbackReason: lastExecutionMetadata?.streaming_fallback_reason || 'n/a',
      lastEscalationModel: lastExecutionMetadata?.escalation_model || 'n/a',
      lastEscalationReason: lastExecutionMetadata?.escalation_reason || 'n/a',
      lastOllamaFallbackModel: lastExecutionMetadata?.ollama_fallback_model || 'n/a',
      lastOllamaFallbackModelUsed: String(lastExecutionMetadata?.ollama_fallback_model_used ?? 'n/a'),
      lastOllamaFallbackReason: lastExecutionMetadata?.ollama_fallback_reason || 'n/a',
      lastOllamaTimeoutMs: String(lastExecutionMetadata?.ollama_timeout_ms ?? 'n/a'),
      lastOllamaTimeoutSource: lastExecutionMetadata?.ollama_timeout_source || 'n/a',
      lastOllamaTimeoutModel: lastExecutionMetadata?.ollama_timeout_model || 'n/a',
      lastUiRequestTimeoutMs: String(lastExecutionMetadata?.ui_request_timeout_ms ?? 'n/a'),
      lastBackendRouteTimeoutMs: String(lastExecutionMetadata?.backend_route_timeout_ms ?? 'n/a'),
      lastProviderTimeoutMs: String(lastExecutionMetadata?.provider_timeout_ms ?? 'n/a'),
      lastModelTimeoutMs: String(lastExecutionMetadata?.model_timeout_ms ?? 'n/a'),
      lastTimeoutPolicySource: lastExecutionMetadata?.timeout_policy_source || 'n/a',
      lastTimeoutEffectiveProvider: lastExecutionMetadata?.timeout_effective_provider || 'n/a',
      lastTimeoutEffectiveModel: lastExecutionMetadata?.timeout_effective_model || 'n/a',
      lastTimeoutOverrideApplied: String(lastExecutionMetadata?.timeout_override_applied ?? 'n/a'),
      lastTimeoutFailureLayer: lastExecutionMetadata?.timeout_failure_layer || 'n/a',
      lastTimeoutFailureLabel: lastExecutionMetadata?.timeout_failure_label || 'n/a',
      lastExecutionCancelled: String(lastExecutionMetadata?.execution_cancelled ?? 'n/a'),
      lastCancellationSource: lastExecutionMetadata?.cancellation_source || 'n/a',
      lastProviderCancelled: String(lastExecutionMetadata?.provider_cancelled ?? 'n/a'),
      lastProviderCancelReason: lastExecutionMetadata?.provider_cancel_reason || 'n/a',
      lastOllamaAbortSent: String(lastExecutionMetadata?.ollama_abort_sent ?? 'n/a'),
      lastUiTimeoutTriggered: String(lastExecutionMetadata?.ui_timeout_triggered ?? 'n/a'),
      lastBackendTimeoutTriggered: String(lastExecutionMetadata?.backend_timeout_triggered ?? 'n/a'),
      lastAbortSignalCreated: String(lastExecutionMetadata?.abort_signal_created ?? 'n/a'),
      lastAbortSignalFired: String(lastExecutionMetadata?.abort_signal_fired ?? 'n/a'),
      lastAbortForwardedToRouter: String(lastExecutionMetadata?.abort_forwarded_to_router ?? 'n/a'),
      lastAbortForwardedToProvider: String(lastExecutionMetadata?.abort_forwarded_to_provider ?? 'n/a'),
      lastAbortForwardedToOllamaFetch: String(lastExecutionMetadata?.abort_forwarded_to_ollama_fetch ?? 'n/a'),
      lastOllamaFetchAborted: String(lastExecutionMetadata?.ollama_fetch_aborted ?? 'n/a'),
      lastOllamaReaderCancelled: String(lastExecutionMetadata?.ollama_reader_cancelled ?? 'n/a'),
      lastProviderGenerationStillRunningUnknown: String(lastExecutionMetadata?.provider_generation_still_running_unknown ?? 'n/a'),
      lastProviderGenerationConfirmedStopped: String(lastExecutionMetadata?.provider_generation_confirmed_stopped ?? 'n/a'),
      lastCancellationEffectiveness: lastExecutionMetadata?.cancellation_effectiveness || 'n/a',
      lastGroqEndpointUsed: lastExecutionMetadata?.groq_endpoint_used || 'n/a',
      lastGroqModelUsed: lastExecutionMetadata?.groq_model_used || 'n/a',
      lastGroqFreshWebActive: String(lastExecutionMetadata?.groq_fresh_web_active ?? 'n/a'),
      lastGroqFreshCandidateAvailable: String(lastExecutionMetadata?.groq_fresh_web_candidate_available ?? 'n/a'),
      lastGroqFreshCandidateModel: lastExecutionMetadata?.groq_fresh_candidate_model || 'n/a',
      lastGroqFreshWebPath: lastExecutionMetadata?.groq_fresh_web_path || 'n/a',
      lastGroqCapabilityReason: lastExecutionMetadata?.groq_capability_reason || 'n/a',
      lastZeroCostPolicy: String(lastExecutionMetadata?.zero_cost_policy ?? statusSummary.providerCapability?.zeroCostPolicy ?? 'n/a'),
      lastPaidFreshRoutesEnabled: String(lastExecutionMetadata?.paid_fresh_routes_enabled ?? statusSummary.providerCapability?.paidFreshRoutesEnabled ?? 'n/a'),
      lastFreshCapabilityMode: lastExecutionMetadata?.fresh_capability_mode || statusSummary.providerCapability?.freshCapabilityMode || 'n/a',
      lastResponseTruth: responseTruth,
      lastFallbackUsed: lastExecutionMetadata ? (lastExecutionMetadata.fallback_used ? 'yes' : 'no') : 'n/a',
      lastFallbackReason: lastExecutionMetadata?.fallback_reason,
      lastSelectedProviderHealthOk: String(lastExecutionMetadata?.selected_provider_health_ok ?? 'n/a'),
      lastSelectedProviderHealthState: lastExecutionMetadata?.selected_provider_health_state || 'n/a',
      lastSelectedProviderExecutionViability: lastExecutionMetadata?.selected_provider_execution_viability || 'n/a',
      lastSelectedProviderExecutionFailureLayer: lastExecutionMetadata?.selected_provider_execution_failure_layer || 'n/a',
      lastSelectedProviderExecutionFailureLabel: lastExecutionMetadata?.selected_provider_execution_failure_label || 'n/a',
      lastSelectedProviderExecutionFailurePhase: lastExecutionMetadata?.selected_provider_execution_failure_phase || 'n/a',
      lastSelectedProviderTimeoutCategory: lastExecutionMetadata?.selected_provider_timeout_category || 'n/a',
      lastSelectedProviderModelWarmupLikely: String(lastExecutionMetadata?.selected_provider_model_warmup_likely ?? 'n/a'),
      lastSelectedProviderWarmupRetryEligible: String(lastExecutionMetadata?.selected_provider_warmup_retry_eligible ?? 'n/a'),
      lastSelectedProviderWarmupRetryApplied: String(lastExecutionMetadata?.selected_provider_warmup_retry_applied ?? 'n/a'),
      lastSelectedProviderWarmupRetryReason: lastExecutionMetadata?.selected_provider_warmup_retry_reason || 'n/a',
      lastSelectedProviderWarmupRetryTimeoutMs: String(lastExecutionMetadata?.selected_provider_warmup_retry_timeout_ms ?? 'n/a'),
      lastSelectedProviderWarmupRetryAttemptCount: String(lastExecutionMetadata?.selected_provider_warmup_retry_attempt_count ?? 'n/a'),
      lastSelectedProviderFirstAttemptElapsedMs: String(lastExecutionMetadata?.selected_provider_first_attempt_elapsed_ms ?? 'n/a'),
      lastSelectedProviderFinalAttemptElapsedMs: String(lastExecutionMetadata?.selected_provider_final_attempt_elapsed_ms ?? 'n/a'),
      lastSelectedProviderInitialFailureLayer: lastExecutionMetadata?.selected_provider_initial_failure_layer || 'n/a',
      lastSelectedProviderInitialFailureLabel: lastExecutionMetadata?.selected_provider_initial_failure_label || 'n/a',
      lastSelectedProviderInitialFailurePhase: lastExecutionMetadata?.selected_provider_initial_failure_phase || 'n/a',
      lastSelectedProviderInitialTimeoutCategory: lastExecutionMetadata?.selected_provider_initial_timeout_category || 'n/a',
      lastSelectedProviderFinalExecutionOutcome: lastExecutionMetadata?.selected_provider_final_execution_outcome || 'n/a',
      lastSelectedProviderFallbackAfterWarmupRetry: String(lastExecutionMetadata?.selected_provider_fallback_after_warmup_retry ?? 'n/a'),
      lastSelectedProviderElapsedMs: String(lastExecutionMetadata?.selected_provider_elapsed_ms ?? 'n/a'),
      lastExplicitProviderFallbackPolicyTriggered: String(lastExecutionMetadata?.explicit_provider_fallback_policy_triggered ?? 'n/a'),
      lastEffectiveAnswerMode: lastExecutionMetadata?.effective_answer_mode || 'n/a',
      lastFreshProviderAttempted: lastExecutionMetadata?.fresh_provider_attempted || 'n/a',
      lastFreshProviderSucceeded: String(lastExecutionMetadata?.fresh_provider_succeeded ?? 'n/a'),
      lastFreshProviderFailureReason: lastExecutionMetadata?.fresh_provider_failure_reason || 'n/a',
      lastGroundingEnabled: String(lastExecutionMetadata?.grounding_enabled ?? 'n/a'),
      lastGroundingActiveForRequest: lastExecutionMetadata?.grounding_active_for_request || 'n/a',
      lastFreshnessRequiredForTruth: String(lastExecutionMetadata?.freshness_required_for_truth ?? 'n/a'),
      lastFreshAnswerRequired: String(lastExecutionMetadata?.fresh_answer_required ?? 'n/a'),
      lastFreshProviderAvailableForRequest: String(lastExecutionMetadata?.fresh_provider_available_for_request ?? 'n/a'),
      lastStaleFallbackPermitted: String(lastExecutionMetadata?.stale_fallback_permitted ?? 'n/a'),
      lastStaleFallbackAttempted: lastExecutionMetadata ? (lastExecutionMetadata.stale_fallback_attempted ? 'yes' : 'no') : 'n/a',
      lastStaleFallbackUsed: lastExecutionMetadata ? (lastExecutionMetadata.stale_fallback_used ? 'yes' : 'no') : 'n/a',
      lastStaleAnswerWarning: lastExecutionMetadata?.stale_answer_warning || 'n/a',
      lastFreshnessNeed: lastExecutionMetadata?.freshness_need || 'n/a',
      lastAnswerTruthMode: lastExecutionMetadata?.answer_truth_mode || 'n/a',
      lastFreshnessIntegrityPreserved: String(lastExecutionMetadata?.freshness_integrity_preserved ?? 'n/a'),
      lastFreshnessIntegrityFailureReason: lastExecutionMetadata?.freshness_integrity_failure_reason || 'n/a',
      lastFreshnessTruthReason: lastExecutionMetadata?.freshness_truth_reason || 'n/a',
      lastFreshnessNextActions: Array.isArray(lastExecutionMetadata?.freshness_next_actions)
        ? lastExecutionMetadata.freshness_next_actions.join(', ')
        : 'n/a',
      lastFreshnessReason: lastExecutionMetadata?.freshness_reason || 'n/a',
      lastStaleRisk: lastExecutionMetadata?.stale_risk || 'n/a',
      lastAnswerMode: lastExecutionMetadata?.selected_answer_mode || 'n/a',
      lastOverrideDenialReason: lastExecutionMetadata?.override_denial_reason || 'n/a',
      lastFreshnessWarning: lastExecutionMetadata?.freshness_warning || 'n/a',
      lastAiPolicyMode: lastExecutionMetadata?.ai_policy_mode || 'local-first-cloud-when-needed',
      lastAiPolicyReason: lastExecutionMetadata?.ai_policy_reason || 'Local-first policy applied.',
      lastRetrievalMode: lastExecutionMetadata?.retrieval_mode || 'none',
      lastRetrievalEligible: String(lastExecutionMetadata?.retrieval_eligible ?? 'n/a'),
      lastRetrievalUsed: String(lastExecutionMetadata?.retrieval_used ?? 'n/a'),
      lastRetrievalReason: lastExecutionMetadata?.retrieval_reason || 'n/a',
      lastRetrievedChunkCount: String(lastExecutionMetadata?.retrieved_chunk_count ?? '0'),
      lastRetrievalIndexStatus: lastExecutionMetadata?.retrieval_index_status || 'n/a',
      lastRetrievalQuery: lastExecutionMetadata?.retrieval_query || 'n/a',
      lastRetrievedSources: Array.isArray(lastExecutionMetadata?.retrieved_sources)
        ? lastExecutionMetadata.retrieved_sources.map((source) => `${source.sourceType || source.sourceId || 'source'}:${source.path || 'n/a'}#${source.chunkIndex ?? 'n/a'}`)
        : [],
      lastMemoryEligible: String(lastExecutionMetadata?.memory_eligible ?? 'n/a'),
      lastMemoryPromoted: String(lastExecutionMetadata?.memory_promoted ?? 'n/a'),
      lastMemoryReason: lastExecutionMetadata?.memory_reason || 'n/a',
      lastMemorySourceType: lastExecutionMetadata?.memory_source_type || 'n/a',
      lastMemorySourceRef: lastExecutionMetadata?.memory_source_ref || 'n/a',
      lastMemoryConfidence: lastExecutionMetadata?.memory_confidence || 'n/a',
      lastMemoryClass: lastExecutionMetadata?.memory_class || 'durable',
      lastMemoryElevationActive: String(lastExecutionMetadata?.memory_elevation_active ?? 'n/a'),
      lastMemoryElevationMode: lastExecutionMetadata?.memory_elevation_mode || 'bounded',
      lastMemoryTruthPreserved: String(lastExecutionMetadata?.memory_truth_preserved ?? 'n/a'),
      lastMemoryCandidatesConsidered: String(lastExecutionMetadata?.memory_candidates_considered ?? 0),
      lastElevatedMemoryCount: String(lastExecutionMetadata?.elevated_memory_count ?? 0),
      lastGraphLinkedMemoryCount: String(lastExecutionMetadata?.graph_linked_memory_count ?? 0),
      lastDeferredGraphLinkCount: String(lastExecutionMetadata?.deferred_graph_link_count ?? 0),
      lastBuildRelevantMemoryCount: String(lastExecutionMetadata?.build_relevant_memory_count ?? 0),
      lastMissionCriticalMemoryCount: String(lastExecutionMetadata?.mission_critical_memory_count ?? 0),
      lastContinuityConfidence: lastExecutionMetadata?.continuity_confidence || 'low',
      lastContinuityReason: lastExecutionMetadata?.continuity_reason || 'n/a',
      lastRecurrenceSignals: Array.isArray(lastExecutionMetadata?.recurrence_signals)
        ? lastExecutionMetadata.recurrence_signals.join(', ')
        : 'n/a',
      lastMemoryElevationWarnings: Array.isArray(lastExecutionMetadata?.memory_elevation_warnings)
        ? lastExecutionMetadata.memory_elevation_warnings.join(', ')
        : 'n/a',
      lastGraphLinkTruthPreserved: String(lastExecutionMetadata?.graph_link_truth_preserved ?? 'n/a'),
      lastGraphLinkReason: lastExecutionMetadata?.graph_link_reason || 'n/a',
      lastSourceProvenanceSummary: Array.isArray(lastExecutionMetadata?.source_provenance_summary)
        ? lastExecutionMetadata.source_provenance_summary.join(', ')
        : 'n/a',
      lastMemoryInformedRecommendation: lastExecutionMetadata?.memory_informed_recommendation || 'n/a',
      lastTopMemoryInfluencers: Array.isArray(lastExecutionMetadata?.top_memory_influencers)
        ? lastExecutionMetadata.top_memory_influencers.map((memory) => `${memory.memoryClass || 'memory'}:${memory.summary || 'n/a'}:${memory.sourceType || 'unknown'}`).join(' | ')
        : 'n/a',

      lastContextAssemblyUsed: String(lastExecutionMetadata?.context_assembly_used ?? 'n/a'),
      lastContextAssemblyMode: lastExecutionMetadata?.context_assembly_mode || 'n/a',
      lastContextSourcesUsed: Array.isArray(lastExecutionMetadata?.context_sources_used)
        ? lastExecutionMetadata.context_sources_used.join(', ')
        : 'n/a',
      lastSelfBuildPromptDetected: String(lastExecutionMetadata?.self_build_prompt_detected ?? 'n/a'),
      lastSelfBuildReason: lastExecutionMetadata?.self_build_reason || 'n/a',
      lastSystemAwarenessLevel: lastExecutionMetadata?.system_awareness_level || 'baseline',
      lastAugmentedPromptUsed: String(lastExecutionMetadata?.augmented_prompt_used ?? 'n/a'),
      lastAugmentedPromptLength: String(lastExecutionMetadata?.augmented_prompt_length ?? '0'),
      lastContextIntegrityPreserved: String(lastExecutionMetadata?.context_integrity_preserved ?? 'n/a'),
      lastContextAssemblyWarnings: Array.isArray(lastExecutionMetadata?.context_assembly_warnings)
        ? lastExecutionMetadata.context_assembly_warnings.join(', ')
        : 'n/a',
      lastPlanningActive: String(lastExecutionMetadata?.planning_intent_detected ?? 'n/a'),
      lastPlanningMode: lastExecutionMetadata?.planning_mode || 'inactive',
      lastPlanningConfidence: lastExecutionMetadata?.planning_confidence || 'low',
      lastPlanningMaturityEstimate: lastExecutionMetadata?.current_system_maturity_estimate || 'unknown',
      lastRecommendedNextMove: lastExecutionMetadata?.recommended_next_move?.title || 'n/a',
      lastRecommendationReason: lastExecutionMetadata?.recommendation_reason || 'n/a',
      lastPlanningCandidateMoveCount: String(Array.isArray(lastExecutionMetadata?.candidate_moves) ? lastExecutionMetadata.candidate_moves.length : 0),
      lastPlanningEvidenceSources: Array.isArray(lastExecutionMetadata?.planning_evidence_sources)
        ? lastExecutionMetadata.planning_evidence_sources.join(', ')
        : 'n/a',
      lastPlanningTruthWarnings: Array.isArray(lastExecutionMetadata?.planning_truth_warnings)
        ? lastExecutionMetadata.planning_truth_warnings.join(', ')
        : 'n/a',
      lastProposalEligible: String(lastExecutionMetadata?.proposal_eligible ?? 'n/a'),
      lastCodexHandoffEligible: String(lastExecutionMetadata?.codex_handoff_eligible ?? 'n/a'),
      lastProposalPacketActive: String(lastExecutionMetadata?.proposal_packet_active ?? 'n/a'),
      lastProposalPacketMode: lastExecutionMetadata?.proposal_packet_mode || 'inactive',
      lastProposalPacketConfidence: lastExecutionMetadata?.proposal_packet_confidence || 'low',
      lastProposalPacketTruthPreserved: String(lastExecutionMetadata?.proposal_packet_truth_preserved ?? 'n/a'),
      lastCodexHandoffAvailable: String(lastExecutionMetadata?.codex_handoff_available ?? 'n/a'),
      lastOperatorApprovalRequired: String(lastExecutionMetadata?.operator_approval_required ?? 'true'),
      lastProposedMoveId: lastExecutionMetadata?.proposed_move_id || 'n/a',
      lastProposedMoveTitle: lastExecutionMetadata?.proposed_move_title || 'n/a',
      lastProposedMoveRationale: lastExecutionMetadata?.proposed_move_rationale || 'n/a',
      lastProposalPacketWarnings: Array.isArray(lastExecutionMetadata?.proposal_packet_warnings)
        ? lastExecutionMetadata.proposal_packet_warnings.join(', ')
        : 'n/a',
      lastProposalOperatorActions: Array.isArray(lastExecutionMetadata?.proposal_operator_actions)
        ? lastExecutionMetadata.proposal_operator_actions.join(', ')
        : 'n/a',
      lastExecutionEligible: String(lastExecutionMetadata?.execution_eligible ?? 'false'),
      missionPacketDecision: missionPacketDecisionLabel,
      missionPacketDecisionAt: missionPacketDecision?.decidedAt || 'n/a',
      missionPacketProposalQueueLength: String(missionPacketWorkflow?.proposalQueue?.length || 0),
      missionPacketRoadmapQueueLength: String(missionPacketWorkflow?.roadmapQueue?.length || 0),
      latestMissionId: intentToBuildTruth?.latestMissionId || 'n/a',
      missionStatus: intentToBuildTruth?.missionStatus || 'draft',
      approvalRequired: intentToBuildTruth?.approvalRequired || 'no',
      generatedPromptAvailable: intentToBuildTruth?.generatedPromptAvailable || 'no',
      verificationStatus: intentToBuildTruth?.verificationStatus || 'pending',
      lastIntentType: lastExecutionMetadata?.intent_type || safeWorkingMemory.lastIntentType || 'unknown',
      lastIntentConfidence: String(lastExecutionMetadata?.intent_confidence ?? 0),
      lastIntentReason: lastExecutionMetadata?.intent_reason || 'n/a',
      lastMissionPacketState: lastExecutionMetadata?.mission_packet_state || safeWorkingMemory.lastExecutionLifecycleState || 'inactive',
      lastMissionTitle: lastExecutionMetadata?.mission_packet_title || 'n/a',
      lastMissionClass: lastExecutionMetadata?.mission_packet_class || 'analysis',
      lastMissionExecutionMode: lastExecutionMetadata?.mission_execution_mode || safeWorkingMemory.lastMissionApprovalState || 'analysis-only',
      lastMissionAssignedRoles: Array.isArray(lastExecutionMetadata?.mission_assigned_roles) ? lastExecutionMetadata.mission_assigned_roles.join(', ') : 'n/a',
      lastMissionPlannedTools: Array.isArray(lastExecutionMetadata?.mission_planned_tools) ? lastExecutionMetadata.mission_planned_tools.join(', ') : 'n/a',
      lastMissionBlockers: Array.isArray(lastExecutionMetadata?.mission_blockers) ? lastExecutionMetadata.mission_blockers.join(', ') : 'n/a',
      lastMissionWarnings: Array.isArray(lastExecutionMetadata?.mission_warnings) ? lastExecutionMetadata.mission_warnings.join(', ') : 'n/a',
      lastRoadmapPromotionCandidate: String(lastExecutionMetadata?.roadmap_promotion_candidate ?? 'n/a'),
      lastCodexHandoffEligibleMission: String(lastExecutionMetadata?.codex_handoff_eligible ?? 'n/a'),
      lastCodexPromptSummary: lastExecutionMetadata?.codex_prompt_summary || 'n/a',
      lastCodexConstraints: Array.isArray(lastExecutionMetadata?.codex_constraints)
        ? lastExecutionMetadata.codex_constraints.join(', ')
        : 'n/a',
      lastCodexSuccessCriteria: Array.isArray(lastExecutionMetadata?.codex_success_criteria)
        ? lastExecutionMetadata.codex_success_criteria.join(', ')
        : 'n/a',
      lastTileActionType: lastExecutionMetadata?.tile_action_type || 'n/a',
      lastTileSource: lastExecutionMetadata?.tile_source || 'n/a',
      lastCommandSubmissionConsole: lastExecutionMetadata?.submission_console || 'stephanos-mission-console',
      lastCommandSubmissionRoute: lastExecutionMetadata?.submission_route || 'assistant-router',
      lastMemoryCandidateSubmitted: String(lastExecutionMetadata?.memory_candidate_submitted ?? 'n/a'),
      lastTileMemoryPromoted: String(lastExecutionMetadata?.memory_promoted ?? 'n/a'),
      lastTileMemoryReason: lastExecutionMetadata?.memory_reason || 'n/a',
      lastRetrievalContributionSubmitted: String(lastExecutionMetadata?.retrieval_contribution_submitted ?? 'n/a'),
      lastRetrievalIngested: String(lastExecutionMetadata?.retrieval_ingested ?? 'n/a'),
      lastRetrievalSourceRef: lastExecutionMetadata?.retrieval_source_ref || 'n/a',
      memoryCapabilityState: continuitySnapshot.memoryCapabilityState || 'unavailable',
      memoryCapabilityReady: continuitySnapshot.memoryCapabilityReady === true ? 'yes' : 'no',
      memoryCapabilityCanonical: continuitySnapshot.memoryCapabilityCanonical === true ? 'yes' : 'no',
      memoryCapabilityReason: continuitySnapshot.memoryCapabilityReason || 'Memory capability state unavailable.',
      executionTruth,
      executionStatus: isBusy ? 'busy' : status,
      route: lastRoute,
      commands: safeCommandHistory.length,
      latestTool: latest?.tool_used ?? 'none',
      uiMarker: uiDiagnostics.componentMarker,
      uiVersion: STEPHANOS_UI_VERSION,
      uiGitCommit: STEPHANOS_UI_GIT_COMMIT,
      uiBuildTimestamp: STEPHANOS_UI_BUILD_TIMESTAMP,
      uiRuntimeId: STEPHANOS_UI_RUNTIME_ID,
      uiRuntimeMarker: STEPHANOS_UI_RUNTIME_MARKER,
      uiBuildTarget: STEPHANOS_UI_BUILD_TARGET,
      uiBuildTargetIdentifier: STEPHANOS_UI_BUILD_TARGET_IDENTIFIER,
      uiSource: STEPHANOS_UI_SOURCE,
      uiSourceFingerprint: STEPHANOS_UI_SOURCE_FINGERPRINT,
      debugConsole: 'F1',
    },
    routeTruthView,
    runtimeSessionTruth,
    runtimeRouteTruth,
    runtimeReachabilityTruth,
    runtimeProviderTruth,
    runtimeDiagnosticsTruth,
    runtimeContext,
    safeApiStatus,
    statusSummary: snapshotStatusSummary,
    orchestrationTruth: {
      canonicalMemoryContext: orchestrationMemoryContext,
      canonicalCurrentIntent: orchestrationCurrentIntent,
      canonicalMissionPacket: orchestrationMissionPacket,
      canonicalSourceDistAlignment: sourceDistAlignment,
      selectors: orchestrationSelectors,
      latestResponseEnvelope: debugData?.latestOperatorCommandEnvelope || null,
    },
    finalAgentView,
    missionBridgeTruth,
    uiReality: uiRealityInput,
    uiRealitySampledAt: uiRealitySampling.sampledAt || 'n/a',
    uiRealitySampleSource: uiRealitySampling.source || 'cached',
    uiRealitySnapshotAgeMs: uiRealitySampling.ageMs ?? 'n/a',
    uiRealityFreshAtCopy: uiRealitySampling.freshAtCopy === true ? 'yes' : 'no',
    uiRealityStartupStatus: runtimeStatus?.appLaunchState || 'unknown',
    origin: browserWindow?.location?.origin,
    href: browserWindow?.location?.href,
  });
  const supportSnapshot = buildSnapshotText(uiRealityHarness, { source: 'cached', freshAtCopy: false });

  const handleCopySupportSnapshot = async () => {
    try {
      const liveReality = buildLiveUiRealitySnapshot({ cachedReality: uiRealityHarness });
      const now = Date.now();
      const sampledAtMs = Number.isFinite(Date.parse(liveReality.reality?.sampledAt || '')) ? Date.parse(liveReality.reality.sampledAt) : null;
      const payload = buildSnapshotText(liveReality.reality, {
        sampledAt: liveReality.reality?.sampledAt || 'n/a',
        source: liveReality.source,
        ageMs: sampledAtMs ? Math.max(0, now - sampledAtMs) : 'n/a',
        freshAtCopy: liveReality.source === 'live-dom',
      });
      const result = await writeTextToClipboard(payload, { navigatorObject: browserNavigator });
      if (!result.ok) {
        recordCopyFeedbackEvent({ source: 'StatusPanel.supportSnapshot', success: false, visualState: 'failure', greenConfirmed: false, payloadKind: 'supportSnapshot', reason: result.reason || 'unknown', method: result.method || 'unknown' });
        setSupportSnapshotCopyState(COPY_STATE.FAILURE);
        notifyCopyResult('Copy failed', 'degraded');
        return;
      }
      recordCopyFeedbackEvent({ source: 'StatusPanel.supportSnapshot', success: true, visualState: 'success', greenConfirmed: true, payloadKind: 'supportSnapshot', reason: result.reason || 'none', method: result.method || 'unknown' });
      setSupportSnapshotCopyState(COPY_STATE.SUCCESS);
      notifyCopyResult('Support snapshot copied', 'ready');
    } catch (_error) {
      recordCopyFeedbackEvent({ source: 'StatusPanel.supportSnapshot', success: false, visualState: 'failure', greenConfirmed: false, payloadKind: 'supportSnapshot', reason: 'exception', method: 'unknown' });
      setSupportSnapshotCopyState(COPY_STATE.FAILURE);
      notifyCopyResult('Copy failed', 'degraded');
    }
  };
  const handleCopyCodexHandoff = async () => {
    const payload = String(lastExecutionMetadata?.codex_handoff_payload || '').trim();
    if (!payload) {
      setCodexHandoffCopyState(COPY_STATE.FAILURE);
      notifyCopyResult('Codex handoff unavailable', 'degraded');
      return;
    }

    try {
      const result = await writeTextToClipboard(payload, { navigatorObject: browserNavigator });
      if (!result.ok) {
        recordCopyFeedbackEvent({ source: 'StatusPanel.codexHandoff', success: false, visualState: 'failure', greenConfirmed: false, payloadKind: 'codexHandoff', reason: result.reason || 'unknown', method: result.method || 'unknown' });
        setCodexHandoffCopyState(COPY_STATE.FAILURE);
        notifyCopyResult('Codex handoff copy failed', 'degraded');
        return;
      }
      recordCopyFeedbackEvent({ source: 'StatusPanel.codexHandoff', success: true, visualState: 'success', greenConfirmed: true, payloadKind: 'codexHandoff', reason: result.reason || 'none', method: result.method || 'unknown' });
      setCodexHandoffCopyState(COPY_STATE.SUCCESS);
      notifyCopyResult('Codex handoff copied', 'ready');
    } catch (_error) {
      recordCopyFeedbackEvent({ source: 'StatusPanel.codexHandoff', success: false, visualState: 'failure', greenConfirmed: false, payloadKind: 'codexHandoff', reason: 'exception', method: 'unknown' });
      setCodexHandoffCopyState(COPY_STATE.FAILURE);
      notifyCopyResult('Codex handoff copy failed', 'degraded');
    }
  };

  return (
    <CollapsiblePanel
      as="aside"
      panelId="statusPanel"
      title="Status"
      description="Live routing, backend, and runtime diagnostics."
      className="status-panel"
      isOpen={safeUiLayout.statusPanel !== false}
      onToggle={() => togglePanel('statusPanel')}
      actions={(
        <>
          <button
            type="button"
            className={`status-panel-copy-button ${supportSnapshotCopyState}`}
            data-testid="copy-button-support-snapshot"
            onClick={handleCopySupportSnapshot}
            aria-label="Copy Support Snapshot"
            title={supportSnapshotCopyState === COPY_STATE.SUCCESS ? 'Copied' : supportSnapshotCopyState === COPY_STATE.FAILURE ? 'Copy failed' : 'Copy'}
          >
            {supportSnapshotCopyState === COPY_STATE.SUCCESS ? 'Copied Support Snapshot' : supportSnapshotCopyState === COPY_STATE.FAILURE ? 'Copy Support Snapshot failed' : 'Copy Support Snapshot'}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {supportSnapshotCopyState === COPY_STATE.SUCCESS ? 'Support snapshot copied to clipboard.' : supportSnapshotCopyState === COPY_STATE.FAILURE ? 'Copy failed. Clipboard unavailable.' : ''}
          </span>
          <button
            type="button"
            className={`status-panel-copy-button ${codexHandoffCopyState}`}
            data-testid="copy-button-codex-handoff"
            onClick={handleCopyCodexHandoff}
            aria-label="Copy Codex Handoff Packet"
            title={codexHandoffCopyState === COPY_STATE.SUCCESS ? 'Copied' : codexHandoffCopyState === COPY_STATE.FAILURE ? 'Copy failed' : 'Copy'}
          >
            {codexHandoffCopyState === COPY_STATE.SUCCESS ? 'Copied Codex Handoff Packet' : codexHandoffCopyState === COPY_STATE.FAILURE ? 'Copy Codex Handoff Packet failed' : 'Copy Codex Handoff Packet'}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {codexHandoffCopyState === COPY_STATE.SUCCESS ? 'Codex handoff copied to clipboard.' : codexHandoffCopyState === COPY_STATE.FAILURE ? 'Copy failed. Clipboard unavailable.' : ''}
          </span>
        </>
      )}
    >
      <UIRealityStatusPanel reality={uiRealityHarness} startupStatus={runtimeStatus.appLaunchState === 'error' ? 'error' : 'ok'} />
      {copyNotice ? (
        <div className="status-panel-copy-actions">
          <span className={`status-panel-copy-notice ${copyNotice.tone}`} role="status" aria-live="polite">
            {copyNotice.message}
          </span>
        </div>
      ) : null}
      <ul>
        <li>Launch State: {runtimeStatus.appLaunchState}</li>
        <li>Effective Launch State: {routeTruthView.effectiveLaunchState || runtimeStatus.appLaunchState}</li>
        <li>Requested Route Mode: {runtimeStatus.requestedRouteMode}</li>
        <li>Effective Route Mode: {runtimeStatus.effectiveRouteMode}</li>
        <li>Requested Provider: {routeTruthView.requestedProvider}</li>
        <li>Route Selected Provider: {routeTruthView.selectedProvider}</li>
        <li>Active Provider: {routeTruthView.executedProvider}</li>
        <li>Fast Response Lane: {routeTruthView.fastResponseLaneActive ? '⚡ active' : 'inactive'}</li>
        <li>Fast Response Eligible: {routeTruthView.fastResponseLaneEligible ? 'yes' : 'no'}</li>
        <li>Fast Response Reason: {routeTruthView.fastResponseLaneReason || 'n/a'}</li>
        <li>Fast Response Model: {routeTruthView.fastResponseModel || 'n/a'}</li>
        <li>Fast Response Streaming: {String(lastExecutionMetadata?.fast_response_streaming ?? 'n/a')}</li>
        <li>Streaming Requested: {String(lastExecutionMetadata?.streaming_requested ?? 'n/a')}</li>
        <li>Streaming Mode Preference: {lastExecutionMetadata?.streaming_mode_preference || 'n/a'}</li>
        <li>Streaming Preference Rehydrated: {lastExecutionMetadata?.streaming_mode_preference_rehydrated === true ? 'yes' : 'no'}</li>
        <li>Streaming Persistence Source: {lastExecutionMetadata?.streaming_persistence_source || 'n/a'}</li>
        <li>Streaming Persistence Updated At: {lastExecutionMetadata?.streaming_persistence_updated_at || 'n/a'}</li>
        <li>Streaming Request Source: {lastExecutionMetadata?.streaming_request_source || 'n/a'}</li>
        <li>Streaming Policy Decision: {lastExecutionMetadata?.streaming_policy_decision || 'n/a'}</li>
        <li>Streaming Policy Reason: {lastExecutionMetadata?.streaming_policy_reason || 'n/a'}</li>
        <li>Streaming Supported: {String(lastExecutionMetadata?.streaming_supported ?? 'n/a')}</li>
        <li>Streaming Used: {String(lastExecutionMetadata?.streaming_used ?? 'n/a')}</li>
        <li>Streaming Entered Backend: {String(lastExecutionMetadata?.streaming_entered_backend ?? 'n/a')}</li>
        <li>Streaming Client Opened: {String(lastExecutionMetadata?.streaming_client_opened ?? 'n/a')}</li>
        <li>Streaming First Event Received: {String(lastExecutionMetadata?.streaming_first_event_received ?? 'n/a')}</li>
        <li>Streaming Inactivity Timeout Ms: {String(lastExecutionMetadata?.streaming_inactivity_timeout_ms ?? 'n/a')}</li>
        <li>Streaming Last Event At: {String(lastExecutionMetadata?.streaming_last_event_at ?? 'n/a')}</li>
        <li>Streaming Failure Phase: {lastExecutionMetadata?.streaming_failure_phase || 'n/a'}</li>
        <li>Streaming Provider: {lastExecutionMetadata?.streaming_provider || 'n/a'}</li>
        <li>Streaming Model: {lastExecutionMetadata?.streaming_model || 'n/a'}</li>
        <li>Streaming Finalized: {String(lastExecutionMetadata?.streaming_finalized ?? 'n/a')}</li>
        <li>Streaming Fallback Reason: {lastExecutionMetadata?.streaming_fallback_reason || 'n/a'}</li>
        <li>Escalation Model: {routeTruthView.escalationModel || 'n/a'}</li>
        <li>Escalation Reason: {routeTruthView.escalationReason || 'n/a'}</li>
        <li>Active Route Kind: {runtimeStatus.activeRouteKind}</li>
        <li>Fallback Active: {routeTruthView.fallbackActive ? 'yes' : 'no'}</li>
        <li>Backend: {safeApiStatus.label || 'Checking backend...'}</li>
        <li>Runtime Mode: {runtimeStatus.runtimeModeLabel}</li>
        <li>Session Kind: {canonicalTruth.sessionKind || runtimeSessionTruth.sessionKind || runtimeTruth.sessionKind || finalRouteTruth.sessionKind || runtimeContext.sessionKind || 'unknown'}</li>
        <li>Surface Device Class: {surfaceIdentity.deviceClass || 'unknown'}</li>
        <li>Surface OS / Browser: {surfaceIdentity.osFamily || 'unknown'} / {surfaceIdentity.browserFamily || 'unknown'}</li>
        <li>Surface Embodiment Profile: {effectiveSurfaceExperience.selectedProfileId || 'generic-surface'}</li>
        <li>Surface Active Protocols: {Array.isArray(effectiveSurfaceExperience.activeProtocolIds) ? effectiveSurfaceExperience.activeProtocolIds.join(', ') : 'n/a'}</li>
        <li>Surface Protocol Reasons: {Array.isArray(effectiveSurfaceExperience.protocolSelectionReasons) ? effectiveSurfaceExperience.protocolSelectionReasons.join(' | ') : 'n/a'}</li>
        <li>Surface Selection Reasons: {Array.isArray(effectiveSurfaceExperience.selectionReasons) ? effectiveSurfaceExperience.selectionReasons.join(' | ') : 'n/a'}</li>
        <li>Surface Override Mode: {surfaceAwareness.operatorSurfaceOverrides?.mode || 'auto'}</li>
        <li>Surface Input / Panel Strategy: {effectiveSurfaceExperience.resolvedInputMode || 'hybrid'} / {(effectiveSurfaceExperience.resolvedPanelMode || effectiveSurfaceExperience.resolvedPanelStrategy || 'stacked-docked')}</li>
        <li>Surface Experience Policy: density={effectiveSurfaceExperience.resolvedUiDensity || 'comfortable'} · animation={effectiveSurfaceExperience.resolvedAnimationBudget || 'medium'} · debug={effectiveSurfaceExperience.resolvedDebugVisibility || 'balanced'} · telemetry={effectiveSurfaceExperience.resolvedTelemetryDensity || 'medium'}</li>
        <li>Surface Routing Bias Hint: {effectiveSurfaceExperience.resolvedRoutingBiasHint || 'auto'} (hint-only)</li>
        <li>Surface Override Applied: {effectiveSurfaceExperience.overrideApplied ? 'yes' : 'no'} · confidence={effectiveSurfaceExperience.confidence || 'low'}</li>
        <li>Surface Capability Hints: touchPrimary={String(surfaceCapabilities.touchPrimary ?? 'unknown')} · hoverReliable={String(surfaceCapabilities.hoverReliable ?? 'unknown')} · finePointer={String(surfaceCapabilities.finePointer ?? 'unknown')} · webxr={String(surfaceCapabilities.webxrAvailable ?? 'unknown')}</li>
        <li>Surface Friction Recent Events: {Array.isArray(surfaceFrictionEvents) ? surfaceFrictionEvents.length : 0}</li>
        <li>Surface Friction Latest: {latestSurfaceFriction ? `${latestSurfaceFriction.frictionType} (${latestSurfaceFriction.subsystem}) confidence=${latestSurfaceFriction.confidence}` : 'n/a'}</li>
        <li>Surface Friction Patterns: {Array.isArray(surfaceFrictionPatterns) ? surfaceFrictionPatterns.length : 0}</li>
        <li>Surface Friction Pattern Latest: {latestPattern ? `${latestPattern.frictionType} strength=${latestPattern.patternStrength} recurrence=${latestPattern.recurrenceCount}` : 'n/a'}</li>
        <li>Surface Protocol Recommendations: {Array.isArray(surfaceProtocolRecommendations) ? surfaceProtocolRecommendations.length : 0}</li>
        <li>Surface Protocol Active Recommendations: {activeRecommendations.length}</li>
        <li>Surface Accepted Rules: {Array.isArray(acceptedSurfaceRules) ? acceptedSurfaceRules.length : 0}</li>
        <li>Non-Local Session: {(runtimeSessionTruth.nonLocalSession === true) ? 'yes' : 'no'}</li>
        <li>Route Kind: {routeTruthView.routeKind}</li>
        <li>Preferred Route: {routeTruthView.preferredRoute}</li>
        <li>Winning Route Reason: {routeTruthView.winnerReason}</li>
        <li>Adjudicated Winning Reason: {runtimeRouteTruth.winningReason || routeTruthView.winnerReason}</li>
        <li>Preferred Target: {routeTruthView.preferredTarget}</li>
        <li>Actual Target Used: {routeTruthView.actualTarget}</li>
        <li>Final Route Source: {routeTruthView.source}</li>
        <li>Winning Transport Kind: {finalRouteTruth.winningTransportKind || routeWinner.transportKind || 'none'}</li>
        <li>Route Selection Source: {finalRouteTruth.routeSelectionSource || runtimeContext.routeSelectionSource || 'route-preference-order'}</li>
        <li>Route Auto Switch Active: {(finalRouteTruth.routeAutoSwitchActive || runtimeContext.routeAutoSwitchActive) ? 'yes' : 'no'}</li>
        <li>Route Auto Switch Reason: {finalRouteTruth.routeAutoSwitchReason || runtimeContext.routeAutoSwitchReason || 'n/a'}</li>
        <li>Persistence Attempted: {persistenceTruth?.lastWrite?.attempted === true ? 'yes' : 'no'}</li>
        <li>Persistence Succeeded: {persistenceTruth?.lastWrite?.succeeded === true ? 'yes' : 'no'}</li>
        <li>Last Persistence Time: {persistenceTruth?.lastWrite?.timestamp || 'not yet'}</li>
        <li>Last Persistence Error: {persistenceTruth?.lastError || persistenceTruth?.lastWrite?.error?.message || 'null'}</li>
        <li>Persistence Reconciled Across Surfaces: {persistenceTruth?.reconciledAcrossSurfaces === true ? 'yes' : 'no'}</li>
        <li>Final Route Reachable: {routeTruthView.selectedRouteReachableState}</li>
        <li>Selected Route UI Reachable: {routeTruthView.uiReachableState}</li>
        <li>Selected Route Usable: {routeTruthView.routeUsableState}</li>
        <li>Truth Inconsistent: {routeTruthView.truthInconsistent ? 'yes' : 'no'}</li>
        <li>Route Reconciled: {routeTruthView.routeReconciled ? 'yes' : 'no'} ({routeTruthView.routeReconciliationReason || 'n/a'})</li>
        <li>Adjudicated UI Reachable: {runtimeReachabilityTruth.uiReachableState || 'unknown'}</li>
        <li>Home Node Usable: {routeTruthView.homeNodeUsableState}</li>
        <li>Backend-Mediated Providers Eligible: {providerEligibility.backendMediatedProviders ? 'yes' : 'pending'}</li>
        <li>Local Providers Eligible: {providerEligibility.localProviders ? 'yes' : 'pending'}</li>
        <li>Cloud Providers Eligible: {providerEligibility.cloudProviders ? 'yes' : 'pending'}</li>
        <li>Mock Fallback Only: {providerEligibility.mockFallbackOnly ? 'yes' : 'pending'}</li>
        <li>Runtime Truth Contract: core truth persisted separately; runtime truth adjudicated per-session</li>
        <li>[CONTINUITY LOOP] Canonical Loop State: {continuitySnapshot.continuityLoopState}</li>
        <li>[SHARED MEMORY] Source: {continuitySnapshot.sharedMemorySource}</li>
        <li>[SHARED MEMORY] Hydration: {continuitySnapshot.sharedMemoryHydrationState}</li>
        <li>[SHARED MEMORY] Fallback Reason: {continuitySnapshot.sharedMemoryFallbackReason}</li>
        <li>[MEMORY CAPABILITY] State: {continuitySnapshot.memoryCapabilityState}</li>
        <li>[MEMORY CAPABILITY] Ready: {continuitySnapshot.memoryCapabilityReady ? 'yes' : 'no'}</li>
        <li>[MEMORY CAPABILITY] Canonical Backend: {continuitySnapshot.memoryCapabilityCanonical ? 'yes' : 'no'}</li>
        <li>[MEMORY CAPABILITY] Reason: {continuitySnapshot.memoryCapabilityReason}</li>
        <li>[TILE LINK] State: {continuitySnapshot.tileLinkState}</li>
        <li>[AI CONTINUITY] State: {continuitySnapshot.aiContinuityState}</li>
        <li>[AI CONTINUITY] Mode: {continuitySnapshot.aiContinuityMode}</li>
        <li>[AI CONTINUITY] Request Mode: {continuityMode}</li>
        <li>[MEMORY ADJUDICATION] Eligible: {String(lastExecutionMetadata?.memory_eligible ?? 'n/a')}</li>
        <li>[MEMORY ADJUDICATION] Promoted: {String(lastExecutionMetadata?.memory_promoted ?? 'n/a')}</li>
        <li>[MEMORY ADJUDICATION] Reason: {lastExecutionMetadata?.memory_reason || 'n/a'}</li>
        <li>[MEMORY ADJUDICATION] Source: {lastExecutionMetadata?.memory_source_type || 'n/a'} · {lastExecutionMetadata?.memory_source_ref || 'n/a'}</li>
        <li>[MEMORY ELEVATION] Active: {String(lastExecutionMetadata?.memory_elevation_active ?? 'n/a')}</li>
        <li>[MEMORY ELEVATION] Mode: {lastExecutionMetadata?.memory_elevation_mode || 'bounded'}</li>
        <li>[MEMORY ELEVATION] Candidates Considered: {String(lastExecutionMetadata?.memory_candidates_considered ?? 0)}</li>
        <li>[MEMORY ELEVATION] Elevated Count: {String(lastExecutionMetadata?.elevated_memory_count ?? 0)}</li>
        <li>[MEMORY ELEVATION] Graph Linked Count: {String(lastExecutionMetadata?.graph_linked_memory_count ?? 0)}</li>
        <li>[MEMORY ELEVATION] Deferred Graph Links: {String(lastExecutionMetadata?.deferred_graph_link_count ?? 0)}</li>
        <li>[MEMORY ELEVATION] Build Relevant Count: {String(lastExecutionMetadata?.build_relevant_memory_count ?? 0)}</li>
        <li>[MEMORY ELEVATION] Mission Critical Count: {String(lastExecutionMetadata?.mission_critical_memory_count ?? 0)}</li>
        <li>[MEMORY ELEVATION] Continuity Confidence: {lastExecutionMetadata?.continuity_confidence || 'low'}</li>
        <li>[MEMORY ELEVATION] Continuity Reason: {lastExecutionMetadata?.continuity_reason || 'n/a'}</li>
        <li>[MEMORY ELEVATION] Graph Link Truth Preserved: {String(lastExecutionMetadata?.graph_link_truth_preserved ?? 'n/a')}</li>
        <li>[MEMORY ELEVATION] Graph Link Reason: {lastExecutionMetadata?.graph_link_reason || 'n/a'}</li>
        <li>[MEMORY ELEVATION] Recurrence Signals: {Array.isArray(lastExecutionMetadata?.recurrence_signals) ? lastExecutionMetadata.recurrence_signals.join(', ') : 'n/a'}</li>
        <li>[MEMORY ELEVATION] Warnings: {Array.isArray(lastExecutionMetadata?.memory_elevation_warnings) ? lastExecutionMetadata.memory_elevation_warnings.join(', ') : 'n/a'}</li>
        <li>[MEMORY ELEVATION] Top Influencers: {Array.isArray(lastExecutionMetadata?.top_memory_influencers) ? lastExecutionMetadata.top_memory_influencers.map((memory) => `${memory.memoryClass || 'memory'} · ${memory.summary || 'n/a'} · ${memory.sourceType || 'unknown'} · ${Array.isArray(memory.graphLinks) && memory.graphLinks.some((link) => link.state === 'linked') ? 'graph-linked' : 'graph-deferred'}`).join(' | ') : 'n/a'}</li>
        <li>[MEMORY ELEVATION] Recommendation: {lastExecutionMetadata?.memory_informed_recommendation || 'n/a'}</li>

        <li>[SYSTEM AWARENESS] Context Assembly Used: {String(lastExecutionMetadata?.context_assembly_used ?? 'n/a')}</li>
        <li>[SYSTEM AWARENESS] Assembly Mode: {lastExecutionMetadata?.context_assembly_mode || 'n/a'}</li>
        <li>[SYSTEM AWARENESS] Sources Used: {Array.isArray(lastExecutionMetadata?.context_sources_used) ? lastExecutionMetadata.context_sources_used.join(', ') : 'n/a'}</li>
        <li>[SYSTEM AWARENESS] Self-Build Prompt Detected: {String(lastExecutionMetadata?.self_build_prompt_detected ?? 'n/a')}</li>
        <li>[SYSTEM AWARENESS] System Awareness Level: {lastExecutionMetadata?.system_awareness_level || 'baseline'}</li>
        <li>[SYSTEM AWARENESS] Context Integrity Preserved: {String(lastExecutionMetadata?.context_integrity_preserved ?? 'n/a')}</li>
        <li>[MISSION SYNTHESIS] Active: {String(lastExecutionMetadata?.planning_intent_detected ?? 'n/a')}</li>
        <li>[MISSION SYNTHESIS] Mode: {lastExecutionMetadata?.planning_mode || 'inactive'}</li>
        <li>[MISSION SYNTHESIS] Confidence: {lastExecutionMetadata?.planning_confidence || 'low'}</li>
        <li>[MISSION SYNTHESIS] Recommended Move: {lastExecutionMetadata?.recommended_next_move?.title || 'n/a'}</li>
        <li>[MISSION SYNTHESIS] Recommendation Reason: {lastExecutionMetadata?.recommendation_reason || 'n/a'}</li>
        <li>[MISSION SYNTHESIS] Evidence Sources: {Array.isArray(lastExecutionMetadata?.planning_evidence_sources) ? lastExecutionMetadata.planning_evidence_sources.join(', ') : 'n/a'}</li>
        <li>[MISSION SYNTHESIS] Proposal Eligible: {String(lastExecutionMetadata?.proposal_eligible ?? 'n/a')}</li>
        <li>[MISSION SYNTHESIS] Codex Handoff Eligible: {String(lastExecutionMetadata?.codex_handoff_eligible ?? 'n/a')}</li>
        <li>[MISSION PACKET] Active: {String(lastExecutionMetadata?.proposal_packet_active ?? 'n/a')}</li>
        <li>[MISSION PACKET] Mode: {lastExecutionMetadata?.proposal_packet_mode || 'inactive'}</li>
        <li>[MISSION PACKET] Confidence: {lastExecutionMetadata?.proposal_packet_confidence || 'low'}</li>
        <li>[MISSION PACKET] Truth Preserved: {String(lastExecutionMetadata?.proposal_packet_truth_preserved ?? 'n/a')}</li>
        <li>[MISSION PACKET] Recommended Move: {lastExecutionMetadata?.proposed_move_title || 'n/a'} ({lastExecutionMetadata?.proposed_move_id || 'n/a'})</li>
        <li>[MISSION PACKET] Rationale: {lastExecutionMetadata?.proposed_move_rationale || 'n/a'}</li>
        <li>[MISSION PACKET] Codex Handoff Available: {String(lastExecutionMetadata?.codex_handoff_available ?? 'n/a')}</li>
        <li>[MISSION PACKET] Approval Required: {String(lastExecutionMetadata?.operator_approval_required ?? 'true')}</li>
        <li>[MISSION PACKET] Execution Eligible: {String(lastExecutionMetadata?.execution_eligible ?? 'false')}</li>
        <li>[MISSION PACKET] Operator Decision: {missionPacketDecisionLabel}</li>
        <li>[MISSION PACKET] Proposal Queue Depth: {missionPacketWorkflow?.proposalQueue?.length || 0}</li>
        <li>[MISSION PACKET] Roadmap Queue Depth: {missionPacketWorkflow?.roadmapQueue?.length || 0}</li>
        <li>[MISSION PACKET] Warnings: {Array.isArray(lastExecutionMetadata?.proposal_packet_warnings) ? lastExecutionMetadata.proposal_packet_warnings.join(', ') : 'n/a'}</li>
        <li>[INTENT ENGINE] Type: {lastExecutionMetadata?.intent_type || safeWorkingMemory.lastIntentType || 'unknown'}</li>
        <li>[INTENT ENGINE] Confidence: {String(lastExecutionMetadata?.intent_confidence ?? '0')}</li>
        <li>[INTENT ENGINE] Reason: {lastExecutionMetadata?.intent_reason || 'n/a'}</li>
        <li>[MISSION EXECUTION] State: {lastExecutionMetadata?.mission_packet_state || safeWorkingMemory.lastExecutionLifecycleState || 'inactive'}</li>
        <li>[MISSION EXECUTION] Title: {lastExecutionMetadata?.mission_packet_title || 'n/a'}</li>
        <li>[MISSION EXECUTION] Class: {lastExecutionMetadata?.mission_packet_class || 'analysis'}</li>
        <li>[MISSION EXECUTION] Mode: {lastExecutionMetadata?.mission_execution_mode || safeWorkingMemory.lastMissionApprovalState || 'analysis-only'}</li>
        <li>[MISSION EXECUTION] Assigned Roles: {Array.isArray(lastExecutionMetadata?.mission_assigned_roles) ? lastExecutionMetadata.mission_assigned_roles.join(', ') : 'n/a'}</li>
        <li>[MISSION EXECUTION] Planned Tools: {Array.isArray(lastExecutionMetadata?.mission_planned_tools) ? lastExecutionMetadata.mission_planned_tools.join(', ') : 'n/a'}</li>
        <li>[MISSION EXECUTION] Roadmap Candidate: {String(lastExecutionMetadata?.roadmap_promotion_candidate ?? 'n/a')}</li>
        <li>[MISSION EXECUTION] Codex Handoff Eligible: {String(lastExecutionMetadata?.codex_handoff_eligible ?? 'n/a')}</li>
        <li>[MISSION EXECUTION] Blockers: {Array.isArray(lastExecutionMetadata?.mission_blockers) ? lastExecutionMetadata.mission_blockers.join(', ') : 'n/a'}</li>
        <li>[MISSION EXECUTION] Warnings: {Array.isArray(lastExecutionMetadata?.mission_warnings) ? lastExecutionMetadata.mission_warnings.join(', ') : 'n/a'}</li>
        <li>[MISSION EXECUTION] Graph Link Suggested/Eligible: {String(lastExecutionMetadata?.graph_link_suggested ?? 'n/a')} / {String(lastExecutionMetadata?.graph_link_eligible ?? 'n/a')}</li>
        <li>[TILE ACTION] Type: {lastExecutionMetadata?.tile_action_type || 'n/a'}</li>
        <li>[TILE ACTION] Source: {lastExecutionMetadata?.tile_source || 'n/a'}</li>
        <li>[TILE ACTION] Memory Candidate Submitted: {String(lastExecutionMetadata?.memory_candidate_submitted ?? 'n/a')}</li>
        <li>[TILE ACTION] Memory Promoted: {String(lastExecutionMetadata?.memory_promoted ?? 'n/a')}</li>
        <li>[TILE ACTION] Memory Reason: {lastExecutionMetadata?.memory_reason || 'n/a'}</li>
        <li>[TILE ACTION] Retrieval Contribution Submitted: {String(lastExecutionMetadata?.retrieval_contribution_submitted ?? 'n/a')}</li>
        <li>[TILE ACTION] Retrieval Ingested: {String(lastExecutionMetadata?.retrieval_ingested ?? 'n/a')}</li>
        <li>[TILE ACTION] Retrieval Source Ref: {lastExecutionMetadata?.retrieval_source_ref || 'n/a'}</li>
        <li>[EXECUTION LOOP] Last Event: {continuitySnapshot.lastContinuityEventType} @ {continuitySnapshot.lastContinuityEventAt || 'n/a'}</li>
        <li>Guardrails Errors: {guardrails.summary?.errors ?? 0}</li>
        <li>Guardrails Warnings: {guardrails.summary?.warnings ?? 0}</li>
        <li>Guardrails Detail: {primaryGuardrailMessage}</li>
        <li>Adjudicator Blocking Issues: {runtimeDiagnosticsTruth.blockingIssues?.length ?? 0}</li>
        <li>Adjudicator Warnings: {runtimeDiagnosticsTruth.invariantWarnings?.length ?? 0}</li>
        <li>Adjudicator Total Issues: {adjudication.issues?.length ?? 0}</li>
        <li>Route Candidate Count: {routeCandidates.length}</li>
        <li>Route Winner Candidate: {routeWinner.candidateKey || 'n/a'}</li>
        <li>Local Node Reachable (diagnostic): {runtimeStatus.localNodeReachable ? 'yes' : 'no'}</li>
        <li>Cloud Route Reachable (diagnostic): {runtimeStatus.cloudRouteReachable ? 'yes' : 'no'}</li>
        <li>Home Node Reachable (diagnostic): {runtimeStatus.homeNodeReachable ? 'yes' : 'no'}</li>
        <li>Home Node Diagnostic Reason: {homeNodeDiagnostics.reason || 'n/a'}</li>
        <li>Home Node Diagnostic Blocked Reason: {homeNodeDiagnostics.blockedReason || 'n/a'}</li>
        <li>Home Node Candidate Attempts: {homeNodeAttemptSummary}</li>
        <li>Home Node Operator Action: {homeNodeAction}</li>
        <li>Home Node Input Mode: {homeNodeDiagnostics.source || 'manual'}</li>
        <li>Home Node Input Draft Value: {uiDiagnostics.homeNodeInputDraftValue || ''}</li>
        <li>Home Node Input Saved Value: {uiDiagnostics.homeNodeInputSavedValue || ''}</li>
        <li>Home Node Input Editing Active: {uiDiagnostics.homeNodeInputEditingActive ? 'yes' : 'no'}</li>
        <li>Home Node Input Overwrite Source: {uiDiagnostics.homeNodeInputOverwriteSource || 'none'}</li>
        <li>Home Node Input Interaction Audit: {interactionAuditSummary}</li>
        <li>Diagnostics Active Timers: {runtimeDiagnostics.activeTimerCount ?? 0}</li>
        <li>Diagnostics Active Listeners: {runtimeDiagnostics.activeListenerCount ?? 0}</li>
        <li>Diagnostics Telemetry History Length: {runtimeDiagnostics.telemetryHistoryLength ?? 0}</li>
        <li>Diagnostics Continuity Event Count: {runtimeDiagnostics.continuityEventCount ?? 0}</li>
        <li>Diagnostics Active Panels: {runtimeDiagnostics.activePanels ?? 0}/{runtimeDiagnostics.totalPanels ?? 0}</li>
        <li>Diagnostics Animation Active Count: {runtimeDiagnostics.animationActiveCount ?? 0}</li>
        <li>Diagnostics Event Rate (/s): {runtimeDiagnostics.eventRatePerSecond ?? 0}</li>
        <li>Node Address Source: {routeTruthView.source}</li>
        <li>Backend Reachable: {routeTruthView.backendReachableState}</li>
        <li>Browser Direct Access: {routeTruthView.browserDirectAccessState || 'unknown'}</li>
        <li>Transport Compatibility Layer: {routeTruthView.transportCompatibilityLayer || 'not-required'}</li>
        <li>Backend URL In Use: {uiDiagnostics.backendUrlInUse || runtimeContext.apiBaseUrl || safeApiStatus.baseUrl || 'n/a'}</li>
        <li>Ollama Base URL In Use: {uiDiagnostics.ollamaBaseUrlInUse || 'n/a'}</li>
        <li>Requested Provider (UI): {uiDiagnostics.requestedProvider || provider}</li>
        <li>Selected Provider (Route): {routeTruthView.selectedProvider}</li>
        <li>Executed Provider (Route): {routeTruthView.executedProvider}</li>
        <li>Executable Provider (Adjudicated): {runtimeProviderTruth.executableProvider || 'n/a'}</li>
        <li>Local Available: {runtimeStatus.localAvailable ? 'yes' : 'no'}</li>
        <li>Cloud Available: {runtimeStatus.cloudAvailable ? 'yes' : 'no'}</li>
        <li>Ready Cloud Providers: {readyCloudProviders}</li>
        <li>Ready Local Providers: {readyLocalProviders}</li>
        <li>Dependency Summary: {runtimeStatus.dependencySummary || 'pending'}</li>
        <li>Backend Default Provider: {safeApiStatus.backendDefaultProvider || 'n/a'}</li>
        <li>Selected Provider Health: {statusSummary.healthBadge}</li>
        <li>Selected Provider State: {statusSummary.healthState}</li>
        <li>Selected Provider Detail: {statusSummary.healthDetail}</li>
        <li>Selected Provider Reason: {statusSummary.healthReason || 'n/a'}</li>
        <li>Selected Provider Supports Fresh Web: {String(statusSummary.providerCapability?.supportsFreshWeb ?? 'unknown')}</li>
        <li>Selected Provider Supports Current Answers: {String(statusSummary.providerCapability?.supportsCurrentAnswers ?? 'unknown')}</li>
        <li>Selected Provider Configured Model: {statusSummary.providerCapability?.configuredModel || statusSummary.model || 'n/a'}</li>
        <li>Selected Provider Configured Model Supports Fresh Web: {String(statusSummary.providerCapability?.configuredModelSupportsFreshWeb ?? 'unknown')}</li>
        <li>Selected Provider Fresh Candidate Available: {String(statusSummary.providerCapability?.candidateFreshRouteAvailable ?? 'unknown')}</li>
        <li>Selected Provider Fresh Candidate Model: {statusSummary.providerCapability?.candidateFreshWebModel || 'n/a'}</li>
        <li>Selected Provider Fresh Web Path: {statusSummary.providerCapability?.freshWebPath || 'n/a'}</li>
        <li>Selected Provider Capability Reason: {statusSummary.providerCapability?.capabilityReason || 'n/a'}</li>
        <li>Zero Cost Policy: {String(statusSummary.providerCapability?.zeroCostPolicy ?? 'unknown')}</li>
        <li>Paid Fresh Routes Enabled: {String(statusSummary.providerCapability?.paidFreshRoutesEnabled ?? 'unknown')}</li>
        <li>Fresh Capability Mode: {statusSummary.providerCapability?.freshCapabilityMode || 'n/a'}</li>
        <li>Provider Selection Source: {providerSelectionSource}</li>
        <li>Stored Route Mode: {routeMode}</li>
        <li>Active Provider Config Source: {getActiveProviderConfigSource()}</li>
        <li>Session Restore Decision: {safeSessionRestoreDiagnostics.message || 'Portable session state restored.'}</li>
        <li>Session Restore Reason: {sessionRestoreReason}</li>
        <li>Dev Mode: {devMode ? 'on' : 'off'}</li>
        <li>Fallback Enabled: {fallbackEnabled ? 'yes' : 'no'}</li>
        <li>Home Node Disabled For Local Session: {disableHomeNodeForLocalSession ? 'yes' : 'no'}</li>
        <li>Provider Endpoint: {providerEndpointDisplay}</li>
        <li>Provider Model: {statusSummary.model}</li>
        <li>Last UI Requested Provider: {lastExecutionMetadata?.ui_requested_provider || 'n/a'}</li>
        <li>Last UI Default Provider: {lastExecutionMetadata?.ui_default_provider || provider || 'n/a'}</li>
        <li>Last Requested Provider For Request: {lastExecutionMetadata?.requested_provider_for_request || lastExecutionMetadata?.requested_provider || 'n/a'}</li>
        <li>Last Execution Requested Provider: {lastExecutionMetadata?.execution_requested_provider || 'n/a'}</li>
        <li>Last Freshness Candidate Provider: {lastExecutionMetadata?.freshness_candidate_provider || 'n/a'}</li>
        <li>Last Backend Default Provider: {lastExecutionMetadata?.backend_default_provider || safeApiStatus.backendDefaultProvider || 'n/a'}</li>
        <li>Last Route Mode: {lastExecutionMetadata?.route_mode || 'n/a'}</li>
        <li>Last Effective Route Mode: {lastExecutionMetadata?.effective_route_mode || 'n/a'}</li>
        <li>Last Requested Provider: {lastExecutionMetadata?.requested_provider || 'n/a'}</li>
        <li>Last Selected Provider: {lastExecutionMetadata?.selected_provider || 'n/a'}</li>
        <li>Last Actual Provider Used: {lastExecutionMetadata?.actual_provider_used || 'n/a'}</li>
        <li>Last Fallback Provider Used: {lastExecutionMetadata?.fallback_provider_used || 'n/a'}</li>
        <li>Last Model Used: {lastExecutionMetadata?.model_used || 'n/a'}</li>
        <li>Last Ollama Default Model: {lastExecutionMetadata?.ollama_model_default || 'n/a'}</li>
        <li>Last Ollama Preferred Model: {lastExecutionMetadata?.ollama_model_preferred || 'n/a'}</li>
        <li>Last Ollama Requested Model: {lastExecutionMetadata?.ollama_model_requested || 'n/a'}</li>
        <li>Last Ollama Selected Model: {lastExecutionMetadata?.ollama_model_selected || 'n/a'}</li>
        <li>Last Ollama Load Mode: {lastExecutionMetadata?.ollama_load_mode || 'n/a'}</li>
        <li>Last Ollama Load Policy Applied: {String(lastExecutionMetadata?.ollama_load_policy_applied ?? 'n/a')}</li>
        <li>Last Ollama Load Policy Reason: {lastExecutionMetadata?.ollama_load_policy_reason || 'n/a'}</li>
        <li>Last Ollama Heavy Model Requested: {String(lastExecutionMetadata?.ollama_heavy_model_requested ?? 'n/a')}</li>
        <li>Last Ollama Heavy Model Allowed: {String(lastExecutionMetadata?.ollama_heavy_model_allowed ?? 'n/a')}</li>
        <li>Last Ollama Model Before Load Policy: {lastExecutionMetadata?.ollama_model_before_load_policy || 'n/a'}</li>
        <li>Last Ollama Model After Load Policy: {lastExecutionMetadata?.ollama_model_after_load_policy || 'n/a'}</li>
        <li>Last Ollama Reasoning Mode: {lastExecutionMetadata?.ollama_reasoning_mode || 'n/a'}</li>
        <li>Last Ollama Escalation Active: {String(lastExecutionMetadata?.ollama_escalation_active ?? 'n/a')}</li>
        <li>Last Ollama Escalation Reason: {lastExecutionMetadata?.ollama_escalation_reason || 'n/a'}</li>
        <li>Last Ollama Fallback Model: {lastExecutionMetadata?.ollama_fallback_model || 'n/a'}</li>
        <li>Last Ollama Fallback Model Used: {String(lastExecutionMetadata?.ollama_fallback_model_used ?? 'n/a')}</li>
        <li>Last Ollama Fallback Reason: {lastExecutionMetadata?.ollama_fallback_reason || 'n/a'}</li>
        <li>Last Ollama Timeout (ms): {String(lastExecutionMetadata?.ollama_timeout_ms ?? 'n/a')}</li>
        <li>Last Ollama Timeout Source: {lastExecutionMetadata?.ollama_timeout_source || 'n/a'}</li>
        <li>Last Ollama Timeout Model: {lastExecutionMetadata?.ollama_timeout_model || 'n/a'}</li>
        <li>Last UI Request Timeout (ms): {String(lastExecutionMetadata?.ui_request_timeout_ms ?? 'n/a')}</li>
        <li>Last Backend Route Timeout (ms): {String(lastExecutionMetadata?.backend_route_timeout_ms ?? 'n/a')}</li>
        <li>Last Provider Timeout (ms): {String(lastExecutionMetadata?.provider_timeout_ms ?? 'n/a')}</li>
        <li>Last Model Timeout (ms): {String(lastExecutionMetadata?.model_timeout_ms ?? 'n/a')}</li>
        <li>Last Timeout Policy Source: {lastExecutionMetadata?.timeout_policy_source || 'n/a'}</li>
        <li>Last Timeout Override Applied: {String(lastExecutionMetadata?.timeout_override_applied ?? 'n/a')}</li>
        <li>Last Timeout Failure Layer: {lastExecutionMetadata?.timeout_failure_layer || 'n/a'}</li>
        <li>Last Timeout Failure Label: {lastExecutionMetadata?.timeout_failure_label || 'n/a'}</li>
        <li>Last Execution Cancelled: {String(lastExecutionMetadata?.execution_cancelled ?? 'n/a')}</li>
        <li>Last Cancellation Source: {lastExecutionMetadata?.cancellation_source || 'n/a'}</li>
        <li>Provider Cancelled: {String(lastExecutionMetadata?.provider_cancelled ?? 'n/a')}</li>
        <li>Provider Cancel Reason: {lastExecutionMetadata?.provider_cancel_reason || 'n/a'}</li>
        <li>Ollama Abort Sent: {String(lastExecutionMetadata?.ollama_abort_sent ?? 'n/a')}</li>
        <li>UI Timeout Triggered: {String(lastExecutionMetadata?.ui_timeout_triggered ?? 'n/a')}</li>
        <li>Backend Timeout Triggered: {String(lastExecutionMetadata?.backend_timeout_triggered ?? 'n/a')}</li>
        <li>Abort Signal Created: {String(lastExecutionMetadata?.abort_signal_created ?? 'n/a')}</li>
        <li>Abort Signal Fired: {String(lastExecutionMetadata?.abort_signal_fired ?? 'n/a')}</li>
        <li>Abort Forwarded To Router: {String(lastExecutionMetadata?.abort_forwarded_to_router ?? 'n/a')}</li>
        <li>Abort Forwarded To Provider: {String(lastExecutionMetadata?.abort_forwarded_to_provider ?? 'n/a')}</li>
        <li>Abort Forwarded To Ollama Fetch: {String(lastExecutionMetadata?.abort_forwarded_to_ollama_fetch ?? 'n/a')}</li>
        <li>Ollama Fetch Aborted: {String(lastExecutionMetadata?.ollama_fetch_aborted ?? 'n/a')}</li>
        <li>Ollama Reader Cancelled: {String(lastExecutionMetadata?.ollama_reader_cancelled ?? 'n/a')}</li>
        <li>Provider Generation Still Running Unknown: {String(lastExecutionMetadata?.provider_generation_still_running_unknown ?? 'n/a')}</li>
        <li>Provider Generation Confirmed Stopped: {String(lastExecutionMetadata?.provider_generation_confirmed_stopped ?? 'n/a')}</li>
        <li>Cancellation Effectiveness: {lastExecutionMetadata?.cancellation_effectiveness || 'n/a'}</li>
        <li>Last Groq Endpoint Used: {lastExecutionMetadata?.groq_endpoint_used || 'n/a'}</li>
        <li>Last Groq Model Used: {lastExecutionMetadata?.groq_model_used || 'n/a'}</li>
        <li>Last Groq Fresh Web Active: {String(lastExecutionMetadata?.groq_fresh_web_active ?? 'n/a')}</li>
        <li>Last Groq Fresh Candidate Available: {String(lastExecutionMetadata?.groq_fresh_web_candidate_available ?? 'n/a')}</li>
        <li>Last Groq Fresh Web Path: {lastExecutionMetadata?.groq_fresh_web_path || 'n/a'}</li>
        <li>Last Groq Capability Reason: {lastExecutionMetadata?.groq_capability_reason || 'n/a'}</li>
        <li>Last Zero Cost Policy: {String(lastExecutionMetadata?.zero_cost_policy ?? 'n/a')}</li>
        <li>Last Paid Fresh Routes Enabled: {String(lastExecutionMetadata?.paid_fresh_routes_enabled ?? 'n/a')}</li>
        <li>Last Fresh Capability Mode: {lastExecutionMetadata?.fresh_capability_mode || 'n/a'}</li>
        <li>Last Response Truth: {responseTruth}</li>
        <li>Last Fallback Used: {lastExecutionMetadata ? (lastExecutionMetadata.fallback_used ? 'yes' : 'no') : 'n/a'}</li>
        <li>Last Fallback Reason: {lastExecutionMetadata?.fallback_reason || 'n/a'}</li>
        <li>Last Effective Answer Mode: {lastExecutionMetadata?.effective_answer_mode || 'n/a'}</li>
        <li>Last Fresh Provider Attempted: {lastExecutionMetadata?.fresh_provider_attempted || 'n/a'}</li>
        <li>Last Fresh Provider Succeeded: {String(lastExecutionMetadata?.fresh_provider_succeeded ?? 'n/a')}</li>
        <li>Last Fresh Provider Failure Reason: {lastExecutionMetadata?.fresh_provider_failure_reason || 'n/a'}</li>
        <li>Grounding Enabled: {String(lastExecutionMetadata?.grounding_enabled ?? 'n/a')}</li>
        <li>Grounding Active For Request: {lastExecutionMetadata?.grounding_active_for_request || 'n/a'}</li>
        <li>Freshness Required For Truth: {String(lastExecutionMetadata?.freshness_required_for_truth ?? 'n/a')}</li>
        <li>Fresh Answer Required: {String(lastExecutionMetadata?.fresh_answer_required ?? 'n/a')}</li>
        <li>Fresh Provider Available For Request: {String(lastExecutionMetadata?.fresh_provider_available_for_request ?? 'n/a')}</li>
        <li>Last Stale Fallback Permitted: {String(lastExecutionMetadata?.stale_fallback_permitted ?? 'n/a')}</li>
        <li>Last Freshness Need: {lastExecutionMetadata?.freshness_need || 'n/a'}</li>
        <li>Last Answer Truth Mode: {lastExecutionMetadata?.answer_truth_mode || 'n/a'}</li>
        <li>Last Stale Fallback Used: {String(lastExecutionMetadata?.stale_fallback_used ?? 'n/a')}</li>
        <li>Last Stale Answer Warning: {lastExecutionMetadata?.stale_answer_warning || 'n/a'}</li>
        <li>Freshness Integrity Preserved: {String(lastExecutionMetadata?.freshness_integrity_preserved ?? 'n/a')}</li>
        <li>Freshness Integrity Failure Reason: {lastExecutionMetadata?.freshness_integrity_failure_reason || 'n/a'}</li>
        <li>Freshness Truth Reason: {lastExecutionMetadata?.freshness_truth_reason || 'n/a'}</li>
        <li>Freshness Next Actions: {Array.isArray(lastExecutionMetadata?.freshness_next_actions) ? lastExecutionMetadata.freshness_next_actions.join(', ') : 'n/a'}</li>
        <li>Last Answer Mode: {lastExecutionMetadata?.selected_answer_mode || 'n/a'}</li>
        <li>Last Stale Risk: {lastExecutionMetadata?.stale_risk || 'n/a'}</li>
        <li>Last Freshness Reason: {lastExecutionMetadata?.freshness_reason || 'n/a'}</li>
        <li>Last Override Denial Reason: {lastExecutionMetadata?.override_denial_reason || 'n/a'}</li>
        <li>Last Freshness Warning: {lastExecutionMetadata?.freshness_warning || 'n/a'}</li>
        <li>AI Policy Mode: {lastExecutionMetadata?.ai_policy_mode || 'local-first-cloud-when-needed'}</li>
        <li>AI Policy Reason: {lastExecutionMetadata?.ai_policy_reason || 'Local-first policy applied.'}</li>
        <li>Execution Truth: {executionTruth}</li>
        <li>Execution Provider (Truth): {routeTruthView.executedProvider}</li>
        <li>Recovery Guidance: {routeTruthView.operatorReason || homeNodeAction || 'n/a'}</li>
        <li>Attempt Order: {attemptOrder}</li>
        <li>Execution Status: {isBusy ? 'busy' : status}</li>
        <li>Session Workspace: mission-console</li>
        <li>Session Subview: {lastRoute || 'assistant'}</li>
        <li>Remembered Commands: {safeWorkingMemory.recentCommands.length}</li>
        <li>Working Task: {safeWorkingMemory.currentTask || 'n/a'}</li>
        <li>Working Focus: {safeWorkingMemory.activeFocusLabel || 'n/a'}</li>
        <li>Mission Note: {safeWorkingMemory.missionNote || 'n/a'}</li>
        <li>Project Milestone: {safeProjectMemory.currentMilestone || 'n/a'}</li>
        <li>Route: {lastRoute}</li>
        <li>Commands: {safeCommandHistory.length}</li>
        <li>Latest Tool: {latest?.tool_used ?? 'none'}</li>
        <li>UI Marker: {uiDiagnostics.componentMarker}</li>
        <li>UI Version: {STEPHANOS_UI_VERSION}</li>
        <li>UI Git Commit: {STEPHANOS_UI_GIT_COMMIT}</li>
        <li>UI Build Timestamp: {STEPHANOS_UI_BUILD_TIMESTAMP}</li>
        <li>UI Runtime ID: {STEPHANOS_UI_RUNTIME_ID}</li>
        <li>UI Runtime Marker: {STEPHANOS_UI_RUNTIME_MARKER}</li>
        <li>Build Alignment State: {sourceDistAlignment.buildAlignmentState}</li>
        <li>Build Truth Status: {sourceDistAlignment.buildTruthStatus || 'indeterminate'}</li>
        <li>Build Truth Verdict: {sourceDistAlignment.buildTruthOperatorLabel || 'Build certainty unavailable'}</li>
        <li>Build Truth Reason: {sourceDistAlignment.buildTruthReason || 'Build certainty unavailable'}</li>
        <li>Build Alignment Severity: {sourceDistAlignment.blockingSeverity}</li>
        <li>Build Alignment Reason: {sourceDistAlignment.alignmentReason}</li>
        <li>Build Alignment Action Required: {sourceDistAlignment.operatorActionRequired ? 'yes' : 'no'}</li>
        <li>Build Alignment Action: {sourceDistAlignment.operatorActionText}</li>
        <li>Dist Fingerprint (served): {sourceDistAlignment.distFingerprint || 'unknown'}</li>
        <li>Served Build Commit: {sourceDistAlignment.buildTruthEvidence?.served?.gitCommit || 'unknown'}</li>
        <li>Runtime Build Commit: {sourceDistAlignment.buildTruthEvidence?.runtime?.gitCommit || 'unknown'}</li>
        <li>Served Runtime Marker: {sourceDistAlignment.buildTruthEvidence?.served?.runtimeMarker || 'unknown'}</li>
        <li>Runtime Runtime Marker: {sourceDistAlignment.buildTruthEvidence?.runtime?.runtimeMarker || 'unknown'}</li>
        <li>Served Build Timestamp: {sourceDistAlignment.buildTruthEvidence?.served?.buildTimestamp || 'unknown'}</li>
        <li>Runtime Build Timestamp: {sourceDistAlignment.buildTruthEvidence?.runtime?.buildTimestamp || 'unknown'}</li>
        <li>UI Build Target: {STEPHANOS_UI_BUILD_TARGET}</li>
        <li>UI Build Target Identifier: {STEPHANOS_UI_BUILD_TARGET_IDENTIFIER}</li>
        <li>UI Source: {STEPHANOS_UI_SOURCE}</li>
        <li>UI Source Fingerprint: {STEPHANOS_UI_SOURCE_FINGERPRINT.slice(0, 12)}…</li>
        <li>Route Adoption Marker: {STEPHANOS_ROUTE_ADOPTION_MARKER}</li>
        <li>Provider Routing Marker: {STEPHANOS_PROVIDER_ROUTING_MARKER}</li>
        <li>[CONTINUITY LOOP] Recent Activity: {continuitySnapshot.recentContinuityEvents.length > 0 ? continuitySnapshot.recentContinuityEvents.map((event) => event.summary).join(' | ') : 'none observed'}</li>
        <li>Debug Console: F1</li>
      </ul>
      <div className="status-panel-copy-actions">
        <strong>System Watcher (Observer-Only)</strong>
        <ul>
          <li>Status: {watcherSummary.status || 'stable'}</li>
          <li>Headline: {watcherSummary.headline || 'No high-confidence contradiction pattern detected.'}</li>
          <li>Likely Failing Layer: {watcherSummary.likelyFailingLayer || 'none-detected'}</li>
          <li>Contradictions: {watcherSummary.contradictionCount ?? watcherContradictions.length}</li>
          <li>Matched Patterns: {watcherSummary.matchedPatternCount ?? watcherPatterns.length}</li>
          <li>Persistence: {watcherSummary.persistenceClassification || cognitiveAdjudication.temporalSignal?.persistenceClassification || 'insufficient-evidence'}</li>
          <li>Temporal Confidence: {watcherSummary.temporalConfidence || cognitiveAdjudication.temporalSignal?.temporalConfidence || 'limited'}</li>
          <li>Recent Recurring Families: {Array.isArray(cognitiveAdjudication.temporalSignal?.transitionBackedEvidence?.recurringFamilies) ? cognitiveAdjudication.temporalSignal.transitionBackedEvidence.recurringFamilies.map((entry) => `${entry.family}×${entry.recurrences}`).join(', ') || 'none' : 'none'}</li>
          <li>Next Inspection Boundary: {cognitiveAdjudication.recommendations?.nextInspectionBoundary || 'n/a'}</li>
        </ul>
        <strong>Why this diagnosis?</strong>
        <ul>
          {watcherContradictions.slice(0, 5).map((entry) => (
            <li key={entry.id}>
              [{entry.severity}] {entry.title} · family={entry.family}
              <br />
              interpretation: {entry.interpretation || 'n/a'}
            </li>
          ))}
        </ul>
        <strong>Root Cause Candidates</strong>
        <ul>
          {watcherCandidates.slice(0, 3).map((candidate) => (
            <li key={candidate.candidateId}>
              #{candidate.rank} {candidate.failingLayer} · conf={candidate.confidence}
              <br />
              cause: {candidate.suspectedRootCause}
              <br />
              repair boundary: {candidate.likelyRepairBoundary?.subsystem || 'n/a'}
              <br />
              verify: {candidate.likelyVerificationStep || 'n/a'}
            </li>
          ))}
        </ul>
      </div>
      <div className="status-panel-copy-actions">
        <label htmlFor="surface-friction-input">Report friction on this surface</label>
        <input
          id="surface-friction-input"
          type="text"
          value={frictionText}
          onChange={(event) => setFrictionText(event.target.value)}
          placeholder="e.g. Dragging panels is awkward here"
        />
        <button type="button" className="status-panel-copy-button" onClick={handleReportSurfaceFriction}>
          Capture Surface Friction
        </button>
        <button type="button" className="status-panel-copy-button" onClick={() => clearSurfaceFrictionEvents()}>
          Clear Session Friction
        </button>
      </div>
      <div className="status-panel-copy-actions">
        <strong>Recent Friction Events</strong>
        <ul>
          {(Array.isArray(surfaceFrictionEvents) ? surfaceFrictionEvents.slice(-5).reverse() : []).map((event) => (
            <li key={event.id}>
              [{event.severity}] {event.frictionType} ({event.subsystem}) conf={event.confidence} · source={event.source}
              <br />
              reason: {Array.isArray(event.structuredInterpretation?.reasoning) ? event.structuredInterpretation.reasoning.join(' | ') : 'n/a'}
            </li>
          ))}
        </ul>
      </div>
      <div className="status-panel-copy-actions">
        <strong>Detected Patterns</strong>
        <ul>
          {(Array.isArray(surfaceFrictionPatterns) ? surfaceFrictionPatterns : []).map((pattern) => (
            <li key={pattern.id}>
              {pattern.frictionType} · {pattern.subsystem} · strength={pattern.patternStrength} · recurrence={pattern.recurrenceCount}
              <br />
              reason: {Array.isArray(pattern.reasoning) ? pattern.reasoning.join(' | ') : 'n/a'}
            </li>
          ))}
        </ul>
      </div>
      <div className="status-panel-copy-actions">
        <strong>Active Recommendations</strong>
        <ul>
          {activeRecommendations.map((recommendation) => (
            <li key={recommendation.id}>
              {recommendation.proposalType} · conf={recommendation.confidence} · source={recommendation.source}
              <br />
              reason: {Array.isArray(recommendation.reasoning) ? recommendation.reasoning.join(' | ') : 'n/a'}
              <br />
              <button type="button" className="status-panel-copy-button" onClick={() => acceptSurfaceRecommendation({ recommendationId: recommendation.id, scope: 'session' })}>
                Accept
              </button>
              <button type="button" className="status-panel-copy-button" onClick={() => rejectSurfaceRecommendation({ recommendationId: recommendation.id })}>
                Reject
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="status-panel-copy-actions">
        <strong>Accepted Surface Rules</strong>
        <ul>
          {(Array.isArray(acceptedSurfaceRules) ? acceptedSurfaceRules : []).map((rule) => (
            <li key={rule.id}>
              {rule.scope} · approved={String(rule.operatorApproved)} · status={rule.status || 'active'}
              <br />
              audit: {Array.isArray(rule.auditTrail) ? rule.auditTrail[rule.auditTrail.length - 1] : 'n/a'}
              <br />
              <button type="button" className="status-panel-copy-button" onClick={() => revertSurfaceRule({ ruleId: rule.id })}>
                Revert Rule
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className={`api-banner ${runtimeStatus.statusTone}`}>{runtimeStatus.dependencySummary || 'Diagnostics pending'}</p>
    </CollapsiblePanel>
  );
}
