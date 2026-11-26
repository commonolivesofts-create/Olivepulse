# Installs the collector so it starts with the PC, even when nobody is logged in, and restarts if it stops.
# Uses a Windows scheduled task running as SYSTEM (no extra programs needed).
# Run in an ADMINISTRATOR PowerShell from the collector folder:
#   powershell -ExecutionPolicy Bypass -File scripts\install-service.ps1
$ErrorActionPreference = 'Stop'
$name = 'OlivePulse Collector'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.venv\Scripts\pythonw.exe'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw 'Open PowerShell with "Run as administrator" and run this again.' }
if (-not (Test-Path $python)) { throw 'Run scripts\setup.ps1 first.' }
if (-not (Test-Path (Join-Path $root '.env'))) { throw 'Create collector\.env first (copy .env.example).' }

$action = New-ScheduledTaskAction -Execute $python -Argument '-m olivepulse_collector' -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew -StartWhenAvailable

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Host "Installed and started '$name'. Status page: http://localhost:8765"
