# Routine release lane pilot (Goal #1574)

Status: proposed and non-authoritative. The operator approved preparing and testing this limited lane on 6 December 2026. Nothing here changes branch protections, protected-environment approvals, current merge authority or deployment rights.

## Decision

Use one existing protected release path for small, reversible changes. Do not require a second conversational approval for a change already covered by bounded standing approval. Keep focused tests, required relevant CI, one independent exact-head review, rollback readiness and a real entry-point check. Carry the existing authenticated review and operator evidence through one currently qualified transport; do not add a second queue, writer, reviewer or source of truth.

For the first pilot admit only PR #3622 at head 27db2f0a8951ddecba64f1fbd73d3f95462871e9, base 7736df40b21076f341fe37c40db985801e8c6fbb, tree d137e6dc72fdc094afaecf4fc8f78164d5db3e84, with exactly the two existing launcher server/test blobs. Its only user-facing change is an exact local redirect from /index.html/ to /index.html with query preservation. Recheck identifiers from GitHub, not supplied PR prose. The exact pilot cannot authorize a new path shape, changed destination, other commit or later base.

Any new routine recipe needs protected policy review and an exact scope. Credentials, permissions, authentication, native services, state migrations/deletions, recovery authority, release workflow or policy changes, external or wildcard routing, and mixed/ambiguous changes keep the existing stricter path. In particular this policy change itself uses the stricter path. Never auto-classify by filename, PR label or self-reported risk.

## Commissioning

1. In dry-run, the existing #1574 steward verifies the exact PR and immutable reviewer receipt. The companion test is only a decision-table specification; fixture booleans are not proof, and the test grants no authority.
2. Use the existing protected executor and any required designated operator approval. Missing or inactive transport, stale identity, unqualified review or a failed required check holds release. Do not use direct merge, force push, self-review or a reset as shortcuts.
3. Preserve working build and state, then deploy the reviewed source once through the existing authorised ignition path. In fresh Edge, prove the original URL redirects, the launcher loads and preexisting behavior still works. Roll back only through the verified, supported route when necessary. Report accepted, merged, deployed and verified separately.
4. Compare this real release against the old workflow before adopting a permanent routine recipe. Keep docs, governing source and runtime behavior aligned. Until that change is independently reviewed and commissioned, current rules remain in force.
