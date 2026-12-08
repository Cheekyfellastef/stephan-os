# Routine release lane pilot (Goal #1574)

Status: proposed and non-authoritative. The operator approved preparing and testing this limited lane on 6 December 2026. Nothing here changes branch protections, protected-environment approvals, current merge authority or deployment rights.

## Decision

Use one existing protected release path for small, reversible changes. Do not require a second conversational approval for a change already covered by bounded standing approval. Keep focused tests, required relevant CI, one independent exact-head review, rollback readiness and a real entry-point check. Carry the existing authenticated review and operator evidence through one currently qualified transport; do not add a second queue, writer, reviewer or source of truth.

For the first pilot admit only PR #3622 at head 27db2f0a8951ddecba64f1fbd73d3f95462871e9, base 7736df40b21076f341fe37c40db985801e8c6fbb, tree d137e6dc72fdc094afaecf4fc8f78164d5db3e84, with exactly the two existing launcher server/test blobs. Its only user-facing change is an exact local redirect from /index.html/ to /index.html with query preservation. Recheck identifiers from GitHub, not supplied PR prose. The exact pilot cannot authorize a new path shape, changed destination, other commit or later base.

Any new routine recipe needs protected policy review and an exact scope. Credentials, permissions, authentication, native services, state migrations/deletions, recovery authority, release workflow or policy changes, external or wildcard routing, and mixed/ambiguous changes keep the existing stricter path. In particular this policy change itself uses the stricter path. Never auto-classify by filename, PR label or self-reported risk.

## Route routine Windows fixtures by effect, not by language

The operator requested that routine changes not wait for a Windows specialist. The proposed policy keeps the normal required checks, Windows test run where applicable, independent exact-head review and protected release. It removes the extra specialist step only for a verified fixture-only delta. It does not turn a normal review into a specialist receipt and does not change any eligibility rule by itself.

- First dry-run on #3621 at head `8078fdf2e48354154b9c7877657659899b33f518`, base `7736df40b21076f341fe37c40db985801e8c6fbb`. The only escalated path is `src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs`: fixture count 16 to 17, one exact-presence assertion and a test rename. Review the complete PR separately; this finding must not mask any risky co-change or new finding.
- Before using the ordinary route, the trusted reviewer must verify complete diff and product build inclusion, and prove the fixture changes adjust data or add assertions without removing or relaxing checks, changing test execution, reaching live resources, or adding privileges or side effects. If any part is unknown, keep the existing specialist route. Do not use filename, labels, GitHub Actions success or the author’s statement as classification.
- Keep specialist review for executable Windows behavior, service or task changes, file/process custody, recovery, credential or permission changes, test changes that could hide a regression, workflow and review-policy code, and mixed or unclassifiable authority changes. Route independent eligible PRs in parallel; a specialist hold applies only to its own scope and actual downstream dependencies.
- Have the existing #1574 steward trial the decision in shadow mode with positive #3621 and negative cases (removed assertion, changed helper behavior, test compiled into product, changed installer, incomplete diff, stale head/base, and evidence from the implementer). Require fresh independent protected review of the policy change itself before any gate change. First live acceptance is a genuinely eligible PR proceeding through the regular protected route while a real Windows authority change stays held for specialist review.

## Commissioning

1. In dry-run, the existing #1574 steward verifies the exact PR and immutable reviewer receipt. The companion test is only a decision-table specification; fixture booleans are not proof, and the test grants no authority.
2. Use the existing protected executor and any required designated operator approval. Missing or inactive transport, stale identity, unqualified review or a failed required check holds release. Do not use direct merge, force push, self-review or a reset as shortcuts.
3. Preserve working build and state, then deploy the reviewed source once through the existing authorised ignition path. In fresh Edge, prove the original URL redirects, the launcher loads and preexisting behavior still works. Roll back only through the verified, supported route when necessary. Report accepted, merged, deployed and verified separately.
4. Compare this real release against the old workflow before adopting a permanent routine recipe. Keep docs, governing source and runtime behavior aligned. Until that change is independently reviewed and commissioned, current rules remain in force.
