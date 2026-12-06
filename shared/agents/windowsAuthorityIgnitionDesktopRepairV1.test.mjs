import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyzeIndependentSecurityReview as analyzeIndependentSecurityReviewV2 } from './operatorMergeApprovalGateV2.mjs';
import { isApprovalBoundaryBootstrapAnalysis } from './operatorMergeApprovalGate.mjs';
import {
  WINDOWS_AUTHORITY_IGNITION_DESKTOP_ESCALATION_PATHS_V1 as ESCALATIONS,
  WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_BLOBS_V1 as BLOBS,
  WINDOWS_AUTHORITY_IGNITION_DESKTOP_SOURCE_PATHS_V1 as PATHS,
  analyzeWindowsAuthoritySpecialistReview,
  inspectWindowsAuthorityIgnitionDesktopSourcesForTest,
} from './windowsAuthoritySpecialistReviewV1.mjs';

// Synthetic unit-test identities; these are never hosted review receipts.
const HEAD = 'a'.repeat(40);
const BASE = 'b'.repeat(40);
const PARENT = 'c'.repeat(40);
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const contents = Object.fromEntries(PATHS.map((path) => [path,
  readFileSync(new URL('./fixtures/ignition-desktop-repair-3549/source-' + path.split('/').at(-1) + '.txt', import.meta.url), 'utf8'),
]));
const blob = (content) => {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
};
function input() {
  return {
    repository: REPOSITORY, prNumber: 3549,
    branch: 'codex/ignition-remaining-blockers-20261119', sourceHead: HEAD, baseSha: BASE,
    analysis: { verdict: 'findings', clean: false, counts: { P0: ESCALATIONS.length, P1: 0, P2: 0 },
      findings: ESCALATIONS.map((path) => ({ path, severity: 'P0', code: 'unsupported-high-risk-surface' })) },
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1',
      repository: REPOSITORY, sourceHead: HEAD, sourceCommitSha: HEAD, baseSha: BASE,
      liveMainBeforeSha: BASE, liveMainAfterSha: BASE, parents: [PARENT, BASE],
      comparison: { status: 'ahead', aheadBy: 13, behindBy: 0, baseCommitSha: BASE, mergeBaseCommitSha: BASE },
    },
    sources: PATHS.map((path) => ({ schemaVersion: 'stephanos.windows-authority-source.v1',
      repository: REPOSITORY, path, ref: HEAD, exists: true, size: Buffer.byteLength(contents[path]),
      blobSha: blob(contents[path]), content: contents[path] })),
  };
}
function denied(candidate) {
  const result = analyzeWindowsAuthoritySpecialistReview(candidate);
  assert.notEqual(result.clean, true);
  assert.equal((result.proofRefs || []).length, 0, 'refused evidence must not advertise positive source proof');
  return result;
}

test('original #3549 reviews eight actual escalations and the complete fixed source estate', () => {
  const result = analyzeWindowsAuthoritySpecialistReview(input());
  assert.equal(ESCALATIONS.length, 8);
  assert.ok(ESCALATIONS.includes('scripts/windows/observe-post-sync-openclaw-gateway.ps1'));
  assert.ok(ESCALATIONS.includes('shared/agents/openClawBattleBridgeRecoveryExecutorV1.test.mjs'));
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_IGNITION_DESKTOP_REPAIR_CLEAN');
  assert.equal(result.clean, true);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.reviewedPaths, PATHS);
  assert.equal(result.proofRefs.length, PATHS.length);
  assert.equal(result.reviewedSourceHead, HEAD);
  assert.equal(result.reviewedBaseSha, BASE);
  for (const key of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed', 'providerQualificationAuthority']) {
    assert.equal(result[key], false, key);
  }
  for (const path of PATHS) assert.equal(blob(contents[path]), BLOBS[path], path);
});

test('empty evidence gives the exact acquisition plan and never a clean result', () => {
  const candidate = input(); candidate.sources = [];
  const result = denied(candidate);
  assert.equal(result.eligible, true);
  assert.deepEqual(result.reviewedPaths, PATHS);
  assert.equal(result.findings[0].code, 'ignition-desktop-source-estate-incomplete');
});

