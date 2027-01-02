// LAUNCHER SHELL ONLY: do not implement Mission Console/theme/provider UI changes here.
// Live Stephanos UI source of truth: stephanos-ui/src/** → generated runtime: apps/stephanos/dist/**.
import { discoverApps, loadLauncherDefinitionImports } from "./system/apps/app_discovery.js";
import { assistantAgent } from "./system/agents/assistant_agent/assistant_agent.js";
import { appInstallerAgent } from "./system/agents/app_installer_agent/app_installer_agent.js";
import { selfRepairAgent } from "./system/agents/self_repair_agent/self_repair_agent.js";
import { validateApps } from "./system/apps/app_validator.js";
import { renderProjectRegistry as renderLauncherProjectRegistry, launchProject as launchLauncherProject, canDispatchEarlyDirect, bindEarlyDirectHistoryRestoration } from "./modules/command-deck/command-deck.js";
import { prepareLauncherTileLayout } from "./shared/runtime/launcherTileLayout.mjs";
import { startLearningStatusUpdates } from "./shared/runtime/learningStatusIndicator.mjs";
import { startMemoryUpdates } from "./shared/runtime/memoryInsightsDisplay.mjs";
// DELUXE EDITION - Unified Intelligence (2026-12-23)
import { configureIntelligenceTile, startUnifiedIntelligenceUpdates } from "./shared/runtime/unifiedIntelligenceDashboard.mjs";
import { createEventBus } from "./system/core/event_bus.js";
import { createSelfHealingService } from "./system/self_healing/self_healing_service.js";
import { resolveLauncherRuntimeMode } from "./shared/runtime/launcherRuntimeMode.mjs";
import { createStephanosLocalUrls } from "./shared/runtime/stephanosLocalUrls.mjs";
import { getLauncherDiagnosticsControl } from "./shared/runtime/launcherDiagnosticsControl.mjs";
import { getActiveTileContextHint, getAllTileContextSnapshots } from "./shared/runtime/tileContextRegistry.mjs";
import { renderStephanosLawsPanel } from "./shared/runtime/renderStephanosLawsPanel.mjs";
import { STEPHANOS_LAW_IDS } from "./shared/runtime/stephanosLaws.mjs";
import { createTruthSnapshot } from "./shared/runtime/truthEngine.mjs";
import { renderTruthPanel } from "./shared/runtime/renderTruthPanel.mjs";
import { createRealitySyncController } from "./shared/runtime/realitySync.mjs";
import { createBuildParitySnapshot } from "./shared/runtime/buildParity.mjs";
import {
  getSystemPanelRestorablePanelIds,
  isSystemPanelDefaultEnabled,
} from "./shared/runtime/systemPanelToggleRegistry.mjs";
import { createStephanosMemory, createStephanosMemoryGateway } from "./shared/runtime/stephanosMemory.mjs";
import { createStephanosContinuityService } from "./shared/runtime/stephanosContinuity.mjs";
import {
  persistStephanosSessionMemory,
  readPersistedStephanosSessionMemory,
} from "./shared/runtime/stephanosSessionMemory.mjs";
import {
  attachStartupInteractionListeners,
  getStartupDiagnosticsSnapshot,
  markRootLandingLoaded,
  markStartupSettled,
  recordStartupRenderStage,
  createStartupTimingObserver,
  renderStartupTimingSummary,
  renderStartupTimingDataAttribute
} from "./shared/runtime/startupLaunchDiagnostics.mjs";
import {
  emitPresenceEvent as emitGlobalPresenceEvent,
  getPresenceState,
  subscribePresenceEvents,
  getPresenceState as getSharedPresenceState,
  acknowledgePresenceItem as acknowledgeSharedPresenceItem,
  dismissPresenceItem as dismissSharedPresenceItem,
  approvePresenceAction as approveSharedPresenceAction,
} from "./shared/runtime/stephanosPresenceBridge.mjs";

const startupTimingObservation = createStartupTimingObserver();
startupTimingObservation.observe("moduleEvaluatedAtMs");
console.log("Stephanos OS booting");
console.info("[Stephanos Early Bootstrap] launcher main.js module evaluated", { href: globalThis.location?.href || "", readyState: document.readyState });
console.log("[VALIDATOR LIVE] Command deck booted from root launcher shell");
const canonicalUrls = createStephanosLocalUrls();
const launcherDiagnostics = (() => {
  const control = getLauncherDiagnosticsControl();
  if (control.source === "query" || control.source === "meta") {
    return control;
  }

  return {
    ...control,
    enabled: false,
    source: "default",
  };
})();
const launcherRuntimeFingerprint = {
  runtimeLabel: "root-launcher",
  routeSourceLabel: "root index.html + main.js launcher shell",
  fingerprint: `launcher-${document.querySelector('meta[name=\"stephanos-version\"]')?.getAttribute("content") || "unknown"}-${new Date(document.lastModified || Date.now()).toISOString()}`,
  commitHash: "unknown",
  buildTimestamp: document.lastModified || new Date().toISOString(),
  currentOrigin: globalThis.location?.origin || "",
  currentPathname: globalThis.location?.pathname || "",
  expectedRootLauncherUrl: canonicalUrls.launcherShellUrl,
  expectedMissionControlDistUrl: canonicalUrls.runtimeIndexUrl,
};
console.info("[Stephanos Runtime Fingerprint]", launcherRuntimeFingerprint);
console.info("[Launcher Diagnostics]", launcherDiagnostics);
console.info("[IGNITION MODE]", {
  intendedMode: "launcher-root",
  intendedFinalUrl: canonicalUrls.launcherShellUrl,
  distRuntimeUrl: canonicalUrls.runtimeIndexUrl,
  devRuntimeUrl: "http://127.0.0.1:5173/",
});
markRootLandingLoaded({ href: globalThis.location?.href || "", readyState: document.readyState });
const disposeStartupInteractionListeners = attachStartupInteractionListeners();

function ensureLauncherDiagnosticsMount() {
  // Guardrail: launcher product UI (tile landing) stays clean; diagnostics render only in this isolated mount.
  const mount = document.getElementById("launcher-diagnostics-mount");
  const anyDiagnosticsSurfaceVisible = launcherSurfaceVisibility.runtimeDiagnosticsVisible
    || launcherSurfaceVisibility.launcherRuntimeFingerprintVisible
    || launcherSurfaceVisibility.truthPanelVisible;
  if (!mount || (!launcherDiagnostics.enabled && !anyDiagnosticsSurfaceVisible)) {
    if (mount) {
      mount.innerHTML = "";
    }
    return null;
  }

  const existingPanel = mount.querySelector("#launcher-diagnostics-panel");
  if (existingPanel) {
    return existingPanel;
  }

  mount.innerHTML = `
    <details id="launcher-diagnostics-panel" class="runtime-diagnostics-card secondary">
      <summary>
        Launcher diagnostics (optional)
        <span id="runtime-diagnostics-summary">Collecting launcher runtime diagnostics…</span>
      </summary>
      <section id="launcher-runtime-strip" class="launcher-runtime-strip"></section>
      <section id="mobile-companion-deck" class="mobile-companion-deck"></section>
      <p id="runtime-diagnostics-compact" class="runtime-diagnostics-compact" aria-live="polite">Runtime status: loading launcher diagnostics…</p>
      <p id="launcher-startup-timing-summary" class="runtime-diagnostics-compact" style="display:none"></p>
      <div id="ignition-mode-banner" class="ignition-mode-banner" role="status" aria-live="polite">
        IGNITION MODE: launcher-root (loading…)
      </div>
      <p id="system-status-text">System Initialising...</p>
      <aside id="launcher-runtime-fingerprint" class="runtime-fingerprint-badge" aria-live="polite">
        <strong>Launcher Runtime Fingerprint</strong>
        <div>Collecting launcher fingerprint…</div>
      </aside>
      <section id="launcher-truth-panel-mount" aria-live="polite"></section>
      <section id="launcher-presence-panel" class="runtime-diagnostics-card secondary" aria-live="polite"></section>
      <pre id="runtime-diagnostics-json"></pre>
    </details>
  `;

  renderStartupTimingSummary(document.getElementById("launcher-startup-timing-summary"), startupTimingObservation.snapshot());
  return mount.querySelector("#launcher-diagnostics-panel");
}

