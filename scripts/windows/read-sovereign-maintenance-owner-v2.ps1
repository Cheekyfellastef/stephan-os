# Read-only fixed 18791 owner identity. Direct invocation has no parameters.
# Dot-sourcing exposes the same canonical-Node identity reader to the fixed
# Core observer; it performs no listener, process or filesystem observation.
function Initialize-StephanosCanonicalNodeIdentityV1 {
    if ('Stephanos.ReadOnlyCanonicalNodeIdentityV1' -as [type]) { return }
    Add-Type -TypeDefinition @'
namespace Stephanos {
    using System;
    using System.Runtime.InteropServices;
    using System.Text;
    public static class ReadOnlyCanonicalNodeIdentityV1 {
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
        [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
        static extern bool QueryFullProcessImageNameW(IntPtr process, uint flags, StringBuilder name, ref uint length);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool GetExitCodeProcess(IntPtr process, out uint status);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool CloseHandle(IntPtr handle);
        public static string Observe(uint pid, long expectedCreatedUtcTicks) {
            return ObserveExact(pid, expectedCreatedUtcTicks, @"C:\Program Files\nodejs\node.exe");
        }
        // Fixed, no caller-selected path. Used when the normal operator cannot
        // read the SYSTEM-owned Tailscale service image through CIM.
        public static string ObserveTailscale(uint pid, long expectedCreatedUtcTicks) {
            return ObserveExact(pid, expectedCreatedUtcTicks, @"C:\Program Files\Tailscale\tailscaled.exe");
        }
        private static string CheckLive(IntPtr process, bool tailnet) {
            if (tailnet) {
                // STILL_ACTIVE alone is ambiguous. The caller also rechecks a live
                // thread count on the exact CIM birth after the native query.
                uint status;
                if (!GetExitCodeProcess(process, out status)) return "OWNER_NATIVE_QUERY_UNAVAILABLE";
                return status == 259 ? "" : "OWNER_NATIVE_PROCESS_EXITED";
            }
            uint state = WaitForSingleObject(process, 0);
            if (state == 0) return "OWNER_NATIVE_PROCESS_EXITED";
            return state == 258 ? "" : "OWNER_NATIVE_QUERY_UNAVAILABLE";
        }
        private static string ObserveExact(uint pid, long expectedCreatedUtcTicks, string expectedImage) {
            if (pid == 0 || pid > Int32.MaxValue || expectedCreatedUtcTicks <= 0 || expectedCreatedUtcTicks > DateTime.UtcNow.Ticks)
                return "OWNER_PROCESS_BIRTH_UNAVAILABLE";
            // Only the fixed Tailscale service uses query-only access. Node
            // still requires SYNCHRONIZE and both zero-time waits.
            bool tailnet = expectedImage == @"C:\Program Files\Tailscale\tailscaled.exe";
            IntPtr process = tailnet ? OpenProcess(0x1000, false, pid) : OpenProcess(0x101000, false, pid);
            if (process == IntPtr.Zero || process == new IntPtr(-1))
                return Marshal.GetLastWin32Error() == 5 ? "OWNER_NATIVE_ACCESS_DENIED" : "OWNER_NATIVE_OPEN_FAILED";
            try {
                string before = CheckLive(process, tailnet);
                if (before != "") return before;
                long created, exited, kernel, user;
                if (!GetProcessTimes(process, out created, out exited, out kernel, out user))
                    return "OWNER_NATIVE_BIRTH_UNPROVEN";
                // CIM_DATETIME carries six fractional digits (microseconds).
                // Compare that exact resolution; never allow a time window.
                if (DateTime.FromFileTimeUtc(created).Ticks / 10L != expectedCreatedUtcTicks / 10L)
                    return "OWNER_NATIVE_BIRTH_MISMATCH";
                var image = new StringBuilder(1024); uint length = 1024;
                if (!QueryFullProcessImageNameW(process, 0, image, ref length))
                    return "OWNER_NATIVE_IMAGE_UNPROVEN";
                if (!String.Equals(image.ToString(), expectedImage, StringComparison.OrdinalIgnoreCase))
                    return "OWNER_NATIVE_IMAGE_MISMATCH";
                return CheckLive(process, tailnet);
            } catch { return "OWNER_NATIVE_QUERY_UNAVAILABLE"; }
            finally { CloseHandle(process); }
        }
    }
}
'@ -ErrorAction Stop
}

function Get-StephanosCanonicalNodeIdentityV1 {
    param([Parameter(Mandatory = $true)][object]$ProcessRow)
    $code = 'OWNER_PROCESS_UNPROVEN'
    try {
        if ($null -eq $ProcessRow -or -not $ProcessRow.PSObject.Properties['Name'] -or
            [string]$ProcessRow.Name -ine 'node.exe' -or -not $ProcessRow.PSObject.Properties['ProcessId'] -or
            ($ProcessRow.ProcessId -isnot [int] -and $ProcessRow.ProcessId -isnot [uint32] -and $ProcessRow.ProcessId -isnot [long]) -or
            [long]$ProcessRow.ProcessId -lt 1 -or [long]$ProcessRow.ProcessId -gt [int]::MaxValue) {
            return [pscustomobject]@{ ok = $false; diagnosticCode = $code }
        }
        if (-not $ProcessRow.PSObject.Properties['CommandLine'] -or
            [string]::IsNullOrWhiteSpace([string]$ProcessRow.CommandLine)) {
            return [pscustomobject]@{ ok = $false; diagnosticCode = 'OWNER_COMMAND_LINE_UNAVAILABLE' }
        }
        if (-not $ProcessRow.PSObject.Properties['CreationDate'] -or $ProcessRow.CreationDate -isnot [datetime]) {
            return [pscustomobject]@{ ok = $false; diagnosticCode = 'OWNER_PROCESS_BIRTH_UNAVAILABLE' }
        }
        $created = $ProcessRow.CreationDate.ToUniversalTime()
        if ($created -le [datetime]::MinValue -or $created -gt [datetime]::UtcNow) {
            return [pscustomobject]@{ ok = $false; diagnosticCode = 'OWNER_PROCESS_BIRTH_UNAVAILABLE' }
        }
        $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
        if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
            return [pscustomobject]@{ ok = $false; diagnosticCode = 'OWNER_NATIVE_FALLBACK_REQUIRES_LIMITED_TOKEN' }
        }
        Initialize-StephanosCanonicalNodeIdentityV1
        $code = [Stephanos.ReadOnlyCanonicalNodeIdentityV1]::Observe([uint32]$ProcessRow.ProcessId, [long]$created.Ticks)
        return [pscustomobject]@{ ok = ($code -ceq ''); diagnosticCode = $code }
    } catch {
        return [pscustomobject]@{ ok = $false; diagnosticCode = 'OWNER_NATIVE_QUERY_UNAVAILABLE' }
    }
}

