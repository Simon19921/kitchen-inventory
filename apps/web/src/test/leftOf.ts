import { planCooked } from '../lib/cooked'
import type { InventoryItem } from '../services/types'
import { fakeItem, fakeRecipe } from './fakeServices'

/** What "I made it" proposes as left of an item, for a recipe that uses this much of it ("500 g"). */
export function leftOf(item: Partial<InventoryItem>, quantity: string): number | null {
  const stock = fakeItem(item)
  const [row] = planCooked(fakeRecipe({ ingredients: [{ name: stock.name, quantity, status: 'have', itemId: stock.id }] }), [stock])
  return row.left
}
