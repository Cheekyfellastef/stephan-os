# Attended first installation only. Use an independently reviewed copy of this
# entry point in a clean Windows PowerShell 5.1 console. Never run on sync.
# The existing Windows custodian verifies qualification and current protected
# main independently. A Commander reviewerPreflight object is NOT approval.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$ExpectedMain,
 [Parameter(Mandatory=$true)][string]$ExpectedTree,
 [string]$ReviewerSid, [switch]$LocalRelease, [string]$PackageDigest, [int]$PackageBytes, [string]$PreflightBase64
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

function Assert-LocalReviewerAccount {
 param([string]$ExpectedSid,[object[]]$Users,[object[]]$Administrators)
 if ($Users.Count -ne 1 -or $Users[0].SID.Value -cne $ExpectedSid -or
     $Users[0].Enabled -isnot [bool] -or -not $Users[0].Enabled -or
     $Administrators.Count -lt 1) { throw 'ENABLED_LOCAL_REVIEWER_REQUIRED' }
 foreach ($member in $Administrators) {
   if (-not $member.SID.Value -or $member.SID.Value -ceq $ExpectedSid) { throw 'REVIEWER_ADMIN_OR_UNKNOWN' }
 }
 # Direct membership is only an early refusal. Native inspection under the
 # designated token is still required for effective principal verification.
}

function Read-QualifiedRelease {
 param([string]$Record,[string]$Head,[string]$Tree,[string]$Digest,[long]$Size,[long]$Now)
 # The custodian places this bounded, machine-local record in the protected
 # release directory after independent approval. Never accept it over RPC.
 $fields=$Record.Split([char]124)
 if ($fields.Count -ne 8 -or $fields[0] -cne 'REVIEWER_FIRST_INSTALL_V1' -or
     $fields[1] -cne $Head -or $fields[2] -cne $Tree -or $fields[3] -cne $Digest -or
     $fields[4] -cne $Size.ToString() -or $fields[5] -cnotmatch '\A[0-9]{10}\z' -or
     [long]$fields[5] -le $Now -or [long]$fields[5] -gt ($Now+3600) -or
     $fields[6] -cnotmatch '\AS-1-5-21-(?:[0-9]{1,10}-){3}[0-9]{1,10}\z' -or
     $fields[7] -cnotmatch '\A[a-f0-9]{64}\z') { throw 'QUALIFIED_RELEASE_REQUIRED' }
 return $fields[6]
}
function Physical([string]$path){
 $full=[IO.Path]::GetFullPath($path)
 while($null -ne $full){
  if(([IO.File]::GetAttributes($full) -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'REVIEWER_INSTALL_REDIRECTION_REFUSED'}
  $parent=[IO.Path]::GetDirectoryName($full);if($parent -eq $full){break};$full=$parent
 }
}
function Protected([string]$path){
 Physical $path
 $acl=if([IO.Directory]::Exists($path)){[IO.Directory]::GetAccessControl($path)}else{[IO.File]::GetAccessControl($path)}
 if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -cnotin @($admins.Value,$system.Value)){throw 'REVIEWER_INSTALL_OWNER_UNPROVEN'}
 foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
  if($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band 0x500D0156) -ne 0 -and
   $rule.IdentityReference.Value -cnotin @($admins.Value,$system.Value)){throw 'REVIEWER_INSTALL_WRITE_AUTHORITY_UNPROVEN'}
 }
}
function Protected-Ancestor([string]$path){
 Physical $path
 $trusted=@($admins.Value,$system.Value,'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')
 $acl=[IO.Directory]::GetAccessControl($path)
 if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -cnotin $trusted){throw 'REVIEWER_INSTALL_ANCESTOR_OWNER_UNPROVEN'}
 foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
  if($rule.AccessControlType -eq 'Allow' -and ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) -eq 0 -and
   ($rule.FileSystemRights -band 0x500D0140) -ne 0 -and $rule.IdentityReference.Value -cnotin $trusted){
   throw 'REVIEWER_INSTALL_ANCESTOR_WRITE_AUTHORITY_UNPROVEN'
  }
 }
}

if ($Host.Name -cne 'ConsoleHost' -or -not [Environment]::UserInteractive -or
    [Console]::IsInputRedirected -or [Console]::IsOutputRedirected -or
    $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1 -or
    $ExpectedMain -cnotmatch '\A[a-f0-9]{40}\z' -or $ExpectedTree -cnotmatch '\A[a-f0-9]{40}\z' -or
    (-not $LocalRelease -and $ReviewerSid -cnotmatch '\AS-1-5-21-(?:[0-9]{1,10}-){3}[0-9]{1,10}\z')) { throw 'ATTENDED_FIRST_INSTALL_REQUIRED' }
