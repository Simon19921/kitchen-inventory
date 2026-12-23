// Marking a recipe as cooked (M6, Spec "Using up items"): the inventory items the recipe uses,
// what would be left of each, and the saves. Deductions are approximate: the user checks and
// edits them before anything is saved.
import type { InventoryItem, Recipe, RecipeIngredient } from '../services/types'
import { sameAmount } from './noAnswer'
import { convertQuantity, fold, type Operation } from './proposals'
import { parseQuantity, todayIso } from './inventory'
import { pastDate } from './recipes'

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
  [/^(tbsp|tablespoons?|c\.? ?a\.? ?s\.?|c\.? a (soupe|table)|cuilleres? a (soupe|table))$/, { unit: 'ml', factor: 15 }],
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

/** A piece of a food, not the whole: "2 garlic cloves" is not 2 garlics. "Céleri en branches" is a whole one.
 *  Read with its accents: "pain tranché" is a loaf. */
const PART = /\b((?:en|in|into) )?(cloves?|gousses?|slices?|tranches?|stalks?|branches?)\b/i

/** An ingredient's amount for this item. A count of pieces ("2 garlic cloves", or "2" of "Garlic cloves")
 *  gets the piece as its unit, so it is never taken off as whole ones. */
function amountOf(g: Pick<RecipeIngredient, 'name' | 'quantity'>, item: InventoryItem): RecipeAmount | null {
  const amount = parseRecipeAmount(g.quantity)
  if (!amount || (amount.unit !== null && !namesItem(amount.unit, item))) return amount
  const part = `${g.quantity} ${g.name}`.normalize('NFC').match(PART)
  return part && !part[1] ? { ...amount, unit: part[2] } : amount
}

type Stock = Pick<InventoryItem, 'quantity' | 'unit' | 'name' | 'canonicalName'>

const GRAMS: Record<string, number> = { g: 1, kg: 1000, lb: 453.6, oz: 28.35 }
/** Decimals that make sense on what is left: 443 g, 0.898 kg, 0.9 lb, 14.1 oz. */
const DECIMALS: Record<string, number> = { g: 0, kg: 3, lb: 2, oz: 1 }
const weightUnit = (unit: string) => UNITS.find(([re]) => re.test(fold(unit).replace(/\.$/, '')))?.[1].unit ?? ''

/** Grams against pounds, only to take off what was used: groceries are never added up across the two
 *  (convertQuantity leaves them apart on purpose). */
function acrossWeights(quantity: number, from: string, to: string): number | null {
  const [a, b] = [weightUnit(from), weightUnit(to)]
  if (!GRAMS[a] || !GRAMS[b]) return null
  const scale = 10 ** DECIMALS[b]
  return Math.round(((quantity * GRAMS[a]) / GRAMS[b]) * scale) / scale
}

/** A recipe's amount in the item's unit, or null when the units don't compare. */
function amountIn(item: Stock, used: RecipeAmount): number | null {
  if (item.quantity === null) return null
  if (used.unit === null) return isCount(item.unit) ? used.quantity : null
  if (item.unit && singular(used.unit) === singular(item.unit)) return used.quantity
  const converted = item.unit ? (convertQuantity(used.quantity, used.unit, item.unit) ?? acrossWeights(used.quantity, used.unit, item.unit)) : null
  if (converted !== null) return converted
  return isCount(item.unit) && namesItem(used.unit, item) ? used.quantity : null
}

const thousandths = (n: number) => Math.round(n * 1000) / 1000

/** What is left of an item after using an amount, or null when the units don't compare. */
export function leftAfter(item: Stock, used: RecipeAmount): number | null {
  const amount = amountIn(item, used)
  if (item.quantity === null || amount === null) return null
  return Math.max(0, thousandths(item.quantity - amount))
}

/** Another container of the same food: the same name, or the same English name (not the key all
 *  leftovers share). Stricter than recipe matching, since an amount is taken off it. */
