# Kitchen Inventory & Recipe App

Read `docs/SPEC.md` before doing anything. It holds the product spec (first part) and the development plan (second part, "Development Plan and PC Requirements"). The UI reference is `docs/ui/mockup.png`, explained in Spec section 11. Where the picture and the text differ, the text wins.

## How to work
- Build one milestone at a time (M0 to M10), in order. Stop when its "Done when" test passes, then wait for the owner.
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

## Stack (from the plan)
Installable web app (PWA) with React, TypeScript, Vite, and Tailwind CSS. Supabase (Postgres, Auth, Realtime, Edge Functions). Gemini API free tier, called only from Edge Functions behind an `AIProvider` interface. Android first, iPhone later (M10).

## Owner tasks you cannot do
Creating accounts (GitHub, Supabase, Google AI Studio, hosting), adding API keys, and testing on the owner's Android phone.

## Skills
- Project skills in `.claude/skills/`: `milestone-done`, `local-stack`, `ai-eval`, `add-ui-text`. Third-party: `supabase`, `supabase-postgres-best-practices`, `frontend-design` (sources in `.claude/skills/THIRD_PARTY.md`).
- This file and the Spec win over third-party skills:
  - UI: the mockup and Spec section 11 set the look (dark background, one accent color, the current components). Use `frontend-design` for polish and wording on new screens, not to restyle the app.
  - Supabase: no MCP server and no SQL on the hosted project. Migrations are hand-written in `supabase/migrations/`, tested on the local stack, and reach the hosted project only through the Deploy Supabase workflow after the owner approves a merge.
  - Filing feedback issues on other projects' GitHub needs the owner's OK.
