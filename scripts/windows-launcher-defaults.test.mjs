import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// The existing PowerShell 5.1 CI entry also exercises real launcher functions.
import './windows-ignition-browser-surfaces.test.mjs';
// Run the actual automatic-wake regression in the existing PowerShell 5.1 job.
import './tests/lifeboat-backend-automatic-wake-coalescing.test.mjs';
// Exercise the WhatIf refusal against a disposable incomplete copy in native PowerShell 5.1.
import '../shared/agents/battleBridgeRecoveryLifeboatInstallV1.test.mjs';
// Run the existing Recovery Mesh source-slice Census and SID controls on Windows 5.1;
// the Ubuntu proof already invokes the same suite directly.
if (process.platform === 'win32') await import('./battle-bridge-recovery-mesh-installer.test.mjs');
// Run the actual Commander inventory and complete-zero launch predicate in the existing
// Windows 5.1 job; the Ubuntu proof invokes the same canonical suite directly.
if (process.platform === 'win32') await import('./desktop-commander-watchdog.test.mjs');

const WINDOWS_LAUNCHER_PS1 = new URL('../windows/Launch-Stephanos-Local.ps1', import.meta.url);
const WINDOWS_LAUNCHER_CMD = new URL('../windows/Launch-Stephanos-Local.cmd', import.meta.url);
const WINDOWS_IGNITE_APPROVAL_PS1 = new URL('../windows/Invoke-Stephanos-Ignite-With-Approval.ps1', import.meta.url);


function launcherFunctionBlock(script, name) {
  const declaration = 'function ' + name + '(';
  const start = script.indexOf(declaration);
  assert.ok(start >= 0, 'missing ' + name + ' function');
  const end = script.indexOf('\nfunction ', start + declaration.length);
  assert.ok(end > start, 'unterminated top-level ' + name + ' function');
  return script.slice(start, end);
}

function balancedOrderedBlock(source, openAt) {
  let depth = 0;
  let quote = '';
  for (let i = openAt; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote) {
        if (source[i + 1] === quote) { i += 1; continue; }
        quote = '';
      }
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}' && --depth === 0) return source.slice(openAt + 1, i);
  }
  assert.fail('unterminated PowerShell hashtable');
}

function parseOrderedPowerShellFields(source, assignment = null) {
  const prefix = assignment ? assignment + ' = [ordered]@{' : '[ordered]@{';
  const start = source.indexOf(prefix);
  assert.ok(start >= 0, 'missing ordered hashtable ' + (assignment || 'inline'));
  const openAt = source.indexOf('{', start);
  const body = balancedOrderedBlock(source, openAt);
  const fields = {};
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /[\s;]/.test(body[i])) i += 1;
    const key = /^[A-Za-z][A-Za-z0-9_]*/.exec(body.slice(i))?.[0];
    if (!key) break;
    i += key.length;
    while (i < body.length && /\s/.test(body[i])) i += 1;
    assert.equal(body[i], '=', 'missing value assignment for ' + key);
    i += 1;
    const begin = i;
    let braces = 0;
    let parens = 0;
    let quote = '';
    while (i < body.length) {
      const ch = body[i];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === "'" || ch === '"') {
        quote = ch;
      } else if (ch === '{') {
        braces += 1;
      } else if (ch === '}') {
        braces -= 1;
      } else if (ch === '(') {
        parens += 1;
      } else if (ch === ')') {
        parens -= 1;
      } else if (ch === ';' && braces === 0 && parens === 0) {
        break;
      } else if (ch === '\n' && braces === 0 && parens === 0 &&
        /^\s*[A-Za-z][A-Za-z0-9_]*\s*=/.test(body.slice(i + 1))) {
        break;
      }
      i += 1;
    }
    assert.equal(Object.hasOwn(fields, key), false, 'duplicate PowerShell field ' + key);
    fields[key] = body.slice(begin, i).trim();
    if (body[i] === ';') i += 1;
  }
  return fields;
}

test('launcher-root mode enables browser auto-open by default', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /\$autoOpenEnabled = if \(\$Mode -eq 'launcher-root'\) \{\s*\$true\s*\}/m,
    'launcher-root mode must force auto-open enabled by default',
  );
});

test('launcher-root startup command uses canonical stephanos:ignite flow', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /\$launcherRootCanonicalCommand = 'npm run stephanos:ignite'/m,
    'launcher-root must preserve canonical ignition entrypoint as the safe default',
  );
  assert.doesNotMatch(
    script,
    /\$launcherRootCommand = 'npm run stephanos:serve'/m,
    'launcher-root must not use direct serve entrypoint anymore',
  );
});

test('launcher-root cmd default launch does not require explicit -AutoOpen switch', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_CMD, 'utf8');
  assert.doesNotMatch(
    script,
    /-Mode launcher-root -BootMode cockpit -AutoOpen/,
    'default launcher-root invocation should not require -AutoOpen',
  );
  assert.match(
    script,
    /-Mode launcher-root -BootMode cockpit/,
    'default launcher-root invocation must remain launcher-root cockpit',
  );
});

