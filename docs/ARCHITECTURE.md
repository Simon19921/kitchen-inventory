# How the app works: the complete guide

This guide covers the whole Kitchen Inventory app in one place:
- what it does and what it is built with;
- what runs where and why, and what each place holds;
- how a change reaches the live app;
- how the app is tested, backed up and watched, and what it costs.

Part 1 is for the owner and anyone the project is shared with. Parts 2 and 3 are for whoever develops the app next (a person or Claude Code).

Other documents go deeper on one subject:

| Document | Subject |
| --- | --- |
| [`SPEC.md`](SPEC.md) | The product rules |
| [`DECISIONS.md`](DECISIONS.md) | The reasons behind choices |
| [`SERVICES.md`](SERVICES.md) | Free-plan limits |
| [`PRICES.md`](PRICES.md) | Where prices come from |
| [`PROGRESS.md`](PROGRESS.md) | What was built, latest details (older: [`archive/`](archive/README.md)) |
| [`../android/README.md`](../android/README.md) | The Android app |
| [`../ai/README.md`](../ai/README.md) | The AI eval |

Last updated: 2026-12-19.

---

# Part 1: the big picture

## 1. What the app is

The app is a shared kitchen notebook for a household, installed on the phone like an app. It:
- knows what food is in the fridge, the freezer and the pantry;
- warns before food goes bad;
- suggests recipes from what is there and plans the week's meals;
- keeps the shopping list and compares store prices.

Everyone in the household sees the same thing, live.

It is a **web app you install** (a PWA). The same code runs in Chrome on Android, on a computer, and later on iPhone (Safari, "Add to Home Screen"). A small **Android app** wraps it for the few things a web page can't do (section 12).

The AI (Google Gemini) does the reading and the writing:
- It reads photos of the fridge or of groceries, typed sentences ("we finished the milk"), receipts, recipe pages and photos of recipes.
- It writes recipe suggestions.

## 2. The screens

There are five tabs at the bottom, and each one opens other screens.

