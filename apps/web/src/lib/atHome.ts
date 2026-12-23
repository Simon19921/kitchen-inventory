// What the household already has of a food named on the shopping list or in the regulars, so
// that it isn't bought again (less waste). No AI, only the inventory on the phone.
import type { TFunction } from 'i18next'
import type { InventoryItem, ItemLocation, RegularItem } from '../services/types'
import { parseRecipeAmount } from './cooked'
import { countUnitKeys, formatQuantity, sortBySoonestExpiry, todayIso } from './inventory'
import { inOtherLanguage } from './otherLanguage'
import { convertQuantity, fold } from './proposals'
import { pastDate, sameFood } from './recipes'
import { normalizeFoodName } from './shelfLife'

type Amount = { quantity: number; unit: string | null }

/** What one place has of a food: one amount per unit that doesn't add up with the others. */
export type InPlace = {
  place: ItemLocation
  amounts: Amount[]
  /** Some of it has no known amount. */
  more: boolean
}

export type AtHome = {
  /** The food at home, soonest to expire first. */
  items: InventoryItem[]
  /** Every place that has some, the soonest to expire first: half a bag in the pantry and a frozen loaf. */
  places: InPlace[]
  expiresOn: string | null
}

/** Kinds the food table counts as the same food, but that don't replace each other. */
const KINDS = ['chocolate', 'chocolat', 'cassonade', 'icing', 'glacer']

/** "Lait 2 %" is milk: the fat percentage doesn't say which food. */
const bare = (name: string) => name.replace(/\d+([.,]\d+)?\s*%/g, ' ').trim()

function kind(name: string): boolean {
  const words = normalizeFoodName(name).split(' ')
  // Brown sugar isn't sugar, but brown bread is bread.
  return words.some((w) => KINDS.includes(w)) || (words.includes('brown') && words.includes('sugar'))
}

function isFood(name: string, item: InventoryItem): boolean {
  const names = [item.name, item.canonicalName].filter((n): n is string => !!n)
  // Either of the item's names may show it is a kind of its own ("Chocolate milk", simple name "milk").
  if (names.some(kind) !== kind(name)) return false
  // Typed by hand, it has only the name of one language: "Lait" finds "Milk 2%" as "Milk" does.
  const asked = [bare(name), ...(item.canonicalName ? [] : inOtherLanguage(bare(name)))]
  return names.some((n) => asked.some((a) => sameFood(a, bare(n))))
}

const AMOUNT = /^(x?\d+x?|l|ml|g|kg|lb|lbs|oz|x|pack|paquet|dozen|douzaine|format)$/

/** The food a line asks for, without its amount: "2 pains fesse", "Pain fesse 1 paquet". "Lait 2 %" keeps its 2. */
function withoutAmount(asked: string): string {
  const words = normalizeFoodName(asked.replace(/%/g, ' pct ')).split(' ')
  let [from, to] = [0, words.length]
  while (from < to && AMOUNT.test(words[from])) from++
  if (from > 0 && /^(de|d|of)$/.test(words[from] ?? '')) from++
  while (to > from && AMOUNT.test(words[to - 1])) to--
  return words.slice(from, to).filter((w) => w !== 'pct').join(' ')
}

/** Whether a food may count for what the list asks. `exact`: the names of the foods that count only
 *  under their own name ("Pain fesse" is not "Pain"). */
export function countsFor(asked: string, food: string, exact: readonly string[]): boolean {
  const name = normalizeFoodName(food)
  // A name without a Latin letter or a digit is empty here: it can't be told from the others.
  if (!name || !exact.some((e) => normalizeFoodName(e) === name)) return true
  return name === normalizeFoodName(asked) || name === withoutAmount(asked)
}

/** The food at home under this name, counted or not, soonest to expire first. */
function matching(name: string, items: readonly InventoryItem[], today: string): InventoryItem[] {
  if (!normalizeFoodName(name)) return []
  return sortBySoonestExpiry(
    items.filter(
      (i) =>
        i.status !== 'used_up' &&
        i.quantity !== 0 &&
        i.category !== 'leftovers' &&
        i.canonicalName !== 'leftovers' &&
        !pastDate(i, today) &&
        isFood(name, i),
    ),
  )
}

