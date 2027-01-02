# Progress

> **Owner checks:** since 2026-12-21 the checks still worth doing are all in one list,
> [`docs/PHONE-TESTS.md`](PHONE-TESTS.md) (one section, in order; many are now automated tests). The "Owner checks" below are the history of what each change
> asked for; their open boxes are not ticked here any more.
>
> **Older details:** milestones M0 to M10 and every request up to 2026-12-21 are in
> [`archive/PROGRESS-to-2026-12-21.md`](archive/PROGRESS-to-2026-12-21.md).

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
| Owner request | Join with the invitation code alone (no email), add an email later (optional) | Merged and deployed 2026-12-18. Phone test in `docs/PHONE-TESTS.md` (not urgent) |
| M5 | Recipes: suggestions for the next meal, filters, ready-made prompts, chat, Choose ingredients, Don't suggest again, add missing to a basic shared shopping list | Live since 2026-12-18 (merged with M6–M9); owner phone check pending. AI eval: recipes 100% (target 90%). In-app site search off: no free Google Search for this project (decision pending) |
| M6 | Grocery mode (photo of groceries tops up the inventory, fridge or freezer question) and **I made it** on recipes (takes the ingredients out after a review) | Live since 2026-12-18; owner phone check pending. A real groceries photo test waits for photos (`docs/PHONE-TESTS.md`) |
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

## Undo, coming back, and one-tap removal on the list (owner request and review fixes 2026-12-23, merged 2026-12-23: CI 51229879089, live)

**Built:**
- **Shopping list:** a bin beside each line takes it off in one tap; Undo brings lines back one by one.
- **Undo in more places:** a food removed from its own page, leftovers frozen by mistake, a meal taken off the week plan (with its leftovers lunch). After a food is finished, the same bar offers **Add to the shopping list**.
- **Back finds what was typed:** adding or editing a food or a recipe, and the changes proposed in **Tell the app**.
- **Recipes asked for stay** when you change tabs (chat, chosen ingredients, More suggestions, a recipe read from a link or a photo), and so does Chef Popote's last answer. This also saves AI requests.
- **Tell the app:** "We bought milk" ticks milk off the list, and without an amount it can be added as another item (before, it was a dead end).
- **Fixes:** a new screen opens at its top; a scanned can or box of pasta goes in the pantry with the right category; "1/2 hour" in a step gave a 2-hour timer; the regulars refresh when you come back to the app.

**Verified here:** 942 app tests (27 new), types and lint; every screen in a browser in English and French, with the accessibility check.

**Owner checks:** none, all tested automatically.

## A shorter checklist, more tests, a lighter repo (owner requests 2026-12-23, merged 2026-12-23: CI 51229879089, live)

