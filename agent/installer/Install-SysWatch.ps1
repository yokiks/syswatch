param(
    [string]$ServerUrl,
    [string]$DeviceCode,
    [switch]$CollectProcesses,
    [switch]$CollectReliabilityEvents
)

$ErrorActionPreference = "Stop"

Write-Host "SysWatch Computer Monitor installer" -ForegroundColor Cyan
Write-Host "This installs or repairs the monitor only for your Windows account. Administrator access is not required."

$installDirectory = Join-Path $env:LOCALAPPDATA "Programs\SysWatch"
$dataDirectory = Join-Path $env:LOCALAPPDATA "SysWatch"
$configPath = Join-Path $dataDirectory "agent.json"
$logPath = Join-Path $dataDirectory "agent.log"
$receiptPath = Join-Path $dataDirectory "install.json"
$targetExecutable = Join-Path $installDirectory "SysWatchAgent.exe"
$stagedExecutable = Join-Path $installDirectory "SysWatchAgent.new.exe"
$backupExecutable = Join-Path $installDirectory "SysWatchAgent.previous.exe"
$hasExistingRegistration = Test-Path -LiteralPath $configPath
$isRepair = Test-Path -LiteralPath $targetExecutable
$existingConfig = $null

if ($hasExistingRegistration) {
    try {
        $existingConfig = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    } catch {
        throw "The saved SysWatch registration is unreadable. Keep the file for support, then reconnect this computer from the dashboard."
    }
}

if ([string]::IsNullOrWhiteSpace($ServerUrl) -and $null -ne $existingConfig) {
    $ServerUrl = [string]$existingConfig.server_url
}
if ([string]::IsNullOrWhiteSpace($ServerUrl)) {
    $ServerUrl = Read-Host "Paste the SysWatch server address shown in Agent setup"
}
if ([string]::IsNullOrWhiteSpace($DeviceCode) -and -not $hasExistingRegistration) {
    $DeviceCode = Read-Host "Paste your 12-character device code"
}

$existingProcessChoice = $false
if ($null -ne $existingConfig -and $null -ne $existingConfig.PSObject.Properties["collect_processes"]) {
    $existingProcessChoice = [bool]$existingConfig.collect_processes
}
if (-not $PSBoundParameters.ContainsKey("CollectProcesses")) {
    Write-Host ""
    Write-Host "Optional process diagnostics can explain which applications use the most CPU or memory."
    Write-Host "Only process names, process IDs, and resource usage are collected. Commands, file paths, and window titles are excluded."
    $processPrompt = if ($existingProcessChoice) { "Keep process diagnostics enabled? (Y/n)" } else { "Enable process diagnostics? (y/N)" }
    $processChoice = (Read-Host $processPrompt).Trim().ToLowerInvariant()
    $CollectProcesses = if ([string]::IsNullOrWhiteSpace($processChoice)) { $existingProcessChoice } else { $processChoice -in @("y", "yes") }
}

$existingReliabilityChoice = $false
if ($null -ne $existingConfig -and $null -ne $existingConfig.PSObject.Properties["collect_reliability_events"]) {
    $existingReliabilityChoice = [bool]$existingConfig.collect_reliability_events
}
if (-not $PSBoundParameters.ContainsKey("CollectReliabilityEvents")) {
    Write-Host ""
    Write-Host "Optional reliability monitoring can explain recent Windows crashes, unexpected shutdowns, service failures, and disk warnings."
    Write-Host "Only provider, event ID, severity, channel, record ID, and time are collected. Full event messages and user details are excluded."
    $reliabilityPrompt = if ($existingReliabilityChoice) { "Keep Windows reliability monitoring enabled? (Y/n)" } else { "Enable Windows reliability monitoring? (y/N)" }
    $reliabilityChoice = (Read-Host $reliabilityPrompt).Trim().ToLowerInvariant()
    $CollectReliabilityEvents = if ([string]::IsNullOrWhiteSpace($reliabilityChoice)) { $existingReliabilityChoice } else { $reliabilityChoice -in @("y", "yes") }
}