| Tab | What is there |
| --- | --- |
| **Home** | Today's menu (from the week plan, checked against the inventory), with **We’re back: any leftovers?** after a meal out. What to take out of the freezer tonight for tomorrow. **Leftovers to eat**, folded to one row (Ate a portion, Freeze). After the evening reminder's time, "Anything eaten from the inventory today?". Food expiring soon. "This month": food used up and food thrown out, the money estimate, and **Saved and thrown out**, the foods behind it for any dates (each phone's own history). Items running low |
| **Inventory** | The food by place (Fridge, Freezer, Pantry), folded by type, with search and filters. Several ways to add food (listed below this table). Every AI answer is reviewed before anything is saved. Clear a place, with Undo |
| **Recipes** | Recipe suggestions, saved recipes, the week plan and tools on each recipe card (listed below this table) |
| **List** | The shared shopping list, by store aisle. Your usual items, one tap away. Share the list as text. Lines are ticked off automatically after a groceries photo. **Price Check**: the best price per item and store, from prices you type and free online chain prices |
| **More** | Settings in 7 sections: household (members and their levels, invitations, name, language of food names, usual portions, diet), food and recipes (recipe sites, hidden recipes), expiry alerts (morning time, days before, the evening reminder), stores, color, language (English or French), privacy and your data (export, delete) |

**Adding food to the Inventory:**
- by hand (**These are leftovers** fills in leftovers: category, portions, fridge);
- **Scan**: up to 20 photos of a place, or of groceries to add after shopping;
- **Tell the app**, or the line on Home (2026-12-20: eaten or thrown out, bought, and a recipe like a dish eaten out);
- **barcode**;
- **receipt**.

**The Recipes tab:**
- Suggestions for the next meal from what you have: breakfast, lunch, supper, starter, dessert or snack.
- Filters (time, difficulty, just suggestions, no cooking), remembered from the last visit. With **No cooking**, the fridge's **Leftovers to reheat** come first.
- Ready-made prompts, a chat, Choose ingredients, and seasonal and holiday ideas.
- Add a recipe: a link, pasted text, or up to 3 photos.
- One row opens **Saved recipes and favorites**: search, filters, meal types, and meals without a recipe (a fondue, for example).
- The **Week plan**: filled by hand (a recipe, or **Eating out** for a restaurant or takeout), or by the AI (optionally with leftovers lunches, or workday lunches with no cooking).
- On each recipe card:
  - change the servings;
  - metric units or as written;
  - cooking mode with step timers;
  - I made it (takes the food out of the inventory, then asks about leftovers);
  - ask a question;
  - add the missing items to the list.

All text exists in English and Québec French. The app follows the phone's language, or the one chosen in More.

## 3. The pieces, and where each one runs

```text
              ┌───────────────────────────────────────────────┐
  Phone       │ The app (installed web app, or the Android app)│
              │ keeps: a copy of the lists for offline use,    │
              │ typed prices, color, filters                   │
              └──────┬──────────────────┬──────────────────────┘
                     │                  │ only the barcode number,
   app files         │ data, sign-in,   │ only the foods on the list
   (once, then       │ live changes,    ▼
   cached)           │ AI requests    Open Food Facts · GroceryPulse
                     │                  (straight from the phone)
 ┌───────────────────┴───┐    ┌──────────────────────────────────────────┐
 │ Cloudflare Workers    │    │ Supabase (Canada)                        │
 │ serves the app's      │    │  Postgres database + security rules      │
 │ files at *.workers.dev│    │  Auth (sign-in)   Realtime (live sync)   │
 └───────────────────────┘    │  Edge Functions (9) ──► Google Gemini    │
                              │                     └─► Cloudflare       │
                              │                         Workers AI       │
                              │  Cron (6 jobs)  Vault (push keys)        │
                              └─────────┬──────────────┬─────────────────┘
                                        │ sign-in      │ morning alerts
                                        ▼ emails       ▼
                                      Brevo          Web Push (the
                                                     browser's push service)
 GitHub: code (public repo), checks, deploys; backups, AI eval, error log (private repo)
```

**There is no server of our own to run or pay for:**
- The app's files are static: Cloudflare only hands them out.
- The phone talks straight to the database, and the database's own security rules decide what each person may read and change.
- Jobs that must not be trusted to a phone run on Supabase, as Edge Functions or protected database functions: calling the AI, counting the daily limits, sending alerts, joining a household, deleting one.

## 4. Where everything is hosted, what it holds, and why

Every service is on a free plan. The target cost, and the actual cost, is **$0 a month**. Current limits are in [`SERVICES.md`](SERVICES.md), re-checked before each big milestone.

| Service | What it does here | What it holds | Why this one | Free limits that matter |
| --- | --- | --- | --- | --- |
| **Cloudflare Workers** (static assets) | Serves the app's files at https://kitchen-inventory.simon-charbonneau.workers.dev/ with its security headers. Builds and publishes on every push to `main` | Only the built app (HTML, JavaScript, icons). No data | Free static hosting, unlimited static requests, automatic builds from GitHub, preview versions of branches | Static files free; builds: 3,000 minutes a month (one build takes about a minute) |
| **Supabase** (Free plan, Canada Central) | Database, sign-in, live sync, server functions, scheduled jobs, secret store | Everything a household shares (section 6). No photos, no prices | One free service for Postgres, sign-in, live updates and functions; the security rules live next to the data; the data stays in Canada | 500 MB database, 500,000 function calls a month. **Pauses after about 7 days of low activity** and **keeps no backups** (the weekly backup covers this, section 11) |
| **Google Gemini API** (free tier, Google AI Studio) | The main AI: photos, typed changes, receipts, recipes, recipe links, translations, item checks | Nothing is kept by the app. On the free tier, Google may use requests to improve its products; the privacy notice says so | The best free model for photos of food; one key, called only from the server | Per model, per day: Flash-Lite about 500 requests, Flash about 20. 15 requests a minute |
| **Cloudflare Workers AI** | The second AI, used only when every Gemini model is busy or down | Nothing | Free, no card needed, and run by another company than Google, so both are rarely down at once | 10,000 "neurons" a day (a few hundred requests) |
| **Brevo** | Sends the sign-in and add-email emails for Supabase | Its own send log | Supabase's built-in email only reaches the project's team; Brevo is free and sends to any address | 300 emails a day (Supabase itself sends at most 30 an hour) |
| **Web Push** (the browser's push service) | Delivers the morning expiry alerts to installed web apps | Nothing lasting | Built into Chrome and free; no account | None that matter |
| **GitHub**, public repo `Simon19921/kitchen-inventory` | The code, the automatic checks (CI), the database deploys, the Android APK release | Code and docs only. No secrets, no photos, no personal details | Free, and Actions minutes are unlimited for a public repo | None that matter |
| **GitHub**, private repo `Simon19921/kitchen-inventory-private` | The AI eval with the owner's real photos, the weekly encrypted backup, the error log report | The golden photos and the encrypted backups (kept 90 days) | Private, so nobody else can download the photos or the backups | 2,000 Actions minutes a month (about 10 used); 500 MB of stored files |
| **Open Food Facts** | Barcode → product name, size and category | Nothing from us. The phone sends only the barcode number | Free and open (ODbL), the reference food database | 15 product reads a minute |
| **GroceryPulse** | Free chain prices for about 95 common foods, by city, in Price Check | Nothing from us. The phone asks only for the foods on its own list | The only free price source whose terms allow this ([`PRICES.md`](PRICES.md)) | One request per food per day, no bulk copying |
| **USDA FoodKeeper** and Health Canada times | How long food keeps in the fridge, the freezer and the pantry; built into the app | (Part of the app's files) | Official, free, and nothing to request while the app runs | None |

Dashboards and links for each service are in the README's **Services and dashboards** section.

## 5. Who can do what: accounts, households and levels

- **Invitation only.** Nobody can start using the app without a code. There are two kinds:
  - The owner shares the app: a link with a "start a household" code, valid 7 days.
  - A household member invites someone to join: a "join" code, valid 72 hours.
- **Sign-in** is by a 6-digit code sent by email, or with the invitation alone, without an email. Signing in without an email makes a guest account, which can add an email later. Guest accounts that never join a household are deleted after 2 days.
- **Households:** a person can be in up to 5. Each household has a name, a diet, a language for food names, and usual portions.
- **Levels in a household:**
  - Owner: everything, including deleting the household and handing it over.
  - Manager: everything else, such as members and settings.
  - Member: food, lists and recipes.
  - Recipes and list: no changes to the inventory.

  The database checks the level on every change, so a modified copy of the app can't get around it.

## 6. What is stored, and where

### In the shared database (Supabase)

| Table | One row per | Holds |
| --- | --- | --- |
| `profiles` | person | Name, app language, alert settings (morning time, days ahead, evening reminder on or off and its time), time zone |
| `households` | household | Name, diet, language of food names, usual portions |
| `household_members` | person in a household | Level (owner, manager, member, recipes), the name shown in that household |
| `invite_codes` | invitation | The code, its kind, its expiry |
| `inventory_items` | food item | Name, place, category, amount and unit, expiry date (estimated or chosen), opened, notes. Leftovers are items in the Leftovers category, counted in portions (3 days in the fridge) |
| `shopping_list_items` | list line | Name, amount, ticked |
| `regular_items` | usual item | Items bought often, for the List's one-tap add: usual amount, and the aisle when picked by hand |
| `shopping_settings` | household | The order of the aisles in the household's store |
| `food_outcomes` | household, month, kind | How many foods were used up or thrown out, for "This month" on Home |
| `recipe_sites` | site | The household's recipe sites (four to start) |
| `hidden_recipes` | title | Recipes the household asked not to see again |
| `disliked_foods` | household, food | Foods the household doesn't like: left out of recipe suggestions unless asked for |
| `exact_foods` | household, food | Foods that count only under their own name on the shopping list ("Pain fesse" is not "Pain") |
| `saved_recipes` | saved recipe or meal | The whole card (ingredients, steps, servings, meal type), favorite or not, a note, last made, until when it is planned |
| `meal_plan` | day and meal | The week plan (breakfast, lunch, supper): a saved recipe, its leftovers, or a meal out (restaurant, with an optional name) |
| `recipe_suggestions` | household, kind of request | The day's suggestions, shared by the household so nobody asks twice (kept 7 days) |
| `stores` | store | The grocery chains the household compares (one row per chain; no addresses since 2026-12-20). **Never prices** |
| `push_subscriptions` | phone with alerts on | The address the browser's push service gave |
| `ai_usage` | household, day, kind | The daily AI counts (kept 90 days) |
| `private.web_search_usage` | day | Web-search counts (the feature is off) |
| `diagnostics.app_errors` | error | Kind (a screen's crash, a failed request, or a crash of the Android app itself), code, screen, app version, kind of app and, for a crash, where in the code. **Never** what was typed, names, food, photos or who it was. Kept 30 days; the app can't read it |
| `support.feedback` | message | What a person sends from More → Help and feedback: kind, message, language, technical details if left ticked, and their email **only** if they asked for an answer. Kept 180 days, deleted with the account. The app can only add to it (`send_feedback`, 5 a day); the owner reads it in the Supabase dashboard |

Two more places in Supabase:
- **Auth** keeps the sign-in accounts (email or guest).
- **Vault** keeps the Web Push keys and the hourly job's secret.

### Only on the phone

- A copy of the household's lists, so the app opens without a connection (read-only offline).
- **Prices:** those typed by hand, and the online prices read that day. CLAUDE.md forbids prices in the shared database.
- Choices: the color, the recipe and saved-recipe filters, the week-plan generator's choices, the Price Check city, a pending invitation.
- Answers already given: the meals out asked about ("We’re back"), the day "Anything to update?" was opened, and whether the evening reminder was offered.
- In the Android app only: the alerts (and evening reminders) planned for the next two weeks.

### Never anywhere

**Photos** (food, groceries, receipts, recipe pages) are:
- shrunk on the phone;
- sent once to the AI, through the server;
- never stored or logged, on the phone or on the server.

Typed sentences, recipes and the inventory sent to the AI are never logged either.

---

# Part 2: how it is built

## 7. The tech stack, and why

| Part | Choice | Why |
| --- | --- | --- |
| App | **React 19 + TypeScript**, built with **Vite 8** | The most common, best-documented choice. TypeScript catches mistakes before they ship |
| Look | **Tailwind CSS 4**: dark background, one accent color the person picks | Matches the mockup (`docs/ui/mockup.png`, Spec section 11) with little custom CSS |
| Navigation | **react-router 7** | Standard. Every screen has its own address, so the back button and links work |
| Text | **i18next**: English (`en`) and Québec French (`fr-CA`) | A test fails if a key is missing in one language |
| Installable and offline | **vite-plugin-pwa** (Workbox) | Makes the service worker that caches the app, the manifest and the share target |
| Database client | **supabase-js** | Sign-in, tables and live updates in one library |
| Server functions | **Deno** (Supabase Edge Functions) | Runs next to the database; no server to manage |
| AI | **Gemini API** over plain HTTPS; **Cloudflare Workers AI** as the fallback | No SDK needed. Both sit behind one `AIProvider` interface |
| Tests | **Vitest** (jsdom, Testing Library); **Playwright** for browser checks; **axe-core** for accessibility | Fast unit tests, and real-browser checks on the built app |
| Android | A plain **Java** WebView app, with no libraries | Small, free, nothing to keep up to date |

Every outside service sits behind an interface, so any of them can be replaced without touching the screens:
- `services/types.ts` in the app (database, sign-in, functions);
- `AIProvider` on the server;
- `ProductLookup` for barcodes;
- `PriceSource` for prices.

## 8. The frontend (`apps/web`)

### Layers

| Layer | Where | Rule |
| --- | --- | --- |
| Services | `src/services/types.ts` (interfaces), `src/services/supabase.ts` (the only code that talks to Supabase) | Errors become a `ServiceError` with a code. Every code has a sentence in `errors.<code>` |
| State | `src/state/`: session → households → per household: inventory, shopping list, saved recipes, week plan, stores, alerts | Each list loads once, then follows live changes. A copy is saved for offline start. Changes show at once, and are undone if the server refuses them |
| Screens | `src/pages/` (one file per screen), `src/components/` | No text in the code: everything goes through `src/i18n/locales/en.json` and `fr-CA.json` |
| Helpers | `src/lib/` | Pure, unit-tested functions: expiry and shelf life, recipe matching and scaling, metric units, prices, photos, the week, themes, push, export, the error log, app updates |
| Test fakes | `src/test/fakeServices.ts` | An in-memory version of every service. Screen tests run on it |

`Root.tsx` nests the providers. Switching household remounts the per-household providers (`key={householdId}`), so nothing carries over from one household to another.

### Starting fast (2026-12-22)

- Only Home comes with the start. Every other screen is its own file (`lib/lazyPage.tsx`), and so is each language. Once the food is on screen, the rest is fetched in the background (`components/LoadTheRest.tsx`) and kept for offline use.
- A person already signed in sees the phone's copy of the household at once, while the server is asked. The server's answer then replaces it.
- A screen's file missing after an update makes the app reload once, never in a loop.

### Live sync

Every list subscribes to Supabase Realtime. A change on one phone reaches the others in under a second (measured by `e2e/sync.mjs`).

Removals are "soft": they set a `deleted_at` date, because Realtime can't apply the security rules to real deletes. The daily clean-up deletes them for good after 7 days.

### Offline

The service worker keeps the app's files, so the app opens without a connection. The lists come from the last saved copy (`lib/cache.ts`, in the phone's local storage). Changes need a connection, and the buttons say so.

### Updates

A new version downloads in the background. The open app checks for one every 30 minutes and each time it comes back on screen (`lib/appUpdate.ts`). It switches only at a safe moment: on a main screen, with nothing being typed, reviewed or cooked.

### Security headers

The build writes `dist/_headers` (Content-Security-Policy and others) for its Supabase project (`lib/securityHeaders.ts`). Cloudflare sends them with every page. The page may talk only to its own Supabase project and the few services listed in section 4.

### Photos

Photos are resized on the phone (`lib/photos.ts`) and sent to `analyze-photo`. The app paces a scan (4 photos at a time, 13 started a minute) to stay under Gemini's 15 requests a minute.

## 9. The backend (`supabase/`)

### Database rules

- **Migrations:** 24 hand-written files in `supabase/migrations/`, applied in order. A merged migration is never edited; a fix is a new file.
- **Row-Level Security is on for every table:**
  - A person reads and changes only their own households' rows (`is_household_member`).
  - The level decides which changes are allowed (`can_edit_inventory`, `can_manage_household`).
- **The app may change only the columns it is granted.**
- **Sensitive actions are `security definer` SQL functions** that check membership themselves: joining, inviting, leaving, removing a member, changing a level, deleting a household, counting AI use, logging an error.
- **Limits:** 5 households per person, and caps per household on saved recipes, list lines, stores, recipe sites and usual items.

### Edge Functions

- Each function is a thin `functions/<name>/index.ts`. The logic is in `functions/_shared/`, written against small interfaces, so it runs both in Deno and in Node tests.
- Every function checks the person's sign-in and membership.
- An AI function counts the household's daily limit before calling the AI, and gives the request back if the AI fails.

| Function | What it does |
| --- | --- |
| `analyze-photo` | Reads a photo of a place, groceries, a receipt or a recipe page. Returns proposed changes, or a recipe card |
| `parse-text-update` | Turns a typed sentence into changes ("we finished the milk") |
| `check-item` | After a rename, suggests the category and amount that fit the new name |
| `translate-names` | Puts food and saved-recipe names in the household's language |
| `suggest-recipes` | Suggestions, ready-made prompts, chat, chosen ingredients, seasonal ideas and the week-plan generator. Checks every ingredient against the real inventory |
| `read-recipe-link` | Reads a recipe page with Gemini's URL context (Google fetches the page; this server never does), or reads the text the Android app sends |
| `ask-recipe` | Answers one question about a recipe card, with the household's food |
| `edit-recipe` | Changes a saved recipe the way the person asks, with all that follows; the app shows it in the editor and saves nothing before Save |
| `read-flyer` | Reads the food deals on flyer pages (photos or screenshots) and matches them to the shopping list's lines; the prices go back to the phone only |
| `read-list` | Reads the lines of a grocery list on paper (photos). The app shows them to check and adds only the ticked ones |
| `send-expiry-push` | Sends the morning alerts, the evening reminders and the test alert (Web Push) |

### Scheduled jobs (Supabase Cron, created by migrations)

Times are UTC.

| Job | When | What |
| --- | --- | --- |
| `expiry-alerts` | Every hour at :07 | Calls `send-expiry-push`, which sends the morning alerts (`due_expiry_alerts`) and the evening reminders (`due_eat_reminders`) that are due |
| `purge-old-rows` | Daily, 08:41 | Deletes: removed items and list lines after 7 days; suggestions after 7 days; AI counts after 90 days; invitations 30 days after they expire |
| `purge-meal-plan` | Daily, 08:43 | Deletes week-plan days more than 7 days past |
| `purge-planned-recipes` | Daily, 08:44 | Deletes recipes the week-plan generator added, once their day has passed, unless they were starred |
| `purge-app-errors` | Daily, 08:51 | Deletes error lines after 30 days |
| `purge-feedback` | Daily, 08:53 | Deletes feedback after 180 days |
| `delete-stale-guests` | Daily, 09:23 | Deletes guest accounts that never joined a household, 2 days after sign-in |

### The AI

- **Providers:**
  - `GeminiProvider` tries the models in order, with retries and a time limit.
  - When every Gemini model is busy or down, `FallbackProvider` hands the request to `WorkersAIProvider`.
  - `FakeProvider` gives canned answers on a computer and in CI.
- **Models, best first.** A Supabase secret can change each list without a new release.
  - Photos: `gemini-3.1-flash-lite` → `3.5-flash-lite` → `3.8-flash` → `3.6-flash` → `3-flash-preview`.
  - Text: `3.1-flash-lite` → `3.5-flash-lite` → `3.8-flash`.
  - Fallback: Llama 4 Scout, Mistral Small 3.1, Llama 3.3.
  - Google Search is off: this project has no free search quota.
- **Answers are checked in code**, not trusted:
  - fixed JSON schemas;
  - food matched to real inventory items;
  - amounts and units cleaned up;
  - filters and hidden recipes enforced.
- **Recipes are streamed:** one request to Gemini, and each recipe goes to the app as soon as it is complete and has passed the checks (`_shared/ai/recipes/stream.ts`, `lib/sse.ts`). An app that doesn't ask for this gets the whole answer at once. Leaving the screen doesn't lose the set: the server finishes it and keeps it for the day.
- **Daily limits per household:** 100 photos, 60 typed changes, 40 recipe requests. The free Gemini quota is shared by every household and the AI eval.
- **Prompts are versioned** (`PROMPT_VERSION`, `RECIPE_PROMPT_VERSION`). Any change of wording bumps the version and should be scored by the AI eval.
- **AI eval** (`ai/`):
  - It scores typed sentences, recipe cases, and the owner's real photos (kept in the private repo).
  - Last scores: typed changes 100%, photos 85% right, recipes 100%.
  - It runs by hand in the private repo, because it uses the real quota.

## 10. How a change reaches the live app

```text
 branch ──push──► CI (lint, types, tests, database tests, browser tests)
                    │ green
                    ▼
 merge to main ─┬─► Cloudflare builds the app and publishes it (a minute or two)
                ├─► Deploy Supabase (only if supabase/ changed): migrations,
                │   sign-in settings and email templates, the 8 functions
                └─► Android app (only if android/ changed): builds and publishes the APK
 Phones switch to the new version at the next safe moment (section 8).
```

| Workflow | Repo | When | What |
| --- | --- | --- | --- |
| **CI** (`ci.yml`) | public | Every push, except docs-only. A newer push cancels the older run | The jobs listed under this table. On a branch, only those the change can affect; on `main` or by hand, all of them |
| **Claude review** (`claude-review.yml`) | public | Every pull request to `main` that is not a draft, 3 minutes after each push, unless another push comes (**Start Claude review**, `claude-review-start.yml`, asks for it; **Ask again for Claude reviews**, `claude-review-again.yml`, set for every hour when there was no answer, but GitHub often starts it only every 4 to 8 hours; one at a time, oldest first) | A quick reviewer of the whole change, plus security, saved data and food dates when their files or words change (all 15 subjects with the label `full-review`; documents only: approved without a reviewer), read it side by side; when all approve, the commit gets **Second Look approval**, written by the owner's app, which `main` requires, then **Claude approval**, which says the same. The ones for screens also look at the pictures CI took. The scripts and the method come from the public repo [claude-tools](https://github.com/Simon19921/claude-tools), shared by all projects. Always runs as it is on `main`, there and here, so a change can't alter its own review |
| **Check the reviewers** (`check-reviewers.yml`) | public | A push that changes `.claude/` or `.github/claude-review.json` | Tests that the reviewers fit together, and that the list calls the right ones. That they never approve by mistake is tested in claude-tools, where the scripts are |
| **Deploy Supabase** (`deploy-supabase.yml`) | public | A push to `main` that changes `supabase/`, or by hand | `supabase db push`, `config push`, `functions deploy` (every function) |
| **Android app** (`android.yml`) | public | A push to `main` that changes `android/`, or by hand | Builds the APK. On `main`, signs it and puts it on the "Android app" release (this waits for the signing-key secrets) |
| **AI eval** (`ai-eval.yml`) | private | By hand | Scores the AI on the golden photos and cases |
| **Backup** (`backup.yml`) | private | Sundays at 07:41 UTC, or by hand | An encrypted copy of the whole database |
| **Error log** (`errors.yml`) | private | By hand | A summary of the last 30 days of errors |

**The CI jobs:**
- `changes`: on a branch, compares it with `main` and skips the jobs below that the change can't affect (`.github/ci/select.mjs`). Any doubt runs them all.
- `check`: lint, type checks, app and function tests, build.
- `rls`: starts a local Supabase and runs the database tests.
- `e2e`: opens the built app in a phone-size browser, in two parts side by side: `screens` checks every screen's accessibility in both languages; `flows` tests scanning, typed changes, narrow phones, two people at once, no connection and Back. It keeps the pictures for 5 days, one of every screen (made-up food only).

Branches get Cloudflare preview versions. Changes reach the hosted database only through Deploy Supabase: nobody runs SQL on it by hand.

## 11. Secrets, backups and watching for errors

### Secrets

Secrets are never in the repo, never in the app's code and never in chat. The full list is in `.env.example`.

| Secret | Where it lives |
| --- | --- |
| Supabase access token, database password | GitHub Actions secrets (both repos) |
| Gemini key | Supabase function secrets (for the app) and private repo secrets (for the eval) |
| Cloudflare Workers AI account and token | The same two places |
| Brevo SMTP key | Supabase Auth SMTP settings only |
| Web Push keys, the hourly job's secret | Supabase Vault. Made automatically; nobody sees them |
| Backup passphrase | Private repo secret, and the owner's password manager |
| Claude reviewer's token | Public repo secrets (`CLAUDE_CODE_OAUTH_TOKEN`), lasts one year |
| Key of the GitHub app **Second Look Reviewer** (the name on the reviews and the status **Second Look approval**; without it nothing is approved) | Public repo secrets (`REVIEWER_APP_PRIVATE_KEY`), doesn't expire |
| Android signing key and its password | Public repo secrets (the owner adds them) |
| Supabase URL and publishable key | In the app (`apps/web/.env.production`). Public by design: the security rules protect the data |

### Backups

Supabase's free plan keeps no backups, so the **Backup** workflow does it:
- It copies the whole database every Sunday: accounts, households, every row.
- It encrypts the copy (AES-256, with the passphrase) and keeps it 90 days.
- `supabase/backup/restore.sh` puts a backup back into an empty database. Tested on the local stack.

The restore steps are in the README, under **How deployment works**.

### Error log

When a screen crashes or a request fails unexpectedly, the app writes one line with codes only (section 6). Errors outside a screen (background work, unhandled promises) count too. When the Android app's own Java code crashes, or the web page's process dies, the app keeps one line on the phone and the page sends it the next time it opens with someone signed in. The **Error log** workflow summarizes them: the most frequent errors and the latest 100.

### Usage

Supabase, Cloudflare, Google AI Studio and GitHub each have a usage page (README, **Services and dashboards**). When a household reaches a daily limit, the app says so clearly. The counts start again at midnight, Québec time.

## 12. Android and iPhone

- **Android, installed from Chrome** (the main way): the full app, offline use, morning alerts by Web Push, and sharing a link to the app.
- **The Android app** (`android/`): a free APK from the GitHub release, with no Play Store listing.
  - It is a WebView around the live site, so web updates need no new APK.
  - It adds **Use this recipe** on any page opened inside it, and Share → Kitchen Inventory.
  - It opens the camera and the photo picker, and keeps the screen on in cooking mode.
  - It plans the alerts on the phone, because its WebView can't receive Web Push.
  - Publishing waits for the signing key.
- **iPhone** (M10, later): the same web app, added to the Home Screen from Safari. Alerts work only in that installed app. The plans are in [`PLANS-M10.md`](PLANS-M10.md).

## 13. Testing

| Kind | Count (2026-12-19) | Where it runs |
| --- | --- | --- |
| App tests (screens on the fake services, helpers) | 486, in 48 files | `npm test`, CI |
| Function tests (handlers, AI providers, prompts, alerts) | 199 | `npm run test:functions`, CI |
| Database tests (security rules, live sync, SQL functions, the real app services) | 22 files | `npm run test:rls` on a local Supabase, CI |
| Browser checks (scan, typed changes, sync, offline, Back, accessibility of every screen in English and French) | | `e2e/`, CI. Invitations by hand |
| AI eval | Typed changes, photos, recipes | The private repo, by hand |
| Phone checks | Listed in [`PHONE-TESTS.md`](PHONE-TESTS.md) | The owner's phone |

## 14. Costs and risks

- **Cost: $0 a month.** There is no billing account anywhere. The only paid option ever considered is a Google Play listing (25 USD once), and it isn't used.
- **Supabase pauses** a free project after about a week with little use. Opening the app now and then is enough. A paused project is restored from the dashboard.
- **The free AI quota is shared** by every household. With many households, the 500 daily requests per model could run out. Three things soften this: the per-household limits, the model order and the Workers AI fallback.
- **Models get retired.** The model lists are settings (Supabase secrets), so a retired model is replaced without a release. Gemini 3.1 Flash-Lite shuts down in May 2027 at the earliest.
- **Free plans change.** The limits are re-checked before big milestones and written in [`SERVICES.md`](SERVICES.md).
- **Store prices:** no grocery chain allows reading its prices. Prices are typed by hand, or come from GroceryPulse within its terms.

---

# Part 3: working on the code

## Repository layout

```text
apps/web          The app (React, TypeScript, Vite, Tailwind)
supabase/         migrations/, functions/, tests/, templates/ (emails), backup/, diagnostics/, config.jsonc
android/          The Android app (Java WebView)
ai/               The AI eval (cases and scoring; the photos are in the private repo)
data/foodkeeper/  USDA FoodKeeper data and the script that makes the shelf-life table
data/typical-prices/  The script that makes the average price table (money saved) from Statistics Canada
e2e/              Browser checks (Playwright)
docs/             Spec, progress, decisions, services, prices, plans, phone tests, this guide
.claude/skills/   Instructions Claude follows every session
wrangler.jsonc    Cloudflare deploy settings
```

The dev commands are in the README, under **Develop**.

## Adding a feature, step by step

1. **Read the Spec and decide where the feature lives.** If the Spec or the Plan doesn't cover a choice, ask the owner (batch the questions).
2. **Database** (if needed): a new migration in `supabase/migrations/`:
   - RLS on, with policies for members at the right level;
   - `grant` only the columns the app may change;
   - `security definer` functions with `set search_path = ''` that check membership.

   Apply it locally with `npx supabase migration up --local`.
3. **Database tests** in `supabase/tests/`: a member can, an outsider can't, a lower level can't, plus the edge cases. Run `npm run test:rls`.
4. **Service:** add to the interface in `services/types.ts`, implement it in `services/supabase.ts`, and add the same behaviour to `test/fakeServices.ts`. `supabase/tests/app-services.test.ts` runs the real implementation against the local stack.
5. **State and screens:** a provider or hook in `state/`, screens in `pages/` or `components/`. Text in both languages (the `my-add-ui-text` skill).
6. **Server logic** (if it calls the AI or must not trust the phone):
   - a handler in `functions/_shared/`, and a thin `functions/<name>/index.ts`;
   - the function in `supabase/config.jsonc` (Deploy Supabase deploys every function);
   - unit tests with the fake provider;
   - AI eval cases in `ai/` if the AI's answer matters, and a prompt version bump.
7. **Checks** (the `my-milestone-done` skill):
   - lint, typecheck, `npm test`, `npm run test:rls`;
   - the browser checks (`e2e/ai.mjs`, `e2e/a11y.mjs`); add any new screen to the accessibility audit;
   - `npm run coverage` for new gaps;
   - phone-size screenshots in both languages.
8. **Docs:** PROGRESS, README (status, use, dev), DECISIONS, SERVICES if a limit changed, `.env.example` if a setting was added, and this guide if a piece, a table or a service changed.
9. **Branch, push, CI green, then merge** under the owner's current rule. Merging deploys the app and the database.

## Things that are easy to get wrong

- **Realtime and deletes:** Realtime can't apply RLS to DELETE events. So the app never hard-deletes shared rows: it sets `deleted_at`, and the daily job deletes them later.
- **Several households:** every query and function call names the household. A function called without one uses the person's only household, and refuses with `choose_household` when they have several.
- **Levels:** "Recipes and list" members can't change the inventory. Check `can_edit_inventory` in SQL, not only on the screen.
- **The free AI quota is shared** by every household and the AI eval. Run the full eval sparingly (the `my-ai-eval` skill).
- **French plurals:** i18next needs `_one`, `_other` and `_many` keys in French. The "same keys" test catches a missing one.
- **Chrome treats app icon files as never changing:** new icons need new file paths (`icons/v2/...`, `ICON_SET` in `lib/accents.ts`).
- **The week plan's meals** are breakfast, lunch and supper (a database check). Starters, desserts and snacks are recipe types, not planned meals.
- **Free plans pause:** Supabase pauses a project after about a week with too few requests, and keeps no backups.
- **Time zones:** "today" for limits and suggestions is Québec time (`America/Toronto`). Web-search counts follow Google's day (Pacific time).
- **Personal details** never go in the public repo: no photos (`ai/golden/` is ignored), no addresses, no real names in tests.
