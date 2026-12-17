# Kitchen Inventory & Recipe App: Product Spec

*Handoff document for a development agent. Personal project first, possible product later.*

## 1. Summary

A mobile app (Android first, iPhone later) that tracks what is in a household’s fridge, freezer, and pantry from photos, suggests recipes from it, and helps buy what is missing at the best price among a short list of local grocery stores.

**Users:** a two-person household sharing one inventory (Android first, iPhone later).\
**Region:** Québec, Canada.\
**Languages:** English and French (UI and AI replies).\
**Budget:** as close to free as possible.

## 2. Principles

- **Phone-first and standalone.** The app must work without a PC. No PC is required, and PC mode is out of scope for now.
- **Free tiers by default.** Use free hosted services and a free AI tier. Keep every external service behind a swappable interface.
- **Nothing personal in the cloud.** The shared database holds only inventory, shopping list, store list, household membership, and minimal account data (email, display name, notification subscription). Photos are analyzed and discarded, never stored.
- **Ask, don’t guess.** If the AI is unsure about an item, it asks the user.
- **Human confirms.** AI-detected items are shown for confirmation or correction before being saved.
- **Works on a weak connection.** The app opens and shows the last synced inventory without a connection. Changes need a connection in the MVP.

## 3. Recommended architecture

| Layer | Choice | Notes |
| --- | --- | --- |
| App | Installable web app (PWA), one codebase. See the Development Plan. | Android first. Must be able to run on iPhone later. |
| Shared database + auth + sync | Supabase (free tier) | Real-time sync between household members |
| AI (vision + chat) | Gemini API free tier | Behind an `AIProvider` interface so it can be swapped (another free provider, paid Claude API, or local model later) |
| Price cache | On-device browser storage (IndexedDB) | Short-lived, not in the shared DB |
| Price fetching | Lightweight scraping or flyer sources, run on demand from a server function | See section 7 |

**Known risks**

- Free AI tiers change often (models, limits). The provider interface is mandatory, not optional.
- Free-tier prompts may be used by the provider to improve its products. Send only food photos, inventory text, and recipe prompts, nothing personal. Tell users to keep people and documents out of the photo frame.
- If the app ever becomes a product, usage costs, privacy policy, and free-tier terms must be reviewed.
- If it becomes a product in Québec, privacy law (Law 25) and French-language rules may apply. Get proper advice before launch.

## 4. Data model (shared database)

- **Household**: id, name, members, dietary preference (optional).
- **User**: id, display name, preferred language (en/fr), time zone, days before expiry to notify.
- **InventoryItem**: id, household, name, canonical name (a normalized English key used for matching, shelf life, and recipes), category (produce, dairy, meat, pantry, etc.), quantity (approximate is fine), unit, location (fridge / freezer / pantry), date added, estimated expiry date, status (ok / maybe spoiled / used up), confirmed (bool).
- **Store**: id, household, name, banner, address, flyer or price source info.
- **ShoppingListItem**: id, household, name, category, quantity, linked recipe (optional), checked.
- **InviteCode**: id, household, code, expiry, used (bool).
- **PushSubscription**: id, user, endpoint, keys (for expiry notifications).
- **SavedRecipe** (Phase 2): id, household, title, time, difficulty, servings, ingredients, steps, saved by.
- **RecipeFeedback** (owner addition 2026-12-17): id, household, recipe title (and a normalized key), kind (favorite / not for us), set by, date. Favorites are kept as SavedRecipes marked favorite; "not for us" titles are sent with every recipe prompt so they are no longer suggested. Shared by the household, editable (un-favorite, un-hide).

Prices are **not** stored here. They live in the on-device cache. Quantities are approximate by design, so recipe deductions are best-effort and always editable.

## 5. Features by phase

### Phase 1: MVP

