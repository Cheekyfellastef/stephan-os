import { getStartupDiagnosticsSnapshot, recordStartupLaunchTrigger, recordStartupRenderStage } from '../../shared/runtime/startupLaunchDiagnostics.mjs';
import { publishTileContextSnapshot } from '../../shared/runtime/tileContextRegistry.mjs';
import { prepareLauncherTileLayout } from '../../shared/runtime/launcherTileLayout.mjs';
import { STEPHANOS_LAW_IDS } from '../../shared/runtime/stephanosLaws.mjs';
import { withCommandDeckDestination } from '../../shared/runtime/commandDeckDestination.mjs';
import { buildStephanosTileTruthProjection } from './stephanosTileTruthProjection.mjs';
import { buildCockpitProjection, renderCockpitSummaryMarkup } from '../../shared/runtime/cockpitProjection.mjs';
import { buildMusicLandingSummaryLines } from '../../apps/music-tile/data/musicTasteSummary.js';
import { requestStephanosBackend } from '../../shared/runtime/backendClient.mjs';
import { SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE } from '../../shared/vr/spatialWorkspaceTelemetryContractV1.mjs';
import {
  buildSpatialWorkspaceTelemetryLandingLinesV1,
  projectSpatialWorkspaceTelemetryForConsumersV1,
} from '../../shared/vr/spatialWorkspaceTelemetryProjectionV1.mjs';


// Only already-existing exact manifest direct entries can launch before advanced startup.
const EARLY_DIRECT_ENTRY_BY_ID = Object.freeze({
  'control-tower': 'apps/control-tower/index.html',
  'project-dashboard': 'apps/project-dashboard/index.html',
  'youtube-discovery': 'apps/youtube-discovery/index.html',
  'vr-youtube': 'apps/vr-youtube/index.html',
  'spatial-bridge': 'apps/spatial-bridge/quest-entry.html',
  'google-home': 'apps/google-home/index.html',
});
export function canLaunchEarlyDirect(project) {
  return typeof project?.id === 'string' && project.folder === project.id
    && Object.hasOwn(EARLY_DIRECT_ENTRY_BY_ID, project.id)
    && project.entry === EARLY_DIRECT_ENTRY_BY_ID[project.id]
    && project.launchStrategy === 'navigate'
    && project.disabled === false && project.discoveryDisabled === false
    && (project.validationState === 'unknown' || project.validationState === 'healthy');
}
export function canDispatchEarlyDirect(project, context) {
  // A rendered callback may hold a previous validation projection. Recheck the
  // current discovered record before navigation, including missing/duplicate IDs.
  let authoritative;
  try {
    // The startup phase is shared with any old fallback callback. Once the
    // runtime registry exists, even an empty or invalid current result is not
    // permission to fall back to an earlier discovery array.
    if (typeof context?.launcherStartupPhase?.getCurrentProjects === 'function') {
      authoritative = context.launcherStartupPhase.getCurrentProjects();
    } else if (typeof context?.systemState?.get === 'function') {
      authoritative = context.systemState.get('projects');
    } else {
      authoritative = context?.projects;
    }
  } catch {
    return false;
  }
  const matches = Array.isArray(authoritative) ? authoritative.filter(candidate => candidate?.id === project?.id) : [];
  return canLaunchEarlyDirect(project) && matches.length === 1 && canLaunchEarlyDirect(matches[0]);
}

const CANON_MUSIC_TILE_ID = 'music-tile';
const CANON_MUSIC_TILE_ENTRY = 'apps/music-tile/index.html';
const MUSIC_TILE_ALIASES = new Set(['music', 'music tile', 'music-tile']);
// An early navigation commits its latch until this document genuinely returns
// from browser history. A synthetic or ordinary pageshow must not unlock it.
export function bindEarlyDirectHistoryRestoration(startupPhase, windowRef = globalThis.window) {
  windowRef.addEventListener('pageshow', (event) => {
    if (event.isTrusted === true && event.persisted === true) {
      startupPhase.earlyDirectNavigationInFlight = false;
    }
  });
}

const SPATIAL_TELEMETRY_TILE_IDS = new Set(['spatial-bridge', 'vr-research-lab']);
const SPATIAL_TELEMETRY_REFRESH_MS = 15_000;
let spatialTelemetryLandingProjection = projectSpatialWorkspaceTelemetryForConsumersV1();
let spatialTelemetryRefreshInFlight = null;
let spatialTelemetryRefreshTimer = null;
let spatialTelemetryLastRefreshMs = 0;
let spatialTelemetryLifecycleGeneration = 0;
let spatialTelemetryActive = false;

function telemetryProjectId(project = {}) {
  return String(project?.id || project?.folder || project?.name || '').trim().toLowerCase();
}

function spatialTelemetryLandingLines(project = {}) {
  if (!SPATIAL_TELEMETRY_TILE_IDS.has(telemetryProjectId(project))) return null;
  return buildSpatialWorkspaceTelemetryLandingLinesV1(spatialTelemetryLandingProjection);
}

