// Estimated expiry dates (M4). The table is generated from USDA FoodKeeper and Health Canada by
// data/foodkeeper/build_shelf_life.py; see docs/DECISIONS.md. No AI call: a food that is not in
// the table gets its category's default for the place.
import table from './shelfLife.data.json'
import type { Category, InventoryItem, ItemLocation, ItemPatch, NewItem } from '../services/types'
import { todayIso } from './inventory'
import { remember } from './remember'

type Days = number | 'never'
type Times = Partial<Record<ItemLocation, Days>>
/** Where it is found in a Québec grocery store (M7: the shopping list is grouped by aisle). */
export const AISLES = ['produce', 'dairy', 'meat', 'bakery', 'pantry', 'frozen', 'beverages', 'household', 'other'] as const
export type Aisle = (typeof AISLES)[number]
type Food = Times & { names: string[]; aisle: Aisle; src: string; opened?: Partial<Record<'fridge' | 'pantry', number>>; unopened?: number }

const NEVER = 'never'

/** "Pâté" as "patee", and so is a name ending in "pate" (English "liver pate"); "pâte" (dough) and
 *  "pâtes" or "pates" (pasta) stay. */
export const markPate = (s: string) => s.normalize('NFC').replace(/(p[âa]t)é/gi, '$1ee').replace(/\bpate\s*$/i, 'patee')

/** Lowercase, no accents or punctuation, and no plural "s", "x" or "es" ("tomatoes") on each word.
 *  "Pâté" keeps a mark of its é: without it, it would be the same word as "pâtes" (pasta). */
export const normalizeFoodName = remember((s: string): string =>
  markPate(s)
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (/[^aeiou]oes$/.test(w) && w.length > 6 ? w.slice(0, -2) : w.length > 3 && /[sx]$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w))
    .join(' '),
)

let index: Map<string, Food> | null = null
function foods(): Map<string, Food> {
  if (!index) {
    index = new Map()
    for (const f of table.foods as Food[]) for (const n of f.names) index.set(normalizeFoodName(n), f)
  }
  return index
}

/**
 * The table entry for a name: the whole name first, then the longest known name inside it
 * ("frozen ground beef" → ground beef). On a tie the last one wins, the main word in English
 * ("milk chocolate" → chocolate).
 */
export const findFood = (name: string | null | undefined): Food | null => (name ? lookUp(name) : null)

/** For comparing: food that keeps, or that has no time in the fridge, is the longest. */
const fridgeDays = (f: Food) => (typeof f.fridge === 'number' ? f.fridge : Infinity)

/** Dishes that decide for the whole name: "ham and cheese sandwich" doesn't keep like cheese. */
const DISH = /^(?:sandwiche?|panini|burger|hamburger|cheeseburger|omelette|omelet|frittata)$/
/** The same, but only with what is in them: alone, "nachos" are chips and "wraps" are tortillas. */
const DISH_WITH = /^(?:taco|burrito|quesadilla|enchilada|fajita|nacho|poutine|souffle|wrap)$/
const LINK = /^(?:a|au|aux|de|du|des|d|l|la|le|et|sur|pour|with|and|for|on|avec)$/
/** "Sandwich pickles", "pain burger", "burger seasoning": the dish only says which kind. */
const NAMED_AFTER = new Set(['bread', 'cookie', 'crackers', 'chips', 'pickle', 'spice'])

/**
 * The time of a dish named with what is in it: the table's sandwich entry (cooked dishes), or the
 * meat or fish in it when that keeps less. Undefined when the name isn't a dish.
 */
function dishIn(words: string[]): { food: Food; dish: Food } | undefined {
  const at = words.findIndex((w) => DISH.test(w) || DISH_WITH.test(w))
  if (at < 0) return undefined
  const word = words[at]
  const rest = [...words.slice(0, at), ...words.slice(at + 1)]
  const inside = rest.flatMap((_, i) => rest.slice(i).flatMap((__, n) => foods().get(rest.slice(i, i + n + 1).join(' ')) ?? []))
  const filled = LINK.test(words[at + 1] ?? '')
  const fresh = inside.filter((f) => f.aisle === 'meat' || f.aisle === 'dairy' || f.names[0] === 'hummus' || f.names[0] === 'tofu')
  const meats = fresh.filter((f) => f.aisle === 'meat')
  if (DISH.test(word)) {
    if (!filled && !meats.length && inside.some((f) => NAMED_AFTER.has(f.names[0]))) return undefined
  } else {
    // "Riz soufflé au fromage" is no soufflé.
    if (!inside.length || (word === 'souffle' && at > 0)) return undefined
    // "Wraps aux épinards" are tortillas; "taco shells", "burrito sauce" and "nacho cheese" are products.
    if (!fresh.length && (word === 'wrap' || (!filled && at < words.length - 1))) return undefined
    if (!filled && !meats.length && at === 0 && /^(?:taco|nacho)$/.test(word)) return undefined
  }
  const dish = foods().get('sandwich')!
  // Without a time of its own in the fridge (canned tuna), it takes its category's.
  const least = meats.reduce((a, f) => ((f.fridge ?? 0) < (a.fridge ?? 0) ? f : a), dish)
  return { food: least, dish }
}