1. **Household account and sharing.** Two users join one household and see the same inventory in real time.
2. **Photo to inventory.** The user photographs the fridge, freezer, or pantry. The AI lists the items it sees. The user confirms, edits, or removes each one before saving. A detected item that matches one already in the inventory is proposed as an update, not as a duplicate.
3. **Text update.** The user types an inventory change, such as “add two liters of milk”, “we finished the chicken”, or “move the peas to the freezer”, in English or French. The AI turns it into proposed adds, updates, removals, and moves, and the user confirms them before saving.
4. **Clarifying questions.** If an item is ambiguous (e.g. unlabeled container), the AI asks the user instead of guessing.
5. **Estimated expiry.** Each item gets an estimated shelf life based on item type, storage location, and date added. Items near or past estimate are flagged “maybe gone bad”. The user can override the date. The app sends a notification when items are about to expire, once a day in the morning in the user’s time zone (Web Push, no paid service).
6. **Recipe chat.** A simple household dietary preference (for example vegetarian) is passed to every recipe prompt. Free-text prompts such as:
   - “I want a recipe with the leftover chicken.”
   - “I’d like a fish meal, but I have no fish. What works with what I have, and what fish should I buy?”
   - “What can I make tonight with what I have?” Each suggestion shows: total time, servings, difficulty/complexity, ingredients available, **ingredients missing**.
   - **Owner addition (2026-12-17): suggestions by default, plus filters.** Opening the Recipes tab shows a few suggestions right away, made from what is in the inventory (items closest to expiry first), without typing anything. The chat/search field stays for asking something else. Two separate filters apply to both: **time** (prep + cook) and **difficulty** (easy / medium / hard). Seasonal and special-occasion suggestions (Christmas, etc.) come in a later phase (`docs/BACKLOG.md`). **Favorites and "not for us":** a recipe the household tried and liked can be pinned as a favorite (kept with its steps, shown at the top of the Recipes tab, and suggested again when the ingredients are there); a recipe they didn't like can be marked "Don't suggest again", and the AI no longer proposes it (a "Hidden recipes" list in Settings can undo it). **Sections, once there are favorites:** the Recipes tab groups suggestions as **From what you have** (the default suggestions), **You might like these** (close to the favorites: same kinds of dishes, cuisines, ingredients), and **Something new to explore** (dishes unlike the favorites, still using the inventory first). All sections come from one AI request, kept for the day and refreshed when the inventory changes a lot or on demand, to save the free quota.
7. **Bilingual UI and replies.** English and French. The AI answers in the language the user writes in.

### Phase 2: Groceries and shopping

- **Grocery mode.** After shopping, the user photographs the groceries or the receipt. The AI proposes inventory updates, and the user confirms.
- Freezer prompt (built for photo and text updates in the MVP, then extended to grocery mode): when an item is added and could be frozen (e.g. meat or bread), the app asks whether it goes in the freezer.
- **Shopping list** auto-built from missing recipe ingredients, editable by both users.
- **Substitution suggestions** when an ingredient is missing.
- **Using up items.** Deduct ingredients when the user marks a recipe as cooked. Deductions are approximate and editable.
- **Saved recipes.** The user can save a suggested recipe (Save Recipe button) and find it again in a saved list.

### Phase 3: Price comparison

- Maintain the store list (section 7).
- For a shopping list, fetch current prices **on request** from each store, compare, and show the cheapest option per item and the cheapest single store overall.
- Cache results on the device for a few days (flyers are weekly).

### Phase 4 (optional, later)

- Local AI mode via a PC (Ollama or similar) for unlimited free use and full privacy. Only if free AI limits become a problem.
- Product readiness: public accounts, privacy policy, cost model, app-store requirements.

## 6. AI behavior requirements

- Vision: identify food items in photos, with a confidence level. Low confidence triggers a question to the user.
- Text updates: turn typed sentences (English or French) into add, update, remove, and move changes with quantities. Ask when several items could match (for example two kinds of chicken).
- Names: normalize item names to a canonical key so “lait” and “milk” are the same item. Each user sees names in their own language.
- Chat: generate recipes using current inventory first, then list what’s missing.
- Always show time and complexity per recipe.
- Respect the user’s language. Use metric units by default (Canada), allow toggle.
- Never store photos. Delete after analysis.
- Handle AI failures and rate limits gracefully: show a clear message and allow manual entry as a fallback.
- Dietary preference (a simple household setting such as vegetarian) is passed into recipe prompts. Allergies are out of scope for now.

