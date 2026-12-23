// Which food says "Best before passed: check it" past its date, instead of "Maybe gone bad"
// (owner request 2026-12-23). In Canada a best-before date is about freshness, not safety. But a wrong
// guess here could make someone sick, so it only covers names made ENTIRELY of the words below: plain
// dry and canned food in the pantry, never opened. One word that isn't known here ("fried", "garlic",
// "Gerber", "homemade") and the strong warning stays. A list of dangerous words was tried first: it
// let too many through (review of 2026-12-23).
//
// Before adding a word, think of what it can be next to. Never: meat, fish, milk, cheese, eggs, garlic,
// herbs, oil, cooked, fresh, salad, soup, baby, homemade, or a brand.
import { daysUntil, isCountUnit } from './inventory'
import { normalizeFoodName } from './shelfLife'
import type { Category, InventoryItem } from '../services/types'

/** Never meat, fish, dairy, eggs, leftovers, fresh food, bread, frozen food, or food nobody sorted. */
const KEEPS: ReadonlySet<Category> = new Set<Category>(['grains', 'canned', 'condiments', 'snacks', 'beverages'])

const words = (text: string) => new Set(text.split(/\s+/).filter(Boolean))

/** The foods, as normalizeFoodName writes them: no accents, no plural. */
const DRY = words(`
  pasta pate spaghetti macaroni penne fusilli rigatoni linguine linguini fettuccine fettuccini vermicelli vermicelle orzo noodle nouille
  rice riz basmati jasmine jasmin arborio quinoa couscous barley orge bulgur boulgour millet
  oat oatmeal avoine gruau cereal cereale granola flour farine semolina semoule cornmeal cornstarch
  lentil lentille bean haricot chickpea chiche
  cracker craquelin chip croustille pretzel bretzel popcorn cookie biscuit chocolate chocolat
  sugar sucre cassonade salt sel vinegar vinaigre ketchup mustard moutarde honey miel tea the coffee cafe cola`)
/** Only foods when they come in a can: on their own they are fresh. */
const CANNED = words('tomato tomate corn mai pea poi peach peche pear poire pineapple anana carrot carotte')
/** Words that change nothing: kinds, colours, cuts, amounts. Not foods by themselves. */
const PLAIN = words(`
  a au aux d de du des l la le en et and of in
  white blanc blanche brown brun red rouge black noir noire green vert verte yellow jaune
  whole entier entiere wheat ble grain long court short all purpose tout usage kidney pinto navy
  dry dried sec seche rolled flocon quick instant instantane plain nature original
  can canned tin conserve boite box bag sac pack paquet diced crushed broye broyee sliced tranche piece
  sea mer table granulated granule ground moulu icing glacer tortilla potato pomme terre corn mai poi
  ml g kg lb oz`)
/** Two words that only go together: "sauce" or "butter" alone says nothing safe. */
const PAIRS = /\b(?:soy sauce|sauce soya|sauce soja|peanut butter|beurre d arachide|baking soda|baking powder|bicarbonate de soude|poudre a pate|black pepper|poivre noir|maple syrup|sirop d erable|split pea|poi casse)\b/g

/** Nothing but plain dry or canned food in this name. */
function plainName(name: string, canned: boolean): boolean {
  let food = false
  const rest = normalizeFoodName(name).replace(PAIRS, () => {
    food = true
    return ' '
  })
  for (const word of rest.split(' ').filter(Boolean)) {
    if (DRY.has(word) || (canned && CANNED.has(word))) food = true
    else if (!PLAIN.has(word) && !/^\d+(?:g|kg|ml|l|lb|oz)?$/.test(word)) return false
  }
  return food
}

export type DatedFood = Pick<InventoryItem, 'name' | 'canonicalName' | 'category' | 'location' | 'expiresOn' | 'openedOn' | 'quantity' | 'unit'>

/** Past its date, but most likely still good: worth a look before it is thrown out. */
export function worthACheck(item: DatedFood, today: Date = new Date()): boolean {
  if (!item.expiresOn || daysUntil(item.expiresOn, today) >= 0) return false
  if (item.location !== 'pantry' || item.openedOn || !KEEPS.has(item.category)) return false
  // Half a can: opened, although nobody said so.
  if (item.quantity !== null && !Number.isInteger(item.quantity) && isCountUnit(item.unit)) return false
  // Both names: the AI's simple one can leave out what matters ("olive oil" for "Ail dans l'huile").
  const canned = item.category === 'canned'
  return plainName(item.name, canned) && (!item.canonicalName || plainName(item.canonicalName, canned))
}

/** Of several foods, the one to show that date for: when they don't say the same, the strong warning. */
export function datedOn(items: InventoryItem[], expiresOn: string): InventoryItem {
  const those = items.filter((i) => i.expiresOn === expiresOn)
  return those.find((i) => !worthACheck(i)) ?? those[0] ?? items[0]
}
