import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const splashUrl = new URL('./windows/launch-starfield-vr-with-splash.ps1', import.meta.url);

test('Starfield VR splash exposes bounded provider cockpit without auto-launch', async () => {
  const source = await readFile(splashUrl, 'utf8');
  assert.equal((source.match(/\[CmdletBinding\(\)\]/g) ?? []).length, 1);
  assert.equal((source.match(/Set-StrictMode -Version Latest/g) ?? []).length, 1);
  assert.equal((source.match(/function Get-SafeBlockerText/g) ?? []).length, 1);
  assert.equal((source.match(/\[void\]\$form\.ShowDialog\(\)/g) ?? []).length, 1);

  assert.match(source, /CHOOSE YOUR VERIFIED VR ROUTE/);
  assert.match(source, /STEPHANOS \/ QUEST 3 \/ META AIR LINK/);
  assert.match(source, /VorpX Baseline/);
  assert.match(source, /Mutar \/ OpenXR/);
  assert.match(source, /Hybrid \/ Stephanos VR/);
  assert.match(source, /SIM AIR LINK: OFF \| TURN ON \(TEST\)/);
  assert.match(source, /SIM AIR LINK: ON \| TURN OFF \(TEST\)/);
  assert.doesNotMatch(source, /Â|·/);
  assert.match(source, /function Set-SimulatedAirLinkState/);
  assert.match(source, /function Disable-SimulatedAirLinkForRealLaunch/);
  assert.match(source, /\$simulationPanel\.Add_Click\(\$toggleSimulationState\)/);
  assert.match(source, /Readiness simulation only\. Choosing a real Starfield VR route will turn this off automatically\./);
  assert.match(source, /if \(-not \(Disable-SimulatedAirLinkForRealLaunch\)\)/);
  assert.match(source, /\$simulationLight\.BackColor/);
  assert.match(source, /Status = 'MONITOR TEST'/);
  assert.match(source, /function New-ProviderCard/);
  assert.match(source, /\$titleLabel\.Font = New-Object System\.Drawing\.Font\(\$fontFamily, 10\.5/);
  assert.match(source, /\$statusLabel\.Font = New-Object System\.Drawing\.Font\(\$fontFamily, 8\.5/);
  assert.match(source, /\$button\.Font = New-Object System\.Drawing\.Font\(\$fontFamily, 9/);
  assert.match(source, /ActionText = 'Launch VorpX'/);
  assert.match(source, /\$mutarAction = 'Needs profile'/);
  assert.match(source, /ActionText = 'Start monitor test'/);
  assert.match(source, /\$button\.Enabled = \$Enabled/);
  assert.match(source, /Stabilized MutaR is not ready yet/);
  assert.match(source, /HEADSET PLAYTEST NOT READY/);
  assert.match(source, /function Start-MonitorFromHybridCard/);
  assert.match(source, /\$form\.AllowTransparency = \$false/);
  assert.match(source, /\$form\.Opacity = 1\.0/);
  assert.match(source, /\$form\.BackColor = \[System\.Drawing\.Color\]::FromArgb\(2, 6, 12\)/);
  assert.match(source, /\$form\.ClientSize = New-Object System\.Drawing\.Size\(1040, 780\)/);
  assert.match(source, /\$detailsBox\.Size = New-Object System\.Drawing\.Size\(904, 170\)/);
  assert.match(source, /\$detailsButton\.Location = New-Object System\.Drawing\.Point\(68, 722\)/);
  assert.match(source, /\$closeButton\.Location = New-Object System\.Drawing\.Point\(860, 722\)/);
  assert.match(source, /\$detailsBox\.ScrollBars = \[System\.Windows\.Forms\.ScrollBars\]::Vertical/);
  assert.match(source, /\$statusLabel\.AutoEllipsis = \$true/);
  assert.match(source, /\$statusPanel\.BackColor = \[System\.Drawing\.Color\]::FromArgb\(6, 14, 24\)/);
  assert.match(source, /\$panel\.Size = New-Object System\.Drawing\.Size\(210, 138\)/);
  assert.match(source, /\$button\.Location = New-Object System\.Drawing\.Point\(16, 94\)/);
  assert.match(source, /\$closeButton\.Text = 'Close'/);
  assert.doesNotMatch(source, /\$closeButton\.Enabled = \$false/);

  assert.match(source, /\[string\]\$MutarProfilePath/);
  assert.match(source, /starfield-vr-launch-profile-mutar-openxr\.json/);
  assert.match(source, /Test-ProviderProfileConfigured -Path \$ProfilePath -Provider 'vorpx'/);
  assert.match(source, /Test-ProviderProfileConfigured -Path \$MutarProfilePath -Provider 'mutar-openxr'/);
  assert.match(source, /\$mutarStatus = 'STAGED \/ NOT CONFIGURED'/);
  const hybridCard = source.match(/\$hybridArgs = @\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(hybridCard);
  assert.match(hybridCard, /Title = 'Hybrid \/ Stephanos VR'/);
  assert.match(hybridCard, /Enabled = \$true/);

  assert.match(source, /Start-ProviderRoute -Provider 'vorpx' -SelectedProfilePath \$ProfilePath/);
  assert.match(source, /Start-ProviderRoute -Provider 'mutar-openxr' -SelectedProfilePath \$MutarProfilePath/);
  assert.match(source, /starfield-vr-provider-slot\.mjs/);
  assert.match(source, /C:\\Program Files\\nodejs\\node\.exe/);
  assert.match(source, /function Start-ProviderSlotProcess/);
  assert.match(source, /provider-slot-switch-blocked-starfield-running/);
  assert.match(source, /\$processState\.Slot = Start-ProviderSlotProcess -Provider \$Provider/);
  assert.match(source, /\$slotPollTimer\.Add_Tick[\s\S]*?Start-ReadinessCheck/);
  assert.match(source, /--manifest[\s\S]*?--provider[\s\S]*?--apply/);
  assert.match(source, /STARFIELD_VR_PROVIDER_SLOT_READY/);
  assert.match(source, /Start-StarfieldVrLauncherProcess -SelectedProfilePath \$processState\.ProfilePath -ReadinessOnly/);
  assert.match(source, /Start-StarfieldVrLauncherProcess -SelectedProfilePath \$processState\.ProfilePath/);

  assert.match(source, /starfield-vr-provider-preference\.json/);
  assert.match(source, /stephanos\.starfield-vr-provider-preference\.v1/);
  assert.match(source, /\[System\.IO\.File\]::WriteAllText/);
  assert.match(source, /return \$true/);
  assert.match(source, /catch \{\s*return \$false/s);
  const preference = source.slice(source.indexOf('$preferenceSaved = if'),source.indexOf("$statusLabel.Text = 'Checking '"));
  assert.match(preference, /if [(][$]processState.Provider -eq 'starfield2vr'[)]/);
  assert.match(preference, /[$]true\s*\}\s*else\s*\{\s*Write-ProviderPreference/);
  assert.match(source, /provider preference could not be saved; launch is continuing/);

  assert.doesNotMatch(source, /\$form\.Add_Shown\(\{\s*Start-ReadinessCheck/);
  assert.match(source, /Nothing launches until you choose a route\./);
  assert.doesNotMatch(source, /EXPERIMENTAL • READY|VorpX Baseline[^\n]*VERIFIED/);
  assert.doesNotMatch(source, /Copy-Item|Invoke-WebRequest|Expand-Archive|Start-BitsTransfer/i);
  assert.doesNotMatch(source, /Start-Process\s+-FilePath\s+.*Starfield|sfse_loader\.exe|dxgi\.dll/i);
});

test('four distinct cards fit the existing viewport and the new provider retains its identity', async () => {
  const source = await readFile(splashUrl, 'utf8');
  const width = Number(source.match(/\$panel\.Size = New-Object System\.Drawing\.Size\((\d+), 138\)/)?.[1]);
  const viewport = Number(source.match(/\$form\.ClientSize = New-Object System\.Drawing\.Size\((\d+),/)?.[1]);
  const cards = ['vorpx', 'mutar', 'hybrid', 'starfield2Vr'].map(name => {
    const body = source.match(new RegExp(`\\$${name}Args = @\\{([\\s\\S]*?)\\n\\}`))?.[1];
    assert.ok(body, `missing ${name} card`);
    return {name, x: Number(body.match(/X = (\d+)/)?.[1])};
  });
  assert.equal((source.match(/= New-ProviderCard @/g) ?? []).length, 4);
  for (let i = 0; i < cards.length; i++) {
    assert.ok(cards[i].x >= 0 && cards[i].x + width <= viewport, `${cards[i].name} outside viewport`);
    if (i) assert.ok(cards[i - 1].x + width < cards[i].x, 'provider cards overlap');
  }
  assert.match(source, /starfield-vr-launch-profile-starfield2vr\.json/);
  assert.match(source, /Test-ProviderProfileConfigured -Path \$Starfield2VrProfilePath -Provider 'starfield2vr'/);
  assert.match(source, /function Start-Starfield2VrAttendedFourthCard/);
  const handler = source.match(/\$starfield2VrButton\.Add_Click\(\{([\s\S]*?)\n\}\)/)?.[1];
  assert.ok(handler);
  assert.match(handler, /Start-Starfield2VrAttendedFourthCard -Sender [$]sender -EventArgs [$]eventArgs/);
  assert.doesNotMatch(handler, /mutar-openxr|AER_OBSERVE|Start-AerObserve|Start-ProviderRoute|Start-Process/);
  assert.match(source, /ATTENDED TEST - HOST APPROVAL REQUIRED/);
  assert.match(source, /ActionText = 'Try Starfield2VR once'/);
  const nativeHost = source.match(/function Resolve-Starfield2VrAttendedNativeHost [{]([\s\S]*?)\n[}]/)?.[1];
  assert.match(nativeHost, /return [$]null/);
  assert.match(source, /starfield2vr-native-qualification-unavailable/);
  const cardGate = source.match(/function Test-Starfield2VrFourthCardUiEnabled \{([\s\S]*?)\n\}/)?.[1];
  assert.ok(cardGate, 'missing the attended fourth-card eligibility gate');
  const gateLines = cardGate.split(/\r?\n/).filter(line => !line.trimStart().startsWith('#')).join(' ').trim();
  assert.match(gateLines, /^return \[bool\]\(\$script:EnableStarfield2VrAttendedFourthCard\s+-and\s+\$starfield2VrProfileConfigured\s+-and\s+\$starfield2VrPackageStaged\s+-and\s+\$monitorState\.ProviderSlotReleased\s+-and\s+\$monitorState\.DurableCustodyReleased\s+-and\s+-not\s+\$monitorState\.Process\s+-and\s+-not\s+\$processState\.ProviderBusy\)$/);
  const reenableAssignments = source.match(/^\s*\$starfield2VrButton\.Enabled\s*=\s*.+$/gm) ?? [];
  assert.ok(reenableAssignments.some(line => line.trim().endsWith('= Test-Starfield2VrFourthCardUiEnabled')));
  for (const line of reenableAssignments) {
    assert.match(line.trim(), /^\$starfield2VrButton\.Enabled\s*=\s*(?:Test-Starfield2VrFourthCardUiEnabled|\$false)$/);
  }
});

test('updates use one bounded canonical child and do not gate current launch routes', async () => {
  const source = await readFile(splashUrl, 'utf8');
  const start = source.slice(source.indexOf('function Start-UpdatesAction {'), source.indexOf('$updatesButton = New-Object'));
  assert.match(start, /ValidateSet\('status', 'check', 'automatic', 'rollback', 'pin', 'unpin', 'experimental-on', 'experimental-off'\)/);
  assert.match(start, /ValidateSet\('', 'mutar-openxr', 'starfield2vr'\)/);
  assert.match(start, /@\(\$updatesScript, '--action', \$Action\)/);
  assert.match(start, /New-MonitorProcessStartInfo -Executable \$nodeExecutable -Arguments \$arguments/);
  assert.match(start, /New-Object Stephanos\.Starfield\.MonitorPipe\(\$process\)/);
  assert.doesNotMatch(start, /ProviderBusy\s*=|(?:vorpx|mutar|starfield2Vr)Button\.Enabled\s*=|WaitForExit|Start-Sleep|Invoke-WebRequest|Copy-Item|Invoke-Expression/);
  assert.match(source, /\$form\.Add_Shown\(\{\s*Start-UpdatesAction -Action 'automatic'/);
  const providerRoute = source.slice(source.indexOf('function Start-ProviderRoute {'), source.indexOf('$vorpxButton.Add_Click'));
  assert.doesNotMatch(providerRoute, /updatesState|updatesPollTimer|Start-UpdatesAction/);
  assert.match(source, /\$updatesState\.Lines\.Count -ne 1/);
  assert.match(source, /updates-exit-result-mismatch/);
  assert.match(source, /\$updatesRollback\.Enabled = [\s\S]*?\$provider\.canRollback[\s\S]*?\$monitorState\.DurableCustodyReleased/);
  for (const text of ['Updates', 'Check now', 'Use previous version', 'Keep this version', 'Release notes']) {
    assert.ok(source.includes(`'${text}'`), `missing ${text}`);
  }
  assert.match(source, /\$updatesExperimental\.Checked = \$provider -and \$provider\.experimentalOptIn/);
  assert.match(source, /if \(\$updatesState\.ApplyingProjection\) \{ return \}/);
});
