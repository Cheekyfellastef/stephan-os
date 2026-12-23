import { CANONICAL_MAILBOX_ISSUE as activeMailboxIssueForTest } from './canonicalMailboxAuthorityV1.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { safeCpuPressureSnapshotProjection, SOVEREIGN_COMMANDER_REMOTE_ACTIONS, executeSovereignCommanderRemoteOnBattleBridge } from './sovereignCommanderRemoteMailboxV1.mjs';
import { prepareCpuReliefObservation, runVerifiedOrphanCpuRelief, CONTINUOUS_REPAIR_MAX_COMPOSED_TIMEOUT_MS } from '../../scripts/sovereign-commander-stephanos-repair.mjs';
import { buildSovereignCommanderRepairReport } from './sovereignCommanderRepairReportV1.mjs';
import { serializeBoundedReceiptJson } from '../../scripts/battle-bridge-github-command-mailbox.mjs';

const cpuReliefSource = await readFile(new URL('../../scripts/windows/relieve-verified-orphan-cpu-pressure.ps1', import.meta.url), 'utf8');

const registry = await readFile(new URL('./sovereignCommanderV1.mjs', import.meta.url), 'utf8');
const mcp = await readFile(new URL('../../scripts/sovereign-commander-mcp.mjs', import.meta.url), 'utf8');
const script = await readFile(new URL('../../scripts/windows/read-battle-bridge-cpu-pressure.ps1', import.meta.url), 'utf8');

const sample = (patch = {}) => ({
  schemaVersion: 'stephanos.battle-bridge-cpu-pressure.v1',
  capturedAtUtc: '2026-10-12T00:00:00.000Z',
  sampleSeconds: 5,
  processorCount: 8,
  metadataAvailable: true,
  rows: [
    {
      pid: 5996,
      processName: 'powershell',
      parentPid: 7000,
      startedAtUtc: '2026-10-12T00:00:00.000Z',
      cpuPercent: 9.3,
      script: 'run-vr-resource-governor.ps1',
      sampleMatched: true,
    },
  ],
  readOnly: true,
  sourceMutationAllowed: false,
  processTerminationAllowed: false,
  arbitraryShellAllowed: false,
  arbitraryProcessInspectionAllowed: false,
  rawCommandLinesReturned: false,
  rawPathsReturned: false,
  secretMaterialIncluded: false,
  unknownMeansGreen: false,
  finalVerdict: 'BATTLE_BRIDGE_CPU_PRESSURE_SAMPLED',
  ...patch,
});
const envelope = (data) => ({ structuredContent: { stdout: JSON.stringify(data) } });

