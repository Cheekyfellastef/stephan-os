import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  requestStephanosBackend,
  resolveStephanosBackendClientTarget,
} from '../../../shared/runtime/backendClient.mjs';

// No cache or route selection policy here. The incumbent resolver owns every
// effective destination, including persisted, manual and global fallbacks.
function effectiveDestination(runtimeContext) {
  try {
    return resolveStephanosBackendClientTarget(runtimeContext).resolvedBaseUrl || '';
  } catch {
    return '';
  }
}

export function useSharedWorkspaceDashboardFeed(runtimeContext, { scope, timeoutMs, intervalMs, enabled = true }) {
  const path = scope === 'full-history'
    ? '/api/shared-workspace/dashboard-feed?scope=full-history'
    : '/api/shared-workspace/dashboard-feed';
  const destination = effectiveDestination(runtimeContext);
  const [routeRevision, recheckRoute] = useReducer(revision => revision + 1, 0);
  // A new object for every distinct route/scope generation, including A→B→A.
  // Equivalent status objects must not restart an unchanged effective route.
  const generation = useMemo(() => ({ destination, path, enabled }), [destination, path, timeoutMs, intervalMs, routeRevision, enabled]);
  const latestContext = useRef(runtimeContext);
  const committedGeneration = useRef(null);
  const activeObservation = useRef(null);
  const [result, setResult] = useState(null);

  // Commit synchronously retires the previous observer, before passive
  // cleanup or any old response, focus event, or timer can admit work.
  useLayoutEffect(() => {
    committedGeneration.current = generation;
    return () => {
      if (committedGeneration.current === generation) committedGeneration.current = null;
      if (activeObservation.current?.generation === generation) activeObservation.current.retire();
    };
  }, [generation]);

  useEffect(() => { latestContext.current = runtimeContext; }, [runtimeContext]);
  useEffect(() => {
    if (committedGeneration.current !== generation) return;
    setResult(null);
    if (!generation.enabled) return;
    let disposed = false;
    let timer = null;
    const lifetime = new AbortController();

    const routeStillCurrent = () => {
      if (disposed || lifetime.signal.aborted || committedGeneration.current !== generation) return false;
      if (effectiveDestination(latestContext.current) === generation.destination) return true;
      // No stale payload survives while React commits the replacement generation.
      lifetime.abort();
      if (timer !== null) clearTimeout(timer);
      timer = null;
      setResult(null);
      recheckRoute();
      return false;
    };
    const refresh = async () => {
      timer = null;
      if (!routeStillCurrent()) return;
      try {
        if (!generation.destination) {
          setResult({ generation, feed: null, state: 'OFFLINE' });
          return;
        }
        const response = await requestStephanosBackend({
          path: generation.path, runtimeContext: latestContext.current,
          timeoutMs, signal: lifetime.signal, requireExactResponseUrl: true,
        });
        if (!routeStillCurrent()) return;
        // Bind displayed records to the actual successful transport, not an
        // assumed destination from earlier props or a newly selected fallback.
        if (response.transport?.successfulBaseUrl !== generation.destination) {
          setResult(null);
          return;
        }
        setResult({ generation, feed: response.json || null, state: response.json ? 'RECEIVED' : 'NO_RESPONSE' });
      } catch {
        if (routeStillCurrent()) setResult({ generation, feed: null, state: 'OFFLINE' });
      } finally {
        if (routeStillCurrent()) timer = setTimeout(refresh, intervalMs);
      }
    };

    const observation = { generation, retire: () => {
      if (disposed) return;
      disposed = true;
      lifetime.abort();
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', routeStillCurrent);
        window.removeEventListener('storage', routeStillCurrent);
      }
      if (activeObservation.current === observation) activeObservation.current = null;
    } };
    activeObservation.current = observation;
    void refresh();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', routeStillCurrent);
      window.addEventListener('storage', routeStillCurrent);
    }
    return observation.retire;
  }, [generation, timeoutMs, intervalMs]);

  const current = result?.generation === generation ? result : null;
  return { feed: current?.feed || null, state: current?.state || 'CONNECTING' };
}
