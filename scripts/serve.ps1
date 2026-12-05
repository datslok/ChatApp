# Runs the chat for real (the Cloudflare Tunnel connects to it, see docs/guides/hosting.md, "Host your own").
# For development, use start.ps1 instead.
#
# Run it from the project folder with:   .\scripts\serve.ps1
# Stop it with Ctrl+C.
#
# On the server PC, a scheduled task starts it at boot (see scripts\server\install.ps1), with
# -LogFile data\logs\chat.log: then there's no window, and everything it prints goes to that file.

param([string]$LogFile)

# Work from the project folder (one up from scripts\), wherever it was started from.
Set-Location (Split-Path $PSScriptRoot)

# Refuse to start without settings, or with sign-ups open to anyone (REQUIRE_INVITE=0 is only for
# development), so the real site is never accidentally open to everyone.
if (-not (Test-Path data\.env)) {
    Write-Host "No settings yet. Copy data\.env.example to data\.env and fill it in (docs/guides/hosting.md, Host your own)."
    exit 1
}
if (Select-String -Path data\.env -Pattern '^REQUIRE_INVITE=0' -Quiet) {
    Write-Host "REQUIRE_INVITE=0 in data\.env would let anyone make an account. Remove that line."
    exit 1
}

# The Python to use: the server PC's .venv (scripts\server\install.ps1 makes it), or else the "chatapp"
# conda environment (this development PC).
if (Test-Path .venv\Scripts\python.exe) {
    $python = (Resolve-Path .venv\Scripts\python.exe).Path
} else {
    conda activate chatapp
    $python = "python"
}

# --host 127.0.0.1: only programs on this PC (like the tunnel) can connect, not other devices.
# --env-file data\.env:  load the settings (SECURE_COOKIES, the keys, ...) from the .env file. (Without
# DATA_DIR in it, the chat keeps its data in data\, beside it: chatapp/config.py.)
# No --reload: that's only for development.
# -u: our prints go into the log at once (otherwise Python keeps them in a buffer until it has 8 KB).
$arguments = "-u -m uvicorn server:app --host 127.0.0.1 --port 8000 --env-file data\.env"

if (-not $LogFile) {
    & $python $arguments.Split(" ")
    exit $LASTEXITCODE
}

# With a log file: keep the previous run's log, then run with everything going into the file.
# (uvicorn writes its log lines to "standard error", our prints go to "standard output".)
New-Item -ItemType Directory (Split-Path $LogFile) -Force | Out-Null
if (Test-Path $LogFile) { Move-Item $LogFile ($LogFile -replace '\.log$', '.previous.log') -Force }
$process = Start-Process $python -ArgumentList $arguments -NoNewWindow -Wait -PassThru `
    -RedirectStandardError $LogFile -RedirectStandardOutput ($LogFile -replace '\.log$', '.out.log')
exit $process.ExitCode  # not 0 = it crashed: the scheduled task then starts it again
