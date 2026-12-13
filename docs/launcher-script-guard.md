# Launcher script source guard

`npm run stephanos:guard:scripts` checks the actual repository scripts. Dist
verification, launcher ignition and build workers use the same synchronous Node
entry and API. Importing the module performs no inspection or process launch.

PowerShell inspection requires Windows PowerShell 5.1 Desktop at the standard
Windows location, or an installed Microsoft `pwsh` 7 Core on other platforms.
There is no automatic installation, parser fallback or missing-parser pass.
Every actual inspection checks the loaded engine, its API and policy shape, and
real behavior canaries. Use `node scripts/guard-launcher-scripts.mjs --parser-info`
to inspect that evidence. Existing Node 20/22 build and verify consumers must
prove this prerequisite in their actual CI jobs; an image label is insufficient.

The fixed helper receives bounded JSON source strings on stdin. It does not
execute those strings, invoke their ASTs or compile them. Microsoft ASTs supply
the expanding-string contexts, direct variable extents and invalid-drive errors;
the existing punctuation policy remains separate from parser syntax. Invalid or
unsupported source, interpreter, protocol, canary or scheduling results fail
visibly. The Node API remains synchronous and returns the existing violation
array only for admitted, successfully inspected input.

Input admission conservatively refuses source-directed module and assembly
directives and DSC imports before parsing, in both Node and the helper. Admission
normalization is used only to refuse input; the original source is inspected
unchanged. Literal or comment lookalikes can therefore be unsupported rather than
clean. DSC definitions are also unsupported. A fixed managed carrier temporarily
uses a separate constrained runspace, restores the original in `finally`, and
must prove that the loaded parser denies configuration metadata loading. Missing,
unknown or Audit policy is unsupported. No Windows execution policy or token is
changed.

The carrier runs synchronously in its sole permitted task. Its scheduler refuses
all queued tasks, including the known parser stack-retry path. Actual scheduler,
thread, restoration and nested-task canaries are checked; deep-parser evidence
records whether a retry was reached and refused. This is not a general thread,
CLR or filesystem sandbox. Normal protected-host name-based .NET metadata and
dependency lookup remains within scope; zero I/O is not claimed.

The wrapper emits fixed managed IL in process and uses no external compiler.
Timeout or process failure is an uncertain inspection, never an empty-subtree
receipt, and cannot retire earlier compiler uncertainty. Parser receipts are
source-inspection evidence only. Linux PowerShell 7 success does not establish
Windows 5.1 syntax compatibility, installed runtime qualification, Core recovery,
source-lease release or permission to reboot.
