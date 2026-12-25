# Shared user-mode OpenXR package validation; no registry or launch effects.
$script:VrObserverManifestSha='053d29451fd4428cf983b0f02c35fa827bc7808848a592423b93ce1de1b07b5d'
# The same reviewed Git blob under an LF-preserving checkout; only legacy active receipts may retain these bytes.
$script:VrObserverLegacyManifestLfSha='a5dd7e6b7482ad8985c392a2e8393dadb7e21395fd3c7d63d2692f230b3d1e85'
$script:VrObserverManifestName='stephanos-openxr-telemetry-layer.json'
$script:VrObserverDllName='stephanos-openxr-telemetry-layer.dll'
function Get-VrObserverSha([string]$Path) {
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Assert-VrObserverOrdinaryPath([string]$Path,[bool]$Directory) {
    if (-not $Path -or $Path -notmatch '^[A-Za-z]:\\' -or $Path.IndexOf(':',2) -ge 0 -or
        [IO.Path]::GetFullPath($Path) -ine $Path) { throw 'OpenXR package path is not canonical and local.' }
    for ($cursor=$Path; $cursor; $cursor=[IO.Path]::GetDirectoryName($cursor)) {
        $item=Get-Item -LiteralPath $cursor -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            ($item.PSIsContainer -ne ($Directory -or $cursor -ine $Path))) {
            throw 'OpenXR package contains a redirected or unexpected path.'
        }
    }
}
function Get-PinnedVrObserverSha([IO.FileStream]$Stream) {
    $sha=[Security.Cryptography.SHA256]::Create()
    try {
        $Stream.Position=0
        [BitConverter]::ToString($sha.ComputeHash($Stream)).Replace('-','').ToLowerInvariant()
    } finally { $sha.Dispose(); $Stream.Position=0 }
}
function Close-VrObserverLayerPins($Pins) {
    if ($null -ne $Pins) {
        try { $Pins.DllStream.Dispose() } finally { $Pins.ManifestStream.Dispose() }
    }
}
function Write-VrObserverStagedManifest([string]$Source,[string]$Destination) {
    # Only the two byte-exact checkout representations of the reviewed blob
    # are admitted. Normalize LF once for the versioned package, never a
    # previously installed legacy manifest or a rollback pointer.
    Assert-VrObserverOrdinaryPath $Source $false
    $input=[IO.File]::Open($Source,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try {
        if ($input.Length -gt 65536) {throw 'OpenXR checkout manifest exceeds byte limit.'}
        $hash=Get-PinnedVrObserverSha $input
        if ($hash -cne $script:VrObserverManifestSha -and $hash -cne $script:VrObserverLegacyManifestLfSha) {
            throw 'OpenXR checkout manifest is not the exact reviewed source.'
        }
        $reader=[IO.StreamReader]::new($input,[Text.UTF8Encoding]::new($false,$true),$false,1024,$true)
        try { $content=$reader.ReadToEnd() } finally { $reader.Dispose() }
        $canonical=[Text.UTF8Encoding]::new($false).GetBytes(($content -replace '(?<!\r)\n',"`r`n"))
        $stream=[IO.File]::Open($Destination,[IO.FileMode]::CreateNew,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
        try {
            $stream.Write($canonical,0,$canonical.Length)
            if ((Get-PinnedVrObserverSha $stream) -cne $script:VrObserverManifestSha) {
                throw 'OpenXR staged manifest normalization does not match the reviewed bytes.'
            }
        } finally { $stream.Dispose() }
    } finally { $input.Dispose() }
}
function Open-VrObserverLayerPins([string]$Manifest,[string]$Dll,[string]$ExpectedSha,[bool]$LegacyLfAllowed=$false) {
    Assert-VrObserverOrdinaryPath $Manifest $false
    Assert-VrObserverOrdinaryPath $Dll $false
    $manifestStream=$null; $dllStream=$null
    try {
        # Hash and parse these same handles. Share only reads, not writes or
        # delete/rename, until the exact consuming scope releases the lease.
        $manifestStream=[IO.File]::Open($Manifest,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        $dllStream=[IO.File]::Open($Dll,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        Assert-VrObserverOrdinaryPath $Manifest $false
        Assert-VrObserverOrdinaryPath $Dll $false
        if ($manifestStream.Length -gt 65536 -or $dllStream.Length -gt 32MB -or $dllStream.Length -le 0) {
            throw 'OpenXR package exceeds file bounds.'
        }
        $manifestSha=Get-PinnedVrObserverSha $manifestStream
        if ($manifestSha -cne $script:VrObserverManifestSha -and -not ($LegacyLfAllowed -and $manifestSha -ceq $script:VrObserverLegacyManifestLfSha)) {
            throw 'OpenXR package manifest is not the exact reviewed manifest.'
        }
        $read=[IO.StreamReader]::new($manifestStream,[Text.UTF8Encoding]::new($false,$true),$true,1024,$true)
        try { $json=$read.ReadToEnd() | ConvertFrom-Json } finally { $read.Dispose() }
        $relative=[string]$json.api_layer.library_path
        if ($json.api_layer.name -cne 'XR_APILAYER_STEPHANOS_telemetry_v1' -or
            $relative -cne '..\bin\stephanos-openxr-telemetry-layer.dll' -or
            [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $Manifest) $relative)) -ine $Dll) {
            throw 'OpenXR package manifest does not resolve to the exact reviewed DLL.'
        }
        if ($ExpectedSha -cnotmatch '^[0-9a-f]{64}$' -or (Get-PinnedVrObserverSha $dllStream) -cne $ExpectedSha) {
            throw 'VR OpenXR telemetry layer hash no longer matches its install proof.'
        }
        $pins=[pscustomobject]@{ManifestStream=$manifestStream; DllStream=$dllStream}
        $manifestStream=$null; $dllStream=$null
        $pins
    } finally {
        try { if ($dllStream) {$dllStream.Dispose()} } finally {if ($manifestStream) {$manifestStream.Dispose()}}
    }
}
function Assert-VrObserverLayerFiles([string]$Manifest,[string]$Dll,[string]$ExpectedSha,[bool]$LegacyLfAllowed=$false) {
    $pins=Open-VrObserverLayerPins $Manifest $Dll $ExpectedSha $LegacyLfAllowed
    Close-VrObserverLayerPins $pins
}

function Assert-VrObserverProofJsonShape([byte[]]$Bytes) {
    # The JSON reader supplies the object/array grammar; reject duplicate
    # names (also case aliases, since PowerShell's consumption is insensitive).
    Add-Type -AssemblyName System.Runtime.Serialization
    $limits=[Xml.XmlDictionaryReaderQuotas]::new()
    $limits.MaxDepth=16; $limits.MaxStringContentLength=16384
    $limits.MaxArrayLength=65536; $limits.MaxBytesPerRead=4096; $limits.MaxNameTableCharCount=16384
    $utf8=[Text.UTF8Encoding]::new($false,$true)
    $reader=[Runtime.Serialization.Json.JsonReaderWriterFactory]::CreateJsonReader(
        $Bytes,0,$Bytes.Length,$utf8,$limits,$null)
    $scopes=[Collections.Generic.Stack[object]]::new()
    $rootSeen=$false
    try {
        while($reader.Read()){
            if($reader.NodeType -eq [Xml.XmlNodeType]::Element){
                $kind=$reader.GetAttribute('type')
                if($reader.Depth -eq 0){
                    if($rootSeen -or $kind -cne 'object'){throw 'OpenXR proof JSON must contain one root object.'}
                    $rootSeen=$true
                } elseif($scopes.Count -gt 0 -and $scopes.Peek().Kind -ceq 'object'){
                    $name=if($reader.LocalName -ceq 'item' -and $reader.NamespaceURI -ceq 'item'){$reader.GetAttribute('item')}else{$reader.LocalName}
                    if([string]::IsNullOrEmpty($name) -or -not $scopes.Peek().Names.Add($name)){
                        throw 'OpenXR package proof contains a duplicate or invalid JSON property.'
                    }
                }
                if(!$reader.IsEmptyElement){
                    $scopes.Push(@{Kind=$kind;Names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)})
                }
            } elseif($reader.NodeType -eq [Xml.XmlNodeType]::EndElement) {
                if($scopes.Count -eq 0){throw 'OpenXR proof JSON structure is unbalanced.'}
                $null=$scopes.Pop()
            }
        }
        if(!$rootSeen -or $scopes.Count -ne 0){throw 'OpenXR proof JSON is incomplete.'}
    } finally {$reader.Dispose()}
}

function Read-VrObserverProofSnapshot([string]$Path,[string]$ExpectedSha256='') {
    Assert-VrObserverOrdinaryPath $Path $false
    $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try {
        Assert-VrObserverOrdinaryPath $Path $false
        if ($stream.Length -lt 2 -or $stream.Length -gt 65536) {throw 'OpenXR package proof exceeds byte bounds.'}
        $bytes=[byte[]]::new([int]$stream.Length)
        for($offset=0;$offset -lt $bytes.Length;$offset+=$count){
            $count=$stream.Read($bytes,$offset,$bytes.Length-$offset)
            if($count -le 0){throw 'OpenXR package proof was truncated.'}
        }
        if($stream.ReadByte() -ne -1){throw 'OpenXR package proof changed size.'}
        $hash=[Security.Cryptography.SHA256]::Create()
        try {$sha=[BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}
        finally {$hash.Dispose()}
        if ($ExpectedSha256 -and $sha -cne $ExpectedSha256) {throw 'OpenXR package proof snapshot differs from the expected exact bytes.'}
        Assert-VrObserverProofJsonShape $bytes
        $json=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)
        [pscustomobject]@{Bytes=$bytes;Sha256=$sha;Proof=($json|ConvertFrom-Json -ErrorAction Stop)}
    } finally {$stream.Dispose()}
}

function Read-VrObserverPackage([string]$DeployRoot,[string]$ProofPath,[bool]$Candidate=$false,[bool]$UnsafeCurrentIdentityOnlyForRollback=$false,[bool]$RetainLayerPins=$false,[string]$ExpectedProofSha256='',[bool]$ReturnSnapshot=$false) {
    $snapshot=Read-VrObserverProofSnapshot $ProofPath $ExpectedProofSha256
    $proof=$snapshot.Proof
    if ($proof.modifiesFrameData -isnot [bool] -or $proof.modifiesFrameData -ne $false -or
        $proof.launchesGame -isnot [bool] -or $proof.launchesGame -ne $false -or
        $proof.finalVerdict -cne $(if($Candidate){'VR_OPENXR_TELEMETRY_LAYER_STAGED'}else{'VR_OPENXR_TELEMETRY_LAYER_INSTALLED'})) {
        throw 'OpenXR package proof is not the admitted passive layer.'
    }
    $legacy=$proof.schemaVersion -ceq 'stephanos.vr-openxr-telemetry-layer-install.v1' -and -not $Candidate
    if ($legacy) {
        # Legacy support is limited to the original fixed layout and the exact
        # reviewed manifest; an old receipt cannot select arbitrary DLL paths.
        $root=$DeployRoot
    } elseif ($proof.schemaVersion -ceq 'stephanos.vr-openxr-telemetry-layer-install.v2' -and
              $proof.setId -cmatch '^[0-9a-f]{64}$' -and $proof.setId -ceq $proof.dllSha256 -and
              $proof.manifestSha256 -ceq $script:VrObserverManifestSha -and
              ($Candidate -or ($proof.PSObject.Properties['candidateProofSha256'] -and $proof.candidateProofSha256 -cmatch '^[0-9a-f]{64}$'))) {
        $root=Join-Path $DeployRoot ('sets\'+$proof.setId)
        if($Candidate -and (Join-Path $root 'candidate.json') -ine $ProofPath) {
            throw 'OpenXR package candidate proof is outside its fixed versioned set.'
        }
    } else {throw 'OpenXR package proof schema or set identity is unproven.'}
    $manifest=Join-Path $root ('layer\'+$script:VrObserverManifestName)
    $dll=Join-Path $root ('bin\'+$script:VrObserverDllName)
    if ([string]$proof.manifestPath -ine $manifest -or [string]$proof.layerDirectory -ine (Split-Path $manifest -Parent) -or
        [string]$proof.dllPath -ine $dll) {throw 'OpenXR package proof paths do not match its fixed layout.'}
    if ($proof.dllSha256 -cnotmatch '^[0-9a-f]{64}$') {throw 'OpenXR package DLL identity is malformed.'}
    # Rollback may abandon damaged active bytes, but only when the caller's
    # expected exact active pointer matches. Never use this for readiness or
    # candidate/previous validation.
    if ($RetainLayerPins) {
        if ($UnsafeCurrentIdentityOnlyForRollback) {throw 'An unverified current identity may not produce a package lease.'}
        return [pscustomobject]@{Proof=$proof; Snapshot=$snapshot; Pins=(Open-VrObserverLayerPins $manifest $dll ([string]$proof.dllSha256) $legacy)}
    }
    if (-not $UnsafeCurrentIdentityOnlyForRollback) {Assert-VrObserverLayerFiles $manifest $dll ([string]$proof.dllSha256) $legacy}
    if($ReturnSnapshot){return $snapshot}
    $proof
}
