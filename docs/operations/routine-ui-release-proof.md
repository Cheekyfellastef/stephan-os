# Routine UI release proof

This is an experience-quality checklist for the existing UI release owner, not a deployment or authorization mechanism.

1. Build from the exact qualified source in an isolated checkout, preserving unrelated local work. Run the existing UI build and distribution verification there.
2. On Battle Bridge, run the read-only entry check against the already-running local launcher. It reports each fixed workspace entry, including a shared stale-build failure even when the launcher itself responds.
3. Adopt through the existing qualified local UI release process. Do not relabel stale assets, discard source changes, restart unrelated services, or bypass existing protections.
4. Run the same entry check again. Verify the actual browser opens each affected normal tile, renders the expected workspace, and accurately labels unavailable data. Reachability is not rendering or current telemetry.
5. Retain the source/build identity, entry report and browser result. Mark complete only after normal user entry points work.

Commands for the entry check and its deterministic fixture tests:

- npm run stephanos:ui:entry-check
- npm run stephanos:ui:entry-check:test

The entry check uses fixed local read-only GETs, requires no new dependency or paid service, and does not start, build, install, restart or deploy anything. Its success is reachability only. Existing review, runtime identity and approval boundaries remain unchanged. The list covers the launcher, seven shared runtime destinations and four separate workspace entries, not the entire feature estate.
