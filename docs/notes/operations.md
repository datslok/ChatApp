# Running and operating the server

Covers: `scripts/`, `tools/copy_db.py`, `data/.env.example`, `dev/`, `.gitignore`, `.gitattributes`

The scripts for running the chat in development and for real, setting up and moving the server PC,
backups, deploying from the development PC, the `.env` files, and which folder holds what. The step-by-step
manual for all of this is in the guides (docs/guides/).

## The roadmap

`ROADMAP.md` holds the milestones, ticked off as they're done.

## The folders

Everything git holds is code or docs; everything it doesn't is in one of three ignored folders. One rule
instead of a list: a new file the server makes goes in its data folder, so the root never fills up again.

| Folder | Holds | In git |
|--------|-------|--------|
| `data/` | the real chat's data: `chat.db`, `uploads/`, `releases/`, `seasonal/`, `.env`, `firebase-key.json`, the bot's `chattus-*.json`, `logs/` | only `data/.env.example` |
| `dev/` | the same for development (`chat.db`, `uploads/`, ...), plus `secrets.env`, `chattus.env` and your own test videos (`videos/`) | `settings.env` and the templates |
| `external/` | downloaded programs: `livekit/`, and on the server `llama/` (its model is several GB) | no |

**One setting picks the data folder:** `DATA_DIR` (chatapp/config.py), `data` unless set. `dev/settings.env`
sets `DATA_DIR=dev`, and the tests and `tools/make_screenshot.py` set a temporary folder. Every path the server
uses is built from it (`DATABASE_FILE`, `UPLOAD_DIR`, `RELEASES_DIR`, `SEASONAL_DIR`, `FIREBASE_KEY_FILE`), so
forgetting a setting can never mix test messages into the real chat. The bot keeps his files beside his env
file: `data/` for the real one, `dev/` with `chattus.ps1 -Dev`.

**Programs aren't data:** `external/` is apart from `data/` so the backups and the export zip copy what can't be
downloaded again, and not llama's model.

**The launchers are in `scripts/`:** `serve.ps1`, `voice.ps1`, `llama.ps1`, `chattus.ps1` and `livekit.yaml`. Each
works from the project folder, one up, wherever it's started from. The root keeps only what's typed daily:
`setup.ps1`, `start.ps1`, `test.ps1`.

**Why (2026-12-05):** the root had 40 entries, 13 of them ignored files the server made beside the code, because
it runs from its checkout. Caracal and ClowderOS keep the same split: `src/` beside ignored `build/` and
`external/`.

### Moving an older server

`scripts\server\move-to-data.ps1`, once, after `git pull`, as administrator in a window of your own: the
scheduled tasks run as the user with a stored password, and Windows wants it again to change their paths. Its
order keeps the chat safe:

