# Attended first installation only. Use an independently reviewed copy of this
# entry point in a clean Windows PowerShell 5.1 console. Never run on sync.
# The existing Windows custodian verifies qualification and current protected
# main independently. A Commander reviewerPreflight object is NOT approval.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$ExpectedMain,
 [Parameter(Mandatory=$true)][string]$ExpectedTree,
 [Parameter(Mandatory=$true)][string]$ReviewerSid
)
$ErrorActionPreference = 'Stop'
$PSModuleAutoLoadingPreference = 'None'

function Assert-ReviewerFirstInstall {
 param([string]$Head,[string]$Tree,[string]$Receipt,[string]$ApprovedDigest,[byte[]]$Bytes)
 if ($Head -cnotmatch '\A[0-9a-f]{40}\z' -or $Tree -cnotmatch '\A[0-9a-f]{40}\z' -or
     $ApprovedDigest -cnotmatch '\A[0-9a-f]{64}\z' -or
     $Bytes.Length -lt 1 -or $Bytes.Length -gt 16777216) { throw 'INSTALL_SCOPE_INVALID' }
 $sha = [Security.Cryptography.SHA256]::Create()
 try { $digest = [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant() }
 finally { $sha.Dispose() }
 if ($digest -cne $ApprovedDigest) { throw 'INSTALL_DIGEST_MISMATCH' }
 # Match the canonical, compact Commander record exactly, including negative flags.
 $expected = '{"state":"SOURCE_RECONSTRUCTED","sourceHead":"' + $Head +
   '","sourceTree":"' + $Tree + '","artifactSha256":"' + $digest +
   '","bytes":' + $Bytes.Length +
   ',"installedByAction":false,"approvalGranted":false,"enrolledByAction":false}'
 if (-not [string]::Equals($Receipt,$expected,[StringComparison]::Ordinal)) { throw 'INSTALL_PREFLIGHT_MISMATCH' }
 $source = [Text.UTF8Encoding]::new($false,$true).GetString($Bytes)
 if (-not $source.StartsWith("# REVIEWABLE SOURCE ONLY. Run only through the existing attended installation gate.`n",[StringComparison]::Ordinal) -or
     -not $source.EndsWith(" -ExpectedMain '$Head' -ReviewerSid `$ReviewerSid -ExpectedInstalledHead `$ExpectedInstalledHead`n",[StringComparison]::Ordinal)) {
   throw 'INSTALL_WRAPPER_MISMATCH'
 }
 # Extract only the encoded data. Never execute the wrapper text or its
 # separately embedded body. Pin the ordered JSON records from protected
 # 0752fb640399e96a441673112f04b5f8d35dad72, including installer at index 25.
 $lines = $source.Split([char]10)
 if ($lines.Count -ne 8) { throw 'INSTALL_FORMAT_CHANGED' }
 $parts = $lines[4].Split([char]39)
 if ($parts.Count -ne 3) { throw 'INSTALL_PAYLOAD_MISSING' }
 $payload = [Text.UTF8Encoding]::new($false,$true).GetString([Convert]::FromBase64String($parts[1]))
 $prefix = '{"SchemaVersion":"stephanos.reviewer-install-source.v1","SourceHead":"' + $Head +
   '","SourceTree":"' + $Tree + '","Records":'
 if (-not $payload.StartsWith($prefix,[StringComparison]::Ordinal) -or
     -not $payload.EndsWith('}',[StringComparison]::Ordinal)) { throw 'INSTALL_IDENTITY_MISMATCH' }
 $records = $payload.Substring($prefix.Length,$payload.Length-$prefix.Length-1)
 $pin = [Security.Cryptography.SHA256]::Create()
 try { $actual = [BitConverter]::ToString($pin.ComputeHash([Text.Encoding]::UTF8.GetBytes($records))).Replace('-','').ToLowerInvariant() }
 finally { $pin.Dispose() }
 if ($actual -cne '175ae7736cb76d4c71a3b54b8b89f3ba423f74621535d87f9872ec19346b2ade') { throw 'INSTALL_SOURCE_CHANGED' }
 return $payload
}

if ($Host.Name -cne 'ConsoleHost' -or -not [Environment]::UserInteractive -or
    [Console]::IsInputRedirected -or [Console]::IsOutputRedirected -or
    $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1 -or
    $ExpectedMain -cnotmatch '\A[a-f0-9]{40}\z' -or $ExpectedTree -cnotmatch '\A[a-f0-9]{40}\z' -or
    $ReviewerSid -cnotmatch '\AS-1-5-21-(?:[0-9]{1,10}-){3}[0-9]{1,10}\z') { throw 'ATTENDED_FIRST_INSTALL_REQUIRED' }
$target = 'C:\Program Files\Stephanos\SovereignReviewerV1\host.exe'
if ([IO.File]::Exists($target)) { throw 'FIRST_INSTALL_ONLY' }
[Console]::WriteLine('Paste compact reviewerPreflight JSON from the authenticated Commander result.')
$receiptLine = [Console]::ReadLine()
[Console]::WriteLine('Enter the whole-wrapper SHA256 from the independent qualification record. Stop if absent.')
$approved = [Console]::ReadLine()
# Existing builder output, no caller-selected path. Hold one bounded snapshot.
$package = [IO.Path]::Combine([IO.Path]::GetTempPath(),('stephanos-reviewer-install-' + $ExpectedMain + '.ps1'))
$stream = [IO.File]::Open($package,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
try {
 if ($stream.Length -lt 1 -or $stream.Length -gt 16777216) { throw 'INSTALL_SIZE_INVALID' }
 $reader = [IO.BinaryReader]::new($stream)
 $bytes = $reader.ReadBytes([int]$stream.Length)
 if ($bytes.Length -ne $stream.Length) { throw 'INSTALL_READ_INCOMPLETE' }
} finally { $stream.Dispose() }
$verified = Assert-ReviewerFirstInstall $ExpectedMain $ExpectedTree $receiptLine $approved $bytes
[Console]::WriteLine("Confirm qualified first install for $ReviewerSid at protected main $ExpectedMain by typing that exact commit.")
if (-not [string]::Equals([Console]::ReadLine(),$ExpectedMain,[StringComparison]::Ordinal)) { throw 'INSTALL_CANCELLED' }
# Never reopen the package. Original installer enforces admin, distinct existing
# principal, pinned source and first-install-only publication. Forward its
# custody-only receipt unchanged. No key, enrollment, service or review here.
Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1' -ErrorAction Stop
$script:SovereignReviewerInstallerSourceV1 = $verified | ConvertFrom-Json
$installer = $script:SovereignReviewerInstallerSourceV1.Records[25]
if ($installer.Path -cne 'scripts/windows/install-sovereign-reviewer-profile-v1.ps1') { throw 'INSTALL_BODY_MISSING' }
$body = [Text.UTF8Encoding]::new($false,$true).GetString([Convert]::FromBase64String($installer.ContentBase64))
& ([ScriptBlock]::Create($body)) -ExpectedMain $ExpectedMain -ReviewerSid $ReviewerSid -ExpectedInstalledHead ''
