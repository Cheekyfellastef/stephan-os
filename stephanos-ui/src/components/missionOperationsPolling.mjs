// UI reads only, per mounted panel. Abort is browser-side, not proof backend work stopped.
export function createMissionOperationsPoller({ getContext, read, onState,
  schedule = (fn, ms) => setTimeout(fn, ms), cancel = id => clearTimeout(id), intervalMs = 5000, observationTimeoutMs = 30000 }) {
  let mounted = false, context = null, epoch = 0, timer = null, inFlight = null, pending = false, held = false;
  const clearTimer = () => {
    if (timer !== null) cancel(timer);
    timer = null;
  };
  const visible = () => mounted && context?.visible;
  const periodic = () => visible() && context.open;
  function reportHold() {
    if (!mounted) return;
    onState({ type: 'hold', key: context.key, waiting: Boolean(inFlight) });
  }
  function reconcile() {
    const next = getContext();
    const change = !context || next.key !== context.key || next.visible !== context.visible || next.open !== context.open;
    const deliberateReopen = context && !context.open && next.open && next.visible;
    context = next;
    if (!change) return false;
    epoch += 1;
    clearTimer();
    if (held && deliberateReopen && !inFlight) held = false;
    pending = !held && periodic();
    if (held) reportHold();
    else if (mounted) onState({ type: 'scope', key: next.key, active: periodic() });
    return true;
  }
  function scheduleNext() {
    clearTimer();
    if (!periodic() || inFlight || held) return;
    timer = schedule(() => {
      timer = null;
      reconcile();
      if (periodic() && !held) pending = true;
      pump();
    }, intervalMs);
  }
  function pump() {
    if (!pending || !visible() || inFlight || held) return;
    pending = false;
    clearTimer();
    const requestContext = context;
    const requestEpoch = epoch;
    const skipped = Symbol('not-admitted');
    const flight = { epoch: requestEpoch, controller: new AbortController(), deadlineTimer: null, timedOut: false };
    inFlight = flight;
    flight.promise = Promise.resolve().then(() => {
      reconcile();
      if (!visible() || epoch !== requestEpoch) return skipped;
      onState({ type: 'start', key: requestContext.key });
      flight.deadlineTimer = schedule(() => {
        flight.deadlineTimer = null;
        flight.timedOut = true;
        held = true;
        pending = false;
        clearTimer();
        // Only browser cancellation is requested; backend execution is unknown.
        flight.controller.abort();
        reconcile();
        reportHold();
      }, observationTimeoutMs);
      return read(requestContext, flight.controller.signal);
    }).then(result => {
      reconcile();
      if (!flight.timedOut && result !== skipped && visible() && epoch === requestEpoch) {
        onState({ type: 'result', key: requestContext.key, result });
      }
    }, error => {
      reconcile();
      if (!flight.timedOut && visible() && epoch === requestEpoch) onState({ type: 'error', key: requestContext.key, error });
    }).finally(() => {
      if (flight.deadlineTimer !== null) cancel(flight.deadlineTimer);
      inFlight = null;
      if (!mounted) return;
      if (held) { reportHold(); return; }
      if (pending && visible()) pump();
      else scheduleNext();
    });
  }
  function sync() {
    reconcile();
    pump();
  }
  function resume() {
    mounted = true;
    context = null;
    sync();
  }
  function suspend() {
    mounted = false;
    epoch += 1;
    clearTimer();
    pending = false;
  }
  function refresh({ afterCurrent = false, expectedKey } = {}) {
    reconcile();
    if (visible() && (expectedKey === undefined || context.key === expectedKey)) {
      if (held) {
        // No automatic resumption after unresolved timeout; only an explicit
        // visible refresh following browser settlement (or a deliberate reopen).
        if (inFlight || afterCurrent) { reportHold(); return; }
        held = false;
      }
      if (afterCurrent && inFlight?.epoch === epoch) {
        // A pre-action observation cannot become the post-action readback.
        epoch += 1;
        onState({ type: 'start', key: context.key });
      }
      if (afterCurrent || !inFlight || inFlight.epoch !== epoch) pending = true;
      clearTimer();
    }
    pump();
  }
  return Object.freeze({ sync, resume, suspend, refresh });
}