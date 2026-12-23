// Which food says "Best before passed: check it" past its date, instead of "Maybe gone bad"
// (owner request 2026-12-23). In Canada a best-before date is about freshness, not safety. But a wrong
// guess here could make someone sick, so it only covers names made ENTIRELY of the words below: plain
// dry and canned food in the pantry, never opened. One word that isn't known here ("fried", "garlic",
// "Gerber", "homemade") and the strong warning stays. A list of dangerous words was tried first: it
// let too many through (review of 2026-12-23).
//
// Before adding a word, think of what it can be next to. Never: meat, fish, milk, cheese, eggs, garlic,
// herbs, oil, cooked, fresh, salad, soup, baby, homemade, or a brand.
import { countUnitKeys, daysUntil, isCountUnit } from './inventory'
import { normalizeFoodName } from './shelfLife'
import type { Category, InventoryItem } from '../services/types'

/** Never meat, fish, dairy, eggs, leftovers, fresh food, bread, frozen food, or food nobody sorted. */
const KEEPS: ReadonlySet<Category> = new Set<Category>(['grains', 'canned', 'condiments', 'snacks', 'beverages'])

const words = (text: string) => new Set(text.split(/\s+/).filter(Boolean))

/** The foods, as normalizeFoodName writes them: no accents, no plural. A name has exactly one of
 *  them: two make a dish ("rice and beans"), or baby cereal ("rice cereal"). */
const DRY = words(`
  pasta pate spaghetti macaroni penne fusilli rigatoni linguine linguini fettuccine fettuccini vermicelli vermicelle orzo noodle nouille
  rice riz quinoa couscous barley orge bulgur boulgour millet
  oat oatmeal avoine gruau cereal cereale granola flour farine semolina semoule cornmeal cornstarch
  lentil lentille bean haricot chickpea
  cracker craquelin chip croustille pretzel bretzel popcorn cookie biscuit chocolate chocolat
  sugar sucre cassonade salt sel vinegar vinaigre ketchup mustard moutarde honey miel`)
/** Of drinks, only these: "chocolate" or "oat" there is a meal replacement or a plant milk. */
const DRINKS = words('tea coffee cafe cola')
/** Only foods when they come in a can: on their own they are fresh. */
const CANNED = words('tomato tomate corn mai pea poi peach peche pear poire pineapple anana carrot carotte')
/** Words that change nothing: kinds, colours, cuts, amounts. Never "and", "with", "in": they join two foods. */
const PLAIN = words(`
  d de du des l la le en
  white blanc blanche brown brun red rouge black noir noire green vert verte yellow jaune
  whole entier entiere wheat ble grain long court short all purpose tout usage kidney pinto navy basmati jasmine jasmin arborio
  dry dried sec seche rolled flocon quick instant instantane plain
  can canned tin conserve boite box bag sac pack paquet diced crushed broye broyee sliced tranche piece
  sea mer table granulated granule ground moulu
  ml g kg lb oz`)
/** Words that only count as one food together: "sauce", "potato" or "icing" alone says nothing safe. */
const PAIRS =
  /\b(?:soy sauce|sauce soya|sauce soja|peanut butter|beurre d arachide|baking soda|baking powder|bicarbonate de soude|poudre a pate|black pepper|poivre noir|maple syrup|sirop d erable|icing sugar|sucre a glacer|split pea|poi casse|poi chiche|chick pea|(?:tortilla|potato|corn) chip|(?:chip|croustille) de (?:tortilla|mai|pomme de terre)|chocolate chip cookie|rice cracker|craquelin de riz)\b/g
/** Vegetables: they keep in a can, not in a bag. */
const FRESH_BEANS = /^(?=.*\b(?:bean|haricot)\b).*\b(?:green|yellow|vert|jaune)\b/
/** Cereal with any other word may be for a baby, without its brand ("wheat cereal"). */
const SOME_CEREAL = /\bcereale?\b/
const JUST_CEREAL = /^cereale?(?: \d+ ?(?:g|kg))?$/
/** What a can from the store is counted in. A jar, "bocal" or "Mason" may be home canning. */
const STORE_UNIT = /^(?:|pcs?|g|kg|ml|l|lbs?|oz)$/
/** Often made at home in Québec. */
const GREEN_KETCHUP = /\bketchup vert\b|\bgreen ketchup\b/

/** One plain dry or canned food in this name, and nothing else. */
function plainName(name: string, category: Category): boolean {
  const canned = category === 'canned'
  const text = name.normalize('NFC')
  // One "pâte" is dough and "pate" may be a pâté; "pâtes" are pasta, except in a can ("pates en conserve").
  const pate = /\bp[aâ]te(s?)(?![\p{L}])/iu.exec(text.replace(/poudre\s+[àa]\s+p[âa]te/giu, ''))
  if (pate && (!pate[1] || canned || /conserve|bo[iî]te|\bcan/i.test(text))) return false
  const key = normalizeFoodName(name)
  if (SOME_CEREAL.test(key) && !JUST_CEREAL.test(key)) return false
  if (GREEN_KETCHUP.test(key) || (!canned && FRESH_BEANS.test(key))) return false
  const foods = new Set<string>()
  const rest = key.replace(PAIRS, (pair) => {
    foods.add(pair)
    return ' '
  })
  for (const word of rest.split(' ').filter(Boolean)) {
    // "the" is the English article, unless it is written "thé".
    if ((category === 'beverages' ? DRINKS : DRY).has(word) || (canned && CANNED.has(word)) || (word === 'the' && category === 'beverages' && /thé/i.test(text))) foods.add(word)
    else if (!PLAIN.has(word) && !/^\d+(?:g|kg|ml|l|lb|oz)?$/.test(word)) return false
  }
  return foods.size === 1
}

export type DatedFood = Pick<InventoryItem, 'name' | 'canonicalName' | 'category' | 'location' | 'expiresOn' | 'openedOn' | 'quantity' | 'unit'>

/** Past its date, but most likely still good: worth a look before it is thrown out. */
export function worthACheck(item: DatedFood, today: Date = new Date()): boolean {
  if (!item.expiresOn || daysUntil(item.expiresOn, today) >= 0) return false
  if (item.location !== 'pantry' || item.openedOn || !KEEPS.has(item.category)) return false
  // Half a can: opened, although nobody said so.
  if (item.quantity !== null && !Number.isInteger(item.quantity) && isCountUnit(item.unit)) return false
  // Both names, below: the AI's simple one can leave out what matters ("olive oil" for "Ail dans l'huile").
  // Vegetables in jars may be put up at home, and nothing in the name says so.
  const unit = item.unit?.trim().toLowerCase() ?? ''
  if (item.category === 'canned' && !STORE_UNIT.test(unit) && !countUnitKeys(unit).includes('can')) return false
  return plainName(item.name, item.category) && (!item.canonicalName || plainName(item.canonicalName, item.category))
}

/** Of several foods, the one to show that date for: when they don't say the same, the strong warning. */
export function datedOn(items: InventoryItem[], expiresOn: string): InventoryItem {
  const those = items.filter((i) => i.expiresOn === expiresOn)
  return those.find((i) => !worthACheck(i)) ?? those[0] ?? items[0]
}