$target = 'C:\Program Files\Stephanos\SovereignReviewerV1\host.exe'
if ([IO.File]::Exists($target)) { throw 'FIRST_INSTALL_ONLY' }
if ($LocalRelease) {
 $release='C:\Program Files\Stephanos\ReviewerFirstInstallV1'
 $package=$release+'\package.ps1'
 $recordPath=$release+'\qualified.txt'
 if ($ReviewerSid -or $PSCommandPath -cne ($release+'\confirm-sovereign-reviewer-first-install.ps1') -or
     $PackageDigest -cnotmatch '\A[a-f0-9]{64}\z' -or $PackageBytes -lt 1 -or $PackageBytes -gt 16777216) { throw 'FIXED_RELEASE_ONLY' }
 $admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
 $system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
 Protected-Ancestor 'C:\'
 Protected-Ancestor 'C:\Program Files'
 Protected 'C:\Program Files\Stephanos'
 foreach ($file in @($release,$recordPath,$package,$PSCommandPath)) { Protected $file }
 if ([IO.FileInfo]::new($recordPath).Length -gt 512) { throw 'RELEASE_TOO_LARGE' }
 $record=[IO.File]::ReadAllText($recordPath)
 $ReviewerSid=Read-QualifiedRelease $record $ExpectedMain $ExpectedTree $PackageDigest $PackageBytes ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
 $evidence=$release+'\qualification.bin'
 Protected $evidence
 $length=[IO.FileInfo]::new($evidence).Length
 if ($length -lt 1 -or $length -gt 1048576) { throw 'QUALIFICATION_EVIDENCE_SIZE' }
 $qualifier=[Security.Cryptography.SHA256]::Create()
 try { $evidenceDigest=[BitConverter]::ToString($qualifier.ComputeHash([IO.File]::ReadAllBytes($evidence))).Replace('-','').ToLowerInvariant() }
 finally { $qualifier.Dispose() }
 if ($evidenceDigest -cne $record.Split([char]124)[7]) { throw 'QUALIFICATION_EVIDENCE_CHANGED' }
 $approved=$PackageDigest
 if ($PreflightBase64.Length -gt 1400) { throw 'INSTALL_PREFLIGHT_OVERSIZE' }
 $receiptLine=[Text.UTF8Encoding]::new($false,$true).GetString([Convert]::FromBase64String($PreflightBase64))
} else {
[Console]::WriteLine('Paste compact reviewerPreflight JSON from the authenticated Commander result.')
$receiptLine = [Console]::ReadLine()
[Console]::WriteLine('Enter the whole-wrapper SHA256 from the independent qualification record. Stop if absent.')
$approved = [Console]::ReadLine()
# Existing builder output, no caller-selected path. Hold one bounded snapshot.
$package = [IO.Path]::Combine([IO.Path]::GetTempPath(),('stephanos-reviewer-install-' + $ExpectedMain + '.ps1'))
}
$stream = [IO.File]::Open($package,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
try {
 if ($stream.Length -lt 1 -or $stream.Length -gt 16777216) { throw 'INSTALL_SIZE_INVALID' }
 $reader = [IO.BinaryReader]::new($stream)
 $bytes = $reader.ReadBytes([int]$stream.Length)
 if ($bytes.Length -ne $stream.Length) { throw 'INSTALL_READ_INCOMPLETE' }
} finally { $stream.Dispose() }
$verified = Assert-ReviewerFirstInstall $ExpectedMain $ExpectedTree $receiptLine $approved $bytes
 # Validate the actual elevated installer and translated account before
 # consuming a release. The original installer repeats these checks.
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
 try {
   if (-not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'INSTALL_ADMIN_REQUIRED' }
   $sid=[Security.Principal.SecurityIdentifier]::new($ReviewerSid)
   $account=$sid.Translate([Security.Principal.NTAccount])
   if ($sid.Value -cne $ReviewerSid -or $identity.User.Value -ceq $ReviewerSid -or
       $account.Translate([Security.Principal.SecurityIdentifier]).Value -cne $ReviewerSid) { throw 'DISTINCT_ACCOUNT_REQUIRED' }
   Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.LocalAccounts\Microsoft.PowerShell.LocalAccounts.psd1' -ErrorAction Stop
   $usersFound=@(Microsoft.PowerShell.LocalAccounts\Get-LocalUser -SID $sid -ErrorAction Stop)
   $adminsFound=@(Microsoft.PowerShell.LocalAccounts\Get-LocalGroupMember -SID $admins -ErrorAction Stop)
   Assert-LocalReviewerAccount $ReviewerSid $usersFound $adminsFound
 } finally { $identity.Dispose() }
 $version=[IO.Path]::Combine([IO.Path]::GetDirectoryName($target),$ExpectedMain)
 if ([IO.Directory]::Exists($version) -or [IO.File]::Exists($version) -or
     [IO.Directory]::Exists($target) -or [IO.File]::Exists($target)) { throw 'EXISTING_INSTALL_INSPECT_ONLY' }
if (-not $LocalRelease) {
[Console]::WriteLine("Confirm qualified first install for $ReviewerSid at protected main $ExpectedMain by typing that exact commit.")
if (-not [string]::Equals([Console]::ReadLine(),$ExpectedMain,[StringComparison]::Ordinal)) { throw 'INSTALL_CANCELLED' }
} else {
 # First-use reservation is irreversible even on ambiguous installation.
 $null=Read-QualifiedRelease $record $ExpectedMain $ExpectedTree $PackageDigest $PackageBytes ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
 $claim=[IO.File]::Open(($release+'\first-install.claim'),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 $claim.Dispose()
}
# Never reopen the package. Original installer enforces admin, distinct existing
# principal, pinned source and first-install-only publication. Forward its
# custody-only receipt unchanged. No key, enrollment, service or review here.
Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1' -ErrorAction Stop
$script:SovereignReviewerInstallerSourceV1 = $verified | ConvertFrom-Json
$installer = $script:SovereignReviewerInstallerSourceV1.Records[25]
if ($installer.Path -cne 'scripts/windows/install-sovereign-reviewer-profile-v1.ps1') { throw 'INSTALL_BODY_MISSING' }
$body = [Text.UTF8Encoding]::new($false,$true).GetString([Convert]::FromBase64String($installer.ContentBase64))
& ([ScriptBlock]::Create($body)) -ExpectedMain $ExpectedMain -ReviewerSid $ReviewerSid -ExpectedInstalledHead ''