test('vite-dev localhost launch still uses explicit AutoOpen switch behavior', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /Ensure-ProcessRunning -StepLabel 'vite-dev ui' -HealthUrl \$viteDevUrl -WindowTitle 'Stephanos Vite Dev' -Command 'npm --prefix stephanos-ui run dev'/m,
    'vite-dev mode must continue to use npm --prefix stephanos-ui run dev',
  );
  assert.match(
    script,
    /elseif \(\$isLocalhostLaunch\) \{\s*\$AutoOpen\.IsPresent\s*\}/m,
    'non-launcher-root localhost launches should still require -AutoOpen',
  );
});


test('launcher-root uses windows-native fallback chain for browser opening', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /Name = 'cmd-start'[\s\S]*?cmd\.exe \/d \/c start/m,
    'browser open should attempt cmd /c start first for reliable URL shell association',
  );
  assert.match(
    script,
    /Name = 'explorer'[\s\S]*?Start-Process -FilePath 'explorer\.exe'/m,
    'browser open should fall back to explorer.exe',
  );
  assert.match(
    script,
    /Name = 'start-process-url'[\s\S]*?Start-Process -FilePath \$Url/m,
    'browser open should keep Start-Process URL as final fallback',
  );
});

test('launcher-root cockpit mode still resolves launcher and runtime browser surfaces', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /\[string\]\$BootMode = 'cockpit'/m,
    'launcher-root default boot mode must remain cockpit',
  );
  assert.match(
    script,
    /'cockpit' \{ return @\(\$surfaceMap\.launcher, \$surfaceMap\.runtime, \$surfaceMap\.openclaw\) \}/m,
    'cockpit mode must still open both launcher and runtime surfaces',
  );
});


test('launcher-root delegates desktop Ignite through generated-dist approval helper', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /\$launcherRootCommand = 'powershell\.exe -ExecutionPolicy Bypass -File \.\\windows\\Invoke-Stephanos-Ignite-With-Approval\.ps1 -RepositoryRoot \.'/m,
    'desktop launcher-root must call the approval helper inside the resolved PR worktree instead of bypassing ignition safety',
  );
});

test('launcher-root resolves PR worktree root before falling back to launcher script root', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\[string\]\$RepositoryRoot = ''/m, 'launcher must accept an explicit repository root for exact-head proof worktrees');
  assert.match(script, /Resolve-LauncherRepositoryRoot[\s\S]*?\$RequestedRoot[\s\S]*?\$env:STEPHANOS_PROOF_WORKTREE_ROOT[\s\S]*?\$PWD\.Path[\s\S]*?Split-Path -Parent \$PSScriptRoot/m, 'launcher must prefer explicit/env/current PR worktree before script-root fallback');
  assert.match(script, /scripts\/ignite-stephanos-local\.mjs[\s\S]*?windows\/Invoke-Stephanos-Ignite-With-Approval\.ps1/m, 'launcher root resolution must validate the Stephanos ignition and approval helper files');
  assert.match(script, /Start-Process -FilePath 'powershell\.exe' -WorkingDirectory \$repoRoot/m, 'launcher must start child proof windows from the resolved repository root');
  assert.match(script, /Set-Location '\$escapedRepoRoot'/m, 'launcher child command must set location to the resolved PR worktree root');
});

test('desktop Ignite approval helper resolves and logs PR worktree root', async () => {
  const script = await readFile(WINDOWS_IGNITE_APPROVAL_PS1, 'utf8');
  assert.match(script, /\[string\]\$RepositoryRoot = ''/m, 'approval helper must accept the launcher-resolved repository root');
  assert.match(script, /Resolve-IgniteRepositoryRoot[\s\S]*?\$RequestedRoot[\s\S]*?\$env:STEPHANOS_PROOF_WORKTREE_ROOT[\s\S]*?\$PWD\.Path[\s\S]*?Split-Path -Parent \$PSScriptRoot/m, 'approval helper must prefer PR worktree inputs before script-root fallback');
  assert.match(script, /Set-Location -LiteralPath \$repoRoot/m, 'approval helper must run npm ignition commands from the resolved PR worktree root');
  assert.match(script, /selected repository root: \$repoRoot/m, 'approval helper must emit deterministic proof of the selected worktree root');
});