const lookUp: (name: string) => Food | null = remember((name: string): Food | null => {
  const key = normalizeFoodName(name)
  if (!key) return null
  const all = foods()
  const exact = all.get(key)
  if (exact) return exact
  const words = key.split(' ')
  let best: { food: Food; len: number; start: number; end: number } | null = null
  for (let start = 0; start < words.length; start++) {
    for (let end = start + 1; end <= words.length; end++) {
      const food = all.get(words.slice(start, end).join(' '))
      const len = end - start
      if (food && (!best || len > best.len || (len === best.len && end >= best.end))) best = { food, len, start, end }
    }
  }
  // A longer name the table knows ("veggie burger", "hamburger bun") says it better.
  if (!(best && best.len > 1 && words.slice(best.start, best.end).some((w) => DISH.test(w) || DISH_WITH.test(w)))) {
    // "Pain à sandwich", "assaisonnement à tacos": made for the dish.
    const kind = words.findIndex((w, i) => (DISH.test(w) || DISH_WITH.test(w)) && /^(?:a|pour|for)$/.test(words[i - 1] ?? ''))
    if (kind > 1) return lookUp(words.slice(0, kind - 1).join(' '))
    const dish = dishIn(words)
    // "Sandwich à la crème glacée" is ice cream.
    if (dish) return best?.food.names[0] === 'ice cream' ? best.food : dish.food
  }
  if (!best) return null
  // French names the food first: "farine de maïs" is flour, "confiture de fraises" is jam. Not when
  // what follows is meat or fish, which keeps the least: "riz au poulet" stays chicken.
  let { food, start } = best
  // What comes with the food never gives it more time. Dried fruit and rice cakes are often a side:
  // "turkey, dried cranberries", "dried apricot chicken" and "rice cakes with shrimp" keep like the
  // rest of the name. So does what stands before "with" ("chicken with apples").
  const matched = words.slice(start, best.end).join(' ')
  const isSide = food.names[0] === 'dried fruit' || /\b(?:rice cake|galette de ri)/.test(matched)
  const main = isSide
    ? lookUp([...words.slice(0, start), ...words.slice(best.end)].join(' '))
    : / (?:with|avec) /.test(key) ? lookUp(key.slice(0, key.search(/ (?:with|avec) /))) : null
  // Without a time of its own in the fridge (canned tuna), it takes its category's.
  if (main && (main.fridge == null || fridgeDays(main) < fridgeDays(food))) return main
  while (food.aisle !== 'meat') {
    const link = /(?:^| )(?:de la|de l|a la|a l|de|du|des|d|au|aux)$/.exec(words.slice(0, start).join(' '))
    const before = link ? words.slice(0, start).join(' ').slice(0, link.index).split(' ').filter(Boolean) : []
    // "Pâte de/à" is dough or paste, not pasta; "pâtes au fromage" is.
    const dough = before.at(-1) === 'pate' && !/ aux?$/.test(link?.[0] ?? '')
    const from = dough ? -1 : before.findIndex((_, i) => all.has(before.slice(i).join(' ')))
    if (from < 0) break
    food = all.get(before.slice(from).join(' '))!
    start = from
  }
  return food
})

type FoodLike = { name: string; canonicalName?: string | null; category: Category }

/** The matching key leftovers share (lib/leftovers.ts): it says nothing about which food. */
const LEFTOVERS = 'leftovers'

/** Table entries that are a prepared food, not an ingredient: found anywhere in a name. */
const PREPARED = new Set([
  'HC:leftover_meat', 'HC:leftover_poultry_fish',
  'FK177', 'FK178', 'FK180', 'FK190', 'FK191', 'FK211', 'FK418', 'FK420', 'FK572', 'FK603',
])

/**
 * The one leftovers rule (Leftovers category). Leftovers and cooked dishes keep a week in the
 * fridge (owner decision 2026-12-20), but a food typed as itself ("egg salad", "quiche", "rice")
 * keeps its own table time when that is shorter. A homemade soup is a cooked meal like the others: the
 * week. So is a name that says leftovers ("Leftovers: rice"). An ingredient inside a
 * dish's name doesn't count: "Pulled pork" is not raw pork.
 */
