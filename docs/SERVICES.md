# External services and free-tier limits

Free-tier limits change often. Re-check this page at the start of M3 and M8 (Development Plan, section 1).

**Last checked:** 2026-12-17 (M0, and again before M3).

**How it was checked:** this build environment cannot open supabase.com, developers.cloudflare.com or ai.google.dev directly. For Supabase and Cloudflare, the numbers below come from the official documentation source files in the vendors' public GitHub repos (`supabase/supabase` and `cloudflare/cloudflare-docs`), which is the same text the docs sites publish. Gemini's numbers were read by the owner from their own Google AI Studio project.

## Cost check (M9, 2026-12-18): $0 a month

| Service | What the app uses | Free limit | Cost |
| --- | --- | --- | --- |
| Supabase (Free) | One small database (a household is a few hundred rows; no photos, no prices), sign-in, live sync, 10 Edge Functions, an hourly expiry job and daily clean-up jobs | See below (500 MB database, 500,000 function calls a month, 50,000 monthly users) | $0 |
| Cloudflare Workers (Free) | The app's files | 100,000 requests a day | $0 |
| Gemini API (free tier) | Photos, typed changes, recipes, shared links; per-household daily limits in the app | Per model, per day (table below) | $0 (no billing account on the project) |
| Cloudflare Workers AI (Free) | The second AI: only when every Gemini model is busy or down | 10,000 "neurons" a day (about a few hundred photos or typed changes) | $0 |
| Brevo (Free) | Sign-in emails, only for people who add an email | 300 emails a day | $0 |
| GitHub (Free) | Code, CI, deploys (public repo); AI eval, backup, error log (private repo) | Public repo: Actions minutes free and unlimited. Private repo: 2,000 minutes a month (used up in December 2026: backup and error log paused until January 1) | $0 |
| Web Push | Browser push services | No charge | $0 |

Usage dashboards (owner): Supabase → Project → Reports/Usage; Cloudflare → Workers → kitchen-inventory → Metrics; Google AI Studio → Rate limit; GitHub → Settings → Billing and plans → Usage. **Never turn on billing on the Google project without a budget cap** (Spec, risks).

## Supabase (Free plan): database, auth, realtime, Edge Functions

Source: `apps/docs/content/guides/platform/billing-on-supabase.mdx`, `free-project-pausing.mdx`, `backups.mdx`, `functions/limits.mdx`.

| Item | Free plan |
| --- | --- |
| Free projects | 2 (across all orgs you own or administer; paused projects don't count) |
| Database size | 500 MB per project |
| Egress | 5 GB / month |
| Monthly active users | 50,000 |
| File storage | 1 GB (not used: we store no photos) |
| Edge Function invocations | 500,000 / month (per organization) |
| Edge Function limits | 150 s wall clock, 2 s CPU time per worker, 100 functions per project |
| Realtime messages | 2 million / month |
| Realtime peak connections | 200 |
| Backups | **None on Free.** Supabase recommends regular `supabase db dump` exports. Confirms the Spec's Export data button is needed. |
| Pausing | Paused after ~7 days of low database activity. Warning email ~1 week before. Restorable from the dashboard for up to 1 year. "A few user requests to the database each day" is enough to avoid it. |

**Auth email (checked 2026-12-17, `auth/auth-smtp.mdx` and `packages/shared-data/config.ts`):** without a custom SMTP server, Supabase sends sign-in emails **only to members of the project's organization team**, and at most **2 emails per hour** for the whole project (same on every plan). Custom SMTP (any provider, works on Free) removes the team-only rule; the limit then defaults to 30/hour. **Custom email templates also need custom SMTP on the Free plan** (the hosted API answers `entitlement_required: auth.email_templates`). Sessions last until sign-out (refresh tokens don't expire by default), so a household only needs a few emails a month.

Edge Functions use (M3): one call per photo batch or typed change; far below 500,000 a month. Each call mostly waits on Gemini (wall clock, up to the 150 s limit; the provider stops after 110 s), not CPU. Re-checked for M3 on 2026-12-17: same figures as the M0 check (same day).

