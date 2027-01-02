// UI lifecycle only, per mounted tile. This poller does not add cancellation or replay; the client timeout remains.
// No new read starts until the prior promise settles, and only while
// the panel is visible, expanded and not handling an explicit operator action.
export function createGamingResourcePoller({
  read, onStart = () => {}, onResult, onError,
  schedule = (fn, delay) => setTimeout(fn, delay),
  cancel = (id) => clearTimeout(id),
  intervalMs = 5000,
}) {
  const skipped = Symbol('read-not-started');
  let active = false;
  let busy = false;
  let epoch = 0;
  let timer = null;
  let inFlight = null;
  let pendingImmediate = false;
  const eligible = () => active && !busy;
  const clear = () => {
    if (timer !== null) cancel(timer);
    timer = null;
  };
  const scheduleNext = () => {
    clear();
    if (!eligible() || inFlight) return;
    timer = schedule(() => {
      timer = null;
      void refresh();
    }, intervalMs);
  };

  function refresh() {
    if (!eligible()) return Promise.resolve();
    clear();
    if (inFlight) {
      if (inFlight.epoch !== epoch) pendingImmediate = true;
      return inFlight.promise;
    }
    pendingImmediate = false;
    const current = { epoch, promise: null };
    inFlight = current;
    current.promise = Promise.resolve()
      .then(() => {
        if (!eligible() || current.epoch !== epoch) return skipped;
        onStart();
        return read();
      })
      .then(result => {
        if (result !== skipped && eligible() && current.epoch === epoch) onResult(result);
      }, error => {
        if (eligible() && current.epoch === epoch) onError(error);
      })
      .finally(() => {
        inFlight = null;
        if (!eligible()) return;
        if (pendingImmediate) {
          pendingImmediate = false;
          void refresh();
        } else scheduleNext();
      });
    return current.promise;
  }

  function setViewActive(value) {
    const next = value === true;
    if (active === next) return false;
    active = next;
    epoch += 1;
    clear();
    pendingImmediate = active;
    if (eligible()) void refresh();
    return true;
  }

  function beginAction() {
    if (busy) return false;
    busy = true;
    epoch += 1;
    clear();
    pendingImmediate = false;
    return true;
  }

  function endAction({ refreshImmediately = false } = {}) {
    if (!busy) return;
    busy = false;
    if (!eligible()) return;
    if (refreshImmediately || pendingImmediate) void refresh();
    else scheduleNext();
  }

  return Object.freeze({ refresh, setViewActive, beginAction, endAction });
}
