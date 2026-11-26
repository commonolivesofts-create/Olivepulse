# Creates the collector's own Python environment (.venv) and installs what it needs.
# Run from the collector folder:  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path '.venv')) {
  python -m venv .venv
}
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
if (-not (Test-Path '.env')) {
  Copy-Item .env.example .env
  Write-Host 'Created collector\.env from .env.example: open it and fill in the server address and the key.'
}
Write-Host 'Setup done.'
