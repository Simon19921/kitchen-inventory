# Progress

> **Owner checks:** since 2026-12-21 the checks still worth doing are all in one list,
> [`docs/PHONE-TESTS.md`](PHONE-TESTS.md). The "Owner checks" below are the history of what each change
> asked for; their open boxes are not ticked here any more.

## Everything at a glance

One line per milestone and request, oldest first; the sections below have the details.

| Milestone | What | State |
| --- | --- | --- |
| M0 | App shell, theme, bottom navigation, install, CI, hosting | Done |
| M1 | Email sign-in, households, invite links, share the app, install guide, security rules | Built and deployed; waiting for the owner's phone test |
| M2 | Inventory (add, edit, move, remove, filter, search), real-time sync, Settings, offline reading | Built; two-browser sync test passes (under 1 s). Waiting for the owner's two-phone test |
| M3 | Add food by photo (fridge, freezer, pantry) or by typing a sentence, with a review before saving | Merged and deployed 2026-12-18. AI eval: typed updates 100% (target 90%); photos 85% right (target 80%), 74% of the food found. Waiting for the owner's phone test |
| M3b | Sign-up by invitation only: a new account needs an invitation code to start or join a household | Merged and deployed with M3 (2026-12-18). Waiting for the owner's phone test |
| M4 | Estimated expiry dates and a morning notification before food expires (Web Push) | Done 2026-12-18: a test alert reached the owner's Android phone |
| Owner request | Join with the invitation code alone (no email), add an email later (optional) | Merged and deployed 2026-12-18. Phone test in `docs/BACKLOG.md` (not urgent) |
| M5 | Recipes: suggestions for the next meal, filters, ready-made prompts, chat, Choose ingredients, Don't suggest again, add missing to a basic shared shopping list | Live since 2026-12-18 (merged with M6–M9); owner phone check pending. AI eval: recipes 100% (target 90%). In-app site search off: no free Google Search for this project (decision pending) |
| M6 | Grocery mode (photo of groceries tops up the inventory, fridge or freezer question) and **I made it** on recipes (takes the ingredients out after a review) | Live since 2026-12-18; owner phone check pending. A real groceries photo test waits for photos (`docs/BACKLOG.md`) |
| M7 | Favorites and saved recipes, "Did you like it?", three suggestion sections, substitutes, recipes from a shared link, shopping list by aisle | Live since 2026-12-18; owner phone check pending. AI eval: recipes 26/26 (100%) with links and sections. Allrecipes pages can't be read (decision pending) |
| M8 | Price Check: prices typed by hand (no store allows reading its prices), best price per item, cheapest store, saving from splitting; More → Stores | Live since 2026-12-18; owner phone check pending |
| M9 | Hardening: privacy notice, Export data, delete household data, crash screen, cost check (GitHub Actions minutes), all browser tests | Live since 2026-12-18. Done only after the owner's phone check of the MVP criteria and a French read-through |
| M10 | iPhone and later options. Started: seasonal and holiday recipes; one person in several households; photo zoom; icon in the chosen color | Seasonal recipes live since 2026-12-18. Found one? box, Valentine's Day, Saint-Jean and Halloween, several households, the photo zoom on questions, the app icon in the chosen color, the household's language for food names and 20 photos per scan live since 2026-12-18. Member levels, settings in sections, online prices, the everyday helpers (servings, cooking mode, running low, This month, regulars, list ticked after groceries), recipe ingredients in the household's language and translating saved names live since 2026-12-18 (owner phone checks pending: `docs/PHONE-TESTS.md`). Recipe filters like recipe sites (cuisine, main ingredient, kind of dish, equipment, meatless), read steps aloud and “at most 1 thing to buy” live since 2026-12-21 (`docs/PHONE-TESTS.md` R11–R12). Chef Popote (a tip on each recipe, Ask Chef Popote) and the share of food eaten on Home live since 2026-12-21 (R13, H11). Chef Popote's pick on Home and signed alerts live since 2026-12-22 (W3, A3). Help and feedback live since 2026-12-22 (D3); crash reports from the Android app come with its next build (N3). Other M10 items: owner's choice (`docs/PLANS-M10.md`) |
| Review | Whole-app review (tests for every part, fixes, daily clean-up of removed items after 7 days, architecture guide) | Merged and deployed 2026-12-18 |
| Owner request | Member levels (Owner, Manager, Member, Recipes and list) and a name per household, in More → Household | Live since 2026-12-18 |
| Owner request | Settings (More) in sections: a short menu of 7 sections, each showing what is set, opening its own page | Live since 2026-12-18 |
| Owner request | Price Check online prices: chain prices from GroceryPulse (free) for about 95 common foods, by city; typed prices still win | Live since 2026-12-18 |
| Owner ideas | Servings, cooking mode, running low, used up or thrown out with a monthly count on Home, regulars, list ticked off after a groceries photo | Live since 2026-12-18 |
| Owner requests | Scan a grocery receipt (items and prices), scan a barcode (Open Food Facts), weekly encrypted backup, error log (codes only), Cloudflare Workers AI when Gemini is busy | Live since 2026-12-18 (branch `m10-more`). First backup and error log runs green. Owner phone checks: `docs/PROGRESS.md` |
| Full review (2026-12-19) | Week plan (plan saved recipes for 7 days, missing items to the list at once), share the list as text, roomier Scan, List and Price Check screens, fixes for two phones editing at once and long sleeps | Live since 2026-12-19 (branch `ui-polish`). Owner phone checks: `docs/PROGRESS.md` |
| Phone feedback (2026-12-19) | Photo review: AI certainty and a check under 80%, photo kept while typing, name selected on Edit, change a photo's place, one jar in two photos counted once, Next to check. Inventory grouped by type, French units. Recipes: folded filters and ideas, Just suggestions, More suggestions, Clear filters. Usual portions per household | Live since 2026-12-19 (branch `review-photo`). Owner phone checks: `docs/PROGRESS.md` |
| Night work (2026-12-19) | Recipes open on supper; Paste the copied link; cooking mode on one page with ticks and step timers | Live since 2026-12-19 |
| Add a recipe (2026-12-19) | A recipe's pasted or shared text, or a photo of one, becomes a card; a link saved already opens without AI | Live since 2026-12-19 |
| Week plan generator (2026-12-19) | Plan with the AI: choose days and meals, the AI fills them from the inventory; leftovers for workday lunches; the new recipes leave Saved after their day unless starred | Live since 2026-12-19 |
| Rename check (2026-12-19) | After a food is renamed, the AI suggests the category and amount that fit the new name | Live since 2026-12-19 |
| Home: on the menu today (2026-12-19) | Today's planned meals on Home, checked against the inventory | Live since 2026-12-19 |
| Edit a saved recipe (2026-12-19) | Fix a saved recipe's name, time, servings, ingredients and steps; add a note | Live since 2026-12-19 |
| Food from the freezer (2026-12-19) | Cards mark freezer items with a thawing tip; the AI starts such recipes by thawing; Home: what to take out tonight for tomorrow | Live since 2026-12-19 (recipe eval for prompt r5 after January 1) |
| Meals without a recipe, saved recipes page (2026-12-19) | A fondue or raclette as a name and its items; the Recipes tab links to saved recipes and favorites instead of listing them; search and filters there; a meal for each saved recipe; Starter among the meals | Live since 2026-12-19 |
| Metric or as written (2026-12-19) | Cups, ounces and °F on recipe cards shown in mL, g and °C, with a switch back | Live since 2026-12-19 |
| Improvements (2026-12-19) | The open app updates itself without closing it; Price Check: where to buy each item (shareable), type all prices at one store, best per litre, sale prices dated a week; Android app: offline page, screen kept on in cooking mode | Live since 2026-12-19. Owner phone checks: `docs/PROGRESS.md` |
| A recipe on two pages (2026-12-19) | Up to 3 photos read together as one recipe | Live since 2026-12-19 |
| Android app (2026-12-19) | A free APK around the web app: **Use this recipe** on any page opened inside it, Share → Kitchen, camera and photo picker | Merged 2026-12-19. The APK builds (test build green 2026-12-19); publishing waits for the signing key secrets (`android/README.md`, owner, on a computer); then the install and phone check (`docs/PHONE-TESTS.md` part 11) |
| Owner requests (2026-12-19, afternoon) | Inventory categories fold (kept on the phone, with what to use soon); a food typed by hand gets its category from its name; recipe suggestions checked against the inventory as it is now (the "Riz" report); a search box in Choose ingredients | Live 2026-12-19, the server half of the "Riz" fix included (Deploy Supabase run 50498459465) |
| Leftovers (2026-12-20) | After I made it, **Any leftovers?** adds portions to the fridge or freezer; Home → **Leftovers to eat** (Ate a portion, Freeze); the morning alert warns the day before leftovers’ last day; **These are leftovers** on Add an item | Live since 2026-12-20 |
| Restaurant mode (2026-12-20) | Week plan: a meal out instead of a recipe (optional name); Home: We’re back asks for leftovers | Live since 2026-12-20 |
| No-cooking lunches (2026-12-20) | Recipes: No cooking filter (microwave OK) with Leftovers to reheat first, Lunch with no cooking idea; AI plan: workday lunches with no cooking; Home: leftovers kept for a leftovers lunch | Live since 2026-12-20 |
| Evening reminder (2026-12-20) | “Did you eat anything from the inventory today?” once a day at a chosen time (off by default; More → Expiry alerts, offered once after I made it); **Anything to update?**: type it, pick from the inventory, or nothing; a Home line after the time | Live since 2026-12-20 |
| Price Check sources (2026-12-20) | More → Stores: tick chains (8 chains with prices, no addresses); Provigo, Giant Tiger, Wholesale Club and Voilà online prices; scan a flyer page into sale prices until the flyer ends; price history (usual price, % less, last paid) | Live since 2026-12-20 |
| AI eval fixes (2026-12-20) | First AI eval in the public repo; the eval asks again when Google is busy; Valentine's Day recipes always have chocolate, red fruit, steak or salmon (prompt r7). Recipes 35/35, recipe questions 9/9 | Live since 2026-12-20 |
| Package sizes (2026-12-20) | Photo review: a branded food whose amount the AI estimated or left out shows the sizes it is sold in (Open Food Facts), one tap sets the amount (photo prompt v6: 88% right, 73% found) | Live since 2026-12-20 |
| Flyer scan in the AI eval (2026-12-20) | Made-up flyer pages test the flyer scan's prices, per-kg conversion, multi-buy, last day and list matching (25/25); 3.5 Flash-Lite checked as the next photo model (not ready) | Merged 2026-12-20 (tests and eval only) |
| Tell the app (2026-12-20) | Home: one line for what you ate, threw out or bought (eaten or thrown out is counted in This month); “we ate butter chicken at a restaurant, find a recipe like it and save it” finds and saves one; the signed-in card became the person button at the top | Live since 2026-12-20 |
| Food pictures (2026-12-20) | Each food shows its own 3D picture (milk, eggs, carrots, chicken…, in English or French names) in the inventory, Home, the shopping list and the reviews; each recipe card opens with a picture of the dish | Live since 2026-12-20 |
| Recipe pictures on lists (2026-12-20) | Saved recipes, favorites, the week plan and Home's “On the menu today” show the dish's picture beside each recipe | Live since 2026-12-20 |
| Food pictures on the last lists (2026-12-20) | Choose ingredients, “I made it” and the shopping list's regulars show each food's picture | Live since 2026-12-20 |
| Price Check pictures (2026-12-20) | Each item in Price Check's “Prices by item” shows its picture, as in the mockup | Live since 2026-12-20 |
| Dishes cooked at home (2026-12-21) | “We had a carrot soup for supper with a frozen pizza…”: the pizza comes off, leftovers are added as “Leftovers: …”, and for the soup the app finds recipes (saved ones first), you pick the closest, say how many portions, and fix what is left of each ingredient (the carrots and onions too) | Live since 2026-12-21 |
| GroceryPulse estimates (2026-12-21) | Price Check calls GroceryPulse's prices “city estimates for the chain”, says so under the totals with a link to GroceryPulse.ca, and a shared plan marks them; notes on Metro and Super C updated from GroceryPulse's answer. A missing Super C or Metro price can now be estimated (“≈”) from your own prices at that store compared with another chain's online prices, when at least 3 foods agree | Live since 2026-12-21 |

## M0. Setup and verification — 2026-12-17

**Built**
- Repo with npm workspaces; React 19 + TypeScript + Vite 8 + Tailwind 4 PWA in `apps/web`.
- App shell from the mockup: dark theme tokens, bottom navigation (Home, Recipes, List, More), Home screen with the four tiles, sync status card and an "Expiring Soon" section, and empty-state screens for Inventory, Recipes, Shopping List and Price Check.
- English and French (fr-CA) for every string, with a test that both languages have the same keys.
- Installable PWA: web manifest, app icons (including maskable), service worker that precaches the shell.
- CI (GitHub Actions): lint, typecheck, unit tests, build.
- Free-tier limits recorded in `docs/SERVICES.md`; choices in `docs/DECISIONS.md`.

**Verified here**
- `npm run lint`, `typecheck`, `test` (5 tests) and `build` all pass.
- In Chromium emulating a Pixel 7: Chrome reports no installability errors and no manifest errors; the service worker is active; the app reloads offline from cache; no console errors.

**Deployed:** https://kitchen-inventory.simon-charbonneau.workers.dev/ (Cloudflare Workers static assets, auto-deploys from `main`).

**Owner check (the "Done when" test), passed 2026-12-17**
- [x] The deployed URL opens in Chrome on the Android phone.
- [x] The app installs to the Home Screen and launches full-screen.
- [x] It opens offline, and the French switch works.

**Status: M0 done.**

**Known limits / notes**
- Sync status shows "Not synchronized yet" because sign-in and sync start in M1/M2.
- Gemini free-tier numbers confirmed from the owner's AI Studio project (see `docs/SERVICES.md`): Flash 20/day, Flash-Lite 500/day, Gemma 4 14,400/day. Model fallback plan to settle in M3.
- Supabase account created by the owner (project to be created in M1).

## M1. Auth and household — 2026-12-17

**Built**
- Database (`supabase/migrations/…_households_and_members.sql`): `profiles`, `households`, `household_members`, `invite_codes`; Row-Level Security on every table; `create_household`, `create_invite`, `join_household` functions; a profile is created for every new account.
- Sign-in by email: 6-digit code or link (one email, English and French).
- First run: your name, then create a household or join one with an invite code.
- More tab: household name and members, create/share/replace an invite code, signed-in email, sign out.
- Every Supabase call goes through `services/` interfaces; UI tests use an in-memory fake.
- CI runs the RLS tests against a local Supabase on every push; `deploy-supabase.yml` applies migrations and Auth settings to the hosted project.

**Verified here**
- `npm run test:rls`: 25 tests against a local Supabase. Two accounts see the same household and both members; a third account sees nothing, cannot edit, cannot add itself, cannot reuse, guess or use expired codes; signed-out visitors get nothing. Deliberately breaking one policy made 6 tests fail, so the tests do catch leaks.
- `npm test`: 13 UI tests (sign-in, setup, join errors, invite, sign out, load error, French).
- Browser run (Pixel 7 size) against the local stack: two people signed in with emailed codes, one created a household, the other joined with the code, both saw 2 members; a third was refused; the email link also signs in.

**Added before the phone test (owner request)**
- Invite link (`/join/CODE`) and "Share the app" link (`/join`), both via the phone's share menu, with step-by-step messages in the sender's language.
- Invite banner and code prefill after sign-in; install guide on the sign-in screen and Home (Android and iPhone steps).
- Home shows who is signed in and their household (name, member count); tapping it opens More.
- 19 UI tests; browser run (local stack): an invite link opened on an iPhone-sized French browser, sign-in, code prefilled, joined, both members listed, saved code cleared.

**Owner check**
- [x] Hosted Supabase project created (`ihwebxsskudvqfnteylm`, Canada Central); migrations and Auth settings applied by the Deploy Supabase workflow.
- [x] Brevo connected as Supabase's SMTP; sign in on the phone with the emailed 6-digit code; create the household (owner: "For a single user so far, it works perfectly").
- [ ] Second person signs in and joins with the invite code; both see 2 members.

## M2. Inventory and sync — 2026-12-17

**Built**
- Database (`supabase/migrations/…_inventory_and_settings.sql`): `inventory_items` with Row-Level Security, column-level grants, soft delete, and Realtime; `profiles.units`; `leave_household()` and `remove_member()`.
- Inventory screen: filter chips with counts (All, Fridge, Freezer, Pantry), search, soonest-expiry order, food pictures by category, "Expires in N days" / "Maybe gone bad" labels, Add item button. Add/edit form: name, place (moving = changing it), category, quantity and unit (comma or dot), optional expiry date; remove with confirmation.
- Live sync between the phones of a household, with automatic reconnect and catch-up.
- Real sync status on Home (up to date / synchronizing / offline / failed, last sync time, refresh) and a real Expiring Soon list.
- Offline start from the cached household and inventory (read-only), including after the sign-in token expired.
- Settings on the More tab: rename household, members with remove (owner), invite, leave household, language, units, dietary preference, share the app, sign out.

**Verified here**
- `npm run test:rls`: 45 tests. New: members add, edit, move and soft-delete items; bad values refused; items can't move to another household; no hard delete; an outsider can't read, add, change or remove items, even by id; a live change reaches the other member in under 2 s and **never reaches an outsider's subscription**; units; remove member (owner only); leaving hands ownership over; the last one out deletes everything. Loosening the read rule made 5 tests fail, including the live-sync one.
- `npm test`: 40 UI tests (helpers, add/validate/filter/search/edit/move/remove, live changes, item removed while open, French plurals, sync status, offline start read-only, sign-out clears the cache, settings).
- `e2e/sync.mjs`, two Pixel-size browsers on the local stack: add 184 ms, move 785 ms, remove 181 ms (each includes saving). **Done-when target (under 2 s) met.**
- `e2e/offline.mjs`, production build with service worker: reload with no network and an expired token shows the cached inventory in under 0.1 s, read-only; editing returns online.

**Owner check (the "Done when" test)**
- [ ] On two phones (or a phone and a computer) in the same household: add an item on one, it appears on the other within 2 seconds; move it and remove it the same way.
- [ ] Airplane mode: the installed app opens and shows the inventory; changes are disabled until the connection returns.

**Known limits / notes**
- Expiry dates are typed by hand for now (estimates come in M4). Expiring Soon uses a fixed 3 days until the M4 setting.
- No offline editing (read-only, as planned).
- Receipt scanning: requested by the owner, then put on hold (`docs/BACKLOG.md`).

## M3. Photo and text to inventory — 2026-12-17 (eval passes; merged 2026-12-18; waiting for the owner's phone test)

**Built**
- Edge Functions `analyze-photo` and `parse-text-update` behind `AIProvider` (Gemini with model fallback; a fake provider for tests). They check the caller's sign-in, apply the household's daily limit (30 photo requests, 60 typed changes; table `ai_usage`, function `use_ai_quota`), send the household's inventory so the AI updates items instead of duplicating them, and clean up the answer (unknown ids dropped, questions under 0.6 confidence). Photos and sentences are never stored or logged.
- **Scan** screen (Inventory → Scan): choose Fridge / Freezer / Pantry, camera or gallery, up to 12 photos (sent 4 per request; one per request since 2026-12-18), progress, privacy note.
- **Review** screen: tick/untick each item, edit name, place, amount, unit and category, answer questions (choices, "something else", "not food"), "already in inventory" updates, freezer suggestion for fridge items. Confirm stays disabled until every question is answered. Nothing is saved before Confirm.
- **Type a change** screen: sentence in English or French with examples, proposed add/update/remove/move, pick the right item when several match, unmatched changes shown but not applied, Confirm.
- Clear messages for daily limit, busy AI, AI unavailable and offline, each with "Add an item by hand instead".
- **AI eval** (`ai/`, workflow **AI eval**): 14 typed sentences (7 English, 7 French) with expected changes, golden-photo scoring, model-ID check, batch vs one-photo-per-request comparison.
- Deploy Supabase workflow now also deploys the Edge Functions.

**Verified here**
- `npm test`: 53 app tests (13 new: photos tagged with their place, 4 per request, questions block Confirm, answers and freezer choice saved, edit and untick before saving, matched item updated, AI limit message, French privacy note, typed change with a choice between two items, unmatched change left out, offline) and 35 function/eval tests (Gemini request options and fallback order, JSON clean-up, id checks, questions, sign-in, limits, error codes, scoring rules, app/function constants match).
- CI on a local Supabase: 54 database tests, including the daily limit (counted per household, outsiders refused) and both functions end to end with the fake AI (signed-out refused, limit reached → 429).
- Eval script dry-run against a stand-in API (both typed and photo paths).
- **First real AI eval, 2026-12-17** (GitHub Actions, run 50057794278), typed updates, 14 sentences (7 English, 7 French):
  - Gemini 3.1 Flash-Lite: **14/14 (100%)**.
  - Gemini 3.5 Flash-Lite: 11/11 answers correct; 3 calls got "503 overloaded" from Google. In the app those fall back to 3.1 Flash-Lite.
  - Gemma 4 31B: 0/14 (503 or invalid JSON every time), so it was removed from the defaults.
  - Second run (after the model fixes): 3.1 Flash-Lite 14/14 again; 3.5 Flash-Lite right on all 9 it answered, 503 on 5. So 3.1 Flash-Lite now goes first for typed changes.
  - **Typed-update target (9 of 10) met.** Photos: waiting for the golden photos.
- **While waiting for the golden photos:** code review of the M3 branch; 8 problems fixed (see `docs/DECISIONS.md`, "After the M3 code review"), each with a test. Now 66 app tests and 38 function/eval tests; the database tests include "only the server can give a request back".
- **Browser test** (`e2e/ai.mjs`, new CI job **e2e**, on the built app): phone-size Chromium against a local Supabase with the real Edge Functions and the fake AI. Passed: two photos in one request, each tagged with its place; a sideways 3200×2400 photo sent upright at 960×1280, 15 KB, without camera data; nothing saved before Confirm; Confirm waits for the question; 3 items saved and live-synced to a second screen; "We finished the milk" proposes and removes Milk 2%; review buttons stay above the bottom tabs.
- AI eval after the review fixes (run 50140979964): 3.1 Flash-Lite 14/14 again; 3.5 Flash-Lite 13/14 (the other one a Google 503, no wrong answer).
- **Database update rehearsal (M3 + M3b):** local database rolled back to the live level, filled like the live data (two members, items, used, waiting and expired invites), then the three new migrations applied. Household, members, items and the waiting invite all kept; expired code still refused; invitation-only and the AI daily count work right after.
- `ai/prepare_golden.py` ready for the golden photos (orientation, 1280 px, metadata removed).
- Model IDs checked against the key's model list: all defaults exist except `gemini-3-flash`, which is `gemini-3-flash-preview` (fixed).

