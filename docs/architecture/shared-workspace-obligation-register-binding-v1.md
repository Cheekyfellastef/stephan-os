# Existing-owner obligation register binding

This is bounded source preparation for #3624, the existing completion loop,
and #1290, the Shared Agent Workspace. It adds an explicit composition point
to the existing engineering recovery hook. It does **not** implement a new
register, discover the private incumbent host, or claim native enrollment.

## Observed gap

At protected main `09fa7e41e7121ab4eae5a56ca91da919a95fe0a9`,
`engineeringEventHooks` reads only `owner.attempts()` through
`bindNativeEngineeringContinuationV1`. A canonical obligation omitted from
that admitted-attempt list is invisible to the hook.

The source tree contains no production construction of that owner or caller
of the native engineering binder. The existing #3624 canonical issue records
therefore remain the broader register; this change does not substitute the
orchestrator construction-mission store for it.

`engineeringJournal(root)` has exactly `put(record)` and
`read(key, kind = RECEIPT)`. It has no `scanDirectory` or `readFile` method.
The dashboard's receipt reader intentionally selects operator-decision
receipts, not engineering ownership follow-ups. Neither a Markdown scan nor
that dashboard projection is a qualified register adapter.

An existing `OWNER-FOLLOWUP-V1` receipt can retain a missing-owner obligation
for an authenticated original attempt. Its immutable facts include the
original hold, retained owner, `RECONCILE_EXISTING_OWNER`,
`transferState: NOT_ACCEPTED`, and `executionAuthority: false`. It cannot
represent an unrelated request that has never been admitted, and its presence
does not prove the owner is still missing now.

## Explicit host contract

The native composition may supply one new optional function:

```js
bindNativeEngineeringContinuationV1({
  root,
  client,
  router,
  owner,
  reconcileRegister,
});
```

The same parameter is accepted by `engineeringEventHooks`. It is not an
inferred `owner.obligations()` or other purported existing method. No source
call site binds a production implementation in this change.

The function receives an immutable context with exactly:

```text
trigger: RECONNECT | FOREMAN
current: () => boolean
```

It must reconcile the incumbent's **existing canonical register**, using its
real record reader, original identities, current owner/claim evidence, and
existing qualified callbacks. The host must preserve the canonical record
and durable deduplication across process restart. No callback return value is
used as a grant, acceptance, attempt, inventory or completion proof.

The `current()` predicate reports only whether this local connection
generation and bounded callback scope remain current. The scope ends when
the callback settles, the wait expires or the generation changes. It is not authentication,
enrollment, a resource grant or execution permission. A legitimate owner must
check it before any applicable effect, alongside its existing authority and
custody gates, and await the work it starts. This seam cannot cancel an external operation that already
started; an uncertain effect retains its original identity and needs actual
owner reconciliation.

Before making this callback available, the incumbent must supply:

1. The actual private host/factory and exact canonical register reader.
2. Stable original record IDs and current owner/claim/pickup/terminal lookup.
3. Its existing durable lock or idempotency mechanism for corrective work.
4. The real bounded callback that observes unknown outcomes without resending
   them, and requests an admitted correction only through the existing owner.
5. A native proof that an obligation outside `owner.attempts()` survives a
   restart and reaches that owner without a fabricated attempt or acceptance.

These are concrete missing bindings, not requests for another ledger,
controller, queue, scheduler or source-authority lane.

## Ordering, uncertainty and compatibility

On reconnect and an existing Foreman wake, the hook invokes this callback
before taking a fresh `owner.attempts()` snapshot. Only the owner's real
returned attempts enter normal engineering recovery. Terminal notifications
and gap recovery keep their existing per-channel behavior.

Concurrent wakes share one in-flight callback. Closing or reconnecting
invalidates the old `current()` predicate but retains that in-flight call;
changing generation is not evidence that an earlier effect did not happen.

The wait is bounded at five seconds. A pending callback becomes `UNKNOWN`,
its predicate becomes false, and independently admitted attempts can continue
through their original gates. Further wakes do not start another callback
while that call remains unresolved. After actual settlement, a later cycle
may ask the same incumbent to reconcile again; durable no-resend decisions
belong to that incumbent and its original journal.

The hook, native binder result and prepared local gateway expose the read-only
`getRegisterReconciliation()` observation of the last invocation:

| State | Meaning |
| --- | --- |
| `UNBOUND` | No canonical-register callback is supplied; no empty-inventory claim. |
| `RECONCILING` | The supplied callback is in progress. |
| `RETURNED` | That callback returned in the current generation and time bound. This is not register completeness or outcome acceptance. |
| `UNKNOWN` | A supplied callback has not been observed yet, failed, exceeded the wait, or lost its generation; original uncertainty remains. |

Every observation has `executionAuthority: false` and
`completionProven: false`. Exceptions are reduced to closed blocker codes;
private error text is not exposed. Existing attempt-result arrays remain
unchanged. Missing, failed or pending register work does not silently disable
the existing admitted-attempt recovery route.

A settled `RETURNED` observation can remain after disconnect or close. It is
a historical callback result, not current connection health, current register
coverage or permission to reuse its expired `current()` predicate.

## Source verification and limits

The focused hook tests exercise:

- Explicit `UNBOUND` without hiding admitted work.
- Zero admitted attempts with an existing durable missing-owner follow-up.
- Owner correction preceding a fresh attempt snapshot, using the existing
  continuation engine and journal in a fixture.
- A retained ambiguous send across duplicate wakes and a new hook instance,
  with one send fence, no resend, and no false ACK or commissioning record.
- One in-flight callback across reconnection, stale generation withdrawal,
  bounded pending work, failure isolation and no callback after close.
- Explicit native-binder forwarding and the local host's read-only status.

Run them with the existing owner-follow-up, continuation and process-crash
suites:

```text
node --test shared/agents/sharedWorkspaceObligationRegisterHookV1.test.mjs shared/agents/sharedWorkspaceOwnerFollowUp.test.mjs shared/agents/sharedWorkspaceEngineeringContinuationV1.test.mjs shared/agents/sharedWorkspaceEngineeringContinuationCrashRecoveryV1.test.mjs
```

The test-owned callback is deliberate. It proves this composition seam and
preservation of existing durable engine behavior; it does not prove a native
canonical-register implementation, unattended Foreman enrollment, a real
overdue obligation correction, or fleet-wide completion enforcement. Those
remain open under the original #3624 owner until the genuine private binding
and live acceptance evidence exist.
