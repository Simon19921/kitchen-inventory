# Your checklist

Everything only you can do (CLAUDE.md: accounts, keys, and "testing on the owner's Android phone"),
in one list. Since 2026-12-21 this is the only list: the "Owner checks" in `docs/PROGRESS.md` are the
history of what each change asked for, and every check still worth doing is here.

**How to use it:** tick a box here (`- [x]`), or just tell me "R4 works" or "P2: the photo was wrong"
with a screenshot. A check you do as part of normal use counts: no need to do it again on purpose.

**Before you start**
- Open the app from its home-screen icon (installed), not from a Chrome tab, unless a step says otherwise.
- Everything in parts 1 to 10 is live. Part 11 needs the Android app, which isn't published yet (part 12).
- Every check works in French too: More → **Language, color and units** → Français switches the app.
- Checks marked **two people** need a second person in the household: two phones, or a second Chrome
  profile on a computer signed in as the other person.
- Use foods you really have: a sentence or a recipe about food that isn't in the inventory has nothing to change.

**Start here: what only your phone can show.** The app's automated tests already go through
almost every screen and button in this list, in English and French, on every change: about 540 app
tests with stand-in data, the database rules, and browser runs at phone size that sign in, scan,
confirm, sync two screens live and work offline. They use a stand-in AI, a local copy of the server
and a desktop browser, so they can't tell you:
- how the **real AI** does with **your** food, photos, recipes and flyers;
- what **Android itself** does: installing, the icon, notifications, the camera, the share sheet,
  the screen staying on, sounds and vibration;
- whether the **outside sites** answer (GroceryPulse, Open Food Facts, recipe sites);
- whether it **looks right and reads naturally** to you.

Those are these checks, the ones worth doing on purpose: **H7, H8, H10, I6, P1–P6, T3, A1, A2, R3,
R4, R5, $2, $4, D1**, and part 11 once the Android app is out. The others say *already tested
automatically*: do them only as you use the app, and tell me if anything surprises you.

**Already done (from your earlier answers):** the app opens and installs from Chrome, works offline and
in French (M0); sign-in with the emailed code and your household (M1); the Gemini key and the AI tests
(M3); the test notification (M4); the repo made public, its old runs and the `public-repo` and
`deploy-check` branches deleted; the new Supabase token.

---

## 1. Household, sign-in and settings

- [ ] **H1. A second person joins with the code alone** (5 minutes, two people; *already tested automatically*)
  1. More → **Household** → **Create an invite** → **Share the invite**. On their phone: open the link, install,
     tap **Continue with my invitation**, type a name, **Join household** (no email needed).
  2. On their phone: More → **Account** → add an email and type the code it receives.
  3. Sign out on their phone, sign in again with that email.

  **You should see:** both phones show 2 members; after step 2, "Signed in as …"; after step 3, the household is still there.

- [ ] **H2. Live changes between two phones** (3 minutes, two people; *already tested automatically*)
  1. Add an item on one phone, then move it, then remove it.
  2. Both add, tick and remove items on the shopping list at the same time.

  **You should see:** each change on the other phone within 2 seconds; nothing lost on the list, grouped by store aisle.

- [ ] **H3. Member levels and names** (5 minutes, two people; *already tested automatically*)
  1. More → **Household** → **Manage** next to their name. Change **Name in this household**, save.
     Open **What can each level do?**.
  2. Set their level to **Recipes and list**. On their phone, open Inventory and Recipes.

  **You should see:** the new name on both phones. With **Recipes and list**: Inventory shows the food
  without **Add item** or **Scan**, Recipes has no **I made it**, More has no invite. Set them back to
  **Member** after. Only the **Owner** and **Managers** change shared settings; others see "managers only".

- [ ] **H4. Invitation only** (2 minutes, a second phone or browser; *already tested automatically*)
  1. More → **Household** → **Share the app**: open the link on another phone, **Continue with my invitation**, a name,
     **Create household**.
  2. On a phone or browser that has no invitation, sign in with a new email.

  **You should see:** step 1 creates a new household; step 2 shows **You need an invitation**.