test('desktop Ignite approval helper preserves operator-gated recovery safety locks', async () => {
  const script = await readFile(WINDOWS_IGNITE_APPROVAL_PS1, 'utf8');
  assert.match(script, /\$normalIgniteCommand = "npm run stephanos:ignite -- --expected-main \$requestedHead"/m, 'normal desktop Ignite must run safe default ignition pinned to the requesting head');
  assert.match(script, /\$approvedIgniteCommand = "npm run stephanos:ignite -- --approve-local-merge --expected-main \$requestedHead"/m, 'approved path must preserve explicit recovery approval and the requesting head');
  assert.match(script, /Test-GeneratedDistRecoveryAvailable[\s\S]*?\$Packet\.localOnlyDistOnly -eq \$true[\s\S]*?--approve-local-merge/m, 'approve button must be gated by generated-dist-only recovery availability');
  assert.match(script, /if \(\$approvalAvailable\) \{[\s\S]*?Approve local recovery/m, 'approve button must only be added when recovery is available');
  assert.match(script, /elseif \(\$sourceDivergence\) \{[\s\S]*?View source divergence details[\s\S]*?Copy source merge repair packet[\s\S]*?Start approved source merge check/m, 'source divergence popup must offer assistance instead of generated-dist approval');
  assert.match(script, /Format-ApprovalPacketText[\s\S]*?localOnlyDistOnly -ne \$true[\s\S]*?Format-SourceDivergenceDetails/m, 'source divergence path must not use generated-dist approval copy');
  assert.match(script, /Copy-TextToClipboard -Text \$sourceRepairPacketText[\s\S]*?Copied repair packet/m, 'source divergence can copy a repair packet with confirmation');
  assert.match(script, /operator cancelled or approval unavailable; no generated-dist recovery or source merge completion was run/m, 'cancel/unavailable path must not run recovery');
  assert.match(script, /Popup failed[\s\S]*?run: \$approvedIgniteCommand/m, 'generated-dist popup failure must fall back to clear CLI repair instruction');
  assert.match(script, /Popup failed[\s\S]*?source-merge-repair-packet/m, 'source divergence popup failure must emit a repair packet');
  assert.match(script, /no auto-push[\s\S]*?no Codex auto-dispatch[\s\S]*?no OpenClaw unlock[\s\S]*?no merge-ready flip/m, 'popup must show safety locks remain closed');
  assert.match(script, /\$approvedOpenClawRestartCommand = "npm run stephanos:ignite -- --approve-openclaw-service-restart --expected-main \$requestedHead"/m, 'OpenClaw recovery must retain its explicit approved restart and requesting head');
  assert.match(script, /Test-OpenClawRestartAvailable[\s\S]*?connectionVerdict -eq 'openclaw-service-running-not-connected'[\s\S]*?details.service.exists -eq \$true[\s\S]*?details.service.verified -eq \$true[\s\S]*?endpointIdentityVerified -eq \$true[\s\S]*?portOwnerVerified -eq \$true/m, 'OpenClaw restart button must be gated by known safe readiness state');
  assert.match(script, /Restart OpenClaw service/m, 'desktop popup must expose the exact safe OpenClaw restart button label');
  assert.match(script, /OpenClaw appears to have started on power-up, but failed readiness\/connection health/m, 'OpenClaw popup must explain startup connect recovery cause');
  assert.match(script, /no OpenClaw mutation[\s\S]*?no OpenClaw task execution[\s\S]*?no auto-push[\s\S]*?no Codex auto-dispatch[\s\S]*?no merge-ready flip/m, 'OpenClaw recovery popup must show service-only safety locks');
});

test('desktop Ignite source merge assistance stays two-step and conflict-safe', async () => {
  const script = await readFile(WINDOWS_IGNITE_APPROVAL_PS1, 'utf8');
  assert.match(script, /\$sourceMergeCheckCommand = 'git merge --no-commit --no-ff origin\/main'/m, 'source merge check must be explicit and non-committing');
  assert.match(script, /Invoke-ApprovedSourceMergeCheck[\s\S]*?git merge --no-commit --no-ff origin\/main[\s\S]*?git diff --name-only --diff-filter=U/m, 'approved check must trial merge and immediately inspect conflicts');
  assert.match(script, /source merge check found conflicts; aborting trial merge[\s\S]*?git merge --abort[\s\S]*?source-merge-repair-packet/m, 'conflicts must abort the trial merge and produce a repair packet');
  assert.match(script, /source merge check found no conflicts; requesting second approval before commit[\s\S]*?Show-SourceMergeCompletionApproval[\s\S]*?git commit -m 'Merge origin\/main after approved source merge check'/m, 'no-conflict check must ask for Complete source merge before commit');
  assert.match(script, /operator declined Complete source merge; aborting uncommitted trial merge[\s\S]*?git merge --abort/m, 'declining second approval must avoid committing and abort the trial merge');
  assert.doesNotMatch(script, /& git push|git push|Set-OpenClaw|Start-Codex|mergeReady\s*=\s*\$true/m, 'source merge assistance must not push or unlock readiness automation');
});

test('ignition button path selects splash/status browser UI before launcher-root process startup', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\$visiblePowerShellRequired = \$false/m, 'launcher must encode no visible PowerShell requirement');
  assert.match(script, /primaryUi = 'splash-status-browser'/m, 'status model must identify splash/status browser as primary UI');
  assert.match(script, /Show-IgnitionSplashScreen[\s\S]*?\$port4173Before = Get-PortListenerSnapshot -Port 4173/m, 'splash/status UI must be shown before launcher process probing/startup');
});

test('ignition process output stays hidden and redirected in attended and unattended modes', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /Start-Process -FilePath 'powershell\.exe' -WorkingDirectory \$repoRoot -WindowStyle \$childWindowStyle -RedirectStandardOutput \$stdoutLog -RedirectStandardError \$stderrLog/m, 'PowerShell process must retain bounded log redirects with the adjudicated window style');
  assert.match(script, /\$childWindowStyle = 'Hidden'/m, 'attended and unattended helpers keep the console hidden while explicit approval dialogs retain their existing behavior');
  assert.doesNotMatch(script, /Start-Process -FilePath 'powershell\.exe'[\s\S]*?'-NoExit'/m, 'launcher must not keep a visible PowerShell wall open as the primary UI');
});

