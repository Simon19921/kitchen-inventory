# Kitchen Inventory & Recipe App

Read `docs/SPEC.md` before doing anything. It holds the product spec (first part) and the development plan (second part, "Development Plan and PC Requirements"). The UI reference is `docs/ui/mockup.png`, explained in Spec section 11. Where the picture and the text differ, the text wins.

## How to work
- Build one milestone at a time (M0 to M10), in order. Stop when its "Done when" test passes, then wait for the owner (not while `my-keep-improving` is on).
- At the end of each milestone: tested, committed code and a short note in `docs/PROGRESS.md`.
- Keep `README.md` current with every change that affects it (status table, live URL, install and testing steps, service dashboards and links, secrets locations, deploy steps, dev commands, repo layout). It is the owner's single entry point for sharing the project with testers. Also keep `docs/DECISIONS.md` and `docs/SERVICES.md` current.
- If the Spec and the Development Plan conflict, the plan wins on technology and the Spec wins on behavior. Flag the conflict to the owner.
- Ask the owner only when blocked or when a choice is not covered. Batch the questions.
- Never put secrets in the repo or in client code. Keep `.env.example` current.
- Keep every external service (AI, database, price sources, push) behind an interface so it can be swapped.
- Free-tier limits and model names change often. At the start of M0, and again before M3 and M8, read the official docs and record the current limits in `docs/SERVICES.md`.
- Prefer boring, well-documented libraries. No unnecessary dependencies.
- No photos are ever stored or logged. No prices are stored in the shared database.
- Every UI string goes through i18n (English and French).
- Everything stays free (owner, 2026-12-18), and each website's rules are followed, also through a third party.
- To the owner: plain words, no bare codes or file names. Steps are numbered, with direct links, and doable on a phone.
- Anything the owner has to open, type, paste or send is one tap away (owner, 2026-12-24): a link is a full clickable link (`[name](https://...)`), never an address to retype. Any text to enter (a value, name, search, command, message or prompt) is alone in its own code block, which has a copy button: only the exact text, one block per field, never inline in a sentence. Never ask for a secret in chat: link to the page where it goes.

## Stack (from the plan)
Installable web app (PWA) with React, TypeScript, Vite, and Tailwind CSS. Supabase (Postgres, Auth, Realtime, Edge Functions). Gemini API free tier, called only from Edge Functions behind an `AIProvider` interface. Android first, iPhone later (M10).

## Owner tasks you cannot do
Creating accounts (GitHub, Supabase, Google AI Studio, hosting), adding API keys, and testing on the owner's Android phone.

## Models and subagents (owner decision 2026-12-22)
The main session (Opus) plans, coordinates and reviews. Sonnet subagents do the programming, investigating and digging. This is a standing request from the owner to use subagents: no need to ask each time.
- **Pass `model: "sonnet"`** when starting a subagent that doesn't set its own model, including Explore and web-fetch: without it they run on the main session's model. Use `model: "opus"` only for an independent review of risky work.
- **Delegate** when a task is well defined and sizeable: building a feature part, writing tests, searching many files, reading docs or logs, web research.
- **Do it directly** when it is small (a few edits, one known file, a quick command) or when most of the needed context is already in the main session. A subagent starts cold, so briefing it would cost more than the work.
- **Run several at once** when there are independent tasks or a task splits cleanly: start them in the same message, usually 2 to 4, more only if the work really splits that far. Two agents never edit the same files: split by file, or give each `isolation: "worktree"`. Shared files (translations, types, docs) are edited by one agent or by the main session.
- **Brief each one fully:** goal, files to read and change, rules that apply, what "done" means, which checks to run. Ask for a short report: what changed, the check results, what is unsure. No file dumps.
- **Specialized agents** in `.claude/agents/` (owner request 2026-12-23): `fixer`, `bug-hunter`, `source-reader`, `idea-scout`, and one reviewer per area (`accessibility-`, `performance-`, `database-`, `code-health-`, `ai-`, `screen-`, `text-`, `test-`, `docs-`, `claude-files-`, `stack-`, `delivery-reviewer`) are Sonnet; `security-reviewer`, `risk-reviewer` and `reviewer` are Opus. Their standing brief is written there: give them only the area, files and context. They set their own model: don't pass one, it would replace theirs.
- **Review before accepting:** the main session reads the actual diff, not only the report, and runs the checks itself. For research, it checks the claims the decision rests on. Read security, login, database rules and migrations, AI prompts and anything that deletes data line by line.
- **If a subagent gets it wrong twice**, the main session takes the task over.
- **Subagents never** push, merge, deploy, change settings or secrets, or contact anyone. The main session does that, under the usual approval rules.

