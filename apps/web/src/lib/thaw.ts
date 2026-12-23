// What to take out of the freezer for a day's planned meals: Home and the Android app's evening
// alert. The web alert does the same on the server (supabase/functions/_shared/push/thaw.ts),
// whose test runs both over the same cases.
import { PLAN_MEALS, type InventoryItem, type PlannedMeal, type SavedRecipe } from '../services/types'
import { todayIso } from './inventory'
import { frozenIngredients, pastDate, withInventory } from './recipes'

/** The foods in the freezer that the recipes planned on `day` need, and the meals that need
 *  them. Leftovers are cooked the day before, and a meal out has nothing to take out. `today`:
 *  the day the food is taken out. Frozen food past its date that day is left out; food in the
 *  fridge must still be good on `day`, or it is the frozen one that will be used. */
export function thawFor(day: string, plan: PlannedMeal[], saved: SavedRecipe[], all: InventoryItem[], today: string = todayIso()) {
  const items = all.filter((i) => i.status !== 'used_up' && !pastDate(i, i.location === 'freezer' ? today : day))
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
