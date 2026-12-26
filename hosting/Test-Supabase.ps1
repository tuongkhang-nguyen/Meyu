# Checks the Supabase settings from this computer before they go to Render.
# Starts Meyu with an empty temporary folder, waits until it has loaded the project, then stops it.
# It creates the meyu_runtime tables when they are missing. It does not change saved lessons or images.
param([int] $Port = 18099)
$ErrorActionPreference = 'Stop'
$jar = Join-Path $PSScriptRoot '..\backend\target\little-english-quest-1.0.0.jar'
if (-not (Test-Path $jar)) { throw 'Build the backend first: cd backend; .\mvnw.cmd -DskipTests package' }

function Read-Setting([string] $Name, [bool] $Hidden) {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if (-not $value) {
        if ($Hidden) { $value = [Net.NetworkCredential]::new('', (Read-Host "$Name (hidden)" -AsSecureString)).Password }
        else { $value = Read-Host $Name }
    }
    $value.Trim()
}

$folder = New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "meyu-supabase-$([guid]::NewGuid())")
$log = Join-Path $folder 'meyu.log'
$values = @{
    SUPABASE_DB_URL = Read-Setting 'SUPABASE_DB_URL' $false
    SUPABASE_DB_PASSWORD = Read-Setting 'SUPABASE_DB_PASSWORD' $true
    SUPABASE_URL = Read-Setting 'SUPABASE_URL' $false
    SUPABASE_SECRET_KEY = Read-Setting 'SUPABASE_SECRET_KEY' $true
    QUEST_SUPABASE_ENABLED = 'true'
    QUEST_DATA_DIR = (New-Item -ItemType Directory (Join-Path $folder 'data')).FullName
    PORT = "$Port"
}
$previous = @{}
$process = $null
try {
    foreach ($name in $values.Keys) {
        $previous[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $values[$name])
    }
    $process = Start-Process java -ArgumentList '-jar', "`"$jar`"" -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $log -RedirectStandardError (Join-Path $folder 'error.log')
    $result = $null
    for ($i = 0; $i -lt 90 -and -not $result; $i++) {
        Start-Sleep 1
        $result = Select-String -Path $log -Pattern 'SUPABASE_LOADED.*|STARTUP_DATABASE_FAILED.*|Supabase is enabled but not configured.*' |
            Select-Object -First 1
        if ($process.HasExited -and -not $result) { break }
    }
    if ($result -and $result.Matches[0].Value -like 'SUPABASE_LOADED*') { Write-Host "OK    $($result.Matches[0].Value)" }
    elseif ($result) { Write-Host "FAIL  $($result.Matches[0].Value)" }
    else { Write-Host 'FAIL  Meyu did not start. Check that Java 21 is installed and the port is free.' }
} finally {
    # The java command can be a launcher with the real server as its child.
    if ($process -and -not $process.HasExited) { $null = taskkill /PID $process.Id /T /F; $process.WaitForExit(); Start-Sleep 1 }
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name]) }
    Remove-Item -Recurse -Force $folder
}
