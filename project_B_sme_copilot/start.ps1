$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$PythonExe = $null
foreach ($candidate in @(
    "$env:LOCALAPPDATA\Python\bin\python.exe",
    "python",
    "py"
)) {
    try {
        $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
        if ($cmd) {
            $ver = & $candidate --version 2>&1
            if ($LASTEXITCODE -eq 0) {
                $PythonExe = $candidate
                break
            }
        }
    } catch {}
}

if (-not $PythonExe) {
    Write-Error "找不到可用的 Python 3 執行環境。"
    exit 1
}

Write-Host "Using Python: $PythonExe" -ForegroundColor Cyan
Write-Host "Starting HuaNan BizGuard SME Copilot at http://127.0.0.1:8743 ..." -ForegroundColor Green
Start-Process "http://127.0.0.1:8743"
& $PythonExe "$ScriptDir\server.py" --port 8743
