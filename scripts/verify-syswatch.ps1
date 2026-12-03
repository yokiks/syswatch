$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverPython = Join-Path $projectRoot "server\.venv\Scripts\python.exe"
$agentPython = Join-Path $projectRoot "agent\.venv\Scripts\python.exe"
$webDirectory = Join-Path $projectRoot "web"
$testRunId = "{0}-{1}" -f (Get-Date -Format "yyyyMMddHHmmssfff"), $PID
$testTempDirectory = Join-Path $projectRoot ("runtime\pytest-temp-{0}" -f $testRunId)

if (-not (Test-Path -LiteralPath $serverPython)) { throw "Server environment is missing." }
if (-not (Test-Path -LiteralPath $agentPython)) { throw "Agent environment is missing." }

New-Item -ItemType Directory -Path (Split-Path -Parent $testTempDirectory) -Force | Out-Null

& $serverPython -m compileall -q (Join-Path $projectRoot "server\app") (Join-Path $projectRoot "server\tests")
if ($LASTEXITCODE -ne 0) { throw "Server Python compilation check failed." }
& $serverPython -m pytest -q -p no:cacheprovider --basetemp $testTempDirectory (Join-Path $projectRoot "server\tests")
if ($LASTEXITCODE -ne 0) { throw "Backend tests failed." }
& $serverPython -m pip check
if ($LASTEXITCODE -ne 0) { throw "Server dependency check failed." }
& $agentPython -m compileall -q (Join-Path $projectRoot "agent\src")
if ($LASTEXITCODE -ne 0) { throw "Agent Python compilation check failed." }
& $agentPython -m syswatch_agent.main --version
if ($LASTEXITCODE -ne 0) { throw "Agent version command failed." }
foreach ($installerScript in @("Install-SysWatch.ps1", "Uninstall-SysWatch.ps1")) {
    $installerPath = Join-Path $projectRoot ("agent\installer\{0}" -f $installerScript)
    [void][scriptblock]::Create((Get-Content -LiteralPath $installerPath -Raw))
}
& $agentPython -m pip check
if ($LASTEXITCODE -ne 0) { throw "Agent dependency check failed." }

Push-Location $webDirectory
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend production build failed." }
    npm test
    if ($LASTEXITCODE -ne 0) { throw "Frontend tests failed." }
} finally {
    Pop-Location
}

Write-Host "SysWatch verification passed."
