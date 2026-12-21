# Shared user-mode OpenXR package validation; no registry or launch effects.
$script:VrObserverManifestSha='053d29451fd4428cf983b0f02c35fa827bc7808848a592423b93ce1de1b07b5d'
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
function Open-VrObserverLayerPins([string]$Manifest,[string]$Dll,[string]$ExpectedSha) {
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
        if ($manifestStream.Length -gt 65536 -or $dllStream.Length -gt 32MB -or $dllStream.Length -le 0 -or
            (Get-PinnedVrObserverSha $manifestStream) -cne $script:VrObserverManifestSha) {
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
function Assert-VrObserverLayerFiles([string]$Manifest,[string]$Dll,[string]$ExpectedSha) {
    $pins=Open-VrObserverLayerPins $Manifest $Dll $ExpectedSha
    Close-VrObserverLayerPins $pins
}

function Read-VrObserverPackage([string]$DeployRoot,[string]$ProofPath,[bool]$Candidate=$false,[bool]$UnsafeCurrentIdentityOnlyForRollback=$false,[bool]$RetainLayerPins=$false) {
    Assert-VrObserverOrdinaryPath $ProofPath $false
    if ((Get-Item -LiteralPath $ProofPath).Length -gt 65536) {throw 'OpenXR package proof exceeds byte limit.'}
    $proof=Get-Content -LiteralPath $ProofPath -Raw | ConvertFrom-Json
    if ($proof.modifiesFrameData -isnot [bool] -or $proof.modifiesFrameData -ne $false -or
        $proof.launchesGame -isnot [bool] -or $proof.launchesGame -ne $false -or
        $proof.finalVerdict -cne $(if($Candidate){'VR_OPENXR_TELEMETRY_LAYER_STAGED'}else{'VR_OPENXR_TELEMETRY_LAYER_INSTALLED'})) {
        throw 'OpenXR package proof is not the admitted passive layer.'
    }
    if ($proof.schemaVersion -ceq 'stephanos.vr-openxr-telemetry-layer-install.v1' -and -not $Candidate) {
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
        return [pscustomobject]@{Proof=$proof; Pins=(Open-VrObserverLayerPins $manifest $dll ([string]$proof.dllSha256))}
    }
    if (-not $UnsafeCurrentIdentityOnlyForRollback) {Assert-VrObserverLayerFiles $manifest $dll ([string]$proof.dllSha256)}
    $proof
}