async function refreshSpatialTelemetryLandingProjection(context, { force = false } = {}) {
  if (!spatialTelemetryActive) return spatialTelemetryLandingProjection;
  const now = Date.now();
  if (!force && now - spatialTelemetryLastRefreshMs < SPATIAL_TELEMETRY_REFRESH_MS) {
    return spatialTelemetryLandingProjection;
  }
  if (spatialTelemetryRefreshInFlight) return spatialTelemetryRefreshInFlight;

  const generation = spatialTelemetryLifecycleGeneration;
  const request = (async () => {
    let nextProjection;
    try {
      const response = await requestStephanosBackend({
        path: SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE,
        timeoutMs: 3500,
      });
      nextProjection = projectSpatialWorkspaceTelemetryForConsumersV1(response?.json || {});
    } catch {
      nextProjection = projectSpatialWorkspaceTelemetryForConsumersV1({
        schemaVersion: 'stephanos.spatial-workspace-telemetry-feed.v1',
        readOnly: true,
        state: 'unavailable',
      });
    }

    if (!spatialTelemetryActive || generation !== spatialTelemetryLifecycleGeneration) {
      return spatialTelemetryLandingProjection;
    }

    spatialTelemetryLandingProjection = nextProjection;
    spatialTelemetryLastRefreshMs = Date.now();
    renderProjectRegistry(getRuntimeProjects(context), context);
    return spatialTelemetryLandingProjection;
  })();

  spatialTelemetryRefreshInFlight = request;
  try {
    return await request;
  } finally {
    if (spatialTelemetryRefreshInFlight === request) spatialTelemetryRefreshInFlight = null;
  }
}

function ensureSpatialTelemetryLandingRefresh(projects, context) {
  if (!spatialTelemetryActive) return;
  const hasSpatialConsumer = (Array.isArray(projects) ? projects : [])
    .some((project) => SPATIAL_TELEMETRY_TILE_IDS.has(telemetryProjectId(project)));
  if (!hasSpatialConsumer) return;

  void refreshSpatialTelemetryLandingProjection(context);
  if (!spatialTelemetryRefreshTimer && typeof globalThis.setInterval === 'function') {
    spatialTelemetryRefreshTimer = globalThis.setInterval(() => {
      void refreshSpatialTelemetryLandingProjection(context, { force: true });
    }, SPATIAL_TELEMETRY_REFRESH_MS);
  }
}

function isMusicTileProject(project) {
  const id = String(project?.id || project?.folder || project?.name || '').trim().toLowerCase();
  return MUSIC_TILE_ALIASES.has(id);
}

function resolveMusicTileLaunchTarget(project) {
  const launchEntry = String(project?.launchEntry || '').trim();
  const runtimeEntry = String(project?.runtimeEntry || '').trim();
  const compatibilityEntry = String(project?.entry || '').trim();
  const resolved = launchEntry || runtimeEntry || compatibilityEntry || CANON_MUSIC_TILE_ENTRY;

  if (resolved !== CANON_MUSIC_TILE_ENTRY) {
    console.warn('[CommandDeck][music-tile] Canonical launcher route override applied.', {
      requested: resolved,
      canonical: CANON_MUSIC_TILE_ENTRY,
      projectId: project?.id || project?.folder || project?.name || 'unknown',
    });
  }

  return CANON_MUSIC_TILE_ENTRY;
}
function normaliseProject(project) {
  if (typeof project === 'string') {
    return {
      name: project,
      icon: '🧩',
      entry: '',
      disabled: false,
      validationIssues: [],
      dependencyState: 'ready',
      runtimeStatusModel: null,
      launchStrategy: 'workspace',
    };
  }

  return {
    id: isMusicTileProject(project) ? CANON_MUSIC_TILE_ID : (project?.id || ''),
    folder: project?.folder,
    discoveryDisabled: project?.discoveryDisabled,
    name: project?.name || 'Unnamed Project',
    icon: project?.icon || '🧩',
    entry: isMusicTileProject(project) ? CANON_MUSIC_TILE_ENTRY : (project?.entry || ''),
    disabled: Boolean(project?.disabled),
    validationState: project?.validationState || (project?.disabled ? 'error' : 'healthy'),
    statusMessage: project?.statusMessage || '',
    validationIssues: Array.isArray(project?.validationIssues) ? project.validationIssues : [],
    dependencyState: project?.dependencyState || 'ready',
    runtimeStatusModel: project?.runtimeStatusModel || null,
    launchStrategy: project?.launchStrategy || 'workspace',
    launcherEntry: project?.launcherEntry || '',
    runtimeEntry: project?.runtimeEntry || '',
    launchEntry: project?.launchEntry || '',
    buildStamp: project?.buildStamp || 'unknown',
    buildStampLabel: project?.buildStampLabel || 'Stephanos Build: unknown',
    buildMarker: project?.buildMarker || '',
    capabilities: Array.isArray(project?.capabilities) ? project.capabilities : [],
    eventsPublished: Array.isArray(project?.eventsPublished) ? project.eventsPublished : [],
    eventsConsumed: Array.isArray(project?.eventsConsumed) ? project.eventsConsumed : [],
    memoryUsage: project?.memoryUsage || 'none-declared',
    continuityParticipation: project?.continuityParticipation || 'none-declared',
    aiAddressable: project?.aiAddressable === true,
    launcherDescription: project?.launcherDescription || '',
    launcherBadges: Array.isArray(project?.launcherBadges) ? project.launcherBadges : [],
    launcherActionLabel: project?.launcherActionLabel || '',
  };
}

