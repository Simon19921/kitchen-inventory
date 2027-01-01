# Rounds done

Newest first. One line per round: what was looked at, what was found. Details are in `docs/PROGRESS.md`.

| Date | Kind | Area | Found |
|---|---|---|---|
| 2026-12-30 | In-depth review (owner request) | Rights, leaks, saved data, food dates, households, inventory, photos and typed changes, recipes and the week plan (main dad6ccd) | Raw meat for a dish dated as the cooked dish, croissant jambon fromage six months, pork buns in the pantry, a household left with no owner, a kept recipe deleted by the clean-up, a freezer purchase added to the fridge: fixed, each with a test. Smaller points in BACKLOG |
| 2026-12-23 | Screens and wording | The grocery list in both languages, 320 px and 150% text | Names cut in the Undo bar and Aisle order, a squeezed form, "running out" said only by a color, the focus lost after a regular's form, a slow save closing another regular's form: fixed |
| 2026-12-23 | Deep review | A signal that connects but never answers | Reads could wait for minutes: they end after 30 seconds as "No connection". Saves and sign-in are left alone |
| 2026-12-23 | Second review | What is at home, opened on the shopping list | 7 faults (a load without an answer held up Confirm, two quick taps, another phone's amount written over): fixed, each with a test |
| 2026-12-23 | Deep review | The same food in several places (from the owner's bread report) | 8 cases where only one package counted: 6 fixed, 2 in the backlog. The review of the fix found raw meat given a year ("Poulet pinottes") and an old fault beside it ("Poulet et riz", 180 days): fixed, each with a test |
| 2026-12-23 | Deep review | Prices, receipts, flyers; settings, households, export | 10 faults (an old flyer as a current sale, ground beef's price on a filet, a household left without an owner): fixed, each with a test. No leak |
| 2026-12-23 | New ideas | Dates and the freezer | Three built: "check it" past a best-before date, clearing past food in one pass, the thawing alert. Four reviews found a dangerous first word list, new milk removed by the other phone, an Undo lost with an answer, an alert the next morning: fixed, each with a test |
| 2026-12-23 | Tests | The app broken on purpose in 89 places | 21 breaks went unseen: a test for each. Three tests that could not fail or depended on the time zone: repaired. No fault in the app |
| 2026-12-23 | Upkeep | Packages, alerts, unused code | All up to date, nothing reported; two unused functions removed |
| 2026-12-23 | Second review | The thawed food rule, twice, before going live | The first version gave too many days for food close to its date: rewritten; then 7 rare cases, 6 fixed with tests. An unsteady test hid a real fault: the Android app could miss its ready signal and plan no alerts |
| 2026-12-23 | Deep review | Inventory screen and food dates; households when an answer is lost | A ham and cheese sandwich dated like cheese (six months), fresh pasta a year in the pantry, Undo coming back, a household made twice: fixed, each with a test |
| 2026-12-23 | Use it like a person: first day | Invitation, empty kitchen, first photo, first sentence, look-only member | Ten faults fixed; ideas to fold or hide more wait for the owner |
| 2026-12-23 | Deep review | Photo scanning and its review; Tell the app and cooked dishes | 10 faults (expired cream dated good again, cooked chicken filed in the freezer, a dish taken off twice): fixed, each with a test |
| 2026-12-23 | Use it like a person | Two evenings: cooking, timers, leftovers, opened cans, two phones, another level | Leftovers counted as the raw food, opening one can opened all four, a hidden message, English units: fixed |
| 2026-12-23 | Security and privacy | Database rights, server functions, phone side, Android, changes since 2026-12-21 | No way between households, no leak. Row limits, long messages, a photo button for the wrong level, alerts left after signing out, the eval's key: fixed |
| 2026-12-23 | Deep review | Week plan and saved recipes; list and prices; dates and Android alerts | 13 faults (an opened package dated from today, plain food ticked off by a product containing it, a lost alert): fixed |
| 2026-12-23 | Performance | Recipe cards against a large inventory | The new substitutes took 94 ms a card with 400 foods, about 7 cards a screen: names are now cleaned up once, 4.5 ms |
| 2026-12-23 | Screens and wording | Recipes, inventory, Home, scanning, the list at 150% text | Folded, shortened, whole names; freezer food added too early got its own line: fixed |
| 2026-12-23 | Second review | Substitutes, before going live | 12 findings (dry beans offered as canned, the wrong recipe overwritten): fixed, each with a test |
| 2026-12-23 | Second review | The save logic of the round below | 8 faults, one about food safety (an opened package could get a later date): fixed, each with a test |
| 2026-12-22 | Use it like a person | Every main screen in French, 320 and 360 px, large text | Names cut to a few letters, the Ingredients list wider than the screen, cooking mode's close button out of reach: fixed |
| 2026-12-22 | Deep review | Slow and dropped connections | A photo review could be saved twice, a lost answer deducted twice: fixed |
| 2026-12-22 | Tests, upkeep | Phone checklist, docs, archive | Checklist shortened, more tests automatic, old docs archived |
| 2026-12-21 | Deep review, security | The whole app, A to Z | See `docs/PROGRESS.md` |