function leftoverDays(food: FoodLike, location: ItemLocation): number {
  const entry = findFood(LEFTOVERS)?.[location]
  const cap = typeof entry === 'number' ? entry : (table.categories as Record<Category, Record<ItemLocation, number>>).leftovers[location]
  if (/\b(leftover|left over|reste|restant)\b/.test(normalizeFoodName(food.name))) return cap
  // "Tuna sandwich" is a cooked dish too, not the tuna.
  const named = dishIn(normalizeFoodName(food.name).split(' '))?.dish ?? findFood(food.name)
  const exact = named !== null && foods().get(normalizeFoodName(food.name)) === named
  const simple = food.canonicalName === LEFTOVERS ? null : findFood(food.canonicalName)
  const own = named && named.src !== 'HC:soup' && (exact || PREPARED.has(named.src)) ? named : simple && PREPARED.has(simple.src) ? simple : null
  const days = own?.[location]
  return typeof days === 'number' ? Math.min(days, cap) : cap
}

/** Days the food keeps in that place, 'never', from the table or the category default. */
export function shelfLifeDays(food: FoodLike, location: ItemLocation): Days {
  if (food.category === 'leftovers') return leftoverDays(food, location)
  const found = findFood(food.canonicalName) ?? findFood(food.name)
  const days = found?.[location]
  const usual = (table.categories as Record<Category, Record<ItemLocation, number>>)[food.category][location]
  // "Burgers" filed under meat may be raw.
  if (found?.names[0] === 'sandwich' && typeof days === 'number') return Math.min(days, usual)
  return days ?? usual
}

/** Days the food keeps once opened in that place, when the table has a time for it.
 *  Freezing stops the clock, and leftovers have no package. */
export function openedDays(food: FoodLike, location: ItemLocation): number | null {
  if (food.category === 'leftovers' || location === 'freezer') return null
  const days = (findFood(food.canonicalName) ?? findFood(food.name))?.opened?.[location]
  if (days === undefined) return location === 'pantry' ? fridgeOnceOpened(food) : null
  const usual = shelfLifeDays(food, location)
  return usual === NEVER || days <= usual ? days : null
}

/** Food whose usual time in the fridge is already the time once opened (hummus, deli meat, plant
 *  drinks): the days the closed package keeps there. */
function unopenedDays(food: FoodLike, location: ItemLocation): number | null {
  if (food.category === 'leftovers' || location !== 'fridge') return null
  return (findFood(food.canonicalName) ?? findFood(food.name))?.unopened ?? null
}

/**
 * For food that keeps for months in the pantry but only days in the fridge (cans, cartons of broth
 * or plant drinks, sauces), the time in the fridge once opened: that is where it has to go. Null
 * for the others (rice, oil, coffee...), and when the table doesn't say.
 */
export function fridgeOnceOpened(food: FoodLike): number | null {
  const known = findFood(food.canonicalName) ?? findFood(food.name)
  if (known?.opened?.pantry !== undefined) return null
  const pantry = shelfLifeDays(food, 'pantry')
  const fridge = known?.opened?.fridge ?? known?.fridge ?? (food.category === 'canned' ? shelfLifeDays(food, 'fridge') : undefined)
  return typeof pantry === 'number' && pantry >= 90 && typeof fridge === 'number' && fridge <= 30 ? fridge : null
}

function addDays(fromIso: string, days: number): string {
  const [y, m, d] = fromIso.split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  return todayIso(date)
}

/** The estimated expiry date (YYYY-MM-DD) counted from `fromIso`, or null for food that keeps. */
export function estimateExpiry(food: FoodLike, location: ItemLocation, fromIso: string): string | null {
  const days = shelfLifeDays(food, location)
  return days === NEVER ? null : addDays(fromIso, days)
}

/** The date an opened food keeps until, or null when no time once opened is known. */
export function openedUntil(food: FoodLike, location: ItemLocation, openedOn: string): string | null {
  const days = openedDays(food, location)
  return days === null ? null : addDays(openedOn, days)
}

const later = (a: string | null, b: string | null) => (a === null || b === null ? null : a > b ? a : b)

/**
 * The earlier of the estimate and the date the opened food keeps until. An estimate that already
 * counted the food as open from the first day (hummus: a week) gives way to the time the closed
 * package keeps, counted from `fromIso`: opened ten days later, it is good for a week from then.
 */
