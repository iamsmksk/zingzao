# Registers the update check. It wakes weekly (and catches up if the PC was off); update.py acts once a month.
#   .\scripts\schedule_updates.ps1           add or refresh
#   .\scripts\schedule_updates.ps1 -Remove   stop checking
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'ZingZao monthly update'
# the task name used before the rename
Unregister-ScheduledTask -TaskName 'Zing Studio monthly update' -Confirm:$false -ErrorAction SilentlyContinue
if ($Remove) { Unregister-ScheduledTask -TaskName $name -Confirm:$false; Write-Host 'Removed.'; return }
$root = Split-Path $PSScriptRoot -Parent
$python = (Get-Command python).Source
$windowless = Join-Path (Split-Path $python) 'pythonw.exe'
if (Test-Path $windowless) { $python = $windowless }
$action = New-ScheduledTaskAction -Execute $python -Argument "`"$root\scripts\update.py`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 1pm
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Scheduled: $name"
