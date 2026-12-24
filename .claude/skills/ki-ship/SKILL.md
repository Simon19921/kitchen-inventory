---
name: ki-ship
description: Put a finished branch of this app live - merge to main, wait for the checks and the database deploy, confirm the live app really has the change, mark it live in the docs. Use when a branch is finished and every check passes (no need to ask the owner, except for a larger new feature or a change to how photos are read), or when asked to merge, deploy, or check that something is live.
---

# Ship a branch

`main` deploys to production by itself: the app (Cloudflare) and, when `supabase/` changed, the
database and server functions (Deploy Supabase workflow).

## Before

- **No need to ask the owner** (`CLAUDE.md`, "Pull requests and merging"), except for a larger new feature or a
  change to how photos are read: those wait for their yes.
- **The pull request exists:** create it if there is none.
- **The `ki-milestone-done` checks passed**, and risky work (saving, dates, rights, database, prompts)
  had its `risk-reviewer`.
- **Everything is committed and pushed**, docs included, and CI is green **for that exact commit**:

```bash
B=<branch>; git status --short; git fetch -q origin
gh run list --commit "$(git rev-parse origin/$B)" --json databaseId,workflowName,status,conclusion
gh run watch <id> --exit-status --interval 15 > /dev/null    # in the background; then read the result:
gh run view <id> --json conclusion,jobs -q '.conclusion, (.jobs[]|.name+" "+.conclusion)'
```

A push with only docs starts no CI: the newest run in the list can belong to an older commit.

- **`android/` changed:** no check runs on a branch by itself. Start the build and wait for it:
  `gh workflow run android.yml --ref $B`.
- **The app needs a new column, right or function:** put the migration live first, in its own merge. The app
  and the database deploy separately, and the app can be there first.

## Merge

```bash
git checkout -q main && git pull -q --ff-only origin main
git -c user.name=Simon19921 -c user.email=Simon19921@users.noreply.github.com \
  merge --no-ff -q "$B" -F <message file>      # what changes for the household, then the session's attribution lines
git push -q origin main
```

Wait for **CI**, **Deploy Supabase** (if `supabase/` changed) and **CodeQL** on the merge commit, as above.
If Deploy Supabase fails, the new app may be talking to the old database: fix that first.

## Confirm it is live

First, Cloudflare's own build of the merge commit must say `success`. When it fails, the old version
stays live and nothing else shows it (it happened on 2026-12-23):

```bash
gh api repos/{owner}/{repo}/commits/main/check-runs -q '.check_runs[]|select(.app.slug|test("cloudflare"))|.status+" "+(.conclusion//"")'
```

Its log is only in the owner's Cloudflare dashboard. Only `main` is built there (owner, 2026-12-23).

Then give the script one new text per language, copied from the locale files (French uses the ’
apostrophe). It must be **new in this merge**: a text already live proves nothing.

```bash
NODE_USE_ENV_PROXY=1 node .claude/skills/ki-ship/check-live.mjs "new English text" "nouveau texte"
```

It reads every script of the live app and opens it in both languages. Nothing visible changed? Compare
the live `assets/index-….js` name before and after.

## After

- `docs/PROGRESS.md` heading: "(…, merged <date>: CI <run id>, live)", README status if it changed.
  Commit on `main` (docs only: no CI).
- Tell the owner in plain words what is new for them, and what only they can check.
- **Code scan** (owner request 2026-12-23): its results can't be read from a cloud session. When CodeQL
  has run on a merge that changed code, remind the owner to look, with the link
  https://github.com/Simon19921/kitchen-inventory/security/code-scanning, and say what to expect
  (which findings should be gone). A screenshot of the list is enough.

## When CI fails

`gh run view <id> --log-failed | cut -f3- | tail -60` (artifacts can't be downloaded from cloud
sessions). Then:
- **A test that sometimes fails** is a fault to fix: repeat it 3 or 4 times while the computer is busy
  (`--maxWorkers=4` with the whole suite) and make it wait for the right thing. Do not just rerun.
- **"address already in use" on 5432x** is the runner: rerun the failed jobs.
- **A screen fault** (`e2e`): reproduce it on the `ki-local-stack`.
