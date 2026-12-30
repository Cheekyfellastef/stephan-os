[CmdletBinding()]
param([Parameter(Mandatory)][string] $Launcher)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$tokens = $null
$parseErrors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($Launcher, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count -ne 0) { throw ($parseErrors | Out-String) }
foreach ($name in 'Test-BasicSteamOrdinaryPath','Test-Starfield2VrBasicSteamReady') {
  $fn = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true)
  if (-not $fn) { throw "Missing function $name" }
  $body = $fn.Extent.Text -replace '\b(Get-Item|Get-AuthenticodeSignature|Get-FileHash|Get-Content|Get-Process|Start-Process)\b', 'Mock-$1'
  . ([scriptblock]::Create($body))
}
$stock = '96E712F29F23FFA31EE1611C740D523AE75972C081E1183A2CF39BE53BD00FD5'
$xbox = '7C9C04067AAE12B81D2DD2704C5424E3A052927A8765331A801EEEEFB2687720'
$loader = '663F021E6ACE3A5624CE1D273D4A2714BF8E42BD595DEE4481190AD2AEA31F60'
$game = '7E9ADB1414A8E1B325E5E1F097B9B17B78DEB7EEBEDA37A333351A43A60F9D28'
$receipt = [ordered]@{
  schemaVersion = 'stephanos.starfield2vr-xbox-steam-launch-profile.v1'
  state = 'enabled'
  profile = 'kingmemarley-v1.3.0-physical-xbox'
  steamAppId = '1716740'
  workflowRun = '50547832952'
  buildArtifact = '17333952841'
  proxySha256 = $xbox
  loaderSha256 = $loader
  gameSha256 = $game
}
function Mock-Get-Item {
  param([string]$LiteralPath, [switch]$Force, $ErrorAction)
  $leaf = [IO.Path]::GetFileName($LiteralPath)
  $file = $leaf -match '\.(exe|dll|json)$'
  [pscustomobject]@{ PSIsContainer = -not $file; Attributes = if ($script:fixture.link -and $LiteralPath -match $script:fixture.link) { [IO.FileAttributes]::ReparsePoint } else { [IO.FileAttributes]::Normal }; Length = if ($leaf -eq 'steam-xbox-launch-profile.json') { $script:fixture.length } else { 100 } }
}
function Mock-Get-AuthenticodeSignature {
  param([string]$LiteralPath)
  $cert = New-Object PSObject
  $cert | Add-Member -MemberType ScriptMethod -Name GetNameInfo -Value { 'Valve Corp.' }
  [pscustomobject]@{ Status = $script:fixture.signature; SignerCertificate = $cert }
}
function Mock-Get-FileHash {
  param([string]$LiteralPath, $Algorithm, $ErrorAction)
  $value = switch ([IO.Path]::GetFileName($LiteralPath)) {
    'dxgi.dll' { $script:fixture.proxyHash }
    'openxr_loader.dll' { $script:fixture.loaderHash }
    'Starfield.exe' { $script:fixture.gameHash }
    default { throw "Unexpected hash request $LiteralPath" }
  }
  [pscustomobject]@{ Hash = $value }
}
function Mock-Get-Content {
  param([string]$LiteralPath, [switch]$Raw, $ErrorAction)
  $script:observed += [IO.Path]::GetFileName($LiteralPath)
  switch ([IO.Path]::GetFileName($LiteralPath)) {
    'steam-temporary-switch-verified.json' { if (-not $script:fixture.stockJson) { throw 'missing stock receipt' }; $script:fixture.stockJson }
    'steam-xbox-launch-profile.json' { if (-not $script:fixture.xboxJson) { throw 'missing Xbox receipt' }; $script:fixture.xboxJson }
    'appmanifest_1716740.acf' { $script:fixture.steamState }
    default { throw "Unexpected content request $LiteralPath" }
  }
}
function Mock-Get-Process {
  param($Name, $ErrorAction)
  if ($script:fixture.gameRunning) { [pscustomobject]@{ Name = 'Starfield' } }
}
function Mock-Start-Process { throw 'No fixture may send a real launch.' }
$steam = 'C:\Program Files (x86)\Steam\steam.exe'
$cases = [System.Collections.Generic.List[bool]]::new()
function Invoke-Case {
  param($Name,[bool]$Want,[hashtable]$Overrides=@{}, [string]$NoReceipt='')
  $proxyHash = $xbox
  $loaderHash = $loader
  $gameHash = $game
  $stockJson = '{"state":"active-verified","release":"official-v1.3.0"}'
  $xboxJson = $receipt | ConvertTo-Json -Compress
  $link = ''
  $length = $xboxJson.Length
  $signature = 'Valid'
  $steamState = '"StateFlags" "4" "BytesToDownload" "0" "BytesToStage" "0"'
  $gameRunning = $false
  $script:fixture = @{
    proxyHash=$proxyHash; loaderHash=$loaderHash; gameHash=$gameHash; stockJson=$stockJson; xboxJson=$xboxJson
    link=$link; length=$length; signature=$signature; steamState=$steamState; gameRunning=$gameRunning
  }
  foreach ($k in $Overrides.Keys) { $script:fixture[$k] = $Overrides[$k] }
  $script:observed = @()
  $result = Test-Starfield2VrBasicSteamReady -SteamExecutable $steam
  if ($result -ne $Want) { throw "$Name expected $Want got $result" }
  if ($NoReceipt -and $script:observed -contains $NoReceipt) { throw "$Name read unrelated receipt: $script:observed proxy=$proxyHash" }
  $cases.Add($true)
  Write-Output "PASS $Name"
}
Invoke-Case 'stock retains original receipt' $true @{proxyHash=$stock} 'steam-xbox-launch-profile.json'
Invoke-Case 'stock cannot use Xbox receipt' $false @{proxyHash=$stock;stockJson=''} 'steam-xbox-launch-profile.json'
Invoke-Case 'exact Xbox profile works without stock receipt' $true @{stockJson=''} 'steam-temporary-switch-verified.json'
Invoke-Case 'Xbox requires its own opt in, not stock' $false @{xboxJson=''} 'steam-temporary-switch-verified.json'
Invoke-Case 'wrong binary rejects either receipt' $false @{proxyHash=('9'*64)}
Invoke-Case 'wrong loader rejected' $false @{loaderHash=('8'*64)}
Invoke-Case 'wrong game rejected' $false @{gameHash=('7'*64)}
Invoke-Case 'Xbox receipt symlink rejected' $false @{link='steam-xbox-launch-profile\.json'} 'steam-xbox-launch-profile.json'
Invoke-Case 'Xbox receipt ancestor symlink rejected' $false @{link='starfield2vr-xbox-steam$'} 'steam-xbox-launch-profile.json'
Invoke-Case 'Xbox receipt over limit rejected' $false @{length=4097} 'steam-xbox-launch-profile.json'
Invoke-Case 'game binary symlink rejected' $false @{link='Starfield\.exe'}
Invoke-Case 'original Steam signer guard retained' $false @{signature='NotSigned'}
Invoke-Case 'original Steam busy/update guard retained' $false @{steamState='"StateFlags" "4" "BytesToDownload" "20" "BytesToStage" "0"'}
Invoke-Case 'original game-process exclusion retained' $false @{gameRunning=$true}
foreach($mut in @{state='inactive';steamAppId='42';buildArtifact='6';proxySha256=$stock}.GetEnumerator()) {
  $m = [ordered]@{}
  foreach($k in $receipt.Keys){$m[$k]=$receipt[$k]}
  $m[$mut.Key]=$mut.Value
  Invoke-Case "mismatched $($mut.Key) rejects" $false @{xboxJson=($m | ConvertTo-Json -Compress)}
}
$m = [ordered]@{}
foreach($k in $receipt.Keys){$m[$k]=$receipt[$k]}
$m.state=@('enabled')
Invoke-Case 'array in otherwise valid receipt rejects' $false @{xboxJson=($m | ConvertTo-Json -Compress)}
$cases.Count
