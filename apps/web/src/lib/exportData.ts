// M9: Export data (JSON). A copy of everything the household has in the app, made on the phone
// and saved as a file: a safeguard, since the free database plan has no backups we can count on.
import type { MyHousehold, Services } from '../services/types'
import { readCache } from './cache'

export const EXPORT_VERSION = 1

/** Everything of the household, read from the server, plus the prices typed on this phone. */
export async function buildExport(services: Services, mine: Pick<MyHousehold, 'household' | 'members'>, now = new Date()) {
  const id = mine.household.id
  const [inventory, shoppingList, regulars, thisMonth, savedRecipes, hiddenRecipes, recipeSites, stores, plan] = await Promise.all([
    services.inventory.list(id),
    services.shopping.list(id),
    services.shopping.regulars(id),
    services.inventory.outcomes(id),
    services.recipes.saved(id),
    services.recipes.hidden(id),
    services.recipes.sites(id),
    services.stores.list(id),
    services.recipes.plan(id),
  ])
  const titles = new Map(savedRecipes.map((s) => [s.id, s.recipe.title]))
  return {
    app: 'Kitchen Inventory',
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    household: {
      name: mine.household.name,
      dietaryPreference: mine.household.dietaryPreference,
      language: mine.household.language,
      defaultServings: mine.household.defaultServings ?? null,
    },
    // Names and roles only: no emails or account ids.
    members: mine.members.map((m) => ({ name: m.displayName, role: m.role })),
    inventory: inventory.map((item) => {
      const copy: Partial<typeof item> = { ...item }
      delete copy.householdId
      return copy
    }),
    shoppingList,
    regulars: regulars.map(({ name, quantity }) => ({ name, quantity })),
    thisMonth,
    savedRecipes,
    hiddenRecipes,
    weekPlan: plan.map((p) => ({ day: p.day, recipe: titles.get(p.savedId) ?? null })),
    recipeSites,
    stores,
    pricesOnThisPhone: readCache(`prices:${id}`) ?? {},
  }
}

/** "kitchen-inventory-2026-12-18.json" */
export const exportFileName = (now = new Date()) => `kitchen-inventory-${now.toISOString().slice(0, 10)}.json`

/** Saves the file through the browser (the phone's Downloads, or the share sheet on some phones). */
export function downloadJson(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
