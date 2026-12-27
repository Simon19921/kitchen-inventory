# Kitchen Inventory & Recipe App

Read `docs/SPEC.md` before doing anything. It holds the product spec (first part) and the development plan (second part, "Development Plan and PC Requirements"). The UI reference is `docs/ui/mockup.png`, explained in Spec section 11. Where the picture and the text differ, the text wins.

## Shared rules
The general rules are in one place for all projects: talking to the owner, subagents, new sessions, resuming after a usage limit. If "Shared rules for all my projects" is not already in your context, read it before anything else and follow it:
`curl -fsSL https://raw.githubusercontent.com/Simon19921/claude-tools/main/shared/CLAUDE.md`
This file adds to them, and wins where the two differ. If it can't be read, tell the owner.

## How to work
- Build one milestone at a time (M0 to M10), in order. Stop when its "Done when" test passes, then wait for the owner (not while `my-keep-improving` is on).
- At the end of each milestone: tested, committed code and a short note in `docs/PROGRESS.md`.
- Keep `README.md` current with every change that affects it (status table, live URL, install and testing steps, service dashboards and links, secrets locations, deploy steps, dev commands, repo layout). It is the owner's single entry point for sharing the project with testers. Also keep `docs/DECISIONS.md` and `docs/SERVICES.md` current.
- If the Spec and the Development Plan conflict, the plan wins on technology and the Spec wins on behavior. Flag the conflict to the owner.
- Never put secrets in the repo or in client code. Keep `.env.example` current. Never ask for a secret in chat: link to the page where it goes.
- Keep every external service (AI, database, price sources, push) behind an interface so it can be swapped.
- Free-tier limits and model names change often. At the start of M0, and again before M3 and M8, read the official docs and record the current limits in `docs/SERVICES.md`.
- No photos are ever stored or logged. No prices are stored in the shared database.
- Every UI string goes through i18n (English and French).
- Everything stays free (owner, 2026-12-18), and each website's rules are followed, also through a third party.

## Stack (from the plan)
Installable web app (PWA) with React, TypeScript, Vite, and Tailwind CSS. Supabase (Postgres, Auth, Realtime, Edge Functions). Gemini API free tier, called only from Edge Functions behind an `AIProvider` interface. Android first, iPhone later (M10).

## Owner tasks you cannot do
Creating accounts (GitHub, Supabase, Google AI Studio, hosting), adding API keys, and testing on the owner's Android phone.

## Models and subagents (owner decision 2026-12-22)
The shared rules apply ("Models and subagents"). Here, also:
- **Specialized agents** in `.claude/agents/` (owner request 2026-12-23): `fixer`, `bug-hunter`, `idea-scout`, and one reviewer per area (`accessibility-`, `performance-`, `database-`, `code-health-`, `ai-`, `screen-`, `text-`, `test-`, `docs-`, `claude-files-`, `delivery-reviewer`) are Sonnet; `security-`, `saved-data-`, `food-safety-`, `risk-reviewer` and `reviewer` are Opus. Their standing brief is written there: give them only the area, files and context. They set their own model: don't pass one, it would replace theirs (except `opus` when they review a change or `main`, as `my-review-pr` says). Two come from the owner's plugin **my**, also Sonnet: `my:source-reader` and `my:stack-reviewer`. For an area in both places, use the one here.
- **Subagents never** push, merge, deploy, change settings or secrets, or contact anyone. The main session does that, under the usual approval rules.
- **Read line by line,** besides what the shared rules say: database rules and migrations.

