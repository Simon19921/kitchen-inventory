# Phone tests

Step-by-step checks for the Android phone. Only you can do these (CLAUDE.md: "testing on the owner's
Android phone"). Each one says what to do, what you should see, and what to try if you don't see it.
Tick the matching box in `docs/PROGRESS.md` when a check passes, or tell me what you saw.

**Before you start**

- Open the app from its home-screen icon (installed), not from a Chrome tab, unless a step says otherwise.
- Everything below is live (Part B since the `m10-next` merge, Part C since the night of 2026-12-19,
  Part E since 2026-12-20).
- Some checks need a second person in the household (member levels). Two phones, or a second Chrome
  profile on a computer signed in as the other person, both work.
- Every check works in French too: More → Language, color and units → Français switches the app.

---

## Part A: already live

### A1. Photo zoom on a question (2 minutes)

1. Tap **Scan** (the camera button), pick **Fridge**, take a photo of a shelf with an unlabelled
   container (leftovers in a tub, a jar without a label).
2. Tap **Analyze 1 photo** and wait for **Detected items**.
3. An item with a question shows a small photo. Tap it (**Enlarge the photo of …**).

**You should see:** the photo full screen with an outline around the item the question is about, and the
text "Outlined: the item the question is about." Pinch to zoom works; **Close the photo** returns to the list.
**If not:** if there is no question, the AI was sure of everything: try a less clear container.

### A2. App icon in the chosen color (5 minutes, plus a few minutes of waiting)

1. More → **Language, color and units** → pick a color other than orange (for example **Blue**).
   Buttons and the selected tab change at once.
2. Close the app fully: open Android's recent apps and swipe the app away.
3. Open the app again from its home-screen icon.
4. Chrome now offers the new icon. It shows a message, or the offer waits in Chrome's **⋮** menu as
   **Review app update**. Accept it.
5. Wait a few minutes, then look at the home screen.

**You should see:** the home-screen icon in the new color.
**Why it isn't instant:** since early 2026 Chrome never changes an installed app's icon without asking
you, and it checks only when the app is opened. That part is Chrome's, not the app's.
**If the offer never comes after a day:** long-press the icon → **Uninstall** (or remove it), open the live
site in Chrome, and install it again (**⋮** → **Add to home screen** → **Install**). You stay signed in
and nothing is lost: the inventory is on the server, and prices typed by hand stay unless Android is
told to delete the app's data.

### A3. Food names in the household's language (3 minutes)

1. More → **Food and recipes** → **Language of food names**: pick **Français**.
2. More → **Language, color and units**: set the app to **English**.
3. Scan a fridge photo with milk in it.

**You should see:** the app speaks English (buttons, the question), but the food is named in French
("Lait 2 %"). Questions about a container are in English; their answer choices are food names in French.

### A4. 20 photos in one scan (5 minutes)

1. Tap **Scan**. Take or choose 20 photos (you can mix Fridge, Freezer and Pantry; pick the place
   before each photo).
2. Tap **Analyze 20 photos**.

**You should see:** "Looking at your photos… (3 of 20)" counting up; after 15 photos, the line "The free AI
reads 15 photos a minute: the rest start in a moment." Then one review list for all of them.
A 21st photo can't be added. If a photo fails, the review says how many could not be read.

---

## Part B: live since the `m10-next` merge

### B1. Settings in sections (1 minute)

1. Tap **More**.

**You should see:** three groups: **Shared with your household** (Household, Food and recipes, Stores),
**Just for you** (Language, color and units; Expiry alerts) and **You and your data** (Privacy and your
data; Account). Each row shows what is set now. Tapping a row opens its own page; the phone's back gesture
returns to More.

### B2. Member levels and names (5 minutes, needs a second person)

1. More → **Household** → **Invite someone**, send the code to the other person; they install the app and
   enter it.
2. Back in **Household**, tap **Manage** next to their name.
3. Change **Name in this household** and save. Open **What can each level do?** and read it.
4. Set their level to **Recipes and list**.
5. On their phone: open an inventory item, then Scan.

**You should see:** the new name everywhere on both phones. With **Recipes and list**, they can use
Recipes and the shopping list but can't change the inventory (no Scan, no editing items). Set them back to
**Member** afterwards. Only the **Owner** and **Managers** can change shared settings; others see
"managers only" notes.

### B3. Online prices (3 minutes)

1. Put **chicken**, **milk** and **eggs** on the shopping list.
2. Open **Price Check**. Under **Where the prices come from**, choose your city in **City for online prices**.

**You should see:** a price at each ticked chain GroceryPulse follows (Maxi, IGA, and Provigo, Giant Tiger, Wholesale Club or Voilà if ticked in More → Stores) for each of the three (none at Metro or Super C: GroceryPulse doesn't follow them in Québec for now), with the size and
"Chain price read on <date> (GroceryPulse)".

3. Tap **Add the price at** one store for milk and type a price.

**You should see:** your price replaces the online one for that store.

4. Add **saffron** to the list.

**You should see:** it asks you to type its price (GroceryPulse follows about 95 common foods).

### B4. Servings and cooking mode (4 minutes)

1. Open **Recipes**, open a suggestion's card.
2. Tap **More servings** (+) twice, then **Fewer servings** (−) once.

**You should see:** the number of servings and every amount change (fractions for cups and spoons,
rounded grams). **Add N missing items to the list** and **I made it** use the new amounts.

3. Tap **Cooking mode**.

**You should see:** full screen, big text, the ingredients for N servings, then every step on the same page
("Step 2 of 6"), the current one outlined and marked **now**. Tick an ingredient and a step: they fade, and
the next step becomes **now**. A step with a time ("simmer 20 minutes") has **Start a 20 min timer**; the
timer stays at the bottom while you scroll. Leave the phone on the page longer than its usual screen
timeout: **the screen stays on**. At the bottom, **I made it** opens the "What's left after cooking?" review.

### B5. Running low, used up, thrown out, This month (4 minutes)

1. Open an item (for example the milk). Tap **Running low? Add to the shopping list**.

**You should see:** "On the shopping list." and the milk on the list.

2. Open another item, tap **Remove from inventory**.

**You should see:** "Why is "…" leaving the inventory?" with **Used it all**, **Threw it out**,
**Added by mistake**, and a box **Add it to the shopping list too**.

3. Tap **Threw it out**. Go to **Home**.

**You should see:** a **This month** section: "1 item thrown out". **Added by mistake** is not counted;
**Undo** after a removal takes it off the count.

### B6. Regulars (2 minutes)

1. Open the shopping list, open **Regulars** (bottom of the list).
2. In **Add a regular**, add **Milk**, then **Bread** (**Add to regulars** each time).
3. Tap **Add 2 regulars to the list**.

**You should see:** Milk and Bread on the list. Tapping it again with both still unticked on the list says
they are all there already. The other phone sees the same regulars.

### B7. List ticked off after a groceries photo (3 minutes)

1. Put **Milk** on the shopping list (not ticked).
2. Tap **Scan**, pick **Groceries**, take a photo of a milk carton on the counter, analyze, then
   **Confirm**.

**You should see:** the Inventory opens with "Ticked off on the shopping list: Milk." and **Open the
shopping list**; the milk line is ticked. A wrong tick is undone by tapping the line.

### B8. Recipe ingredients in the household's language (3 minutes)

1. Household language **Français** (More → **Food and recipes**), app in **English**.
2. Recipes → a suggestion with something missing → **Add N missing items to the list**.

**You should see:** the recipe's title and steps in English, its ingredients in French, and French lines
on the shopping list (the same language as the inventory).

### B9. Translate saved names after a language change (3 minutes)

1. More → **Food and recipes** → **Language of food names**: switch to the other language.

**You should see:** "Translate the saved names into …?" with the number of names saved in the inventory, the
list and the regulars, **Translate names** and **Not now**.

2. Tap **Translate names**. Uncheck one name, tap **Rename N names**.

**You should see:** "N names renamed."; the inventory, the list and the regulars show the new names; the
unchecked one is unchanged. It counts as one typed change of the day. Switch the language back if you like
(the offer comes again the other way).

---

## Part C: new on the night of 2026-12-19

### C1. On the menu today (2 minutes)

1. Recipes → **Plan the week**: put a saved recipe on today's supper (or use **Plan with the AI**).
2. Open **Home**.

**You should see:** "On the menu today" with today's supper, saying whether you have everything. Tapping it
opens the week plan. A day with nothing planned shows no such section.

### C2. Edit a saved recipe (3 minutes)

1. Recipes → **Saved recipes**, open a recipe, tap **Edit the recipe**.
2. Change an amount, add a note ("less salt"), tap **Save the changes**.

**You should see:** the card with the new amount and "Your note: less salt". On the other phone, reopening
Saved recipes shows the change. Giving it the name of another saved recipe says "Another saved recipe already has this name."

### C3. Metric or as written (2 minutes)

1. Add a recipe in cups and °F (an Allrecipes or Budget Bytes page: Share it to the app, or paste its text).

**You should see:** the card in mL, g and °C (1 cup = 250 mL, 350 °F = 180 °C), with **Measures: Metric /
As written**. **As written** shows the cups again. **If not:** More → Language, color and units must say
Metric.

### C4. A recipe on two pages (3 minutes)

1. Recipes → add a recipe → **Take a photo of a recipe**, choose two photos of a recipe that runs over two
   pages (or both sides of a recipe card).

**You should see:** one card with every ingredient and step from both photos, and "2 of 100 photos used
today". Choosing 4 photos says only the first 3 are read.

### C5. Renaming a food (2 minutes)

1. Open an item (say Apples, 2 kg), rename it **Eggs**, tap elsewhere.

**You should see:** a suggestion like **Category: Eggs · Amount: 1 doz** with **Use the suggestion** and
**Keep as is**. A small rename (Lait 2 % → Lait 1 %) suggests nothing.

### C6. Ask about the recipe (3 minutes)

1. On any recipe card, tap **Ask about this recipe**, type "Can I replace the cream?", tap **Ask**.

**You should see:** a few lines naming something you have (milk, yogurt…), never something expired, and
"N of 40 recipe requests used today by your household." under it. Ask another question; **Close** folds it.
2. Switch the app to French and ask "Puis-je congeler les restes ?": the answer is in French.
3. Open **Cooking mode** on the same recipe: the same **Ask about this recipe** is after the steps.

**If not:** "The free AI is busy" means wait a minute; a used-up day says so and keeps your question.

---

## Part D: the Android app (after the `android-app` merge)

Install it first: [`android/README.md`](../android/README.md), "Install on the phone".

### D1. It is the same app (2 minutes)

1. Open **Kitchen Inventory** (the new icon) and sign in with your email code.
2. Look at Home, Inventory and Recipes.

**You should see:** your household, the same screens as the app from Chrome, nothing under the status bar or
the navigation bar, and the keyboard never covering the box you type in.

### D2. Use this recipe (4 minutes)

1. Recipes → **Choose ingredients** or a "from Ricardo" search → **Search** (or any recipe link in the app).
2. The page opens in the app's browser, with **Close**, the site's name and **Browser** at the top. Open a
   recipe.
3. Tap **Use this recipe**.

**You should see:** Add a recipe opens and, after a few seconds, the recipe's card with its ingredients and
steps, "Open the recipe on ricardocuisine.com" under it, and one more recipe request used. Save it, then do
steps 1 to 3 again on the same page: it opens at once with "You saved this recipe already".

4. On a page full of ads, select the recipe's text (long press, then drag), then tap **Use this recipe**:
   only the selected recipe is read.

### D3. Photos, barcode and sharing (5 minutes)

1. Scan → **Take a photo**: the camera opens (allow it the first time); the photo shows in the scan.
2. Scan → **Choose photos**: the phone's photo picker; choose two.
3. Add food → barcode: the camera preview shows and a product's barcode is read.
4. Shopping list → **Share the list**: the phone's share sheet opens.
5. In Chrome, on a recipe page: **⋮ → Share → Kitchen Inventory**: the app opens on Add a recipe with it.
6. More → Privacy → **Export data**: the phone's **Save to** screen opens; save in Downloads; the app says **Saved.** and the file opens.
7. In Chrome, on a recipe page: **⋮ → Share → Copy** (copies the link). In the app: Recipes → **Add a recipe: link, text or photo** → **Paste the copied link**: the app reads that recipe.
8. More → **Expiry alerts** → **Turn on alerts**: allow notifications; **Send a test now**: an alert shows in a few seconds, and tapping it opens the app. The next morning (with food expiring soon), the alert comes at the chosen time even with the app closed.

**If not:** a screenshot and the step number are the best report.

---

## Part E: new on 2026-12-20

### E1. Leftovers (5 minutes)

1. Open a recipe for more people than you usually cook for, tap **I made it**, then **Update the inventory**.

**You should see:** **Any leftovers?** with the extra portions filled in. Add them.

2. Open **Home**.

**You should see:** one folded row **Leftovers to eat** with the count and names. Tap it: the leftovers
show with a date **a week** ahead, **Ate a portion** and **Freeze**. Tap **Ate a portion**, then **Freeze**:
the portions go down, then the leftovers leave the row and show in the Freezer.

3. Add an item by hand and tap **These are leftovers**.

**You should see:** the category, the portions and Fridge filled in.

**If not:** pull down on Home to refresh; a screenshot of **Any leftovers?** helps.

### E2. Eating out (2 minutes)

1. Recipes → **Plan the week** → **Eating out** for today's supper, name "Pizza".

**You should see:** each day reads as a date (today too), and Pizza shows under today. **Add N missing items for the week**
doesn't count it.

2. After that supper, open **Home**: **We're back: any leftovers?** → 2 portions → **Add**.

**You should see:** them under **Leftovers to eat**; reopening Home doesn't ask again.

### E3. Lunches with no cooking (3 minutes)

1. Recipes → **Filters** → **No cooking**.

**You should see:** ideas that need only the microwave or the toaster; leftovers in the fridge come first
under **Leftovers to reheat**.

2. Recipes → **Plan the week** → **Plan with the AI**, tick Lunch and **Workday lunches with no cooking**.

**You should see:** weekday lunches with no stove or oven.

### E4. The evening reminder (5 minutes, then an hour of waiting)

1. More → **Expiry alerts** → tick **Evening reminder** and pick the next half hour.

**You should see:** within the hour after that time, a notification "Did you eat anything from the
inventory today?". Tapping it opens **Anything to update?**.

2. **Pick from the inventory** → tick a yogurt → **All of it** → **Update the inventory**.

**You should see:** the yogurt leaves the inventory. After the reminder time, Home also asks until you
open that screen.

**If not:** the job runs once an hour, so the notification can come up to an hour late.

### E5. Chains to tick (1 minute)

1. More → **Stores**.

**You should see:** 8 chains with a tick box, no addresses: Metro, Super C, Maxi, IGA, Provigo, Giant Tiger
(Tigre Géant), Wholesale Club (Club Entrepôt) and Voilà. Under each: whether it has online prices too.

2. Tick **Provigo**, open **Price Check**.

**You should see:** a Provigo column with prices for common foods (with a city chosen for online prices).

**Note:** a store you had added by hand (not one of the 8 chains), and its prices on this phone, are gone.

### E6. Scan a flyer (5 minutes)

1. In Chrome, open this week's flyer on maxi.ca and take a screenshot of a page with food on your list.
2. **Price Check** → **Scan a flyer** → **Maxi** → **Choose screenshots** → the screenshot (up to 4 pages).

**You should see:** the deals for your list ticked, each with its price, size and "Until …"; other deals
folded under **N other deals on this page**. Tap **Keep N prices**.

**You should see:** Price Check shows those prices at Maxi as **Flyer price until …**. After that day they
disappear by themselves.

**If not:** "None of these deals is on your shopping list" means no deal matched: try a page with food that is on your list.

### E7. Price history (2 minutes, over two days or more)

1. Type a price for an item at one store; another day, type a different price; then a lower one.

**You should see:** the price's details say **Usual price $X** and, from 10% off, **N% less than usual**.
A price from a receipt scan shows **Last paid … on …**.

### E8. Package sizes on the photo review (3 minutes)

1. **Scan** a pantry shelf with branded packages (flour, rice, couscous, crackers…).

**You should see:** on a branded food whose amount the AI guessed or left out, "**Brand** is sold in these
sizes (Open Food Facts)" with buttons. Tap one: the amount changes and the row says Open Food Facts lists
that size. Foods counted as "1 bottle" or "1 carton" don't ask.

**If not:** nothing shows when Open Food Facts doesn't know the product or the phone is offline.

### E9. Valentine's Day recipes (1 minute)

1. Recipes → **Seasons and holidays** → **Valentine's Day**.

**You should see:** every dessert has chocolate or red fruit, named in its title (bought if you have none).

---

### E10. Tell the app from Home (2 minutes)

1. Home → the line under the welcome → type “We ate the chili and threw out the yogurt, it was expired” (use foods you have) → send.
2. Check the two rows, then **Confirm**.
3. Back on Home, type “We ate butter chicken at a restaurant, find a similar recipe and save it” → send.

**You should see:** the chili as **eaten or used up** and the yogurt as **thrown out**; after Confirm, Home → **This month** counts both. Then **A recipe like “butter chicken”**, saved (Recipes → Saved recipes), with the other ideas folded under it.

### E11. Food pictures (1 minute)

1. Open Inventory, then the shopping list, then Recipes.

**You should see:** each food with its own 3D picture (a glass of milk, an egg, a carrot…), names in French too (“Pommes de terre” is a potato). Each recipe card opens with a picture of the dish. Turn on airplane mode and reopen the app: the pictures still show.

### E12. A dish cooked at home (3 minutes)

1. Home → the line under the welcome → type, with foods you have: “Nous avons mangé un potage aux carottes pour souper avec une pizza au fromage congelé. Nous avons jeté toutes les tomates cerises. Il y a une portion de potage aux carottes.” → send.
2. Check the rows, then **Confirm**.
3. Under **Ce que vous avez cuisiné**, pick the recipe closest to yours, set **Portions préparées**, fix what is left of each ingredient (add one with **Autre chose d’utilisé ?** if needed) → **Mettre à jour l’inventaire**.

**You should see:** the frozen pizza taken off (not the pizza dough), the cherry tomatoes as **thrown out**, “Restes : Potage aux carottes” added (1 portion). Then recipes for the soup (your saved one first, if you have one); after the update, the carrots and onions are down by what you used.

---

## When something goes wrong

- "The free AI is busy": wait a minute and try again (the free Gemini service has a per-minute limit).
- "Your household has used today's AI requests": the daily limits reset at midnight.
- A screen looks wrong: a screenshot and the steps that led there are the best report.
