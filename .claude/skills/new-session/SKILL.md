---
name: new-session
description: Use when the user says "new session" (or "first a new session", "new session time"), or ends a session ("going to bed", "next time"). Makes it safe to clear the conversation.
---

# New session

The user is about to clear the conversation and start fresh. Make that safe, unasked:

1. **Git:** everything committed on `main` and pushed; `git status -sb` shows nothing ahead of GitHub. The user's
   own uncommitted ROADMAP.md edits may be committed too (CLAUDE.md).
2. **Running copies:** nothing Claude started still runs (`.claude/rules/working.md`): no dev server, `scripts\voice.ps1
   -Dev`, headless Edge, Expo or test run. Check the process list; stop Claude's own by id, never by name.
3. **Live:** a finished feature friends would notice has gone live (`go-live` skill), or the reply says it hasn't.
4. **Docs:** `ROADMAP.md` ticks what finished and lists what was planned; each changed area's notes file is
   current; every mistake of the session is in `docs/MISTAKES.md`; `python -I tools/docs_check.py` passes.
5. **START HERE memory:** rewrite Claude's progress memory note, not append to it: what's done, what's next, any
   open question or offer the user hasn't answered. Only what the repo can't hold.
6. **Reply** as a short bulleted checklist: Git, running copies, live, docs, memory, and what the next session starts
   with ("say X and I'll pick up").

Commits are authored by the user only, never with AI attribution.