function sameContainerFood(a: InventoryItem, b: InventoryItem): boolean {
  const english = a.canonicalName === 'leftovers' ? null : a.canonicalName
  return fold(a.name) === fold(b.name) || (!!english && fold(english) === fold(b.canonicalName ?? ''))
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
    row.amounts.push(amountOf(g, item))
    rows.set(item.id, row)
  }
  // What a container doesn't hold, to take from the next one.
  const short: { item: InventoryItem; uses: string; amount: RecipeAmount }[] = []
  const planned = new Map(
    [...rows.values()].map(({ item, uses, amounts }) => {
      let left: number | null = item.quantity
      const over: typeof short = []
      for (const [n, a] of amounts.entries()) {
        const amount = a && left !== null ? amountIn({ ...item, quantity: left }, a) : null
        if (left === null || amount === null) {
          left = null
          continue
        }
        if (amount > left) over.push({ item, uses: uses[n], amount: { quantity: thousandths(amount - left), unit: item.unit } })
        left = Math.max(0, thousandths(left - amount))
      }
      if (left !== null) short.push(...over)
      return [item.id, { item, uses, left }]
    }),
  )
  // Every ingredient's own item first (above), then the rest: the soonest to expire first.
  const today = todayIso()
  const soonest = inventory.filter((i) => !pastDate(i, today)).sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
  for (const s of short) {
    let need = s.amount.quantity
    for (const item of soonest) {
      if (need <= 0) break
      if (item.id === s.item.id || !sameContainerFood(s.item, item)) continue
      const row = planned.get(item.id) ?? { item, uses: [], left: item.quantity }
      const amount = row.left === null ? null : amountIn(item, { quantity: need, unit: s.amount.unit })
      if (row.left === null || row.left <= 0 || amount === null) continue
      const taken = Math.min(row.left, amount)
      planned.set(item.id, { item, uses: row.uses.includes(s.uses) ? row.uses : [...row.uses, s.uses], left: thousandths(row.left - taken) })
      need = thousandths(need * (1 - taken / amount))
    }
  }
  return [...planned.values()]
}

/**
 * A row as the user reviews it: included or not, and the amount left as typed. `item` is the
 * item as it was when the panel opened; `shownText` and `shown` are the amount first shown
 * (kept exact, since the text is rounded).
 */
export type CookedChoice = {
  item: InventoryItem
  /** The tries to save this row that failed: the amount typed, and the amount sent. */
  tried?: { left: number; sent: number }[]
  /** What `leftText` is measured against, once a try turns out to have been saved (see `settle`). */
  base?: number
  include: boolean
  leftText: string
  shownText: string
  shown: number | null
}

/** The amount left as reviewed, or null when none is given. */
export const typedLeft = (c: CookedChoice) => (c.leftText === c.shownText ? c.shown : parseQuantity(c.leftText, c.item.unit))

/**
 * A failed try whose amount shows up in the inventory was saved: only its answer got lost. From then
 * on the row is measured against what that try left, so nothing is taken off twice, whatever is
 * typed or eaten next. The same array when nothing changed.
 */
export function settle<T extends CookedChoice>(choices: T[], inventory: InventoryItem[]): T[] {
  let changed = false
  const next = choices.map((c) => {
    const quantity = c.tried && inventory.find((i) => i.id === c.item.id)?.quantity
    const saved = c.tried?.filter((x) => sameAmount(x.sent, quantity)).at(-1)
    if (!saved || c.base === saved.left) return c
    changed = true
    return { ...c, base: saved.left }
  })
  return changed ? next : choices
}

/**
 * Saves for the reviewed rows: 0 left removes the item, another amount updates it, empty keeps it.
 * What the recipe used comes off the item as it is now in `inventory`, so a change made on
 * another phone while the panel was open is kept; an item removed meanwhile is left alone.
 */
export function cookedOperations(choices: CookedChoice[], inventory: InventoryItem[]): Operation[] {
  const ops: Operation[] = []
  for (const c of settle(choices, inventory)) {
    if (!c.include) continue
    const current = inventory.find((i) => i.id === c.item.id)
    if (!current) continue
    let left = typedLeft(c)
    if (left === null || Number.isNaN(left)) continue
    const from = c.base ?? c.item.quantity
    if (from !== null && current.quantity !== null && current.quantity !== from) {
      left = Math.max(0, Math.round((current.quantity - (from - left)) * 1000) / 1000)
    }
    if (left === current.quantity) continue
    if (left <= 0) ops.push({ kind: 'remove', source: c.item.id, id: c.item.id, as: 'used' })
    else ops.push({ kind: 'update', source: c.item.id, id: c.item.id, patch: { quantity: left } })
  }
  return ops
}
