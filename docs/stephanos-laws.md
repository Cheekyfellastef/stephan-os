# Stephanos Laws (Constitutional Layer)

Stephanos Laws are a durable architectural-law system that now exists in three synchronized forms:

1. **Repository law**: this doc, `docs/stephanos-guardrails-v2.md`, and AGENTS policy.
2. **Runtime law**: `shared/runtime/stephanosLaws.mjs` (machine-readable structured law objects).
3. **Human-visible law**: launcher-shell “Laws of Stephanos” section rendered from the runtime law source.

If these layers drift, the implementation is incomplete.

## Machine-readable law source

- Source of truth: `shared/runtime/stephanosLaws.mjs`
- Runtime renderer: `shared/runtime/renderStephanosLawsPanel.mjs`
- Launcher mount: `index.html#stephanos-laws-mount`
- Launcher wiring: `main.js` via `renderStephanosLawsPanel()`

Every law object includes:

- `id`
- `title`
- `shortStatement`
- `fullDescription`
- `category`
- `invariantType`
- `operatorImplication`
- `engineeringImplication`
- `relatedFiles`
- `testCoverageHint`
- `severity`
- `status`

## Layered architecture North Star

Stephanos is expected to evolve with explicit layers:

### Layer 1 — Universal entry truth
- Hosted/root landing page (`/`) is the universal doorway and launcher shell.
- It stays tile-first and stable.
- It is not the full brain of Stephanos.

### Layer 2 — Shared system truth
- Shared runtime/state contracts carry identity, continuity, memory, route context, and durable preferences.
- This layer is deeper truth than one launcher route.

### Layer 3 — Runtime embodiment truth
- Device/runtime embodiments can differ (desktop, tablet, phone, local node, hosted shell, etc.).
- Embodiment differences must still preserve one Stephanos identity and law model.

## Law categories

Current law categories:
- `entry`
- `routing`
- `runtime`
- `state`
- `build-truth`
- `diagnostics-boundary`
- `compatibility`
- `cross-device-architecture`
- `reality-forge`
- `operator-experience`

## Project-wide zero-faff law

**Zero Friction guardrail:** normal work should need no operator steps.

- **Best click is no click.** Safe discovery, hydration, routing, recovery, and routine orchestration should happen automatically.
- Hosted workspaces must prefer canonical automatic route discovery over asking the operator to enter a backend or bridge URL.
- Manual configuration is a break-glass fallback, not the normal experience.
- A repeated manual setup step is automation debt and should be promoted into a shared-runtime improvement rather than copied into another tile.
- Routine work within verified standing approval should take zero operator steps. Reuse existing proof, require only the applicable checks and independent review, and do not repeat approvals or review without changed scope, evidence, or risk.
- Keep unrelated work moving when one lane is blocked. Record recurring manual work and avoidable waits as automation debt with the existing owner. If intervention is necessary, surface one specific decision and why it matters.
- Automatic behavior does not weaken approval boundaries: consequential mutations, merges, destructive actions, credential changes, and other guarded actions still require their established authority checks.

- **Action first, reporting after.** Take the next authorized step with the existing owner, verify the result, then report. If a blocker remains, record who owns it and what will let the original work resume, fix or escalate it, and keep independent work moving. A report or handoff is not progress by itself. Ask first when a real decision or approval is required.

## Operator usage

Use the laws as your North Star when diagnosing regressions:

1. Open the **Laws of Stephanos** section in launcher shell and identify violated law IDs.
2. Check the law’s `relatedFiles` and `testCoverageHint` to focus investigation.
3. Re-run build/verify gates for build-truth laws.
4. Treat violations as architecture policy breaks, not cosmetic drift.

## Coding-agent usage

Every Stephanos project agent, chat and controller must load the canonical laws at startup and apply the laws relevant to its task; the project-wide zero-faff law is required across all tasks and surfaces.

