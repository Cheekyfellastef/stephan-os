# Stephanos Master VR Splash — isolated source prototype

Owner: existing VR Research Lab programme #1597, VR Research Agent #1723 and Battle Bridge worker #1595. This source-only handoff is based on main `6b6decd113751936098ece829bbe2fc7dc94076c`, inspected 22 December 2026. No shortcut installer, existing daughter, game, Governor, root entry, app registration, or deployment was changed.

## Run the safe preview

From this directory, with Node 20+:
```sh
node --test model.test.mjs preview.test.mjs
node preview.mjs
```
Open the printed loopback URL. There is no game execution endpoint, native shell bridge, scheduler, mutation or telemetry writer. The initial view deliberately shows UNKNOWN (historical evidence only). Click a card to enter its dedicated daughter. Mouse, keyboard, standard-mapped Xbox Gamepad API: arrows/D-pad/left stick navigate, A/Enter activates, B/Esc backs out. Large DOM buttons also accept normal pointer events for future Quest Touch ray input; no WebXR integration is claimed.

The optional Windows observer reads existing shortcut metadata, source receipt/profile, executable-derived original game icons and advisory Governor receipt; it does not run the Governor, write a receipt, call Save(), or run either game. Its output is private local observation, not deployment proof. From a **reviewed isolated checkout** on Windows:

```powershell
powershell.exe -NoProfile -File .\observe-windows.ps1 | Set-Content -Encoding UTF8 "$env:TEMP\master-vr-observation.json"
node preview.mjs --snapshot "$env:TEMP\master-vr-observation.json"
```
The optional redirected file is an operator-local read-only snapshot; never commit it (contains personal paths and local icons). Click Refresh after regenerating. The preview server is loopback-only and fixed GET/HEAD allowlist. `/index.html` redirects to the canonical Lab source in standalone preview; in the incumbent Lab directory the relative link resolves to the existing Lab UI.

### Daughter rule

Every game added or created MUST have its own daughter screen, technology sections and provenance/evidence. The registry validates unique IDs, shortcut names, daughter metadata, icon source and technology themes. Add a game entry and register its exact native/approved identity validator and narrow read-only observer; unknown games render a daughter but cannot delegate until their contract is implemented. No arbitrary executable/URL fields. No duplicated per-game launch args or gaming policies. Each daughter is a presentation and technology extension point, not a separate autonomy controller. Technology descriptions are research subjects, not achievement flags; Lab remains the canonical knowledge/evidence store.

- **Starfield:** existing `Starfield VR.lnk` -> `launch-starfield-vr-with-splash.ps1`, using installer receipt v2's exact target, arguments, working directory, profile, source head and wrapper hash. Native daughter continues to own provider cards and launch policy. Its game launcher calls existing Governor PrepareGaming; master never does.
- **RDR2:** dedicated daughter workspace prototype around `RDR2 VR - Hands Free.lnk` (NOT original Steam shortcut). Evidence #3708 comment 7928307061 records the SHA-256 of the installed helper and states game acknowledgement and underlying Vulkan tracking remain unverified. Direct launcher starts the game, unlike Starfield splash. Preserve observed exact target, arguments, working dir; compare helper binary against recorded hash. No game acknowledgement or fix is inferred. Existing Governor recognizes validated Steam RDR2 game process; #3709 and merged #3710 are not evidence of live protection.
- **Icons:** actual icon extracted from local Starfield profile game executable or RDR2 Steam uninstall registry's install directory, without distributing game assets. If unavailable, show textual fallback explicitly tagged. No substitute artwork.
- **Status:** UNKNOWN (no snapshot), STALE (older than five minutes or future timestamp), MISSING (shortcut/dependencies), UNVERIFIED (identity/receipt mismatch), ENTRY_VERIFIED (local snapshot matches entry contract, **not gaming readiness**). Governor receipt freshness is 30 seconds and phase is advisory only; no admission inferred. No promotion of historical or synthetic evidence to runtime proof.

## Owner integration contract