test('launcher-root delegates backend UI and runtime proof to Battle Bridge supervisor before browser waits', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(
    script,
    /starting Battle Bridge supervisor through launcher-root approval helper[\s\S]*?Start-DevWindow -Title 'Stephanos Battle Bridge Ignition Supervisor'[\s\S]*?Wait-ForBattleBridgeSupervisorReady[\s\S]*?waiting for launcher-root shell/m,
    'launcher-root proof must be delegated to Battle Bridge supervisor final contract before browser waits',
  );
  assert.doesNotMatch(
    script,
    /Ensure-ProcessRunning -StepLabel 'launcher-root ui'/m,
    'launcher-root must not keep an independent legacy UI readiness path',
  );
});

test('ignition records bounded status and log destinations in proof workspace', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\$canonicalSharedWorkspaceRoot = if \(\$SharedWorkspace[\s\S]*?Join-Path \(\[Environment\]::GetFolderPath\('MyDocuments'\)\) 'Stephanos-openclaw-workspace'/m, 'ignition proof workspace must default to canonical Documents shared workspace');
  assert.match(script, /\$ignitionProofRoot = \$canonicalSharedWorkspaceRoot/m, 'normal launcher proof root must be the canonical shared workspace');
  assert.doesNotMatch(script, /GetTempPath\(\)[\s\S]*stephanos-ignition-proof/m, 'normal launcher mode must not use AppData Temp ignition proof paths');
  assert.match(script, /\$ignitionStatusPath = Join-Path \$ignitionProofRoot 'launcher-status\.json'/m, 'status destination must be recorded');
  assert.match(script, /logRoot = \(Join-Path \$ignitionProofRoot 'logs'\)/m, 'log root must be recorded in status payload');
  assert.match(script, /stdoutLog = \$stdoutLog; stderrLog = \$stderrLog/m, 'per-process stdout/stderr log destinations must be recorded');
});

test('ignition failure status preserves exact blocker and next operator action', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /function Fail-Step[\s\S]*if \(-not \$Outcome\)[\s\S]*Get-IgnitionStatusProjection -Phase 'blocked' -Message \$Step[\s\S]*childIgnitionBlocker = \$childBlocker/m, 'current failure must remain primary and retain child evidence');
  assert.match(script, /Publish-IgnitionTerminalOutcome -Outcome \$Outcome[\s\S]*\$surfacedBlocker = \$Outcome\.blocker/m, 'failure publication and presentation must consume the same adjudicated outcome');
  assert.match(script, /function Publish-IgnitionTerminalOutcome[\s\S]*Write-IgnitionSupportSnapshot -Verdict \$verdict -Outcome \$Outcome/m, 'support snapshot must consume the same outcome and nested child evidence');
});


test('launcher-root splash uses detailed ignition stage model', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  for (const stage of [
    'source-update',
    'build',
    'verify',
    'restart',
    'served-proof',
  ]) {
    assert.match(script, new RegExp(`id = '${stage}'`), `missing ignition stage ${stage}`);
  }
  assert.match(script, /ignitionStages = Get-IgnitionStageSnapshot -CurrentStageId \$currentStage/m, 'status payload must project the detailed stage snapshot');
  assert.match(script, /aria-label="Detailed ignition stages"/m, 'splash HTML must render detailed stages as primary browser UI');
});

test('ignition status preserves destination paths, blocker actions, and non-primary PowerShell wall truth', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  const projection = launcherFunctionBlock(script, 'Resolve-IgnitionStatusProjection');
  const payload = parseOrderedPowerShellFields(projection, '$payload');
  const destinations = parseOrderedPowerShellFields(payload.destinations);
  assert.deepEqual(destinations, {
    statusPath: '$ignitionStatusPath',
    splashPath: '$ignitionSplashPath',
    logRoot: "(Join-Path $ignitionProofRoot 'logs')",
    transcriptPath: '$ignitionTranscriptPath',
    supportSnapshotPath: '$ignitionSupportSnapshotPath',
  }, 'status, splash, log, transcript and support destinations must be bound by name');
  assert.equal(payload.currentStage, '$currentStage');
  assert.equal(payload.primaryUi, "'splash-status-browser'");
  assert.equal(payload.visiblePowerShellRequired, '$visiblePowerShellRequired');
  assert.match(payload.nextOperatorAction, /\$Extra\.ContainsKey\('nextOperatorAction'\)/);
  assert.match(payload.blocker, /\$Extra\.ContainsKey\('blocker'\)/);
  const publish = launcherFunctionBlock(script, 'Publish-IgnitionStatusProjection');
  assert.match(publish, /Write-IgnitionJson\s+-Path\s+\$ignitionStatusPath\s+-Value\s+\$Outcome/);
  const wrapper = launcherFunctionBlock(script, 'Write-IgnitionStatus');
  assert.match(wrapper, /Get-IgnitionStatusProjection\s+-Phase\s+\$Phase/);
  const fail = launcherFunctionBlock(script, 'Fail-Step');
  assert.match(fail, /Get-IgnitionStatusProjection\s+-Phase\s+'blocked'/);
  assert.match(fail, /currentStage\s*=\s*'blocked'/);
  assert.match(fail, /nextOperatorAction\s*=\s*\$nextAction/);
  assert.match(fail, /blocker\s*=\s*\$blocker/);
  assert.match(script, /aria-label="Blocker and operator action"/);
  assert.match(script, /\$visiblePowerShellRequired\s*=\s*\$false/);
});

