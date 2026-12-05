---
paths:
  - "**"
---

# Tooling on this Windows PC

Each of these cost a failed run here or in the user's other projects (Oct-Dec 2026; counts in `docs/MISTAKES.md`).
This PC's own paths (the conda env's Python): CLAUDE.local.md.

- **Edit files with Edit and Write,** never Python or `sed` fed through a heredoc: the Bash tool changes a heredoc's
  backslashes and mangles non-ASCII on its way to Python (a hook blocks both). Scripts are written to the scratchpad
  with Write, then run (with `-X utf8` when they hold non-ASCII).
- **A backslash-u escape in Write or Edit text arrives as the real character:** in code, build such a character
  (`chr(0x2026)`), and check the file afterwards.
- **Line endings:** files mix CRLF (`CLAUDE.md`, `ROADMAP.md`, much of `mobile/src`) and LF (`server.py`), and
  `core.autocrlf` is `false`. `sed -i` and Python's `open(p, "w")` flip a whole file: use Edit, or Python with
  `encoding="utf-8", newline=""`. The line-endings hook catches the rest.
- **The Bash tool doesn't see the user's environment variables** (`ANDROID_HOME`, `JAVA_HOME`): use PowerShell and
  `[Environment]::GetEnvironmentVariable(..., 'User')`.
- **Windows PowerShell 5.1** drops double quotes in an argument to a native program (`node -e "..."` broke): write
  the script to a file first. Arguments with commas need quotes (`"-Pfoo=a,b"`), or PowerShell reads a list.
  `$ErrorActionPreference = "Stop"` makes any stderr from npx or adb fatal: check `$LASTEXITCODE` instead.
- **PowerShell writes a byte-order mark** with `Set-Content -Encoding utf8`. Commit messages: its here-strings
  mangle quotes, so use Bash's `git commit -m "..."`, or write the message with Python (`encoding="utf-8"`) and
  `git commit -F` it.
- **Never `cmd /c` inside a `powershell -File` script** (it opened a dialog on the user's screen in ClowderOS): run
  programs with `Start-Process -NoNewWindow -Wait -PassThru` and read `.ExitCode`.
- **Read the exit code with filtered output:** a `tail` or `grep` on a run's output can hide its failure, so print
  the exit code alongside.
- **Windows programs started from Python** need an absolute path, not a relative one with forward slashes.
- **Git Bash** turns an argument starting with `/` into a Windows path (a git sparse checkout took nothing so): no
  leading slash in arguments to Windows programs. A `cat` with no file waits for input until the tool's timeout.
- **Never get around Windows Application Control** blocking a program: tell the user. No `rm` on a path built from
  shell variables.
