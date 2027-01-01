# Backlog

Ideas on hold and notes for later. An idea is only built when the owner asks. The ones built since are in [`archive/BACKLOG-built.md`](archive/BACKLOG-built.md); checks for the owner are in [`PHONE-TESTS.md`](PHONE-TESTS.md).

## A separate AI quota for each household (owner question 2026-12-17, information for later)

**Question:** add family members as separate households, without them using the owner's AI requests, so each household has its own setup.

**Today:** each household already has its own daily counts (100 photos, 60 typed changes). But the Gemini free quota belongs to one Google project (the owner's key) and is shared by every household: 500 requests a day on each Flash-Lite model (one photo per request), then about 20 a day on each Flash model. The daily counts split that pool fairly; they don't add to it. Everything else (Supabase, Cloudflare, Brevo) has room for dozens of households on the free tiers.

**Options**

| Option | How | Cost | Effort |
| --- | --- | --- | --- |
| A. Keep the shared key (now) | Per-household daily counts | Free | None. Fine for a few households; with many active ones the shared pool runs out by evening |
| B. Each household brings its own free key | In Settings, a household pastes its own Google AI Studio key (about 5 minutes with a Google account). It is stored encrypted on the server (Supabase Vault), never sent back to phones; the functions use that household's key, and the shared key only if it has none | Free for everyone; each household gets the full free quota | Small: one milestone-sized task (Settings screen, encrypted storage, functions pick the key, tests). No change of stack |
| C. Paid AI, paid by the owner or charged to households | Turn on billing on the Google project (with a budget cap) and raise the limits; to charge households, add payments (for example Stripe) | Flash-Lite costs a fraction of a cent per request: a family likely well under 1 USD a month. Paid tier also means Google doesn't use the photos to train | Paying yourself: small. Charging others: large (payments, privacy policy, terms, taxes); it becomes a product (M10 product readiness) |

**Suggestion if it is ever needed:** B. It keeps the app free, gives each household its own limits and its own privacy terms with Google, and fits the current stack. The cost is a few minutes of setup per household, with a guide in the app.

## Publishing in the Google Play and Apple App Store (owner question 2026-12-17, information for later)

**Today:** the app is an installable web app (PWA). On Android it installs from Chrome, updates itself and costs nothing. Store publishing is optional (plan M10). Store rules and prices change often: check them again before starting.

**Google Play (Android)**
- **How:** the Android app built since (`android/`, a WebView around the live site; plan in `docs/PLAN-ANDROID-RELEASE.md`). Before the store, its target must follow Google's yearly minimum (API 36 as of August 2026).
- **Cost:** a Google Play developer account, 25 USD once.
- **Rules to plan for:** new personal developer accounts must run a closed test with a minimum number of testers (12 for 14 days at the time of writing) before going public. Also needed: a privacy policy page, the Data safety form, content rating, store listing in English and French with screenshots, an in-app and web way to delete the account and its data, and a yearly update to the required Android version.
- **Effort:** small (a day or two of work), plus the 14-day test.

**Apple App Store (iPhone)**
- **How:** Apple refuses apps that are only a website in a frame, so the app needs a native wrapper with real phone features: Capacitor (planned in M10) with the native camera and native notifications. Web Push doesn't work inside a wrapped app, so expiry notifications would move to Apple's push service (APNs), sent from the same scheduled function (through Firebase Cloud Messaging, free, or directly).
- **Cost:** Apple Developer Program, 99 USD a year. Builds need macOS: a Mac, or a cloud build service with free minutes (for example Codemagic or GitHub's macOS runners; check their free limits).
- **Rules to plan for:** App Review (can take a few rounds), privacy "nutrition labels", in-app account deletion, a support page, and screenshots for each iPhone size. Email sign-in is fine; "Sign in with Apple" is only required when Google or Facebook sign-in is offered.
- **Effort:** medium (a week or two of work, plus review rounds).

**Both stores**
- **Payments:** if households ever pay for AI (see "A separate AI quota for each household", option C), selling it inside the app must go through Apple's and Google's in-app purchases, which take 15–30%. Bringing your own key (option B) avoids that.
- **Product readiness (M10):** privacy policy, terms of use, a support email, a decision on who may sign up, the Gemini paid tier for a public app (the free tier lets Google use the content and isn't offered in the EU, UK and Switzerland), and the AI and email limits for more users.
- **Updates:** web changes still reach the wrapped apps without review; native changes (plugins, permissions) go through store review each time.

**Total to start:** about 25 USD once (Google) and 99 USD a year (Apple). Everything else can stay on the free tiers for a small number of users.

## Idea: the weekly Fridge rescue (detailed 2026-12-22; the owner chose to leave it as an idea)
- **What:** each Monday, Chef Popote names up to 3 foods to save this week: the ones expiring in the next 7 days, soonest first. The household saves them together: a food counts as saved when it is eaten or moved to the freezer, on any phone. Fewer than 2 candidates: no rescue that week, and nothing is shown.
- **On Home:** the Expiring Soon section becomes the rescue (“2 of 3 saved”, a check on each saved food), so Home gets no new card. Other food expiring soon stays listed under it.
- **At the end:** on Sunday, one line on Home until it is closed: “3 of 3 saved this week. Well done!” or “2 of 3 saved.” Never a scolding, no points, no ranking between members, no streak to lose.
- **Fair play:** used up by mistake and undone, the food goes back on the list. Food past its date is not a rescue: it leaves the list, and throwing it out is never discouraged.
- **Needs:** a small shared table (household, week, the foods and what became of each), because the monthly counts hold no food names and both phones must show the same 3. Rows deleted after 8 weeks. No AI request, no photo, no price.
- **Steps:** (1) the list and the count on Home; (2) after a few weeks, if it is liked: “Cook all 3” (Choose ingredients with them ticked) and a line in Monday's alert, which must not become a second notification.
- **Against it:** it repeats part of what Expiring Soon and This month already say, and a goal can feel like a chore. Off by default or a switch in More → Expiry alerts.

## Before May 7, 2027: Gemini 3.1 Flash-Lite retirement (noted 2026-12-19)

Google lists May 7, 2027 as the earliest shutdown of `gemini-3.1-flash-lite`, the first model for photos and typed changes. The app already falls back to `gemini-3.5-flash-lite` (second in both lists) when a model is gone. Before that date: run the AI eval with 3.5 Flash-Lite first and move it to the top if it scores as well (`docs/SERVICES.md`, "Model retirements").

- **Checked 2026-12-20** (photos, from the cloud session): 3.5 Flash-Lite **81% right but 39% found**, against 85% / 75% for 3.1 Flash-Lite the same day. Google answered busy or timed out 4 times, and one pantry photo failed twice (503). Typed changes are 100% on both (public AI eval, run 50635683215). Not ready to come first for photos; check again in the spring, with the newer models the key lists then.

## Failed AI requests, before a public release

A request the AI fails is given back to the household. Before opening to everyone: count failures per person per day, separately (security round 2026-12-23).

## "Tell the app" opens one package in one step

"I opened a can of beans" still makes two saves (the review remembers a half-done one and finishes it on Confirm). It could use the same database step as the food's page (`open_one`), so leaving the page in between can't leave it half done (evening round 2026-12-23).

## Photo review, small points (2026-12-23)

- The server matched "Poulet" to the one in the freezer and the person renames it "Poulet rôti": the row stays in the freezer, because the place seen in the photo isn't sent. The server could send both.
- An unread groceries photo tried again: the same food as one already on the review is saved as its own item (the total is right, in two entries).
- "Look again" on a photo that was read but gave nothing: a food typed by hand there can come back as a second row.
- A cooked dish taken from two containers, half saved, then the page left: coming back proposes too much off the second one (shown, can be corrected).
- A price from a receipt is kept without the size of the package, so 1 L of milk can look like a better price than 4 L elsewhere. The AI would have to say how many packages a line stands for (a change to the AI's instructions, with the photo eval).

## With the next Android version

- The icon shortcut "Type a change" becomes "Tell the app", like the rest of the app (web list and Android texts together).

## Households and food names, small points (2026-12-23)

- "Jujubes aux fraises" and "Boisson aux fraises" are dated like fresh strawberries (too early, never too late).
- **Two packages of one food, what is left (2026-12-23):** (1) 100 g of ground beef in the fridge and 900 g frozen for a recipe of 900 g: the thaw
  alert says nothing, since some is in the fridge. Needs the amounts in the alert's database function. (2) "1 pack" and "900 g" of the same food:
  "I made it" may pick the pack and leave the amount to type. Small: the person sees and corrects it.
- **"Soup with coleslaw" among the leftovers keeps 7 days, "Soup and coleslaw" 3 (2026-12-24, found by the reviewer on #20).** Too late for the coleslaw, and
  older than that change. Soups keep the owner's week, so the fix has to tell a cold side beside the soup (coleslaw, potato salad, quiche) from what is in it.

## Reduce motion, one home for the rule (2026-12-26, found by the reviewer on #31)

Five places each read the phone's "reduce motion" setting before a smooth scroll, and most turning arrows ignore it. All scrolls are right today. A small function for the scrolls, and the same class on the arrows.

## Saved and thrown out: a very long list (review of pull request 32, 2026-12-25)
After a year or more, "Last 12 months" draws every food at once, which could be slow on an old phone (not measured). If it is, show the first 100 with a **Show more** button.

- **Full-screen card, another version under the same name (2026-12-25, reviewer on #28):** after editing a suggestion and leaving the Recipes tab,
  the card shows the old suggestion again while Edit opens the saved one. The form shows what it will save, so nothing is lost.
- **Full-screen card, a lost answer and the form opened again (2026-12-26, reviewer on #28):** save a suggestion, lose the answer, press Back and
  edit again: the app says the name is taken, by one's own first save. The text stays in the form. Keeping the sent versions with what was typed fixes it.

## Approvals kept when `main` changed meanwhile (2026-12-26, found by the reviewers on #36)

An approval is kept while nothing of its subject changes on the branch (`plan.sh`, now in [claude-tools](https://github.com/Simon19921/claude-tools), like the other scripts of the reviewers). Two rare cases slip through: `main` changes which files go to which reviewer, so a file that a reviewer gets only by the new list is never read for that subject; or the branch merges `main` but keeps its own version of a file that `main` changed, which undoes main's change while the file itself didn't move. The reviewer of right results is always asked again and reads the whole change; since 2026-12-27 it also answers for the owner's rules. Possible fix: don't keep an approval older than the merge that last changed `.github/claude-review.json` or `select.sh`, and also count as moved the files that `main` changed between the two merge bases.

## The hourly retry of reviews, small points (2026-12-26, found by the reviewers on #36)

- `again.sh` waits its full 90 minutes when the review it asked for ends without writing an answer (cancelled, or a post refused). It could look at the run itself, as `waiting()` does.
- Its "just changed" guard reads `updated_at`, which a comment also moves. A comment in the 10 minutes before the hourly run delays by an hour a lost start, or a retry after a usage limit. The newest **Start Claude review** run for that commit would be exact.

## Tests of the shared reviewers before they count (2026-12-27, found by the reviewers on #34)

A push to claude-tools acts here at once, and GitHub runs its tests only after it (a session runs them before: `docs/DECISIONS.md`). A rule on its `main` (no force push, and its tests passed first) would stop a faulty version. It is a GitHub setting, so it is the owner's to make: [the rules of claude-tools](https://github.com/Simon19921/claude-tools/settings/rules). Before proposing it with its steps, check that a session can still push a repair they agreed to.

## The test of the reviewers' list, two more cases (2026-12-27, found by the reviewers on #38)

`my-review-pr/test-list.sh` tries the words of food safety and packages only: add a case for a word of security and of saved data in a file outside their lists. And the script itself calls no reviewer of tests when it changes alone: add its path to that reviewer's files. With the next change to that list: on its own it would call about seven reviewers (`full-review`).

## The settings given to the shared review are checked by nothing (2026-12-27, found by the reviewers on #45)

A misspelled setting in `claude-review.yml`, or one renamed in claude-tools, would stop every review after the merge, and the repair would need the owner. Possible fix: **Check the reviewers** also runs when `.github/workflows/claude-review*.yml` changes, and compares the names under `with:` with those that `review.yml` of claude-tools accepts.

## Cooking temperatures, small points (2027-01-01, found by the reviewers on #57)

- **°F to °C rounds every temperature from 200 °F to the nearest 10** (older rule, 2026-12-19): a syrup at 240 °F shows 120 °C instead of 116. The °C to °F direction now rounds only in a step about an oven; the same rule could apply here.
- **Week plan, Add to list on a planned meal's card** adds its missing items again after "the week's missing items": `addOneMissing` (WeekPlanPage) calls `shopping.add` and not `shopping.addMissing`, which skips lines already to buy in the same amount. Older fault.

## From the review of 2026-12-30, not fixed yet

Small points found by the in-depth review and checked in the code; none loses data without a message first. Check each again before fixing it.

**Food dates (a date later than it should be)**
- Food past its date, frozen unopened (it keeps its old date in the freezer), gets a fresh fridge date when it is thawed: the freezer date can't tell it from food frozen fresh.
- Breast milk ("lait maternel") is read as cow's milk, 7 days; a prepared bottle ("biberon") 7 days. Needs Health Canada's page read before a time is set.
- "Huile aux herbes", "infused oil": 120 to 180 days, past the garlic-in-oil rule. Needs Health Canada's page read too. Homemade mayonnaise keeps the jar's 60 days.
- Cut onions (60 days), cut melon (5 days; FoodKeeper says 2 once cut), "germes de soya" (7 days).
- Plain "riz" put in the fridge keeps the dry rice's 180 days (it is almost always cooked there); FoodKeeper gives dry rice a fridge time of its own, so the table builder refuses the cooked one.
- The cooking-temperature check uses 74 °C for a whole bird, while the AI is told 82 °C; sausages aren't checked (`safeTemp.ts`).
- Quality only: poultry pieces get the whole bird's 365 days frozen; a few times have no source in the builder (surimi, pudding, capers, beef extract, baby cereal).

**Saving**
- Closing the full-screen card while Save is still running: a failed save says nothing and the typed edit isn't kept (`RecipeCard.tsx`, `SavedRecipeEditPage.tsx`).
- On the edit page (not the full-screen card), a recipe removed on the other phone wipes what was typed when Save is pressed.
- Renaming a meal out deletes the old line before adding the new one: on a dropping signal it can be gone on the server.
- "Translate the names" writes over a name the other phone typed meanwhile.

**Inventory and the item form**
- Save after a rename waits for the AI's name check, up to about 2 minutes when the AI is slow.
- The form shows a date that Save won't keep after a rename or a new category (the saved one is the safe one).
- Adding food to the freezer joins a package already past its date without saying so (the photo and typed reviews do say it).

**Photos and Tell the app**
- "Which … do you mean?": a wrong tap can't be undone before Confirm.
- Leaving the page while a sentence is read loses the answer (the typed change is still counted).
- The same product on two receipt lines, kept elsewhere at home, is split in two.
- Past 300 foods, the AI never sees the rest of the inventory (`runtime.ts`). Changing what is sent may count as a change to how photos are read: the owner's choice.

**Recipes**
- The leftovers lunch offers "I made it", which takes the whole recipe off the inventory a second time.

**Households**
- `not_a_member`, `cannot_remove_self` and `invalid_role` show "Something went wrong" (not in `KNOWN_DB_ERRORS`).

