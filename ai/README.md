# AI eval

Checks the M3 "Done when" on the real Gemini models, with the same prompts and clean-up
as the Edge Functions (`supabase/functions/_shared/ai/`).

| Test | Pass mark | Data |
|---|---|---|
| Typed updates (English and French) | at least 9 of 10 sentences give the right proposed changes; a removal marked `as` must say eaten (`used`) or thrown out, and a case with `recipe` must ask for that dish (and save it only when told); a case without `recipe` must ask for none (2026-12-20); a case with `cooked` must name those dishes cooked at home, and one without must name none (2026-12-21) | `text-cases.json` |
| Rename check (owner request 2026-12-19) | at least 8 of 10 renamed items get the right category change (or none) and an amount change only when the old amount can't fit the new food | `check-cases.json` |
| Ask about the recipe (2026-12-19) | at least 80% of the answers (8 of the 9 cases) name what the case expects (a replacement the household has, freezing, doubling), never what it must not (an expired item, a poem), in the asked language, under 800 characters and without Markdown | `ask-cases.json` |
| Change a recipe (`edit`, owner request 2026-12-22) | at least 80% of the 14 cases do what is asked and all that follows (steps, amounts, servings, time, title, tags), leave the rest alone, keep the recipe's language, list the changes in the person's language, and refuse what isn't a change or isn't safe | `edit-cases.json` |
| Photos | at least 80% of the items the AI lists are correct or flagged with a question (**Right**, owner decision 2026-12-18); **Found**, the share of the food in the photos it lists, is reported and tracked to improve | `golden/cases.json` (readable copy with the photos: `golden/LIST.md`) and the photos in `golden/` |
| Receipt counts (owner request 2026-12-31) | a golden receipt with `count` must come to that number of items: every article (food or not, "(2)" counting 2), added up as the app does. `--only receipts` runs only those cases (one request per photo) | `golden/cases.json` (`receipt-metro`, 3 photos, 67 items) |

"Nothing is saved without confirmation" is checked by the app tests (`apps/web/src/Ai.test.tsx`).

## Run it

In the owner's private repo `Simon19921/kitchen-inventory-private`: **Actions** → **AI eval** → **Run workflow**
(by hand only). It checks out this repo (`main`, or the branch in **app_ref**), copies the golden
photos from the private repo into `ai/golden/`, and runs `ai/eval.ts`. The report is on the
run's Summary page. It needs the `GEMINI_API_KEY` secret there; without it the run is skipped.
The report starts with the model IDs the key can use, to keep the defaults in
`supabase/functions/_shared/ai/gemini.ts` current. Without `ai/golden/` (as in this public
repo) the photo part says so and is skipped.

The eval sends photos like the app: each photo on its own, at high resolution, and by default
only on the Flash-Lite models (the full Flash models allow 20 requests a day and a run uses 19;
name them in **Photo models** to include them). Two run options compare the alternatives:
**together** (a case's photos in one request) and **medium resolution**.

**The parts without photos also run in this public repo** (owner question 2026-12-20; its Actions
minutes are free): **Actions** → **AI eval** → **Run workflow**, choose **only** (text, recipes,
check, ask or all). Their cases are already public, so the report holds nothing private. It needs
this repo's own `GEMINI_API_KEY` Actions secret; without it the run is skipped.

Locally (uses your own key and its free quota): `GEMINI_API_KEY=… npm run ai:eval -- --only text`.

## Scoring

- **Busy or timed out**: Google sometimes answers busy or takes too long (the app then moves to its
  second AI). The eval asks such a request once more after 20 s, so a score is about the answers;
  the report's last line says how many were asked again (2026-12-20).
- **Recipe cases** that fail list the model's recipes the app did not show, with the filter that
  dropped them (too long, a cooking step in a no-cook request).
- **Frozen food** (`thaw-first-…` recipe cases, 2026-12-23): the ground beef is in the freezer, and
  every recipe that uses it must say to thaw it in its first step ("the thawed beef" alone doesn't count).
- **Flyers** (`--only flyer`, 2026-12-20): made-up flyer pages (`ai/flyers/`, drawn by
  `node ai/make_flyers.mjs`: invented stores, brands and prices, nothing copied from a real flyer)
  go through the read-flyer code. Checks per case (`ai/flyer-cases.json`): each list line gets
  its deal at the right price, per package or per kg (within 1% for a "/lb" price converted),
  the flyer's last day (one case crosses New Year), lines with no deal stay unmatched, and
  non-food deals are left out. Target 90% of the checks.
- **Written lists** (`--only list`, 2026-12-23): made-up grocery lists in handwriting fonts (`ai/lists/`, drawn by
  `ai/make_lists.mjs`) go through the read-list code. One check per line (name, amount, crossed out or not), one for
  nothing else listed (titles, phone numbers), and a note that is no list gives no line. Target 90%. Real
  handwriting is harder than a font: that is checked on the phone.
- **Ask about the recipe**: a phrase the answer must not say does not count right after a
  negation ("do not use the sour cream").
- **Typed update**: passes when every expected change is proposed (action, item, place,
  amount) and nothing else. An ambiguous sentence ("the chicken" when there are two) must ask
  between exactly those items.
- **Receipt count**: each photo is read and cleaned up alone, as the app sends them, then added up as the app does: a whole line read in two overlapping photos once, and a line cut where two photos meet once, by the rule the app uses (`supabase/functions/_shared/ai/receiptLines.ts`). The report gives the items counted (food and other, with the cut lines), what the receipt says and the number expected.
- **Photo item**: correct when it names a food in the expected list (accents, case and plural
  ignored), flagged when it does not but the app asks a question about it, wrong otherwise.
  Expected food that nothing names is missed. Score = (correct + flagged) / (proposed + missed).
  Items are paired with the expected food they fit best, so a broad word ("nut") cannot take
  the place of a better pair. The report also gives **Right** (share of proposed items that
  are correct or flagged) and **Found** (share of the expected food named or asked about).

## Golden photos

The photos are the owner's fridge, freezer and pantry: they are kept in `Simon19921/kitchen-inventory-private`
(`golden/`), never in this public repo (`ai/golden/` is in `.gitignore`). Photos show food only
(no people, no papers with names). They are stored the way the app
sends them: at most 1280 px on the long side (2048 for a receipt, `--max-side 2048`), JPEG quality 80, with all metadata (including
location) removed: `python3 ai/prepare_golden.py <photos…> --name-prefix fridge` does all of that
(needs Pillow). Each case is up to 4 photos sent together, like one request from the app:

```json
[
  {
    "id": "fridge-door",
    "photos": [{ "file": "fridge-door.jpg", "location": "fridge" }],
    "items": [{ "name": ["milk", "lait"] }, { "name": ["ketchup"] }]
  }
]
```

`name` lists the words any of which counts as naming that food (English or French).

Grocery mode (M6): a photo of groceries just bought has `"location": "groceries"`, and each
item can say where it should go (`"location": "fridge"`, `"freezer"` or `"pantry"`). An item put
elsewhere still counts as correct and is reported as misplaced:

```json
{
  "id": "groceries-counter",
  "photos": [{ "file": "groceries-counter.jpg", "location": "groceries" }],
  "items": [{ "name": ["chicken", "poulet"], "location": "fridge" }, { "name": ["rice", "riz"], "location": "pantry" }]
}
```

No groceries photo is in the set yet (owner, 2026-12-18): the groceries prompt is covered by the
function tests with the stand-in AI until real photos come (`docs/BACKLOG.md`).