## 7. Stores and price checking (Québec)

Initial store list, all near the owner's home:

1. **Métro**
2. **Super C**
3. **Maxi**
4. **IGA** (included in the first price-checking release)

Tasks for the agent:

- Find the **nearest location of each banner** and store its address in the store list. The owner does not need to provide addresses.
- Research the most reliable price source for each banner: official online flyer, online grocery site, or a flyer aggregator. Most grocers have **no public price API**, so scraping or flyer parsing is likely.
- Check each source’s terms of use before building on it, and prefer the least fragile option.
- Build the price fetcher as a **per-store plugin** with a common interface, so one store breaking doesn’t break the rest.
- Match shopping-list items to store products approximately (names will not match exactly), and let the user correct bad matches.
- If a store cannot be fetched reliably, fall back to **manual price entry** for that store.
- Prices are fetched on request and cached on-device, not stored in the shared database.

Store pages and flyers are primarily in French, so matching must handle French product names regardless of the UI language.

## 8. Non-goals (for now)

- iPhone support (planned after the Android version works)
- PC-hosted backend or always-on server
- Storing photos
- Online ordering or checkout
- Nutrition tracking, meal planning calendars
- Public launch

## 9. Acceptance criteria for the MVP

- Two users on separate Android devices see the same inventory update in real time.
- A fridge photo produces an item list that the user can correct and save in under about a minute.
- Items get an estimated expiry, show a “maybe gone bad” flag when appropriate, and trigger a notification before they expire.
- A recipe prompt returns suggestions with time, complexity, and missing ingredients.
- A typed update such as “we finished the chicken” produces the correct proposed change in English and in French.
- A household dietary preference (for example vegetarian) is respected in recipe suggestions.
- The screens in section 11 exist and follow its style, navigation, and deviations.
- The whole app works in English and French.
- Total running cost for the household is $0 under normal use.

## 10. Owner decisions

- **Tech stack:** no preference. The Development Plan recommends an installable web app (PWA) because it is free, works on Android now, and keeps a free route to iPhone later. The agent may propose a change with a justification.
- **Expiry dates:** estimated only. No scanning of printed dates on packages.
- **Expiry notifications:** yes, notify users when items are about to expire.
- **Store addresses:** not needed from the owner now. The agent finds the nearest location of each banner.
- **IGA:** included in the first price-checking release, along with Métro, Super C, and Maxi.
- **UI direction:** the mockup is the visual reference (section 11). Where the picture and the text differ, the text wins.
- **Dietary preferences:** a simple household setting passed to recipe prompts, in the MVP. Allergies are out of scope for now.
- **Saved recipes:** a small saved list, in Phase 2.

## 11. UI direction (from the mockup)

The mockup image (eight Android screens, dark theme, orange accent) is the visual reference for layout, hierarchy, navigation, and style. It is a direction, not a pixel-exact spec, and the pictures inside it are placeholders. Where this section or the rest of the Spec differs from the picture, the text wins. The owner adds the image to the repo as `docs/ui/mockup.png`.

![Kitchen Inventory UI mockup: home, inventory, scan, recipe suggestion, shopping list, price check, settings, and expiry alert](docs/ui/mockup.png)

### Style

- Dark theme only for the MVP (light theme later). Near-black background, slightly lighter rounded cards, and one orange accent for primary buttons, the active tab, filter chips, and badges.
- Starting colors, estimated by eye from the mockup (adjust to match): background #0F0F0F, card #1A1A1A, accent #FF7A00, “available” green #3FBF55.
- Rounded corners (about 12 to 16 px), large readable titles, touch targets of at least 44 px, designed for phone widths of 360 to 412 px.
- Define colors, radius, and spacing once as theme tokens (Tailwind theme and CSS variables) so a light theme or a rebrand is a small change.
- Every string goes through i18n. French runs longer than English, so no fixed-width labels.

### Navigation

Bottom bar with four tabs: **Home**, **Recipes**, **List**, **More**. Settings live under More. The Home screen has four tiles: Inventory, Recipes, Shopping List, Price Check.

