# Mistakes

Everything that goes wrong in Claude's work on ChatApp: a shell that crashes, a command eaten or blocked, a bug
made, a tool misread. **The user's rule (from Caracal, 2026-12-03; here 2026-12-05):** each goes here when it
happens; one already here gets its count raised and its date updated. At 3, Claude proposes a rule, a skill or a
hook that prevents it, and the line says which one was made.

Counts before 2026-12-05 weren't kept: those mistakes start at 1, noted "earlier". Caracal and ClowderOS keep the
same log of the same tools' mistakes; a hook one of them earned may be ported before the count here reaches 3.

| Mistake | Count | Last | What prevents it |
|---|---|---|---|
| `sed -i`, or Python's `open(p, "w")`, flipped a whole file's line endings, so a small edit became a whole-file diff | 4 | 2026-10-15 | Hook (`line-endings`): git's endings put back after every edit and command |
| The Bash tool changes a heredoc's body: non-ASCII (…, ·, emoji) fed to Python arrived mangled; in Caracal and ClowderOS a backslash-n became a real line break 34 and 9 times. Here: a Python edit of `tools/githooks/pre-commit` holding `\n`, and a throwaway script with a Windows path, both blocked by the new hook, nothing lost; again with a regex script, a log reader, an edit script and a test server | 7 | 2026-12-20 | Hook (`commands`): a heredoc whose body holds a backslash, or feeds Python non-ASCII, is blocked; use Write or Edit |
| A doc's fact written beyond its source, caught on rereading before committing: "an Android build" for a missing `ANDROID_HOME`; which call sounds follow which phone volume, when moving a roadmap step into phone-calls.md | 2 | 2026-12-05 | Write only what the source says; reread each moved fact against its source |
| A command sent over `ssh chatserver` in Linux terms (`systemctl`, `crontab`, `2>/dev/null`), though the server PC runs Windows and PowerShell; it failed harmlessly | 1 | 2026-12-05 | Read `docs/notes/operations.md` before a server command: it's Windows, scheduled tasks |
| A PowerShell one-liner with `$_` sent through `ssh chatserver "..."` from the Bash tool: the quoting ate it (the server-logs skill already warns). Writing the script to a file, scp, `-File` worked | 1 | 2026-12-05 | Server PowerShell with `$_` or nested quotes: a script file, copied over |
| A `grep -E` pattern ending in a backslash (`data\\`) refused to run ("Trailing backslash"), twice in one session | 2 | 2026-12-05 | `grep -F -e` for Windows paths |
| A line-endings check (`grep -q $'\r'` in the Bash tool) said CLAUDE.md and ROADMAP.md were LF; they're CRLF. No harm (Edit keeps a file's endings) | 1 | 2026-12-05 | Trust the tooling rule's list, or count with Python's `read_bytes().count(b"\r\n")` |
| An Edit sent to a file not yet read this session (the user's global CLAUDE.md); the tool refused it, nothing lost | 1 | 2026-12-05 | Read a file before its first Edit |
| "Run usage" read as Claude Code's `/usage` command, though the repo has `scripts\usage.ps1` (the server's disk use); the user had to say so | 1 | 2026-12-05 | Look in `scripts\` for a request naming a script-like word before reading it as a built-in command |
| The tablet's "loads forever" diagnosed before knowing what was on its screen: advice to uninstall over a wrong guess (a development build), then an expired login and slow Wi-Fi, before the real cause, broken IPv6. The user hadn't uninstalled. Again: a phone notification without banner or vibration blamed on the channel lacking `enableVibration`, with a fix offered, though "I keep having it" meant it usually works. Again: a voice quiet after a rejoin put down to echo cancellation before asking which rejoin and what ended it; the answer (a reload) led straight to the bug | 3 | 2026-12-15 | Rule (`working.md`): ask when it started and what ended it, before naming a cause. A problem on a device: ask for a photo of the screen first, and whether it ever works (a fixed setting can't explain a fault that comes and goes), and give a test that tells the guesses apart before any fix that removes something |
| A library's default taken for what our code does: "LiveKit stops a share's tracks" said to the user twice and written in voice.md, with WebView2 blamed for the bar that stayed, though rooms.js sets `stopLocalTrackOnUnpublish: false`, which turns that off | 1 | 2026-12-15 | Before saying what a library does, grep for the options our code gives it |
| A bug called fixed after a test with stand-ins: the quiet rejoin, measured with a fake noise filter that always came after the microphone, and "sounds good now" heard in a call after a restart, never a rejoin. The real cause was the order the two came in, so it was back on 2026-12-20 | 1 | 2026-12-20 | Test a timing bug with the real parts and different delays, and ask for a test of the exact steps that failed |
| conda isn't on PATH in Claude's shells, so `test.ps1` failed | 1 (earlier) | earlier | Run the env's Python directly (CLAUDE.local.md) |
| `ANDROID_HOME` wasn't found from the Bash tool, which lacks the user's own variables | 1 (earlier) | earlier | PowerShell's `GetEnvironmentVariable(..., 'User')` (tooling rule) |
| Windows PowerShell 5.1 dropped the double quotes in `node -e "..."` | 1 (earlier) | earlier | Write the script to a file first (tooling rule) |
| `$ErrorActionPreference = "Stop"` made npx's or adb's stderr fatal | 1 (earlier) | earlier | Check `$LASTEXITCODE` instead (tooling rule) |
| A commit message through PowerShell: a here-string with quotes inside was mangled, and `Set-Content -Encoding utf8` put a byte-order mark first | 1 (earlier) | earlier | Bash's `git commit -m`, or a message file written by Python and `git commit -F` (tooling rule) |
| The laptop's cloudflared path, with the username in it, was in the committed CLAUDE.md | 1 (earlier) | earlier | The personal check in git's hooks (`docs/notes/claude-code.md`) |
