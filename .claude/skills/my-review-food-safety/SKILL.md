---
name: my-review-food-safety
description: Review whether a change can tell someone to eat what they shouldn't. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Food dates and food safety

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

Someone will eat what this app says is still good. A warning too early is a small fault; a date too late is a grave one.

**Where to look first**
- Storage times: `data/foodkeeper/build_shelf_life.py` makes `shelfLife.data.json`, which exists twice (`apps/web/src/lib/`, `supabase/functions/_shared/push/`). Rules of the sources: the `my-food-data` skill.
- From a name to a food: `shelfLife.ts`, `guessCategory.ts`, `anyFood.ts`, `leftovers.ts`, `letters.ts`, and all that asks them "which food is this?".
- What moves a date: opening, freezing, thawing, cooking, adding to what is there, renaming, changing place, a scan, a typed sentence.
- What the AI is told and may answer about safety: `food-safety-prompts.test.ts`, `safeTemp.ts`.

| Line | What to look for |
| --- | --- |
| `later_date` | Any path, old or new, on which a date becomes later than it should, or disappears. |
| `which_food` | A name read as another food: a dish, a brand, a word inside a word, plural, accents, œ and oe, French word order. |
| `state_changes` | Opened, frozen, thawed, cooked, leftovers, moved, topped up: the shortest right time wins, and going back doesn't lengthen it. |
| `storage_times` | Each new or changed time has an official source, the shortest of its range, and the same value in every copy. |
| `warnings` | "Expires", "Maybe gone bad", "Best before passed": the right words for this food, on the screen, in the list and in the alert. |
| `cooking_and_allergies` | Temperatures, thawing, reheating, what the household can't or won't eat, foods for babies. |

**Try real names,** at least fifteen around the change, in both languages, through the code by hand: the food itself, its plural, raw and cooked, with a side ("poulet et
riz", "chili with coleslaw"), a dish that contains it, a brand, its cousin (chicken, turkey, duck; clams, mussels). Write the days each one gets before and after.

**Blocking:** a date, a temperature or a word that would let someone eat unsafe food, even for one rare name; a storage time with no source; a fix to
dates with no test that would fail without it. A date too early: not blocking, unless it is so early that people would stop believing the app.
