# Sovereign Music card browser proof

Bounded browser-capability slice of #2573 — Goal: Make Sovereign Commander absorb every Remote Commander capability.

## Registered route

Use the existing owner-approved `RUN_EXACT_HEAD_WINDOWS_BROWSER_PROOF` mailbox operation, with `proofScenario: MUSIC_CARDS_ARTWORK_EXACT_LINKS`. The existing exact PR identity, clean checkout, expected head, merged-main ancestry, served source/dist fingerprint, expiry and protected authority checks remain mandatory. No new executor, controller, mailbox, arbitrary URL, browser profile, JavaScript or shell command field is added.

The scenario uses the existing native Playwright runner with installed Windows Edge. The new scenario never falls through to legacy Codex dispatch, even if an integration object is supplied. A current-head source change is not installed capability or physical proof.

## What the evidence establishes

- Between one and twenty existing Listening Deck cards, including at least one verified Spotify track. Empty, oversized, duplicate or incomplete samples block.
- Exact Spotify/YouTube action destinations match the stored, permitted track identities. Generic service landing pages, mismatched IDs and spoofed hosts fail.
- Spotify cover images are actually loaded and agree with a same-track oEmbed overlay or metadata-verified catalogue record. Negative verification statuses cannot gain a Spotify cover or direct Spotify action.
- Resolved cards suppress redundant generic searches; unresolved cards retain truthful search actions.
- A positive iframe node sample survives the enrichment observation interval. The actual DOM callback records original/current counts, connected-original and exact-same-reference counts, and `UNKNOWN`, `CHANGED` or `PRESERVED`. Only positive equal counts with every original node still connected at the same index can be `PRESERVED`. Missing, zero or oversized samples remain unknown; no sample is clipped into proof. This does not assert audible playback or decoder progression.
- Metadata-only cards are legitimate cards. Their artwork/link checks may pass with no iframe, while the full identity-preservation scenario remains held with `MUSIC_CARD_IFRAME_OBSERVATION_UNAVAILABLE`. Never manufacture a track or playback iframe to obtain a positive sample.
- Reload retains the same card identities, destinations, artwork and iframe counts, with exact served source attested before and after. Iframe object identity is intentionally checked within a document, not across reload.
- Browser console/page errors fail the scenario. Public evidence contains bounded counts/states, derived booleans and hashes, not song identities, raw storage, credentials or console contents. The evaluator independently checks typed own-data observation fields and count/state consistency against the card summary; a true compatibility boolean alone is insufficient. Inherited facts, accessors, coercing objects and malformed observations cannot supply acceptance evidence.

Exact destination proof means agreement with canonical stored IDs. It does not independently prove Spotify catalogue title/artist correctness, provider availability, subscription entitlement, playback, or sound.

The iframe witness is an observation within the existing source/context evidence contract, not an authenticated native-context producer. A self-consistent raw packet does not replace the exact served-source, admitted-context, terminal receipt or protected approval gates. Iframe identity is measured before reload; post-reload persistence compares card/source fingerprints rather than references to objects in the old document.

## Real browser-state boundary — still requires commissioning

The current generic native runner creates an isolated browser context. The Music tile stores its cards in browser-local storage. The collector therefore requires an internal `realCardContextAdmitted` contract, defaulting to false, and the evaluator independently checks it. This is not an accepted public mailbox field. Until the existing-session witness is commissioned, the generic native invocation stops with `MUSIC_REAL_CARD_CONTEXT_NOT_ADMITTED` even if a fresh context happens to contain default/sample cards. An admitted but empty context stops with `MUSIC_REAL_CARDS_UNAVAILABLE_OR_OUT_OF_BOUNDS`.

The collector is reusable on an existing admitted local page/context. It does not seed songs, overwrite storage, intercept provider responses, discover arbitrary browser profiles, copy cookies or open a debugging listener. Existing user-authorized browser-session access or a separately reviewed, origin-scoped state witness must supply the real-card context before claiming operator-profile proof. Do not silently substitute fixtures or claim this source PR closes that transport gap.

## Qualification

1. Complete affected collector/evaluator, runner, dispatcher, mailbox and parity regressions, including bounded nonvacuity/state properties and malformed/inherited/forged witness negatives. Controlled real-DOM tests execute the exact production callback for empty, same, changed and detached samples; they are fixtures, not operator-profile acceptance. Keep the current visible Concierge collector and its eight DOM regressions intact.
2. Fresh qualified independent exact-head/base source review and every required protected ready/merge/operator gate. Preserve original PR #3166 — Add native Sovereign Music card browser proof with exact source attestation and goal ownership; source qualification does not close the native context admission gap.
3. Battle Bridge sync/build and exact served-head attestation.
4. Demonstrate the admitted real-card context with a terminal bounded receipt; empty isolated contexts remain blocked.
5. Run the scenario against real cards before and after reload; retain proof hashes and negative cases (missing image, wrong song destination, stale head, unavailable session). Protect gaming resources.

Lesson: a browser driver is only a mechanism. Exact served bytes, a positive real observed sample, operation-specific assertions and a terminal receipt establish capability. Universal comparison over an empty sample is not observation. A heartbeat, dispatch ACK or fixture success does not establish native acceptance.
