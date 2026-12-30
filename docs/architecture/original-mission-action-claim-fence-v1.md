# Original mission action claim fence

This is the distinct worker-fence continuation on PR #3648 — Goal #2002:
fence original mission families and recover committed projections. Its canonical
manual reconciliation, journal durability and alias classification remain the
baseline. The store selects that existing alias classifier when choosing a
mission lock path; state and journal paths retain their exact identity.

Production fresh migration remains held with
`MANUAL_WORKTREE_EXECUTION_DOMAIN_UNPROVEN` while an authenticated execution-domain
producer is unavailable. Committed current projection convergence runs under the
existing locks against authenticated current state and journal; it does not
readmit lifecycle work.

The original missions are `critical-2002-goal-building-self-hosting` and
`critical-1418-universal-chat-bootstrap`. Their admitted elastic aliases share
the original owner's lock for creation, state transitions, queue publication and
every action-kind pickup, including an alias whose original state file is absent.
No replacement mission, lock database, controller or authorization issuer exists.

Serialization alone does not exclude a historical coexisting family record. The
existing store family-exclusion policy therefore runs under that same lock before
precondition operations and event appends read or reconcile addressed state. This
also covers canonical publication and both pickup boundaries. Any competing
family state or journal name remains occupied, including partial, malformed,
terminal-looking or non-file entries. The guard reads no contents and follows no
entries. Its directory inventory counts every root entry, with a fixed 4096-entry
bound; incomplete inventory holds admission. Unrecognized mission families keep
their existing behavior. Creation and exact manual reconciliation retain their
existing guard placement, including the committed projection recovery branches.
Family identity comes from the normalized store path, so accepted uppercase
inputs cannot bypass the guard. A general worker poll reports the existing typed
family hold and continues to unrelated work; an exact selected grant stays held.

Before pending-to-processing rename, the worker validates a coherent outer,
payload, signed-claims, grant and execution-binding identity. Under the shared
lock it rereads the same pending bytes, derives the current canonical action and
adapter, validates any persisted/controller grant, and refuses an existing
processing owner. The selected grant is captured once per invocation and checked
again after awaited reads and synchronous custody checks. Signed authorization
timestamps are not regenerated; the existing executor independently verifies the
complete Ed25519 authorization and its validity period.

After rename, every original-domain action crosses the current-state fence again.
Non-agent signed actions cannot use the generic `NOT_AGENT_HANDOFF` result. Agent
pickup retains the canonical revision/phase compare and the existing final
`assertClaimCustody` store guard before recording `AGENT_DISPATCHED`. A changed
controller grant cannot publish running or return an executable signed claim.
Failures preserve the original pending or processing bytes and surface a typed
hold through the existing queue contract.

These guards do not prove that historical signed execution ended. A processing
claim, authorization reservation or unresolved handoff remains occupied. Live
qualified signed-executor observation, complete original queues and the bounded
authorization/execution ledgers remain necessary for any later migration or
retirement decision. Expiry and terminal-looking JSON never release custody.
The native keeper is a separately owned prerequisite; this patch does not publish
or commission it and introduces no native observation authority.

The reusable invariant is that equivalent owner identities share one admission
fence, and every admitted action kind proves current identity on both sides of
durable pickup. A passing rejection test alone is insufficient: acceptance also
requires the real canonical publisher, real signature verifier and current grant
positive controls. Disposable cross-process publication/revision/claim races and
the complete explicit source suites prove this source change; they are not a live
reconciliation, source lease release or material build receipt.
