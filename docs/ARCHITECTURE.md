# Architecture and how to add a feature

For whoever develops the app next (a person or Claude Code). It explains how the pieces fit, where the rules live, and the steps to add a feature without breaking the project's rules (CLAUDE.md). The product behaviour is in `docs/SPEC.md`; the reasons behind choices are in `docs/DECISIONS.md`.

## The pieces

```text
Phone (installed web app, offline cache)
  │  supabase-js: sign-in, tables (Row-Level Security), live updates (Realtime)
  │  fetch: Edge Functions with the person's sign-in token
  ▼
Supabase (Canada)
  Postgres ── tables, RLS policies, SQL functions (RPC), Cron jobs, Vault (push keys)
  Edge Functions (Deno) ── analyze-photo, parse-text-update, suggest-recipes, read-recipe-link,
                           send-expiry-push
        │
        ▼
  Google Gemini API (free tier), only from the functions, behind AIProvider
Cloudflare Workers ── serves the built app (apps/web/dist) and its security headers (_headers)
GitHub Actions ── CI, Deploy Supabase, AI eval
```

- **No server of our own.** The app talks to the database directly; Row-Level Security decides what each person can read and change. Anything that must not be trusted to the phone (AI calls, daily limits, invitations, deleting a household) is an Edge Function or a `security definer` SQL function that checks membership itself.
- **Secrets** live only in Supabase (Edge Function secrets, Vault) and GitHub Actions secrets. The app holds only the publishable key. See `.env.example` for the list.

## The app (`apps/web/src`)

| Layer | Where | Rule |
| --- | --- | --- |
| Services | `services/types.ts` (interfaces), `services/supabase.ts` (the only implementation that talks to Supabase) | Every outside service is an interface. Errors become `ServiceError` with a code that has text in `errors.<code>` |
| State | `state/*.tsx` providers: session → households → (per household) inventory, shopping list, saved recipes | Each list loads once, then follows live updates; a copy is cached for offline start (`lib/cache.ts`, read-only offline). Changes show at once and are undone if the server refuses |
| Screens | `pages/`, `components/` | No text in code: everything goes through `i18n/locales/en.json` and `fr-CA.json` (same keys, tested) |
| Helpers | `lib/` | Pure functions (expiry, shelf life, recipe matching, prices, photos, themes), unit-tested |
| Test fakes | `test/fakeServices.ts` | An in-memory version of every service. Screen tests run on it |

`Root.tsx` nests the providers. Changing household remounts the per-household providers (`key={householdId}`), so no state leaks between households.

**Offline:** the service worker (vite-plugin-pwa, Workbox) precaches the app. Lists come from the last copy; changes need a connection and the buttons say so.

**Photos:** resized on the phone (`lib/photos.ts`), sent to `analyze-photo`, never stored or logged anywhere. Scans are paced in the app (4 requests at a time, 13 started per minute) to stay under Gemini's 15 requests a minute.

**Prices:** typed by hand, kept only on the phone (`lib/prices.ts`, `PriceSource` interface for a future store feed). Never in the database.

## The server (`supabase/`)

| Part | Where | Notes |
| --- | --- | --- |
| Tables, policies, SQL functions | `migrations/` (hand-written, never edited once merged; add a new file) | Every table has RLS on. Membership is checked with `is_household_member(household_id)`. Functions that act for a household take `p_household_id` (a person can be in up to 5) |
| Edge Functions | `functions/<name>/index.ts` (thin), logic in `functions/_shared/` | Handlers are written against small interfaces (`UserDb`, `AIProvider`) so they run in Node tests and in Deno |
| AI | `functions/_shared/ai/` | `AIProvider` interface; `GeminiProvider` (models tried in order, retries, time budget) and `FakeProvider` (local and CI). Prompts are versioned (`PROMPT_VERSION`, `RECIPE_PROMPT_VERSION`): bump them and re-run the AI eval on any wording change |
| Limits | `functions/_shared/limits.ts` | Daily AI requests per household (photos 100, typed 60, recipes 40), counted in `ai_usage` by SQL functions and given back when the AI fails or the request is refused |
| Scheduled jobs | Supabase Cron, created in migrations | `expiry-alerts` (hourly), `delete-stale-guests` (daily), `purge-old-rows` (daily) |

