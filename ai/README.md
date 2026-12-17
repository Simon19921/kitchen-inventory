# AI eval

Checks the M3 "Done when" on the real Gemini models, with the same prompts and clean-up
as the Edge Functions (`supabase/functions/_shared/ai/`).

| Test | Pass mark | Data |
|---|---|---|
| Typed updates (English and French) | at least 9 of 10 sentences give the right proposed changes | `text-cases.json` |
| Photos | at least 80% of items correct or flagged with a question | `golden/cases.json` and the photos in `golden/` |

"Nothing is saved without confirmation" is checked by the app tests (`apps/web/src/Ai.test.tsx`).

## Run it

GitHub → **Actions** → **AI eval** → **Run workflow**. The report is on the run's Summary page.
It also runs by itself when a file here or a prompt changes. It needs the `GEMINI_API_KEY`
repository secret; without it the run is skipped. The report starts with the model IDs the
key can use, to keep the defaults in `supabase/functions/_shared/ai/gemini.ts` current.

Two run options help compare settings: **one photo per request** (more requests, each photo
on its own) and **high resolution** (the app reads photos at medium resolution).

Locally (uses your own key and its free quota): `GEMINI_API_KEY=… npm run ai:eval -- --only text`.

## Scoring

- **Typed update**: passes when every expected change is proposed (action, item, place,
  amount) and nothing else. An ambiguous sentence ("the chicken" when there are two) must ask
  between exactly those items.
- **Photo item**: correct when it names a food in the expected list (accents, case and plural
  ignored), flagged when it does not but the app asks a question about it, wrong otherwise.
  Expected food that nothing names is missed. Score = (correct + flagged) / (proposed + missed).
  Items are paired with the expected food they fit best, so a broad word ("nut") cannot take
  the place of a better pair. The report also gives **Right** (share of proposed items that
  are correct or flagged) and **Found** (share of the expected food named or asked about).

## Golden photos

Photos show food only (no people, no papers with names). They are stored the way the app
sends them: at most 1280 px on the long side, JPEG quality 80, with all metadata (including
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
