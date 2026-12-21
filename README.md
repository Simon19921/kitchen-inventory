# Kitchen Inventory / Inventaire cuisine

A shared fridge, freezer and pantry tracker for a household, with recipe ideas from what you have and price checks at Québec grocery chains (Metro, Super C, Maxi, IGA and more). English and French. It is an installable web app (PWA): Android first, iPhone later, no app store.

**How it all works** (features, tech stack, what is hosted where and why, data, deployment, secrets, backups, costs): [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

**Live app:** https://kitchen-inventory.simon-charbonneau.workers.dev/

> Personal project. Built milestone by milestone (M0 to M10) following `docs/SPEC.md`. See [Status](#status) for what works today.

---

## Use the app

### Install it

| Phone | Steps |
| --- | --- |
| **Android** (Chrome) | Open the live link, tap **⋮** → **Add to Home screen** (or **Install app**) → **Install**. |
| **iPhone** (Safari, iOS 16.4+) | Open the live link, tap **Share** (square with an arrow) → **Add to Home Screen** → **Add**. |
| **Android app** (optional, free) | The same app with **Use this recipe** on any recipe page opened inside it. On the phone: [Releases → **Android app**](https://github.com/Simon19921/kitchen-inventory/releases/tag/android) → `kitchen-inventory.apk`, open it, allow installing from Chrome, **Install**. It shows its own expiry alerts (planned from the food it saw when last opened). Details: [`android/README.md`](android/README.md). |

The installed app updates itself, without closing it: while it is open (and online) it looks for a new version every 30 minutes and each time it comes back on screen, then switches at a safe moment: right after opening or coming back after a while, or when you move to Home, Inventory, Recipes, List or More (never in the middle of a scan, a form, typed text or cooking mode). The switch is a quick reload of the screen. It opens offline with the last loaded screens.

### Sign in and share a household (from M1)

1. Enter your email and tap **Send me a code**. The email (sent through Brevo, possibly from a `…brevosend.com` address: check spam the first time) has a **6-digit code** to type in the app, and a link. On iPhone, use the code: a Home Screen app does not share sign-in with Safari.
2. First time: enter your name, then **Create a household**.
3. The Home screen shows how to install the app on this phone (dismiss with **Not now**).

### Inventory (from M2)

- **Home → Inventory**: everything in the fridge, freezer and pantry, soonest expiry first. Filter with **All / Fridge / Freezer / Pantry**, or search by name (accents don't matter).
- **Add item**: name, where it is, category (sets the picture), approximate quantity and unit, optional expiry date (left empty, the app estimates it, from M4). Tap an item to edit it, **move** it (change Fridge/Freezer/Pantry), or **remove** it.
- Changes show up on the other phones of the household within about a second (live sync). Home shows **Expiring Soon** (past date or within 3 days) and the sync state with the last sync time.
- **Offline**: the app opens with the last saved household and inventory, read-only, and catches up when the connection returns.
- **More** is the Settings screen: household name, members (the owner can remove one), invite, **Leave household**, **Your households** (see below), language, **color** (8 colors or any color you pick; saved on this phone), units (metric or imperial), dietary preference, **language of food names** (shared by the household: food the AI finds in photos and sentences is named in it, whatever language each person uses the app in), share the app, sign out.

**App icon:** a chef's hat in the color chosen in More → Language, color and units, on a dark background (a custom color uses the closest of the 8 presets). On Android the home screen icon changes after closing and reopening the app; Chrome may ask to confirm it. iPhone Home Screen icons never change after they are added: remove and add the app again.

### Add food by photo or by typing (from M3)

- **Inventory → Scan**: pick where the photos are from (**Fridge / Freezer / Pantry**), take photos or choose them from the gallery (up to 20 per scan; switch the place between photos), then **Analyze**. Photos are sent 4 at a time, at most 13 a minute (the free AI takes 15 a minute for the whole app); a big scan pauses briefly and says so.
- **Review screen**: every item found is listed with its picture, amount and place. Untick what is wrong, tap **Edit** to fix the name, amount, unit, place or category, and answer the app's questions about unsure items (pick an answer, type another, or skip it). The photo beside a question zooms in on that item, outlined; tap it to see the whole photo full screen. Items already in the inventory are updated instead of added twice. Fridge items that keep well frozen get a **Put it in the freezer instead** button. When the AI read a package's brand but had to guess its weight or volume, the phone looks up the sizes that product is sold in (Open Food Facts, free): the row says "Open Food Facts lists Five Roses in this size", or offers the sizes sold (2.5 kg, 10 kg) to tap if the package is full. **Nothing is saved until you tap Confirm.**
- **Home → the line under the welcome** (2026-12-20), or **Inventory → Type a change…**: write what happened in English or French ("We ate the chili and threw out the yogurt, it was expired", "We bought 2 L of milk", "We ate butter chicken at a restaurant, find a recipe like it and save it"); from Home it is read at once. Eaten or thrown out is counted in Home → This month; a recipe asked for is found (and saved when the sentence says so). Or write a sentence ("We finished the milk", "J'ai mis la soupe au congélateur", "Bought 6 eggs"), tap **Read my change**, check the proposed changes (pick the right item when several match), then **Confirm**.
- Photos are resized on the phone, sent to the AI and never stored or logged. Each household can use 100 photos and 60 typed changes a day; when the AI is busy or the limit is reached, the app says so and offers **Add an item by hand**. Needs a connection.

### Recipes and the shopping list (from M5)

- **Recipes** opens on a few ideas made from what you have, closest to expiry first, with the **meal**, **time** (under 20 or 45 min) and **difficulty** filters as you left them last time (saved on the phone; supper the first time and after **Clear filters**).
- The ideas are kept for the day and shared with your household: reopening the tab costs no AI request. **New ideas** (or pulling down at the top) makes new ones; they are also redone when the inventory changes a lot.
- **Seasons and holidays** (M10): a row of buttons under Quick ideas. The current season comes first (Winter dishes in December), then the holidays happening now (outlined in the accent color), then the next ones by date: Christmas & Réveillon, New Year's, Valentine's Day, sugar shack season, Easter, Saint-Jean, barbecue, Thanksgiving, Halloween. Each gives four ideas for the chosen meal, still made from what you have, kept for the day like the other ideas. The usual ideas also follow the time of year.
- **Quick ideas** buttons: use what expires soon, a quick meal, something from the freezer, the leftovers. Or **ask** in a sentence, in English or French ("I want a recipe with the leftover chicken").
- **A recipe from a site:** name one of your recipe sites ("a lunch recipe from Ricardo"): the app opens that search in the browser (**Search Ricardo in the browser**). Then tap a recipe and share it to the app (or paste its link in the **Found one?** box that appears when you come back) for a card matched to your inventory. Searching inside the app is built but off: it needs a paid Google project (owner decision 2026-12-18: keep everything free).
- **Choose ingredients:** tick a few items, then **Search the web** (a Google search in the browser, free) or **Suggest with the AI**, optionally from one site.
- Each card shows time, difficulty, servings, what you have, what is **missing**, and the steps. **Add N missing items to the list** puts them on the shopping list; **Don't suggest again** hides the recipe for the household (Undo right away, or More → Hidden recipes).
- **List** tab: the household's shopping list, live on both phones: add an item with an optional amount, tick it, remove it, or **Remove checked items**. Read-only without a connection.
- **More → Food and recipes → Recipe sites:** Ricardo, Trois fois par jour, Coup de Pouce and Allrecipes to start; add a site (name and address) or remove one. Shared by the household.
- Each household can make 40 recipe requests a day.

### Groceries and "I made it" (from M6)

- **After shopping:** List → **Back from the store? Scan your groceries** (or Scan → **Groceries**). Spread what you bought on the counter, labels up, and take a photo. The app proposes where each item goes; food you already have is **topped up** ("Adds to Milk 2% (1 L): 3 L after saving"), and food that keeps frozen asks **Fridge or freezer?**. Nothing is saved before **Confirm**. Groceries photos count in the same 100 photos a day.
- **Barcode:** Inventory → Add an item → **Scan a barcode** (Chrome on Android). Point the camera at a packaged food's barcode: the name, size and kind of food are filled in from Open Food Facts (a free, open food database); check them and save. Only the barcode number is sent, from the phone; the camera picture is never saved. Not offered where the browser can't read barcodes (iPhone Safari today).
- **Receipt:** Scan → **Receipt**. Photograph only the list of items (fold or cover the card number, your name and your loyalty number: the app reminds you). The AI reads the food lines (abbreviations like "QUEBON LAIT 2% 4L" become "Lait 2 %"), skips taxes, deposits and totals, and works like a groceries photo: each food goes to its place, what you have is topped up, list lines are ticked off. Pick the store under **Keep them in Price Check for** to keep the prices paid on this phone for Price Check (Super C and Metro included); they are never sent to the shared database.
- **I made it** on a recipe card: the app shows what is left of each ingredient it took from your inventory (an estimate from the recipe, editable; **All used** or 0 takes the item out; untick what you didn't use), then **Update the inventory**. Afterwards it asks **Did you like it?** (add to favorites, or don't suggest again; favorites from M7).

### Favorites, recipes from a link, the list by aisle (from M7)

- **Star** a recipe to make it a favorite, or **Save recipe** to keep it. **Recipes → Saved recipes and favorites** opens them (they are not listed on the tab, so it stays short): your favorites first, the ones you have everything for and not made in the last two weeks at the top, in a new order each day, so every favorite comes back from time to time (**I made it** on a saved recipe records the day, shown as "Last made 3 days ago"); then the week plan's recipes and the others, each checked against what you have now. Search by name or ingredient, show **Favorites**, **You have everything** or **Without a recipe**, and pick a meal (remembered on the phone). Meals include **Starter** (Entrée) since 2026-12-19, in the Recipes filters too.
- **Food from the freezer** (2026-12-19): recipe cards mark what you have in the freezer and how to thaw it; the AI starts such recipes with thawing; Home lists what to take out tonight for tomorrow's planned meals.
- **Meals without a recipe** (2026-12-19): **New meal without a recipe** on the saved page, for a fondue or a raclette: a name, the meal, the servings and what it needs (no steps). Plan it, check what you have and add the rest to the list like any saved recipe.
- Once there is a favorite, the day's ideas come in three parts: from what you have, **You might like these** and **Something new to explore**.
- A missing ingredient may show a substitute ("Instead: shallot"), marked **(you have it)** when it is in the inventory.
- **A recipe from a web page:** on Android, open the recipe in Chrome → **⋮ → Share → Kitchen**. Or copy the link and, in Recipes → **Add a recipe: link, text or photo**, tap **Paste the copied link**. The app turns the page into a card (what you have, what is missing, the link to the page), ready to save or star. Works with Ricardo and Trois fois par jour; **Allrecipes doesn't allow it**. A link saved already opens the saved card without asking the AI. Counts as a recipe request.
- **A recipe without a link, or from a site that refuses** (2026-12-19): on the same screen, **paste the recipe's text** (copied from a page, an email or a message), or **select the recipe in Chrome and Share → Kitchen**, or **take a photo of a recipe** (a cookbook or magazine page, a recipe card; the photo is never kept). Text counts as a recipe request, a photo as a photo.
- **List** is grouped by store aisle (fruits and vegetables, dairy and eggs, meat and fish, bakery, pantry, frozen, drinks, other), what is left to buy first.

### Everyday helpers (owner ideas, 2026-12-18)

- **Servings**: on a recipe card, **−** and **+** change the number of servings; the amounts, **Add missing to the list**, **I made it** and cooking mode follow.
- **Cooking mode**: the recipe full screen in big text, on one page: tick off ingredients and steps (the next step is marked **now**), see the ingredients each step uses, and tap a time in a step to start a timer. The screen stays on while it is open. The end offers **I made it**.
- **Running low**: on an item, **Running low? Add to the shopping list**. **Remove from inventory** asks why: **Used it all**, **Threw it out** or **Added by mistake**, and can put the food on the list too.
- **This month** on Home: how many foods were used up and thrown out (from the removals that said why, and from I made it).
- **Leftovers** (2026-12-20): after **I made it** → **Update the inventory**, **Any leftovers?** adds the portions to the fridge or freezer (they keep a week in the fridge). Home → **Leftovers to eat** (a folded row that says how many and which; tap to open): **Ate a portion**, **Freeze**. The morning alert warns the day before their last day. Add an item → **These are leftovers** fills in the category, portions and fridge.
- **Eating out** (2026-12-20): in the week plan, any meal can be a restaurant or takeout, with an optional name; the AI plan leaves it alone. On Home, **We’re back: any leftovers?** adds the doggy bag to the fridge or freezer.
- **Evening reminder** (2026-12-20): More → Expiry alerts → **Evening reminder** (off by default; the first **I made it** on a phone with alerts offers it once). Within the hour after the chosen time (16:00 to 23:00; the server checks once an hour) a notification asks **Did you eat anything from the inventory today?**; it opens **Anything to update?**: **Type it** (Type a change), **Pick from the inventory** (leftovers and the fridge first; **All of it** or what is left, then **Update the inventory**) or **Nothing to update**. After that time, Home shows the same question until the screen is opened that day.
- **No cooking** (2026-12-20): Recipes → Filters → **No cooking** (the microwave and toaster are fine) asks for ideas with no stove or oven and lists the **Leftovers to reheat** first; also the quick idea **Lunch with no cooking**, and **Workday lunches with no cooking** in Plan with the AI.
- **Week plan** (Recipes → **Plan the week**): put saved recipes on the next 7 days; **Add missing to the list** adds what every planned recipe lacks at once. **Plan with the AI** (2026-12-19): choose the days and the meals (breakfast, lunch, supper; remembered on this phone), tap **Make the plan**: the AI fills the empty ones from what you have, the food that expires soonest first (one recipe request per meal, up to 7 days). With **Cook extra at supper for the next workday’s lunch**, a weekday lunch shows **Leftovers from the day before**. The new recipes are in Saved under **For the week** and leave after their day; star one to keep it.
- **Regulars** on the shopping list: the weekly basics (milk, bread, eggs), shared by the household; one tap on **Add … to the list** (shown without opening the folded card) adds those not already on the list.
- **After a groceries photo**, the list lines for the food just bought are ticked off, and the inventory says which.
- **On the menu today** (2026-12-19): Home lists today's planned meals (breakfast, lunch with leftovers, supper), each saying whether you have everything; tap one for the week plan. Hidden when nothing is planned today.
- **Edit a saved recipe** (2026-12-19): in Saved recipes, open one → **Edit the recipe** to fix its name, meal (breakfast, lunch, supper…), time, servings, an amount, an ingredient or a step the AI read wrong, and add a note for the household ("less salt"). No AI request; the link to the page it came from stays.
- **Metric or as written** (2026-12-19): a recipe in cups, spoons, ounces, pounds or °F shows in mL, g and °C for anyone whose units are Metric (More → Language, color and units), with the equivalents Canadian cookbooks use (1 cup = 250 mL, ⅓ cup = 75 mL, 1 tbsp = 15 mL, 350 °F = 180 °C). **Measures: As written** on the card shows the original.
- **A recipe on two pages** (2026-12-19): **Take a photo of a recipe** accepts up to 3 photos at once (pages in order, or both sides of a recipe card), read together as one recipe; each photo counts as one of the household's 100 photos a day. The saved recipe never changes; cooking mode, I made it and the shopping list follow what is shown.
- **Ask about the recipe** (2026-12-19): on any recipe card, and in cooking mode, **Ask about this recipe** → type a question (“Can I replace the cream?”, “Can I freeze it?”, “How do I make it for 8?”). The answer, a few lines, uses the food you have and never an expired item, for the recipe as shown (servings, metric). Each question is one of the household's 40 recipe requests a day; answers are not kept.
- **Renaming a food** (2026-12-19): in an item, or with **Edit** on the photo review, type a new name and leave the field: the AI checks whether the category and the amount still fit the new food (Apples, 2 kg → Eggs: **Category: Eggs · Amount: 12 pcs**). **Use the suggestion** fills them in; **Keep as is** leaves yours. In an item, Save right after renaming checks first. One typed change of the day's 60; nothing happens offline.
- **Food names in the household's language everywhere**: recipe ingredients (and so the lines Add missing puts on the list) use the household's language even when your phone is in the other one. Changing that language in More → Food and recipes offers to translate the names already saved; you check each one before it changes.

### Price Check (from M8)

- **Home → Price Check**, or **List → Compare prices**: every item still to buy, with its price at each store. Tap a store to type the price you see in the flyer or at the store (and the size, like "4 L", to get the price per litre or per kg; tick **On sale** if it is).
- The top shows the **cheapest single store** (once a store has a price for every item), the total if you buy **each item where it's cheapest**, and what splitting the list saves. When that means two stores or more, **Where to buy each item** lists the items store by store, with each stop's total, and **Share the plan** sends it as text.
- **Type the prices at one store**: tap a store's name above the items to type every item's price at that store on one screen (handy with the flyer or the receipt in hand), then **Save the prices**. An emptied box removes that price.
- When the sizes differ, the store with the lowest price per kg, litre or unit gets a **Best per litre** (or kg, or each) tag next to the **Best price** one: a bigger format can cost more and still be the better buy.
- **Prices stay on the phone** where they were typed (never in the shared database); they come back the next time the same item is on the list, and are marked "maybe out of date" after 14 days (a sale price after 7 days: "the sale may be over").
- **Online prices (optional)**: choose your city in the "Where the prices come from" card to see the chain prices GroceryPulse reads on the Maxi, IGA, Provigo, Giant Tiger, Wholesale Club and Voilà websites for about 90 common foods (chicken, milk, eggs…), with the date they were read. They are city-level estimates of each chain's price, linked to GroceryPulse.ca. GroceryPulse has no Metro prices in Montréal or Québec City (it can't tie them to the city) and doesn't follow Super C, with no date for either (its answer, 2026-12-21): use their flyer or type them. Only the city and product numbers are sent; a price kept on the phone wins.
- **Scan a flyer** (Price Check, from 2026-12-20): pick the chain, then take a photo of a paper flyer page or choose screenshots of the online flyer (up to 4 pages). The AI reads the deals and finds the ones on your list; tick the ones to keep. They become that chain's sale prices on the phone, shown as "Flyer price until Dec 24" and dropped after that day. Pages are never saved; each page counts as one photo of the day.
- **Price history** (from 2026-12-20): each price kept on the phone is remembered (the last 8 per item and store, for a year), so Price Check shows the **usual price**, how much less a price is ("22% less than usual") and the **last price paid** from a receipt.
- Other foods are typed by hand: the stores themselves don't allow apps to read their prices (details in [`docs/PRICES.md`](docs/PRICES.md)). Each store's website opens from the screen.
- **More → Stores**: tick the chains to compare (Metro, Super C, Maxi and IGA to start; Provigo, Giant Tiger, Wholesale Club and Voilà can be added). Only chains the app has prices for; no addresses (owner request 2026-12-20). Owners and managers tick them.

### Privacy and your data (from M9)

- **More → Privacy and your data** says what the app keeps (on its server in Canada), what goes to Google's AI (food photos, typed changes, food names; photos are never saved), what stays on the phone (prices and their history), and what goes to GroceryPulse when a city is chosen in Price Check (the city and product numbers).
- **Export data** saves a file (JSON) with everything of the household: inventory, list, saved and hidden recipes, recipe sites, the chains compared, and the prices on that phone with their history. Keep it as a backup.
- **Delete the household's data** (owner only): type the household's name, then confirm. Everything goes, for every member; accounts stay.
- If a screen ever crashes, the app shows **Something went wrong** with **Reload** and **Home** instead of a blank page.

### Invite someone

The app is **by invitation only**: a new account needs a code to start or join a household. Both options are under **More** and open the phone's share menu (email, SMS, Messenger…). The message explains every step and includes the code.

**The invited person needs no email or password** (since 2026-12-18): open the link, install the app, open it, tap **Continue with my invitation** (or type the code on the first screen), type their name, then **Join household** or **Create household**. They can add an email later in **More → Account**, so they can sign in again on a new phone. People who already have an account sign in with their email under **Already have an account?**.

| Option | Use it for | What the link does |
| --- | --- | --- |
| **Share the invite** | The person you live with: they join **your** household | `…/join/CODE`: install, **Continue with my invitation**, type a name, **Join household**. The code works once and expires after 72 hours. |
| **Share the app** | Family or friends: they get **their own, separate** household | `…/join/CODE`: install, **Continue with my invitation**, type a name and a household name, **Create household**. Each share makes a new one-time code, valid 7 days (at most 10 waiting at once). |

Someone who signs in by email without a code sees **You need an invitation** and can type the code from the message.

**Several households (M10, live since 2026-12-18):** one person can be in up to 5 households, for example their home and a cottage, or their parents'. Each keeps its own inventory, lists, recipes, stores and AI limits. In **More → Your households**: **Open** another household, **Join another household** with its invitation code, or **Start another household** (no code needed once you are in one). With more than one, Home shows a row of buttons to switch; the phone remembers which one is open. An invite link opened by someone already in a household waits on Home (**See the invitation**). Leaving one household opens another. Morning alerts name each item's household when they come from more than one.

**Account without an email (guest):** More → Account says so and offers **Add your email (optional)**: type it, then the 6-digit code from the email. Signing out a guest account asks first, because without an email there is no way back into it (a new invitation is needed). Guest accounts that never joined a household are deleted after 2 days.

**No member left to invite (fresh project)?** In the Supabase dashboard → SQL Editor, run `select code from public.admin_app_invite();` and send the code; it starts one household and lasts 7 days.

On iPhone, the installed app doesn't share Safari's storage: someone who continued in Safari before installing must sign in again in the installed app (with the email they added, or a new invitation). Installing first, as the message says, avoids it.

### Let someone test it

- Use **More → Share the app** (their own household) or **More → Share the invite** (yours). They need only the code: no email. Anyone can open the app, but without an invitation code an account can't do anything. Emails (sign-in, adding an email) go through Brevo: up to 30 per hour for the app and 300 per day.
- If they add an email or sign in by email, tell them to check their spam folder for the first email.
- Each household is private: other households cannot see it.
- The AI features (from M3) run on the Gemini free tier, shared by all households: photos and typed changes go first to the Flash-Lite models (500 requests a day each, one photo per request), then to the three Flash models (about 20 a day each). Google may use the prompts and photos to improve its products, so only take photos of food, not people or documents. When every Gemini model is busy, photos and typed changes go to **Cloudflare Workers AI** instead (free, 10,000 "neurons" a day, no training on the data); it is less accurate (it finds about half as much food), so check its list more closely.
- Sign-up is by invitation only, so strangers who find the address can't use the app or its free AI quota.

---

## Status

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
| M10 | iPhone and later options. Started: seasonal and holiday recipes; one person in several households; photo zoom; icon in the chosen color | Seasonal recipes live since 2026-12-18. Found one? box, Valentine's Day, Saint-Jean and Halloween, several households, the photo zoom on questions, the app icon in the chosen color, the household's language for food names and 20 photos per scan live since 2026-12-18. Member levels, settings in sections, online prices, the everyday helpers (servings, cooking mode, running low, This month, regulars, list ticked after groceries), recipe ingredients in the household's language and translating saved names live since 2026-12-18 (owner phone checks pending: `docs/PHONE-TESTS.md`). Other M10 items: owner's choice (`docs/PLANS-M10.md`) |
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
| Android app (2026-12-19) | A free APK around the web app: **Use this recipe** on any page opened inside it, Share → Kitchen, camera and photo picker | Merged 2026-12-19. The APK builds (test build green 2026-12-19); publishing waits for the signing key secrets (`android/README.md`, owner, on a computer); then the install and phone check (`docs/PHONE-TESTS.md` Part D) |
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
| Dishes cooked at home (2026-12-21) | “We had a carrot soup for supper with a frozen pizza…”: the pizza comes off, leftovers are added as “Leftovers: …”, and for the soup the app finds recipes (saved ones first), you pick the closest, say how many portions, and fix what is left of each ingredient (the carrots and onions too) | On branch `cooked-dishes`, waiting for the owner |
| GroceryPulse estimates (2026-12-21) | Price Check calls GroceryPulse's prices “city estimates for the chain”, says so under the totals with a link to GroceryPulse.ca, and a shared plan marks them; notes on Metro and Super C updated from GroceryPulse's answer. A missing Super C or Metro price can now be estimated (“≈”) from your own prices at that store compared with another chain's online prices, when at least 3 foods agree | On branch `grocerypulse-estimates`, waiting for the owner |

### Expiry dates and morning alerts (from M4)

- **Estimated dates:** food added by hand, by photo or by typing gets an expiry date estimated from what it is and where it is kept (USDA FoodKeeper and Health Canada times; a default per category for anything else). The item form says "Keeps about 1 week in the fridge". Moving an item re-estimates its date; a date you pick yourself is never changed by the app. Past the date, the item shows **Maybe gone bad**.
- **Alerts:** once there is food with a date, the Inventory asks **Get a heads-up before food goes bad?** (**Turn on alerts** / **Not now**). The same switch is in **More → Expiry alerts**, with the morning time (5:00 to 21:00, in the phone's time zone), how many days before (on the day, 1, 2, 3, 5 or 7) and **Send a test now**.
- Each morning, one notification per person lists the household's food expiring in that window ("Milk is expiring soon! Expires tomorrow", or "3 items expire soon"). Tapping it opens the alert screen with **View item** / **View all** and **Dismiss**.
- Works on Android with the app installed (Chrome). On iPhone, only in the app added to the Home Screen (M10). Signing out stops this person's alerts on that phone.

Details and test results: [`docs/PROGRESS.md`](docs/PROGRESS.md).

### Phone checks for the owner

All the checks that need a real phone, in one place. Tick them in [`docs/PROGRESS.md`](docs/PROGRESS.md) (or tell Claude). **Step-by-step instructions, with what you should see and what to try when you don't: [`docs/PHONE-TESTS.md`](docs/PHONE-TESTS.md).**

**Now, alone (live app)**
- [ ] More → Color: pick a color; buttons, tabs and icons change, and the color stays after closing and reopening the app.
- [ ] Pick a color, close the app fully and reopen it: the home screen icon takes that color (accept Chrome's "update the app icon" or ⋮ → Review app update if offered).
- [ ] Airplane mode: the installed app opens and shows the inventory; changes are disabled until the connection is back.

**Now, with a second person (live app)**
- [ ] Send them your invite (More → Share the invite). They install, tap **Continue with my invitation**, type their name and **Join household**, with no email; both see 2 members.
- [ ] Add an item on one phone: it appears on the other within 2 seconds. Same for moving and removing it.

**M3 + M3b (live since 2026-12-18)**
- [ ] Inventory → Scan: photograph the fridge, answer the questions, confirm. Nothing appears in the inventory before Confirm.
- [ ] Inventory → Type a change: "We finished the milk", confirm; the milk is removed.
- [ ] More → Share the app: the message has a link with a code; on another phone, open it, tap **Continue with my invitation**, type a name and tap **Create household**.
- [ ] Sign in with a new email and no code: the app shows **You need an invitation**.

**M4, expiry alerts (live since 2026-12-18; on the Android phone, in the installed app)**
- [ ] Add an item by hand without a date (for example "Milk" in the fridge): it gets a date about a week ahead, and the form says it was estimated.
- [ ] Inventory: the **Get a heads-up before food goes bad?** card shows; tap **Turn on alerts** and allow notifications.
- [ ] More → Expiry alerts → **Send a test now**: a notification arrives within a few seconds; tapping it opens the alert screen. (This is the M4 "done when" test.)
- [ ] Set an item's date to tomorrow; the next morning at the chosen time (8:00 by default) one notification lists it.

**Photo tips and clear a place (live since 2026-12-18)**
- [ ] Inventory → Scan: the **Tips for good photos** list is shown.
- [ ] Inventory → tap **Freezer** → scroll down → **Clear the freezer…**: locked until you type "Freezer"; then **Undo** puts everything back.

---

## Services and dashboards

Everything runs on free tiers (target: $0/month). Current limits: [`docs/SERVICES.md`](docs/SERVICES.md).

| Service | Used for | Links |
| --- | --- | --- |
| **GitHub** | Code, automatic checks, database deploys | Repo: https://github.com/Simon19921/kitchen-inventory · Checks: https://github.com/Simon19921/kitchen-inventory/actions · Secrets: https://github.com/Simon19921/kitchen-inventory/settings/secrets/actions |
| **Cloudflare** (Workers, static assets) | Hosting the app at `*.workers.dev`; rebuilds on every push to `main` | Dashboard: https://dash.cloudflare.com/?to=/:account/workers-and-pages · Limits: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ |
| **Supabase** | Database, sign-in, real-time sync, server functions | Project (ref `ihwebxsskudvqfnteylm`, region Canada Central): https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm · Auth users: https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/auth/users · Edge Functions (logs): https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/functions · Function secrets: https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/functions/secrets · Team (who can receive sign-in emails): https://supabase.com/dashboard/org/_/team · Access tokens: https://supabase.com/dashboard/account/tokens · Pricing: https://supabase.com/pricing · Docs: https://supabase.com/docs |
| **Brevo** (free email) | Sending sign-in emails (custom SMTP for Supabase) | Dashboard: https://app.brevo.com · SMTP key: Brevo → your name (top right) → **SMTP & API** → **SMTP** tab · Supabase SMTP settings: https://supabase.com/dashboard/project/ihwebxsskudvqfnteylm/auth/smtp |
| **Google AI Studio** (Gemini API) | Photo recognition, text updates, recipes (from M3) | API keys: https://aistudio.google.com/apikey · Usage and rate limits: https://aistudio.google.com/usage · Docs: https://ai.google.dev/gemini-api/docs/rate-limits |

Who holds which secret (never in this repo or in the chat):

| Secret | Where it lives |
| --- | --- |
| Supabase access token, database password | GitHub → Settings → Secrets and variables → Actions (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`; **variable** `SUPABASE_PROJECT_REF` = `ihwebxsskudvqfnteylm`, in the Variables tab), in this repo (deploys) and in the private repo `Simon19921/kitchen-inventory-private` (backup, error log) |
| Brevo SMTP key | Supabase → Authentication → SMTP settings only (not in GitHub, not in `supabase/config.jsonc`) |
| Gemini API key (M3) | Supabase → Edge Functions → Secrets (`GEMINI_API_KEY`, used by the app) and Actions secrets (`GEMINI_API_KEY`, used only by the **AI eval** workflows) in the private repo `Simon19921/kitchen-inventory-private` (photos) and, to run the other parts here, in this repo (Settings → Secrets and variables → Actions). Optional Supabase secrets `GEMINI_VISION_MODELS` / `GEMINI_TEXT_MODELS` / `GEMINI_RECIPE_MODELS` / `GEMINI_SEARCH_MODELS` (comma-separated model IDs, best first) override the default model lists without a code change |
| Web Push keys and the hourly job's secret (M4) | Made automatically (no one types or sees them) and kept in Supabase Vault (project dashboard → **Integrations → Vault**). The public key is sent to the app on request. The hourly job and its past runs: **Integrations → Cron** |
| Backup passphrase | the private repo `Simon19921/kitchen-inventory-private` → Actions secrets (`BACKUP_PASSPHRASE`), made up by the owner and kept in their password manager: without it no backup can be opened |
| Cloudflare Workers AI (second AI) | Two copies: Supabase → Edge Functions → Secrets and the private repo `Simon19921/kitchen-inventory-private` → Actions secrets, for the AI eval (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`; a Workers AI token, Read and Edit). Optional `WORKERS_AI_VISION_MODELS` / `WORKERS_AI_TEXT_MODELS`. Remove the two secrets to turn the fallback off |
| Supabase URL and publishable key | Committed in `apps/web/.env.production`: public by design, the database's Row-Level Security protects the data |

---

## How deployment works

- **App:** push to `main` → Cloudflare builds (`npm run build`) and publishes `apps/web/dist` (config: `wrangler.jsonc`). Other branches get preview versions.
- **Database, sign-in settings and server functions:** push to `main` that changes `supabase/` → GitHub Actions workflow **Deploy Supabase** (`.github/workflows/deploy-supabase.yml`) applies new migrations, the Auth settings and email templates from `supabase/config.jsonc`, and deploys the Edge Functions (`analyze-photo`, `parse-text-update`, `translate-names`, `check-item`, `suggest-recipes`, `read-recipe-link`, `ask-recipe`, `read-flyer`, `send-expiry-push`). Six Supabase Cron jobs are created by migrations: `expiry-alerts` (hourly, calls `send-expiry-push` once someone has turned alerts on), `delete-stale-guests` (daily, guest accounts that never joined a household) and four daily clean-ups: `purge-old-rows` (removed items and list lines after 7 days, old suggestions, AI counts and invitation codes), `purge-meal-plan` (past week-plan days), `purge-planned-recipes` (generated recipes after their day, unless starred) and `purge-app-errors` (error lines after 30 days). The full list: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), section 9. It can also be run by hand from the Actions tab. The Supabase access token needs Edge Functions read and write.
- **Android app:** a push to `main` that changes `android/` runs the workflow **Android app** (`.github/workflows/android.yml`; a branch can be built by hand: Actions → **Android app** → **Run workflow**): it builds the APK (kept as a run artifact) and, on `main`, puts it on the GitHub release **Android app**, signed with the key in the `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` secrets (without them, a test build that is not published). The app loads the live site, so web updates need no new APK. See [`android/README.md`](android/README.md).
- **Backups:** the workflow **Backup** in the private repo `Simon19921/kitchen-inventory-private` (kept private so the backup file isn't downloadable by anyone) copies the whole hosted database every Sunday (roles, schema and every row, sign-in accounts included), encrypts it with `BACKUP_PASSPHRASE` (AES-256) and keeps it 90 days as the run's artifact (private repo → Actions → Backup → a run → Artifacts). It can also be run by hand. Supabase's free plan keeps no backups. **To restore** (a deleted household, a bad update, a lost project):
  1. Have an empty database with the app's tables: a new Supabase project, with `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD` updated in both GitHub repos and the **Deploy Supabase** workflow run on it, and the Edge Function secrets added again (Gemini, Cloudflare).
  2. Download the backup artifact and unzip it: `backup-YYYY-MM-DD.tgz.gpg`.
  3. Run `supabase/backup/restore.sh backup-YYYY-MM-DD.tgz.gpg "<database URL>"` (the URL from the new project's **Connect** button, with its password) and type the passphrase. It refuses a database that already has households, and loads everything in one go or nothing.
  4. If it is a new project, point the app to it (`apps/web/.env.production`) and merge. Push alerts must be turned on again on each phone (their keys stay in the old project's Vault).
  Restore tested on the local stack (2026-12-18): accounts, households, items, lists and counts all came back.
- **Error log (for debugging):** when a screen crashes or a request fails for an unexpected reason, the app writes one line to the hosted database (the kind, an error code, the screen, the app version and, for a crash, where in the app's code; never what was typed, names, food, photos or who it was). Lines are kept 30 days and nobody can read them through the app. To see them: the private repo `Simon19921/kitchen-inventory-private` → Actions → **Error log** → Run workflow; the run's Summary lists the most frequent errors and the latest 100. Claude reads the same summary with `gh run view`.
- **CI:** every push runs lint, types, tests, the database tests and the browser tests (`.github/workflows/ci.yml`), except docs-only pushes; a newer push to a branch cancels the older run. It can also be run by hand (Actions → **CI** → **Run workflow**). The repo is public since 2026-12-19, so its Actions minutes are free and unlimited (`docs/SERVICES.md`).
- **AI eval:** the workflow **AI eval** in the private repo `Simon19921/kitchen-inventory-private` checks out this repo, adds the golden photos (the owner's fridge and pantry, kept there and never here), scores the AI on them and on the typed sentences and recipe cases in `ai/`, and lists the Gemini model IDs the key can use. Run it from that repo's Actions tab (by hand only, to save Gemini quota). Choose **only: workers** to score the Cloudflare fallback. The parts without photos (typed sentences, recipes, rename check, ask about the recipe) also run here: **Actions** → **AI eval** → **Run workflow** (free minutes; needs this repo's own `GEMINI_API_KEY` secret). See [`ai/README.md`](ai/README.md).
- **Checks:** every push runs lint, type checks, unit tests, build, the database security tests against a local Supabase, and a phone-size browser test of scanning and typed changes on the built app with its security headers on, and an accessibility check of every screen in English and French (`.github/workflows/ci.yml`).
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
  functions/           Edge Functions: analyze-photo, parse-text-update, translate-names, check-item, suggest-recipes, read-recipe-link, ask-recipe, read-flyer, send-expiry-push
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
e2e/                   Browser checks run against the local stack (Playwright)
docs/                  Spec, progress, decisions, service limits, UI mockup
.claude/skills/        Instructions Claude follows every session: milestone-done, local-stack, ai-eval, add-ui-text,
                       plus Supabase and frontend-design skills (sources: THIRD_PARTY.md)
wrangler.jsonc         Cloudflare deploy config
```

### Documentation

| File | Contents |
| --- | --- |
| [`docs/SPEC.md`](docs/SPEC.md) | Product spec and development plan (milestones M0–M10) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | What each milestone built and how it was tested |
| [`docs/PHONE-TESTS.md`](docs/PHONE-TESTS.md) | Step-by-step phone checks for the owner, with what you should see |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Technical choices and why |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Ideas on hold until the owner asks for them |
| [`docs/SERVICES.md`](docs/SERVICES.md) | Free-tier limits of every service, with dates checked |
| [`docs/PRICES.md`](docs/PRICES.md) | Where store prices come from (GroceryPulse online prices, prices typed by hand), each source's rules |
| [`docs/PLANS-M10.md`](docs/PLANS-M10.md) | Plans for the bigger features after the MVP (iPhone, several households, AI on the PC, opening to everyone, backups, barcodes), with the suggested order |
| [`docs/PLANS-LEFTOVERS.md`](docs/PLANS-LEFTOVERS.md) | Four leftovers features with the owner's answers: leftovers reminders (built), what you ate reminder (built), restaurant mode with leftovers (built), leftovers or no-cooking lunches (built) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | **The complete guide**: what the app does, the tech stack and why, what is hosted where and what it holds, the data model, frontend and backend, the AI, deployment, secrets, backups, costs and risks, and how to add a feature |
| [`docs/ui/mockup.png`](docs/ui/mockup.png) | Visual reference |
| [`CLAUDE.md`](CLAUDE.md) | Working rules for the coding agent |

### Credits

Food pictures: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) 3D by Microsoft, MIT License (`apps/web/src/assets/food3d/LICENSE`).
