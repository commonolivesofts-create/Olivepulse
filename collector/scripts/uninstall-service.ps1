# Stops and removes the collector's start-with-the-PC task. The local queue (data folder) is kept.
# Run in an ADMINISTRATOR PowerShell:  powershell -ExecutionPolicy Bypass -File scripts\uninstall-service.ps1
$ErrorActionPreference = 'Stop'
$name = 'OlivePulse Collector'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  Write-Host "Removed '$name'."
} else {
  Write-Host "'$name' is not installed."
}