function renderSharedPresencePanel() {
  const panel = document.getElementById("launcher-presence-panel");
  if (!panel) return;
  const presence = getSharedPresenceState() || getPresenceState() || {};
  const queue = Array.isArray(presence.awarenessQueue) ? presence.awarenessQueue.slice(0, 5) : [];
  const events = Array.isArray(presence.recentEvents) ? presence.recentEvents.slice(0, 5) : [];
  const summary = presence.lastSpokenSummary || queue[0]?.summary || "Stephanos presence idle.";
  panel.innerHTML = `
    <h4>Stephanos says</h4>
    <p>${summary}</p>
    <h5>Awareness Queue</h5>
    <div>${queue.map((item) => `<div><strong>${item.summary || item.kind}</strong> — ${item.impact || ''} <button data-presence-action="ack" data-id="${item.id}">Acknowledge</button> <button data-presence-action="dismiss" data-id="${item.id}">Dismiss</button>${item.requiresApproval ? ` <button data-presence-action="approve" data-id="${item.id}">Approve</button>` : ''}</div>`).join("") || "<div>No queued awareness items.</div>"}</div>
    <h5>Recent Events</h5>
    <div>${events.map((item) => `<div>${item.kind}</div>`).join("") || "<div>No events yet.</div>"}</div>
  `;
  panel.querySelectorAll("[data-presence-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.getAttribute("data-id") || "";
      const action = button.getAttribute("data-presence-action");
      if (action === "ack") acknowledgeSharedPresenceItem(id);
      if (action === "dismiss") dismissSharedPresenceItem(id);
      if (action === "approve") approveSharedPresenceAction(id);
      renderSharedPresencePanel();
    });
  });
}

subscribePresenceEvents(() => renderSharedPresencePanel());

function persistLauncherSurfacePreferences() {
  const currentMemory = readPersistedStephanosSessionMemory();
  persistStephanosSessionMemory({
    ...currentMemory,
    session: {
      ...currentMemory.session,
      ui: {
        ...currentMemory.session.ui,
        uiLayout: {
          ...(currentMemory.session.ui?.uiLayout || {}),
          runtimeDiagnosticsVisible: launcherSurfaceVisibility.runtimeDiagnosticsVisible,
          launcherRuntimeFingerprintVisible: launcherSurfaceVisibility.launcherRuntimeFingerprintVisible,
          truthPanelVisible: launcherSurfaceVisibility.truthPanelVisible,
          realitySyncEnabled: realitySyncState.enabled !== false,
        },
      },
    },
  });
}

function buildTruthSnapshot({ projects = [], workspace = null } = {}) {
  const container = document.getElementById("project-registry");
  const tileDomCount = container?.querySelectorAll(".app-tile").length || 0;
  const startupSnapshot = getStartupDiagnosticsSnapshot();
  const runtimeMode = resolveLauncherRuntimeMode();
  return createTruthSnapshot({
    launcher: {
      mode: runtimeMode.mode,
      shellStatus: moduleFailureEvents.some((entry) => entry?.launcherCritical) ? "degraded" : "healthy",
      tileRegistryCount: Array.isArray(projects) ? projects.length : 0,
      tileDomCount,
      launcherCriticalModuleFailureCount: moduleFailureEvents.filter((entry) => entry?.launcherCritical).length,
      buildProofPresent: Boolean(document.getElementById("launcher-build-proof")),
      projectsDiscoveredCount: Array.isArray(projects) ? projects.length : 0,
    },
    sourceBuildServed: {
      buildMarker: buildTruthSignals.builtMarker || buildTruthSignals.requestedSourceMarker || "missing",
      buildTimestamp: buildTruthSignals.buildTimestamp || "unknown",
      servedSourceTruthAvailable: buildTruthSignals.servedSourceTruthAvailable,
      servedDistTruthAvailable: buildTruthSignals.servedDistTruthAvailable,
      sourceDistParityOk: buildTruthSignals.sourceDistParityOk,
      servedMarker: buildTruthSignals.servedMarker || "missing",
      servedBuildTimestamp: buildTruthSignals.servedBuildTimestamp || "unknown",
    },
    runtime: {
      runtimeDiagnosticsEnabled: launcherSurfaceVisibility.runtimeDiagnosticsVisible,
      launcherRuntimeFingerprintVisible: launcherSurfaceVisibility.launcherRuntimeFingerprintVisible,
      truthPanelVisible: launcherSurfaceVisibility.truthPanelVisible,
      backendReachable: buildTruthSignals.servedDistTruthAvailable,
      finalRoute: workspace?.activeProjectKey || "launcher-root",
      routeKind: runtimeMode.shellSource || "launcher",
      runtimeErrorActive: startupSnapshot?.launchTriggers?.length > 0
        && moduleFailureEvents.length > 0,
      localhostMirrorDrift: buildTruthSignals.localhostMirrorDrift === true,
      ignitionRestartRequired: buildTruthSignals.ignitionRestartRequired === true,
      ignitionRestartSupported: buildTruthSignals.ignitionRestartSupported === true,
    },
    realitySync: {
      enabled: realitySyncState.enabled !== false,
      displayedMarker: realitySyncState.displayedMarker || buildTruthSignals.servedMarker || buildTruthSignals.builtMarker || "missing",
      displayedTimestamp: realitySyncState.displayedTimestamp || buildTruthSignals.servedBuildTimestamp || buildTruthSignals.buildTimestamp || "unknown",
      latestMarker: realitySyncState.latestMarker || "missing",
      latestTimestamp: realitySyncState.latestTimestamp || "unknown",
      latestSource: realitySyncState.latestSource || "unavailable",
      isStale: realitySyncState.isStale === true,
      refreshPending: realitySyncState.refreshPending === true,
      lastRefreshReason: realitySyncState.lastRefreshReason || "",
      lastRefreshAt: realitySyncState.lastRefreshAt || "",
      attemptsForCurrentMarker: realitySyncState.attemptsForCurrentMarker || 0,
      lastRestartRequestAt: buildTruthSignals.lastRestartRequestAt || "",
      lastRestartResult: buildTruthSignals.lastRestartResult || "none",
    },
  });
}

function updateTruthPanel({ projects = [], workspace = null } = {}) {
  latestTruthSnapshot = buildTruthSnapshot({ projects, workspace });
  renderTruthPanel(latestTruthSnapshot, document, {
    visible: launcherSurfaceVisibility.truthPanelVisible,
  });
}