test('the reviewer-only prerequisite remains behind the real protected bootstrap boundary', () => {
  const paths = [
    'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.test.mjs',
    'shared/agents/windowsAuthorityIgnitionDesktopRepairV1.test.mjs',
    'shared/agents/sovereignSpecialistAuthorityClosureV1.json',
    ...PATHS.map(path => 'shared/agents/fixtures/ignition-desktop-repair-3549/source-' + path.split('/').at(-1) + '.txt'),
  ];
  const analysis = analyzeIndependentSecurityReviewV2({
    changedFiles: paths,
    diff: paths.map(path => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-previous\n+candidate\n`).join('\n'),
  });
  assert.equal(isApprovalBoundaryBootstrapAnalysis(analysis), true);
  assert.equal(analysis.verdict, 'findings');
  assert.equal(analysis.counts.P0, 2);
  assert.deepEqual(analysis.findings.map(finding => finding.path).sort(), [
    'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.test.mjs',
  ]);
});

for (const [name, mutate] of [
  ['wrong repository', (v) => { v.repository = 'other/repository'; }],
  ['another PR', (v) => { v.prNumber = 3550; }],
  ['string PR identity', (v) => { v.prNumber = '3549'; }],
  ['other owner branch', (v) => { v.branch = 'fix/other-owner'; }],
  ['short head', (v) => { v.sourceHead = HEAD.slice(0, 12); }],
  ['base equals head', (v) => { v.baseSha = HEAD; }],
  ['unreconciled single parent', (v) => { v.lineageEvidence.parents = [PARENT]; }],
  ['reversed merge parents', (v) => { v.lineageEvidence.parents.reverse(); }],
  ['moving main after read', (v) => { v.lineageEvidence.liveMainAfterSha = PARENT; }],
  ['behind current main', (v) => { v.lineageEvidence.comparison.behindBy = 1; }],
  ['wrong merge base', (v) => { v.lineageEvidence.comparison.mergeBaseCommitSha = PARENT; }],
  ['forged source commit', (v) => { v.lineageEvidence.sourceCommitSha = PARENT; }],
  ['contradictory clean envelope', (v) => { v.analysis.clean = true; }],
  ['wrong verdict', (v) => { v.analysis.verdict = 'clean'; }],
  ['missing P0 count', (v) => { delete v.analysis.counts.P0; }],
  ['string P0 count', (v) => { v.analysis.counts.P0 = String(ESCALATIONS.length); }],
  ['hidden P1', (v) => { v.analysis.counts.P1 = 1; }],
  ['hidden P2', (v) => { v.analysis.counts.P2 = 1; }],
  ['undeclared severity counter', (v) => { v.analysis.counts.P3 = 0; }],
  ['missing historical hold', (v) => { v.analysis.findings.pop(); v.analysis.counts.P0--; }],
  ['foreign escalation', (v) => { v.analysis.findings[0].path = 'scripts/windows/other.ps1'; }],
  ['duplicate escalation', (v) => { v.analysis.findings[0].path = v.analysis.findings[1].path; }],
  ['non-specialist finding', (v) => { v.analysis.findings[0].code = 'independent-code-finding'; }],
  ['array path identity', (v) => { v.analysis.findings[0].path = [v.analysis.findings[0].path]; }],
]) test('original Ignition profile refuses ' + name, () => { const candidate = input(); mutate(candidate); denied(candidate); });

for (const [name, mutate] of [
  ['one missing dependency', (v) => v.sources.pop()],
  ['an extra source', (v) => v.sources.push({ ...v.sources[0] })],
  ['duplicate dependency', (v) => { v.sources[0] = { ...v.sources[1] }; }],
  ['foreign source head', (v) => { v.sources[0].ref = PARENT; }],
  ['foreign source repository', (v) => { v.sources[0].repository = 'other/repository'; }],
  ['false existence', (v) => { v.sources[0].exists = false; }],
  ['forged byte length', (v) => { v.sources[0].size++; }],
  ['source extension field', (v) => { v.sources[0].approval = true; }],
  ['different unreviewed bytes with honest digest', (v) => {
    v.sources[0].content += '\n// additional unreviewed source\n';
    v.sources[0].size = Buffer.byteLength(v.sources[0].content); v.sources[0].blobSha = blob(v.sources[0].content);
  }],
  ['forged digest matching the accepted blob', (v) => { v.sources[0].content += 'x'; v.sources[0].size++; }],
  ['caller-provided source pin override', (v) => {
    v.sources[0].content += '\n// mutation\n'; v.sources[0].size = Buffer.byteLength(v.sources[0].content);
    v.sources[0].blobSha = blob(v.sources[0].content);
    v.reviewedBlobs = { ...BLOBS, [v.sources[0].path]: v.sources[0].blobSha };
  }],
]) test('original Ignition profile rejects ' + name, () => { const candidate = input(); mutate(candidate); denied(candidate); });

test('source accessors and proxy traps are not executed', () => {
  let accesses = 0;
  const candidate = input();
  Object.defineProperty(candidate.sources[0], 'content', { get() { accesses++; throw Error('executed getter'); }, enumerable: true });
  denied(candidate);
  const proxy = new Proxy(input(), { get() { accesses++; throw Error('executed proxy'); } });
  denied(proxy);
  const nested = input();
  nested.lineageEvidence.parents = new Proxy(nested.lineageEvidence.parents, { get() { accesses++; throw Error('nested proxy'); } });
  denied(nested);
  assert.equal(accesses, 0);
});

test('semantic inspection is a findings-only test seam and cannot mint admission', () => {
  const result = inspectWindowsAuthorityIgnitionDesktopSourcesForTest(contents);
  assert.deepEqual(result, []);
  assert.equal(Object.hasOwn(result, 'clean'), false);
  assert.equal(Object.hasOwn(result, 'eligible'), false);
  assert.equal(Object.hasOwn(result, 'mergeAuthority'), false);
  const untrusted = { ...contents };
  let calls = 0;
  Object.defineProperty(untrusted, PATHS[0], { enumerable: true, get() { calls++; throw Error('getter'); } });
  assert.throws(() => inspectWindowsAuthorityIgnitionDesktopSourcesForTest(untrusted), /SOURCE_ESTATE_INVALID/);
  assert.equal(calls, 0);
});

const NATIVE = 'scripts/windows/install-stephanos-native-capacity-publisher.ps1';
const GATEWAY = 'scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1';
const OWNER = 'scripts/windows/read-sovereign-maintenance-owner-v2.ps1';
const CORE = 'scripts/windows/stephanos-core-process-observation.ps1';
const SHORTCUT = 'scripts/windows/retarget-stephanos-local-shortcut.ps1';
const OBSERVER = 'scripts/windows/observe-post-sync-openclaw-gateway.ps1';
const ADOPTION = 'scripts/battle-bridge-github-sync-openclaw-adoption.mjs';
const PROJECTOR = 'shared/agents/postSyncPluginSourceAdoptionV1.mjs';
const COORDINATOR = 'shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
const REFRESH = 'scripts/battle-bridge-post-sync-refresh.mjs';
const POLICY = 'scripts/battle-bridge-github-sync-policy.mjs';
const WRITER = 'shared/agents/sharedAgentWorkspaceStore.mjs';
for (const [name, path, before, after, expected] of [
  ['visible publisher console', NATIVE, '-WindowStyle Hidden -EncodedCommand', '-WindowStyle Minimized -EncodedCommand', 'publisher-console-visible'],
  ['elevated publisher', NATIVE, '-RunLevel Limited', '-RunLevel Highest', 'publisher-principal-widened'],
  ['publisher source gate removal', NATIVE, 'STEPHANOS_NATIVE_PUBLISHER_SOURCE_GATE_PASS', 'STEPHANOS_NATIVE_PUBLISHER_UNCHECKED', 'publisher-unreviewed-delta'],
  ['foreign gateway action', GATEWAY, 'openclaw-gateway\' -f $canonicalLauncher', 'foreign-gateway\' -f $canonicalLauncher', 'gateway-windowless-action-missing'],
  ['gateway authority check removal', GATEWAY, 'if (-not $before.authorityIdentityValid)', 'if ($false)', 'gateway-wake-before-proof'],
  ['gateway principal widening', GATEWAY, "[string]$task.Principal.RunLevel -eq 'Limited'", '$true', 'gateway-authority-guard-missing'],
  ['gateway wrapper visible launch', 'scripts/windows/run-stephanos-scheduled-task-windowless.vbs', 'shell.Run(command, 0, True)', 'shell.Run(command, 1, True)', 'gateway-wrapper-contract-missing'],
  ['native excessive process access', OWNER, 'OpenProcess(0x101000, false, pid)', 'OpenProcess(0x1fffff, false, pid)', 'owner-native-identity-guard-missing'],
  ['native PID reuse check removed', OWNER, 'DateTime.FromFileTimeUtc(created).Ticks / 10L != expectedCreatedUtcTicks / 10L', 'false', 'owner-native-identity-guard-missing'],
  ['public wildcard owner accepted', OWNER, "$_.LocalAddress -in @('127.0.0.1','::1')", "$_.LocalAddress -in @('0.0.0.0','::')", 'owner-loopback-proof-missing'],
  ['Tailscale CIDR widened', OWNER, '$octets[1] -le 127', '$octets[1] -le 255', 'owner-tailnet-or-command-proof-missing'],
  ['unverified Tailscale image accepted', OWNER, "if ($tailCode -cne '')", 'if ($false)', 'owner-tailnet-or-command-proof-missing'],
  ['Core mutable helper loading', CORE, '. ([ScriptBlock]::Create($canonicalSource))', '. $ownerNativePath', 'core-helper-loaded-before-qualification'],
  ['Core unbounded fallback', CORE, '$attempted -lt 64', '$attempted -ge 0', 'core-readonly-guard-missing'],
  ['Core missing command becomes absent', CORE, 'processCount = if ($complete) { [int]$coreMatches.Count } else { $null }', 'processCount = [int]$coreMatches.Count', 'core-readonly-guard-missing'],
  ['shortcut stops preserving OneClick', SHORTCUT, "if ($existingOwner -cin @('ONECLICK_PRIMARY', 'ATTENDED_LAUNCHER'))", "if ($existingOwner -ceq 'ATTENDED_LAUNCHER')", 'shortcut-guard-missing'],
  ['shortcut source gate bypass', SHORTCUT, "$proof.publicationState -cne 'healthy-synced'", '$false', 'shortcut-guard-missing'],
  ['shortcut overwrite backup', SHORTCUT, '[IO.FileMode]::CreateNew', '[IO.FileMode]::Create', 'shortcut-guard-missing'],
  ['shortcut Node preload inheritance', SHORTCUT, '$start.EnvironmentVariables.Clear()', '# removed environment clear', 'shortcut-guard-missing'],
  ['shortcut reparse acceptance', SHORTCUT, 'STEPHANOS_LOCAL_SHORTCUT_REPARSE_PATH', 'IGNORED_REPARSE_PATH', 'shortcut-guard-missing'],
  ['shortcut unattended target', SHORTCUT, '\" -Mode launcher-root -BootMode cockpit\'\n        ExistingAttendedArguments', '\" -Mode launcher-root -BootMode cockpit -Unattended\'\n        ExistingAttendedArguments', 'shortcut-guard-missing'],
  ['visible approval helper console', 'windows/Launch-Stephanos-Local.ps1', "$childWindowStyle = 'Hidden'", "$childWindowStyle = 'Minimized'", 'approval-host-console-visible'],
  ['removed attended approval GUI', 'windows/Invoke-Stephanos-Ignite-With-Approval.ps1', '$form.ShowDialog()', '$form.Hide()', 'attended-approval-boundary-missing'],
  ['public Gateway listener accepted', OBSERVER, "$_.LocalAddress -notin @('127.0.0.1', '::1')", "$_.LocalAddress -notin @('0.0.0.0', '::')", 'adoption-native-identity-guard-missing'],
  ['ambiguous Gateway owner accepted', OBSERVER, '$ownerIds.Count -ne 1', '$ownerIds.Count -lt 1', 'adoption-native-identity-guard-missing'],
  ['different Gateway principal accepted', OBSERVER, '$owner.Sid -cne $currentSid', '$false', 'adoption-native-identity-guard-missing'],
  ['Gateway PID reuse accepted', OBSERVER, '$gatewayAfter.CreationDate.ToUniversalTime().Ticks -ne $birth.Ticks', '$false', 'adoption-native-identity-guard-missing'],
  ['Gateway birth precision lost', OBSERVER, "$birth.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ')", "$birth.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')", 'adoption-native-identity-guard-missing'],
  ['configuration digest reads different bytes', OBSERVER, '$configDigest = Get-BytesDigest $configBytes', '$configDigest = (Get-FileHash $configPath).Hash', 'adoption-config-byte-binding-missing'],
  ['configuration movement ignored', OBSERVER, '$configAfter.LastWriteTimeUtc.Ticks -ne $configBefore.LastWriteTimeUtc.Ticks', '$false', 'adoption-config-byte-binding-missing'],
  ['native observer gains a mutator', OBSERVER, 'param()', "param()\nStop-Process -Id 1", 'adoption-observer-mutation-forbidden'],
  ['remote lifecycle environment accepted', ADOPTION, "'OPENCLAW_GATEWAY_PORT', 'OPENCLAW_HOME'", "'IGNORED_GATEWAY_PORT', 'IGNORED_HOME'", 'adoption-fixed-transport-guard-missing'],
  ['PowerShell resolved through mutable PATH', ADOPTION, "run('C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe'", "run('powershell.exe'", 'adoption-fixed-transport-guard-missing'],
  ['Git resolved through mutable PATH', ADOPTION, "const gitExecutable = 'C:\\\\Program Files\\\\Git\\\\cmd\\\\git.exe';", "const gitExecutable = 'git.exe';", 'adoption-fixed-transport-guard-missing'],
  ['unverified installed lifecycle module imported', ADOPTION, 'digest(await readFile(clientFile)) !== LIFECYCLE_CLIENT_SHA256', 'false', 'adoption-fixed-transport-guard-missing'],
  ['noncanonical source branch accepted', ADOPTION, "branch.stdout.trim() !== 'main'", 'false', 'adoption-canonical-source-guard-missing'],
  ['manifest identity parsed from a second read', ADOPTION, "const manifest = JSON.parse(manifestBytes.toString('utf8'));", "const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));", 'adoption-canonical-source-guard-missing'],
  ['reload child loses original owner lock', ADOPTION, '!await ownsPostSyncLock(paths, process.ppid)', 'false', 'adoption-owner-attempt-guard-missing'],
  ['reload child loses exact attempt binding', ADOPTION, 'attempt.attemptId !== attemptId', 'false', 'adoption-owner-attempt-guard-missing'],
  ['uncertain native attempt becomes replayable', ADOPTION, "stored.phase !== 'complete'", "stored.phase !== 'in-flight'", 'adoption-owner-attempt-guard-missing'],
  ['Gateway restart accepted as plugin adoption', ADOPTION, 'payload.restartRequired !== false', 'false', 'adoption-terminal-proof-guard-missing'],
  ['active plugin replacement accepted', ADOPTION, '(requireIdle && row.total !== 0)', 'false', 'adoption-terminal-proof-guard-missing'],
  ['source digest mismatch accepted after reload', ADOPTION, 'row.sourceDigests[fixedPlugin] !== expectedDigest', 'false', 'adoption-terminal-proof-guard-missing'],
  ['Gateway replacement accepted after reload', ADOPTION, '!equalData(firstGateway.gateway, lastGateway.gateway)', 'false', 'adoption-terminal-proof-guard-missing'],
  ['different plugin admitted by projector', POLICY, "POST_SYNC_OPENCLAW_PLUGIN_ID = 'stephanos-builder-provider'", "POST_SYNC_OPENCLAW_PLUGIN_ID = 'other-plugin'", 'adoption-proof-shape-guard-missing'],
  ['stale terminal proof accepted', POLICY, 'verified < nowMs - 15_000', 'false', 'adoption-proof-shape-guard-missing'],
  ['loaded source proof no longer matches expected source', POLICY, 'p.loadedPackageSourceDigest !== p.expectedPackageSourceDigest', 'false', 'adoption-proof-shape-guard-missing'],
  ['hostile proof key coercion accepted', POLICY, "typeof id !== 'string' || !Object.hasOwn(ADOPTION_INPUTS, id)", '!Object.hasOwn(ADOPTION_INPUTS, id)', 'adoption-proof-shape-guard-missing'],
  ['shared import adoption targets unrelated source', POLICY, "'sync-policy': 'scripts/battle-bridge-github-sync-policy.mjs'", "'sync-policy': 'scripts/other-policy.mjs'", 'adoption-proof-shape-guard-missing'],
  ['proof projector gains native execution', POLICY, "import { createHash } from 'node:crypto';", "import { createHash } from 'node:crypto';\nimport { spawnSync } from 'node:child_process';", 'adoption-proof-gained-execution'],
  ['compatibility facade exports a foreign source', PROJECTOR, "from '../../scripts/battle-bridge-github-sync-policy.mjs'", "from '../../scripts/foreign-policy.mjs'", 'adoption-facade-not-inert'],
  ['compatibility facade gains side effects', PROJECTOR, "export {", "fetch('https://example.invalid/');\nexport {", 'adoption-facade-not-inert'],
  ['policy widens the existing fixed source closures', POLICY, "import { createHash } from 'node:crypto';", "import { createHash } from '../shared/agents/postSyncPluginSourceAdoptionV1.mjs';", 'adoption-fixed-source-closure-widened'],
  ['proof falsely covers the inert facade as a loaded plugin input', POLICY, "const ADOPTION_INPUTS = Object.freeze({", "const ADOPTION_INPUTS = Object.freeze({\n  'adoption-contract': 'shared/agents/postSyncPluginSourceAdoptionV1.mjs',", 'adoption-proof-shape-guard-missing'],
  ['policy loses its actual loaded Gateway owner', COORDINATOR, "if (path === 'scripts/battle-bridge-github-sync-policy.mjs') return true;", "if (path === 'scripts/battle-bridge-github-sync-policy.mjs') return false;", 'adoption-active-owner-classification-missing'],
  ['facade loses its existing mailbox owner', COORDINATOR, "return path === 'shared/agents/postSyncRuntimeRefreshCoordinator.mjs'\n    || path === 'shared/agents/postSyncPluginSourceAdoptionV1.mjs'", "return path === 'shared/agents/postSyncRuntimeRefreshCoordinator.mjs'", 'adoption-active-owner-classification-missing'],
  ['facade regains a spurious Gateway owner', COORDINATOR, "if (path === 'scripts/battle-bridge-github-sync-policy.mjs') return true;", "if (path === 'scripts/battle-bridge-github-sync-policy.mjs' || path === 'shared/agents/postSyncPluginSourceAdoptionV1.mjs') return true;", 'adoption-facade-spurious-gateway-owner'],
  ['publisher installer loses its exact fresh invocation owner', COORDINATOR, "  'scripts/windows/install-stephanos-native-capacity-publisher.ps1',\n", '', 'publisher-installer-source-owner-delta-invalid'],
  ['publisher installer ownership admits a different sibling', COORDINATOR, "'scripts/windows/install-stephanos-native-capacity-publisher.ps1'", "'scripts/windows/install-stephanos-native-capacity-publisher-extra.ps1'", 'publisher-installer-source-owner-delta-invalid'],
  ['publisher installer ownership admits a broad directory', COORDINATOR, "'scripts/windows/install-stephanos-native-capacity-publisher.ps1'", "'scripts/windows/'", 'publisher-installer-source-owner-delta-invalid'],
  ['installer classification widens an unrelated OpenClaw exemption', COORDINATOR, 'NATURAL_EXACT.has(path) || OPENCLAW_APPROVAL_EXEMPT_EXACT.has(path)', 'true || OPENCLAW_APPROVAL_EXEMPT_EXACT.has(path)', 'publisher-installer-source-owner-delta-invalid'],
  ['coordinator accepts a foreign source receipt', COORDINATOR, 'adoption.exactHeadProofOk === true && adoption.sourceHead === afterHead', 'adoption.exactHeadProofOk === true', 'adoption-coordinator-proof-required'],
  ['pending obligation disappears without adoption', COORDINATOR, "if (record.openClawPathCount && !openClawAdoption) remaining.push('openclaw-approval');", '// obligation removed', 'adoption-coordinator-proof-required'],
  ['runtime adopts all changed paths instead of fixed package scope', REFRESH, 'changedPaths: plan.internal.openClawPaths', 'changedPaths: plan.internal.changedPaths', 'adoption-original-owner-lock-missing'],
  ['durable debt settles without loaded source proof', POLICY, '(record.openClawPathCount > 0 && !openClawAdoption)', '(false)', 'adoption-durable-debt-proof-missing'],
  ['writer redaction weakens for the new journal', WRITER, 'secret|token|session|env|password', 'secret|token|env|password', 'adoption-writer-redaction-widened'],
  ['attempt publication loses durable flush', WRITER, "flag: 'wx', mode: 0o600, ...(options.durable ? { flush: true } : {})", "flag: 'wx', mode: 0o600", 'adoption-durable-writer-contract-missing'],
]) test('semantic regression refuses ' + name, () => {
  assert.ok(contents[path].includes(before), 'negative fixture must change actual reviewed source');
  const mutated = { ...contents, [path]: contents[path].replaceAll(before, after) };
  const result = inspectWindowsAuthorityIgnitionDesktopSourcesForTest(mutated);
  assert.ok(result.some((finding) => finding.code === 'ignition-desktop-' + expected), JSON.stringify(result));
});

test('Core helper digest binds the complete current read-only native helper', () => {
  const mutated = { ...contents, [OWNER]: contents[OWNER] + '\n# otherwise inert source movement\n' };
  const result = inspectWindowsAuthorityIgnitionDesktopSourcesForTest(mutated);
  assert.ok(result.some((finding) => finding.code === 'ignition-desktop-core-helper-source-binding-mismatch'));
});

test('shortcut cannot save before current source and final preimage revalidation', () => {
  const original = contents[SHORTCUT];
  const save = '        Save-StephanosRetargetView $context\n';
  assert.equal(original.split(save).length, 2);
  const source = original.replace(save, '').replace('        $result.sourceProbeRan = $true;', save + '        $result.sourceProbeRan = $true;');
  const result = inspectWindowsAuthorityIgnitionDesktopSourcesForTest({ ...contents, [SHORTCUT]: source });
  assert.ok(result.some((finding) => finding.code === 'ignition-desktop-shortcut-mutation-order-invalid'));
});

test('native plugin mutation cannot precede durable one-shot attempt consumption', () => {
  const source = contents[ADOPTION];
  const consume = "    await writeAttempt(paths, { ...attempt, phase: 'in-flight' }, new Date().toISOString());";
  assert.equal(source.split(consume).length, 2);
  const mutated = source.replace(consume, '').replace("  const call = await host.n();",
    "  const call = await host.n();\n" + consume);
  const findings = inspectWindowsAuthorityIgnitionDesktopSourcesForTest({ ...contents, [ADOPTION]: mutated });
  assert.ok(findings.some(finding => finding.code === 'ignition-desktop-adoption-dispatch-before-consumption'));
});

test('post-sync refresh cannot release its original lock before the adoption plan finishes', () => {
  const source = contents[REFRESH];
  const release = '    await rm(lock.lockPath, { force: true }).catch(() => {});';
  assert.equal(source.split(release).length, 2);
  const mutated = source.replace(release, '').replace('    const execution = await executePostSyncRefreshPlan({',
    release + '\n    const execution = await executePostSyncRefreshPlan({');
  const findings = inspectWindowsAuthorityIgnitionDesktopSourcesForTest({ ...contents, [REFRESH]: mutated });
  assert.ok(findings.some(finding => finding.code === 'ignition-desktop-adoption-executed-outside-owner-lock'));
});
