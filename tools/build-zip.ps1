# Собирает архив для релиза: dist\rezka-tools-<версия>.zip — только то, что нужно для установки.
# Запуск: powershell -NoProfile -ExecutionPolicy Bypass -File tools\build-zip.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$ver = (Get-Content (Join-Path $root "manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json).version
$dist = Join-Path $root "dist"
$stage = Join-Path $dist "rezka-tools"
$zip = Join-Path $dist "rezka-tools-$ver.zip"

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
foreach ($p in "manifest.json", "LICENSE", "_locales", "icons", "rezka") {
    Copy-Item (Join-Path $root $p) $stage -Recurse
}
New-Item -ItemType Directory -Force (Join-Path $stage "tools") | Out-Null
foreach ($p in "netwatch.ps1", "netwatch.cmd") { Copy-Item (Join-Path $root "tools\$p") (Join-Path $stage "tools") }
Remove-Item (Join-Path $stage "icons\512.png") -ErrorAction SilentlyContinue

if (Test-Path $zip) { Remove-Item $zip -Force }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
# по одному файлу: Windows PowerShell иначе пишет пути с "\", и архив криво распаковывается на других системах
$z = [IO.Compression.ZipFile]::Open($zip, [IO.Compression.ZipArchiveMode]::Create)
try {
    Get-ChildItem $stage -Recurse -File | ForEach-Object {
        $name = $_.FullName.Substring($stage.Length + 1).Replace("\", "/")
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $_.FullName, $name, [IO.Compression.CompressionLevel]::Optimal)
    }
} finally { $z.Dispose() }
Remove-Item $stage -Recurse -Force
Write-Host ("Готово: {0} ({1:N0} КБ)" -f $zip, ((Get-Item $zip).Length / 1KB))
