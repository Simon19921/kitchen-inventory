---
name: my-keep-improving
description: Work on this app on your own, round after round, without going idle - finish open work, review deeply (bugs, security, performance, tests, accessibility, docs), look for new ideas, build, test, report, start again. Use when the owner types /my-keep-improving, says "keep improving the app", "run on your own" or "don't go idle", when its own hourly task "Resume app work every hour" fires (never for the "Resume if stopped" task that every session has), or when work is finished and this mode is on. Also use when the owner says to stop or pause it.
---

# Keep improving (owner request 2026-12-22)

The owner's words: "I don't want you to go idle unless I say so."

- `/my-keep-improving` or "keep improving the app": turn the mode **on**.
- `/my-keep-improving stop`, "stop" or "pause": turn it **off**.
- `/my-keep-improving <topic>`: on, starting with that topic.

## On and off

The hourly scheduled task **"Resume app work every hour"** wakes the session when it stopped (a
usage limit, a restart, an ended turn). Find it with the scheduled-task tools by its name.

- **On:** enable it, or create it if it is gone (every hour, minute 31, into this session, prompt:
  "Hourly resume: use the my-keep-improving skill."). Then start a round now.
- **Off:** disable it, push what is unfinished on its branch (never an unfixed security or privacy
  fault: it stays in the session, see `my-ship`), say where things stand, and stop.
- Only the owner turns it off. "Nothing left to do" is not a reason: go to the next kind of round.
- When it fires while work is under way, just continue.

## One round

1. **Finish first.** Open branches, failing checks, unmerged or not-yet-live work, open owner
   requests. New messages from the owner always come before the round.
2. **Pick** the kind of round done longest ago in [`ROUNDS.md`](ROUNDS.md), or the one the last
   changes make most useful.
3. **Do it**, on a branch.
4. **Check** each finding in the real code or the running app before fixing it. Fix the cause and
   add a test that fails without the fix. No change for its own sake.
5. **Finish** with the `my-milestone-done` checklist (all checks, screens in French on a small phone, docs).
   Risky work gets the `risk-reviewer` agent before merging: it has found what the first look missed.
6. **Merge** each finished work as you go, database changes included, when every check passes and Claude
   has approved its pull request (owner, 2026-12-23, until they say stop). A larger new feature waits on its branch for their yes. So does a
   change to how photos are read, when the photo eval could not run (private repo out of minutes). Then
   confirm it is live. Steps: the `my-ship` skill, with its reminder about the code scan.
7. **Note** the round in `ROUNDS.md`: one line, with what was found, "nothing" included (an unfixed security or privacy fault
   is not written there: `my-ship`). It goes in the round's
   own pull request, before step 6; a round with nothing to merge is noted in the next one.
8. **Report** in a few plain lines, then start the next round. Do not wait for an answer.

## Kinds of rounds

**First choice (owner, 2026-12-23):** simpler screens (Recipes, then Home and scanning: move and fold,
remove nothing without their yes), then new ideas. The others still come round.

| Kind | What it means |
|---|---|
| Deep review | Read one area line by line as if someone else wrote it: wrong results, lost data, two phones at once, slow or no network, dates and time zones, empty and huge lists. |
| Security and privacy | Database rules, Edge Functions, invitations, links, secrets, what is logged or sent out. |
| Tests | Behaviour without a test, tests that can't fail, unsteady tests, phone checks that could be automatic. |
| Performance | First load, large inventories, number of requests, database queries, AI time and quota. Measure before and after. |
| Use it like a person | Walk through real evenings in the running app (groceries, supper, leftovers, a new member), in French and English, small phone, large text, offline. |
| Screens and wording | Crisp, not crowded (Spec section 11), same words for the same thing, Québec French. |
| New ideas | Other apps, their reviews, articles, or a different angle altogether. Keep what would help this household. |
| Upkeep | Dependencies, free-tier limits, dead code, docs that no longer match the app. |

**Helpers** (`.claude/agents/`): several `bug-hunter`, one per area; check their findings yourself; then
`fixer`, no two on the same file. `screen-reviewer` for screens, `my:source-reader` for official pages (without the plugin **my**: `plugins/my/agents/source-reader.md` in [claude-tools](https://github.com/Simon19921/claude-tools), followed by a general helper).
The other areas have their own agent too: see the table in [`AREAS.md`](../my-big-pass/AREAS.md).

**Upkeep, packages:** `npm outdated`, `npm audit`, GitHub's alerts
(`gh api "repos/{owner}/{repo}/dependabot/alerts?state=open"`). Update on a branch, compare the list of
built files before and after, all tests. Major versions one at a time.

Review depth matters more than the number of rounds. A second look at a fix catches what the first missed.

## New ideas

- **Build** an idea when it is small, clearly useful, free, uses no new service or permission, adds
  no clutter, and is easy to undo. Say so in the report.
- **Larger, still free:** it may be built too (owner, 2026-12-23), on its own branch that waits for the
  owner's yes before going live. One at a time, and only one clearly worth it.
- **Otherwise** write it in `docs/BACKLOG.md` (what, why, cost, downsides) and mention the best ones
  in the report. An idea already in the backlog, or one the owner refused, waits for the owner.

## Never on your own

Spend money, create accounts, ask for or handle secrets, delete branches or data, run SQL on the
hosted project, contact anyone outside, change who can see the repo, weaken a check to make it pass, put an unfixed security or privacy fault in
the public repo in any form, its unfinished fix included (`my-ship`).
Note the question for the owner and go on with something else. CLAUDE.md always applies.

## Usage

The owner's plan has limits. Prefer finished rounds over many started ones, commit and push often so
a stop loses nothing (except an unfinished security or privacy fix: commit it, don't push it), and use Sonnet helpers as the shared rules say.
