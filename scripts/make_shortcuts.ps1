# Puts "ZingZao" on the Desktop and in the Start menu, with the ZingZao icon.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'app\VSCodium.exe'
$parent = Split-Path $root -Parent
$folder = Join-Path $parent 'zing'
if (-not (Test-Path (Join-Path $folder 'tools\judge.py'))) { $folder = Join-Path $parent 'zingzao-lessons' }
$shell = New-Object -ComObject WScript.Shell
foreach ($place in 'Desktop', 'Programs') {
    $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($place)) 'ZingZao.lnk'))
    $link.TargetPath = $exe
    $link.Arguments = "`"$folder`""
    $link.WorkingDirectory = $folder
    $link.IconLocation = "$exe,0"
    $link.Description = 'ZingZao: learn to code'
    $link.Save()
    Write-Host "Created $($link.FullName)"
}
