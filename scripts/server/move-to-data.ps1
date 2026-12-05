# Moves a server from the layout before December 2026 (chat.db, uploads\, .env, ... beside the code) to the
# one in docs/notes/operations.md, "The folders": the chat's data in data\, LiveKit and llama in external\.
# Once, on the server PC, in PowerShell as administrator (an SSH window of your own works), after git pull:
#
#   cd C:\ChatApp; git pull; .\scripts\server\move-to-data.ps1
#
# It asks for your Windows password: the scheduled tasks run as you, so Windows wants it to change them
# (as install.ps1 did). The order keeps the chat safe:
#
#   1. The tasks are pointed at scripts\*.ps1 and data\logs\ first. A wrong password stops it here, with
#      nothing moved and the chat still running.
#   2. The chat, voice, AI and bot are stopped, and everything moves. .env goes last: every script refuses to
#      start without data\.env, so a task's 5-minute restart in the middle can't start a chat on an empty database.
#   3. LiveKit's firewall rules follow its new path, and the tasks that were on start again.
#
# Safe to run again: whatever is already in place is skipped.

$ErrorActionPreference = "Stop"
$root = Split-Path (Split-Path $PSScriptRoot)  # the project folder: two up from scripts\server\
Set-Location $root

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "Please run this in PowerShell as administrator."
    exit 1
}
if (-not (Test-Path scripts\serve.ps1)) {
    Write-Host "The new scripts aren't here yet: run git pull first."
    exit 1
}

# The four tasks that run a launcher (the backup task already runs scripts\server\backup.ps1).
$tasks = @(
    @{ Name = "ChatApp"; Script = "serve.ps1"; Log = "chat.log" },
    @{ Name = "ChatApp voice"; Script = "voice.ps1"; Log = "voice.log" },
    @{ Name = "ChatApp AI"; Script = "llama.ps1"; Log = "ai.log" },
    @{ Name = "ChatApp bot"; Script = "chattus.ps1"; Log = "bot.log" }
) | Where-Object { Get-ScheduledTask -TaskName $_.Name -ErrorAction SilentlyContinue }

# --- 1. The tasks: the new paths (they take effect at each task's next start)
Write-Host "== 1. Pointing the tasks at the new paths" -ForegroundColor Cyan
$userName = [Security.Principal.WindowsIdentity]::GetCurrent().Name  # (as install.ps1: not $env:USERDOMAIN)
$password = Read-Host "Your Windows password for $userName" -AsSecureString
$plain = (New-Object System.Management.Automation.PSCredential($userName, $password)).GetNetworkCredential().Password
foreach ($task in $tasks) {
    $wasEnabled = (Get-ScheduledTask -TaskName $task.Name).State -ne "Disabled"
    $arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$root\scripts\$($task.Script)`" " +
                 "-LogFile `"$root\data\logs\$($task.Log)`""
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arguments -WorkingDirectory $root
    Set-ScheduledTask -TaskName $task.Name -Action $action -User $userName -Password $plain | Out-Null
    # (Changing a task can switch it on: one that was off, like an unused "ChatApp AI", stays off.)
    if (-not $wasEnabled) { Disable-ScheduledTask -TaskName $task.Name | Out-Null }
    $task.Enabled = $wasEnabled
    Write-Host "  $($task.Name): scripts\$($task.Script), log in data\logs\$($task.Log)"
}
$plain = $null

# --- 2. Stop everything, then move
Write-Host "== 2. Stopping the chat, voice, AI and bot, and moving" -ForegroundColor Cyan
foreach ($task in $tasks) { Stop-ScheduledTask -TaskName $task.Name }
# Stopping a task ends its PowerShell, but not always the program it started (as in update.ps1): those too,
# only the ones running from this folder.
Get-CimInstance Win32_Process -Filter "Name = 'python.exe' OR Name = 'livekit-server.exe' OR Name = 'llama-server.exe'" |
    Where-Object { $_.ExecutablePath -like "$root*" -or $_.CommandLine -match "uvicorn server:app --host 127.0.0.1 --port 8000|chattus\.py" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 3  # (Windows lets go of the files a moment after)

function Move-Into($items, $folder) {
    New-Item -ItemType Directory $folder -Force | Out-Null
    foreach ($item in $items) {
        if (-not (Test-Path $item)) { continue }
        $target = Join-Path $folder (Split-Path $item -Leaf)
        if (Test-Path $target) { throw "Both $item and $target exist: move one by hand, then run this again." }
        Move-Item $item $folder
        Write-Host "  $item -> $folder\"
    }
}
# The database with SQLite's -wal and -shm files, older copies (*.db), and everything else the chat keeps.
# (@(): always a list. One name alone would be a string, and + would glue the next name onto it.)
$databases = @(Get-ChildItem -File -Name | Where-Object { $_ -match '\.db(-wal|-shm)?$' })
Move-Into ($databases + @("uploads", "releases", "seasonal", "logs", "firebase-key.json", "chattus-emoji.json",
                          "chattus-reminders.json", "chatapp-data.zip")) "data"
Move-Into "livekit", "llama" "external"
Move-Into ".env" "data"  # last: from here on the scripts can start

# --- 3. Firewall and starting again
Write-Host "== 3. LiveKit's firewall rules, and starting" -ForegroundColor Cyan
$livekitExe = Join-Path $root "external\livekit\livekit-server.exe"
Get-NetFirewallRule -DisplayName "LiveKit voice*" -ErrorAction SilentlyContinue | ForEach-Object {
    $_ | Get-NetFirewallApplicationFilter | Set-NetFirewallApplicationFilter -Program $livekitExe
    Write-Host "  $($_.DisplayName): only $livekitExe"
}
foreach ($task in $tasks | Where-Object { $_.Enabled }) {
    Start-ScheduledTask -TaskName $task.Name
    Write-Host "  Started '$($task.Name)'."
}

# Is the chat back? (Like update.ps1: once port 8000 listens again.)
$running = $false
for ($second = 0; $second -lt 30 -and -not $running; $second++) {
    Start-Sleep -Seconds 1
    $running = [bool](Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue)
}
if ($running) {
    Write-Host "Done: the chat runs from data\." -ForegroundColor Green
} else {
    Write-Host "The chat isn't running after 30 seconds: look in data\logs\chat.log." -ForegroundColor Yellow
}