### Screens

| Screen | What the mockup shows | Build notes |
| --- | --- | --- |
| Home | Welcome and tagline, four tiles, “last synchronized” status with a refresh button, “Expiring soon” list with View all | Sync status reflects the real connection state (synced, syncing, offline) |
| Inventory | Filter chips (All, Fridge, Freezer, Pantry), rows with icon, name, “Expires in N days”, quantity, search, overflow menu, Add Item button | Default sort is soonest expiry. See the deviations below for the thumbnails and the missing text-update entry. |
| Scan Inventory | Camera view with a frame, flash button, “Detected Items” list with checks, Confirm Items, Retake Photo | Flow is photo, then analysis, then review (Spec section 5, feature 2) |
| Recipe suggestion | Title, time, servings, available ingredients (green check), missing ingredients (warning), short description, Add to Shopping List, Save Recipe | Add to Shopping List adds only the missing items |
| Shopping List | Grouped by category (Produce, Dairy, Pantry), quantity, checkboxes, Clear, Add Item | Clear removes checked items. Both users edit live. |
| Price Check | One item, price per store with a “Best Price” badge and unit price, “Last checked” time, Refresh Prices | Item detail view. A whole-list view is also needed (see below). |
| Settings | Household (member count), Preferences (dietary, notifications), AI & Privacy, Data | See the deviations below for what is added and removed |
| Expiry alert | Large bell, “Lettuce is Expiring Soon! Expires in 2 days”, View Item, Dismiss | Shown when the user opens the app from a notification |

### Where the build differs from the picture

1. **No stored photos.** The mockup shows photo thumbnails for food and a photo of the dish. The app never stores user photos, and there is no free image source for recipes. Use bundled icons or illustrations by food category (an open-licensed set, never scraped or AI-generated images). Recipes have no hero photo, or a category illustration.
2. **Stores and currency.** The mockup shows Walmart, Loblaws, Metro, and US dollars. Use Métro, Super C, Maxi, and IGA, with Canadian dollars.
3. **Price Check needs a list view.** Add a view of the whole shopping list per store: store totals, the cheapest single store, and the saving if the list is split across stores (Spec section 7, Output).
4. **Prices are fetched on request.** Replace “Prices are updated regularly” with the last-checked time only, plus Refresh Prices.
5. **Scanning is one photo, not live.** The mockup suggests live detection in the viewfinder. Live detection would use up the free AI quota. MVP: take one photo (the phone’s camera or a simple viewfinder), analyze it once, then show the results. A flash button only where the browser supports it.
6. **Scan review must do more than confirm.** Each detected item can be edited or removed, shows a question when the AI is unsure, shows the freezer prompt when relevant, and is matched against existing inventory so it is proposed as an update rather than a duplicate. Confirm Items stays disabled until open questions are answered.
7. **Text update entry.** The mockup has no way to update the inventory by typing. Add a text input on the Inventory screen (a quick-add bar or a button) that opens the typed-update flow and its confirmation list.
8. **Expiry states.** Show “maybe gone bad” on items past their estimate (warning color and label), in addition to “Expires in N days”.
9. **Recipes tab.** The mockup shows only a result. The tab also needs the chat prompt field with a few example prompts, and a list of results. Each recipe shows difficulty as well as time and servings (Spec section 5, feature 6).
10. **Settings additions.** Language (English or French), units (metric or imperial), stores (list with addresses), invite code for adding the second household member, and how many days before expiry to notify.
11. **Settings removals.** “Manage AI Providers (OpenRouter, etc.)” is not in the MVP: the developer picks the provider and keys stay on the server. “Backup & Restore” is not in the MVP: data lives in the shared database. An Export data button (JSON or CSV) is a cheap safeguard and should follow soon after the MVP, because the free tier may not include backups (verify). “Privacy Settings” becomes the privacy notice plus delete household data.
12. **Expiry alert.** Push notifications are drawn by the phone, not the app. The notification carries the item name and days left, and tapping it opens the alert screen above. With several items expiring, send one digest notification.

