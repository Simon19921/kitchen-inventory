// Chef Popote's pick of the day (owner request 2026-12-22): one recipe out of the suggestions the
// household already has for today. Choosing it is plain code: no AI request.
import type { InventoryItem, Recipe } from '../services/types'
import { daysUntil, EXPIRING_SOON_DAYS } from './inventory'
import { missingCount, titleKey, withInventory } from './recipes'

export type ChefPick = {
  recipe: Recipe
  /** The food it uses that expires soonest (today or in the next few days), if any. */
  uses: { name: string; daysLeft: number } | null
  missing: number
}

/**
 * The lunch or supper that uses the food expiring soonest, then the most food expiring soon, then
 * the fewest things to buy. Food past its date never counts: a recipe is not a reason to eat it.
 */
export function chefPick(recipes: readonly Recipe[], items: readonly InventoryItem[], today = new Date()): ChefPick | null {
  const inventory = items.filter((i) => i.status !== 'used_up')
  const byId = new Map(inventory.map((i) => [i.id, i]))
  const ranked = recipes
    .filter((r) => r.mealType === 'supper' || r.mealType === 'lunch')
    .map((r) => {
      const recipe = withInventory(r, inventory)
      const have = recipe.ingredients.filter((g) => g.status === 'have')
      const soon = [...new Set(have.map((g) => g.itemId))]
        .flatMap((id) => {
          const item = id ? byId.get(id) : undefined
          return item?.expiresOn ? [{ name: item.name, daysLeft: daysUntil(item.expiresOn, today) }] : []
        })
        .filter((f) => f.daysLeft >= 0 && f.daysLeft <= EXPIRING_SOON_DAYS)
        .sort((a, b) => a.daysLeft - b.daysLeft)
      return { recipe, have: have.length, soon, missing: missingCount(recipe) }
    })
    .filter((x) => x.have > 0)
    .sort(
      (a, b) =>
        (a.soon[0]?.daysLeft ?? EXPIRING_SOON_DAYS + 1) - (b.soon[0]?.daysLeft ?? EXPIRING_SOON_DAYS + 1) ||
        b.soon.length - a.soon.length ||
        a.missing - b.missing,
    )
  const best = ranked[0]
  return best ? { recipe: best.recipe, uses: best.soon[0] ?? null, missing: best.missing } : null
}

/** The diet as it appears in a kept answer's key: the same as dietHash in
 *  supabase/functions/_shared/recipes/handler.ts. */
export function dietHash(diet: string): string {
  let h = 0x811c9dc5
  for (const c of diet.trim()) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** The foods the household doesn't like in a kept answer's key: the same as dislikesHash there. */
export const dislikesHash = (foods: string[]): string => dietHash(foods.map(titleKey).sort().join('|'))

/** Whether a kept answer was made for the household's diet and disliked foods as they are now
 *  (none: not in the key). */
export function keptForDiet(cacheKey: string, diet: string | null | undefined, disliked: string[] = []): boolean {
  if (/:no-([0-9a-f]{8})/.exec(cacheKey)?.[1] !== (disliked.length ? dislikesHash(disliked) : undefined)) return false
  const mark = /:diet-([0-9a-f]{8})/.exec(cacheKey)?.[1]
  return mark === (diet?.trim() ? dietHash(diet) : undefined)
}
