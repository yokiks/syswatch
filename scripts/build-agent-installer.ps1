param(
    [switch]$SkipDependencyInstall
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$agentDirectory = Join-Path $projectRoot "agent"
$agentPython = Join-Path $agentDirectory ".venv\Scripts\python.exe"
$installerSource = Join-Path $agentDirectory "installer"
$buildRoot = Join-Path $agentDirectory "build\windows-installer"
$bundleRoot = Join-Path $buildRoot "SysWatch-Agent-Windows"
$downloadsDirectory = Join-Path $projectRoot "server\downloads"
$archivePath = Join-Path $downloadsDirectory "SysWatch-Agent-Windows.zip"

if (-not (Test-Path -LiteralPath $agentPython)) {
    throw "Agent environment not found. Run .\scripts\setup-syswatch.ps1 first."
}

if (-not $SkipDependencyInstall) {
    & $agentPython -m pip install -e "$agentDirectory[build]"
    if ($LASTEXITCODE -ne 0) { throw "Agent build dependency installation failed." }
}

if (Test-Path -LiteralPath $buildRoot) {
    Remove-Item -LiteralPath $buildRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $bundleRoot -Force | Out-Null
New-Item -ItemType Directory -Path $downloadsDirectory -Force | Out-Null

& $agentPython -m PyInstaller `
    --noconfirm `
    --clean `
    --onefile `
    --name SysWatchAgent `
    --distpath $bundleRoot `
    --workpath (Join-Path $buildRoot "pyinstaller") `
    --specpath $buildRoot `
    (Join-Path $agentDirectory "src\syswatch_agent\main.py")
if ($LASTEXITCODE -ne 0) { throw "Agent executable build failed." }

Copy-Item -LiteralPath (Join-Path $installerSource "Install-SysWatch.cmd") -Destination $bundleRoot
Copy-Item -LiteralPath (Join-Path $installerSource "Install-SysWatch.ps1") -Destination $bundleRoot
Copy-Item -LiteralPath (Join-Path $installerSource "Uninstall-SysWatch.cmd") -Destination $bundleRoot
Copy-Item -LiteralPath (Join-Path $installerSource "Uninstall-SysWatch.ps1") -Destination $bundleRoot

if (Test-Path -LiteralPath $archivePath) {
    Remove-Item -LiteralPath $archivePath -Force
}
Compress-Archive -Path (Join-Path $bundleRoot "*") -DestinationPath $archivePath -CompressionLevel Optimal

Write-Host "Windows agent bundle created: $archivePath" -ForegroundColor Green