Realtime use (M2): each open app holds one connection and receives one message per inventory change, so a household uses a handful of the 200 connections and far less than 1% of the 2 million messages a month.

Expected household use is far below every quota. Pausing is the real risk: a daily expiry-push job that queries the database (M4) also serves as a keep-alive.

## Cloudflare Workers with static assets (Free plan): hosting

Source: `cloudflare-docs` → `workers/static-assets/billing-and-limitations.mdx`, `workers/ci-cd/builds/limits-and-pricing.mdx`.

The owner's dashboard created a Workers Builds project (Cloudflare's current default), not classic Pages. See `docs/DECISIONS.md`.

| Item | Free plan |
| --- | --- |
| Requests to static assets | Free and unlimited (we run no Worker script) |
| Builds | 3,000 build minutes / month, 1 at a time, 20-minute timeout (one build takes about 1 minute) |
| HTTPS | Automatic on `*.workers.dev` (needed for camera, service worker, install) |

For comparison, classic Pages Free: 500 builds / month, 20,000 files per site, preview URL per branch.

## Brevo (Free plan): sign-in emails (custom SMTP for Supabase Auth)

Checked 2026-12-17 (Brevo help center and third-party reviews; brevo.com is not reachable from the build environment).

| Item | Free plan |
| --- | --- |
| Emails | 300 per day (transactional + marketing combined), resets at 00:00 UTC |
| SMTP relay | `smtp-relay.brevo.com`, port 587; the login and the SMTP key come from Brevo → SMTP & API |
| Sender address | Free-mail senders (gmail.com, hotmail.com…) cannot be authenticated, so Brevo rewrites them to a `brevosend.com` address. A domain we own and authenticate (DKIM, DMARC) would fix that later. |

Supabase applies its own email rate limit on top: 30 per hour (set in `supabase/config.jsonc`, `auth.rate_limit.email_sent`).

**Guest (anonymous) sign-ins** (checked 2026-12-18, Supabase docs `auth/auth-anonymous`): on through `auth.enable_anonymous_sign_ins`; 30 per hour per IP (`auth.rate_limit.anonymous_users`); CAPTCHA recommended but optional; guests are never deleted automatically (our daily cleanup does it). Adding an email uses the "Change email" template and counts toward the email limit above.

## Google Gemini API (free tier): AI (needed from M3)

**Verified 2026-12-17** by the owner from Google AI Studio → "Limite de débit de l'API Gemini", project *Kitchen-Inventory*, free tier ("Niveau sans frais"). Limits are per project and **per model** (each model has its own quota).

Text-output models that matter for this app:

| Model | RPM | TPM | RPD |
| --- | --- | --- | --- |
| Gemini 3.8 Flash | 5 | 250K | 20 |
| Gemini 3.6 Flash | 5 | 250K | 20 |
| Gemini 3 Flash | 5 | 250K | 20 |
| Gemini 4 Hydrogen | 5 | 250K | 20 |
| Gemini 3.5 Flash Lite | 15 | 250K | 500 |
| Gemini 3.1 Flash Lite | 15 | 250K | 500 |
| Gemini 2.5 Flash Lite | 10 | 250K | 20 |
| Gemma 4 26B / Gemma 4 31B (open models) | 30 | 16K | 14,400 |
| Gemini 3.1 Pro, Gemini 4 Neon, Gemini 4 Carbon, Gemini 2 Flash / Flash Lite | 0 | 0 | 0 (not on free tier) |

Other: Gemini Embedding 1/2: 100 RPM, 30K TPM, 1K RPD (possibly useful for product matching in M8). Search grounding on Gemini 3 and newer: 0/day.