function resolveStephanosLaunchTarget(project) {
  const launchEntry = String(project?.launchEntry || '').trim();
  const runtimeEntry = String(project?.runtimeEntry || '').trim();
  const compatibilityEntry = String(project?.entry || '').trim();
  const launcherEntry = String(project?.launcherEntry || '').trim();

  let resolved = String(
    launchEntry
    || runtimeEntry
    || compatibilityEntry
    || ''
  ).trim();

  if (launchEntry && runtimeEntry && launcherEntry && launchEntry === launcherEntry && runtimeEntry !== launcherEntry) {
    console.warn(`[CommandDeck] [LAW:${STEPHANOS_LAW_IDS.RUNTIME_TARGET_DISTINCT}] Stephanos launchEntry matched launcher shell URL; restoring runtimeEntry as authoritative launch target.`, {
      launchEntry,
      runtimeEntry,
      launcherEntry,
      compatibilityEntry,
    });
    resolved = runtimeEntry;
  }

  if (!launchEntry && (runtimeEntry || compatibilityEntry)) {
    console.warn(`[CommandDeck] [LAW:${STEPHANOS_LAW_IDS.ENTRY_SEPARATION}] Stephanos launchEntry missing; using compatibility fallback order launchEntry -> runtimeEntry -> entry`, {
      runtimeEntry,
      entry: compatibilityEntry,
      launcherEntry,
      resolved,
    });
  }

  return resolved;
}

export function resolveMusicTileLaunchTargetForTest(project) {
  return resolveMusicTileLaunchTarget(project);
}

export function resolveStephanosLaunchTargetForTest(project) {
  return resolveStephanosLaunchTarget(project);
}

function getRuntimeProjects(context) {
  const projects =
    context.systemState.get('projects')?.length
      ? context.systemState.get('projects')
      : context.projects;

  return Array.isArray(projects) ? projects : [];
}

function ensureStatusSurface(containerId, className = '') {
  let node = document.getElementById(containerId);
  if (node) {
    return node;
  }

  const secondaryPanels = document.getElementById('launcher-secondary-panels');
  if (!secondaryPanels) {
    return null;
  }

  node = document.createElement('section');
  node.id = containerId;
  node.className = className;
  secondaryPanels.appendChild(node);
  return node;
}

function hardenProjectRegistryHitTargets(container) {
  if (!container?.children) {
    return;
  }

  Array.from(container.children).forEach((child) => {
    const className = String(child?.className || '').trim();
    const classTokens = className.length > 0 ? className.split(/\s+/) : [];
    const isTile = classTokens.includes('app-tile');
    const isClickableDiv = String(child?.tagName || '').toLowerCase() === 'div' && typeof child?.onclick === 'function';

    if (!isTile && isClickableDiv && child?.classList?.add) {
      child.classList.add('app-tile');
      child.style.pointerEvents = 'auto';
      return;
    }

    if (isTile) {
      child.style.pointerEvents = 'auto';
      return;
    }

    if (child?.style) {
      child.style.pointerEvents = 'none';
      child.dataset.launcherHitShield = 'true';
    }
  });
}