test('ordered ignition proof assertions tolerate formatting and field order but not field identity drift', () => {
  const a = parseOrderedPowerShellFields("[ordered]@{ a = $x; b = 'ok' }");
  const b = parseOrderedPowerShellFields("[ordered]@{\n b='ok'\n a=$x\n}");
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, parseOrderedPowerShellFields("[ordered]@{a=$wrong; b='ok'}"));
});

test('professional ignition emits support snapshot and proof transcript with exact-head gate', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\$ignitionTranscriptPath = Join-Path \$ignitionProofRoot 'ignition-proof-transcript\.jsonl'/m, 'proof transcript path must be deterministic');
  assert.match(script, /\$ignitionSupportSnapshotPath = Join-Path \$ignitionProofRoot 'support-snapshot\.json'/m, 'support snapshot path must be deterministic');
  assert.match(script, /function Write-IgnitionTranscript[\s\S]*Add-IgnitionUtf8NoBomLine -Path \$ignitionTranscriptPath/m, 'launcher must append proof transcript events through the BOM-free ignition writer');
  assert.match(script, /function Write-IgnitionSupportSnapshot[\s\S]*schema = 'stephanos\.ignition\.support-snapshot\.v1'[\s\S]*runtimePort = 4173/m, 'launcher must emit support snapshot for local proof');
  assert.match(script, /exactHeadApprovalRequired = \$true[\s\S]*exactHeadApprovalStatus = 'required-before-merge-proof'/m, 'exact-head approval must remain required for merge proof');
});

test('professional ignition splash refreshes real status and preserves safe autofix boundaries', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /function Update-IgnitionSplashScreen[\s\S]*<meta http-equiv="refresh" content="2">/m, 'splash must refresh as status changes');
  assert.match(script, /safeAutoFixPolicy = 'known-generated-runtime-stoppers-only; no source deletion; no hidden blockers'/m, 'status must encode safe autofix policy');
  assert.match(script, /noSourceDeletion = \$true/m, 'workspace check status must explicitly forbid source deletion');
  assert.match(script, /hiddenBlockersAllowed = \$false/m, 'classification status must not hide blockers');
  assert.match(script, /safeAutoFixScope = 'known-generated-runtime-stoppers-only'/m, 'cleanup stage must limit safe autofix scope');
  assert.doesNotMatch(script, /Remove-Item[\s\S]*-Recurse[\s\S]*\$repoRoot|git reset --hard|git clean -fdx/, 'launcher must not delete source or reset the worktree');
});

test('launcher-root supervisor wait observes child ignition repair packets', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /function Get-LauncherChildBlocker[\s\S]*source-update-status\|repair-packet[\s\S]*ConvertFrom-Json[\s\S]*ignitionStatus[\s\S]*BLOCKED/m, 'launcher must parse structured blocked ignition packets from child logs');
  assert.match(script, /blocked for safety: \$\{reason\}/m, 'child blocker message must preserve exact reason text');
  assert.match(script, /Wait-ForUrl\(\[string\]\$StepLabel, \[string\]\$Url, \[int\]\$TimeoutSeconds = 120, \[switch\]\$ObserveChildIgnitionBlocker\)/m, 'runtime wait must support child blocker observation');
  assert.match(script, /Wait-ForBattleBridgeSupervisorReady/m, 'launcher-root must wait on Battle Bridge supervisor instead of runtime-status final gate');
  assert.doesNotMatch(script, /Wait-ForUrl -StepLabel 'launcher-root runtime-status endpoint'/m, 'launcher-root must not use runtime-status as final gate');
});
test('ready ignition status marks all launcher stages complete', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\$ready = \$CurrentStageId -eq 'ready'/m, 'ready status must be explicitly detected');
  assert.match(script, /if \(\$ready\) \{\s*'complete'\s*\}/m, 'ready status must mark all stages complete');
  assert.match(script, /function Complete-IgnitionLaunch[\s\S]*Get-IgnitionStatusProjection -Phase 'ready'[\s\S]*Complete-IgnitionLaunch -Extra @\{ currentStage = 'ready'/m, 'final completion must publish the adjudicated ready stage');
});

test('status page shows OpenClaw startup state from ignition child logs', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /openclaw-autostart-status/, 'launcher must observe OpenClaw autostart status packets from bounded ignition logs');
  assert.match(script, /aria-label="OpenClaw startup status"/, 'splash/status page must render OpenClaw startup state');
  assert.match(script, /openClawStartupState/, 'status payload must include OpenClaw startup state');
});

test('launcher final readiness does not require OpenClaw and presents it as optional degradation', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.doesNotMatch(script, /\$SupervisorRecord\.services\.openClaw18789\.ready -eq \$true -and/m, 'OpenClaw readiness must not gate the final Stephanos supervisor contract');
  assert.match(script, /openClawStartupState = if \(\$SupervisorRecord\.services\.openClaw18789\.ready\) \{ 'ready' \} else \{ 'degraded' \}/m, 'missing OpenClaw must be projected as degraded rather than pending\/blocked');
  assert.match(script, /OpenClaw startup \(optional\):/m, 'ignition UI must make the optional contract explicit');
});