- **The tasks first:** each is pointed at `scripts\*.ps1` and `data\logs\`. A wrong password stops it there, with
  nothing moved and the chat still running. A task that was off (an unused "ChatApp AI") stays off.
- **Then stop and move:** every `.db` (with SQLite's `-wal` and `-shm`), the folders and files above, and
  `livekit\`, `llama\` into `external\`. `.env` goes last: every launcher refuses to start without `data\.env`,
  so a task's 5-minute restart during the move can't start a chat on an empty database.
- **Then the firewall:** LiveKit's two rules follow its new path, and the tasks that were on start again.

Run again, it skips what's done. It wasn't delivered by `deploy.ps1`: PowerShell reads a whole script before
running it, so the old `update.ps1` would have pulled the new code and then restarted the tasks at paths that no
longer exist. `update.ps1` now stops with a message, the chat untouched, while `chat.db` is still beside the code.

## Running it

| Script | What it does |
|--------|--------------|
| `setup.ps1` | Creates the `chatapp` conda environment and installs `requirements.txt`. |
| `start.ps1` | Activates the environment and starts the server with auto-reload (development, `dev/settings.env`). |
| `scripts\serve.ps1` | Runs the real site for chat.datslok.no: no reload, localhost only, settings from `data\.env`. |
| `scripts\voice.ps1` | Runs LiveKit, for voice (see [voice.md](voice.md)). |

`serve.ps1` uses `.venv` if there is one (the server PC), else the conda environment. `-LogFile` (used by the
scheduled tasks) writes everything to a log instead of the window (uvicorn's requests and our prints, unbuffered
with `python -u`, go to `.out.log` beside it); `voice.ps1` has the same option.

## Setting up and moving the server

The guides cover this in "Host your own" and "Moving to another PC".

| Script | Where | What it does |
|--------|-------|--------------|
| `scripts\server\export.ps1` | old PC | Makes `chatapp-data.zip` from `data\`: chat.db, uploads/, releases/, seasonal/, .env, the Firebase key, Chattus's reminders. |
| `scripts\server\import.ps1` | new PC | Unpacks that zip into `data\` (an older zip too: same contents at its top). |
| `scripts\server\install.ps1` | new PC, as admin | Sets everything up (below). |
| `scripts\server\update.ps1` | server | git pull, packages, restart the chat; `-Voice` also restarts LiveKit. |
| `scripts\server\move-to-data.ps1` | server, once | Moves an older server's files into `data\` and `external\` (above). |
| `tools/copy_db.py` | anywhere | Makes a safe copy of a live database (SQLite's backup function). |

`scripts\server\install.ps1` installs and sets up:

- Python + `.venv`;
- LiveKit, in `external\livekit\`;
- the cloudflared service;
- the firewall;
- power settings;
- the scheduled tasks "ChatApp" and "ChatApp voice", at boot and every 5 minutes if not running;
- Task Scheduler's history (turned on);
- logs in `data\logs\`.

## Backups

On the server PC, `scripts/server/backup.ps1` runs as the scheduled task "ChatApp backup" at 04:00 (set up by
install.ps1 step 8). It copies from `data\` into `E:\ChatApp-backups`, on the server PC's second disk, in the
same layout as before the data folder:

- a dated `chat.db` + `.env`, `firebase-key.json` and `chattus-reminders.json` (the last 30 days);
- all of `uploads/`, `releases/` and `seasonal/` (robocopy, nothing deleted).

Its log is `data/logs/backup.log`.

On the development PC, `scripts/backup-fetch.ps1` (task "ChatApp backup fetch", 05:00, set up with `-Install`)
copies the newest one to `~\ChatApp-backups` over SSH.

Restoring is described in the guides, "Backups".

## From the development PC

First run `scripts\server-connect.ps1` once: it makes an SSH key and adds the name `chatserver` to
`~/.ssh/config`. Then:

| Script | What it does |
|--------|--------------|
| `scripts\deploy.ps1` | Pushes if needed and runs `scripts\server\update.ps1` on the server over SSH. |
| `scripts\release-upload.ps1` | Copies a new desktop app release from `dev\releases\` into the server's `data\releases\` and runs deploy.ps1. |
| `scripts\set-server-secret.ps1 NAME` | Changes one existing value in the server's `data\.env`. |
| `scripts\usage.ps1` | Shows the space used on the server. Only reads. |

### release-upload.ps1

After copying the release, it deletes the older installers there and locally (only the one latest.json names
stays), and then runs deploy.ps1: the restart makes open apps reconnect and update. See
[desktop-app.md](desktop-app.md).

### set-server-secret.ps1

- It asks for the value with Read-Host -AsSecureString.
- The value goes in through ssh's stdin, never a command line; the server part runs as -EncodedCommand.
- It drops Windows PowerShell's piped BOM.
- Then it restarts "ChatApp" and "ChatApp bot".

**The user runs it, so keys never pass through me** (Claude).

### usage.ps1

It runs `scripts\server\usage.ps1`, which shows what's in `data\`: the database, uploads by kind, releases,
logs, leftover .db/.zip files; then backups and free disk.

### SSH

The server PC's SSH server (step 7 of scripts\server\install.ps1) only accepts the home network.

## The .env files

- `data/.env.example` is the template for `data/.env` (SECURE_COOKIES, the keys). `.env` itself is never committed.
- The git-ignored development files have templates beside them in `dev/`:
  - `secrets.env.example` (GIPHY_API_KEY for start.ps1);
  - `chattus.env.example` (`scripts\chattus.ps1 -Dev`; see [chattus.md](chattus.md)).
- `dev/settings.env` has no secrets, so it's committed as it is (see [server.md](server.md#the-data-folders)).
- **The ignore rules:** `/data/*` and `/dev/*` with the templates let back in, and `.env`, `*.env`, `*.db` and
  `firebase-key.json` refused anywhere, so a secret can't slip in by a wrong path. The commit hook refuses anything
  in `data/` too (`tools/hooks/claude_hooks.py`, `is_secret`).