function Get-StephanosCanonicalNodeImageHashV1 {
    $hasher = [Security.Cryptography.SHA256]::Create()
    try {
        $stream = [IO.File]::OpenRead('C:\Program Files\nodejs\node.exe')
        try { return ([BitConverter]::ToString($hasher.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
        finally { $stream.Dispose() }
    } finally { $hasher.Dispose() }
}

function Get-SovereignMaintenanceNativeOwnerV2 {
    $ErrorActionPreference = 'Stop'
    $PSModuleAutoLoadingPreference = 'None'
    Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1' -ErrorAction Stop
    Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\CimCmdlets\CimCmdlets.psd1' -ErrorAction Stop
    try { $connections = @(Get-CimInstance -Namespace 'root/StandardCimv2' -ClassName MSFT_NetTCPConnection -Filter 'LocalPort = 18791 AND State = 2') }
    catch { throw 'OWNER_CIM_LISTENER_QUERY_FAILED' }
    # The maintenance identity is the unique loopback owner. Tailscale Serve may
    # hold this port on its own tailnet interfaces without owning 127.0.0.1.
    # Never treat an unverified foreign or wildcard listener as a Commander.
    $loopback = @($connections | Where-Object { $_.LocalAddress -in @('127.0.0.1','::1') })
    # Preserve the original refusal for a public wildcard-only listener.
    # Neither this classification nor a Tailscale-only socket proves ownership.
    if ($loopback.Count -eq 0 -and @($connections | Where-Object {
        $_.LocalAddress -in @('0.0.0.0','::')
    }).Count -gt 0) { throw 'OWNER_LISTENER_NOT_PRIVATE' }
    $owners = @($loopback | ForEach-Object { [long]$_.OwningProcess } | Select-Object -Unique)
    if ($owners.Count -ne 1 -or $owners[0] -lt 1 -or $loopback.Count -lt 1) { throw 'OWNER_LOOPBACK_IDENTITY_UNPROVEN' }
    foreach ($connection in $connections) {
        $address = [string]$connection.LocalAddress
        if ($address -in @('127.0.0.1','::1')) {
            if ([long]$connection.OwningProcess -ne $owners[0]) { throw 'OWNER_LOOPBACK_CHANGED' }
            continue
        }
        try { $ip = [System.Net.IPAddress]::Parse($address) }
        catch { throw 'OWNER_LISTENER_NOT_PRIVATE' }
        $octets = $ip.GetAddressBytes()
        $tailnetAddress = [bool](
            ($octets.Length -eq 4 -and $octets[0] -eq 100 -and $octets[1] -ge 64 -and $octets[1] -le 127) -or
            ($octets.Length -eq 16 -and $octets[0] -eq 253 -and $octets[1] -eq 122 -and
             $octets[2] -eq 17 -and $octets[3] -eq 92 -and $octets[4] -eq 161 -and $octets[5] -eq 224)
        )
        if (-not $tailnetAddress) { throw 'OWNER_LISTENER_NOT_PRIVATE' }
        $tailPid = [long]$connection.OwningProcess
        if ($tailPid -lt 1 -or $tailPid -eq $owners[0]) { throw 'OWNER_TAILNET_PID_CONFLICT' }
        try { $tail = @(Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId=' + [string]$tailPid)) }
        catch { throw 'OWNER_CIM_PROCESS_QUERY_FAILED' }
        if ($tail.Count -ne 1 -or [long]$tail[0].ProcessId -ne $tailPid -or
            [string]$tail[0].Name -cne 'tailscaled.exe' -or
            $tail[0].CreationDate -isnot [datetime] -or
            $tail[0].CreationDate.ToUniversalTime() -gt [datetime]::UtcNow) {
            throw 'OWNER_TAILNET_PROCESS_UNPROVEN'
        }
        $tailImage = [string]$tail[0].ExecutablePath
        if ($tailImage) {
            if ($tailImage -ine 'C:\Program Files\Tailscale\tailscaled.exe') {
                throw 'OWNER_TAILNET_IMAGE_MISMATCH'
            }
        } else {
            # SYSTEM service image paths are commonly opaque to a limited-user
            # CIM query. The existing read-only native query pins PID/birth/image
            # using PROCESS_QUERY_LIMITED_INFORMATION, with no token elevation.
            $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
            if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
                throw 'OWNER_TAILNET_LIMITED_TOKEN_REQUIRED'
            }
            $tailBirth = $tail[0].CreationDate.ToUniversalTime().Ticks
            if ($tail[0].ThreadCount -isnot [uint32] -or $tail[0].ThreadCount -eq 0) {
                throw 'OWNER_TAILNET_PROCESS_UNPROVEN'
            }
            Initialize-StephanosCanonicalNodeIdentityV1
            $tailCode = [Stephanos.ReadOnlyCanonicalNodeIdentityV1]::ObserveTailscale(
                [uint32]$tailPid, [long]$tail[0].CreationDate.ToUniversalTime().Ticks)
            if ($tailCode -cne '') {
                # Keep every failure terminal. Never forward a raw native response.
                switch -CaseSensitive ($tailCode) {
                    'OWNER_PROCESS_BIRTH_UNAVAILABLE' { throw 'OWNER_TAILNET_PROCESS_BIRTH_UNAVAILABLE' }
                    'OWNER_NATIVE_ACCESS_DENIED' {
                        # Diagnostic only. Never use service configuration as a substitute
                        # for a native process handle, or disclose a path, SID or PID.
                        try {
                            $services = @(Get-CimInstance -ClassName Win32_Service -Filter "Name='Tailscale'" -ErrorAction Stop)
                            $serviceBound = $services.Count -eq 1 -and $services[0].Name -ceq 'Tailscale' -and
                                $services[0].State -ceq 'Running' -and [long]$services[0].ProcessId -eq $tailPid
                            $accountBound = $serviceBound -and $services[0].StartName -in @('LocalSystem','NT AUTHORITY\SYSTEM')
                            $imageBound = $accountBound -and $services[0].PathName -is [string] -and
                                $services[0].PathName -match '\A(?:"C:\\Program Files\\Tailscale\\tailscaled\.exe"(?:[ \t]+[^\r\n]*)?|C:\\Program Files\\Tailscale\\tailscaled\.exe)\z'
                        } catch { throw 'OWNER_TAILNET_DENIED_SERVICE_QUERY_FAILED' }
                        if (-not $serviceBound) { throw 'OWNER_TAILNET_DENIED_SERVICE_UNBOUND' }
                        if (-not $accountBound) { throw 'OWNER_TAILNET_DENIED_ACCOUNT_UNPROVEN' }
                        if (-not $imageBound) { throw 'OWNER_TAILNET_DENIED_CONFIG_IMAGE_UNPROVEN' }
                        $sidBound = $false
                        try {
                            $ownerSid = Invoke-CimMethod -InputObject $tail[0] -MethodName GetOwnerSid -ErrorAction Stop
                            $sidBound = $null -ne $ownerSid.ReturnValue -and $ownerSid.ReturnValue -eq 0 -and $ownerSid.Sid -ceq 'S-1-5-18'
                        } catch { $sidBound = $false }
                        try {
                            $last = @(Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId=' + [string]$tailPid) -ErrorAction Stop)
                            $stable = $last.Count -eq 1 -and [long]$last[0].ProcessId -eq $tailPid -and
                                $last[0].Name -ceq 'tailscaled.exe' -and $last[0].CreationDate -is [datetime] -and
                                $last[0].CreationDate.ToUniversalTime().Ticks -eq $tailBirth -and
                                $last[0].ThreadCount -is [uint32] -and $last[0].ThreadCount -gt 0 -and
                                (-not $last[0].ExecutablePath -or $last[0].ExecutablePath -ieq 'C:\Program Files\Tailscale\tailscaled.exe')
                        } catch { throw 'OWNER_TAILNET_DENIED_RECHECK_FAILED' }
                        if (-not $stable) { throw 'OWNER_TAILNET_DENIED_RECHECK_FAILED' }
                        if ($sidBound) { throw 'OWNER_TAILNET_DENIED_CONFIG_AND_SYSTEM_SID_MATCH' }
                        throw 'OWNER_TAILNET_DENIED_CONFIG_MATCH_SID_UNPROVEN'
                    }
                    'OWNER_NATIVE_OPEN_FAILED' { throw 'OWNER_TAILNET_NATIVE_OPEN_FAILED' }
                    'OWNER_NATIVE_PROCESS_EXITED' { throw 'OWNER_TAILNET_NATIVE_PROCESS_EXITED' }
                    'OWNER_NATIVE_QUERY_UNAVAILABLE' { throw 'OWNER_TAILNET_NATIVE_QUERY_UNAVAILABLE' }
                    'OWNER_NATIVE_BIRTH_UNPROVEN' { throw 'OWNER_TAILNET_NATIVE_BIRTH_UNPROVEN' }
                    'OWNER_NATIVE_BIRTH_MISMATCH' { throw 'OWNER_TAILNET_NATIVE_BIRTH_MISMATCH' }
                    'OWNER_NATIVE_IMAGE_UNPROVEN' { throw 'OWNER_TAILNET_NATIVE_IMAGE_UNPROVEN' }
                    'OWNER_NATIVE_IMAGE_MISMATCH' { throw 'OWNER_TAILNET_NATIVE_IMAGE_MISMATCH' }
                }
                throw 'OWNER_TAILNET_NATIVE_UNPROVEN'
            }
            # A terminated process can return exit code 259. Require a fresh,
            # unambiguous live process with the same identity after both checks.
            try { $after = @(Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId=' + [string]$tailPid) -ErrorAction Stop) }
            catch { throw 'OWNER_CIM_PROCESS_QUERY_FAILED' }
            if ($after.Count -ne 1 -or [long]$after[0].ProcessId -ne $tailPid -or
                [string]$after[0].Name -cne 'tailscaled.exe' -or
                $after[0].CreationDate -isnot [datetime] -or
                $after[0].CreationDate.ToUniversalTime().Ticks -ne $tailBirth -or
                $after[0].ThreadCount -isnot [uint32] -or $after[0].ThreadCount -eq 0) {
                throw 'OWNER_TAILNET_PROCESS_UNPROVEN'
            }
            if ($after[0].ExecutablePath -and $after[0].ExecutablePath -ine 'C:\Program Files\Tailscale\tailscaled.exe') {
                throw 'OWNER_TAILNET_IMAGE_MISMATCH'
            }
        }
    }
    try { $rows = @(Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId=' + [string]$owners[0])) }
    catch { throw 'OWNER_CIM_PROCESS_QUERY_FAILED' }
    if ($rows.Count -ne 1 -or $null -eq $rows[0] -or [long]$rows[0].ProcessId -ne $owners[0]) { throw 'OWNER_PROCESS_UNPROVEN' }
    $process = $rows[0]
    $node = 'C:\Program Files\nodejs\node.exe'
    $script = 'C:\Users\Stephan Callear\Documents\GitHub\stephan-os\scripts\sovereign-commander-http.mjs'
    $expected = '"' + $node + '" "' + $script + '"'
    if ([string]::IsNullOrWhiteSpace([string]$process.CommandLine)) { throw 'OWNER_COMMAND_LINE_UNAVAILABLE' }
    if (([string]$process.CommandLine).Trim() -cne $expected) { throw 'OWNER_COMMAND_LINE_MISMATCH' }
    if ($process.CreationDate -isnot [datetime] -or $process.CreationDate.ToUniversalTime() -gt [datetime]::UtcNow) { throw 'OWNER_PROCESS_BIRTH_UNAVAILABLE' }
    if ([string]::IsNullOrWhiteSpace([string]$process.ExecutablePath)) {
        $native = Get-StephanosCanonicalNodeIdentityV1 -ProcessRow $process
        if ($native.ok -ne $true -or $native.diagnosticCode -cne '') { throw ([string]$native.diagnosticCode) }
    } elseif ($process.ExecutablePath -ine $node) { throw 'OWNER_IMAGE_MISMATCH' }
    try {
        $hasher = [Security.Cryptography.SHA256]::Create()
        try {
            $commandHash = ([BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($expected)))).Replace('-','').ToLowerInvariant()
        } finally { $hasher.Dispose() }
        $imageHash = Get-StephanosCanonicalNodeImageHashV1
        if ($imageHash -cnotmatch '^[a-f0-9]{64}$') { throw 'OWNER_IMAGE_HASH_UNPROVEN' }
    } catch { throw 'OWNER_IMAGE_HASH_UNPROVEN' }
    [pscustomobject]@{
        schemaVersion='stephanos.maintenance-owner-native-observation.v2'
        pid=[long]$process.ProcessId
        createdAtUtc=$process.CreationDate.ToUniversalTime().ToString('o')
        commandSha256=$commandHash
        imageSha256=$imageHash
        observedAtUtc=[DateTime]::UtcNow.ToString('o')
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    try { Get-SovereignMaintenanceNativeOwnerV2 | ConvertTo-Json -Compress }
    catch {
        # Only the closed diagnostic token is carried to the JS observer.
        # It independently validates this negative envelope and retains the hold.
        $code = [string]$_.Exception.Message
        if ($code -cnotmatch '^OWNER_[A-Z_]{1,80}$') { $code = 'OWNER_OBSERVER_FAILED' }
        [pscustomobject]@{
            schemaVersion='stephanos.maintenance-owner-native-diagnostic.v1'
            ok=$false
            diagnosticCode=$code
            observationOnly=$true
        } | ConvertTo-Json -Compress
        exit 2
    }
}
