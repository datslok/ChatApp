# From the development PC, after building a new desktop app release (CLAUDE.md, "Releasing a new
# version of the desktop app"): copies it from dev\releases\ into the server PC's data\releases\, where
# the apps look for updates.
#
#   .\scripts\release-upload.ps1
#   .\scripts\release-upload.ps1 -ViaGitHub   away from home: the installer goes through GitHub
#                                             (scripts\send-to-server.ps1)
#
# It copies what dev\releases\latest.json points to (the installer and its .sig), then latest.json
# itself, last: so an app that checks in the meantime never sees a version whose installer isn't
# there yet. Uses SSH's file copy (scp), set up once with scripts\server-connect.ps1. Then it deletes
# the older versions, there and in this PC's dev\releases\.
#
# Then it restarts the chat (with scripts\deploy.ps1, so newly pushed code goes along): every open
# app reconnects, looks for an update and installs it (someone in a call: once they leave it).

param([switch]$ViaGitHub)

$ServerFolder = "C:/ChatApp"  # where the code is on the server PC (scp prefers / in paths)
$ServerReleases = "$ServerFolder/data/releases"  # what the server serves at /releases/
$releases = "dev\releases"  # this PC's copy (git-ignored)

Set-Location (Split-Path $PSScriptRoot)  # the project folder: one up from scripts\

$latest = Get-Content "$releases\latest.json" -Raw | ConvertFrom-Json
$installer = Split-Path $latest.platforms."windows-x86_64".url -Leaf  # "ChatApp_0.1.8_x64-setup.exe"
foreach ($file in "$releases\$installer", "$releases\$installer.sig") {
    if (-not (Test-Path $file)) { Write-Host "Missing: $file (did the build and copy steps finish?)"; exit 1 }
}

Write-Host "Version $($latest.version): copying $installer and its .sig..."
. .\scripts\send-to-server.ps1
if (-not (Send-ToServer "$releases\$installer", "$releases\$installer.sig" $ServerReleases -ViaGitHub:$ViaGitHub)) { Write-Host "Copying failed (see above)."; exit 1 }

Write-Host "Copying latest.json..."
scp "$releases\latest.json" "chatserver:$ServerReleases/"
if ($LASTEXITCODE -ne 0) { Write-Host "Copying latest.json failed (see above)."; exit 1 }

# Only the newest version is needed (apps only ever update upwards), so the older installers go,
# on the server and here. Only now, after latest.json: until then, apps could still be sent to the
# old one. (The server's nightly backup keeps every version in E:\ChatApp-backups\releases.)
# The command runs in the server's PowerShell; KEEP becomes the new installer's name. Single quotes
# only inside it: double quotes don't survive the trip through ssh from Windows PowerShell.
Write-Host "Removing older versions..."
$cleanup = "Get-ChildItem $ServerReleases -File -Filter 'ChatApp_*' | Where-Object { `$_.Name -notin 'KEEP', 'KEEP.sig' } | Remove-Item -Verbose"
ssh chatserver $cleanup.Replace("KEEP", $installer)
Get-ChildItem $releases -File -Filter "ChatApp_*" | Where-Object { $_.Name -notin $installer, "$installer.sig" } | Remove-Item

Write-Host "Restarting the chat, so the open apps reconnect and update..."
& .\scripts\deploy.ps1
if ($LASTEXITCODE -ne 0) { Write-Host "The restart failed (see above): the apps update at their next start or reconnect."; exit 1 }

Write-Host "Done: the open apps install version $($latest.version) now (or after their call), the others when they start." -ForegroundColor Green
