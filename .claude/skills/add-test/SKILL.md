---
name: add-test
description: Use when a server feature or fix needs tests in tests/ (the user's choice: tests first for server code), to write them before the code, run them and see them fail correctly.
---

# Add a server test

How the suite works: `docs/notes/server.md`, "The test suite". Tests first for the server (the user's choice,
2026-12-05); the web page and the phone app are checked by hand, `check-page` and `drive-phone`.

1. **Before the code:** add `test_<what_it_shows>` (a sentence in snake_case) to the area's file in `tests/`
   (accounts, admin, messages, channels, people, files, voice, misc). Run it: it fails, since the feature isn't
   there yet. Say in a line what it checks.
2. **Black-box only** (a hook blocks the rest): HTTP and WebSockets through `conftest.py`'s helpers, never an import
   of `server.py` or `chatapp/`. People from `server.person()` or the `friends` fixture, a channel from `channel`;
   on a socket, `drain()` the state messages before waiting for an answer.
3. **Independent:** each test makes what it needs (`unique("name")` for names), relies on no other test's leftovers,
   and never on real time beyond the server's own limits.
4. **While iterating:** only that file or test, with the env's Python (CLAUDE.local.md): `python -m pytest
   tests/test_people.py -k <name> -q`. The whole suite (`test.ps1`, about 1.5 min) before committing, in the
   background (`.claude/rules/working.md`).
5. **Then the code,** until the test passes.
6. **See it fail for the right reason:** plant a bug in the code it guards (flip a comparison, skip a check, drop a
   field), run the test, watch it fail on the expected value, then undo the bug by Edit (never `git checkout` over
   other uncommitted work). A test no planted bug can fail is rewritten. Say in the reply which bug it caught.
7. **A fix** gets a test that fails on the old code first: it shows the bug, then guards against its return.