test('visual ignition cockpit contains traffic lights progress proof cards and no script injection', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /trafficLight = if \(\$Phase -eq 'ready'\) \{ 'green' \}/, 'status payload must include traffic light projection');
  assert.match(script, /progressPercentage = if \(\$currentStage -eq 'ready'\) \{ 100 \}/, 'status payload must include deterministic progress percentage');
  assert.match(script, /aria-label="Traffic-light status"/, 'splash must render browser-visible traffic lights');
  assert.match(script, /aria-label="Ignition progress"/, 'splash must render a progress bar');
  assert.match(script, /aria-label="Build verify pull restart serve proof cards"/, 'splash must render proof cards');
  assert.match(script, /Enter Stephanos locked until served proof passes/, 'splash must keep Enter Stephanos locked until proof passes');
  assert.doesNotMatch(script, /<script[\s>]/i, 'splash must not inject executable browser script');
});

test('ReadinessReportOnly is a guarded report path and leaves normal launch invocation unchanged', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\[switch\]\$ReadinessReportOnly/m, 'launcher must expose an explicit report-only switch');
  assert.match(script, /if \(\$ReadinessReportOnly\.IsPresent\) \{[\s\S]*?node scripts\/launcher-readiness-live-facts\.mjs --report --json[\s\S]*?exit \$LASTEXITCODE[\s\S]*?\}/m, 'report-only path must delegate to the live facts collector/readiness report and exit before launch behavior');
  assert.match(script, /Ensure-ProcessRunning -StepLabel 'backend'/m, 'normal launcher path must still contain backend startup after report-only guard');
  assert.match(script, /Start-DevWindow -Title 'Stephanos Battle Bridge Ignition Supervisor' -Command \$launcherRootCommand/m, 'normal launcher-root startup must delegate to Battle Bridge supervisor');
});

test('Windows launcher splash/status handoff reads Battle Bridge supervisor current record', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\$battleBridgeSupervisorCurrentPath = Join-Path \$canonicalSharedWorkspaceRoot 'status\/battle-bridge-ignition-supervisor-current\.json'[\s\S]*Get-BattleBridgeSupervisorCurrentRecord/m, 'launcher must read supervisor current record from canonical workspace');
  assert.match(script, /Convert-SupervisorRecordToIgnitionStatus[\s\S]*battleBridgeSupervisor = \$SupervisorRecord/m, 'splash payload must project supervisor truth instead of a second independent splash truth');
  assert.match(script, /function Resolve-IgnitionStatusProjection[\s\S]*Test-BattleBridgeSupervisorFinalContract[\s\S]*desktop-ignition-service-proof-unproven/m, 'desktop completion must consume the shared current-head service contract');
});

test('desktop ignition gives eligible control-plane failure one Sovereign Commander repair and one retry', async () => {
  const helper = await readFile(WINDOWS_IGNITE_APPROVAL_PS1, 'utf8');
  const launcher = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(helper, /Test-SovereignCommanderControlPlaneAutohealEligible/);
  assert.match(helper, /CONTROL_PLANE_FIXED_INSTALLER_FAILED/);
  assert.match(helper, /sovereign-commander-ignition-autoheal\.mjs/);
  assert.match(helper, /retrying safe default ignition once after Sovereign Commander repair/);
  assert.doesNotMatch(helper, /while\s*\([^)]*SovereignCommander/i);
  assert.match(launcher, /ignitionHelperProcess.*Start-DevWindow[\s\S]*?-ReturnProcess/);
  assert.match(
    launcher,
    /ignitionHelperProcess\.HasExited[\s\S]*?WaitForExit\(\)[\s\S]*?Refresh\(\)[\s\S]*?\$helperExitCode = \$script:ignitionHelperProcess\.ExitCode[\s\S]*?\$null -ne \$helperExitCode -and \[int\]\$helperExitCode -ne 0/,
    'launcher must reap and refresh the helper before treating an observed non-zero exit code as failure',
  );
  assert.doesNotMatch(
    launcher,
    /ignitionHelperProcess\.HasExited\s+-and\s+\$script:ignitionHelperProcess\.ExitCode\s+-ne\s+0/,
    'a transient null ExitCode must never be interpreted as helper failure',
  );
});


test('Edge discovery tolerates missing ProgramFiles x86 in non-interactive launcher environments', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /foreach \(\$programRoot in @\(\$\{env:ProgramFiles\(x86\)\}, \$env:ProgramFiles, \$env:LOCALAPPDATA\)\)/);
  assert.match(script, /if \(\$programRoot\) \{[\s\S]*?Join-Path \$programRoot 'Microsoft\\Edge\\Application\\msedge\.exe'/);
  assert.doesNotMatch(script, /Join-Path \$\{env:ProgramFiles\(x86\)\}/);
});


test('Windows launcher parses cleanly before Ignition can expose a PowerShell wall', { skip: process.platform !== 'win32' }, () => {
  const launcherPath = fileURLToPath(WINDOWS_LAUNCHER_PS1);
  const escapedPath = launcherPath.replaceAll("'", "''");
  const command = `$tokens=$null; $errors=$null; [System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null; if ($errors.Count -gt 0) { $errors | ForEach-Object { $_.Message } | Write-Error; exit 1 }`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    shell: false,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
});

