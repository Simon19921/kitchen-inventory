// Marking a recipe as cooked (M6, Spec "Using up items"): the inventory items the recipe uses,
// what would be left of each, and the saves. Deductions are approximate: the user checks and
// edits them before anything is saved.
import type { InventoryItem, Recipe } from '../services/types'
import { convertQuantity, fold, type Operation } from './proposals'
import { parseQuantity } from './inventory'

/** A recipe amount read from its text ("200 g", "1 ½ cups"). unit null: a count ("2", "2 eggs"). */
export type RecipeAmount = { quantity: number; unit: string | null }

const FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 0.125,
}

/** Kitchen measures as millilitres (Canadian metric cup), and the units the inventory uses. */
const UNITS: [RegExp, { unit: string | null; factor: number }][] = [
  [/^(g|grams?|grammes?)$/, { unit: 'g', factor: 1 }],
  [/^(kg|kilos?|kilograms?|kilogrammes?)$/, { unit: 'kg', factor: 1 }],
  [/^(ml|millilit(er|re)s?)$/, { unit: 'ml', factor: 1 }],
  [/^(l|lit(er|re)s?)$/, { unit: 'l', factor: 1 }],
  [/^(lbs?|pounds?|livres?)$/, { unit: 'lb', factor: 1 }],
  [/^(oz|ounces?|onces?)$/, { unit: 'oz', factor: 1 }],
  [/^(cups?|tasses?)$/, { unit: 'ml', factor: 250 }],
  [/^(tbsp|tablespoons?|c\.? ?a\.? ?s\.?|c\.? a soupe|cuilleres? a soupe)$/, { unit: 'ml', factor: 15 }],
  [/^(tsp|teaspoons?|c\.? ?a\.? ?t\.?|c\.? a (the|cafe)|cuilleres? a (the|cafe))$/, { unit: 'ml', factor: 5 }],
  [/^(pcs?|pieces?|morceaux?|units?|unites?|whole|entiers?|entieres?)$/, { unit: null, factor: 1 }],
]

/** The amount at the start of a recipe quantity, or null when it starts with no number ("to taste"). */
export function parseRecipeAmount(text: string | null): RecipeAmount | null {
  if (!text) return null
  const s = fold(text)
  let quantity: number
  let rest: string
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)\s*(.*)$/))) {
    // "1/2 cup", "1 1/2 cups"
    quantity = Number(m[1] ?? 0) + Number(m[2]) / Number(m[3])
    rest = m[4]
  } else if ((m = s.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔⅛])\s*(.*)$/))) {
    // "½ tasse", "1½ cups"
    quantity = Number((m[1] ?? '0').replace(',', '.')) + FRACTIONS[m[2]]
    rest = m[3]
  } else if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/))) {
    quantity = Number(m[1].replace(',', '.'))
    // A range ("2-3 carrots", "2 à 3"): the first number.
    rest = m[2].replace(/^(?:-|–|to\s|a\s|ou\s|or\s)\s*\d+(?:[.,]\d+)?\s*/, '')
  } else return null
  if (!Number.isFinite(quantity) || quantity <= 0) return null
  rest = rest.trim()
  // The unit: up to three words ("c. à soupe"), or the start of a name ("eggs", "can of tomatoes").
  const words = rest.split(/\s+/).filter(Boolean)
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const candidate = words.slice(0, n).join(' ')
    const hit = UNITS.find(([re]) => re.test(candidate))
    if (hit) return { quantity: quantity * hit[1].factor, unit: hit[1].unit }
  }
  // A word that is no unit we know ("can", "boîte", "eggs"): kept as is, so it can still match an
  // item stored in that unit.
  return { quantity, unit: words[0] ?? null }
}

const singular = (u: string) =>
  fold(u)
    .replace(/\.$/, '')
    .replace(/(es|s|x)$/, '')
const isCount = (u: string | null) => u === null || /^(pcs?|pieces?|units?|unites?|morceaux?)$/.test(fold(u))

