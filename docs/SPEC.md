# Kitchen Inventory & Recipe App: Product Spec

*Handoff document for a development agent. Personal project first, possible product later.*

## 1. Summary

A mobile app (Android first, iPhone later) that tracks what is in a household’s fridge, freezer, and pantry from photos, suggests recipes from it, and helps buy what is missing at the best price among a short list of local grocery stores.

**Users:** a two-person household sharing one inventory (Android first, iPhone later). Family members can be invited to their own, separate households. Sign-up is by invitation only for now.\
**Region:** Québec, Canada.\
**Languages:** English and French (UI and AI replies).\
**Budget:** as close to free as possible.

## 2. Principles

- **Phone-first and standalone.** The app must work without a PC. No PC is required, and PC mode is out of scope for now.
- **Free tiers by default.** Use free hosted services and a free AI tier. Keep every external service behind a swappable interface.
- **Nothing personal in the cloud.** The shared database holds only inventory, shopping list, store list, saved and hidden recipes, household membership, invite codes, daily AI usage counts, the week plan, regulars, monthly used and thrown-out counts, feedback messages and error lines (as built, 2026-12), and minimal account data (email, display name, notification subscription). Photos are analyzed and discarded, never stored.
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
- **Member levels** (owner addition 2026-12-18): each member has a level. **Owner** (every right, including deleting the household; one per household), **Manager** (every right except deleting the household and handing it over), **Member** (uses the food, photos, list and recipes; doesn't change the household's settings or people) and **Recipes and list** (sees the food, asks for recipes, uses the shopping list; doesn't change the food). The owner or a manager can change a level, give a member another name in this household, and remove a member (never the owner). Only the owner hands the household over.
- **Everyday helpers** (owner addition 2026-12-18): a recipe's servings can be changed on its card (amounts follow); cooking mode shows a recipe full screen with every step on one page, ingredients and steps to tick off, the ingredients each step uses, and timers for the times in the steps, with the screen kept on (owner change 2026-12-19) and, once scrolled away from the current step, a bubble at the bottom to go back to it (owner addition 2026-12-22); an item can be put on the shopping list when running low; removing an item asks whether it was used up, thrown out or added by mistake, and Home shows this month's used and thrown-out counts; the household keeps a list of regulars added to the shopping list in one tap; after a groceries photo, the list lines for what was bought are ticked off. **Time away** (owner addition 2026-12-30): the person plans ahead the days they will be away, and from a week before leaving Home says what to put in the freezer and what to eat before leaving.
- **User**: id, display name, preferred language (en/fr), time zone, days before expiry to notify.
- **InventoryItem**: id, household, name, canonical name (a normalized English key used for matching, shelf life, and recipes), category (produce, dairy, meat, pantry, etc.), quantity (approximate is fine), unit, location (fridge / freezer / pantry), date added, estimated expiry date, status (ok / maybe spoiled / used up), confirmed (bool).
- **Store**: id, household, name, banner, flyer or price source info. Chains only, no address (owner change 2026-12-20).
- **ShoppingListItem**: id, household, name, category, quantity, linked recipe (optional), checked.
- **InviteCode**: id, household, kind (join this household / start a new household), code, expiry, used (bool).
- **PushSubscription**: id, user, endpoint, keys (for expiry notifications).
- **SavedRecipe** (Phase 2): id, household, title, meal type, time, difficulty, servings, ingredients, steps, source (site name and link, optional), saved by, favorite (bool: tried and liked; owner addition 2026-12-17).
- **HiddenRecipe** (owner addition 2026-12-17): id, household, title, normalized key, hidden by, date. Recipes marked "Don't suggest again"; their titles go with every recipe prompt. Shared by the household and can be undone.

Prices are **not** stored here. They live in the on-device cache. Quantities are approximate by design, so recipe deductions are best-effort and always editable.

## 5. Features by phase

### Phase 1: MVP

1. **Household account and sharing.** Two users join one household and see the same inventory in real time. *Owner addition 2026-12-18:* one person can be in up to 5 households (for example a home and a cottage), each kept separate, and switches between them; someone already in a household can start another without a code.
2. **Photo to inventory.** The user photographs the fridge, freezer, or pantry. The AI lists the items it sees. The user confirms, edits, or removes each one before saving. A detected item that matches one already in the inventory is proposed as an update, not as a duplicate.
3. **Text update.** The user types an inventory change, such as “add two liters of milk”, “we finished the chicken”, or “move the peas to the freezer”, in English or French. The AI turns it into proposed adds, updates, removals, and moves, and the user confirms them before saving.
4. **Clarifying questions.** If an item is ambiguous (e.g. unlabeled container), the AI asks the user instead of guessing.
5. **Estimated expiry.** Each item gets an estimated shelf life based on item type, storage location, and date added. Items near or past estimate are flagged “maybe gone bad”. The user can override the date. The app sends a notification when items are about to expire, once a day in the morning in the user’s time zone (Web Push, no paid service).
6. **Recipe chat.** A simple household dietary preference (for example vegetarian) is passed to every recipe prompt. Free-text prompts such as:
   - “I want a recipe with the leftover chicken.”
   - “I’d like a fish meal, but I have no fish. What works with what I have, and what fish should I buy?”
   - “What can I make tonight with what I have?” Each suggestion shows: total time, servings, difficulty/complexity, ingredients available, **ingredients missing**.
   - **Owner additions (2026-12-17):**
     - **Suggestions by default.** Opening the Recipes tab shows a few suggestions right away, made from the inventory (items closest to expiry first), without typing anything. The chat/search field stays for asking something else.
     - **Ready-made prompts** (owner addition 2026-12-18): a row of buttons under the chat field with fixed prompts written in the app, in the user's language, for example “Use what expires soon” / « Utiliser ce qui expire bientôt », “Quick supper under 30 min” / « Souper rapide en moins de 30 min », “Something from the freezer” / « Quelque chose du congélateur », “A meal with the leftovers” / « Un repas avec les restes ». One tap sends it like a typed prompt, with the same filters and daily limit.
     - **Meal type**: breakfast, lunch, supper, starter (owner change 2026-12-19), dessert, snack (in Québec French: déjeuner, dîner, souper, entrée, dessert, collation). Every recipe has one.
     - **Suggestions are for supper**, whatever the time (owner change 2026-12-19). The meal type can be changed in one tap.
     - **Filters**, separate and usable together, on suggestions and chat results: **meal type**, **time** (prep + cook; for example under 20 min, under 45 min, any) and **difficulty** (easy / medium / hard).
     - **Choose ingredients** (owner addition 2026-12-17): tick a few inventory items (what expires soon first, then by name: owner change 2026-12-22), optionally a site and the meal type. **Search the web** opens a normal Google search in the browser built by the app from those names in the user's language (for example `poulet riz brocoli recette dîner`, or `site:ricardocuisine.com poulet riz brocoli`): no AI, no daily limit, no cost. **Suggest with the AI** uses the same picks as "must use these" (and, with a site, the in-app search while the day's searches last).
     - **Recipe sites** (owner addition 2026-12-18): More → Food and recipes → Recipe sites lists the household's sites (Ricardo, Trois fois par jour, Coup de Pouce and Allrecipes to start). The owner or a manager can add one (name and address) or remove one (owner addition 2026-12-18: member levels); the list is shared and used by Choose ingredients and by "a recipe from <site>" requests.
     - **Don't suggest again.** A recipe the household didn't like can be hidden; it is no longer suggested. A "Hidden recipes" list in Settings undoes it.
     - **Favorites** (with saved recipes, M7). A recipe the household tried and liked can be starred: it is kept with its steps, pinned at the top of the Recipes tab, and suggested again when the ingredients are there. Marking a recipe as cooked asks "Did you like it?" (star, hide, or skip).
     - **Sections, once there are favorites (M7):** **From what you have** (the default suggestions), **You might like these** (close to the favorites: kinds of dishes, cuisines, ingredients) and **Something new to explore** (unlike the favorites, still inventory first).
     - **Quota:** all sections for one meal type come from one AI request, kept for the day and refreshed on demand or when the inventory has changed a lot (so a few requests a day per household, one per meal looked at). Recipe requests have their own household daily limit.
     - **Saved suggestions** (owner decision 2026-12-18): reopening the tab shows the suggestions already made for that meal today, with no new AI request. They are made again only when the meal changes (a tap on the meal type), when the inventory has changed since (an item used by a suggestion is gone, or several items were added or removed), or when the user pulls down to refresh. The answer to a ready-made prompt is kept the same way, so tapping it again the same day costs nothing. Whether they are kept on the phone or shared by the household is settled at the start of M5.
     - **Source** (M5; owner decision 2026-12-17): when a recipe comes from a real web page, the card shows the site's name and a link to the original. A recipe the AI put together itself says "Suggested by the AI" (the default suggestions always do: they don't search the web). A site's name is shown only for a recipe that really came from a web search result or from a page the user shared, never from text the AI wrote, so a site or link can't be made up (asked "from Ricardo", the AI never answers from memory under Ricardo's name). The card shows the ingredients and short steps with the link, not a copy of the whole page. Three ways a recipe gets a source:
       - **Ask for a site in the chat** ("Give me a recipe for lunch from Ricardo"): the AI searches the web (Google Search through Gemini) and answers with a real recipe from that site, its name and link. Free, but Google allows only about 20 such searches a day for all households together. These answers are shown only to the person who asked, with Google's small search buttons under them, and are not kept for the day (Google's terms).
       - **When the day's searches are used up**, or the search finds nothing, the app says so and opens the search in the browser instead (for example `site:ricardocuisine.com lunch chicken`), made from the sentence.
       - **Share a recipe page into the app** (M7, with Save Recipe and favorites; Android: Share → Kitchen from the browser; iPhone and computers: "Add a recipe from a link", which can read a copied link): the AI reads that page into a recipe card with what you have and what is missing, the site's name and the real link, ready to save or star. This is how a recipe found in the browser or by the in-app search is kept: it becomes the household's own. Until M7, recipes found in the browser are cooked from the browser.
     - The sites of saved and favorite recipes count as preferred sites: "You might like these" leans toward them.
     - **Later phase:** seasonal and special-occasion suggestions (Christmas, sugar shack season, etc.); see `docs/BACKLOG.md`.
   - **Clear a place** (owner addition 2026-12-18): before a big cleanup, the user can empty the fridge, the freezer or the pantry in one go, then scan it again. It needs a strong confirmation (the number of items is shown and the place's name must be typed) and can be undone right after.
7. **Bilingual UI and replies.** English and French. The AI answers in the language the user writes in.

### Phase 2: Groceries and shopping

- **Grocery mode.** After shopping, the user photographs the groceries (or the receipt: built 2026-12-18). The AI proposes inventory updates, and the user confirms.
- Freezer prompt (built for photo and text updates in the MVP, then extended to grocery mode): when an item is added and could be frozen (e.g. meat or bread), the app asks whether it goes in the freezer.
- **Shopping list** auto-built from missing recipe ingredients, editable by both users. A line is removed in one tap, with Undo (owner addition 2026-12-23).
- **Substitution suggestions** when an ingredient is missing. Any ingredient that can be replaced carries a small icon that opens its substitutes; the recipe then follows the choice (owner request 2026-12-23).
- **Using up items.** Deduct ingredients when the user marks a recipe as cooked. Deductions are approximate and editable.
- **Saved recipes.** The user can save a suggested recipe (Save Recipe button) and find it again in a saved list. Favorites (tried and liked) are pinned and feed the "You might like these" / "Something new to explore" sections (owner addition).

### Phase 3: Price comparison

- Maintain the store list (section 7).
- For a shopping list, fetch current prices **on request** from each store, compare, and show the cheapest option per item and the cheapest single store overall.
- Cache results on the device for a few days (flyers are weekly).

### Phase 4 (optional, later)

- Local AI mode via a PC (Ollama or similar) for unlimited free use and full privacy. Only if free AI limits become a problem.
- Product readiness: public accounts, privacy policy, cost model, app-store requirements (what the stores need, and a separate AI quota per household: `docs/BACKLOG.md`).

### Added after the plan (as built)

| Feature | Added |
| --- | --- |
| Grocery receipts | 2026-12-18 |
| Barcode scan | 2026-12-18 |
| Online city prices (GroceryPulse) | 2026-12-18 |
| Regulars on the shopping list | 2026-12-18 |
| Monthly count of food used up and thrown out | 2026-12-18 |
| Week plan | 2026-12-19 |
| Leftovers | 2026-12-20 |
| Eating out (restaurant or takeout in the week plan) | 2026-12-20 |
| Evening reminder | 2026-12-20 |
| Flyer scan | 2026-12-20 |
| Help and feedback | 2026-12-21 |
| Photo report: what was found in each photo, Look again, Add food | 2026-12-23 |
| Scan a written grocery list into the shopping list | 2026-12-23 |
| Opened on date and ½ left | 2026-12-22 |
| Recipes shown one at a time as the AI writes them | 2026-12-22 |
| Money saved this month, an estimate made on the phone | 2026-12-22 |
| Saved and thrown out: every food behind the amounts, why it counts and at what price, for this month, the last 7 days, last month, the last 12 months or chosen dates (from each phone’s own history) | 2026-12-24 |
| App icon shortcuts (Android): Shopping list, Take photos, Type a change | 2026-12-22 |
| Times once opened for cream, sour cream, tofu, hummus and plant drinks | 2026-12-23 |
| Inventory: an Expires soon filter, with the places and the search | 2026-12-22 |
| Food listed by name, what expires soon first; Recipes buttons show what is chosen, Clear in Ingredients; Unfold all categories on its own line | 2026-12-22 |
| “I opened the cream” in Tell the app; a running timer opens its recipe | 2026-12-22 |
| Regulars: a usual amount, editable, grouped by aisle; the aisles in the order of the household's store | 2026-12-22 |
| Replace an ingredient from a list of substitutes; the ingredients, steps and time follow | 2026-12-23 |
| The shopping list knows what is at home: Regulars adds what is running out, and typing a food already there says so | 2026-12-23 |
| Every change the AI suggests to a food at home says where that food is (fridge, freezer or pantry) | 2026-12-23 |
| The foods at home behind a line of the shopping list page open there, to change them or to count one only under its own name | 2026-12-23 |
| “None left” on the shopping list: the food typed is finished, so it leaves the inventory | 2026-12-23 |
| Past its date, dry and canned food says “Best before passed: check it”, not “Maybe gone bad” | 2026-12-23 |
| Under Expires soon, clear the foods past their date in one pass: tick what is gone, then “Used” or “Thrown out” once, with Undo | 2026-12-23 |
| An evening alert to take tomorrow’s food out of the freezer (off until turned on) | 2026-12-23 |

## 6. AI behavior requirements

- Vision: identify food items in photos, with a confidence level. Low confidence triggers a question to the user.
- Text updates: turn typed sentences (English or French) into add, update, remove, and move changes with quantities. Ask when several items could match (for example two kinds of chicken).
- Names: normalize item names to a canonical key so “lait” and “milk” are the same item. Each user sees names in their own language. (Owner decision 2026-12-18: instead, each household has a language, set in Settings, and the food names the AI writes from photos and sentences are in that language, so the shared list reads the same for every member; the app and the AI's questions stay in each user's language.)
- Chat: generate recipes using current inventory first, then list what’s missing.
- Always show time and complexity per recipe.
- Respect the user’s language. Use metric units by default (Canada), allow toggle.
- Never store photos. Delete after analysis.
- Handle AI failures and rate limits gracefully: show a clear message and allow manual entry as a fallback.
- Dietary preference (a simple household setting such as vegetarian) is passed into recipe prompts. Allergies are out of scope for now.
- Never suggest a recipe the household hid. Never show a website or link the AI wrote itself: a source must come from the pages the search actually returned.

## 7. Stores and price checking (Québec)

Initial store list, all near the owner's home:

1. **Métro**
2. **Super C**
3. **Maxi**
4. **IGA** (included in the first price-checking release)

Tasks for the agent:

- ~~Find the **nearest location of each banner** and store its address in the store list.~~ *Owner change 2026-12-20:* no addresses. The store list is the chains the app has prices for, ticked in More → Stores (Metro, Super C, Maxi, IGA, Provigo, Giant Tiger, Wholesale Club, Voilà).
- **Flyer scan and price history** (owner addition 2026-12-20): a photo or screenshot of a flyer page is read by the AI into sale prices for the list, kept on the phone until the flyer ends; each phone keeps a short price history (usual price, last price paid).
- **Official API first** (owner addition 2026-12-18): for each banner, first check for an official API or data feed (developer portal, partner or affiliate program, published product or flyer feed) whose terms allow this use. If one exists, it is the preferred source.
- Otherwise, research the most reliable price source for each banner: official online flyer, online grocery site, or a flyer aggregator. Most grocers have **no public price API**, so scraping or flyer parsing is likely.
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
- Nutrition tracking, meal planning calendars (a week plan was still added: owner change 2026-12-19)
- Public launch

## 9. Acceptance criteria for the MVP

- Two users on separate Android devices see the same inventory update in real time.
- A fridge photo produces an item list that the user can correct and save in under about a minute.
- Items get an estimated expiry, show a “maybe gone bad” flag when appropriate, and trigger a notification before they expire.
- A recipe prompt returns suggestions with time, complexity, and missing ingredients.
- Opening the Recipes tab shows suggestions from the inventory for supper, whatever the time (owner addition 2026-12-19, replacing "the next meal by time of day"), without typing, and the meal type, time and difficulty filters narrow them (owner addition).
- A typed update such as “we finished the chicken” produces the correct proposed change in English and in French.
- A household dietary preference (for example vegetarian) is respected in recipe suggestions.
- Foods the household doesn't like (owner addition 2026-12-22) are left out of recipe suggestions, unless someone asks for one.
- When editing a saved recipe, a box takes a request in plain words (“make it vegetarian, for 6 people”) and the AI fills in the form with every change that follows from it, for the person to check before saving (owner addition 2026-12-22).
- A recipe with a general ingredient (“meat”, “vegetables”, “cheese”) asks which one will be used and adjusts to it, so that the cooking is right (owner addition 2026-12-23).
- The screens in section 11 exist and follow its style, navigation, and deviations.
- The whole app works in English and French.
- Only invited people can start or join a household (owner decision, M3b).
- Total running cost for the household is $0 under normal use.

## 10. Owner decisions

- **Tech stack:** no preference. The Development Plan recommends an installable web app (PWA) because it is free, works on Android now, and keeps a free route to iPhone later. The agent may propose a change with a justification.
- **Expiry dates:** estimated only. No scanning of printed dates on packages.
- **Expiry notifications:** yes, notify users when items are about to expire.
- **Store addresses:** none (owner change 2026-12-20: chains only).
- **IGA:** included in the first price-checking release, along with Métro, Super C, and Maxi.
- **UI direction:** the mockup is the visual reference (section 11). Where the picture and the text differ, the text wins.
- **Dietary preferences:** a simple household setting passed to recipe prompts, in the MVP. Allergies are out of scope for now.
- **Foods we don't like (owner addition 2026-12-22):** a household list, a matter of taste and not of allergy, edited by any member in More → Food and recipes.
- **Saved recipes:** a small saved list, in Phase 2.
- **Recipes (2026-12-17):** suggestions by default for supper, whatever the time (owner change 2026-12-19), meal type (breakfast, lunch, supper, dessert, snack), time and difficulty filters, Choose ingredients with a free browser search, "from <site>" requests with real sources, "Don't suggest again" (MVP, M5); favorites, recipes from a shared link, and the "You might like these" / "Something new to explore" sections with saved recipes (M7); seasonal and occasion suggestions later (backlog).
- **Store receipts (2026-12-17):** on hold at first; built 2026-12-18 (owner change 2026-12-18). Grocery mode (M6) started with photos of the groceries.
- **Sign-up by invitation only, for now (2026-12-17):** only people invited by a member can use the app. Anyone can still receive a sign-in email, but without an invitation they can't create or join a household, so they can't see anything or use the AI. Invitations: the existing household invite (join my household), and "Share the app", which now carries a one-time code to start a new household. Can be reopened later (product readiness, M10).
- **Accent color (2026-12-17):** the user picks the app's accent color in Settings; the app icon stays a white chef's hat.

## 11. UI direction (from the mockup)

The mockup image (eight Android screens, dark theme, orange accent) is the visual reference for layout, hierarchy, navigation, and style. It is a direction, not a pixel-exact spec, and the pictures inside it are placeholders. Where this section or the rest of the Spec differs from the picture, the text wins. The owner adds the image to the repo as `docs/ui/mockup.png`.

![Kitchen Inventory UI mockup: home, inventory, scan, recipe suggestion, shopping list, price check, settings, and expiry alert](ui/mockup.png)

### Style

- Dark theme only for the MVP (light theme later). Near-black background, slightly lighter rounded cards, and one orange accent for primary buttons, the active tab, filter chips, and badges.
- Starting colors, estimated by eye from the mockup (adjust to match): background #0F0F0F, card #1A1A1A, accent #FF7A00, “available” green #3FBF55.
- Rounded corners (about 12 to 16 px), large readable titles, touch targets of at least 44 px, designed for phone widths of 360 to 412 px.
- Define colors, radius, and spacing once as theme tokens (Tailwind theme and CSS variables) so a light theme or a rebrand is a small change.
- Every string goes through i18n. French runs longer than English, so no fixed-width labels.

### Navigation

Bottom bar with four tabs: **Home**, **Recipes**, **List**, **More**. Settings live under More. The Home screen has three tiles on one row: Inventory, Recipes, Shopping List. Price Check opens from the top of the shopping list (owner change 2026-12-23, was: a fourth tile).

### Screens

| Screen | What the mockup shows | Build notes |
| --- | --- | --- |
| Home | Welcome (no tagline since 2026-12-23, owner), three tiles (four before 2026-12-23), “last synchronized” status with a refresh button, “Expiring soon” list with View all. Owner addition 2026-12-22: Chef Popote’s pick, one recipe out of the day’s suggestions | Sync status reflects the real connection state (synced, syncing, offline) |
| Inventory | Filter chips (All, Fridge, Freezer, Pantry), rows with icon, name, “Expires in N days”, quantity, search, overflow menu, Add Item button | What expires within 3 days or is past its date comes first, soonest first; the rest is by name, here and in every list of food (owner change 2026-12-22, was: soonest expiry). See the deviations below for the thumbnails and the missing text-update entry. |
| Scan Inventory | Camera view with a frame, flash button, “Detected Items” list with checks, Confirm Items, Retake Photo | Flow is photo, then analysis, then review (Spec section 5, feature 2) |
| Recipe suggestion | Title, time, servings, available ingredients (green check), missing ingredients (warning), short description, Add to Shopping List, Save Recipe | Add to Shopping List adds only the missing items |
| Shopping List | Grouped by category (Produce, Dairy, Pantry), quantity, checkboxes, Clear, Add Item | Clear removes checked items. Both users edit live. |
| Price Check | One item, price per store with a “Best Price” badge and unit price, “Last checked” time, Refresh Prices (as built, 2026-12: each price shows its date, no refresh button) | Item detail view. A whole-list view is also needed (see below). |
| Settings | Household (member count), Preferences (dietary, notifications), AI & Privacy, Data | See the deviations below for what is added and removed. Owner addition 2026-12-18: a short menu of sections (Household, Food and recipes, Stores; Language, color and units, Expiry alerts; Privacy and your data, Account), each with what is set now, each opening its own page |
| Expiry alert | Large bell, “Lettuce is Expiring Soon! Expires in 2 days”, View Item, Dismiss | Shown when the user opens the app from a notification |

### Where the build differs from the picture

1. **No stored photos.** The mockup shows photo thumbnails for food and a photo of the dish. The app never stores user photos, and there is no free image source for recipes. Use bundled icons or illustrations by food category (an open-licensed set, never scraped or AI-generated images). Recipes have no hero photo, or a category illustration.
2. **Stores and currency.** The mockup shows Walmart, Loblaws, Metro, and US dollars. Use Métro, Super C, Maxi, and IGA, with Canadian dollars.
3. **Price Check needs a list view.** Add a view of the whole shopping list per store: store totals, the cheapest single store, and the saving if the list is split across stores (Spec section 7, Output).
4. **Prices are fetched on request.** Replace “Prices are updated regularly” with the date of each price (as built, 2026-12: no refresh button).
5. **Scanning is one photo, not live.** The mockup suggests live detection in the viewfinder. Live detection would use up the free AI quota. MVP: take one photo (the phone’s camera or a simple viewfinder), analyze it once, then show the results. A flash button only where the browser supports it.
6. **Scan review must do more than confirm.** Each detected item can be edited or removed, shows a question when the AI is unsure, shows the freezer prompt when relevant, and is matched against existing inventory so it is proposed as an update rather than a duplicate. Confirm Items stays disabled until open questions are answered.
7. **Text update entry.** The mockup has no way to update the inventory by typing. Add a text input on the Inventory screen (a quick-add bar or a button) that opens the typed-update flow and its confirmation list.
8. **Expiry states.** Show “maybe gone bad” on items past their estimate (warning color and label), in addition to “Expires in N days”. Dry and canned food in the pantry, never opened, says “Best before passed: check it” instead (owner, 2026-12-23).
9. **Recipes tab.** The mockup shows only a result. The tab opens on suggestions from the inventory for supper, whatever the time (owner change 2026-12-19; sections once there are favorites), with the meal type, time and difficulty filters, Choose ingredients (with Search the web), the chat prompt field with the ready-made prompt buttons, and a list of results. Each recipe shows difficulty as well as time and servings, plus star (favorite) and "Don't suggest again" (Spec section 5, feature 6).
10. **Settings additions.** Language (English or French), units (metric or imperial), cooking temperatures °C or °F (owner addition 2027-01-01), accent color, stores (the chains compared, no addresses: owner change 2026-12-20), invite code for adding the second household member, Share the app (a one-time code for a new household), how many days before expiry to notify, and hidden recipes.
11. **Settings removals.** “Manage AI Providers (OpenRouter, etc.)” is not in the MVP: the developer picks the provider and keys stay on the server. “Backup & Restore” is not in the MVP: data lives in the shared database. An Export data button (JSON or CSV) is a cheap safeguard and should follow soon after the MVP, because the free tier may not include backups (verify). “Privacy Settings” becomes the privacy notice plus delete household data.
12. **Expiry alert.** Push notifications are drawn by the phone, not the app. The notification carries the item name and days left, and tapping it opens the alert screen above. With several items expiring, send one digest notification.

**First run and empty states.** The mockup shows only a filled app. Design the first-run path (sign in, create or join a household with an invite code, then an empty Inventory that points to “Scan” and “Add by text”) and an empty state for every list, Shopping List and Recipes included.

### Crisp screens (owner request 2026-12-22)

The owner asked for screens that "feel crisp" and are not "cumbersome and overcrowded". On every screen: one filled button, what the person came for first, and the rest behind a folded row (always the same arrow). So the build now also differs from the picture here:

- **Home:** Expiring soon comes right under the tiles, then today's menu, Chef Popote's pick, leftovers and the month. "Last synchronized" is one quiet line lower down while all is well; it becomes a full card when offline or when something is wrong.
- **Price Check:** one row per item with its best price; its stores open below. Store sites, flyers and typing prices are under **Add or update prices**.
- **Recipe card, full screen** (owner addition 2026-12-25): tapping any recipe card shows it alone with all its steps, and it can be edited there (name, ingredients, amounts, steps, note). Saving a recipe that was not saved yet keeps it for the household.
- **Recipe card:** cooking mode is the filled button; the question, "Don't suggest again", edit and remove are under **More**.

### Added to scope from the mockup

- **Dietary preferences:** a simple household setting passed to recipe prompts, in the MVP. Allergies stay out of scope.
- **Save Recipe:** a small saved-recipes list, in Phase 2, with favorites (owner addition).

# Development Plan and PC Requirements

This plan turns the Product Spec into an ordered build: an installable web app on Supabase with Gemini for AI, delivered in eleven milestones (M0 to M10, plus the small M3b), Android first, each with a test that must pass before the next one starts.

## 1. Working rules for the agent

- The Product Spec holds the requirements. This plan holds the order of work and the technical decisions. If they conflict, this plan wins on technology and the Spec wins on behavior. Flag the conflict to the owner.
- Build one milestone at a time. Each ends with working, tested, committed code and a short note in `docs/PROGRESS.md`.
- Never put secrets in the repo or in client code. Keep `.env.example` current.
- Keep every external service (AI, database, price sources, push) behind an interface so it can be swapped.
- Free-tier limits, prices, and model names change often. At the start of M0, and again before M3, M5 (recipes and search grounding) and M8, read the official docs and record the current limits in `docs/SERVICES.md`.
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
| Auth | Supabase Auth by email: a 6-digit code or a link, in one email (sent through Brevo). Household joined by invite code or invite link. Invitation only, for now: creating a household needs a one-time code from "Share the app". | No passwords to manage. The code works inside the installed app, where a link would open the browser. Invitation only protects the shared free AI quota. |
| Prices | Per-store fetcher plugins running in an Edge Function, results cached in the browser for about 3 days | Browsers cannot fetch store sites directly (CORS), and prices are not stored in the database |
| Notifications | Web Push (VAPID) sent by a scheduled Supabase function | Free. Works on Android Chrome once the app is installed. On iPhone (later) it works only after the app is added to the Home Screen (iOS 16.4 or later). |
| Hosting | Cloudflare Workers static assets (free), deployed from `main` | HTTPS is required for camera and PWA features |
| Source control | GitHub, one repo, GitHub Actions for lint and tests | Standard and free |

**Fallback for iPhone.** If web push on iPhone proves unreliable, add Capacitor and ship through TestFlight. That needs the 99 USD per year Apple membership and a cloud macOS build service (for example Codemagic, which advertised 500 free macOS minutes per month in 2026; verify before relying on it). Until then, an in-app expiry list and a daily email digest are acceptable substitutes.

## 3. Repository layout

```text
/apps/web            React PWA (UI, i18n, offline cache, service worker)
/supabase/migrations SQL migrations (tables, RLS, cron)
/supabase/functions  analyze-photo, parse-text-update, recipes, prices, send-expiry-push
                     (_shared/ai holds the AIProvider, prompts and schemas)
/ai                  AI eval: typed-update cases, golden photos (ai/golden), scoring
/e2e                 Browser tests (Playwright)
/docs                PROGRESS.md, SERVICES.md, PRICES.md, DECISIONS.md, BACKLOG.md, ui/mockup.png
```

No `/packages/shared`: Edge Functions can only deploy code under `supabase/functions/`, so the few shared constants are duplicated in the app and checked by tests on both sides (`docs/DECISIONS.md`, M3).

## 4. Data model and security

Tables follow Spec section 4: `profiles`, `households`, `household_members`, `invite_codes` (kind: join or new household), `inventory_items`, `ai_usage` (daily AI counts per household), and later `push_subscriptions` (user, endpoint, keys), `shopping_items`, `saved_recipes` (with `favorite`), `hidden_recipes` and `stores`.

- Every household-owned row has `household_id`.
- Row-Level Security on every table: a user can read and write a row only if they are in `household_members` for that household.
- Realtime is enabled on `inventory_items`, `shopping_items` and `saved_recipes`.
- Photos and prices are never written to the database.
- Provide a seed script that creates two test users and one household for tests.

## 5. AI layer

- **Interface.** `AIProvider` with `detectItems(images, context)`, `suggestRecipes(request)`, `matchProducts(items, candidates)`, and `parseInventoryText(text, inventory)`. The Gemini implementation lives in the Edge Functions.
- **Structured output.** Every call asks for JSON against a schema. Validate with zod and retry once on failure.
- **Detected item fields.** name, estimated quantity and unit, suggested location, confidence (0 to 1), `could_freeze`, and an optional clarifying question. Confidence below 0.6 always produces a question to the user.
- **Text updates.** Input is the typed sentence plus the current inventory. Output is a list of changes (add, update quantity, remove, move), each with the matched or new item, a confidence, and a clarifying question when several items could match. Nothing is applied until the user confirms.
- **Matching existing items.** Detected items from photos and receipts are matched against the current inventory and proposed as updates, not duplicates. Names are normalized to a canonical English key first, so French and English entries match.
- **Images.** The browser resizes to at most 1280 px on the long side and sends JPEG. The function never stores or logs the image.
- **Shelf life.** Ship a static table in the app (duplicated for the functions if they need it) of default shelf life by food category and location (fridge, freezer, pantry). Use it first. Call the AI only for items the table does not cover.
- **Recipes.** Input is confirmed inventory with quantities and expiry dates, plus the user’s prompt and language. Output is a list of recipes with title, meal type (breakfast, lunch, supper, dessert, snack), total minutes, difficulty (easy, medium, hard), ingredients split into have and missing, and steps. Items closest to expiry are used first. The household dietary preference is included in the prompt.
- **Recipe suggestions (owner additions).** One request per meal type returns the sections at once: from what you have; you might like these (given the favorites' titles); something new (unlike the favorites). The meal type comes from the phone's local time unless the user picks one. It also takes the filters (maximum minutes, difficulties) and the hidden titles (the 50 most recent; all of them are filtered out in code, so none ever comes back). Default suggestions are kept for the day, per meal type, **shared by the household in the database** (owner decision 2026-12-18; was "on the phone"), and refreshed on demand or when the inventory has changed a lot. Filters first narrow what is already shown, and ask the AI again only when too few recipes are left.
- **Recipe sources (owner addition; decided 2026-12-17, `docs/DECISIONS.md`).** Checked before M5 (`docs/SERVICES.md`, "Grounding with Google Search"): grounding is not on the free tier for Gemini 3 and newer; Gemini 2.5 Flash-Lite has it free, about 20 requests a day per Google project; Google's terms forbid caching, sharing with other users, or learning from grounded results, and require showing Google's Search Suggestions with them. So:
  - **Default suggestions and ordinary chat** don't search ("Suggested by the AI"); they stay cached for the day and shared by the household as planned.
  - **A chat request that names a site** ("from Ricardo") uses Grounding with Google Search on `gemini-2.5-flash-lite` (JSON asked in the prompt and checked with zod: 2.5 can't combine search with a JSON schema). The site's name and link come from `groundingMetadata.groundingChunks` (Google's redirect link and the site's domain), checked in code: a link or site the model writes itself is never shown. The answer is shown only to the person who asked, never cached or stored (except the text kept for the AI eval, which the terms allow), with Google's Search Suggestions. Those come as Google's HTML and CSS, so they are shown in a sandboxed frame on a small page with its own security policy (the app's policy stays strict). A shared count of grounded requests per day (all households; Google's limit) plus a small per-household share of it.
  - **Fallback:** when grounding is used up, fails or returns no usable source, the app opens a normal Google search link (`site:<domain> <dish words>`) in the browser. The search words come from the same AI request or a cheap Flash-Lite one; it is only a link the user taps.
  - **Shared pages (M7):** the installed app registers as an Android share target (Web Share Target in the web manifest); iPhone and desktop paste the link. A function reads the page with the URL context tool (free tier, current Flash-Lite models) into a structured recipe card; the link is the one the user gave. It counts toward the household's recipe limit. Pages that can't be read (paywall, login, not a recipe) give a clear message.
  - **Copied and photographed recipes** (owner addition 2026-12-19): the same screen takes a recipe's text (pasted, or selected in the browser and shared to the app) or a photo of a recipe (cookbook or magazine page, recipe card). The AI turns it into a card matched to the inventory, with no source link. Text counts as a recipe request, a photo as a photo request; the photo is never stored. A link the household saved already opens the saved recipe without an AI request.
  - **Week plan generator** (owner addition 2026-12-19): on the Week plan, the person chooses days and meals (breakfast, lunch, supper; remembered on the phone) and the AI fills the empty ones from the inventory, up to 7 recipes per request, the food that expires soonest first. Optional leftovers: suppers make extra for the next workday’s lunch. The new recipes are saved, shown “For the week”, and leave the saved list after their day unless starred. Their missing items go to the list at once.
  - **Rename check** (owner addition 2026-12-19): when a food is renamed (in its form or on the photo review), the AI checks whether the category and the amount still fit the new name and suggests changes; the person uses them or keeps theirs. One typed request.
  - The sites of saved and favorite recipes (the household's own, M7) go in the prompt as preferred sites. Grounded links are never used for that.
  - **Official API first** (owner addition 2026-12-18). Before M7, for each default recipe site (Ricardo, Trois fois par jour, Coup de Pouce, Allrecipes), check for an official API or feed (developer API, partner program, RSS) whose terms allow this use, and record the result in `docs/DECISIONS.md`. Where one exists, "from <site>" requests and shared links use it before Google Search grounding or AI page reading. For shared links, the recipe's structured data published in the page for machines (schema.org `Recipe`, the format search engines read) is read first, and the AI only fills what is missing; the page is read once, because the user shared it. **Result (checked 2026-12-18, `docs/DECISIONS.md`):** none of the four sites has an official API. Shared links are read by Google through Gemini's URL context tool (free), which sees the page with its structured data; the app's server never downloads the sites' pages itself.
- **Language.** The reply language follows the language of the user’s message.
- **Limits.** Per-household daily limit in each function (`ai_usage`; photos 100 (owner change 2026-12-18), typed changes 60, recipes 40). A request the AI fails to answer is given back. On rate-limit or provider errors the UI shows a clear message and offers manual entry.
- **Golden tests.** The owner supplies about 10 real photos of the fridge, freezer, and pantry. They live in `ai/golden` with expected item lists and are scored by the AI eval workflow (GitHub Actions) to compare prompts and models.

## 6. Milestones

### M0. Setup and verification

Create accounts and repo, verify current free-tier limits, scaffold the PWA with CI (app shell, theme tokens, and bottom navigation from the mockup), and deploy it. **Done when:** the deployed URL opens in Chrome on the owner’s Android phone and installs to the Home Screen.

### M1. Auth and household

Email sign-in (code or link), create a household, join with an invite code, RLS policies. (Owner addition 2026-12-18: an invited person can join with the invitation code alone, without an email, and add an email later in More → Account.) **Done when:** two accounts see the same household, and a third account cannot read it (automated RLS test).

### M2. Inventory and sync

Manual add, edit, delete, and move between fridge, freezer, and pantry. Realtime sync. Language switch (en, fr-CA). A Settings screen (language, units, household, invite code, dietary preference). The app shell and the last synced inventory are cached so the app opens offline (read-only). **Done when:** a change on one device appears on a second device (a second phone or a desktop browser) in under 2 seconds.

### M3. Photo and text to inventory

A text box where the user types an update (for example “add two liters of milk”, “we finished the chicken”, “move the peas to the freezer”), which a `parse-text-update` function turns into proposed add, update, remove, and move changes that the user confirms. Camera capture, resize, `analyze-photo` function, review screen to confirm, edit, or remove each item, clarifying questions, and the freezer prompt for items that could be frozen. **Done when:** on the golden set at least 80 percent of items are either correct or flagged with a question, and nothing is saved without confirmation. (Owner decision 2026-12-18: counted on the items the AI lists, “Right”; the share of the food in the photos it lists, “Found”, is reported by the AI eval and tracked to improve.) At least 9 of 10 sample typed updates, in English and in French, produce the correct proposed changes.


### M3b. Sign-up by invitation only (owner decision, 2026-12-17)

Small task built with M3 and shipped in the same merge, so the AI functions are never live with open sign-up (owner decision). Creating a household needs a valid one-time code: "Share the app" makes one (new household) next to the existing household invite (join). Without a code, a signed-in account sees only a "You need an invitation" screen with a field for the code. Existing households and members are not affected. The database refuses `create_household` without a valid code, so the rule can't be skipped by calling the database directly. **Done when:** automated tests show that a new account without a code can't create a household or use the AI functions, that a "Share the app" code creates one household once, that a used or expired code is refused, and that existing members still work.

### M4. Expiry and notifications

Shelf-life table, estimated expiry dates, “maybe gone bad” flag, user override, a setting for how many days before expiry to notify, daily check at a fixed morning time in the user’s time zone, a notification permission prompt at a sensible moment, Web Push. Researched 2026-12-17: services and limits in `docs/SERVICES.md`, design and the owner's choices in `docs/DECISIONS.md` ("M4 research"); FoodKeeper source data in `data/foodkeeper/`. **Done when:** a test item near expiry triggers a notification on the Android phone with the app installed.

### M5. Recipes: suggestions, filters and chat

Recipes tab that opens on suggestions from the inventory for supper, whatever the time (owner change 2026-12-19), meal type, time and difficulty filters, chat with the prompts from Spec section 5, the ready-made prompt buttons, suggestions saved for the day (no new request when the tab is reopened), structured recipe cards with time, difficulty, servings, and have/missing ingredients, "Don't suggest again" with the Hidden recipes list, recipe sources from real web pages (see AI layer: "from <site>" chat requests searched with Gemini 2.5 Flash-Lite within its free daily limit, and a browser search link when it is used up), the **Choose ingredients** filter with its free browser search, and an “add missing to shopping list” action (this builds the basic shared shopping list, and M7 adds the rest). The household dietary preference is passed to the prompts. Before starting, record the current free-tier limits and set the recipe daily limit. **Done when:** the three sample prompts in the Spec return valid cards in the user’s language; opening the tab shows supper suggestions without typing; reopening it for the same meal uses no new AI request, while pulling down or changing the inventory makes new ones; each ready-made prompt returns valid cards in both languages; each filter only returns matching recipes; a hidden recipe is not suggested again; every source shown links to a page Google returned for that request (checked by an AI eval run, like M3); "from Ricardo" with no searches left opens the browser search instead of inventing a recipe; and chosen ingredients open a browser search with those ingredients (and the site, if chosen) in the user's language.

### M6. Grocery mode

Photo of the groceries produces proposed inventory updates (adds, or updates of matching items), freezer question, confirmation before saving. Receipts were added later (owner change 2026-12-18). Marking a recipe as cooked deducts ingredients (with confirmation) and offers "Don't suggest again"; the full "Did you like it?" question (star or hide) comes with favorites in M7. **Done when:** a real groceries photo (or receipt, if in scope) updates the inventory after confirmation, and cooking a recipe deducts its ingredients after confirmation.

### M7. Shopping list, substitutions, saved and favorite recipes

Shopping list polish (category grouping, check-off, Clear, live editing by both users), substitution suggestions for missing ingredients, and the saved recipes list (Save Recipe) shared by the household. **Recipes from a link** (moved from M5, owner decision 2026-12-17): the app as an Android share target, "Add a recipe from a link" for iPhone and computers, and the page read into a recipe card with its site and link, ready to save or star. Favorites (owner addition): star a recipe, "Did you like it?" after cooking, favorites pinned at the top of the Recipes tab, the "You might like these" / "Something new to explore" sections, and the favorites' websites as preferred sources. **Done when:** both users can edit the list at the same time without losing changes, with a few favorites the Recipes tab shows all three sections, none suggesting a hidden recipe; and a recipe page shared from the phone's browser becomes a recipe card with the right site and link that can be saved and starred.

### M8. Price comparison

Details in section 7 of this plan. **Done when:** a shopping list of 10 items returns prices from at least three of Métro, Super C, Maxi, and IGA, with a cheapest-per-item view and a cheapest-single-store view, and a failed store does not break the others.

### M9. Hardening

Error and empty states, accessibility pass, native French review by the owner, privacy notice in the app, cost check, end-to-end tests on a phone-sized viewport, Export data (JSON), final documentation. **Done when:** the Spec’s MVP acceptance criteria (section 9) all pass on the Android phone and the monthly cost is 0 USD.

### M10. iPhone support and later options

iPhone support (verify the PWA, camera, and Web Push on iOS 16.4 or later and fix iPhone-specific issues), Capacitor wrapper for the app stores, a local AI option on the PC, one person in several households (multi-household), product-readiness review (including whether sign-up opens to everyone, a separate AI quota per household, and what store publishing needs: see `docs/BACKLOG.md`), seasonal and special-occasion recipes, and anything else in `docs/BACKLOG.md` the owner picks.

## 7. Price module (M8)

1. **Research first.** For each of Métro, Super C, Maxi, and IGA, pick the most reliable source, in this order (owner addition 2026-12-18): (a) an official API or data feed whose terms allow this use; (b) an aggregator's API or feed whose terms allow it; (c) the official online flyer or online grocery site, where its terms and robots rules allow automated reading; (d) otherwise manual price entry for that store (owner decision 2026-12-18: respect each site's terms). Read the site’s terms of use and robots rules, and record the decision and the reasoning in `docs/PRICES.md`. Prefer the least fragile source.
2. **Find the stores.** Locate the nearest location of each banner to the owner's home and save it in the `stores` table.
3. **Plugin interface.** Each store implements `findProducts(query)` and returns name, size, price, unit price, sale flag, source URL, and fetch time. One plugin per store, in its own file.
4. **Matching.** Normalize French product names, then match shopping items to candidates with the AI `matchProducts` call. The user can correct a match, and the correction is remembered per household (it contains no personal data).
5. **Behavior.** Fetch on request, with an 8-second timeout per store. The browser calls the prices function once per store, in parallel, so one slow store cannot hit the function’s time limit. Show partial results. Cache in the browser for about 3 days. Identify the client honestly and rate-limit requests politely.
6. **Fallback.** If a store cannot be fetched, the user can enter a price manually for that store.
7. **Output.** Cheapest option per item, cheapest total at a single store, and the difference if the list is split across stores.

## 8. Testing

- **Unit tests** (Vitest) for shared logic: shelf life, unit handling, matching helpers.
- **RLS tests** against a local Supabase instance for every table.
- **AI contract tests** with a fake provider, and the **AI eval** workflow (GitHub Actions, real Gemini) on the golden photos, typed sentences and, from M5, recipe cases; it runs on every prompt or model change.
- **End-to-end tests** (Playwright, phone viewport, in CI against a local Supabase with the fake AI) for sign-in, add item, photo review, text update, recipe suggestions and filters, shopping list.
- **Device checklist** run by the owner on Android Chrome (installed PWA) at the end of each milestone: install, camera, sync, notification.

## 9. Security and privacy

- API keys live only in Supabase secrets. Edge Functions check the user’s sign-in (`auth.getUser`) before doing anything.
- Sign-up by invitation only (M3b): without a valid code an account can't start or join a household, so it sees nothing and can't use the AI. Enforced in the database.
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
| Anyone who finds the app's address can sign up and use the shared free AI quota (per Google project, not per household). No money at risk on the free tier, but the family's AI could be unavailable for the day. | Per-household daily limits (built) and sign-up by invitation only (owner decision, M3b, ships with M3). Never turn on billing on the Google project without a budget cap. |
| Search grounding (recipe sources) has a small free daily limit or becomes paid. **Confirmed 2026-12-17:** none on the free tier for Gemini 3 and newer, about 20 a day on 2.5 Flash-Lite; its terms also restrict caching and saving | Decided 2026-12-17: search only for chat requests that name a site, within the free limit; then a browser search link; sharing a page into the app always works and costs no search (`docs/DECISIONS.md`, "M5 research") |
| Recipe suggestions use more AI than expected (every tab open) | One request for all sections, kept for the day; filters applied on the phone first; a recipe daily limit |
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
| M3b Invitation only | Medium | Database rule plus setup screen (done) |
| M4 Expiry and notifications | Medium | High only if Web Push misbehaves |
| M5 Recipes: suggestions, filters, chat, sources | High | Now the largest milestone: several sections, filters (with Choose ingredients), search grounding and an eval; sharing pages moved to M7 to keep it in bounds |
| M6 Grocery mode | Medium | Builds on M3 |
| M7 Shopping list and favorites | Medium | Clear requirements; now also recipes from a shared link |
| M8 Price comparison | High | Fragile sources and fuzzy matching |
| M9 Hardening | Medium | High for the security and privacy review |
| M10 iPhone support | High | Platform-specific problems are hard to predict |

- **Small edits** (renames, typos, colors) can use low effort.
- **If a task keeps failing** at medium, raise the effort instead of rewording the request.
