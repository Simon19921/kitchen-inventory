// The week plan's sums: how many portions a planned meal is for, and what the week is missing.
import { PLAN_MEALS, type InventoryItem, type NewShoppingItem, type PlanMeal, type PlannedMeal, type Recipe, type SavedRecipe } from '../services/types'
import { toMetric, type MetricLanguage } from './metric'
import { leftoverServings } from './leftovers'
import { isHoliday } from './occasions'
import { missingForList, withInventory } from './recipes'
import { forHousehold } from './scale'
import { normalizeFoodName } from './shelfLife'
import { isWorkday, nextDays, planWork, quebecDay, type PlanChoice, type PlanWork } from './week'

/** The meal a recipe is planned on unless the person picks: its own, when the week has it. */
export function mealFor(recipe: Recipe): PlanMeal {
  return recipe.mealType === 'breakfast' || recipe.mealType === 'lunch' ? recipe.mealType : 'supper'
}

/** The portions a supper makes on top when the next day's lunch is its leftovers: the number the
 *  week plan generator asks the AI for (planRequest in _shared/recipes/handler.ts). */
export function extraPortions(line: PlannedMeal, plan: PlannedMeal[]): number {
  if (line.leftovers || !line.savedId) return 0
  const next = nextDays(2, new Date(`${line.day}T12:00:00Z`))[1]
  return plan.some((p) => p.leftovers && p.savedId === line.savedId && p.day === next) ? 2 : 0
}

/** The leftovers lunch this supper made (the next day's): it leaves the plan with it. A day has
 *  a recipe once per meal, so no other supper can feed that lunch. */
export function fedLunches(line: PlannedMeal, plan: PlannedMeal[]): PlannedMeal[] {
  if (line.meal !== 'supper' || line.leftovers || !line.savedId) return []
  const next = nextDays(2, new Date(`${line.day}T12:00:00Z`))[1]
  return plan.filter((p) => p.leftovers && p.savedId === line.savedId && p.day === next)
}

/**
 * planWork with Québec's statutory holidays as days off: no leftovers lunch or no-cooking lunch
 * is planned for work that day. A chosen lunch is then asked like a weekend one.
 */
export function planAroundHolidays(choice: PlanChoice, planned: { day: string; meal: PlanMeal }[]): PlanWork {
  const work = planWork(choice, planned)
  const leftovers = work.leftovers.filter((l) => !isHoliday(l.lunch))
  const dropped = choice.meals.includes('lunch') ? work.leftovers.map((l) => l.lunch).filter((d) => isHoliday(d) && choice.days.includes(d)) : []
  const lunches = [...work.requests.filter((r) => r.meal === 'lunch').flatMap((r) => r.days), ...dropped].sort()
  const atWork = (d: string) => choice.noCookLunches === true && isWorkday(d) && !isHoliday(d)
  const lunchRequests: PlanWork['requests'] = [
    { meal: 'lunch' as const, days: lunches.filter(atWork), noCook: true },
    { meal: 'lunch' as const, days: lunches.filter((d) => !atWork(d)) },
  ].filter((r) => r.days.length > 0)
  const requests = PLAN_MEALS.flatMap((meal) => (meal === 'lunch' ? lunchRequests : work.requests.filter((r) => r.meal === meal)))
  return { requests, leftovers }
}

/** The longest quantity a shopping list line holds (the database's check). */
const QUANTITY_MAX = 40

/** "200 g + 1 cup"; what does not fit is shown as "…" rather than cut mid-amount. */
function joinAmounts(amounts: string[]): string | null {
  if (amounts.length === 0) return null
  const all = amounts.join(' + ')
  if (all.length <= QUANTITY_MAX) return all
  let fit = ''
  for (const a of amounts) {
    const longer = fit ? `${fit} + ${a}` : a
    if (longer.length > QUANTITY_MAX - 3) break
    fit = longer
  }
  return fit ? `${fit} +…` : `${amounts[0].slice(0, QUANTITY_MAX - 1)}…`
}

/**
 * Everything the upcoming meals are missing, each food once (by name), its amounts side by side.
 * `metric`: the language to show metric amounts in, or null to leave them as written.
 */
export function weekMissing(
  upcoming: PlannedMeal[],
  byId: Map<string, SavedRecipe>,
  items: InventoryItem[],
  usual: number | null | undefined,
  metric: MetricLanguage | null,
  today: string,
): NewShoppingItem[] {
  const foods = new Map<string, { line: NewShoppingItem; amounts: string[] }>()
  for (const p of upcoming) {
    // Leftovers need nothing more: their supper counted already. A meal out needs nothing.
    if (p.leftovers || !p.savedId) continue
    const s = byId.get(p.savedId)
    if (!s) continue
    // Cooked already today: nothing left to buy for today's meal.
    if (p.day === today && s.lastCookedAt && quebecDay(new Date(s.lastCookedAt)) === today) continue
    // As the card does: converted first, then scaled.
    const written = metric ? toMetric(s.recipe, metric) : s.recipe
    // Never more servings than the leftovers it uses make, as on the card (owner report 2026-12-31).
    const most = leftoverServings(withInventory(written, items), items)
    const wanted = usual && usual + extraPortions(p, upcoming)
    const recipe = forHousehold(written, most === null ? wanted : Math.min(wanted || written.servings, most))
    for (const line of missingForList(withInventory(recipe, items))) {
      const key = normalizeFoodName(line.name)
      const food = foods.get(key) ?? { line, amounts: [] }
      if (line.quantity) food.amounts.push(line.quantity)
      foods.set(key, food)
    }
  }
  return [...foods.values()].map(({ line, amounts }) => ({ ...line, quantity: joinAmounts(amounts) }))
}
