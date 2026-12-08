# Downloads the latest portable VSCodium from official GitHub releases into ..\app
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$root = Split-Path $PSScriptRoot -Parent
$app = Join-Path $root 'app'
if (Test-Path (Join-Path $app 'VSCodium.exe')) { Write-Host 'Already installed.'; return }
$rel = Invoke-RestMethod 'https://api.github.com/repos/VSCodium/vscodium/releases/latest'
$zip = $rel.assets | Where-Object name -match '^VSCodium-win32-x64-[\d.]+\.zip$' | Select-Object -First 1
$sha = $rel.assets | Where-Object name -eq "$($zip.name).sha256"
if (-not $zip -or -not $sha) { throw 'Release assets not found' }
$dl = Join-Path $root 'download'
New-Item -ItemType Directory -Force $dl | Out-Null
$out = Join-Path $dl $zip.name
Invoke-WebRequest $zip.browser_download_url -OutFile $out -UseBasicParsing
Invoke-WebRequest $sha.browser_download_url -OutFile "$out.sha256" -UseBasicParsing
$want = ((Get-Content "$out.sha256" -Raw).Trim() -split '\s+')[0]
$got = (Get-FileHash $out -Algorithm SHA256).Hash
if ($want -ne $got) { throw "Checksum mismatch: $want vs $got" }
Expand-Archive $out $app
New-Item -ItemType Directory -Force (Join-Path $app 'data') | Out-Null
Write-Host "Installed $($zip.name)"