1. Read `shared/runtime/stephanosLaws.mjs` first.
2. Preserve law invariants and categories.
3. Update laws/docs/tests together if behavior or policy changes.
4. Reference applicable law IDs in targeted guard logs where helpful.

`getStephanosZeroFaffPolicy()` projects the existing `law-best-click-is-no-click-project-wide` text into the identity kernel's AI system context and the universal project-chat bootstrap. The Shared Workspace relay must preserve the canonical behavioral description and operator boundary through compact `READ_CURRENT_STATUS` responses. Its `currentStateRef: '#/projection'` points to the enclosing goal/status/proof/fleet state instead of duplicating it inside the bootstrap; the standalone bootstrap still contains `currentState`. These are consumers of one law, not new authorities or stores.

Regression proof must cover the law's required presence, canonical behavioral text in the identity context, and the real bootstrap-to-relay serialized response with existing authority and size limits intact. Source tests and prompt delivery do not prove live adoption or successful behavior on every device; those claims still require installed/served and cross-surface outcome evidence under #1630 — Goal: Universal Intent Surface and Invisible Capability Routing V1.


## Reality Sync rationale (stale-screen lies)

- A green launcher UI can still be stale if a newer build/source truth exists but the screen has not reconciled.
- Constitutional requirement: runtime-visible Truth Panel must show `displayed truth` vs `latest detected truth`, stale/current state, and refresh trigger reason.
- Reality Sync must be explicit, operator-visible, and loop-guarded; never silent infinite refresh.
- The System Panel toggle (`Reality Sync / Auto Truth Refresh`) controls automatic reconciliation while preserving stale-state visibility.
- When localhost process truth drifts (marker/MIME/source-parity mismatch), supervised ignition restart handoff is allowed; if handoff is unavailable, Truth Panel must continue to report restart-required state.

## Operator panel ergonomics law application

- Runtime/operator popup panels are movable but remain within viewport bounds after restore.
- Panel coordinates and collapse states are persisted in shared session-memory layout state.
- Collapse affordance uses the same Stephanos knob pattern across panels for consistency with existing system controls.
- Laws panel and Build Proof panel are now in this same operator-panel family (draggable, knob-collapsible, resettable, and toggleable from System Panel popup).

## Memory architecture layer (durable continuity substrate)

- UI/session layout memory remains in `shared/runtime/stephanosSessionMemory.mjs`.
- Durable Stephanos memory lives in `shared/runtime/stephanosMemory.mjs` and exposes a shared AI/tile API:
  - `createRecord` / `saveRecord`
  - `getRecord`
  - `listRecords`
  - `updateRecord`
  - `deleteRecord`
- Current truth boundary is explicit: localhost + hosted each persist durable memory via the same contract, but cross-device sync requires a future server adapter.
- See `docs/stephanos-memory-architecture.md` for v1 adapter model and usage contract.

## Failure class spotlight: launcher import-structure regressions

- A prior launcher outage (Friday, March 27, 2026) was caused by duplicate import declarations in `modules/command-deck/command-deck.js`.
- Symptom pattern: diagnostics/laws still render, while launcher tiles vanish and module loader reports a syntax/module-load failure.
- Constitutional response: treat import-structure violations as law breaks and block with `npm run stephanos:guard:imports` during verify.

If an edit changes invariant-sensitive behavior and no law/tests/docs changes accompany it, the pass is incomplete.

## Reality Forge / Proof-of-Done law (v1)

- **Law statement:** Done means the intended reality is observed, not merely that code was changed.
- **Code completion vs reality completion:** build/verify indicates code-level integrity; visual and interactive tasks additionally require observed operator outcomes in runtime.
- **Operator-visible proof requirement:** from intended entry point, confirm target surface visibility, interaction behavior, and absence of critical browser errors before marking complete.
- **World Workspace example:** tile visible on launcher, workspace opens, 3D globe renders, rotate/zoom and layer toggles work, asset detail card opens, `three` module-specifier error absent, and demo/illustrative truth language is visible.