test('retained-custody preparation passes native arguments through a PowerShell-safe splat', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /\$prepareArgs = @\([\s\S]*?'prepare-retained-migration'[\s\S]*?'--expected-cycle'[\s\S]*?\[string\]\$inspection\.projectionReservationId[\s\S]*?'--expected-digest'[\s\S]*?\[string\]\$inspection\.projectionDigest[\s\S]*?'--expected-main'[\s\S]*?\$expectedMain[\s\S]*?'--expected-owner-digest'[\s\S]*?\[string\]\$inspection\.heldOwner\.digest[\s\S]*?'--operator-approved'[\s\S]*?\)/m);
  assert.match(script, /\(& \$nodeExecutable \$recoveryScript @prepareArgs 2>\$null \| Out-String\)\.Trim\(\)/m);
  assert.doesNotMatch(script, /\$prepareText = \(& \$nodeExecutable \$recoveryScript 'prepare-retained-migration'\s*\r?\n\s*'--expected-cycle'/m);
});

test('Ignition commissions only the exact missing Sovereign fixed runtime and then requires a normal restart', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /function Invoke-SovereignFixedRuntimeCommissioning/);
  assert.match(script, /sovereign-fixed-runtime-install-current-v1\.mjs/);
  assert.match(script, /Read-FixedRuntimeAdapter 'qualification'/);
  assert.match(script, /\[string\]\$qualification\.Value\.state -eq 'RESTART_REQUIRED'/);
  assert.match(script, /Read-FixedRuntimeAdapter 'status'/);
  assert.match(script, /\[string\]\$status\.Value\.state -ne 'MISSING'/);
  assert.match(script, /FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING/);
  assert.match(script, /Read-FixedRuntimeAdapter 'prepare'/);
  assert.match(script, /READY_FOR_OPERATOR_APPROVAL/);
  assert.match(script, /payloadSha256/);
  assert.match(script, /scriptSha256/);
  assert.match(script, /Start-Process -FilePath \$powerShellExecutable[\s\S]*?-Verb RunAs[\s\S]*?-Wait -PassThru/);
  assert.match(script, /'-EncodedCommand'/);
  assert.match(script, /Use the normal Windows Restart command/);
  assert.match(script, /Invoke-SovereignCommanderRetainedCustodyPreparation\) \{\s*exit 0\s*\}/);
  assert.match(script, /if \(Invoke-SovereignFixedRuntimeCommissioning\) \{\s*Write-LiveLog 'Protected Sovereign fixed runtime remains separately held\. Continuing ordinary Stephanos startup in degraded mode\.'\s*\}/);
  assert.match(script, /if \(Invoke-SovereignFixedRuntimeCommissioning\)[\s\S]*?Write-IgnitionStatus -Phase 'checking-workspace-dirt'/);
  assert.doesNotMatch(script, /if \(Invoke-SovereignFixedRuntimeCommissioning\) \{\s*exit 0\s*\}/);
  const fn = script.match(/function Invoke-SovereignFixedRuntimeCommissioning[\s\S]*?^}\r?$/m)?.[0] || '';
  assert.ok(fn);
  assert.doesNotMatch(fn, /Restart-Computer|shutdown\.exe|Stop-Computer|Invoke-Expression|cmd\.exe|git\s+reset|git\s+clean|git\s+push/i);
  assert.match(fn, /\$candidateInvalid = [\s\S]*?powershellExecutable -cne \$powerShellExecutable[\s\S]*?pcRestartAuthority -ne \$false/);
});

test('Ignition offers exact retained-custody preparation without restart or release authority', async () => {
  const script = await readFile(WINDOWS_LAUNCHER_PS1, 'utf8');
  assert.match(script, /function Invoke-SovereignCommanderRetainedCustodyPreparation/);
  assert.match(script, /sovereign-maintenance-custody-recovery\.mjs/);
  assert.match(script, /inspect-retained-migration/);
  assert.match(script, /prepare-retained-migration/);
  assert.match(script, /--expected-cycle/);
  assert.match(script, /--expected-digest/);
  assert.match(script, /--expected-main/);
  assert.match(script, /--expected-owner-digest/);
  assert.match(script, /--operator-approved/);
  assert.match(script, /MessageBoxButtons\]::YesNo/);
  assert.match(script, /MessageBoxDefaultButton\]::Button2/);
  assert.match(script, /requiresLaterFullBoot -ne \$true/);
  assert.match(script, /custodyReleased -ne \$false/);
  assert.match(script, /pcRestartAllowed -ne \$false/);
  assert.match(script, /Use the normal Windows Restart command/);
  assert.match(script, /Invoke-SovereignCommanderRetainedCustodyPreparation\) \{\s*exit 0/);
  const fn = script.match(/function Invoke-SovereignCommanderRetainedCustodyPreparation[\s\S]*?^}\r?$/m)?.[0] || '';
  assert.ok(fn);
  assert.doesNotMatch(fn, /Restart-Computer|shutdown\.exe|Stop-Computer|Start-Process\s+[^\n]*powershell/i);
  assert.doesNotMatch(fn, /Invoke-Expression|cmd\.exe|git\s+reset|git\s+clean|git\s+push/i);
  assert.doesNotMatch(fn, /^\s+-(?:or|and)\b/m, 'Windows PowerShell 5.1 must not depend on a binary operator at the start of a continuation line');
});

