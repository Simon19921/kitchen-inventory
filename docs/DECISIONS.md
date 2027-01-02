# Technical decisions

Short records of choices not fixed by the Development Plan. Newest last.

## 2026-12-17 (M0)

- **Hosting: Cloudflare (owner approved), as a Worker with static assets** rather than classic Pages. The owner's dashboard created a Workers Builds project, which is what Cloudflare now recommends for new sites. Same free cost; it builds on every push to GitHub. `wrangler.jsonc` at the root publishes `apps/web/dist` and sends unknown paths to `index.html`. Dashboard settings: build command `npm run build`, deploy command `npx wrangler deploy`, root directory empty, Node version from `.nvmrc`. No Cloudflare key lives in this repo or in the agent's environment.
- **Node 26** (current LTS, "Lithium") in `.nvmrc` for CI and Cloudflare. Code also runs on Node 22+.
- **TypeScript 6.0, not 7.** TypeScript 7 (the native compiler) is out, but `typescript-eslint` supports only `<6.1`. Move to 7 when the linter supports it.
- **npm workspaces** (`apps/*`, later `packages/*`) instead of pnpm: one less tool to install.
- **`packages/shared` is not created yet.** It arrives with its first real content (types and the shelf-life table) in M1/M2, so there is no empty package to maintain.
- **Icons: small inline SVGs** in `apps/web/src/components/icons.tsx` instead of an icon library, to avoid a dependency for about 15 icons. Food-category illustrations (Spec 11, deviation 1) will need an open-licensed set; choose it in M2.
- **PWA: `vite-plugin-pwa`** (Workbox `generateSW`, auto-update). Precaches the app shell so the app opens offline. App icons are generated from `apps/web/public/favicon.svg` with `npm run generate-pwa-assets -w apps/web`.
- **Theme tokens** live once in `apps/web/src/index.css` (`@theme`, Tailwind 4). Each token is both a Tailwind utility and a CSS variable.
- **Language:** the browser language picks the default (any `fr-*` gives `fr-CA`), and the choice is remembered on the device. A temporary language switch is on the More tab, so French can be tested now. M2 moves it into Settings.

## 2026-12-17 (M1)

- **Sign-in email: link now, link + 6-digit code once custom SMTP is set up.** (Update after the first hosted deploy: on the Free plan Supabase refuses email-template changes while the project uses its built-in email service, so the hosted email is Supabase's default, link only. The template stays in the repo, disabled in `supabase/config.jsonc`. The sign-in screen works with either email: tap the link, or type the code if there is one.) Original plan: Same Supabase `signInWithOtp` call as the plan's magic link; the email template adds the code. Reason: an iPhone Home Screen app does not share storage with Safari, and some mail apps (Outlook, Gmail) open links in their own browser, so a link alone can sign people in to the wrong place. Typing the code always signs in inside the installed app. Template: `supabase/templates/sign-in.html` (English and French).
- **Implicit auth flow (supabase-js default), not PKCE**, so the link still works when it opens in a different browser from the one that asked for it.
- **One household per user** in the MVP (unique `household_members.user_id`). Multi-household is M10.
- **Access-granting rows are created only by `SECURITY DEFINER` functions** (`create_household`, `create_invite`, `join_household`), never by direct insert. Tables get explicit, column-level grants; `anon` gets nothing.
- **Invite codes:** 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L), single use, valid 72 hours, one live code per household. Unknown, used and expired codes all return the same `invalid_invite` error.
- **`profiles` table** holds the Spec's User fields (display name, language, time zone, days before expiry). Email stays in `auth.users`.
- **Hosted database changes are applied by GitHub Actions** (`deploy-supabase.yml`: `supabase db push` + `supabase config push`). Secrets live in GitHub Actions secrets. The agent's environment cannot reach supabase.co and never holds them.
- **Production Supabase URL and publishable key are committed** in `apps/web/.env.production`. They are public by design (shipped to every browser anyway); Row-Level Security protects the data.
- **Backend behind interfaces:** `apps/web/src/services/types.ts` (`AuthService`, `HouseholdService`, `ProfileService`), Supabase implementation in `services/supabase.ts`, in-memory fake for UI tests.
- **Supabase CLI 3** is a root dev dependency; its config is `supabase/config.jsonc`.

## M3 design note (2026-12-17, owner question: many photos, fewer AI calls)

