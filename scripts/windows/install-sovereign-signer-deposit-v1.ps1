# Local custodian only. Consume a sealed record from an independently checked
# handoff. No private key, role password or automatic registry enrollment.
param(
 [Parameter(Mandatory=$true)][ValidateSet('reviewer','auditor','witness')][string]$Role,
 [Parameter(Mandatory=$true)][string]$ExpectedAccountSid,
 [Parameter(Mandatory=$true)][string]$ExpectedDepositSha256,
 [Parameter(Mandatory=$true)][string]$ExpectedSpkiSha256
)
$ErrorActionPreference='Stop'
$PSModuleAutoLoadingPreference='None'
if ($Host.Name -cne 'ConsoleHost' -or [Console]::IsInputRedirected -or
    $ExpectedDepositSha256 -cnotmatch '\A[a-f0-9]{64}\z' -or $ExpectedSpkiSha256 -cnotmatch '\A[a-f0-9]{64}\z' -or
    $ExpectedAccountSid -cnotmatch '\AS-1-5-21-(?:[0-9]{1,10}-){3}[0-9]{1,10}\z') {throw 'ATTENDED_SCOPE_REQUIRED'}
$Role=$Role.ToLowerInvariant()
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try {
 if(-not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or
    $identity.User.Value -ceq $ExpectedAccountSid){throw 'SEPARATE_ADMINISTRATOR_REQUIRED'}
} finally {$identity.Dispose()}
Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.LocalAccounts\Microsoft.PowerShell.LocalAccounts.psd1' -ErrorAction Stop
Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1' -ErrorAction Stop
$user=Microsoft.PowerShell.LocalAccounts\Get-LocalUser -Name ('Stephanos'+$Role) -ErrorAction Stop
if($user.SID.Value -cne $ExpectedAccountSid -or -not $user.Enabled){throw 'ROLE_NOT_READY'}
$admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$users=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-545')
function Digest([byte[]]$bytes,[string]$algorithm='SHA256'){
 $hasher=[Security.Cryptography.HashAlgorithm]::Create($algorithm)
 try{return ([BitConverter]::ToString($hasher.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$hasher.Dispose()}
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
function New-ProtectedDirectory([string]$path){
 if([IO.Directory]::Exists($path)){Protected $path;return}
 if([IO.File]::Exists($path)){throw 'REVIEWER_INSTALL_PATH_COLLISION'}
 $acl=[Security.AccessControl.DirectorySecurity]::new();$acl.SetAccessRuleProtection($true,$false);$acl.SetOwner($admins)
 $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
 foreach($sid in @($admins,$system)){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl',$inherit,'None','Allow'))}
 $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($users,'ReadAndExecute',$inherit,'None','Allow'))
 [void][IO.Directory]::CreateDirectory($path,$acl);Protected $path
}

$members=@(Microsoft.PowerShell.LocalAccounts\Get-LocalGroupMember -SID $admins -ErrorAction Stop)
if($members.Count -lt 1){throw 'ADMIN_MEMBERSHIP_UNPROVEN'}
foreach($member in $members){if(-not $member.SID.Value -or $member.SID.Value -ceq $ExpectedAccountSid){throw 'ROLE_PRIVILEGED_OR_UNKNOWN'}}
# The protected handoff directory and opaque deposit are provided separately.
# No caller-supplied path. Do not read from the user checkout or a temp file.
$parent='C:\Program Files\Stephanos'
$inbox=$parent+'\ReviewerFirstInstallV1'
$deposit=$inbox+'\'+$Role+'.sealed'
$store=$parent+'\SovereignSignerV1'
$slot=$store+'\'+$Role+'.json'
Protected-Ancestor 'C:\'
Protected-Ancestor 'C:\Program Files'
Protected $parent
Protected $inbox
Protected $deposit
$stream=[IO.File]::Open($deposit,'Open','Read','Read')
try {
 if($stream.Length -lt 1 -or $stream.Length -gt 8192){throw 'DEPOSIT_SIZE_INVALID'}
 $bytes=[IO.BinaryReader]::new($stream).ReadBytes([int]$stream.Length)
 if($bytes.Length -ne $stream.Length -or (Digest $bytes) -cne $ExpectedDepositSha256){throw 'DEPOSIT_CHANGED'}
} finally {$stream.Dispose()}
$raw=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)
if($raw -cnotmatch '\A\{"schema":"stephanos\.windows-role-key\.v1","role":"(reviewer|auditor|witness)","spki":"[A-Za-z0-9+/=]+","wrapped":"[A-Za-z0-9+/=]+","sealed":"[A-Za-z0-9+/=]+"\}\z'){throw 'DEPOSIT_SHAPE_INVALID'}
$record=$raw|ConvertFrom-Json
$spki=[Convert]::FromBase64String($record.spki)
$wrapped=[Convert]::FromBase64String($record.wrapped)
$sealed=[Convert]::FromBase64String($record.sealed)
if($record.role -cne $Role -or $spki.Length -ne 44 -or (Digest $spki) -cne $ExpectedSpkiSha256 -or
   $wrapped.Length -ne 56 -or $sealed.Length -le 32 -or $sealed.Length -gt 4096){throw 'DEPOSIT_PIN_INVALID'}
New-ProtectedDirectory $store
$acl=[Security.AccessControl.FileSecurity]::new()
$acl.SetAccessRuleProtection($true,$false)
$acl.SetOwner($admins)
foreach($sid in @($admins,$system)){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','Allow'))}
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($user.SID,'Read','Allow'))
$file=[IO.FileStream]::new($slot,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]::Write,
 [IO.FileShare]::None,4096,[IO.FileOptions]::WriteThrough,$acl)
try {$file.Write($bytes,0,$bytes.Length);$file.Flush($true)}finally{$file.Dispose()}
Protected $slot
if((Digest ([IO.File]::ReadAllBytes($slot))) -cne $ExpectedDepositSha256){throw 'SLOT_READBACK_FAILED'}
[Console]::WriteLine('SEALED_SLOT_WRITTEN_ROLE_REOPEN_AND_INDEPENDENT_QUALIFICATION_REQUIRED')
