param(
    [Parameter(Mandatory = $true)]
    [string]$BackupPath,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

if (-not $Force) {
    throw "Restore overwrites the active database. Stop SysWatch and rerun with -Force."
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverPython = Join-Path $projectRoot "server\.venv\Scripts\python.exe"
$serverDirectory = Join-Path $projectRoot "server"
$resolvedBackup = (Resolve-Path -LiteralPath $BackupPath).Path

Push-Location $serverDirectory
try {
    & $serverPython -m app.maintenance restore $resolvedBackup --force
} finally {
    Pop-Location
}