test('fixed registry, MCP, and GitHub mailbox expose only bounded CPU snapshot action', () => {
  assert.ok(SOVEREIGN_COMMANDER_REMOTE_ACTIONS.includes('cpu-pressure-snapshot'));
  assert.match(registry, /'cpu-pressure-snapshot': frozen\(\{/);
  assert.match(registry, /read-battle-bridge-cpu-pressure\.ps1/);
  assert.match(registry, /timeoutMs: 25_000/);
  assert.match(mcp, /'cpu-pressure-snapshot'/);
  assert.match(script, /Start-Sleep -Seconds 5/);
  assert.match(script, /StartedTicks -eq \$startTime\.Ticks/);
  assert.doesNotMatch(script, /\$id\b/i, 'PowerShell $id aliases the reserved $PID variable');
  assert.match(script, /\$processId = \[int\]\$p\.Id/);
  assert.match(script, /TotalMilliseconds\) -gt 2/);
  assert.match(script, /rawCommandLinesReturned = \$false/);
  assert.match(script, /processTerminationAllowed = \$false/);
  assert.doesNotMatch(script, /\b(?:Stop-Process|taskkill|Invoke-Expression|Register-ScheduledTask)\b/i);
});

test('mailbox projects measured CPU and known script basename without raw command line or path', () => {
  const p = safeCpuPressureSnapshotProjection(envelope(sample()), 'cpu-pressure-snapshot');
  assert.equal(p.finalVerdict, 'BATTLE_BRIDGE_CPU_PRESSURE_SAMPLED');
  assert.equal(p.rows[0].pid, 5996);
  assert.equal(p.rows[0].cpuPercent, 9.3);
  assert.equal(p.rows[0].script, 'run-vr-resource-governor.ps1');
  assert.equal(Object.hasOwn(p.rows[0], 'commandLine'), false);
  assert.equal(Object.hasOwn(p.rows[0], 'path'), false);
  assert.equal(p.processTerminationAllowed, false);
  assert.equal(p.rawPathsReturned, false);
});

test('mailbox CPU projection fails closed on fake permission or unsanitized path/script', () => {
  assert.equal(safeCpuPressureSnapshotProjection(envelope(sample()), 'visibility-snapshot'), null);
  assert.equal(safeCpuPressureSnapshotProjection(envelope(sample({ rawCommandLinesReturned: true })), 'cpu-pressure-snapshot'), null);
  assert.equal(safeCpuPressureSnapshotProjection(envelope(sample({ processTerminationAllowed: true })), 'cpu-pressure-snapshot'), null);
  assert.equal(safeCpuPressureSnapshotProjection(envelope(sample({ rows: [{ ...sample().rows[0], script: 'secret.ps1' }] })), 'cpu-pressure-snapshot'), null);
  assert.equal(safeCpuPressureSnapshotProjection(envelope(sample({ rows: [{ ...sample().rows[0], cpuPercent: 999 }] })), 'cpu-pressure-snapshot'), null);
});

const CPU_HEAD = 'a'.repeat(40);
const CPU_COMMAND = Object.freeze({
  schemaVersion: 'stephanos.battle-bridge-github-command.v1',
  requestId: 'test-fixed-cpu-snapshot',
  operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
  repository: 'Cheekyfellastef/stephan-os',
  issueNumber: activeMailboxIssueForTest,
  branch: 'main',
  operatorApproval: 'operator-approved',
  expectedHead: CPU_HEAD,
  expiresAt: '2026-10-12T03:00:00.000Z',
  remoteAction: 'cpu-pressure-snapshot',
});
const COMMITTED_CPU_SOURCE = '[CmdletBinding()]\nparam()\nStart-Sleep -Seconds 5\n';
function cpuRunner({ missingBlob = false, oversizedBlob = false, badPayload = false, sampleStatus = 0, observedHead = CPU_HEAD } = {}) {
  const calls = [];
  const spawnSyncFn = (executable, args) => {
    calls.push({ executable, args });
    if (args.includes('branch')) return { status: 0, stdout: 'main\n' };
    if (args.includes('rev-parse')) return { status: 0, stdout: observedHead + '\n' };
    if (args.includes('show')) return {
      status: missingBlob ? 1 : 0,
      stdout: oversizedBlob ? 'x'.repeat(14000) : COMMITTED_CPU_SOURCE,
    };
    if (executable === 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe') {
      return { status: sampleStatus, stdout: badPayload ? '{malformed' : JSON.stringify(sample()) };
    }
    throw new Error('unexpected process/executable: ' + executable);
  };
  return { calls, spawnSyncFn };
}
test('canonical mailbox executes only exact-head Git blob via fixed encoded PowerShell, without MCP or lifecycle effects', async () => {
  const runner = cpuRunner();
  const receipt = await executeSovereignCommanderRemoteOnBattleBridge(CPU_COMMAND, {
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    spawnSyncFn: runner.spawnSyncFn,
    fetchFn: () => { throw new Error('MCP network request not permitted for fixed CPU snapshot'); },
    ensureRuntimeFn: () => { throw new Error('CPU snapshot must not recycle Commander'); },
  });
  assert.equal(receipt.ok, true);
  assert.equal(receipt.result.finalVerdict, 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_COMPLETE');
  assert.equal(receipt.result.executionSurface, 'canonical-sovereign-mailbox-fixed-sampler');
  assert.equal(receipt.result.cpuPressure.rows[0].cpuPercent, 9.3);
  assert.equal(receipt.result.proofHash.length, 64);
  assert.equal(receipt.result.cpuPressure.rawCommandLinesReturned, false);
  assert.equal(runner.calls.length, 4, 'branch, head, immutable Git blob, fixed CPU sampler');
  const immutable = runner.calls[2];
  assert.equal(immutable.args.at(-1), CPU_HEAD + ':scripts/windows/read-battle-bridge-cpu-pressure.ps1');
  const powershell = runner.calls.at(-1);
  assert.equal(powershell.args.includes('-File'), false);
  assert.equal(powershell.args.includes('-EncodedCommand'), true);
  assert.equal(powershell.args.includes('-NoProfile'), true);
  assert.equal(powershell.args.includes('-NonInteractive'), true);
  assert.equal(Buffer.from(powershell.args.at(-1), 'base64').toString('utf16le'), COMMITTED_CPU_SOURCE);
  assert.equal(receipt.result.pcRestartAuthority, false);
});
test('immutable CPU route fails closed on missing/large commit blob, unexpected HEAD, bad JSON or failed process', async () => {
  for (const [params, blocker, callCount] of [
    [{ missingBlob: true }, 'SOVEREIGN_COMMANDER_REMOTE_CPU_COMMITTED_SCRIPT_UNAVAILABLE', 3],
    [{ oversizedBlob: true }, 'SOVEREIGN_COMMANDER_REMOTE_CPU_COMMITTED_SCRIPT_UNAVAILABLE', 3],
    [{ observedHead: 'b'.repeat(40) }, 'SOVEREIGN_COMMANDER_REMOTE_HEAD_MISMATCH', 2],
    [{ badPayload: true }, 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_RECEIPT_INVALID', 4],
    [{ sampleStatus: 124 }, 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_RECEIPT_INVALID', 4],
  ]) {
    const runner = cpuRunner(params);
    const receipt = await executeSovereignCommanderRemoteOnBattleBridge(CPU_COMMAND, {
      env: { USERPROFILE: 'C:\\Users\\Operator' },
      spawnSyncFn: runner.spawnSyncFn,
      fetchFn: () => { throw new Error('Unexpected network call'); },
      ensureRuntimeFn: () => { throw new Error('Unexpected runtime mutation'); },
    });
    assert.equal(receipt.ok, false);
    assert.equal(receipt.blocker, blocker);
    assert.equal(runner.calls.length, callCount);
    assert.equal(JSON.stringify(receipt).includes('malformed'), false);
  }
});

function verifiedCpuReply(patch = {}) {
  return {
    schemaVersion: 'stephanos.battle-bridge-verified-cpu-relief.v1',
    ok: true, blocker: '',
    finalVerdict: 'CPU_RELIEF_NO_VERIFIED_ORPHAN',
    taskIdentity: 'Stephanos Battle Bridge Recovery Lifeboat',
    rootScopedToLifeboat: true,
    beforeSystemCpuPct: 95,
    afterSystemCpuPct: null,
    verifiedOrphanPid: 0,
    verifiedOrphanStartedAtUtc: '',
    fixedScriptBasename: '',
    oneProcessTerminated: false,
    cpuReductionVerified: false,
    arbitraryPidAllowed: false,
    arbitraryPathAllowed: false,
    arbitraryShellAllowed: false,
    vrProcessTerminationAllowed: false,
    protectedServiceTerminationAllowed: false,
    sourceMutationAllowed: false,
    pcRestartAllowed: false,
    unknownMeansGreen: false,
    ...patch,
  };
}
function cpuSource({ branch = 'refs/heads/main', head = CPU_HEAD, remote = CPU_HEAD,
  blob = Buffer.from(cpuReliefSource.replaceAll('\r\n', '\n')), unavailable = false } = {}) {
  return prepareCpuReliefObservation((_exe, args) => {
    if (args.includes('symbolic-ref')) return { status: 0, stdout: Buffer.from(branch) };
    if (args.includes('rev-parse')) return { status: 0, stdout: Buffer.from(head + '\n' + remote) };
    assert.deepEqual(args.slice(-3), ['cat-file', 'blob', head + ':scripts/windows/relieve-verified-orphan-cpu-pressure.ps1']);
    return { status: unavailable ? 1 : 0, stdout: blob };
  });
}

test('unverified branch, stale head, unreadable or modified probe bytes never launch a child', () => {
  for (const input of [{ branch: 'refs/heads/other' }, { remote: 'b'.repeat(40) },
    { head: 'invalid' }, { unavailable: true }, { blob: Buffer.from('modified') }]) {
    let launched = false;
    const result = runVerifiedOrphanCpuRelief({ prepare: () => cpuSource(input),
      runStep() { launched = true; } });
    assert.equal(launched, false);
    assert.equal(result.blocker, 'CPU_RELIEF_SOURCE_UNPROVEN');
  }
});

function fixedCpuReliefResult(packet) {
  const calls = [];
  const report = runVerifiedOrphanCpuRelief({
    prepare: () => cpuSource(),
    runStep: step => {
      calls.push(step);
      return { ok: true, status: 0, stdout: JSON.stringify(packet) };
    },
  });
  return { report, calls };
}
test('CPU orphan caretaker runs only the fixed named script from the existing bounded continuous guardian', () => {
  assert.match(cpuReliefSource, /Get-ScheduledTask -TaskName \$taskName/);
  assert.match(cpuReliefSource, /Get-TotalCpuLoad/);
  assert.match(cpuReliefSource, /\$minimumProcessAgeMinutes = 15/);
  assert.match(cpuReliefSource, /\$minimumWholeCpuPct = 80/);
  assert.match(cpuReliefSource, /GetOwnerSid/);
  assert.match(cpuReliefSource, /Get-ApprovedScript\(\[string\]\$CommandLine, \[string\]\$ExecutablePath\)/);
  assert.match(cpuReliefSource, /ExecutablePath -ine \$canonicalPowerShell/);
  assert.match(cpuReliefSource, /\[regex\]::IsMatch\(\$CommandLine, \$pattern\)/);
  assert.match(cpuReliefSource, /Before\.ExecutablePath -ieq \[string\]\$After\.ExecutablePath/);
  assert.match(cpuReliefSource, /Test-MatchingCimProcess \$candidate \$followup/);
  assert.match(cpuReliefSource, /\$handleStartUtc/);
  assert.doesNotMatch(cpuReliefSource, /\.Kill\s*\(/);
  assert.match(cpuReliefSource, /CPU_RELIEF_TASK_LAUNCH_PROVENANCE_UNPROVEN/);
  assert.match(cpuReliefSource, /\$gamingNames/);
  assert.match(cpuReliefSource, /\$candidateCpuPct -lt \$minimumCandidateCpuPct/);
  assert.doesNotMatch(cpuReliefSource, /\b(?:Stop-Process|taskkill|Invoke-Expression|Register-ScheduledTask|Restart-Computer)\b/i);
  const {report,calls}=fixedCpuReliefResult(verifiedCpuReply());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id,'verified-orphan-cpu-relief');
  assert.equal(calls[0].timeoutMs,22000);
  assert.equal(calls[0].args.includes('-File'),false);
  assert.equal(Buffer.from(calls[0].args.at(-1),'base64').toString('utf16le'),cpuReliefSource.replaceAll('\r\n','\n'));
  assert.equal(report.unresolvedCpuPressure,true);
  assert.equal(report.terminated,false);
  const cleared=fixedCpuReliefResult(verifiedCpuReply({
    finalVerdict:'CPU_RELIEF_PRESSURE_CLEARED',
    sampledSystemCpuPct:45,
  })).report;
  assert.equal(cleared.unresolvedCpuPressure,false);
  assert.equal(cleared.ok,true);
  assert.equal(buildSovereignCommanderRepairReport({
    repair:{ok:true,sourceHead:'a'.repeat(40),steps:[],cpuRelief:cleared},
  }).outcome,'HEALTHY');
  const forgedCleared=fixedCpuReliefResult(verifiedCpuReply({
    finalVerdict:'CPU_RELIEF_PRESSURE_CLEARED',
    sampledSystemCpuPct:91,
  })).report;
  assert.equal(forgedCleared.ok,false);
  assert.equal(report.terminated,false);
  assert.equal(CONTINUOUS_REPAIR_MAX_COMPOSED_TIMEOUT_MS<=240000,true);
});
test('CPU relief fails closed on forged authority and never grants arbitrary Windows termination',()=>{
  for(const unsafe of [
    verifiedCpuReply({ arbitraryPidAllowed:true }),
    verifiedCpuReply({ vrProcessTerminationAllowed:true }),
    verifiedCpuReply({ protectedServiceTerminationAllowed:true }),
    verifiedCpuReply({ sourceMutationAllowed:true }),
    verifiedCpuReply({ unknownMeansGreen:true }),
    verifiedCpuReply({ oneProcessTerminated:true, finalVerdict:'CPU_RELIEF_NO_VERIFIED_ORPHAN' }),
  ]) {
    const {report}=fixedCpuReliefResult(unsafe);
    assert.equal(report.ok,false);
    assert.equal(report.finalVerdict,'CPU_RELIEF_EVIDENCE_INVALID');
    assert.equal(report.terminated,false);
  }
});
test('observation cannot claim that it terminated an orphan or verified CPU relief', () => {
  const result = fixedCpuReliefResult(verifiedCpuReply({ oneProcessTerminated: true,
    cpuReductionVerified: true, finalVerdict: 'CPU_RELIEF_ORPHAN_TERMINATED_CPU_IMPROVED' })).report;
  assert.equal(result.ok,false);
  assert.equal(result.terminated,false);
  assert.equal(result.cpuReductionVerified,false);
});

function publicCpuReceipt(cpu) {
  return {
    schemaVersion: 'stephanos.battle-bridge-github-command-receipt.v1',
    requestId: 'cpu-public-proof-test-0001',
    operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
    repository: 'Cheekyfellastef/stephan-os',
    issueNumber: activeMailboxIssueForTest, branch: 'main',
    state: 'DONE',
    expectedHead: CPU_HEAD, processSourceHead: CPU_HEAD,
    proofRefs: [],
    result: {
      ok: true, verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
      requestId: 'cpu-public-proof-test-0001',
      result: {
        ok: true,
        finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_COMPLETE',
        remoteAction: 'cpu-pressure-snapshot',
        sourceHead: CPU_HEAD,
        proofHash: 'b'.repeat(64),
        publicReceiptSafe: true,
        secretMaterialReturned: false,
        cpuPressure: cpu,
        rawOutput: 'C:\\private\\must-not-appear',
      },
    },
  };
}

test('public CPU receipt retains 12 validated rows, exact process identity and explicit truncation even under 9 KiB core fallback', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    ...sample().rows[0],
    pid: 5900 + i,
    parentPid: 7000,
    cpuPercent: Number((20 - i / 2).toFixed(2)),
  }));
  const serialized = serializeBoundedReceiptJson(publicCpuReceipt(sample({ rows })));
  const publicReceipt = JSON.parse(serialized);
  const cpu = publicReceipt.result.result.cpuPressure;
  assert.equal(publicReceipt.state, 'DONE');
  assert.equal(publicReceipt.result.result.finalVerdict, 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_COMPLETE');
  assert.equal(cpu?.schemaVersion, 'stephanos.battle-bridge-cpu-pressure.v1');
  assert.equal(cpu?.rows.length, 12);
  assert.equal(cpu?.observedRowCount, 20);
  assert.equal(cpu?.rowsTruncated, true);
  assert.equal(cpu?.rows[0].pid, 5900);
  assert.equal(cpu?.rows[0].cpuPercent, 20);
  assert.equal(cpu?.processTerminationAllowed, false);
  assert.equal(cpu?.rawCommandLinesReturned, false);
  assert.equal(serialized.includes('must-not-appear'), false);
  assert.ok(Buffer.byteLength(serialized, 'utf8') <= 9 * 1024);
});

test('public CPU receipt fails closed on untrusted script/path and unknown capture', () => {
  const bad = sample({ rows: [{ ...sample().rows[0], script: 'C:\\private\\secret.ps1' }] });
  const rejected = JSON.parse(serializeBoundedReceiptJson(publicCpuReceipt(bad)));
  assert.equal(rejected.result.result.cpuPressure, null);
  const missing = JSON.parse(serializeBoundedReceiptJson(publicCpuReceipt(null)));
  assert.equal(missing.result.result.cpuPressure, null);
  const permissionEscalated = JSON.parse(serializeBoundedReceiptJson(publicCpuReceipt(sample({ processTerminationAllowed: true }))));
  assert.equal(permissionEscalated.result.result.cpuPressure, null);
});
