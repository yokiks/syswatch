$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverPython = Join-Path $projectRoot "server\.venv\Scripts\python.exe"
$agentExecutable = Join-Path $projectRoot "agent\.venv\Scripts\syswatch-agent.exe"
$serverDirectory = Join-Path $projectRoot "server"
$agentDirectory = Join-Path $projectRoot "agent"

if (-not (Test-Path -LiteralPath $serverPython)) {
    throw "Server environment not found. Complete the README setup first."
}
if (-not (Test-Path -LiteralPath $agentExecutable)) {
    throw "Agent environment not found. Complete the README setup first."
}

$serverAction = New-ScheduledTaskAction `
    -Execute $serverPython `
    -Argument "-m uvicorn app.main:app --host 127.0.0.1 --port 8000" `
    -WorkingDirectory $serverDirectory
$agentAction = New-ScheduledTaskAction `
    -Execute $agentExecutable `
    -WorkingDirectory $agentDirectory
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Days 3650) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask `
    -TaskName "SysWatch Server" `
    -Action $serverAction `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Starts the local SysWatch dashboard and API at user logon." `
    -Force | Out-Null

Register-ScheduledTask `
    -TaskName "SysWatch Agent" `
    -Action $agentAction `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Starts the SysWatch monitoring agent at user logon." `
    -Force | Out-Null

Write-Host "Windows startup tasks installed."
Write-Host "They will run automatically the next time $env:USERNAME signs in."

