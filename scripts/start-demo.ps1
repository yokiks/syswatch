param(
    [int]$Port = 8000,
    [switch]$KeepData
)

# Starts SysWatch with a separate demo database (server/data/demo.db) for presentations.
# Your real database (server/data/syswatch.db) is never touched.
# Stop it with scripts\stop-syswatch.ps1.

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverDirectory = Join-Path $projectRoot "server"
$serverPython = Join-Path $serverDirectory ".venv\Scripts\python.exe"
$runtimeDirectory = Join-Path $projectRoot "runtime"
$processFile = Join-Path $runtimeDirectory "processes.json"
$demoDatabase = Join-Path $serverDirectory "data\demo.db"

if (-not (Test-Path -LiteralPath $serverPython)) {
    throw "Server environment not found. Run scripts\setup-syswatch.ps1 first."
}
if (Test-Path -LiteralPath $processFile) {
    $previous = Get-Content -Raw -LiteralPath $processFile | ConvertFrom-Json
    $alive = @($previous.server_pid, $previous.agent_pid) | Where-Object {
        $null -ne $_ -and $null -ne (Get-Process -Id $_ -ErrorAction SilentlyContinue)
    }
    if ($alive) {
        throw "SysWatch is already running. Run scripts\stop-syswatch.ps1 first."
    }
    Remove-Item -LiteralPath $processFile  # Stale record from an earlier run.
}

New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null

Push-Location $serverDirectory
try {
    if ($KeepData -and (Test-Path -LiteralPath $demoDatabase)) {
        Write-Host "Keeping the existing demo database."
    } else {
        & $serverPython -m app.demo_seed --database $demoDatabase --reset
        if ($LASTEXITCODE -ne 0) { throw "Demo data could not be created." }
    }
} finally {
    Pop-Location
}

# The demo server needs these, but they must not stay in this PowerShell window:
# a later start-syswatch.ps1 from the same window would otherwise run on demo.db.
$demoEnvironment = @{
    SYSWATCH_DATABASE_PATH = $demoDatabase
    SYSWATCH_EMAIL_OUTBOX_PATH = Join-Path $serverDirectory "data\demo-email-outbox.log"
    SYSWATCH_BACKUP_DIRECTORY = Join-Path $serverDirectory "data\demo-backups"
    SYSWATCH_PUBLIC_URL = "http://127.0.0.1:$Port"
}
$savedEnvironment = @{}
foreach ($name in $demoEnvironment.Keys) {
    $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, "Process")
    [Environment]::SetEnvironmentVariable($name, $demoEnvironment[$name], "Process")
}
try {
    $server = Start-Process `
        -FilePath $serverPython `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$Port" `
        -WorkingDirectory $serverDirectory `
        -WindowStyle Hidden `
        -PassThru
} finally {
    foreach ($name in $savedEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], "Process")
    }
}

# Wait until the server answers so the browser never sees "could not start".
$ready = $false
for ($attempt = 0; $attempt -lt 40 -and -not $ready; $attempt++) {
    Start-Sleep -Milliseconds 500
    try {
        Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2 | Out-Null
        $ready = $true
    } catch { }
}
if (-not $ready) {
    Stop-Process -Id $server.Id -ErrorAction SilentlyContinue
    throw "The demo server did not start on port $Port. Is another program using that port?"
}

$feed = Start-Process `
    -FilePath $serverPython `
    -ArgumentList "-m", "app.demo_seed", "--database", "`"$demoDatabase`"", "--live-only" `
    -WorkingDirectory $serverDirectory `
    -WindowStyle Hidden `
    -PassThru

# stop-syswatch.ps1 reads this file, so it stops the demo too.
@{
    server_pid = $server.Id
    agent_pid = $feed.Id
    started_at = (Get-Date).ToString("o")
    mode = "demo"
} | ConvertTo-Json | Set-Content -LiteralPath $processFile -Encoding UTF8

Write-Host ""
Write-Host "SysWatch DEMO started: http://127.0.0.1:$Port/dashboard"
Write-Host "Two demo computers report every 30 seconds; Library PC 03 shows as offline."
Write-Host "Run scripts\stop-syswatch.ps1 to stop it."
