import { useEffect, useMemo, useState } from 'react';
import { useAIStore } from '../state/aiStore';
import CollapsiblePanel from './CollapsiblePanel';
import { requestWorkspaceHydration } from '../../../shared/runtime/workspaceHydrationBridge.mjs';
import { deriveFlywheelTelemetryView } from '../../../shared/runtime/flywheelTelemetryModel.mjs';
import { deriveFlywheelWorkspaceView } from '../../../shared/runtime/upliftWorkspaceProjectionV1.mjs';
import FlywheelWorkspaceCanvas from './FlywheelWorkspaceCanvas';

const REFRESH_INTERVAL_MS = 15000;

function formatEvidenceAge(ageMs) {
  const age = Number(ageMs);
  if (!Number.isFinite(age) || age < 0) return 'unknown age';
  if (age < 60_000) return '<1m';
  const minutes = Math.floor(age / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function isHostedBrowserSurface() {
  if (typeof window === 'undefined' || !window.location) return false;
  const hostname = String(window.location.hostname || '').toLowerCase();
  return window.location.protocol === 'https:'
    && !['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(hostname);
}

export default function FlywheelPanel() {
  const {
    uiLayout,
    togglePanel,
    bridgeTransportTruth,
    homeBridgeUrl,
    runtimeStatusModel,
  } = useAIStore();
  const [telemetry, setTelemetry] = useState({
    state: 'connecting',
    payload: null,
    error: '',
    refreshedAt: '',
    endpoint: '',
  });

  const runtimeContext = useMemo(() => {
    const hostedSurface = isHostedBrowserSurface();
    const hostedExecutionBridgeUrl = String(
      bridgeTransportTruth?.bridgeHostedExecutionBridgeUrl
      || bridgeTransportTruth?.bridgeHostedExecutionTarget
      || '',
    ).trim();
    const directBridgeUrl = String(
      bridgeTransportTruth?.bridgeOperatorTransportUrl
      || runtimeStatusModel?.runtimeContext?.homeNodeBridge?.backendUrl
      || homeBridgeUrl
      || '',
    ).trim();

    return {
      frontendOrigin: typeof window !== 'undefined' ? window.location?.origin || '' : '',
      baseUrl: hostedSurface && hostedExecutionBridgeUrl ? hostedExecutionBridgeUrl : '',
      hostedExecutionBridgeUrl,
      bridgeUrl: directBridgeUrl,
      homeNodeBridge: runtimeStatusModel?.runtimeContext?.homeNodeBridge || null,
    };
  }, [
    bridgeTransportTruth?.bridgeHostedExecutionBridgeUrl,
    bridgeTransportTruth?.bridgeHostedExecutionTarget,
    bridgeTransportTruth?.bridgeOperatorTransportUrl,
    homeBridgeUrl,
    runtimeStatusModel?.runtimeContext?.homeNodeBridge?.configured,
    runtimeStatusModel?.runtimeContext?.homeNodeBridge?.accepted,
    runtimeStatusModel?.runtimeContext?.homeNodeBridge?.backendUrl,
    runtimeStatusModel?.runtimeContext?.homeNodeBridge?.executionUrl,
    runtimeStatusModel?.runtimeContext?.homeNodeBridge?.reachability,
    runtimeStatusModel?.runtimeContext?.homeNodeBridge?.reason,
  ]);

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    const controller = new AbortController();

    const refresh = async () => {
      try {
        const hydration = await requestWorkspaceHydration({
          workspaceId: 'flywheel',
          datasets: ['dashboard'],
          runtimeContext,
          timeoutMs: 10000,
          signal: controller.signal,
        });
        if (cancelled) return;
        const dashboardDataset = hydration?.datasets?.dashboard || null;
        const dashboardPayload = dashboardDataset?.payload || null;
        const view = deriveFlywheelTelemetryView(dashboardPayload || {});
        if (!dashboardPayload || !view.valid) {
          setTelemetry({
            state: 'unreachable',
            payload: dashboardPayload,
            error: dashboardDataset?.reason || hydration?.reason || view.reason || 'Flywheel hydration did not return dashboard data.',
            refreshedAt: new Date().toISOString(),
            endpoint: hydration?.route || '/api/shared-workspace/hydrate?workspace=flywheel',
          });
        } else {
          setTelemetry({
            state: dashboardDataset?.state === 'stale' ? 'stale' : view.feedState,
            payload: dashboardPayload,
            error: '',
            refreshedAt: new Date().toISOString(),
            endpoint: hydration?.route || '/api/shared-workspace/hydrate?workspace=flywheel',
          });
        }
      } catch (error) {
        if (cancelled) return;
        setTelemetry((previous) => ({
          ...previous,
          state: 'unreachable',
          error: error?.message || 'Live Flywheel telemetry request failed.',
          refreshedAt: new Date().toISOString(),
          endpoint: error?.url || previous.endpoint || '',
        }));
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(refresh, REFRESH_INTERVAL_MS);
        }
      }
    };

    void refresh();
    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [runtimeContext]);

  const view = useMemo(
    () => deriveFlywheelTelemetryView(telemetry.payload || {}),
    [telemetry.payload],
  );
  const upliftView = useMemo(
    () => deriveFlywheelWorkspaceView(telemetry.payload || {}),
    [telemetry.payload],
  );

  const statusLabel = telemetry.state === 'connecting'
    ? 'CONNECTING'
    : telemetry.state === 'unreachable'
      ? 'BACKEND UNREACHABLE'
      : view.statusLabel;
  const stateItems = view.valid ? view.stateItems : [];
  const metrics = view.valid ? view.metrics : [];
  const gateLedger = telemetry.payload?.projection?.goalBuildGateObservatory || null;

  return (
    <CollapsiblePanel
      as="aside"
      panelId="flywheelPanel"
      title="Flywheel"
      description="Live mission flywheel telemetry from the canonical Shared Agent Workspace feed."
      className="flywheel-panel"
      isOpen={uiLayout.flywheelPanel}
      onToggle={() => togglePanel('flywheelPanel')}
    >
      <section aria-label="OpenClaw learning engine" data-testid="openclaw-learning-panel" style={{ marginBottom: 24 }}>
        <h3>OpenClaw Learning Engine</h3>
        <p className="muted">Browser-local learning observations and suggestions. Separate from the canonical mission evidence below.</p>
        <iframe title="OpenClaw Flywheel Learning Panel" src={new URL('../../flywheel/flywheel-panel.html', window.location.href).href} style={{ width: '100%', height: 760, border: '1px solid rgba(125,170,255,.22)', borderRadius: 14, display: 'block' }} />
      </section>

      <div className="flywheel-panel__intro" data-testid="flywheel-pane-dashboard">
        <div className="flywheel-live-strip">
          <strong
            className="flywheel-live-state"
            data-state={telemetry.state}
            data-testid="flywheel-live-state"
          >
            {statusLabel}
          </strong>
          <span>
            {telemetry.refreshedAt
              ? `Polled ${new Date(telemetry.refreshedAt).toLocaleTimeString()}`
              : 'Waiting for first telemetry sample'}
          </span>
          <span>
            {upliftView?.sourceFreshness?.observedAtUtc
              ? `Source evidence ${formatEvidenceAge(upliftView.sourceFreshness.ageMs)} old · freshness window ${formatEvidenceAge(upliftView.sourceFreshness.staleAfterMs)}`
              : 'Source evidence age unknown'}
          </span>
          <span>{bridgeTransportTruth?.bridgeMode || 'canonical backend route'}</span>
        </div>
        <p>
          This pane now reads the same bounded backend projection used by mission control instead of source-controlled placeholder values.
        </p>
        {telemetry.error ? (
          <p className="flywheel-live-error" role="status">
            {telemetry.error}
          </p>
        ) : (
          <p className="muted">
            {view.valid ? view.reason : 'Connecting to the shared workspace telemetry feed.'}
          </p>
        )}
      </div>

      <FlywheelWorkspaceCanvas
        conversationUplift={telemetry.payload?.conversationUplift || null}
        conversationFeedState={telemetry.state === 'unreachable' || telemetry.state === 'connecting' ? 'unavailable' : 'reachable'}
        view={{
          ...upliftView,
          liveFeedState: telemetry.state,
          liveFeedReason: telemetry.error || view.reason || 'Waiting for live Shared Workspace evidence.',
        }}
      />

      <section className="flywheel-gate-ledger" data-testid="flywheel-goal-build-gate-ledger" aria-label="Goal to build independent security and execution gates">
        <h3>Goal-to-Build · 23 independent checkpoints</h3>
        <p className="muted">Diagnostic only. A heartbeat, signed receipt, controller flag or PR merge cannot approve a different gate.</p>
        {gateLedger?.gates?.length === 23 ? (
          <>
            <p role="status" data-testid="flywheel-gate-ledger-summary">
              {gateLedger.counts?.PASS || 0} proven passed · {gateLedger.counts?.FAIL || 0} failed ·{' '}
              {gateLedger.counts?.WAITING_FOR_PREREQUISITE || 0} waiting ·{' '}
              {gateLedger.counts?.UNVERIFIED || 0} unverified · {gateLedger.counts?.STALE || 0} stale
            </p>
            <p><strong>First evidenced veto:</strong>{' '}
              {gateLedger.firstActionableGate ? `Gate #${gateLedger.firstActionableGate}` : 'None proven. Unverified does not mean clear.'}
              {gateLedger.simultaneousVetoes?.length > 1
                ? ` · Other independent vetoes: ${gateLedger.simultaneousVetoes.slice(1).map(id => '#'+id).join(', ')}`
                : ''}
            </p>
            <details>
              <summary>Open all 23 gate states, owners and proof references</summary>
              <ol className="flywheel-gate-list">
                {gateLedger.gates.map(gate => (
                  <li key={gate.id} data-gate-id={gate.id} data-gate-status={gate.status}>
                    <strong>{gate.title}</strong>{' '}
                    <span>{gate.status}</span>{' '}
                    <small>Owner: {gate.owner}
                      {gate.typedBlocker ? ` · ${gate.typedBlocker}` : ''}
                      {gate.waitingOnGate ? ` · Waiting for gate #${gate.waitingOnGate}` : ''}
                      {gate.proofRef ? ` · Proof: ${gate.proofRef}` : ' · Proof not supplied'}
                    </small>
                  </li>
                ))}
              </ol>
            </details>
          </>
        ) : <p role="status">Gate observations unavailable. All 23 gates remain unverified until the canonical feed publishes them.</p>}
      </section>

      {view.valid ? (
        <>
          <div className="flywheel-state-grid" aria-label="Flywheel live state">
            {stateItems.map((item) => (
              <article className="flywheel-state-card" key={item.id} data-testid={`flywheel-state-${item.id}`}>
                <div className="flywheel-card-header">
                  <h3>{item.label}</h3>
                  <span>{item.source}</span>
                </div>
                <strong>{item.value}</strong>
                <p>{item.summary}</p>
              </article>
            ))}
          </div>

          <div className="flywheel-metrics-grid" aria-label="Flywheel live metrics">
            {metrics.map((metric) => (
              <article className="flywheel-metric-card" key={metric.label}>
                <span className="flywheel-metric-label">{metric.label}</span>
                <strong>{metric.value}</strong>
                <p>{metric.detail}</p>
              </article>
            ))}
          </div>

          <div className="flywheel-next-action" data-testid="flywheel-next-action">
            <span className="flywheel-metric-label">Published next action</span>
            <strong>{view.exactNextAction}</strong>
          </div>
        </>
      ) : (
        <div className="flywheel-unavailable" data-testid="flywheel-backend-unreachable">
          <strong>Live Flywheel evidence is not proven yet. The observatory remains visible.</strong>
          <p>
            Source-proven mission contracts stay on screen while live counts, lessons, agents and proof remain UNKNOWN until the Shared Workspace feed connects.
          </p>
        </div>
      )}
    </CollapsiblePanel>
  );
}