**What this means for the app (to settle in M3):**
- Flash-class models: about 20 requests/day each. Too few to rely on one alone for a household.
- Flash-Lite models: 500/day each. Likely the default for typed updates, recipe chat and matching.
- Gemma 4: 14,400/day but only 16K tokens per minute. Tried in M3 as the last fallback for typed changes: it failed the first eval (see below), so it is not used for now.
- Plan: an ordered model list per task inside the Gemini provider (best model first, then fall back to the next model when one returns a rate-limit error), plus a clear "daily AI limit reached" message with manual entry. All behind `AIProvider`.
- Free-tier prompts may be used by Google to improve its products (Spec section 3). Only food photos, inventory text and recipe prompts are sent.
**As built in M3 (photo order changed 2026-12-18 after the golden-photo eval):** photos try Gemini 3.1 Flash-Lite → 3.5 Flash-Lite → 3.8 Flash → 3.6 Flash → 3 Flash, one photo per request at high resolution (about 1,120 tokens each); typed changes try 3.1 Flash-Lite → 3.5 Flash-Lite → 3.8 Flash (3.1 first: equally accurate and never overloaded in the eval). API IDs (from the key's model list, 2026-12-17): `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3-flash-preview`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`. Gemma 4 (`gemma-4-31b-it`) answered 503 or invalid JSON in the first eval, so it is not used. The app also caps each household at 100 photos and 60 typed changes a day. Rough capacity for all households together: about 1,000 photos a day on Flash-Lite, then 60 on Flash; typed changes share the same Flash-Lite quota (about 1,000 requests a day in all). The AI eval re-checks the model IDs each run. A full eval run uses about 14 requests per text model (Flash-Lite only by default) and one request per golden photo (19) per photo model, Flash-Lite only unless Flash models are named.

**API fields used** (checked 2026-12-17 against the API's discovery document, revision 20261217): `POST v1beta/models/{model}:generateContent` with header `x-goog-api-key`; `generationConfig.responseMimeType` + `responseJsonSchema`, `thinkingConfig.thinkingLevel` (not on Gemma), `mediaResolution` (`MEDIA_RESOLUTION_HIGH` for photos); images as `inlineData`. Temperature is ignored by Gemini 3.6 Flash and newer, so it is not set. `GET v1beta/models` lists the models a key can use.

**Checked 2026-12-22 (aistudio.google.com/docs):** recipes now use `POST …:streamGenerateContent?alt=sse`, which works with the JSON schema. The answer can break off partway with a plain error (seen: 503). The rate-limits page does not say how a streamed request counts; the owner checks it on the usage page (`docs/PHONE-TESTS.md`, R14). The docs now call `generateContent` "a legacy API" next to the newer Interactions API; no end date is given.

- Free tier not available in the EEA, UK or Switzerland. Canada works (the owner's project is on the free tier).

**Re-read before M8 (2026-12-18):** the rate-limits page moved to `aistudio.google.com/docs/rate-limits` (the old ai.google.dev address redirects there). It no longer lists free-tier numbers per model: "Rate limits … can be viewed in Google AI Studio", per project, RPD reset at midnight Pacific. So the owner's values above (from the AI Studio dashboard, 2026-12-17) stay the reference. The page mentions a default of 1,500 search-grounding requests a day per project for Gemini 3 and newer, while the owner's free-tier dashboard showed 0 a day: the app keeps search off by default (M5 decision). **M8 uses no AI and no new service**: prices are typed by hand and stay on the phone (`docs/PRICES.md`). Supabase and Cloudflare use is unchanged (one small new table).

**Model retirements (checked 2026-12-19, aistudio.google.com/docs/deprecations; the dates are "the earliest possible dates", with notice before the exact one):**
- `gemini-3.1-flash-lite`, first in the photo and text lists: deprecated, shutdown **May 7, 2027** at the earliest, replaced by `gemini-3.5-flash-lite`.
- `gemini-3.5-flash-lite`, `gemini-3.6-flash`, `gemini-3.8-flash`, `gemini-3-flash-preview` and `gemini-2.5-flash-lite` (web search, off): no shutdown date announced.
- `gemini-2.5-flash` (not used by the app) was shut down on December 1, 2026; its requests now go to `gemini-3.5-flash-lite`.
- **No code change needed when 3.1 Flash-Lite goes:** a model the key no longer has (404) is skipped for the next one in the list (`gemini.ts`, tested), so 3.5 Flash-Lite, second in both lists, takes over. Each request would first lose a short failed call. **To do before May 2027:** run the AI eval with 3.5 Flash-Lite first (`vision_models` / `text_models` inputs), then set it first in `DEFAULT_VISION_MODELS` and `DEFAULT_TEXT_MODELS` (or the `GEMINI_*_MODELS` secrets) if it scores as well.

### Grounding with Google Search and URL context (for M5 recipe sources)

**Checked 2026-12-17** (before M5, as the plan asks) on Google's official pages: [pricing](https://ai.google.dev/gemini-api/docs/pricing), [Grounding with Google Search](https://ai.google.dev/gemini-api/docs/google-search) (and its generateContent version), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [structured outputs](https://ai.google.dev/gemini-api/docs/structured-output), [URL context](https://ai.google.dev/gemini-api/docs/url-context), [Gemini API terms](https://ai.google.dev/gemini-api/terms), plus the API's discovery document (revision 20261217). The docs moved: `ai.google.dev` now redirects to `aistudio.google.com/docs` (both hosts are allowed in this project's cloud environment since 2026-12-17).

**Re-checked 2026-12-18, before building M5** (aistudio.google.com/docs and ai.google.dev): unchanged. Grounding is free only on `gemini-2.5-flash-lite` ("Free of charge, up to 500 RPD, limit shared with Flash RPD") and "Not available" on the Gemini 3.x free tier. Per-project request limits are shown only in AI Studio (the owner's table: about 20 a day for 2.5 Flash-Lite, about 500 for each 3.x Flash-Lite). Daily limits reset at midnight Pacific time. No deprecation notice for 2.5 Flash-Lite. The docs don't say whether search works with a JSON schema on 2.5, so the JSON comes from the prompt and is checked in code. The terms below are unchanged. **As set in M5:** recipes 40 requests a day per household (`DAILY_LIMITS.recipe`, on the Flash-Lite text models); web searches 5 a day per household and 15 for the project (`WEB_SEARCHES`), leaving room in the ~20 a day for the AI eval's 2 search cases.

**Tried on this project's key, 2026-12-18 (AI eval runs 50223791285 and 50223912126):** search does not work on the free tier here. `gemini-2.5-flash-lite` and `gemini-2.5-flash` are listed by the key but answer HTTP 404: "This model … is no longer available to new users" (Google's note that 2.5 "requires prior Gemini 2.5 model usage"; this project never used 2.5). `gemini-3.1-flash-lite` and `gemini-3.5-flash-lite` with search answer HTTP 429 at once ("You exceeded your current quota"), a free search quota of 0, as documented. **So the app ships with no search model:** "from <site>" opens the browser search (`DEFAULT_SEARCH_MODELS` is empty; set the `GEMINI_SEARCH_MODELS` secret to turn it on, for example on a project with billing).

**Free tier**
- Gemini 3 and newer (3.8 / 3.6 / 3 Flash, 3.5 / 3.1 Flash-Lite, 4.x): grounding **"Not available"** on the free tier. Matches the owner's AI Studio table ("Search grounding on Gemini 3 and newer: 0/day").
- **Gemini 2.5 Flash-Lite** (`gemini-2.5-flash-lite`): grounding "Free of charge, up to 500 RPD (limit shared with Flash RPD)". But the model itself allows only **20 requests a day** on this project's free tier (owner's table), so in practice about **20 grounded requests a day for all households together**. Google notes that access to 2.5 Flash-Lite "requires prior Gemini 2.5 model usage"; this key does list `gemini-2.5-flash-lite` and `gemini-2.5-flash` (AI eval, 2026-12-17). 2.5 Flash-Lite is "not deprecated and remains available through the API until further notice".
- Search together with a JSON schema (structured output + tools) is a preview **for Gemini 3 and 4 only**. On 2.5 Flash-Lite the JSON would come from the prompt and be checked in code (as for Gemma in M3).

**Paid tier** (billing set up on the Google project)
- Gemini 3 and newer: **5,000 free search queries a month** (shared across those models), then **$14 per 1,000**, capped by default at 1,500 grounded requests a day per project. Billed **per search query**, and one request can run several queries (every unique query counts, even those not cited). Gemini 2.5: 1,500 RPD free, then $35 per 1,000 grounded prompts.
- On a paid project, every request is billed by tokens (no free tier for that project). Example: Gemini 3.1 Flash-Lite $0.25 per million input tokens, $1.50 per million output tokens. Rough estimate for recipes (about 3,000 tokens in, 2,000 out, 10 requests a day): about $1–2 a month. To be measured if chosen.
- A separate Google project with billing, used only for recipe sources, would keep photos and typed changes on the free tier.
- Paid-tier prompts are not used to improve Google's products (free-tier ones may be).

**What the API returns** (generateContent): `groundingMetadata.groundingChunks[].web` with `uri` and `title`, where the uri is a **Google redirect link** (`vertexaisearch.cloud.google.com/...`) and the title is the **site's domain** (for example "uefa.com"), not the page title; `groundingSupports` link parts of the answer to chunks; `webSearchQueries` (not a billing count); `searchEntryPoint.renderedContent`, **an HTML and CSS snippet** for the required Search Suggestions.

**Terms (Gemini API Additional Terms, "Grounding with Google Search")** that affect the recipe plan:
- Grounded results may be shown **only with their Search Suggestions** (Google's snippet, up to 5) and **only to the end user who submitted the prompt**.
- No caching, and no analyzing or learning from grounded results, Search Suggestions or links. Collecting links "for another purpose" is a violation.
- Storing is not allowed, except: the text of displayed results for up to 2 years to evaluate and improve their display, or in the user's own chat history; and an end user may "copy and store individual Grounded Results that were displayed to them", as long as they are not collected by automated means or used to create a database.
- No click or link tracking on grounded results.
- Google keeps grounded prompts and outputs for 30 days.

**URL context tool** (the model reads web pages the request gives it): on the free tier for 2.5 Flash-Lite and Gemini 3 and newer, including 3.1 Flash-Lite, the models used today; "Free of charge" on the free tier (charged as input tokens on paid); up to 20 public URLs per request. It does not search: it needs the link. These grounding terms cover Google Search, not URL context.

**URL context, measured (M7, 2026-12-18):** on `gemini-3.1-flash-lite` with the JSON schema (generateContent, `tools: [{urlContext: {}}]`; the docs now show the newer Interactions API, `generateContent` still lists `urlContext` and `urlContextMetadata`). One request per shared link, 2 to 10 s. Ricardo and Trois fois par jour pages were read; Allrecipes answered `URL_RETRIEVAL_STATUS_ERROR` (the site refuses Google's reader). Each link counts as one request in the shared Flash-Lite daily quota (about 500).

**Chosen for M5 (owner, 2026-12-17):** grounding on `gemini-2.5-flash-lite` only for chat requests that name a site, within the free limit, then a browser search link; URL context for recipe pages the user shares or pastes (moved to M7 with saved recipes). Choose ingredients opens a plain Google search link in the browser: no API. Details in `docs/SPEC.md` (AI layer, "Recipe sources") and `docs/DECISIONS.md`.

## Scheduled job, Web Push and shelf-life data (for M4)

**Checked 2026-12-17** (docs only, before M4) on the official pages: [Supabase Cron](https://supabase.com/docs/guides/cron), [Scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions), [Edge Function limits](https://supabase.com/docs/guides/functions/limits), [Supabase pricing](https://supabase.com/pricing), [Free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [Chrome: lighter notification prompts on Android](https://developer.chrome.com/blog/notification-prompts-android) (2026-07-22), the [FoodKeeper entry on data.gov](https://catalog.data.gov/dataset/fsis-foodkeeper-data), and the npm and JSR registries. This project's cloud environment now allows `supabase.com`, `www.fsis.usda.gov`, `catalog.data.gov`, `developer.chrome.com` and `www.canada.ca` for reading these docs.

**Supabase Cron (free plan)**
- Supabase Cron (the `pg_cron` extension) runs jobs from every second to once a year, in SQL or as an HTTP call to an Edge Function (with `pg_net`). Supabase recommends at most 8 jobs at once and each under 10 minutes. Runs are logged in `cron.job_run_details`.
- To call a function, Supabase recommends storing the project URL and the **secret key** in Supabase Vault and sending it in the `apikey` header; the function accepts it with `verify_jwt` off. Note from the docs: while a request waits, `pg_net` keeps the decrypted key in `net.http_request_queue`, readable by any database role that can log in, so app users must have no access to the `net` schema (to add to the database guard test).
- Edge Functions on Free: 500,000 calls a month, 150 s wall clock, 2 s CPU per request. An hourly job is about 720 calls a month.
- **Pausing:** a free project is paused after a week with "too few user queries"; "typically a few user requests to the database each day over the previous week is enough". Supabase emails the owner about a week before pausing, and a paused project can be resumed from the dashboard (within a year). A paused project would stop the morning notifications. The daily job's own database requests should count as activity, but the docs don't promise it.

**Web Push from a Supabase function**
- Library: the `web-push` npm package (v4.0.0, updated 2026-11-06, MPL-2.0), loaded in the function as `npm:web-push`; other projects report it runs in Supabase's Deno runtime. It also creates the VAPID keys (`generate-vapid-keys`). The Deno-native alternative, `@negrel/webpush` on JSR, is at 0.5.0, has had no recent release, and needs its own key format.
- The browser's push service (Google's, for Chrome on Android) is free. The VAPID private key is a function secret; the public key is public (it goes in the app build).

**Notification permission on Android (Chrome 155 and later)**
- Chrome shows a lighter, non-blocking prompt that can **time out with no answer**, so `requestPermission()` can return `default`. The app must not treat that as "no", and should listen for permission changes: Chrome now lets people subscribe later from the site's controls.
- Chrome recommends asking at a moment tied to the benefit, not on page load. Browsers require a user tap to ask. On Android, notifications are shown by the service worker.
- iPhone: Web Push only for apps added to the Home Screen (iOS 16.4+), as planned for M10.

**As built (M4, 2026-12-18):** one Cron job (`expiry-alerts`, hourly at :07) → about 720 function calls a month, plus a few "Send a test now" taps (Free: 500,000). Each run finds who is due, and their food, in one database call, then sends at most one push per phone with alerts on. The Web Push keys and the job's secret are in Supabase Vault (no function secret to add). `web-push` 4.0.0 was checked under Deno 2.9 and runs in CI in Supabase's edge runtime.

**Shelf-life data**
- **USDA FoodKeeper** (Food Safety and Inspection Service): fridge, freezer and pantry times for several hundred foods, as JSON or Excel in **English, Spanish and Portuguese (no French)**; data.gov lists it as public access, first published 2020-11-10, **last updated 2025-01-22**. A US federal government dataset, so public domain in the US. The USDA site refuses automated downloads (HTTP 403 from scripts, checked 2026-12-17), so the file has to be downloaded once in a browser (`https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json`) and added to the repo. **Done 2026-12-17** by the owner: `data/foodkeeper/` (661 foods; the file's own version sheet says version 128, 2018-09-06).
- **Health Canada, "Safe food storage"**: a shorter chart (meats, poultry, fish, leftovers, eggs, dairy) in English and French; fridge times there are safety limits, freezer times are for quality. Useful to check the meat and leftover values for Canada. canada.ca did not answer from this environment; read through search results.

## GroceryPulse (free shopper API): online grocery prices (Price Check, 2026-12-18)

- **What**: `GET https://grocerypulse.ca/api/shopper/compare?city=<city>&items=<product ids>` and `/api/shopper/catalog`. Chain prices of about 95 common foods, read weekly from the chains' public websites, in 16 Canadian cities. Docs: https://grocerypulse.ca/api/docs.
- **Account, key, cost**: none; free. The paid data API (about $1,250 to $2,500 USD a month) is not used.
- **Terms (§4, read 2026-12-18)**: free read-only use for real shopping questions, including letting software compare prices for you; no bulk extraction or rebuilding their database; show the date of each price and say when an item has no price; a chain median is not a store quote.
- **How the app keeps to it**: only when the person picks a city; one request per product per day per phone (kept on the phone); the date is shown on each price; no price is stored on the server.
- **Dashboard**: none. If it stops answering, Price Check falls back to typed prices without an error.

## Statistics Canada (open data): average food prices for the money saved estimate (2026-12-22)
- Table [18-10-0245-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501), monthly average retail prices, 110 products, Québec. Free, no key, Open Licence (name the source).
- The app never calls it: `data/typical-prices/build_typical_prices.py` downloads the table and writes 98 foods in the app. Now October 2026. Run it again once or twice a year.

## Open Food Facts (free, open data): barcodes and package sizes (2026-12-18, sizes 2026-12-19)

- **What**: `GET https://world.openfoodfacts.org/api/v2/product/<barcode>.json` (barcode scan) and the full-text search `GET /cgi/search.pl?search_terms=<brand and food>&json=1&fields=quantity,countries_tags` (package sizes on the review screen). Called from the phone, never from the server.
- **Account, key, cost**: none; free. Data under the ODbL licence (named on the screen: "Open Food Facts").
- **Limits (API docs re-read 2026-12-19 from their GitHub repository)**: 15 product reads and 10 searches a minute per IP address (per phone here); no search-as-you-type; a custom User-Agent is asked for (browsers can't set one). v2 is marked deprecated but still supported; the full-text search is the "legacy" `/cgi/search.pl`, and Search-a-licious (search.openfoodfacts.org) is the planned replacement.
- **How the app keeps to it**: a barcode is read once per scan; sizes are looked up only for a branded package whose amount the AI estimated, at most 6 foods per review, searches at least 6.5 s apart, each search once per app session; typing never searches.
- **If it stops answering**: no size hint and barcodes say to type the name; nothing else changes.

## Cloudflare Workers AI (Free plan): the second AI (2026-12-18)

- **What**: `POST https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/@cf/<model>` with an API token (Workers AI, Read and Edit). OpenAI-style messages, photos as a `data:` URL, `response_format: {type: "json_schema"}`. Secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in Supabase (Edge Functions) and GitHub (AI eval). Without them the app uses Gemini alone, as before.
- **Free limit**: 10,000 neurons a day for the account, reset at 00:00 UTC; error code 4006 when used up (the app then says the AI is busy, as for Gemini). No billing is set up, so nothing is charged past the limit.
- **Data**: Cloudflare says Workers AI does not use customer prompts or outputs to train models.
- **When it is used**: only when every Gemini model answers busy, quota or unavailable, and at least 15 s are left of the request's time (`FallbackProvider`). A bad answer from Gemini is never sent again to Workers AI. Searching recipe sites and reading a recipe link stay on Gemini.
- **Models** (defaults in `workers.ts`, overridable with `WORKERS_AI_VISION_MODELS` / `WORKERS_AI_TEXT_MODELS`): photos Llama 4 Scout 17B then Mistral Small 3.1 24B; text Llama 4 Scout then Llama 3.3 70B.
- **Measured (AI eval, golden photos and typed sentences)**:

| Run | Model | Typed changes | Photos: right | Photos: found | Time per photo |
| --- | --- | --- | --- | --- | --- |
| 50409248179 | Llama 4 Scout | 13/16 (81%) | 64% | 43% | 14–77 s |
| 50410348976 | Mistral Small 3.1 | 10/16 (63%) | 75% (1 photo of 6 answered) | 3% | 3 timeouts at 45 s, 2 bad answers |
| (for comparison) | Gemini 3.1 Flash-Lite | 16/16 | about 81–85% | about 71–76% | 5–15 s |

  Llama 4 Scout is clearly below Gemini (it finds about half as much food and makes more mistakes), so it is a **fallback only**: better a shorter list to check than "the AI is busy". Mistral is kept second only in case Scout is withdrawn.

## GitHub (Free): source control and CI

- **Claude reviews pull requests (2026-12-23):** runs on the owner's Claude plan through a one-year token (`claude setup-token`), no API bill, but each review counts in the plan's usage limits, like a session ([Anthropic's page](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)). Since the lighter reviews (2026-12-27, `docs/DECISIONS.md`), a pull request gets one quick reviewer on Sonnet, plus 1 to 3 on Opus when risky files change (the label `full-review`: up to 15), and most documents none; each run's summary page shows what each reviewer used. When the limit is reached (it happened on 2026-12-24 and 25), pull requests wait, and only the missing reviews are asked again, one pull request at a time. Since 2026-12-26 they run at medium effort. GitHub's side is free (public repo).
- **GitHub app "Second Look Reviewer" (2026-12-24):** free, private to the owner's account, may only read and write pull requests and commit statuses. It gives the reviews their name and, since 2026-12-27, writes the status **Second Look approval**: without the app, its key or its right "Commit statuses", no pull request is approved (`docs/DECISIONS.md`, "The app writes the approval too").
- Unlimited private repos. GitHub Actions: 2,000 minutes/month on private repos (GitHub's plans page now also describes it as "$12 of included compute usage" a month for personal Free accounts), unlimited on public repos. Re-checked 2026-12-18 by web search (docs.github.com isn't reachable from the build environment). The minutes reset at the start of each month. Without a payment method, GitHub stops running workflows when the allowance is used up instead of charging; with one, extra minutes are billed unless the budget is $0.
- **Measured 2026-12-18 (M9 cost check):** this repo is **private**. A CI run is 3 jobs in parallel (checks about 1.5 min, database tests about 2 min, browser tests about 3.5 min), so about **7–8 billed minutes** per push. December so far (to the 18th): 141 CI runs, 36 AI eval runs, 15 deploys, roughly **1,200 of the 2,000 minutes**, mostly from the night's milestone work. To stay under: CI now skips docs-only pushes and cancels an older run on the same branch when a newer push arrives (M9). The owner can see the real figure in GitHub → Settings → Billing and plans → Usage. If it runs out this month, CI and the deploy workflow wait until January 1 (nothing is charged), or the repo can be made public (unlimited minutes; no secrets are in the repo).

- **Ran out 2026-12-19:** GitHub stopped starting jobs ("recent account payments have failed or your spending limit needs to be increased"): about 367 runs this month. Nothing is charged; the minutes come back on January 1. To use fewer from then on, a branch push runs only lint, types and tests (about 2 billed minutes instead of about 9); the database and browser tests run on `main` or by hand, and on the local stack before a merge. The AI eval runs by hand only, and the Android app builds on `main` only.
- **Public since 2026-12-19:** the app repo was made public (unlimited free minutes on GitHub's standard runners). The AI eval, backup and error log moved to a small private repo, which uses a few of its own 2,000 monthly minutes.
- **Artifacts (weekly backup, 2026-12-18):** a Free account gets 500 MB of Actions storage (artifacts and caches) for private repos. The encrypted backup is compressed and the hosted database is small (a few households), so 13 weekly copies kept 90 days should stay far under 500 MB; the real size is checked on the first run after the merge. A run takes about 1–2 minutes (about 8 minutes a month).

**Noted 2026-12-18 (M6, AI eval run 50228110468):** the AI eval uses the same Gemini key, so the same free daily quota, as the app. Several eval runs in one evening (M5 and M6, about 60 requests each) used up the ~500 a day of `gemini-3.1-flash-lite`; the app then falls back to `gemini-3.5-flash-lite`. The quota resets at midnight Pacific time. Run the full eval sparingly (a push changes only the parts whose files changed; `--only` narrows a manual run).