export function launchProject(project, context, trigger = {}) {
  // Keep the normal dispatcher and resolved Command Deck destination. No event-bus
  // auto-launch or early workspace action can cross the temporary startup boundary.
  const startupPhase = context?.launcherStartupPhase;
  // One early direct navigation per document, including a pending navigation
  // whose advanced bootstrap happens to settle before the old document unloads.
  if (startupPhase?.earlyDirectNavigationInFlight === true) return;
  const earlyDirectOnly = startupPhase?.earlyDirectOnly === true;
  if (earlyDirectOnly && (trigger?.type !== 'user-click' || !canDispatchEarlyDirect(project, context))) return;
  const projectId = String(project?.folder || project?.id || project?.name || '').trim().toLowerCase();
  const isStephanos = projectId === 'stephanos' || projectId === 'stephanos os';
  const isMusicTile = isMusicTileProject(project);
  const chosenTarget = isStephanos
    ? resolveStephanosLaunchTarget(project)
    : (isMusicTile ? resolveMusicTileLaunchTarget(project) : String(project?.entry || '').trim());
  const launcherEntry = String(project?.launcherEntry || '').trim();
  const runtimeEntry = String(project?.runtimeEntry || '').trim();
  const launchEntry = String(project?.launchEntry || '').trim();

  if (!chosenTarget) {
    return;
  }

  const resolvedEntry = (() => {
    try {
      return new URL(chosenTarget, window.location.href).href;
    } catch {
      return chosenTarget;
    }
  })();

  // Claim before synchronous observers or reentrant callbacks. Commit the
  // document latch only after assign returns; all earlier throws/refusals roll back.
  if (earlyDirectOnly) startupPhase.earlyDirectNavigationInFlight = true;
  let earlyAssignAccepted = false;
  try {
    console.info('[CommandDeck] Launch requested', {
      project: project?.name || projectId || 'unknown',
      launchStrategy: project.launchStrategy || 'workspace',
      isStephanos,
      isMusicTile,
      rawEntry: chosenTarget,
      resolvedEntry,
      trigger,
    });
    context?.eventBus?.emit('tile.action', {
      tileId: projectId,
      tileTitle: project?.name || projectId || 'unknown',
      action: 'launch-requested',
      triggerType: trigger?.type || 'unknown',
      source: 'command-deck',
      summary: `Launch requested for ${project?.name || projectId || 'tile'}`,
    });

    recordStartupLaunchTrigger({
      sourceModule: 'modules/command-deck/command-deck.js',
      sourceFunction: 'launchProject',
      triggerType: trigger.type || 'unknown',
      triggerPayload: trigger,
      rawTarget: chosenTarget,
      resolvedTarget: resolvedEntry,
    });
    recordStartupRenderStage({
      stage: 'launcher-launch-target-resolved',
      status: 'ok',
      sourceModule: 'modules/command-deck/command-deck.js',
      sourceFunction: 'launchProject',
      details: {
        projectId,
        isStephanos,
        rawEntry: chosenTarget,
        resolvedEntry,
        triggerType: trigger?.type || 'unknown',
      },
    });

    const startupDiagnostics = getStartupDiagnosticsSnapshot();
    if (isStephanos && trigger?.type === 'event-bus' && startupDiagnostics.userInteraction?.interacted !== true) {
      console.warn('[CommandDeck] Suppressed non-interactive Stephanos auto-launch event during landing-page runtime', {
        trigger,
        startupDiagnostics,
        rawEntry: chosenTarget,
        resolvedEntry,
      });
      return;
    }

    if (isStephanos) {
      if (trigger?.type === 'user-click' && launcherEntry && runtimeEntry && launcherEntry !== runtimeEntry && chosenTarget === launcherEntry) {
        console.warn(`[CommandDeck] [LAW:${STEPHANOS_LAW_IDS.RUNTIME_TARGET_DISTINCT}] Stephanos tile click resolved to launcher shell target; expected runtime launch target.`, {
          launcherEntry,
          runtimeEntry,
          launchEntry,
          chosenTarget,
        });
      }

      if (launchEntry && runtimeEntry && launchEntry !== runtimeEntry && chosenTarget === String(project?.entry || '').trim()) {
        console.warn(`[CommandDeck] [LAW:${STEPHANOS_LAW_IDS.ENTRY_COMPATIBILITY_ONLY}] Stephanos launch used compatibility entry even though separated launch fields exist.`, {
          launchEntry,
          runtimeEntry,
          entry: String(project?.entry || '').trim(),
          chosenTarget,
        });
      }

      const navigationTarget = withCommandDeckDestination(resolvedEntry, window);
      console.info('[CommandDeck] Stephanos launch forcing top-level navigation', {
        reason: 'avoid iframe-based local ignition/recovery from invalid frame contexts',
        target: navigationTarget,
      });
      recordStartupRenderStage({
        stage: 'top-level-navigation-attempted',
        status: 'ok',
        sourceModule: 'modules/command-deck/command-deck.js',
        sourceFunction: 'launchProject',
        details: {
          projectId,
          navigationTarget,
        },
      });
      window.location.assign(navigationTarget);
      return;
    }


    if (isMusicTile) {
      console.info('[music-tile][sequence] command deck click', {
        tileId: projectId,
        projectId: project?.id || project?.folder || '',
        launchEntry,
        runtimeEntry,
        compatibilityEntry: String(project?.entry || '').trim(),
        resolvedEntry,
        triggerType: trigger?.type || 'unknown',
      });
      console.info('[CommandDeck][music-tile] Launch diagnostics', {
        appId: CANON_MUSIC_TILE_ID,
        launchStrategy: project.launchStrategy || 'workspace',
        chosenTarget,
        resolvedEntry,
        routeRestoreDetected: false,
        mountMode: project.launchStrategy === 'navigate' ? 'direct-navigation' : 'workspace-iframe',
      });
    }

    if (project.launchStrategy === 'navigate') {
      const navigationTarget = withCommandDeckDestination(resolvedEntry, window);
      // Synchronous observers can revoke the current registry or mutate a captured
      // record. Revalidate the original identity/entry immediately before assign.
      if (earlyDirectOnly && (project.id !== projectId || project.entry !== chosenTarget
        || !canDispatchEarlyDirect(project, context))) return;
      window.location.assign(navigationTarget);
      if (earlyDirectOnly) earlyAssignAccepted = true;
      return;
    }

    if (earlyDirectOnly) return; // A synchronously changed strategy must not become a workspace action.
    context.workspace.open(project, context);
  } finally {
    if (earlyDirectOnly && !earlyAssignAccepted) startupPhase.earlyDirectNavigationInFlight = false;
  }
}

