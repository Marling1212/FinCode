<#
.SYNOPSIS
    One-click launcher for First Pay (方案 A：白話理財與事前護錢小幫手).
#>
param(
    [int]$Port = 8501
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$pythonExe = "C:\Users\dexlab\AppData\Local\Python\bin\python.exe"
if (-not (Test-Path $pythonExe)) {
    $pythonExe = "python"
}

Write-Host "Starting First Pay server on http://127.0.0.1:$Port ..." -ForegroundColor Cyan
Start-Process "http://127.0.0.1:$Port"
& $pythonExe server.py --port $Port