// Real WMI/PowerShell 5.1 proof runs only on the existing hosted Windows job.
// Exercise only the extracted query routine; no watchdog lifecycle is run.
test('Desktop watchdog WMI projection preserves exact matcher and actual test-host Node metadata', { skip: process.platform !== 'win32' }, async () => {
  const source = await readFile(new URL('./windows/run-desktop-commander-watchdog-hidden.ps1', import.meta.url), 'utf8');
  const start = source.indexOf('function ConvertTo-CommanderProcessObservation {'), end = source.indexOf('function Resolve-CommanderPackage {');
  assert.ok(start >= 0 && end > start);
  const query = source.slice(start, end);
  const script = String.raw`$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
${query}
$script:fixtureRows=@(
 [pscustomobject]@{FixtureId=1;Name='node.exe';CommandLine='C:\fixture\desktop-commander\dist\index.js remote'},
 [pscustomobject]@{FixtureId=2;Name='NODE.EXE';CommandLine='C:\fixture\desktop-commander\dist\index.js remote '},
 [pscustomobject]@{FixtureId=3;Name='powershell.exe';CommandLine='C:\fixture\desktop-commander\dist\index.js remote'},
 [pscustomobject]@{FixtureId=4;Name='node.exe';CommandLine=$null},
 [pscustomobject]@{FixtureId=5;Name='node.exe';CommandLine='C:\fixture\another-package\dist\index.js remote'},
 [pscustomobject]@{FixtureId=6;Name='node.exe';CommandLine='C:\fixture\desktop-commander\other\index.js remote'},
 [pscustomobject]@{FixtureId=7;Name='node.exe';CommandLine='C:\fixture\desktop-commander\dist\index.js local'},
 [pscustomobject]@{FixtureId=8;Name='node.exe';CommandLine='C:\fixture\desktop-commander\dist\index.js remotely'}
)
$script:fixtureCalls=@();$script:fixtureDenied=$false
function Get-CimInstance {
 [CmdletBinding()]param([string]$ClassName,[string]$Filter,[string[]]$Property)
 $script:fixtureCalls+=,[pscustomobject]@{className=$ClassName;filter=$Filter;properties=($Property -join ',');errorAction=[string]$PSBoundParameters['ErrorAction']}
 if($script:fixtureDenied){Write-Error 'fixture query refused';return}
 # Deliberately return non-Node and malformed rows even though filter is set;
 # preserve the exact local matching predicates while refusing global absence.
 return $script:fixtureRows
}
try{
 # Preserve the original exact selected fixture IDs independently of the
 # new count-only observation. This calls only the pure row classifier.
 $selected=@($script:fixtureRows|Where-Object{(ConvertTo-CommanderProcessObservation -Rows @($_) -QuerySucceeded $true).observedMatchingProcessCount -eq 1}|ForEach-Object{$_.FixtureId})
 $complete=ConvertTo-CommanderProcessObservation -Rows @($script:fixtureRows|Where-Object{$_.FixtureId -notin @(3,4)}) -QuerySucceeded $true
 $partial=Get-CommanderProcessObservation
 $script:fixtureDenied=$true
 $denied=Get-CommanderProcessObservation
}finally{Remove-Item Function:\Get-CimInstance -Force}
# Compare only the existing test-host Node PID; other runner processes may
# change concurrently. No raw command-line value is returned or printed.
$testPid=${process.pid}
$baseline=@(Get-CimInstance Win32_Process -Filter ('ProcessId='+$testPid) -ErrorAction Stop)
$projected=@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -Property Name,CommandLine -ErrorAction Stop|Where-Object{[string]$_.Handle -ceq [string]$testPid})
$actualParity=($baseline.Count -eq 1 -and $projected.Count -eq 1 -and
 $baseline[0].Name -eq 'node.exe' -and $projected[0].Name -eq $baseline[0].Name -and
 -not [string]::IsNullOrWhiteSpace([string]$baseline[0].CommandLine) -and
 [string]$projected[0].CommandLine -ceq [string]$baseline[0].CommandLine)
[pscustomobject]@{selected=$selected;complete=$complete;partial=$partial;denied=$denied;calls=$script:fixtureCalls;actualParity=$actualParity}|ConvertTo-Json -Depth 4 -Compress`;
  const result = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { encoding: 'utf8', shell: false, windowsHide: true, timeout: 20000, maxBuffer: 65536 });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  assert.deepEqual(receipt.selected, [1, 2]);
  assert.deepEqual(receipt.complete, { complete: true, processCount: 2, observedMatchingProcessCount: 2, uninspectableNodeCount: 0, blocker: '' });
  assert.deepEqual(receipt.partial, { complete: false, processCount: null, observedMatchingProcessCount: 2, uninspectableNodeCount: 2, blocker: 'DESKTOP_COMMANDER_PROCESS_INVENTORY_UNPROVEN' });
  assert.deepEqual(receipt.denied, { complete: false, processCount: null, observedMatchingProcessCount: 0, uninspectableNodeCount: 0, blocker: 'DESKTOP_COMMANDER_PROCESS_INVENTORY_UNPROVEN' });
  assert.deepEqual(receipt.calls, Array.from({ length: 2 }, () => ({
    className: 'Win32_Process', filter: "Name='node.exe'", properties: 'Name,CommandLine', errorAction: 'Stop',
  })));
  assert.equal(receipt.actualParity, true);
});