function isStephanosProject(project) {
  const projectId = String(project?.folder || project?.id || project?.name || '').trim().toLowerCase();
  return projectId === 'stephanos' || projectId === 'stephanos os';
}

function renderLauncherStatusStrip(projects) {
  const strip = ensureStatusSurface('launcher-runtime-strip', 'launcher-runtime-strip');
  if (!strip) return;

  const stephanos = projects.map(normaliseProject).find((project) => String(project.name || '').toLowerCase().includes('stephanos'));
  const runtime = stephanos?.runtimeStatusModel;
  const buildStampLabel = stephanos?.buildStampLabel || 'Stephanos Build: unknown';
  const runtimeMarker = stephanos?.buildMarker ? `<div class="runtime-strip-subtext">Runtime marker: ${stephanos.buildMarker}</div>` : '';

  if (!stephanos) {
    strip.innerHTML = '';
    return;
  }

  if (!runtime) {
    strip.innerHTML = `
      <div class="runtime-strip-card degraded">
        <div>
          <div class="runtime-strip-label">System Route</div>
          <strong>Stephanos runtime status unavailable</strong>
          <div class="runtime-strip-subtext">${buildStampLabel}</div>
          <div class="runtime-strip-subtext">Route diagnostics are pending or unavailable.</div>
        </div>
      </div>
    `;
    return;
  }

  strip.innerHTML = `
    <div class="runtime-strip-card ${runtime.statusTone}">
      <div>
        <div class="runtime-strip-label">System Route</div>
        <strong>${runtime.headline}</strong>
        <div class="runtime-strip-subtext">${runtime.dependencySummary}</div>
        <div class="runtime-strip-subtext">${buildStampLabel}</div>
        ${runtimeMarker}
        <div class="runtime-strip-subtext">Preferred target: ${runtime.preferredTarget || 'n/a'} · Actual target: ${runtime.actualTargetUsed || 'n/a'}</div>
        ${runtime.routeForensics?.firstBadTransition
    ? `<div class="runtime-strip-subtext">Forensic boundary: ${runtime.routeForensics.firstBadTransition}</div>`
    : ''}
      </div>
      <div class="runtime-chip-row">
        <span class="runtime-chip ${runtime.backendAvailable ? 'ready' : 'degraded'}">Backend ${runtime.backendAvailable ? 'Online' : 'Offline'}</span>
        <span class="runtime-chip ${runtime.cloudRouteReachable ? 'ready' : 'degraded'}">Cloud Route ${runtime.cloudRouteReachable ? 'Ready' : 'Offline'}</span>
        <span class="runtime-chip ${runtime.localNodeReachable ? 'ready' : 'degraded'}">Local Node ${runtime.localNodeReachable ? 'Ready' : 'Offline'}</span>
        <span class="runtime-chip neutral">Route ${runtime.routeKind}</span>
        <span class="runtime-chip neutral">Source ${runtime.nodeAddressSource}</span>
      </div>
    </div>
  `;
}

function renderMobileCompanionDeck(projects, context) {
  const deck = ensureStatusSurface('mobile-companion-deck', 'mobile-companion-deck');
  if (!deck) return;

  const safeProjects = projects.map(normaliseProject);
  const stephanos = safeProjects.find((project) => String(project.name || '').toLowerCase().includes('stephanos'));
  const runtime = stephanos?.runtimeStatusModel;

  if (!runtime || runtime.appLaunchState === 'unavailable') {
    deck.innerHTML = '';
    return;
  }

  deck.innerHTML = `
    <div class="companion-deck-card ${runtime.statusTone}">
      <div>
        <div class="runtime-strip-label">Companion Deck</div>
        <strong>${runtime.headline}</strong>
        <p>${runtime.dependencySummary}</p>
        <p>Preferred target: ${runtime.preferredTarget || 'n/a'}</p>
      </div>
      <div class="runtime-chip-row">
        <span class="runtime-chip neutral">Route ${runtime.routeKind}</span>
        <span class="runtime-chip neutral">Source ${runtime.nodeAddressSource}</span>
      </div>
      <button type="button" class="companion-launch-button">Open Stephanos</button>
    </div>
  `;

  const button = deck.querySelector('.companion-launch-button');
  if (button && stephanos?.entry) {
    button.onclick = () => launchProject(stephanos, context, { type: 'user-click', origin: 'companion-launch-button' });
  }
}


function syncTileRegistrySnapshots(projects) {
  projects
    .map(normaliseProject)
    .forEach((project) => {
      const tileId = String(project?.id || project?.folder || project?.name || '')
        .trim()
        .toLowerCase();

      if (!tileId) {
        return;
      }

      publishTileContextSnapshot(tileId, {
        tileTitle: project.name || 'Unnamed Project',
        projectName: project.name || 'Unnamed Project',
        route: project.entry || '',
        launchStrategy: project.launchStrategy || 'workspace',
        dependencyState: project.dependencyState || 'ready',
        validationState: project.validationState || (project.disabled ? 'error' : 'healthy'),
      });
    });
}