- **Golden-photo eval, 2026-12-18** (19 owner photos, 6 cases, 150 expected foods; details and decisions in `docs/DECISIONS.md`, "Golden-photo eval and photo changes"):
  - First runs (4 photos per request, medium resolution): the models were right on 86–93% of what they named but found only 32–49% of the food; the full Flash models often timed out.
  - Scorer fixed (fair pairing) and Right / Found added. One photo per request raised Found to 66% (3.1 Flash-Lite), high resolution to 55%, both together about 62–74%.
  - Changes made (owner approved): one photo per request (4 at a time), high resolution, 3.1 Flash-Lite first, limit of 100 photos a day counted per photo (new migration `20261218010000_ai_quota_per_photo.sql`).
  - **Result with the new settings (run 50194700775): 3.1 Flash-Lite, the app's first model, 85% right ✅ (target 80%) and 74% found**, no timeouts; 3.5 Flash-Lite (used only if 3.1 fails) 78% right, 53% found. Typed updates 14/14 on both. CI green (checks, database tests, browser e2e).
  - Weakest spot: the chest freezer (62% right), where reused yogurt and ice-cream tubs hold sauces and the AI names the label instead of asking.

**Owner check (the "Done when" test)**
- [x] Gemini key added (Supabase function secret and GitHub secret). Supabase token checked: it can read and write Edge Functions.
- [x] AI eval, typed updates ≥ 90% (9 of 10): 100% on Gemini 3.1 Flash-Lite.
- [x] Golden photos sent (19, 2026-12-17); uncertain items answered. AI eval photos ≥ 80% right (pass mark on Right, owner decision 2026-12-18). The owner checked the full list (readable copy: `ai/golden/LIST.md`): good.
- [x] Branch merged (owner approved 2026-12-18). Deploy Supabase run 50197508859 applied the 4 new database updates and deployed both functions; the live app serves the new build.
- [ ] On the phone: scan the fridge, answer the questions, confirm; type "We finished the milk" and confirm. Nothing appears in the inventory before Confirm.

**Known limits / notes**
- Google sometimes answers "503 overloaded"; the app then tries the next model, so an answer can take a few seconds longer.
- No blur or duplicate-photo detection on the phone (see `docs/DECISIONS.md`).
- Expiry dates for scanned items come in M4.

## M3b. Sign-up by invitation only — 2026-12-17 (owner decision; merged and deployed with M3 on 2026-12-18)

**Built**
- Database (`…_invitation_only.sql`): invite codes now have a kind, `join` (household invite, 72 h) or `new_household` ("Share the app", 7 days). `create_household` needs a valid `new_household` code and uses it up; `join_household` accepts only `join` codes. New `create_app_invite` (members, at most 10 waiting per household), `invite_kind` (what a code is for), and `admin_app_invite` for the project owner (SQL editor) when no member can invite.
- Setup screen: one **Invitation code** field (filled in from the link). A household invite shows **Join household**; a "Share the app" code asks for a household name and shows **Create household**; no code shows **You need an invitation** with how to get one.
- **Share the app** now makes a fresh one-time code and puts it in the link and the message.
- Existing households and members are not affected.

**Verified here**
- `npm run test:rls`: 66 tests (16 new for M3b): without a code, no household, no codes, no AI, nothing visible; a "Share the app" code starts one separate household, only once; expired, used and wrong-kind codes refused; a new household invite doesn't cancel waiting app codes; 10 waiting at most; members unaffected; signed-out visitors learn nothing.
- `npm test`: 67 app tests (setup without a code, with an app code, with a household invite; Share the app sends a link with a fresh code).
- Browser tests updated to start households with a code: scan/typed (`e2e/ai.mjs`), two-browser sync (worst 789 ms) and offline start all pass. Screens checked in English and French on a 360 px phone.

**Owner check (after the merge)**
- [ ] More → Share the app: the message has a link with a code; opening it on another phone, signing in and tapping **Create household** works.
- [ ] Signing in with a new email and no code shows **You need an invitation**.

## Security and test review — 2026-12-17 (while waiting for the golden photos; on `m3-ai`, ships with M3)

