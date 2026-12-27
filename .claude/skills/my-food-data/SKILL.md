---
name: my-food-data
description: Add or correct what this app knows about a food - how long it keeps (closed, opened, frozen), its category, its aisle, its picture, its names in French and English. Use when a food gets the wrong date, category, aisle or picture, when a food is missing, or when adding an official storage time.
---

# What the app knows about a food

| What | Where |
|---|---|
| Storage times, names, categories | `data/foodkeeper/build_shelf_life.py`, which writes `apps/web/src/lib/shelfLife.data.json` (**never edit the JSON**) |
| Matching a name to a food | `apps/web/src/lib/shelfLife.ts` (`normalizeFoodName`), `guessCategory.ts` |
| Aisle on the shopping list | `apps/web/src/lib/aisles.ts` |
| Picture | `apps/web/src/lib/foodPictures.ts` |
| "Any milk", "any meat" | `apps/web/src/lib/anyFood.ts` |
| Safe cooking temperatures | `apps/web/src/lib/safeTemp.ts` |

## Storage times

- **Source, in this order:** Health Canada for raw meat, fish and leftovers; Québec's Thermoguide
  (MAPAQ) where the owner chose it (yogurt, kefir) or the others are silent; USDA FoodKeeper for the
  rest. Read the page with the `my:source-reader` agent (without the plugin **my**: `plugins/my/agents/source-reader.md` in [claude-tools](https://github.com/Simon19921/claude-tools), followed by a general helper), told these sources and this order (two official pages that disagree: both are reported); never use a time from memory or a blog.
- **Always the shortest time of a range.** A warning too early is better than one too late.
- Write the source and the date read in the script, and the choice in `docs/DECISIONS.md`.

## Steps

1. **Before:** list what the app says today for the food and its neighbours (a throwaway
   `apps/web/src/zz.test.ts` that prints name → category, days, aisle, picture; delete it after).
2. Edit the script, then `python3 data/foodkeeper/build_shelf_life.py`.
3. **After:** print the same list again and compare. Only what you meant to change should change.
4. Add the names to the tests (`ShelfLife.test.ts`, `Opened.test.tsx`, or the aisle and picture tests).

## What went wrong before

- `duplicate name`: the build stops when two foods share a name. Give it to one of them.
- **A short name inside a longer one:** pâté and pâtes, "pois" in "poisson", "riz" in "chorizo". Try
  the plural, no accents, œ and oe, and the French word order ("lait de coco", "beurre d’arachide").
- **A brand or a dish** is not its first word: "soupe au poulet" is not raw chicken.
- Dry or canned food belongs in the pantry; the same food opened belongs in the fridge.
