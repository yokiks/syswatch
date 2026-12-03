param(
    [switch]$RemoveDeviceData
)

$ErrorActionPreference = "Stop"
$installDirectory = Join-Path $env:LOCALAPPDATA "Programs\SysWatch"
$dataDirectory = Join-Path $env:LOCALAPPDATA "SysWatch"
$targetExecutable = Join-Path $installDirectory "SysWatchAgent.exe"
$receiptPath = Join-Path $dataDirectory "install.json"
$runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"

if (-not $PSBoundParameters.ContainsKey("RemoveDeviceData")) {
    Write-Host "SysWatch can keep this computer's local registration for a future repair or reinstall."
    Write-Host "Removing local registration does not remove the computer from the web dashboard."
    $removeChoice = (Read-Host "Also remove local device credentials and logs? (y/N)").Trim().ToLowerInvariant()
    $RemoveDeviceData = $removeChoice -in @("y", "yes")
}

Remove-ItemProperty -Path $runKey -Name "SysWatch Agent" -ErrorAction SilentlyContinue

Get-CimInstance Win32_Process -Filter "Name = 'SysWatchAgent.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -eq $targetExecutable } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

if (Test-Path -LiteralPath $installDirectory) {
    Remove-Item -LiteralPath $installDirectory -Recurse -Force
}

if ($RemoveDeviceData -and (Test-Path -LiteralPath $dataDirectory)) {
    Remove-Item -LiteralPath $dataDirectory -Recurse -Force
    Write-Host "SysWatch and its local device credentials were removed." -ForegroundColor Green
    Write-Host "Use the dashboard's Remove action separately if the saved server-side device and telemetry should also be deleted."
} else {
    if (Test-Path -LiteralPath $dataDirectory) {
        @{
            installed = $false
            uninstalled_at = (Get-Date).ToUniversalTime().ToString("o")
            credentials_retained = Test-Path -LiteralPath (Join-Path $dataDirectory "agent.json")
        } | ConvertTo-Json | Set-Content -LiteralPath $receiptPath -Encoding UTF8
    }
    Write-Host "SysWatch was removed. Local device credentials were kept for a future reinstall." -ForegroundColor Green
    Write-Host "Run this uninstaller again and answer Yes if you later want to remove the local credentials and logs too."
}