**Checked**
- No secrets in the code, the git history or the built app. `npm audit`: 0 issues in what reaches the phone; 4 moderate in build-only tools (workbox's file matching), where the only "fix" is a downgrade, so left as is.
- Every database table has Row-Level Security; signed-out visitors can't read, write or call anything.
- The live site sent no security headers.

**Fixed or added**
- **Security headers** for the hosted app (`_headers`, written at build time for the build's Supabase project): the browser may only talk to the app itself and its Supabase project, the app can't be framed by another site, and file types are not guessed. They go live with the merge.
- **Database guard test** (`supabase/tests/security.test.ts`): every table has Row-Level Security; signed-out visitors have no access; signed-in users can call only the listed functions and write only where listed; privileged functions have a fixed search path. A future migration that forgets a rule fails the tests.
- **Error messages:** a database error with "invalid" in it no longer shows "wrong sign-in code"; Supabase's email rate-limit code is recognized.
- **Setup screen:** a code check that failed for lack of connection offers **Try again**.
- **Typed changes:** a change that can't be applied (units that don't add up, no amount, no place, item already gone) is now shown greyed out with the reason and left out of the count, instead of being silently skipped. "Update" with no amount no longer erases the stored amount. Two additions to the same item in one sentence both count (1 L + 2 L + 500 mL gives 3.5 L).
- **Photos:** an existing item is updated by one detected item at most (the others are added), in the function and in the app. **Put it in the freezer** now matches the item in the freezer (or adds a new one) instead of moving the fridge item.
- **AI daily count:** if the household's inventory can't be read, the request is given back.
- **Share the app:** closing the share sheet deletes the unused code, so it never counts toward the 10 waiting. If the phone refuses the share sheet, the message is copied instead; if that fails too, the app says so.

**Verified here**
- `npm test`: 92 app tests and 40 function/eval tests. `npm run test:rls`: 72 database tests (plus 5 that run only in CI).
- Browser tests on the built app with the security headers on: scan and typed flow (`e2e/ai.mjs`, also checks that sending data to another site is blocked and that the app itself breaks no rule), two-browser sync (worst 799 ms), offline start. All passed.
- Code coverage: about 77% of the app's lines and 82% of the functions' lines; the rest is covered by the database and browser tests.

**Accessibility and Lighthouse check (same day; the full accessibility pass stays in M9)**
- Automated accessibility check (axe-core, WCAG 2.1 A and AA plus best practices) on every screen built so far, in English and French, at phone size: sign-in, code entry, setup with and without a code, Home, Inventory (empty and with items), item form, Scan, Review (also while editing), Type a change, More, and the placeholder pages. It found 4 problems, now fixed:
  - The signed-out screens (sign-in, setup, loading) had no main region for screen readers to jump to.
  - Two controls were read aloud differently from what they show, which breaks voice control ("tap Done"): the Home "who is signed in" card, and the review's **Done** button, which was announced as "Edit".
  - Rows that are left out (unticked, or a typed change that can't be applied) were faded so much that their warning text fell below the minimum contrast. Now only the icon fades and the line is struck through in the normal grey.
- After the fixes, both languages: 0 problems.
- The axe check is now permanent (`e2e/a11y.mjs`, `npm run test:a11y`, CI job **e2e**): 34 screen checks (17 screens × 2 languages) pass; putting one old problem back made it fail with the rule and the element named.
- Lighthouse on the built app: Performance 100, Accessibility 100, Best Practices 100, Search 91 → added `robots.txt`, asking search engines not to index this private, invitation-only app.

## Owner addition (during M3): accent color — 2026-12-17

**Built:** Settings → Preferences → **Color**: 8 preset colors or any color from the phone's picker, applied at once to the whole app and remembered on the phone. Custom colors that would be hard to read on the dark background are lightened a little (the screen says so).

**Verified here:** 6 new tests (every preset readable, text on buttons readable, dark custom color lightened, saved value restored and checked, French labels); in a Pixel-size browser on the local stack, purple and teal recolor Settings and Home, the choice survives a reload, and a navy pick is lightened to a readable blue.

**Owner check**
- [ ] On the phone: More → Color, pick a color; the buttons, tabs and icons change, and the color is still there after closing and reopening the app.

**App icon (owner request, same day):** the installed app's icon now follows the chosen color (8 icon sets; custom colors use the closest). Verified: 4 new tests (icon files exist for every color, links switch, closest color, tab icon matches the main icon); in Chromium, a purple choice makes the browser read `manifest-purple.webmanifest` with purple icons and no installability errors.

**App icon changed to white (owner request, same day):** the per-color icons were removed; the icon is now a white hat on the dark background for everyone (`public/favicon.svg`, icons regenerated). A test checks that choosing a color no longer changes the icon or manifest links.
- [ ] On the Android phone: the Home Screen icon becomes the white hat (Chrome checks about once a day; accept "update the app icon" if asked).

## Owner additions after M3: photo tips, prompt v2, clear a place — 2026-12-18 (merged and deployed 2026-12-18)

**Built**
- Scan screen: a short **Tips for good photos** list (one shelf per photo, labels toward the camera, good light, pick the place before each photo).
- Photo prompt **v2**: shelf by shelf, small items too, names only from readable labels, asks about reused tubs and jars, reads handwritten labels.
- Inventory: **Clear the fridge / freezer / pantry** with a strong confirmation (type the place's name), then Undo or Scan now. See `docs/DECISIONS.md`.
- Plan: ready-made recipe prompts and saved suggestions added to M5 (Spec section 5, feature 6).

**Verified here**
- AI eval of prompt v2 (run 50200063247): 3.1 Flash-Lite **82% right ✅, 76% found** (v1: 85% / 74%; a few points move between runs). It now asks about more containers; the chest freezer went from 62% to 75% right. 3.5 Flash-Lite 80% right, 23% found (two cases failed with 503 from Google). Typed updates 14/14 on both. Kept v2.
- 100 app tests (6 new for clearing: only on one place, locked until the name is typed, cancel, undo, French without accents, connection lost, hidden offline), 43 function tests, 75 database tests (2 new), lint and types; accessibility audit clean in English and French, including the clear confirmation and the Undo panel.

**Owner checks (live now)**
- [ ] Scan screen shows the photo tips.
- [ ] Inventory → Freezer → **Clear the freezer…**: the button stays locked until you type "Freezer" (or "Congélateur" in French); after clearing, **Undo** brings everything back. The other phone sees both changes.

## M4: Expiry and notifications — merged and deployed 2026-12-18

**Built**
- **Estimated expiry dates** for food added by hand, by photo or by typing, from a shelf-life table (USDA FoodKeeper, Health Canada for meat, fish and leftovers, a default per category for the rest). The item form says how long the food keeps ("Keeps about 1 week in the fridge") and whether the date is the app's estimate. Moving an item re-estimates its date; a date a person picked is never changed. Past the date: **Maybe gone bad** (as before).
- **Morning alerts (Web Push):** one notification per person, at their chosen time (default 8:00, their phone's time zone), listing the household's food expiring from today to N days ahead (default 2). Tapping it opens the **alert screen** (bell, "Milk is expiring soon! Expires tomorrow", **View item** / **View all**, **Dismiss**).
- **Asking at a sensible moment:** a card on the Inventory once there is food with a date (**Turn on alerts** / **Not now**). **More → Expiry alerts:** on/off for this phone, morning time, days before, **Send a test now**, and clear steps when notifications are blocked, unsupported, or on an iPhone outside the installed app.
- Server: the `send-expiry-push` function, an hourly Supabase Cron job, push addresses with Row-Level Security; push keys and the job's secret made automatically and kept in Supabase Vault (no secret for the owner to add). Design: `docs/DECISIONS.md`.

**Verified here**
- 133 app tests (33 new: alerts in Settings, the Inventory card, sign-out, the alert screen in English and French, estimates in the item form, the shelf-life table), 56 function tests (13 new: request handling, who gets what, phones that are gone, notification texts in both languages), 96 database tests (including 16 new alert tests: push addresses are private and capped, settings limits, server-only functions, the morning window in the person's time zone, once a day, own household only).
- In CI, in Supabase's own edge runtime: the function makes the push keys, sends a test (encryption and a request to Google's push service), refuses wrong secrets, and the Cron job's database call reaches the function (HTTP 200).
- `web-push` checked under Deno 2.9: a notification it encrypts decrypts back correctly, and Google's push service answers a made-up phone with 410 ("gone"), which the function handles.
- Accessibility audit: 44 screen checks (22 screens × 2 languages) with no problems, now including the alerts card, the alert screen (one item and several) and Settings with alerts on. Screenshots checked at phone size in both languages. Lint and type checks clean; CI green (run 50207381177).
- Not possible here: a real notification on a phone (only the owner can do this).

**Deployed:** migration applied and `send-expiry-push` deployed (Deploy Supabase run 50208505970); CI on main green (run 50208505964); the live app serves the alerts card and the service worker loads `push-handler.js`.

**First phone try (2026-12-18):** turning alerts on failed with "No connection" on working Wi-Fi. Fixed how errors are reported (branch `m4-alert-errors`, merged and deployed the same day): the function now always answers with its CORS headers and logs the error, and the app tells a phone push-service failure from a server failure, with a "Details" line. The next try showed `server_error` on the test send: the function read the phones table directly, which the hosted project does not allow without a grant (branch `m4-push-access`, merged the same day).

**Done when — passed 2026-12-18:** after that fix, **Send a test now** brought a notification to the owner's Android phone.

**Owner checks (live now; Android phone, installed app)**
- [ ] Add "Milk" in the fridge without a date: it gets a date about a week ahead and the form says it was estimated.
- [ ] Inventory: the **Get a heads-up before food goes bad?** card shows; **Turn on alerts** and allow notifications.
- [x] More → Expiry alerts → **Send a test now**: a notification arrives within seconds; tapping it opens the alert screen. **This is the M4 "done when" test** (passed 2026-12-18, owner).
- [ ] Set an item's date to tomorrow: the next morning at the chosen time, one notification lists it.

## Owner request: join with the invitation code alone — 2026-12-18 (merged and deployed 2026-12-18; phone test moved to the backlog, not urgent)

Asked after the second member joined: "Receive the invitation with the code / download the app / add the code". Owner's choice: the code is the sign-in, with an optional email.

**What changed**
- First screen: **Have an invitation code?** (type the code, Continue) above **Already have an account?** (email, as before). From an invite link, one card: install first, then **Continue with my invitation** (or **Continue here without installing** in a browser tab).
- Continue makes a guest account (Supabase anonymous sign-in), then the usual setup screen with the code filled in. The name is now required there and starts empty for guests.
- More → Account for a guest: **Add your email (optional)** with a 6-digit code (new bilingual email); signing out asks first. Email accounts look the same as before.
- New share messages (invite and Share the app): install, Continue with my invitation, name, Join/Create. No email mentioned.
- Database: guests who never joined a household are deleted after 2 days (daily job).
- **Security fix found while testing:** email confirmations were off, which let Supabase apply an email change without a code. Now on; email sign-in still works the same way.

**Checks:** 146 app tests (11 new), 57 function tests, 98 database tests (8 new for guests, adding an email, and the cleanup), lint and types. Accessibility clean in English and French on every screen, including 6 new ones (code error, invite card, guest setup, guest account, sign-out warning, add-email code, email added). Two-browser sync and offline scripts still pass.

**Deployed:** CI and Deploy Supabase green on main (runs 50216304619 and 50216304557): the guest-cleanup migration applied; anonymous sign-ins, email confirmations and the add-email template pushed to the hosted project. The live app shows the new screens.

**Owner checks (live app)**
- [ ] Share the invite (or Share the app) to a second phone. On it: open the link, install, open the app, tap **Continue with my invitation**, type a name, **Join household**. No email is asked.
- [ ] On that phone, More → Account → add an email, type the code from the email: it then says "Signed in as …".
- [ ] Sign out on that phone and sign in again with that email: the household is still there.

## M5. Recipes: suggestions, filters and chat — built 2026-12-18 on branch `m5-recipes` (merged and deployed 2026-12-18 with M6–M9, owner's OK)

**Built**
- **Recipes tab:** opens on ideas for the next meal by the phone's clock (breakfast, lunch, supper, then a snack after 20:00), closest-to-expiry food first. Meal, time (under 20 or 45 min) and difficulty filters; the filters narrow what is shown and ask again only when fewer than 2 are left.
- Ideas are **kept for the day and shared by the household**: reopening the tab, or the other member opening it, makes no AI request. **New ideas** and pull-down make new ones; they are also redone when the inventory changes a lot.
- **Quick ideas** buttons (expiring soon, quick, freezer, leftovers) and the **chat** ("I want a recipe with the leftover chicken"), in English or French.
- **Choose ingredients:** tick items, then **Search the web** (a Google search in the browser, with the meal word in your language and the site if chosen) or **Suggest with the AI**.
- **Recipe cards:** time, difficulty, servings, have / missing / basics, steps, **Add N missing items to the list**, **Don't suggest again** with Undo.
- **"From <site>" requests:** built with Google Search and real sources checked against Google's results, but **off**: Google offers no free search to this project (see below). They open the same search in the browser instead.
- **Shopping list (basic):** shared and live on both phones, add with an amount, tick, remove, remove ticked, read-only offline.
- **More:** Recipe sites (4 to start, editable, shared) and Hidden recipes.
- Database: recipe sites, hidden recipes, kept suggestions, shopping list, recipe limit (40 a day per household) and web-search counts, all with Row-Level Security.

**Found while testing: no free Google Search for this project.** Gemini 2.5 (the only free models with search) answers "no longer available to new users", and Gemini 3 and newer have a free search quota of 0. The app has no search model until the owner decides (choices in `docs/DECISIONS.md`).

**Verified here**
- 173 app tests (27 new for Recipes, the list and the More cards, including French), 100 function and eval-scoring tests, 111 database tests (new: sites, hidden recipes, kept suggestions, shopping list, limits) plus the function's edge-runtime tests in CI. Lint and types clean.
- Accessibility: no problems on any screen in English and French, new screens included (Recipes, hidden with Undo, Choose ingredients, a recipe from a site with Google's suggestions, the list). Screens looked at on a phone size in French; filters made compact so the first recipe shows on the first screen.
- **AI eval, recipes: 20 of 20 (100%, target 90%)** on Gemini 3.1 Flash-Lite (run 50224831102): the three Spec prompts, suggestions for breakfast and supper, each ready-made prompt in English and French, the time and difficulty filters, a hidden recipe, chosen ingredients, and "from Ricardo" / "de Trois fois par jour" opening the browser search. Typed updates 100% and photos 85% right in the same week's run (50222291005).
- The Search Suggestions frame's own security headers checked with Cloudflare's local server and in a browser; the e2e test now applies `_headers` per path like Cloudflare.
- CI green on the branch.

**Owner checks (after merging; Android phone, installed app)**
- [ ] Open **Recipes**: ideas for the right meal show without typing. Close and reopen: the same ideas, with "Kept from earlier today".
- [ ] Tap **Under 20 min** and **Easy**: only matching recipes show.
- [ ] Tap a **Quick ideas** button, then ask something in the chat, in French.
- [ ] Type "a lunch recipe from Ricardo": the browser search on ricardocuisine.com opens from the button.
- [ ] **Choose ingredients:** tick two items, **Search the web** opens Google with those items.
- [ ] On a card, **Add … missing items to the list**: they appear in **List** on both phones.
- [ ] **Don't suggest again** on a card; it shows under More → Hidden recipes; **Suggest again** brings it back.
- [ ] More → Recipe sites: add a site (name and address), then remove it.

## M6. Grocery mode and "I made it" — built 2026-12-18 on branch `m6-grocery`, stacked on `m5-recipes` (merged and deployed 2026-12-18)

**Built**
- **Groceries photos.** The scan screen has a fourth choice, **Groceries**, next to Fridge, Freezer and Pantry (the List tab also links to it: "Back from the store? Scan your groceries"). The AI puts each item where it belongs (fridge, freezer, pantry) and recognizes food you already have **in any place**.
- **Review of what was bought:** food you already have is **topped up**, in the unit you store it in ("Adds to Milk 2% (1 L): 3 L after saving"). When the units don't add up (eggs counted vs eggs in kg), it is saved as its own item and the review says so. Bought food that keeps well frozen asks **Fridge or freezer?**. Moving an item to the other place tops up the food there instead. Nothing is saved before **Confirm**. A topped-up item keeps its older expiry date, so the alert follows the oldest food.
- **I made it** on every recipe card: lists the inventory items the recipe used, with what would be left, worked out from the recipe ("500 g" off 1 kg; cups and spoons for litres; fractions; "2 eggs"). When the units don't compare (3 cloves of a head of garlic), the app asks what is left. **All used** sets 0, and 0 takes the item out. Untick what you didn't use. Nothing is saved before **Update the inventory**. Then the card offers **Don't suggest again** or **Keep suggesting it**. (The full "Did you like it?" with a star comes with favorites in M7.)
- The groceries rules are added to the AI prompt **only** for groceries photos (prompt v3), so fridge, freezer and pantry scans get the same instructions as before.
- No database change.
- Reviewed with the code-review skill; five problems found and fixed (listed in the commit "M6 review fixes"). Grocery top-ups are computed from the live inventory at Confirm, like typed changes.

**Verified here**
- 190 app tests (new: groceries flow from the List, top-ups and units, two bags of the same food, a count never added to a weight, a renamed bought item topping up the right place, moving bought milk to the freezer, French; I made it with amounts, All used, unticked items, Cancel, a wrong amount, exact amounts, a change made on another phone meanwhile, French), 107 function and eval-scoring tests (groceries matching in any place, a groceries photo through the function, the prompt only for groceries, a misplaced item in the eval score), 111 database tests. Lint and types clean.
- Browser tests: `e2e/ai.mjs` with the stand-in AI passes; accessibility: no problems on any screen in English and French, with the new screens (groceries scan, groceries review, I made it, I made it saved). Screens checked at phone size in French.
- The AI eval can now score groceries photos (where each item should go); no groceries photo yet, see `docs/BACKLOG.md`.
- AI eval run 50228110468 (prompt v3, same wording for fridge, freezer and pantry photos): Gemini 3.1 Flash-Lite had used up its free daily quota after tonight's runs (429 on every request); 3.5 Flash-Lite scored **80% right** on the photo cases that answered (two got Google's 503 "overloaded") and **14/14** typed sentences. No sign of a change; a full re-run after the daily reset is worth doing once the branch is merged.

**Owner checks (after merging; Android phone, installed app)**
- [ ] List → **Back from the store? Scan your groceries**: take a photo of groceries on the counter, labels up. Check the places proposed, the "Adds to …" lines for food you already had, and the **Fridge or freezer?** question; Confirm, then look at the inventory.
- [ ] Recipes → a card → **I made it**: check the amounts left, fix one, tap **All used** on another, **Update the inventory**; check the inventory, then try **Don't suggest again**.
- [ ] The M6 "Done when" with a real groceries photo stays in `docs/BACKLOG.md` until photos exist.

## M7. Shopping list, substitutions, saved and favorite recipes, recipes from a link — built 2026-12-18 on branch `m7-favorites`, stacked on `m6-grocery` (merged and deployed 2026-12-18)

**Built**
- **Save and star recipes.** Every recipe card has a **star** (favorite) and **Save recipe**. Saved recipes are shared by the household (at most 200). **Recipes** shows up to 3 favorites at the top (the ones you have everything for first, "You have everything" or "2 to buy") and **All saved (N)**, which opens the saved list: favorites, then the others, each one opening into its card checked against the inventory as it is now, with **Remove from saved**.
- **Did you like it?** After **I made it** and the inventory update, the card asks **Did you like it?**: **Yes, add to favorites** (or "It's in your favorites."), **Don't suggest again**, or **Skip**.
- **Three sections** once the household has a favorite: the day's suggestions come in one AI request as **From what you have** (3), **You might like these** (2, close to the favorites, in the style of their sites) and **Something new to explore** (2). A favorite is never suggested again (it is pinned already) and hidden recipes stay out.
- **Substitutes:** a missing ingredient can show **Instead: shallot**, and **(you have it)** when the substitute is in the inventory (checked against real items, and again for saved recipes).
- **A recipe from a link.** On Android, **Share → Kitchen Inventory** from the browser opens the app on the page's recipe; on iPhone and computers, **Add a recipe from a link** (Recipes tab and saved list) reads a pasted link. Google reads the page (the app's server never downloads it) and the card shows what you have and what is missing, with **Open the recipe on ricardocuisine.com**, ready to save or star. If the page can't be read, is for subscribers only or has no recipe, the app says so and offers to open it in the browser. Each link counts as one of the household's 40 recipe requests a day.
- **Shopping list by aisle:** fruits and vegetables, dairy and eggs, meat and fish, bakery, pantry, frozen, drinks, other, in a store's order; what is left to buy comes first in each aisle. A line ticked on one phone while the other removed it now disappears instead of coming back.
- Database: one new table, `saved_recipes` (members read and change their household's; only the star can be changed after saving; https links only; 200 at most). New Edge Function `read-recipe-link`. Recipe prompt r2.

**Verified here**
- 213 app tests (new: star and Save, favorites pinned and sorted, the saved list, a recipe from Google Search can't be kept, Did you like it, the link screen shared and pasted, a page that can't be read, retry, sections and their French titles, substitutes, the shopping list by aisle, an item removed on the other phone, a saved recipe removed on the other phone, matching the same food only), 124 function and eval-scoring tests (the link function: sign-in, bad links, the page's recipe matched to the inventory, a page Google didn't read gives no card, limits and refunds; the Gemini URL context call; sections, favorites never repeated, substitutes), 115 database tests (saved recipes for members only, https only, 200 limit; both members editing the list at once lose nothing). Lint and types clean.
- Browser tests: `e2e/ai.mjs` with the stand-in AI passes; accessibility: **no problems on any screen in English and French**, with the new screens (favorite pinned, saved list, a saved recipe open, a shared link, a page that can't be read, not a link, Did you like it). New screens checked at phone size in French.
- **AI eval with the real model** (Gemini 3.1 Flash-Lite): run 50258251304, recipe prompt r2, **26/26 (100%)**, and again after the review fixes (titles sent as data) in run 50261403459: **26/26**, including both section cases (English, French with a hidden recipe) and the link cases. Link runs 50256490055 and 50257333715: a Ricardo page (in English, card asked in French) and a Trois fois par jour page (in French, card asked in English) were read correctly in 5 to 10 s; a page with no recipe gave no card; **Allrecipes refuses Google's page reader** (twice), so its links show "couldn't read the page" with a button to open it (owner question below).

**Owner checks (after merging; Android phone, installed app)**
- [ ] Recipes → star a suggestion, **Save recipe** on another: both appear under **Your favorites** / **All saved**; the other phone sees them.
- [ ] With a favorite, pull down for **New ideas**: the tab shows **You might like these** and **Something new to explore**.
- [ ] In Chrome, open a Ricardo or Trois fois par jour recipe → **Share → Kitchen Inventory**: the app opens on the recipe card with its site and link; star it.
- [ ] **I made it** on a recipe → **Update the inventory** → **Did you like it?** → **Yes, add to favorites**.
- [ ] List: add items from two phones at the same time, tick and remove on both; nothing is lost and the aisles make sense.

## M8. Price comparison — built 2026-12-18 on branch `m8-prices`, stacked on `m7-favorites` (merged and deployed 2026-12-18)

**Research first** (`docs/PRICES.md`): no store has an official price API, and Flipp's is for partners only. Super C and IGA block automated clients outright. Metro's robots rules forbid its search pages, and its terms allow personal, non-commercial use only. Loblaw's price API behind Maxi disallows every robot except Google. Following the owner's choice ("respect each site's rules, otherwise manual price"), **every store uses manual prices**.

**Built**
- **Price Check** (Home tile, and **Compare prices** on the list): each item still to buy, with its price at each store, **Best price** on the lowest, the size and the price per kg, per litre or each, **On sale**, and the day it was typed (marked as maybe out of date after 14 days).
- **Summary:** each store's total and how many items it has no price for, the **cheapest single store** (among stores with a price for every item), the total when each item is bought where it's cheapest, and what splitting the list saves.
- **Prices stay on the phone** where they were typed (browser storage, cleared on sign-out), remembered per store and per item name for 90 days. Nothing about prices goes to the database.
- **More → Stores**: the household's stores, shared, with name, address and website (Metro, Super C, Maxi, IGA to start; at most 10). The nearest Metro's address comes from metro.ca's store locator. The others couldn't be checked from here (their sites block robots), so they are left for the owner.
- **One price source per store behind one interface** (`PriceSource.findProducts`). All four use the manual source today; a store that one day allows reading its prices gets its own source file. Stores are asked in parallel with an 8-second limit, so one failing store never blocks the others.
- Database: one new table, `stores` (members read, add, edit and remove their household's; https websites only; 10 at most; four stores for every household). No prices, no AI, no new Edge Function.

**Verified here**
- 228 app tests (new: reading prices and sizes, unit prices, prices kept per store and item, old prices, a failing or slow store, best price, ties, totals, cheapest store, saving; the Price Check screen with typed prices, typing, changing and removing a price, French amounts, the empty list; More → Stores), 124 function tests, 118 database tests (new: the four stores for a new household, members only, the chain can't be changed, https only, no duplicates, 10 at most). Lint and types clean.
- Browser tests: `e2e/ai.mjs` with the stand-in AI passes; accessibility: **no problems on any screen in English and French**, with Price Check (a price typed, the price form open) and More → Stores. Screens checked at phone size in French.

**Not as planned (flagged to the owner)**
- The plan's "Done when" asks for prices *fetched* from at least three stores. With every store refusing automated reading, it is met with typed prices instead. AI product matching (Plan §7 step 4) isn't needed: the prices are typed against the list's own items.

**Owner checks (after merging; Android phone, installed app)**
- [ ] More → **Stores**: add the addresses of your Super C, Maxi and IGA (Metro is filled in).
- [ ] With about 10 items on the list: **Compare prices**, type prices from three stores' flyers, check the best prices, the cheapest store and the saving.
- [ ] The next day, the same items show the same prices; the other phone has its own prices (they aren't shared).

## M9. Hardening — built 2026-12-18 on branch `m9-hardening`, stacked on `m8-prices` (merged and deployed 2026-12-18; "Done when" needs the owner's phone)

**Built**
- **More → Privacy and your data:** what the app keeps and where (Supabase, Canada), what goes to Google's Gemini (food photos never saved, typed changes, food names, the diet, shared links; free-tier use by Google; no names or emails), what stays on the phone, no ads or tracking, sign-in emails through Brevo. Checked against the code: no names or emails reach the AI functions.
- **Export data (JSON):** household, members' names and roles (no emails or ids), inventory, shopping list, saved and hidden recipes, recipe sites, stores, and the prices typed on that phone. Saved as `kitchen-inventory-YYYY-MM-DD.json`.
- **Delete the household's data** (Spec section 11): owner only, the household's name typed again (checked on the server too), then a second confirmation. The whole household goes (every table cascades); members stay signed in and see the setup screen. New database function `delete_household`.
- **Crash screen:** a screen that crashes shows "Something went wrong" with **Reload** and **Home**; the bottom bar keeps working, and moving to another screen clears it. Nothing is sent anywhere.
- **More screen sections are named** for screen readers (each is a region named by its heading).
- **Cost check** (`docs/SERVICES.md`): every service is on a free plan, $0 a month. The one limit that came close is **GitHub Actions minutes** (private repo: 2,000 a month; about 1,200 used by December 18, mostly by the night's milestones). CI now skips docs-only pushes and cancels outdated runs.
- **Smaller updates:** the libraries (React, Supabase, the rest) are now separate files the phone keeps between app versions, so an update downloads about 87 kB instead of about 245 kB.
- **Review pass over M5–M9:** security review of the whole stack (no problems found); in Price Check, the price form now sits joined to the store row it is for.
- **End-to-end tests at phone size:** all browser suites pass on the local stack: `ai.mjs` (stand-in AI), `a11y.mjs` (every screen, English and French), `offline.mjs` (opens offline, edits paused, back online), `sync.mjs` (two phones: every live change in under 2 s, worst 790 ms).

**Verified here**
- 234 app tests (new: privacy notice in both languages, export content and no emails or ids, the export button, delete with the typed name and confirmation, a member can't delete, the crash screen), 124 function tests, 120 database tests (new: only the owner, only with the right name, everything of the household goes, other households untouched). Lint and types clean. Accessibility: no problems on any screen in English and French.

**Owner checks (the M9 "Done when": the MVP criteria of Spec section 9 on the Android phone)**
- [ ] Two phones see the same inventory change live.
- [ ] A fridge photo → items to correct and save in about a minute.
- [ ] Expiry estimates, "maybe gone bad", and an alert before an item expires.
- [ ] A recipe request gives cards with time, difficulty and missing ingredients; the Recipes tab opens on the next meal's ideas; filters narrow them; the diet is respected.
- [ ] "We finished the chicken" / « on a fini le poulet » proposes the right change.
- [ ] The whole app in French reads naturally (native read-through: note anything odd).
- [ ] More → Privacy and your data → **Export data** saves a file you can open.
- [ ] Only invited people can start or join a household.

## M10. Seasonal and holiday recipes — built 2026-12-18 on branch `m10-seasonal` (merged and deployed 2026-12-18)

**Built**
- **Recipes → Seasons and holidays:** a row of buttons under the quick ideas. The season comes first (from the phone's date), then the Québec holidays happening now (outlined), then the next ones by date: Christmas & Réveillon (Nov 25–Dec 25), New Year's (Dec 26–Jan 1), sugar shack season (March–April), Easter (3 weeks before to Easter Monday), Thanksgiving (2 weeks before the second Monday of October), barbecue (mid-May to Labour Day). Every holiday is offered all year, to plan ahead.
- Each gives four ideas for the chosen meal, built from the inventory with the missing items listed, kept for the day and shared like the other ideas. The time and difficulty filters apply.
- Recipe prompt r3: every suggestion also suits the time of year in Québec.

**Verified here**
- 238 app tests (new: dates of Easter and Thanksgiving, the season, the order on several dates of the year, the buttons and the kept answer), 128 function tests (new: an occasion reaches the AI and is kept for the day apart from the rest; a wrong occasion is refused; every occasion is spelled out). Lint and types clean. Accessibility: no problems on any screen in English and French (new screen: a holiday's recipes). `e2e/ai.mjs` passes.
- AI eval: 3 new cases (Christmas in French, sugar shack breakfast, barbecue supper): at least one title must fit the occasion. Run 50277702150: recipes 27/29 (93%); sugar shack gave plain breakfasts (no maple), and one case hit Google's "busy" answer. The occasion's key ingredient may now be bought; run 50278702095 on those cases: 4/4 (tourtière and festive dishes, maple oatmeal and maple-glazed eggs, BBQ skewers and burgers).

**Owner checks**
- [ ] Recipes → the season and holiday buttons show, the current season first; Christmas & Réveillon gives festive ideas from what you have, in English and French.

## M10 recipe extras — built 2026-12-18 on branch `m10-recipe-extras` (merged and deployed 2026-12-18; owner request of 2026-12-18)

**Built**
- **Found one?** After a recipe search opens in the browser (a site's search, or Choose ingredients → Search the web), Recipes shows "Found one? Share it to the app or paste its link here." with a link box: the pasted link opens Recipe from a link, which reads the page into a card. Close hides it.
- **More holidays:** Valentine's Day (Feb 1–14, ideas for two), Saint-Jean (June 10–24, Québec classics to share outdoors) and Halloween (Oct 15–31), in date order with the others.

**Verified here**
- 240 app tests (new: the box after both kinds of browser search, pasting a link reads it, Close; the new holidays' dates and order), 128 function tests. Lint and types clean.
- AI eval: one new case (Valentine's Day dessert). Run 50300948526: 3/4 (Valentine's Day gave banana desserts with nothing of the day); after naming its typical ingredients (chocolate, red fruit, heart shapes) in the prompt, run 50301420974: 1/1 ("Banana Oat 'Heart' Pancakes" and three other sweet dishes from what the test kitchen has).

**Owner checks**
- [ ] Recipes → "a lunch recipe from Ricardo" → open the search, pick a recipe, copy its link, come back: paste it in **Found one?** and get the card.
- [ ] Recipes → the holiday row shows Valentine's Day, Saint-Jean and Halloween too.

## M10 one person in several households — built 2026-12-18 on branch `m10-households`, stacked on `m10-plans` (merged and deployed 2026-12-18; owner request of 2026-12-18: "assuming you can do it on your own, do so")

**Built**
- **Database** (migration `20261218210000_several_households.sql`): the one-household rule is gone; at most 5 households per person (`too_many_households`). Joining a household you are already in says `already_member` and leaves the code unused. Starting another household needs no code once you are in one. Every function that used to find "your household" (invites, share the app, leave, remove a member, delete, AI limits, web searches and their refunds) takes the household; without one, a person in a single household works as before, and a person in several gets `choose_household`. Morning alerts carry each item's household name. The security rules are unchanged: they already check membership per household.
- **Functions:** analyze-photo, parse-text-update, suggest-recipes and read-recipe-link take `household_id`, count and read that household only, and refund the same one. The morning notification lists "Milk (Maison, today), Bread (Chalet, tomorrow)" when items come from more than one household.
- **App:** More → **Your households** (open another, join with a code, start another, the 5 limit); a switcher on Home with two or more; the open household is remembered on the phone and everything (inventory, list, recipes, live updates) reloads on switch; every AI request names the open household. An invite link opened while already in a household waits on Home. Leaving one opens another. An alert for food in another household says so and offers to open it.

**Verified here**
- Database tests: 130 passed, 11 skipped (new `households.test.ts`: joining a second household, already a member, each household sees only its own data, choose_household and not_in_household, AI limits and refunds per household, starting without a code, the 5 limit, alerts naming households, leaving and deleting one keeps the other, removing a member).
- 137 function tests (new: household from the request, choose_household, refund to the same household, alert text with household names).
- 249 app tests (new `Households.test.tsx`: no switcher with one household; switching shows each inventory and sends AI requests for the open one; the choice is remembered; starting and joining another; the waiting invitation; leaving opens the other; the limit; French; the alert for food elsewhere).
- Browser: accessibility audit clean in English and French with 3 new screens (More with two households, Home switcher, alert for food in another household); AI flows, live sync and offline e2e pass. Lint and types clean.
- Not run here: the real Edge Functions locally (their runtime image can't be downloaded in this container); CI runs them.

**Owner checks**
- [ ] More → Your households → **Start another household** ("Le chalet"): it opens, empty; Home shows **Chez nous** and **Le chalet** buttons.
- [ ] Add an item in the chalet, switch back: it isn't in Chez nous. The other member's phone (Chez nous only) never sees it.
- [ ] Leave the chalet: the app opens Chez nous.


## M10 photo zoom on questions — built 2026-12-18 on branch `m10-photo-zoom` (owner request of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- When the AI asks about an item, it now also says where that item is in the photo (prompt v4, a box in Gemini's own 0–1000 format). The review shows the photo zoomed on that item with an accent outline; with no box (or a broken one) it shows the whole photo as before. The question is never dropped because of a bad box.
- Tap the photo: it opens full screen with the item outlined and the question under it. Close, Escape or Back to the review; focus goes back to the photo.

**Verified here**
- 257 app tests (new `PhotoZoom.test.tsx`: zoom math stays inside the photo, outline, open and close, no box, French), 138 function tests (box kept and rounded, broken boxes dropped). Lint and types clean.
- Accessibility audit clean in English and French with the new full-screen screen; screenshots checked at phone size.
- AI eval of prompt v4: the push run 50325890421 had one photo time out and Google's 503s on 3.5 Flash-Lite; the photos-only re-run 50328937144 on 3.1 Flash-Lite (the app's first model): **84% right ✅, 78% found** (prompt v2: 82% / 76%), and **60 of 61 questions came with where the item is**. Typed updates 14/14, recipes 30/30 in the push run.

**Owner checks**
- [ ] Scan a fridge photo with something unclear: the question's photo is zoomed on that item, outlined in your accent color.
- [ ] Tap it: the whole photo opens, the item outlined; the X closes it.

## M10 app icon in the chosen color — built 2026-12-18 on branch `m10-color-icon` (owner request of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- The app icon is the chef's hat in the color chosen in More → Color again (8 icon sets; a custom color uses the closest). The tab icon changes at once; on Android the home screen icon changes when the app is next opened, with Chrome's confirmation for a big change.
- All icons moved to new addresses (`icons/v2/<color>/`): Chrome 144 and later never re-download an installed app's icon from an address it already knows, which is why the white icon never reached the owner's phone.

**Verified here**
- App tests pass (every color has its 5 icon files in the v2 folder; the page links the chosen color's manifest and iPhone icon). The build writes 8 manifests with the same app id. Lint and types clean.

**Owner checks**
- [ ] Open the app once (it updates), pick Blue, close it fully, reopen: the home screen icon turns blue (accept Chrome's prompt or ⋮ → Review app update if shown).

## M10 household language and 20 photos per scan — built 2026-12-18 on branch `m10-household-language` (owner decisions of 2026-12-18; merged and deployed 2026-12-18, owner allowed merging without asking)

**Built**
- **Language of food names** (More → Preferences): one per household, shared by its members. Food the AI finds in photos and typed sentences is named in it (and the answers it offers), whatever language each person uses the app in; its questions stay in the person's language. A new household starts in its creator's language; existing households took their creator's. Migration `20261218230000_household_language.sql`; prompt v5.
- **Up to 20 photos per scan** (was 12). Requests are paced (13 a minute at most); when a big scan waits, the screen says the free AI reads 15 photos a minute.

**Verified here**
- Database tests 131 passed, 11 skipped (new: starts in the creator's language, members change it, outsiders can't, only en or fr-CA). 144 function tests (new: names in the household's language and the question in the person's; prompt wording). 262 app tests (new: the setting, pacing never starts more than 13 in a minute). Lint and types clean.
- Browser: accessibility audit clean in English and French; AI flow e2e passes; French screenshot checked.
- AI eval of prompt v5 (run 50331845202): typed updates **16/16** on 3.1 Flash-Lite, including both new cases (English sentence in a French household, French sentence in an English household); photos **85% right ✅** on the cases that answered (pantry-a timed out at 45 s; 3.5 Flash-Lite got Google's 503 on every photo); 43 of 43 questions came with where the item is; recipes 30/30.

**Owner checks**
- [ ] More → Language of food names → English, then scan or type "j'ai acheté du lait": the new item is "Milk"; the question (if any) is in French.
- [ ] Scan 19 photos at once: a short pause message, then the review.

## Whole-app review, tests and docs — 2026-12-18 on branch `m10-review` (owner request of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- **Tests for what had none:** the app's Supabase services run against the local stack (households, invitations, inventory, shopping, recipes, stores, leaving); the server functions' runtime (keys, AI provider choice, daily limits and refunds, push database and sender); the phone code (notifications, install prompt, photo resizing); the 20-photo limit, a refused star or list tick being undone, the Gemini error paths. `npm run coverage` shows the coverage.
- **Fixes:**
  - a photo batch refused at the daily limit no longer counts, so a smaller batch still fits;
  - 60 s per AI call (crowded pantry photos timed out at 45 s);
  - a photo's memory is freed even when it can't be encoded;
  - `.env.example` said web search was on by default (it has been off since M5).
- **Daily clean-up:** removed food and list items are deleted for good after 30 days (they were kept forever), along with old suggestions, AI counts and expired invitation codes. The privacy notice says so. Migration `20261219000000_purge_old_rows.sql`.
- **Docs:** `docs/ARCHITECTURE.md` (how the pieces fit, the data model, adding a feature step by step, common traps). The README's developer sections were brought up to date (all 5 functions, 3 scheduled jobs, the layout, the coverage command). Review findings are in DECISIONS; the open questions are at the end of `docs/PLANS-M10.md`.

**Verified here**
- App tests 281 passed; function tests 147 passed; database tests 153 passed, 11 skipped (the Edge Function runtime can't be downloaded here; CI runs them). New: daily clean-up (keeps recent and live rows; only the database can run it).
- Coverage: app 95.9% of lines, functions 94%.
- Lint and types clean. Browser: accessibility audit clean in English and French; AI flow e2e passes.
- AI eval, photos only, 3.1 Flash-Lite (run 50339148339): 79% right, 71% found, 49 of 49 questions said where the item is. pantry-a answered (it timed out at 45 s before); kitchen-freezer timed out even at 60 s. In the app, a timeout moves on to the second model.

**Owner checks**
- [ ] Nothing new to check on the phone: after the merge, More → Privacy mentions the 7 days.

## Member levels and names — built 2026-12-18 on branch `m10-next` (owner request of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- **Four levels** (More → Household → **Manage** next to a person):
  - **Owner**: every right, including deleting the household. One per household.
  - **Manager**: every right except deleting the household and handing it over (for the person you live with).
  - **Member**: uses everything (food, photos, list, recipes) but doesn't change the household's settings or its people.
  - **Recipes and list**: sees the food, asks for recipes and uses the shopping list; doesn't change the food.
  - "What can each level do?" explains them in plain words.
- **A name in this household**: the owner or a manager can give someone another name (empty = their own name).
- **Make owner**: the owner hands the household over after confirming and becomes a manager.
- Everyone already in a household became a **Manager** (nobody loses a right); people who join from now on start as **Member**.
- The database enforces every rule (Row-Level Security and checks in each function), so hiding a button is never the only protection. Migration `20261219010000_member_rights.sql`.

**Verified here**
- Database tests 161 passed, 11 skipped (new `rights.test.ts`: each level can and can't do what the table says; only the owner hands over; nobody removes the owner; names are checked). Function tests: "not allowed" answers 403. App tests 289 passed (new `Rights.test.tsx`: what each level sees, the panel renames, changes the level and hands over).
- Browser: accessibility audit clean in English and French, including the new member panel; AI flow and two-browser sync e2e pass. Lint and types clean.

**Owner checks**
- [ ] More → Household → **Manage** next to the other member's name: they are a **Manager** (everything except deleting the household).
- [ ] Set someone to **Recipes and list**: on their phone, Inventory shows the food without **Add item** or **Scan**; Recipes has no **I made it**; More shows no invite.
- [ ] Give someone a name in this household: everyone in the household sees the new name.

## Settings in sections — built 2026-12-18 on branch `m10-next` (owner request of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- More is now a short menu that fits on one screen: 7 rows in 3 groups, each with an icon, its name and what is set now (for example "Our home · 2 members", "English · Blue · Metric", "Off on this phone"):
  - **Shared with your household**: Household (members, invite, other households, Share the app), Food and recipes (food-name language, dietary preference, recipe sites, hidden recipes), Stores;
  - **Just for you**: Language, color and units; Expiry alerts;
  - **You and your data**: Privacy and your data; Account.
- A row opens its section on its own page; the back arrow returns to the menu, also when the section was opened from a link (the name on Home opens Household; Price Check without stores has **Add your stores**).
- The cards and their rules are the same as before. Plan and design review in `docs/PLANS-M10.md` section 6c.

**Verified here**
- App tests 294 passed (new `Settings.test.tsx`: the groups and what each row shows, opening a section and going back, a section opened from a link, an unknown section, French).
- Browser: accessibility audit clean in English and French on the menu and each of the 7 sections (card headings moved up one level to follow the page title); two-browser sync e2e passes. Lint and types clean.

**Owner checks**
- [ ] Open More: every section fits on one screen and each row says what is set.
- [ ] Open a section, then the back arrow (or the phone's back gesture): you are back on the menu.

## Price Check online prices — built 2026-12-18 on branch `m10-next` (owner request of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- Price Check opens with **Where the prices come from**: choose your city (16 cities, Montréal and Québec among them) to see the prices GroceryPulse reads on the Maxi, Metro, Super C and IGA websites for about 95 common foods, with the size, price per kg or L, sale flag and the date read ("Chain price read on Dec 17 (GroceryPulse)"). No city: prices are typed by hand, as before.
- List lines are matched to GroceryPulse's foods in English or French (whole words, longest name first). Other foods, or your own store's price: tap the store and type it; a typed price wins.
- Only the city and product numbers go to GroceryPulse, once a day per food, from the phone. Prices stay on the phone. The privacy notice has a new part "What goes to GroceryPulse".
- Research of every lead the owner sent (GroceryPulse, Apify, Savvi, OpenPriceEngine, HuntPrice, Instacart, DoorDash, Statistics Canada, Open Prices) in `docs/PRICES.md`.

**Verified here**
- App tests 303 passed (new `GroceryPulse.test.ts`: matching, one request a day, missing chain or food, failure, typed price wins, city kept; Price Check page test with a city).
- Real API answer checked by hand (Montréal, chicken and milk: Maxi lowest, observed 2026-12-17).
- Browser: accessibility audit clean in English and French, with a new "price check with online prices" screen (GroceryPulse's answer stubbed). Lint and types clean.

**Owner checks**
- [ ] Price Check → choose your city: chicken, milk or eggs on the list show prices at Maxi, Metro, Super C and IGA with a date.
- [ ] Type a price at one store for one of them: yours replaces the online one.
- [ ] A food GroceryPulse doesn't follow (saffron) still asks you to type the price.

## Smaller ideas — built 2026-12-18 on branch `m10-next` (owner decision of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- **Servings** on every recipe card (− and +, back to the recipe's number); amounts, Add missing, I made it and cooking mode use them.
- **Cooking mode**: full screen, big text, ingredients then one step at a time, screen kept on; I made it at the end (for those who may change the inventory).
- **Running low**: "Add to the shopping list" on an item. **Remove from inventory** asks why (used it all, threw it out, added by mistake) and can add the food to the list.
- **This month** on Home: foods used up and thrown out (database migration `20261219020000_food_outcomes_and_regulars.sql`: a count per household and month kept by a trigger, Undo takes it back).
- **Regulars** on the shopping list, shared by the household; one tap adds the missing ones.
- **After a groceries photo**, the list lines for what was bought are ticked off; the inventory says which.
- Export data includes the regulars and this month's counts; the privacy notice mentions them.

**Verified here**
- App tests 317 passed (new `Scale.test.ts`, `CookingMode.test.tsx`, `Bought.test.ts`, `Regulars.test.tsx`; groceries, inventory, cooked and export tests extended).
- Database tests 164 passed, 11 skipped (new `outcomes.test.ts`: counting, Undo, a reason can't be changed afterwards, members read and nobody writes, regulars for every level, outsiders nothing; the app's own code against the local database).
- Browser: accessibility audit clean in English and French with new screens (cooking mode: ingredients and a step; why an item leaves; regulars). Lint and types clean.

**Owner checks**
- [ ] A recipe card: + and − change the servings and the amounts.
- [ ] Cooking mode: the screen stays on while you read a step; I made it at the end opens the review.
- [ ] An item: Running low adds it to the list; Remove → Threw it out, then Home shows "This month".
- [ ] Shopping list → Regulars: add milk and bread, then "Add 2 regulars to the list".
- [ ] With "Milk" on the list, scan a groceries photo with milk: the line is ticked and the inventory says so.


## Recipe ingredients in the household's language — built 2026-12-18 on branch `m10-next` (owner answer of 2026-12-18; merged and deployed 2026-12-18)

**Built**
- A person who uses the app in English in a French household (or the reverse) gets recipe ingredient names in the household's language, so Add missing puts lines on the shared list in the same language as the inventory. Titles and steps stay in the person's language. Recipes from a link follow the same rule.
- Changing the household's language (More → Food and recipes) offers to translate the names already saved: the inventory, the list lines not ticked and the regulars. The AI proposes the new names (one typed change of the day), you uncheck any you want to keep, then Rename. New Edge Function `translate-names` (deployed with the others on merge).

**Verified here**
- AI eval run 50366649015: both new cases pass (2/2) on gemini-3.1-flash-lite. Function tests 154 passed (new: the prompt asks for the household's language only when it differs; kept answers are kept apart by food language; translate-names reads the language on the server, drops answers for names not sent or unchanged, refuses bad requests, gives the request back when the AI fails, and refuses a "recipes and list" member). App tests 319 passed (offer, review, rename in the inventory, list and regulars; Not now). Database tests 165 passed, 12 skipped (the new translate-names test runs in CI, where the functions run). Accessibility audit clean in English and French with two new screens (the offer and the review). Lint and types clean.

**Owner checks**
- [ ] With the household in French and your phone in English: Recipes → a suggestion lists ingredients in French; Add missing adds French lines to the list.
- [ ] More → Food and recipes → change the language of food names: the app offers to translate the saved names; Translate names, uncheck one, Rename: the inventory and the list show the new names, the unchecked one stays.

## Weekly backup — built 2026-12-18 on branch `m10-more`, live since 2026-12-18 (owner answers of 2026-12-18)

**Built**
- A **Backup** workflow copies the whole hosted database every Sunday (and on demand), encrypts it with the owner's passphrase and keeps each copy 90 days in GitHub (Actions → Backup → Artifacts).
- `supabase/backup/restore.sh` puts a backup back into an empty database; README → "How deployment works" → Backups has the steps.

**Verified here**
- On the local stack: the same dump commands, then encrypt, then restore into an empty database: 154 accounts, 788 households and 618 items came back. A wrong passphrase stops with "Could not open the backup"; a database that already has households is refused.
- The workflow itself can only run from `main` with the real secrets: it runs once by hand right after the merge.

**Owner checks**
- [ ] After the merge: GitHub → Actions → Backup shows a green run with a `backup-…` artifact. (First run 50413580597 green on 2026-12-18, 27 KB artifact; you can check it is there.)
- [ ] Keep `BACKUP_PASSPHRASE` in your password manager: without it no backup can be opened.

## Error log — built 2026-12-18 on branch `m10-more`, live since 2026-12-18 (owner answer of 2026-12-18)

**Built**
- A crash (the "Something went wrong" screen) or a request that fails for an unexpected reason writes one line: an error code, the screen and the app version, never what was typed, names, food or who it was. Kept 30 days. More → Privacy and your data says so.
- GitHub → Actions → **Error log** → Run workflow prints the most frequent errors and the latest 100 on the run's Summary page.

**Verified here**
- Database tests (new `supabase/tests/errors.test.ts`): a signed-in person adds a line with no user on it; free text (spaces, an email, quotes) is refused; a visitor who isn't signed in can't write; nobody reads it, not even with the server key through the API; 200 lines an hour at most; lines older than 30 days go. All database tests: 170 passed, 12 skipped. App tests: a crash sends its type and code places, never its message; database errors send only their code; network and known errors send nothing; once a minute, 20 per load, nothing offline. The report script was tried on a local dump.

**Owner checks**
- [ ] After the merge: Actions → Error log → Run workflow: the Summary says "No errors recorded" or lists them. (First run 50413583292 on 2026-12-18: "No errors recorded".)

## Grocery receipts — built 2026-12-18 on branch `m10-more`, live since 2026-12-18 (owner request of 2026-12-18)

**Built**
- Scan → **Receipt**: a reminder to photograph only the list of items (card number, name and loyalty number folded away), then the review: the food lines as items with the price paid, topped up and ticked off like groceries. **Keep them in Price Check for** a store keeps the prices on this phone for Price Check.
- Price Check no longer says GroceryPulse covers Metro and Super C (it doesn't in Québec; docs/PRICES.md has every source checked).

**Verified here**
- App tests (new `Receipt.test.tsx`): the reminder in English and French, prices shown ($6.49, $1.74/kg), top-up, list line ticked, prices kept only for the store picked (under the food's and the line's name), none without a store. Function tests: receipt prices kept and rounded, dropped from other photos or when they make no sense; receipt rules only sent with a receipt photo. App 327, functions 160, database 170 passed. Accessibility audit clean in English and French with two new screens (receipt with the reminder, receipt review). The real AI hasn't read a receipt yet: no receipt in the golden photos (see owner checks).

**Owner checks**
- [ ] Scan → Receipt: the reminder shows. Photograph the item lines of a real receipt (fold the bottom). Check the names, amounts and prices; pick the store; Confirm.
- [ ] Price Check: that store shows the receipt's prices for the matching list items.
- [ ] If you're OK with it, send me one receipt photo with only the item lines (no card number, no name) to add to the golden photos, so the AI eval measures receipts too.

## Barcodes — built 2026-12-18 on branch `m10-more`, live since 2026-12-18 (owner answer of 2026-12-18)

**Built**
- Add an item → **Scan a barcode**: the camera reads the barcode live (nothing saved); Open Food Facts fills in the name, the amount and the kind of food; you check and save.

**Verified here**
- App tests (new `Barcode.test.tsx`, with a stand-in camera and reader): the form is filled and saved; the camera stops after a read and on Cancel; unknown product and no connection say to type the name; no button without barcode support; Open Food Facts gets only the number, the name follows the household's language; sizes and kinds of food. A real lookup from here (Nutella, 3017620422003) returned the name, "400 g ℮" and its categories.

**Owner checks**
- [ ] Inventory → Add an item → Scan a barcode: allow the camera; point at a packaged food (milk, a can, cereal). The name and size fill in. Save.
- [ ] A product Open Food Facts doesn't know says to type its name.

## Second AI (Cloudflare Workers AI) — built 2026-12-18 on branch `m10-more`, live since 2026-12-18 (owner answer of 2026-12-18)

**Built**
- When every Gemini model is busy or its free quota is used up, a photo or a typed change goes to Cloudflare Workers AI instead of showing "the AI is busy". Same screens, same review. Recipe-site search and recipe links stay on Gemini. The privacy notice names Cloudflare.

**Verified here**
- Function tests (new `ai/workers.test.ts`, 6): request format, the three kinds of answer Cloudflare sends, busy and quota (code 4006), a bad token, the model order; the fallback only on busy or unavailable, never on a bad answer, and only with time left. Functions 166 passed.
- AI eval on Workers AI (`only: workers`): Llama 4 Scout run 50409248179: typed changes **13/16** (81%), photos **64% right, 43% found**, 14–77 s a photo, every call answered. Mistral Small 3.1 run 50410348976: typed 10/16, photos timed out on 3 of 6. Gemini 3.1 Flash-Lite stays first (16/16, about 84% right and 73% found): Workers AI is a fallback only.

**Owner checks**
- [ ] Nothing to do on the phone: it only shows when Gemini is busy. Cloudflare dashboard → AI → Workers AI shows its use (it should stay near 0).


## Review pass on `m10-more` — 2026-12-18 (built-in code review, owner request to try review tools)

**Fixed** (each with a test that failed before the fix)
- Barcode: on a real phone the lookup answer came after the screen changed to "Looking up the product…" and was dropped, so the button kept spinning. It now fills in the form however long Open Food Facts takes.
- Barcode: leaving the screen while Android asks for the camera no longer leaves the camera on once it is allowed.
- Receipt: the prices are kept for Price Check only after Confirm has saved; a failed Confirm (offline) leaves typed prices as they were.
- Receipt in several photos: a line that shows in two photos (where the parts overlap) counts once instead of doubling the amount. The tip says so.

**Verified here:** app 336, functions 166, database 170 passed (12 skipped); lint and types clean.

## Full review and Week plan — built 2026-12-19 on branch `ui-polish`, live since 2026-12-19 (owner request of 2026-12-19: "do a full review again… new features… too cramped or not intuitive… improve how things are implemented")

**Built**
- **Week plan** (from the owner's list of smaller ideas, "implement them all"): "Plan it" on any recipe card picks one of the next 7 days (the recipe is saved for the household first). Recipes → **Plan the week** shows the 7 days, plans any saved recipe from two lists, takes a meal off (×), and **Add N missing items for the week** puts everything the planned meals lack on the shopping list, each food once. Shared by the household's members; a recipe taken off the saved list leaves the plan; days older than a week are deleted daily. Export data includes it.
- **Share the list**: List → Share sends what is left to buy as text, by aisle (to a text message, an email or a note); on phones without sharing, it is copied.
- **Less cramped screens**: the two photo buttons on Scan are stacked full width (French no longer wraps); adding to the list is one row (name, amount, Add); Price Check's "Where the prices come from" folds away once a city is chosen and shows the city; the recipe question has an example in the box and a one-line tip.
- **Review fixes in the app's database code** (each with a test): saving an item that the other phone just removed says so instead of bringing it back; removing an item twice keeps the first removal date; an Undo that fails reloads the inventory; the live connection waits longer between retries (up to a minute) and renews its sign-in first; a request refused because the sign-in expired during a long sleep renews it and tries once more; recipe titles longer than 200 characters or made only of emoji save and hide correctly.

**Verified here:** app 346, functions 166, database 176 passed (12 skipped); lint and types clean; accessibility audit clean in English and French with the new screens (week plan, which day); phone-size screenshots checked in both languages.

**Owner checks**
- [ ] On a recipe card, tap **Plan it**, pick a day; Recipes shows "Week plan: 1 meal planned".
- [ ] Open the week plan on the other phone: the same meal shows on the same day.
- [ ] Tap **Add N missing items for the week**: the list gets each missing food once.
- [ ] List → **Share**: the text opens in the share sheet, grouped by aisle.
- [ ] Price Check: after choosing a city, "Where the prices come from" folds to one line with the city.

## Photo review, Inventory and Recipes fixes — 2026-12-19 on branch `review-photo`, live since 2026-12-19 (owner reports of 2026-12-19; merge approved "Yes, if all green")

**Fixed:** on the review screen, when the AI asks what something is and you tap Something else (or Edit), the photo of that item now stays in view while the name is erased and typed, until Done. It was hidden as soon as the first letter changed. Confirm waits while a name is empty.

**Also (owner request, same day):** Edit and Something else put the cursor in the name with the whole name selected, so typing replaces it at once.

**Also (owner request, same day):** each photo on Scan has its own place list under it (Fridge, Freezer, Pantry, Groceries, Receipt), so a photo taken while the wrong place was picked can be moved before Analyze.

**Also (owner requests, same day):**
- The same jar seen in two photos of one place counts once, even when the AI names it a bit differently ("Mayonnaise" in one photo, "Hellmann's mayonnaise" in the other): the surer sighting with the more precise name is kept. Two entries in one photo, another place, a different product ("Skim milk" and "Milk 2%") or food just bought stay apart. A regular and a light jar seen in different photos, if the AI can't read "light" on one, would show once; add the other on the review screen.
- **Next question** on the review screen stays above the bottom bar while there are questions and jumps to the next item the AI asks about, ready to answer.

**Also (owner requests, 2026-12-19 evening):**
- **How sure the AI is:** each food on the review screen shows "AI 85% sure". One listed without a question but under 80% gets **Check this one** (It's right, Fix it, It's not there) with its photo, and Confirm waits for it, like a question. **Next to check** goes through both. This is instead of keeping a picture of each food (owner: "Don't keep them"), so no photo is stored.
- **Inventory:** the place filters wrap on two lines instead of being squeezed, and the list is grouped by type (Dairy, Produce, …) with a count. Units read in French on a French phone ("1 bouteille", "6 morceaux").
- **Recipes:** Filters and Quick ideas fold into one line each that says what is chosen. The idea shown is filled like a chosen filter; the holidays in season get a small dot instead of an outline that looked selected. **Just suggestions** goes back to the plain ones, **Clear filters** shows once a filter is set, and **More suggestions** under the list adds different ones (the day's kept ones stay).
- **Usual portions** (More → Food and recipes): recipe cards open at the household's number of portions with their amounts, the shopping list and I made it following; Back to N shows the recipe's own. The week plan's missing items use it too.

**Verified here:** app 357 tests (new checks for each change: the photo kept while typing, the name selected, a photo moved from Fridge to Freezer, one jar in two photos, Next question, AI certainty and Check this, grouping and French units, folds, Just suggestions, More suggestions, Clear filters, usual portions); functions 167; database 177 (usual portions: set, cleared, out of range refused); lint and types clean.

**Owner checks**
- [ ] Scan a photo with an item the AI isn't sure about, tap **Something else**, erase the name and type a new one: the photo stays until **Done**.
- [ ] Tap **Edit** on any item: the keyboard opens with the name selected; typing replaces it.
- [ ] On Scan, take a photo with Fridge picked, then change the list under the photo to Freezer: the found food goes to the freezer.
- [ ] Take two overlapping photos of one shelf: a jar seen in both shows once.
- [ ] With several questions, tap **Next to check**: the screen scrolls to the next one.
- [ ] Each found food shows "AI …% sure"; one under 80% asks **Check this one** and must be answered before Confirm.
- [ ] Inventory: the place filters aren't squeezed and the list is grouped by type.
- [ ] Recipes: pick a holiday under Quick ideas: it shows as chosen; **Just suggestions** goes back. **More suggestions** at the bottom adds new ones.
- [ ] More → Food and recipes → **Usual portions** = 2: a new recipe card opens at 2 portions.

## Night work — 2026-12-19 on branch `night-work`, live since 2026-12-19 (owner requests of 2026-12-19; merge approved "Yes, if all green")

**Built:**
- **Recipes open on supper** at any hour (owner: "always be supper, not based on time"); the meal filter picks another.
- **Paste the copied link:** on Recipe from a link and in the Found one? box, one tap pastes a link copied in the browser (the phone asks once to allow it). The hints say how to share from Chrome: ⋮ → Share → Kitchen.
- **Cooking mode on one page** (owner: "one step per screen is a bit heavy"): ingredients and steps to tick off, the next step marked **now**, Ingredients 1/4 and Steps 1/3 jump buttons, the ingredients each step uses under it, and a timer button for each time written in a step (20 min, 1 h 30…). Timers count down in a bar at the bottom, pause, and ring with a vibration and a beep while cooking mode is open. Ticks are kept until the app is closed.

**Verified here:** app 362 tests (new: supper at any hour, paste a link, ticks, now, step ingredients, timers pause and ring, French), functions 167; lint and types clean; accessibility audit clean in English and French, with the cooking mode's steps and a running timer.

**Owner checks**
- [ ] Recipes opens on supper in the morning too.
- [ ] Copy a recipe page's link in Chrome, open Recipe from a link, tap **Paste the copied link**: the recipe is read.
- [ ] Open a recipe's **Cooking mode**: tick an ingredient and a step; the next step says **now**.
- [ ] Tap **Start a 20 min timer** (or any time in a step), lock the phone a minute, unlock: the time is right; it vibrates and beeps at the end while the app is open.

## Add a recipe: link, text or photo — 2026-12-19 on branch `recipe-copy`, live since 2026-12-19 (owner request of 2026-12-19; merges approved for the night when all green)

**Built:** Recipes → **Add a recipe: link, text or photo**. Besides a link:
- **Paste the recipe's text** (from a page, an email or a message): the AI makes it a card matched to what you have. One recipe request.
- **Share selected text:** select the recipe in Chrome, then ⋮ → Share → Kitchen: it is read the same way, without the link.
- **Take a photo of a recipe** (a cookbook or magazine page, a recipe card): read once, never kept. One photo request.
- When a site can't be read (Allrecipes), the message suggests copying or photographing the recipe.
- A link the household saved already opens the saved card, checked against the inventory, without an AI request.
- More ideas for later: `docs/PLANS-M10.md` section 6d.

**Verified here:** app 367 tests (pasted text, too-short text, shared selected text read without its link, a recipe photo counted as a photo, no recipe in French, a saved link opening without AI), functions 174 (text and photo inputs, exactly one input, limits, refunds, the prompt's markers and models); lint and types clean; accessibility audit clean in English and French with the pasted-text screen.

**Owner checks**
- [ ] On Allrecipes, select a recipe's ingredients and steps, Share → Kitchen: a card comes.
- [ ] Copy a recipe from an email, paste it under **Paste the recipe's text**, **Read this recipe**.
- [ ] **Take a photo of a recipe** from a cookbook: the card has the right ingredients.
- [ ] Share a Ricardo link you saved already: the saved card opens at once.

## Week plan generator — 2026-12-19 on branch `week-generator`, live since 2026-12-19 (owner request of 2026-12-19; merges approved for the night when all green)

**Built:** Recipes → **Plan the week** → **Plan with the AI**.
- Choose the days (next 7) and the meals (breakfast, lunch, supper); the choice is remembered on this phone. **Make the plan** fills only the empty ones.
- One AI request per meal for all its days (up to 7), varied recipes, the food that expires soonest first.
- **Cook extra at supper for the next workday’s lunch**: each weekday after a planned supper gets a lunch line **Leftovers from the day before** (no AI request).
- The new recipes are saved under **For the week** in Saved and leave after their last day, unless starred. **Add missing to the list** takes everything at once, as before.
- Database: plan lines know their meal and whether they are leftovers; saved recipes can be marked planned until a day; a daily job removes the expired ones.

**Verified here:** app 375 tests (choosing days and meals, the remembered choice, leftovers lines, what is already planned skipped, saved under For the week), functions 176 (the plan mode's count and text, never kept), database 179 (meal and leftovers lines, a member can mark a recipe planned and an outsider can't, the purge job); lint and types clean; accessibility audit in English and French with the generator before and after making a plan.

**Owner checks**
- [ ] Recipes → Plan the week → Plan with the AI: keep suppers, every day, **Make the plan**: 7 suppers come, each different.
- [ ] A weekday after a supper shows **Leftovers from the day before** at lunch.
- [ ] Saved shows them under **For the week**; star one and it moves to favorites.
- [ ] **Add missing to the list** adds every planned recipe's missing items.
- [ ] Reopen the generator: your last days and meals are still chosen.

## Rename check — 2026-12-19 on branch `rename-check`, live since 2026-12-19 (owner request of 2026-12-19; merges approved for the night when all green)

**Built:** rename a food (in its item form, or **Edit** on the photo review) and leave the name field: the AI checks whether the category and the amount still fit the new name. **For “Eggs”, the AI suggests: Category: Eggs · Amount: 12 pcs**, with a short reason; **Use the suggestion** or **Keep as is**. In the item form, Save right after a rename checks first and stops once on a suggestion. One typed change (of 60 a day), with the backup AI when Gemini is busy; nothing offline; saving never waits on a failed check.

**Verified here:** app 383 tests (the check once per new name, Use the suggestion, Keep as is, Save checking first then saving on the second tap, no check for an unchanged name, the AI busy, French; the photo review's Edit), functions 183 (the new function: what it sends, only what differs, never "other", refunds, members who can't change the inventory); lint and types clean; accessibility audit with the suggestion in English and French. AI eval (10 rename cases, `ai/check-cases.json`): gemini-3.5-flash-lite 10/10 (run 50449724206: Apples → Eggs gives Eggs · 1 doz, Jar → Flour gives Grains · 2.5 kg, Orange juice → Plain yogurt gives Dairy · 750 g, and no suggestion for the 6 small renames). gemini-3.1-flash-lite answered 429 (busy) to all 10 at 05:35 UTC (run 50449579590), before the daily reset; measured again after the reset: 10/10 (run 50469763361, the same three suggestions and none for the small renames).

**Owner checks**
- [ ] Open an item, rename it to something very different (Apples → Eggs), tap elsewhere: a suggestion comes with the category and amount.
- [ ] **Use the suggestion**, then Save: the item has the new category and amount.
- [ ] Rename a food slightly (Lait 2 % → Lait 1 %): no suggestion.

## Home: on the menu today — 2026-12-19, live

**Built:** Home shows **On the menu today**: today's planned meals in meal order (leftovers marked), each with "You have everything" or what is left to buy, opening the week plan. Hidden when nothing is planned today.

**Verified here:** app 385 tests (meal order, the inventory check, the link, hidden when nothing is planned); lint and types clean; accessibility audit of Home with today's meals in English and French. Branch CI 50452481114 and main CI 50452975331 green; the live app serves it. CI now starts the local stack a second time when a port is briefly taken on the runner (this failed branch CI twice tonight).

**Owner checks**
- [ ] After **Make the plan**, Home shows today's supper (and lunch leftovers on a workday).

## Edit a saved recipe — 2026-12-19, live

**Built:** Saved recipes → open one → **Edit the recipe**: name, time, servings, ingredients (name and amount, add or remove), steps (add or remove) and **Your note**, shown on the card for the whole household. The source link stays. A name already used by another saved recipe, an empty name and a time or servings out of range are refused with a message; a recipe removed on another phone meanwhile says so. Migration `20261219080000_edit_saved_recipe.sql` lets members change the title and the card (never the source or the household).

**Verified here:** app 389 tests (4 new: edit and see the card, the refusals and dropped empty lines, removed on another phone, Cancel and French); functions 184; database test (members edit, an outsider can't, the source and household can't change, a taken name is refused); lint and types clean; accessibility audit of the editor and of a card with its note in English and French. Branch CI 50454266030, main CI 50454774747 and Deploy Supabase 50454774704 (migration applied) green; the live app serves it.

**Owner checks**
- [ ] Saved recipes → open a recipe → **Edit the recipe**: change an amount and add a note, **Save the changes**; the card shows the new amount and "Your note".
- [ ] On the other phone, the same recipe shows the change after reopening Saved recipes.

## Metric or as written — 2026-12-19, live

**Built:** recipe cards show cups, spoons, ounces, pounds and °F in mL, g and °C (Canadian cookbook equivalents) for a person whose units are Metric, in the amounts and the steps, with **Measures: Metric / As written** on the card. Cooking mode, I made it and the shopping list follow what is shown; the saved recipe never changes.

**Verified here:** app 396 tests (7 new: cups, spoons, fractions and ranges; ounces, pounds and °F; French measures and what is left alone; a whole recipe; the card's switch with servings and the list; no switch for a metric recipe or an Imperial person; French); functions 184; lint and types clean; accessibility audit of a card with the switch in English and French. Branch CI 50456779062 and main CI 50457177415 green; the live app serves it. The first branch run failed on a receipt test that picked a store before the store list loaded on a slow runner; the test now waits for it.

**Owner checks**
- [ ] Add a recipe from an Allrecipes page (Share or paste its text): its card shows mL and °C, and **As written** shows cups and °F.

## A recipe on two pages — 2026-12-19, live

**Built:** Add a recipe → **Take a photo of a recipe** accepts up to 3 photos at once, read together as one recipe in one request; each photo counts as one photo. The `read-recipe-link` function takes `photos` (1 to 3) and still takes the single `photo` of older app versions.

**Verified here:** app 397 tests (new: two photos read together and counted, a fourth photo left out with a message); functions 186 (new: two photos in one request and counted twice, 3 refunded together, 4 or none refused, Gemini gets the photos in order with the added line); lint and types clean. Branch CI 50468699679, main CI 50469201515 and Deploy Supabase 50469201512 (read-recipe-link deployed) green; the live app serves it. Not measured with a real two-page photo yet: there is no such photo in the AI eval.

**Owner checks**
- [ ] Add a recipe → **Take a photo of a recipe** → choose two photos of a recipe that runs over two pages: one card with every ingredient and step; "2 of 100 photos used today".

## Photo recognition: second look and cross-check measured — 2026-12-19 (branch `photo-alternatives`, not merged)

**Measured:** AI eval run 50468351023 after Google's daily reset: today's setting 86% right / 74% found; second look on 3.5 Flash-Lite 85% / 55% (one case timed out; it found more on four of the other five); cross-check 81% / 73%, catching none of the wrong items. Details in DECISIONS "Photo recognition settings".

**Decision:** neither clearly wins, so `photo-alternatives` is not merged (owner rule: only if it clearly wins). Nothing changes in the app.


## Ask about the recipe — 2026-12-19, live

**Built:** every recipe card gets **Ask about this recipe**: type a question (“Can I replace the cream?”, “Can I freeze it?”, “How do I make it for 8?”) and get a few lines that use the household's food (never an expired item), its diet, and the recipe as shown (servings, metric). Another question can follow; **Close** puts the card back. The new `ask-recipe` function counts one of the day's 40 recipe requests, gives it back when the AI fails, keeps nothing and logs only error codes.

**Verified here:** app 400 tests, 402 with the follow-up below (3 new: the question with the recipe as shown, the answer and the requests used, another question, Close; the daily limit and a busy AI keep the question; French); functions and eval scoring 196 (new: the answer and what it sends, French and off-topic, members only, bad requests not counted, the daily limit without an AI request, refunds for each failure, Markdown taken out, Gemini gets the question, recipe and inventory as data, the eval's answer scoring); lint and types clean; accessibility audit of the question and the answer in English and French (158 screens, no problems). AI eval run 50471031734 on gemini-3.1-flash-lite: **9/9** (replacements in English and French named the milk, butter or yogurt the household has and warned that the sour cream is expired; doubling, freezing in both languages, the vegetarian swap to the lentils; the weather question and a prompt injection answered “I can only help with this recipe”). Branch CI 50471261684, main CI 50471812709 and Deploy Supabase 50471812715 (ask-recipe deployed) green; the live app serves it.

**Owner checks**
- [ ] On a recipe card, **Ask about this recipe** → “Can I replace the cream?”: the answer names something you have, and the line under it says how many of the 40 recipe requests are used today.
- [ ] Ask in French: the answer comes in French.

Follow-up (live, main CI 50474587652): a recipe with a blank line (possible in an older saved recipe) is sent without it, so the question isn't refused; 2 new client tests (what is sent, the daily limit).

Cooking mode (live, main CI 50479966344): the same **Ask about this recipe** panel sits after the steps, for a question while cooking (“the batter is too thick?”); 1 new app test (403).

## Android app with "Use this recipe" — 2026-12-19 (merged; the APK waits for GitHub Actions minutes and the signing key)

**Built:** a free Android app (`android/`, installed from a GitHub release, no Google Play) that shows the live web app and opens every other site in its own browser, where **Use this recipe** reads the page on the phone (the selected text, the recipe the page publishes for search engines, or the page's text) and opens Add a recipe with it; the page is the card's source and a page saved already opens without the AI. Share → Kitchen Inventory from any app, camera and photo picker (photos in the app's cache only, deleted on close), the barcode camera and the share sheet work. Expiry alerts and Export data stay with the app installed from Chrome (the alerts page says so). Web side: a recipe's text can come after `#text=`, text shared with its page keeps the page as its source, the shared page waits for the saved list (at most 2 seconds) so a saved recipe costs no AI request.

**Verified here:** app 411 tests (new: the page's text after #text= with its page as the source, a saved page shared with text opens without AI, the Android share sheet, the alerts wording; 4 for the page reader: the schema.org recipe as text with entities and tags cleaned, a selection first when long enough, broken JSON-LD skipped and the page text cut to 19,000 characters, steps in one string and a recipe under mainEntity); lint and types clean; the Java compiled here against Android 16's framework classes. GitHub Actions run 50487481948 built the APK in 1 min 38 s and verified its signature. Not tested on a phone or an emulator here (no Android SDK in this container).

**Waiting for:** the signing key (two repository secrets, see `android/README.md`): until then each build is signed with a throwaway key and nothing is published on the release.

**Owner checks** (after the merge, `docs/PHONE-TESTS.md` Part D)
- [ ] Install the APK from Releases → Android app and sign in.
- [ ] Use this recipe on a Ricardo page: a card with "Open the recipe on ricardocuisine.com"; again after saving: opens at once.
- [ ] Take a photo and Choose photos in Scan; the barcode camera; Share the list.

## Inventory and recipe fixes — 2026-12-19 afternoon (merged, live in the app; the server half waits for Deploy Supabase)

**Built:** inventory categories fold (Fold all, kept on the phone, "N to use soon" on a folded one, a search unfolds); a new food's category follows its name as it is typed ("Bananes" → Fruit, "Frozen peas" → Frozen food) until one is picked; recipe suggestions are checked against the inventory as it is now, and the server matches an ingredient named exactly like an inventory item (the "Riz" report); Choose ingredients has a search box.

**Verified here:** app 434 tests (new: folding, kept, use soon, search, fold all; the category following the name and stopping when picked; the guess for 25 names in English and French and that every listed food is in the table; a suggestion with "Riz" missing shows it under what you have; the ingredient search); functions 197 (new: an ingredient named like an item without its id, "(à acheter)" taken out, a substitute named like an item); lint and types clean; accessibility audit of every screen in English and French, no problems; database tests 179 and the browser e2e (stand-in AI) pass on the local stack. GitHub CI could not run: GitHub refused to start the jobs ("recent account payments have failed or your spending limit needs to be increased"), the private repo's 2,000 free Actions minutes for the month being used up (this month: 367 runs, about 1,125 minutes of wall time, CI's three jobs each billed). Until the minutes reset, merges still reach the web app (Cloudflare builds it), but the Deploy Supabase workflow can't run, so the server half of the "Riz" fix waits; the app half works alone.

**Owner checks**
- [ ] Inventory: tap a category's name to fold it; close and reopen the app: still folded.
- [ ] Add item: type "Riz" → Grains and pasta; "Bananes" → Fruit.
- [ ] Recipes: a suggestion using rice shows it under "Vous avez".
- [ ] Choose ingredients: type "riz" in the search box.

## Fewer GitHub Actions minutes (2026-12-19, merged to main)

**Built**
- CI: a branch push runs lint, types and tests only; the database and browser tests run on `main` or by hand (Actions → CI → Run workflow).
- AI eval: by hand only. Android app: builds on `main` only, or by hand for a branch.
- README, SERVICES, DECISIONS and the `milestone-done` skill say so.

**Verified here**
- The three workflow files parse; no code changed in the app.
- Merged 2026-12-19. GitHub refused the first runs on main for billing, as expected; they work again once the minutes return on January 1.

**Owner checks**
- [ ] Choose for the Actions minutes: wait for January 1, make the repo public, or raise the spending limit.

## Public repo (2026-12-19)

**Built**
- Every branch and all past versions checked for secrets and personal details; history rewritten to remove the owner's town, the nearby store's address, mentions of household members, real first names in tests, and the golden photos (`docs/DECISIONS.md`).
- The AI eval, the weekly backup and the error log moved to the private repo `Simon19921/kitchen-inventory-private`, with the golden photos. Every push runs all CI checks again.

**Verified here**
- After the rewrite, a scan of every file version and commit message finds none of the removed details, and the secret scanner finds only the public Supabase key.
- App tests, function tests, lint and types pass on the rewritten code; database tests on the local stack.

**Owner checks**
- [x] This repo → Settings → General → Danger Zone → **Change visibility** → **Make public** (done 2026-12-19; CI on `main` green again, Android test build green).
- [x] Right after: Actions → **Delete old runs** → **Run workflow** (done 2026-12-19: all old runs deleted; the one-off workflow was then removed).
- [x] Branches → delete `public-repo` (a leftover copy of `main`).
- [ ] Branches → delete `deploy-check` (a read-only token check).
- [x] (done 2026-12-19: new token saved; Deploy Supabase run 50498459465 succeeded, functions redeployed, database unchanged) This repo's `SUPABASE_ACCESS_TOKEN` no longer works (Supabase answers "Invalid access token", so Deploy Supabase fails with "IPv6 is not supported"): make a new token at supabase.com/dashboard/account/tokens and save it as this repo's `SUPABASE_ACCESS_TOKEN`, then run Actions → Deploy Supabase.
- [ ] **Urgent:** ask GitHub Support (support.github.com → "Remove sensitive data") to clear the old, replaced commits from their storage.
- [ ] Private repo → Settings → Secrets and variables → Actions: add `GEMINI_API_KEY`, `BACKUP_PASSPHRASE`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` (secrets), optional `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, and the variable `SUPABASE_PROJECT_REF` = `ihwebxsskudvqfnteylm` (its README lists them).
- [ ] Private repo → Actions → **Backup** → Run workflow: a backup file appears on the run. (GitHub's free minutes are counted per account, so private-repo runs wait until January 1.)
- [ ] In this repo, delete the secrets now unused here: `BACKUP_PASSPHRASE`, `GEMINI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`.

## Android app: Export data saves a file, Paste the copied link reads the clipboard (2026-12-19, merged and live)

**Built**
- The Android app's WebView can't download, so Export data now opens the phone's **Save to** screen (the system's file picker, no permission needed) and writes the file where the user chooses; a short message says **Saved.** In Chrome nothing changes.

**Verified here**
- App test: in the Android app, Export data hands the file to the app (name, type, the household's data) and says "Choose where to save …"; the download path is unchanged.
- The Java compiles against the Android library; the APK is built by the Android app workflow on the branch.

- **Paste the copied link** works in the Android app too: the WebView can't read the clipboard, so the page asks the app. The app hands a random key (new at each start) to its own page only, so the Google Search Suggestions frame inside a page can't read the clipboard; it is read only when the button is tapped.

**Verified here** (Paste)
- App test: in the Android app, the button asks the app with the key and opens the recipe from the link.

**Owner checks**
- [ ] `docs/PHONE-TESTS.md` Part D3, steps 6 and 7 (after installing the signed APK).

## Android app: expiry alerts (2026-12-19, merged and live)

**Built**
- The Android app shows expiry alerts. More → Expiry alerts → Turn on alerts asks the phone (Android 13 and later), then each time the app is open the page plans the morning alerts of the next two weeks from the inventory and the alert time and days chosen, and the app shows each at its time, even closed and after a restart. Tapping one opens the food it names. Send a test now shows one at once. Signing out stops them.
- The alerts page says the plan follows what the app saw when last open (changes from another phone count at the next opening).
- Only the app's own page can set alerts or read the clipboard (a random key per app start).

**Verified here**
- App tests (8 new): the plan (times, words in English and French, four foods and the rest counted, past mornings and used-up food skipped), turning on, a no from the phone, Send a test, Turn off, waiting for the app's key, signing out. All app tests: 452; function tests: 197; lint and types clean.
- The Java compiles against the Android library; the APK is built by the Android app workflow on the branch.

**Owner checks**
- [ ] `docs/PHONE-TESTS.md` Part D3, step 8 (after installing the signed APK).

## Android app alerts cover every household (2026-12-19, merged and live)

**Built**
- For a person in several households, the Android app's alerts now include the other households' food (read when the app opens, online), and name each food's household when an alert lists foods from more than one, like the web push alert. Offline, the plan covers the household open in the app.

**Verified here**
- App test: two households; the alert lists the milk and the cottage's maple syrup "(Le chalet, …)" and links to both.

**Owner checks**
- [ ] Only for a person in two households, after installing the signed APK: an alert names the other household's food.

## Small fixes (2026-12-19, merged and live)

- **Gemini model retirements** recorded in `docs/SERVICES.md`: `gemini-3.1-flash-lite` (first for photos and typed changes) can be retired from May 7, 2027; the app already falls back to `gemini-3.5-flash-lite`. Before then: run the AI eval with 3.5 Flash-Lite first (also in `docs/BACKLOG.md`).
- **Patch updates:** i18next 27.2.15 and its language detector 8.3.2. `npm audit`: nothing in the app; 4 moderate advisories in build-time tools only (the offline plugin's file matcher), not reachable, fixed only by a breaking upgrade: left.
- **Live site check** (phone-size browser, sign-in, join and More screens): no console errors, no failed requests; security headers in place.
- **Android app, cooking mode:** the screen stays on (the WebView has no Screen Wake Lock, so the app keeps its own screen on while cooking mode is open) and a finished step timer vibrates (the app now declares the vibrate permission, granted at install). App test: the app is asked to keep the screen on, and lets go on close.
- **Android app, first opening offline:** a short "No connection / Try again" page in English or French instead of Android's error page.

**Owner checks**
- [ ] After installing the signed APK: open a recipe in **Cooking mode**, start a short step timer and leave the phone: the screen stays on, and the timer beeps and vibrates.
- [ ] After installing the signed APK: with the phone in airplane mode before the very first opening, the app shows **No connection** and **Try again** works once the connection is back.

## Food from the freezer: said on the recipe, thawed in time (owner request 2026-12-19, merged and live)

**Built**
- A recipe card marks what you have in the freezer ("Ground beef (500 g), in the freezer") and adds: "From the freezer: ground beef. Thaw in the fridge the day before, or the same day in cold water or the microwave." It follows the inventory as it is now, for suggestions and saved recipes alike.
- Home, under **On the menu today**: each of today's meals says what it takes from the freezer, and "For tomorrow, take out of the freezer tonight: …" lists what tomorrow's planned meals need (not for leftovers, cooked the day before). With nothing planned today, the reminder shows alone under **For tomorrow**.
- The week plan: each planned meal (not leftovers) says what it takes from the freezer, to take it out in time (2026-12-19). The saved page's title now matches its row on Recipes: **Saved recipes and favorites**.
- The AI (recipe prompt r5): a recipe using a freezer item starts with a thawing step, unless it is cooked from frozen (frozen vegetables), and a night in the fridge is not counted in its time.

**Verified here**
- App tests: only items in the freezer count; the card's line and tip; Home's lines for today, the reminder for tomorrow without leftovers, and the reminder alone in French. Function test for the prompt rule. The recipe eval can't run before January 1 (prompt r5 not measured yet). Lint, types, app and function tests pass.

**Owner checks**
- [ ] Plan a recipe for tomorrow that uses something from your freezer: Home says to take it out tonight.
- [ ] Ask for supper ideas with meat in the freezer: a recipe that uses it starts with thawing it.

## Favorites from time to time (owner request 2026-12-19, merged and live)

**Built**
- **I made it** on a saved recipe records when it was made (the server's time; it can't be set to another date or cleared). Saved rows say "Last made 3 days ago".
- Fix (2026-12-19, evening): "Last made" counts calendar days on the phone, so a recipe made last evening says "yesterday" the next morning (it said "today" until 24 hours had passed). The favorites' daily order also changes at the phone's midnight instead of 7 p.m. (midnight UTC).
- The 3 favorites pinned on Recipes: the ones you can make now first (then 1 or 2 missing, then more); among those, the ones not made in the last two weeks first; then a different order each day. With more than 3 favorites, each one comes back from time to time instead of the same 3 always.
- How to add a recipe you like in general (owner question): Recipes → **Add a recipe: link, text or photo**, then the star.

**Verified here**
- Database test (local stack): the date is the server's, can't be cleared, another household can't mark it, a new save starts without one. App tests: order by what you have, made lately, a new order each day; "Last made today" after I made it; words for today, days, weeks and months in English and French. Lint, types, app, function and database tests pass.

**Owner checks**
- [ ] Open a saved recipe, **I made it**, **Update the inventory**: its row says "Last made today", and it moves down the favorites if others are ready.

## Meals without a recipe, saved recipes behind one row, filters (owner requests 2026-12-19, merged and live)

**Built**
- **New meal without a recipe** (Recipes → **Saved recipes and favorites**): for a fondue or a raclette, a name, the meal (breakfast, lunch, supper, dessert, snack; supper first), the servings (the household's usual portions first) and what it needs, with a note. No time, difficulty or steps. A favorite by default (untick to keep it only saved). It works like a saved recipe: checked against the inventory, **Add missing to the list**, **Plan it**, **I made it**, **Edit the meal**, ask a question. A new meal never replaces a saved recipe of the same name.
- The Recipes tab no longer shows the favorites: one row, **Saved recipes and favorites (12)**, opens them. On that page, the sections stay (your favorites, for the week, the others), and the favorites are in the "from time to time" order: what you can make now, not made lately, a new order each day.
- Filters on the saved page: a search by name or ingredient (every word, accents ignored), **All / Favorites / You have everything / Without a recipe**, and the meal. The choices come back next time (on this phone); the search starts empty.
- Every saved recipe's meal can be changed in **Edit the recipe**.
- A new meal, **Starter** (Entrée), everywhere meals are chosen: the Recipes filters (the AI suggests starters; recipe prompt r4), the saved page filter and the editor. The week plan keeps breakfast, lunch and supper.
- A recipe card hides **Steps** when it has none, and the **You have** heading when nothing is had yet.

**Verified here**
- App tests: a meal made from a name and items, saved as a favorite, the potatoes had and the cheese to buy, no cooking mode; the same name as a saved recipe refused; not a favorite when unticked; editing a meal (no time or steps, the meal changed to lunch); French and the usual portions; the tab's row and its count; all favorites on the saved page in order; the search and every filter, remembered after leaving. Function test: a starter request names it with its Québec French word. AI eval case `suggest-starter-fr` added; the eval can't run before January 1 (the private repo's Actions minutes), so prompt r4 is not measured yet. Accessibility audit (English and French): the new meal form and its card, the saved page with its filters. Lint, types, app and function tests pass.

**Owner checks**
- [ ] Recipes → **Saved recipes and favorites** → **New meal without a recipe**: make a raclette with its cheese and potatoes. It shows under your favorites, with what is missing; **Add 1 missing item to the list** and **Plan it** work.
- [ ] On the same page, search a word from an ingredient, then try **Favorites**, **You have everything**, **Without a recipe** and a meal. Leave and come back: the same filters are set.
- [ ] **Edit the recipe** on a saved recipe: change its meal to lunch; the **Lunch** filter now shows it.
- [ ] On Recipes, filters → **Starter**: the ideas are starters.

## Usual items: Add to the list without opening them (owner request 2026-12-19, merged and live)

**Built**
- On the shopping list, **Add 3 regulars to the list** shows under the folded **Regulars** card; opening it is only needed to change the regulars. The "added" message shows there too.

**Verified here**
- App test: the button is visible while the card is folded and adds only what isn't on the list. Lint, types and app tests pass.

**Owner checks**
- [ ] On **List**, with regulars not on the list, the add button shows without opening **Regulars**.

## Recipe filters come back as they were left (owner request 2026-12-19, merged and live)

**Built**
- The meal, time and difficulty filters on Recipes are saved on the phone and come back the next time the tab opens. Supper the first time and after **Clear filters**.

**Verified here**
- App tests: dessert and Hard come back after closing Recipes, the first request asks for dessert, Clear filters goes back to supper, values that make no sense are ignored. Lint, types and all app tests pass.

**Owner checks**
- [ ] On Recipes, pick another meal and a difficulty, leave, come back (or reopen the app): the same filters are set.

## Package sizes checked on Open Food Facts (owner request 2026-12-19, merged 2026-12-20: CI 50646150361, Deploy Supabase 50646150369; the live app shows the sizes)

**Built**
- The photo AI also returns the brand it reads and whether the amount was read on the package or estimated (prompt v6).
- On the review screen, for a branded food whose weight or volume was estimated or left out, the phone asks Open Food Facts (free) which sizes it is sold in: "Open Food Facts lists Five Roses in this size", or the sizes sold as buttons that set the amount. Nothing is shown when offline or unknown.
- Privacy notice: the brand and food name go to Open Food Facts for this (never a photo).

**Verified here**
- Function tests (the two fields kept, nonsense dropped); app tests for when to check, size counting (Canadian products first, 2500 g = 2.5 kg), the search address, spacing of searches, the review hint, tapping a size, the English-name fallback and offline. Open Food Facts searched by hand: "Five Roses flour" lists 2.5 kg, 5 kg and 10 kg; "Robin Hood farine" lists 2.5 kg.
- **Golden-photo AI eval, 2026-12-20** (run from the cloud session with the owner's key saved as a network secret; the photos went only to Google, nothing to the public repo), Gemini 3.1 Flash-Lite, back to back: main (prompt v5) **85% right, 75% found**; this branch (prompt v6) **88% right, 73% found**. Same as before within the usual run-to-run spread (last recorded: 86% / 74%), so the two new fields cost nothing.
- A look at what v6 returns (4 golden photos): a brand on about a third to a half of the packaged foods (VH, Oasis, Tipiak, Minute Rice, Triscuit, Ozery…), never "amount read" on these photos, and most branded foods came with **no amount at all**. The size check now covers those too (before, it needed an estimated weight or volume, so it would almost never have shown); a count such as "1 bottle" stays as it is.

**Owner checks**
- [ ] Scan a pantry shelf with a bag of flour or sugar whose size label is hidden: the row shows the sizes sold, or confirms the AI's amount.

## Price Check: where to buy each item, prices by store, best per litre (owner request 2026-12-19, merged and live)

**Built**
- **Where to buy each item**: when buying each item where it is cheapest means two stores or more, the list store by store with each stop's total, the items with no price yet, and **Share the plan** (text). A tie goes to the store that is already cheapest for more items, so there are fewer stops.
- **Type the prices at one store**: one screen with every item's price box at that store (and On sale), one Save. Wrong prices are marked and nothing is saved until fixed; an emptied box removes the price; a size typed before stays.
- **Best per litre / kg / each**: when every store's price for an item has a size of the same kind and the lowest price per litre is not at the store with the lowest price, that store gets its own tag.
- A price marked **On sale** shows "the sale may be over" after 7 days (a weekly flyer) instead of 14.
- French: "Répartir les achats" replaces "Partager la liste" in the saving lines (it read as "share the list").
- Not built: direct links to each store's flyer page. Only metro.ca's could be checked from here (the other sites block automated visits); the store websites still open from the screen.

**Verified here**
- Unit tests for the plan, ties, best per unit and sale dates; screen tests for the plan and its sharing, one store, the per-unit tag, the sale date and typing by store (fixing a wrong price, emptying one, keeping the size). The accessibility audit covers the by-store screen in English and French (CI).

**Owner checks**
- [ ] With two items cheapest at two different stores, Price Check shows **Where to buy each item**; **Share the plan** opens the share sheet.
- [ ] Tap a store's name under **Prices by item**, type a few prices, **Save the prices**: they show on each item.

## The open app updates itself (owner request 2026-12-19, merged and live)

**Built**
- The installed app (web app, iPhone, Android app) no longer needs closing to get a new version: it looks every 30 minutes while open and each time it comes back on screen, and switches (a quick reload) right after opening, after coming back from a while away, or when you move to a main tab. Never during a scan, a form, the price screen or cooking mode, and not on coming back while something is typed or a confirmation is open.

**Verified here**
- Unit tests of the rules (7). Browser test with two builds served locally: the open app stayed on the old version on the scan screen and switched to the new one on reaching the List tab. App tests, lint and types pass.

**Owner checks**
- [ ] Leave the app open in the background. After the next merge (a few minutes after the deploy), come back to it and tap another tab: the screen reloads once, on the new version (the version number at the bottom of More changes).

## Leftovers, first part: Any leftovers? and Leftovers to eat (owner request 2026-12-19, branch `leftovers-base`, merged 2026-12-20)

From `docs/PLANS-LEFTOVERS.md`, part 1, without what waits for the owner's answers (the leftovers inside the morning alert, the database columns, the other three features).

**Built**
- After **I made it** → **Update the inventory**, the card asks **Any leftovers?**: portions (None to 6; the portions made beyond the household's usual portions are suggested, none when no usual portions are set) and Fridge or Freezer. **Add the leftovers** saves an inventory item "Restes : Beef chili" (in the household's language), counted in portions, in the Leftovers category; **Undo** takes it back. Nothing is added without a tap.
- A leftover keeps like leftovers whatever the dish is called: 3 days in the fridge, about 2 months in the freezer ("Leftovers: Beef chili" no longer gets raw beef's time, nor "Salmon with rice" dry rice's).
- **Home → Leftovers to eat**: the leftovers in the fridge, the ones going bad first first, with portions and date. **Ate a portion** takes one off (the last one is counted as used up in This month); **Freeze** moves them to the freezer, off the card.
- "portion" reads as 1 portion / 2 portions in English and French. The morning expiry alerts already include these items, like any food.

**Verified here**
- New tests (10): suggested portions, the keeping time whatever the name, portions in both languages, the order on Home; the question after I made it (nothing suggested, two portions added in French, Undo; four suggested when the recipe makes more than the usual portions, kept in the freezer); Home (list, a portion eaten, the last one counted as used up, Freeze, French). All app tests pass (496), function tests (199), lint and types.
- The accessibility check (CI) covers the question after cooking and Home's card, in English and French.

**Owner checks**
- [ ] Make a recipe for more people than usual, **I made it** → **Update the inventory**: **Any leftovers?** suggests the extra portions; add them. They show on Home under **Leftovers to eat** with a date 3 days ahead.
- [ ] On Home, **Ate a portion**, then **Freeze**: the portions go down, then the leftovers leave the card and show in the Freezer.

## Leftovers, first part continued: reminders and "These are leftovers" (owner answers 2026-12-20, branch `leftovers-alerts`, merged 2026-12-20)

The owner's answers: leftovers keep 3 days in the fridge and their reminder goes inside the morning expiry alert (no separate setting).

**Built**
- **Morning alert:** leftovers in the fridge come the day before their last day and on the last day, even when the household's "days before" is 0. The alert for a single leftovers item says "Leftovers: Beef chili: eat by tomorrow" (or "last day") and "Or freeze them: they keep about 2 months." Leftovers in the freezer are ordinary food. The same rule in the Android app's alerts planned on the phone.
- **Add an item → These are leftovers:** one tap sets the Leftovers category, portions and the fridge, then puts the cursor in the name; the item keeps like leftovers whatever it is called.
- No new database column: a leftover is an inventory item in the Leftovers category (database function `due_expiry_alerts` changed only).

**Verified here**
- Database test: leftovers in the fridge the day before and on their last day with "days before" at 0, the frozen ones only on their own day. Push wording test (English and French), the Android planner rule, the form button (focus on the name). All app tests (498), function tests (200), database tests (182 passed, 12 skipped), lint and types.

**Owner checks**
- [ ] Add an item, tap **These are leftovers**: the category, portions and Fridge are filled in.
- [ ] The morning before leftovers' last day, the alert lists them ("eat by tomorrow").

## Leftovers, part 3: restaurant mode (owner answers 2026-12-20, branch `restaurant-mode`, merged 2026-12-20)

**Built**
- **Week plan → Eating out**: any meal (breakfast, lunch or supper) of any day can be a restaurant or takeout instead of a recipe, with an optional name ("Sushi place", at most 60 characters). The form now also asks which meal for a recipe (it was always supper). With no saved recipe, the form offers the meal out only.
- A meal out needs nothing from the shopping list, gets no thaw reminder, and **Plan with the AI** counts it as planned: no recipe for it and no leftovers lunch from it.
- **Home → On the menu today**: "Supper · Restaurant: Sushi place" with **We’re back: any leftovers?** → **Did you bring leftovers home?**: what it is (starts with the planned name), portions (1 to 6), Fridge or Freezer, **Add**, or **No leftovers**. The leftovers become an item like the ones after I made it ("Restes : Pad thai", or "Restes du resto" with no name; 3 days in the fridge), with Undo. Once answered, this phone doesn’t ask again for that meal.
- Database: a plan line may have no recipe when it is a restaurant (`restaurant`, `name`), once per day and meal; never leftovers. Export data includes it.

**Not done (on purpose)**
- The Recipes tab still suggests supper on a restaurant night: its suggestions are kept for the day and may be for another day; Home already says what tonight is.
- The "Restaurant or takeout" answer of the evening reminder comes with part 2.

**Verified here**
- Database test: a meal out with and without a name, once per day and meal, beside a recipe; refused with a recipe, as leftovers, a recipe line with a name, a blank or 61-character name, another household. App tests: the form (named lunch out, nothing to buy, taken off), no saved recipe, the AI plan leaves it alone, Home (We’re back, typed name, 2 portions, not asked again), No leftovers, blank name in French. All app tests and function tests pass, lint and types. Accessibility check (local, both languages): the week plan with a meal out and Home’s question, no problems.

**Owner checks**
- [ ] Week plan → **Eating out**, name "Pizza", today’s supper: it shows under Today; **Add missing** doesn’t count it.
- [ ] Home → **We’re back: any leftovers?** → 2 portions → Add: they show under **Leftovers to eat**. Reopen Home: no question.

## Leftovers, part 4: lunches with leftovers or no cooking (owner answers 2026-12-20, branch `no-cook-lunches`, merged 2026-12-20)

**Built**
- **Recipes → Filters → No cooking** (remembered with the other filters): no stove, oven or barbecue; the microwave and the toaster are fine (owner answer). It asks the AI again with the rule, and **Leftovers to reheat** comes first: the leftovers in the fridge, with no AI request, "Reheat 2 to 3 minutes in the microwave … until steaming hot (74 °C)", **Ate a portion** and **Freeze**.
- New quick idea **Lunch with no cooking** / « Dîner sans cuisson ».
- **Checked in code, not trusted:** a "no cooking" answer drops any recipe whose steps bake, fry, boil, roast, simmer, sauté, grill (not in the toaster), use a skillet, an oven or a stove, in English or French; "reheat", the microwave, the toaster, "roasted peppers" and « pain grillé » are fine.
- **Plan with the AI → Workday lunches with no cooking:** workday lunches the leftovers don't cover are asked with the rule (their own request); weekend lunches as usual.
- **Home:** a "Leftovers from the day before" lunch says "2 portions in the fridge" when that supper's leftovers were kept, or "No leftovers kept from last night: see Leftovers to eat".
- Recipe prompt **r6**: the no-cook rule is added only to "no cooking" requests; every other request sends the same text as r5. Two AI eval cases (English filter, French quick idea) check that no step cooks.

**Not done (on purpose)**
- Recipes opening on lunch before 14:00 on weekdays (in the plan): the owner chose "always supper, not based on time" on 2026-12-19, so it stays supper until the owner says otherwise.
- "Use other leftovers" and "Remove this lunch" buttons on the lunch line: Home's **Leftovers to eat** is just below, and the week plan removes it.

**Verified here**
- Function tests: the heat check on 30 English and French steps (cooking and not), the no-cook answer drops a cooking recipe, the rule is sent for the filter and the quick idea and kept apart for the day. App tests: the filter (asks again, remembered, cleared), Leftovers to reheat (English and French), the quick idea, the plan option (workday lunches apart), Home's kept portions. App 506, functions 203. Accessibility check (local): Recipes with No cooking, both languages, no problems.
- **AI eval:** run 2026-12-20 in the public repo (run 50638841811): both no-cook cases pass (see "First AI eval in the public repo" below).

**Owner checks**
- [ ] Recipes → Filters → **No cooking**: the ideas need only the microwave; leftovers in the fridge show first under **Leftovers to reheat**.
- [ ] Week plan → Plan with the AI with Lunch and **Workday lunches with no cooking**: the weekday lunches need no stove.

## Leftovers, part 2: the evening reminder (owner answer 2026-12-20, branch `eat-reminder`, merged 2026-12-20)

The owner's answer: "It should just ask if you've eaten anything from the inventory, so if it should be updated." One question a day; no meal picker.

**Built**
- **More → Expiry alerts → Evening reminder** (shown when this phone's alerts are on): **Ask me in the evening if we ate anything from the inventory**, off by default, and **Reminder time** (16:00 to 23:00, default 19:30). Saved on the person's profile, for all their phones.
- **Offered once:** after **I made it** → **Update the inventory**, a phone with alerts on asks **Want a reminder in the evening to update what you ate?** (**Turn on the reminder** / **No thanks**), once.
- **The notification:** "Did you eat anything from the inventory today? Tap to update it." / « Avez-vous mangé quelque chose de l’inventaire aujourd’hui ? Touchez pour le mettre à jour. » Sent by the same hourly job as the morning alert (web push), once a day in the person's time zone. The Android app plans it on the phone like its morning alerts; with the next Android build it has its own notification and never replaces an unread morning alert.
- **Anything to update?** (`/eaten`): **Type it** (opens Type a change: the AI reads it, as before), **Pick from the inventory** (leftovers first, then the fridge, then the rest; a search; each ticked food is **All of it**, counted as used up, or **Some of it** with the amount left; nothing changes before **Update the inventory**), or **Nothing to update**.
- **Home:** after the reminder time, "Anything eaten from the inventory today? Update" until the screen is opened that day (remembered on the phone).
- **Fixed on the way:** a morning alert time of 21:00 never came (the check's 3-hour window wrapped past midnight). Both checks now count the time since the chosen time.
- Database: `profiles.eat_reminder`, `eat_reminder_time` (12:00 to 23:00, whole minutes) and `last_eat_reminder` (server only); `due_eat_reminders()` for the server only.

**Not done (on purpose)**
- The "Restaurant or takeout" answer planned with the earlier meal-picker design: the owner's simpler question replaces it, and restaurant leftovers are asked on Home (part 3).

**Verified here**
- Database tests: the setting (time range, whole minutes, the server's date column closed, not someone else's), off by default, needs a phone with alerts, once a day at the time in the person's language, not before or 3 hours later, 23:00 doesn't run past midnight, signed-in users can't call the function; the 21:00 morning alert now comes. Function tests: the run sends the reminder to each phone and forgets dead phones; the wording in English and French. App tests: order and saves, the Home line rule, the Android plan, the setting, the offer (once, not without alerts), the screen (three answers, pick with All of it and an amount, a bad amount refused, search, French). App 519, functions 205, database 188 passed (12 skipped), lint and types. Accessibility check (local, both languages): the setting, the screen and the pick list, no problems.

**Owner checks**
- [ ] More → Expiry alerts → tick **Evening reminder** and pick the next half hour: within the hour after that time (the job runs once an hour) the notification comes; tapping it opens **Anything to update?**.
- [ ] **Pick from the inventory** → tick a yogurt → **All of it** → **Update the inventory**: it leaves the inventory.
- [ ] After the reminder time, Home shows "Anything eaten from the inventory today?" until the screen is opened.

## Leftovers folded (owner request 2026-12-20, branch `leftovers-fold`, merged 2026-12-20)

The owner: "Leftovers should be in a collapsed list."

**Built**
- Home → **Leftovers to eat** and Recipes → **Leftovers to reheat** (No cooking) are one folded row: the title, then how many and which ("2: Leftovers: Chili, Leftovers: Soup"), and an arrow. Tap to open the list (Ate a portion, Freeze). Folded at first; open or closed is remembered on the phone, apart for Home and Recipes.

**Verified here**
- App tests: folded at first with the count and names, opening remembered, the French row; the existing leftovers and reheat tests open the row first. App 522, functions 205, lint and types. Accessibility check (local, both languages): both rows folded and open, no problems.

**Owner checks**
- [ ] Home with leftovers in the fridge: **Leftovers to eat** is one row with the count and names; tap it to see **Ate a portion** and **Freeze**. Leave it open, reopen the app: still open.

## Leftovers keep a week (owner request 2026-12-20, branch `leftovers-week`, merged 2026-12-20)

The owner: "The default conservation time for leftovers should be a week."

**Built**
- Leftovers and cooked dishes (chili, stew, lasagna, casserole, pâté chinois…) get an estimated date 7 days ahead in the fridge (was 3). The freezer stays at 2 months. Plain "cooked meat" keeps Health Canada's 3 days. Leftovers already in the inventory keep their date; anyone can still change a date.
- The morning alert still warns the day before their last day.

**Verified here**
- App and function tests pass (the leftovers and shelf-life tests now expect 7 days). The shelf-life table was regenerated with its script; only these entries changed.

**Owner checks**
- [ ] I made it → Any leftovers? → add them: Home → **Leftovers to eat** shows a date a week ahead.

## Week plan days show the date (owner request 2026-12-20, branch `weekplan-dates`, merged 2026-12-20)

The owner: "For the week planning, the days should always be shown with the date format, not today and tomorrow."

**Built**
- The week plan page, the **Plan it** day picker on recipe cards and the generator's day choice always show the weekday and date ("Sunday, Dec 20" / « dimanche 20 déc. »; short in the pickers: "Sun, Dec 20"), never "Today" or "Tomorrow". Home's **On the menu today** is unchanged.

**Verified here**
- App tests: the day label in English and French, the picker and the page sections by date. App 521, lint and types.

**Owner checks**
- [ ] Recipes → **Plan the week**: each day reads as a date, today included.

## Price Check sources: chains to tick, flyer scan, price history (owner requests 2026-12-20, merged 2026-12-20)

The owner: "Do A1, A2 and A3." and "Remove the addresses of grocery stores. Just allow to choose which brand to check from the ones that we have prices from".

**Built**
- **More → Stores** is a list of the 8 chains the app has prices for: Metro, Super C, Maxi, IGA, Provigo, Giant Tiger (Tigre Géant), Wholesale Club (Club Entrepôt) and Voilà. Tick a chain to compare it, untick to stop. Each says whether it has online prices too. No addresses, no other stores. Owners and managers tick; others see the list.
- **Online prices** (A3): GroceryPulse's prices for Provigo, Giant Tiger, Wholesale Club and Voilà, as for Maxi and IGA. Every chain asks it, so Metro and Super C show up by themselves the day GroceryPulse adds them.
- **Scan a flyer** (A1): Price Check → Scan a flyer → the chain → a photo or screenshots (up to 4 pages). The new `read-flyer` function asks the AI for the deals and the list line each is for; the person ticks the ones to keep. They become that chain's sale prices on the phone ("Flyer price until Dec 24"), dropped after the flyer's last day. Pages never saved; one photo of the day per page.
- **Price history** (A2): each price kept on the phone is remembered (one a day, the last 8 per item and store, for a year). Price Check shows the usual price, "22% less than usual" from 10% off, and the last price paid from a receipt. A kept price says where it came from: typed, a receipt, a flyer. Export data includes the history.
- Database: the `stores` table loses its address column and its "other" stores; one row per chain; the chain sets the name and website; nothing is edited.

**Verified here**
- App 538 tests, functions 211, database 190 (12 skipped as before), lint and types.
- New tests: the chain list (tick, untick, already there, offline, French), the history (one a day, Québec days, 8 kept, a year, the usual price, the last paid), a flyer price ending on its day, the flyer screen (pick, read, tick, keep, nothing on the list, AI refusal, offline, a "recipes and list" member), the `read-flyer` function (deals, household language, bad input, refund, limit, rights) and the server checks on the AI's deals (prices, dates, list lines, repeats).
- The database change run on a copy with an "other" store and two Maxi rows: the "other" store and the newer Maxi went; IGA, Maxi, Metro and Super C stayed with their chain's name and website.
- Browser: the accessibility check (English and French) covers More → Stores and the two flyer screens: no problems. `e2e/ai.mjs` scans a flyer page: sent at 1536 × 2048 with the list, kept as Maxi sale prices (here with the stand-in AI; CI runs it through the real function with the fake AI).

**On merge**
- The hosted database loses any "other" store (a store added by hand that isn't a chain) and any second copy of a chain, with the addresses. Prices typed for those stores on a phone are no longer shown.
- Deploy Supabase deploys the new `read-flyer` function.
- Done 2026-12-20: CI run 50635702330 and Deploy Supabase run 50635702224 succeeded; the live app serves the flyer scan.

**Owner checks**
- [ ] More → Stores: 8 chains, Metro, Super C, Maxi and IGA ticked. Tick Provigo: it appears in Price Check.
- [ ] Price Check → Scan a flyer → Maxi → a screenshot of this week's Maxi flyer (from maxi.ca): the deals for your list come back with prices and sizes; keep some; Price Check shows "Flyer price until …".
- [ ] Type a price for an item twice on different days, then a lower one: Price Check shows the usual price and "% less than usual".

## First AI eval in the public repo, and fixes (2026-12-20, merged 2026-12-20: CI 50640673788, Deploy Supabase 50640673715)

The owner added `GEMINI_API_KEY` to the public repo and ran **AI eval → all** (run 50635683215).

**Result of that run:** typed updates 94% (3.1 Flash-Lite) and 100% (3.5 Flash-Lite), rename check 100%, recipes 31/35 (89%), ask about the recipe 6/9 (67%). Seven of the eight misses were not the answers:
- six were Google timing out (the app moves to its second AI in that case);
- one was the check itself: "Do not use the sour cream as it has expired" was read as saying to use it.
The two real misses: Valentine's Day gave four banana desserts with nothing of the day, and the no-cook lunch gave one recipe instead of two or more.

**Built**
- The eval asks a busy or timed-out request once more after 20 s and says how many it asked again.
- The answer check ignores a phrase right after a negation (not, don't, never, pas…).
- A failing recipe case lists the recipes the app dropped and why (time, a cooking step).
- Recipe prompt **r7**: a season or holiday recipe names its typical dish or key ingredient in its title; each Valentine's Day recipe has chocolate, red fruit, steak, salmon or a fine pasta (bought if missing). Other requests unchanged.

**Verified here**
- Function tests 213, eval tests (`ai/`) pass, types.
- AI eval on the branch: ask about the recipe **9/9** (run 50638148769); seasons and holidays **4/4** (run 50638698528: "Valentine's Chocolate Banana Smoothie Bowls", "Custard with Berry Coulis"…); all recipes **35/35 (100%)** (run 50638841811, two busy answers asked again). The no-cook cases waiting since the leftovers work (`nocook-lunch-en`, `nocook-prompt-fr`) pass: salads, a chicken melt in the microwave, oatmeal.

**Owner checks**
- [ ] Recipes → Seasons and holidays → Valentine's Day: each dessert has chocolate or red fruit, named in its title.

## Flyer scan in the AI eval (2026-12-20, merged 2026-12-20: CI 50648239640)

The flyer scan had no AI eval: there were no flyer pictures to test with, and real flyers can't be copied into a public repo.

**Built**
- `ai/make_flyers.mjs` draws two flyer pages as phone screenshots, with made-up stores, brands and prices: a French one ("Du 18 au 24 décembre", 4,99 $/lb with 11,00 $/kg printed, 0,69 $/lb with no kg price, 2/7,00 $, a member-card price, dish soap) and an English one ("Valid Dec 26 – Jan 1", 2 for $6, $/lb with $/kg, paper towels).
- `ai/flyer-cases.json`: three cases (French household, English household across New Year, French household reading the English flyer), and `ai/flyer.ts` scores them.
- AI eval option **flyer** (in "all") in both repos' workflows.

**Verified here**
- Eval tests pass; types.
- AI eval run from this session and in the public repo (run 50647635770), 3.1 Flash-Lite: **25/25 checks (100%)** both times: every price right (11,00 $/kg read, 0,69 $/lb → 1.52/kg, 2/7,00 $ → 3.50, 2 for $6 → 3.00), last days right (2027-01-01 across New Year), dish soap and paper towels left out, bread and butter left unmatched, French names for the French household reading the English flyer. Real flyers are busier; this is a baseline that catches a change in the flyer instructions that breaks them.


## Tell the app from Home, and a lighter Home (owner request 2026-12-20, merged 2026-12-20: CI 50667421143, Deploy Supabase 50667421113)

Owner: "There should be a way to just send a prompt like 'We ate X today and threw away Y because they were expired' … 'We bought X today' or 'We ate X at a friend's house/a restaurant, find me a similar recipe and save it'. It should be on the main page, but not be too invading … Maybe look at improving the design at the same time?"

**Built**
- **Home:** one line under the welcome, "Ate, threw out or bought something?", with a send button. Sending opens **Tell the app** (was "Update by text"), which reads the sentence at once. Nothing changes until Confirm, as before. Members who can only see recipes don't get the line.
- **Eaten or thrown out:** the AI now says, for each removed food, whether it was eaten or used up, or thrown out (expired, moldy, gone bad). The row says "Yogurt: thrown out", with two buttons to change it (tap the chosen one again for neither). Confirm counts it in Home → **This month**, like the evening "Anything to update?" screen.
- **Food eaten away from home** is not taken out of the inventory.
- **A recipe like a dish eaten out:** when the sentence asks for one, the page shows **A recipe like "butter chicken"**, found with one recipe request (Recipes chat). When the sentence says to save it, the first one is saved at once ("“Butter chicken” is saved in your recipes", with a link). The other ideas are folded under it. With a recipe on the page, Confirm stays on the page ("Inventory updated.").
- **Home is lighter:** the "signed in as" card became the person button at the top right, as in the mockup. The tiles are a little shorter.
- Typed-update prompt v7: `removed_as` per removal and an optional `recipe` (dish, save). A function deployed before this answers as before: the app treats both as missing.

**Verified here**
- App 553 tests (7 new in `Tell.test.tsx`, including French), functions and eval 222, database 190; lint, types.
- Browser: `e2e/ai.mjs` (MOCK_AI) now sends "We finished the milk" from Home's line and checks "Milk 2%: eaten or used up". `e2e/a11y.mjs` covers Home with the line and Tell the app with a recipe, in English and French: no accessibility problems.
- AI eval, typed updates (20 sentences, 4 new: eaten plus thrown out, thrown out in French, a restaurant dish to find and save, a dish at friends' plus milk bought): **3.1 Flash-Lite 20/20 (100%)**; 3.5 Flash-Lite 18/20 (one busy answer, one old "Patates" miss), both above the 90% target.
- Recipe eval, 2 new cases (a recipe like butter chicken, like pâté chinois): 2/2, the first recipe is the dish.

**Owner checks**
- [ ] Home: type "We ate the leftovers and threw out the yogurt, it was expired" and send. The review shows the leftovers as eaten and the yogurt as thrown out; Confirm, then Home → This month counts both.
- [ ] Type "We bought 2 liters of milk today": the milk is added (or added to the milk you have).
- [ ] Type "We ate butter chicken at a restaurant, find a similar recipe and save it": a butter chicken recipe shows and is in Recipes → Saved recipes.
- [ ] Home still reads well on the phone, and the person button at the top right opens your household.

## Food pictures like the mockup (owner request 2026-12-20, merged 2026-12-20: CI 50681741145)

Owner: "In this mock-up you have really nice images, I want that kind of images too."

**Built**
- **A picture per food:** 113 Microsoft Fluent Emoji 3D pictures (MIT) replace the 15 flat category pictures. The food's name picks the picture, in English or French ("Lait 2 %" is milk, "Beurre d'arachide" is peanuts); a food with no match keeps its category's picture.
- Shown in the inventory, Home (expiring soon, leftovers), the photo and typed reviews, the item form, the alert page and, new, the shopping list.
- **Recipe cards** open with a picture of the dish (soup, pasta, tacos…), else of their main food.
- The pictures are separate files, cached for offline use (about 500 KB); `data/food-pictures/build.py` makes them again.
- Not photos: real dish photos would need paid generated pictures or stock photos (DECISIONS).

**Verified here**
- App 558 tests (5 new in `FoodPictures.test.ts`: every picture exists, English and French names, whole words, category fallback, recipe dish first), functions 222; lint, types.
- Build: 113 pictures as files, main script 512 KB as before.
- `e2e/a11y.mjs`: no accessibility problems in English and French; screenshots of the inventory, Home, the shopping list and recipe cards checked.

**Owner checks**
- [ ] Inventory, shopping list and Recipes show a picture for each food and dish (PHONE-TESTS E11).
- [ ] With airplane mode on, the pictures still show.

## Recipe pictures on the recipe lists (2026-12-20, merged 2026-12-20: CI 50687973375)

Follow-up to the food pictures: the one-line recipe rows now show the dish's picture too.

**Built**
- Saved recipes and favorites, the week plan and Home's "On the menu today" show the dish's picture beside each recipe; a favorite's star sits on the picture's corner.
- A meal out shows its picture too (sushi for "Sushi", a plate when the name says nothing).

**Verified here**
- App 558 tests (the saved-recipes test checks the row's picture); lint, types.
- `e2e/a11y.mjs`: no accessibility problems in English and French; screenshots of saved recipes, the week plan with a meal out, and Home checked.

**Owner checks**
- [ ] Recipes → Saved recipes and favorites, and the week plan: each recipe shows a picture of the dish.

## Food pictures on the last lists (2026-12-20, merged 2026-12-20: CI 50692419911)

**Built**
- Choose ingredients, the "I made it" review (what is left after cooking) and the shopping list's regulars show each food's picture.

**Verified here**
- App 558 tests; lint, types. `e2e/a11y.mjs`: no accessibility problems in English and French; the three screens checked in screenshots.

**Owner checks**
- [ ] Recipes → Choose ingredients, and List → Regulars: each food has its picture.

## Price Check: each item with its picture (2026-12-20, merged 2026-12-20: CI 50695996479)

**Built**
- Price Check → Prices by item: each item's card opens with its picture, as in the mockup.
- Shopping lines, regulars and Price Check share one rule: the food's own picture, else its store aisle's (the regulars showed a plate before).

**Verified here**
- App 559 tests (a new one for the aisle fallback); lint, types. `e2e/a11y.mjs`: no accessibility problems in English and French; Price Check checked in a screenshot.

**Owner checks**
- [ ] Price Check: each item in "Prices by item" shows its picture.


## Dishes cooked at home, from Tell the app (2026-12-21, merged 2026-12-21: CI 50712983795)

Owner report: “Nous avons mangé un potage aux carottes pour souper avec une pizza au fromage congelé…” gave different answers each time (pizza kept, pizza dough taken instead, the soup's leftovers missing, carrots and onions never taken off).

**Built**
- Typed-update prompt v8: a dish cooked at home goes in a new `cooked` list and its ingredients are not guessed; a ready-made food heated as it is (frozen pizza) is removed itself and never matched to an ingredient (pizza dough); leftovers made are added as “Restes : <le plat>” / “Leftovers: <the dish>” in portions; leftovers eaten go down to the portions left, or are removed when none is left.
- New leftovers are never added to another dish's leftovers (each dish its own item).
- Tell the app → **What you cooked**: for each dish, the saved recipes that match it come first; with none, the app looks for recipes at once (one recipe request). Pick the closest, say how many portions were made (the amounts follow), then fix what is left of each ingredient, add food the recipe didn't list (**Also used something else?**), and **Update the inventory**. Food the sentence's own changes already took care of is left out, so nothing comes off twice. **Skip** takes nothing off; a recipe found this way can be saved.

**Verified here**
- AI eval, text (23 sentences, 3 new: the owner's sentence in French, a stew, a heated pizza): 3.1 Flash-Lite 23/23 (100 %), 3.5 Flash-Lite 21/23 (it once took the pasta leftovers off instead of down to 1 portion, and once took the beef off on top of the stew). The owner's sentence on 3.1 Flash-Lite gave the same right answer 6 times out of 6 (before: carrots taken off 5 times out of 6, onions never, leftovers without “Restes”).
- App 563 tests (cooked dish: recipes found, picked, portions, added food, items left out, saved recipes first in French, skip; dish matching), functions 226 tests, lint, types.
- `e2e/ai.mjs` (MOCK_AI): “We made a pea soup” finds recipes and takes the peas off. `e2e/a11y.mjs`: no accessibility problems in English and French; the new screen checked in a French screenshot.

**Owner checks**
- [ ] PHONE-TESTS E12: type the carrot soup sentence again (with food you have) and check the pizza, the tomatoes, the leftovers and the soup's ingredients.

## GroceryPulse: prices labelled as city estimates, and estimates from your own prices (2026-12-21, merged 2026-12-21: CI 50712983795)

GroceryPulse answered the owner's report (Metro and Super C missing).

**Built**
- Each online price reads “City estimate for the chain, read on <date> (GroceryPulse)”.
- Price Check → Summary: a line saying online prices are city-level estimates for each chain (dates under each price, “—” for no price), with a link to GroceryPulse.ca.
- Share the plan: GroceryPulse's prices are marked with * and a last line credits GroceryPulse.ca with its link.
- The Metro and Super C notes (the city card, README, docs/PRICES.md, the code) now give GroceryPulse's reasons: Metro can't be tied to the city, Super C isn't followed, no date for either; they will show on their own if added.
- Owner idea, estimates: GroceryPulse has no Metro or Super C prices in any of its 16 cities (checked), so they can't come from another city. Instead, a missing Super C or Metro price is estimated from that store's own regular prices on this phone (typed or receipts) compared with another chain's online prices for the same foods, only when at least 3 foods agree within 20 %. Shown as “≈ price” with how the estimate was made; marked ≈ in a shared plan; the price form opens empty for it.

**Verified here**
- App 563 tests (Price Check: the estimate label, the Summary note and link, typed-only plans not credited; the plan marks online prices; an estimate from 3 agreeing foods, none when they don't agree; the agreement rule), lint, types; `e2e/a11y.mjs` Price Check with a city in English and French.

**Owner checks**
- [ ] Price Check with a city chosen: the online prices say “City estimate for the chain”, and the Summary links to GroceryPulse.ca.
- [ ] After a Super C receipt scan (or 3 Super C prices typed for milk, eggs, butter…), with a city chosen: a list food with a Maxi or IGA price but none at Super C shows “≈” and how it was estimated.

## Recipe filters like recipe sites: cuisine, main ingredient, kind of dish, equipment, meatless (2026-12-21, merged 2026-12-21: CI 50736992069)

Owner request: filters like Italian, Mexican, Thai, sorted the way cooking sites and apps sort recipes. Recipe sites (Ricardo: meal, time, diet, cuisine; Allrecipes and BBC Good Food: dish, ingredient, cuisine, method, diet) sort by meal, time, difficulty, cuisine, main ingredient, kind of dish, cooking method and diet. The app already had meal, time, difficulty and no cooking.

**Built**
- Recipes → Filters: **Cuisine** (Québécoise, French, Italian, Mediterranean, Middle Eastern, Mexican, Caribbean, American, Indian, Chinese, Japanese, Korean, Thai, Vietnamese), **Main ingredient** (chicken and poultry, beef, pork, fish and seafood, eggs, tofu and legumes, vegetables), **Kind of dish** (soups, salads, pasta, pizza, sandwiches and wraps, bowls, stir-fries, stews and curries, gratins, pies and quiches, tacos, meat or fish with sides, cakes and cookies), **Cooked in** (one pot or pan, oven, slow cooker, pressure cooker, air fryer, barbecue) and **Meatless**. Choose as many as you like; a recipe matches one choice in each row.
- Like time and difficulty, they first narrow the recipes on screen, then ask again with them when fewer than 2 are left. They come back as they were left (saved on the phone) and in the Filters summary; Clear filters clears them.
- The AI tags every recipe (prompt r8); the function keeps only the recipes that match, and **Meatless** is also checked against the ingredient names in English and French (chicken broth or fish sauce is not meatless; "vegan sausage" is). Each card shows its cuisine. Saved recipes keep their tags.
- A filter chosen while an answer was loading now still asks again (before, only the first change counted).

**Verified here**
- App 568 tests, functions 230 tests (tags, each filter, the meat check in both languages, the prompt rules, kept answers per filter), lint, types. Two new AI eval cases (Thai and meatless; soup or stew in the slow cooker, in French): AI eval run 50736353185, 3.1 Flash-Lite 5/5 (the new cases and the Spec cases).

**Owner checks**
- [ ] PHONE-TESTS R11: Recipes → Filters → Italian (or Thai): the cards say the cuisine; add Meatless and check no card has meat.

## Ideas from other apps: read steps aloud, at most 1 thing to buy (2026-12-21, merged 2026-12-21: CI 50738412625)

From the similar apps in `docs/PLAN-PUBLIC.md` §10 (Paprika reads steps aloud; SuperCook's "missing one ingredient").

**Built**
- Cooking mode: **Read aloud** on each step not done yet, with the phone's own voice in the app's language. Closing cooking mode stops it. Hidden where the browser has no voice.
- Recipes → Filters: **At most 1 thing to buy** keeps the recipes you can make now or with a single purchase (staples don't count). It only narrows what is shown, no AI request; it comes back as left, and Clear filters clears it.

**Verified here**
- App tests: reading aloud (language, stop on close, hidden without a voice), the filter; lint, types.

**Owner checks**
- [ ] PHONE-TESTS R12: Cooking mode → Read aloud on a step: the phone reads it in French (or English).

## Chef Popote, the app’s chef (owner request 2026-12-21, merged 2026-12-21: CI 50812096658)

The owner chose the name **Chef Popote** from the proposed ideas.

**Built**
- Every suggested recipe card shows **Chef Popote’s tip** with the chef's picture (Fluent Emoji 3D cook, MIT, like the food pictures): one short, practical sentence for that dish (a technique, a timing, a swap; never a health claim), in the household's language. The AI writes it with the recipe (prompt r9), so it costs no extra request. Saved recipes keep their tip, also after editing.
- The question box on cards and in cooking mode is now **Ask Chef Popote** / **Demander à Chef Popote**.
- Push notifications: signed since 2026-12-22, see “Chef Popote signs the alerts and picks a recipe” below.

**Verified here**
- App 571 tests, functions 231 tests, recipe eval scoring 11 (a suggested recipe without a tip fails the eval case), lint, types.

**Owner checks**
- [ ] PHONE-TESTS R13: a recipe card shows Chef Popote's tip under the steps; the Ask button says **Ask Chef Popote**.

## Food saved this month (2026-12-21, merged 2026-12-21: CI 50813144435)

From the similar apps in `docs/PLAN-PUBLIC.md` §10 (Kitche shows the food and money saved).

**Built**
- Home → **This month** adds a line: **90% eaten rather than thrown out**, with last month's share when last month counted anything (**(last month: 85%)**). A share, not a count, so the second day of a month compares fairly with a whole month. No database change: the same monthly counts, read for two months.
- **No money amount:** prices stay on the phone and the monthly counts don't say which food was eaten, so any dollar figure would be made up.

**Verified here**
- App 572 tests (the share, last month in English and French, the month before January), functions 230, lint, types.

**Owner checks**
- [ ] PHONE-TESTS H11: after removing a few items as eaten or thrown out, Home → This month shows the share eaten.

## Help and feedback, better crash reports (owner request 2026-12-21, merged 2026-12-22: CI 50953392573)

**Built**
- **More → Help and feedback:** 8 common questions, and **Send feedback** (a problem, an idea, something else). The technical details that go with it are shown and can be left out; an answer by email only if ticked. 5 messages a day per person, kept 180 days. The owner reads them in the Supabase dashboard (schema `support`).
- **Error log:** each line says which kind of app it came from. Errors outside a screen are logged too. Still no message, name, food or person.
- **Android app:** its own crashes are saved on the phone (error type, code lines, version; never the message) and sent at the next opening. If the page's process dies, the app opens its screen again instead of closing.
- The privacy notice (More → Privacy and your data) says all of this.
- The first feature built by Sonnet subagents and reviewed by the main session (`CLAUDE.md`, "Models and subagents"). The review changed an unsafe food tip, one French sentence, when a crash is sent after signing in, and the database guard's list.

**Verified here**
- App 601 tests, functions 234 (one ties the daily limits in the help text to the real ones), database 198, lint, types. The Android app builds with the real Android tools (run 50953392646); its crash capture has not run on a phone.

**Owner checks**
- [ ] PHONE-TESTS D3 (help and feedback) and, with the Android app, N3.

## Chef Popote signs the alerts and picks a recipe (owner request 2026-12-22, merged 2026-12-22: CI 50957398922)

**Built**
- **Expiry alerts** end with Chef Popote: “Expires tomorrow. Chef Popote has ideas for it.” The food still comes first (phones cut long texts). Web push and the Android app say the same. Not signed: the leftovers alert (it says to freeze them) and the evening reminder.
- **The alert screen** has **See Chef Popote's ideas**: Recipes opens at Choose ingredients with that food ticked. The AI is asked for that food only on **Suggest with the AI**.
- **Home → Chef Popote's pick:** one lunch or supper out of the suggestions already kept for today: the one using the food that expires soonest, then the fewest things to buy. Food past its date never counts. It opens the full card (save, plan, I made it, Don't suggest again). **No AI request, ever:** with no suggestions yet today, Home shows a link to them instead. Hidden when supper is already planned or there is no food. Works offline with what the phone saw earlier that day.

**Verified here**
- App 612 tests, functions 234, database 199 (the pick's query: only today's default suggestions, only in one's own household), lint, types, every screen audited in English and French, phone-size pictures looked at in both. The audit found a skipped heading level on the pick's page: fixed.

**Owner checks**
- [ ] PHONE-TESTS W3 (the pick) and A3 (the signed alert).

## Crisp screens and the A-to-Z review (owner request 2026-12-22, merged 2026-12-22: CI 50968825146)

**Built**
- **Every screen lighter:** one filled button, what you came for first, the rest behind a folded row. Nothing was removed. Why and how: `docs/DECISIONS.md`, "Crisp screens".
  - Home: Expiring soon right under the tiles, one line for "Up to date". Inventory: finish a food from its row, with Undo. Scan and review: Confirm always in reach. Recipe card: Cooking mode first, the less used actions under More. Price Check: one row per item. Shopping list: cards by aisle, what is in the cart at the bottom, suggestions while typing, screen kept on. Week plan: the days first. Settings: folded sections.
- **Bugs found and fixed,** the main ones: a change made on another phone while an item was open was overwritten; a meal planned on another phone showed no recipe; Android's Back button left the page instead of closing cooking mode or a photo; Price Check could load forever offline; signing out could leave the phone's alerts on; a left household stayed on the phone.
- **Food safety:** corrected keeping times, and leftovers no longer matched to the wrong food.
- **Security:** see `docs/DECISIONS.md`, "Security review (2026-12-22)".
- **Docs:** shorter README, the features in `docs/GUIDE.md`, phone checks reworded for the new screens.

**Verified here**
- App 677 tests, functions, `ai/` and database tests, lint, types. Every screen audited in English and French at 412 px and 360 px. Scan, live sync, offline and invitation flows in a real browser. CI 50967930296.

**Owner checks**
- [ ] PHONE-TESTS I7 (finishing a food; the same food on two phones), L2 (the list in the store), R5 (the phone's Back button).

## Second review pass, after the merge (owner request 2026-12-22, merged 2026-12-22: CI 50972646763)

Six reviews of the merged app: the screens, the code (two), the texts and documents, security, and someone using the app by hand on two phones. No lost data, no way into another household's data and no leaked secret found. What they did find is fixed:

**Fixed**
- **A photo review is no longer lost** when you leave the screen before Confirm (Back, another tab): it is there when you come back, for 2 hours, while the app stays open.
- **Undo** works again the second time a food is finished; "Ate a portion" and "All eaten" on leftovers have an Undo. Leftovers not counted in portions say **All eaten**.
- **Recipes:** a card being used no longer disappears or moves when the inventory changes; scrolling in cooking mode no longer asks for new ideas; cooking ticks start fresh after "I made it"; **Remove from saved** asks first and says when planned meals go with it.
- **Week plan:** "Add missing items" leaves out what is on the list already; leaving the page while the AI plans the week no longer allows a second run.
- **Shopping list** says when it can't load, with Try again, instead of waiting forever.
- **Two deals for one line** on a flyer: only the cheapest is ticked. An online price is no longer filled in as if typed by hand.
- **Groceries photo:** what was saved is ticked off the list even when the rest failed.
- **Android app:** its planned alerts stop when you sign out or leave the household.
- **Item form:** moving a food clears its old estimated date; ".5" is accepted, an impossible amount is refused at the field.
- **Less crowded:** one filled button per screen where two were left, the alerts question at the bottom of the inventory, more room for the text in the photo review.
- **Texts:** the privacy page lists everything the app really keeps and sends; Help says that official guides give leftovers 3 to 4 days, less than the app's week.
- **Security:** `docs/DECISIONS.md`, "Security review, second pass".
- **Documents** matched to the app; `docs/SPEC.md` has a table of what was added after the plan.

**Verified here**
- App 699 tests, functions 260, `ai/` 129, database 207; lint and types. New automatic checks: no photo is ever stored or logged, no names or emails go to the AI, the expired-food rule is in every recipe request, usage counts are cleaned up. Every screen audited in English and French at 412 px and 360 px. Scan, live sync and offline in a real browser.

**Known and left as is**
- An expired food named only in a recipe's *steps* is not caught by the app; the AI is told never to use one, and the ingredient itself is shown as missing.

**Owner checks**
- [ ] PHONE-TESTS P1 step 4 (leave the photo review and come back).

## Opened food, ½ left, faster start, recipes one at a time (owner request 2026-12-22, merged 2026-12-22: CI 51067889729)

**Built**
- **Opened today / Opened on** in the item form, and **½ left** beside "Used it all" in the inventory, with Undo.
- **The app opens faster:** screens and languages load when needed, then in the background; the last household shows at once.
- **Recipes appear one by one** as the AI writes them, still one AI request per set.
- Why and how: `docs/DECISIONS.md`, "Opened food, faster start, recipes one at a time".

**Verified here**
- App 747 tests, functions 288, `ai/` 146, database 208; lint and types. Scan, recipes, live sync, offline and invitation flows in a real browser; every screen audited in English and French.
- Start-up on a simulated mid-range phone (median of 5): opening again 1.04 s → 0.60 s; first visit, signed in 3.5 s → 2.9 s.
- Real Gemini, two runs: first recipe after 2.3 s of 8.6 s; and 9.8 s of 17.9 s when the first model was busy.

**Owner checks**
- [ ] PHONE-TESTS I8 (opened food, ½ left), R14 (recipes one at a time, and the usage page), H12 (opening the app).

## Crisper inventory rows, and fixes from a review of the new features (merged 2026-12-22: CI 51100367318)

**Built**
- **Inventory rows:** the amount beside the name, months instead of "180 days", ½ ¼ ¾ for counted things. Nearly every row is now two short lines on a small phone.
- **Opened food:** Health Canada's times for milk, yogurt, cottage cheese (3 days) and butter (3 weeks). Units typed in French ("pot", "boîte") count as things too.

**Fixed** (an independent review of the features merged the same day; why: `docs/DECISIONS.md`, "After the review of the new features")
- Recipes: a filter whose request failed asked again without end (an older bug); leaving the tab mid-answer used a second request.
- A change made in the first second, on the phone's old copy, could replace a date typed on another phone.
- On weak signal, an error screen could replace the screen in use about 25 seconds after opening.
- A can or carton opened in the pantry kept its unopened date, up to 3 years.
- A language file that failed to load once showed bare codes instead of texts, and a store could be saved under a code.
- The calendar icon in the date boxes was black on dark, and the tick boxes bright white: both now fit the dark screens.

## Money saved this month, app icon shortcuts (owner request 2026-12-22, merged 2026-12-22: CI 51112401311)

**Built**
- **Home → This month:** a line like **About $25 saved, $3 thrown out**; a tap explains it. Worked out on the phone, no price in the database.
- **Icon shortcuts:** touch and hold the app's icon for **Shopping list**, **Take photos** and **Type a change**, in English or French and in the app's colour; the same in the Android app.
- Why and how: `docs/DECISIONS.md`, "Money saved, an estimate" and "App icon shortcuts".

**Verified here**
- App 771 tests, the database tests, lint and types; every screen audited in English and French; the scan flow in a real browser; the Android app builds (run 51110607783).

**Owner checks**
- [x] PHONE-TESTS H13 (money saved) and H14 (icon shortcuts) (owner, 2026-12-22: both work).

## Expires soon filter in the inventory (owner request 2026-12-22, merged 2026-12-22: CI 51122293395)

**Built**
- **Expires soon** beside the inventory's search: only the food past its date or within 3 days, the soonest first, together with the places and the search. **View all** under Home's Expiring Soon opens it.
- While it is on, **Clear the fridge…** is hidden: it empties the whole place, not the few foods shown.

**Verified here**
- App 772 tests, lint and types; every screen audited in English and French. The app tests also pass with the date set to New Year's Eve, New Year's Day, both clock changes and February 29.

**Owner checks**
- [ ] PHONE-TESTS I9.

## Usual amounts, and the aisles in the order of your store (owner request 2026-12-22, merged 2026-12-22: CI 51125397326)

**Built**
- **Regulars:** each has an amount, set when added; tap one to change its name, amount or aisle, or to remove it. Grouped by aisle, like the list.
- **Aisle order:** a page to put the aisles in the order of the store, for the whole household.
- **Fewer foods in Other,** and a new aisle for paper, cleaning and care products.
- Why and how: `docs/DECISIONS.md`, "Usual amounts and the order of the aisles".

**Verified here**
- App 780 tests, the database tests (members change the regulars and the order, outsiders can't), lint and types; every screen audited in English and French, with an aisle dragged by touch.

**Owner checks**
- [ ] PHONE-TESTS L3.

## Fixes from the review (2026-12-22, merged 2026-12-22: CI 51131218085)

**Built** (why: `docs/DECISIONS.md`, "Fixes from the review of 2026-12-22")
- **List and prices:** buying peanut butter no longer ticks "Butter"; an old sale price stops winning; a slow price site no longer hides the prices typed on the phone; adding a recipe's missing items twice no longer doubles them; a failed tick is said at the bottom of the screen.
- **Recipes and week plan:** a supper with leftovers planned opens with its extra portions; Plan it uses the recipe's own meal; a meal cooked today isn't bought for again; an ingredient two meals need shows both amounts; "I made it" takes from the second container when the first isn't enough.
- **Inventory:** Undo works for each of several quick removals; a scan no longer moves back food moved on the other phone; two kinds of milk are told apart by name; "I froze 4 of the 6 eggs" leaves 2 in the fridge; Home shows what can still be eaten in time first.

**Verified here**
- App 795 tests, functions 289, lint and types; every screen audited in English and French. AI eval of typed sentences (prompt v9): 25 of 25, two of them new.

**Owner checks**
- [ ] PHONE-TESTS T4.

## No more black screen when a file doesn’t come (2026-12-22, merged 2026-12-22: CI 51131218085)

**Why:** GitHub's screen check failed twice in a day (CI 51122293395 and 51126934568) on a page that stayed empty. Not reproduced here in 1,849 openings, so its exact cause isn't proven. Looking for it showed a real gap: when one of the app's first files fails to download (a first opening on a weak signal), the screen stayed black for good.

**Built**
- The app reloads once by itself, then shows "The app could not load. Check your connection, then try again." with a button.
- The screen check now prints what was on the screen, and the files that failed, when a step gives up.

**Verified here**
- Each of the 13 files of the start made to fail once and twice: the app opens, or says so. Added to `e2e/offline.mjs`, so GitHub checks it at each change.

## Timers outside cooking mode, one entry for frozen food (owner answers 2026-12-22, merged 2026-12-22: CI 51168446275)

**Built**
- Step timers go on after leaving cooking mode: a thin bar at the top of every screen shows the time left, the dish and the step, and rings there.
- **Freeze** in the scan review joins the food already in the freezer, or moves its fridge entry there. A food typed into the freezer adds to the same one. The line under the food says what will happen before saving.

**Verified here:** 800 app tests, types and lint; every screen in English and French with the accessibility check, including a timer that survives a change of page and a reload.

**Owner checks:** R15 and P7 in `docs/PHONE-TESTS.md`.

## Small gaps and a second look at the day's changes (2026-12-22, merged 2026-12-22: CI 51173108398)

An independent review of everything merged today found four bugs; the rest are gaps left from the earlier reviews.

**Fixed**
- **Freeze:** the same food in a fridge and a freezer photo of one scan, or named a bit differently, is now one entry. If the connection drops in the middle, trying again doesn't count it twice.
- **Shopping list aisles:** jams, sauces, powders, fish sticks, pizza dough, raisin bread and similar foods were with the food they are made from. Of 113 tricky names tried, 30 were misplaced and are fixed.
- **Timers:** "Time's up" could disappear if the app reloaded before anyone looked.

**Better**
- **Undo** after removing all the checked items; they come back checked.
- A food already on the list isn't added twice: the app says it is there.
- **On the menu today:** a tap opens that recipe, not just the week plan.
- Price Check asks for missing estimates together: a slow answer no longer holds up the others.

**Verified here:** 804 app tests, types and lint; every screen in English and French with the accessibility check.

## Foods we don't like (owner request 2026-12-22, merged 2026-12-22: CI 51178529197, live)

**Built:** More → Food and recipes → **Foods we don't like**: add foods (several at once with commas), tap one to remove it. Every recipe idea leaves them out, unless you ask for one by name or pick it. Shared by the household; included in Export data and named in the privacy notice.

**Verified here:** 806 app tests, 291 function tests, 210 database tests (a member can, another household can't), types and lint; the real AI on three hard cases, 3 of 3 (a disliked food in the fridge that expires first, French names for an English inventory, and a request that names the disliked food); every screen in English and French with the accessibility check.

**Owner check:** R16 in `docs/PHONE-TESTS.md`.

## Change a recipe by asking (owner request 2026-12-22, merged 2026-12-22: CI 51183653505, live)

**Built:** at the top of **Edit the recipe**, a box to tell Chef Popote what to change (“Make it vegetarian, for 6 people”). The form fills in with every change that follows (ingredients, amounts, steps, time, servings, name), a short list says what changed, and **Undo this change** puts it back. Nothing is saved before **Save the changes**.

**Verified here:** 811 app tests, 301 function tests, 210 database tests (12 more run on GitHub), types and lint; no names or emails reach the AI; the real AI on 14 cases, 13 of 14 in the last run (vegetarian, vegan, no cream, no nuts, slow cooker, half or double, French and English, a request that isn't about the recipe, an unsafe one); every screen in English and French with the accessibility check.

**Owner check:** R17 in `docs/PHONE-TESTS.md`.

## Searching "oeuf" finds "Œufs" (owner report 2026-12-22, merged 2026-12-22: CI 51188000631, live)

**Built:** œ and oe count as the same letters in the inventory search, the saved recipe search, Choose ingredients and wherever the app compares food names. A recipe that says "Oeufs" now also recognizes the "Œufs" in the fridge.

**Verified here:** 813 app tests and 302 function tests, new ones with both spellings; types and lint.

**Owner check:** I10 in `docs/PHONE-TESTS.md`.

## Back to the current step in cooking mode (owner request 2026-12-22, merged 2026-12-22: CI 51190115930, live)

**Built:** in cooking mode, scrolled away from the current step, a **Back to step N** bubble at the bottom takes you back to it.

**Verified here:** 814 app tests (one new: when it shows, where it goes, when it leaves), types and lint; the real scrolling in a browser in English and French, with the accessibility check.

**Owner check:** R18 in `docs/PHONE-TESTS.md`.

## "Which meat?" and small gaps (owner requests 2026-12-23, merged 2026-12-23: CI 51206879640, live)

**Built:**
- **Which meat?** A recipe that only says "meat", "poultry" or "fish" asks which one, with the household's first; the AI adjusts the amount, steps, time and safe temperature, for this time only. "Vegetables", "fruit", "cheese", "pasta", "beans", "nuts", "herbs" and "broth" ask on one small line. Any food of that kind at home counts as "You have".
- **Health Canada's safe temperatures** in the AI's instructions for suggestions, questions and changes (it gave the American 63 °C for pork).
- **Shopping list:** a pencil on each line to change its name or amount.
- **New food on an item past its date:** the review says so; **The old one is gone** replaces it with a new date.
- **Inventory search** in any word order, plurals ignored; **Price Check** says when an item's only price is an old sale.

**Verified here:** 824 app tests and 302 function tests, types and lint; the new screens in a browser in English and French, with the accessibility check; the real AI: suggestions 42 of 42, questions all, changes 16 of 18, then 6 of 6 on the two that failed and the four "Which …?" cases after one rule was narrowed (74 °C for chicken, 71 °C for beef and pork).

**Owner checks:** R19, L4 and I11 in `docs/PHONE-TESTS.md`.

## Times once opened, and a round of fixes (owner requests 2026-12-23, merged 2026-12-23: CI 51214431507, live)

**Built:**
- **Opened on** now has a time for cream, tofu, hummus and plant drinks (a week) and sour cream (2 weeks). Hummus, deli meat and the like start again from the day they are opened. "Lait d'avoine" is no longer taken for cow's milk.
- **Safe temperatures:** a note when a step stops poultry, pork or ground meat below Health Canada's temperature. °F below 200 are shown in exact °C, and both ends of "350-375 °F" are converted.
- **Which meat?** leaves the recipe's other general ingredients alone, keeps the link to the recipe's page, uses the servings shown, and follows an edit of the recipe. **I made it** can add the food really used.

**Fixed:**
- Shopping list: a line changed on both phones keeps both changes; a line removed on the other phone closes the form and says so; renaming to a line already there says so.
- Price Check: no more price of another food ("chicken broth", "coconut milk"); a price's day no longer shows a day early.
- Alerts: leftovers say "eat by tomorrow" only when it is true. Timers: "1 hour and 30 minutes" is one timer. Amounts: "1-1/2 cups" is one and a half.
- Inventory: "pois" no longer finds "Poires"; "2 cans" and "1 boîte" add up; "The old one is gone" also shows when the units differ.

**Verified here:** 852 app tests and 303 function tests, types and lint; the screens in a browser in English and French, with the accessibility check; the real AI on recipe changes: 17 of 18, with all four "Which …?" cases passing (before, one of them also replaced the meat); the one that failed (steps reworded when doubling a recipe) passed when run again.

**Owner checks:** I12, R20 and L5 in `docs/PHONE-TESTS.md`.

## Yogurt and kefir keep Québec's 2 weeks (owner choice 2026-12-23, merged 2026-12-23: CI 51216814332, live)

**Built:** yogurt and kefir keep 14 days once opened (they had 3 days and 1 day), and a new one starts at 14 days instead of 7. Dates already saved change only when the item is opened, moved or edited.

**Verified here:** 853 app tests, types and lint; two weeks from the day opened, and for items added before this change.

## Fixes: names, scans, prices, week plan and alerts (owner requests 2026-12-23, merged 2026-12-23: CI 51221251283, live)

**Fixed:**
- **Food names:** pâté and cretons are no longer pasta (5 days, Québec's guide); tourtière, pâté chinois, meatloaf, sushi and others have their own time; "confiture de fraises" is jam and "sauce aux canneberges" a sauce.
- **Photo scans:** leaving while photos are read keeps what was read; **Try the unread photos again** sends only those and leaves your changes alone. An amount that isn't a number is said, not dropped. The parts of a long receipt that overlap count once.
- **Price Check:** the usual price comes back after a flyer; a flyer that hasn't started shows "Flyer price from …" and waits. The last receipt store is proposed, and an unsaved flyer is kept.
- **I made it and leftovers:** amounts in lb and g are taken off each other, "½" and "1 1/2" are read, a saved recipe is marked as cooked.
- **Week plan:** statutory holidays are days off; removing a supper removes its leftovers lunch; editing a recipe saved for the week keeps it.
- **Coming back to the app** refreshes the food, the list and who may do what. Tapping an alert opens the right page, and alerts follow the app's language.

**Verified here:** 906 app tests, 305 function tests, 151 eval tests, types and lint; every screen in a browser in English and French, with the accessibility check; the real AI on flyers: 28 of 28, start dates included.

**Owner checks:** I13 and P8 in `docs/PHONE-TESTS.md`.

## What was found in each photo (owner request 2026-12-23, merged 2026-12-23: CI 51224144839, live)

**Built:** at the top of the scan review, folded, **What was found in each photo**: each photo with its food and about how many packages weren't recognized, **Look again** (the AI looks for what it missed) and **Add food** (typed by hand). Both add to the list below; what you already checked or changed stays.

**Verified here:** 915 app tests (9 new), function tests, types and lint; the section in a browser in English and French, with the accessibility check; the real AI on the 6 photo cases: 90% right and 77% found at first, 84% found with a second look (83% right).

**Owner check:** P9 in `docs/PHONE-TESTS.md`.

## Undo, coming back, and one-tap removal on the list (owner request and review fixes 2026-12-23)

**Built:**
- **Shopping list:** a bin beside each line takes it off in one tap; Undo brings lines back one by one.
- **Undo in more places:** a food removed from its own page, leftovers frozen by mistake, a meal taken off the week plan (with its leftovers lunch). After a food is finished, the same bar offers **Add to the shopping list**.
- **Back finds what was typed:** adding or editing a food or a recipe, and the changes proposed in **Tell the app**.
- **Recipes asked for stay** when you change tabs (chat, chosen ingredients, More suggestions, a recipe read from a link or a photo), and so does Chef Popote's last answer. This also saves AI requests.
- **Tell the app:** "We bought milk" ticks milk off the list, and without an amount it can be added as another item (before, it was a dead end).
- **Fixes:** a new screen opens at its top; a scanned can or box of pasta goes in the pantry with the right category; "1/2 hour" in a step gave a 2-hour timer; the regulars refresh when you come back to the app.

**Verified here:** 942 app tests (27 new), types and lint; every screen in a browser in English and French, with the accessibility check.

**Owner checks:** I14, I15 and L6 in `docs/PHONE-TESTS.md`.
