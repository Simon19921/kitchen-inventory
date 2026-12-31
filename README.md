# Kitchen Inventory / Inventaire cuisine

A shared fridge, freezer and pantry tracker for a household, with recipe ideas from what you have and price checks at Québec grocery chains (Metro, Super C, Maxi, IGA and more). English and French. It is an installable web app (PWA): Android first, iPhone later, no app store.

**How it all works** (features, tech stack, what is hosted where and why, data, deployment, secrets, backups, costs): [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

**Live app:** https://kitchen-inventory.simon-charbonneau.workers.dev/

> **Waiting on the owner** (steps in [`docs/PHONE-TESTS.md`](docs/PHONE-TESTS.md#6-on-a-computer), "On a computer")
> 1. **Sent, waiting for their answer:** the request to GitHub Support to clear the old commits (nothing to do: ["Waiting on others"](docs/PHONE-TESTS.md#waiting-on-others-nothing-to-do)).
> 2. **Before January 2027:** the Android signing key, then Google's free app registration.
> 3. **After January 1:** the private repo's secrets, so the weekly backup and the error log summary run again (paused since its free Actions minutes ran out).

> **What is left to do, for a new session:** [`docs/HANDOFF.md`](docs/HANDOFF.md)
>
> Personal project. Built milestone by milestone (M0 to M10) following `docs/SPEC.md`. See [Status](#status) for what works today.

---

## Use the app

### Install it

| Phone | Steps |
| --- | --- |
| **Android** (Chrome) | Open the live link, tap **⋮** → **Add to Home screen** (or **Install app**) → **Install**. |
| **iPhone** (Safari, iOS 16.4+) | Open the live link, tap **Share** (square with an arrow) → **Add to Home Screen** → **Add**. |
| **Android app** (optional, free) | **Not available yet.** The same app with **Use this recipe** on any recipe page opened inside it. Once published, on the phone: [Releases → **Android app**](https://github.com/Simon19921/kitchen-inventory/releases/tag/android) → `kitchen-inventory.apk`, open it, allow installing from Chrome, **Install**. It shows its own expiry alerts (planned from the food it saw when last opened). Details: [`android/README.md`](android/README.md). |

The installed app updates itself, without closing it: while it is open (and online) it looks for a new version every 30 minutes and each time it comes back on screen, then switches at a safe moment: right after opening or coming back after a while, or when you move to Home, Inventory, Recipes, List or More (never in the middle of a scan, a form, typed text or cooking mode). The switch is a quick reload of the screen. It opens offline with the last loaded screens.

### Sign in and share a household (from M1)

1. Enter your email and tap **Send me a code**. The email (sent through Brevo, possibly from a `…brevosend.com` address: check spam the first time) has a **6-digit code** to type in the app, and a link. On iPhone, use the code: a Home Screen app does not share sign-in with Safari.
2. First time: enter your name, then **Create a household**.
3. The Home screen shows how to install the app on this phone (dismiss with **Not now**).

**Every feature, explained:** [`docs/GUIDE.md`](docs/GUIDE.md).

### Invite someone

The app is **by invitation only**: a new account needs a code to start or join a household. Both options are under **More** and open the phone's share menu (email, SMS, Messenger…). The message explains every step and includes the code.

**The invited person needs no email or password** (since 2026-12-18): open the link, install the app, open it, tap **Continue with my invitation** (or type the code on the first screen), type their name, then **Join household** or **Create household**. They can add an email later in **More → Account**, so they can sign in again on a new phone. People who already have an account sign in with their email under **Already have an account?**.

| Option | Use it for | What the link does |
| --- | --- | --- |
| **Share the invite** | The person you live with: they join **your** household | `…/join/CODE`: install, **Continue with my invitation**, type a name, **Join household**. The code works once and expires after 72 hours. |
| **Share the app** | Family or friends: they get **their own, separate** household | `…/join/CODE`: install, **Continue with my invitation**, type a name and a household name, **Create household**. Each share makes a new one-time code, valid 7 days (at most 10 waiting at once). |

Someone who signs in by email without a code sees **You need an invitation** and can type the code from the message.

**Several households (M10, live since 2026-12-18):** one person can be in up to 5 households, for example their home and a cottage, or their parents'. Each keeps its own inventory, lists, recipes, stores and AI limits. In **More → Household → Your households**: **Open** another household, **Join another household** with its invitation code, or **Start another household** (no code needed once you are in one). With more than one, Home shows a row of buttons to switch; the phone remembers which one is open. An invite link opened by someone already in a household waits on Home (**See the invitation**). Leaving one household opens another. Morning alerts name each item's household when they come from more than one.

**Account without an email (guest):** More → Account says so and offers **Add your email (optional)**: type it, then the 6-digit code from the email. Signing out a guest account asks first, because without an email there is no way back into it (a new invitation is needed). Guest accounts that never joined a household are deleted after 2 days.

**No member left to invite (fresh project)?** In the Supabase dashboard → SQL Editor, run `select code from public.admin_app_invite();` and send the code; it starts one household and lasts 7 days.

On iPhone, the installed app doesn't share Safari's storage: someone who continued in Safari before installing must sign in again in the installed app (with the email they added, or a new invitation). Installing first, as the message says, avoids it.

### Let someone test it

- Use **More → Household → Share the app** (their own household) or **More → Household → Share the invite** (yours). They need only the code: no email. Anyone can open the app, but without an invitation code an account can't do anything. Emails (sign-in, adding an email) go through Brevo: up to 30 per hour for the app and 300 per day.
- If they add an email or sign in by email, tell them to check their spam folder for the first email.
- Each household is private: other households cannot see it.
- The AI features (from M3) run on the Gemini free tier, shared by all households: photos and typed changes go first to the Flash-Lite models (500 requests a day each, one photo per request), then to the three Flash models (about 20 a day each). Google may use the prompts and photos to improve its products, so only take photos of food, not people or documents. When every Gemini model is busy, photos and typed changes go to **Cloudflare Workers AI** instead (free, 10,000 "neurons" a day, no training on the data); it is less accurate (it finds about half as much food), so check its list more closely.
- Sign-up is by invitation only, so strangers who find the address can't use the app or its free AI quota.

---
## Status

Everything planned up to M9 is live, and most of M10. Detailed history: [`docs/PROGRESS.md`](docs/PROGRESS.md).

| Part | State |
| --- | --- |
| Inventory, photo, receipt and barcode scans, typed changes, live sync, offline reading | Live |
| Expiry dates, morning alerts, leftovers, evening reminder, thawing alert | Live |
| Recipes, saved recipes, week plan, cooking mode, Chef Popote | Live. Recipes found *inside* a website stay off: Google Search isn't free for this project |
| Money saved and thrown out: the amounts on Home, and the list of foods behind them for any dates | Live. An estimate, kept on each phone |
| Correcting a food in that list after a mistake: used up or thrown out, the quantity, the price | Built, waiting for the owner's yes |
| Shopping list, Price Check | Live. The list follows the order of your store’s aisles, and a list written on paper can be scanned into it. Online prices are city estimates per chain; Metro and Super C have none (typed, receipt or flyer prices) |
| Several households, member levels, guests by invitation code | Live |
| Android app (APK) | Built and tested, **not published yet**: waits for the signing key |
| iPhone, public release, app stores | Plans only ([`PLANS-M10`](docs/PLANS-M10.md), [`PLAN-PUBLIC`](docs/PLAN-PUBLIC.md)) |
| Weekly backup, error log summary | **Paused** until January 1 (private repo minutes) |

### Phone checks for the owner

Everything only the owner can do (phone checks, GitHub settings, the Android signing key) is in one checklist, with steps and what you should see: **[`docs/PHONE-TESTS.md`](docs/PHONE-TESTS.md)**. Tick the boxes there, or tell Claude the check's number ("R4 works"). The "Owner checks" in `docs/PROGRESS.md` are the history of what each change asked for.

---

## Services and dashboards

Everything runs on free tiers (target: $0/month). Current limits: [`docs/SERVICES.md`](docs/SERVICES.md).

| Service | Used for | Links |
| --- | --- | --- |
| **GitHub** | Code, automatic checks, database deploys | Repo: https://github.com/Simon19921/kitchen-inventory · Checks: https://github.com/Simon19921/kitchen-inventory/actions · Security scan results (only you can see them): https://github.com/Simon19921/kitchen-inventory/security · Secrets: https://github.com/Simon19921/kitchen-inventory/settings/secrets/actions |
| **Cloudflare** (Workers, static assets) | Hosting the app at `*.workers.dev`; rebuilds on every push to `main` | Dashboard: https://dash.cloudflare.com/?to=/:account/workers-and-pages · Limits: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ |
| **Supabase** | Database, sign-in, real-time sync, server functions | Project (ref `ihwebxsskudvqfnteylm`, region Canada Central): https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm · Auth users: https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/auth/users · Edge Functions (logs): https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/functions · Function secrets: https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/functions/secrets · Team (who can receive sign-in emails): https://supabase.com/dashboard/org/_/team · Access tokens: https://supabase.com/dashboard/account/tokens · Pricing: https://supabase.com/pricing · Docs: https://supabase.com/docs |
| **Brevo** (free email) | Sending sign-in emails (custom SMTP for Supabase) | Dashboard: https://app.brevo.com · SMTP key: Brevo → your name (top right) → **SMTP & API** → **SMTP** tab · Supabase SMTP settings: https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/auth/smtp |
| **Google AI Studio** (Gemini API) | Photo recognition, text updates, recipes (from M3) | API keys: https://aistudio.google.com/apikey · Usage and rate limits: https://aistudio.google.com/usage · Docs: https://ai.google.dev/gemini-api/docs/rate-limits |

Who holds which secret (never in this repo or in the chat):

| Secret | Where it lives |
| --- | --- |
| Supabase access token, database password | GitHub → Settings → Secrets and variables → Actions (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`; **variable** `SUPABASE_PROJECT_REF` = `ihwebxsskudvqfnteylm`, in the Variables tab), in this repo (deploys) and in the private repo `Simon19921/kitchen-inventory-private` (backup, error log) |
| Claude reviewer's token | This repo's Actions secrets (`CLAUDE_CODE_OAUTH_TOKEN`). It uses the owner's Claude plan and lasts one year; how to make a new one: [`docs/PHONE-TESTS.md`](docs/PHONE-TESTS.md), part 6 |
| Claude reviewer's name and approval | GitHub app **Second Look Reviewer** in the owner's account (https://github.com/settings/apps/second-look-reviewer). Its key is in this repo's Actions secrets (`REVIEWER_APP_PRIVATE_KEY`) and doesn't expire. Needed: without it no pull request is approved, so nothing can be merged (`docs/DECISIONS.md`, "The app writes the approval too") |
| Brevo SMTP key | Supabase → Authentication → SMTP settings only (not in GitHub, not in `supabase/config.jsonc`) |
| Gemini API key (M3) | Supabase → Edge Functions → Secrets (`GEMINI_API_KEY`, used by the app) and Actions secrets (`GEMINI_API_KEY`, used only by the **AI eval** workflows) in the private repo `Simon19921/kitchen-inventory-private` (photos) and, to run the other parts here, in this repo (Settings → Secrets and variables → Actions). Optional Supabase secrets `GEMINI_VISION_MODELS` / `GEMINI_TEXT_MODELS` / `GEMINI_RECIPE_MODELS` / `GEMINI_SEARCH_MODELS` (comma-separated model IDs, best first) override the default model lists without a code change |
| Web Push keys and the hourly job's secret (M4) | Made automatically (no one types or sees them) and kept in Supabase Vault (project dashboard → **Integrations → Vault**). The public key is sent to the app on request. The hourly job and its past runs: **Integrations → Cron** |
| Backup passphrase | the private repo `Simon19921/kitchen-inventory-private` → Actions secrets (`BACKUP_PASSPHRASE`), made up by the owner and kept in their password manager: without it no backup can be opened |
| Cloudflare Workers AI (second AI) | Two copies: Supabase → Edge Functions → Secrets and the private repo `Simon19921/kitchen-inventory-private` → Actions secrets, for the AI eval (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`; a Workers AI token, Read and Edit). Optional `WORKERS_AI_VISION_MODELS` / `WORKERS_AI_TEXT_MODELS`. Remove the two secrets to turn the fallback off |
| Supabase URL and publishable key | Committed in `apps/web/.env.production`: public by design, the database's Row-Level Security protects the data |

---

## How deployment works

- **Every change goes through a pull request.** Independent Claudes review it: one quick reviewer of the whole change, plus security, saved data and food dates when their files change; the other subjects of the 15 look in a review of `main`, or on a pull request with the label `full-review` (GitHub Actions workflow **Claude review**, `.github/workflows/claude-review.yml`, started by `claude-review-start.yml`; the scripts and the method, shared by all the owner's projects: https://github.com/Simon19921/claude-tools; who looks at what here: `.github/claude-review.json`; each subject: the skills `.claude/skills/my-review-<subject>`), and approve it or ask for changes. All must approve. `main` accepts only a commit with its **Second Look approval**: https://github.com/Simon19921/kitchen-inventory/pulls

- **App:** push to `main` → Cloudflare builds (`npm run build`) and publishes `apps/web/dist` (config: `wrangler.jsonc`). Other branches are not built there (owner, 2026-12-23).
- **Database, sign-in settings and server functions:** push to `main` that changes `supabase/` → GitHub Actions workflow **Deploy Supabase** (`.github/workflows/deploy-supabase.yml`) applies new migrations, the Auth settings and email templates from `supabase/config.jsonc`, and deploys the Edge Functions (`analyze-photo`, `parse-text-update`, `translate-names`, `check-item`, `suggest-recipes`, `read-recipe-link`, `ask-recipe`, `edit-recipe`, `read-flyer`, `read-list`, `send-expiry-push`). Seven Supabase Cron jobs are created by migrations: `expiry-alerts` (hourly, calls `send-expiry-push` once someone has turned alerts on), `delete-stale-guests` (daily, guest accounts that never joined a household) and five daily clean-ups: `purge-old-rows` (removed items and list lines after 7 days, old suggestions, AI counts and invitation codes), `purge-meal-plan` (past week-plan days), `purge-planned-recipes` (generated recipes after their day, unless starred) `purge-app-errors` (error lines after 30 days) and `purge-feedback` (feedback after 180 days). The full list: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), section 9. It can also be run by hand from the Actions tab. The Supabase access token needs Edge Functions read and write.
- **Android app:** a push to `main` that changes `android/` runs the workflow **Android app** (`.github/workflows/android.yml`; a branch can be built by hand: Actions → **Android app** → **Run workflow**): it builds the APK (kept as a run artifact) and, on `main`, puts it on the GitHub release **Android app**, signed with the key in the `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` secrets (without them, a test build that is not published). The app loads the live site, so web updates need no new APK. See [`android/README.md`](android/README.md).
- **Backups:** the workflow **Backup** in the private repo `Simon19921/kitchen-inventory-private` (kept private so the backup file isn't downloadable by anyone) copies the whole hosted database every Sunday (roles, schema and every row, sign-in accounts included), encrypts it with `BACKUP_PASSPHRASE` (AES-256) and keeps it 90 days as the run's artifact (private repo → Actions → Backup → a run → Artifacts). It can also be run by hand. Supabase's free plan keeps no backups. **To restore** (a deleted household, a bad update, a lost project):
  1. Have an empty database with the app's tables: a new Supabase project, with `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD` updated in both GitHub repos and the **Deploy Supabase** workflow run on it, and the Edge Function secrets added again (Gemini, Cloudflare).
  2. Download the backup artifact and unzip it: `backup-YYYY-MM-DD.tgz.gpg`.
  3. Run `supabase/backup/restore.sh backup-YYYY-MM-DD.tgz.gpg "<database URL>"` (the URL from the new project's **Connect** button, with its password) and type the passphrase. It refuses a database that already has households, and loads everything in one go or nothing.
  4. If it is a new project, point the app to it (`apps/web/.env.production`) and merge. Push alerts must be turned on again on each phone (their keys stay in the old project's Vault).
  Restore tested on the local stack (2026-12-18): accounts, households, items, lists and counts all came back.
- **Feedback from people (More → Help and feedback):** read it in the Supabase dashboard → Table Editor → choose the schema **support** (instead of public) → `feedback`. `reply_to` has the person's email only when they asked for an answer. Lines are deleted after 180 days, 5 a day per person at most; nobody can read them through the app.
- **Error log (for debugging):** when a screen crashes or a request fails for an unexpected reason, the app writes one line to the hosted database (the kind, an error code, the screen, the app version, the kind of app (Android app, installed app or browser) and, for a crash, where in the app's code; never what was typed, names, food, photos or who it was). Lines are kept 30 days and nobody can read them through the app. To see them: the private repo `Simon19921/kitchen-inventory-private` → Actions → **Error log** → Run workflow; the run's Summary lists the most frequent errors and the latest 100. Claude reads the same summary with `gh run view`.
- **Old branches:** Actions → [**Clean up old branches**](https://github.com/Simon19921/kitchen-inventory/actions/workflows/clean-branches.yml) → **Run workflow** deletes the branches whose work is entirely in `main`, and `photo-alternatives`. Its summary lists what was deleted.
- **CI (the checks):** a push runs lint, types, tests, the build, the database security tests against a local Supabase, and phone-size browser tests of the built app (`.github/workflows/ci.yml`): scanning and typed changes with its security headers on, and the accessibility of every screen in English and French. Docs-only pushes run nothing; a newer push to a branch cancels the older run. On a branch, only the tests the change can affect run: none for Claude's own files and the reviewer's scripts, no database tests for a change of screens only (`.github/ci/select.mjs`). Every merge to `main` runs them all. It can also be run by hand (Actions → **CI** → **Run workflow**). The repo is public since 2026-12-19, so its Actions minutes are free and unlimited (`docs/SERVICES.md`).
- **AI eval:** the workflow **AI eval** in the private repo `Simon19921/kitchen-inventory-private` checks out this repo, adds the golden photos (the owner's fridge and pantry, kept there and never here), scores the AI on them and on the typed sentences and recipe cases in `ai/`, and lists the Gemini model IDs the key can use. Run it from that repo's Actions tab (by hand only, to save Gemini quota). Choose **only: workers** to score the Cloudflare fallback. The parts without photos (typed sentences, recipes, rename check, ask about the recipe) also run here: **Actions** → **AI eval** → **Run workflow** (free minutes; needs this repo's own `GEMINI_API_KEY` secret). See [`ai/README.md`](ai/README.md).
- **Security headers:** the build writes `apps/web/dist/_headers` (Content-Security-Policy and others) for its Supabase project; Cloudflare serves them with every page (`apps/web/src/lib/securityHeaders.ts`).

---

## Develop

Requirements: Node 22+ (Node 26 LTS recommended, see `.nvmrc`), Docker for the local database.

```sh
npm install
echo AI_PROVIDER=fake > supabase/functions/.env  # local AI functions answer with canned items (no key)
npm run db:start                     # local Supabase (Docker), with the Edge Functions; prints URL and keys
cp .env.example apps/web/.env.local  # then paste the local PUBLISHABLE_KEY from `npx supabase status`
npm run dev                          # http://localhost:5173

npm run lint && npm run typecheck && npm test && npm run build
npm run test:rls                     # database security tests (needs db:start)
npm run coverage                     # test coverage of the app and the functions (reports in coverage/)
npm run db:seed                      # optional: two test users sharing one household
GEMINI_API_KEY=… npm run ai:eval -- --only text   # AI eval with your own key (uses its free quota)
GEMINI_API_KEY=… npm run ai:eval -- --only recipes --no-search   # recipe cases, without the 2 Google searches

node e2e/sync.mjs                    # two-browser live-sync timing (needs db:start + dev; Playwright)
node e2e/back.mjs shots/             # typed text, place in the list and Undo after the phone's Back
node e2e/offline.mjs shots/          # offline start of the built app (setup steps at the top of the file)
node e2e/ai.mjs shots/               # scan and typed changes in a real browser (needs db:start + dev; MOCK_AI=1 if the functions can't run locally)
npm run test:a11y                    # accessibility (axe-core) of every screen, English and French (needs db:start + dev; APP_URL for another address)
```

Local sign-in emails are not sent: read them at http://127.0.0.1:54324 (Mailpit).

### Repository layout

```text
apps/web               React + TypeScript + Vite + Tailwind PWA
  src/services/        Backend interfaces (types.ts) and the Supabase implementation
  src/state/           Session, households, inventory, shopping list, saved recipes, stores and alerts state (live sync, offline cache)
  src/lib/             Pure helpers (expiry, shelf life, recipes, prices, photos, themes, push, install, export)
  src/assets/food3d/   Food pictures, one per food (Microsoft Fluent Emoji 3D, MIT, see its LICENSE;
                       made by data/food-pictures/build.py)
  src/pages/           Screens
  src/i18n/locales/    English (en) and French (fr-CA) text
supabase/
  functions/           Edge Functions: analyze-photo, parse-text-update, translate-names, check-item, suggest-recipes, read-recipe-link, ask-recipe, edit-recipe, read-flyer, read-list, send-expiry-push
    _shared/ai/        AIProvider interface, Gemini, Workers AI (fallback) and fake providers, prompts, output schemas (recipes/ for recipes)
    _shared/recipes/   Recipe suggestions and shared-link handling
    _shared/push/      Expiry alerts: request handling, notification texts, Web Push sender
  migrations/          Database tables, security rules, functions
  templates/           Sign-in and add-email emails (English and French)
  backup/              restore.sh: puts a weekly backup back into an empty database
  diagnostics/         report.py: turns the error log into the Error log workflow's summary (private repo)
  tests/               Row-Level Security, live-sync, AI-function, expiry-alert, app-service and function-runtime tests (local stack)
  config.jsonc         Local stack and hosted Auth settings
android/               The Android app: a WebView shell around the live site with Use this recipe (Java, no libraries)
ai/                    AI eval: typed-update and recipe cases, scoring (the golden photos are in the private repo)
data/foodkeeper/       USDA FoodKeeper source data and build_shelf_life.py (makes apps/web/src/lib/shelfLife.data.json)
data/typical-prices/   build_typical_prices.py (makes apps/web/src/lib/typicalPrices.data.json from Statistics Canada's average prices)
e2e/                   Browser checks run against the local stack (Playwright)
docs/                  Spec, progress, decisions, service limits, UI mockup (finished plans and older history in docs/archive/)
.claude/skills/        Instructions Claude follows for repeated work (type /my to see them): my-milestone-done, my-ship, my-status, my-local-stack,
                       my-ai-eval, my-add-ui-text, my-food-data, my-keep-improving, my-big-pass, my-waiting-for-me, my-review-pr, my-review-main, 15 my-review-<subject> (one for each reviewer), plus Supabase and frontend-design skills (sources: THIRD_PARTY.md)
.github/claude-review.json  Who looks at what among the required reviewers of pull requests (their scripts and method: https://github.com/Simon19921/claude-tools)
.claude/agents/        Specialized helpers. Look: bug-hunter, security-, saved-data-, food-safety-, accessibility-, performance-, database-, code-health-, ai-, screen-, text-, test-, docs-, claude-files-,
                       and delivery-reviewer, idea-scout. Fix: fixer. Before a merge: reviewer, risk-reviewer.
                       General ones come from the plugin **my** of https://github.com/Simon19921/claude-tools: archive-sessions (skill), source-reader and stack-reviewer (agents)
wrangler.jsonc         Cloudflare deploy config
```

### Documentation

| File | Contents |
| --- | --- |
| [`docs/GUIDE.md`](docs/GUIDE.md) | Every feature and where to find it |
| [`docs/SPEC.md`](docs/SPEC.md) | Product spec and development plan (milestones M0–M10) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Everything built at a glance, and the details of the latest work |
| [`docs/PLAN-ANDROID-RELEASE.md`](docs/PLAN-ANDROID-RELEASE.md) | The Android app from private to the Play Store: the permanent app ID, Google's free registration before 2027, what the store needs, the closed test |
| [`docs/PLAN-PUBLIC.md`](docs/PLAN-PUBLIC.md) | Draft plan for a public release: phases, stores, costs by number of households, paid AI, making money, crash reports and feedback, marketing, similar apps and features worth adding, laws, protecting the code |
| [`docs/PHONE-TESTS.md`](docs/PHONE-TESTS.md) | The owner's one checklist: phone checks with steps and what you should see, and the GitHub and Android tasks |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Technical choices and why |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Ideas on hold until the owner asks for them |
| [`docs/SERVICES.md`](docs/SERVICES.md) | Free-tier limits of every service, with dates checked |
| [`docs/PRICES.md`](docs/PRICES.md) | Where store prices come from (GroceryPulse online prices, prices typed by hand), each source's rules |
| [`docs/PLANS-M10.md`](docs/PLANS-M10.md) | Plans for bigger features not built yet: iPhone, AI on the PC, opening to everyone |
| [`docs/archive/`](docs/archive/README.md) | Finished plans and the detailed history up to 2026-12-21 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | **The complete guide**: what the app does, the tech stack and why, what is hosted where and what it holds, the data model, frontend and backend, the AI, deployment, secrets, backups, costs and risks, and how to add a feature |
| [`docs/ui/mockup.png`](docs/ui/mockup.png) | Visual reference |
| [`CLAUDE.md`](CLAUDE.md) | Working rules for the coding agent. The general ones, the same for all projects, are in [claude-tools](https://github.com/Simon19921/claude-tools/blob/main/shared/CLAUDE.md) |

### Licence

The code is **all rights reserved** ([`LICENSE`](LICENSE)): the repository is public so it can be read, but it may not be copied, run or sold without permission. Parts made by others keep their own licences (listed in `LICENSE` and below).

### Credits

Food pictures: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) 3D by Microsoft, MIT License (`apps/web/src/assets/food3d/LICENSE`).
