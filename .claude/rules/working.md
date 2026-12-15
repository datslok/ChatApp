---
paths:
  - "**"
---

# Working with the user

What the user's other projects learned about how work is done (Oct-Dec 2026), on top of CLAUDE.md's "How to work
with me". Where those projects are: CLAUDE.local.md.

- **Every mistake in Claude's work goes in `docs/MISTAKES.md`** (a crash, a command eaten or blocked by a hook, a
  bug, a tool misread), or raises its count and date there. At 3, propose a rule, skill or hook against it (the
  user's rule, 2026-12-03, from Caracal).
- **Close what you start, in the same step:** a dev server, `scripts\voice.ps1 -Dev`, headless Edge, Expo, by process id.
  One left on for the user to try is said so in the reply. Start long runs with the tool's background option, never
  a detached `Start-Process`: the Stop hook finds them in Claude's own process tree.
- **Never say "still running"** without reading its output and the process list.
- **Long runs in the background** (`test.ps1`, a build): write the docs meanwhile, and commit only once it passed.
- **Facts from memory are marked as such** until a search, a doc or the code confirms them.
- **A fault that comes and goes:** ask first when it started and what ended it, before naming a cause (the user's
  yes, 2026-12-15, after three wrong first guesses).
- **Unclear wording:** read the user's other projects before interpreting a rule, and never present an
  interpretation as the rule.
- **Never `git checkout -- <file>` over other uncommitted work:** undo by Edit, or copy it to the scratchpad and back.
- **Throwaway files** (backups, outputs, plant scripts) go in the scratchpad only, outputs in a folder of their own,
  apart from the scripts.
- **Commit messages** (the user's choice, 2026-12-05): a short subject ("Area: what changed", about 70 characters at
  most), a blank line, then a prose body with the why and the numbers. Written to a file and `git commit -F` when
  long (tooling rule).
- **A finished roadmap item's reply** is a report to scan, bold-led sections of short bullets: an opening line (done,
  pushed, live or not), then **What it does** (plain words), **Surprises** (findings that changed the plan),
  **Tests** (counts, planted bugs caught), **Left for later** and **Next** on `ROADMAP.md`.