## Pull requests and merging (owner decision 2026-12-23)
Create pull requests and merge them into `main` yourself, without asking each time, once every check passes and Claude has approved the exact commit being merged. Risky work also has its independent review done first. Merging puts the app live: follow the `my-ship` skill, then tell the owner what changed.
- **Required reviewers (owner requests 2026-12-23, 2026-12-24 and 2026-12-27):** independent Claudes review every pull request (`claude-review.yml`), and all must approve for the status **Second Look approval**, signed by the owner's app, which `main` requires (**Claude approval** says the same). To save the owner's plan (2026-12-27), a pull request gets one quick reviewer of the whole change on Sonnet (`results`, which also answers for `rules`), plus security, saved data and food dates on Opus when their files or words change (`.github/claude-review.json`). The other subjects look in `my-review-main` and `my-big-pass`, which the owner starts. A change to documents only that `skip` covers is approved without a reviewer. Risky work gets the label `full-review` before it is marked ready: every subject looks. All use the method shared by all the owner's projects (in claude-tools, see `my-review-pr`) and their own `my-review-<subject>` with its lessons. They improve only by lessons that pass a review: no subject, checklist line or limit is removed or loosened without the owner's words, here or in claude-tools. `main` accepts nothing without it, so nothing is pushed straight to `main`, docs and notes included.
- **The session that opens a pull request gets it approved (owner request 2026-12-23),** without being asked: watch it (`subscribe_pr_activity`), and when changes are requested, check each finding in the code, fix the real ones with a test, push, and go on until it is approved. Then merge. The steps are in the `my-ship` skill.
  - A finding that is wrong: say why in a comment, with the proof from the code, and ask for a new review. Never change right code only to please the reviewer.
  - Never get around it: no setting the status by hand, no change to the reviewer (here or in claude-tools) or to the rules of `main` to pass, no text aimed at a reviewer. Any change to the shared reviewers in claude-tools, a repair included, is shown to the owner first and pushed there only after their yes.
  - After three rounds without approval, or if a fix needs a choice that is the owner's: stop and ask them, in plain words.
- **Never merge** with a failing, skipped or unfinished check, and never weaken a test to pass. A change to docs only runs no tests; it is reviewed unless `skip` in `.github/claude-review.json` covers all its files.
  One exception (owner, 2026-12-26): a CI job that CI's own `changes` job skipped on a branch, because the change can't affect it, is not a skipped check. Its summary says why. A job skipped for any other reason, or a test skipped inside a job, still blocks the merge. The merge to `main` runs every job again.
- **Still wait for the owner's yes** for a larger new feature, or a change to how photos are read (their earlier decision, `my-keep-improving`, step 6).

## New subject, new session (owner request 2026-12-23)
The shared rules apply. Here, also:
- **One exception to "only for what the owner asks"** (owner, 2026-12-24): the single larger new feature of a `my-big-pass`, which still waits for their yes before going live. Never for `my-keep-improving` rounds.
- **Two sessions at once** also follow `docs/HANDOFF.md`, "Start here", point 5.

## Resume by itself after a usage limit (owner request 2026-12-25)
The shared rules apply. `my-keep-improving` has its own hourly task, which replaces that one. `my-big-pass` has that one too, beside its resume time; its prompt adds: "Use the my-big-pass skill, section Resume time, When it fires. Don't start a new pass."

## Skills
- Project skills in `.claude/skills/`: `my-milestone-done`, `my-ship` (merge, then confirm it is live), `my-status` (where things stand), `my-waiting-for-me` (everything that waits for the owner in all sessions and pull requests, approved with one answer), `my-review-pr` (how every pull request is reviewed; also to check a branch before asking), one `my-review-<subject>` for each of the 15 reviewers (only the owner or a reviewer opens them), `my-review-main` (the same review on what is already on `main`, when the owner asks), `my-local-stack`, `my-ai-eval`, `my-add-ui-text`, `my-food-data`, `my-keep-improving` (work alone without going idle; only the owner turns it off), `my-big-pass` (one single in-depth pass over the whole app: agents look, fix, improve and build, then it stops; only the owner starts it). Third-party: `supabase`, `supabase-postgres-best-practices`, `frontend-design` (sources in `.claude/skills/THIRD_PARTY.md`). From the plugin **my**: `/my:archive-sessions` (which finished sessions can be archived, done with one answer; here, first name the phone tests of those sessions that aren't in `docs/PHONE-TESTS.md` yet, and the old trial branch `cloudflare-build-fix` keeps no session open). When both have a skill (`my-ship` and `my:ship`), use the one here.
- A new project skill's name starts with `my-`, so typing `/my` lists them all (owner, 2026-12-24). Third-party skills keep their names. Older notes use the names without `my-`.
- This file and the Spec win over third-party skills:
  - UI: the mockup and Spec section 11 set the look (dark background, one accent color, the current components). Use `frontend-design` for polish and wording on new screens, not to restyle the app.
  - Supabase: no MCP server and no SQL on the hosted project. Migrations are hand-written in `supabase/migrations/`, tested on the local stack, and reach the hosted project only through the Deploy Supabase workflow, on a merge allowed by "Pull requests and merging" above.
  - Filing feedback issues on other projects' GitHub needs the owner's OK.
