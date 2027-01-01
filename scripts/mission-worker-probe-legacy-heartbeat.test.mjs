import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const probeUrl = new URL('./windows/probe-mission-orchestrator-worker-watchdog.ps1', import.meta.url);

test('read-only Mission Worker probe tolerates pre-launch-identity heartbeat shape without weakening health proof', async () => {
  const source = await readFile(probeUrl, 'utf8');
  const projectionStart = source.indexOf('    heartbeat = if ($heartbeat) {');
  const projectionEnd = source.indexOf('    heartbeatPath = $heartbeatPath', projectionStart);
  assert.ok(projectionStart >= 0 && projectionEnd > projectionStart);
  const projection = source.slice(projectionStart, projectionEnd);

  assert.match(
    projection,
    /launchIdentityId = if \(\$heartbeat\.PSObject\.Properties\['launchIdentityId'\]\) \{ \[string\]\$heartbeat\.launchIdentityId \} else \{ '' \}/,
  );
  assert.match(
    projection,
    /workerStartedAtUtc = if \(\$heartbeat\.PSObject\.Properties\['workerStartedAtUtc'\]\) \{ \[string\]\$heartbeat\.workerStartedAtUtc \} else \{ '' \}/,
  );
  assert.doesNotMatch(projection, /^\s*launchIdentityId = \[string\]\$heartbeat\.launchIdentityId/m);
  assert.doesNotMatch(projection, /^\s*workerStartedAtUtc = \[string\]\$heartbeat\.workerStartedAtUtc/m);

  // Missing legacy fields are observation-only. A worker is still healthy only
  // when the existing launch-identity verifier proves the new exact identity.
  assert.match(source, /function Get-VerifiedWorkerLaunchIdentity/);
  assert.match(source, /\$launchIdentityId -notmatch '\^\[0-9a-f\]\{64\}\$'/);
  assert.match(source, /launchIdentityVerified = \[bool\]\$launchIdentity/);
  assert.match(source, /arbitraryTaskNameAllowed = \$false/);
  assert.match(source, /arbitraryPowerShellAllowed = \$false/);
  assert.match(source, /visiblePowerShellRequired = \$false/);
});

test('ordinary Mission Worker process observation requests only its four consumed CIM properties', async () => {
  const source = await readFile(probeUrl, 'utf8');
  const start = source.indexOf('$workerProcess = $null');
  const end = source.indexOf('$commandLineMatchesCanonicalWorker = Test-CanonicalWorkerProcessCommandLine', start);
  assert.ok(start >= 0 && end > start);
  const observation = source.slice(start, end);
  assert.match(observation, /if \(\$heartbeatPid -gt 0\) \{\s*\$workerProcess = Get-CimInstance Win32_Process -Filter \("ProcessId = \{0\}" -f \$heartbeatPid\) -Property ProcessId,CommandLine,ExecutablePath,CreationDate -ErrorAction SilentlyContinue\s*\}/);
  assert.equal((observation.match(/Get-CimInstance/g) || []).length, 1);
  assert.match(observation, /\$commandLine = if \(\$workerProcess\) \{ \[string\]\$workerProcess\.CommandLine \} else \{ '' \}/);

  // Exact property consumers of this ordinary probe and its two existing identity helpers.
  const functionBody = (name) => {
    const from = source.indexOf('function ' + name + ' {');
    const next = source.indexOf('\nfunction ', from + 1);
    const to = next >= 0 ? next : source.indexOf('\n$taskActionMatchesCanonicalWorker =', from + 1);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to);
  };
  const consumed = new Set();
  for (const [body, variable] of [
    [source.slice(start), 'workerProcess'],
    [functionBody('Test-CanonicalWorkerProcessCommandLine'), 'Process'],
    [functionBody('Get-VerifiedWorkerLaunchIdentity'), 'Process'],
  ]) {
    for (const match of body.matchAll(new RegExp('\\$' + variable + '\\.([A-Za-z][A-Za-z0-9]*)', 'g'))) consumed.add(match[1]);
  }
  assert.deepEqual([...consumed].sort(), ['CommandLine', 'CreationDate', 'ExecutablePath', 'ProcessId']);
  const identity = functionBody('Get-VerifiedWorkerLaunchIdentity');
  assert.match(identity, /GetProcessById\(\[int\]\$Process\.ProcessId\)/);
  assert.match(identity, /\$null = \$processCapability\.Handle/);
  assert.match(identity, /\$processCapability\.StartTime\.ToUniversalTime\(\)/);
  assert.match(identity, /\$heartbeatWorkerStartedAtUtc\.Ticks -ne \$processStartedAtUtc\.Ticks/);
  assert.match(source, /launchIdentityVerified = \[bool\]\$launchIdentity/);
});
