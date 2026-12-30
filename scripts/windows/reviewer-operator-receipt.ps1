# Non-elevated operator request only. No service, private-key export or production approval.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$PlanFile,[switch]$Dispatch)
$ErrorActionPreference='Stop'
$file=Get-Item -LiteralPath $PlanFile -ErrorAction Stop
if($file.PSIsContainer -or $file.Length -lt 1 -or $file.Length -gt 16384){throw 'PLAN_SIZE'}
$bytes=[IO.File]::ReadAllBytes($file.FullName)
$plan=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)
$lines=$plan.Split([char]10)
if($lines.Count -lt 7 -or $lines[0] -cne 'Stephanos.FirstReleaseSigner.v1' -or
   $lines[1] -cne 'Cheekyfellastef/stephan-os' -or $lines[2] -cne [Environment]::MachineName -or
   $lines[3] -cnotin @('PROVISION','COUNTERSIGN') -or $lines[4] -cnotmatch '\A[a-f0-9]{40}\z' -or
   $lines[5] -cnotmatch '\A[0-9]{10}\z' -or $lines[-1] -cne ''){throw 'PLAN_SCOPE'}
$now=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
if([long]$lines[5] -le $now -or [long]$lines[5] -gt ($now+3600)){throw 'PLAN_EXPIRY'}
$hash=[Security.Cryptography.SHA256]::Create()
$key=$null
$rsa=$null
try {
  $digest=[BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()
  $provider=[Security.Cryptography.CngProvider]::MicrosoftSoftwareKeyStorageProvider
  $key=[Security.Cryptography.CngKey]::Open('Stephanos.OperationalChecks.v1',$provider)
  $rsa=[Security.Cryptography.RSACng]::new($key)
  if($rsa.KeySize -ne 3072 -or $key.IsMachineKey -or $key.ExportPolicy -ne 0 -or
      $key.KeyUsage -ne [Security.Cryptography.CngKeyUsages]::Signing){throw 'KEY_SCOPE'}
  $public=$rsa.ExportParameters($false)
  if([Convert]::ToBase64String($public.Exponent) -cne 'AQAB'){throw 'EXPONENT'}
  $message='Stephanos.OperatorReceiptOnly.v1|1179385578|'+$lines[4]+'|'+$lines[3]+'|'+$digest+'|'+$lines[5]
  $signature=$rsa.SignData([Text.Encoding]::ASCII.GetBytes($message),[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
  $payload=[ordered]@{route='OPERATOR_RECEIPT';mode=$lines[3];plan_sha256=$digest;expires=$lines[5];
    public_modulus=[Convert]::ToBase64String($public.Modulus);operator_signature=[Convert]::ToBase64String($signature)} | ConvertTo-Json -Compress
}finally{if($rsa){$rsa.Dispose()};if($key){$key.Dispose()};$hash.Dispose()}
if(!$Dispatch){$payload;return}
$payload | gh.exe workflow run reviewer-deployment-approval.yml --repo Cheekyfellastef/stephan-os --ref main --json
if($LASTEXITCODE -ne 0){throw 'DISPATCH_UNCONFIRMED'}