`makeHandoff` emits immutable-input fields for the existing shortcut only. `requestDaughter` requires exact known entry, recent observation, explicit confirmation and injected host callback. Preview's only callback records a message; it **cannot execute**. For both daughters, owner must bind to incumbent reviewed Windows handoff path, re-resolve/recheck the exact desktop shortcut and its target/arguments/working directory/source identity immediately before any native handoff, retain its own duplicate launch protection, and use existing admission/resource protections. Do not reconstruct command lines or use shell strings, do not open the original Steam shortcut as fallback. RDR2's direct launch requires its own deliberate opt-in (not card expansion). Confirm game acknowledgement and VR readiness via the existing Lab/worker and Governor proof routes. Do not implement an HTTP execution endpoint. Owner must separately review/approve native integration, including shortcut/icon observation, actual Xbox hardware and Quest Touch mapping, and exact build/served/runtime outcome before commissioning.

## Proven / outstanding

- 12 core deterministic unit tests: registry/daughter invariants, selector, missing/unknown/stale, exact arguments, receipt/tampering, RDR2 hash, preview callback and controller edges.
- Local HTTP integration test confirms no launch POST/GET route, no PowerShell source exposure, no absent snapshot promoted.
- Browser verification script supplied; browser binary absent in this execution environment. Visual rendering, native observer (PowerShell unavailable), hardware gaming/VR and actual icon extraction require incumbent Windows/browser verification. No live execution tested.
- Risk tier: presentation/standard source projection; native integration remains separate review. Applicable laws: separate entry/runtime truth, shared state, proof of done and zero-faff. No new durable authority or competing writer.

Evidence/source references: [Starfield installer](https://github.com/Cheekyfellastef/stephan-os/blob/6b6decd113751936098ece829bbe2fc7dc94076c/scripts/windows/install-starfield-vr-desktop-shortcut.ps1), [delivery truth probe](https://github.com/Cheekyfellastef/stephan-os/blob/6b6decd113751936098ece829bbe2fc7dc94076c/scripts/starfield-vr-delivery-truth-probe.mjs), [Governor](https://github.com/Cheekyfellastef/stephan-os/blob/6b6decd113751936098ece829bbe2fc7dc94076c/scripts/windows/run-vr-resource-governor.ps1), [RDR2 installation note](https://github.com/Cheekyfellastef/stephan-os/issues/3708#issuecomment-7928307061).

## Requested native installation continuation (22 December)

The operator has now authorised review and commission of the master and both daughters. This branch adds the user-session WinForms embodiment, with a **new** `Master VR Splash.lnk` only. It uses the same registry, observer and model over bounded stdin using `native-entry-plan.mjs` — no listener, controller, queue, or duplicated launch policy. The master card opens the existing native Starfield daughter by the original shortcut; the RDR2 card opens a distinct daughter workspace; only an explicit confirmed RDR2 Start action opens the existing hands-free shortcut. No game is required to prove the master or either splash. The actual RDR2 game acknowledgement and VR gameplay acceptance remain separate.

Native owner checks (in reviewed isolated Windows checkout; PowerShell parser tests may run independently of the desktop):
```powershell
node --test model.test.mjs preview.test.mjs native-entry-plan.test.mjs
powershell.exe -NoProfile -File .\native-windows-proof.ps1
powershell.exe -NoProfile -STA -File .\native-windows-proof.ps1 -Render
powershell.exe -NoProfile -File ..\..\..\scripts\windows\install-master-vr-splash-desktop-shortcut.ps1 -WhatIf
```
Require actual qualified Windows specialist review and protected merge on the exact native commit before creating the Master shortcut. Using the owner-approved post-merge checkout, run the installer, read back the exact master shortcut and source identity, open normal Master entry, navigate into existing Starfield VR splash without selecting a provider, return, navigate into RDR2 VR daughter without Start, verify controller focus/back, icon source and no changes to original shortcuts. Record separate live acceptance for each. Native proof mode deliberately never opens the installed Starfield splash and cannot substitute for that acceptance. The Master requires an installer receipt for the current Starfield source head. Older receipts stay blocked until refreshed or a complete executable dependency closure is independently pinned; source/target/argument drift still blocks. Do not rewrite a daughter to make the master pass. Original executable icons unavailable on source-only runs must remain labelled unavailable.

Windows native embodiment has input-only XInput D-pad/A/B handling (mouse and keyboard as alternatives); physical Xbox/gamepad and Quest Touch acceptance still require device proof. The master native installation adds no running background controller. Source review/independent review/merge do not prove install or normal-entry runtime acceptance. No provider launch or RDR2 Start should be used to verify the splash screens.
