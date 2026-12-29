---
name: my-review-main
description: Review the app as it is on main, without a pull request, with the same reviewers and checklists as pull requests - what changed since the last review, one area, or everything. Use when the owner types /my-review-main, or asks to "review the main repo", "check the whole app", "review the recipes part" or "run the reviewer on main". For a branch or a pull request, use my-review-pr.
---

# Review what is on main (owner request 2026-12-24)

- `/my-review-main`: what changed on `main` since the last review of this kind, and the area reviewed longest ago (rule in section 1). Often over ten reviewers for each: say how many in one line, then go on.
- `/my-review-main <area>`: that area only ("recipes", "sign-in", "the alerts").
- `/my-review-main all`: every subject, over the whole app. It uses a large part of the owner's plan: say so first, then go on.

Looking changes nothing. Fixes come after the owner's answer.

## 1. Choose

```bash
git fetch -q origin; git rev-parse --short origin/main
grep -n "Review of main" .claude/skills/my-keep-improving/ROUNDS.md        # area, date and commit of the earlier ones
git log --oneline <last commit>..origin/main      # the commit of the newest (top) line whose kind is "Review of main, changes"
```

No earlier review of the changes (a review of one area alone doesn't count): they are everything merged since `ebdb5bd` (2026-12-27, the merge of #39, when pull requests began to get
the lighter review), over every area they touch. The area reviewed longest ago, added to every plain run: an area never read whole comes first, in the order of
the table; only lines of the kind "Review of main" count for this. Work on `origin/main`, in its own folder, never on what this
session has open: `git worktree add --detach <scratchpad>/main origin/main`, removed at the end.

| Area | Starts from |
| --- | --- |
| Sign-in, households and rights | `supabase/migrations/`, `supabase/tests/`, sign-in, setup and More screens, `services/supabase.ts` |
| Inventory and food dates | inventory and item screens, `state/inventory.tsx`, shelf life and expiry in `lib/` |
| Photos, scans and typed changes | scan and typed screens, `analyze-photo`, `parse-text-update`, `read-list`, `read-flyer`, `_shared/ai/` |
| Recipes, week plan, "I made it" | recipe, plan and cooking screens, `suggest-recipes`, `ask-recipe`, `edit-recipe`, `read-recipe-link` |
| Shopping list and prices | list, aisles and price screens, `state/shopping.tsx`, prices in `lib/` |
| Alerts | alert screens, `send-expiry-push`, `_shared/push/`, the scheduled jobs in the migrations |
| Workflows, Android, instructions | `.github/`, `android/`, `CLAUDE.md`, `.claude/`, and docs that no longer match the app |

The table says where to start, not where to stop: the reviewer follows the code wherever it goes.

## 2. Review

- A fault that an approved pull request brought in is a lesson for the reviewer: add it to the `LESSONS.md` of its subject (`my-review-<subject>/`), in a pull request of its own after the fix (`my-ship`).
- **One agent for each subject the area touches,** by the lists of `.github/claude-review.json` (`files`), with the agent named there and `model: "opus"`, the choice for reviews.
  The `reviewer` agent always. For `all`: one for each of the subjects over the whole app, and one `reviewer` for each area.
- Up to four at once, in the order of that list: if it is cut, what protects the household was looked at first. Give each its subject, the area, the folder with the
  code, the folder of claude-tools (see `my-review-pr`), the commit, the changes since the last review, what `docs/HANDOFF.md`, `docs/BACKLOG.md` and `docs/DECISIONS.md` already say about it, and "review what is already there, as in `my-review-main`".
- **Check every finding yourself** in the code before showing it. Drop what you can't prove, and what is already known, refused or accepted.
- The same cause found in two areas, or by two reviewers, is one finding.

### Reviewing what is already there

The `my-review-pr` skill and the subject's own apply, with these differences:
- There is no author or description: judge what the code does against `docs/SPEC.md`, `docs/GUIDE.md` and `docs/DECISIONS.md`.
- Read the area's files whole. A fault's age doesn't matter: "it was there before" excuses nothing here.
- Instead of blocking or not: **fix now** (what would have been blocking) or **can wait**.
- Instead of a verdict: one sentence on the state of the area.
- Look at how its parts fit together: one rule written in several places, code nothing uses any more, limits that will
  be reached as the household's data grows. Only with a concrete consequence.

## 3. Tell the owner

Plain words, worst first:
1. One line: what was reviewed, and how many real faults.
2. **Fix now**, then **Can wait:** numbered. For each: what happens to them, and what the fix changes.
3. What was checked and is sound, in two lines; what was not reviewed.
4. One question, last, in its own paragraph, naming what would be fixed. Nothing found: ask nothing.

Someone's data or food safety at risk right now: say it first, at once, without waiting for the other areas.

## 4. After the answer

- Fix what they chose, at the cause, each with a test that fails without the fix. One pull request per subject, by the `my-ship`
  skill: the reviewer checks it like any other. What they leave for later goes in `docs/BACKLOG.md`, unless they refused it. Never an unfixed security or privacy fault: that stays in the session (`my-ship`).
- In that pull request, lines in `ROUNDS.md` (newest at the top), "nothing" included: date, kind, area and commit, result. Each area read whole
  gets its own line of the kind "Review of main". When the changes since the last review were covered, one more line of the kind "Review of main, changes",
  with the areas they touched (only those lines set where the next one starts). Nothing to fix: the line alone, in its own small pull request, so that the next review knows where to start.
- Never start another review by yourself, and no schedule unless the owner asks for one.
