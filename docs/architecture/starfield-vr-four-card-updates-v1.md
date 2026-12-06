# Starfield VR four-card launcher and update preparation

This change continues [#1769 — Goal: Starfield VR Operator Test Readiness Mission Orchestrator V1](https://github.com/Cheekyfellastef/stephan-os/issues/1769), [#1904 — Goal: Starfield Mod Guardian and Conversational Mod Operations V1](https://github.com/Cheekyfellastef/stephan-os/issues/1904), and the existing `starfield/paired-owner-integration` source lane in PR #3550. The operator requested build and commissioning on 3 December 2026. Existing foreground handoff, monitor custody and cleanup repairs remain part of the same candidate.

## Operator behaviour

The existing desktop entry opens four independent cards:

| Card | Identity | Admission |
| --- | --- | --- |
| VorpX Baseline | `vorpx` | Existing verified profile and launch gates |
| MutaR / OpenXR | `mutar-openxr` | Existing MutaR profile and pinned OBSERVE adapter |
| Hybrid / Stephanos VR | Existing native monitor | Attended monitor workflow; headset readiness remains separately unproven |
| Starfield2VR | `starfield2vr`, `Kingmemarley/Starfield2VR` | Dedicated profile and qualified package, exact game/provider identity, Steam distribution, Meta OpenXR and Meta Air Link |

The fourth card does not reuse MutaR's profile or claim a successful local headset test. It currently displays **COMPATIBILITY PROOF PENDING** and remains unavailable because the authenticated native qualification adapter is not yet commissioned. `inspectStarfield2VrNativeQualification()` accepts no caller authorization and enforces the same typed hold in both the slot writer and launch policy; self-consistent JSON cannot enable either. Shared research may inform Hybrid without removing the separate card. The launch profile resolves to `starfield-vr-launch-profile-starfield2vr.json` beside the existing profiles.

The secondary **Updates** panel shows current and candidate versions, status and release notes. **Check now** bypasses the automatic check interval. **Keep this version** pins the current provider version; **Allow newer versions** releases that pin. Experimental releases require a separate per-provider opt-in. The **Use previous version** control is present but remains disabled until a native rollback executor is commissioned.

Automatic checking starts asynchronously when the splash opens. Successful checks are limited to once per 24 hours for each provider; failed or deferred attempts become eligible after five minutes. Checking one provider does not suppress the other. A channel preference change automatically requests a new guarded check. This adds no scheduler, daemon, queue, new mission owner or required pre-play update. An update error never disables an otherwise available launch route. Gaming admission comes from the original governor's read-only `ObserveAdmission` action, never its reconciling `Status` action.

## Update implementation and authority boundary

`shared/agents/starfieldVrUpdatesV1.mjs` owns release selection, candidate identity and status projection. `scripts/starfield-vr-updates.mjs` is the fixed local adapter; it accepts only closed actions and provider IDs. It has no caller-selected path, URL, command, executable, proof, authority override or promotion option.

The initial feeds are the official [MutaR repository](https://github.com/mutars/starfield2vr/releases) and [Kingmemarley repository](https://github.com/Kingmemarley/Starfield2VR/releases). Stable releases are the default. A candidate requires exactly one matching OpenXR ZIP, a bounded asset size, the official repository download URL and GitHub's SHA-256 asset digest. Installers, symbols, OpenVR payloads, foreign redirects and ambiguous archives are rejected. Downloads have time and size limits; digest and byte count are checked before staging. Redirects are limited to the GitHub release asset hosts.

The original `starfield-vr-provider-cache.json` gains an `updates` projection with schema `stephanos.starfield-vr-updates.v1`. Existing `providers` entries remain unchanged. Candidate archives are digest-addressed beneath that cache's `providers/<provider>/updates/` directory. Preparation does not extract or execute an archive, replace a provider, overwrite a profile, modify a config, or touch a save. An OS-lifetime local IPC binding serializes updater writes without a persistent lock file: a Windows named pipe in production and a Linux abstract socket in hosted tests. It accepts no commands or data and exposes no TCP port. [Node's IPC lifetime contract](https://nodejs.org/api/net.html#ipc-support) explains cleanup on process exit. Unique temporary files are synced before atomic archive/manifest replacement; an interrupted download cannot become a final archive. Concurrent manifest edits or filesystem indirection hold the update.

Known upstream build metadata is a preliminary filter, not compatibility proof. MutaR `v2.0.1.Public` identifies Starfield `1.16.236`; Starfield2VR `v1.3.0` supplies an asset targeting `1.16.244`. A different, absent or unknown installed game build/distribution holds preparation. Future MutaR build mappings need evidence from the same original qualification owner.

Candidate identity binds provider, repository, version, release, archive digest/size, game build and distribution. Native qualification additionally needs exact game executable and extracted provider file hashes, runtime/transport, local patch preservation, dependencies, startup, save/load and rollback proof. The shared predicate also requires authenticated native authority and fresh gaming/VR/custody admission. It does not authenticate evidence or grant execution by itself. The existing Starfield operator-evidence classifier is read-only; supplied claims are not a qualification producer.

**Native qualification, automatic promotion and native rollback are not implemented by the discovery/staging adapter.** Their existing Mod Guardian owner must provide a genuinely qualified execution route. Until then the truthful terminal state is `STAGED_AWAITING_QUALIFICATION`, and rollback is `native-rollback-execution-not-commissioned`. No downloaded package is marked known-good merely to enable a button.

This preserves the accepted destination: latest proven compatible versions become active automatically after all original gates pass, outside gaming or held provider custody. It does not report that destination as already commissioned.

## Provider file transaction recovery

The existing slot writer now preserves the previous `dxgi.dll` and `openxr_loader.dll` images in its existing provider cache and records `PREPARED` in `starfield-vr-provider-slot-current.json` before changing either live file. `COMMITTED`, `RESTORING` and `ROLLED_BACK` describe the same transaction. A data-free OS-lifetime mutex binds the canonical game root, including callers using different manifest paths. Each live effect checks the exact current journal and fixed game context; a foreign journal or unknown live file stops the operation without adopting that state.

Interrupted transactions restore from the preserved prior images even if the proposed package has disappeared or become corrupt. Closed `--recover` and `--rollback` operations require the existing `--apply` intent. The writer retains previous images after successful installation, verifies those images before cleaning temporary backups, and never treats captured bytes as gameplay qualification. Restoration explicitly reports `nativeQualificationProven:false`, `packagePointerRestored:false` and `launchAllowed:false`. It does not activate the Updates panel's previous-version control or remove the Starfield2VR hold. Process-death recovery tests do not establish Windows power-loss durability.

## Verification and commissioning

Focused executable tests exercise candidate filtering, cross-provider rejection, game/distribution holds, download bounds and digest failures, redirect rejection, staging without changes to working providers/profiles/configs/saves, gaming deferral, persisted pin/experimental preferences, concurrency and filesystem indirection. Provider tests exercise the separate Starfield2VR qualification hold, captured-image restoration, actual child termination at each mutation boundary, loss of the proposed package, foreign journal replacement and preservation of the last valid backup. The updater projection is bounded to a single compact JSON line; the UI rejects duplicate/foreign provider entries and false boolean types.

The existing Windows CI job runs the real Windows PowerShell 5.1 splash fixtures and an opt-in hosted UI test. The latter opens the unchanged production splash in a disposable profile, exercises its actual event loop, four cards, provider selection and Updates/Close controls, captures both rendered forms, and requires an unchanged profile tree and zero surviving processes in its owned Windows job. Fixture versions are explicitly unqualified; the test never clicks launch, prepare or provider-mutation controls. Its receipts bind source and image identities and explicitly deny native-device commissioning. Actual CI results and image inspection are required before claiming this test passes. Source tests on Linux and hosted Windows interaction do not replace Battle Bridge commissioning. Required commissioning evidence remains:

1. Fresh exact-head independent review, including the affected Windows/provider authority, and protected merge.
2. Original-owner safe source sync with current resource and custody admission; preserve active Spatial work.
3. Shortcut installation bound to the merged source and complete consumed dependency list.
4. Live four-card layout, Updates interactions and asynchronous behaviour from the actual desktop entry.
5. Dedicated Starfield2VR package/profile qualification on the installed game build and runtime.
6. Native qualification/promotion/rollback implementation and proof under the original Mod Guardian owner.
7. Actual Quest 3 seated/controller/comfort acceptance where needed; never infer this from a source or simulated readiness result.

The project-wide `law-best-click-is-no-click-project-wide` applies throughout. Standing operator intent covers this in-scope implementation and commissioning; it does not supply missing source review, native admission or physical evidence.