/** What would count for this name, left out because it counts only under its own. */
export function notCounted(name: string, items: readonly InventoryItem[], exact: readonly string[], today: string = todayIso()): InventoryItem[] {
  return matching(name, items, today).filter((i) => !countsFor(name, i.name, exact))
}

export function atHome(name: string, items: readonly InventoryItem[], today: string = todayIso(), exact: readonly string[] = []): AtHome | null {
  const found = matching(name, items, today).filter((i) => countsFor(name, i.name, exact))
  if (found.length === 0) return null
  const places: InPlace[] = []
  for (const i of found) {
    let there = places.find((p) => p.place === i.location)
    if (!there) places.push((there = { place: i.location, amounts: [], more: false }))
    if (i.quantity === null) {
      there.more = true
      continue
    }
    const same = there.amounts.find((a) => amountIn(i.quantity!, i.unit, a.unit) !== null)
    if (same) same.quantity = round(same.quantity + amountIn(i.quantity, i.unit, same.unit)!)
    else there.amounts.push({ quantity: i.quantity, unit: i.unit })
  }
  return { items: found, places, expiresOn: found[0].expiresOn }
}

/** What is at home, in words: "1 L", or with each place when there are several, "½ bag (pantry) + 1 loaf
 *  (freezer)". Empty when it is in one place and no amount is known. */
export function amountAtHome({ places }: AtHome, t: TFunction, locale: string): string {
  const inOne = (p: InPlace) => [...p.amounts.map((a) => formatQuantity(a, locale)), ...(p.more && p.amounts.length ? [t('regulars.more')] : [])].join(' + ')
  if (places.length === 1) return inOne(places[0])
  return places
    .map((p) => {
      const [amount, place] = [inOne(p), t(`location.${p.place}`).toLocaleLowerCase(locale)]
      return amount ? `${amount} (${place})` : place
    })
    .join(' + ')
}

const round = (n: number) => Math.round(n * 1000) / 1000

/** Single things ("6", "6 pcs") and dozens: how many of them one is. */
function pieces(unit: string | null): number | null {
  if (!unit?.trim()) return 1
  const keys = countUnitKeys(unit)
  if (keys.includes('pc') || keys.includes('piece')) return 1
  return keys.includes('dozen') ? 12 : null
}

/** An amount in another unit, or null. A bare number is never litres or grams. */
function amountIn(quantity: number, from: string | null, to: string | null): number | null {
  const [a, b] = [pieces(from), pieces(to)]
  if (a !== null && b !== null) return (quantity * a) / b
  if (!from?.trim() || !to?.trim()) return null
  return convertQuantity(quantity, fold(from), fold(to))
}

/** All of it in one unit; null when any amount is unknown or can't be converted. */
function sumIn(items: readonly InventoryItem[], unit: string | null): number | null {
  let total = 0
  for (const i of items) {
    const q = i.quantity === null ? null : amountIn(i.quantity, i.unit, unit)
    if (q === null) return null
    total += q
  }
  return round(total)
}

/**
 * A regular to buy: none at home, or less than half of the usual amount left. In the fridge, food
 * past a date the app only guessed is maybe gone bad: not counted. When either amount is unknown, or they can't be compared, what is at home counts as enough.
 */
export function runningOut(regular: Pick<RegularItem, 'name' | 'quantity'>, items: readonly InventoryItem[], today: string = todayIso(), exact: readonly string[] = []): boolean {
  const home = atHome(regular.name, items, today, exact)
  if (!home) return true
  const good = home.items.filter((i) => !(i.location === 'fridge' && i.expiresOn && i.expiresOn < today))
  if (good.length === 0) return true
  const usual = parseRecipeAmount(regular.quantity)
  if (!usual) return false
  // "12 eggs" for Eggs: the word names the food, so it is a number of pieces.
  const word = usual.unit && normalizeFoodName(usual.unit)
  const unit = word && normalizeFoodName(regular.name).split(' ').includes(word) ? null : usual.unit
  const left = sumIn(good, unit)
  return left !== null && left < usual.quantity / 2
}