**First run and empty states.** The mockup shows only a filled app. Design the first-run path (sign in, create or join a household with an invite code, then an empty Inventory that points to “Scan” and “Add by text”) and an empty state for every list, Shopping List and Recipes included.

### Added to scope from the mockup

- **Dietary preferences:** a simple household setting passed to recipe prompts, in the MVP. Allergies stay out of scope.
- **Save Recipe:** a small saved-recipes list, in Phase 2.

# Development Plan and PC Requirements

This plan turns the Product Spec into an ordered build: an installable web app on Supabase with Gemini for AI, delivered in eleven milestones (M0 to M10), Android first, each with a test that must pass before the next one starts.

## 1. Working rules for the agent

- The Product Spec holds the requirements. This plan holds the order of work and the technical decisions. If they conflict, this plan wins on technology and the Spec wins on behavior. Flag the conflict to the owner.
- Build one milestone at a time. Each ends with working, tested, committed code and a short note in `docs/PROGRESS.md`.
- Never put secrets in the repo or in client code. Keep `.env.example` current.
- Keep every external service (AI, database, price sources, push) behind an interface so it can be swapped.
- Free-tier limits, prices, and model names change often. At the start of M0, and again before M3 and M8, read the official docs and record the current limits in `docs/SERVICES.md`.
- Ask the owner only when blocked or when a choice is not covered here. Batch the questions.
- Prefer boring, well-documented libraries. No unnecessary dependencies.
- Build screens to match the UI direction in Spec section 11 and the mockup image at `docs/ui/mockup.png`. Where the picture and the text differ, the text wins.

## 2. Key decisions

| Area | Decision | Reason |
| --- | --- | --- |
| App type | Installable web app (PWA): React, TypeScript, Vite, Tailwind CSS | Free, installs on Android straight from Chrome, and keeps free iPhone support open for later. A native iPhone install needs the Apple Developer Program (99 USD per year). A PWA installs from Safari for free. |
| Later option | Wrap the same code with Capacitor for the app stores | Only if the owner wants store distribution or the project becomes a product |
| Language support | react-i18next, locales `en` and `fr-CA`, French as a first-class language | Spec requires English and French in UI and AI replies |
| Backend | Supabase free tier: Postgres, Auth, Realtime, Edge Functions | Shared household data and real-time sync with no server to run |
| AI | Gemini API free tier, called only from a Supabase Edge Function | Keeps the API key secret. Provider sits behind an `AIProvider` interface. |
| Auth | Supabase Auth with email magic link. Household joined by invite code. | No passwords to manage |
| Prices | Per-store fetcher plugins running in an Edge Function, results cached in the browser for about 3 days | Browsers cannot fetch store sites directly (CORS), and prices are not stored in the database |
| Notifications | Web Push (VAPID) sent by a scheduled Supabase function | Free. Works on Android Chrome once the app is installed. On iPhone (later) it works only after the app is added to the Home Screen (iOS 16.4 or later). |
| Hosting | One of Cloudflare Pages, Netlify, or Vercel (free), with preview deploys per branch | HTTPS is required for camera and PWA features |
| Source control | GitHub, one repo, GitHub Actions for lint and tests | Standard and free |

**Fallback for iPhone.** If web push on iPhone proves unreliable, add Capacitor and ship through TestFlight. That needs the 99 USD per year Apple membership and a cloud macOS build service (for example Codemagic, which advertised 500 free macOS minutes per month in 2026; verify before relying on it). Until then, an in-app expiry list and a daily email digest are acceptable substitutes.

## 3. Repository layout

```text
/apps/web            React PWA (UI, i18n, offline cache, service worker)
/packages/shared     Types, zod schemas, shelf-life table, constants
/supabase/migrations SQL migrations (tables, RLS, cron)
/supabase/functions  analyze-photo, parse-text-update, recipes, prices, send-expiry-push
/ai/prompts          Versioned prompt files + golden test cases
/docs                PROGRESS.md, SERVICES.md, PRICES.md, DECISIONS.md, ui/mockup.png
```

## 4. Data model and security

Tables follow Spec section 4: `households`, `household_members`, `inventory_items`, `stores`, `shopping_items`, plus `push_subscriptions` (user, endpoint, keys) and `invite_codes`.

