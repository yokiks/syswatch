$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverPython = Join-Path $projectRoot "server\.venv\Scripts\python.exe"
$serverDirectory = Join-Path $projectRoot "server"

if (-not (Test-Path -LiteralPath $serverPython)) {
    throw "Server environment not found. Complete the README setup first."
}

Push-Location $serverDirectory
try {
    & $serverPython -m app.maintenance backup
} finally {
    Pop-Location
}

