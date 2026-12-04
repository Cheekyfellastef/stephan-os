# Starfield prelaunch recovery support

These internal components prepare the existing Starfield owner to recover a
never-launched monitor attempt that became stuck during cleanup. They preserve
the failed attempt and distinguish cleanup custody from game readiness.

This directory does not provide an executable recovery route. Nothing imports it
from the launcher, registers a capability, installs files, changes a provider,
releases a lock, starts Starfield or grants capture authority. The fixed native
host, authenticated issuer storage/transport, exclusion and exact-object journal
handoff still need implementation and qualification before live recovery.

## Components

| Component | Contract |
| --- | --- |
| `windows_retained_inputs.py` | Bounded reads through retained single-link file objects and namespace checks. |
| `windows_retained_processes.py` | Query/synchronize handles bound to PID and native creation time; signal precedes exit-code interpretation. |
| `windows_os_image_pins.py` | Separate fixed PowerShell/conhost image reader supporting OS hardlinks; fixed name/content retention, without claiming all-alias namespace immutability. |
| `windows_process_census.py` | Bounded process snapshot and observational PID graph; no ancestry or future-child proof. |
| `windows_command_observation.py` | Fixed two-PID PowerShell CIM helper with retained-handle bracketing and uncertain-child custody. |
| `prelaunch_process_arguments.py` | Full source-bound original launcher/bootstrap arguments; no loaded-memory attestation. |
| `windows_controller_handles.py` | Internal host-gated effect handles for exact original controllers; no standalone targeting surface. |
| `windows_prelaunch_debugger.py` | Host-gated, pre-armed debugger support for exact controller quiescence/retirement. Actual debugger-thread custody remains a host obligation. |
| `prelaunch_delegation_policy.py` | Pure recovery-specific record and exact issued-state parser. No authentication, publication or capability issuance. |
| `prelaunch_recovery_v2.py` | Pure same-owner state machine and receipt validator with explicit passive support-process exit obligations. |

The issuer and passive-process contracts in this directory are mandatory host
integration requirements. A dictionary, source hash, reviewed PR, model host or
saved GitHub snapshot does not satisfy those requirements. Existing v1 recovery
remains unchanged; v2 may replace its host binding only through qualified source
integration and the same original attempt/lock exclusion.

## Verification and evidence limits

The six component model files run individually with Python's
isolated, no-site, no-bytecode flags, both normally and with `-O`. They make no
native API calls and do not start helpers. They cover census bounds/failures,
helper lifetime, borrowed effect handles, debugger state, issuer history and
passive-exit receipt semantics.

`test_passive_reconciliation_composition.py` additionally combines the real v2
receipt validator with the canonical Journal and PairedJournal using temporary
files and a modeled host. It verifies cleanup-only pickup, rejected incomplete
support exits, fresh-environment refusal and retained partial consumption. It
does not qualify authentication, native exclusion or deletion.

The exact component sources were independently reviewed before packaging.
Private disposable Windows observations separately exercised retained files and
processes, debugger abort/retirement/thread-exit modes, the fixed CIM helper and
the bounded OS hardlink contract. Those observations are component evidence;
they do not qualify this directory as a complete native recovery host. Raw
process histories, private attempt archives and local native fixtures are not
published here. Failed experiments remain preserved in the original mission.

The reusable invariant is that every uncertain effect retains its original
owner, evidence and resources until independently proven terminal. Passive
support instances remain visible obligations with query/synchronize rights only;
their survival prevents reconciliation. Signal plus no host effects does not
identify an external cause of exit. All receipts preserve `BLOCKED_BEFORE_PROBE`
and confer no game-exit, normal-exit, fresh-launch, stereo-image or FPS proof.