- Every household-owned row has `household_id`.
- Row-Level Security on every table: a user can read and write a row only if they are in `household_members` for that household.
- Realtime is enabled on `inventory_items` and `shopping_items`.
- Photos and prices are never written to the database.
- Provide a seed script that creates two test users and one household for tests.

## 5. AI layer

- **Interface.** `AIProvider` with `detectItems(images, context)`, `suggestRecipes(request)`, `matchProducts(items, candidates)`, and `parseInventoryText(text, inventory)`. The Gemini implementation lives in the Edge Functions.
- **Structured output.** Every call asks for JSON against a schema. Validate with zod and retry once on failure.
- **Detected item fields.** name, estimated quantity and unit, suggested location, confidence (0 to 1), `could_freeze`, and an optional clarifying question. Confidence below 0.6 always produces a question to the user.
- **Text updates.** Input is the typed sentence plus the current inventory. Output is a list of changes (add, update quantity, remove, move), each with the matched or new item, a confidence, and a clarifying question when several items could match. Nothing is applied until the user confirms.
- **Matching existing items.** Detected items from photos and receipts are matched against the current inventory and proposed as updates, not duplicates. Names are normalized to a canonical English key first, so French and English entries match.
- **Images.** The browser resizes to at most 1280 px on the long side and sends JPEG. The function never stores or logs the image.
- **Shelf life.** Ship a static table in `/packages/shared` of default shelf life by food category and location (fridge, freezer, pantry). Use it first. Call the AI only for items the table does not cover.
- **Recipes.** Input is confirmed inventory with quantities and expiry dates, plus the user’s prompt and language. Output is a list of recipes with title, total minutes, difficulty (easy, medium, hard), ingredients split into have and missing, and steps. Items closest to expiry are used first. The household dietary preference is included in the prompt.
- **Language.** The reply language follows the language of the user’s message.
- **Limits.** Per-household rate limit in the function. On rate-limit or provider errors the UI shows a clear message and offers manual entry.
- **Golden tests.** The owner supplies about 10 real photos of the fridge, freezer, and pantry. They live in `/ai/prompts/golden` with expected item lists and are used to compare prompt versions.

## 6. Milestones

### M0. Setup and verification

Create accounts and repo, verify current free-tier limits, scaffold the PWA with CI (app shell, theme tokens, and bottom navigation from the mockup), and deploy it. **Done when:** the deployed URL opens in Chrome on the owner’s Android phone and installs to the Home Screen.

### M1. Auth and household

Magic-link sign-in, create a household, join with an invite code, RLS policies. **Done when:** two accounts see the same household, and a third account cannot read it (automated RLS test).

### M2. Inventory and sync

Manual add, edit, delete, and move between fridge, freezer, and pantry. Realtime sync. Language switch (en, fr-CA). A Settings screen (language, units, household, invite code, dietary preference). The app shell and the last synced inventory are cached so the app opens offline (read-only). **Done when:** a change on one device appears on a second device (a second phone or a desktop browser) in under 2 seconds.

### M3. Photo and text to inventory

A text box where the user types an update (for example “add two liters of milk”, “we finished the chicken”, “move the peas to the freezer”), which a `parse-text-update` function turns into proposed add, update, remove, and move changes that the user confirms. Camera capture, resize, `analyze-photo` function, review screen to confirm, edit, or remove each item, clarifying questions, and the freezer prompt for items that could be frozen. **Done when:** on the golden set at least 80 percent of items are either correct or flagged with a question, and nothing is saved without confirmation. At least 9 of 10 sample typed updates, in English and in French, produce the correct proposed changes.


### M4. Expiry and notifications

Shelf-life table, estimated expiry dates, “maybe gone bad” flag, user override, a setting for how many days before expiry to notify, daily check at a fixed morning time in the user’s time zone, a notification permission prompt at a sensible moment, Web Push. **Done when:** a test item near expiry triggers a notification on the Android phone with the app installed.

### M5. Recipe chat

