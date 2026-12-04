[CmdletBinding(DefaultParameterSetName = 'Public')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Public')]
    [uri]$PublicOrigin,
    [Parameter(Mandatory, ParameterSetName = 'Local')]
    [switch]$LocalHttps,
    [Parameter(Mandatory, ParameterSetName = 'Stop')]
    [switch]$Stop,
    [ValidateRange(1024, 65535)][int]$Port = 8787,
    [ValidateRange(1024, 65535)][int]$BackendPort = 8080,
    [string]$DataDir = $env:QUEST_DATA_DIR,
    [string]$Caddy = 'caddy.exe',
    [string]$BackendJar
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$logs = Join-Path $repo "backend/target/hosting-logs-$BackendPort"
$state = Join-Path $logs 'processes.json'
$stopFlag = Join-Path $logs 'stop.requested'
if ($Stop) {
    if (!(Test-Path -LiteralPath $state -PathType Leaf)) {
        Write-Host "No Little English Quest processes recorded for backend port $BackendPort."
        return
    }
    New-Item -ItemType File -Path $stopFlag -Force | Out-Null
    $savedProcesses = ConvertFrom-Json -InputObject (Get-Content -LiteralPath $state -Raw)
    foreach ($saved in $savedProcesses) {
        $process = Get-Process -Id $saved.id -ErrorAction SilentlyContinue
        if (!$process -or $process.HasExited -or $process.Path -ne $saved.path -or
            "$($process.StartTime.ToUniversalTime().Ticks)" -ne $saved.started) { continue }
        $process.Kill()
        $process.WaitForExit()
        Write-Host "Stopped Little English Quest process $($saved.id)."
    }
    return
}
if ($LocalHttps) { $PublicOrigin = [uri]"https://127.0.0.1:$Port" }
if ($PublicOrigin.Scheme -ne 'https' -or $PublicOrigin.IdnHost -notmatch '^[a-zA-Z0-9.-]+$' -or
    $PublicOrigin.UserInfo -or $PublicOrigin.PathAndQuery -ne '/' -or $PublicOrigin.Fragment) {
    throw 'PublicOrigin must be an HTTPS origin such as https://quest.example.com without a path.'
}
if ($Port -eq $BackendPort) { throw 'Port and BackendPort must be different.' }
$listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
foreach ($candidate in @($Port, $BackendPort)) {
    if ($listeners.Port -contains $candidate) {
        throw "TCP port $candidate is busy. Stop the known owner or pass a different -Port or -BackendPort."
    }
}

if (!$DataDir -or ![IO.Path]::IsPathRooted($DataDir)) {
    throw 'Pass an absolute data directory using -DataDir or QUEST_DATA_DIR.'
}
if (!$BackendJar) { $BackendJar = Join-Path $repo 'backend/target/little-english-quest-1.0.0.jar' }
$web = Join-Path $repo 'frontend/dist'
if (!(Test-Path -LiteralPath $BackendJar -PathType Leaf) -or
    !(Test-Path -LiteralPath (Join-Path $web 'index.html') -PathType Leaf)) {
    throw 'Build the backend JAR and frontend/dist first. See docs/hosting-windows.md.'
}
$jar = (Resolve-Path -LiteralPath $BackendJar).Path
$caddyExe = (Get-Command $Caddy -CommandType Application | Select-Object -First 1).Source
$javaLauncher = (Get-Command java.exe -CommandType Application | Select-Object -First 1).Source
# Oracle's javapath shim can spawn another process. Track the real JVM.
$javaProperties = & {
    $ErrorActionPreference = 'Continue'
    & $javaLauncher -XshowSettings:properties -version 2>&1 | ForEach-Object { "$_" }
}
$javaHome = $javaProperties | Select-String '^\s*java\.home\s*=\s*(.+)$' | Select-Object -First 1
if (!$javaHome) { throw 'Could not locate the installed Java runtime.' }
$java = (Resolve-Path -LiteralPath (Join-Path $javaHome.Matches[0].Groups[1].Value.Trim() 'bin/java.exe')).Path
$config = Join-Path $PSScriptRoot 'Caddyfile'
New-Item -ItemType Directory -Path $DataDir, $logs -Force | Out-Null
Remove-Item -LiteralPath $stopFlag -ErrorAction SilentlyContinue

function Save-QuestProcesses($processes) {
    $records = @($processes | ForEach-Object {
        @{ id = $_.Process.Id; path = $_.Path; started = "$($_.Process.StartTime.ToUniversalTime().Ticks)" }
    })
    ConvertTo-Json -InputObject $records | Set-Content -LiteralPath "$state.tmp"
    Move-Item -LiteralPath "$state.tmp" -Destination $state -Force
}

$settings = @{
    QUEST_CADDY_SITE = $(if ($LocalHttps) { "https://127.0.0.1:$Port" } else { "http://:$Port" })
    QUEST_CADDY_STORAGE = (Join-Path $logs 'caddy-storage').Replace('\', '/')
    QUEST_CADDY_ACCESS_LOG = (Join-Path $logs 'caddy-access.log').Replace('\', '/')
    QUEST_WEB_ROOT = $web.Replace('\', '/')
    QUEST_BACKEND_PORT = "$BackendPort"
    QUEST_PUBLIC_ORIGIN = $PublicOrigin.GetLeftPart([UriPartial]::Authority)
    QUEST_DEV_TUNNEL_ORIGIN = $(if ($PublicOrigin.DnsSafeHost.EndsWith('.devtunnels.ms', [StringComparison]::OrdinalIgnoreCase)) { "http://localhost:$Port" } else { '' })
    QUEST_PUBLIC_AUTHORITY = $PublicOrigin.Authority
    QUEST_PUBLIC_PORT = "$($PublicOrigin.Port)"
    SERVER_PORT = "$BackendPort"
    SERVER_BIND_ADDRESS = '127.0.0.1'
    FORWARD_HEADERS_STRATEGY = 'framework'
    SESSION_COOKIE_SECURE = 'true'
    QUEST_DATA_DIR = $DataDir
}
$previous = @{}
$previousCode = $env:TEACHER_ACCESS_CODE
$backend = $null
$proxy = $null
try {
    foreach ($name in $settings.Keys) {
        $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, $settings[$name], 'Process')
    }
    & $caddyExe validate --config $config --adapter caddyfile
    if ($LASTEXITCODE -ne 0) { throw 'Caddy configuration is invalid.' }
    if ([string]::IsNullOrWhiteSpace($previousCode)) {
        $secret = Read-Host 'Teacher access code' -AsSecureString
        try { $env:TEACHER_ACCESS_CODE = [Net.NetworkCredential]::new('', $secret).Password }
        finally { $secret.Dispose() }
    }
    if ([string]::IsNullOrWhiteSpace($env:TEACHER_ACCESS_CODE)) { throw 'A teacher access code is required.' }
    try {
        $launch = @{
            FilePath = $java
            ArgumentList = @('-jar', ('"{0}"' -f $jar))
            WorkingDirectory = $repo
            WindowStyle = 'Hidden'
            PassThru = $true
            RedirectStandardOutput = (Join-Path $logs 'backend.log')
            RedirectStandardError = (Join-Path $logs 'backend-error.log')
        }
        $backend = Start-Process @launch
        $backendRecord = @{ Process = $backend; Path = $java }
        Save-QuestProcesses @($backendRecord)
    } finally {
        Remove-Item Env:TEACHER_ACCESS_CODE -ErrorAction SilentlyContinue
    }

    $ready = $false
    for ($attempt = 0; $attempt -lt 30 -and !$backend.HasExited; $attempt++) {
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$BackendPort/api/teacher-settings" -TimeoutSec 2
        } catch {
            Start-Sleep -Seconds 1
            continue
        }
        if (!$health.requiresAccessCode) { throw 'The backend started without teacher-code protection.' }
        $ready = $true
        break
    }
    if (!$ready) { throw "Backend failed to start on port $BackendPort. See logs in $logs." }
    $launch = @{
        FilePath = $caddyExe
        ArgumentList = @('run', '--config', ('"{0}"' -f $config), '--adapter', 'caddyfile')
        WorkingDirectory = $repo
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = (Join-Path $logs 'caddy.log')
        RedirectStandardError = (Join-Path $logs 'caddy-error.log')
    }
    $proxy = Start-Process @launch
    Save-QuestProcesses @(@{ Process = $proxy; Path = $caddyExe }, $backendRecord)
    Write-Host "Web port: $Port | HTTPS origin: $PublicOrigin"
    Write-Host "Leave this window open. To stop, run Start-Quest.ps1 -Stop -BackendPort $BackendPort in another shell."
    while (!$proxy.HasExited -and !$backend.HasExited) { Start-Sleep -Milliseconds 500 }
    if (!(Test-Path -LiteralPath $stopFlag)) {
        throw "A hosting process stopped. See logs in $logs."
    }
} finally {
    foreach ($process in @($proxy, $backend)) {
        if ($process -and !$process.HasExited) {
            $process.Kill()
            $process.WaitForExit()
        }
    }
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
    [Environment]::SetEnvironmentVariable('TEACHER_ACCESS_CODE', $previousCode, 'Process')
}