## Pull requests and merging (owner decision 2026-12-23)
Create pull requests and merge them into `main` yourself, without asking each time, once every check passes and Claude has approved the exact commit being merged. Risky work also has its independent review done first. Merging puts the app live: follow the `my-ship` skill, then tell the owner what changed.
- **A required reviewer (owner request 2026-12-23):** an independent Claude reviews every pull request (`claude-review.yml`) and sets the status **Claude approval**. It always uses Opus and the `my-review-pr` skill (owner, 2026-12-24). `main` accepts nothing without it, so nothing is pushed straight to `main`, docs and notes included.
- **The session that opens a pull request gets it approved (owner request 2026-12-23),** without being asked: watch it (`subscribe_pr_activity`), and when changes are requested, check each finding in the code, fix the real ones with a test, push, and go on until it is approved. Then merge. The steps are in the `my-ship` skill.
  - A finding that is wrong: say why in a comment, with the proof from the code, and ask for a new review. Never change right code only to please the reviewer.
  - Never get around it: no setting the status by hand, no change to the reviewer or to the rules of `main` to pass, no text aimed at the reviewer.
  - After three rounds without approval, or if a fix needs a choice that is the owner's: stop and ask them, in plain words.
- **Never merge** with a failing, skipped or unfinished check, and never weaken a test to pass. A change to docs only runs no tests, but it is still reviewed.
- **Still wait for the owner's yes** for a larger new feature, or a change to how photos are read (their earlier decision, `my-keep-improving`, step 6).

## Resume by itself after a usage limit (owner request 2026-12-25)
A session that has run out of tokens can do nothing, not even plan its return. So every session sets its wake-up **first**, while it still can.
- **Before the first piece of work,** in every session, those started by another session included: one hourly scheduled task into this same session (`create_trigger`, `cron_expression` `0 * * * *`, `initiation` `human_request`, name "Resume if stopped: <subject>"). Not needed for a question answered in one reply. If it can't be created, tell the owner in one line and go on.
- **Its prompt:** "Resume check. If this session's work was cut short (usage limit, error, restart), check the real state (branch, pull request, files) and go on from there. If it is finished, stopped by the owner, or only waits for them, delete this scheduled task and stop, without a new message."
- **When it fires during work,** just continue. During the limit it does nothing; the first one after the limit is back restarts the work.
- **Delete it** (`delete_trigger`, only this session's own) when the work is finished, when the owner stops it, or when only their answer is missing: otherwise it uses tokens every hour for nothing. Set it again when work starts again. Keep it while waiting for a check or a review.
- **One per session.** `my-keep-improving` has its own hourly task, which replaces this one. `my-big-pass` has this one too, beside its resume time. Subagents never set one.

## New subject, new session (owner request 2026-12-23)
One session, one subject, so its context stays small. When the owner brings a new feature, a big fix or an idea to build in a session that is working on something else, or has already finished something else, start it in a new session. No need to ask each time.
- **Stay here** for a follow-up or correction of this session's work, a question, or a small fix (a few edits). If unsure whether it is the same subject, stay.
- **Only for what the owner asks.** One exception (owner, 2026-12-24): the single larger new feature of a `my-big-pass`, which still waits for their yes before going live. Never for Claude's other ideas or `my-keep-improving` rounds, never from a subagent, and never to pass on the task a session was started for.
- **How:** `create_session` with this repo as `source_url`, a clear `title`, and a `prompt` that stands alone: the owner's own words, what attached pictures show, what was already decided or approved (nothing more), the files or facts already found, and which branches are in progress and what they change. One session per subject.
- **Then** tell the owner in one or two lines what was started, with its link, and go back to the current task. Don't do that work here too, and don't watch over it: the owner follows it there.
- **Two sessions at once:** each has its own branch, and follows `docs/HANDOFF.md`, "Start here", point 5. If the new subject changes the same files as unfinished work here, say so in the prompt: the new session starts with the parts that don't, and pulls `main` before the others.
- **If it can't be started,** say so and give the owner the prompt, ready to paste into a new session.

## Skills
- Project skills in `.claude/skills/`: `my-milestone-done`, `my-ship` (merge, then confirm it is live), `my-status` (where things stand), `my-waiting-for-me` (everything that waits for the owner in all sessions and pull requests, approved with one answer), `my-archive-sessions` (which finished sessions can be archived, done with one answer), `my-review-pr` (how every pull request is reviewed; also to check a branch before asking), `my-review-main` (the same review on what is already on `main`, when the owner asks), `my-local-stack`, `my-ai-eval`, `my-add-ui-text`, `my-food-data`, `my-keep-improving` (work alone without going idle; only the owner turns it off), `my-big-pass` (one single in-depth pass over the whole app: agents look, fix, improve and build, then it stops; only the owner starts it). Third-party: `supabase`, `supabase-postgres-best-practices`, `frontend-design` (sources in `.claude/skills/THIRD_PARTY.md`).
- A new project skill's name starts with `my-`, so typing `/my` lists them all (owner, 2026-12-24). Third-party skills keep their names. Older notes use the names without `my-`.
- This file and the Spec win over third-party skills:
  - UI: the mockup and Spec section 11 set the look (dark background, one accent color, the current components). Use `frontend-design` for polish and wording on new screens, not to restyle the app.
  - Supabase: no MCP server and no SQL on the hosted project. Migrations are hand-written in `supabase/migrations/`, tested on the local stack, and reach the hosted project only through the Deploy Supabase workflow, on a merge allowed by "Pull requests and merging" above.
  - Filing feedback issues on other projects' GitHub needs the owner's OK.
