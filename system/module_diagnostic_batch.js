// Private, ephemeral provenance for existing module-loaded entry diagnostics.
// No action or permission. Each actual bulk success emits an opaque, single-use
// metadata identity; unrelated reloads, workspaces and simulations are separate.
const provenance = new WeakMap();

export function beginModuleDiagnosticBatch(context) {
  const batch = { context, active: true, firstObserved: false, pending: null };

  return Object.freeze({
    nextMetadata() {
      if (!batch.active) return undefined;
      const metadata = Object.freeze({});
      provenance.set(metadata, batch);
      return metadata;
    },
    settle() {
      if (!batch.active) return;
      batch.active = false;
      // First diagnostic starts immediately. A second and later success requests
      // one fresh full scan at settlement. Neither scan blocks the loader.
      const pending = batch.pending;
      batch.pending = null;
      batch.context = null;
      if (pending) void pending();
    }
  });
}

export function observeBatchedModuleDiagnostic(context, metadata, scan) {
  const batch = provenance.get(metadata);
  if (!batch || !batch.active || batch.context !== context) return false;
  provenance.delete(metadata);
  if (!batch.firstObserved) {
    batch.firstObserved = true;
    void scan();
  } else {
    batch.pending = scan;
  }
  return true;
}
