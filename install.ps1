#Requires -Version 5.1

param(
    [string]$Tag
)

$ErrorActionPreference = 'Stop'

$documents = [Environment]::GetFolderPath('MyDocuments')
$destination = Join-Path $documents 'LegacyClient'
$repository = 'Yomorei/portable-lce'
$assetName = 'portable-lce-windows-x64.zip'

if (Test-Path -LiteralPath $destination) {
    throw "Installation already exists: $destination"
}

$endpoint = "https://api.github.com/repos/$repository/releases"

if ($Tag) {
    $endpoint += '/tags/' + [Uri]::EscapeDataString($Tag)
} else {
    $endpoint += '/latest'
}

try {
    $release = Invoke-RestMethod -Uri $endpoint -UseBasicParsing
} catch {
    throw "Unable to retrieve game release: $($_.Exception.Message)"
}

$assets = @($release.assets | Where-Object {
    $_.name -eq $assetName -and $_.state -eq 'uploaded'
})

if ($assets.Count -ne 1) {
    throw "Release $($release.tag_name) does not contain $assetName."
}

$asset = $assets[0]

if ($asset.digest -notmatch '^sha256:([a-fA-F0-9]{64})$') {
    throw 'Release asset has no valid SHA-256 digest.'
}

$expected = $Matches[1]

$stage = Join-Path $documents (
    'MojLauncher-install-' + [Guid]::NewGuid().ToString('N')
)

$archive = Join-Path $stage $assetName
$payload = Join-Path $stage 'game'

try {
    [System.IO.Directory]::CreateDirectory($stage) | Out-Null

    Write-Host "Downloading Portable LCE $($release.tag_name)..."

    Invoke-WebRequest `
        -Uri $asset.browser_download_url `
        -OutFile $archive `
        -UseBasicParsing

    $actual = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash

    if ($actual -ne $expected) {
        throw 'Downloaded archive failed integrity verification.'
    }

    Expand-Archive -LiteralPath $archive -DestinationPath $payload

    foreach ($name in @('Minecraft.Client.exe', 'iggy_w64.dll')) {
        if (-not (Test-Path -LiteralPath (Join-Path $payload $name) -PathType Leaf)) {
            throw "Missing game file: $name"
        }
    }

    foreach ($name in @('Common', 'music', 'Sound')) {
        if (-not (Test-Path -LiteralPath (Join-Path $payload $name) -PathType Container)) {
            throw "Missing game directory: $name"
        }
    }

    [System.IO.Directory]::Move($payload, $destination)

    Write-Host "Installation complete: $destination"
} finally {
    if (Test-Path -LiteralPath $stage) {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
}
