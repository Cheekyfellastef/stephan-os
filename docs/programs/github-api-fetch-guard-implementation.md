# GitHub fetch transport coordination

This implements the bounded fetch guard for Goal #1506 — Goal: Bounded ChatGPT Shared Workspace Participant Bridge V1 in the existing `goal-1506-github-api-efficiency` branch. It does not commission the bridge, grant source custody, or prove response publication.

## Root cause and shared invariant

The original candidate imported a nonexistent export in all three consumers, supplied a different fetch dependency name, and introduced a separate repository-path cooldown/cache store. Its first hold and cache writes failed on normal absent paths. Even after those write defects were repaired, implicit GET caching could replay an edited owner consent or moving PR as fresh authority. Reading a cloned body before the owner adapter also bypassed its decoded-byte and read-deadline bounds.

The invariant is: share GitHub **unavailability**, never implicit authority payloads. `githubObservationBrokerV1.mjs` remains the only cooldown authority. Its hashed repository paths, atomic writes, locking, monotonic deadlines and existing 30-second to 65-minute bounds apply to both CLI observations and fetch callers. The fetch adapter adds no filesystem store, response cache, timer, retry loop or publication authority.

## Transport contract

`guardGitHubFetch({ repository, baseFetcher, workspaceRoot, env, nowMs })` uses trusted host dependencies. Workspace and clock options are not accepted from a source task or owner comment.

- Before dispatch, an active canonical broker hold throws `GithubFetchGuardError` with `GITHUB_RATE_LIMIT_BACKOFF` and `requestDispatched: false`.
- The original input and init object, including the caller's AbortSignal, are passed to the exact supplied fetcher. Existing caller deadlines remain responsible for request and body cancellation.
- Normal responses retain their original identity, status, URL, headers and unread body. No response is cloned, parsed, replaced or cached, including repeated GETs with the same credentials.
- HTTP 429 records canonical backoff. HTTP 403 does so only with explicit Retry-After or exhausted-quota header evidence; ordinary permission denial remains the original response without poisoning repository quota.
- Retry-After seconds/date and exhausted primary-reset headers are evaluated at response time and bounded by the broker. A response cannot shorten a concurrently recorded longer hold.
- Failed or throwing hold persistence yields `GITHUB_RATE_LIMIT_HOLD_PERSISTENCE_FAILED` after the observed quota response. Lock contention and an existing shorter hold do not prove that the new deadline was retained. No process-local replacement authority is created.
- Upstream transport and cancellation exceptions retain their identity. Guard-generated holds and persistence failures are recognized explicitly by consumers; a known pre-dispatch write hold is never called an unknown write outcome.

The existing broker's explicit advisory discovery cache remains available to its callers with its original freshness/source metadata. This guard never promotes such cached observations into owner, PR, approval, or source-reservation evidence.

## Integration and proof

The authenticated GraphQL discovery, bounded GitHub source executor, and production mailbox owner reader use this adapter. Owner consent and mutable GitHub state still receive independent GET/re-GET observations, and its streaming/UTF-8/size/deadline checks remain intact. Test transports cannot mint production-authenticated owner observations.

Relevant complete deterministic suites:

```powershell
node --test shared/agents/githubApiFetchGuardV1.test.mjs shared/agents/githubObservationBrokerV1.test.mjs shared/agents/chatgptGithubAuthenticatedDiscoveryV1.test.mjs shared/agents/chatgptGithubGoalExecutorV1.test.mjs shared/agents/canonicalMailboxRotationOwnerControlGitHubV2.test.mjs shared/agents/canonicalMailboxRotationPublicDrainInputsV2.test.mjs shared/agents/stephanosCoreDaemonV1.test.mjs shared/agents/stephanosCoreDependencySelfHealV1.test.mjs
```

Regressions cover actual module linking and injected fetch selection; first-write cooldowns; shared CLI/fetch holds; seconds/date/reset headers and bounds; expiry and concurrent longer holds; shorter-hold lock contention and filesystem failure; independent credential/freshness reads; exact Request/init/Response/AbortSignal preservation; streamed owner byte limits and consent drift; cancellation; and suppression of GraphQL/source writes before dispatch. Fixtures use isolated temporary workspaces and real broker persistence. They demonstrate source logic, not live authentication, independent review, bridge commissioning or protected merge authority.

The preservation merge retains current-main Core fixtures, including the exact-head UI probe assertion. Unrelated historical unconditional probe stubs are not part of this change. Fresh exact-head independent review and protected execution evidence remain required for publication and merge.
