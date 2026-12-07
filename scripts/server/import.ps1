# Unpacks chatapp-data.zip (made by scripts\server\export.ps1 on the old PC) into the data folder: chat.db,
# uploads/, releases/, seasonal/, .env, firebase-key.json and chattus-reminders.json, in data\. Run it on
# the new PC, before scripts\server\install.ps1:
#
#   .\scripts\server\import.ps1                       (chatapp-data.zip in the project folder)
#   .\scripts\server\import.ps1 D:\chatapp-data.zip   (somewhere else, like a USB stick)
#
# It refuses to overwrite an existing chat.db (that could be a live chat's messages), unless you
# add -Force.

param(
    [string]$Zip = (Join-Path (Split-Path (Split-Path $PSScriptRoot)) "chatapp-data.zip"),
    [switch]$Force
)

$Zip = [IO.Path]::GetFullPath($Zip)  # (before moving into data\, so a relative path still finds it)
$root = Split-Path (Split-Path $PSScriptRoot)  # the project folder: two up from scripts\server\
$data = Join-Path $root "data"
New-Item -ItemType Directory $data -Force | Out-Null
Set-Location $data

if (-not (Test-Path $Zip)) {
    Write-Host "Can't find $Zip. Make it with .\scripts\server\export.ps1 on the old PC first."
    exit 1
}
if ((Test-Path chat.db) -and -not $Force) {
    Write-Host "There's already a data\chat.db. To replace it with the one in the zip, run:"
    Write-Host "  .\scripts\server\import.ps1 $Zip -Force"
    exit 1
}

Write-Host "Unpacking $Zip..."
Expand-Archive -Path $Zip -DestinationPath $data -Force
foreach ($item in "chat.db", "uploads", "releases", "seasonal", ".env", "firebase-key.json", "chattus-reminders.json") {
    $found = if (Test-Path $item) { "ok" } else { "MISSING" }
    Write-Host "  $item : $found"
}
Write-Host ""
Write-Host "Done. Delete the zip (and the copy on the USB stick): it holds your secrets."
Write-Host "Next: .\scripts\server\install.ps1 (as administrator), if you haven't yet."
