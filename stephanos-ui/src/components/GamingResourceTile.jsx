import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createGamingResourcePoller } from './gamingResourcePolling.mjs';
import CollapsiblePanel from './CollapsiblePanel';
import {
  getGamingResourceState,
  runGamingResourceAcceptance,
  setGamingResourceMode,
} from '../ai/aiClient';

function formatVram(value) {
  if (value === null || value === undefined) return 'unknown';
  const mib = Number(value);
  if (!Number.isFinite(mib)) return 'unknown';
  return `${(mib / 1024).toFixed(1)} GB`;
}

export default function GamingResourceTile({ uiLayout, togglePanel }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState('Loading gaming resource state…');

  const panelOpen = uiLayout?.gamingResourcePanel !== false;
  const pollerRef = useRef(null);
  if (!pollerRef.current) {
    pollerRef.current = createGamingResourcePoller({
      read: getGamingResourceState,
      onStart: () => {
        setState(null);
        setFeedback('Refreshing gaming resource state.');
      },
      onResult: result => {
        if (!result?.ok || !result.data?.state) {
          setState(null);
          setFeedback(result?.data?.blocker || 'Gaming resource state unavailable.');
          return;
        }
        setState(result.data.state);
        setFeedback('');
      },
      onError: error => {
        setState(null);
        setFeedback(error?.message || 'Gaming resource state unavailable.');
      },
    });
  }
  const poller = pollerRef.current;
  const refresh = useCallback(() => poller.refresh(), [poller]);

  useEffect(() => {
    const syncView = () => {
      const visible = panelOpen && document.visibilityState !== 'hidden';
      const changed = poller.setViewActive(visible);
      if (changed || !visible) {
        setState(null);
        setFeedback(visible ? 'Loading gaming resource state…' : 'Gaming resource observation paused.');
      }
    };
    syncView();
    document.addEventListener('visibilitychange', syncView);
    return () => {
      document.removeEventListener('visibilitychange', syncView);
      poller.setViewActive(false);
    };
  }, [panelOpen, poller]);

  const applyMode = useCallback(async (mode) => {
    if (!poller.beginAction()) return;
    setState(null);
    setBusy(mode);
    setFeedback(`Applying ${mode.replace('_', ' ')}…`);
    try {
      const result = await setGamingResourceMode(mode);
      if (result.ok) {
        setState(result.data?.state || null);
        setFeedback(`Gaming mode set to ${mode.replace('_', ' ')}.`);
      } else {
        setState(null);
        setFeedback(result.data?.blocker || 'Gaming mode change failed.');
      }
    } catch (error) {
      setState(null);
      setFeedback(error?.message || 'Gaming mode change failed.');
    } finally {
      setBusy('');
      poller.endAction();
    }
  }, [poller]);

  const runAcceptance = useCallback(async () => {
    if (!poller.beginAction()) return;
    let refreshImmediately = false;
    setState(null);
    setBusy('ACCEPTANCE');
    setFeedback('Running bounded gaming resource self-test…');
    try {
      const result = await runGamingResourceAcceptance();
      setFeedback(result.ok
        ? 'Self-test passed. Preparation, override, telemetry and restoration are healthy.'
        : `Self-test failed: ${result.data?.blocker || result.data?.finalVerdict || 'unknown blocker'}`);
      refreshImmediately = true;
    } catch (error) {
      setState(null);
      setFeedback(error?.message || 'Gaming resource self-test failed.');
    } finally {
      setBusy('');
      poller.endAction({ refreshImmediately });
    }
  }, [poller]);

  const tone = !state ? 'UNKNOWN' : state.evictionHealthy === false ? 'RED' : state.active ? 'GREEN' : 'READY';
  const gameLabel = state ? state.gameProcessName || (state.airLinkActive ? 'VR runtime' : 'none') : 'unknown';
  const gpuFree = state?.gpuAfter?.memoryFreeMiB ?? state?.gpuBefore?.memoryFreeMiB;
  const currentMode = state?.overrideMode || 'UNKNOWN';
  const summary = useMemo(() => [
    ['State', state?.phase || 'UNKNOWN'],
    ['Protection', tone],
    ['Mode', currentMode],
    ['Game / trigger', gameLabel],
    ['Profile', state?.profile?.name || 'unknown'],
    ['Free VRAM', formatVram(gpuFree)],
    ['VRAM released', formatVram(state?.vramReleasedMiB)],
    ['Heavy models', !state ? 'unknown' : state.heavyModelAllowed ? 'allowed by profile' : 'parked'],
  ], [currentMode, gameLabel, gpuFree, state, tone]);

  return (
    <CollapsiblePanel
      panelId="gamingResourcePanel"
      title="Gaming Resource Guard"
      description="Automatic VR/flat-game protection with bounded manual override."
      isOpen={panelOpen}
      onToggle={() => togglePanel('gamingResourcePanel')}
      className="pane-span-2"
    >
      <section className="capability-radar-banner">
        Best-click-is-no-click mode is <strong>{currentMode}</strong>. Heavy Ollama models are the only processes this guard may evict.
      </section>
      <section className="capability-radar-summary-grid">
        {summary.map(([label, value]) => (
          <article key={label}><strong>{value}</strong><span>{label}</span></article>
        ))}
      </section>
      <section className="capability-radar-filters" aria-label="Gaming resource mode">
        <button type="button" className={currentMode === 'AUTO' ? 'active' : ''} disabled={Boolean(busy)} onClick={() => void applyMode('AUTO')}>AUTO</button>
        <button type="button" className={currentMode === 'FORCE_ON' ? 'active' : ''} disabled={Boolean(busy)} onClick={() => void applyMode('FORCE_ON')}>FORCE ON</button>
        <button type="button" className={currentMode === 'FORCE_OFF' ? 'active' : ''} disabled={Boolean(busy)} onClick={() => void applyMode('FORCE_OFF')}>FORCE OFF</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => void runAcceptance()}>Run self-test</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => void refresh()}>Refresh</button>
      </section>
      <p className="muted" role="status" aria-live="polite">
        {feedback || `${state?.reason || 'idle'} · ${state?.transition || 'steady'}`}
      </p>
      {state?.cooldownUntilUtc ? <p className="muted">Heavy-model cooldown until {new Date(state.cooldownUntilUtc).toLocaleTimeString()}.</p> : null}
    </CollapsiblePanel>
  );
}
