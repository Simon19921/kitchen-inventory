# Your checklist

Everything only you can do, **in one section, in the order you'd do it**. Below it, a table of what the
automated tests already check on every change: nothing to do there.

**How to use it:** tick a box (`- [x]`), or tell me "R4 works" or "P2: the photo was wrong" with a
screenshot. Something you did as part of normal use counts. Open the app from its home-screen icon
(installed), not from a Chrome tab, unless a step says otherwise.

| Sitting | Time | Checks |
| --- | --- | --- |
| [1. At home, in front of the fridge](#1-at-home-in-front-of-the-fridge) | 20 minutes | P1, P2, P5, I6, T3 |
| [2. Recipes](#2-recipes) | 20 minutes | R1, R3, R4, R5, R21 |
| [3. Around a grocery trip](#3-around-a-grocery-trip) | 15 minutes | $2, $4, L1, L2, P3, P4 |
| [4. Set it and wait](#4-set-it-and-wait) | 5 minutes, then a day | A1, A2, H7, R9 |
| [5. As you use the app](#5-as-you-use-the-app) | no extra time | H8, H10, D1, D2, D3, R14, R23 |
| [6. On a computer](#6-on-a-computer) | 30 minutes | accounts and keys |
| [7. Once the Android app is out](#7-once-the-android-app-is-out) | 15 minutes | N1, N2, N3 |

---

## What only you can do

These need the real AI on your food, Android itself (camera, notifications, sound, sharing), an outside
site, or your own judgement.

### 1. At home, in front of the fridge

- [ ] **P1. A photo, its questions and the second look** (5 minutes; also covers P6 and P9)
  1. **Inventory** → **Scan** → **Fridge** → photograph a shelf with a container without a label → **Analyze 1 photo**.
  2. Tap the small photo on a question, and pinch to zoom.
  3. Open **What was found in each photo**, then tap **Look again**.
  4. Fix what is wrong, then **Confirm**.

  **You should see:** most of the food you can see yourself, named in the household's language; the item
  outlined on the full-screen photo; food the first look missed added by the second.
  **Tell me:** what it missed or got wrong, with the photo if you like.

- [ ] **P2. Overlapping photos** (3 minutes)
  1. Take two photos that overlap on one shelf, and one of the freezer with **Freezer** picked. Analyze the three.

  **You should see:** a jar seen in both photos listed once; the frozen food in the freezer.

- [ ] **P5. Package sizes** (3 minutes)
  1. **Scan** a pantry shelf with branded packages (flour, rice, crackers…), some with the size hidden.

  **You should see:** the right brand, and "**Brand** is sold in these sizes (Open Food Facts)" with sizes that exist.

- [ ] **I6. Barcode** (2 minutes)
  1. **Add item** → **Scan a barcode**, allow the camera, point at a can or a box of pasta.
  2. Try a store-made item too.

  **You should see:** the name, size, category and **Pantry** filled in; for the unknown one, a message to type its name.

- [ ] **T3. Tell the app, in your words** (4 minutes)
  1. Home → the line under the welcome → tell it a meal you really had, with a leftover and something thrown out.
     For example: “Nous avons mangé un potage aux carottes pour souper avec une pizza au fromage congelé. Nous
     avons jeté toutes les tomates cerises. Il y a une portion de potage aux carottes.”
  2. Check the rows, **Confirm**. Under **Ce que vous avez cuisiné**, pick the closest recipe, fix what is left,
     then **Mettre à jour l’inventaire**.

  **You should see:** the right foods taken off (the frozen pizza, not pizza dough), the thrown out ones marked so,
  the leftover added, and recipes that really resemble your dish.

### 2. Recipes

- [ ] **R1. Are the ideas any good?** (5 minutes; also covers R2, R7, R11, R13, R16, R17 and R19)
  1. Open **Recipes** and read a few. Try a filter (**Italian**, **No cooking**) and a request in French.
  2. On one recipe: **More** → **Ask Chef Popote** a question.
  3. On a saved recipe: **More** → **Edit the recipe** → "Make it vegetarian, for 6 people" → **Make the change**.

  **You should see:** meals you would cook, with food you have; the filter respected; French answers in French; a
  changed recipe that makes sense (amounts, times).
  **Tell me:** the title of any recipe that is odd.

- [ ] **R3. Recipes from the web** (5 minutes)
  1. In Recipes, type "a lunch recipe from Ricardo": tap the button, pick a recipe, copy its link, come back, **Paste the copied link**.
  2. In Chrome on a recipe page: **⋮ → Share → Kitchen**.

  **You should see:** **Kitchen** in Android's share list; each page read into a card with the right ingredients, its site and link.

- [ ] **R4. A recipe from a book, an email, in cups** (5 minutes)
  1. **Saved recipes** → **Add a recipe** → **Take a photo of a recipe** over two pages of a cookbook.
  2. Paste a recipe's text from an email → **Read this recipe**.
  3. Add an Allrecipes or Budget Bytes recipe (cups and °F).

  **You should see:** one card for both pages; the right ingredients; mL, g and °C.

- [ ] **R5. Cooking mode: screen, sound, voice** (5 minutes; also covers R12 and R15)
  1. Open a recipe's **Cooking mode**. Tap **Read aloud** on a step.
  2. Start a short timer and leave the phone alone for two minutes.
  3. Start another, close cooking mode, open **List**, then lock the phone a minute.

  **You should hear and see:** the step read in the app's language; the screen staying on; a beep and a vibration at
  the end; the time still right after unlocking.

- [ ] **R21. Replace an ingredient** (3 minutes)
  1. On a recipe you know, tap an ingredient that ends with two small arrows, and choose a substitute.
  2. Read the ingredients and the steps. Tap the new ingredient: its list is still there, the original first. Then tap **Back to the original**.
  3. On one of your saved recipes, replace something, tap **Keep this version**, then **Undo**.

  **You should see:** substitutes that make sense, the ones you have first; the new food in the steps too; after **Undo**, your recipe as it was.
  **Tell me:** any substitute that makes no sense, or one you'd expect and don't see.

### 3. Around a grocery trip

- [ ] **$2. Online prices** (3 minutes, before you go)
  1. Put chicken, milk and eggs on the list. **List** → **Prices** (top right) → **City for online prices** → your city.

  **You should see:** believable prices at Maxi, IGA and the other ticked chains (none at Metro or Super C), and a link to GroceryPulse.ca.

- [ ] **$4. A real flyer** (3 minutes, before you go)
  1. **List** → **Prices** (top right) → **Add or update prices** → **Scan a flyer** → **Maxi** → a screenshot of this week's maxi.ca flyer → **Keep N prices**.

  **You should see:** the flyer's real prices for food on your list, with "Until …".

- [ ] **L4. Scan a written list** (2 minutes)
  1. Write a short list by hand, as you usually do, with an amount or two and one line crossed out.
  2. **List** → **Scan a written list** → **Take a photo**.

  **You should see:** your lines, with the amounts beside them; the crossed-out one unticked. **Add N items** puts them on the list.
  **Tell me:** the words it misread. The AI was tested on computer-made handwriting only, never on real writing.

- [ ] **L1. Share the list** (1 minute)
  1. **List** → **Share the list** → send it to yourself.

  **You should see:** Android's share sheet, and the list grouped by aisle in the message.

- [ ] **L2. The list in the store** (while shopping; also covers L3)
  1. Open **List** and leave the phone alone for two minutes. Tick what you put in the cart.
  2. If the order is wrong: **Aisle order** (under the aisles), drag an aisle by its handle.

  **You should see:** the screen staying on; dragging that feels right.
  **Tell me:** any food in the wrong aisle.

- [ ] **P3. A photo of the groceries** (3 minutes, back home)
  1. Keep one bought food unticked on the list. **Scan** → **Groceries** → the bags' content on the counter, labels up → **Confirm**.

  **You should see:** the right foods and places; that line ticked off the list.

- [ ] **P4. The receipt** (4 minutes, back home)
  1. **Scan** → **Receipt**: photograph only the item lines (fold the bottom). Check the names and prices, pick the store, **Confirm**.
  2. Put one of those foods back on the list and open **List** → **Prices** (top right).

  **You should see:** the names and prices as on the paper; that store showing the price "From a receipt". (Price
  Check shows only food still to buy, so a line already ticked isn't there.)

- [ ] **P4b. A long receipt in parts** (3 minutes, 2027-01-01)
  1. **Scan** → **Receipt**: photograph a long receipt in 2 or 3 parts, top to bottom, each part starting with the last two lines of the one before, the last part down to its number of items (hide the card number).
  2. **Analyze**.

  **You should see:** "… items read on this receipt" and "The receipt says … too". A line cut between two photos is named under the count, and may be in the list twice: untick the less complete one.
  If the numbers differ, say which line was missing or doubled.

### 4. Set it and wait

- [ ] **A1. The morning alert** (1 minute, then overnight; also covers A3)
  1. More → **Expiry alerts** → **Send a test now**. Then set an item's date to tomorrow.

  **You should see:** the test within seconds; the next morning (8:00 by default) one notification with that food,
  signed by Chef Popote; tapping it opens the app.

- [ ] **A2. The evening reminder** (1 minute, then up to an hour)
  1. More → **Expiry alerts** → tick **Evening reminder**, pick the next half hour.

  **You should see:** "Did you eat anything from the inventory today?" within the hour after that time.

- [ ] **H7. The icon in your color** (1 minute, then up to a day)
  1. More → **Language, color and units** → pick another color. Close the app fully and open it from its icon.
  2. Accept Chrome's offer to update the icon (a message, or **⋮** → **Review app update**).

  **You should see:** the home-screen icon in that color.
  **If the offer never comes after a day:** uninstall the icon, open the site in Chrome and install it again. You
  stay signed in and nothing is lost.

- [ ] **R9. Thawing** (2 minutes, then the evening)
  1. With meat in the freezer, plan a recipe that uses it for tomorrow (**Plan it**).

  **You should see:** a recipe that starts with thawing it; that evening, Home says to take it out.

- [ ] **R22. The thawing alert** (2 minutes, then up to an hour)
  1. With meat in the freezer, plan a recipe that uses it for tomorrow (**Plan it**).
  2. More → **Expiry alerts** → tick **Tell me what to take out of the freezer for tomorrow**, pick the next half hour.

  **You should see:** within the hour after that time, "Take out of the freezer tonight" with the food and the meal;
  tapping it opens the week plan.

### 5. As you use the app

- [ ] **H8. Offline, and fast** (also covers H12). In airplane mode, open the app from its icon. You should see: your
  food almost at once, with its pictures.
- [ ] **H10. The French reads naturally.** Tell me anything that sounds odd.
- [ ] **D1. The pictures look right** on the inventory, the list and the recipes. Tell me about a food with a wrong picture.
- [ ] **D2. Export data.** More → **Privacy and your data** → **Export data**. You should see: a file in the phone's
  Downloads that opens.
- [ ] **D3. Help.** More → **Help and feedback**: are the answers clear, and true on your phone?
- [ ] **RM1. Review of `main`, about once a week** (since 2026-12-27, pull requests get a lighter review). Open a new session on this project and send:
  ```
  /my-review-main
  ```
  About every two weeks, this one instead, which also fixes what it finds:
  ```
  /my-big-pass
  ```
- [ ] **R14. Recipes one at a time.** Recipes → **More suggestions**: the first recipe after a few seconds, then the
  others one by one. If they all appear at once at the end, tell me. The usage page (aistudio.google.com/usage)
  should count one request.
- [ ] **R23. Also used something else?** (2027-01-02) After **I made it** on a recipe that asks for "any meat" or the
  like, or after telling the app about a dish you cooked: type a few letters in **Also used something else?**, with or
  without accents ("creme"). You should see: the matching food grouped by Fridge, Freezer and Pantry, with its amount;
  a tap adds it to the list above and empties the box for the next one. **Show all the inventory** lists everything the
  same way. Try it with large text too.

### 6. On a computer

- [ ] **The reviewer's token, before December 24, 2027** (10 minutes, once a year; made on 2026-12-24). It uses your Claude plan, no
  extra bill. From a phone it works in [GitHub's online computer](https://codespaces.new/Simon19921/kitchen-inventory) (**Create codespace**, then **Terminal**). Paste, one at a time:
  1. Make the token and record it, since a phone can't copy it from there:
     ```
     script -qc "stty cols 300; npx -y @anthropic-ai/claude-code setup-token" ~/t.txt
     ```
     Sign in and tap **Authorize**. From the online computer you land on a page that doesn't open.
  2. Copy the address of that page. Open a second terminal (**+**), paste this, put the address between the quotes, press Enter:
     ```
     curl ""
     ```
     Then go back to the first terminal.
  3. Pick the token out; a number around 100 should show:
     ```
     T=$(sed 's/\x1b\[[0-9;?]*[a-zA-Z]//g' ~/t.txt | grep -ao 'sk-ant-oat[A-Za-z0-9_-]*' | tail -1); echo ${#T}
     ```
  4. Sign in to GitHub:
     ```
     env -u GITHUB_TOKEN -u GH_TOKEN gh auth login -h github.com -p https -w
     ```
     Type the short code it shows at [github.com/login/device](https://github.com/login/device).
  5. Save the token:
     ```
     printf %s "$T" | env -u GITHUB_TOKEN -u GH_TOKEN gh secret set CLAUDE_CODE_OAUTH_TOKEN -R Simon19921/kitchen-inventory
     ```
  6. Clean up:
     ```
     rm ~/t.txt
     ```
     Then delete the online computer in [your codespaces](https://github.com/codespaces).

  Never send the token in a chat. **You should see:** `CLAUDE_CODE_OAUTH_TOKEN` updated today in
  [the list of secrets](https://github.com/Simon19921/kitchen-inventory/settings/secrets/actions). Pull requests that waited are reviewed within a day.
- [ ] **Android app: signing key** (10 minutes): make the key and add the two GitHub secrets
  (`android/README.md`, "Signing key"). Then tell me: I start the build, which publishes the APK on the repo's
  Releases page with the key's **signing certificate SHA-256** in its notes.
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
- [x] *Optional:* send me one receipt photo with only the item lines (no card number, no name), so the AI
  tests measure receipts too. Done 2026-12-31: a receipt in 3 photos is a golden case in the private repo.

### 7. Once the Android app is out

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

- [ ] **N3. The app restarts its own screen (2026-12-22)** (as you use it)
  If the phone closes the page to free memory (often after the camera), the app should come back by itself
  instead of closing. If the app ever closes suddenly, open it again and tell me: the next opening sends the crash.

### Waiting on others, nothing to do

GitHub Support's answer about the old commits (you sent the form: tell me when they reply), the iPhone
version (M10), YouTube recipes (until that feature leaves preview), and the spring check of the AI models.

---

## Tested automatically: nothing to do

These used to be on your list. Automated tests now check them on every change, with stand-in food, a copy
of the server and a phone-size browser. If one ever surprises you, tell me its number.

| Check | What is tested | Where |
| --- | --- | --- |
| H1, H4 | Joining with a code alone, adding an email, signing out and back in, invitation only | `supabase/tests/guests`, `invitations`; `Guest`, `PhoneChecks1` |
| H2 | Changes reach the other phone in under 2 seconds, nothing lost on the list | `e2e/sync.mjs`; `supabase/tests/live-feed` |
| H3 | Member levels and names | `supabase/tests/rights`; `Rights`, `PhoneChecks1` |
| H5 | A second household, kept apart | `supabase/tests/households`; `Households` |
| H6 | The settings menu and the phone's Back | `Settings`, `PhoneChecks1` |
| H9 | The open app updates itself | `appUpdate` |
| H11 | Food saved this month | `Regulars`; `supabase/tests/outcomes` |
| H13 | The foods behind the money saved and thrown out, and the dates | `MoneySaved` |
| I1, I2, I13 | Estimated dates, categories, folding, renaming, dish names from here | `ItemExpiry`, `RenameCheck`, `FoodNames`, `PhoneChecks1` |
| I3, I4, I7 | Running low, used up, thrown out, clearing a place, Undo, two phones on one food | `Inventory`, `Crisper`, `PhoneChecks1` |
| I5 | Leftovers and their reminder | `Leftovers`; `supabase/tests/alerts` |
| I8, I11, I12 | Opened food, one can opened of several, ½ left, new food on an old date | `Opened`, `ShelfLife`, `Ai` |
| I9, I10 | Expires soon, "oeuf" finds "Œufs" | `Inventory`, `letters` |
| I14, I15 | Undo after removing, the right place, half-typed then Back, the place in a list | `KeepTyped`; `e2e/back.mjs` |
| P7, P8 | Freezing food you already have, leaving a scan and coming back | `Ai`, `ScanKeep` |
| T1, T2, T4 | Eaten, thrown out, bought, a dish eaten out, a part frozen | `Tell`, `PhoneChecks1`; the AI eval |
| R6, R8, R10 | I made it, favorites, editing, meals without a recipe, translating names | `Cooked`, `Saved`, `EditRecipe`, `PhoneChecks2` |
| R18, R20 | Back to the current step, a temperature too low | `CookingMode`, `safeTemp`, `PhoneChecks2` |
| W1, W2, W3 | The week plan, Home, Chef Popote's pick | `WeekPlan`, `ChefPick`, `PhoneChecks2` |
| L4, L5, L6 | Editing with the pencil, a line removed on the other phone, off the list in one tap | `ListEdit`, `ShoppingFixes` |
| $1, $3 | Typed prices, Super C and Metro estimates | `PriceCheck`, `PhoneChecks2` |

App tests are in `apps/web/src/<name>.test.ts(x)`. The AI eval (the real AI on set sentences and recipes) is
run by hand when a prompt changes (`ai/README.md`).

## Already done

The app opens and installs from Chrome, works offline and in French (M0); sign-in with the emailed code and your
household (M1); the Gemini key and the AI tests (M3); the test notification (M4); the repo made public, its old
runs and the `public-repo` and `deploy-check` branches deleted; the new Supabase token.

- [x] **H13. Money saved this month** (owner, 2026-12-22: works)
- [x] **H14. Icon shortcuts** (owner, 2026-12-22: works)

## When something goes wrong

- "The free AI is busy": wait a minute and try again (the free Gemini service has a per-minute limit).
- "Your household has used today's AI requests": the daily limits reset at midnight.
- A screen looks wrong: a screenshot and the check's number (like "R4") are the best report.
