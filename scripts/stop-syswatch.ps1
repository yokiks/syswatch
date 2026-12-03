$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$processFile = Join-Path $projectRoot "runtime\processes.json"

if (-not (Test-Path -LiteralPath $processFile)) {
    Write-Host "No SysWatch process record was found."
    exit 0
}

$processInfo = Get-Content -Raw -LiteralPath $processFile | ConvertFrom-Json

foreach ($processId in @($processInfo.agent_pid, $processInfo.server_pid)) {
    if ($null -eq $processId) { continue }
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if ($null -ne $process) {
        Stop-Process -Id $processId
    }
}

Remove-Item -LiteralPath $processFile
Write-Host "SysWatch stopped."

