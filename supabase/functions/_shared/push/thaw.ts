// What to take out of the freezer for tomorrow's planned meals: the server's copy of thawFor in
// apps/web/src/lib/thaw.ts, which Home and the Android app use, so that the alert says the same
// foods. thaw.test.ts runs both over the same cases.
import { matching, pastDate, bestFirst, type InventoryItem } from './app-copy.ts'

export type ThawItem = InventoryItem
export type ThawIngredient = { name: string; status: string | null; itemId: string | null }
export type ThawMeal = { meal: string; title: string; ingredients: ThawIngredient[] }
/** One household as due_thaw_reminders() returns it. household: its name, for a person in several. */
export type ThawHousehold = { household: string | null; meals: ThawMeal[]; items: ThawItem[] }

/** Far above any kitchen. A household filled on purpose must not take the time of everyone else's alerts. */
const MOST_FOODS = 1000

const MEALS = ['breakfast', 'lunch', 'supper']

/** The foods in the freezer that these meals, tomorrow's, need, and the meals that need them. `today`:
 *  the person's day. Frozen food past its date that day is left out; food in the fridge must still
 *  be good tomorrow, or it is the frozen one that will be used. */
export function thawFoods({ meals, items }: Pick<ThawHousehold, 'meals' | 'items'>, today: string): { foods: string[]; meals: string[] } {
  if (items.length > MOST_FOODS) return { foods: [], meals: [] }
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  // Food that is already out of the freezer first: then nothing has to be taken out.
  const fresh = bestFirst(items.filter((i) => !pastDate(i, i.location === 'freezer' ? today : tomorrow)), today)
  const byId = new Map(fresh.map((i) => [i.id, i]))
  const foods = new Set<string>()
  const needing = new Set<string>()
  // Breakfast, lunch, supper; within one, as planned (the sort keeps that order).
  for (const m of [...meals].sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal))) {
    for (const g of m.ingredients) {
      if (g.status === 'staple') continue
      const item = (g.itemId ? byId.get(g.itemId) : undefined) ?? matching(g.name, fresh, today)
      if (item?.location !== 'freezer') continue
      foods.add(g.name)
      needing.add(m.title)
    }
  }
  return { foods: [...foods], meals: [...needing] }
}
