# Handoff: where things stand and what is left

Written 2026-12-23 for a new session. Everything here was true on that day: check the state of GitHub first.
When an item is done, delete its line here and record the work in `docs/PROGRESS.md`, as usual.

## Start here

1. Read `CLAUDE.md`, then `docs/SPEC.md`. The `status` skill says how to find out where things stand.
2. **Working alone is off.** The owner turned `keep-improving` off on 2026-12-23, and its hourly task ("Resume app
   work every hour") is disabled. Only the owner turns it back on. Until then, do what they ask and nothing more.
3. **Merging:** the owner's go-ahead of 2026-12-23 ("Yes, everything": app and database, once every check passes)
   holds until they say stop. A larger new feature, or a change to how photos are read, waits on its branch for their yes.
4. **After each merge that changes code**, remind the owner to look at the
   [code scan](https://github.com/Simon19921/kitchen-inventory/security/code-scanning). Sessions can't read its
   results. Four known ones can be dismissed as "False positive"; for anything else, ask for a screenshot.

**Live app:** everything on `main` is live, up to "saved recipes and the week plan try again by themselves"
(f98cf7b). All its checks passed.

## 1. Unfinished: a lighter grocery list

Branch `list-lighter`, one commit, not merged. It comes from a look at the list in French, at 320 px and at 360 px
with 150% text. Nothing is removed from the screen, only moved, folded or shortened.

**In the branch:**
- Whole names in the Undo bar (up to 3 lines, buttons underneath if needed), on **Aisle order** (rows of equal height,
  because dragging counts on it) and in the suggestion bubbles. A recipe's name under a line takes up to 2 lines.
- The line's edit form wraps, so the name box is no longer a few letters wide with large text.
- The **Aisle order** link is under the aisles, so the list starts higher.
- Regulars: "Running out" / "À racheter" in words before the amount at home (it was only amber, like a date warning);
  all the names the button will add; a shorter introduction; closing a regular's form gives the focus back, and Escape closes it.

**Left to do:**
- [ ] Fix the one failing test: `apps/web/src/AtHome.test.tsx`, "the open list says what is at home of each", expects
  "At home: 1 L" and now gets "Running out · At home: 1 L". Everything else passed (database and browser checks too).
- [ ] Add tests: the focus after closing a regular's form (Cancel, Save, Remove, Escape), and the wording above.
- [ ] Look at it in the running app, both languages, 320 px and large text; drag a row on **Aisle order**.
- [ ] Decide on one point left out: with the regulars open, the "Add the … running out" button is below all of them.
- [ ] Notes in `docs/PROGRESS.md` and a line in `.claude/skills/keep-improving/ROUNDS.md`, then merge (`ship` skill).

Left alone on purpose: "You have some" and "At home" stay two wordings, each reads well where it is.

## 2. Waiting for the owner's choice

Asked on 2026-12-23, no answer yet. Don't build them before a yes.

| Idea | What it gives | Size |
| --- | --- | --- |
| **Thaw alert, not enough fresh meat** (recommended) | 100 g in the fridge and 900 g frozen for a 900 g recipe: the alert says nothing today | Medium: amounts in the alert's database function |
| **Weighed pack first** | "I made it" may pick "1 pack" over "900 g", and the amount has to be typed | Small |
| **Unread groceries photo tried again** | The same food shows as two entries (the total is right) | Small |

Never asked, from the "first day in the app" round (move or fold, nothing removed without a yes): the alerts row on Home, the
two examples on the typed page, "What was found in each photo" below the list, member levels described twice, hiding
**Regulars** while the list is empty, **Usual portions** higher in the settings, **Recipe sites** folded.

## 3. Only the owner can do

The full list, with steps, is [`PHONE-TESTS.md`](PHONE-TESTS.md). The ones with a date or that block something:

- [ ] **Before January 2027:** the Android signing key, then Google's free registration (part 6). Once the two secrets
  are in, a session starts the build: `gh workflow run android.yml --ref main`.
- [ ] **After January 1:** the private repo's secrets, so the weekly backup and the error log summary run again.
- [ ] Delete the three unused secrets of the public repo (part 6).
- [ ] **GitHub Support:** tell the session when they answer about the old commits. It then checks that the addresses in
  the owner's request no longer open. Never write those addresses in this public repo.
- [ ] Look at the dates of ground meat ("steak haché") and of dishes typed by hand ("Poulet et riz") already in the
  inventory: the rules were corrected, but dates already set don't change by themselves.
- [ ] Try the evening thaw alert (R22) and **Counts only as …** on the grocery list.
- [ ] Old branches: Actions → **Clean up old branches** (sessions are refused; don't work around it). It also deletes
  `photo-alternatives`, measured and not chosen. `cloudflare-build-fix` is a trial that went back to
  older packages: never merge it.

## 4. Tied to a date

- **From January 1, 2027** (the private repo's free minutes come back): run the photo eval there. Compare with
  the last score, 2026-12-23: 90% right and 77% found, 84% found with a second look (`docs/DECISIONS.md`). Changes to photo reading are on hold until then.
- **Spring 2027, before May 7:** the first photo model may be retired. See "Gemini 3.1 Flash-Lite" in
  [`BACKLOG.md`](BACKLOG.md).
- **When Google takes YouTube links out of preview:** recipes from a video ([`PLANS-M10.md`](PLANS-M10.md), 6d). The owner said to wait.
- **iPhone:** a 20-minute check with the phone in hand ([`PLANS-M10.md`](PLANS-M10.md), 1).

## 5. Small faults and ideas noted, not started

Noted during reviews. Check each one in the code before fixing it: some may have changed since. More of them, with
details, are in [`BACKLOG.md`](BACKLOG.md); ideas there are built only when the owner asks.

**Recipes and cooking**
- A replaced ingredient loses its swap button until "Back to the original".
- "2 garlic cloves" against a Garlic item counted as 1.
- The timer note in cooking mode is tall at 150% text; the timer bar's height is measured only when the number of timers changes.
- No AI test checks that a recipe with frozen food starts by thawing it.

**Food names and dates**
- "Onion rings" dated as onions; frozen yogurt ("Yogourt glacé") as yogurt; "Pains briochés burger au beurre" read as
  butter; "Bacon ranch dressing" as meat (too early, never too late).
- Turkey and lamb burgers keep 2 to 3 days: compare with ground meat's 1 day.
- Searching "berries" doesn't find "Strawberry". On the list, a French name doesn't find a food that has only an English name.
- Online prices: "Petit lait" and "jaune d'oeuf" match the wrong product.

**Two phones, and rare cases**
- The form of a regular is rebuilt if the other phone moves that regular while it is open.
- "Milk: used it all" can come back if the inventory is opened while Home's Undo is saving (harmless).
- A household with more than 1,000 rows: a food can be skipped if the list changes while its pages are read.
- No test for a merged amount losing its "estimated" mark.
- Very old browsers: `Intl.ListFormat` has no fallback.

**Upkeep**
- Used only by tests: `leftAfter`, `photoOperations`, `textOperations`.
- README's "Waiting on the owner" sends the GitHub Support line to "On a computer"; it is under "Waiting on others".
- Before turning Google Search back on: the web search limits must not come from the caller (`docs/DECISIONS.md`, `use_web_search`).
- Before the Play Store: Android target 36.

## 6. Larger, only if the owner decides

- **Fridge rescue** (weekly, on Home), **one AI quota per household**, **the app stores**: [`BACKLOG.md`](BACKLOG.md).
- **AI on the PC**, **"Send to Kitchen" for computers**: [`PLANS-M10.md`](PLANS-M10.md).
- **Opening the app to everyone**: the open decisions are in [`PLAN-PUBLIC.md`](PLAN-PUBLIC.md), section 13.

## 7. Already refused or settled: don't propose again

- Flipp and Apify, sharing a flyer screenshot, an email inbox for flyers, 80 recipes, allergies, an email digest,
  CodeRabbit (for now), a cap on requests.
- "Plan, Save and units under More" on recipes; folding **Your households** and **Share the app**.
- Kept as they are: the pencil and the one-tap bin on the list, the AI's certainty % on every food in the review, Chef Popote's tip,
  the "ask for a change" box, leftovers 7 days in the fridge.
- The Android app stays private and free. Everything stays free.

**Limits accepted:** a renamed food counts again after "Counts only as …"; that choice reaches the other phone when it
comes back to the list; in the Android app, the thaw alert covers only the open household.

## 8. Good to know

- The hosted database can't be reached from a session: test on the local stack (`local-stack` skill). Cloudflare builds of
  side branches usually fail; only `main`'s counts.
- A migration the app depends on goes live first, in its own merge.
- After a merge, wait for `main`'s checks before pushing notes: a newer push cancels the older run.