$ServerUrl = $ServerUrl.Trim().TrimEnd("/")
$DeviceCode = if ($null -eq $DeviceCode) { "" } else { $DeviceCode.Trim().ToUpperInvariant() }
if ($ServerUrl -notmatch '^https?://') {
    throw "Server address must begin with http:// or https://."
}
if (-not [string]::IsNullOrWhiteSpace($DeviceCode) -and ($DeviceCode -replace '-', '') -notmatch '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$') {
    throw "Device code must contain 12 valid letters or numbers."
}

$sourceExecutable = Join-Path $PSScriptRoot "SysWatchAgent.exe"
if (-not (Test-Path -LiteralPath $sourceExecutable)) {
    throw "SysWatchAgent.exe was not found next to this installer. Extract the whole ZIP first (right-click it, choose Extract All), then double-click Install-SysWatch.cmd in the extracted folder."
}

function Get-InstalledMonitorProcesses {
    Get-CimInstance Win32_Process -Filter "Name = 'SysWatchAgent.exe'" -ErrorAction SilentlyContinue |
        Where-Object { [string]::Equals($_.ExecutablePath, $targetExecutable, [System.StringComparison]::OrdinalIgnoreCase) }
}

function Stop-InstalledMonitor {
    Get-InstalledMonitorProcesses | ForEach-Object {
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 400
}

New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $dataDirectory -Force | Out-Null
Remove-Item -LiteralPath $stagedExecutable -Force -ErrorAction SilentlyContinue
Copy-Item -LiteralPath $sourceExecutable -Destination $stagedExecutable -Force

$versionOutput = & $stagedExecutable --version
if ($LASTEXITCODE -ne 0) { throw "The packaged monitor could not report its version." }
$agentVersion = ([string]($versionOutput | Select-Object -Last 1)).Trim().Split(' ')[-1]

Write-Host ($(if ($isRepair) { "Checking the updated monitor before repair..." } else { "Connecting this computer to SysWatch..." }))
function Invoke-MonitorTest([string]$Code) {
    $agentArguments = @("--server-url", $ServerUrl, "--config-path", $configPath, "--once")
    if (-not [string]::IsNullOrWhiteSpace($Code)) { $agentArguments += @("--device-code", $Code) }
    if ($CollectProcesses) { $agentArguments += "--collect-processes" } else { $agentArguments += "--no-collect-processes" }
    if ($CollectReliabilityEvents) { $agentArguments += "--collect-reliability-events" } else { $agentArguments += "--no-collect-reliability-events" }
    & $stagedExecutable @agentArguments | Out-Host
    return ($LASTEXITCODE -eq 0)
}

$testPassed = Invoke-MonitorTest $DeviceCode
if (-not $testPassed -and $hasExistingRegistration -and [string]::IsNullOrWhiteSpace($DeviceCode)) {
    # The saved key may have been revoked, or the computer removed from the dashboard.
    Write-Host ""
    Write-Host "This computer's saved connection was not accepted." -ForegroundColor Yellow
    Write-Host "If you used Revoke key or Remove in the dashboard, generate a new device code in Agent setup and paste it here."
    Write-Host "Also check that the server address is right: $ServerUrl"
    $DeviceCode = (Read-Host "Paste a new 12-character device code (or press Enter to cancel)").Trim().ToUpperInvariant()
    if (-not [string]::IsNullOrWhiteSpace($DeviceCode)) {
        if (($DeviceCode -replace '-', '') -notmatch '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$') {
            Remove-Item -LiteralPath $stagedExecutable -Force -ErrorAction SilentlyContinue
            throw "Device code must contain 12 valid letters or numbers."
        }
        $testPassed = Invoke-MonitorTest $DeviceCode
    }
}
if (-not $testPassed) {
    Remove-Item -LiteralPath $stagedExecutable -Force -ErrorAction SilentlyContinue
    throw "The monitor could not connect, so nothing was changed. Check the server address and that this computer is online. If the device code expired (codes last 15 minutes), generate a new one in Agent setup and run the installer again."
}

Stop-InstalledMonitor
Remove-Item -LiteralPath $backupExecutable -Force -ErrorAction SilentlyContinue
if (Test-Path -LiteralPath $targetExecutable) {
    Move-Item -LiteralPath $targetExecutable -Destination $backupExecutable -Force
}

try {
    Move-Item -LiteralPath $stagedExecutable -Destination $targetExecutable -Force
} catch {
    if (Test-Path -LiteralPath $backupExecutable) {
        Move-Item -LiteralPath $backupExecutable -Destination $targetExecutable -Force
    }
    throw "The updated monitor could not replace the installed copy. The previous executable was restored."
}

$escapedExecutable = $targetExecutable.Replace("'", "''")
$escapedConfig = $configPath.Replace("'", "''")
$escapedLog = $logPath.Replace("'", "''")
$processOption = if ($CollectProcesses) { " --collect-processes" } else { " --no-collect-processes" }
$reliabilityOption = if ($CollectReliabilityEvents) { " --collect-reliability-events" } else { " --no-collect-reliability-events" }
$startupCommand = "powershell.exe -NoProfile -WindowStyle Hidden -Command `"& '$escapedExecutable' --config-path '$escapedConfig'$processOption$reliabilityOption *>> '$escapedLog'`""
$runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
New-Item -Path $runKey -Force | Out-Null
New-ItemProperty -Path $runKey -Name "SysWatch Agent" -Value $startupCommand -PropertyType String -Force | Out-Null

Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @(
    "-NoProfile",
    "-WindowStyle", "Hidden",
    "-Command", "& '$escapedExecutable' --config-path '$escapedConfig' *>> '$escapedLog'"
)
Start-Sleep -Seconds 2

$runningProcesses = @(Get-InstalledMonitorProcesses)
if ($runningProcesses.Count -eq 0) {
    Remove-ItemProperty -Path $runKey -Name "SysWatch Agent" -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $targetExecutable -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $backupExecutable) {
        Move-Item -LiteralPath $backupExecutable -Destination $targetExecutable -Force
        Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @(
            "-NoProfile",
            "-WindowStyle", "Hidden",
            "-Command", "& '$escapedExecutable' --config-path '$escapedConfig' *>> '$escapedLog'"
        )
    }
    throw "The updated monitor did not remain running. The previous executable was restored when available."
}

Remove-Item -LiteralPath $backupExecutable -Force -ErrorAction SilentlyContinue
@{
    installed_at = (Get-Date).ToUniversalTime().ToString("o")
    install_mode = if ($isRepair) { "repair" } else { "install" }
    agent_version = $agentVersion
    server_url = $ServerUrl
    executable = $targetExecutable
    config_path = $configPath
    process_diagnostics = [bool]$CollectProcesses
    reliability_monitoring = [bool]$CollectReliabilityEvents
    automatic_start = $true
    running_verified = $true
    verified_at = (Get-Date).ToUniversalTime().ToString("o")
} | ConvertTo-Json | Set-Content -LiteralPath $receiptPath -Encoding UTF8

Write-Host "SysWatch was installed and verified successfully." -ForegroundColor Green
Write-Host "Monitor version: $agentVersion"
Write-Host "Monitoring is running now and starts automatically whenever you sign in to Windows."
if ($CollectProcesses) { Write-Host "Process diagnostics are enabled." } else { Write-Host "Process diagnostics remain disabled." }
if ($CollectReliabilityEvents) { Write-Host "Windows reliability monitoring is enabled." } else { Write-Host "Windows reliability monitoring remains disabled." }
Write-Host "Return to the dashboard; the latest report should update within about 30 seconds."