function createProjectRegistryRenderSignature(projects, options = {}) {
  const safeProjects = (Array.isArray(projects) ? projects : []).map(normaliseProject);
  const renderState = safeProjects.map((project) => {
    const isStephanos = isStephanosProject(project);
    const hasLaunchTarget = isStephanos
      ? Boolean(resolveStephanosLaunchTarget(project))
      : Boolean(String(project.entry || '').trim());
    const launchInProgress = project.validationState === 'launching';
    const launchError = project.validationState === 'error';
    const launchableWhilePending = launchInProgress && hasLaunchTarget;
    const launchableWhileErrored = launchError && hasLaunchTarget;
    const blockLaunch = !hasLaunchTarget || (launchInProgress && !launchableWhilePending);

    return {
      id: String(project?.id || project?.folder || project?.name || '').trim().toLowerCase(),
      name: project.name,
      icon: project.icon,
      validationState: project.validationState,
      disabled: project.disabled,
      discoveryDisabled: project.discoveryDisabled,
      folder: project.folder,
      earlyDirectAllowed: options?.earlyDirectOnly === true && canDispatchEarlyDirect(project, options.earlyDirectContext),
      statusMessage: project.statusMessage,
      validationIssue: project.validationIssues?.[0] || '',
      dependencyState: project.dependencyState,
      runtimeDetail: {
        dependencySummary: project.runtimeStatusModel?.dependencySummary || '',
        preferredTarget: project.runtimeStatusModel?.preferredTarget || '',
        forensicBoundary: project.runtimeStatusModel?.routeForensics?.firstBadTransition || '',
        stephanosTruth: isStephanosProject(project) ? buildStephanosTileTruthProjection(project) : null,
      },
      buildStampLabel: project.buildStampLabel,
      buildMarker: project.buildMarker,
      launchFlags: {
        blockLaunch,
        launchError,
        launchableWhileErrored,
        launchInProgress,
      },
    };
  });

  const stephanosProject = safeProjects.find((candidate) => isStephanosProject(candidate)) || {};
  return JSON.stringify({
    enableSecondaryStatusSurfaces: options?.enableSecondaryStatusSurfaces === true,
    earlyDirectOnly: options?.earlyDirectOnly === true,
    cockpitProjection: buildCockpitProjection({ runtimeStatusModel: stephanosProject.runtimeStatusModel || {}, project: stephanosProject }),
    spatialTelemetryLandingProjection,
    projects: renderState,
  });
}