Chat screen, prompts from Spec section 5, structured recipe cards with time, difficulty, and missing ingredients, and an “add missing to shopping list” action (this builds the basic shared shopping list, and M7 adds the rest). The household dietary preference is passed to the prompts. Owner addition: default suggestions when the tab opens, time and difficulty filters, and "Don't suggest again" (Spec section 5, feature 6). **Done when:** the three sample prompts in the Spec return valid cards in the user’s language.

### M6. Grocery mode

Photo of groceries or receipt produces proposed inventory updates, freezer question, confirmation before saving. Marking a recipe as cooked deducts ingredients. **Done when:** a real receipt photo updates the inventory after confirmation.

### M7. Shopping list and substitutions

Shopping list polish (category grouping, check-off, Clear, live editing by both users), substitution suggestions for missing ingredients, and the saved recipes list (Save Recipe), with favorites pinned at the top and the "You might like these" / "Something new to explore" sections (owner addition). **Done when:** both users can edit the list at the same time without losing changes.

### M8. Price comparison

Details in section 7 of this plan. **Done when:** a shopping list of 10 items returns prices from at least three of Métro, Super C, Maxi, and IGA, with a cheapest-per-item view and a cheapest-single-store view, and a failed store does not break the others.

### M9. Hardening

Error and empty states, accessibility pass, native French review by the owner, privacy notice in the app, cost check, end-to-end tests on a phone-sized viewport, final documentation. **Done when:** the Spec’s MVP acceptance criteria (section 9) all pass on the Android phone and the monthly cost is 0 USD.

### M10. iPhone support and later options

iPhone support (verify the PWA, camera, and Web Push on iOS 16.4 or later and fix iPhone-specific issues), Capacitor wrapper for the app stores, a local AI option on the PC, multi-household support, product-readiness review.

## 7. Price module (M8)

1. **Research first.** For each of Métro, Super C, Maxi, and IGA, pick the most reliable source: an official online flyer or online grocery site, or a flyer aggregator. Read the site’s terms of use and robots rules, and record the decision and the reasoning in `docs/PRICES.md`. Prefer the least fragile source.
2. **Find the stores.** Locate the nearest location of each banner to the owner's home and save it in the `stores` table.
3. **Plugin interface.** Each store implements `findProducts(query)` and returns name, size, price, unit price, sale flag, source URL, and fetch time. One plugin per store, in its own file.
4. **Matching.** Normalize French product names, then match shopping items to candidates with the AI `matchProducts` call. The user can correct a match, and the correction is remembered per household (it contains no personal data).
5. **Behavior.** Fetch on request, with an 8-second timeout per store. The browser calls the prices function once per store, in parallel, so one slow store cannot hit the function’s time limit. Show partial results. Cache in the browser for about 3 days. Identify the client honestly and rate-limit requests politely.
6. **Fallback.** If a store cannot be fetched, the user can enter a price manually for that store.
7. **Output.** Cheapest option per item, cheapest total at a single store, and the difference if the list is split across stores.

## 8. Testing

- **Unit tests** (Vitest) for shared logic: shelf life, unit handling, matching helpers.
- **RLS tests** against a local Supabase instance for every table.
- **AI contract tests** with a mocked provider, and a manual live run against the golden photos before each prompt change.
- **End-to-end tests** (Playwright, phone viewport) for sign-in, add item, photo review, text update, recipe chat, shopping list.
- **Device checklist** run by the owner on Android Chrome (installed PWA) at the end of each milestone: install, camera, sync, notification.

## 9. Security and privacy

- API keys live only in Supabase secrets. Edge Functions verify the user’s JWT before doing anything.
- No photos stored or logged. No prices stored. Personal data limited to email, display name, and notification subscription.
- The Gemini free tier may use prompts to improve Google’s products, so only food photos, inventory text, and recipe prompts are sent. State this in the in-app privacy notice.
- Before any public release: a real privacy policy, a review of provider terms, and a cost model.
- Data safety: free Supabase projects may not include automatic backups (verify). Add a manual Export data button (JSON) soon after the MVP.

## 10. PC requirements for development

