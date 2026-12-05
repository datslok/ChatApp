# From the development PC: sends the phone app's JavaScript to the phones, without a new APK. Most
# changes are only JavaScript (mobile\App.js, mobile\src\). At the end the chat restarts (deploy.ps1, like
# release-upload.ps1): every open app reconnects, finds the new bundle and switches to it as soon as
# nothing would be lost (mobile\src\liveUpdates.js); closed ones get it when they start. See docs/guides/phone-app.md,
# "Releasing the phone app".
#
#   .\scripts\app-update.ps1
#   .\scripts\app-update.ps1 -ViaGitHub   away from home: the bundle goes through GitHub
#                                         (scripts\send-to-server.ps1)
#
# New JavaScript only goes to phones whose native code it was made for: their APK's version (the
# "runtime version"). So if anything native changed since the last APK (mobile\modules\, mobile\plugins\,
# mobile\app.json, the packages), this stops: release an APK instead (scripts\app-release.ps1). And if
# nothing in mobile\ changed since that APK, or since the last update it sent, there's no update to make:
# it only deploys.
#
# 1. Exports the bundle (npx expo export), 2. turns it into an update (tools\make_app_update.py: the
# files in dev\releases\app-assets\, a manifest in dev\releases\app-updates\<version>\), 3. copies those to the
# server, the manifest last, 4. deletes old updates here and there (tools\prune_app_updates.py).

param([switch]$ViaGitHub)

$ServerFolder = "C:/ChatApp"  # where the code is on the server PC (scp prefers / in paths)
$root = Split-Path $PSScriptRoot
Set-Location $root

if (-not (Test-Path dev\releases\android.json)) { Write-Host "No APK released from this PC yet (dev\releases\android.json): run scripts\app-release.ps1 first."; exit 1 }
$latest = Get-Content dev\releases\android.json -Raw | ConvertFrom-Json
$version = (node -e "console.log(require('./mobile/app.json').expo.version)")
if ($version -ne $latest.version) { Write-Host "app.json says $version, the last APK is $($latest.version): run scripts\app-release.ps1."; exit 1 }

# What goes out should be what's in git (and nothing native may have changed since that APK).
if (git status --porcelain mobile) { Write-Host "mobile\ has uncommitted changes: commit them first."; exit 1 }
$native = git diff --name-only $latest.commit HEAD -- mobile/modules mobile/plugins mobile/app.json mobile/package.json mobile/package-lock.json
if ($native) {
    Write-Host "Native code changed since the APK of version $($latest.version):"
    $native | ForEach-Object { Write-Host "  $_" }
    Write-Host "Phones with that APK can't run this JavaScript: release an APK instead (scripts\app-release.ps1)."
    exit 1
}

# Nothing of the phone app changed since that APK: its own bundle is what an update would be. No update
# then (one identical to the APK's bundle made phones reload in a loop, 2026-11-23: see
# docs/notes/phone-app.md, "Live updates"), only the deploy, so the server's changes still go live.
if (-not (git diff --name-only $latest.commit HEAD -- mobile)) {
    Write-Host "Nothing in mobile\ changed since the APK of version $($latest.version): phones already have this JavaScript. No update, only deploying."
    & .\scripts\deploy.ps1
    exit $LASTEXITCODE
}

# 1. Export: the bundle as release builds have it, with its pictures and sounds.
$export = Join-Path $env:TEMP ("chatapp-update-" + [guid]::NewGuid())
Push-Location mobile
npx expo export --platform android --output-dir $export
$exported = $LASTEXITCODE -eq 0
Pop-Location
if (-not $exported) { Write-Host "Exporting failed (see above)."; exit 1 }

# 2. The update. (Only Python's standard library: the chatapp conda environment's Python if conda is
# there, as in a PowerShell that start.ps1 works in, else whichever python there is.)
$global:LASTEXITCODE = 1
if (Get-Command conda -ErrorAction SilentlyContinue) {
    $output = conda run -n chatapp python tools\make_app_update.py $export $version dev\releases
} else {
    $output = python tools\make_app_update.py $export $version dev\releases
}
Remove-Item $export -Recurse -Force
if ($LASTEXITCODE -ne 0) { Write-Host "Making the update failed: $output"; exit 1 }
Write-Host $output
# The same JavaScript as the newest update (already sent out): nothing to upload, only the deploy.
if ("$output" -like "*No new update*") {
    & .\scripts\deploy.ps1
    exit $LASTEXITCODE
}
$manifest = Get-ChildItem "dev\releases\app-updates\$version" -Filter *.json | Sort-Object Name | Select-Object -Last 1
if (-not $manifest) { Write-Host "No update was made (see above)."; exit 1 }
$files = (Get-Content $manifest.FullName -Raw | ConvertFrom-Json)
$names = @($files.launchAsset.file) + @($files.assets | ForEach-Object { $_.file })

# 3. Upload: its files first, the manifest last (a phone asking meanwhile never gets a missing file).
ssh chatserver "New-Item -ItemType Directory -Force $ServerFolder/data/releases/app-assets, $ServerFolder/data/releases/app-updates/$version | Out-Null"
. .\scripts\send-to-server.ps1
$sent = Send-ToServer ($names | ForEach-Object { "dev\releases\app-assets\$_" }) "$ServerFolder/data/releases/app-assets" -ViaGitHub:$ViaGitHub
if (-not $sent) { Write-Host "Copying the files failed (see above)."; exit 1 }
scp $manifest.FullName "chatserver:$ServerFolder/data/releases/app-updates/$version/"
if ($LASTEXITCODE -ne 0) { Write-Host "Copying the manifest failed (see above)."; exit 1 }

Write-Host "Restarting the chat, so the open apps reconnect and switch to it..."
& .\scripts\deploy.ps1
if ($LASTEXITCODE -ne 0) { Write-Host "The restart failed (see above): open apps switch when they reconnect or come back on screen."; exit 1 }

# 4. Old updates out (the newest 3 per version stay), here and on the server (whose copy of the tool
# came with the deploy just now), so releases\ doesn't grow by ~6 MB each time.
if (Get-Command conda -ErrorAction SilentlyContinue) {
    conda run -n chatapp python tools\prune_app_updates.py dev\releases
} else {
    python tools\prune_app_updates.py dev\releases
}
ssh chatserver "cd $ServerFolder; .venv\Scripts\python.exe tools\prune_app_updates.py data\releases"
Write-Host "Done: open apps with version $version switch to it as soon as they safely can, the others when they start." -ForegroundColor Green
