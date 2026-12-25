# Read-only check of the Google Drive calls Meyu needs to back up, unlock and recover.
# It never uploads, changes or deletes anything, and never prints credentials or account details.
param(
    [string] $Api = 'https://www.googleapis.com',
    [string] $TokenUrl = 'https://oauth2.googleapis.com/token'
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Read-Setting([string] $Name) {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if (-not $value) {
        $value = [Net.NetworkCredential]::new('', (Read-Host "$Name (hidden)" -AsSecureString)).Password
    }
    $value.Trim()
}

function Invoke-Check([string] $Label, [hashtable] $Request) {
    try {
        $answer = Invoke-RestMethod @Request -TimeoutSec 45
        Write-Host ("OK    {0}" -f $Label)
        return $answer
    } catch {
        $failure = $_
        $status = 'no response'
        $reason = 'none'
        if ($failure.Exception.Response) { $status = [int] $failure.Exception.Response.StatusCode }
        try {
            $text = if ($failure.ErrorDetails) { $failure.ErrorDetails.Message } else { '' }
            if (-not $text) {
                # Windows PowerShell 5.1 leaves the error body in the response stream.
                $stream = $failure.Exception.Response.GetResponseStream()
                if ($stream.CanSeek) { $stream.Position = 0 }
                $text = [IO.StreamReader]::new($stream).ReadToEnd()
            }
            $body = $text | ConvertFrom-Json
            if ($body.error -is [string]) { $reason = $body.error }
            elseif ($body.error.errors) { $reason = $body.error.errors[0].reason }
            elseif ($body.error.status) { $reason = $body.error.status }
        } catch { }
        if ($reason -notmatch '^[A-Za-z0-9_.-]{1,64}$') { $reason = 'none' }
        Write-Host ("FAIL  {0}: HTTP {1}, reason {2}" -f $Label, $status, $reason)
        return $null
    }
}

$form = @{
    grant_type = 'refresh_token'
    client_id = Read-Setting 'GOOGLE_DRIVE_CLIENT_ID'
    client_secret = Read-Setting 'GOOGLE_DRIVE_CLIENT_SECRET'
    refresh_token = Read-Setting 'GOOGLE_DRIVE_REFRESH_TOKEN'
}
$token = Invoke-Check 'refresh token' @{ Uri = $TokenUrl; Method = 'Post'; Body = $form }
if (-not $token) { return }
$headers = @{ Authorization = "Bearer $($token.access_token)" }
$files = "$Api/drive/v3/files"
function Get-Query([string] $Query, [string] $Fields) {
    "$files`?spaces=drive&pageSize=100&q=$([Uri]::EscapeDataString($Query))&fields=$([Uri]::EscapeDataString($Fields))"
}

$quota = Invoke-Check 'storage quota' @{ Uri = "$Api/drive/v3/about?fields=storageQuota"; Headers = $headers }
if ($quota -and $quota.storageQuota.limit) {
    Write-Host ("      free: {0:N0} MB" -f (([long] $quota.storageQuota.limit - [long] $quota.storageQuota.usage) / 1MB))
}
$null = Invoke-Check 'generate file id' @{ Uri = "$files/generateIds?count=1&space=drive&type=files"; Headers = $headers }

$folderQuery = "trashed = false and 'me' in owners and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='meyuResource' and value='deployment-folder-v1' }"
$folders = Invoke-Check 'find Meyu-auto-backup' @{ Uri = (Get-Query $folderQuery 'files(id)'); Headers = $headers }
if (-not $folders) { return }
Write-Host ("      folders found: {0} (Meyu expects 1, or 0 before the first automatic backup)" -f @($folders.files).Count)
foreach ($folder in @($folders.files)) {
    foreach ($tag in 'deployment-archive-v1', 'shutdown-archive-v1') {
        $query = "'$($folder.id)' in parents and trashed = false and mimeType = 'application/zip' and appProperties has { key='meyuResource' and value='$tag' }"
        $list = Invoke-Check "list $tag" @{ Uri = (Get-Query $query 'files(createdTime,size,appProperties)'); Headers = $headers }
        foreach ($item in @($list.files | Where-Object { $_ } | Sort-Object createdTime -Descending)) {
            $props = $item.appProperties
            $state = if ($props.deploymentState) { $props.deploymentState } else { $props.shutdownState }
            Write-Host ("      {0}  {1:N1} MB  {2}  source {3}  target {4}" -f $item.createdTime, ([long] $item.size / 1MB), $state,
                "$($props.sourceCommit)".PadRight(8).Substring(0, 8), "$($props.targetCommit)".PadRight(8).Substring(0, 8))
        }
    }
}