| Item | Needed for | Notes |
| --- | --- | --- |
| Windows 10/11 (64-bit), macOS, or Linux with 8 GB RAM (16 GB better) and 10 GB free disk | Everything | A Mac is not required, since no native iOS build is needed in the main plan |
| Git, plus a GitHub account | Source control, CI |  |
| Node.js (current LTS) and npm or pnpm | Build, tests, scripts | Check the current LTS version at setup |
| Code editor, or the coding agent’s own environment (Claude Code, which needs a Pro plan or higher; see section 12) | Editing | The agent needs shell access, file editing, git, and network access |
| Supabase CLI | Migrations, local stack, deploying functions |  |
| Docker Desktop (needs WSL 2 on Windows) | Running the local Supabase stack for RLS tests | Free for personal use. Optional if tests run against a separate free cloud project. |
| Chrome or Edge with DevTools | PWA debugging, service workers, device emulation | Android phone with USB debugging enabled allows remote debugging |
| Playwright browsers (installed by npm) | End-to-end tests |  |
| Web Push key generator (`web-push` npm package) | VAPID keys | One-time |
| Deploy previews from the host (Cloudflare Pages, Netlify, or Vercel) | Testing camera and install on real phones over HTTPS | Camera and PWA install do not work over plain HTTP from a phone, so use previews. A tunnel tool is an optional alternative. |

**Accounts to create (free):** GitHub, Supabase, Google AI Studio (Gemini key), and one hosting provider.

**Accounts only if going to the stores later:** Apple Developer Program (99 USD per year) and Google Play (25 USD one time).

**Phones for testing:** an Android phone with Chrome. Only Android is needed for now. iPhone testing starts in M10 (iOS 16.4 or later, Safari, app added to the Home Screen for notifications).

**Secrets handling:** keys go in `.env.local` (git-ignored) for local work and in Supabase and host secrets for deployment.

## 11. Risks and fallbacks

| Risk | Fallback |
| --- | --- |
| iPhone web push is unreliable | In-app expiry list and email digest, then Capacitor and TestFlight |
| Gemini free-tier limits or models change | Swap providers behind `AIProvider`, or run a local model on the PC later |
| Free Supabase projects can pause after about a week of inactivity (verify current policy) | Scheduled keep-alive call, or accept manual unpausing |
| Store sites change or forbid scraping | Per-store plugins, manual price entry, flyer sources |
| Photo recognition is wrong | The confirmation step and clarifying questions in M3 |
| Free tiers are not allowed for a future European launch (Gemini free tier excludes EEA, UK, and Switzerland) | Move to a paid tier before any launch there |

## 12. Running the build with Claude Code (notes for the owner)

- **Plan:** the build uses Claude Code on the owner’s PC. Claude Code is included with Pro and higher plans, not with Free. Subscribe to Pro for the build and cancel after M9. Pro is about 20 USD per month in the US, so check the price in your region. The app itself needs no Claude API, because its AI uses Gemini’s free tier.
- **Limits:** Pro has a session limit and a weekly limit. Work one milestone at a time. Move to Max only if you keep hitting the limits.
- **Effort setting:** effort controls how thoroughly Claude works through a task, and higher effort uses more of your limits. Set it in Claude Code with `/effort`. Defaults differ by model (medium on Opus 5.5, high on most others). Suggested levels:

| Milestone | Suggested effort | Why |
| --- | --- | --- |
| M0 Setup | Medium | Clear, well-documented steps |
| M1 Auth and household | High | The database security rules must be right |
| M2 Inventory and sync | Medium | Clear requirements |
| M3 Photo and text to inventory | High | Prompts, matching, and structured output |
| M4 Expiry and notifications | Medium | High only if Web Push misbehaves |
| M5 Recipe chat | Medium | Clear requirements |
| M6 Grocery mode | Medium | Builds on M3 |
| M7 Shopping list | Medium | Clear requirements |
| M8 Price comparison | High | Fragile sources and fuzzy matching |
| M9 Hardening | Medium | High for the security and privacy review |
| M10 iPhone support | High | Platform-specific problems are hard to predict |

- **Small edits** (renames, typos, colors) can use low effort.
- **If a task keeps failing** at medium, raise the effort instead of rewording the request.