export function renderProjectRegistry(projects, context, options = {}) {
  const container = document.getElementById('project-registry');
  if (!container) {
    console.error('Command Deck: #project-registry not found');
    return;
  }

  const earlyDirectOnly = context?.launcherStartupPhase?.earlyDirectOnly === true;
  const intelligence = container.__launcherIntelligenceTile;
  const layoutProjects = intelligence ? intelligence.withProjects(projects) : projects;
  const layout = prepareLauncherTileLayout(container, layoutProjects, () => renderProjectRegistry(projects, context, options));
  if (layout.deferred) return;
  const orderedProjects = layout.projects;
  ensureSpatialTelemetryLandingRefresh(projects, context);
  const nextSignature = JSON.stringify([createProjectRegistryRenderSignature(orderedProjects, { ...options, earlyDirectOnly, earlyDirectContext: context }), layout.signature]);
  if (container.__commandDeckRenderSignature === nextSignature) {
    return;
  }
  container.__commandDeckRenderSignature = nextSignature;
  layout.beforeRender();
  container.innerHTML = '';
  syncTileRegistrySnapshots(projects);

  const enableSecondaryStatusSurfaces = options?.enableSecondaryStatusSurfaces === true;
  if (enableSecondaryStatusSurfaces) {
    renderLauncherStatusStrip(projects, context);
    renderMobileCompanionDeck(projects, context);
  }

  const stephanosProjectForCockpit = (Array.isArray(projects) ? projects : []).map(normaliseProject).find((candidate) => isStephanosProject(candidate)) || {};
  const canonicalCockpitProjection = buildCockpitProjection({ runtimeStatusModel: stephanosProjectForCockpit.runtimeStatusModel || {}, project: stephanosProjectForCockpit });

  orderedProjects.forEach((project) => {
    const safeProject = normaliseProject(project);
    const tile = document.createElement('div');
    if (intelligence && project === intelligence.project) {
      tile.className = 'app-tile';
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
    const isStephanos = isStephanosProject(safeProject);
    const hasLaunchTarget = isStephanos
      ? Boolean(resolveStephanosLaunchTarget(safeProject))
      : Boolean(String(safeProject.entry || '').trim());
    const launchInProgress = safeProject.validationState === 'launching';
    const launchError = safeProject.validationState === 'error';
    const launchableWhilePending = launchInProgress && hasLaunchTarget;
    const launchableWhileErrored = launchError && hasLaunchTarget;
    const earlyDirectAllowed = earlyDirectOnly && canLaunchEarlyDirect(project) && canDispatchEarlyDirect(safeProject, context);
    const blockLaunch = !hasLaunchTarget
      || (launchInProgress && !launchableWhilePending)
      || (earlyDirectOnly && !earlyDirectAllowed);

    tile.className = 'app-tile';

    const stephanosTruth = isStephanos ? buildStephanosTileTruthProjection(safeProject) : null;

    if (launchError) {
      tile.classList.add('app-tile-error');
      if (launchableWhileErrored) {
        tile.classList.add('app-tile-error-launchable');
      }
    } else if (safeProject.validationState === 'launching') {
      tile.classList.add('app-tile-pending');
    } else if ((isStephanos && stephanosTruth?.tone === 'degraded') || (!isStephanos && safeProject.dependencyState === 'degraded')) {
      tile.classList.add('app-tile-degraded');
    }

    const runtimeSummary = safeProject.runtimeStatusModel?.dependencySummary;
    const forensicBoundary = safeProject.runtimeStatusModel?.routeForensics?.firstBadTransition;
    const compatibilityRuntimeDetail = safeProject.runtimeStatusModel?.preferredTarget
      ? `${runtimeSummary || ''}${runtimeSummary ? ' · ' : ''}${safeProject.runtimeStatusModel.preferredTarget}${forensicBoundary ? ` · forensic=${forensicBoundary}` : ''}`
      : `${runtimeSummary || ''}${forensicBoundary ? `${runtimeSummary ? ' · ' : ''}forensic=${forensicBoundary}` : ''}`;
    const musicLandingLines = safeProject.id === 'music-tile' ? buildMusicLandingSummaryLines() : null;
    const spatialLandingLines = spatialTelemetryLandingLines(safeProject);
    const isCockpitShortcut = safeProject.id === 'cockpit' || String(safeProject.name || '').trim().toLowerCase() === 'cockpit';
    const runtimeDetail = isStephanos
      ? stephanosTruth?.summary || compatibilityRuntimeDetail
      : (spatialLandingLines
        ? spatialLandingLines.join(' · ')
        : (musicLandingLines ? musicLandingLines.join(' · ') : (isCockpitShortcut ? canonicalCockpitProjection.nextBestAction : compatibilityRuntimeDetail)));
    const launcherDescription = spatialLandingLines
      ? spatialLandingLines[0]
      : (safeProject.id === 'music-tile'
        ? buildMusicLandingSummaryLines()[0]
        : (isCockpitShortcut ? 'Shortcut to the canonical expanded Stephanos cockpit pane.' : String(safeProject.launcherDescription || '').trim()));
    const badgeMarkup = safeProject.launcherBadges.length > 0
      ? `<div class="app-tile-badges">${safeProject.launcherBadges.map((badge) => `<span class="app-tile-badge">${badge}</span>`).join('')}</div>`
      : '';
    const actionLabel = String(safeProject.launcherActionLabel || '').trim();
    const actionMarkup = actionLabel ? `<div class="app-tile-action">${actionLabel} →</div>` : '';

    const issueLabel = earlyDirectOnly && safeProject.validationState !== 'error'
      ? `<div class="app-tile-issue">${earlyDirectAllowed ? 'Entry available · runtime validation pending' : 'Runtime startup pending'}</div>`
      : safeProject.validationState === 'error' || safeProject.validationState === 'launching'
      ? `<div class="app-tile-issue">${safeProject.statusMessage || safeProject.validationIssues[0] || 'App status unavailable'}</div>`
      : stephanosTruth?.drift
        ? `<div class="app-tile-issue">${stephanosTruth.diagnosticLabel}</div><div class="app-tile-detail">${runtimeDetail}</div>`
        : (spatialLandingLines
          ? `<div class="app-tile-detail">${spatialLandingLines.slice(1).map((line) => `<div>${line}</div>`).join('')}</div>`
          : musicLandingLines
            ? `<div class="app-tile-detail">${musicLandingLines.slice(1).map((line) => `<div>${line}</div>`).join('')}</div>`
            : isCockpitShortcut
              ? `<div class="app-tile-detail">${renderCockpitSummaryMarkup(canonicalCockpitProjection)}</div>`
              : runtimeDetail
                ? `<div class="app-tile-detail">${runtimeDetail}</div>`
                : '');

    tile.innerHTML = `
      <div style="font-size:36px;">${safeProject.icon}</div>
      <div style="margin-top:8px;">${safeProject.name}</div>
      ${launcherDescription ? `<div class="app-tile-subtitle">${launcherDescription}</div>` : ''}
      ${badgeMarkup}
      ${issueLabel}
      ${actionMarkup}
    `;

    if (blockLaunch) {
      tile.title = earlyDirectOnly && safeProject.validationState !== 'error' ? 'Runtime startup pending' : safeProject.statusMessage || safeProject.validationIssues.join('\n') || 'App status unavailable';
      tile.setAttribute('aria-disabled', 'true');
    } else {
      if (launchInProgress) {
        tile.classList.add('app-tile-pending-launchable');
      }
      tile.title = earlyDirectOnly ? 'Entry available · runtime validation pending' : runtimeDetail || safeProject.statusMessage || safeProject.name;
    }

    layout.decorateTile(tile, safeProject, blockLaunch ? null : () => launchProject(safeProject, context, { type: 'user-click', origin: 'app-tile' }));


    container.appendChild(tile);
  });

  hardenProjectRegistryHitTargets(container);
  layout.afterRender();
}

export const moduleDefinition = {
  id: 'command-deck',
  version: '1.0',
  description: 'Renders project tiles and routes launches into the workspace runtime.',
};

let cleanupSimulationStart = null;
let cleanupAppInstalled = null;
let cleanupStatusChanged = null;
let cleanupValidationPassed = null;
let cleanupValidationFailed = null;
let cleanupAppRepaired = null;
let lastLoggedBuildStamp = null;

export function init(context) {
  spatialTelemetryLifecycleGeneration += 1;
  spatialTelemetryActive = true;
  const initialProjects = getRuntimeProjects(context);
  renderProjectRegistry(initialProjects, context);
  const stephanos = initialProjects.map(normaliseProject).find((project) => String(project.name || '').toLowerCase().includes('stephanos'));
  const currentBuildStamp = stephanos?.buildStamp || 'unknown';
  if (lastLoggedBuildStamp !== currentBuildStamp) {
    console.info(`[Stephanos] Build stamp: ${currentBuildStamp}`);
    lastLoggedBuildStamp = currentBuildStamp;
  }

  cleanupSimulationStart = context.eventBus.on('simulation:start', (simulationName) => {
    const normalized = String(simulationName || '').trim().toLowerCase();
    const projects = getRuntimeProjects(context);

    const project = projects.find((projectItem) => {
      const name = String(projectItem?.name || '').trim().toLowerCase();
      return (
        name === normalized ||
        name.replace(/\s+/g, '') === normalized.replace(/\s+/g, '')
      );
    });

    if (!project && normalized === 'wealth') {
      const wealthProject = projects.find((projectItem) =>
        String(projectItem?.name || '').trim().toLowerCase() === 'wealth app'
      );

      if (wealthProject && !wealthProject?.disabled) {
        launchProject(normaliseProject(wealthProject), context, { type: 'event-bus', origin: 'simulation:start', simulationName });
      }

      return;
    }

    if (project && !project?.disabled) {
      launchProject(normaliseProject(project), context, { type: 'event-bus', origin: 'simulation:start', simulationName });
    }
  });

  cleanupAppInstalled = context.eventBus.on('app:installed', () => {
    renderProjectRegistry(
      context.systemState.get('projects') || context.projects,
      context,
    );
  });

  cleanupStatusChanged = context.eventBus.on('app:status_changed', () => {
    const projects = getRuntimeProjects(context);
    renderProjectRegistry(projects, context);
    const stephanos = projects.map(normaliseProject).find((project) => String(project.name || '').toLowerCase().includes('stephanos'));
    const currentBuildStamp = stephanos?.buildStamp || 'unknown';
    if (lastLoggedBuildStamp !== currentBuildStamp) {
      console.info(`[Stephanos] Build stamp: ${currentBuildStamp}`);
      lastLoggedBuildStamp = currentBuildStamp;
    }
  });

  cleanupValidationPassed = context.eventBus.on('app:validation_passed', () => {
    renderProjectRegistry(getRuntimeProjects(context), context);
  });

  cleanupValidationFailed = context.eventBus.on('app:validation_failed', () => {
    renderProjectRegistry(getRuntimeProjects(context), context);
  });

  cleanupAppRepaired = context.eventBus.on('app:repaired', () => {
    renderProjectRegistry(getRuntimeProjects(context), context);
  });
}

export function dispose() {
  spatialTelemetryActive = false;
  spatialTelemetryLifecycleGeneration += 1;
  if (spatialTelemetryRefreshTimer) {
    globalThis.clearInterval?.(spatialTelemetryRefreshTimer);
    spatialTelemetryRefreshTimer = null;
  }
  spatialTelemetryRefreshInFlight = null;

  if (typeof cleanupSimulationStart === 'function') {
    cleanupSimulationStart();
    cleanupSimulationStart = null;
  }

  if (typeof cleanupAppInstalled === 'function') {
    cleanupAppInstalled();
    cleanupAppInstalled = null;
  }

  if (typeof cleanupStatusChanged === 'function') {
    cleanupStatusChanged();
    cleanupStatusChanged = null;
  }

  if (typeof cleanupValidationPassed === 'function') {
    cleanupValidationPassed();
    cleanupValidationPassed = null;
  }

  if (typeof cleanupValidationFailed === 'function') {
    cleanupValidationFailed();
    cleanupValidationFailed = null;
  }

  if (typeof cleanupAppRepaired === 'function') {
    cleanupAppRepaired();
    cleanupAppRepaired = null;
  }
}
