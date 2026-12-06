param(
    [int]$Port = 8502
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$pythonExe = "C:\Users\dexlab\AppData\Local\Python\bin\python.exe"
if (-not (Test-Path $pythonExe)) {
    $pythonExe = "python"
}

Write-Host "Starting Capital Alter-Ego on http://127.0.0.1:$Port ..." -ForegroundColor Green
Start-Process "http://127.0.0.1:$Port"
& $pythonExe server.py --port $Port