/** "2 eggs" for an item named Eggs: the word after the number names the item itself. */
function namesItem(word: string, item: Pick<InventoryItem, 'name' | 'canonicalName'>): boolean {
  const w = singular(word)
  return [item.name, item.canonicalName ?? ''].some((n) =>
    fold(n)
      .split(/\s+/)
      .some((x) => x && singular(x) === w),
  )
}

/** What is left of an item after using an amount, or null when the units don't compare. */
export function leftAfter(item: Pick<InventoryItem, 'quantity' | 'unit' | 'name' | 'canonicalName'>, used: RecipeAmount): number | null {
  if (item.quantity === null) return null
  let amount: number | null = null
  if (used.unit === null) amount = isCount(item.unit) ? used.quantity : null
  else if (item.unit && singular(used.unit) === singular(item.unit)) amount = used.quantity
  else if (item.unit && convertQuantity(used.quantity, used.unit, item.unit) !== null) amount = convertQuantity(used.quantity, used.unit, item.unit)
  else if (isCount(item.unit) && namesItem(used.unit, item)) amount = used.quantity
  if (amount === null) return null
  return Math.max(0, Math.round((item.quantity - amount) * 1000) / 1000)
}

/** One inventory item the recipe uses, with what the recipe takes and what would be left. */
export type CookedRow = {
  item: InventoryItem
  /** The recipe's amounts for it, as written (one item can serve two ingredients). */
  uses: string[]
  /** The proposed amount left; null when it cannot be worked out (the user enters it). */
  left: number | null
}

/** The items a recipe uses that are still in the inventory, in recipe order, each once. */
export function planCooked(recipe: Recipe, inventory: InventoryItem[]): CookedRow[] {
  const byId = new Map(inventory.map((i) => [i.id, i]))
  const rows = new Map<string, { item: InventoryItem; uses: string[]; amounts: (RecipeAmount | null)[] }>()
  for (const g of recipe.ingredients) {
    if (g.status !== 'have' || !g.itemId) continue
    const item = byId.get(g.itemId)
    if (!item) continue
    const row = rows.get(item.id) ?? { item, uses: [], amounts: [] }
    row.uses.push(g.quantity ?? g.name)
    row.amounts.push(parseRecipeAmount(g.quantity))
    rows.set(item.id, row)
  }
  return [...rows.values()].map(({ item, uses, amounts }) => {
    let left: number | null = item.quantity
    for (const a of amounts) left = a && left !== null ? leftAfter({ ...item, quantity: left }, a) : null
    return { item, uses, left }
  })
}

/**
 * A row as the user reviews it: included or not, and the amount left as typed. `item` is the
 * item as it was when the panel opened; `shownText` and `shown` are the amount first shown
 * (kept exact, since the text is rounded).
 */
export type CookedChoice = {
  item: InventoryItem
  include: boolean
  leftText: string
  shownText: string
  shown: number | null
}

/**
 * Saves for the reviewed rows: 0 left removes the item, another amount updates it, empty keeps it.
 * What the recipe used comes off the item as it is now in `inventory`, so a change made on
 * another phone while the panel was open is kept; an item removed meanwhile is left alone.
 */
export function cookedOperations(choices: CookedChoice[], inventory: InventoryItem[]): Operation[] {
  const ops: Operation[] = []
  for (const c of choices) {
    if (!c.include) continue
    const current = inventory.find((i) => i.id === c.item.id)
    if (!current) continue
    let left = c.leftText === c.shownText ? c.shown : parseQuantity(c.leftText)
    if (left === null || Number.isNaN(left)) continue
    if (c.item.quantity !== null && current.quantity !== null && current.quantity !== c.item.quantity) {
      left = Math.max(0, Math.round((current.quantity - (c.item.quantity - left)) * 1000) / 1000)
    }
    if (left === current.quantity) continue
    if (left <= 0) ops.push({ kind: 'remove', source: c.item.id, id: c.item.id, as: 'used' })
    else ops.push({ kind: 'update', source: c.item.id, id: c.item.id, patch: { quantity: left } })
  }
  return ops
}