### Data model (main tables)

| Table | One row per | Notes |
| --- | --- | --- |
| `profiles` | person | Name, app language, alert settings, time zone |
| `households`, `household_members` | household; person in a household | Name, diet, food-name language; role owner or member |
| `invite_codes` | invitation | "Join" codes (72 h) and "start a household" codes (7 days) |
| `inventory_items` | food item | Soft delete (`deleted_at`) so removals reach other phones; purged after 30 days |
| `shopping_list_items` | list line | Same soft delete |
| `ai_usage` | household, day, kind | The daily AI counts (kept 90 days) |
| `recipe_suggestions` | household, kind of request | The day's answer, shared by the household (kept 7 days) |
| `recipe_sites`, `hidden_recipes`, `saved_recipes` | site; hidden title; kept recipe | Household recipe settings and favorites |
| `stores` | store | Names and addresses only, never prices |
| `push_subscriptions` | phone with alerts on | The address the phone gives; deleted when the push service says it's gone |

## Adding a feature, step by step

1. **Read the Spec and decide where it lives.** If the Spec or Plan doesn't cover a choice, ask the owner (batch the questions).
2. **Database** (if needed): a new migration in `supabase/migrations/` with RLS on, policies for members, `grant` only the columns the app may change, and `security definer` functions with `set search_path = ''` that check membership. Apply it locally with `npx supabase migration up --local`.
3. **Database tests** in `supabase/tests/`: a member can, an outsider can't, and the edge cases. `npm run test:rls`.
4. **Service:** add to the interface in `services/types.ts`, implement it in `services/supabase.ts`, and add the same behaviour to `test/fakeServices.ts`. `supabase/tests/app-services.test.ts` runs the real implementation against the local stack.
5. **State and screens:** a provider or hook in `state/`, screens in `pages/` or `components/`. Text in both languages (the `add-ui-text` skill).
6. **Server logic** (if it calls the AI or must not trust the phone): a handler in `functions/_shared/`, a thin `functions/<name>/index.ts`, and the function in `supabase/config.jsonc` (the Deploy Supabase workflow deploys every function). Unit tests with the fake provider; AI eval cases in `ai/` if the AI's answer matters.
7. **Checks** (the `milestone-done` skill): lint, typecheck, `npm test`, `npm run test:rls`, the browser checks (`e2e/ai.mjs`, `e2e/a11y.mjs`; add the new screen to the accessibility audit), `npm run coverage` for new gaps, phone-size screenshots in both languages.
8. **Docs:** PROGRESS, README (status, use, dev), DECISIONS, SERVICES if a limit changed, `.env.example` if a setting was added.
9. **Branch, push, CI green, then ask the owner before merging.** Merging deploys the app and the database.

## Things that are easy to get wrong

- **Realtime and deletes:** Realtime can't apply RLS to DELETE events, so the app never hard-deletes shared rows; it sets `deleted_at` and the daily job deletes later.
- **Several households:** every query and function call names the household. A function called without one uses the person's only household and refuses with `choose_household` when they have several.
- **The free AI quota is shared** by every household and the AI eval. Run the full eval sparingly (the `ai-eval` skill).
- **Chrome treats app icon files as never changing:** new icons need new file paths (`icons/v2/...`, `ICON_SET` in `lib/accents.ts`).
- **Free plans pause:** Supabase pauses a project after about a week with too few requests, and keeps no backups (see `docs/PLANS-M10.md`, backups).
- **Time zones:** "today" for limits and suggestions is Québec time (`America/Toronto`); web-search counts follow Google's day (Pacific time).
