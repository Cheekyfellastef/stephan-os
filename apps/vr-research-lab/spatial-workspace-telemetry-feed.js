import { requestStephanosBackend } from '../../shared/runtime/backendClient.mjs';
import {
  SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE,
  SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1,
} from '../../shared/vr/spatialWorkspaceTelemetryContractV1.mjs';

const PANEL_ID = 'spatial-workspace-telemetry-panel';
const REFRESH_MS = 15_000;
const APP_GAP_FLAG_MS = 50; // Existing Spatial Workspace learning threshold, not a headset drop counter.

const measuredPositive = (value) => Number.isFinite(value) && value > 0 ? value : null;
const formatMs = (value) => value === null ? 'not measured' : value.toFixed(2) + ' ms';

function evidenceLimits() {
  return [
    'Headset refresh rate and delivered FPS: not measured by this feed.',
    'Compositor drops and reprojection: not measured by this feed.',
    'CPU vs GPU bottleneck: unclassified (no matched CPU and GPU timings).',
  ];
}


function node(tag, text = '', className = '') {
  const out = document.createElement(tag);
  if (text) out.textContent = text;
  if (className) out.className = className;
  return out;
}

function ensurePanel() {
  let panel = document.getElementById(PANEL_ID);
  if (panel) return panel;
  panel = node('section');
  panel.id = PANEL_ID;
  panel.dataset.spatialTelemetry = 'waiting';

  const shell = node('div', '', 'panel');
  const heading = node('h2', 'Spatial Workspace Telemetry');
  const state = node('span', 'WAITING', 'pill');
  state.dataset.role = 'state';
  const summary = node('p', 'Waiting for a Quest Spatial Workspace run.');
  summary.dataset.role = 'summary';
  const metrics = node('ul');
  metrics.dataset.role = 'metrics';
  metrics.append(node('li', 'No immersive telemetry yet.'), ...evidenceLimits().map((line) => node('li', line)));
  const provenance = node('p', '', 'muted-copy');
  provenance.dataset.role = 'provenance';

  shell.append(heading, state, summary, metrics, provenance);
  panel.appendChild(shell);

  const main = document.querySelector('main') || document.body;
  const flywheel = document.getElementById('vr-playtest-flywheel-panel');
  if (flywheel?.nextSibling) main.insertBefore(panel, flywheel.nextSibling);
  else if (flywheel) main.appendChild(panel);
  else {
    const firstSection = main.querySelector('section');
    if (firstSection?.nextSibling) main.insertBefore(panel, firstSection.nextSibling);
    else main.appendChild(panel);
  }
  return panel;
}

function shortHead(value) {
  const text = String(value || '');
  return text.length >= 8 ? text.slice(0, 8) : (text || 'unknown');
}

function renderEmpty(panel, state, summary) {
  panel.dataset.spatialTelemetry = state;
  panel.querySelector('[data-role="state"]').textContent = state === 'unavailable' ? 'OFFLINE' : 'WAITING';
  panel.querySelector('[data-role="summary"]').textContent = summary;
  panel.querySelector('[data-role="metrics"]').replaceChildren(
    node('li', 'No immersive telemetry yet.'), ...evidenceLimits().map((line) => node('li', line)));
  panel.querySelector('[data-role="provenance"]').textContent = '';
}

function render(feed) {
  const panel = ensurePanel();
  const state = feed?.state;
  const latest = feed?.latest?.evidence;

  if (state === 'unavailable') {
    renderEmpty(panel, 'unavailable', 'Live Spatial Workspace telemetry unavailable.');
    return;
  }
  if (!latest || (state !== 'ready' && state !== 'stale')) {
    renderEmpty(panel, 'waiting', 'Waiting for a Quest Spatial Workspace run.');
    return;
  }

  panel.dataset.spatialTelemetry = state;
  panel.querySelector('[data-role="state"]').textContent = state.toUpperCase();

  const hasFrameIntervals = Number.isInteger(latest.frame?.count) && latest.frame.count >= 2;
  const fps = hasFrameIntervals ? measuredPositive(latest.frame.estimatedFps) : null;
  const maxFrame = hasFrameIntervals ? measuredPositive(latest.frame.maxFrameMs) : null;
  const averageFrame = hasFrameIntervals ? measuredPositive(latest.frame.averageFrameMs) : null;
  const gapPrefix = state === 'stale' ? 'Historical app pacing' : 'App pacing';
  const gapAssessment = maxFrame === null ? 'not enough measured frame intervals.'
    : maxFrame >= APP_GAP_FLAG_MS ? 'long frame gap in this sample (50 ms or more); not a headset drop count.'
      : 'no frame gap of 50 ms or more in this sample; does not rule out headset stutter.';
  panel.querySelector('[data-role="summary"]').textContent =
    `${state === 'stale' ? 'Historical sample · ' : ''}${latest.device} · ${latest.phase.toUpperCase()} · ${latest.frame.count} frames · ${fps !== null ? fps.toFixed(1) + ' estimated app fps' : 'estimated app fps unavailable'}`;

  const list = panel.querySelector('[data-role="metrics"]');
  list.replaceChildren();
  [
    `Pose frames: ${latest.frame.poseFrames}; missing pose: ${latest.frame.missingPoseFrames}; tracking losses: ${latest.frame.trackingLossCount}`,
    `App frame intervals: longest ${formatMs(maxFrame)}; average ${formatMs(averageFrame)}.`,
    `${gapPrefix}: ${gapAssessment}`,
    ...evidenceLimits(),
    `XR input sources: ${latest.input.sourceCountMax}; hand tracked: ${latest.input.handTrackedSourceCountMax}`,
    `Select events: ${latest.input.selectCount}; squeeze events: ${latest.input.squeezeCount}; source changes: ${latest.input.inputSourceChangeCount}`,
    `Bounded runtime errors: ${latest.errorCount || 0}`,
  ].forEach((item) => list.appendChild(node('li', item)));

  panel.querySelector('[data-role="provenance"]').textContent =
    `Exact head ${shortHead(latest.sourceHead)} · run ${latest.runId} · ${latest.observedAtUtc}`;
}

async function refresh() {
  try {
    const response = await requestStephanosBackend({
      path: SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE,
      timeoutMs: 3500,
    });
    const feed = response?.json;
    if (feed?.schemaVersion !== SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1 || feed?.readOnly !== true) {
      throw new Error('spatial-telemetry-feed-invalid');
    }
    globalThis.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__ = feed;
    render(feed);
  } catch (error) {
    delete globalThis.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__;
    renderEmpty(ensurePanel(), 'unavailable',
      'Live Spatial Workspace telemetry unavailable: ' + String(error?.message || 'unknown'));
  }
}

ensurePanel();
refresh();
setInterval(refresh, REFRESH_MS);
