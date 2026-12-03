param(
    [switch]$Lan
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverPython = Join-Path $projectRoot "server\.venv\Scripts\python.exe"
$agentExecutable = Join-Path $projectRoot "agent\.venv\Scripts\syswatch-agent.exe"
$serverDirectory = Join-Path $projectRoot "server"
$agentDirectory = Join-Path $projectRoot "agent"
$runtimeDirectory = Join-Path $projectRoot "runtime"
$processFile = Join-Path $runtimeDirectory "processes.json"
$bindHost = if ($Lan) { "0.0.0.0" } else { "127.0.0.1" }
$agentConfigPath = if ($env:SYSWATCH_AGENT_CONFIG_PATH) {
    $env:SYSWATCH_AGENT_CONFIG_PATH
} else {
    Join-Path $agentDirectory "data\agent.json"
}

if (-not (Test-Path -LiteralPath $serverPython)) {
    throw "Server environment not found. Complete the README setup first."
}
if (-not (Test-Path -LiteralPath $agentExecutable)) {
    throw "Agent environment not found. Complete the README setup first."
}

New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null

$server = Start-Process `
    -FilePath $serverPython `
    -ArgumentList "-m", "uvicorn", "app.main:app", "--host", $bindHost, "--port", "8000" `
    -WorkingDirectory $serverDirectory `
    -WindowStyle Hidden `
    -PassThru

Start-Sleep -Seconds 2

$agent = $null
if (
    (Test-Path -LiteralPath $agentConfigPath) -or
    $env:SYSWATCH_DEVICE_CODE -or
    $env:SYSWATCH_AGENT_ENROLLMENT_TOKEN
) {
    $agent = Start-Process `
        -FilePath $agentExecutable `
        -WorkingDirectory $agentDirectory `
        -WindowStyle Hidden `
        -PassThru
} else {
    Write-Warning "The agent is not registered yet. Sign in, generate a device code, and follow Agent setup in the dashboard."
}

@{
    server_pid = $server.Id
    agent_pid = if ($null -ne $agent) { $agent.Id } else { $null }
    started_at = (Get-Date).ToString("o")
} | ConvertTo-Json | Set-Content -LiteralPath $processFile -Encoding UTF8

Write-Host "SysWatch started."
Write-Host "Dashboard: http://127.0.0.1:8000"
if ($Lan) {
    Write-Host "LAN mode is enabled. Other Private-network devices can use this computer's IPv4 address on port 8000."
    Write-Warning "Dashboard login is enabled, but LAN mode should still be used only on a trusted Private network."
}
Write-Host "Run scripts\stop-syswatch.ps1 to stop the background processes."

