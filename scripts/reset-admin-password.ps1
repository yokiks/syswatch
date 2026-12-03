param(
    [string]$Username
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverPython = Join-Path $projectRoot "server\.venv\Scripts\python.exe"
$serverDirectory = Join-Path $projectRoot "server"

if (-not (Test-Path -LiteralPath $serverPython)) {
    throw "Server environment not found. Run .\scripts\setup-syswatch.ps1 first."
}

if ([string]::IsNullOrWhiteSpace($Username)) {
    $Username = Read-Host "Administrator username"
}

Push-Location $serverDirectory
try {
    & $serverPython -m app.maintenance reset-admin-password --username $Username
    if ($LASTEXITCODE -ne 0) {
        throw "The Administrator password was not changed."
    }
} finally {
    Pop-Location
}
