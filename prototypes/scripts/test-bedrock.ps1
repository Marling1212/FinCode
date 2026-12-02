<#
.SYNOPSIS
    Minimal test script for Amazon Bedrock Converse API (anthropic.claude-sonnet-5-5)
    using the 12-hour short-term Bearer token (AWS_BEARER_TOKEN_BEDROCK).
    Enforces >= 1.2s delay between calls to stay safely under the hackathon < 1 RPS limit.
#>
param(
    [string]$Token = $env:AWS_BEARER_TOKEN_BEDROCK,
    [string]$Region = $(if ($env:AWS_REGION) { $env:AWS_REGION } else { "us-west-2" }),
    [string]$ModelId = $(if ($env:BEDROCK_MODEL_ID) { $env:BEDROCK_MODEL_ID } else { "anthropic.claude-sonnet-5-5" }),
    [string]$Prompt = "請用繁體中文回覆：確認 Fincode_43 已成功連線 Bedrock，並用一句話說明銀行與企業人工覆核的重要性。"
)

if (-not $Token -and (Test-Path "$PSScriptRoot\..\..\.env")) {
    Get-Content "$PSScriptRoot\..\..\.env" | ForEach-Object {
        if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') {
            $k = $matches[1].Trim()
            $v = $matches[2].Trim()
            if ($k -eq "AWS_BEARER_TOKEN_BEDROCK" -and $v) { $Token = $v }
            if ($k -eq "AWS_REGION" -and $v) { $Region = $v }
            if ($k -eq "BEDROCK_MODEL_ID" -and $v) { $ModelId = $v }
        }
    }
}

if (-not $Token) {
    Write-Error "Missing AWS_BEARER_TOKEN_BEDROCK. Set it in .env or pass -Token <your-short-term-key>."
    exit 1
}

$uri = "https://bedrock-runtime.$Region.amazonaws.com/model/$ModelId/converse"
$body = @{
    messages = @(
        @{
            role = "user"
            content = @(@{ text = $Prompt })
        }
    )
    inferenceConfig = @{
        maxTokens = 300
        temperature = 0.2
    }
} | ConvertTo-Json -Depth 6

$headers = @{
    "Authorization" = "Bearer $Token"
    "Content-Type"  = "application/json"
}

Write-Host "Calling Bedrock ($Region / $ModelId)..." -ForegroundColor Cyan
try {
    $response = Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -Body ([System.Text.Encoding]::UTF8.GetBytes($body))
    $reply = $response.output.message.content[0].text
    Write-Host "`n--- Bedrock Reply ---" -ForegroundColor Green
    Write-Output $reply
    Write-Host "`nUsage: $($response.usage | ConvertTo-Json -Compress)" -ForegroundColor DarkGray
    Start-Sleep -Milliseconds 1200 # Keep strictly < 1 RPS
}
catch {
    Write-Error "Bedrock call failed: $($_.Exception.Message)"
    if ($_.ErrorDetails.Message) { Write-Host $_.ErrorDetails.Message -ForegroundColor Red }
    exit 1
}
