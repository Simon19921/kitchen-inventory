---
name: milestone-done
description: End-of-milestone (or end-of-feature) checklist for this app - run every check, update PROGRESS, README, DECISIONS, SERVICES and .env.example, push the branch, then ask the owner before merging to main. Use when a milestone's "Done when" test passes, when an owner-requested feature is finished, or before asking to merge any branch.
---

# Milestone done

Work on a branch, never on `main`. Merging to `main` deploys the app (Cloudflare) and the
database migrations and Edge Functions (Deploy Supabase workflow): it always needs the owner's
explicit "yes" for that branch, every time.

## 1. Run every check (all must pass)

Start the local stack first if it is not running (see the `local-stack` skill).

```bash
npm run lint
npm run typecheck          # app + Edge Functions + ai/
npm test                   # app tests + function tests
npm run test:rls           # database rules, Realtime, RPCs (needs the local stack)
```

Then the browser checks against a build of the app on the local stack (`local-stack` skill,
"Browser tests"): `e2e/ai.mjs` with `MOCK_AI=1` and `e2e/a11y.mjs`. When a screen or a flow
was added, add it to `e2e/a11y.mjs` so the accessibility audit covers it in English and French.

New behaviour needs new tests: app tests in `apps/web/src/*.test.tsx` (with the fakes in
`apps/web/src/test/fakeServices.ts`), and a database test in `supabase/tests/` for any new
SQL, policy or query that relies on Row-Level Security (a member can, an outsider cannot).

## 2. Look at it

Build against the local stack and take a phone-size screenshot (Playwright, Pixel-size
viewport) of each new screen, in English and French. Check that nothing hides behind the
floating "Add item" button or the bottom navigation, and that French text fits.

## 3. Update the docs (the owner reads these, in plain words)

- `docs/PROGRESS.md`: a section with **Built**, **Verified here** (test counts, eval results
  with run ids) and **Owner checks** (phone steps as `- [ ]` boxes). Never tick an owner box.
- `README.md`: status table row, the phone checklist, and anything that changed among: live
  URL, install and testing steps, service dashboards and links, where secrets live, deploy
  steps, dev commands, repo layout.
- `docs/DECISIONS.md`: choices not fixed by the plan, owner decisions with their date (newest last).
- `docs/SERVICES.md`: free-tier limits and model names when they changed (re-read the official
  docs at the start of M0, before M3 and before M8).
- `docs/SPEC.md`: owner additions to behaviour, marked "owner addition <date>".
- `.env.example`: every new variable, never a real value.

If the Spec and the Development Plan disagree: the plan wins on technology, the Spec on
behaviour; flag it to the owner.

## 4. Commit, push, wait for CI

Git identity `Simon19921` / `Simon19921@users.noreply.github.com`. No model names in commits
or code. End commit messages with the attribution lines the session gives.

```bash
git push -u origin <branch>
gh run list --branch <branch> --limit 3      # CI (lint, types, tests) must be green
```

A branch push runs only lint, types and tests on GitHub (to save Actions minutes); the database
and browser tests run there only on `main` or by hand, so step 1 runs them locally. After a
prompt or AI change, run the **AI eval** by hand (Actions → AI eval → Run workflow; `ai-eval` skill).
If GitHub can't start jobs (Actions minutes used up), say so and rely on the local checks.

## 5. Report and ask

Tell the owner, in plain words: what changed for them, what was verified, any eval change, and
what only they can check on the phone. End with one question on its own line naming the branch:
"Should I merge the `<branch>` branch to main?"

## After the owner says yes

```bash
git checkout main && git pull --ff-only origin main
git merge --no-ff <branch> && git push origin main
gh run list --branch main --limit 4   # CI, Deploy Supabase (and AI eval) must succeed
```

Confirm the live app (https://kitchen-inventory.simon-charbonneau.workers.dev/) serves the new
build, then mark the work as live in `README.md` and `docs/PROGRESS.md` (commit on `main`).
Then stop and wait for the owner before starting the next milestone.