function withOpened(estimate: string | null, food: FoodLike, location: ItemLocation, openedOn: string | null, fromIso: string): string | null {
  const until = openedOn ? openedUntil(food, location, openedOn) : null
  if (!until) return estimate
  const closed = unopenedDays(food, location)
  const limit = closed === null ? estimate : later(estimate, addDays(fromIso, closed))
  return !limit || until < limit ? until : limit
}

/** The day an estimate was counted from: the day added, or later when the food was replaced by new
 *  or came out of the freezer since. */
function countedFrom(item: InventoryItem, today: Date): string {
  const added = todayIso(new Date(item.addedAt))
  const days = shelfLifeDays(item, item.location)
  // Once opened, the date may come from that day instead.
  if (item.openedOn || !item.expiresOn || days === NEVER) return added
  const from = addDays(item.expiresOn, -days)
  return from > added && from <= todayIso(today) ? from : added
}

/**
 * The day a package taken out of an item counts from: the item's own. When its date was typed (from
 * the package), early enough that an estimate never goes past that date.
 */
export function packageDay(item: InventoryItem, today: Date): string {
  const from = countedFrom(item, today)
  const days = shelfLifeDays(item, item.location)
  if (item.expiryEstimated || !item.expiresOn || days === NEVER) return from
  const latest = addDays(item.expiresOn, -days)
  return latest < from ? latest : from
}

type Expiry = { expiresOn: string | null; expiryEstimated: boolean }

/** The expiry fields to save with a new item: the date given, or an estimate when none was given. */
export function expiryForNew(item: NewItem, today: Date = new Date()): Expiry {
  // Both given: the date of the package it was taken from (see planText), as sure as it was.
  if (item.expiresOn !== undefined) return { expiresOn: item.expiresOn, expiryEstimated: item.expiryEstimated ?? false }
  const estimate = estimateExpiry(item, item.location, todayIso(today))
  return { expiresOn: withOpened(estimate, item, item.location, item.openedOn ?? null, todayIso(today)), expiryEstimated: true }
}

/**
 * The expiry fields to add to a change, or nothing. A date the user gives always wins (and stops
 * estimates for that item). An estimated date follows the item: moved to another place, it is
 * counted again from today (freezing pauses the clock, thawing restarts it); renamed or
 * recategorized, it is counted again from the day the estimate was counted from. Once opened, the
 * estimate is never later than the time the food keeps opened.
 */
export function expiryForChange(current: InventoryItem, patch: ItemPatch, today: Date = new Date()): Partial<Expiry> {
  // Both given: put back as they were (Undo).
  if (patch.expiresOn !== undefined && patch.expiryEstimated !== undefined) return { expiresOn: patch.expiresOn, expiryEstimated: patch.expiryEstimated }
  if (patch.expiresOn !== undefined) return { expiresOn: patch.expiresOn, expiryEstimated: false }
  if (!current.expiryEstimated) return {}
  const next = { ...current, ...patch }
  const moved = next.location !== current.location
  const renamed =
    next.name !== current.name || (next.canonicalName ?? null) !== current.canonicalName || next.category !== current.category
  const wasOpened = current.openedOn ?? null
  const openedOn = next.openedOn ?? null
  if (!moved && !renamed && openedOn === wasOpened) return {}
  let from = countedFrom(current, today)
  let estimate: string | null
  // The day the time once opened counts from: time in the freezer doesn't count.
  let openedFrom = openedOn
  if (moved) {
    from = todayIso(today)
    estimate = estimateExpiry(next, next.location, from)
    if (openedOn && current.location === 'freezer') openedFrom = todayIso(today)
  } else if (renamed) {
    estimate = estimateExpiry(next, next.location, from)
  } else if (wasOpened === null) {
    estimate = current.expiresOn
  } else {
    // Opening cleared or its date corrected: counted again, and never sooner for it.
    estimate = estimateExpiry(next, next.location, from)
    // Unless the date came from that opening.
    if (estimate && current.expiresOn && current.expiresOn > estimate && current.expiresOn !== openedUntil(current, current.location, wasOpened)) estimate = current.expiresOn
  }
  return { expiresOn: withOpened(estimate, next, next.location, openedFrom, from), expiryEstimated: true }
}

/** "about 3 days", "about 2 weeks"…: the unit and count to show for a number of days. */
export function roughDuration(days: number): { unit: 'days' | 'weeks' | 'months' | 'years'; count: number } {
  if (days < 14) return { unit: 'days', count: Math.max(days, 0) }
  if (days < 60) return { unit: 'weeks', count: Math.round(days / 7) }
  if (days < 730) return { unit: 'months', count: Math.round(days / 30) }
  return { unit: 'years', count: Math.round(days / 365) }
}
