<#
.SYNOPSIS
Builds the Murakebe Lite portable packages and their SHA256SUMS file.

.DESCRIPTION
Lite is Windows-only, so this script is PowerShell rather than bash.
It builds x64 and x86, stages each output folder, zips it with a single
top-level directory, and writes SHA256SUMS.txt. Asset names are permanent:
MurakebeLite-win64.zip and MurakebeLite-win32.zip.

.PARAMETER Dotnet
Path to a .NET SDK executable (6.0 or newer is fine; net48 is targeted).
Defaults to "dotnet" on PATH.

.PARAMETER OutDir
Output directory, relative to the repository root. Defaults to dist/lite.

.EXAMPLE
./scripts/lite-package.ps1 -Dotnet C:\tools\dotnet\dotnet.exe
#>
param(
    [string]$Dotnet = "dotnet",
    [string]$OutDir = "dist/lite"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "apps/lite/Murakebe.Lite.csproj"
$outRoot = Join-Path $root $OutDir
$license = Join-Path $root "LICENSE"

if (-not (Test-Path $project)) { throw "Lite project not found at $project" }
if (-not (Test-Path $license)) { throw "LICENSE not found at $license" }
New-Item -ItemType Directory -Path $outRoot -Force | Out-Null

# Files that are build noise, not part of a portable package.
$skipExtensions = @(".pdb", ".lib", ".xml", ".cache", ".txt")
$extraFiles = @(
    @{ Source = "apps/lite/PACKAGE-README.txt"; Target = "README.txt" },
    @{ Source = "apps/lite/THIRD-PARTY.txt"; Target = "THIRD-PARTY.txt" },
    @{ Source = "LICENSE"; Target = "LICENSE" }
)

$targets = @(
    @{ Platform = "x64"; Name = "win64" },
    @{ Platform = "x86"; Name = "win32" }
)

foreach ($target in $targets) {
    $platform = $target.Platform
    $name = $target.Name
    Write-Host "Building $name ($platform)..."

    & $Dotnet build $project -c Release -p:Platform=$platform -v q
    if ($LASTEXITCODE -ne 0) { throw "dotnet build failed for $platform" }

    $bin = Join-Path $root "apps/lite/bin/$platform/Release/net48"
    if (-not (Test-Path $bin)) { throw "Build output missing at $bin" }

    $stageParent = Join-Path $outRoot "stage-$name"
    $stageDir = Join-Path $stageParent "MurakebeLite-$name"
    if (Test-Path $stageParent) { Remove-Item $stageParent -Recurse -Force }
    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

    Get-ChildItem -Path $bin -Recurse -File | ForEach-Object {
        if ($skipExtensions -contains $_.Extension.ToLowerInvariant()) { return }
        $relative = $_.FullName.Substring($bin.Length).TrimStart("\")
        $destination = Join-Path $stageDir $relative
        $parent = Split-Path -Parent $destination
        if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
        Copy-Item $_.FullName $destination
    }

    foreach ($extra in $extraFiles) {
        Copy-Item (Join-Path $root $extra.Source) (Join-Path $stageDir $extra.Target)
    }

    $zip = Join-Path $outRoot "MurakebeLite-$name.zip"
    if (Test-Path $zip) { Remove-Item $zip -Force }
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $stageParent,
        $zip,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $false)

    $size = [math]::Round((Get-Item $zip).Length / 1MB, 1)
    Write-Host "  $zip ($size MB)"
    Remove-Item $stageParent -Recurse -Force
}

$hashLines = foreach ($target in $targets) {
    $zip = "MurakebeLite-$($target.Name).zip"
    $path = Join-Path $outRoot $zip
    $hash = (Get-FileHash -Path $path -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $zip"
}
$hashLines | Set-Content -Path (Join-Path $outRoot "SHA256SUMS.txt") -Encoding ASCII
Write-Host "Wrote $outRoot\SHA256SUMS.txt"
