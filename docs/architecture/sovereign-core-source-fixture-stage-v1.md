# Windows Core source fixture staging

The Core custody workflow captures its five source-entry dependencies under
literal SHA-256 hashes before evaluating the stage helper. Its expected head is
the authenticated pull-request head locator from that same workflow. This is
GitHub Actions source-test provenance; it does not qualify a loaded Windows
runtime caller or grant a Core operation.

The checkout and its object files are untrusted transport data. Real read handles
pin local physical input paths and deny writes and replacement. A bounded copy
contains only loose hexadecimal object leaves or paired hexadecimal pack/index
files. Source alternate stores, promisor metadata, MIDX, graphs, configuration,
hooks and refs are excluded. The private reader has immutable empty alternate
markers, fresh fixed configuration, no lazy fetch, no replacement refs and no
network protocol. Both private Git roots use one create-only metadata manifest:
a pinned self `commondir`, config and detached HEAD, empty graft/alternate markers,
an empty reader shallow file and the staged exact-head shallow file. Configs
disable ambiguous-ref probing and graft deprecation advice. Finite queries also
bind their common directory and shallow/graft locations explicitly; later
unchanged canonical consumers rely on those pinned self markers. No environment
override leaks into unrelated fixture repositories.

The query projection retains the existing atomic Job and
60-second deadline. Two 8 KiB byte buffers are polled on the parent PowerShell
thread; a shared 1 MiB retention limit applies before appending either stream.
Overflow retires only the owned inner Job and preserves independently observed
terminal/empty requirements. The inner query Job also has a fixed 1 GiB
committed-memory limit, configured and read back before creation. The outer SELF
Job and later compiler jobs retain their original limits. This uses the
[Windows Job memory contract](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_extended_limit_information).

The helper qualifies the actual LocalApplicationData/Temp ancestry with the
unchanged source-fixture ACL predicate. Unknown owners, foreign writers, missing
ACL evidence or unsafe physical paths hold execution. It creates no replacement
namespace and never changes existing ACLs. Local Temp currently produces an
honest hold; positive data fixtures do not override that observation.

Before any staged source is evaluated, the pure capsule verifier authenticates
the raw current commit, reconstructs its complete tree and verifies every tracked
blob and materialized byte. Its output is source consistency evidence only. The
private repository has the actual detached head and current reachable objects;
it invents no main/origin refs or historical ancestry. All tracked bytes, metadata
and input transport remain read-pinned through Python preparation and the full
existing normal-primary/native fixture recipe. Unknown terminal custody retains
the same pins until the dedicated process exits. The temporary stage remains as
bounded evidence; this entry performs no recursive deletion.

The checkout step alone sets `core.autocrlf=false` and `core.eol=lf` through its
fixed Git configuration environment. It writes no global configuration and
normalizes no captured bytes. Explicit attributes still apply: `-text` preserves
opaque CRLF bytes, and conflicting `eol=crlf` materialization must fail the strict
blob check. The real Git fixture measures these cases rather than inferring
compatibility from the runner label.

Tracked source is bounded to 8,192 files, 2 MiB per file, depth 32 and 128 MiB.
The derived current-object set is bounded to 16,385 objects, with source plus raw
or compressed objects each within 128 MiB. Transport data has a separate 128 MiB
aggregate limit, at most 8,192 files and 64 pack/index pairs. A single pack cannot
exceed that aggregate; loose leaves retain the 2 MiB limit. The closed carrier is
bounded to 96 MiB and total owned staging files to 384 MiB. These fixture budgets
do not change the production 305-member, 2 MiB/member, 8 MiB source package.
The five LF checkout rules intentionally change the captured `.gitattributes`
member's bytes. Membership and its path-set digest remain unchanged; this change
requires a fresh complete package proof and inherits no installed qualification.

Physical pin, descriptor, alternate-mutation, private-namespace, raw Git, capsule
driver, source-substitution, EOL, ABI, memory-refusal, stdout/stderr flood,
root-exit/live-descendant and UNKNOWN-retention fixtures exercise the shared
model. Their controlled temporary data roots remain explicitly unqualified.
Actual hosted namespace admission, the admin-to-restricted-primary branch and a
complete hosted run require their own fresh receipts. No installation, UAC,
runtime lock recovery, reboot or runtime qualification is supplied by this path.
