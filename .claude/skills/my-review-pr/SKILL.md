---
name: my-review-pr
description: Review a change to this app the way the required reviewers of pull requests do - one reviewer for each subject it touches, all with the same method, the whole context before judging, proven faults only, and fixes that last. The Claude review workflow always runs it. Use it by hand to check a branch before opening its pull request, or when asked to review a change or a pull request. For what is already on main, use my-review-main.
---

# Review a change (owner request 2026-12-24)

A change to a household's kitchen inventory app is read by several reviewers, one for each subject it touches. Merging puts it live for
real people at once. Each of them must approve. On a pull request, since 2026-12-27, only some of them look: `select.sh` below says which (the
lighter reviews, `docs/DECISIONS.md`); with the label `full-review`, or `FULL_REVIEW=true` before the command, all of them.

**The method is shared by all the owner's projects.** It is in [claude-tools](https://github.com/Simon19921/claude-tools), with what is common to a subject. In the workflow, the reviewer is given all of it. In a session, get it once:

```bash
git clone -q --depth 1 https://github.com/Simon19921/claude-tools <scratchpad>/claude-tools    # already there: git -C <that folder> pull -q
```

**If you review:** read these whole, in this order, and follow them. When two differ, this project's wins.
1. `review/method.md` there: the steps, how to prove a finding, what is blocking, the report. `review/lessons.md` there, then `LESSONS.md` beside this page.
2. Your subject: `review/subjects/<subject>.md` there (not for `food-safety`, `database`, `ai` and `texts`, which exist only here), then `my-review-<subject>/SKILL.md` here and its `LESSONS.md`.
3. `about` in `.github/claude-review.json`: what would hurt the people who use this app.

If it can't be downloaded, say so and stop: never review from memory.

**If you ask for reviews by hand:** `git fetch origin main`, then this lists the subjects of your branch:

```bash
PROJECT=. bash <scratchpad>/claude-tools/review/select.sh pick "$(git merge-base origin/main HEAD)" HEAD
```

Start one agent for each (the `agent` in `.github/claude-review.json`, with `model: "opus"`; the `reviewer` agent also answers the checklist of `my-review-rules`, which it covers), at most four at once, saying "Review this change", the commits and
the folder of claude-tools. For one subject only, its skill is enough (`/my-review-security`).

**What is special here,** on top of the method:
- `docs/DECISIONS.md` before judging: a strange choice may be the owner's. An older fault, or a larger fix that can wait: say it belongs in `docs/BACKLOG.md`.
  Never a security or privacy fault that is already on main: write only "an older security point needs a private look" and the part of the app, as not blocking: no place, no way to use it (in a session: tell it there in full, and nowhere else).
- A food date too late is always blocking, however rare. Try each new behaviour in French, with long food names, and as a household member with fewer rights.
- This repo is public, so is the review.
