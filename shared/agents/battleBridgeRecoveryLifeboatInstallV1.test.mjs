import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  BATTLE_BRIDGE_LIFEBOAT_TASK_NAME,
  planBattleBridgeRecoveryLifeboatInstall,
} from './battleBridgeRecoveryLifeboatInstallV1.mjs';

const CANDIDATE = 'b'.repeat(64);
const ACTIVE = 'a'.repeat(64);

test('first installation bootstraps one bank without falsely claiming A/B rollback', () => {
  const plan = planBattleBridgeRecoveryLifeboatInstall({
    candidateVersion: '1.0.0',
    candidateManifestSha256: CANDIDATE,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.installPlan.mode, 'BOOTSTRAP_SINGLE_KNOWN_GOOD_BANK');
  assert.equal(plan.installPlan.targetBank, 'A');
  assert.equal(plan.installPlan.productionRedundancyReadyAfter, false);
  assert.equal(plan.activeBankOverwriteAllowed, false);
  assert.equal(plan.dualBankOverwriteAllowed, false);
});

test('known-good active A stages only distinct candidate into inactive B', () => {
  const plan = planBattleBridgeRecoveryLifeboatInstall({
    candidateVersion: '1.1.0',
    candidateManifestSha256: CANDIDATE,
    activeBank: 'A',
    activeManifestSha256: ACTIVE,
    activeSelfTestVerdict: 'PASS',
    activeHeartbeatFresh: true,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.installPlan.mode, 'STAGE_INACTIVE_BANK');
  assert.equal(plan.installPlan.targetBank, 'B');
  assert.equal(plan.installPlan.rollbackBank, 'A');
  assert.equal(plan.installPlan.atomicActiveBankSwitchRequired, true);
  assert.equal(plan.installPlan.retainRollbackBankRequired, true);
  assert.equal(plan.installPlan.productionRedundancyReadyAfter, true);
});

test('stale active bank recovers only through inactive bank and does not claim rollback redundancy', () => {
  const sameManifest = planBattleBridgeRecoveryLifeboatInstall({
    candidateVersion: '1.1.0',
    candidateManifestSha256: ACTIVE,
    activeBank: 'A',
    activeManifestSha256: ACTIVE,
    activeSelfTestVerdict: 'PASS',
    activeHeartbeatFresh: false,
  });
  assert.equal(sameManifest.ok, true);
  assert.equal(sameManifest.installPlan.mode, 'RECOVER_STALE_ACTIVE_THROUGH_INACTIVE_BANK');
  assert.equal(sameManifest.installPlan.targetBank, 'B');
  assert.equal(sameManifest.installPlan.rollbackBank, 'A');
  assert.equal(sameManifest.installPlan.requireCandidateSelfTestPass, true);
  assert.equal(sameManifest.installPlan.requireCandidateHeartbeatFresh, true);
  assert.equal(sameManifest.installPlan.productionRedundancyReadyAfter, false);
  assert.equal(sameManifest.activeBankOverwriteAllowed, false);
  assert.equal(sameManifest.dualBankOverwriteAllowed, false);

  const distinctManifest = planBattleBridgeRecoveryLifeboatInstall({
    candidateVersion: '1.1.0',
    candidateManifestSha256: CANDIDATE,
    activeBank: 'B',
    activeManifestSha256: ACTIVE,
    activeSelfTestVerdict: 'PASS',
    activeHeartbeatFresh: false,
  });
  assert.equal(distinctManifest.ok, true);
  assert.equal(distinctManifest.installPlan.targetBank, 'A');
  assert.equal(distinctManifest.installPlan.productionRedundancyReadyAfter, false);
});

test('failed active self-test still fails closed and healthy identical candidate remains rejected', () => {
  assert.equal(planBattleBridgeRecoveryLifeboatInstall({
    candidateVersion: '1.1.0', candidateManifestSha256: CANDIDATE,
    activeBank: 'A', activeManifestSha256: ACTIVE, activeSelfTestVerdict: 'FAIL', activeHeartbeatFresh: false,
  }).blocker, 'LIFEBOAT_ACTIVE_BANK_NOT_KNOWN_GOOD');
  assert.equal(planBattleBridgeRecoveryLifeboatInstall({
    candidateVersion: '1.1.0', candidateManifestSha256: ACTIVE,
    activeBank: 'A', activeManifestSha256: ACTIVE, activeSelfTestVerdict: 'PASS', activeHeartbeatFresh: true,
  }).blocker, 'LIFEBOAT_CANDIDATE_NOT_DISTINCT');
});

test('installer has one fixed limited-user task and fixed local recovery root', async () => {
  const source = await readFile(new URL('../../scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1', import.meta.url), 'utf8');
  assert.match(source, new RegExp(BATTLE_BRIDGE_LIFEBOAT_TASK_NAME));
  assert.match(source, /LOCALAPPDATA/);
  assert.match(source, /Stephanos\\BattleBridgeRecoveryLifeboat/);
  assert.match(source, /RunLevel Limited/);
  assert.match(source, /\$candidateVersion = '1\.3\.0'/);
  assert.match(source, /RepetitionInterval \(New-TimeSpan -Minutes 2\)/);
  assert.match(source, /WakeToRun/);
  assert.match(source, /wakeToRun = \$true/);
  assert.match(source, /MultipleInstances IgnoreNew/);
  assert.doesNotMatch(source, /Param\([^)]*Path/i);
  assert.doesNotMatch(source, /Invoke-Expression/i);
  assert.doesNotMatch(source, /git\.exe/i);
  assert.doesNotMatch(source, /Restart-Computer/i);
});

test('candidate installed-bank heartbeat is required before atomic active-state publication', async () => {
  const source = await readFile(new URL('../../scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1', import.meta.url), 'utf8');
  const executeCandidate = source.indexOf('$candidateOutput = @(');
  const verifyHeartbeat = source.indexOf('Read-FreshHealthyHeartbeat -BankId $targetBank');
  const publishState = source.indexOf('Write-AtomicJson -Path $activeStatePath');
  assert.ok(executeCandidate >= 0);
  assert.ok(verifyHeartbeat > executeCandidate);
  assert.ok(publishState > verifyHeartbeat);
  assert.match(source, /candidateHeartbeatRequiredBeforePromotion = \$true/);
  assert.match(source, /payloadHashVerificationRequired = \$true/);
});

test('bank runner verifies its own payload manifest and has no repo dependency', async () => {
  const source = await readFile(new URL('../../scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1', import.meta.url), 'utf8');
  assert.match(source, /Get-FileHash/);
  assert.match(source, /payload hash does not match its immutable manifest/);
  assert.match(source, /payloadVerified = \$true/);
  assert.match(source, /repoCheckoutRequired = \$false/);
  assert.match(source, /openClawGatewayRequired = \$false/);
  assert.match(source, /-Action RECOVER_REMOTE_ACCESS_STACK/);
  assert.match(source, /remoteAccessAutoHealVerdict/);
  assert.match(source, /remoteChatTransportReauthenticationClaimed = \$false/);
  assert.match(source, /physicalPowerRecoveryClaimed = \$false/);
  assert.doesNotMatch(source, /Documents\\GitHub\\stephan-os/i);
  assert.doesNotMatch(source, /git\.exe/i);
});

test('active launcher can select only A or B and requires proven state + manifest identity', async () => {
  const source = await readFile(new URL('../../scripts/windows/run-battle-bridge-recovery-lifeboat-active-v1.ps1', import.meta.url), 'utf8');
  assert.match(source, /activeBank/);
  assert.match(source, /@\('A', 'B'\)/);
  assert.match(source, /selfTestVerdict/);
  assert.match(source, /manifestSha256/);
  assert.doesNotMatch(source, /USERPROFILE/);
  assert.doesNotMatch(source, /Documents\\GitHub\\stephan-os/i);
});

test('effective WhatIf is refused by the real installer before any filesystem or task operation', async () => {
  const source = await readFile(new URL('../../scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1', import.meta.url), 'utf8');
  const normalized = source.replace(/\r\n/g, '\n');
  assert.match(normalized, /^\[CmdletBinding\(SupportsShouldProcess = \$true\)\]\nparam\(\n    \[switch\]\$StartNow\n\)\n\n\$ErrorActionPreference = 'Stop'\nSet-StrictMode -Version Latest\n\n# This installer is an authorized mutation path, not a read-only planner\.\n# Refuse effective WhatIf before any path, task, staging or receipt operation\.\nif \(\$WhatIfPreference\) \{ throw 'LIFEBOAT_INSTALL_WHATIF_UNSUPPORTED_NO_MUTATION' \}\n\nif \(-not \$env:LOCALAPPDATA\)/);
  assert.equal(normalized.match(/LIFEBOAT_INSTALL_WHATIF_UNSUPPORTED_NO_MUTATION/g)?.length, 1);
  assert.ok(normalized.indexOf('LIFEBOAT_INSTALL_WHATIF_UNSUPPORTED_NO_MUTATION') < normalized.indexOf('PROMOTED_CANDIDATE'));
});

test('Windows PowerShell 5.1 refuses explicit and inherited WhatIf on a disposable incomplete installer copy', {
  skip: process.platform !== 'win32',
}, async () => {
  const source = await readFile(new URL('../../scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1', import.meta.url));
  const root = await mkdtemp(join(tmpdir(), 'stephanos-lifeboat-whatif-fixture-'));
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const fixtureRepo = join(root, 'isolated-repo');
  const copiedInstaller = join(fixtureRepo, 'scripts', 'windows', 'install-battle-bridge-recovery-lifeboat-v1.ps1');
  const fakeLocalAppData = join(root, 'isolated-localappdata');
  const fakeTemp = join(root, 'isolated-temp');
  const wrapper = join(root, 'test-wrapper.ps1');
  const blocker = 'LIFEBOAT_INSTALL_WHATIF_UNSUPPORTED_NO_MUTATION';
  const dependencyFailure = 'LOCALAPPDATA is required.';
  const laterDependencyFailure = 'Required fixed lifeboat component is missing:';
  const windowsPowerShell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const snapshot = async (directory, prefix = '') => {
    const entries = await readdir(directory, { withFileTypes: true });
    const result = [];
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = prefix + entry.name;
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        result.push([relative, 'directory']);
        result.push(...await snapshot(full, relative + '/'));
      } else if (entry.isFile()) {
        result.push([relative, 'file', digest(await readFile(full))]);
      } else {
        assert.fail('unexpected entry in disposable installer fixture: ' + relative);
      }
    }
    return result;
  };
  try {
    // Do not stage any fixed source launcher, runner, action or claim consumer.
    // Even a guard regression can never reach actual installation from this checkout.
    await mkdir(join(fixtureRepo, 'scripts', 'windows'), { recursive: true });
    await mkdir(fakeLocalAppData);
    await mkdir(fakeTemp);
    await writeFile(copiedInstaller, source, { flag: 'wx' });
    await writeFile(join(fakeLocalAppData, 'sentinel.txt'), 'unchanged fixture data', { flag: 'wx' });
    assert.equal(digest(await readFile(copiedInstaller)), digest(source));
    // The false-value controls deliberately clear LOCALAPPDATA only inside their
    // disposable wrapper. They prove parameter precedence at the original first
    // environment prerequisite, without timing or exercising management cmdlet
    // discovery, path probing, staging, task access or installation.
    await writeFile(wrapper, [
      "param([ValidateSet('explicit','inherited','false','confirm-false')][string]$Mode,[string]$CandidatePath)",
      "$ErrorActionPreference = 'Stop'",
      "switch ($Mode) {",
      "  'explicit' { & $CandidatePath -WhatIf -StartNow }",
      "  'inherited' { $WhatIfPreference = $true; & $CandidatePath -StartNow }",
      "  'false' { $WhatIfPreference = $true; $env:LOCALAPPDATA = ''; & $CandidatePath -WhatIf:$false -StartNow }",
      "  'confirm-false' { $WhatIfPreference = $false; $env:LOCALAPPDATA = ''; & $CandidatePath -Confirm:$false -StartNow }",
      "}",
      "",
    ].join('\n'), { flag: 'wx' });
    const before = await snapshot(root);
    for (const mode of ['explicit', 'inherited', 'false', 'confirm-false']) {
      const env = {
        ...Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT']
          .filter(key => typeof process.env[key] === 'string')
          .map(key => [key, process.env[key]])),
        LOCALAPPDATA: fakeLocalAppData,
        TEMP: fakeTemp,
        TMP: fakeTemp,
      };
      const result = spawnSync(windowsPowerShell, [
        '-NoProfile', '-NonInteractive', '-File', wrapper, '-Mode', mode,
        '-CandidatePath', copiedInstaller,
      ], { cwd: fixtureRepo, env, encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 65536 });
      assert.equal(result.error, undefined, mode + ': child must actually complete without timeout or spawn failure');
      assert.equal(result.signal, null, mode + ': child must not terminate by signal');
      assert.equal(result.status, 1, mode + ': exact refusal, not successful install');
      assert.equal(result.stdout.trim(), '', mode + ': no successful install receipt may be emitted');
      assert.doesNotMatch(result.stderr, /PROMOTED_CANDIDATE|ALREADY_CURRENT_HEALTHY|TASK_SETTINGS_REPAIRED/);
      assert.ok(!result.stderr.includes(laterDependencyFailure), mode + ': no case reaches fixed source path discovery');
      if (mode === 'explicit' || mode === 'inherited') {
        assert.ok(result.stderr.includes(blocker), mode + ': effective WhatIf must refuse first');
        assert.ok(!result.stderr.includes(dependencyFailure), mode + ': must not reach the first environment prerequisite');
      } else {
        assert.ok(result.stderr.includes(dependencyFailure), mode + ': real-path control reaches only the first missing environment prerequisite');
        assert.ok(!result.stderr.includes(blocker), mode + ': false WhatIf must not trigger refusal');
      }
      assert.deepEqual(await snapshot(root), before, mode + ': installer must not mutate the disposable filesystem');
      assert.deepEqual(await readdir(fakeLocalAppData), ['sentinel.txt']);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