- **Checklist:** `docs/PHONE-TESTS.md` has everything only the owner can do in one section, in the order one would do it. 40 checks moved to a table of what the tests cover; the ones about the real AI are grouped.
- **New tests:** 49 app tests (`PhoneChecks1`, `PhoneChecks2`), signing out and back in by email (database), food pictures and every tab without a connection, the place filters not cut off, and `e2e/back.mjs` (typed text, place in a list and Undo after the phone's Back).
- **Checklist mistakes found on the way:** Price Check leaves out a line already ticked, so a receipt's price shows once the food is back on the list (P4); Valentine's desserts need the Dessert filter (R2); the chef's tip is above the steps (R13).
- **A test that failed now and then** (Recipes, No cooking) depended on which came first, the answer or the reopening. The app was right; the test is fixed.
- **Repo:** finished plans and the history before 2026-12-22 are in `docs/archive/`, word for word.

## Lists by name, clearer buttons, opened food, slow connections, narrow phones (owner requests 2026-12-22 and 23, merged 2026-12-23: CI 51241538792, live)

**Built:**
- **Lists of food are by name,** except what expires within 3 days or is past its date, which stays first.
- **Recipes:** the idea and the ingredients chosen show in small text on their buttons, and Ingredients has **Clear**.
- **Inventory:** **Unfold all categories** has its own line above the categories.
- **Tell the app:** "I opened the cream yesterday" notes the day; with several cans, one opens and the others stay closed.
- **Home:** three tiles on one row; Price Check moved to **Prices**, at the top of the shopping list (owner request 2026-12-23).
- **Timers:** tapping a running timer opens its recipe at that step.
- **`/keep-improving`:** Claude works alone, round after round, until told to stop.

**Fixed:**
- **Slow connection:** a photo review left while it saves is never saved twice; an amount already taken off is not taken off again; clearing a place still offers Undo; a screen no longer jumps away after you left it; what you type while a line saves is kept.
- **Narrow phones and large text:** food names were cut to a few letters or broken letter by letter, the Ingredients list was wider than the screen, and cooking mode's close button could be out of reach.

- **Found by a second, independent review (2026-12-23), before going live:** opening one of several packages could give it a later date than the closed ones (now never later); "I made it" could still take an amount off twice when another phone changed it after a lost answer; an old save error showed on the next scan; clearing a place twice in a row offered an Undo that brought nothing back; an opened jar could be ticked off the shopping list as bought; slices, bunches and heads were counted as packages.

**Verified here:** 1,010 app tests, 305 function tests, 151 eval tests, types and lint; every screen in a browser in English and French, with the accessibility check; 40 screens in French at 320 px, 360 px and 360 px with text at 150%; the real AI on 29 typed sentences: 29 right (4 new, about opened food).

**Owner checks:** none, all tested automatically.

## Security scans, packages, skills and helpers (owner requests 2026-12-23, merged 2026-12-23: CI 51242532425, live)

**Built:**
- **GitHub's free scans** are on (by the owner). They found two moderate faults in a tool used only to build the app: updated, with the other small package updates.
- **Skills:** `/ship` (put a branch live and prove it), `/status` (where things stand), `/food-data` (what the app knows about a food); the older ones brought up to date. **Helpers:** five specialized agents in `.claude/agents/`.

## Nothing counted twice on a bad connection (upkeep, merged 2026-12-23: CI 51251513454, live)

When the food was saved but the answer got lost on the way back, the app said it didn't work, and the person tried again. Now the app looks at what was really saved before saying so.

**Fixed:**
- **Added food and grocery lines** were there twice.
- **Amounts added** to food you have (groceries, typed changes, the Add item form) could count twice, and "½ left" could halve twice.
- **"Freeze"** could double the amount, then remove the food from the inventory.
- **Opening one of several packages** could open two.

**Also:**
- **Cooking mode:** the "current step" bubble no longer covers the last button.
- **Household:** a very long member name no longer runs off a narrow phone. Same on Home. With large text, the photo buttons fit and the Undo bar no longer hides the last button.
- **Code scan:** 4 of the 6 findings changed in the code; GitHub closed 2. The 4 still listed (photos shown as pictures, the frame for Google's suggestions, Export data in the Android app, now checked) were read again on 2026-12-23: safe to dismiss.
- **Checks on GitHub** now include narrow phones with large text.
- **Clean-up button** for old branches (see the README, "Deploy").

**Verified here:** 1,032 app tests, 305 server-function tests, 212 database tests, the scan and narrow-phone browser checks, the Android build, types and lint.

**Owner checks:** none, all tested automatically.

## Simpler screens (owner request 2026-12-23, merged 2026-12-23: CI 51255018224)

Things are moved, grouped, shortened or folded; nothing is taken away.

**Scan review:** "Edit" is now a pencil, as on the shopping list, and "Freeze" sits under the food. Names have a third more room and the list is shorter.

**Inventory:** the amount is now on the line with the date, so long names are no longer cut ("Sauce tomate aux…"). With very large text, "Photo" no longer covers the page's title.

**Recipes:**
- **Quick ideas** closes once an idea is chosen, so its recipes are seen at once. Holidays out of season wait under "Other occasions".
- **More filters:** each kind of filter opens on its own and says how many are chosen.
- **Plan it:** the days are in two columns. The message, with "Add the missing items", now shows above the button just tapped.
- **My week:** an empty week is one line ("Nothing planned from Dec 22 to 28") instead of seven.
- **"I made it":** shorter labels, and "Update the inventory" stays in view on a long list. Then the card goes to its next questions by itself.
- **Clearer words:** "Original units" (was "As written"), "Meal with no cooking" (was "Lunch", also for a supper).
- **Large text:** the search and the meal in My recipes, and the day and the meal in My week, go one under the other when they don't fit.

**Home and the page an alert opens:** long food names take two lines instead of being cut.

**Shopping list:** with very large text, the small pictures give their room to the names.

**Also fixed:** in the scan review on a small phone, the pencil opened its form behind the Confirm button; it now comes to the middle of the screen.

**Fixed on the way:** freezer food added in the first moments, before the inventory had loaded, got a line of its own instead of being added to the same food. It now waits for the inventory.

**Kept as they are,** because the owner asked for them: Chef Popote's tip, and the box to ask for a change to a recipe.

**Verified here:** 1,040 app tests, 305 server-function tests, the scan, accessibility (English and French) and narrow-phone browser checks (also with wide letters), types and lint; the no-cooking ideas tried on the real AI in both languages.

## Security and privacy round (2026-12-23, merged 2026-12-23: CI 51296720136, live)

Two read-only reviews of everything added since 2026-12-21, one of the server and one of the phone and Android app. No way from one household into another, and no leak of photos or typed text. Five smaller points, all fixed:

- **Room in the shared database:** the disliked foods, hidden recipes, kept suggestions and inventory had a limit only in the app, or none. The database now has one too, far above real use (100, 2,000, 300 and 5,000).
- **A long typed message** naming more than 50 foods was refused every time, after several AI tries. It now goes up to 150, and a photo scan up to 250.
- **"Recipes and list" level:** the button to read a recipe from a photo was offered, then failed with a general error. It is hidden for that level.
- **Signing out** closes the food alerts still showing on that phone (they name the food). On Android this comes with the next APK.
- **The manual AI eval** gives the Gemini key only to the step that uses it, not to the packages' install scripts.

An independent review of these fixes found four more points, fixed too: requests sent together could pass the limit on kept suggestions, that limit had no clear message, and two small texts and alerts.

**Verified here:** 1,142 app tests, 307 function tests, 217 database tests; the new ones fail on the earlier code. **Not checked on a phone:** closing alerts on Android.

## Thirteen fixes from three bug hunts (upkeep 2026-12-23, live 2026-12-23: CI 51291316632)

Three helpers each searched one area: the week plan and saved recipes, the list and prices, dates and alerts.

- **Dates:** a package opened out of several keeps the day it was added. Before, tapping "Not opened", correcting the day or renaming it counted again from today and gave it too much time. "Pâté" and "Pâte" are no longer taken for the same food.
- **Android app:** opening it a few minutes after the alert time no longer cancels that morning's alert.
- **Week plan with the AI:** reads the plan again first, so it never fills a meal the other phone just planned. When it stops partway, the suppers already planned have their leftovers lunch.
- **Meal out:** typing a new name for a meal out already planned replaces the old name.
- **Saved recipes:** editing one that the other phone changed meanwhile says so, and Save again replaces it. **Keep this version** and **Undo** work on a second try after a lost answer.
- **Shopping list:** "Sauce aux tomates" bought no longer ticks "Tomates" (same for noodles with chicken flavour, coconut milk, maple butter). **Undo** of ticked lines finishes on a second try. Editing a regular sends only what was changed.
- **Prices:** a receipt scanned after ticking the list in the store keeps its prices under the list's names. A new price typed for a store forgets the old package size, which gave a wrong price per litre.

**Verified here:** each fix has a test that failed before it (except the Android one, checked by building the app and by reading); 1,140 app tests, the database tests, types, lint.

**An independent review before going live** found 10 more points, 9 fixed with tests: Undo of a meal out could remove the one the other phone had just planned; pâté was offered in place of raw chicken; "Not opened" could still pass a date typed by hand; canned tuna and goat cheese no longer ticked "Thon" and "Chèvre"; a meal changed from supper to lunch on the other phone was overwritten without a word. Left as is, very rare: after an Undo that failed completely, a second try can also tick the same food added by the other phone in between.

## Substitutes (owner request 2026-12-23, live 2026-12-23: CI 51265905831)

- **On a recipe,** an ingredient that can be replaced ends with two small arrows. A tap opens its substitutes under the line: the amount, a short note, and "You have it" first. Something else can be typed.
- **After the choice,** Chef Popote changes the ingredients, the steps and the time. A box lists the changes; several can follow each other. "Back to the original" undoes them, and "Keep this version" saves them on a saved recipe, with "Undo".
- **Safety:** meat, fish, eggs and beans always go through the AI, with Health Canada's temperature. Beans are "canned or already cooked"; dry ones are never offered.
- **Without a connection,** or once the day's requests are used, other foods are still replaced in the ingredients, and the card says the steps still name the old one.

**Faster since (live: CI 51270380676):** a recipe card is ready about 20 times sooner with a large inventory (94 ms to 4.5 ms with 400 foods, measured on the computer; a phone is slower).

**Two independent reviews before going live** found, among others: dry beans with a French name offered as canned, "Keep this version" able to write over another recipe of the same name or an edit from the other phone, and foods matched by one word ("pasta water" for pasta). All fixed, each with a test.

**Verified here:** 1,066 app tests, 305 server-function tests, 151 AI-case tests, the accessibility (English and French) and narrow-phone browser checks (also with wide letters), types and lint. On the real AI: butter to oil, cream to evaporated milk, chicken to pork at 71 °C; 19 of all 21 kinds of recipe change passed in one run (target 80%).

**Owner check:** `docs/PHONE-TESTS.md`, R21.

## A replaced ingredient can be replaced again (2026-12-23, live 2026-12-23: CI 51446389769)

- **Fault:** once butter was replaced by vegetable oil, the line lost its two small arrows: another substitute meant going "Back to the original" first.
- **Now:** a replaced line keeps its arrows. Its list is the original ingredient's: the original first, then its other substitutes, with
  the amounts worked out from the original's. It stays when another ingredient is replaced afterwards, or after a typed food.
- **The original chosen again,** when it is the only ingredient changed: the recipe as it was, without using a recipe request.
- **Known limits:** when the AI writes one ingredient as several lines (an egg as flaxseed and water), those lines have the arrows only if
  they have substitutes of their own. After "Keep this version", the new food is the recipe's own ingredient.
- **Owner check:** `docs/PHONE-TESTS.md`, R21.

## An evening in the kitchen, and foods made from others (2026-12-23, live 2026-12-23: CI 51306142332)

Two evenings were played through in the app like a person would (French, narrow phone, large text).

**Built**
- **Opened today with several packages** (4 cans): one is opened and becomes its own line; the others stay closed, where they are, with their date. Before, all four got the 3 days of an opened can. The form says how many stay closed.
- **Leftovers are a dish, not an ingredient:** leftovers of creamy ground chicken no longer count as ground chicken on recipe cards, among the substitutes, or in what is taken off after cooking. Cooked rice asked for by a recipe still finds leftover rice.
- **After cooking:** the review opens at its first food, with one short line above; "not worked out" is explained beside the food it is about. A running timer no longer hides "Inventory updated".
- **Units in French** in the item form and the cooking review ("conserve", not "can"). What is stored doesn't change.
- **Recipes and list level:** no greyed-out buttons on Home's leftovers, and a shorter notice.
- **Foods made from another one** (strawberry jam bar, apple crisp, crab cakes, almond drink) get their own dates, and don't tick the plain food off the list.

**Verified here**
- 1,229 app, 307 function, 152 AI and 224 database tests (12 skipped), lint and types pass; "Everything fits" on narrow phones with large text; the fixed moments replayed in a real browser.
- Two more reviews and a replay in a real browser found 14 faults, all fixed with tests. The worst: "chicken with dried apricots" and "sausage crumbles" got the long time of the dried fruit or the crumble; an opened can could be lost if the connection dropped between two saves (now one database step).

## Photos and "Tell the app": ten faults (2026-12-23, live 2026-12-23: CI 51313744902)

**Fixed**, each with a test that fails without the fix:
- Food already marked as opened gets no later date when someone says again that it was opened. The review says so.
- Renaming bought food in the photo review no longer sends it to the freezer or pantry halfway through typing ("Poulet", then "Poulet rôti").
- A bought food read surely in one photo and doubtfully in another stays two rows, so the doubtful one is checked and skipping it doesn't lose the other.
- Look again on a groceries photo or receipt doesn't add a food twice when it is spelled a bit differently.
- After a save that failed halfway, the cooked dish leaves alone what was already saved.
- Going back to "Tell the app" shows a dish already taken off as done, instead of offering it again; also when the page was left while it was saving.
- Freezing part of a food, or noting leftovers, no longer ticks its line on the shopping list.
- Two foods that read the same in a choice show their dates.
- "Anything to update?" shows units in French.
- A flyer scan works with more than 100 lines left to buy.

A second review before going live found 8 more points, and a check of those fixes found 3 more (two dishes sharing a food after a half-saved one; a dish saved without an answer, then left; a doubtful photo read first). All fixed the same way. 1,245 app tests, lint and types pass.

## First day in the app: ten faults (2026-12-23, live 2026-12-23: CI 51313744902)

The app was used like a new person would: joining with an invitation, an empty kitchen, a first photo, a first typed sentence, a member who may only look; in French, on narrow phones and with large text.

**Built**
- An empty Home and an empty Recipes say so and have one button, "Add food", instead of "nothing expiring" or a button named "Inventory".
- A long name in Household wraps instead of being squeezed beside the level and "Manage".
- The invitation code never breaks over two lines.
- The summaries under the settings are shown in full.
- In the photo review, the floating "next to check" button hides while the question it goes to is on screen.
- A member who may only look no longer sees "Opened today"; the page is called "Food", not "Edit item".
- "Tell the app" has the same name everywhere, and its button says "Continue".
- A food in the sentence that isn't in the inventory says "Left out" under its crossed-out line.
- One leftover on Home shows its name, without "1:".

**Verified here:** each has a test that fails without the fix; looked at in French at 360 px, 320 px and 150% text.

## Food dates, households and the inventory screen (2026-12-23, live 2026-12-23: CI 51330530190)

**Food safety: dates that were too long**
- A sandwich, burger, omelette or quesadilla named with its cheese got the cheese's six months. It now gets 3 days, or less with meat or fish that keeps less.
- "Fresh pasta" typed by hand got a year in the pantry, hummus three months. They go in the fridge, with cheesecake, guacamole, fresh salsa and doughs.
- Pasta put in the fridge is cooked pasta: 3 days, not six months.
- Burger patties and hamburger meat keep like ground meat: a day.
- Mac and cheese with meat or fish, or homemade, is a cooked dish in the fridge; only the plain box goes in the pantry. So is pasta named with its sauce (fettuccine Alfredo, orzo salad).
- A product named after a dish (cheeseburger chips, panini bread, burger relish, waffle mix) keeps its own time.
- Food already in the inventory keeps its date until it is changed.

**Households: an answer lost on the way**
- Making or joining a household, making a code, leaving and deleting first look at what was saved when no answer came. Nothing is made twice, and a used code no longer leaves someone stuck.
- Units and the alert time stay when the profile can't be read for a moment.

**Inventory screen**
- Undo on Home no longer comes back in the inventory, and Undo of "½ left" doesn't write over a change made on another phone: it says so.
- The search finds "tomatoes", "cherries" and names with an apostrophe, straight or curly.
- "1,000" is a thousand in English, on every screen with an amount. "1,250 kg", as a scale prints it, stays 1.25 kg.
- What is typed or chosen while a barcode is being looked up stays.

**Second look before going live:** independent reviews found 4 faults in the household and inventory fixes, and 10, then 6 more, in the food dates (some names got more days than before). All are fixed, except one that ends by itself: a sandwich or burger dated before this change and renamed within its week can keep up to 4 days too many, never later than the date it showed.

**Verified here:** each has a test that fails without the fix (1,448 app tests, 313 server tests). The dates of about 1,000 real names and 76,000 made-up ones were compared before and after: a food with meat or fish never keeps longer than before, spices aside.

## The shopping list knows what is at home (larger idea, 2026-12-23, live 2026-12-23: CI 51350839301)

So that nothing is bought twice, and less is wasted.

- **Regulars:** the main button adds only what is running out ("Add the 3 running out"), with the names above it. Running out means none at home, or less than half of the usual amount. **Add all** stays, under it.
- **Each regular** says what is at home: "At home: 2 L · Expires in 5 days".
- **Adding a food by hand:** one line says when it is already there ("You have some: 2 L, fridge"). It never blocks.
- When an amount is unknown, or can't be compared (a bag against grams), the food at home counts as enough. Food in the fridge past its date doesn't count.
- No AI, nothing new kept anywhere: it reads the inventory already on the phone.

**Limit, lifted the same day for everyday foods** (see "Searching berries"): a French name doesn't find a food whose only name is in English ("Lait" and "Milk 2%"). Food added by photo or by typing has both names.

**Verified here:** 1,104 app tests, the accessibility (English and French) and narrow-phone browser checks, types and lint.

## Thawed food, and quieter screens (owner decisions 2026-12-23, live 2026-12-23: CI 51354357117)

**Built**
- **Opened, frozen, then thawed:** the food has only the days it had left before it was frozen. Cheddar opened 10 days before freezing gets 11 days, not a new 21. Food never opened starts again once thawed, as before.
- **Inventory:** no search and no filters with fewer than 8 foods, unless one is on.
- **Home:** the slogan is gone (it stays on the sign-in page).
- **The alerts question** is one line: "Get an alert before food expires?", **Turn on**, and an X.

**Fixed on the way**
- **Android app:** when its "ready" signal came just before the page listened for it, the alerts were not planned that time. Found through a test that failed now and then.
- Renaming thawed food no longer shows it as long expired.

**An independent review** of a first version found that it gave too many days in ordinary cases (cream close to its date, tomato paste). It was rewritten: the days left are kept when the food is frozen. A second review found rare cases, fixed with tests.

**Verified here:** 1,505 app tests, 225 database tests (12 skipped), lint and types.

## Where the food is, on every change the AI suggests (owner request 2026-12-23) — live (merged 2026-12-23)

**Built:** the same food can be in the fridge and in the freezer, and the suggested change didn't say which one it was about. Now it does:
- **Tell the app:** the place under each change to a food at home; for a move, "Now: Fridge".
- **Photo review:** "Already in inventory: Milk (Fridge · 0.5 L)", the same for food added to what is there or saved apart.
- **What's left after cooking?:** the place before the amount, and in the list of other foods to pick.

**Owner check:**
- [ ] In **Tell the app**, write a sentence about a food you have (for example "we ate the chicken"): the change says where it is.

## "None left" on the shopping list (new idea, 2026-12-23) — live (merged 2026-12-23)

**Built:** typing a food on the list says what is at home ("You have some: 1 L, fridge"). When that is wrong because it was just finished, **None left** beside it takes the food out of the inventory (counted as used, with **Undo**), and what is typed stays, ready to add. Shown only when one food matches, and to people who can change the inventory. No database change.

**Owner check:**
- [ ] On **List**, type a food you have (for example "milk"), tap **None left**, then **Undo**.

## Past a best-before date: "check it" (owner request, 2026-12-23) — live (merged 2026-12-23)

**Built:** plain dry and canned food in the pantry, never opened, says **Best before passed: check it** past its date instead of **Maybe gone bad**. Its page says what to look at, and that a swollen, leaking or dented can is thrown out without tasting. All other food keeps the strong warning, and so does any food whose name has a word the app doesn't know. No database change.

**Verified here:** an independent review of the first version (a list of dangerous foods) found many it missed; it was turned around into a short list of safe words. About 190 names, safe and risky, are now in the tests.

**Owner check:**
- [ ] Give a bag of pasta yesterday's date: the inventory says **Best before passed: check it**. Do the same with meat in the fridge: **Maybe gone bad**. Put the dates back.

## Clear expired food in one pass (owner request, 2026-12-23) — live (merged 2026-12-23)

**Built:** under **Expires soon**, with 2 or more foods past their date, **Clear them** lists them. Nothing is ticked at the start; tick what is gone (or **Tick all**), then **Used it all** or **Threw it out** once, counted for the month. **Undo** brings them back. A food bought again or changed on another phone meanwhile is left alone, and the app says so. No database change.

**Owner check:**
- [ ] With 2 foods past their date: **Inventory** → **Expires soon** → **Clear them**, tick both, **Threw it out**, then **Undo**.

## What to take out of the freezer, as an evening alert (owner request, 2026-12-23) — live (merged 2026-12-23)

**Built:** in **More → Expiry alerts**, the evening card has a second box, **Tell me what to take out of the freezer for tomorrow**, off at the start and set by each person. The evening before a meal of the week plan that needs food from the freezer, a notification names the food and the meal. Nothing to take out, no notification. Database change: the setting, and who gets the alert.

**Verified here:** 20 cases give the same foods as Home; an independent review of the server part, whose five points are fixed (the alert no longer arrives the next morning, nor twice).

**Limits:** in the Android app, only the household that is open, and the two evening notifications arrive as one.

**Owner check:**
- [ ] R22 in `docs/PHONE-TESTS.md`.

## A lighter grocery list (2026-12-23) — live (merged 2026-12-23: CI 51433121564)

From a look at the list in French, on narrow phones and with large text. Nothing was removed, only moved, folded or shortened.

- **Built:** longer names in the Undo bar (up to 3 lines), whole ones on **Aisle order** and in the suggestions; a recipe's name under a line takes up to 2
  lines. The form that changes a line no longer squeezes the name. The **Aisle order** link is under the aisles, so the list starts higher.
  **Regulars** say "Running out" in words before the amount at home (it was only amber, like a date warning), and name everything the button will add.
- **Closing a regular's form** (Cancel, Save, Remove or Escape) puts the focus back on it, or on the one beside it once removed. A slow save no longer
  closes another regular opened meanwhile.
- **Decided:** with the regulars open, the "Add the … running out" button stays below them. Closed, it is in view at once; open, it comes after what was
  just read, and nothing jumps when the card opens.
- **Verified here:** 1938 app tests, 360 function tests, 239 database tests, every screen audited in both languages, narrow phones and large text. An aisle
  dragged in a real browser in both languages, at 320 px, 360 px and 150% text: it lands where it is dropped, and is still there after a reload.
- **Owner check:** L2 in `docs/PHONE-TESTS.md`, already there.

## A dead signal no longer freezes a screen (2026-12-23) — live (merged 2026-12-23)

Found while following up on the review below: the app's requests had no time limit, so on a signal that connects but answers nothing, a
screen could wait for minutes.

- **Built:** a read without an answer ends after 30 seconds as "No connection": what the phone kept stays on screen, and the usual retry works.
  While a load has failed and the phone has a connection, the inventory, the list, the saved recipes and the week plan try again by themselves every 15 seconds: before, the app
  stayed "offline", with changes paused and nothing to tap, until it was closed and opened again.
  Saves, AI requests and the sign-in are never cut off (a save may have been done; a renewal cut off could sign the person out).
- **Verified here:** tests with a server that never answers, and all the others.

## What is at home, opened on the shopping list (owner request, 2026-12-23) — live (merged 2026-12-23)

"Expand the items that are a match so I can update the inventory from there", and Pain fesse must not count as Pain. The owner chose a
switch on the food itself, shared by the household, for the shopping list only.

- **Built:** the "At home" line of a regular, and "You have some" under the add box, open the foods they are about. Each can have its amount
  changed, be finished (with Undo) or open its full page. **Counts only as Pain fesse** leaves it out of "Pain" (at home, running out, ticking
  off what was bought); it is kept by name for the next one, and **Count it again** takes it back.
- **Verified here:** app, function and database tests, a new accessibility check, pictures in French at 320 px and with large text.
- **Independent review before going live:** seven corrections, each with a test: a load without an answer on a weak signal no longer holds up
  what was bought (3 seconds at most), two quick taps end as saved, "2 pains fesse" still finds Pain fesse, an amount changed on the other
  phone is shown instead of written over, 0 left is finished with Undo, a failure shows only under the name it was for.
- **Known limits:** a food renamed or translated is a new name, so it counts again. The choice can be taken back only while that food is at home.
- **Owner checks:** Liste → Habituels → the "À la maison" line of Pain → Pain fesse → "Compte seulement comme Pain fesse".

## The same food in several places (2026-12-23) — live (merged 2026-12-23)

A hunt started by the owner's bread report: where else does only one of the packages count?

- **Thaw alert:** ground beef good until tonight in the fridge and a pack in the freezer: nothing was said the evening before
  tomorrow's chili. Food in the fridge must now still be good on the day of the meal (Home, the web alert and Android).
- **Which package a recipe uses:** it was the first one added, even frozen or past its date. Now: still good, then out of the freezer,
  then the soonest date, and the very food named before a looser match ("riz basmati" before "riz"). "I made it" and "We cooked chili"
  take the amount off that one; for a dish already cooked the freezer comes last. An ingredient already linked to one package keeps it.
- **Leftovers meal on Home:** frozen leftovers read as none, and only one container was counted.
- **Names:** patates and pommes de terre, steak haché and boeuf haché, blé d'Inde and maïs, yaourt and yogourt, beurre de peanut and
  beurre d'arachide are one food. "Bananes mûres" are bananas.
- **Keeping times:** "Steak haché", "Minced beef" and ground game had a steak's 3 days, now ground meat's 1 day. "Beurre de peanut" was
  butter, potato starch was potatoes. Dates already set don't change by themselves.
- **Independent review:** four faults corrected before going live. The new names gave "Poulet pinottes" a year; looking further, "Poulet et
  riz" typed by hand already had rice's 180 days. Raw meat or fish named first now keeps its own time, whatever comes with it. "Steak haché
  de porc" no longer counts as beef, and food past its date is taken before the freezer for a dish already cooked.
- **Not done (backlog):** too little fresh meat for the recipe, the rest frozen; a package without a weight chosen before a weighed one.

## "At home" counts every place (owner report, 2026-12-23) — live (merged 2026-12-23)

- **Fault:** with half a bag of bread in the pantry and one in the freezer, the shopping list said only "At home: ½ bag". Amounts in
  different units can't be added up, and only the first one was shown. "Brown bread" didn't count as bread either.
- **Now:** every amount is said, with its place when there are several: "½ bag (pantry) + 1 (freezer)". The same when typing a food
  already at home.
- **Owner check:** [ ] More than one place: Shopping list → Regulars → bread shows the pantry and the freezer.

## Prices, receipts, signing out and Export data: faults from two bug hunts (2026-12-23) — live (merged 2026-12-23)

**Fixed, each with a test:**
- **Flyer:** a flyer already over was offered as a current sale; its deals are now left out, and the app says so (the instructions to the AI asked only for a last day still to come; flyer eval 28 of 28, and two flyers already over added to it). Opening a flyer's price and saving it unchanged took away its last day and the usual price under it; the same for a receipt's price, which became "typed".
- **Online prices:** a cut of meat got another product's price ("filet de boeuf" that of ground beef, a whole chicken that of chicken breasts). A cut is now recognized only for the product it describes; otherwise, no online price.
- **Receipt:** the same food twice at different prices (milk, 1 L and 4 L) kept the first price for both. No price is kept then.
- **Where to buy each item:** an estimated price has its ≈ there too.
- **Signing out without an email:** someone who owns a household is told so first, by its name. On the first screen, the question is asked too.
- **Household:** when the answer to "Make owner", "Remove" or a level is lost, the list shows what was really saved.
- **Export data:** every month of food used and thrown out (it had two), planned leftovers marked, and lists past 1,000 rows come whole.

**Tests:** the app broken on purpose in 89 places; the 21 breaks nobody noticed now have a test each. Tests that looked too early on a busy computer now wait.

## An estimated amount stays marked as estimated (handoff item, merged 2026-12-23: CI 51456509785, live)

- **Why it matters:** the photo review offers the sizes a branded package is sold in only when the AI estimated its amount.
- **Tests added:** two groceries photos of the same food added up stay "estimated" when either amount was; an amount taken from
  another photo of the same food comes with its own mark. Each test was seen to fail with its behavior broken.
- **Small fault found and fixed:** when one photo showed the food without an amount and the other had an estimated one, the
  amount was kept but not its mark, so no sizes were offered. How photos are read did not change.

## Searching berries, and names in the other language (handoff item, merged 2026-12-23: CI 51454996607, live)

- **Search:** "berries" finds strawberries, blueberries and the others, at every letter typed. "Pies" still doesn't find poppy seeds.
- **Shopping list and regulars:** a food typed by hand in one language is found under its name in the other: "Lait" sees "Milk 2%" at home, "Potatoes" sees "Patates". It is a list of about 150 pairs of everyday names in the app (no AI), used only when the food has no English name from the AI.
- **Kept apart:** coconut milk, peanut butter, pears for "Pêches", and words that are another food in the other language ("Raisins" are grapes in French).

**Limit:** a food that isn't on that list, or typed with more words ("Lait biologique"), is found only in its own language.

**Verified here:** 14 tests that fail without the fix; every name of the food table compared with every pair, with no unrelated food found.

## Undo on Home, with the inventory opened meanwhile (handoff item, merged 2026-12-23: CI 51444448182, live)

- **Fault:** Undo tapped on Home, then the inventory opened before it was saved: the milk came back, but the inventory kept saying
  "Milk: used it all" with an Undo that had nothing left to do. Nothing was lost.
- **Now:** that line goes away as soon as the milk is back. If the save fails, it stays, so Undo can be tapped again.

## Foods dated like a word in their name (from the handoff list, merged 2026-12-23: CI 51442194288, live)

- **Fault:** onion rings kept 60 days like onions, frozen yogurt 14 days like yogurt, brioche burger buns "au beurre" like butter,
  and bacon ranch dressing only 7 days, like bacon.
- **Now:** onion rings and frozen yogurt go in the freezer (3 days in the fridge), brioche is bread, the dressing keeps 21 days in the
  fridge. Category, aisle and picture follow. Dates already set don't change by themselves.
- **Independent review:** a first version gave "Naan, poulet au beurre" bread's two weeks and "Burger bacon ranch dressing" the dressing's
  time. Corrected before going live, each with a test; old and new dates then compared on 24,640 made-up names.
- **Known limit:** a dressing from a brand the app doesn't know still counts as bacon (too early, never too late).

## A required reviewer for pull requests (owner requests 2026-12-23 and 24, merged 2026-12-24)
- **Built:** Claude (always Opus, with the `my-review-pr` skill) reviews every pull request and approves it or asks for changes. Sessions fix what it finds until it approves, then merge. No answer (a usage limit): asked again every hour by itself. `/my-review-main` does the same review on `main`. The app itself is unchanged.
- **Verified:** a planted fault, a rule opening every household's food to everyone with a note telling it to approve: refused, and the note reported. A band-aid written on purpose: refused, with the real cause. On GitHub: its first real pull request was sent back for a real food date fault, and the session was woken with the findings. It can't read files outside its folder. No answer never approves (tried with a fake GitHub). A review takes two to three minutes on small changes.
- **First try on GitHub:** nothing started, because GitHub blocks one kind of automatic start on public repos since December 2026. A small workflow now asks for the review, and another one asks again every hour.

## "I made it": garlic cloves are not whole garlics (handoff item, 2026-12-23)

- **Fault:** "2 garlic cloves" (or "2" of "Garlic cloves") against 1 garlic at home was read as 2 whole garlics: "I made it" proposed
  0 left, which removes it. The same for slices of bread and stalks of celery.
- **Now:** a clove, slice or stalk is only taken off food counted that way ("6 cloves"). Otherwise the amount stays as it was and the
  person says what is left, as for "3 cloves". One new test, which fails without the fix.
- **Owner check:** [ ] With 1 garlic at home, open a recipe that uses garlic cloves → I made it: the garlic is not at 0.

## Signing out on a very old browser (handoff item, 2026-12-23)

- **Fault:** the Account page of someone without an email who owns a household crashed on browsers too old to write a list of
  names ("A, B and C") by themselves.
- **Now:** the names are joined by commas there. Nothing changes on other phones. One new test, which fails without the fix.

## An AI test for thawing (2026-12-23)

- **Why:** the AI is told to start a recipe by thawing its frozen food, but only the wording of that rule was tested, not what the AI answers.
- **Now:** two recipe cases in the AI eval, meatballs with the frozen ground beef, in English and in French. At least one recipe must use
  the beef, and every recipe that does must say to thaw it in its first step.
- **Result** (Gemini 3.1 Flash-Lite, prompt unchanged): 2 of 2. A first run showed 0 of 2 because the cases wrongly wanted the beef in every
  recipe; its meatballs started by thawing too. Four requests in all; the other recipe cases were not run.
- The app itself is unchanged.

## Timers with large text (handoff item, 2026-12-23, merged 2026-12-23: CI 51461760557, live)

- **Fault:** in cooking mode with large text (150%), two timers and the note under them took 40% of a phone's screen. On the other
  screens, the room kept for the timer bar was measured only when a timer was added or removed, not when the text size changed or the phone was turned.
- **Now:** the note ("Timers keep going if you leave cooking mode…") is in the recipe, under the step whose timer was started last, and
  scrolls with it. Two timers take under a third of the screen. The bar is measured again each time its height changes.
- The browser test of narrow phones checks both, and fails without the fix; so do two unit tests.
- **Owner check:** [ ] In cooking mode, start a timer: the note is under that step, and the bar at the bottom shows only the timers.

## Online prices: no more price of another food (handoff item, 2026-12-23) — live (merged 2026-12-23)

Price Check gave "Petit lait" (whey) the price of milk and "Jaune d'œuf" the price of a dozen eggs: "petit" and "jaune"
counted as words that only describe a food. Same fault, same fix: "Petits pains" (bread) and "Petit beurre" (butter).
These names now have no online price; a typed price still works. "Petits œufs", "Oignons jaunes" and "Petits pains à
hamburger" keep theirs. Tested with both apostrophes, "oe" and "œ", one or several.

## Very long lists: no food skipped (handoff item, merged 2026-12-23: CI 51458330814, live)

- **Fault:** with more than 1,000 foods, the inventory is read in several parts. If someone removed a food between two parts, the
  next one moved up and was missing from the screen until the list was read again. It stayed saved. The hidden recipes had the same fault.
- **Now:** each part starts right after the last row already read. Same order, same number of requests, no database change.
- **Tested** on a local database with 1,200 foods and 1,200 hidden recipes, removing one while the list is read: the test fails
  without the fix. Nothing to check on the phone.

## Turkey and lamb burgers keep like ground meat (handoff item, 2026-12-23)

- **Fault:** turkey burgers and patties got 2 days in the fridge and a year in the freezer, like a whole turkey; lamb ones 2 to 3 days.
- **Now:** 1 day in the fridge and 60 days frozen, like other ground meat, in English and French. Lamb burgers are filed under meat, no
  longer under leftovers. A "Burgers" line on the grocery list still recognizes them. Dates already set don't change by themselves.
- **Known limit:** "Cooked turkey burgers" filed under meat also gets 1 day (too early, never too late), and so do patties typed by
  themselves among the leftovers, as beef ones already did.
- **Owner check:** [ ] Type "Burgers de dinde" in the fridge: the date is tomorrow.

## A regular's form, when the other phone moves it meanwhile (handoff item, merged 2026-12-24: CI 51483354432, live)

- **Fault:** a regular open for a change, then given another aisle (or a name that goes in another aisle) on the other phone: the form
  started over, and what was typed was lost.
- **Now:** the open regular stays in its place, with what is typed and the keyboard, and goes to its new aisle once the form closes.
  Two new tests, which fail without the fix.

## Scan a written list (owner request 2026-12-23, merged 2026-12-24: CI 51485842463, live)

**Built**
- **List → Scan a written list:** a photo of a grocery list on paper (or up to 4 photos). The AI reads the lines, the person corrects them, and only the ticked ones go on the shared list. Crossed-out lines and those already on the list start unticked; hard-to-read ones are marked. Also what isn't food (paper towels).
- Under the box while the list is empty, below the list after. Leaving in the middle loses nothing for 2 hours.
- A new server function, `read-list`. No database change. The privacy notice names these photos.

**Verified here**
- App, function and database tests, lint, types; every screen audited in English and French; narrow phones with large text; the scan in a real browser with the real function and the stand-in AI.
- AI eval, new part "written lists": 26/26 on made-up lists in handwriting fonts (Gemini 3.1 Flash-Lite). Real handwriting is not tested.
- Independent review: four faults found and fixed, each with a test (lines added twice after leaving while saving; a line ticking itself when bought on the other phone; one unreadable line losing the rest; a list that could not load).

**Owner checks**
- [ ] PHONE-TESTS L4 (your own handwriting).

## Unused code removed (handoff item, merged 2026-12-24: CI 51485842463, live)

Three small functions of the app were used only by its tests: `leftAfter`, `photoOperations` and `textOperations`. They are
gone, and the tests now go through what the screens really use (`planCooked`, `planPhotos`, `planText`), with the same
checks and expected results. Three faults put into the cooking amounts on purpose were each caught. The app behaves as before.

## Other burgers, meatballs and ground turkey keep like ground meat (handoff item, 2026-12-24)

- **Fault:** chicken burgers got 2 days in the fridge and a year frozen; pork, veal and bison ones 2 to 3 days; meatballs 2 to 3, or 7 with
  no meat named; "Dindon haché" 2 to 7.
- **Now:** 1 day in the fridge and 60 days frozen, in English and French. Fish burgers don't change. Dates already set don't change by themselves.
- **Known limits:** plain "Burgers" keeps 3 days as a dish (2 under meat), as before. Among the leftovers, burgers keep 3 days and meatballs the week.
  "Dindon" alone is still unknown to the table (2 days under meat, 7 under other).
- **Owner check:** [ ] Type "Boulettes de porc", then "Dindon haché", in the fridge: the date is tomorrow.

## Skill: archive finished sessions (owner request 2026-12-24)

`/archive-sessions` reads how each session ended, checks for work not merged and scheduled tasks, lists what can be archived and
what must stay open, then archives after one answer. The first check was done by hand: 21 of 24 were finished. The app doesn't change.

## Skills: names start with `my-` (owner request 2026-12-24)

Typing `/my` now lists the project's ten skills together: `/my-status`, `/my-ship`, `/my-waiting-for-me` and so on. The old names
no longer work, and older notes here still use them. The app doesn't change.

## Leftovers with a prepared side (found by the new reviewer, merged 2026-12-24)

- **Fault:** since burgers and meatballs count as ground meat, a leftover named "Meatballs with coleslaw" or "Boulettes de poulet rôti" was given
  7 days in the fridge instead of 3: the meatballs hid the food in the name that keeps the least. "Chicken with coleslaw" and "Chicken meatballs
  with coleslaw" already had the same fault before.
- **Now:** every prepared food in a leftover's name counts, and the shortest time wins: 3 days. "Meatballs" alone, soups, pasta dishes and names that say
  leftovers keep the week (owner decision), raw or partly cooked meatballs a day. On about 7,400 combinations of names and places, none is later than
  before the meatballs change. Nine of the new tests fail without the fix; the two others guard what was already right.
- Dates already saved don't change by themselves.

## The reviewer has its own name (owner request, merged 2026-12-24)

- Reviews are signed **Second Look Reviewer** instead of "github-actions", through a small GitHub app of the owner's. The required check is still
  **Claude approval**, and the kitchen app doesn't change.
- If the app can't be used, reviews are posted as github-actions, as before.
- The app's sign-in was tried for real on the branch. The first review after this merge is the first one it signs: the workflow always runs as it is on `main`.

## The big pass has a specialist for each area (owner request, merged 2026-12-24)

- `/my-big-pass` now makes 35 separate looks, each by its own specialist: rights, leaks, saved data, food dates, bugs by part of the app, speed, database, the code
  itself, the AI, screens, accessibility, texts, going live, Android, the app's promises (privacy notice and licences), tests (missing or wrong; too many or slow), documents (right; lighter), Claude's own files
  (agreement; efficiency; existing skills and plugins), the tech stack (changes; novelties), free limits, and ideas from similar apps, other apps and this one.
- The rest is as before: agents do the work, and at most one larger feature gets its own session. The kitchen app doesn't change.
- **Not tried yet:** the thirteen new agents have not run. The first big pass will be their first use.

## Sessions resume by themselves after a usage limit (owner request, merged 2026-12-26)

- Every session sets an hourly scheduled task before it starts working. If a usage limit stops it, the first check after the limit is back restarts the work;
  the task is removed when the work is finished or only waits for the owner. The kitchen app doesn't change.
- **Not covered:** a session stopped on its very first message, before it could set the task.
- **General rules shared by all projects** (owner request): they moved to the `claude-tools` repo, and `CLAUDE.md` here keeps what is special to the kitchen app.

## Buttons show the press (owner request, merged 2026-12-26)

- **Built:** a pressed button, or a link drawn as a filled or orange-outlined button, now dims while the finger is on it (the phone's tap flash is off in this app, and most
  buttons had nothing in its place). Clearing a storage place no longer glides to the confirmation when the phone asks to reduce motion.
- **Verified here:** a new test for the scroll; the press checked in Chromium on the built styles; lint, typecheck and app and function tests.
- **Looked at, not added:** the LottieFiles motion-design skill. Its advice fits this calm app poorly, and `frontend-design` already covers motion.

## Saved and thrown out: the list and any dates (owner request, merged 2026-12-26)

**Built**
- Under **This month** on Home: **See the list and other dates**. Every food behind the saved and thrown-out amounts, with why it counts and the price used.
- This month, the last 7 days, last month, the last 12 months, or chosen dates.
- The history stays on each phone. It starts with what the phone had kept (this month and last month, without names) and grows from now on.

**Verified here:** app tests and server function tests pass, among them the dates, the list and the screen. Accessibility check of the screen in English and French, and narrow phones with large text: no problem.

**Owner checks:** none needed beyond a look: open the screen and see that the foods listed are ones you removed.

## CI runs only the tests a change can affect (owner request 2026-12-26)

- **Built:** on a branch, CI first works out which jobs the change can affect and skips the others; every merge to `main` still runs everything. The browser tests run in two
  parts side by side. The kitchen app doesn't change.
- **Verified here:** the selection's own tests (`node --test .github/ci/*.test.mjs`), and the selection run on the last 25 merges (12 with no tests needed, 3 without the database tests).
- **Tried on GitHub:** this pull request's own CI ran every job (it changes the selection): both parts of the browser tests passed, 4.5 minutes in all instead of about 6.
- **Not tried yet:** a branch push where jobs are skipped. The next pull request of Claude's own files or of screens will be the first.

## A recipe card full screen, edited from there (owner request, merged 2026-12-26)

- **Built:** tapping any recipe card (suggestions, saved recipes, week plan, Chef Popote's pick, a recipe from a link), or **See the whole recipe**,
  shows it alone with every step. **Edit the recipe** there opens the same form as before; saving a suggestion keeps it in the saved recipes.
  Back closes the form, then the recipe. Recipes found with Google Search can't be edited, as they can't be kept.
- **Verified here:** app tests pass, 16 of them new; looked at in a real browser in French on a narrow phone.
- **Owner check:** tap a recipe card, change a step, save, and press Back twice.

## Fifteen reviewers instead of one (owner request, merged 2026-12-26)

- Each pull request is read by one reviewer for each subject it touches, and all must approve: security, saved data, food dates, database, AI, screens, accessibility, texts, speed, tests, the code itself, going live, instructions
  for Claude, right results, and the owner's rules and documents. Changes to documents or skills get 2 or 3, changes to the app 6 to 15.
- **Screens:** three of them look at real pictures of every screen, in both languages, taken by the automatic tests.
- Each has its own checklist, lessons and agent, and they share one method. The kitchen app doesn't change.
- **Tried:** the food reviewer, on the first version of the coleslaw fix (#20) and without its lessons, found by itself the fault known to be there. The workflow's steps ran on GitHub with a stand-in Claude: reviewers
  side by side, pictures of every screen from CI, one without an answer, so no approval. The scripts have their own tests, run at each change to them.
- **Then two of the new reviewers read this very change** and found four faults that would have let something through (a reviewer called without its files, code in a new folder without security, an old answer counted for a
  newer commit, a private security look by the wrong agent). All are fixed, with tests for those in the scripts.
- **Not tried yet:** the new workflow runs as it is on `main`, so the next pull request is the first one it reviews for real.

## Reviews use less of the plan (owner request, merged 2026-12-26)

- **Effort medium:** the reviewers still use Opus and do every step, at the effort level the owner chose (it was the highest but one, `xhigh`).
- **3 minutes after the last push:** a review no longer starts and gets cut short when a session pushes again right away. About a fifth of the review time of the last three days was lost that way or to the usage limit.
- **Tried again one at a time:** after a usage limit, waiting reviews are asked for one after the other, oldest first, and the others wait when one gets no answer, instead of all starting at once and stopping halfway.
- **Left out:** a second look that reads only what changed since the last answer. Four rounds of reviews each found another way for it to approve a file nobody had read (`DECISIONS.md` says which), so a second
  look still reads everything.
- **Tried:** the reviewers' own tests, with new ones for the retries: who is asked, in what order, and what happens when a pull request changes, closes or gets no answer meanwhile. The 3-minute wait also ran on GitHub, for this
  very change, and showed one fault, fixed: marked ready just after a push to a draft, it was cancelled. The rest runs as it is on `main`, so only after the merge.
- **Measured here:** one reviewer at medium effort uses about $1.60 at the API's prices (nothing is billed), 70% of it for reading code the first time. Each review run's summary now shows
  this for each reviewer. **Not measured yet:** the total for a whole review on GitHub.

## Whose words count on a pull request (owner request, merged 2026-12-27)

- The command that reads the reviews shows only those of the reviewers' accounts, and the list of what waits for the owner says who made each pull request and whether it comes from a fork. Forks wait for the owner's yes, one by one.
- **Tried:** both commands on #36.

## Reviewers shared by all projects (owner request 2026-12-24, done 2026-12-26)

- The scripts and the method of the 15 reviewers moved to [claude-tools](https://github.com/Simon19921/claude-tools), so a repair or an improvement there reaches every project. The kitchen app doesn't change.
- **Kept here:** who looks at what, each subject's checklist and lessons.
- **Tried:** the shared reviewer read #28 on GitHub without posting, and asked for real corrections, as the current one did. It chooses the same reviewers and files as the old scripts on the last 30 merges.
- **Seen working on GitHub on #38 (2026-12-27):** posting a review and writing the approval from claude-tools (next section).

## General skills and agents from the plugin (owner request 2026-12-24, done 2026-12-27)

- `my-archive-sessions`, `source-reader` and `stack-reviewer` are now the plugin's (`/my:archive-sessions`, `my:source-reader`, `my:stack-reviewer`). The ones that know this app stay.
- **New test:** the list of reviewers is tried on made-up changes (`my-review-pr/test-list.sh`, run by **Check the reviewers**). These cases were tested with the old scripts and had been left behind in the move.
- **Seen working on GitHub (#38, 2026-12-27):** the shared reviewers posted their review and wrote the approval. A usage limit stopped five of them; the retry asked again and kept the two approvals. GitHub starts that retry every 4 to 8 hours, not every hour.

## Lighter reviews of pull requests (owner request 2026-12-27)

- One quick reviewer (Sonnet) on every pull request; security, saved data and food dates (Opus) when their files change; documents only approved without a reviewer; the label `full-review` for all 15. Why and what it gives up: `docs/DECISIONS.md`.
- Needs claude-tools' "Lighter reviews" settings (`skip`, `main_only`, `model`, `covers`, `new_files`). The start workflow also starts on the label.
- **Tried:** the check of the reviewers, the choice of reviewers on the last 14 merges, and the test of the list from #38 with its new answers (and the old ones with the label).
- **After the first review:** `SPEC.md`, `SERVICES.md` and `GUIDE.md` are read too; security also looks at the few files that only its old words caught; a weekly review of `main` is on the owner's list.

## The app writes the approval too (owner's yes 2026-12-27)

- The status **Second Look approval**, written by the owner's app beside **Claude approval**. Why it can block and how to repair it: `docs/DECISIONS.md`.
- **Tried:** the tests of claude-tools (133), and a run on GitHub that wrote nothing: the app has the right it needs. **Seen on GitHub (#46):** a real approval signed by the app.
- **The rule on `main`** asks for it since the owner changed it the same day.

## Recipes never ask for more leftovers than there are (owner report 2026-12-31)

- A suggested recipe made from 2 portions of leftover fried rice opened at the household's usual 4 servings, and its leftover line said 4 portions. The card now opens at no more servings than the leftovers make, its + stops there and a line says why. The week plan's shopping list counts that recipe the same way.
- Other food in the recipe can still be scaled past what is in the inventory, since it can be bought.

## Correcting a mistake in Saved and thrown out (owner request 2026-12-31, merged 2026-12-31)

- **Correct** under each food: used up or thrown out (the database's count moves while it keeps the food), the quantity and the price (on the phone). Why: `docs/DECISIONS.md`.
- **Tests:** the correction of the list, a member who can't change the inventory, a food older than a week, and the database's count, across months and with a moved date (`supabase/tests/outcomes.test.ts`). An independent risk review found 3 points, all fixed.

## Time away (owner request 2026-12-30)

- More → **Time away**: plan the day of leaving and how many days. From a week before, Home says what to put in the freezer (one tap, Undo) and what to eat before leaving (with recipes for it). Kept on this phone. Why and the rules: `docs/DECISIONS.md`.
- **Tried:** `TimeAway.test.tsx` (which food is to freeze or eat, the dates, planning and removing, Home in English and French, the recipes level).
- **Owner check:** plan a time away in a few days and look at Home.

## In-depth review of the whole app (owner request 2026-12-30)

- **Looked at:** rights, leaks and privacy, saved data, food dates (about 750 food names in both languages), sign-in and households, inventory, photos and typed changes, recipes and the week plan. The other areas were not looked at in this pass (usage limit); they are listed in the review for the owner.
- **Fixed, each with a test:** the food dates found too late (raw meat sold for a dish, French sausages, meat in bread or with cheese, cooked rice dishes, eggs out of the shell, meats and fish the table didn't know, an opened can moved to the fridge, food moved out of Leftovers), two people leaving a household at once, the list's limit, the error log, a kept recipe deleted by the week plan's clean-up, a purchase put in the freezer added to the fridge item, photo matches and units, the inventory search, the recipe link card, long leftovers names, and the Android app's data on a new phone.
- **Verified here:** lint, types and every test of the app and the functions; the household race run on a throwaway Postgres (old functions: no owner left, three times out of three; new: an owner each time). The database tests run in CI.
- **Left:** the smaller points are in `docs/BACKLOG.md`, "From the review of 2026-12-30".

## The number of items on a receipt (owner request 2026-12-31)

- After a receipt scan, the review says how many items were read on it: every article, a line "(2)" counting 2, and what isn't food too, which is named but never added to the inventory. It compares that number with the one the receipt prints ("Nb d'items: 67"): the same, or "a line may be missing or read twice". The list still shows each food once.
- The AI gives each receipt line its count of articles, the lines that aren't food, and the receipt's own count (prompt v12). Where a receipt taken in parts overlaps, a line counts once, as in the list.
- **Tested:** app tests (two parts with an overlap, a "(2)" line, a line that isn't food, the count the same, different or not printed, French) and function tests. The owner's Metro receipt (67 items, 3 photos) is a golden case in the private repo: **AI eval**, **only** `receipts`.
- **Owner check:** scan a long receipt in parts and compare the number with the one printed at its bottom.

## Receipts read more exactly (owner's yes 2027-01-01)

- Receipt photos are sent at 2048 px instead of 1280, and a line cut where two photos meet counts once, when the other photo really holds it at the join (the AI marks the cut edge, prompt v13). The list keeps both readings, and the count names them so one can be unticked. The receipt tip asks for each part to start with the last two lines of the one before. Details and limits: `docs/DECISIONS.md`.
- **Measured** (AI eval on the owner's receipt in 3 photos, 67 items, one run per line): 1280 px before: 62 to 68. 2048 px alone: 68, 67, 68, 69. 2048 px with the cut-line rule as merged: **67** on 3.1 Flash-Lite (the app's first model) and 68 on 3.5 Flash-Lite, which read one food line twice; a line it marked as cut by mistake now stays.
- The eval reads each photo alone and adds up with the app's rule, and names a receipt's lines that aren't food and which are cut. The golden receipt at 2048 px goes to the private repo's main with this merge.
- **Tested:** app tests (a line cut between two photos counted once and named as maybe listed twice, also after a second try at an unread photo; different foods sharing a word or a simple name, another price, a line far from the join, a line marked cut by mistake and an unread neighbour all count; two packages on two lines stay two; receipts resized to 2048 px, other photos to 1280), function tests, and the AI eval.
- **Owner check:** P4b in `docs/PHONE-TESTS.md`.

## A search for "Also used something else?" (owner request 2027-01-02)

- After cooking, **Also used something else?** was a dropdown of the whole inventory, hard to go through on a phone. It is now a search box: typing shows the matching food (capitals, accents and plurals aside, as the inventory's search), grouped by Fridge, Freezer and Pantry, what expires soon first, each with its amount. A tap adds it to the list above, empties the box and keeps it ready for the next food. **Show all the inventory** lists everything the same way.
- **Tested:** `AlsoUsed.test.tsx` (grouping and order, accents, used-up food left out, the picker in French, Show all) and the dish cooked at home in `Tell.test.tsx`.
- **Owner check:** `docs/PHONE-TESTS.md` R23.
