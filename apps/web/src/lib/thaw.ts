// What to take out of the freezer for a day's planned meals: Home and the Android app's evening
// alert. The web alert does the same on the server (supabase/functions/_shared/push/thaw.ts),
// whose test runs both over the same cases.
import { PLAN_MEALS, type InventoryItem, type PlannedMeal, type SavedRecipe } from '../services/types'
import { todayIso } from './inventory'
import { frozenIngredients, withInventory } from './recipes'

/** The foods in the freezer that the recipes planned on `day` need, and the meals that need
 *  them. Leftovers are cooked the day before, and a meal out has nothing to take out. `today`:
 *  the day the food is taken out, against which food past its date is left out. */
export function thawFor(day: string, plan: PlannedMeal[], saved: SavedRecipe[], all: InventoryItem[], today: string = todayIso()) {
  // Food that is already out of the freezer first: then nothing has to be taken out.
  const frozen = (i: InventoryItem) => Number(i.location === 'freezer')
  const items = all.filter((i) => i.status !== 'used_up').sort((a, b) => frozen(a) - frozen(b))
  const byId = new Map(saved.map((s) => [s.id, s.recipe]))
  const foods = new Set<string>()
  const meals = new Set<string>()
  const planned = plan.filter((p) => p.day === day && !p.restaurant && !p.leftovers).sort((a, b) => PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal))
  for (const p of planned) {
    const recipe = p.savedId === null ? undefined : byId.get(p.savedId)
    if (!recipe) continue
    for (const name of frozenIngredients(withInventory(recipe, items, false, today), items)) {
      foods.add(name)
      meals.add(recipe.title)
    }
  }
  return { foods: [...foods], meals: [...meals] }
}