function applyLauncherSurfaceVisibility() {
  ensureLauncherDiagnosticsMount();
  const diagnosticsPanel = document.getElementById("launcher-diagnostics-panel");
  if (diagnosticsPanel) {
    const showAnyDiagnosticsSurface = launcherSurfaceVisibility.runtimeDiagnosticsVisible
      || launcherSurfaceVisibility.launcherRuntimeFingerprintVisible
      || launcherSurfaceVisibility.truthPanelVisible;
    diagnosticsPanel.style.display = showAnyDiagnosticsSurface ? "block" : "none";
  }

  const fingerprintPanel = document.getElementById("launcher-runtime-fingerprint");
  if (fingerprintPanel) {
    fingerprintPanel.style.display = launcherSurfaceVisibility.launcherRuntimeFingerprintVisible ? "block" : "none";
  }
  const diagnosticsSummary = document.getElementById("runtime-diagnostics-summary");
  const diagnosticsCompact = document.getElementById("runtime-diagnostics-compact");
  const diagnosticsJson = document.getElementById("runtime-diagnostics-json");
  const startupTimingSummary = document.getElementById("launcher-startup-timing-summary");
  const runtimeStrip = document.getElementById("launcher-runtime-strip");
  const mobileDeck = document.getElementById("mobile-companion-deck");
  const ignitionBanner = document.getElementById("ignition-mode-banner");
  const systemStatus = document.getElementById("system-status-text");
  [diagnosticsSummary, diagnosticsCompact, diagnosticsJson, startupTimingSummary, runtimeStrip, mobileDeck, ignitionBanner, systemStatus].forEach((node) => {
    if (node) {
      node.style.display = launcherSurfaceVisibility.runtimeDiagnosticsVisible ? "block" : "none";
    }
  });

  const stephanosContinuity = window.__stephanosRuntime?.context?.services?.getService?.("stephanosContinuity");
  if (stephanosContinuity?.update) {
    stephanosContinuity.update({
      truth: {
        truthPanelVisible: launcherSurfaceVisibility.truthPanelVisible,
        lawsPanelVisible: true,
        realitySyncEnabled: realitySyncState.enabled !== false,
      },
    });
  }

  updateTruthPanel({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
  renderSharedPresencePanel();
  if (buildTruthSignals.servedDistTruthAvailable === false) {
    emitGlobalPresenceEvent({
      sourceTile: "system",
      kind: "system.backend_degraded",
      severity: "warning",
      summary: "Backend reachable checks degraded",
      impact: "Build/runtime transport truth is degraded; verify backend route and provider availability.",
      suggestedAction: "Run stephanos:verify and inspect route truth diagnostics.",
      requiresApproval: false,
    });
  }
}

window.applyLauncherSurfaceVisibility = function applyLauncherSurfaceVisibilityFromSystemPanel(nextState = {}) {
  if (typeof nextState?.runtimeDiagnosticsVisible === "boolean") {
    launcherSurfaceVisibility.runtimeDiagnosticsVisible = nextState.runtimeDiagnosticsVisible;
  }
  if (typeof nextState?.launcherRuntimeFingerprintVisible === "boolean") {
    launcherSurfaceVisibility.launcherRuntimeFingerprintVisible = nextState.launcherRuntimeFingerprintVisible;
  }
  if (typeof nextState?.truthPanelVisible === "boolean") {
    launcherSurfaceVisibility.truthPanelVisible = nextState.truthPanelVisible;
  }
  persistLauncherSurfacePreferences();
  applyLauncherSurfaceVisibility();
  updateRuntimeDiagnostics({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
};

function renderLauncherRuntimeFingerprint() {
  const badgeNode = document.getElementById("launcher-runtime-fingerprint");
  if (!badgeNode) {
    return;
  }

  const runtimePath = launcherRuntimeFingerprint.currentPathname || "/";
  const runtimeBuilt = launcherRuntimeFingerprint.buildTimestamp || "unknown";
  badgeNode.innerHTML = `
    <strong>Launcher Runtime Fingerprint</strong>
    <p class="runtime-fingerprint-summary">
      <b>Role:</b> ${launcherRuntimeFingerprint.runtimeLabel} · <b>Path:</b> <code>${runtimePath}</code>
    </p>
    <details>
      <summary>Show fingerprint details</summary>
      <ul>
        <li><b>route/source:</b> ${launcherRuntimeFingerprint.routeSourceLabel}</li>
        <li><b>fingerprint:</b> <code>${launcherRuntimeFingerprint.fingerprint}</code></li>
        <li><b>commit:</b> ${launcherRuntimeFingerprint.commitHash}</li>
        <li><b>built:</b> ${runtimeBuilt}</li>
        <li><b>origin:</b> <code>${launcherRuntimeFingerprint.currentOrigin}</code></li>
        <li><b>expected root:</b> <code>${launcherRuntimeFingerprint.expectedRootLauncherUrl}</code></li>
        <li><b>expected dist:</b> <code>${launcherRuntimeFingerprint.expectedMissionControlDistUrl}</code></li>
      </ul>
    </details>
  `;
}

function renderIgnitionModeBanner() {
  const bannerNode = document.getElementById("ignition-mode-banner");
  if (!bannerNode) {
    return;
  }

  const onDistPath = String(globalThis.location?.pathname || "").startsWith("/apps/stephanos/dist/");
  const modeLabel = onDistPath ? "4173 dist runtime" : "4173 launcher-root";
  bannerNode.innerHTML = `IGNITION MODE: <code>${modeLabel}</code> · expected root <code>${canonicalUrls.launcherShellUrl}</code> · expected dist <code>${canonicalUrls.runtimeIndexUrl}</code>`;
}

async function hydrateLauncherBuildIdentity() {
  try {
    const response = await fetch("./apps/stephanos/dist/stephanos-build.json", { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const buildMetadata = await response.json();
    launcherRuntimeFingerprint.commitHash = buildMetadata?.gitCommit || launcherRuntimeFingerprint.commitHash;
    launcherRuntimeFingerprint.buildTimestamp = buildMetadata?.buildTimestamp || launcherRuntimeFingerprint.buildTimestamp;
    launcherRuntimeFingerprint.fingerprint = buildMetadata?.runtimeMarker || launcherRuntimeFingerprint.fingerprint;
    renderLauncherRuntimeFingerprint();
    renderIgnitionModeBanner();
    console.info("[Stephanos Runtime Fingerprint] launcher metadata hydrated", launcherRuntimeFingerprint);
  } catch {
    // no-op: keep fallback fingerprint for diagnostics
  }
}
renderIgnitionModeBanner();

function renderLauncherBuildProof({ requestedSourceMarker = null, builtMarker = null, servedMarker = null, buildTimestamp = null, servedBuildTimestamp = null, realitySync = null }) {
  const proofNode = document.getElementById("launcher-build-proof");
  if (!proofNode) {
    return;
  }

  const activeMarker = servedMarker || builtMarker || requestedSourceMarker || "unknown";
  const activeTimestamp = servedBuildTimestamp || buildTimestamp || "unknown";
  const staleLabel = realitySync?.isStale ? "stale" : "current";
  const syncStateLabel = realitySync?.enabled === false ? "disabled" : realitySync?.refreshPending ? "syncing" : "monitoring";
  const refreshReason = realitySync?.lastRefreshReason || "none";
  const mirrorStatus = buildTruthSignals.localhostMirrorDrift ? "drift" : "aligned";
  const restartLabel = buildTruthSignals.ignitionRestartRequired ? "restart required" : "restart not required";
  proofNode.innerHTML = `
    <strong>Build</strong>
    <div>${activeTimestamp}</div>
    <div><code>${activeMarker}</code></div>
    <div class="launcher-build-reality-sync">Reality Sync: ${syncStateLabel} · screen ${staleLabel}</div>
    <div class="launcher-build-reality-sync">Latest: <code>${realitySync?.latestMarker || "unknown"}</code></div>
    <div class="launcher-build-reality-sync">Last refresh reason: ${refreshReason}</div>
    <div class="launcher-build-reality-sync">Localhost mirror: ${mirrorStatus} · ${restartLabel}</div>
  `;
}

async function hydrateLauncherBuildProof() {
  const requestedSourceMarker = launcherRuntimeFingerprint.fingerprint || null;
  let builtMarker = null;
  let buildTimestamp = null;
  let servedMarker = null;
  let servedBuildTimestamp = null;

  try {
    const buildResponse = await fetch("./apps/stephanos/dist/stephanos-build.json", { cache: "no-store" });
    if (buildResponse.ok) {
      const buildMetadata = await buildResponse.json();
      builtMarker = buildMetadata?.runtimeMarker || null;
      buildTimestamp = buildMetadata?.buildTimestamp || null;
      launcherRuntimeFingerprint.commitHash = buildMetadata?.gitCommit || launcherRuntimeFingerprint.commitHash;
      launcherRuntimeFingerprint.buildTimestamp = buildTimestamp || launcherRuntimeFingerprint.buildTimestamp;
      launcherRuntimeFingerprint.fingerprint = builtMarker || launcherRuntimeFingerprint.fingerprint;
      renderLauncherRuntimeFingerprint();
      renderIgnitionModeBanner();
    }
  } catch {
    // no-op
  }

  try {
    const healthResponse = await fetch("./__stephanos/health", { cache: "no-store" });
    if (healthResponse.ok) {
      const healthPayload = await healthResponse.json();
      servedMarker = healthPayload?.runtimeMarker || null;
      servedBuildTimestamp = healthPayload?.buildTimestamp || null;
      buildTruthSignals.ignitionRestartSupported = healthPayload?.ignitionRestart?.supported === true;
      buildTruthSignals.lastRestartRequestAt = healthPayload?.ignitionRestart?.lastRequestedAt || buildTruthSignals.lastRestartRequestAt;
      buildTruthSignals.lastRestartResult = healthPayload?.ignitionRestart?.lastResult || buildTruthSignals.lastRestartResult;
    }
  } catch {
    // no-op
  }
  try {
    const sourceTruthResponse = await fetch("./__stephanos/source-truth", { cache: "no-store" });
    if (sourceTruthResponse.ok) {
      const sourceTruthPayload = await sourceTruthResponse.json();
      if (typeof sourceTruthPayload?.sourceTruthAvailable === "boolean") {
        buildTruthSignals.servedSourceTruthAvailable = sourceTruthPayload.sourceTruthAvailable;
      } else {
        buildTruthSignals.servedSourceTruthAvailable = true;
      }
      if (typeof sourceTruthPayload?.sourceDistParityOk === "boolean") {
        buildTruthSignals.sourceDistParityOk = sourceTruthPayload.sourceDistParityOk;
      }
    }
  } catch {
    // no-op
  }

  console.info("[Launcher Build Truth]", {
    requestedSourceMarker,
    builtMarker,
    servedMarker,
    buildTimestamp,
    servedBuildTimestamp,
    processReuseGuard: servedMarker && builtMarker ? servedMarker === builtMarker : null,
  });
  renderLauncherBuildProof({
    requestedSourceMarker,
    builtMarker,
    servedMarker,
    buildTimestamp,
    servedBuildTimestamp,
    realitySync: realitySyncState,
  });
  const paritySnapshot = createBuildParitySnapshot({
    requestedSourceMarker,
    builtMarker,
    servedMarker,
    buildTimestamp,
    servedBuildTimestamp,
    servedSourceTruthAvailable: buildTruthSignals.servedSourceTruthAvailable,
    sourceDistParityOk: buildTruthSignals.sourceDistParityOk,
    ignitionRestartSupported: buildTruthSignals.ignitionRestartSupported,
    realitySyncEnabled: realitySyncState.enabled,
  });
  Object.assign(buildTruthSignals, paritySnapshot);
  const displayedMarker = servedMarker || builtMarker || requestedSourceMarker || "";
  const displayedTimestamp = servedBuildTimestamp || buildTimestamp || "";
  realitySyncController.updateDisplayedTruth({ marker: displayedMarker, timestamp: displayedTimestamp });
  updateTruthPanel({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
}

window.openSystemPanel = function() {};

function hardenPanelStackContainer(container = document.getElementById("stephanos-panel-stack")) {
  if (!container?.style) {
    return null;
  }

  container.style.position = "fixed";
  container.style.inset = "0";
  container.style.pointerEvents = "none";
  container.style.zIndex = "4500";
  return container;
}

function formatLayerNode(node) {
  if (!node) {
    return "null";
  }

  const id = node.id ? `#${node.id}` : "";
  const className = typeof node.className === "string" && node.className.trim().length > 0
    ? `.${node.className.trim().replace(/\s+/g, ".")}`
    : "";
  return `${node.tagName?.toLowerCase?.() || "node"}${id}${className}`;
}

window.inspectLauncherHitTesting = function inspectLauncherHitTesting({ tileIndex = 0 } = {}) {
  const registry = document.getElementById("project-registry");
  const tiles = Array.from(registry?.querySelectorAll?.(".app-tile") || []);
  const safeIndex = Number.isFinite(Number(tileIndex))
    ? Math.max(0, Math.min(tiles.length - 1, Number(tileIndex)))
    : 0;
  const tile = tiles[safeIndex] || null;
  const panelStack = hardenPanelStackContainer();
  const surfaceIds = [
    "project-registry",
    "stephanos-panel-stack",
    "stephanos-layout",
    "launcher-diagnostics-panel",
    "launcher-build-proof",
    "system-panel-popup",
  ];

  const targetRect = tile?.getBoundingClientRect?.() || null;
  const centerPoint = targetRect
    ? {
      x: targetRect.left + (targetRect.width / 2),
      y: targetRect.top + (targetRect.height / 2),
    }
    : null;
  const hitElement = centerPoint ? document.elementFromPoint(centerPoint.x, centerPoint.y) : null;

  const summarizeNode = (node) => {
    if (!node) {
      return null;
    }
    const rect = node.getBoundingClientRect?.() || null;
    const computed = globalThis.getComputedStyle?.(node);
    return {
      selector: formatLayerNode(node),
      rect: rect
        ? {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
        }
        : null,
      computedStyle: {
        pointerEvents: computed?.pointerEvents || node.style?.pointerEvents || "",
        position: computed?.position || node.style?.position || "",
        zIndex: computed?.zIndex || node.style?.zIndex || "",
      },
    };
  };

  const surfaceSummaries = surfaceIds
    .map((id) => ({ id, element: document.getElementById(id) }))
    .filter((entry) => entry.element)
    .map((entry) => ({
      id: entry.id,
      ...summarizeNode(entry.element),
    }));

  const bodyOrder = Array.from(document.body?.children || []).map((node, index) => {
    const computed = globalThis.getComputedStyle?.(node);
    return {
      index,
      selector: formatLayerNode(node),
      pointerEvents: computed?.pointerEvents || node.style?.pointerEvents || "",
      position: computed?.position || node.style?.position || "",
      zIndex: computed?.zIndex || node.style?.zIndex || "",
    };
  });

  const report = {
    tileIndex: safeIndex,
    tileCount: tiles.length,
    targetPoint: centerPoint,
    hitElement: summarizeNode(hitElement),
    registry: summarizeNode(registry),
    tile: summarizeNode(tile),
    panelStack: summarizeNode(panelStack),
    surfaces: surfaceSummaries,
    bodyOrder,
  };

  console.groupCollapsed?.(`[Launcher Hit-Test] tile ${safeIndex}/${Math.max(tiles.length - 1, 0)}`);
  console.log?.("Launcher hit-test report:", report);
  console.table?.(bodyOrder);
  console.groupEnd?.();
  return report;
};

function resolveWorkspacePaneLabel(panelId = "") {
  if (panelId === "stephanos-build-panel") return "Build Proof";
  if (panelId === "stephanos-laws-panel") return "Laws";
  return panelId;
}

window.setPanelState = function(panelId, enabled, options = {}) {
  const normalizedEnabled = enabled === true;
  const persist = options?.persist !== false;
  const panelLabel = resolveWorkspacePaneLabel(panelId);
  const panel = document.getElementById(panelId);
  const container = hardenPanelStackContainer();

  if (persist) {
    const currentMemory = readPersistedStephanosSessionMemory();
    persistStephanosSessionMemory({
      ...currentMemory,
      session: {
        ...currentMemory.session,
        ui: {
          ...currentMemory.session.ui,
          uiLayout: {
            ...(currentMemory.session.ui?.uiLayout || {}),
            [panelId]: normalizedEnabled,
          },
        },
      },
    });
    console.info(
      normalizedEnabled
        ? "[WORKSPACE] persisted open action for pane"
        : "[WORKSPACE] persisted close action for pane",
      { paneId: panelId, panelLabel },
    );
  }

  if (!panel) {
    if (container) {
      const anyVisible = Array.from(container.children).some((p) => p.style.display !== "none");
      container.style.display = anyVisible ? "block" : "none";
    }
    return;
  }

  panel.style.display = normalizedEnabled ? "block" : "none";

  if (!container) return;

  const anyVisible = Array.from(container.children).some((p) => p.style.display !== "none");

  container.style.display = anyVisible ? "block" : "none";
};

function initializeStephanosOperatorPanels(uiRenderer) {
  if (!uiRenderer || typeof uiRenderer.createPanel !== "function") {
    return;
  }

  const lawsPanel = uiRenderer.createPanel("stephanos-laws-panel", "Laws of Stephanos");
  const lawsMount = document.getElementById("stephanos-laws-mount");
  if (lawsPanel && lawsMount && lawsMount.parentNode !== lawsPanel) {
    lawsPanel.appendChild(lawsMount);
  }

  const buildPanel = uiRenderer.createPanel("stephanos-build-panel", "Build Proof");
  const buildProofNode = document.getElementById("launcher-build-proof");
  if (buildPanel && buildProofNode && buildProofNode.parentNode !== buildPanel) {
    buildPanel.appendChild(buildProofNode);
  }
}

function restoreOperatorPanelVisibility(persistedLayout = {}) {
  const restorablePanels = getSystemPanelRestorablePanelIds();

  restorablePanels.forEach((panelId) => {
    const hasPersisted = Object.prototype.hasOwnProperty.call(persistedLayout, panelId);
    const persisted = persistedLayout[panelId];
    const defaultEnabled = isSystemPanelDefaultEnabled(panelId);
    const enabled = hasPersisted && typeof persisted === "boolean"
      ? persisted
      : defaultEnabled;
    if (hasPersisted && typeof persisted !== "boolean") {
      console.warn("[WORKSPACE] invalid visibility state recovered to safe default", {
        paneId: panelId,
        persistedValue: persisted,
        fallbackOpen: defaultEnabled,
      });
    } else if (hasPersisted) {
      const panelLabel = resolveWorkspacePaneLabel(panelId);
      if (panelId === "stephanos-build-panel") {
        console.info(`[WORKSPACE] restored Build Proof visibility=${String(persisted)}`);
      }
      if (panelId === "stephanos-laws-panel") {
        console.info(`[WORKSPACE] restored Laws visibility=${String(persisted)}`);
      }
      console.info("[WORKSPACE] restored pane visibility state from session memory", {
        paneId: panelId,
        panelLabel,
        restoredOpen: persisted,
      });
    } else {
      const panelLabel = resolveWorkspacePaneLabel(panelId);
      if (panelId === "stephanos-build-panel") {
        console.info("[WORKSPACE] applied default visibility for Build Proof (no prior state)", { defaultOpen: defaultEnabled });
      }
      if (panelId === "stephanos-laws-panel") {
        console.info("[WORKSPACE] applied default visibility for Laws (no prior state)", { defaultOpen: defaultEnabled });
      }
      console.info("[WORKSPACE] applying default visibility for pane with no persisted state", {
        paneId: panelId,
        panelLabel,
        defaultOpen: defaultEnabled,
      });
    }
    window.setPanelState(panelId, enabled, { persist: false, reason: hasPersisted ? "restore" : "default" });
  });
  console.info("[WORKSPACE] build/version refresh preserved workspace visibility state", {
    paneIds: restorablePanels,
  });
}

window.getStephanosMirrorStatus = function getStephanosMirrorStatus() {
  return {
    localhostMirrorDrift: buildTruthSignals.localhostMirrorDrift === true,
    ignitionRestartRequired: buildTruthSignals.ignitionRestartRequired === true,
    ignitionRestartSupported: buildTruthSignals.ignitionRestartSupported === true,
    lastRestartRequestAt: buildTruthSignals.lastRestartRequestAt || "",
    lastRestartResult: buildTruthSignals.lastRestartResult || "none",
  };
};

window.runRealitySyncCheck = async function runRealitySyncCheck() {
  await realitySyncController.checkNow({ reason: "system-panel-manual-check" });
  await hydrateLauncherBuildProof();
  updateTruthPanel({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
  return realitySyncController.getState();
};

window.requestStephanosIgnitionRestart = async function requestStephanosIgnitionRestart({ source = "operator" } = {}) {
  if (!buildTruthSignals.ignitionRestartSupported) {
    return { ok: false, message: "restart endpoint unavailable" };
  }
  try {
    const response = await fetch("./__stephanos/restart", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source,
        reason: "localhost-mirror-drift",
      }),
    });
    if (!response.ok) {
      buildTruthSignals.lastRestartResult = `failed:${response.status}`;
      return { ok: false, message: `restart endpoint returned ${response.status}` };
    }
    const payload = await response.json();
    buildTruthSignals.lastRestartRequestAt = payload?.requestedAt || new Date().toISOString();
    buildTruthSignals.lastRestartResult = payload?.accepted ? "accepted" : "rejected";
    if (payload?.accepted) {
      const statusNode = document.getElementById("system-status-text");
      if (statusNode) {
        statusNode.textContent = "Ignition restart requested; waiting for fresh runtime marker…";
      }
      globalThis.setTimeout(() => {
        globalThis.location?.reload?.();
      }, 1500);
    }
    updateTruthPanel({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
    return { ok: payload?.accepted === true, message: payload?.message || "restart request sent" };
  } catch (error) {
    buildTruthSignals.lastRestartResult = "failed:network";
    return { ok: false, message: error?.message || "restart request failed" };
  }
};

function log(message) {
  const consoleDiv = document.getElementById("dev-console");
  if (!consoleDiv) return;

  const line = document.createElement("div");
  line.textContent = message;
  consoleDiv.appendChild(line);
}

let developerMode = false;
const moduleFailureEvents = [];
let latestTruthSnapshot = null;
const buildTruthSignals = {
  requestedSourceMarker: null,
  builtMarker: null,
  servedMarker: null,
  buildTimestamp: null,
  servedBuildTimestamp: null,
  servedSourceTruthAvailable: false,
  servedDistTruthAvailable: false,
  sourceDistParityOk: null,
  localhostMirrorDrift: false,
  ignitionRestartRequired: false,
  ignitionRestartSupported: false,
  lastRestartRequestAt: "",
  lastRestartResult: "none",
};
const initialUiLayout = readPersistedStephanosSessionMemory()?.session?.ui?.uiLayout || {};
function resolveLauncherSurfacePreference(layout, key, defaultVisible) {
  const hasPersisted = Object.prototype.hasOwnProperty.call(layout, key);
  if (hasPersisted && typeof layout[key] === "boolean") {
    if (layout[key] === false) {
      console.info("[WORKSPACE] persisted false respected for surface", { surfaceId: key });
    }
    return layout[key];
  }
  if (hasPersisted) {
    console.warn("[WORKSPACE] invalid surface visibility state recovered to default", {
      surfaceId: key,
      persistedValue: layout[key],
      fallbackOpen: defaultVisible,
    });
  } else {
    console.info("[WORKSPACE] default applied (no persisted state)", {
      surfaceId: key,
      defaultOpen: defaultVisible,
    });
  }
  return defaultVisible;
}
const launcherSurfaceVisibility = {
  runtimeDiagnosticsVisible: resolveLauncherSurfacePreference(
    initialUiLayout,
    "runtimeDiagnosticsVisible",
    launcherDiagnostics.enabled === true,
  ),
  launcherRuntimeFingerprintVisible: resolveLauncherSurfacePreference(
    initialUiLayout,
    "launcherRuntimeFingerprintVisible",
    launcherDiagnostics.enabled === true,
  ),
  truthPanelVisible: resolveLauncherSurfacePreference(initialUiLayout, "truthPanelVisible", false),
};

const realitySyncState = {
  enabled: initialUiLayout.realitySyncEnabled !== false,
  displayedMarker: "",
  displayedTimestamp: "",
  latestMarker: "",
  latestTimestamp: "",
  latestSource: "unavailable",
  isStale: false,
  refreshPending: false,
  lastRefreshReason: "",
  lastRefreshAt: "",
  attemptsForCurrentMarker: 0,
};

const realitySyncController = createRealitySyncController({
  enabled: realitySyncState.enabled,
  onStateChange(nextState) {
    Object.assign(realitySyncState, nextState);
    renderLauncherBuildProof({
      requestedSourceMarker: buildTruthSignals.requestedSourceMarker,
      builtMarker: buildTruthSignals.builtMarker,
      servedMarker: buildTruthSignals.servedMarker,
      buildTimestamp: buildTruthSignals.buildTimestamp,
      servedBuildTimestamp: buildTruthSignals.servedBuildTimestamp,
      realitySync: realitySyncState,
    });
    updateTruthPanel({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
  },
  onRefreshRequest(nextState) {
    Object.assign(realitySyncState, nextState);
    console.info("[Reality Sync] New truth detected. Syncing launcher reality.", nextState);
    const status = document.getElementById("system-status-text");
    if (status) {
      status.textContent = "New build detected. Syncing reality…";
    }
    globalThis.setTimeout(() => {
      globalThis.location?.reload?.();
    }, 900);
  },
});

function installLauncherInputHitTestDiagnostics(windowRef = globalThis.window, documentRef = globalThis.document) {
  if (!launcherDiagnostics.enabled || !windowRef?.addEventListener || !documentRef) {
    return () => {};
  }

  const onPointerDownCapture = (event) => {
    const registry = documentRef.getElementById("project-registry");
    if (!registry || !event?.target) {
      return;
    }

    const inRegistry = typeof event.target.closest === "function"
      ? event.target.closest("#project-registry")
      : null;
    if (!inRegistry) {
      return;
    }

    const tile = typeof event.target.closest === "function"
      ? event.target.closest(".app-tile")
      : null;
    const hitNode = Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
      ? documentRef.elementFromPoint?.(event.clientX, event.clientY)
      : null;
    const hitTag = String(hitNode?.tagName || "").toLowerCase();
    const hitId = hitNode?.id ? `#${hitNode.id}` : "";
    const hitClass = typeof hitNode?.className === "string" && hitNode.className.trim()
      ? `.${hitNode.className.trim().replace(/\s+/g, ".")}`
      : "";

    console.info("[Stephanos][HitTest]", {
      phase: "pointerdown-capture",
      clientX: event.clientX,
      clientY: event.clientY,
      targetTag: String(event.target?.tagName || "").toLowerCase(),
      targetId: event.target?.id || "",
      targetClassName: event.target?.className || "",
      tileMatched: Boolean(tile),
      tileTitle: tile?.querySelector?.("div:nth-child(2)")?.textContent?.trim?.() || "",
      tileHasOnClick: typeof tile?.onclick === "function",
      topHitElement: `${hitTag}${hitId}${hitClass}`,
      defaultPrevented: event.defaultPrevented === true,
    });
  };

  const onClickCapture = (event) => {
    const registry = documentRef.getElementById("project-registry");
    if (!registry || !event?.target) {
      return;
    }

    const inRegistry = typeof event.target.closest === "function"
      ? event.target.closest("#project-registry")
      : null;
    if (!inRegistry) {
      return;
    }

    const tile = typeof event.target.closest === "function"
      ? event.target.closest(".app-tile")
      : null;

    console.info("[Stephanos][TileInput]", {
      phase: "click-capture",
      targetTag: String(event.target?.tagName || "").toLowerCase(),
      targetId: event.target?.id || "",
      targetClassName: event.target?.className || "",
      tileMatched: Boolean(tile),
      tileHasOnClick: typeof tile?.onclick === "function",
      bubbles: event.bubbles === true,
      cancelable: event.cancelable === true,
      defaultPrevented: event.defaultPrevented === true,
    });
  };

  windowRef.addEventListener("pointerdown", onPointerDownCapture, true);
  windowRef.addEventListener("click", onClickCapture, true);

  return () => {
    windowRef.removeEventListener("pointerdown", onPointerDownCapture, true);
    windowRef.removeEventListener("click", onClickCapture, true);
  };
}

window.setRealitySyncEnabled = function setRealitySyncEnabled(enabled) {
  const currentMemory = readPersistedStephanosSessionMemory();
  const normalizedEnabled = enabled === true;
  persistStephanosSessionMemory({
    ...currentMemory,
    session: {
      ...currentMemory.session,
      ui: {
        ...currentMemory.session.ui,
        uiLayout: {
          ...(currentMemory.session.ui?.uiLayout || {}),
          realitySyncEnabled: normalizedEnabled,
        },
      },
    },
  });
  realitySyncController.setEnabled(normalizedEnabled);
  if (normalizedEnabled) {
    void realitySyncController.checkNow({ reason: "toggle-enabled" });
  }
};

function getRuntimeProjects(context = {}) {
  const stateProjects = context?.systemState?.get?.("projects");
  if (Array.isArray(stateProjects) && stateProjects.length > 0) {
    return stateProjects;
  }

  return Array.isArray(context?.projects) ? context.projects : [];
}




function applyDeveloperModeVisibility() {
  const display = developerMode ? "block" : "none";
  const developerElements = [
    "developer-console-title",
    "dev-console",
    "system-diagnostics-panel",
    "module-installer-panel",
    "event-monitor-panel"
  ];

  for (const elementId of developerElements) {
    const element = document.getElementById(elementId);
    if (element) {
      element.style.display = display;
    }
  }

  window.dispatchEvent(new CustomEvent("stephanos:developer-mode-changed", {
    detail: {
      enabled: developerMode
    }
  }));
}

async function reloadStephanos() {
  if (window.__stephanosRuntime?.disposeHealthMonitor) {
    window.__stephanosRuntime.disposeHealthMonitor();
  }

  if (window.__stephanosRuntime?.disposeModules) {
    await window.__stephanosRuntime.disposeModules(window.__stephanosRuntime.context);
  }

  realitySyncController.dispose();
  window.location.reload();
}

function exitStephanos() {
  if (window.__stephanosRuntime?.disposeHealthMonitor) {
    window.__stephanosRuntime.disposeHealthMonitor();
  }

  realitySyncController.dispose();
  window.location.href = "/";
}

function toggleDeveloperMode() {
  developerMode = !developerMode;
  applyDeveloperModeVisibility();
}

function isDeveloperModeEnabled() {
  return developerMode;
}


function updateRuntimeDiagnostics({ projects = [], workspace = null } = {}) {
  if (!launcherSurfaceVisibility.runtimeDiagnosticsVisible) {
    return;
  }

  ensureLauncherDiagnosticsMount();
  const summaryNode = document.getElementById("runtime-diagnostics-summary");
  const compactNode = document.getElementById("runtime-diagnostics-compact");
  const jsonNode = document.getElementById("runtime-diagnostics-json");

  if (!summaryNode || !jsonNode) {
    return;
  }

  const runtimeMode = resolveLauncherRuntimeMode();
  const activeHint = getActiveTileContextHint() || null;
  const registrySnapshots = getAllTileContextSnapshots();
  const loadedTileIds = projects
    .map((project) => String(project?.folder || project?.id || project?.name || '').trim().toLowerCase())
    .filter(Boolean);
  const activeTileId = activeHint?.tileId || String(workspace?.activeProjectKey || '').trim() || null;

  const diagnostics = {
    checkedAt: new Date().toISOString(),
    runtimeFingerprint: launcherRuntimeFingerprint,
    runtimeMode: runtimeMode.mode,
    shellSource: runtimeMode.shellSource,
    launcherOrigin: runtimeMode.origin || globalThis.location?.origin || '',
    loadedTileIds,
    activeTileId,
    tileContextRegistryPopulated: registrySnapshots.length > 0,
    tileContextRegistryTileIds: registrySnapshots.map((snapshot) => snapshot.tileId),
    startupLaunchAudit: getStartupDiagnosticsSnapshot(),
    moduleFailures: moduleFailureEvents.slice(-5),
  };

  const moduleFailureSuffix = diagnostics.moduleFailures.length > 0 ? ` · Module failures: ${diagnostics.moduleFailures.length}` : '';
  const summaryText = `Mode: ${diagnostics.runtimeMode} · Active tile: ${diagnostics.activeTileId || 'none'} · Loaded tiles: ${diagnostics.loadedTileIds.length}${moduleFailureSuffix}`;
  summaryNode.textContent = summaryText;
  if (compactNode) {
    compactNode.textContent = `Runtime status: ${summaryText}`;
  }
  jsonNode.textContent = JSON.stringify(diagnostics, null, 2);
  updateTruthPanel({ projects, workspace });
}


function renderProjectRegistryLocalFallback(projects, context) {
  const container = document.getElementById("project-registry");
  if (!container) {
    return false;
  }

  const earlyDirectOnly = context?.launcherStartupPhase?.earlyDirectOnly === true;
  const intelligence = configureIntelligenceTile(container);
  const layout = prepareLauncherTileLayout(container, intelligence.withProjects(projects), () => renderProjectRegistryLocalFallback(projects, context));
  if (layout.deferred) return container.querySelectorAll(".app-tile").length > 0;
  layout.beforeRender();
  container.innerHTML = "";
  layout.projects.forEach((project) => {
    const tile = document.createElement("div");
    tile.className = "app-tile";
    if (project === intelligence.project) {
      container.appendChild(tile);
      if (earlyDirectOnly) {
        tile.textContent = 'Intelligence · runtime startup pending';
        layout.decorateTile(tile, project, null);
      } else {
        intelligence.mount(tile);
        layout.decorateTile(tile, project, () => {
          if (context?.launcherStartupPhase?.earlyDirectOnly !== true) intelligence.open(tile);
        });
      }
      return;
    }
    const icon = project?.icon || "🧩";
    const name = project?.name || "Unnamed Project";
    tile.innerHTML = `<div style="font-size:36px;">${icon}</div><div style="margin-top:8px;">${name}</div>`;

    const launchAllowed = Boolean(project?.entry) && (!earlyDirectOnly || canDispatchEarlyDirect(project, context));
    if (earlyDirectOnly) {
      const detail = document.createElement("div");
      detail.textContent = project?.validationState === "error" ? (project.statusMessage || "Entry unavailable")
        : launchAllowed ? "Entry available · runtime validation pending" : "Runtime startup pending";
      detail.className = "app-tile-issue";
      tile.appendChild(detail);
    }
    if (!launchAllowed) {
      tile.setAttribute("aria-disabled", "true");
    }

    layout.decorateTile(tile, project, launchAllowed ? () => {
      if (context?.launcherStartupPhase?.earlyDirectOnly === true && !canDispatchEarlyDirect(project, context)) return;
      if (project.launchStrategy === 'navigate' || context?.workspace?.open) {
        launchLauncherProject(project, context, { type: 'user-click', origin: 'launcher-recovery-tile' });
      } else {
        window.location.assign(project.entry);
      }
    } : null);

    container.appendChild(tile);
  });

  layout.afterRender();

  return container.querySelectorAll(".app-tile").length > 0;
}

function hardenProjectRegistryHitTargets(container = document.getElementById("project-registry")) {
  if (!container?.children) {
    return;
  }

  Array.from(container.children).forEach((child) => {
    const className = String(child?.className || "").trim();
    const classTokens = className.length > 0 ? className.split(/\s+/) : [];
    const isTile = classTokens.includes("app-tile");
    const isClickableDiv = String(child?.tagName || "").toLowerCase() === "div" && typeof child?.onclick === "function";

    if (!isTile && isClickableDiv && child?.classList?.add) {
      child.classList.add("app-tile");
      child.style.pointerEvents = "auto";
      return;
    }

    if (isTile) {
      child.style.pointerEvents = "auto";
      return;
    }

    child.style.pointerEvents = "none";
    child.dataset.launcherHitShield = "true";
  });
}

function showEarlyDirectLauncher(projects, { failed = false, startupPhase = null } = {}) {
  const registry = document.getElementById("project-registry");
  const boot = document.getElementById("boot-screen");
  if (!registry?.parentNode || !boot) return false;
  const admittedIds = new Set(projects.filter(project => canDispatchEarlyDirect(project, {
    projects, launcherStartupPhase: startupPhase,
  })).map(project => project.id));
  const hasAdmittedTile = Array.from(registry.querySelectorAll(".app-tile")).some(tile =>
    admittedIds.has(tile.dataset.tileId) && tile.getAttribute("aria-disabled") === "false" && typeof tile.onclick === "function");
  let notice = document.getElementById("launcher-startup-pending");
  if (!notice) {
    notice = document.createElement("p");
    notice.id = "launcher-startup-pending";
    notice.setAttribute("role", "status");
    registry.parentNode.insertBefore(notice, registry);
  }
  notice.textContent = failed
    ? (hasAdmittedTile ? "Advanced startup did not complete. Direct navigation only; workspace tiles are unavailable." : "Advanced startup did not complete. Workspace tiles are unavailable.")
    : "Runtime validation pending. Direct navigation only; workspace tiles await startup.";
  // A rendered, admitted direct card is a prerequisite to early reveal. Not an
  // interaction proof, not browser paint, and not backend/advanced readiness.
  if (hasAdmittedTile && boot.style.display !== "none") {
    boot.style.display = "none";
    recordStartupRenderStage({
      stage: "launcher-early-direct-gate-released",
      sourceModule: "main.js",
      sourceFunction: "showEarlyDirectLauncher",
      status: "info",
      details: { directEntryGateReleased: true, interactionProven: false, advancedReady: false },
    });
  }
  return hasAdmittedTile;
}

function renderTileFirstLauncher(projects, context) {
  configureIntelligenceTile(document.getElementById("project-registry"));
  renderLauncherProjectRegistry(projects, context, { enableSecondaryStatusSurfaces: false });

  const container = document.getElementById("project-registry");
  hardenProjectRegistryHitTargets(container);

  // Inject learning status and memory insights (up-the-stack visibility)
  if (typeof startLearningStatusUpdates === 'function') {
    startLearningStatusUpdates();
  }
  if (typeof startMemoryUpdates === 'function') {
    startMemoryUpdates();
  }

  // DELUXE EDITION: Unified Intelligence Dashboard
  if (typeof startUnifiedIntelligenceUpdates === 'function') {
    startUnifiedIntelligenceUpdates();
  }

  const tileCount = container?.querySelectorAll(".app-tile").length || 0;
  const expectedMinimum = Array.isArray(projects) && projects.length > 0 ? 1 : 0;

  if (tileCount >= expectedMinimum) {
    return;
  }

  console.warn("[Launcher Recovery] Shared command-deck renderer did not produce visible tiles; using local fallback renderer.", {
    tileCount,
    projects: Array.isArray(projects) ? projects.length : 0,
  });
  renderProjectRegistryLocalFallback(projects, context);
  hardenProjectRegistryHitTargets(container);
}

function startStephanosHealthMonitor(projects, context) {
  const foregroundIntervalMs = 30_000;
  let inFlight = false;
  let stopped = false;

  const monitor = async ({ force = false } = {}) => {
    if (stopped || inFlight) {
      return;
    }
    if (!force && (document.visibilityState === "hidden" || !document.hasFocus())) {
      return;
    }

    inFlight = true;
    try {
      await validateApps(projects, context);
    } catch (error) {
      console.warn("Stephanos app health monitor failed.", error);
    } finally {
      inFlight = false;
    }
  };

  const intervalId = window.setInterval(() => {
    void monitor();
  }, foregroundIntervalMs);
  const handleFocus = () => {
    void monitor({ force: true });
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      void monitor({ force: true });
    }
  };

  window.addEventListener("focus", handleFocus);
  document.addEventListener("visibilitychange", handleVisibilityChange);

  return () => {
    stopped = true;
    window.clearInterval(intervalId);
    window.removeEventListener("focus", handleFocus);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  };
}

async function startStephanos() {
  ensureLauncherDiagnosticsMount();
  applyLauncherSurfaceVisibility();
  const versionMeta = document.querySelector('meta[name="stephanos-version"]');
  if (versionMeta) {
    const version = versionMeta.getAttribute("content");
    const title = document.getElementById("boot-title");

    if (title) {
      title.textContent = "Stephanos OS v" + version;
    }
  }

  log("Stephanos OS starting...");

  const eventBus = createEventBus();
  eventBus.on("module:failed", (payload = {}) => {
    const failureRecord = {
      occurredAt: new Date().toISOString(),
      moduleId: payload?.id || payload?.path || "unknown",
      modulePath: payload?.path || "unknown",
      reason: payload?.reason || "Unknown module failure",
      launcherCritical: payload?.launcherCritical === true,
      lawId: payload?.lawId || STEPHANOS_LAW_IDS.UNIVERSAL_ENTRY,
    };
    moduleFailureEvents.push(failureRecord);

    const launcherCriticalLabel = failureRecord.launcherCritical ? "launcher-critical" : "non-critical";
    console.error(`[Launcher Module Failure] ${failureRecord.modulePath} (${launcherCriticalLabel})`, failureRecord);
    if (failureRecord.launcherCritical) {
      console.error(`[Launcher Module Failure] [LAW:${failureRecord.lawId}] Module-load failure detected. This is not an "empty app registry" condition.`);
      log(`❌ Launcher module failed (${failureRecord.modulePath}); tiles may be degraded.`);
      const status = document.getElementById("system-status-text");
      if (status) {
        status.textContent = `Launcher degraded: module load failed (${failureRecord.modulePath})`;
      }
    } else {
      log(`⚠ Module failed to load: ${failureRecord.modulePath}`);
    }
    updateRuntimeDiagnostics({ projects: getRuntimeProjects(window.__stephanosRuntime?.context || {}), workspace: window.__stephanosRuntime?.context?.workspace || null });
  });
  eventBus.on("app:diagnostic", (payload) => {
    if (payload?.message) {
      log(`ℹ ${payload.message}`);
    }
  });

  startupTimingObservation.observe("discoveryStartedAtMs");
  const { apps: projects, validationReport } = await discoverApps({ eventBus });
  startupTimingObservation.observe("discoveryFinishedAtMs");
  updateRuntimeDiagnostics({ projects });
  const launcherStartupPhase = {
    earlyDirectOnly: true, earlyDirectNavigationInFlight: false,
    getCurrentProjects: () => projects,
  };
  bindEarlyDirectHistoryRestoration(launcherStartupPhase);
  const fallbackTileContext = {
    launcherStartupPhase,
    projects,
    workspace: {
      open(project) {
        if (project?.entry) {
          window.location.assign(project.entry);
        }
      },
    },
  };
  renderTileFirstLauncher(projects, fallbackTileContext);
  startupTimingObservation.observe("firstTileRenderAtMs");
  renderStephanosLawsPanel();
  updateTruthPanel({ projects, workspace: null });
  showEarlyDirectLauncher(projects, { startupPhase: launcherStartupPhase });

  let startupObservationMode = "FALLBACK";
  try {
    const { workspace } = await import("./system/workspace.js");
    const {
      loadModules,
      disposeModules,
      getLoadedModules,
      getRegisteredModules,
      registerModulePath,
      reloadModules,
      reloadModule,
      disableModule,
      enableModule
    } = await import("./system/module_loader.js");
    const [{ createSystemState }, { createServiceRegistry }, { createUIRenderer },
      { createTaskQueue }, { createTaskScheduler }, { createAgentRegistry },
      { createAgentRuntime }, { sampleAgent }] =
      await loadLauncherDefinitionImports({
        systemState: () => import("./system/core/system_state.js"),
        serviceRegistry: () => import("./system/core/service_registry.js"),
        uiRenderer: () => import("./system/ui_renderer.js"),
        taskQueue: () => import("./system/tasks/task_queue.js"),
        taskScheduler: () => import("./system/tasks/task_scheduler.js"),
        agentRegistry: () => import("./system/agents/agent_registry.js"),
        agentRuntime: () => import("./system/agents/agent_runtime.js"),
        sampleAgent: () => import("./system/agents/sample_agent.js"),
      });

    const systemState = createSystemState();
    systemState.set("projects", projects);
    launcherStartupPhase.getCurrentProjects = () => systemState.get("projects");
    const services = createServiceRegistry();
    const uiRenderer = createUIRenderer();
    window.resetStephanosPanelLayout = () => uiRenderer.resetPanelLayout();
    const stephanosMemory = createStephanosMemory({
      surface: "launcher-root",
      source: "launcher-runtime",
    });
    const memoryHydration = await stephanosMemory.hydrate();
    console.info("[AI CONTINUITY] memory-hydrated", {
      sourceUsedOnLoad: memoryHydration?.source || "unknown",
      hydrationCompleted: memoryHydration?.hydrationCompleted === true,
      fallbackReason: memoryHydration?.fallbackReason || "",
      stateClass: "shared-durable-truth",
      diagnostics: stephanosMemory.getDiagnostics?.() || null,
    });
    const stephanosMemoryGateway = createStephanosMemoryGateway(stephanosMemory, {
      namespace: "continuity",
      source: "launcher-continuity-gateway",
    });
    const stephanosContinuity = createStephanosContinuityService({
      eventBus,
      memoryGateway: stephanosMemoryGateway,
      initialState: {
        session: {
          continuityId: `launcher-${Date.now()}`,
          surfaceMode: "launcher-root",
          routeKind: "launcher",
        },
        environment: {
          activeSurface: "launcher-root",
        },
        workspace: {
          activeWorkspace: "launcher",
        },
      },
      persistEventNames: [
        "tile.opened",
        "tile.closed",
        "tile.result",
        "workspace:opened",
        "workspace:closed",
        "truth.warning",
        "truth.contradiction",
        "law.warning",
        "ai.intent.received",
        "ai.decision.made",
      ],
    });
    const executionLoopState = {
      sharedMemorySource: memoryHydration?.source || 'unknown',
      memoryHydrationState: memoryHydration?.hydrationState || 'unknown',
      aiContinuityState: 'context-ready',
      tileIntegrationState: 'partial',
      eventCount: 0,
      lastEventAt: '',
    };
    function publishTileEventToLoop(tileEvent = {}) {
      const tileId = String(tileEvent.tileId || '').trim();
      if (!tileId) {
        return {
          ok: false,
          reason: 'tile-id-required',
        };
      }

      const summary = String(tileEvent.summary || `${tileId} action`).trim();
      executionLoopState.eventCount += 1;
      executionLoopState.lastEventAt = new Date().toISOString();
      executionLoopState.tileIntegrationState = 'linked';
      stephanosContinuity.pushEvent({
        name: 'tile.execution',
        summary,
        source: String(tileEvent.source || 'tile-runtime').trim(),
      });
      stephanosMemoryGateway.persistTypedRecord({
        id: `tile-event-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'tile.result',
        summary,
        payload: {
          tileId,
          tileTitle: String(tileEvent.tileTitle || tileId).trim(),
          action: String(tileEvent.action || 'unknown').trim(),
          result: tileEvent.result && typeof tileEvent.result === 'object' ? tileEvent.result : {},
          tags: Array.isArray(tileEvent.tags) ? tileEvent.tags : [],
        },
        tags: ['tile.link', `tile.${tileId}`],
      });
      console.info('[EXECUTION LOOP]', 'tile-event-persisted', {
        tileId,
        action: tileEvent.action || 'unknown',
      });
      return { ok: true };
    }
    function getExecutionLoopStatus() {
      return {
        sharedMemorySource: executionLoopState.sharedMemorySource,
        memoryHydrationState: executionLoopState.memoryHydrationState,
        aiContinuityState: executionLoopState.aiContinuityState,
        tileIntegrationState: executionLoopState.tileIntegrationState,
        eventCount: executionLoopState.eventCount,
        lastEventAt: executionLoopState.lastEventAt,
      };
    }
    const taskQueue = createTaskQueue();

    initializeStephanosOperatorPanels(uiRenderer);
    services.registerService("ui", uiRenderer);
    services.registerService("taskQueue", taskQueue);
    services.registerService("stephanosMemory", stephanosMemory);
    services.registerService("stephanosMemoryGateway", stephanosMemoryGateway);
    services.registerService("stephanosContinuity", stephanosContinuity);
    window.stephanosMemory = stephanosMemory;
    window.stephanosContinuity = stephanosContinuity;
    window.stephanosEvents = eventBus;
    window.StephanosExecutionLoop = {
      publishTileEvent: publishTileEventToLoop,
      getStatus: getExecutionLoopStatus,
    };

    window.addEventListener('message', (event) => {
      const message = event?.data;
      if (!message || message.type !== 'stephanos:tile-execution-event') {
        return;
      }
      publishTileEventToLoop(message.payload || {});
    });

    const agentRegistry = createAgentRegistry();
    services.registerService("agentRegistry", agentRegistry);

    const context = {
      launcherStartupPhase,
      eventBus,
      systemState,
      services,
      activeModules: {},
      workspace,
      projects
    };
    renderTileFirstLauncher(projects, context);
    renderStephanosLawsPanel();

    systemState.set("appValidationReport", validationReport);

    log(
      `App discovery: ${validationReport.loaded} apps loaded, ${validationReport.invalid} app${validationReport.invalid === 1 ? "" : "s"} with errors`
    );

    validationReport.issues.forEach((issue) => {
      log(`⚠ ${issue}`);
    });

    createSelfHealingService(context);

    const validationContext = { eventBus, systemState };
    const validationResults = await validateApps(projects, validationContext);

    eventBus.on("app:revalidate_requested", async (payload) => {
      if (payload?.appId) {
        log(`ℹ revalidating ${payload.appId}: ${payload.reason || "manual request"}`);
      }

      try {
        await validateApps(projects, validationContext);
        updateRuntimeDiagnostics({ projects, workspace });
        renderTileFirstLauncher(getRuntimeProjects(context), context);
      } catch (error) {
        console.warn("Stephanos revalidation failed.", error);
      }
    });

    for (const result of validationResults) {
      console.warn("App Validator:", result.app);

      result.issues.forEach(issue => {
        console.warn(" - " + issue);
      });
    }

    const agentRuntime = createAgentRuntime(context);
    services.registerService("agentRuntime", agentRuntime);

    const taskScheduler = createTaskScheduler(context);
    services.registerService("taskScheduler", taskScheduler);

    agentRuntime.startAgent(sampleAgent);
    agentRuntime.startAgent(assistantAgent);
    agentRuntime.startAgent(selfRepairAgent);
    agentRuntime.startAgent(appInstallerAgent);

    context.moduleLoader = {
      getLoadedModules: () => getLoadedModules(),
      reloadModule: (moduleId) => reloadModule(moduleId, context),
      disableModule: (moduleId) => disableModule(moduleId, context),
      enableModule: (moduleId) => enableModule(moduleId, context),
      getRegisteredModules: () => getRegisteredModules(),
      registerModulePath: (modulePath) => registerModulePath(modulePath),
      reloadModules: () => reloadModules(context)
    };

    console.log("modules loading");
    await loadModules(context);

    const panels = document.querySelectorAll(".stephanos-panel");

    panels.forEach(panel => {
      panel.style.display = "none";
    });

    const container = document.getElementById("stephanos-panel-stack");

    if (container) {
      container.style.display = "none";
    }

    applyDeveloperModeVisibility();
    const persistedLayout = readPersistedStephanosSessionMemory()?.session?.ui?.uiLayout || {};
    restoreOperatorPanelVisibility(persistedLayout);
    applyLauncherSurfaceVisibility();

    window.__stephanosRuntime = {
      context,
      disposeModules,
      disposeHealthMonitor: startStephanosHealthMonitor(projects, validationContext),
      disposeRealitySync: () => realitySyncController.dispose(),
    };

    window.returnToCommandDeck = function() {
      const returnDiagnostics = window.__stephanosReturnDiagnostics || {};
      returnDiagnostics['commandDeckReturn.launcher_handler_found'] = true;
      context.workspace.close(context);
      returnDiagnostics['commandDeckReturn.launcher_handler_invoked'] = true;
      returnDiagnostics['commandDeckReturn.active_tile_after'] = workspace?.activeProjectKey || '';
      returnDiagnostics['commandDeckReturn.surface_after'] = 'command-deck';
      returnDiagnostics.counters = returnDiagnostics.counters || {};
      returnDiagnostics.counters['commandDeckReturn.launcher_handler_invoked'] = Number(returnDiagnostics.counters['commandDeckReturn.launcher_handler_invoked'] || 0) + 1;
      window.__stephanosReturnDiagnostics = returnDiagnostics;
      return true;
    };

    window.addEventListener("message", (event) => {
      if (event?.data?.type !== "stephanos:return-to-command-deck") {
        return;
      }
      window.returnToCommandDeck();
    });

    eventBus.on("workspace:opened", () => {
      updateRuntimeDiagnostics({ projects: getRuntimeProjects(context), workspace });
    });

    eventBus.on("workspace:closed", () => {
      updateRuntimeDiagnostics({ projects: getRuntimeProjects(context), workspace });
      renderTileFirstLauncher(getRuntimeProjects(context), context);
    });

    window.addEventListener("storage", () => {
      updateRuntimeDiagnostics({ projects: getRuntimeProjects(context), workspace });
      renderTileFirstLauncher(getRuntimeProjects(context), context);
    });

    updateRuntimeDiagnostics({ projects: getRuntimeProjects(context), workspace });
    launcherStartupPhase.earlyDirectOnly = false;
    renderTileFirstLauncher(getRuntimeProjects(context), context);
    applyLauncherSurfaceVisibility();
    document.getElementById("launcher-startup-pending")?.remove();
    startupObservationMode = "ADVANCED";
  } catch (error) {
    launcherStartupPhase.earlyDirectOnly = true;
    console.error("Stephanos launcher advanced bootstrap failed; keeping tile landing fallback.", error);
    log("⚠ Advanced launcher services failed to initialize; direct navigation only.");
    try {
      renderTileFirstLauncher(projects, fallbackTileContext);
    } catch (fallbackError) {
      console.error("Launcher fallback refresh failed", fallbackError);
      log("⚠ Launcher fallback refresh failed.");
    }
    // Preserve the terminal fallback notice even when the refresh above failed.
    try {
      showEarlyDirectLauncher(projects, { failed: true, startupPhase: launcherStartupPhase });
    } catch (noticeError) {
      console.error("Launcher fallback notice unavailable", noticeError);
    }
  }

  const status = document.getElementById("system-status-text");
  if (status) {
    status.textContent = startupObservationMode === "ADVANCED" ? "Stephanos OS Online" : "Launcher fallback · advanced startup unavailable";
  }

  if (startupObservationMode === "ADVANCED") {
    log("System ready");
    console.log("system ready");
  } else {
    log("Launcher fallback settled");
    console.log("launcher fallback settled");
  }
  markStartupSettled();
  startupTimingObservation.observe("settledAtMs");
  if (typeof disposeStartupInteractionListeners === "function") {
    disposeStartupInteractionListeners();
  }

  const boot = document.getElementById("boot-screen");
  if (boot) {
    boot.style.display = "none";
  }
  startupTimingObservation.finish({ mode: startupObservationMode, bootHidden: boot?.style.display === "none", visible: document.visibilityState === "visible" });
  const finalStartupTiming = startupTimingObservation.snapshot();
  renderStartupTimingSummary(document.getElementById("launcher-startup-timing-summary"), finalStartupTiming);
  renderStartupTimingDataAttribute(document.getElementById("launcher-diagnostics-mount"), finalStartupTiming);
}

window.reloadStephanos = reloadStephanos;
window.exitStephanos = exitStephanos;
window.toggleDeveloperMode = toggleDeveloperMode;
window.isDeveloperModeEnabled = isDeveloperModeEnabled;

window.addEventListener("load", () => {
  ensureLauncherDiagnosticsMount();
  renderLauncherRuntimeFingerprint();
  applyLauncherSurfaceVisibility();
  if (launcherDiagnostics.enabled) {
    void hydrateLauncherBuildIdentity();
  }
  realitySyncController.init({
    displayedMarker: buildTruthSignals.servedMarker || buildTruthSignals.builtMarker || buildTruthSignals.requestedSourceMarker || "",
    displayedTimestamp: buildTruthSignals.servedBuildTimestamp || buildTruthSignals.buildTimestamp || "",
    enabled: realitySyncState.enabled,
  });
  installLauncherInputHitTestDiagnostics();
  void hydrateLauncherBuildProof();
  startStephanos();
});
