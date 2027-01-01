// M9: Export data (JSON). A copy of everything the household has in the app, made on the phone
// and saved as a file: a safeguard, since the free database plan has no backups we can count on.
import type { MyHousehold, Services } from '../services/types'
import { readCache } from './cache'

export const EXPORT_VERSION = 1

/** Everything of the household, read from the server, plus the prices typed on this phone. */
export async function buildExport(services: Services, mine: Pick<MyHousehold, 'household' | 'members'>, now = new Date()) {
  const id = mine.household.id
  const [inventory, shoppingList, regulars, thisMonth, foodByMonth, savedRecipes, hiddenRecipes, recipeSites, stores, plan, aisleOrder, disliked, exact] = await Promise.all([
    services.inventory.list(id),
    services.shopping.list(id),
    services.shopping.regulars(id),
    services.inventory.outcomes(id),
    services.inventory.monthlyOutcomes(id),
    services.recipes.saved(id),
    services.recipes.hidden(id),
    services.recipes.sites(id),
    services.stores.list(id),
    services.recipes.plan(id),
    services.shopping.aisleOrder(id),
    services.recipes.disliked(id),
    services.shopping.exactFoods(id),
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
      dislikedFoods: disliked.map((d) => d.name),
    },
    // Names and roles only: no emails or account ids.
    members: mine.members.map((m) => ({ name: m.displayName, role: m.role })),
    inventory: inventory.map((item) => {
      const copy: Partial<typeof item> = { ...item }
      delete copy.householdId
      return copy
    }),
    shoppingList,
    regulars: regulars.map(({ name, quantity, aisle }) => ({ name, quantity, ...(aisle ? { aisle } : {}) })),
    aisleOrder,
    countedOnlyByTheirName: exact.map((e) => e.name),
    thisMonth,
    foodByMonth,
    savedRecipes,
    hiddenRecipes,
    weekPlan: plan.map((p) => ({ day: p.day, meal: p.meal, recipe: p.savedId ? (titles.get(p.savedId) ?? null) : null, ...(p.restaurant ? { restaurant: p.name ?? true } : {}), ...(p.leftovers ? { leftovers: true } : {}) })),
    recipeSites,
    stores,
    pricesOnThisPhone: readCache(`prices:${id}`) ?? {},
    priceHistoryOnThisPhone: readCache(`pricehist:${id}`) ?? {},
    timeAwayOnThisPhone: readCache(`away:${id}`) ?? [],
  }
}

/** "kitchen-inventory-2026-12-18.json", with the date where the phone is (not UTC's). */
export function exportFileName(now = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0')
  return `kitchen-inventory-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`
}

type AndroidSave = { saveFile?: (name: string, mime: string, text: string) => void }

/**
 * Saves the file through the browser (the phone's Downloads, or the share sheet on some phones).
 * In the Android app, whose WebView can't download, the phone's "Save to" screen opens instead
 * ('chooser': the user picks the place, the app says when it is saved).
 */
export function downloadJson(data: unknown, fileName: string): 'downloaded' | 'chooser' {
  const text = JSON.stringify(data, null, 2)
  const android = (window as { KitchenAndroid?: AndroidSave }).KitchenAndroid
  if (typeof android?.saveFile === 'function') {
    android.saveFile(fileName, 'application/json', text)
    return 'chooser'
  }
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