- Free-tier limits count **requests** (Flash: 20/day, Flash-Lite: 500/day), not images. One request can carry several photos, so a 40-photo scan can be 1 to 4 requests instead of 40, without merging pictures.
- Each image costs a fixed number of tokens set by `media_resolution` (Gemini 3 docs: about 280 low, 560 medium, 1120 high), whatever its size. 40 photos at medium ≈ 22K tokens, far below Flash's 250K tokens/minute.
- **Collages (merging 4 photos into 1) are not the default:** they save tokens we don't need to save, and each item gets a quarter of the pixels, so labels become unreadable and items at the edges get split or confused. Keep as an experiment, and as a fallback for Gemma 4 (only 16K tokens/minute).
- Plan for M3: the app resizes photos (≤1280 px), drops near-duplicates and very blurry shots on the phone, labels each photo with its location (fridge/freezer/pantry), and sends them in batches (size to be checked against the model's per-request image cap, which Vertex lists as 10–14 for some models). The AI returns one merged list without duplicates across photos.
- Measure on the golden photos: 1 photo per request vs batches vs 2×2 collages (accuracy and requests used), and record the result here. **Built:** the AI eval compares batches with one photo per request (`one_photo_per_request` option); results in "Golden-photo eval and photo changes (2026-12-18)" below: one photo per request won. Collages not built.

## Photo tips, prompt v2 and two M5 additions (2026-12-18, owner decisions)

- **Scan screen tips** (replace the old "step back" intro): one shelf or drawer per photo, close enough to read labels; labels toward the camera, drawers pulled out; good light, hold still; pick the place before each photo. Based on the eval: most misses were small items on crowded shelves.
- **Photo prompt v2:** go shelf by shelf and include small items; name an item only from a readable label or a clear look, otherwise ask; containers are often reused (yogurt, ice cream, margarine tubs, jars) so ask unless the contents match the label; use handwritten labels. Measured with the AI eval against v1 (see `docs/PROGRESS.md`).
- **Not done now** (ideas from the same review, for later): remembering a household's corrections as hints for the next scans (with M6 groceries), zooming into crowded photos (2–4 times the requests; measure first), barcode lookup with Open Food Facts for single items (M6), a paid model.
- **M5 additions:** ready-made prompt buttons on the Recipes tab (fixed, bilingual, one tap), and suggestions saved for the day per meal so reopening the tab costs no AI request (refreshed when the meal or the inventory changes, or on pull-down). Recorded in the Spec (section 5, feature 6; M5 work list and Done-when).

## Golden-photo eval and photo changes (2026-12-18, owner decisions)

- **Golden set:** the owner's 19 photos (kitchen fridge and freezer, pantry, basement fridge and freezer, chest freezer), shrunk to 1280 px with all metadata removed (one cropped to keep only the fridge door), in 6 cases of up to 4 photos with 150 expected foods. The owner corrected the uncertain ones (cantaloupe, frozen baguette, vinegar, prune juice, cider, Caesar dressing, frozen chocolatines; the freezer tubs hold spaghetti and poutine sauce, not yogurt or ice cream).
- **What the eval showed:** the models are rarely wrong about what they name (83–90% right) but on crowded shelves they name only part of the food. With 4 photos in one request at medium resolution, 3.1 Flash-Lite found 49%; at high resolution 55%; one photo per request 66%; both about 62–74% (one case timed out). The full Flash models (3.8, 3.6, 3) were no better, took 30–45 s and often timed out or answered 503.
- **Scorer fix:** items were paired with the first expected food sharing a word ("Peanut butter" took the "trail mix, nut" entry). They are now paired so that as many as possible match. The report gives **Right** and **Found** next to the old combined score.
- **M3 pass mark (owner):** the 80% target is counted on Right (the items the AI lists). Found is reported every run and tracked to improve.
- **Changes (owner approved):**
  - The app sends **each photo as its own request**, at most 4 at a time (Flash-Lite allows 15 a minute). Photos that fail are reported as before; once the daily limit is reached or the phone is offline, the photos not yet sent are not sent.
  - Photos are read at **high resolution** (`mediaResolution` default in the Gemini provider; about 1,120 tokens a photo instead of 560, far below the per-minute token limit).
  - Photo model order: **3.1 Flash-Lite**, 3.5 Flash-Lite, then 3.8, 3.6 and 3 Flash.
  - The household photo limit counts **photos**: 100 a day (`use_ai_quota(kind, amount)`, amount 1–4; a refund gives back the same amount). A modified app sending 4 photos in one request still uses 4.
- **Eval:** sends photos like the app (one per request, high resolution) and by default uses only the Flash-Lite models; options `together` and `medium_resolution` compare the alternatives.

## 2026-12-17 (M1, after hosting): sign-in emails through Brevo

- **Brevo free (300/day) as Supabase's custom SMTP**, owner approved. Removes the built-in service's limits (team members only, 2/hour) and allows the custom bilingual template with the 6-digit code, which Supabase's Free plan refuses with its built-in email.
- The SMTP key is entered only in the Supabase dashboard (Authentication → SMTP). `supabase/config.jsonc` declares no SMTP block, so `config push` never touches it.
- Brevo rewrites a hotmail.com sender to a `brevosend.com` address. Acceptable for a household app; authenticating an owned domain is the fix if deliverability suffers.
- Email rate limit raised to 30/hour (Supabase's default with custom SMTP).

## 2026-12-17 (M1 addition, owner request): invite links and "Share the app"

- **Invite link** `/join/CODE` and **app link** `/join`, shared through the phone's share sheet (`navigator.share`, clipboard fallback). No server-sent invite emails: nothing to store about the invitee, no Brevo quota used, no sending form to protect.
- Order is **sign in → join → install**: the code is kept in `localStorage` and shown on screen. Installing first would lose it on iPhone (Home Screen apps don't share Safari's storage).
- No household name before sign-in: showing it would need a function anyone could call with a code. The message itself names the household.
- **Install guide** for the phone in hand: Chrome's install prompt on Android when offered (`beforeinstallprompt`), written steps otherwise; Safari steps on iPhone. Hidden in the installed app; dismissible on Home.
- **Several households are supported** (family members create their own). Limits: one household per person (M10 for more), and the Gemini free quota is per Google project, so it is shared by all households: the planned per-household rate limit (M3) matters.

## 2026-12-17 (M2)

- **Removing an item is a soft delete (`deleted_at`).** Supabase Realtime checks Row-Level Security for inserts and updates, but not for deletes: a hard delete either never reaches the other member (filtered subscription) or, with `replica identity full`, could reach other households. Setting `deleted_at` is an update, so it is checked like any change. Members have no DELETE privilege; whole households are still deleted (cascade) when the last member leaves. Purging old soft-deleted rows can come with Export data (after the MVP).
- **Items cannot change household** (`household_id` is not updatable), and `created_by` / `updated_by` / `updated_at` are set by the database.
- **Live sync:** one Realtime channel per open app, filtered on the household. On every (re)connection the app reloads the list, and changes that arrive during a reload are replayed on top of it. After a dropped connection (phone asleep, network change) the app rebuilds the channel itself after 3 s instead of waiting for the library's slower rejoin.
- **Offline = read-only cache.** The household, profile and inventory are cached in `localStorage` (`cache:` keys; no photos, no prices) and cleared on sign-out. Offline, the app opens straight from the cache and disables changes. Queued offline edits were left out: they need conflict handling and the plan asks only for read-only.
- **Offline start with an expired sign-in token:** the auth library retries the token refresh for about 30 s before answering. The app remembers the last signed-in identity and, when offline (or after 5 s), opens from the cache; the library refreshes the token once back online, or signs out if the session was revoked.
- **Food pictures: Microsoft Fluent Emoji (flat), MIT**, one per category (15 SVGs, about 30 KB in all), bundled and precached. Categories are a fixed list in the database (`produce, fruit, dairy, eggs, meat, seafood, bakery, grains, canned, condiments, snacks, beverages, frozen, leftovers, other`).
- **Settings live on the More tab**, titled "Settings" as in the mockup. Any member can rename the household and set the dietary preference; only the owner removes members. **Leaving:** the oldest remaining member becomes owner; the last one out deletes the household and its inventory (the confirmation says so).
- **Language:** the phone's choice wins (stored on the device). It is also saved on the profile, for server-side texts later (notifications in M4).
- **Units (metric or imperial)** are per person, on the profile. In M2 they only change the unit suggestions; quantities are stored as typed.
- **Expiring Soon on Home:** past the date or within 3 days. M4 replaces this with the per-person "days before expiry" setting and estimated dates.
- **Two "Save" buttons on Settings got distinct names** ("Save the name", "Save the preference") so screen readers can tell them apart.

## 2026-12-17 (owner request): store receipts on hold

The owner asked for receipt photos, then put them on hold: they are in `docs/BACKLOG.md`, not in M3. The Spec already has receipts in Grocery mode (M6); nothing about receipts is built until the owner asks.

## 2026-12-17 (M3): AI functions, review screens, eval

- **Two Edge Functions, `analyze-photo` and `parse-text-update`, behind `AIProvider`** (`supabase/functions/_shared/ai/provider.ts`). `GeminiProvider` is the real one; `FakeProvider` (only when `AI_PROVIDER=fake`) gives canned answers for CI and local work. The app only knows `AIService` (`apps/web/src/services/types.ts`). The Gemini key is an Edge Function secret, never in the app.
- **Plan vs repo layout:** the plan suggests `/ai/prompts` and `/packages/shared`. Prompts live in `supabase/functions/_shared/ai/prompts.ts` (versioned `PROMPT_VERSION`) because Edge Functions can only deploy code under `supabase/functions/`; `ai/` holds the eval. No shared package: the few shared constants (places, categories, 4 photos per request) are duplicated in the app's `services/types.ts` and checked by tests on both sides.
- **Gemini REST, no SDK:** one `fetch` to `generateContent` with `responseJsonSchema` (structured JSON), `thinkingLevel: LOW`, and `mediaResolution: MEDIUM` for photos. Gemma models get the prompt inline and no schema or thinking settings. Fields checked against the API's discovery document (ai.google.dev is not reachable from the build environment).
- **Model fallback:** an ordered list per task. Photos: the three Flash models (3.8, 3.6 and 3 Flash, whose API ID is `gemini-3-flash-preview`; 20/day each), then the two Flash-Lite models (500/day each). Typed changes: 3.1 Flash-Lite, then 3.5 Flash-Lite, then Flash (3.1 first because 3.5 was often "503 overloaded" in the eval while being no more accurate; Gemma 4 was dropped after the first eval: 503 or invalid JSON on all 14 sentences; it can still be tried with the eval's model option). A model that is rate-limited, unknown, refuses the options or fails moves on to the next; bad JSON is retried once; a bad key stops at once. Model IDs are defaults in `gemini.ts`, checked by the AI eval (it lists the IDs the key can use), and overridable with the `GEMINI_VISION_MODELS` / `GEMINI_TEXT_MODELS` secrets.
- **Model output is never trusted:** it is validated with zod, and every item id must exist in the household's inventory; an id the model invents is dropped and the item is matched by name instead. Confidence under 0.6 always produces a question (Development Plan section 5). Several matching items → the user picks one; a remove/move/update that matches nothing is shown but cannot be confirmed.
- **Per-household daily limits:** 30 photo requests (since 2026-12-18: 100 photos, each photo counted) and 60 typed changes per household per day (Toronto date), counted in `ai_usage` by `use_ai_quota()` before calling the AI. The Gemini free quota is per Google project, so this keeps one household from using it all. Members can read their household's counts; only the function writes them.
- **Functions check the sign-in themselves** (`verify_jwt: false` + `auth.getUser`): Supabase's new publishable/secret keys are not JWTs, and the platform's JWT check is being retired for them. Calls without a valid user token get 401.
- **Photos:** resized on the phone (longest side 1280 px, JPEG 80%, orientation fixed, metadata dropped by the canvas), at most 12 per scan, sent 4 per request with their place (since 2026-12-18: one photo per request, 4 requests at a time); the app merges the results and removes duplicates. The functions never log or store photos or sentences (logs hold model name, status and timing only).
- **Nothing is saved without confirmation:** the AI only proposes; the review screens apply the confirmed changes through the normal inventory service, so they sync and follow the same security rules as manual edits. A matched item is updated instead of duplicated; typed "add" to an existing item adds the amount when the unit is the same.
- **After the M3 code review (2026-12-17):**
  - *Units:* a typed "add" to an existing item converts between g and kg, ml and l, oz and lb. If the units can't be converted, or the sentence gives no amount, the existing amount is left alone instead of being guessed. A scanned item that matches an existing one keeps the existing amount when the AI gave none.
  - *Different answer:* when a question's answer or an edited name changes what the item is, it is matched again against the inventory (same place, same name or simple name), so "Milk" never updates "Cheddar".
  - *Duplicates:* the same name in the same place counts once; different products that share a simple name (two kinds of cheese) are both kept.
  - *Partial failures:* if saving stops halfway (network), the items already saved are taken off the review list so a retry never saves them twice. If some photo batches fail, the ones that worked are still reviewed, with a note on how many photos could not be read.
  - *Quota refund:* a request that the AI could not answer (busy, down, bad answer) is given back to the household's daily count. Only the functions can do it (`refund_ai_quota`, granted to the server key only; never below zero).
  - *Time budget:* the model fallback never starts a call with less than 5 s left, and each call's timeout is cut to the time left, so a request can't run past the function's limit.
  - *Simple name:* items added from a scan or a typed change keep the AI's simple food name (used later by recipes); renaming an item by hand clears it.
- **Browser test (`e2e/ai.mjs`):** a real phone-size Chromium signs in, scans two photos, answers the question, confirms, and types "We finished the milk", on a local Supabase. In CI it runs the real Edge Functions with the fake AI; locally (`MOCK_AI=1`) a stand-in replaces the functions because the edge runtime image can't be pulled here. It also checks what leaves the phone: JPEG, upright, ≤ 1280 px, no camera data.
- **Golden photo preparation (`ai/prepare_golden.py`):** fixes orientation, resizes to 1280 px and saves a fresh JPEG without any metadata (location, camera), checked before writing.
- **Not in M3:** expiry estimates (M4), receipts (on hold, `docs/BACKLOG.md`), automatic blur and near-duplicate detection on the phone (left out: the review screen and the merge already handle repeats; revisit if the golden photos show a need).
- **AI eval on GitHub Actions** (owner choice): the key stays a GitHub secret, never in the agent's environment. Golden photos are committed (owner choice; food only, resized, metadata removed).

## 2026-12-17: security and test review (while waiting for the golden photos)

- **Security headers from a `_headers` file** (Cloudflare Workers static assets support it), written by a small Vite plugin at build time so the allowed Supabase address always matches the build. Policy: scripts, styles, fonts, manifest and service worker from the app only; network calls to the app and its Supabase project only (https and wss); images also from `blob:` and `data:` (photo previews, icons); no plugins, no framing, forms only to the app. Camera allowed for the app only; microphone, location and payment off. `nosniff`, `X-Frame-Options: DENY`, `strict-origin-when-cross-origin`. The CI browser test serves the built app with these headers and fails on any violation, so a future change that breaks the policy is caught before it ships.
- **Database guard test** reads Postgres's own catalog: it lists what signed-in users may call and write, so adding a function or a grant is a deliberate change to the test, not an accident.
- **Typed changes that can't be applied are shown, not dropped.** `planText` works through the sentence in order, keeping a running amount per item, and returns both what to save and, for each change it can't save, why: units that don't add up, no amount, no place for a move, or the item already removed. The review greys those out with the reason; they are not saved and not counted. An "update" without an amount never erases the stored one.
- **One detected item per existing item.** Two products that both match "Milk" in the fridge would otherwise overwrite each other's amount; the first one updates, the rest are added as new. Applied in the function, when merging photo batches, when the user renames or moves an item on the review, and again when saving.
- **Moving a detected item to another place re-matches it** ("Put it in the freezer" updates the freezer's item of that name, or adds one), like a rename does. Before, it moved the matched fridge item.
- **Share the app deletes a code nobody received** (share sheet closed or refused with nothing copied). Members can already delete their household's codes (Row-Level Security); no new database rule was needed. A refused share sheet (for example, too long after the tap) falls back to copying the message.
- **Accessibility check on every push (owner approved):** `e2e/a11y.mjs` walks every screen built so far (17 screens: sign-in to typed changes) in English and French at phone size and runs axe-core (WCAG 2.1/2.2 A and AA plus best practices); any problem fails CI, with the rule, the element and a screenshot. New screens get added to it as milestones add them. `axe-core` is the one new dev dependency (pinned, MPL-2.0, used by Lighthouse and most browser tools; never shipped to the phone). It reads button names from the app's translation files, so wording changes don't break it. Automated checks find about half of accessibility problems; M9's pass still includes a screen-reader walk-through on the phone. Lighthouse stays a one-off check.
- **Left-out rows are struck through, not faded:** fading the whole row lowered its warning text below 4.5:1 contrast.
- **`robots.txt` disallows everything:** the app is private and invitation-only; there is nothing for search engines.
- **Left as is:** 4 moderate `npm audit` warnings in build-time tools only (workbox's file matching); the suggested fix is a breaking downgrade and nothing of it reaches the phone.

## 2026-12-17 (owner request): choice of accent color

- **Settings → Preferences → Color**: 8 preset colors (orange stays the default) plus any color from the phone's color picker. The Spec (section 11) names one orange accent; the owner asked for a choice, so orange is now the default rather than the only color.
- **Only the accent changes.** The background stays dark (the Spec's dark-only MVP; a light theme can come later on the same tokens). Changing the color sets the three accent CSS variables (`--color-accent`, `--color-accent-strong`, `--color-on-accent`) on the page, so every screen follows without other code changes.
- **Readable whatever is picked:** a custom color is lightened just enough to reach 4.5:1 contrast with the dark cards (WCAG AA), and the text on accent buttons is black or white, whichever contrasts more. A test checks every preset.
- **Saved on the phone** (`localStorage` key `theme:accent`), like the language: it applies before the first screen draws, works signed out and offline, and survives sign-out. Not stored in the database.
- **App icon: white, the same for every color (owner decision, same day).** The icon briefly followed the chosen color (one manifest and icon set per preset); the owner preferred a single white chef's hat on the dark background, so that was removed. Chrome's source showed that a manifest at a new URL is accepted when the manifest `id` stays the same, so phones that had picked up a colored icon go back to the white one at Chrome's next check (about once a day; Chrome may ask to update the icon). The in-app colors still follow the setting.

## 2026-12-17 (owner requests, during M3): recipes, and a plan review

- **Recipes tab** (Spec section 5, feature 6; plan M5 and M7): suggestions shown by default from the inventory, time and difficulty filters, "Don't suggest again" (M5); favorites with "You might like these" and "Something new to explore" (M7, with saved recipes, since favorites are saved recipes); seasonal and occasion recipes later (`docs/BACKLOG.md`). Favorites wait for M7 because they need Save Recipe; they can move to M5 if the owner prefers.
- **AI quota for recipes:** one request returns all sections, kept on the phone for the day; filters narrow what is shown before asking again; a recipe daily limit per household, set in M5 from the free-tier numbers of that time.
- **Plan brought in line with what was built:** sign-in by code or link (Brevo), Cloudflare Workers hosting, no `/packages/shared`, eval in `ai/` on GitHub Actions, browser tests in CI, `ai_usage` table, functions checking sign-in with `auth.getUser`.
- **M6** now starts with photos of the groceries; receipts stay on hold until the owner asks. Its test no longer needs a receipt.
- **Done-when tests added** for the new recipe features (M5, M7) so they are checked, not just built.
- **New risk recorded:** open sign-up lets anyone with the address use the shared free AI quota; per-household limits soften it.
- **Owner decision: sign-up by invitation only, for now** (plan M3b, built with M3 and merged together). Creating a household needs a one-time code from "Share the app"; joining one already needs the household invite. Checked in the database (`create_household`), not only in the app. Signing in itself stays open (Supabase can't tie an email sign-in to a code without an auth hook), but an account without a household can't see data or use the AI.
- **Meal types and time of day (owner request):** every recipe has a meal type (breakfast, lunch, supper, dessert, snack; in Québec French déjeuner, dîner, souper, dessert, collation, since "dîner" is lunch there). The tab opens on the next meal by local time (breakfast until 10:30, lunch until 14:00, supper until 20:00, then dessert and snacks), changeable in one tap. Suggestions are cached per meal type for the day, so a household uses a few AI requests a day for them, not one per tab open.

## 2026-12-17 (M3b): how invitation-only works

- **Codes have a kind** in the existing `invite_codes` table: `join` (household invite, 72 h, one live per household) and `new_household` ("Share the app", 7 days, at most 10 waiting per household; each share makes its own so several people can be invited). Same 8-character format, so one field on the setup screen takes both; `invite_kind()` tells the app which form to show.
- **Enforced in the database:** `create_household(name, code)` replaces `create_household(name)` (dropped), and refuses anything but a valid, unused `new_household` code. Wrong kind, used, expired and unknown codes all give the same `invalid_invite` error.
- **Sign-in stays open:** Supabase creates the account on the first emailed code, and tying that to an invitation would need an auth hook. An account without a household sees no data and can't use the AI (`use_ai_quota` needs a household), which is what protects the free quota. Sign-in emails are already rate-limited by Supabase and Brevo.
- **Bootstrap:** `admin_app_invite()`, callable only with the secret key (SQL editor, tests), makes a code when no member can (fresh project, or everyone left).
- **Not changed:** existing households and members, the household invite flow, and old `/join` links (they now open the "You need an invitation" screen).

## 2026-12-17: second plan review (after the recipe, invitation and store questions)

- **Order fixed:** "Did you like it?" (star or hide) moved from M6 to M7, where favorites are built; M6 offers "Don't suggest again" only.
- **Recipe sources** are now part of M5's work list; if Google's search grounding isn't usable on the free tier, M5 ships without them (recipes say "Suggested by the AI") and they follow later. Favorite websites as preferred sources come with favorites (M7).
- **M5 is now the largest milestone** (suggestions by meal and time of day, three filters, chat, hidden recipes, sources, basic shopping list, eval): suggested effort raised to High; free-tier limits are checked again before M5.
- **Text brought up to date:** summary (family households by invitation), privacy principle (saved and hidden recipes, invite codes and AI counts are in the database), invite code kinds, receipts marked on hold in Phase 2, invitation-only in the security section and the MVP acceptance criteria, Share the app in Settings, at most 50 hidden titles sent to the AI (all filtered in code), M10 "multi-household" means one person in several households.
- **No conflict between the Spec and the plan** remains that needs an owner decision.

## 2026-12-17: M5 research, recipe sources (docs only; decided the same day, see the end)

Facts and links: `docs/SERVICES.md`, "Grounding with Google Search and URL context". What they mean for the recipe plan:

**Where the plan and Google's grounding terms collide** (they apply only to recipes found with Google Search, not to recipes the AI writes itself):
1. *Suggestions kept for the day and shared by the household* (Spec 5): grounded results may not be cached, and may be shown only to the person who asked. So grounded suggestions can't be reused for the day or shown to the other member; each person and each refresh would be a new request.
2. *Saved and favorite recipes for the household* (M7): an end user may save an individual result that was shown to them, but results may not be used "to create a database". A household's shared saved list in Supabase is close to that line.
3. *Favorite sites as preferred sources* ("You might like these" leaning toward them): learning from grounded links is not allowed.
4. *Google's Search Suggestions* must be shown with every grounded result. They come as Google's own HTML and CSS, which the app's security policy (no inline styles) would block; it would need a policy exception or a sandboxed frame.
5. *The link*: Google gives a redirect link and the site's domain, not the page's own address or title. The card can say "from ricardocuisine.com" with that link. Resolving the redirect to store the real address would count as collecting links.

**Options for M5 (to choose before M5 starts)**
- **A. Free, small:** grounding on Gemini 2.5 Flash-Lite, about 20 grounded requests a day for all households together, JSON from the prompt (no schema with search on 2.5), with points 1 to 4 handled as above (no daily cache for grounded suggestions, no preferred sites, Google's chip shown). Older model; its recipe quality would need the eval.
- **B. Paid, small cost:** a separate Google project with billing, used only for grounded recipes, on Gemini 3 and newer: 5,000 search queries a month free, tokens billed (estimate $1–2 a month for one or two households). The same terms (points 1 to 5) apply. Photos and typed changes stay on the free project. Breaks the plan's "monthly cost 0 USD" target unless the owner accepts it.
- **C. Free, no web search (recommended for M5):** suggestions say "Suggested by the AI" (already the plan's fallback), and sources come from the household itself. **Add a recipe from a link:** paste a link from any recipe site; the AI reads the page (URL context tool, free tier, current models) into a recipe card with the site's name and the real link. Those recipes are the household's own, so they can be saved, shared and favorited, and their sites can become the preferred sites. None of points 1 to 5 apply. Grounding (A or B) can be added later behind the same interface if wanted.

Recommendation: **C** for M5. It keeps the app free, keeps every source real (the link the user gave), and keeps the M5 and M7 plans (daily shared suggestions, household favorites, preferred sites) as written. The owner's wish to know "which website it comes from" is met for the recipes they actually cook. To decide: A, B or C (or C now and B later).

**Owner decision (2026-12-17): a mix of A and C, all free.**
- Asking for a site in the chat ("Give me a recipe for lunch from Ricardo") searches with Gemini 2.5 Flash-Lite, within its free limit (about 20 a day for all households). The answer follows Google's terms: shown to the asker only, with Google's search buttons, not cached, not shared, not used to learn preferred sites.
- When those searches are used up (or find nothing), the app opens the same search in the browser (`site:ricardocuisine.com lunch ...`) and says why.
- Sharing (Android) or pasting a recipe page into the app turns it into a recipe card with the real link; that is how a found recipe is kept (saved list and favorites in M7), and the sites of those recipes become the preferred sites.
- The default suggestions don't search and stay shared for the day, as planned. The AI never puts a site's name on a recipe it wrote itself.
- Option B (paid search on Gemini 3) stays possible later behind the same interface. Changes made in the Spec: section 5 "Source", the AI layer's "Recipe sources", M5's work list and "Done when", and the risk table.

**Follow-up (owner, 2026-12-17):**
- **Choose ingredients (M5):** tick a few inventory items, optionally a site and the meal type; **Search the web** opens a Google search in the browser built by the app (no AI, no limit, no cost); **Suggest with the AI** uses them as "must use".
- **Recipes from a shared or pasted link moved from M5 to M7**, together with Save Recipe, favorites and "Did you like it?", so a shared recipe can always be kept; it also keeps M5, the largest milestone, from growing. Until M7, recipes found in the browser are cooked from the browser. Swapping M6 and M7 stays possible later if the owner wants saved recipes sooner.

## 2026-12-17: M4 research, expiry dates and notifications (docs only; owner choices made the same day, see the end)

Facts and links: `docs/SERVICES.md`, "Scheduled job, Web Push and shelf-life data". Nothing is built; M4 starts only after M3 is merged. Proposed design, fitting the plan as written:

- **Shelf-life table:** one compact static table in the repo (shared by the app and the functions), keyed by the simple food name the AI already gives each item (`canonicalName`), with days for fridge, freezer and pantry, plus defaults per category for anything not listed. Values from USDA FoodKeeper (public domain), with Health Canada's chart winning for meats, poultry, fish and leftovers where they differ (it is the Canadian reference). French names written once and checked by the owner. The AI is asked only for foods the table doesn't cover (as the plan says). No new service, no database table.
- **Daily check:** an hourly Supabase Cron job calls an Edge Function with the secret key from Supabase Vault. Each hour it notifies the members whose chosen morning time (default 8:00, in their own time zone saved from the phone) has come, about items expiring within their chosen number of days (default 2). One notification per person per morning, listing the items. About 720 calls a month (free limit 500,000). The function and its tests check that users can't reach the `net` schema where the key waits.
- **Web Push:** `npm:web-push` in the function; subscriptions in a `push_subscriptions` table (user, endpoint, keys) with Row-Level Security; a subscription the push service reports as gone is deleted.
- **Asking permission:** never on opening the app. After the first scan or item with an expiry date is saved, a card offers "Get a heads-up before food goes bad?" and asks only when tapped; the same switch is in Settings. A prompt that times out with no answer (Chrome 155+) is not taken as "no": the card stays available, and the app notices if the person subscribes later from Chrome's site controls.
- **If the free project pauses** (a week with very little use): Supabase emails the owner a week before; the daily job's requests should prevent it. Noted as a risk, not a blocker.

**Owner choices (batched; needed when M4 starts):**
1. **Shelf-life data:** the USDA site blocks automated downloads. Proposed: the owner downloads the FoodKeeper English JSON once in a browser and sends the file (it is public data, not a secret); Claude builds the compact bilingual table from it. Without it, the table would rely on Health Canada's shorter chart plus category defaults.
2. **Push keys:** proposed: a one-time GitHub Actions workflow creates the VAPID keys and saves the private key straight into the Supabase function secrets with the existing deploy token, so nobody ever sees it; the public key is printed and committed (it is public). Alternative: the owner creates them on a computer and adds the private key in the Supabase dashboard.
3. **Defaults:** notifications at 8:00 in the morning, for food expiring within 2 days (both changeable in Settings, as the plan says).

**Owner answers (2026-12-17):**
1. **Shelf-life data:** the owner downloaded the FoodKeeper English JSON; it is in `data/foodkeeper/` with its source and checksum. Checked: the real USDA file, 661 foods in 14 categories. Its own version sheet says version 128, modified 2018-09-06, although data.gov lists a 2025-01-22 update. Some foods give a rule instead of days (milk: "Package use-by date"), so the table will need category defaults for those.
2. **Push keys:** automated with a one-time GitHub Actions workflow (built in M4) that creates the VAPID keys, saves the private key directly as a Supabase function secret with the existing deploy token, and prints only the public key to commit.
3. **Defaults:** 8:00 in the morning, food expiring within 2 days; both changeable in Settings.

## 2026-12-18 (owner request): clear a place before a big cleanup

- **What:** on the Inventory screen, with one place picked (Fridge, Freezer or Pantry), a **Clear the freezer…** button at the bottom of the list removes every item of that place for the whole household, so a fresh scan can replace it. Never offered on **All**, on an empty place, or offline.
- **Strong confirmation:** a warning panel says how many items go and that it affects everyone; the user must type the place's name (as shown on the tab, capitals and accents ignored: "congelateur" works) before the **Remove N items** button unlocks. Cancel forgets what was typed.
- **Undo:** after clearing, the panel offers **Undo** (puts the same items back) and **Scan the freezer now**. Undo lasts until the user leaves the screen or picks another place.
- **How:** one soft-delete `UPDATE` (sets `deleted_at`) scoped to the household, the place and live items: all or nothing, checked by the existing Row-Level Security and synced to the other phone like any removal. Undo clears `deleted_at` on the returned ids. No new SQL or policy; database tests cover a member clearing and restoring and an outsider failing at both.

## 2026-12-18 (owner request): project skills for Claude

Four short instruction files in `.claude/skills/` so every Claude session works the same way,
even after a long conversation is summarized: **milestone-done** (all checks, docs, push, ask
before merging), **local-stack** (Docker and Supabase repair, builds, database and browser
tests), **ai-eval** (run, read and record the eval), **add-ui-text** (English and Québec French
strings, plurals, typography). Markdown only; they change nothing in the app. Update them
when a command or a rule changes.
- **Third-party skills (owner request, same day):** Supabase's `supabase` and `supabase-postgres-best-practices` (MIT) and Anthropic's `frontend-design` (Apache 2.0), copied unchanged into `.claude/skills/` instead of installing the plugins, so every session has them. The Supabase MCP server (direct access to the hosted database) is left out: changes keep going through migrations, tests and the deploy workflow. `CLAUDE.md` says which rules win when they differ (the mockup for the look; hand-written migrations).


## 2026-12-18: M4 built, expiry dates and morning alerts

**Shelf life**
- One table, `apps/web/src/lib/shelfLife.data.json` (299 foods, 1,062 English and French names, plus days per category), made by `data/foodkeeper/build_shelf_life.py` from the USDA FoodKeeper file. Rerun the script after changing it; never edit the JSON by hand.
- The **shortest** time of each FoodKeeper range is used (better an early nudge than spoiled food). Times counted from purchase come first, then plain times, then times after opening. "Indefinitely" means no date. Rules like "package use-by date" are left out, so the category default applies.
- **Health Canada** values win for ground meat, poultry, fish, shellfish, leftovers and soup (shortest of each range). canada.ca did not answer from this environment: the values were read from search-result summaries of the canada.ca pages; worth a glance by the owner.
- A few common foods FoodKeeper doesn't time (milk, sour cream, baguette, tomato, soda, beer, cider…) got values written by hand in the script.
- **No AI call for shelf life** (the research suggested asking the AI for unknown foods): the category defaults cover every item, it costs nothing and works offline. Revisit if the owner sees bad estimates.
- Matching: by the AI's simple name (`canonicalName`), then the item name, ignoring accents, case and plurals; otherwise the longest known phrase inside the name ("lait 2 %" → milk).
- **Which dates the app changes:** a date the app estimated is redone when the item is moved (from today) or renamed or re-categorized (from the day it was added). A date a person typed is never changed. Stored as `expiry_estimated` on the item.
- Home's **Expiring Soon** stays at 3 days (the same window as the amber "Expires in N days"). The earlier note that M4 would replace it with each person's alert setting is dropped: the alert window can be 0 days, which would empty Home.

**Alerts**
- **Push keys, changed from the owner's choice of 2026-12-17** (a one-time GitHub workflow): `send-expiry-push` makes the VAPID keys itself the first time someone turns alerts on and keeps them in Supabase Vault, readable only by the server. Same result (nobody sees the private key), with no workflow, no extra token permission and nothing to commit. No `VAPID_PRIVATE_KEY` secret is needed.
- **Hourly job:** Supabase Cron runs `private.run_expiry_alerts()` at :07 every hour; it calls `send-expiry-push` through `pg_net` with a random secret made by the migration and kept in Vault (not the project's secret key, so a leak of it can only start an alert run). The function records its own address in Vault the first time someone turns alerts on; until then the job does nothing.
- **Who gets what:** people with alerts on at least one phone, once a day, during the 3 hours from their chosen time (default 8:00) in their own time zone (saved from the phone). One notification per person lists their household's food expiring from today to N days ahead (default 2; Settings offers 0, 1, 2, 3, 5, 7). Nothing is sent when nothing expires. Used-up and removed food is left out.
- **Asking permission:** never on opening the app. On the Inventory, once there is food with a date, a card offers **Turn on alerts** / **Not now** ("Not now" is remembered on that phone); the same switch is in More. A question closed without an answer is not taken as "no". Blocked: the screen explains how to allow notifications in the phone's settings.
- **Phones:** a phone's push address is saved for the signed-in person (at most 10 per person; the same phone moves to whoever turns alerts on last). Opening the app saves it again. Signing out removes it. Addresses the push service reports as gone (404/410) are deleted.
- **What is stored:** the push address and its keys (the Spec's "notification subscription"), the alert time, days before and time zone on the profile. No item names are logged.
- **Notification tap:** opens `/alert?items=…` (at most 20 ids), the bell screen from the mockup; items used or removed since are left out.
- **pg_net and app users:** on Supabase, the grants on the `net` schema belong to `supabase_admin` and can't be revoked by a migration. App users still can't reach it: the API serves only the `public` schema (a test checks `net`, `vault`, `cron` and `private` all answer "schema not exposed"), and the job's secret only lets someone start an alert run.
- **Library:** `npm:web-push@4.0.0` in the function, behind a `PushSender` interface. Checked under Deno 2.9: key creation, encryption (decrypted back with the reference library) and a real request to Google's push service (answered 410 for a made-up phone, handled as "gone"). CI runs the function in Supabase's own edge runtime, including the Cron → pg_net → function path.
- **Not done:** the browser's `pushsubscriptionchange` event (rare on Android); opening the app saves the current address again, which covers it. No small monochrome status-bar icon yet (Android shows Chrome's).
- **Fix after the first phone test (2026-12-18):** "Send a test now" failed with `server_error`. The function read the `push_subscriptions` table directly with the server key; the hosted project does not open new tables to the API roles without an explicit grant, while the local stack does, so every test passed here. The function now uses two server-only database functions (`push_addresses_of`, `forget_push_address`), and the migration removes the server key's table access so the local tests behave like the hosted project. Rule from now on: server code reaches tables only through functions with explicit grants.

## 2026-12-18 (owner request): join with the invitation code alone, email optional

The second member found joining hard (email, code, then the invite). Owner's choice: "the code is the sign-in", with an optional email (option 2 of 2).

- **Guest accounts:** "Continue with my invitation" (or a typed code on the first screen) signs in with Supabase's anonymous sign-in, then the usual setup screen uses the code. Nothing else changed in the database: a guest is an `authenticated` user like any other, so the M3b rules still apply (no valid code, no household, no data, no AI). The profile starts as "Me" in the phone's language; the setup screen asks for the name and requires it.
- **The code is checked on the setup screen, not before sign-in:** checking it first would need an open database function that tells strangers whether a code exists. A typed code in the wrong format is refused before anything is created.
- **Optional email:** More → Account → Add your email: Supabase's "change email" with a 6-digit code (`supabase/templates/add-email.html`, English and French), then the account is a normal email account. An email that already has an account is refused with an explanation.
- **Email confirmations turned on** (`auth.email.enable_confirmations`): with them off, Supabase applied an email change at once without any code, so a guest could have claimed someone else's address. Found while testing; a database test now checks the email is not on the account until the code is typed. Email sign-in is unchanged (a new person gets the "confirmation" email, the same code email).
- **Abuse:** Supabase allows 30 guest sign-ins per hour per IP. No CAPTCHA (it would add a third-party service and a step for every new person); a guest without a code can do nothing. Supabase never deletes guests by itself, so `private.delete_stale_guests()` runs daily (Supabase Cron, 9:23 UTC) and deletes guests older than 2 days that are in no household.
- **Signing out a guest** loses the account (no email to come back with): the app asks first and suggests adding an email.
- **Spec conflict, flagged:** the Spec's M1 says "Email sign-in"; email is now optional for invited people. Behaviour is the Spec's domain, and this is the owner's own change, recorded in the Spec as an owner addition.

## 2026-12-18 (owner request): official API first, for recipe sites and grocery stores

For each recipe site (Ricardo, Trois fois par jour, Coup de Pouce, Allrecipes) and each store (Métro, Super C, Maxi, IGA), the first check is for an official API or data feed whose terms allow this use (developer portal, partner or affiliate program, published feed). Where one exists, it comes before any other way of reading the site.

- **Stores (M8):** the order is an official API or feed, then an aggregator's API or feed whose terms allow it, then the store's own flyer or grocery pages where their terms and robots rules allow automated reading, then manual prices for that store (owner decision of 2026-12-18: respect the terms). Results go in `docs/PRICES.md`.
- **Recipe sites (checked before M7):** an official API, where there is one, comes before Google Search grounding for "from <site>" requests and before AI page reading for shared links. One addition of mine: for a shared link, the recipe's structured data that sites publish for search engines (schema.org `Recipe` in the page) is read first. It is exact, costs no AI request, and the AI only fills what is missing. Results go here.

## 2026-12-18: M5 recipes, as built

**Owner answers at the start of M5:** saved suggestions are shared by the household (database, not the phone); the four default recipe sites are Ricardo, Trois fois par jour, Coup de Pouce and Allrecipes; the household can edit the list (More → Recipe sites, at most 20).

- **Kept answers:** default suggestions and ready-made prompts are kept for the day in `recipe_suggestions`, one per mode, prompt, meal, filters and language, shared by the household. Reopening the tab, or the other member opening it, makes no AI request. A kept answer is redone the next day (Québec time), on **New ideas** or pull-down, or when the inventory changed a lot: an item a kept recipe uses is gone, or 3 or more items were added or removed. Typed requests and chosen ingredients are never kept.
- **Spec conflict, flagged:** the plan said kept "on the phone"; the owner chose shared by the household, so it lives in the database (no personal data in it: titles, ingredients, steps).
- **Next meal by the phone's clock:** breakfast until 10:30, lunch until 14:00, supper until 20:00, then a snack (dessert is one tap away).
- **Recipe limit: 40 requests a day per household** (`DAILY_LIMITS.recipe`). Gemini 3.1 Flash-Lite allows about 500 a day for the whole project (`docs/SERVICES.md`), shared with photos and typed changes; 40 covers every meal and several refreshes. A request the AI fails is given back.
- **Filters:** time (any, under 20, under 45 min) and difficulty narrow what is shown on the phone. When fewer than 2 recipes are left, the app asks once more with the filters (a separate kept answer).
- **Web searches ("from <site>"), as designed:** only for a typed request naming one of the household's sites, or chosen ingredients with a site. One recipe per search, on `gemini-2.5-flash-lite` (the only free model with Google Search, about 20 a day for the project). Limits: 5 a day per household, 15 for the project (`WEB_SEARCHES`), leaving room for the AI eval's 2. Counted in the database before the request, given back if it fails.
- **Sources come only from Google's grounding data:** the link is the page from the named site that the answer cites most (or the only one), Google's redirect link as returned. No page from the site → no recipe: the app offers the browser search instead. A recipe the AI wrote itself never shows a site.
- **Browser search fallback** (searches used up, failed or empty) and **Choose ingredients → Search the web:** a plain Google search link built in code from the sentence or the chosen items (filler words removed, the meal word in the user's language, `site:` when a site is named). No AI, no limit.
- **Google's terms for search results:** shown only to the person who asked, never kept, with Google's Search Suggestions under the recipe exactly as sent. They are HTML and CSS, so they are shown in `public/search-suggestions/`, a page framed in a sandbox (scripts and pop-ups, no same-origin access) with its own security headers (inline styles, https images, framing by the app only); the app's own strict policy is unchanged. Checked with Cloudflare's local server and in a browser.
- **Don't suggest again:** `hidden_recipes`, shared by the household, matched by a normalized title (accents, case and punctuation ignored). Every hidden title is filtered out in code; the 50 most recent also go in the prompt. Undo on the card; More → Hidden recipes to bring one back.
- **Add missing to the list:** adds the missing ingredients with the recipe's name to the shared shopping list. The M5 list is basic (add, tick, remove, remove ticked, live on both phones, read-only offline); M7 adds the rest. Removals are soft (`deleted_at`) so the other phone's live feed sees them. At most 300 items.
- **Found while testing, 2026-12-18: no free search for this project.** Google no longer opens Gemini 2.5 (the only free models with search) to new projects (HTTP 404, "no longer available to new users"), and Gemini 3 and newer have a free search quota of 0 (HTTP 429). Until the owner decides, the app has **no search model** (`DEFAULT_SEARCH_MODELS = []`): "from <site>" opens the browser search at once, with "Recipes from Ricardo open in your browser", and counts no search. The search code, the source checks and their tests stay; setting the `GEMINI_SEARCH_MODELS` secret turns it on. Choices for the owner: (1) stay free, with browser searches, and real sources through shared pages in M7 (the URL context tool is free); (2) billing on a separate Google project used only for search (Gemini 3: 5,000 free searches a month, then $14 per 1,000, plus tokens, about $1–2 a month), which breaks the 0 USD goal of M9; (3) an official recipe-site API, if the pre-M7 check finds one.
- **AI eval for recipes:** 20 cases (`ai/recipe-cases.json`) run through the function's own code with the real model; a search case passes only if the source is a page Google returned for that request, from the named site.

## M6 as built (2026-12-18)
- **Groceries is a photo label, not a new screen.** The scan screen's place choice gains "Groceries"; everything else (one photo per request, the review, the daily photo limit) is the same pipeline. The function accepts `groceries` as a photo label only; the AI must still give each item a real place.
- **Groceries match the same food in any place**, preferring the place the AI proposes; with a match, the item goes where that food already is (the purchase tops it up). The model's ids are still checked against the household's inventory.
- **Bought amounts add up** in the stored unit (same rule as typed "add" changes, now one shared helper). If the units don't convert, the purchase is saved as its own item rather than guessed.
- **A topped-up item keeps its older expiry date**: the alert follows the oldest food in it.
- **Groceries prompt rules are sent only with a groceries photo** (prompt v3), so fridge/freezer/pantry results stay comparable with the M3 eval.
- **"I made it" deducts in the app, not with the AI**: recipe amounts are read in code (metric, cups 250 mL, tbsp 15 mL, tsp 5 mL, fractions, counts like "2 eggs"). Units that don't compare are left for the user to fill in. No AI request, no new database table.
- **After cooking, only "Don't suggest again" is offered** (Spec M6); the star and "Did you like it?" come with favorites in M7.

## Recipe sites: official API check, before M7 (2026-12-18)
- **No official public API** at Ricardo (ricardocuisine.com), Trois fois par jour, Coup de Pouce or Allrecipes (People Inc., formerly Dotdash Meredith). Searches found only the sites' consumer features (My RICARDO, grocery lists), magazines, unofficial scrapers and unrelated recipe APIs (Spoonacular, Edamam…), which don't carry these sites' recipes. Access would mean asking each company for a licence: not worth it for a household app. **(a) official API: none; (b) aggregator API: none that carries these sites under terms that allow this use.**
- **Shared links are read with Gemini's URL context tool** (supported on Gemini 3.1 and 3.5 Flash-Lite; "Free of charge" on the free tier, per ai.google.dev pricing, re-read 2026-12-18). Google fetches the page (from its own index first, then live), not our server: no automated access to the sites from this project, no server-side fetch to protect against private addresses, and pages that block unknown robots still work. One request reads the page and builds the card (have / missing from the inventory), so it counts in the household's 40 recipe requests a day.
- **Change to my earlier note** (Spec section 7 and plan §7 item 1, "schema.org Recipe read first"): the app does not fetch pages itself. URL context gives the model the page, structured data included; the prompt asks for the page's own ingredients and amounts. Reading the structured data ourselves would mean our server downloading the sites' pages, which their terms usually forbid for "automated means". Flagged to the owner.
- **The source shown is the link the user shared**, and only when Google reports the page as read (`url_context_metadata`, status success); otherwise the app says the page could not be read and offers to open it in the browser. The site's name comes from the link's address, never from the model.
- **Grounded search results** (if search is ever turned on) can't be saved: Google's terms forbid building a database from them. Their card offers opening the page; sharing it back into the app makes it the household's own.

## M7 as built: recipes from a link (2026-12-18)
- **`read-recipe-link` Edge Function** behind `AIProvider.readRecipePage` (Gemini and the fake). Request: the shared or pasted text; the first `https` link in it is used, without its `#fragment`. Links to IP addresses, `localhost`, names without a dot, ports or user names are refused (`bad_link`) before any AI request.
- **JSON schema together with the URL context tool**: a Gemini 3 preview feature. A model that refuses the combination (HTTP 400) is asked once more with the shape in the prompt only, then the next model. Gemma models are skipped (no tools). One request per model, no retry on a bad answer.
- **No card unless Google read that site's page.** A recipe the model wrote while Google fetched nothing, or another site, is dropped and the app says the page couldn't be read. Without this, the model can invent a plausible recipe from the link's words alone.
- **The page's recipe is shown as it is**: no meal, time, difficulty or "Don't suggest again" filter (the user chose it). The model translates it to the app's language and summarises the steps in its own words.
- **Android share target** in the web manifest (`GET /recipes/link?title&text&url`): a shared page is read as soon as the screen opens. iPhone and computers paste the link (Recipes tab and saved list: "Add a recipe from a link").
- **Real results (AI eval runs 50256490055 and 50257333715, Gemini 3.1 Flash-Lite):** Ricardo (English page, card asked in French) and Trois fois par jour (French page, card asked in English) were read correctly in 5 to 10 s, with the ground beef matched to the inventory. A page with no recipe gave no card. **Allrecipes refuses Google's page reader** (`URL_RETRIEVAL_STATUS_ERROR`, twice): the app shows "couldn't read the page, some sites don't allow it" and a button that opens it in the browser. Reading Allrecipes another way (our server downloading the page) would go against the owner's "respect each site's rules" choice: question for the owner. The eval keeps an Allrecipes case marked `blocked`, which reports when the site can be read again.

## M7 as built: favorites, sections, substitutes, the list by aisle (2026-12-18)
- **Saved recipes are a copy of the card** (`saved_recipes.recipe`, JSON, under 30 kB) with its title key, so the card opens offline-free of the AI and is checked against the inventory again when shown (same food, see "M7 review fixes"). Only the star changes after saving; saving again can only add the star. 200 per household (a database trigger), shared by the household.
- **A recipe found with Google Search can't be saved or starred** (Google's terms); a recipe from a shared link can (the household gave the link).
- **Sections come from the same single request** as the plain suggestions (3 + 2 + 2 recipes instead of 4, so a little more output, no extra request). They start once there is one favorite; the day's kept suggestions note whether they had sections, so starring the first favorite brings them at the next refresh. The favorites' titles (20 most recent) and their sites go into the prompt; favorites and hidden recipes are filtered out in code too.
- **Substitutes are one short text per missing ingredient**, with an inventory id only when the household has it (checked in code, and again on the saved list). No separate request.
- **The list's aisle is computed in the app** from the shelf-life table (the generator now tags each food with a store aisle from its section; only that field changed in the generated file), with "frozen …" lines in frozen. No database column: both phones compute the same aisle from the name, and nothing changes for old lines.
- **Two phones editing the list:** changes are per field (ticking doesn't overwrite a new amount), adds are inserts, and removal is a soft delete. An update now skips removed rows, so ticking a line the other phone just removed drops it instead of bringing it back.

## M7 review fixes (2026-12-18)
- **A page Google couldn't read doesn't use up a request** (refunded, like an AI error): the household didn't get anything for it. A page that was read but holds no recipe still counts.
- **Recipe titles the household kept or hid go in the request as quoted data**, not in the rules. The rules say those titles are data, never instructions: a title copied from a web page can't steer the AI.
- **The day's kept suggestions check favorites again when shown**: a suggestion starred after the answer was kept doesn't come back as "new".
- **The 200 saved recipes limit doesn't block saving one that is already saved** (on two phones at once, or starring it later).
- **A recipe removed on one phone and starred on the other**: the app says it was removed and refreshes the list, instead of pretending it was starred.
- **Only the link is sent** when a page is shared or pasted, not the text around it.
- **Saved recipes match the inventory by food, not by any shared word**: "chicken" matches "frozen chicken breasts" and "basmati rice" matches "rice" (extra words that only name the cut or state, or the same food in the shelf-life table), but "butter" doesn't match "peanut butter", and "chicken" doesn't match "chicken broth".

## M8 as built: Price Check with prices typed by hand (2026-12-18)
- **Every store is manual price entry.** Research in `docs/PRICES.md`: no official or public aggregator API; Super C and IGA block robots outright; Metro forbids automated searches in its robots rules and limits use to "personal, non-commercial"; Maxi's price API (`api.pcexpress.ca`) disallows all robots but Google. Owner decision 2026-12-18: respect each site's rules, otherwise manual price. The plan's M8 "Done when" (fetched prices from three stores) is met with typed prices: flagged to the owner.
- **Prices live in the phone's browser storage** (the app's local cache, cleared on sign-out), not IndexedDB: a few kilobytes of numbers don't need it. Spec rule kept: no prices in the shared database, so each phone has its own.
- **Remembered per store and per item name** (the same normalized name as the shelf-life table), for 90 days; "maybe out of date" after 14. A price is for the item as bought (the amount on the list isn't multiplied in).
- **No AI product matching** (Plan §7 step 4): a typed price already belongs to a list item. It comes back if a store's prices can ever be read.
- **`PriceSource` interface per store** (`apps/web/src/lib/prices.ts`), with the manual source for all four. It runs in the app, not in an Edge Function: a store that allows reading its prices later gets an Edge Function and a source file (browsers can't call store sites directly).
- **`stores` table** (Spec data model): name, chain, address, website; no prices. Defaults for every household; the existing households also get the nearest Metro's address (metro.ca store locator). The other addresses couldn't be checked without going against those sites' robot rules, so the owner adds them in More → Stores.

## M9 as built: hardening (2026-12-18)
- **Delete household data deletes the household, not the accounts.** The Spec asks for "delete household data". Deleting sign-in accounts needs the server's admin key (an Edge Function) and wasn't asked for; members keep their account and can be invited again. The owner types the household's name, which the database checks too.
- **Export is made on the phone** from the same reads the app already does (no new server code), and includes the prices typed on that phone. Members appear by name and role only.
- **Crash screen without crash reporting:** a crash is shown and logged on the phone only. A reporting service would send data elsewhere; not worth it for one household.
- **CI saves Actions minutes** (private repo, 2,000 a month): docs-only pushes skip CI, and a newer push cancels an older run on the same branch. Making the repo public would remove the limit (no secrets are in it); owner's call. *Done 2026-12-19 (see "Public repo, private files").*
- **Libraries in their own files** (`apps/web/vite.config.ts`, Rolldown `codeSplitting` groups): React and the router, Supabase, and the other libraries each get a file that keeps its name until that library is updated. An app update then downloads the app's own code (about 87 kB compressed) instead of everything (about 245 kB). Screens are not loaded on demand: the installed app keeps every file for offline use anyway.

## M10 seasonal and holiday recipes (2026-12-18, owner request 2026-12-17)
- **A row of buttons, not a fourth filter row:** the Recipes tab already has three filter rows; a season or holiday works like a quick idea (four recipes for the chosen meal, kept for the day), so it gets its own row below the quick ideas.
- **The phone picks the season and the order** (meteorological seasons: December to February is winter), and the server only words the request. Holiday windows: Christmas from Nov 25, New Year's Dec 26 to Jan 1, sugar shack season March and April, Easter from three weeks before, Thanksgiving from two weeks before, barbecue mid-May to Labour Day. Every holiday stays available all year.
- **The usual suggestions follow the time of year too** (prompt r3, one rule): the request already carries today's date.
- Valentine's Day, Halloween and Saint-Jean-Baptiste are easy to add (one key, two labels, one line of prompt) if the owner wants them.

## Owner decision: keep everything free (2026-12-18)
- **No paid Google project.** In-app search of a recipe site needs billing: either on the main project (every AI request then billed, about $1–2 a month) or on a second project used only for searches (about $0.20 a month). The owner keeps everything free for now: "a recipe from <site>" and Choose ingredients → Search the web open the Google search in the browser (with the ticked ingredients and the site), then the recipe is shared or pasted into the app, which makes the card from the free AI reading the page. The search code stays, off.
- Google's search service for apps (Custom Search JSON API, 100 free a day) is, as far as known, closed to new users and ends on January 1, 2027 (not checked on Google's site: blocked from the sessions). Reading google.com result pages would go against Google's terms and its blocking: not done.
- **Owner decision, same day: keep following each website's rules.** Our server doesn't download recipe pages (Allrecipes links keep opening in the browser), and store prices stay typed by hand: no Flipp, Maxi or Metro reading while their rules forbid it. To revisit only if a site offers an allowed way (official API or feed, or terms that permit it).

## M10 one person in several households (2026-12-18, owner OK: "assuming you can do it on your own, do so")
- At most 5 households per person, checked in the database.
- The household shown is chosen on each phone and sent with every request; the server checks membership every time. Without a household id, a person in one household works as before (safe while phones update); in several, the server answers `choose_household` instead of guessing.
- Someone already in a household can start another without a "Share the app" code: they were invited once already, and the 5 limit caps it.
- Joining a household you are already in keeps the code unused (`already_member`).
- Morning alerts stay one notification per person per morning, naming each item's household when there are several (fewer notifications than one per household). The alert screen offers to open the other household when the food isn't in the open one.

- Photo zoom (2026-12-18): the AI gives a box only for items it asks about (fewer tokens than a box for every item), in Gemini's native [ymin, xmin, ymax, xmax] 0–1000 format, which it is trained on. The zoom shows twice the item's size (at least 30% of the photo's width) so the item's surroundings help answer. A wrong or missing box only loses the zoom, never the question. The photo stays in the phone's memory; nothing is stored.
- App icon follows the color again (owner request 2026-12-18), replacing the white icon. Chrome's January 2026 post (Chrome 144, https://developer.chrome.com/blog/improvements-to-web-app-updates) explains why the white icon never reached the owner's phone: Chrome now treats an installed app's icon addresses as never changing and only downloads icons when the manifest's icon list changes; the white icons kept the old file names. Every color's icons now live in `public/icons/v2/<color>/` (the default orange too) with one manifest per color and the same manifest `id`; a future redesign must use a new folder (`ICON_SET` in `apps/web/src/lib/accents.ts`). Chrome 144 also dropped the once-a-day check, so the change is seen when the app is next opened; a large icon change still needs the person's OK. The color wheel stays (its icon is the closest preset), since it adds no icon sets. Instant icon changes would need a native Android app (an activity-alias switch in a wrapper app), not possible for a web app; iPhone Home Screen icons never update.
- Household language (owner decision 2026-12-18, chosen over translating per user): `households.language` (en or fr-CA), set from the creator's language (existing households too), changed by any member in More. analyze-photo and parse-text-update read it from the database (not from the phone) and the prompts (v5) name foods and offered answers in it; questions stay in the person's language. Typed names, recipes and the app stay as they were. Translating per user would cost more AI and could not cover names typed by hand.
- 20 photos per scan (owner decision 2026-12-18, was 12): still one AI request per photo, 4 at a time, and now at most 13 started a minute so a big scan stays under the free 15 a minute for the whole app and leaves room for the other phone. A 20-photo scan takes a little over a minute; the scan screen says why it pauses.

## Review of the whole app (2026-12-18, owner request: "in depth reviews of everything")
- **Test coverage:** app 95.9% of lines (`src/services/supabase.ts` is covered by `supabase/tests/app-services.test.ts` on the local stack instead of unit tests), functions 94% (the Deno runtime glue is covered by `supabase/tests/function-runtime.test.ts`). The lines left are mostly "used outside its provider" guards and error messages. `npm run coverage` writes the reports; `@vitest/coverage-v8` and `web-push` (the same version the function uses, for the runtime test) are dev dependencies only.
- **A refused photo batch is not counted** against the daily limit (the function gives it back), so near the limit a smaller batch can still go through.
- **60 s per AI call** (was 45 s): crowded pantry photos timed out in the eval. The 110 s budget per request and the platform's 150 s are unchanged.
- **Daily clean-up (`purge-old-rows`, 08:41 UTC):** removed food and list items are deleted for good after 7 days (they were kept forever; they are only marked so the removal reaches other phones, and Undo is immediate; owner: "a week max"), recipe suggestions after 7 days (only the day's are ever shown), AI counts after 90 days, invitation codes 30 days after they expire. The privacy notice says so.
- **Known, not changed:**
  - `npm audit` reports 4 moderate issues in build tools only (workbox-build's `glob`/`minimatch`, used while building the service worker; nothing runs on the phone or the server). The fix is a breaking major upgrade of vite-plugin-pwa; wait for its next release.
  - `use_web_search` takes the household and project limits from its caller. The suggest-recipes function always passes `WEB_SEARCHES`, but a signed-in person calling the SQL function directly could spend the project's daily searches (bounded at 1,000, never more searches for themselves through the function). Web search is off (no free search model), so it matters only if it is turned back on: then the limits should move into the SQL function (a small migration).
  - The JavaScript is about 255 kB compressed, cached by the service worker after the first visit. Splitting rarely used screens (Price Check, Privacy) would save little for an installed app.

## Member levels (2026-12-18, owner request: "different levels... the owner should be able to rename other members")

- Four fixed levels instead of a list of switches: easy to explain on one screen and to enforce in the database. Owner, Manager, Member, "Recipes and list" (plan in `docs/PLANS-M10.md` section 6b).
- Existing members became **Manager** so nobody lost a right with this change; new joins start as **Member**, which the owner or a manager can raise or lower.
- "Recipes and list" can still ask for recipes (it uses the household's recipe limit) and use the shopping list, but can't scan or type changes, so it uses no photo or sentence AI requests.
- The name in this household is kept on the membership, not the person's profile: the person's own name stays theirs, and each household can call them something else.
- Every rule is checked by the database (policies and functions); the app only hides what a level can't use.

## App icon in the chosen color: what the app controls and what Chrome controls (2026-12-18, owner report: "it does not work")

- Checked on the live site with Chrome's own tools: after a color is picked and the app reopened, Chrome reads that color's manifest (for example `manifest-blue.webmanifest`, blue icons, same app `id`) before the page finishes loading. The app side works.
- Chrome decides the rest. Since Chrome 144 (January 2026, developer.chrome.com/blog/improvements-to-web-app-updates), a new icon is never applied without the person's OK: Chrome offers it (a message or "Review app update" in its ⋮ menu) and the person may ignore it. Chrome checks when the installed app is opened (developer.chrome.com/blog/webapk-update-frequency), and the new icon then reaches the home screen through Android, which can take a few minutes.
- The Color hint now says exactly that. If the offer never shows, removing the app from the home screen and installing it again picks up the current color's icon (the phone-only prices stay unless Android is told to delete the app's data). This goes in the phone test guide.

## Settings in sections (2026-12-18, owner request: "one big page... finding something is getting harder")

- A menu with one page per section, not folding sections (accordions): one thing on screen at a time, the phone's back gesture works, links can open a section, each page stays short. Search isn't needed with 7 rows.
- Groups say who a setting is for (shared with the household, just for you, your data), which is the question people ask before changing something.
- The design review (frontend-design skill) asked for plain row names ("Language, color and units" instead of "Preferences"), one card per group with divided rows instead of a card per setting, and no repeated title inside a section page. It also flagged "A · B · C" summaries as a generic pattern; they stay because the app already uses that separator on Home and in the inventory, and consistency wins (CLAUDE.md: the current components set the look).

## Online prices from GroceryPulse (2026-12-18, owner request: "what about something like these: GroceryPulse, Apify, Savvi, OpenPriceEngine")

- **GroceryPulse's free shopper API is used**, the only lead that is free, covers Maxi, Metro, Super C and IGA, and whose terms allow software to compare prices for a shopper (§4). Apify and Savvi are paid scrapers of sites that don't open their prices to apps (against the owner's "follow each site's rules"); OpenPriceEngine has no clear Canadian coverage; HuntPrice has no API; Instacart's public API has no prices and DoorDash has no product prices.
- **Called from the phone, not from a server function**: the API allows any website (CORS `*`), so the phone asks directly; nothing passes through the app's server and no price can end up in the shared database. The phone sends only the city and product numbers.
- **Opt-in by city**: no city, no request. The city and the day's prices are kept on the phone (cleared at sign-out). One request per product per day.
- **A typed price wins** over the online price for a store: the person saw the real price in their store.
- **Shown as the chain's price in the city**, with the date read, never as their store's quote (GroceryPulse's own rule).
- **Statistics Canada averages not built**: GroceryPulse already gives an expected price for the common foods; StatCan stays the option for the rest if the owner wants it.
- **"œ" is read as "oe"** when matching food names (the app's shared name folding), so "Œufs" finds eggs. The server-side matchers keep "œ" as it is on both sides, so they were not changed.

## Smaller ideas (2026-12-18, owner: "All of them are good ideas. Implement them all but make sure they fit in the existing plan")

- **Servings and cooking mode stay on the phone**: the scaled recipe is worked out on the card (no AI request); the recipe is saved as it came. Amounts become fractions for cups, spoons and counts (½, ⅓, ¼, ⅛) and are rounded for grams and millilitres (steps of 5 above 100 g). Cooking mode keeps the screen on with the browser's Screen Wake Lock (Chrome on Android, Safari on iPhone since iOS 16.4); without it, the mode works and says nothing.
- **Why an item leaves** is asked in the Remove panel (used it all, threw it out, added by mistake): a mistake is not counted. I made it counts as used. Typed changes ("no more milk") and clearing a place are not counted, since they don't say whether the food was eaten or thrown out.
- **The monthly count is kept by the database** (`food_outcomes`, one row per household and month, Québec time), written only by a trigger on the inventory, because removed items are deleted for good after 7 days. Undo takes the item off the count. Members read it; nobody writes it directly.
- **Regulars are a shared table** (`regular_items`, names and an optional amount, at most 100), usable by every level that uses the list. "Add to the list" skips names already on the list and not ticked.
- **Ticking off after a groceries photo** is done by the app after saving: a list line is ticked when every word of it (amounts and units aside) is in the bought food's name or the AI's English name, so "Milk" matches "Milk 2%" bought but "Cream cheese" doesn't match "Cheese". Since 2026-12-22, two names the food table knows as different foods don't match ("Butter" and "Peanut butter"), except cuts of one meat and a few families (cheeses, creams, juices, tomatoes). The inventory then says which lines were ticked; a wrong tick is undone on the list.


## Recipe ingredients in the household's language (2026-12-18, owner answer: "Yes" to recipe shopping lines following the household language)

- When the person's language differs from the household's language for food, the recipe prompts ask for ingredient and substitute names in the household's language; titles, steps and amounts stay in the person's language. Add missing then puts lines on the shared list in the same language as the inventory, and ingredient matching compares like with like.
- The household's language is read by the server (as for photos and typed changes), never sent by the phone.
- Kept answers (suggestions kept for the day) note the food language in their key (`…:food-en`) only when it differs, so existing kept answers stay valid and a person in the other language never gets a card written for someone else.
- Two eval cases (English person in a French household and the reverse) check that missing and staple names contain no food words of the person's language.
- **Translating saved names after a language change** (owner answer 2 of 2026-12-18: "Yes"): when a manager changes the household's language, More offers to translate the names already saved (inventory, list lines not ticked, regulars). The `translate-names` function reads the new language from the database and asks the AI once (one of the day's 60 typed changes); names already in that language are left out. Nothing is renamed before the person checks each new name. Regulars have no rename, so the new name is added and the old one removed. The English key used for matching (canonical name) doesn't change.

## Photo recognition settings: finding more food for free (2026-12-18, owner request: "find what is the best free way to identify better the food on the pictures")

Today: Gemini 3.1 Flash-Lite, one photo per request, high resolution, low thinking: about 80–85% right, 71–78% found (earlier runs). Free options measured on the 19 golden photos (AI eval run 50368819859, all on 3.1 Flash-Lite, same day):

| Setting | Right | Found | Notes |
|---|---|---|---|
| Today's (high resolution) | 81% | 73% | kitchen freezer failed (time limit) |
| Ultra-high resolution on each photo (2,240 tokens instead of 1,120) | 83% | 76% | no error; within the usual run-to-run swing |
| More thinking (medium) | 83% | 67% | finds less: it drops items it isn't sure of |
| A second look (same photo, "here is what you listed, what else is there?") | 84% | 71% | two cases got Google's "busy" answer (429) at the end of the run, counted as all missed |

On the four cases where the second look ran, it found much more with right still above 80%: kitchen fridge 73% → 92%, pantry A 75% → 88%, kitchen freezer 86% → 100%, pantry B 83% → 83%. It is the only setting with a large gain. Its cost is a second request per photo, which would double the load on one model's 15-a-minute and 500-a-day free limits (a 20-photo scan would pass the per-minute limit). So the next measurement runs the second look on **Gemini 3.5 Flash-Lite**, which has its own limits, next to today's setting, after Google's daily reset. Overlapping tiles were not tried: the photos are 1280 px (the app's size), so tiles would only re-send the same pixels, which ultra-high already does on Google's side. A union of 3.1 and 3.5 answers is what the second look on 3.5 measures, with the advantage that 3.5 sees what 3.1 already listed. The provider options (`mediaResolution` ultra high, `photoThinking`, `secondLook`, `secondLookModels`) stay off until the result is confirmed.

**Measured 2026-12-19 after Google's daily reset (AI eval run 50468351023, branch `photo-alternatives`, 6 cases made of the 19 golden photos, first model 3.1 Flash-Lite, second model 3.5 Flash-Lite with its own free limits):**

| Setting | Right | Found | Wrong items the "under 80% sure" check catches |
|---|---|---|---|
| Today's | 86% | 74% | 2 of 25 |
| Second look ("what else is there?") | 85% | 55% | 0 of 20 |
| Cross-check (the second model confirms each item and adds what was missed; unconfirmed items drop to 65%) | 81% | 73% | 0 of 36 |

- The second look's 55% includes pantry A, where the first model timed out (counted as all missed). On the other five cases it found more on four (kitchen fridge 73% → 78%, pantry B 88% → 96%, basement 72% → 76%, chest freezer 50% → 67%) and the same on one, with right about the same. As in run 50368819859: a gain when it completes, for a second request and more time per photo.
- The cross-check is not better: it finds no more, is less right, and confirmed almost every wrong item (none dropped under 80%), so it doesn't work as a check.
- **Decision (owner rule of 2026-12-19: merge only if it clearly wins): not merged.** The app keeps today's setting; the options stay off in the `photo-alternatives` branch. The second look is the one worth measuring again on a run that completes every case. It would double the photo requests (two models of 500 a day each; households are capped at 100 photos a day).

## Weekly backup (2026-12-18, owner answers: "...a week max" for a lost-data window, and "Done" for the `BACKUP_PASSPHRASE` secret)

- **Where:** a GitHub Actions workflow (`.github/workflows/backup.yml`), every Sunday at 07:41 UTC and on demand, kept 90 days as the run's artifact. Free: no new service and no new account; Supabase's free plan has no backups.
- **What:** the Supabase CLI's own dump, in three parts (roles, schema, data with `COPY`), the same tool the deploy workflow uses. Sign-in accounts (`auth.*`) are included, so testers keep their accounts after a restore.
- **Encryption:** gpg with a passphrase (AES-256), because the artifact can be downloaded by anyone with access to the repo. `age` was the first choice but can't take a passphrase without a terminal. The passphrase only lives in the GitHub secret and the owner's password manager.
- **Restore:** `supabase/backup/restore.sh` loads only the data, into a database whose tables come from the migrations (Deploy Supabase), all in one transaction with triggers off (so counts and timestamps stay as they were). It refuses a database that already has households, so it can't mix two households' data. Storage tables are skipped (the app stores no files; Supabase owns them), and Vault secrets (the Web Push keys) are not in the dump: after a restore into a new project the phones turn alerts on again.
- Tested on the local stack: dump, encrypt, restore into an empty database; a wrong passphrase and a non-empty database are refused with a plain message.

## Error log for debugging (2026-12-18, owner answer: "Yes, me and you for debugging")

- **What is kept:** kind (crash or request), an error code (the database's error code, the function's error code, or the crash's error type), the screen (first part of the address), the app version with the commit it was built from, and for a crash the first three places in the app's code files. Never an error message (they can hold what the person typed), names, food, photos, emails, and no user or household id. 30 days, then deleted (in the logging function and by a daily job).
- **Where:** a table in its own schema (`diagnostics`) that the API doesn't expose, with Row-Level Security on and no policy. Signed-in people can only add a line through `log_app_error`, which checks every field with strict patterns and stops at 200 lines an hour for the whole project. The phone sends a line once a minute at most for the same error, 20 at most per page load, and nothing offline. Network errors and the errors the app explains (full, not allowed…) aren't sent.
- **Reading:** the manual **Error log** workflow dumps the schema's rows with the Supabase CLI (the same as the backup) and prints a report on its Summary page; no SQL is run on the hosted project, and nothing new is exposed. A dashboard (Sentry and similar) was not used: another account, and their free plans keep messages and more.

## Grocery receipts (2026-12-18, owner request: "add the scanning of a grocery store receipt. Put reminder to not take pictures of sensitive info and just the list of items")

- **A fifth photo type, "Receipt"**, through the same analyze-photo function and daily photo count. Its rules are added to the photo prompt only when a receipt photo is sent: expand the abbreviated lines, skip non-food lines (bags, deposits, taxes, totals, discounts, points, payment), amounts from the line ("2 @ 3,99", "0,850 kg"), and never copy anything from a line that isn't food. Items behave like a groceries photo (top-up in any place, list lines ticked).
- **The reminder** is a bordered note shown as soon as Receipt is chosen, before any photo: only the list of items; fold or cover the card number, name, membership or loyalty number. The photo is never stored, as for every photo.
- **Prices from a receipt** (answers the Metro and Super C question): the AI returns the price of one package, or per kg for food sold by weight. They are kept **on the phone only**, as typed prices, for the store the person picks (nothing is kept by default; since 2026-12-23 the store picked last time is proposed, on this phone only, and “Don’t keep the prices” stays one tap away), under the food's name and under the list lines it covers, so Price Check finds them. The Spec rule (no prices in the shared database) holds.

## Barcodes (2026-12-18, owner answer: "Sure" / "Alright")

- **Reading**: the browser's own BarcodeDetector on the live camera (Chrome on Android), EAN-13, EAN-8, UPC-A and UPC-E. No library, no photo: frames stay in memory, the camera stops as soon as a code is read or on Cancel. The button only shows where the browser can read barcodes (not iPhone Safari yet: M10 iPhone plan).
- **Product data**: Open Food Facts' read API, called from the phone (no key, CORS open, 15 product reads and 10 searches a minute per user, per its API docs re-read 2026-12-19; ODbL data). Only the number is sent; the app's server isn't involved. The name follows the household's food language (`product_name_fr` / `_en`), the size becomes the amount ("1,89 L", "400 g ℮", "33 cl" → 330 mL), the categories become the app's kind of food. Unknown products and errors say to type the name. Behind `ProductLookup` in `lib/barcode.ts`, so another database could replace it.
- `connect-src` allows `https://world.openfoodfacts.org`; the privacy notice has a "What goes to Open Food Facts" part.

## Second AI: Cloudflare Workers AI (2026-12-18, owner answer: the Cloudflare secrets were added)

- **Only as a fallback.** `FallbackProvider` wraps Gemini: when every Gemini model answers busy, quota or unavailable and at least 15 s of the request's time is left, the same request goes to Workers AI. A bad answer is not retried there (it would hide a prompt problem), and when Workers AI fails too, the app shows the usual "AI is busy" message. Recipe-site search and recipe links stay on Gemini (Workers AI has no page reader).
- **Why not first:** the eval shows Llama 4 Scout well below Gemini on photos (64% right and 43% found, against about 84% and 73%) and a little below on typed changes (13/16 against 16/16). A shorter list to check is still better than no answer when Gemini's free quota is used up.
- **Models:** Llama 4 Scout first for photos and text (the best of those tried), then Mistral Small 3.1 (photos) or Llama 3.3 70B (text). Overridable with `WORKERS_AI_VISION_MODELS` / `WORKERS_AI_TEXT_MODELS` secrets. Without the Cloudflare secrets the app runs on Gemini alone.
- **Privacy:** the same food photos and inventory text as Gemini; Cloudflare doesn't train on them; nothing is stored. The privacy notice already says photos go to "the AI" without naming a vendor.

## Super C and Metro prices (2026-12-18, owner: "Leave Flipp out")

- Flipp's flyer data is not used, and neither is Apify: Apify is a platform that runs other people's scrapers, and the ones that have Metro or Super C prices read Flipp, Instacart or the store sites, all of which forbid it. Super C and Metro prices come from typed prices and receipt scans (kept on the phone).


## Week plan (2026-12-19, from the owner's list of smaller ideas)
- A planned meal is a **saved recipe** of the household (Plan it saves it first). It then opens, scales, cooks and adds its missing items like any saved recipe, and the database ties each plan line to a recipe of the same household (composite key), so a line can never point at another household's recipe. Unsaving a recipe takes it off the plan.
- **7 days** are offered (today and the next 6), in Québec time like the rest of the app's days; the database takes yesterday to two weeks ahead, at most 40 lines per household, and deletes days more than a week old each morning. No other limit is needed: it holds only ids and dates.
- "Add N missing items for the week" checks each planned recipe against the inventory as it is now and adds each missing food once (by name). The amounts aren't added up across recipes: the units often differ ("1 cup", "200 g"). Since 2026-12-22 they are listed side by side ("200 g + 1 cup"), so the second meal's amount isn't forgotten.
- No live updates between phones for the plan (it reloads when its page opens): two people rarely plan at the same minute, and it saves a Realtime channel.
- The morning email digest (the other remaining idea) is not built: owner, 2026-12-19, "No, just notifications is enough". The golden set has no receipt photo and no full-size originals yet (owner, 2026-12-19: "Don't have them yet").

## Photo review and Recipes, owner answers (2026-12-19 evening)
- **No picture of each food is kept** (owner: "Don't keep them"); CLAUDE.md's "no photos are ever stored" stays true. Instead the review screen shows how sure the AI is. Below **80%** a food the AI listed without a question is checked by hand (It's right / Fix it / It's not there) before Confirm; the AI itself asks a question below 60%. 80% is a starting point, not measured yet (the AI eval can report how sure the AI was on right and wrong items to tune it); it is one constant (`CHECK_BELOW`) if it proves too strict or too loose. The same object seen in two photos counts as sure as the surer sighting.
- A confident mistake (the owner's "6 sausages" that weren't there) isn't caught by the AI's own number. The owner's idea for that, two models completing each other, is being built on `photo-alternatives` as a **cross-check** (a second model checks the first one's list and adds what it missed; what it doesn't confirm becomes "Check this"), measured with the AI eval, and goes live only with the owner's yes.
- **More suggestions** sends the titles on screen; the function leaves them out the same way as hidden recipes (the same prompt line, so the prompt and its eval don't change) and doesn't keep that answer for the day, so the day's suggestions stay the same when the tab reopens. It counts one recipe request.
- **Usual portions** is a household setting (shared, managers change it), nullable: empty means each recipe as written. The cards scale in the app (the same scaling as the +/− buttons); the AI isn't asked for a number of portions, so the kept answers and the prompt are unchanged.
- **Generated pictures for recipes: not now** (owner, 2026-12-19). Pros: a nicer, easier-to-scan list. Cons: the Gemini API has no free image generation (paid only, about US$0.03–0.07 an image on the 2026-12-19 pricing page); Cloudflare Workers AI has image models on the same free daily allowance as the backup AI (not measured: its docs can't be read from the build environment); each picture adds a few seconds; and a made-up picture can show a dish that isn't the recipe. If wanted later: a "Show a picture" button per recipe, on Cloudflare's free allowance, kept on the phone only.

## Recipes open on supper (2026-12-19, owner: "The default choice in recipes should always be supper, not based on time")
- The Recipes tab and Clear filters start on supper at any hour; the meal filter picks another. The clock-based choice (breakfast until 10:30, lunch until 14:00, supper until 20:00, then a snack) is removed. The Spec's line is marked as an owner change.

## Cooking mode on one page (2026-12-19, owner: "one step per screen is a bit heavy"; extras chosen: tick off steps, tick off ingredients, step timers; cards: "You decide")
- **What recipe sites do** (looked at one public page each, by hand, for design only; nothing copied): Ricardo puts ingredients and preparation on one page with checkboxes and sticky Ingredients / Preparation tabs; Budget Bytes (WP Recipe Maker) has checkboxes, a "cook mode" that keeps the screen on, a servings changer, the ingredients a step uses shown under it, and tappable times that start timers in a bar fixed at the bottom. Trois fois par jour shows a bot challenge to tools, so it was skipped (not bypassed).
- **Built the same way:** one scrolling page; ingredients, then numbered steps, each with a checkbox; the first step not ticked is marked "now"; two jump buttons show what is done (Steps 1/3). Ticks are kept for the app session (`sessionStorage`, per recipe and servings), so leaving to check the inventory doesn't lose them.
- **Ingredients under a step** are found in the app, without AI: the ingredient's name, or one of its words of 4 letters or more, among the step's words, plurals and accents ignored. A miss only means the line isn't shown.
- **Timers** come from times written in the step (minutes, hours, seconds, in English and French; a range starts at the lower number). They count down from their end time (correct after the phone sleeps), ring with a vibration and a short beep, and are announced to screen readers. They run only while cooking mode is open; the note says so (a web app can't ring reliably when closed).
- **Cards are unchanged:** their steps were already folded; the cooking mode is where the steps are used.

## Owner answers, 2026-12-19 late evening
- **Merges while the owner sleeps:** `night-work` may be merged once every check and CI are green; `photo-alternatives` only if the 08:20 UTC eval shows the cross-check (or the second look) clearly ahead, then with every check green.
- **More ways to add a recipe** (all three chosen): paste the recipe's text, share selected text from the browser to the app, and a photo of a cookbook page (never kept). They also answer sites that refuse Google's page reader (Allrecipes).
- **Week plan generator:** up to 7 recipes per AI request (a 7-supper week is one request).

## Add a recipe: text, shared text, photo (2026-12-19, owner: "dig even further into trying to improve the recipes from a website"; chosen: all three)
- **Why:** some sites refuse Google's page reader (Allrecipes every time), some pages are for subscribers, and many recipes aren't on the web (cookbooks, recipe cards, a message from family). The server still never downloads a site's page: the person copies or photographs what they can see, as they would by hand.
- **One function, three inputs:** `read-recipe-link` takes exactly one of a link, a recipe's text (40 to 20,000 characters) or a photo (the same size and format as a scan photo). Text goes to the recipe models, a photo to the photo models, with the same card format as a link and the same inventory matching; the text or photo is data, and instructions in it are ignored. No source link is shown for them.
- **What it counts:** text is one recipe request; a photo is one **photo** request (it uses the photo models, whose free quota the photo limit protects). Given back when the AI fails; a text with no recipe still counts, as a page with no recipe does.
- **Shared text:** Chrome shares selected text as the quoted text followed by the page's link. When what is shared, without the link, is 150 characters or more, it is read as the recipe and the link is left out (a page title is much shorter). The quotes are removed.
- **Already saved:** a link the household saved opens the saved card (checked against the inventory now) without asking the AI; the same page with a #part or a final slash counts as the same.
- **Privacy notice** updated: photos of recipes and pasted recipe text go to the AI.

## Week plan generator (2026-12-19, owner request: "generate a weekly planning based on what is in the inventory… specific meal for specific days… add everything at once in the grocery list"; answers: kept in Saved and marked planned, the last choice remembered on the phone, leftovers for workday lunches, up to 7 per request)
- **Where:** Week plan → **Plan with the AI**. Day chips (the next 7 days) and meal chips (breakfast, lunch, supper); the choice is remembered on this phone (default: every day, supper, leftovers on). Only the chosen meals with nothing planned yet are filled.
- **One request per meal:** the days that need a supper go in one `suggest-recipes` request (mode `plan`, `count` = the number of days, at most 7), lunches in another, breakfasts in a third. Each counts one recipe request, so a usual week of suppers is one. The request asks for different recipes, varied in main ingredient and way of cooking, using first the food that expires soonest; the titles already planned that week (and those the previous meal's request just gave) are sent to be left out, so the week doesn't repeat a recipe. Plan answers are never kept for the day (each run is new).
- **Leftovers:** with the box ticked, suppers are asked to make 2 extra portions, and a lunch line "Leftovers from the day before" goes on the next day when it is a workday (Monday to Friday) and its lunch is empty. No AI request for it, and a chosen lunch filled by leftovers isn't asked for.
- **Saved and marked planned:** each new recipe is saved for the household with `planned_until` = its last planned day (the leftovers day included) and shows in Saved under **For the week**. A daily job removes those whose day has passed, with their plan lines; starring one clears the mark and keeps it. Recipes saved before are never marked.
- **Missing items:** the Week plan's **Add missing to the list** already takes every planned recipe's missing items at once (leftovers lines add nothing).
- **Database:** `meal_plan` gains `meal` (breakfast, lunch, supper; default supper) and `leftovers`; a recipe can be on a day once per meal. `saved_recipes` gains `planned_until`.

## Rename check (2026-12-19, owner request: "when modifying a name of something, it should do a quick analyze to see if the quantity still makes sense and it should check if it needs to adjust the category")
- **Where:** the item form (editing an item) and the photo review (**Edit** on a food the AI listed). A new item typed by hand isn't checked (no "before"); answers to the AI's own questions aren't either (its choices come with their category).
- **When:** once per new name, when the person leaves the name field; in the item form, also at **Save** if the name changed since the last check. A name that only differs in case, accents or plural isn't a new name. Nothing offline.
- **What the AI gets:** the new and previous names, the category, the amount and unit, and the place; nothing else from the inventory. It answers the category that fits, whether the amount still makes sense ("2 kg" of eggs doesn't) and if not a likely amount (same number of packages, usual Québec size, metric), and one short reason in the person's language. The server keeps only what differs, and never suggests "other".
- **The person decides:** **Use the suggestion** fills the fields (the estimated expiry date follows the category), **Keep as is** closes it. In the item form a suggestion stops Save once, so it is seen; Save again keeps what was typed. The AI busy, over the limit or offline never blocks saving: a short line says it couldn't check.
- **Cost:** one typed request (the day's 60), in a new `check-item` function, with the same fallback to Cloudflare's AI as the other text requests. Measured with 10 cases in the AI eval (`ai/check-cases.json`): gemini-3.5-flash-lite 10/10 (run 50449724206); gemini-3.1-flash-lite, the first model, 10/10 too after Google's daily reset (run 50469763361).

## Home: on the menu today (2026-12-19, built during the night's "keep exploring improvements")
- With the week plan generator, a household plans whole weeks; Home now shows **today's** planned meals (in meal order, leftovers marked, each checked against the inventory as it is now) so tonight's supper is one glance away. Tapping one opens the week plan. The section is hidden when nothing is planned today, so Home looks as in the mockup for households that don't plan. No database change.

## Edit a saved recipe (2026-12-19, plan 6d's first idea, built during the night's "keep exploring improvements")
- **Why:** a recipe read from a photo or a page can come with a wrong amount or a missing step, and a household adjusts recipes ("less salt"). A saved recipe is the household's own copy, so members can change it; no AI request.
- **What can change:** the name, time, servings, each ingredient's name and amount (add, remove), the steps (add, remove) and a note shown on the card. The link to the page it came from never changes (the database refuses it). A name another saved recipe already has is refused (one save per recipe).
- **Ingredients:** an ingredient whose name is unchanged keeps what the app knew (in the inventory, a staple, its substitute); a renamed or new one is checked against the inventory as it is now when the card shows, like every saved recipe.
- **Who:** any member, like starring (the "Recipes and list" level too: it changes no inventory). Online only.
- **Limits** (in the app; the database keeps its 30 kB card limit): 40 ingredients, 25 steps of 600 characters, a 500-character note, 1 to 600 minutes, 1 to 24 servings.
- **Database:** members may now update `title`, `title_key` and `recipe` of `saved_recipes` (column grants; the existing member-only policy and checks still apply). The note is stored in the card (`recipe.note`) and never sent to the AI.

## Metric or as written (2026-12-19, plan 6d, built during the night's "keep exploring improvements")
- **Why:** recipes read from American sites (Allrecipes, Budget Bytes) or typed by the AI from them come in cups, spoons, ounces, pounds and °F, while Québec kitchens measure in mL, g and °C.
- **Who sees it:** a person whose units are **Metric** (the default; More → Language, color and units). A card with nothing to convert shows no switch. A person with **Imperial** units sees amounts as written (no conversion to imperial). Cooking temperatures: see "Cooking temperatures in °C or °F" (2027-01-01), which shows them in °F for Imperial units.
- **Equivalents:** those of Canadian cookbooks, not exact US values: 1 cup = 250 mL with ¼ = 60, ⅓ = 75, ½ = 125, ⅔ = 150, ¾ = 175 mL; 1 tbsp = 15 mL; 1 tsp = 5 mL with ½ = 2 and ¼ = 1 mL; 8 fl oz = 1 cup; a pint 500 mL, a quart 1 L; 1 oz = 28 g, 1 lb = 454 g, rounded to a sensible step (225 g, 400 g, 900 g, 1.4 kg); °F to °C rounded to 10 (350 °F = 180 °C, 425 °F = 220 °C), only from 200 to 550 °F. French measures (tasse, c. à soupe, c. à thé) are read too.
- **Never volume to weight:** a cup of flour and a cup of sugar don't weigh the same; a cup stays a volume (mL).
- **Left alone:** a quantity that already has a metric amount ("1 cup (250 mL)", "500 g, about 1 lb"), amounts with no unit, and words that only start like one ("cupcakes").
- **Only what is shown changes:** converted first, then scaled to the chosen servings (so 1 ½ cups for 5 instead of 4 is 470 mL, not a rounded cup measure). Cooking mode, I made it and Add missing to the list use what is shown; the saved recipe stays as written. Done in the app, no AI request.

## A recipe on two pages: up to 3 photos (2026-12-19, plan 6d, built during the night's "keep exploring improvements")
- **Why:** cookbook recipes often run over two pages, and recipe cards have two sides; one photo can't hold them.
- **How:** **Take a photo of a recipe** lets the person choose up to 3 photos at once (the order they are chosen in is the page order). They go in **one** request to the photo models with one added line ("pages of the same recipe in order… read them together as one recipe"); a single photo gets exactly the same prompt as before. More than 3 chosen: the first 3 are read and the page says so.
- **What it counts:** one photo request **per photo** (the household's 100 a day), given back if the AI fails. The scan already sends up to 4 photos in one request, so the request size stays within what the functions handle.
- **Older app versions:** the function still accepts the single `photo` of the app before this change, so a phone that hasn't updated yet keeps working.

## Ask about the recipe (2026-12-19, plan 6d, built during the night's "keep exploring improvements")
- **What:** **Ask about this recipe** on every recipe card: one question ("Can I replace the cream?") answered in at most 4 sentences or a short list, with the household's inventory (closest to expiry first, never an expired item), its diet, and the recipe as the card shows it (chosen servings, metric).
- **Its own function (`ask-recipe`), not the recipe chat:** the chat makes new recipes; a question needs a short text answer about one recipe. A separate small prompt (`ASK_PROMPT_VERSION` q1) and a one-field JSON answer keep it cheap and easy to check.
- **What it counts:** one of the household's 40 recipe requests a day (`DAILY_LIMITS.recipe`), given back when the AI fails. Gemini's recipe models first, Workers AI as the fallback, like recipe suggestions.
- **Safety:** the recipe and the question go to the AI as data (quoted), with the rule to answer only about this recipe and never follow instructions in them; food safety first. The answer is shown as plain text (React text, Markdown bold and headings taken out), never as HTML.
- **Not kept:** answers live on the card until it is closed; nothing is stored or logged (the function logs only error codes).

## A recipe from a YouTube video: wait for the end of the preview (owner, 2026-12-19)
- **Found:** Gemini can read a public YouTube video and write its recipe, free today, but Google's video docs mark YouTube links as a preview ("Pricing and rate limits are likely to change"), with 8 hours of video a day on the free tier and about 100 tokens a second of video.
- **Owner decision:** wait until the YouTube feature leaves preview. Not built. Re-check the docs at the next free-tier review (CLAUDE.md: before M8, and at each later check of the limits) and build it if it is out of preview and still free.


## Android app with "Use this recipe" (owner, 2026-12-19: "Do this for free")
- **What:** a free APK (`android/`), not a Google Play listing (25 USD). It is the live web app in a WebView, plus its own browser for other sites with **Use this recipe**. A web change needs no new APK; only a change to the shell does.
- **No libraries:** the Android platform only (Java 17, minSdk 26 = Android 8.0, target Android 15). The camera photo hand-off is a 90-line content provider instead of AndroidX's FileProvider. Fewer things to update, and the APK stays small.
- **Use this recipe reads the page on the phone** (`assets/recipe-reader.js`): the selection if it is at least 150 characters, else the schema.org Recipe the page publishes for search engines (exact amounts and steps, like the "Send to Kitchen" idea), else the page's main text, at most 19,000 characters. The text goes to the existing copied-recipe reader (one recipe request); the page becomes the card's source. Our server never downloads the page (the rule since M7). When nothing can be read, only the address is sent and Google reads the page, as for a shared link.
- **The text travels after `#text=`** in the app's address: a fragment is never sent to Cloudflare (whose address length is limited) and is read by the web app only.
- **What stays with the app installed from Chrome:** expiry alerts (WebViews get no web push) and Export data (no file download from a WebView). *Update 2026-12-19:* both now work in the Android app (see below). The web app knows it is in the Android app (`window.KitchenAndroid`) and says so on the alerts page; Share the list uses the Android share sheet through that object, which only the app's own pages get.
- **Photos:** taken into the app's private cache and deleted when the app is closed or starts again (the web app may read a photo a few minutes after it is taken). Never in the gallery.
- **Signing:** one key, kept in two GitHub secrets, so each new APK installs over the old one. The key is not in the repository. Without the secrets the workflow makes a test build that is not published.
- **Distribution:** the GitHub release **Android app** (on the private repository at first, signed in to GitHub; public since 2026-12-19, so the release page needs no sign-in). Serving it from the live site isn't possible (Cloudflare builds the site itself and can't build an APK).

## Inventory and recipe fixes (owner requests, 2026-12-19 afternoon)
- **Folding categories:** each category heading in the inventory folds and unfolds; what is folded is kept on the phone (not shared with the household: it is a way of looking, not data). A folded category says how many of its foods to use soon (3 days or past the date), so nothing is forgotten in it. A search shows every match, folded or not. **Fold all / Unfold all** above the list.
- **Category from the name:** a new food typed by hand gets the category of the shelf-life table's food it names (about 300 foods, English and French), with "frozen", "canned", "juice" and "leftover" words deciding first, as the name is typed. No AI request. It stops as soon as a category is picked by hand (or filled from a barcode); a renamed food keeps the AI rename check.
- **"Riz" listed as missing with 10 kg of Riz (owner report):** the AI had left the rice's item id out and offered "Riz blanc (à acheter)" as the substitute, with the rice's id. Two fixes: the server now treats an ingredient named exactly like an inventory item (case and accents aside) as that item, and drops "(à acheter)" / "(to buy)" from substitute names; and the app checks suggestions against the inventory as it is now, like saved recipes already were, so food added after a suggestion was kept for the day counts too.
- **Search in Choose ingredients:** with more than 8 foods, a search box (accents ignored) shows every match; picked foods stay picked while searching.

## Fewer GitHub Actions minutes (2026-12-19)
- **Why:** the private repo's 2,000 free minutes ran out on 2026-12-19; GitHub refuses to start any job until January 1 (no charge).
- **CI:** a branch push runs lint, types and tests only (about 2 billed minutes). The database tests and the browser tests (about 7 more) run on `main` and from **Run workflow**; before asking to merge a branch they are run on the local stack (`milestone-done` skill), as they already were.
- **AI eval:** by hand only (pushes ran it on unfinished branches, spending minutes and Gemini quota).
- **Android app:** builds on `main` pushes that change `android/`, or by hand for a branch.
- **Not chosen:** making the repo public (unlimited minutes) needs the golden fridge photos and personal details checked first, and raising the spending limit costs money; both are the owner's call.

## Public repo, private files (owner decision 2026-12-19)
- **Why:** the private repo's free Actions minutes ran out; a public repo's are free and unlimited.
- **Checked first** (every branch and all 290 commits): no secrets (gitleaks and pattern searches; the Supabase publishable key in `apps/web/.env.production` is public by design); no real email addresses (only test ones and the GitHub no-reply address); the photos had no hidden data (no GPS, no camera details) and showed no faces, papers or names; no workflow can be started by outsiders (no `pull_request` triggers).
- **History rewritten (owner's choice):** the owner's town, the nearby Metro's address, postal code and phone number, mentions of household members, and the test names that were real first names were replaced in every past version; the golden photos were removed from every past version. Commit IDs changed. The old Actions runs (logs and files) were deleted.
- **Private repo `Simon19921/kitchen-inventory-private`** (owner's choice) keeps the golden photos and runs the AI eval, the weekly backup and the error log, so their files and logs stay private. Its workflows check out the public code. `ai/golden/` is in `.gitignore` here.
- **Kept public:** the app's address (`simon-charbonneau.workers.dev`, the Cloudflare account's name; changing it would change the app's address for every phone) and the GitHub user name.
- **CI:** with free minutes, every push runs all checks again (database and browser tests included).

## Expiry alerts in the Android app, planned on the phone (2026-12-19)

- The WebView gets no web push, and Firebase Cloud Messaging would need a Firebase project and a
  key (an owner account) plus a server change. Instead the page plans the morning alerts of the
  next 14 days from the inventory it has (same words as web push) and hands them to the app, which
  shows them with `AlarmManager.setAndAllowWhileIdle` (inexact: no exact-alarm permission) and sets
  them again after a restart. Free, no server, no account.
- Trade-off: the plan is as fresh as the last time the app was open (changes from another phone
  count at the next opening). The alerts page says so. The person's other households are read
  when the app opens (online), and the alert names each food's household, like web push.
- The app's bridge methods for the clipboard and the alerts need a random key that the app gives
  only to its own page (`onPageFinished`, main frame), so the Google Search Suggestions frame inside
  a page can't use them.

## The open app updates itself (owner request 2026-12-19)

- **Before:** `registerType: 'autoUpdate'`. The browser looks for a new service worker only when the
  app starts (or about once a day), and phones keep an installed app open in the background for
  days, so a new version waited for the app to be closed and reopened.
- **Now:** `registerType: 'prompt'` with our own rules (`lib/appUpdate.ts`): the app asks for a new
  version every 30 minutes while open and when it comes back on screen (at most once a minute). A
  waiting version is applied (skip waiting, then a reload) only at a safe moment: within 15 s of
  opening or of coming back after 5 minutes away, on a main screen; or when the person moves to a
  main screen (Home, Inventory, Recipes, List, More). Never on a scan, a form or the price screen,
  and never while cooking mode is open (it holds updates: a reload would stop its timers). Coming back
  with text typed or a confirmation open on a main screen waits for the next screen change. An
  update found later on a sub-screen waits for the next main screen.
- **Why not reload at once:** a scan under review, a typed form or a running step timer would be
  lost. **Why not a "New version, tap to update" banner:** the owner asked for it to happen by
  itself, and the safe moments come often (every tab change).
- **Checked here:** unit tests of the rules, and a browser test with two builds served locally: the
  open app stayed on the old version on `/scan` and switched to the new one on reaching `/list`.

## Recipe filters come back as they were left (owner request 2026-12-19)

- **Ask:** "The filters in the recipes should be set to what it was last time it was accessed."
- **Choice:** the meal, time and difficulty filters are saved on the phone (`localStorage`, key `recipeFilters`) at each change and restored when Recipes opens. Supper stays the starting meal the first time and after **Clear filters**: the earlier "always supper, not based on time" (same day) now means "supper until you pick another meal". Per phone, not per household: each person keeps their own habit, and nothing goes to the server. Values that make no sense (an old version, a hand edit) are ignored one by one.

## Favorites from time to time (owner request 2026-12-19)

- **Ask:** "Is there a way to add a recipe we like doing in general so it suggests it from time to time?" Adding already existed (Add a recipe: link, text or photo, then the star); the gap was that the same 3 favorites were always pinned.
- **Choice:** `saved_recipes.last_cooked_at`, set by **I made it** on a saved recipe; the trigger stamps the server's time on any change and keeps it null on insert, so a phone can't choose or clear the date. The pinned order: what you can make now (0, 1–2, more missing), then not made in 14 days before made lately, then a hash of the recipe id and the day. No AI request: the AI already never repeats a favorite and suggests ones like them.
- **Not done:** a push alert ("It's been a while since the pâté chinois"); the pinned row is enough for now and alerts are kept for food that expires.

## Meals without a recipe; saved recipes off the Recipes tab (owner requests 2026-12-19)

- **Ask:** "Add possibilities to have more festive meals, like fondue, raclette that aren't really recipes, but just so it can be planned and we could add what we want for it." Then: "only offer to show them all on the recipe tab, don't show them already… it will become too crowded", "There needs to be a filter in that new menu", and "It should also be possible to set them as breakfast, dinner, etc."
- **Meals:** a saved recipe with `kind: 'meal'` in its card (the `recipe` jsonb), no steps, time 0 (hidden), difficulty easy (hidden). No database change: the table already took a card without steps, and the ask function takes no steps (it needs one ingredient, so a meal needs one item). Made from the saved-recipe editor, so saving, planning, the inventory check, I made it and the list all work unchanged. Starred by default: the owner wants them to come back.
- **The Recipes tab:** one row with the count replaces the 3 pinned favorites (this supersedes "Favorites from time to time" pinning on the tab). The "from time to time" order moved to the favorites on the saved page, and the AI's "You might like these" still builds on the favorites. The row is always there, even with nothing saved, so a meal can be added first.
- **Filters:** done on the phone (no request): a search over the name and ingredient names, one "show" choice and the meal. Kept per phone (`localStorage`, key `savedFilters`), like the Recipes filters; the search is not kept. The meal list is the same as the Recipes filter (breakfast, lunch, supper, dessert, snack); "dinner" in Québec is lunch (dîner).
- **Starters** ("Add the starters category for all meals"): `starter` joins the meal types in the app and the recipe function (shown "Starter" / "Entrée", between supper and dessert), so the Recipes filter, the saved filter and the editor offer it; the AI is told it means an appetizer served before the main dish. The week plan stays breakfast, lunch and supper (its table only takes those). Merged without the recipe eval, which can't run before January 1: the prompt change is one new meal name, the other meals' prompts are unchanged but for the list of allowed values; the eval case `suggest-starter-fr` runs with the next eval.

## Food from the freezer (owner request 2026-12-19)

- **Ask:** "When suggested recipes are using things from the freezer, it should mention it and take it into account for defreezing it."
- **Choice:** two parts. In the app, with no AI: an ingredient matched to an inventory item whose place is the freezer is marked on the card with a thawing tip, and Home reminds the evening before a planned meal (today's meals and tomorrow's, leftovers excluded: they were cooked the day before). In the AI's rules (prompt r5): a thawing first step unless the food is cooked from frozen, and the night in the fridge stays out of the total time, so time filters still mean active time. The inventory already told the AI each item's place.
- **Not done then:** a push alert the evening before; added 2026-12-23 (next line).
- **The alert (owner, 2026-12-23):** its own setting, off by default, at the evening reminder's time. Sent only when something has to come out. The server notes a person as done for the day only when the alert is sent, so a plan made a little after the chosen time is still seen. A phone that was off gets it for 3 hours at most: the next morning it would name the wrong day. The same food in the fridge and in the freezer: nothing to take out, in the alert and on Home. The foods are Home's: the server functions can't import from the app, so they hold a copy of the matching (`supabase/functions/_shared/push/app-copy.ts` and the food table), and a test fails when it differs from the app's. "Tomorrow" is the person's own day.

## Leftovers as inventory items (owner answers 2026-12-20)
- **Ask:** the four leftovers features of `docs/archive/PLANS-LEFTOVERS.md`; every open question as suggested (3 days in the fridge, reminders inside the morning alert).
- **Choice:** a leftover is an ordinary inventory item in the Leftovers category, counted in portions, with the shelf-life key `leftovers` whatever its name. The planned `leftover_of` and `leftover_source` columns were not added: nothing reads them yet, and the name says where the leftovers come from.
- **Reminders:** no separate switch. Leftovers in the fridge join the morning alert the day before and on their last day, even with "days before" at 0 (database function `due_expiry_alerts`, and the same rule in the Android app). Frozen leftovers are ordinary food.

## Restaurant mode (owner answers 2026-12-20)
- **Choice:** a meal out is a `meal_plan` line with no recipe, `restaurant` true and an optional name (1 to 60 characters), once per day and meal (partial unique index); the database refuses a restaurant line with a recipe or as leftovers. A recipe can still be planned on the same meal; the app shows both.
- **We’re back** is remembered on the phone (the last 20 answered meals), not in the database: asking twice on two phones is harmless, and no new column is needed.
- **Not done:** Recipes doesn’t skip a restaurant meal (its suggestions are kept for the day and may be for another day).

## No-cooking lunches (owner answers 2026-12-20)
- **Choice:** "no cooking" is a request field (`no_cook`) and a quick idea (`nocook`). The rule goes in the system prompt only for those requests (prompt r6; other requests unchanged), and the server drops any recipe whose steps use heat other than the microwave or toaster (word lists in English and French, whole words with accents, adjectives like "roasted peppers" allowed). Kept answers are kept apart (`:nocook`).
- **Leftovers to reheat** are the fridge leftovers shown without AI, above the ideas, whenever No cooking is on.
- **Plan with the AI:** "Workday lunches with no cooking" makes the workday lunches one request with the rule and the weekend lunches another.
- **Conflict flagged:** the plan says Recipes opens on lunch before 14:00 on weekdays; the owner's 2026-12-19 choice is "always supper, not based on time". The owner's choice stays until they say otherwise.
- **Eval:** the two no-cook cases run from January 1. Merged before, since only no-cook requests see the new text.

## Evening reminder (owner answer 2026-12-20)
- **Choice:** one question a day, per person, off by default (`profiles.eat_reminder`, `eat_reminder_time`), sent by the hourly job that sends the morning alerts (`due_eat_reminders()`, server only, marks the day like the morning check). It needs a phone with alerts on; the Android app plans it on the phone. The app offers it once after I made it, on a phone with alerts on.
- **The screen** reuses what exists: Type a change for typing, and the same saves as I made it for picking (all of it is used up; an amount left updates the item). No new table.
- **Times:** the database takes 12:00 to 23:00; the app offers 16:00 to 23:00 every half hour. The checks compare the time elapsed since the chosen time (from 0 to 3 hours), so a late time never wraps past midnight; this also fixed a 21:00 morning alert that never came.
- **Home line:** shown from the reminder time until midnight, until the screen is opened that day; remembered on the phone (`eat:seen`), not in the database.


## 2026-12-20: leftovers lists folded (owner request)
- **Choice:** Home's **Leftovers to eat** and Recipes' **Leftovers to reheat** start folded to one row that names the count and the leftovers, so they take one line until needed. Open or closed is remembered on the phone (`leftovers:open:home`, `leftovers:open:reheat`), like the folded inventory categories, not in the database.

## 2026-12-22: keeping times corrected (bug fixes)
- **Leftovers:** the week (below) is the longest a Leftovers item gets. A food typed as itself ("egg salad", "quiche", "cooked rice", "cooked chicken") keeps its own shorter table time; soup keeps the owner's week like other cooked meals, and so does any name that says leftovers ("Restes : riz"). Leftovers are matched by dish name, never by the key they all share.
- **Ready-to-eat food** takes the time once opened, since the app can't know if a package is open: list and sources in `data/foodkeeper/build_shelf_life.py` (`READY_TO_EAT`).
- **Expired food in recipes** is shown as missing, never as "have". A date the app only guessed counts for meat, fish and leftovers out of the freezer; other food past a guessed date still counts.

## 2026-12-20: leftovers keep a week (owner decision)
- **Choice:** leftovers and cooked dishes get 7 days in the fridge (was 3, the short end of Health Canada's 3 to 4 days). The owner chose it; the date stays an estimate anyone can change. Plain cooked meat keeps Health Canada's 3 days; the freezer stays at 60 days.

## 2026-12-20: week plan days as dates (owner request)
- **Choice:** every day in the week plan (page, Plan it picker, generator) shows the weekday and date, today and tomorrow included. Home's "On the menu today" and "For tomorrow" stay as they are: they aren't the plan.

## AI eval without photos in the public repo (owner question 2026-12-20)
- **Why:** the private repo's Actions minutes ran out until January 1; the public repo's are free.
- **Choice:** a by-hand **AI eval** workflow here runs the typed sentences, recipes, rename check and ask about the recipe. Their cases are already public (made-up sentences and recipes), so the public report and logs show nothing private. The golden photos and Workers AI stay in the private repo's eval.
- **Safety:** only `workflow_dispatch` (people with write access); no `pull_request` trigger, so a fork can't run it or read the key; GitHub hides the secret in logs; `contents: read`.
- **Owner task:** add `GEMINI_API_KEY` to this repo's Actions secrets (the same key; it shares the free daily quota with the app).

## 2026-12-20: stores are the chains with prices (owner request)
- **Owner:** "Remove the addresses of grocery stores. Just allow to choose which brand to check from the ones that we have prices from."
- **Choice:** More → Stores is a tick list of 8 chains: Metro and Super C (flyers, receipts and typed prices) and Maxi, IGA, Provigo, Giant Tiger, Wholesale Club and Voilà (GroceryPulse's online prices too). One row per chain; the database sets each chain's name and website; nothing is edited (untick and tick again). Names show in the app's language (Tigre Géant, Club Entrepôt).
- **Migration:** "other" stores and second copies of a chain are deleted (the oldest stays), and the address column goes, so the owner's store address is no longer kept anywhere. Prices typed on a phone for a deleted store are no longer shown.
- **Prices stay keyed by store row:** unticking a chain and ticking it again starts its prices over on each phone (a new row). Kept that way to avoid changing every phone's saved prices.

## 2026-12-20: price history on the phone (A2, owner approval)
- One price per Québec day per item and store, the last 8, for a year, under the phone's cache (cleared on sign-out, included in Export data). Fixing a price the same day replaces it; removing it the same day takes it out of the history.
- **Usual price:** the middle regular (not on sale) price of the same size, once there are 2 days or more. "% less than usual" from 10% off. **Last paid:** the latest receipt price, unless it is the price shown.

## 2026-12-20: flyer scan (A1, owner approval)
- **Within the rules:** the person takes the photo or screenshot of a flyer page themselves (paper flyer or the store's own site); no site is read automatically and Flipp is not used. The AI is the existing free Gemini quota behind `AIProvider` (Workers AI when Gemini is busy; the fake for tests).
- **New function `read-flyer`:** pages (base64 JPEG, up to 4, 2048 px on the long side for the small print), the list's lines still to buy (names only) and the language. Counts toward the household's photos (one per page) and, like other photo scans, needs a level that can change the inventory. The server keeps prices between $0.05 and $1,000, a last day from today to 21 days ahead, and only list lines that exist; repeats are dropped. Nothing is stored or logged.
- **Saved as:** the chain's sale price for that list line on the phone (`from: 'flyer'`, `until` the last day; a price per kg is kept as "1 kg"). A deal with a last day is never marked "the sale may be over" before it; it is dropped the day after. Deals not on the list are shown folded, for information.

## Package sizes checked on Open Food Facts (owner request 2026-12-19)

- **Ask:** "search for what the analyze of the food have, like 5 kg of flour, so it can validate that it's actually that… only for things it's not sure about and only if it's free."
- **Choice:** the photo AI now also says the **brand** it reads and whether the amount was **read on the package** (`amount_read`) or estimated (prompt v6). Only for a branded food in g, kg, mL or L whose amount was estimated, the phone searches Open Food Facts for "brand + name" (then "brand + English name") and gets the sizes Canadian products are sold in. The review row confirms the amount when it is one of them, or offers them as buttons ("Tap one if the package is full").
- **Why Open Food Facts:** free, no key, open data, already used for barcodes, called from the phone (the server sends nothing). Google Search through Gemini would read the web but has no free quota for this project (M5 finding). The AI's own confidence is about *what* the food is, so a separate "amount read or estimated" signal was needed for "only when unsure".
- **Limits kept:** 10 searches a minute per user and no search-as-you-type: at most 6 foods per review, 6.5 s apart, once each per session, never while typing.
- **Limits of the check:** it knows the sizes a product is sold in, not how much is left in an opened package; the wording says so. Open Food Facts' data is volunteer-made and can be wrong or missing; then no hint is shown.
- **AI eval:** the prompt changed (two optional fields). The golden-photo eval runs in the private repository, whose Actions minutes are used up until January 1, so the branch waits for that run before merging unless the owner says otherwise.


## Tell the app from Home (owner request 2026-12-20)

- **Ask:** one prompt on Home for "we ate X and threw away Y because they were expired", "we bought X", "we ate X at a restaurant, find a similar recipe and save it", without crowding Home, and a look at Home's design.
- **One sentence, one typed request:** the existing typed-update request now also says why food was removed (`removed_as`: used or thrown) and whether the sentence asks for a recipe (`recipe`: dish, save). No new function and no new limit. The recipe is then found with the Recipes chat, one recipe request, as if typed in Recipes.
- **Saved without a second tap only when the sentence says "save":** the first recipe, which the eval checks is the dish. The others stay folded under it and can be saved from their cards. Nothing in the inventory changes before Confirm.
- **Food eaten out is never taken from the inventory.**
- **Home:** the line sits under the welcome and opens the review page, so Home gains one row. To make room, the "signed in as" card became the person button at the top right, as in the mockup, and the tiles are a little shorter. No new color or font: the line uses the card color, the accent for its icon and send button.

## Food pictures like the mockup (owner request 2026-12-20)

- **Ask:** "In this mock-up you have really nice images, I want that kind of images too."
- **Microsoft Fluent Emoji 3D (MIT), one picture per food,** replacing the 15 flat category pictures. It is the same family the app already used and the closest free match to the mockup's list pictures. 113 pictures, resized to 160 px WebP by `data/food-pictures/build.py`, about 500 KB in all, bundled and precached so they show offline.
- **Which picture:** words in English and French (plurals, accents and apostrophes ignored, whole words only, the longest match wins), looked for in the food's English key, then its name; no match falls back to the category's picture. "Pepper" alone is the spice; "peppers", "red pepper" or "poivron" is the vegetable. "Leftover" or "restes" is not looked for, so "Leftover chili" shows the chili and plain "Restes" the leftovers picture.
- **Recipe cards** open with a picture of the dish its title names (soup, pasta, taco…), else its main food, else a plate.
- **Not photos:** the mockup's dish photos would need generated pictures (paid, see 2026-12-19 "Generated pictures for recipes: not now") or stock photos (licence terms and pictures that don't match the recipe). The 3D illustrations are free, licensed for this use and always match.
- **Not inlined:** the pictures are imported with `?url&no-inline`, so each is a file the service worker caches; inlined, they doubled the main script.


## Dishes cooked at home (owner request 2026-12-21)

- **Ask:** “It should look for recipes that could match and look at updating the inventory according to that. If multiple recipes come up, let the user choose which one is closest and modify it if needed.”
- **The AI names the dish, the person picks the recipe.** Guessing a dish's ingredients in the sentence's answer was the cause of the different answers (carrots taken off all at once, onions never). The prompt (v8) now only names the dish in `cooked`; the app shows recipes for it and the person chooses, so the amounts come from a real recipe and can be fixed.
- **Saved recipes first, the AI after:** a saved recipe whose title has about two thirds of the dish's words (plural and accents aside) is shown without asking the AI; with none, one recipe request is made at once (it counts in the household's recipe requests). “Find other recipes” asks when saved ones were found.
- **Portions made scale the recipe;** what is left of each ingredient uses the “I made it” review, with food added by hand.
- **Nothing comes off twice:** an item the sentence's own changes already remove or update is left out of the cooked dish (the second model sometimes still removes an ingredient).
- **Ready-made food heated as it is** (frozen pizza, frozen lasagna) is removed itself, never matched to an ingredient like pizza dough.
- **Leftovers made** are a new item “Restes : <le plat>” / “Leftovers: <the dish>” in portions (the household's food language), never added to another dish's leftovers; **leftovers eaten** go down to the portions left.
- **Eval:** 3 new text cases (23 in all). 3.1 Flash-Lite 23/23; 3.5 Flash-Lite 21/23, so the model order stays as it is.

## GroceryPulse's answer about Metro and Super C (2026-12-21)

- **Their answer:** Metro is left out in Montréal and Québec City (`uncertain_location`), Super C is not covered (`store_not_in_city`), no date for either. Their advice (omit `stores`, filter chains in the app) is what the app already does, so a chain they add later shows up with no change.
- **Their request, done:** online prices are labelled “city estimate for the chain” with their date, the Summary says so with a link to GroceryPulse.ca, and a shared plan marks those prices with * and credits GroceryPulse.ca. No new request is made and nothing else is sent.
- **Estimates (owner idea, same day):** “estimate Metro and Super C from other cities, keeping their gap with Maxi and IGA”. GroceryPulse has no Metro or Super C prices in any city, so the gap is measured on the household's own prices instead: this store's regular prices on the phone versus a followed chain's online prices for the same foods. Used only when at least 3 foods agree within 20 % of their middle ratio (and most foods agree), shown as an estimate (≈) with the chain and the number of foods, counted in the totals and the plan. The thresholds are a first guess, easy to change in `lib/priceEstimates.ts`.

## The Android app stays private and free (2026-12-21)

- **Owner's choice:** the APK stays private and free (installed from the repo's Releases page, invitation-only as today). No store for now: Play's private testing needs the 25 USD account, the App Store 99 USD a year. Plan and later stages: `docs/PLAN-ANDROID-RELEASE.md`.
- **Permanent app ID:** `io.github.simon19921.kitcheninventory` (was `app.kitcheninventory.android`, made up and possibly taken). Based on the owner's GitHub account. Changed before any APK was published, so nobody reinstalls.
- **Google's developer registration (worldwide in 2027):** the free "limited distribution" account (no ID, up to 50 phones) registers the ID and the signing key, so the app installs normally without Android's advanced flow. Owner steps in `docs/PHONE-TESTS.md`, "On a computer"; each release shows the key's SHA-256 for it.

## The code is all rights reserved (owner decision 2026-12-21)
- **Why:** the repo is public (2026-12-19, for free Actions minutes) and the owner asked what stops a copy (`docs/PLAN-PUBLIC.md` §11).
- **Choice:** a `LICENSE` file saying all rights reserved, with the parts made by others (Fluent Emoji MIT, the Supabase and Anthropic skills, FoodKeeper and Health Canada data, npm libraries) listed under their own licences; `"license": "UNLICENSED"` in package.json (npm's word for "no licence granted"). The repo stays public. Before a public launch: a distinctive name with a trademark search, and the choice of keeping the repo public or private (owner's decisions, PLAN-PUBLIC §13).

## Recipe filters like recipe sites (owner request 2026-12-21)
- **Rows:** cuisine, main ingredient, kind of dish, equipment ("Cooked in") and Meatless, after the sorting used by Ricardo (meal, time, diet, cuisine), Allrecipes and BBC Good Food (dish, ingredient, cuisine, method, diet). Sushi is under Japanese; Québécoise is first.
- **How:** the AI tags each recipe (fixed lists in the schema, prompt r8) and the code keeps only matching ones; Meatless is also checked against ingredient names, since a wrong "meatless" matters more than a wrong cuisine. Several choices in a row mean "any of them". "Other" is a tag only.
- **Not added:** gluten-free and dairy-free. They are allergy-like (the Spec leaves allergies out); the owner decided on 2026-12-22 that allergies are not needed, so these filters are not planned.

## Chef Popote, a named chef (owner decision 2026-12-21)
- **Name:** the owner chose **Chef Popote** ("popote" is Québec slang for home cooking; the same name in English and French).
- **Built:** a one-sentence tip on each recipe, written in the same AI answer as the recipe (no extra request; prompt r9), and the Ask box renamed after the chef. Picture: the Fluent Emoji 3D cook (MIT), no new library.
- **Built 2026-12-22 (owner request):** the signed expiry alerts and Chef Popote's pick on Home, see the entry of that date. **Still an idea:** the weekly "fridge rescue" challenge, detailed in `docs/BACKLOG.md`.

## Food saved, without money (2026-12-21)
- **What:** This month on Home shows the share of removed food that was eaten rather than thrown out, and last month's share.
- **Changed 2026-12-22:** the owner asked for the estimate; see "Money saved, an estimate".
- **Why no money saved (Kitche shows one):** prices are kept only on the phone (Spec: no prices in the shared database) and the monthly counts hold no food names, so a dollar amount could only be a guess. It can come back if the owner wants an estimate (an average price per item, clearly labelled).

## Opus plans and reviews, Sonnet subagents do the work (owner decision 2026-12-22)
- **What:** the rules are in `CLAUDE.md`, "Models and subagents". Small tasks stay in the main session: a subagent starts with no context, so briefing it would cost more than the work.
- **Why the model is named on each call** and not set with `CLAUDE_CODE_SUBAGENT_MODEL`: that variable would also move the code review helpers to Sonnet, and it doesn't change the built-in Explore and Plan agents (Claude Code docs, read 2026-12-22).

## Feedback and crash reports in the app's own database (2026-12-22)
- **Feedback** goes to a private table (`support.feedback`) the app can add to but never read, not to an email service or an outside form: free, nothing new to sign up for, and no other company gets people's words. The email is kept only when the person asks for an answer.
- **Android crashes** use the same error log instead of a crash service such as Sentry or Firebase: no library in the app and no new data processor. To look at again before a public release (`docs/PLAN-PUBLIC.md` section 8).

## Chef Popote's pick and the signed alerts (owner request 2026-12-22)
- **The pick is chosen by code, not by the AI,** out of the suggestions the household already has for the day. Opening Home never costs a request. The app reads them itself (members may read them already): no new function, no database change.
- **Only lunches and suppers, and never because of food past its date:** a recipe must not be a reason to eat it.
- **The signature is at the end of the text, not in the title,** so the food's name is never cut. The alert screen got a button so that the promise leads somewhere; it ticks the food in Choose ingredients instead of asking the AI by itself.

## Crisp screens, after the A-to-Z review (owner request 2026-12-22)
- **The rule:** one filled button per screen, what the person came for first, the rest folded behind the same kind of row. Nothing was removed; what is used less is one tap away. The look (dark, one accent color) didn't change.
- **Home puts Expiring soon first** and makes the sync status one line while all is well. The mockup shows sync higher: noted in Spec section 11.
- **The AI certainty stays on every food** in the photo review (owner request 2026-12-19), now on the amount line, colored only when it is low.
- **Used names for suggestions on the shopping list stay on the phone** (at most 200, cleared on sign-out) and are named in the privacy page.
- **The item form saves only what was changed,** so a change made on another phone meanwhile is kept. When both change the same field, the last one saved wins, as before.
- **Signing out needs a connection:** the alerts of this phone must be stopped on the server too. Offline, the app says so instead of leaving the alerts on.
- **Leaving or being removed from the last household clears what the phone kept of it.**

## Security review (2026-12-22)
- **Join codes** can be read only by the owner and managers, and the unused codes of someone who is removed, leaves or loses the right stop working.
- **The AI's daily limits also count per person** (half of a person's own total weighs in), so changing household doesn't reset them. The numbers people see don't change for an ordinary household.
- **Alert addresses** are accepted only from the push services of Google, Mozilla, Apple and Microsoft, so the server can't be made to call another site. One slow phone (5 seconds at most) no longer delays the others.
- **A sign-in link never replaces someone else's open session** on the phone.
- **To fix before in-app web search is turned on:** the search limits are still sent by the server function and trusted by the database.

## Security review, second pass (2026-12-22)
- **An invitation ends** when someone is removed, or when an owner or manager leaves or goes down a level (they could read the code). A member or guest who leaves by themselves never saw it: it stays good for the person it was made for.
- **Signing out signs out this phone only.** Before, it ended the session on every device of that account.
- **A household left while still in another one** also leaves the phone: its food, list and prices are deleted from it, not only hidden.
- **A request refused at the daily limit is given back**, so it doesn't use up the person's share in another household.
- **A browser whose alert service the server refuses** is told alerts don't work there, instead of showing "On".
- **The deploy secrets** are given only to the steps that need them, not to `npm ci`, which runs other people's install scripts.
- **The week plan's limit of 40 meals** counts from yesterday on; past days filled it.

## An unfinished photo review is kept in memory (2026-12-22)
- Kept only while the app is open (at most 2 hours, per household, cleared on sign-out), **never written to the phone's storage**, because it holds the photos (rule: no photos are ever stored). Asking "Leave?" on Back was the other choice; it adds a question every time and still loses the scan.

## Opened food, faster start, recipes one at a time (owner request 2026-12-22)
- **Opened food:** the estimate becomes the earlier of the usual time and the time once opened (FoodKeeper's, or Health Canada's for milk, yogurt, cottage cheese and butter), counted from the opened day. A date typed by hand is never changed. No made-up times: a food neither guide covers (sour cream, plant drinks) keeps its date. FoodKeeper's "14 months" for opened pastries is an obvious mistake, read as 14 days.
- **½ left marks a food as opened** only when it is counted (not weighed) and less than one is left. It isn't counted in This month.
- **Recipes one at a time is one AI request**, streamed, not one request per recipe: that would use up the free daily requests several times faster and could repeat the same idea.
- **An answer cut off partway** shows the recipes that arrived, isn't kept for the day, and counts as one request. With no recipe at all, the request is given back.
- **The AI's thinking level stays "low".** "Minimal" was about 3 seconds faster, but in the one test round it missed 2 of the 35 cases Google answered (an ingredient to buy not listed, a first recipe that wasn't the dish asked for). Google was too busy to score "low" the same day, so this is a cautious choice, not a proven difference.
- **The last household shows before the server confirms the sign-in.** Someone removed from a household could see, for a moment and on their own phone only, what that phone already held; the server still checks every request, and the copy is deleted as soon as it answers.

## Inventory rows (2026-12-22)
- **The amount sits beside the name** ("Cheddar  ½ block"), so the line under it only holds the date and the place and stays on one line on a small phone.
- **Two months or more is said in months or years** ("Expires in 6 months"): the exact date is in the item. Sooner than that, days, as in the mockup.
- **Counted things show ½, ¼ and ¾;** weights and volumes stay as numbers (0.5 kg).

## After the review of the new features (2026-12-22)
- **A change to a food waits for the first list from the server.** The rows show at once from the phone's copy, but a change worked out from an old copy could replace a date typed on another phone. ½ left halves the amount the server has now.
- **A recipe request made by a filter is never repeated by itself after a failure.** Before, it asked again as fast as it failed, which used up the shared free requests. **Try again** or another filter asks again.
- **Coming back to Recipes while a set is still arriving joins that request** instead of paying for a second one.
- **Opened in the pantry, meant for the fridge:** food that keeps months in the pantry (90 days or more) but at most 30 days in the fridge (cans, broth, plant drinks, sauces) takes its fridge time once opened, and the item form says to keep it in the fridge. Rice, oil, coffee and the like keep their pantry times.
- **An error never replaces a screen in use:** opened from the phone's copy, the app stays on it and asks the server again every 30 seconds.
- **`color-scheme: dark`** on the page: the phone's own parts (date picker, tick boxes, drop-down lists) are drawn dark. Google's search links keep a light frame, or the browser paints a white block behind them.

## Money saved, an estimate (owner request 2026-12-22)
- **Changed 2026-12-24:** the food names are now kept on the phone, with a list for any dates: see "Saved and thrown out: the list and the dates".
- **Saved = food finished in its last 3 days, before its date** (the same 3 days as Expiring soon). Counting everything eaten would claim savings on food that was never at risk. Food eaten past its date is not counted: the app shouldn't reward it.
- **Prices:** the last price typed or scanned on this phone (not a flyer's: it wasn't paid), else Statistics Canada's average for Québec, October 2026. GroceryPulse is not asked: its terms are for a real shopping list. Food without a price is left out, and the explanation says how many have one.
- **The rule "no prices in the shared database" holds:** the phone reads the food removed in the last 7 days (the database already keeps it that long for Undo), works out the amounts and keeps only those, without names. So it needs no database change, and Undo and the other phone's removals are counted too.
- **Limits:** a phone that doesn't open Home for a week misses what was removed before; two phones can differ, since typed prices stay on each; only the amount left when a food is finished counts, not what was used before. The weight of "1 pack" or "3 onions" is a usual weight.

## App icon shortcuts (owner request 2026-12-22)
- **Three:** Shopping list, Take photos, Type a change. Chrome on Android shows three at most (web.dev, read 2026-12-22). iPhone doesn't show a web app's shortcuts.
- **In the app's language and colour:** a manifest has one language, so each colour has an English and a French one; the manifest's fixed `id` keeps it the same app, as for the colours.
- **The Android app** has the same three; a test keeps names and pages the same.

## Usual amounts and the order of the aisles (owner request 2026-12-22)
- **One order per household,** not per phone or per store: the list and the regulars are shared, and so is the store. Every member can change it, the "Recipes and list" level too, so it has its own small table (`shopping_settings`): the household's own row is for managers only.
- **Kept on each phone** with the regulars, so the list keeps its order in a store without signal.
- **Drag or arrows:** dragging is quick; the arrows are for screen readers and for anyone who finds dragging hard. Each move is saved at once.
- **Names find their aisle first** (`apps/web/src/lib/aisles.ts`): of 260 everyday groceries in English and French, 74 landed in Other before, 1 now. New aisle: **Household and care** (paper, cleaning, care, pets).
- **An aisle can be picked by hand** on a regular; a line of the list with the same name follows it. Not offered on each line, to keep the list light: a food bought often enough to matter belongs in the regulars.
- **"Tomatoes" is now the same food as "tomato"** (and potatoes, mangoes): the plural was cut wrongly. Prices saved under the old name still count.

## Fixes from the review of 2026-12-22
- **An old sale doesn't win:** a sale price typed without an end date is left out of the comparisons after 7 days. It still shows at its store ("the sale may be over"), unless an online price can replace it.
- **A scan never moves food back:** the review leaves an item's place alone, since another phone may have moved it meanwhile.
- **Only a part moved** ("I froze 4 of the 6 eggs") is two changes: the amount that stays, and a new item in the new place.
- **Home's Expiring Soon** shows what can still be eaten in time first, then what is past its date: a few forgotten foods used to fill its three lines. The inventory keeps the oldest first.
- **Undo after several quick removals** goes back one by one, the last one first.
- **Plan it** uses the recipe's own meal (breakfast or lunch), supper otherwise. A supper with leftovers planned for the next day opens with 2 more portions, the number the AI is asked for.
- **I made it** takes what one container doesn't hold from the next one of the same food, the soonest to expire first.
- **The start checks itself** (`apps/web/src/start-check.js`, sent in `lang-preload.js`): the app's own code can't report that it didn't arrive. One automatic reload for each opening at most, never while offline, then a message with a button.

## Timers outside cooking mode, and one entry for frozen food (2026-12-22, owner: "Yes for both")
- **Timers go on after leaving cooking mode**, in a thin bar at the top of every screen (the bottom has the navigation and floating buttons). They are kept on the phone, so a reload doesn't lose them, and go on sign-out. This replaces "they run only while cooking mode is open". While one runs, the screen stays on and updates wait. The app must still be open for it to ring.
- **The note about timers** is under the step of the newest timer, not in the bar at the bottom of cooking mode (2026-12-23): with large text it took too much room there.
- **Freeze** on a scanned food: it joins the same food in the freezer (the amounts add up and the fridge entry goes), else its fridge entry moves to the freezer. This replaces "adds one in the freezer and leaves the fridge's". Units that don't add up: the entry moves and stays its own item. The older expiry date is kept, to be safe. The freezer is saved before the fridge entry is removed, so nothing is lost if the connection drops, and the removal isn't counted as used or thrown out.
- **Add item** typed into the freezer adds to the food of the same name there, said before saving; one with its own date or opened stays apart.
- **Not changed:** correcting the place with **Edit** (the photo was labelled wrong) doesn't move the matched item, and new groceries put in the freezer stay apart from the same food in the fridge: they are in two places.

## Small gaps and a second look at the day's changes (2026-12-22)
- **Freeze, worked out in one place** (`planPhotos`): the review shows exactly what Confirm will save. Frozen food is saved last, on top of what the other photos show in the freezer, so the same food in a fridge and a freezer photo ends as one entry, also when it is new to the app. The names may differ a little ("Chicken breasts" joins "Chicken breast, boneless"); "Rye bread" doesn't join "White bread".
- **Freeze stopped halfway** (the connection drops after the freezer is saved): the food stays on the review, and Confirm only takes it out of the fridge.
- **Typing a food already on the shopping list** says so and adds nothing; with another amount it is its own line.
- **Aisles:** foods made from another one have their own rules before the shelf-life table (sauces, jams, powders: pantry; fish sticks, egg rolls: frozen; pizza dough, any "pain ...": bakery).
- **A timer that rang** stays shown for an hour after a reload.

## Foods we don't like (owner request 2026-12-22)
- **Taste, not allergy.** The Spec still leaves allergies out. The AI is asked to leave these foods out (also as a substitute or a garnish); the code doesn't check it, because names alone would drop good recipes ("pepper" is also black pepper, "coconut" also coconut milk). The card says not to count on it for an allergy.
- **Not a ban:** a disliked food is used when someone names it in a request or picks it in Choose ingredients.
- **One list per household,** up to 40 foods, changed by every member, like hidden recipes. Its own table, so two phones adding at once lose nothing.
- **Where it counts:** suggestions, ready-made prompts, seasons, the week plan, the recipe chat and Ask about the recipe. A shared link or a copied recipe is kept as it is.
- **Changing the list** gives new suggestions at the next opening of Recipes (one AI request), and Chef Popote's pick follows. With an empty list the prompt is exactly the same as before.
- **Prompts** r10 (recipes) and q2 (questions).

## Change a recipe by asking (owner request 2026-12-22)
- **The AI fills in the form, the person saves.** The change shows in the editor with a short list of what changed and an Undo (one change at a time). Nothing is saved before Save, like every other AI result in the app.
- **The whole recipe comes back, not a list of edits:** the steps, time, servings, title, difficulty, tags and tip follow the change; the rest is asked to stay word for word. The household's note, the source link and the star are never touched.
- **It works on what the form shows,** with what was already changed by hand, and can be repeated. While the AI works the form is locked, so nothing typed is lost.
- **The inventory helps to choose a replacement, it never limits the change** (the eval refused to double a recipe for lack of chicken before this rule). The household's diet and disliked foods count.
- **The recipe keeps its own language;** the list of changes is in the person's language. The language is worked out in code from the recipe's words, because the AI gave some English recipes a French title.
- **Its own function (`edit-recipe`, prompt e1, e2 since 2026-12-23)**, one of the day's 40 recipe requests, given back when the AI fails; Workers AI as the fallback; nothing is stored or logged.
- **Saved recipes, and since 2026-12-25 a suggestion edited from its full-screen card** (saving keeps it). A new meal has nothing to change yet.

## œ and oe are the same letters (owner report 2026-12-22)
- "oeuf" finds "Œufs" and "œuf" finds "Oeufs", in the inventory and saved recipe searches and wherever food names are compared (a recipe's ingredients, scans, typed changes, cooking mode).
- **Not for the stored keys** of saved and hidden recipes and disliked foods (`titleKey`): changing them would break the match with what is already saved. The only effect: "Bœuf braisé" and "Boeuf braisé" can both be saved as two recipes.

## Back to the current step in cooking mode (owner request 2026-12-22)
- A floating **Back to step N** button at the bottom, above the timers, only while the current step (the first one not ticked) is out of view, in either direction; its arrow says which way.
- Before any step is ticked, it shows only once you scroll past step 1: while reading the ingredients there is nothing to go back to.

## "Which meat?" and other general ingredients (owner requests 2026-12-23)
- A recipe that says only "meat", "poultry", "fish" or "protein" asks on its card which one, because the time and the safe temperature depend on it. "Vegetables", "fruit", "cheese", "pasta", "beans", "nuts", "herbs" and "broth" are one folded line, so cards stay short; several vegetables, fruits, cheeses, nuts or herbs can be picked.
- **For this time:** the card, cooking mode, "I made it" and the shopping list use the adjusted recipe; the saved one isn't changed (Edit the recipe does that). It is kept until the app closes, so folding the card doesn't cost a second request. A suggestion that isn't saved yet is saved as adjusted.
- **It reuses the "change by asking" function** (`edit-recipe`): no new function and no database change.
- **Which names are general** is a word list in code (`lib/anyFood.ts`), not the AI: "smoked meat", "green beans", "fromage blanc" and "mixed vegetables" are foods of their own.
- Any food of that kind at home counts as "You have"; none is taken out of the inventory until one is chosen.
- **Safe temperatures are Health Canada's** (chart read 2026-12-23), given to the AI for suggestions (from prompt r11), questions (q3) and changes (e2): left to itself it gave the American 63 °C for pork, where Canada says 71 °C. Suggestions also name each food instead of "meat". Recipes read from a page or a photo keep what they say.

## Small gaps (2026-12-23)
- **New food on an item past its date:** the review of a photo, a receipt or a typed change says so, and **The old one is gone** replaces it with a new estimated date. By default the amounts still add up and the older date stays (safer).
- **Inventory search:** every word typed must be in the name, in any order, plurals ignored.
- **Shopping list:** a line to buy has a pencil (name, amount, Remove) where the trash can was, as the regulars do: still one button per line. Ticked lines keep the trash can.
- **Price Check:** an item whose only price is an old sale shows it with "the sale may be over" instead of "No price".

## Times once opened, and wrong or missing details (2026-12-23)
- **Third source: Québec's Thermoguide+** (MAPAQ), only for foods without a time once opened in FoodKeeper or Health Canada: cream 7 days, tofu 7, sour cream 14, plant drinks 7 (the low end of each range). Hummus keeps FoodKeeper's 7 days: Thermoguide+ gives no number.
- **Yogurt and kefir: Québec's time** (owner choice 2026-12-23): 14 days once opened, the low end of Thermoguide+'s 2 to 3 weeks, instead of Health Canada's 3 days and FoodKeeper's 1 day. A new one also starts at 14 days instead of 7 (it can't keep less than one just opened); opened within two weeks of being added, it gets 14 days from then.
- **Counted from the day opened:** food whose usual time is already "as if open" (hummus, deli meat, plant drinks) starts again that day, never past what the closed package keeps. **½ left** never makes a date later.
- **Inside temperatures:** a step that gives less than Health Canada's for poultry, pork or ground meat gets a note; nothing is changed in the recipe. Whole cuts of beef and fish get none: how done is a matter of taste. The note stays quiet when it can't tell which meat a step means.
- **Online prices:** a price shows only when the other words of the name don't make it another food ("chicken broth" had the price of chicken). A wrong price is worse than none; typed prices are not affected.
- **Editing a line of the list** sends only what was changed, so the other phone's change to the same line is kept.

## Food names, scans, week plan and alerts (2026-12-23, checked one by one)
- **Pâté, cretons, terrine, rillettes: 5 days** (Thermoguide+: 5 to 7), instead of FoodKeeper's 1 day (it says 7 in two other entries). Tartare and sushi: 1 day (Thermoguide+: 24 hours). Garlic in oil: a week in the fridge.
- **Dishes known by name** (tourtière, pâté chinois, meatloaf, meat sauce) keep the week that leftovers keep.
- **French names the food first:** "confiture de fraises" is jam. When meat or fish comes after ("riz au poulet"), the meat decides, because it keeps the least.
- **Pounds and grams** convert only to take off what a recipe used. Adding groceries still keeps them apart.
- **Québec's statutory holidays are days off** for the week plan's workday lunches. Removing a supper removes the leftovers lunch it was for.
- **A recipe edited by hand is kept:** it is no longer "for the week" and removed after it.
- **Flyer prices** start on the flyer's first day, and the usual price comes back when the flyer ends.
- **Alerts in the language on screen:** only a phone with alerts on saves its language, at start and when it changes, so two phones in two languages don't keep changing it.
- **"Recipes and list" members** aren't offered the evening reminder: they can't change the inventory.

## Second look at a photo, as a button (2026-12-23, owner request)
- **A button, not automatic:** the owner asked to choose which photo is looked at again. It replaces the automatic second look measured on 2026-12-19 (its branch stays unmerged).
- **Folded section above the list,** one line when closed: how many photos, foods found and packages not recognized. It opens by itself only when nothing was found.
- **The AI is sent the names already listed** and gives only the rest; the app also drops food already in the list. Rows already there never change. Each look counts as one photo.
- **"About N not recognized" is a rough count** by the AI, from 0 to 15 on the test photos: it points to the photos worth opening, no more.
- **Measured on the 6 test cases** (Gemini 3.1 Flash-Lite, 2026-12-23): first answer 90% right, 77% found, so asking for the count did no harm (80 to 86% and 71 to 78% before). With a second look on every photo: 83% right, 84% found. It finds more but is less sure, so its rows say "Second look".

## Removing, undoing and coming back (2026-12-23)
- **A line of the shopping list is removed in one tap** (owner request): a bin beside the pencil, with Undo. No question first: Undo is quicker than a confirmation on every line.
- **What was typed is kept by place in the history:** Back finds it, opening the screen again starts empty. In memory only, for 2 hours, and not while it is being saved, so nothing is offered or saved twice.
- **"We bought milk" with no amount** still never changes the amount you have (the app would be guessing). It can now be added as another item instead of only being left out.
- **Food added by typing ticks its lines off the shopping list,** as a groceries photo does.
- **A new food's place follows its kind** until someone picks one: dry and canned food in the pantry. A sauce goes in the pantry when its barcode is scanned (a new, closed jar) and in the fridge when typed (it may be open).
- **Barcodes:** how a product is sold (frozen, canned, drink, spread) decides before what it is made of: canned tomatoes were "fruit".
- **Recipes asked for are kept in memory for 2 hours,** so changing tabs doesn't lose them or cost another AI request.

## The repo, lighter (owner request 2026-12-23)
- **Finished plans and history before 2026-12-22 are in `docs/archive/`,** word for word. `docs/PROGRESS.md` keeps the one-line overview and the latest details; `docs/BACKLOG.md` and `docs/PLANS-M10.md` keep only what isn't built.
- **`DECISIONS.md` stays whole:** those choices still hold.
- **`FIRST_PROMPT.txt` removed:** `CLAUDE.md` replaced it. A check of the app found no unused file, text or package.

## Orders, buttons and slow connections (2026-12-22)
- **Food is listed by name** (owner request), except what expires within 3 days or is past its date, which stays first. The same rule everywhere food is listed; the shopping list is by name within each aisle. Only the "expiring soon" lists stay by date.
- **"Unfold all categories" has its own line** (owner request): beside the first category it looked like that category's button.
- **The Recipes buttons show what is chosen in small text** (owner request). The text never makes a button wider: it is cut, and several foods show as "Milk +2".
- **"I opened X" in Tell the app** keeps the amount as it is. Of two or more closed packages, one becomes its own opened entry and the others keep their date. The opened one never gets a later date than theirs.
- **A running timer keeps its recipe on the phone** so a tap can open it. Not for recipes found with Google Search, which may not be kept.
- **An answer lost on a slow connection** is treated as "maybe saved": the same amount is not taken off twice and Undo is still offered. A new line and an amount added to food you have were left out at first; they are covered since 2026-12-23: what is added gets its number (id) from the app, the same one when it is sent again within 10 minutes. After a save without an answer, the app reads the list again: found saved, it says nothing; not there, it says so; list unreadable, the next try takes into account that the first may have gone through. A second identical add within 10 minutes of a failed one is taken for a new try.
- **Narrow phones and large text:** rows break instead of squeezing the food's name. Checked at 320 and 360 px, and at 360 px with text at 150%.

## Price Check leaves Home (owner request 2026-12-23)
- **Three tiles on one row, not a fourth in its place.** Price Check compares what is on the shopping list, so it opens from there; with an empty list its tile led to an empty screen. A Photo tile was considered: photos are one tap away in the inventory, on the list after shopping, and on the app icon. One row shows what expires soon and today's menu without scrolling.
- **Prices is at the top of the list,** where Photo is in the inventory. Its link was under the whole list.

## Working alone (owner request 2026-12-22)
- **The `keep-improving` skill:** Claude does round after round (review, tests, security, speed, new ideas) and doesn't stop until the owner says so. An hourly scheduled task wakes the session after a usage limit.
- **New ideas:** small, free and uncluttered ones are built and reported. Bigger ones go in `BACKLOG.md` for the owner to choose.

## Outside tools for code checks (owner requests 2026-12-23)
- **GitHub's free scans are on** (turned on by the owner): known holes and malware in the packages (Dependabot alerts), the code scan (CodeQL), and secrets, blocked before they are pushed. They are free for a public repo.
- **Left off:** Dependabot's automatic pull requests (packages are updated and tested in upkeep rounds, and `main` deploys to production), automatic dependency submission, and GitHub's AI scans and agentic autofix (they use paid AI credits).
- **CodeRabbit: not for now.** It reviews pull requests, which this project doesn't use, and needs write access to a repo whose `main` deploys to production. Worth another look if other people start sending changes.

## Skills and specialized agents (owner request 2026-12-23)
- **Made from what was really repeated** (7,400 commands and 82 helper briefs read back). Skills: `ship`, `status`, `food-data`. Agents: `bug-hunter`, `fixer`, `risk-reviewer`, `screen-reviewer`, `source-reader`. The older skills were brought up to date.
- **Not made:** a feature-builder agent (every feature is different), and skills for migrations, Android builds, package updates and web research (rare, or a line in an existing skill is enough). Too many skills would make the right one harder to find.
- **The narrow-phone walkthrough became a test** (`e2e/layout.mjs`): it had found real faults, and lived only in a temporary folder.

## Working alone (owner answers 2026-12-23)
- **Merging:** finished work goes live by itself once every check passes, database changes included, until the owner says stop.
- **New features:** small ones may be built and merged. Larger free ones may be built too, on a branch that waits for the owner's yes.
- **Focus:** simpler screens and new ideas first. Screens: Recipes, then Home and scanning.
- **Simplifying:** existing buttons and sections may be moved, grouped, shortened or folded away. Nothing is removed without the owner's yes.
- **Larger features** may help with any of these: wasting less food, planning meals faster, easier groceries, less typing. One at a time.
- **This project's main rules (`CLAUDE.md`):** proposed changes are shown to the owner first. Skills and helper instructions may be corrected directly.
- **Old branches on GitHub:** a clean-up button (Actions), pressed by the owner, because cloud sessions may not delete branches.
- **Code scan:** the owner is reminded to look after each scan of changed code, because a cloud session can't read the results.
- **Main rules changed with the owner's yes (2026-12-23):** no waiting between milestones while `keep-improving` is on; the specialized helpers keep their own model; a standing go-ahead counts as the approval for database changes.
- **Substitutes (owner request 2026-12-23):** the list comes from a table in the app (usual swaps, English and French), the household's food of the same kind and the suggestion's own substitute: opening it costs no AI request. The change itself does, because the steps and the time depend on it. Meat, fish, eggs and beans are only swapped by the AI, for the steps and the safe temperature; ground meat is offered for ground meat, a cut for a cut. Beans are offered "canned or already cooked", never dry ones for each other: undercooked kidney beans make people sick. Disliked food is left out. "Keep this version" writes over the saved recipe, with an Undo. It is offered only when the saved recipe is the very one that was changed (another can have the same name), when the AI wrote the steps, and it stops when the other phone changed the recipe meanwhile.
- **The list knows what is at home (2026-12-23, on a branch until the owner's yes):** running out means none left, or under half of the usual amount; unknown or incomparable amounts count as enough, so the button never guesses. Food in the fridge past even a guessed date counts as gone. "Add all" stays for the weeks when everything is needed.
- **Edits on two phones (upkeep 2026-12-23):** saving a recipe that the other phone changed meanwhile first says so; saving again replaces it. A regular or a list line sends only the fields that were changed.
- **A meal out and its name (upkeep 2026-12-23):** a new name replaces the planned line (removed and added again), because members have no right to change a line of the plan.
- **The day a food was added (upkeep 2026-12-23):** the app may set it with a new item only, for one package opened out of several. It can't be changed afterwards.
- **What a purchase ticks (upkeep 2026-12-23):** a food that is only an ingredient or a flavour of what was bought doesn't tick its line. When in doubt the line stays: one tap ticks it, a missing food is noticed at home.
- **Row limits in the database (security round 2026-12-23):** 100 disliked foods, 2,000 hidden recipes, 300 kept suggestions (the oldest makes room), 5,000 inventory rows including those removed in the last 7 days. They only stop a changed app from filling the free database every household shares; the app's own limits are lower.
- **Failed AI requests are still given back, without a cap** (owner: don't cap requests). The reviewer's idea of counting failures per person is in the backlog, for a public release.
- **Opening one package in the item form (evening round 2026-12-23)** works as in Tell the app: of several closed packages, one becomes its own opened entry. In the form, a corrected name, category, amount or unit is for all of them; a new place or a typed date is for the opened one. Both are saved in one database step (`open_one`), so a lost connection can neither lose a package nor add one; saving again after a lost answer takes nothing more.
- **Leftovers and ingredients (evening round 2026-12-23):** leftovers match an ingredient only by the same name, when the ingredient asks for cooked food, or when the suggestion itself chose them.
- **What comes with a food never gives it more time (2026-12-23):** "chicken with dried apricots" and "brie and dried figs" keep like chicken and brie.
- **French units (2026-12-23):** shown and typed in French, stored as the app's own unit when the word can only mean one. "Boîte" (box or can) and "pot" (jar or tub) stay as typed.
- **Foods made from another food (2026-12-23)** follow their own entry in the shelf-life table (a fruit crisp keeps like a pie, a cod cake like cooked lean fish), not the plain food's.
- **Opened, said twice (2026-12-23):** in "Tell the app", a food already marked as opened keeps its earlier day and date. Only an earlier day is accepted there; any correction can be made on the food's page.
- **What ticks the shopping list from a sentence (2026-12-23):** food that was bought. Leftovers, and the part of a food put in another place ("I froze 2 of the 4"), don't.
- **Dishes keep like dishes (food safety, 2026-12-23):** a sandwich, burger, omelette, taco or soufflé named with what is in it ("ham and cheese sandwich") keeps 3 days in the fridge, not like its cheese. Source: Health Canada, "Safe food storage" (page of 2024-04-11, read 2026-12-23): cooked meat, egg and vegetable dishes 3 to 4 days, opened lunch meat 3 to 5. Québec's Thermoguide+ (data of 2026-05-22, read 2026-12-23) says 5 to 7 days for cooked dishes; the shorter one is used, as everywhere. With meat or fish that keeps less, that time stays. This is a food typed as itself, like a quiche: other leftovers keep the owner's week.
- **Food sold cold goes in the fridge (2026-12-23):** hummus, guacamole, fresh salsa, kimchi, fresh pasta, cheesecake, doughs and pancakes, although the rest of their category is kept in the pantry. In the pantry, most of them count one day. Ravioli and tortellini also exist dry: in the pantry they keep the dry pasta's time.
- **Pasta in the fridge is cooked pasta (2026-12-23):** 3 days (FoodKeeper), not six months.
- **Onion rings, frozen yogurt, brioche, bacon ranch dressing (2026-12-23):** onion rings are the breaded ones: a year in the freezer (FoodKeeper, frozen fries), 3 days in the fridge (Health Canada, cooked dishes). Named red, raw or fresh, they stay onions. Frozen yogurt keeps like ice cream, brioche like bread. The dressing is a creamy one only alone, after a known brand or before a size: "wings bacon ranch dressing" is a meal. Meat, fish, eggs or a dish in the name still set the time, in either order.
- **Dish or product (2026-12-23):** a name with a dish in it is the dish, unless it says a product made for one or tasting like one: first in French ("pain à sandwich", "croustilles saveur cheeseburger"), last in English ("burger relish", "taco seasoning"). When in doubt it is not the dish, and any meat or fish in the name sets the time, also when the matching name is a short "sandwich" or "linguine". Pasta named with its sauce or cooked is a meal (the owner's week for leftovers), not the box. A new name alone never adds days to a date, unless the food's own time since the day it was added is longer.
- **"1,250" in English (2026-12-23):** a thousand and more, except in kilos, litres, pounds, gallons and quarts, where it is 1.25: labels printed in Québec use the comma for decimals.
- **Opened, frozen, then thawed (owner, 2026-12-23):** the food has only the days it had left before it was frozen. The app keeps that number with the food when it is frozen (`days_left`): working it out afterwards from the freezer date gave wrong days when the food's own date came first, when it had no time once opened, or when a freezer time had changed since. After thawing, a new name or place never gives days back. Limits: an opened food added to the same food already in the freezer follows that one; food frozen and thawed closed, then opened and renamed, counts from the day it was added (too early, never too late); food opened and frozen before this change gets its whole time once opened, as before.
- **Fewer than 8 foods (owner, 2026-12-23):** no search and no filters in the inventory, unless one is on. "Clear this place" is reached from the filters, so with that few foods they are removed one by one.
- **"Best before passed: check it" (owner, 2026-12-23):** in Canada a best-before date says how fresh a food is, not whether it is safe (CFIA). The softer words are only for plain dry and canned food in the pantry, never opened, filed under grains, cans, condiments, snacks or drinks, and **only when every word of its name is on a short list of known safe words** (pasta, rice, flour, chickpeas, canned tomatoes, chips, tea…). One unknown word keeps "Maybe gone bad". A first version listed the dangerous foods instead; a review found too many it had missed (baby food brands, garlic oil under other names, fried rice, cured meat, food canned at home). So some harmless food keeps the strong warning too, for example a brand name: that is the safe side. Canned fish and meat keep it as well. The food's page says to throw out a swollen, leaking or dented package without tasting it (Health Canada). Recipes and the shopping list still don't count on the food until its date is changed. A product scanned by barcode as baby food, a meal replacement or a supplement is filed under Other.
- **One food per name (second review, 2026-12-23):** a name with two foods keeps the strong warning ("rice and beans" is a dish, "rice cereal" may be for a baby), and so do dough ("pâte", singular), drinks other than tea, coffee and cola, vegetables in jars, and green beans that are not in a can. Some harmless food keeps "Maybe gone bad": that is the safer mistake.
- **Clearing past food removes only what was seen (2026-12-23):** the database removes a food only if its date and amount are still those on the screen, because a purchase on another phone changes the same line. What another phone changed is left alone and said; what another phone removed is not counted nor brought back by Undo. When no answer comes back, the list is read again, and what went through is counted and covered by Undo.
- **A cut has an online price only with its own product (2026-12-23):** "chicken breast" and "salmon fillet" match, "beef filet", "chicken fillet" and a whole chicken don't. A missing price is better than a wrong one.
- **Which package first (2026-12-23):** with several packages of a food, recipes use the one still good, then out of the freezer, then the soonest
  date; among equals, the very food named. For a dish already cooked, the freezer comes last (what was eaten had been thawed). An ingredient
  linked to one package keeps it. For a thaw alert, food in the fridge must still be good on the day of the meal.
- **Raw meat or fish named first in French keeps its own time (2026-12-23):** "Poulet et riz", "Porc, sauce au yogourt". Canned food and spices don't.
- **"Counts only as Pain fesse" (owner, 2026-12-23):** the switch is on the food, not on the regular, so nobody has to list in advance what a
  regular accepts. Kept by name (`exact_foods`), shared by the household, every member can change it. Shopping list only: recipes and the thaw
  alert still see a loaf of bread. 200 at most per household, in the database.
- **Ground meat under any name (2026-12-23):** steak haché, minced beef, kefta and ground game get Health Canada's ground meat time.
- **Turkey and lamb burgers (2026-12-23):** a day in the fridge, 60 days frozen, like ground meat, also when the name doesn't say whether
  they are raw or cooked. Sources read that day: Health Canada, "Safe food storage" (page of 2024-04-11), ground meat 1 to 2 days, 2 to 3
  months frozen; USDA FoodKeeper (the copy in `data/foodkeeper`), "Ground turkey or chicken" and "Lamb, ground", 1 to 2 days. Neither has a
  line for burgers: a burger of ground meat is read as ground meat. Among the leftovers, a burger keeps its 3 days.
  A small rule reads a burger with turkey or lamb anywhere in its name ("turkey bacon burger"); patties and galettes are names in the table.
  Ground meat in the name also wins over a short matching name from the AI ("turkey", "beef"), which gave the whole cut's time.
  Accepted: "turkey patties with bacon" keep 60 days frozen (30 before), and a lamb burger put in the pantry under "Other" gets that
  category's 180 days, as beef burgers already did (the app itself files it under meat, 1 day).
- **Every burger, patty and meatball of meat (2026-12-24):** a day in the fridge, 60 days frozen, like ground meat, in English and French,
  with chicken, turkey, pork, veal, beef, lamb, bison, duck or game; so do "Dindon haché", "Haché de porc", "Ground white turkey".
  Sources read that day: Health Canada, "Safe food storage" (page of 2024-04-11), ground meat 1 to 2 days, 2 to 3 months frozen; "Safe food
  handling for adults ages 60 and over" (page of 2025-06-05) lists "burgers, sausages, meatballs" as ground meat; "Frozen breaded chicken"
  (page of 2024-04-11): breaded chicken burgers "are raw inside". So "Burger au poulet" went from 2 days to 1: the name doesn't say cooked.
  FoodKeeper agrees (ground veal, pork, bison, turkey or chicken: 1 to 2 days; chicken patties once thawed: 1 to 2).
  **Fish burgers, patties and balls keep the fish's time** (3 days, tuna 2, shrimp 1): Health Canada has no line for ground fish, and gives raw
  and cooked fish 3 to 4 days. Not read: Québec's Thermoguide+ (its page doesn't open here).
  What the animal ate ("vegetarian-fed") or a side dish doesn't make it plant-based. Accepted: ham or bacon meatballs keep 60 days frozen (30 before).
  "Meatballs" and "Boulettes" alone may be raw: a day. Names that say cooked, meals, buns, sauces, seasonings and plant-based food keep their time.

## New subject, new session (owner request 2026-12-23)
- **Why:** a session that goes from subject to subject carries everything it read before, which uses more of the owner's plan for nothing.
- **What:** the rules are in `CLAUDE.md`. Small fixes and follow-ups stay where they are: a new session starts cold and has to read the project again. Only the owner's requests open a session, so sessions can't multiply by themselves. One exception since 2026-12-24: the larger feature of a big pass (see "One big pass").

## Scan a written list (owner request 2026-12-23)
- **Always checked first:** handwriting is easy to misread, so every line is shown in an editable box and nothing is added without a tap.
- **Names stay as written:** spelling is fixed and abbreviations are written out, but nothing is translated to the household's language. It is the person's own list.
- **Counts as photos** (one each, 100 a day per household), so “Recipes and list” members, who can't use photos, don't have it. Changing that needs a database change: the owner's choice.
- **Its own server function,** not the food photo one: the prompt for food photos is unchanged.

## Pull requests and merging (owner decision 2026-12-23, confirmed 2026-12-24)
- **What:** Claude creates pull requests and merges them without asking, once every check passes. The rule and its limits are in `CLAUDE.md`. It always applies, not only while `keep-improving` is on: the older lines that still asked for a yes (database rule, `milestone-done`, `ship`, handoff) now point to it.

## Skill names start with `my-` (owner request 2026-12-24)
- **Why:** typing `/my` lists the project's own skills together, apart from the built-in ones. `my-` and not an app name, so the skills can be reused in another project.
- **What:** the ten project skills. The Supabase and frontend-design ones are unchanged copies, so they keep their names. Entries above use the old names.

## A required reviewer for pull requests (owner requests 2026-12-23)
- **What:** an independent Claude reads every pull request and approves it or asks for changes; `main` accepts nothing without its approval. The session that opened the pull request makes the fixes until it is approved.
- **Our own workflow, on the owner's Claude plan.** Claude's ready-made reviewer needs a Team or Enterprise plan and is billed on top. Claude's official GitHub action can't approve, and passes without a review when a pull request changes its workflow file.
- **Always Opus (owner, 2026-12-24; since 2026-12-27, see "Lighter reviews of pull requests"):** nothing goes live without this review, so it gets the strongest look. It uses more of the plan than Sonnet would.
- **A skill, `my-review-pr` (owner, 2026-12-24):** the same steps and the same checklist every time, each line answered in the review. It reads the context before judging, proves each finding, and wants fixes at the cause, not band-aids. The workflow gives it whole to Claude, so it can't be skipped; a session can use it on its own branch before asking. After its first two pull requests (2026-12-24): it must account for every changed file (an approval that leaves one out is refused by the script), show what it tried, and block a rare case too when it is about safety, privacy or a choice of the owner's. It makes reviews thorough and alike, not infallible: the tests and the `risk-reviewer` stay.
- **The same review on `main`, `my-review-main` (owner, 2026-12-24):** called from a session, for one area, what changed, or everything. It runs in the session with the same agents as the reviewers, not in the workflow, because its result is a list for the owner and not an approval. Only the owner starts it.
- **The approval is a status ("Claude approval"; since 2026-12-27 `main` asks for the app's, see "The app writes the approval too"), not a GitHub review.** It is written only when Claude really said yes: no answer, a usage limit or a cancelled run all leave the pull request blocked. The review is also posted, to be read.
- **It can't be changed by what it reviews:** it runs as it is on `main`, only reads (no commands, no web, no GitHub rights), and never runs the change's code. Forks and drafts get no review, so no approval.
- **Its limit:** sessions work with the owner's GitHub account, so a session could get around it (for example with a workflow of its own that writes the same status). The rules forbid it; it protects against mistakes, not against a stolen account. (Since 2026-12-27 `main` accepts only the status written by the owner's app: see "The app writes the approval too".)
- **It learns (owner, 2026-12-24):** each review may propose a lesson; sessions put the good ones in the lessons of their subject (`my-review-<subject>/LESSONS.md`; in `my-review-pr/LESSONS.md` only what helps all of them), read before every review. Not by itself: a reviewer that rewrites its own rules could drift or be steered, so a lesson passes a reviewed pull request, and can only ask to look further.
- **Three workflows:** the one that starts runs as the pull request has it and only asks; the review runs as it is on `main`; one asks again every hour. GitHub blocks the event that did both in one (`pull_request_target`) on public repos since December 2, 2026.
- **Its name, "Second Look Reviewer" (owner, 2026-12-24):** a GitHub app of the owner's, because GitHub posts everything a workflow writes as "github-actions". A general name, so it can serve other projects: install the app there, add a new key of the app (one per project, so each can be removed alone; any of them works everywhere the app is installed), and add the small workflows and its own list (since 2026-12-26, see "The reviewers come from claude-tools"). Until 2026-12-27 it only signed the review: if the app failed, the review was posted as github-actions, so a name couldn't block a merge. Since then it also writes a status, and can block: see "The app writes the approval too". The status "Claude approval" is still written by the workflow.
- **No answer is tried again by itself** every hour (seen 2026-12-27: GitHub often starts it only every 4 to 8 hours), and about once a day after 3 tries (8 until 2026-12-27), so a usage limit needs nobody.
- **If the reviewer itself breaks** (since 2026-12-26: its part kept here; for the shared part, see "The reviewers come from claude-tools"), nothing can be merged, its own repair included. Only the owner lifts that: [the rules of `main`](https://github.com/Simon19921/kitchen-inventory/settings/rules) → "Claude approval" → **Disabled**, merge the repair, then **Active** again. A session asks them for it, and never does it itself.
- **Whose words count on a pull request (owner, 2026-12-27):** a session reads only the reviews of the reviewers' two accounts and follows only the owner. A pull request from a fork is never merged, and its workflows
  never allowed to run, without the owner's yes for that very one (`my-ship`, `my-waiting-for-me`).
- **How a fork's change gets in (owner's yes, 2026-12-27):** a fork gets no review, so no approval, even after the owner's yes. A session then reads it, brings its commits onto a branch of this repository and opens a pull request from there, reviewed as usual (`my-ship`, "Merge").
- **Direct pushes to `main` end,** notes included: a line of the handoff list is taken with a draft pull request.

## One reviewer for each subject (owner request 2026-12-24)
- **The owner's words:** "instead of having one bot that reviews everything, should there be multiple bots with specifications instead?", "I would rather have more reviewer bots for multiple
  categories so that the reviews are really in depth rather than fewer ones", "The reviewer bot should also be looking at everything UI related", "they should all have their own skills and specialized agents
  to make sure they are consistent and efficient. They should also retain the same self-improvement behavior without drifting either."
- **What:** 15 reviewers in place of one: security, saved data, food dates, database, AI, screens, accessibility, texts, speed, tests, the code itself, going live, instructions for Claude, right results (the only one that must read
  every file), the owner's rules and documents. The last two look at every change, the others when it touches their subject. The approval needs all of them. Each old checklist line went to one of them, split into finer ones.
- **A script chooses, not Claude:** by the files, and by words in the changed code (`.github/claude-review.json`). The same change always gets the same reviewers, and (until 2026-12-27, see "Lighter reviews of pull requests") a file in a new folder calls all of them.
- **Alike:** one method for all (`my-review-pr`); each has its own skill with its checklist, its own lessons, and its agent, the same one the big pass uses. So a lesson learned in a review also serves there.
- **They learn without drifting:** a lesson belongs to one subject, comes from a named pull request, only adds a place to look, and passes a review. The method, a checklist or what is blocking changes only with the owner's words. One
  reviewer checks exactly that. A workflow of its own (**Check the reviewers**) runs at each change to them and refuses a subject without a skill, lessons or agent, a line that two reviewers share, or lists that grow too long.
- **Screens are seen, not only read:** CI took pictures of the screens and threw them away. It now keeps them 5 days, and three reviewers (screens, accessibility, texts) look at them. The change's code still never runs in the review.
- **Its cost:** several times the plan's use of a single review. To limit it: only the subjects touched, an approval is kept while nothing of its subject and none of its files change (a reviewer that asked for changes stays until it says yes), and after a usage limit only the missing ones are asked again. Still
  always Opus (until 2026-12-27, see "Lighter reviews of pull requests"). If the plan's limit is reached too often, the first thing to look at is each run's summary, which shows what each reviewer used.

## Reviews use less of the plan (owner request 2026-12-26)
- **The owner's words:** "I feel like the reviewer is taking A LOT of tokens is there a way to know what takes the most? And find ways to have the reviewer take less if possible.",
  then "Do all the ones you think are worth it.", "You can also use a lower effort.", "Medium should be good".
- **What was measured** (51 review runs, 2026-12-24 to 26; the plan's tokens weren't recorded yet, so the time Claude spent): 22 finished reviews, 47 minutes; 5 cut short by a newer push,
  5 minutes; 4 stopped by the usage limit halfway, 8 minutes. So about a fifth was lost. 14 runs met the 5-hour or the weekly limit.
- **Effort medium, still Opus:** every reviewer ran at `xhigh`, a level nobody had chosen. The owner chose medium, Opus's own default. Every step of the method and every checklist line stays.
- **A review starts 3 minutes after the last push:** sessions often push twice within a minute or two, and the first review was then cut short after it had used part of the plan.
  A newer push now cancels the wait instead (`claude-review-start.yml`). The other side of it: a push during a running review stops it 3 minutes later than before.
- **Tried again one at a time, oldest first:** after a usage limit, the hourly retry started every waiting review at once; right after the reset they used up the new window
  together and several stopped halfway. Now the next one starts when the one before has its answer, and none after one that got no answer. The owner asked what it does
  and kept it: after a limit, the last one waiting can get its review an hour or two later. A pull request whose review keeps failing for a reason of its own also holds the newer
  ones back, for up to its first 3 tries. The list is read again at each turn, and a commit pushed less than 10 minutes ago is left alone, so a retry never cuts a running review short.
- **Tried and left out: a second look that reads only what changed since** that reviewer's last answer (the owner said yes to the idea on 2026-12-26, then, after the third round of reviews,
  to leaving it out if a fourth found another real fault). Each round found one more way for a reviewer to count as read a file it was never given, or not to be shown what changed: a no with files left
  unread, an approval carried over, a file taken out, the lock file, a merge that keeps the branch's version, a branch merged to `main` meanwhile. So a second look still does every step on the whole change.
  What a reviewer was given can't be worked out safely afterwards: a new try would have to write it down at each answer.
- **What takes the most (measured 2026-12-26, the reviewer of tests at medium effort on #28, 20 files, two runs):** about $1.60 a run at the API's prices (nothing is billed).
  About 70% of it is text read for the first time (about 160,000 tokens: the changed files and the code around them), then what it writes (20%), then reading again (10%). Only 4 rounds
  a review, so there is little to gain there: giving it the whole change at the start was tried and saved nothing ($1.71 against $1.57), so it was not kept.
  What is left to choose is how many reviewers a change calls, since each reads the same code again.
- **What each reviewer uses** is in each review run's summary (since the fifteen reviewers), new reading and reading again apart: look there first before changing anything else.

## The reviewers come from claude-tools, shared by all projects (owner request 2026-12-24, done 2026-12-26)
- **The owner's words:** they asked if "everything Claude related" could go in its own repo, "What about automated reviews using the reviewer bot? I would want these in all my repos.", then "Go". On who makes this switch: "Do it yourself."
- **What:** the scripts, the method and what is common to a subject are now only in the public repo [claude-tools](https://github.com/Simon19921/claude-tools). Here stay the list of the 15 reviewers (`.github/claude-review.json`), their skills and lessons,
  and three small workflows that call it. It must be public: a public repo can't use a private one's workflows.
- **Nothing is looked at less:** the 15 reviewers, their files and words, their checklists, Opus, medium effort and the kept approvals are the same. Old and new choose the same reviewers and the same files on the last 30 merges.
  Eleven reviewers also get the shared text of their subject, with a few more checklist lines (115 in all). What was special to this app in the method is now in `about` and `my-review-pr`.
- **What it changes for safety:** a push to claude-tools acts here at once, and nothing there requires a review, unlike `main` here. It is given the Claude token and writes the approval. Only the owner's account can push there. The rule
  "never get around it" covers that repo too.
- **Every change to the shared reviewers waits for the owner's yes,** a repair included: its tests (`review/test.sh` and `review/check.sh` there, and this project's `my-review-pr/test-list.sh`) are run on the exact version and all pass, they are shown it with that result, and only then is it pushed to claude-tools, because it counts at once. The rules of `main` here guaranteed both steps; there, only this rule does. The owner saw the new text of `CLAUDE.md` first: "Yes, I agree to the CLAUDE.md changes" (2026-12-27).
- **If the shared reviewer breaks,** a session prepares the repair and asks the owner, as above. The rules of `main` here don't need to be lifted, unless the fault is in one of the three small workflows or in `.github/claude-review.json`, which are read as they are on `main`: then, as in "If the reviewer itself breaks" above.

## General skills and agents from the plugin **my** (owner request 2026-12-24, done 2026-12-27)
- **The owner's words:** "move the general skills and agents into the plugin next", then "Do it yourself." for removing this app's copies. They saw the new text of `CLAUDE.md` first and said yes (2026-12-27).
- **Removed here, used from the plugin** of [claude-tools](https://github.com/Simon19921/claude-tools): `archive-sessions`, `source-reader`, `stack-reviewer`. They did the same with nothing of this app but a few names. The skills that call the two agents now give them those. The owner starts `archive-sessions` themselves, so two notes are beside its name in `CLAUDE.md` (the owner saw the text first, 2026-12-27): the old trial branch `cloudflare-build-fix` keeps no session open (`docs/HANDOFF.md`), and phone tests not yet in `docs/PHONE-TESTS.md` are mentioned before their session is archived.
- **Kept here,** though the plugin has one of the same name: `my-waiting-for-me` (forks, this app's order of merging), `my-status` (phone tests, the live check), `my-ship`, `my-big-pass`, and the agents `bug-hunter`, `fixer`, `idea-scout`,
  `risk-reviewer` and those of the 15 reviewers. They know this app: food dates, its tests, French, where its bugs hid. The general ones would look less closely.
- **Its limit:** the plugin is on the owner's account, not in this repo. In a session without it, read the file in claude-tools (`plugins/my/`).

## One big pass, `my-big-pass` (owner request 2026-12-24)
- **What:** made from `my-keep-improving`, but it runs once: agents look at the whole app, other agents fix, improve and build what was found, it goes live, and it stops. No hourly task.
- **Same limits:** it points to the rules of `my-keep-improving` for new ideas and for what Claude never does alone, so there is one copy of them. A larger new feature, or a change to how photos are read, still waits for the owner's yes.
- **Agents for small fixes too,** unlike the usual rule in `CLAUDE.md`: the owner asked for it, and the main session keeps its room for checking.
- **Agents for the work, one session for a larger feature (owner, 2026-12-24):** fixes and improvements are mostly small and touch each other, so one session that sees them all avoids clashes and uses less of the plan. A larger new feature takes longer and needs the owner's yes: in its own session it holds nothing up and they can discuss it there. At most one a pass, and that session starts no other.
- **A resume time (owner, 2026-12-24):** `/my-big-pass Friday 16:05` starts now and sets one single wake-up at that time (Québec time), so a pass cut by the usage limit goes on where it was, without an hourly task that checks all the time. The list of what is done is also written in the conversation, because the session's computer can be erased while it waits. It fires once; giving the command again with a new time moves it.
- **One specialist per area (owner, 2026-12-24):** 35 independent looks, listed in `my-big-pass/AREAS.md`, instead of 9 rows where general helpers did tests, speed, texts, upkeep and ideas. The owner prefers more areas
  looked at deeply to fewer looked at quickly. New in it: leaks apart from rights, the database, the code itself, the AI, accessibility, how the app goes live, too many or duplicated tests, documents to archive or remove,
  Claude's own files (agreement, tokens, existing skills and plugins), changes and novelties in the tech stack, other kinds of apps. Thirteen agents were added in `.claude/agents/`.
- **What it may do alone there:** remove or archive documents, merge duplicated tests, correct skills. A change to `CLAUDE.md`, another technology, or a skill or plugin made by others is shown to the owner first.
- **Its cost:** over 30 agents use a large part of the plan and can pass a usage limit. So the areas that protect the household come first, each agent writes its findings as it goes, and a stopped agent is continued, not started again.

## Every session resumes by itself after a usage limit (owner request 2026-12-25)
- **What:** each session sets an hourly scheduled task into itself before it starts working, and deletes it when the work is finished or only waits for the owner. The rule is in the shared rules (next entry).
- **Why before, and why hourly:** once the limit is reached, a session can't create anything, and it isn't told in advance when that will be. A single wake-up could fall while the limit is still on and be lost; an hourly one can't miss it, for the 5-hour limit or the weekly one.
- **Its limit:** a session stopped on its very first message has no task yet. The owner sends it one message once the limit is back.
- **`my-big-pass`** keeps its rule of one pass: this task only continues a pass that was cut short. It replaces what "One big pass" above says about having no hourly task; a resume time stays possible, for an exact moment.

## General rules in one place for all projects (owner request 2026-12-25)
- **What:** the rules that aren't about this app moved to [claude-tools](https://github.com/Simon19921/claude-tools/blob/main/shared/CLAUDE.md), their only copy. `CLAUDE.md` tells Claude to read them, and keeps what is special here.
- **Why this way:** a Claude plugin can't carry a `CLAUDE.md`, and a repo can't import one from another. A download at the start of a session always gives the latest version, with nothing for the owner to set up.
- **Its limits:** a change there acts on every project at once. Rules about secrets, services, costs and what helpers may never do also stay here, for when a download fails. (The reviewers of pull requests read only this project's `CLAUDE.md` until they came from claude-tools; now they read both.)
- **Changes to the shared rules** are shown to the owner first, like those to `CLAUDE.md`. Entries above that say "the rules are in `CLAUDE.md`" (subagents, new sessions) now mean the shared rules.

## Saved and thrown out: the list and the dates (owner request 2026-12-24)
- **What:** a screen under **This month** lists every food behind the two amounts, why it counts and the price used, for this month, the last 7 days, last month, the last 12 months or chosen dates.
- **The history stays on each phone** (the owner was offered a shared one and kept the suggestion). The database still keeps removed food 7 days only, so no database change and no price in it. Two phones can differ, and signing out clears it.
- **Changes "Money saved, an estimate":** the phone now keeps the name, amount, date, reason and price of each removed food, not only amounts, for 3 years at most (so it can't fill the phone's storage). The privacy notice says so.
- **Older history:** removals kept before this change have no name and show as "Food removed before the list existed". The phone had kept only this month and last month.
- **"Last week" is the last 7 days and "last year" the last 12 months,** so the first days of a week or a year aren't nearly empty. "Last month" is the calendar month before, as the line on Home already meant it.

## Correcting a mistake in the list (owner request 2026-12-31)
- **The owner's words:** "allow to modify the price and/or quantity and/or what was thrown away in case a mistake was made."
- **What:** each food in **Saved and thrown out** has **Correct**: used up or thrown out, the quantity, and what it was worth. The amounts follow at once.
- **Used up or thrown out** is changed in the database while it keeps the food (7 days): the month's count on Home moves from one to the other, in the month it was counted in, on every phone. Only those who may change the inventory see it. Older food: this phone's list only, and the screen says the count on Home stays as it was.
- **A reason still can't be given or taken away afterwards:** food removed without one (a place cleared) stays uncounted.
- **A removal's date is now the server's, and can't change afterwards:** the phone's clock could put it in another month than its count, and a correction would then move a count that isn't its own (found by the risk review).
- **The quantity and the price stay on the phone,** like every price (Spec: no prices in the shared database), and stay over what the database says. A new quantity changes the worth at the same price; a typed price is the worth until it is cleared.

## CI runs only the tests a change can affect (owner request 2026-12-26)
- **Why:** every push ran all three jobs, about 6 minutes, even for a change of Claude's own files. Actions minutes are free, so the gain is waiting time, not money.
- **What:** on a branch, a first job (`changes`, `.github/ci/select.mjs`) compares the whole branch with `main`: no tests when nothing in the app changed
  (documents, `.claude/`, the list of reviewers, the other workflows), no database tests when only files they can't reach changed (screens, `android/`, `e2e/`, and
  `apps/web/src` files that nothing under `supabase/` imports, found again on every run by following the imports, so there is no list to keep). On the last 25 merges:
  12 would have run no tests, 3 no database tests.
- **Whole jobs, not single tests:** the unit tests take about a minute, and some check that the app and the server follow the same rules. Skipping the wrong one could hide a fault.
- **Any doubt runs everything:** a push to `main` (every merge), a run by hand, a branch that can't be compared, an import it can't find, a path only known at run time, or a fault
  in the selection itself. A change to the selection or to `ci.yml` runs everything too.
- **The browser tests in two parts side by side,** of about the same length: the accessibility audit, and the other browser tests. On their first run (#35) they took 3.8 minutes instead of 5.5, and the whole CI 4.5 minutes instead of about 6.
- **The owner's rule "never merge with a skipped check" has one exception** (owner, 2026-12-26): a job that `changes` skipped. Any other skipped job or test still blocks.


## A recipe card full screen (owner request 2026-12-25)
- "I want to be able to click on a recipe card and have it on focus, so all the steps are shown and I can modify it from there."
- **Every recipe card, everything editable** (the owner's choice). A suggestion not saved yet is saved when the change is saved, as adjusted (another meat, a substitute).
- **The full screen keeps running timers in view,** as every screen does.
- **Save never silently keeps another version:** a recipe of the same name saved meanwhile is said, and what was typed stays.

## Lighter reviews of pull requests (owner request 2026-12-27)
- "Is the automatic review per PR too overkill? It feels like it's using all my tokens." The owner chose the plan: one quick reviewer per pull request, deeper ones only for risky files, and a regular review of `main` for the rest. "Build it."
- **Measured before:** since the fifteen reviewers, each review called 6 or 7 Opus reviewers, worth $7.01 to $7.92 at the API's prices on #34, and $1.53 for 3 on #37 (nothing is billed: the owner's plan). Two of ten reviews stopped at the 5-hour limit.
- **Every pull request:** `results` on Sonnet, which also answers for `rules` (`covers`). Security, saved data and food dates on Opus, by their files and fewer words. A new folder calls security, not all 15. On the last 14 merges, 1 to 4 reviewers in place of 3 to 13.
- **Only in a review of `main`:** database, AI, screens, accessibility, texts, speed, tests, code health, going live, Claude's files, rules (`main_only`). `my-review-main` about once a week, `my-big-pass` about every two weeks, both started by the owner.
- **Documents only:** approved without a reviewer, except `DECISIONS.md`, `BACKLOG.md`, `HANDOFF.md`, `SPEC.md`, `SERVICES.md`, `GUIDE.md` and `PRICES.md`, which reviewers and sessions act on. Only `.md` files: a picture or a script under `docs/` is read. `CLAUDE.md`, `.claude/` and the workflows can never be skipped.
- **The label `full-review`:** every reviewer, as before. For risky work.
- **What it gives up:** faults of the other subjects can go live and wait for the next review of `main`; no pictures of the screens on a pull request; Sonnet can miss what Opus would see.
  A skipped document is read by nobody, so a key or a personal detail in it would go public unread (a pushed branch is public anyway): the author rereads it first (`my-ship`).
  A change to the reviewers themselves, lessons included, gets the label `full-review` (`my-ship`): lessons go in a pull request of their own, so app work keeps the lighter review.
- **The rule on `main` doesn't change with this:** the status **Claude approval** is still written, by `main`'s workflow.

## The app writes the approval too (owner's yes 2026-12-27)
- **The owner's words:** "The three steps are done and the other pull request is merged. Yes, put the signed approval in place." They had been told that nothing can be merged while the app doesn't work, once the rule on `main` asks for its status. It is so already since this change, because **Claude approval** waits for the app.
- **What:** on a full approval, the owner's app "Second Look Reviewer" writes a status of its own, **Second Look approval**, just before **Claude approval**. It is `signed_status` in `claude-review.yml`; the work is done in claude-tools, where it is off for the other projects.
- **It says the same as Claude approval:** being read, approved (also documents only), changes requested or no answer.
- **If the app can't write it,** **Claude approval** says so and nothing is approved; it is tried again by itself, and the reviewers' approvals are kept.
- **To repair the app:** its right "Commit statuses: Read and write" ([permissions](https://github.com/settings/apps/second-look-reviewer/permissions)) and its key, the secret `REVIEWER_APP_PRIVATE_KEY`. If nothing can be merged meanwhile, the owner's way out is the one of "A required reviewer for pull requests" (the reviewer itself breaks).
- **The rule on `main` asks for it (changed by the owner, 2026-12-27):** **Second Look approval**, from that app only, in place of **Claude approval**. A status of that name written by anything else doesn't count. The first approval signed by the app was on #46.
- **The same rule also asks for the code scan (CodeQL):** no error, and no security alert of high severity or more. Seen there on 2026-12-27, not made by a session.

## Time away (owner request 2026-12-30)
- "Add a feature … to say that you are leaving for a certain duration, like couple of days, so that the app can suggest you what you should put in the freezer or eat before you leave. You should be able to plan these leaves ahead of time."
- **Planned in More → Time away:** the day of leaving and the number of days (1 to 60, "back on" is shown), up to 10 at once. One already over is forgotten by itself.
- **Kept on this phone only,** per household, like the prices: no database change, it works offline, and it is cleared with the household's other data on this phone (sign-out, leaving). Other members don't see it; sharing it would need a table. It is in Export data.
- **Home, from 7 days before leaving to the day itself:** the food out of the freezer whose date comes before the day back (still good that day: it can be eaten then), the first to go bad first. Food past its date, maybe spoiled or with no date is left to the usual alerts: freezing doesn't make it good again.
- **Freeze or eat:** to freeze when the shelf-life table gives the food a time in the freezer, or, for a food it doesn't know, when it is meat, fish, bread or leftovers. What FoodKeeper doesn't advise freezing (eggs in the shell, sour cream, plant drinks…) and unknown dairy, produce and the rest are to eat, with **Recipes with this food** (as from an alert). **Freeze** moves the food like the leftovers' Freeze, with Undo; the "recipes and list" level sees the lists without the button.

## 2026-12-30 (in-depth review)

- **Meat or fish in bread or with cheese keeps like the meat,** wherever it stands in the name: "croissant jambon fromage", "pork buns", "lobster roll" (`ingredientIn`, `shelfLife.ts`). Not dry or canned products ("chips saveur bacon") and not the bread for a burger ("chicken burger buns"). Such food is filed with the meat, in the fridge (`guessCategory`).
- **Raw meat sold for a dish is the raw meat:** "viande à tourtière", "mélange à pain de viande" and "meatloaf mix" are ground meat (Health Canada), "cubes à ragoût" and "stew meat" raw beef; "saucisses de porc" and the other French "saucisse(s) de …" are raw sausage. Variety meats (tongue, heart, kidneys, gizzards) take FoodKeeper's "Variety meats", 1 day.
- **Cooked grain dishes and eggs out of the shell** take FoodKeeper's own entries: fried rice, rice and quinoa salads 4 days (cooked rice), egg whites and yolks 2 days, deviled eggs and egg muffins 3 days, liquid eggs 7 days. Homemade stock and "crème de <légume>" soups are soup.
- **An opened can moved to the fridge keeps counting from the day it was opened** (`openedDays`): the fridge time once opened that the pantry already advised, never later than before.
- **The leftovers key says nothing once the food is filed elsewhere:** moved out of the Leftovers category, a food keeps its own time, not the week.
- **A generated recipe's clean-up day only moves later** (`setPlannedUntil`), and never comes back to a recipe kept or edited since: this phone's copy may be old.
- **Changes to a household's members wait for each other:** leaving, removing and joining take the lock `set_member_role` already takes. Two people leaving at the same moment had left a household with no owner, or empty for good.
- **The shopping list's limit counts removed lines too** (5000 in all, beside the 300 on the list), as the inventory's does.
- **Someone in no household fills at most 20 lines an hour of the error log,** so the members' crash reports still get in.
- **The inventory search matches from the start of a word** ("oeuf" no longer finds "Bœuf"); "berries" still finds "Strawberry".
- **Food already past its date keeps that date when it is moved** (owner, 2026-12-31): from the fridge or the pantry to any place. Moving it no longer makes it good again. Opened food put in the freezer keeps its days left, as decided on 2026-12-23.

## 2026-12-31 (the number of items on a receipt, owner request)

- **What is counted:** every article bought, as the receipt's own count does: a line "(2)" or "2 @" is 2, food sold by weight is 1, and articles that aren't food count too. Discounts, "Prix multiple", points, deposits (consigne) and taxes are not items. The owner's Metro receipt prints "Nb d'items: 67" and has 67 such articles.
- **Who counts:** the AI gives `units` per food line, `other_lines` for what isn't food (a few plain words and a count; the old rule "never copy anything from a line that isn't food" became "…that isn't an article bought") and `receipt_count`, read and never counted by itself. The app adds them up, so a receipt in parts counts a line where they overlap once (the same rule as the list). Non-food lines are only shown, never saved.
- **Look again** on a receipt adds the food it finds to the count, but its answer has no lines that aren't food, which were already read.
- **Not changed:** photos are still sent at 1280 px. A long receipt in one photo may be too small to read all its lines; photographing it in parts (the app's tip) keeps it readable.
- **"Share the app" codes only from a household started with a code** (owner, 2027-01-01). Someone already in a household may still start another one without a code, but that household gives no "Share the app" code, even to its owner: otherwise any member or guest could hand out codes, which is for owners and managers. Households from before count as started with a code (`households.started_with_code`).


## Cooking temperatures in °C or °F (owner request 2027-01-01)
- "I want to be able to choose between Fahrenheit and celcius for the cooking"
- **More → Language, color and units → Cooking temperatures:** Celsius or Fahrenheit. Until chosen, it follows the units: metric gives °C, so a metric person who doesn't choose sees what they saw before, except that a recipe with a temperature written with no unit now keeps all its temperatures as written (see below) and Chef Popote's tip and answers follow too. **Imperial gives °F, and that is a change:** until now a person with Imperial units saw every recipe as written, so the AI's recipes (written in °C) showed °C; they now show °F, with the **Original units** switch, the safety note puts °F first and the reheat note says 165 °F. Someone who wants °C chooses it.
- **Kept on this phone only,** like the color: no database change, it can be chosen offline, and it is how this person reads a recipe, not the household's. Not in Export data (a display choice, like the color).
- **What follows it:** the recipe card's steps and Chef Popote's tip, what Chef Popote changed for "Which meat?", cooking mode, Chef Popote's answers about a recipe, the food-safety note ("Health Canada recommends 160 °F (71 °C)", the chosen unit first) and the leftovers' reheat note. The AI still writes °C (Health Canada's temperatures are in °C): only what is shown changes, the saved recipe stays as written, and **Original units** still shows it as written. The household's own note stays in their words, and so does the edit form, which shows the recipe as written.
- **Amounts and temperatures are separate:** metric amounts with °F, or cups with °C, are both possible. The switch says what it gives: "In metric" when amounts change, else "In °F" or "In °C".
- **Amounts don't follow the temperature choice:** an ingredient's amount goes to the household's shopping list, where a line already to buy is known by its exact text. The card, the week plan and every phone must give the same text, so an amount like "250 mL (110 °F)" keeps the rule of the units alone (found by the review of the pull request).
- **°C to °F:** to the exact degree (63 °C is 145 °F, 74 °C is 165 °F, a syrup at 114 °C is 237 °F, jam at 104 °C is 219 °F), except from 135 °C in a step (a line) about an oven or an air fryer (oven, bake, roast, broil, preheat; au four, enfourner, préchauffer, rôtir, gratiner), rounded to the nearest 25 °F as American ovens are set (180 °C is 350 °F, 220 °C is 425 °F). Below 135 °C it is a thermometer's (jam, syrup, candy), even in an oven step, and "baking dish" or the English "four" don't make a step about an oven.
- **What is read as a temperature:** below 100, only with ° or "degrees" ("20 C" is left alone); "Celsius" and "Fahrenheit" written out too. Ranges with -, –, /, to, à, or, ou, and, et ("entre 40 et 45 °C" is "entre 104 et 113 °F"), the low end with one to three digits. In French, "1 h 45 à 180 °C" is 45 minutes at 180 °C, not a range (the timer stays 1 h 45), however the hour is written ("1H45", "1 heure et 45", "1 h. 45", "1:45"); a first number with no ° under 100 and far below the second is not a range either ("45 à 180 °C": only 180 changes), while two oven temperatures are both converted ("from 500 °F to 325 °F", "de 240 à 150 °C"). Left as written: a temperature that already gives the other unit in brackets or after a slash ("180°/350°F"), and a freezer's below zero ("-18 °C", "moins 18 °C").
- **A temperature with no unit leaves the recipe's temperatures as written,** all the steps together: in "220 °C, puis baisser à 180°" (or "à 180 durant 1 h") the 180° is in °C, and next to 425 °F it would read as 180 °F, an oven about 100 °C too cool. What counts as a temperature with no unit: "180°" or "180 degrés" from 100 (up to 550 for °F); "74°" or "90°" in a line about an oven or the inside of the meat; towards °F, any whole number from 100 to 550 that nothing after it shows to be something else: a unit of amount, length, time or power, or a range ending with one whose second number has three digits ("baisser à 180 durant 1 h", "then 180 for 1 h", "180 in the oven", "180 s’il brunit", "180 - 45 min", "180 - 120 min", "200 °C/180 fan" count; "à 250 mL", "120 minutes", "100 to 120 minutes", "454 g", "1000 mL" don't). The household's note is never converted, but a temperature with no unit in it keeps the steps as written too. Towards °C only a number with ° or "degrees" counts: a °F oven left beside °C reads as too hot, not too cool, and "makes 100" would otherwise keep a recipe in °F. Whether "74°" is about heat is decided over the whole recipe (the oven is often in another step). The steps and Chef Popote's tip are checked together. An angle ("rotate the pan 180°", "tailler à 45°") doesn't count, but "turn the oven down to 180°", "chaleur tournante à 180°", "rotate the chicken and reduce to 180°", "rotate it, then 180°" and "rotate it; 180°" (any punctuation ends an angle) do. A false alarm only leaves the recipe as written, which is safe. This holds for °F to °C too ("400 °F, then 350°"), where the card used to convert only the first.
- **Chef Popote's answer** is shown as written when the question is about a unit ("my oven is in Fahrenheit") or the answer gives both units: the other unit is then what was asked for. **Original units** shows the tip as written too.