- [ ] **H5. A second household** (3 minutes; *already tested automatically*)
  1. More → **Household** → **Your households** → **Start another household** ("Le chalet"). Add an item there.
  2. Switch back to your household with the button on Home, then leave the chalet.

  **You should see:** the chalet opens empty; its item never shows in your household (nor on the other
  member's phone); after leaving, the app opens your household.

- [ ] **H6. Settings in sections** (1 minute; *already tested automatically*)
  1. Tap **More**, open a section, then use the back arrow or the phone's back gesture.

  **You should see:** **Shared with your household** (Household, Food and recipes, Stores), **Just for
  you** (Language, color and units; Expiry alerts) and **You and your data** (Privacy and your data;
  Account), all on one screen, each row saying what is set; back returns to More.

- [ ] **H7. Color and app icon** (5 minutes, plus a few minutes of waiting)
  1. More → **Language, color and units** → pick a color other than orange (for example **Blue**).
  2. Close the app fully (recent apps, swipe it away), open it again from its icon.
  3. Accept Chrome's offer to update the icon (a message, or **⋮** → **Review app update**). Wait a few minutes.

  **You should see:** buttons and the selected tab change at once and stay after reopening; then the
  home-screen icon in that color.
  **If the offer never comes after a day:** since 2026 Chrome only changes an installed app's icon when
  you accept it. Uninstall the icon, open the site in Chrome and install it again: you stay signed in
  and nothing is lost.

- [ ] **H8. Offline** (1 minute)
  1. Airplane mode on, open the app.

  **You should see:** the inventory and the pictures; changes are disabled until the connection is back.

- [ ] **H9. The open app updates itself** (after any merge; *already tested automatically*)
  1. Leave the app open in the background. After the next merge (a few minutes after the deploy), come
     back and tap another tab.

  **You should see:** the screen reloads once, on the new version.

- [ ] **H10. The French reads naturally** (as you use it)
  Read the app in French as you go and tell me anything that sounds odd.
- [ ] **H11. Food saved this month (2026-12-21).** After removing a few items as eaten or thrown out, Home → **This month** shows the share eaten, like "75% eaten rather than thrown out" (with last month's share from February on).
- [ ] **H12. The app opens faster (2026-12-22).** Close the app completely and open it again. You should see: your food almost at once, without a spinner first. Each tab opens without a wait, also in airplane mode.
- [x] **H13. Money saved this month (2026-12-22).** Remove a food that expires in the next 3 days as used up (like milk), then open Home → **This month**. You should see: a line like "About $5 saved". Tap it: the explanation opens. Tell me if an amount looks silly. (owner, 2026-12-22: works)
- [x] **H14. Icon shortcuts (2026-12-22).** Touch and hold the app's icon on the phone's home screen. You should see: **Shopping list**, **Take photos** and **Type a change**, in the app's language; each opens its screen. Chrome can take a day or more to add them to an app already installed (open the app once, then wait). (owner, 2026-12-22: works)

## 2. Inventory

- [ ] **I1. Dates, categories and folding** (3 minutes; *already tested automatically*)
  1. Add "Milk" in the fridge by hand, without a date.
  2. Add item: type "Riz", then "Bananes", and look at the category.
  3. Inventory: tap a category's name to fold it, close and reopen the app.
  4. Tap **Edit** on any item.

  **You should see:** milk gets a date about a week ahead and the form says it was estimated; "Riz" goes
  to Grains and pasta, "Bananes" to Fruit; the folded category stays folded; the place filters aren't
  squeezed and the list is grouped by type; **Edit** opens the keyboard with the name selected.

- [ ] **I2. Renaming a food** (2 minutes; *already tested automatically*)
  1. Open an item (say Apples, 2 kg), rename it **Eggs**, tap elsewhere. Tap **Use the suggestion**, then Save.
  2. Rename another slightly (Lait 2 % → Lait 1 %).

  **You should see:** a suggestion like **Category: Eggs · Amount: 1 doz**, saved with the item; no
  suggestion for the small rename.

- [ ] **I3. Running low, used up, thrown out, This month** (4 minutes; *already tested automatically*)
  1. Open an item, **Running low? Add to the shopping list**.
  2. Open another, **Remove from inventory** → **Threw it out**. Go to **Home**.

  **You should see:** "On the shopping list."; the removal asks why (**Used it all**, **Threw it out**,
  **Added by mistake**, with **Add it to the shopping list too**); Home → **This month** says "1
  thrown out". **Added by mistake** isn't counted; **Undo** takes it off the count.

- [ ] **I4. Clear a place** (1 minute; *already tested automatically*)
  1. Inventory → **Freezer** → scroll down → **Clear the freezer…**.

  **You should see:** locked until you type "Freezer" ("Congélateur" in French); after clearing, **Undo** puts everything back.

- [ ] **I5. Leftovers** (5 minutes; *already tested automatically*)
  1. Open a recipe for more people than you usually cook for, **I made it**, **Update the inventory**.
  2. Open **Home**, tap **Leftovers to eat**, then **Ate a portion**, then **Freeze**.
  3. Add an item by hand and tap **These are leftovers**.

  **You should see:** **Any leftovers?** with the extra portions filled in; on Home one folded row with
  the count and names, a date **a week** ahead; the portions go down, then the leftovers move to the
  Freezer; step 3 fills in the category, portions and Fridge. The morning before leftovers' last day, the
  alert says "eat by tomorrow".

- [ ] **I6. Barcode** (2 minutes)
  1. Add an item → **Scan a barcode**, allow the camera, point at a packaged food.
  2. Try a product Open Food Facts won't know (a store-made item).

  **You should see:** the name and size filled in; for the unknown one, a message to type its name.

- [ ] **I7. Finishing a food from the list, and the same food on two phones** (3 minutes; **two people** for step 2)
  1. Inventory: tap the small bin at the end of a row → **Used it all**, then **Undo**.
  2. Open the same item on both phones. On one, change the amount and save. On the other, change only the
     place and save.

  **You should see:** the food gone, then back; after step 2, both changes kept.

- [ ] **I8. Opened food and ½ left (2026-12-22)** (2 minutes; *already tested automatically*)
  1. Inventory: tap the bin at the end of a cheese's row (amount 1, with a date the app estimated) → **½ left**, then open the cheese.
  2. On another food, tap **Opened today**, then **Not opened**.

  **You should see:** half the amount, today under **Opened on** and a sooner expiry date (about 3 weeks for
  cheese; 3 days for milk, Health Canada's time; 2 weeks for yogurt or kefir, Québec's).
- [ ] **I9. Expires soon (2026-12-22)** (1 minute; *already tested automatically*)
  Inventory: tap **Expires soon** beside the search, then **Freezer**, then **Expires soon** again. On Home, tap
  **View all** under Expiring Soon.

  **You should see:** only the food past its date or within 3 days, the soonest first; with Freezer, only the freezer's.
- [ ] **I10. "oeuf" finds "Œufs" (2026-12-22)** (1 minute; *already tested automatically*)
  In the inventory, search "oeuf". You should see: your "Œufs".
- [ ] **I11. New food on an old date (2026-12-23).** Pick a food in your inventory that is past its date (or set an old date on one), then in **Tell the app** type that you bought some of it. You should see: "What you have is past its date"; **The old one is gone** replaces it, with a new date, and without it the amounts add up as before. Search also finds "poitrine poulet" and "oeufs" now.
- [ ] **I12. Opened cream or plant milk (2026-12-23)** (1 minute). On a carton of cream, soy or oat milk, or a hummus, tap **Opened today**. You should see: an estimated date about a week away (2 weeks for sour cream), unless you picked the date yourself.
- [ ] **I13. Names of dishes from here (2026-12-23)** (1 minute). Add **pâté**, then **tourtière**, by hand. You should see: pâté in Meat with a date 5 days away (before, it was taken for pasta), and tourtière in Leftovers with a week.
- [ ] **I14. Removed by mistake, and the right place (2026-12-23)** (2 minutes). Open a food, **Remove from inventory** → **Used it all**. You should see: a bar with **Undo** and **Add to the shopping list** on the next screen. Then scan the barcode of a can or a box of pasta: **Pantry** is chosen, and the category fits.
- [ ] **I15. Half-typed, then Back (2026-12-23)** (1 minute). Start adding a food, tap the **List** tab, then the phone's Back. You should see: what you typed is still there. Also: a page opened from the bottom of a long list starts at its top, and Back returns to where you were in the list.

## 3. Photo scans

- [ ] **P1. A fridge photo, its questions and the zoom** (4 minutes)
  1. **Inventory** → **Scan** → **Fridge**: open **Tips for good photos**, then photograph a shelf with an unlabelled
     container (leftovers in a tub). **Analyze 1 photo**.
  2. Tap the small photo on a question (**Enlarge the photo of …**). Tap **Next to check** if there are several.
  3. On an item the AI isn't sure about, tap **Something else**, erase the name, type a new one.
  4. Before confirming, tap the phone's **Back** button, then **Scan** again.
  5. **Confirm**.

  **You should see:** the same review again after step 4; nothing in the inventory before **Confirm**; each food says "AI …% sure", one under
  80% asks **Check this one** before Confirm; the photo opens full screen with the item outlined, pinch to
  zoom; the photo stays while you type in step 3.
  **If there is no question:** the AI was sure of everything; try a less clear container.

- [ ] **P2. Places, overlaps and 20 photos** (6 minutes)
  1. Take a photo with **Fridge** picked, then change the list under the photo to **Freezer**.
  2. Take two overlapping photos of one shelf.
  3. Take or choose 20 photos (mixing places), **Analyze 20 photos**.

  **You should see:** step 1's food goes to the freezer; a jar seen in both photos shows once; "Looking
  at your photos… (3 of 20)", after 15 a line that the rest start in a moment, then one review. A 21st
  photo can't be added.

- [ ] **P3. Groceries photo ticks off the list** (3 minutes)
  1. Put **Milk** on the shopping list. **Inventory** → **Scan** → **Groceries** → a photo of a milk carton on the
     counter, labels up → **Confirm**.

  **You should see:** the places proposed for each food, "Adds to …" for food you have; then "Ticked off
  on the shopping list: Milk." and the milk line ticked (tap it to undo).

- [ ] **P4. A grocery receipt** (4 minutes)
  1. **Inventory** → **Scan** → **Receipt**: read the reminder, photograph only the item lines (fold the bottom). Check
     the names, amounts and prices, pick the store, **Confirm**.
  2. Open **Price Check**.

  **You should see:** that store shows the receipt's prices for the matching list items, with **Last paid … on …**.

- [ ] **P5. Package sizes** (3 minutes)
  1. **Scan** a pantry shelf with branded packages (flour, rice, crackers…), some with the size hidden.

  **You should see:** on a branded food whose amount the AI guessed, "**Brand** is sold in these sizes
  (Open Food Facts)" with buttons; tapping one sets the amount. Foods counted as "1 bottle" don't ask.

- [ ] **P6. Food names in the household's language** (3 minutes)
  1. More → **Food and recipes** → **Language of food names**: **Français**. App in **English**.
  2. Scan a fridge photo with milk.

  **You should see:** the app in English, the food named "Lait 2 %"; questions in English, their choices in French.

- [ ] **P7. Freeze a food you already have (2026-12-22)** (3 minutes)
  1. Scan a fridge photo with a food that is already in the inventory's fridge, such as meat or bread. On the review, tap **Freeze**, then confirm.
  2. Inventory → **Add item**: a food you have in the freezer, same name, place **Freezer**, with an amount.

  **You should see:** a green line saying what will happen before you save; the food listed once, in the freezer; in step 2, the two amounts added up.
- [ ] **P8. Leave a scan and come back (2026-12-23)** (2 minutes). Scan 3 photos and, while they are being read, open another tab, then go back to Scan. You should see: what was already read, and a button to read the photos that weren't sent.
- [ ] **P9. What the photos missed (2026-12-23)** (3 minutes). Scan 2 photos of a full shelf. On the review, open **What was found in each photo**. Tap **Look again** next to one, then **Add food** and type something you see that isn't listed. You should see: each photo with its food; what the second look found and what you typed appear in the list below, marked, and your earlier changes are still there.

## 4. Tell the app (the line on Home)

- [ ] **T1. Eaten, thrown out, bought** (2 minutes; *already tested automatically*)
  1. Home → the line under the welcome → "We ate the chili and threw out the yogurt, it was expired" → send. **Confirm**.
  2. Then "We bought 2 liters of milk today".

  **You should see:** the chili as **eaten or used up**, the yogurt as **thrown out**, both counted in
  **This month**; the milk added (or added to the milk you have).

- [ ] **T2. A dish eaten out** (2 minutes; *already tested automatically*)
  1. "We ate butter chicken at a restaurant, find a similar recipe and save it" → send.

  **You should see:** **A recipe like “butter chicken”**, saved (Recipes → Saved recipes), other ideas folded under it.

- [ ] **T3. A dish cooked at home** (3 minutes)
  1. Type, with foods you have: “Nous avons mangé un potage aux carottes pour souper avec une pizza au
     fromage congelé. Nous avons jeté toutes les tomates cerises. Il y a une portion de potage aux
     carottes.” → send. Check the rows, **Confirm**.
  2. Under **Ce que vous avez cuisiné**, pick the closest recipe, set **Portions préparées**, fix what is
     left of each ingredient (add one with **Autre chose d’utilisé ?**) → **Mettre à jour l’inventaire**.

  **You should see:** the frozen pizza taken off (not pizza dough), the cherry tomatoes **thrown out**,
  “Restes : Potage aux carottes” added (1 portion); recipes for the soup (your saved one first); after the
  update, the carrots and onions down by what you used.

- [ ] **T4. Only a part, and several Undo (2026-12-22)** (2 minutes; *already tested automatically*)
  1. With eggs in the fridge, type "I froze 2 of the eggs" → send → **Confirm**.
  2. **Inventory** → mark three foods as used, one after the other, then tap **Undo** three times.

  **You should see:** the eggs left in the fridge down by 2, and 2 eggs in the freezer; then all three foods back.

## 5. Alerts

- [ ] **A1. The morning alert** (overnight)
  1. Set an item's date to tomorrow.

  **You should see:** the next morning at the chosen time (8:00 by default) one notification listing it;
  tapping it opens the alert screen.

- [ ] **A2. The evening reminder** (5 minutes, then up to an hour)
  1. More → **Expiry alerts** → tick **Evening reminder**, pick the next half hour.
  2. Tap the notification → **Pick from the inventory** → a yogurt → **All of it** → **Update the inventory**.

  **You should see:** "Did you eat anything from the inventory today?" within the hour after that time;
  the yogurt leaves the inventory. Until you open that screen, Home asks too.

- [ ] **A3. The alert signed by Chef Popote (2026-12-22)** (1 minute)
  1. With food expiring soon: **More → Expiry alerts → Send a test now**. Tap the alert, then **See Chef Popote's ideas**.

  **You should see:** the food first, then “Chef Popote has ideas”; Recipes opens at **Choose
  ingredients** with that food ticked.

## 6. Recipes

- [ ] **R1. Suggestions and filters** (4 minutes; *already tested automatically*)
  1. Open **Recipes**, close and reopen it.
  2. **Filters**: tap **Under 20 min** and **Easy**, pick **Starter**, then **No cooking**.
  3. Leave Recipes and come back.

  **You should see:** supper ideas, whatever the time, without typing, "Kept from
  earlier today" on reopening; only matching recipes; starters; with **No cooking**, microwave or
  toaster only and **Leftovers to reheat** first; the filters still set when you come back.

- [ ] **R2. Quick ideas, holidays and the chat** (3 minutes; *already tested automatically*)
  1. **Quick ideas**: tap one, then a holiday (Valentine's Day), then **Just suggestions**.
  2. Ask something in the chat, in French. Then **More suggestions** at the bottom.

  **You should see:** the chosen button marked; Valentine's desserts with chocolate or red fruit in their
  title; the answer in French; more suggestions added.

- [ ] **R3. Recipes from the web** (5 minutes)
  1. Type "a lunch recipe from Ricardo": tap the button, pick a recipe, copy its link, come back, **Paste the copied link**.
  2. **Ingredients**: type "riz" in the search box, tick two items, **Search the web**.
  3. In Chrome on a recipe page: **⋮ → Share → Kitchen**. Then share the same page again.

  **You should see:** the recipe card with its site and link; rice found by "riz", Google opening with
  those items; the shared page read into a card, and opening at once the second time.

- [ ] **R4. A recipe from text, a photo, two pages, cups** (5 minutes)
  1. **Saved recipes** → **Add a recipe** → paste a recipe's text from an email → **Read this recipe**.
  2. **Take a photo of a recipe** from a cookbook; then two photos of a recipe over two pages.
  3. Add an Allrecipes or Budget Bytes recipe (in cups and °F).

  **You should see:** cards with the right ingredients; one card for both pages, "2 of 100 photos used
  today"; mL, g and °C, with **As written** showing the cups again (More → Language, color and units
  must say Metric).

- [ ] **R5. Servings, cooking mode and timers** (5 minutes)
  1. Open a recipe card, **More servings** twice, **Fewer servings** once. Set More → Food and recipes →
     **Usual servings** to 2 and open a new card.
  2. **Cooking mode**: tick an ingredient and a step, start a timer, lock the phone a minute. Then press the
     phone's **Back** button. Do the same with a scan photo opened full screen (P1).

  **You should see:** every amount follows the servings; new cards at 2 portions; full screen, the next
  step marked **now**, the screen stays on, the time is right after unlocking, a beep and vibration at the end;
  Back closes cooking mode (or the photo) and stays on the same page.

- [ ] **R6. I made it, favorites, Last made** (4 minutes; *already tested automatically*)
  1. On a saved recipe: **I made it**, fix one amount, **All used** on another, **Update the inventory**.
  2. **Did you like it?** → **Yes, add to favorites**.

  **You should see:** the inventory updated; the recipe in favorites, its row saying "Last made today",
  moved down the favorites when others are ready. **More** → **Don’t suggest again** on a suggestion puts it in
  More → **Food and recipes** → **Hidden recipes**, where **Suggest again** brings it back.

- [ ] **R7. Ask about the recipe** (3 minutes; *already tested automatically*)
  1. On a card, **More** → **Ask Chef Popote** → "Can I replace the cream?". Then in French: "Puis-je congeler les restes ?".

  **You should see:** an answer naming something you have, never expired, with "N of 40 recipe requests
  used today"; the French question answered in French; the same box in Cooking mode, after the steps.

- [ ] **R8. Saved recipes, editing and meals without a recipe** (5 minutes; *already tested automatically*)
  1. Star a suggestion and save another: both under **Saved recipes** (the other phone too).
  2. **More** → **Edit the recipe**: change an amount, add a note "less salt", change its meal to lunch.
  3. **New meal**: a raclette with its cheese and potatoes.
  4. Search a word from an ingredient; try **Favorites**, **You have everything**, **Without a recipe**, a meal.

  **You should see:** the new amount and "Your note: less salt" (on the other phone after reopening); the
  **Lunch** filter shows it; the raclette under favorites with what is missing; the filters stay when
  you leave and come back. With a favorite, pulling down shows **You might like these** and **Something new to explore**.

- [ ] **R9. Freezer food in recipes** (overnight; *already tested automatically*)
  1. Ask for supper ideas with meat in the freezer; plan one using it for tomorrow.

  **You should see:** the recipe starts with thawing it; that evening Home says to take it out.

- [ ] **R10. Ingredients and names in the household's language** (4 minutes; *already tested automatically*)
  1. Household language **Français**, app in **English**: a suggestion → **Add N to list**.
  2. More → **Food and recipes** → switch the language of food names → **Translate names**, uncheck one, **Rename N names**.

  **You should see:** French ingredients and French lines on the list; "N names renamed." in the
  inventory, the list and the regulars, the unchecked one unchanged.

- [ ] **R11. Recipe filters like recipe sites (2026-12-21).** Recipes → Filters → choose **Italian** (or Thai). You should see: recipes of that cuisine, the cuisine written on each card. Add **Meatless**: no card has meat, chicken broth or fish sauce. Clear filters puts everything back.
- [ ] **R12. Read aloud and 1 to buy (2026-12-21).** Open a recipe's Cooking mode and tap **Read aloud** on a step. You should hear it in the app's language; closing cooking mode stops the voice. In Recipes → Filters, **At most 1 to buy** leaves only recipes with 0 or 1 missing ingredient.
- [ ] **R13. Chef Popote (2026-12-21).** Open Recipes: each new suggestion shows **Chef Popote’s tip** (the chef's picture and one sentence) under the steps, in the app's language. The question button says **Ask Chef Popote** (**Demander à Chef Popote** in French).
- [ ] **R14. Recipes one at a time (2026-12-22).** Recipes → **More suggestions**. You should see: the first recipe after a few seconds, the others under it one by one, and the first one usable meanwhile. If they all appear at once at the end, tell me. Then look at the usage page (aistudio.google.com/usage, same project): one set of ideas should count as **one** request.
- [ ] **R15. A timer outside cooking mode (2026-12-22).** Cooking mode → start a short timer → close cooking mode → open **List**. You should see: a thin bar at the top with the time left, the dish and the step; the screen stays on; a beep and a vibration at the end, then **Time’s up** until you tap the ✕.
- [ ] **R16. Foods we don't like (2026-12-22).** **More** → **Food and recipes** → **Foods we don't like**: add two, separated by a comma, one of them in your inventory. Open **Recipes**. You should see: new suggestions without them. Then type a request that names one: the recipe uses it.
- [ ] **R17. Change a recipe by asking (2026-12-22).** Open a saved recipe → **More** → **Edit the recipe**. At the top, type "Make it vegetarian, for 6 people" and tap **Make the change**. You should see: a short list of what changed, and the form below filled in to match (ingredients, amounts, steps, servings). Tap **Undo this change**: the form is as before. Ask again, then **Save the changes**: the card shows the new recipe.
- [ ] **R18. Back to the current step (2026-12-22).** In Cooking mode, tick step 1, then scroll up to the ingredients or far down. You should see: a **Back to step 2** bubble at the bottom; tapping it brings step 2 back to the middle of the screen, and the bubble goes away.
- [ ] **R19. Which meat? (2026-12-23).** Edit a saved recipe and rename its meat to just **Viande** (or **Meat**), save, and open the recipe. You should see: **Which meat will you use?** with the meat you have; tap one, and the amounts, steps, cooking time and safe temperature follow, for this time only (**Back to the original recipe** undoes it). "Vegetables", "cheese" and "pasta" ask on one small line; you can pick several vegetables.
- [ ] **R20. A temperature too low (2026-12-23)** (2 minutes). Edit a saved pork recipe and add the step "Cook the pork to an internal temperature of 145 °F". You should see: on the card and in cooking mode, a note that Health Canada recommends 71 °C (160 °F).
## 7. Week plan and Home

- [ ] **W1. Plan the week** (5 minutes; *already tested automatically*)
  1. On a recipe card, **Plan it** on a day. Then **Week plan** → **Plan with the AI**: suppers every
     day, **Make the plan**; then again with Lunch and **Workday lunches with no cooking**.
  2. **Add a meal** → **Eating out** for today's supper, "Pizza". **Add N missing items**.
  3. Reopen the generator.

  **You should see:** each day as a date; 7 different suppers; weekday lunches with no stove and
  **Leftovers from the day before**; Pizza under today, not counted in the missing items; each missing
  food once on the list; the other phone sees the plan; your last choices kept.

- [ ] **W2. Home** (2 minutes; *already tested automatically*)
  1. Open **Home** on a day with a planned supper. After the Pizza supper, open Home again.

  **You should see:** "On the menu today" saying whether you have everything (tap: the week plan);
  **We're back: any leftovers?** → 2 portions → **Add**, then under **Leftovers to eat**, not asked
  again. Home reads well and the person button at the top right opens your household.

- [ ] **W3. Chef Popote's pick (2026-12-22)** (2 minutes; *already tested automatically*)
  1. Open **Recipes** once and wait for the suggestions. Go back to **Home**, on a day with no planned supper.
  2. Tap the recipe under **Chef Popote's pick**.

  **You should see:** a recipe that uses the food expiring soonest, with its name and when; the full
  card when you tap it. Before Recipes is opened that day (by anyone), Home shows only **See Chef Popote's ideas**.

## 8. Shopping list

- [ ] **L1. Regulars and sharing** (3 minutes; *already tested automatically*)
  1. **Regulars** → add **Milk** and **Bread** → **Add 2 regulars to the list** (the button also shows
     without opening Regulars).
  2. **Share the list**.

  **You should see:** both on the list (again says they're there already); the other phone sees the
  regulars; the share sheet with the list grouped by aisle.

- [ ] **L2. Shopping with the list in hand** (5 minutes, at the store)
  1. Put 5 or 6 items on the list, open **List** and leave the phone alone for two minutes.
  2. Tick what you put in the cart. Remove one line by mistake, then tap **Undo**.
  3. Start typing the name of something you bought before.

  **You should see:** the screen stays on by itself; ticked items move to **In the cart** at the bottom;
  Undo brings the line back; up to five names suggested under the box.

- [ ] **L3. Usual amounts and your store's order (2026-12-22)** (3 minutes; *already tested automatically*)
  1. **List** → **Regulars**: add one with an amount (like Milk, 4 L), then tap it and change the amount. Add the
     regulars to the list.
  2. Tap **Aisle order** and put the aisles in the order of your store: drag one by its handle, move one with its arrows.

  **You should see:** the amounts on the list; the list and the regulars in your store's order, on the other phone too
  once it opens the list. Tell me if a food sits in the wrong aisle.
- [ ] **L4. Change a line of the list (2026-12-23).** Tap the pencil on a line. You should see: its name and amount to change, with **Save** and **Remove**.
- [ ] **L5. The same line on two phones (2026-12-23)** (2 minutes, two phones). Open a line with the pencil on one phone, and remove that line on the other. You should see: the form closes and says the line was removed on another phone.
- [ ] **L6. Off the list in one tap (2026-12-23)** (1 minute). On **List**, tap the bin beside two lines to buy, one after the other, then **Undo** twice. You should see: each line leaves at once, and Undo brings them back one by one.

## 9. Price Check

- [ ] **$1. Typed prices** (5 minutes; *already tested automatically*)
  1. With about 10 items on the list: **Compare prices**, type prices from three stores (one store at a
     time: **Add or update prices** at the bottom, tap its name, **Save the prices**).
  2. Open it again the next day, and on the other phone.

  **You should see:** the best price per item, the cheapest store and the saving; **Where to buy each
  item** when two stores win, with **Share the plan**; the same prices the next day; the other phone has
  its own (prices stay on each phone).

- [ ] **$2. Online prices** (3 minutes)
  1. Put chicken, milk and eggs on the list. **City for online prices** → choose your city.
  2. Open milk, then **Add the price at** one store. Add **saffron** to the list.

  **You should see:** prices at Maxi, IGA and the other ticked chains GroceryPulse follows (none at Metro
  or Super C), each "City estimate for the chain, read on <date> (GroceryPulse)", and a line under the
  totals linking to GroceryPulse.ca; the next time, the city is in one row at the bottom; your milk price replaces
  the online one; saffron asks you to type its price.

- [ ] **$3. Super C and Metro estimated from your prices** (after a Super C receipt scan, P4; *already tested automatically*)
  1. With a city chosen and Super C prices on this phone for at least 3 common foods (milk, eggs,
     butter…), put a food on the list that has a Maxi or IGA price but none at Super C.

  **You should see:** "≈ $…" at Super C with "Estimate: your prices here run about N % under Maxi’s
  (3 foods compared)"; **Add the price at Super C** opens empty.

- [ ] **$4. Chains, flyers and price history** (8 minutes, over two days)
  1. More → **Stores**: tick **Provigo**.
  2. **Price Check** → **Add or update prices** → **Scan a flyer** → **Maxi** → a screenshot of this week's maxi.ca flyer → **Keep N prices**.
  3. Type a price for an item one day, another the next day, then a lower one.

  **You should see:** 8 chains with no addresses, each saying if it has online prices, and a Provigo
  column; the flyer's deals for your list with "Until …", gone after that day; **Usual price $X** and
  **N% less than usual**.

## 10. Pictures and data

- [ ] **D1. Food pictures** (1 minute)
  Open Inventory, the shopping list (and Regulars), Recipes (saved recipes, the week plan, Choose
  ingredients) and Price Check.

  **You should see:** each food with its 3D picture (French names too: “Pommes de terre” is a potato),
  each recipe with a picture of the dish, also in airplane mode.

- [ ] **D2. Export data** (1 minute; *already tested automatically*)
  More → **Privacy and your data** → **Export data**.

  **You should see:** a file saved on the phone that opens, with your household's food and recipes.

- [ ] **D3. Help and feedback (2026-12-22)** (3 minutes; *already tested automatically*)
  1. More → **Help and feedback**: open a few questions. Is each answer clear, and true on your phone?
  2. **Send feedback**: write a short test and send it. You should see "Thank you! Your message was sent."
  3. Supabase dashboard → Table Editor → schema **support** → `feedback`: your message is there.

## 11. The Android app (once it is published, see part 12)

Install it from the repo's Releases page → **Android app** (`android/README.md`, "Install on the phone").

- [ ] **N1. Same app, Use this recipe** (6 minutes)
  1. Open **Kitchen Inventory**, sign in. Look at Home, Inventory, Recipes.
  2. Open a Ricardo recipe from the app (a search or a link) → **Use this recipe**; save it, then again.
  3. On a page full of ads, select only the recipe's text, then **Use this recipe**.

  **You should see:** your household, nothing under the status or navigation bar, the keyboard never
  covering the box; the card with "Open the recipe on ricardocuisine.com", then "You saved this recipe
  already"; only the selected text read.

- [ ] **N2. Camera, sharing, files and alerts** (8 minutes)
  1. Inventory → **Scan** → **Take a photo** and **Choose photos**; **Add item** → **Scan a barcode**.
  2. Shopping list → **Share the list**; in Chrome, **⋮ → Share → Kitchen** on a recipe page;
     **⋮ → Share → Copy**, then **Paste the copied link** in the app.
  3. More → **Privacy and your data** → **Export data** → save in Downloads.
  4. More → **Expiry alerts** → **Turn on alerts**, **Send a test now**; the next morning with food expiring.
  5. Cooking mode: start a short timer and leave the phone. First opening in airplane mode: **Try again** once back online.

  **You should see:** the camera, the photo picker and the barcode camera; the share sheet; the app opening
  on the recipe; **Saved.**; an alert in seconds and in the morning even with the app closed (for a person
  in two households, other households' food too); the screen stays on and the timer beeps; **No connection** then the app.

---

- [ ] **N3. The app restarts its own screen (2026-12-22)** (as you use it)
  If the phone closes the page to free memory (often after the camera), the app should come back by itself
  instead of closing. If the app ever closes suddenly, open it again and tell me: the next opening sends the crash.

## 12. Not on the phone

- [ ] **Do first: ask GitHub Support to clear the old commits** (10 minutes). The history was already
  rewritten; only GitHub can erase its stored copies. The helper bot answers first: open the form at
  support.github.com/contact and choose a request about removing sensitive data. The text to paste is
  in our conversation (never in this public file).
- [ ] **Android app: signing key** (a computer, 10 minutes): make the key and add the two GitHub
  secrets (`android/README.md`, "Signing key"). Then tell me: I start the build, which publishes
  the APK on the repo's Releases page with the key's **signing certificate SHA-256** in its notes.
- [ ] **Android app: free registration with Google, before January 2027** (20 minutes, after the key):
  1. developer.android.com/developer-verification → **Android Developer Console** → create a
     **limited distribution** account (free, no ID: a Google account with 2-Step Verification, a
     Google payments profile for your name and address, nothing charged, and a contact email).
  2. **Package names** → register `io.github.simon19921.kitcheninventory` and paste the signing
     certificate SHA-256 from the release notes. If Google asks for proof with a file to put in
     the app, send me the file.
  3. Invite each phone (a QR code or a link it accepts), up to 50.

  **You should see:** the package name marked **Registered** (Google also sends an email). Details
  and what comes after: `docs/PLAN-ANDROID-RELEASE.md`, stage 1.
- [ ] **Public repo secrets** (Settings → Secrets and variables → Actions): delete the three no longer
  used here, `BACKUP_PASSPHRASE`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Keep
  `GEMINI_API_KEY` (the AI tests run here by hand use it) and the `SUPABASE_*` ones.
- [ ] **Private backup repo, after January 1** (its free minutes are used up until then): add
  the secrets `GEMINI_API_KEY`, `BACKUP_PASSPHRASE`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and
  the variable `SUPABASE_PROJECT_REF` (its README lists them), then Actions → **Backup** → **Run
  workflow**: a backup file appears on the run.
- [ ] **Keep `BACKUP_PASSPHRASE` in your password manager**: without it no backup can be opened.
- [ ] *Optional:* send me one receipt photo with only the item lines (no card number, no name), so the AI
  tests measure receipts too.

**Waiting on others, nothing to do:** the iPhone version (M10), YouTube recipes (until that feature
leaves preview), and the spring check of the AI models.

---

## When something goes wrong

- "The free AI is busy": wait a minute and try again (the free Gemini service has a per-minute limit).
- "Your household has used today's AI requests": the daily limits reset at midnight.
- A screen looks wrong: a screenshot and the check's number (like "R4") are the best report.
