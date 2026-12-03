$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$python = $null

$pythonCommand = Get-Command python -ErrorAction SilentlyContinue
if ($null -ne $pythonCommand) {
    try {
        $versionText = & $pythonCommand.Source --version 2>&1
        if ($LASTEXITCODE -eq 0 -and $versionText -match "Python 3\.(1[2-9]|[2-9][0-9])") {
            $python = $pythonCommand.Source
        }
    } catch {
        $python = $null
    }
}

if ($null -eq $python) {
    $launcher = Get-Command py -ErrorAction SilentlyContinue
    if ($null -ne $launcher) {
        $python = $launcher.Source
        $pythonArguments = @("-3.12")
    } else {
        throw "Python 3.12 or newer was not found. Install Python and rerun this script."
    }
} else {
    $pythonArguments = @()
}

$serverDirectory = Join-Path $projectRoot "server"
$agentDirectory = Join-Path $projectRoot "agent"
$webDirectory = Join-Path $projectRoot "web"
$serverVenv = Join-Path $serverDirectory ".venv"
$agentVenv = Join-Path $agentDirectory ".venv"

if (-not (Test-Path -LiteralPath (Join-Path $serverVenv "Scripts\python.exe"))) {
    & $python @pythonArguments -m venv $serverVenv
    if ($LASTEXITCODE -ne 0) { throw "Could not create the server Python environment." }
}
if (-not (Test-Path -LiteralPath (Join-Path $agentVenv "Scripts\python.exe"))) {
    & $python @pythonArguments -m venv $agentVenv
    if ($LASTEXITCODE -ne 0) { throw "Could not create the agent Python environment." }
}

& (Join-Path $serverVenv "Scripts\python.exe") -m pip install -e "$serverDirectory[dev]"
if ($LASTEXITCODE -ne 0) { throw "Server dependency installation failed." }
& (Join-Path $agentVenv "Scripts\python.exe") -m pip install -e $agentDirectory
if ($LASTEXITCODE -ne 0) { throw "Agent dependency installation failed." }

Push-Location $webDirectory
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "Frontend dependency installation failed." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend production build failed." }
} finally {
    Pop-Location
}

Write-Host "SysWatch setup completed successfully."
Write-Host "Start it with: .\scripts\start-syswatch.ps1"

