// Pure comparison only. The caller authenticates the signed route and owns the
// game/attempt/host checks. No profile selection or system OpenXR changes.
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const id = value => typeof value === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value);
export function vrTransportEvidenceBlockers({profile, route, observed, attemptId, sessionId, nowMs, phase, process} = {}) {
  const blockers = [];
  const reject = (condition, code) => { if (condition) blockers.push(code); };
  const runtime = profile?.runtime?.openxrRuntime;
  const transport = profile?.transport;
  const pair = (transport === 'virtual-desktop' && ['vdxr','steamvr'].includes(runtime))
    || (transport === 'meta-air-link' && runtime === 'meta');
  reject(!pair || route?.transport !== transport || route?.openxrRuntime !== runtime, 'vr-route-mismatch');
  reject(!id(attemptId) || !id(sessionId) || route?.attemptId !== attemptId ||
    route?.sessionId !== sessionId || !id(route?.transportSessionId), 'vr-session-mismatch');
  reject(!digest(route?.manifestSha256) || !digest(route?.librarySha256), 'vr-runtime-identity-missing');
  reject(route?.active !== true || route?.simulated !== false, 'vr-session-not-active');
  reject(!['prelaunch','running','complete'].includes(phase), 'vr-phase-invalid');
  const stamp = Date.parse(route?.observedAtUtc);
  reject(!Number.isFinite(stamp) || !Number.isFinite(nowMs) || stamp > nowMs ||
    (phase === 'prelaunch' && nowMs - stamp > 30000), 'vr-route-observation-stale');
  if (phase !== 'complete') {
    reject(observed?.manifestSha256 !== route?.manifestSha256 || observed?.librarySha256 !== route?.librarySha256,
      'vr-observed-runtime-mismatch');
  }
  if (phase === 'running' || phase === 'complete') {
    const sample = observed?.child;
    reject(!Number.isSafeInteger(process?.pid) || process.pid < 1 || !id(process.createdFileTime)
      || sample?.pid !== process.pid || sample?.createdFileTime !== process.createdFileTime
      || sample?.attemptId !== attemptId || sample?.transportSessionId !== route?.transportSessionId
      || sample?.librarySha256 !== route?.librarySha256 || sample?.openxrRuntime !== runtime,
      'vr-child-runtime-mismatch');
  }
  return Object.freeze(blockers);
}
